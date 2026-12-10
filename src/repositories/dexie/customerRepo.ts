import { db } from '../../db/database';
import { generateUUID } from '../../lib/uuid';
import type {
  ComputedPartyStatus,
  CurrentUser,
  CustomerRecord,
  CustomerWithBalance,
  PaymentRecord,
  SaleRecord,
} from '../../types/models';
import type { CustomerInput, CustomerProfileData, ICustomerRepo } from '../interfaces';
import {
  balanceBeforeSafe,
  computeLedgerSafe,
  refreshCustomerPartyCache,
  safeArithmeticBalance,
  toLedgerBill,
  toLedgerPayment,
} from './partyCache';
import {
  assertPermission,
  buildCreateMeta,
  buildUpdateMeta,
  computeSaleStatus,
  enqueueSync,
} from './helpers';

function buildCustomerWithBalance(
  customer: CustomerRecord,
  sales: SaleRecord[],
  payments: PaymentRecord[]
): CustomerWithBalance {
  const totalPurchases = sales.reduce((sum, s) => sum + s.total_amount, 0);
  const paymentsSum = payments.reduce((sum, p) => sum + p.amount, 0);
  // STEP 1a (MONEY FIX V2): party money ONLY from the frozen reference
  // (src/lib/money). The old `opening + billed - Math.max(paidOnBills, payments)`
  // shortcut at line 29 is gone. One invalid row must not blank the lists: on a
  // reference failure the guard records the event and a non-throwing arithmetic
  // fallback keeps the read path alive (addendum §4).
  const safe = computeLedgerSafe(
    'customer',
    customer.id,
    'buildCustomerWithBalance',
    customer.opening_balance,
    sales.map(toLedgerBill),
    payments.map(toLedgerPayment)
  );
  const balanceReceivable = safe.ok
    ? safe.ledger.balance
    : safeArithmeticBalance(customer.opening_balance, sales, payments);

  const hasOverdue = sales.some((s) => computeSaleStatus(s) === 'overdue');
  let computedStatus: ComputedPartyStatus = 'paid';
  if (balanceReceivable < 0) {
    computedStatus = 'advance';
  } else if (balanceReceivable > 0) {
    if (hasOverdue) {
      computedStatus = 'overdue';
    } else if (paymentsSum > 0 || sales.some((s) => s.paid_amount > 0)) {
      computedStatus = 'partial';
    } else {
      computedStatus = 'unpaid';
    }
  }

  const sortedSales = [...sales].sort(
    (a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at)
  );
  const latestBill = sortedSales[0];
  let latestBillRef = 'Opening balance';
  if (latestBill) {
    const prefix =
      computedStatus === 'overdue'
        ? 'Overdue invoice'
        : computedStatus === 'partial'
          ? 'Partial payment'
          : 'Credit sale';
    latestBillRef = `${prefix} - ${latestBill.bill_no}`;
  }

  return {
    ...customer,
    total_purchases: totalPurchases,
    balance_receivable: balanceReceivable,
    computed_status: computedStatus,
    latest_bill_ref: latestBillRef,
  };
}

export class DexieCustomerRepo implements ICustomerRepo {
  async getAllWithBalances(): Promise<CustomerWithBalance[]> {
    return db.transaction('r', [db.customers, db.sales, db.payments], async () => {
      const [customers, sales, payments] = await Promise.all([
        db.customers.filter((c) => c.deleted_at === null).toArray(),
        db.sales.filter((s) => s.deleted_at === null).toArray(),
        db.payments
          .filter((p) => p.deleted_at === null && p.party_type === 'customer')
          .toArray(),
      ]);

      const salesByCust = new Map<string, SaleRecord[]>();
      for (const s of sales) {
        const list = salesByCust.get(s.customer_id);
        if (list) list.push(s);
        else salesByCust.set(s.customer_id, [s]);
      }
      const paysByCust = new Map<string, PaymentRecord[]>();
      for (const p of payments) {
        const list = paysByCust.get(p.party_id);
        if (list) list.push(p);
        else paysByCust.set(p.party_id, [p]);
      }

      return customers
        .map((c) =>
          buildCustomerWithBalance(
            c,
            salesByCust.get(c.id) ?? [],
            paysByCust.get(c.id) ?? []
          )
        )
        .sort((a, b) => b.balance_receivable - a.balance_receivable || a.name.localeCompare(b.name));
    });
  }

  async getByIdWithProfile(id: string): Promise<CustomerProfileData | null> {
    const customer = await db.customers.get(id);
    if (!customer || customer.deleted_at !== null) return null;

    const [sales, payments] = await db.transaction('r', [db.sales, db.payments], async () =>
      Promise.all([
        db.sales
          .where('customer_id')
          .equals(id)
          .toArray()
          .then((rows) => rows.filter((s) => s.deleted_at === null)),
        db.payments
          .where('party_id')
          .equals(id)
          .toArray()
          .then((rows) => rows.filter((p) => p.deleted_at === null && p.party_type === 'customer')),
      ])
    );

    const enriched = buildCustomerWithBalance(customer, sales, payments);
    const recentBills = sales
      .map((s) => ({ ...s, computed_status: computeSaleStatus(s) }))
      .sort((a, b) => b.bill_date.localeCompare(a.bill_date) || b.created_at.localeCompare(a.created_at));

    return {
      customer: enriched,
      recent_bills: recentBills,
      payments: payments.sort(
        (a, b) => b.payment_date.localeCompare(a.payment_date) || b.created_at.localeCompare(a.created_at)
      ),
    };
  }

  async getBalanceBeforeSale(
    customerId: string,
    sale: { id: string; bill_date: string; created_at: string }
  ): Promise<number> {
    const customer = await db.customers.get(customerId);
    if (!customer || customer.deleted_at !== null) return 0;

    const [sales, payments] = await db.transaction('r', [db.sales, db.payments], async () =>
      Promise.all([
        db.sales
          .where('customer_id')
          .equals(customerId)
          .toArray()
          .then((rows) => rows.filter((s) => s.deleted_at === null && s.id !== sale.id)),
        db.payments
          .where('party_id')
          .equals(customerId)
          .toArray()
          .then((rows) => rows.filter((p) => p.deleted_at === null && p.party_type === 'customer')),
      ])
    );

    const priorSales = sales.filter(
      (s) =>
        s.id !== sale.id &&
        (s.bill_date < sale.bill_date ||
          (s.bill_date === sale.bill_date && s.created_at < sale.created_at))
    );

    // STEP 1a: previous balance from the frozen `balanceBefore` reference
    // (strictly before (bill_date, created_at)); arithmetic fallback only if
    // the reference refuses a row (guard).
    return balanceBeforeSafe(
      'customer',
      customerId,
      customer.opening_balance,
      priorSales,
      payments,
      { date: sale.bill_date, createdAt: sale.created_at }
    );
  }

  async create(input: CustomerInput, user: CurrentUser): Promise<CustomerRecord> {
    assertPermission(user, 'customer:create');

    const record: CustomerRecord = {
      id: generateUUID(),
      name: input.name.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      opening_balance: Math.round(input.opening_balance),
      notes: input.notes?.trim() ?? '',
      status: 'active',
      ...buildCreateMeta(user),
    };

    await db.transaction('rw', [db.customers, db.sales, db.payments, db.sync_queue], async () => {
      await db.customers.add(record);
      // STEP 1a §4.3: opening-balance edits (incl. create) refresh the party's
      // per-bill cache inside the same transaction. Derived writes never enqueue.
      await refreshCustomerPartyCache(record.id);
      await enqueueSync(
        'customers',
        record.id,
        'create',
        record as unknown as Record<string, unknown>,
        user
      );
    });

    return record;
  }

  async update(id: string, input: CustomerInput, user: CurrentUser): Promise<CustomerRecord> {
    assertPermission(user, 'customer:update');

    return db.transaction('rw', [db.customers, db.sales, db.payments, db.sync_queue], async () => {
      const existing = await db.customers.get(id);
      if (!existing || existing.deleted_at !== null) {
        throw new Error('Customer not found');
      }

      const patch = {
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        opening_balance: Math.round(input.opening_balance),
        notes: input.notes?.trim() ?? '',
        ...buildUpdateMeta(),
      };

      const updated: CustomerRecord = { ...existing, ...patch };
      await db.customers.update(id, patch);
      // Opening balance changed -> per-bill allocations may move (refresh only
      // writes rows whose cache values actually changed; never enqueues).
      await refreshCustomerPartyCache(id);
      await enqueueSync(
        'customers',
        id,
        'update',
        updated as unknown as Record<string, unknown>,
        user
      );
      return updated;
    });
  }

  async softDelete(id: string, user: CurrentUser): Promise<void> {
    assertPermission(user, 'customer:delete');
    const now = new Date().toISOString();

    await db.transaction('rw', [db.customers, db.sync_queue], async () => {
      const existing = await db.customers.get(id);
      if (!existing || existing.deleted_at !== null) return;
      const patch = { deleted_at: now, ...buildUpdateMeta() };
      await db.customers.update(id, patch);
      await enqueueSync(
        'customers',
        id,
        'delete',
        { ...existing, ...patch } as unknown as Record<string, unknown>,
        user
      );
    });
  }
}
