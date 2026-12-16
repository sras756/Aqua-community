import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Check, FolderHeart, Plus, Tv, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { getUserRank } from '../../shared/ranks';
import { WATCHLIST_MEDIA_TYPES } from '../../shared/taxonomy';
import type { WatchlistEntry } from '../../shared/types';
import { Select } from '../ui/AnimatedSelect';
import { AnimatedDisclosure } from '../ui/Transition';

export function HomeCompanionWidget() {
  const { profile } = useAuth();
  const [items, setItems] = useState<WatchlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [addingOpen, setAddingOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<string>('Anime');
  const [newTotal, setNewTotal] = useState('');
  const [savingNew, setSavingNew] = useState(false);
  const [error, setError] = useState('');

  const loadWatchlists = useCallback(async () => {
    if (!profile) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ items: WatchlistEntry[] }>('/api/watchlists/mine');
      setItems(res.items || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadWatchlists();
  }, [loadWatchlists]);

  if (!profile) return null;

  const rank = getUserRank(profile);
  const activeWatching = items.filter((i) => i.status === 'watching');
  const displayItems = (activeWatching.length > 0 ? activeWatching : items).slice(0, 4);

  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (Math.max(0, Math.min(100, rank.progressPercent)) / 100) * ringCircumference;

  const handleIncrement = async (entry: WatchlistEntry) => {
    if (updatingId) return;
    const nextProgress = entry.progress + 1;
    setUpdatingId(entry.id);
    setError('');
    try {
      const res = await apiFetch<{ item: WatchlistEntry }>(`/api/watchlists/${entry.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ progress: nextProgress }),
      });
      setItems((prev) => prev.map((it) => (it.id === entry.id ? res.item : it)));
    } catch (err: any) {
      setError(err?.message || 'Unable to update progress');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || savingNew) return;
    setSavingNew(true);
    setError('');
    try {
      const parsedTotal = Number(newTotal);
      const res = await apiFetch<{ item: WatchlistEntry }>('/api/watchlists', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          mediaType: newType,
          status: 'watching',
          progress: 0,
          totalEpisodes: Number.isFinite(parsedTotal) && parsedTotal > 0 ? Math.floor(parsedTotal) : null,
          visibility: profile.privacy.watchlistVisibility || 'public',
        }),
      });
      setItems((prev) => [res.item, ...prev]);
      setNewTitle('');
      setNewTotal('');
      setAddingOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Unable to add watchlist item');
    } finally {
      setSavingNew(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
      {/* Rank Standing with Compact Progress Ring */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Award className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>Your Standing</span>
          </h3>
          <Link
            to="/leaderboard?tab=ranks"
            className="text-xs font-medium text-sky-600 hover:underline whitespace-nowrap shrink-0 dark:text-sky-400"
          >
            Ranks &amp; Badges
          </Link>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
            <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
              <circle
                cx="22"
                cy="22"
                r={ringRadius}
                fill="none"
                strokeWidth="3.5"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="22"
                cy="22"
                r={ringRadius}
                fill="none"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="stroke-sky-600 transition-all duration-300 dark:stroke-sky-400"
              />
            </svg>
            <span className="absolute font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100">
              T{rank.current.level}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={`truncate text-sm font-semibold ${rank.current.accentClass}`}>
                {rank.current.title}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                {profile.reputation} rep
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {rank.next
                ? `${rank.repToNext} rep to ${rank.next.title}`
                : 'Highest community tier achieved'}
            </p>
          </div>
        </div>
      </div>

      {/* Quick Workspace Links */}
      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
        <Link
          to="/collections"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <FolderHeart className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          Collections
        </Link>
        <Link
          to="/manga"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Tv className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          Manga &amp; Read
        </Link>
      </div>

      {/* Active Watchlist Quick Tracker */}
      <div className="border-t border-slate-100 pt-3.5 dark:border-slate-800/80">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Tv className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>Active Watchlist</span>
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAddingOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-sky-600 hover:bg-sky-50 whitespace-nowrap shrink-0 dark:text-sky-400 dark:hover:bg-sky-950/50"
            >
              {addingOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{addingOpen ? 'Close' : 'Track'}</span>
            </button>
            {!profile.isAnonymous && profile.username && (
              <Link
                to={`/u/${profile.username}?tab=watchlists`}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:text-slate-200"
              >
                All ({items.length})
              </Link>
            )}
          </div>
        </div>

        <AnimatedDisclosure open={addingOpen}>
          <form
            onSubmit={handleQuickAdd}
            className="mt-2.5 space-y-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-900/70"
          >
            <input
              type="text"
              required
              maxLength={120}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Title (e.g. Frieren, Solo Leveling)..."
              className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
            />
            <div className="flex gap-2">
              <Select
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                className="flex-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
              >
                {WATCHLIST_MEDIA_TYPES.map((mt) => (
                  <option key={mt} value={mt}>
                    {mt}
                  </option>
                ))}
              </Select>
              <input
                type="number"
                min={1}
                max={9999}
                value={newTotal}
                onChange={(e) => setNewTotal(e.target.value)}
                placeholder="Total Ep"
                className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={savingNew || !newTitle.trim()}
              className="w-full rounded-md bg-sky-600 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              {savingNew ? 'Saving...' : 'Add to Watching'}
            </button>
          </form>
        </AnimatedDisclosure>

        {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}

        {loading ? (
          <div className="mt-3 space-y-2">
            {[1, 2].map((n) => (
              <div key={n} className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : displayItems.length === 0 ? (
          <p className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            No series or manga tracked yet. Click <span className="font-medium text-slate-700 dark:text-slate-200">+ Track</span> above to log episode progress directly from your feed.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
            {displayItems.map((entry) => {
              const total = entry.totalEpisodes;
              const pct =
                total && total > 0
                  ? Math.min(100, Math.round((entry.progress / total) * 100))
                  : null;
              const reachedEnd = Boolean(total && entry.progress >= total);
              return (
                <div key={entry.id} className="py-2 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {entry.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{entry.mediaType}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {entry.progress}
                          {total ? ` / ${total}` : ''}
                        </span>
                      </p>
                    </div>
                    {reachedEnd || entry.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3.5 w-3.5" />
                        <span>Done</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === entry.id}
                        onClick={() => handleIncrement(entry)}
                        title="Increment progress by 1"
                        className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold tabular-nums text-slate-700 hover:bg-sky-50 hover:text-sky-600 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-sky-950/60 dark:hover:text-sky-400"
                      >
                        {updatingId === entry.id ? '...' : '+1'}
                      </button>
                    )}
                  </div>
                  {pct !== null && (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-sky-600 transition-all dark:bg-sky-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
