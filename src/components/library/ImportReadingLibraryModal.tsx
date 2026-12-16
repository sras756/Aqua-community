import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  FileUp,
  Globe,
  Loader2,
  Search,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  parseBookmarksOrHtmlPage,
  parseLibraryCsv,
  parseLibraryJson,
  parseMyAnimeListXml,
  parseOpdsOrRssXml,
} from '../../shared/libraryImport';
import {
  WATCHLIST_MEDIA_TYPES,
  WATCHLIST_STATUSES,
  WATCHLIST_STATUS_LABELS,
  type WatchlistStatus,
} from '../../shared/taxonomy';
import type {
  ImportedLibraryItem,
  LibraryImportPreviewResult,
  MangaSeries,
  WatchlistEntry,
} from '../../shared/types';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/AnimatedSelect';

interface ImportReadingLibraryModalProps {
  open: boolean;
  onClose: () => void;
  existingWatchlist?: WatchlistEntry[];
  aquaMangaCatalog?: MangaSeries[];
  onImported?: (summary: { createdCount: number; updatedCount: number }) => void | Promise<void>;
}

type ImportSourceMode = 'url' | 'username' | 'file';

interface SelectableImportRow extends ImportedLibraryItem {
  rowKey: string;
  selected: boolean;
  existingEntryId: string | null;
  aquaSeriesSlug: string | null;
}

export function ImportReadingLibraryModal({
  open,
  onClose,
  existingWatchlist,
  aquaMangaCatalog,
  onImported,
}: ImportReadingLibraryModalProps) {
  const { profile } = useAuth();
  const [sourceMode, setSourceMode] = useState<ImportSourceMode>('url');

  // Step 1: Fetch inputs
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [platform, setPlatform] = useState<'anilist' | 'myanimelist'>('anilist');
  const [extUsername, setExtUsername] = useState('');
  const [listType, setListType] = useState<'MANGA' | 'ANIME' | 'BOTH'>('MANGA');
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');

  // Existing library lookup (when opened outside ProfilePage)
  const [loadedExisting, setLoadedExisting] = useState<WatchlistEntry[]>([]);
  const [loadedAquaSeries, setLoadedAquaSeries] = useState<MangaSeries[]>([]);

  // Step 2: Review & Commit state
  const [previewMeta, setPreviewMeta] = useState<{
    provider: string;
    sourceLabel: string;
    sourceUrl: string;
    warnings?: string[];
  } | null>(null);
  const [rows, setRows] = useState<SelectableImportRow[]>([]);
  const [duplicatePolicy, setDuplicatePolicy] = useState<'skip' | 'update'>('skip');
  const [visibility, setVisibility] = useState<'public' | 'private'>(
    profile?.privacy?.watchlistVisibility || 'public',
  );
  const [filterText, setFilterText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState({ done: 0, total: 0 });
  const [importResult, setImportResult] = useState<{
    createdCount: number;
    updatedCount: number;
    failedCount: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFetchError('');
    setImportResult(null);

    if (existingWatchlist) {
      setLoadedExisting(existingWatchlist);
    } else if (profile) {
      apiFetch<{ items: WatchlistEntry[] }>('/api/watchlists/mine')
        .then((res) => setLoadedExisting(res.items || []))
        .catch(() => {});
    }

    if (aquaMangaCatalog) {
      setLoadedAquaSeries(aquaMangaCatalog);
    } else {
      apiFetch<{ series: MangaSeries[] }>('/api/manga?sort=recent')
        .then((res) => setLoadedAquaSeries(res.series || []))
        .catch(() => {});
    }
  }, [open, existingWatchlist, aquaMangaCatalog, profile]);

  const existingByTitle = useMemo(() => {
    const map = new Map<string, WatchlistEntry>();
    for (const entry of loadedExisting) {
      map.set(entry.title.trim().toLowerCase(), entry);
    }
    return map;
  }, [loadedExisting]);

  const aquaSeriesByTitle = useMemo(() => {
    const map = new Map<string, MangaSeries>();
    for (const s of loadedAquaSeries) {
      map.set(s.title.trim().toLowerCase(), s);
    }
    return map;
  }, [loadedAquaSeries]);

  const applyParsedPreview = (preview: LibraryImportPreviewResult) => {
    setPreviewMeta({
      provider: preview.provider,
      sourceLabel: preview.sourceLabel,
      sourceUrl: preview.sourceUrl,
      warnings: preview.warnings,
    });
    const built: SelectableImportRow[] = (preview.items || []).map((item, idx) => {
      const normalized = item.title.trim().toLowerCase();
      const existing = existingByTitle.get(normalized);
      const aquaMatch = aquaSeriesByTitle.get(normalized);
      return {
        ...item,
        rowKey: `${normalized}_${idx}`,
        selected: !existing,
        existingEntryId: existing?.id || null,
        aquaSeriesSlug: aquaMatch?.slug || null,
      };
    });
    setRows(built);
    setImportResult(null);
    if (built.length === 0) {
      setFetchError(
        'No readable titles were found at that source. Verify the list is public or try exporting as XML / JSON / CSV / HTML Bookmarks.',
      );
    }
  };

  const handleFetchFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setFetchError('');
    setFetching(true);
    try {
      const res = await apiFetch<LibraryImportPreviewResult>('/api/library/import/url', {
        method: 'POST',
        body: JSON.stringify({
          url: websiteUrl.trim(),
          listType,
        }),
      });
      applyParsedPreview(res);
    } catch (err: any) {
      setFetchError(err?.message || 'Unable to fetch reading library from that website.');
    } finally {
      setFetching(false);
    }
  };

  const handleFetchByUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    setFetchError('');
    setFetching(true);
    try {
      const res = await apiFetch<LibraryImportPreviewResult>('/api/library/import/url', {
        method: 'POST',
        body: JSON.stringify({
          provider: platform,
          username: extUsername.trim(),
          listType,
        }),
      });
      applyParsedPreview(res);
    } catch (err: any) {
      setFetchError(err?.message || 'Unable to load public reading list for that username.');
    } finally {
      setFetching(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFetchError('');

    if (file.size > 5 * 1024 * 1024) {
      setFetchError('Export file must be under 5 MB.');
      return;
    }

    setFetching(true);
    try {
      const text = await file.text();
      const lowerName = file.name.toLowerCase();
      const trimmed = text.trim();

      let items: ImportedLibraryItem[] = [];
      let provider: LibraryImportPreviewResult['provider'] = 'json';

      if (lowerName.endsWith('.xml') || /<myanimelist[\s>]/i.test(trimmed)) {
        if (/<myanimelist[\s>]/i.test(trimmed)) {
          provider = 'myanimelist';
          items = parseMyAnimeListXml(text);
        } else {
          const feed = parseOpdsOrRssXml(text);
          provider = feed.provider;
          items = feed.items;
        }
      } else if (lowerName.endsWith('.csv')) {
        provider = 'csv';
        items = parseLibraryCsv(text);
      } else if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || /<dt><a/i.test(trimmed)) {
        const htmlParsed = parseBookmarksOrHtmlPage(text);
        provider = htmlParsed.provider;
        items = htmlParsed.items;
      } else if (lowerName.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
        provider = 'json';
        items = parseLibraryJson(text);
      } else {
        items = parseLibraryCsv(text);
        provider = 'csv';
      }

      applyParsedPreview({
        provider,
        sourceLabel: file.name,
        sourceUrl: '',
        items,
      });
    } catch (err: any) {
      setFetchError(err?.message || 'Unable to parse uploaded reading list file.');
    } finally {
      setFetching(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.title.toLowerCase().includes(q));
  }, [rows, filterText]);

  const actionableRows = useMemo(() => {
    return rows.filter((r) => {
      if (!r.selected) return false;
      if (r.existingEntryId && duplicatePolicy === 'skip') return false;
      return true;
    });
  }, [rows, duplicatePolicy]);

  const existingCount = useMemo(() => rows.filter((r) => Boolean(r.existingEntryId)).length, [rows]);

  const handleCommitImport = async () => {
    if (actionableRows.length === 0) return;
    setImporting(true);
    setFetchError('');
    setImportProgress({ done: 0, total: actionableRows.length });

    let createdCount = 0;
    let updatedCount = 0;
    let failedCount = 0;

    const batchSize = 5;
    for (let i = 0; i < actionableRows.length; i += batchSize) {
      const slice = actionableRows.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (item) => {
          try {
            const payload = {
              mediaType: item.mediaType || 'Manga',
              title: item.title.slice(0, 160),
              coverUrl: item.coverUrl || '',
              status: item.status,
              progress: Math.max(0, Math.floor(item.progress || 0)),
              totalEpisodes: item.totalEpisodes ?? null,
              rating: item.rating ?? null,
              notes: (item.notes || (item.sourceUrl ? `Source: ${item.sourceUrl}` : '')).slice(0, 1000),
              isFavourite: false,
              visibility,
            };

            if (item.existingEntryId && duplicatePolicy === 'update') {
              await apiFetch(`/api/watchlists/${encodeURIComponent(item.existingEntryId)}`, {
                method: 'PATCH',
                body: JSON.stringify(payload),
              });
              updatedCount += 1;
            } else if (!item.existingEntryId) {
              await apiFetch('/api/watchlists', {
                method: 'POST',
                body: JSON.stringify(payload),
              });
              createdCount += 1;
            }
          } catch {
            failedCount += 1;
          }
        }),
      );
      setImportProgress({
        done: Math.min(actionableRows.length, i + slice.length),
        total: actionableRows.length,
      });
    }

    setImporting(false);
    setImportResult({ createdCount, updatedCount, failedCount });
    if (onImported && (createdCount > 0 || updatedCount > 0)) {
      await onImported({ createdCount, updatedCount });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import Reading Library from Website"
      maxWidth="max-w-3xl"
    >
      <div className="max-h-[78vh] space-y-4 overflow-y-auto pr-1">
        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setSourceMode('url');
              setFetchError('');
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              sourceMode === 'url'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Website URL
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceMode('username');
              setFetchError('');
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              sourceMode === 'username'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5" />
            By Username
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceMode('file');
              setFetchError('');
            }}
            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              sourceMode === 'file'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            Backup File
          </button>
        </div>

        {/* Source Input Panels */}
        {sourceMode === 'url' && (
          <form
            onSubmit={handleFetchFromUrl}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40"
          >
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Paste a public reading list or series page URL from MangaFire (mangafire.to), AniList, MyAnimeList, MangaDex Lists, OPDS/Atom, or RSS feeds.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Quick preset:</span>
              <button
                type="button"
                onClick={() => setWebsiteUrl('https://mangafire.to/filter?sort=most_viewed')}
                className="font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                MangaFire (mangafire.to)
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                required
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://mangafire.to/filter?sort=most_viewed or https://anilist.co/user/..."
                className="min-w-[240px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <Select
                value={listType}
                onChange={(e) => setListType(e.target.value as 'MANGA' | 'ANIME' | 'BOTH')}
                aria-label="List media focus"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="MANGA">Manga / Manhwa</option>
                <option value="ANIME">Anime</option>
                <option value="BOTH">Both</option>
              </Select>
              <button
                type="submit"
                disabled={fetching || !websiteUrl.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                {fetching ? 'Fetching...' : 'Fetch Library'}
              </button>
            </div>
          </form>
        )}

        {sourceMode === 'username' && (
          <form
            onSubmit={handleFetchByUsername}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/40"
          >
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sync a public reading or watch list directly from AniList or MyAnimeList using your account username.
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[150px_1fr_140px_auto]">
              <Select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as 'anilist' | 'myanimelist')}
                aria-label="External platform"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="anilist">AniList</option>
                <option value="myanimelist">MyAnimeList</option>
              </Select>
              <input
                type="text"
                required
                value={extUsername}
                onChange={(e) => setExtUsername(e.target.value)}
                placeholder="Public username"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <Select
                value={listType}
                onChange={(e) => setListType(e.target.value as 'MANGA' | 'ANIME' | 'BOTH')}
                aria-label="List type"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="MANGA">Manga / Manhwa</option>
                <option value="ANIME">Anime</option>
                <option value="BOTH">Both</option>
              </Select>
              <button
                type="submit"
                disabled={fetching || !extUsername.trim()}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {fetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserCheck className="h-3.5 w-3.5" />}
                {fetching ? 'Loading...' : 'Load List'}
              </button>
            </div>
          </form>
        )}

        {sourceMode === 'file' && (
          <div className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-5 text-center dark:border-slate-700 dark:bg-slate-950/40">
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
              Upload MyAnimeList XML, Mihon / Tachiyomi JSON, Kenmei / Goodreads CSV, OPDS XML, or Browser HTML Bookmarks
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Parsed locally in your browser before saving to your Aqua Reading Library.
            </p>
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0">
              <FileUp className="h-4 w-4" />
              {fetching ? 'Parsing file...' : 'Choose Export File (.xml, .json, .csv, .html)'}
              <input
                type="file"
                accept=".xml,.json,.csv,.html,.htm,application/xml,application/json,text/csv,text/html"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        )}

        {fetchError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
            {fetchError}
          </div>
        )}

        {previewMeta?.warnings && previewMeta.warnings.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            {previewMeta.warnings.join(' · ')}
          </div>
        )}

        {importResult && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Imported {importResult.createdCount} new title{importResult.createdCount === 1 ? '' : 's'}
                {importResult.updatedCount > 0 ? ` · Updated ${importResult.updatedCount}` : ''}
                {importResult.failedCount > 0 ? ` · ${importResult.failedCount} skipped/failed` : ''}
              </span>
            </div>
            {profile?.username && (
              <Link
                to={`/u/${profile.username}?tab=watchlists`}
                onClick={onClose}
                className="font-semibold text-emerald-800 underline hover:no-underline dark:text-emerald-200"
              >
                Open Reading Library &rarr;
              </Link>
            )}
          </div>
        )}

        {/* Preview & Reconciliation Table */}
        {rows.length > 0 && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {previewMeta?.sourceLabel}
                </span>{' '}
                · <span className="font-mono tabular-nums">{rows.length}</span> found
                {existingCount > 0 ? (
                  <>
                    {' '}
                    · <span className="font-mono tabular-nums">{existingCount}</span> already in your library
                  </>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Select
                  value={duplicatePolicy}
                  onChange={(e) => {
                    const next = e.target.value as 'skip' | 'update';
                    setDuplicatePolicy(next);
                    setRows((prev) =>
                      prev.map((r) =>
                        r.existingEntryId ? { ...r, selected: next === 'update' } : r,
                      ),
                    );
                  }}
                  aria-label="Duplicate handling"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="skip">Skip existing titles</option>
                  <option value="update">Update existing titles</option>
                </Select>
                <Select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                  aria-label="Imported visibility"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="public">Public library</option>
                  <option value="private">Private to me</option>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter extracted titles..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setRows((prev) =>
                      prev.map((r) => ({
                        ...r,
                        selected: duplicatePolicy === 'skip' ? !r.existingEntryId : true,
                      })),
                    )
                  }
                  className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Select All
                </button>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.map((r) => ({ ...r, selected: false })))}
                  className="font-medium text-slate-500 hover:underline dark:text-slate-400"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="w-8 px-3 py-2"></th>
                    <th className="px-3 py-2 font-medium">Title</th>
                    <th className="px-3 py-2 font-medium">Format</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Progress</th>
                    <th className="px-3 py-2 text-right font-medium">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRows.map((row) => (
                    <tr key={row.rowKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r) =>
                                r.rowKey === row.rowKey ? { ...r, selected: e.target.checked } : r,
                              ),
                            )
                          }
                          aria-label={`Select ${row.title}`}
                          className="h-4 w-4 rounded border-slate-300 text-sky-600"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{row.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {row.existingEntryId && (
                            <span className="font-medium text-amber-600 dark:text-amber-400">
                              Already in library
                            </span>
                          )}
                          {row.aquaSeriesSlug && (
                            <>
                              {row.existingEntryId && <span aria-hidden="true">·</span>}
                              <Link
                                to={`/manga/${row.aquaSeriesSlug}`}
                                onClick={onClose}
                                className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                              >
                                Read on Aqua
                              </Link>
                            </>
                          )}
                          {row.sourceUrl && (
                            <>
                              {(row.existingEntryId || row.aquaSeriesSlug) && <span aria-hidden="true">·</span>}
                              <a
                                href={row.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 hover:text-slate-800 dark:hover:text-slate-200"
                              >
                                Source <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <Select
                          value={row.mediaType}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r) =>
                                r.rowKey === row.rowKey ? { ...r, mediaType: e.target.value } : r,
                              ),
                            )
                          }
                          aria-label={`Format for ${row.title}`}
                          className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                        >
                          {WATCHLIST_MEDIA_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        <Select
                          value={row.status}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((r) =>
                                r.rowKey === row.rowKey
                                  ? { ...r, status: e.target.value as WatchlistStatus }
                                  : r,
                              ),
                            )
                          }
                          aria-label={`Status for ${row.title}`}
                          className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                        >
                          {WATCHLIST_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {WATCHLIST_STATUS_LABELS[s]}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.progress}
                        {row.totalEpisodes ? `/${row.totalEpisodes}` : ''}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.rating ? `${row.rating}/10` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {importing
                  ? `Saving ${importProgress.done} / ${importProgress.total}...`
                  : `${actionableRows.length} title${actionableRows.length === 1 ? '' : 's'} ready to import`}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={importing || actionableRows.length === 0}
                  onClick={handleCommitImport}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {importing ? 'Importing...' : `Import ${actionableRows.length} Title${actionableRows.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
