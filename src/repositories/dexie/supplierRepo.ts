import { db } from '../../db/database';
import { generateUUID } from '../../lib/uuid';
import type {
  CurrentUser,
  PaymentRecord,
  PurchaseRecord,
  SupplierRecord,
  SupplierWithBalance,
} from '../../types/models';
import type { ISupplierRepo, SupplierInput, SupplierProfileData } from '../interfaces';
import { computeLedgerSafe, refreshSupplierPartyCache, safeArithmeticBalance, toLedgerBill, toLedgerPayment } from './partyCache';
import { assertPermission, buildCreateMeta, buildUpdateMeta, enqueueSync } from './helpers';

function buildSupplierWithBalance(
  supplier: SupplierRecord,
  purchases: PurchaseRecord[],
  payments: PaymentRecord[]
): SupplierWithBalance {
  const totalSupplied = purchases.reduce((sum, p) => sum + p.total_amount, 0);
  const paymentsSum = payments.reduce((sum, p) => sum + p.amount, 0);
  // STEP 1a (MONEY FIX V2): party money ONLY from the frozen reference.
  // The old `opening + Σbalance_amount - Σpayments` at lines 19-21
  // double-subtracted payments (balance_amount was already net of them) — gone.
  // Guard: a reference failure falls back to non-throwing arithmetic so one
  // invalid row cannot blank the supplier lists (addendum §4).
  const safe = computeLedgerSafe(
    'supplier',
    supplier.id,
    'buildSupplierWithBalance',
    supplier.opening_balance,
    purchases.map(toLedgerBill),
    payments.map(toLedgerPayment)
  );
  const balancePayable = safe.ok
    ? safe.ledger.balance
    : safeArithmeticBalance(supplier.opening_balance, purchases, payments);

  let computedStatus: 'paid' | 'partial' | 'unpaid' | 'advance' = 'paid';
  if (balancePayable < 0) {
    computedStatus = 'advance';
  } else if (balancePayable > 0) {
    if (paymentsSum > 0 || purchases.some((p) => p.paid_amount > 0)) {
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

      const purBySup = new Map<string, PurchaseRecord[]>();
      for (const p of purchases) {
        const list = purBySup.get(p.supplier_id);
        if (list) list.push(p);
        else purBySup.set(p.supplier_id, [p]);
      }
      const paysBySup = new Map<string, PaymentRecord[]>();
      for (const p of payments) {
        const list = paysBySup.get(p.party_id);
        if (list) list.push(p);
        else paysBySup.set(p.party_id, [p]);
      }

      return suppliers
        .map((s) =>
          buildSupplierWithBalance(
            s,
            purBySup.get(s.id) ?? [],
            paysBySup.get(s.id) ?? []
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
          .toArray()
          .then((rows) => rows.filter((p) => p.deleted_at === null)),
        db.payments
          .where('party_id')
          .equals(id)
          .toArray()
          .then((rows) => rows.filter((p) => p.deleted_at === null && p.party_type === 'supplier')),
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

    await db.transaction('rw', [db.suppliers, db.purchases, db.payments, db.sync_queue], async () => {
      await db.suppliers.add(record);
      // STEP 1a §4.3: opening-balance edits refresh the party cache inside the
      // same transaction; derived writes never enqueue sync.
      await refreshSupplierPartyCache(record.id);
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

    return db.transaction('rw', [db.suppliers, db.purchases, db.payments, db.sync_queue], async () => {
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
      await refreshSupplierPartyCache(id);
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
