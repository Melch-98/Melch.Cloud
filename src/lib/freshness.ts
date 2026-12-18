const absoluteDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/**
 * Relative age through 7 days ("7d ago").
 * Older than that, an absolute date. "340d ago" is not a useful label.
 */
export function freshnessLabel(dateStr: string, now = Date.now()): string {
  const then = new Date(dateStr).getTime();
  if (!Number.isFinite(then)) return '';
  const diffMs = now - then;
  if (diffMs < 60_000) return 'just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days > 7) return absoluteDate.format(new Date(then));
  return `${days}d ago`;
}
