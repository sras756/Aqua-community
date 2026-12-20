import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Bell,
  Bookmark,
  BookOpen,
  ChevronDown,
  Compass,
  FolderGit2,
  Gauge,
  Home,
  Layers,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Moon,
  Newspaper,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  Trophy,
  Tv,
  User,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { usePlatformConfig } from '../../contexts/PlatformConfigContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useRealtime } from '../../contexts/RealtimeContext';
import { getInitials } from '../../lib/format';
import { getSeasonalEventLabel } from '../../shared/seasonalEvents';
import { isSafeAssetOrHttpUrl } from '../../shared/validators';
import { AquaCardsIcon } from '../aquaCards/AquaCardsIcon';
import { AquaLogo } from '../ui/AquaLogo';
import { SeasonalAccentIcon, SeasonalAmbientOverlay, SeasonalHeaderStrip } from '../ui/SeasonalDecor';
import { CommandPalette } from '../ui/CommandPalette';
import { OnboardingModal } from '../ui/OnboardingModal';
import { useAnimatedPresence } from '../ui/Transition';
import { SidebarNewsletter } from './SidebarNewsletter';

interface SidebarItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  end?: boolean;
}

const SECONDARY_TOOL_PATHS = ['/collections', '/newspaper', '/leaderboard', '/search', '/pagespeed'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, loading, profileError, isAnonymous, upgradeWithGoogle, logout, refreshProfile } = useAuth();
  const {
    theme,
    toggleTheme,
    effectsEnabled,
    toggleEffects,
    seasonalOverride,
    cycleSeasonalOverride,
    activeSeason,
  } = useTheme();
  const { unreadNotifications } = useRealtime();
  const { config: platformConfig, refreshConfig } = usePlatformConfig();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobilePresence = useAnimatedPresence(mobileMenuOpen, 200);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const onSecondaryRoute = SECONDARY_TOOL_PATHS.some((p) => location.pathname.startsWith(p));
  const [moreToolsOpen, setMoreToolsOpen] = useState(onSecondaryRoute);
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  useEffect(() => {
    if (onSecondaryRoute) {
      setMoreToolsOpen(true);
    }
  }, [onSecondaryRoute]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    const onScroll = () => {
      setShowBackToTop(window.scrollY > 480);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        const isEditable =
          tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          setPaletteOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const primaryItems: SidebarItem[] = [
    { to: '/', label: 'Home Feed', icon: Home, end: true },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/cards', label: 'Aqua Cards', icon: AquaCardsIcon },
    { to: '/manga', label: 'Manga & Read', icon: BookOpen },
    { to: '/c', label: 'Communities', icon: Users },
    { to: '/showcase', label: 'Dev Showcase', icon: FolderGit2 },
  ];

  const moreToolItems: SidebarItem[] = [
    { to: '/collections', label: 'Collections', icon: Layers },
    { to: '/newspaper', label: 'Newspaper', icon: Newspaper },
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { to: '/search', label: 'Search', icon: Search },
    { to: '/pagespeed', label: 'PageSpeed Lab', icon: Gauge },
  ];

  const personalItems: SidebarItem[] = profile?.username
    ? [
        { to: '/messages', label: 'Messages', icon: MessageCircle },
        { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
        { to: `/u/${profile.username}?tab=watchlists`, label: 'Watchlists', icon: Tv },
        { to: '/bookmarks', label: 'Bookmarks', icon: Bookmark },
        { to: '/settings', label: 'Settings', icon: Settings },
        ...(profile.role === 'admin'
          ? [{ to: '/moderation', label: 'Moderation', icon: ShieldAlert }]
          : []),
      ]
    : [];

  const renderSidebarLinks = (items: SidebarItem[]) =>
    items.map((item) => {
      const Icon = item.icon;
      return (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={() => setMobileMenuOpen(false)}
          className={({ isActive }) =>
            `group flex items-center justify-between rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors ${
              isActive
                ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge ? (
                <span className="font-mono text-xs font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                  {item.badge}
                </span>
              ) : null}
            </>
          )}
        </NavLink>
      );
    });

  const renderSidebarGroup = (heading: string, items: SidebarItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-0.5">
        <p className="px-3 pb-1 pt-2 text-[11px] font-semibold tracking-tight text-slate-400 dark:text-slate-500">
          {heading}
        </p>
        {renderSidebarLinks(items)}
      </div>
    );
  };

  const headerBorderClass =
    activeSeason === 'newyear'
      ? 'border-amber-200/80 dark:border-amber-900/50'
      : activeSeason === 'ramadan'
        ? 'border-amber-200/80 dark:border-emerald-900/50'
        : activeSeason === 'christmas'
          ? 'border-emerald-200/80 dark:border-emerald-900/50'
          : 'border-slate-200 dark:border-slate-800';

  const profilePath = profile?.username ? `/u/${profile.username}` : profile ? '/settings' : '/login';
  const isAdmin = profile?.role === 'admin';
  const maintenanceExemptRoutes = ['/login', '/about', '/terms', '/privacy', '/support'];
  const isMaintenanceExempt = maintenanceExemptRoutes.some((r) => location.pathname.startsWith(r));
  const showMaintenanceGate = platformConfig.maintenanceMode && !isAdmin && !loading && !isMaintenanceExempt;

  const siteBannerClasses =
    platformConfig.siteBannerTone === 'warning'
      ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200'
      : platformConfig.siteBannerTone === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200'
        : 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-200';

  if (showMaintenanceGate) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f6f8fb] px-4 py-12 text-slate-900 dark:bg-[#070b12] dark:text-slate-100">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <Wrench className="h-6 w-6" />
          </div>
          <div className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
            <AquaLogo className="h-4 w-4" />
            <span>Aqua Community</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {platformConfig.maintenanceTitle || 'Scheduled Maintenance'}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {platformConfig.maintenanceMessage ||
              'Aqua Community is undergoing scheduled upgrades. Please check back soon.'}
          </p>
          {platformConfig.maintenanceEta && (
            <p className="mt-4 inline-block rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-mono text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              {platformConfig.maintenanceEta}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                void refreshConfig();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Check Again</span>
            </button>
            <Link
              to="/login"
              className="inline-flex items-center rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Admin Sign In
            </Link>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/support" className="hover:underline">Support</Link>
            <Link to="/terms" className="hover:underline">Terms</Link>
            <Link to="/privacy" className="hover:underline">Privacy</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-transparent text-slate-900 dark:text-slate-100">
      <SeasonalAmbientOverlay season={activeSeason} enabled={effectsEnabled} />
      {platformConfig.maintenanceMode && isAdmin && (
        <div className="border-b border-amber-300 bg-amber-100 px-4 py-2 text-center text-xs font-medium text-amber-950 dark:border-amber-800 dark:bg-amber-950/80 dark:text-amber-200">
          <span className="inline-flex flex-wrap items-center justify-center gap-2">
            <Wrench className="h-3.5 w-3.5 shrink-0" />
            <span>Maintenance Mode is currently active — only platform administrators can access the site.</span>
            <Link to="/moderation?tab=controls" className="font-semibold underline hover:opacity-80">
              Manage Controls
            </Link>
          </span>
        </div>
      )}
      {platformConfig.siteBannerEnabled && platformConfig.siteBannerText.trim() && (
        <div className={`border-b px-4 py-2 text-center text-xs font-medium ${siteBannerClasses}`}>
          <span className="inline-flex items-center justify-center gap-2">
            <Megaphone className="h-3.5 w-3.5 shrink-0" />
            <span>{platformConfig.siteBannerText}</span>
          </span>
        </div>
      )}
      {/* Strictly 3-Zone Top Bar Contract */}
      <header className={`sticky top-0 z-40 border-b ${headerBorderClass} bg-white/88 backdrop-blur-md dark:bg-[#0d1420]/88`}>
        <SeasonalHeaderStrip season={activeSeason} />
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single-line Brand Title */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link
              to="/"
              className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100"
            >
              <AquaLogo className="h-7 w-7" />
              <span>Aqua Community</span>
            </Link>
          </div>

          {/* Zone 2: 5 concise single-line text links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Feed
            </NavLink>
            <NavLink
              to="/explore"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Explore
            </NavLink>
            <NavLink
              to="/cards"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Aqua Cards
            </NavLink>
            <NavLink
              to="/c"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Communities
            </NavLink>
            <NavLink
              to="/showcase"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Showcase
            </NavLink>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {loading ? (
              <div className="h-9 w-28 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
            ) : profile ? (
              <button
                type="button"
                onClick={() => navigate('/submit')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <Plus className="h-4 w-4" />
                <span>Create Post</span>
              </button>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="relative z-20 mx-auto flex max-w-[1440px] gap-6 px-4 py-6 sm:px-6">
        {/* Left Workspace Sidebar */}
        <aside
          className={`${
            mobilePresence.mounted
              ? `fixed inset-0 bottom-14 top-16 z-30 block overflow-y-auto bg-white p-4 transition-all duration-200 ease-out dark:bg-[#070b12] ${
                  mobilePresence.visible
                    ? 'translate-y-0 opacity-100'
                    : '-translate-y-2 opacity-0 pointer-events-none'
                }`
              : 'hidden'
          } w-full shrink-0 lg:sticky lg:top-22 lg:block lg:max-h-[calc(100vh-7rem)] lg:w-60 lg:overflow-y-auto lg:bg-transparent lg:p-0 lg:pr-1 lg:translate-y-0 lg:opacity-100 lg:pointer-events-auto`}
        >
          <div className="flex h-full flex-col justify-between">
            <div className="space-y-3">
              {/* Quick Command Trigger */}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPaletteOpen(true);
                }}
                className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
              >
                <span className="flex items-center gap-2">
                  <Search className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Quick Jump...</span>
                </span>
                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">⌘K</span>
              </button>

              {renderSidebarGroup('Discover', primaryItems)}

              {/* Collapsible Secondary Tools */}
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => setMoreToolsOpen((v) => !v)}
                  aria-expanded={moreToolsOpen}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold tracking-tight text-slate-400 transition-colors hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
                >
                  <span>More Tools</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      moreToolsOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {moreToolsOpen && <div className="space-y-0.5">{renderSidebarLinks(moreToolItems)}</div>}
              </div>

              {renderSidebarGroup('Workspace', personalItems)}

              {/* Collapsible Appearance & Seasonal Controls */}
              <div className="space-y-0.5 border-t border-slate-200/80 pt-2 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setAppearanceOpen((v) => !v)}
                  aria-expanded={appearanceOpen}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                >
                  <span className="flex items-center gap-2.5">
                    <Palette className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                    <span>Appearance</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-slate-400 capitalize dark:text-slate-500">
                      {theme}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 ${
                        appearanceOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                {appearanceOpen && (
                  <div className="space-y-0.5 pl-2">
                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                    >
                      {theme === 'dark' ? (
                        <Sun className="h-4 w-4 text-amber-400" />
                      ) : (
                        <Moon className="h-4 w-4 text-slate-400" />
                      )}
                      <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={cycleSeasonalOverride}
                      title="Switch seasonal event theme (Auto switches dynamically by calendar & Hijri lunar month)"
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <SeasonalAccentIcon season={activeSeason} className="h-4 w-4 shrink-0" />
                        <span className="truncate">
                          {seasonalOverride === 'auto' ? 'Event: Auto' : 'Event Theme'}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-amber-700 whitespace-nowrap shrink-0 dark:text-amber-300">
                        {getSeasonalEventLabel(activeSeason)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleEffects}
                      className="flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                    >
                      <span className="flex items-center gap-2.5">
                        <Sparkles className={`h-4 w-4 ${effectsEnabled ? 'text-sky-500 dark:text-sky-400' : 'text-slate-400'}`} />
                        <span>Effects</span>
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {effectsEnabled ? 'On' : 'Off'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
              <SidebarNewsletter />
              {profile && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0d1420]">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={profile.username ? `/u/${profile.username}` : '/settings'}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-w-0 items-center gap-2.5"
                    >
                      {profile.avatarUrl && isSafeAssetOrHttpUrl(profile.avatarUrl) ? (
                        <img
                          src={profile.avatarUrl}
                          alt={profile.displayName}
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-xs font-semibold text-white">
                          {getInitials(profile.displayName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {profile.displayName}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {isAnonymous
                            ? 'Guest Session'
                            : profile.username
                            ? `@${profile.username}`
                            : 'Finish setup'}
                        </p>
                      </div>
                    </Link>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Link
                        to="/settings"
                        onClick={() => setMobileMenuOpen(false)}
                        title="Account settings"
                        aria-label="Account settings"
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <Settings className="h-4 w-4" />
                      </Link>
                      <button
                        type="button"
                        onClick={logout}
                        title="Sign out"
                        aria-label="Sign out"
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <LogOut className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {isAnonymous && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        upgradeWithGoogle().catch(() => navigate('/login'));
                      }}
                      className="w-full rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-950/70"
                    >
                      Link Google Account
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-xs text-slate-500 dark:text-slate-400">
                <Link to="/aqua-community" onClick={() => setMobileMenuOpen(false)} className="hover:underline font-medium text-sky-600 dark:text-sky-400">
                  Public Profile
                </Link>
                <Link to="/about" onClick={() => setMobileMenuOpen(false)} className="hover:underline">
                  About
                </Link>
                <Link to="/guidelines" onClick={() => setMobileMenuOpen(false)} className="hover:underline">
                  Guidelines
                </Link>
                <Link to="/terms" onClick={() => setMobileMenuOpen(false)} className="hover:underline">
                  Terms
                </Link>
                <Link to="/privacy" onClick={() => setMobileMenuOpen(false)} className="hover:underline">
                  Privacy
                </Link>
                <Link to="/support" onClick={() => setMobileMenuOpen(false)} className="hover:underline">
                  Support
                </Link>
              </div>
              <p className="px-1 text-xs text-slate-400 dark:text-slate-500">
                Aqua Studio · {new Date().getFullYear()}
              </p>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="min-w-0 flex-1 pb-20 lg:pb-12">
          {firebaseUser && !profile && profileError && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
              <span>{profileError}</span>
              <button
                type="button"
                onClick={() => refreshProfile()}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 whitespace-nowrap shrink-0 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300"
              >
                Retry Connection
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Slim Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-stretch justify-around border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-[#0d1420]/95"
      >
        {[
          { to: '/', label: 'Feed', icon: Home, end: true },
          { to: '/explore', label: 'Explore', icon: Compass, end: false },
          { to: profile ? '/submit' : '/login', label: 'Create', icon: Plus, end: false },
          { to: '/cards', label: 'Cards', icon: AquaCardsIcon, end: false },
          { to: profilePath, label: 'Profile', icon: User, end: false },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.label}
              to={item.to}
              end={item.end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium transition-colors ${
                  isActive
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-sky-600 dark:bg-sky-400"
                    />
                  )}
                  <Icon className="h-5 w-5" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Subtle Floating Back to Top */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Back to top"
        title="Back to top"
        className={`fixed bottom-18 right-4 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-sm backdrop-blur-xs transition-all duration-200 hover:border-sky-400 hover:text-sky-600 lg:bottom-6 lg:right-6 dark:border-slate-700 dark:bg-[#0d1420]/95 dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-400 ${
          showBackToTop
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-3 opacity-0 pointer-events-none'
        }`}
      >
        <ArrowUp className="h-4 w-4" />
      </button>

      <OnboardingModal />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
