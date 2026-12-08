import { describe, expect, it } from 'vitest';
import {
  agreementLengthError,
  approvalReadCopy,
  approvalStatusLabel,
  cantReadMessage,
  emptyResolution,
  emptyResolutionStep,
  matchCreatorPermission,
  metaCreatedTimeIso,
  missingMetaScopes,
  normalizeCreatorHandle,
  observeApproval,
  pickInstagramAccount,
  scopeNames,
  shouldPollPartnershipApproval,
  stopDateFromAcceptance,
  type ApprovalDiagnostics,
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

function diagnostics(overrides: Partial<ApprovalDiagnostics> = {}): ApprovalDiagnostics {
  return {
    scope_source: 'debug_token',
    scopes_granted: [],
    scopes_missing: [],
    resolution: emptyResolution(),
    meta_error_code: null,
    meta_error_message: null,
    ...overrides,
  };
}

describe('partnership approval diagnostics', () => {
  it('tells an admin the token is missing a scope and drops anything that is not a scope name', () => {
    expect(scopeNames(['instagram_basic', 'EAA-token-value'])).toEqual(['instagram_basic']);
    const copy = approvalReadCopy(diagnostics({
      scopes_missing: ['instagram_basic', 'business_management'],
    }));
    expect(copy.adminDetail).toBe('token missing instagram_basic, business_management');
    expect(copy.reason).toBe("Can't read Meta approvals. The Meta token is missing instagram_basic, business_management.");
    expect(JSON.stringify(copy)).not.toContain('EAA');
  });

  it('names missing page and Instagram scopes instead of saying no Instagram is connected', () => {
    const pages = emptyResolutionStep('promote_pages');
    pages.count = 0;
    pages.page_ids = [];
    pages.instagram_business_account = 0;
    pages.connected_instagram_account = 0;
    const copy = approvalReadCopy(diagnostics({
      scopes_granted: ['business_management', 'ads_read'],
      scopes_missing: ['instagram_basic', 'pages_show_list'],
      resolution: { steps: [pages], chosen_step: null, ig_user_id: null },
    }));
    expect(copy.adminDetail).toContain('token missing');
    expect(copy.adminDetail).toContain('pages_show_list');
    expect(copy.adminDetail).toContain('instagram_basic');
    expect(copy.reason).not.toContain('No Instagram account');
    expect(copy.adminDetail).not.toContain('has no linked Instagram');
  });

  it('says the page has no linked Instagram when both page fields were empty', () => {
    const pages = emptyResolutionStep('promote_pages');
    pages.count = 1;
    pages.page_ids = ['111'];
    pages.instagram_business_account = 0;
    pages.connected_instagram_account = 0;
    const accounts = emptyResolutionStep('instagram_accounts');
    accounts.count = 0;
    accounts.account_ids = [];
    const copy = approvalReadCopy(diagnostics({
      resolution: { steps: [pages, accounts], chosen_step: null, ig_user_id: null },
    }));
    expect(copy.adminDetail).toBe('page 111 has no linked Instagram');
    expect(copy.reason).toContain("No Instagram account is linked to this brand's Facebook page");
  });

  it('keeps a Meta error code when no page was returned', () => {
    const pages = emptyResolutionStep('promote_pages');
    pages.error_code = 200;
    pages.error_message = 'Permissions error';
    const copy = approvalReadCopy(diagnostics({
      resolution: { steps: [pages], chosen_step: null, ig_user_id: null },
      meta_error_code: 200,
      meta_error_message: 'Permissions error',
    }));
    expect(copy.adminDetail).toBe('(#200) Permissions error');
    expect(copy.reason).toContain('(#200) Permissions error');
  });

  it('does not choose among several Instagram accounts', () => {
    const accounts = emptyResolutionStep('instagram_accounts');
    accounts.count = 2;
    accounts.account_ids = ['ig-1', 'ig-2'];
    const copy = approvalReadCopy(diagnostics({
      resolution: { steps: [accounts], chosen_step: null, ig_user_id: null },
    }));
    expect(copy.adminDetail).toBe('instagram_accounts returned 2 accounts');
    expect(copy.reason).toContain('None was chosen');
  });
});

describe('creator handle normalization', () => {
  it('extracts an Instagram username and normalizes @, case, and trailing space', () => {
    expect(normalizeCreatorHandle('https://www.instagram.com/amandapandapaige/?hl=en')).toBe('amandapandapaige');
    expect(normalizeCreatorHandle('https://instagram.com/AmandaPandaPaige/')).toBe('amandapandapaige');
    expect(normalizeCreatorHandle('@AmandaPandaPaige')).toBe('amandapandapaige');
    expect(normalizeCreatorHandle('  @Jane  ')).toBe('jane');
    expect(normalizeCreatorHandle('Jane ')).toBe('jane');
    expect(normalizeCreatorHandle('')).toBe('');
    expect(normalizeCreatorHandle(null)).toBe('');
    expect(normalizeCreatorHandle('https://www.instagram.com/p/ABC123/')).toBe('');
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
    expect(matchCreatorPermission('https://www.instagram.com/jane/?hl=en', [
      { creator_username: 'jane', permission_status: 'APPROVED' },
    ])?.permission_status).toBe('APPROVED');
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
      'pages_show_list',
      'pages_read_engagement',
    ]);
    expect(missingMetaScopes([
      'instagram_branded_content_ads_brand',
      'instagram_basic',
      'business_management',
      'pages_show_list',
      'pages_read_engagement',
    ])).toEqual([]);
    expect(agreementLengthError('14')).toBeNull();
    expect(agreementLengthError('0')).toBe('Agreement length must be between 1 and 3650 days');
    expect(approvalStatusLabel('PENDING', null)).toBe('Pending');
    expect(approvalStatusLabel('APPROVED', '2026-12-10')).toBe('Approved');
  });
});
