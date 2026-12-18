import {
  DEFAULT_CAMPAIGN_STATUS_FILTER,
  type CampaignStatusFilter,
} from '@/lib/campaign-status';

/**
 * URL view for /analytics/campaigns.
 * Defaults stay off the query string, same idea as /partnerships?brand=.
 */

export const CAMPAIGN_DATE_RANGES = [
  { value: 'last_7d', label: 'Last 7 Days' },
  { value: 'last_14d', label: 'Last 14 Days' },
  { value: 'last_30d', label: 'Last 30 Days' },
  { value: 'last_90d', label: 'Last 90 Days' },
  { value: 'last_180d', label: 'Last 6 Months' },
  { value: 'last_365d', label: 'Last 12 Months' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
] as const;

export type CampaignDateRange = (typeof CAMPAIGN_DATE_RANGES)[number]['value'];

export const CAMPAIGN_SORT_KEYS = [
  'spend',
  'roas',
  'purchases',
  'purchaseValue',
  'ctr',
  'cpc',
  'cpm',
  'impressions',
  'clicks',
  'cpa',
] as const;

export type CampaignSortKey = (typeof CAMPAIGN_SORT_KEYS)[number];
export type CampaignSortDir = 'asc' | 'desc';
export type CampaignPlatformFilter = 'all' | 'meta' | 'google';

export interface CampaignViewQuery {
  dateRange: CampaignDateRange;
  platform: CampaignPlatformFilter;
  status: CampaignStatusFilter;
  sortKey: CampaignSortKey;
  sortDir: CampaignSortDir;
  campaign: string | null;
}

export const DEFAULT_CAMPAIGN_VIEW: CampaignViewQuery = {
  dateRange: 'last_30d',
  platform: 'all',
  status: DEFAULT_CAMPAIGN_STATUS_FILTER,
  sortKey: 'spend',
  sortDir: 'desc',
  campaign: null,
};

const DATE_VALUES = new Set<string>(CAMPAIGN_DATE_RANGES.map((range) => range.value));
const SORT_VALUES = new Set<string>(CAMPAIGN_SORT_KEYS);

function isDateRange(value: string | null): value is CampaignDateRange {
  return !!value && DATE_VALUES.has(value);
}

function isSortKey(value: string | null): value is CampaignSortKey {
  return !!value && SORT_VALUES.has(value);
}

function isPlatform(value: string | null): value is CampaignPlatformFilter {
  return value === 'all' || value === 'meta' || value === 'google';
}

function isStatus(value: string | null): value is CampaignStatusFilter {
  return value === 'all' || value === 'active' || value === 'paused';
}

export function parseCampaignView(search: string): CampaignViewQuery {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(raw);
  const campaign = params.get('campaign')?.trim() || '';
  const dir = params.get('dir');
  return {
    dateRange: isDateRange(params.get('range')) ? params.get('range') as CampaignDateRange : DEFAULT_CAMPAIGN_VIEW.dateRange,
    platform: isPlatform(params.get('platform')) ? params.get('platform') as CampaignPlatformFilter : DEFAULT_CAMPAIGN_VIEW.platform,
    status: isStatus(params.get('status')) ? params.get('status') as CampaignStatusFilter : DEFAULT_CAMPAIGN_VIEW.status,
    sortKey: isSortKey(params.get('sort')) ? params.get('sort') as CampaignSortKey : DEFAULT_CAMPAIGN_VIEW.sortKey,
    sortDir: dir === 'asc' || dir === 'desc' ? dir : DEFAULT_CAMPAIGN_VIEW.sortDir,
    campaign: campaign || null,
  };
}

function put(params: URLSearchParams, key: string, value: string, fallback: string) {
  if (value === fallback) params.delete(key);
  else params.set(key, value);
}

/** Writes the view onto an existing query so unrelated params stay. */
export function writeCampaignView(params: URLSearchParams, view: CampaignViewQuery): void {
  put(params, 'range', view.dateRange, DEFAULT_CAMPAIGN_VIEW.dateRange);
  put(params, 'platform', view.platform, DEFAULT_CAMPAIGN_VIEW.platform);
  put(params, 'status', view.status, DEFAULT_CAMPAIGN_VIEW.status);
  put(params, 'sort', view.sortKey, DEFAULT_CAMPAIGN_VIEW.sortKey);
  put(params, 'dir', view.sortDir, DEFAULT_CAMPAIGN_VIEW.sortDir);
  if (view.campaign) params.set('campaign', view.campaign);
  else params.delete('campaign');
}

export function campaignViewHref(pathname: string, search: string, view: CampaignViewQuery): string {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  writeCampaignView(params, view);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * Next wider preset for an empty range.
 * Anything shorter than 90 days opens last 90 days.
 * 90 and 180 open 12 months. 12 months has no wider preset.
 */
export function nextWiderCampaignRange(range: CampaignDateRange): CampaignDateRange | null {
  if (range === 'last_365d') return null;
  if (range === 'last_90d' || range === 'last_180d') return 'last_365d';
  return 'last_90d';
}

export function widerRangeAction(range: CampaignDateRange): string | null {
  const next = nextWiderCampaignRange(range);
  if (next === 'last_90d') return 'Show last 90 days';
  if (next === 'last_365d') return 'Show last 12 months';
  return null;
}
