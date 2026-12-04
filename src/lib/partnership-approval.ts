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
] as const;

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

export function normalizeCreatorHandle(value: string | null | undefined): string {
  return (value || '').trim().replace(/^@+/, '').toLowerCase();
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
