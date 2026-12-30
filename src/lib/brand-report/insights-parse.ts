import { pickAction, PURCHASE_TYPES } from '@/lib/meta-funnel';

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}

function sumActionList(arr: unknown): number {
  if (typeof arr === 'number' || typeof arr === 'string') return num(arr);
  if (!Array.isArray(arr)) return 0;
  return arr.reduce((sum, row) => {
    if (!row || typeof row !== 'object') return sum;
    return sum + num((row as { value?: unknown }).value);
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
    : Math.max(0, Math.trunc(pickAction(row.actions, ['outbound_click']).value));
  const purchase = pickAction(row.actions, PURCHASE_TYPES);
  const purchases = Math.max(0, purchase.value);
  let purchaseValue = 0;
  if (purchase.type) {
    const matched = pickAction(row.action_values, [purchase.type]);
    purchaseValue = matched.type ? matched.value : pickAction(row.action_values, PURCHASE_TYPES).value;
  } else {
    purchaseValue = pickAction(row.action_values, PURCHASE_TYPES).value;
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
