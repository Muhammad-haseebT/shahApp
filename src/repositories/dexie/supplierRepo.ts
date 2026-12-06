import { db } from '../../db/database';
import {
  computePartyLedger,
  type LedgerBill,
  type LedgerPayment,
  type PartyLedger,
} from '../../lib/money/partyLedger';
import { generateUUID } from '../../lib/uuid';
import type {
  CurrentUser,
  PaymentRecord,
  PurchaseRecord,
  SupplierRecord,
  SupplierWithBalance,
} from '../../types/models';
import type { ISupplierRepo, SupplierInput, SupplierProfileData } from '../interfaces';
import { assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';

function toLedgerBills(purchases: PurchaseRecord[]): LedgerBill[] {
  return purchases.map((p) => ({
    id: p.id,
    date: p.bill_date,
    createdAt: p.created_at,
    total: p.total_amount,
    initialPaid: p.paid_amount,
    void: false,
    deleted: p.deleted_at !== null,
  }));
}

function toLedgerPayments(payments: PaymentRecord[]): LedgerPayment[] {
  return payments.map((p) => ({
    id: p.id,
    date: p.payment_date,
    createdAt: p.created_at,
    amount: p.amount,
    deleted: p.deleted_at !== null,
  }));
}

function buildSupplierWithBalance(
  supplier: SupplierRecord,
  purchases: PurchaseRecord[],
  payments: PaymentRecord[]
): SupplierWithBalance {
  const ledger = computePartyLedger(
    supplier.opening_balance,
    toLedgerBills(purchases),
    toLedgerPayments(payments)
  );
  const totalSupplied = purchases.reduce((sum, p) => sum + p.total_amount, 0);
  const balancePayable = ledger.balance;

  let computedStatus: 'paid' | 'partial' | 'unpaid' | 'advance' = 'paid';
  if (balancePayable < 0) {
    computedStatus = 'advance';
  } else if (balancePayable > 0) {
    if (payments.length > 0 || purchases.some((p) => p.paid_amount > 0)) {
      computedStatus = 'partial';
    } else {
      computedStatus = 'unpaid';
    }
  }

  const sortedPurchases = [...purchases].sort(
    (a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at)
  );
  const latestBill = sortedPurchases[0];
  const latestBillRef = latestBill ? `Purchase - ${latestBill.bill_no}` : 'Opening balance';

  return {
    ...supplier,
    total_supplied: totalSupplied,
    balance_payable: balancePayable,
    computed_status: computedStatus,
    latest_bill_ref: latestBillRef,
  };
}

export class DexieSupplierRepo implements ISupplierRepo {
  async getAllWithBalances(): Promise<SupplierWithBalance[]> {
    return db.transaction('r', [db.suppliers, db.purchases, db.payments], async () => {
      const [suppliers, purchases, payments] = await Promise.all([
        db.suppliers.filter((s) => s.deleted_at === null).toArray(),
        db.purchases.filter((p) => p.deleted_at === null).toArray(),
        db.payments
          .filter((p) => p.deleted_at === null && p.party_type === 'supplier')
          .toArray(),
      ]);

      return suppliers
        .map((s) =>
          buildSupplierWithBalance(
            s,
            purchases.filter((p) => p.supplier_id === s.id),
            payments.filter((p) => p.party_id === s.id)
          )
        )
        .sort((a, b) => b.balance_payable - a.balance_payable || a.name.localeCompare(b.name));
    });
  }

  async getByIdWithProfile(id: string): Promise<SupplierProfileData | null> {
    const supplier = await db.suppliers.get(id);
    if (!supplier || supplier.deleted_at !== null) return null;

    const [purchases, payments] = await db.transaction('r', [db.purchases, db.payments], async () =>
      Promise.all([
        db.purchases
          .where('supplier_id')
          .equals(id)
          .filter((p) => p.deleted_at === null)
          .toArray(),
        db.payments
          .where('party_id')
          .equals(id)
          .filter((p) => p.deleted_at === null && p.party_type === 'supplier')
          .toArray(),
      ])
    );

    const enriched = buildSupplierWithBalance(supplier, purchases, payments);
    const recentBills = [...purchases].sort(
      (a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at)
    );

    return {
      supplier: enriched,
      recent_bills: recentBills,
      payments: payments.sort(
        (a, b) => b.payment_date.localeCompare(a.payment_date) || b.created_at.localeCompare(a.created_at)
      ),
    };
  }

  async getPartyLedger(partyId: string): Promise<PartyLedger> {
    const supplier = await db.suppliers.get(partyId);
    if (!supplier || supplier.deleted_at !== null) {
      return computePartyLedger(0, [], []);
    }
    const [purchases, payments] = await db.transaction('r', [db.purchases, db.payments], async () =>
      Promise.all([
        db.purchases
          .where('supplier_id')
          .equals(partyId)
          .filter((p) => p.deleted_at === null)
          .toArray(),
        db.payments
          .where('party_id')
          .equals(partyId)
          .filter((p) => p.deleted_at === null && p.party_type === 'supplier')
          .toArray(),
      ])
    );
    return computePartyLedger(
      supplier.opening_balance,
      toLedgerBills(purchases),
      toLedgerPayments(payments)
    );
  }

  async create(input: SupplierInput, user: CurrentUser): Promise<SupplierRecord> {
    assertPermission(user, 'supplier:create');

    const record: SupplierRecord = {
      id: generateUUID(),
      name: input.name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      opening_balance: Math.round(input.opening_balance),
      notes: input.notes?.trim() ?? '',
      status: 'active',
      ...buildCreateMeta(user),
    };

    await db.transaction('rw', [db.suppliers, db.sync_queue], async () => {
      await db.suppliers.add(record);
      await enqueueSync(
        'suppliers',
        record.id,
        'create',
        record as unknown as Record<string, unknown>,
        user
      );
    });

    return record;
  }

  async update(id: string, input: SupplierInput, user: CurrentUser): Promise<SupplierRecord> {
    assertPermission(user, 'supplier:update');

    return db.transaction('rw', [db.suppliers, db.sync_queue], async () => {
      const existing = await db.suppliers.get(id);
      if (!existing || existing.deleted_at !== null) {
        throw new Error('Supplier not found');
      }

      const patch = {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        opening_balance: Math.round(input.opening_balance),
        notes: input.notes?.trim() ?? '',
        ...buildUpdateMeta(),
      };

      const updated: SupplierRecord = { ...existing, ...patch };
      await db.suppliers.update(id, patch);
      await enqueueSync(
        'suppliers',
        id,
        'update',
        updated as unknown as Record<string, unknown>,
        user
      );
      return updated;
    });
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'supplier:delete');
    const now = new Date().toISOString();

    await db.transaction('rw', [db.suppliers, db.sync_queue], async () => {
      const existing = await db.suppliers.get(id);
      if (!existing || existing.deleted_at !== null) return;
      const patch = { deleted_at: now, ...buildUpdateMeta() };
      await db.suppliers.update(id, patch);
      await enqueueSync(
        'suppliers',
        id,
        'delete',
        { ...existing, ...patch } as unknown as Record<string, unknown>,
        user
      );
    });
  }
}
