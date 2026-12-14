import {
  decodeAndStripHtml,
  mapExternalMediaType,
  parseBookmarksOrHtmlPage,
  parseLibraryJson,
  parseOpdsOrRssXml,
  resolveRelativeHttpUrl,
  sanitizeOptionalHttpUrl,
} from './libraryImport.ts';
import type {
  ConnectorChapterItem,
  ConnectorSeriesDetail,
  ConnectorTitleItem,
  MangaConnectorType,
  MangaWebsiteConnector,
} from './types.ts';

export const BUILTIN_MANGA_CONNECTORS: MangaWebsiteConnector[] = [
  {
    id: 'builtin_mangafire',
    ownerUid: null,
    name: 'MangaFire',
    baseUrl: 'https://mangafire.to',
    connectorType: 'mangafire',
    searchPathTemplate: '/filter?keyword={query}',
    catalogUrl: 'https://mangafire.to/filter?sort=most_viewed',
    defaultMediaType: 'Manga',
    isBuiltIn: true,
    status: 'active',
    lastSyncedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_mangadex',
    ownerUid: null,
    name: 'MangaDex',
    baseUrl: 'https://mangadex.org',
    connectorType: 'mangadex',
    searchPathTemplate: '/titles?q={query}',
    catalogUrl: 'https://mangadex.org/titles',
    defaultMediaType: 'Manga',
    isBuiltIn: true,
    status: 'active',
    lastSyncedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_anilist',
    ownerUid: null,
    name: 'AniList Catalog',
    baseUrl: 'https://anilist.co',
    connectorType: 'anilist',
    searchPathTemplate: '/search/manga?search={query}',
    catalogUrl: 'https://anilist.co/search/manga/trending',
    defaultMediaType: 'Manga',
    isBuiltIn: true,
    status: 'active',
    lastSyncedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin_jikan',
    ownerUid: null,
    name: 'MyAnimeList (Jikan)',
    baseUrl: 'https://myanimelist.net',
    connectorType: 'jikan',
    searchPathTemplate: '/manga.php?q={query}',
    catalogUrl: 'https://myanimelist.net/topmanga.php',
    defaultMediaType: 'Manga',
    isBuiltIn: true,
    status: 'active',
    lastSyncedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function normalizeConnectorBaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Website URL must start with https:// or http://');
  }
  return `${parsed.protocol}//${parsed.host}`;
}

export function inferConnectorPreset(
  rawUrl: string,
  customName?: string,
): {
  name: string;
  baseUrl: string;
  catalogUrl: string;
  connectorType: MangaConnectorType;
  searchPathTemplate: string;
  defaultMediaType: string;
} {
  const parsed = new URL(rawUrl.trim());
  const baseUrl = `${parsed.protocol}//${parsed.host}`;
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const trimmedName = (customName || '').trim();

  if (host === 'mangafire.to' || host.endsWith('.mangafire.to')) {
    return {
      name: trimmedName || 'MangaFire',
      baseUrl: 'https://mangafire.to',
      catalogUrl: 'https://mangafire.to/filter?sort=most_viewed',
      connectorType: 'mangafire',
      searchPathTemplate: '/filter?keyword={query}',
      defaultMediaType: 'Manga',
    };
  }

  if (host === 'mangadex.org') {
    return {
      name: trimmedName || 'MangaDex',
      baseUrl: 'https://mangadex.org',
      catalogUrl: 'https://mangadex.org/titles',
      connectorType: 'mangadex',
      searchPathTemplate: '/titles?q={query}',
      defaultMediaType: 'Manga',
    };
  }

  if (host === 'anilist.co') {
    return {
      name: trimmedName || 'AniList Catalog',
      baseUrl: 'https://anilist.co',
      catalogUrl: 'https://anilist.co/search/manga/trending',
      connectorType: 'anilist',
      searchPathTemplate: '/search/manga?search={query}',
      defaultMediaType: 'Manga',
    };
  }

  if (host === 'myanimelist.net' || host === 'api.jikan.moe') {
    return {
      name: trimmedName || 'MyAnimeList (Jikan)',
      baseUrl: 'https://myanimelist.net',
      catalogUrl: 'https://myanimelist.net/topmanga.php',
      connectorType: 'jikan',
      searchPathTemplate: '/manga.php?q={query}',
      defaultMediaType: 'Manga',
    };
  }

  const lowerPath = parsed.pathname.toLowerCase();
  const connectorType: MangaConnectorType =
    lowerPath.includes('opds') || lowerPath.endsWith('.atom')
      ? 'opds'
      : lowerPath.includes('rss') || lowerPath.endsWith('.xml')
        ? 'rss'
        : 'html_directory';

  const hostLabel = host.split('.')[0] || host;
  const fallbackName = hostLabel.charAt(0).toUpperCase() + hostLabel.slice(1);
  const catalogUrl = parsed.pathname && parsed.pathname !== '/' ? parsed.toString() : baseUrl;

  return {
    name: trimmedName || fallbackName,
    baseUrl,
    catalogUrl,
    connectorType,
    searchPathTemplate: connectorType === 'html_directory' ? '/search?q={query}' : '',
    defaultMediaType: host.includes('webtoon') || host.includes('manhwa') ? 'Manhwa' : 'Manga',
  };
}

export function buildConnectorBrowseUrl(
  connector: Pick<MangaWebsiteConnector, 'baseUrl' | 'catalogUrl' | 'searchPathTemplate' | 'connectorType'>,
  query?: string,
  pageUrl?: string,
): string {
  const baseOrigin = new URL(connector.baseUrl).origin;
  const cleanPageUrl = (pageUrl || '').trim();

  if (cleanPageUrl) {
    const resolved = new URL(cleanPageUrl, baseOrigin);
    if (resolved.origin !== baseOrigin) {
      throw new Error('Target browse URL must stay within the connected website domain.');
    }
    return resolved.toString();
  }

  const cleanQuery = (query || '').trim();
  if (cleanQuery && connector.searchPathTemplate) {
    const template = connector.searchPathTemplate.includes('{query}')
      ? connector.searchPathTemplate.replace(/\{query\}/g, encodeURIComponent(cleanQuery))
      : `${connector.searchPathTemplate}${connector.searchPathTemplate.includes('?') ? '&' : '?'}q=${encodeURIComponent(cleanQuery)}`;
    const target = new URL(template, baseOrigin);
    if (target.origin !== baseOrigin) {
      throw new Error('Search path must remain within the connected website.');
    }
    return target.toString();
  }

  const fallback = new URL(connector.catalogUrl || connector.baseUrl, baseOrigin);
  return fallback.toString();
}

function extractChapterNumber(label: string): number | null {
  const m = label.match(/(?:chap(?:ter)?\.?\s*|ch\.?\s*|#)(\d+(?:\.\d+)?)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

function dedupeConnectorTitles(items: ConnectorTitleItem[]): ConnectorTitleItem[] {
  const seen = new Map<string, ConnectorTitleItem>();
  for (const item of items) {
    const title = decodeAndStripHtml(item.title, 160);
    const url = sanitizeOptionalHttpUrl(item.url);
    if (!title || !url) continue;
    const key = `${url.toLowerCase()}::${title.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.set(key, {
        ...item,
        title,
        url,
        coverUrl: sanitizeOptionalHttpUrl(item.coverUrl),
        latestChapter: decodeAndStripHtml(item.latestChapter, 60),
        description: decodeAndStripHtml(item.description, 260),
      });
    }
  }
  return Array.from(seen.values()).slice(0, 60);
}

export function parseMangaFireHtmlListing(
  html: string,
  baseUrl: string,
  connectorId: string,
  connectorName: string,
): ConnectorTitleItem[] {
  const items: ConnectorTitleItem[] = [];

  // Match MangaFire unit/item card containers first (<div class="unit"> or <div class="item">)
  const cardRegex = /<div\b[^>]*class=["'][^"']*\b(?:unit|item)\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
  let cardMatch: RegExpExecArray | null;

  while ((cardMatch = cardRegex.exec(html)) !== null && items.length < 60) {
    const block = cardMatch[0];
    const linkMatch =
      block.match(/<a\b[^>]*href=["'](\/manga\/[^"']+|https?:\/\/[^"']*mangafire\.to\/manga\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;

    const href = resolveRelativeHttpUrl(linkMatch[1], baseUrl);
    if (!href) continue;

    const infoTitleMatch =
      block.match(/<div\b[^>]*class=["'][^"']*\binfo\b[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*>([\s\S]*?)<\/a>/i) ||
      block.match(/<a\b[^>]*class=["'][^"']*\b(?:item-title|title)\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
    const imgMatch = block.match(/<img\b[^>]+(?:data-src|src)=["']([^"']+)["'][^>]*>/i);
    const altMatch = block.match(/<img\b[^>]+alt=["']([^"']+)["'][^>]*>/i);

    const rawTitle =
      (infoTitleMatch?.[1] ? decodeAndStripHtml(infoTitleMatch[1], 160) : '') ||
      (altMatch?.[1] ? decodeAndStripHtml(altMatch[1], 160) : '') ||
      decodeAndStripHtml(linkMatch[2], 160);
    if (!rawTitle) continue;

    const typeMatch = block.match(/<span\b[^>]*class=["'][^"']*\btype\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const chapMatch =
      block.match(/(?:Chap(?:ter)?\.?\s*\d+(?:\.\d+)?)/i) ||
      block.match(/<ul\b[^>]*class=["'][^"']*\bcontent\b[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*>([\s\S]*?)<\/a>/i);

    const latestChapter = chapMatch ? decodeAndStripHtml(chapMatch[1] || chapMatch[0], 60) : '';
    const coverUrl = imgMatch?.[1] ? resolveRelativeHttpUrl(imgMatch[1], baseUrl) : '';
    const typeHint = typeMatch?.[1] ? decodeAndStripHtml(typeMatch[1], 30) : '';

    items.push({
      title: rawTitle,
      url: href,
      coverUrl,
      mediaType: mapExternalMediaType(typeHint || 'Manga'),
      latestChapter,
      latestChapterNumber: extractChapterNumber(latestChapter),
      description: typeHint ? `${typeHint} on ${connectorName}` : `Available on ${connectorName}`,
      connectorId,
      connectorName,
    });
  }

  // Anchor-level fallback for any /manga/<slug> links if card wrappers differ
  const anchorRegex =
    /<a\b[^>]*href=["'](\/manga\/[^"'#?]+|https?:\/\/[^"']*mangafire\.to\/manga\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = anchorRegex.exec(html)) !== null && items.length < 60) {
    const href = resolveRelativeHttpUrl(am[1], baseUrl);
    const titleAttr = am[0].match(/\btitle=["']([^"']+)["']/i)?.[1];
    const imgAlt = am[2].match(/<img\b[^>]+alt=["']([^"']+)["']/i)?.[1];
    const imgSrc = am[2].match(/<img\b[^>]+(?:data-src|src)=["']([^"']+)["']/i)?.[1];
    const title = decodeAndStripHtml(titleAttr || imgAlt || am[2], 160);
    if (!href || !title || title.length < 2) continue;
    if (/^(read now|manga|manhwa|manhua|bookmark)$/i.test(title)) continue;

    items.push({
      title,
      url: href,
      coverUrl: imgSrc ? resolveRelativeHttpUrl(imgSrc, baseUrl) : '',
      mediaType: 'Manga',
      latestChapter: '',
      latestChapterNumber: null,
      description: `Listed on ${connectorName}`,
      connectorId,
      connectorName,
    });
  }

  return dedupeConnectorTitles(items);
}

export function parseMangaFireSeriesDetailHtml(
  html: string,
  seriesUrl: string,
): ConnectorSeriesDetail {
  const ogTitle =
    html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] || '';
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
  const rawTitle = decodeAndStripHtml(h1Match || ogTitle, 160)
    .replace(/\s*[-|•]\s*MangaFire.*$/i, '')
    .trim();

  const posterMatch =
    html.match(/<div\b[^>]*class=["'][^"']*\bposter\b[^"']*["'][^>]*>[\s\S]*?<img\b[^>]+(?:data-src|src)=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
  const coverUrl = posterMatch?.[1] ? resolveRelativeHttpUrl(posterMatch[1], seriesUrl) : '';

  const descMatch =
    html.match(/<div\b[^>]*class=["'][^"']*\b(?:description|synopsis)\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
  const synopsis = descMatch?.[1] ? decodeAndStripHtml(descMatch[1], 600) : '';

  const genreMatches = Array.from(
    html.matchAll(/<a\b[^>]*href=["'][^"']*\/genre\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi),
  )
    .map((m) => decodeAndStripHtml(m[1], 40))
    .filter(Boolean);
  const genres = Array.from(new Set(genreMatches)).slice(0, 10);

  const statusMatch = html.match(/(?:Status|Publishing)\s*[:<][^>]*>\s*(Ongoing|Completed|Hiatus|Releasing|Finished)/i);
  const status = statusMatch?.[1] ? decodeAndStripHtml(statusMatch[1], 40) : 'Unknown';

  const typeMatch = html.match(/<a\b[^>]*href=["'][^"']*\/type\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
  const mediaType = mapExternalMediaType(typeMatch?.[1] ? decodeAndStripHtml(typeMatch[1], 30) : 'Manga');

  const chapters: ConnectorChapterItem[] = [];
  const seenUrls = new Set<string>();
  const chapterLinkRegex =
    /<a\b[^>]*href=["'](\/read\/[^"']+|https?:\/\/[^"']*mangafire\.to\/read\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let cm: RegExpExecArray | null;
  while ((cm = chapterLinkRegex.exec(html)) !== null && chapters.length < 150) {
    const url = resolveRelativeHttpUrl(cm[1], seriesUrl);
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    const label = decodeAndStripHtml(cm[2], 100) || 'Chapter';
    chapters.push({
      label,
      chapterNumber: extractChapterNumber(label) ?? extractChapterNumber(url),
      url,
    });
  }

  return {
    title: rawTitle || 'Untitled Series',
    url: sanitizeOptionalHttpUrl(seriesUrl),
    coverUrl,
    synopsis,
    mediaType,
    status,
    genres,
    chapters,
  };
}

export function parseGenericConnectorCatalog(
  bodyText: string,
  contentType: string,
  finalUrl: string,
  connector: Pick<MangaWebsiteConnector, 'id' | 'name' | 'connectorType'>,
): ConnectorTitleItem[] {
  const trimmed = bodyText.trim();
  const ct = contentType.toLowerCase();

  if (ct.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseLibraryJson(bodyText, finalUrl).map((item) => ({
      title: item.title,
      url: item.sourceUrl || finalUrl,
      coverUrl: item.coverUrl,
      mediaType: item.mediaType,
      latestChapter: item.progress > 0 ? `Ch. ${item.progress}` : '',
      latestChapterNumber: item.progress > 0 ? item.progress : null,
      description: item.notes,
      connectorId: connector.id,
      connectorName: connector.name,
    }));
  }

  if (
    ct.includes('xml') ||
    ct.includes('atom') ||
    ct.includes('rss') ||
    /^<\?xml/i.test(trimmed) ||
    /<(?:feed|rss)[\s>]/i.test(trimmed)
  ) {
    return parseOpdsOrRssXml(bodyText, finalUrl).items.map((item) => ({
      title: item.title,
      url: item.sourceUrl || finalUrl,
      coverUrl: item.coverUrl,
      mediaType: item.mediaType,
      latestChapter: item.progress > 0 ? `Ch. ${item.progress}` : '',
      latestChapterNumber: item.progress > 0 ? item.progress : null,
      description: item.notes,
      connectorId: connector.id,
      connectorName: connector.name,
    }));
  }

  if (connector.connectorType === 'mangafire' || /mangafire\.to/i.test(finalUrl)) {
    const mangaFireItems = parseMangaFireHtmlListing(bodyText, finalUrl, connector.id, connector.name);
    if (mangaFireItems.length > 0) {
      return mangaFireItems;
    }
  }

  const htmlParsed = parseBookmarksOrHtmlPage(bodyText, finalUrl);
  return htmlParsed.items.map((item) => ({
    title: item.title,
    url: item.sourceUrl || finalUrl,
    coverUrl: item.coverUrl,
    mediaType: item.mediaType,
    latestChapter: item.progress > 0 ? `Ch. ${item.progress}` : '',
    latestChapterNumber: item.progress > 0 ? item.progress : null,
    description: item.notes,
    connectorId: connector.id,
    connectorName: connector.name,
  }));
}

export const ANILIST_MANGA_BROWSE_QUERY = `
query ($search: String, $sort: [MediaSort]) {
  Page(page: 1, perPage: 24) {
    media(type: MANGA, isAdult: false, sort: $sort, search: $search) {
      id
      siteUrl
      countryOfOrigin
      format
      status
      chapters
      volumes
      genres
      title {
        english
        romaji
        native
      }
      coverImage {
        large
        medium
      }
      description(asHtml: false)
    }
  }
}
`;

export const ANILIST_MANGA_DETAIL_QUERY = `
query ($id: Int) {
  Media(id: $id, type: MANGA) {
    id
    siteUrl
    countryOfOrigin
    format
    status
    chapters
    volumes
    genres
    synonyms
    title {
      english
      romaji
      native
    }
    coverImage {
      extraLarge
      large
      medium
    }
    description(asHtml: false)
    staff(perPage: 6) {
      edges {
        role
        node {
          name {
            full
          }
        }
      }
    }
  }
}
`;

function mapAniListMediaType(m: any): string {
  if (m?.format === 'ONE_SHOT') return mapExternalMediaType('One-Shot');
  if (m?.countryOfOrigin === 'KR') return mapExternalMediaType('Manhwa');
  if (m?.countryOfOrigin === 'CN' || m?.countryOfOrigin === 'TW') return mapExternalMediaType('Manhua');
  return mapExternalMediaType('Manga');
}

function mapExternalStatus(raw: unknown): string {
  const s = String(raw || '').toUpperCase();
  if (s.includes('FINISHED') || s.includes('COMPLETE')) return 'Completed';
  if (s.includes('HIATUS')) return 'Hiatus';
  if (s.includes('CANCEL')) return 'Cancelled';
  return 'Ongoing';
}

export function parseAniListBrowseResponse(
  json: any,
  connector: Pick<MangaWebsiteConnector, 'id' | 'name'>,
): ConnectorTitleItem[] {
  const rows = Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
  return rows
    .map((m: any): ConnectorTitleItem => {
      const title = String(m?.title?.english || m?.title?.romaji || m?.title?.native || '').trim();
      const chapters = typeof m?.chapters === 'number' && m.chapters > 0 ? m.chapters : null;
      const statusLabel = m?.status ? mapExternalStatus(m.status) : '';
      return {
        title,
        url: sanitizeOptionalHttpUrl(m?.siteUrl || (m?.id ? `https://anilist.co/manga/${m.id}` : '')),
        coverUrl: sanitizeOptionalHttpUrl(m?.coverImage?.large || m?.coverImage?.medium || ''),
        mediaType: mapAniListMediaType(m),
        latestChapter: chapters ? `${chapters} ch.` : statusLabel,
        latestChapterNumber: chapters,
        description: decodeAndStripHtml(String(m?.description || ''), 220),
        connectorId: connector.id,
        connectorName: connector.name,
      };
    })
    .filter((item: ConnectorTitleItem) => Boolean(item.title && item.url));
}

export function parseAniListSeriesDetailResponse(json: any, fallbackUrl: string): ConnectorSeriesDetail {
  const m = json?.data?.Media;
  if (!m) {
    throw new Error('Manga entry not found on AniList.');
  }
  const title = String(m?.title?.english || m?.title?.romaji || m?.title?.native || 'Untitled Series').trim();
  const altTitles = [m?.title?.romaji, m?.title?.native, ...(Array.isArray(m?.synonyms) ? m.synonyms : [])]
    .map((t) => String(t || '').trim())
    .filter((t) => t && t !== title);
  const staffNames = Array.isArray(m?.staff?.edges)
    ? m.staff.edges
        .slice(0, 3)
        .map((e: any) => (e?.node?.name?.full ? `${e.node.name.full}${e.role ? ` (${e.role})` : ''}` : ''))
        .filter(Boolean)
    : [];
  const metaParts: string[] = [];
  if (altTitles.length > 0) metaParts.push(`Also known as: ${altTitles.slice(0, 3).join(', ')}`);
  if (staffNames.length > 0) metaParts.push(`Credits: ${staffNames.join(', ')}`);
  if (typeof m?.chapters === 'number' || typeof m?.volumes === 'number') {
    metaParts.push(
      `Published: ${typeof m.volumes === 'number' ? `${m.volumes} vol.` : '—'} · ${typeof m.chapters === 'number' ? `${m.chapters} ch.` : 'Ongoing'}`,
    );
  }
  const desc = decodeAndStripHtml(String(m?.description || ''), 1200);
  const synopsis = [metaParts.join('\n'), desc].filter(Boolean).join('\n\n');

  return {
    title,
    url: sanitizeOptionalHttpUrl(m?.siteUrl || fallbackUrl),
    coverUrl: sanitizeOptionalHttpUrl(m?.coverImage?.extraLarge || m?.coverImage?.large || m?.coverImage?.medium || ''),
    synopsis,
    mediaType: mapAniListMediaType(m),
    status: mapExternalStatus(m?.status),
    genres: Array.isArray(m?.genres) ? m.genres.map(String).slice(0, 8) : [],
    chapters: [],
  };
}

export function parseJikanBrowseResponse(
  json: any,
  connector: Pick<MangaWebsiteConnector, 'id' | 'name'>,
): ConnectorTitleItem[] {
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows
    .map((m: any): ConnectorTitleItem => {
      const title = String(m?.title_english || m?.title || '').trim();
      const chapters = typeof m?.chapters === 'number' && m.chapters > 0 ? m.chapters : null;
      const statusLabel = m?.status ? String(m.status) : '';
      const coverUrl =
        m?.images?.webp?.large_image_url ||
        m?.images?.jpg?.large_image_url ||
        m?.images?.webp?.image_url ||
        m?.images?.jpg?.image_url ||
        '';
      return {
        title,
        url: sanitizeOptionalHttpUrl(m?.url || (m?.mal_id ? `https://myanimelist.net/manga/${m.mal_id}` : '')),
        coverUrl: sanitizeOptionalHttpUrl(coverUrl),
        mediaType: mapExternalMediaType(m?.type || 'Manga'),
        latestChapter: chapters ? `${chapters} ch.` : statusLabel,
        latestChapterNumber: chapters,
        description: decodeAndStripHtml(String(m?.synopsis || ''), 220),
        connectorId: connector.id,
        connectorName: connector.name,
      };
    })
    .filter((item: ConnectorTitleItem) => Boolean(item.title && item.url));
}

export function parseJikanSeriesDetailResponse(json: any, fallbackUrl: string): ConnectorSeriesDetail {
  const m = json?.data;
  if (!m) {
    throw new Error('Manga entry not found on MyAnimeList (Jikan).');
  }
  const title = String(m?.title_english || m?.title || 'Untitled Series').trim();
  const authors = Array.isArray(m?.authors)
    ? m.authors.map((a: any) => String(a?.name || '').trim()).filter(Boolean)
    : [];
  const demographics = Array.isArray(m?.demographics)
    ? m.demographics.map((d: any) => String(d?.name || '').trim()).filter(Boolean)
    : [];
  const genres = [
    ...(Array.isArray(m?.genres) ? m.genres.map((g: any) => String(g?.name || '').trim()) : []),
    ...demographics,
  ]
    .filter(Boolean)
    .slice(0, 8);

  const metaParts: string[] = [];
  if (m?.title_japanese) metaParts.push(`Japanese Title: ${String(m.title_japanese)}`);
  if (authors.length > 0) metaParts.push(`Authors: ${authors.join(', ')}`);
  if (typeof m?.chapters === 'number' || typeof m?.volumes === 'number') {
    metaParts.push(
      `Published: ${typeof m.volumes === 'number' ? `${m.volumes} vol.` : '—'} · ${typeof m.chapters === 'number' ? `${m.chapters} ch.` : 'Ongoing'}`,
    );
  }
  const desc = decodeAndStripHtml(String(m?.synopsis || ''), 1200);
  const synopsis = [metaParts.join('\n'), desc].filter(Boolean).join('\n\n');
  const coverUrl =
    m?.images?.webp?.large_image_url ||
    m?.images?.jpg?.large_image_url ||
    m?.images?.webp?.image_url ||
    m?.images?.jpg?.image_url ||
    '';

  return {
    title,
    url: sanitizeOptionalHttpUrl(m?.url || fallbackUrl),
    coverUrl: sanitizeOptionalHttpUrl(coverUrl),
    synopsis,
    mediaType: mapExternalMediaType(m?.type || 'Manga'),
    status: mapExternalStatus(m?.status),
    genres,
    chapters: [],
  };
}
