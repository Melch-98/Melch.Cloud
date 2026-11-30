import { describe, expect, it } from 'vitest';
import {
  TICKER_CACHE_TTL_SECONDS,
  readTickerCache,
  tickerCacheKey,
  tickerUtcDay,
  writeTickerCache,
  type TickerCachePayload,
  type TickerRedis,
} from '@/lib/ticker-stats-cache';

const day = '2026-11-30';

describe('ticker cache key', () => {
  it('uses the UTC date', () => {
    expect(tickerUtcDay(new Date('2026-11-30T23:59:59.000Z'))).toBe(day);
    expect(tickerUtcDay(new Date('2026-12-01T00:00:00.000Z'))).toBe('2026-12-01');
  });

  it('scopes an admin to all, including when a brand id is set', () => {
    expect(tickerCacheKey({ role: 'admin', brandId: 'brand-a', utcDay: day })).toBe(
      'ticker-stats:admin:all:2026-11-30'
    );
  });

  it('scopes a founder to their brand', () => {
    const founderA = tickerCacheKey({ role: 'founder', brandId: 'brand-a', utcDay: day });
    const founderB = tickerCacheKey({ role: 'founder', brandId: 'brand-b', utcDay: day });
    expect(founderA).toBe('ticker-stats:founder:brand:brand-a:2026-11-30');
    expect(founderB).toBe('ticker-stats:founder:brand:brand-b:2026-11-30');
  });

  it('keeps a strategist key apart from a founder key for the same brand', () => {
    expect(tickerCacheKey({ role: 'strategist', brandId: 'brand-a', utcDay: day })).toBe(
      'ticker-stats:strategist:brand:brand-a:2026-11-30'
    );
  });

  it('scopes a founder with no brand to all, apart from the admin key', () => {
    const admin = tickerCacheKey({ role: 'admin', brandId: 'brand-a', utcDay: day });
    const founder = tickerCacheKey({ role: 'founder', brandId: null, utcDay: day });
    expect(founder).toBe('ticker-stats:founder:all:2026-11-30');
    expect(founder).not.toBe(admin);
    expect(tickerCacheKey({ role: 'founder', brandId: '', utcDay: day })).toBe(founder);
  });

  it('changes the key when the UTC date changes', () => {
    const nov30 = tickerCacheKey({ role: 'founder', brandId: 'brand-a', utcDay: day });
    const dec1 = tickerCacheKey({
      role: 'founder',
      brandId: 'brand-a',
      utcDay: tickerUtcDay(new Date('2026-12-01T00:00:00.000Z')),
    });
    expect(dec1).toBe('ticker-stats:founder:brand:brand-a:2026-12-01');
    expect(dec1).not.toBe(nov30);
  });
});

describe('ticker cache read and write', () => {
  const payload: TickerCachePayload = {
    rows: [{ brand_id: 'brand-a', spend: 1 }],
    as_of: '2026-11-30T12:00:00.000Z',
  };

  it('returns null when redis is missing or get throws', async () => {
    expect(await readTickerCache(null, 'k')).toBeNull();
    const down: TickerRedis = {
      get: async () => {
        throw new Error('down');
      },
      set: async () => 'OK',
    };
    expect(await readTickerCache(down, 'k')).toBeNull();
  });

  it('returns null unless the value has rows and as_of', async () => {
    const rejected: unknown[] = [
      null,
      'payload',
      1,
      [],
      { rows: 'nope', as_of: '2026-11-30T00:00:00.000Z' },
      { rows: [], as_of: 1 },
      { as_of: '2026-11-30T00:00:00.000Z' },
      { rows: [] },
    ];
    for (const value of rejected) {
      const redis: TickerRedis = {
        get: async () => value,
        set: async () => 'OK',
      };
      expect(await readTickerCache(redis, 'k')).toBeNull();
    }
  });

  it('returns a valid payload', async () => {
    const redis: TickerRedis = {
      get: async () => payload,
      set: async () => 'OK',
    };
    expect(await readTickerCache(redis, 'k')).toBe(payload);
  });

  it('does nothing when redis is missing', async () => {
    await expect(writeTickerCache(null, 'k', payload)).resolves.toBeUndefined();
  });

  it('swallows a set error', async () => {
    const redis: TickerRedis = {
      get: async () => null,
      set: async () => {
        throw new Error('down');
      },
    };
    await expect(writeTickerCache(redis, 'k', payload)).resolves.toBeUndefined();
  });

  it('writes the payload with a 180 second expiry', async () => {
    let written: TickerCachePayload | null = null;
    const redis: TickerRedis = {
      get: async () => null,
      set: async (key, value, opts) => {
        written = value;
        expect(key).toBe('ticker-stats:founder:brand:brand-a:2026-11-30');
        expect(opts).toEqual({ ex: 180 });
        return 'OK';
      },
    };
    await writeTickerCache(redis, 'ticker-stats:founder:brand:brand-a:2026-11-30', payload);
    expect(TICKER_CACHE_TTL_SECONDS).toBe(180);
    expect(written).toBe(payload);
  });
});
