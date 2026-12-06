import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getCampaignMetrics, gaqlQuery, resolvePipeboardToken } from '@/lib/pipeboard-google';
import { fetchAccountCurrency } from '@/lib/meta-api';
import { metaGraphFetch, scrubSecret } from '@/lib/meta-graph';
import { getRedis } from '@/lib/redis';
import { readTickerCache, tickerCacheKey, tickerUtcDay, writeTickerCache } from '@/lib/ticker-stats-cache';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// Returns today's spend + ROAS per brand for Meta and Google.
// Used by the founder dashboard ticker.

interface TickerRow {
  brand_id: string;
  brand_name: string;
  channel: 'meta' | 'google';
  spend: number;
  revenue: number;
  roas: number;
}

interface BrandRow {
  id: string;
  name: string;
  meta_ad_account_id: string | null;
  google_ads_customer_id: string | null;
}

// ─── FX (USD pivot) ─────────────────────────────────────────────
// Meta and Google return spend/revenue in each brand's native currency
// (CAD for Tallow Twins + Mintier, USD for everyone else). The dashboard
// renders one combined table, so normalize everything to USD before it
// leaves the route. rates[cur] = units of `cur` per 1 USD.
//   value_usd = value_native × rates['USD'] / rates[native] = value_native / rates[native]
const FX_CACHE: { rates: Record<string, number>; ts: number } = { rates: {}, ts: 0 };
async function getFxRates(): Promise<Record<string, number>> {
  if (Date.now() - FX_CACHE.ts < 3600000 && Object.keys(FX_CACHE.rates).length > 0) return FX_CACHE.rates;
  try {
    const res: Response = await fetch('https://open.er-api.com/v6/latest/USD');
    if (res.ok) {
      const d = (await res.json()) as { rates?: Record<string, number> };
      if (d?.rates) { FX_CACHE.rates = d.rates; FX_CACHE.ts = Date.now(); return FX_CACHE.rates; }
    }
  } catch { /* fall through to static per-USD rates */ }
  FX_CACHE.rates = { USD: 1, CAD: 1.38, GBP: 0.73, EUR: 0.86, AUD: 1.55, NZD: 1.7 };
  FX_CACHE.ts = Date.now();
  return FX_CACHE.rates;
}

function toUsd(v: number, native: string, rates: Record<string, number>): number {
  if (!native || native === 'USD') return v;
  const rNative = rates[native];
  if (!rNative) return v;
  return v / rNative;
}

export async function GET(request: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  // Auth
  const authHeader = request.headers.get('authorization');
  if (!authHeader) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const token = authHeader.replace('Bearer ', '');
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from('users_profile')
    .select('role, brand_id')
    .eq('id', user.id)
    .single();

  if (!profile || !['admin', 'founder', 'strategist'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const key = tickerCacheKey({
    role: profile.role,
    brandId: profile.brand_id,
    utcDay: tickerUtcDay(new Date()),
  });
  const cached = await readTickerCache(getRedis(), key);
  if (cached) return NextResponse.json(cached);

  // Fetch brands (founders see only their brand)
  // Active brands only — archived_at IS NULL (never hardcode brand slugs like MTE).
  let brandsQuery = supabase
    .from('brands')
    .select('id, name, meta_ad_account_id, google_ads_customer_id, archived_at')
    .is('archived_at', null)
    .order('name');

  if (profile.role !== 'admin' && profile.brand_id) {
    brandsQuery = brandsQuery.eq('id', profile.brand_id);
  }

  const { data: brandsRaw, error: brandsError } = await brandsQuery;
  if (brandsError) {
    return NextResponse.json({ error: brandsError.message }, { status: 500 });
  }
  // Defensive: drop anything with archived_at set even if the IS NULL filter is bypassed.
  const brands = (brandsRaw || []).filter((b: { archived_at?: string | null }) => !b.archived_at);

  // Meta token
  let metaToken = process.env.META_ACCESS_TOKEN || '';
  if (!metaToken) {
    const { data: settings } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'meta_access_token')
      .single();
    if (settings?.value) metaToken = settings.value;
  }

  const pipeboardToken = await resolvePipeboardToken(process.env.PIPEBOARD_API_TOKEN, async (key) => {
    const { data: settings } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', key)
      .single();
    return settings?.value || null;
  });
  const fxRates = await getFxRates();

  const fetchMeta = async (brand: BrandRow): Promise<TickerRow | null> => {
    if (!brand.meta_ad_account_id || !metaToken) return null;
    const acctId = brand.meta_ad_account_id.startsWith('act_')
      ? brand.meta_ad_account_id
      : `act_${brand.meta_ad_account_id}`;
    try {
      const currency = await fetchAccountCurrency(metaToken, acctId);
      const url = `https://graph.facebook.com/v21.0/${acctId}/insights?fields=spend,action_values&date_preset=today`;
      const res = await metaGraphFetch(url, metaToken);
      if (!res.ok) {
        const failed = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
        const message = failed.error?.message || `Meta HTTP ${res.status}`;
        const code = typeof failed.error?.code === 'number' ? ` (code ${failed.error.code})` : '';
        console.error(`[ticker-stats] Meta insights failed for ${brand.name}: ${scrubSecret(message, metaToken)}${code}`);
        return null;
      }
      const j = (await res.json()) as { data?: Array<{ spend?: string; action_values?: Array<{ action_type: string; value: string }> }> };
      const row = j.data?.[0];
      if (!row) return { brand_id: brand.id, brand_name: brand.name, channel: 'meta', spend: 0, revenue: 0, roas: 0 };
      const spend = toUsd(parseFloat(row.spend || '0'), currency, fxRates);
      const purchase = row.action_values?.find((a) => a.action_type === 'purchase' || a.action_type === 'omni_purchase');
      const revenue = toUsd(purchase ? parseFloat(purchase.value) : 0, currency, fxRates);
      return {
        brand_id: brand.id,
        brand_name: brand.name,
        channel: 'meta',
        spend,
        revenue,
        roas: spend > 0 ? revenue / spend : 0,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Meta request failed';
      console.error(`[ticker-stats] Meta insights failed for ${brand.name}: ${scrubSecret(message, metaToken)}`);
      return null;
    }
  };

  // Google spend via Pipeboard (direct Google Ads API by customer id).
  const fetchGoogle = async (brand: BrandRow): Promise<TickerRow | null> => {
    if (!brand.google_ads_customer_id || !pipeboardToken) return null;
    try {
      let currency = 'USD';
      try {
        const curRows = await gaqlQuery(pipeboardToken, brand.google_ads_customer_id, 'SELECT customer.currency_code, customer.id FROM customer LIMIT 1');
        if (curRows?.[0]?.customer?.currencyCode) currency = curRows[0].customer.currencyCode;
      } catch { /* default USD */ }
      const m = await getCampaignMetrics(pipeboardToken, brand.google_ads_customer_id, 'TODAY');
      const campaigns = m?.campaigns || [];
      let spend = 0;
      let revenue = 0;
      for (const c of campaigns) {
        spend += Number(c.cost || 0);
        revenue += Number(c.conversions_value || 0);
      }
      if (spend === 0) return null;
      spend = toUsd(spend, currency, fxRates);
      revenue = toUsd(revenue, currency, fxRates);
      return {
        brand_id: brand.id,
        brand_name: brand.name,
        channel: 'google',
        spend,
        revenue,
        roas: spend > 0 ? revenue / spend : 0,
      };
    } catch {
      return null;
    }
  };

  const directTasks: Promise<TickerRow | null>[] = [];
  for (const b of brands || []) {
    directTasks.push(fetchMeta(b));
    directTasks.push(fetchGoogle(b));
  }
  const directResults = await Promise.all(directTasks);
  const results = directResults.filter((r): r is TickerRow => r !== null);

  const body = {
    rows: results,
    as_of: new Date().toISOString(),
  };
  await writeTickerCache(getRedis(), key, body);
  return NextResponse.json(body);
}
