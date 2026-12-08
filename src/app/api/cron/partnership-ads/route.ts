import { NextRequest, NextResponse } from 'next/server';
import { requireAdminActor } from '@/lib/admin-actor';
import { metaGraphGet } from '@/lib/live-creatives/graph';
import { backfillPartnershipAds, type PartnershipSupabase } from '@/lib/live-creatives/partnership-backfill';
import { readMetaToken } from '@/lib/live-creatives/sync';
import { createServiceClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;
export const maxDuration = 300;

/**
 * One-time (and safe to repeat) backfill of partnership flags on ads already
 * stored in live_creatives, including paused ads. Not on the Vercel schedule.
 *
 * Call with `Authorization: Bearer CRON_SECRET`, or while signed in as an admin.
 * An admin can open this URL in the browser: the Supabase session cookie is enough.
 */
export async function GET(request: NextRequest) {
  const header = request.headers.get('authorization') || '';
  const cronSecret = process.env.CRON_SECRET;
  const isCron = !!cronSecret && header === `Bearer ${cronSecret}`;

  const supabase = createServiceClient();
  if (!supabase) return NextResponse.json({ error: 'Server config error' }, { status: 500 });

  if (!isCron) {
    const admin = await requireAdminActor({
      authorization: request.headers.get('authorization'),
      cookies: request.cookies.getAll(),
    });
    if (!admin.ok) return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const token = await readMetaToken(supabase);
  if (!token) {
    return NextResponse.json({ error: 'Meta: META_ACCESS_TOKEN not configured' }, { status: 500 });
  }

  try {
    const result = await backfillPartnershipAds({
      supabase: supabase as PartnershipSupabase,
      token,
      graph: metaGraphGet,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Partnership backfill failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
