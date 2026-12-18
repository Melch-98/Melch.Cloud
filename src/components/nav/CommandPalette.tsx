'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { filterCommands, type CommandEntry } from '@/lib/nav-model';

export default function CommandPalette({
  open,
  entries,
  onClose,
  onSelect,
}: {
  open: boolean;
  entries: readonly CommandEntry[];
  onClose: () => void;
  onSelect: (entry: CommandEntry) => void;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const results = useMemo(() => filterCommands(entries, query), [entries, query]);
  const activeIndex = results.length === 0 ? 0 : Math.min(index, results.length - 1);

  useEffect(() => {
    if (!open) return;
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setIndex(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      previous.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setIndex((current) => (results.length === 0 ? 0 : (current + 1) % results.length));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setIndex((current) => (results.length === 0 ? 0 : (current - 1 + results.length) % results.length));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const entry = results[Math.min(index, results.length - 1)];
        if (entry) onSelect(entry);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, results, index, onClose, onSelect]);

  if (!open) return null;

  let lastGroup = '';

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]">
      <button
        type="button"
        aria-label="Close quick jump"
        className="absolute inset-0 bg-brand-overlay-dark"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-[1] flex max-h-[min(32rem,70vh)] w-full max-w-lg flex-col overflow-hidden rounded-panel border border-line bg-brand-bg-secondary shadow-modal"
      >
        <h2 id={titleId} className="sr-only">Quick jump</h2>
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search size={16} className="shrink-0 text-brand-text-secondary" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a page"
            className="h-11 w-full bg-transparent text-sm text-brand-text-primary outline-none placeholder:text-brand-text-secondary"
            aria-autocomplete="list"
            aria-controls="command-results"
          />
          <kbd className="font-mono text-xs text-brand-text-secondary">esc</kbd>
        </div>
        <ul id="command-results" role="listbox" className="min-h-0 flex-1 overflow-y-auto p-2">
          {results.length === 0 ? (
            <li className="px-2 py-6 text-center text-sm text-brand-text-secondary">No matches</li>
          ) : results.map((entry, entryIndex) => {
            const showGroup = entry.group !== lastGroup;
            lastGroup = entry.group;
            const active = entryIndex === activeIndex;
            return (
              <li key={entry.id} role="presentation">
                {showGroup ? (
                  <p className="px-2 pb-1 pt-2 font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">
                    {entry.group}
                  </p>
                ) : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  id={`command-${entry.id}`}
                  onMouseEnter={() => setIndex(entryIndex)}
                  onClick={() => onSelect(entry)}
                  className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm ${
                    active ? 'bg-brand-gold/10 text-brand-gold' : 'text-brand-text-primary'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                  <span className="shrink-0 font-mono text-xs uppercase tracking-[0.12em] text-brand-text-secondary">
                    {entry.hint}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
