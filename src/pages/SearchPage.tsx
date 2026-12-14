import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Database, RefreshCw, Search, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  Community,
  Post,
  SemanticSearchCommunityPayload,
  SemanticSearchIndexStats,
  SemanticSearchMatch,
  SemanticSearchPostPayload,
  SemanticSearchResponse,
  ShowcaseProject,
  UserProfile,
} from '../shared/types';
import { PostCard } from '../components/feed/PostCard';
import { EmptyState } from '../components/ui/EmptyState';
import { SeoHead } from '../components/seo/SeoHead';

type SearchMode = 'semantic' | 'keyword';
type DivisionFilter = 'all' | 'entertainment' | 'technology' | 'general';

interface RankedPostResult {
  post: Post;
  match?: SemanticSearchMatch;
}

interface RankedCommunityResult {
  community: Community;
  match?: SemanticSearchMatch;
}

function toSemanticPostPayload(post: Post): SemanticSearchPostPayload {
  const vibePromptSummary = post.vibePrompt
    ? `${post.vibePrompt.modelOrTool} [${post.vibePrompt.tag}] (${post.vibePrompt.goal}): ${post.vibePrompt.prompt}`.slice(0, 500)
    : undefined;
  const devlogSummary = post.devlog
    ? `${post.devlog.projectTitle || 'Devlog'} (${post.devlog.engine}) - ${post.devlog.milestone}`.slice(0, 500)
    : undefined;

  return {
    id: post.id,
    title: post.title,
    body: post.body.slice(0, 3000),
    flair: post.flair || '',
    postType: post.postType || 'text',
    communitySlug: post.communitySlug || '',
    communityName: post.communityName || '',
    communityCategory: post.communityCategory || '',
    division: post.communityDivision || 'general',
    authorUsername: post.authorUsername || 'member',
    vibePromptSummary,
    codeLanguage: post.codeSnippet?.language,
    devlogSummary,
    updatedAt: post.editedAt || post.createdAt,
  };
}

function toSemanticCommunityPayload(community: Community): SemanticSearchCommunityPayload {
  return {
    id: community.id,
    slug: community.slug,
    name: community.name,
    division: community.division,
    category: community.category,
    description: community.description.slice(0, 1800),
    welcomeMessage: (community.welcomeMessage || '').slice(0, 600),
    memberCount: community.memberCount,
    postCount: community.postCount,
    updatedAt: community.updatedAt || community.createdAt,
  };
}

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode: SearchMode = searchParams.get('mode') === 'keyword' ? 'keyword' : 'semantic';
  const rawDivision = searchParams.get('division');
  const initialDivision: DivisionFilter =
    rawDivision === 'entertainment' || rawDivision === 'technology' || rawDivision === 'general'
      ? rawDivision
      : 'all';

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [mode, setMode] = useState<SearchMode>(initialMode);
  const [division, setDivision] = useState<DivisionFilter>(initialDivision);
  const [tab, setTab] = useState<'posts' | 'communities' | 'users' | 'projects'>('posts');

  const [rankedPosts, setRankedPosts] = useState<RankedPostResult[]>([]);
  const [rankedCommunities, setRankedCommunities] = useState<RankedCommunityResult[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [projects, setProjects] = useState<ShowcaseProject[]>([]);

  const [loading, setLoading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [indexStats, setIndexStats] = useState<SemanticSearchIndexStats | null>(null);
  const [error, setError] = useState('');

  const corpusRef = useRef<{ posts: Post[]; communities: Community[] } | null>(null);
  const indexedCorpusSignatureRef = useRef<string>('');
  const hasAttemptedPreindexRef = useRef(false);

  const buildCorpusSignature = (posts: Post[], communities: Community[]) =>
    `${posts.map((p) => `${p.id}:${p.editedAt || p.createdAt}`).join('|')}::${communities
      .map((c) => `${c.id}:${c.updatedAt}`)
      .join('|')}`;

  const loadCorpus = useCallback(async (forceReload = false) => {
    if (!forceReload && corpusRef.current) {
      return corpusRef.current;
    }
    const corpus = await apiFetch<{ posts: Post[]; communities: Community[] }>('/api/search/corpus');
    corpusRef.current = corpus;
    return corpus;
  }, []);

  const syncSemanticIndex = useCallback(
    async (forceReindex = false) => {
      setIndexing(true);
      setError('');
      try {
        const corpus = await loadCorpus(forceReindex);
        const res = await apiFetch<{ indexStats: SemanticSearchIndexStats }>(
          '/api/ai/semantic-search/index',
          {
            method: 'POST',
            body: JSON.stringify({
              posts: corpus.posts.map(toSemanticPostPayload),
              communities: corpus.communities.map(toSemanticCommunityPayload),
              forceReindex,
            }),
          },
        );
        indexedCorpusSignatureRef.current = buildCorpusSignature(corpus.posts, corpus.communities);
        setIndexStats(res.indexStats);
      } catch (err: any) {
        setError(err?.message || 'Unable to index content with Gemini right now.');
      } finally {
        setIndexing(false);
      }
    },
    [loadCorpus],
  );

  const runSearch = useCallback(
    async (qText: string, activeMode: SearchMode, activeDivision: DivisionFilter) => {
      setError('');
      const trimmed = qText.trim();
      if (!trimmed) {
        setRankedPosts([]);
        setRankedCommunities([]);
        setUsers([]);
        setProjects([]);
        return;
      }

      if (activeMode === 'semantic' && trimmed.length < 2) {
        setRankedPosts([]);
        setRankedCommunities([]);
        setUsers([]);
        setProjects([]);
        setError('Enter at least 2 characters for Gemini semantic search.');
        return;
      }

      setLoading(true);
      try {
        if (activeMode === 'keyword') {
          const data = await apiFetch<{
            posts: Post[];
            communities: Community[];
            users: UserProfile[];
            projects: ShowcaseProject[];
          }>(`/api/search?q=${encodeURIComponent(trimmed)}`);

          const filteredPosts =
            activeDivision === 'all'
              ? data.posts
              : data.posts.filter((p) => p.communityDivision === activeDivision);
          const filteredCommunities =
            activeDivision === 'all'
              ? data.communities
              : data.communities.filter((c) => c.division === activeDivision);

          setRankedPosts(filteredPosts.map((post) => ({ post })));
          setRankedCommunities(filteredCommunities.map((community) => ({ community })));
          setUsers(data.users);
          setProjects(data.projects);
          return;
        }

        // Semantic mode: fetch corpus + keyword users/projects in parallel
        const [corpus, keywordData] = await Promise.all([
          loadCorpus(false),
          apiFetch<{
            posts: Post[];
            communities: Community[];
            users: UserProfile[];
            projects: ShowcaseProject[];
          }>(`/api/search?q=${encodeURIComponent(trimmed)}`).catch(() => ({
            posts: [],
            communities: [],
            users: [],
            projects: [],
          })),
        ]);

        const signature = buildCorpusSignature(corpus.posts, corpus.communities);
        const needsCorpusUpload = indexedCorpusSignatureRef.current !== signature;

        const semanticRes = await apiFetch<SemanticSearchResponse>('/api/ai/semantic-search', {
          method: 'POST',
          body: JSON.stringify({
            query: trimmed,
            ...(needsCorpusUpload
              ? {
                  posts: corpus.posts.map(toSemanticPostPayload),
                  communities: corpus.communities.map(toSemanticCommunityPayload),
                }
              : {}),
            allowedPostIds: corpus.posts.map((p) => p.id),
            allowedCommunityIds: corpus.communities.map((c) => c.id),
            division: activeDivision,
            limit: 20,
          }),
        });

        indexedCorpusSignatureRef.current = signature;
        setIndexStats(semanticRes.indexStats);

        const postById = new Map<string, Post>(corpus.posts.map((p) => [p.id, p]));
        const communityById = new Map<string, Community>(corpus.communities.map((c) => [c.id, c]));

        const matchedPosts: RankedPostResult[] = [];
        for (const match of semanticRes.posts) {
          const post = postById.get(match.id);
          if (post) matchedPosts.push({ post, match });
        }

        const matchedCommunities: RankedCommunityResult[] = [];
        for (const match of semanticRes.communities) {
          const community = communityById.get(match.id);
          if (community) matchedCommunities.push({ community, match });
        }

        setRankedPosts(matchedPosts);
        setRankedCommunities(matchedCommunities);
        setUsers(keywordData.users || []);
        setProjects(keywordData.projects || []);
      } catch (err: any) {
        setRankedPosts([]);
        setRankedCommunities([]);
        setError(err?.message || 'Unable to complete search right now.');
      } finally {
        setLoading(false);
      }
    },
    [loadCorpus],
  );

  useEffect(() => {
    const q = searchParams.get('q') || '';
    const nextMode: SearchMode = searchParams.get('mode') === 'keyword' ? 'keyword' : 'semantic';
    const nextDivRaw = searchParams.get('division');
    const nextDivision: DivisionFilter =
      nextDivRaw === 'entertainment' || nextDivRaw === 'technology' || nextDivRaw === 'general'
        ? nextDivRaw
        : 'all';

    setQuery(q);
    setMode(nextMode);
    setDivision(nextDivision);

    if (q.trim()) {
      void runSearch(q, nextMode, nextDivision);
    } else {
      setRankedPosts([]);
      setRankedCommunities([]);
      setUsers([]);
      setProjects([]);
      setError('');
      if (nextMode === 'semantic' && !hasAttemptedPreindexRef.current) {
        hasAttemptedPreindexRef.current = true;
        void syncSemanticIndex(false);
      }
    }
  }, [searchParams, runSearch, syncSemanticIndex]);

  const updateParams = (nextQ: string, nextMode: SearchMode, nextDivision: DivisionFilter) => {
    const params: Record<string, string> = {};
    if (nextQ.trim()) params.q = nextQ.trim();
    if (nextMode !== 'semantic') params.mode = nextMode;
    if (nextDivision !== 'all') params.division = nextDivision;
    setSearchParams(params);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams(query, mode, division);
  };

  const handleModeSwitch = (nextMode: SearchMode) => {
    setMode(nextMode);
    updateParams(query, nextMode, division);
  };

  const handleDivisionChange = (nextDivision: DivisionFilter) => {
    setDivision(nextDivision);
    updateParams(query, mode, nextDivision);
  };

  const activeQuery = (searchParams.get('q') || '').trim();

  const totalIndexedLabel = useMemo(() => {
    if (!indexStats) return null;
    return `${indexStats.indexedPosts} ${indexStats.indexedPosts === 1 ? 'post' : 'posts'} · ${indexStats.indexedCommunities} ${indexStats.indexedCommunities === 1 ? 'community' : 'communities'}`;
  }, [indexStats]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <SeoHead
        title={activeQuery ? `Search: "${activeQuery}"` : 'Search Aqua Community'}
        description={
          activeQuery
            ? `Search results for "${activeQuery}" across discussions, communities, creators, and Developer Showcase projects.`
            : 'Search discussions, communities, creator profiles, and Developer Showcase projects across Aqua Community with Gemini semantic search.'
        }
        noIndex={Boolean(activeQuery)}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Semantic &amp; Keyword Discovery
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Search Aqua Community
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {mode === 'semantic'
              ? 'Semantic search powered by Gemini embeddings across post discussions and community descriptions.'
              : 'Exact keyword search across posts, communities, members, and Developer Showcase projects.'}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-[#070b12]">
          <button
            type="button"
            onClick={() => handleModeSwitch('semantic')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'semantic'
                ? 'bg-white text-sky-700 shadow-xs dark:bg-[#0d1420] dark:text-sky-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Semantic (AI)
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('keyword')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'keyword'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            Keyword
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          {mode === 'semantic' ? (
            <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sky-500" />
          ) : (
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          )}
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === 'semantic'
                ? 'Ask by meaning or topic (e.g. "cozy slice of life anime" or "building pixel RPGs in Godot")...'
                : 'Search posts, communities, @users, or tech stacks...'
            }
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-60 dark:bg-sky-500"
        >
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['all', 'All Divisions'],
            ['entertainment', 'Entertainment'],
            ['technology', 'Technology'],
            ['general', 'General'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => handleDivisionChange(key)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                division === key
                  ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'semantic' && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Database className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>
              {indexing
                ? 'Indexing posts & communities...'
                : totalIndexedLabel
                  ? `Indexed ${totalIndexedLabel}`
                  : 'Index ready'}
            </span>
            <button
              type="button"
              onClick={() => {
                void syncSemanticIndex(true).then(() => {
                  if (activeQuery) {
                    void runSearch(activeQuery, 'semantic', division);
                  }
                });
              }}
              disabled={indexing || loading}
              title="Rebuild Gemini semantic index from latest Firestore posts and communities"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3 w-3 ${indexing ? 'animate-spin' : ''}`} />
              Re-index
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        {([
          ['posts', `Posts (${rankedPosts.length})`],
          ['communities', `Communities (${rankedCommunities.length})`],
          ['users', `Users (${users.length})`],
          ['projects', `Projects (${projects.length})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              tab === key
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <div className="flex items-center gap-2">
            {mode === 'semantic' && (
              <button
                type="button"
                onClick={() => handleModeSwitch('keyword')}
                className="rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-[#0d1420] dark:text-red-300"
              >
                Use Keyword Search
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                activeQuery
                  ? void runSearch(activeQuery, mode, division)
                  : void syncSemanticIndex(false)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-[#0d1420] dark:text-red-300"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]"
            />
          ))}
        </div>
      ) : !activeQuery ? (
        <EmptyState
          title={
            mode === 'semantic'
              ? 'Semantic search across Aqua Community'
              : 'Search across Aqua Community'
          }
          description={
            mode === 'semantic'
              ? 'Describe what you are looking for in natural language to discover related posts and communities by meaning.'
              : 'Enter keywords to search discussions, communities, creators, and Developer Showcase projects.'
          }
        />
      ) : tab === 'posts' ? (
        rankedPosts.length === 0 ? (
          <EmptyState
            title="No matching posts"
            description={
              mode === 'semantic'
                ? 'Try phrasing your query differently, switching division filters, or using Keyword search.'
                : 'Try another keyword or check another tab.'
            }
          />
        ) : (
          <div className="space-y-4">
            {rankedPosts.map(({ post, match }) => (
              <div key={post.id} className="space-y-1.5">
                {match && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-sky-700 dark:text-sky-400">
                      <Sparkles className="h-3 w-3" />
                      {match.relevancePercent}% semantic match
                    </span>
                    {match.matchedContext && (
                      <span className="truncate text-slate-500 dark:text-slate-400">
                        {match.matchedContext}
                      </span>
                    )}
                  </div>
                )}
                <PostCard post={post} compact />
              </div>
            ))}
          </div>
        )
      ) : tab === 'communities' ? (
        rankedCommunities.length === 0 ? (
          <EmptyState
            title="No matching communities"
            description={
              mode === 'semantic'
                ? 'Try broadening your topic description or switching division filters.'
                : 'Try another search query.'
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {rankedCommunities.map(({ community: c, match }) => (
              <Link
                key={c.id}
                to={`/c/${c.slug}`}
                className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {c.category} · {c.memberCount} members
                  </p>
                  {match && (
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">
                      <Sparkles className="h-3 w-3" />
                      {match.relevancePercent}%
                    </span>
                  )}
                </div>
                <h3 className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{c.name}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                  {c.description}
                </p>
                <p className="mt-2 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  c/{c.slug} · {c.division}
                </p>
              </Link>
            ))}
          </div>
        )
      ) : tab === 'users' ? (
        users.length === 0 ? (
          <EmptyState title="No matching users" description="Try another handle or display name." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {users.map((u) => (
              <Link
                key={u.uid}
                to={`/u/${u.username}`}
                className="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                <p className="font-semibold text-slate-900 dark:text-slate-100">{u.displayName}</p>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  @{u.username} · {u.reputation} rep
                </p>
                {u.bio && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {u.bio}
                  </p>
                )}
              </Link>
            ))}
          </div>
        )
      ) : projects.length === 0 ? (
        <EmptyState
          title="No matching projects"
          description="Try another project title or tech stack."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((pr) => (
            <Link
              key={pr.id}
              to={`/u/${pr.ownerUsername}?tab=projects`}
              className="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {pr.status} · @{pr.ownerUsername}
              </p>
              <h3 className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{pr.title}</h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{pr.tagline}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {pr.techStack.join(' · ')}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
