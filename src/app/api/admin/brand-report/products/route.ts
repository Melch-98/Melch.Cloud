import { NextRequest, NextResponse } from 'next/server';
import { requireAdminActor } from '@/lib/admin-actor';
import { createServiceClient } from '@/lib/supabase-server';
import { rollupAds } from '@/lib/brand-report/classify';
import { parseReportRange } from '@/lib/brand-report/range';
import type { CreativeMeta, InsightDay, SubmissionMeta } from '@/lib/brand-report/types';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

const PAGE = 1000;

async function pageAll<T>(
  run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message?: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 200_000; from += PAGE) {
    const { data, error } = await run(from, from + PAGE - 1);
    if (error) throw new Error(error.message || 'Could not read report data');
    const chunk = data || [];
    rows.push(...chunk);
    if (chunk.length < PAGE) break;
  }
  return rows;
}

export async function GET(request: NextRequest) {
  const gate = await requireAdminActor({
    authorization: request.headers.get('authorization'),
    cookies: request.cookies.getAll(),
  });
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const brandId = request.nextUrl.searchParams.get('brandId') || '';
  const brandSlug = request.nextUrl.searchParams.get('brand') || '';
  if (!brandId && !brandSlug) return NextResponse.json({ error: 'brandId or brand required' }, { status: 400 });

  const supabase = createServiceClient();
  if (!supabase) return NextResponse.json({ error: 'Server config error' }, { status: 500 });

  const brandQuery = supabase.from('brands').select('id, name, slug, archived_at');
  const { data: brand } = brandId
    ? await brandQuery.eq('id', brandId).maybeSingle()
    : await brandQuery.eq('slug', brandSlug).maybeSingle();
  if (!brand || brand.archived_at) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });

  const range = parseReportRange({
    from: request.nextUrl.searchParams.get('from') || undefined,
    to: request.nextUrl.searchParams.get('to') || undefined,
  });
  if ('error' in range) return NextResponse.json({ error: range.error }, { status: 400 });

  const daysRaw = await pageAll<Record<string, unknown>>((from, to) =>
    supabase
      .from('meta_ad_insights_daily')
      .select('ad_id, day, ad_name, spend, impressions, outbound_clicks, purchases, purchase_value, cpm, currency')
      .eq('brand_id', brand.id)
      .gte('day', range.from)
      .lte('day', range.to)
      .order('day')
      .range(from, to),
  );
  const creativesRaw = await pageAll<Record<string, unknown>>((from, to) =>
    supabase
      .from('live_creatives')
      .select('ad_id, ad_name, format, product_key, product_label, product_kind, manual_product_key, manual_product_label, manual_product_kind, card_products, thumbnail_url, is_partnership_ad, creator_handle')
      .eq('brand_id', brand.id)
      .range(from, to),
  );
  const submissionsRaw = await pageAll<Record<string, unknown>>((from, to) =>
    supabase
      .from('submissions')
      .select('creator_name, creator_social_handle, product_name, is_whitelist, meta_ad_ids')
      .eq('brand_id', brand.id)
      .range(from, to),
  );
  const catalogRaw = await pageAll<Record<string, unknown>>((from, to) =>
    supabase.from('shopify_products').select('title, handle').eq('brand_id', brand.id).range(from, to),
  );

  const days: InsightDay[] = daysRaw.map((row) => ({
    adId: String(row.ad_id || ''),
    day: String(row.day || ''),
    adName: String(row.ad_name || ''),
    spend: Number(row.spend || 0),
    impressions: Number(row.impressions || 0),
    outboundClicks: Number(row.outbound_clicks || 0),
    purchases: Number(row.purchases || 0),
    purchaseValue: Number(row.purchase_value || 0),
    cpm: row.cpm == null ? null : Number(row.cpm),
    currency: typeof row.currency === 'string' ? row.currency : null,
  }));
  const creatives: CreativeMeta[] = creativesRaw.map((row) => ({
    adId: String(row.ad_id || ''),
    adName: String(row.ad_name || ''),
    format: typeof row.format === 'string' ? row.format : null,
    productKey: String(row.product_key || '') || null,
    productLabel: String(row.product_label || '') || null,
    productKind: String(row.product_kind || '') || null,
    manualProductKey: String(row.manual_product_key || '') || null,
    manualProductLabel: String(row.manual_product_label || '') || null,
    manualProductKind: String(row.manual_product_kind || '') || null,
    cardProducts: [],
    thumbnailUrl: null,
    isPartnershipAd: row.is_partnership_ad === true,
    creatorHandle: typeof row.creator_handle === 'string' ? row.creator_handle : null,
  }));
  const submissions: SubmissionMeta[] = submissionsRaw.map((row) => ({
    creatorName: String(row.creator_name || ''),
    creatorHandle: String(row.creator_social_handle || ''),
    productName: String(row.product_name || ''),
    isWhitelist: row.is_whitelist === true,
    metaAdIds: Array.isArray(row.meta_ad_ids) ? row.meta_ad_ids.map((id) => String(id)) : [],
  }));
  const catalog = catalogRaw.flatMap((row) => {
    const title = String(row.title || '').trim();
    const handle = String(row.handle || '').trim();
    return title && handle ? [{ title, handle }] : [];
  });

  const ads = rollupAds({ days, creatives, submissions, catalog }).filter((ad) => ad.spend > 0);
  const totals = new Map<string, { key: string; label: string; spend: number; ads: number; source: string }>();
  for (const ad of ads) {
    for (const share of ad.productShares) {
      const current = totals.get(share.key) || { key: share.key, label: share.label, spend: 0, ads: 0, source: ad.productSource };
      current.spend += ad.spend * share.weight;
      current.ads += 1;
      totals.set(share.key, current);
    }
  }
  const unresolved = ads.filter((ad) => ad.productSource === 'unknown' || ad.productLabel === 'Unknown');
  const before = new Map<string, { label: string; spend: number; ads: number }>();
  const creativeByAd = new Map(creatives.map((row) => [row.adId, row]));
  for (const ad of ads) {
    const creative = creativeByAd.get(ad.adId);
    const label = (creative?.manualProductLabel || creative?.productLabel || 'Unknown').trim() || 'Unknown';
    const current = before.get(label) || { label, spend: 0, ads: 0 };
    current.spend += ad.spend;
    current.ads += 1;
    before.set(label, current);
  }

  return NextResponse.json({
    brand: { id: brand.id, name: brand.name, slug: brand.slug },
    range: { from: range.from, to: range.to },
    resolverOrder: [
      'manual override',
      'submission product_name matched by meta_ad_ids',
      'ad-name tokens matched to shopify_products',
      'live creative product',
      'landing page',
    ],
    multiProductRule: 'Spend, purchases, and purchase value split evenly across the products named in the ad.',
    ads: ads
      .slice()
      .sort((a, b) => b.spend - a.spend)
      .map((ad) => ({
        adId: ad.adId,
        adName: ad.adName,
        spend: ad.spend,
        product: ad.productLabel,
        products: ad.productShares,
        source: ad.productSource,
        confidence: ad.productConfidence,
        evidence: ad.productEvidence,
      })),
    totals: Array.from(totals.values()).sort((a, b) => b.spend - a.spend),
    before: Array.from(before.values()).sort((a, b) => b.spend - a.spend),
    unresolved: {
      ads: unresolved.length,
      spend: unresolved.reduce((sum, ad) => sum + ad.spend, 0),
    },
  });
}
