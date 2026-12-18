import { describe, expect, it } from 'vitest';
import {
  canSwitchBrand,
  commandEntries,
  connectionDots,
  filterCommands,
  footerSettingsHref,
  groupedNav,
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_EXPANDED_WIDTH,
  sourcesSettingsHref,
  visibleItems,
} from '@/lib/nav-model';

describe('sidebar nav model', () => {
  it('locks the desktop rail to the icon column', () => {
    expect(SIDEBAR_COLLAPSED_WIDTH).toBe(70);
    expect(SIDEBAR_EXPANDED_WIDTH).toBe(300);
  });

  it('keeps admin, founder, and strategist gates', () => {
    const admin = visibleItems('admin').map((item) => item.id);
    const founder = visibleItems('founder').map((item) => item.id);
    const strategist = visibleItems('strategist').map((item) => item.id);

    expect(admin).toContain('queue');
    expect(admin).toContain('team');
    expect(admin).toContain('statistics');
    expect(admin).not.toContain('upload');
    expect(admin).not.toContain('book-a-call');

    expect(founder).toContain('upload');
    expect(founder).toContain('book-a-call');
    expect(founder).toContain('ad-changelog');
    expect(founder).not.toContain('team');
    expect(founder).not.toContain('queue');

    expect(strategist).toContain('upload');
    expect(strategist).toContain('pipeline');
    expect(strategist).not.toContain('ad-changelog');
    expect(strategist).not.toContain('team');
    expect(strategist).not.toContain('statistics');
  });

  it('drops empty sections and keeps the Beta label as the only badge', () => {
    const groups = groupedNav(visibleItems('user'));
    expect(groups).toEqual([]);

    const badges = visibleItems('admin').flatMap((item) => (item.badge ? [item.badge] : []));
    expect(badges).toEqual(['Beta']);
  });

  it('offers brand switching only to admins', () => {
    const brands = [{ id: 'b1', name: 'Mintier' }];
    expect(canSwitchBrand('admin')).toBe(true);
    expect(canSwitchBrand('founder')).toBe(false);
    expect(canSwitchBrand('strategist')).toBe(false);

    const adminEntries = commandEntries(visibleItems('admin'), brands, 'admin');
    const founderEntries = commandEntries(visibleItems('founder'), brands, 'founder');
    expect(adminEntries.some((entry) => entry.kind === 'brand' && entry.brandId === 'b1')).toBe(true);
    expect(founderEntries.some((entry) => entry.kind === 'brand')).toBe(false);
    expect(founderEntries.some((entry) => entry.id === 'team')).toBe(false);
  });

  it('filters the palette by label', () => {
    const entries = commandEntries(visibleItems('founder'), [], 'founder');
    const reach = filterCommands(entries, 'reach');
    expect(reach.map((entry) => entry.label)).toContain('New Reach');
    expect(filterCommands(entries, 'not-a-route')).toEqual([]);
  });

  it('reads connection dots from the brand row and omits Trybe until that read returns', () => {
    expect(connectionDots({
      meta_ad_account_id: ' act_1 ',
      google_ads_customer_id: '',
      shopify_store_domain: null,
      trybeConfigured: null,
    })).toEqual([
      { key: 'meta', label: 'Meta', connected: true },
      { key: 'google', label: 'Google', connected: false },
      { key: 'shopify', label: 'Shopify', connected: false },
    ]);

    expect(connectionDots({ trybeConfigured: true }).some((dot) => dot.key === 'trybe' && dot.connected)).toBe(true);
    expect(connectionDots({ trybeConfigured: false }).find((dot) => dot.key === 'trybe')?.connected).toBe(false);
  });

  it('sends the Connected strip and footer to the settings screen that role can open', () => {
    expect(sourcesSettingsHref('admin', 'brand-1')).toBe('/team#brand-brand-1');
    expect(sourcesSettingsHref('founder', 'brand-1')).toBe('/admin/onboard');
    expect(sourcesSettingsHref('strategist', 'brand-1')).toBeNull();
    expect(footerSettingsHref('admin')).toBe('/team');
    expect(footerSettingsHref('founder')).toBe('/admin/onboard');
    expect(footerSettingsHref('strategist')).toBe('/account');
  });
});
