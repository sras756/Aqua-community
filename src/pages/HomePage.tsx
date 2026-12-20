import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Code2,
  Gamepad2,
  LayoutGrid,
  List,
  Megaphone,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch } from '../lib/api';
import { db } from '../lib/firebase';
import { formatCount, getInitials, timeAgo } from '../lib/format';
import { getSeasonalThemeMeta } from '../shared/seasonalEvents';
import { isSafeAssetOrHttpUrl } from '../shared/validators';
import { DIVISION_META, POST_TYPES, POST_TYPE_LABELS, type PostType } from '../shared/taxonomy';
import type { AnnouncementItem, MangaScheduleResponse, Post } from '../shared/types';
import { AquaCardsIcon } from '../components/aquaCards/AquaCardsIcon';
import { PostCard } from '../components/feed/PostCard';
import { DailyCheckInWidget } from '../components/feed/DailyCheckInWidget';
import { SeasonalEventWidget } from '../components/feed/SeasonalEventWidget';
import { HomeAquaCardsWidget } from '../components/feed/HomeAquaCardsWidget';
import { HomeCompanionWidget } from '../components/feed/HomeCompanionWidget';
import { TrendingTopicsWidget } from '../components/feed/TrendingTopicsWidget';
import { GoogleNewsWidget } from '../components/feed/GoogleNewsWidget';
import { AquaLogo } from '../components/ui/AquaLogo';
import { SeasonalAccentIcon } from '../components/ui/SeasonalDecor';
import { EmptyState } from '../components/ui/EmptyState';
import { SeoHead } from '../components/seo/SeoHead';

const DENSITY_STORAGE_KEY = 'aqua_feed_density';

export function HomePage() {
  const { profile } = useAuth();
  const { activeSeason } = useTheme();
  const seasonMeta = getSeasonalThemeMeta(activeSeason);
  const [posts, setPosts] = useState<Post[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [recentReading, setRecentReading] = useState<
    NonNullable<MangaScheduleResponse['readerProgress']>['recentProgress']
  >([]);
  const [sort, setSort] = useState<'hot' | 'new' | 'top'>('hot');
  const [division, setDivision] = useState<'all' | 'entertainment' | 'technology'>('all');
  const [feedMode, setFeedMode] = useState<'all' | 'personal'>('all');
  const [source, setSource] = useState<'all' | 'community' | 'standalone'>('all');
  const [postTypeFilter, setPostTypeFilter] = useState<'all' | PostType>('all');
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => {
    try {
      const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
      return saved === 'compact' ? 'compact' : 'comfortable';
    } catch {
      return 'comfortable';
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [railTab, setRailTab] = useState<'daily' | 'trends' | 'news'>('daily');
  const [pulse, setPulse] = useState<{
    members: number;
    communities: number;
    posts: number;
    cardPlayers: number;
  } | null>(null);

  const activeFilterCount =
    (source !== 'all' ? 1 : 0) + (division !== 'all' ? 1 : 0) + (postTypeFilter !== 'all' ? 1 : 0);

  const handleDensityChange = (next: 'comfortable' | 'compact') => {
    setDensity(next);
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  };

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ sort, mode: feedMode, source });
      if (division !== 'all') qs.set('division', division);
      const data = await apiFetch<{ posts: Post[]; announcements: AnnouncementItem[] }>(
        `/api/feed?${qs.toString()}`,
      );
      setPosts(data.posts || []);
      setAnnouncements(data.announcements || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load feed right now.');
    } finally {
      setLoading(false);
    }
  }, [sort, division, feedMode, source]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!profile?.uid) {
      setRecentReading([]);
      return;
    }
    apiFetch<MangaScheduleResponse>('/api/manga/schedule')
      .then((res) => {
        setRecentReading(res.readerProgress?.recentProgress || []);
      })
      .catch(() => setRecentReading([]));
  }, [profile?.uid]);

  useEffect(() => {
    if (profile) return;
    let cancelled = false;
    Promise.allSettled([
      getCountFromServer(query(collection(db, 'users'), where('isSuspended', '==', false))),
      getCountFromServer(query(collection(db, 'communities'), where('visibility', '==', 'public'))),
      getCountFromServer(query(collection(db, 'posts'), where('isDeleted', '==', false))),
      getCountFromServer(query(collection(db, 'acPlayers'), where('uid', '!=', ''))),
    ]).then(([usersRes, commRes, postsRes, acRes]) => {
      if (cancelled) return;
      const members = usersRes.status === 'fulfilled' ? usersRes.value.data().count : 0;
      const communities = commRes.status === 'fulfilled' ? commRes.value.data().count : 0;
      const postsTotal = postsRes.status === 'fulfilled' ? postsRes.value.data().count : 0;
      const cardPlayers = acRes.status === 'fulfilled' ? acRes.value.data().count : 0;
      if (members > 0 || communities > 0 || postsTotal > 0 || cardPlayers > 0) {
        setPulse({ members, communities, posts: postsTotal, cardPlayers });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const homeStructuredData =
    typeof window !== 'undefined'
      ? {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: 'Aqua Community',
          applicationCategory: 'SocialNetworkingApplication',
          operatingSystem: 'Web',
          url: `${window.location.origin}${import.meta.env.BASE_URL || '/'}`,
          description:
            'Aqua Community by Aqua Studio unites anime, manga, and drama fans with vibe coders, software engineers, and indie game creators.',
          publisher: {
            '@type': 'Organization',
            name: 'Aqua Studio',
          },
        }
      : null;

  return (
    <div className="aqua-page-enter grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <SeoHead
        rawTitle
        title="Aqua Community — Entertainment & Tech Creator Hub"
        description="Explore live discussions, vibe coding prompts, indie game devlogs, watchlists, and creator communities on Aqua Community by Aqua Studio."
        structuredData={homeStructuredData}
      />
      <div className="space-y-4">
        {/* Announcements */}
        {announcements.map((ann) => (
          <div
            key={ann.id}
            className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900/60 dark:bg-sky-950/30"
          >
            <div className="flex items-start gap-3">
              <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {ann.title}
                </h2>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">{ann.body}</p>
              </div>
            </div>
          </div>
        ))}

        {/* Split Editorial Hero (Signed Out) OR Quick Post Composer Bar (Signed In) */}
        {!profile ? (
              <section className={`overflow-hidden rounded-xl border ${seasonMeta.borderClass} bg-white dark:bg-[#0d1420]`}>
                <div className="grid items-stretch md:grid-cols-[1.25fr_1fr]">
                  <div className="flex flex-col justify-between p-5 sm:p-6">
                    <div>
                      <div className={`flex items-center gap-2 text-xs font-semibold ${seasonMeta.accentTextClass}`}>
                        <SeasonalAccentIcon season={activeSeason} className="h-4 w-4 shrink-0" />
                        <span>Aqua Studio</span>
                        <span aria-hidden="true">·</span>
                        <span>{seasonMeta.badge}</span>
                      </div>
                      <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
                        {seasonMeta.heroTitle}
                      </h1>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        {seasonMeta.subtitle}
                      </p>
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      <Link
                        to="/explore"
                        className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 ${seasonMeta.primaryButtonClass}`}
                      >
                        Explore Communities
                      </Link>
                      <Link
                        to="/cards"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <AquaCardsIcon className="h-4 w-4 text-sky-600 dark:text-cyan-400" />
                        Aqua Cards
                      </Link>
                      <Link
                        to="/manga"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <BookOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                        Manga &amp; Read
                      </Link>
                    </div>
                  </div>
                  <div className="relative min-h-[190px] bg-gradient-to-br from-emerald-800 via-sky-800 to-slate-900">
                    <img
                      src={`${import.meta.env.BASE_URL}src/assets/images/aqua_hero_banner_1795875406970.jpg`}
                      alt="Aqua Community architectural workspace"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent md:bg-gradient-to-l" />
                  </div>
                </div>
                {pulse && (
                  <div className="grid grid-cols-2 divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800 dark:bg-[#070b12]/70">
                    <div className="px-4 py-2.5">
                      <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCount(pulse.members)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Active members</p>
                    </div>
                    <div className="px-4 py-2.5">
                      <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCount(pulse.communities)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Public communities</p>
                    </div>
                    <div className="px-4 py-2.5">
                      <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCount(pulse.posts)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Community posts</p>
                    </div>
                    <Link
                      to="/cards"
                      className="px-4 py-2.5 transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/40"
                    >
                      <p className="font-mono text-sm font-semibold tabular-nums text-sky-700 dark:text-cyan-400">
                        {formatCount(pulse.cardPlayers)}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Aqua Cards players</p>
                    </Link>
                  </div>
                )}
              </section>
            ) : (
              <div className={`rounded-xl border ${seasonMeta.borderClass} bg-white p-3.5 dark:bg-[#0d1420]`}>
                <div className={`mb-2 flex items-center justify-between text-[11px] font-medium ${seasonMeta.accentTextClass}`}>
                  <span className="inline-flex items-center gap-1.5">
                    <SeasonalAccentIcon season={activeSeason} className="h-3.5 w-3.5 shrink-0" />
                    <span>{seasonMeta.greeting}, {profile.displayName}</span>
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {profile.avatarUrl && isSafeAssetOrHttpUrl(profile.avatarUrl) ? (
                    <img
                      src={profile.avatarUrl}
                      alt={profile.displayName}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-600 text-xs font-semibold text-white">
                      {getInitials(profile.displayName)}
                    </div>
                  )}
                  <Link
                    to="/submit"
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-500 transition-colors hover:border-sky-400 hover:bg-white dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-400 dark:hover:border-sky-500"
                  >
                    Share a public post — with or without a community...
                  </Link>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                  <Link
                    to="/submit?type=text"
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Discussion
                  </Link>
                  <Link
                    to="/submit?type=vibe_prompt"
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                    Vibe Prompt
                  </Link>
                  <Link
                    to="/submit?type=code"
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Code2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Code Snippet
                  </Link>
                  <Link
                    to="/submit?type=devlog"
                    className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Gamepad2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Game Devlog
                  </Link>
                  <Link
                    to="/cards"
                    className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-50 whitespace-nowrap shrink-0 dark:text-cyan-400 dark:hover:bg-sky-950/50"
                  >
                    <AquaCardsIcon className="h-3.5 w-3.5" />
                    Aqua Cards
                  </Link>
                </div>
              </div>
            )}

        {/* Continue Reading Strip (Real Manga Reading Progress) */}
        {profile && recentReading.length > 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <BookOpen className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                <span>Continue Reading</span>
              </div>
              <Link
                to="/manga"
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                Library <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {recentReading.slice(0, 3).map((item) => (
                <Link
                  key={item.seriesId}
                  to={`/manga/${item.seriesSlug}/chapter/${item.lastChapterId}`}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 p-2 transition-colors hover:border-sky-300 hover:bg-sky-50/40 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-sky-800"
                >
                  <div className="h-11 w-8 shrink-0 overflow-hidden rounded bg-slate-800">
                    {item.seriesCoverUrl && isSafeAssetOrHttpUrl(item.seriesCoverUrl) ? (
                      <img
                        src={item.seriesCoverUrl}
                        alt={item.seriesTitle}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[9px] font-bold text-sky-300">
                        {item.seriesFormat.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {item.seriesTitle}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {item.seriesFormat} · Page {item.lastPageIndex + 1} · {timeAgo(item.updatedAt)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Streamlined Feed Toolbar */}
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {profile && (
                <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setFeedMode('all')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      feedMode === 'all'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    All Feed
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedMode('personal')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      feedMode === 'personal'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    Following
                  </button>
                </div>
              )}

              <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                {(['hot', 'new', 'top'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSort(s)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                      sort === s
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filtersOpen || activeFilterCount > 0
                    ? 'border-sky-400 bg-sky-50 text-sky-700 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="font-mono text-[11px] font-bold tabular-nums">
                    ({activeFilterCount})
                  </span>
                )}
              </button>

              {/* Density Selector */}
              <div
                className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
                role="group"
                aria-label="Feed density"
              >
                <button
                  type="button"
                  onClick={() => handleDensityChange('comfortable')}
                  title="Comfortable view"
                  aria-label="Comfortable view"
                  className={`rounded-md p-1.5 transition-colors ${
                    density === 'comfortable'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDensityChange('compact')}
                  title="Compact view"
                  aria-label="Compact view"
                  className={`rounded-md p-1.5 transition-colors ${
                    density === 'compact'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {filtersOpen && (
            <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                    {([
                      ['all', 'All Sources'],
                      ['community', 'Communities'],
                      ['standalone', 'Personal'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setSource(val)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          source === val
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                    {(['all', 'entertainment', 'technology'] as const).map((div) => (
                      <button
                        key={div}
                        type="button"
                        onClick={() => setDivision(div)}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                          division === div
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {div === 'all' ? 'All Divisions' : div}
                      </button>
                    ))}
                  </div>
                </div>

                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSource('all');
                      setDivision('all');
                      setPostTypeFilter('all');
                    }}
                    className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Reset filters
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setPostTypeFilter('all')}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    postTypeFilter === 'all'
                      ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-500/70 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  All Formats
                </button>
                {POST_TYPES.map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setPostTypeFilter(pt)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      postTypeFilter === pt
                        ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-500/70 dark:bg-sky-950/50 dark:text-sky-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {POST_TYPE_LABELS[pt]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Feed Stream */}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={loadFeed}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-[#0d1420] dark:text-red-300"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}

        {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]"
                  />
                ))}
              </div>
            ) : (() => {
              const visiblePosts =
                postTypeFilter === 'all' ? posts : posts.filter((p) => p.postType === postTypeFilter);

              if (visiblePosts.length === 0 && !error) {
                return (
                  <EmptyState
                    title={
                      postTypeFilter !== 'all'
                        ? `No ${POST_TYPE_LABELS[postTypeFilter]} posts in this view`
                        : feedMode === 'personal'
                        ? 'Your personalized feed is waiting'
                        : source === 'standalone'
                        ? 'No personal posts yet'
                        : 'No public posts in this feed yet'
                    }
                    description={
                      postTypeFilter !== 'all'
                        ? 'Switch back to All Formats or publish a post in this format.'
                        : feedMode === 'personal'
                        ? 'Join communities or follow creators to populate your personal feed, or switch to All Feed.'
                        : 'Publish a personal post directly or start a discussion inside a community.'
                    }
                    actionLabel={
                      postTypeFilter !== 'all'
                        ? 'Show All Formats'
                        : profile
                        ? 'Create Public Post'
                        : 'Browse Communities'
                    }
                    onAction={postTypeFilter !== 'all' ? () => setPostTypeFilter('all') : undefined}
                    actionTo={postTypeFilter === 'all' ? (profile ? '/submit' : '/c') : undefined}
                  />
                );
              }

              return (
                <div className={density === 'compact' ? 'space-y-2.5' : 'space-y-4'}>
                  {visiblePosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      compact
                      density={density}
                      onUpdated={(next) =>
                        setPosts((prev) => prev.map((p) => (p.id === next.id ? next : p)))
                      }
                    />
                  ))}
                </div>
              );
            })()}
      </div>

      {/* Right Context Column (Slimmer Workspace Card + Tabbed Widgets) */}
      <aside className="space-y-4">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="relative h-20 bg-gradient-to-br from-sky-700 via-cyan-700 to-slate-900">
            <img
              src={`${import.meta.env.BASE_URL}src/assets/images/aqua_hero_banner_1795875406970.jpg`}
              alt="Aqua Community by Aqua Studio"
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
            <div className="absolute bottom-2.5 left-4 flex items-center gap-2 text-white">
              <AquaLogo className="h-6 w-6 shadow-sm" />
              <span className="text-sm font-bold tracking-tight">Aqua Community</span>
            </div>
          </div>
          <div className="p-3.5">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Entertainment &amp; tech creator hub by Aqua Studio — anime, manga, vibe coding, and indie devlogs.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                to="/submit"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Post
              </Link>
              <Link
                to="/aqua-community"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Public Profile
              </Link>
            </div>
          </div>
        </div>

        {/* Tabbed Right-Rail Widgets */}
        <div className="space-y-3">
          <div
            className="grid grid-cols-3 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#0d1420]"
            role="tablist"
            aria-label="Community widgets"
          >
            {([
              ['daily', 'Daily'],
              ['trends', 'Trends'],
              ['news', 'News'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={railTab === key}
                onClick={() => setRailTab(key)}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  railTab === key
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {railTab === 'daily' && (
            <div className="space-y-4">
              <HomeAquaCardsWidget />
              <SeasonalEventWidget />
              <DailyCheckInWidget />
              <HomeCompanionWidget />
            </div>
          )}

          {railTab === 'trends' && (
            <div className="space-y-4">
              <TrendingTopicsWidget posts={posts} loadingFeed={loading} />
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Platform Divisions
                </h3>
                <div className="mt-3 space-y-3 text-sm">
                  <div>
                    <Link
                      to="/explore?division=entertainment"
                      className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      {DIVISION_META.entertainment.label}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Anime, Manga, Manhwa, Donghua, K-drama, J-drama, C-drama &amp; global series
                    </p>
                  </div>
                  <div className="border-t border-slate-100 pt-3 dark:border-slate-800/80">
                    <Link
                      to="/explore?division=technology"
                      className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      {DIVISION_META.technology.label}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Vibe Coding, AI programming, Web, Mobile, Game Dev &amp; Open Source
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {railTab === 'news' && <GoogleNewsWidget />}
        </div>
      </aside>
    </div>
  );
}
