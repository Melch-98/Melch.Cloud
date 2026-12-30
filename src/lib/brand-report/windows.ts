import { addDays } from '@/lib/meta-reach/dates';

/** First day the report is allowed to backfill. */
export const BACKFILL_START = '2026-01-01';
/** Ad-level daily insights are pulled a week at a time so a page stays small. */
export const CHUNK_DAYS = 7;
/** Recent days are requested again because Meta revises attribution. */
export const REFRESH_DAYS = 14;
export const REFRESH_STALE_MS = 20 * 60 * 60 * 1000;

export interface PullWindow {
  since: string;
  until: string;
  purpose: 'backfill' | 'refresh';
}

export function nextInsightsWindow(input: {
  today: string;
  backfillCursor: string | null;
  backfillComplete: boolean;
  lastSuccessAt: string | null;
  nowMs: number;
}): PullWindow | null {
  if (!input.backfillComplete) {
    const since = input.backfillCursor ? addDays(input.backfillCursor, 1) : BACKFILL_START;
    if (since > input.today) return null;
    const untilGuess = addDays(since, CHUNK_DAYS - 1);
    return {
      since,
      until: untilGuess > input.today ? input.today : untilGuess,
      purpose: 'backfill',
    };
  }
  if (input.lastSuccessAt) {
    const age = input.nowMs - Date.parse(input.lastSuccessAt);
    if (Number.isFinite(age) && age < REFRESH_STALE_MS) return null;
  }
  const since = addDays(input.today, -(REFRESH_DAYS - 1));
  return {
    since: since < BACKFILL_START ? BACKFILL_START : since,
    until: input.today,
    purpose: 'refresh',
  };
}

export function backfillDone(until: string, today: string): boolean {
  return until >= today;
}
