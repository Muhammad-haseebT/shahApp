import { describe, expect, it } from 'vitest';
import { buildMonthRangeLabels } from '../../screens/S38_MonthEndSummaryScreen';

describe('Phase 8: Audit bugs', () => {
  it('buildMonthRangeLabels generates months from earliest to current, newest first', () => {
    expect(buildMonthRangeLabels('2026-10', '2026-12')).toEqual(['Dec 2026', 'Nov 2026', 'Oct 2026']);
    expect(buildMonthRangeLabels(null, '2026-12')).toEqual(['Dec 2026']);
  });
});
