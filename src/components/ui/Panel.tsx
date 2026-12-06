import type { ReactNode } from 'react';
import { panelClass, panelHoverClass } from './styles';

export default function Panel({
  children,
  className = '',
  hover = false,
}: {
  children: ReactNode;
  className?: string;
  hover?: boolean;
}) {
  return (
    <div className={`${panelClass} ${hover ? panelHoverClass : ''} ${className}`}>
      {children}
    </div>
  );
}
