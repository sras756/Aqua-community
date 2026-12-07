import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Maximize2,
  ScrollText,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type { MangaChapter, MangaReadingMode, MangaSeries } from '../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { SeoHead } from '../components/seo/SeoHead';

interface ChapterSummary {
  id: string;
  chapterNumber: number;
  title: string;
}

export function MangaReaderPage() {
  const { slug, chapterId } = useParams<{ slug: string; chapterId: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [series, setSeries] = useState<MangaSeries | null>(null);
  const [chapter, setChapter] = useState<MangaChapter | null>(null);
  const [allChapters, setAllChapters] = useState<ChapterSummary[]>([]);
  const [prevChapter, setPrevChapter] = useState<ChapterSummary | null>(null);
  const [nextChapter, setNextChapter] = useState<ChapterSummary | null>(null);
  const [readingMode, setReadingMode] = useState<MangaReadingMode>('vertical');
  const [pageIndex, setPageIndex] = useState(0);
  const [pageWidth, setPageWidth] = useState<'sm' | 'md' | 'lg' | 'full'>('md');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadChapter = useCallback(async () => {
    if (!slug || !chapterId) return;
    setLoading(true);
    setError('');
    try {
      const [chapData, seriesData] = await Promise.all([
        apiFetch<{
          series: MangaSeries;
          chapter: MangaChapter;
          prevChapter: ChapterSummary | null;
          nextChapter: ChapterSummary | null;
        }>(`/api/manga/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(chapterId)}`),
        apiFetch<{ chapters: MangaChapter[] }>(`/api/manga/${encodeURIComponent(slug)}`),
      ]);
      setSeries(chapData.series);
      setChapter(chapData.chapter);
      setPrevChapter(chapData.prevChapter);
      setNextChapter(chapData.nextChapter);
      setReadingMode(chapData.series.readingMode || 'vertical');
      setAllChapters(
        (seriesData.chapters || []).map((c) => ({
          id: c.id,
          chapterNumber: c.chapterNumber,
          title: c.title,
        })),
      );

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
    } catch (err: any) {
      setError(err?.message || 'Unable to load chapter.');
    } finally {
      setLoading(false);
    }
  }, [slug, chapterId]);

  useEffect(() => {
    void loadChapter();
  }, [loadChapter]);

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

  const widthClass =
    pageWidth === 'sm'
      ? 'max-w-xl'
      : pageWidth === 'md'
        ? 'max-w-3xl'
        : pageWidth === 'lg'
          ? 'max-w-5xl'
          : 'max-w-full';

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-14 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="h-96 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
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
      <div className="sticky top-18 z-20 rounded-xl border border-slate-200 bg-white/95 p-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
                Ch. {chapter.chapterNumber}: {chapter.title}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Chapter switcher */}
            <select
              value={chapter.id}
              aria-label="Select chapter"
              onChange={(e) => navigate(`/manga/${series.slug}/chapter/${e.target.value}`)}
              className="max-w-44 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {allChapters.map((c) => (
                <option key={c.id} value={c.id}>
                  Ch. {c.chapterNumber} — {c.title}
                </option>
              ))}
            </select>

            {/* Reading mode switcher */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setReadingMode('vertical')}
                title="Vertical Scroll (Webtoon / Manhwa)"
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
                onClick={() => setReadingMode('rtl')}
                title="Right-to-Left (Manga)"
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
                onClick={() => setReadingMode('ltr')}
                title="Left-to-Right"
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                  readingMode === 'ltr'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                LTR
              </button>
            </div>

            {/* Page width */}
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
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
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
              className="cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800"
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
      </div>
    </div>
  );
}
