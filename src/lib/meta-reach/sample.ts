import { addDays } from '@/lib/meta-reach/dates';
import type { StoredReachDay } from '@/lib/meta-reach/series';

/**
 * A falling new-reach-per-dollar curve for the dev preview (?sample=1).
 * Not a brand's Meta account.
 */
export function sampleReachRows(today: string): StoredReachDay[] {
  const rows: StoredReachDay[] = [];
  const span = 119;
  for (let ago = span; ago >= 0; ago -= 1) {
    const t = (span - ago) / span;
    const spend = Math.round((900 + 220 * Math.sin(ago / 8)) * 100) / 100;
    const perDollar = 36 - 22 * t;
    const newReach = Math.round(spend * perDollar);
    rows.push({
      day: addDays(today, -ago),
      spend,
      total_reach: newReach + 4000,
      new_reach: newReach,
      currency: 'USD',
    });
  }
  return rows;
}
