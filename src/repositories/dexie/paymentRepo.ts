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

  async updateCustomerPayment(
    paymentId: string,
    patch: { amount: number; payment_date: string; method: PaymentRecord['method']; note?: string },
    user: CurrentUser
  ): Promise<PaymentRecord> {
    return this.updatePartyPayment(paymentId, 'customer', patch, user);
  }

  async updateSupplierPayment(
    paymentId: string,
    patch: { amount: number; payment_date: string; method: PaymentRecord['method']; note?: string },
    user: CurrentUser
  ): Promise<PaymentRecord> {
    return this.updatePartyPayment(paymentId, 'supplier', patch, user);
  }

  private async updatePartyPayment(
    paymentId: string,
    partyType: 'customer' | 'supplier',
    patch: { amount: number; payment_date: string; method: PaymentRecord['method']; note?: string },
    user: CurrentUser
  ): Promise<PaymentRecord> {
    assertPermission(user, 'payment:create');
    assertEntryDate(patch.payment_date, 'payment date');

    const existing = await db.payments.get(paymentId);
    if (!existing || existing.deleted_at !== null || existing.party_type !== partyType) {
      throw new Error('Payment not found');
    }

    const updated: PaymentRecord = {
      ...existing,
      amount: Math.max(1, Math.round(patch.amount)),
      payment_date: patch.payment_date,
      method: patch.method,
      note: patch.note?.trim() ?? '',
      ...buildUpdateMeta(),
    };

    await db.transaction('rw', [db.payments, db.sync_queue], async () => {
      await db.payments.put(updated);
      await enqueueSync('payments', updated.id, 'update', updated as unknown as Record<string, unknown>, user);
    });

    return updated;
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'payment:delete');
    const existing = await db.payments.get(id);
    if (!existing || existing.deleted_at !== null) return;
    await db.transaction('rw', [db.payments, db.sync_queue], async () => {
      const updated: PaymentRecord = {
        ...existing,
        ...buildUpdateMeta(),
        deleted_at: new Date().toISOString(),
      };
      await db.payments.put(updated);
      await enqueueSync('payments', id, 'delete', updated as unknown as Record<string, unknown>, user);
    });
  }
}
