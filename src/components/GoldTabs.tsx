import type { LucideIcon } from 'lucide-react';
import { pillActive, pillIdle } from '@/components/ui/styles';

export interface GoldTab<T extends string> {
  key: T;
  label: string;
  icon: LucideIcon;
  count?: number;
}

/**
 * Pill tabs shared by Trybe Program and Partnerships.
 * The selected pill is solid gold. The others are hairline outlines.
 */
export default function GoldTabs<T extends string>({
  tabs,
  value,
  onChange,
  ariaLabel,
}: {
  tabs: readonly GoldTab<T>[];
  value: T;
  onChange: (key: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="mb-8 flex flex-wrap gap-2" role="tablist" aria-label={ariaLabel}>
      {tabs.map(({ key, label, icon: Icon, count }) => {
        const selected = value === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(key)}
            className={selected ? pillActive : pillIdle}
          >
            <Icon size={16} aria-hidden />
            {label}
            {typeof count === 'number' ? (
              <span className={`font-mono text-xs tabular-nums ${selected ? 'text-brand-bg/80' : ''}`}>
                {count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
