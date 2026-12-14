import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Lock,
  Maximize2,
  MessageSquare,
  Pause,
  Play,
  ScrollText,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiFetch } from '../lib/api';
import { timeAgo } from '../lib/format';
import { formatCurrencyCents } from '../shared/pricing';
import type { MangaChapter, MangaChapterComment, MangaReadingMode, MangaSeries } from '../shared/types';
import { PaymentCheckoutPanel, type CheckoutSelectionState } from '../components/payments/PaymentCheckoutPanel';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { SeoHead } from '../components/seo/SeoHead';

interface ChapterSummary {
  id: string;
  chapterNumber: number;
  title: string;
  isLocked?: boolean;
}

type ReaderTheme = 'dark' | 'sepia' | 'light';
type AutoScrollSpeed = 'slow' | 'normal' | 'fast';

export function MangaReaderPage() {
  const { slug, chapterId } = useParams<{ slug: string; chapterId: string }>();
  const { profile, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [series, setSeries] = useState<MangaSeries | null>(null);
  const [chapter, setChapter] = useState<MangaChapter | null>(null);
  const [allChapters, setAllChapters] = useState<ChapterSummary[]>([]);
  const [prevChapter, setPrevChapter] = useState<ChapterSummary | null>(null);
  const [nextChapter, setNextChapter] = useState<ChapterSummary | null>(null);
  const [readingMode, setReadingMode] = useState<MangaReadingMode>('vertical');
  const [pageIndex, setPageIndex] = useState(0);
  const [pageWidth, setPageWidth] = useState<'sm' | 'md' | 'lg' | 'full'>('md');
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>(() => {
    try {
      const saved = localStorage.getItem('aqua_reader_theme');
      if (saved === 'dark' || saved === 'sepia' || saved === 'light') return saved;
    } catch {
      // Ignore storage error
    }
    return 'dark';
  });
  const [autoScroll, setAutoScroll] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState<AutoScrollSpeed>('normal');
  const [scrollPercent, setScrollPercent] = useState(0);

  const [comments, setComments] = useState<MangaChapterComment[]>([]);
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [loading, setLoading] = useState(true);
  const [chapterLocked, setChapterLocked] = useState(false);
  const [unlockSelection, setUnlockSelection] = useState<CheckoutSelectionState>({
    readyToPay: false,
    label: '',
  });
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [error, setError] = useState('');

  const loadComments = useCallback(async () => {
    if (!slug || !chapterId) return;
    try {
      const res = await apiFetch<{ comments: MangaChapterComment[] }>(
        `/api/manga/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}/comments`,
      );
      setComments(res.comments || []);
    } catch {
      setComments([]);
    }
  }, [slug, chapterId]);

  const loadChapter = useCallback(async () => {
    if (!slug || !chapterId) return;
    setLoading(true);
    setError('');
    setChapterLocked(false);
    setUnlockError('');
    setAutoScroll(false);
    try {
      const [chapResult, seriesResult] = await Promise.allSettled([
        apiFetch<{
          series: MangaSeries;
          chapter: MangaChapter;
          prevChapter: ChapterSummary | null;
          nextChapter: ChapterSummary | null;
        }>(`/api/manga/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}`),
        apiFetch<{ series: MangaSeries; chapters: MangaChapter[] }>(`/api/manga/${encodeURIComponent(slug)}`),
      ]);

      if (seriesResult.status === 'fulfilled') {
        setAllChapters(
          (seriesResult.value.chapters || []).map((c) => ({
            id: c.id,
            chapterNumber: c.chapterNumber,
            title: c.title,
            isLocked: Boolean(c.isLocked),
          })),
        );
      }

      if (chapResult.status === 'rejected') {
        const reason = chapResult.reason;
        if (
          (reason instanceof ApiError && reason.status === 402) ||
          (typeof reason?.status === 'number' && reason.status === 402)
        ) {
          if (seriesResult.status === 'fulfilled') {
            setSeries(seriesResult.value.series);
          }
          setChapter(null);
          setChapterLocked(true);
          return;
        }
        throw reason;
      }

      const chapData = chapResult.value;
      setSeries(chapData.series);
      setChapter(chapData.chapter);
      setPrevChapter(chapData.prevChapter);
      setNextChapter(chapData.nextChapter);
      setReadingMode(chapData.series.readingMode || 'vertical');

      if (chapData.series.lastChapterId === chapData.chapter.id && chapData.series.lastPageIndex) {
        setPageIndex(
          Math.min(
            chapData.series.lastPageIndex,
            Math.max(0, chapData.chapter.pages.length - 1),
          ),
        );
      } else {
        setPageIndex(0);
      }
      await loadComments();
    } catch (err: any) {
      setError(err?.message || 'Unable to load chapter.');
    } finally {
      setLoading(false);
    }
  }, [slug, chapterId, loadComments]);

  const handleUnlockInReader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!series) return;
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    setUnlocking(true);
    setUnlockError('');
    try {
      await apiFetch(`/api/manga/${series.id}/unlock`, {
        method: 'POST',
        body: JSON.stringify({
          paymentMethodId: unlockSelection.paymentMethodId,
          googlePayReceipt: unlockSelection.googlePayReceipt,
        }),
      });
      await loadChapter();
    } catch (err: any) {
      setUnlockError(err?.message || 'Unable to unlock series.');
    } finally {
      setUnlocking(false);
    }
  };

  useEffect(() => {
    void loadChapter();
  }, [loadChapter]);

  useEffect(() => {
    try {
      localStorage.setItem('aqua_reader_theme', readerTheme);
    } catch {
      // Ignore
    }
  }, [readerTheme]);

  // Persist reading progress when pageIndex or chapter changes
  useEffect(() => {
    if (!profile || !series || !chapter) return;
    const timer = setTimeout(() => {
      void apiFetch(`/api/manga/${series.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({
          chapterId: chapter.id,
          pageIndex,
        }),
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [profile, series, chapter, pageIndex]);

  const totalPages = chapter?.pages.length || 0;

  // Live progress bar
  useEffect(() => {
    if (readingMode !== 'vertical') {
      setScrollPercent(totalPages > 0 ? Math.round(((pageIndex + 1) / totalPages) * 100) : 0);
      return;
    }
    const updateProgress = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollPercent(100);
        return;
      }
      const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / docHeight) * 100)));
      setScrollPercent(pct);
    };
    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    return () => window.removeEventListener('scroll', updateProgress);
  }, [readingMode, pageIndex, totalPages]);

  // Auto-scroll loop in vertical mode
  useEffect(() => {
    if (!autoScroll || readingMode !== 'vertical') return;
    const step = scrollSpeed === 'slow' ? 2 : scrollSpeed === 'fast' ? 6 : 4;
    const timer = window.setInterval(() => {
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) {
        setAutoScroll(false);
        return;
      }
      window.scrollBy(0, step);
    }, 32);
    return () => window.clearInterval(timer);
  }, [autoScroll, readingMode, scrollSpeed]);

  const goForwardPage = useCallback(() => {
    if (!chapter) return;
    if (pageIndex < chapter.pages.length - 1) {
      setPageIndex((p) => p + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (nextChapter && slug) {
      navigate(`/manga/${slug}/chapter/${nextChapter.id}`);
    }
  }, [chapter, pageIndex, nextChapter, slug, navigate]);

  const goBackwardPage = useCallback(() => {
    if (pageIndex > 0) {
      setPageIndex((p) => p - 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (prevChapter && slug) {
      navigate(`/manga/${slug}/chapter/${prevChapter.id}`);
    }
  }, [pageIndex, prevChapter, slug, navigate]);

  useEffect(() => {
    if (readingMode === 'vertical') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (readingMode === 'rtl') goBackwardPage();
        else goForwardPage();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (readingMode === 'rtl') goForwardPage();
        else goBackwardPage();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readingMode, goForwardPage, goBackwardPage]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || !chapterId || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      const res = await apiFetch<{ comment: MangaChapterComment }>(
        `/api/manga/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ body: commentBody.trim() }),
        },
      );
      setComments((prev) => [res.comment, ...prev]);
      setCommentBody('');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!slug || !chapterId) return;
    await apiFetch(
      `/api/manga/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}/comments/${commentId}`,
      { method: 'DELETE' },
    );
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  };

  const widthClass =
    pageWidth === 'sm'
      ? 'max-w-xl'
      : pageWidth === 'md'
        ? 'max-w-3xl'
        : pageWidth === 'lg'
          ? 'max-w-5xl'
          : 'max-w-full';

  const canvasBgClass =
    readerTheme === 'sepia'
      ? 'bg-[#f5ecd8] border-[#e4d5b7]'
      : readerTheme === 'light'
        ? 'bg-white border-slate-200'
        : 'bg-slate-950 border-slate-800';

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  if (chapterLocked && series) {
    const lockedMeta = allChapters.find((c) => c.id === chapterId);
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <SeoHead
          title={`Unlock ${series.title} — Paid Series`}
          description={`Unlock full access to ${series.title} on Aqua Community.`}
        />
        <Link
          to={`/manga/${series.slug}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {series.title}
        </Link>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {lockedMeta ? `Ch. ${lockedMeta.chapterNumber}: ${lockedMeta.title} is Paid` : 'Paid Chapter Locked'}
              </h1>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Unlock <strong className="font-semibold text-slate-800 dark:text-slate-200">{series.title}</strong> once for{' '}
                <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {formatCurrencyCents(series.priceCents, series.currency)}
                </span>{' '}
                to read all current and upcoming chapters.
              </p>
            </div>
          </div>

          {unlockError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {unlockError}
            </div>
          )}

          {profile ? (
            <form onSubmit={handleUnlockInReader} className="space-y-4">
              <PaymentCheckoutPanel
                amountCents={series.priceCents}
                currency={series.currency}
                purposeLabel={`One-time series unlock (${series.chaptersCount} chapters)`}
                onChange={setUnlockSelection}
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={unlocking || !unlockSelection.readyToPay}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Unlock className="h-4 w-4" />
                  {unlocking
                    ? 'Processing Payment...'
                    : `Pay ${formatCurrencyCents(series.priceCents, series.currency)} & Read Chapter`}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Sign in with your account to unlock this paid series via Card or Google Pay UPI.
              </p>
              <GoogleSignInButton onClick={loginWithGoogle} />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (error || !series || !chapter) {
    return (
      <EmptyState
        title="Chapter unavailable"
        description={error || 'This chapter could not be loaded.'}
        actionLabel="Back to Manga Library"
        actionTo="/manga"
      />
    );
  }

  return (
    <div className="space-y-4">
      <SeoHead
        title={`${series.title} — Ch. ${chapter.chapterNumber}: ${chapter.title}`}
        description={`Read ${series.title} Chapter ${chapter.chapterNumber} (${series.format}) on Aqua Community.`}
      />

      {/* Reader Control Bar */}
      <div className="sticky top-18 z-20 overflow-hidden rounded-xl border border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full bg-sky-600 transition-all duration-150 dark:bg-sky-500"
            style={{ width: `${scrollPercent}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to={`/manga/${series.slug}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Series
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                {series.title}
              </h1>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Ch. {chapter.chapterNumber}: {chapter.title} · {scrollPercent}%
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={chapter.id}
              aria-label="Select chapter"
              onChange={(e) => navigate(`/manga/${series.slug}/chapter/${e.target.value}`)}
              className="max-w-44 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {allChapters.map((c) => (
                <option key={c.id} value={c.id}>
                  Ch. {c.chapterNumber} — {c.title}{c.isLocked ? ' (Locked)' : ''}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setReadingMode('vertical')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                  readingMode === 'vertical'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <ScrollText className="h-3 w-3" />
                Scroll
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoScroll(false);
                  setReadingMode('rtl');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                  readingMode === 'rtl'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Columns2 className="h-3 w-3" />
                RTL
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoScroll(false);
                  setReadingMode('ltr');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                  readingMode === 'ltr'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                LTR
              </button>
            </div>

            {readingMode === 'vertical' && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setAutoScroll((v) => !v)}
                  className={`inline-flex items-center gap-1 font-medium ${
                    autoScroll ? 'text-sky-600 dark:text-sky-400' : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {autoScroll ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  Auto
                </button>
                <select
                  value={scrollSpeed}
                  onChange={(e) => setScrollSpeed(e.target.value as AutoScrollSpeed)}
                  aria-label="Auto-scroll speed"
                  className="bg-transparent text-slate-600 focus:outline-none dark:text-slate-300"
                >
                  <option value="slow">Slow</option>
                  <option value="normal">Normal</option>
                  <option value="fast">Fast</option>
                </select>
              </div>
            )}

            <select
              value={readerTheme}
              onChange={(e) => setReaderTheme(e.target.value as ReaderTheme)}
              aria-label="Reader theme"
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="dark">Dark Ink</option>
              <option value="sepia">Sepia Paper</option>
              <option value="light">Bright White</option>
            </select>

            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800">
              <Maximize2 className="h-3 w-3 text-slate-400" />
              <select
                value={pageWidth}
                onChange={(e) => setPageWidth(e.target.value as any)}
                aria-label="Reader width"
                className="bg-transparent text-slate-700 focus:outline-none dark:text-slate-200"
              >
                <option value="sm">Compact</option>
                <option value="md">Standard</option>
                <option value="lg">Wide</option>
                <option value="full">Full Width</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Pages Canvas */}
      <div className={`mx-auto ${widthClass} space-y-3`}>
        {readingMode === 'vertical' ? (
          <div className={`overflow-hidden rounded-xl border ${canvasBgClass}`}>
            {chapter.pages.map((url, idx) => (
              <img
                key={`${url}-${idx}`}
                src={url}
                alt={`${series.title} Ch.${chapter.chapterNumber} Page ${idx + 1}`}
                referrerPolicy="no-referrer"
                loading={idx < 3 ? 'eager' : 'lazy'}
                className="mx-auto block w-full object-contain"
              />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={readingMode === 'rtl' ? goForwardPage : goBackwardPage}
                disabled={readingMode === 'rtl' ? pageIndex >= totalPages - 1 && !nextChapter : pageIndex === 0 && !prevChapter}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
                {readingMode === 'rtl' ? 'Next' : 'Prev'}
              </button>

              <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                Page {pageIndex + 1} / {totalPages} · {readingMode.toUpperCase()}
              </span>

              <button
                type="button"
                onClick={readingMode === 'rtl' ? goBackwardPage : goForwardPage}
                disabled={readingMode === 'rtl' ? pageIndex === 0 && !prevChapter : pageIndex >= totalPages - 1 && !nextChapter}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {readingMode === 'rtl' ? 'Prev' : 'Next'}
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div
              onClick={goForwardPage}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') goForwardPage();
              }}
              title="Click image for next page"
              className={`cursor-pointer overflow-hidden rounded-xl border ${canvasBgClass}`}
            >
              {chapter.pages[pageIndex] && (
                <img
                  src={chapter.pages[pageIndex]}
                  alt={`${series.title} Ch.${chapter.chapterNumber} Page ${pageIndex + 1}`}
                  referrerPolicy="no-referrer"
                  className="mx-auto max-h-[85vh] w-auto object-contain"
                />
              )}
            </div>
          </div>
        )}

        {/* Author Note & Chapter Navigation Footer */}
        {chapter.authorNote && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Creator&apos;s Note from @{series.authorUsername}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
              {chapter.authorNote}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          {prevChapter ? (
            <Link
              to={`/manga/${series.slug}/chapter/${prevChapter.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
              Ch. {prevChapter.chapterNumber}: {prevChapter.title}
            </Link>
          ) : (
            <Link
              to={`/manga/${series.slug}`}
              className="text-xs font-medium text-slate-500 hover:underline dark:text-slate-400"
            >
              Back to Series Overview
            </Link>
          )}

          {nextChapter ? (
            <Link
              to={`/manga/${series.slug}/chapter/${nextChapter.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
            >
              Next: Ch. {nextChapter.chapterNumber}
              <ChevronRight className="h-4 w-4" />
            </Link>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Latest published chapter reached
            </span>
          )}
        </div>

        {/* Chapter Discussion & Reader Comments */}
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <MessageSquare className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <span>Chapter Discussion ({comments.length})</span>
          </div>

          {profile ? (
            <form onSubmit={handlePostComment} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                maxLength={1500}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Share your thoughts on this chapter..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={postingComment || !commentBody.trim()}
                className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {postingComment ? 'Posting...' : 'Comment'}
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <Link to="/login" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
                Sign in
              </Link>{' '}
              to join the chapter discussion.
            </p>
          )}

          {comments.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {comments.map((cm) => {
                const canDelete =
                  profile &&
                  (profile.uid === cm.userUid ||
                    profile.uid === series.authorUid ||
                    profile.role === 'admin');
                return (
                  <div key={cm.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <Link
                          to={`/u/${cm.username}`}
                          className="font-semibold text-slate-900 hover:underline dark:text-slate-100"
                        >
                          @{cm.username}
                        </Link>
                        <span className="text-slate-400">{timeAgo(cm.createdAt)}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">{cm.body}</p>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(cm.id)}
                        aria-label="Delete comment"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
