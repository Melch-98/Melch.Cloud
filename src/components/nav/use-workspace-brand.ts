'use client';

import { useEffect, useRef } from 'react';
import { BRAND_CHANGE_EVENT } from '@/lib/selected-brand';

/**
 * Apply a workspace brand chosen in the shell.
 * The listener only accepts ids this page already loaded, so a locked
 * brand list cannot be widened from the event.
 */
export function useWorkspaceBrand(allowedIds: readonly string[], onSelect: (id: string) => void) {
  const allowed = useRef(allowedIds);
  allowed.current = allowedIds;
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    const onChange = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (typeof id === 'string' && allowed.current.includes(id)) select.current(id);
    };
    window.addEventListener(BRAND_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(BRAND_CHANGE_EVENT, onChange);
  }, []);
}
