import { segmentBucket } from '@/lib/meta-funnel';
import type { ReachKind } from '@/lib/meta-reach/series';

export interface ParsedDay {
  day: string;
  spend: number;
  totalReach: number;
  /** Null when the new-audience breakdown did not return. Zero when it returned and the new segment was empty. */
  newReach: number | null;
  currency: string | null;
}

export interface ParsedReach {
  days: ParsedDay[];
  reachKind: ReachKind;
  segmentKeys: string[];
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function money(value: unknown): number {
  const n = num(value);
  if (n === null) return 0;
  return Math.round(n * 100) / 100;
}

function people(value: unknown): number {
  const n = num(value);
  if (n === null) return 0;
  return Math.round(n);
}

function dayOf(row: Record<string, unknown>): string | null {
  const start = typeof row.date_start === 'string' ? row.date_start : '';
  const stop = typeof row.date_stop === 'string' ? row.date_stop : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  // A row that covers more than one day is not a daily unique. Do not store it as one.
  if (stop && stop !== start) return null;
  return start;
}

function currencyOf(row: Record<string, unknown>): string | null {
  const code = typeof row.account_currency === 'string' ? row.account_currency.trim().toUpperCase() : '';
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

/**
 * Account-level daily insights, plus the optional user_segment_key breakdown.
 * `segmentRows === null` means the breakdown call failed or was rejected.
 * An empty array means Meta answered and had no segment rows.
 *
 * New reach is only the prospecting bucket (new / prospecting). Engaged and
 * existing are not added in. Rows for the same day are not added together:
 * the first account row wins, and the largest prospecting row wins.
 * A multi-day insight row is dropped.
 * An unrecognized segment key, with no prospecting key, is not called new.
 */
export function parseReachResponses(input: {
  totalRows: Array<Record<string, unknown>>;
  segmentRows: Array<Record<string, unknown>> | null;
}): ParsedReach {
  const totals = new Map<string, { spend: number; totalReach: number; currency: string | null }>();
  for (const row of input.totalRows) {
    const day = dayOf(row);
    if (!day || totals.has(day)) continue;
    totals.set(day, {
      spend: money(row.spend),
      totalReach: people(row.reach),
      currency: currencyOf(row),
    });
  }

  const segmentKeys = new Set<string>();
  const prospecting = new Map<string, number>();
  let recognized = false;
  let unknown = false;
  if (input.segmentRows) {
    for (const row of input.segmentRows) {
      const day = dayOf(row);
      const key = typeof row.user_segment_key === 'string' ? row.user_segment_key : '';
      if (key) segmentKeys.add(key);
      const bucket = segmentBucket(key);
      if (bucket === 'unknown') {
        if (key) unknown = true;
        continue;
      }
      recognized = true;
      if (!day || bucket !== 'prospecting') continue;
      const reach = people(row.reach);
      const current = prospecting.get(day);
      if (current === undefined || reach > current) prospecting.set(day, reach);
    }
  }

  const segmentOk = input.segmentRows !== null;
  const reachKind: ReachKind = segmentOk && recognized && !(unknown && prospecting.size === 0)
    ? 'new_segment'
    : 'total';

  const days: ParsedDay[] = [];
  totals.forEach((total, day) => {
    days.push({
      day,
      spend: total.spend,
      totalReach: total.totalReach,
      newReach: reachKind === 'new_segment' ? (prospecting.get(day) ?? 0) : null,
      currency: total.currency,
    });
  });
  days.sort((a, b) => a.day.localeCompare(b.day));

  const segmentKeyList: string[] = [];
  segmentKeys.forEach((key) => segmentKeyList.push(key));
  segmentKeyList.sort();

  return { days, reachKind, segmentKeys: segmentKeyList };
}

export interface StoredNewReach {
  day: string;
  new_reach: number | null;
}

export interface DailyUpsert {
  day: string;
  spend: number;
  total_reach: number;
  new_reach: number | null;
  currency: string | null;
}

/**
 * When the segment call failed, keep a new-audience number already stored.
 * A failed call is not evidence that the brand has no new-audience segment.
 */
export function mergeDailyRows(
  existing: StoredNewReach[],
  parsed: ParsedReach,
  segmentOk: boolean,
): DailyUpsert[] {
  const prev = new Map(existing.map((row) => [row.day, row.new_reach]));
  return parsed.days.map((day) => ({
    day: day.day,
    spend: day.spend,
    total_reach: day.totalReach,
    currency: day.currency,
    new_reach: segmentOk ? day.newReach : (prev.has(day.day) ? prev.get(day.day) ?? null : null),
  }));
}

export function nextReachKind(
  previous: ReachKind | null,
  segmentOk: boolean,
  parsedKind: ReachKind,
): ReachKind | null {
  if (!segmentOk) return previous;
  return parsedKind;
}
