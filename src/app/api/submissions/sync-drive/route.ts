import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase-server';
import { authenticateRequest } from '@/lib/auth';
import { syncSubmissionToDropbox } from '@/lib/dropbox-sync';
import { notifySubmissionNamed } from '@/lib/creative-upload-notify';
import { maybeDeliverSubmissionSyncedWebhook } from '@/lib/submission-webhook';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * POST /api/submissions/sync-drive
 * Body: { submission_id: string }
 *
 * Pushes submission files from Supabase Storage into the brand's Dropbox folder.
 *
 * **Resumable**: each file is tracked individually via `submission_files.dropbox_path`.
 * Files that already have a dropbox_path, or that already exist in the Dropbox
 * batch folder, are skipped. If the function times out mid-batch, a retry
 * picks up where it left off.
 */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  const cronOk = Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;
  const authResult = cronOk ? null : await authenticateRequest(req);
  if (!cronOk && !authResult?.auth) {
    return NextResponse.json(
      { error: authResult?.error || 'Unauthorized' },
      { status: authResult?.status || 401 }
    );
  }

  let body: { submission_id?: string; notify?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const submissionId = body.submission_id;
  if (!submissionId) {
    return NextResponse.json({ error: 'submission_id required' }, { status: 400 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json(
      { error: 'Server config error: missing Supabase credentials' },
      { status: 500 }
    );
  }

  const { data: owner, error: ownerError } = await supabase
    .from('submissions')
    .select('id, brand_id')
    .eq('id', submissionId)
    .single();
  if (ownerError || !owner) {
    return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
  }

  const auth = authResult?.auth;
  if (!cronOk && auth && auth.role !== 'admin' && (!auth.brand_id || auth.brand_id !== owner.brand_id)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (body.notify) {
    void notifySubmissionNamed(supabase, submissionId).catch((err) => {
      console.warn('Upload notice failed:', err instanceof Error ? err.message : err);
    });
  }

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
    return NextResponse.json({ error: 'Submission not found' }, { status: 404 });
  }

  const sub = submission as any;

  if (sub.drive_sync_status === 'synced') {
    return NextResponse.json({ ok: true, skipped: 'already_synced' });
  }

  if (sub.is_whitelist && (sub.submission_files || []).length === 0) {
    await supabase
      .from('submissions')
      .update({ drive_sync_status: 'skipped', drive_sync_error: null })
      .eq('id', submissionId);
    try {
      await maybeDeliverSubmissionSyncedWebhook(supabase, submissionId);
    } catch (err) {
      console.warn('Submission webhook error:', err instanceof Error ? err.message : err);
    }
    return NextResponse.json({ ok: true, skipped: 'ad_code', uploaded: 0 });
  }

  const result = await syncSubmissionToDropbox(supabase, sub, {
    deadlineMs: Date.now() + 270_000,
  });

  if (result.status === 'failed' || result.status === 'partial') {
    const message =
      result.error === 'Dropbox not connected'
        ? 'Dropbox is not connected. Visit /admin/dropbox to connect.'
        : result.error || 'Dropbox sync failed';
    return NextResponse.json(
      {
        error: message,
        synced: result.uploaded,
        total: result.total,
        retryable: result.status === 'partial',
      },
      { status: 500 }
    );
  }

  if (result.status === 'already_synced') {
    return NextResponse.json({ ok: true, skipped: 'already_synced' });
  }

  if (result.status === 'skipped') {
    try {
      await maybeDeliverSubmissionSyncedWebhook(supabase, submissionId);
    } catch (err) {
      console.warn('Submission webhook error:', err instanceof Error ? err.message : err);
    }
    return NextResponse.json({ ok: true, skipped: 'ad_code', uploaded: 0 });
  }

  if (result.status === 'synced') {
    try {
      await maybeDeliverSubmissionSyncedWebhook(supabase, submissionId);
    } catch (err) {
      console.warn('Submission webhook error:', err instanceof Error ? err.message : err);
    }
  }

  return NextResponse.json({
    ok: true,
    folder_path: result.folder_path,
    folder_url: result.folder_url ?? null,
    uploaded: result.uploaded,
    skipped: result.skipped,
    still_transferring: result.still_transferring || 0,
    ...(result.status === 'synced' && result.uploaded === 0 && result.skipped === result.total
      ? { message: 'All files were already synced, finalized submission.' }
      : {}),
  });
}