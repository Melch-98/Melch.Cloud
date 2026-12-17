import type { ReactNode } from 'react';
import { MelchMonogram, MelchWordmark } from './BrandMark';

/**
 * Login and set-password shell.
 * Diagonal tile sits on the ground. Copy sits on the graphite card, not on the texture.
 * One cream rule along the bottom edge of the card.
 */
export default function AuthFrame({
  eyebrow,
  children,
}: {
  eyebrow: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-canvas relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="relative z-[1] w-full max-w-md overflow-hidden rounded-xl border border-line bg-surface-raised p-8 shadow-modal sm:p-10">
        <div className="mb-8 flex flex-col items-center text-center">
          <MelchMonogram size={56} />
          <h1 className="mt-5">
            <MelchWordmark width={240} />
          </h1>
          <p className="mt-4 font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">
            {eyebrow}
          </p>
        </div>
        {children}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-brand-gold" aria-hidden="true" />
      </div>
    </div>
  );
}
