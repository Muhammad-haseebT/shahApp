import { db } from '../../db/database';
import { generateUUID } from '../../lib/uuid';
import type { CurrentUser, PaymentRecord } from '../../types/models';
import type { IPaymentRepo, RecordPaymentInput } from '../interfaces';
import { assertEntryDate, assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';
import { refreshCustomerPartyCache, refreshSupplierPartyCache } from './partyCache';

/**
 * STEP 1a (MONEY FIX V2): this repository no longer allocates payments to bills.
 * The old FIFO loops (record/update/softDelete) wrote paid_amount/balance_amount
 * directly AND enqueued one sync row per touched bill — that double-counted
 * payments against bills whose balance_amount was already net of them.
 *
 * Now every mutation:
 *   1. writes/updates/deletes ONLY the payment row,
 *   2. refreshes the party's per-bill cache from the frozen reference
 *      (src/lib/money) INSIDE the same Dexie transaction — derived cache
 *      writes never enqueue sync,
 *   3. enqueues exactly ONE sync row for the payment row itself.
 */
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

    await db.transaction('rw', [db.payments, db.customers, db.sales, db.sync_queue], async () => {
      await db.payments.add(record);
      // Derived cache refresh (FIFO by bill_date/created_at/id under the
      // payment_allocation_opening policy) — inside the mutation transaction.
      await refreshCustomerPartyCache(customer.id);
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

    await db.transaction('rw', [db.payments, db.suppliers, db.purchases, db.sync_queue], async () => {
      await db.payments.add(record);
      await refreshSupplierPartyCache(supplier.id);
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
    assertPermission(user, 'payment:create');
    assertEntryDate(patch.payment_date, 'payment date');

    const existing = await db.payments.get(paymentId);
    if (!existing || existing.deleted_at !== null || existing.party_type !== 'customer') {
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

    await db.transaction('rw', [db.payments, db.customers, db.sales, db.sync_queue], async () => {
      await db.payments.put(updated);
      // The whole party's allocation may move (edit touches amount AND date) —
      // refresh rewrites only rows whose cache values actually changed.
      await refreshCustomerPartyCache(existing.party_id);
      await enqueueSync('payments', updated.id, 'update', updated as unknown as Record<string, unknown>, user);
    });

    return updated;
  }

  async updateSupplierPayment(
    paymentId: string,
    patch: { amount: number; payment_date: string; method: PaymentRecord['method']; note?: string },
    user: CurrentUser
  ): Promise<PaymentRecord> {
    assertPermission(user, 'payment:create');
    assertEntryDate(patch.payment_date, 'payment date');

    const existing = await db.payments.get(paymentId);
    if (!existing || existing.deleted_at !== null || existing.party_type !== 'supplier') {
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

    await db.transaction('rw', [db.payments, db.suppliers, db.purchases, db.sync_queue], async () => {
      await db.payments.put(updated);
      await refreshSupplierPartyCache(existing.party_id);
      await enqueueSync('payments', updated.id, 'update', updated as unknown as Record<string, unknown>, user);
    });

    return updated;
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'payment:delete');
    const now = new Date().toISOString();
    await db.transaction(
      'rw',
      [db.payments, db.customers, db.sales, db.suppliers, db.purchases, db.sync_queue],
      async () => {
        const existing = await db.payments.get(id);
        if (!existing || existing.deleted_at !== null) return;
        const patch = { deleted_at: now, ...buildUpdateMeta() };
        await db.payments.update(id, patch);
        // Deleting a payment reverses its allocation — refresh recomputes the
        // party's per-bill cache (deleted payment rows are excluded as inputs).
        if (existing.party_type === 'customer') {
          await refreshCustomerPartyCache(existing.party_id);
        } else {
          await refreshSupplierPartyCache(existing.party_id);
        }
        await enqueueSync(
          'payments',
          id,
          'delete',
          { ...existing, ...patch } as unknown as Record<string, unknown>,
          user
        );
      }
    );
  }
}
