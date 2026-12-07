import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isLiveMetaBrand, reachInsightsUrl, syncMetaReach } from '@/lib/meta-reach/sync';

const TOKEN = 'meta-token-should-not-leak';
const NOW = new Date('2026-12-07T12:00:00.000Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

function fakeSupabase(opts: {
  brands: Array<Record<string, unknown>>;
  sync?: Array<Record<string, unknown>>;
  existing?: Array<Record<string, unknown>>;
  upserts: Array<{ table: string; rows: unknown }>;
}) {
  return {
    from(table: string) {
      const api: Record<string, unknown> = {};
      const self = () => api;
      api.select = self;
      api.is = self;
      api.not = self;
      api.order = self;
      api.eq = self;
      api.gte = self;
      api.lte = self;
      api.upsert = (rows: unknown) => {
        opts.upserts.push({ table, rows });
        return api;
      };
      api.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
        if (table === 'brands') return Promise.resolve({ data: opts.brands, error: null }).then(resolve, reject);
        if (table === 'meta_reach_sync' && !opts.upserts.some((row) => row.table === 'meta_reach_sync')) {
          return Promise.resolve({ data: opts.sync || [], error: null }).then(resolve, reject);
        }
        if (table === 'meta_reach_daily' && !opts.upserts.some((row) => row.table === table)) {
          return Promise.resolve({ data: opts.existing || [], error: null }).then(resolve, reject);
        }
        return Promise.resolve({ data: null, error: null }).then(resolve, reject);
      };
      return api;
    },
  };
}

function day(date: string, reach: string, spend: string) {
  return { date_start: date, date_stop: date, reach, spend, account_currency: 'USD' };
}

describe('reach insights url', () => {
  it('asks for one account-level day at a time and keeps the token out of the url', () => {
    const total = reachInsightsUrl('123', '2026-01-01', '2026-01-07', false);
    const segment = reachInsightsUrl('act_123', '2026-01-01', '2026-01-07', true);
    expect(total).toContain('/act_123/insights?');
    expect(total).toContain('level=account');
    expect(total).toContain('time_increment=1');
    expect(total).not.toContain('breakdowns=');
    expect(segment).toContain('breakdowns=user_segment_key');
    expect(total).not.toContain('access_token');
    expect(segment).not.toContain('access_token');
  });
});

describe('isLiveMetaBrand', () => {
  it('skips an archived brand and a brand with no Meta account', () => {
    expect(isLiveMetaBrand({ archived_at: null, meta_ad_account_id: 'act_1' })).toBe(true);
    expect(isLiveMetaBrand({ archived_at: '2026-01-01', meta_ad_account_id: 'act_1' })).toBe(false);
    expect(isLiveMetaBrand({ archived_at: null, meta_ad_account_id: '  ' })).toBe(false);
  });
});

describe('syncMetaReach', () => {
  it('stores new-audience reach separately from total spend and does not add segments', async () => {
    const urls: string[] = [];
    const upserts: Array<{ table: string; rows: unknown }> = [];
    const graph = async (url: string) => {
      urls.push(url);
      if (url.includes('access_token=')) throw new Error('token leaked into the url');
      if (url.includes('breakdowns=user_segment_key')) {
        return {
          data: [
            { ...day('2026-12-06', '100', '4'), user_segment_key: 'new' },
            { ...day('2026-12-06', '50', '2'), user_segment_key: 'existing' },
            { ...day('2026-12-07', '80', '4'), user_segment_key: 'new' },
          ],
        };
      }
      return { data: [day('2026-12-06', '1000', '20.00'), day('2026-12-07', '1100', '22.00')] };
    };
    const { results } = await syncMetaReach({
      supabase: fakeSupabase({
        brands: [
          { id: 'brand-1', name: 'Mintier', archived_at: null, meta_ad_account_id: 'act_1' },
          { id: 'brand-archived', name: 'Old', archived_at: '2026-01-01', meta_ad_account_id: 'act_9' },
        ],
        upserts,
      }) as unknown as Parameters<typeof syncMetaReach>[0]['supabase'],
      token: TOKEN,
      now: NOW,
      graph,
    });
    expect(results.map((result) => result.brandId)).toEqual(['brand-1']);
    expect(urls.some((url) => url.includes('level=account') && url.includes('time_increment=1') && !url.includes('breakdowns='))).toBe(true);
    expect(urls.some((url) => url.includes('breakdowns=user_segment_key'))).toBe(true);
    expect(urls.every((url) => !url.includes(TOKEN) && !url.includes('access_token='))).toBe(true);
    const daily = upserts.find((row) => row.table === 'meta_reach_daily');
    const rows = daily?.rows as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ day: '2026-12-06', total_reach: 1000, new_reach: 100, spend: 20 });
    expect(rows[1]).toMatchObject({ day: '2026-12-07', total_reach: 1100, new_reach: 80, spend: 22 });
    expect(JSON.stringify(results)).not.toContain(TOKEN);
  });

  it('stores total reach when the new-audience breakdown is rejected and scrubs the token', async () => {
    const upserts: Array<{ table: string; rows: unknown }> = [];
    const graph = async (url: string) => {
      if (url.includes('breakdowns=')) throw new Error(`(#100) breakdown unsupported ${TOKEN}`);
      return { data: [day('2026-12-07', '400', '15')] };
    };
    const { results } = await syncMetaReach({
      supabase: fakeSupabase({
        brands: [{ id: 'brand-1', name: 'Mintier', archived_at: null, meta_ad_account_id: 'act_1' }],
        upserts,
      }) as unknown as Parameters<typeof syncMetaReach>[0]['supabase'],
      token: TOKEN,
      now: NOW,
      graph,
    });
    expect(results[0].ok).toBe(true);
    expect(results[0].reachKind).toBeNull();
    expect(results[0].error || '').not.toContain(TOKEN);
    expect(results[0].error || '').toContain('breakdown');
    const rows = upserts.find((row) => row.table === 'meta_reach_daily')?.rows as Array<Record<string, unknown>>;
    expect(rows[0].new_reach).toBeNull();
    expect(rows[0].total_reach).toBe(400);
  });
});
