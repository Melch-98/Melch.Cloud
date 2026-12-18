import { describe, expect, it } from 'vitest';
import { freshnessLabel } from '@/lib/freshness';

const NOW = Date.parse('2026-12-18T15:00:00.000Z');

describe('freshness label', () => {
  it('stays relative through 7 days', () => {
    expect(freshnessLabel(new Date(NOW - 20_000).toISOString(), NOW)).toBe('just now');
    expect(freshnessLabel(new Date(NOW - 5 * 60_000).toISOString(), NOW)).toBe('5m ago');
    expect(freshnessLabel(new Date(NOW - 3 * 60 * 60_000).toISOString(), NOW)).toBe('3h ago');
    expect(freshnessLabel(new Date(NOW - 7 * 24 * 60 * 60_000).toISOString(), NOW)).toBe('7d ago');
  });

  it('switches to an absolute date after 7 days', () => {
    const eight = new Date(NOW - 8 * 24 * 60 * 60_000);
    const old = new Date(NOW - 340 * 24 * 60 * 60_000);
    const format = (date: Date) => new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
    expect(freshnessLabel(eight.toISOString(), NOW)).toBe(format(eight));
    expect(freshnessLabel(old.toISOString(), NOW)).toBe(format(old));
    expect(freshnessLabel(old.toISOString(), NOW)).not.toContain('ago');
  });

  it('returns nothing for a value that is not a date', () => {
    expect(freshnessLabel('not-a-date', NOW)).toBe('');
  });
});
