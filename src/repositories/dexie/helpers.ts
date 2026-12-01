import { db } from '../../db/database';
import { emitDataChanged } from '../../lib/dataEvents';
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
  emitDataChanged();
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
  const tableCheck = key === 'sale' ? db.sales : key === 'purchase' ? db.purchases : db.estimates;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const candidate = formatBillNumber(prefix, seq, padding);
    const existing = await (tableCheck as typeof db.sales)
      .where('bill_no')
      .equals(candidate)
      .first();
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
 */
export async function reserveManualBillNumber(
  key: 'sale' | 'purchase' | 'estimate',
  manualNumber: string,
  excludeId?: string
): Promise<void> {
  const tableCheck = key === 'sale' ? db.sales : key === 'purchase' ? db.purchases : db.estimates;
  const existing = await (tableCheck as typeof db.sales)
    .where('bill_no')
    .equals(manualNumber)
    .first();
  if (existing && existing.id !== excludeId) {
    throw new Error(`Invoice number "${manualNumber}" is already in use. Please use a different number.`);
  }
}

/** Returns net pieces held for a product as of (and including) asOfDate (YYYY-MM-DD).
 * Sums all non-deleted stock_movements whose movement_date <= asOfDate.
 */
export async function getStockAsOf(productId: string, asOfDate: string): Promise<number> {
  const movements = await db.stock_movements
    .where('product_id')
    .equals(productId)
    .filter((m) => m.deleted_at === null && m.movement_date <= asOfDate)
    .toArray();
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
