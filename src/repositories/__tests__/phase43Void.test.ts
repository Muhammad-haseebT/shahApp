import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { addDaysISODate, getTodayISODate } from '../../lib/formatters';
import {
  customerRepo,
  estimateRepo,
  expenseRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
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

const eggLine = (qty: number, rate: number) => [
  { product_id: 'prod_egg', unit: 'tray' as const, quantity: qty, rate, pack_size: 30 },
];

describe('Phase 4.3 - void instead of delete', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    });
    await seedDatabaseIfEmpty();
    await customerRepo.create(
      { name: 'Void Buyer', phone: '03001112225', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
    await supplierRepo.create(
      { name: 'Void Supplier', phone: '03001112226', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
  });

  it('voided sale: hidden by default, visible with includeVoid, items still readable, stock reversed', async () => {
    const stockBefore = (await productRepo.getByIdWithStock('prod_egg'))?.stock_qty ?? 0;
    const customer = (await customerRepo.getAllWithBalances())[0];

    const sale = await saleRepo.createSale(
      { customer_id: customer.id, paid_amount: 0, items: eggLine(5, 850) },
      TEST_USER
    );
    // Stock is stored in pieces: eggLine pack_size 30 -> 5 trays = 150 pieces.
    expect((await productRepo.getByIdWithStock('prod_egg'))?.stock_qty).toBe(stockBefore - 150);

    await saleRepo.softDelete(sale.id, TEST_USER);

    // Default reads: gone from lists and detail (totals/stock/reports unaffected).
    expect(await saleRepo.getAll()).toHaveLength(0);
    expect(await saleRepo.getByIdWithItems(sale.id)).toBeNull();
    expect((await productRepo.getByIdWithStock('prod_egg'))?.stock_qty).toBe(stockBefore);

    // includeVoid reads: visible again, flagged via deleted_at, line items readable.
    const withVoid = await saleRepo.getAll(true);
    expect(withVoid).toHaveLength(1);
    expect(withVoid[0].id).toBe(sale.id);
    expect(withVoid[0].deleted_at).not.toBeNull();

    const detail = await saleRepo.getByIdWithItems(sale.id, true);
    expect(detail).not.toBeNull();
    expect(detail!.sale.id).toBe(sale.id);
    expect(detail!.items).toHaveLength(1);
    expect(detail!.items[0].product_name).toBeTruthy();
  });

  it('voided purchase: hidden by default, visible with includeVoid, items still readable, stock reversed', async () => {
    const stockBefore = (await productRepo.getByIdWithStock('prod_egg'))?.stock_qty ?? 0;
    const supplier = (await supplierRepo.getAllWithBalances())[0];

    const purchase = await purchaseRepo.createPurchase(
      { supplier_id: supplier.id, paid_amount: 0, items: eggLine(8, 700) },
      TEST_USER
    );
    // Stock is stored in pieces: eggLine pack_size 30 -> 8 trays = 240 pieces.
    expect((await productRepo.getByIdWithStock('prod_egg'))?.stock_qty).toBe(stockBefore + 240);

    await purchaseRepo.softDelete(purchase.id, TEST_USER);

    expect(await purchaseRepo.getAll()).toHaveLength(0);
    expect(await purchaseRepo.getByIdWithItems(purchase.id)).toBeNull();
    expect((await productRepo.getByIdWithStock('prod_egg'))?.stock_qty).toBe(stockBefore);

    const withVoid = await purchaseRepo.getAll(true);
    expect(withVoid).toHaveLength(1);
    expect(withVoid[0].deleted_at).not.toBeNull();

    const detail = await purchaseRepo.getByIdWithItems(purchase.id, true);
    expect(detail).not.toBeNull();
    expect(detail!.items).toHaveLength(1);
  });

  it('voided estimate: hidden by default, visible with includeVoid, items still readable', async () => {
    const customer = (await customerRepo.getAllWithBalances())[0];
    const today = getTodayISODate();

    const estimate = await estimateRepo.createEstimate(
      {
        customer_id: customer.id,
        customer_name: customer.name,
        estimate_date: today,
        valid_until: addDaysISODate(today, 7),
        items: eggLine(3, 900),
      },
      TEST_USER
    );

    await estimateRepo.softDelete(estimate.id, TEST_USER);

    expect(await estimateRepo.getAll()).toHaveLength(0);
    expect(await estimateRepo.getByIdWithItems(estimate.id)).toBeNull();

    const withVoid = await estimateRepo.getAll(true);
    expect(withVoid).toHaveLength(1);
    expect(withVoid[0].deleted_at).not.toBeNull();

    const detail = await estimateRepo.getByIdWithItems(estimate.id, true);
    expect(detail).not.toBeNull();
    expect(detail!.items).toHaveLength(1);
  });

  it('voided expense: hidden by default, visible with includeVoid', async () => {
    const expense = await expenseRepo.create(
      { category: 'Rent', amount: 5000, expense_date: getTodayISODate(), note: 'monthly rent' },
      TEST_USER
    );

    await expenseRepo.softDelete(expense.id, TEST_USER);

    expect(await expenseRepo.getAll()).toHaveLength(0);
    expect(await expenseRepo.getById(expense.id)).toBeNull();

    const withVoid = await expenseRepo.getAll(true);
    expect(withVoid).toHaveLength(1);
    expect(withVoid[0].id).toBe(expense.id);
    expect(withVoid[0].deleted_at).not.toBeNull();
    expect(await expenseRepo.getById(expense.id, true)).not.toBeNull();
  });

  it('active records keep working: includeVoid reads mix active and voided rows', async () => {
    const customer = (await customerRepo.getAllWithBalances())[0];

    const activeSale = await saleRepo.createSale(
      { customer_id: customer.id, paid_amount: 0, items: eggLine(2, 850) },
      TEST_USER
    );
    const voidedSale = await saleRepo.createSale(
      { customer_id: customer.id, paid_amount: 0, items: eggLine(1, 850) },
      TEST_USER
    );
    await saleRepo.softDelete(voidedSale.id, TEST_USER);

    expect((await saleRepo.getAll()).map((s) => s.id)).toEqual([activeSale.id]);
    const all = await saleRepo.getAll(true);
    expect(all).toHaveLength(2);
    expect(all.filter((s) => s.deleted_at === null).map((s) => s.id)).toEqual([activeSale.id]);

    // Non-void detail still returns only live line items and default reads are unchanged.
    const detail = await saleRepo.getByIdWithItems(activeSale.id, true);
    expect(detail!.items).toHaveLength(1);
    expect(detail!.sale.deleted_at).toBeNull();
  });
});
