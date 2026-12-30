import { isTrybeAdName, adNameUsesPartnerConvention, creatorHandleFromAdName } from '@/lib/live-creatives/partnership';
import { normalizeCreatorHandle } from '@/lib/partnership-approval';
import type {
  ClassifiedAd,
  CreativeMeta,
  InsightDay,
  ReportFormat,
  ReportGroup,
  SubmissionMeta,
} from '@/lib/brand-report/types';

export const GROUP_FOOTNOTE =
  'Trybe is an ad whose name contains trybe=, the tag every launched Trybe submission gets. ' +
  'UGC is every other ad with a stored creator signal: a Meta partnership flag, a stored creator handle, ' +
  'a match to a partnership or creator submission on this brand, or an ad name that contains whitelist, partnership, or ugc. ' +
  'Everything else is the rest, including statics, designed brand content, and in-house creator videos that carry none of those markers.';

export function formatFromLive(format: string | null | undefined): ReportFormat {
  const value = (format || '').trim().toLowerCase();
  if (value === 'video') return 'video';
  if (value === 'image' || value === 'static') return 'static';
  if (value === 'carousel') return 'carousel';
  if (value === 'flexible') return 'flexible';
  if (value === 'catalog') return 'catalog';
  return 'unknown';
}

export function formatLabel(format: ReportFormat): string {
  if (format === 'video') return 'Video';
  if (format === 'static') return 'Static';
  if (format === 'carousel') return 'Carousel';
  if (format === 'flexible') return 'Flexible';
  if (format === 'catalog') return 'Catalog';
  return 'Unknown format';
}

function nameLooksUgc(adName: string): boolean {
  return adNameUsesPartnerConvention(adName) || /(?:^|[_\-\s])(?:ugc|partnership)(?:$|[_\-\s])/i.test(adName);
}

export function submissionAdIndex(submissions: SubmissionMeta[]): Map<string, SubmissionMeta> {
  const map = new Map<string, SubmissionMeta>();
  for (const row of submissions) {
    for (const adId of row.metaAdIds) {
      if (!adId) continue;
      if (!map.has(adId)) map.set(adId, row);
    }
  }
  return map;
}

export function classifyGroup(input: {
  adName: string;
  creative?: CreativeMeta | null;
  submission?: SubmissionMeta | null;
}): { group: ReportGroup; reason: string } {
  if (isTrybeAdName(input.adName) || isTrybeAdName(input.creative?.adName)) {
    return { group: 'trybe', reason: 'ad name contains trybe=' };
  }
  if (input.creative?.isPartnershipAd) {
    return { group: 'ugc', reason: 'Meta partnership flag' };
  }
  if ((input.creative?.creatorHandle || '').trim()) {
    return { group: 'ugc', reason: 'stored creator handle' };
  }
  if (input.submission && (input.submission.isWhitelist || input.submission.creatorName || input.submission.creatorHandle)) {
    return { group: 'ugc', reason: 'matched a creator or partnership submission' };
  }
  if (nameLooksUgc(input.adName) || nameLooksUgc(input.creative?.adName || '')) {
    return { group: 'ugc', reason: 'ad name uses a creator or whitelist marker' };
  }
  return { group: 'other', reason: 'no Trybe tag and no stored creator signal' };
}

function titleCaseHandle(handle: string): string {
  return handle
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function creatorIdentity(input: {
  adName: string;
  creative?: CreativeMeta | null;
  submission?: SubmissionMeta | null;
}): { key: string; name: string; handle: string | null } {
  const submissionName = (input.submission?.creatorName || '').trim();
  const submissionHandle = normalizeCreatorHandle(input.submission?.creatorHandle || '');
  if (submissionName || submissionHandle) {
    const handle = submissionHandle || null;
    const name = submissionName || titleCaseHandle(submissionHandle);
    return { key: (handle || name).toLowerCase(), name, handle };
  }
  const stored = normalizeCreatorHandle(input.creative?.creatorHandle || '');
  if (stored) {
    return { key: stored, name: titleCaseHandle(stored), handle: stored };
  }
  const fromName = creatorHandleFromAdName(input.adName) || firstTokenHandle(input.adName);
  if (fromName) {
    return { key: fromName, name: titleCaseHandle(fromName), handle: fromName };
  }
  return { key: `ad:${input.adName || 'unknown'}`, name: 'Unnamed creator', handle: null };
}

function firstTokenHandle(adName: string): string | null {
  const first = (adName || '').split('_')[0] || '';
  const handle = normalizeCreatorHandle(first);
  return handle && handle.length >= 3 ? handle : null;
}

export function rollupAds(input: {
  days: InsightDay[];
  creatives: CreativeMeta[];
  submissions: SubmissionMeta[];
}): ClassifiedAd[] {
  const creativeByAd = new Map<string, CreativeMeta>();
  for (const row of input.creatives) {
    const current = creativeByAd.get(row.adId);
    if (!current) {
      creativeByAd.set(row.adId, row);
      continue;
    }
    creativeByAd.set(row.adId, {
      ...current,
      adName: current.adName || row.adName,
      format: current.format || row.format,
      productKey: current.productKey || row.productKey,
      productLabel: current.productLabel || row.productLabel,
      thumbnailUrl: current.thumbnailUrl || row.thumbnailUrl,
      isPartnershipAd: current.isPartnershipAd || row.isPartnershipAd,
      creatorHandle: current.creatorHandle || row.creatorHandle,
    });
  }
  const submissions = submissionAdIndex(input.submissions);
  const totals = new Map<string, ClassifiedAd>();

  for (const day of input.days) {
    const creative = creativeByAd.get(day.adId) || null;
    const submission = submissions.get(day.adId) || null;
    const adName = day.adName || creative?.adName || '';
    const classified = classifyGroup({ adName, creative, submission });
    const creator = creatorIdentity({ adName, creative, submission });
    const productLabel = (creative?.productLabel || submission?.productName || '').trim() || 'Unspecified';
    const productKey = (creative?.productKey || productLabel).trim() || 'unspecified';
    const existing = totals.get(day.adId);
    if (!existing) {
      totals.set(day.adId, {
        adId: day.adId,
        adName,
        group: classified.group,
        groupReason: classified.reason,
        format: formatFromLive(creative?.format),
        productKey,
        productLabel,
        thumbnailUrl: creative?.thumbnailUrl || null,
        isPartnershipAd: Boolean(creative?.isPartnershipAd),
        creatorKey: creator.key,
        creatorName: creator.name,
        creatorHandle: creator.handle,
        spend: day.spend,
        impressions: day.impressions,
        outboundClicks: day.outboundClicks,
        purchases: day.purchases,
        purchaseValue: day.purchaseValue,
      });
      continue;
    }
    existing.spend += day.spend;
    existing.impressions += day.impressions;
    existing.outboundClicks += day.outboundClicks;
    existing.purchases += day.purchases;
    existing.purchaseValue += day.purchaseValue;
    if (!existing.adName && adName) existing.adName = adName;
  }

  return Array.from(totals.values()).filter((ad) => ad.spend > 0 || ad.impressions > 0 || ad.purchases > 0);
}
