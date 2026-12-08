import { approvalStatusLabel, normalizeCreatorHandle } from '@/lib/partnership-approval';
import { shiftIsoDate } from '@/lib/usage-end-date';

/**
 * Partnership batches are submissions with is_whitelist set.
 * They keep the same new / building / ready / launched lifecycle and are
 * listed on /partnerships instead of the Creative Queue columns.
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

/** Creative Queue columns omit partnership batches. The count stays beside them. */
export function splitCreativeQueue<T extends { is_whitelist?: boolean | null }>(rows: readonly T[]): {
  queue: T[];
  partnerships: T[];
} {
  const queue: T[] = [];
  const partnerships: T[] = [];
  for (const row of rows) {
    if (isPartnershipBatch(row)) partnerships.push(row);
    else queue.push(row);
  }
  return { queue, partnerships };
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

/** A code-only batch has nothing to zip. Download stays hidden. */
export function hidesPartnershipDownload(row: {
  file_count?: number | null;
  partnership_delivery?: string | null;
}): boolean {
  if (row.partnership_delivery === 'ad_code') return true;
  return (row.file_count ?? 0) <= 0;
}

/**
 * What the Partnerships page prints for the end of usage.
 * Perpetual is only the explicit flag. A null end date is left blank:
 * no prompt, and it is not treated as perpetual.
 */
export function usageEndLabel(row: {
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}): string | null {
  if (row.usage_perpetual === true) return 'Perpetual';
  const day = (row.usage_end_date || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  return null;
}

/**
 * Expiry view, in-app notices, and the hourly notice pass skip a batch
 * with no end date. That includes perpetual (the date is cleared) and the
 * older whitelist rows whose end date was never set.
 */
export function includedInExpiry(row: {
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}): boolean {
  if (row.usage_perpetual === true) return false;
  return usageEndLabel(row) !== null;
}

export type ExpiryGroup = 'today' | '1d' | '7d' | 'later' | 'expired';

export const EXPIRY_GROUP_ORDER: ExpiryGroup[] = ['today', '1d', '7d', 'later', 'expired'];

export const EXPIRY_GROUP_LABEL: Record<ExpiryGroup, string> = {
  today: 'Today',
  '1d': 'In 1 day',
  '7d': 'Within 7 days',
  later: 'Later',
  expired: 'Expired',
};

const STATUS_ORDER = ['new', 'building', 'ready', 'launched'];

export interface PartnershipBrandSection<T> {
  brandId: string;
  brandName: string;
  rows: T[];
  count: number;
  expiringOrOverdue: number;
}

function endDay(row: { usage_end_date?: string | null }): string {
  return (row.usage_end_date || '').slice(0, 10);
}

/** Expired, due today, due tomorrow, or due within 7 days. */
export function isExpiringOrOverdue(
  today: string,
  row: { usage_end_date?: string | null; usage_perpetual?: boolean | null },
): boolean {
  const group = expiryGroup(today, row);
  return group === 'expired' || group === 'today' || group === '1d' || group === '7d';
}

/**
 * All-brands tracker. The brand with the earliest overdue or upcoming
 * stop date is first. Brands with nothing due soon follow, by name.
 */
export function groupPartnershipsByBrand<T extends {
  id: string;
  brand_id: string;
  brand_name: string;
  batch_status?: string | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}>(rows: readonly T[], today: string): PartnershipBrandSection<T>[] {
  const groups = new Map<string, PartnershipBrandSection<T>>();
  for (const row of rows) {
    const current = groups.get(row.brand_id) || {
      brandId: row.brand_id,
      brandName: row.brand_name,
      rows: [],
      count: 0,
      expiringOrOverdue: 0,
    };
    current.rows.push(row);
    current.count += 1;
    if (isExpiringOrOverdue(today, row)) current.expiringOrOverdue += 1;
    if (!current.brandName && row.brand_name) current.brandName = row.brand_name;
    groups.set(row.brand_id, current);
  }

  const urgency = (section: PartnershipBrandSection<T>): { rank: number; date: string } => {
    let overdue: string | null = null;
    let soon: string | null = null;
    for (const row of section.rows) {
      const group = expiryGroup(today, row);
      const day = endDay(row);
      if (group === 'expired' && (!overdue || day < overdue)) overdue = day;
      if ((group === 'today' || group === '1d' || group === '7d') && (!soon || day < soon)) soon = day;
    }
    if (overdue) return { rank: 0, date: overdue };
    if (soon) return { rank: 1, date: soon };
    return { rank: 2, date: '9999-99-99' };
  };

  return Array.from(groups.values())
    .map((section) => ({
      ...section,
      rows: section.rows.slice().sort((a, b) => {
        const ai = STATUS_ORDER.indexOf(a.batch_status || '');
        const bi = STATUS_ORDER.indexOf(b.batch_status || '');
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      }),
    }))
    .sort((a, b) => {
      const au = urgency(a);
      const bu = urgency(b);
      if (au.rank !== bu.rank) return au.rank - bu.rank;
      if (au.date !== bu.date) return au.date < bu.date ? -1 : 1;
      return a.brandName.localeCompare(b.brandName);
    });
}

/**
 * Items that should stay visible when brand sections are collapsed:
 * stopping within 7 days, already overdue, or carrying an unread notice.
 */
export function needsActionPartnerships<T extends {
  id: string;
  brand_name: string;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}>(rows: readonly T[], today: string, unreadIds: ReadonlySet<string>): T[] {
  return rows
    .filter((row) => isExpiringOrOverdue(today, row) || unreadIds.has(row.id))
    .slice()
    .sort((a, b) => {
      const ae = endDay(a) || '9999-99-99';
      const be = endDay(b) || '9999-99-99';
      if (ae !== be) return ae < be ? -1 : 1;
      return a.brand_name.localeCompare(b.brand_name);
    });
}

export type PartnershipTrackerTab = 'needs-action' | 'active' | 'ending' | 'ended' | 'approval';

export const PARTNERSHIP_TRACKER_TABS: PartnershipTrackerTab[] = [
  'needs-action',
  'active',
  'ending',
  'ended',
  'approval',
];

export function partnershipTrackerTab(value: string | null | undefined): PartnershipTrackerTab {
  if (value && (PARTNERSHIP_TRACKER_TABS as string[]).includes(value)) return value as PartnershipTrackerTab;
  return 'active';
}

interface TrackerRow {
  id: string;
  partnership_delivery?: string | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
  permission_accepted_on?: string | null;
  permission_status?: string | null;
  is_whitelist?: boolean | null;
  agreement_length_days?: number | null;
  brand_name: string;
  meta_ad_ids?: readonly string[] | null;
}

export function linkedMetaAdIds(row: { meta_ad_ids?: readonly string[] | null }): string[] {
  return (row.meta_ad_ids || []).map((id) => id.trim()).filter(Boolean);
}

/** Tracker and the uploader list both skip a brand once it is archived. */
export function partnershipBrandIsListed(brand: { archived_at?: string | null } | null | undefined): boolean {
  return !brand?.archived_at;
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

function isoDayCount(day: string): number | null {
  const text = day.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, date] = text.split('-').map(Number);
  return Date.UTC(year, month - 1, date) / 86_400_000;
}

/** Whole days from today to the stop date. Negative means the stop date has passed. */
export function daysUntilStop(
  today: string,
  row: { usage_end_date?: string | null; usage_perpetual?: boolean | null },
): number | null {
  if (row.usage_perpetual) return null;
  const end = isoDayCount(row.usage_end_date || '');
  const start = isoDayCount(today);
  if (end === null || start === null) return null;
  return end - start;
}

export function daysLeftLabel(
  today: string,
  row: { usage_end_date?: string | null; usage_perpetual?: boolean | null },
): string {
  if (row.usage_perpetual) return 'Perpetual';
  const days = daysUntilStop(today, row);
  if (days === null) return 'No end date';
  if (days === 0) return 'Due today';
  if (days === 1) return '1 day left';
  if (days > 1) return `${days} days left`;
  if (days === -1) return '1 day over';
  return `${-days} days over`;
}

export interface TrackerCardContent {
  handle: string;
  adName: string;
  usage: string;
  daysLeft: string;
  permission: string;
}

/** What the usage-rights card prints. Linking controls are not part of this. */
export function trackerCardContent(input: {
  creatorHandle: string | null;
  creatorName: string | null;
  fileNames: readonly string[];
  brandId: string;
  metaAdIds: readonly string[];
  liveAds: readonly PartnershipLiveAd[];
  usageStartDate: string | null;
  usageEndDate: string | null;
  usagePerpetual: boolean;
  permissionStatus: string | null;
  permissionAcceptedOn: string | null;
  today: string;
}): TrackerCardContent {
  const linked = linkedMetaAdIds({ meta_ad_ids: input.metaAdIds });
  const linkedNames = linkedPartnershipAdNames(input.brandId, linked, input.liveAds);
  const stems = Array.from(new Set(input.fileNames.map((name) => fileStem(name).trim()).filter(Boolean)));
  const adName = linked.length > 0
    ? (linkedNames.join(' · ') || linked.join(' · '))
    : (stems.join(' · ') || 'No file');
  const start = (input.usageStartDate || '').slice(0, 10);
  const end = (input.usageEndDate || '').slice(0, 10);
  let usage = 'No end date';
  if (input.usagePerpetual) usage = 'Perpetual';
  else if (start && end) usage = `${start} – ${end}`;
  else if (end) usage = end;
  else if (start) usage = start;
  const permission = approvalStatusLabel(input.permissionStatus, input.permissionAcceptedOn) || 'No permission status';
  return {
    handle: partnershipCreatorLabel(input.creatorHandle, input.creatorName),
    adName,
    usage,
    daysLeft: daysLeftLabel(input.today, {
      usage_end_date: input.usageEndDate,
      usage_perpetual: input.usagePerpetual,
    }),
    permission,
  };
}

/** Linked ad names from live_creatives. An id with no row falls back to the id. */
export function linkedPartnershipAdNames(
  brandId: string,
  adIds: readonly string[],
  ads: readonly PartnershipLiveAd[],
): string[] {
  const unique = uniqueLiveAds(brandId, ads);
  return adIds.map((id) => id.trim()).filter(Boolean).map((id) => {
    const hit = unique.find((ad) => ad.ad_id === id && (ad.ad_name || '').trim());
    return hit?.ad_name?.trim() || id;
  });
}

/**
 * Pending Meta approval: no accepted day, not APPROVED, no linked Meta ad,
 * and the stop date has not passed. Ad-code rows are not a special case.
 */
export function isAwaitingPartnershipApproval(row: {
  partnership_delivery?: string | null;
  permission_accepted_on?: string | null;
  permission_status?: string | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
  meta_ad_ids?: readonly string[] | null;
}, today: string): boolean {
  if ((row.permission_accepted_on || '').slice(0, 10)) return false;
  if ((row.permission_status || '').trim().toUpperCase() === 'APPROVED') return false;
  if (linkedMetaAdIds(row).length > 0) return false;
  if (expiryGroup(today, row) === 'expired') return false;
  return true;
}

/**
 * Tabs are views of the same rows. A row can sit in more than one tab:
 * an ending partnership is also in Needs action.
 */
export function rowsForPartnershipTab<T extends TrackerRow>(
  tab: PartnershipTrackerTab,
  rows: readonly T[],
  today: string,
  unreadIds: ReadonlySet<string>,
): T[] {
  if (tab === 'needs-action') return needsActionPartnerships(rows, today, unreadIds);
  if (tab === 'approval') return rows.filter((row) => isAwaitingPartnershipApproval(row, today));
  if (tab === 'ending') {
    return rows.filter((row) => {
      const group = expiryGroup(today, row);
      return group === 'today' || group === '1d' || group === '7d';
    });
  }
  if (tab === 'ended') {
    return rows.filter((row) => expiryGroup(today, row) === 'expired');
  }
  return rows.filter((row) => {
    const group = expiryGroup(today, row);
    return group !== 'expired' && group !== 'today' && group !== '1d' && group !== '7d';
  });
}

export function needsActionLabel(
  today: string,
  row: { usage_end_date?: string | null; usage_perpetual?: boolean | null },
  unread: boolean,
): string {
  const group = expiryGroup(today, row);
  if (group === 'expired') return 'Overdue';
  if (group === 'today') return 'Stops today';
  if (group === '1d') return 'Stops in 1 day';
  if (group === '7d') return 'Stops within 7 days';
  if (unread) return 'Notice due';
  return 'Needs action';
}

/** Null end dates and perpetual rows are left out of the expiry view. */
export function expiryGroup(
  today: string,
  row: { usage_end_date?: string | null; usage_perpetual?: boolean | null },
): ExpiryGroup | null {
  if (!includedInExpiry(row)) return null;
  const day = (row.usage_end_date || '').slice(0, 10);
  if (day < today) return 'expired';
  if (day === today) return 'today';
  if (day === shiftIsoDate(today, 1)) return '1d';
  if (day <= shiftIsoDate(today, 7)) return '7d';
  return 'later';
}

/**
 * Match linked Meta ad ids only. A creative with the same name and a
 * different id does not count.
 */
export function runningStatus(
  brandId: string,
  adIds: readonly string[],
  rows: readonly { brand_id: string; ad_id: string; last_active: string | null }[],
): string | null {
  const ids = adIds.map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) return null;
  const hits = rows.filter((row) => row.brand_id === brandId && ids.includes(row.ad_id) && row.last_active);
  if (hits.length === 0) return 'Not in last active sync';
  const latest = hits.map((row) => row.last_active as string).sort().at(-1) || '';
  return `Still running as of ${latest.slice(0, 10)}`;
}
