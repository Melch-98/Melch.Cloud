export type ReportGroup = 'trybe' | 'ugc' | 'other';

export type ReportFormat = 'video' | 'static' | 'carousel' | 'flexible' | 'catalog' | 'unknown';

export interface ReportTheme {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  chartTrybe: string;
  chartUgc: string;
  chartOther: string;
  good: string;
  bad: string;
  displayFont: ReportFont;
}

export type ReportFont = 'poppins' | 'inter' | 'playfair' | 'dm-sans' | 'source-serif';

export interface DateRange {
  from: string;
  to: string;
  year: number;
  partialYear: boolean;
}

export interface InsightDay {
  adId: string;
  day: string;
  adName: string;
  spend: number;
  impressions: number;
  outboundClicks: number;
  purchases: number;
  purchaseValue: number;
  cpm: number | null;
  currency: string | null;
}

export interface CreativeMeta {
  adId: string;
  adName: string;
  format: string | null;
  productKey: string | null;
  productLabel: string | null;
  productKind: string | null;
  manualProductKey?: string | null;
  manualProductLabel?: string | null;
  manualProductKind?: string | null;
  cardProducts: Array<{ productKey: string; productLabel: string; productKind: string }>;
  thumbnailUrl: string | null;
  isPartnershipAd: boolean;
  creatorHandle: string | null;
}

export interface SubmissionMeta {
  creatorName: string;
  creatorHandle: string;
  productName: string;
  isWhitelist: boolean;
  metaAdIds: string[];
}

export interface ClassifiedAd {
  adId: string;
  adName: string;
  group: ReportGroup;
  groupReason: string;
  format: ReportFormat;
  productKey: string;
  productLabel: string;
  realProduct: boolean;
  productSource: string;
  productConfidence: string;
  productEvidence: string;
  productShares: Array<{ key: string; label: string; weight: number }>;
  thumbnailUrl: string | null;
  isPartnershipAd: boolean;
  creatorKey: string;
  creatorName: string;
  creatorHandle: string | null;
  spend: number;
  impressions: number;
  outboundClicks: number;
  purchases: number;
  purchaseValue: number;
}

export interface GroupStats {
  group: ReportGroup;
  label: string;
  spend: number;
  spendShare: number;
  purchases: number;
  purchaseValue: number;
  impressions: number;
  outboundClicks: number;
  ads: number;
  creators: number;
  cpa: number | null;
  roas: number | null;
  outboundCtr: number | null;
  cpm: number | null;
  pastFloorShare: number | null;
  hitRate: number | null;
  winners: number;
}

export interface MonthPoint {
  month: string;
  label: string;
  partial: boolean;
  trybeSpend: number;
  ugcSpend: number;
  otherSpend: number;
  trybeCpa: number | null;
  ugcCpa: number | null;
  otherCpa: number | null;
  trybeSubmissions: number;
}

export interface LeaderboardRow {
  creatorKey: string;
  creatorName: string;
  creatorHandle: string | null;
  adName: string;
  thumbnailUrl: string | null;
  spend: number;
  share: number;
  cpa: number | null;
  purchases: number;
  roas: number | null;
  purchaseValue: number;
  submissions: number;
  productLabel: string;
}

export interface ProductBar {
  productKey: string;
  productLabel: string;
  realProduct: boolean;
  spend: number;
  share: number;
  cpa: number | null;
  roas: number | null;
  purchases: number;
  purchaseValue: number;
  ads: number;
}

export interface CheapRow {
  key: string;
  label: string;
  spend: number;
  purchases: number;
  cpa: number | null;
  ads: number;
}

export interface BrandReport {
  brandName: string;
  brandSlug: string;
  currency: string;
  range: DateRange;
  theme: ReportTheme;
  fixture: boolean;
  adsWithSpend: number;
  accountSpend: number;
  accountPurchases: number;
  accountCpa: number | null;
  accountRoas: number | null;
  groups: Record<ReportGroup, GroupStats>;
  months: MonthPoint[];
  leaderboard: LeaderboardRow[];
  trybeCreators: number;
  trybeAds: number;
  trybeSubmissions: number;
  products: ProductBar[];
  cheapest: {
    floor: number;
    byProduct: CheapRow[];
    byFormat: CheapRow[];
    byGroup: CheapRow[];
    byPartnership: CheapRow[];
  };
  summaries: {
    hero: string;
    split: string;
    months: string;
    leaderboard: string;
    cheapest: string;
  };
  footnotes: {
    groups: string;
    metrics: string;
    months: string;
    leaderboard: string;
    cheapest: string;
  };
  emptyReason: string | null;
}

export const WINNER_SPEND_FLOOR = 500;
export const MONTH_CPA_SPEND_FLOOR = 100;
export const CHEAP_SPEND_FLOOR = 500;
export const LEADERBOARD_LIMIT = 20;
export const REPORT_TOKEN_LENGTH = 32;
