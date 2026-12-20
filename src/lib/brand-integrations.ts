import { freshnessLabel } from '@/lib/freshness';

export const INTEGRATION_KEYS = ['meta', 'google', 'shopify', 'trybe', 'dropbox'] as const;
export type IntegrationKey = (typeof INTEGRATION_KEYS)[number];

export type IntegrationBadge = 'connected' | 'not_connected' | 'error';

export type HealthChipStatus = 'green' | 'yellow' | 'red' | 'gray';

export type HealthChip = {
  key: string;
  label: string;
  status: HealthChipStatus;
  detail: string;
};

export type SyncStamp = {
  last_success_at: string | null;
  last_error: string | null;
};

export type TrybeIntegrationState = {
  configured: boolean;
  api_key_masked: string | null;
  program_name: string | null;
  updated_at: string | null;
  loadError: string | null;
};

export type BrandIntegrationInput = {
  meta_ad_account_id?: string | null;
  google_ads_customer_id?: string | null;
  shopify_store_domain?: string | null;
  dropbox_folder_path?: string | null;
};

export type IntegrationCardModel = {
  key: IntegrationKey;
  name: string;
  badge: IntegrationBadge;
  badgeLabel: string;
  summary: string;
};

const NAMES: Record<IntegrationKey, string> = {
  meta: 'Meta Ads',
  google: 'Google Ads',
  shopify: 'Shopify',
  trybe: 'Trybe',
  dropbox: 'Dropbox',
};

export function filled(value: string | null | undefined): boolean {
  return !!value && value.trim().length > 0;
}

export function badgeLabel(badge: IntegrationBadge): string {
  if (badge === 'connected') return 'Connected';
  if (badge === 'error') return 'Error';
  return 'Not connected';
}

export function chipFor(chips: readonly HealthChip[] | undefined, key: string): HealthChip | undefined {
  return chips?.find((chip) => chip.key === key);
}

/** Missing account ids are Not connected. A configured source with a yellow or red chip is Error. */
export function badgeFromHealth(configured: boolean, chip?: HealthChip | null): IntegrationBadge {
  if (!configured) return 'not_connected';
  if (!chip || chip.status === 'green' || chip.status === 'gray') return 'connected';
  return 'error';
}

export function dropboxBadge(chip: HealthChip | undefined, folderPath: string | null | undefined): IntegrationBadge {
  if (chip?.status === 'green') return 'connected';
  if (chip?.status === 'yellow') return 'error';
  if (chip?.status === 'red') return 'not_connected';
  return filled(folderPath) ? 'connected' : 'not_connected';
}

export function shopifyBadge(domain: string | null | undefined): IntegrationBadge {
  return filled(domain) ? 'connected' : 'not_connected';
}

export function trybeBadge(trybe: TrybeIntegrationState | null): IntegrationBadge {
  if (!trybe) return 'not_connected';
  if (trybe.loadError) return 'error';
  return trybe.configured ? 'connected' : 'not_connected';
}

function syncPhrase(stamp: SyncStamp | undefined, now: number): string | null {
  if (!stamp) return null;
  if (stamp.last_error && !stamp.last_success_at) return 'Last changelog sync failed';
  if (stamp.last_success_at) {
    const age = freshnessLabel(stamp.last_success_at, now);
    return age ? `Changelog synced ${age}` : null;
  }
  return null;
}

function joinSummary(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => !!part && part.trim().length > 0).join(' · ');
}

export function integrationCards(input: {
  brand: BrandIntegrationInput;
  chips?: readonly HealthChip[];
  healthFailed?: boolean;
  trybe: TrybeIntegrationState | null;
  sync?: { meta?: SyncStamp; google?: SyncStamp };
  now?: number;
}): IntegrationCardModel[] {
  const now = input.now ?? Date.now();
  const metaChip = chipFor(input.chips, 'meta');
  const googleChip = chipFor(input.chips, 'google');
  const dropboxChip = chipFor(input.chips, 'dropbox');

  const metaConfigured = filled(input.brand.meta_ad_account_id);
  const googleConfigured = filled(input.brand.google_ads_customer_id);
  const shopifyConfigured = filled(input.brand.shopify_store_domain);

  const metaBadge = input.healthFailed && metaConfigured ? 'error' : badgeFromHealth(metaConfigured, metaChip);
  const googleBadge = input.healthFailed && googleConfigured ? 'error' : badgeFromHealth(googleConfigured, googleChip);
  const dropboxBadgeValue = input.healthFailed
    ? (filled(input.brand.dropbox_folder_path) ? 'error' : 'not_connected')
    : dropboxBadge(dropboxChip, input.brand.dropbox_folder_path);

  const metaSummary = input.healthFailed && metaConfigured
    ? 'Health check failed'
    : metaConfigured
      ? joinSummary([
          input.brand.meta_ad_account_id?.trim(),
          metaChip?.detail,
          syncPhrase(input.sync?.meta, now),
        ])
      : 'Add a Meta ad account ID';

  const googleSummary = input.healthFailed && googleConfigured
    ? 'Health check failed'
    : googleConfigured
      ? joinSummary([
          input.brand.google_ads_customer_id?.trim(),
          googleChip?.detail,
          syncPhrase(input.sync?.google, now),
        ])
      : 'Add a Google Ads customer ID';

  const shopifySummary = shopifyConfigured
    ? input.brand.shopify_store_domain!.trim()
    : 'No store domain on this brand';

  let trybeSummary = 'Checking Trybe…';
  if (input.trybe?.loadError) trybeSummary = input.trybe.loadError;
  else if (input.trybe?.configured) {
    const saved = input.trybe.updated_at ? freshnessLabel(input.trybe.updated_at, now) : '';
    trybeSummary = joinSummary([
      input.trybe.program_name,
      input.trybe.api_key_masked,
      saved ? `Saved ${saved}` : null,
    ]) || 'Trybe key saved';
  } else if (input.trybe) {
    trybeSummary = 'Add a Trybe API key';
  }

  const dropboxSummary = input.healthFailed && filled(input.brand.dropbox_folder_path)
    ? 'Health check failed'
    : dropboxChip?.detail
      || (filled(input.brand.dropbox_folder_path)
        ? input.brand.dropbox_folder_path!.trim()
        : 'Connect Dropbox and set a brand folder');

  const cards: IntegrationCardModel[] = [
    { key: 'meta', name: NAMES.meta, badge: metaBadge, badgeLabel: badgeLabel(metaBadge), summary: metaSummary },
    { key: 'google', name: NAMES.google, badge: googleBadge, badgeLabel: badgeLabel(googleBadge), summary: googleSummary },
    { key: 'shopify', name: NAMES.shopify, badge: shopifyBadge(input.brand.shopify_store_domain), badgeLabel: badgeLabel(shopifyBadge(input.brand.shopify_store_domain)), summary: shopifySummary },
    { key: 'trybe', name: NAMES.trybe, badge: trybeBadge(input.trybe), badgeLabel: input.trybe ? badgeLabel(trybeBadge(input.trybe)) : 'Not connected', summary: trybeSummary },
    { key: 'dropbox', name: NAMES.dropbox, badge: dropboxBadgeValue, badgeLabel: badgeLabel(dropboxBadgeValue), summary: dropboxSummary },
  ];

  if (!input.trybe) {
    cards[3] = { ...cards[3], badge: 'not_connected', badgeLabel: 'Not connected' };
  }

  return cards;
}
