import type { ReactNode } from 'react';
import { pillActive, pillIdle } from './styles';

export default function Pill({
  active = false,
  children,
  onClick,
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
}) {
  const className = active ? pillActive : pillIdle;
  if (!onClick) {
    return <span className={className}>{children}</span>;
  }
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={className}>
      {children}
    </button>
  );
}
