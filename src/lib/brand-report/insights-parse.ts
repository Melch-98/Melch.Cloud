import { PURCHASE_TYPES } from '@/lib/meta-funnel';

const CLICK_WINDOW = '7d_click';

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}

/**
 * Meta still puts the account default attribution in `value` even when
 * action_attribution_windows asks for 7-day click. That default includes
 * view-through purchases. Read `7d_click` when the window was returned.
 * A missing window on a row that has other window keys is zero, not `value`.
 */
export function attributionValue(row: Record<string, unknown> | null | undefined): number {
  if (!row) return 0;
  if (Object.prototype.hasOwnProperty.call(row, CLICK_WINDOW)) return num(row[CLICK_WINDOW]);
  const hasWindow = Object.keys(row).some((key) => /^\d+d_(click|view)$/.test(key) || key === '1d_ev');
  if (hasWindow) return 0;
  return num(row.value);
}

function pickWindowAction(actions: unknown, chain: readonly string[]): { value: number; type: string | null } {
  const byType = new Map<string, Record<string, unknown>>();
  if (Array.isArray(actions)) {
    for (const row of actions) {
      if (!row || typeof row !== 'object') continue;
      const action = row as Record<string, unknown>;
      const type = typeof action.action_type === 'string' ? action.action_type : '';
      if (!type || byType.has(type)) continue;
      byType.set(type, action);
    }
  }
  for (const type of chain) {
    const row = byType.get(type);
    if (row) return { value: attributionValue(row), type };
  }
  return { value: 0, type: null };
}

function sumActionList(arr: unknown): number {
  if (typeof arr === 'number' || typeof arr === 'string') return num(arr);
  if (!Array.isArray(arr)) return 0;
  return arr.reduce((sum, row) => {
    if (!row || typeof row !== 'object') return sum;
    return sum + attributionValue(row as Record<string, unknown>);
  }, 0);
}

export interface ParsedInsightDay {
  adId: string;
  day: string;
  adName: string;
  spend: number;
  impressions: number;
  outboundClicks: number;
  purchases: number;
  purchaseValue: number;
  cpm: number | null;
  currency: string | null;
}

export function parseAdInsightDay(row: Record<string, unknown>): ParsedInsightDay | null {
  const adId = String(row.ad_id || '').trim();
  const day = String(row.date_start || '').trim();
  if (!adId || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const spend = Math.round(num(row.spend) * 10000) / 10000;
  const impressions = Math.max(0, Math.trunc(num(row.impressions)));
  const outboundClicks = row.outbound_clicks != null
    ? Math.max(0, Math.trunc(sumActionList(row.outbound_clicks)))
    : Math.max(0, Math.trunc(pickWindowAction(row.actions, ['outbound_click']).value));
  const purchase = pickWindowAction(row.actions, PURCHASE_TYPES);
  const purchases = Math.max(0, purchase.value);
  let purchaseValue = 0;
  if (purchase.type) {
    const matched = pickWindowAction(row.action_values, [purchase.type]);
    purchaseValue = matched.type ? matched.value : pickWindowAction(row.action_values, PURCHASE_TYPES).value;
  } else {
    purchaseValue = pickWindowAction(row.action_values, PURCHASE_TYPES).value;
  }
  const cpmRaw = row.cpm != null ? num(row.cpm) : impressions > 0 ? (spend / impressions) * 1000 : null;
  const currency = typeof row.account_currency === 'string' && /^[A-Z]{3}$/.test(row.account_currency)
    ? row.account_currency
    : null;
  return {
    adId,
    day,
    adName: String(row.ad_name || ''),
    spend,
    impressions,
    outboundClicks,
    purchases,
    purchaseValue: Math.round(purchaseValue * 10000) / 10000,
    cpm: cpmRaw == null ? null : Math.round(cpmRaw * 10000) / 10000,
    currency,
  };
}

export function insightsUrl(accountId: string, since: string, until: string): string {
  const trimmed = accountId.trim();
  const id = trimmed.startsWith('act_') ? trimmed : `act_${trimmed}`;
  const timeRange = encodeURIComponent(JSON.stringify({ since, until }));
  const fields = [
    'ad_id',
    'ad_name',
    'spend',
    'impressions',
    'cpm',
    'outbound_clicks',
    'actions',
    'action_values',
    'account_currency',
    'date_start',
    'date_stop',
  ].join(',');
  return (
    `https://graph.facebook.com/v21.0/${id}/insights?` +
    `fields=${fields}` +
    `&level=ad` +
    `&time_increment=1` +
    `&time_range=${timeRange}` +
    `&action_attribution_windows=${encodeURIComponent('["7d_click"]')}` +
    `&limit=500`
  );
}
