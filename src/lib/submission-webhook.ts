/**
 * Per-brand outbound webhook after a creative submission finishes Dropbox
 * sync (`synced`) or a code-only partnership is marked `skipped`.
 *
 * Delivery is at-most-once per submission. A missing URL, secret, or
 * migration skips quietly. Failures are logged without secrets and never
 * thrown to the Dropbox sync caller.
 */
import { createHmac } from 'node:crypto';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ServiceClient = any;

export const GALWAY_BRAND_ID = '3c5cf8e2-a34e-4415-ad1f-ed4ab0827c41';
export const SUBMISSION_WEBHOOK_EVENT = 'creative_submission.synced';
export const SUBMISSION_WEBHOOK_TIMEOUT_MS = 2500;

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

function isUniqueViolation(error: { code?: string; message?: string } | null | undefined): boolean {
  const message = error?.message || '';
  return error?.code === '23505' || /duplicate key|unique constraint/i.test(message);
}

async function claimDelivery(
  supabase: ServiceClient,
  submissionId: string,
  brandId: string
): Promise<'claimed' | 'duplicate' | 'unavailable'> {
  const { error } = await supabase.from('submission_webhook_deliveries').insert({
    submission_id: submissionId,
    brand_id: brandId,
    event_id: submissionId,
  });
  if (!error) return 'claimed';
  if (isUniqueViolation(error)) return 'duplicate';
  if (isMissingRelation(error)) {
    console.warn('Submission webhook skipped: delivery table is not applied yet');
    return 'unavailable';
  }
  console.warn(
    'Submission webhook claim failed:',
    error.message || 'unknown error'
  );
  return 'unavailable';
}

async function recordDeliveryResult(
  supabase: ServiceClient,
  submissionId: string,
  patch: { delivered_at?: string | null; last_status?: number | null; last_error?: string | null }
) {
  const { error } = await supabase
    .from('submission_webhook_deliveries')
    .update(patch)
    .eq('submission_id', submissionId);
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

/**
 * POST the finished submission to the brand webhook, once.
 * Safe to call from every Dropbox completion path. Never throws.
 */
export async function maybeDeliverSubmissionSyncedWebhook(
  supabase: ServiceClient,
  submissionId: string,
  deps: SubmissionWebhookDeps = {}
): Promise<void> {
  try {
    const env = deps.env ?? process.env;
    const { data: submission, error: submissionError } = await supabase
      .from('submissions')
      .select(
        `id, brand_id, batch_name, creative_type, platform, batch_status,
         is_carousel, is_flexible, is_whitelist, creator_name, creator_social_handle,
         ad_code, landing_page_url, copy_headline, copy_body, copy_title, copy_cta,
         notes, file_count, drive_sync_status, drive_folder_url, created_at,
         brands:brand_id (id, slug, name)`
      )
      .eq('id', submissionId)
      .single();

    if (submissionError || !submission) return;
    if (!FINISHED_SYNC_STATUSES.has(String(submission.drive_sync_status || ''))) return;

    const brand = firstBrand(submission.brands);
    if (!brand) return;

    const config = configuredSubmissionWebhook(brand.id, env);
    if (!config) return;

    const claim = await claimDelivery(supabase, submissionId, brand.id);
    if (claim !== 'claimed') return;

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
      });
      console.warn('Submission webhook skipped after claim: file read failed');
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
      });
      return;
    }

    await recordDeliveryResult(supabase, submissionId, {
      last_status: result.status,
      last_error: result.error,
    });
    console.warn(
      `Submission webhook delivery failed for ${submissionId}: ${result.error || 'unknown error'}`
    );
  } catch (err) {
    console.warn(
      'Submission webhook error:',
      err instanceof Error ? err.message : 'unknown error'
    );
  }
}
