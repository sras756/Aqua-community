import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Loader2, MessageSquarePlus, RefreshCw, Search, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatCount, timeAgo } from '../lib/format';
import type { AnnouncementItem, NewspaperArticle, Post, ShowcaseProject } from '../shared/types';
import type { PostDivision } from '../shared/taxonomy';
import { isSafeHttpUrl } from '../shared/validators';
import { SeoHead } from '../components/seo/SeoHead';

type EditionCategory = 'all' | 'technology' | 'entertainment' | 'gaming' | 'world';

const EDITION_TABS: Array<{ id: EditionCategory; label: string }> = [
  { id: 'all', label: 'All Editions' },
  { id: 'technology', label: 'Technology' },
  { id: 'entertainment', label: 'Entertainment' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'world', label: 'World' },
];

export function NewspaperPage() {
  const [category, setCategory] = useState<EditionCategory>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [articles, setArticles] = useState<NewspaperArticle[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [projects, setProjects] = useState<ShowcaseProject[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [fetchedAt, setFetchedAt] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadEdition = useCallback(
    async (selectedCategory: EditionCategory, query = '', isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({ category: selectedCategory });
        if (query.trim()) {
          params.set('q', query.trim());
        }

        const [newsRes, feedRes, projRes, annRes] = await Promise.all([
          apiFetch<{
            articles: NewspaperArticle[];
            provider: string;
            fetchedAt: string;
            error?: string;
          }>(`/api/newspaper?${params.toString()}`).catch((err) => ({
            articles: [] as NewspaperArticle[],
            provider: 'unavailable',
            fetchedAt: new Date().toISOString(),
            error: err?.message || 'Unable to reach live Google News feed.',
          })),
          apiFetch<{ posts: Post[] }>('/api/feed?sort=hot&limit=12').catch(() => ({ posts: [] })),
          apiFetch<{ projects: ShowcaseProject[] }>('/api/projects?sort=top').catch(() => ({ projects: [] })),
          apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements').catch(() => ({ announcements: [] })),
        ]);

        setArticles(newsRes.articles || []);
        setSourceLabel(newsRes.provider || '');
        setFetchedAt(newsRes.fetchedAt || '');
        setNotice(newsRes.error || '');
        setPosts(feedRes.posts || []);
        setProjects((projRes.projects || []).slice(0, 4));
        setAnnouncements((annRes.announcements || []).filter((a) => a.isActive).slice(0, 3));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadEdition(category, activeQuery);
  }, [category, activeQuery, loadEdition]);

  const filteredPosts = useMemo(() => {
    if (category === 'all' || category === 'world') return posts;
    if (category === 'gaming') {
      return posts.filter(
        (p) =>
          p.postType === 'devlog' ||
          p.communityCategory.toLowerCase().includes('game') ||
          p.communitySlug.toLowerCase().includes('game') ||
          p.title.toLowerCase().includes('game'),
      );
    }
    return posts.filter((p) => p.communityDivision === category);
  }, [posts, category]);

  const leadStory = articles[0] || null;
  const secondaryStories = articles.slice(1, 5);
  const wireStories = articles.slice(5, 17);

  const leadCommunityPost = filteredPosts[0] || null;
  const communityDispatches = filteredPosts.slice(1, 7);

  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  const activeTabLabel = EDITION_TABS.find((t) => t.id === category)?.label || 'All Editions';
  const newspaperTitle = activeQuery
    ? `Search "${activeQuery}" — The Aqua Chronicle`
    : category === 'all'
      ? 'The Aqua Chronicle — Live Tech & Entertainment News'
      : `${activeTabLabel} Edition — The Aqua Chronicle`;
  const newspaperDescription = activeQuery
    ? `Live Google News wire dispatches and Aqua Community discussions matching "${activeQuery}".`
    : 'Daily front-page dispatches combining live community threads, developer showcase releases, and real-time Google News reporting.';
  const newspaperStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'The Aqua Chronicle',
    description: newspaperDescription,
    publisher: {
      '@type': 'Organization',
      name: 'Aqua Community',
    },
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <SeoHead
        title={newspaperTitle}
        description={newspaperDescription}
        image={leadStory?.imageUrl || null}
        structuredData={newspaperStructuredData}
      />
      <div className="rounded-xl border border-stone-200 bg-[#FBF9F5] p-6 text-[#1C1917] shadow-xs sm:p-10 dark:border-slate-800 dark:bg-[#0B1120] dark:text-[#F1F5F9]">
        {/* Editorial Masthead */}
        <header className="border-b border-stone-300 pb-6 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3 text-[11px] font-medium uppercase tracking-[0.16em] text-stone-500 dark:border-slate-800 dark:text-slate-400">
            <span>Aqua Community Daily Chronicle</span>
            <span>{todayFormatted}</span>
            <span>
              {sourceLabel === 'Google News API'
                ? 'Google News API + Website Dispatches'
                : sourceLabel === 'Google News RSS'
                  ? 'Google News Live Feed + Website Dispatches'
                  : 'Website Dispatches'}
            </span>
          </div>

          <div className="mt-5 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1
                className="text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl dark:text-slate-50"
                style={{ fontFamily: "var(--font-editorial, 'Playfair Display', Georgia, serif)" }}
              >
                The Aqua Chronicle
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600 dark:text-slate-300">
                Curated front-page dispatches combining live community threads, developer showcase releases, and real-time Google News reporting.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadEdition(category, activeQuery, true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-stone-800 transition-colors hover:border-stone-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-500"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Updating' : 'Refresh Edition'}</span>
            </button>
          </div>

          {/* Edition Navigation + Live Google News Search */}
          <div className="mt-6 flex flex-col gap-4 border-t border-stone-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <nav className="flex flex-wrap items-center gap-6 text-xs font-semibold uppercase tracking-[0.12em]">
                {EDITION_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setCategory(tab.id);
                      if (activeQuery) {
                        setSearchInput('');
                        setActiveQuery('');
                      }
                    }}
                    className={`pb-1 transition-colors ${
                      category === tab.id && !activeQuery
                        ? 'border-b-2 border-stone-900 text-stone-900 dark:border-sky-400 dark:text-sky-300'
                        : 'text-stone-500 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </nav>

              {fetchedAt && (
                <span className="font-mono text-[11px] text-stone-500 dark:text-slate-400">
                  Edition synced {timeAgo(fetchedAt)}
                </span>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setActiveQuery(searchInput.trim());
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-slate-500" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search live Google News (e.g., Godot 4, Gemini, anime, AI)..."
                  className="w-full border border-stone-300 bg-white py-1.5 pr-8 pl-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-500"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveQuery('');
                    }}
                    aria-label="Clear Google News search"
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:text-slate-500 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="border border-stone-900 bg-stone-900 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-stone-800 dark:border-sky-600 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                Search Wire
              </button>
              {activeQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setActiveQuery('');
                  }}
                  className="border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:border-stone-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  Clear: &ldquo;{activeQuery}&rdquo;
                </button>
              )}
            </form>
          </div>
        </header>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-stone-600 dark:text-slate-300">
            <Loader2 className="h-6 w-6 animate-spin text-sky-700 dark:text-sky-400" />
            <p className="text-xs font-medium uppercase tracking-[0.14em]">
              Composing today&apos;s edition...
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {notice && (
              <div className="border-y border-amber-300/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
                {notice}
              </div>
            )}

            {/* Tier 1 + Tier 2: Above-the-Fold Asymmetric Broadsheet */}
            <section className="grid gap-8 border-b border-stone-200 pb-10 lg:grid-cols-12 dark:border-slate-800">
              {/* Main Front-Page Column (8 cols) */}
              <div className="space-y-8 lg:col-span-8 lg:border-r lg:border-stone-200 lg:pr-8 dark:lg:border-slate-800">
                {leadStory ? (
                  <article className="space-y-3 border-b border-stone-200 pb-8 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-800 dark:text-sky-400">
                      <span>Lead Dispatch</span>
                      <span aria-hidden="true">·</span>
                      <span>{leadStory.sourceName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{timeAgo(leadStory.publishedAt)}</span>
                    </div>

                    <h2
                      className="text-2xl font-bold leading-tight text-stone-900 sm:text-3xl dark:text-slate-50"
                      style={{ fontFamily: "var(--font-editorial, 'Playfair Display', Georgia, serif)" }}
                    >
                      {isSafeHttpUrl(leadStory.url) ? (
                        <a
                          href={leadStory.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-sky-700 dark:hover:text-sky-300"
                        >
                          {leadStory.title}
                        </a>
                      ) : (
                        leadStory.title
                      )}
                    </h2>

                    {leadStory.imageUrl && isSafeHttpUrl(leadStory.imageUrl) && (
                      <div className="overflow-hidden border border-stone-200 dark:border-slate-800">
                        <img
                          src={leadStory.imageUrl}
                          alt={leadStory.title}
                          referrerPolicy="no-referrer"
                          className="max-h-80 w-full object-cover"
                        />
                      </div>
                    )}

                    {leadStory.summary && (
                      <p className="text-base leading-relaxed text-stone-700 dark:text-slate-300">
                        {leadStory.summary}
                      </p>
                    )}

                    {isSafeHttpUrl(leadStory.url) && (
                      <div className="flex flex-wrap items-center gap-4 pt-1">
                        <a
                          href={leadStory.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-800 hover:underline dark:text-sky-400"
                        >
                          Read Full Report <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                        <Link
                          to="/submit"
                          state={{
                            prefill: {
                              postType: 'link',
                              division: (category === 'entertainment' ? 'entertainment' : 'technology') as PostDivision,
                              category: category === 'entertainment' ? 'News & Industry' : 'Tech News',
                              title: leadStory.title,
                              linkUrl: leadStory.url,
                              body: leadStory.summary
                                ? `Via ${leadStory.sourceName}:\n\n> ${leadStory.summary}`
                                : `Reported by ${leadStory.sourceName}. What are your thoughts?`,
                            },
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-700 hover:text-sky-800 dark:text-slate-300 dark:hover:text-sky-300"
                        >
                          <MessageSquarePlus className="h-3.5 w-3.5" /> Discuss in Aqua
                        </Link>
                      </div>
                    )}
                  </article>
                ) : leadCommunityPost ? (
                  <article className="space-y-3 border-b border-stone-200 pb-8 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-800 dark:text-sky-400">
                      <span>Community Front Page</span>
                      <span aria-hidden="true">·</span>
                      <span>{leadCommunityPost.communitySlug ? `c/${leadCommunityPost.communitySlug}` : 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{timeAgo(leadCommunityPost.createdAt)}</span>
                    </div>
                    <h2
                      className="text-2xl font-bold leading-tight text-stone-900 sm:text-3xl dark:text-slate-50"
                      style={{ fontFamily: "var(--font-editorial, 'Playfair Display', Georgia, serif)" }}
                    >
                      <Link
                        to={
                          leadCommunityPost.communitySlug
                            ? `/c/${leadCommunityPost.communitySlug}/post/${leadCommunityPost.id}`
                            : `/post/${leadCommunityPost.id}`
                        }
                        className="hover:text-sky-700 dark:hover:text-sky-300"
                      >
                        {leadCommunityPost.title}
                      </Link>
                    </h2>
                    <p className="line-clamp-4 text-base leading-relaxed text-stone-700 dark:text-slate-300">
                      {leadCommunityPost.body || 'Open discussion thread on Aqua Community.'}
                    </p>
                    <p className="font-mono text-xs text-stone-500 dark:text-slate-400">
                      By @{leadCommunityPost.authorUsername} · {formatCount(leadCommunityPost.score)} votes · {leadCommunityPost.commentCount} comments
                    </p>
                  </article>
                ) : (
                  <div className="border border-stone-200 p-8 text-center text-sm text-stone-500 dark:border-slate-800 dark:text-slate-400">
                    No news dispatches or community stories available yet in this edition.
                  </div>
                )}

                {/* Secondary Google News Grid */}
                {secondaryStories.length > 0 && (
                  <div className="grid gap-6 sm:grid-cols-2">
                    {secondaryStories.map((item) => (
                      <article
                        key={item.id}
                        className="space-y-2 border-b border-stone-200 pb-5 sm:border-b-0 sm:pb-0 dark:border-slate-800"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-slate-400">
                          <span>{item.sourceName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{timeAgo(item.publishedAt)}</span>
                        </div>
                        <h3
                          className="text-lg font-bold leading-snug text-stone-900 dark:text-slate-100"
                          style={{ fontFamily: "var(--font-editorial, 'Playfair Display', Georgia, serif)" }}
                        >
                          {isSafeHttpUrl(item.url) ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-sky-700 dark:hover:text-sky-300"
                            >
                              {item.title}
                            </a>
                          ) : (
                            item.title
                          )}
                        </h3>
                        {item.summary && (
                          <p className="line-clamp-3 text-sm leading-relaxed text-stone-600 dark:text-slate-300">
                            {item.summary}
                          </p>
                        )}
                        {isSafeHttpUrl(item.url) && (
                          <Link
                            to="/submit"
                            state={{
                              prefill: {
                                postType: 'link',
                                division: (category === 'entertainment' ? 'entertainment' : 'technology') as PostDivision,
                                category: category === 'entertainment' ? 'News & Industry' : 'Tech News',
                                title: item.title,
                                linkUrl: item.url,
                                body: item.summary
                                  ? `Via ${item.sourceName}:\n\n> ${item.summary}`
                                  : `Reported by ${item.sourceName}.`,
                              },
                            }}
                            className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-sky-800 hover:underline dark:text-sky-400"
                          >
                            <MessageSquarePlus className="h-3 w-3" /> Discuss in Aqua
                          </Link>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Column: Aqua Community Desk & Bulletins (4 cols) */}
              <aside className="space-y-6 lg:col-span-4">
                <div>
                  <h2 className="border-b border-stone-300 pb-2 text-xs font-bold uppercase tracking-[0.15em] text-stone-800 dark:border-slate-700 dark:text-slate-200">
                    Community Desk
                  </h2>
                  {filteredPosts.length === 0 ? (
                    <p className="mt-4 text-sm text-stone-500 dark:text-slate-400">
                      No community threads published in this section yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-stone-200 dark:divide-slate-800">
                      {(leadStory ? filteredPosts.slice(0, 6) : communityDispatches).map((post) => {
                        const postUrl = post.communitySlug
                          ? `/c/${post.communitySlug}/post/${post.id}`
                          : `/post/${post.id}`;
                        return (
                          <article key={post.id} className="py-3.5 first:pt-4">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] uppercase tracking-wider text-stone-500 dark:text-slate-400">
                              <span>{post.communitySlug ? `c/${post.communitySlug}` : 'Personal'}</span>
                              <span aria-hidden="true">·</span>
                              <span>@{post.authorUsername}</span>
                            </div>
                            <h3
                              className="mt-1 text-base font-semibold leading-snug text-stone-900 dark:text-slate-100"
                              style={{ fontFamily: "var(--font-editorial, 'Playfair Display', Georgia, serif)" }}
                            >
                              <Link to={postUrl} className="hover:text-sky-700 dark:hover:text-sky-300">
                                {post.title}
                              </Link>
                            </h3>
                            <p className="mt-1 font-mono text-[11px] tabular-nums text-stone-500 dark:text-slate-400">
                              {formatCount(post.score)} votes · {post.commentCount} replies · {timeAgo(post.createdAt)}
                            </p>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {announcements.length > 0 && (
                  <div className="border-t border-stone-300 pt-5 dark:border-slate-700">
                    <h2 className="text-xs font-bold uppercase tracking-[0.15em] text-stone-800 dark:text-slate-200">
                      Platform Bulletins
                    </h2>
                    <div className="mt-3 space-y-3">
                      {announcements.map((ann) => (
                        <div key={ann.id} className="border-b border-stone-200 pb-3 last:border-b-0 dark:border-slate-800">
                          <p className="text-sm font-semibold text-stone-900 dark:text-slate-100">
                            {ann.title}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-slate-300">
                            {ann.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </aside>
            </section>

            {/* Tier 3: Global Wire Archive + Showcase Releases */}
            <section className="grid gap-8 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <h2 className="border-b border-stone-300 pb-2 text-xs font-bold uppercase tracking-[0.15em] text-stone-800 dark:border-slate-700 dark:text-slate-200">
                  Global Wire Archive
                </h2>
                {wireStories.length === 0 ? (
                  <p className="mt-4 text-sm text-stone-500 dark:text-slate-400">
                    Additional wire dispatches will appear here as live articles arrive.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200 dark:divide-slate-800">
                    {wireStories.map((item) => (
                      <article
                        key={item.id}
                        className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-baseline sm:gap-6"
                      >
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-semibold leading-snug text-stone-900 dark:text-slate-100">
                            {isSafeHttpUrl(item.url) ? (
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-sky-700 dark:hover:text-sky-300"
                              >
                                {item.title}
                              </a>
                            ) : (
                              item.title
                            )}
                          </h3>
                          {item.summary && (
                            <p className="mt-1 line-clamp-2 text-xs text-stone-600 dark:text-slate-400">
                              {item.summary}
                            </p>
                          )}
                        </div>
                        <div className="shrink-0 font-mono text-[11px] text-stone-500 sm:text-right dark:text-slate-400">
                          <p className="font-semibold text-stone-700 dark:text-slate-300">{item.sourceName}</p>
                          <p>{timeAgo(item.publishedAt)}</p>
                          {isSafeHttpUrl(item.url) && (
                            <Link
                              to="/submit"
                              state={{
                                prefill: {
                                  postType: 'link',
                                  division: (category === 'entertainment' ? 'entertainment' : 'technology') as PostDivision,
                                  category: category === 'entertainment' ? 'News & Industry' : 'Tech News',
                                  title: item.title,
                                  linkUrl: item.url,
                                  body: item.summary
                                    ? `Via ${item.sourceName}:\n\n> ${item.summary}`
                                    : `Reported by ${item.sourceName}.`,
                                },
                              }}
                              className="mt-1 inline-flex items-center gap-1 font-sans text-[11px] font-semibold uppercase tracking-wider text-sky-800 hover:underline dark:text-sky-400"
                            >
                              Discuss
                            </Link>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-4">
                <h2 className="border-b border-stone-300 pb-2 text-xs font-bold uppercase tracking-[0.15em] text-stone-800 dark:border-slate-700 dark:text-slate-200">
                  Developer Releases
                </h2>
                {projects.length === 0 ? (
                  <p className="mt-4 text-sm text-stone-500 dark:text-slate-400">
                    No developer showcase projects published yet.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200 dark:divide-slate-800">
                    {projects.map((proj) => (
                      <div key={proj.id} className="py-3.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-stone-500 dark:text-slate-400">
                          <span>{proj.category}</span>
                          <span>{proj.status}</span>
                        </div>
                        <Link
                          to="/showcase"
                          className="mt-1 block text-sm font-semibold text-stone-900 hover:text-sky-700 dark:text-slate-100 dark:hover:text-sky-300"
                        >
                          {proj.title}
                        </Link>
                        <p className="mt-1 line-clamp-2 text-xs text-stone-600 dark:text-slate-400">
                          {proj.tagline}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-stone-500 dark:text-slate-400">
                          by @{proj.ownerUsername} · {formatCount(proj.score)} votes
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
