import { NextRequest, NextResponse } from 'next/server';
import { requireAdminActor } from '@/lib/admin-actor';
import { createServiceClient } from '@/lib/supabase-server';
import { themeColumnsFromInput, themeFromBrand } from '@/lib/brand-report/theme';
import { mintReportToken, reportPath } from '@/lib/brand-report/token';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

async function admin(request: NextRequest) {
  return requireAdminActor({
    authorization: request.headers.get('authorization'),
    cookies: request.cookies.getAll(),
  });
}

export async function GET(request: NextRequest) {
  const gate = await admin(request);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const brandId = request.nextUrl.searchParams.get('brandId') || '';
  if (!brandId) return NextResponse.json({ error: 'brandId required' }, { status: 400 });
  const supabase = createServiceClient();
  if (!supabase) return NextResponse.json({ error: 'Server config error' }, { status: 500 });

  const { data: brand } = await supabase
    .from('brands')
    .select('id, name, slug, archived_at, report_bg, report_surface, report_text, report_muted, report_accent, report_chart_trybe, report_chart_ugc, report_chart_other, report_good, report_bad, report_display_font')
    .eq('id', brandId)
    .maybeSingle();
  if (!brand || brand.archived_at) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });

  const { data: link } = await supabase
    .from('brand_report_links')
    .select('token, enabled, revoked_at')
    .eq('brand_id', brandId)
    .maybeSingle();

  return NextResponse.json({
    path: link?.token ? reportPath(brand.slug, link.token) : null,
    enabled: Boolean(link?.enabled) && !link?.revoked_at,
    theme: themeFromBrand(brand),
  });
}

export async function POST(request: NextRequest) {
  const gate = await admin(request);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
  const supabase = createServiceClient();
  if (!supabase) return NextResponse.json({ error: 'Server config error' }, { status: 500 });

  const body = await request.json().catch(() => ({}));
  const brandId = typeof body.brandId === 'string' ? body.brandId : '';
  const action = typeof body.action === 'string' ? body.action : '';
  if (!brandId) return NextResponse.json({ error: 'brandId required' }, { status: 400 });

  const { data: brand } = await supabase
    .from('brands')
    .select('id, slug, archived_at, report_bg, report_surface, report_text, report_muted, report_accent, report_chart_trybe, report_chart_ugc, report_chart_other, report_good, report_bad, report_display_font')
    .eq('id', brandId)
    .maybeSingle();
  if (!brand || brand.archived_at) return NextResponse.json({ error: 'Brand not found' }, { status: 404 });

  const now = new Date().toISOString();

  if (action === 'create' || action === 'rotate') {
    const token = mintReportToken();
    const { error } = await supabase.from('brand_report_links').upsert({
      brand_id: brandId,
      token,
      enabled: true,
      rotated_at: action === 'rotate' ? now : null,
      revoked_at: null,
      updated_at: now,
    }, { onConflict: 'brand_id' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ path: reportPath(brand.slug, token), enabled: true, theme: themeFromBrand(brand) });
  }

  if (action === 'revoke' || action === 'enable') {
    const { data: link } = await supabase.from('brand_report_links').select('token').eq('brand_id', brandId).maybeSingle();
    if (!link) return NextResponse.json({ error: 'Create a link first' }, { status: 400 });
    const enabled = action === 'enable';
    const { error } = await supabase.from('brand_report_links').update({
      enabled,
      revoked_at: enabled ? null : now,
      updated_at: now,
    }).eq('brand_id', brandId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ path: reportPath(brand.slug, link.token), enabled, theme: themeFromBrand(brand) });
  }

  if (action === 'theme') {
    const columns = themeColumnsFromInput(body);
    if ('error' in columns) return NextResponse.json({ error: columns.error }, { status: 400 });
    const { error } = await supabase.from('brands').update(columns).eq('id', brandId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const { data: next } = await supabase
      .from('brands')
      .select('report_bg, report_surface, report_text, report_muted, report_accent, report_chart_trybe, report_chart_ugc, report_chart_other, report_good, report_bad, report_display_font')
      .eq('id', brandId)
      .maybeSingle();
    const { data: link } = await supabase.from('brand_report_links').select('token, enabled, revoked_at').eq('brand_id', brandId).maybeSingle();
    return NextResponse.json({
      path: link?.token ? reportPath(brand.slug, link.token) : null,
      enabled: Boolean(link?.enabled) && !link?.revoked_at,
      theme: themeFromBrand(next),
    });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
