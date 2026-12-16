import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMPAIGN_STATUS_FILTER,
  filterCampaignsByStatus,
  type CampaignStatusFilter,
} from '@/lib/campaign-status';

type Row = { id: string; status: string; spend: number };

const rows: Row[] = [
  { id: 'active', status: 'ACTIVE', spend: 600 },
  { id: 'paused', status: 'PAUSED', spend: 400 },
  { id: 'enabled', status: 'ENABLED', spend: 50 },
  { id: 'zero', status: 'PAUSED', spend: 0 },
];

/** Same two steps as the campaigns page: drop zero spend, then the status toggle, then sum. */
function totalSpend(campaigns: Row[], statusFilter: CampaignStatusFilter): number {
  const withSpend = campaigns.filter((c) => c.spend > 0);
  return filterCampaignsByStatus(withSpend, statusFilter).reduce((sum, c) => sum + c.spend, 0);
}

describe('campaign status filter', () => {
  it('defaults to all so paused campaigns stay in the spend total', () => {
    expect(DEFAULT_CAMPAIGN_STATUS_FILTER).toBe('all');
    expect(totalSpend(rows, DEFAULT_CAMPAIGN_STATUS_FILTER)).toBe(1050);
    expect(filterCampaignsByStatus(rows.filter((c) => c.spend > 0), DEFAULT_CAMPAIGN_STATUS_FILTER).map((c) => c.id))
      .toEqual(['active', 'paused', 'enabled']);
  });

  it('still limits Active and Paused to the current status', () => {
    expect(totalSpend(rows, 'active')).toBe(650);
    expect(totalSpend(rows, 'paused')).toBe(400);
    expect(filterCampaignsByStatus([{ status: 'paused' }, { status: 'enabled' }], 'paused')).toEqual([
      { status: 'paused' },
    ]);
    expect(filterCampaignsByStatus([{ status: 'Enabled' }], 'active')).toEqual([{ status: 'Enabled' }]);
    expect(filterCampaignsByStatus([{ status: null }], 'active')).toEqual([]);
    expect(filterCampaignsByStatus([{ status: 'ARCHIVED' }], 'all')).toEqual([{ status: 'ARCHIVED' }]);
  });
});
