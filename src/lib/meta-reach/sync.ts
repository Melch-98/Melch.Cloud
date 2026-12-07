import { META_API_BASE } from '@/lib/meta-api';
import { scrubSecret } from '@/lib/meta-graph';
import { brandBudgetOpen, metaGraphGet, tokenDead } from '@/lib/live-creatives/graph';
import {
  mergeDailyRows,
  nextReachKind,
  parseReachResponses,
  type DailyUpsert,
} from '@/lib/meta-reach/parse';
import type { ReachKind } from '@/lib/meta-reach/series';
import { backfillDone, nextPullWindow, type PullWindow } from '@/lib/meta-reach/windows';

export type ReachGraph = (url: string, token: string) => Promise<{
  data?: unknown[];
  paging?: { next?: string };
}>;

interface DbResult {
  data: unknown;
  error: { message?: string } | null;
}

interface ReachQuery extends PromiseLike<DbResult> {
  select(columns: string): ReachQuery;
  is(column: string, value: null): ReachQuery;
  not(column: string, operator: string, value: null): ReachQuery;
  order(column: string): ReachQuery;
  eq(column: string, value: string): ReachQuery;
  gte(column: string, value: string): ReachQuery;
  lte(column: string, value: string): ReachQuery;
  upsert(rows: unknown, options?: { onConflict?: string }): PromiseLike<DbResult>;
}

interface ReachDb {
  from(table: string): ReachQuery;
}

export interface ReachBrandResult {
  brandId: string;
  brandName: string;
  ok: boolean;
  skipped?: boolean;
  purpose?: 'backfill' | 'refresh';
  since?: string;
  until?: string;
  days?: number;
  reachKind?: ReachKind | null;
  error?: string;
}

interface BrandRow {
  id: string;
  name?: string | null;
  archived_at?: string | null;
  meta_ad_account_id?: string | null;
}

interface SyncRow {
  brand_id: string;
  reach_kind?: ReachKind | null;
  backfill_cursor?: string | null;
  backfill_complete?: boolean | null;
  last_success_at?: string | null;
}

/**
 * Account insights for one day at a time.
 * level=account so reach is the account's daily unique, not a sum of ads.
 * The segment call is separate so total spend stays the whole account.
 */
export function reachInsightsUrl(accountId: string, since: string, until: string, segment: boolean): string {
  const trimmed = accountId.trim();
  const id = trimmed.startsWith('act_') ? trimmed : `act_${trimmed}`;
  const timeRange = encodeURIComponent(JSON.stringify({ since, until }));
  const fields = 'spend,reach,date_start,date_stop,account_currency';
  const breakdown = segment ? '&breakdowns=user_segment_key' : '';
  return `${META_API_BASE}/${id}/insights?fields=${fields}&level=account&time_increment=1&time_range=${timeRange}&limit=500${breakdown}`;
}

export function isLiveMetaBrand(brand: { archived_at?: string | null; meta_ad_account_id?: string | null }): boolean {
  return !brand.archived_at && Boolean((brand.meta_ad_account_id || '').trim());
}

function isThrottle(message: string): boolean {
  return /request limit|too many calls|rate limit|\(#4\)|\(#17\)|\(#32\)|\(#613\)/i.test(message);
}

async function paged(
  firstUrl: string,
  token: string,
  graph: ReachGraph,
  deadline: number,
): Promise<{ rows: Array<Record<string, unknown>>; truncated: boolean }> {
  const rows: Array<Record<string, unknown>> = [];
  let next: string | null = firstUrl;
  let pages = 0;
  let truncated = false;
  while (next && pages < 10) {
    if (Date.now() > deadline) {
      truncated = true;
      break;
    }
    pages += 1;
    const body = await graph(next, token);
    if (Array.isArray(body?.data)) {
      for (const row of body.data) {
        if (row && typeof row === 'object') rows.push(row as Record<string, unknown>);
      }
    }
    const paging = body?.paging?.next;
    next = typeof paging === 'string' ? paging : null;
  }
  if (next) truncated = true;
  return { rows, truncated };
}

function rank(sync: SyncRow | undefined): number {
  if (!sync?.backfill_complete) return 0;
  return 1;
}

export async function syncMetaReach(input: {
  supabase: ReachDb;
  token: string;
  now?: Date;
  budgetMs?: number;
  brandId?: string | null;
  graph?: ReachGraph;
}): Promise<{ results: ReachBrandResult[]; deferred: string[] }> {
  const now = input.now ?? new Date();
  const today = now.toISOString().slice(0, 10);
  const started = now.getTime();
  const budgetMs = input.budgetMs ?? 240_000;
  const graph = input.graph ?? ((url: string, token: string) => metaGraphGet(url, token));
  const results: ReachBrandResult[] = [];
  const deferred: string[] = [];

  let brandQuery = input.supabase
    .from('brands')
    .select('id, name, archived_at, meta_ad_account_id')
    .is('archived_at', null)
    .not('meta_ad_account_id', 'is', null)
    .order('name');
  if (input.brandId) brandQuery = brandQuery.eq('id', input.brandId);
  const { data: brandData, error: brandError } = await brandQuery;
  if (brandError) throw new Error(scrubSecret(brandError.message || 'Could not list brands', input.token));

  const { data: syncData, error: syncError } = await input.supabase.from('meta_reach_sync').select('*');
  if (syncError) throw new Error(scrubSecret(syncError.message || 'Could not read reach sync', input.token));

  const syncByBrand = new Map<string, SyncRow>();
  for (const row of (syncData || []) as SyncRow[]) syncByBrand.set(row.brand_id, row);

  const brands = ((brandData || []) as BrandRow[])
    .filter(isLiveMetaBrand)
    .sort((a, b) => rank(syncByBrand.get(a.id)) - rank(syncByBrand.get(b.id)) || (a.name || '').localeCompare(b.name || ''));

  let stopForToken = false;
  let stopForThrottle = false;
  for (const brand of brands) {
    if (stopForToken || stopForThrottle || !brandBudgetOpen(started, Date.now(), budgetMs)) {
      deferred.push(brand.id);
      continue;
    }
    const sync = syncByBrand.get(brand.id);
    const window = nextPullWindow({
      today,
      backfillCursor: sync?.backfill_cursor || null,
      backfillComplete: Boolean(sync?.backfill_complete),
      lastSuccessAt: sync?.last_success_at || null,
      nowMs: now.getTime(),
    });
    if (!window) {
      results.push({ brandId: brand.id, brandName: brand.name || brand.id, ok: true, skipped: true, reachKind: sync?.reach_kind ?? null });
      continue;
    }
    try {
      const outcome = await syncBrand({
        supabase: input.supabase,
        brand,
        token: input.token,
        graph,
        now,
        today,
        window,
        previousKind: sync?.reach_kind ?? null,
        previousCursor: sync?.backfill_cursor || null,
        deadline: started + budgetMs,
      });
      results.push(outcome);
    } catch (err) {
      const message = scrubSecret(err instanceof Error ? err.message : 'Reach sync failed', input.token);
      results.push({ brandId: brand.id, brandName: brand.name || brand.id, ok: false, error: message, ...window });
      await recordError(input.supabase, brand, message, now);
      if (tokenDead(message)) stopForToken = true;
      else if (isThrottle(message)) stopForThrottle = true;
    }
  }

  return { results, deferred };
}

async function syncBrand(input: {
  supabase: ReachDb;
  brand: BrandRow;
  token: string;
  graph: ReachGraph;
  now: Date;
  today: string;
  window: PullWindow;
  previousKind: ReachKind | null;
  previousCursor: string | null;
  deadline: number;
}): Promise<ReachBrandResult> {
  const account = (input.brand.meta_ad_account_id || '').trim();
  const totalUrl = reachInsightsUrl(account, input.window.since, input.window.until, false);
  const total = await paged(totalUrl, input.token, input.graph, input.deadline);
  if (total.truncated) {
    return {
      brandId: input.brand.id,
      brandName: input.brand.name || input.brand.id,
      ok: false,
      error: 'Stopped before the daily reach page finished',
      ...input.window,
    };
  }

  let segmentRows: Array<Record<string, unknown>> | null = null;
  let segmentOk = false;
  let segmentError: string | null = null;
  try {
    const segment = await paged(
      reachInsightsUrl(account, input.window.since, input.window.until, true),
      input.token,
      input.graph,
      input.deadline,
    );
    if (segment.truncated) {
      return {
        brandId: input.brand.id,
        brandName: input.brand.name || input.brand.id,
        ok: false,
        error: 'Stopped before the new-audience page finished',
        ...input.window,
      };
    }
    segmentRows = segment.rows;
    segmentOk = true;
  } catch (err) {
    const message = scrubSecret(err instanceof Error ? err.message : 'Segment request failed', input.token);
    if (tokenDead(message) || isThrottle(message)) throw new Error(message);
    segmentError = message;
  }

  const parsed = parseReachResponses({ totalRows: total.rows, segmentRows });
  const { data: existing, error: existingError } = await input.supabase
    .from('meta_reach_daily')
    .select('day, new_reach')
    .eq('brand_id', input.brand.id)
    .gte('day', input.window.since)
    .lte('day', input.window.until);
  if (existingError) throw new Error(scrubSecret(existingError.message || 'Could not read stored reach', input.token));

  const prior = (Array.isArray(existing) ? existing : []) as Array<{ day: string; new_reach: number | null }>;
  const merged = mergeDailyRows(prior, parsed, segmentOk);
  if (merged.length) {
    const writtenAt = input.now.toISOString();
    const payload = merged.map((row: DailyUpsert) => ({
      brand_id: input.brand.id,
      day: row.day,
      spend: row.spend,
      total_reach: row.total_reach,
      new_reach: row.new_reach,
      currency: row.currency,
      synced_at: writtenAt,
    }));
    const { error: upsertError } = await input.supabase
      .from('meta_reach_daily')
      .upsert(payload, { onConflict: 'brand_id,day' });
    if (upsertError) throw new Error(scrubSecret(upsertError.message || 'Could not store daily reach', input.token));
  }

  const reachKind = nextReachKind(input.previousKind, segmentOk, parsed.reachKind);
  const complete = input.window.purpose === 'refresh' || backfillDone(input.window.since, input.today);
  const { error: syncWriteError } = await input.supabase.from('meta_reach_sync').upsert({
    brand_id: input.brand.id,
    account_id: account,
    reach_kind: reachKind,
    backfill_cursor: input.window.purpose === 'backfill' ? input.window.since : (input.previousCursor || input.window.since),
    backfill_complete: complete,
    last_success_at: input.now.toISOString(),
    last_error: segmentError,
    last_error_at: segmentError ? input.now.toISOString() : null,
    updated_at: input.now.toISOString(),
  }, { onConflict: 'brand_id' });
  if (syncWriteError) throw new Error(scrubSecret(syncWriteError.message || 'Could not store reach sync', input.token));

  return {
    brandId: input.brand.id,
    brandName: input.brand.name || input.brand.id,
    ok: true,
    purpose: input.window.purpose,
    since: input.window.since,
    until: input.window.until,
    days: merged.length,
    reachKind,
    error: segmentError || undefined,
  };
}

async function recordError(supabase: ReachDb, brand: BrandRow, message: string, now: Date) {
  await supabase.from('meta_reach_sync').upsert({
    brand_id: brand.id,
    account_id: (brand.meta_ad_account_id || '').trim(),
    last_error: message,
    last_error_at: now.toISOString(),
    updated_at: now.toISOString(),
  }, { onConflict: 'brand_id' });
}
