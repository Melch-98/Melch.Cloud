import { describe, expect, it } from 'vitest';
import {
  badgeFromHealth,
  badgeLabel,
  dropboxBadge,
  filled,
  integrationCards,
  shopifyBadge,
  trybeBadge,
  type HealthChip,
} from '@/lib/brand-integrations';

const NOW = Date.parse('2026-12-20T15:00:00.000Z');

const green = (key: string, detail: string): HealthChip => ({
  key,
  label: key,
  status: 'green',
  detail,
});

describe('brand integration status', () => {
  it('treats blank ids as empty', () => {
    expect(filled('  ')).toBe(false);
    expect(filled(null)).toBe(false);
    expect(filled('act_1')).toBe(true);
  });

  it('maps a missing account to Not connected even when health is red', () => {
    expect(badgeFromHealth(false, { key: 'meta', label: 'Meta', status: 'red', detail: 'No ad account ID' })).toBe('not_connected');
    expect(badgeLabel('not_connected')).toBe('Not connected');
  });

  it('maps a configured source with a yellow or red chip to Error', () => {
    expect(badgeFromHealth(true, { key: 'meta', label: 'Meta', status: 'yellow', detail: 'expires in 7d' })).toBe('error');
    expect(badgeFromHealth(true, { key: 'google', label: 'Google', status: 'red', detail: 'token missing' })).toBe('error');
    expect(badgeFromHealth(true, green('meta', 'Ad account + token healthy'))).toBe('connected');
    expect(badgeLabel('error')).toBe('Error');
    expect(badgeLabel('connected')).toBe('Connected');
  });

  it('reads Shopify from the store domain the Connected strip already uses', () => {
    expect(shopifyBadge('mintier.myshopify.com')).toBe('connected');
    expect(shopifyBadge('')).toBe('not_connected');
    expect(shopifyBadge(null)).toBe('not_connected');
  });

  it('maps Dropbox chips without treating a missing folder as a hard error', () => {
    expect(dropboxBadge({ key: 'dropbox', label: 'Dropbox', status: 'green', detail: 'Connected · /Mintier' }, '/Mintier')).toBe('connected');
    expect(dropboxBadge({ key: 'dropbox', label: 'Dropbox', status: 'yellow', detail: 'App connected — brand folder path missing' }, null)).toBe('error');
    expect(dropboxBadge({ key: 'dropbox', label: 'Dropbox', status: 'red', detail: 'App not connected; no brand folder' }, null)).toBe('not_connected');
    expect(dropboxBadge(undefined, '/Mintier')).toBe('connected');
  });

  it('maps Trybe from configured and load errors', () => {
    expect(trybeBadge(null)).toBe('not_connected');
    expect(trybeBadge({ configured: true, api_key_masked: 'tk_live…abcd', program_name: 'Core', updated_at: null, loadError: null })).toBe('connected');
    expect(trybeBadge({ configured: false, api_key_masked: null, program_name: null, updated_at: null, loadError: null })).toBe('not_connected');
    expect(trybeBadge({ configured: false, api_key_masked: null, program_name: null, updated_at: null, loadError: 'Could not load Trybe' })).toBe('error');
  });

  it('builds five cards with freshness on changelog and Trybe timestamps', () => {
    const cards = integrationCards({
      brand: {
        meta_ad_account_id: 'act_123',
        google_ads_customer_id: '1234567890',
        shopify_store_domain: 'mintier.myshopify.com',
        dropbox_folder_path: '/Mintier',
      },
      chips: [
        green('meta', 'Ad account + token healthy'),
        green('google', 'Customer ID + Pipeboard token configured'),
        green('dropbox', 'Connected · /Mintier'),
      ],
      trybe: {
        configured: true,
        api_key_masked: 'tk_live…abcd',
        program_name: 'Core',
        updated_at: new Date(NOW - 2 * 60 * 60_000).toISOString(),
        loadError: null,
      },
      sync: {
        meta: { last_success_at: new Date(NOW - 3 * 60 * 60_000).toISOString(), last_error: null },
        google: { last_success_at: new Date(NOW - 26 * 60 * 60_000).toISOString(), last_error: null },
      },
      now: NOW,
    });

    expect(cards.map((card) => card.key)).toEqual(['meta', 'google', 'shopify', 'trybe', 'dropbox']);
    expect(cards[0]).toMatchObject({ badge: 'connected', badgeLabel: 'Connected' });
    expect(cards[0].summary).toContain('act_123');
    expect(cards[0].summary).toContain('Changelog synced 3h ago');
    expect(cards[1].summary).toContain('Changelog synced 1d ago');
    expect(cards[2]).toMatchObject({ badge: 'connected', summary: 'mintier.myshopify.com' });
    expect(cards[3].summary).toContain('Saved 2h ago');
    expect(cards[4].summary).toContain('/Mintier');
  });

  it('keeps Shopify read-only copy when the domain is missing, and flags a failed health check', () => {
    const cards = integrationCards({
      brand: {
        meta_ad_account_id: 'act_123',
        google_ads_customer_id: null,
        shopify_store_domain: null,
        dropbox_folder_path: null,
      },
      healthFailed: true,
      trybe: { configured: false, api_key_masked: null, program_name: null, updated_at: null, loadError: null },
      now: NOW,
    });

    expect(cards[0]).toMatchObject({ badge: 'error', summary: 'Health check failed' });
    expect(cards[1]).toMatchObject({ badge: 'not_connected', summary: 'Add a Google Ads customer ID' });
    expect(cards[2]).toMatchObject({ badge: 'not_connected', summary: 'No store domain on this brand' });
    expect(cards[3]).toMatchObject({ badge: 'not_connected', summary: 'Add a Trybe API key' });
    expect(cards[4].badge).toBe('not_connected');
  });
});
