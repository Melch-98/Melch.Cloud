import { describe, expect, it } from 'vitest';
import {
  batchKindBadges,
  hidesPartnershipDownload,
  includedInExpiry,
  splitCreativeQueue,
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

  it('hides download for a code-only batch and for a batch with no files', () => {
    expect(hidesPartnershipDownload({ partnership_delivery: 'ad_code', file_count: 0 })).toBe(true);
    expect(hidesPartnershipDownload({ file_count: 0 })).toBe(true);
    expect(hidesPartnershipDownload({ partnership_delivery: 'files', file_count: 2 })).toBe(false);
  });
});
