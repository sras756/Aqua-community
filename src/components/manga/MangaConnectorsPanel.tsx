import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  Check,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { inferConnectorPreset } from '../../shared/mangaConnectors';
import { WATCHLIST_MEDIA_TYPES } from '../../shared/taxonomy';
import type {
  ConnectorSeriesDetail,
  ConnectorTitleItem,
  MangaWebsiteConnector,
} from '../../shared/types';
import { isSafeHttpUrl } from '../../shared/validators';
import { GoogleSignInButton } from '../ui/GoogleSignInButton';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/AnimatedSelect';

export function MangaConnectorsPanel() {
  const { profile, loginWithGoogle } = useAuth();

  const [connectors, setConnectors] = useState<MangaWebsiteConnector[]>([]);
  const [loadingConnectors, setLoadingConnectors] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('builtin_mangafire');

  // Add Website Connector form
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newUrl, setNewUrl] = useState('');
  const [newName, setNewName] = useState('');
  const [newSearchPath, setNewSearchPath] = useState('/search?q={query}');
  const [newMediaType, setNewMediaType] = useState<string>('Manga');
  const [savingConnector, setSavingConnector] = useState(false);
  const [connectorError, setConnectorError] = useState('');

  // Catalog Browse / Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [browsing, setBrowsing] = useState(false);
  const [browseError, setBrowseError] = useState('');
  const [fetchedUrl, setFetchedUrl] = useState('');
  const [results, setResults] = useState<ConnectorTitleItem[]>([]);
  const [savedTitles, setSavedTitles] = useState<Record<string, boolean>>({});
  const [savingTitleKey, setSavingTitleKey] = useState<string | null>(null);

  // Chapter / Series Inspector Modal
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [seriesDetail, setSeriesDetail] = useState<ConnectorSeriesDetail | null>(null);

  const loadConnectors = useCallback(async () => {
    setLoadingConnectors(true);
    try {
      const res = await apiFetch<{ connectors: MangaWebsiteConnector[] }>('/api/connectors');
      const list = res.connectors || [];
      setConnectors(list);
      if (list.length > 0 && !list.some((c) => c.id === selectedId)) {
        setSelectedId(list[0].id);
      }
    } catch {
      // Keep current connectors
    } finally {
      setLoadingConnectors(false);
    }
  }, [selectedId]);

  useEffect(() => {
    loadConnectors();
  }, [loadConnectors]);

  const selectedConnector = useMemo(
    () => connectors.find((c) => c.id === selectedId) || connectors[0] || null,
    [connectors, selectedId],
  );

  // Auto-fill inferred name & search path when typing URL
  const handleUrlInputChange = (val: string) => {
    setNewUrl(val);
    try {
      const preset = inferConnectorPreset(val);
      setNewName((prev) => (prev.trim() ? prev : preset.name));
      setNewSearchPath(preset.searchPathTemplate || '/search?q={query}');
      setNewMediaType(preset.defaultMediaType);
    } catch {
      // Ignore partial URLs while typing
    }
  };

  const handleAddConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      loginWithGoogle();
      return;
    }
    setConnectorError('');
    setSavingConnector(true);
    try {
      const res = await apiFetch<{ connector: MangaWebsiteConnector }>('/api/connectors', {
        method: 'POST',
        body: JSON.stringify({
          url: newUrl.trim(),
          name: newName.trim(),
          searchPathTemplate: newSearchPath.trim(),
          defaultMediaType: newMediaType,
        }),
      });
      setConnectors((prev) => [...prev, res.connector]);
      setSelectedId(res.connector.id);
      setNewUrl('');
      setNewName('');
      setNewSearchPath('/search?q={query}');
      setAddFormOpen(false);
      setResults([]);
      setBrowseError('');
    } catch (err: any) {
      setConnectorError(err?.message || 'Unable to add website connector.');
    } finally {
      setSavingConnector(false);
    }
  };

  const handleToggleStatus = async (c: MangaWebsiteConnector) => {
    const nextStatus = c.status === 'active' ? 'disabled' : 'active';
    try {
      const res = await apiFetch<{ connector: MangaWebsiteConnector }>(
        `/api/connectors/${encodeURIComponent(c.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      setConnectors((prev) => prev.map((item) => (item.id === c.id ? res.connector : item)));
    } catch (err: any) {
      setConnectorError(err?.message || 'Unable to update connector.');
    }
  };

  const handleDeleteConnector = async (c: MangaWebsiteConnector) => {
    try {
      await apiFetch(`/api/connectors/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
      setConnectors((prev) => prev.filter((item) => item.id !== c.id));
      if (selectedId === c.id) {
        setSelectedId('builtin_mangafire');
        setResults([]);
      }
    } catch (err: any) {
      setConnectorError(err?.message || 'Unable to delete website connector.');
    }
  };

  const handleBrowseConnector = async (queryOverride?: string) => {
    if (!selectedConnector) return;
    if (!profile) {
      loginWithGoogle();
      return;
    }
    setBrowseError('');
    setBrowsing(true);
    const activeQuery = queryOverride !== undefined ? queryOverride : searchQuery;
    try {
      const res = await apiFetch<{
        connector: MangaWebsiteConnector;
        fetchedUrl: string;
        items: ConnectorTitleItem[];
      }>(`/api/connectors/${encodeURIComponent(selectedConnector.id)}/browse`, {
        method: 'POST',
        body: JSON.stringify({ query: activeQuery.trim() }),
      });
      setResults(res.items || []);
      setFetchedUrl(res.fetchedUrl || selectedConnector.baseUrl);
      if (!res.items || res.items.length === 0) {
        setBrowseError(
          `Connected to ${selectedConnector.name}, but no titles matched on that page. Try searching a specific title or opening ${selectedConnector.baseUrl} directly.`,
        );
      }
    } catch (err: any) {
      setResults([]);
      setBrowseError(err?.message || `Unable to load catalog from ${selectedConnector.name}.`);
    } finally {
      setBrowsing(false);
    }
  };

  const handleInspectSeries = async (item: ConnectorTitleItem) => {
    if (!selectedConnector) return;
    setDetailModalOpen(true);
    setDetailLoading(true);
    setDetailError('');
    setSeriesDetail(null);
    try {
      const res = await apiFetch<{ detail: ConnectorSeriesDetail }>(
        `/api/connectors/${encodeURIComponent(selectedConnector.id)}/series`,
        {
          method: 'POST',
          body: JSON.stringify({ url: item.url }),
        },
      );
      setSeriesDetail(res.detail);
    } catch (err: any) {
      setDetailError(err?.message || 'Unable to fetch chapter list from source page.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveToReadingList = async (item: {
    title: string;
    mediaType: string;
    coverUrl: string;
    url: string;
    latestChapterNumber?: number | null;
    connectorName?: string;
  }) => {
    if (!profile) {
      loginWithGoogle();
      return;
    }
    const key = item.title.trim().toLowerCase();
    setSavingTitleKey(key);
    try {
      await apiFetch('/api/watchlists', {
        method: 'POST',
        body: JSON.stringify({
          mediaType: item.mediaType || 'Manga',
          title: item.title.slice(0, 160),
          coverUrl: item.coverUrl || '',
          status: 'plan_to_watch',
          progress: 0,
          totalEpisodes: item.latestChapterNumber || null,
          rating: null,
          notes: `Connected via ${item.connectorName || selectedConnector?.name || 'Website Connector'} (${item.url})`,
          isFavourite: false,
          visibility: profile.privacy?.watchlistVisibility || 'public',
        }),
      });
      setSavedTitles((prev) => ({ ...prev, [key]: true }));
    } catch (err: any) {
      setBrowseError(err?.message || 'Unable to save series to reading list.');
    } finally {
      setSavingTitleKey(null);
    }
  };

  return (
    <section className="space-y-5">
      {/* Header + Add Website Button */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
              <Link2 className="h-4 w-4" />
              <span>Manga Website Connectors</span>
            </div>
            <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
              External Manga Websites &amp; Catalogs
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Browse MangaFire (mangafire.to), MangaDex, AniList Catalog, MyAnimeList (Jikan), or connect any external manga, manhwa, OPDS, or RSS website to track titles and chapters.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setAddFormOpen((v) => !v);
              setConnectorError('');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Website
          </button>
        </div>

        {/* Add Custom Website Connector Form */}
        {addFormOpen && (
          <form
            onSubmit={handleAddConnector}
            className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Add New Manga Website Connector
              </span>
              <button
                type="button"
                onClick={() => handleUrlInputChange('https://mangafire.to')}
                className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                Use https://mangafire.to
              </button>
            </div>

            {connectorError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {connectorError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Website URL
                </label>
                <input
                  type="url"
                  required
                  value={newUrl}
                  onChange={(e) => handleUrlInputChange(e.target.value)}
                  placeholder="https://mangafire.to"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Website Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="MangaFire"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Default Format
                </label>
                <Select
                  value={newMediaType}
                  onChange={(e) => setNewMediaType(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                >
                  {WATCHLIST_MEDIA_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-[240px] flex-1">
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Search Path Template (use {'{query}'})
                </label>
                <input
                  type="text"
                  value={newSearchPath}
                  onChange={(e) => setNewSearchPath(e.target.value)}
                  placeholder="/filter?keyword={query}"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAddFormOpen(false)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConnector || !newUrl.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {savingConnector && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Website
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Connected Websites Grid */}
        {loadingConnectors ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="h-24 animate-pulse rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#070b12]/40"
              />
            ))}
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {connectors.map((c) => {
              const isSelected = selectedConnector?.id === c.id;
              const host = (() => {
                try {
                  return new URL(c.baseUrl).hostname.replace(/^www\./, '');
                } catch {
                  return c.baseUrl;
                }
              })();

              return (
                <div
                  key={c.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                    isSelected
                      ? 'border-sky-500 bg-sky-50/40 dark:border-sky-500 dark:bg-sky-950/20'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/30 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Globe className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                        <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {c.name}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {host} · {c.isBuiltIn ? 'Built-in' : 'Custom'} ·{' '}
                        <span
                          className={
                            c.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {c.status === 'active' ? 'Active' : 'Paused'}
                        </span>
                      </p>
                    </div>

                    {isSafeHttpUrl(c.baseUrl) && (
                      <a
                        href={c.baseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${c.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={c.status === 'disabled'}
                      onClick={() => {
                        setSelectedId(c.id);
                        setResults([]);
                        setBrowseError('');
                      }}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-sky-600 text-white dark:bg-sky-500'
                          : 'border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isSelected ? 'Selected Source' : 'Select Source'}
                    </button>

                    {!c.isBuiltIn && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(c)}
                          title={c.status === 'active' ? 'Pause connector' : 'Resume connector'}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          {c.status === 'active' ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConnector(c)}
                          title="Delete connector"
                          className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Connector Browser */}
      {selectedConnector && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Browse {selectedConnector.name} ({selectedConnector.baseUrl})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Search titles or fetch the live directory from {selectedConnector.name}, inspect chapters, and save series into your Reading Library.
              </p>
            </div>
            {!profile && <GoogleSignInButton onClick={loginWithGoogle} />}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleBrowseConnector();
            }}
            className="flex flex-wrap gap-2"
          >
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${selectedConnector.name} (e.g. Kagurabachi, One Piece, Solo Leveling)...`}
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={browsing || selectedConnector.status === 'disabled'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {browsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              Search {selectedConnector.name}
            </button>
            <button
              type="button"
              disabled={browsing || selectedConnector.status === 'disabled'}
              onClick={() => handleBrowseConnector('')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Load Latest Directory
            </button>
          </form>

          {browseError && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
              <span>{browseError}</span>
              {isSafeHttpUrl(selectedConnector.baseUrl) && (
                <a
                  href={selectedConnector.baseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline dark:text-sky-400"
                >
                  Open {selectedConnector.name}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {fetchedUrl && results.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                {results.length} series loaded from {selectedConnector.name}
              </span>
              {isSafeHttpUrl(fetchedUrl) && (
                <a
                  href={fetchedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400"
                >
                  View source page <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {results.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((item, idx) => {
                const key = item.title.trim().toLowerCase();
                const isSaved = Boolean(savedTitles[key]);
                const isSaving = savingTitleKey === key;

                return (
                  <article
                    key={`${item.url}_${idx}`}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 dark:border-slate-800 dark:bg-slate-950/30"
                  >
                    <div className="flex gap-3">
                      <div className="h-24 w-18 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-900 dark:border-slate-800">
                        {item.coverUrl ? (
                          <img
                            src={item.coverUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center p-1.5 text-center text-[10px] font-semibold text-sky-300">
                            {item.mediaType}
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                          {item.mediaType}
                          {item.latestChapter ? ` · ${item.latestChapter}` : ''}
                        </p>
                        <h4 className="line-clamp-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </h4>
                        {item.description && (
                          <p className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleInspectSeries(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <BookOpen className="h-3 w-3" />
                          Chapters
                        </button>
                        <button
                          type="button"
                          disabled={isSaved || isSaving}
                          onClick={() => handleSaveToReadingList(item)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                            isSaved
                              ? 'bg-emerald-600 text-white'
                              : 'bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60'
                          }`}
                        >
                          {isSaving ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : isSaved ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <BookmarkPlus className="h-3 w-3" />
                          )}
                          {isSaved ? 'Saved' : 'Track'}
                        </button>
                      </div>

                      {isSafeHttpUrl(item.url) && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
                        >
                          Read <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Series Chapters Modal */}
      <Modal
        open={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        title={seriesDetail?.title || 'Series Chapters'}
        maxWidth="max-w-2xl"
      >
        {detailLoading ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-600" />
            Fetching chapter list from {selectedConnector?.name}...
          </div>
        ) : detailError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
            {detailError}
          </div>
        ) : seriesDetail ? (
          <div className="max-h-[72vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex gap-4">
              {seriesDetail.coverUrl && (
                <img
                  src={seriesDetail.coverUrl}
                  alt={seriesDetail.title}
                  referrerPolicy="no-referrer"
                  className="h-32 w-24 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-800"
                />
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                  {seriesDetail.mediaType} · {seriesDetail.status}
                  {seriesDetail.genres.length > 0 ? ` · ${seriesDetail.genres.slice(0, 4).join(', ')}` : ''}
                </p>
                {seriesDetail.synopsis && (
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {seriesDetail.synopsis}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveToReadingList({
                        title: seriesDetail.title,
                        mediaType: seriesDetail.mediaType,
                        coverUrl: seriesDetail.coverUrl,
                        url: seriesDetail.url,
                        latestChapterNumber: seriesDetail.chapters[0]?.chapterNumber ?? null,
                        connectorName: selectedConnector?.name,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Add to Reading Library
                  </button>
                  {isSafeHttpUrl(seriesDetail.url) && (
                    <a
                      href={seriesDetail.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Open on {selectedConnector?.name}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <p className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                Chapters ({seriesDetail.chapters.length})
              </p>
              {seriesDetail.chapters.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No direct chapter reader links are hosted in this catalog entry. Open the series directly on {selectedConnector?.name}.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {seriesDetail.chapters.map((ch, i) => (
                    <div key={`${ch.url}_${i}`} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {ch.label}
                      </span>
                      {isSafeHttpUrl(ch.url) && (
                        <a
                          href={ch.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-semibold text-sky-600 hover:underline dark:text-sky-400"
                        >
                          Read Chapter <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
