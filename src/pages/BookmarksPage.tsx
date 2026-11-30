import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bookmark, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type { Post } from '../shared/types';
import { PostCard } from '../components/feed/PostCard';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { EmptyState } from '../components/ui/EmptyState';

export function BookmarksPage() {
  const { profile, loginWithGoogle } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBookmarks = useCallback(async () => {
    if (!profile) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const d = await apiFetch<{ posts: Post[] }>('/api/bookmarks');
      setPosts(d.posts || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load saved bookmarks.');
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadBookmarks();
  }, [loadBookmarks]);

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Saved Bookmarks</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Sign in with Google to view your private saved posts.
        </p>
        <div className="mt-5 flex justify-center">
          <GoogleSignInButton onClick={loginWithGoogle} />
        </div>
      </div>
    );
  }

  const categories = Array.from(new Set(posts.map((p) => p.communityCategory)));
  const filtered = posts.filter((p) => {
    if (category && p.communityCategory !== category) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.body.toLowerCase().includes(q) ||
        p.communitySlug.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
        <Bookmark className="h-5 w-5 text-sky-600 dark:text-sky-400" />
        Saved Bookmarks
      </h1>

      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter saved posts..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={loadBookmarks}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-300"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      ) : filtered.length === 0 && !error ? (
        <EmptyState
          title="No saved posts"
          description="Use the Save button on any post to keep tutorials, prompts, and discussions handy."
          actionLabel="Explore Feed"
          actionTo="/"
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              compact
              onUpdated={(next) => {
                if (!next.isBookmarked) {
                  setPosts((prev) => prev.filter((item) => item.id !== next.id));
                }
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
