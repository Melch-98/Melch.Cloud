import { readMetaToken } from '@/lib/live-creatives/sync';
import { metaGraphGet, scrubSecret, type GraphFetch } from '@/lib/live-creatives/graph';
import {
  approvalReadCopy,
  emptyResolution,
  emptyResolutionStep,
  matchCreatorPermission,
  missingMetaScopes,
  observeApproval,
  pageInstagramIds,
  pagesForBusiness,
  permissionListUrl,
  scopeNames,
  shouldPollPartnershipApproval,
  singleId,
  uniqueIds,
  type ApprovalDiagnostics,
  type ApprovalPatch,
  type ApprovalRow,
  type MetaPermission,
  type PageInstagramNode,
  type ResolutionStep,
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

export interface InstagramResolution {
  id: string | null;
  diagnostics: ApprovalDiagnostics;
}

function metaParts(error: unknown, token: string): { code: number | null; message: string } {
  const message = graphMessage(error, token);
  const match = /\(#(\d+)\)/.exec(message);
  const coded = error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'number'
    ? (error as { code: number }).code
    : (match ? Number(match[1]) : null);
  return { code: coded, message };
}

function stepError(step: ResolutionStep, error: unknown, token: string): ResolutionStep {
  const parts = metaParts(error, token);
  return { ...step, error_code: parts.code, error_message: parts.message };
}

async function readEdge<T>(
  graph: GraphGet,
  token: string,
  url: string,
): Promise<{ rows: T[]; error: unknown | null }> {
  try {
    const rows = await readPages<T>(graph, token, url);
    return { rows, error: null };
  } catch (error) {
    return { rows: [], error };
  }
}

async function readNode(
  graph: GraphGet,
  token: string,
  url: string,
): Promise<{ json: Record<string, unknown> | null; error: unknown | null }> {
  try {
    const json = await graph(url, token);
    return { json: json as Record<string, unknown>, error: null };
  } catch (error) {
    return { json: null, error };
  }
}

function fillPageStep(step: ResolutionStep, pages: readonly PageInstagramNode[], fieldsRead: { business: boolean; connected: boolean }): ResolutionStep {
  const ids = pageInstagramIds(pages);
  return {
    ...step,
    count: pages.length,
    page_ids: uniqueIds(pages.map((page) => page.id)),
    instagram_business_account: fieldsRead.business ? ids.business.length : null,
    connected_instagram_account: fieldsRead.connected ? ids.connected.length : null,
    account_ids: uniqueIds([...ids.business, ...ids.connected]),
  };
}

/**
 * Instagram id for one ad account. Nothing is guessed.
 * Order: promote_pages instagram_business_account, then
 * connected_instagram_account on those pages, then /{act}/instagram_accounts,
 * then /me/accounts pages whose business matches the ad account.
 */
export async function resolveBrandInstagramUser(
  graph: GraphGet,
  token: string,
  adAccountId: string,
  diagnostics: ApprovalDiagnostics,
): Promise<InstagramResolution> {
  const resolution = diagnostics.resolution;
  const act = accountId(adAccountId);
  if (!act) {
    diagnostics.meta_error_message = 'No Meta ad account is saved for this brand.';
    return { id: null, diagnostics };
  }
  const base = 'https://graph.facebook.com/v21.0';
  const pageFields = [
    'id,instagram_business_account{id},connected_instagram_account{id}',
    'id,instagram_business_account{id}',
    'id',
  ];
  let pages: PageInstagramNode[] = [];
  let pageStep = emptyResolutionStep('promote_pages');
  let fieldsRead = { business: false, connected: false };
  for (let index = 0; index < pageFields.length; index += 1) {
    const fields = pageFields[index];
    const read = await readEdge<PageInstagramNode>(
      graph,
      token,
      `${base}/${act}/promote_pages?fields=${fields}&limit=50`,
    );
    if (!read.error) {
      pages = read.rows;
      fieldsRead = {
        business: fields.includes('instagram_business_account'),
        connected: fields.includes('connected_instagram_account'),
      };
      pageStep = fillPageStep(pageStep, pages, fieldsRead);
      break;
    }
    pageStep = stepError(pageStep, read.error, token);
    if (metaParts(read.error, token).code !== 100 || index === pageFields.length - 1) break;
  }
  resolution.steps.push(pageStep);
  rememberMetaError(diagnostics, pageStep);

  const fromBusiness = fieldsRead.business ? singleId(pageInstagramIds(pages).business) : null;
  if (fromBusiness) return chosen(diagnostics, 'promote_pages instagram_business_account', fromBusiness);
  const fromConnected = fieldsRead.connected ? singleId(pageInstagramIds(pages).connected) : null;
  if (fromConnected) return chosen(diagnostics, 'promote_pages connected_instagram_account', fromConnected);

  const accountsRead = await readEdge<{ id?: string }>(
    graph,
    token,
    `${base}/${act}/instagram_accounts?fields=id,username&limit=25`,
  );
  const accountStep = emptyResolutionStep('instagram_accounts');
  if (accountsRead.error) {
    resolution.steps.push(stepError(accountStep, accountsRead.error, token));
  } else {
    const ids = uniqueIds(accountsRead.rows.map((row) => row.id));
    resolution.steps.push({ ...accountStep, count: accountsRead.rows.length, account_ids: ids });
  }
  rememberMetaError(diagnostics, resolution.steps[resolution.steps.length - 1]);
  const fromAccounts = singleId(resolution.steps[resolution.steps.length - 1].account_ids);
  if (fromAccounts) return chosen(diagnostics, 'instagram_accounts', fromAccounts);

  const businessRead = await readNode(graph, token, `${base}/${act}?fields=business{id}`);
  const businessStep = emptyResolutionStep('ad_account');
  const businessId = !businessRead.error && businessRead.json
    ? String((businessRead.json.business as { id?: string } | undefined)?.id || '').trim()
    : '';
  if (businessRead.error) {
    resolution.steps.push(stepError(businessStep, businessRead.error, token));
  } else {
    resolution.steps.push({ ...businessStep, count: businessId ? 1 : 0, business_id: businessId || null });
  }
  rememberMetaError(diagnostics, resolution.steps[resolution.steps.length - 1]);

  const meStep = emptyResolutionStep('me_accounts');
  if (!businessId) {
    resolution.steps.push({
      ...meStep,
      error_message: 'Ad account has no business id, so /me/accounts was not used.',
    });
    return { id: null, diagnostics };
  }

  const meFields = [
    'id,business{id},instagram_business_account{id},connected_instagram_account{id}',
    'id,business{id},instagram_business_account{id}',
    'id,business{id}',
  ];
  let mePages: PageInstagramNode[] = [];
  let meFieldsRead = { business: false, connected: false };
  for (let index = 0; index < meFields.length; index += 1) {
    const read = await readEdge<PageInstagramNode>(
      graph,
      token,
      `${base}/me/accounts?fields=${meFields[index]}&limit=50`,
    );
    if (!read.error) {
      mePages = pagesForBusiness(read.rows, businessId);
      meFieldsRead = {
        business: meFields[index].includes('instagram_business_account'),
        connected: meFields[index].includes('connected_instagram_account'),
      };
      const filled = fillPageStep(meStep, mePages, meFieldsRead);
      resolution.steps.push({ ...filled, business_id: businessId, matched: mePages.length, count: read.rows.length });
      break;
    }
    const failed = stepError(meStep, read.error, token);
    if (metaParts(read.error, token).code !== 100 || index === meFields.length - 1) {
      resolution.steps.push({ ...failed, business_id: businessId });
      rememberMetaError(diagnostics, failed);
      break;
    }
  }
  const meRecorded = resolution.steps[resolution.steps.length - 1];
  if (meRecorded.step === 'me_accounts' && !meRecorded.error_code) {
    const ids = pageInstagramIds(mePages);
    const picked = (meFieldsRead.business ? singleId(ids.business) : null)
      || (meFieldsRead.connected ? singleId(ids.connected) : null);
    if (picked) {
      const via = ids.business.length === 1 ? 'me_accounts instagram_business_account' : 'me_accounts connected_instagram_account';
      return chosen(diagnostics, via, picked);
    }
  }
  return { id: null, diagnostics };
}

function chosen(diagnostics: ApprovalDiagnostics, step: string, id: string): InstagramResolution {
  diagnostics.resolution.chosen_step = step;
  diagnostics.resolution.ig_user_id = id;
  diagnostics.meta_error_code = null;
  diagnostics.meta_error_message = null;
  return { id, diagnostics };
}

function rememberMetaError(diagnostics: ApprovalDiagnostics, step: ResolutionStep): void {
  if (diagnostics.meta_error_code || diagnostics.meta_error_message) return;
  if (!step.error_code && !step.error_message) return;
  diagnostics.meta_error_code = step.error_code;
  diagnostics.meta_error_message = step.error_message;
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
): Promise<{
  granted: string[];
  source: 'me/permissions' | 'debug_token' | 'unavailable';
  missing: string[];
  error_code: number | null;
  error_message: string | null;
}> {
  const fromPermissions = await readMePermissions(token, fetchImpl);
  if (fromPermissions && missingMetaScopes(fromPermissions.granted).length === 0) {
    return { granted: fromPermissions.granted, source: fromPermissions.source, missing: [], error_code: null, error_message: null };
  }
  const fromDebug = await readDebugTokenScopes(token, fetchImpl);
  if (fromDebug.granted) {
    return {
      granted: fromDebug.granted.granted,
      source: fromDebug.granted.source,
      missing: missingMetaScopes(fromDebug.granted.granted),
      error_code: null,
      error_message: null,
    };
  }
  if (fromPermissions) {
    return {
      granted: fromPermissions.granted,
      source: fromPermissions.source,
      missing: missingMetaScopes(fromPermissions.granted),
      error_code: fromDebug.error_code,
      error_message: fromDebug.error_message,
    };
  }
  return {
    granted: [],
    source: 'unavailable',
    missing: [],
    error_code: fromDebug.error_code,
    error_message: fromDebug.error_message,
  };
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

async function readDebugTokenScopes(
  token: string,
  fetchImpl: GraphFetch,
): Promise<{ granted: ScopeRead | null; error_code: number | null; error_message: string | null }> {
  const url = new URL('https://graph.facebook.com/v21.0/debug_token');
  url.searchParams.set('input_token', token);
  url.searchParams.set('access_token', token);
  try {
    const res = await fetchImpl(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    const json = await res.json().catch(() => ({})) as {
      error?: { code?: number; message?: string };
      data?: { scopes?: unknown; granular_scopes?: Array<{ scope?: string }> };
    };
    if (!res.ok || !json.data) {
      return {
        granted: null,
        error_code: typeof json.error?.code === 'number' ? json.error.code : res.status,
        error_message: scrubSecret(json.error?.message || `Meta HTTP ${res.status}`, token),
      };
    }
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
    if (granted.size === 0) {
      return { granted: null, error_code: null, error_message: null };
    }
    return { granted: { granted: scopeNames(Array.from(granted)), source: 'debug_token' }, error_code: null, error_message: null };
  } catch (error) {
    return { granted: null, error_code: null, error_message: graphMessage(error, token) };
  }
}

function diagnosticsFromScopes(scopes: {
  source: ApprovalDiagnostics['scope_source'];
  granted: string[];
  missing: string[];
}): ApprovalDiagnostics {
  return {
    scope_source: scopes.source,
    scopes_granted: scopeNames(scopes.granted),
    scopes_missing: scopeNames(scopes.missing),
    resolution: emptyResolution(),
    meta_error_code: null,
    meta_error_message: null,
  };
}

async function rememberSync(
  supabase: ServiceClient,
  brandId: string,
  patch: { ig_user_id?: string | null; last_error: string | null; ok: boolean; diagnostics: ApprovalDiagnostics },
  now: Date,
): Promise<void> {
  const row: Record<string, unknown> = {
    brand_id: brandId,
    last_error: patch.last_error,
    last_checked_at: now.toISOString(),
    scope_source: patch.diagnostics.scope_source,
    scopes_granted: patch.diagnostics.scopes_granted,
    scopes_missing: patch.diagnostics.scopes_missing,
    resolution: patch.diagnostics.resolution,
    meta_error_code: patch.diagnostics.meta_error_code,
    meta_error_message: patch.diagnostics.meta_error_message,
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
    const diagnostics = diagnosticsFromScopes({ source: 'unavailable', granted: [], missing: [] });
    diagnostics.meta_error_message = 'META_ACCESS_TOKEN is not configured.';
    const copy = approvalReadCopy(diagnostics);
    for (const brandId of Array.from(byBrand.keys())) {
      await rememberSync(supabase, brandId, { last_error: copy.reason, ok: false, diagnostics }, now);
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
  // Only brands with an eligible file partnership are in byBrand. Archived
  // brands are skipped below. A brand with no such row is not synced.
  if (scopes.source === 'debug_token' && scopes.missing.length > 0) {
    const diagnostics = diagnosticsFromScopes(scopes);
    const copy = approvalReadCopy(diagnostics);
    for (const brandId of Array.from(byBrand.keys())) {
      await rememberSync(supabase, brandId, { last_error: copy.reason, ok: false, diagnostics }, now);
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
    const diagnostics = diagnosticsFromScopes(scopes);
    try {
      const resolved = await resolveBrandInstagramUser(graph, token, brand.meta_ad_account_id || '', diagnostics);
      if (!resolved.id) {
        const copy = approvalReadCopy(resolved.diagnostics);
        await rememberSync(supabase, brandId, { last_error: copy.reason, ok: false, diagnostics: resolved.diagnostics }, now);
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
      await rememberSync(supabase, brandId, {
        ig_user_id: resolved.id,
        last_error: null,
        ok: true,
        diagnostics: resolved.diagnostics,
      }, now);
    } catch (error) {
      const failed = diagnosticsFromScopes(scopes);
      const parts = metaParts(error, token);
      failed.meta_error_code = parts.code;
      failed.meta_error_message = parts.message;
      await rememberSync(supabase, brandId, {
        last_error: approvalReadCopy(failed).reason,
        ok: false,
        diagnostics: failed,
      }, now);
      result.unreadable += 1;
    }
  }

  return result;
}

function normalizeHandle(value: string | null | undefined): string {
  return (value || '').trim();
}
