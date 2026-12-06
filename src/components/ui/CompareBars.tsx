/**
 * Horizontal bars. The largest value is cream. The rest are muted brown.
 * Rounded ends, a faint track, mono figures.
 */
export default function CompareBars({
  rows,
  format,
}: {
  rows: {
    id: string;
    label: string;
    value: number;
    detail?: string;
    mark?: string;
    tone?: 'sage' | 'coral' | 'muted';
  }[];
  format: (value: number) => string;
}) {
  if (rows.length === 0) return null;
  const max = Math.max(...rows.map((row) => row.value), 0);
  return (
    <div className="space-y-5">
      {rows.map((row) => {
        const primary = max > 0 && row.value === max;
        const width = max > 0 ? Math.max((row.value / max) * 100, row.value > 0 ? 2 : 0) : 0;
        return (
          <div key={row.id}>
            <div className="mb-2 flex items-baseline justify-between gap-4">
              <span className="min-w-0 truncate text-sm font-semibold text-brand-text-primary">{row.label}</span>
              <span className="flex shrink-0 items-baseline gap-3 font-mono text-xs tabular-nums">
                {row.mark ? (
                  <span
                    className={
                      row.tone === 'sage'
                        ? 'text-chart-sage'
                        : row.tone === 'coral'
                          ? 'text-chart-coral'
                          : 'text-brand-text-secondary'
                    }
                  >
                    {row.mark}
                  </span>
                ) : null}
                <span className="text-brand-text-secondary">{format(row.value)}</span>
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-white/[0.05]">
              <div
                className={`h-full rounded-full ${primary ? 'bg-chart-cream' : 'bg-chart-brown'}`}
                style={{ width: `${width}%` }}
              />
            </div>
            {row.detail ? (
              <p className="mt-1.5 font-mono text-xs text-brand-text-secondary">{row.detail}</p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
