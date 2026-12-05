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
        className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium"
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
          color: selected ? GOLD : '#999',
        }}
      >
        {selected || 'Select Brand'}
        <ChevronDown size={14} />
      </button>
      {open ? (
        <div
          className="absolute right-0 z-30 mt-1 max-h-72 min-w-[200px] overflow-hidden overflow-y-auto rounded-lg"
          style={{
            background: '#141414',
            border: '1px solid rgba(255,255,255,0.1)',
          }}
        >
          {allLabel ? (
            <button
              type="button"
              onClick={() => {
                onChange('all');
                setOpen(false);
              }}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs"
              style={{
                color: value === 'all' ? GOLD : '#CCC',
                background: value === 'all' ? 'rgba(200,184,154,0.08)' : 'transparent',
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
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs"
              style={{
                color: brand.id === value ? GOLD : '#CCC',
                background: brand.id === value ? 'rgba(200,184,154,0.08)' : 'transparent',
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
