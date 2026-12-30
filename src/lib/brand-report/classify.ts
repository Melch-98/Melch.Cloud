import { isTrybeAdName, adNameUsesPartnerConvention, creatorHandleFromAdName } from '@/lib/live-creatives/partnership';
import { resolveAdProduct, type CatalogProduct } from '@/lib/brand-report/product-resolve';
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

export function splitCamelName(value: string): string {
  const spaced = value
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .trim();
  const parts = spaced.split(/\s+/).filter(Boolean);
  const words: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const gluedAnd = part.match(/^(\p{L}{3,})and$/iu);
    if (gluedAnd && parts[i + 1]) {
      words.push(titleWord(gluedAnd[1]), 'and');
      continue;
    }
    words.push(titleWord(part));
  }
  return words.join(' ');
}

function titleWord(part: string): string {
  if (!part) return part;
  if (part === 'and') return 'and';
  return part.charAt(0).toUpperCase() + part.slice(1);
}

function titleCaseHandle(handle: string): string {
  return splitCamelName(handle);
}

function compactName(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** A stored creator name is usable when it is not just the lowercased handle. */
export function looksLikeDisplayName(name: string, handle: string | null): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (/\s/.test(trimmed)) return true;
  if (/\p{Ll}\p{Lu}/u.test(trimmed)) return true;
  if (handle && compactName(trimmed) === compactName(handle)) return false;
  return trimmed !== trimmed.toLowerCase();
}

export function creatorNameFromAd(adName: string): string | null {
  const prefix = ((adName || '').split('_')[0] || '').trim();
  if (!prefix) return null;
  if (/\p{Ll}\p{Lu}/u.test(prefix) || /\s/.test(prefix)) return splitCamelName(prefix);
  return null;
}

export function trybeSubmissionId(adName: string): string | null {
  const match = /trybe=([^\s_]+)/i.exec(adName || '');
  return match?.[1] || null;
}

const SHORT_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);

export function humanizeProductLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return trimmed;
  const letters = trimmed.replace(/[^A-Za-z]/g, '');
  const shouting = letters.length > 0 && letters === letters.toUpperCase();
  const words = trimmed.split(/(\s+|[&/])/);
  return words.map((word, index) => {
    if (!/[A-Za-z]/.test(word)) return word;
    const lower = word.toLowerCase();
    if (word.length === 2 && !SHORT_WORDS.has(lower) && (shouting || word === titleWord(lower))) {
      return word.toUpperCase();
    }
    if (!shouting) return word;
    if (index > 0 && SHORT_WORDS.has(lower)) return lower;
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join('');
}

function pageNameFromPath(raw: string): string {
  const withoutHost = raw.replace(/^https?:\/\//i, '').replace(/^[^/]+\.[^/]+\//, '');
  const path = withoutHost.replace(/^\/+/, '');
  const segment = path.split('/').filter(Boolean).pop() || path;
  if (!segment || segment === 'unknown') return 'Unknown';
  const titled = segment
    .replace(/[-_]+/g, ' ')
    .replace(/\bnew years\b/i, "New Year's")
    .split(/\s+/)
    .filter(Boolean)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (lower === "new year's") return "New Year's";
      if (index > 0 && SHORT_WORDS.has(lower)) return lower;
      if (word.length === 2 && !SHORT_WORDS.has(lower)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
  return `${titled} page`;
}

export function reportProductLabel(input: {
  productKind: string | null | undefined;
  productKey: string | null | undefined;
  productLabel: string | null | undefined;
}): { key: string; label: string; realProduct: boolean } {
  const kind = (input.productKind || '').trim();
  const key = (input.productKey || '').trim();
  const raw = (input.productLabel || '').trim();
  if (!raw || /^unknown$/i.test(raw) || kind === 'none' || /^no landing page$/i.test(raw)) {
    return { key: key || 'unspecified', label: 'Unknown', realProduct: false };
  }
  if (kind === 'product' || key.startsWith('product:')) {
    return { key: key || raw, label: humanizeProductLabel(raw), realProduct: true };
  }
  if (kind === 'homepage' || /^homepage$/i.test(raw)) {
    return { key: key || 'homepage', label: 'Homepage', realProduct: false };
  }
  if (kind === 'shop_all' || /^shop all$/i.test(raw)) {
    return { key: key || 'shop_all', label: 'Shop All', realProduct: false };
  }
  if (kind === 'collection' || /^collection:/i.test(raw) || key.startsWith('collection:')) {
    const name = humanizeProductLabel(raw.replace(/^Collection:\s*/i, ''));
    return { key: key || raw, label: `${name} collection`, realProduct: false };
  }
  if (kind === 'other' || /^other:/i.test(raw) || key.startsWith('other:') || key.startsWith('landing:')) {
    const path = raw.replace(/^Other:\s*/i, '').replace(/^Landing page:\s*/i, '');
    return { key: key || raw, label: pageNameFromPath(path), realProduct: false };
  }
  if (/^landing page:/i.test(raw)) {
    const rest = raw.replace(/^Landing page:\s*/i, '');
    if (!rest || /^unknown$/i.test(rest)) return { key: key || 'unspecified', label: 'Unknown', realProduct: false };
    return { key: key || raw, label: reportProductLabel({ productKind: null, productKey: key, productLabel: rest }).label, realProduct: false };
  }
  return { key: key || raw, label: humanizeProductLabel(raw), realProduct: kind === 'product' };
}

export function submissionHandleIndex(submissions: SubmissionMeta[]): Map<string, SubmissionMeta> {
  const map = new Map<string, SubmissionMeta>();
  for (const row of submissions) {
    const handle = normalizeCreatorHandle(row.creatorHandle);
    if (handle && !map.has(handle)) map.set(handle, row);
  }
  return map;
}

export function creatorIdentity(input: {
  adName: string;
  creative?: CreativeMeta | null;
  submission?: SubmissionMeta | null;
}): { key: string; name: string; handle: string | null } {
  const submissionName = (input.submission?.creatorName || '').trim();
  const submissionHandle = normalizeCreatorHandle(input.submission?.creatorHandle || '');
  const stored = normalizeCreatorHandle(input.creative?.creatorHandle || '');
  const fromName = creatorHandleFromAdName(input.adName) || firstTokenHandle(input.adName);
  const handle = submissionHandle || stored || fromName || null;
  const fromAd = creatorNameFromAd(input.adName) || creatorNameFromAd(input.creative?.adName || '');
  const name = looksLikeDisplayName(submissionName, handle)
    ? submissionName
    : fromAd || (handle ? titleCaseHandle(handle) : '');
  if (name || handle) {
    return { key: (handle || name).toLowerCase(), name: name || 'Unnamed creator', handle };
  }
  return { key: `ad:${input.adName || 'unknown'}`, name: 'Unnamed creator', handle: null };
}

export function reportProduct(
  creative: CreativeMeta | null,
  submission: SubmissionMeta | null,
): { key: string; label: string } {
  const card = (creative?.cardProducts || []).find((item) => item.productKind === 'product' && item.productLabel);
  if (creative?.productKind === 'product' && (creative.productLabel || creative.productKey)) {
    const labeled = reportProductLabel({
      productKind: 'product',
      productKey: creative.productKey,
      productLabel: creative.productLabel || creative.productKey,
    });
    return { key: labeled.key, label: labeled.label };
  }
  if (card) {
    return {
      key: card.productKey || card.productLabel,
      label: humanizeProductLabel(card.productLabel),
    };
  }
  const landing = reportProductLabel({
    productKind: creative?.productKind,
    productKey: creative?.productKey,
    productLabel: creative?.productLabel,
  });
  if ((creative?.productLabel || '').trim() || creative?.productKind) {
    return { key: landing.key.startsWith('product:') ? landing.key : `landing:${landing.key}`, label: landing.label };
  }
  if ((submission?.productName || '').trim()) {
    const labeled = reportProductLabel({
      productKind: null,
      productKey: `submission:${submission?.productName}`,
      productLabel: submission!.productName.trim(),
    });
    return { key: labeled.key, label: labeled.label };
  }
  return { key: 'unspecified', label: 'Unknown' };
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
  catalog?: CatalogProduct[];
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
      productKind: current.productKind || row.productKind,
      manualProductKey: current.manualProductKey || row.manualProductKey,
      manualProductLabel: current.manualProductLabel || row.manualProductLabel,
      manualProductKind: current.manualProductKind || row.manualProductKind,
      cardProducts: current.cardProducts.length ? current.cardProducts : row.cardProducts,
      thumbnailUrl: current.thumbnailUrl || row.thumbnailUrl,
      isPartnershipAd: current.isPartnershipAd || row.isPartnershipAd,
      creatorHandle: current.creatorHandle || row.creatorHandle,
    });
  }
  const submissions = submissionAdIndex(input.submissions);
  const submissionsByHandle = submissionHandleIndex(input.submissions);
  const totals = new Map<string, ClassifiedAd>();

  for (const day of input.days) {
    const creative = creativeByAd.get(day.adId) || null;
    const adName = day.adName || creative?.adName || '';
    const handleGuess = normalizeCreatorHandle(creative?.creatorHandle || '') || creatorHandleFromAdName(adName) || '';
    const submission = submissions.get(day.adId) || (handleGuess ? submissionsByHandle.get(handleGuess) : null) || null;
    const classified = classifyGroup({ adName, creative, submission });
    const creator = creatorIdentity({ adName, creative, submission });
    const product = resolveAdProduct({
      adId: day.adId,
      adName,
      creative,
      submission,
      catalog: input.catalog || [],
    });
    const productLabel = product.label;
    const productKey = product.key;
    const realProduct = product.realProduct;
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
        realProduct,
        productSource: product.source,
        productConfidence: product.confidence,
        productEvidence: product.evidence,
        productShares: product.shares,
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
    if (creatorNameFromAd(adName) && !creatorNameFromAd(existing.adName)) {
      existing.creatorName = creator.name;
      existing.adName = adName;
    }
  }

  return Array.from(totals.values()).filter((ad) => ad.spend > 0 || ad.impressions > 0 || ad.purchases > 0);
}
