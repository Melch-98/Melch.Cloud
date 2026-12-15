import { normalizeCreatorHandle } from '@/lib/partnership-approval';

/**
 * Partnership batches are submissions with is_whitelist set.
 * They keep the same new / building / ready / launched lifecycle on the
 * Creative Queue. The rights tracker still lists them on /partnerships.
 */

export type PartnershipDelivery = 'files' | 'ad_code';

export type BatchKind = 'carousel' | 'flexible' | 'partnership';

export interface PartnershipFlags {
  is_whitelist?: boolean | null;
  is_carousel?: boolean | null;
  is_flexible?: boolean | null;
  partnership_delivery?: string | null;
  file_count?: number | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}

export function isPartnershipBatch(row: { is_whitelist?: boolean | null }): boolean {
  return row.is_whitelist === true;
}

/**
 * Creative Queue columns include partnership batches (files, ad code, and
 * older whitelist rows whose partnership_delivery is null).
 * `partnerships` is that subset, counted beside the columns.
 */
export function splitCreativeQueue<T extends { is_whitelist?: boolean | null }>(rows: readonly T[]): {
  queue: T[];
  partnerships: T[];
} {
  const partnerships: T[] = [];
  for (const row of rows) {
    if (isPartnershipBatch(row)) partnerships.push(row);
  }
  return { queue: [...rows], partnerships };
}

/**
 * Structure and partnership are separate badges.
 * A carousel partnership shows both. Neither one replaces the other.
 */
export function batchKindBadges(row: {
  is_whitelist?: boolean | null;
  is_carousel?: boolean | null;
  is_flexible?: boolean | null;
}): BatchKind[] {
  const badges: BatchKind[] = [];
  if (row.is_carousel) badges.push('carousel');
  if (row.is_flexible) badges.push('flexible');
  if (row.is_whitelist) badges.push('partnership');
  return badges;
}

export function batchKindLabel(kind: BatchKind): string {
  if (kind === 'partnership') return 'Partnership';
  if (kind === 'carousel') return 'Carousel';
  return 'Flexible';
}

export function linkedMetaAdIds(row: { meta_ad_ids?: readonly string[] | null }): string[] {
  return (row.meta_ad_ids || []).map((id) => id.trim()).filter(Boolean);
}

/** Tracker and the uploader list both skip a brand once it is archived. */
export function partnershipBrandIsListed(brand: { archived_at?: string | null } | null | undefined): boolean {
  return !brand?.archived_at;
}

/**
 * Partner-ad rows need a brand. A null embed is not listed.
 * The query uses an inner embed so PostgREST drops archived brands instead of nulling `brands`.
 */
export const PARTNER_AD_BRAND_EMBED = 'brands:brand_id!inner(name, slug, archived_at)';

export function partnerAdBrandIsListed(brand: { archived_at?: string | null } | null | undefined): boolean {
  return !!brand && partnershipBrandIsListed(brand);
}

/**
 * One identity for the collapsed card.
 * A filled handle wins. An empty handle falls back to the creator name,
 * and a name that is itself an @handle or Instagram URL is normalized too.
 */
export function partnershipCreatorLabel(
  handle: string | null | undefined,
  name: string | null | undefined,
): string {
  const fromHandle = normalizeCreatorHandle(handle);
  if (fromHandle) return `@${fromHandle}`;
  const rawName = (name || '').trim();
  if (!rawName) return 'No creator name';
  const nameIsHandle = rawName.startsWith('@') || /instagram\.com\//i.test(rawName);
  const fromName = normalizeCreatorHandle(rawName);
  if (nameIsHandle && fromName) return `@${fromName}`;
  return rawName;
}

/** File name without its extension. Matching uses this stem, never the handle alone. */
export function fileStem(fileName: string): string {
  const base = (fileName || '').trim().split(/[/\\]/).pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return base;
  return base.slice(0, dot);
}

const COPY_SUFFIX = /\s*-\s*\(\d+\)\s*$/;
const DATE_SUFFIX = /[_\-\s]\d{1,2}-\d{1,2}-\d{4}\s*$/;

/** True when whatever follows the stem is only a trailing date and/or ` - (N)`. */
function ignoredAdSuffix(rest: string): boolean {
  let value = rest;
  for (let i = 0; i < 4; i += 1) {
    const next = value.replace(COPY_SUFFIX, '').replace(DATE_SUFFIX, '').trim();
    if (next === value) break;
    value = next;
  }
  return value === '';
}

/**
 * Case-insensitive stem match.
 * `stem_MM-DD-YYYY` and `stem_MM-DD-YYYY - (N)` match.
 * A longer name, or the creator handle by itself, does not.
 */
export function adNameMatchesFileStem(adName: string, stem: string): boolean {
  const key = stem.trim().toLowerCase();
  const raw = (adName || '').trim().toLowerCase();
  if (!key || !raw || !raw.startsWith(key)) return false;
  return ignoredAdSuffix(raw.slice(key.length));
}

export interface PartnershipLiveAd {
  brand_id: string;
  ad_id: string;
  ad_name: string | null;
  last_active: string | null;
}

export interface PartnershipAdTile {
  adId: string;
  name: string;
  thumbnailUrl: string | null;
}

export interface PartnershipFileTile {
  id: string;
  name: string;
  kind: 'image' | 'video';
  url: string;
}

export interface PartnershipDetailModel {
  ads: PartnershipAdTile[];
  files: PartnershipFileTile[];
  adCode: string | null;
  empty: boolean;
}

const VIDEO_NAME = /\.(mp4|mov|webm|m4v)$/i;

/** Image unless the stored format or the file name says video. There is no poster column. */
export function partnershipFileKind(file: {
  file_name?: string | null;
  media_format?: string | null;
  file_type?: string | null;
}): 'image' | 'video' {
  const format = (file.media_format || '').trim().toUpperCase();
  if (format === 'VIDEO') return 'video';
  const type = (file.file_type || '').trim().toLowerCase();
  if (type.startsWith('video/')) return 'video';
  if (VIDEO_NAME.test(file.file_name || '')) return 'video';
  return 'image';
}

/** Public object URL. The creatives bucket is public; submissions already builds this path. */
export function creativePublicUrl(storageBaseUrl: string, filePath: string): string {
  const base = storageBaseUrl.replace(/\/$/, '');
  const path = filePath.replace(/^\/+/, '');
  return `${base}/storage/v1/object/public/creatives/${path}`;
}

/**
 * One tile per linked Meta ad id. Thumbnail and name come from stored
 * live_creatives rows. A missing thumbnail stays null for a placeholder.
 */
export function partnershipAdTiles(
  adIds: readonly string[] | null | undefined,
  ads: readonly { ad_id: string; ad_name?: string | null; thumbnail_url?: string | null }[],
): PartnershipAdTile[] {
  return (adIds || []).map((id) => id.trim()).filter(Boolean).map((adId) => {
    const matches = ads.filter((ad) => ad.ad_id === adId);
    const withThumb = matches.find((ad) => (ad.thumbnail_url || '').trim());
    const named = matches.find((ad) => (ad.ad_name || '').trim());
    const name = ((withThumb?.ad_name || named?.ad_name || '')).trim() || adId;
    const thumbnailUrl = (withThumb?.thumbnail_url || '').trim() || null;
    return { adId, name, thumbnailUrl };
  });
}

export function partnershipFileTiles(
  files: readonly {
    id?: string | null;
    file_name?: string | null;
    file_url?: string | null;
    media_format?: string | null;
    file_type?: string | null;
  }[],
  storageBaseUrl: string,
): PartnershipFileTile[] {
  return files.map((file, index) => {
    const name = (file.file_name || '').trim() || 'File';
    const path = (file.file_url || '').trim();
    return {
      id: (file.id || '').trim() || `${name}-${index}`,
      name,
      kind: partnershipFileKind(file),
      url: path ? creativePublicUrl(storageBaseUrl, path) : '',
    };
  });
}

export function partnershipDetailModel(input: {
  metaAdIds?: readonly string[] | null;
  adCode?: string | null;
  files?: readonly {
    id?: string | null;
    file_name?: string | null;
    file_url?: string | null;
    media_format?: string | null;
    file_type?: string | null;
  }[];
  liveAds?: readonly { ad_id: string; ad_name?: string | null; thumbnail_url?: string | null }[];
  storageBaseUrl?: string;
}): PartnershipDetailModel {
  const ads = partnershipAdTiles(input.metaAdIds, input.liveAds || []);
  const files = partnershipFileTiles(input.files || [], input.storageBaseUrl || '');
  const adCode = (input.adCode || '').trim() || null;
  return {
    ads,
    files,
    adCode,
    empty: ads.length === 0 && files.length === 0 && !adCode,
  };
}

/** PostgREST returns at most this many rows unless the caller pages. */
export const LIVE_AD_PAGE_SIZE = 1000;

/**
 * Read every page. A full page is not the end of the table.
 * Stops when a page comes back short. A run that never shortens is an error,
 * so a cap cannot hide the rest of the ads.
 */
export async function collectPagedRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = LIVE_AD_PAGE_SIZE,
): Promise<{ rows: T[]; error: string | null }> {
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    return { rows: [], error: 'Page size must be a positive whole number' };
  }
  const rows: T[] = [];
  let from = 0;
  for (let page = 0; page < 100; page += 1) {
    const result = await fetchPage(from, from + pageSize - 1);
    if (result.error) return { rows, error: result.error.message };
    const batch = result.data || [];
    rows.push(...batch);
    if (batch.length < pageSize) return { rows, error: null };
    from += pageSize;
  }
  return { rows, error: 'Live ad pages did not end' };
}

/** One row per ad id for a brand. A flexible ad has several asset rows. */
export function uniqueLiveAds(brandId: string, ads: readonly PartnershipLiveAd[]): PartnershipLiveAd[] {
  const byId = new Map<string, PartnershipLiveAd>();
  for (const ad of ads) {
    if (ad.brand_id !== brandId || !ad.ad_id) continue;
    const existing = byId.get(ad.ad_id);
    if (!existing || (!(existing.ad_name || '').trim() && (ad.ad_name || '').trim())) {
      byId.set(ad.ad_id, ad);
    }
  }
  return Array.from(byId.values()).sort((a, b) => (a.ad_name || a.ad_id).localeCompare(b.ad_name || b.ad_id));
}

export const PARTNERSHIP_NAV_ROLES = ['admin', 'founder', 'strategist'] as const;

/** Same roles as the Partnerships item. The parent dropdown lists these two. */
export const PARTNERSHIP_NAV_CHILDREN = [
  { label: 'Partner Ad Uploader', href: '/partnerships/new' },
  { label: 'Creator Usage Rights Tracker', href: '/partnerships' },
] as const;

/**
 * Suggestions only. Nothing here writes meta_ad_ids.
 * An ad matches when its name starts with one of this row's file stems.
 * Ids already stored on the submission are left out, so one link does not hide the rest.
 */
export function suggestPartnershipAds(
  brandId: string,
  fileNames: readonly string[],
  ads: readonly PartnershipLiveAd[],
  linkedIds: readonly string[] = [],
): PartnershipLiveAd[] {
  const stems = Array.from(new Set(fileNames.map((name) => fileStem(name).trim()).filter(Boolean)));
  if (!brandId || stems.length === 0) return [];
  const linked = new Set(linkedIds.map((id) => id.trim()).filter(Boolean));
  return uniqueLiveAds(brandId, ads).filter((ad) =>
    !linked.has(ad.ad_id) && stems.some((stem) => adNameMatchesFileStem(ad.ad_name || '', stem)),
  );
}

/** Append ids. Ids already stored stay, and a repeat is kept once. */
export function appendMetaAdIds(existing: readonly string[], add: readonly string[]): string[] {
  const seen = new Set<string>();
  const next: string[] = [];
  for (const id of [...existing, ...add]) {
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    next.push(trimmed);
  }
  return next;
}

/**
 * Postgres text[] literal. postgrest-js 2.101.1 turns a JS array into `eq.a,b`
 * with no braces, which Postgres rejects. Callers pass this string to
 * `.filter(column, 'eq', literal)` instead of `.eq(column, array)`.
 * An empty list is `{}`. Quotes and backslashes inside a value are escaped.
 */
export function toPgTextArray(values: readonly string[]): string {
  if (values.length === 0) return '{}';
  const quoted = values.map((value) => {
    const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `"${escaped}"`;
  });
  return `{${quoted.join(',')}}`;
}

/** Remove one id. The others stay. */
export function removeMetaAdId(existing: readonly string[], removeId: string): string[] {
  const target = removeId.trim();
  return existing.map((id) => id.trim()).filter((id) => id && id !== target);
}

/**
 * Read the stored ids, apply the change, and write only if that stored value
 * is still there. A lost write retries against the newer row, so two clicks
 * cannot replace each other's ids.
 */
export async function commitMetaAdIds(input: {
  read: () => Promise<{ ids: string[] | null; error: string | null }>;
  writeIfUnchanged: (seen: string[] | null, next: string[]) => Promise<{ wrote: boolean; error: string | null }>;
  change: (current: string[]) => string[];
  attempts?: number;
}): Promise<{ ids: string[]; error: string | null }> {
  const attempts = input.attempts ?? 5;
  let last: string[] = [];
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const read = await input.read();
    if (read.error) return { ids: read.ids || [], error: read.error };
    last = read.ids || [];
    const next = input.change(last);
    const write = await input.writeIfUnchanged(read.ids, next);
    if (write.error) return { ids: last, error: write.error };
    if (write.wrote) return { ids: next, error: null };
  }
  return { ids: last, error: 'The ad links changed while saving. Try again.' };
}

/** Status for the usage-rights table. Derived from the end date, not from Meta. */
export type UsageRightsStatus = 'Expiring soon' | 'Active' | 'Expired' | 'Perpetual' | 'No end date';

const USAGE_RIGHTS_RANK: Record<UsageRightsStatus, number> = {
  'Expiring soon': 0,
  Active: 1,
  Perpetual: 2,
  'No end date': 3,
  Expired: 4,
};

/** Calendar day in America/Chicago, YYYY-MM-DD. */
export function chicagoToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function calendarDayNumber(iso: string): number | null {
  const day = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [year, month, date] = day.split('-').map(Number);
  return Math.round(Date.UTC(year, month - 1, date) / 86_400_000);
}

/**
 * Days from today until the rights end. Null when the row is perpetual
 * or has no end date. Negative when the end date has passed.
 */
export function usageRightsDaysLeft(
  today: string,
  row: { usage_end_date?: string | null; usage_perpetual?: boolean | null },
): number | null {
  if (row.usage_perpetual) return null;
  const end = calendarDayNumber(row.usage_end_date || '');
  const start = calendarDayNumber(today);
  if (end === null || start === null) return null;
  return end - start;
}

export function usageRightsStatus(
  today: string,
  row: { usage_end_date?: string | null; usage_perpetual?: boolean | null },
): UsageRightsStatus {
  if (row.usage_perpetual) return 'Perpetual';
  const days = usageRightsDaysLeft(today, row);
  if (days === null) return 'No end date';
  if (days < 0) return 'Expired';
  if (days <= 30) return 'Expiring soon';
  return 'Active';
}

export function usageRightsStartText(value: string | null | undefined): string {
  const day = (value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '—';
}

export function usageRightsEndText(row: {
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}): string {
  if (row.usage_perpetual) return 'Perpetual';
  return usageRightsStartText(row.usage_end_date);
}

/**
 * Same rule as POST /api/submissions/usage-task: an admin, the uploader,
 * or someone whose brand matches the submission.
 */
export function canEditPartnershipUsageEnd(
  viewer: { role?: string | null; userId?: string | null; brandId?: string | null },
  row: { userId?: string | null; brandId?: string | null },
): boolean {
  if (viewer.role === 'admin') return true;
  if (viewer.userId && row.userId && viewer.userId === row.userId) return true;
  if (viewer.brandId && row.brandId && viewer.brandId === row.brandId) return true;
  return false;
}

export type RightsEndSave =
  | { ok: true; usage_end_date: string | null; clearPerpetual: boolean }
  | { ok: false; error: string };

/** What the rights-end cell does with the usage-task response. */
export function usageEndSaveDecision(input: {
  ok: boolean;
  saved?: boolean;
  notion?: string | null;
}): 'revert' | 'keep' | 'notion-failed' {
  if (!input.ok || input.saved !== true) return 'revert';
  if (input.notion === 'failed') return 'notion-failed';
  return 'keep';
}

/**
 * Map the rights-end date input onto the usage-task write.
 * A past date is allowed. Empty clears the date and leaves perpetual alone.
 * A date on a perpetual row turns perpetual off. Agreement length is not changed.
 * An end before the start is rejected.
 */
export function rightsEndSave(input: {
  value: string;
  usageStartDate?: string | null;
  usagePerpetual?: boolean | null;
}): RightsEndSave {
  const trimmed = input.value.trim();
  if (!trimmed) return { ok: true, usage_end_date: null, clearPerpetual: false };
  const day = trimmed.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: 'Rights end must be a date' };
  const start = (input.usageStartDate || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(start) && day < start) {
    return { ok: false, error: 'Rights end is before the start date' };
  }
  return {
    ok: true,
    usage_end_date: day,
    clearPerpetual: !!input.usagePerpetual,
  };
}

/**
 * Main table vs the Expired section. Status is the existing usage-rights rule.
 * Each side keeps the same sort.
 */
export function splitUsageRights<T extends {
  creatorHandle?: string | null;
  creatorName?: string | null;
  brandName?: string | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}>(rows: readonly T[], today: string): { current: T[]; expired: T[] } {
  const current: T[] = [];
  const expired: T[] = [];
  for (const row of rows) {
    if (usageRightsStatus(today, row) === 'Expired') expired.push(row);
    else current.push(row);
  }
  return {
    current: sortUsageRights(current, today),
    expired: sortUsageRights(expired, today),
  };
}

/**
 * Expiring soon first (fewest days left), then Active by days left,
 * then Perpetual and No end date, then Expired.
 */
export function sortUsageRights<T extends {
  creatorHandle?: string | null;
  creatorName?: string | null;
  brandName?: string | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}>(rows: readonly T[], today: string): T[] {
  return rows.slice().sort((a, b) => {
    const statusA = usageRightsStatus(today, a);
    const statusB = usageRightsStatus(today, b);
    if (USAGE_RIGHTS_RANK[statusA] !== USAGE_RIGHTS_RANK[statusB]) {
      return USAGE_RIGHTS_RANK[statusA] - USAGE_RIGHTS_RANK[statusB];
    }
    const daysA = usageRightsDaysLeft(today, a);
    const daysB = usageRightsDaysLeft(today, b);
    if (daysA !== null && daysB !== null && daysA !== daysB) return daysA - daysB;
    const nameA = partnershipCreatorLabel(a.creatorHandle, a.creatorName);
    const nameB = partnershipCreatorLabel(b.creatorHandle, b.creatorName);
    if (nameA !== nameB) return nameA < nameB ? -1 : 1;
    const brandA = a.brandName || '';
    const brandB = b.brandName || '';
    return brandA < brandB ? -1 : brandA > brandB ? 1 : 0;
  });
}

export interface PartnerAdRef {
  brandId: string;
  adId: string;
  handle: string | null;
}

function partnerKey(brandId: string, handle: string): string {
  return `${brandId}:${handle}`;
}

/** Match key: ignore @, case, and underscores or dots at either end. `jessclarke_` matches `jessclarke`. */
export function partnerHandleKey(value: string | null | undefined): string {
  return normalizeCreatorHandle(value).replace(/^[_.]+|[_.]+$/g, '');
}

function submissionHandle(row: { creatorHandle?: string | null; creatorName?: string | null }): string {
  return partnerHandleKey(row.creatorHandle) || partnerHandleKey(row.creatorName);
}

/**
 * Flagged partner ads join an uploader row when the handle matches.
 * Everyone else is one unmatched creator per brand.
 */
export function groupPartnerAds<T extends { id: string; brandId: string; creatorHandle?: string | null; creatorName?: string | null }>(input: {
  ads: readonly PartnerAdRef[];
  submissions: readonly T[];
}): { attachments: Array<{ submissionId: string; adIds: string[] }>; unmatched: Array<{ brandId: string; handle: string; adIds: string[] }> } {
  const byKey = new Map<string, T[]>();
  for (const row of input.submissions) {
    const handle = submissionHandle(row);
    if (!handle) continue;
    const key = partnerKey(row.brandId, handle);
    const list = byKey.get(key) || [];
    list.push(row);
    byKey.set(key, list);
  }
  const attached = new Map<string, string[]>();
  const loose = new Map<string, { brandId: string; handle: string; adIds: string[] }>();
  for (const ad of input.ads) {
    const handle = partnerHandleKey(ad.handle);
    const adId = ad.adId.trim();
    if (!handle || !adId) continue;
    const matches = byKey.get(partnerKey(ad.brandId, handle)) || [];
    if (matches.length > 0) {
      for (const row of matches) {
        const ids = attached.get(row.id) || [];
        if (!ids.includes(adId)) ids.push(adId);
        attached.set(row.id, ids);
      }
      continue;
    }
    const key = partnerKey(ad.brandId, handle);
    const group = loose.get(key) || { brandId: ad.brandId, handle, adIds: [] };
    if (!group.adIds.includes(adId)) group.adIds.push(adId);
    loose.set(key, group);
  }
  return {
    attachments: Array.from(attached.entries()).map(([submissionId, adIds]) => ({ submissionId, adIds })),
    unmatched: Array.from(loose.values()),
  };
}

/** The submissions row created the first time a discovered partner gets an end date. */
export function partnerSubmissionInsert(input: {
  userId: string;
  brandId: string;
  batchName: string;
  handle: string;
  adIds: readonly string[];
}): {
  brand_id: string;
  user_id: string;
  batch_name: string;
  creator_name: string;
  creator_social_handle: string;
  is_whitelist: true;
  meta_ad_ids: string[];
  file_count: number;
  drive_sync_status: 'skipped';
  creative_type: 'other';
  landing_page_url: string;
  notes: string;
} {
  const handle = normalizeCreatorHandle(input.handle);
  const adIds = Array.from(new Set(input.adIds.map((id) => id.trim()).filter(Boolean)));
  return {
    brand_id: input.brandId,
    user_id: input.userId,
    batch_name: input.batchName,
    creator_name: handle,
    creator_social_handle: handle,
    is_whitelist: true,
    meta_ad_ids: adIds,
    file_count: 0,
    drive_sync_status: 'skipped',
    creative_type: 'other',
    landing_page_url: '',
    notes: '',
  };
}
