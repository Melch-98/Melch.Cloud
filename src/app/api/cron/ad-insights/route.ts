import { NextRequest, NextResponse } from 'next/server';
import { requireAdminActor } from '@/lib/admin-actor';
import { syncAdInsights } from '@/lib/brand-report/sync';
import { readMetaToken } from '@/lib/live-creatives/sync';
import { createServiceClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;
export const maxDuration = 300;

/**
 * Store daily per-ad Meta insights for every live brand.
 * GET is the Vercel cron (hourly at :40, Bearer CRON_SECRET).
 * An admin session can also trigger a run, including ?brandId= for one brand.
 * Backfill walks forward from 2026-01-01, seven days at a time.
 * After that, a brand refreshes the last 14 days once the last success is 20 hours old.
 * Attribution is 7-day click, views off. One brand's failure does not stop the others.
 * A dead Meta token stops the rest of the run.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization') || '';
  const isCron = Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;
  if (!isCron) {
    const admin = await requireAdminActor({
      authorization: req.headers.get('authorization'),
      cookies: req.cookies.getAll(),
    });
    if (!admin.ok) return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Server config error: missing Supabase credentials' }, { status: 500 });
  }

  const token = await readMetaToken(supabase);
  if (!token) {
    return NextResponse.json({ error: 'Meta: META_ACCESS_TOKEN not configured' }, { status: 500 });
  }

  try {
    const started = Date.now();
    const { results, deferred } = await syncAdInsights({
      supabase,
      token,
      now: new Date(started),
      budgetMs: 240_000,
      brandId: req.nextUrl.searchParams.get('brandId'),
    });
    const failures = results.filter((result) => !result.ok);
    return NextResponse.json({
      ok: failures.length === 0,
      results,
      deferred,
      synced_at: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ad insights sync failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
