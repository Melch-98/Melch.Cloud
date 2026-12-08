import { describe, expect, it } from 'vitest';
import { mergeDailyRows, nextReachKind, parseReachResponses } from '@/lib/meta-reach/parse';

function total(day: string, reach: string, spend = '10.00') {
  return { date_start: day, date_stop: day, reach, spend, account_currency: 'USD' };
}

describe('parsing account-level daily reach', () => {
  it('keeps the new-audience reach and leaves engaged and existing out', () => {
    const parsed = parseReachResponses({
      totalRows: [total('2026-02-01', '5000', '100.00')],
      segmentRows: [
        { date_start: '2026-02-01', date_stop: '2026-02-01', reach: '800', spend: '40', user_segment_key: 'new' },
        { date_start: '2026-02-01', date_stop: '2026-02-01', reach: '200', spend: '20', user_segment_key: 'engaged' },
        { date_start: '2026-02-01', date_stop: '2026-02-01', reach: '50', spend: '5', user_segment_key: 'existing' },
      ],
    });
    expect(parsed.reachKind).toBe('new_segment');
    expect(parsed.days).toHaveLength(1);
    expect(parsed.days[0].newReach).toBe(800);
    expect(parsed.days[0].totalReach).toBe(5000);
    expect(parsed.days[0].spend).toBe(100);
  });

  it('records zero new reach when Meta segmented the day and none of it was new', () => {
    const parsed = parseReachResponses({
      totalRows: [total('2026-02-02', '400')],
      segmentRows: [
        { date_start: '2026-02-02', date_stop: '2026-02-02', reach: '300', user_segment_key: 'engaged' },
        { date_start: '2026-02-02', date_stop: '2026-02-02', reach: '100', user_segment_key: 'existing' },
      ],
    });
    expect(parsed.reachKind).toBe('new_segment');
    expect(parsed.days[0].newReach).toBe(0);
  });

  it('does not add two prospecting rows or two account rows for the same day', () => {
    const parsed = parseReachResponses({
      totalRows: [total('2026-02-03', '1000', '10'), total('2026-02-03', '9000', '90')],
      segmentRows: [
        { date_start: '2026-02-03', date_stop: '2026-02-03', reach: '100', user_segment_key: 'new' },
        { date_start: '2026-02-03', date_stop: '2026-02-03', reach: '40', user_segment_key: 'prospecting' },
      ],
    });
    expect(parsed.days).toHaveLength(1);
    expect(parsed.days[0].totalReach).toBe(1000);
    expect(parsed.days[0].newReach).toBe(100);
  });

  it('drops a row that is not a single day', () => {
    const parsed = parseReachResponses({
      totalRows: [{ date_start: '2026-02-01', date_stop: '2026-02-07', reach: '9000', spend: '70' }],
      segmentRows: [],
    });
    expect(parsed.days).toHaveLength(0);
  });

  it('does not call new reach zero when an unrecognized key sits beside existing customers', () => {
    const parsed = parseReachResponses({
      totalRows: [total('2026-02-08', '400')],
      segmentRows: [
        { date_start: '2026-02-08', date_stop: '2026-02-08', reach: '100', user_segment_key: 'existing' },
        { date_start: '2026-02-08', date_stop: '2026-02-08', reach: '300', user_segment_key: 'lookalike' },
      ],
    });
    expect(parsed.reachKind).toBe('total');
    expect(parsed.days[0].newReach).toBeNull();
    expect(parsed.days[0].totalReach).toBe(400);
  });

  it('labels an unrecognized segment as total reach instead of new', () => {
    const parsed = parseReachResponses({
      totalRows: [total('2026-02-04', '1200')],
      segmentRows: [
        { date_start: '2026-02-04', date_stop: '2026-02-04', reach: '1200', user_segment_key: 'lookalike' },
      ],
    });
    expect(parsed.reachKind).toBe('total');
    expect(parsed.days[0].newReach).toBeNull();
    expect(parsed.days[0].totalReach).toBe(1200);
  });

  it('labels a failed breakdown as total reach and does not zero out a number already stored', () => {
    const parsed = parseReachResponses({
      totalRows: [total('2026-02-05', '700', '25.5')],
      segmentRows: null,
    });
    expect(parsed.reachKind).toBe('total');
    expect(parsed.days[0].newReach).toBeNull();
    const merged = mergeDailyRows([{ day: '2026-02-05', new_reach: 80 }], parsed, false);
    expect(merged[0].new_reach).toBe(80);
    expect(merged[0].spend).toBe(25.5);
    expect(merged[0].total_reach).toBe(700);
    expect(nextReachKind('new_segment', false, 'total')).toBe('new_segment');
  });

  it('clears the new-audience number when Meta answered and did not segment the account', () => {
    const parsed = parseReachResponses({
      totalRows: [total('2026-02-06', '10')],
      segmentRows: [],
    });
    expect(parsed.reachKind).toBe('total');
    const merged = mergeDailyRows([{ day: '2026-02-06', new_reach: 80 }], parsed, true);
    expect(merged[0].new_reach).toBeNull();
    expect(nextReachKind('new_segment', true, 'total')).toBe('total');
  });
});
