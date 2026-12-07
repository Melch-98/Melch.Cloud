import { NextRequest, NextResponse } from 'next/server';
import { assertDateRange, addDays } from '@/lib/meta-reach/dates';
import { gateReachRequest } from '@/lib/meta-reach/access';
import { chartSeries, definitionFor, SMA_DAYS, type StoredReachDay } from '@/lib/meta-reach/series';
import { createServiceClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

function asNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function asNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function missingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  return /meta_reach_(daily|sync)/i.test(error.message || '') && /does not exist|schema cache|could not find/i.test(error.message || '');
}

export async function GET(request: NextRequest) {
  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Server config error: missing Supabase credentials' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  if (!authHeader) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const token = authHeader.replace('Bearer ', '');
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await supabase
    .from('users_profile')
    .select('role, brand_id')
    .eq('id', user.id)
    .single();

  const { searchParams } = new URL(request.url);
  const brandId = searchParams.get('brandId');
  const since = searchParams.get('since') || '';
  const until = searchParams.get('until') || '';
  const rangeError = assertDateRange(since, until);
  if (rangeError) return NextResponse.json({ error: rangeError }, { status: 400 });

  const { data: brand, error: brandError } = brandId
    ? await supabase
      .from('brands')
      .select('id, name, archived_at, meta_ad_account_id')
      .eq('id', brandId)
      .maybeSingle()
    : { data: null, error: null };

  const gate = gateReachRequest({
    hasUser: true,
    role: profile?.role ?? null,
    profileBrandId: profile?.brand_id ?? null,
    brandId,
    brandFound: Boolean(brand) && !brandError,
    archived: Boolean(brand?.archived_at),
    metaAccountId: brand?.meta_ad_account_id ?? null,
  });
  if (!gate.ok) return NextResponse.json({ error: gate.error, code: gate.code }, { status: gate.status });
  if (!brand) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });

  const warmup = addDays(since, -(SMA_DAYS - 1));
  const { data, error } = await supabase
    .from('meta_reach_daily')
    .select('day, spend, total_reach, new_reach, currency, synced_at')
    .eq('brand_id', brandId)
    .gte('day', warmup)
    .lte('day', until)
    .order('day');
  if (missingTable(error)) {
    return NextResponse.json({
      error: 'Daily reach is not stored yet. Apply supabase/migrations/add_meta_reach_daily.sql.',
      code: 'migration_required',
    }, { status: 503 });
  }
  if (error) return NextResponse.json({ error: 'Could not read daily reach' }, { status: 500 });

  const { data: syncRow, error: syncError } = await supabase
    .from('meta_reach_sync')
    .select('last_success_at, last_error, backfill_complete, reach_kind')
    .eq('brand_id', brandId)
    .maybeSingle();

  const rows: StoredReachDay[] = (data || []).map((row: Record<string, unknown>) => ({
    day: String(row.day).slice(0, 10),
    spend: asNumber(row.spend),
    total_reach: asNumber(row.total_reach),
    new_reach: asNumberOrNull(row.new_reach),
    currency: typeof row.currency === 'string' ? row.currency : null,
  }));
  const chart = chartSeries(rows, since, until);
  const currency = [...rows].reverse().find((row) => row.day >= since && row.currency)?.currency ?? null;
  let syncedAt: string | null = null;
  for (const row of data || []) {
    const stamp = row && typeof row.synced_at === 'string' ? row.synced_at : null;
    if (stamp && (!syncedAt || stamp > syncedAt)) syncedAt = stamp;
  }

  return NextResponse.json({
    brand: { id: brand.id, name: brand.name },
    currency,
    since,
    until,
    reach_kind: chart.kind,
    definition: definitionFor(chart.kind),
    synced_at: syncError ? syncedAt : (syncRow?.last_success_at || syncedAt),
    last_error: syncError ? null : (syncRow?.last_error || null),
    backfill_complete: syncError ? null : Boolean(syncRow?.backfill_complete),
    rows,
  });
}
