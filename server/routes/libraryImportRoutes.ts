import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from '../auth.ts';
import { safeFetchPublicUrl } from '../ssrf.ts';
import {
  dedupeImportedItems,
  detectWebsiteSource,
  mapExternalMediaType,
  mapExternalStatus,
  normalizeImportedRating,
  parseBookmarksOrHtmlPage,
  parseLibraryCsv,
  parseLibraryJson,
  parseMyAnimeListXml,
  parseOpdsOrRssXml,
  sanitizeOptionalHttpUrl,
} from '../../src/shared/libraryImport.ts';
import { parseMangaFireHtmlListing } from '../../src/shared/mangaConnectors.ts';
import type { ImportedLibraryItem, LibraryImportPreviewResult } from '../../src/shared/types.ts';

export const libraryImportRoutes = Router();

const importRequestSchema = z.object({
  url: z.string().trim().max(1000).optional().default(''),
  provider: z.enum(['auto', 'anilist', 'myanimelist', 'mangadex']).optional().default('auto'),
  username: z.string().trim().max(80).optional().default(''),
  listType: z.enum(['MANGA', 'ANIME', 'BOTH']).optional().default('MANGA'),
});

const ANILIST_LIST_QUERY = `
query ($userName: String!, $type: MediaType!) {
  MediaListCollection(userName: $userName, type: $type) {
    lists {
      name
      entries {
        status
        progress
        score(format: POINT_10)
        notes
        media {
          id
          type
          format
          countryOfOrigin
          chapters
          episodes
          siteUrl
          title {
            english
            romaji
            native
          }
          coverImage {
            large
            medium
          }
        }
      }
    }
  }
}
`;

export async function fetchAniListReadingLibrary(
  username: string,
  listType: 'MANGA' | 'ANIME' | 'BOTH',
): Promise<LibraryImportPreviewResult> {
  const cleanUser = username.trim();
  if (!cleanUser) throw new Error('Enter an AniList username.');

  const types: Array<'MANGA' | 'ANIME'> = listType === 'BOTH' ? ['MANGA', 'ANIME'] : [listType];
  const collected: ImportedLibraryItem[] = [];

  for (const mediaType of types) {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'AquaCommunityLibraryImporter/1.0',
      },
      body: JSON.stringify({
        query: ANILIST_LIST_QUERY,
        variables: { userName: cleanUser, type: mediaType },
      }),
      signal: AbortSignal.timeout(10000),
    });

    const json = (await res.json().catch(() => null)) as any;
    if (!res.ok || json?.errors?.length) {
      const msg = json?.errors?.[0]?.message || `AniList returned HTTP ${res.status}.`;
      throw new Error(`Unable to load AniList library for "${cleanUser}": ${msg}`);
    }

    const lists = json?.data?.MediaListCollection?.lists || [];
    for (const list of lists) {
      for (const entry of Array.isArray(list?.entries) ? list.entries : []) {
        const media = entry?.media || {};
        const title =
          media?.title?.english || media?.title?.romaji || media?.title?.native || '';
        if (!title) continue;
        collected.push({
          title,
          mediaType: mapExternalMediaType(media?.format || mediaType, media?.countryOfOrigin),
          status: mapExternalStatus(entry?.status),
          progress: Math.max(0, Number(entry?.progress) || 0),
          totalEpisodes:
            typeof media?.chapters === 'number' && media.chapters > 0
              ? media.chapters
              : typeof media?.episodes === 'number' && media.episodes > 0
                ? media.episodes
                : null,
          rating: normalizeImportedRating(entry?.score),
          coverUrl: sanitizeOptionalHttpUrl(media?.coverImage?.large || media?.coverImage?.medium),
          sourceUrl: sanitizeOptionalHttpUrl(media?.siteUrl) || `https://anilist.co/user/${encodeURIComponent(cleanUser)}`,
          notes:
            typeof entry?.notes === 'string' && entry.notes.trim()
              ? entry.notes.trim().slice(0, 500)
              : `Imported from AniList (${cleanUser})`,
        });
      }
    }
  }

  return {
    provider: 'anilist',
    sourceLabel: `AniList (${cleanUser})`,
    sourceUrl: `https://anilist.co/user/${encodeURIComponent(cleanUser)}/mangalist`,
    items: dedupeImportedItems(collected),
  };
}

export async function fetchMyAnimeListReadingLibrary(
  username: string,
  listType: 'MANGA' | 'ANIME' | 'BOTH',
): Promise<LibraryImportPreviewResult> {
  const cleanUser = username.trim();
  if (!cleanUser || !/^[a-zA-Z0-9_-]{2,40}$/.test(cleanUser)) {
    throw new Error('Enter a valid MyAnimeList username.');
  }

  const kinds: Array<'manga' | 'anime'> =
    listType === 'BOTH' ? ['manga', 'anime'] : listType === 'ANIME' ? ['anime'] : ['manga'];
  const collected: ImportedLibraryItem[] = [];
  const warnings: string[] = [];

  for (const kind of kinds) {
    const endpoint = `https://myanimelist.net/${kind}list/${encodeURIComponent(cleanUser)}/load.json?status=7&offset=0`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AquaCommunityLibraryImporter/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      warnings.push(
        `MyAnimeList ${kind} list returned HTTP ${res.status}. Ensure the list is Public or export MAL XML.`,
      );
      continue;
    }

    const rows = (await res.json().catch(() => null)) as any;
    if (!Array.isArray(rows)) {
      warnings.push(
        `MyAnimeList ${kind} list is private or unavailable via JSON. You can export your MAL XML file and upload it directly.`,
      );
      continue;
    }

    for (const row of rows.slice(0, 300)) {
      const title =
        kind === 'manga'
          ? String(row?.manga_title || row?.title || '')
          : String(row?.anime_title || row?.title || '');
      if (!title.trim()) continue;

      const pathUrl = kind === 'manga' ? row?.manga_url : row?.anime_url;
      const sourceUrl = pathUrl
        ? `https://myanimelist.net${String(pathUrl).startsWith('/') ? pathUrl : `/${pathUrl}`}`
        : `https://myanimelist.net/${kind}list/${encodeURIComponent(cleanUser)}`;
      const coverUrl = sanitizeOptionalHttpUrl(
        kind === 'manga' ? row?.manga_image_path : row?.anime_image_path,
      );

      collected.push({
        title,
        mediaType: kind === 'anime' ? 'Anime' : mapExternalMediaType(row?.manga_media_type_string || 'Manga'),
        status: mapExternalStatus(row?.status),
        progress: Math.max(
          0,
          Number(kind === 'manga' ? row?.num_read_chapters : row?.num_watched_episodes) || 0,
        ),
        totalEpisodes:
          Number(kind === 'manga' ? row?.manga_num_chapters : row?.anime_num_episodes) > 0
            ? Number(kind === 'manga' ? row?.manga_num_chapters : row?.anime_num_episodes)
            : null,
        rating: normalizeImportedRating(row?.score),
        coverUrl,
        sourceUrl: sanitizeOptionalHttpUrl(sourceUrl),
        notes: `Imported from MyAnimeList (${cleanUser})`,
      });
    }
  }

  const deduped = dedupeImportedItems(collected);
  if (deduped.length === 0 && warnings.length > 0) {
    throw new Error(warnings[0]);
  }

  return {
    provider: 'myanimelist',
    sourceLabel: `MyAnimeList (${cleanUser})`,
    sourceUrl: `https://myanimelist.net/mangalist/${encodeURIComponent(cleanUser)}`,
    items: deduped,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

export async function fetchMangaDexCustomList(listId: string): Promise<LibraryImportPreviewResult> {
  const cleanId = listId.trim();
  if (!/^[0-9a-fA-F-]{16,64}$/.test(cleanId)) {
    throw new Error('Invalid MangaDex custom list ID.');
  }

  const listRes = await fetch(`https://api.mangadex.org/list/${encodeURIComponent(cleanId)}`, {
    headers: { Accept: 'application/json', 'User-Agent': 'AquaCommunityLibraryImporter/1.0' },
    signal: AbortSignal.timeout(10000),
  });
  if (!listRes.ok) {
    throw new Error(`MangaDex list lookup returned HTTP ${listRes.status}. Make sure the list visibility is Public.`);
  }
  const listJson = (await listRes.json()) as any;
  const listName = String(listJson?.data?.attributes?.name || 'MangaDex List');
  const relationships = Array.isArray(listJson?.data?.relationships) ? listJson.data.relationships : [];
  const mangaIds: string[] = relationships
    .filter((r: any) => r?.type === 'manga' && typeof r?.id === 'string')
    .map((r: any) => r.id)
    .slice(0, 100);

  if (mangaIds.length === 0) {
    return {
      provider: 'mangadex',
      sourceLabel: `MangaDex: ${listName}`,
      sourceUrl: `https://mangadex.org/list/${encodeURIComponent(cleanId)}`,
      items: [],
    };
  }

  const qs = mangaIds.map((id) => `ids[]=${encodeURIComponent(id)}`).join('&');
  const mangaRes = await fetch(
    `https://api.mangadex.org/manga?limit=100&${qs}&includes[]=cover_art`,
    {
      headers: { Accept: 'application/json', 'User-Agent': 'AquaCommunityLibraryImporter/1.0' },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!mangaRes.ok) {
    throw new Error(`MangaDex series fetch returned HTTP ${mangaRes.status}.`);
  }
  const mangaJson = (await mangaRes.json()) as any;
  const rows = Array.isArray(mangaJson?.data) ? mangaJson.data : [];

  const items: ImportedLibraryItem[] = rows.map((m: any) => {
    const attrs = m?.attributes || {};
    const titleObj = attrs?.title || {};
    const title = titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || '';
    const coverRel = Array.isArray(m?.relationships)
      ? m.relationships.find((r: any) => r?.type === 'cover_art' && r?.attributes?.fileName)
      : null;
    const coverUrl = coverRel
      ? `https://uploads.mangadex.org/covers/${m.id}/${coverRel.attributes.fileName}.256.jpg`
      : '';
    return {
      title: String(title || ''),
      mediaType: mapExternalMediaType(
        attrs?.originalLanguage === 'ko' ? 'Manhwa' : attrs?.originalLanguage === 'zh' ? 'Manhua' : 'Manga',
      ),
      status: 'plan_to_watch',
      progress: 0,
      totalEpisodes: attrs?.lastChapter ? Number(attrs.lastChapter) || null : null,
      rating: null,
      coverUrl: sanitizeOptionalHttpUrl(coverUrl),
      sourceUrl: `https://mangadex.org/title/${m.id}`,
      notes: `Imported from MangaDex list "${listName}"`,
    };
  });

  return {
    provider: 'mangadex',
    sourceLabel: `MangaDex (${listName})`,
    sourceUrl: `https://mangadex.org/list/${encodeURIComponent(cleanId)}`,
    items: dedupeImportedItems(items),
  };
}

libraryImportRoutes.post('/library/import/url', requireAuth, async (req: AuthRequest, res) => {
  const parsed = importRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid import request.' });
  }

  const { url, provider, username, listType } = parsed.data;

  try {
    // 1. Direct provider + username path
    if (provider === 'anilist' && username) {
      const result = await fetchAniListReadingLibrary(username, listType);
      return res.json(result);
    }
    if (provider === 'myanimelist' && username) {
      const result = await fetchMyAnimeListReadingLibrary(username, listType);
      return res.json(result);
    }

    if (!url) {
      return res.status(400).json({ error: 'Enter a website URL or a public AniList / MyAnimeList username.' });
    }

    // 2. Auto-detect supported platform URLs
    let detected: ReturnType<typeof detectWebsiteSource>;
    try {
      detected = detectWebsiteSource(url);
    } catch {
      return res.status(400).json({ error: 'Enter a valid URL starting with https:// or http://' });
    }

    if (detected.kind === 'anilist' && detected.username) {
      const result = await fetchAniListReadingLibrary(
        detected.username,
        listType === 'BOTH' ? 'BOTH' : detected.listType || listType,
      );
      return res.json(result);
    }

    if (detected.kind === 'myanimelist' && detected.username) {
      const result = await fetchMyAnimeListReadingLibrary(
        detected.username,
        listType === 'BOTH' ? 'BOTH' : detected.listType || listType,
      );
      return res.json(result);
    }

    if (detected.kind === 'mangadex' && detected.listId) {
      const result = await fetchMangaDexCustomList(detected.listId);
      return res.json(result);
    }

    // 3. Generic public website / OPDS / RSS / JSON / CSV / HTML fetch with strict SSRF checks
    const fetched = await safeFetchPublicUrl(detected.url);
    const trimmed = fetched.text.trim();
    const ct = fetched.contentType;
    const hostname = new URL(fetched.finalUrl).hostname;

    if (ct.includes('application/json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const items = parseLibraryJson(fetched.text, fetched.finalUrl);
      return res.json({
        provider: 'json',
        sourceLabel: `${hostname} (JSON)`,
        sourceUrl: fetched.finalUrl,
        items,
      } satisfies LibraryImportPreviewResult);
    }

    if (/<myanimelist[\s>]/i.test(trimmed)) {
      const items = parseMyAnimeListXml(fetched.text);
      return res.json({
        provider: 'myanimelist',
        sourceLabel: `${hostname} (MAL XML)`,
        sourceUrl: fetched.finalUrl,
        items,
      } satisfies LibraryImportPreviewResult);
    }

    if (ct.includes('xml') || ct.includes('rss') || ct.includes('atom') || /^<\?xml/i.test(trimmed) || /<(?:feed|rss)[\s>]/i.test(trimmed)) {
      const feed = parseOpdsOrRssXml(fetched.text, fetched.finalUrl);
      return res.json({
        provider: feed.provider,
        sourceLabel: `${hostname} (${feed.provider.toUpperCase()})`,
        sourceUrl: fetched.finalUrl,
        items: feed.items,
      } satisfies LibraryImportPreviewResult);
    }

    if (ct.includes('text/csv') || fetched.finalUrl.toLowerCase().endsWith('.csv')) {
      const items = parseLibraryCsv(fetched.text);
      return res.json({
        provider: 'csv',
        sourceLabel: `${hostname} (CSV)`,
        sourceUrl: fetched.finalUrl,
        items,
      } satisfies LibraryImportPreviewResult);
    }

    if (detected.kind === 'mangafire') {
      const mfItems = parseMangaFireHtmlListing(
        fetched.text,
        fetched.finalUrl,
        'builtin_mangafire',
        'MangaFire',
      );
      if (mfItems.length > 0) {
        return res.json({
          provider: 'mangafire',
          sourceLabel: 'MangaFire (mangafire.to)',
          sourceUrl: fetched.finalUrl,
          items: mfItems.map((item) => ({
            title: item.title,
            mediaType: item.mediaType,
            status: 'plan_to_watch',
            progress: item.latestChapterNumber || 0,
            totalEpisodes: null,
            rating: null,
            coverUrl: item.coverUrl,
            sourceUrl: item.url,
            notes: item.description,
          })),
        } satisfies LibraryImportPreviewResult);
      }
    }

    const htmlResult = parseBookmarksOrHtmlPage(fetched.text, fetched.finalUrl);
    return res.json({
      provider: detected.kind === 'mangafire' ? 'mangafire' : htmlResult.provider,
      sourceLabel: detected.kind === 'mangafire' ? 'MangaFire (mangafire.to)' : hostname,
      sourceUrl: fetched.finalUrl,
      items: htmlResult.items,
    } satisfies LibraryImportPreviewResult);
  } catch (err: any) {
    const msg = err?.message || 'Unable to import reading library from the target website.';
    const isInputErr =
      msg.includes('valid URL') ||
      msg.includes('http://') ||
      msg.includes('Localhost') ||
      msg.includes('private') ||
      msg.includes('credentials') ||
      msg.includes('username');
    return res.status(isInputErr ? 400 : 502).json({ error: msg });
  }
});
