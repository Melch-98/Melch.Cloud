'use client';

import { useMemo, useState } from 'react';
import { Download, LineChart, Table2 } from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import GoldTabs from '@/components/GoldTabs';
import KpiCard from '@/components/ui/KpiCard';
import Panel from '@/components/ui/Panel';
import Pill from '@/components/ui/Pill';
import { buttonClass } from '@/components/ui/styles';
import { makeFmt } from '@/lib/format';
import { addDays, utcDay } from '@/lib/meta-reach/dates';
import {
  chartSeries,
  rangeRatioChange,
  ratioChange,
  ratioLabel,
  reachLabel,
  tableRows,
  toCsv,
  type StoredReachDay,
} from '@/lib/meta-reach/series';

const CREAM = '#f3ead7';
const BROWN = '#8c735c';
const GOLD = '#c8b89a';

const PRESETS = [30, 90, 180, 365] as const;

function pretty(ymd: string): string {
  const parts = ymd.split('-').map(Number);
  return new Date(Date.UTC(parts[0], (parts[1] || 1) - 1, parts[2] || 1)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function axisDay(ymd: string): string {
  const parts = ymd.split('-').map(Number);
  return `${parts[1]}/${parts[2]}`;
}

function formatRatio(value: number): string {
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function formatPct(delta: number): string {
  return `${(Math.abs(delta) * 100).toFixed(1)}%`;
}

interface TipRow {
  name?: string;
  value?: number | null;
  color?: string;
  dataKey?: string;
}

function ChartTip({
  active,
  label,
  reachName,
  ratioName,
  spendName,
  formatSpend,
  point,
}: {
  active?: boolean;
  payload?: TipRow[];
  label?: string;
  reachName: string;
  ratioName: string;
  spendName: string;
  formatSpend: (value: number) => string;
  point?: { reach: number; spend: number; reachPerDollar: number | null };
}) {
  if (!active || !label || !point) return null;
  const lines = [
    { key: 'reach', name: reachName, color: CREAM, text: Math.round(point.reach).toLocaleString('en-US') },
    { key: 'spend', name: spendName, color: BROWN, text: formatSpend(point.spend) },
    { key: 'ratio', name: ratioName, color: GOLD, text: point.reachPerDollar == null ? '—' : formatRatio(point.reachPerDollar) },
  ];
  return (
    <div className="rounded-lg border border-line bg-surface-overlay px-3 py-2 text-xs text-brand-text-primary shadow-popover">
      <p className="mb-1 font-mono uppercase tracking-[0.14em] text-brand-text-secondary">{pretty(String(label))}</p>
      {lines.map((line) => (
        <p key={line.key} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: line.color }} />
          <span className="text-brand-text-secondary">{line.name}</span>
          <span className="font-semibold tabular-nums">{line.text}</span>
        </p>
      ))}
      <p className="mt-1 text-brand-text-secondary">7-day averages. Reach is unique people that day, not a sum.</p>
    </div>
  );
}

export default function ReachSpendPanel({
  brandName,
  currency,
  rows,
  since,
  until,
  onRange,
  syncedAt,
  lastError,
  sample,
}: {
  brandName: string;
  currency: string | null;
  rows: StoredReachDay[];
  since: string;
  until: string;
  onRange: (since: string, until: string) => void;
  syncedAt: string | null;
  lastError: string | null;
  sample: boolean;
}) {
  const [tab, setTab] = useState<'chart' | 'data'>('chart');
  const fmt = useMemo(() => (currency ? makeFmt(currency) : null), [currency]);
  const chart = useMemo(() => chartSeries(rows, since, until), [rows, since, until]);
  const table = useMemo(() => tableRows(chart.daily, chart.series), [chart]);
  const week = ratioChange(chart.series, 7);
  const across = rangeRatioChange(chart.series);
  const latest = chart.series.length ? chart.series[chart.series.length - 1] : null;
  const plotted = useMemo(() => {
    const ratios = chart.series.flatMap((point) => (point.reachPerDollar == null ? [] : [point.reachPerDollar]));
    const reaches = chart.series.map((point) => point.reach);
    const minRatio = ratios.length ? Math.min(...ratios) : 0;
    const maxRatio = ratios.length ? Math.max(...ratios) : 1;
    const minReach = reaches.length ? Math.min(...reaches) : 0;
    const maxReach = reaches.length ? Math.max(...reaches) : 1;
    const ratioSpan = maxRatio - minRatio || 1;
    const reachSpan = maxReach - minReach || 1;
    return chart.series.map((point) => ({
      ...point,
      ratioScaled: point.reachPerDollar == null
        ? null
        : minReach + ((point.reachPerDollar - minRatio) / ratioSpan) * reachSpan,
    }));
  }, [chart.series]);
  const byDay = useMemo(() => new Map(chart.series.map((point) => [point.day, point])), [chart.series]);
  const reachName = reachLabel(chart.kind);
  const perDollar = ratioLabel(chart.kind);
  const spendLabel = fmt ? `Amount spent (${fmt.code})` : 'Amount spent';

  const money = (value: number) => (fmt ? fmt.currencyFull(value) : value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const people = (value: number) => Math.round(value).toLocaleString('en-US');

  const applyPreset = (days: number) => {
    const end = until || utcDay();
    onRange(addDays(end, -(days - 1)), end);
  };
  const presetDays = PRESETS.find((days) => addDays(until, -(days - 1)) === since);

  const exportCsv = () => {
    const csv = toCsv(table, chart.kind);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reach-spend-${brandName.replace(/\s+/g, '-').toLowerCase()}-${since}-${until}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const delta = week && week.delta !== 0 ? {
    value: formatPct(week.delta),
    direction: week.delta > 0 ? 'up' as const : 'down' as const,
    good: week.delta > 0,
    comparedTo: '7 days earlier',
  } : null;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {PRESETS.map((days) => (
          <Pill key={days} active={presetDays === days} onClick={() => applyPreset(days)}>
            {days === 365 ? 'Last 12 months' : `Last ${days} days`}
          </Pill>
        ))}
        <label className="sr-only" htmlFor="reach-since">From</label>
        <input
          id="reach-since"
          type="date"
          value={since}
          max={until}
          onChange={(event) => event.target.value && onRange(event.target.value, until)}
          className="rounded-lg border border-line-strong bg-transparent px-4 py-2 text-sm font-semibold text-brand-text-primary"
          style={{ colorScheme: 'dark' }}
        />
        <label className="sr-only" htmlFor="reach-until">To</label>
        <input
          id="reach-until"
          type="date"
          value={until}
          min={since}
          onChange={(event) => event.target.value && onRange(since, event.target.value)}
          className="rounded-lg border border-line-strong bg-transparent px-4 py-2 text-sm font-semibold text-brand-text-primary"
          style={{ colorScheme: 'dark' }}
        />
      </div>

      <div className="mb-8 grid gap-3 md:grid-cols-3">
        <KpiCard
          value={latest ? people(latest.reach) : '—'}
          caption={`${reachName}, 7-day average`}
          description="Unique people on the last day in the average. Not a sum of the week."
        />
        <KpiCard
          value={latest ? money(latest.spend) : '—'}
          caption="Amount spent, 7-day average"
          description="Total account spend, every campaign."
        />
        <KpiCard
          value={latest?.reachPerDollar != null ? formatRatio(latest.reachPerDollar) : '—'}
          caption={perDollar}
          description="7-day average reach divided by 7-day average spend."
          delta={delta}
        />
      </div>

      <GoldTabs
        ariaLabel="Reach chart or data"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'chart', label: 'Chart', icon: LineChart },
          { key: 'data', label: 'Data', icon: Table2 },
        ]}
      />

      {tab === 'chart' ? (
        <Panel className="p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-brand-text-primary">{reachName} vs spend</h2>
              <p className="mt-1 max-w-3xl text-sm leading-relaxed text-brand-text-secondary">
                Left axis is {reachName.toLowerCase()}. Right axis is amount spent. The gold line is {perDollar.toLowerCase()} on its own scale.
              </p>
            </div>
            <button type="button" className={buttonClass} onClick={exportCsv} disabled={!table.length}>
              <Download size={16} aria-hidden />
              Export CSV
            </button>
          </div>
          {chart.series.length ? (
            <div className="h-80 w-full" role="img" aria-label={`${reachName} and spend, 7-day average, ${pretty(since)} to ${pretty(until)}`}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={plotted} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tickFormatter={axisDay}
                    tick={{ fill: '#b0b0b0', fontSize: 12 }}
                    axisLine={{ stroke: 'rgba(255,255,255,0.16)' }}
                    tickLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    yAxisId="reach"
                    tickFormatter={(value: number) => Math.round(value).toLocaleString('en-US')}
                    tick={{ fill: CREAM, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <YAxis
                    yAxisId="spend"
                    orientation="right"
                    tickFormatter={(value: number) => (fmt ? fmt.currency(value) : Math.round(value).toLocaleString('en-US'))}
                    tick={{ fill: BROWN, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                  />
                  <Tooltip
                    content={(tipProps) => (
                      <ChartTip
                        active={tipProps.active}
                        label={typeof tipProps.label === 'string' ? tipProps.label : undefined}
                        reachName={reachName}
                        ratioName={perDollar}
                        spendName={spendLabel}
                        formatSpend={money}
                        point={typeof tipProps.label === 'string' ? byDay.get(tipProps.label) : undefined}
                      />
                    )}
                  />
                  <Area
                    yAxisId="spend"
                    type="monotone"
                    dataKey="spend"
                    name={spendLabel}
                    stroke={BROWN}
                    fill={BROWN}
                    fillOpacity={0.28}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="reach"
                    type="monotone"
                    dataKey="reach"
                    name={reachName}
                    stroke={CREAM}
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="reach"
                    type="monotone"
                    dataKey="ratioScaled"
                    name={perDollar}
                    stroke={GOLD}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-16 text-center text-sm text-brand-text-secondary">
              {chart.daily.length
                ? 'A 7-day average needs 7 days in a row. This range does not have that yet.'
                : 'Nothing stored for this range yet.'}
            </p>
          )}
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-brand-text-secondary">
            <li className="flex items-center gap-2">
              <span className="inline-block h-0.5 w-4" style={{ background: CREAM }} />
              {reachName}, 7-day average
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-2 w-4 rounded-sm" style={{ background: BROWN, opacity: 0.7 }} />
              Amount spent, 7-day average
            </li>
            <li className="flex items-center gap-2">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dashed" style={{ borderColor: GOLD }} />
              {perDollar}, own scale
            </li>
          </ul>
          <p className="mt-3 text-sm leading-relaxed text-brand-text-secondary">
            Each point averages the seven daily values ending that day. Daily reach is unique people that day. Those days are not added together.
          </p>
          {across ? (
            <p className={`mt-2 text-sm ${across.delta < 0 ? 'text-chart-coral' : 'text-chart-sage'}`}>
              {perDollar} is {across.delta < 0 ? 'down' : 'up'} {formatPct(across.delta)} from {pretty(across.fromDay)} to {pretty(across.toDay)}.
            </p>
          ) : null}
        </Panel>
      ) : (
        <Panel className="p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-brand-text-primary">{reachName} by day</h2>
            <button type="button" className={buttonClass} onClick={exportCsv} disabled={!table.length}>
              <Download size={16} aria-hidden />
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{reachName} and spend by day for {brandName}</caption>
              <thead>
                <tr className="font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">
                  <th className="py-2 pr-4 font-medium">Day</th>
                  <th className="py-2 pr-4 font-medium">{reachName}, that day</th>
                  <th className="py-2 pr-4 font-medium">Spend, that day</th>
                  <th className="py-2 pr-4 font-medium">{reachName}, 7-day avg</th>
                  <th className="py-2 pr-4 font-medium">Spend, 7-day avg</th>
                  <th className="py-2 font-medium">{perDollar}</th>
                </tr>
              </thead>
              <tbody>
                {table.map((row) => (
                  <tr key={row.day} className="border-t border-line tabular-nums text-brand-text-primary">
                    <td className="py-2 pr-4">{pretty(row.day)}</td>
                    <td className="py-2 pr-4">{row.dailyReach === null ? '—' : people(row.dailyReach)}</td>
                    <td className="py-2 pr-4">{row.dailySpend === null ? '—' : money(row.dailySpend)}</td>
                    <td className="py-2 pr-4">{row.avgReach === null ? '—' : people(row.avgReach)}</td>
                    <td className="py-2 pr-4">{row.avgSpend === null ? '—' : money(row.avgSpend)}</td>
                    <td className="py-2">{row.reachPerDollar === null ? '—' : formatRatio(row.reachPerDollar)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!table.length ? (
              <p className="py-10 text-center text-sm text-brand-text-secondary">Nothing stored for this range yet.</p>
            ) : null}
          </div>
        </Panel>
      )}

      <p className="mt-4 text-xs text-brand-text-secondary">
        {sample ? 'Sample data. Not a live Meta account. ' : null}
        {syncedAt ? `Last sync ${pretty(syncedAt.slice(0, 10))}. ` : null}
        {currency ? `Spend is ${currency}. ` : 'Spend currency was not returned. '}
        {lastError ? `Last sync note: ${lastError}` : null}
      </p>
    </div>
  );
}
