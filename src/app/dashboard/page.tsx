'use client';

import { useEffect, useState, useRef, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import Navbar from '@/components/Navbar';
import BatchKindBadges from '@/components/BatchKindBadges';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import CompareBars from '@/components/ui/CompareBars';
import KpiCard from '@/components/ui/KpiCard';
import Panel from '@/components/ui/Panel';
import PreviewNote from '@/components/ui/PreviewNote';
import SectionHeading from '@/components/ui/SectionHeading';
import { buttonClass } from '@/components/ui/styles';
import { createClient } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

interface TickerRow {
  brand_id: string;
  brand_name: string;
  channel: 'meta' | 'google';
  spend: number;
  revenue: number;
  roas: number;
}

interface BrandAgg {
  brand_id: string;
  brand_name: string;
  spend: number;
  revenue: number;
  roas: number;
  channels: Array<'meta' | 'google'>;
}

interface NewBatch {
  id: string;
  batch_name: string;
  brand_id: string;
  brand_name: string;
  creative_type: string;
  is_carousel: boolean;
  is_flexible: boolean;
  is_whitelist: boolean;
  file_count: number;
  created_at: string;
  drive_folder_url: string | null;
  drive_sync_status: string | null;
}

const fmtMoney = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const fmtRoas = (n: number) => `${n.toFixed(2)}x`;

function DashboardSkeleton() {
  return (
    <Navbar>
      <div className="min-h-screen pb-24" aria-busy="true">
        <span className="sr-only">Loading…</span>
        <div className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
          <SkeletonBlock className="h-3 w-36" />
          <SkeletonBlock className="mt-4 h-12 w-full max-w-md" />
          <SkeletonBlock className="mt-4 h-4 w-full max-w-lg" />
          <div className="mt-14 grid grid-cols-2 gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="rounded-[10px] border border-line bg-brand-bg-secondary/80 p-5">
                <SkeletonBlock className="h-9 w-24" />
                <SkeletonBlock className="mt-3 h-3 w-16" />
                <SkeletonBlock className="mt-2 h-3 w-32" />
              </div>
            ))}
          </div>
          <SkeletonBlock className="mt-16 h-3 w-24" />
          <SkeletonBlock className="mt-4 h-10 w-64" />
          <div className="mt-8 rounded-[10px] border border-line bg-brand-bg-secondary/80 p-6 md:p-8">
            {['w-full', 'w-4/5', 'w-3/5', 'w-2/5'].map((width) => (
              <div key={width} className="flex items-center gap-4 py-3">
                <SkeletonBlock className="h-4 w-28 shrink-0" />
                <SkeletonBlock className={`h-3 ${width}`} />
              </div>
            ))}
          </div>
          <SkeletonBlock className="mt-16 h-3 w-24" />
          <SkeletonBlock className="mt-4 h-10 w-72" />
          <div className="mt-8 overflow-hidden rounded-[10px] border border-line bg-brand-bg-secondary/80">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="flex items-center gap-4 border-t border-line px-6 py-4 first:border-t-0">
                <div className="min-w-0 flex-1">
                  <SkeletonBlock className="h-4 w-40" />
                  <SkeletonBlock className="mt-2 h-3 w-56" />
                </div>
                <SkeletonBlock className="h-8 w-24 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Navbar>
  );
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function DashboardPage() {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [userName, setUserName] = useState('');
  const [tickerRows, setTickerRows] = useState<TickerRow[]>([]);
  const [tickerError, setTickerError] = useState(false);
  const [newBatches, setNewBatches] = useState<NewBatch[]>([]);
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const tokenRef = useRef<string | null>(null);

  // Auth + profile gate
  useEffect(() => {
    (async () => {
      if (
        process.env.NODE_ENV !== 'production'
        && ['1', 'client'].includes(new URLSearchParams(window.location.search).get('preview') || '')
      ) {
        setPreviewMode(true);
        setUserName('Preview');
        setTickerRows([
          { brand_id: 'mintier', brand_name: 'Mintier', channel: 'meta', spend: 4200, revenue: 12600, roas: 3 },
          { brand_id: 'mintier', brand_name: 'Mintier', channel: 'google', spend: 900, revenue: 1800, roas: 2 },
          { brand_id: 'sample', brand_name: 'Sample', channel: 'meta', spend: 2100, revenue: 1500, roas: 0.71 },
          { brand_id: 'north', brand_name: 'Northwind', channel: 'google', spend: 640, revenue: 980, roas: 1.53 },
        ]);
        setNewBatches([
          {
            id: 'batch-1',
            batch_name: 'MNT_261201_0001',
            brand_id: 'mintier',
            brand_name: 'Mintier',
            creative_type: 'video',
            is_carousel: false,
            is_flexible: false,
            is_whitelist: false,
            file_count: 4,
            created_at: new Date(Date.now() - 45 * 60000).toISOString(),
            drive_folder_url: null,
            drive_sync_status: 'pending',
          },
          {
            id: 'batch-2',
            batch_name: 'SMP_261201_0002',
            brand_id: 'sample',
            brand_name: 'Sample',
            creative_type: 'static',
            is_carousel: true,
            is_flexible: false,
            is_whitelist: false,
            file_count: 3,
            created_at: new Date(Date.now() - 3 * 3600000).toISOString(),
            drive_folder_url: null,
            drive_sync_status: null,
          },
        ]);
        setLoading(false);
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/');
        return;
      }
      tokenRef.current = session.access_token;

      const { data: profile } = await supabase
        .from('users_profile')
        .select('role, full_name')
        .eq('id', session.user.id)
        .single();

      if (!profile || !['admin', 'founder', 'strategist'].includes(profile.role)) {
        router.push('/');
        return;
      }

      setUserName(profile.full_name || session.user.email?.split('@')[0] || '');
      setLoading(false);
    })();
  }, [router, supabase]);

  // Ticker fetch + 60s refresh
  useEffect(() => {
    if (loading || previewMode) return;
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch('/api/ticker-stats', {
          headers: { Authorization: `Bearer ${tokenRef.current}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        if (!cancelled) {
          setTickerRows(j.rows || []);
          setTickerError(false);
        }
      } catch {
        if (!cancelled) setTickerError(true);
      }
    };

    load();
    const id = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [loading, previewMode]);

  // New batches fetch
  useEffect(() => {
    if (loading || previewMode) return;
    let cancelled = false;

    const loadBatches = async () => {
      const { data, error } = await supabase
        .from('submissions')
        .select(`
          id,
          batch_name,
          brand_id,
          creative_type,
          is_carousel,
          is_flexible,
          is_whitelist,
          file_count,
          created_at,
          batch_status,
          drive_folder_url,
          drive_sync_status,
          brands:brand_id (name, archived_at)
        `)
        .eq('batch_status', 'new')
        .order('created_at', { ascending: false })
        .limit(20);

      if (!cancelled && !error && data) {
        const mapped: NewBatch[] = (data as Array<{
          id: string;
          batch_name: string;
          brand_id: string;
          creative_type: string | null;
          is_carousel: boolean | null;
          is_flexible: boolean | null;
          is_whitelist: boolean | null;
          file_count: number | null;
          created_at: string;
          drive_folder_url: string | null;
          drive_sync_status: string | null;
          brands: { name?: string; archived_at?: string | null } | null;
        }>)
          .filter((r) => r.brands && !r.brands.archived_at)
          .map((r) => ({
            id: r.id,
            batch_name: r.batch_name,
            brand_id: r.brand_id,
            brand_name: r.brands?.name || 'Unknown',
            creative_type: r.creative_type || '',
            is_carousel: !!r.is_carousel,
            is_flexible: !!r.is_flexible,
            is_whitelist: !!r.is_whitelist,
            file_count: r.file_count || 0,
            created_at: r.created_at,
            drive_folder_url: r.drive_folder_url || null,
            drive_sync_status: r.drive_sync_status || null,
          }));
        setNewBatches(mapped);
      }
    };

    loadBatches();
    const id = setInterval(loadBatches, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [loading, previewMode, supabase]);

  // Aggregate ticker rows by brand (combine Meta + Google)
  const brandAggs = useMemo<BrandAgg[]>(() => {
    const map = new Map<string, BrandAgg>();
    for (const r of tickerRows) {
      const existing = map.get(r.brand_id);
      if (existing) {
        existing.spend += r.spend;
        existing.revenue += r.revenue;
        if (!existing.channels.includes(r.channel)) existing.channels.push(r.channel);
      } else {
        map.set(r.brand_id, {
          brand_id: r.brand_id,
          brand_name: r.brand_name,
          spend: r.spend,
          revenue: r.revenue,
          roas: 0,
          channels: [r.channel],
        });
      }
    }
    const rows = Array.from(map.values()).map((b) => ({
      ...b,
      roas: b.spend > 0 ? b.revenue / b.spend : 0,
    }));
    rows.sort((a, b) => b.spend - a.spend);
    return rows;
  }, [tickerRows]);

  // Brand options for new-batches filter
  const batchBrandOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const b of newBatches) seen.set(b.brand_id, b.brand_name);
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [newBatches]);

  const filteredNewBatches = useMemo(() => {
    if (batchFilter === 'all') return newBatches;
    return newBatches.filter((b) => b.brand_id === batchFilter);
  }, [newBatches, batchFilter]);

  if (loading) return <DashboardSkeleton />;

  const spendTotal = brandAggs.reduce((sum, brand) => sum + brand.spend, 0);
  const revenueTotal = brandAggs.reduce((sum, brand) => sum + brand.revenue, 0);
  const blended = spendTotal > 0 ? revenueTotal / spendTotal : 0;

  // Build ticker text repeated to feel continuous
  const tickerItems = tickerRows.length === 0
    ? [{ key: 'empty', text: tickerError ? 'Ticker offline — retrying' : 'Loading live spend…' }]
    : tickerRows.map((r) => ({
        key: `${r.brand_id}-${r.channel}`,
        brand: r.brand_name,
        channel: r.channel === 'meta' ? 'META' : 'GOOGLE',
        spend: fmtMoney(r.spend),
        roas: fmtRoas(r.roas),
        positive: r.roas >= 1,
      }));

  return (
    <Navbar>
      <div className="min-h-screen pb-24 text-brand-text-primary">
      <div className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
        <div className="mb-14 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <SectionHeading
            as="h1"
            eyebrow="Command Center"
            title={userName ? `Welcome back, ${userName}` : 'Welcome back'}
            accent="at a glance."
            lede={
              previewMode
                ? 'Sample rows so the layout can be reviewed. These figures are not live spend.'
                : 'Today’s Meta and Google spend, rolled up by brand, in USD.'
            }
          />
          {previewMode ? (
            <PreviewNote />
          ) : (
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-brand-text-secondary">
              <span className="mr-2 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-brand-gold align-middle" />
              Live · today
            </p>
          )}
        </div>

        <section className="mb-16">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiCard value={fmtMoney(spendTotal)} caption="Spend" description="Meta and Google, today" />
            <KpiCard value={fmtMoney(revenueTotal)} caption="Revenue" description="Attributed to that spend" />
            <KpiCard
              value={spendTotal > 0 ? fmtRoas(blended) : '—'}
              caption="Blended ROAS"
              description="Revenue divided by spend"
            />
            <KpiCard value={String(brandAggs.length)} caption="Brands" description="Reporting spend today" />
          </div>
          <p className="mt-4 font-mono text-xs text-brand-text-secondary">
            Today, in USD. ROAS is revenue divided by spend. Sage is 1.0× or better.
          </p>
        </section>

        <section className="mb-16">
          <SectionHeading
            index="01"
            eyebrow="The tape"
            title="Where the spend"
            accent="landed."
            lede="The longest bar is the brand with the most spend. Sage ROAS is at or above 1.0×. Coral is under it."
          />
          <Panel className="mt-8 p-6 md:p-8">
            {brandAggs.length === 0 ? (
              <p className="text-sm text-brand-text-secondary">{tickerError ? 'No data available.' : 'Loading…'}</p>
            ) : (
              <CompareBars
                format={fmtMoney}
                rows={brandAggs.map((b) => ({
                  id: b.brand_id,
                  label: b.brand_name,
                  value: b.spend,
                  mark: b.spend > 0 ? `${fmtRoas(b.roas)} ROAS` : '—',
                  tone: b.spend <= 0 ? 'muted' : b.roas >= 1 ? 'sage' : 'coral',
                  detail: `${b.channels.map((c) => (c === 'meta' ? 'Meta' : 'Google')).join(' · ')} · Revenue ${fmtMoney(b.revenue)}`,
                }))}
              />
            )}
          </Panel>
        </section>

        <section>
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <SectionHeading
              index="02"
              eyebrow="The queue"
              title="New batches"
              accent="waiting to build."
              lede={`${newBatches.length} awaiting build.`}
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="rounded-lg border border-line-strong bg-transparent px-4 py-2 text-sm font-semibold text-brand-text-primary focus:outline-none"
              >
                <option value="all">All brands</option>
                {batchBrandOptions.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>

              <Link href="/admin" className={buttonClass}>
                View queue <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <Panel className="overflow-hidden">
          {filteredNewBatches.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-brand-text-secondary">
              No new batches in the queue.
            </div>
          ) : (
            <ul>
              {filteredNewBatches.map((b) => {
                const typeLabel = b.creative_type || 'Standard';
                return (
                  <li
                    key={b.id}
                    className="flex items-center gap-4 border-t border-line px-6 py-4 transition-colors first:border-t-0 hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-brand-text-primary">{b.brand_name}</span>
                        <span className="rounded-full bg-brand-gold/10 px-2 py-0.5 font-mono text-xs text-brand-gold">
                          {b.batch_name}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-sm text-brand-text-secondary">
                        <BatchKindBadges isCarousel={b.is_carousel} isFlexible={b.is_flexible} isPartnership={b.is_whitelist} />
                        {!b.is_carousel && !b.is_flexible ? <span>{typeLabel}</span> : null}
                        <span>·</span>
                        <span>{b.file_count} file{b.file_count === 1 ? '' : 's'}</span>
                        <span>·</span>
                        <span>{timeAgo(b.created_at)}</span>
                      </div>
                    </div>
                    {b.drive_sync_status === 'synced' && b.drive_folder_url ? (
                      <a
                        href={b.drive_folder_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${buttonClass} shrink-0 text-chart-sage`}
                      >
                        Open in Dropbox →
                      </a>
                    ) : b.drive_sync_status === 'pending' || b.drive_sync_status === 'syncing' || b.drive_sync_status === 'partial' || b.drive_sync_status === 'failed' ? (
                      <button
                        onClick={async (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const btn = e.currentTarget;
                          const orig = btn.textContent;
                          btn.textContent = 'Syncing…';
                          btn.disabled = true;
                          try {
                            const { data: { session } } = await supabase.auth.getSession();
                            await fetch('/api/submissions/sync-drive', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                ...(session?.access_token
                                  ? { Authorization: `Bearer ${session.access_token}` }
                                  : {}),
                              },
                              body: JSON.stringify({ submission_id: b.id }),
                            });
                            btn.textContent = 'Synced!';
                            btn.style.color = '#22C55E';
                          } catch {
                            btn.textContent = orig || 'Retry';
                            btn.disabled = false;
                          }
                        }}
                        className={`${buttonClass} shrink-0 ${
                          b.drive_sync_status === 'failed' ? 'text-chart-coral'
                            : b.drive_sync_status === 'partial' ? 'text-brand-gold'
                            : 'text-brand-gold'
                        }`}
                      >
                        {b.drive_sync_status === 'failed' ? 'Failed — Retry'
                          : b.drive_sync_status === 'partial' ? 'Partial — Retry'
                          : b.drive_sync_status === 'syncing' ? 'Stuck — Retry'
                          : 'Queued — Sync Now'}
                      </button>
                    ) : (
                      <Link
                        href="/admin"
                        className={`${buttonClass} shrink-0`}
                      >
                        Open →
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          </Panel>
        </section>
      </div>

      {/* SportsCenter-style ticker */}
      <div className="fixed bottom-0 left-0 right-0 z-40 h-14 overflow-hidden border-t border-brand-gold/30 bg-brand-bg/95 backdrop-blur-md">
        <div className="flex h-full items-center">
          <div className="flex h-full flex-shrink-0 items-center bg-brand-gold px-4 font-mono text-xs font-semibold uppercase tracking-[0.16em] text-brand-bg">
            Live · today
          </div>
          <div className="relative flex-1 overflow-hidden">
            <div className="ticker-track flex items-center gap-12 whitespace-nowrap px-6 py-4">
              {[...tickerItems, ...tickerItems, ...tickerItems].map((item, i) => (
                <div key={`${item.key}-${i}`} className="flex items-center gap-3 text-sm">
                  {'brand' in item ? (
                    <>
                      <span className="font-semibold text-brand-text-primary">{item.brand}</span>
                      <span className={`rounded-full border px-2.5 py-1 font-mono text-xs tracking-[0.12em] ${item.channel === 'META' ? 'border-brand-gold/40 text-brand-gold' : 'border-chart-brown/60 text-chart-cream'}`}>
                        {item.channel}
                      </span>
                      <span className="text-brand-text-secondary">Spend</span>
                      <span className="text-brand-text-primary">{item.spend}</span>
                      <span className="text-brand-text-secondary">·</span>
                      <span className="text-brand-text-secondary">ROAS</span>
                      <span className={item.positive ? 'text-chart-sage' : 'text-chart-coral'}>{item.roas}</span>
                      <span className="text-line-strong">|</span>
                    </>
                  ) : (
                    <span className="text-brand-text-secondary">{item.text}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        <style jsx>{`
          .ticker-track {
            animation: ticker-scroll 80s linear infinite;
            width: max-content;
          }
          @keyframes ticker-scroll {
            0% { transform: translateX(0); }
            100% { transform: translateX(-33.333%); }
          }
        `}</style>
      </div>
      </div>
    </Navbar>
  );
}
