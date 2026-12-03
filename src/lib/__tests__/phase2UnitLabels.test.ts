import { describe, expect, it } from 'vitest';
import { formatLineSummary, formatQty } from '../eggUnits';

describe('Phase 2: formatQty and formatLineSummary', () => {
  it('formats singular and plural quantities with units', () => {
    expect(formatQty(1, 'crate')).toBe('1 crate');
    expect(formatQty(10, 'crate')).toBe('10 crates');
    expect(formatQty(1, 'tray')).toBe('1 tray');
    expect(formatQty(5, 'tray')).toBe('5 trays');
    expect(formatQty(1, 'pc')).toBe('1 pc');
    expect(formatQty(3, 'pc')).toBe('3 pcs');
  });

  it('formats multi-line summary with product names', () => {
    expect(
      formatLineSummary([
        { product_name: 'Full', quantity: 10, unit: 'crate' },
        { product_name: 'Grams', quantity: 5, unit: 'tray' },
      ])
    ).toBe('Full - 10 crates, Grams - 5 trays');
  });
});
