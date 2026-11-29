import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Hash, RefreshCw, Sparkles } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { Post, TrendingTopicItem } from '../../shared/types';

interface TrendingTopicsWidgetProps {
  posts: Post[];
  loadingFeed?: boolean;
}

export function TrendingTopicsWidget({ posts, loadingFeed = false }: TrendingTopicsWidgetProps) {
  const [topics, setTopics] = useState<TrendingTopicItem[]>([]);
  const [analyzedCount, setAnalyzedCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const lastFingerprintRef = useRef<string>('');

  const payloadPosts = useMemo(
    () =>
      posts.slice(0, 30).map((p) => ({
        id: p.id,
        title: p.title,
        body: p.body.slice(0, 280),
        category: p.communityCategory || '',
        flair: p.flair || '',
        division: p.communityDivision || 'general',
        score: p.score,
        commentCount: p.commentCount,
      })),
    [posts],
  );

  const fingerprint = useMemo(
    () => payloadPosts.map((p) => `${p.id}:${p.score}:${p.commentCount}`).join('|'),
    [payloadPosts],
  );

  const analyzeTopics = useCallback(
    async (forceRefresh = false) => {
      if (payloadPosts.length === 0) {
        setTopics([]);
        setAnalyzedCount(0);
        setError('');
        return;
      }

      setLoading(true);
      setError('');
      try {
        const res = await apiFetch<{
          topics: TrendingTopicItem[];
          analyzedCount: number;
          generatedAt?: string;
        }>('/api/ai/trending-topics', {
          method: 'POST',
          body: JSON.stringify({
            posts: payloadPosts,
            forceRefresh,
          }),
        });
        setTopics(res.topics || []);
        setAnalyzedCount(res.analyzedCount || payloadPosts.length);
      } catch (err: any) {
        setTopics([]);
        setError(err?.message || 'Unable to analyze trending topics right now.');
      } finally {
        setLoading(false);
      }
    },
    [payloadPosts],
  );

  useEffect(() => {
    if (loadingFeed) return;
    if (payloadPosts.length === 0) {
      lastFingerprintRef.current = '';
      setTopics([]);
      setAnalyzedCount(0);
      setError('');
      return;
    }
    if (fingerprint && fingerprint !== lastFingerprintRef.current) {
      lastFingerprintRef.current = fingerprint;
      void analyzeTopics(false);
    }
  }, [loadingFeed, payloadPosts.length, fingerprint, analyzeTopics]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Trending Topics
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void analyzeTopics(true)}
          disabled={loading || loadingFeed || payloadPosts.length === 0}
          aria-label="Refresh trending topics"
          title="Refresh AI topic analysis"
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {analyzedCount > 0 && !error && !loading && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Extracted from {analyzedCount} recent public {analyzedCount === 1 ? 'post' : 'posts'}
        </p>
      )}

      {loading || loadingFeed ? (
        <div className="mt-3 space-y-2.5">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
            />
          ))}
        </div>
      ) : error ? (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => void analyzeTopics(true)}
                className="mt-2 font-medium text-sky-700 hover:underline dark:text-sky-400"
              >
                Retry analysis
              </button>
            </div>
          </div>
        </div>
      ) : payloadPosts.length === 0 ? (
        <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          No public posts to analyze yet. Topics will appear automatically once posts are published.
        </p>
      ) : topics.length === 0 ? (
        <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          No distinct recurring topics detected across current posts yet.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {topics.map((topic) => (
            <li key={topic.tag + topic.keyword} className="py-2.5 first:pt-0 last:pb-0">
              <Link
                to={`/search?q=${encodeURIComponent(topic.keyword)}`}
                className="group block rounded-md transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 group-hover:underline dark:text-sky-400">
                    <Hash className="h-3 w-3 shrink-0" />
                    {topic.tag.replace(/^#+/, '')}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {topic.mentions} {topic.mentions === 1 ? 'post' : 'posts'}
                  </span>
                </div>
                {topic.summary && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {topic.summary}
                  </p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
