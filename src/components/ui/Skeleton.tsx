/** Charcoal bone on the existing graphite card. No new colors. */
export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-md bg-brand-surface ${className}`} />;
}
