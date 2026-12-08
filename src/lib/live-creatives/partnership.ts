// Partnership ads are Meta branded-content creatives, not a guess from the ad name.
// The hourly sync and the one-time backfill both use these helpers.

import { normalizeCreatorHandle } from '@/lib/partnership-approval';
import { partnerHandleKey } from '@/lib/partnerships';
import { graphBase } from '@/lib/live-creatives/graph';

const COPY_SUFFIX = /\s*-\s*\(\d+\)\s*$/;
const DATE_SUFFIX = /[_\-\s]\d{1,2}-\d{1,2}-\d{2,4}\s*$/i;
const TRYBE_SUFFIX = /_trybe=[a-z0-9]+$/i;
const MARKER = /_(?:whitelist(?:ing)?|partnership)(?=_|$)/i;
const VID_SEGMENT = /_vid_/i;

export interface PartnershipSignal {
  isPartnership: boolean;
  creatorIgUserId: string | null;
  handleFromName: string | null;
}

export interface PartnershipColumns {
  is_partnership_ad: boolean;
  creator_ig_user_id: string | null;
  creator_handle: string | null;
  creator_handle_source: 'instagram' | 'ad_name' | null;
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function textId(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value === 'string' && value.trim()) return value.trim();
  return null;
}

/**
 * Handle written into an ad name. Strips a trailing date, copy suffix, and trybe
 * id, then cuts at `_whitelist`, `_whitelisting`, `_partnership`, or `_VID_`.
 * A remaining mixed-case first token (`AmandaPandaPaige_HYALURONIC-…`) is the
 * handle. An all-caps name (`NITSAN_RAITER`) stays whole.
 */
export function creatorHandleFromAdName(adName: string | null | undefined): string | null {
  let value = (adName || '').trim();
  if (!value) return null;
  for (let i = 0; i < 4; i += 1) {
    const next = value.replace(COPY_SUFFIX, '').replace(DATE_SUFFIX, '').replace(TRYBE_SUFFIX, '').trim();
    if (next === value) break;
    value = next;
  }
  const marker = value.search(MARKER);
  if (marker > 0) value = value.slice(0, marker);
  const vid = value.search(VID_SEGMENT);
  if (vid > 0) value = value.slice(0, vid);
  const first = value.split('_')[0] || '';
  if (first && first.length < value.length && /[a-z]/.test(first)) value = first;
  const handle = normalizeCreatorHandle(value);
  return handle || null;
}

/** True only when Meta sent an Instagram sponsor id or a Facebook sponsor page id. */
export function partnershipFromCreative(
  creative: Record<string, unknown> | null | undefined,
  adName?: string | null,
): PartnershipSignal {
  const instagram = record(creative?.instagram_branded_content);
  const facebook = record(creative?.facebook_branded_content);
  const sponsorIg = textId(instagram?.sponsor_id);
  const sponsorPage = textId(facebook?.sponsor_page_id);
  const isPartnership = !!(sponsorIg || sponsorPage);
  const story = record(creative?.object_story_spec);
  return {
    isPartnership,
    creatorIgUserId: isPartnership ? textId(story?.instagram_user_id) : null,
    handleFromName: isPartnership ? creatorHandleFromAdName(adName) : null,
  };
}

export function partnershipColumns(
  signal: PartnershipSignal,
  igUsername: string | null,
): PartnershipColumns {
  if (!signal.isPartnership) {
    return {
      is_partnership_ad: false,
      creator_ig_user_id: null,
      creator_handle: null,
      creator_handle_source: null,
    };
  }
  const fromIg = normalizeCreatorHandle(igUsername);
  if (fromIg) {
    return {
      is_partnership_ad: true,
      creator_ig_user_id: signal.creatorIgUserId,
      creator_handle: fromIg,
      creator_handle_source: 'instagram',
    };
  }
  if (signal.handleFromName) {
    return {
      is_partnership_ad: true,
      creator_ig_user_id: signal.creatorIgUserId,
      creator_handle: signal.handleFromName,
      creator_handle_source: 'ad_name',
    };
  }
  return {
    is_partnership_ad: true,
    creator_ig_user_id: signal.creatorIgUserId,
    creator_handle: null,
    creator_handle_source: null,
  };
}

/** Stored Trybe ads put `trybe=` in the name. No other Trybe spelling is in live_creatives. */
export function isTrybeAdName(adName: string | null | undefined): boolean {
  return /trybe\s*=/i.test(adName || '');
}

/** Partner naming is a handle, then `_whitelist` or `_WHITELISTING` (also `whitelist-2`). */
export function adNameUsesPartnerConvention(adName: string | null | undefined): boolean {
  return /_whitelist/i.test(adName || '');
}

function accountToken(value: string | null | undefined): string {
  return normalizeCreatorHandle(value).replace(/[^a-z0-9]/g, '');
}

/** The creator handle is the brand's own account name or slug. */
export function isBrandOwnPartner(input: {
  handle?: string | null;
  brandName?: string | null;
  brandSlug?: string | null;
}): boolean {
  const handle = accountToken(input.handle);
  if (!handle) return false;
  const own = [accountToken(input.brandName), accountToken(input.brandSlug)].filter(Boolean);
  return own.includes(handle);
}

function knownUploaderHandle(input: {
  brandId?: string | null;
  handle: string;
  existingRows?: readonly {
    brandId: string;
    creatorHandle?: string | null;
    creatorName?: string | null;
  }[];
}): boolean {
  const key = partnerHandleKey(input.handle);
  const brandId = (input.brandId || '').trim();
  if (!key || !brandId) return false;
  return (input.existingRows || []).some((row) => {
    if (row.brandId !== brandId) return false;
    const theirs = partnerHandleKey(row.creatorHandle) || partnerHandleKey(row.creatorName);
    return theirs === key;
  });
}

/**
 * Handle the tracker should show for one flagged ad.
 * Trybe ads and the brand's own account are dropped.
 * An Instagram username is kept. An ad-name handle is kept for the whitelist
 * convention, or when that handle already belongs to an uploader row on the same brand.
 * The second case only attaches. It does not create a row.
 */
export function surfacePartnerCreator(input: {
  adName?: string | null;
  creatorHandle?: string | null;
  creatorHandleSource?: 'instagram' | 'ad_name' | string | null;
  brandId?: string | null;
  brandName?: string | null;
  brandSlug?: string | null;
  existingRows?: readonly {
    brandId: string;
    creatorHandle?: string | null;
    creatorName?: string | null;
  }[];
}): string | null {
  if (isTrybeAdName(input.adName)) return null;
  const handle = normalizeCreatorHandle(input.creatorHandle);
  if (!handle) return null;
  if (isBrandOwnPartner({ ...input, handle })) return null;
  if (input.creatorHandleSource === 'instagram') return handle;
  if (adNameUsesPartnerConvention(input.adName)) return handle;
  if (knownUploaderHandle({ brandId: input.brandId, handle, existingRows: input.existingRows })) return handle;
  return null;
}

/** One Graph read per creator id. A failure stores null so the ad-name handle is used. */
export async function lookupInstagramUsernames(
  ids: readonly string[],
  graph: (url: string, token: string) => Promise<unknown>,
  token: string,
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>();
  for (const id of ids) {
    const key = id.trim();
    if (!key || map.has(key)) continue;
    try {
      const body = await graph(`${graphBase()}/${encodeURIComponent(key)}?fields=username`, token) as { username?: unknown };
      const name = typeof body?.username === 'string' ? body.username.trim() : '';
      map.set(key, name || null);
    } catch {
      map.set(key, null);
    }
  }
  return map;
}
