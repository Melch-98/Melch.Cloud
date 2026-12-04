import { NextRequest, NextResponse } from 'next/server';
import { sanitizeSecretText } from '@/lib/notion-error';
import { createServiceClient } from '@/lib/supabase-server';
import { syncPartnershipApprovals, type ApprovalSyncResult } from '@/lib/partnership-approval-sync';
import { recordUsageNotices } from '@/lib/usage-notices';
import { reconcileOpenUsageTasks, retryMissingUsageTasks } from '@/lib/usage-task-sync';

// Next.js 14 caches GET fetch in the data cache. force-dynamic alone does
// not stop that, so a later cron can replay the first Supabase read.
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;
export const maxDuration = 60;

/**
 * Create Agency Tasks pages for batches that have a usage end date and no
 * Notion page yet. GET is the hourly Vercel cron (Bearer CRON_SECRET).
 * A missing key or a Notion error is counted and does not fail the run.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Server config error' }, { status: 500 });
  }

  let approvals: ApprovalSyncResult | { error: string } = {
    brands: 0,
    polled: 0,
    accepted: 0,
    unreadable: 0,
    scopes: { source: 'unavailable', missing: [] },
  };
  try {
    approvals = await syncPartnershipApprovals(supabase);
  } catch (approvalError) {
    const message = sanitizeSecretText(approvalError instanceof Error ? approvalError.message : 'approvals failed') || 'approvals failed';
    console.warn('Partnership approval sync failed', { error: message });
    approvals = { error: message };
  }

  try {
    const result = await retryMissingUsageTasks(supabase);
    let reconcile: Awaited<ReturnType<typeof reconcileOpenUsageTasks>> | { error: string } = {
      checked: 0,
      updated: 0,
      unchanged: 0,
      failed: 0,
      missingKey: 0,
      failures: [],
    };
    let notices: Awaited<ReturnType<typeof recordUsageNotices>> | { error: string } = {
      considered: 0,
      recorded: 0,
      alreadySent: 0,
    };
    try {
      reconcile = await reconcileOpenUsageTasks(supabase);
    } catch (reconcileError) {
      const message = sanitizeSecretText(reconcileError instanceof Error ? reconcileError.message : 'reconcile failed') || 'reconcile failed';
      console.warn('Usage due reconcile failed', { error: message });
      reconcile = { error: message };
    }
    try {
      notices = await recordUsageNotices(supabase);
    } catch (noticeError) {
      const message = sanitizeSecretText(noticeError instanceof Error ? noticeError.message : 'notices failed') || 'notices failed';
      console.warn('Usage notices failed', { error: message });
      notices = { error: message };
    }
    return NextResponse.json({ ok: true, ...result, reconcile, notices, approvals });
  } catch (error) {
    const message = sanitizeSecretText(error instanceof Error ? error.message : 'retry failed') || 'retry failed';
    console.warn('Usage task retry failed', { error: message });
    return NextResponse.json({
      ok: true,
      created: 0,
      failed: 0,
      missingKey: 0,
      failures: [],
      warnings: [],
      error: message,
    });
  }
}
