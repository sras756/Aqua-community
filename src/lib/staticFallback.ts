import { auth } from './firebase';
import {
  getOrCreateCurrentUser,
  getPublicSystemMeFromFirestore,
  getPublicUserFeedFromFirestore,
  listPublicDirectoryFromFirestore,
} from './firestoreDb';
import type {
  AdPlacementDivision,
  MangaChapter,
  MangaSeries,
  NewsletterSubscription,
  NewsletterTopic,
  SponsoredAdPost,
  SponsoredAdStatus,
  TrendingTopicItem,
} from '../shared/types';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';

export class StaticFallbackError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const NEWSLETTER_KEY = 'aqua_newsletter_subscriptions_v1';
const MANGA_STORE_KEY = 'aqua_manga_studio_v1';
const ADS_STORE_KEY = 'aqua_sponsored_ads_v1';
const PSI_CACHE_KEY = 'aqua_pagespeed_cache_v1';
const PSI_FRESH_TTL_MS = 6 * 60 * 60 * 1000;

interface LocalMangaStore {
  series: MangaSeries[];
  chapters: MangaChapter[];
  bookmarks: Record<string, string[]>;
  progress: Record<string, Record<string, { chapterId: string; pageIndex: number }>>;
}

interface LocalAdsStore {
  ads: SponsoredAdPost[];
  likes: Record<string, string[]>;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in restricted storage modes
  }
}

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${base || 'series'}-${rand}`;
}

function readMangaStore(): LocalMangaStore {
  return readJsonStorage<LocalMangaStore>(MANGA_STORE_KEY, {
    series: [],
    chapters: [],
    bookmarks: {},
    progress: {},
  });
}

function writeMangaStore(store: LocalMangaStore): void {
  writeJsonStorage(MANGA_STORE_KEY, store);
}

function readAdsStore(): LocalAdsStore {
  return readJsonStorage<LocalAdsStore>(ADS_STORE_KEY, {
    ads: [],
    likes: {},
  });
}

function writeAdsStore(store: LocalAdsStore): void {
  writeJsonStorage(ADS_STORE_KEY, store);
}

function parseBodyObject(body: RequestInit['body']): Record<string, any> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, any>;
    } catch {
      return {};
    }
  }
  return typeof body === 'object' ? (body as Record<string, any>) : {};
}

function computeTrendingTopicsFromPosts(posts: Array<Record<string, any>>): TrendingTopicItem[] {
  const counts = new Map<
    string,
    {
      label: string;
      keyword: string;
      division: 'entertainment' | 'technology' | 'general';
      count: number;
      scoreSum: number;
      samples: string[];
    }
  >();

  const bump = (
    rawKey: string,
    keyword: string,
    division: 'entertainment' | 'technology' | 'general',
    postTitle: string,
    score: number,
  ) => {
    const clean = rawKey.trim();
    if (!clean || clean.length < 2) return;
    const norm = clean.toLowerCase();
    const prev = counts.get(norm) || {
      label: clean.replace(/^#+/, ''),
      keyword: keyword.trim() || clean.replace(/^#+/, ''),
      division,
      count: 0,
      scoreSum: 0,
      samples: [],
    };
    prev.count += 1;
    prev.scoreSum += Number(score) || 0;
    if (prev.samples.length < 2 && postTitle) {
      prev.samples.push(postTitle.slice(0, 60));
    }
    counts.set(norm, prev);
  };

  for (const p of posts) {
    const title = String(p.title || '');
    const category = String(p.category || '');
    const flair = String(p.flair || '');
    const div =
      p.division === 'entertainment' || p.division === 'technology' ? p.division : 'general';
    const score = Number(p.score || 0);

    if (category) bump(category, category, div, title, score);
    if (flair && flair.toLowerCase() !== category.toLowerCase()) bump(flair, flair, div, title, score);

    const text = `${title} ${String(p.body || '')}`;
    const hashtags = text.match(/#[a-zA-Z][a-zA-Z0-9_-]{1,24}/g) || [];
    for (const tag of hashtags.slice(0, 3)) {
      bump(tag.slice(1), tag.slice(1), div, title, score);
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || b.scoreSum - a.scoreSum)
    .slice(0, 6)
    .map((entry) => ({
      tag: entry.label,
      keyword: entry.keyword,
      division: entry.division,
      mentions: entry.count,
      summary:
        entry.samples.length > 0
          ? `Active in: ${entry.samples.join(' · ')}`
          : `Mentioned across ${entry.count} recent posts.`,
    }));
}

async function runBrowserPageSpeed(body: Record<string, any>) {
  const rawUrl = String(body.url || '').trim();
  const strategy = body.strategy === 'desktop' ? 'desktop' : 'mobile';
  const forceRefresh = Boolean(body.forceRefresh);

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    throw new StaticFallbackError('Enter a valid URL starting with https:// or http://', 400);
  }

  const targetUrl = parsedUrl.toString();
  const cacheKey = `${strategy}:${targetUrl}`;
  const cacheMap = readJsonStorage<Record<string, { fetchedAt: string; payload: any }>>(
    PSI_CACHE_KEY,
    {},
  );
  const cachedEntry = cacheMap[cacheKey];
  const ageMs = cachedEntry
    ? Date.now() - Date.parse(cachedEntry.fetchedAt)
    : Number.POSITIVE_INFINITY;

  if (!forceRefresh && cachedEntry && ageMs < PSI_FRESH_TTL_MS) {
    return {
      ...cachedEntry.payload,
      mode: 'pagespeed',
      cached: true,
      cachedAt: cachedEntry.fetchedAt,
    };
  }

  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('strategy', strategy);
  endpoint.searchParams.append('category', 'performance');
  endpoint.searchParams.append('category', 'accessibility');
  endpoint.searchParams.append('category', 'best-practices');
  endpoint.searchParams.append('category', 'seo');

  const res = await fetch(endpoint.toString());
  const data = (await res.json().catch(() => null)) as any;

  if (!res.ok) {
    const msg = String(data?.error?.message || `Google PageSpeed API returned ${res.status}.`);
    const isQuota =
      res.status === 429 ||
      msg.toLowerCase().includes('quota exceeded') ||
      msg.toLowerCase().includes('queries per day');
    if (isQuota && cachedEntry) {
      return {
        ...cachedEntry.payload,
        mode: 'pagespeed',
        cached: true,
        staleFallback: true,
        cachedAt: cachedEntry.fetchedAt,
        quotaFallbackReason:
          'Google PageSpeed shared daily quota was reached; showing the last cached Lighthouse report.',
      };
    }
    if (isQuota) {
      throw new StaticFallbackError(
        'Google PageSpeed Insights shared daily quota was reached on this static site. Connect the Aqua backend server (VITE_API_BASE_URL) to use the automatic Live Server HTTP & SEO Probe fallback.',
        429,
      );
    }
    throw new StaticFallbackError(msg, res.status);
  }

  const lr = data?.lighthouseResult;
  if (!lr) {
    throw new StaticFallbackError('Incomplete Lighthouse report returned by Google PageSpeed.', 502);
  }

  const cats = lr.categories || {};
  const toScore = (c: any) => (typeof c?.score === 'number' ? Math.round(c.score * 100) : null);
  const audits = lr.audits || {};
  const pickVital = (id: string, label: string) => {
    const a = audits[id];
    if (!a) return null;
    return {
      id,
      label,
      displayValue: String(a.displayValue || '—'),
      score: typeof a.score === 'number' ? Math.round(a.score * 100) : null,
    };
  };

  const resultPayload = {
    mode: 'pagespeed',
    cached: false,
    finalUrl: String(lr.finalDisplayedUrl || lr.finalUrl || data.id || targetUrl),
    strategy,
    fetchTime: String(lr.fetchTime || new Date().toISOString()),
    lighthouseVersion: String(lr.lighthouseVersion || ''),
    scores: {
      performance: toScore(cats.performance),
      accessibility: toScore(cats.accessibility),
      bestPractices: toScore(cats['best-practices']),
      seo: toScore(cats.seo),
    },
    vitals: [
      pickVital('largest-contentful-paint', 'Largest Contentful Paint (LCP)'),
      pickVital('first-contentful-paint', 'First Contentful Paint (FCP)'),
      pickVital('cumulative-layout-shift', 'Cumulative Layout Shift (CLS)'),
      pickVital('total-blocking-time', 'Total Blocking Time (TBT)'),
      pickVital('speed-index', 'Speed Index'),
      pickVital('interactive', 'Time to Interactive'),
    ].filter(Boolean),
    opportunities: Object.values(audits)
      .filter(
        (a: any) =>
          a &&
          typeof a.score === 'number' &&
          a.score < 0.9 &&
          (a.details?.type === 'opportunity' || a.displayValue) &&
          a.title,
      )
      .sort((a: any, b: any) => (a.score ?? 1) - (b.score ?? 1))
      .slice(0, 6)
      .map((a: any) => ({
        id: String(a.id || ''),
        title: String(a.title || ''),
        displayValue: String(a.displayValue || ''),
        score: typeof a.score === 'number' ? Math.round(a.score * 100) : null,
      })),
  };

  cacheMap[cacheKey] = { fetchedAt: new Date().toISOString(), payload: resultPayload };
  writeJsonStorage(PSI_CACHE_KEY, cacheMap);
  return resultPayload;
}

async function runBrowserOsvQuery(body: Record<string, any>) {
  const ecosystem = String(body.ecosystem || 'npm');
  const packageName = String(body.packageName || '').trim();
  const version = String(body.version || '').trim();
  if (!packageName) {
    throw new StaticFallbackError('Enter a package name.', 400);
  }
  const payload: Record<string, unknown> = {
    package: { name: packageName, ecosystem },
  };
  if (version) payload.version = version;

  const osvRes = await fetch('https://api.osv.dev/v1/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await osvRes.json().catch(() => null)) as any;
  if (!osvRes.ok) {
    throw new StaticFallbackError(data?.message || `OSV API error (${osvRes.status})`, osvRes.status);
  }

  const rawVulns: any[] = Array.isArray(data?.vulns) ? data.vulns : [];
  const vulnerabilities = rawVulns.slice(0, 20).map((v) => {
    const fixedVersions = new Set<string>();
    if (Array.isArray(v.affected)) {
      for (const aff of v.affected) {
        if (Array.isArray(aff?.ranges)) {
          for (const rng of aff.ranges) {
            if (Array.isArray(rng?.events)) {
              for (const ev of rng.events) {
                if (ev?.fixed) fixedVersions.add(String(ev.fixed));
              }
            }
          }
        }
      }
    }
    const sevEntries = Array.isArray(v.severity) ? v.severity : [];
    const severity =
      (v.database_specific?.severity ? String(v.database_specific.severity) : '') ||
      (sevEntries[0]?.type ? `${sevEntries[0].type}: ${sevEntries[0].score}` : '');
    return {
      id: String(v.id || ''),
      aliases: Array.isArray(v.aliases) ? v.aliases.slice(0, 4).map(String) : [],
      summary: String(v.summary || v.details || 'Security advisory').slice(0, 260),
      severity,
      published: String(v.published || ''),
      modified: String(v.modified || ''),
      fixedVersions: Array.from(fixedVersions).slice(0, 6),
      advisoryUrl: `https://osv.dev/vulnerability/${encodeURIComponent(String(v.id || ''))}`,
    };
  });

  return {
    ecosystem,
    packageName,
    version: version || null,
    totalFound: rawVulns.length,
    vulnerabilities,
    checkedAt: new Date().toISOString(),
  };
}

export async function handleStaticFallback(
  pathWithQuery: string,
  options: RequestInit = {},
): Promise<unknown> {
  const method = (options.method || 'GET').toUpperCase();
  const [rawPath, queryStr = ''] = pathWithQuery.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(queryStr);
  const body = parseBodyObject(options.body);
  const currentUid = auth.currentUser?.uid || '';

  // Newsletter (localStorage fallback on static sites without Express)
  if (path === '/api/newsletter/status' && method === 'GET') {
    const email = (params.get('email') || auth.currentUser?.email || '').trim().toLowerCase();
    const map = readJsonStorage<Record<string, NewsletterSubscription>>(NEWSLETTER_KEY, {});
    return { subscription: email ? map[email] || null : null };
  }

  if (path === '/api/newsletter/subscribe' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new StaticFallbackError('Enter a valid email address.', 400);
    }
    const topics = (Array.isArray(body.topics) ? body.topics : ['community']).filter(
      (t): t is NewsletterTopic => t === 'community' || t === 'developer' || t === 'manga',
    );
    const frequency =
      body.frequency === 'daily' || body.frequency === 'releases' ? body.frequency : 'weekly';
    const map = readJsonStorage<Record<string, NewsletterSubscription>>(NEWSLETTER_KEY, {});
    const existing = map[email];
    const now = new Date().toISOString();
    const subscription: NewsletterSubscription = {
      id: existing?.id || `nl_${Date.now().toString(36)}`,
      email,
      topics: topics.length > 0 ? topics : ['community'],
      frequency,
      status: 'active',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    map[email] = subscription;
    writeJsonStorage(NEWSLETTER_KEY, map);
    return {
      subscription,
      reactivated: Boolean(existing && existing.status === 'unsubscribed'),
    };
  }

  if (path === '/api/newsletter/unsubscribe' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const map = readJsonStorage<Record<string, NewsletterSubscription>>(NEWSLETTER_KEY, {});
    const existing = map[email];
    if (!existing) {
      throw new StaticFallbackError('Subscription not found for that email.', 404);
    }
    existing.status = 'unsubscribed';
    existing.updatedAt = new Date().toISOString();
    map[email] = existing;
    writeJsonStorage(NEWSLETTER_KEY, map);
    return { subscription: existing };
  }

  // Public System (backed by Firestore users + usersPrivate)
  if (path === '/api/public-system/me' && method === 'GET') {
    return getPublicSystemMeFromFirestore();
  }
  if (path === '/api/public-system/me' && method === 'PUT') {
    return {
      settings: {
        uid: currentUid,
        username: String(body.username || ''),
        displayName: String(body.displayName || ''),
        avatarUrl: String(body.avatarUrl || ''),
        creatorFocus: body.creatorFocus || 'member',
        publicHeadline: String(body.publicHeadline || ''),
        showInDirectory: body.showInDirectory !== false,
        showWatchlists: body.showWatchlists !== false,
        showMangaWorks: body.showMangaWorks !== false,
        showShowcaseProjects: body.showShowcaseProjects !== false,
        showReputation: body.showReputation !== false,
        allowSearchIndexing: body.allowSearchIndexing !== false,
        updatedAt: new Date().toISOString(),
      },
    };
  }
  if (path === '/api/public-system/directory' && method === 'GET') {
    return listPublicDirectoryFromFirestore(params);
  }
  let m = path.match(/^\/api\/public-system\/user\/([^/]+)$/);
  if (m && method === 'GET') {
    return getPublicUserFeedFromFirestore(decodeURIComponent(m[1]));
  }

  // Manga Library & Studio (browser storage fallback when backend server is not attached)
  if (path === '/api/manga' && method === 'GET') {
    const store = readMangaStore();
    const format = params.get('format') || '';
    const status = params.get('status') || '';
    const authorUid = params.get('authorUid') || '';
    const bookmarked = params.get('bookmarked') === '1';
    const q = (params.get('q') || '').trim().toLowerCase();
    const sort = params.get('sort') || 'recent';
    const userBookmarks = new Set(currentUid ? store.bookmarks[currentUid] || [] : []);
    const userProgress = currentUid ? store.progress[currentUid] || {} : {};

    let list = store.series.map((s) => ({
      ...s,
      isBookmarked: userBookmarks.has(s.id),
      lastChapterId: userProgress[s.id]?.chapterId || null,
      lastPageIndex: userProgress[s.id]?.pageIndex || 0,
    }));

    if (format && format !== 'All') list = list.filter((s) => s.format === format);
    if (status && status !== 'All') list = list.filter((s) => s.status === status);
    if (authorUid) list = list.filter((s) => s.authorUid === authorUid);
    if (bookmarked) list = list.filter((s) => s.isBookmarked);
    if (q) {
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.synopsis.toLowerCase().includes(q) ||
          s.genres.some((g) => g.toLowerCase().includes(q)),
      );
    }
    if (sort === 'popular') {
      list.sort((a, b) => b.viewsCount - a.viewsCount || b.likesCount - a.likesCount);
    } else if (sort === 'liked') {
      list.sort((a, b) => b.likesCount - a.likesCount);
    } else {
      list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    }
    return { series: list, staticMode: true };
  }

  if (path === '/api/manga' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const store = readMangaStore();
    const now = new Date().toISOString();
    const title = String(body.title || '').trim();
    if (title.length < 2) throw new StaticFallbackError('Series title must be at least 2 characters.', 400);
    const series: MangaSeries = {
      id: `mng_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      slug: slugifyTitle(title),
      authorUid: user.uid,
      authorUsername: user.username || 'creator',
      authorDisplayName: user.displayName,
      authorAvatarUrl: user.avatarUrl || '',
      title,
      format: body.format || 'Manga',
      readingMode: body.readingMode || 'vertical',
      status: body.status || 'Ongoing',
      genres: Array.isArray(body.genres) ? body.genres.map(String).slice(0, 8) : [],
      synopsis: String(body.synopsis || '').trim(),
      coverUrl: String(body.coverUrl || '').trim(),
      isMature: Boolean(body.isMature),
      viewsCount: 0,
      likesCount: 0,
      chaptersCount: 0,
      isBookmarked: false,
      lastChapterId: null,
      lastPageIndex: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.series.unshift(series);
    writeMangaStore(store);
    return { series };
  }

  m = path.match(/^\/api\/manga\/([^/]+)$/);
  if (m) {
    const key = decodeURIComponent(m[1]);
    const store = readMangaStore();
    const idx = store.series.findIndex((s) => s.id === key || s.slug === key);
    if (idx === -1) throw new StaticFallbackError('Manga series not found.', 404);
    const series = store.series[idx];
    if (method === 'GET') {
      const chapters = store.chapters
        .filter((c) => c.seriesId === series.id)
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      const userBookmarks = new Set(currentUid ? store.bookmarks[currentUid] || [] : []);
      const prog = currentUid ? store.progress[currentUid]?.[series.id] : undefined;
      return {
        series: {
          ...series,
          isBookmarked: userBookmarks.has(series.id),
          lastChapterId: prog?.chapterId || null,
          lastPageIndex: prog?.pageIndex || 0,
        },
        chapters,
        staticMode: true,
      };
    }
    if (method === 'PATCH') {
      if (!currentUid || series.authorUid !== currentUid) {
        throw new StaticFallbackError('Only the series creator can edit it.', 403);
      }
      const updated: MangaSeries = {
        ...series,
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.format !== undefined ? { format: body.format } : {}),
        ...(body.readingMode !== undefined ? { readingMode: body.readingMode } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(Array.isArray(body.genres) ? { genres: body.genres.map(String) } : {}),
        ...(body.synopsis !== undefined ? { synopsis: String(body.synopsis) } : {}),
        ...(body.coverUrl !== undefined ? { coverUrl: String(body.coverUrl) } : {}),
        ...(body.isMature !== undefined ? { isMature: Boolean(body.isMature) } : {}),
        updatedAt: new Date().toISOString(),
      };
      store.series[idx] = updated;
      writeMangaStore(store);
      return { series: updated };
    }
    if (method === 'DELETE') {
      if (!currentUid || series.authorUid !== currentUid) {
        throw new StaticFallbackError('Only the series creator can delete it.', 403);
      }
      store.series.splice(idx, 1);
      store.chapters = store.chapters.filter((c) => c.seriesId !== series.id);
      writeMangaStore(store);
      return { deleted: true };
    }
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters$/);
  if (m && method === 'POST') {
    const key = decodeURIComponent(m[1]);
    const store = readMangaStore();
    const sIdx = store.series.findIndex((s) => s.id === key || s.slug === key);
    if (sIdx === -1) throw new StaticFallbackError('Series not found.', 404);
    const series = store.series[sIdx];
    if (!currentUid || series.authorUid !== currentUid) {
      throw new StaticFallbackError('Only the series creator can add chapters.', 403);
    }
    const pages = Array.isArray(body.pages) ? body.pages.map(String).filter(Boolean) : [];
    if (pages.length === 0) throw new StaticFallbackError('Add at least one page image URL.', 400);
    const now = new Date().toISOString();
    const chapter: MangaChapter = {
      id: `ch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      seriesId: series.id,
      chapterNumber: Number(body.chapterNumber) || 1,
      title: String(body.title || `Chapter ${body.chapterNumber || 1}`).trim(),
      authorNote: String(body.authorNote || '').trim(),
      pages,
      pageCount: pages.length,
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.chapters.push(chapter);
    series.chaptersCount = store.chapters.filter((c) => c.seriesId === series.id).length;
    series.updatedAt = now;
    store.series[sIdx] = series;
    writeMangaStore(store);
    return { chapter };
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters\/([^/]+)$/);
  if (m) {
    const seriesKey = decodeURIComponent(m[1]);
    const chapterId = decodeURIComponent(m[2]);
    const store = readMangaStore();
    const sIdx = store.series.findIndex((s) => s.id === seriesKey || s.slug === seriesKey);
    if (sIdx === -1) throw new StaticFallbackError('Series not found.', 404);
    const series = store.series[sIdx];
    const cIdx = store.chapters.findIndex((c) => c.seriesId === series.id && c.id === chapterId);
    if (cIdx === -1) throw new StaticFallbackError('Chapter not found.', 404);

    if (method === 'GET') {
      store.chapters[cIdx].viewsCount += 1;
      store.series[sIdx].viewsCount += 1;
      writeMangaStore(store);
      const allChapters = store.chapters
        .filter((c) => c.seriesId === series.id)
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      return {
        series: store.series[sIdx],
        chapter: store.chapters[cIdx],
        chapters: allChapters.map((c) => ({
          id: c.id,
          chapterNumber: c.chapterNumber,
          title: c.title,
        })),
      };
    }
    if (method === 'PATCH') {
      if (!currentUid || series.authorUid !== currentUid) {
        throw new StaticFallbackError('Only the series creator can edit chapters.', 403);
      }
      const prev = store.chapters[cIdx];
      const pages = Array.isArray(body.pages) ? body.pages.map(String).filter(Boolean) : prev.pages;
      store.chapters[cIdx] = {
        ...prev,
        ...(body.chapterNumber !== undefined ? { chapterNumber: Number(body.chapterNumber) } : {}),
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.authorNote !== undefined ? { authorNote: String(body.authorNote) } : {}),
        pages,
        pageCount: pages.length,
        updatedAt: new Date().toISOString(),
      };
      writeMangaStore(store);
      return { chapter: store.chapters[cIdx] };
    }
    if (method === 'DELETE') {
      if (!currentUid || series.authorUid !== currentUid) {
        throw new StaticFallbackError('Only the series creator can delete chapters.', 403);
      }
      store.chapters.splice(cIdx, 1);
      store.series[sIdx].chaptersCount = store.chapters.filter((c) => c.seriesId === series.id).length;
      writeMangaStore(store);
      return { deleted: true };
    }
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/bookmark$/);
  if (m && method === 'POST') {
    if (!currentUid) throw new StaticFallbackError('Sign in to bookmark series.', 401);
    const key = decodeURIComponent(m[1]);
    const store = readMangaStore();
    const sIdx = store.series.findIndex((s) => s.id === key || s.slug === key);
    if (sIdx === -1) throw new StaticFallbackError('Series not found.', 404);
    const series = store.series[sIdx];
    const list = new Set(store.bookmarks[currentUid] || []);
    let bookmarked = false;
    if (list.has(series.id)) {
      list.delete(series.id);
      series.likesCount = Math.max(0, series.likesCount - 1);
    } else {
      list.add(series.id);
      series.likesCount += 1;
      bookmarked = true;
    }
    store.bookmarks[currentUid] = Array.from(list);
    store.series[sIdx] = series;
    writeMangaStore(store);
    return { bookmarked, likesCount: series.likesCount };
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/progress$/);
  if (m && method === 'POST') {
    if (!currentUid) return { ok: true };
    const key = decodeURIComponent(m[1]);
    const store = readMangaStore();
    const series = store.series.find((s) => s.id === key || s.slug === key);
    if (!series) return { ok: true };
    if (!store.progress[currentUid]) store.progress[currentUid] = {};
    store.progress[currentUid][series.id] = {
      chapterId: String(body.chapterId || ''),
      pageIndex: Number(body.pageIndex || 0),
    };
    writeMangaStore(store);
    return { ok: true };
  }

  // Home Trending Topics (real computed topic counts from loaded Firestore posts)
  if (path === '/api/ai/trending-topics' && method === 'POST') {
    const posts = Array.isArray(body.posts) ? body.posts : [];
    return {
      topics: computeTrendingTopicsFromPosts(posts),
      analyzedCount: posts.length,
      generatedAt: new Date().toISOString(),
    };
  }

  if (path === '/api/ai/semantic-search/stats' && method === 'GET') {
    return {
      indexStats: {
        totalDocuments: 0,
        indexedCollections: [],
      },
    };
  }

  // Newspaper / Google News Widget
  if (path === '/api/newspaper' && method === 'GET') {
    return {
      articles: [],
      provider: 'static-unavailable',
      fetchedAt: new Date().toISOString(),
      error:
        'Live Google News Wire requires the Aqua backend server (VITE_API_BASE_URL). Community dispatches & releases below remain live via Firestore.',
    };
  }

  // GitHub Showcase OAuth Status
  if (path === '/api/github/status' && method === 'GET') {
    return {
      configured: false,
      connected: false,
      user: null,
      callbackUrl: '',
      staticMode: true,
    };
  }

  // Dev Toolkit (CORS-enabled Google PageSpeed & Google OSV work directly in browser!)
  if (path === '/api/dev-tools/pagespeed' && method === 'POST') {
    return runBrowserPageSpeed(body);
  }

  if (path === '/api/dev-tools/osv' && method === 'POST') {
    return runBrowserOsvQuery(body);
  }

  // Sponsored Ad Posts (zero fake/demo data — returns only real user-created ads)
  if (path === '/api/ads' && method === 'GET') {
    const division = params.get('division') || 'all';
    const mine = params.get('mine') === '1' || params.get('mine') === 'true';
    const statusFilter = params.get('status') || (mine ? 'all' : 'active');
    const store = readAdsStore();
    const userLikes = new Set(currentUid ? store.likes[currentUid] || [] : []);

    if (mine) {
      if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
      const list = store.ads
        .filter((a) => a.ownerUid === currentUid && (statusFilter === 'all' || a.status === statusFilter))
        .map((a) => ({ ...a, isLiked: userLikes.has(a.id) }));
      return { ads: list, staticMode: true };
    }

    const list = store.ads
      .filter((a) => {
        if (statusFilter !== 'all' && a.status !== 'active') return false;
        if (division === 'entertainment' || division === 'technology') {
          return a.division === 'all' || a.division === division;
        }
        return true;
      })
      .map((a) => ({ ...a, isLiked: userLikes.has(a.id) }));
    return { ads: list, staticMode: true };
  }

  if (path === '/api/ads' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const sponsorName = String(body.sponsorName || '').trim();
    const title = String(body.title || '').trim();
    const adBody = String(body.body || '').trim();
    const destinationUrl = String(body.destinationUrl || '').trim();
    const mediaUrl = String(body.mediaUrl || '').trim();
    if (sponsorName.length < 2) throw new StaticFallbackError('Sponsor name must be at least 2 characters.', 400);
    if (title.length < 3) throw new StaticFallbackError('Headline must be at least 3 characters.', 400);
    if (adBody.length < 5) throw new StaticFallbackError('Ad copy must be at least 5 characters.', 400);
    if (!isSafeHttpUrl(destinationUrl)) throw new StaticFallbackError('Destination URL must start with http:// or https://', 400);
    if (mediaUrl && !isSafeAssetOrHttpUrl(mediaUrl)) throw new StaticFallbackError('Invalid media URL.', 400);

    const now = new Date().toISOString();
    const store = readAdsStore();
    const ad: SponsoredAdPost = {
      id: `ad_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ownerUid: user.uid,
      ownerUsername: user.username || 'creator',
      ownerDisplayName: user.displayName,
      ownerAvatarUrl: user.avatarUrl || '',
      sponsorName,
      title,
      body: adBody,
      mediaUrl,
      destinationUrl,
      ctaLabel: String(body.ctaLabel || 'Learn More').trim().slice(0, 32) || 'Learn More',
      division: (['all', 'entertainment', 'technology'].includes(body.division)
        ? body.division
        : 'all') as AdPlacementDivision,
      category: String(body.category || '').trim().slice(0, 50),
      status: (body.status === 'paused' ? 'paused' : 'active') as SponsoredAdStatus,
      impressionsCount: 0,
      clicksCount: 0,
      likesCount: 0,
      isLiked: false,
      createdAt: now,
      updatedAt: now,
    };
    store.ads.unshift(ad);
    writeAdsStore(store);
    return { ad };
  }

  m = path.match(/^\/api\/ads\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    const store = readAdsStore();
    const idx = store.ads.findIndex((a) => a.id === id);
    if (idx === -1) throw new StaticFallbackError('Sponsored ad not found.', 404);
    const existing = store.ads[idx];
    if (!currentUid || existing.ownerUid !== currentUid) {
      throw new StaticFallbackError('Only the ad creator can modify this ad.', 403);
    }
    if (method === 'PATCH') {
      if (body.destinationUrl !== undefined && !isSafeHttpUrl(String(body.destinationUrl))) {
        throw new StaticFallbackError('Destination URL must start with http:// or https://', 400);
      }
      if (body.mediaUrl !== undefined && String(body.mediaUrl) !== '' && !isSafeAssetOrHttpUrl(String(body.mediaUrl))) {
        throw new StaticFallbackError('Invalid media URL.', 400);
      }
      const updated: SponsoredAdPost = {
        ...existing,
        ...(body.sponsorName !== undefined ? { sponsorName: String(body.sponsorName).trim() } : {}),
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.body !== undefined ? { body: String(body.body).trim() } : {}),
        ...(body.mediaUrl !== undefined ? { mediaUrl: String(body.mediaUrl).trim() } : {}),
        ...(body.destinationUrl !== undefined ? { destinationUrl: String(body.destinationUrl).trim() } : {}),
        ...(body.ctaLabel !== undefined ? { ctaLabel: String(body.ctaLabel).trim() || 'Learn More' } : {}),
        ...(body.division !== undefined && ['all', 'entertainment', 'technology'].includes(body.division)
          ? { division: body.division as AdPlacementDivision }
          : {}),
        ...(body.category !== undefined ? { category: String(body.category).trim() } : {}),
        ...(body.status !== undefined ? { status: (body.status === 'paused' ? 'paused' : 'active') as SponsoredAdStatus } : {}),
        updatedAt: new Date().toISOString(),
      };
      store.ads[idx] = updated;
      writeAdsStore(store);
      const userLikes = new Set(store.likes[currentUid] || []);
      return { ad: { ...updated, isLiked: userLikes.has(updated.id) } };
    }
    if (method === 'DELETE') {
      store.ads.splice(idx, 1);
      writeAdsStore(store);
      return { deleted: true };
    }
  }

  m = path.match(/^\/api\/ads\/([^/]+)\/impression$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const store = readAdsStore();
    const idx = store.ads.findIndex((a) => a.id === id);
    if (idx === -1) throw new StaticFallbackError('Sponsored ad not found.', 404);
    if (store.ads[idx].status === 'active') {
      store.ads[idx].impressionsCount += 1;
      writeAdsStore(store);
    }
    return { impressionsCount: store.ads[idx].impressionsCount };
  }

  m = path.match(/^\/api\/ads\/([^/]+)\/click$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const store = readAdsStore();
    const idx = store.ads.findIndex((a) => a.id === id);
    if (idx === -1) throw new StaticFallbackError('Sponsored ad not found.', 404);
    store.ads[idx].clicksCount += 1;
    writeAdsStore(store);
    return { clicksCount: store.ads[idx].clicksCount };
  }

  m = path.match(/^\/api\/ads\/([^/]+)\/like$/);
  if (m && method === 'POST') {
    if (!currentUid) throw new StaticFallbackError('Sign in to like sponsored posts.', 401);
    const id = decodeURIComponent(m[1]);
    const store = readAdsStore();
    const idx = store.ads.findIndex((a) => a.id === id);
    if (idx === -1) throw new StaticFallbackError('Sponsored ad not found.', 404);
    const list = new Set(store.likes[currentUid] || []);
    let liked = false;
    if (list.has(id)) {
      list.delete(id);
      store.ads[idx].likesCount = Math.max(0, store.ads[idx].likesCount - 1);
    } else {
      list.add(id);
      store.ads[idx].likesCount += 1;
      liked = true;
    }
    store.likes[currentUid] = Array.from(list);
    writeAdsStore(store);
    return { liked, likesCount: store.ads[idx].likesCount };
  }

  if (path === '/api/admin/api-keys' && method === 'GET') {
    return {
      keys: [],
      auditLogs: [],
      stats: {
        totalKeys: 0,
        activeKeys: 0,
        revokedKeys: 0,
        expiredKeys: 0,
        totalRequests: 0,
        writeActionsLast24h: 0,
      },
      staticMode: true,
    };
  }

  throw new StaticFallbackError(
    'This server-side feature requires a connected Aqua backend server (set VITE_API_BASE_URL for static deployments).',
    503,
  );
}
