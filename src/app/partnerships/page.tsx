'use client';

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Video } from 'lucide-react';
import Navbar from '@/components/Navbar';
import BrandMenu from '@/components/BrandMenu';
import PreviewNote from '@/components/ui/PreviewNote';
import SectionHeading from '@/components/ui/SectionHeading';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { createClient } from '@/lib/supabase';
import { writeSelectedBrand } from '@/lib/selected-brand';
import { useWorkspaceBrand } from '@/components/nav/use-workspace-brand';
import {
  canEditPartnershipUsageEnd,
  chicagoToday,
  collectPagedRows,
  PARTNER_AD_BRAND_EMBED,
  partnerAdBrandIsListed,
  partnershipBrandIsListed,
  groupPartnerAds,
  partnerSubmissionInsert,
  partnershipCreatorLabel,
  partnershipDetailModel,
  type PartnershipDetailModel,
  rightsEndSave,
  usageEndSaveDecision,
  splitUsageRights,
  usageRightsDaysLeft,
  usageRightsEndText,
  usageRightsStartText,
  usageRightsStatus,
  type UsageRightsStatus,
} from '@/lib/partnerships';
import { shiftIsoDate } from '@/lib/usage-end-date';
import { surfacePartnerCreator } from '@/lib/live-creatives/partnership';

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
  synthetic?: boolean;
  partnerAdIds?: string[];
}

interface PartnerAdRow {
  brandId: string;
  brandName: string;
  adId: string;
  adName: string | null;
  thumbnailUrl: string | null;
  handle: string | null;
}

const STORAGE_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL || '';

const SAMPLE_THUMB = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200"><rect width="160" height="200" fill="#1c1917"/><rect x="28" y="36" width="104" height="128" rx="8" fill="#c8b89a" opacity="0.45"/></svg>',
)}`;

function previewDetail(id: string): PartnershipDetailModel {
  if (id === 'soon') {
    return {
      ads: [
        { adId: 'ad-alyssa', name: 'serum reel', thumbnailUrl: SAMPLE_THUMB },
        { adId: 'ad-plain', name: 'serum static', thumbnailUrl: null },
      ],
      files: [
        { id: 'file-still', name: 'serum.png', kind: 'image', url: SAMPLE_THUMB },
        { id: 'file-reel', name: 'serum.mov', kind: 'video', url: '' },
      ],
      adCode: null,
      empty: false,
    };
  }
  if (id === 'meta:brand-mintier:aubreygavellowood') {
    return {
      ads: [{ adId: 'ad-aubrey', name: 'AUBREYGAVELOWOOD', thumbnailUrl: SAMPLE_THUMB }],
      files: [],
      adCode: null,
      empty: false,
    };
  }
  return { ads: [], files: [], adCode: null, empty: true };
}

const PREVIEW_PARTNER_ADS: PartnerAdRow[] = [
  {
    brandId: 'brand-mintier',
    brandName: 'Mintier',
    adId: 'ad-alyssa-new',
    adName: 'alyssalynch newer',
    thumbnailUrl: null,
    handle: 'alyssalynch',
  },
  {
    brandId: 'brand-mintier',
    brandName: 'Mintier',
    adId: 'ad-aubrey',
    adName: 'AUBREYGAVELOWOOD',
    thumbnailUrl: SAMPLE_THUMB,
    handle: 'aubreygavellowood',
  },
];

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

function AdThumb({ name, url }: { name: string; url: string | null }) {
  const [failed, setFailed] = useState(false);
  const show = Boolean(url) && !failed;
  return (
    <figure className="w-28 shrink-0">
      <div className="flex h-36 w-28 items-center justify-center overflow-hidden rounded-md border border-line bg-white/[0.04]">
        {show ? (
          // Stored live_creatives URL or a public creatives object. Not a live Meta call.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url || ''} alt={name} className="h-full w-full object-cover" onError={() => setFailed(true)} />
        ) : (
          <span className="px-2 text-center text-xs text-brand-text-secondary">No thumbnail</span>
        )}
      </div>
      <figcaption className="mt-2 line-clamp-2 text-sm text-brand-text-primary">{name}</figcaption>
    </figure>
  );
}

function FileThumb({ name, kind, url }: { name: string; kind: 'image' | 'video'; url: string }) {
  const [failed, setFailed] = useState(false);
  const showImage = kind === 'image' && Boolean(url) && !failed;
  return (
    <figure className="w-28 shrink-0">
      <div className="flex h-36 w-28 items-center justify-center overflow-hidden rounded-md border border-line bg-white/[0.04]">
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={name} className="h-full w-full object-cover" onError={() => setFailed(true)} />
        ) : kind === 'video' ? (
          <Video className="h-6 w-6 text-brand-gold" aria-hidden="true" />
        ) : (
          <span className="px-2 text-center text-xs text-brand-text-secondary">No thumbnail</span>
        )}
      </div>
      <figcaption className="mt-2 line-clamp-2 text-sm text-brand-text-primary">{name}</figcaption>
    </figure>
  );
}

function DetailBody({ detail }: { detail: PartnershipDetailModel | 'loading' | { error: string } }) {
  if (detail === 'loading') {
    return <p className="text-sm text-brand-text-secondary">Loading ads…</p>;
  }
  if ('error' in detail) {
    return <p className="text-sm text-chart-coral">{detail.error}</p>;
  }
  if (detail.empty) {
    return (
      <p className="text-sm text-brand-text-secondary">
        No ads linked yet.{' '}
        <Link href="/partnerships/new" className="text-brand-gold underline">
          Link them in Partner Ad Uploader.
        </Link>
      </p>
    );
  }
  return (
    <div className="space-y-6">
      {detail.ads.length > 0 ? (
        <div>
          <p className="mb-3 font-mono text-sm uppercase tracking-[0.16em] text-brand-text-secondary">Linked ads</p>
          <div className="flex flex-wrap gap-4">
            {detail.ads.map((ad) => (
              <AdThumb key={ad.adId} name={ad.name} url={ad.thumbnailUrl} />
            ))}
          </div>
        </div>
      ) : null}
      {detail.files.length > 0 ? (
        <div>
          <p className="mb-3 font-mono text-sm uppercase tracking-[0.16em] text-brand-text-secondary">Files</p>
          <div className="flex flex-wrap gap-4">
            {detail.files.map((file) => (
              <FileThumb key={file.id} name={file.name} kind={file.kind} url={file.url} />
            ))}
          </div>
        </div>
      ) : null}
      {detail.adCode ? (
        <div>
          <p className="mb-3 font-mono text-sm uppercase tracking-[0.16em] text-brand-text-secondary">Ad code</p>
          <pre className="whitespace-pre-wrap break-all text-sm text-brand-text-primary">{detail.adCode}</pre>
        </div>
      ) : null}
    </div>
  );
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
  ensureSubmission,
}: {
  row: UsageRow;
  preview: boolean;
  onApply: (id: string, usageEndDate: string | null, usagePerpetual: boolean) => void;
  onRevert: (id: string, usageEndDate: string | null, usagePerpetual: boolean) => void;
  ensureSubmission?: () => Promise<string | null>;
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
    let submissionId = row.id;
    if (ensureSubmission) {
      const ensured = await ensureSubmission();
      if (!ensured) {
        setDraft(committed.current);
        setCellError('Could not save');
        return;
      }
      submissionId = ensured;
    }
    const previousEnd = row.usage_end_date;
    const previousPerpetual = row.usage_perpetual;
    const nextPerpetual = mapped.clearPerpetual ? false : row.usage_perpetual;
    setCellError(null);
    setCellNote(null);
    setDraft(mapped.usage_end_date || '');
    committed.current = mapped.usage_end_date || '';
    onApply(submissionId, mapped.usage_end_date, nextPerpetual);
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
          submission_id: submissionId,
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
        onRevert(submissionId, previousEnd, previousPerpetual);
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
      onRevert(submissionId, previousEnd, previousPerpetual);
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

function PartnershipsSkeleton() {
  return (
    <Navbar>
      <div className="min-h-screen w-full p-6 md:p-8" aria-busy="true">
        <span className="sr-only">Loading…</span>
        <SkeletonBlock className="h-3 w-28" />
        <SkeletonBlock className="mt-4 h-10 w-72" />
        <SkeletonBlock className="mt-4 h-4 w-80 max-w-full" />
        <div className="mt-8 overflow-x-auto">
          <div className="min-w-[56rem]">
            <div className="grid grid-cols-6 gap-4 border-b border-line px-4 py-4">
              {Array.from({ length: 6 }, (_, index) => (
                <SkeletonBlock key={index} className="h-3 w-20" />
              ))}
            </div>
            {Array.from({ length: 6 }, (_, row) => (
              <div key={row} className="grid grid-cols-6 gap-4 border-b border-line px-4 py-4">
                <SkeletonBlock className="h-4 w-28" />
                <SkeletonBlock className="h-4 w-24" />
                <SkeletonBlock className="h-4 w-20" />
                <SkeletonBlock className="h-8 w-32" />
                <SkeletonBlock className="h-4 w-10" />
                <SkeletonBlock className="h-4 w-24" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Navbar>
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
  const [partnerAds, setPartnerAds] = useState<PartnerAdRow[]>([]);
  const createdSubmissions = useRef(new Map<string, Promise<string | null>>());
  const promotedRows = useRef(new Map<string, UsageRow>());

  const loadPartnerAds = useCallback(async (admin: boolean, brandId: string | null, submissions: readonly UsageRow[]) => {
    if (!admin && !brandId) return;
    const client = createClient();
    const loaded = await collectPagedRows<PartnerAdRow & { creator_handle: string | null }>((from, to) => {
      let query = client
        .from('live_creatives')
        .select(`brand_id, ad_id, ad_name, thumbnail_url, creator_handle, creator_handle_source, ${PARTNER_AD_BRAND_EMBED}`)
        .eq('platform', 'meta')
        .eq('is_partnership_ad', true)
        .is('brands.archived_at', null)
        .order('ad_id', { ascending: true })
        .order('id', { ascending: true });
      if (!admin && brandId) query = query.eq('brand_id', brandId);
      return query.range(from, to);
    });
    if (loaded.error) return;
    const mapped = new Map<string, PartnerAdRow>();
    for (const row of loaded.rows as unknown as Array<Record<string, unknown>>) {
      const adId = String(row.ad_id || '').trim();
      const brand = row.brands as { name?: string; slug?: string; archived_at?: string | null } | null;
      if (!adId || mapped.has(adId) || !partnerAdBrandIsListed(brand)) continue;
      const rowBrandId = String(row.brand_id || '');
      const handle = surfacePartnerCreator({
        adName: (row.ad_name as string | null) || null,
        creatorHandle: (row.creator_handle as string | null) || null,
        creatorHandleSource: (row.creator_handle_source as string | null) || null,
        brandId: rowBrandId,
        brandName: brand?.name || null,
        brandSlug: brand?.slug || null,
        existingRows: submissions,
      });
      if (!handle) continue;
      mapped.set(adId, {
        brandId: rowBrandId,
        brandName: brand?.name || '',
        adId,
        adName: (row.ad_name as string | null) || null,
        thumbnailUrl: (row.thumbnail_url as string | null) || null,
        handle,
      });
    }
    setPartnerAds(Array.from(mapped.values()));
  }, []);

  const ensurePartnerSubmission = (row: UsageRow) => {
    if (!row.synthetic) return Promise.resolve(row.id);
    const running = createdSubmissions.current.get(row.id);
    if (running) return running;
    const job = (async (): Promise<string | null> => {
      const client = createClient();
      const { data: { session } } = await client.auth.getSession();
      if (!session?.access_token) return null;
      const nameRes = await fetch('/api/batch-name', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ brand_id: row.brandId }),
      });
      const nameBody = await nameRes.json().catch(() => ({})) as { batch_name?: string };
      if (!nameRes.ok || !nameBody.batch_name) return null;
      const payload = partnerSubmissionInsert({
        userId: session.user.id,
        brandId: row.brandId,
        batchName: nameBody.batch_name,
        handle: row.creatorHandle || '',
        adIds: row.partnerAdIds || [],
      });
      const { data, error: insertError } = await client.from('submissions').insert(payload).select('id').single();
      if (insertError || !data?.id) return null;
      const realId = String(data.id);
      const created: UsageRow = {
        id: realId,
        brandId: row.brandId,
        userId: session.user.id,
        brandName: row.brandName,
        creatorHandle: row.creatorHandle,
        creatorName: row.creatorName,
        usage_start_date: null,
        usage_end_date: null,
        usage_perpetual: false,
      };
      promotedRows.current.set(realId, created);
      setRows((current) => (current.some((item) => item.id === realId) ? current : [...current, created]));
      setOpenIds((current) => current.map((id) => (id === row.id ? realId : id)));
      setDetails((current) => {
        if (!current[row.id]) return current;
        const next = { ...current, [realId]: current[row.id] };
        delete next[row.id];
        return next;
      });
      return realId;
    })();
    createdSubmissions.current.set(row.id, job);
    void job.then((id) => {
      if (!id) createdSubmissions.current.delete(row.id);
    });
    return job;
  };
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [expiredOpen, setExpiredOpen] = useState(false);
  const [details, setDetails] = useState<Record<string, PartnershipDetailModel | 'loading' | { error: string }>>({});
  const detailsRef = useRef(details);
  detailsRef.current = details;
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
      setPartnerAds(PREVIEW_PARTNER_ADS);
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
    void loadPartnerAds(admin, profile.brand_id, mapped);
  }, [loadPartnerAds, router, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const brand = new URLSearchParams(window.location.search).get('brand');
    if (brand) setBrandFilter(brand);
  }, []);

  const today = chicagoToday();
  const groupedPartners = groupPartnerAds({
    ads: partnerAds,
    submissions: rows,
  });
  const extraAdIds = new Map(groupedPartners.attachments.map((item) => [item.submissionId, item.adIds]));
  const displayRows: UsageRow[] = [
    ...rows.map((row) => ({ ...row, partnerAdIds: extraAdIds.get(row.id) || [] })),
    ...groupedPartners.unmatched.map((group) => ({
      id: `meta:${group.brandId}:${group.handle}`,
      brandId: group.brandId,
      userId: '',
      brandName: partnerAds.find((ad) => ad.brandId === group.brandId)?.brandName || '',
      creatorHandle: group.handle,
      creatorName: group.handle,
      usage_start_date: null,
      usage_end_date: null,
      usage_perpetual: false,
      synthetic: true,
      partnerAdIds: group.adIds,
    })),
  ];
  const brands = Array.from(
    new Map(displayRows.filter((row) => row.brandName).map((row) => [row.brandId, row.brandName])).entries(),
  );
  const knownBrand = brands.some(([id]) => id === brandFilter);
  const activeFilter = brandFilter !== 'all' && knownBrand ? brandFilter : 'all';
  const scoped = activeFilter === 'all' ? displayRows : displayRows.filter((row) => row.brandId === activeFilter);
  const { current: currentRows, expired: expiredRows } = splitUsageRights(scoped, today);

  const loadDetail = useCallback(async (row: UsageRow) => {
    if (detailsRef.current[row.id]) return;
    if (previewMode) {
      setDetails((current) => ({ ...current, [row.id]: previewDetail(row.id) }));
      return;
    }
    setDetails((current) => ({ ...current, [row.id]: 'loading' }));
    const client = createClient();
    if (row.synthetic) {
      const ids = (row.partnerAdIds || []).map((id) => id.trim()).filter(Boolean);
      const loaded = ids.length === 0 ? { rows: [], error: null } : await collectPagedRows<{ ad_id: string; ad_name: string | null; thumbnail_url: string | null }>(
        (from, to) => client
          .from('live_creatives')
          .select('ad_id, ad_name, thumbnail_url')
          .eq('brand_id', row.brandId)
          .eq('platform', 'meta')
          .in('ad_id', ids)
          .order('ad_id', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      );
      if (loaded.error) {
        setDetails((current) => ({ ...current, [row.id]: { error: 'Could not load ads.' } }));
        return;
      }
      setDetails((current) => ({
        ...current,
        [row.id]: partnershipDetailModel({
          metaAdIds: ids,
          files: [],
          liveAds: loaded.rows,
          storageBaseUrl: STORAGE_BASE,
        }),
      }));
      return;
    }
    const { data, error: loadError } = await client
      .from('submissions')
      .select(`
        meta_ad_ids, ad_code,
        submission_files (id, file_name, file_url, file_type, media_format)
      `)
      .eq('id', row.id)
      .maybeSingle();
    if (loadError || !data) {
      setDetails((current) => ({ ...current, [row.id]: { error: 'Could not load ads.' } }));
      return;
    }
    const record = data as unknown as Record<string, unknown>;
    const storedIds = Array.isArray(record.meta_ad_ids) ? record.meta_ad_ids as string[] : [];
    const metaAdIds = Array.from(new Set([...storedIds, ...(row.partnerAdIds || [])].map((id) => id.trim()).filter(Boolean)));
    const files = (record.submission_files as Array<{
      id?: string;
      file_name?: string | null;
      file_url?: string | null;
      file_type?: string | null;
      media_format?: string | null;
    }> | null) || [];
    let liveAds: Array<{ ad_id: string; ad_name: string | null; thumbnail_url: string | null }> = [];
    const ids = metaAdIds.map((id) => id.trim()).filter(Boolean);
    if (ids.length > 0 && row.brandId) {
      const loaded = await collectPagedRows<{ ad_id: string; ad_name: string | null; thumbnail_url: string | null }>(
        (from, to) => client
          .from('live_creatives')
          .select('ad_id, ad_name, thumbnail_url')
          .eq('brand_id', row.brandId)
          .eq('platform', 'meta')
          .in('ad_id', ids)
          .order('ad_id', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      );
      if (loaded.error) {
        setDetails((current) => ({ ...current, [row.id]: { error: 'Could not load ads.' } }));
        return;
      }
      liveAds = loaded.rows;
    }
    setDetails((current) => ({
      ...current,
      [row.id]: partnershipDetailModel({
        metaAdIds,
        adCode: (record.ad_code as string | null) || null,
        files,
        liveAds,
        storageBaseUrl: STORAGE_BASE,
      }),
    }));
  }, [previewMode]);

  const toggleRow = (row: UsageRow) => {
    setOpenIds((current) => (
      current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id]
    ));
    if (!detailsRef.current[row.id]) void loadDetail(row);
  };

  const applyEnd = (id: string, usageEndDate: string | null, usagePerpetual: boolean) => {
    setRows((current) => {
      const promoted = promotedRows.current.get(id);
      const base = current.some((row) => row.id === id) || !promoted ? current : [...current, promoted];
      return base.map((row) => (
        row.id === id ? { ...row, usage_end_date: usageEndDate, usage_perpetual: usagePerpetual } : row
      ));
    });
  };

  const selectBrand = (id: string, broadcast = true) => {
    setBrandFilter(id);
    const params = new URLSearchParams(window.location.search);
    if (id === 'all') params.delete('brand');
    else params.set('brand', id);
    const query = params.toString();
    router.replace(query ? `/partnerships?${query}` : '/partnerships', { scroll: false });
    if (broadcast && id !== 'all') writeSelectedBrand(id);
  };

  useWorkspaceBrand(
    isAdmin ? brands.map(([id]) => id) : [],
    (id) => selectBrand(id, false),
  );

  const rightsTable = (sectionRows: UsageRow[], emptyText: string) => (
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
          {sectionRows.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-base text-brand-text-secondary">
                {emptyText}
              </td>
            </tr>
          ) : sectionRows.map((row) => {
            const days = usageRightsDaysLeft(today, row);
            const status = usageRightsStatus(today, row);
            const open = openIds.includes(row.id);
            const label = partnershipCreatorLabel(row.creatorHandle, row.creatorName);
            const detailId = `partnership-detail-${row.id}`;
            return (
              <Fragment key={row.id}>
                <tr className="cursor-pointer border-b border-line" onClick={() => toggleRow(row)}>
                  <td className="px-4 py-4 text-base text-brand-text-primary">
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={detailId}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleRow(row);
                      }}
                      className="text-left text-base text-brand-text-primary"
                    >
                      {label}
                    </button>
                  </td>
                  <td className="px-4 py-4 text-base text-brand-text-secondary">{row.brandName || '—'}</td>
                  <td className="px-4 py-4 text-base text-brand-text-secondary">{usageRightsStartText(row.usage_start_date)}</td>
                  <td className="px-4 py-4 text-base text-brand-text-secondary">
                    {viewer && canEditPartnershipUsageEnd(viewer, row) ? (
                      <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                        <RightsEndCell
                          row={row}
                          preview={previewMode}
                          onApply={applyEnd}
                          onRevert={applyEnd}
                          ensureSubmission={row.synthetic && !previewMode ? () => ensurePartnerSubmission(row) : undefined}
                        />
                      </div>
                    ) : usageRightsEndText(row)}
                  </td>
                  <td className="px-4 py-4 text-base tabular-nums text-brand-text-primary">{days === null ? '' : days}</td>
                  <td className={`px-4 py-4 text-base ${statusClass(status)}`}>{status}</td>
                </tr>
                {open ? (
                  <tr id={detailId} className="border-b border-line">
                    <td colSpan={6} className="bg-white/[0.02] px-4 py-5">
                      <DetailBody detail={details[row.id] || 'loading'} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  if (loading) return <PartnershipsSkeleton />;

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
              allLabel={`All brands (${displayRows.length})`}
            />
          ) : null}
        </div>

        {error ? <p className="mb-6 text-sm text-chart-coral">{error}</p> : null}

        {rightsTable(currentRows, 'No current partnerships.')}
        {expiredRows.length > 0 ? (
          <section className="mt-10">
            <button
              type="button"
              aria-expanded={expiredOpen}
              aria-controls="expired-partnerships"
              onClick={() => setExpiredOpen((open) => !open)}
              className="font-mono text-sm uppercase tracking-[0.16em] text-brand-gold"
            >
              Expired ({expiredRows.length})
            </button>
            {expiredOpen ? (
              <div id="expired-partnerships" className="mt-4">
                {rightsTable(expiredRows, 'No expired partnerships.')}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </Navbar>
  );
}

