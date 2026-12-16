/**
 * Average order value from purchase revenue and purchase count.
 * Callers pass the totals for the current filters and date range
 * (sum of purchaseValue / sum of purchases), not an average of per-row AOVs.
 * Null when purchases is 0 or missing so the card can show an em dash.
 */
export function averageOrderValue(
  purchaseValue: number | null | undefined,
  purchases: number | null | undefined,
): number | null {
  if (purchaseValue == null || purchases == null) return null;
  if (!Number.isFinite(purchaseValue) || !Number.isFinite(purchases)) return null;
  if (purchases === 0) return null;
  return purchaseValue / purchases;
}

export const AOV_EMPTY = '—';

export function formatAverageOrderValue(
  purchaseValue: number | null | undefined,
  purchases: number | null | undefined,
  formatCurrency: (n: number) => string,
): string {
  const aov = averageOrderValue(purchaseValue, purchases);
  return aov == null ? AOV_EMPTY : formatCurrency(aov);
}
