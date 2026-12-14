import type { WatchlistMediaType, WatchlistStatus } from './taxonomy.ts';
import type { ExternalLibraryProvider, ImportedLibraryItem } from './types.ts';
import { isSafeHttpUrl } from './validators.ts';

export function decodeAndStripHtml(raw: string, maxLen = 160): string {
  if (!raw) return '';
  const withoutTags = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/<[^>]+>/g, ' ');
  const decoded = withoutTags
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 31 && code < 65535 ? String.fromCharCode(code) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 31 && code < 65535 ? String.fromCharCode(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return decoded.slice(0, maxLen);
}

export function sanitizeOptionalHttpUrl(raw: unknown, maxLen = 500): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  return isSafeHttpUrl(trimmed) ? trimmed : '';
}

export function resolveRelativeHttpUrl(raw: string, baseUrl?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl).toString() : new URL(trimmed).toString();
    return sanitizeOptionalHttpUrl(resolved);
  } catch {
    return '';
  }
}

export function mapExternalStatus(raw: unknown): WatchlistStatus {
  if (typeof raw === 'number') {
    if (raw === 1) return 'watching';
    if (raw === 2) return 'completed';
    if (raw === 4) return 'dropped';
    return 'plan_to_watch';
  }
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'watching';
  if (
    s === '1' ||
    s.includes('current') ||
    s.includes('reading') ||
    s.includes('watching') ||
    s === 'in_progress' ||
    s === 'in progress' ||
    s === 'active'
  ) {
    return 'watching';
  }
  if (s === '2' || s.includes('complet') || s === 'finished' || s === 'read') {
    return 'completed';
  }
  if (s === '4' || s.includes('drop') || s === 'abandoned') {
    return 'dropped';
  }
  if (
    s === '3' ||
    s === '6' ||
    s.includes('plan') ||
    s.includes('hold') ||
    s.includes('paused') ||
    s === 'ptr' ||
    s === 'ptw' ||
    s.includes('want') ||
    s.includes('backlog')
  ) {
    return 'plan_to_watch';
  }
  return 'watching';
}

export function mapExternalMediaType(raw: unknown, countryOfOrigin?: string): WatchlistMediaType {
  const origin = String(countryOfOrigin || '').trim().toUpperCase();
  const s = String(raw || '').trim().toLowerCase();

  if (s.includes('manhwa') || s.includes('webtoon') || origin === 'KR') return 'Manhwa';
  if (s.includes('manhua') || origin === 'CN' || origin === 'TW') {
    if (s.includes('donghua') || s.includes('anime') || s.includes('ona')) return 'Donghua';
    return 'Manhua';
  }
  if (s.includes('donghua')) return 'Donghua';
  if (s.includes('k-drama') || s.includes('kdrama')) return 'K-drama';
  if (s.includes('j-drama') || s.includes('jdrama')) return 'J-drama';
  if (s.includes('c-drama') || s.includes('cdrama')) return 'C-drama';
  if (s.includes('pakistani')) return 'Pakistani drama';
  if (s.includes('indian')) return 'Indian drama';
  if (s.includes('turkish')) return 'Turkish drama';
  if (
    s === 'anime' ||
    s === 'tv' ||
    s === 'ova' ||
    s === 'ona' ||
    s === 'movie' ||
    s === 'special' ||
    s === 'tv_short'
  ) {
    return 'Anime';
  }
  return 'Manga';
}

function normalizePositiveInt(raw: unknown, fallback = 0, max = 50000): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(max, Math.floor(num));
}

function normalizeNullablePositiveInt(raw: unknown, min = 1, max = 50000): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min) return null;
  return Math.min(max, Math.floor(num));
}

export function normalizeImportedRating(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  let num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num > 10 && num <= 100) {
    num = Math.round(num / 10);
  }
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 10) return null;
  return rounded;
}

export function dedupeImportedItems(items: ImportedLibraryItem[]): ImportedLibraryItem[] {
  const seen = new Map<string, ImportedLibraryItem>();
  for (const item of items) {
    const title = decodeAndStripHtml(item.title, 160);
    if (!title) continue;
    const key = title.toLowerCase();
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, {
        ...item,
        title,
        coverUrl: sanitizeOptionalHttpUrl(item.coverUrl),
        sourceUrl: sanitizeOptionalHttpUrl(item.sourceUrl),
        notes: decodeAndStripHtml(item.notes, 900),
      });
    } else if (item.progress > existing.progress) {
      seen.set(key, {
        ...existing,
        progress: item.progress,
        totalEpisodes: existing.totalEpisodes ?? item.totalEpisodes,
        rating: existing.rating ?? item.rating,
        coverUrl: existing.coverUrl || sanitizeOptionalHttpUrl(item.coverUrl),
      });
    }
  }
  return Array.from(seen.values()).slice(0, 500);
}

export interface DetectedWebsiteSource {
  kind: 'anilist' | 'myanimelist' | 'mangadex' | 'mangafire' | 'generic';
  username?: string;
  listType?: 'MANGA' | 'ANIME';
  listId?: string;
  url: string;
}

export function detectWebsiteSource(rawUrl: string): DetectedWebsiteSource {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const parts = parsed.pathname.split('/').filter(Boolean);

  if (host === 'anilist.co' && parts[0] === 'user' && parts[1]) {
    const sub = (parts[2] || '').toLowerCase();
    return {
      kind: 'anilist',
      username: decodeURIComponent(parts[1]),
      listType: sub.includes('anime') ? 'ANIME' : 'MANGA',
      url: parsed.toString(),
    };
  }

  if (host === 'myanimelist.net' && parts[1]) {
    const section = parts[0].toLowerCase();
    if (section === 'mangalist' || section === 'animelist' || section === 'profile') {
      return {
        kind: 'myanimelist',
        username: decodeURIComponent(parts[1]),
        listType: section === 'animelist' ? 'ANIME' : 'MANGA',
        url: parsed.toString(),
      };
    }
  }

  if (host === 'mangadex.org' && parts[0] === 'list' && parts[1]) {
    return {
      kind: 'mangadex',
      listId: decodeURIComponent(parts[1]),
      url: parsed.toString(),
    };
  }

  if (host === 'mangafire.to' || host.endsWith('.mangafire.to')) {
    return {
      kind: 'mangafire',
      url: parsed.toString(),
    };
  }

  return {
    kind: 'generic',
    url: parsed.toString(),
  };
}

export function parseMyAnimeListXml(xmlText: string): ImportedLibraryItem[] {
  const items: ImportedLibraryItem[] = [];
  const blockRegex = /<(manga|anime)>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  const extractTag = (block: string, tag: string): string => {
    const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    return m ? decodeAndStripHtml(m[1], 400) : '';
  };

  while ((match = blockRegex.exec(xmlText)) !== null && items.length < 500) {
    const kind = match[1].toLowerCase();
    const block = match[2];
    const title = extractTag(block, kind === 'manga' ? 'manga_title' : 'series_title');
    if (!title) continue;

    const status = mapExternalStatus(extractTag(block, 'my_status'));
    const progress = normalizePositiveInt(
      extractTag(block, kind === 'manga' ? 'my_read_chapters' : 'my_watched_episodes'),
    );
    const totalEpisodes = normalizeNullablePositiveInt(
      extractTag(block, kind === 'manga' ? 'manga_chapters' : 'series_episodes'),
    );
    const rating = normalizeNullablePositiveInt(extractTag(block, 'my_score'), 1, 10);
    const seriesId = extractTag(block, kind === 'manga' ? 'manga_mangadb_id' : 'series_animedb_id');
    const comments = extractTag(block, 'my_comments');
    const sourceUrl = seriesId
      ? `https://myanimelist.net/${kind}/${encodeURIComponent(seriesId)}`
      : 'https://myanimelist.net';

    items.push({
      title,
      mediaType: kind === 'anime' ? 'Anime' : 'Manga',
      status,
      progress,
      totalEpisodes,
      rating,
      coverUrl: '',
      sourceUrl,
      notes: comments || `Imported from MyAnimeList XML (${kind})`,
    });
  }

  return dedupeImportedItems(items);
}

export function parseOpdsOrRssXml(
  xmlText: string,
  baseUrl?: string,
): { provider: 'opds' | 'rss'; items: ImportedLibraryItem[] } {
  const isAtom = /<entry[\s>]/i.test(xmlText);
  const tagName = isAtom ? 'entry' : 'item';
  const blockRegex = new RegExp(`<${tagName}[\\s>]([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const items: ImportedLibraryItem[] = [];
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(xmlText)) !== null && items.length < 500) {
    const block = match[1];
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeAndStripHtml(titleMatch[1], 160) : '';
    if (!title) continue;

    let link = '';
    const atomLinkMatch =
      block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i) ||
      block.match(/<link[^>]*href=["']([^"']+)["']/i);
    if (atomLinkMatch?.[1]) {
      link = resolveRelativeHttpUrl(atomLinkMatch[1], baseUrl);
    } else {
      const rssLinkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
      if (rssLinkMatch?.[1]) {
        link = resolveRelativeHttpUrl(decodeAndStripHtml(rssLinkMatch[1], 500), baseUrl);
      }
    }

    let coverUrl = '';
    const imgMatch =
      block.match(/<link[^>]*rel=["']http:\/\/opds-spec\.org\/image(?:\/thumbnail)?["'][^>]*href=["']([^"']+)["']/i) ||
      block.match(/<media:(?:thumbnail|content)[^>]*url=["']([^"']+)["']/i) ||
      block.match(/<enclosure[^>]*type=["']image\/[^"']+["'][^>]*url=["']([^"']+)["']/i);
    if (imgMatch?.[1]) {
      coverUrl = resolveRelativeHttpUrl(imgMatch[1], baseUrl);
    }

    const summaryMatch = block.match(/<(?:summary|description)[^>]*>([\s\S]*?)<\/(?:summary|description)>/i);
    const notes = summaryMatch ? decodeAndStripHtml(summaryMatch[1], 300) : '';

    const chMatch = title.match(/(?:ch(?:apter)?\.?\s*|ep(?:isode)?\.?\s*)(\d+)/i);
    const progress = chMatch ? normalizePositiveInt(chMatch[1]) : 0;

    items.push({
      title,
      mediaType: mapExternalMediaType(block.includes('manhwa') ? 'manhwa' : block.includes('anime') ? 'anime' : 'manga'),
      status: 'watching',
      progress,
      totalEpisodes: null,
      rating: null,
      coverUrl,
      sourceUrl: link || sanitizeOptionalHttpUrl(baseUrl),
      notes: notes || (isAtom ? 'Imported from OPDS / Atom feed' : 'Imported from RSS feed'),
    });
  }

  return {
    provider: isAtom ? 'opds' : 'rss',
    items: dedupeImportedItems(items),
  };
}

function splitCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export function parseLibraryCsv(csvText: string): ImportedLibraryItem[] {
  const rows = splitCsvLines(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findCol = (candidates: string[]) => headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const titleCol = findCol(['title', 'name', 'series', 'book']);
  if (titleCol === -1) return [];

  const statusCol = findCol(['status', 'list', 'shelf', 'state']);
  const progressCol = findCol(['progress', 'read', 'chapter', 'episode', 'watched']);
  const totalCol = findCol(['total', 'maxchapters', 'episodes']);
  const ratingCol = findCol(['rating', 'score']);
  const typeCol = findCol(['type', 'format', 'media']);
  const urlCol = findCol(['url', 'link', 'href']);
  const coverCol = findCol(['cover', 'image', 'poster', 'thumbnail']);
  const notesCol = findCol(['note', 'comment', 'memo']);

  const items: ImportedLibraryItem[] = [];
  for (let i = 1; i < rows.length && items.length < 500; i += 1) {
    const r = rows[i];
    const title = decodeAndStripHtml(r[titleCol] || '', 160);
    if (!title) continue;

    items.push({
      title,
      mediaType: mapExternalMediaType(typeCol >= 0 ? r[typeCol] : 'Manga'),
      status: mapExternalStatus(statusCol >= 0 ? r[statusCol] : 'watching'),
      progress: progressCol >= 0 ? normalizePositiveInt(r[progressCol]) : 0,
      totalEpisodes: totalCol >= 0 ? normalizeNullablePositiveInt(r[totalCol]) : null,
      rating: ratingCol >= 0 ? normalizeNormalizedRatingSafe(r[ratingCol]) : null,
      coverUrl: coverCol >= 0 ? sanitizeOptionalHttpUrl(r[coverCol]) : '',
      sourceUrl: urlCol >= 0 ? sanitizeOptionalHttpUrl(r[urlCol]) : '',
      notes: notesCol >= 0 ? decodeAndStripHtml(r[notesCol], 500) : 'Imported from CSV reading list',
    });
  }

  return dedupeImportedItems(items);
}

function normalizeNormalizedRatingSafe(raw: unknown): number | null {
  return normalizeImportedRating(raw);
}

export function parseLibraryJson(jsonText: string, sourceUrl = ''): ImportedLibraryItem[] {
  let data: any;
  try {
    data = JSON.parse(jsonText);
  } catch {
    return [];
  }

  const items: ImportedLibraryItem[] = [];

  // 1. Tachiyomi / Mihon backup JSON format ({ backupManga: [...] })
  if (data && Array.isArray(data.backupManga)) {
    for (const m of data.backupManga.slice(0, 500)) {
      const title = decodeAndStripHtml(String(m?.title || ''), 160);
      if (!title) continue;
      const chapters = Array.isArray(m?.chapters) ? m.chapters : [];
      const readCount = chapters.filter((c: any) => Boolean(c?.read)).length;
      const genres = Array.isArray(m?.genre) ? m.genre.join(' ') : '';
      items.push({
        title,
        mediaType: mapExternalMediaType(genres || 'Manga'),
        status: m?.status === 2 ? 'completed' : 'watching',
        progress: normalizePositiveInt(readCount),
        totalEpisodes: normalizeNullablePositiveInt(chapters.length),
        rating: null,
        coverUrl: sanitizeOptionalHttpUrl(m?.thumbnailUrl),
        sourceUrl:
          resolveRelativeHttpUrl(String(m?.url || ''), sourceUrl) ||
          sanitizeOptionalHttpUrl(sourceUrl),
        notes: 'Imported from Mihon / Tachiyomi backup',
      });
    }
    return dedupeImportedItems(items);
  }

  // 2. AniList MediaListCollection payload ({ data: { MediaListCollection: { lists: [...] } } })
  const lists = data?.data?.MediaListCollection?.lists || data?.MediaListCollection?.lists;
  if (Array.isArray(lists)) {
    for (const list of lists) {
      for (const entry of Array.isArray(list?.entries) ? list.entries : []) {
        const media = entry?.media || {};
        const title = decodeAndStripHtml(
          media?.title?.english || media?.title?.romaji || media?.title?.native || '',
          160,
        );
        if (!title) continue;
        items.push({
          title,
          mediaType: mapExternalMediaType(media?.format || media?.type, media?.countryOfOrigin),
          status: mapExternalStatus(entry?.status),
          progress: normalizePositiveInt(entry?.progress),
          totalEpisodes: normalizeNullablePositiveInt(media?.chapters ?? media?.episodes),
          rating: normalizeImportedRating(entry?.score),
          coverUrl: sanitizeOptionalHttpUrl(media?.coverImage?.large || media?.coverImage?.medium),
          sourceUrl: sanitizeOptionalHttpUrl(media?.siteUrl) || sanitizeOptionalHttpUrl(sourceUrl),
          notes: decodeAndStripHtml(String(entry?.notes || ''), 500) || 'Imported from AniList',
        });
      }
    }
    return dedupeImportedItems(items);
  }

  // 3. Generic JSON arrays or { items / entries / library / manga / results / series }
  const candidateArray: any[] = Array.isArray(data)
    ? data
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.entries)
        ? data.entries
        : Array.isArray(data?.library)
          ? data.library
          : Array.isArray(data?.manga)
            ? data.manga
            : Array.isArray(data?.series)
              ? data.series
              : Array.isArray(data?.results)
                ? data.results
                : [];

  for (const row of candidateArray.slice(0, 500)) {
    if (!row || typeof row !== 'object') continue;
    const rawTitle =
      row.title?.english ||
      row.title?.romaji ||
      row.title ||
      row.name ||
      row.manga_title ||
      row.series_title ||
      '';
    const title = decodeAndStripHtml(String(rawTitle), 160);
    if (!title) continue;

    items.push({
      title,
      mediaType: mapExternalMediaType(row.mediaType || row.type || row.format, row.countryOfOrigin),
      status: mapExternalStatus(row.status),
      progress: normalizePositiveInt(
        row.progress ?? row.chaptersRead ?? row.chapters_read ?? row.lastChapter ?? row.read ?? 0,
      ),
      totalEpisodes: normalizeNullablePositiveInt(row.totalEpisodes ?? row.totalChapters ?? row.chapters ?? row.episodes),
      rating: normalizeImportedRating(row.rating ?? row.score),
      coverUrl: sanitizeOptionalHttpUrl(row.coverUrl || row.cover || row.image || row.thumbnailUrl),
      sourceUrl: sanitizeOptionalHttpUrl(row.sourceUrl || row.url || row.link) || sanitizeOptionalHttpUrl(sourceUrl),
      notes: decodeAndStripHtml(String(row.notes || row.description || ''), 500) || 'Imported from JSON feed',
    });
  }

  return dedupeImportedItems(items);
}

export function parseBookmarksOrHtmlPage(
  htmlText: string,
  baseUrl?: string,
): { provider: ExternalLibraryProvider; items: ImportedLibraryItem[] } {
  const items: ImportedLibraryItem[] = [];

  // 1. Browser HTML Bookmarks (<DT><A HREF="...">Title</A>)
  if (/<DT><A\s/i.test(htmlText) || /NETSCAPE-Bookmark-file/i.test(htmlText)) {
    const anchorRegex = /<A\s+[^>]*HREF=["']([^"']+)["'][^>]*>([\s\S]*?)<\/A>/gi;
    let m: RegExpExecArray | null;
    while ((m = anchorRegex.exec(htmlText)) !== null && items.length < 500) {
      const href = sanitizeOptionalHttpUrl(m[1]);
      const rawTitle = decodeAndStripHtml(m[2], 160);
      if (!href || !rawTitle) continue;
      // Clean common reader suffixes like " - Chapter 12 - SiteName"
      const cleanTitle = rawTitle.replace(/\s*[-|•]\s*(?:chapter|ch\.?|ep\.?)\s*\d+.*$/i, '').trim() || rawTitle;
      const chMatch = rawTitle.match(/(?:chapter|ch\.?|ep\.?)\s*(\d+)/i);
      const progress = chMatch ? normalizePositiveInt(chMatch[1]) : 0;
      items.push({
        title: cleanTitle,
        mediaType: mapExternalMediaType(rawTitle + ' ' + href),
        status: 'watching',
        progress,
        totalEpisodes: null,
        rating: null,
        coverUrl: '',
        sourceUrl: href,
        notes: 'Imported from browser bookmarks',
      });
    }
    return { provider: 'html', items: dedupeImportedItems(items) };
  }

  // 2. JSON-LD structured data (<script type="application/ld+json">)
  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(htmlText)) !== null) {
    try {
      const parsed = JSON.parse(ldMatch[1]);
      const nodes = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.itemListElement)
          ? parsed.itemListElement.map((el: any) => el?.item || el)
          : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const typeStr = String(node['@type'] || '').toLowerCase();
        if (
          typeStr.includes('book') ||
          typeStr.includes('comic') ||
          typeStr.includes('series') ||
          typeStr.includes('creativework') ||
          typeStr.includes('tvseries')
        ) {
          const title = decodeAndStripHtml(String(node.name || node.headline || ''), 160);
          if (!title) continue;
          const img =
            typeof node.image === 'string'
              ? node.image
              : Array.isArray(node.image)
                ? node.image[0]
                : node.image?.url || '';
          items.push({
            title,
            mediaType: mapExternalMediaType(typeStr),
            status: 'plan_to_watch',
            progress: 0,
            totalEpisodes: normalizeNullablePositiveInt(node.numberOfEpisodes || node.numberOfPages),
            rating: normalizeImportedRating(node.aggregateRating?.ratingValue),
            coverUrl: resolveRelativeHttpUrl(String(img), baseUrl),
            sourceUrl: resolveRelativeHttpUrl(String(node.url || ''), baseUrl) || sanitizeOptionalHttpUrl(baseUrl),
            notes: decodeAndStripHtml(String(node.description || ''), 400) || 'Imported from structured webpage',
          });
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  if (items.length > 0) {
    return { provider: 'webpage', items: dedupeImportedItems(items) };
  }

  // 3. Extract reading list links from public web pages (links with manga/series/book/webtoon/comic/read clues or list/table anchors)
  const linkRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const candidateLinks: ImportedLibraryItem[] = [];
  let lm: RegExpExecArray | null;
  while ((lm = linkRegex.exec(htmlText)) !== null && candidateLinks.length < 300) {
    const href = resolveRelativeHttpUrl(lm[1], baseUrl);
    const label = decodeAndStripHtml(lm[2], 140);
    if (!href || !label || label.length < 2 || label.length > 120) continue;
    if (/^(home|login|sign in|register|privacy|terms|about|contact|next|prev|page \d+)$/i.test(label)) {
      continue;
    }
    const lowerHref = href.toLowerCase();
    if (/\/(manga|manhwa|manhua|webtoon|comic|title|series|novel|book|anime|read)\//i.test(lowerHref)) {
      const chMatch = label.match(/(?:ch(?:apter)?\.?\s*|#)(\d+)/i);
      const cleanTitle = label.replace(/\s*[-|•]\s*(?:chapter|ch\.?|ep\.?)\s*\d+.*$/i, '').trim() || label;
      candidateLinks.push({
        title: cleanTitle,
        mediaType: mapExternalMediaType(lowerHref),
        status: 'plan_to_watch',
        progress: chMatch ? normalizePositiveInt(chMatch[1]) : 0,
        totalEpisodes: null,
        rating: null,
        coverUrl: '',
        sourceUrl: href,
        notes: baseUrl ? `Imported from ${new URL(baseUrl).hostname}` : 'Imported from webpage',
      });
    }
  }

  const dedupedLinks = dedupeImportedItems(candidateLinks);
  if (dedupedLinks.length >= 2) {
    return { provider: 'webpage', items: dedupedLinks };
  }

  // 4. Fallback: Single Series Page OpenGraph / <title> extraction
  const ogTitle =
    htmlText.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
    htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ||
    '';
  const cleanPageTitle = decodeAndStripHtml(ogTitle, 160)
    .replace(/\s*[-|•]\s*(MangaDex|Webtoon|AniList|MyAnimeList|Read Online).*$/i, '')
    .trim();

  if (cleanPageTitle) {
    const ogImage =
      htmlText.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1] || '';
    const ogDesc =
      htmlText.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
      htmlText.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
      '';
    return {
      provider: 'webpage',
      items: dedupeImportedItems([
        {
          title: cleanPageTitle,
          mediaType: mapExternalMediaType(`${cleanPageTitle} ${baseUrl || ''}`),
          status: 'plan_to_watch',
          progress: 0,
          totalEpisodes: null,
          rating: null,
          coverUrl: resolveRelativeHttpUrl(ogImage, baseUrl),
          sourceUrl: sanitizeOptionalHttpUrl(baseUrl),
          notes: decodeAndStripHtml(ogDesc, 400) || (baseUrl ? `Imported from ${new URL(baseUrl).hostname}` : ''),
        },
      ]),
    };
  }

  return { provider: 'webpage', items: dedupedLinks };
}
