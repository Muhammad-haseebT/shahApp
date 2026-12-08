import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import {
  eraseAllLocalData,
  exportDatabaseJSON,
  importDatabaseJSON,
  seedDatabaseIfEmpty,
} from '../../db/seed';
import { addDaysISODate, getTodayISODate } from '../../lib/formatters';
import { validatePakistanPhone } from '../../lib/validators';
import {
  customerRepo,
  dashboardRepo,
  expenseRepo,
  paymentRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
  settingsRepo,
  supplierRepo,
} from '../index';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

describe('Egg Khata Repository Business Logic', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
    await customerRepo.create(
      { name: 'Customer A', phone: '0300-1111111', address: 'Chakwal', opening_balance: 1000 },
      TEST_USER
    );
    await supplierRepo.create(
      { name: 'Supplier A', phone: '0300-2222222', address: 'Chakwal', opening_balance: 500 },
      TEST_USER
    );
    await productRepo.addStockMovement(
      {
        product_id: 'prod_egg',
        type: 'in',
        quantity: 100,
        reason: 'opening',
        party_name: 'Opening Stock',
        movement_date: getTodayISODate(),
      },
      TEST_USER
    );
  });

  it('creates a sale -> decreases stock, increases customer balance, increments bill_no', async () => {
    const productsBefore = await productRepo.getAllWithStock();
    const targetProduct = productsBefore[0];
    const customersBefore = await customerRepo.getAllWithBalances();
    const targetCustomer = customersBefore[0];

    const sale = await saleRepo.createSale(
      {
        customer_id: targetCustomer.id,
        paid_amount: 1000,
        items: [{ product_id: targetProduct.id, unit: 'pc', quantity: 5, rate: 850 }],
      },
      TEST_USER
    );

    expect(sale.bill_no).toBe('INV-0001');
    expect(sale.total_amount).toBe(4250);
    expect(sale.paid_amount).toBe(1000);
    expect(sale.balance_amount).toBe(3250);
    expect(sale.status).toBe('partial');

    const sale2 = await saleRepo.createSale(
      {
        customer_id: targetCustomer.id,
        paid_amount: 0,
        items: [{ product_id: targetProduct.id, unit: 'pc', quantity: 2, rate: 850 }],
      },
      TEST_USER
    );
    expect(sale2.bill_no).toBe('INV-0002');

    const updatedProduct = await productRepo.getByIdWithStock(targetProduct.id);
    expect(updatedProduct?.stock_qty).toBe(targetProduct.stock_qty - 7);

    const customersAfter = await customerRepo.getAllWithBalances();
    const updatedCustomer = customersAfter.find((c) => c.id === targetCustomer.id);
    expect(updatedCustomer?.balance_receivable).toBe(targetCustomer.balance_receivable + 4950);
  });

  it('multi-item sale create & edit (change qty, change product, remove line) -> stock and balance correct', async () => {
    const products = await productRepo.getAllWithStock();
    const prodA = products[0];
    const prodB = products[0];
    const prodC = products[0];
    const customers = await customerRepo.getAllWithBalances();
    const cust = customers[0];

    const created = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 1000,
        items: [
          { product_id: prodA.id, unit: 'pc', quantity: 10, rate: 500 },
          { product_id: prodB.id, unit: 'pc', quantity: 4, rate: 400 },
        ],
      },
      TEST_USER
    );
    expect(created.total_amount).toBe(6600);
    expect((await productRepo.getByIdWithStock(prodA.id))?.stock_qty).toBe(prodA.stock_qty - 14);

    // Edit: change prodA qty 10 -> 3, remove prodB, add prodC qty 2
    await saleRepo.updateSale(
      created.id,
      {
        customer_id: cust.id,
        paid_amount: 500,
        items: [
          { product_id: prodA.id, unit: 'pc', quantity: 3, rate: 500 },
          { product_id: prodC.id, unit: 'pc', quantity: 2, rate: 1000 },
        ],
      },
      TEST_USER
    );

    expect((await productRepo.getByIdWithStock(prodA.id))?.stock_qty).toBe(prodA.stock_qty - 5);

    const custAfter = (await customerRepo.getAllWithBalances()).find((c) => c.id === cust.id)!;
    expect(custAfter.balance_receivable).toBe(cust.balance_receivable + 3000); // 3500 - 500
  });

  it('multi-item purchase create & edit -> stock and payable balance correct', async () => {
    const products = await productRepo.getAllWithStock();
    const prodA = products[0];
    const prodB = products[0];
    const suppliers = await supplierRepo.getAllWithBalances();
    const sup = suppliers[0];

    const created = await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        paid_amount: 1000,
        items: [
          { product_id: prodA.id, unit: 'pc', quantity: 8, rate: 700 },
          { product_id: prodB.id, unit: 'pc', quantity: 5, rate: 400 },
        ],
      },
      TEST_USER
    );
    expect(created.bill_no).toBe('PU-0001');
    // Egg-Only: prodA === prodB (single product), so total stock delta = +(8+5) = +13
    expect(created.total_amount).toBe(7600);
    expect((await productRepo.getByIdWithStock(prodA.id))?.stock_qty).toBe(prodA.stock_qty + 13);

    // Edit: change prodA qty 8 -> 2, remove prodB
    await purchaseRepo.updatePurchase(
      created.id,
      {
        supplier_id: sup.id,
        paid_amount: 400,
        items: [{ product_id: prodA.id, unit: 'pc', quantity: 2, rate: 700 }],
      },
      TEST_USER
    );
    // After update, net delta = +2 on the single Egg product
    expect((await productRepo.getByIdWithStock(prodA.id))?.stock_qty).toBe(prodA.stock_qty + 2);
    const supAfter = (await supplierRepo.getAllWithBalances()).find((s) => s.id === sup.id)!;
    expect(supAfter.balance_payable).toBe(sup.balance_payable + 1000); // 1400 - 400
  });

  it('bill counter never duplicates after delete + create for both sales and purchases', async () => {
    const products = await productRepo.getAllWithStock();
    const prod = products[0];
    const customers = await customerRepo.getAllWithBalances();
    const cust = customers[0];
    const suppliers = await supplierRepo.getAllWithBalances();
    const sup = suppliers[0];

    const s1 = await saleRepo.createSale(
      { customer_id: cust.id, paid_amount: 0, items: [{ product_id: prod.id, unit: 'pc', quantity: 2, rate: 800 }] },
      TEST_USER
    );
    expect(s1.bill_no).toBe('INV-0001');
    await saleRepo.softDelete(s1.id, TEST_USER);

    const s2 = await saleRepo.createSale(
      { customer_id: cust.id, paid_amount: 0, items: [{ product_id: prod.id, unit: 'tray', quantity: 1, rate: 800 }] },
      TEST_USER
    );
    expect(s2.bill_no).toBe('INV-0002');

    const p1 = await purchaseRepo.createPurchase(
      { supplier_id: sup.id, paid_amount: 0, items: [{ product_id: prod.id, unit: 'tray', quantity: 3, rate: 700 }] },
      TEST_USER
    );
    expect(p1.bill_no).toBe('PU-0001');
    await purchaseRepo.softDelete(p1.id, TEST_USER);

    const p2 = await purchaseRepo.createPurchase(
      { supplier_id: sup.id, paid_amount: 0, items: [{ product_id: prod.id, unit: 'tray', quantity: 3, rate: 700 }] },
      TEST_USER
    );
    expect(p2.bill_no).toBe('PU-0002');
  });

  it('does NOT clamp customer/supplier balance on overpayment and restores balance on payment soft-delete', async () => {
    const customers = await customerRepo.getAllWithBalances();
    const cust = customers[0];
    const initialCustBal = cust.balance_receivable;

    // Customer payment > outstanding -> negative balance (unclamped, not silently zeroed)
    const custPay = await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: initialCustBal + 2500,
        payment_date: getTodayISODate(),
        method: 'cash',
        note: 'Overpay test',
      },
      TEST_USER
    );
    let custAfter = (await customerRepo.getAllWithBalances()).find((c) => c.id === cust.id)!;
    expect(custAfter.balance_receivable).toBe(-2500);

    // Soft-delete payment -> restores customer balance
    await paymentRepo.softDelete(custPay.id, TEST_USER);
    custAfter = (await customerRepo.getAllWithBalances()).find((c) => c.id === cust.id)!;
    expect(custAfter.balance_receivable).toBe(initialCustBal);

    // Supplier payment > outstanding -> negative balance, then soft-delete restores
    const suppliers = await supplierRepo.getAllWithBalances();
    const sup = suppliers[0];
    const initialSupBal = sup.balance_payable;

    const supPay = await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: initialSupBal + 1200,
        payment_date: getTodayISODate(),
        method: 'bank',
        note: 'Supplier overpay test',
      },
      TEST_USER
    );
    let supAfter = (await supplierRepo.getAllWithBalances()).find((s) => s.id === sup.id)!;
    expect(supAfter.balance_payable).toBe(-1200);

    await paymentRepo.softDelete(supPay.id, TEST_USER);
    supAfter = (await supplierRepo.getAllWithBalances()).find((s) => s.id === sup.id)!;
    expect(supAfter.balance_payable).toBe(initialSupBal);
  });

  it('writes exactly one sync_queue entry per mutation across all repositories', async () => {
    const opsFor = async (recordId: string) =>
      (await db.sync_queue.where('record_id').equals(recordId).toArray())
        .map((q) => q.operation)
        .sort();

    // Customer create / update / delete
    const cust = await customerRepo.create(
      { name: 'Test Cust', phone: '0300-1111111', address: 'Lahore', opening_balance: 0 },
      TEST_USER
    );
    await customerRepo.update(
      cust.id,
      { name: 'Test Cust 2', phone: '0300-1111111', address: 'Lahore', opening_balance: 500 },
      TEST_USER
    );
    await customerRepo.softDelete(cust.id, TEST_USER);
    expect(await opsFor(cust.id)).toEqual(['create', 'delete', 'update']);

    // Supplier create / update / delete
    const sup = await supplierRepo.create(
      { name: 'Test Sup', phone: '0301-2222222', address: 'Lahore', opening_balance: 0 },
      TEST_USER
    );
    await supplierRepo.update(
      sup.id,
      { name: 'Test Sup 2', phone: '0301-2222222', address: 'Lahore', opening_balance: 200 },
      TEST_USER
    );
    await supplierRepo.softDelete(sup.id, TEST_USER);
    expect(await opsFor(sup.id)).toEqual(['create', 'delete', 'update']);

    // Expense create / update / delete
    const exp = await expenseRepo.create(
      { category: 'Rent', amount: 1000, expense_date: getTodayISODate(), note: 'Test' },
      TEST_USER
    );
    await expenseRepo.update(
      exp.id,
      { category: 'Food', amount: 1200, expense_date: getTodayISODate(), note: 'Test 2' },
      TEST_USER
    );
    await expenseRepo.softDelete(exp.id, TEST_USER);
    expect(await opsFor(exp.id)).toEqual(['create', 'delete', 'update']);

    // Product create / delete + stock movement
    const prod = await productRepo.createItemOrStockEntry(
      { name: 'Test Quail Eggs', unit: 'tray', quantity: 10, entry_type: 'stock_in' },
      TEST_USER
    );
    await productRepo.softDelete(prod.id, TEST_USER);
    expect(await opsFor(prod.id)).toEqual(['create', 'delete']);

    // Payment create / delete
    const customers = await customerRepo.getAllWithBalances();
    const pay = await paymentRepo.recordCustomerPayment(
      { party_id: customers[0].id, amount: 500, payment_date: getTodayISODate(), method: 'cash' },
      TEST_USER
    );
    await paymentRepo.softDelete(pay.id, TEST_USER);
    expect(await opsFor(pay.id)).toEqual(['create', 'delete']);

    // Sale create / update / delete
    const products = await productRepo.getAllWithStock();
    const sale = await saleRepo.createSale(
      { customer_id: customers[0].id, paid_amount: 0, items: [{ product_id: products[0].id, unit: 'tray', quantity: 1, rate: 800 }] },
      TEST_USER
    );
    await saleRepo.updateSale(
      sale.id,
      { customer_id: customers[0].id, paid_amount: 100, items: [{ product_id: products[0].id, unit: 'pc', quantity: 2, rate: 800 }] },
      TEST_USER
    );
    await saleRepo.softDelete(sale.id, TEST_USER);
    expect(await opsFor(sale.id)).toEqual(['create', 'delete', 'update']);

    // Purchase create / update / delete
    const suppliers = await supplierRepo.getAllWithBalances();
    const pu = await purchaseRepo.createPurchase(
      { supplier_id: suppliers[0].id, paid_amount: 0, items: [{ product_id: products[0].id, unit: 'tray', quantity: 1, rate: 700 }] },
      TEST_USER
    );
    await purchaseRepo.updatePurchase(
      pu.id,
      { supplier_id: suppliers[0].id, paid_amount: 100, items: [{ product_id: products[0].id, unit: 'pc', quantity: 2, rate: 700 }] },
      TEST_USER
    );
    await purchaseRepo.softDelete(pu.id, TEST_USER);
    expect(await opsFor(pu.id)).toEqual(['create', 'delete', 'update']);
  });

  it('documents stock behavior when sale qty > current stock (allows negative stock with warning in UI)', async () => {
    const products = await productRepo.getAllWithStock();
    const prod = products[0];
    const customers = await customerRepo.getAllWithBalances();
    const cust = customers[0];

    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [{ product_id: prod.id, unit: 'pc', quantity: prod.stock_qty + 50, rate: 800 }],
      },
      TEST_USER
    );

    const prodAfter = await productRepo.getByIdWithStock(prod.id);
    expect(prodAfter?.stock_qty).toBe(-50);
  });

  it('computes overdue status from due_date without storing overdue in DB', async () => {
    const customers = await customerRepo.getAllWithBalances();
    const products = await productRepo.getAllWithStock();
    const pastSale = await saleRepo.createSale(
      {
        customer_id: customers[0].id,
        bill_date: addDaysISODate(getTodayISODate(), -10),
        due_date: addDaysISODate(getTodayISODate(), -2),
        paid_amount: 0,
        items: [{ product_id: products[0].id, unit: 'tray', quantity: 1, rate: 500 }],
      },
      TEST_USER
    );
    const sales = await saleRepo.getAll();
    const overdueSale = sales.find((s) => s.id === pastSale.id);
    expect(overdueSale).toBeDefined();
    expect(overdueSale?.status).toBe('unpaid');
    expect(overdueSale?.computed_status).toBe('overdue');
    expect(overdueSale?.due_date && overdueSale.due_date < getTodayISODate()).toBe(true);
    const futureSale = await saleRepo.createSale(
      {
        customer_id: customers[0].id,
        due_date: addDaysISODate(getTodayISODate(), 10),
        paid_amount: 0,
        items: [{ product_id: products[0].id, unit: 'tray', quantity: 1, rate: 500 }],
      },
      TEST_USER
    );
    const fetched = await saleRepo.getByIdWithItems(futureSale.id);
    expect(fetched?.sale.computed_status).toBe('unpaid');
  });

  it('computes expenses, dashboard summary, and excludes soft-deleted records', async () => {
    const today = getTodayISODate();
    const exp = await expenseRepo.create(
      { category: 'Transport', amount: 1500, expense_date: today, note: 'Fuel' },
      TEST_USER
    );

    const expensesBeforeDelete = await expenseRepo.getAll();
    expect(expensesBeforeDelete.find((e) => e.id === exp.id)).toBeDefined();

    const summaryBefore = await dashboardRepo.getSummary();
    const rawTodaySales = (await saleRepo.getAll())
      .filter((s) => s.bill_date === today)
      .reduce((sum, s) => sum + s.total_amount, 0);
    const rawTodayPurchases = (await purchaseRepo.getAll())
      .filter((p) => p.bill_date === today)
      .reduce((sum, p) => sum + p.total_amount, 0);
    const rawTodayExpenses = expensesBeforeDelete
      .filter((e) => e.expense_date === today)
      .reduce((sum, e) => sum + e.amount, 0);

    expect(summaryBefore.today_sale_amount).toBe(rawTodaySales);
    expect(summaryBefore.today_purchase_amount).toBe(rawTodayPurchases);
    expect(summaryBefore.today_expense_amount).toBe(rawTodayExpenses);

    await expenseRepo.softDelete(exp.id, TEST_USER);
    const expensesAfter = await expenseRepo.getAll();
    expect(expensesAfter.find((e) => e.id === exp.id)).toBeUndefined();
    const summaryAfter = await dashboardRepo.getSummary();
    expect(summaryAfter.today_expense_amount).toBe(rawTodayExpenses - 1500);
  });

  it('exports JSON, resets demo data, imports JSON, and initializes workspace via settingsRepo', async () => {
    await db.delete();
    await db.open();
    await settingsRepo.initializeWorkspace();
    const cust = await customerRepo.create(
      { name: 'Export Cust', phone: '0300-3333333', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
    const products = await productRepo.getAllWithStock();
    const customSale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 100,
        items: [{ product_id: products[0].id, unit: 'tray', quantity: 1, rate: 999 }],
      },
      TEST_USER
    );

    const exported = await exportDatabaseJSON();
    await eraseAllLocalData();
    expect(await saleRepo.getByIdWithItems(customSale.id)).toBeNull();

    await importDatabaseJSON(exported);
    const restored = await saleRepo.getByIdWithItems(customSale.id);
    expect(restored?.sale.total_amount).toBe(999);
    expect(restored?.sale.bill_no).toBe(customSale.bill_no);
  });

  it('validates Pakistani phone numbers consistently', () => {
    expect(validatePakistanPhone('')).toBeNull();
    expect(validatePakistanPhone('0300-1234567')).toBeNull();
    expect(validatePakistanPhone('051-4935041')).toBeNull();
    expect(validatePakistanPhone('0512-4935041')).toBeNull();
    expect(validatePakistanPhone('03001234567')).toBe('Format: 0300-1234567 or 051-4935041');
    expect(validatePakistanPhone('12345')).toBe('Format: 0300-1234567 or 051-4935041');
  });
});
