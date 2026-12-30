import { buildBrandReport } from '@/lib/brand-report/compute';
import { parseReportRange } from '@/lib/brand-report/range';
import { DEFAULT_REPORT_THEME } from '@/lib/brand-report/theme';
import type { BrandReport, CreativeMeta, InsightDay, ReportTheme, SubmissionMeta } from '@/lib/brand-report/types';

const MINTIER_THEME: ReportTheme = {
  ...DEFAULT_REPORT_THEME,
  bg: '#10140F',
  surface: '#1B2218',
  text: '#F3F0E6',
  muted: '#B7B09A',
  accent: '#D7C39A',
  chartTrybe: '#D7C39A',
  chartUgc: '#8FBF88',
  chartOther: '#8A7350',
};

const HARBOR_THEME: ReportTheme = {
  bg: '#0B1220',
  surface: '#152238',
  text: '#F4F7FB',
  muted: '#9AADC4',
  accent: '#7EB6FF',
  chartTrybe: '#7EB6FF',
  chartUgc: '#5ED0C0',
  chartOther: '#C9A36A',
  good: '#5ED0C0',
  bad: '#F0A36B',
  displayFont: 'dm-sans',
};

interface FixtureAd {
  adId: string;
  adName: string;
  group: 'trybe' | 'ugc' | 'other';
  format: string;
  productKey: string;
  productLabel: string;
  partnership: boolean;
  handle: string | null;
  creator: string;
  monthly: Array<{ month: string; spend: number; purchases: number; impressions: number; outbound: number; value: number }>;
}

function monthsFrom(spendByMonth: number[], purchasesByMonth: number[], cpm: number, ctr: number, roas: number) {
  return spendByMonth.map((spend, index) => {
    const month = `2026-${String(index + 1).padStart(2, '0')}`;
    const scaledSpend = spend * 40;
    const purchases = (purchasesByMonth[index] || 0) * 40;
    const impressions = scaledSpend > 0 ? Math.round((scaledSpend / cpm) * 1000) : 0;
    return {
      month,
      spend: scaledSpend,
      purchases,
      impressions,
      outbound: Math.round(impressions * ctr),
      value: scaledSpend * roas,
    };
  });
}

function mintierAds(): FixtureAd[] {
  return [
    ad('t1', 'AlexaConlon_FOREHEADHALO_trybe=a1', 'trybe', 'Video', 'forehead-halo-collagen', 'HYALURONIC ACID FACE TAPE TRIO', false, 'alexaconlon', 'alexaconlon',
      monthsFrom([0, 0, 0, 0, 0, 0, 40, 420, 780, 1200, 1450, 305], [0, 0, 0, 0, 0, 0, 1, 6, 11, 18, 22, 5], 32, 0.017, 1.87)),
    ad('t2', 'TaygenMcallister_EYEDREAM_trybe=b2', 'trybe', 'Video', 'eye-dream-ha', 'Eye Dream (HA)', false, 'taygen', 'Taygen Mcallister',
      monthsFrom([0, 0, 0, 0, 0, 0, 20, 180, 260, 310, 280, 152], [0, 0, 0, 0, 0, 0, 0, 3, 4, 5, 4, 2], 34, 0.016, 1.91)),
    ad('t3', 'JanelleBell_EYEDREAM_trybe=c3', 'trybe', 'Video', 'eye-dream-collagen', 'Eye Dream (collagen)', false, 'janelle', 'Janelle Bell',
      monthsFrom([0, 0, 0, 0, 0, 0, 14, 90, 140, 180, 210, 41], [0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 2, 0], 33, 0.015, 1.42)),
    ad('t4', 'KayleyWand_MOUTHTAPE_trybe=d4', 'trybe', 'Video', 'collagen-mouth-tape', 'Collagen Mouth Tape', false, 'kayley', 'Kayley Wand',
      monthsFrom([0, 0, 0, 0, 0, 0, 0, 40, 80, 90, 70, 18], [0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 1, 0], 31, 0.018, 2.3)),
    ad('t5', 'Sofiaand Stefan_MOUTHTAPE_trybe=e5', 'trybe', 'Video', 'other:creators.shopmintier.com/new-years-sale', 'Other: creators.shopmintier.com/new-years-sale', false, 'sofiaandstefan', 'sofiaandstefan',
      monthsFrom([0, 0, 0, 0, 0, 0, 0, 0, 0, 30, 40, 12], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 30, 0.012, 0)),
    ad('t6', 'ShannonNewlands_PATCHES_trybe=f6', 'trybe', 'Video', 'collection:ha-early-access', 'Collection: Ha Early Access', false, 'shannonnewlands', '',
      monthsFrom([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 20, 8], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0], 28, 0.01, 0)),
    ad('u1', 'partner_creator_WHITELISTING_halo', 'ugc', 'Video', 'forehead-halo-ha', 'Forehead Halo (HA)', true, 'partnerone', 'Partner One',
      monthsFrom([80, 60, 90, 120, 70, 50, 90, 200, 280, 420, 510, 260], [1, 1, 1, 2, 1, 1, 1, 3, 4, 5, 6, 3], 33, 0.014, 1.6)),
    ad('u2', 'inhouse_ugc_selfie_dream', 'ugc', 'Video', 'eye-dream-ha', 'Eye Dream (HA)', false, null, 'In-house UGC',
      monthsFrom([40, 50, 70, 90, 60, 40, 80, 160, 220, 340, 400, 190], [0, 1, 1, 1, 1, 0, 1, 2, 3, 4, 5, 2], 32, 0.015, 1.55)),
    ad('o1', 'Brand_Static_Catalog_Hero', 'other', 'Image', 'forehead-halo-collagen', 'Forehead Halo (collagen)', false, null, 'Brand',
      monthsFrom([220, 200, 240, 250, 210, 180, 190, 210, 240, 280, 320, 180], [2, 2, 2, 2, 2, 1, 2, 2, 2, 3, 3, 2], 25, 0.009, 1.04)),
    ad('o2', 'Brand_Carousel_Offer', 'other', 'Carousel', 'eye-dream-collagen', 'Eye Dream (collagen)', false, null, 'Brand',
      monthsFrom([90, 80, 100, 110, 90, 70, 80, 90, 100, 120, 140, 80], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 24, 0.01, 1.1)),
  ];
}

function harborAds(): FixtureAd[] {
  return [
    ad('h1', 'MiraChen_SERUM_trybe=h1', 'trybe', 'Video', 'night-serum', 'Night Serum', false, 'mira', 'Mira Chen',
      monthsFrom([0, 0, 0, 30, 80, 120, 160, 200, 240, 280, 300, 90], [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 7, 2], 28, 0.02, 2.1)),
    ad('h2', 'ugc_whitelist_serum', 'ugc', 'Video', 'night-serum', 'Night Serum', true, 'harborugc', 'Harbor UGC',
      monthsFrom([50, 55, 60, 70, 80, 90, 100, 110, 120, 140, 150, 70], [1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 1], 30, 0.016, 1.7)),
    ad('h3', 'Brand_Static_Serum', 'other', 'Image', 'night-serum', 'Night Serum', false, null, 'Brand',
      monthsFrom([120, 110, 130, 140, 125, 115, 130, 135, 140, 150, 160, 80], [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1], 22, 0.008, 1.2)),
  ];
}

function ad(
  adId: string,
  adName: string,
  group: FixtureAd['group'],
  format: string,
  productKey: string,
  productLabel: string,
  partnership: boolean,
  handle: string | null,
  creator: string,
  monthly: FixtureAd['monthly'],
): FixtureAd {
  return { adId, adName, group, format, productKey, productLabel, partnership, handle, creator, monthly };
}

function expand(ads: FixtureAd[], currency: string): { days: InsightDay[]; creatives: CreativeMeta[]; submissions: SubmissionMeta[] } {
  const days: InsightDay[] = [];
  const creatives: CreativeMeta[] = [];
  const submissions: SubmissionMeta[] = [];
  for (const item of ads) {
    creatives.push({
      adId: item.adId,
      adName: item.adName,
      format: item.format,
      productKey: item.productKey,
      productLabel: item.productLabel,
      productKind: item.productKey.startsWith('other:') ? 'other' : item.productKey.startsWith('collection:') ? 'collection' : 'product',
      cardProducts: [],
      thumbnailUrl: item.adId === 't1' ? 'https://example.invalid/broken-thumb.jpg' : null,
      isPartnershipAd: item.partnership,
      creatorHandle: item.handle,
    });
    if (item.group !== 'other') {
      submissions.push({
        creatorName: item.creator,
        creatorHandle: item.handle || '',
        productName: item.productLabel,
        isWhitelist: item.partnership,
        metaAdIds: [item.adId],
      });
    }
    for (const month of item.monthly) {
      if (month.spend <= 0) continue;
      days.push({
        adId: item.adId,
        day: `${month.month}-15`,
        adName: item.adName,
        spend: month.spend,
        impressions: month.impressions,
        outboundClicks: month.outbound,
        purchases: month.purchases,
        purchaseValue: month.value,
        cpm: month.impressions ? (month.spend / month.impressions) * 1000 : null,
        currency,
      });
    }
  }
  return { days, creatives, submissions };
}

export function fixtureReport(
  slugToken: string,
  searchParams: { from?: string | string[]; to?: string | string[]; range?: string | string[] },
  now = new Date(),
): BrandReport | null {
  const key = slugToken.trim().toLowerCase();
  const range = parseReportRange(searchParams, now);
  if ('error' in range) return null;
  if (key === 'fixture-mintier' || key.startsWith('fixture-mintier-')) {
    const data = expand(mintierAds(), 'CAD');
    return buildBrandReport({
      brandName: 'Mintier',
      brandSlug: 'fixture-mintier',
      theme: MINTIER_THEME,
      range,
      ...data,
      fixture: true,
      synced: true,
    });
  }
  if (key === 'fixture-harbor' || key.startsWith('fixture-harbor-')) {
    const data = expand(harborAds(), 'USD');
    return buildBrandReport({
      brandName: 'Harbor Fixture',
      brandSlug: 'fixture-harbor',
      theme: HARBOR_THEME,
      range,
      ...data,
      fixture: true,
      synced: true,
    });
  }
  return null;
}

export const FIXTURE_TEAM = {
  mintier: { name: 'Mintier', slug: 'mintier', path: '/r/fixture-mintier', theme: MINTIER_THEME },
  harbor: { name: 'Harbor Fixture', slug: 'fixture-harbor', path: '/r/fixture-harbor', theme: HARBOR_THEME },
};
