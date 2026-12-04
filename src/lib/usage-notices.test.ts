import { describe, expect, it } from 'vitest';
import { milestoneForDue, recordUsageNotices, shouldInsertNotice } from '@/lib/usage-notices';

describe('usage notice milestones', () => {
  const today = '2026-12-04';

  it('notices 7 days before, 1 day before, and the day of, and nowhere else', () => {
    expect(milestoneForDue(today, '2026-12-11')).toBe('7d');
    expect(milestoneForDue(today, '2026-12-05')).toBe('1d');
    expect(milestoneForDue(today, '2026-12-04')).toBe('0d');
    expect(milestoneForDue(today, '2026-12-07')).toBeNull();
    expect(milestoneForDue(today, '2026-12-03')).toBeNull();
  });

  it('inserts one notice per batch per milestone and leaves a null end date alone', async () => {
    const inserted: Array<Record<string, unknown>> = [];
    const rows = [
      { id: 'due-7', brand_id: 'brand-1', usage_end_date: '2026-12-11', usage_perpetual: false },
      { id: 'open', brand_id: 'brand-1', usage_end_date: null, usage_perpetual: false },
      { id: 'forever', brand_id: 'brand-1', usage_end_date: '2026-12-11', usage_perpetual: true },
      { id: 'repeat', brand_id: 'brand-1', usage_end_date: '2026-12-04', usage_perpetual: false },
    ];
    const prior = [{ submission_id: 'repeat', milestone: '0d' }];

    const supabase = {
      from(table: string) {
        if (table === 'submissions') {
          return {
            select() {
              return {
                eq() {
                  return {
                    not: async () => ({
                      data: rows.filter((row) => row.usage_end_date),
                      error: null,
                    }),
                  };
                },
              };
            },
          };
        }
        return {
          select() {
            return {
              in: async () => ({ data: prior, error: null }),
            };
          },
          insert: async (row: Record<string, unknown>) => {
            const key = `${row.submission_id}:${row.milestone}`;
            if (inserted.some((item) => `${item.submission_id}:${item.milestone}` === key) || key === 'repeat:0d') {
              return { error: { code: '23505', message: 'duplicate' } };
            }
            inserted.push(row);
            return { error: null };
          },
        };
      },
    };

    expect(shouldInsertNotice(new Set(['repeat:0d']), 'repeat', '0d')).toBe(false);
    expect(shouldInsertNotice(new Set(['repeat:0d']), 'due-7', '7d')).toBe(true);

    const first = await recordUsageNotices(supabase, new Date('2026-12-04T12:00:00Z'));
    expect(first.recorded).toBe(1);
    expect(first.alreadySent).toBe(1);
    expect(inserted).toEqual([
      {
        submission_id: 'due-7',
        brand_id: 'brand-1',
        milestone: '7d',
        due_date: '2026-12-11',
      },
    ]);

    prior.push({ submission_id: 'due-7', milestone: '7d' });
    const second = await recordUsageNotices(supabase, new Date('2026-12-04T12:00:00Z'));
    expect(second.recorded).toBe(0);
    expect(second.alreadySent).toBe(2);
    expect(inserted).toHaveLength(1);
  });
});
