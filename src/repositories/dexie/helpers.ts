import { db } from '../../db/database';
import { EGG_PRODUCT_ID } from '../../lib/eggUnits';
import type { ProductRecord } from '../../types/models';
import { emitDataChanged } from '../../lib/dataEvents';
import {
  validateDerivedDate,
  validateEntryDate,
  type EntryDateField,
} from '../../lib/entryDates';
import { getTodayISODate } from '../../lib/formatters';
import { formatBillNumber, getInvoiceSettings } from '../../lib/invoiceSettings';
import { can, type Permission } from '../../lib/permissions';
import { generateUUID } from '../../lib/uuid';
import type {
  BaseRecord,
  ComputedSaleStatus,
  CurrentUser,
  SaleRecord,
  StoredBillStatus,
} from '../../types/models';

export function assertPermission(user: CurrentUser, permission: Permission): void {
  if (!can(user, permission)) {
    throw new Error(`Permission denied: ${permission}`);
  }
}

/**
 * Throw unless `date` satisfies the shared entry-date policy
 * (required, YYYY-MM-DD, not in the future, within max days back).
 */
export function assertEntryDate(date: string, field: EntryDateField = 'entry date'): void {
  const err = validateEntryDate(date, field);
  if (err) throw new Error(err);
}

/**
 * Throw unless `date` is a valid derived date (due date / valid until).
 * Derived dates may legitimately be in the future — only the ordering against
 * `baseDate` is enforced, not the "no future dates" rule.
 */
export function assertDerivedDate(
  date: string,
  field: EntryDateField,
  baseDate?: string,
  baseField?: EntryDateField
): void {
  const err = validateDerivedDate(date, field, baseDate, baseField);
  if (err) throw new Error(err);
}

export function buildCreateMeta(user: CurrentUser): Omit<BaseRecord, 'id'> {
  const now = new Date().toISOString();
  return {
    business_id: user.business_id,
    created_by: user.id,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    sync_status: 'pending',
  };
}

export function buildUpdateMeta() {
  return {
    updated_at: new Date().toISOString(),
    sync_status: 'pending' as const,
  };
}

export async function enqueueSync(
  tableName: string,
  recordId: string,
  operation: 'create' | 'update' | 'delete',
  payload: Record<string, unknown>,
  user: CurrentUser
): Promise<void> {
  await db.sync_queue.add({
    id: generateUUID(),
    table_name: tableName,
    record_id: recordId,
    operation,
    payload,
    timestamp: new Date().toISOString(),
    sync_status: 'pending',
    business_id: user.business_id,
    created_by: user.id,
  });
  setTimeout(() => emitDataChanged(), 0);
}

/**
 * Look up a bill/estimate by its number, using the correct index for the table
 * (`bill_no` for sales & purchases, `estimate_no` for estimates).
 *
 * Deliberately does NOT filter on deleted_at: numbers must stay unique even for
 * soft-deleted / voided rows, so a reused number can never collide with history.
 * Business scoping is applied by the caller when a user is available.
 */
async function findBillByNumber(
  key: 'sale' | 'purchase' | 'estimate',
  number: string
): Promise<{ id: string; business_id: string } | undefined> {
  if (key === 'estimate') {
    const row = await db.estimates.where('estimate_no').equals(number).first();
    return row ? { id: row.id, business_id: row.business_id } : undefined;
  }
  if (key === 'purchase') {
    const row = await db.purchases.where('bill_no').equals(number).first();
    return row ? { id: row.id, business_id: row.business_id } : undefined;
  }
  const row = await db.sales.where('bill_no').equals(number).first();
  return row ? { id: row.id, business_id: row.business_id } : undefined;
}

export async function getNextBillNumber(
  key: 'sale' | 'purchase' | 'estimate',
  user: CurrentUser
): Promise<string> {
  const invSettings = getInvoiceSettings();
  const padding = key === 'sale' || key === 'estimate' ? invSettings.sale_padding : 4;
  const fallbackPrefix =
    key === 'sale'
      ? invSettings.sale_prefix
      : key === 'estimate'
        ? invSettings.estimate_prefix
        : invSettings.purchase_prefix;
  const counter = await db.counters.where('key').equals(key).first();
  if (!counter) {
    const defaultStart = 1;
    const newCounter = {
      id: generateUUID(),
      key,
      prefix: fallbackPrefix,
      next_seq: defaultStart + 1,
      ...buildCreateMeta(user),
    };
    await db.counters.add(newCounter);
    await enqueueSync('counters', newCounter.id, 'create', newCounter as unknown as Record<string, unknown>, user);
    return formatBillNumber(fallbackPrefix, defaultStart, padding);
  }

  const prefix = counter.prefix || fallbackPrefix;
  // Advance seq until it generates a number not already in use
  let seq = counter.next_seq;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const candidate = formatBillNumber(prefix, seq, padding);
    const existing = await findBillByNumber(key, candidate);
    if (!existing) break;
    seq++;
  }
  const billNo = formatBillNumber(prefix, seq, padding);
  const updated = {
    next_seq: seq + 1,
    ...buildUpdateMeta(),
  };
  await db.counters.update(counter.id, updated);
  await enqueueSync('counters', counter.id, 'update', { ...counter, ...updated } as unknown as Record<string, unknown>, user);
  return billNo;
}

/** Validate and reserve a manual bill number.
 * Throws if the number already exists in the given table (including voided/deleted rows).
 * Uniqueness is per business: rows belonging to another business_id do not collide.
 */
export async function reserveManualBillNumber(
  key: 'sale' | 'purchase' | 'estimate',
  manualNumber: string,
  excludeId?: string,
  businessId?: string
): Promise<void> {
  const existing = await findBillByNumber(key, manualNumber);
  if (!existing) return;
  if (excludeId && existing.id === excludeId) return;
  if (businessId && existing.business_id && existing.business_id !== businessId) return;
  throw new Error(`Invoice number "${manualNumber}" is already in use. Please use a different number.`);
}

/** Returns net pieces held for a product as of (and including) asOfDate (YYYY-MM-DD).
 * Sums all non-deleted stock_movements whose movement_date <= asOfDate.
 */
export async function getStockAsOf(productId: string, asOfDate: string): Promise<number> {
  const movements = (
    await db.stock_movements
      .where('product_id')
      .equals(productId)
      .toArray()
  ).filter((m) => m.deleted_at === null && m.movement_date <= asOfDate);
  return movements.reduce((sum, m) => sum + m.quantity, 0);
}

export function deriveStoredBillStatus(total: number, paid: number): StoredBillStatus {
  if (paid >= total && total >= 0) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

export function computeSaleStatus(sale: SaleRecord): ComputedSaleStatus {
  if (sale.balance_amount <= 0) return 'paid';
  const today = getTodayISODate();
  if (sale.due_date && sale.due_date < today) {
    return 'overdue';
  }
  return sale.paid_amount > 0 ? 'partial' : 'unpaid';
}

export async function resolveProduct(productId: string): Promise<ProductRecord | undefined> {
  const direct = await db.products.get(productId);
  if (direct && !direct.deleted_at) return direct;
  if (productId === EGG_PRODUCT_ID) {
    return (
      (await db.products.filter((p) => p.deleted_at === null && p.name === 'Full').first()) ??
      (await db.products.filter((p) => p.deleted_at === null).first())
    );
  }
  return undefined;
}
