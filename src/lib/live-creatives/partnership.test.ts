import { describe, expect, it } from 'vitest';
import { backfillPartnershipAds, type PartnershipSupabase } from '@/lib/live-creatives/partnership-backfill';
import {
  creatorHandleFromAdName,
  partnershipColumns,
  partnershipFromCreative,
  surfacePartnerCreator,
} from '@/lib/live-creatives/partnership';
import { groupPartnerAds, partnerSubmissionInsert } from '@/lib/partnerships';

const partnerCreative = {
  instagram_branded_content: { sponsor_id: '17841431287391861' },
  facebook_branded_content: { sponsor_page_id: '113433824171618' },
  object_story_spec: { instagram_user_id: '17841401402980310' },
};

describe('partnership detection', () => {
  it('flags a creative with a sponsor id and ignores a brand post that has none', () => {
    const flagged = partnershipFromCreative(
      partnerCreative,
      'alyssalynch_whitelist_pin-point-microneedle-patches_11-05-2026',
    );
    expect(flagged.isPartnership).toBe(true);
    expect(flagged.creatorIgUserId).toBe('17841401402980310');
    expect(flagged.handleFromName).toBe('alyssalynch');

    const plain = partnershipFromCreative(
      { object_story_spec: { instagram_user_id: '17841431287391861', page_id: '113433824171618' } },
      '6_Mintier_PDP_NotesApp_BeforeAfter_Static_IncomeAfterBedtime34_9x16_11-16-2026',
    );
    expect(plain).toEqual({ isPartnership: false, creatorIgUserId: null, handleFromName: null });

    expect(partnershipFromCreative({
      facebook_branded_content: { sponsor_page_id: '113433824171618' },
    }, 'aubreygavellowood').isPartnership).toBe(true);
    expect(creatorHandleFromAdName('aubreygavellowood')).toBe('aubreygavellowood');
  });

  it('keeps a full creator name and prefers an Instagram username over the ad name', () => {
    expect(creatorHandleFromAdName('NITSAN_RAITER')).toBe('nitsan_raiter');
    expect(creatorHandleFromAdName('LUKE_COPPEN')).toBe('luke_coppen');
    expect(creatorHandleFromAdName('NITSAN_RAITER_VID_SO_ABOUT_LAST_NIGHT_MEET_PIN_POINT_WHITELISTING_11-04-2026')).toBe('nitsan_raiter');
    expect(creatorHandleFromAdName('LUKE_COPPEN_VID_SWITCHING_FROM_POLYESTER_TO_100_PERCENT_COTTON_WHITELISTING')).toBe('luke_coppen');
    expect(creatorHandleFromAdName('AmandaPandaPaige_HYALURONIC-TRIO_271026 - 2')).toBe('amandapandapaige');
    expect(creatorHandleFromAdName('wellthybelly_whitelist_serum_12-01-2026 - (1)')).toBe('wellthybelly');

    const signal = partnershipFromCreative(partnerCreative, 'alyssalynch_whitelist_serum_11-05-2026');
    expect(partnershipColumns(signal, 'AlyssaLynch')).toMatchObject({
      is_partnership_ad: true,
      creator_handle: 'alyssalynch',
      creator_handle_source: 'instagram',
    });
    expect(partnershipColumns(signal, null)).toMatchObject({
      creator_handle: 'alyssalynch',
      creator_handle_source: 'ad_name',
    });
  });

  it('attaches flagged ads to an uploader row and leaves the rest as one creator', () => {
    const grouped = groupPartnerAds({
      submissions: [
        { id: 'sub-alyssa', brandId: 'mintier', creatorHandle: '@AlyssaLynch', creatorName: 'Alyssa' },
      ],
      ads: [
        { brandId: 'mintier', adId: 'ad-new', handle: 'alyssalynch' },
        { brandId: 'mintier', adId: 'ad-aubrey', handle: 'aubreygavellowood' },
        { brandId: 'jaguar', adId: 'ad-luke', handle: 'luke_coppen' },
        { brandId: 'mintier', adId: 'ad-blank', handle: null },
      ],
    });
    expect(grouped.attachments).toEqual([{ submissionId: 'sub-alyssa', adIds: ['ad-new'] }]);
    expect(grouped.unmatched).toEqual([
      { brandId: 'mintier', handle: 'aubreygavellowood', adIds: ['ad-aubrey'] },
      { brandId: 'jaguar', handle: 'luke_coppen', adIds: ['ad-luke'] },
    ]);
  });

  it('drops Trybe, the brand account, and ad-name junk, and matches jessclarke_', () => {
    const mintier = { brandName: 'Mintier', brandSlug: 'mintier' };
    const jaguar = { brandName: 'Organic Jaguar', brandSlug: 'organic-jaguar' };
    const keep = (adName: string, handle: string, source: 'ad_name' | 'instagram', brand: typeof mintier | typeof jaguar) => (
      surfacePartnerCreator({ adName, creatorHandle: handle, creatorHandleSource: source, ...brand })
    );

    expect(keep('some_creator_trybe=abc123', 'some_creator', 'instagram', mintier)).toBeNull();
    expect(keep('SOME_CREATOR_TRYBE=abc', 'some_creator', 'ad_name', mintier)).toBeNull();
    expect(keep('OJ_261120_0001-01_Deodorant', 'organicjaguar', 'instagram', jaguar)).toBeNull();
    expect(keep('OrganicJaguar_Shampoo_UGC', 'organicjaguar', 'ad_name', jaguar)).toBeNull();
    expect(keep('OJ|Short 9 - CTA 2|121125', 'oj|short 9 - cta 2|121125', 'ad_name', jaguar)).toBeNull();
    expect(keep('max Edits_OJ_4_FITS_20260814', 'max edits', 'ad_name', jaguar)).toBeNull();
    expect(keep('Forehead Halo | Product Aware | Reel | Jess', 'forehead halo | product aware | reel | jess', 'ad_name', mintier)).toBeNull();
    expect(keep('FTF_Testimony_Ste_060726', 'ftf_testimony_ste_060726', 'ad_name', { brandName: 'Tallow Twins', brandSlug: 'tallow-twins' })).toBeNull();

    expect(keep('jessclarke_whitelist-2_11-12-2026', 'jessclarke', 'ad_name', mintier)).toBe('jessclarke');
    expect(keep('NITSAN_RAITER_VID_SO_ABOUT_LAST_NIGHT_MEET_PIN_POINT_WHITELISTING_11-04-2026', 'nitsan_raiter', 'ad_name', mintier)).toBe('nitsan_raiter');
    expect(keep('alyssalynch_whitelist_collagen-peptide-face-lift-set_12-02-2026', 'alyssalynch', 'ad_name', mintier)).toBe('alyssalynch');
    expect(keep('a real creator post', 'wellthybelly', 'instagram', mintier)).toBe('wellthybelly');

    const grouped = groupPartnerAds({
      submissions: [
        { id: 'sub-jess', brandId: 'mintier', creatorHandle: 'jessclarke_', creatorName: 'jessclarke_' },
        { id: 'sub-alyssa', brandId: 'mintier', creatorHandle: '@alyssalynch', creatorName: 'alyssalynch' },
        { id: 'sub-mindful', brandId: 'mintier', creatorHandle: 'themindfulblonde', creatorName: 'themindfulblonde' },
      ],
      ads: [
        { brandId: 'mintier', adId: 'jess-1', handle: 'jessclarke' },
        { brandId: 'mintier', adId: 'jess-2', handle: 'jessclarke_' },
        { brandId: 'mintier', adId: 'alyssa-1', handle: 'alyssalynch' },
        { brandId: 'mintier', adId: 'mindful-1', handle: '.themindfulblonde' },
        { brandId: 'mintier', adId: 'aubrey-1', handle: 'aubreygavellowood' },
        { brandId: 'mintier', adId: 'well-1', handle: 'wellthybelly' },
        { brandId: 'mintier', adId: 'blondie-1', handle: 'thebalancedblondie' },
        { brandId: 'mintier', adId: 'nitsan-1', handle: 'nitsan_raiter' },
        { brandId: 'jaguar', adId: 'luke-1', handle: 'luke_coppen' },
      ],
    });
    expect(grouped.attachments).toEqual([
      { submissionId: 'sub-jess', adIds: ['jess-1', 'jess-2'] },
      { submissionId: 'sub-alyssa', adIds: ['alyssa-1'] },
      { submissionId: 'sub-mindful', adIds: ['mindful-1'] },
    ]);
    expect(grouped.unmatched.map((row) => `${row.brandId}:${row.handle}`)).toEqual([
      'mintier:aubreygavellowood',
      'mintier:wellthybelly',
      'mintier:thebalancedblondie',
      'mintier:nitsan_raiter',
      'jaguar:luke_coppen',
    ]);
  });

  it('attaches a non-whitelist ad name only when that creator already has a row', () => {
    const amanda = {
      adName: 'AmandaPandaPaige_HYALURONIC-TRIO_271026',
      creatorHandle: 'amandapandapaige',
      creatorHandleSource: 'ad_name' as const,
      brandId: 'mintier',
      brandName: 'Mintier',
      brandSlug: 'mintier',
    };
    const rows = [
      { brandId: 'mintier', creatorHandle: '@amandapandapaige', creatorName: 'Amanda' },
    ];
    expect(surfacePartnerCreator({ ...amanda, existingRows: rows })).toBe('amandapandapaige');
    expect(surfacePartnerCreator({
      adName: 'BFCM-NC-18',
      creatorHandle: 'bfcm-nc-18',
      creatorHandleSource: 'ad_name',
      brandId: 'mintier',
      brandName: 'Mintier',
      brandSlug: 'mintier',
      existingRows: rows,
    })).toBeNull();
    expect(surfacePartnerCreator({
      adName: 'TheWellnessProcessPod_FollowUp_09-23-2026',
      creatorHandle: 'thewellnessprocesspod',
      creatorHandleSource: 'ad_name',
      brandId: 'mintier',
      brandName: 'Mintier',
      brandSlug: 'mintier',
      existingRows: rows,
    })).toBeNull();
    expect(surfacePartnerCreator({
      ...amanda,
      adName: 'AmandaPandaPaige_HYALURONIC-TRIO_trybe=abc',
      existingRows: rows,
    })).toBeNull();
    expect(surfacePartnerCreator({
      ...amanda,
      brandId: 'other',
      existingRows: rows,
    })).toBeNull();

    const grouped = groupPartnerAds({
      submissions: [{ id: 'sub-amanda', brandId: 'mintier', creatorHandle: '@amandapandapaige', creatorName: 'Amanda' }],
      ads: [{ brandId: 'mintier', adId: 'amanda-1', handle: 'amandapandapaige' }],
    });
    expect(grouped.attachments).toEqual([{ submissionId: 'sub-amanda', adIds: ['amanda-1'] }]);
    expect(grouped.unmatched).toEqual([]);
  });

  it('builds the submissions row the first date pick needs', () => {
    expect(partnerSubmissionInsert({
      userId: 'user-1',
      brandId: 'mintier',
      batchName: 'MINT_251208_1',
      handle: '@WellthyBelly',
      adIds: ['ad-1', 'ad-1', ' ad-2 '],
    })).toMatchObject({
      user_id: 'user-1',
      brand_id: 'mintier',
      batch_name: 'MINT_251208_1',
      creator_name: 'wellthybelly',
      creator_social_handle: 'wellthybelly',
      is_whitelist: true,
      meta_ad_ids: ['ad-1', 'ad-2'],
      file_count: 0,
      drive_sync_status: 'skipped',
    });
  });
});

describe('partnership backfill', () => {
  it('updates stored ads, including a paused one, and can be run again', async () => {
    const updates: Array<{ patch: Record<string, unknown>; adIds: string[] }> = [];
    const supabase = {
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  order() {
                    return {
                      order() {
                        return {
                          range: async () => ({
                            data: [
                              { ad_id: 'partner', ad_name: 'alyssalynch_whitelist_serum_11-05-2026' },
                              { ad_id: 'paused', ad_name: 'thebalancedblondie' },
                              { ad_id: 'plain', ad_name: '6_Mintier_PDP_NotesApp' },
                            ],
                            error: null,
                          }),
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          update(patch: Record<string, unknown>) {
            return {
              in: async (_column: string, adIds: string[]) => {
                updates.push({ patch, adIds });
                return { error: null };
              },
            };
          },
        };
      },
    };
    const graph = async (url: string) => {
      if (url.includes('fields=username')) {
        if (url.includes('17841401402980310')) return { username: 'alyssalynch' };
        throw new Error('(#10) permission');
      }
      return {
        partner: {
          name: 'alyssalynch_whitelist_serum_11-05-2026',
          creative: partnerCreative,
        },
        paused: {
          name: 'thebalancedblondie',
          creative: { instagram_branded_content: { sponsor_id: '17841431287391861' } },
        },
        plain: {
          name: '6_Mintier_PDP_NotesApp',
          creative: { object_story_spec: { instagram_user_id: '17841431287391861' } },
        },
      };
    };
    const first = await backfillPartnershipAds({ supabase: supabase as unknown as PartnershipSupabase, token: 'token', graph });
    expect(first.ads).toBe(3);
    expect(first.partnerships).toBe(2);
    expect(first.handlesFromName).toBe(1);
    const byAd = new Map<string, Record<string, unknown>>();
    for (const update of updates) {
      for (const id of update.adIds) byAd.set(id, update.patch);
    }
    expect(byAd.get('partner')).toMatchObject({
      is_partnership_ad: true,
      creator_handle: 'alyssalynch',
      creator_handle_source: 'instagram',
    });
    expect(byAd.get('paused')).toMatchObject({
      is_partnership_ad: true,
      creator_handle: 'thebalancedblondie',
      creator_handle_source: 'ad_name',
    });
    expect(byAd.get('plain')).toMatchObject({ is_partnership_ad: false, creator_handle: null });

    updates.length = 0;
    const second = await backfillPartnershipAds({ supabase: supabase as unknown as PartnershipSupabase, token: 'token', graph });
    expect(second.updated).toBe(3);
  });
});
