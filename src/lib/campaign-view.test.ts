import { describe, expect, it } from 'vitest';
import {
  campaignViewHref,
  DEFAULT_CAMPAIGN_VIEW,
  nextWiderCampaignRange,
  parseCampaignView,
  widerRangeAction,
} from '@/lib/campaign-view';

describe('campaign view query', () => {
  it('omits defaults so a clean URL stays clean', () => {
    expect(campaignViewHref('/analytics/campaigns', '', DEFAULT_CAMPAIGN_VIEW)).toBe('/analytics/campaigns');
    expect(campaignViewHref('/analytics/campaigns', '?preview=1', DEFAULT_CAMPAIGN_VIEW)).toBe(
      '/analytics/campaigns?preview=1',
    );
  });

  it('round-trips range, platform, status, sort, and the selected campaign', () => {
    const href = campaignViewHref('/analytics/campaigns', '?preview=1', {
      dateRange: 'last_90d',
      platform: 'meta',
      status: 'paused',
      sortKey: 'roas',
      sortDir: 'asc',
      campaign: '120938',
    });
    expect(href).toBe(
      '/analytics/campaigns?preview=1&range=last_90d&platform=meta&status=paused&sort=roas&dir=asc&campaign=120938',
    );
    expect(parseCampaignView(href.split('?')[1])).toEqual({
      dateRange: 'last_90d',
      platform: 'meta',
      status: 'paused',
      sortKey: 'roas',
      sortDir: 'asc',
      campaign: '120938',
    });
  });

  it('drops a cleared campaign and ignores unknown filter values', () => {
    const href = campaignViewHref('/analytics/campaigns', '?range=nope&platform=tiktok&status=archived&sort=name&dir=sideways&campaign=abc', {
      ...DEFAULT_CAMPAIGN_VIEW,
      campaign: null,
    });
    expect(href).toBe('/analytics/campaigns');
    expect(parseCampaignView('?range=nope&platform=tiktok&campaign=')).toEqual(DEFAULT_CAMPAIGN_VIEW);
  });

  it('keeps a non-default direction when sort stays on spend', () => {
    const href = campaignViewHref('/analytics/campaigns', '', {
      ...DEFAULT_CAMPAIGN_VIEW,
      sortDir: 'asc',
    });
    expect(href).toBe('/analytics/campaigns?dir=asc');
    expect(parseCampaignView('dir=asc').sortKey).toBe('spend');
    expect(parseCampaignView('dir=asc').sortDir).toBe('asc');
  });

  it('offers 90 days, then 12 months, then no wider preset', () => {
    expect(nextWiderCampaignRange('last_7d')).toBe('last_90d');
    expect(nextWiderCampaignRange('last_30d')).toBe('last_90d');
    expect(nextWiderCampaignRange('this_month')).toBe('last_90d');
    expect(widerRangeAction('last_14d')).toBe('Show last 90 days');
    expect(nextWiderCampaignRange('last_90d')).toBe('last_365d');
    expect(widerRangeAction('last_180d')).toBe('Show last 12 months');
    expect(nextWiderCampaignRange('last_365d')).toBeNull();
    expect(widerRangeAction('last_365d')).toBeNull();
  });
});
