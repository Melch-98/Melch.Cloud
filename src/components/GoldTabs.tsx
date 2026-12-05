import type { LucideIcon } from 'lucide-react';

const GOLD = '#C8B89A';
const MUTED = '#666';

export interface GoldTab<T extends string> {
  key: T;
  label: string;
  icon: LucideIcon;
  count?: number;
}

/**
 * The tab bar from /analytics/trybe-program.
 * A count is optional. Trybe leaves it off. Partnerships passes one.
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
    <div
      className="mb-6 flex w-fit flex-wrap gap-1 rounded-xl p-1"
      style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
      role="tablist"
      aria-label={ariaLabel}
    >
      {tabs.map(({ key, label, icon: Icon, count }) => {
        const selected = value === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(key)}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-all"
            style={{
              background: selected ? 'rgba(200,184,154,0.12)' : 'transparent',
              color: selected ? GOLD : MUTED,
            }}
          >
            <Icon size={14} />
            {label}
            {typeof count === 'number' ? (
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: selected ? 'rgba(200,184,154,0.2)' : 'rgba(255,255,255,0.06)',
                  color: selected ? GOLD : MUTED,
                }}
              >
                {count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
