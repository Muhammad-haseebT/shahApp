import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { db } from '../../src/db/database';
import { runDataHealthCheck } from '../../src/lib/dataHealth';
import { getInvoiceSettings, setInvoiceSettings } from '../../src/lib/invoiceSettings';
import { buildPartyStatement } from '../../src/lib/statementBuilder';
import {
  customerRepo,
  dashboardRepo,
  paymentRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../../src/repositories/index';
import type { CurrentUser } from '../../src/types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function randDate(rng: () => number): string {
  const dayOffset = randInt(rng, 0, 58); // 2026-01-01 .. 2026-02-28
  const dt = new Date(Date.UTC(2026, 0, 1 + dayOffset));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface OracleBill {
  id: string;
  date: string;
  seq: number;
  items: Array<{ qty: number; rate: number }>;
  total: number;
  initialPaid: number;
  voided: boolean;
  frozenPaid: number;
  frozenBal: number;
  frozenStatus: string;
}

interface OraclePayment {
  id: string;
  date: string;
  seq: number;
  amount: number;
  deleted: boolean;
}

function computeOracle(
  opening: number,
  policy: 'last' | 'first',
  bills: OracleBill[],
  payments: OraclePayment[],
) {
  const liveBills = bills.filter((b) => !b.voided);
  const livePays = payments.filter((p) => !p.deleted);
  const sumTotals = liveBills.reduce((s, b) => s + b.total, 0);
  const sumInit = liveBills.reduce((s, b) => s + b.initialPaid, 0);
  const sumPays = livePays.reduce((s, p) => s + p.amount, 0);
  const balance = opening + sumTotals - sumInit - sumPays;

  let pool = sumPays + Math.max(-opening, 0);
  let openingDebt = Math.max(opening, 0);
  if (policy === 'first' && openingDebt > 0) {
    const used = Math.min(openingDebt, pool);
    openingDebt -= used;
    pool -= used;
  }

  const sorted = [...liveBills].sort(
    (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq),
  );
  const billStates = new Map<string, { paid: number; bal: number; status: string }>();
  for (const b of sorted) {
    const due = b.total - b.initialPaid;
    const alloc = Math.min(due, pool);
    pool -= alloc;
    const paid = b.initialPaid + alloc;
    const bal = b.total - paid;
    const status = bal === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    billStates.set(b.id, { paid, bal, status });
  }

  return { balance, billStates };
}

const RANDOM_SEQ = Number.parseInt(process.env.RANDOM_SEQ ?? '40', 10) || 40;

const COMBOS: Array<{ kind: 'customer' | 'supplier'; policy: 'last' | 'first'; comboIndex: number }> = [
  { kind: 'customer', policy: 'last', comboIndex: 0 },
  { kind: 'customer', policy: 'first', comboIndex: 1 },
  { kind: 'supplier', policy: 'last', comboIndex: 2 },
  { kind: 'supplier', policy: 'first', comboIndex: 3 },
];

const OP_NAMES = [
  'create_bill',
  'edit_bill_paid',
  'edit_bill_noop',
  'edit_bill_total',
  'void_bill',
  'create_payment',
  'edit_payment',
  'delete_payment',
  'payment_before_any_bill',
] as const;

interface ComboCoverage {
  counts: Record<(typeof OP_NAMES)[number], number>;
  maxLiveBills: number;
  sumLiveBillsEnd: number;
  sequences: number;
}

const coverageByCombo = new Map<string, ComboCoverage>();

describe(`Step 2b-i — Seeded Random Sequences (RANDOM_SEQ=${RANDOM_SEQ} per combo)`, () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-15T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(() => {
    for (const [label, cov] of coverageByCombo.entries()) {
      const avg = cov.sequences > 0 ? (cov.sumLiveBillsEnd / cov.sequences).toFixed(2) : '0.00';
      console.log(`\n=== Coverage: ${label} (seqs=${cov.sequences}, maxLiveBills=${cov.maxLiveBills}, avgLiveBills=${avg}) ===`);
      console.table(cov.counts);
    }
  });

  for (const combo of COMBOS) {
    it(`${combo.kind} x policy=${combo.policy} (${RANDOM_SEQ} sequences)`, async () => {
      const comboLabel = `${combo.kind}-${combo.policy}`;
      const cov: ComboCoverage = {
        counts: {
          create_bill: 0,
          edit_bill_paid: 0,
          edit_bill_noop: 0,
          edit_bill_total: 0,
          void_bill: 0,
          create_payment: 0,
          edit_payment: 0,
          delete_payment: 0,
          payment_before_any_bill: 0,
        },
        maxLiveBills: 0,
        sumLiveBillsEnd: 0,
        sequences: RANDOM_SEQ,
      };
      coverageByCombo.set(comboLabel, cov);
      for (let n = 0; n < RANDOM_SEQ; n++) {
        const seed = combo.comboIndex * 100000 + n;
        const rng = mulberry32(seed);

        await db.delete();
        await db.open();
        const now = new Date().toISOString();
        await db.products.add({
          id: 'prod-r',
          name: 'Eggs',
          sku: 'EGG-R',
          unit: 'pc',
          base_price: 100,
          purchase_price: 80,
          default_sale_rate: 100,
          default_purchase_rate: 80,
          stock_quantity: 1000000,
          min_stock_alert: 10,
          reorder_level: 10,
          pack_size: 1,
          category: 'eggs',
          is_active: true,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        } as never);
        setInvoiceSettings({ ...getInvoiceSettings(), payment_allocation_opening: combo.policy });
        await new Promise((r) => setTimeout(r, 2));

        const opening =
          rng() < 0.5 ? randInt(rng, -30, 50) * 100 : randInt(rng, -3000, 5000);
        const party =
          combo.kind === 'customer'
            ? await customerRepo.create(
                { name: `R_${seed}`, phone: '0300-1234567', address: 'R', opening_balance: opening },
                USER,
              )
            : await supplierRepo.create(
                { name: `R_${seed}`, phone: '0300-1234567', address: 'R', opening_balance: opening },
                USER,
              );

        const bills: OracleBill[] = [];
        const payments: OraclePayment[] = [];
        const opsLog: string[] = [];
        const numOps = randInt(rng, 6, 14);
        let seqCounter = 0;

        for (let step = 0; step < numOps; step++) {
          vi.advanceTimersByTime(1000);
          seqCounter++;
          const sqIdsBefore = new Set((await db.sync_queue.toArray()).map((q) => q.id));

          const liveBills = bills.filter((b) => !b.voided);
          const livePays = payments.filter((p) => !p.deleted);
          const choices: string[] = ['create_bill', 'create_payment'];
          if (liveBills.length > 0) {
            choices.push('edit_bill_paid', 'edit_bill_noop', 'edit_bill_total', 'void_bill');
          }
          if (livePays.length > 0) {
            choices.push('edit_payment', 'delete_payment');
          }

          let op = choices[randInt(rng, 0, choices.length - 1)];
          // Occasionally force a payment before any bill on step 0
          if (step === 0 && rng() < 0.15) op = 'create_payment';
          if (op === 'create_payment' && liveBills.length === 0) {
            cov.counts.payment_before_any_bill++;
          } else {
            cov.counts[op as keyof typeof cov.counts]++;
          }

          let isPaymentOp = false;
          let isNoopOp = false;

          if (op === 'create_bill') {
            const date = randDate(rng);
            const itemCount = randInt(rng, 1, 3);
            const items: Array<{ qty: number; rate: number }> = [];
            let total = 0;
            for (let i = 0; i < itemCount; i++) {
              const qty = randInt(rng, 1, 20);
              const rate = randInt(rng, 20, 150);
              items.push({ qty, rate });
              total += qty * rate;
            }
            const paidMode = randInt(rng, 0, 2);
            const initPaid = paidMode === 0 ? 0 : paidMode === 1 ? randInt(rng, 1, total - 1) : total;
            const repoItems = items.map((it) => ({
              product_id: 'prod-r',
              unit: 'pc' as const,
              quantity: it.qty,
              rate: it.rate,
            }));
            const created =
              combo.kind === 'customer'
                ? await saleRepo.createSale({ customer_id: party.id, bill_date: date, paid_amount: initPaid, items: repoItems }, USER)
                : await purchaseRepo.createPurchase({ supplier_id: party.id, bill_date: date, paid_amount: initPaid, items: repoItems }, USER);
            bills.push({
              id: created.id,
              date,
              seq: seqCounter,
              items,
              total,
              initialPaid: initPaid,
              voided: false,
              frozenPaid: 0,
              frozenBal: 0,
              frozenStatus: 'unpaid',
            });
            opsLog.push(`${step}:create_bill(${date},tot=${total},ip=${initPaid})`);
          } else if (op === 'edit_bill_paid') {
            const target = liveBills[randInt(rng, 0, liveBills.length - 1)];
            const newIp = randInt(rng, 0, target.total);
            const repoItems = target.items.map((it) => ({
              product_id: 'prod-r',
              unit: 'pc' as const,
              quantity: it.qty,
              rate: it.rate,
            }));
            if (combo.kind === 'customer') {
              await saleRepo.updateSale(
                target.id,
                { customer_id: party.id, bill_date: target.date, paid_amount: newIp, items: repoItems },
                USER,
              );
            } else {
              await purchaseRepo.updatePurchase(
                target.id,
                { supplier_id: party.id, bill_date: target.date, paid_amount: newIp, items: repoItems },
                USER,
              );
            }
            target.initialPaid = newIp;
            opsLog.push(`${step}:edit_bill_paid(${target.id.slice(0, 6)},ip=${newIp})`);
          } else if (op === 'edit_bill_noop') {
            const target = liveBills[randInt(rng, 0, liveBills.length - 1)];
            const repoItems = target.items.map((it) => ({
              product_id: 'prod-r',
              unit: 'pc' as const,
              quantity: it.qty,
              rate: it.rate,
            }));
            if (combo.kind === 'customer') {
              const cur = (await db.sales.get(target.id))!;
              await saleRepo.updateSale(
                target.id,
                {
                  customer_id: cur.customer_id,
                  bill_date: cur.bill_date,
                  due_date: cur.due_date,
                  paid_amount: cur.initial_paid ?? cur.paid_amount,
                  notes: cur.notes,
                  items: repoItems,
                },
                USER,
              );
            } else {
              const cur = (await db.purchases.get(target.id))!;
              await purchaseRepo.updatePurchase(
                target.id,
                {
                  supplier_id: cur.supplier_id,
                  bill_date: cur.bill_date,
                  paid_amount: cur.initial_paid ?? cur.paid_amount,
                  notes: cur.notes,
                  items: repoItems,
                },
                USER,
              );
            }
            isNoopOp = true;
            opsLog.push(`${step}:edit_bill_noop(${target.id.slice(0, 6)})`);
          } else if (op === 'edit_bill_total') {
            const target = liveBills[randInt(rng, 0, liveBills.length - 1)];
            const newQty = randInt(rng, 1, 25);
            const newItems = target.items.map((it, idx) => (idx === 0 ? { ...it, qty: newQty } : it));
            const newTotal = newItems.reduce((s, it) => s + it.qty * it.rate, 0);
            if (newTotal < target.initialPaid) {
              opsLog.push(`${step}:edit_bill_total_skipped`);
              continue;
            }
            const repoItems = newItems.map((it) => ({
              product_id: 'prod-r',
              unit: 'pc' as const,
              quantity: it.qty,
              rate: it.rate,
            }));
            if (combo.kind === 'customer') {
              await saleRepo.updateSale(
                target.id,
                { customer_id: party.id, bill_date: target.date, paid_amount: target.initialPaid, items: repoItems },
                USER,
              );
            } else {
              await purchaseRepo.updatePurchase(
                target.id,
                { supplier_id: party.id, bill_date: target.date, paid_amount: target.initialPaid, items: repoItems },
                USER,
              );
            }
            target.items = newItems;
            target.total = newTotal;
            opsLog.push(`${step}:edit_bill_total(tot=${newTotal})`);
          } else if (op === 'void_bill') {
            const target = liveBills[randInt(rng, 0, liveBills.length - 1)];
            const pre = computeOracle(opening, combo.policy, bills, payments).billStates.get(target.id)!;
            target.frozenPaid = pre.paid;
            target.frozenBal = pre.bal;
            target.frozenStatus = pre.status;
            if (combo.kind === 'customer') await saleRepo.softDelete(target.id, USER);
            else await purchaseRepo.softDelete(target.id, USER);
            target.voided = true;
            opsLog.push(`${step}:void_bill(${target.id.slice(0, 6)})`);
          } else if (op === 'create_payment') {
            const date = randDate(rng);
            const amount = randInt(rng, 100, 8000);
            const p =
              combo.kind === 'customer'
                ? await paymentRepo.recordCustomerPayment({ party_id: party.id, amount, payment_date: date, method: 'cash' }, USER)
                : await paymentRepo.recordSupplierPayment({ party_id: party.id, amount, payment_date: date, method: 'cash' }, USER);
            payments.push({ id: p.id, date, seq: seqCounter, amount, deleted: false });
            isPaymentOp = true;
            opsLog.push(`${step}:create_pay(${date},amt=${amount})`);
          } else if (op === 'edit_payment') {
            const target = livePays[randInt(rng, 0, livePays.length - 1)];
            const amount = randInt(rng, 100, 8000);
            if (combo.kind === 'customer') {
              await paymentRepo.updateCustomerPayment(target.id, { amount, payment_date: target.date, method: 'cash' }, USER);
            } else {
              await paymentRepo.updateSupplierPayment(target.id, { amount, payment_date: target.date, method: 'cash' }, USER);
            }
            target.amount = amount;
            isPaymentOp = true;
            opsLog.push(`${step}:edit_pay(${target.id.slice(0, 6)},amt=${amount})`);
          } else if (op === 'delete_payment') {
            const target = livePays[randInt(rng, 0, livePays.length - 1)];
            await paymentRepo.softDelete(target.id, USER);
            target.deleted = true;
            isPaymentOp = true;
            opsLog.push(`${step}:del_pay(${target.id.slice(0, 6)})`);
          }

          const ctx = `[${combo.kind}|${combo.policy}|seed=${seed}|step=${step}|ops=${opsLog.join(',')}]`;
          const oracle = computeOracle(opening, combo.policy, bills, payments);

          // (a) party balance on profile & list
          if (combo.kind === 'customer') {
            const prof = await customerRepo.getByIdWithProfile(party.id);
            const listRow = (await customerRepo.getAllWithBalances()).find((c) => c.id === party.id);
            expect(prof?.customer.balance_receivable, `${ctx} (a) profile balance`).toBe(oracle.balance);
            expect(listRow?.balance_receivable, `${ctx} (a) list balance`).toBe(oracle.balance);

            // (b) & (c) & (h)
            for (const b of bills) {
              const row = await db.sales.get(b.id);
              if (!b.voided) {
                expect(row?.initial_paid, `${ctx} (h) initial_paid defined`).toBeDefined();
                expect(row?.initial_paid, `${ctx} (h) initial_paid not null`).not.toBeNull();
                const exp = oracle.billStates.get(b.id)!;
                expect([row?.paid_amount, row?.balance_amount, row?.status], `${ctx} (b) live bill ${b.id}`).toEqual([exp.paid, exp.bal, exp.status]);
              } else {
                expect([row?.paid_amount, row?.balance_amount, row?.status], `${ctx} (c) void bill ${b.id}`).toEqual([b.frozenPaid, b.frozenBal, b.frozenStatus]);
              }
            }

            // (d) full-range statement
            const stmt = buildPartyStatement({
              party_name: prof!.customer.name,
              party_phone: prof!.customer.phone,
              party_type: 'customer',
              opening_balance: prof!.customer.opening_balance,
              bills: prof!.recent_bills,
              payments: prof!.payments,
              start_date: '2000-01-01',
              end_date: '2100-12-31',
            });
            expect(stmt.closing_balance, `${ctx} (d) statement closing`).toBe(oracle.balance);
          } else {
            const prof = await supplierRepo.getByIdWithProfile(party.id);
            const listRow = (await supplierRepo.getAllWithBalances()).find((s) => s.id === party.id);
            expect(prof?.supplier.balance_payable, `${ctx} (a) profile balance`).toBe(oracle.balance);
            expect(listRow?.balance_payable, `${ctx} (a) list balance`).toBe(oracle.balance);

            for (const b of bills) {
              const row = await db.purchases.get(b.id);
              if (!b.voided) {
                expect(row?.initial_paid, `${ctx} (h) initial_paid defined`).toBeDefined();
                expect(row?.initial_paid, `${ctx} (h) initial_paid not null`).not.toBeNull();
                const exp = oracle.billStates.get(b.id)!;
                expect([row?.paid_amount, row?.balance_amount, row?.status], `${ctx} (b) live bill ${b.id}`).toEqual([exp.paid, exp.bal, exp.status]);
              } else {
                expect([row?.paid_amount, row?.balance_amount, row?.status], `${ctx} (c) void bill ${b.id}`).toEqual([b.frozenPaid, b.frozenBal, b.frozenStatus]);
              }
            }

            const stmt = buildPartyStatement({
              party_name: prof!.supplier.name,
              party_phone: prof!.supplier.phone,
              party_type: 'supplier',
              opening_balance: prof!.supplier.opening_balance,
              bills: prof!.recent_bills,
              payments: prof!.payments,
              start_date: '2000-01-01',
              end_date: '2100-12-31',
            });
            expect(stmt.closing_balance, `${ctx} (d) statement closing`).toBe(oracle.balance);
          }

          // (e) dashboard
          const dash = await dashboardRepo.getSummary('month');
          if (combo.kind === 'customer') {
            expect(dash.total_receivable, `${ctx} (e) dash receivable`).toBe(Math.max(0, oracle.balance));
            expect(dash.total_customer_advance, `${ctx} (e) dash customer advance`).toBe(Math.max(0, -oracle.balance));
          } else {
            expect(dash.total_payable, `${ctx} (e) dash payable`).toBe(Math.max(0, oracle.balance));
            expect(dash.total_supplier_advance, `${ctx} (e) dash supplier advance`).toBe(Math.max(0, -oracle.balance));
          }

          // (f) sync_queue
          const sqAfter = await db.sync_queue.toArray();
          const newSq = sqAfter.filter((q) => !sqIdsBefore.has(q.id));
          if (isPaymentOp) {
            expect(newSq.every((q) => q.table_name === 'payments'), `${ctx} (f) payment op only enqueues payments`).toBe(true);
          }
          if (isNoopOp) {
            expect(newSq.length, `${ctx} (f) noop edit enqueues 0 rows`).toBe(0);
          }

          // (g) dataHealth
          const [customers, suppliers, sales, purchases, allPays, appSettings] = await Promise.all([
            db.customers.toArray(),
            db.suppliers.toArray(),
            db.sales.toArray(),
            db.purchases.toArray(),
            db.payments.toArray(),
            db.app_settings.toArray(),
          ]);
          const health = runDataHealthCheck({
            customers,
            suppliers,
            sales,
            purchases,
            payments: allPays,
            appSettings,
          });
          expect(
            health.issues.filter((i) => i.severity === 'error' || i.code === 'stale_bill_cache'),
            `${ctx} (g) dataHealth`,
          ).toEqual([]);
        }
        const liveEnd = bills.filter((b) => !b.voided).length;
        if (liveEnd > cov.maxLiveBills) cov.maxLiveBills = liveEnd;
        cov.sumLiveBillsEnd += liveEnd;
      }
      if (RANDOM_SEQ >= 40) {
        for (const opName of OP_NAMES) {
          expect(
            cov.counts[opName],
            `Coverage check: ${opName} count must be > 0 for ${comboLabel}`,
          ).toBeGreaterThan(0);
        }
      }
    }, 600000);
  }
});
