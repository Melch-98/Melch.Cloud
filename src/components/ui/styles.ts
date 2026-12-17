/** Shared surface, pill, and button classes. Gold stays the brand accent. */

export const panelClass =
  'rounded-[10px] border border-line bg-surface-raised/80';

export const panelHoverClass =
  'transition duration-200 hover:-translate-y-px hover:border-line-hover';

export const pillActive =
  'inline-flex items-center gap-2 rounded-full bg-brand-gold px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-brand-bg transition-colors';

export const pillIdle =
  'inline-flex items-center gap-2 rounded-full border border-brand-gold/50 bg-transparent px-4 py-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-brand-gold transition-colors hover:bg-brand-gold/10';

export const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-line-strong bg-transparent px-4 py-2 text-sm font-semibold text-brand-gold transition-colors hover:border-line-hover hover:bg-white/[0.03] disabled:cursor-not-allowed disabled:opacity-50';

export const buttonSolidClass =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-brand-gold px-4 py-2 text-sm font-semibold text-brand-bg transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';
