'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader } from 'lucide-react';
import Navbar from '@/components/Navbar';
import BrandMenu from '@/components/BrandMenu';
import PreviewNote from '@/components/ui/PreviewNote';
import SectionHeading from '@/components/ui/SectionHeading';
import { createClient } from '@/lib/supabase';
import {
  chicagoToday,
  partnershipBrandIsListed,
  partnershipCreatorLabel,
  sortUsageRights,
  usageRightsDaysLeft,
  usageRightsEndText,
  usageRightsStartText,
  usageRightsStatus,
  type UsageRightsStatus,
} from '@/lib/partnerships';
import { shiftIsoDate } from '@/lib/usage-end-date';

interface UsageRow {
  id: string;
  brandId: string;
  brandName: string;
  creatorHandle: string | null;
  creatorName: string | null;
  usage_start_date: string | null;
  usage_end_date: string | null;
  usage_perpetual: boolean;
}

const SELECT = `
  id, brand_id, creator_name, creator_social_handle,
  usage_start_date, usage_end_date, usage_perpetual,
  brands:brand_id (name, archived_at)
`;

function previewRows(today: string): UsageRow[] {
  return [
    {
      id: 'soon',
      brandId: 'brand-mintier',
      brandName: 'Mintier',
      creatorHandle: '@alyssalynch',
      creatorName: 'Alyssa',
      usage_start_date: shiftIsoDate(today, -20),
      usage_end_date: shiftIsoDate(today, 6),
      usage_perpetual: false,
    },
    {
      id: 'thirty',
      brandId: 'brand-mintier',
      brandName: 'Mintier',
      creatorHandle: '@lee',
      creatorName: 'Lee',
      usage_start_date: shiftIsoDate(today, -10),
      usage_end_date: shiftIsoDate(today, 30),
      usage_perpetual: false,
    },
    {
      id: 'active',
      brandId: 'brand-other',
      brandName: 'Sample',
      creatorHandle: '@noor',
      creatorName: 'Noor',
      usage_start_date: shiftIsoDate(today, -5),
      usage_end_date: shiftIsoDate(today, 60),
      usage_perpetual: false,
    },
    {
      id: 'forever',
      brandId: 'brand-mintier',
      brandName: 'Mintier',
      creatorHandle: '@sam',
      creatorName: 'Sam',
      usage_start_date: shiftIsoDate(today, -40),
      usage_end_date: null,
      usage_perpetual: true,
    },
    {
      id: 'open',
      brandId: 'brand-other',
      brandName: 'Sample',
      creatorHandle: null,
      creatorName: 'Jules',
      usage_start_date: null,
      usage_end_date: null,
      usage_perpetual: false,
    },
    {
      id: 'over',
      brandId: 'brand-mintier',
      brandName: 'Mintier',
      creatorHandle: '@ari',
      creatorName: 'Ari',
      usage_start_date: shiftIsoDate(today, -90),
      usage_end_date: shiftIsoDate(today, -4),
      usage_perpetual: false,
    },
  ];
}

function statusClass(status: UsageRightsStatus): string {
  if (status === 'Expiring soon') return 'text-brand-gold';
  if (status === 'Active') return 'text-chart-sage';
  if (status === 'Expired') return 'text-chart-coral';
  return 'text-brand-text-secondary';
}

export default function PartnershipsPage() {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [rows, setRows] = useState<UsageRow[]>([]);
  const [brandFilter, setBrandFilter] = useState('all');

  const load = useCallback(async () => {
    const today = chicagoToday();
    if (
      process.env.NODE_ENV !== 'production'
      && typeof window !== 'undefined'
      && new URLSearchParams(window.location.search).get('preview') === '1'
    ) {
      setPreviewMode(true);
      setIsAdmin(true);
      setRows(previewRows(today));
      setLoading(false);
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      router.push('/');
      return;
    }
    const { data: profile } = await supabase
      .from('users_profile')
      .select('role, brand_id')
      .eq('id', session.user.id)
      .single();
    if (!profile || !['admin', 'strategist', 'founder'].includes(profile.role)) {
      router.push('/dashboard');
      return;
    }
    const admin = profile.role === 'admin';
    setIsAdmin(admin);

    let query = supabase
      .from('submissions')
      .select(SELECT)
      .eq('is_whitelist', true);
    if (!admin && profile.brand_id) query = query.eq('brand_id', profile.brand_id);

    const { data, error: loadError } = await query;
    if (loadError) {
      setError(loadError.message);
      setLoading(false);
      return;
    }
    const mapped: UsageRow[] = ((data || []) as unknown as Array<Record<string, unknown>>)
      .filter((row) => partnershipBrandIsListed(row.brands as { archived_at?: string | null } | null))
      .map((row) => {
        const brand = row.brands as { name?: string } | null;
        return {
          id: String(row.id),
          brandId: String(row.brand_id || ''),
          brandName: brand?.name || '',
          creatorHandle: (row.creator_social_handle as string | null) || null,
          creatorName: (row.creator_name as string | null) || null,
          usage_start_date: (row.usage_start_date as string | null) || null,
          usage_end_date: (row.usage_end_date as string | null) || null,
          usage_perpetual: !!row.usage_perpetual,
        };
      });
    setRows(mapped);
    setError(null);
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const brand = new URLSearchParams(window.location.search).get('brand');
    if (brand) setBrandFilter(brand);
  }, []);

  const today = chicagoToday();
  const brands = Array.from(
    new Map(rows.filter((row) => row.brandName).map((row) => [row.brandId, row.brandName])).entries(),
  );
  const knownBrand = brands.some(([id]) => id === brandFilter);
  const activeFilter = brandFilter !== 'all' && knownBrand ? brandFilter : 'all';
  const scoped = activeFilter === 'all' ? rows : rows.filter((row) => row.brandId === activeFilter);
  const tableRows = sortUsageRights(scoped, today);

  const selectBrand = (id: string) => {
    setBrandFilter(id);
    const params = new URLSearchParams(window.location.search);
    if (id === 'all') params.delete('brand');
    else params.set('brand', id);
    const query = params.toString();
    router.replace(query ? `/partnerships?${query}` : '/partnerships', { scroll: false });
  };

  if (loading) {
    return (
      <Navbar>
        <div className="flex min-h-screen items-center justify-center">
          <Loader className="h-8 w-8 animate-spin text-brand-gold" />
        </div>
      </Navbar>
    );
  }

  return (
    <Navbar>
      <div className="min-h-screen max-w-6xl px-6 py-12 text-brand-text-primary md:px-10 md:py-16">
        <div className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <SectionHeading
            as="h1"
            eyebrow="Partnerships"
            title="Usage rights"
            accent="in one list."
            lede="Creator, brand, and how many days are left."
          />
          {previewMode ? <PreviewNote /> : null}
          {isAdmin && brands.length > 0 ? (
            <BrandMenu
              brands={brands.map(([id, name]) => ({ id, name }))}
              value={activeFilter}
              onChange={selectBrand}
              allLabel={`All brands (${rows.length})`}
            />
          ) : null}
        </div>

        {error ? <p className="mb-6 text-sm text-chart-coral">{error}</p> : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line font-mono text-xs uppercase tracking-[0.16em] text-brand-text-secondary">
                <th className="px-3 py-3 font-medium">Creator</th>
                <th className="px-3 py-3 font-medium">Brand</th>
                <th className="px-3 py-3 font-medium">Rights start</th>
                <th className="px-3 py-3 font-medium">Rights end</th>
                <th className="px-3 py-3 font-medium">Days left</th>
                <th className="px-3 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-sm text-brand-text-secondary">
                    No partnerships.
                  </td>
                </tr>
              ) : tableRows.map((row) => {
                const days = usageRightsDaysLeft(today, row);
                const status = usageRightsStatus(today, row);
                return (
                  <tr key={row.id} className="border-b border-line">
                    <td className="px-3 py-3 text-sm text-brand-text-primary">
                      {partnershipCreatorLabel(row.creatorHandle, row.creatorName)}
                    </td>
                    <td className="px-3 py-3 text-sm text-brand-text-secondary">{row.brandName || '—'}</td>
                    <td className="px-3 py-3 text-sm text-brand-text-secondary">{usageRightsStartText(row.usage_start_date)}</td>
                    <td className="px-3 py-3 text-sm text-brand-text-secondary">{usageRightsEndText(row)}</td>
                    <td className="px-3 py-3 text-sm tabular-nums text-brand-text-primary">{days === null ? '' : days}</td>
                    <td className={`px-3 py-3 text-sm ${statusClass(status)}`}>{status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Navbar>
  );
}
