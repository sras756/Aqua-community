import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Community, Post, ShowcaseProject, UserProfile } from '../shared/types';
import { PostCard } from '../components/feed/PostCard';
import { EmptyState } from '../components/ui/EmptyState';

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [tab, setTab] = useState<'posts' | 'communities' | 'users' | 'projects'>('posts');
  const [results, setResults] = useState<{
    posts: Post[];
    communities: Community[];
    users: UserProfile[];
    projects: ShowcaseProject[];
  }>({ posts: [], communities: [], users: [], projects: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runSearch = async (qText: string) => {
    setError('');
    if (!qText.trim()) {
      setResults({ posts: [], communities: [], users: [], projects: [] });
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<typeof results>(`/api/search?q=${encodeURIComponent(qText.trim())}`);
      setResults(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to complete search right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const q = searchParams.get('q') || '';
    setQuery(q);
    runSearch(q);
  }, [searchParams]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchParams(query.trim() ? { q: query.trim() } : {});
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Search Aqua Community</h1>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search posts, communities, @users, or tech stacks..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
        >
          Search
        </button>
      </form>

      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        {([
          ['posts', `Posts (${results.posts.length})`],
          ['communities', `Communities (${results.communities.length})`],
          ['users', `Users (${results.users.length})`],
          ['projects', `Projects (${results.projects.length})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              tab === key
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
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
          <button
            type="button"
            onClick={() => runSearch(searchParams.get('q') || query)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      ) : !searchParams.get('q') ? (
        <EmptyState
          title="Search across Aqua Community"
          description="Enter keywords to search discussions, communities, creators, and Developer Showcase projects."
        />
      ) : tab === 'posts' ? (
        results.posts.length === 0 ? (
          <EmptyState title="No matching posts" description="Try another keyword or check another tab." />
        ) : (
          <div className="space-y-4">
            {results.posts.map((p) => (
              <PostCard key={p.id} post={p} compact />
            ))}
          </div>
        )
      ) : tab === 'communities' ? (
        results.communities.length === 0 ? (
          <EmptyState title="No matching communities" description="Try another search query." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {results.communities.map((c) => (
              <Link
                key={c.id}
                to={`/c/${c.slug}`}
                className="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="text-xs text-slate-500 dark:text-slate-400">{c.category} · {c.memberCount} members</p>
                <h3 className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{c.name}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{c.description}</p>
              </Link>
            ))}
          </div>
        )
      ) : tab === 'users' ? (
        results.users.length === 0 ? (
          <EmptyState title="No matching users" description="Try another handle or display name." />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {results.users.map((u) => (
              <Link
                key={u.uid}
                to={`/u/${u.username}`}
                className="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="font-semibold text-slate-900 dark:text-slate-100">{u.displayName}</p>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">@{u.username} · {u.reputation} rep</p>
                {u.bio && <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{u.bio}</p>}
              </Link>
            ))}
          </div>
        )
      ) : results.projects.length === 0 ? (
        <EmptyState title="No matching projects" description="Try another project title or tech stack." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {results.projects.map((pr) => (
            <Link
              key={pr.id}
              to={`/u/${pr.ownerUsername}?tab=projects`}
              className="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{pr.status} · @{pr.ownerUsername}</p>
              <h3 className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{pr.title}</h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{pr.tagline}</p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{pr.techStack.join(' · ')}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
