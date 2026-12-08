const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Calendar shift on a YYYY-MM-DD string. Uses UTC so a day is always 24h. */
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`. Positive when `b` is later. */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function assertDateRange(since: string, until: string, maxDays = 370): string | null {
  if (!isIsoDate(since) || !isIsoDate(until)) return 'since and until must be YYYY-MM-DD';
  if (since > until) return 'since must be on or before until';
  if (daysBetween(since, until) + 1 > maxDays) return `Date range is capped at ${maxDays} days`;
  return null;
}
