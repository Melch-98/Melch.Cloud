'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Loader, Upload } from 'lucide-react';
import Navbar from '@/components/Navbar';
import { createClient } from '@/lib/supabase';
import LaunchedAdLinks from '@/components/partnerships/LaunchedAdLinks';
import { partnershipSubmitError, submitPartnership, type PartnershipSubmitClient } from '@/lib/partnership-submit';
import { localToday } from '@/lib/usage-end-date';

const inputClass =
  'h-10 w-full rounded-lg px-3 text-sm text-[#F5F5F8] placeholder:text-gray-600 focus:outline-none';
const inputStyle: React.CSSProperties = {
  backgroundColor: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.08)',
};
const labelClass = 'mb-1.5 block text-sm font-medium text-[#ABABAB]';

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
  const [agreementLengthDays, setAgreementLengthDays] = useState('');
  const [perpetual, setPerpetual] = useState(false);
  const [rightsTerms, setRightsTerms] = useState('');
  const [platform, setPlatform] = useState('meta');
  const [adCode, setAdCode] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      if (
        process.env.NODE_ENV !== 'production'
        && typeof window !== 'undefined'
        && new URLSearchParams(window.location.search).get('preview') === '1'
      ) {
        setIsAdmin(true);
        setBrands([{ id: 'brand-mintier', name: 'Mintier' }]);
        setBrandId('brand-mintier');
        setLoading(false);
        return;
      }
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
      if (!cancelled) setIsAdmin(profile.role === 'admin');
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
    agreementLengthDays,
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
      agreementLengthDays,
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
      <div className="mx-auto max-w-3xl px-6 py-8">
        <Link href="/partnerships" className="inline-flex items-center gap-1.5 text-sm font-semibold" style={{ color: '#C8B89A' }}>
          <ChevronLeft className="h-4 w-4" />
          Usage rights tracker
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-[#F5F5F8]">Partner ad uploader</h1>
        <p className="mt-1 text-sm text-[#ABABAB]">
          Send files or an ad code. The code stays in Melch.Cloud and is not sent to Meta.
        </p>

        <form
          className="mt-6 space-y-5 rounded-2xl border border-white/[0.06] p-6"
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                  className="rounded-lg px-3 py-1.5 text-sm font-semibold"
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
          <div>
            <label htmlFor="partnership-length" className={labelClass}>Agreement length (days)</label>
            <input
              id="partnership-length"
              type="number"
              min={1}
              max={3650}
              inputMode="numeric"
              value={agreementLengthDays}
              onChange={(event) => setAgreementLengthDays(event.target.value)}
              placeholder="14"
              className={inputClass}
              style={inputStyle}
            />
            <p className="mt-1.5 text-sm text-gray-500">
              Optional. For files, the stop date is the day they accept plus this many days. A fixed end date still works until then. An ad code keeps the dates you enter.
            </p>
          </div>
          <label className="flex items-center gap-2.5 text-sm text-[#F5F5F8]">
            <input
              type="checkbox"
              checked={perpetual}
              onChange={(event) => {
                setPerpetual(event.target.checked);
                if (event.target.checked) setUsageEndDate('');
              }}
              className="h-4 w-4 accent-[#C8B89A]"
            />
            Perpetual
          </label>

          <div>
            <label htmlFor="partnership-rights" className={labelClass}>Rights terms</label>
            <textarea
              id="partnership-rights"
              value={rightsTerms}
              rows={3}
              onChange={(event) => setRightsTerms(event.target.value)}
              placeholder="Optional"
              className={`${inputClass} h-auto min-h-[5.5rem] py-2.5`}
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
              className="flex min-h-[96px] cursor-pointer flex-col items-center justify-center rounded-lg px-4 py-4 text-center"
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
              <Upload className="mb-1.5 h-5 w-5 text-[#C8B89A]" />
              <span className="text-sm text-[#F5F5F8]">Drop files here or browse</span>
              <span className="mt-0.5 text-sm text-gray-500">Up to 20. Leave this empty if you have an ad code.</span>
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
              <ul className="mt-3 space-y-2">
                {files.map((file) => (
                  <li key={file.name} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-gray-300" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
                    <span className="truncate">{file.name}</span>
                    <button type="button" className="shrink-0 text-sm font-semibold text-[#C8B89A]" onClick={() => setFiles(files.filter((item) => item !== file))}>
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
              className={`${inputClass} h-auto min-h-[6.5rem] py-2.5 disabled:opacity-40`}
              style={inputStyle}
            />
          </div>

          {error || blocker ? (
            <p className="text-sm text-red-400">{error || blocker}</p>
          ) : null}

          <button
            type="submit"
            disabled={Boolean(blocker) || submitting}
            className="h-11 w-full rounded-lg text-sm font-semibold disabled:opacity-40"
            style={{ backgroundColor: 'rgba(200,184,154,0.2)', color: '#C8B89A' }}
          >
            {submitting ? 'Saving…' : 'Submit partnership'}
          </button>
        </form>
        <LaunchedAdLinks isAdmin={isAdmin} />
      </div>
    </Navbar>
  );
}
