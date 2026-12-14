import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import { safeJsonParse, sqlite, withTransaction } from '../db.ts';
import { newId } from '../helpers.ts';
import { isSafeAssetOrHttpUrl } from '../../src/shared/validators.ts';
import { chargeAmountTx, PaymentError } from './paymentRoutes.ts';
import type {
  MangaChapter,
  MangaChapterComment,
  MangaChapterPublishStatus,
  MangaCurrency,
  MangaDemographic,
  MangaFormat,
  MangaLicenseType,
  MangaPricingType,
  MangaPublisherAnalytics,
  MangaReadingMode,
  MangaReleaseSchedule,
  MangaSeries,
  MangaSeriesReview,
  MangaSeriesStatus,
} from '../../src/shared/types.ts';

export const mangaRoutes = Router();

const MANGA_FORMATS = ['Manga', 'Manhwa', 'Manhua', 'Webtoon', 'One-Shot'] as const;
const READING_MODES = ['vertical', 'rtl', 'ltr'] as const;
const SERIES_STATUSES = ['Ongoing', 'Completed', 'Hiatus'] as const;
const DEMOGRAPHICS = ['None', 'Shounen', 'Seinen', 'Shoujo', 'Josei', 'Kodomo'] as const;
const RELEASE_SCHEDULES = ['Weekly', 'Biweekly', 'Monthly', 'Irregular', 'Completed'] as const;
const LICENSE_TYPES = ['All Rights Reserved', 'Aqua Exclusive', 'CC-BY', 'Open Indie'] as const;
const PUBLISH_STATUSES = ['published', 'draft', 'scheduled'] as const;
const PRICING_TYPES = ['free', 'paid'] as const;
const CURRENCIES = ['USD', 'INR', 'EUR', 'GBP', 'JPY'] as const;

const safeImageUrl = z
  .string()
  .trim()
  .max(600)
  .refine((val) => val === '' || isSafeAssetOrHttpUrl(val), 'Must be an uploaded image or valid http(s) URL.');

const createSeriesSchema = z
  .object({
    title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(140),
    alternativeTitles: z.array(z.string().trim().min(1).max(140)).max(8).optional().default([]),
    format: z.enum(MANGA_FORMATS),
    readingMode: z.enum(READING_MODES).default('vertical'),
    status: z.enum(SERIES_STATUSES).default('Ongoing'),
    demographic: z.enum(DEMOGRAPHICS).optional().default('None'),
    authorCredit: z.string().trim().max(80).optional().default(''),
    artistCredit: z.string().trim().max(80).optional().default(''),
    releaseSchedule: z.enum(RELEASE_SCHEDULES).optional().default('Weekly'),
    publicationImprint: z.string().trim().max(80).optional().default(''),
    language: z.string().trim().min(2).max(40).optional().default('English'),
    licenseType: z.enum(LICENSE_TYPES).optional().default('All Rights Reserved'),
    pricingType: z.enum(PRICING_TYPES).optional().default('free'),
    priceCents: z.number().int().min(0).max(500000).optional().default(0),
    currency: z.enum(CURRENCIES).optional().default('USD'),
    freePreviewChapters: z.number().int().min(0).max(50).optional().default(1),
    genres: z.array(z.string().trim().min(1).max(32)).max(6).default([]),
    synopsis: z.string().trim().min(10, 'Synopsis must be at least 10 characters.').max(2500),
    coverUrl: safeImageUrl.optional().default(''),
    isMature: z.boolean().optional().default(false),
    authorUsername: z.string().trim().max(40).optional(),
    authorDisplayName: z.string().trim().max(60).optional(),
    authorAvatarUrl: safeImageUrl.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.pricingType === 'paid' && (!val.priceCents || val.priceCents < 100)) {
      ctx.addIssue({
        code: 'custom',
        path: ['priceCents'],
        message: 'Paid series price must be at least 1.00 in the selected currency.',
      });
    }
  });

const updateSeriesSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  alternativeTitles: z.array(z.string().trim().min(1).max(140)).max(8).optional(),
  format: z.enum(MANGA_FORMATS).optional(),
  readingMode: z.enum(READING_MODES).optional(),
  status: z.enum(SERIES_STATUSES).optional(),
  demographic: z.enum(DEMOGRAPHICS).optional(),
  authorCredit: z.string().trim().max(80).optional(),
  artistCredit: z.string().trim().max(80).optional(),
  releaseSchedule: z.enum(RELEASE_SCHEDULES).optional(),
  publicationImprint: z.string().trim().max(80).optional(),
  language: z.string().trim().min(2).max(40).optional(),
  licenseType: z.enum(LICENSE_TYPES).optional(),
  pricingType: z.enum(PRICING_TYPES).optional(),
  priceCents: z.number().int().min(0).max(500000).optional(),
  currency: z.enum(CURRENCIES).optional(),
  freePreviewChapters: z.number().int().min(0).max(50).optional(),
  genres: z.array(z.string().trim().min(1).max(32)).max(6).optional(),
  synopsis: z.string().trim().min(10).max(2500).optional(),
  coverUrl: safeImageUrl.optional(),
  isMature: z.boolean().optional(),
});

const createChapterSchema = z.object({
  volumeNumber: z.number().int().min(1).max(500).nullable().optional().default(null),
  chapterNumber: z.number().min(0).max(10000),
  title: z.string().trim().min(1, 'Chapter title is required.').max(140),
  authorNote: z.string().trim().max(1500).optional().default(''),
  publishStatus: z.enum(PUBLISH_STATUSES).optional().default('published'),
  scheduledFor: z.string().trim().max(64).nullable().optional().default(null),
  pages: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(600)
        .refine((val) => isSafeAssetOrHttpUrl(val), 'Invalid page image URL.'),
    )
    .min(1, 'Upload or add at least 1 page image.')
    .max(120),
});

const updateChapterSchema = z.object({
  volumeNumber: z.number().int().min(1).max(500).nullable().optional(),
  chapterNumber: z.number().min(0).max(10000).optional(),
  title: z.string().trim().min(1).max(140).optional(),
  authorNote: z.string().trim().max(1500).optional(),
  publishStatus: z.enum(PUBLISH_STATUSES).optional(),
  scheduledFor: z.string().trim().max(64).nullable().optional(),
  pages: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(600)
        .refine((val) => isSafeAssetOrHttpUrl(val), 'Invalid page image URL.'),
    )
    .min(1)
    .max(120)
    .optional(),
});

const progressSchema = z.object({
  chapterId: z.string().min(1).max(80),
  pageIndex: z.number().int().min(0).max(500),
});

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(1500).optional().default(''),
});

const chapterCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty.').max(1500),
});

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = newId('').slice(0, 6);
  return `${base || 'series'}-${suffix}`;
}

function isChapterPubliclyVisible(row: Record<string, any>, nowIso: string): boolean {
  const status = String(row.publish_status || 'published');
  if (status === 'published') return true;
  if (status === 'scheduled') {
    if (!row.scheduled_for) return true;
    return String(row.scheduled_for) <= nowIso;
  }
  return false;
}

function refreshSeriesChapterCount(seriesId: string, nowIso: string) {
  sqlite
    .prepare(
      `UPDATE manga_series
       SET chapters_count = (
         SELECT COUNT(*) FROM manga_chapters
         WHERE series_id = ?
           AND (publish_status = 'published' OR (publish_status = 'scheduled' AND (scheduled_for IS NULL OR scheduled_for <= ?)))
       ),
       updated_at = ?
       WHERE id = ?`,
    )
    .run(seriesId, nowIso, nowIso, seriesId);
}

function getSeriesRatingSummary(seriesId: string): { avgRating: number; reviewsCount: number } {
  const row = sqlite
    .prepare('SELECT AVG(rating) as avg_rating, COUNT(*) as cnt FROM manga_reviews WHERE series_id = ?')
    .get(seriesId) as { avg_rating: number | null; cnt: number } | undefined;
  const count = Number(row?.cnt || 0);
  const avg = row?.avg_rating ? Math.round(Number(row.avg_rating) * 10) / 10 : 0;
  return { avgRating: avg, reviewsCount: count };
}

function hasSeriesUnlock(
  seriesRow: Record<string, any>,
  viewerUid?: string,
  viewerRole?: string,
): boolean {
  const pricingType = seriesRow.pricing_type === 'paid' ? 'paid' : 'free';
  if (pricingType === 'free') return true;
  if (!viewerUid) return false;
  if (viewerUid === seriesRow.author_uid || viewerRole === 'admin') return true;
  return Boolean(
    sqlite
      .prepare('SELECT 1 FROM manga_series_unlocks WHERE series_id = ? AND user_uid = ?')
      .get(seriesRow.id, viewerUid),
  );
}

function mapSeriesRow(row: Record<string, any>, viewerUid?: string, viewerRole?: string): MangaSeries {
  let isBookmarked = false;
  let lastChapterId: string | null = null;
  let lastPageIndex = 0;

  if (viewerUid) {
    isBookmarked = Boolean(
      sqlite
        .prepare('SELECT 1 FROM manga_bookmarks WHERE user_uid = ? AND series_id = ?')
        .get(viewerUid, row.id),
    );
    const prog = sqlite
      .prepare('SELECT last_chapter_id, last_page_index FROM manga_progress WHERE user_uid = ? AND series_id = ?')
      .get(viewerUid, row.id) as { last_chapter_id: string; last_page_index: number } | undefined;
    if (prog) {
      lastChapterId = prog.last_chapter_id;
      lastPageIndex = Number(prog.last_page_index || 0);
    }
  }

  const ratingStats = getSeriesRatingSummary(String(row.id));
  const pricingType = (row.pricing_type === 'paid' ? 'paid' : 'free') as MangaPricingType;
  const priceCents = pricingType === 'paid' ? Number(row.price_cents || 0) : 0;
  const currency = (CURRENCIES.includes(row.currency) ? row.currency : 'USD') as MangaCurrency;
  const freePreviewChapters =
    row.free_preview_chapters !== undefined && row.free_preview_chapters !== null
      ? Number(row.free_preview_chapters)
      : 1;
  const unlocksRow = sqlite
    .prepare('SELECT COUNT(*) as cnt FROM manga_series_unlocks WHERE series_id = ?')
    .get(row.id) as { cnt: number } | undefined;

  return {
    id: String(row.id),
    slug: String(row.slug),
    authorUid: String(row.author_uid),
    authorUsername: String(row.author_username),
    authorDisplayName: String(row.author_display_name),
    authorAvatarUrl: String(row.author_avatar_url || ''),
    title: String(row.title),
    alternativeTitles: safeJsonParse<string[]>(row.alternative_titles_json, []),
    format: row.format as MangaFormat,
    readingMode: (row.reading_mode || 'vertical') as MangaReadingMode,
    status: (row.status || 'Ongoing') as MangaSeriesStatus,
    demographic: (DEMOGRAPHICS.includes(row.demographic) ? row.demographic : 'None') as MangaDemographic,
    authorCredit: String(row.author_credit || ''),
    artistCredit: String(row.artist_credit || ''),
    releaseSchedule: (row.release_schedule || 'Weekly') as MangaReleaseSchedule,
    publicationImprint: String(row.publication_imprint || ''),
    language: String(row.language || 'English'),
    licenseType: (row.license_type || 'All Rights Reserved') as MangaLicenseType,
    pricingType,
    priceCents,
    currency,
    freePreviewChapters,
    hasUnlocked: hasSeriesUnlock(row, viewerUid, viewerRole),
    purchasesCount: Number(unlocksRow?.cnt || 0),
    genres: safeJsonParse<string[]>(row.genres_json, []),
    synopsis: String(row.synopsis || ''),
    coverUrl: String(row.cover_url || ''),
    isMature: Boolean(row.is_mature),
    viewsCount: Number(row.views_count || 0),
    likesCount: Number(row.likes_count || 0),
    chaptersCount: Number(row.chapters_count || 0),
    avgRating: ratingStats.avgRating,
    reviewsCount: ratingStats.reviewsCount,
    isBookmarked,
    lastChapterId,
    lastPageIndex,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapChapterRow(row: Record<string, any>, includePages = true, isLocked = false): MangaChapter {
  const pages = safeJsonParse<string[]>(row.pages_json, []);
  return {
    id: String(row.id),
    seriesId: String(row.series_id),
    volumeNumber: row.volume_number !== undefined && row.volume_number !== null ? Number(row.volume_number) : null,
    chapterNumber: Number(row.chapter_number),
    title: String(row.title),
    authorNote: String(row.author_note || ''),
    publishStatus: (['published', 'draft', 'scheduled'].includes(row.publish_status)
      ? row.publish_status
      : 'published') as MangaChapterPublishStatus,
    scheduledFor: row.scheduled_for ? String(row.scheduled_for) : null,
    isLocked,
    pages: includePages && !isLocked ? pages : [],
    pageCount: pages.length,
    viewsCount: Number(row.views_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapReviewRow(row: Record<string, any>): MangaSeriesReview {
  return {
    id: String(row.id),
    seriesId: String(row.series_id),
    userUid: String(row.user_uid),
    username: String(row.username || ''),
    displayName: String(row.display_name || ''),
    avatarUrl: String(row.avatar_url || ''),
    rating: Number(row.rating || 5),
    body: String(row.body || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function mapChapterCommentRow(row: Record<string, any>): MangaChapterComment {
  return {
    id: String(row.id),
    seriesId: String(row.series_id),
    chapterId: String(row.chapter_id),
    userUid: String(row.user_uid),
    username: String(row.username || ''),
    displayName: String(row.display_name || ''),
    avatarUrl: String(row.avatar_url || ''),
    body: String(row.body || ''),
    createdAt: String(row.created_at || ''),
  };
}

function findSeries(idOrSlug: string): Record<string, any> | undefined {
  return sqlite
    .prepare('SELECT * FROM manga_series WHERE id = ? OR slug = ? LIMIT 1')
    .get(idOrSlug, idOrSlug) as Record<string, any> | undefined;
}

mangaRoutes.get('/manga', optionalAuth, (req: AuthRequest, res) => {
  const format = String(req.query.format || '').trim();
  const status = String(req.query.status || '').trim();
  const demographic = String(req.query.demographic || '').trim();
  const pricing = String(req.query.pricing || '').trim();
  const genre = String(req.query.genre || '').trim().toLowerCase();
  const q = String(req.query.q || '').trim().toLowerCase();
  const authorUid = String(req.query.authorUid || '').trim();
  const bookmarkedOnly = req.query.bookmarked === '1';
  const sort = String(req.query.sort || 'recent');

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (format && format !== 'All') {
    conditions.push('format = ?');
    params.push(format);
  }
  if (status && status !== 'All') {
    conditions.push('status = ?');
    params.push(status);
  }
  if (demographic && demographic !== 'All') {
    conditions.push('demographic = ?');
    params.push(demographic);
  }
  if (pricing === 'free' || pricing === 'paid') {
    conditions.push('pricing_type = ?');
    params.push(pricing);
  }
  if (authorUid) {
    conditions.push('author_uid = ?');
    params.push(authorUid);
  }
  if (bookmarkedOnly && req.currentUser?.uid) {
    conditions.push(
      'EXISTS (SELECT 1 FROM manga_bookmarks mb WHERE mb.series_id = manga_series.id AND mb.user_uid = ?)',
    );
    params.push(req.currentUser.uid);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy =
    sort === 'views'
      ? 'views_count DESC, updated_at DESC'
      : sort === 'bookmarks'
        ? 'likes_count DESC, updated_at DESC'
        : 'updated_at DESC';

  const rows = sqlite
    .prepare(`SELECT * FROM manga_series ${where} ORDER BY ${orderBy} LIMIT 80`)
    .all(...params) as Array<Record<string, any>>;

  let series = rows.map((row) => mapSeriesRow(row, req.currentUser?.uid, req.currentUser?.role));

  if (genre) {
    series = series.filter((s) => s.genres.some((g) => g.toLowerCase() === genre));
  }
  if (q) {
    series = series.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.alternativeTitles || []).some((alt) => alt.toLowerCase().includes(q)) ||
        s.synopsis.toLowerCase().includes(q) ||
        s.authorUsername.toLowerCase().includes(q) ||
        s.authorDisplayName.toLowerCase().includes(q) ||
        (s.authorCredit || '').toLowerCase().includes(q) ||
        (s.artistCredit || '').toLowerCase().includes(q) ||
        (s.publicationImprint || '').toLowerCase().includes(q) ||
        s.genres.some((g) => g.toLowerCase().includes(q)),
    );
  }

  return res.json({ series });
});

mangaRoutes.get('/manga/publisher/analytics', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const nowIso = new Date().toISOString();
  const seriesRows = sqlite
    .prepare('SELECT * FROM manga_series WHERE author_uid = ? ORDER BY updated_at DESC')
    .all(uid) as Array<Record<string, any>>;

  let totalChapters = 0;
  let publishedChapters = 0;
  let draftChapters = 0;
  let scheduledChapters = 0;
  let totalViews = 0;
  let totalBookmarks = 0;
  let totalReviews = 0;
  let weightedRatingSum = 0;
  let totalUnlocks = 0;
  let totalRevenueCents = 0;

  const seriesBreakdown = seriesRows.map((row) => {
    const chRows = sqlite
      .prepare('SELECT publish_status, scheduled_for FROM manga_chapters WHERE series_id = ?')
      .all(row.id) as Array<{ publish_status: string; scheduled_for: string | null }>;

    let pubCount = 0;
    let draftCount = 0;
    let schedCount = 0;
    for (const ch of chRows) {
      if (ch.publish_status === 'draft') {
        draftCount += 1;
      } else if (ch.publish_status === 'scheduled' && ch.scheduled_for && ch.scheduled_for > nowIso) {
        schedCount += 1;
      } else {
        pubCount += 1;
      }
    }

    const unlockAgg = sqlite
      .prepare('SELECT COUNT(*) as cnt, COALESCE(SUM(amount_cents), 0) as rev FROM manga_series_unlocks WHERE series_id = ?')
      .get(row.id) as { cnt: number; rev: number } | undefined;
    const unlocksCount = Number(unlockAgg?.cnt || 0);
    const revenueCents = Number(unlockAgg?.rev || 0);

    const ratingStats = getSeriesRatingSummary(String(row.id));
    totalChapters += chRows.length;
    publishedChapters += pubCount;
    draftChapters += draftCount;
    scheduledChapters += schedCount;
    totalViews += Number(row.views_count || 0);
    totalBookmarks += Number(row.likes_count || 0);
    totalReviews += ratingStats.reviewsCount;
    weightedRatingSum += ratingStats.avgRating * ratingStats.reviewsCount;
    totalUnlocks += unlocksCount;
    totalRevenueCents += revenueCents;

    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      format: row.format as MangaFormat,
      status: (row.status || 'Ongoing') as MangaSeriesStatus,
      releaseSchedule: String(row.release_schedule || 'Weekly'),
      pricingType: (row.pricing_type === 'paid' ? 'paid' : 'free') as MangaPricingType,
      priceCents: row.pricing_type === 'paid' ? Number(row.price_cents || 0) : 0,
      currency: (CURRENCIES.includes(row.currency) ? row.currency : 'USD') as MangaCurrency,
      publishedChapters: pubCount,
      draftChapters: draftCount,
      scheduledChapters: schedCount,
      viewsCount: Number(row.views_count || 0),
      likesCount: Number(row.likes_count || 0),
      avgRating: ratingStats.avgRating,
      reviewsCount: ratingStats.reviewsCount,
      unlocksCount,
      revenueCents,
      updatedAt: String(row.updated_at || ''),
    };
  });

  const analytics: MangaPublisherAnalytics = {
    totalSeries: seriesRows.length,
    totalChapters,
    publishedChapters,
    draftChapters,
    scheduledChapters,
    totalViews,
    totalBookmarks,
    avgRating: totalReviews > 0 ? Math.round((weightedRatingSum / totalReviews) * 10) / 10 : 0,
    totalReviews,
    totalUnlocks,
    totalRevenueCents,
    seriesBreakdown,
  };

  return res.json({ analytics });
});

mangaRoutes.get('/manga/schedule', optionalAuth, (req: AuthRequest, res) => {
  const nowIso = new Date().toISOString();
  const scheduledRows = sqlite
    .prepare(
      `SELECT
         mc.id as chapter_id,
         mc.series_id,
         mc.chapter_number,
         mc.volume_number,
         mc.title as chapter_title,
         mc.scheduled_for,
         ms.slug as series_slug,
         ms.title as series_title,
         ms.cover_url as series_cover_url,
         ms.format as series_format,
         ms.author_username
       FROM manga_chapters mc
       JOIN manga_series ms ON ms.id = mc.series_id
       WHERE mc.publish_status = 'scheduled'
         AND mc.scheduled_for IS NOT NULL
         AND mc.scheduled_for > ?
       ORDER BY mc.scheduled_for ASC
       LIMIT 40`,
    )
    .all(nowIso) as Array<Record<string, any>>;

  const scheduledChapters = scheduledRows.map((r) => ({
    chapterId: String(r.chapter_id),
    seriesId: String(r.series_id),
    seriesSlug: String(r.series_slug),
    seriesTitle: String(r.series_title),
    seriesCoverUrl: String(r.series_cover_url || ''),
    seriesFormat: (r.series_format || 'Manga') as MangaFormat,
    chapterNumber: Number(r.chapter_number),
    volumeNumber: r.volume_number !== null && r.volume_number !== undefined ? Number(r.volume_number) : null,
    title: String(r.chapter_title),
    scheduledFor: String(r.scheduled_for),
    authorUsername: String(r.author_username || ''),
  }));

  const ongoingRows = sqlite
    .prepare("SELECT * FROM manga_series WHERE status = 'Ongoing' ORDER BY updated_at DESC LIMIT 40")
    .all() as Array<Record<string, any>>;
  const ongoingSeries = ongoingRows.map((row) =>
    mapSeriesRow(row, req.currentUser?.uid, req.currentUser?.role),
  );

  let readerProgress: {
    bookmarkedCount: number;
    inProgressCount: number;
    recentProgress: Array<{
      seriesId: string;
      seriesSlug: string;
      seriesTitle: string;
      seriesCoverUrl: string;
      seriesFormat: MangaFormat;
      lastChapterId: string;
      lastPageIndex: number;
      chaptersCount: number;
      updatedAt: string;
    }>;
  } | null = null;

  if (req.currentUser?.uid) {
    const uid = req.currentUser.uid;
    const bmCountRow = sqlite
      .prepare('SELECT COUNT(*) as cnt FROM manga_bookmarks WHERE user_uid = ?')
      .get(uid) as { cnt: number } | undefined;
    const progCountRow = sqlite
      .prepare('SELECT COUNT(*) as cnt FROM manga_progress WHERE user_uid = ?')
      .get(uid) as { cnt: number } | undefined;
    const progRows = sqlite
      .prepare(
        `SELECT
           mp.series_id,
           mp.last_chapter_id,
           mp.last_page_index,
           mp.updated_at,
           ms.slug as series_slug,
           ms.title as series_title,
           ms.cover_url as series_cover_url,
           ms.format as series_format,
           ms.chapters_count
         FROM manga_progress mp
         JOIN manga_series ms ON ms.id = mp.series_id
         WHERE mp.user_uid = ?
         ORDER BY mp.updated_at DESC
         LIMIT 12`,
      )
      .all(uid) as Array<Record<string, any>>;

    readerProgress = {
      bookmarkedCount: Number(bmCountRow?.cnt || 0),
      inProgressCount: Number(progCountRow?.cnt || 0),
      recentProgress: progRows.map((r) => ({
        seriesId: String(r.series_id),
        seriesSlug: String(r.series_slug),
        seriesTitle: String(r.series_title),
        seriesCoverUrl: String(r.series_cover_url || ''),
        seriesFormat: (r.series_format || 'Manga') as MangaFormat,
        lastChapterId: String(r.last_chapter_id),
        lastPageIndex: Number(r.last_page_index || 0),
        chaptersCount: Number(r.chapters_count || 0),
        updatedAt: String(r.updated_at),
      })),
    };
  }

  return res.json({
    scheduledChapters,
    ongoingSeries,
    readerProgress,
  });
});

mangaRoutes.get('/manga/:idOrSlug', optionalAuth, (req: AuthRequest, res) => {
  const row = findSeries(String(req.params.idOrSlug || ''));
  if (!row) {
    return res.status(404).json({ error: 'Series not found.' });
  }

  const nowIso = new Date().toISOString();
  const isOwnerOrAdmin =
    Boolean(req.currentUser) && (req.currentUser!.uid === row.author_uid || req.currentUser!.role === 'admin');
  const includeDrafts = req.query.includeDrafts === '1' && isOwnerOrAdmin;
  const unlocked = hasSeriesUnlock(row, req.currentUser?.uid, req.currentUser?.role);
  const pricingType = row.pricing_type === 'paid' ? 'paid' : 'free';
  const freePreviewCount =
    row.free_preview_chapters !== undefined && row.free_preview_chapters !== null
      ? Number(row.free_preview_chapters)
      : 1;

  const chapterRows = sqlite
    .prepare('SELECT * FROM manga_chapters WHERE series_id = ? ORDER BY chapter_number ASC, created_at ASC')
    .all(row.id) as Array<Record<string, any>>;

  let publicIdx = 0;
  const chapters = chapterRows
    .filter((c) => includeDrafts || isChapterPubliclyVisible(c, nowIso))
    .map((c) => {
      const isPublic = isChapterPubliclyVisible(c, nowIso);
      const locked = pricingType === 'paid' && !unlocked && isPublic && publicIdx >= freePreviewCount;
      if (isPublic) publicIdx += 1;
      return mapChapterRow(c, false, locked);
    });

  const reviewRows = sqlite
    .prepare('SELECT * FROM manga_reviews WHERE series_id = ? ORDER BY updated_at DESC LIMIT 50')
    .all(row.id) as Array<Record<string, any>>;

  return res.json({
    series: mapSeriesRow(row, req.currentUser?.uid, req.currentUser?.role),
    chapters,
    reviews: reviewRows.map(mapReviewRow),
  });
});

mangaRoutes.post('/manga', requireAuth, (req: AuthRequest, res) => {
  const parsed = createSeriesSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid series payload.' });
  }

  const u = req.currentUser!;
  const d = parsed.data;
  const id = newId('mng');
  const slug = slugifyTitle(d.title);
  const now = new Date().toISOString();

  const authorUsername = d.authorUsername || u.username || u.display_name.toLowerCase().replace(/\s+/g, '_') || 'creator';
  const authorDisplayName = d.authorDisplayName || u.display_name || 'Aqua Creator';
  const authorAvatarUrl = d.authorAvatarUrl || '';

  const pricingType = d.pricingType || 'free';
  const priceCents = pricingType === 'paid' ? Number(d.priceCents || 0) : 0;
  const currency = d.currency || 'USD';
  const freePreviewChapters = d.freePreviewChapters ?? 1;

  sqlite
    .prepare(
      `INSERT INTO manga_series (
        id, slug, author_uid, author_username, author_display_name, author_avatar_url,
        title, alternative_titles_json, format, reading_mode, status, demographic, author_credit, artist_credit,
        release_schedule, publication_imprint, language, license_type,
        pricing_type, price_cents, currency, free_preview_chapters,
        genres_json, synopsis, cover_url, is_mature,
        views_count, likes_count, chapters_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
    )
    .run(
      id,
      slug,
      u.uid,
      authorUsername,
      authorDisplayName,
      authorAvatarUrl,
      d.title,
      JSON.stringify(d.alternativeTitles || []),
      d.format,
      d.readingMode,
      d.status,
      d.demographic || 'None',
      d.authorCredit || '',
      d.artistCredit || '',
      d.releaseSchedule,
      d.publicationImprint || '',
      d.language || 'English',
      d.licenseType,
      pricingType,
      priceCents,
      currency,
      freePreviewChapters,
      JSON.stringify(d.genres),
      d.synopsis,
      d.coverUrl || '',
      d.isMature ? 1 : 0,
      now,
      now,
    );

  const created = findSeries(id)!;
  return res.status(201).json({ series: mapSeriesRow(created, u.uid, u.role) });
});

mangaRoutes.patch('/manga/:idOrSlug', requireAuth, (req: AuthRequest, res) => {
  const existing = findSeries(String(req.params.idOrSlug || ''));
  if (!existing) {
    return res.status(404).json({ error: 'Series not found.' });
  }
  const u = req.currentUser!;
  if (existing.author_uid !== u.uid && u.role !== 'admin') {
    return res.status(403).json({ error: 'Only the creator can update this series.' });
  }

  const parsed = updateSeriesSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
  }

  const d = parsed.data;
  const nextPricingType = d.pricingType ?? (existing.pricing_type === 'paid' ? 'paid' : 'free');
  const nextPriceCents =
    nextPricingType === 'paid' ? (d.priceCents !== undefined ? d.priceCents : Number(existing.price_cents || 0)) : 0;
  if (nextPricingType === 'paid' && nextPriceCents < 100) {
    return res.status(400).json({ error: 'Paid series price must be at least 1.00 in the selected currency.' });
  }

  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE manga_series
       SET title = ?, alternative_titles_json = ?, format = ?, reading_mode = ?, status = ?,
           demographic = ?, author_credit = ?, artist_credit = ?,
           release_schedule = ?, publication_imprint = ?, language = ?, license_type = ?,
           pricing_type = ?, price_cents = ?, currency = ?, free_preview_chapters = ?,
           genres_json = ?, synopsis = ?, cover_url = ?, is_mature = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      d.title ?? existing.title,
      d.alternativeTitles !== undefined ? JSON.stringify(d.alternativeTitles) : (existing.alternative_titles_json || '[]'),
      d.format ?? existing.format,
      d.readingMode ?? existing.reading_mode,
      d.status ?? existing.status,
      d.demographic ?? existing.demographic ?? 'None',
      d.authorCredit !== undefined ? d.authorCredit : (existing.author_credit ?? ''),
      d.artistCredit !== undefined ? d.artistCredit : (existing.artist_credit ?? ''),
      d.releaseSchedule ?? existing.release_schedule ?? 'Weekly',
      d.publicationImprint !== undefined ? d.publicationImprint : (existing.publication_imprint ?? ''),
      d.language ?? existing.language ?? 'English',
      d.licenseType ?? existing.license_type ?? 'All Rights Reserved',
      nextPricingType,
      nextPriceCents,
      d.currency ?? existing.currency ?? 'USD',
      d.freePreviewChapters !== undefined ? d.freePreviewChapters : Number(existing.free_preview_chapters ?? 1),
      d.genres ? JSON.stringify(d.genres) : existing.genres_json,
      d.synopsis ?? existing.synopsis,
      d.coverUrl !== undefined ? d.coverUrl : existing.cover_url,
      d.isMature !== undefined ? (d.isMature ? 1 : 0) : existing.is_mature,
      now,
      existing.id,
    );

  const updated = findSeries(existing.id)!;
  return res.json({ series: mapSeriesRow(updated, u.uid, u.role) });
});

mangaRoutes.delete('/manga/:idOrSlug', requireAuth, (req: AuthRequest, res) => {
  const existing = findSeries(String(req.params.idOrSlug || ''));
  if (!existing) {
    return res.status(404).json({ error: 'Series not found.' });
  }
  const u = req.currentUser!;
  if (existing.author_uid !== u.uid && u.role !== 'admin') {
    return res.status(403).json({ error: 'Only the creator or an admin can delete this series.' });
  }
  sqlite.prepare('DELETE FROM manga_series WHERE id = ?').run(existing.id);
  return res.status(204).send();
});

mangaRoutes.post('/manga/:idOrSlug/chapters', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) {
    return res.status(404).json({ error: 'Series not found.' });
  }
  const u = req.currentUser!;
  if (series.author_uid !== u.uid && u.role !== 'admin') {
    return res.status(403).json({ error: 'Only the creator can publish chapters for this series.' });
  }

  const parsed = createChapterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chapter payload.' });
  }

  const d = parsed.data;
  const chapterId = newId('chp');
  const now = new Date().toISOString();
  const scheduledFor = d.publishStatus === 'scheduled' && d.scheduledFor ? d.scheduledFor : null;

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO manga_chapters (
          id, series_id, volume_number, chapter_number, title, author_note, publish_status, scheduled_for,
          pages_json, views_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        chapterId,
        series.id,
        d.volumeNumber ?? null,
        d.chapterNumber,
        d.title,
        d.authorNote || '',
        d.publishStatus,
        scheduledFor,
        JSON.stringify(d.pages),
        now,
        now,
      );

    refreshSeriesChapterCount(String(series.id), now);
  });

  const created = sqlite.prepare('SELECT * FROM manga_chapters WHERE id = ?').get(chapterId) as Record<string, any>;
  return res.status(201).json({ chapter: mapChapterRow(created, true) });
});

mangaRoutes.get('/manga/:idOrSlug/chapters/:chapterId', optionalAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) {
    return res.status(404).json({ error: 'Series not found.' });
  }
  const chapter = sqlite
    .prepare('SELECT * FROM manga_chapters WHERE id = ? AND series_id = ?')
    .get(String(req.params.chapterId || ''), series.id) as Record<string, any> | undefined;
  if (!chapter) {
    return res.status(404).json({ error: 'Chapter not found.' });
  }

  const nowIso = new Date().toISOString();
  const isOwnerOrAdmin =
    Boolean(req.currentUser) && (req.currentUser!.uid === series.author_uid || req.currentUser!.role === 'admin');
  const visible = isChapterPubliclyVisible(chapter, nowIso);
  if (!visible && !isOwnerOrAdmin) {
    return res.status(404).json({ error: 'Chapter not found.' });
  }

  const allChapters = sqlite
    .prepare('SELECT id, chapter_number, title, publish_status, scheduled_for FROM manga_chapters WHERE series_id = ? ORDER BY chapter_number ASC, created_at ASC')
    .all(series.id) as Array<Record<string, any>>;

  const orderedChapters = allChapters.filter((c) => isOwnerOrAdmin || isChapterPubliclyVisible(c, nowIso));
  const publicOrdered = allChapters.filter((c) => isChapterPubliclyVisible(c, nowIso));
  const publicIdx = publicOrdered.findIndex((c) => c.id === chapter.id);
  const freePreviewCount =
    series.free_preview_chapters !== undefined && series.free_preview_chapters !== null
      ? Number(series.free_preview_chapters)
      : 1;
  const unlocked = hasSeriesUnlock(series, req.currentUser?.uid, req.currentUser?.role);

  if (series.pricing_type === 'paid' && !unlocked && !isOwnerOrAdmin && publicIdx >= freePreviewCount) {
    return res.status(402).json({
      error: 'Unlock this paid series to read full chapters.',
      locked: true,
      series: mapSeriesRow(series, req.currentUser?.uid, req.currentUser?.role),
    });
  }

  if (visible) {
    withTransaction(() => {
      sqlite.prepare('UPDATE manga_chapters SET views_count = views_count + 1 WHERE id = ?').run(chapter.id);
      sqlite.prepare('UPDATE manga_series SET views_count = views_count + 1 WHERE id = ?').run(series.id);
    });
  }

  const idx = orderedChapters.findIndex((c) => c.id === chapter.id);
  const prevChapter = idx > 0 ? orderedChapters[idx - 1] : null;
  const nextChapter = idx >= 0 && idx < orderedChapters.length - 1 ? orderedChapters[idx + 1] : null;

  const refreshedChapter = sqlite.prepare('SELECT * FROM manga_chapters WHERE id = ?').get(chapter.id) as Record<string, any>;
  const refreshedSeries = findSeries(series.id)!;

  return res.json({
    series: mapSeriesRow(refreshedSeries, req.currentUser?.uid, req.currentUser?.role),
    chapter: mapChapterRow(refreshedChapter, true, false),
    prevChapter: prevChapter
      ? { id: String(prevChapter.id), chapterNumber: Number(prevChapter.chapter_number), title: String(prevChapter.title) }
      : null,
    nextChapter: nextChapter
      ? { id: String(nextChapter.id), chapterNumber: Number(nextChapter.chapter_number), title: String(nextChapter.title) }
      : null,
  });
});

const unlockSeriesSchema = z.object({
  paymentMethodId: z.string().trim().max(100).optional(),
  googlePayReceipt: z
    .object({
      paymentNetwork: z.string().trim().max(40).optional().default('CARD'),
      paymentLast4: z.string().trim().max(16).optional().default(''),
      paymentReference: z.string().trim().min(3).max(160),
    })
    .optional(),
});

mangaRoutes.post('/manga/:idOrSlug/unlock', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) {
    return res.status(404).json({ error: 'Series not found.' });
  }

  const u = req.currentUser!;
  if (u.is_suspended) {
    return res.status(403).json({ error: 'Account is suspended from purchases.' });
  }
  if (series.pricing_type !== 'paid' || Number(series.price_cents || 0) <= 0) {
    return res.status(400).json({ error: 'This series is already free to read.' });
  }
  if (series.author_uid === u.uid) {
    return res.json({
      unlocked: true,
      alreadyUnlocked: true,
      series: mapSeriesRow(series, u.uid, u.role),
    });
  }

  const existingUnlock = sqlite
    .prepare('SELECT * FROM manga_series_unlocks WHERE series_id = ? AND user_uid = ?')
    .get(series.id, u.uid) as Record<string, any> | undefined;
  if (existingUnlock) {
    return res.json({
      unlocked: true,
      alreadyUnlocked: true,
      series: mapSeriesRow(series, u.uid, u.role),
    });
  }

  const parsed = unlockSeriesSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid unlock payment details.' });
  }

  try {
    const currency = (CURRENCIES.includes(series.currency) ? series.currency : 'USD') as MangaCurrency;
    const amountCents = Number(series.price_cents || 0);
    const now = new Date().toISOString();

    const result = withTransaction(() => {
      const transaction = chargeAmountTx({
        userUid: u.uid,
        purpose: 'manga_series_unlock',
        tier: 'series_unlock',
        amountCents,
        currency,
        targetId: String(series.id),
        description: `Paid Manga Unlock: ${series.title}`,
        paymentMethodId: parsed.data.paymentMethodId,
        googlePayReceipt: parsed.data.googlePayReceipt,
      });

      sqlite
        .prepare(
          `INSERT INTO manga_series_unlocks (
            id, series_id, user_uid, amount_cents, currency,
            payment_transaction_id, payment_method, payment_reference, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          newId('unl'),
          series.id,
          u.uid,
          amountCents,
          currency,
          transaction.id,
          transaction.paymentType,
          transaction.paymentReference,
          now,
        );

      return transaction;
    });

    const refreshed = findSeries(series.id)!;
    return res.status(201).json({
      unlocked: true,
      transaction: result,
      series: mapSeriesRow(refreshed, u.uid, u.role),
    });
  } catch (err: any) {
    if (err instanceof PaymentError) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(500).json({ error: err?.message || 'Unable to unlock paid series.' });
  }
});

mangaRoutes.patch('/manga/:idOrSlug/chapters/:chapterId', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const u = req.currentUser!;
  if (series.author_uid !== u.uid && u.role !== 'admin') {
    return res.status(403).json({ error: 'Only the creator can edit chapters.' });
  }

  const chapter = sqlite
    .prepare('SELECT * FROM manga_chapters WHERE id = ? AND series_id = ?')
    .get(String(req.params.chapterId || ''), series.id) as Record<string, any> | undefined;
  if (!chapter) return res.status(404).json({ error: 'Chapter not found.' });

  const parsed = updateChapterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chapter update.' });
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const nextStatus = d.publishStatus ?? chapter.publish_status ?? 'published';
  const nextScheduled =
    nextStatus === 'scheduled'
      ? (d.scheduledFor !== undefined ? d.scheduledFor : chapter.scheduled_for)
      : null;

  withTransaction(() => {
    sqlite
      .prepare(
        `UPDATE manga_chapters
         SET volume_number = ?, chapter_number = ?, title = ?, author_note = ?, publish_status = ?, scheduled_for = ?, pages_json = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        d.volumeNumber !== undefined ? d.volumeNumber : (chapter.volume_number ?? null),
        d.chapterNumber ?? chapter.chapter_number,
        d.title ?? chapter.title,
        d.authorNote ?? chapter.author_note,
        nextStatus,
        nextScheduled,
        d.pages ? JSON.stringify(d.pages) : chapter.pages_json,
        now,
        chapter.id,
      );

    refreshSeriesChapterCount(String(series.id), now);
  });

  const updated = sqlite.prepare('SELECT * FROM manga_chapters WHERE id = ?').get(chapter.id) as Record<string, any>;
  return res.json({ chapter: mapChapterRow(updated, true) });
});

mangaRoutes.delete('/manga/:idOrSlug/chapters/:chapterId', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const u = req.currentUser!;
  if (series.author_uid !== u.uid && u.role !== 'admin') {
    return res.status(403).json({ error: 'Only the creator can delete chapters.' });
  }

  const now = new Date().toISOString();
  withTransaction(() => {
    sqlite
      .prepare('DELETE FROM manga_chapters WHERE id = ? AND series_id = ?')
      .run(String(req.params.chapterId || ''), series.id);
    refreshSeriesChapterCount(String(series.id), now);
  });

  return res.status(204).send();
});

mangaRoutes.post('/manga/:idOrSlug/reviews', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review payload.' });
  }

  const u = req.currentUser!;
  const now = new Date().toISOString();
  const id = newId('rev');

  const userRow = sqlite
    .prepare('SELECT avatar_url FROM users WHERE uid = ?')
    .get(u.uid) as { avatar_url?: string } | undefined;

  sqlite
    .prepare(
      `INSERT INTO manga_reviews (
        id, series_id, user_uid, username, display_name, avatar_url, rating, body, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(series_id, user_uid) DO UPDATE SET
        username = excluded.username,
        display_name = excluded.display_name,
        avatar_url = excluded.avatar_url,
        rating = excluded.rating,
        body = excluded.body,
        updated_at = excluded.updated_at`,
    )
    .run(
      id,
      series.id,
      u.uid,
      u.username || 'reader',
      u.display_name || 'Reader',
      userRow?.avatar_url || '',
      parsed.data.rating,
      parsed.data.body || '',
      now,
      now,
    );

  const reviewRow = sqlite
    .prepare('SELECT * FROM manga_reviews WHERE series_id = ? AND user_uid = ?')
    .get(series.id, u.uid) as Record<string, any>;
  const summary = getSeriesRatingSummary(String(series.id));

  return res.status(201).json({
    review: mapReviewRow(reviewRow),
    avgRating: summary.avgRating,
    reviewsCount: summary.reviewsCount,
  });
});

mangaRoutes.delete('/manga/:idOrSlug/reviews/:reviewId', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const reviewId = String(req.params.reviewId || '').trim();
  const reviewRow = sqlite
    .prepare('SELECT * FROM manga_reviews WHERE id = ? AND series_id = ?')
    .get(reviewId, series.id) as Record<string, any> | undefined;
  if (!reviewRow) return res.status(404).json({ error: 'Review not found.' });

  if (reviewRow.user_uid !== req.currentUser!.uid && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'Only the review author or an admin can delete this review.' });
  }

  sqlite.prepare('DELETE FROM manga_reviews WHERE id = ?').run(reviewId);
  const summary = getSeriesRatingSummary(String(series.id));
  return res.json({ deleted: true, avgRating: summary.avgRating, reviewsCount: summary.reviewsCount });
});

mangaRoutes.get('/manga/:idOrSlug/chapters/:chapterId/comments', optionalAuth, (req, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const chapterId = String(req.params.chapterId || '').trim();
  const rows = sqlite
    .prepare('SELECT * FROM manga_chapter_comments WHERE series_id = ? AND chapter_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(series.id, chapterId) as Array<Record<string, any>>;

  return res.json({ comments: rows.map(mapChapterCommentRow) });
});

mangaRoutes.post('/manga/:idOrSlug/chapters/:chapterId/comments', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const chapterId = String(req.params.chapterId || '').trim();
  const chapter = sqlite
    .prepare('SELECT id FROM manga_chapters WHERE id = ? AND series_id = ?')
    .get(chapterId, series.id);
  if (!chapter) return res.status(404).json({ error: 'Chapter not found.' });

  const parsed = chapterCommentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid comment.' });
  }

  const u = req.currentUser!;
  const id = newId('mcm');
  const now = new Date().toISOString();
  const userRow = sqlite
    .prepare('SELECT avatar_url FROM users WHERE uid = ?')
    .get(u.uid) as { avatar_url?: string } | undefined;

  sqlite
    .prepare(
      `INSERT INTO manga_chapter_comments (
        id, series_id, chapter_id, user_uid, username, display_name, avatar_url, body, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      series.id,
      chapterId,
      u.uid,
      u.username || 'reader',
      u.display_name || 'Reader',
      userRow?.avatar_url || '',
      parsed.data.body,
      now,
    );

  const created = sqlite.prepare('SELECT * FROM manga_chapter_comments WHERE id = ?').get(id) as Record<string, any>;
  return res.status(201).json({ comment: mapChapterCommentRow(created) });
});

mangaRoutes.delete('/manga/:idOrSlug/chapters/:chapterId/comments/:commentId', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const commentId = String(req.params.commentId || '').trim();
  const commentRow = sqlite
    .prepare('SELECT * FROM manga_chapter_comments WHERE id = ? AND series_id = ?')
    .get(commentId, series.id) as Record<string, any> | undefined;
  if (!commentRow) return res.status(404).json({ error: 'Comment not found.' });

  const u = req.currentUser!;
  if (commentRow.user_uid !== u.uid && series.author_uid !== u.uid && u.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  sqlite.prepare('DELETE FROM manga_chapter_comments WHERE id = ?').run(commentId);
  return res.json({ deleted: true });
});

mangaRoutes.post('/manga/:idOrSlug/bookmark', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });
  const uid = req.currentUser!.uid;

  const existing = sqlite
    .prepare('SELECT 1 FROM manga_bookmarks WHERE user_uid = ? AND series_id = ?')
    .get(uid, series.id);

  let bookmarked = false;
  withTransaction(() => {
    if (existing) {
      sqlite.prepare('DELETE FROM manga_bookmarks WHERE user_uid = ? AND series_id = ?').run(uid, series.id);
      bookmarked = false;
    } else {
      sqlite
        .prepare('INSERT INTO manga_bookmarks (user_uid, series_id, created_at) VALUES (?, ?, ?)')
        .run(uid, series.id, new Date().toISOString());
      bookmarked = true;
    }
    sqlite
      .prepare(
        'UPDATE manga_series SET likes_count = (SELECT COUNT(*) FROM manga_bookmarks WHERE series_id = ?) WHERE id = ?',
      )
      .run(series.id, series.id);
  });

  const refreshed = findSeries(series.id)!;
  return res.json({
    bookmarked,
    likesCount: Number(refreshed.likes_count || 0),
  });
});

mangaRoutes.post('/manga/:idOrSlug/progress', requireAuth, (req: AuthRequest, res) => {
  const series = findSeries(String(req.params.idOrSlug || ''));
  if (!series) return res.status(404).json({ error: 'Series not found.' });

  const parsed = progressSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid reading progress payload.' });
  }

  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO manga_progress (user_uid, series_id, last_chapter_id, last_page_index, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_uid, series_id) DO UPDATE SET
         last_chapter_id = excluded.last_chapter_id,
         last_page_index = excluded.last_page_index,
         updated_at = excluded.updated_at`,
    )
    .run(req.currentUser!.uid, series.id, parsed.data.chapterId, parsed.data.pageIndex, now);

  return res.json({ ok: true, updatedAt: now });
});
