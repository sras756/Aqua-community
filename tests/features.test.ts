import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';

process.env.AQUA_DB_PATH = ':memory:';

import dns from 'node:dns/promises';
import express from 'express';
import {
  parseBookmarksOrHtmlPage,
  parseLibraryCsv,
  parseLibraryJson,
  parseMyAnimeListXml,
  parseOpdsOrRssXml,
} from '../src/shared/libraryImport.ts';
import {
  buildConnectorBrowseUrl,
  inferConnectorPreset,
  parseMangaFireHtmlListing,
  parseMangaFireSeriesDetailHtml,
} from '../src/shared/mangaConnectors.ts';

const { adminAuth } = await import('../server/auth.ts');
const { sqlite } = await import('../server/db.ts');
const { isPrivateOrBlockedIp } = await import('../server/ssrf.ts');
const { newsletterRoutes } = await import('../server/routes/newsletterRoutes.ts');
const { mangaRoutes } = await import('../server/routes/mangaRoutes.ts');
const { publicSystemRoutes } = await import('../server/routes/publicSystemRoutes.ts');
const { devToolsRoutes } = await import('../server/routes/devToolsRoutes.ts');
const { socialRoutes } = await import('../server/routes/socialRoutes.ts');
const { libraryImportRoutes } = await import('../server/routes/libraryImportRoutes.ts');
const { connectorRoutes } = await import('../server/routes/connectorRoutes.ts');
const { collectionRoutes } = await import('../server/routes/collectionRoutes.ts');
const { communityRoutes } = await import('../server/routes/communityRoutes.ts');

let server: http.Server;
let baseUrl = '';
const originalVerifyIdToken = adminAuth.verifyIdToken.bind(adminAuth);
const originalFetch = globalThis.fetch;

before(async () => {
  (adminAuth as any).verifyIdToken = async (token: string) => {
    if (token === 'test-valid-token') {
      return {
        uid: 'uid_creator_test',
        email: 'creator@example.com',
        email_verified: true,
        name: 'Test Creator',
        picture: '',
      };
    }
    if (token === 'test-other-token') {
      return {
        uid: 'uid_other_test',
        email: 'other@example.com',
        email_verified: true,
        name: 'Other User',
        picture: '',
      };
    }
    throw new Error('Invalid token');
  };

  const app = express();
  app.use(express.json());
  app.use('/api', newsletterRoutes);
  app.use('/api', mangaRoutes);
  app.use('/api', publicSystemRoutes);
  app.use('/api', devToolsRoutes);
  app.use('/api', socialRoutes);
  app.use('/api', libraryImportRoutes);
  app.use('/api', connectorRoutes);
  app.use('/api', collectionRoutes);
  app.use('/api', communityRoutes);

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  (adminAuth as any).verifyIdToken = originalVerifyIdToken;
  globalThis.fetch = originalFetch;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Newsletter, Manga Reader, Public System & PageSpeed Quota Fallback', () => {
  it('supports newsletter subscribe, status lookup, and unsubscribe', async () => {
    const subRes = await fetch(`${baseUrl}/api/newsletter/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'Reader@Example.com',
        topics: ['community', 'manga'],
        frequency: 'weekly',
      }),
    });
    assert.equal(subRes.status, 201);
    const subData = (await subRes.json()) as any;
    assert.equal(subData.subscription.email, 'reader@example.com');
    assert.equal(subData.subscription.status, 'active');

    const statusRes = await fetch(
      `${baseUrl}/api/newsletter/status?email=${encodeURIComponent('reader@example.com')}`,
    );
    assert.equal(statusRes.status, 200);
    const statusData = (await statusRes.json()) as any;
    assert.equal(statusData.subscription.topics.length, 2);

    const unsubRes = await fetch(`${baseUrl}/api/newsletter/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'reader@example.com' }),
    });
    assert.equal(unsubRes.status, 200);
    const unsubData = (await unsubRes.json()) as any;
    assert.equal(unsubData.subscription.status, 'unsubscribed');
  });

  it('creates manga series, chapters, reads chapters, and saves reading progress', async () => {
    const createSeriesRes = await fetch(`${baseUrl}/api/manga`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Azure Ink Chronicles',
        format: 'Manhwa',
        readingMode: 'vertical',
        status: 'Ongoing',
        genres: ['Action', 'Fantasy'],
        synopsis: 'An original vertical scroll webtoon created for Aqua Studio testing.',
      }),
    });
    assert.equal(createSeriesRes.status, 201);
    const createdSeries = ((await createSeriesRes.json()) as any).series;
    assert.equal(createdSeries.format, 'Manhwa');

    const createChapterRes = await fetch(`${baseUrl}/api/manga/${createdSeries.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 1,
        title: 'Prologue in Blue',
        authorNote: 'First chapter uploaded!',
        pages: ['/api/uploads/med_sample_1', '/api/uploads/med_sample_2'],
      }),
    });
    assert.equal(createChapterRes.status, 201);
    const chapter = ((await createChapterRes.json()) as any).chapter;
    assert.equal(chapter.pageCount, 2);

    const readChapterRes = await fetch(
      `${baseUrl}/api/manga/${createdSeries.slug}/chapters/${chapter.id}`,
    );
    assert.equal(readChapterRes.status, 200);
    const readData = (await readChapterRes.json()) as any;
    assert.equal(readData.chapter.pages.length, 2);
    assert.equal(readData.series.viewsCount, 1);

    const bookmarkRes = await fetch(`${baseUrl}/api/manga/${createdSeries.id}/bookmark`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(bookmarkRes.status, 200);
    const bookmarkData = (await bookmarkRes.json()) as any;
    assert.equal(bookmarkData.bookmarked, true);
    assert.equal(bookmarkData.likesCount, 1);

    const progRes = await fetch(`${baseUrl}/api/manga/${createdSeries.id}/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ chapterId: chapter.id, pageIndex: 1 }),
    });
    assert.equal(progRes.status, 200);
  });

  it('saves and serves Public System settings and creator directory feed', async () => {
    const putRes = await fetch(`${baseUrl}/api/public-system/me`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        username: 'creator_one',
        displayName: 'Creator One',
        creatorFocus: 'full_stack',
        publicHeadline: 'Building web tools & drawing indie manga',
        showInDirectory: true,
        showWatchlists: true,
        showMangaWorks: true,
        showShowcaseProjects: true,
        showReputation: true,
        allowSearchIndexing: true,
      }),
    });
    assert.equal(putRes.status, 200);
    const putData = (await putRes.json()) as any;
    assert.equal(putData.settings.creatorFocus, 'full_stack');

    const dirRes = await fetch(`${baseUrl}/api/public-system/directory`);
    assert.equal(dirRes.status, 200);
    const dirData = (await dirRes.json()) as any;
    assert.ok(dirData.creators.some((c: any) => c.username === 'creator_one'));

    const userFeedRes = await fetch(`${baseUrl}/api/public-system/user/creator_one`);
    assert.equal(userFeedRes.status, 200);
    const feedData = (await userFeedRes.json()) as any;
    assert.equal(feedData.profile.username, 'creator_one');
    assert.equal(feedData.mangaWorks.length, 1);
  });

  it('falls back gracefully to Direct HTTP Probe when Google PageSpeed returns 429 quota exceeded', async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      if (urlStr.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      if (urlStr.includes('pagespeedonline')) {
        return new Response(
          JSON.stringify({
            error: {
              code: 429,
              message:
                "Quota exceeded for quota metric 'Queries' and limit 'Queries per day' of service 'pagespeedonline.googleapis.com' for consumer 'project_number:583797351490'.",
            },
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        '<!doctype html><html lang="en"><head><title>Example Site</title><meta name="description" content="Fast public site"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Hello</h1></body></html>',
        {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
            'Strict-Transport-Security': 'max-age=31536000',
          },
        },
      );
    }) as typeof fetch;

    const res = await fetch(`${baseUrl}/api/dev-tools/pagespeed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        url: 'https://example.com',
        strategy: 'mobile',
      }),
    });

    assert.equal(res.status, 200);
    const data = (await res.json()) as any;
    assert.equal(data.mode, 'direct-probe');
    assert.equal(data.statusCode, 200);
    assert.equal(data.seoAndHtml.title, 'Example Site');
    assert.ok(data.quotaFallbackReason.includes('quota'));

    // Also verify cached PageSpeed report is served without calling Google API
    sqlite
      .prepare(
        `INSERT INTO pagespeed_cache (cache_key, url, strategy, payload_json, fetched_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        'desktop:https://example.com/',
        'https://example.com/',
        'desktop',
        JSON.stringify({
          mode: 'pagespeed',
          finalUrl: 'https://example.com/',
          strategy: 'desktop',
          fetchTime: new Date().toISOString(),
          lighthouseVersion: '12.0.0',
          scores: { performance: 98, accessibility: 100, bestPractices: 100, seo: 100 },
          vitals: [],
          opportunities: [],
        }),
        new Date().toISOString(),
      );

    const cachedRes = await fetch(`${baseUrl}/api/dev-tools/pagespeed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        url: 'https://example.com/',
        strategy: 'desktop',
      }),
    });
    assert.equal(cachedRes.status, 200);
    const cachedData = (await cachedRes.json()) as any;
    assert.equal(cachedData.cached, true);
    assert.equal(cachedData.scores.performance, 98);
  });

  it('forwards custom PageSpeed API key when supplied and validates key format', async () => {
    const badKeyRes = await fetch(`${baseUrl}/api/dev-tools/pagespeed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        url: 'https://example.org',
        strategy: 'mobile',
        apiKey: 'short',
      }),
    });
    assert.equal(badKeyRes.status, 400);

    let capturedPsiUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      if (urlStr.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      if (urlStr.includes('pagespeedonline')) {
        capturedPsiUrl = urlStr;
        return new Response(
          JSON.stringify({
            id: 'https://example.org/',
            lighthouseResult: {
              finalUrl: 'https://example.org/',
              lighthouseVersion: '12.2.0',
              fetchTime: new Date().toISOString(),
              categories: {
                performance: { score: 0.96 },
                accessibility: { score: 0.99 },
                'best-practices': { score: 1 },
                seo: { score: 1 },
              },
              audits: {},
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    const psiRes = await fetch(`${baseUrl}/api/dev-tools/pagespeed`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        url: 'https://example.org',
        strategy: 'mobile',
        forceRefresh: true,
        apiKey: 'AIzaSyTestCustomPageSpeedKey12345',
      }),
    });

    assert.equal(psiRes.status, 200);
    const psiData = (await psiRes.json()) as any;
    assert.equal(psiData.scores.performance, 96);
    assert.ok(capturedPsiUrl.includes('key=AIzaSyTestCustomPageSpeedKey12345'));
  });

  it('publishes posts for free on POST /api/posts without payment fields', async () => {
    const now = new Date().toISOString();
    sqlite
      .prepare('UPDATE users SET username = ?, username_lower = ? WHERE uid = ?')
      .run('creator_one', 'creator_one', 'uid_creator_test');
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO communities (
          id, slug, name, division, category, description, visibility, join_policy,
          post_approval_required, allowed_post_types_json, owner_uid, member_count, post_count, created_at, updated_at
        ) VALUES ('com_test_1', 'test-dev', 'Test Dev', 'technology', 'Web Development', 'Test community for free post publishing', 'public', 'open', 0, '["text"]', 'uid_creator_test', 1, 0, ?, ?)`,
      )
      .run(now, now);

    const freePost = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        communityId: 'com_test_1',
        postType: 'text',
        title: 'Free Discussion Thread',
        body: 'Published directly without any publishing fee or payment fields.',
      }),
    });
    assert.equal(freePost.status, 201);
    const postData = (await freePost.json()) as any;
    assert.equal(postData.post.title, 'Free Discussion Thread');
    assert.equal(postData.post.isPinned, false);
    assert.equal(postData.transaction, undefined);
  });

  it('supports Manga Publisher metadata, draft/scheduled chapter workflow, analytics, reviews, and chapter comments', async () => {
    // 1. Create series with publisher metadata
    const sRes = await fetch(`${baseUrl}/api/manga`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Chronicle of Starlight',
        format: 'Manga',
        readingMode: 'rtl',
        status: 'Ongoing',
        releaseSchedule: 'Biweekly',
        publicationImprint: 'Starlight Indie Press',
        language: 'English',
        licenseType: 'Aqua Exclusive',
        genres: ['Sci-Fi', 'Drama'],
        synopsis: 'Serialized original manga showcasing publisher workflows and reader reviews.',
      }),
    });
    assert.equal(sRes.status, 201);
    const series = ((await sRes.json()) as any).series;
    assert.equal(series.releaseSchedule, 'Biweekly');
    assert.equal(series.publicationImprint, 'Starlight Indie Press');
    assert.equal(series.licenseType, 'Aqua Exclusive');

    // 2. Create 1 published chapter and 1 draft chapter
    const pubChRes = await fetch(`${baseUrl}/api/manga/${series.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 1,
        title: 'Starfall Departure',
        publishStatus: 'published',
        pages: ['/api/uploads/star_1'],
      }),
    });
    assert.equal(pubChRes.status, 201);
    const pubCh = ((await pubChRes.json()) as any).chapter;

    const draftChRes = await fetch(`${baseUrl}/api/manga/${series.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 2,
        title: 'Hidden Draft Chapter',
        publishStatus: 'draft',
        pages: ['/api/uploads/star_2'],
      }),
    });
    assert.equal(draftChRes.status, 201);
    const draftCh = ((await draftChRes.json()) as any).chapter;

    // Public viewer only sees published chapter
    const publicDetail = await fetch(`${baseUrl}/api/manga/${series.slug}`);
    assert.equal(publicDetail.status, 200);
    const pubData = (await publicDetail.json()) as any;
    assert.equal(pubData.chapters.length, 1);

    // Owner with ?includeDrafts=1 sees both published and draft chapters
    const ownerDetail = await fetch(`${baseUrl}/api/manga/${series.slug}?includeDrafts=1`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(ownerDetail.status, 200);
    assert.equal(((await ownerDetail.json()) as any).chapters.length, 2);

    // 3. Submit reader review (other user) and verify rating summary
    const revRes = await fetch(`${baseUrl}/api/manga/${series.id}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({
        rating: 5,
        body: 'Crisp paneling and great pacing!',
      }),
    });
    assert.equal(revRes.status, 201);
    const revJson = (await revRes.json()) as any;
    assert.equal(revJson.avgRating, 5);
    assert.equal(revJson.reviewsCount, 1);

    // 4. Post and read chapter discussion comment
    const cmtRes = await fetch(`${baseUrl}/api/manga/${series.id}/chapters/${pubCh.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({ body: 'Awesome opening spread!' }),
    });
    assert.equal(cmtRes.status, 201);
    const cmtsList = await fetch(`${baseUrl}/api/manga/${series.id}/chapters/${pubCh.id}/comments`);
    assert.equal(((await cmtsList.json()) as any).comments.length, 1);

    // 5. Publisher analytics summarizes series, draft chapters, reviews
    const analyticsRes = await fetch(`${baseUrl}/api/manga/publisher/analytics`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(analyticsRes.status, 200);
    const { analytics } = (await analyticsRes.json()) as any;
    assert.ok(analytics.totalSeries >= 1);
    assert.ok(analytics.draftChapters >= 1);
    assert.ok(analytics.totalReviews >= 1);

    // 6. Publish the draft chapter now -> becomes visible publicly
    const pubNowRes = await fetch(`${baseUrl}/api/manga/${series.id}/chapters/${draftCh.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ publishStatus: 'published' }),
    });
    assert.equal(pubNowRes.status, 200);
    const afterPubDetail = await fetch(`${baseUrl}/api/manga/${series.slug}`);
    assert.equal(((await afterPubDetail.json()) as any).chapters.length, 2);
  });

  it('parses MyAnimeList XML, OPDS/RSS, CSV, Tachiyomi/AniList JSON, and HTML Bookmarks cleanly', () => {
    const malXml = `<?xml version="1.0" encoding="UTF-8" ?>
      <myanimelist>
        <manga>
          <manga_mangadb_id>2</manga_mangadb_id>
          <manga_title><![CDATA[Berserk &amp; Golden Age]]></manga_title>
          <my_read_chapters>180</my_read_chapters>
          <manga_chapters>375</manga_chapters>
          <my_score>10</my_score>
          <my_status>Reading</my_status>
          <my_comments>Masterpiece</my_comments>
        </manga>
      </myanimelist>`;
    const malItems = parseMyAnimeListXml(malXml);
    assert.equal(malItems.length, 1);
    assert.equal(malItems[0].title, 'Berserk & Golden Age');
    assert.equal(malItems[0].status, 'watching');
    assert.equal(malItems[0].progress, 180);
    assert.equal(malItems[0].totalEpisodes, 375);
    assert.equal(malItems[0].rating, 10);

    const opdsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Witch Hat Atelier</title>
          <link rel="alternate" href="/manga/witch-hat-atelier"/>
          <link rel="http://opds-spec.org/image" href="https://cdn.example.com/wha.jpg"/>
          <summary>Magical manga</summary>
        </entry>
      </feed>`;
    const opdsParsed = parseOpdsOrRssXml(opdsXml, 'https://catalog.example.org/opds');
    assert.equal(opdsParsed.provider, 'opds');
    assert.equal(opdsParsed.items.length, 1);
    assert.equal(opdsParsed.items[0].sourceUrl, 'https://catalog.example.org/manga/witch-hat-atelier');
    assert.equal(opdsParsed.items[0].coverUrl, 'https://cdn.example.com/wha.jpg');

    const csvText = `title,type,status,chapters_read,total_chapters,score,url\n"Solo Leveling",manhwa,completed,179,179,9,https://reader.example.org/solo-leveling\n`;
    const csvItems = parseLibraryCsv(csvText);
    assert.equal(csvItems.length, 1);
    assert.equal(csvItems[0].mediaType, 'Manhwa');
    assert.equal(csvItems[0].status, 'completed');
    assert.equal(csvItems[0].progress, 179);

    const mihonJson = JSON.stringify({
      backupManga: [
        {
          title: 'Omniscient Reader',
          url: '/manga/omniscient-reader',
          thumbnailUrl: 'https://img.example.org/orv.jpg',
          chapters: [{ read: true }, { read: true }, { read: false }],
          status: 1,
        },
      ],
    });
    const mihonItems = parseLibraryJson(mihonJson, 'https://mihon.example.org');
    assert.equal(mihonItems.length, 1);
    assert.equal(mihonItems[0].progress, 2);
    assert.equal(mihonItems[0].totalEpisodes, 3);
    assert.equal(mihonItems[0].sourceUrl, 'https://mihon.example.org/manga/omniscient-reader');

    const bookmarksHtml = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><A HREF="https://mangadex.org/title/123">Kagurabachi - Chapter 25</A>
        <DT><A HREF="javascript:alert(1)">Malicious Bookmark</A>
      </DL><p>`;
    const htmlParsed = parseBookmarksOrHtmlPage(bookmarksHtml);
    assert.equal(htmlParsed.provider, 'html');
    assert.equal(htmlParsed.items.length, 1);
    assert.equal(htmlParsed.items[0].title, 'Kagurabachi');
    assert.equal(htmlParsed.items[0].progress, 25);
  });

  it('enforces auth and SSRF protections on /api/library/import/url, imports external libraries, and saves to watchlists', async () => {
    assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
    assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
    assert.equal(isPrivateOrBlockedIp('::ffff:127.0.0.1'), true);
    assert.equal(isPrivateOrBlockedIp('93.184.216.34'), false);

    // Unauthenticated call must fail with 401
    const unauthRes = await originalFetch(`${baseUrl}/api/library/import/url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://anilist.co/user/demo/mangalist' }),
    });
    assert.equal(unauthRes.status, 401);

    // SSRF targets must be rejected with 400
    const blockedUrls = [
      'http://127.0.0.1:3000/secret',
      'http://169.254.169.254/latest/meta-data/',
      'http://localhost:8080/admin',
      'http://user:pass@example.com/list',
      'ftp://example.com/list.xml',
    ];
    for (const blocked of blockedUrls) {
      const ssrfRes = await originalFetch(`${baseUrl}/api/library/import/url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: blocked }),
      });
      assert.equal(ssrfRes.status, 400, `Expected 400 for blocked URL ${blocked}`);
    }

    const originalDnsLookup = dns.lookup;
    (dns as any).lookup = async () => [{ address: '93.184.216.34', family: 4 }];
    globalThis.fetch = (async (input: any, init?: RequestInit) => {
      const targetUrl = typeof input === 'string' ? input : input?.url || '';
      if (targetUrl.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      if (targetUrl === 'https://graphql.anilist.co') {
        return new Response(
          JSON.stringify({
            data: {
              MediaListCollection: {
                lists: [
                  {
                    name: 'Reading',
                    entries: [
                      {
                        status: 'CURRENT',
                        progress: 42,
                        score: 9,
                        notes: 'Weekly favorite',
                        media: {
                          id: 101,
                          type: 'MANGA',
                          format: 'MANGA',
                          countryOfOrigin: 'KR',
                          chapters: 120,
                          episodes: null,
                          siteUrl: 'https://anilist.co/manga/101',
                          title: { english: 'The Horizon', romaji: 'The Horizon', native: '' },
                          coverImage: { large: 'https://s4.anilist.co/horizon.jpg', medium: '' },
                        },
                      },
                    ],
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (targetUrl === 'https://external-library.example.org/opds.xml') {
        const xmlBody = `<?xml version="1.0" encoding="utf-8"?>
          <feed xmlns="http://www.w3.org/2005/Atom">
            <entry>
              <title>Dandadan</title>
              <link rel="alternate" href="https://external-library.example.org/read/dandadan"/>
              <summary>Chapter 140 ongoing</summary>
            </entry>
          </feed>`;
        return new Response(xmlBody, {
          status: 200,
          headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
        });
      }
      throw new Error(`Unexpected external fetch in test: ${targetUrl}`);
    }) as typeof fetch;

    try {
      // 1. AniList URL auto-detection
      const aniRes = await originalFetch(`${baseUrl}/api/library/import/url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: 'https://anilist.co/user/MangaFan/mangalist' }),
      });
      assert.equal(aniRes.status, 200);
      const aniJson = (await aniRes.json()) as any;
      assert.equal(aniJson.provider, 'anilist');
      assert.equal(aniJson.items.length, 1);
      assert.equal(aniJson.items[0].title, 'The Horizon');
      assert.equal(aniJson.items[0].mediaType, 'Manhwa');
      assert.equal(aniJson.items[0].progress, 42);

      // 2. External OPDS feed via SSRF-safe fetcher
      const opdsRes = await originalFetch(`${baseUrl}/api/library/import/url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: 'https://external-library.example.org/opds.xml' }),
      });
      assert.equal(opdsRes.status, 200);
      const opdsJson = (await opdsRes.json()) as any;
      assert.equal(opdsJson.provider, 'opds');
      assert.equal(opdsJson.items[0].title, 'Dandadan');

      // 3. Persist imported entry into user's Aqua watchlist
      const importedItem = aniJson.items[0];
      const saveRes = await originalFetch(`${baseUrl}/api/watchlists`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({
          mediaType: importedItem.mediaType,
          title: importedItem.title,
          coverUrl: importedItem.coverUrl,
          status: importedItem.status,
          progress: importedItem.progress,
          totalEpisodes: importedItem.totalEpisodes,
          rating: importedItem.rating,
          notes: importedItem.notes,
          isFavourite: false,
          visibility: 'public',
        }),
      });
      assert.equal(saveRes.status, 201);
      const savedEntry = ((await saveRes.json()) as any).item;
      assert.equal(savedEntry.title, 'The Horizon');
      assert.equal(savedEntry.progress, 42);
    } finally {
      globalThis.fetch = originalFetch;
      (dns as any).lookup = originalDnsLookup;
    }
  });

  it('supports built-in MangaFire (https://mangafire.to) connector, custom website connectors, live browse, and chapter parsing', async () => {
    const preset = inferConnectorPreset('https://mangafire.to');
    assert.equal(preset.name, 'MangaFire');
    assert.equal(preset.baseUrl, 'https://mangafire.to');
    assert.equal(preset.connectorType, 'mangafire');
    assert.equal(preset.searchPathTemplate, '/filter?keyword={query}');
    assert.equal(
      buildConnectorBrowseUrl(
        {
          baseUrl: preset.baseUrl,
          catalogUrl: preset.catalogUrl,
          searchPathTemplate: preset.searchPathTemplate,
          connectorType: preset.connectorType,
        },
        'Sakamoto Days',
      ),
      'https://mangafire.to/filter?keyword=Sakamoto%20Days',
    );

    const sampleListingHtml = `
      <div class="inner">
        <div class="unit">
          <div class="inner">
            <a class="poster" href="/manga/sakamoto-dayss.261w"><img data-src="https://static.mangafire.to/saka.jpg" alt="Sakamoto Days"/></a>
            <div class="info">
              <div><span class="type">Manga</span></div>
              <a href="/manga/sakamoto-dayss.261w">Sakamoto Days</a>
              <ul class="content"><li><a href="/read/sakamoto-dayss.261w/en/chapter-190">Chap 190</a></li></ul>
            </div>
          </div>
        </div>
      </div>`;
    const parsedCards = parseMangaFireHtmlListing(
      sampleListingHtml,
      'https://mangafire.to',
      'builtin_mangafire',
      'MangaFire',
    );
    assert.equal(parsedCards.length, 1);
    assert.equal(parsedCards[0].title, 'Sakamoto Days');
    assert.equal(parsedCards[0].url, 'https://mangafire.to/manga/sakamoto-dayss.261w');
    assert.equal(parsedCards[0].latestChapterNumber, 190);

    const sampleSeriesHtml = `
      <html>
        <head><meta property="og:image" content="https://static.mangafire.to/saka.jpg"/></head>
        <body>
          <h1>Sakamoto Days</h1>
          <div class="synopsis">Taro Sakamoto was the ultimate assassin.</div>
          <a href="/type/manga">Manga</a>
          <a href="/genre/action">Action</a>
          <a href="/genre/comedy">Comedy</a>
          <span>Status: Ongoing</span>
          <a href="/read/sakamoto-dayss.261w/en/chapter-190">Chapter 190: Final Test</a>
          <a href="/read/sakamoto-dayss.261w/en/chapter-189">Chapter 189</a>
        </body>
      </html>`;
    const detail = parseMangaFireSeriesDetailHtml(
      sampleSeriesHtml,
      'https://mangafire.to/manga/sakamoto-dayss.261w',
    );
    assert.equal(detail.title, 'Sakamoto Days');
    assert.deepEqual(detail.genres, ['Action', 'Comedy']);
    assert.equal(detail.chapters.length, 2);
    assert.equal(detail.chapters[0].chapterNumber, 190);

    // 1. Public GET /api/connectors includes MangaFire (https://mangafire.to) out of the box
    const listRes = await originalFetch(`${baseUrl}/api/connectors`);
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as any;
    const mangaFireBuiltIn = listJson.connectors.find((c: any) => c.baseUrl === 'https://mangafire.to');
    assert.ok(mangaFireBuiltIn);
    assert.equal(mangaFireBuiltIn.id, 'builtin_mangafire');

    // 2. Creating custom connector rejects unauthenticated & private/local URLs
    const unauthPost = await originalFetch(`${baseUrl}/api/connectors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://custom-manga.example.org' }),
    });
    assert.equal(unauthPost.status, 401);

    const localPost = await originalFetch(`${baseUrl}/api/connectors`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ url: 'http://127.0.0.1:9000' }),
    });
    assert.equal(localPost.status, 400);

    const originalDnsLookup = dns.lookup;
    (dns as any).lookup = async () => [{ address: '93.184.216.34', family: 4 }];
    globalThis.fetch = (async (input: any, init?: RequestInit) => {
      const targetUrl = typeof input === 'string' ? input : input?.url || '';
      if (targetUrl.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      if (targetUrl.startsWith('https://mangafire.to/filter')) {
        return new Response(sampleListingHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      if (targetUrl === 'https://mangafire.to/manga/sakamoto-dayss.261w') {
        return new Response(sampleSeriesHtml, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      throw new Error(`Unexpected fetch in connector test: ${targetUrl}`);
    }) as typeof fetch;

    try {
      // 3. Create, duplicate-check, toggle, and delete a custom website connector
      const createRes = await originalFetch(`${baseUrl}/api/connectors`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: 'https://custom-scans.example.org/opds' }),
      });
      assert.equal(createRes.status, 201);
      const created = ((await createRes.json()) as any).connector;
      assert.equal(created.connectorType, 'opds');
      assert.equal(created.baseUrl, 'https://custom-scans.example.org');

      // Other user cannot modify or delete creator's connector
      const otherDel = await originalFetch(`${baseUrl}/api/connectors/${created.id}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-other-token' },
      });
      assert.equal(otherDel.status, 403);

      // 4. Browse MangaFire & inspect series chapters via /api/connectors/builtin_mangafire/*
      const browseRes = await originalFetch(`${baseUrl}/api/connectors/builtin_mangafire/browse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ query: 'Sakamoto' }),
      });
      assert.equal(browseRes.status, 200);
      const browseJson = (await browseRes.json()) as any;
      assert.equal(browseJson.items.length, 1);
      assert.equal(browseJson.items[0].title, 'Sakamoto Days');

      const seriesRes = await originalFetch(`${baseUrl}/api/connectors/builtin_mangafire/series`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: 'https://mangafire.to/manga/sakamoto-dayss.261w' }),
      });
      assert.equal(seriesRes.status, 200);
      const seriesJson = (await seriesRes.json()) as any;
      assert.equal(seriesJson.detail.chapters.length, 2);

      // Series detail rejects cross-origin URLs not belonging to MangaFire
      const crossOriginRes = await originalFetch(`${baseUrl}/api/connectors/builtin_mangafire/series`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: 'https://evil.example.org/manga/x' }),
      });
      assert.equal(crossOriginRes.status, 400);

      // Owner deletes custom connector cleanly
      const delRes = await originalFetch(`${baseUrl}/api/connectors/${created.id}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-valid-token' },
      });
      assert.equal(delRes.status, 200);
    } finally {
      globalThis.fetch = originalFetch;
      (dns as any).lookup = originalDnsLookup;
    }
  });

  it('supports enhanced manga metadata (alternative titles, demographic, credits, chapter volumes) and AniList/Jikan connectors', async () => {
    // 1. Create series with alternativeTitles, demographic, authorCredit, artistCredit
    const createRes = await originalFetch(`${baseUrl}/api/manga`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Starfall Chronicles',
        alternativeTitles: ['Hoshi no Kioku', '星降る記憶'],
        format: 'Manga',
        readingMode: 'rtl',
        status: 'Ongoing',
        demographic: 'Seinen',
        authorCredit: 'Kenji Sato',
        artistCredit: 'Aoi Takahashi',
        genres: ['Sci-Fi', 'Drama'],
        synopsis: 'Astronomers uncover lost signals beyond the outer rings.',
      }),
    });
    assert.equal(createRes.status, 201);
    const createdSeries = ((await createRes.json()) as any).series;
    assert.deepEqual(createdSeries.alternativeTitles, ['Hoshi no Kioku', '星降る記憶']);
    assert.equal(createdSeries.demographic, 'Seinen');
    assert.equal(createdSeries.authorCredit, 'Kenji Sato');
    assert.equal(createdSeries.artistCredit, 'Aoi Takahashi');

    // 2. Filter by demographic & search by alternative title / artist credit
    const filterRes = await originalFetch(
      `${baseUrl}/api/manga?demographic=Seinen&q=${encodeURIComponent('Hoshi no Kioku')}`,
    );
    assert.equal(filterRes.status, 200);
    const filtered = ((await filterRes.json()) as any).series;
    assert.ok(filtered.some((s: any) => s.id === createdSeries.id));

    const wrongDemoRes = await originalFetch(`${baseUrl}/api/manga?demographic=Kodomo&q=Starfall`);
    assert.equal(wrongDemoRes.status, 200);
    assert.equal(((await wrongDemoRes.json()) as any).series.length, 0);

    // 3. Create chapter with volumeNumber, update it, and clear it back to null
    const chRes = await originalFetch(`${baseUrl}/api/manga/${createdSeries.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        volumeNumber: 1,
        chapterNumber: 1,
        title: 'First Signal',
        pages: ['https://cdn.example.org/p1.jpg'],
      }),
    });
    assert.equal(chRes.status, 201);
    const ch = ((await chRes.json()) as any).chapter;
    assert.equal(ch.volumeNumber, 1);

    const chClearRes = await originalFetch(`${baseUrl}/api/manga/${createdSeries.id}/chapters/${ch.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ volumeNumber: null }),
    });
    assert.equal(chClearRes.status, 200);
    assert.equal(((await chClearRes.json()) as any).chapter.volumeNumber, null);

    // 4. Built-in AniList & MyAnimeList (Jikan) connectors are listed & browseable
    const listRes = await originalFetch(`${baseUrl}/api/connectors`);
    assert.equal(listRes.status, 200);
    const connectors = ((await listRes.json()) as any).connectors;
    assert.ok(connectors.some((c: any) => c.id === 'builtin_anilist'));
    assert.ok(connectors.some((c: any) => c.id === 'builtin_jikan'));

    const originalDnsLookup = dns.lookup;
    (dns as any).lookup = async () => [{ address: '93.184.216.34', family: 4 }];
    globalThis.fetch = (async (input: any, init?: RequestInit) => {
      const targetUrl = typeof input === 'string' ? input : input?.url || '';
      if (targetUrl.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      if (targetUrl === 'https://graphql.anilist.co') {
        const bodyObj = JSON.parse(String(init?.body || '{}'));
        if (bodyObj?.variables?.id) {
          return new Response(
            JSON.stringify({
              data: {
                Media: {
                  id: 105778,
                  siteUrl: 'https://anilist.co/manga/105778',
                  countryOfOrigin: 'JP',
                  format: 'MANGA',
                  status: 'FINISHED',
                  chapters: 116,
                  volumes: 12,
                  genres: ['Action', 'Drama'],
                  synonyms: ['Dungeon Meshi'],
                  title: { english: 'Delicious in Dungeon', romaji: 'Dungeon Meshi', native: 'ダンジョン飯' },
                  coverImage: { extraLarge: 'https://s4.anilist.co/dung.jpg' },
                  description: 'Adventurers cook monsters to survive.',
                  staff: { edges: [{ role: 'Story & Art', node: { name: { full: 'Ryoko Kui' } } }] },
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            data: {
              Page: {
                media: [
                  {
                    id: 105778,
                    siteUrl: 'https://anilist.co/manga/105778',
                    countryOfOrigin: 'JP',
                    format: 'MANGA',
                    status: 'FINISHED',
                    chapters: 116,
                    title: { english: 'Delicious in Dungeon', romaji: 'Dungeon Meshi' },
                    coverImage: { large: 'https://s4.anilist.co/dung.jpg' },
                    description: 'Adventurers cook monsters to survive.',
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (targetUrl.startsWith('https://api.jikan.moe/v4/manga?')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                mal_id: 2,
                url: 'https://myanimelist.net/manga/2/Berserk',
                title: 'Berserk',
                title_english: 'Berserk',
                type: 'Manga',
                chapters: null,
                status: 'Publishing',
                synopsis: 'Guts, a former mercenary now known as the Black Swordsman.',
                images: { webp: { large_image_url: 'https://cdn.myanimelist.net/berserk.webp' } },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (targetUrl === 'https://api.jikan.moe/v4/manga/2/full') {
        return new Response(
          JSON.stringify({
            data: {
              mal_id: 2,
              url: 'https://myanimelist.net/manga/2/Berserk',
              title: 'Berserk',
              title_english: 'Berserk',
              title_japanese: 'ベルセルク',
              type: 'Manga',
              chapters: null,
              volumes: 42,
              status: 'Publishing',
              synopsis: 'Dark fantasy classic.',
              authors: [{ name: 'Miura, Kentarou' }],
              genres: [{ name: 'Action' }, { name: 'Fantasy' }],
              demographics: [{ name: 'Seinen' }],
              images: { webp: { large_image_url: 'https://cdn.myanimelist.net/berserk.webp' } },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch in AniList/Jikan test: ${targetUrl}`);
    }) as typeof fetch;

    try {
      const aniBrowse = await originalFetch(`${baseUrl}/api/connectors/builtin_anilist/browse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ query: 'Dungeon' }),
      });
      assert.equal(aniBrowse.status, 200);
      const aniBrowseJson = (await aniBrowse.json()) as any;
      assert.equal(aniBrowseJson.items[0].title, 'Delicious in Dungeon');

      const aniSeries = await originalFetch(`${baseUrl}/api/connectors/builtin_anilist/series`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: 'https://anilist.co/manga/105778' }),
      });
      assert.equal(aniSeries.status, 200);
      const aniSeriesJson = (await aniSeries.json()) as any;
      assert.equal(aniSeriesJson.detail.status, 'Completed');
      assert.ok(aniSeriesJson.detail.synopsis.includes('Ryoko Kui'));

      const jikanBrowse = await originalFetch(`${baseUrl}/api/connectors/builtin_jikan/browse`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ query: 'Berserk' }),
      });
      assert.equal(jikanBrowse.status, 200);
      const jikanBrowseJson = (await jikanBrowse.json()) as any;
      assert.equal(jikanBrowseJson.items[0].title, 'Berserk');

      const jikanSeries = await originalFetch(`${baseUrl}/api/connectors/builtin_jikan/series`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({ url: 'https://myanimelist.net/manga/2/Berserk' }),
      });
      assert.equal(jikanSeries.status, 200);
      const jikanSeriesJson = (await jikanSeries.json()) as any;
      assert.ok(jikanSeriesJson.detail.genres.includes('Seinen'));
      assert.ok(jikanSeriesJson.detail.synopsis.includes('Miura, Kentarou'));
    } finally {
      globalThis.fetch = originalFetch;
      (dns as any).lookup = originalDnsLookup;
    }

    // Cleanup created series
    await originalFetch(`${baseUrl}/api/manga/${createdSeries.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
  });

  it('supports Curated Collections CRUD, privacy isolation, safe URL validation, and item count tracking', async () => {
    // 1. Unauthenticated creation and ?mine=1 are rejected with 401
    const unauthCreate = await originalFetch(`${baseUrl}/api/collections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Should Fail', visibility: 'private' }),
    });
    assert.equal(unauthCreate.status, 401);

    const unauthMine = await originalFetch(`${baseUrl}/api/collections?mine=1`);
    assert.equal(unauthMine.status, 401);

    // 2. Creator creates 1 public collection and 1 private collection
    const pubRes = await originalFetch(`${baseUrl}/api/collections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Best TypeScript & Manga Tools',
        description: 'Cross-division favorites for builders and readers.',
        division: 'technology',
        visibility: 'public',
      }),
    });
    assert.equal(pubRes.status, 201);
    const pubCol = ((await pubRes.json()) as any).collection;
    assert.equal(pubCol.visibility, 'public');
    assert.equal(pubCol.itemsCount, 0);

    const privRes = await originalFetch(`${baseUrl}/api/collections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Private Draft Shelf',
        description: 'Internal reading list',
        division: 'entertainment',
        visibility: 'private',
      }),
    });
    assert.equal(privRes.status, 201);
    const privCol = ((await privRes.json()) as any).collection;
    assert.equal(privCol.visibility, 'private');

    // 3. Public listing includes public collection and excludes private collection
    const publicListRes = await originalFetch(`${baseUrl}/api/collections`);
    assert.equal(publicListRes.status, 200);
    const publicList = ((await publicListRes.json()) as any).collections;
    assert.ok(publicList.some((c: any) => c.id === pubCol.id));
    assert.ok(!publicList.some((c: any) => c.id === privCol.id));

    // Owner ?mine=1 sees both collections; other user cannot open private collection detail
    const mineListRes = await originalFetch(`${baseUrl}/api/collections?mine=1`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(mineListRes.status, 200);
    const mineList = ((await mineListRes.json()) as any).collections;
    assert.ok(mineList.some((c: any) => c.id === privCol.id));

    const otherPrivDetail = await originalFetch(`${baseUrl}/api/collections/${privCol.id}`, {
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(otherPrivDetail.status, 403);

    // 4. Reject unsafe URLs (javascript: and protocol-relative //evil.com)
    for (const badUrl of ['javascript:alert(1)', '//evil.example.com/phish']) {
      const badItemRes = await originalFetch(`${baseUrl}/api/collections/${pubCol.id}/items`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-valid-token',
        },
        body: JSON.stringify({
          itemType: 'link',
          title: 'Unsafe link',
          url: badUrl,
        }),
      });
      assert.equal(badItemRes.status, 400, `Expected 400 for unsafe URL ${badUrl}`);
    }

    // 5. Non-owner cannot add items or edit/delete collection
    const otherAddRes = await originalFetch(`${baseUrl}/api/collections/${pubCol.id}/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({
        itemType: 'link',
        title: 'Unauthorized item',
        url: 'https://example.org',
      }),
    });
    assert.equal(otherAddRes.status, 403);

    // 6. Owner adds a relative internal link and an https item; verifies itemsCount increments
    const addRelRes = await originalFetch(`${baseUrl}/api/collections/${pubCol.id}/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        itemType: 'manga',
        targetId: 'manga_demo_1',
        title: 'Azure Ink Chronicles',
        subtitle: 'Manhwa · Ongoing',
        url: '/manga',
        note: 'Great pacing reference',
      }),
    });
    assert.equal(addRelRes.status, 201);
    const addedJson = (await addRelRes.json()) as any;
    assert.equal(addedJson.collection.itemsCount, 1);

    // Duplicate targetId in same collection returns 409
    const dupRes = await originalFetch(`${baseUrl}/api/collections/${pubCol.id}/items`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        itemType: 'manga',
        targetId: 'manga_demo_1',
        title: 'Azure Ink Chronicles',
        url: '/manga',
      }),
    });
    assert.equal(dupRes.status, 409);

    // Delete item decrements itemsCount back to 0
    const delItemRes = await originalFetch(
      `${baseUrl}/api/collections/${pubCol.id}/items/${addedJson.item.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-valid-token' },
      },
    );
    assert.equal(delItemRes.status, 200);

    const detailAfterDel = await originalFetch(`${baseUrl}/api/collections/${pubCol.id}`);
    const detailJson = (await detailAfterDel.json()) as any;
    assert.equal(detailJson.collection.itemsCount, 0);
    assert.equal(detailJson.collection.items.length, 0);

    // Edit and delete collections
    const patchRes = await originalFetch(`${baseUrl}/api/collections/${pubCol.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ title: 'Updated TS & Manga Collection' }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal(((await patchRes.json()) as any).collection.title, 'Updated TS & Manga Collection');

    for (const cid of [pubCol.id, privCol.id]) {
      const delColRes = await originalFetch(`${baseUrl}/api/collections/${cid}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-valid-token' },
      });
      assert.equal(delColRes.status, 200);
    }
  });

  it('serves Manga Release Schedule (future scheduled chapters only, ongoing series, and signed-in readerProgress)', async () => {
    const createSeriesRes = await originalFetch(`${baseUrl}/api/manga`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Tidal Horizon Schedule Test',
        format: 'Manga',
        readingMode: 'rtl',
        status: 'Ongoing',
        releaseSchedule: 'Weekly',
        genres: ['Adventure', 'Fantasy'],
        synopsis: 'Testing upcoming scheduled chapter feed and reader reading progress tracking.',
      }),
    });
    assert.equal(createSeriesRes.status, 201);
    const series = ((await createSeriesRes.json()) as any).series;

    const futureIso = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
    const pastIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

    // 1. Create a future scheduled chapter (should appear)
    const schedFutureRes = await originalFetch(`${baseUrl}/api/manga/${series.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 3,
        title: 'Upcoming Chapter 3',
        publishStatus: 'scheduled',
        scheduledFor: futureIso,
        pages: ['/api/uploads/sched_future_1'],
      }),
    });
    assert.equal(schedFutureRes.status, 201);
    const futureCh = ((await schedFutureRes.json()) as any).chapter;

    // 2. Create a past scheduled chapter & a draft chapter (should NOT appear in upcoming scheduledChapters)
    await originalFetch(`${baseUrl}/api/manga/${series.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 1,
        title: 'Already Released Chapter 1',
        publishStatus: 'scheduled',
        scheduledFor: pastIso,
        pages: ['/api/uploads/sched_past_1'],
      }),
    });

    await originalFetch(`${baseUrl}/api/manga/${series.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 4,
        title: 'Private Draft Chapter 4',
        publishStatus: 'draft',
        pages: ['/api/uploads/sched_draft_1'],
      }),
    });

    // Save reading progress for creator on Chapter 1
    await originalFetch(`${baseUrl}/api/manga/${series.id}/progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ chapterId: futureCh.id, pageIndex: 0 }),
    });

    // Anonymous / signed-out schedule omits readerProgress
    const anonRes = await originalFetch(`${baseUrl}/api/manga/schedule`);
    assert.equal(anonRes.status, 200);
    const anonJson = (await anonRes.json()) as any;
    assert.equal(anonJson.readerProgress, null);
    assert.ok(anonJson.scheduledChapters.some((c: any) => c.chapterId === futureCh.id));
    assert.ok(!anonJson.scheduledChapters.some((c: any) => c.title === 'Already Released Chapter 1'));
    assert.ok(!anonJson.scheduledChapters.some((c: any) => c.title === 'Private Draft Chapter 4'));
    assert.ok(anonJson.ongoingSeries.some((s: any) => s.id === series.id));

    // Signed-in schedule includes real readerProgress
    const authRes = await originalFetch(`${baseUrl}/api/manga/schedule`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(authRes.status, 200);
    const authJson = (await authRes.json()) as any;
    assert.ok(authJson.readerProgress);
    assert.ok(authJson.readerProgress.inProgressCount >= 1);
    assert.ok(authJson.readerProgress.recentProgress.some((p: any) => p.seriesId === series.id));

    await originalFetch(`${baseUrl}/api/manga/${series.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
  });

  it('persists and validates community customization fields (accentColor, memberLabel, defaults, requireFlair, customLinks)', async () => {
    const now = new Date().toISOString();
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO users (
          uid, username, username_lower, display_name, email, email_verified,
          bio, avatar_url, cover_url, reputation, role, is_suspended,
          privacy_json, notification_prefs_json, theme, social_links_json,
          achievements_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, '', '', '', 0, 'user', 0, '{}', '{}', 'light', '{}', '[]', ?, ?)`,
      )
      .run('uid_creator_test', 'test_creator', 'test_creator', 'Test Creator', 'creator@example.com', now, now);

    const createRes = await originalFetch(`${baseUrl}/api/communities`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        slug: 'custom-builders',
        name: 'Custom Builders',
        division: 'technology',
        category: 'Web development',
        description: 'A community for testing rich customization options.',
        visibility: 'public',
        joinPolicy: 'open',
        postApprovalRequired: false,
        acceptedGuidelines: true,
      }),
    });
    assert.equal(createRes.status, 201);

    // Invalid accentColor should return 400
    const badPatch = await originalFetch(`${baseUrl}/api/communities/custom-builders`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        name: 'Custom Builders',
        description: 'A community for testing rich customization options.',
        iconUrl: '',
        bannerUrl: '',
        accentColor: 'not-a-hex',
        visibility: 'public',
        joinPolicy: 'open',
        postApprovalRequired: false,
        allowedPostTypes: ['text', 'showcase'],
        rules: [],
      }),
    });
    assert.equal(badPatch.status, 400);

    // Valid customization PATCH
    const goodPatch = await originalFetch(`${baseUrl}/api/communities/custom-builders`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        name: 'Custom Builders Guild',
        description: 'A customized community space for web builders and creators.',
        iconUrl: '',
        bannerUrl: '',
        welcomeMessage: 'Welcome builders!',
        flairs: ['Showcase', 'Question'],
        isArchived: false,
        accentColor: '#4f46e5',
        memberLabel: 'Builders',
        defaultSort: 'new',
        layoutDensity: 'compact',
        requireFlair: true,
        postingGuideline: 'Include a live URL or repository link in showcase posts.',
        customLinks: [
          { id: 'lnk_1', label: 'Documentation', url: 'https://react.dev' },
        ],
        visibility: 'public',
        joinPolicy: 'open',
        postApprovalRequired: false,
        allowedPostTypes: ['text', 'showcase'],
        rules: [],
      }),
    });
    assert.equal(goodPatch.status, 200);
    const updated = ((await goodPatch.json()) as any).community;
    assert.equal(updated.accentColor, '#4f46e5');
    assert.equal(updated.memberLabel, 'Builders');
    assert.equal(updated.defaultSort, 'new');
    assert.equal(updated.layoutDensity, 'compact');
    assert.equal(updated.requireFlair, true);
    assert.equal(updated.postingGuideline, 'Include a live URL or repository link in showcase posts.');
    assert.equal(updated.customLinks.length, 1);
    assert.equal(updated.customLinks[0].label, 'Documentation');

    const getRes = await originalFetch(`${baseUrl}/api/communities/custom-builders`);
    assert.equal(getRes.status, 200);
    const detail = ((await getRes.json()) as any).community;
    assert.equal(detail.accentColor, '#4f46e5');
    assert.equal(detail.memberLabel, 'Builders');
    assert.equal(detail.requireFlair, true);
  });
});
