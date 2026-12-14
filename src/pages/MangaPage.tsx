import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Bookmark,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FolderPlus,
  Globe,
  Heart,
  Layers,
  Link2,
  Lock,
  MessageSquarePlus,
  Palette,
  Pencil,
  Plus,
  Search,
  Send,
  Star,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { formatCount, getInitials, timeAgo } from '../lib/format';
import { formatCurrencyCents } from '../shared/pricing';
import { isSafeAssetOrHttpUrl } from '../shared/validators';
import type {
  MangaChapter,
  MangaChapterPublishStatus,
  MangaCurrency,
  MangaDemographic,
  MangaFormat,
  MangaLicenseType,
  MangaPricingType,
  MangaPublisherAnalytics,
  MangaReadingMode,
  MangaReleaseSchedule,
  MangaScheduleResponse,
  MangaSeries,
  MangaSeriesReview,
  MangaSeriesStatus,
} from '../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { PaymentCheckoutPanel, type CheckoutSelectionState } from '../components/payments/PaymentCheckoutPanel';
import { ImportReadingLibraryModal } from '../components/library/ImportReadingLibraryModal';
import { MangaConnectorsPanel } from '../components/manga/MangaConnectorsPanel';
import { SaveToCollectionModal } from '../components/collections/SaveToCollectionModal';
import { SeoHead } from '../components/seo/SeoHead';

const CURRENCY_OPTIONS: MangaCurrency[] = ['USD', 'INR', 'EUR', 'GBP', 'JPY'];

const FORMAT_TABS: Array<'All' | MangaFormat> = ['All', 'Manga', 'Manhwa', 'Manhua', 'Webtoon', 'One-Shot'];
const FORMAT_OPTIONS: MangaFormat[] = ['Manga', 'Manhwa', 'Manhua', 'Webtoon', 'One-Shot'];
const STATUS_OPTIONS: MangaSeriesStatus[] = ['Ongoing', 'Completed', 'Hiatus'];
const DEMOGRAPHIC_OPTIONS: MangaDemographic[] = ['None', 'Shounen', 'Seinen', 'Shoujo', 'Josei', 'Kodomo'];
const SCHEDULE_OPTIONS: MangaReleaseSchedule[] = ['Weekly', 'Biweekly', 'Monthly', 'Irregular', 'Completed'];
const LICENSE_OPTIONS: MangaLicenseType[] = ['All Rights Reserved', 'Aqua Exclusive', 'CC-BY', 'Open Indie'];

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
  const [demographicFilter, setDemographicFilter] = useState<'All' | MangaDemographic>('All');
  const [pricingFilter, setPricingFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [sort, setSort] = useState<'recent' | 'views' | 'bookmarks'>('recent');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'library' | 'schedule' | 'connectors' | 'studio' | 'bookmarks'>('library');
  const [scheduleData, setScheduleData] = useState<MangaScheduleResponse | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [collectSeriesTarget, setCollectSeriesTarget] = useState<MangaSeries | null>(null);
  const [importLibraryOpen, setImportLibraryOpen] = useState(false);

  // Detail view state (when :slug is present)
  const [detailSeries, setDetailSeries] = useState<MangaSeries | null>(null);
  const [chapters, setChapters] = useState<MangaChapter[]>([]);
  const [volumeFilter, setVolumeFilter] = useState<string>('all');
  const [reviews, setReviews] = useState<MangaSeriesReview[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Artist Studio: Analytics
  const [publisherAnalytics, setPublisherAnalytics] = useState<MangaPublisherAnalytics | null>(null);

  // Artist Studio: Create / Edit Series modal
  const [seriesModalOpen, setSeriesModalOpen] = useState(false);
  const [editingSeries, setEditingSeries] = useState<MangaSeries | null>(null);
  const [sTitle, setSTitle] = useState('');
  const [sAlternativeTitles, setSAlternativeTitles] = useState('');
  const [sFormat, setSFormat] = useState<MangaFormat>('Manga');
  const [sReadingMode, setSReadingMode] = useState<MangaReadingMode>('rtl');
  const [sStatus, setSStatus] = useState<MangaSeriesStatus>('Ongoing');
  const [sDemographic, setSDemographic] = useState<MangaDemographic>('None');
  const [sAuthorCredit, setSAuthorCredit] = useState('');
  const [sArtistCredit, setSArtistCredit] = useState('');
  const [sReleaseSchedule, setSReleaseSchedule] = useState<MangaReleaseSchedule>('Weekly');
  const [sImprint, setSImprint] = useState('');
  const [sLanguage, setSLanguage] = useState('English');
  const [sLicenseType, setSLicenseType] = useState<MangaLicenseType>('All Rights Reserved');
  const [sGenres, setSGenres] = useState('');
  const [sSynopsis, setSSynopsis] = useState('');
  const [sCoverUrl, setSCoverUrl] = useState('');
  const [sMature, setSMature] = useState(false);
  const [sPricingType, setSPricingType] = useState<MangaPricingType>('free');
  const [sPriceMajor, setSPriceMajor] = useState('4.99');
  const [sCurrency, setSCurrency] = useState<MangaCurrency>('USD');
  const [sFreePreviewChapters, setSFreePreviewChapters] = useState('1');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingSeries, setSavingSeries] = useState(false);
  const [seriesFormError, setSeriesFormError] = useState('');

  // Paid series unlock modal state
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockSelection, setUnlockSelection] = useState<CheckoutSelectionState>({
    readyToPay: false,
    label: '',
  });
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  // Artist Studio: Publish / Edit Chapter modal
  const [chapterModalOpen, setChapterModalOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<MangaChapter | null>(null);
  const [cVolumeNumber, setCVolumeNumber] = useState('');
  const [cNumber, setCNumber] = useState('1');
  const [cTitle, setCTitle] = useState('');
  const [cNote, setCNote] = useState('');
  const [cPublishStatus, setCPublishStatus] = useState<MangaChapterPublishStatus>('published');
  const [cScheduledFor, setCScheduledFor] = useState('');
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
      if (demographicFilter !== 'All') qs.set('demographic', demographicFilter);
      if (pricingFilter !== 'all') qs.set('pricing', pricingFilter);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      if (viewMode === 'studio' && profile?.uid) qs.set('authorUid', profile.uid);
      if (viewMode === 'bookmarks' && profile?.uid) qs.set('bookmarked', '1');
      const res = await apiFetch<{ series: MangaSeries[] }>(`/api/manga?${qs.toString()}`);
      setSeriesList(res.series || []);
      if (viewMode === 'studio' && profile?.uid) {
        const analyticsRes = await apiFetch<{ analytics: MangaPublisherAnalytics }>(
          '/api/manga/publisher/analytics',
        ).catch(() => null);
        setPublisherAnalytics(analyticsRes?.analytics || null);
      } else {
        setPublisherAnalytics(null);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load manga & manhwa library.');
    } finally {
      setLoading(false);
    }
  }, [slug, sort, formatFilter, statusFilter, demographicFilter, pricingFilter, searchQuery, viewMode, profile?.uid]);

  const loadDetail = useCallback(async () => {
    if (!slug) return;
    setDetailLoading(true);
    setDetailError('');
    try {
      const qs = profile?.uid ? '?includeDrafts=1' : '';
      const res = await apiFetch<{
        series: MangaSeries;
        chapters: MangaChapter[];
        reviews?: MangaSeriesReview[];
      }>(`/api/manga/${encodeURIComponent(slug)}${qs}`);
      setDetailSeries(res.series);
      setChapters(res.chapters || []);
      setReviews(res.reviews || []);
    } catch (err: any) {
      setDetailError(err?.message || 'Series not found.');
    } finally {
      setDetailLoading(false);
    }
  }, [slug, profile?.uid]);

  useEffect(() => {
    if (slug) {
      void loadDetail();
    } else if (viewMode === 'schedule') {
      setScheduleLoading(true);
      apiFetch<MangaScheduleResponse>('/api/manga/schedule')
        .then((res) => setScheduleData(res))
        .catch(() => setScheduleData(null))
        .finally(() => setScheduleLoading(false));
    } else {
      void loadLibrary();
    }
  }, [slug, viewMode, loadDetail, loadLibrary]);

  const studioStats = useMemo(() => {
    if (publisherAnalytics) {
      return publisherAnalytics;
    }
    const owned = viewMode === 'studio' ? seriesList : [];
    return {
      totalSeries: owned.length,
      totalChapters: owned.reduce((acc, s) => acc + s.chaptersCount, 0),
      publishedChapters: owned.reduce((acc, s) => acc + s.chaptersCount, 0),
      draftChapters: 0,
      scheduledChapters: 0,
      totalViews: owned.reduce((acc, s) => acc + s.viewsCount, 0),
      totalBookmarks: owned.reduce((acc, s) => acc + s.likesCount, 0),
      avgRating: 0,
      totalReviews: 0,
      totalUnlocks: 0,
      totalRevenueCents: 0,
      seriesBreakdown: [],
    };
  }, [seriesList, viewMode, publisherAnalytics]);

  const openSeriesModal = (existing?: MangaSeries) => {
    setSeriesFormError('');
    if (existing) {
      setEditingSeries(existing);
      setSTitle(existing.title);
      setSAlternativeTitles((existing.alternativeTitles || []).join(', '));
      setSFormat(existing.format);
      setSReadingMode(existing.readingMode);
      setSStatus(existing.status);
      setSDemographic(existing.demographic || 'None');
      setSAuthorCredit(existing.authorCredit || '');
      setSArtistCredit(existing.artistCredit || '');
      setSReleaseSchedule(existing.releaseSchedule || 'Weekly');
      setSImprint(existing.publicationImprint || '');
      setSLanguage(existing.language || 'English');
      setSLicenseType(existing.licenseType || 'All Rights Reserved');
      setSGenres(existing.genres.join(', '));
      setSSynopsis(existing.synopsis);
      setSCoverUrl(existing.coverUrl);
      setSMature(existing.isMature);
      setSPricingType(existing.pricingType || 'free');
      setSPriceMajor(
        existing.pricingType === 'paid' && existing.priceCents > 0
          ? (existing.priceCents / 100).toFixed(2)
          : '4.99',
      );
      setSCurrency(existing.currency || 'USD');
      setSFreePreviewChapters(String(existing.freePreviewChapters ?? 1));
    } else {
      setEditingSeries(null);
      setSTitle('');
      setSAlternativeTitles('');
      setSFormat('Manga');
      setSReadingMode('rtl');
      setSStatus('Ongoing');
      setSDemographic('None');
      setSAuthorCredit('');
      setSArtistCredit('');
      setSReleaseSchedule('Weekly');
      setSImprint('');
      setSLanguage('English');
      setSLicenseType('All Rights Reserved');
      setSGenres('');
      setSSynopsis('');
      setSCoverUrl('');
      setSMature(false);
      setSPricingType('free');
      setSPriceMajor('4.99');
      setSCurrency('USD');
      setSFreePreviewChapters('1');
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
      const alternativeTitles = sAlternativeTitles
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);
      const computedPriceCents =
        sPricingType === 'paid' ? Math.round(Number(sPriceMajor || 0) * 100) : 0;
      if (sPricingType === 'paid' && (!Number.isFinite(computedPriceCents) || computedPriceCents < 100)) {
        throw new Error('Paid series price must be at least 1.00 in the selected currency.');
      }
      const computedPreviewChapters =
        sPricingType === 'paid'
          ? Math.max(0, Math.min(50, Math.floor(Number(sFreePreviewChapters || 0))))
          : 1;

      const payload = {
        title: sTitle.trim(),
        alternativeTitles,
        format: sFormat,
        readingMode: sReadingMode,
        status: sStatus,
        demographic: sDemographic,
        authorCredit: sAuthorCredit.trim(),
        artistCredit: sArtistCredit.trim(),
        releaseSchedule: sReleaseSchedule,
        publicationImprint: sImprint.trim(),
        language: sLanguage.trim() || 'English',
        licenseType: sLicenseType,
        pricingType: sPricingType,
        priceCents: computedPriceCents,
        currency: sCurrency,
        freePreviewChapters: computedPreviewChapters,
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

  const handleUnlockSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailSeries) return;
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    setUnlocking(true);
    setUnlockError('');
    try {
      await apiFetch(`/api/manga/${detailSeries.id}/unlock`, {
        method: 'POST',
        body: JSON.stringify({
          paymentMethodId: unlockSelection.paymentMethodId,
          googlePayReceipt: unlockSelection.googlePayReceipt,
        }),
      });
      setUnlockModalOpen(false);
      await loadDetail();
    } catch (err: any) {
      setUnlockError(err?.message || 'Unable to complete series unlock.');
    } finally {
      setUnlocking(false);
    }
  };

  const openChapterModal = (existing?: MangaChapter) => {
    setChapterFormError('');
    if (existing) {
      setEditingChapter(existing);
      setCVolumeNumber(existing.volumeNumber ? String(existing.volumeNumber) : '');
      setCNumber(String(existing.chapterNumber));
      setCTitle(existing.title);
      setCNote(existing.authorNote);
      setCPublishStatus(existing.publishStatus || 'published');
      setCScheduledFor(existing.scheduledFor ? existing.scheduledFor.slice(0, 16) : '');
      setCPages(existing.pages);
    } else {
      const maxNum = chapters.reduce((m, ch) => Math.max(m, ch.chapterNumber), 0);
      const lastVol = chapters.length > 0 ? chapters[chapters.length - 1].volumeNumber : null;
      setEditingChapter(null);
      setCVolumeNumber(lastVol ? String(lastVol) : '');
      setCNumber(String(Math.floor(maxNum) + 1));
      setCTitle('');
      setCNote('');
      setCPublishStatus('published');
      setCScheduledFor('');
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
      const trimmedVol = cVolumeNumber.trim();
      let parsedVolume: number | null = null;
      if (trimmedVol) {
        const vNum = Math.floor(Number(trimmedVol));
        if (!Number.isFinite(vNum) || vNum < 1 || vNum > 500) {
          throw new Error('Volume number must be between 1 and 500.');
        }
        parsedVolume = vNum;
      }
      if (cPages.length === 0) {
        throw new Error('Add at least 1 uploaded page image or image URL.');
      }
      const payload = {
        volumeNumber: parsedVolume,
        chapterNumber: num,
        title: cTitle.trim(),
        authorNote: cNote.trim(),
        publishStatus: cPublishStatus,
        scheduledFor:
          cPublishStatus === 'scheduled' && cScheduledFor
            ? new Date(cScheduledFor).toISOString()
            : null,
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

  const handleQuickPublishChapter = async (ch: MangaChapter) => {
    if (!detailSeries) return;
    await apiFetch(`/api/manga/${detailSeries.id}/chapters/${ch.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ publishStatus: 'published', scheduledFor: null }),
    });
    await loadDetail();
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailSeries || !profile) return;
    setSubmittingReview(true);
    try {
      await apiFetch(`/api/manga/${detailSeries.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, body: reviewBody.trim() }),
      });
      setReviewBody('');
      await loadDetail();
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!detailSeries) return;
    await apiFetch(`/api/manga/${detailSeries.id}/reviews/${reviewId}`, { method: 'DELETE' });
    await loadDetail();
  };

  const handleExportTelemetry = () => {
    const rows = studioStats.seriesBreakdown.map((s) => [
      `"${s.title.replace(/"/g, '""')}"`,
      s.format,
      s.status,
      s.releaseSchedule,
      s.pricingType,
      s.pricingType === 'paid' ? (s.priceCents / 100).toFixed(2) : '0.00',
      s.currency,
      s.publishedChapters,
      s.draftChapters,
      s.scheduledChapters,
      s.viewsCount,
      s.likesCount,
      s.unlocksCount,
      (s.revenueCents / 100).toFixed(2),
      s.avgRating,
      s.reviewsCount,
    ]);
    const header =
      'Title,Format,Status,Schedule,Pricing,Price,Currency,Published Chapters,Drafts,Scheduled,Views,Bookmarks,Unlocks,Revenue,Avg Rating,Reviews';
    const csv = [header, ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aqua-publisher-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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

  const seriesModalJsx = (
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
        <input
          type="text"
          maxLength={320}
          placeholder="Alternative Titles / Romaji / Native (comma-separated, optional)"
          value={sAlternativeTitles}
          onChange={(e) => setSAlternativeTitles(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
            value={sDemographic}
            onChange={(e) => setSDemographic(e.target.value as MangaDemographic)}
            aria-label="Target demographic"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {DEMOGRAPHIC_OPTIONS.map((dem) => (
              <option key={dem} value={dem}>
                {dem === 'None' ? 'Demographic: Any' : dem}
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
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            maxLength={80}
            placeholder="Story Author Credit (optional)"
            value={sAuthorCredit}
            onChange={(e) => setSAuthorCredit(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="text"
            maxLength={80}
            placeholder="Illustrator / Artist Credit (optional)"
            value={sArtistCredit}
            onChange={(e) => setSArtistCredit(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <select
            value={sReleaseSchedule}
            onChange={(e) => setSReleaseSchedule(e.target.value as MangaReleaseSchedule)}
            aria-label="Release schedule"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {SCHEDULE_OPTIONS.map((sch) => (
              <option key={sch} value={sch}>
                Schedule: {sch}
              </option>
            ))}
          </select>
          <input
            type="text"
            maxLength={80}
            placeholder="Publisher / Imprint (optional)"
            value={sImprint}
            onChange={(e) => setSImprint(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <select
            value={sLicenseType}
            onChange={(e) => setSLicenseType(e.target.value as MangaLicenseType)}
            aria-label="License type"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {LICENSE_OPTIONS.map((lic) => (
              <option key={lic} value={lic}>
                {lic}
              </option>
            ))}
          </select>
        </div>

        {/* Artist Pricing Choice: Free or Paid */}
        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Series Access &amp; Pricing
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setSPricingType('free')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  sPricingType === 'free'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Free Series
              </button>
              <button
                type="button"
                onClick={() => setSPricingType('paid')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  sPricingType === 'paid'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Paid Series
              </button>
            </div>
          </div>

          {sPricingType === 'paid' ? (
            <div className="space-y-2">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Currency
                  </label>
                  <select
                    value={sCurrency}
                    onChange={(e) => setSCurrency(e.target.value as MangaCurrency)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {CURRENCY_OPTIONS.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Unlock Price
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1.00"
                    max="5000.00"
                    required
                    value={sPriceMajor}
                    onChange={(e) => setSPriceMajor(e.target.value)}
                    placeholder="4.99"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Free Preview Chapters
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    value={sFreePreviewChapters}
                    onChange={(e) => setSFreePreviewChapters(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Readers can preview the first {Math.max(0, Math.floor(Number(sFreePreviewChapters) || 0))} chapter(s) free and pay once via Card or Google Pay UPI to unlock all chapters.
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Free series chapters are open to all readers without payment.
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            type="text"
            placeholder="Genres (comma-separated: Action, Fantasy)"
            value={sGenres}
            onChange={(e) => setSGenres(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="text"
            placeholder="Language (e.g. English, Japanese)"
            value={sLanguage}
            onChange={(e) => setSLanguage(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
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
  );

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
                      {detailSeries.demographic && detailSeries.demographic !== 'None' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {detailSeries.demographic}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{detailSeries.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>{detailSeries.releaseSchedule || 'Weekly'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{readingModeLabel(detailSeries.readingMode)}</span>
                      {detailSeries.language && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{detailSeries.language}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      {detailSeries.pricingType === 'paid' ? (
                        <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                          Paid · {formatCurrencyCents(detailSeries.priceCents, detailSeries.currency)}
                          {detailSeries.hasUnlocked ? ' · Unlocked' : ''}
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-700 dark:text-slate-200">Free</span>
                      )}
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
                    {detailSeries.alternativeTitles && detailSeries.alternativeTitles.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Also known as: {detailSeries.alternativeTitles.join(' · ')}
                      </p>
                    )}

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
                      {detailSeries.authorCredit && (
                        <span>
                          Story: <strong className="font-medium text-slate-700 dark:text-slate-200">{detailSeries.authorCredit}</strong>
                        </span>
                      )}
                      {detailSeries.artistCredit && (
                        <span>
                          Art: <strong className="font-medium text-slate-700 dark:text-slate-200">{detailSeries.artistCredit}</strong>
                        </span>
                      )}
                      {detailSeries.publicationImprint && (
                        <span className="text-slate-500 dark:text-slate-400">
                          Imprint: <strong className="font-medium text-slate-700 dark:text-slate-200">{detailSeries.publicationImprint}</strong>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Layers className="h-3.5 w-3.5" /> {detailSeries.chaptersCount} chapters
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Eye className="h-3.5 w-3.5" /> {formatCount(detailSeries.viewsCount)} reads
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Heart className="h-3.5 w-3.5" /> {formatCount(detailSeries.likesCount)} bookmarks
                      </span>
                      {detailSeries.reviewsCount ? (
                        <span className="inline-flex items-center gap-1 font-medium text-amber-600 tabular-nums dark:text-amber-400">
                          <Star className="h-3.5 w-3.5 fill-current" /> {detailSeries.avgRating} ({detailSeries.reviewsCount})
                        </span>
                      ) : null}
                    </div>

                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {detailSeries.synopsis}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {detailSeries.genres.length > 0 && (
                        <span>Genres: {detailSeries.genres.join(' · ')}</span>
                      )}
                      {detailSeries.licenseType && (
                        <span>License: {detailSeries.licenseType}</span>
                      )}
                    </div>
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
                    ) : firstChapter && !firstChapter.isLocked ? (
                      <Link
                        to={`/manga/${detailSeries.slug}/chapter/${firstChapter.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                      >
                        <BookOpen className="h-4 w-4" />
                        Start Reading Ch. {firstChapter.chapterNumber}
                      </Link>
                    ) : null}

                    {detailSeries.pricingType === 'paid' && !detailSeries.hasUnlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!profile) {
                            void loginWithGoogle();
                            return;
                          }
                          setUnlockError('');
                          setUnlockModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                      >
                        <Unlock className="h-4 w-4" />
                        Unlock Series ({formatCurrencyCents(detailSeries.priceCents, detailSeries.currency)})
                      </button>
                    )}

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

                    <button
                      type="button"
                      onClick={() => setCollectSeriesTarget(detailSeries)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <FolderPlus className="h-4 w-4" />
                      Collect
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
            {(() => {
              const availableVolumes = Array.from(
                new Set(
                  chapters
                    .map((c) => c.volumeNumber)
                    .filter((v): v is number => typeof v === 'number' && v > 0),
                ),
              ).sort((a, b) => a - b);
              const filteredChapters =
                volumeFilter === 'all'
                  ? chapters
                  : volumeFilter === 'unassigned'
                    ? chapters.filter((c) => !c.volumeNumber)
                    : chapters.filter((c) => String(c.volumeNumber || '') === volumeFilter);

              return (
                <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Chapters ({filteredChapters.length}
                        {volumeFilter !== 'all' ? ` / ${chapters.length}` : ''})
                      </h2>
                      {availableVolumes.length > 0 && (
                        <select
                          value={volumeFilter}
                          onChange={(e) => setVolumeFilter(e.target.value)}
                          aria-label="Filter by volume"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        >
                          <option value="all">All Volumes ({availableVolumes.length})</option>
                          {availableVolumes.map((vol) => (
                            <option key={vol} value={String(vol)}>
                              Volume {vol}
                            </option>
                          ))}
                          {chapters.some((c) => !c.volumeNumber) && (
                            <option value="unassigned">Single / Uncollected</option>
                          )}
                        </select>
                      )}
                    </div>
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
                      {filteredChapters.map((ch) => (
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
                                {ch.volumeNumber ? `Vol. ${ch.volumeNumber} · ` : ''}Ch. {ch.chapterNumber}
                              </span>
                              <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                                {ch.title}
                              </span>
                          {ch.isLocked && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                              <Lock className="h-3 w-3" /> Paid
                            </span>
                          )}
                          {!ch.isLocked && detailSeries.pricingType === 'paid' && !detailSeries.hasUnlocked && (
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              · Free Preview
                            </span>
                          )}
                          {ch.publishStatus === 'draft' && (
                            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                              · Draft
                            </span>
                          )}
                          {ch.publishStatus === 'scheduled' && ch.scheduledFor && (
                            <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                              · Scheduled ({new Date(ch.scheduledFor).toLocaleDateString()})
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {ch.pageCount} {ch.pageCount === 1 ? 'page' : 'pages'} · {formatCount(ch.viewsCount)} reads · {timeAgo(ch.createdAt)}
                        </p>
                      </Link>

                      <div className="flex items-center gap-2">
                        {canManage && ch.publishStatus !== 'published' && (
                          <button
                            type="button"
                            onClick={() => handleQuickPublishChapter(ch)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            <Send className="h-3 w-3" /> Publish Now
                          </button>
                        )}
                        {ch.isLocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (!profile) {
                                void loginWithGoogle();
                                return;
                              }
                              setUnlockError('');
                              setUnlockModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            <Lock className="h-3 w-3" />
                            Unlock
                          </button>
                        ) : (
                          <Link
                            to={`/manga/${detailSeries.slug}/chapter/${ch.id}`}
                            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                          >
                            Read
                          </Link>
                        )}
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
              );
            })()}

            {/* Reader Ratings & Reviews */}
            <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Reader Reviews &amp; Ratings ({detailSeries.reviewsCount || 0})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {detailSeries.reviewsCount
                      ? `Average rating ${detailSeries.avgRating} / 5.0`
                      : 'No ratings yet — share your review of this series.'}
                  </p>
                </div>
              </div>

              {profile && (
                <form
                  onSubmit={handleSubmitReview}
                  className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Your Rating
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className={`p-0.5 transition-colors ${
                            star <= reviewRating
                              ? 'text-amber-500'
                              : 'text-slate-300 dark:text-slate-600'
                          }`}
                        >
                          <Star className="h-4 w-4 fill-current" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="Write a review for readers and the publisher (optional)..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      {submittingReview ? 'Posting...' : 'Post Review'}
                    </button>
                  </div>
                </form>
              )}

              {reviews.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reviews.map((rev) => (
                    <div key={rev.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Link
                            to={`/u/${rev.username}`}
                            className="font-semibold text-slate-900 hover:underline dark:text-slate-100"
                          >
                            @{rev.username}
                          </Link>
                          <span className="inline-flex items-center gap-0.5 text-amber-500">
                            {Array.from({ length: rev.rating }).map((_, i) => (
                              <Star key={i} className="h-3 w-3 fill-current" />
                            ))}
                          </span>
                          <span className="text-slate-400">{timeAgo(rev.updatedAt)}</span>
                        </div>
                        {rev.body && (
                          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                            {rev.body}
                          </p>
                        )}
                      </div>
                      {profile && (profile.uid === rev.userUid || profile.role === 'admin') && (
                        <button
                          type="button"
                          onClick={() => handleDeleteReview(rev.id)}
                          aria-label="Delete review"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* Series Modal */}
        {seriesModalJsx}

        {/* Paid Series Unlock Modal */}
        {detailSeries && (
          <Modal
            open={unlockModalOpen}
            onClose={() => setUnlockModalOpen(false)}
            title={`Unlock "${detailSeries.title}"`}
            maxWidth="max-w-lg"
          >
            <form onSubmit={handleUnlockSeries} className="space-y-4">
              {unlockError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                  {unlockError}
                </div>
              )}

              <PaymentCheckoutPanel
                amountCents={detailSeries.priceCents}
                currency={detailSeries.currency}
                purposeLabel={`One-time series unlock (${detailSeries.chaptersCount} chapters)`}
                onChange={setUnlockSelection}
              />

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={unlocking || !unlockSelection.readyToPay}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  {unlocking
                    ? 'Processing Payment...'
                    : `Pay ${formatCurrencyCents(detailSeries.priceCents, detailSeries.currency)} & Unlock`}
                </button>
              </div>
            </form>
          </Modal>
        )}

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

            <div className="grid gap-3 sm:grid-cols-[110px_110px_1fr]">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Volume # (opt.)
                </label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  max="500"
                  placeholder="—"
                  value={cVolumeNumber}
                  onChange={(e) => setCVolumeNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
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

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Release Workflow
                </label>
                <select
                  value={cPublishStatus}
                  onChange={(e) => setCPublishStatus(e.target.value as MangaChapterPublishStatus)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="published">Publish Immediately</option>
                  <option value="draft">Save as Draft (Publisher only)</option>
                  <option value="scheduled">Schedule Release Date &amp; Time</option>
                </select>
              </div>
              {cPublishStatus === 'scheduled' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Scheduled Release Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={cScheduledFor}
                    onChange={(e) => setCScheduledFor(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              )}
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

      {/* Editorial Hero Header */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="relative overflow-hidden bg-slate-900 p-5 sm:p-7">
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-sky-950 to-slate-950" />
          <img
            src={`${import.meta.env.BASE_URL}src/assets/images/manga_studio_banner_1797266523416.jpg`}
            alt="Aqua Reading and Manga Artist Studio"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 h-full w-full object-cover opacity-50"
          />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                <BookOpen className="h-4 w-4" />
                <span>Aqua Reading &amp; Manga Artist Studio</span>
              </div>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Manga, Manhwa &amp; Webtoon Reader
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">
                Read creator-published Manga (RTL), Manhwa, Manhua, and vertical Webtoons, track release schedules, or publish series from the Artist Studio.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile ? (
                <>
                  <button
                    type="button"
                    onClick={() => setImportLibraryOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-slate-900/75 px-3.5 py-2 text-xs font-medium text-white backdrop-blur-xs hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Globe className="h-3.5 w-3.5 text-sky-300" />
                    Import Library
                  </button>
                  <button
                    type="button"
                    onClick={() => openSeriesModal()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-600 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Publish Series
                  </button>
                </>
              ) : (
                <GoogleSignInButton onClick={loginWithGoogle} />
              )}
            </div>
          </div>
        </div>

        {/* Mode Switcher + Format Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3.5 dark:border-slate-800">
          {viewMode !== 'connectors' && viewMode !== 'schedule' ? (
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
          ) : viewMode === 'schedule' ? (
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Live scheduled releases, ongoing series cadences, and personal reading progress
            </p>
          ) : (
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Connected websites: MangaFire (mangafire.to) · MangaDex · AniList · MyAnimeList (Jikan) · Custom sites
            </p>
          )}

          <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('library')}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                viewMode === 'library'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Read Library
            </button>
            <button
              type="button"
              onClick={() => setViewMode('schedule')}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                viewMode === 'schedule'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Calendar className="h-3 w-3" />
              Schedule &amp; Progress
            </button>
            <button
              type="button"
              onClick={() => setViewMode('connectors')}
              className={`inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                viewMode === 'connectors'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Link2 className="h-3 w-3" />
              Website Connectors
            </button>
            {profile && (
              <>
                <button
                  type="button"
                  onClick={() => setViewMode('bookmarks')}
                  className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                    viewMode === 'bookmarks'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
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
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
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
        {viewMode !== 'connectors' && viewMode !== 'schedule' && (
          <div className="grid gap-3 border-t border-slate-100 px-4 py-3.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_140px_135px_135px_155px] dark:border-slate-800/80">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search titles, alt titles, genres, creators..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              value={demographicFilter}
              onChange={(e) => setDemographicFilter(e.target.value as 'All' | MangaDemographic)}
              aria-label="Filter by demographic"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="All">All Demographics</option>
              {DEMOGRAPHIC_OPTIONS.filter((d) => d !== 'None').map((dem) => (
                <option key={dem} value={dem}>
                  {dem}
                </option>
              ))}
            </select>

            <select
              value={pricingFilter}
              onChange={(e) => setPricingFilter(e.target.value as 'all' | 'free' | 'paid')}
              aria-label="Filter by pricing"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">All Pricing</option>
              <option value="free">Free Series</option>
              <option value="paid">Paid Series</option>
            </select>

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
        )}
      </section>

      {/* Real Artist Studio Analytics Summary */}
      {viewMode === 'studio' && profile && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <BarChart3 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span>Manga Publisher Studio Analytics</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {studioStats.seriesBreakdown.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportTelemetry}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
              )}
              <button
                type="button"
                onClick={() => openSeriesModal()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
              >
                <Plus className="h-3.5 w-3.5" /> New Series
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {studioStats.totalSeries}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Series</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {studioStats.publishedChapters}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live Ch · {studioStats.draftChapters} draft · {studioStats.scheduledChapters} sched
              </p>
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
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {studioStats.totalUnlocks}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Paid Unlocks</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {studioStats.totalReviews > 0 ? `${studioStats.avgRating} ★` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Avg Rating ({studioStats.totalReviews} reviews)
              </p>
            </div>
          </div>

          {studioStats.seriesBreakdown.length > 0 && (
            <div className="overflow-x-auto pt-1">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Series</th>
                    <th className="py-2 pr-3 font-medium">Pricing</th>
                    <th className="py-2 pr-3 font-medium">Schedule</th>
                    <th className="py-2 pr-3 font-medium">Chapters</th>
                    <th className="py-2 pr-3 text-right font-medium">Reads</th>
                    <th className="py-2 pr-3 text-right font-medium">Unlocks / Revenue</th>
                    <th className="py-2 text-right font-medium">Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {studioStats.seriesBreakdown.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 pr-3 font-medium">
                        <Link to={`/manga/${row.slug}`} className="text-sky-600 hover:underline dark:text-sky-400">
                          {row.title}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.pricingType === 'paid'
                          ? formatCurrencyCents(row.priceCents, row.currency)
                          : 'Free'}
                      </td>
                      <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{row.releaseSchedule}</td>
                      <td className="py-2 pr-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.publishedChapters} live
                        {row.draftChapters ? ` · ${row.draftChapters} draft` : ''}
                        {row.scheduledChapters ? ` · ${row.scheduledChapters} sched` : ''}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatCount(row.viewsCount)}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {row.pricingType === 'paid'
                          ? `${row.unlocksCount} · ${formatCurrencyCents(row.revenueCents, row.currency)}`
                          : '—'}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {row.reviewsCount > 0 ? `${row.avgRating} (${row.reviewsCount})` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {viewMode === 'connectors' ? (
        <MangaConnectorsPanel />
      ) : viewMode === 'schedule' ? (
        <div className="space-y-6">
          {scheduleLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2].map((n) => (
                <div key={n} className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
              ))}
            </div>
          ) : (
            <>
              {/* Reader Reading Progress */}
              {profile && scheduleData?.readerProgress && (
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Your Reading Progress
                    </h2>
                    <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {scheduleData.readerProgress.inProgressCount} active
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {scheduleData.readerProgress.bookmarkedCount} bookmarked
                      </span>
                    </div>
                  </div>
                  {scheduleData.readerProgress.recentProgress.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Open any chapter in the Read Library to automatically track your reading progress here.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {scheduleData.readerProgress.recentProgress.map((item) => (
                        <Link
                          key={item.seriesId}
                          to={`/manga/${item.seriesSlug}/chapter/${item.lastChapterId}`}
                          className="flex items-center gap-3 rounded-lg bg-slate-50 p-3 transition-colors hover:bg-slate-100 dark:bg-slate-900/70 dark:hover:bg-slate-800"
                        >
                          <div className="h-14 w-10 shrink-0 overflow-hidden rounded bg-slate-800">
                            <SeriesCover
                              title={item.seriesTitle}
                              coverUrl={item.seriesCoverUrl}
                              format={item.seriesFormat}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.seriesTitle}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.seriesFormat} · Page {item.lastPageIndex + 1} · {timeAgo(item.updatedAt)}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Upcoming Scheduled Releases */}
              <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Upcoming Scheduled Chapters ({scheduleData?.scheduledChapters.length || 0})
                  </h2>
                </div>
                {!scheduleData || scheduleData.scheduledChapters.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No upcoming chapters scheduled right now. Publishers can schedule future drops from the Artist Studio chapter uploader.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {scheduleData.scheduledChapters.map((ch) => (
                      <div key={ch.chapterId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-sky-600 dark:text-sky-400">{ch.seriesFormat}</span>
                            <span aria-hidden="true">·</span>
                            <Link to={`/manga/${ch.seriesSlug}`} className="font-medium text-slate-800 hover:underline dark:text-slate-200">
                              {ch.seriesTitle}
                            </Link>
                            <span aria-hidden="true">·</span>
                            <span>@{ch.authorUsername}</span>
                          </div>
                          <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                            {ch.volumeNumber ? `Vol. ${ch.volumeNumber} · ` : ''}Ch. {ch.chapterNumber}: {ch.title}
                          </p>
                        </div>
                        <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                          {new Date(ch.scheduledFor).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Ongoing Series Cadence */}
              <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Ongoing Series Cadence ({scheduleData?.ongoingSeries.length || 0})
                </h2>
                {!scheduleData || scheduleData.ongoingSeries.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No ongoing series published yet.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {scheduleData.ongoingSeries.map((s) => (
                      <Link
                        key={s.id}
                        to={`/manga/${s.slug}`}
                        className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 transition-colors hover:bg-slate-100 dark:bg-slate-900/70 dark:hover:bg-slate-800"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {s.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {s.format} · {s.chaptersCount} ch · @{s.authorUsername}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">
                          {s.releaseSchedule || 'Weekly'}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      ) : (
        <>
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
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-300 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-sky-800"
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
                        <span className="truncate font-semibold text-sky-700 dark:text-sky-400">
                          {item.format}
                          {item.demographic && item.demographic !== 'None' ? ` · ${item.demographic}` : ''} · {item.status} ·{' '}
                          {item.pricingType === 'paid' ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {formatCurrencyCents(item.priceCents, item.currency)}
                            </span>
                          ) : (
                            'Free'
                          )}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => setCollectSeriesTarget(item)}
                            aria-label={`Save ${item.title} to collection`}
                            className="rounded p-1 text-slate-400 transition-colors hover:text-sky-600 dark:hover:text-sky-400"
                          >
                            <FolderPlus className="h-3.5 w-3.5" />
                          </button>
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
        </>
      )}

      {/* Create / Edit Series Modal */}
      {seriesModalJsx}

      {/* Import External Reading Library Modal */}
      {profile && (
        <ImportReadingLibraryModal
          open={importLibraryOpen}
          onClose={() => setImportLibraryOpen(false)}
          aquaMangaCatalog={seriesList}
        />
      )}

      <SaveToCollectionModal
        open={Boolean(collectSeriesTarget)}
        onClose={() => setCollectSeriesTarget(null)}
        item={
          collectSeriesTarget
            ? {
                itemType: 'manga',
                targetId: collectSeriesTarget.id,
                title: collectSeriesTarget.title,
                subtitle: `${collectSeriesTarget.format} · ${collectSeriesTarget.status} · @${collectSeriesTarget.authorUsername}`,
                url: `/manga/${collectSeriesTarget.slug}`,
                coverUrl: collectSeriesTarget.coverUrl,
              }
            : null
        }
      />
    </div>
  );
}
