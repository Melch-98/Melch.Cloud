import Panel from './Panel';

export interface KpiDelta {
  /** Already formatted, such as "10.7%" or "$28k". */
  value: string;
  direction: 'up' | 'down';
  /** Sage when the move is good for the business, coral when it is not. */
  good: boolean;
  comparedTo: string;
}

/**
 * Big figure, mono caption, one muted line, and an optional delta.
 * Leave `delta` unset when the page has no prior period. Do not invent one.
 */
export default function KpiCard({
  value,
  caption,
  description,
  delta,
}: {
  value: string;
  caption: string;
  description?: string;
  delta?: KpiDelta | null;
}) {
  return (
    <Panel hover className="p-5">
      <p className="font-display text-3xl font-bold tracking-[-0.01em] text-brand-text-primary tabular-nums">{value}</p>
      <p className="mt-3 font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">{caption}</p>
      {description ? (
        <p className="mt-1 text-sm leading-snug text-brand-text-secondary">{description}</p>
      ) : null}
      {delta ? (
        <p className={`mt-3 font-mono text-xs ${delta.good ? 'text-chart-sage' : 'text-chart-coral'}`}>
          {delta.direction === 'up' ? '▲' : '▼'} {delta.value} vs {delta.comparedTo}
        </p>
      ) : null}
    </Panel>
  );
}
