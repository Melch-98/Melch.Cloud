import { shiftIsoDate } from '@/lib/usage-end-date';

/**
 * Account-level Instagram partnership permission checks.
 * The accepted day is the UTC day this app first sees APPROVED.
 * Meta's permission_created_time is stored separately and is not that day.
 */

export const REQUIRED_META_SCOPES = [
  'instagram_branded_content_ads_brand',
  'instagram_basic',
  'business_management',
  'pages_show_list',
  'pages_read_engagement',
] as const;

/** Shown when META_PARTNERSHIP_TOKEN is unset. The ads token is not used. */
export const PARTNERSHIP_TOKEN_UNSET = 'Partnership Meta token not set up yet';

export const CANT_READ_META = "Can't read Meta approvals";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ApprovalRow {
  id?: string;
  is_whitelist?: boolean | null;
  partnership_delivery?: string | null;
  creator_social_handle?: string | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
  agreement_length_days?: number | null;
  permission_accepted_on?: string | null;
  permission_status?: string | null;
  permission_accepted_source?: string | null;
  meta_permission_created_time?: string | null;
}

export interface MetaPermission {
  creator_username?: string | null;
  permission_status?: string | null;
  permission_created_time?: number | string | null;
}

export interface ApprovalPatch {
  permission_status: string | null;
  permission_accepted_on: string | null;
  permission_accepted_source?: 'meta' | 'manual' | null;
  meta_permission_created_time: string | null;
  usage_end_date: string | null;
  changed: boolean;
}

export function cantReadMessage(detail: string): string {
  const clean = detail.replace(/^Can't read Meta approvals\.?\s*/i, '').trim();
  if (!clean) return CANT_READ_META;
  return `${CANT_READ_META}. ${clean}`;
}

const INSTAGRAM_RESERVED = new Set([
  'p', 'reel', 'reels', 'stories', 'explore', 'tv', 'accounts', 'direct', 'about',
]);

/**
 * Username from an instagram.com profile URL.
 * Null when the text is not an Instagram URL.
 * Empty when the first path segment is a reserved page, not a creator.
 */
function instagramUsername(value: string): string | null {
  const match = value.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([^/?#\s]+)/i);
  if (!match) return null;
  let segment = match[1];
  try {
    segment = decodeURIComponent(segment);
  } catch {
    // Keep the raw path segment when it is not valid encoding.
  }
  segment = segment.replace(/^@+/, '').trim();
  if (!segment || INSTAGRAM_RESERVED.has(segment.toLowerCase())) return '';
  return segment;
}

/**
 * Trim, lowercase, and strip a leading @.
 * An instagram.com profile URL becomes the username.
 */
export function normalizeCreatorHandle(value: string | null | undefined): string {
  const text = (value || '').trim();
  if (!text) return '';
  const fromUrl = instagramUsername(text);
  const handle = fromUrl === null ? text : fromUrl;
  return handle.replace(/^@+/, '').trim().toLowerCase();
}

/** Empty is allowed. A filled value is a whole number of days from 1 to 3650. */
export function agreementLengthError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return 'Agreement length must be a whole number of days';
  const days = Number(trimmed);
  if (days < 1 || days > 3650) return 'Agreement length must be between 1 and 3650 days';
  return null;
}

export function parseAgreementLength(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (agreementLengthError(trimmed)) return null;
  return Number(trimmed);
}

function isoDay(value: string | null | undefined): string | null {
  const day = (value || '').slice(0, 10);
  return DATE.test(day) ? day : null;
}

function positiveLength(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  if (value < 1 || value > 3650) return null;
  return value;
}

/**
 * File partnerships with a stop date or an agreement length are polled.
 * Ad codes are not. A row with neither a date nor a length is not
 * (the older whitelist rows that were never given an end date).
 */
export function shouldPollPartnershipApproval(row: ApprovalRow): boolean {
  if (row.is_whitelist === false) return false;
  if (row.partnership_delivery === 'ad_code') return false;
  if (row.usage_perpetual) return false;
  if (row.partnership_delivery && row.partnership_delivery !== 'files') return false;
  const hasEnd = isoDay(row.usage_end_date) !== null;
  const hasLength = positiveLength(row.agreement_length_days) !== null;
  return hasEnd || hasLength;
}

/**
 * Stop date for notices and Notion.
 * Ad-code dates stay as entered. A file row with an accepted day and a
 * length uses accepted day + length. Anything else keeps the stored end date.
 */
export function stopDateFromAcceptance(input: {
  partnershipDelivery?: string | null;
  usagePerpetual?: boolean | null;
  acceptedOn?: string | null;
  agreementLengthDays?: number | null;
  usageEndDate?: string | null;
}): string | null {
  const entered = isoDay(input.usageEndDate);
  if (input.partnershipDelivery === 'ad_code') return entered;
  if (input.usagePerpetual) return null;
  const accepted = isoDay(input.acceptedOn);
  const length = positiveLength(input.agreementLengthDays);
  if (accepted && length) return shiftIsoDate(accepted, length);
  return entered;
}

export function isApprovedStatus(status: string | null | undefined): boolean {
  return (status || '').trim().toUpperCase() === 'APPROVED';
}

/** Unix seconds, unix milliseconds, or an ISO string. Null when it is not a time. */
export function metaCreatedTimeIso(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 10_000_000_000 ? value : value * 1000;
    const dt = new Date(ms);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  const text = String(value).trim();
  if (/^\d+$/.test(text)) return metaCreatedTimeIso(Number(text));
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Prefer an APPROVED row when the creator has more than one permission. */
export function matchCreatorPermission(
  handle: string | null | undefined,
  permissions: readonly MetaPermission[],
): MetaPermission | null {
  const key = normalizeCreatorHandle(handle);
  if (!key) return null;
  const hits = permissions.filter((row) => normalizeCreatorHandle(row.creator_username) === key);
  if (hits.length === 0) return null;
  return hits.find((row) => isApprovedStatus(row.permission_status)) || hits[0];
}

/**
 * Record the first APPROVED day and the stop date that follows from a length.
 * A date already stored is not moved. A missing match becomes Pending and
 * does not clear an accepted day (a later page of results might hold it).
 */
export function observeApproval(input: {
  row: ApprovalRow;
  permission: MetaPermission | null;
  today: string;
}): ApprovalPatch {
  const currentAccepted = isoDay(input.row.permission_accepted_on);
  const currentEnd = isoDay(input.row.usage_end_date);
  const currentCreated = input.row.meta_permission_created_time || null;
  const currentStatus = input.row.permission_status || null;

  if (!input.permission) {
    const status = currentAccepted ? (currentStatus || 'APPROVED') : 'PENDING';
    const nextEnd = stopDateFromAcceptance({
      partnershipDelivery: input.row.partnership_delivery,
      usagePerpetual: input.row.usage_perpetual,
      acceptedOn: currentAccepted,
      agreementLengthDays: input.row.agreement_length_days,
      usageEndDate: currentEnd,
    });
    return {
      permission_status: status,
      permission_accepted_on: currentAccepted,
      meta_permission_created_time: currentCreated,
      usage_end_date: nextEnd,
      changed: status !== currentStatus || nextEnd !== currentEnd,
    };
  }

  const rawStatus = (input.permission.permission_status || '').trim() || null;
  const created = metaCreatedTimeIso(input.permission.permission_created_time);
  let accepted = currentAccepted;
  let source: 'meta' | undefined;
  if (!accepted && isApprovedStatus(rawStatus)) {
    accepted = isoDay(input.today);
    source = 'meta';
  }
  const nextEnd = stopDateFromAcceptance({
    partnershipDelivery: input.row.partnership_delivery,
    usagePerpetual: input.row.usage_perpetual,
    acceptedOn: accepted,
    agreementLengthDays: input.row.agreement_length_days,
    usageEndDate: currentEnd,
  });
  const changed =
    accepted !== currentAccepted
    || (rawStatus || null) !== currentStatus
    || (created || null) !== (currentCreated || null)
    || nextEnd !== currentEnd;
  return {
    permission_status: rawStatus,
    permission_accepted_on: accepted,
    ...(source ? { permission_accepted_source: source } : {}),
    meta_permission_created_time: created,
    usage_end_date: nextEnd,
    changed,
  };
}

export function approvalStatusLabel(
  status: string | null | undefined,
  acceptedOn: string | null | undefined,
): 'Approved' | 'Pending' | string | null {
  if (isoDay(acceptedOn) || isApprovedStatus(status)) return 'Approved';
  if (!status) return null;
  if (status.trim().toUpperCase() === 'PENDING') return 'Pending';
  return status.trim();
}

export interface IgAccount {
  id?: string | null;
}

/** One Instagram account is usable. Zero or several is a can't-read state, not a guess. */
export function pickInstagramAccount(
  accounts: readonly IgAccount[],
  emptyDetail: string,
): { id: string } | { error: string } {
  const seen = new Set<string>();
  for (const account of accounts) {
    const id = String(account.id || '').trim();
    if (id) seen.add(id);
  }
  if (seen.size === 1) return { id: Array.from(seen)[0] };
  if (seen.size === 0) return { error: cantReadMessage(emptyDetail) };
  return {
    error: cantReadMessage('More than one Instagram account is connected to this brand. None was chosen.'),
  };
}

export function instagramAccountsFromPages(
  pages: readonly { instagram_business_account?: { id?: string | null } | null }[],
): IgAccount[] {
  return pages
    .map((page) => page.instagram_business_account?.id)
    .filter((id): id is string => Boolean(id))
    .map((id) => ({ id: String(id) }));
}

export function missingMetaScopes(granted: readonly string[]): string[] {
  const have = new Set(granted.map((scope) => scope.trim()).filter(Boolean));
  return REQUIRED_META_SCOPES.filter((scope) => !have.has(scope));
}

export function permissionListUrl(igUserId: string): string {
  const fields = 'creator_username,permission_status,permission_created_time,creator_ig_id';
  return `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/branded_content_ad_permissions?fields=${fields}&limit=100`;
}

/** Scope names only. Anything else is dropped so a token cannot be stored. */
export function scopeNames(values: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const value of values) {
    const name = value.trim();
    if (/^[a-z0-9_]+$/i.test(name)) seen.add(name);
  }
  return Array.from(seen);
}

export interface ResolutionStep {
  step: 'promote_pages' | 'instagram_accounts' | 'ad_account' | 'me_accounts';
  count: number;
  page_ids: string[];
  instagram_business_account: number | null;
  connected_instagram_account: number | null;
  account_ids: string[];
  business_id: string | null;
  matched: number | null;
  error_code: number | null;
  error_message: string | null;
}

export interface ResolutionLog {
  steps: ResolutionStep[];
  chosen_step: string | null;
  ig_user_id: string | null;
}

export interface ApprovalDiagnostics {
  scope_source: 'me/permissions' | 'debug_token' | 'unavailable';
  scopes_granted: string[];
  scopes_missing: string[];
  resolution: ResolutionLog;
  meta_error_code: number | null;
  meta_error_message: string | null;
}

export function emptyResolutionStep(step: ResolutionStep['step']): ResolutionStep {
  return {
    step,
    count: 0,
    page_ids: [],
    instagram_business_account: null,
    connected_instagram_account: null,
    account_ids: [],
    business_id: null,
    matched: null,
    error_code: null,
    error_message: null,
  };
}

export function emptyResolution(): ResolutionLog {
  return { steps: [], chosen_step: null, ig_user_id: null };
}

export interface PageInstagramNode {
  id?: string | null;
  business?: { id?: string | null } | null;
  instagram_business_account?: { id?: string | null } | null;
  connected_instagram_account?: { id?: string | null } | null;
}

export function uniqueIds(values: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  for (const value of values) {
    const id = String(value || '').trim();
    if (id) seen.add(id);
  }
  return Array.from(seen);
}

export function pageInstagramIds(pages: readonly PageInstagramNode[]): { business: string[]; connected: string[] } {
  return {
    business: uniqueIds(pages.map((page) => page.instagram_business_account?.id)),
    connected: uniqueIds(pages.map((page) => page.connected_instagram_account?.id)),
  };
}

/** One id is usable. Several ids are left unchosen. */
export function singleId(ids: readonly string[]): string | null {
  return ids.length === 1 ? ids[0] : null;
}

export function pagesForBusiness(
  pages: readonly PageInstagramNode[],
  businessId: string | null,
): PageInstagramNode[] {
  if (!businessId) return [];
  return pages.filter((page) => String(page.business?.id || '') === businessId);
}

/**
 * Short tracker line plus the admin detail.
 * A missing scope is "token missing instagram_basic".
 * Pages with neither Instagram field are "page {id} has no linked Instagram".
 */
export interface TokenGranularScope {
  scope: string;
  target_ids: string[];
}

/** Non-secret fields from debug_token. No user id and no token. */
export interface TokenIdentity {
  type: string | null;
  app_id: string | null;
  application: string | null;
  expires_at: number | null;
  is_valid: boolean | null;
  granular_scopes: TokenGranularScope[];
}

export function tokenIdentityFromDebug(data: unknown): TokenIdentity | null {
  if (!data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const granular: TokenGranularScope[] = [];
  if (Array.isArray(row.granular_scopes)) {
    for (const item of row.granular_scopes) {
      if (!item || typeof item !== 'object') continue;
      const scope = scopeNames([String((item as { scope?: unknown }).scope || '')])[0];
      if (!scope) continue;
      const rawIds = (item as { target_ids?: unknown }).target_ids;
      const target_ids = Array.isArray(rawIds)
        ? rawIds.map((id) => String(id).trim()).filter((id) => /^\d+$/.test(id))
        : [];
      granular.push({ scope, target_ids });
    }
  }
  const expires = row.expires_at;
  return {
    type: typeof row.type === 'string' ? row.type : null,
    app_id: row.app_id === undefined || row.app_id === null ? null : String(row.app_id),
    application: typeof row.application === 'string' ? row.application : null,
    expires_at: typeof expires === 'number' && Number.isFinite(expires) ? expires : null,
    is_valid: typeof row.is_valid === 'boolean' ? row.is_valid : null,
    granular_scopes: granular,
  };
}

export function approvalReadCopy(input: ApprovalDiagnostics): { reason: string; adminDetail: string } {
  const recorded = scopeNames(input.scopes_missing);
  const implied = input.scopes_granted.length ? missingMetaScopes(scopeNames(input.scopes_granted)) : [];
  const missing = scopeNames([...recorded, ...implied]);
  if (missing.length > 0) {
    return {
      reason: cantReadMessage(`The Meta token is missing ${missing.join(', ')}.`),
      adminDetail: `token missing ${missing.join(', ')}`,
    };
  }

  const steps = input.resolution?.steps || [];
  const pages = steps.find((step) => step.step === 'promote_pages');
  const accounts = steps.find((step) => step.step === 'instagram_accounts');
  const mine = steps.find((step) => step.step === 'me_accounts');
  const pageIds = pages?.page_ids?.length ? pages.page_ids : (mine?.page_ids || []);
  const igIds = uniqueIds([
    ...(pages?.account_ids || []),
    ...(accounts?.account_ids || []),
    ...(mine?.account_ids || []),
  ]);
  const pagesRead = (pages?.count || 0) > 0 && !pages?.error_code;
  const pagesHaveNoInstagram = pagesRead
    && (pages?.instagram_business_account ?? 0) === 0
    && (pages?.connected_instagram_account ?? 0) === 0
    && (accounts?.account_ids.length || 0) === 0
    && (mine?.account_ids.length || 0) === 0;

  if (missing.length > 0 && igIds.length === 0 && !pagesRead) {
    return {
      reason: cantReadMessage(`The Meta token is missing ${missing.join(', ')}.`),
      adminDetail: `token missing ${missing.join(', ')}`,
    };
  }

  if (pagesHaveNoInstagram && pageIds.length > 0) {
    const detail = pageIds.length === 1
      ? `page ${pageIds[0]} has no linked Instagram`
      : `pages ${pageIds.join(', ')} have no linked Instagram`;
    return {
      reason: cantReadMessage("No Instagram account is linked to this brand's Facebook page."),
      adminDetail: detail,
    };
  }

  if (igIds.length > 1) {
    const fromAccounts = (accounts?.account_ids.length || 0) > 1;
    return {
      reason: cantReadMessage('More than one Instagram account is connected to this brand. None was chosen.'),
      adminDetail: fromAccounts
        ? `instagram_accounts returned ${accounts?.account_ids.length} accounts`
        : `promote_pages returned ${pages?.account_ids.length || mine?.account_ids.length || igIds.length} Instagram accounts`,
    };
  }

  const coded = graphDetail(input, steps);
  if (coded) {
    return {
      reason: cantReadMessage(coded),
      adminDetail: coded,
    };
  }

  return {
    reason: cantReadMessage("No Instagram account is connected to this brand's Facebook page."),
    adminDetail: "No Instagram account is connected to this brand's Facebook page.",
  };
}

function graphDetail(input: ApprovalDiagnostics, steps: readonly ResolutionStep[]): string | null {
  const code = input.meta_error_code;
  const message = (input.meta_error_message || '').trim();
  if (code || message) {
    return code ? `(#${code}) ${message || 'Meta could not be read'}` : message;
  }
  const failed = steps.find((step) => step.error_code || step.error_message);
  if (!failed) return null;
  const text = (failed.error_message || 'Meta could not be read').trim();
  return failed.error_code ? `${failed.step} (#${failed.error_code}) ${text}` : `${failed.step} ${text}`;
}
