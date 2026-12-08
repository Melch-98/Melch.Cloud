'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  LogOut,
  Upload,
  LayoutDashboard,
  GitBranch,
  ChevronLeft,
  ChevronRight,
  ChevronDown as ChevronDownIcon,
  Menu,
  X,
  Users,
  UserCircle,
  BarChart3,
  Lightbulb,
  Rocket,
  Sparkles,
  Type,
  Activity,
  LineChart,
  TrendingUp,
  Video,
  Home,
  Trophy,
  Orbit,
  Handshake,
  CalendarClock,
} from 'lucide-react';
import { PARTNERSHIP_NAV_CHILDREN, PARTNERSHIP_NAV_ROLES } from '@/lib/partnerships';
import { createClient } from '@/lib/supabase';

interface NavChild {
  label: string;
  href: string;
  icon: React.ElementType;
  roles?: string[];
  badge?: string;
}

interface NavLink {
  label: string;
  href: string;
  icon: React.ElementType;
  roles?: string[];
  badge?: string;
  external?: boolean;
  children?: NavChild[];
}

// Extract domain from a URL for favicon lookup
function getDomain(url: string): string | null {
  try {
    const u = new URL(url.startsWith('http') ? url : `https://${url}`);
    return u.hostname;
  } catch {
    return null;
  }
}

export default function Navbar({ children }: { children?: React.ReactNode }) {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [brandName, setBrandName] = useState<string | null>(null);
  const [brandFavicon, setBrandFavicon] = useState<string | null>(null);
  const [faviconError, setFaviconError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expandedParents, setExpandedParents] = useState<Set<string>>(new Set());
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createClient();

  useEffect(() => {
    const fetchUserData = async () => {
      try {
        if (
          process.env.NODE_ENV !== 'production'
          && new URLSearchParams(window.location.search).get('preview') === '1'
        ) {
          setUserEmail('preview@melch.cloud');
          setUserRole('admin');
          setLoading(false);
          return;
        }
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user?.email) {
          setUserEmail(session.user.email);

          const { data: profile } = await supabase
            .from('users_profile')
            .select('role, brand_id')
            .eq('id', session.user.id)
            .single();

          if (profile) {
            setUserRole(profile.role);

            // For strategists/founders, fetch their brand to show the client favicon
            if (profile.brand_id) {
              const { data: brand } = await supabase
                .from('brands')
                .select('name, slug, website_url')
                .eq('id', profile.brand_id)
                .single();

              if (brand) {
                setBrandName(brand.name);
                // Use website_url if set, otherwise try slug as domain
                const domain = brand.website_url
                  ? getDomain(brand.website_url)
                  : null;
                if (domain) {
                  setBrandFavicon(
                    `https://www.google.com/s2/favicons?domain=${domain}&sz=64`
                  );
                }
              }
            }
          }
        }
      } catch (error) {
        console.error('Error fetching user data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [supabase]);

  const navLinks: NavLink[] = [
    {
      label: 'Dashboard',
      href: '/dashboard',
      icon: Home,
      roles: ['founder', 'admin', 'strategist'],
    },
    {
      label: 'Upload',
      href: '/upload',
      icon: Upload,
      roles: ['strategist', 'founder'],
    },
    {
      label: 'Pipeline',
      href: '/submissions',
      icon: GitBranch,
      roles: ['strategist', 'founder'],
    },
    {
      label: 'Partnerships',
      href: '/partnerships',
      icon: Handshake,
      roles: [...PARTNERSHIP_NAV_ROLES],
      children: [
        {
          label: PARTNERSHIP_NAV_CHILDREN[0].label,
          href: PARTNERSHIP_NAV_CHILDREN[0].href,
          icon: Upload,
          roles: [...PARTNERSHIP_NAV_ROLES],
        },
        {
          label: PARTNERSHIP_NAV_CHILDREN[1].label,
          href: PARTNERSHIP_NAV_CHILDREN[1].href,
          icon: CalendarClock,
          roles: [...PARTNERSHIP_NAV_ROLES],
        },
      ],
    },
    {
      label: 'Creative Queue',
      href: '/admin',
      icon: LayoutDashboard,
      roles: ['admin'],
    },
    {
      label: 'Performance',
      href: '/analytics/campaigns',
      icon: TrendingUp,
      roles: ['admin', 'founder', 'strategist'],
      children: [
        {
          label: 'Campaigns',
          href: '/analytics/campaigns',
          icon: Activity,
          roles: ['admin', 'founder', 'strategist'],
        },
        {
          label: 'New Reach',
          href: '/analytics/reach',
          icon: LineChart,
          roles: ['admin', 'founder', 'strategist'],
        },
      ],
    },
      { label: 'Creative Analytics', href: '/analytics', icon: Sparkles, roles: ['admin', 'strategist', 'founder'], badge: 'Beta', children: [
        { label: 'Top Creatives', href: '/analytics', icon: Sparkles },
        { label: 'Copy Analysis', href: '/analytics/copy-analysis', icon: Type },
        { label: 'Funnel Viewer', href: '/analytics/funnel-viewer', icon: Orbit, roles: ['admin', 'strategist', 'founder'] },
        { label: 'Trybe Program', href: '/analytics/trybe-program', icon: Trophy, roles: ['admin', 'strategist', 'founder'] },
      ]},
    {
      label: 'Ad Changelog',
      href: '/ad-changelog',
      icon: Activity,
      roles: ['admin', 'founder'],
    },
    {
      label: 'Statistics',
      href: '/stats',
      icon: BarChart3,
      roles: ['admin'],
    },
    {
      label: 'Team',
      href: '/team',
      icon: Users,
      roles: ['admin'],
    },
    {
      label: 'Book a Call',
      href: 'https://calendar.proton.me/bookings#v8kOqlT5iUURM7eCJ6GVXS7AMsKxa0ly4VwimFden-M=',
      icon: Video,
      roles: ['founder', 'strategist'],
      external: true,
    },
    {
      label: 'Releases',
      href: '/releases',
      icon: Rocket,
      roles: ['admin', 'founder', 'strategist'],
    },
    {
      label: 'Feature Requests',
      href: '/feature-requests',
      icon: Lightbulb,
      roles: ['admin', 'founder', 'strategist'],
    },
    {
      label: 'Account',
      href: '/account',
      icon: UserCircle,
      roles: ['strategist', 'admin', 'founder'],
    },
  ];

  const visibleLinks = navLinks.filter(
    (link) => !link.roles || link.roles.includes(userRole || '')
  );

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/');
  };

  const isLinkActive = (href: string) => pathname === href;
  const isParentActive = (link: NavLink) =>
    link.children ? link.children.some((c) => pathname === c.href) : false;

  // Auto-expand parents whose children are active. Scan the full config,
  // not the role-filtered list: the profile role arrives after first paint,
  // and a direct visit to a child route should already be open.
  useEffect(() => {
    const newExpanded = new Set<string>();
    navLinks.forEach((link) => {
      if (link.children && link.children.some((c) => pathname === c.href)) {
        newExpanded.add(link.label);
      }
    });
    if (newExpanded.size > 0) {
      setExpandedParents((prev) => {
        const merged = new Set(prev);
        newExpanded.forEach((l) => merged.add(l));
        return merged;
      });
    }
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleParent = (label: string) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  const firstName = userEmail?.split('@')[0] || '';

  // ─── Sidebar content (shared between desktop and mobile) ─────
  const sidebarContent = (isMobile: boolean) => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div
        className="flex items-center gap-3 px-5 h-16 flex-shrink-0"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
      >
        {/* Logo mark — client favicon for strategists, gold M for admin */}
        {brandFavicon && !faviconError ? (
          <div
            className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0"
            style={{ border: '1px solid rgba(255,255,255,0.08)' }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={brandFavicon}
              alt={brandName || 'Brand'}
              width={32}
              height={32}
              className="w-full h-full object-cover"
              onError={() => setFaviconError(true)}
            />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/melch-icon.svg"
            alt="melch.cloud"
            width={32}
            height={32}
            className="w-8 h-8 rounded-lg flex-shrink-0"
          />
        )}
        {(!collapsed || isMobile) && (
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-bold leading-tight tracking-tight text-brand-text-primary">
              melch<span className="text-brand-gold">.cloud</span>
            </span>
            <span className="font-mono text-xs uppercase leading-tight tracking-[0.16em] text-brand-text-secondary">
              Command Center
            </span>
          </div>
        )}
      </div>

      {/* Nav links */}
      <div className="flex-1 py-4 px-3 space-y-1">
        {!loading &&
          visibleLinks.map((link) => {
            const hasChildren = !!link.children && link.children.length > 0;
            const isExpanded = expandedParents.has(link.label);
            const parentActive = isParentActive(link);
            const isActive = !hasChildren && isLinkActive(link.href);
            const isHighlighted = isActive || parentActive;
            const LinkIcon = link.icon;

            return (
              <div key={link.href}>
                {/* Parent / standalone link */}
                <a
                  href={hasChildren ? undefined : link.href}
                  target={link.external ? '_blank' : undefined}
                  rel={link.external ? 'noopener noreferrer' : undefined}
                  onClick={(e) => {
                    if (link.external) {
                      e.preventDefault();
                      window.open(link.href, '_blank', 'noopener,noreferrer');
                      return;
                    }
                    if (hasChildren) {
                      e.preventDefault();
                      if (collapsed && !isMobile) {
                        // When collapsed, clicking expands sidebar and opens children
                        setCollapsed(false);
                        if (!isExpanded) toggleParent(link.label);
                      } else {
                        toggleParent(link.label);
                      }
                    } else {
                      if (isMobile) setMobileOpen(false);
                    }
                  }}
                  className="group relative flex cursor-pointer items-center gap-3 rounded-lg text-sm transition-colors"
                  style={{
                    padding: collapsed && !isMobile ? '10px 12px' : '10px 14px',
                    backgroundColor: isHighlighted
                      ? 'rgba(200,184,154,0.10)'
                      : 'transparent',
                    color: isHighlighted ? '#C8B89A' : '#b0b0b0',
                  }}
                  title={collapsed && !isMobile ? link.label : undefined}
                >
                  {/* Active indicator bar */}
                  {isHighlighted && (
                    <div
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] rounded-r-full"
                      style={{
                        height: '60%',
                        backgroundColor: '#C8B89A',
                      }}
                    />
                  )}
                  <LinkIcon
                    size={20}
                    className="flex-shrink-0 transition-colors"
                    style={{
                      color: isHighlighted ? '#C8B89A' : undefined,
                    }}
                  />
                  {(!collapsed || isMobile) && (
                    <>
                      <span
                        className="text-sm font-medium transition-colors flex items-center gap-2 flex-1"
                        style={{
                          color: isHighlighted ? '#C8B89A' : undefined,
                        }}
                      >
                        {link.label}
                        {link.badge && (
                          <span
                            className="rounded-full px-2 py-0.5 font-mono text-xs font-medium uppercase tracking-[0.12em]"
                            style={{
                              backgroundColor: 'rgba(200,184,154,0.15)',
                              color: '#C8B89A',
                            }}
                          >
                            {link.badge}
                          </span>
                        )}
                      </span>
                      {hasChildren && (
                        <ChevronDownIcon
                          size={14}
                          className="flex-shrink-0 transition-transform duration-200"
                          style={{
                            transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                            color: isHighlighted ? '#C8B89A' : '#555',
                          }}
                        />
                      )}
                    </>
                  )}
                  {/* Hover highlight */}
                  {!isHighlighted && (
                    <div
                      className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
                      style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}
                    />
                  )}
                </a>

                {/* Children sub-nav */}
                {hasChildren && isExpanded && (!collapsed || isMobile) && (
                  <div className="ml-4 mt-1 space-y-0.5" style={{ borderLeft: '1px solid rgba(200,184,154,0.12)', paddingLeft: '12px' }}>
                    {link.children!.filter((child) => !child.roles || child.roles.includes(userRole || '')).map((child) => {
                      const childActive = isLinkActive(child.href);
                      const ChildIcon = child.icon;
                      return (
                        <a
                          key={child.href}
                          href={child.href}
                          onClick={() => isMobile && setMobileOpen(false)}
                          className="group flex items-center gap-2.5 rounded-md transition-all relative"
                          style={{
                            padding: '8px 10px',
                            backgroundColor: childActive
                              ? 'rgba(200,184,154,0.08)'
                              : 'transparent',
                            color: childActive ? '#C8B89A' : '#666',
                          }}
                        >
                          <ChildIcon
                            size={16}
                            className="flex-shrink-0 transition-colors"
                            style={{ color: childActive ? '#C8B89A' : undefined }}
                          />
                          <span
                            className="flex items-center gap-2 text-sm font-medium transition-colors"
                            style={{ color: childActive ? '#C8B89A' : undefined }}
                          >
                            {child.label}
                            {child.badge && (
                              <span
                                className="rounded-full px-2 py-0.5 font-mono text-xs font-medium uppercase tracking-[0.12em]"
                                style={{
                                  backgroundColor: 'rgba(200,184,154,0.15)',
                                  color: '#C8B89A',
                                }}
                              >
                                {child.badge}
                              </span>
                            )}
                          </span>
                          {!childActive && (
                            <div
                              className="absolute inset-0 rounded-md opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
                              style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}
                            />
                          )}
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
      </div>

      {/* Bottom: logout + collapse toggle */}
      <div
        className="flex-shrink-0 px-3 py-3 space-y-1"
        style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
      >
        {/* Logout button */}
        {!loading && userEmail && (!collapsed || isMobile) && (
          <p className="truncate px-3.5 pb-1 font-mono text-xs text-brand-text-secondary" title={userEmail}>
            {firstName}
          </p>
        )}

        {!loading && userEmail && (
          <button
            onClick={handleLogout}
            className="group w-full flex items-center gap-3 rounded-lg transition-all relative"
            style={{
              padding: collapsed && !isMobile ? '10px 12px' : '10px 14px',
              color: '#555',
            }}
            title={collapsed && !isMobile ? 'Sign out' : undefined}
          >
            <LogOut size={20} className="flex-shrink-0" />
            {(!collapsed || isMobile) && (
              <span className="text-sm font-medium">Sign out</span>
            )}
            <div
              className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
              style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}
            />
          </button>
        )}

        {/* Collapse toggle - desktop only */}
        {!isMobile && (
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="w-full flex items-center justify-center py-2 rounded-lg transition-colors"
            style={{
              backgroundColor: 'rgba(255,255,255,0.03)',
              color: '#555',
            }}
          >
            {collapsed ? (
              <ChevronRight size={16} />
            ) : (
              <ChevronLeft size={16} />
            )}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-brand-bg text-brand-text-primary">
      {/* ─── Desktop sidebar ──────────────────────────────────── */}
      <aside
        className="sticky top-0 z-50 hidden h-screen flex-shrink-0 flex-col border-r border-line bg-brand-bg-secondary transition-all duration-200 md:flex"
        style={{ width: collapsed ? '72px' : '240px' }}
      >
        {sidebarContent(false)}
      </aside>

      {/* ─── Mobile top bar ───────────────────────────────────── */}
      <div className="fixed top-0 left-0 right-0 z-50 flex h-14 items-center justify-between border-b border-line bg-brand-bg-secondary/95 px-4 backdrop-blur-md md:hidden">
        <div className="flex items-center gap-2">
          {brandFavicon && !faviconError ? (
            <div
              className="w-7 h-7 rounded-md overflow-hidden"
              style={{ border: '1px solid rgba(255,255,255,0.08)' }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={brandFavicon}
                alt={brandName || 'Brand'}
                width={28}
                height={28}
                className="w-full h-full object-cover"
                onError={() => setFaviconError(true)}
              />
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/melch-icon.svg"
              alt="melch.cloud"
              width={28}
              height={28}
              className="w-7 h-7 rounded-md"
            />
          )}
          <span className="text-sm font-bold text-[#F5F5F8]">
            melch<span style={{ color: '#C8B89A' }}>.cloud</span>
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-lg"
          style={{ color: '#888' }}
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {/* ─── Mobile drawer ────────────────────────────────────── */}
      {mobileOpen && (
        <>
          <div
            className="md:hidden fixed inset-0 z-40"
            style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed bottom-0 left-0 top-0 z-50 flex w-64 flex-col border-r border-line bg-brand-bg-secondary md:hidden">
            {sidebarContent(true)}
          </aside>
        </>
      )}

      {/* ─── Main content ─────────────────────────────────────── */}
      <main className="page-canvas min-w-0 flex-1 pt-14 md:pt-0">
        <div className="relative z-[1] min-h-full">{children}</div>
      </main>
    </div>
  );
}
