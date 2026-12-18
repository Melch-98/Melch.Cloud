'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Handshake,
  Home,
  LayoutDashboard,
  Lightbulb,
  LineChart,
  LogOut,
  Menu,
  Orbit,
  Rocket,
  Search,
  Settings,
  Sparkles,
  TrendingUp,
  Trophy,
  Type,
  Upload,
  UserCircle,
  Users,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import CommandPalette from '@/components/nav/CommandPalette';
import { MelchMonogram, MelchWordmark } from '@/components/ui/BrandMark';
import {
  canSwitchBrand,
  commandEntries,
  connectionDots,
  footerSettingsHref,
  groupedNav,
  NAV_ITEMS,
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_EXPANDED_WIDTH,
  sourcesSettingsHref,
  visibleItems,
  type CommandEntry,
  type VisibleItem,
} from '@/lib/nav-model';
import {
  BRAND_CHANGE_EVENT,
  readSelectedBrand,
  readSidebarCollapsed,
  writeSelectedBrand,
  writeSidebarCollapsed,
} from '@/lib/selected-brand';
import { createClient } from '@/lib/supabase';

const ICONS: Record<string, LucideIcon> = {
  dashboard: Home,
  upload: Upload,
  pipeline: GitBranch,
  partnerships: Handshake,
  'partnerships-new': Upload,
  'partnerships-tracker': CalendarClock,
  queue: LayoutDashboard,
  performance: TrendingUp,
  campaigns: Activity,
  reach: LineChart,
  'creative-analytics': Sparkles,
  'top-creatives': Sparkles,
  'copy-analysis': Type,
  'funnel-viewer': Orbit,
  'trybe-program': Trophy,
  'ad-changelog': Activity,
  statistics: BarChart3,
  team: Users,
  'book-a-call': Video,
  releases: Rocket,
  'feature-requests': Lightbulb,
  account: UserCircle,
};

interface ShellBrand {
  id: string;
  name: string;
  website_url: string | null;
  meta_ad_account_id: string | null;
  google_ads_customer_id: string | null;
  shopify_store_domain: string | null;
}

const BRAND_COLUMNS = 'id, name, website_url, meta_ad_account_id, google_ads_customer_id, shopify_store_domain';

function faviconUrl(website: string | null): string | null {
  if (!website) return null;
  try {
    const hostname = new URL(website.startsWith('http') ? website : `https://${website}`).hostname;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;
  } catch {
    return null;
  }
}

function roleLabel(role: string | null): string {
  if (role === 'admin') return 'Admin';
  if (role === 'strategist') return 'Strategist';
  if (role === 'founder') return 'Founder';
  if (role === 'user') return 'User';
  return '';
}

function emailInitials(email: string | null): string {
  const local = email?.split('@')[0] || '';
  const parts = local.split(/[._-]+/).filter(Boolean);
  const letters = parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}` : local.slice(0, 2);
  return letters.toUpperCase() || 'MC';
}

function brandInitials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}` : name.slice(0, 2);
  return letters.toUpperCase() || 'MC';
}

function BrandGlyph({ name, website, size = 20 }: { name: string; website: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  const src = faviconUrl(website);
  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className="rounded-md object-cover"
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      className="grid shrink-0 place-items-center rounded-md bg-brand-surface font-mono text-xs text-brand-gold"
      style={{ width: size, height: size }}
    >
      {brandInitials(name)}
    </span>
  );
}

function RailTip({ label, enabled, children }: { label: string; enabled: boolean; children: ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  if (!enabled) return <>{children}</>;
  const show = (target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    setPos({ top: rect.top + rect.height / 2, left: rect.right + 8 });
  };
  return (
    <div
      className="relative w-full"
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setPos(null)}
      onFocus={(event) => show(event.currentTarget)}
      onBlur={() => setPos(null)}
    >
      {children}
      {pos ? (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[80] -translate-y-1/2 whitespace-nowrap rounded-md border border-line bg-brand-bg-secondary px-2 py-1 font-mono text-xs text-brand-text-primary shadow-popover"
          style={{ top: pos.top, left: pos.left }}
        >
          {label}
        </div>
      ) : null}
    </div>
  );
}

function BrandSwitcher({
  brands,
  active,
  canSwitch,
  onSelect,
}: {
  brands: readonly ShellBrand[];
  active: ShellBrand | null;
  canSwitch: boolean;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!active) return null;

  const chip = (
    <>
      <BrandGlyph name={active.name} website={active.website_url} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-brand-text-primary">{active.name}</span>
    </>
  );

  if (!canSwitch) {
    return (
      <div className="flex h-8 items-center gap-2 rounded-md px-1.5" title={active.name}>
        {chip}
      </div>
    );
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 w-full items-center gap-2 rounded-md px-1.5 text-left hover:bg-white/[0.04]"
      >
        {chip}
        <ChevronDown size={14} className="shrink-0 text-brand-text-secondary" aria-hidden />
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-panel border border-line bg-brand-bg-secondary py-1 shadow-popover"
        >
          {brands.map((brand) => {
            const selected = brand.id === active.id;
            return (
              <li key={brand.id} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onSelect(brand.id);
                    setOpen(false);
                  }}
                  className={`flex h-8 w-full items-center gap-2 px-2 text-left text-sm ${
                    selected ? 'bg-brand-gold/10 text-brand-gold' : 'text-brand-text-primary hover:bg-white/[0.04]'
                  }`}
                >
                  <BrandGlyph name={brand.name} website={brand.website_url} size={16} />
                  <span className="min-w-0 flex-1 truncate">{brand.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function ConnectedStrip({
  role,
  brand,
  trybeConfigured,
}: {
  role: string | null;
  brand: ShellBrand;
  trybeConfigured: boolean | null;
}) {
  const dots = connectionDots({ ...brand, trybeConfigured });
  const href = sourcesSettingsHref(role, brand.id);
  const body = (
    <>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">Connected</p>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {dots.map((dot) => (
          <li key={dot.key} className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.12em] text-brand-text-secondary">
            <span className={`h-1.5 w-1.5 rounded-full ${dot.connected ? 'bg-chart-sage' : 'bg-white/25'}`} />
            {dot.label}
          </li>
        ))}
      </ul>
    </>
  );
  if (!href) return <div className="px-3 py-3">{body}</div>;
  return (
    <Link href={href} className="block px-3 py-3 hover:bg-white/[0.03]">
      {body}
    </Link>
  );
}

function rowClass(active: boolean): string {
  return `group flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm transition-colors ${
    active
      ? 'bg-brand-gold/10 text-brand-gold'
      : 'text-brand-text-secondary hover:bg-white/[0.04] hover:text-brand-text-primary'
  }`;
}

function SidebarBody({
  mobile,
  collapsed,
  items,
  pathname,
  expandedParents,
  onToggle,
  onNavigate,
  onOpenPalette,
  onCollapse,
  brands,
  activeBrand,
  switchable,
  onBrand,
  trybeConfigured,
  role,
  email,
  onSignOut,
}: {
  mobile: boolean;
  collapsed: boolean;
  items: readonly VisibleItem[];
  pathname: string;
  expandedParents: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onNavigate: () => void;
  onOpenPalette: () => void;
  onCollapse: () => void;
  brands: readonly ShellBrand[];
  activeBrand: ShellBrand | null;
  switchable: boolean;
  onBrand: (id: string) => void;
  trybeConfigured: boolean | null;
  role: string | null;
  email: string | null;
  onSignOut: () => void;
}) {
  const rail = collapsed && !mobile;
  const groups = groupedNav(items);
  const settingsHref = footerSettingsHref(role);
  const settingsLabel = role === 'admin' ? 'Team' : role === 'founder' ? 'Brand setup' : 'Account';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={`shrink-0 border-b border-line ${rail ? 'flex flex-col items-center gap-2 px-2 py-3' : 'px-3 py-3'}`}>
        <div className={`flex items-center gap-2 ${rail ? 'justify-center' : ''}`}>
          <MelchMonogram size={32} labelled={rail} />
          {rail ? null : <MelchWordmark width={180} className="h-auto w-[180px] shrink-0" />}
          {rail ? null : (
            <div className="ml-auto flex items-center">
              {mobile ? (
                <button type="button" onClick={onNavigate} aria-label="Close menu" className="grid h-8 w-8 place-items-center rounded-md text-brand-text-secondary hover:bg-white/[0.04] hover:text-brand-text-primary">
                  <X size={16} />
                </button>
              ) : (
                <button type="button" onClick={onCollapse} aria-label="Collapse sidebar" className="grid h-8 w-8 place-items-center rounded-md text-brand-text-secondary hover:bg-white/[0.04] hover:text-brand-text-primary">
                  <ChevronLeft size={16} />
                </button>
              )}
            </div>
          )}
        </div>
        {rail ? (
          <>
            <RailTip label="Search" enabled>
              <button type="button" onClick={onOpenPalette} aria-label="Search" title="Search" className="grid h-8 w-8 place-items-center rounded-md text-brand-text-secondary hover:bg-white/[0.04] hover:text-brand-gold">
                <Search size={16} />
              </button>
            </RailTip>
            <RailTip label="Expand sidebar" enabled>
              <button type="button" onClick={onCollapse} aria-label="Expand sidebar" title="Expand sidebar" className="grid h-8 w-8 place-items-center rounded-md text-brand-text-secondary hover:bg-white/[0.04] hover:text-brand-text-primary">
                <ChevronRight size={16} />
              </button>
            </RailTip>
          </>
        ) : (
          <>
            {activeBrand ? (
              <div className="mt-3">
                <BrandSwitcher brands={brands} active={activeBrand} canSwitch={switchable} onSelect={onBrand} />
              </div>
            ) : null}
            <button
              type="button"
              onClick={onOpenPalette}
              className="mt-2 flex h-8 w-full items-center gap-2 rounded-md border border-line bg-brand-surface px-2 text-left text-sm text-brand-text-secondary hover:border-line-strong"
            >
              <Search size={14} aria-hidden />
              <span className="flex-1">Jump to</span>
              <kbd className="font-mono text-xs">⌘K</kbd>
            </button>
          </>
        )}
      </div>

      <nav aria-label="Primary" className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {groups.map((group, groupIndex) => (
          <div key={group.id} className={groupIndex === 0 ? undefined : 'mt-3 border-t border-line pt-3'}>
            {rail ? null : (
              <p className="px-2 pb-1 font-mono text-xs uppercase tracking-[0.14em] text-brand-text-secondary">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICONS[item.id] || LayoutDashboard;
                const childActive = item.children.some((child) => child.href === pathname);
                const expanded = expandedParents.has(item.id);
                const selfActive = item.children.length === 0 && pathname === item.href;
                const parentPill = selfActive || (childActive && (!expanded || rail));
                const parentTone = parentPill || childActive;

                return (
                  <li key={item.id}>
                    {item.children.length > 0 ? (
                      <RailTip label={item.label} enabled={rail}>
                        <button
                          type="button"
                          title={rail ? item.label : undefined}
                          aria-expanded={expanded}
                          onClick={() => onToggle(item.id)}
                          className={rowClass(parentPill)}
                        >
                          <Icon size={16} className={`shrink-0 ${parentTone ? 'text-brand-gold' : ''}`} aria-hidden />
                          {rail ? null : (
                            <>
                              <span className={`min-w-0 flex-1 truncate font-medium ${parentTone ? 'text-brand-gold' : ''}`}>{item.label}</span>
                              {item.badge ? (
                                <span className="font-mono text-xs uppercase tracking-[0.12em] text-brand-gold">{item.badge}</span>
                              ) : null}
                              <ChevronDown size={14} className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''} ${parentTone ? 'text-brand-gold' : 'text-brand-text-secondary'}`} aria-hidden />
                            </>
                          )}
                        </button>
                      </RailTip>
                    ) : item.external ? (
                      <RailTip label={item.label} enabled={rail}>
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={rail ? item.label : undefined}
                          onClick={onNavigate}
                          className={rowClass(false)}
                        >
                          <Icon size={16} className="shrink-0" aria-hidden />
                          {rail ? null : <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>}
                        </a>
                      </RailTip>
                    ) : (
                      <RailTip label={item.label} enabled={rail}>
                        <Link
                          href={item.href}
                          title={rail ? item.label : undefined}
                          aria-current={selfActive ? 'page' : undefined}
                          onClick={onNavigate}
                          className={rowClass(selfActive)}
                        >
                          <Icon size={16} className="shrink-0" aria-hidden />
                          {rail ? null : (
                            <>
                              <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                              {item.badge ? (
                                <span className="font-mono text-xs uppercase tracking-[0.12em] text-brand-gold">{item.badge}</span>
                              ) : null}
                            </>
                          )}
                        </Link>
                      </RailTip>
                    )}
                    {!rail && item.children.length > 0 && expanded ? (
                      <ul className="mt-0.5 space-y-0.5 pl-6">
                        {item.children.map((child) => {
                          const ChildIcon = ICONS[child.id] || LayoutDashboard;
                          const active = pathname === child.href;
                          return (
                            <li key={child.id}>
                              <Link
                                href={child.href}
                                aria-current={active ? 'page' : undefined}
                                onClick={onNavigate}
                                className={rowClass(active)}
                              >
                                <ChildIcon size={16} className="shrink-0" aria-hidden />
                                <span className="min-w-0 flex-1 truncate font-medium">{child.label}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {rail || !activeBrand ? null : (
        <div className="shrink-0 border-t border-line">
          <ConnectedStrip role={role} brand={activeBrand} trybeConfigured={trybeConfigured} />
        </div>
      )}

      <div className={`shrink-0 border-t border-line ${rail ? 'px-2 py-2' : 'p-2'}`}>
        {email ? (
          <div className={`flex items-center gap-1 ${rail ? 'flex-col' : ''}`}>
            {role ? (
              <RailTip label={email} enabled={rail}>
                <Link
                  href="/account"
                  title={rail ? email : undefined}
                  onClick={onNavigate}
                  className={`flex min-w-0 items-center gap-2 rounded-md hover:bg-white/[0.04] ${rail ? 'h-8 w-8 justify-center' : 'h-10 flex-1 px-1.5'}`}
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-surface font-mono text-xs text-brand-gold">
                    {emailInitials(email)}
                  </span>
                  {rail ? null : (
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-brand-text-primary">{email.split('@')[0]}</span>
                      <span className="block font-mono text-xs uppercase tracking-[0.12em] text-brand-text-secondary">{roleLabel(role)}</span>
                    </span>
                  )}
                </Link>
              </RailTip>
            ) : null}
            {settingsHref ? (
              <RailTip label={settingsLabel} enabled={rail}>
                <Link
                  href={settingsHref}
                  aria-label={settingsLabel}
                  title={settingsLabel}
                  onClick={onNavigate}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-brand-text-secondary hover:bg-white/[0.04] hover:text-brand-gold"
                >
                  <Settings size={16} />
                </Link>
              </RailTip>
            ) : null}
            <RailTip label="Sign out" enabled={rail}>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                title="Sign out"
                className={`flex items-center gap-2 rounded-md text-brand-text-secondary hover:bg-white/[0.04] hover:text-brand-text-primary ${rail ? 'h-8 w-8 justify-center' : 'h-8 px-2'}`}
              >
                <LogOut size={16} className="shrink-0" />
                {rail ? null : <span className="text-sm">Sign out</span>}
              </button>
            </RailTip>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function Navbar({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [brands, setBrands] = useState<ShellBrand[]>([]);
  const [activeBrandId, setActiveBrandId] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [trybeConfigured, setTrybeConfigured] = useState<boolean | null>(null);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [expandedParents, setExpandedParents] = useState<Set<string>>(() => new Set());

  const brandsRef = useRef(brands);
  brandsRef.current = brands;
  const lockedRef = useRef(locked);
  lockedRef.current = locked;

  useEffect(() => {
    setCollapsed(readSidebarCollapsed());
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        if (process.env.NODE_ENV !== 'production') {
          const previewMode = new URLSearchParams(window.location.search).get('preview');
          if (previewMode === '1' || previewMode === 'client') {
            setPreview(true);
            setUserEmail('preview@melch.cloud');
            const role = previewMode === 'client' ? 'founder' : 'admin';
            setUserRole(role);
            if (previewMode === 'client') {
              setLocked(true);
              setBrands([{
                id: 'preview',
                name: 'Preview',
                website_url: null,
                meta_ad_account_id: null,
                google_ads_customer_id: null,
                shopify_store_domain: null,
              }]);
              setActiveBrandId('preview');
            }
            return;
          }
        }
        if (!supabase?.auth) return;
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user?.email) return;
        setUserEmail(session.user.email);
        setToken(session.access_token);
        const { data: profile } = await supabase
          .from('users_profile')
          .select('role, brand_id')
          .eq('id', session.user.id)
          .single();
        if (!profile) return;
        setUserRole(profile.role);
        const brandLock = profile.role !== 'admin' && !!profile.brand_id;
        setLocked(brandLock);
        if (profile.role !== 'admin' && !profile.brand_id) return;
        let query = supabase.from('brands').select(BRAND_COLUMNS).order('name');
        if (brandLock) query = query.eq('id', profile.brand_id);
        else query = query.is('archived_at', null);
        const { data } = await query;
        const rows = (data || []) as ShellBrand[];
        setBrands(rows);
        if (brandLock) {
          setActiveBrandId(rows[0]?.id || profile.brand_id);
          return;
        }
        if (rows.length > 0) {
          const saved = readSelectedBrand();
          const match = rows.find((brand) => brand.id === saved);
          setActiveBrandId((match || rows[0]).id);
        }
      } catch (error) {
        console.error('Error fetching user data:', error);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [supabase]);

  useEffect(() => {
    if (preview || !token || !activeBrandId || activeBrandId === 'preview') {
      setTrybeConfigured(null);
      return;
    }
    let cancelled = false;
    setTrybeConfigured(null);
    const run = async () => {
      try {
        const res = await fetch(`/api/trybe/integration?brand_id=${encodeURIComponent(activeBrandId)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled && typeof body.configured === 'boolean') setTrybeConfigured(body.configured);
      } catch {
        /* Leave Trybe off the strip when the status read fails. */
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [preview, token, activeBrandId]);

  useEffect(() => {
    const onChange = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (typeof id !== 'string') return;
      if (!brandsRef.current.some((brand) => brand.id === id)) return;
      if (lockedRef.current && brandsRef.current.every((brand) => brand.id !== id)) return;
      setActiveBrandId(id);
    };
    window.addEventListener(BRAND_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(BRAND_CHANGE_EVENT, onChange);
  }, []);

  useEffect(() => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const item of NAV_ITEMS) {
        if (item.children?.some((child) => child.href === pathname) && !next.has(item.id)) {
          next.add(item.id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const items = useMemo(() => (loading ? [] : visibleItems(userRole)), [loading, userRole]);
  const entries = useMemo(
    () => commandEntries(items, canSwitchBrand(userRole) ? brands : [], userRole),
    [items, brands, userRole],
  );
  const activeBrand = brands.find((brand) => brand.id === activeBrandId) || null;
  const switchable = canSwitchBrand(userRole) && brands.length > 0;

  const toggleParent = (id: string) => {
    if (collapsed) {
      setCollapsed(false);
      writeSidebarCollapsed(false);
      setExpandedParents((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      return;
    }
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      writeSidebarCollapsed(!value);
      return !value;
    });
  };

  const chooseBrand = (id: string) => {
    if (!switchable) return;
    writeSelectedBrand(id);
    setActiveBrandId(id);
  };

  const selectCommand = (entry: CommandEntry) => {
    setPaletteOpen(false);
    setMobileOpen(false);
    if (entry.kind === 'brand' && entry.brandId) {
      chooseBrand(entry.brandId);
      return;
    }
    if (entry.external && entry.href) {
      window.open(entry.href, '_blank', 'noopener,noreferrer');
      return;
    }
    if (entry.href) router.push(entry.href);
  };

  const signOut = async () => {
    if (supabase?.auth) await supabase.auth.signOut();
    router.push('/');
  };

  const bodyProps = {
    items,
    pathname,
    expandedParents,
    onToggle: toggleParent,
    onNavigate: () => setMobileOpen(false),
    onOpenPalette: () => setPaletteOpen(true),
    onCollapse: toggleCollapsed,
    brands,
    activeBrand,
    switchable,
    onBrand: chooseBrand,
    trybeConfigured,
    role: userRole,
    email: loading ? null : userEmail,
    onSignOut: () => void signOut(),
  };

  return (
    <div className="flex min-h-screen bg-brand-bg text-brand-text-primary">
      <aside
        data-sidebar="desktop"
        data-collapsed={collapsed ? 'true' : 'false'}
        className="sticky top-0 z-50 hidden h-screen min-w-0 shrink-0 grow-0 flex-col overflow-hidden border-r border-line bg-brand-bg-secondary md:flex"
        style={{
          width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH,
          minWidth: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH,
          maxWidth: collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH,
        }}
      >
        <SidebarBody mobile={false} collapsed={collapsed} {...bodyProps} />
      </aside>

      <div className="fixed left-0 right-0 top-0 z-50 flex h-16 items-center justify-between border-b border-line bg-brand-bg-secondary/95 px-4 backdrop-blur-md md:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <MelchMonogram size={28} />
          <MelchWordmark width={180} className="h-auto w-[180px] shrink-0" />
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((open) => !open)}
          className="grid h-8 w-8 place-items-center rounded-md text-brand-text-secondary"
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
        >
          {mobileOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>

      {mobileOpen ? (
        <>
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-40 bg-brand-overlay-dark md:hidden"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            data-sidebar="mobile"
            className="fixed bottom-0 left-0 top-0 z-50 flex w-[min(300px,88vw)] flex-col border-r border-line bg-brand-bg-secondary md:hidden"
          >
            <SidebarBody mobile collapsed={false} {...bodyProps} />
          </aside>
        </>
      ) : null}

      <CommandPalette
        open={paletteOpen}
        entries={entries}
        onClose={() => setPaletteOpen(false)}
        onSelect={selectCommand}
      />

      <main className="page-canvas min-w-0 flex-1 pt-16 md:pt-0">
        <div className="relative z-[1] min-h-full">{children}</div>
      </main>
    </div>
  );
}
