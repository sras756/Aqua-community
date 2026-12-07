import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import { safeJsonParse, sqlite, withTransaction } from '../db.ts';
import { newId } from '../helpers.ts';
import { isSafeAssetOrHttpUrl } from '../../src/shared/validators.ts';
import type {
  MangaChapter,
  MangaFormat,
  MangaReadingMode,
  MangaSeries,
  MangaSeriesStatus,
} from '../../src/shared/types.ts';

export const mangaRoutes = Router();

const MANGA_FORMATS = ['Manga', 'Manhwa', 'Manhua', 'Webtoon', 'One-Shot'] as const;
const READING_MODES = ['vertical', 'rtl', 'ltr'] as const;
const SERIES_STATUSES = ['Ongoing', 'Completed', 'Hiatus'] as const;

const safeImageUrl = z
  .string()
  .trim()
  .max(600)
  .refine((val) => val === '' || isSafeAssetOrHttpUrl(val), 'Must be an uploaded image or valid http(s) URL.');

const createSeriesSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(140),
  format: z.enum(MANGA_FORMATS),
  readingMode: z.enum(READING_MODES).default('vertical'),
  status: z.enum(SERIES_STATUSES).default('Ongoing'),
  genres: z.array(z.string().trim().min(1).max(32)).max(6).default([]),
  synopsis: z.string().trim().min(10, 'Synopsis must be at least 10 characters.').max(2500),
  coverUrl: safeImageUrl.optional().default(''),
  isMature: z.boolean().optional().default(false),
  authorUsername: z.string().trim().max(40).optional(),
  authorDisplayName: z.string().trim().max(60).optional(),
  authorAvatarUrl: safeImageUrl.optional(),
});

const updateSeriesSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  format: z.enum(MANGA_FORMATS).optional(),
  readingMode: z.enum(READING_MODES).optional(),
  status: z.enum(SERIES_STATUSES).optional(),
  genres: z.array(z.string().trim().min(1).max(32)).max(6).optional(),
  synopsis: z.string().trim().min(10).max(2500).optional(),
  coverUrl: safeImageUrl.optional(),
  isMature: z.boolean().optional(),
});

const createChapterSchema = z.object({
  chapterNumber: z.number().min(0).max(10000),
  title: z.string().trim().min(1, 'Chapter title is required.').max(140),
  authorNote: z.string().trim().max(1500).optional().default(''),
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
  chapterNumber: z.number().min(0).max(10000).optional(),
  title: z.string().trim().min(1).max(140).optional(),
  authorNote: z.string().trim().max(1500).optional(),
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

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = newId('').slice(0, 6);
  return `${base || 'series'}-${suffix}`;
}

function mapSeriesRow(row: Record<string, any>, viewerUid?: string): MangaSeries {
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

  return {
    id: String(row.id),
    slug: String(row.slug),
    authorUid: String(row.author_uid),
    authorUsername: String(row.author_username),
    authorDisplayName: String(row.author_display_name),
    authorAvatarUrl: String(row.author_avatar_url || ''),
    title: String(row.title),
    format: row.format as MangaFormat,
    readingMode: (row.reading_mode || 'vertical') as MangaReadingMode,
    status: (row.status || 'Ongoing') as MangaSeriesStatus,
    genres: safeJsonParse<string[]>(row.genres_json, []),
    synopsis: String(row.synopsis || ''),
    coverUrl: String(row.cover_url || ''),
    isMature: Boolean(row.is_mature),
    viewsCount: Number(row.views_count || 0),
    likesCount: Number(row.likes_count || 0),
    chaptersCount: Number(row.chapters_count || 0),
    isBookmarked,
    lastChapterId,
    lastPageIndex,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapChapterRow(row: Record<string, any>, includePages = true): MangaChapter {
  const pages = safeJsonParse<string[]>(row.pages_json, []);
  return {
    id: String(row.id),
    seriesId: String(row.series_id),
    chapterNumber: Number(row.chapter_number),
    title: String(row.title),
    authorNote: String(row.author_note || ''),
    pages: includePages ? pages : [],
    pageCount: pages.length,
    viewsCount: Number(row.views_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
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

  let series = rows.map((row) => mapSeriesRow(row, req.currentUser?.uid));

  if (genre) {
    series = series.filter((s) => s.genres.some((g) => g.toLowerCase() === genre));
  }
  if (q) {
    series = series.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.synopsis.toLowerCase().includes(q) ||
        s.authorUsername.toLowerCase().includes(q) ||
        s.authorDisplayName.toLowerCase().includes(q) ||
        s.genres.some((g) => g.toLowerCase().includes(q)),
    );
  }

  return res.json({ series });
});

mangaRoutes.get('/manga/:idOrSlug', optionalAuth, (req: AuthRequest, res) => {
  const row = findSeries(String(req.params.idOrSlug || ''));
  if (!row) {
    return res.status(404).json({ error: 'Series not found.' });
  }

  const chapters = (
    sqlite
      .prepare('SELECT * FROM manga_chapters WHERE series_id = ? ORDER BY chapter_number ASC, created_at ASC')
      .all(row.id) as Array<Record<string, any>>
  ).map((c) => mapChapterRow(c, false));

  return res.json({
    series: mapSeriesRow(row, req.currentUser?.uid),
    chapters,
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

  sqlite
    .prepare(
      `INSERT INTO manga_series (
        id, slug, author_uid, author_username, author_display_name, author_avatar_url,
        title, format, reading_mode, status, genres_json, synopsis, cover_url, is_mature,
        views_count, likes_count, chapters_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
    )
    .run(
      id,
      slug,
      u.uid,
      authorUsername,
      authorDisplayName,
      authorAvatarUrl,
      d.title,
      d.format,
      d.readingMode,
      d.status,
      JSON.stringify(d.genres),
      d.synopsis,
      d.coverUrl || '',
      d.isMature ? 1 : 0,
      now,
      now,
    );

  const created = findSeries(id)!;
  return res.status(201).json({ series: mapSeriesRow(created, u.uid) });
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
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE manga_series
       SET title = ?, format = ?, reading_mode = ?, status = ?, genres_json = ?,
           synopsis = ?, cover_url = ?, is_mature = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      d.title ?? existing.title,
      d.format ?? existing.format,
      d.readingMode ?? existing.reading_mode,
      d.status ?? existing.status,
      d.genres ? JSON.stringify(d.genres) : existing.genres_json,
      d.synopsis ?? existing.synopsis,
      d.coverUrl !== undefined ? d.coverUrl : existing.cover_url,
      d.isMature !== undefined ? (d.isMature ? 1 : 0) : existing.is_mature,
      now,
      existing.id,
    );

  const updated = findSeries(existing.id)!;
  return res.json({ series: mapSeriesRow(updated, u.uid) });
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

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO manga_chapters (id, series_id, chapter_number, title, author_note, pages_json, views_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(
        chapterId,
        series.id,
        d.chapterNumber,
        d.title,
        d.authorNote || '',
        JSON.stringify(d.pages),
        now,
        now,
      );

    sqlite
      .prepare(
        `UPDATE manga_series
         SET chapters_count = (SELECT COUNT(*) FROM manga_chapters WHERE series_id = ?),
             updated_at = ?
         WHERE id = ?`,
      )
      .run(series.id, now, series.id);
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

  withTransaction(() => {
    sqlite.prepare('UPDATE manga_chapters SET views_count = views_count + 1 WHERE id = ?').run(chapter.id);
    sqlite.prepare('UPDATE manga_series SET views_count = views_count + 1 WHERE id = ?').run(series.id);
  });

  const orderedChapters = sqlite
    .prepare('SELECT id, chapter_number, title FROM manga_chapters WHERE series_id = ? ORDER BY chapter_number ASC, created_at ASC')
    .all(series.id) as Array<{ id: string; chapter_number: number; title: string }>;

  const idx = orderedChapters.findIndex((c) => c.id === chapter.id);
  const prevChapter = idx > 0 ? orderedChapters[idx - 1] : null;
  const nextChapter = idx >= 0 && idx < orderedChapters.length - 1 ? orderedChapters[idx + 1] : null;

  const refreshedChapter = sqlite.prepare('SELECT * FROM manga_chapters WHERE id = ?').get(chapter.id) as Record<string, any>;
  const refreshedSeries = findSeries(series.id)!;

  return res.json({
    series: mapSeriesRow(refreshedSeries, req.currentUser?.uid),
    chapter: mapChapterRow(refreshedChapter, true),
    prevChapter: prevChapter
      ? { id: prevChapter.id, chapterNumber: Number(prevChapter.chapter_number), title: prevChapter.title }
      : null,
    nextChapter: nextChapter
      ? { id: nextChapter.id, chapterNumber: Number(nextChapter.chapter_number), title: nextChapter.title }
      : null,
  });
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
  sqlite
    .prepare(
      `UPDATE manga_chapters
       SET chapter_number = ?, title = ?, author_note = ?, pages_json = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      d.chapterNumber ?? chapter.chapter_number,
      d.title ?? chapter.title,
      d.authorNote ?? chapter.author_note,
      d.pages ? JSON.stringify(d.pages) : chapter.pages_json,
      now,
      chapter.id,
    );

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

  withTransaction(() => {
    sqlite
      .prepare('DELETE FROM manga_chapters WHERE id = ? AND series_id = ?')
      .run(String(req.params.chapterId || ''), series.id);
    sqlite
      .prepare(
        `UPDATE manga_series
         SET chapters_count = (SELECT COUNT(*) FROM manga_chapters WHERE series_id = ?),
             updated_at = ?
         WHERE id = ?`,
      )
      .run(series.id, new Date().toISOString(), series.id);
  });

  return res.status(204).send();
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
