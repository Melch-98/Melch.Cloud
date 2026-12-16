/**
 * Status toggle on /analytics/campaigns.
 * All is the default so a campaign paused right now still counts
 * when it spent inside the selected date range.
 * Active is Meta ACTIVE or Google ENABLED. Paused is PAUSED.
 */
export type CampaignStatusFilter = 'all' | 'active' | 'paused';

export const DEFAULT_CAMPAIGN_STATUS_FILTER: CampaignStatusFilter = 'all';

export function filterCampaignsByStatus<T extends { status?: string | null }>(
  campaigns: T[],
  statusFilter: CampaignStatusFilter,
): T[] {
  if (statusFilter === 'all') return campaigns;
  return campaigns.filter((c) => {
    const s = c.status?.toUpperCase() || '';
    if (statusFilter === 'active') return s === 'ACTIVE' || s === 'ENABLED';
    if (statusFilter === 'paused') return s === 'PAUSED';
    return true;
  });
}
