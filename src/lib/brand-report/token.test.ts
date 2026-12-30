import { describe, expect, it } from 'vitest';
import { decideReportAccess, mintReportToken, parseReportPath, reportPath } from '@/lib/brand-report/token';

const token = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const other = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

describe('report tokens', () => {
  it('mints a 32-character hex token', () => {
    const minted = mintReportToken();
    expect(minted).toMatch(/^[a-f0-9]{32}$/);
  });

  it('parses a slug that itself contains hyphens', () => {
    expect(parseReportPath(`galway-bay-apparel-${token}`)).toEqual({ slug: 'galway-bay-apparel', token });
    expect(reportPath('mintier', token)).toBe(`/r/mintier-${token}`);
  });

  it('opens a valid enabled link for the matching brand', () => {
    const decision = decideReportAccess({
      slugToken: `mintier-${token}`,
      link: { brand_id: 'brand-1', token, enabled: true },
      brand: { id: 'brand-1', slug: 'mintier', archived_at: null },
    });
    expect(decision).toEqual({ ok: true, brandId: 'brand-1', slug: 'mintier' });
  });

  it('404s a revoked link', () => {
    const decision = decideReportAccess({
      slugToken: `mintier-${token}`,
      link: { brand_id: 'brand-1', token, enabled: false, revoked_at: '2026-12-30T00:00:00Z' },
      brand: { id: 'brand-1', slug: 'mintier', archived_at: null },
    });
    expect(decision).toEqual({ ok: false, reason: 'revoked' });
  });

  it('404s a rotated token', () => {
    const decision = decideReportAccess({
      slugToken: `mintier-${token}`,
      link: { brand_id: 'brand-1', token: other, enabled: true },
      brand: { id: 'brand-1', slug: 'mintier', archived_at: null },
    });
    expect(decision).toEqual({ ok: false, reason: 'unknown' });
  });

  it('404s a valid token paired with the wrong brand slug', () => {
    const decision = decideReportAccess({
      slugToken: `frtil-${token}`,
      link: { brand_id: 'brand-1', token, enabled: true },
      brand: { id: 'brand-1', slug: 'mintier', archived_at: null },
    });
    expect(decision).toEqual({ ok: false, reason: 'wrong-brand' });
  });
});
