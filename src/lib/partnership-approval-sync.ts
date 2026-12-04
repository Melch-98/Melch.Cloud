import { readMetaToken } from '@/lib/live-creatives/sync';
import { metaGraphGet, scrubSecret, type GraphFetch } from '@/lib/live-creatives/graph';
import {
  cantReadMessage,
  instagramAccountsFromPages,
  matchCreatorPermission,
  missingMetaScopes,
  observeApproval,
  permissionListUrl,
  pickInstagramAccount,
  shouldPollPartnershipApproval,
  type ApprovalPatch,
  type ApprovalRow,
  type MetaPermission,
} from '@/lib/partnership-approval';
import { utcToday } from '@/lib/usage-end-date';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ServiceClient = any;

const POLL_COLUMNS = [
  'id',
  'brand_id',
  'is_whitelist',
  'partnership_delivery',
  'creator_social_handle',
  'usage_end_date',
  'usage_perpetual',
  'agreement_length_days',
  'permission_accepted_on',
  'permission_status',
  'permission_accepted_source',
  'meta_permission_created_time',
].join(', ');

export interface ApprovalSyncResult {
  brands: number;
  polled: number;
  accepted: number;
  unreadable: number;
  scopes: { source: 'me/permissions' | 'debug_token' | 'unavailable'; missing: string[] };
}

type GraphGet = (url: string, token: string) => Promise<{
  data?: unknown[];
  paging?: { next?: string };
  error?: { message?: string };
}>;

interface PollRow extends ApprovalRow {
  id: string;
  brand_id: string;
}

function accountId(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return trimmed.startsWith('act_') ? trimmed : `act_${trimmed}`;
}

function graphMessage(error: unknown, token: string): string {
  const message = error instanceof Error ? error.message : 'Meta could not be read';
  return scrubSecret(message, token).slice(0, 280);
}

async function readPages<T>(graph: GraphGet, token: string, firstUrl: string, maxPages = 10): Promise<T[]> {
  const rows: T[] = [];
  let url: string | null = firstUrl;
  for (let page = 0; page < maxPages && url; page += 1) {
    const json = await graph(url, token);
    rows.push(...((json.data || []) as T[]));
    url = json.paging?.next || null;
  }
  return rows;
}

/**
 * The brand Instagram id is not on brands. Resolve it from the ad account's
 * Facebook pages, then from the ad account's Instagram accounts.
 * Zero or several ids is an error. Nothing is guessed.
 */
export async function resolveBrandInstagramUser(
  graph: GraphGet,
  token: string,
  adAccountId: string,
): Promise<{ id: string } | { error: string }> {
  const act = accountId(adAccountId);
  if (!act) return { error: cantReadMessage('No Meta ad account is saved for this brand.') };
  const base = 'https://graph.facebook.com/v21.0';
  let pageFailure: string | null = null;
  try {
    const pages = await readPages<{ instagram_business_account?: { id?: string | null } | null }>(
      graph,
      token,
      `${base}/${act}/promote_pages?fields=id,instagram_business_account{id}&limit=50`,
    );
    const picked = pickInstagramAccount(
      instagramAccountsFromPages(pages),
      "No Instagram account is connected to this brand's Facebook page.",
    );
    if ('id' in picked) return picked;
    if (pages.length > 0) return picked;
    pageFailure = picked.error;
  } catch (error) {
    pageFailure = graphMessage(error, token);
  }

  try {
    const accounts = await readPages<{ id?: string }>(
      graph,
      token,
      `${base}/${act}/instagram_accounts?fields=id,username&limit=25`,
    );
    const picked = pickInstagramAccount(
      accounts,
      "No Instagram account is connected to this brand's Facebook page.",
    );
    if ('id' in picked) return picked;
    if (accounts.length === 0 && pageFailure) return { error: cantReadMessage(pageFailure) };
    return picked;
  } catch (error) {
    return { error: cantReadMessage(pageFailure || graphMessage(error, token)) };
  }
}

interface ScopeRead {
  granted: string[];
  source: 'me/permissions' | 'debug_token';
}

/**
 * Confirms granted scopes without returning the token.
 * /me/permissions uses the Authorization header only.
 * debug_token is Meta's documented check and is reduced to scope names.
 */
export async function readGrantedMetaScopes(
  token: string,
  fetchImpl: GraphFetch = fetch,
): Promise<{ granted: string[]; source: 'me/permissions' | 'debug_token' | 'unavailable'; missing: string[] }> {
  const fromPermissions = await readMePermissions(token, fetchImpl);
  if (fromPermissions && missingMetaScopes(fromPermissions.granted).length === 0) {
    return { ...fromPermissions, missing: [] };
  }
  const fromDebug = await readDebugTokenScopes(token, fetchImpl);
  if (fromDebug) {
    return { ...fromDebug, missing: missingMetaScopes(fromDebug.granted) };
  }
  if (fromPermissions) {
    return { ...fromPermissions, missing: missingMetaScopes(fromPermissions.granted) };
  }
  return { granted: [], source: 'unavailable', missing: [] };
}

async function readMePermissions(token: string, fetchImpl: GraphFetch): Promise<ScopeRead | null> {
  try {
    const res = await fetchImpl('https://graph.facebook.com/v21.0/me/permissions', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({})) as {
      data?: Array<{ permission?: string; status?: string }>;
    };
    if (!res.ok || !Array.isArray(json.data)) return null;
    const granted = json.data
      .filter((row) => row.status === 'granted' && row.permission)
      .map((row) => String(row.permission));
    if (granted.length === 0) return null;
    return { granted, source: 'me/permissions' };
  } catch {
    return null;
  }
}

async function readDebugTokenScopes(token: string, fetchImpl: GraphFetch): Promise<ScopeRead | null> {
  const url = new URL('https://graph.facebook.com/v21.0/debug_token');
  url.searchParams.set('input_token', token);
  url.searchParams.set('access_token', token);
  try {
    const res = await fetchImpl(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json().catch(() => ({})) as {
      data?: { scopes?: unknown; granular_scopes?: Array<{ scope?: string }> };
    };
    if (!res.ok || !json.data) return null;
    const granted = new Set<string>();
    if (Array.isArray(json.data.scopes)) {
      for (const scope of json.data.scopes) {
        if (typeof scope === 'string' && scope) granted.add(scope);
      }
    }
    if (Array.isArray(json.data.granular_scopes)) {
      for (const row of json.data.granular_scopes) {
        if (row?.scope) granted.add(row.scope);
      }
    }
    if (granted.size === 0) return null;
    return { granted: Array.from(granted), source: 'debug_token' };
  } catch {
    return null;
  }
}

async function rememberSync(
  supabase: ServiceClient,
  brandId: string,
  patch: { ig_user_id?: string | null; last_error: string | null; ok: boolean },
  now: Date,
): Promise<void> {
  const row: Record<string, unknown> = {
    brand_id: brandId,
    last_error: patch.last_error,
    last_checked_at: now.toISOString(),
  };
  if (patch.ig_user_id) row.ig_user_id = patch.ig_user_id;
  if (patch.ok) row.last_ok_at = now.toISOString();
  const { error } = await supabase.from('partnership_approval_sync').upsert(row, { onConflict: 'brand_id' });
  if (error) throw new Error(error.message);
}

async function clearStaleNotices(supabase: ServiceClient, submissionId: string, dueDate: string): Promise<void> {
  const { error } = await supabase
    .from('usage_notices')
    .delete()
    .eq('submission_id', submissionId)
    .neq('due_date', dueDate);
  if (error) throw new Error(error.message);
}

function updateFromPatch(patch: ApprovalPatch): Record<string, unknown> {
  const update: Record<string, unknown> = {
    permission_status: patch.permission_status,
    permission_accepted_on: patch.permission_accepted_on,
    meta_permission_created_time: patch.meta_permission_created_time,
    usage_end_date: patch.usage_end_date,
  };
  if (patch.permission_accepted_source) update.permission_accepted_source = patch.permission_accepted_source;
  return update;
}

/**
 * Hourly read of branded_content_ad_permissions for file partnerships.
 * Ad-code rows and undated rows with no agreement length are not loaded
 * into the match. A brand that cannot be read is stored and the run continues.
 */
export async function syncPartnershipApprovals(
  supabase: ServiceClient,
  now = new Date(),
  deps: { graph?: GraphGet; fetch?: GraphFetch; token?: string } = {},
): Promise<ApprovalSyncResult> {
  const today = utcToday(now);
  const graph = deps.graph ?? ((url: string, token: string) => metaGraphGet(url, token, deps.fetch));
  const { data, error } = await supabase
    .from('submissions')
    .select(POLL_COLUMNS)
    .eq('is_whitelist', true);
  if (error) throw new Error(error.message);

  const polled = ((data || []) as PollRow[]).filter((row) => shouldPollPartnershipApproval(row));
  const byBrand = new Map<string, PollRow[]>();
  for (const row of polled) {
    const list = byBrand.get(row.brand_id) || [];
    list.push(row);
    byBrand.set(row.brand_id, list);
  }

  const empty: ApprovalSyncResult = {
    brands: byBrand.size,
    polled: polled.length,
    accepted: 0,
    unreadable: 0,
    scopes: { source: 'unavailable', missing: [] },
  };
  if (byBrand.size === 0) return empty;

  const token = deps.token ?? await readMetaToken(supabase);
  if (!token) {
    const message = cantReadMessage('META_ACCESS_TOKEN is not configured.');
    for (const brandId of Array.from(byBrand.keys())) {
      await rememberSync(supabase, brandId, { last_error: message, ok: false }, now);
    }
    return { ...empty, unreadable: byBrand.size };
  }

  const scopes = await readGrantedMetaScopes(token, deps.fetch);
  const result: ApprovalSyncResult = {
    ...empty,
    scopes: { source: scopes.source, missing: scopes.missing },
  };
  // debug_token is the authoritative scope list. /me/permissions can be a
  // partial list for a system user, so a miss there still tries the read.
  if (scopes.source === 'debug_token' && scopes.missing.length > 0) {
    const message = cantReadMessage(`The Meta token is missing ${scopes.missing.join(', ')}.`);
    for (const brandId of Array.from(byBrand.keys())) {
      await rememberSync(supabase, brandId, { last_error: message, ok: false }, now);
    }
    return { ...result, unreadable: byBrand.size };
  }

  const { data: brands, error: brandError } = await supabase
    .from('brands')
    .select('id, meta_ad_account_id, archived_at')
    .in('id', Array.from(byBrand.keys()));
  if (brandError) throw new Error(brandError.message);
  const brandById = new Map<string, { meta_ad_account_id?: string | null; archived_at?: string | null }>();
  for (const brand of (brands || []) as Array<{ id: string; meta_ad_account_id?: string | null; archived_at?: string | null }>) {
    brandById.set(brand.id, brand);
  }

  for (const [brandId, rows] of Array.from(byBrand.entries())) {
    const brand = brandById.get(brandId);
    if (!brand || brand.archived_at) continue;
    try {
      const resolved = await resolveBrandInstagramUser(graph, token, brand.meta_ad_account_id || '');
      if ('error' in resolved) {
        await rememberSync(supabase, brandId, { last_error: resolved.error, ok: false }, now);
        result.unreadable += 1;
        continue;
      }
      const permissions = await readPages<MetaPermission>(graph, token, permissionListUrl(resolved.id));
      for (const submission of rows) {
        if (!normalizeHandle(submission.creator_social_handle)) continue;
        const permission = matchCreatorPermission(submission.creator_social_handle, permissions);
        const patch = observeApproval({ row: submission, permission, today });
        if (!patch.changed) continue;
        const previousEnd = (submission.usage_end_date || '').slice(0, 10);
        const { error: updateError } = await supabase
          .from('submissions')
          .update(updateFromPatch(patch))
          .eq('id', submission.id);
        if (updateError) throw new Error(updateError.message);
        if (patch.usage_end_date && patch.usage_end_date !== previousEnd) {
          await clearStaleNotices(supabase, submission.id, patch.usage_end_date);
        }
        if (patch.permission_accepted_source === 'meta') result.accepted += 1;
      }
      await rememberSync(supabase, brandId, { ig_user_id: resolved.id, last_error: null, ok: true }, now);
    } catch (error) {
      await rememberSync(supabase, brandId, { last_error: cantReadMessage(graphMessage(error, token)), ok: false }, now);
      result.unreadable += 1;
    }
  }

  return result;
}

function normalizeHandle(value: string | null | undefined): string {
  return (value || '').trim();
}
