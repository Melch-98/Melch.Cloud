/**
 * Outlined melch.cloud marks from the v2 brand kit.
 * Place the files. Do not retype the wordmark.
 * The wordmark stays at least 180px wide so "Creative Hub" still reads.
 */

export function MelchMonogram({
  size = 32,
  className = '',
  labelled = false,
}: {
  size?: number;
  className?: string;
  /** Set when this monogram is the only name on screen. */
  labelled?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/melch-monogram-dark.svg"
      alt={labelled ? 'melch.cloud' : ''}
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
    />
  );
}

export function MelchWordmark({
  width,
  className = '',
}: {
  width: number;
  className?: string;
}) {
  const height = Math.round((width * 1536) / 5909);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/melch-cloud-wordmark-dark.svg"
      alt="melch.cloud"
      width={width}
      height={height}
      className={className}
    />
  );
}
