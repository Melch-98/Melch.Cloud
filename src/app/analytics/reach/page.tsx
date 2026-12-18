'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader } from 'lucide-react';
import Navbar from '@/components/Navbar';
import BrandMenu from '@/components/BrandMenu';
import PreviewNote from '@/components/ui/PreviewNote';
import SectionHeading from '@/components/ui/SectionHeading';
import ReachSpendPanel from '@/components/reach/ReachSpendPanel';
import { createClient } from '@/lib/supabase';
import { addDays, utcDay } from '@/lib/meta-reach/dates';
import { definitionFor, type ReachKind, type StoredReachDay } from '@/lib/meta-reach/series';
import { sampleReachRows } from '@/lib/meta-reach/sample';
import { readSelectedBrand, writeSelectedBrand } from '@/lib/selected-brand';
import { useWorkspaceBrand } from '@/components/nav/use-workspace-brand';

interface Brand {
  id: string;
  name: string;
  meta_ad_account_id?: string | null;
}

function defaultRange(today: string) {
  return { since: addDays(today, -89), until: today };
}

export default function ReachSpendPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [sample, setSample] = useState(false);
  const [authToken, setAuthToken] = useState('');
  const [brands, setBrands] = useState<Brand[]>([]);
  const [selectedBrandId, setSelectedBrandId] = useState('');
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [rows, setRows] = useState<StoredReachDay[]>([]);
  const [currency, setCurrency] = useState<string | null>(null);
  const [kind, setKind] = useState<ReachKind>('total');
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

  useWorkspaceBrand(
    brands.map((brand) => brand.id),
    (id) => setSelectedBrandId(id),
  );

  useEffect(() => {
    const today = utcDay();
    const initial = defaultRange(today);
    setSince(initial.since);
    setUntil(initial.until);
    const params = new URLSearchParams(window.location.search);
    if (process.env.NODE_ENV !== 'production' && params.get('sample') === '1') {
      setSample(true);
      setBrands([{ id: 'sample', name: 'Sample brand' }]);
      setSelectedBrandId('sample');
      setRows(sampleReachRows(today));
      setCurrency('USD');
      setKind('new_segment');
      setLoading(false);
      return;
    }

    (async () => {
      if (!supabase) {
        setError('Supabase is not configured');
        setLoading(false);
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/');
        return;
      }
      setAuthToken(session.access_token);
      const { data: profile } = await supabase
        .from('users_profile')
        .select('role, brand_id')
        .eq('id', session.user.id)
        .single();
      if (!profile || !['admin', 'strategist', 'founder'].includes(profile.role)) {
        router.push('/');
        return;
      }
      let query = supabase
        .from('brands')
        .select('id, name, meta_ad_account_id')
        .is('archived_at', null)
        .order('name');
      if (profile.role !== 'admin' && profile.brand_id) query = query.eq('id', profile.brand_id);
      const { data } = await query;
      const live = ((data || []) as Brand[]).filter((brand) => (brand.meta_ad_account_id || '').trim());
      setBrands(live);
      if (live.length) {
        const saved = readSelectedBrand();
        const pick = live.find((brand) => brand.id === saved) || live[0];
        setSelectedBrandId(pick.id);
      }
      setLoading(false);
    })();
  }, [router, supabase]);

  const load = useCallback(async () => {
    if (sample || !authToken || !selectedBrandId || !since || !until) return;
    setFetching(true);
    setError(null);
    setRows([]);
    try {
      const res = await fetch(
        `/api/meta-reach?brandId=${encodeURIComponent(selectedBrandId)}&since=${since}&until=${until}`,
        { headers: { Authorization: `Bearer ${authToken}` } },
      );
      const body = await res.json();
      if (!res.ok) {
        setRows([]);
        setKind('total');
        setError(body.error || 'Could not load reach');
        return;
      }
      setRows(body.rows || []);
      setCurrency(body.currency || null);
      setKind(body.reach_kind === 'new_segment' ? 'new_segment' : 'total');
      setSyncedAt(body.synced_at || null);
      setLastError(body.last_error || null);
    } catch (err) {
      setRows([]);
      setError(err instanceof Error ? err.message : 'Could not load reach');
    } finally {
      setFetching(false);
    }
  }, [authToken, sample, selectedBrandId, since, until]);

  useEffect(() => {
    load();
  }, [load]);

  const brandName = brands.find((brand) => brand.id === selectedBrandId)?.name || '';
  const headingKind: ReachKind = sample ? 'new_segment' : (rows.some((row) => row.day >= since && row.day <= until && row.new_reach !== null) ? 'new_segment' : kind);

  if (loading || !since || !until) {
    return (
      <Navbar>
        <div className="flex min-h-screen items-center justify-center">
          <Loader className="animate-spin text-brand-gold" />
        </div>
      </Navbar>
    );
  }

  const title = headingKind === 'new_segment' ? 'New reach' : 'Total reach';

  return (
    <Navbar>
      <div className="min-h-screen max-w-6xl px-6 pb-12 pt-20 md:px-10 md:py-16">
        <div className="mb-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <SectionHeading
            as="h1"
            index="01"
            eyebrow="Campaigns"
            title={title}
            accent="versus spend."
            lede={definitionFor(headingKind)}
          />
          <div className="flex flex-wrap items-center gap-2">
            {sample ? <PreviewNote /> : null}
            <BrandMenu
              brands={brands}
              value={selectedBrandId}
              onChange={(id) => {
                setSelectedBrandId(id);
                if (!sample) writeSelectedBrand(id);
              }}
            />
          </div>
        </div>

        {!brands.length ? (
          <p className="text-sm text-brand-text-secondary">No live brand has a Meta ad account.</p>
        ) : null}
        {error ? <p className="mb-6 text-sm text-chart-coral">{error}</p> : null}
        {fetching ? <p className="mb-4 text-xs text-brand-text-secondary">Loading stored days…</p> : null}

        {brandName ? (
          <ReachSpendPanel
            brandName={brandName}
            currency={currency}
            rows={rows}
            since={since}
            until={until}
            onRange={(nextSince, nextUntil) => {
              setSince(nextSince);
              setUntil(nextUntil);
            }}
            syncedAt={syncedAt}
            lastError={lastError}
            sample={sample}
          />
        ) : null}
      </div>
    </Navbar>
  );
}
