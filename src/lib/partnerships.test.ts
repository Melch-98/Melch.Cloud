import { describe, expect, it } from 'vitest';
import {
  adNameMatchesFileStem,
  appendMetaAdIds,
  batchKindBadges,
  chicagoToday,
  collectPagedRows,
  commitMetaAdIds,
  fileStem,
  PARTNERSHIP_NAV_CHILDREN,
  PARTNERSHIP_NAV_ROLES,
  partnershipAdTiles,
  partnershipCreatorLabel,
  partnershipDetailModel,
  partnershipFileKind,
  partnershipFileTiles,
  splitCreativeQueue,
  PARTNER_AD_BRAND_EMBED,
  partnerAdBrandIsListed,
  partnershipBrandIsListed,
  removeMetaAdId,
  toPgTextArray,
  canEditPartnershipUsageEnd,
  rightsEndSave,
  usageEndSaveDecision,
  sortUsageRights,
  splitUsageRights,
  suggestPartnershipAds,
  usageRightsDaysLeft,
  usageRightsEndText,
  usageRightsStatus,
} from '@/lib/partnerships';

describe('partnership queue split', () => {
  const rows = [
    { id: 'a', is_whitelist: false, partnership_delivery: null, batch_status: 'new' },
    {
      id: 'eb36edaa-609a-4b7a-beb5-82dc754a5728',
      is_whitelist: true,
      partnership_delivery: 'files',
      batch_status: 'new',
    },
    { id: 'code', is_whitelist: true, partnership_delivery: 'ad_code', batch_status: 'building' },
    { id: 'legacy', is_whitelist: true, partnership_delivery: null, batch_status: 'ready' },
    { id: 'plain', is_whitelist: null, partnership_delivery: null, batch_status: 'ready' },
  ];

  it('keeps partnership batches in the creative queue columns', () => {
    const split = splitCreativeQueue(rows);
    expect(split.queue.map((row) => row.id)).toEqual([
      'a',
      'eb36edaa-609a-4b7a-beb5-82dc754a5728',
      'code',
      'legacy',
      'plain',
    ]);
    expect(split.partnerships.map((row) => row.id)).toEqual([
      'eb36edaa-609a-4b7a-beb5-82dc754a5728',
      'code',
      'legacy',
    ]);

    const column = (status: string) =>
      split.queue.filter((row) => row.batch_status === status).map((row) => row.id);
    expect(column('new')).toEqual(['a', 'eb36edaa-609a-4b7a-beb5-82dc754a5728']);
    expect(column('building')).toEqual(['code']);
    expect(column('ready')).toEqual(['legacy', 'plain']);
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

describe('partnership links', () => {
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

  it('leaves a partner ad out when the brand embed is missing or archived', () => {
    expect(PARTNER_AD_BRAND_EMBED).toBe('brands:brand_id!inner(name, slug, archived_at)');
    expect(partnerAdBrandIsListed(null)).toBe(false);
    expect(partnerAdBrandIsListed(undefined)).toBe(false);
    expect(partnerAdBrandIsListed({ archived_at: '2026-06-01T00:00:00Z' })).toBe(false);
    expect(partnerAdBrandIsListed({ archived_at: null })).toBe(true);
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

});

describe('usage rights table', () => {
  const today = '2026-12-08';

  it('classifies perpetual, a missing end, expired, exactly 30 days, and later', () => {
    expect(usageRightsStatus(today, { usage_perpetual: true, usage_end_date: null })).toBe('Perpetual');
    expect(usageRightsDaysLeft(today, { usage_perpetual: true, usage_end_date: null })).toBeNull();
    expect(usageRightsEndText({ usage_perpetual: true, usage_end_date: null })).toBe('Perpetual');

    expect(usageRightsStatus(today, { usage_perpetual: false, usage_end_date: null })).toBe('No end date');
    expect(usageRightsDaysLeft(today, { usage_perpetual: false, usage_end_date: null })).toBeNull();
    expect(usageRightsEndText({ usage_perpetual: false, usage_end_date: null })).toBe('—');

    expect(usageRightsStatus(today, { usage_end_date: '2026-12-07' })).toBe('Expired');
    expect(usageRightsDaysLeft(today, { usage_end_date: '2026-12-07' })).toBe(-1);

    expect(usageRightsStatus(today, { usage_end_date: '2027-01-07' })).toBe('Expiring soon');
    expect(usageRightsDaysLeft(today, { usage_end_date: '2027-01-07' })).toBe(30);

    expect(usageRightsStatus(today, { usage_end_date: '2027-01-08' })).toBe('Active');
    expect(usageRightsDaysLeft(today, { usage_end_date: '2027-01-08' })).toBe(31);
    expect(usageRightsDaysLeft(today, { usage_end_date: today })).toBe(0);
    expect(usageRightsStatus(today, { usage_end_date: today })).toBe('Expiring soon');
  });

  it('sorts expiring soon, then active, then perpetual and no end date, then expired', () => {
    const rows = [
      { id: 'over', creatorHandle: '@z', brandName: 'A', usage_end_date: '2026-12-01', usage_perpetual: false },
      { id: 'open', creatorHandle: '@m', brandName: 'A', usage_end_date: null, usage_perpetual: false },
      { id: 'forever', creatorHandle: '@a', brandName: 'A', usage_end_date: null, usage_perpetual: true },
      { id: 'later', creatorHandle: '@b', brandName: 'A', usage_end_date: '2027-02-01', usage_perpetual: false },
      { id: 'thirty', creatorHandle: '@c', brandName: 'A', usage_end_date: '2027-01-07', usage_perpetual: false },
      { id: 'soon', creatorHandle: '@d', brandName: 'A', usage_end_date: '2026-12-10', usage_perpetual: false },
    ];
    expect(sortUsageRights(rows, today).map((row) => row.id)).toEqual([
      'soon',
      'thirty',
      'later',
      'forever',
      'open',
      'over',
    ]);
    expect(usageRightsDaysLeft(today, rows[4])).toBe(30);
    expect(usageRightsDaysLeft(today, rows[3])).toBe(55);
  });

  it('uses the America/Chicago calendar day', () => {
    expect(chicagoToday(new Date('2026-12-08T05:30:00Z'))).toBe('2026-12-07');
    expect(chicagoToday(new Date('2026-12-08T06:30:00Z'))).toBe('2026-12-08');
  });

  it('lets an admin, the uploader, or the same brand edit the end date', () => {
    const row = { userId: 'uploader', brandId: 'mintier' };
    expect(canEditPartnershipUsageEnd({ role: 'admin', userId: 'other', brandId: null }, row)).toBe(true);
    expect(canEditPartnershipUsageEnd({ role: 'founder', userId: 'uploader', brandId: null }, row)).toBe(true);
    expect(canEditPartnershipUsageEnd({ role: 'strategist', userId: 'other', brandId: 'mintier' }, row)).toBe(true);
    expect(canEditPartnershipUsageEnd({ role: 'founder', userId: 'other', brandId: 'sample' }, row)).toBe(false);
    expect(canEditPartnershipUsageEnd({ role: 'strategist', userId: 'other', brandId: null }, row)).toBe(false);
  });

  it('allows a past end date, rejects an end before the start, and turns perpetual off', () => {
    expect(rightsEndSave({
      value: '2026-11-01',
      usageStartDate: '2026-10-01',
      usagePerpetual: false,
    })).toEqual({ ok: true, usage_end_date: '2026-11-01', clearPerpetual: false });

    expect(rightsEndSave({
      value: '2026-12-20',
      usageStartDate: '2026-10-01',
      usagePerpetual: true,
    })).toEqual({ ok: true, usage_end_date: '2026-12-20', clearPerpetual: true });

    expect(rightsEndSave({
      value: '2026-09-01',
      usageStartDate: '2026-10-01',
      usagePerpetual: true,
    })).toEqual({ ok: false, error: 'Rights end is before the start date' });

    expect(rightsEndSave({
      value: '',
      usageStartDate: '2026-10-01',
      usagePerpetual: true,
    })).toEqual({ ok: true, usage_end_date: null, clearPerpetual: false });

    expect(rightsEndSave({ value: 'tomorrow', usageStartDate: null, usagePerpetual: false }).ok).toBe(false);
  });

  it('reverts a usage-end cell unless the response says the date saved', () => {
    expect(usageEndSaveDecision({ ok: false, saved: false })).toBe('revert');
    expect(usageEndSaveDecision({ ok: true, saved: false })).toBe('revert');
    expect(usageEndSaveDecision({ ok: true })).toBe('revert');
    expect(usageEndSaveDecision({ ok: false, saved: true })).toBe('revert');
    expect(usageEndSaveDecision({ ok: true, saved: true })).toBe('keep');
    expect(usageEndSaveDecision({ ok: true, saved: true, notion: 'failed' })).toBe('notion-failed');
  });

  it('puts only past end dates in Expired and moves a row when the date changes', () => {
    const today = '2026-12-08';
    const rows = [
      { id: 'over-old', creatorHandle: '@a', usage_end_date: '2026-11-01', usage_perpetual: false },
      { id: 'over-new', creatorHandle: '@b', usage_end_date: '2026-12-07', usage_perpetual: false },
      { id: 'today', creatorHandle: '@c', usage_end_date: '2026-12-08', usage_perpetual: false },
      { id: 'soon', creatorHandle: '@d', usage_end_date: '2026-12-20', usage_perpetual: false },
      { id: 'later', creatorHandle: '@g', usage_end_date: '2027-02-01', usage_perpetual: false },
      { id: 'forever', creatorHandle: '@e', usage_end_date: '2026-01-01', usage_perpetual: true },
      { id: 'open', creatorHandle: '@f', usage_end_date: null, usage_perpetual: false },
    ];
    const split = splitUsageRights(rows, today);
    expect(split.current.map((row) => row.id)).toEqual(['today', 'soon', 'later', 'forever', 'open']);
    expect(split.expired.map((row) => row.id)).toEqual(['over-old', 'over-new']);

    const extended = rows.map((row) => (
      row.id === 'over-old' ? { ...row, usage_end_date: '2027-01-08' } : row
    ));
    const afterExtend = splitUsageRights(extended, today);
    expect(afterExtend.expired.map((row) => row.id)).toEqual(['over-new']);
    expect(afterExtend.current.map((row) => row.id)).toEqual(['today', 'soon', 'over-old', 'later', 'forever', 'open']);

    const nextDay = splitUsageRights(rows, '2026-12-09');
    expect(nextDay.current.map((row) => row.id)).toEqual(['soon', 'later', 'forever', 'open']);
    expect(nextDay.expired.map((row) => row.id)).toEqual(['over-old', 'over-new', 'today']);
  });
});

describe('partnership detail tiles', () => {
  const base = 'https://example.supabase.co';

  it('maps each linked ad id to a stored thumbnail or a placeholder', () => {
    const tiles = partnershipAdTiles(['ad-1', 'ad-2', 'ad-missing'], [
      { ad_id: 'ad-1', ad_name: null, thumbnail_url: 'https://cdn.example/a.jpg' },
      { ad_id: 'ad-1', ad_name: 'Serum reel', thumbnail_url: null },
      { ad_id: 'ad-2', ad_name: 'Static serum', thumbnail_url: '  ' },
    ]);
    expect(tiles).toEqual([
      { adId: 'ad-1', name: 'Serum reel', thumbnailUrl: 'https://cdn.example/a.jpg' },
      { adId: 'ad-2', name: 'Static serum', thumbnailUrl: null },
      { adId: 'ad-missing', name: 'ad-missing', thumbnailUrl: null },
    ]);
  });

  it('maps uploaded files to public creatives URLs and marks video', () => {
    expect(partnershipFileKind({ media_format: 'VIDEO', file_name: 'clip.jpg' })).toBe('video');
    expect(partnershipFileKind({ file_type: 'video/mp4', file_name: 'clip' })).toBe('video');
    expect(partnershipFileKind({ file_name: 'still.png' })).toBe('image');
    expect(partnershipFileTiles([
      { id: 'f1', file_name: 'still.png', file_url: 'brand/batch/still.png', media_format: 'STATIC' },
      { id: 'f2', file_name: 'reel.mov', file_url: '/brand/batch/reel.mov', media_format: 'VIDEO' },
    ], base)).toEqual([
      {
        id: 'f1',
        name: 'still.png',
        kind: 'image',
        url: 'https://example.supabase.co/storage/v1/object/public/creatives/brand/batch/still.png',
      },
      {
        id: 'f2',
        name: 'reel.mov',
        kind: 'video',
        url: 'https://example.supabase.co/storage/v1/object/public/creatives/brand/batch/reel.mov',
      },
    ]);
  });

  it('shows an ad code on a code-only batch and an empty line when nothing is stored', () => {
    const code = partnershipDetailModel({
      metaAdIds: [],
      adCode: '  spring-code  ',
      files: [],
    });
    expect(code.empty).toBe(false);
    expect(code.adCode).toBe('spring-code');
    expect(code.ads).toEqual([]);
    expect(code.files).toEqual([]);

    expect(partnershipDetailModel({ metaAdIds: [], adCode: ' ', files: [] }).empty).toBe(true);
  });
});
