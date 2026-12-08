import { describe, expect, it } from 'vitest';
import { addDays } from '@/lib/meta-reach/dates';
import { BACKFILL_DAYS, CHUNK_DAYS, REFRESH_DAYS, REFRESH_STALE_MS, backfillDone, nextPullWindow } from '@/lib/meta-reach/windows';

const TODAY = '2026-12-07';
const NOW = Date.parse('2026-12-07T12:00:00.000Z');

describe('reach sync windows', () => {
  it('starts with the latest 90 days, then walks back toward 365', () => {
    const first = nextPullWindow({
      today: TODAY,
      backfillCursor: null,
      backfillComplete: false,
      lastSuccessAt: null,
      nowMs: NOW,
    });
    expect(first).toEqual({
      since: addDays(TODAY, -(CHUNK_DAYS - 1)),
      until: TODAY,
      purpose: 'backfill',
    });
    const second = nextPullWindow({
      today: TODAY,
      backfillCursor: first!.since,
      backfillComplete: false,
      lastSuccessAt: null,
      nowMs: NOW,
    });
    expect(second!.until).toBe(addDays(first!.since, -1));
    expect(second!.since < second!.until).toBe(true);
  });

  it('stops the backfill at 365 days and then refreshes only the recent overlap', () => {
    const start = addDays(TODAY, -(BACKFILL_DAYS - 1));
    expect(backfillDone(start, TODAY)).toBe(true);
    const fresh = nextPullWindow({
      today: TODAY,
      backfillCursor: start,
      backfillComplete: true,
      lastSuccessAt: new Date(NOW - 60 * 60 * 1000).toISOString(),
      nowMs: NOW,
    });
    expect(fresh).toBeNull();
    const stale = nextPullWindow({
      today: TODAY,
      backfillCursor: start,
      backfillComplete: true,
      lastSuccessAt: new Date(NOW - REFRESH_STALE_MS - 1000).toISOString(),
      nowMs: NOW,
    });
    expect(stale).toEqual({
      since: addDays(TODAY, -(REFRESH_DAYS - 1)),
      until: TODAY,
      purpose: 'refresh',
    });
  });
});
