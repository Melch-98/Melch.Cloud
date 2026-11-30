export const TICKER_CACHE_TTL_SECONDS = 180;

export type TickerCachePayload = {
  rows: unknown[];
  as_of: string;
};

export function tickerUtcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function tickerCacheKey(input: {
  role: string;
  brandId: string | null;
  utcDay: string;
}): string {
  const scope = input.role !== 'admin' && input.brandId ? `brand:${input.brandId}` : 'all';
  return `ticker-stats:${input.role}:${scope}:${input.utcDay}`;
}

export interface TickerRedis {
  get(key: string): Promise<unknown>;
  set(key: string, value: TickerCachePayload, opts: { ex: number }): Promise<unknown>;
}

function isTickerCachePayload(value: unknown): value is TickerCachePayload {
  if (typeof value !== 'object' || value === null) return false;
  if (!('rows' in value) || !('as_of' in value)) return false;
  return Array.isArray(value.rows) && typeof value.as_of === 'string';
}

export async function readTickerCache(
  redis: TickerRedis | null,
  key: string
): Promise<TickerCachePayload | null> {
  if (!redis) return null;
  try {
    const value = await redis.get(key);
    return isTickerCachePayload(value) ? value : null;
  } catch {
    return null;
  }
}

export async function writeTickerCache(
  redis: TickerRedis | null,
  key: string,
  payload: TickerCachePayload
): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(key, payload, { ex: TICKER_CACHE_TTL_SECONDS });
  } catch {
    return;
  }
}
