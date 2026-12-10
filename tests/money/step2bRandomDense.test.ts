import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMBOS,
  OP_NAMES,
  runCombination,
  type ComboCoverage,
  type OpName,
} from './helpers/randomModel';

const RANDOM_SEQ_DENSE = Number.parseInt(process.env.RANDOM_SEQ_DENSE ?? '30', 10) || 30;

const DENSE_WEIGHTS: Record<OpName, number> = {
  create_bill: 35,
  create_payment: 20,
  edit_payment: 10,
  delete_payment: 5,
  edit_bill_paid: 8,
  edit_bill_total: 8,
  edit_bill_noop: 5,
  void_bill: 4,
  payment_before_any_bill: 5,
};

const coverageByCombo = new Map<string, ComboCoverage>();

describe(`Step 2c — Dense Seeded Random Sequences (RANDOM_SEQ_DENSE=${RANDOM_SEQ_DENSE} per combo)`, () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-15T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(() => {
    for (const [label, cov] of coverageByCombo.entries()) {
      const avgBills = cov.sequences > 0 ? (cov.sumLiveBillsEnd / cov.sequences).toFixed(2) : '0.00';
      const avgPays = cov.sequences > 0 ? (cov.sumLivePaymentsEnd / cov.sequences).toFixed(2) : '0.00';
      console.log(
        `\n=== Dense Coverage: ${label} (seqs=${cov.sequences}, maxLiveBills=${cov.maxLiveBills}, avgLiveBills=${avgBills}, avgLivePayments=${avgPays}) ===`,
      );
      console.table(cov.counts);
    }
  });

  for (const combo of COMBOS) {
    it(`${combo.kind} x policy=${combo.policy} (${RANDOM_SEQ_DENSE} dense sequences)`, async () => {
      const comboLabel = `${combo.kind}-${combo.policy}`;
      const cov = await runCombination(combo, {
        sequences: RANDOM_SEQ_DENSE,
        seedOffset: 50000,
        minOps: 15,
        maxOps: 30,
        weights: DENSE_WEIGHTS,
      });
      coverageByCombo.set(comboLabel, cov);

      const avgLiveBills = cov.sumLiveBillsEnd / cov.sequences;
      expect(
        avgLiveBills,
        `Dense guard: avgLiveBills (${avgLiveBills.toFixed(2)}) must be >= 3.5 for ${comboLabel}`,
      ).toBeGreaterThanOrEqual(3.5);
      expect(
        cov.maxLiveBills,
        `Dense guard: maxLiveBills (${cov.maxLiveBills}) must be >= 8 for ${comboLabel}`,
      ).toBeGreaterThanOrEqual(8);

      for (const opName of OP_NAMES) {
        expect(
          cov.counts[opName],
          `Dense guard: ${opName} count must be > 0 for ${comboLabel}`,
        ).toBeGreaterThan(0);
      }
    }, 900000);
  }
});
