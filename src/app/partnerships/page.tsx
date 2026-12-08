'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader } from 'lucide-react';
import Navbar from '@/components/Navbar';
import BrandMenu from '@/components/BrandMenu';
import PreviewNote from '@/components/ui/PreviewNote';
import SectionHeading from '@/components/ui/SectionHeading';
import { createClient } from '@/lib/supabase';
import {
  canEditPartnershipUsageEnd,
  chicagoToday,
  partnershipBrandIsListed,
  partnershipCreatorLabel,
  rightsEndSave,
  usageEndSaveDecision,
  sortUsageRights,
  usageRightsDaysLeft,
  usageRightsEndText,
  usageRightsStartText,
  usageRightsStatus,
  type UsageRightsStatus,
} from '@/lib/partnerships';
import { shiftIsoDate } from '@/lib/usage-end-date';

interface UsageViewer {
  role: string;
  userId: string;
  brandId: string | null;
}

interface UsageRow {
  id: string;
  brandId: string;
  userId: string;
  brandName: string;
  creatorHandle: string | null;
  creatorName: string | null;
  usage_start_date: string | null;
  usage_end_date: string | null;
  usage_perpetual: boolean;
}

const SELECT = `
  id, brand_id, user_id, creator_name, creator_social_handle,
  usage_start_date, usage_end_date, usage_perpetual,
  brands:brand_id (name, archived_at)
`;

function previewRows(today: string): UsageRow[] {
  return [
    {
      id: 'soon',
      brandId: 'brand-mintier',
      userId: 'preview',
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
      userId: 'preview',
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
      userId: 'preview',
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
      userId: 'preview',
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
      userId: 'preview',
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
      userId: 'preview',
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

function storedEnd(value: string | null): string {
  const day = (value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '';
}

function RightsEndCell({
  row,
  preview,
  onApply,
  onRevert,
}: {
  row: UsageRow;
  preview: boolean;
  onApply: (id: string, usageEndDate: string | null, usagePerpetual: boolean) => void;
  onRevert: (id: string, usageEndDate: string | null, usagePerpetual: boolean) => void;
}) {
  const saved = storedEnd(row.usage_end_date);
  const [draft, setDraft] = useState(saved);
  const [cellError, setCellError] = useState<string | null>(null);
  const [cellNote, setCellNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const committed = useRef(saved);

  useEffect(() => {
    const next = storedEnd(row.usage_end_date);
    setDraft(next);
    committed.current = next;
  }, [row.id, row.usage_end_date]);

  const commit = async (value: string) => {
    if (busy || value === committed.current) return;
    const mapped = rightsEndSave({
      value,
      usageStartDate: row.usage_start_date,
      usagePerpetual: row.usage_perpetual,
    });
    if (!mapped.ok) {
      setDraft(committed.current);
      setCellError(mapped.error);
      return;
    }
    const previousEnd = row.usage_end_date;
    const previousPerpetual = row.usage_perpetual;
    const nextPerpetual = mapped.clearPerpetual ? false : row.usage_perpetual;
    setCellError(null);
    setCellNote(null);
    setDraft(mapped.usage_end_date || '');
    committed.current = mapped.usage_end_date || '';
    onApply(row.id, mapped.usage_end_date, nextPerpetual);
    if (preview) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/submissions/usage-task', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          submission_id: row.id,
          usage_end_date: mapped.usage_end_date,
          allow_past: true,
          ...(mapped.clearPerpetual ? { usage_perpetual: false } : {}),
        }),
      });
      const payload = await res.json().catch(() => ({})) as { saved?: boolean; notion?: string };
      const decision = usageEndSaveDecision({
        ok: res.ok,
        saved: payload.saved,
        notion: payload.notion,
      });
      if (decision === 'revert') {
        committed.current = storedEnd(previousEnd);
        setDraft(committed.current);
        onRevert(row.id, previousEnd, previousPerpetual);
        setCellError('Could not save');
        setCellNote(null);
      } else if (decision === 'notion-failed') {
        setCellError(null);
        setCellNote('Saved. Notion will retry.');
      } else {
        setCellError(null);
        setCellNote(null);
      }
    } catch {
      committed.current = storedEnd(previousEnd);
      setDraft(committed.current);
      onRevert(row.id, previousEnd, previousPerpetual);
      setCellError('Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="date"
        aria-label={`Rights end for ${partnershipCreatorLabel(row.creatorHandle, row.creatorName)}`}
        value={draft}
        disabled={busy}
        onChange={(event) => {
          setDraft(event.target.value);
          void commit(event.target.value);
        }}
        onBlur={(event) => {
          void commit(event.currentTarget.value);
        }}
        className="h-10 w-full max-w-[13rem] rounded-md px-3 text-base text-brand-text-primary disabled:opacity-50"
        style={{
          colorScheme: 'dark',
          backgroundColor: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      />
      {draft ? (
        <button
          type="button"
          aria-label={`Clear rights end for ${partnershipCreatorLabel(row.creatorHandle, row.creatorName)}`}
          disabled={busy}
          onClick={() => {
            setDraft('');
            void commit('');
          }}
          className="text-base text-brand-text-secondary disabled:opacity-50"
        >
          ×
        </button>
      ) : null}
      {cellError ? <span className="text-xs text-chart-coral">{cellError}</span> : null}
      {cellNote ? <span className="text-xs text-brand-text-secondary">{cellNote}</span> : null}
    </div>
  );
}

export default function PartnershipsPage() {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [viewer, setViewer] = useState<UsageViewer | null>(null);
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
      setViewer({ role: 'admin', userId: 'preview', brandId: null });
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
    setViewer({
      role: profile.role,
      userId: session.user.id,
      brandId: profile.brand_id,
    });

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
          userId: String(row.user_id || ''),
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

  const applyEnd = (id: string, usageEndDate: string | null, usagePerpetual: boolean) => {
    setRows((current) => current.map((row) => (
      row.id === id ? { ...row, usage_end_date: usageEndDate, usage_perpetual: usagePerpetual } : row
    )));
  };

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
      <div className="min-h-screen w-full p-6 text-brand-text-primary md:p-8">
        <div className="mb-8 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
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
          <table className="w-full min-w-[56rem] border-collapse text-left text-base">
            <thead>
              <tr className="border-b border-line font-mono text-sm uppercase tracking-[0.16em] text-brand-text-secondary">
                <th className="min-w-[11rem] px-4 py-4 font-medium">Creator</th>
                <th className="min-w-[9rem] px-4 py-4 font-medium">Brand</th>
                <th className="min-w-[9rem] px-4 py-4 font-medium">Rights start</th>
                <th className="min-w-[14rem] px-4 py-4 font-medium">Rights end</th>
                <th className="min-w-[7rem] px-4 py-4 font-medium">Days left</th>
                <th className="min-w-[10rem] px-4 py-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-base text-brand-text-secondary">
                    No partnerships.
                  </td>
                </tr>
              ) : tableRows.map((row) => {
                const days = usageRightsDaysLeft(today, row);
                const status = usageRightsStatus(today, row);
                return (
                  <tr key={row.id} className="border-b border-line">
                    <td className="px-4 py-4 text-base text-brand-text-primary">
                      {partnershipCreatorLabel(row.creatorHandle, row.creatorName)}
                    </td>
                    <td className="px-4 py-4 text-base text-brand-text-secondary">{row.brandName || '—'}</td>
                    <td className="px-4 py-4 text-base text-brand-text-secondary">{usageRightsStartText(row.usage_start_date)}</td>
                    <td className="px-4 py-4 text-base text-brand-text-secondary">
                      {viewer && canEditPartnershipUsageEnd(viewer, row) ? (
                        <RightsEndCell
                          row={row}
                          preview={previewMode}
                          onApply={applyEnd}
                          onRevert={applyEnd}
                        />
                      ) : usageRightsEndText(row)}
                    </td>
                    <td className="px-4 py-4 text-base tabular-nums text-brand-text-primary">{days === null ? '' : days}</td>
                    <td className={`px-4 py-4 text-base ${statusClass(status)}`}>{status}</td>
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
