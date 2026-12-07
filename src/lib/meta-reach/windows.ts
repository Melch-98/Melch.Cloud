import { addDays } from '@/lib/meta-reach/dates';

/** Inclusive days of history to store. Meta insights keep well past a year. */
export const BACKFILL_DAYS = 365;
/** One Graph time_range per brand per cron run. 90 days stays in one page at limit 500. */
export const CHUNK_DAYS = 90;
/** Recent days are requested again because Meta revises them. */
export const REFRESH_DAYS = 14;
/** Skip a finished brand until the last good pull is this old. */
export const REFRESH_STALE_MS = 20 * 60 * 60 * 1000;

export interface PullWindow {
  since: string;
  until: string;
  purpose: 'backfill' | 'refresh';
}

export function backfillStart(today: string): string {
  return addDays(today, -(BACKFILL_DAYS - 1));
}

/**
 * Next account-level window for one brand.
 * Backfill walks backward from today, one chunk at a time, until 365 days are covered.
 * After that, a fresh brand is skipped. A stale brand refreshes the last 14 days.
 */
export function nextPullWindow(input: {
  today: string;
  backfillCursor: string | null;
  backfillComplete: boolean;
  lastSuccessAt: string | null;
  nowMs: number;
}): PullWindow | null {
  const target = backfillStart(input.today);
  if (!input.backfillComplete) {
    const until = input.backfillCursor ? addDays(input.backfillCursor, -1) : input.today;
    if (until < target) return null;
    const since = addDays(until, -(CHUNK_DAYS - 1));
    return {
      since: since < target ? target : since,
      until,
      purpose: 'backfill',
    };
  }
  if (input.lastSuccessAt) {
    const age = input.nowMs - Date.parse(input.lastSuccessAt);
    if (Number.isFinite(age) && age < REFRESH_STALE_MS) return null;
  }
  return {
    since: addDays(input.today, -(REFRESH_DAYS - 1)),
    until: input.today,
    purpose: 'refresh',
  };
}

export function backfillDone(since: string, today: string): boolean {
  return since <= backfillStart(today);
}
