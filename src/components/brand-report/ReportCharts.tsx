import type { BrandReport } from '@/lib/brand-report/types';

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / pow) * pow;
}

export default function ReportCharts({ report }: { report: BrandReport }) {
  const theme = report.theme;
  const months = report.months;
  const spendMax = niceMax(Math.max(...months.map((month) => month.ugcSpend + month.trybeSpend + month.otherSpend), 1));
  const cpaValues = months.flatMap((month) => [month.trybeCpa, month.ugcCpa, month.otherCpa]).filter((value): value is number => value != null);
  const cpaMax = niceMax(Math.max(...cpaValues, 1));
  const width = 920;
  const height = 260;
  const pad = { top: 16, right: 16, bottom: 36, left: 56 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(months.length, 1);
  const barW = Math.min(42, slot * 0.55);

  const ySpend = (value: number) => pad.top + innerH - (value / spendMax) * innerH;
  const yCpa = (value: number) => pad.top + innerH - (value / cpaMax) * innerH;
  const xAt = (index: number) => pad.left + slot * index + slot / 2;

  function linePath(key: 'trybeCpa' | 'ugcCpa' | 'otherCpa'): string {
    let started = false;
    return months.map((month, index) => {
      const value = month[key];
      if (value == null) {
        started = false;
        return '';
      }
      const cmd = started ? 'L' : 'M';
      started = true;
      return `${cmd}${xAt(index)},${yCpa(value)}`;
    }).join(' ');
  }

  return (
    <div className="space-y-4">
      <div className="rounded-[10px] p-4" style={{ background: theme.surface }}>
        <p className="mb-3 text-sm font-medium" style={{ color: theme.text }}>Monthly Meta spend by group</p>
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Monthly Meta spend by group">
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const value = spendMax * tick;
            const y = ySpend(value);
            return (
              <g key={tick}>
                <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke={`${theme.muted}33`} />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill={theme.muted}>{Math.round(value)}</text>
              </g>
            );
          })}
          {months.map((month, index) => {
            const x = xAt(index) - barW / 2;
            const otherH = (month.otherSpend / spendMax) * innerH;
            const trybeH = (month.trybeSpend / spendMax) * innerH;
            const ugcH = (month.ugcSpend / spendMax) * innerH;
            const base = pad.top + innerH;
            return (
              <g key={month.month}>
                <rect x={x} y={base - otherH} width={barW} height={otherH} fill={theme.chartOther} />
                <rect x={x} y={base - otherH - trybeH} width={barW} height={trybeH} fill={theme.chartTrybe} />
                <rect x={x} y={base - otherH - trybeH - ugcH} width={barW} height={ugcH} fill={theme.chartUgc} />
                <text x={xAt(index)} y={height - 12} textAnchor="middle" fontSize="11" fill={theme.muted}>
                  {month.partial ? `${month.label}*` : month.label}
                </text>
              </g>
            );
          })}
        </svg>
        <Legend theme={theme} />
      </div>

      <div className="rounded-[10px] p-4" style={{ background: theme.surface }}>
        <p className="mb-3 text-sm font-medium" style={{ color: theme.text }}>Monthly cost per purchase by group</p>
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Monthly cost per purchase by group">
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const value = cpaMax * tick;
            const y = yCpa(value);
            return (
              <g key={tick}>
                <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke={`${theme.muted}33`} />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill={theme.muted}>{Math.round(value)}</text>
              </g>
            );
          })}
          <path d={linePath('otherCpa')} fill="none" stroke={theme.chartOther} strokeWidth="2" />
          <path d={linePath('trybeCpa')} fill="none" stroke={theme.chartTrybe} strokeWidth="2" />
          <path d={linePath('ugcCpa')} fill="none" stroke={theme.chartUgc} strokeWidth="2" />
          {months.map((month, index) => (
            <g key={month.month}>
              {month.otherCpa != null ? <circle cx={xAt(index)} cy={yCpa(month.otherCpa)} r="3.5" fill={theme.chartOther} /> : null}
              {month.trybeCpa != null ? <circle cx={xAt(index)} cy={yCpa(month.trybeCpa)} r="3.5" fill={theme.chartTrybe} /> : null}
              {month.ugcCpa != null ? <circle cx={xAt(index)} cy={yCpa(month.ugcCpa)} r="3.5" fill={theme.chartUgc} /> : null}
              <text x={xAt(index)} y={height - 12} textAnchor="middle" fontSize="11" fill={theme.muted}>
                {month.partial ? `${month.label}*` : month.label}
              </text>
            </g>
          ))}
        </svg>
        <Legend theme={theme} />
      </div>
    </div>
  );
}

function Legend({ theme }: { theme: BrandReport['theme'] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-4 text-xs" style={{ color: theme.muted }}>
      <span><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: theme.chartUgc }} />UGC</span>
      <span><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: theme.chartTrybe }} />Trybe</span>
      <span><i className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: theme.chartOther }} />Other</span>
    </div>
  );
}
