import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMBOS,
  OP_NAMES,
  runCombination,
  type ComboCoverage,
} from './helpers/randomModel';

const RANDOM_SEQ = Number.parseInt(process.env.RANDOM_SEQ ?? '40', 10) || 40;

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
      const cov = await runCombination(combo, {
        sequences: RANDOM_SEQ,
        seedOffset: 0,
        minOps: 6,
        maxOps: 14,
      });
      coverageByCombo.set(comboLabel, cov);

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
