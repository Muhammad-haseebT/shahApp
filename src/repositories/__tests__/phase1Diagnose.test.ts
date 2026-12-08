import "fake-indexeddb/auto";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../../db/database";
import { seedDatabaseIfEmpty } from "../../db/seed";
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from "../../lib/constants";
import { getTodayISODate } from "../../lib/formatters";
import type { CurrentUser } from "../../types/models";
import {
  customerRepo,
  dashboardRepo,
  expenseRepo,
  paymentRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
} from "../index";

const TEST_USER: CurrentUser = {
  id: DEFAULT_USER_ID,
  name: 'Owner',
  role: 'owner',
  business_id: DEFAULT_BUSINESS_ID,
  business_name: 'Kazmi Eggs Traders',
};

describe("Phase 1 Diagnose — 1a Dashboard, S14/S18/S30, Midnight & 1c Advance", () => {
  beforeEach(async () => {
    await db.transaction("rw", db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    });
    await seedDatabaseIfEmpty();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("S14 purchase updates today_purchase_amount and NOT today_expense_amount", async () => {
    const supplier = await db.suppliers.add({
      id: "sup_1",
      business_id: DEFAULT_BUSINESS_ID,
      created_by: DEFAULT_USER_ID,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
      sync_status: "pending",
      name: "Test Poultry Farm",
      phone: "03001112223",
      address: "Chakwal",
      opening_balance: 0,
      notes: "",
      status: "active",
    });

    await purchaseRepo.createPurchase(
      {
        supplier_id: String(supplier),
        bill_date: getTodayISODate(),
        paid_amount: 0,
        notes: "S14 purchase",
        items: [
          { product_id: "prod_egg", unit: "tray", quantity: 10, rate: 780 },
        ],
      },
      TEST_USER,
    );

    const summary = await dashboardRepo.getSummary();
    expect(summary.today_purchase_amount).toBe(7800);
    expect(summary.today_expense_amount).toBe(0);
  });

  it("S18 stock entry (stock_in, stock_out, correction) changes stock only — does NOT touch purchases or expenses", async () => {
    await productRepo.createItemOrStockEntry(
      {
        name: "Egg",
        unit: "pcs",
        quantity: 300,
        entry_type: "stock_in",
        note: "Opening",
      },
      TEST_USER,
    );
    await productRepo.createItemOrStockEntry(
      {
        name: "Egg",
        unit: "pcs",
        quantity: 30,
        entry_type: "stock_out",
        note: "Broken",
      },
      TEST_USER,
    );
    await productRepo.createItemOrStockEntry(
      {
        name: "Egg",
        unit: "pcs",
        quantity: -15,
        entry_type: "correction",
        note: "Count fix",
      },
      TEST_USER,
    );

    const egg = await productRepo.getByIdWithStock("prod_egg");
    expect(egg?.stock_qty).toBe(255);

    const summary = await dashboardRepo.getSummary();
    expect(summary.today_purchase_amount).toBe(0);
    expect(summary.today_expense_amount).toBe(0);
  });

  it("S30 expense updates today_expense_amount and NOT today_purchase_amount", async () => {
    await expenseRepo.create(
      {
        category: "Transport",
        amount: 1500,
        expense_date: getTodayISODate(),
        note: "Loader",
      },
      TEST_USER,
    );

    const summary = await dashboardRepo.getSummary();
    expect(summary.today_expense_amount).toBe(1500);
    expect(summary.today_purchase_amount).toBe(0);
  });

  it("Sale and payment near midnight in Asia/Karachi (23:55 PKT vs 00:05 PKT)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });

    // 2026-11-29 23:55:00 PKT = 2026-11-29T18:55:00.000Z
    vi.setSystemTime(new Date("2026-11-29T18:55:00.000Z"));
    expect(getTodayISODate()).toBe("2026-11-29");

    const cust = await customerRepo.create(
      {
        name: "Midnight Customer",
        phone: "03000000001",
        address: "",
        opening_balance: 0,
      },
      TEST_USER,
    );

    await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: getTodayISODate(),
        due_date: getTodayISODate(),
        paid_amount: 0,
        notes: "",
        items: [
          { product_id: "prod_egg", unit: "tray", quantity: 2, rate: 850 },
        ],
      },
      TEST_USER,
    );

    const summaryBeforeMidnight = await dashboardRepo.getSummary('today');
    expect(summaryBeforeMidnight.today_sale_amount).toBe(1700);

    // Advance 10 minutes -> 2026-11-30 00:05:00 PKT = 2026-11-29T19:05:00.000Z
    vi.setSystemTime(new Date("2026-11-29T19:05:00.000Z"));
    expect(getTodayISODate()).toBe("2026-11-30");

    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 500,
        payment_date: getTodayISODate(),
        method: "cash",
        note: "After midnight payment",
      },
      TEST_USER,
    );

    const summaryAfterMidnight = await dashboardRepo.getSummary('today');
    // Yesterday's sale is no longer in Today's Sale
    expect(summaryAfterMidnight.today_sale_amount).toBe(0);
    // Customer balance reflects 1700 - 500 = 1200
    expect(summaryAfterMidnight.total_receivable).toBe(1200);
  });

  it("FAILING REPRODUCTION (1c): Advance customer (-2000) reduces dashboard total_receivable below 0", async () => {
    await customerRepo.create(
      {
        name: "Advance Customer",
        phone: "03009998887",
        address: "",
        opening_balance: -2000,
      },
      TEST_USER,
    );

    const summary = await dashboardRepo.getSummary();
    // Currently fails: returns -2000 instead of 0 (positive balances only)
    expect(summary.total_receivable).toBe(0);
  });
});
