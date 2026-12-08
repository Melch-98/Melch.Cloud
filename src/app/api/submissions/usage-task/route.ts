import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase-server';
import { sanitizeSecretText } from '@/lib/notion-error';
import { loadUsageSubmission, runUsageTaskSync, saveUsageEndDate, UsageDateError } from '@/lib/usage-task-sync';

// Next.js 14 caches GET fetch in the data cache. force-dynamic alone does
// not stop that, so a later read can replay the first Supabase response.
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

/**
 * Create or update the Agency Tasks page for a batch usage end date.
 * A failed usage_end_date write is a 500. Once that write has succeeded,
 * or this call does not write a date, a later Notion error stays a 200.
 */
export async function POST(request: NextRequest) {
  const { auth, error: authError, status } = await authenticateRequest(request);
  if (!auth) {
    return NextResponse.json({ error: authError }, { status: status || 401 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Server config error' }, { status: 500 });
  }

  let body: {
    submission_id?: string;
    usage_end_date?: string | null;
    usage_perpetual?: boolean | null;
    allow_past?: boolean;
  } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const submissionId = body.submission_id;
  if (!submissionId) {
    return NextResponse.json({ error: 'submission_id is required' }, { status: 400 });
  }

  // Uploads already stored the date and only ask for the Notion task.
  // A date in this body is not stored until saveUsageEndDate returns.
  let datePersisted = !('usage_end_date' in body);
  try {
    const existing = await loadUsageSubmission(supabase, submissionId);
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const allowed =
      auth.role === 'admin' ||
      auth.user_id === existing.userId ||
      (auth.brand_id && auth.brand_id === existing.brandId);
    if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    if ('usage_end_date' in body) {
      const next = body.usage_end_date ? String(body.usage_end_date).slice(0, 10) : null;
      const allowPast = body.allow_past === true;
      if (next && allowPast) {
        const { data: bounds, error: boundsError } = await supabase
          .from('submissions')
          .select('usage_start_date')
          .eq('id', submissionId)
          .maybeSingle();
        if (boundsError) {
          return NextResponse.json(
            { ok: false, saved: false, error: 'Could not save the usage end date' },
            { status: 500 },
          );
        }
        const start = String(bounds?.usage_start_date || '').slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(start) && next < start) {
          return NextResponse.json({ error: 'Rights end is before the start date' }, { status: 400 });
        }
      }
      await saveUsageEndDate(supabase, submissionId, next, {
        allowPast,
        clearPerpetual: body.usage_perpetual === false,
      });
      datePersisted = true;
      if (!next) {
        return NextResponse.json({ ok: true, saved: true, action: 'skipped', usage_end_date: null });
      }
    }

    const result = await runUsageTaskSync(supabase, submissionId);
    const payload: Record<string, unknown> = {
      ok: true,
      saved: true,
      action: result.action,
      taskOk: result.ok,
      usage_end_date: result.usageEndDate,
      notion_page_id: result.notionPageId,
      notion_page_url: result.notionPageUrl,
    };
    if (!result.ok) payload.notion = 'failed';
    if (auth.role === 'admin') {
      if (!result.ok && result.failure) payload.failure = result.failure;
      if (result.clientLookupFailure) payload.warning = result.clientLookupFailure;
    }
    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof UsageDateError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.warn('Usage task route failed', {
      submissionId,
      error: sanitizeSecretText(error instanceof Error ? error.message : 'usage task'),
    });
    if (datePersisted) {
      return NextResponse.json({
        ok: true,
        saved: true,
        action: 'failed',
        notion: 'failed',
        taskOk: false,
      });
    }
    return NextResponse.json(
      { ok: false, saved: false, error: 'Could not save the usage end date' },
      { status: 500 },
    );
  }
}
