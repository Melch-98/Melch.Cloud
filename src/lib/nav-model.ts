import { PARTNERSHIP_NAV_CHILDREN, PARTNERSHIP_NAV_ROLES } from '@/lib/partnerships';

export type NavSectionId = 'home' | 'creative' | 'performance' | 'workspace';

/** Desktop sidebar box. Collapse does not animate width. */
export const SIDEBAR_EXPANDED_WIDTH = 300;
export const SIDEBAR_COLLAPSED_WIDTH = 70;

export const NAV_SECTIONS: readonly { id: NavSectionId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'creative', label: 'Creative' },
  { id: 'performance', label: 'Performance' },
  { id: 'workspace', label: 'Workspace' },
];

const ROLES = ['admin', 'strategist', 'founder'] as const;
const PERFORMANCE_ROLES = ['admin', 'founder', 'strategist'] as const;

export const BOOK_A_CALL_HREF =
  'https://calendar.proton.me/bookings#v8kOqlT5iUURM7eCJ6GVXS7AMsKxa0ly4VwimFden-M=';

export interface NavChildDef {
  id: string;
  label: string;
  href: string;
  roles?: readonly string[];
}

export interface NavItemDef {
  id: string;
  label: string;
  href: string;
  section: NavSectionId;
  roles?: readonly string[];
  /** Product label already on the item. Not a live count. */
  badge?: string;
  external?: boolean;
  children?: readonly NavChildDef[];
}

/**
 * Same destinations and role gates as the previous sidebar.
 * Sections are layout only.
 */
export const NAV_ITEMS: readonly NavItemDef[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    href: '/dashboard',
    section: 'home',
    roles: ROLES,
  },
  {
    id: 'upload',
    label: 'Upload',
    href: '/upload',
    section: 'creative',
    roles: ['strategist', 'founder'],
  },
  {
    id: 'pipeline',
    label: 'Pipeline',
    href: '/submissions',
    section: 'creative',
    roles: ['strategist', 'founder'],
  },
  {
    id: 'partnerships',
    label: 'Partnerships',
    href: '/partnerships',
    section: 'creative',
    roles: PARTNERSHIP_NAV_ROLES,
    children: [
      {
        id: 'partnerships-new',
        label: PARTNERSHIP_NAV_CHILDREN[0].label,
        href: PARTNERSHIP_NAV_CHILDREN[0].href,
        roles: PARTNERSHIP_NAV_ROLES,
      },
      {
        id: 'partnerships-tracker',
        label: PARTNERSHIP_NAV_CHILDREN[1].label,
        href: PARTNERSHIP_NAV_CHILDREN[1].href,
        roles: PARTNERSHIP_NAV_ROLES,
      },
    ],
  },
  {
    id: 'queue',
    label: 'Creative Queue',
    href: '/admin',
    section: 'creative',
    roles: ['admin'],
  },
  {
    id: 'performance',
    label: 'Performance',
    href: '/analytics/campaigns',
    section: 'performance',
    roles: PERFORMANCE_ROLES,
    children: [
      {
        id: 'campaigns',
        label: 'Campaigns',
        href: '/analytics/campaigns',
        roles: PERFORMANCE_ROLES,
      },
      {
        id: 'reach',
        label: 'New Reach',
        href: '/analytics/reach',
        roles: PERFORMANCE_ROLES,
      },
    ],
  },
  {
    id: 'creative-analytics',
    label: 'Creative Analytics',
    href: '/analytics',
    section: 'performance',
    roles: ROLES,
    badge: 'Beta',
    children: [
      { id: 'top-creatives', label: 'Top Creatives', href: '/analytics' },
      { id: 'copy-analysis', label: 'Copy Analysis', href: '/analytics/copy-analysis' },
      {
        id: 'funnel-viewer',
        label: 'Funnel Viewer',
        href: '/analytics/funnel-viewer',
        roles: ROLES,
      },
      {
        id: 'trybe-program',
        label: 'Trybe Program',
        href: '/analytics/trybe-program',
        roles: ROLES,
      },
    ],
  },
  {
    id: 'ad-changelog',
    label: 'Ad Changelog',
    href: '/ad-changelog',
    section: 'performance',
    roles: ['admin', 'founder'],
  },
  {
    id: 'statistics',
    label: 'Statistics',
    href: '/stats',
    section: 'performance',
    roles: ['admin'],
  },
  {
    id: 'team',
    label: 'Team',
    href: '/team',
    section: 'workspace',
    roles: ['admin'],
  },
  {
    id: 'book-a-call',
    label: 'Book a Call',
    href: BOOK_A_CALL_HREF,
    section: 'workspace',
    roles: ['founder', 'strategist'],
    external: true,
  },
  {
    id: 'releases',
    label: 'Releases',
    href: '/releases',
    section: 'workspace',
    roles: ROLES,
  },
  {
    id: 'feature-requests',
    label: 'Feature Requests',
    href: '/feature-requests',
    section: 'workspace',
    roles: ROLES,
  },
  {
    id: 'account',
    label: 'Account',
    href: '/account',
    section: 'workspace',
    roles: ROLES,
  },
];

export interface VisibleChild {
  id: string;
  label: string;
  href: string;
}

export interface VisibleItem {
  id: string;
  label: string;
  href: string;
  section: NavSectionId;
  badge?: string;
  external?: boolean;
  children: VisibleChild[];
}

export function roleCanSee(roles: readonly string[] | undefined, role: string | null): boolean {
  if (!roles || roles.length === 0) return true;
  return !!role && roles.includes(role);
}

export function visibleItems(role: string | null, items: readonly NavItemDef[] = NAV_ITEMS): VisibleItem[] {
  const visible: VisibleItem[] = [];
  for (const item of items) {
    if (!roleCanSee(item.roles, role)) continue;
    const children: VisibleChild[] = [];
    for (const child of item.children || []) {
      if (!roleCanSee(child.roles, role)) continue;
      children.push({ id: child.id, label: child.label, href: child.href });
    }
    visible.push({
      id: item.id,
      label: item.label,
      href: item.href,
      section: item.section,
      badge: item.badge,
      external: item.external,
      children,
    });
  }
  return visible;
}

export function groupedNav(items: readonly VisibleItem[]) {
  const groups: { id: NavSectionId; label: string; items: VisibleItem[] }[] = [];
  for (const section of NAV_SECTIONS) {
    const sectionItems = items.filter((item) => item.section === section.id);
    if (sectionItems.length === 0) continue;
    groups.push({ id: section.id, label: section.label, items: sectionItems });
  }
  return groups;
}

/** Team workspace switching stays admin-only. Clients stay on their brand. */
export function canSwitchBrand(role: string | null): boolean {
  return role === 'admin';
}

export interface CommandEntry {
  id: string;
  group: 'Jump' | 'Brands';
  label: string;
  hint: string;
  kind: 'route' | 'brand';
  href?: string;
  external?: boolean;
  brandId?: string;
}

const SECTION_LABEL = new Map(NAV_SECTIONS.map((section) => [section.id, section.label]));

export function commandEntries(
  items: readonly VisibleItem[],
  brands: readonly { id: string; name: string }[],
  role: string | null,
): CommandEntry[] {
  const entries: CommandEntry[] = [];
  for (const item of items) {
    const section = SECTION_LABEL.get(item.section) || '';
    entries.push({
      id: item.id,
      group: 'Jump',
      label: item.label,
      hint: section,
      kind: 'route',
      href: item.href,
      external: item.external,
    });
    for (const child of item.children) {
      entries.push({
        id: child.id,
        group: 'Jump',
        label: child.label,
        hint: section === item.label ? section : `${section} · ${item.label}`,
        kind: 'route',
        href: child.href,
      });
    }
  }
  if (canSwitchBrand(role)) {
    for (const brand of brands) {
      entries.push({
        id: `brand:${brand.id}`,
        group: 'Brands',
        label: brand.name,
        hint: 'Switch brand',
        kind: 'brand',
        brandId: brand.id,
      });
    }
  }
  return entries;
}

export function filterCommands(entries: readonly CommandEntry[], query: string): CommandEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...entries];
  return entries.filter((entry) =>
    `${entry.label} ${entry.hint}`.toLowerCase().includes(needle),
  );
}

export interface ShellBrandConnections {
  meta_ad_account_id?: string | null;
  google_ads_customer_id?: string | null;
  shopify_store_domain?: string | null;
  /** `null` means the Trybe read has not resolved. The dot is omitted. */
  trybeConfigured?: boolean | null;
}

export interface SourceDot {
  key: 'meta' | 'google' | 'shopify' | 'trybe';
  label: string;
  connected: boolean;
}

function filled(value: string | null | undefined): boolean {
  return !!value && value.trim().length > 0;
}

/** Dots from columns already on the brand row, plus Trybe `configured` when that read returned. */
export function connectionDots(brand: ShellBrandConnections): SourceDot[] {
  const dots: SourceDot[] = [
    { key: 'meta', label: 'Meta', connected: filled(brand.meta_ad_account_id) },
    { key: 'google', label: 'Google', connected: filled(brand.google_ads_customer_id) },
    { key: 'shopify', label: 'Shopify', connected: filled(brand.shopify_store_domain) },
  ];
  if (typeof brand.trybeConfigured === 'boolean') {
    dots.push({ key: 'trybe', label: 'Trybe', connected: brand.trybeConfigured });
  }
  return dots;
}

/** Where the Connected strip sends this role. Strategists have no setup screen. */
export function sourcesSettingsHref(role: string | null, brandId: string | null): string | null {
  if (role === 'admin') return brandId ? `/team#brand-${brandId}` : '/team';
  if (role === 'founder') return '/admin/onboard';
  return null;
}

export function footerSettingsHref(role: string | null): string | null {
  if (role === 'admin') return '/team';
  if (role === 'founder') return '/admin/onboard';
  if (role === 'strategist') return '/account';
  return null;
}
