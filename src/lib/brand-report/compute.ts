import { eachMonth, lastDayOfMonth, monthKey, monthLabel } from '@/lib/brand-report/range';
import { GROUP_FOOTNOTE, formatLabel, rollupAds, trybeSubmissionId } from '@/lib/brand-report/classify';
import type { CatalogProduct } from '@/lib/brand-report/product-resolve';
import { buildSummaries } from '@/lib/brand-report/summaries';
import {
  CHEAP_SPEND_FLOOR,
  LEADERBOARD_LIMIT,
  MONTH_CPA_SPEND_FLOOR,
  WINNER_SPEND_FLOOR,
  type BrandReport,
  type CheapRow,
  type ClassifiedAd,
  type CreativeMeta,
  type DateRange,
  type GroupStats,
  type InsightDay,
  type LeaderboardRow,
  type MonthPoint,
  type ProductBar,
  type ReportGroup,
  type ReportTheme,
  type SubmissionMeta,
} from '@/lib/brand-report/types';

const GROUP_LABEL: Record<ReportGroup, string> = {
  trybe: 'Trybe creators',
  ugc: 'In-house & partner UGC',
  other: 'Everything else',
};

function ratio(n: number, d: number): number | null {
  if (!d) return null;
  return n / d;
}

function emptyGroup(group: ReportGroup): GroupStats {
  return {
    group,
    label: GROUP_LABEL[group],
    spend: 0,
    spendShare: 0,
    purchases: 0,
    purchaseValue: 0,
    impressions: 0,
    outboundClicks: 0,
    ads: 0,
    creators: 0,
    cpa: null,
    roas: null,
    outboundCtr: null,
    cpm: null,
    pastFloorShare: null,
    hitRate: null,
    winners: 0,
  };
}

function groupStats(group: ReportGroup, ads: ClassifiedAd[], accountSpend: number): GroupStats {
  const rows = ads.filter((ad) => ad.group === group);
  const stats = emptyGroup(group);
  const creators = new Set<string>();
  for (const ad of rows) {
    stats.spend += ad.spend;
    stats.purchases += ad.purchases;
    stats.purchaseValue += ad.purchaseValue;
    stats.impressions += ad.impressions;
    stats.outboundClicks += ad.outboundClicks;
    stats.ads += 1;
    if (ad.spend >= WINNER_SPEND_FLOOR) stats.winners += 1;
    if (group !== 'other') creators.add(ad.creatorKey);
  }
  stats.creators = creators.size;
  stats.spendShare = accountSpend > 0 ? stats.spend / accountSpend : 0;
  stats.cpa = ratio(stats.spend, stats.purchases);
  stats.roas = ratio(stats.purchaseValue, stats.spend);
  stats.outboundCtr = stats.impressions > 0 ? stats.outboundClicks / stats.impressions : null;
  stats.cpm = stats.impressions > 0 ? (stats.spend / stats.impressions) * 1000 : null;
  stats.pastFloorShare = stats.ads > 0 ? stats.winners / stats.ads : null;
  stats.hitRate = stats.ads > 0 ? stats.winners / stats.ads : null;
  return stats;
}

function monthSeries(days: InsightDay[], ads: ClassifiedAd[], range: DateRange): MonthPoint[] {
  const groupByAd = new Map(ads.map((ad) => [ad.adId, ad.group]));
  const trybeAdIds = new Set(ads.filter((ad) => ad.group === 'trybe').map((ad) => ad.adId));
  return eachMonth(range.from, range.to).map((month) => {
    const point: MonthPoint = {
      month,
      label: monthLabel(month),
      partial: range.to < lastDayOfMonth(month) || range.from > `${month}-01`,
      trybeSpend: 0,
      ugcSpend: 0,
      otherSpend: 0,
      trybeCpa: null,
      ugcCpa: null,
      otherCpa: null,
      trybeSubmissions: 0,
    };
    const purchases = { trybe: 0, ugc: 0, other: 0 };
    for (const day of days) {
      if (monthKey(day.day) !== month) continue;
      const group = groupByAd.get(day.adId) || 'other';
      if (group === 'trybe') point.trybeSpend += day.spend;
      else if (group === 'ugc') point.ugcSpend += day.spend;
      else point.otherSpend += day.spend;
      purchases[group] += day.purchases;
    }
    point.trybeCpa = point.trybeSpend >= MONTH_CPA_SPEND_FLOOR ? ratio(point.trybeSpend, purchases.trybe) : null;
    point.ugcCpa = point.ugcSpend >= MONTH_CPA_SPEND_FLOOR ? ratio(point.ugcSpend, purchases.ugc) : null;
    point.otherCpa = point.otherSpend >= MONTH_CPA_SPEND_FLOOR ? ratio(point.otherSpend, purchases.other) : null;
    point.trybeSubmissions = new Set(
      days.filter((day) => monthKey(day.day) === month && trybeAdIds.has(day.adId) && day.spend > 0).map((day) => day.adId),
    ).size;
    return point;
  });
}

function leaderboard(ads: ClassifiedAd[]): LeaderboardRow[] {
  const trybe = ads.filter((ad) => ad.group === 'trybe');
  const total = trybe.reduce((sum, ad) => sum + ad.spend, 0);
  const byCreator = new Map<string, ClassifiedAd[]>();
  for (const ad of trybe) {
    const list = byCreator.get(ad.creatorKey) || [];
    list.push(ad);
    byCreator.set(ad.creatorKey, list);
  }
  const rows: LeaderboardRow[] = [];
  for (const [creatorKey, list] of Array.from(byCreator.entries())) {
    const top = [...list].sort((a, b) => b.spend - a.spend)[0];
    const named = list.find((ad) => /\s/.test(ad.creatorName)) || top;
    const spend = list.reduce((sum, ad) => sum + ad.spend, 0);
    const purchases = list.reduce((sum, ad) => sum + ad.purchases, 0);
    const purchaseValue = list.reduce((sum, ad) => sum + ad.purchaseValue, 0);
    const submissionIds = new Set(list.map((ad) => trybeSubmissionId(ad.adName)).filter((id): id is string => Boolean(id)));
    const productSpend = new Map<string, number>();
    for (const ad of list) {
      for (const share of ad.productShares) {
        productSpend.set(share.label, (productSpend.get(share.label) || 0) + ad.spend * share.weight);
      }
    }
    const productLabel = Array.from(productSpend.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';
    rows.push({
      creatorKey,
      creatorName: named.creatorName,
      creatorHandle: named.creatorHandle || top.creatorHandle,
      adName: top.adName,
      thumbnailUrl: top.thumbnailUrl,
      spend,
      share: total > 0 ? spend / total : 0,
      cpa: ratio(spend, purchases),
      purchases,
      roas: purchases === 0 || purchaseValue === 0 ? null : ratio(purchaseValue, spend),
      purchaseValue,
      submissions: submissionIds.size,
      productLabel,
    });
  }
  return rows.sort((a, b) => b.spend - a.spend).slice(0, LEADERBOARD_LIMIT);
}

function productBars(ads: ClassifiedAd[]): ProductBar[] {
  const trybe = ads.filter((ad) => ad.group === 'trybe');
  const total = trybe.reduce((sum, ad) => sum + ad.spend, 0);
  const map = new Map<string, ProductBar>();
  for (const ad of trybe) {
    for (const share of ad.productShares) {
      const current = map.get(share.key) || {
        productKey: share.key,
        productLabel: share.label,
        realProduct: ad.realProduct,
        spend: 0,
        share: 0,
        cpa: null,
        roas: null,
        purchases: 0,
        purchaseValue: 0,
        ads: 0,
      };
      current.spend += ad.spend * share.weight;
      current.purchases += ad.purchases * share.weight;
      current.purchaseValue += ad.purchaseValue * share.weight;
      current.ads += 1;
      current.cpa = ratio(current.spend, current.purchases);
      current.roas = current.purchases > 0 && current.purchaseValue === 0 ? null : ratio(current.purchaseValue, current.spend);
      map.set(share.key, current);
    }
  }
  return Array.from(map.values())
    .map((row) => ({ ...row, share: total > 0 ? row.spend / total : 0 }))
    .sort((a, b) => b.spend - a.spend);
}

function cheapProductRows(ads: ClassifiedAd[], floor: number): CheapRow[] {
  const map = new Map<string, CheapRow>();
  for (const ad of ads) {
    if (!ad.realProduct || ad.spend < floor) continue;
    for (const share of ad.productShares) {
      const current = map.get(share.key) || { key: share.key, label: share.label, spend: 0, purchases: 0, cpa: null, ads: 0 };
      current.spend += ad.spend * share.weight;
      current.purchases += ad.purchases * share.weight;
      current.ads += 1;
      current.cpa = ratio(current.spend, current.purchases);
      map.set(share.key, current);
    }
  }
  return Array.from(map.values())
    .filter((row) => row.purchases > 0 && row.cpa != null)
    .sort((a, b) => (a.cpa || 0) - (b.cpa || 0));
}

function cheapRows(
  ads: ClassifiedAd[],
  keyOf: (ad: ClassifiedAd) => { key: string; label: string },
  floor: number,
): CheapRow[] {
  const map = new Map<string, CheapRow>();
  for (const ad of ads) {
    if (ad.spend < floor) continue;
    const { key, label } = keyOf(ad);
    const current = map.get(key) || { key, label, spend: 0, purchases: 0, cpa: null, ads: 0 };
    current.spend += ad.spend;
    current.purchases += ad.purchases;
    current.ads += 1;
    current.cpa = ratio(current.spend, current.purchases);
    map.set(key, current);
  }
  return Array.from(map.values())
    .filter((row) => row.purchases > 0 && row.cpa != null)
    .sort((a, b) => (a.cpa || 0) - (b.cpa || 0));
}

export function buildBrandReport(input: {
  brandName: string;
  brandSlug: string;
  theme: ReportTheme;
  range: DateRange;
  days: InsightDay[];
  creatives: CreativeMeta[];
  submissions: SubmissionMeta[];
  catalog?: CatalogProduct[];
  fixture?: boolean;
  synced: boolean;
}): BrandReport {
  const ads = rollupAds({ days: input.days, creatives: input.creatives, submissions: input.submissions, catalog: input.catalog || [] });
  const accountSpend = ads.reduce((sum, ad) => sum + ad.spend, 0);
  const accountPurchases = ads.reduce((sum, ad) => sum + ad.purchases, 0);
  const accountValue = ads.reduce((sum, ad) => sum + ad.purchaseValue, 0);
  const currency = input.days.find((day) => day.currency)?.currency || 'USD';
  const floor = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(WINNER_SPEND_FLOOR);
  const monthFloor = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(MONTH_CPA_SPEND_FLOOR);
  const cheapFloor = new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(CHEAP_SPEND_FLOOR);
  const groups = {
    trybe: groupStats('trybe', ads, accountSpend),
    ugc: groupStats('ugc', ads, accountSpend),
    other: groupStats('other', ads, accountSpend),
  };
  const months = monthSeries(input.days, ads, input.range);
  const board = leaderboard(ads);
  const products = productBars(ads);
  const cheapest = {
    floor: CHEAP_SPEND_FLOOR,
    byProduct: cheapProductRows(ads, CHEAP_SPEND_FLOOR),
    byFormat: cheapRows(ads.filter((ad) => ad.format !== 'unknown'), (ad) => ({ key: ad.format, label: formatLabel(ad.format) }), CHEAP_SPEND_FLOOR),
    byGroup: cheapRows(ads, (ad) => ({ key: ad.group, label: GROUP_LABEL[ad.group] }), CHEAP_SPEND_FLOOR),
    byPartnership: cheapRows(
      ads,
      (ad) => ad.isPartnershipAd
        ? { key: 'partnership', label: 'Partnership ad' }
        : { key: 'brand', label: 'Brand-page ad' },
      CHEAP_SPEND_FLOOR,
    ),
  };
  const trybeAds = ads.filter((ad) => ad.group === 'trybe');
  const report: BrandReport = {
    brandName: input.brandName,
    brandSlug: input.brandSlug,
    currency,
    range: input.range,
    theme: input.theme,
    fixture: Boolean(input.fixture),
    adsWithSpend: ads.filter((ad) => ad.spend > 0).length,
    accountSpend,
    accountPurchases,
    accountCpa: ratio(accountSpend, accountPurchases),
    accountRoas: ratio(accountValue, accountSpend),
    groups,
    months,
    leaderboard: board,
    trybeCreators: new Set(trybeAds.map((ad) => ad.creatorKey)).size,
    trybeAds: trybeAds.length,
    trybeSubmissions: trybeAds.length,
    products,
    cheapest,
    summaries: { hero: '', split: '', months: '', leaderboard: '', cheapest: '' },
    footnotes: {
      groups: GROUP_FOOTNOTE,
      metrics:
        'Each group\'s ROAS, cost per purchase, CTR and CPM are computed from its ads\' summed spend, purchases, purchase value, impressions and outbound clicks. ' +
        `Past ${floor} is the share of a group's ads that spent ${floor} or more. Hit rate uses that same floor. Account cost per purchase is spend divided by purchases. 7-day click attribution, views off. When Meta records a purchase and no purchase value, ROAS is shown as n/a rather than 0.00×.`,
      months:
        `Cost per purchase is computed per group per month from summed spend and purchases, and left blank in months where a group spent under ${monthFloor}. The current month is marked because the year is not finished.`,
      leaderboard:
        `Top ${LEADERBOARD_LIMIT} Trybe creators by spend. The display name is the submission creator name when that name is more than a handle, otherwise the CamelCase prefix of the ad name, otherwise the handle. Submissions counts distinct Trybe submission ids (the trybe= value in the ad name). One submission can run as more than one ad, so this is not an ad count and not a count of Melch upload rows. Green cost per purchase is at or below the account average; orange is above it. The thumbnail is each creator's highest-spend ad. ROAS is n/a when the creator has purchases and Meta stored no purchase value.`,
      cheapest:
        `Cheapest cost per purchase among ads that spent at least ${cheapFloor}. The product ranking uses real products only. Product credit comes from a manual override, then a matched submission, then ad-name tokens matched to the Shopify catalog, then the live creative product, and only then the landing page. A multi-product ad splits spend, purchases, and purchase value evenly across the products named in the ad. The spend floor is applied to the ad before that split. Landing pages, collections, and unknown destinations stay in the spend-by-product list and are left out of that ranking. Format is the stored creative format (Image shown as Static). Ads with no stored format are left out of the format ranking. Partnership is Meta's partnership flag.`,
    },
    emptyReason: null,
  };
  if (!input.synced) {
    report.emptyReason = 'Daily ad results have not been stored for this brand yet. The hourly Meta sync fills this page after the first backfill.';
  } else if (ads.length === 0) {
    report.emptyReason = 'No ads spent in this date range. Widen the range or wait for the next daily sync.';
  }
  report.summaries = buildSummaries(report);
  return report;
}
