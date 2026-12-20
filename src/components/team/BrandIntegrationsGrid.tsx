'use client';

import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Megaphone,
  Search,
  ShoppingBag,
} from 'lucide-react';
import Panel from '@/components/ui/Panel';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { buttonClass, buttonSolidClass } from '@/components/ui/styles';
import { createClient } from '@/lib/supabase';
import {
  integrationCards,
  type HealthChip,
  type IntegrationBadge,
  type IntegrationKey,
  type SyncStamp,
  type TrybeIntegrationState,
} from '@/lib/brand-integrations';

export type BrandIntegrationFields = {
  id: string;
  name: string;
  meta_ad_account_id: string | null;
  google_ads_customer_id: string | null;
  shopify_store_domain: string | null;
  dropbox_folder_path: string | null;
};

const ICONS: Record<IntegrationKey, typeof Megaphone> = {
  meta: Megaphone,
  google: Search,
  shopify: ShoppingBag,
  trybe: KeyRound,
  dropbox: FolderOpen,
};

function badgeClass(badge: IntegrationBadge): string {
  if (badge === 'connected') return 'border-chart-sage/40 bg-chart-sage/10 text-chart-sage';
  if (badge === 'error') return 'border-chart-coral/40 bg-chart-coral/10 text-chart-coral';
  return 'border-line bg-transparent text-brand-text-secondary';
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">
        {label}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  'w-full rounded-lg border border-line bg-brand-surface px-3 py-2 text-sm text-brand-text-primary outline-none placeholder:text-brand-text-secondary';

export default function BrandIntegrationsGrid({
  brand,
  chips,
  healthLoading,
  healthFailed,
  onRetryHealth,
  onBrandSaved,
}: {
  brand: BrandIntegrationFields;
  chips?: HealthChip[];
  healthLoading?: boolean;
  healthFailed?: boolean;
  onRetryHealth?: () => void;
  onBrandSaved: (brandId: string, patch: Partial<BrandIntegrationFields>) => void;
}) {
  const panelId = useId();
  const [open, setOpen] = useState<IntegrationKey | null>(null);
  const [metaValue, setMetaValue] = useState(brand.meta_ad_account_id || '');
  const [googleValue, setGoogleValue] = useState(brand.google_ads_customer_id || '');
  const [dropboxPath, setDropboxPath] = useState(brand.dropbox_folder_path || '');
  const [trybe, setTrybe] = useState<TrybeIntegrationState | null>(null);
  const [trybeKey, setTrybeKey] = useState('');
  const [trybeBrandId, setTrybeBrandId] = useState('');
  const [trybeProgramId, setTrybeProgramId] = useState('');
  const [trybeProgramName, setTrybeProgramName] = useState('');
  const [showTrybeKey, setShowTrybeKey] = useState(false);
  const [trybeSaving, setTrybeSaving] = useState(false);
  const [trybeMsg, setTrybeMsg] = useState<string | null>(null);
  const [dropboxSaving, setDropboxSaving] = useState(false);
  const [dropboxMsg, setDropboxMsg] = useState<string | null>(null);
  const [idSaving, setIdSaving] = useState<'meta' | 'google' | null>(null);
  const [idMsg, setIdMsg] = useState<string | null>(null);
  const [sync, setSync] = useState<{ meta?: SyncStamp; google?: SyncStamp }>({});

  useEffect(() => {
    setMetaValue(brand.meta_ad_account_id || '');
    setGoogleValue(brand.google_ads_customer_id || '');
    setDropboxPath(brand.dropbox_folder_path || '');
  }, [brand.meta_ad_account_id, brand.google_ads_customer_id, brand.dropbox_folder_path]);

  const loadTrybe = useCallback(async () => {
    try {
      const supabase = createClient();
      if (!supabase) {
        setTrybe({
          configured: false,
          api_key_masked: null,
          program_name: null,
          updated_at: null,
          loadError: 'Could not load Trybe',
        });
        return;
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setTrybe({
          configured: false,
          api_key_masked: null,
          program_name: null,
          updated_at: null,
          loadError: 'Sign in again to load Trybe',
        });
        return;
      }
      const res = await fetch(`/api/trybe/integration?brand_id=${brand.id}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTrybe({
          configured: false,
          api_key_masked: null,
          program_name: null,
          updated_at: null,
          loadError: data.error || 'Could not load Trybe',
        });
        return;
      }
      const meta = data.metadata || {};
      setTrybe({
        configured: !!data.configured,
        api_key_masked: data.api_key_masked || null,
        program_name: meta.trybe_program_name || null,
        updated_at: data.updated_at || null,
        loadError: null,
      });
      setTrybeBrandId(meta.trybe_brand_id || '');
      setTrybeProgramId(meta.trybe_program_id || '');
      setTrybeProgramName(meta.trybe_program_name || '');
    } catch {
      setTrybe({
        configured: false,
        api_key_masked: null,
        program_name: null,
        updated_at: null,
        loadError: 'Could not load Trybe',
      });
    }
  }, [brand.id]);

  useEffect(() => {
    void loadTrybe();
  }, [loadTrybe]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        if (!supabase) return;
        const { data } = await supabase
          .from('ad_activity_sync')
          .select('platform, last_success_at, last_error')
          .eq('brand_id', brand.id);
        if (cancelled || !data) return;
        const next: { meta?: SyncStamp; google?: SyncStamp } = {};
        for (const row of data) {
          const stamp: SyncStamp = {
            last_success_at: row.last_success_at,
            last_error: row.last_error,
          };
          if (row.platform === 'meta') next.meta = stamp;
          if (row.platform === 'google') next.google = stamp;
        }
        setSync(next);
      } catch {
        /* last-sync is optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [brand.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const saveBrandField = async (field: 'meta_ad_account_id' | 'google_ads_customer_id', value: string) => {
    const which = field === 'meta_ad_account_id' ? 'meta' : 'google';
    setIdSaving(which);
    setIdMsg(null);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setIdMsg('Not authenticated');
        return;
      }
      const res = await fetch('/api/admin/brand-setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action: 'set_field',
          brandId: brand.id,
          field,
          value: value.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIdMsg(data.error || 'Could not save');
        return;
      }
      onBrandSaved(
        brand.id,
        field === 'meta_ad_account_id'
          ? { meta_ad_account_id: value.trim() || null }
          : { google_ads_customer_id: value.trim() || null },
      );
      setIdMsg(which === 'meta' ? 'Meta ad account saved' : 'Google customer ID saved');
      onRetryHealth?.();
    } catch {
      setIdMsg('Could not save');
    } finally {
      setIdSaving(null);
    }
  };

  const saveDropbox = async () => {
    setDropboxSaving(true);
    setDropboxMsg(null);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setDropboxMsg('Not authenticated');
        return;
      }
      const res = await fetch('/api/admin/onboard', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action: 'set_dropbox',
          brand_id: brand.id,
          dropbox_folder_path: dropboxPath.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDropboxMsg(data.error || 'Could not save the Dropbox folder');
        return;
      }
      onBrandSaved(brand.id, { dropbox_folder_path: dropboxPath.trim() || null });
      setDropboxMsg('Dropbox folder saved');
      onRetryHealth?.();
    } catch {
      setDropboxMsg('Could not save the Dropbox folder');
    } finally {
      setDropboxSaving(false);
    }
  };

  const saveTrybe = async () => {
    setTrybeSaving(true);
    setTrybeMsg(null);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setTrybeMsg('Not authenticated');
        return;
      }
      const body: Record<string, string> = {
        brand_id: brand.id,
        trybe_brand_id: trybeBrandId.trim(),
        trybe_program_id: trybeProgramId.trim(),
        trybe_program_name: trybeProgramName.trim(),
      };
      if (trybeKey.trim()) body.api_key = trybeKey.trim();
      const res = await fetch('/api/trybe/integration', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTrybeMsg(data.error || 'Save failed');
        return;
      }
      setTrybeKey('');
      setTrybeMsg(data.warning || 'Trybe settings saved');
      await loadTrybe();
    } catch {
      setTrybeMsg('Something went wrong');
    } finally {
      setTrybeSaving(false);
    }
  };

  const cards = integrationCards({
    brand,
    chips,
    healthFailed,
    trybe,
    sync,
  });

  const loading = (!!healthLoading && !chips) || trybe === null;

  return (
    <div
      className="border-b border-line px-5 py-4"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">
          Integrations
        </p>
        {healthFailed ? (
          <button
            type="button"
            onClick={onRetryHealth}
            className="font-mono text-xs uppercase tracking-[0.12em] text-brand-gold"
          >
            Retry health check
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <Panel key={index} className="p-4">
              <SkeletonBlock className="h-4 w-28" />
              <SkeletonBlock className="mt-3 h-4 w-full" />
              <SkeletonBlock className="mt-2 h-4 w-3/4" />
            </Panel>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => {
            const Icon = ICONS[card.key];
            const expanded = open === card.key;
            return (
              <Panel key={card.key} className="flex min-w-0 flex-col p-4">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <div className="flex shrink-0 items-center gap-2">
                    <Icon size={16} className="shrink-0 text-brand-gold" aria-hidden />
                    <p className="whitespace-nowrap text-sm font-semibold text-brand-text-primary">{card.name}</p>
                  </div>
                  <span className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-xs uppercase tracking-[0.12em] ${badgeClass(card.badge)}`}>
                    {card.badgeLabel}
                  </span>
                </div>
                <p className="mt-3 min-w-0 line-clamp-2 text-xs leading-relaxed text-brand-text-secondary" title={card.summary}>
                  {card.summary}
                </p>
                <button
                  type="button"
                  className="mt-3 self-start font-mono text-xs uppercase tracking-[0.12em] text-brand-gold"
                  aria-expanded={expanded}
                  aria-controls={`${panelId}-${card.key}`}
                  onClick={() => setOpen(expanded ? null : card.key)}
                >
                  {expanded ? 'Close' : card.key === 'shopify' ? 'View' : 'Manage'}
                </button>
              </Panel>
            );
          })}
        </div>
      )}

      {open && !loading ? (
        <Panel className="mt-3 p-4">
          <div id={`${panelId}-${open}`}>
            {open === 'meta' ? (
              <div className="space-y-3">
                <Field label="Meta Ad Account ID">
                  <input
                    type="text"
                    value={metaValue}
                    onChange={(event) => setMetaValue(event.target.value)}
                    placeholder="act_123456789"
                    className={`${inputClass} font-mono`}
                  />
                </Field>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void saveBrandField('meta_ad_account_id', metaValue)}
                    disabled={idSaving === 'meta'}
                    className={`${buttonSolidClass} min-w-[7.5rem]`}
                  >
                    {idSaving === 'meta' ? 'Saving…' : 'Save Meta ID'}
                  </button>
                  {idMsg ? (
                    <span className={`text-xs ${/could not|not authenticated/i.test(idMsg) ? 'text-chart-coral' : 'text-chart-sage'}`}>
                      {idMsg}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {open === 'google' ? (
              <div className="space-y-3">
                <Field label="Google Ads Customer ID">
                  <input
                    type="text"
                    value={googleValue}
                    onChange={(event) => setGoogleValue(event.target.value)}
                    placeholder="1234567890"
                    className={`${inputClass} font-mono`}
                  />
                </Field>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void saveBrandField('google_ads_customer_id', googleValue)}
                    disabled={idSaving === 'google'}
                    className={`${buttonSolidClass} min-w-[8.5rem]`}
                  >
                    {idSaving === 'google' ? 'Saving…' : 'Save Google ID'}
                  </button>
                  {idMsg ? (
                    <span className={`text-xs ${/could not|not authenticated/i.test(idMsg) ? 'text-chart-coral' : 'text-chart-sage'}`}>
                      {idMsg}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {open === 'shopify' ? (
              <div className="space-y-2">
                <p className="text-sm text-brand-text-primary">
                  {brand.shopify_store_domain?.trim() || 'No store domain on this brand'}
                </p>
                <p className="text-xs text-brand-text-secondary">
                  Team shows the store domain already on the brand. Shopify credentials are not edited here.
                </p>
              </div>
            ) : null}

            {open === 'trybe' ? (
              <div className="space-y-3">
                {trybe?.loadError ? (
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm text-chart-coral">{trybe.loadError}</p>
                    <button type="button" onClick={() => void loadTrybe()} className={buttonClass}>
                      Retry Trybe
                    </button>
                  </div>
                ) : null}
                <Field label={trybe?.configured ? 'API Key (leave blank to keep existing)' : 'API Key'}>
                  <div className="relative">
                    <input
                      type={showTrybeKey ? 'text' : 'password'}
                      value={trybeKey}
                      onChange={(event) => setTrybeKey(event.target.value)}
                      placeholder={trybe?.configured ? 'unchanged' : 'tk_live_…'}
                      className={`${inputClass} pr-9`}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTrybeKey((value) => !value)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-brand-text-secondary"
                      aria-label={showTrybeKey ? 'Hide Trybe API key' : 'Show Trybe API key'}
                    >
                      {showTrybeKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </Field>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Field label="Trybe Brand ID">
                    <input
                      type="text"
                      value={trybeBrandId}
                      onChange={(event) => setTrybeBrandId(event.target.value)}
                      placeholder="uuid from Trybe CDN path"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Program ID">
                    <input
                      type="text"
                      value={trybeProgramId}
                      onChange={(event) => setTrybeProgramId(event.target.value)}
                      placeholder="creator_program_…"
                      className={inputClass}
                    />
                  </Field>
                </div>
                <Field label="Program Name">
                  <input
                    type="text"
                    value={trybeProgramName}
                    onChange={(event) => setTrybeProgramName(event.target.value)}
                    placeholder="e.g. 10% Ad Spend"
                    className={inputClass}
                  />
                </Field>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void saveTrybe()}
                    disabled={trybeSaving}
                    className={`${buttonSolidClass} min-w-[7.5rem]`}
                  >
                    {trybeSaving ? 'Saving…' : 'Save Trybe'}
                  </button>
                  {trybeMsg ? (
                    <span className={`text-xs ${/fail|error|wrong|not authenticated/i.test(trybeMsg) ? 'text-chart-coral' : 'text-chart-sage'}`}>
                      {trybeMsg}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {open === 'dropbox' ? (
              <div className="space-y-3">
                <Field label="Brand folder path">
                  <input
                    type="text"
                    value={dropboxPath}
                    onChange={(event) => setDropboxPath(event.target.value)}
                    placeholder={`/${brand.name}`}
                    className={`${inputClass} font-mono`}
                  />
                </Field>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void saveDropbox()}
                    disabled={dropboxSaving}
                    className={`${buttonSolidClass} min-w-[8.5rem]`}
                  >
                    {dropboxSaving ? 'Saving…' : 'Save folder'}
                  </button>
                  <Link href="/admin/dropbox" className={buttonClass}>
                    Open Dropbox settings
                  </Link>
                  {dropboxMsg ? (
                    <span className={`text-xs ${/could not|not authenticated/i.test(dropboxMsg) ? 'text-chart-coral' : 'text-chart-sage'}`}>
                      {dropboxMsg}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
