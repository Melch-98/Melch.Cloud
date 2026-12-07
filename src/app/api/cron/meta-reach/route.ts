import { NextRequest, NextResponse } from 'next/server';
import { readMetaToken } from '@/lib/live-creatives/sync';
import { syncMetaReach } from '@/lib/meta-reach/sync';
import { createServiceClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;
export const maxDuration = 300;

/**
 * Store one account-level reach and spend day per live Meta brand.
 * GET is the Vercel cron (hourly at :25, Bearer CRON_SECRET).
 * The first runs walk back 365 days, 90 days at a time. Later runs refresh
 * the last 14 days once a brand is a day stale. One brand's failure does
 * not stop the others. A dead Meta token stops the rest of the run.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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
    const { results, deferred } = await syncMetaReach({
      supabase,
      token,
      now: new Date(started),
      budgetMs: 240_000,
    });
    const failures = results.filter((result) => !result.ok);
    return NextResponse.json({
      ok: failures.length === 0,
      results,
      deferred,
      synced_at: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Reach sync failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
