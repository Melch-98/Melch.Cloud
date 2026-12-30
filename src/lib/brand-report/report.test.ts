import { describe, expect, it } from 'vitest';
import { buildBrandReport } from '@/lib/brand-report/compute';
import { fixtureReport } from '@/lib/brand-report/fixture';
import { parseAdInsightDay, insightsUrl } from '@/lib/brand-report/insights-parse';
import { parseReportRange } from '@/lib/brand-report/range';
import { nextInsightsWindow } from '@/lib/brand-report/windows';
import { DEFAULT_REPORT_THEME } from '@/lib/brand-report/theme';

describe('report summaries and windows', () => {
  it('builds fixture summaries from computed numbers', () => {
    const report = fixtureReport('fixture-mintier', {}, new Date('2026-12-30T12:00:00Z'));
    expect(report).not.toBeNull();
    expect(report?.fixture).toBe(true);
    expect(report?.currency).toBe('CAD');
    expect(report?.summaries.hero).toContain('Mintier');
    expect(report?.summaries.hero).toMatch(/\$|CA\$/);
    expect(report?.groups.trybe.ads).toBeGreaterThan(0);
    expect(report?.leaderboard[0]?.creatorName).toBeTruthy();
  });

  it('says so plainly when a section has too little data', () => {
    const report = buildBrandReport({
      brandName: 'Empty Brand',
      brandSlug: 'empty',
      theme: DEFAULT_REPORT_THEME,
      range: { from: '2026-01-01', to: '2026-01-31', year: 2026, partialYear: true },
      days: [],
      creatives: [],
      submissions: [],
      synced: true,
    });
    expect(report.summaries.hero).toContain('No ads spent');
    expect(report.summaries.leaderboard).toContain('No ads spent');
  });

  it('defaults the range to year to date through yesterday', () => {
    const range = parseReportRange({}, new Date('2026-12-30T12:00:00Z'));
    expect(range).toMatchObject({ from: '2026-01-01', to: '2026-12-29', partialYear: true });
  });

  it('requests 7-day click attribution and daily ad rows', () => {
    const url = insightsUrl('123', '2026-01-01', '2026-01-07');
    expect(url).toContain('level=ad');
    expect(url).toContain('time_increment=1');
    expect(url).toContain('7d_click');
    expect(url).not.toContain('1d_view');
    expect(url).not.toContain('access_token');
  });

  it('parses purchases from 7-day click actions', () => {
    const parsed = parseAdInsightDay({
      ad_id: '9',
      ad_name: 'Ad',
      date_start: '2026-02-01',
      spend: '12.5',
      impressions: '1000',
      outbound_clicks: [{ action_type: 'outbound_click', value: '8' }],
      actions: [{ action_type: 'purchase', value: '9', '7d_click': '2' }],
      action_values: [{ action_type: 'purchase', value: '90', '7d_click': '40' }],
      account_currency: 'CAD',
    });
    expect(parsed?.purchases).toBe(2);
    expect(parsed?.purchaseValue).toBe(40);
    expect(parsed?.outboundClicks).toBe(8);
  });

  it('counts a purchase with no 7d_click key as zero and keeps unwindowed outbound clicks', () => {
    const parsed = parseAdInsightDay({
      ad_id: '120249859187520762',
      ad_name: 'Ig story with mom (text)_010926',
      date_start: '2026-12-20',
      date_stop: '2026-12-20',
      spend: '18.40',
      impressions: '920',
      outbound_clicks: [{ action_type: 'outbound_click', value: '11' }],
      actions: [
        { action_type: 'link_click', value: '14', '7d_click': '14' },
        { action_type: 'purchase', value: '1' },
        { action_type: 'omni_purchase', value: '1' },
        { action_type: 'offsite_conversion.fb_pixel_purchase', value: '1' },
      ],
      action_values: [
        { action_type: 'purchase', value: '64.20' },
        { action_type: 'omni_purchase', value: '64.20' },
      ],
      account_currency: 'CAD',
    });
    expect(parsed?.purchases).toBe(0);
    expect(parsed?.purchaseValue).toBe(0);
    expect(parsed?.outboundClicks).toBe(11);
  });

  it('backfills from 1 Jan 2026 in week chunks', () => {
    const first = nextInsightsWindow({
      today: '2026-12-30',
      backfillCursor: null,
      backfillComplete: false,
      lastSuccessAt: null,
      nowMs: Date.now(),
    });
    expect(first).toEqual({ since: '2026-01-01', until: '2026-01-07', purpose: 'backfill' });
  });
});
