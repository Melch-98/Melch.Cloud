'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader, Upload } from 'lucide-react';
import Navbar from '@/components/Navbar';
import { createClient } from '@/lib/supabase';
import { partnershipSubmitError, submitPartnership, type PartnershipSubmitClient } from '@/lib/partnership-submit';
import { localToday } from '@/lib/usage-end-date';

const inputClass =
  'h-10 w-full rounded-lg px-3 text-sm text-[#F5F5F8] placeholder:text-gray-600 focus:outline-none';
const inputStyle: React.CSSProperties = {
  backgroundColor: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.08)',
};
const labelClass = 'mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-gray-500';

const PRODUCT_SHORTCUTS = ['Homepage', 'Shop All', 'No landing page'];

export default function NewPartnershipPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [brands, setBrands] = useState<Array<{ id: string; name: string }>>([]);
  const [brandId, setBrandId] = useState('');
  const [brandLocked, setBrandLocked] = useState(false);
  const [creatorName, setCreatorName] = useState('');
  const [creatorHandle, setCreatorHandle] = useState('');
  const [productLabel, setProductLabel] = useState('');
  const [usageStartDate, setUsageStartDate] = useState('');
  const [usageEndDate, setUsageEndDate] = useState('');
  const [perpetual, setPerpetual] = useState(false);
  const [rightsTerms, setRightsTerms] = useState('');
  const [platform, setPlatform] = useState('meta');
  const [adCode, setAdCode] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const supabase = createClient();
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
        if (!cancelled) {
          setBlocked('You do not have access to partnership uploads.');
          setLoading(false);
        }
        return;
      }
      if (profile.role === 'strategist') {
        const { data: perms } = await supabase
          .from('user_permissions')
          .select('can_upload')
          .eq('user_id', session.user.id)
          .single();
        if (perms && !perms.can_upload) {
          if (!cancelled) {
            setBlocked('You do not have permission to upload.');
            setLoading(false);
          }
          return;
        }
      }
      const { data } = await supabase
        .from('brands')
        .select('id, name')
        .is('archived_at', null)
        .order('name');
      if (cancelled) return;
      const rows = (data || []) as Array<{ id: string; name: string }>;
      setBrands(rows);
      if (profile.role !== 'admin' && profile.brand_id) {
        setBrandId(profile.brand_id);
        setBrandLocked(true);
      } else if (rows.length === 1) {
        setBrandId(rows[0].id);
      }
      setLoading(false);
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const today = localToday();
  const blocker = partnershipSubmitError({
    brandId,
    creatorName,
    creatorHandle,
    productLabel,
    usageStartDate,
    usageEndDate,
    perpetual,
    rightsTerms,
    platform,
    adCode,
    fileNames: files.map((file) => file.name),
    today,
  });

  const onSubmit = async () => {
    if (blocker || submitting) return;
    setSubmitting(true);
    setError(null);
    const supabase = createClient();
    const result = await submitPartnership({
      supabase: supabase as PartnershipSubmitClient,
      fetch,
    }, {
      brandId,
      creatorName,
      creatorHandle,
      productLabel,
      usageStartDate,
      usageEndDate,
      perpetual,
      rightsTerms,
      platform,
      adCode,
      files,
      today,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push(`/partnerships#batch-${result.submissionId}`);
  };

  if (loading) {
    return (
      <Navbar>
        <div className="min-h-screen flex items-center justify-center">
          <Loader className="w-8 h-8 text-[#C8B89A] animate-spin" />
        </div>
      </Navbar>
    );
  }

  if (blocked) {
    return (
      <Navbar>
        <div className="max-w-lg mx-auto px-6 py-16 text-center">
          <p className="text-sm text-gray-400">{blocked}</p>
        </div>
      </Navbar>
    );
  }

  return (
    <Navbar>
      <div className="max-w-xl mx-auto px-6 py-8">
        <Link href="/partnerships" className="text-xs font-semibold" style={{ color: '#C8B89A' }}>
          Partnerships
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-[#F5F5F8]">New partnership</h1>
        <p className="mt-1 text-sm text-[#ABABAB]">
          Send files or an ad code. The code stays in Melch.Cloud and is not sent to Meta.
        </p>

        <form
          className="mt-6 space-y-4 rounded-2xl border border-white/[0.06] p-5"
          style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}
          onSubmit={(event) => {
            event.preventDefault();
            void onSubmit();
          }}
        >
          <div>
            <label htmlFor="partnership-brand" className={labelClass}>Brand</label>
            <select
              id="partnership-brand"
              value={brandId}
              disabled={brandLocked}
              onChange={(event) => setBrandId(event.target.value)}
              className={inputClass}
              style={inputStyle}
            >
              <option value="">Choose a brand</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>{brand.name}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="partnership-creator" className={labelClass}>Creator name</label>
              <input id="partnership-creator" value={creatorName} onChange={(event) => setCreatorName(event.target.value)} className={inputClass} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="partnership-handle" className={labelClass}>Creator handle</label>
              <input id="partnership-handle" value={creatorHandle} onChange={(event) => setCreatorHandle(event.target.value)} placeholder="@creator" className={inputClass} style={inputStyle} />
            </div>
          </div>

          <div>
            <label htmlFor="partnership-product" className={labelClass}>Product</label>
            <input id="partnership-product" value={productLabel} onChange={(event) => setProductLabel(event.target.value)} placeholder="Product name" className={inputClass} style={inputStyle} />
            <div className="mt-2 flex flex-wrap gap-2">
              {PRODUCT_SHORTCUTS.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setProductLabel(label)}
                  className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    color: productLabel === label ? '#C8B89A' : '#ABABAB',
                    backgroundColor: productLabel === label ? 'rgba(200,184,154,0.15)' : 'transparent',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="partnership-start" className={labelClass}>Usage start</label>
              <input id="partnership-start" type="date" value={usageStartDate} onChange={(event) => setUsageStartDate(event.target.value)} className={inputClass} style={{ ...inputStyle, colorScheme: 'dark' }} />
            </div>
            <div>
              <label htmlFor="partnership-end" className={labelClass}>Usage end</label>
              <input
                id="partnership-end"
                type="date"
                value={perpetual ? '' : usageEndDate}
                min={today}
                disabled={perpetual}
                onChange={(event) => {
                  setUsageEndDate(event.target.value);
                  if (event.target.value) setPerpetual(false);
                }}
                className={`${inputClass} disabled:opacity-40`}
                style={{ ...inputStyle, colorScheme: 'dark' }}
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-[#F5F5F8]">
            <input
              type="checkbox"
              checked={perpetual}
              onChange={(event) => {
                setPerpetual(event.target.checked);
                if (event.target.checked) setUsageEndDate('');
              }}
              className="h-3.5 w-3.5 accent-[#C8B89A]"
            />
            Perpetual
          </label>

          <div>
            <label htmlFor="partnership-rights" className={labelClass}>Rights terms</label>
            <textarea
              id="partnership-rights"
              value={rightsTerms}
              rows={2}
              onChange={(event) => setRightsTerms(event.target.value)}
              placeholder="Optional"
              className={`${inputClass} h-auto py-2`}
              style={inputStyle}
            />
          </div>
          <div>
            <label htmlFor="partnership-platform" className={labelClass}>Platform</label>
            <input id="partnership-platform" value={platform} onChange={(event) => setPlatform(event.target.value)} className={inputClass} style={inputStyle} />
          </div>

          <div>
            <label className={labelClass}>Files</label>
            <label
              className="flex min-h-[76px] cursor-pointer flex-col items-center justify-center rounded-lg px-4 py-3 text-center"
              style={{ border: '1px dashed rgba(255,255,255,0.2)', backgroundColor: 'rgba(255,255,255,0.02)' }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (adCode.trim()) return;
                const next = Array.from(event.dataTransfer.files || []);
                if (next.length > 0) {
                  setAdCode('');
                  setFiles(next);
                }
              }}
            >
              <Upload className="mb-1 h-4 w-4 text-[#C8B89A]" />
              <span className="text-sm text-[#F5F5F8]">Drop files here or browse</span>
              <span className="text-[11px] text-gray-500">Up to 20. Leave this empty if you have an ad code.</span>
              <input
                type="file"
                multiple
                accept="image/*,video/*"
                className="sr-only"
                disabled={adCode.trim().length > 0}
                onChange={(event) => {
                  const next = Array.from(event.target.files || []);
                  if (next.length > 0) setAdCode('');
                  setFiles(next);
                }}
              />
            </label>
            {files.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {files.map((file) => (
                  <li key={file.name} className="flex items-center justify-between text-xs text-gray-400">
                    <span className="truncate">{file.name}</span>
                    <button type="button" className="text-[#C8B89A]" onClick={() => setFiles(files.filter((item) => item !== file))}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div>
            <label htmlFor="partnership-code" className={labelClass}>Ad code</label>
            <textarea
              id="partnership-code"
              value={adCode}
              rows={3}
              disabled={files.length > 0}
              onChange={(event) => setAdCode(event.target.value)}
              placeholder="Paste the creator's ad code"
              className={`${inputClass} h-auto py-2 disabled:opacity-40`}
              style={inputStyle}
            />
          </div>

          {error || blocker ? (
            <p className="text-xs text-red-400">{error || blocker}</p>
          ) : null}

          <button
            type="submit"
            disabled={Boolean(blocker) || submitting}
            className="h-10 w-full rounded-lg text-sm font-semibold disabled:opacity-40"
            style={{ backgroundColor: 'rgba(200,184,154,0.2)', color: '#C8B89A' }}
          >
            {submitting ? 'Saving…' : 'Submit partnership'}
          </button>
        </form>
      </div>
    </Navbar>
  );
}
