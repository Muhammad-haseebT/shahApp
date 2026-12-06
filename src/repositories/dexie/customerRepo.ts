import { db } from '../../db/database';
import { getTodayISODate } from '../../lib/formatters';
import {
  balanceBefore,
  computePartyLedger,
  isOverdue,
  type LedgerBill,
  type LedgerPayment,
  type PartyLedger,
} from '../../lib/money/partyLedger';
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
  assertPermission,
  buildCreateMeta,
  buildUpdateMeta,
  computeSaleStatus,
  enqueueSync,
} from './helpers';

function toLedgerBills(sales: SaleRecord[]): LedgerBill[] {
  return sales.map((s) => ({
    id: s.id,
    date: s.bill_date,
    createdAt: s.created_at,
    total: s.total_amount,
    initialPaid: s.paid_amount,
    void: false,
    deleted: s.deleted_at !== null,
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

function buildCustomerWithBalance(
  customer: CustomerRecord,
  sales: SaleRecord[],
  payments: PaymentRecord[]
): CustomerWithBalance {
  const ledger = computePartyLedger(
    customer.opening_balance,
    toLedgerBills(sales),
    toLedgerPayments(payments)
  );
  const totalPurchases = sales.reduce((sum, s) => sum + s.total_amount, 0);
  const balanceReceivable = ledger.balance;
  const today = getTodayISODate();
  const allocById = new Map(ledger.bills.map((b) => [b.id, b]));
  const hasOverdue = sales.some((s) => {
    const alloc = allocById.get(s.id);
    return alloc ? isOverdue(alloc.balance, s.due_date, today) : false;
  });

  let computedStatus: ComputedPartyStatus = 'paid';
  if (balanceReceivable < 0) {
    computedStatus = 'advance';
  } else if (balanceReceivable > 0) {
    if (hasOverdue) {
      computedStatus = 'overdue';
    } else if (payments.length > 0 || sales.some((s) => s.paid_amount > 0)) {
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

      return customers
        .map((c) =>
          buildCustomerWithBalance(
            c,
            sales.filter((s) => s.customer_id === c.id),
            payments.filter((p) => p.party_id === c.id)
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
          .filter((s) => s.deleted_at === null)
          .toArray(),
        db.payments
          .where('party_id')
          .equals(id)
          .filter((p) => p.deleted_at === null && p.party_type === 'customer')
          .toArray(),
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
          .filter((s) => s.deleted_at === null && s.id !== sale.id)
          .toArray(),
        db.payments
          .where('party_id')
          .equals(customerId)
          .filter((p) => p.deleted_at === null && p.party_type === 'customer')
          .toArray(),
      ])
    );

    return balanceBefore(
      customer.opening_balance,
      toLedgerBills(sales),
      toLedgerPayments(payments),
      { date: sale.bill_date, createdAt: sale.created_at }
    );
  }

  async getPartyLedger(partyId: string): Promise<PartyLedger> {
    const customer = await db.customers.get(partyId);
    if (!customer || customer.deleted_at !== null) {
      return computePartyLedger(0, [], []);
    }
    const [sales, payments] = await db.transaction('r', [db.sales, db.payments], async () =>
      Promise.all([
        db.sales
          .where('customer_id')
          .equals(partyId)
          .filter((s) => s.deleted_at === null)
          .toArray(),
        db.payments
          .where('party_id')
          .equals(partyId)
          .filter((p) => p.deleted_at === null && p.party_type === 'customer')
          .toArray(),
      ])
    );
    return computePartyLedger(
      customer.opening_balance,
      toLedgerBills(sales),
      toLedgerPayments(payments)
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

    await db.transaction('rw', [db.customers, db.sync_queue], async () => {
      await db.customers.add(record);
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

    return db.transaction('rw', [db.customers, db.sync_queue], async () => {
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
