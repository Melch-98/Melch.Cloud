/**
 * Partnership batches are submissions with is_whitelist set.
 * They keep the same new / building / ready / launched lifecycle and are
 * listed on /partnerships instead of the Creative Queue columns.
 */

export type PartnershipDelivery = 'files' | 'ad_code';

export type BatchKind = 'carousel' | 'flexible' | 'partnership';

export interface PartnershipFlags {
  is_whitelist?: boolean | null;
  is_carousel?: boolean | null;
  is_flexible?: boolean | null;
  partnership_delivery?: string | null;
  file_count?: number | null;
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}

export function isPartnershipBatch(row: { is_whitelist?: boolean | null }): boolean {
  return row.is_whitelist === true;
}

/** Creative Queue columns omit partnership batches. The count stays beside them. */
export function splitCreativeQueue<T extends { is_whitelist?: boolean | null }>(rows: readonly T[]): {
  queue: T[];
  partnerships: T[];
} {
  const queue: T[] = [];
  const partnerships: T[] = [];
  for (const row of rows) {
    if (isPartnershipBatch(row)) partnerships.push(row);
    else queue.push(row);
  }
  return { queue, partnerships };
}

/**
 * Structure and partnership are separate badges.
 * A carousel partnership shows both. Neither one replaces the other.
 */
export function batchKindBadges(row: {
  is_whitelist?: boolean | null;
  is_carousel?: boolean | null;
  is_flexible?: boolean | null;
}): BatchKind[] {
  const badges: BatchKind[] = [];
  if (row.is_carousel) badges.push('carousel');
  if (row.is_flexible) badges.push('flexible');
  if (row.is_whitelist) badges.push('partnership');
  return badges;
}

export function batchKindLabel(kind: BatchKind): string {
  if (kind === 'partnership') return 'Partnership';
  if (kind === 'carousel') return 'Carousel';
  return 'Flexible';
}

/** A code-only batch has nothing to zip. Download stays hidden. */
export function hidesPartnershipDownload(row: {
  file_count?: number | null;
  partnership_delivery?: string | null;
}): boolean {
  if (row.partnership_delivery === 'ad_code') return true;
  return (row.file_count ?? 0) <= 0;
}

/**
 * What the Partnerships page prints for the end of usage.
 * Perpetual is only the explicit flag. A null end date is left blank:
 * no prompt, and it is not treated as perpetual.
 */
export function usageEndLabel(row: {
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}): string | null {
  if (row.usage_perpetual === true) return 'Perpetual';
  const day = (row.usage_end_date || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  return null;
}

/**
 * Expiry view, in-app notices, and the hourly notice pass skip a batch
 * with no end date. That includes perpetual (the date is cleared) and the
 * older whitelist rows whose end date was never set.
 */
export function includedInExpiry(row: {
  usage_end_date?: string | null;
  usage_perpetual?: boolean | null;
}): boolean {
  if (row.usage_perpetual === true) return false;
  return usageEndLabel(row) !== null;
}
