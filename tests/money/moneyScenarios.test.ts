import "fake-indexeddb/auto";
import { appendFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/database";
import { seedDatabaseIfEmpty } from "../../src/db/seed";
import { addDaysISODate, getTodayISODate } from "../../src/lib/formatters";
import { buildPartyStatement } from "../../src/lib/statementBuilder";
import { resolveSaleInvoicePreviousBalance } from "../../src/pdf/templates/invoicePrevBalance";
import {
  customerRepo,
  dashboardRepo,
  paymentRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from "../../src/repositories/index";
import type { CurrentUser } from "../../src/types/models";

const USER: CurrentUser = {
  id: "local_owner",
  business_id: "local_business",
  name: "Owner",
  business_name: "Owner",
  role: "owner",
};

const REPORT_DIR = process.env.MONEY_REPORT_DIR;
const OUT = REPORT_DIR ? resolve(REPORT_DIR, "MONEY_SCENARIOS.md") : null;
const buf: string[] = [];

function emit(md: string): void {
  buf.push(md);
  console.log(md);
}

/** judge() verdicts recorded during the current test; asserted (all MATCH) by flush(). */
const verdicts: string[] = [];

beforeEach(() => {
  verdicts.length = 0;
});

function flush(): void {
  if (OUT) appendFileSync(OUT, buf.join("\n") + "\n", "utf8");
  buf.length = 0;
  // Permanent acceptance assertion: every judge() verdict recorded since the last
  // flush must be MATCH (economic truth). On failure the test reports its
  // MISMATCH row(s) verbatim (e.g. "profile=0≠500") — that IS the evidence.
  const bad = verdicts.filter((v) => v !== "MATCH");
  verdicts.length = 0;
  expect(bad, bad.join(" | ")).toEqual([]);
}

/** Hand-computed economic truth = opening + billed - (cash-at-creation + payment records). */
function judge(checks: Array<[string, unknown, unknown]>): string {
  const bad = checks
    .filter(
      ([, actual, expected]) =>
        actual !== null &&
        expected !== null &&
        actual !== undefined &&
        expected !== undefined &&
        actual !== expected,
    )
    .map(([k, a, e]) => `${k}=${a}≠${e}`);
  const verdict = bad.length > 0 ? `MISMATCH (${bad.join(", ")})` : "MATCH";
  verdicts.push(verdict);
  return verdict;
}

async function fresh(): Promise<void> {
  await db.delete();
  await db.open();
  await seedDatabaseIfEmpty();
  const products = await productRepo.getAllWithStock();
  await productRepo.addStockMovement(
    {
      product_id: products[0].id,
      type: "in",
      quantity: 100000,
      reason: "opening",
      party_name: "Opening Stock",
      movement_date: getTodayISODate(),
    },
    USER,
  );
}

function tick(): Promise<void> {
  return new Promise((r) => setTimeout(r, 5));
}

type BillInput = {
  bill_no: string;
  bill_date: string;
  total_amount: number;
  paid_amount: number;
  created_at: string;
};
type PayInput = {
  payment_date: string;
  amount: number;
  method: string;
  created_at: string;
};

function stmtClosing(params: {
  type: "customer" | "supplier";
  name: string;
  phone: string;
  opening: number;
  bills: BillInput[];
  pays: PayInput[];
  start?: string;
  end?: string;
}): number {
  return buildPartyStatement({
    party_name: params.name,
    party_phone: params.phone,
    party_type: params.type,
    opening_balance: params.opening,
    bills: params.bills,
    payments: params.pays,
    start_date: params.start ?? "2000-01-01",
    end_date: params.end ?? "2100-12-31",
  }).closing_balance;
}

function billsStr(
  bills: Array<{
    bill_no: string;
    paid_amount: number;
    total_amount: number;
    balance_amount: number;
    status: string;
  }>,
): string {
  return bills.length === 0
    ? "(none)"
    : bills
        .map(
          (b) =>
            `${b.bill_no} paid ${b.paid_amount}/${b.total_amount} bal ${b.balance_amount} ${b.status}`,
        )
        .join(" ; ");
}

async function custSnap(custId: string, stmtRange?: { start: string; end: string }): Promise<{
  bills: string;
  profile: number;
  list: number;
  recv: number;
  adv: number;
  stmt: number;
  gbs: number | null;
  gbsSale: string;
  fallback: number | null;
}> {
  const profile = await customerRepo.getByIdWithProfile(custId);
  const listRow = (await customerRepo.getAllWithBalances()).find(
    (c) => c.id === custId,
  );
  const dash = await dashboardRepo.getSummary("month");
  if (!profile) throw new Error("profile missing");
  const bills: BillInput[] = profile.recent_bills.map((b) => ({
    bill_no: b.bill_no,
    bill_date: b.bill_date,
    total_amount: b.total_amount,
    paid_amount: b.paid_amount,
    initial_paid: b.initial_paid,
    created_at: b.created_at,
  }));
  const pays: PayInput[] = profile.payments.map((p) => ({
    payment_date: p.payment_date,
    amount: p.amount,
    method: p.method,
    created_at: p.created_at,
  }));
  const stmt = stmtClosing({
    type: "customer",
    name: profile.customer.name,
    phone: profile.customer.phone,
    opening: profile.customer.opening_balance,
    bills,
    pays,
    start: stmtRange?.start,
    end: stmtRange?.end,
  });
  const latest = profile.recent_bills[0];
  const gbs = latest
    ? await customerRepo.getBalanceBeforeSale(custId, latest)
    : null;
  const fallback = latest
    ? await resolveSaleInvoicePreviousBalance(latest, profile.customer)
    : null;
  return {
    bills: billsStr(profile.recent_bills),
    profile: profile.customer.balance_receivable,
    list: listRow?.balance_receivable ?? null,
    recv: dash.total_receivable,
    adv: dash.total_customer_advance,
    stmt,
    gbs,
    gbsSale: latest ? latest.bill_no : "(none)",
    fallback,
  };
}

async function supSnap(supId: string): Promise<{
  bills: string;
  profile: number;
  list: number;
  payable: number;
  supAdv: number;
  stmt: number;
}> {
  const profile = await supplierRepo.getByIdWithProfile(supId);
  const listRow = (await supplierRepo.getAllWithBalances()).find(
    (s) => s.id === supId,
  );
  const dash = await dashboardRepo.getSummary("month");
  if (!profile) throw new Error("profile missing");
  const bills: BillInput[] = profile.recent_bills.map((b) => ({
    bill_no: b.bill_no,
    bill_date: b.bill_date,
    total_amount: b.total_amount,
    paid_amount: b.paid_amount,
    initial_paid: b.initial_paid,
    created_at: b.created_at,
  }));
  const pays: PayInput[] = profile.payments.map((p) => ({
    payment_date: p.payment_date,
    amount: p.amount,
    method: p.method,
    created_at: p.created_at,
  }));
  const stmt = stmtClosing({
    type: "supplier",
    name: profile.supplier.name,
    phone: profile.supplier.phone,
    opening: profile.supplier.opening_balance,
    bills,
    pays,
  });
  return {
    bills: billsStr(profile.recent_bills),
    profile: profile.supplier.balance_payable,
    list: listRow?.balance_payable ?? null,
    payable: dash.total_payable,
    supAdv: dash.total_supplier_advance,
    stmt,
  };
}

/** USER scenario — the exact surfaces each screen reads today (customer). */
type UserCustSnap = {
  listBal: number | null; // Sales list row: saleRepo.getAll -> balance_amount
  listStatus: string | null; // Sales list chip: computed_status (S10)
  detailBal: number | null; // Bill detail summary: getByIdWithItems -> balance_amount (S12)
  detailStatus: string | null; // Bill detail chip: computed_status (S12)
  billBal: number | null; // Customer profile bill row: recent_bills -> balance_amount (S22)
  billStatus: string | null; // Customer profile bill chip: computed_status (S22)
  party: number | null; // Customer profile party balance: balance_receivable (S22)
};

async function userCustSnap(
  custId: string,
  saleId: string,
): Promise<UserCustSnap> {
  const listRow =
    (await saleRepo.getAll(true)).find((s) => s.id === saleId) ?? null;
  const detail = await saleRepo.getByIdWithItems(saleId, true);
  const profile = await customerRepo.getByIdWithProfile(custId);
  const bill = profile?.recent_bills.find((b) => b.id === saleId) ?? null;
  return {
    listBal: listRow?.balance_amount ?? null,
    listStatus: listRow?.computed_status ?? null,
    detailBal: detail?.sale.balance_amount ?? null,
    detailStatus: detail?.sale.computed_status ?? null,
    billBal: bill?.balance_amount ?? null,
    billStatus: bill?.computed_status ?? null,
    party: profile?.customer.balance_receivable ?? null,
  };
}

/** USER scenario — the exact surfaces each screen reads today (supplier). */
type UserSupSnap = {
  listBal: number | null; // Purchases list row: purchaseRepo.getAll -> balance_amount
  listStatus: string | null; // Purchases list chip: STORED purchase.status (S13 — no computed status)
  detailBal: number | null; // Purchase detail Balance row (S15 shows no status chip, only Total/Paid/Balance)
  detailPaid: number | null; // Purchase detail Paid row (S15)
  billBal: number | null; // Supplier profile bill row: balance_amount (S27)
  billStatus: string | null; // Supplier profile bill chip: STORED purchase.status (S27)
  party: number | null; // Supplier profile party balance: balance_payable (S27)
};

async function userSupSnap(
  supId: string,
  purchaseId: string,
): Promise<UserSupSnap> {
  const listRow =
    (await purchaseRepo.getAll(true)).find((p) => p.id === purchaseId) ?? null;
  const detail = await purchaseRepo.getByIdWithItems(purchaseId, true);
  const profile = await supplierRepo.getByIdWithProfile(supId);
  const bill = profile?.recent_bills.find((p) => p.id === purchaseId) ?? null;
  return {
    listBal: listRow?.balance_amount ?? null,
    listStatus: listRow?.status ?? null,
    detailBal: detail?.purchase.balance_amount ?? null,
    detailPaid: detail?.purchase.paid_amount ?? null,
    billBal: bill?.balance_amount ?? null,
    billStatus: bill?.status ?? null,
    party: profile?.supplier.balance_payable ?? null,
  };
}

const HEAD = `# MONEY SCENARIOS (USER scenario + S1-S10) — real repository code on fake-indexeddb

Generated: ${new Date().toISOString()}
Runtime: vitest + fake-indexeddb/auto, fresh in-memory IndexedDB per scenario (db.delete()/open()/seedDatabaseIfEmpty()).
No real database and no src/ money logic was modified; script lives at agent-notes/scripts/moneyScenarios.test.ts.
Every it() block is a PERMANENT assertion: flush() fails the test unless all of its judge() verdicts are MATCH,
so a row printing MISMATCH here is a failing test (the evidence for the current step).

## Code-path legend (file:line of the surfaces each table prints)

| Surface | Code path |
|---|---|
| Customer/list balance | src/repositories/dexie/customerRepo.ts (computeLedgerSafe -> partyLedger.ts on initial_paid) |
| Customer balance before sale (invoice prev bal) | src/repositories/dexie/customerRepo.ts (balanceBeforeSafe in partyCache.ts) |
| Supplier balance | src/repositories/dexie/supplierRepo.ts (computeLedgerSafe -> partyLedger.ts on initial_paid) |
| FIFO apply (customer) | src/repositories/dexie/partyCache.ts (refreshCustomerPartyCache, sort by bill_date, created_at, id) |
| FIFO apply (supplier) | src/repositories/dexie/partyCache.ts (refreshSupplierPartyCache, sort by bill_date, created_at, id) |
| Payment soft-delete | src/repositories/dexie/paymentRepo.ts (soft-deletes payment and calls refreshPartyCache) |
| Statement prior delta | src/lib/statementBuilder.ts (priorBilled - priorInitialPaid - priorPayments) |
| Statement bill credit | src/lib/statementBuilder.ts (initial_paid ?? paid_amount) |
| Statement payment credit | src/lib/statementBuilder.ts (payment amount, always added in period) |
| Dashboard receivable/payable | src/repositories/dexie/dashboardRepo.ts (Math.max(0, ...)) |
| Dashboard advances | src/repositories/dexie/dashboardRepo.ts |
| Invoice prev-balance fallback | src/pdf/templates/invoicePrevBalance.ts (resolveSaleInvoicePreviousBalance -> balanceBeforeSafe) |
| Paid cap on bill create/update | src/repositories/dexie/saleRepo.ts:158-161, 332-335 |

EXPECTED column = economic truth computed by hand = opening + total_billed - (cash-at-creation + payment-record amounts).
`;

beforeAll(() => {
  if (OUT) writeFileSync(OUT, HEAD, "utf8");
});

describe("Money scenarios S1-S10", () => {
  it("S1 customer: opening balance + credit sale (paid=0)", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C1",
        phone: "0300-1000001",
        address: "Addr1",
        opening_balance: 1000,
      },
      USER,
    );
    await tick();
    const sale1 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [
          {
            product_id: (await productRepo.getAllWithStock())[0].id,
            unit: "pc",
            quantity: 10,
            rate: 500,
          },
        ],
      },
      USER,
    );
    const s = await custSnap(cust.id);
    emit(
      `\n### S1 — customer opening 1000 + credit sale ${sale1.bill_no} total 5000 paid 0`,
    );
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv | Statement closing | Invoice prev bal (gBS / template fallback) | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|---|`);
    emit(
      `| after create sale | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | bal 6000, prev 1000 | ${judge(
        [
          ["profile", s.profile, 6000],
          ["list", s.list, 6000],
          ["recv", s.recv, 6000],
          ["stmt", s.stmt, 6000],
          ["gBS", s.gbs, 1000],
          ["fallback", s.fallback, 1000],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S2 customer: cash sale paid at creation (no payment record)", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C1",
        phone: "0300-1000001",
        address: "Addr1",
        opening_balance: 1000,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 10, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 3000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 6, rate: 500 },
        ],
      },
      USER,
    );
    const s = await custSnap(cust.id);
    emit(
      `\n### S2 — cash sale INV-0002 total 3000 paid 3000 at creation (payments table empty)`,
    );
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv | Statement closing | Invoice prev bal (gBS / template fallback) | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|---|`);
    emit(
      `| after cash sale | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | bal 6000, prev 6000 | ${judge(
        [
          ["profile", s.profile, 6000],
          ["list", s.list, 6000],
          ["recv", s.recv, 6000],
          ["stmt", s.stmt, 6000],
          ["gBS", s.gbs, 6000],
          ["fallback", s.fallback, 6000],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S3 customer: FIFO part payment 2000", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C1",
        phone: "0300-1000001",
        address: "Addr1",
        opening_balance: 1000,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 10, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 3000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 6, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 2000,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    const s = await custSnap(cust.id);
    emit(`\n### S3 — recordCustomerPayment 2000 (FIFO applies to INV-0001)`);
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv | Statement closing | Invoice prev bal (gBS / template fallback) | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|---|`);
    emit(
      `| after payment 2000 | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | bal 4000, stmt 4000 (actual 2000: bill paid 5000 includes the 2000 FIFO payment AND the payment row is credited again), prev-balance as-of SaleB = 6000 (payment row created later; prior paid_amount already mutated) | ${judge(
        [
          ["profile", s.profile, 4000],
          ["list", s.list, 4000],
          ["recv", s.recv, 4000],
          ["stmt", s.stmt, 4000],
          ["gBS", s.gbs, 6000],
          ["fallback", s.fallback, 6000],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S4 customer: overpayment 10000 -> advance (negative balance)", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C1",
        phone: "0300-1000001",
        address: "Addr1",
        opening_balance: 1000,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 10, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 3000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 6, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 2000,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 10000,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    const s = await custSnap(cust.id);
    emit(
      `\n### S4 — recordCustomerPayment 10000 vs outstanding 3000 (overpay -> advance)`,
    );
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv / advance | Statement closing | Invoice prev bal (gBS / template fallback) | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|---|`);
    emit(
      `| after overpay | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} / ${s.adv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | money in = 3000 cash-at-creation + 12000 payments = 15000; bal 1000+8000-15000 = -6000, recv 0, adv 6000, stmt -6000 (suppresses the 3000 cash when payments cover bills), gBS/fallback as-of SaleB = 6000 | ${judge(
        [
          ["profile", s.profile, -6000],
          ["list", s.list, -6000],
          ["recv", s.recv, 0],
          ["adv", s.adv, 6000],
          ["stmt", s.stmt, -6000],
          ["gBS", s.gbs, 6000],
          ["fallback", s.fallback, 6000],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S5 customer: payment softDelete does not reverse FIFO settlement", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C1",
        phone: "0300-1000001",
        address: "Addr1",
        opening_balance: 1000,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 10, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 3000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 6, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 2000,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    const pay2 = await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 10000,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    await paymentRepo.softDelete(pay2.id, USER);
    const s = await custSnap(cust.id);
    emit(
      `\n### S5 — softDelete of the 10000 payment (3000 of it was FIFO-applied to INV-0001)`,
    );
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv | Statement closing | Invoice prev bal (gBS / template fallback) | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|---|`);
    emit(
      `| after payment delete | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | money in after delete = 3000 cash + 2000 surviving payment = 5000 (FIFO 3000 from deleted payment NOT reversed); bal 1000+8000-5000 = 4000, stmt 4000, gBS/fallback as-of SaleB = 6000 | ${judge(
        [
          ["profile", s.profile, 4000],
          ["list", s.list, 4000],
          ["recv", s.recv, 4000],
          ["stmt", s.stmt, 4000],
          ["gBS", s.gbs, 6000],
          ["fallback", s.fallback, 6000],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S6 supplier: purchase + payment -> balance_payable double subtraction", async () => {
    await fresh();
    const sup = await supplierRepo.create(
      {
        name: "S1",
        phone: "0300-2000001",
        address: "Addr1",
        opening_balance: 500,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        paid_amount: 0,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 10, rate: 400 },
        ],
      },
      USER,
    );
    let s = await supSnap(sup.id);
    emit(
      `\n### S6 — supplier opening 500 + purchase PU-0001 total 4000 paid 0, then supplier payment 1500`,
    );
    emit(
      `| Step | Bills | Profile payable | List payable | Dashboard payable | Statement closing | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|`);
    emit(
      `| after purchase | ${s.bills} | ${s.profile} | ${s.list} | ${s.payable} | ${s.stmt} | 4500 | ${judge(
        [
          ["profile", s.profile, 4500],
          ["list", s.list, 4500],
          ["payable", s.payable, 4500],
          ["stmt", s.stmt, 4500],
        ],
      )} |`,
    );
    await tick();
    await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: 1500,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    s = await supSnap(sup.id);
    emit(
      `| after supplier payment 1500 | ${s.bills} | ${s.profile} | ${s.list} | ${s.payable} | ${s.stmt} | 3000 (=500+4000-1500) | ${judge(
        [
          ["profile", s.profile, 3000],
          ["list", s.list, 3000],
          ["payable", s.payable, 3000],
          ["stmt", s.stmt, 3000],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S7 supplier: overpayment 5000 -> negative payable + dashboard advance", async () => {
    await fresh();
    const sup = await supplierRepo.create(
      {
        name: "S1",
        phone: "0300-2000001",
        address: "Addr1",
        opening_balance: 500,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        paid_amount: 0,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 10, rate: 400 },
        ],
      },
      USER,
    );
    await tick();
    await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: 1500,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: 5000,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    const s = await supSnap(sup.id);
    emit(`\n### S7 — supplier overpay: payments 1500+5000 vs purchase 4000`);
    emit(
      `| Step | Bills | Profile payable | List payable | Dashboard payable / supplier advance | Statement closing | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|`);
    emit(
      `| after overpay | ${s.bills} | ${s.profile} | ${s.list} | ${s.payable} / ${s.supAdv} | ${s.stmt} | payable -2000 (=500+4000-6500), dash payable 0, adv 2000, stmt -2000 | ${judge(
        [
          ["profile", s.profile, -2000],
          ["list", s.list, -2000],
          ["payable", s.payable, 0],
          ["supAdv", s.supAdv, 2000],
          ["stmt", s.stmt, -2000],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S8 supplier: payment softDelete does not reverse FIFO settlement", async () => {
    await fresh();
    const sup = await supplierRepo.create(
      {
        name: "S1",
        phone: "0300-2000001",
        address: "Addr1",
        opening_balance: 500,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        paid_amount: 0,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 10, rate: 400 },
        ],
      },
      USER,
    );
    await tick();
    const pay1 = await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: 1500,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: 5000,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    await paymentRepo.softDelete(pay1.id, USER);
    const s = await supSnap(sup.id);
    emit(
      `\n### S8 — softDelete of supplier payment 1500 (it was FIFO-applied to PU-0001)`,
    );
    emit(
      `| Step | Bills | Profile payable | List payable | Dashboard payable / supplier advance | Statement closing | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|`);
    emit(
      `| after payment delete | ${s.bills} | ${s.profile} | ${s.list} | ${s.payable} / ${s.supAdv} | ${s.stmt} | payable -500 (=500+4000-5000), dash payable 0, adv 500, stmt -500 | ${judge(
        [
          ["profile", s.profile, -500],
          ["list", s.list, -500],
          ["payable", s.payable, 0],
          ["supAdv", s.supAdv, 500],
          ["stmt", s.stmt, -500],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S9 customer: payment amount edit (delta up/down) and updateSale paid overwrite", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C2",
        phone: "0300-1000002",
        address: "Addr2",
        opening_balance: 0,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 1000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 12, rate: 500 },
        ],
      },
      USER,
    );
    let s = await custSnap(cust.id);
    emit(
      `\n### S9 — edit paths: create sale 6000 paid 1000 -> payment 500 -> payment edit -> updateSale paid overwrite -> payment edit down`,
    );
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv | Statement closing | Invoice prev bal (gBS / template fallback) | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|---|`);
    emit(
      `| after sale (paid 1000 at creation) | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | bal 5000, stmt 5000, prev 0 | ${judge(
        [
          ["profile", s.profile, 5000],
          ["list", s.list, 5000],
          ["recv", s.recv, 5000],
          ["stmt", s.stmt, 5000],
          ["gBS", s.gbs, 0],
          ["fallback", s.fallback, 0],
        ],
      )} |`,
    );
    await tick();
    const pay = await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 500,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    s = await custSnap(cust.id);
    emit(
      `| after payment 500 (FIFO -> paid 1500) | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | bal 4500, stmt 4500 | ${judge(
        [
          ["profile", s.profile, 4500],
          ["list", s.list, 4500],
          ["recv", s.recv, 4500],
          ["stmt", s.stmt, 4500],
        ],
      )} |`,
    );
    await tick();
    await paymentRepo.updateCustomerPayment(
      pay.id,
      { amount: 2000, payment_date: getTodayISODate(), method: "cash" },
      USER,
    );
    s = await custSnap(cust.id);
    emit(
      `| payment edit 500->2000 (delta +1500 -> paid 3000) | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | bal 3000, stmt 3000 | ${judge(
        [
          ["profile", s.profile, 3000],
          ["list", s.list, 3000],
          ["recv", s.recv, 3000],
          ["stmt", s.stmt, 3000],
        ],
      )} |`,
    );
    await tick();
    await saleRepo.updateSale(
      sale.id,
      {
        customer_id: cust.id,
        paid_amount: 1000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 12, rate: 500 },
        ],
      },
      USER,
    );
    s = await custSnap(cust.id);
    emit(
      `| updateSale re-save with unchanged paid-at-billing 1000 (payments table untouched) | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | no money moves: bal 3000 | ${judge(
        [
          ["profile", s.profile, 3000],
          ["list", s.list, 3000],
          ["recv", s.recv, 3000],
          ["stmt", s.stmt, 3000],
        ],
      )} |`,
    );
    await tick();
    await paymentRepo.updateCustomerPayment(
      pay.id,
      { amount: 500, payment_date: getTodayISODate(), method: "cash" },
      USER,
    );
    s = await custSnap(cust.id);
    emit(
      `| payment edit 2000->500 (delta -1500 -> reverse FIFO paid 500) | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${s.gbs} / ${s.fallback} (${s.gbsSale}) | money in = 1000 cash-at-creation + 500 payment records = 1500; bal 4500, stmt 4500 | ${judge(
        [
          ["profile", s.profile, 4500],
          ["list", s.list, 4500],
          ["recv", s.recv, 4500],
          ["stmt", s.stmt, 4500],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S9b customer: deliberate updateSale paid-at-billing change 1000->2000 then payment edit down 2000->500", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C2b",
        phone: "0300-1000022",
        address: "Addr2b",
        opening_balance: 0,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 1000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 12, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    const pay = await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 500,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    await paymentRepo.updateCustomerPayment(
      pay.id,
      { amount: 2000, payment_date: getTodayISODate(), method: "cash" },
      USER,
    );
    await tick();
    await saleRepo.updateSale(
      sale.id,
      {
        customer_id: cust.id,
        paid_amount: 2000,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 12, rate: 500 },
        ],
      },
      USER,
    );
    let s = await custSnap(cust.id);
    let bill = await db.sales.get(sale.id);
    emit(
      `\n### S9b — deliberate updateSale paid-at-billing 1000->2000 then payment edit 2000->500`,
    );
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv | Statement closing | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|`);
    emit(
      `| updateSale paid-at-billing 1000->2000 | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | bal 2000, bill 4000/6000 bal 2000 partial, stmt 2000 | ${judge(
        [
          ["profile", s.profile, 2000],
          ["list", s.list, 2000],
          ["recv", s.recv, 2000],
          ["bill.paid", bill?.paid_amount, 4000],
          ["bill.bal", bill?.balance_amount, 2000],
          ["bill.status", bill?.status, "partial"],
          ["stmt", s.stmt, 2000],
        ],
      )} |`,
    );
    await tick();
    await paymentRepo.updateCustomerPayment(
      pay.id,
      { amount: 500, payment_date: getTodayISODate(), method: "cash" },
      USER,
    );
    s = await custSnap(cust.id);
    bill = await db.sales.get(sale.id);
    emit(
      `| payment edit 2000->500 | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | bal 3500, bill 2500/6000 bal 3500 partial, stmt 3500 | ${judge(
        [
          ["profile", s.profile, 3500],
          ["list", s.list, 3500],
          ["recv", s.recv, 3500],
          ["bill.paid", bill?.paid_amount, 2500],
          ["bill.bal", bill?.balance_amount, 3500],
          ["bill.status", bill?.status, "partial"],
          ["stmt", s.stmt, 3500],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("S10 customer: backdated bill + backdated payment, full-range vs period statement", async () => {
    await fresh();
    const cust = await customerRepo.create(
      {
        name: "C3",
        phone: "0300-1000003",
        address: "Addr3",
        opening_balance: 2000,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    const today = getTodayISODate();
    const saleA = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        bill_date: addDaysISODate(today, -30),
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 8, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    const saleB = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 1000,
        bill_date: today,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 6, rate: 500 },
        ],
      },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 1500,
        payment_date: addDaysISODate(today, -10),
        method: "cash",
      },
      USER,
    );
    const s = await custSnap(cust.id);
    const periodStmt = (await custSnap(cust.id, { start: today, end: today })).stmt;
    const gbsA = await customerRepo.getBalanceBeforeSale(cust.id, saleA);
    const gbsB = await customerRepo.getBalanceBeforeSale(cust.id, saleB);
    emit(
      `\n### S10 — backdated: opening 2000, ${saleA.bill_no} bill_date -30d total 4000 paid 0, ${saleB.bill_no} today total 3000 paid 1000, payment 1500 payment_date -10d`,
    );
    emit(
      `| Step | Bills | Profile bal | List bal | Dashboard recv | Statement closing (full range) | Statement closing (period = today) | Invoice prev bal gBS(A/B) / fallback(B) | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|---|---|---|`);
    emit(
      `| after backdated payment | ${s.bills} | ${s.profile} | ${s.list} | ${s.recv} | ${s.stmt} | ${periodStmt} | ${gbsA} / ${gbsB} / ${s.fallback} | bal 6500, full stmt 6500, period stmt 6500, gBS(B) 4500, fallback(B) 4500, gBS(A) 2000 | ${judge(
        [
          ["profile", s.profile, 6500],
          ["list", s.list, 6500],
          ["recv", s.recv, 6500],
          ["stmtFull", s.stmt, 6500],
          ["stmtPeriod", periodStmt, 6500],
          ["gBS(B)", gbsB, 4500],
          ["fallback(B)", s.fallback, 4500],
          ["gBS(A)", gbsA, 2000],
        ],
      )} |`,
    );
    flush();
  }, 30000);
});

describe("USER scenario (permanent acceptance test): bill 1000 -> receive 500 -> Partial -> next day receive 500 -> Paid, party balance 0", () => {
  it("USER-CUSTOMER: bill 1000 unpaid -> 500 Partial on Sales list, bill detail and customer profile -> next day 500 -> Paid, party balance 0", async () => {
    await fresh();
    const yesterday = addDaysISODate(getTodayISODate(), -1);
    const cust = await customerRepo.create(
      {
        name: "UC1",
        phone: "0300-1000009",
        address: "Addr9",
        opening_balance: 0,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    // Day 1 is dated yesterday so the second payment can be dated TODAY:
    // the entry-date policy rejects future dates, so "next day" = calendar day 2.
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        bill_date: yesterday,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 2, rate: 500 },
        ],
      },
      USER,
    );
    await tick();

    let s = await userCustSnap(cust.id, sale.id);
    emit(
      `\n### USER-CUSTOMER — day 1: bill ${sale.bill_no} total 1000 paid 0 (bill_date ${yesterday})`,
    );
    emit(
      `| Step | Sales list (bal / status) | Bill detail (bal / status) | Profile bill (bal / status) | Party balance | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|`);
    emit(
      `| after bill | ${s.listBal} / ${s.listStatus} | ${s.detailBal} / ${s.detailStatus} | ${s.billBal} / ${s.billStatus} | ${s.party} | 1000 / unpaid on all three surfaces, party 1000 | ${judge(
        [
          ["listBal", s.listBal, 1000],
          ["listStatus", s.listStatus, "unpaid"],
          ["detailBal", s.detailBal, 1000],
          ["detailStatus", s.detailStatus, "unpaid"],
          ["billBal", s.billBal, 1000],
          ["billStatus", s.billStatus, "unpaid"],
          ["party", s.party, 1000],
        ],
      )} |`,
    );

    await tick();
    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 500,
        payment_date: yesterday,
        method: "cash",
      },
      USER,
    );
    await tick();
    s = await userCustSnap(cust.id, sale.id);
    emit(
      `| after receive 500 (day 1) | ${s.listBal} / ${s.listStatus} | ${s.detailBal} / ${s.detailStatus} | ${s.billBal} / ${s.billStatus} | ${s.party} | Partial, balance 500 on all three surfaces, party 500 | ${judge(
        [
          ["listBal", s.listBal, 500],
          ["listStatus", s.listStatus, "partial"],
          ["detailBal", s.detailBal, 500],
          ["detailStatus", s.detailStatus, "partial"],
          ["billBal", s.billBal, 500],
          ["billStatus", s.billStatus, "partial"],
          ["party", s.party, 500],
        ],
      )} |`,
    );

    await tick();
    await paymentRepo.recordCustomerPayment(
      {
        party_id: cust.id,
        amount: 500,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    s = await userCustSnap(cust.id, sale.id);
    emit(
      `| after receive 500 (day 2 = next day) | ${s.listBal} / ${s.listStatus} | ${s.detailBal} / ${s.detailStatus} | ${s.billBal} / ${s.billStatus} | ${s.party} | Paid, balance 0 on all three surfaces, party 0 | ${judge(
        [
          ["listBal", s.listBal, 0],
          ["listStatus", s.listStatus, "paid"],
          ["detailBal", s.detailBal, 0],
          ["detailStatus", s.detailStatus, "paid"],
          ["billBal", s.billBal, 0],
          ["billStatus", s.billStatus, "paid"],
          ["party", s.party, 0],
        ],
      )} |`,
    );
    flush();
  }, 30000);

  it("USER-SUPPLIER: bill 1000 unpaid -> 500 Partial on Purchases list, purchase detail and supplier profile -> next day 500 -> Paid, party balance 0", async () => {
    await fresh();
    const yesterday = addDaysISODate(getTodayISODate(), -1);
    const sup = await supplierRepo.create(
      {
        name: "US1",
        phone: "0300-2000009",
        address: "Addr9",
        opening_balance: 0,
      },
      USER,
    );
    await tick();
    const products = await productRepo.getAllWithStock();
    const purchase = await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        paid_amount: 0,
        bill_date: yesterday,
        items: [
          { product_id: products[0].id, unit: "pc", quantity: 2, rate: 500 },
        ],
      },
      USER,
    );
    await tick();

    let s = await userSupSnap(sup.id, purchase.id);
    emit(
      `\n### USER-SUPPLIER — day 1: bill ${purchase.bill_no} total 1000 paid 0 (bill_date ${yesterday})`,
    );
    emit(
      `| Step | Purchases list (bal / status) | Purchase detail (paid / bal) | Profile bill (bal / status) | Party balance | EXPECTED | Verdict |`,
    );
    emit(`|---|---|---|---|---|---|---|`);
    emit(
      `| after bill | ${s.listBal} / ${s.listStatus} | ${s.detailPaid} / ${s.detailBal} | ${s.billBal} / ${s.billStatus} | ${s.party} | 1000 / unpaid, detail 0 / 1000, party 1000 | ${judge(
        [
          ["listBal", s.listBal, 1000],
          ["listStatus", s.listStatus, "unpaid"],
          ["detailPaid", s.detailPaid, 0],
          ["detailBal", s.detailBal, 1000],
          ["billBal", s.billBal, 1000],
          ["billStatus", s.billStatus, "unpaid"],
          ["party", s.party, 1000],
        ],
      )} |`,
    );

    await tick();
    await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: 500,
        payment_date: yesterday,
        method: "cash",
      },
      USER,
    );
    await tick();
    s = await userSupSnap(sup.id, purchase.id);
    emit(
      `| after receive 500 (day 1) | ${s.listBal} / ${s.listStatus} | ${s.detailPaid} / ${s.detailBal} | ${s.billBal} / ${s.billStatus} | ${s.party} | Partial, balance 500 on all three surfaces, party 500 | ${judge(
        [
          ["listBal", s.listBal, 500],
          ["listStatus", s.listStatus, "partial"],
          ["detailPaid", s.detailPaid, 500],
          ["detailBal", s.detailBal, 500],
          ["billBal", s.billBal, 500],
          ["billStatus", s.billStatus, "partial"],
          ["party", s.party, 500],
        ],
      )} |`,
    );

    await tick();
    await paymentRepo.recordSupplierPayment(
      {
        party_id: sup.id,
        amount: 500,
        payment_date: getTodayISODate(),
        method: "cash",
      },
      USER,
    );
    await tick();
    s = await userSupSnap(sup.id, purchase.id);
    emit(
      `| after receive 500 (day 2 = next day) | ${s.listBal} / ${s.listStatus} | ${s.detailPaid} / ${s.detailBal} | ${s.billBal} / ${s.billStatus} | ${s.party} | Paid, balance 0 on all three surfaces, party 0 | ${judge(
        [
          ["listBal", s.listBal, 0],
          ["listStatus", s.listStatus, "paid"],
          ["detailPaid", s.detailPaid, 1000],
          ["detailBal", s.detailBal, 0],
          ["billBal", s.billBal, 0],
          ["billStatus", s.billStatus, "paid"],
          ["party", s.party, 0],
        ],
      )} |`,
    );
    flush();
  }, 30000);
});
