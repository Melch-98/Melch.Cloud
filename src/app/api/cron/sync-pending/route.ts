import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase-server';
import { syncSubmissionToDropbox } from '@/lib/dropbox-sync';
import {
  maybeDeliverSubmissionSyncedWebhook,
  retryUndeliveredSubmissionWebhooks,
} from '@/lib/submission-webhook';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * GET /api/cron/sync-pending
 *
 * Vercel Cron job that picks up ALL non-synced submissions and processes them
 * one batch at a time. Each file is tracked individually via
 * `submission_files.dropbox_path`, so if the function times out mid-batch,
 * the next run picks up where it left off.
 *
 * Also callable manually via POST (with auth) for immediate bulk retry.
 *
 * Statuses handled:
 *   - pending   → never attempted or initial fire-and-forget failed silently
 *   - syncing   → stuck mid-sync (function timed out, status never updated)
 *   - partial   → some files synced before timeout/error
 *   - failed    → explicit failure, worth retrying
 *   - skipped   → recovered only when files are still missing a Dropbox path
 *   - null      → pre-pipeline insertion or silently-failed first sync, treated as pending
 *
 * Skips: synced (done), and skipped batches with no files (ad-code partnerships)
 */
async function runSync() {
  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Server config error: missing Supabase credentials' },
      { status: 500 }
    );
  }

  // Find all submissions that need syncing, ordered oldest-first.
  // `drive_sync_status` is null for submissions inserted before the status
  // pipeline or whose initial sync-drive call failed silently — treat those
  // as pending too, otherwise they'd starve forever.
  // `skipped` is included so a batch that was parked after a false save_url
  // failure can recover from files already sitting in Dropbox.
  const { data: stuck, error: queryError } = await supabase
    .from('submissions')
    .select('id, batch_name, brand_id, drive_sync_status, created_at')
    .or(
      'drive_sync_status.in.(pending,syncing,partial,failed),drive_sync_status.is.null,and(drive_sync_status.eq.skipped,drive_sync_error.not.is.null)'
    )
    .order('created_at', { ascending: true })
    .limit(50);

  if (queryError) {
    return NextResponse.json(
      { error: `Query failed: ${queryError.message}` },
      { status: 500 }
    );
  }

  if (!stuck || stuck.length === 0) {
    await retryWebhookDeliveries(supabase);
    return NextResponse.json({ ok: true, message: 'No pending batches', processed: 0 });
  }

  const results: Array<{
    id: string;
    batch_name: string;
    status: string;
    uploaded: number;
    skipped: number;
    total: number;
    error?: string;
  }> = [];

  // Track time — leave 30s buffer before Vercel kills us at 300s
  const startTime = Date.now();
  const TIME_LIMIT_MS = 270_000; // 270s = 4.5 minutes
  const deadlineMs = startTime + TIME_LIMIT_MS;

  for (const sub of stuck) {
    // Check if we're running low on time
    if (Date.now() - startTime > TIME_LIMIT_MS) {
      results.push({
        id: sub.id,
        batch_name: sub.batch_name,
        status: 'skipped_time_limit',
        uploaded: 0,
        skipped: 0,
        total: 0,
      });
      continue; // Don't break — record all remaining as skipped
    }

    try {
      const result = await syncOneBatch(supabase, sub.id, deadlineMs);
      results.push({
        id: sub.id,
        batch_name: sub.batch_name,
        ...result,
      });
    } catch (err: any) {
      results.push({
        id: sub.id,
        batch_name: sub.batch_name,
        status: 'error',
        uploaded: 0,
        skipped: 0,
        total: 0,
        error: err?.message || String(err),
      });
    }

    // If this batch used most of our time, stop processing more
    if (Date.now() - startTime > TIME_LIMIT_MS) {
      break;
    }
  }

  const totalUploaded = results.reduce((s, r) => s + r.uploaded, 0);
  const failures = results.filter((r) => r.status === 'error');
  failures.forEach((r) =>
    console.error(`[sync-pending] batch ${r.batch_name} (${r.id}) failed: ${r.error}`)
  );
  // Surface a total failure (every batch errored) as a non-200 so Vercel logs
  // and alerts on it. Partial progress still returns 200 but logs the failures.
  const totalFailure = results.length > 0 && failures.length === results.length;
  await retryWebhookDeliveries(supabase);
  return NextResponse.json(
    {
      ok: !totalFailure,
      processed: results.length,
      totalPending: stuck.length,
      totalUploaded,
      results,
    },
    { status: totalFailure ? 500 : 200 }
  );
}

async function retryWebhookDeliveries(
  supabase: ReturnType<typeof createServiceClient>
): Promise<void> {
  try {
    await retryUndeliveredSubmissionWebhooks(supabase);
  } catch (err) {
    console.warn(
      '[sync-pending] submission webhook retry failed:',
      err instanceof Error ? err.message : err
    );
  }
}

/**
 * Sync a single batch — same resumable logic as sync-drive.
 */
async function syncOneBatch(
  supabase: ReturnType<typeof createServiceClient>,
  submissionId: string,
  deadlineMs: number
): Promise<{ status: string; uploaded: number; skipped: number; total: number; error?: string }> {
  const { data: submission, error: subError } = await supabase
    .from('submissions')
    .select(
      `id, batch_name, brand_id, drive_sync_status, is_whitelist,
       brands:brand_id (id, name, dropbox_folder_path),
       submission_files (id, file_name, file_url, file_type, file_size, dropbox_path, dropbox_job_id)`
    )
    .eq('id', submissionId)
    .single();

  if (subError || !submission) {
    return { status: 'not_found', uploaded: 0, skipped: 0, total: 0 };
  }

  const sub = submission as any;
  const files = sub.submission_files || [];

  if (sub.drive_sync_status === 'synced') {
    return { status: 'already_synced', uploaded: 0, skipped: 0, total: 0 };
  }

  // Ad-code partnerships stay skipped. A skipped batch that still has files
  // is an interrupted copy and should be recovered.
  if (sub.drive_sync_status === 'skipped' && files.length === 0) {
    return { status: 'skipped', uploaded: 0, skipped: 0, total: 0 };
  }

  const result = await syncSubmissionToDropbox(supabase, sub, { deadlineMs });
  if (result.status === 'synced' || result.status === 'skipped') {
    try {
      await maybeDeliverSubmissionSyncedWebhook(supabase, submissionId);
    } catch (err) {
      console.warn('Submission webhook error:', err instanceof Error ? err.message : err);
    }
  }
  return {
    status: result.status,
    uploaded: result.uploaded,
    skipped: result.skipped,
    total: result.total,
    error: result.error,
  };
}

// GET — Vercel cron calls this
export async function GET(req: NextRequest) {
  // Verify cron secret (Vercel sends this header for cron jobs)
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  // Fail closed: require CRON_SECRET to be set AND to match. Without it the
  // endpoint would be open to anyone hitting the URL directly.
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return runSync();
}

// POST — manual trigger from admin UI
export async function POST(req: NextRequest) {
  // For manual triggers, accept either CRON_SECRET or a valid admin session
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return runSync();
  }

  // Check for admin session
  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Server config error: missing Supabase credentials' },
      { status: 500 }
    );
  }
  const token = authHeader?.replace('Bearer ', '');
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from('users_profile')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden — admin only' }, { status: 403 });
  }

  return runSync();
}
