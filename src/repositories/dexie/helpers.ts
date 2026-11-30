import { db } from '../../db/database';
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
  const billNo = formatBillNumber(prefix, counter.next_seq, padding);
  const updated = {
    next_seq: counter.next_seq + 1,
    ...buildUpdateMeta(),
  };
  await db.counters.update(counter.id, updated);
  await enqueueSync('counters', counter.id, 'update', { ...counter, ...updated } as unknown as Record<string, unknown>, user);
  return billNo;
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
