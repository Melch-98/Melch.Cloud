import { NextRequest, NextResponse } from 'next/server';
import { actorDenied, liveCreativeActor } from '@/lib/live-creatives/actor';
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
 * Call with `Authorization: Bearer CRON_SECRET`, or as a signed-in admin.
 */
export async function GET(request: NextRequest) {
  const header = request.headers.get('authorization') || '';
  const cronSecret = process.env.CRON_SECRET;
  const isCron = !!cronSecret && header === `Bearer ${cronSecret}`;

  let supabase: NonNullable<ReturnType<typeof createServiceClient>>;
  if (isCron) {
    const service = createServiceClient();
    if (!service) return NextResponse.json({ error: 'Server config error' }, { status: 500 });
    supabase = service;
  } else {
    const auth = await liveCreativeActor(request);
    const denied = actorDenied(auth);
    if (denied) return denied;
    const actor = auth as Exclude<typeof auth, { error: NextResponse }>;
    if (actor.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    supabase = actor.supabase;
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
