import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Newspaper, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import type { NewspaperArticle } from '../../shared/types';
import { isSafeHttpUrl } from '../../shared/validators';

export function GoogleNewsWidget() {
  const [articles, setArticles] = useState<NewspaperArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHeadlines = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        articles: NewspaperArticle[];
        error?: string;
      }>('/api/newspaper?category=all');
      setArticles((res.articles || []).slice(0, 4));
      if (res.error && (!res.articles || res.articles.length === 0)) {
        setError(res.error);
      }
    } catch (err: any) {
      if (err?.status === 404 || err?.status === 405 || err?.status === 503) {
        setError('Live news headlines require a connected Aqua backend server (VITE_API_BASE_URL).');
      } else {
        setError(err?.message || 'Unable to load Google News headlines.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHeadlines();
  }, [loadHeadlines]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Newspaper className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          Google News Wire
        </h3>
        <button
          type="button"
          onClick={() => void loadHeadlines()}
          disabled={loading}
          aria-label="Refresh Google News"
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading ? (
        <div className="mt-3 space-y-2.5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-10 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
      ) : error && articles.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{error}</p>
      ) : articles.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          No live headlines returned right now.
        </p>
      ) : (
        <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {articles.map((item) => (
            <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
              {isSafeHttpUrl(item.url) ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group block text-xs font-medium leading-snug text-slate-800 hover:text-sky-600 dark:text-slate-200 dark:hover:text-sky-400"
                >
                  <span>{item.title}</span>
                  <ExternalLink className="ml-1 inline h-3 w-3 opacity-60 group-hover:opacity-100" />
                </a>
              ) : (
                <p className="text-xs font-medium leading-snug text-slate-800 dark:text-slate-200">
                  {item.title}
                </p>
              )}
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {item.sourceName} · {timeAgo(item.publishedAt)}
              </p>
            </div>
          ))}
        </div>
      )}

      <Link
        to="/newspaper"
        className="mt-3 inline-flex items-center text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
      >
        Open The Aqua Chronicle →
      </Link>
    </div>
  );
}
