'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  Download,
  Hammer,
  Inbox,
  KeyRound,
  Loader,
  Plus,
  Rocket,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import BatchKindBadges from '@/components/BatchKindBadges';
import GoldTabs from '@/components/GoldTabs';
import { createClient } from '@/lib/supabase';
import {
  PARTNERSHIP_TOKEN_UNSET,
  agreementLengthError,
  approvalReadCopy,
  approvalStatusLabel,
  emptyResolution,
  shouldPollPartnershipApproval,
  type ApprovalDiagnostics,
} from '@/lib/partnership-approval';
import {
  EXPIRY_GROUP_LABEL,
  expiryGroup,
  groupPartnershipsByBrand,
  hidesPartnershipDownload,
  needsActionLabel,
  needsActionPartnerships,
  partnershipTrackerTab,
  rowsForPartnershipTab,
  runningStatus,
  usageEndLabel,
  type PartnershipTrackerTab,
} from '@/lib/partnerships';
import { localToday, usageEndDateError } from '@/lib/usage-end-date';

type BatchStatus = 'new' | 'building' | 'ready' | 'launched';

function previewBatches(): PartnershipBatch[] {
  const base = {
    creative_type: 'video',
    is_carousel: false,
    is_flexible: false,
    is_whitelist: true,
    file_count: 1,
    launched_at: null,
    usage_start_date: '2026-12-01',
    agreement_length_days: 14,
    permission_accepted_source: null,
    meta_permission_created_time: null,
    rights_terms: null,
    platform: 'meta',
    product_name: 'Serum',
    notion_page_url: null,
    meta_ad_ids: [] as string[],
    files: [{ id: 'file-1', file_name: 'clip.mp4', product_name: 'Serum' }],
  };
  return [
    {
      ...base,
      id: 'batch-active',
      batch_name: 'MNT_261201_0001',
      brand_id: 'brand-mintier',
      brand_name: 'Mintier',
      creator_name: 'Jane',
      creator_social_handle: '@jane',
      batch_status: 'launched',
      created_at: '2026-12-01T12:00:00Z',
      usage_end_date: '2026-12-20',
      usage_perpetual: false,
      permission_accepted_on: '2026-12-01',
      permission_status: 'APPROVED',
      partnership_delivery: 'files',
      ad_code: null,
    },
    {
      ...base,
      id: 'batch-ending',
      batch_name: 'MNT_261201_0002',
      brand_id: 'brand-mintier',
      brand_name: 'Mintier',
      creator_name: 'Sam',
      creator_social_handle: '@sam',
      batch_status: 'ready',
      created_at: '2026-12-02T12:00:00Z',
      usage_end_date: '2026-12-08',
      usage_perpetual: false,
      permission_accepted_on: '2026-11-24',
      permission_status: 'APPROVED',
      partnership_delivery: 'files',
      ad_code: null,
    },
    {
      ...base,
      id: 'batch-ended',
      batch_name: 'SMP_261101_0003',
      brand_id: 'brand-other',
      brand_name: 'Sample',
      creator_name: 'Ari',
      creator_social_handle: '@ari',
      batch_status: 'launched',
      created_at: '2026-11-10T12:00:00Z',
      usage_end_date: '2026-12-01',
      usage_perpetual: false,
      permission_accepted_on: '2026-11-17',
      permission_status: 'APPROVED',
      partnership_delivery: 'files',
      ad_code: null,
    },
    {
      ...base,
      id: 'batch-code',
      batch_name: 'MNT_261204_0004',
      brand_id: 'brand-mintier',
      brand_name: 'Mintier',
      creator_name: 'Jules',
      creator_social_handle: '@jules',
      batch_status: 'new',
      created_at: '2026-12-04T12:00:00Z',
      usage_end_date: '2026-12-31',
      usage_perpetual: false,
      permission_accepted_on: null,
      permission_status: null,
      partnership_delivery: 'ad_code',
      ad_code: 'AD-CODE-SAMPLE',
      file_count: 0,
      files: [],
    },
    {
      ...base,
      id: 'batch-pending',
      batch_name: 'SMP_261204_0005',
      brand_id: 'brand-other',
      brand_name: 'Sample',
      creator_name: 'Noor',
      creator_social_handle: '@noor',
      batch_status: 'building',
      created_at: '2026-12-04T15:00:00Z',
      usage_end_date: '2026-12-28',
      usage_perpetual: false,
      permission_accepted_on: null,
      permission_status: 'PENDING',
      partnership_delivery: 'files',
      ad_code: null,
    },
    {
      ...base,
      id: 'batch-notice',
      batch_name: 'MNT_261203_0006',
      brand_id: 'brand-mintier',
      brand_name: 'Mintier',
      creator_name: 'Lee',
      creator_social_handle: '@lee',
      batch_status: 'ready',
      created_at: '2026-12-03T12:00:00Z',
      usage_end_date: '2026-12-22',
      usage_perpetual: false,
      permission_accepted_on: '2026-12-03',
      permission_status: 'APPROVED',
      partnership_delivery: 'files',
      ad_code: null,
    },
  ];
}

interface PartnershipFile {
  id: string;
  file_name: string;
  product_name?: string | null;
}

interface PartnershipBatch {
  id: string;
  batch_name: string;
  brand_id: string;
  brand_name: string;
  creative_type: string;
  creator_name: string;
  creator_social_handle: string | null;
  is_carousel: boolean;
  is_flexible: boolean;
  is_whitelist: boolean;
  batch_status: BatchStatus;
  file_count: number;
  created_at: string;
  launched_at: string | null;
  usage_end_date: string | null;
  usage_start_date: string | null;
  usage_perpetual: boolean;
  agreement_length_days: number | null;
  permission_accepted_on: string | null;
  permission_status: string | null;
  permission_accepted_source: string | null;
  meta_permission_created_time: string | null;
  partnership_delivery: string | null;
  ad_code: string | null;
  rights_terms: string | null;
  platform: string | null;
  product_name: string | null;
  notion_page_url: string | null;
  meta_ad_ids: string[];
  files: PartnershipFile[];
}

const actionClass = 'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50';
const trackerFieldClass = 'h-10 min-w-0 rounded-lg px-3 text-sm text-[#F5F5F8] focus:outline-none disabled:opacity-50';
const trackerFieldStyle: React.CSSProperties = {
  backgroundColor: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(255,255,255,0.08)',
  colorScheme: 'dark',
};

const statusConfig: Record<BatchStatus, { label: string; color: string; bg: string; icon: typeof Inbox }> = {
  new: { label: 'New', color: '#C8B89A', bg: 'rgba(200,184,154,0.10)', icon: Inbox },
  building: { label: 'Building', color: '#9AADCC', bg: 'rgba(154,173,204,0.10)', icon: Hammer },
  ready: { label: 'Ready to Launch', color: '#9AC8A7', bg: 'rgba(154,200,167,0.10)', icon: Rocket },
  launched: { label: 'Launched', color: '#6B6560', bg: 'rgba(107,101,96,0.08)', icon: Archive },
};

const SELECT = `
  id, batch_name, brand_id, creative_type, creator_name, creator_social_handle,
  is_carousel, is_flexible, is_whitelist, batch_status, file_count, created_at, launched_at,
  usage_end_date, usage_start_date, usage_perpetual, agreement_length_days,
  permission_accepted_on, permission_status, permission_accepted_source, meta_permission_created_time,
  partnership_delivery, ad_code,
  rights_terms, platform, product_name, notion_page_url, meta_ad_ids,
  brands:brand_id (name, archived_at),
  submission_files (id, file_name, product_name)
`;

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function productOf(batch: PartnershipBatch): string | null {
  const own = batch.product_name?.trim();
  if (own) return own;
  const fromFile = batch.files.find((file) => file.product_name?.trim())?.product_name?.trim();
  return fromFile || null;
}

function PartnershipCard({
  batch,
  isAdmin,
  onStatus,
  onDownload,
  downloading,
  unread,
  running,
  onMarkRead,
  onSaveAds,
  onTermsSaved,
  brandUnreadable,
}: {
  batch: PartnershipBatch;
  isAdmin: boolean;
  onStatus: (id: string, status: BatchStatus) => void;
  onDownload: (id: string) => void;
  downloading: boolean;
  unread: boolean;
  running: string | null;
  onMarkRead: (id: string) => void;
  onSaveAds: (id: string, ids: string[]) => void;
  onTermsSaved: (id: string, patch: {
    agreement_length_days: number | null;
    permission_accepted_on: string | null;
    permission_status: string | null;
    permission_accepted_source: string | null;
    usage_end_date: string | null;
  }) => void;
  brandUnreadable: string | null;
}) {
  const [usageEndDate, setUsageEndDate] = useState((batch.usage_end_date || '').slice(0, 10));
  const [usageMessage, setUsageMessage] = useState('');
  const [usageBusy, setUsageBusy] = useState(false);
  const [length, setLength] = useState(batch.agreement_length_days ? String(batch.agreement_length_days) : '');
  const [acceptedOn, setAcceptedOn] = useState((batch.permission_accepted_on || '').slice(0, 10));
  const [termsMessage, setTermsMessage] = useState('');
  const [termsBusy, setTermsBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [adIds, setAdIds] = useState((batch.meta_ad_ids || []).join(', '));
  const [adsMessage, setAdsMessage] = useState('');
  const config = statusConfig[batch.batch_status];
  const endLabel = usageEndLabel(batch);
  const product = productOf(batch);
  const showDownload = !hidesPartnershipDownload(batch);
  const dateIsSet = endLabel !== null && endLabel !== 'Perpetual';
  const polled = shouldPollPartnershipApproval(batch);
  const statusLabel = (polled || batch.permission_accepted_on)
    ? approvalStatusLabel(batch.permission_status, batch.permission_accepted_on)
    : null;
  const computedStop = batch.partnership_delivery !== 'ad_code'
    && !batch.usage_perpetual
    && Boolean(batch.permission_accepted_on)
    && Boolean(batch.agreement_length_days);

  const saveUsageDate = async () => {
    const dateError = usageEndDateError(usageEndDate, localToday());
    if (dateError) {
      setUsageMessage(dateError);
      return;
    }
    setUsageBusy(true);
    setUsageMessage('');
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
          submission_id: batch.id,
          usage_end_date: usageEndDate || null,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUsageMessage(payload.error || 'Could not save the usage end date');
        return;
      }
      if (payload.taskOk === false) setUsageMessage('Saved. The usage task will retry.');
      else if (payload.action === 'updated') setUsageMessage('Notion due date updated');
      else if (payload.action === 'created') setUsageMessage('Notion task saved');
      else if (payload.action === 'missing_key') setUsageMessage('Saved. Notion is not configured yet.');
      else setUsageMessage('Saved');
    } catch {
      setUsageMessage('Saved date could not reach the usage task');
    } finally {
      setUsageBusy(false);
    }
  };

  const saveTerms = async (patch: { agreement_length_days?: number | null; permission_accepted_on?: string | null }) => {
    if ('agreement_length_days' in patch && patch.agreement_length_days !== null) {
      const lengthError = agreementLengthError(String(patch.agreement_length_days));
      if (lengthError) {
        setTermsMessage(lengthError);
        return;
      }
    }
    setTermsBusy(true);
    setTermsMessage('');
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/submissions/partnership-approval', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ submission_id: batch.id, ...patch }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTermsMessage(payload.error || 'Could not save');
        return;
      }
      const nextEnd = (payload.usage_end_date as string | null) || null;
      setUsageEndDate((nextEnd || '').slice(0, 10));
      setAcceptedOn(((payload.permission_accepted_on as string | null) || '').slice(0, 10));
      setLength(payload.agreement_length_days ? String(payload.agreement_length_days) : '');
      onTermsSaved(batch.id, {
        agreement_length_days: (payload.agreement_length_days as number | null) ?? null,
        permission_accepted_on: (payload.permission_accepted_on as string | null) || null,
        permission_status: (payload.permission_status as string | null) || null,
        permission_accepted_source: (payload.permission_accepted_source as string | null) || null,
        usage_end_date: nextEnd,
      });
      if (payload.taskOk === false) setTermsMessage('Saved. The usage task will retry.');
      else if (payload.action === 'updated') setTermsMessage('Saved. Notion due date updated');
      else setTermsMessage('Saved');
    } catch {
      setTermsMessage('Could not save');
    } finally {
      setTermsBusy(false);
    }
  };

  const copyCode = async () => {
    if (!batch.ad_code) return;
    try {
      await navigator.clipboard.writeText(batch.ad_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const metaParts = [
    batch.creator_name || 'No creator name',
    batch.creator_social_handle,
    product,
    `${batch.file_count} file${batch.file_count === 1 ? '' : 's'}`,
    timeAgo(batch.created_at),
    batch.platform ? batch.platform.toUpperCase() : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <article
      id={`batch-${batch.id}`}
      className="overflow-hidden rounded-xl"
      style={{
        backgroundColor: unread ? 'rgba(200,184,154,0.06)' : 'rgba(255,255,255,0.03)',
        border: unread ? '1px solid rgba(200,184,154,0.45)' : '1px solid rgba(255,255,255,0.06)',
      }}
    >
      {unread ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
          style={{ backgroundColor: 'rgba(200,184,154,0.12)', borderBottom: '1px solid rgba(200,184,154,0.28)' }}
        >
          <span className="font-medium" style={{ color: '#C8B89A' }}>Usage notice</span>
          <button
            type="button"
            onClick={() => onMarkRead(batch.id)}
            className="rounded-lg px-3 py-1.5 text-sm font-semibold"
            style={{ color: '#C8B89A', backgroundColor: 'rgba(200,184,154,0.16)' }}
          >
            Mark notice read
          </button>
        </div>
      ) : null}

      <div className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: config.color }} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {batch.brand_name ? (
                <span
                  className="rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{ backgroundColor: 'rgba(200,184,154,0.15)', color: '#C8B89A' }}
                >
                  {batch.brand_name}
                </span>
              ) : null}
              <span className="text-sm font-semibold text-[#F5F5F8]">{batch.batch_name}</span>
              <BatchKindBadges
                isCarousel={batch.is_carousel}
                isFlexible={batch.is_flexible}
                isPartnership
              />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-400">
              {metaParts.map((part, index) => (
                <span key={`${part}-${index}`} className="inline-flex items-center gap-2">
                  {index > 0 ? <span className="text-gray-600">·</span> : null}
                  {part}
                </span>
              ))}
            </div>
          </div>
          <span
            className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold"
            style={{ backgroundColor: config.bg, color: config.color }}
          >
            {config.label}
          </span>
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-gray-500" htmlFor={`length-${batch.id}`}>Agreement</label>
            <input
              id={`length-${batch.id}`}
              type="number"
              min={1}
              max={3650}
              inputMode="numeric"
              value={length}
              disabled={termsBusy}
              onChange={(event) => setLength(event.target.value)}
              placeholder="14"
              aria-label="Agreement length in days"
              className={`${trackerFieldClass} w-24`}
              style={trackerFieldStyle}
            />
            <span className="text-sm text-gray-500">days</span>
            <button
              type="button"
              disabled={termsBusy}
              onClick={() => void saveTerms({ agreement_length_days: length.trim() ? Number(length) : null })}
              className="rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50"
              style={{ color: '#C8B89A', backgroundColor: 'rgba(200,184,154,0.12)' }}
            >
              {termsBusy ? 'Saving…' : 'Save'}
            </button>
          </div>
          {polled || batch.permission_accepted_on ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <span className="text-gray-500">Approval</span>
              {brandUnreadable && !batch.permission_accepted_on ? (
                <span style={{ color: '#C8B89A' }}>Can&apos;t read Meta approvals</span>
              ) : statusLabel ? (
                <span style={{ color: statusLabel === 'Approved' ? '#9AC8A7' : '#C8B89A' }}>{statusLabel}</span>
              ) : batch.creator_social_handle ? (
                <span className="text-gray-400">Not checked yet</span>
              ) : (
                <span className="text-gray-400">Add a creator handle to check Meta</span>
              )}
              {batch.permission_accepted_on ? (
                <span className="text-gray-300">
                  Accepted {batch.permission_accepted_on.slice(0, 10)}
                  {batch.permission_accepted_source === 'manual' ? ' · corrected' : ''}
                </span>
              ) : null}
              {batch.meta_permission_created_time ? (
                <span className="text-gray-500">Meta created {batch.meta_permission_created_time.slice(0, 10)}</span>
              ) : null}
              {!endLabel && batch.agreement_length_days && !batch.permission_accepted_on ? (
                <span className="text-gray-400">Stop date sets when they accept</span>
              ) : null}
            </div>
          ) : null}
          {isAdmin && (polled || batch.permission_accepted_on) ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm text-gray-500" htmlFor={`accepted-${batch.id}`}>Accepted date</label>
              <input
                id={`accepted-${batch.id}`}
                type="date"
                value={acceptedOn}
                max={localToday()}
                disabled={termsBusy}
                onChange={(event) => setAcceptedOn(event.target.value)}
                aria-label="Accepted date"
                className={trackerFieldClass}
                style={trackerFieldStyle}
              />
              <button
                type="button"
                disabled={termsBusy}
                onClick={() => void saveTerms({ permission_accepted_on: acceptedOn || null })}
                className="rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50"
                style={{ color: '#C8B89A', backgroundColor: 'rgba(200,184,154,0.12)' }}
              >
                Save
              </button>
            </div>
          ) : null}
          {termsMessage ? <span className="text-sm text-gray-500">{termsMessage}</span> : null}
        </div>

        {endLabel || dateIsSet ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <span className="text-gray-500">Stop date</span>
            {batch.usage_start_date ? (
              <span className="text-gray-300">{batch.usage_start_date.slice(0, 10)} –</span>
            ) : null}
            {endLabel === 'Perpetual' ? (
              <span style={{ color: '#C8B89A' }}>Perpetual</span>
            ) : dateIsSet ? (
              <>
                <input
                  type="date"
                  value={usageEndDate}
                  min={computedStop ? undefined : localToday()}
                  disabled={usageBusy || computedStop}
                  onChange={(event) => setUsageEndDate(event.target.value)}
                  className={trackerFieldClass}
                  style={trackerFieldStyle}
                  aria-label="Stop date"
                />
                {computedStop ? (
                  <span className="text-sm text-gray-500">Stop date is the accept day plus the agreement length</span>
                ) : (
                  <button
                    type="button"
                    disabled={usageBusy}
                    onClick={() => void saveUsageDate()}
                    className="rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50"
                    style={{ color: '#C8B89A', backgroundColor: 'rgba(200,184,154,0.12)' }}
                  >
                    {usageBusy ? 'Saving…' : 'Save'}
                  </button>
                )}
                {batch.notion_page_url ? (
                  <a href={batch.notion_page_url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold" style={{ color: '#9AADCC' }}>
                    Notion task
                  </a>
                ) : null}
              </>
            ) : (
              <span className="text-gray-300">{endLabel}</span>
            )}
            {usageMessage ? <span className="text-gray-500">{usageMessage}</span> : null}
          </div>
        ) : null}

        {batch.ad_code ? (
          <div className="mt-4 flex flex-col items-stretch gap-2 sm:flex-row sm:items-start">
            <pre
              className="min-w-0 flex-1 whitespace-pre-wrap break-all rounded-lg px-3 py-2.5 text-sm text-[#F5F5F8]"
              style={{ backgroundColor: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}
            >
              {batch.ad_code}
            </pre>
            <button
              type="button"
              onClick={() => void copyCode()}
              className={actionClass}
              style={{ color: '#C8B89A', backgroundColor: 'rgba(200,184,154,0.12)' }}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        ) : null}

        {batch.rights_terms ? (
          <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-gray-300">{batch.rights_terms}</p>
        ) : null}

        <div className="mt-4">
          <label className="text-sm text-gray-400" htmlFor={`ads-${batch.id}`}>Meta ad ids</label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id={`ads-${batch.id}`}
              value={adIds}
              onChange={(event) => setAdIds(event.target.value)}
              placeholder="Optional, comma separated"
              className={`${trackerFieldClass} w-full flex-1`}
              style={trackerFieldStyle}
            />
            <button
              type="button"
              className={actionClass}
              style={{ color: '#C8B89A', backgroundColor: 'rgba(200,184,154,0.12)' }}
              onClick={() => {
                const ids = adIds.split(/[\s,]+/).map((id) => id.trim()).filter(Boolean);
                onSaveAds(batch.id, ids);
                setAdsMessage('Saved');
              }}
            >
              Save
            </button>
          </div>
          {running ? <p className="mt-2 text-sm" style={{ color: '#9AADCC' }}>{running}</p> : null}
          {adsMessage ? <p className="mt-2 text-sm text-gray-500">{adsMessage}</p> : null}
        </div>

        {batch.files.length > 0 ? (
          <ul className="mt-4 space-y-2">
            {batch.files.map((file) => (
              <li
                key={file.id}
                className="truncate rounded-lg px-3 py-2 text-sm text-gray-300"
                style={{ backgroundColor: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
              >
                {file.file_name}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {isAdmin && batch.batch_status === 'new' ? (
            <button
              type="button"
              onClick={() => onStatus(batch.id, 'building')}
              className={actionClass}
              style={{ backgroundColor: 'rgba(154,173,204,0.15)', color: '#9AADCC' }}
            >
              <Hammer className="h-4 w-4" />
              Start Building
            </button>
          ) : null}
          {isAdmin && batch.batch_status === 'building' ? (
            <button
              type="button"
              onClick={() => onStatus(batch.id, 'ready')}
              className={actionClass}
              style={{ backgroundColor: 'rgba(154,200,167,0.15)', color: '#9AC8A7' }}
            >
              Mark Ready
            </button>
          ) : null}
          {isAdmin && batch.batch_status === 'ready' ? (
            <button
              type="button"
              onClick={() => onStatus(batch.id, 'launched')}
              className={actionClass}
              style={{ backgroundColor: 'rgba(200,184,154,0.2)', color: '#C8B89A' }}
            >
              <Rocket className="h-4 w-4" />
              Launched
            </button>
          ) : null}
          {showDownload ? (
            <button
              type="button"
              onClick={() => onDownload(batch.id)}
              disabled={downloading}
              className={actionClass}
              style={{ backgroundColor: 'rgba(154,173,204,0.12)', color: '#9AADCC' }}
            >
              <Download className="h-4 w-4" />
              {downloading ? 'Downloading…' : 'Download'}
            </button>
          ) : null}
          {batch.batch_status === 'launched' && batch.launched_at ? (
            <span className="text-sm text-gray-400">
              Launched {new Date(batch.launched_at).toLocaleDateString()}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
}

interface ApprovalSyncRow {
  brand_id: string;
  last_error: string | null;
  last_checked_at: string | null;
  scope_source: ApprovalDiagnostics['scope_source'] | null;
  scopes_granted: string[] | null;
  scopes_missing: string[] | null;
  resolution: ApprovalDiagnostics['resolution'] | null;
  meta_error_code: number | null;
  meta_error_message: string | null;
}

function approvalDetail(row: ApprovalSyncRow): string {
  const copy = approvalReadCopy({
    scope_source: row.scope_source || 'unavailable',
    scopes_granted: row.scopes_granted || [],
    scopes_missing: row.scopes_missing || [],
    resolution: row.resolution || emptyResolution(),
    meta_error_code: row.meta_error_code,
    meta_error_message: row.meta_error_message,
  });
  const checked = row.last_checked_at
    ? `Checked ${row.last_checked_at.slice(0, 16).replace('T', ' ')} UTC.`
    : '';
  if (!copy.adminDetail) return checked;
  return checked ? `${copy.adminDetail}. ${checked}` : copy.adminDetail;
}

function BrandSection({
  name,
  count,
  expiringOrOverdue,
  error,
  detail,
  children,
}: {
  name: string;
  count: number;
  expiringOrOverdue: number;
  error: string | null;
  detail: string | null;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="mb-4 rounded-xl"
      style={{ backgroundColor: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        <h2 className="text-lg font-semibold text-[#F5F5F8]">{name}</h2>
        <span
          className="rounded-full px-2 py-0.5 text-xs font-bold"
          style={{ backgroundColor: 'rgba(200,184,154,0.10)', color: '#C8B89A' }}
        >
          {count}
        </span>
        {expiringOrOverdue > 0 ? (
          <span className="text-sm" style={{ color: '#C8B89A' }}>
            {expiringOrOverdue} expiring or overdue
          </span>
        ) : null}
        {error ? <span className="text-sm" style={{ color: '#C8B89A' }}>{error}</span> : null}
        {detail ? <span className="text-xs text-gray-400">{detail}</span> : null}
      </summary>
      <div className="space-y-2 px-3 pb-3">{children}</div>
    </details>
  );
}

export default function PartnershipsPage() {
  const router = useRouter();
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [batches, setBatches] = useState<PartnershipBatch[]>([]);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [brandFilter, setBrandFilter] = useState('all');
  const [approvalErrors, setApprovalErrors] = useState<Record<string, string>>({});
  const [approvalDetails, setApprovalDetails] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<PartnershipTrackerTab>('active');
  const [unreadIds, setUnreadIds] = useState<Set<string>>(new Set());
  const [liveRows, setLiveRows] = useState<Array<{ brand_id: string; ad_id: string; last_active: string | null }>>([]);

  const load = useCallback(async () => {
    if (
      process.env.NODE_ENV !== 'production'
      && typeof window !== 'undefined'
      && new URLSearchParams(window.location.search).get('preview') === '1'
    ) {
      setIsAdmin(true);
      setBatches(previewBatches());
      setApprovalErrors({ 'brand-mintier': 'Partnership Meta token not set up yet' });
      setApprovalDetails({ 'brand-mintier': 'token missing instagram_basic, pages_show_list' });
      setUnreadIds(new Set(['batch-notice']));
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
      .eq('is_whitelist', true)
      .order('created_at', { ascending: false });
    if (!admin && profile.brand_id) query = query.eq('brand_id', profile.brand_id);

    const { data, error: loadError } = await query;
    if (loadError) {
      setError(loadError.message);
      setLoading(false);
      return;
    }
    const mapped: PartnershipBatch[] = ((data || []) as unknown as Array<Record<string, unknown>>)
      .filter((row) => {
        const brand = row.brands as { archived_at?: string | null } | null;
        return !brand?.archived_at;
      })
      .map((row) => {
        const brand = row.brands as { name?: string } | null;
        return {
          id: String(row.id),
          batch_name: String(row.batch_name || ''),
          brand_id: String(row.brand_id || ''),
          brand_name: brand?.name || '',
          creative_type: String(row.creative_type || ''),
          creator_name: String(row.creator_name || ''),
          creator_social_handle: (row.creator_social_handle as string | null) || null,
          is_carousel: !!row.is_carousel,
          is_flexible: !!row.is_flexible,
          is_whitelist: true,
          batch_status: (row.batch_status as BatchStatus) || 'new',
          file_count: Number(row.file_count || 0),
          created_at: String(row.created_at || ''),
          launched_at: (row.launched_at as string | null) || null,
          usage_end_date: (row.usage_end_date as string | null) || null,
          usage_start_date: (row.usage_start_date as string | null) || null,
          usage_perpetual: !!row.usage_perpetual,
          agreement_length_days: typeof row.agreement_length_days === 'number' ? row.agreement_length_days : null,
          permission_accepted_on: (row.permission_accepted_on as string | null) || null,
          permission_status: (row.permission_status as string | null) || null,
          permission_accepted_source: (row.permission_accepted_source as string | null) || null,
          meta_permission_created_time: (row.meta_permission_created_time as string | null) || null,
          partnership_delivery: (row.partnership_delivery as string | null) || null,
          ad_code: (row.ad_code as string | null) || null,
          rights_terms: (row.rights_terms as string | null) || null,
          platform: (row.platform as string | null) || null,
          product_name: (row.product_name as string | null) || null,
          notion_page_url: (row.notion_page_url as string | null) || null,
          meta_ad_ids: Array.isArray(row.meta_ad_ids) ? (row.meta_ad_ids as string[]) : [],
          files: ((row.submission_files as PartnershipFile[]) || []),
        };
      });
    setBatches(mapped);
    const brandIds = Array.from(new Set(mapped.map((batch) => batch.brand_id).filter(Boolean)));
    if (brandIds.length > 0) {
      const { data: syncRows, error: syncError } = await supabase
        .from('partnership_approval_sync')
        .select('brand_id, last_error, last_checked_at, scope_source, scopes_granted, scopes_missing, resolution, meta_error_code, meta_error_message')
        .in('brand_id', brandIds);
      if (!syncError) {
        const next: Record<string, string> = {};
        const details: Record<string, string> = {};
        for (const sync of (syncRows || []) as ApprovalSyncRow[]) {
          if (!sync.last_error) continue;
          const copy = approvalReadCopy({
            scope_source: sync.scope_source || 'unavailable',
            scopes_granted: sync.scopes_granted || [],
            scopes_missing: sync.scopes_missing || [],
            resolution: sync.resolution || emptyResolution(),
            meta_error_code: sync.meta_error_code,
            meta_error_message: sync.meta_error_message,
          });
          const scopesKnown = (sync.scopes_missing?.length || 0) > 0 || (sync.scopes_granted?.length || 0) > 0;
          next[sync.brand_id] = sync.last_error === PARTNERSHIP_TOKEN_UNSET || !scopesKnown
            ? sync.last_error
            : copy.reason;
          if (admin) details[sync.brand_id] = approvalDetail(sync);
        }
        setApprovalErrors(next);
        setApprovalDetails(details);
      }
    } else {
      setApprovalErrors({});
      setApprovalDetails({});
    }
    const ids = mapped.map((batch) => batch.id);
    if (ids.length > 0) {
      const { data: noticeRows } = await supabase
        .from('usage_notices')
        .select('submission_id, read_at')
        .in('submission_id', ids);
      const unread = new Set<string>();
      for (const notice of (noticeRows || []) as Array<{ submission_id: string; read_at: string | null }>) {
        if (!notice.read_at) unread.add(notice.submission_id);
      }
      setUnreadIds(unread);

      const adIds = Array.from(new Set(mapped.flatMap((batch) => batch.meta_ad_ids)));
      if (adIds.length > 0) {
        const { data: creatives } = await supabase
          .from('live_creatives')
          .select('brand_id, ad_id, last_active')
          .in('ad_id', adIds);
        setLiveRows((creatives || []) as Array<{ brand_id: string; ad_id: string; last_active: string | null }>);
      } else {
        setLiveRows([]);
      }
    } else {
      setUnreadIds(new Set());
      setLiveRows([]);
    }
    setError(null);
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const brand = params.get('brand');
    if (brand) setBrandFilter(brand);
    setTab(partnershipTrackerTab(params.get('tab')));
  }, []);

  const brands = Array.from(
    new Map(batches.filter((batch) => batch.brand_name).map((batch) => [batch.brand_id, batch.brand_name])).entries()
  );
  const knownBrand = brands.some(([id]) => id === brandFilter);
  const activeFilter = brandFilter !== 'all' && knownBrand ? brandFilter : 'all';
  const scoped = activeFilter === 'all' ? batches : batches.filter((batch) => batch.brand_id === activeFilter);
  const today = localToday();
  const groupByBrand = isAdmin && activeFilter === 'all' && brands.length > 1;
  const actionItems = isAdmin ? needsActionPartnerships(scoped, today, unreadIds) : [];
  const tabRows = rowsForPartnershipTab(tab, scoped, today, unreadIds);
  const brandSections = groupByBrand ? groupPartnershipsByBrand(tabRows, today) : [];
  const expiryBuckets = (['today', '1d', '7d', 'expired'] as const).map((group) => ({
    group,
    rows: tabRows
      .filter((batch) => expiryGroup(today, batch) === group)
      .sort((a, b) => (a.usage_end_date || '').localeCompare(b.usage_end_date || '')),
  })).filter((bucket) => bucket.rows.length > 0);
  const tabCounts = {
    'needs-action': rowsForPartnershipTab('needs-action', scoped, today, unreadIds).length,
    active: rowsForPartnershipTab('active', scoped, today, unreadIds).length,
    ending: rowsForPartnershipTab('ending', scoped, today, unreadIds).length,
    ended: rowsForPartnershipTab('ended', scoped, today, unreadIds).length,
    approval: rowsForPartnershipTab('approval', scoped, today, unreadIds).length,
  };

  const saveAds = async (id: string, ids: string[]) => {
    const { error: saveError } = await supabase.from('submissions').update({ meta_ad_ids: ids }).eq('id', id);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    setBatches((prev) => prev.map((batch) => (batch.id === id ? { ...batch, meta_ad_ids: ids } : batch)));
    if (ids.length === 0) return;
    const { data: creatives } = await supabase
      .from('live_creatives')
      .select('brand_id, ad_id, last_active')
      .in('ad_id', ids);
    setLiveRows((prev) => {
      const next = prev.filter((row) => !ids.includes(row.ad_id));
      return next.concat((creatives || []) as Array<{ brand_id: string; ad_id: string; last_active: string | null }>);
    });
  };

  const markRead = async (id: string) => {
    const readAt = new Date().toISOString();
    const { error: readError } = await supabase
      .from('usage_notices')
      .update({ read_at: readAt })
      .eq('submission_id', id)
      .is('read_at', null);
    if (readError) {
      setError(readError.message);
      return;
    }
    setUnreadIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const cardProps = (batch: PartnershipBatch) => ({
    batch,
    isAdmin,
    onStatus: changeStatus,
    onDownload: download,
    downloading: downloading === batch.id,
    unread: unreadIds.has(batch.id),
    running: runningStatus(batch.brand_id, batch.meta_ad_ids, liveRows),
    onMarkRead: markRead,
    onSaveAds: saveAds,
    onTermsSaved: (id: string, patch: {
      agreement_length_days: number | null;
      permission_accepted_on: string | null;
      permission_status: string | null;
      permission_accepted_source: string | null;
      usage_end_date: string | null;
    }) => {
      setBatches((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    },
    brandUnreadable: approvalErrors[batch.brand_id] || null,
  });
  const sections: BatchStatus[] = ['new', 'building', 'ready', 'launched'];

  const replaceQuery = (mutate: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(window.location.search);
    mutate(params);
    const query = params.toString();
    router.replace(query ? `/partnerships?${query}` : '/partnerships', { scroll: false });
  };

  const selectBrand = (id: string) => {
    setBrandFilter(id);
    replaceQuery((params) => {
      if (id === 'all') params.delete('brand');
      else params.set('brand', id);
    });
  };

  const selectTab = (next: PartnershipTrackerTab) => {
    setTab(next);
    replaceQuery((params) => {
      if (next === 'active') params.delete('tab');
      else params.set('tab', next);
    });
  };

  const changeStatus = async (id: string, status: BatchStatus) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/batch-status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({ submissionId: id, status }),
    });
    if (!res.ok) {
      setError('Failed to update status');
      return;
    }
    setBatches((prev) =>
      prev.map((batch) =>
        batch.id === id
          ? { ...batch, batch_status: status, launched_at: status === 'launched' ? new Date().toISOString() : batch.launched_at }
          : batch
      )
    );
  };

  const download = async (id: string) => {
    setDownloading(id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/batch-download?id=${id}`, {
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error || 'Download failed');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const disposition = res.headers.get('Content-Disposition');
      anchor.download = disposition?.match(/filename="(.+)"/)?.[1] || 'batch.zip';
      document.body.appendChild(anchor);
      anchor.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(anchor);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(null);
    }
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

  return (
    <Navbar>
      <div className="min-h-screen max-w-[1400px] px-4 py-6 md:px-8" style={{ background: '#0A0A0A', color: '#F5F5F8' }}>
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: '#C8B89A' }}>
              Partnerships
            </p>
            <h1 className="text-2xl font-bold tracking-tight">Partnership tracker</h1>
            <p className="mt-1 text-sm" style={{ color: '#ABABAB' }}>
              Whitelist batches, separate from the creative queue.
            </p>
          </div>
          <Link
            href="/partnerships/new"
            className="flex w-fit items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors"
            style={{ backgroundColor: 'rgba(200,184,154,0.15)', color: '#C8B89A' }}
          >
            <Plus className="h-4 w-4" />
            New partnership
          </Link>
        </div>

        {error ? (
          <div
            className="mb-6 p-4 rounded-lg flex items-center gap-3"
            style={{ backgroundColor: 'rgba(255,50,50,0.08)', border: '1px solid rgba(255,50,50,0.2)' }}
          >
            <AlertCircle className="w-5 h-5 text-red-400" />
            <p className="text-sm text-red-400">{error}</p>
          </div>
        ) : null}

        {isAdmin && brands.length > 0 ? (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => selectBrand('all')}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
              style={{
                backgroundColor: activeFilter === 'all' ? 'rgba(200,184,154,0.2)' : 'rgba(255,255,255,0.03)',
                color: activeFilter === 'all' ? '#C8B89A' : '#666',
                border: activeFilter === 'all' ? '1px solid rgba(200,184,154,0.3)' : '1px solid rgba(255,255,255,0.06)',
              }}
            >
              All brands ({batches.length})
            </button>
            {brands.map(([id, name]) => {
              const count = batches.filter((batch) => batch.brand_id === id).length;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectBrand(id)}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
                  style={{
                    backgroundColor: activeFilter === id ? 'rgba(200,184,154,0.2)' : 'rgba(255,255,255,0.03)',
                    color: activeFilter === id ? '#C8B89A' : '#666',
                    border: activeFilter === id ? '1px solid rgba(200,184,154,0.3)' : '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  {name} ({count})
                </button>
              );
            })}
          </div>
        ) : null}

        {isAdmin && actionItems.length > 0 ? (
          <div
            className="mb-4 rounded-xl p-3"
            style={{ backgroundColor: 'rgba(200,184,154,0.06)', border: '1px solid rgba(200,184,154,0.22)' }}
          >
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: '#C8B89A' }}>Needs action</div>
            <ul className="mt-2 space-y-1">
              {actionItems.map((item) => (
                <li key={item.id}>
                  <a href={`#batch-${item.id}`} className="flex flex-wrap items-baseline gap-x-2 text-sm text-[#F5F5F8]">
                    <span className="font-semibold" style={{ color: '#C8B89A' }}>{item.brand_name}</span>
                    <span>{item.creator_name || item.batch_name}</span>
                    <span className="text-gray-500">{needsActionLabel(today, item, unreadIds.has(item.id))}</span>
                    {item.usage_end_date ? <span className="text-gray-400">{item.usage_end_date.slice(0, 10)}</span> : null}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {!groupByBrand ? brands.filter(([id]) => approvalErrors[id] && (activeFilter === 'all' || activeFilter === id)).map(([id, name]) => (
          <div
            key={id}
            className="mb-4 rounded-lg px-4 py-3 text-sm"
            style={{ backgroundColor: 'rgba(200,184,154,0.08)', border: '1px solid rgba(200,184,154,0.28)', color: '#C8B89A' }}
          >
            {brands.length > 1 ? `${name}: ` : ''}{approvalErrors[id]}
            {isAdmin && approvalDetails[id] ? (
              <div className="mt-1 text-xs text-gray-400">{approvalDetails[id]}</div>
            ) : null}
          </div>
        )) : null}

        <GoldTabs
          ariaLabel="Partnerships"
          value={tab}
          onChange={selectTab}
          tabs={[
            { key: 'needs-action', label: 'Needs action', icon: AlertCircle, count: tabCounts['needs-action'] },
            { key: 'active', label: 'Active', icon: Rocket, count: tabCounts.active },
            { key: 'ending', label: 'Ending soon', icon: CalendarClock, count: tabCounts.ending },
            { key: 'ended', label: 'Ended', icon: Archive, count: tabCounts.ended },
            { key: 'approval', label: 'Awaiting approval', icon: KeyRound, count: tabCounts.approval },
          ]}
        />

        {tab === 'active' ? (
          <div className="mb-8 flex items-center gap-2 overflow-x-auto p-3 rounded-xl bg-white/[0.02] border border-white/5">
            {sections.map((status, index) => {
              const cfg = statusConfig[status];
              const count = tabRows.filter((batch) => batch.batch_status === status).length;
              return (
                <div key={status} className="flex items-center gap-2">
                  {index > 0 ? <ArrowRight className="w-3.5 h-3.5 text-gray-600" /> : null}
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg" style={{ backgroundColor: cfg.bg }}>
                    <span className="text-xs font-semibold" style={{ color: cfg.color }}>{cfg.label}</span>
                    <span
                      className="rounded px-1.5 py-0.5 text-xs font-bold"
                      style={{ backgroundColor: `${cfg.color}20`, color: cfg.color }}
                    >
                      {count}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {tabRows.length === 0 ? (
          <div
            className="rounded-xl px-6 py-16 text-center"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#C8B89A' }}>
              {tab === 'needs-action' ? 'Needs action' : tab === 'active' ? 'Active' : tab === 'ending' ? 'Ending soon' : tab === 'ended' ? 'Ended' : 'Awaiting approval'}
            </p>
            <p className="mt-2 text-sm" style={{ color: '#ABABAB' }}>
              {tab === 'needs-action' && 'Nothing needs action. Stop dates are outside the next 7 days and notices are read.'}
              {tab === 'active' && 'No active partnerships. New work with a stop date ahead shows up here.'}
              {tab === 'ending' && 'Nothing ends in the next 7 days.'}
              {tab === 'ended' && 'No partnerships have passed their stop date.'}
              {tab === 'approval' && 'No ad codes or file partnerships are waiting on approval.'}
            </p>
          </div>
        ) : groupByBrand ? (
          brandSections.map((section) => (
            <BrandSection
              key={section.brandId}
              name={section.brandName}
              count={section.count}
              expiringOrOverdue={section.expiringOrOverdue}
              error={approvalErrors[section.brandId] || null}
              detail={isAdmin ? (approvalDetails[section.brandId] || null) : null}
            >
              {section.rows.map((batch) => (
                <PartnershipCard key={batch.id} {...cardProps(batch)} />
              ))}
            </BrandSection>
          ))
        ) : tab === 'ending' || tab === 'ended' ? (
          expiryBuckets.map((bucket) => (
            <section key={bucket.group} className="mb-6">
              <div className="mb-3 flex items-center gap-3">
                <h2 className="text-lg font-semibold text-[#F5F5F8]">{EXPIRY_GROUP_LABEL[bucket.group]}</h2>
                <span
                  className="rounded-full px-2 py-0.5 text-xs font-bold"
                  style={{ backgroundColor: 'rgba(200,184,154,0.10)', color: '#C8B89A' }}
                >
                  {bucket.rows.length}
                </span>
              </div>
              <div className="space-y-2">
                {bucket.rows.map((batch) => (
                  <PartnershipCard key={batch.id} {...cardProps(batch)} />
                ))}
              </div>
            </section>
          ))
        ) : tab === 'active' ? (
          sections.map((status) => {
            const rows = tabRows.filter((batch) => batch.batch_status === status);
            if (rows.length === 0) return null;
            const cfg = statusConfig[status];
            const StatusIcon = cfg.icon;
            return (
              <section key={status} className="mb-6">
                <div className="mb-3 flex items-center gap-3">
                  <StatusIcon className="h-5 w-5 flex-shrink-0" style={{ color: cfg.color }} />
                  <h2 className="text-lg font-semibold text-[#F5F5F8]">{cfg.label}</h2>
                  <span
                    className="rounded-full px-2 py-0.5 text-xs font-bold"
                    style={{ backgroundColor: cfg.bg, color: cfg.color }}
                  >
                    {rows.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {rows.map((batch) => (
                    <PartnershipCard key={batch.id} {...cardProps(batch)} />
                  ))}
                </div>
              </section>
            );
          })
        ) : (
          <div className="space-y-2">
            {tabRows.map((batch) => (
              <PartnershipCard key={batch.id} {...cardProps(batch)} />
            ))}
          </div>
        )}
      </div>
    </Navbar>
  );
}
