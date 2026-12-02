import { db } from '../../db/database';
import { generateUUID } from '../../lib/uuid';
import type { CurrentUser, PaymentRecord } from '../../types/models';
import type { IPaymentRepo, RecordPaymentInput } from '../interfaces';
import { assertEntryDate, assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';

export class DexiePaymentRepo implements IPaymentRepo {
  async recordCustomerPayment(
    input: RecordPaymentInput,
    user: CurrentUser
  ): Promise<PaymentRecord> {
    assertPermission(user, 'payment:create');
    assertEntryDate(input.payment_date, 'payment date');

    const customer = await db.customers.get(input.party_id);
    if (!customer || customer.deleted_at !== null) {
      throw new Error('Customer not found');
    }

    const record: PaymentRecord = {
      id: generateUUID(),
      party_type: 'customer',
      party_id: customer.id,
      party_name: customer.name,
      direction: 'in',
      amount: Math.max(1, Math.round(input.amount)),
      payment_date: input.payment_date,
      method: input.method,
      reference_bill_id: null,
      note: input.note?.trim() ?? '',
      ...buildCreateMeta(user),
    };

    await db.transaction('rw', [db.payments, db.sync_queue], async () => {
      await db.payments.add(record);
      await enqueueSync(
        'payments',
        record.id,
        'create',
        record as unknown as Record<string, unknown>,
        user
      );
    });

    return record;
  }

  async recordSupplierPayment(
    input: RecordPaymentInput,
    user: CurrentUser
  ): Promise<PaymentRecord> {
    assertPermission(user, 'payment:create');
    assertEntryDate(input.payment_date, 'payment date');

    const supplier = await db.suppliers.get(input.party_id);
    if (!supplier || supplier.deleted_at !== null) {
      throw new Error('Supplier not found');
    }

    const record: PaymentRecord = {
      id: generateUUID(),
      party_type: 'supplier',
      party_id: supplier.id,
      party_name: supplier.name,
      direction: 'out',
      amount: Math.max(1, Math.round(input.amount)),
      payment_date: input.payment_date,
      method: input.method,
      reference_bill_id: null,
      note: input.note?.trim() ?? '',
      ...buildCreateMeta(user),
    };

    await db.transaction('rw', [db.payments, db.sync_queue], async () => {
      await db.payments.add(record);
      await enqueueSync(
        'payments',
        record.id,
        'create',
        record as unknown as Record<string, unknown>,
        user
      );
    });

    return record;
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'payment:delete');
    const now = new Date().toISOString();
    await db.transaction('rw', [db.payments, db.sync_queue], async () => {
      const existing = await db.payments.get(id);
      if (!existing || existing.deleted_at !== null) return;
      const patch = { deleted_at: now, ...buildUpdateMeta() };
      await db.payments.update(id, patch);
      await enqueueSync(
        'payments',
        id,
        'delete',
        { ...existing, ...patch } as unknown as Record<string, unknown>,
        user
      );
    });
  }
}
