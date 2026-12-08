import { describe, expect, it } from 'vitest';
import {
  adNameMatchesFileStem,
  appendMetaAdIds,
  batchKindBadges,
  collectPagedRows,
  commitMetaAdIds,
  expiryGroup,
  fileStem,
  hidesPartnershipDownload,
  includedInExpiry,
  PARTNERSHIP_NAV_CHILDREN,
  PARTNERSHIP_NAV_ROLES,
  linkedPartnershipAdNames,
  partnershipCreatorLabel,
  runningStatus,
  splitCreativeQueue,
  groupPartnershipsByBrand,
  isAwaitingPartnershipApproval,
  needsActionLabel,
  needsActionPartnerships,
  partnershipBrandIsListed,
  partnershipTrackerTab,
  removeMetaAdId,
  rowsForPartnershipTab,
  trackerCardContent,
  toPgTextArray,
  suggestPartnershipAds,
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
      { id: 'later', brand_name: 'A', partnership_delivery: 'files', usage_end_date: '2026-12-20', usage_perpetual: false, permission_accepted_on: '2026-12-01', permission_status: 'APPROVED', agreement_length_days: 14, meta_ad_ids: ['111'] },
      { id: 'soon', brand_name: 'A', partnership_delivery: 'files', usage_end_date: '2026-12-06', usage_perpetual: false, permission_accepted_on: '2026-12-01', permission_status: 'APPROVED' },
      { id: 'ended', brand_name: 'B', partnership_delivery: 'files', usage_end_date: '2026-12-01', usage_perpetual: false, permission_accepted_on: '2026-11-01', permission_status: 'APPROVED' },
      { id: 'code', brand_name: 'B', partnership_delivery: 'ad_code', usage_end_date: '2026-12-31', usage_perpetual: false, permission_accepted_on: null, permission_status: null, meta_ad_ids: [] as string[] },
      { id: 'pending', brand_name: 'A', partnership_delivery: 'files', usage_end_date: '2026-12-28', usage_perpetual: false, permission_accepted_on: null, permission_status: 'PENDING', agreement_length_days: null, meta_ad_ids: [] as string[] },
      { id: 'forever', brand_name: 'A', partnership_delivery: 'files', usage_end_date: null, usage_perpetual: true, permission_accepted_on: '2026-12-01', permission_status: 'APPROVED' },
      { id: 'code-ended', brand_name: 'A', partnership_delivery: 'ad_code', usage_end_date: '2026-12-01', usage_perpetual: false, permission_accepted_on: null, permission_status: null, meta_ad_ids: [] as string[] },
      { id: 'code-soon', brand_name: 'B', partnership_delivery: 'ad_code', usage_end_date: '2026-12-06', usage_perpetual: false, permission_accepted_on: '2026-12-01', permission_status: 'APPROVED', meta_ad_ids: [] as string[] },
      { id: 'linked-pending', brand_name: 'A', partnership_delivery: 'files', usage_end_date: '2026-12-20', usage_perpetual: false, permission_accepted_on: null, permission_status: 'PENDING', meta_ad_ids: ['999'] },
    ];
    expect(partnershipTrackerTab('ending')).toBe('ending');
    expect(partnershipTrackerTab('nope')).toBe('active');
    expect(rowsForPartnershipTab('needs-action', rows, today, new Set()).map((row) => row.id)).toEqual(['code-ended', 'ended', 'soon', 'code-soon']);
    expect(rowsForPartnershipTab('ending', rows, today, new Set()).map((row) => row.id)).toEqual(['soon', 'code-soon']);
    expect(rowsForPartnershipTab('ended', rows, today, new Set()).map((row) => row.id)).toEqual(['ended', 'code-ended']);
    expect(rowsForPartnershipTab('active', rows, today, new Set()).map((row) => row.id)).toEqual(['later', 'code', 'pending', 'forever', 'linked-pending']);
    expect(rowsForPartnershipTab('approval', rows, today, new Set()).map((row) => row.id)).toEqual(['code', 'pending']);
    expect(isAwaitingPartnershipApproval(rows[3], today)).toBe(true);
    expect(isAwaitingPartnershipApproval(rows[0], today)).toBe(false);
    expect(isAwaitingPartnershipApproval(rows[6], today)).toBe(false);
    expect(isAwaitingPartnershipApproval(rows[8], today)).toBe(false);
  });

  it('shows one @handle and falls back to the creator name', () => {
    expect(partnershipCreatorLabel('@AmandaPandaPaige ', 'https://www.instagram.com/amandapandapaige/?hl=en')).toBe('@amandapandapaige');
    expect(partnershipCreatorLabel('', 'https://www.instagram.com/amandapandapaige/?hl=en')).toBe('@amandapandapaige');
    expect(partnershipCreatorLabel('  ', 'Jane Doe')).toBe('Jane Doe');
    expect(partnershipCreatorLabel(null, '  ')).toBe('No creator name');
  });

  it('suggests a live ad from the file stem and ignores a handle-only name', () => {
    expect(fileStem('amandapandapaige_whitelist_serum.mov')).toBe('amandapandapaige_whitelist_serum');
    expect(fileStem('clip.MP4')).toBe('clip');
    expect(adNameMatchesFileStem('Clip_12-08-2026', 'clip')).toBe(true);
    expect(adNameMatchesFileStem('clip_12-8-2026 - (1)', 'Clip')).toBe(true);
    expect(adNameMatchesFileStem('clip_12-08-2026 - (1)', 'clip')).toBe(true);
    expect(adNameMatchesFileStem('clipboard_12-08-2026', 'clip')).toBe(false);
    expect(adNameMatchesFileStem('amandapandapaige_other_12-01-2026', 'amandapandapaige_whitelist_serum')).toBe(false);
    expect(adNameMatchesFileStem('amandapandapaige', 'amandapandapaige_whitelist_serum')).toBe(false);

    const ads = [
      { brand_id: 'brand-1', ad_id: 'match', ad_name: 'amandapandapaige_whitelist_serum_12-08-2026 - (1)', last_active: '2026-12-08' },
      { brand_id: 'brand-1', ad_id: 'match', ad_name: null, last_active: null },
      { brand_id: 'brand-1', ad_id: 'other', ad_name: 'amandapandapaige_other_angle_12-02-2026', last_active: '2026-12-08' },
      { brand_id: 'brand-2', ad_id: 'elsewhere', ad_name: 'amandapandapaige_whitelist_serum_12-08-2026', last_active: '2026-12-08' },
    ];
    expect(suggestPartnershipAds('brand-1', ['amandapandapaige_whitelist_serum.mov'], ads).map((ad) => ad.ad_id)).toEqual(['match']);
    expect(suggestPartnershipAds('brand-1', [], ads)).toEqual([]);
    expect(linkedPartnershipAdNames('brand-1', ['match', 'missing'], ads)).toEqual([
      'amandapandapaige_whitelist_serum_12-08-2026 - (1)',
      'missing',
    ]);
  });

  it('lists the two partnership nav children for the same roles', () => {
    expect(PARTNERSHIP_NAV_ROLES).toEqual(['admin', 'founder', 'strategist']);
    expect(PARTNERSHIP_NAV_CHILDREN.map((item) => item.label)).toEqual([
      'Partner Ad Uploader',
      'Creator Usage Rights Tracker',
    ]);
    expect(PARTNERSHIP_NAV_CHILDREN.map((item) => item.href)).toEqual([
      '/partnerships/new',
      '/partnerships',
    ]);
  });

  it('prints handle, ad name, dates, days left, and permission on a tracker card', () => {
    const linked = trackerCardContent({
      creatorHandle: '@AlyssaLynch ',
      creatorName: 'https://www.instagram.com/alyssalynch/?hl=en',
      fileNames: ['pin-point.mov'],
      brandId: 'mintier',
      metaAdIds: ['ad-1'],
      liveAds: [{ brand_id: 'mintier', ad_id: 'ad-1', ad_name: 'pin-point_12-01-2026', last_active: '2026-12-08' }],
      usageStartDate: '2026-11-05',
      usageEndDate: '2026-12-20',
      usagePerpetual: false,
      permissionStatus: 'APPROVED',
      permissionAcceptedOn: '2026-11-05',
      today: '2026-12-08',
    });
    expect(linked).toEqual({
      handle: '@alyssalynch',
      adName: 'pin-point_12-01-2026',
      usage: '2026-11-05 – 2026-12-20',
      daysLeft: '12 days left',
      permission: 'Approved',
    });
    const unlinked = trackerCardContent({
      creatorHandle: '@alyssalynch',
      creatorName: 'Alyssa',
      fileNames: ['pin-point.mov'],
      brandId: 'mintier',
      metaAdIds: [],
      liveAds: [],
      usageStartDate: null,
      usageEndDate: null,
      usagePerpetual: true,
      permissionStatus: 'PENDING',
      permissionAcceptedOn: null,
      today: '2026-12-08',
    });
    expect(unlinked.adName).toBe('pin-point');
    expect(unlinked.usage).toBe('Perpetual');
    expect(unlinked.daysLeft).toBe('Perpetual');
    expect(unlinked.permission).toBe('Pending');
  });

  it('keeps five suggestions after one of six is linked, and link all stores six ids', () => {
    const ads = [0, 1, 2, 3, 4, 5].map((index) => ({
      brand_id: 'mintier',
      ad_id: `ad-${index}`,
      ad_name: index % 2 === 0
        ? `pin-point_12-0${index + 1}-2026`
        : `pin-point_12-0${index + 1}-2026 - (1)`,
      last_active: '2026-12-08',
    }));
    const files = ['pin-point.mov'];
    const all = suggestPartnershipAds('mintier', files, ads);
    expect(all).toHaveLength(6);
    const afterOne = suggestPartnershipAds('mintier', files, ads, ['ad-0']);
    expect(afterOne).toHaveLength(5);
    expect(afterOne.map((ad) => ad.ad_id)).not.toContain('ad-0');
    const linked = appendMetaAdIds(['ad-0'], afterOne.map((ad) => ad.ad_id));
    expect(linked).toHaveLength(6);
    expect(new Set(linked).size).toBe(6);
    const again = appendMetaAdIds(linked, all.map((ad) => ad.ad_id));
    expect(again).toEqual(linked);
    expect(removeMetaAdId(linked, 'ad-0')).toHaveLength(5);
    expect(removeMetaAdId(linked, 'ad-0')).not.toContain('ad-0');
  });

  it('builds a braced text array literal with quotes, commas, and backslashes escaped', () => {
    expect(toPgTextArray([])).toBe('{}');
    expect(toPgTextArray(['120250715583460762'])).toBe('{"120250715583460762"}');
    expect(toPgTextArray(['a,b', 'c"d', 'e\\f'])).toBe('{"a,b","c\\"d","e\\\\f"}');
    const params = new URLSearchParams();
    params.append('meta_ad_ids', `eq.${toPgTextArray(['120250715583460762'])}`);
    expect(params.get('meta_ad_ids')).toBe('eq.{"120250715583460762"}');
  });

  it('leaves archived brands out of the launched link list, the same way the tracker does', () => {
    const rows = [
      { id: 'live', brands: { name: 'Mintier', archived_at: null } },
      { id: 'old', brands: { name: 'Seven Weeks Coffee Co', archived_at: '2026-01-01' } },
      { id: 'missing', brands: null },
    ];
    expect(rows.filter((row) => partnershipBrandIsListed(row.brands)).map((row) => row.id)).toEqual(['live', 'missing']);
    expect(partnershipBrandIsListed({ archived_at: null })).toBe(true);
    expect(partnershipBrandIsListed({ archived_at: '2026-06-01T00:00:00Z' })).toBe(false);
  });

  it('retries a link when the stored ids changed, so the other click is kept', async () => {
    let stored: string[] | null = [];
    let reads = 0;
    const result = await commitMetaAdIds({
      read: async () => {
        reads += 1;
        return { ids: stored, error: null };
      },
      writeIfUnchanged: async (seen, next) => {
        const same = seen === null ? stored === null : stored !== null && seen.join(',') === stored.join(',');
        if (!same) return { wrote: false, error: null };
        if (reads === 1) {
          stored = ['ad-a'];
          return { wrote: false, error: null };
        }
        stored = next;
        return { wrote: true, error: null };
      },
      change: (current) => appendMetaAdIds(current, ['ad-b']),
    });
    expect(result.error).toBeNull();
    expect(result.ids).toEqual(['ad-a', 'ad-b']);
    expect(stored).toEqual(['ad-a', 'ad-b']);
  });

  it('pages past 1000 live rows and suggests a match from row 1200', async () => {
    const total = 1395;
    const ads = Array.from({ length: total }, (_, index) => ({
      brand_id: 'mintier',
      ad_id: `ad-${index}`,
      ad_name: index === 1200 ? 'creator_whitelist_serum_12-08-2026' : `other_angle_${index}_12-01-2026`,
      last_active: '2026-12-08',
    }));
    const calls: Array<[number, number]> = [];
    const loaded = await collectPagedRows(async (from, to) => {
      calls.push([from, to]);
      return { data: ads.slice(from, to + 1), error: null };
    });
    expect(loaded.error).toBeNull();
    expect(loaded.rows).toHaveLength(1395);
    expect(calls).toEqual([[0, 999], [1000, 1999]]);
    expect(suggestPartnershipAds('mintier', ['creator_whitelist_serum.mov'], loaded.rows.slice(0, 1000))).toEqual([]);
    expect(suggestPartnershipAds('mintier', ['creator_whitelist_serum.mov'], loaded.rows).map((ad) => ad.ad_id)).toEqual(['ad-1200']);
  });

  it('hides download for a code-only batch and for a batch with no files', () => {
    expect(hidesPartnershipDownload({ partnership_delivery: 'ad_code', file_count: 0 })).toBe(true);
    expect(hidesPartnershipDownload({ file_count: 0 })).toBe(true);
    expect(hidesPartnershipDownload({ partnership_delivery: 'files', file_count: 2 })).toBe(false);
  });
});
