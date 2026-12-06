'use client';

import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

const GOLD = '#C8B89A';

export interface BrandMenuOption {
  id: string;
  name: string;
}

/**
 * The brand dropdown from /analytics/trybe-program.
 * `allLabel` adds an All brands row. Trybe leaves it off.
 */
export default function BrandMenu({
  brands,
  value,
  onChange,
  allLabel,
}: {
  brands: readonly BrandMenuOption[];
  value: string;
  onChange: (id: string) => void;
  allLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = value === 'all' && allLabel
    ? allLabel
    : brands.find((brand) => brand.id === value)?.name;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-full border border-line-strong bg-transparent px-4 py-2 text-sm font-semibold text-brand-gold transition-colors hover:border-line-hover"
      >
        {selected || 'Select Brand'}
        <ChevronDown size={14} />
      </button>
      {open ? (
        <div
          className="absolute right-0 z-30 mt-2 max-h-72 min-w-[220px] overflow-hidden overflow-y-auto rounded-[10px] border border-line bg-surface-overlay shadow-none"
        >
          {allLabel ? (
            <button
              type="button"
              onClick={() => {
                onChange('all');
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm"
              style={{
                color: value === 'all' ? GOLD : '#F5F5F8',
                background: value === 'all' ? 'rgba(200,184,154,0.10)' : 'transparent',
              }}
            >
              {allLabel}
              {value === 'all' ? <Check size={14} style={{ color: GOLD }} /> : null}
            </button>
          ) : null}
          {brands.map((brand) => (
            <button
              key={brand.id}
              type="button"
              onClick={() => {
                onChange(brand.id);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm"
              style={{
                color: brand.id === value ? GOLD : '#F5F5F8',
                background: brand.id === value ? 'rgba(200,184,154,0.10)' : 'transparent',
              }}
            >
              {brand.name}
              {brand.id === value ? <Check size={14} style={{ color: GOLD }} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
