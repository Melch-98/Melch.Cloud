import { describe, expect, it } from 'vitest';
import { backfillPartnershipAds, type PartnershipSupabase } from '@/lib/live-creatives/partnership-backfill';
import {
  creatorHandleFromAdName,
  partnershipColumns,
  partnershipFromCreative,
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
