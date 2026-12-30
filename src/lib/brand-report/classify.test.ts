import { describe, expect, it } from 'vitest';
import { classifyGroup, reportProduct, rollupAds, splitCamelName } from '@/lib/brand-report/classify';

describe('report groups', () => {
  it('puts trybe= ads in Trybe even when they also look like UGC', () => {
    expect(classifyGroup({
      adName: 'Alexa_HALO_trybe=abc123',
      creative: { adId: '1', adName: 'Alexa_HALO_trybe=abc123', format: 'Video', productKey: null, productLabel: null, productKind: null, cardProducts: [], thumbnailUrl: null, isPartnershipAd: true, creatorHandle: 'alexa' },
    }).group).toBe('trybe');
  });

  it('puts partnership, handle, submission, and naming signals in UGC', () => {
    expect(classifyGroup({ adName: 'plain', creative: { adId: '1', adName: 'plain', format: 'Video', productKey: null, productLabel: null, productKind: null, cardProducts: [], thumbnailUrl: null, isPartnershipAd: true, creatorHandle: null } }).group).toBe('ugc');
    expect(classifyGroup({ adName: 'plain', creative: { adId: '1', adName: 'plain', format: 'Video', productKey: null, productLabel: null, productKind: null, cardProducts: [], thumbnailUrl: null, isPartnershipAd: false, creatorHandle: 'creator' } }).group).toBe('ugc');
    expect(classifyGroup({ adName: 'plain', submission: { creatorName: 'Ada', creatorHandle: 'ada', productName: '', isWhitelist: false, metaAdIds: ['1'] } }).group).toBe('ugc');
    expect(classifyGroup({ adName: 'Ada_HALO_WHITELISTING' }).group).toBe('ugc');
    expect(classifyGroup({ adName: 'inhouse_ugc_selfie' }).group).toBe('ugc');
  });

  it('leaves unmarked brand ads in everything else', () => {
    expect(classifyGroup({ adName: 'Brand_Static_Hero' }).group).toBe('other');
  });

  it('rolls daily rows up to one classified ad', () => {
    const ads = rollupAds({
      days: [
        { adId: '1', day: '2026-01-02', adName: 'Ada_trybe=1', spend: 10, impressions: 100, outboundClicks: 2, purchases: 1, purchaseValue: 20, cpm: 10, currency: 'CAD' },
        { adId: '1', day: '2026-01-03', adName: 'Ada_trybe=1', spend: 15, impressions: 50, outboundClicks: 1, purchases: 0, purchaseValue: 0, cpm: 10, currency: 'CAD' },
      ],
      creatives: [],
      submissions: [],
    });
    expect(ads).toHaveLength(1);
    expect(ads[0].spend).toBe(25);
    expect(ads[0].group).toBe('trybe');
  });

  it('splits a CamelCase ad-name prefix into a readable creator name', () => {
    expect(splitCamelName('AlexaConlon')).toBe('Alexa Conlon');
    expect(splitCamelName('TaygenMcallister')).toBe('Taygen Mcallister');
  });

  it('uses a known product and labels a landing-page fallback', () => {
    expect(reportProduct({
      adId: '1', adName: 'Ad', format: 'Video', productKey: 'product:halo', productLabel: 'Forehead Halo', productKind: 'product', cardProducts: [], thumbnailUrl: null, isPartnershipAd: false, creatorHandle: null,
    }, null).label).toBe('Forehead Halo');
    expect(reportProduct({
      adId: '1', adName: 'Ad', format: 'Video', productKey: 'homepage', productLabel: 'Homepage', productKind: 'homepage', cardProducts: [], thumbnailUrl: null, isPartnershipAd: false, creatorHandle: null,
    }, null).label).toBe('Landing page: Homepage');
  });
});
