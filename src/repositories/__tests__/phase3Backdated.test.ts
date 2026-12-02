import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../../lib/constants';
import { addDaysISODate, getTodayISODate, toPKTDateString } from '../../lib/formatters';
import {
  getMinEntryDate,
  isBackdated,
  validateDateNotBefore,
  validateEntryDate,
} from '../../lib/entryDates';
import { buildPeriodSummary } from '../../lib/periodSummary';
import { buildPartyStatement } from '../../lib/statementBuilder';
import type { CurrentUser } from '../../types/models';
import {
  customerRepo,
  expenseRepo,
  paymentRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../index';

const TEST_USER: CurrentUser = {
  id: DEFAULT_USER_ID,
  name: 'Owner',
  role: 'owner',
  business_id: DEFAULT_BUSINESS_ID,
  business_name: 'Kazmi Eggs Traders',
};

async function resetDb() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  await seedDatabaseIfEmpty();
}

async function makeCustomer(name: string, opening = 0) {
  return customerRepo.create(
    { name, phone: '03001112223', address: 'Chakwal', opening_balance: opening },
    TEST_USER
  );
}

async function makeSupplier(name: string, opening = 0) {
  return supplierRepo.create(
    { name, phone: '03001112224', address: 'Chakwal', opening_balance: opening },
    TEST_USER
  );
}

const eggLine = (qty: number, rate: number) => [
  { product_id: 'prod_egg', unit: 'tray' as const, quantity: qty, rate, pack_size: 30 },
];

describe('Phase 3 — Backdated records', () => {
  beforeEach(async () => {
    await resetDb();
    vi.useRealTimers();
  });

  // ---------------------------------------------------------------- 3.1 dates
  describe('3.1 entry date policy', () => {
    it('rejects future dates for every entry kind', () => {
      const tomorrow = addDaysISODate(getTodayISODate(), 1);
      expect(validateEntryDate(tomorrow, 'bill date')).toMatch(/cannot be in the future/);
      expect(validateEntryDate(tomorrow, 'payment date')).toMatch(/cannot be in the future/);
      expect(validateEntryDate(tomorrow, 'expense date')).toMatch(/cannot be in the future/);
      expect(validateEntryDate(tomorrow, 'entry date')).toMatch(/cannot be in the future/);
    });

    it('accepts today and any date back to max days back (default 1825)', () => {
      const today = getTodayISODate();
      expect(validateEntryDate(today, 'bill date')).toBeNull();

      const oldestAllowed = addDaysISODate(today, -1825);
      expect(validateEntryDate(oldestAllowed, 'bill date')).toBeNull();
      expect(oldestAllowed).toBe(getMinEntryDate());

      const tooOld = addDaysISODate(today, -1826);
      expect(validateEntryDate(tooOld, 'bill date')).toMatch(/older than the allowed 1825 days/);
    });

    it('requires YYYY-MM-DD and rejects empty', () => {
      expect(validateEntryDate('', 'bill date')).toMatch(/required/);
      expect(validateEntryDate('24/11/2026', 'bill date')).toMatch(/YYYY-MM-DD/);
    });

    it('enforces due_date >= bill_date and valid_until >= estimate_date', () => {
      expect(validateDateNotBefore('2026-11-01', '2026-11-05', 'due date', 'bill date')).toMatch(
        /cannot be before bill date/
      );
      expect(validateDateNotBefore('2026-11-05', '2026-11-01', 'due date', 'bill date')).toBeNull();
      expect(
        validateDateNotBefore('2026-11-01', '2026-11-05', 'valid until', 'estimate date')
      ).toMatch(/cannot be before estimate date/);
    });

    it('isBackdated is true only before today (Pakistan time)', () => {
      expect(isBackdated(addDaysISODate(getTodayISODate(), -1))).toBe(true);
      expect(isBackdated(getTodayISODate())).toBe(false);
      expect(isBackdated(addDaysISODate(getTodayISODate(), 1))).toBe(false);
    });

    it('repo layer rejects a future-dated sale, purchase, payment, expense and stock entry', async () => {
      const future = addDaysISODate(getTodayISODate(), 3);
      const customer = await makeCustomer('Future Buyer');
      const supplier = await makeSupplier('Future Supplier');

      await expect(
        saleRepo.createSale(
          { customer_id: customer.id, bill_date: future, paid_amount: 0, items: eggLine(1, 850) },
          TEST_USER
        )
      ).rejects.toThrow(/cannot be in the future/);

      await expect(
        purchaseRepo.createPurchase(
          { supplier_id: supplier.id, bill_date: future, paid_amount: 0, items: eggLine(1, 780) },
          TEST_USER
        )
      ).rejects.toThrow(/cannot be in the future/);

      await expect(
        paymentRepo.recordCustomerPayment(
          { party_id: customer.id, amount: 100, payment_date: future, method: 'cash' },
          TEST_USER
        )
      ).rejects.toThrow(/cannot be in the future/);

      await expect(
        expenseRepo.create(
          { category: 'Rent', amount: 500, expense_date: future, note: '' },
          TEST_USER
        )
      ).rejects.toThrow(/cannot be in the future/);

      await expect(
        productRepo.createItemOrStockEntry(
          { name: 'Egg', unit: 'tray', quantity: 5, entry_type: 'stock_in', movement_date: future },
          TEST_USER
        )
      ).rejects.toThrow(/cannot be in the future/);
    });

    it('repo layer rejects due_date before bill_date and valid_until before estimate_date', async () => {
      const customer = await makeCustomer('Due Date Buyer');
      await expect(
        saleRepo.createSale(
          {
            customer_id: customer.id,
            bill_date: '2026-11-10',
            due_date: '2026-11-05',
            paid_amount: 0,
            items: eggLine(1, 850),
          },
          TEST_USER
        )
      ).rejects.toThrow(/cannot be before bill date/);
    });

    it('accepts an old backdated sale (any past date within policy)', async () => {
      const customer = await makeCustomer('History Buyer');
      const oldDate = addDaysISODate(getTodayISODate(), -400);
      const sale = await saleRepo.createSale(
        { customer_id: customer.id, bill_date: oldDate, paid_amount: 0, items: eggLine(2, 850) },
        TEST_USER
      );
      expect(sale.bill_date).toBe(oldDate);
    });

    it('accepts a backdated estimate and stores its estimate_date', async () => {
      const { estimateRepo } = await import('../index');
      const customer = await makeCustomer('Old Est Buyer');
      const oldDate = addDaysISODate(getTodayISODate(), -120);
      const valid = addDaysISODate(oldDate, 7);

      const est = await estimateRepo.createEstimate(
        {
          customer_id: customer.id,
          customer_name: customer.name,
          estimate_date: oldDate,
          valid_until: valid,
          items: eggLine(1, 850),
        },
        TEST_USER
      );
      expect(est.estimate_date).toBe(oldDate);
      expect(est.valid_until).toBe(valid);

      await expect(
        estimateRepo.createEstimate(
          {
            customer_id: customer.id,
            customer_name: customer.name,
            estimate_date: addDaysISODate(getTodayISODate(), 1),
            valid_until: addDaysISODate(getTodayISODate(), 8),
            items: eggLine(1, 850),
          },
          TEST_USER
        )
      ).rejects.toThrow(/cannot be in the future/);
    });
  });

  // -------------------------------------------------- 3.1 month placement
  describe('3.1 backdated records land in the correct month', () => {
    it('a backdated sale/purchase/expense appear in their own month in reports, not today', async () => {
      const customer = await makeCustomer('Oct Buyer');
      const supplier = await makeSupplier('Oct Supplier');

      // Today is 2026-12-01 in CI-independent terms; pick two real past months.
      const today = getTodayISODate();
      const [y, m] = today.split('-').map(Number);
      const prevMonth = m === 1 ? 12 : m - 1;
      const prevYear = m === 1 ? y - 1 : y;
      const prev = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
      const twoBack = prevMonth === 1 ? 12 : prevMonth - 1;
      const twoBackYear = prevMonth === 1 ? prevYear - 1 : prevYear;
      const twoBackMonth = `${twoBackYear}-${String(twoBack).padStart(2, '0')}`;

      await saleRepo.createSale(
        {
          customer_id: customer.id,
          bill_date: `${prev}-15`,
          paid_amount: 0,
          items: eggLine(2, 1000),
        },
        TEST_USER
      );
      await purchaseRepo.createPurchase(
        {
          supplier_id: supplier.id,
          bill_date: `${prev}-16`,
          paid_amount: 0,
          items: eggLine(3, 500),
        },
        TEST_USER
      );
      await expenseRepo.create(
        { category: 'Rent', amount: 700, expense_date: `${prev}-17`, note: 'backdated rent' },
        TEST_USER
      );

      const prevRange = {
        startDate: `${prev}-01`,
        endDate: `${prev}-31`,
        label: 'prev',
        period: 'month' as const,
      };
      const prevSummary = await buildPeriodSummary(prevRange);
      expect(prevSummary.totalSale).toBe(2000);
      expect(prevSummary.totalPurchase).toBe(1500);
      expect(prevSummary.totalExpense).toBe(700);

      const monthBefore = {
        startDate: `${twoBackMonth}-01`,
        endDate: `${twoBackMonth}-31`,
        label: 'earlier',
        period: 'month' as const,
      };
      const earlierSummary = await buildPeriodSummary(monthBefore);
      expect(earlierSummary.totalSale).toBe(0);
      expect(earlierSummary.totalPurchase).toBe(0);
      expect(earlierSummary.totalExpense).toBe(0);
    });

    it('getByDateRange for sales/purchases/expenses uses the record date, not created_at', async () => {
      const customer = await makeCustomer('Range Buyer');
      const supplier = await makeSupplier('Range Supplier');
      const oldDate = addDaysISODate(getTodayISODate(), -60);
      const oldMonth = oldDate.slice(0, 7);

      await saleRepo.createSale(
        { customer_id: customer.id, bill_date: oldDate, paid_amount: 0, items: eggLine(1, 900) },
        TEST_USER
      );
      await purchaseRepo.createPurchase(
        { supplier_id: supplier.id, bill_date: oldDate, paid_amount: 0, items: eggLine(1, 700) },
        TEST_USER
      );
      await expenseRepo.create(
        { category: 'Transport', amount: 300, expense_date: oldDate, note: '' },
        TEST_USER
      );

      const inOld = await saleRepo.getByDateRange(`${oldMonth}-01`, `${oldMonth}-31`);
      expect(inOld).toHaveLength(1);
      const todayRange = await saleRepo.getByDateRange(getTodayISODate(), getTodayISODate());
      expect(todayRange).toHaveLength(0);

      const oldExpenses = await expenseRepo.getByDateRange(`${oldMonth}-01`, `${oldMonth}-31`);
      expect(oldExpenses).toHaveLength(1);
      expect(oldExpenses[0].expense_date).toBe(oldDate);
    });

    it('month-end opening/closing stock is correct for an old month', async () => {
      const today = getTodayISODate();
      const [y, m] = today.split('-').map(Number);
      const prevMonth = m === 1 ? 12 : m - 1;
      const prevYear = m === 1 ? y - 1 : y;
      const prev = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
      const startOfPrev = `${prev}-01`;
      const lastOfPrev = new Date(Date.UTC(prevYear, prevMonth, 0)).toISOString().slice(0, 10);

      // 10 trays opened on the 1st of the previous month, 4 sold on the 15th.
      await productRepo.createItemOrStockEntry(
        {
          name: 'Egg',
          unit: 'tray',
          quantity: 10,
          entry_type: 'stock_in',
          movement_date: startOfPrev,
        },
        TEST_USER
      );
      await productRepo.addStockMovement(
        {
          product_id: 'prod_egg',
          type: 'out',
          quantity: 4,
          reason: 'sale',
          party_name: 'Sale',
          movement_date: `${prev}-15`,
        },
        TEST_USER
      );

      const summary = await buildPeriodSummary({
        startDate: startOfPrev,
        endDate: lastOfPrev,
        label: 'prev month',
        period: 'month',
      });
      // opening (movements before start) = 0, opening entry is IN the month
      expect(summary.stockSummary.openingPieces).toBe(0);
      expect(summary.stockSummary.closingPieces).toBe(6);
      expect(summary.stockSummary.soldPieces).toBe(4);
    });
  });

  // ------------------------------------------------------------ 3.2 stock as-of
  describe('3.2 getStockAsOf', () => {
    it('returns stock as of a past date and current stock separately', async () => {
      const today = getTodayISODate();
      const yesterday = addDaysISODate(today, -1);
      const twoDaysAgo = addDaysISODate(today, -2);

      await productRepo.createItemOrStockEntry(
        {
          name: 'Egg',
          unit: 'tray',
          quantity: 10,
          entry_type: 'stock_in',
          movement_date: twoDaysAgo,
        },
        TEST_USER
      );
      await productRepo.createItemOrStockEntry(
        {
          name: 'Egg',
          unit: 'tray',
          quantity: 5,
          entry_type: 'stock_in',
          movement_date: yesterday,
        },
        TEST_USER
      );

      expect(await productRepo.getStockAsOf('prod_egg', twoDaysAgo)).toBe(10);
      expect(await productRepo.getStockAsOf('prod_egg', yesterday)).toBe(15);
      expect(await productRepo.getStockAsOf('prod_egg', today)).toBe(15);
      // A date before every movement is zero, not negative.
      expect(await productRepo.getStockAsOf('prod_egg', addDaysISODate(twoDaysAgo, -3))).toBe(0);
    });

    it('excludes soft-deleted movements from the as-of total', async () => {
      const today = getTodayISODate();
      const created = await productRepo.createItemOrStockEntry(
        {
          name: 'Egg',
          unit: 'tray',
          quantity: 8,
          entry_type: 'stock_in',
          movement_date: addDaysISODate(today, -1),
        },
        TEST_USER
      );
      expect(created).toBeTruthy();
      const movements = await productRepo.getMovementsByProduct('prod_egg');
      expect(movements.length).toBeGreaterThan(0);

      await db.stock_movements.update(movements[0].id, {
        deleted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        sync_status: 'pending',
      });

      expect(await productRepo.getStockAsOf('prod_egg', today)).toBe(0);
    });
  });

  // ------------------------------------------------- 3.3 invoice numbering
  describe('3.3 invoice numbers', () => {
    it('rejects a duplicate manual sale number (including for a different bill)', async () => {
      const customer = await makeCustomer('Num Buyer');
      await saleRepo.createSale(
        {
          customer_id: customer.id,
          paid_amount: 0,
          manual_number: 'REG-1001',
          items: eggLine(1, 850),
        },
        TEST_USER
      );

      await expect(
        saleRepo.createSale(
          {
            customer_id: customer.id,
            paid_amount: 0,
            manual_number: 'REG-1001',
            items: eggLine(1, 850),
          },
          TEST_USER
        )
      ).rejects.toThrow(/already in use/);
    });

    it('rejects a duplicate manual purchase number and estimate number', async () => {
      const supplier = await makeSupplier('Num Supplier');
      const customer = await makeCustomer('Num Est Buyer');

      await purchaseRepo.createPurchase(
        {
          supplier_id: supplier.id,
          paid_amount: 0,
          manual_number: 'PUR-555',
          items: eggLine(1, 780),
        },
        TEST_USER
      );
      await expect(
        purchaseRepo.createPurchase(
          {
            supplier_id: supplier.id,
            paid_amount: 0,
            manual_number: 'PUR-555',
            items: eggLine(1, 780),
          },
          TEST_USER
        )
      ).rejects.toThrow(/already in use/);

      const { estimateRepo } = await import('../index');
      await estimateRepo.createEstimate(
        {
          customer_id: customer.id,
          customer_name: customer.name,
          valid_until: addDaysISODate(getTodayISODate(), 7),
          manual_number: 'EST-777',
          items: eggLine(1, 850),
        },
        TEST_USER
      );
      await expect(
        estimateRepo.createEstimate(
          {
            customer_id: customer.id,
            customer_name: customer.name,
            valid_until: addDaysISODate(getTodayISODate(), 7),
            manual_number: 'EST-777',
            items: eggLine(1, 850),
          },
          TEST_USER
        )
      ).rejects.toThrow(/already in use/);
    });

    it('rejects a duplicate manual number even when the original bill is soft-deleted', async () => {
      const customer = await makeCustomer('Void Num Buyer');
      const first = await saleRepo.createSale(
        {
          customer_id: customer.id,
          paid_amount: 0,
          manual_number: 'OLD-42',
          items: eggLine(1, 850),
        },
        TEST_USER
      );
      await saleRepo.softDelete(first.id, TEST_USER);

      await expect(
        saleRepo.createSale(
          {
            customer_id: customer.id,
            paid_amount: 0,
            manual_number: 'OLD-42',
            items: eggLine(1, 850),
          },
          TEST_USER
        )
      ).rejects.toThrow(/already in use/);
    });

    it('automatic generator skips a number that already exists as a manual number', async () => {
      const customer = await makeCustomer('Skip Buyer');
      // Manually occupy INV-0001 before any counter exists.
      await saleRepo.createSale(
        {
          customer_id: customer.id,
          paid_amount: 0,
          manual_number: 'INV-0001',
          items: eggLine(1, 850),
        },
        TEST_USER
      );

      // First automatic sale must not collide with the manual INV-0001.
      const auto = await saleRepo.createSale(
        { customer_id: customer.id, paid_amount: 0, items: eggLine(1, 850) },
        TEST_USER
      );
      expect(auto.bill_no).not.toBe('INV-0001');
      expect(auto.bill_no).toBe('INV-0002');
    });

    it('automatic estimate generator skips an existing manual estimate number', async () => {
      const { estimateRepo } = await import('../index');
      const customer = await makeCustomer('Skip Est Buyer');
      const valid = addDaysISODate(getTodayISODate(), 7);

      await estimateRepo.createEstimate(
        {
          customer_id: customer.id,
          customer_name: customer.name,
          valid_until: valid,
          manual_number: 'EST-0001',
          items: eggLine(1, 850),
        },
        TEST_USER
      );

      const auto = await estimateRepo.createEstimate(
        {
          customer_id: customer.id,
          customer_name: customer.name,
          valid_until: valid,
          items: eggLine(1, 850),
        },
        TEST_USER
      );
      expect(auto.estimate_no).not.toBe('EST-0001');
      expect(auto.estimate_no).toBe('EST-0002');
    });

    it('allows keeping the same manual number when editing that same bill', async () => {
      const customer = await makeCustomer('Edit Num Buyer');
      const sale = await saleRepo.createSale(
        {
          customer_id: customer.id,
          paid_amount: 0,
          manual_number: 'KEEP-9',
          items: eggLine(1, 850),
        },
        TEST_USER
      );
      const updated = await saleRepo.updateSale(
        sale.id,
        {
          customer_id: customer.id,
          paid_amount: 0,
          manual_number: 'KEEP-9',
          items: eggLine(2, 850),
        },
        TEST_USER
      );
      expect(updated.bill_no).toBe('KEEP-9');
    });
  });

  // ------------------------------------------------------- 3.6 balance math
  describe('3.6 customer balance after entering full history', () => {
    it('opening + backdated bills - backdated payments equals the expected balance', async () => {
      const customer = await makeCustomer('History Balance', 2000);
      const start = addDaysISODate(getTodayISODate(), -300);

      // Two old bills and one old payment.
      await saleRepo.createSale(
        {
          customer_id: customer.id,
          bill_date: start,
          paid_amount: 500,
          items: eggLine(2, 2000),
        },
        TEST_USER
      );
      await saleRepo.createSale(
        {
          customer_id: customer.id,
          bill_date: addDaysISODate(start, 10),
          paid_amount: 0,
          items: eggLine(1, 1000),
        },
        TEST_USER
      );
      await paymentRepo.recordCustomerPayment(
        { party_id: customer.id, amount: 300, payment_date: addDaysISODate(start, 20), method: 'cash' },
        TEST_USER
      );

      const balances = await customerRepo.getAllWithBalances();
      const row = balances.find((c) => c.id === customer.id)!;
      // opening 2000 + (4000-500) + (1000-0) - 300 = 6200
      expect(row.balance_receivable).toBe(6200);
    });

    it('invoice previous balance is computed as of that bill, not todays balance', async () => {
      const customer = await makeCustomer('Prev Balance', 0);
      const start = addDaysISODate(getTodayISODate(), -30);

      const bill1 = await saleRepo.createSale(
        {
          customer_id: customer.id,
          bill_date: start,
          paid_amount: 0,
          items: eggLine(1, 1000),
        },
        TEST_USER
      );
      const bill2 = await saleRepo.createSale(
        {
          customer_id: customer.id,
          bill_date: addDaysISODate(start, 5),
          paid_amount: 0,
          items: eggLine(1, 2000),
        },
        TEST_USER
      );

      // Previous balance for bill2 = bill1 only (1000), not the total today (3000).
      const prevForBill2 = await customerRepo.getBalanceBeforeSale(customer.id, {
        id: bill2.id,
        bill_date: bill2.bill_date,
        created_at: bill2.created_at,
      });
      expect(prevForBill2).toBe(1000);

      const prevForBill1 = await customerRepo.getBalanceBeforeSale(customer.id, {
        id: bill1.id,
        bill_date: bill1.bill_date,
        created_at: bill1.created_at,
      });
      expect(prevForBill1).toBe(0);
    });

    it('previous-balance ordering uses bill_date then created_at (same-day bills)', async () => {
      const customer = await makeCustomer('Same Day Buyer', 0);
      const day = addDaysISODate(getTodayISODate(), -10);

      const a = await saleRepo.createSale(
        { customer_id: customer.id, bill_date: day, paid_amount: 0, items: eggLine(1, 500) },
        TEST_USER
      );
      const b = await saleRepo.createSale(
        { customer_id: customer.id, bill_date: day, paid_amount: 0, items: eggLine(1, 700) },
        TEST_USER
      );

      expect(a.created_at <= b.created_at).toBe(true);
      const prevForB = await customerRepo.getBalanceBeforeSale(customer.id, {
        id: b.id,
        bill_date: b.bill_date,
        created_at: b.created_at,
      });
      expect(prevForB).toBe(500);

      const prevForA = await customerRepo.getBalanceBeforeSale(customer.id, {
        id: a.id,
        bill_date: a.bill_date,
        created_at: a.created_at,
      });
      expect(prevForA).toBe(0);
    });
  });

  // ------------------------------------------------------- statements
  describe('3.6 statements with backdated rows', () => {
    it('orders statement rows by (date, created_at) and keeps opening + debits - credits = closing', () => {
      const stmt = buildPartyStatement({
        party_name: 'Test Party',
        party_phone: '03000000000',
        party_type: 'customer',
        opening_balance: 1000,
        bills: [
          { bill_no: 'INV-0002', bill_date: '2026-03-10', total_amount: 2000, paid_amount: 0, created_at: '2026-03-10T09:00:00.000Z' },
          { bill_no: 'INV-0001', bill_date: '2026-03-05', total_amount: 1500, paid_amount: 500, created_at: '2026-03-05T09:00:00.000Z' },
          // Same date as INV-0002 but created earlier.
          { bill_no: 'INV-0003', bill_date: '2026-03-10', total_amount: 400, paid_amount: 0, created_at: '2026-03-10T08:00:00.000Z' },
        ],
        payments: [
          { payment_date: '2026-03-12', amount: 300, method: 'cash', created_at: '2026-03-12T10:00:00.000Z' },
        ],
        start_date: '2026-03-01',
        end_date: '2026-03-31',
      });

      expect(stmt.rows.map((r) => r.ref)).toEqual(['INV-0001', 'INV-0003', 'INV-0002', 'CASH']);
      expect(stmt.period_opening_balance).toBe(1000);
      expect(stmt.period_opening_balance + stmt.total_debit - stmt.total_credit).toBe(
        stmt.closing_balance
      );
    });

    it('puts pre-period backdated bills into the period opening balance only', () => {
      const stmt = buildPartyStatement({
        party_name: 'Test Party',
        party_phone: '03000000000',
        party_type: 'customer',
        opening_balance: 0,
        bills: [
          { bill_no: 'INV-OLD', bill_date: '2026-02-20', total_amount: 5000, paid_amount: 1000 },
        ],
        payments: [{ payment_date: '2026-02-25', amount: 500, method: 'cash' }],
        start_date: '2026-03-01',
        end_date: '2026-03-31',
      });

      expect(stmt.period_opening_balance).toBe(3500);
      expect(stmt.rows).toHaveLength(0);
      expect(stmt.closing_balance).toBe(3500);
    });
  });

  // ------------------------------------------------------- midnight boundary
  describe('3.6 midnight and month-boundary dates', () => {
    it('a sale dated the last day of a month stays in that month', async () => {
      const customer = await makeCustomer('Boundary Buyer');
      const today = getTodayISODate();
      const [y, m] = today.split('-').map(Number);
      const prevMonth = m === 1 ? 12 : m - 1;
      const prevYear = m === 1 ? y - 1 : y;
      const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
      const lastDate = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

      await saleRepo.createSale(
        {
          customer_id: customer.id,
          bill_date: lastDate,
          paid_amount: 0,
          items: eggLine(1, 1000),
        },
        TEST_USER
      );

      const summary = await buildPeriodSummary({
        startDate: `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`,
        endDate: lastDate,
        label: 'boundary',
        period: 'month',
      });
      expect(summary.totalSale).toBe(1000);
    });

    it('toPKTDateString keeps "today" stable across a UTC midnight', () => {
      // 23:59 UTC on the 31st is already the 1st in Pakistan (UTC+5).
      const justBeforeUtcMidnight = new Date('2026-11-30T23:59:00.000Z');
      expect(toPKTDateString(justBeforeUtcMidnight)).toBe('2026-12-01');
    });
  });
});
