import { batchKindBadges, batchKindLabel, type BatchKind } from '@/lib/partnerships';

const KIND_STYLE: Record<BatchKind, { color: string; backgroundColor: string }> = {
  partnership: { color: '#C8B89A', backgroundColor: 'rgba(200,184,154,0.15)' },
  carousel: { color: '#9AADCC', backgroundColor: 'rgba(154,173,204,0.15)' },
  flexible: { color: '#9AC8A7', backgroundColor: 'rgba(154,200,167,0.12)' },
};

/** Carousel, Flexible, and Partnership as separate chips. Partnership does not replace a structure chip. */
export default function BatchKindBadges({
  isCarousel,
  isFlexible,
  isPartnership,
}: {
  isCarousel?: boolean;
  isFlexible?: boolean;
  isPartnership?: boolean;
}) {
  const badges = batchKindBadges({
    is_carousel: isCarousel,
    is_flexible: isFlexible,
    is_whitelist: isPartnership,
  });
  if (badges.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {badges.map((kind) => (
        <span
          key={kind}
          className="rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wider"
          style={KIND_STYLE[kind]}
        >
          {batchKindLabel(kind)}
        </span>
      ))}
    </span>
  );
}
