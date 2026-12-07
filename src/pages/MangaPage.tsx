import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eye,
  Heart,
  Layers,
  MessageSquarePlus,
  Palette,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { formatCount, getInitials, timeAgo } from '../lib/format';
import { isSafeAssetOrHttpUrl } from '../shared/validators';
import type {
  MangaChapter,
  MangaFormat,
  MangaReadingMode,
  MangaSeries,
  MangaSeriesStatus,
} from '../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { SeoHead } from '../components/seo/SeoHead';

const FORMAT_TABS: Array<'All' | MangaFormat> = ['All', 'Manga', 'Manhwa', 'Manhua', 'Webtoon', 'One-Shot'];
const FORMAT_OPTIONS: MangaFormat[] = ['Manga', 'Manhwa', 'Manhua', 'Webtoon', 'One-Shot'];
const STATUS_OPTIONS: MangaSeriesStatus[] = ['Ongoing', 'Completed', 'Hiatus'];

function readingModeLabel(mode: MangaReadingMode): string {
  if (mode === 'vertical') return 'Vertical Scroll (Webtoon / Manhwa)';
  if (mode === 'rtl') return 'Right-to-Left (Manga)';
  return 'Left-to-Right (Page)';
}

function SeriesCover({ title, coverUrl, format }: { title: string; coverUrl: string; format: string }) {
  const [failed, setFailed] = useState(false);
  if (coverUrl && isSafeAssetOrHttpUrl(coverUrl) && !failed) {
    return (
      <img
        src={coverUrl}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    );
  }
  return (
    <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-slate-800 via-sky-900 to-slate-950 p-3 text-white">
      <span className="font-mono text-[10px] uppercase tracking-wider text-sky-300">{format}</span>
      <p className="line-clamp-3 text-sm font-bold leading-snug">{title}</p>
    </div>
  );
}

export function MangaPage() {
  const { slug } = useParams<{ slug?: string }>();
  const { profile, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  // Library state
  const [seriesList, setSeriesList] = useState<MangaSeries[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formatFilter, setFormatFilter] = useState<'All' | MangaFormat>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [sort, setSort] = useState<'recent' | 'views' | 'bookmarks'>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'library' | 'studio' | 'bookmarks'>('library');

  // Detail view state (when :slug is present)
  const [detailSeries, setDetailSeries] = useState<MangaSeries | null>(null);
  const [chapters, setChapters] = useState<MangaChapter[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Artist Studio: Create / Edit Series modal
  const [seriesModalOpen, setSeriesModalOpen] = useState(false);
  const [editingSeries, setEditingSeries] = useState<MangaSeries | null>(null);
  const [sTitle, setSTitle] = useState('');
  const [sFormat, setSFormat] = useState<MangaFormat>('Manga');
  const [sReadingMode, setSReadingMode] = useState<MangaReadingMode>('rtl');
  const [sStatus, setSStatus] = useState<MangaSeriesStatus>('Ongoing');
  const [sGenres, setSGenres] = useState('');
  const [sSynopsis, setSSynopsis] = useState('');
  const [sCoverUrl, setSCoverUrl] = useState('');
  const [sMature, setSMature] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingSeries, setSavingSeries] = useState(false);
  const [seriesFormError, setSeriesFormError] = useState('');

  // Artist Studio: Publish / Edit Chapter modal
  const [chapterModalOpen, setChapterModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<MangaChapter | null>(null);
  const [cNumber, setCNumber] = useState('1');
  const [cTitle, setCTitle] = useState('');
  const [cNote, setCNote] = useState('');
  const [cPages, setCPages] = useState<string[]>([]);
  const [pageUrlInput, setPageUrlInput] = useState('');
  const [uploadingPages, setUploadingPages] = useState(false);
  const [savingChapter, setSavingChapter] = useState(false);
  const [chapterFormError, setChapterFormError] = useState('');

  // Delete Confirmations
  const [deleteSeriesTarget, setDeleteSeriesTarget] = useState<MangaSeries | null>(null);
  const [deleteChapterTarget, setDeleteChapterTarget] = useState<MangaChapter | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadLibrary = useCallback(async () => {
    if (slug) return;
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ sort });
      if (formatFilter !== 'All') qs.set('format', formatFilter);
      if (statusFilter !== 'All') qs.set('status', statusFilter);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      if (viewMode === 'studio' && profile?.uid) qs.set('authorUid', profile.uid);
      if (viewMode === 'bookmarks' && profile?.uid) qs.set('bookmarked', '1');
      const res = await apiFetch<{ series: MangaSeries[] }>(`/api/manga?${qs.toString()}`);
      setSeriesList(res.series || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load manga & manhwa library.');
    } finally {
      setLoading(false);
    }
  }, [slug, sort, formatFilter, statusFilter, searchQuery, viewMode, profile?.uid]);

  const loadDetail = useCallback(async () => {
    if (!slug) return;
    setDetailLoading(true);
    setDetailError('');
    try {
      const res = await apiFetch<{ series: MangaSeries; chapters: MangaChapter[] }>(
        `/api/manga/${encodeURIComponent(slug)}`,
      );
      setDetailSeries(res.series);
      setChapters(res.chapters || []);
    } catch (err: any) {
      setDetailError(err?.message || 'Series not found.');
    } finally {
      setDetailLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    if (slug) {
      void loadDetail();
    } else {
      void loadLibrary();
    }
  }, [slug, loadDetail, loadLibrary]);

  const studioStats = useMemo(() => {
    const owned = viewMode === 'studio' ? seriesList : [];
    return {
      totalSeries: owned.length,
      totalChapters: owned.reduce((acc, s) => acc + s.chaptersCount, 0),
      totalViews: owned.reduce((acc, s) => acc + s.viewsCount, 0),
      totalBookmarks: owned.reduce((acc, s) => acc + s.likesCount, 0),
    };
  }, [seriesList, viewMode]);

  const openSeriesModal = (existing?: MangaSeries) => {
    setSeriesFormError('');
    if (existing) {
      setEditingSeries(existing);
      setSTitle(existing.title);
      setSFormat(existing.format);
      setSReadingMode(existing.readingMode);
      setSStatus(existing.status);
      setSGenres(existing.genres.join(', '));
      setSSynopsis(existing.synopsis);
      setSCoverUrl(existing.coverUrl);
      setSMature(existing.isMature);
    } else {
      setEditingSeries(null);
      setSTitle('');
      setSFormat('Manga');
      setSReadingMode('rtl');
      setSStatus('Ongoing');
      setSGenres('');
      setSSynopsis('');
      setSCoverUrl('');
      setSMature(false);
    }
    setSeriesModalOpen(true);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setUploadingCover(true);
    setSeriesFormError('');
    try {
      const uploaded = await uploadMediaFile(file);
      setSCoverUrl(uploaded.url);
    } catch (err: any) {
      setSeriesFormError(err?.message || 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSeries(true);
    setSeriesFormError('');
    try {
      const genres = sGenres
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean)
        .slice(0, 6);
      const payload = {
        title: sTitle.trim(),
        format: sFormat,
        readingMode: sReadingMode,
        status: sStatus,
        genres,
        synopsis: sSynopsis.trim(),
        coverUrl: sCoverUrl.trim(),
        isMature: sMature,
        ...(profile
          ? {
              authorUsername: profile.username || undefined,
              authorDisplayName: profile.displayName || undefined,
              authorAvatarUrl: profile.avatarUrl || undefined,
            }
          : {}),
      };

      if (editingSeries) {
        await apiFetch(`/api/manga/${editingSeries.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSeriesModalOpen(false);
        if (slug) await loadDetail();
        else await loadLibrary();
      } else {
        const res = await apiFetch<{ series: MangaSeries }>('/api/manga', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSeriesModalOpen(false);
        navigate(`/manga/${res.series.slug}`);
      }
    } catch (err: any) {
      setSeriesFormError(err?.message || 'Unable to save series.');
    } finally {
      setSavingSeries(false);
    }
  };

  const openChapterModal = (existing?: MangaChapter) => {
    setChapterFormError('');
    if (existing) {
      setEditingChapter(existing);
      setCNumber(String(existing.chapterNumber));
      setCTitle(existing.title);
      setCNote(existing.authorNote);
      setCPages(existing.pages);
    } else {
      const maxNum = chapters.reduce((m, ch) => Math.max(m, ch.chapterNumber), 0);
      setEditingChapter(null);
      setCNumber(String(Math.floor(maxNum) + 1));
      setCTitle('');
      setCNote('');
      setCPages([]);
    }
    setPageUrlInput('');
    setChapterModalOpen(true);
  };

  const handleUploadChapterPages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.currentTarget.files ? Array.from(e.currentTarget.files) : [];
    e.currentTarget.value = '';
    if (files.length === 0) return;
    setUploadingPages(true);
    setChapterFormError('');
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const res = await uploadMediaFile(file);
        uploadedUrls.push(res.url);
      }
      setCPages((prev) => [...prev, ...uploadedUrls].slice(0, 120));
    } catch (err: any) {
      setChapterFormError(err?.message || 'Failed uploading one or more chapter pages.');
    } finally {
      setUploadingPages(false);
    }
  };

  const handleSaveChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailSeries) return;
    setSavingChapter(true);
    setChapterFormError('');
    try {
      const num = Number(cNumber);
      if (Number.isNaN(num) || num < 0) {
        throw new Error('Enter a valid chapter number.');
      }
      if (cPages.length === 0) {
        throw new Error('Add at least 1 uploaded page image or image URL.');
      }
      const payload = {
        chapterNumber: num,
        title: cTitle.trim(),
        authorNote: cNote.trim(),
        pages: cPages,
      };
      if (editingChapter) {
        await apiFetch(`/api/manga/${detailSeries.id}/chapters/${editingChapter.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/manga/${detailSeries.id}/chapters`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setChapterModalOpen(false);
      await loadDetail();
    } catch (err: any) {
      setChapterFormError(err?.message || 'Unable to publish chapter.');
    } finally {
      setSavingChapter(false);
    }
  };

  const handleToggleBookmark = async (target: MangaSeries) => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    const res = await apiFetch<{ bookmarked: boolean; likesCount: number }>(
      `/api/manga/${target.id}/bookmark`,
      { method: 'POST' },
    );
    if (detailSeries && detailSeries.id === target.id) {
      setDetailSeries({ ...detailSeries, isBookmarked: res.bookmarked, likesCount: res.likesCount });
    } else {
      setSeriesList((prev) =>
        prev.map((s) =>
          s.id === target.id ? { ...s, isBookmarked: res.bookmarked, likesCount: res.likesCount } : s,
        ),
      );
    }
  };

  const handleConfirmDeleteSeries = async () => {
    if (!deleteSeriesTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/manga/${deleteSeriesTarget.id}`, { method: 'DELETE' });
      setDeleteSeriesTarget(null);
      if (slug) navigate('/manga');
      else await loadLibrary();
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteChapter = async () => {
    if (!detailSeries || !deleteChapterTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/manga/${detailSeries.id}/chapters/${deleteChapterTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteChapterTarget(null);
      await loadDetail();
    } finally {
      setDeleting(false);
    }
  };

  const movePage = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= cPages.length) return;
    const copy = [...cPages];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setCPages(copy);
  };

  // SERIES DETAIL & CHAPTER DIRECTORY VIEW
  if (slug) {
    const canManage =
      profile && detailSeries && (profile.uid === detailSeries.authorUid || profile.role === 'admin');
    const firstChapter = chapters[0] || null;
    const resumeChapter =
      detailSeries?.lastChapterId && chapters.find((c) => c.id === detailSeries.lastChapterId);

    return (
      <div className="space-y-6">
        <SeoHead
          title={detailSeries ? `${detailSeries.title} — ${detailSeries.format}` : 'Manga & Manhwa Reader'}
          description={detailSeries?.synopsis || 'Read indie manga, manhwa, manhua, and webtoons on Aqua Community.'}
        />

        <div className="flex items-center justify-between gap-3">
          <Link
            to="/manga"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Manga &amp; Manhwa Library
          </Link>
        </div>

        {detailLoading ? (
          <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        ) : detailError || !detailSeries ? (
          <EmptyState
            title="Series not found"
            description={detailError || 'This manga or manhwa series could not be found.'}
            actionLabel="Browse Library"
            actionTo="/manga"
          />
        ) : (
          <>
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="grid gap-6 md:grid-cols-[190px_minmax(0,1fr)]">
                <div className="aspect-[3/4] w-48 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                  <SeriesCover
                    title={detailSeries.title}
                    coverUrl={detailSeries.coverUrl}
                    format={detailSeries.format}
                  />
                </div>

                <div className="flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-sky-700 dark:text-sky-400">
                        {detailSeries.format}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{detailSeries.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>{readingModeLabel(detailSeries.readingMode)}</span>
                      {detailSeries.isMature && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            Mature (18+)
                          </span>
                        </>
                      )}
                    </div>

                    <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                      {detailSeries.title}
                    </h1>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                      <Link
                        to={`/u/${detailSeries.authorUsername}`}
                        className="inline-flex items-center gap-1.5 font-medium text-slate-800 hover:underline dark:text-slate-200"
                      >
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
                          {getInitials(detailSeries.authorDisplayName)}
                        </span>
                        @{detailSeries.authorUsername}
                      </Link>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Layers className="h-3.5 w-3.5" /> {detailSeries.chaptersCount} chapters
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Eye className="h-3.5 w-3.5" /> {formatCount(detailSeries.viewsCount)} reads
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Heart className="h-3.5 w-3.5" /> {formatCount(detailSeries.likesCount)} bookmarks
                      </span>
                    </div>

                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {detailSeries.synopsis}
                    </p>

                    {detailSeries.genres.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Genres: {detailSeries.genres.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    {resumeChapter ? (
                      <Link
                        to={`/manga/${detailSeries.slug}/chapter/${resumeChapter.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                      >
                        <BookOpen className="h-4 w-4" />
                        Resume Ch. {resumeChapter.chapterNumber}
                      </Link>
                    ) : firstChapter ? (
                      <Link
                        to={`/manga/${detailSeries.slug}/chapter/${firstChapter.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                      >
                        <BookOpen className="h-4 w-4" />
                        Start Reading Ch. {firstChapter.chapterNumber}
                      </Link>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(detailSeries)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                        detailSeries.isBookmarked
                          ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Bookmark className="h-4 w-4" />
                      {detailSeries.isBookmarked ? 'Bookmarked' : 'Bookmark'}
                    </button>

                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => openChapterModal()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                        >
                          <Plus className="h-4 w-4" />
                          Upload Chapter
                        </button>
                        <button
                          type="button"
                          onClick={() => openSeriesModal(detailSeries)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                          Edit Series
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigate('/submit', {
                              state: {
                                prefill: {
                                  postType: 'media',
                                  division: 'entertainment',
                                  category:
                                    detailSeries.format === 'Manhwa' || detailSeries.format === 'Webtoon'
                                      ? 'Manhwa'
                                      : detailSeries.format === 'Manhua'
                                        ? 'Manhua'
                                        : 'Manga',
                                  title: `[${detailSeries.format}] ${detailSeries.title} — ${
                                    chapters.length > 0
                                      ? `Chapter ${chapters[chapters.length - 1].chapterNumber} Now Live`
                                      : 'New Series Announcement'
                                  }`,
                                  flair: detailSeries.format,
                                  body: `${detailSeries.synopsis}\n\nRead here on Aqua Community: /manga/${detailSeries.slug}`,
                                },
                              },
                            });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                        >
                          <MessageSquarePlus className="h-4 w-4" />
                          Announce in Feed
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteSeriesTarget(detailSeries)}
                          aria-label="Delete series"
                          className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Chapters List */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Chapters ({chapters.length})
                </h2>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openChapterModal()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Chapter
                  </button>
                )}
              </div>

              {chapters.length === 0 ? (
                <EmptyState
                  title="No chapters published yet"
                  description={
                    canManage
                      ? 'Upload your manga panels or vertical webtoon strips to publish Chapter 1.'
                      : 'The creator has not uploaded any chapters yet. Bookmark this series to keep track of updates.'
                  }
                  actionLabel={canManage ? 'Upload Chapter 1' : undefined}
                  onAction={canManage ? () => openChapterModal() : undefined}
                />
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {chapters.map((ch) => (
                    <div
                      key={ch.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <Link
                        to={`/manga/${detailSeries.slug}/chapter/${ch.id}`}
                        className="min-w-0 flex-1"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-sky-700 tabular-nums dark:text-sky-400">
                            Ch. {ch.chapterNumber}
                          </span>
                          <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                            {ch.title}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {ch.pageCount} {ch.pageCount === 1 ? 'page' : 'pages'} · {formatCount(ch.viewsCount)} reads · {timeAgo(ch.createdAt)}
                        </p>
                      </Link>

                      <div className="flex items-center gap-2">
                        <Link
                          to={`/manga/${detailSeries.slug}/chapter/${ch.id}`}
                          className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                        >
                          Read
                        </Link>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                const full = await apiFetch<{ chapter: MangaChapter }>(
                                  `/api/manga/${detailSeries.id}/chapters/${ch.id}`,
                                );
                                openChapterModal(full.chapter);
                              }}
                              aria-label={`Edit Chapter ${ch.chapterNumber}`}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteChapterTarget(ch)}
                              aria-label={`Delete Chapter ${ch.chapterNumber}`}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* Series Modal */}
        <Modal
          open={seriesModalOpen}
          onClose={() => setSeriesModalOpen(false)}
          title={editingSeries ? 'Edit Series Details' : 'Create Manga / Manhwa Series'}
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleSaveSeries} className="space-y-3">
            {seriesFormError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {seriesFormError}
              </div>
            )}
            <input
              type="text"
              required
              minLength={2}
              maxLength={140}
              placeholder="Series Title"
              value={sTitle}
              onChange={(e) => setSTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={sFormat}
                onChange={(e) => {
                  const fmt = e.target.value as MangaFormat;
                  setSFormat(fmt);
                  if (!editingSeries) {
                    setSReadingMode(fmt === 'Manhwa' || fmt === 'Webtoon' || fmt === 'Manhua' ? 'vertical' : 'rtl');
                  }
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {FORMAT_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <select
                value={sReadingMode}
                onChange={(e) => setSReadingMode(e.target.value as MangaReadingMode)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="vertical">Vertical Scroll</option>
                <option value="rtl">Manga (RTL)</option>
                <option value="ltr">Page (LTR)</option>
              </select>
              <select
                value={sStatus}
                onChange={(e) => setSStatus(e.target.value as MangaSeriesStatus)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              placeholder="Genres (comma-separated: Action, Fantasy, Slice of Life)"
              value={sGenres}
              onChange={(e) => setSGenres(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={2500}
              placeholder="Synopsis & story premise..."
              value={sSynopsis}
              onChange={(e) => setSSynopsis(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Cover image URL or upload"
                  value={sCoverUrl}
                  onChange={(e) => setSCoverUrl(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingCover ? 'Uploading...' : 'Upload Cover'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleCoverUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={sMature}
                  onChange={(e) => setSMature(e.target.checked)}
                />
                Mark series as Mature (18+)
              </label>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingSeries || uploadingCover}
                className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {savingSeries ? 'Saving...' : editingSeries ? 'Save Series' : 'Create Series'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Chapter Upload / Page Reorder Modal */}
        <Modal
          open={chapterModalOpen}
          onClose={() => setChapterModalOpen(false)}
          title={editingChapter ? `Edit Chapter ${editingChapter.chapterNumber}` : 'Upload Chapter'}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={handleSaveChapter} className="space-y-4">
            {chapterFormError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {chapterFormError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Chapter #
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  required
                  value={cNumber}
                  onChange={(e) => setCNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Chapter Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  placeholder="e.g. The Ink Awakens"
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Author&apos;s Note (optional)
              </label>
              <textarea
                rows={2}
                maxLength={1500}
                placeholder="Thank readers, share production notes, or link your next update..."
                value={cNote}
                onChange={(e) => setCNote(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Chapter Pages ({cPages.length} / 120)
                </p>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingPages ? 'Uploading Pages...' : 'Upload Panel Images'}
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleUploadChapterPages}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="Or paste image URL (https://...)"
                  value={pageUrlInput}
                  onChange={(e) => setPageUrlInput(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    const url = pageUrlInput.trim();
                    if (!url || !isSafeAssetOrHttpUrl(url)) {
                      setChapterFormError('Enter a valid http(s) image URL.');
                      return;
                    }
                    setChapterFormError('');
                    setCPages((prev) => [...prev, url].slice(0, 120));
                    setPageUrlInput('');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Add Page URL
                </button>
              </div>

              {cPages.length > 0 && (
                <div className="max-h-52 space-y-1.5 overflow-y-auto pt-1">
                  {cPages.map((pg, idx) => (
                    <div
                      key={`${pg}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                          #{idx + 1}
                        </span>
                        <img
                          src={pg}
                          alt={`Page ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded object-cover"
                        />
                        <span className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {pg}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => movePage(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move page up"
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => movePage(idx, 1)}
                          disabled={idx === cPages.length - 1}
                          aria-label="Move page down"
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCPages((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove page"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingChapter || uploadingPages}
                className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {savingChapter
                  ? 'Publishing...'
                  : editingChapter
                    ? 'Save Chapter'
                    : 'Publish Chapter'}
              </button>
            </div>
          </form>
        </Modal>

        <ConfirmModal
          open={Boolean(deleteSeriesTarget)}
          onClose={() => setDeleteSeriesTarget(null)}
          onConfirm={handleConfirmDeleteSeries}
          title="Delete series?"
          description={`Permanently delete "${deleteSeriesTarget?.title || ''}" and all of its chapters?`}
          confirmLabel="Delete Series"
          danger
          loading={deleting}
        />

        <ConfirmModal
          open={Boolean(deleteChapterTarget)}
          onClose={() => setDeleteChapterTarget(null)}
          onConfirm={handleConfirmDeleteChapter}
          title="Delete chapter?"
          description={`Remove Chapter ${deleteChapterTarget?.chapterNumber}: "${deleteChapterTarget?.title || ''}"?`}
          confirmLabel="Delete Chapter"
          danger
          loading={deleting}
        />
      </div>
    );
  }

  // MAIN LIBRARY & ARTIST STUDIO DIRECTORY
  return (
    <div className="space-y-6">
      <SeoHead
        title="Manga, Manhwa & Webtoon Reader — Aqua Studio"
        description="Read original Manga, Manhwa, Manhua, and Webtoons, or launch your Manga Artist Studio to publish multi-page chapters and track readership."
      />

      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
              <BookOpen className="h-4 w-4" />
              <span>Aqua Reading &amp; Manga Artist Studio</span>
            </div>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
              Manga, Manhwa &amp; Webtoon Reader
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Read creator-published Manga (RTL), Manhwa, Manhua, and vertical Webtoons, or publish your own series and multi-panel chapters from the Artist Studio.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {profile ? (
              <button
                type="button"
                onClick={() => openSeriesModal()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500"
              >
                <Plus className="h-4 w-4" />
                Publish Series
              </button>
            ) : (
              <GoogleSignInButton onClick={loginWithGoogle} />
            )}
          </div>
        </div>

        {/* Mode Switcher + Format Tabs */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            {FORMAT_TABS.map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  formatFilter === fmt
                    ? 'bg-sky-600 text-white dark:bg-sky-500'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('library')}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                viewMode === 'library'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Read Library
            </button>
            {profile && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('bookmarks')}
                  className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                    viewMode === 'bookmarks'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Bookmarks
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('studio')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                    viewMode === 'studio'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Palette className="h-3 w-3" />
                  Artist Studio
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search & Sort Controls */}
        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_160px_160px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, genres, creators..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by series status"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="All">All Statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as any)}
            aria-label="Sort series"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <option value="recent">Recently Updated</option>
            <option value="views">Most Read</option>
            <option value="bookmarks">Most Bookmarked</option>
          </select>
        </div>
      </div>

      {/* Real Artist Studio Analytics Summary */}
      {viewMode === 'studio' && profile && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <BarChart3 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span>Manga Artist Studio Telemetry</span>
            </div>
            <button
              type="button"
              onClick={() => openSeriesModal()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
            >
              <Plus className="h-3.5 w-3.5" /> New Series
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {studioStats.totalSeries}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Published Series</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {studioStats.totalChapters}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Chapters</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCount(studioStats.totalViews)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Cumulative Reads</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {formatCount(studioStats.totalBookmarks)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Reader Bookmarks</p>
            </div>
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Series Grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : seriesList.length === 0 ? (
        <EmptyState
          title={
            viewMode === 'studio'
              ? 'Your Manga Artist Studio has no series yet'
              : viewMode === 'bookmarks'
                ? 'No bookmarked series yet'
                : 'No manga or manhwa series published yet'
          }
          description={
            viewMode === 'studio'
              ? 'Create a series, upload panels or vertical webtoon strips, and choose RTL or Vertical Scroll reader direction.'
              : 'Be the first creator to publish a Manga, Manhwa, Manhua, or Webtoon series on Aqua Community.'
          }
          actionLabel={profile ? 'Publish Series' : undefined}
          onAction={profile ? () => openSeriesModal() : undefined}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {seriesList.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-800"
            >
              <div className="flex gap-3.5">
                <Link
                  to={`/manga/${item.slug}`}
                  className="h-32 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <SeriesCover title={item.title} coverUrl={item.coverUrl} format={item.format} />
                </Link>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-sky-700 dark:text-sky-400">
                      {item.format} · {item.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(item)}
                      aria-label={`Bookmark ${item.title}`}
                      className={`rounded p-1 transition-colors ${
                        item.isBookmarked
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <h2 className="line-clamp-2 text-base font-bold text-slate-900 dark:text-slate-100">
                    <Link to={`/manga/${item.slug}`} className="hover:text-sky-600 dark:hover:text-sky-400">
                      {item.title}
                    </Link>
                  </h2>

                  <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {item.synopsis}
                  </p>

                  {item.genres.length > 0 && (
                    <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                      {item.genres.slice(0, 3).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <Link to={`/u/${item.authorUsername}`} className="font-medium text-slate-700 hover:underline dark:text-slate-300">
                  @{item.authorUsername}
                </Link>
                <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span>{item.chaptersCount} ch</span>
                  <span>{formatCount(item.viewsCount)} reads</span>
                  <Link
                    to={`/manga/${item.slug}`}
                    className="inline-flex items-center gap-1 font-sans font-semibold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    Open
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create Series Modal (from main directory) */}
      <Modal
        open={seriesModalOpen}
        onClose={() => setSeriesModalOpen(false)}
        title={editingSeries ? 'Edit Series Details' : 'Create Manga / Manhwa Series'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveSeries} className="space-y-3">
          {seriesFormError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {seriesFormError}
            </div>
          )}
          <input
            type="text"
            required
            minLength={2}
            maxLength={140}
            placeholder="Series Title"
            value={sTitle}
            onChange={(e) => setSTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={sFormat}
              onChange={(e) => {
                const fmt = e.target.value as MangaFormat;
                setSFormat(fmt);
                setSReadingMode(fmt === 'Manhwa' || fmt === 'Webtoon' || fmt === 'Manhua' ? 'vertical' : 'rtl');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {FORMAT_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <select
              value={sReadingMode}
              onChange={(e) => setSReadingMode(e.target.value as MangaReadingMode)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="vertical">Vertical Scroll</option>
              <option value="rtl">Manga (RTL)</option>
              <option value="ltr">Page (LTR)</option>
            </select>
            <select
              value={sStatus}
              onChange={(e) => setSStatus(e.target.value as MangaSeriesStatus)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            placeholder="Genres (comma-separated: Action, Fantasy, Slice of Life)"
            value={sGenres}
            onChange={(e) => setSGenres(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <textarea
            rows={3}
            required
            minLength={10}
            maxLength={2500}
            placeholder="Synopsis & story premise..."
            value={sSynopsis}
            onChange={(e) => setSSynopsis(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Cover image URL or upload"
                value={sCoverUrl}
                onChange={(e) => setSCoverUrl(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {uploadingCover ? 'Uploading...' : 'Upload Cover'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleCoverUpload}
                  className="hidden"
                />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={sMature}
                onChange={(e) => setSMature(e.target.checked)}
              />
              Mark series as Mature (18+)
            </label>
          </div>
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingSeries || uploadingCover}
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {savingSeries ? 'Creating...' : 'Create Series'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
