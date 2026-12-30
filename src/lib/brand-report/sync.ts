import { scrubSecret } from '@/lib/meta-graph';
import { brandBudgetOpen, metaGraphGet, tokenDead } from '@/lib/live-creatives/graph';
import { insightsUrl, parseAdInsightDay } from '@/lib/brand-report/insights-parse';
import { backfillDone, nextInsightsWindow, type PullWindow } from '@/lib/brand-report/windows';

export type InsightsGraph = (url: string, token: string) => Promise<{
  data?: unknown[];
  paging?: { next?: string };
}>;

interface DbResult {
  data: unknown;
  error: { message?: string } | null;
}

interface InsightsQuery extends PromiseLike<DbResult> {
  select(columns: string): InsightsQuery;
  is(column: string, value: null): InsightsQuery;
  not(column: string, operator: string, value: null): InsightsQuery;
  order(column: string): InsightsQuery;
  eq(column: string, value: string): InsightsQuery;
  upsert(rows: unknown, options?: { onConflict?: string }): PromiseLike<DbResult>;
}

interface InsightsDb {
  from(table: string): InsightsQuery;
}

export interface InsightsBrandResult {
  brandId: string;
  brandName: string;
  ok: boolean;
  skipped?: boolean;
  purpose?: 'backfill' | 'refresh';
  since?: string;
  until?: string;
  rows?: number;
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
  backfill_cursor?: string | null;
  backfill_complete?: boolean | null;
  last_success_at?: string | null;
}

function isLiveMetaBrand(brand: BrandRow): boolean {
  return !brand.archived_at && Boolean((brand.meta_ad_account_id || '').trim());
}

function isThrottle(message: string): boolean {
  return /request limit|too many calls|rate limit|\(#4\)|\(#17\)|\(#32\)|\(#613\)/i.test(message);
}

async function paged(
  firstUrl: string,
  token: string,
  graph: InsightsGraph,
  deadline: number,
): Promise<{ rows: Array<Record<string, unknown>>; truncated: boolean }> {
  const rows: Array<Record<string, unknown>> = [];
  let next: string | null = firstUrl;
  let pages = 0;
  let truncated = false;
  while (next && pages < 40) {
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
    if (next) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (next) truncated = true;
  return { rows, truncated };
}

function rank(sync: SyncRow | undefined): number {
  if (!sync?.backfill_complete) return 0;
  return 1;
}

export async function syncAdInsights(input: {
  supabase: InsightsDb;
  token: string;
  now?: Date;
  budgetMs?: number;
  brandId?: string | null;
  graph?: InsightsGraph;
}): Promise<{ results: InsightsBrandResult[]; deferred: string[] }> {
  const now = input.now ?? new Date();
  const today = now.toISOString().slice(0, 10);
  const started = now.getTime();
  const budgetMs = input.budgetMs ?? 240_000;
  const graph = input.graph ?? ((url: string, token: string) => metaGraphGet(url, token));
  const results: InsightsBrandResult[] = [];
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

  const { data: syncData, error: syncError } = await input.supabase.from('meta_ad_insights_sync').select('*');
  if (syncError) throw new Error(scrubSecret(syncError.message || 'Could not read insights sync', input.token));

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
    const window = nextInsightsWindow({
      today,
      backfillCursor: sync?.backfill_cursor || null,
      backfillComplete: Boolean(sync?.backfill_complete),
      lastSuccessAt: sync?.last_success_at || null,
      nowMs: now.getTime(),
    });
    if (!window) {
      results.push({ brandId: brand.id, brandName: brand.name || brand.id, ok: true, skipped: true });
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
        deadline: started + budgetMs,
      });
      results.push(outcome);
    } catch (err) {
      const message = scrubSecret(err instanceof Error ? err.message : 'Insights sync failed', input.token);
      results.push({ brandId: brand.id, brandName: brand.name || brand.id, ok: false, error: message, ...window });
      await recordError(input.supabase, brand, message, now);
      if (tokenDead(message)) stopForToken = true;
      else if (isThrottle(message)) stopForThrottle = true;
    }
  }

  return { results, deferred };
}

async function syncBrand(input: {
  supabase: InsightsDb;
  brand: BrandRow;
  token: string;
  graph: InsightsGraph;
  now: Date;
  today: string;
  window: PullWindow;
  deadline: number;
}): Promise<InsightsBrandResult> {
  const account = (input.brand.meta_ad_account_id || '').trim();
  const pulled = await paged(insightsUrl(account, input.window.since, input.window.until), input.token, input.graph, input.deadline);
  if (pulled.truncated) {
    return {
      brandId: input.brand.id,
      brandName: input.brand.name || input.brand.id,
      ok: false,
      error: 'Stopped before the daily ad insights page finished',
      ...input.window,
    };
  }

  const upserts = [];
  for (const raw of pulled.rows) {
    const parsed = parseAdInsightDay(raw);
    if (!parsed) continue;
    upserts.push({
      brand_id: input.brand.id,
      ad_id: parsed.adId,
      day: parsed.day,
      ad_name: parsed.adName,
      spend: parsed.spend,
      impressions: parsed.impressions,
      outbound_clicks: parsed.outboundClicks,
      purchases: parsed.purchases,
      purchase_value: parsed.purchaseValue,
      cpm: parsed.cpm,
      currency: parsed.currency,
      synced_at: input.now.toISOString(),
    });
  }

  for (let i = 0; i < upserts.length; i += 500) {
    const chunk = upserts.slice(i, i + 500);
    const { error } = await input.supabase.from('meta_ad_insights_daily').upsert(chunk, {
      onConflict: 'brand_id,ad_id,day',
    });
    if (error) throw new Error(error.message || 'Could not store daily ad insights');
  }

  const complete = input.window.purpose === 'refresh' || backfillDone(input.window.until, input.today);
  const syncRow: Record<string, unknown> = {
    brand_id: input.brand.id,
    account_id: account,
    last_success_at: input.now.toISOString(),
    last_error: null,
    last_error_at: null,
    updated_at: input.now.toISOString(),
  };
  if (input.window.purpose === 'backfill') {
    syncRow.backfill_cursor = input.window.until;
    syncRow.backfill_complete = complete;
  } else {
    syncRow.backfill_complete = true;
  }
  const { error: syncWriteError } = await input.supabase.from('meta_ad_insights_sync').upsert(syncRow, { onConflict: 'brand_id' });
  if (syncWriteError) throw new Error(syncWriteError.message || 'Could not store insights sync state');

  return {
    brandId: input.brand.id,
    brandName: input.brand.name || input.brand.id,
    ok: true,
    rows: upserts.length,
    ...input.window,
  };
}

async function recordError(supabase: InsightsDb, brand: BrandRow, message: string, now: Date): Promise<void> {
  await supabase.from('meta_ad_insights_sync').upsert({
    brand_id: brand.id,
    account_id: (brand.meta_ad_account_id || '').trim() || null,
    last_error: message.slice(0, 400),
    last_error_at: now.toISOString(),
    updated_at: now.toISOString(),
  }, { onConflict: 'brand_id' });
}
