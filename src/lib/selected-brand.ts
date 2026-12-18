/** Shared with the page brand pickers. Do not rename. */
export const SELECTED_BRAND_KEY = 'melch_selected_brand';

/** Desktop sidebar rail. `'1'` collapsed, `'0'` expanded. */
export const SIDEBAR_COLLAPSED_KEY = 'melch.sidebar.collapsed';

export const BRAND_CHANGE_EVENT = 'melch-brand-change';

export function readSelectedBrand(): string | null {
  try {
    return localStorage.getItem(SELECTED_BRAND_KEY);
  } catch {
    return null;
  }
}

export function writeSelectedBrand(id: string) {
  try {
    localStorage.setItem(SELECTED_BRAND_KEY, id);
  } catch {
    /* storage off */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BRAND_CHANGE_EVENT, { detail: id }));
  }
}

export function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSidebarCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    /* storage off */
  }
}
