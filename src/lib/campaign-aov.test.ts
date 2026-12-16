import { describe, expect, it } from 'vitest';
import { makeFmt } from '@/lib/format';
import { averageOrderValue, formatAverageOrderValue } from '@/lib/campaign-aov';

const money = (n: number) => makeFmt('USD').currencyFull(n);

describe('average order value', () => {
  it('divides total purchase revenue by total purchases', () => {
    const rows = [
      { purchaseValue: 100, purchases: 1 },
      { purchaseValue: 50, purchases: 4 },
    ];
    const purchaseValue = rows.reduce((sum, row) => sum + row.purchaseValue, 0);
    const purchases = rows.reduce((sum, row) => sum + row.purchases, 0);

    expect(averageOrderValue(purchaseValue, purchases)).toBe(30);
    expect(averageOrderValue(100, 1)).toBe(100);
    expect(averageOrderValue(50, 4)).toBe(12.5);
    expect(formatAverageOrderValue(purchaseValue, purchases, money)).toBe('$30.00');
  });

  it('shows an em dash when purchases is 0 or missing, and currency when revenue is 0', () => {
    expect(averageOrderValue(80, 0)).toBeNull();
    expect(averageOrderValue(80, null)).toBeNull();
    expect(averageOrderValue(null, 3)).toBeNull();
    expect(averageOrderValue(Number.NaN, 3)).toBeNull();
    expect(averageOrderValue(80, Number.NaN)).toBeNull();
    expect(formatAverageOrderValue(80, 0, money)).toBe('—');
    expect(formatAverageOrderValue(80, null, money)).toBe('—');
    expect(formatAverageOrderValue(undefined, undefined, money)).toBe('—');
    expect(formatAverageOrderValue(99.5, 2, money)).toBe('$49.75');
    expect(averageOrderValue(0, 4)).toBe(0);
    expect(formatAverageOrderValue(0, 4, money)).toBe('$0.00');
  });
});
