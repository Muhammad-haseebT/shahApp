/**
 * moneyJourney.test.ts — permanent J1..J4 money-journey tests (MONEY FIX V2).
 *
 * Evidence rules honoured here:
 *  - REAL repositories on fake-indexeddb (no mocks; money flows through
 *    saleRepo/purchaseRepo/paymentRepo/customerRepo/supplierRepo/expenseRepo).
 *  - ORACLE RULE: every expected value is a hand-written literal or a plain
 *    arithmetic sum in this file. The reference ledger functions living under
 *    src/lib/money are NEVER imported or called here to produce expectations.
 *  - Failure-recorder `eq()`: every mismatch is recorded and reported in ONE
 *    final assertion per test, so a single run surfaces ALL reds with the exact
 *    failing label (file:line of the recorded assertion is printed by vitest).
 *
 * Run: npx vitest run agent-notes/scripts/moneyJourney.test.ts
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/database';
import { seedDatabaseIfEmpty } from '../../src/db/seed';
import { addDaysISODate, getTodayISODate } from '../../src/lib/formatters';
import { getInvoiceSettings, setInvoiceSettings } from '../../src/lib/invoiceSettings';
import { buildPeriodSummary } from '../../src/lib/periodSummary';
import { buildPartyStatement } from '../../src/lib/statementBuilder';
import {
  customerRepo,
  dashboardRepo,
  expenseRepo,
  paymentRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../../src/repositories';
import type { CreatePurchaseInput, CreateSaleInput } from '../../src/repositories/interfaces';
import type { CurrentUser } from '../../src/types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

// ---------------------------------------------------------------------------
// Failure recorder: collect every mismatch, assert ONCE at the end of the test.
// ---------------------------------------------------------------------------
const fails: string[] = [];

beforeEach(() => {
  fails.length = 0;
});

function eq(label: string, actual: unknown, expected: unknown): void {
  if (actual !== expected) {
    fails.push(`[FAIL] ${label}: actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
  }
}

function assertNoFails(): void {
  expect(fails, `\n${fails.length} moneyJourney assertion(s) failed:\n${fails.join('\n')}`).toEqual([]);
}

// ---------------------------------------------------------------------------
// Infrastructure
// ---------------------------------------------------------------------------
async function fresh(): Promise<void> {
  await db.delete();
  await db.open();
  await seedDatabaseIfEmpty();
  const products = await productRepo.getAllWithStock();
  await productRepo.addStockMovement(
    {
      product_id: products[0].id,
      type: 'in',
      quantity: 100000,
      reason: 'opening',
      party_name: 'Opening Stock',
      movement_date: getTodayISODate(),
    },
    USER
  );
}

function tick(): Promise<void> {
  return new Promise((r) => setTimeout(r, 5));
}

function pad(day: number): string {
  return String(day).padStart(2, '0');
}

/**
 * Set the allocation policy under test. Repositories read NO policy today, so
 * policy='first' variants are expected to behave like 'last' until V2 lands —
 * the D-table reds below prove the setting is ignored.
 * setInvoiceSettings persists fire-and-forget (app_settings + sync_queue), so
 * we tick() to let that settle BEFORE any snapshot/delta is taken.
 */
async function setPolicy(policy: 'last' | 'first'): Promise<void> {
  setInvoiceSettings({ ...getInvoiceSettings(), payment_allocation_opening: policy });
  await tick();
  eq(`policy applied: payment_allocation_opening === '${policy}'`, getInvoiceSettings().payment_allocation_opening, policy);
}

type Kind = 'customer' | 'supplier';

async function createParty(kind: Kind, name: string, opening: number): Promise<string> {
  return kind === 'customer'
    ? (await customerRepo.create({ name, phone: '0300-1000000', address: 'Journey', opening_balance: opening }, USER)).id
    : (await supplierRepo.create({ name, phone: '0300-1000000', address: 'Journey', opening_balance: opening }, USER)).id;
}

async function createBill(kind: Kind, partyId: string, productId: string, billDate: string, amount: number): Promise<string> {
  const items = [{ product_id: productId, unit: 'pc' as const, quantity: 1, rate: amount }];
  if (kind === 'customer') {
    const sale = await saleRepo.createSale({ customer_id: partyId, bill_date: billDate, paid_amount: 0, items }, USER);
    return sale.id;
  }
  const purchase = await purchaseRepo.createPurchase({ supplier_id: partyId, bill_date: billDate, paid_amount: 0, items }, USER);
  return purchase.id;
}

async function pay(kind: Kind, partyId: string, amount: number): Promise<string> {
  const input = { party_id: partyId, amount, payment_date: getTodayISODate(), method: 'cash' as const };
  const rec =
    kind === 'customer'
      ? await paymentRepo.recordCustomerPayment(input, USER)
      : await paymentRepo.recordSupplierPayment(input, USER);
  return rec.id;
}

async function editPayment(kind: Kind, paymentId: string, amount: number): Promise<void> {
  const patch = { amount, payment_date: getTodayISODate(), method: 'cash' as const, note: 'journey edit' };
  if (kind === 'customer') await paymentRepo.updateCustomerPayment(paymentId, patch, USER);
  else await paymentRepo.updateSupplierPayment(paymentId, patch, USER);
}

/** Exact "paid/balance/status" triple per bill on all three surfaces + party balance. */
interface JourneyState {
  list: string[];
  detail: string[];
  profile: string[];
  party: number;
  payIds: string[];
  paySum: number;
}

async function journeyState(kind: Kind, partyId: string, billIds: string[]): Promise<JourneyState> {
  const list: string[] = [];
  const detail: string[] = [];
  const prof: string[] = [];
  let party = 0;
  let payIds: string[] = [];
  let paySum = 0;

  if (kind === 'customer') {
    // Sales list surface (S10): saleRepo.getAll -> paid_amount/balance_amount/computed_status
    const rows = await saleRepo.getAll();
    const byId = new Map(rows.map((r) => [r.id, r]));
    const profile = await customerRepo.getByIdWithProfile(partyId);
    if (!profile) throw new Error('customer profile missing');
    party = profile.customer.balance_receivable;
    payIds = profile.payments.map((p) => p.id);
    paySum = profile.payments.reduce((s, p) => s + p.amount, 0);
    const profById = new Map(profile.recent_bills.map((b) => [b.id, b]));
    for (const id of billIds) {
      const l = byId.get(id);
      list.push(l ? `${l.paid_amount}/${l.balance_amount}/${l.computed_status}` : 'MISSING');
      // Bill detail surface (S12): getByIdWithItems -> sale.computed_status
      const d = await saleRepo.getByIdWithItems(id);
      detail.push(d ? `${d.sale.paid_amount}/${d.sale.balance_amount}/${d.sale.computed_status}` : 'MISSING');
      // Customer profile bill row (S22): recent_bills -> computed_status
      const b = profById.get(id);
      prof.push(b ? `${b.paid_amount}/${b.balance_amount}/${b.computed_status}` : 'MISSING');
    }
  } else {
    // Purchases list surface (S13): purchaseRepo.getAll -> STORED status
    const rows = await purchaseRepo.getAll();
    const byId = new Map(rows.map((r) => [r.id, r]));
    const profile = await supplierRepo.getByIdWithProfile(partyId);
    if (!profile) throw new Error('supplier profile missing');
    party = profile.supplier.balance_payable;
    payIds = profile.payments.map((p) => p.id);
    paySum = profile.payments.reduce((s, p) => s + p.amount, 0);
    const profById = new Map(profile.recent_bills.map((b) => [b.id, b]));
    for (const id of billIds) {
      const l = byId.get(id);
      list.push(l ? `${l.paid_amount}/${l.balance_amount}/${l.status}` : 'MISSING');
      // Purchase detail surface (S15): getByIdWithItems -> STORED status
      const d = await purchaseRepo.getByIdWithItems(id);
      detail.push(d ? `${d.purchase.paid_amount}/${d.purchase.balance_amount}/${d.purchase.status}` : 'MISSING');
      // Supplier profile bill row (S27): recent_bills -> STORED status
      const b = profById.get(id);
      prof.push(b ? `${b.paid_amount}/${b.balance_amount}/${b.status}` : 'MISSING');
    }
  }
  return { list, detail, profile: prof, party, payIds: payIds.sort(), paySum };
}

/** Assert every surface of every bill + the party balance against the hand table. */
async function assertStep(
  tag: string,
  step: string,
  kind: Kind,
  partyId: string,
  billIds: string[],
  expBills: string[],
  expParty: number
): Promise<JourneyState> {
  const s = await journeyState(kind, partyId, billIds);
  for (let i = 0; i < billIds.length; i++) {
    eq(`${tag} ${step} B${i + 1} list paid/bal/status`, s.list[i], expBills[i]);
    eq(`${tag} ${step} B${i + 1} detail paid/bal/status`, s.detail[i], expBills[i]);
    eq(`${tag} ${step} B${i + 1} profile paid/bal/status`, s.profile[i], expBills[i]);
  }
  eq(`${tag} ${step} party balance`, s.party, expParty);
  return s;
}

/**
 * The edit-form model, identical in both worlds:
 *  today (S11:108) prefills paid_amount, V2 prefills initial_paid.
 */
async function saleFormInput(saleId: string): Promise<CreateSaleInput> {
  const detail = await saleRepo.getByIdWithItems(saleId);
  if (!detail) throw new Error(`sale ${saleId} not found`);
  const s = detail.sale;
  const formPaid = (s as unknown as { initial_paid?: number }).initial_paid ?? s.paid_amount;
  return {
    customer_id: s.customer_id,
    bill_date: s.bill_date,
    due_date: s.due_date,
    paid_amount: formPaid,
    discount_amount: s.discount_amount,
    notes: s.notes,
    items: detail.items.map((i) => ({
      product_id: i.product_id,
      quantity: i.quantity,
      rate: i.rate,
      unit: i.unit,
      pack_size: i.pack_size,
      standard_rate: i.standard_rate,
    })),
  };
}

async function purchaseFormInput(purchaseId: string): Promise<CreatePurchaseInput> {
  const detail = await purchaseRepo.getByIdWithItems(purchaseId);
  if (!detail) throw new Error(`purchase ${purchaseId} not found`);
  const p = detail.purchase;
  const formPaid = (p as unknown as { initial_paid?: number }).initial_paid ?? p.paid_amount;
  return {
    supplier_id: p.supplier_id,
    bill_date: p.bill_date,
    paid_amount: formPaid,
    notes: p.notes,
    items: detail.items.map((i) => ({
      product_id: i.product_id,
      quantity: i.quantity,
      rate: i.rate,
      unit: i.unit,
      pack_size: i.pack_size,
      standard_rate: i.standard_rate,
    })),
  };
}

// ---------------------------------------------------------------------------
// J1/J2 hand oracles (spreadsheet style — written by hand, no ledger functions)
// ---------------------------------------------------------------------------
const AMOUNTS = [1000, 1500, 2000, 2500, 3000]; // B1..B5, all created with paid 0

/** Bills table for policy 'last' (any opening) and policy 'first' + opening 0. Each row: S1..S9, each entry "paid/bal/status". */
const BILLS_X: string[][] = [
  ['1000/0/paid', '1000/500/partial', '0/2000/unpaid', '0/2500/unpaid', '0/3000/unpaid'], // S1 pay 2000
  ['1000/0/paid', '1000/500/partial', '0/2000/unpaid', '0/2500/unpaid', '0/3000/unpaid'], // S2 no-change save B2
  ['1000/0/paid', '1500/0/paid', '1000/1000/partial', '0/2500/unpaid', '0/3000/unpaid'], // S3 pay 1500
  ['1000/0/paid', '1500/0/paid', '1000/1000/partial', '0/2500/unpaid', '0/3000/unpaid'], // S4 expense 700
  ['1000/0/paid', '1500/0/paid', '1000/1000/partial', '0/2500/unpaid', '0/3000/unpaid'], // S5 no-change saves B1,B3
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '500/2000/partial', '0/3000/unpaid'], // S6 pay 1500
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '2500/0/paid', '3000/0/paid'], // S7 pay 5000 (all paid)
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '2500/0/paid', '2000/1000/partial'], // S8 edit payment 5000 -> 4000
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '500/2000/partial', '0/3000/unpaid'], // S9 delete payment (reversal = S6 state)
];

/** Bills table for policy 'first' + opening 500: the 500 opening is consumed by the FIRST payment. */
const BILLS_D: string[][] = [
  ['1000/0/paid', '500/1000/partial', '0/2000/unpaid', '0/2500/unpaid', '0/3000/unpaid'], // S1 pay 2000 (500 -> opening)
  ['1000/0/paid', '500/1000/partial', '0/2000/unpaid', '0/2500/unpaid', '0/3000/unpaid'], // S2 no-change save B2
  ['1000/0/paid', '1500/0/paid', '500/1500/partial', '0/2500/unpaid', '0/3000/unpaid'], // S3 pay 1500
  ['1000/0/paid', '1500/0/paid', '500/1500/partial', '0/2500/unpaid', '0/3000/unpaid'], // S4 expense 700
  ['1000/0/paid', '1500/0/paid', '500/1500/partial', '0/2500/unpaid', '0/3000/unpaid'], // S5 no-change saves B1,B3
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '0/2500/unpaid', '0/3000/unpaid'], // S6 pay 1500 (B3 exactly cleared)
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '2500/0/paid', '2500/500/partial'], // S7 pay 5000
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '2500/0/paid', '1500/1500/partial'], // S8 edit payment 5000 -> 4000
  ['1000/0/paid', '1500/0/paid', '2000/0/paid', '0/2500/unpaid', '0/3000/unpaid'], // S9 delete payment (reversal = S6 state)
];

const BILLS_ALL_UNPAID = ['0/1000/unpaid', '0/1500/unpaid', '0/2000/unpaid', '0/2500/unpaid', '0/3000/unpaid'];

/**
 * Party balance per step S1..S9. The party balance is policy-INDEPENDENT
 * (opening + billed - payments), so 'last' and 'first' share the table.
 *   opening 0:   10000 billed, payments cumulative 2000/3500/5000/10000,
 *                then edit 5000->4000 (9000), then delete (5000).
 *   opening 500: same but +500.
 */
const PARTY_OPEN0 = [8000, 8000, 6500, 6500, 6500, 5000, 0, 1000, 5000];
const PARTY_OPEN500 = [8500, 8500, 7000, 7000, 7000, 5500, 500, 1500, 5500];

// ---------------------------------------------------------------------------
// J1/J2 journey
// ---------------------------------------------------------------------------
async function runJourney(kind: Kind, policy: 'last' | 'first', opening: number): Promise<void> {
  const tag = `J${kind === 'customer' ? '1' : '2'}[${policy}|open=${opening}]`;
  await fresh();
  await setPolicy(policy);

  const partyId = await createParty(kind, `${kind} ${policy} ${opening}`, opening);
  await tick();
  const productId = (await productRepo.getAllWithStock())[0].id;
  const today = getTodayISODate();

  // 5 bills on different dates AND different created_at (FIFO tiebreak is created_at).
  const billIds: string[] = [];
  for (let i = 0; i < 5; i++) {
    billIds.push(await createBill(kind, partyId, productId, addDaysISODate(today, -(5 - i)), AMOUNTS[i]));
    await tick();
  }

  // S0 — after creation: everything unpaid, party = opening + 10000
  await assertStep(tag, 'S0-create', kind, partyId, billIds, BILLS_ALL_UNPAID, opening + 10000);

  const table = policy === 'first' && opening === 500 ? BILLS_D : BILLS_X;
  const partyTable = opening === 500 ? PARTY_OPEN500 : PARTY_OPEN0;

  // S1 — pay 2000
  await pay(kind, partyId, 2000);
  await tick();
  await assertStep(tag, 'S1-pay2000', kind, partyId, billIds, table[0], partyTable[0]);

  // S2 — open B2 in the edit form model, change NOTHING, save
  const before = await journeyState(kind, partyId, billIds);
  const syncBefore = await db.sync_queue.toArray();
  const syncBeforeIds = new Set(syncBefore.map((r) => r.id));
  if (kind === 'customer') {
    const form = await saleFormInput(billIds[1]);
    eq(`${tag} S2 edit-form paid field prefilled from initial_paid (V2 form model)`, form.paid_amount, 0);
    await saleRepo.updateSale(billIds[1], form, USER);
    const row = (await saleRepo.getByIdWithItems(billIds[1]))?.sale as unknown as { initial_paid?: number };
    eq(`${tag} S2 initial_paid still 0 after no-change save`, row?.initial_paid, 0);
  } else {
    const form = await purchaseFormInput(billIds[1]);
    eq(`${tag} S2 edit-form paid field prefilled from initial_paid (V2 form model)`, form.paid_amount, 0);
    await purchaseRepo.updatePurchase(billIds[1], form, USER);
    const row = (await purchaseRepo.getByIdWithItems(billIds[1]))?.purchase as unknown as { initial_paid?: number };
    eq(`${tag} S2 initial_paid still 0 after no-change save`, row?.initial_paid, 0);
  }
  await tick();
  const after = await assertStep(tag, 'S2-nochange-save-B2', kind, partyId, billIds, table[1], partyTable[1]);
  eq(`${tag} S2 party unchanged by no-change save`, after.party, before.party);
  eq(`${tag} S2 payments unchanged (count)`, after.payIds.length, before.payIds.length);
  eq(`${tag} S2 payments unchanged (sum)`, after.paySum, before.paySum);
  eq(`${tag} S2 payments unchanged (ids)`, after.payIds.join(','), before.payIds.join(','));
  // REPORT (not asserted): how many sync_queue rows the no-change save wrote.
  const syncAfter = await db.sync_queue.toArray();
  const addedSync = syncAfter.filter((r) => !syncBeforeIds.has(r.id));
  const breakdown = addedSync.reduce<Record<string, number>>((m, r) => {
    const k = `${r.table_name}/${r.operation}`;
    m[k] = (m[k] ?? 0) + 1;
    return m;
  }, {});
  console.log(`REPORT ${tag} S2 no-change save wrote ${addedSync.length} sync_queue row(s): ${JSON.stringify(breakdown)}`);

  // S3 — pay 1500
  await pay(kind, partyId, 1500);
  await tick();
  await assertStep(tag, 'S3-pay1500', kind, partyId, billIds, table[2], partyTable[2]);

  // S4 — add expense 700: party balance must NOT move
  const partyBeforeExpense = (await journeyState(kind, partyId, billIds)).party;
  const expense = await expenseRepo.create(
    { category: 'Other', amount: 700, expense_date: today, note: 'journey expense' },
    USER
  );
  await tick();
  eq(`${tag} S4 expense recorded with amount 700`, expense.amount, 700);
  const s4 = await assertStep(tag, 'S4-expense700', kind, partyId, billIds, table[3], partyTable[3]);
  eq(`${tag} S4 party unchanged by expense`, s4.party, partyBeforeExpense);

  // S5 — no-change saves on B1 and B3
  const beforeSaves = await journeyState(kind, partyId, billIds);
  if (kind === 'customer') {
    await saleRepo.updateSale(billIds[0], await saleFormInput(billIds[0]), USER);
    await saleRepo.updateSale(billIds[2], await saleFormInput(billIds[2]), USER);
  } else {
    await purchaseRepo.updatePurchase(billIds[0], await purchaseFormInput(billIds[0]), USER);
    await purchaseRepo.updatePurchase(billIds[2], await purchaseFormInput(billIds[2]), USER);
  }
  await tick();
  const s5 = await assertStep(tag, 'S5-nochange-save-B1-B3', kind, partyId, billIds, table[4], partyTable[4]);
  eq(`${tag} S5 party unchanged by no-change saves`, s5.party, beforeSaves.party);

  // S6 — pay 1500
  await pay(kind, partyId, 1500);
  await tick();
  await assertStep(tag, 'S6-pay1500', kind, partyId, billIds, table[5], partyTable[5]);

  // S7 — pay 5000: everything paid
  const bigPayment = await pay(kind, partyId, 5000);
  await tick();
  await assertStep(tag, 'S7-pay5000', kind, partyId, billIds, table[6], partyTable[6]);

  // S8 — edit THAT payment 5000 -> 4000
  await editPayment(kind, bigPayment, 4000);
  await tick();
  await assertStep(tag, 'S8-edit-payment-4000', kind, partyId, billIds, table[7], partyTable[7]);

  // S9 — delete it
  await paymentRepo.softDelete(bigPayment, USER);
  await tick();
  await assertStep(tag, 'S9-delete-payment', kind, partyId, billIds, table[8], partyTable[8]);

  assertNoFails();
}

// ---------------------------------------------------------------------------
// J1 — customer accident journey (4 variants)
// ---------------------------------------------------------------------------
describe('J1 — customer accident journey: 5 sales, payments, no-change saves, payment edit + delete', () => {
  it('J1 customer journey [policy=last, opening=0]', async () => {
    await runJourney('customer', 'last', 0);
  });

  it('J1 customer journey [policy=last, opening=500]', async () => {
    await runJourney('customer', 'last', 500);
  });

  it('J1 customer journey [policy=first, opening=0]', async () => {
    await runJourney('customer', 'first', 0);
  });

  it('J1 customer journey [policy=first, opening=500]', async () => {
    await runJourney('customer', 'first', 500);
  });
});

// ---------------------------------------------------------------------------
// J2 — same journey for a SUPPLIER (4 variants)
// ---------------------------------------------------------------------------
describe('J2 — supplier accident journey: 5 purchases PU-, payments, no-change saves, payment edit + delete', () => {
  it('J2 supplier journey [policy=last, opening=0]', async () => {
    await runJourney('supplier', 'last', 0);
  });

  it('J2 supplier journey [policy=last, opening=500]', async () => {
    await runJourney('supplier', 'last', 500);
  });

  it('J2 supplier journey [policy=first, opening=0]', async () => {
    await runJourney('supplier', 'first', 0);
  });

  it('J2 supplier journey [policy=first, opening=500]', async () => {
    await runJourney('supplier', 'first', 500);
  });
});

// ---------------------------------------------------------------------------
// J3 — one fixed month (Nov 2026), hand-reconciled
// ---------------------------------------------------------------------------
const J3_START = '2026-11-01';
const J3_END = '2026-11-30';
const J3_SALE_CYCLE = [800, 1500, 1200, 2000, 2500]; // days 1..25 cycle, Σ 40000
const J3_PURCHASE_CYCLE = [1000, 1800, 2400, 3000]; // days 1..20 cycle, Σ 41000
const J3_EXPENSES: Array<{ day: number; amount: number }> = [
  { day: 2, amount: 250 },
  { day: 5, amount: 250 },
  { day: 9, amount: 250 },
  { day: 12, amount: 250 },
  { day: 15, amount: 500 },
  { day: 18, amount: 500 },
  { day: 21, amount: 1200 },
  { day: 26, amount: 800 },
]; // Σ 4000, day-26 (800) voided -> 3200 active
/** 30 surviving payments as CREATED (before the 2 edits): Σ 18700 -> after edits Σ 19000. */
const J3_PAY_CREATED: number[] = [
  ...Array(9).fill(300),
  ...Array(10).fill(500),
  ...Array(5).fill(1000),
  ...Array(4).fill(1250),
  200, // E1: created 200, edited to 300
  800, // E2: created 800, edited to 1000
];

/** Hand oracle: plain arithmetic sums in test code. NO ledger functions. */
function handJ3() {
  let totalSales = 0;
  for (let day = 1; day <= 25; day++) totalSales += J3_SALE_CYCLE[(day - 1) % J3_SALE_CYCLE.length]; // 40000
  let totalPurchases = 0;
  for (let day = 1; day <= 20; day++) totalPurchases += J3_PURCHASE_CYCLE[(day - 1) % J3_PURCHASE_CYCLE.length]; // 41000
  let totalExpenses = 0;
  for (const e of J3_EXPENSES) totalExpenses += e.amount; // 4000
  // 30 surviving payments after the 2 edits: 10x300 + 10x500 + 6x1000 + 4x1250
  let received = 0;
  for (let i = 0; i < 10; i++) received += 300;
  for (let i = 0; i < 10; i++) received += 500;
  for (let i = 0; i < 6; i++) received += 1000;
  for (let i = 0; i < 4; i++) received += 1250; // 19000

  const voidedSale = 2500; // day-25 sale voided
  const voidedPurchase = 3000; // day-20 purchase voided
  const voidedExpense = 800; // day-26 expense voided
  const opening = 4000; // customer opening balance
  const supOpening = 1500; // supplier opening balance (NO supplier payments at all)

  const salesActive = totalSales - voidedSale; // 37500
  const purchasesActive = totalPurchases - voidedPurchase; // 38000
  const expenses = totalExpenses - voidedExpense; // 3200
  const closing = opening + salesActive - received; // 22500
  const supClosing = supOpening + purchasesActive; // 39500

  // self-checks on the literals above (always green — guards against typos)
  eq('hand oracle sanity: total sales', totalSales, 40000);
  eq('hand oracle sanity: total purchases', totalPurchases, 41000);
  eq('hand oracle sanity: total expenses', totalExpenses, 4000);
  eq('hand oracle sanity: payments received', received, 19000);

  return { opening, supOpening, salesActive, purchasesActive, expenses, received, closing, supClosing };
}

let j3Seed: Promise<{ custId: string; supId: string }> | null = null;
function getJ3(): Promise<{ custId: string; supId: string }> {
  if (!j3Seed) j3Seed = seedJ3();
  return j3Seed;
}

async function seedJ3(): Promise<{ custId: string; supId: string }> {
  await fresh();
  await setPolicy('last'); // J3 identity hand-computed for policy 'last'

  const cust = await customerRepo.create(
    { name: 'J3 Customer', phone: '0300-1110001', address: 'J3 month', opening_balance: 4000 },
    USER
  );
  const sup = await supplierRepo.create(
    { name: 'J3 Supplier', phone: '0300-1110002', address: 'J3 month', opening_balance: 1500 },
    USER
  );
  await tick();
  const productId = (await productRepo.getAllWithStock())[0].id;

  // ~25 sales, days 1..25 of Nov 2026, all created paid 0, distinct created_at
  const saleIds: string[] = [];
  for (let day = 1; day <= 25; day++) {
    const amount = J3_SALE_CYCLE[(day - 1) % J3_SALE_CYCLE.length];
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: `${J3_START.slice(0, 7)}-${pad(day)}`,
        paid_amount: 0,
        items: [{ product_id: productId, unit: 'pc', quantity: 1, rate: amount }],
      },
      USER
    );
    saleIds.push(sale.id);
    await tick();
  }
  // void #1: day-25 sale (2500)
  await saleRepo.softDelete(saleIds[24], USER);
  await tick();

  // ~20 purchases, days 1..20 of Nov 2026, all created paid 0
  const purchaseIds: string[] = [];
  for (let day = 1; day <= 20; day++) {
    const amount = J3_PURCHASE_CYCLE[(day - 1) % J3_PURCHASE_CYCLE.length];
    const purchase = await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        bill_date: `${J3_START.slice(0, 7)}-${pad(day)}`,
        paid_amount: 0,
        items: [{ product_id: productId, unit: 'pc', quantity: 1, rate: amount }],
      },
      USER
    );
    purchaseIds.push(purchase.id);
    await tick();
  }
  // void #2: day-20 purchase (3000)
  await purchaseRepo.softDelete(purchaseIds[19], USER);
  await tick();

  // 30 customer payments (all backdated into Nov 2026 while created "now")
  const payIds: string[] = [];
  for (let i = 0; i < J3_PAY_CREATED.length; i++) {
    const amount = J3_PAY_CREATED[i];
    const paymentDate = i < 28 ? `${J3_START.slice(0, 7)}-${pad((i % 28) + 1)}` : i === 28 ? '2026-11-10' : '2026-11-12';
    const rec = await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount, payment_date: paymentDate, method: 'cash', note: `J3 p${i}` },
      USER
    );
    payIds.push(rec.id);
    await tick();
  }
  // 2 payment edits: 200 -> 300 and 800 -> 1000 (final Σ 19000)
  await paymentRepo.updateCustomerPayment(
    payIds[28],
    { amount: 300, payment_date: '2026-11-10', method: 'cash', note: 'J3 p28' },
    USER
  );
  await tick();
  await paymentRepo.updateCustomerPayment(
    payIds[29],
    { amount: 1000, payment_date: '2026-11-12', method: 'cash', note: 'J3 p29' },
    USER
  );
  await tick();
  // 1 payment delete: created 700 then deleted — must leave NO money behind
  const doomed = await paymentRepo.recordCustomerPayment(
    { party_id: cust.id, amount: 700, payment_date: '2026-11-15', method: 'cash', note: 'J3 doomed' },
    USER
  );
  await paymentRepo.softDelete(doomed.id, USER);
  await tick();

  // 2 bill edits (notes only — totals must not move)
  for (const idx of [2, 11]) {
    const form = await saleFormInput(saleIds[idx]);
    form.notes = `J3 bill edit ${idx + 1}`;
    await saleRepo.updateSale(saleIds[idx], form, USER);
    await tick();
  }

  // 8 expenses, then void #3: day-26 (800)
  const expIds: string[] = [];
  for (const e of J3_EXPENSES) {
    const rec = await expenseRepo.create(
      { category: 'Other', amount: e.amount, expense_date: `${J3_START.slice(0, 7)}-${pad(e.day)}`, note: 'J3' },
      USER
    );
    expIds.push(rec.id);
    await tick();
  }
  await expenseRepo.softDelete(expIds[expIds.length - 1], USER);
  await tick();

  return { custId: cust.id, supId: sup.id };
}

async function partyStatement(kind: Kind, partyId: string, start: string, end: string) {
  if (kind === 'customer') {
    const p = await customerRepo.getByIdWithProfile(partyId);
    if (!p) throw new Error('customer profile missing');
    return buildPartyStatement({
      party_name: p.customer.name,
      party_phone: p.customer.phone,
      party_type: 'customer',
      opening_balance: p.customer.opening_balance,
      bills: p.recent_bills.map((b) => ({
        bill_no: b.bill_no,
        bill_date: b.bill_date,
        total_amount: b.total_amount,
        paid_amount: b.paid_amount,
        initial_paid: b.initial_paid,
        created_at: b.created_at,
      })),
      payments: p.payments.map((x) => ({
        payment_date: x.payment_date,
        amount: x.amount,
        method: x.method,
        created_at: x.created_at,
      })),
      start_date: start,
      end_date: end,
    });
  }
  const p = await supplierRepo.getByIdWithProfile(partyId);
  if (!p) throw new Error('supplier profile missing');
  return buildPartyStatement({
    party_name: p.supplier.name,
    party_phone: p.supplier.phone,
    party_type: 'supplier',
    opening_balance: p.supplier.opening_balance,
    bills: p.recent_bills.map((b) => ({
      bill_no: b.bill_no,
      bill_date: b.bill_date,
      total_amount: b.total_amount,
      paid_amount: b.paid_amount,
      initial_paid: b.initial_paid,
      created_at: b.created_at,
    })),
    payments: p.payments.map((x) => ({
      payment_date: x.payment_date,
      amount: x.amount,
      method: x.method,
      created_at: x.created_at,
    })),
    start_date: start,
    end_date: end,
  });
}

describe('J3 — one fixed month (Nov 2026): hand-reconciled month-end figures', () => {
  it('J3a month-end statement: opening, total sales, total received, expenses, closing = opening + sales - received', async () => {
    const { custId } = await getJ3();
    const H = handJ3();
    const stmt = await partyStatement('customer', custId, J3_START, J3_END);
    eq('J3a statement opening balance', stmt.period_opening_balance, H.opening);
    eq('J3a statement total sales (debits)', stmt.total_debit, H.salesActive);
    eq('J3a statement total received (credits)', stmt.total_credit, H.received);
    eq('J3a statement closing balance', stmt.closing_balance, H.closing);
    eq(
      'J3a closing == opening + sales - received',
      stmt.closing_balance,
      H.opening + H.salesActive - H.received
    );
    const expenses = await expenseRepo.getByDateRange(J3_START, J3_END);
    eq(
      'J3a expenses in month (active rows summed by date)',
      expenses.reduce((s, e) => s + e.amount, 0),
      H.expenses
    );
    const ps = await buildPeriodSummary({ startDate: J3_START, endDate: J3_END, label: 'November 2026', period: 'month' });
    eq('J3a period-summary total sales', ps.totalSale, H.salesActive);
    eq('J3a period-summary total expense', ps.totalExpense, H.expenses);
    assertNoFails();
  });

  it('J3b customer: statement last running balance == profile balance == dashboard receivable == ledger total', async () => {
    const { custId } = await getJ3();
    const H = handJ3();
    const stmt = await partyStatement('customer', custId, '2000-01-01', '2100-12-31');
    const last = stmt.rows[stmt.rows.length - 1].running_balance;
    const profile = await customerRepo.getByIdWithProfile(custId);
    if (!profile) throw new Error('customer profile missing');
    const dash = await dashboardRepo.getSummary('month');
    // Ledger screen total, formula replicated from S32_LedgerCustomersScreen.tsx:116
    const ledger = (await customerRepo.getAllWithBalances())
      .filter((c) => c.id === custId)
      .reduce((sum, c) => sum + Math.max(0, c.balance_receivable), 0);

    eq('J3b statement last running balance', last, H.closing);
    eq('J3b customer profile balance', profile.customer.balance_receivable, H.closing);
    eq('J3b dashboard receivable contribution', dash.total_receivable, H.closing);
    eq('J3b ledger screen total', ledger, H.closing);
    eq('J3b statement == profile', last, profile.customer.balance_receivable);
    eq('J3b profile == dashboard', profile.customer.balance_receivable, dash.total_receivable);
    assertNoFails();
  });

  it('J3c supplier: statement last running balance == profile balance == dashboard payable == ledger total', async () => {
    const { supId } = await getJ3();
    const H = handJ3();
    const stmt = await partyStatement('supplier', supId, '2000-01-01', '2100-12-31');
    const last = stmt.rows[stmt.rows.length - 1].running_balance;
    const profile = await supplierRepo.getByIdWithProfile(supId);
    if (!profile) throw new Error('supplier profile missing');
    const dash = await dashboardRepo.getSummary('month');
    // Ledger screen total, formula replicated from S32_LedgerCustomersScreen.tsx:127
    const ledger = (await supplierRepo.getAllWithBalances())
      .filter((s) => s.id === supId)
      .reduce((sum, s) => sum + Math.max(0, s.balance_payable), 0);

    eq('J3c statement last running balance', last, H.supClosing);
    eq('J3c supplier profile balance', profile.supplier.balance_payable, H.supClosing);
    eq('J3c dashboard payable contribution', dash.total_payable, H.supClosing);
    eq('J3c ledger screen total', ledger, H.supClosing);
    eq('J3c statement == profile', last, profile.supplier.balance_payable);
    eq('J3c profile == dashboard', profile.supplier.balance_payable, dash.total_payable);
    assertNoFails();
  });

  it('J3d identity: sum(per-bill balances) + openingRemaining - advance == party balance (customer & supplier)', async () => {
    const { custId, supId } = await getJ3();
    const H = handJ3();

    // --- customer, policy 'last': payments settle bills first, opening last.
    const cp = await customerRepo.getByIdWithProfile(custId);
    if (!cp) throw new Error('customer profile missing');
    const sumCustBals = cp.recent_bills.reduce((s, b) => s + b.balance_amount, 0);
    const appliedToOpening = Math.min(Math.max(H.received - H.salesActive, 0), H.opening); // 0
    const openingRemaining = H.opening - appliedToOpening; // 4000
    const advance = Math.max(H.received - H.salesActive - H.opening, 0); // 0
    eq('J3d customer sum of per-bill balances', sumCustBals, H.salesActive - H.received); // 18500
    eq('J3d customer openingRemaining (hand, policy last)', openingRemaining, 4000);
    eq('J3d customer advance (hand)', advance, 0);
    eq(
      'J3d customer identity: sum(bals) + openingRemaining - advance == party balance',
      sumCustBals + openingRemaining - advance,
      cp.customer.balance_receivable
    );

    // --- supplier: no supplier payments at all, opening untouched.
    const sp = await supplierRepo.getByIdWithProfile(supId);
    if (!sp) throw new Error('supplier profile missing');
    const sumSupBals = sp.recent_bills.reduce((s, p) => s + p.balance_amount, 0);
    eq('J3d supplier sum of per-bill balances', sumSupBals, H.purchasesActive); // 38000
    eq('J3d supplier openingRemaining (hand)', H.supOpening, 1500);
    eq(
      'J3d supplier identity: sum(bals) + opening == party balance',
      sumSupBals + H.supOpening,
      sp.supplier.balance_payable
    );
    assertNoFails();
  });

  /**
   * J3e — SAME month seed, but WITH supplier payments.
   * Declared LAST in this describe on purpose: it appends rows to the shared,
   * memoized J3 seed (getJ3()), so J3a..J3d must read the seed first. J4 calls
   * fresh() and wipes the DB afterwards, so nothing downstream is affected.
   *
   * 5 supplier payments, hand-computed:
   *   P1 600   @2026-11-03  partial (vs day-1 purchase 1000)
   *   P2 2500  @2026-11-08  partial
   *   P3 4000  @2026-11-14  partial
   *   P4 800 -> EDITED to 1200 @2026-11-18
   *   P5 600   @2026-11-22  created then DELETED (must leave no money behind)
   * surviving sum = 600 + 2500 + 4000 + 1200 = 8300
   * supplier balance = opening 1500 + purchases 38000 - payments 8300 = 31200
   * 4 surfaces must agree at 31200. RED today: supplierRepo.ts:19-21
   * double-subtracts supplier payments (all four surfaces land on 22300).
   */
  it('J3e supplier with 5 payments (partial x3, one edit, one delete): 4 surfaces agree on hand balance 31200', async () => {
    const { supId } = await getJ3();
    const H = handJ3();

    await paymentRepo.recordSupplierPayment(
      { party_id: supId, amount: 600, payment_date: '2026-11-03', method: 'cash', note: 'J3e p1 partial' },
      USER
    );
    await tick();
    await paymentRepo.recordSupplierPayment(
      { party_id: supId, amount: 2500, payment_date: '2026-11-08', method: 'cash', note: 'J3e p2 partial' },
      USER
    );
    await tick();
    await paymentRepo.recordSupplierPayment(
      { party_id: supId, amount: 4000, payment_date: '2026-11-14', method: 'cash', note: 'J3e p3 partial' },
      USER
    );
    await tick();
    const p4 = await paymentRepo.recordSupplierPayment(
      { party_id: supId, amount: 800, payment_date: '2026-11-18', method: 'cash', note: 'J3e p4 created 800' },
      USER
    );
    await tick();
    const p5 = await paymentRepo.recordSupplierPayment(
      { party_id: supId, amount: 600, payment_date: '2026-11-22', method: 'cash', note: 'J3e p5 doomed' },
      USER
    );
    await tick();
    // one edit: 800 -> 1200
    await paymentRepo.updateSupplierPayment(p4.id, { amount: 1200, payment_date: '2026-11-18', method: 'cash', note: 'J3e p4 edited' }, USER);
    await tick();
    // one delete
    await paymentRepo.softDelete(p5.id, USER);
    await tick();

    // --- hand oracle (plain arithmetic, no ledger functions) ---
    const surviving = 600 + 2500 + 4000 + 1200; // 8300
    const expected = H.supOpening + H.purchasesActive - surviving; // 1500 + 38000 - 8300
    eq('J3e hand sanity: supplier opening', H.supOpening, 1500);
    eq('J3e hand sanity: active purchases', H.purchasesActive, 38000);
    eq('J3e hand sanity: surviving supplier payments', surviving, 8300);
    eq('J3e hand sanity: expected supplier balance', expected, 31200);

    // --- the 4 surfaces ---
    const stmt = await partyStatement('supplier', supId, '2000-01-01', '2100-12-31');
    const last = stmt.rows[stmt.rows.length - 1].running_balance;
    const profile = await supplierRepo.getByIdWithProfile(supId);
    if (!profile) throw new Error('supplier profile missing');
    const dash = await dashboardRepo.getSummary('month');
    // Ledger screen total, formula replicated from S32_LedgerCustomersScreen.tsx:127
    const ledger = (await supplierRepo.getAllWithBalances())
      .filter((s) => s.id === supId)
      .reduce((sum, s) => sum + Math.max(0, s.balance_payable), 0);

    eq('J3e statement last running balance', last, expected);
    eq('J3e supplier profile balance', profile.supplier.balance_payable, expected);
    eq('J3e dashboard payable contribution', dash.total_payable, expected);
    eq('J3e ledger screen total', ledger, expected);
    eq('J3e statement == profile', last, profile.supplier.balance_payable);
    eq('J3e profile == dashboard', profile.supplier.balance_payable, dash.total_payable);
    // payment bookkeeping: 4 surviving rows (5th deleted), sum 8300
    eq('J3e surviving supplier payment count', profile.payments.length, 4);
    eq('J3e surviving supplier payment sum', profile.payments.reduce((s, p) => s + p.amount, 0), surviving);
    assertNoFails();
  });

  it('J3f customer with cash-at-creation sales (6 cash, 6 credit, 1 void) + 10 backdated payments (1 edit, 1 delete) + 5 expenses', async () => {
    await fresh();
    const prod = (await productRepo.getAllWithStock())[0];
    const cust = await customerRepo.create(
      {
        name: 'J3f Customer',
        phone: '0300-9999999',
        address: 'J3f Addr',
        opening_balance: 1000,
      },
      USER,
    );
    await tick();

    const saleSpecs = [
      { date: '2026-11-01', total: 2000, paid: 2000 }, // fully paid at creation
      { date: '2026-11-03', total: 3000, paid: 1500 }, // half paid at creation
      { date: '2026-11-05', total: 4000, paid: 1000 },
      { date: '2026-11-07', total: 5000, paid: 2000 },
      { date: '2026-11-09', total: 2500, paid: 500 },
      { date: '2026-11-11', total: 3500, paid: 1000 },
      { date: '2026-11-13', total: 3000, paid: 0 },
      { date: '2026-11-15', total: 4500, paid: 0 },
      { date: '2026-11-17', total: 2000, paid: 0 },
      { date: '2026-11-19', total: 6000, paid: 0 },
      { date: '2026-11-22', total: 3500, paid: 0 },
      { date: '2026-11-26', total: 4000, paid: 0 }, // will be voided
    ];
    let voidTargetId = '';
    for (let i = 0; i < saleSpecs.length; i++) {
      const sp = saleSpecs[i];
      const created = await saleRepo.createSale(
        {
          customer_id: cust.id,
          bill_date: sp.date,
          paid_amount: sp.paid,
          items: [{ product_id: prod.id, unit: 'pc', quantity: sp.total / 100, rate: 100 }],
        },
        USER,
      );
      if (i === saleSpecs.length - 1) voidTargetId = created.id;
      await tick();
    }
    await saleRepo.softDelete(voidTargetId, USER);
    await tick();

    // 10 backdated customer payments
    const paySpecs = [
      { date: '2026-11-02', amount: 1000, note: 'J3f p1' },
      { date: '2026-11-05', amount: 1500, note: 'J3f p2' },
      { date: '2026-11-08', amount: 2000, note: 'J3f p3' },
      { date: '2026-11-11', amount: 2500, note: 'J3f p4' },
      { date: '2026-11-14', amount: 1000, note: 'J3f p5' },
      { date: '2026-11-17', amount: 3000, note: 'J3f p6' },
      { date: '2026-11-20', amount: 1500, note: 'J3f p7' },
      { date: '2026-11-23', amount: 2000, note: 'J3f p8' },
      { date: '2026-11-25', amount: 1200, note: 'J3f p9 edit' },
      { date: '2026-11-28', amount: 900, note: 'J3f p10 delete' },
    ];
    const payIds: string[] = [];
    for (const ps of paySpecs) {
      const p = await paymentRepo.recordCustomerPayment(
        { party_id: cust.id, amount: ps.amount, payment_date: ps.date, method: 'cash', note: ps.note },
        USER,
      );
      payIds.push(p.id);
      await tick();
    }
    // 1 payment edit: 1200 -> 1800
    await paymentRepo.updateCustomerPayment(
      payIds[8],
      { amount: 1800, payment_date: '2026-11-25', method: 'cash', note: 'J3f p9 edited' },
      USER,
    );
    await tick();
    // 1 payment delete
    await paymentRepo.softDelete(payIds[9], USER);
    await tick();

    // 5 expenses
    for (let i = 1; i <= 5; i++) {
      await expenseRepo.create(
        { category: 'Misc', amount: 500, expense_date: `2026-11-0${i}`, note: `J3f exp ${i}` },
        USER,
      );
    }
    await tick();

    // Hand computation (plain arithmetic, no ledger functions)
    const opening = 1000;
    const totalSales = 2000 + 3000 + 4000 + 5000 + 2500 + 3500 + 3000 + 4500 + 2000 + 6000 + 3500; // 39000
    const cashAtCreation = 2000 + 1500 + 1000 + 2000 + 500 + 1000; // 8000
    const paymentsSum = 1000 + 1500 + 2000 + 2500 + 1000 + 3000 + 1500 + 2000 + 1800; // 16300
    const totalReceived = cashAtCreation + paymentsSum; // 24300
    const closing = opening + totalSales - cashAtCreation - paymentsSum; // 15700

    const monthStmt = await partyStatement('customer', cust.id, '2026-11-01', '2026-11-30');
    const fullStmt = await partyStatement('customer', cust.id, '2000-01-01', '2100-12-31');
    const fullLast = fullStmt.rows[fullStmt.rows.length - 1].running_balance;
    const profile = await customerRepo.getByIdWithProfile(cust.id);
    if (!profile) throw new Error('J3f customer profile missing');
    const dash = await dashboardRepo.getSummary('month');
    const ledger = (await customerRepo.getAllWithBalances())
      .filter((c) => c.id === cust.id)
      .reduce((sum, c) => sum + Math.max(0, c.balance_receivable), 0);

    eq('J3f month-end statement opening', monthStmt.period_opening_balance, opening);
    eq('J3f month-end statement total debit', monthStmt.total_debit, totalSales);
    eq('J3f month-end statement total received', monthStmt.total_credit, totalReceived);
    eq('J3f month-end statement closing', monthStmt.closing_balance, closing);
    eq('J3f full-range statement last running balance', fullLast, closing);
    eq('J3f customer profile balance', profile.customer.balance_receivable, closing);
    eq('J3f dashboard receivable contribution', dash.total_receivable, closing);
    eq('J3f ledger screen total', ledger, closing);
    assertNoFails();
  });
});

// ---------------------------------------------------------------------------
// J4 — no-change edit is idempotent for sales AND purchases
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;

/** Field-by-field diff of two snapshots, ignoring updated_at. */
function diffSummary(before: Row[], after: Row[], includeAdded = true): string {
  const afterById = new Map(after.map((r) => [String(r.id), r]));
  const beforeIds = new Set(before.map((r) => String(r.id)));
  const problems: string[] = [];
  for (const b of before) {
    const a = afterById.get(String(b.id));
    if (!a) {
      problems.push(`removed ${String(b.id)}`);
      continue;
    }
    for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (k === 'updated_at') continue; // the ONLY allowed difference
      if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) {
        problems.push(`${String(b.id)}.${k}: ${JSON.stringify(b[k])} -> ${JSON.stringify(a[k])}`);
      }
    }
  }
  if (includeAdded) {
    for (const a of after) {
      if (!beforeIds.has(String(a.id))) problems.push(`added ${String(a.id)}`);
    }
  }
  return problems.length === 0 ? 'no change' : problems.join(' | ');
}

interface J4Opts {
  /** Also assert stock_movements id-level idempotence (J4c). */
  movements?: boolean;
  /** Defer assertNoFails to the caller so J4c can run sale + purchase, then assert once. */
  deferAssert?: boolean;
}

async function j4Run(kind: Kind, tag: string, opts: J4Opts = {}): Promise<void> {
  await fresh();
  await setPolicy('last');
  const today = getTodayISODate();
  const productId = (await productRepo.getAllWithStock())[0].id;

  // Seed: 1 bill of 2000 created paid 0 + a partial payment of 500.
  // The payment leaves stored status stale ('unpaid') — a no-change save must NOT touch it.
  let billId: string;
  if (kind === 'customer') {
    const cust = await customerRepo.create(
      { name: 'J4 Customer', phone: '0300-2220001', address: 'J4', opening_balance: 0 },
      USER
    );
    await tick();
    billId = (
      await saleRepo.createSale(
        { customer_id: cust.id, bill_date: today, paid_amount: 0, items: [{ product_id: productId, unit: 'pc', quantity: 1, rate: 2000 }] },
        USER
      )
    ).id;
    await tick();
    await paymentRepo.recordCustomerPayment({ party_id: cust.id, amount: 500, payment_date: today, method: 'cash' }, USER);
    await tick();
  } else {
    const sup = await supplierRepo.create(
      { name: 'J4 Supplier', phone: '0300-2220002', address: 'J4', opening_balance: 0 },
      USER
    );
    await tick();
    billId = (
      await purchaseRepo.createPurchase(
        { supplier_id: sup.id, bill_date: today, paid_amount: 0, items: [{ product_id: productId, unit: 'pc', quantity: 1, rate: 2000 }] },
        USER
      )
    ).id;
    await tick();
    await paymentRepo.recordSupplierPayment({ party_id: sup.id, amount: 500, payment_date: today, method: 'cash' }, USER);
    await tick();
  }

  const before = {
    sales: (await db.sales.toArray()) as unknown as Row[],
    purchases: (await db.purchases.toArray()) as unknown as Row[],
    payments: (await db.payments.toArray()) as unknown as Row[],
    movements: (await db.stock_movements.toArray()) as unknown as Row[],
    sync: (await db.sync_queue.toArray()) as unknown as Row[],
  };

  // No-change save through the REAL edit-form model (change NOTHING).
  await tick(); // ensure updated_at has a measurable chance to move
  if (kind === 'customer') await saleRepo.updateSale(billId, await saleFormInput(billId), USER);
  else await purchaseRepo.updatePurchase(billId, await purchaseFormInput(billId), USER);

  const after = {
    sales: (await db.sales.toArray()) as unknown as Row[],
    purchases: (await db.purchases.toArray()) as unknown as Row[],
    payments: (await db.payments.toArray()) as unknown as Row[],
    movements: (await db.stock_movements.toArray()) as unknown as Row[],
    sync: (await db.sync_queue.toArray()) as unknown as Row[],
  };

  // REPORT (not asserted): does the edited row's updated_at move on a no-change save?
  const billBefore = (kind === 'customer' ? before.sales : before.purchases).find((r) => String(r.id) === billId);
  const billAfter = (kind === 'customer' ? after.sales : after.purchases).find((r) => String(r.id) === billId);
  const uaBefore = String(billBefore?.updated_at ?? 'MISSING');
  const uaAfter = String(billAfter?.updated_at ?? 'MISSING');
  console.log(`REPORT ${tag} no-change save: updated_at ${uaBefore} -> ${uaAfter} (changed=${uaBefore !== uaAfter})`);

  eq(`${tag} sales rows equal except updated_at`, diffSummary(before.sales, after.sales), 'no change');
  eq(`${tag} purchases rows equal except updated_at`, diffSummary(before.purchases, after.purchases), 'no change');
  eq(`${tag} payments rows equal except updated_at`, diffSummary(before.payments, after.payments), 'no change');
  // sync_queue: no NEW rows allowed either (diffSummary without added; breakdown below).
  eq(`${tag} sync_queue rows equal except updated_at`, diffSummary(before.sync, after.sync, false), 'no change');
  const beforeSyncIds = new Set(before.sync.map((r) => String(r.id)));
  const addedSync = after.sync.filter((r) => !beforeSyncIds.has(String(r.id)));
  const breakdown =
    addedSync
      .map((r) => `${String(r.table_name)}/${String(r.operation)}`)
      .sort()
      .join(', ') || 'none';
  eq(`${tag} sync_queue added rows breakdown`, breakdown, 'none');

  // J4c — the exact STEP 1a rule: if the form values are unchanged, there must be
  // NO delete/recreate of items/movements and NO enqueue. Asserted id-by-id.
  if (opts.movements) {
    const afterMovById = new Map(after.movements.map((r) => [String(r.id), r]));
    const beforeMovIds = new Set(before.movements.map((r) => String(r.id)));
    const afterMovIds = new Set(after.movements.map((r) => String(r.id)));
    const addedMov = after.movements.filter((r) => !beforeMovIds.has(String(r.id)));
    const removedMov = before.movements.filter((r) => !afterMovIds.has(String(r.id)));
    const changedMov = before.movements.filter((b) => {
      const a = afterMovById.get(String(b.id));
      if (!a) return false;
      for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
        if (k === 'updated_at') continue;
        if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) return true;
      }
      return false;
    });
    const idList = (rows: Row[]) => rows.map((r) => String(r.id)).join(',') || 'none';
    eq(`${tag} sync_queue added rows count`, addedSync.length, 0);
    eq(`${tag} stock_movements added ids`, idList(addedMov), 'none');
    eq(`${tag} stock_movements removed ids`, idList(removedMov), 'none');
    eq(`${tag} stock_movements changed ids (excl updated_at)`, idList(changedMov), 'none');
  }
  if (!opts.deferAssert) assertNoFails();
}

describe('J4 — no-change edit idempotence (sales AND purchases)', () => {
  it('J4a sale no-change save: sales/purchases/payments/sync_queue equal except updated_at', async () => {
    await j4Run('customer', 'J4a-sale');
  });

  it('J4b purchase no-change save: sales/purchases/payments/sync_queue equal except updated_at', async () => {
    await j4Run('supplier', 'J4b-purchase');
  });

  it('J4c no-change save writes 0 sync_queue rows and 0 changed stock_movements ids', async () => {
    await j4Run('customer', 'J4c-sale', { movements: true, deferAssert: true });
    await j4Run('supplier', 'J4c-purchase', { movements: true, deferAssert: true });
    assertNoFails();
  });
});
