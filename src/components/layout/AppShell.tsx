import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  BookOpen,
  Compass,
  FolderGit2,
  Home,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Moon,
  Newspaper,
  Plus,
  Search,
  Settings,
  Sun,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useRealtime } from '../../contexts/RealtimeContext';
import { getInitials } from '../../lib/format';
import { isSafeAssetOrHttpUrl } from '../../shared/validators';
import { AquaLogo } from '../ui/AquaLogo';
import { CommandPalette } from '../ui/CommandPalette';
import { OnboardingModal } from '../ui/OnboardingModal';
import { SidebarNewsletter } from './SidebarNewsletter';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, loading, profileError, isAnonymous, upgradeWithGoogle, logout, refreshProfile } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { unreadNotifications } = useRealtime();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const sidebarItems = [
    { to: '/', label: 'Home Feed', icon: Home },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/manga', label: 'Manga & Read', icon: BookOpen },
    { to: '/newspaper', label: 'Newspaper', icon: Newspaper },
    { to: '/c', label: 'Communities', icon: Users },
    { to: '/showcase', label: 'Dev Showcase', icon: FolderGit2 },
    { to: '/ads', label: 'Sponsored Ads', icon: Megaphone },
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { to: '/search', label: 'Search', icon: Search },
    ...(profile?.username
      ? [
          { to: `/u/${profile.username}?tab=watchlists`, label: 'Watchlists', icon: Tv },
          { to: '/bookmarks', label: 'Bookmarks', icon: Bookmark },
          { to: '/messages', label: 'Messages', icon: MessageCircle },
          { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
          { to: '/settings', label: 'Settings', icon: Settings },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Strictly 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/90 backdrop-blur-md dark:border-slate-800/90 dark:bg-slate-900/90">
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
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Feed
            </NavLink>
            <NavLink
              to="/explore"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Explore
            </NavLink>
            <NavLink
              to="/newspaper"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Newspaper
            </NavLink>
            <NavLink
              to="/c"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-white ${
                  isActive ? 'font-semibold text-sky-600 dark:text-sky-400' : ''
                }`
              }
            >
              Communities
            </NavLink>
            <NavLink
              to="/showcase"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 transition-colors hover:text-slate-900 dark:hover:text-white ${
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <Plus className="h-4 w-4" />
                <span>Create Post</span>
              </button>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1440px] gap-6 px-4 py-6 sm:px-6">
        {/* Left Workspace Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-0 top-16 z-30 block overflow-y-auto bg-white p-4 dark:bg-slate-950' : 'hidden'
          } w-full shrink-0 lg:sticky lg:top-22 lg:block lg:max-h-[calc(100vh-7rem)] lg:w-60 lg:overflow-y-auto lg:bg-transparent lg:p-0 lg:pr-1`}
        >
          <div className="flex h-full flex-col justify-between">
            <div className="space-y-1">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                          isActive
                            ? 'bg-sky-50/90 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                        }`
                      }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {'badge' in item && item.badge ? (
                      <span className="font-mono text-xs font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                );
              })}

              <div className="my-3 border-t border-slate-200 dark:border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setPaletteOpen(true);
                }}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
              >
                <span className="flex items-center gap-2.5">
                  <Search className="h-4 w-4" />
                  <span>Quick Jump</span>
                </span>
                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">⌘K</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
              </button>
            </div>

            <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <SidebarNewsletter />
              {profile && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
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
        <main className="min-w-0 flex-1 pb-12">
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

      <OnboardingModal />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
