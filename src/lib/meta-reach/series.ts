import { addDays, daysBetween } from '@/lib/meta-reach/dates';

/** Peter's chart uses a 7-day simple moving average. Partial windows are not plotted. */
export const SMA_DAYS = 7;

export type ReachKind = 'new_segment' | 'total';

export const NEW_REACH_DEFINITION =
  'New reach is Meta’s new-audience segment (insights breakdown user_segment_key, values such as new). One number per day: unique people in that segment that day, at the ad account. It is averaged over 7 days. It is not added across days, ads, or segments. Meta only returns this breakdown for Advantage+ shopping campaigns. Engaged and existing customers are not included.';

export const TOTAL_REACH_DEFINITION =
  'Total reach is unique people who saw any ad on this account that day. Meta did not return a new-audience segment for this range, so this chart is not new reach. Each point is that day’s account reach, then a 7-day average. Days are not added together.';

export interface StoredReachDay {
  day: string;
  spend: number;
  total_reach: number;
  new_reach: number | null;
  currency?: string | null;
}

export interface DailyPoint {
  day: string;
  /** Unique people that day. Null is a gap, not a zero. */
  reach: number | null;
  spend: number | null;
}

export interface SmaPoint {
  day: string;
  /** 7-day average of daily unique reach. Not a sum. */
  reach: number;
  /** 7-day average of daily total spend. */
  spend: number;
  /**
   * Average reach divided by average spend.
   * Null when the 7-day average spend is 0.
   * This is not the average of the seven daily ratios.
   */
  reachPerDollar: number | null;
}

export function reachLabel(kind: ReachKind): string {
  return kind === 'new_segment' ? 'New reach' : 'Total reach';
}

export function ratioLabel(kind: ReachKind): string {
  return kind === 'new_segment' ? 'New reach per $1' : 'Total reach per $1';
}

export function definitionFor(kind: ReachKind): string {
  return kind === 'new_segment' ? NEW_REACH_DEFINITION : TOTAL_REACH_DEFINITION;
}

/**
 * New reach only when this range actually has Meta's new-audience number.
 * A null new_reach is "not returned", not zero. One stored new-audience day
 * is enough to label the range as that segment; other days stay gaps.
 */
export function reachSeriesKind(rows: Array<{ new_reach: number | null }>): ReachKind {
  return rows.some((row) => row.new_reach !== null && row.new_reach !== undefined) ? 'new_segment' : 'total';
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function contiguous(window: DailyPoint[]): boolean {
  for (let i = 1; i < window.length; i += 1) {
    if (daysBetween(window[i - 1].day, window[i].day) !== 1) return false;
  }
  return true;
}

/**
 * 7-day simple moving average of daily account reach and daily total spend.
 * A point is emitted only when the 7 calendar days ending that day are all
 * present. A missing day is not treated as zero and is not skipped so the
 * other days can still average. Reach inside the window is averaged, never summed.
 * reachPerDollar is that reach average divided by that spend average.
 */
export function movingAverage(points: DailyPoint[], window = SMA_DAYS): SmaPoint[] {
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  const out: SmaPoint[] = [];
  for (let i = window - 1; i < sorted.length; i += 1) {
    const slice = sorted.slice(i - window + 1, i + 1);
    if (slice.length !== window || !contiguous(slice)) continue;
    if (slice.some((point) => point.reach === null || point.spend === null)) continue;
    const reach = average(slice.map((point) => point.reach as number));
    const spend = average(slice.map((point) => point.spend as number));
    out.push({
      day: sorted[i].day,
      reach,
      spend,
      reachPerDollar: spend === 0 ? null : reach / spend,
    });
  }
  return out;
}

/** Collapse duplicate days without adding reach. The first row wins. */
export function dedupeDays(points: DailyPoint[]): DailyPoint[] {
  const seen = new Set<string>();
  const out: DailyPoint[] = [];
  for (const point of [...points].sort((a, b) => a.day.localeCompare(b.day))) {
    if (seen.has(point.day)) continue;
    seen.add(point.day);
    out.push(point);
  }
  return out;
}

export function toDailyPoints(rows: StoredReachDay[], kind: ReachKind): DailyPoint[] {
  return dedupeDays(rows.map((row) => ({
    day: row.day,
    reach: kind === 'new_segment' ? row.new_reach : row.total_reach,
    spend: row.spend,
  })));
}

export interface ChartSeries {
  kind: ReachKind;
  /** Daily points inside the visible range, including gaps as null reach. */
  daily: DailyPoint[];
  /** SMA points whose day falls inside the visible range. Warmup days before `since` are used and then dropped. */
  series: SmaPoint[];
}

/**
 * Kind is decided from the visible range only.
 * The average still reads the warmup days before `since`, so the first
 * visible day can be a full 7-day window.
 */
export function chartSeries(rows: StoredReachDay[], since: string, until: string): ChartSeries {
  const inRange = rows.filter((row) => row.day >= since && row.day <= until);
  const kind = reachSeriesKind(inRange);
  const warmupSince = addDays(since, -(SMA_DAYS - 1));
  const withWarmup = rows.filter((row) => row.day >= warmupSince && row.day <= until);
  const series = movingAverage(toDailyPoints(withWarmup, kind)).filter((point) => point.day >= since && point.day <= until);
  return {
    kind,
    daily: toDailyPoints(inRange, kind),
    series,
  };
}

export interface RatioChange {
  fromDay: string;
  toDay: string;
  from: number;
  to: number;
  /** (to - from) / from. Negative means reach per dollar fell. */
  delta: number;
}

/** Compare the latest ratio with the ratio on the day `daysBack` earlier. */
export function ratioChange(series: SmaPoint[], daysBack: number): RatioChange | null {
  const latest = [...series].reverse().find((point) => point.reachPerDollar !== null);
  if (!latest || latest.reachPerDollar === null) return null;
  const fromDay = addDays(latest.day, -daysBack);
  const earlier = series.find((point) => point.day === fromDay && point.reachPerDollar !== null);
  if (!earlier || earlier.reachPerDollar === null || earlier.reachPerDollar === 0) return null;
  return {
    fromDay,
    toDay: latest.day,
    from: earlier.reachPerDollar,
    to: latest.reachPerDollar,
    delta: (latest.reachPerDollar - earlier.reachPerDollar) / earlier.reachPerDollar,
  };
}

/** First plotted ratio versus the last, across whatever range is on screen. */
export function rangeRatioChange(series: SmaPoint[]): RatioChange | null {
  const plotted = series.filter((point) => point.reachPerDollar !== null);
  if (plotted.length < 2) return null;
  const first = plotted[0];
  const last = plotted[plotted.length - 1];
  if (first.reachPerDollar === null || last.reachPerDollar === null || first.reachPerDollar === 0) return null;
  return {
    fromDay: first.day,
    toDay: last.day,
    from: first.reachPerDollar,
    to: last.reachPerDollar,
    delta: (last.reachPerDollar - first.reachPerDollar) / first.reachPerDollar,
  };
}

export interface TableRow {
  day: string;
  dailyReach: number | null;
  dailySpend: number | null;
  avgReach: number | null;
  avgSpend: number | null;
  reachPerDollar: number | null;
}

export function tableRows(daily: DailyPoint[], series: SmaPoint[]): TableRow[] {
  const byDay = new Map(series.map((point) => [point.day, point]));
  return daily.map((point) => {
    const avg = byDay.get(point.day);
    return {
      day: point.day,
      dailyReach: point.reach,
      dailySpend: point.spend,
      avgReach: avg ? avg.reach : null,
      avgSpend: avg ? avg.spend : null,
      reachPerDollar: avg ? avg.reachPerDollar : null,
    };
  });
}

function csvNumber(value: number | null, digits: number): string {
  if (value === null) return '';
  return value.toFixed(digits);
}

export function toCsv(rows: TableRow[], kind: ReachKind): string {
  const reach = reachLabel(kind);
  const headers = [
    'Day',
    `${reach} (daily unique)`,
    'Spend (daily total)',
    `${reach} (7d average)`,
    'Spend (7d average)',
    `${ratioLabel(kind)} (7d average reach / 7d average spend)`,
  ];
  const lines = rows.map((row) => [
    row.day,
    csvNumber(row.dailyReach, 0),
    csvNumber(row.dailySpend, 2),
    csvNumber(row.avgReach, 2),
    csvNumber(row.avgSpend, 2),
    csvNumber(row.reachPerDollar, 4),
  ].join(','));
  return [headers.join(','), ...lines].join('\n');
}
