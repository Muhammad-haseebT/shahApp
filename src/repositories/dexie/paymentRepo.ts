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

    await db.transaction('rw', [db.payments, db.sales, db.sync_queue], async () => {
      await db.payments.add(record);
      await enqueueSync(
        'payments',
        record.id,
        'create',
        record as unknown as Record<string, unknown>,
        user
      );

      // FIFO settle oldest unpaid/partial sales for this customer
      let remaining = record.amount;
      const openSales = (await db.sales.where('customer_id').equals(customer.id).toArray())
        .filter((s) => s.deleted_at === null && s.paid_amount < s.total_amount)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));

      for (const sale of openSales) {
        if (remaining <= 0) break;
        const due = Math.max(0, sale.total_amount - sale.paid_amount);
        if (due <= 0) continue;
        const apply = Math.min(remaining, due);
        const newPaid = sale.paid_amount + apply;
        const patch = {
          paid_amount: newPaid,
          balance_amount: Math.max(0, sale.total_amount - newPaid),
          ...buildUpdateMeta(),
        };
        await db.sales.update(sale.id, patch);
        await enqueueSync('sales', sale.id, 'update', { ...sale, ...patch } as unknown as Record<string, unknown>, user);
        remaining -= apply;
      }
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

    await db.transaction('rw', [db.payments, db.purchases, db.sync_queue], async () => {
      await db.payments.add(record);
      await enqueueSync(
        'payments',
        record.id,
        'create',
        record as unknown as Record<string, unknown>,
        user
      );

      // FIFO settle oldest unpaid/partial purchases for this supplier
      let remaining = record.amount;
      const openPurchases = (await db.purchases.where('supplier_id').equals(supplier.id).toArray())
        .filter((p) => p.deleted_at === null && p.paid_amount < p.total_amount)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));

      for (const purchase of openPurchases) {
        if (remaining <= 0) break;
        const due = Math.max(0, purchase.total_amount - purchase.paid_amount);
        if (due <= 0) continue;
        const apply = Math.min(remaining, due);
        const newPaid = purchase.paid_amount + apply;
        const patch = {
          paid_amount: newPaid,
          balance_amount: Math.max(0, purchase.total_amount - newPaid),
          ...buildUpdateMeta(),
        };
        await db.purchases.update(purchase.id, patch);
        await enqueueSync('purchases', purchase.id, 'update', { ...purchase, ...patch } as unknown as Record<string, unknown>, user);
        remaining -= apply;
      }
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

    const nextAmount = Math.max(1, Math.round(patch.amount));
    const delta = nextAmount - existing.amount;
    const updated: PaymentRecord = {
      ...existing,
      amount: nextAmount,
      payment_date: patch.payment_date,
      method: patch.method,
      note: patch.note?.trim() ?? '',
      ...buildUpdateMeta(),
    };

    await db.transaction('rw', [db.payments, db.sales, db.sync_queue], async () => {
      await db.payments.put(updated);
      await enqueueSync('payments', updated.id, 'update', updated as unknown as Record<string, unknown>, user);

      if (delta > 0) {
        let remaining = delta;
        const openSales = (await db.sales.where('customer_id').equals(existing.party_id).toArray())
          .filter((s) => s.deleted_at === null && s.paid_amount < s.total_amount)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        for (const sale of openSales) {
          if (remaining <= 0) break;
          const due = Math.max(0, sale.total_amount - sale.paid_amount);
          const apply = Math.min(remaining, due);
          if (apply <= 0) continue;
          const newPaid = sale.paid_amount + apply;
          const salePatch = { paid_amount: newPaid, balance_amount: Math.max(0, sale.total_amount - newPaid), ...buildUpdateMeta() };
          await db.sales.update(sale.id, salePatch);
          await enqueueSync('sales', sale.id, 'update', { ...sale, ...salePatch } as unknown as Record<string, unknown>, user);
          remaining -= apply;
        }
      } else if (delta < 0) {
        let toDeduct = Math.abs(delta);
        const paidSales = (await db.sales.where('customer_id').equals(existing.party_id).toArray())
          .filter((s) => s.deleted_at === null && s.paid_amount > 0)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        for (const sale of paidSales) {
          if (toDeduct <= 0) break;
          const deduct = Math.min(toDeduct, sale.paid_amount);
          const newPaid = sale.paid_amount - deduct;
          const salePatch = { paid_amount: newPaid, balance_amount: Math.max(0, sale.total_amount - newPaid), ...buildUpdateMeta() };
          await db.sales.update(sale.id, salePatch);
          await enqueueSync('sales', sale.id, 'update', { ...sale, ...salePatch } as unknown as Record<string, unknown>, user);
          toDeduct -= deduct;
        }
      }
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

    const nextAmount = Math.max(1, Math.round(patch.amount));
    const delta = nextAmount - existing.amount;
    const updated: PaymentRecord = {
      ...existing,
      amount: nextAmount,
      payment_date: patch.payment_date,
      method: patch.method,
      note: patch.note?.trim() ?? '',
      ...buildUpdateMeta(),
    };

    await db.transaction('rw', [db.payments, db.purchases, db.sync_queue], async () => {
      await db.payments.put(updated);
      await enqueueSync('payments', updated.id, 'update', updated as unknown as Record<string, unknown>, user);

      if (delta > 0) {
        let remaining = delta;
        const openPurchases = (await db.purchases.where('supplier_id').equals(existing.party_id).toArray())
          .filter((p) => p.deleted_at === null && p.paid_amount < p.total_amount)
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        for (const purchase of openPurchases) {
          if (remaining <= 0) break;
          const due = Math.max(0, purchase.total_amount - purchase.paid_amount);
          const apply = Math.min(remaining, due);
          if (apply <= 0) continue;
          const newPaid = purchase.paid_amount + apply;
          const pPatch = { paid_amount: newPaid, balance_amount: Math.max(0, purchase.total_amount - newPaid), ...buildUpdateMeta() };
          await db.purchases.update(purchase.id, pPatch);
          await enqueueSync('purchases', purchase.id, 'update', { ...purchase, ...pPatch } as unknown as Record<string, unknown>, user);
          remaining -= apply;
        }
      } else if (delta < 0) {
        let toDeduct = Math.abs(delta);
        const paidPurchases = (await db.purchases.where('supplier_id').equals(existing.party_id).toArray())
          .filter((p) => p.deleted_at === null && p.paid_amount > 0)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
        for (const purchase of paidPurchases) {
          if (toDeduct <= 0) break;
          const deduct = Math.min(toDeduct, purchase.paid_amount);
          const newPaid = purchase.paid_amount - deduct;
          const pPatch = { paid_amount: newPaid, balance_amount: Math.max(0, purchase.total_amount - newPaid), ...buildUpdateMeta() };
          await db.purchases.update(purchase.id, pPatch);
          await enqueueSync('purchases', purchase.id, 'update', { ...purchase, ...pPatch } as unknown as Record<string, unknown>, user);
          toDeduct -= deduct;
        }
      }
    });

    return updated;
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
