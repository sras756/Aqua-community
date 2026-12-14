import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import { sqlite } from '../db.ts';
import { newId } from '../helpers.ts';
import { safeFetchPublicUrl, validatePublicHttpUrl } from '../ssrf.ts';
import {
  ANILIST_MANGA_BROWSE_QUERY,
  ANILIST_MANGA_DETAIL_QUERY,
  BUILTIN_MANGA_CONNECTORS,
  buildConnectorBrowseUrl,
  inferConnectorPreset,
  normalizeConnectorBaseUrl,
  parseAniListBrowseResponse,
  parseAniListSeriesDetailResponse,
  parseGenericConnectorCatalog,
  parseJikanBrowseResponse,
  parseJikanSeriesDetailResponse,
  parseMangaFireSeriesDetailHtml,
} from '../../src/shared/mangaConnectors.ts';
import { mapExternalMediaType, sanitizeOptionalHttpUrl } from '../../src/shared/libraryImport.ts';
import type {
  ConnectorSeriesDetail,
  ConnectorTitleItem,
  MangaWebsiteConnector,
} from '../../src/shared/types.ts';

export const connectorRoutes = Router();

const createConnectorSchema = z.object({
  url: z.string().trim().min(4).max(500),
  name: z.string().trim().max(80).optional().default(''),
  searchPathTemplate: z.string().trim().max(200).optional(),
  defaultMediaType: z.string().trim().max(40).optional(),
});

const updateConnectorSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  searchPathTemplate: z.string().trim().max(200).optional(),
  defaultMediaType: z.string().trim().max(40).optional(),
});

const browseSchema = z.object({
  query: z.string().trim().max(120).optional().default(''),
  pageUrl: z.string().trim().max(500).optional().default(''),
});

const seriesDetailSchema = z.object({
  url: z.string().trim().min(8).max(600),
});

function mapConnectorRow(row: Record<string, any>): MangaWebsiteConnector {
  return {
    id: row.id,
    ownerUid: row.owner_uid,
    name: row.name,
    baseUrl: row.base_url,
    connectorType: row.connector_type,
    searchPathTemplate: row.search_path_template || '',
    catalogUrl: row.catalog_url,
    defaultMediaType: row.default_media_type || 'Manga',
    isBuiltIn: false,
    status: row.status === 'disabled' ? 'disabled' : 'active',
    lastSyncedAt: row.last_synced_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function findConnectorById(id: string, viewerUid?: string): MangaWebsiteConnector | null {
  const builtin = BUILTIN_MANGA_CONNECTORS.find((c) => c.id === id);
  if (builtin) return builtin;
  if (!viewerUid) return null;
  const row = sqlite
    .prepare('SELECT * FROM manga_website_connectors WHERE id = ? AND owner_uid = ?')
    .get(id, viewerUid) as Record<string, any> | undefined;
  return row ? mapConnectorRow(row) : null;
}

connectorRoutes.get('/connectors', optionalAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser?.uid;
  const customRows = uid
    ? (sqlite
        .prepare('SELECT * FROM manga_website_connectors WHERE owner_uid = ? ORDER BY created_at DESC')
        .all(uid) as Record<string, any>[])
    : [];
  const customConnectors = customRows.map(mapConnectorRow);
  res.json({
    connectors: [...BUILTIN_MANGA_CONNECTORS, ...customConnectors],
  });
});

connectorRoutes.post('/connectors', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createConnectorSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid website connector payload.' });
  }

  const uid = req.currentUser!.uid;
  const d = parsed.data;

  let baseUrl: string;
  let preset: ReturnType<typeof inferConnectorPreset>;
  try {
    baseUrl = normalizeConnectorBaseUrl(d.url);
    await validatePublicHttpUrl(d.url);
    preset = inferConnectorPreset(d.url, d.name);
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Enter a valid public https:// or http:// website URL.' });
  }

  const existing = sqlite
    .prepare('SELECT id FROM manga_website_connectors WHERE owner_uid = ? AND lower(base_url) = lower(?)')
    .get(uid, preset.baseUrl) as { id: string } | undefined;
  if (existing) {
    return res.status(409).json({ error: `Website ${preset.baseUrl} is already in your connectors.` });
  }

  const searchPathTemplate =
    d.searchPathTemplate !== undefined && d.searchPathTemplate.trim()
      ? d.searchPathTemplate.trim()
      : preset.searchPathTemplate;
  if (searchPathTemplate && !searchPathTemplate.startsWith('/')) {
    return res.status(400).json({ error: 'Search path template must start with / (for example /filter?keyword={query}).' });
  }

  const id = newId('con');
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO manga_website_connectors (
        id, owner_uid, name, base_url, connector_type, search_path_template,
        catalog_url, default_media_type, status, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, ?, ?)`,
    )
    .run(
      id,
      uid,
      preset.name,
      preset.baseUrl,
      preset.connectorType,
      searchPathTemplate,
      preset.catalogUrl,
      d.defaultMediaType || preset.defaultMediaType,
      now,
      now,
    );

  const created = sqlite
    .prepare('SELECT * FROM manga_website_connectors WHERE id = ?')
    .get(id) as Record<string, any>;
  res.status(201).json({ connector: mapConnectorRow(created) });
});

connectorRoutes.patch('/connectors/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '');
  if (BUILTIN_MANGA_CONNECTORS.some((c) => c.id === id)) {
    return res.status(400).json({ error: 'Built-in website connectors cannot be modified.' });
  }
  const existing = sqlite
    .prepare('SELECT * FROM manga_website_connectors WHERE id = ?')
    .get(id) as Record<string, any> | undefined;
  if (!existing) return res.status(404).json({ error: 'Connector not found.' });
  if (existing.owner_uid !== req.currentUser!.uid) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const parsed = updateConnectorSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
  }
  const d = parsed.data;
  if (d.searchPathTemplate && !d.searchPathTemplate.startsWith('/')) {
    return res.status(400).json({ error: 'Search path template must start with /.' });
  }

  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE manga_website_connectors
       SET name = ?, status = ?, search_path_template = ?, default_media_type = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      d.name ?? existing.name,
      d.status ?? existing.status,
      d.searchPathTemplate ?? existing.search_path_template,
      d.defaultMediaType ?? existing.default_media_type,
      now,
      id,
    );

  const updated = sqlite
    .prepare('SELECT * FROM manga_website_connectors WHERE id = ?')
    .get(id) as Record<string, any>;
  res.json({ connector: mapConnectorRow(updated) });
});

connectorRoutes.delete('/connectors/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '');
  if (BUILTIN_MANGA_CONNECTORS.some((c) => c.id === id)) {
    return res.status(400).json({ error: 'Built-in website connectors cannot be deleted.' });
  }
  const existing = sqlite
    .prepare('SELECT owner_uid FROM manga_website_connectors WHERE id = ?')
    .get(id) as { owner_uid: string } | undefined;
  if (!existing) return res.status(404).json({ error: 'Connector not found.' });
  if (existing.owner_uid !== req.currentUser!.uid) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  sqlite.prepare('DELETE FROM manga_website_connectors WHERE id = ?').run(id);
  res.json({ deleted: true });
});

connectorRoutes.post('/connectors/:id/browse', requireAuth, async (req: AuthRequest, res) => {
  const connector = findConnectorById(String(req.params.id || ''), req.currentUser!.uid);
  if (!connector) return res.status(404).json({ error: 'Website connector not found.' });
  if (connector.status === 'disabled') {
    return res.status(400).json({ error: 'This website connector is currently paused.' });
  }

  const parsed = browseSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid browse parameters.' });
  }

  const { query, pageUrl } = parsed.data;

  try {
    // MangaDex uses official JSON API for clean results
    if (connector.connectorType === 'mangadex' && !pageUrl) {
      const apiUrl = query
        ? `https://api.mangadex.org/manga?limit=24&title=${encodeURIComponent(query)}&order[followedCount]=desc&includes[]=cover_art`
        : 'https://api.mangadex.org/manga?limit=24&order[followedCount]=desc&includes[]=cover_art';
      const fetched = await safeFetchPublicUrl(apiUrl, { accept: 'application/json' });
      const json = JSON.parse(fetched.text) as any;
      const rows = Array.isArray(json?.data) ? json.data : [];
      const items: ConnectorTitleItem[] = rows.map((m: any) => {
        const attrs = m?.attributes || {};
        const titleObj = attrs?.title || {};
        const title = String(titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || '');
        const coverRel = Array.isArray(m?.relationships)
          ? m.relationships.find((r: any) => r?.type === 'cover_art' && r?.attributes?.fileName)
          : null;
        const coverUrl = coverRel
          ? `https://uploads.mangadex.org/covers/${m.id}/${coverRel.attributes.fileName}.256.jpg`
          : '';
        const latestNum = attrs?.lastChapter ? Number(attrs.lastChapter) || null : null;
        return {
          title,
          url: `https://mangadex.org/title/${m.id}`,
          coverUrl: sanitizeOptionalHttpUrl(coverUrl),
          mediaType: mapExternalMediaType(
            attrs?.originalLanguage === 'ko' ? 'Manhwa' : attrs?.originalLanguage === 'zh' ? 'Manhua' : 'Manga',
          ),
          latestChapter: latestNum ? `Ch. ${latestNum}` : '',
          latestChapterNumber: latestNum,
          description: String(attrs?.description?.en || '').slice(0, 220),
          connectorId: connector.id,
          connectorName: connector.name,
        };
      });
      return res.json({
        connector,
        fetchedUrl: query
          ? `https://mangadex.org/titles?q=${encodeURIComponent(query)}`
          : 'https://mangadex.org/titles',
        items: items.filter((i) => i.title),
      });
    }

    if (connector.connectorType === 'anilist' && !pageUrl) {
      const gqlRes = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query: ANILIST_MANGA_BROWSE_QUERY,
          variables: query ? { search: query, sort: ['POPULARITY_DESC'] } : { sort: ['TRENDING_DESC'] },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!gqlRes.ok) {
        throw new Error(`AniList returned HTTP ${gqlRes.status}`);
      }
      const json = (await gqlRes.json()) as any;
      const items = parseAniListBrowseResponse(json, connector);
      return res.json({
        connector,
        fetchedUrl: query
          ? `https://anilist.co/search/manga?search=${encodeURIComponent(query)}`
          : 'https://anilist.co/search/manga/trending',
        items,
      });
    }

    if (connector.connectorType === 'jikan' && !pageUrl) {
      const apiUrl = query
        ? `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(query)}&limit=24&sfw`
        : 'https://api.jikan.moe/v4/top/manga?limit=24';
      const fetched = await safeFetchPublicUrl(apiUrl, { accept: 'application/json' });
      const json = JSON.parse(fetched.text) as any;
      const items = parseJikanBrowseResponse(json, connector);
      return res.json({
        connector,
        fetchedUrl: query
          ? `https://myanimelist.net/manga.php?q=${encodeURIComponent(query)}`
          : 'https://myanimelist.net/topmanga.php',
        items,
      });
    }

    const targetUrl = buildConnectorBrowseUrl(connector, query, pageUrl);
    const fetched = await safeFetchPublicUrl(targetUrl);
    const items = parseGenericConnectorCatalog(
      fetched.text,
      fetched.contentType,
      fetched.finalUrl,
      connector,
    );

    if (!connector.isBuiltIn) {
      sqlite
        .prepare('UPDATE manga_website_connectors SET last_synced_at = ? WHERE id = ?')
        .run(new Date().toISOString(), connector.id);
    }

    return res.json({
      connector,
      fetchedUrl: fetched.finalUrl,
      items,
    });
  } catch (err: any) {
    const msg = err?.message || `Unable to reach ${connector.name}.`;
    const isInputErr =
      msg.includes('domain') ||
      msg.includes('http://') ||
      msg.includes('Localhost') ||
      msg.includes('private') ||
      msg.includes('credentials');
    return res.status(isInputErr ? 400 : 502).json({
      error: `${msg} You can still open ${connector.baseUrl} directly in your browser or import saved bookmarks.`,
    });
  }
});

connectorRoutes.post('/connectors/:id/series', requireAuth, async (req: AuthRequest, res) => {
  const connector = findConnectorById(String(req.params.id || ''), req.currentUser!.uid);
  if (!connector) return res.status(404).json({ error: 'Website connector not found.' });

  const parsed = seriesDetailSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid series URL is required.' });
  }

  try {
    const targetUrl = new URL(parsed.data.url);
    const baseOrigin = new URL(connector.baseUrl).origin;
    if (targetUrl.origin !== baseOrigin) {
      return res.status(400).json({ error: 'Series URL must match the selected website connector domain.' });
    }

    let detail: ConnectorSeriesDetail;

    if (connector.connectorType === 'anilist') {
      const idMatch = targetUrl.pathname.match(/^\/manga\/(\d+)/);
      if (!idMatch) {
        return res.status(400).json({ error: 'Invalid AniList manga URL.' });
      }
      const gqlRes = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query: ANILIST_MANGA_DETAIL_QUERY,
          variables: { id: Number(idMatch[1]) },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!gqlRes.ok) {
        throw new Error(`AniList returned HTTP ${gqlRes.status}`);
      }
      const json = (await gqlRes.json()) as any;
      detail = parseAniListSeriesDetailResponse(json, targetUrl.toString());
    } else if (connector.connectorType === 'jikan') {
      const idMatch = targetUrl.pathname.match(/^\/manga\/(\d+)/);
      if (!idMatch) {
        return res.status(400).json({ error: 'Invalid MyAnimeList manga URL.' });
      }
      const fetched = await safeFetchPublicUrl(`https://api.jikan.moe/v4/manga/${idMatch[1]}/full`, {
        accept: 'application/json',
      });
      const json = JSON.parse(fetched.text) as any;
      detail = parseJikanSeriesDetailResponse(json, targetUrl.toString());
    } else {
      const fetched = await safeFetchPublicUrl(targetUrl.toString());
      if (connector.connectorType === 'mangafire' || /mangafire\.to/i.test(fetched.finalUrl)) {
        detail = parseMangaFireSeriesDetailHtml(fetched.text, fetched.finalUrl);
      } else {
        const items = parseGenericConnectorCatalog(
          fetched.text,
          fetched.contentType,
          fetched.finalUrl,
          connector,
        );
        detail = {
          title: items[0]?.title || connector.name,
          url: fetched.finalUrl,
          coverUrl: items[0]?.coverUrl || '',
          synopsis: items[0]?.description || '',
          mediaType: items[0]?.mediaType || connector.defaultMediaType,
          status: 'Ongoing',
          genres: [],
          chapters: items.slice(0, 50).map((it) => ({
            label: it.title,
            chapterNumber: it.latestChapterNumber,
            url: it.url,
          })),
        };
      }
    }

    return res.json({ detail });
  } catch (err: any) {
    return res.status(502).json({
      error: err?.message || `Unable to load chapters from ${connector.name}.`,
    });
  }
});
