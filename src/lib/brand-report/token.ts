import { randomBytes } from 'node:crypto';
import { REPORT_TOKEN_LENGTH } from '@/lib/brand-report/types';

const TOKEN_RE = new RegExp(`^[a-f0-9]{${REPORT_TOKEN_LENGTH}}$`);

export function mintReportToken(): string {
  return randomBytes(REPORT_TOKEN_LENGTH / 2).toString('hex');
}

export function isReportToken(value: string): boolean {
  return TOKEN_RE.test(value);
}

/** `/r/<brand-slug>-<32 hex chars>`. The slug may itself contain hyphens. */
export function parseReportPath(slugToken: string): { slug: string; token: string } | null {
  const value = (slugToken || '').trim().toLowerCase();
  if (value.length < REPORT_TOKEN_LENGTH + 2) return null;
  const token = value.slice(-REPORT_TOKEN_LENGTH);
  const hyphen = value.charAt(value.length - REPORT_TOKEN_LENGTH - 1);
  if (hyphen !== '-' || !isReportToken(token)) return null;
  const slug = value.slice(0, value.length - REPORT_TOKEN_LENGTH - 1);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return { slug, token };
}

export function reportPath(slug: string, token: string): string {
  return `/r/${slug}-${token}`;
}

export interface ReportLinkRow {
  brand_id: string;
  token: string;
  enabled: boolean;
  revoked_at?: string | null;
}

export interface ReportBrandRow {
  id: string;
  slug: string;
  archived_at: string | null;
}

export type TokenDecision =
  | { ok: true; brandId: string; slug: string }
  | { ok: false; reason: 'malformed' | 'unknown' | 'revoked' | 'wrong-brand' | 'archived' };

/**
 * Decide whether a public path may open a report.
 * A rotated token is unknown. A revoked link is revoked. A valid token with
 * another brand's slug is wrong-brand. Archived brands 404.
 */
export function decideReportAccess(input: {
  slugToken: string;
  link: ReportLinkRow | null;
  brand: ReportBrandRow | null;
}): TokenDecision {
  const parsed = parseReportPath(input.slugToken);
  if (!parsed) return { ok: false, reason: 'malformed' };
  if (!input.link || input.link.token !== parsed.token) return { ok: false, reason: 'unknown' };
  if (!input.link.enabled || input.link.revoked_at) return { ok: false, reason: 'revoked' };
  if (!input.brand || input.brand.id !== input.link.brand_id) return { ok: false, reason: 'unknown' };
  if (input.brand.archived_at) return { ok: false, reason: 'archived' };
  if (input.brand.slug !== parsed.slug) return { ok: false, reason: 'wrong-brand' };
  return { ok: true, brandId: input.brand.id, slug: input.brand.slug };
}
