import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';

process.env.AQUA_DB_PATH = ':memory:';

import express from 'express';

const { adminAuth } = await import('../server/auth.ts');
const { sqlite } = await import('../server/db.ts');
const { newsletterRoutes } = await import('../server/routes/newsletterRoutes.ts');
const { mangaRoutes } = await import('../server/routes/mangaRoutes.ts');
const { publicSystemRoutes } = await import('../server/routes/publicSystemRoutes.ts');
const { devToolsRoutes } = await import('../server/routes/devToolsRoutes.ts');

let server: http.Server;
let baseUrl = '';
const originalVerifyIdToken = adminAuth.verifyIdToken.bind(adminAuth);
const originalFetch = globalThis.fetch;

before(async () => {
  (adminAuth as any).verifyIdToken = async (token: string) => {
    if (token !== 'test-valid-token') {
      throw new Error('Invalid token');
    }
    return {
      uid: 'uid_creator_test',
      email: 'creator@example.com',
      email_verified: true,
      name: 'Test Creator',
      picture: '',
    };
  };

  const app = express();
  app.use(express.json());
  app.use('/api', newsletterRoutes);
  app.use('/api', mangaRoutes);
  app.use('/api', publicSystemRoutes);
  app.use('/api', devToolsRoutes);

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
});
