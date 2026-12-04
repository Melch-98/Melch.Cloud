import { describe, expect, it } from 'vitest';
import {
  agreementLengthError,
  approvalStatusLabel,
  cantReadMessage,
  matchCreatorPermission,
  metaCreatedTimeIso,
  missingMetaScopes,
  observeApproval,
  pickInstagramAccount,
  shouldPollPartnershipApproval,
  stopDateFromAcceptance,
  type ApprovalRow,
} from '@/lib/partnership-approval';

const createdUnix = Date.parse('2026-12-01T00:00:00Z') / 1000;

function row(overrides: Partial<ApprovalRow> = {}): ApprovalRow {
  return {
    partnership_delivery: 'files',
    creator_social_handle: '@Jane',
    usage_end_date: null,
    usage_perpetual: false,
    agreement_length_days: 14,
    permission_accepted_on: null,
    permission_status: null,
    meta_permission_created_time: null,
    ...overrides,
  };
}

describe('partnership agreement stop dates', () => {
  it('adds the agreement length to an on-time accept day', () => {
    expect(stopDateFromAcceptance({
      partnershipDelivery: 'files',
      acceptedOn: '2026-12-01',
      agreementLengthDays: 14,
      usageEndDate: null,
    })).toBe('2026-12-15');
  });

  it('moves the stop date when they accept late', () => {
    const onTime = stopDateFromAcceptance({
      partnershipDelivery: 'files',
      acceptedOn: '2026-12-01',
      agreementLengthDays: 14,
    });
    const late = stopDateFromAcceptance({
      partnershipDelivery: 'files',
      acceptedOn: '2026-12-10',
      agreementLengthDays: 14,
      usageEndDate: onTime,
    });
    expect(onTime).toBe('2026-12-15');
    expect(late).toBe('2026-12-24');
    expect(String(late) > String(onTime)).toBe(true);
  });

  it('leaves a still-pending row on its entered end date', () => {
    const pending = observeApproval({
      row: row({ agreement_length_days: 14, usage_end_date: '2026-12-20' }),
      permission: null,
      today: '2026-12-04',
    });
    expect(pending.permission_accepted_on).toBeNull();
    expect(pending.permission_status).toBe('PENDING');
    expect(pending.usage_end_date).toBe('2026-12-20');

    const noDateYet = observeApproval({
      row: row({ agreement_length_days: 14, usage_end_date: null }),
      permission: null,
      today: '2026-12-04',
    });
    expect(noDateYet.permission_accepted_on).toBeNull();
    expect(noDateYet.usage_end_date).toBeNull();
    expect(noDateYet.permission_status).toBe('PENDING');
    expect(matchCreatorPermission('@jane', [
      { creator_username: 'someone-else', permission_status: 'APPROVED' },
    ])).toBeNull();
  });

  it('does not poll an ad code and does not move the dates that were entered', () => {
    expect(shouldPollPartnershipApproval(row({
      partnership_delivery: 'ad_code',
      agreement_length_days: 14,
      usage_end_date: '2026-12-31',
    }))).toBe(false);
    expect(stopDateFromAcceptance({
      partnershipDelivery: 'ad_code',
      acceptedOn: '2026-12-10',
      agreementLengthDays: 14,
      usageEndDate: '2026-12-31',
    })).toBe('2026-12-31');
  });

  it('uses the day APPROVED is first seen, not Meta created time, and does not move it later', () => {
    const first = observeApproval({
      row: row(),
      permission: {
        creator_username: 'jane',
        permission_status: 'APPROVED',
        permission_created_time: createdUnix,
      },
      today: '2026-12-10',
    });
    expect(first.permission_accepted_on).toBe('2026-12-10');
    expect(first.permission_accepted_source).toBe('meta');
    expect(first.meta_permission_created_time).toBe('2026-12-01T00:00:00.000Z');
    expect(first.usage_end_date).toBe('2026-12-24');
    expect(metaCreatedTimeIso(createdUnix)).not.toBe(first.permission_accepted_on);

    const again = observeApproval({
      row: row({
        permission_accepted_on: '2026-12-10',
        permission_status: 'APPROVED',
        permission_accepted_source: 'manual',
        usage_end_date: '2026-12-24',
        meta_permission_created_time: '2026-12-01T00:00:00.000Z',
      }),
      permission: {
        creator_username: '@Jane',
        permission_status: 'APPROVED',
        permission_created_time: createdUnix,
      },
      today: '2026-12-18',
    });
    expect(again.permission_accepted_on).toBe('2026-12-10');
    expect(again.permission_accepted_source).toBeUndefined();
    expect(again.usage_end_date).toBe('2026-12-24');
    expect(again.changed).toBe(false);
  });

  it('keeps a fixed end date when there is no agreement length', () => {
    const seen = observeApproval({
      row: row({ agreement_length_days: null, usage_end_date: '2026-12-20' }),
      permission: {
        creator_username: 'jane',
        permission_status: 'APPROVED',
        permission_created_time: createdUnix,
      },
      today: '2026-12-04',
    });
    expect(seen.permission_accepted_on).toBe('2026-12-04');
    expect(seen.usage_end_date).toBe('2026-12-20');
  });

  it('skips the old whitelist rows that have no end date and no length', () => {
    expect(shouldPollPartnershipApproval({
      is_whitelist: true,
      partnership_delivery: null,
      usage_end_date: null,
      agreement_length_days: null,
    })).toBe(false);
    expect(shouldPollPartnershipApproval(row({
      usage_end_date: null,
      agreement_length_days: 14,
    }))).toBe(true);
    expect(shouldPollPartnershipApproval(row({
      usage_perpetual: true,
      usage_end_date: null,
      agreement_length_days: 14,
    }))).toBe(false);
  });
});

describe('partnership approval matching', () => {
  it('matches a handle with or without @ and prefers APPROVED', () => {
    const matched = matchCreatorPermission('@Jane', [
      { creator_username: 'jane', permission_status: 'PENDING' },
      { creator_username: 'JANE', permission_status: 'APPROVED', permission_created_time: createdUnix },
    ]);
    expect(matched?.permission_status).toBe('APPROVED');
    expect(matchCreatorPermission('', [{ creator_username: 'jane', permission_status: 'APPROVED' }])).toBeNull();
  });

  it('does not pick an Instagram account when Meta returns zero or several', () => {
    expect(pickInstagramAccount([], 'No Instagram account is connected to this brand\'s Facebook page.')).toEqual({
      error: cantReadMessage('No Instagram account is connected to this brand\'s Facebook page.'),
    });
    expect(pickInstagramAccount([{ id: 'ig-1' }, { id: 'ig-2' }], 'none')).toEqual({
      error: cantReadMessage('More than one Instagram account is connected to this brand. None was chosen.'),
    });
    expect(pickInstagramAccount([{ id: 'ig-1' }, { id: 'ig-1' }], 'none')).toEqual({ id: 'ig-1' });
  });

  it('names the scopes a token is missing', () => {
    expect(missingMetaScopes(['instagram_basic', 'ads_read'])).toEqual([
      'instagram_branded_content_ads_brand',
      'business_management',
    ]);
    expect(missingMetaScopes([
      'instagram_branded_content_ads_brand',
      'instagram_basic',
      'business_management',
    ])).toEqual([]);
    expect(agreementLengthError('14')).toBeNull();
    expect(agreementLengthError('0')).toBe('Agreement length must be between 1 and 3650 days');
    expect(approvalStatusLabel('PENDING', null)).toBe('Pending');
    expect(approvalStatusLabel('APPROVED', '2026-12-10')).toBe('Approved');
  });
});
