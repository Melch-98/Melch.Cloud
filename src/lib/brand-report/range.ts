import { isIsoDate, utcDay } from '@/lib/meta-reach/dates';
import type { DateRange } from '@/lib/brand-report/types';

export function defaultReportRange(now = new Date()): DateRange {
  const today = utcDay(now);
  const year = Number(today.slice(0, 4));
  const from = `${year}-01-01`;
  const yesterday = shiftDay(today, -1);
  const to = yesterday < from ? from : yesterday;
  return { from, to, year, partialYear: to < `${year}-12-31` };
}

export function parseReportRange(
  params: { from?: string | string[]; to?: string | string[]; range?: string | string[] },
  now = new Date(),
): DateRange | { error: string } {
  const fallback = defaultReportRange(now);
  const range = first(params.range);
  if (range && range !== 'ytd') return { error: 'range must be ytd when set' };
  const from = first(params.from) || fallback.from;
  const to = first(params.to) || fallback.to;
  if (!isIsoDate(from) || !isIsoDate(to)) return { error: 'from and to must be YYYY-MM-DD' };
  if (from > to) return { error: 'from must be on or before to' };
  const year = Number(from.slice(0, 4));
  return {
    from,
    to,
    year,
    partialYear: to < `${year}-12-31`,
  };
}

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return (value[0] || '').trim();
  return (value || '').trim();
}

function shiftDay(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function monthKey(day: string): string {
  return day.slice(0, 7);
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
}

export function lastDayOfMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m || 1, 0));
  return dt.toISOString().slice(0, 10);
}

export function eachMonth(from: string, to: string): string[] {
  const months: string[] = [];
  let cursor = `${from.slice(0, 7)}-01`;
  const end = `${to.slice(0, 7)}-01`;
  while (cursor <= end) {
    months.push(cursor.slice(0, 7));
    const [y, m] = cursor.split('-').map(Number);
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    cursor = next;
  }
  return months;
}
