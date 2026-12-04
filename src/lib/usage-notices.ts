import { shiftIsoDate, utcToday } from '@/lib/usage-end-date';

export type UsageMilestone = '7d' | '1d' | '0d';

/** The in-app notice for this calendar day, or null when today is not a milestone. */
export function milestoneForDue(today: string, due: string): UsageMilestone | null {
  const day = due.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (day === shiftIsoDate(today, 7)) return '7d';
  if (day === shiftIsoDate(today, 1)) return '1d';
  if (day === today) return '0d';
  return null;
}

export function noticeKey(submissionId: string, milestone: UsageMilestone): string {
  return `${submissionId}:${milestone}`;
}

/** One notice per batch per milestone. A key already stored is not inserted again. */
export function shouldInsertNotice(existing: ReadonlySet<string>, submissionId: string, milestone: UsageMilestone): boolean {
  return !existing.has(noticeKey(submissionId, milestone));
}

export interface UsageNoticeResult {
  considered: number;
  recorded: number;
  alreadySent: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ServiceClient = any;

interface NoticeCandidate {
  id: string;
  brand_id: string;
  usage_end_date: string | null;
  usage_perpetual?: boolean | null;
}

/**
 * In-app notices only. There is no expiry email.
 * Rows with no end date, including perpetual, are not considered.
 */
export async function recordUsageNotices(
  supabase: ServiceClient,
  now = new Date()
): Promise<UsageNoticeResult> {
  const today = utcToday(now);
  const { data, error } = await supabase
    .from('submissions')
    .select('id, brand_id, usage_end_date, usage_perpetual')
    .eq('is_whitelist', true)
    .not('usage_end_date', 'is', null);
  if (error) throw new Error(error.message);

  const due: Array<{ id: string; brand_id: string; milestone: UsageMilestone; due_date: string }> = [];
  for (const row of (data || []) as NoticeCandidate[]) {
    if (row.usage_perpetual) continue;
    const date = (row.usage_end_date || '').slice(0, 10);
    const milestone = milestoneForDue(today, date);
    if (!milestone) continue;
    due.push({ id: row.id, brand_id: row.brand_id, milestone, due_date: date });
  }

  const existing = new Set<string>();
  if (due.length > 0) {
    const { data: prior, error: priorError } = await supabase
      .from('usage_notices')
      .select('submission_id, milestone')
      .in('submission_id', Array.from(new Set(due.map((row) => row.id))));
    if (priorError) throw new Error(priorError.message);
    for (const row of (prior || []) as Array<{ submission_id: string; milestone: UsageMilestone }>) {
      existing.add(noticeKey(row.submission_id, row.milestone));
    }
  }

  let recorded = 0;
  let alreadySent = 0;
  for (const row of due) {
    if (!shouldInsertNotice(existing, row.id, row.milestone)) {
      alreadySent += 1;
      continue;
    }
    const { error: insertError } = await supabase.from('usage_notices').insert({
      submission_id: row.id,
      brand_id: row.brand_id,
      milestone: row.milestone,
      due_date: row.due_date,
    });
    if (insertError?.code === '23505') {
      alreadySent += 1;
      existing.add(noticeKey(row.id, row.milestone));
      continue;
    }
    if (insertError) throw new Error(insertError.message);
    recorded += 1;
    existing.add(noticeKey(row.id, row.milestone));
  }

  return { considered: due.length, recorded, alreadySent };
}
