import { createServiceClient } from '@/lib/supabase-server';
import { buildBrandReport } from '@/lib/brand-report/compute';
import { fixtureReport } from '@/lib/brand-report/fixture';
import { parseReportRange } from '@/lib/brand-report/range';
import { themeFromBrand, type ThemeColumns } from '@/lib/brand-report/theme';
import { decideReportAccess, parseReportPath } from '@/lib/brand-report/token';
import type { BrandReport, CreativeMeta, DateRange, InsightDay, SubmissionMeta } from '@/lib/brand-report/types';

const PAGE = 1000;

type Service = NonNullable<ReturnType<typeof createServiceClient>>;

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

export function fixtureEnabled(): boolean {
  return process.env.BRAND_REPORT_FIXTURE === '1';
}

export async function loadPublicReport(input: {
  slugToken: string;
  searchParams: { from?: string | string[]; to?: string | string[]; range?: string | string[] };
  now?: Date;
}): Promise<{ status: 200; report: BrandReport } | { status: 404 }> {
  if (fixtureEnabled()) {
    const fixture = fixtureReport(input.slugToken, input.searchParams, input.now);
    if (fixture) return { status: 200, report: fixture };
  }

  const parsed = parseReportPath(input.slugToken);
  if (!parsed) return { status: 404 };

  const supabase = createServiceClient();
  if (!supabase) return { status: 404 };

  const { data: link } = await supabase
    .from('brand_report_links')
    .select('brand_id, token, enabled, revoked_at')
    .eq('token', parsed.token)
    .maybeSingle();

  const brandId = link?.brand_id;
  const { data: brand } = brandId
    ? await supabase
      .from('brands')
      .select('id, name, slug, archived_at, report_bg, report_surface, report_text, report_muted, report_accent, report_chart_trybe, report_chart_ugc, report_chart_other, report_good, report_bad, report_display_font')
      .eq('id', brandId)
      .maybeSingle()
    : { data: null };

  const decision = decideReportAccess({
    slugToken: input.slugToken,
    link: link || null,
    brand: brand ? { id: brand.id, slug: brand.slug, archived_at: brand.archived_at } : null,
  });
  if (!decision.ok || !brand) return { status: 404 };

  const range = parseReportRange(input.searchParams, input.now);
  if ('error' in range) {
    const fallback = parseReportRange({}, input.now) as DateRange;
    const report = await assemble(supabase, brand, fallback, false);
    report.emptyReason = range.error;
    return { status: 200, report };
  }

  const report = await assemble(supabase, brand, range, false);
  return { status: 200, report };
}

async function assemble(
  supabase: Service,
  brand: { id: string; name: string; slug: string } & ThemeColumns,
  range: DateRange,
  fixture: boolean,
): Promise<BrandReport> {
  const days = await pageAll<Record<string, unknown>>((from, to) =>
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
    supabase
      .from('shopify_products')
      .select('title, handle')
      .eq('brand_id', brand.id)
      .range(from, to),
  );

  const { data: sync } = await supabase
    .from('meta_ad_insights_sync')
    .select('last_success_at, backfill_complete')
    .eq('brand_id', brand.id)
    .maybeSingle();

  const insightDays: InsightDay[] = days.map((row) => ({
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
    cardProducts: Array.isArray(row.card_products)
      ? row.card_products.flatMap((card) => {
        if (!card || typeof card !== 'object') return [];
        const item = card as Record<string, unknown>;
        return [{
          productKey: String(item.product_key || ''),
          productLabel: String(item.product_label || ''),
          productKind: String(item.product_kind || ''),
        }];
      })
      : [],
    thumbnailUrl: typeof row.thumbnail_url === 'string' ? row.thumbnail_url : null,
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

  return buildBrandReport({
    brandName: brand.name,
    brandSlug: brand.slug,
    theme: themeFromBrand(brand),
    range,
    days: insightDays,
    creatives,
    submissions,
    catalog: catalogRaw.flatMap((row) => {
      const title = String(row.title || '').trim();
      const handle = String(row.handle || '').trim();
      return title && handle ? [{ title, handle }] : [];
    }),
    fixture,
    synced: Boolean(sync?.last_success_at),
  });
}
