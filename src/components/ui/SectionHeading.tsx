import type { ReactNode } from 'react';

/**
 * Numbered mono eyebrow plus a tight sans title with an italic serif accent.
 * `accent` is the gold phrase, rendered as "Title, *accent*".
 */
export default function SectionHeading({
  index,
  eyebrow,
  title,
  accent,
  lede,
  as = 'h2',
}: {
  index?: string;
  eyebrow: string;
  title: string;
  accent?: string;
  lede?: ReactNode;
  as?: 'h1' | 'h2';
}) {
  const Title = as;
  const label = index ? `${index}  ·  ${eyebrow}` : eyebrow;
  return (
    <header className="max-w-3xl">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-brand-text-secondary">{label}</p>
      <Title className="mt-3 text-4xl font-semibold tracking-tight text-brand-text-primary md:text-5xl">
        {title}
        {accent ? (
          <>
            {', '}
            <span className="font-serif text-[1.02em] font-normal italic text-brand-gold">{accent}</span>
          </>
        ) : null}
      </Title>
      {lede ? <div className="mt-4 text-sm leading-relaxed text-brand-text-secondary">{lede}</div> : null}
    </header>
  );
}
