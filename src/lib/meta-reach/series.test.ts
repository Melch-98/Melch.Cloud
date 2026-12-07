import { describe, expect, it } from 'vitest';
import { addDays } from '@/lib/meta-reach/dates';
import {
  chartSeries,
  movingAverage,
  rangeRatioChange,
  ratioChange,
  ratioLabel,
  reachLabel,
  tableRows,
  toCsv,
  type DailyPoint,
  type StoredReachDay,
} from '@/lib/meta-reach/series';

function days(start: string, reach: number[], spend: number[]): DailyPoint[] {
  return reach.map((value, index) => ({
    day: addDays(start, index),
    reach: value,
    spend: spend[index],
  }));
}

describe('7-day moving average of daily reach and spend', () => {
  it('averages 7 daily unique values and does not plot a shorter window', () => {
    const points = days('2026-01-01', [7, 7, 7, 7, 7, 7, 14], [10, 10, 10, 10, 10, 10, 10]);
    const series = movingAverage(points);
    expect(series).toHaveLength(1);
    expect(series[0].day).toBe('2026-01-07');
    expect(series[0].reach).toBeCloseTo(8);
    expect(series[0].spend).toBeCloseTo(10);
    expect(series.map((point) => point.day)).not.toContain('2026-01-06');
  });

  it('does not add the 7 days together', () => {
    const points = days('2026-01-01', [10, 10, 10, 10, 10, 10, 10], [1, 1, 1, 1, 1, 1, 1]);
    const series = movingAverage(points);
    expect(series[0].reach).toBe(10);
    expect(series[0].reach).not.toBe(70);
  });

  it('divides the reach average by the spend average, not the average of daily ratios', () => {
    const points = days('2026-01-01', [10, 10, 10, 10, 10, 10, 100], [1, 1, 1, 1, 1, 1, 50]);
    const series = movingAverage(points);
    const averageOfRatios = (10 + 10 + 10 + 10 + 10 + 10 + 2) / 7;
    expect(series[0].reach).toBeCloseTo(160 / 7);
    expect(series[0].spend).toBeCloseTo(56 / 7);
    expect(series[0].reachPerDollar).toBeCloseTo((160 / 7) / (56 / 7));
    expect(series[0].reachPerDollar).not.toBeCloseTo(averageOfRatios);
  });

  it('leaves the ratio empty when the 7-day spend average is zero', () => {
    const points = days('2026-01-01', [10, 10, 10, 10, 10, 10, 10], [0, 0, 0, 0, 0, 0, 0]);
    const series = movingAverage(points);
    expect(series[0].spend).toBe(0);
    expect(series[0].reach).toBe(10);
    expect(series[0].reachPerDollar).toBeNull();
  });

  it('does not bridge a missing day or treat it as zero', () => {
    const present = days('2026-01-01', [7, 7, 7, 7, 7, 7, 7], [1, 1, 1, 1, 1, 1, 1]);
    const afterGap = days('2026-01-09', [9, 9, 9, 9, 9, 9, 9], [1, 1, 1, 1, 1, 1, 1]);
    const series = movingAverage([...present, ...afterGap]);
    const daysPlotted = series.map((point) => point.day);
    expect(daysPlotted).toContain('2026-01-07');
    expect(daysPlotted).not.toContain('2026-01-09');
    expect(daysPlotted).not.toContain('2026-01-14');
    expect(daysPlotted).toContain('2026-01-15');
    expect(series.find((point) => point.day === '2026-01-15')?.reach).toBe(9);
  });

  it('uses warmup days so the first visible day is a full 7-day average', () => {
    const rows: StoredReachDay[] = [];
    for (let i = 0; i < 10; i += 1) {
      rows.push({
        day: addDays('2026-01-01', i),
        spend: 10,
        total_reach: 1000,
        new_reach: 70,
      });
    }
    const chart = chartSeries(rows, '2026-01-07', '2026-01-10');
    expect(chart.kind).toBe('new_segment');
    expect(chart.series[0].day).toBe('2026-01-07');
    expect(chart.series[0].reach).toBe(70);
    expect(chart.series[0].reachPerDollar).toBeCloseTo(7);
    expect(chart.daily).toHaveLength(4);
  });

  it('labels the range as total reach when Meta stored no new-audience number', () => {
    const rows: StoredReachDay[] = Array.from({ length: 7 }, (_, i) => ({
      day: addDays('2026-03-01', i),
      spend: 20,
      total_reach: 400,
      new_reach: null,
    }));
    const chart = chartSeries(rows, '2026-03-01', '2026-03-07');
    expect(chart.kind).toBe('total');
    expect(reachLabel(chart.kind)).toBe('Total reach');
    expect(ratioLabel(chart.kind)).toBe('Total reach per $1');
    expect(chart.series[0].reach).toBe(400);
    expect(chart.series[0].reach).not.toBe(0);
  });

  it('does not call a new-audience gap a total-reach day', () => {
    const rows: StoredReachDay[] = Array.from({ length: 8 }, (_, i) => ({
      day: addDays('2026-04-01', i),
      spend: 5,
      total_reach: 900,
      new_reach: i === 7 ? null : 30,
    }));
    const chart = chartSeries(rows, '2026-04-01', '2026-04-08');
    expect(chart.kind).toBe('new_segment');
    expect(chart.series.map((point) => point.day)).not.toContain('2026-04-08');
    expect(chart.daily.find((point) => point.day === '2026-04-08')?.reach).toBeNull();
  });
});

describe('reach per dollar change', () => {
  it('flags a drop against the ratio 7 days earlier', () => {
    const points = days(
      '2026-05-01',
      Array.from({ length: 14 }, () => 70),
      [...Array.from({ length: 7 }, () => 10), ...Array.from({ length: 7 }, () => 20)],
    );
    const series = movingAverage(points);
    const change = ratioChange(series, 7);
    expect(change).not.toBeNull();
    expect(change!.from).toBeCloseTo(7);
    expect(change!.to).toBeCloseTo(70 / 20);
    expect(change!.delta).toBeLessThan(0);
  });

  it('compares the first plotted ratio in the range with the last', () => {
    const points = days('2026-06-01', [70, 70, 70, 70, 70, 70, 70, 14], [10, 10, 10, 10, 10, 10, 10, 10]);
    const series = movingAverage(points);
    const change = rangeRatioChange(series);
    expect(change!.from).toBeCloseTo(7);
    expect(change!.to).toBeCloseTo((70 * 6 + 14) / 7 / 10);
    expect(change!.delta).toBeLessThan(0);
  });
});

describe('csv', () => {
  it('names the columns for total reach and keeps the daily value off the 7-day sum', () => {
    const daily = days('2026-01-01', [10, 10, 10, 10, 10, 10, 10], [2, 2, 2, 2, 2, 2, 2]);
    const series = movingAverage(daily);
    const table = tableRows(daily, series);
    const csv = toCsv(table, 'total');
    expect(csv.split('\n')[0]).toContain('Total reach (daily unique)');
    expect(csv).not.toContain('New reach');
    const last = csv.trim().split('\n').at(-1) || '';
    expect(last.startsWith('2026-01-07,10,2.00,10.00')).toBe(true);
    expect(last).not.toContain(',70,');
  });
});
