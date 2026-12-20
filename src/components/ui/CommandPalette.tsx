import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRightLeft,
  BadgeCheck,
  Bell,
  Bookmark,
  BookOpen,
  Compass,
  FileText,
  FolderGit2,
  Gauge,
  Home,
  Layers,
  MessageCircle,
  Moon,
  Newspaper,
  PackageOpen,
  Plus,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Store,
  Sun,
  Swords,
  Trophy,
  Tv,
  User,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { apiFetch } from '../../lib/api';
import { AQUA_CARD_CATALOGUE } from '../../shared/aquaCards/catalogue';
import { DIMENSION_MAP, RARITY_MAP } from '../../shared/aquaCards/constants';
import { AquaCardsIcon } from '../aquaCards/AquaCardsIcon';
import { useAnimatedPresence } from './Transition';
import type { Community, MangaSeries, Post, ShowcaseProject, UserCollection, UserProfile } from '../../shared/types';

interface PaletteItem {
  id: string;
  section: 'Quick Actions' | 'Aqua Cards' | 'Manga & Read' | 'Collections' | 'Communities' | 'Posts' | 'Members' | 'Showcase';
  label: string;
  sublabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { profile } = useAuth();
  const { theme, toggleTheme, setSeasonalOverride } = useTheme();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<{
    posts: Post[];
    communities: Community[];
    users: UserProfile[];
    projects: ShowcaseProject[];
    manga: MangaSeries[];
    collections: UserCollection[];
  }>({ posts: [], communities: [], users: [], projects: [], manga: [], collections: [] });

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setResults({ posts: [], communities: [], users: [], projects: [], manga: [], collections: [] });
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults({ posts: [], communities: [], users: [], projects: [], manga: [], collections: [] });
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const [searchRes, mangaRes, collectionsRes] = await Promise.all([
          apiFetch<{
            posts: Post[];
            communities: Community[];
            users: UserProfile[];
            projects: ShowcaseProject[];
          }>(`/api/search?q=${encodeURIComponent(q)}`),
          apiFetch<{ series: MangaSeries[] }>(`/api/manga?q=${encodeURIComponent(q)}`).catch(() => ({
            series: [] as MangaSeries[],
          })),
          apiFetch<{ collections: UserCollection[] }>(`/api/collections?q=${encodeURIComponent(q)}`).catch(
            () => ({ collections: [] as UserCollection[] }),
          ),
        ]);
        if (!cancelled) {
          setResults({
            posts: (searchRes.posts || []).slice(0, 5),
            communities: (searchRes.communities || []).slice(0, 4),
            users: (searchRes.users || []).slice(0, 4),
            projects: (searchRes.projects || []).slice(0, 4),
            manga: (mangaRes.series || []).slice(0, 4),
            collections: (collectionsRes.collections || []).slice(0, 4),
          });
        }
      } catch {
        if (!cancelled) {
          setResults({ posts: [], communities: [], users: [], projects: [], manga: [], collections: [] });
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const items: PaletteItem[] = useMemo(() => {
    const go = (to: string) => () => {
      onClose();
      navigate(to);
    };

    const navActions: PaletteItem[] = [
      { id: 'nav-home', section: 'Quick Actions', label: 'Home Feed', sublabel: 'Latest posts across divisions', icon: Home, onSelect: go('/') },
      { id: 'nav-explore', section: 'Quick Actions', label: 'Explore Divisions', sublabel: 'Entertainment & Technology', icon: Compass, onSelect: go('/explore') },
      { id: 'nav-cards', section: 'Aqua Cards', label: 'Aqua Cards Home', sublabel: 'The First Rift — Series 001 (300 cards)', icon: AquaCardsIcon, onSelect: go('/cards') },
      { id: 'nav-cards-library', section: 'Aqua Cards', label: 'Card Library', sublabel: 'Browse & filter all 300 digital cards', icon: BookOpen, onSelect: go('/cards/library') },
      { id: 'nav-cards-collection', section: 'Aqua Cards', label: 'Card Collection', sublabel: 'Inspect owned cards & editions', icon: Layers, onSelect: go('/cards/collection') },
      { id: 'nav-cards-packs', section: 'Aqua Cards', label: 'Pack Opening', sublabel: 'Claim starter, daily & booster packs', icon: PackageOpen, onSelect: go('/cards/packs') },
      { id: 'nav-cards-shop', section: 'Aqua Cards', label: 'Card Shop', sublabel: 'Spend Aqua Shards on packs & bundles', icon: ShoppingBag, onSelect: go('/cards/shop') },
      { id: 'nav-cards-decks', section: 'Aqua Cards', label: 'Deck Builder', sublabel: 'Construct 40-card tactical decks', icon: Shield, onSelect: go('/cards/decks') },
      { id: 'nav-cards-arena', section: 'Aqua Cards', label: 'Battle Arena', sublabel: 'Play Aqua Combat matches & climb ranks', icon: Swords, onSelect: go('/cards/arena') },
      { id: 'nav-cards-rankings', section: 'Aqua Cards', label: 'Player Rankings', sublabel: 'Live competitive Aqua Cards leaderboard', icon: Trophy, onSelect: go('/cards/rankings') },
      { id: 'nav-cards-trading', section: 'Aqua Cards', label: 'Trading Centre', sublabel: 'Send & accept direct card trade offers', icon: ArrowRightLeft, onSelect: go('/cards/trading') },
      { id: 'nav-cards-market', section: 'Aqua Cards', label: 'Card Marketplace', sublabel: 'Buy & sell duplicates for Aqua Shards', icon: Store, onSelect: go('/cards/marketplace') },
      { id: 'nav-cards-tournaments', section: 'Aqua Cards', label: 'Tournaments', sublabel: 'Join seasonal Aqua Cards brackets', icon: Trophy, onSelect: go('/cards/tournaments') },
      { id: 'nav-cards-news', section: 'Aqua Cards', label: 'Game News', sublabel: 'Patch notes, sets & Studio updates', icon: Newspaper, onSelect: go('/cards/news') },
      { id: 'nav-cards-profile', section: 'Aqua Cards', label: 'My Game Profile', sublabel: 'Record, rank tier & achievements', icon: UserCircle2, onSelect: go('/cards/profile') },
      { id: 'nav-public-profile', section: 'Quick Actions', label: 'Official Public Profile', sublabel: 'Live Aqua Community overview & links', icon: BadgeCheck, onSelect: go('/aqua-community') },
      { id: 'nav-manga', section: 'Quick Actions', label: 'Manga & Read', sublabel: 'Library, schedule, connectors & artist studio', icon: BookOpen, onSelect: go('/manga') },
      { id: 'nav-collections', section: 'Quick Actions', label: 'Curated Collections', sublabel: 'Reading lists, project stacks & archives', icon: Layers, onSelect: go('/collections') },
      { id: 'nav-newspaper', section: 'Quick Actions', label: 'Aqua Chronicle Newspaper', sublabel: 'Live Google News & community front page', icon: Newspaper, onSelect: go('/newspaper') },
      { id: 'nav-communities', section: 'Quick Actions', label: 'Communities Directory', sublabel: 'Browse or launch a community', icon: Users, onSelect: go('/c') },
      { id: 'nav-showcase', section: 'Quick Actions', label: 'Developer Showcase', sublabel: 'Published sites, repos & games', icon: FolderGit2, onSelect: go('/showcase') },
      { id: 'nav-pagespeed', section: 'Quick Actions', label: 'PageSpeed Insights Lab', sublabel: 'Audit Core Web Vitals & Lighthouse scores', icon: Gauge, onSelect: go('/pagespeed') },
      { id: 'nav-leaderboard', section: 'Quick Actions', label: 'Leaderboard & Ranks', sublabel: 'Top contributors, communities & badges', icon: Trophy, onSelect: go('/leaderboard') },
      { id: 'nav-search', section: 'Quick Actions', label: 'Full Search Page', sublabel: 'Semantic & keyword search across Aqua Community', icon: Search, onSelect: go(query.trim() ? `/search?q=${encodeURIComponent(query.trim())}` : '/search') },
      { id: 'act-submit', section: 'Quick Actions', label: 'Create Post', sublabel: 'Discussion, Vibe Prompt, Code or Devlog', icon: Plus, onSelect: go('/submit') },
      ...(profile?.username
        ? [
            { id: 'nav-watchlist', section: 'Quick Actions' as const, label: 'My Watchlists', sublabel: 'Track anime, manga & dramas', icon: Tv, onSelect: go(`/u/${profile.username}?tab=watchlists`) },
            { id: 'nav-bookmarks', section: 'Quick Actions' as const, label: 'Bookmarks', sublabel: 'Saved threads & Markdown export', icon: Bookmark, onSelect: go('/bookmarks') },
            { id: 'nav-messages', section: 'Quick Actions' as const, label: 'Messages', sublabel: 'Direct & group chats', icon: MessageCircle, onSelect: go('/messages') },
            { id: 'nav-notifications', section: 'Quick Actions' as const, label: 'Notifications', sublabel: 'Replies, mentions & votes', icon: Bell, onSelect: go('/notifications') },
            { id: 'nav-settings', section: 'Quick Actions' as const, label: 'Account Settings', sublabel: 'Profile, privacy & preferences', icon: Settings, onSelect: go('/settings') },
          ]
        : []),
      {
        id: 'act-theme',
        section: 'Quick Actions',
        label: theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        sublabel: 'Toggle color appearance',
        icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => {
          toggleTheme();
          onClose();
        },
      },
      {
        id: 'act-season-newyear',
        section: 'Quick Actions',
        label: 'Event Mode: New Year Celebration',
        sublabel: 'Switch UI to New Year fireworks, countdown & goal tracker',
        icon: Plus,
        onSelect: () => {
          setSeasonalOverride('newyear');
          onClose();
        },
      },
      {
        id: 'act-season-ramadan',
        section: 'Quick Actions',
        label: 'Event Mode: Ramadan Mubarak',
        sublabel: 'Switch UI to Ramadan lanterns, Suhoor/Iftar timer & Tasbih',
        icon: Moon,
        onSelect: () => {
          setSeasonalOverride('ramadan');
          onClose();
        },
      },
      {
        id: 'act-season-auto',
        section: 'Quick Actions',
        label: 'Event Mode: Auto Calendar Detection',
        sublabel: 'Switch automatically for Christmas, New Year, and Ramadan',
        icon: Compass,
        onSelect: () => {
          setSeasonalOverride('auto');
          onClose();
        },
      },
    ];

    const qLower = query.trim().toLowerCase();
    const filteredActions = qLower
      ? navActions.filter(
          (a) =>
            a.label.toLowerCase().includes(qLower) ||
            (a.sublabel || '').toLowerCase().includes(qLower),
        )
      : navActions.slice(0, 10);

    const mangaItems: PaletteItem[] = results.manga.map((m) => ({
      id: `manga-${m.id}`,
      section: 'Manga & Read',
      label: m.title,
      sublabel: `${m.format} · ${m.status} · ${m.chaptersCount} chapters`,
      icon: BookOpen,
      onSelect: go(`/manga/${m.slug}`),
    }));

    const collectionItems: PaletteItem[] = results.collections.map((c) => ({
      id: `col-${c.id}`,
      section: 'Collections',
      label: c.title,
      sublabel: `${c.itemsCount} items · by @${c.ownerUsername}`,
      icon: Layers,
      onSelect: go(`/collections?id=${encodeURIComponent(c.id)}`),
    }));

    const communityItems: PaletteItem[] = results.communities.map((c) => ({
      id: `com-${c.id}`,
      section: 'Communities',
      label: `${c.name} (c/${c.slug})`,
      sublabel: `${c.category} · ${c.memberCount} members`,
      icon: Users,
      onSelect: go(`/c/${c.slug}`),
    }));

    const postItems: PaletteItem[] = results.posts.map((p) => ({
      id: `post-${p.id}`,
      section: 'Posts',
      label: p.title,
      sublabel: `${p.communitySlug ? `c/${p.communitySlug}` : 'Personal'} · @${p.authorUsername}`,
      icon: FileText,
      onSelect: go(p.communitySlug ? `/c/${p.communitySlug}/post/${p.id}` : `/post/${p.id}`),
    }));

    const userItems: PaletteItem[] = results.users.map((u) => ({
      id: `user-${u.uid}`,
      section: 'Members',
      label: `${u.displayName} (@${u.username})`,
      sublabel: `${u.reputation} reputation`,
      icon: User,
      onSelect: go(`/u/${u.username}`),
    }));

    const projectItems: PaletteItem[] = results.projects.map((pr) => ({
      id: `proj-${pr.id}`,
      section: 'Showcase',
      label: pr.title,
      sublabel: `${pr.status} · ${pr.category}`,
      icon: FolderGit2,
      onSelect: go('/showcase'),
    }));

    const matchedCards: PaletteItem[] =
      qLower.length >= 2
        ? AQUA_CARD_CATALOGUE.filter(
            (card) =>
              card.name.toLowerCase().includes(qLower) ||
              card.id.toLowerCase().includes(qLower) ||
              card.title.toLowerCase().includes(qLower) ||
              card.dimension.toLowerCase().includes(qLower) ||
              card.category.toLowerCase().includes(qLower) ||
              RARITY_MAP[card.rarity].label.toLowerCase().includes(qLower),
          )
            .slice(0, 6)
            .map((card) => ({
              id: `ac-${card.id}`,
              section: 'Aqua Cards' as const,
              label: `${card.name} (${card.id})`,
              sublabel: `${DIMENSION_MAP[card.dimension].name} · ${RARITY_MAP[card.rarity].label} ${card.category}`,
              icon: AquaCardsIcon,
              onSelect: go(`/cards/library?q=${encodeURIComponent(card.id)}&card=${encodeURIComponent(card.id)}`),
            }))
        : [];

    return [
      ...matchedCards,
      ...mangaItems,
      ...collectionItems,
      ...communityItems,
      ...postItems,
      ...userItems,
      ...projectItems,
      ...filteredActions,
    ];
  }, [navigate, onClose, profile?.username, query, results, setSeasonalOverride, theme, toggleTheme]);

  useEffect(() => {
    setActiveIndex((idx) => (items.length === 0 ? 0 : Math.min(idx, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (items.length === 0 ? 0 : (i + 1) % items.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (items.length === 0 ? 0 : (i - 1 + items.length) % items.length));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onClose]);

  const { mounted, visible } = useAnimatedPresence(open, 200);

  if (!mounted) return null;

  const grouped = new Map<PaletteItem['section'], Array<{ item: PaletteItem; globalIdx: number }>>();
  items.forEach((item, idx) => {
    const arr = grouped.get(item.section) || [];
    arr.push({ item, globalIdx: idx });
    grouped.set(item.section, arr);
  });

  return (
    <div
      className={`fixed inset-0 z-50 flex items-start justify-center px-4 pt-16 sm:pt-20 backdrop-blur-xs transition-opacity duration-200 ease-out ${
        visible ? 'bg-slate-950/65 opacity-100' : 'bg-slate-950/0 opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl transition-all duration-200 ease-out dark:border-slate-800 dark:bg-[#0d1420] ${
          visible ? 'translate-y-0 scale-100 opacity-100' : '-translate-y-2 scale-95 opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search cards (AC-001), posts, manga, c/communities, @members..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          {searching && (
            <span className="shrink-0 text-xs text-slate-400">Searching...</span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching pages or community records found.
            </p>
          ) : (
            Array.from(grouped.entries()).map(([section, entries]) => (
              <div key={section} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {section}
                </div>
                {entries.map(({ item, globalIdx }) => {
                  const Icon = item.icon;
                  const active = globalIdx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(globalIdx)}
                      onClick={item.onSelect}
                      className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-100'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.label}</p>
                        {item.sublabel && (
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {item.sublabel}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
          <span>Use ↑↓ to navigate, Enter to open, Esc to close</span>
          <span className="font-mono">Ctrl/⌘ + K</span>
        </div>
      </div>
    </div>
  );
}
