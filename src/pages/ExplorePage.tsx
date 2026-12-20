import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowBigUp, ArrowRight, ExternalLink, RefreshCw, Search, Trophy } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatCount, getInitials } from '../lib/format';
import { AQUA_CARDS_BRAND, DIMENSIONS } from '../shared/aquaCards/constants';
import { DIVISION_META, type DivisionId } from '../shared/taxonomy';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import type { Community, Post, ShowcaseProject } from '../shared/types';
import { AquaCardsIcon } from '../components/aquaCards/AquaCardsIcon';
import { PostCard } from '../components/feed/PostCard';
import { TrendingTopicsWidget } from '../components/feed/TrendingTopicsWidget';
import { EmptyState } from '../components/ui/EmptyState';
import { SeoHead } from '../components/seo/SeoHead';

export function ExplorePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialDiv = searchParams.get('division') === 'entertainment' ? 'entertainment' : searchParams.get('division') === 'technology' ? 'technology' : 'entertainment';
  const [division, setDivision] = useState<DivisionId>(initialDiv);
  const [category, setCategory] = useState<string>(searchParams.get('category') || '');
  const [trendingCommunities, setTrendingCommunities] = useState<Community[]>([]);
  const [risingPosts, setRisingPosts] = useState<Post[]>([]);
  const [showcaseHighlights, setShowcaseHighlights] = useState<ShowcaseProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [communityFilter, setCommunityFilter] = useState('');

  const filteredCommunities = useMemo(() => {
    const q = communityFilter.trim().toLowerCase();
    if (!q) return trendingCommunities;
    return trendingCommunities.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q),
    );
  }, [communityFilter, trendingCommunities]);

  const loadExplore = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ division });
      if (category) qs.set('category', category);
      const data = await apiFetch<{
        trendingCommunities: Community[];
        risingPosts: Post[];
        showcaseHighlights: ShowcaseProject[];
      }>(`/api/explore?${qs.toString()}`);
      setTrendingCommunities(data.trendingCommunities || []);
      setRisingPosts(data.risingPosts || []);
      setShowcaseHighlights(data.showcaseHighlights || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Explore right now.');
    } finally {
      setLoading(false);
    }
  }, [division, category]);

  useEffect(() => {
    loadExplore();
  }, [loadExplore]);

  const handleSelectDivision = (next: DivisionId) => {
    setDivision(next);
    setCategory('');
    setSearchParams({ division: next });
  };

  const bannerImg =
    division === 'entertainment'
      ? `${import.meta.env.BASE_URL}src/assets/images/division_entertainment_banner_1795875407666.jpg`
      : `${import.meta.env.BASE_URL}src/assets/images/division_technology_banner_1795875407621.jpg`;

  const exploreTitle = category
    ? `${category} — Explore ${DIVISION_META[division].label}`
    : `Explore ${DIVISION_META[division].label}`;

  return (
    <div className="aqua-page-enter space-y-6">
      <SeoHead
        title={exploreTitle}
        description={DIVISION_META[division].subtitle}
        image={bannerImg}
      />
      {/* Division Switcher + Hero Banner */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="relative h-48 bg-gradient-to-br from-sky-800 via-cyan-800 to-slate-900 sm:h-56">
          <img
            src={bannerImg}
            alt={DIVISION_META[division].label}
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-white sm:text-3xl">
                  Explore {DIVISION_META[division].label}
                </h1>
                <p className="mt-1 max-w-2xl text-sm text-slate-200">
                  {DIVISION_META[division].subtitle}
                </p>
              </div>
              <div className="flex items-center rounded-lg bg-slate-900/80 p-1 backdrop-blur-xs">
                {(['entertainment', 'technology'] as const).map((div) => (
                  <button
                    key={div}
                    type="button"
                    onClick={() => handleSelectDivision(div)}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                      division === div
                        ? 'bg-white text-slate-900'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    {div}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 p-3 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setCategory('')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              category === ''
                ? 'bg-sky-600 text-white dark:bg-sky-500'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            All Categories
          </button>
          {DIVISION_META[division].categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'bg-sky-600 text-white dark:bg-sky-500'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {!loading && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#070b12]/70 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCount(trendingCommunities.length)}
                </strong>{' '}
                active communities
              </span>
              <span>
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCount(trendingCommunities.reduce((acc, c) => acc + c.memberCount, 0))}
                </strong>{' '}
                cumulative members
              </span>
              <span>
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCount(risingPosts.length)}
                </strong>{' '}
                rising discussions
              </span>
            </div>
            <Link
              to="/leaderboard"
              className="inline-flex items-center gap-1.5 font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>View Community Leaderboard →</span>
            </Link>
          </div>
        )}
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={loadExplore}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Trending Communities */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Communities
          </h2>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-3 sm:flex-initial">
            {trendingCommunities.length > 0 && (
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={communityFilter}
                  onChange={(e) => setCommunityFilter(e.target.value)}
                  placeholder="Filter communities..."
                  aria-label="Filter communities"
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-100"
                />
              </div>
            )}
            <Link to="/c" className="text-sm font-medium text-sky-600 hover:underline whitespace-nowrap shrink-0 dark:text-sky-400">
              View Directory →
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
            ))}
          </div>
        ) : trendingCommunities.length === 0 ? (
          <EmptyState
            title="No communities in this category yet"
            description="Be the first to launch a dedicated community for this topic on Aqua Community."
            actionLabel="Create Community"
            actionTo="/c?create=1"
          />
        ) : filteredCommunities.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-400">
            No communities match &ldquo;{communityFilter}&rdquo;.{' '}
            <button
              type="button"
              onClick={() => setCommunityFilter('')}
              className="font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Clear filter
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCommunities.map((com) => (
              <Link
                key={com.id}
                to={`/c/${com.slug}`}
                className="flex items-start gap-3.5 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-sky-500"
              >
                {com.iconUrl && isSafeAssetOrHttpUrl(com.iconUrl) ? (
                  <img
                    src={com.iconUrl}
                    alt={com.name}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-xs font-bold text-white dark:bg-sky-500">
                    {getInitials(com.name)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span>{com.category}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="tabular-nums">{com.memberCount} members</span>
                  </div>
                  <h3 className="mt-0.5 truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                    {com.name}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
                    {com.description}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Aqua Cards Series 001 + Manga Reading Shortcut */}
      {division === 'entertainment' && (
        <div className="space-y-4">
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <AquaCardsIcon className="h-4 w-4 text-sky-600 dark:text-cyan-400" />
                  <span>{AQUA_CARDS_BRAND.gameName} — {AQUA_CARDS_BRAND.seriesName}</span>
                </h2>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                  Explore 300 original cards across five dimensions, build 40-card decks, and compete in the Battle Arena.
                </p>
              </div>
              <Link
                to="/cards"
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <span>Open Aqua Cards</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {DIMENSIONS.map((dim) => (
                <Link
                  key={dim.id}
                  to={`/cards/library?dimension=${dim.id}`}
                  className="group relative aspect-[4/3] overflow-hidden rounded-lg bg-[#071120]"
                >
                  <img
                    src={dim.image}
                    alt={dim.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-85 transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
                  <div className="absolute inset-x-2.5 bottom-2 text-white">
                    <p className="truncate text-xs font-semibold">{dim.shortName}</p>
                    <p className="truncate text-[11px] text-slate-300">{dim.styleTag}</p>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Manga, Manhwa &amp; Webtoon Reader
              </h2>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                Read creator-published Manga (RTL), Manhwa, Manhua, and vertical Webtoons, or publish chapters from the Artist Studio.
              </p>
            </div>
            <Link
              to="/manga"
              className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              Open Manga Reader →
            </Link>
          </section>
        </div>
      )}

      {/* Developer Showcase Highlights */}
      {division === 'technology' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Developer Showcase Highlights
            </h2>
            <Link
              to="/showcase"
              className="text-sm font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              View All &amp; Publish Site →
            </Link>
          </div>
          {showcaseHighlights.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-400">
              No projects published yet. Publish a site from GitHub or add a showcase project on the{' '}
              <Link to="/showcase" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
                Dev Showcase
              </Link>{' '}
              page.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {showcaseHighlights.map((proj) => (
                <div
                  key={proj.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{proj.status} · {proj.category}</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                        <ArrowBigUp className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                        {proj.score}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {proj.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      {proj.tagline}
                    </p>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      {proj.techStack.join(' · ')}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <Link to={`/u/${proj.ownerUsername}`} className="font-medium text-slate-700 hover:underline dark:text-slate-300">
                      @{proj.ownerUsername}
                    </Link>
                    <div className="flex items-center gap-3">
                      {proj.githubUrl && isSafeHttpUrl(proj.githubUrl) && (
                        <a href={proj.githubUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400">
                          Repo <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {proj.demoUrl && isSafeHttpUrl(proj.demoUrl) && (
                        <a href={proj.demoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400">
                          Demo <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Rising Posts + AI Trending Topics */}
      <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Rising Discussions
          </h2>
          {risingPosts.length === 0 ? (
            <EmptyState
              title="No posts in this division yet"
              description="Start a thread, share a watchlist pick, or publish a vibe-coding workflow."
              actionLabel="Create Post"
              actionTo="/submit"
            />
          ) : (
            <div className="space-y-4">
              {risingPosts.map((p) => (
                <PostCard key={p.id} post={p} compact />
              ))}
            </div>
          )}
        </div>
        <aside className="space-y-4 xl:pt-9">
          <TrendingTopicsWidget posts={risingPosts} loadingFeed={loading} />
        </aside>
      </section>
    </div>
  );
}
