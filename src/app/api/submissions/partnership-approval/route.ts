import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth';
import {
  agreementLengthError,
  stopDateFromAcceptance,
} from '@/lib/partnership-approval';
import { createServiceClient } from '@/lib/supabase-server';
import { runUsageTaskSync } from '@/lib/usage-task-sync';
import { shiftIsoDate, utcToday } from '@/lib/usage-end-date';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Save an agreement length, and let an admin correct the accepted day.
 * A file partnership with both a length and an accepted day gets its
 * stop date from that day. An ad code keeps the dates that were entered.
 */
export async function POST(request: NextRequest) {
  const { auth, error: authError, status } = await authenticateRequest(request);
  if (!auth) {
    return NextResponse.json({ error: authError }, { status: status || 401 });
  }

  const supabase = createServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Server config error' }, { status: 500 });
  }

  let body: {
    submission_id?: string;
    agreement_length_days?: number | string | null;
    permission_accepted_on?: string | null;
  } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const submissionId = body.submission_id;
  if (!submissionId) {
    return NextResponse.json({ error: 'submission_id is required' }, { status: 400 });
  }
  if ('permission_accepted_on' in body && auth.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { data, error } = await supabase
    .from('submissions')
    .select(`
      id, brand_id, user_id, partnership_delivery, usage_perpetual, usage_end_date,
      agreement_length_days, permission_accepted_on, permission_status, permission_accepted_source
    `)
    .eq('id', submissionId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not load the partnership' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const allowed =
    auth.role === 'admin' ||
    auth.user_id === data.user_id ||
    (auth.brand_id && auth.brand_id === data.brand_id);
  if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  let length = data.agreement_length_days as number | null;
  if ('agreement_length_days' in body) {
    if (body.agreement_length_days === null || body.agreement_length_days === '') {
      length = null;
    } else {
      const lengthText = String(body.agreement_length_days).trim();
      const lengthError = agreementLengthError(lengthText);
      if (lengthError) return NextResponse.json({ error: lengthError }, { status: 400 });
      length = Number(lengthText);
    }
  }

  let accepted = ((data.permission_accepted_on as string | null) || '').slice(0, 10) || null;
  let statusValue = (data.permission_status as string | null) || null;
  let source: 'manual' | undefined;
  if ('permission_accepted_on' in body) {
    const next = body.permission_accepted_on ? String(body.permission_accepted_on).slice(0, 10) : '';
    if (!next) {
      accepted = null;
      statusValue = null;
    } else {
      if (!DATE.test(next)) {
        return NextResponse.json({ error: 'Accepted date must be a date' }, { status: 400 });
      }
      if (next > shiftIsoDate(utcToday(), 1)) {
        return NextResponse.json({ error: 'Accepted date cannot be in the future' }, { status: 400 });
      }
      accepted = next;
      statusValue = 'APPROVED';
      source = 'manual';
    }
  }

  const previousEnd = ((data.usage_end_date as string | null) || '').slice(0, 10) || null;
  const nextEnd = stopDateFromAcceptance({
    partnershipDelivery: data.partnership_delivery,
    usagePerpetual: data.usage_perpetual,
    acceptedOn: accepted,
    agreementLengthDays: length,
    usageEndDate: previousEnd,
  });

  const update: Record<string, unknown> = {
    agreement_length_days: length,
    permission_accepted_on: accepted,
    permission_status: statusValue,
    usage_end_date: nextEnd,
  };
  const nextSource = source
    ? 'manual'
    : ('permission_accepted_on' in body && !accepted ? null : (data.permission_accepted_source as string | null) || null);
  if ('permission_accepted_on' in body || source) update.permission_accepted_source = nextSource;

  const { error: updateError } = await supabase.from('submissions').update(update).eq('id', submissionId);
  if (updateError) return NextResponse.json({ error: 'Could not save the partnership' }, { status: 500 });

  if (nextEnd && nextEnd !== previousEnd) {
    await supabase.from('usage_notices').delete().eq('submission_id', submissionId).neq('due_date', nextEnd);
  }

  let action = 'saved';
  let taskOk = true;
  if (nextEnd && nextEnd !== previousEnd) {
    const synced = await runUsageTaskSync(supabase, submissionId);
    action = synced.action;
    taskOk = synced.ok;
  }

  return NextResponse.json({
    ok: true,
    saved: true,
    action,
    taskOk,
    agreement_length_days: length,
    permission_accepted_on: accepted,
    permission_status: statusValue,
    permission_accepted_source: nextSource,
    usage_end_date: nextEnd,
  });
}
