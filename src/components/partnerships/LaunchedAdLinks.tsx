'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { buttonClass } from '@/components/ui/styles';
import {
  appendMetaAdIds,
  collectPagedRows,
  commitMetaAdIds,
  partnershipBrandIsListed,
  partnershipCreatorLabel,
  removeMetaAdId,
  suggestPartnershipAds,
  toPgTextArray,
  type PartnershipLiveAd,
} from '@/lib/partnerships';
import { createClient } from '@/lib/supabase';

interface LaunchedRow {
  id: string;
  brandId: string;
  brandName: string;
  creatorName: string;
  creatorHandle: string | null;
  batchName: string;
  metaAdIds: string[];
  fileNames: string[];
}

const previewRows = (): LaunchedRow[] => [{
  id: 'batch-alyssa',
  brandId: 'brand-mintier',
  brandName: 'Mintier',
  creatorName: 'Alyssa Lynch',
  creatorHandle: '@alyssalynch',
  batchName: 'MIN_261105_0001',
  metaAdIds: [],
  fileNames: ['pin-point.mov'],
}];

const previewAds = (): PartnershipLiveAd[] => [0, 1, 2, 3, 4, 5].map((index) => ({
  brand_id: 'brand-mintier',
  ad_id: `ad-${index}`,
  ad_name: index % 2 === 0
    ? `pin-point_12-0${index + 1}-2026`
    : `pin-point_12-0${index + 1}-2026 - (1)`,
  last_active: '2026-12-08T08:00:00Z',
}));

/**
 * Launched partnership rows and their stem suggestions.
 * Link appends an id. Unlink removes that id. The other suggestions stay.
 */
export default function LaunchedAdLinks({ isAdmin }: { isAdmin: boolean }) {
  const [rows, setRows] = useState<LaunchedRow[]>([]);
  const [ads, setAds] = useState<PartnershipLiveAd[]>([]);
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const saveQueue = useRef(new Map<string, Promise<void>>());

  const load = useCallback(async () => {
    if (
      process.env.NODE_ENV !== 'production'
      && typeof window !== 'undefined'
      && new URLSearchParams(window.location.search).get('preview') === '1'
    ) {
      setPreview(true);
      setRows(previewRows());
      setAds(previewAds());
      return;
    }
    if (!isAdmin) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from('submissions')
      .select('id, batch_name, brand_id, creator_name, creator_social_handle, meta_ad_ids, brands:brand_id(name, archived_at), submission_files(file_name)')
      .eq('is_whitelist', true)
      .eq('batch_status', 'launched')
      .order('created_at', { ascending: false });
    if (error) {
      setMessage(error.message);
      return;
    }
    const mapped: LaunchedRow[] = ((data || []) as unknown as Array<Record<string, unknown>>)
      .filter((row) => partnershipBrandIsListed(row.brands as { archived_at?: string | null } | null))
      .map((row) => {
      const brand = row.brands as { name?: string } | null;
      const files = (row.submission_files as Array<{ file_name?: string }> | null) || [];
      return {
        id: String(row.id),
        brandId: String(row.brand_id || ''),
        brandName: brand?.name || '',
        creatorName: String(row.creator_name || ''),
        creatorHandle: (row.creator_social_handle as string | null) || null,
        batchName: String(row.batch_name || ''),
        metaAdIds: Array.isArray(row.meta_ad_ids) ? (row.meta_ad_ids as string[]) : [],
        fileNames: files.map((file) => file.file_name || '').filter(Boolean),
      };
    });
    setRows(mapped);
    const brandIds = Array.from(new Set(mapped.map((row) => row.brandId).filter(Boolean)));
    if (brandIds.length === 0) {
      setAds([]);
      return;
    }
    const loaded = await collectPagedRows<PartnershipLiveAd>((from, to) =>
      supabase
        .from('live_creatives')
        .select('brand_id, ad_id, ad_name, last_active')
        .eq('platform', 'meta')
        .in('brand_id', brandIds)
        .order('ad_id', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    if (loaded.error) {
      setMessage(loaded.error);
      return;
    }
    setAds(loaded.rows);
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeIds = (id: string, change: (current: string[]) => string[]) => {
    const previous = saveQueue.current.get(id) ?? Promise.resolve();
    const job = previous.catch(() => undefined).then(async () => {
      if (preview) {
        setRows((prev) => prev.map((row) => (
          row.id === id ? { ...row, metaAdIds: change(row.metaAdIds) } : row
        )));
        return;
      }
      const supabase = createClient();
      const result = await commitMetaAdIds({
        read: async () => {
          const { data, error } = await supabase
            .from('submissions')
            .select('meta_ad_ids')
            .eq('id', id)
            .maybeSingle();
          if (error) return { ids: null, error: error.message };
          if (!data) return { ids: null, error: 'Partnership not found' };
          const stored = data.meta_ad_ids;
          return { ids: Array.isArray(stored) ? stored as string[] : null, error: null };
        },
        writeIfUnchanged: async (seen, next) => {
          let query = supabase.from('submissions').update({ meta_ad_ids: next }).eq('id', id);
          query = seen === null
            ? query.is('meta_ad_ids', null)
            : query.filter('meta_ad_ids', 'eq', toPgTextArray(seen));
          const { data, error } = await query.select('id');
          if (error) return { wrote: false, error: error.message };
          return { wrote: (data || []).length > 0, error: null };
        },
        change,
      });
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setRows((prev) => prev.map((row) => (row.id === id ? { ...row, metaAdIds: result.ids } : row)));
    });
    saveQueue.current.set(id, job);
    return job;
  };

  if (!isAdmin && !preview) return null;

  return (
    <section className="mt-12">
      <h2 className="text-sm font-semibold text-[#F5F5F8]">Link launched ads</h2>
      <p className="mt-1 text-sm text-gray-400">Suggested Meta ads for launched partnerships. Linking one leaves the others.</p>
      {message ? <p className="mt-3 text-sm text-red-400">{message}</p> : null}
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">No launched partnerships yet.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((row) => {
            const suggestions = suggestPartnershipAds(row.brandId, row.fileNames, ads, row.metaAdIds);
            const handle = partnershipCreatorLabel(row.creatorHandle, row.creatorName);
            return (
              <li key={row.id} id={`link-${row.id}`} className="rounded-2xl border border-white/[0.06] px-4 py-3" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <p className="text-sm font-semibold text-[#F5F5F8]">{handle}</p>
                <p className="mt-1 text-xs text-gray-500">{row.brandName} · {row.batchName}</p>
                {row.metaAdIds.length > 0 ? (
                  <p className="mt-2 text-sm text-gray-300">Linked {row.metaAdIds.length}</p>
                ) : null}
                <div className="mt-2 space-y-2">
                  {suggestions.map((ad) => (
                    <div key={ad.ad_id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm text-gray-300">{ad.ad_name || ad.ad_id}</span>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => void changeIds(row.id, (current) => appendMetaAdIds(current, [ad.ad_id]))}
                      >
                        Link
                      </button>
                    </div>
                  ))}
                  {suggestions.length === 0 ? <p className="text-sm text-gray-500">No remaining suggestions.</p> : null}
                </div>
                {row.metaAdIds.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    {row.metaAdIds.map((id) => {
                      const name = ads.find((ad) => ad.brand_id === row.brandId && ad.ad_id === id)?.ad_name || id;
                      return (
                        <div key={id} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-sm text-gray-400">{name}</span>
                          <button
                            type="button"
                            className={buttonClass}
                            onClick={() => void changeIds(row.id, (current) => removeMetaAdId(current, id))}
                          >
                            Unlink
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {suggestions.length > 1 ? (
                  <button
                    type="button"
                    className={`${buttonClass} mt-3`}
                    onClick={() => void changeIds(row.id, (current) => appendMetaAdIds(current, suggestions.map((ad) => ad.ad_id)))}
                  >
                    Link all suggested
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
