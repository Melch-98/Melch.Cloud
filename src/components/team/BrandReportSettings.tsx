'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, RefreshCw } from 'lucide-react';
import { createClient } from '@/lib/supabase';
import { DEFAULT_REPORT_THEME, REPORT_FONTS } from '@/lib/brand-report/theme';
import type { ReportFont, ReportTheme } from '@/lib/brand-report/types';

const FIELDS: Array<{ key: keyof ReportTheme; label: string }> = [
  { key: 'bg', label: 'Background' },
  { key: 'surface', label: 'Surface' },
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Muted text' },
  { key: 'accent', label: 'Accent' },
  { key: 'chartTrybe', label: 'Trybe chart' },
  { key: 'chartUgc', label: 'UGC chart' },
  { key: 'chartOther', label: 'Other chart' },
  { key: 'good', label: 'Good CPA' },
  { key: 'bad', label: 'High CPA' },
];

export default function BrandReportSettings({
  brandId,
  brandName,
  fixture,
}: {
  brandId: string;
  brandName: string;
  fixture?: { path: string; enabled: boolean; theme: ReportTheme };
}) {
  const [path, setPath] = useState(fixture?.path || '');
  const [enabled, setEnabled] = useState(fixture?.enabled || false);
  const [theme, setTheme] = useState<ReportTheme>(fixture?.theme || DEFAULT_REPORT_THEME);
  const [font, setFont] = useState<ReportFont>(fixture?.theme.displayFont || 'poppins');
  const [status, setStatus] = useState(fixture ? 'Fixture controls. Saving is disabled.' : 'Loading report settings…');
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState('https://melch.cloud');

  const load = useCallback(async () => {
    if (fixture) return;
    const supabase = createClient();
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setStatus('Sign in as an admin to manage this report.');
      return;
    }
    const res = await fetch(`/api/admin/brand-report?brandId=${encodeURIComponent(brandId)}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(data.error || 'Could not load the report link.');
      return;
    }
    setPath(data.path || '');
    setEnabled(Boolean(data.enabled));
    setTheme(data.theme || DEFAULT_REPORT_THEME);
    setFont((data.theme?.displayFont || 'poppins') as ReportFont);
    setStatus(data.path ? (data.enabled ? 'Link is on.' : 'Link is turned off.') : 'No link yet. Create one to share the report.');
  }, [brandId, fixture]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  async function post(body: Record<string, unknown>) {
    if (fixture) return;
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        setStatus('Sign in as an admin to manage this report.');
        return;
      }
      const res = await fetch('/api/admin/brand-report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ brandId, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(data.error || 'Could not save report settings.');
        return;
      }
      setPath(data.path || '');
      setEnabled(Boolean(data.enabled));
      if (data.theme) {
        setTheme(data.theme);
        setFont(data.theme.displayFont || 'poppins');
      }
      setStatus(data.enabled ? 'Saved. The unlisted link is on.' : 'Saved.');
    } finally {
      setBusy(false);
    }
  }

  const url = path ? `${origin}${path}` : '';

  return (
    <div className="space-y-4" onClick={(event) => event.stopPropagation()}>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#C8B89A' }}>Unlisted creator report</p>
        <p className="mt-1 text-xs text-gray-500">
          {brandName} gets a no-login page. The link is not listed anywhere public. Turning it off or rotating it makes the old URL return 404.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || Boolean(fixture)} onClick={() => post({ action: path ? 'rotate' : 'create' })} className="rounded-lg px-3 py-1.5 text-xs" style={{ background: 'rgba(200,184,154,0.15)', color: '#C8B89A' }}>
          <span className="inline-flex items-center gap-1"><Link2 size={12} />{path ? 'Rotate link' : 'Create link'}</span>
        </button>
        {path ? (
          <button type="button" disabled={busy || Boolean(fixture)} onClick={() => post({ action: enabled ? 'revoke' : 'enable' })} className="rounded-lg px-3 py-1.5 text-xs" style={{ background: 'rgba(255,255,255,0.06)', color: '#FFFFFF' }}>
            {enabled ? 'Turn link off' : 'Turn link on'}
          </button>
        ) : null}
        {url ? (
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(url)}
            className="rounded-lg px-3 py-1.5 text-xs"
            style={{ background: 'rgba(255,255,255,0.06)', color: '#FFFFFF' }}
          >
            <span className="inline-flex items-center gap-1"><Copy size={12} />Copy link</span>
          </button>
        ) : null}
      </div>
      {url ? <p className="break-all font-mono text-xs text-gray-400">{url}</p> : null}
      <p className="text-xs text-gray-500">{status}</p>

      <div>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider" style={{ color: '#C8B89A' }}>Report colors</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {FIELDS.map((field) => (
            <label key={field.key} className="block text-xs text-gray-400">
              {field.label}
              <input
                type="color"
                value={String(theme[field.key] || DEFAULT_REPORT_THEME[field.key])}
                onChange={(event) => setTheme((current) => ({ ...current, [field.key]: event.target.value.toUpperCase() }))}
                className="mt-1 h-8 w-full cursor-pointer rounded border border-white/10 bg-transparent"
              />
            </label>
          ))}
        </div>
        <label className="mt-3 block text-xs text-gray-400">
          Display font
          <select
            value={font}
            onChange={(event) => setFont(event.target.value as ReportFont)}
            className="mt-1 w-full rounded-lg border border-white/10 bg-[#111] px-3 py-1.5 text-xs text-white"
          >
            {REPORT_FONTS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || Boolean(fixture)}
          onClick={() => post({
            action: 'theme',
            bg: theme.bg,
            surface: theme.surface,
            text: theme.text,
            muted: theme.muted,
            accent: theme.accent,
            chartTrybe: theme.chartTrybe,
            chartUgc: theme.chartUgc,
            chartOther: theme.chartOther,
            good: theme.good,
            bad: theme.bad,
            displayFont: font,
          })}
          className="mt-3 rounded-lg px-3 py-1.5 text-xs"
          style={{ background: 'rgba(200,184,154,0.15)', color: '#C8B89A' }}
        >
          <span className="inline-flex items-center gap-1"><Check size={12} />Save colors</span>
        </button>
        <button
          type="button"
          disabled={busy || Boolean(fixture)}
          onClick={() => {
            setTheme(DEFAULT_REPORT_THEME);
            setFont('poppins');
          }}
          className="ml-2 mt-3 rounded-lg px-3 py-1.5 text-xs text-gray-400"
        >
          <span className="inline-flex items-center gap-1"><RefreshCw size={12} />Reset to defaults</span>
        </button>
      </div>
    </div>
  );
}
