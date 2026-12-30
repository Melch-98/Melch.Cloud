import { describe, expect, it } from 'vitest';
import { resolveAdProduct, type CatalogProduct } from '@/lib/brand-report/product-resolve';

const tallow: CatalogProduct[] = [
  { title: 'For the Face', handle: 'for-the-face' },
  { title: 'Tallow Tan', handle: 'tallow-tan' },
  { title: 'The Hair Oil', handle: 'the-hair-oil' },
  { title: 'Cowlick - Hair Styling Balm', handle: 'cowlick-hair-styling-balm' },
  { title: 'The Scalp Mask', handle: 'the-scalp-mask' },
];

const mintier: CatalogProduct[] = [
  { title: 'COLLAGEN PEPTIDE EYE DREAM TAPE', handle: 'eye-dream-collagen-tape' },
  { title: 'COLLAGEN PEPTIDE FOREHEAD HALO FACE TAPE', handle: 'collagen-forehead-tape' },
  { title: 'Eye Dream', handle: 'eye-dream' },
  { title: 'Forehead Halo', handle: 'forehead-halo' },
];

describe('ad product resolver', () => {
  it('reads Tallow Tan from the ad name when the live creative is missing or points at For The Face', () => {
    const resolved = resolveAdProduct({
      adId: '1',
      adName: 'JesicaWilliams_TallowTan_20260911_trybe=ca2181b8',
      creative: {
        adId: '1',
        adName: 'JesicaWilliams_TallowTan_20260911_trybe=ca2181b8',
        format: 'Video',
        productKey: 'product:for-the-face',
        productLabel: 'For The Face',
        productKind: 'product',
        cardProducts: [],
        thumbnailUrl: null,
        isPartnershipAd: false,
        creatorHandle: null,
      },
      catalog: tallow,
    });
    expect(resolved.label).toBe('Tallow Tan');
    expect(resolved.source).toBe('ad_name');
    expect(resolved.realProduct).toBe(true);
  });

  it('splits a multi-product hair ad evenly and does not keep the collection landing label', () => {
    const resolved = resolveAdProduct({
      adId: '2',
      adName: 'DreaThompson_TheHairOil_Cowlick-HairStylingBalm_TheScalpMask_20261002_trybe=b7ca4c10',
      creative: {
        adId: '2',
        adName: 'DreaThompson_TheHairOil_Cowlick-HairStylingBalm_TheScalpMask_20261002_trybe=b7ca4c10',
        format: 'Video',
        productKey: 'collection:hair',
        productLabel: 'Collection: Hair',
        productKind: 'collection',
        cardProducts: [],
        thumbnailUrl: null,
        isPartnershipAd: false,
        creatorHandle: null,
      },
      catalog: tallow,
    });
    expect(resolved.shares.map((share) => share.label)).toEqual([
      'The Hair Oil',
      'Cowlick - Hair Styling Balm',
      'The Scalp Mask',
    ]);
    expect(resolved.shares.every((share) => Math.abs(share.weight - 1 / 3) < 1e-9)).toBe(true);
    expect(resolved.source).toBe('ad_name');
  });

  it('maps Mintier CAPS tokens to the collagen Eye Dream and Forehead Halo products', () => {
    const resolved = resolveAdProduct({
      adId: '3',
      adName: 'AlexaConlon_EYEDREAMCOLLAGENTAPE_FOREHEADHALOFACETAPE_20260728_trybe=662cb08c',
      catalog: mintier,
    });
    expect(resolved.shares.map((share) => share.label)).toEqual([
      'Collagen Peptide Eye Dream Tape',
      'Collagen Peptide Forehead Halo Face Tape',
    ]);
    expect(resolved.shares[0].weight).toBe(0.5);
  });

  it('lets a manual override beat the ad name, and a matched submission beat the ad name', () => {
    const manual = resolveAdProduct({
      adId: '4',
      adName: 'AvaDhaliwal_TheHairOil_20261002_trybe=ecb4940b',
      creative: {
        adId: '4',
        adName: 'AvaDhaliwal_TheHairOil_20261002_trybe=ecb4940b',
        format: 'Video',
        productKey: 'collection:hair',
        productLabel: 'Collection: Hair',
        productKind: 'collection',
        manualProductKey: 'product:for-the-face',
        manualProductLabel: 'For the Face',
        manualProductKind: 'product',
        cardProducts: [],
        thumbnailUrl: null,
        isPartnershipAd: false,
        creatorHandle: null,
      },
      catalog: tallow,
    });
    expect(manual.source).toBe('manual');
    expect(manual.label).toBe('For the Face');

    const submission = resolveAdProduct({
      adId: '5',
      adName: 'HeatherGrimm_TheHairOil_20261026_trybe=e9df8a1e',
      submission: { creatorName: 'Heather', creatorHandle: 'heather', productName: 'The Scalp Mask', isWhitelist: false, metaAdIds: ['5'] },
      catalog: tallow,
    });
    expect(submission.source).toBe('submission');
    expect(submission.label).toBe('The Scalp Mask');
  });

  it('does not treat the brand prefix TallowTwins as the gift card', () => {
    const resolved = resolveAdProduct({
      adId: '8',
      adName: 'TallowTwins_ForTheFace_WhatDoOysters_Humor_102s_10-08-2026',
      catalog: [...tallow, { title: 'Tallow Twins Gift Card', handle: 'tallow-twins-gift-card' }, { title: 'Tallow Twins Hats', handle: 'grass-fed-hats-tallow-twins-x-whiskey-road-hat-co' }],
    });
    expect(resolved.label).toBe('For the Face');
    expect(resolved.shares).toHaveLength(1);
  });

  it('reads a product named in a pipe-separated ad name', () => {
    const resolved = resolveAdProduct({
      adId: '7',
      adName: 'Forehead Halo | Solution Aware | Reel | Jess - Forehead Halo Turning 30 | CA',
      catalog: mintier,
    });
    expect(resolved.label).toBe('Forehead Halo');
    expect(resolved.source).toBe('ad_name');
  });

  it('labels a landing page only after the ad name has no catalog match', () => {
    const resolved = resolveAdProduct({
      adId: '6',
      adName: 'Brand_Static_Hero',
      creative: {
        adId: '6',
        adName: 'Brand_Static_Hero',
        format: 'Image',
        productKey: 'homepage',
        productLabel: 'Homepage',
        productKind: 'homepage',
        cardProducts: [],
        thumbnailUrl: null,
        isPartnershipAd: false,
        creatorHandle: null,
      },
      catalog: tallow,
    });
    expect(resolved.source).toBe('landing');
    expect(resolved.label).toBe('Homepage landing page');
    expect(resolved.realProduct).toBe(false);
  });
});
