/**
 * Per-brand outbound webhook after a creative submission finishes Dropbox
 * sync (`synced`) or a code-only partnership is marked `skipped`.
 *
 * The first claim is once per submission. Timeouts, network errors, 5xx,
 * 429, and a failed file read stay undelivered so `/api/cron/sync-pending`
 * can retry the same event_id. Other 4xx responses are not retried.
 * A missing URL, secret, or migration skips quietly. Failures are logged
 * without secrets and never thrown to the Dropbox sync caller.
 */
import { createHmac } from 'node:crypto';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ServiceClient = any;

export const GALWAY_BRAND_ID = '3c5cf8e2-a34e-4415-ad1f-ed4ab0827c41';
export const SUBMISSION_WEBHOOK_EVENT = 'creative_submission.synced';
export const SUBMISSION_WEBHOOK_TIMEOUT_MS = 2500;
export const SUBMISSION_WEBHOOK_MAX_ATTEMPTS = 5;
export const SUBMISSION_WEBHOOK_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const SUBMISSION_WEBHOOK_RETRY_LOCK_MS = 15_000;
export const SUBMISSION_WEBHOOK_RETRY_LIMIT = 20;

const FINISHED_SYNC_STATUSES = new Set(['synced', 'skipped']);

export type SubmissionWebhookConfig = {
  url: string;
  secret: string;
};

export type SubmissionWebhookPayload = {
  event: typeof SUBMISSION_WEBHOOK_EVENT;
  event_id: string;
  sent_at: string;
  brand: {
    id: string;
    slug: string;
    name: string;
  };
  submission: {
    id: string;
    batch_name: string | null;
    creative_type: string | null;
    platform: string | null;
    batch_status: string | null;
    is_carousel: boolean | null;
    is_flexible: boolean | null;
    is_whitelist: boolean | null;
    creator_name: string | null;
    creator_social_handle: string | null;
    ad_code: string | null;
    landing_page_url: string | null;
    copy_headline: string | null;
    copy_body: string | null;
    copy_title: string | null;
    copy_cta: string | null;
    notes: string | null;
    file_count: number | null;
    drive_sync_status: string | null;
    drive_folder_url: string | null;
    created_at: string | null;
  };
  files: Array<{
    id: string;
    file_name: string | null;
    original_file_name: string | null;
    file_type: string | null;
    aspect_ratio: string | null;
    width: number | null;
    height: number | null;
    file_url: string | null;
    dropbox_path: string | null;
    product_name: string | null;
    ad_name: string | null;
  }>;
};

export type SubmissionWebhookDeps = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
  env?: Record<string, string | undefined>;
};

type DeliveryRow = {
  submission_id: string;
  brand_id: string;
  event_id: string;
  claimed_at: string;
  delivered_at?: string | null;
  last_status?: number | null;
  last_error?: string | null;
  attempt_count?: number | null;
  last_attempt_at?: string | null;
  retry_lock_until?: string | null;
};

export function submissionWebhookEnvSuffix(brandId: string): string {
  return brandId.replace(/-/g, '_').toUpperCase();
}

export function enabledSubmissionWebhookBrandIds(
  env: Record<string, string | undefined> = process.env
): Set<string> {
  const raw = env.SUBMISSION_WEBHOOK_BRAND_IDS?.trim();
  if (!raw) return new Set([GALWAY_BRAND_ID]);
  return new Set(
    raw
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function configuredSubmissionWebhook(
  brandId: string,
  env: Record<string, string | undefined> = process.env
): SubmissionWebhookConfig | null {
  const normalized = brandId.trim().toLowerCase();
  if (!normalized || !enabledSubmissionWebhookBrandIds(env).has(normalized)) {
    return null;
  }
  const suffix = submissionWebhookEnvSuffix(normalized);
  const url = env[`SUBMISSION_WEBHOOK_URL_${suffix}`]?.trim() || '';
  const secret = env[`SUBMISSION_WEBHOOK_SECRET_${suffix}`]?.trim() || '';
  if (!url || !secret) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  } catch {
    return null;
  }
  return { url, secret };
}

export function signSubmissionWebhookBody(secret: string, rawBody: string): string {
  const digest = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

export function isCodeOnlyPartnership(submission: {
  partnership_delivery?: unknown;
  ad_code?: unknown;
}): boolean {
  if (submission.partnership_delivery === 'ad_code') return true;
  return typeof submission.ad_code === 'string' && submission.ad_code.trim().length > 0;
}

export function isRetryableWebhookFailure(row: {
  delivered_at?: string | null;
  last_status?: number | null;
  last_error?: string | null;
}): boolean {
  if (row.delivered_at) return false;
  const status = row.last_status;
  if (typeof status === 'number' && status >= 400 && status < 500 && status !== 429) {
    return false;
  }
  return true;
}

function firstBrand(
  value: { id?: string; slug?: string; name?: string } | Array<{ id?: string; slug?: string; name?: string }> | null
): { id: string; slug: string; name: string } | null {
  const brand = Array.isArray(value) ? value[0] : value;
  if (!brand?.id || !brand.slug || !brand.name) return null;
  return { id: brand.id, slug: brand.slug, name: brand.name };
}

function asIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return String(value);
}

export function buildSubmissionWebhookPayload(input: {
  brand: { id: string; slug: string; name: string };
  submission: Record<string, unknown>;
  files: Array<Record<string, unknown>>;
  sentAt: Date;
}): SubmissionWebhookPayload {
  const submission = input.submission;
  const submissionId = String(submission.id);
  return {
    event: SUBMISSION_WEBHOOK_EVENT,
    event_id: submissionId,
    sent_at: input.sentAt.toISOString(),
    brand: input.brand,
    submission: {
      id: submissionId,
      batch_name: (submission.batch_name as string | null) ?? null,
      creative_type: (submission.creative_type as string | null) ?? null,
      platform: (submission.platform as string | null) ?? null,
      batch_status: (submission.batch_status as string | null) ?? null,
      is_carousel: (submission.is_carousel as boolean | null) ?? null,
      is_flexible: (submission.is_flexible as boolean | null) ?? null,
      is_whitelist: (submission.is_whitelist as boolean | null) ?? null,
      creator_name: (submission.creator_name as string | null) ?? null,
      creator_social_handle: (submission.creator_social_handle as string | null) ?? null,
      ad_code: (submission.ad_code as string | null) ?? null,
      landing_page_url: (submission.landing_page_url as string | null) ?? null,
      copy_headline: (submission.copy_headline as string | null) ?? null,
      copy_body: (submission.copy_body as string | null) ?? null,
      copy_title: (submission.copy_title as string | null) ?? null,
      copy_cta: (submission.copy_cta as string | null) ?? null,
      notes: (submission.notes as string | null) ?? null,
      file_count: typeof submission.file_count === 'number' ? submission.file_count : null,
      drive_sync_status: (submission.drive_sync_status as string | null) ?? null,
      drive_folder_url: (submission.drive_folder_url as string | null) ?? null,
      created_at: asIso(submission.created_at),
    },
    files: input.files.map((file) => ({
      id: String(file.id),
      file_name: (file.file_name as string | null) ?? null,
      original_file_name: (file.original_file_name as string | null) ?? null,
      file_type: (file.file_type as string | null) ?? null,
      aspect_ratio: (file.aspect_ratio as string | null) ?? null,
      width: typeof file.width === 'number' ? file.width : null,
      height: typeof file.height === 'number' ? file.height : null,
      file_url: (file.file_url as string | null) ?? null,
      dropbox_path: (file.dropbox_path as string | null) ?? null,
      product_name: (file.product_name as string | null) ?? null,
      ad_name: (file.ad_name as string | null) ?? null,
    })),
  };
}

function isMissingRelation(error: { code?: string; message?: string } | null | undefined): boolean {
  const message = error?.message || '';
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    (/submission_webhook_deliveries/i.test(message) &&
      /does not exist|schema cache|could not find/i.test(message))
  );
}

function isMissingColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  const message = error?.message || '';
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    /attempt_count|retry_lock_until|last_attempt_at/i.test(message)
  );
}

function isUniqueViolation(error: { code?: string; message?: string } | null | undefined): boolean {
  const message = error?.message || '';
  return error?.code === '23505' || /duplicate key|unique constraint/i.test(message);
}

function submissionIsReady(submission: {
  drive_sync_status?: unknown;
  partnership_delivery?: unknown;
  ad_code?: unknown;
}): boolean {
  const status = String(submission.drive_sync_status || '');
  if (!FINISHED_SYNC_STATUSES.has(status)) return false;
  if (status === 'skipped' && !isCodeOnlyPartnership(submission)) return false;
  return true;
}

async function claimDelivery(
  supabase: ServiceClient,
  submissionId: string,
  brandId: string,
  now: Date
): Promise<'claimed' | 'duplicate' | 'unavailable'> {
  const row = {
    submission_id: submissionId,
    brand_id: brandId,
    event_id: submissionId,
    attempt_count: 1,
    last_attempt_at: now.toISOString(),
  };
  let { error } = await supabase.from('submission_webhook_deliveries').insert(row);
  if (error && isMissingColumn(error)) {
    ({ error } = await supabase.from('submission_webhook_deliveries').insert({
      submission_id: submissionId,
      brand_id: brandId,
      event_id: submissionId,
    }));
  }
  if (!error) return 'claimed';
  if (isUniqueViolation(error)) return 'duplicate';
  if (isMissingRelation(error)) {
    console.warn('Submission webhook skipped: delivery table is not applied yet');
    return 'unavailable';
  }
  console.warn('Submission webhook claim failed:', error.message || 'unknown error');
  return 'unavailable';
}

async function recordDeliveryResult(
  supabase: ServiceClient,
  submissionId: string,
  patch: {
    delivered_at?: string | null;
    last_status?: number | null;
    last_error?: string | null;
    retry_lock_until?: string | null;
  }
) {
  const { error } = await supabase
    .from('submission_webhook_deliveries')
    .update(patch)
    .eq('submission_id', submissionId);
  if (error && isMissingColumn(error)) {
    const withoutLock = {
      delivered_at: patch.delivered_at,
      last_status: patch.last_status,
      last_error: patch.last_error,
    };
    const retry = await supabase
      .from('submission_webhook_deliveries')
      .update(withoutLock)
      .eq('submission_id', submissionId);
    if (retry.error && !isMissingRelation(retry.error)) {
      console.warn('Submission webhook result write failed:', retry.error.message || 'unknown error');
    }
    return;
  }
  if (error && !isMissingRelation(error)) {
    console.warn('Submission webhook result write failed:', error.message || 'unknown error');
  }
}

async function postWebhook(
  config: SubmissionWebhookConfig,
  rawBody: string,
  deps: SubmissionWebhookDeps
): Promise<{ ok: boolean; status: number | null; error: string | null }> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? SUBMISSION_WEBHOOK_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(config.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Signature-256': signSubmissionWebhookBody(config.secret, rawBody),
      },
      body: rawBody,
      signal: controller.signal,
    });
    if (!response.ok) {
      return { ok: false, status: response.status, error: `HTTP ${response.status}` };
    }
    return { ok: true, status: response.status, error: null };
  } catch (err) {
    const aborted = err instanceof Error && (err.name === 'AbortError' || /aborted/i.test(err.message));
    return {
      ok: false,
      status: null,
      error: aborted ? 'timeout' : err instanceof Error ? err.message : 'delivery failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function loadSubmission(supabase: ServiceClient, submissionId: string) {
  return supabase
    .from('submissions')
    .select(
      `id, brand_id, batch_name, creative_type, platform, batch_status,
       is_carousel, is_flexible, is_whitelist, creator_name, creator_social_handle,
       partnership_delivery, ad_code, landing_page_url, copy_headline, copy_body, copy_title, copy_cta,
       notes, file_count, drive_sync_status, drive_folder_url, created_at,
       brands:brand_id (id, slug, name)`
    )
    .eq('id', submissionId)
    .single();
}

async function sendClaimedWebhook(
  supabase: ServiceClient,
  submission: Record<string, unknown>,
  deps: SubmissionWebhookDeps
): Promise<void> {
  const submissionId = String(submission.id);
  const brand = firstBrand(
    submission.brands as
      | { id?: string; slug?: string; name?: string }
      | Array<{ id?: string; slug?: string; name?: string }>
      | null
  );
  if (!brand) return;

  const env = deps.env ?? process.env;
  const config = configuredSubmissionWebhook(brand.id, env);
  if (!config) return;

  const { data: files, error: filesError } = await supabase
    .from('submission_files')
    .select(
      'id, file_name, original_file_name, file_type, aspect_ratio, width, height, file_url, dropbox_path, product_name, ad_name'
    )
    .eq('submission_id', submissionId)
    .order('created_at', { ascending: true });

  if (filesError) {
    await recordDeliveryResult(supabase, submissionId, {
      last_error: 'file read failed',
      retry_lock_until: null,
    });
    console.warn('Submission webhook file read failed; cron can retry');
    return;
  }

  const payload = buildSubmissionWebhookPayload({
    brand,
    submission,
    files: files || [],
    sentAt: (deps.now ?? (() => new Date()))(),
  });
  const rawBody = JSON.stringify(payload);
  const result = await postWebhook(config, rawBody, deps);

  if (result.ok) {
    await recordDeliveryResult(supabase, submissionId, {
      delivered_at: (deps.now ?? (() => new Date()))().toISOString(),
      last_status: result.status,
      last_error: null,
      retry_lock_until: null,
    });
    return;
  }

  await recordDeliveryResult(supabase, submissionId, {
    last_status: result.status,
    last_error: result.error,
    retry_lock_until: null,
  });
  console.warn(
    `Submission webhook delivery failed for ${submissionId}: ${result.error || 'unknown error'}`
  );
}

/**
 * POST the finished submission to the brand webhook.
 * Safe to call from every Dropbox completion path. Never throws.
 */
export async function maybeDeliverSubmissionSyncedWebhook(
  supabase: ServiceClient,
  submissionId: string,
  deps: SubmissionWebhookDeps = {}
): Promise<void> {
  try {
    const env = deps.env ?? process.env;
    const { data: submission, error: submissionError } = await loadSubmission(supabase, submissionId);

    if (submissionError || !submission) return;
    if (!submissionIsReady(submission)) return;

    const brand = firstBrand(submission.brands);
    if (!brand) return;

    const config = configuredSubmissionWebhook(brand.id, env);
    if (!config) return;

    const now = (deps.now ?? (() => new Date()))();
    const claim = await claimDelivery(supabase, submissionId, brand.id, now);
    if (claim !== 'claimed') return;

    await sendClaimedWebhook(supabase, submission, deps);
  } catch (err) {
    console.warn(
      'Submission webhook error:',
      err instanceof Error ? err.message : 'unknown error'
    );
  }
}

async function lockRetryClaim(
  supabase: ServiceClient,
  row: DeliveryRow,
  now: Date
): Promise<boolean> {
  const attemptCount = row.attempt_count ?? 1;
  if (attemptCount >= SUBMISSION_WEBHOOK_MAX_ATTEMPTS) return false;
  const claimedAt = Date.parse(row.claimed_at);
  if (!Number.isFinite(claimedAt) || now.getTime() - claimedAt > SUBMISSION_WEBHOOK_MAX_AGE_MS) {
    return false;
  }
  if (row.retry_lock_until && Date.parse(row.retry_lock_until) > now.getTime()) {
    return false;
  }

  const lockUntil = new Date(now.getTime() + SUBMISSION_WEBHOOK_RETRY_LOCK_MS).toISOString();
  const { data, error } = await supabase
    .from('submission_webhook_deliveries')
    .update({
      attempt_count: attemptCount + 1,
      last_attempt_at: now.toISOString(),
      retry_lock_until: lockUntil,
    })
    .eq('submission_id', row.submission_id)
    .eq('attempt_count', attemptCount)
    .is('delivered_at', null)
    .or(`retry_lock_until.is.null,retry_lock_until.lt.${now.toISOString()}`)
    .select('submission_id')
    .maybeSingle();

  if (error) {
    if (!isMissingRelation(error) && !isMissingColumn(error)) {
      console.warn('Submission webhook retry lock failed:', error.message || 'unknown error');
    }
    return false;
  }
  return Boolean(data?.submission_id);
}

/**
 * Retry undelivered claims. Called from /api/cron/sync-pending.
 * Never throws.
 */
export async function retryUndeliveredSubmissionWebhooks(
  supabase: ServiceClient,
  deps: SubmissionWebhookDeps = {}
): Promise<void> {
  try {
    const now = (deps.now ?? (() => new Date()))();
    const { data, error } = await supabase
      .from('submission_webhook_deliveries')
      .select(
        'submission_id, brand_id, event_id, claimed_at, delivered_at, last_status, last_error, attempt_count, last_attempt_at, retry_lock_until'
      )
      .is('delivered_at', null)
      .order('claimed_at', { ascending: true })
      .limit(SUBMISSION_WEBHOOK_RETRY_LIMIT);

    if (error) {
      if (!isMissingRelation(error) && !isMissingColumn(error)) {
        console.warn('Submission webhook retry query failed:', error.message || 'unknown error');
      }
      return;
    }

    for (const row of (data || []) as DeliveryRow[]) {
      try {
        if (!isRetryableWebhookFailure(row)) continue;
        const locked = await lockRetryClaim(supabase, row, now);
        if (!locked) continue;

        const { data: submission, error: submissionError } = await loadSubmission(
          supabase,
          row.submission_id
        );
        if (submissionError || !submission || !submissionIsReady(submission)) {
          await recordDeliveryResult(supabase, row.submission_id, { retry_lock_until: null });
          continue;
        }

        await sendClaimedWebhook(supabase, submission, deps);
      } catch (err) {
        console.warn(
          'Submission webhook retry error:',
          err instanceof Error ? err.message : 'unknown error'
        );
      }
    }
  } catch (err) {
    console.warn(
      'Submission webhook retry error:',
      err instanceof Error ? err.message : 'unknown error'
    );
  }
}
