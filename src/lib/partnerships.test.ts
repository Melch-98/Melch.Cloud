import { describe, expect, it } from 'vitest';
import {
  batchKindBadges,
  expiryGroup,
  hidesPartnershipDownload,
  includedInExpiry,
  runningStatus,
  splitCreativeQueue,
  groupPartnershipsByBrand,
  isAwaitingPartnershipApproval,
  needsActionLabel,
  needsActionPartnerships,
  partnershipTrackerTab,
  rowsForPartnershipTab,
  usageEndLabel,
} from '@/lib/partnerships';

describe('partnership queue split', () => {
  const rows = [
    { id: 'a', is_whitelist: false, batch_status: 'new' },
    { id: 'b', is_whitelist: true, batch_status: 'new' },
    { id: 'c', is_whitelist: true, is_carousel: true, batch_status: 'building' },
    { id: 'd', is_whitelist: null, batch_status: 'ready' },
  ];

  it('keeps partnership batches out of the creative queue columns', () => {
    const split = splitCreativeQueue(rows);
    expect(split.queue.map((row) => row.id)).toEqual(['a', 'd']);
    expect(split.partnerships.map((row) => row.id)).toEqual(['b', 'c']);
  });

  it('shows a partnership badge beside carousel or flexible, not instead of it', () => {
    expect(batchKindBadges({ is_carousel: true, is_whitelist: true })).toEqual([
      'carousel',
      'partnership',
    ]);
    expect(batchKindBadges({ is_flexible: true, is_whitelist: true })).toEqual([
      'flexible',
      'partnership',
    ]);
    expect(batchKindBadges({ is_whitelist: false, is_carousel: true })).toEqual(['carousel']);
    expect(batchKindBadges({})).toEqual([]);
  });
});

describe('partnership end dates', () => {
  it('leaves a missing end date blank and does not call it perpetual', () => {
    expect(usageEndLabel({ usage_end_date: null, usage_perpetual: false })).toBeNull();
    expect(usageEndLabel({ usage_end_date: '', usage_perpetual: false })).toBeNull();
    expect(usageEndLabel({ usage_perpetual: true, usage_end_date: null })).toBe('Perpetual');
    expect(usageEndLabel({ usage_end_date: '2026-12-11' })).toBe('2026-12-11');
  });

  it('keeps a missing end date out of the expiry view', () => {
    expect(includedInExpiry({ usage_end_date: null, usage_perpetual: false })).toBe(false);
    expect(includedInExpiry({ usage_perpetual: true, usage_end_date: null })).toBe(false);
    expect(includedInExpiry({ usage_end_date: '2026-12-11', usage_perpetual: false })).toBe(true);
  });

  it('groups dated partnerships and leaves a missing end date out', () => {
    const today = '2026-12-04';
    expect(expiryGroup(today, { usage_end_date: null, usage_perpetual: false })).toBeNull();
    expect(expiryGroup(today, { usage_end_date: null, usage_perpetual: true })).toBeNull();
    expect(expiryGroup(today, { usage_end_date: '2026-12-04' })).toBe('today');
    expect(expiryGroup(today, { usage_end_date: '2026-12-05' })).toBe('1d');
    expect(expiryGroup(today, { usage_end_date: '2026-12-11' })).toBe('7d');
    expect(expiryGroup(today, { usage_end_date: '2026-12-20' })).toBe('later');
    expect(expiryGroup(today, { usage_end_date: '2026-12-01' })).toBe('expired');
  });

  it('reports a linked ad id from the last sync and ignores a different id', () => {
    const rows = [
      { brand_id: 'brand-1', ad_id: '111', last_active: '2026-12-03T08:00:00Z' },
      { brand_id: 'brand-1', ad_id: '222', last_active: '2026-12-04T08:00:00Z' },
    ];
    expect(runningStatus('brand-1', ['111'], rows)).toBe('Still running as of 2026-12-03');
    expect(runningStatus('brand-1', ['999'], rows)).toBe('Not in last active sync');
    expect(runningStatus('brand-2', ['111'], rows)).toBe('Not in last active sync');
    expect(runningStatus('brand-1', [], rows)).toBeNull();
  });

  it('sorts brands by the soonest overdue or upcoming stop date and keeps urgent rows in the strip', () => {
    const today = '2026-12-04';
    const rows = [
      { id: 'calm', brand_id: 'calm', brand_name: 'Calm', batch_status: 'new', usage_end_date: '2026-12-20', usage_perpetual: false },
      { id: 'late', brand_id: 'late', brand_name: 'Late', batch_status: 'building', usage_end_date: '2026-12-01', usage_perpetual: false },
      { id: 'soon', brand_id: 'soon', brand_name: 'Soon', batch_status: 'ready', usage_end_date: '2026-12-06', usage_perpetual: false },
      { id: 'notice', brand_id: 'calm', brand_name: 'Calm', batch_status: 'new', usage_end_date: '2026-12-28', usage_perpetual: false },
    ];
    const groups = groupPartnershipsByBrand(rows, today);
    expect(groups.map((group) => group.brandId)).toEqual(['late', 'soon', 'calm']);
    expect(groups[0].expiringOrOverdue).toBe(1);
    expect(groups[2].count).toBe(2);
    expect(groups[2].expiringOrOverdue).toBe(0);

    const action = needsActionPartnerships(rows, today, new Set(['notice']));
    expect(action.map((row) => row.id)).toEqual(['late', 'soon', 'notice']);
    expect(needsActionLabel(today, rows[1], false)).toBe('Overdue');
    expect(needsActionLabel(today, rows[2], false)).toBe('Stops within 7 days');
    expect(needsActionLabel(today, rows[3], true)).toBe('Notice due');
  });

  it('splits the tracker into the tabbed views', () => {
    const today = '2026-12-04';
    const rows = [
      { id: 'later', brand_name: 'A', partnership_delivery: 'files', usage_end_date: '2026-12-20', usage_perpetual: false, permission_accepted_on: '2026-12-01', permission_status: 'APPROVED', agreement_length_days: 14 },
      { id: 'soon', brand_name: 'A', partnership_delivery: 'files', usage_end_date: '2026-12-06', usage_perpetual: false, permission_accepted_on: '2026-12-01', permission_status: 'APPROVED' },
      { id: 'ended', brand_name: 'B', partnership_delivery: 'files', usage_end_date: '2026-12-01', usage_perpetual: false, permission_accepted_on: '2026-11-01', permission_status: 'APPROVED' },
      { id: 'code', brand_name: 'B', partnership_delivery: 'ad_code', usage_end_date: '2026-12-31', usage_perpetual: false },
      { id: 'pending', brand_name: 'A', partnership_delivery: 'files', usage_end_date: '2026-12-28', usage_perpetual: false, permission_accepted_on: null, permission_status: 'PENDING', agreement_length_days: null },
      { id: 'forever', brand_name: 'A', partnership_delivery: 'files', usage_end_date: null, usage_perpetual: true },
    ];
    expect(partnershipTrackerTab('ending')).toBe('ending');
    expect(partnershipTrackerTab('nope')).toBe('active');
    expect(rowsForPartnershipTab('needs-action', rows, today, new Set()).map((row) => row.id)).toEqual(['ended', 'soon']);
    expect(rowsForPartnershipTab('ending', rows, today, new Set()).map((row) => row.id)).toEqual(['soon']);
    expect(rowsForPartnershipTab('ended', rows, today, new Set()).map((row) => row.id)).toEqual(['ended']);
    expect(rowsForPartnershipTab('active', rows, today, new Set()).map((row) => row.id)).toEqual(['later', 'pending', 'forever']);
    expect(rowsForPartnershipTab('approval', rows, today, new Set()).map((row) => row.id)).toEqual(['code', 'pending']);
    expect(isAwaitingPartnershipApproval(rows[3])).toBe(true);
    expect(isAwaitingPartnershipApproval(rows[0])).toBe(false);
  });

  it('hides download for a code-only batch and for a batch with no files', () => {
    expect(hidesPartnershipDownload({ partnership_delivery: 'ad_code', file_count: 0 })).toBe(true);
    expect(hidesPartnershipDownload({ file_count: 0 })).toBe(true);
    expect(hidesPartnershipDownload({ partnership_delivery: 'files', file_count: 2 })).toBe(false);
  });
});
