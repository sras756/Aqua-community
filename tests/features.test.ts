import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';

process.env.AQUA_DB_PATH = ':memory:';

import dns from 'node:dns/promises';
import express from 'express';
import {
  detectCardBrand,
  formatCardDigitsDisplay,
  formatExpiryInput,
  isValidLuhn,
  parseExpiryInput,
} from '../src/lib/cardUtils.ts';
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
const { adsRoutes } = await import('../server/routes/adsRoutes.ts');
const { walletRoutes } = await import('../server/routes/walletRoutes.ts');
const { paymentRoutes } = await import('../server/routes/paymentRoutes.ts');
const { socialRoutes } = await import('../server/routes/socialRoutes.ts');
const { libraryImportRoutes } = await import('../server/routes/libraryImportRoutes.ts');
const { connectorRoutes } = await import('../server/routes/connectorRoutes.ts');
const { collectionRoutes } = await import('../server/routes/collectionRoutes.ts');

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
  app.use('/api', adsRoutes);
  app.use('/api', walletRoutes);
  app.use('/api', paymentRoutes);
  app.use('/api', socialRoutes);
  app.use('/api', libraryImportRoutes);
  app.use('/api', connectorRoutes);
  app.use('/api', collectionRoutes);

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

  it('creates, filters, tracks, pauses, and deletes native sponsored ad posts with server fee enforcement', async () => {
    // Reject unsafe destination URL
    const badRes = await fetch(`${baseUrl}/api/ads`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        sponsorName: 'Aqua Studio',
        title: 'Bad link test',
        body: 'Should fail javascript URL validation.',
        destinationUrl: 'javascript:alert(1)',
        ctaLabel: 'Visit',
      }),
    });
    assert.equal(badRes.status, 400);

    // Reject creating sponsored ad without payment method / Google Pay receipt (402)
    const unpaidRes = await fetch(`${baseUrl}/api/ads`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        sponsorName: 'Aqua DevKit',
        title: 'Unpaid Ad Attempt',
        body: 'Should return 402 Payment Required when no payment method is supplied.',
        destinationUrl: 'https://aqua.example.com/devkit',
        campaignTier: 'spotlight',
      }),
    });
    assert.equal(unpaidRes.status, 402);

    // Save a masked payment method for creator
    const pmRes = await fetch(`${baseUrl}/api/payments/methods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        type: 'card',
        label: 'Studio Visa',
        brand: 'Visa',
        last4: '4242',
        expMonth: 12,
        expYear: 2028,
        billingName: 'Test Creator',
        setAsDefault: true,
      }),
    });
    assert.equal(pmRes.status, 201);
    const savedMethod = ((await pmRes.json()) as any).method;

    // Create active sponsored ad targeted to technology using spotlight tier ($15.00 = 1500 cents)
    const createRes = await fetch(`${baseUrl}/api/ads`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        sponsorName: 'Aqua DevKit',
        title: 'Ship Fast Diagnostics for Static & Full-Stack Web Apps',
        body: 'Inspect PageSpeed vitals and OSV security advisories right inside Aqua Studio.',
        destinationUrl: 'https://aqua.example.com/devkit',
        ctaLabel: 'Try DevKit',
        division: 'technology',
        category: 'Developer Tools',
        status: 'active',
        campaignTier: 'spotlight',
        paymentMethodId: savedMethod.id,
      }),
    });
    assert.equal(createRes.status, 201);
    const createJson = (await createRes.json()) as any;
    const created = createJson.ad;
    assert.equal(created.sponsorName, 'Aqua DevKit');
    assert.equal(created.division, 'technology');
    assert.equal(created.campaignTier, 'spotlight');
    assert.equal(created.feePaidCents, 1500);
    assert.ok(createJson.transaction?.id);

    // Division filtering returns ad in technology & all, excludes from entertainment
    const techAdsRes = await fetch(`${baseUrl}/api/ads?status=active&division=technology`);
    assert.equal(techAdsRes.status, 200);
    assert.equal(((await techAdsRes.json()) as any).ads.length, 1);

    const entAdsRes = await fetch(`${baseUrl}/api/ads?status=active&division=entertainment`);
    assert.equal(entAdsRes.status, 200);
    assert.equal(((await entAdsRes.json()) as any).ads.length, 0);

    // Impression, click, and like tracking
    const impRes = await fetch(`${baseUrl}/api/ads/${created.id}/impression`, { method: 'POST' });
    assert.equal(impRes.status, 200);
    assert.equal(((await impRes.json()) as any).impressionsCount, 1);

    const clickRes = await fetch(`${baseUrl}/api/ads/${created.id}/click`, { method: 'POST' });
    assert.equal(clickRes.status, 200);
    assert.equal(((await clickRes.json()) as any).clicksCount, 1);

    const likeRes = await fetch(`${baseUrl}/api/ads/${created.id}/like`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(likeRes.status, 200);
    const likeData = (await likeRes.json()) as any;
    assert.equal(likeData.liked, true);
    assert.equal(likeData.likesCount, 1);

    // Other user cannot modify or delete creator's ad
    const forbiddenPatch = await fetch(`${baseUrl}/api/ads/${created.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({ status: 'paused' }),
    });
    assert.equal(forbiddenPatch.status, 403);

    // Owner pauses ad -> removed from active feed list, still in mine=1
    const pauseRes = await fetch(`${baseUrl}/api/ads/${created.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ status: 'paused' }),
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(((await pauseRes.json()) as any).ad.status, 'paused');

    const activeAfterPause = await fetch(`${baseUrl}/api/ads?status=active&division=technology`);
    assert.equal(((await activeAfterPause.json()) as any).ads.length, 0);

    const mineRes = await fetch(`${baseUrl}/api/ads?mine=1&status=all`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(mineRes.status, 200);
    assert.equal(((await mineRes.json()) as any).ads.length, 1);

    // Delete ad
    const delRes = await fetch(`${baseUrl}/api/ads/${created.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(delRes.status, 200);
    assert.equal(((await delRes.json()) as any).deleted, true);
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

  it('supports Google Wallet Issuer Profile, 1-click verify, auto-issuer pass creation, state updates, and ownership checks', async () => {
    // Save user Issuer Profile
    const cfgRes = await fetch(`${baseUrl}/api/wallet/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        issuerId: '3388000000022123456',
        organizationName: 'Azure Manga Press',
        defaultAccentColor: '#4f46e5',
        defaultPassType: 'creator',
      }),
    });
    assert.equal(cfgRes.status, 200);
    const cfgData = (await cfgRes.json()) as any;
    assert.equal(cfgData.userConfig.issuerId, '3388000000022123456');
    assert.equal(cfgData.userConfig.organizationName, 'Azure Manga Press');

    // Missing OAuth wallet token or server SA returns 401 when issuing pass
    const unauthWallet = await fetch(`${baseUrl}/api/wallet/passes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        passType: 'creator',
        cardTitle: 'Aqua Creator Pass',
        header: 'Test Creator',
        subheader: '@creator_one',
        barcodeValue: 'https://aqua.example.com/u/creator_one',
        hexBackgroundColor: '#0284c7',
      }),
    });
    assert.equal(unauthWallet.status, 401);

    // Mock Google Wallet REST API endpoints (GET genericClass list for verify, 404 lookup + POST create + PATCH state)
    const walletCalls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input.toString();
      if (urlStr.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      if (urlStr.includes('walletobjects.googleapis.com')) {
        const method = init?.method || 'GET';
        walletCalls.push(`${method} ${urlStr}`);
        if (method === 'GET' && urlStr.includes('/genericClass?issuerId=')) {
          return new Response(JSON.stringify({ resources: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (method === 'GET' && urlStr.includes('/genericClass/')) {
          return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
        }
        return new Response(JSON.stringify({ id: 'mocked_ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return originalFetch(input, init);
    }) as typeof fetch;

    // Verify Wallet Connection works with saved Issuer Profile
    const verifyRes = await fetch(`${baseUrl}/api/wallet/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
        'X-Google-Wallet-Token': 'ya29.test-wallet-oauth-token',
      },
      body: JSON.stringify({}),
    });
    assert.equal(verifyRes.status, 200);
    const verifyJson = (await verifyRes.json()) as any;
    assert.equal(verifyJson.verification.ok, true);
    assert.equal(verifyJson.verification.authMode, 'oauth');
    assert.equal(verifyJson.verification.issuerId, '3388000000022123456');

    // Issue pass omitting issuerId in body -> automatically falls back to saved userConfig.issuerId
    const issueRes = await fetch(`${baseUrl}/api/wallet/passes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
        'X-Google-Wallet-Token': 'ya29.test-wallet-oauth-token',
      },
      body: JSON.stringify({
        passType: 'creator',
        cardTitle: 'Aqua Creator Pass',
        header: 'Test Creator',
        subheader: '@creator_one',
        barcodeValue: 'https://aqua.example.com/u/creator_one',
        hexBackgroundColor: '#4f46e5',
      }),
    });
    assert.equal(issueRes.status, 201);
    const issued = ((await issueRes.json()) as any).pass;
    assert.equal(issued.issuerId, '3388000000022123456');
    assert.equal(issued.syncedToGoogle, true);
    assert.equal(issued.state, 'ACTIVE');
    assert.ok(walletCalls.some((c) => c.includes('POST https://walletobjects.googleapis.com/walletobjects/v1/genericClass')));
    assert.ok(walletCalls.some((c) => c.includes('POST https://walletobjects.googleapis.com/walletobjects/v1/genericObject')));

    // Owner sees pass + saved userConfig in /api/wallet/status
    const statusRes = await fetch(`${baseUrl}/api/wallet/status`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(statusRes.status, 200);
    const statusData = (await statusRes.json()) as any;
    assert.equal(statusData.passes.length, 1);
    assert.equal(statusData.status.userConfig.organizationName, 'Azure Manga Press');

    // Other user cannot update pass state
    const forbiddenPatch = await fetch(`${baseUrl}/api/wallet/passes/${issued.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({ state: 'EXPIRED' }),
    });
    assert.equal(forbiddenPatch.status, 403);

    // Owner updates pass state to COMPLETED
    const patchStateRes = await fetch(`${baseUrl}/api/wallet/passes/${issued.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
        'X-Google-Wallet-Token': 'ya29.test-wallet-oauth-token',
      },
      body: JSON.stringify({ state: 'COMPLETED' }),
    });
    assert.equal(patchStateRes.status, 200);
    assert.equal(((await patchStateRes.json()) as any).pass.state, 'COMPLETED');
    assert.ok(walletCalls.some((c) => c.startsWith('PATCH https://walletobjects.googleapis.com/walletobjects/v1/genericObject/')));

    // Other user cannot delete creator's pass
    const forbiddenDel = await fetch(`${baseUrl}/api/wallet/passes/${issued.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(forbiddenDel.status, 403);

    // Owner deletes pass
    const delRes = await fetch(`${baseUrl}/api/wallet/passes/${issued.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(delRes.status, 200);
    assert.equal(((await delRes.json()) as any).deleted, true);
  });

  it('manages saved Payment Methods, billing ledger, refunds, and Google Pay Gateway configuration', async () => {
    // Add second payment method (Bank Account)
    const bankRes = await fetch(`${baseUrl}/api/payments/methods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        type: 'bank_account',
        label: 'Publisher Checking',
        brand: 'ACH',
        last4: '8899',
        billingName: 'Test Creator',
        setAsDefault: false,
      }),
    });
    assert.equal(bankRes.status, 201);
    const bankMethod = ((await bankRes.json()) as any).method;
    assert.equal(bankMethod.last4, '8899');

    // Switch default to bank account
    const defRes = await fetch(`${baseUrl}/api/payments/methods/${bankMethod.id}/default`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(defRes.status, 200);
    assert.equal(((await defRes.json()) as any).method.isDefault, true);

    // Other user cannot delete creator's payment method
    const otherDel = await fetch(`${baseUrl}/api/payments/methods/${bankMethod.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(otherDel.status, 403);

    // Google Pay gateway config rejects PRODUCTION without merchantId & real gateway
    const badGpay = await fetch(`${baseUrl}/api/payments/gateway-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        enabled: true,
        environment: 'PRODUCTION',
        merchantId: '',
        merchantName: 'Aqua Studio',
        gateway: 'example',
        gatewayMerchantId: '',
        countryCode: 'US',
      }),
    });
    assert.equal(badGpay.status, 400);

    const goodGpay = await fetch(`${baseUrl}/api/payments/gateway-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        enabled: true,
        environment: 'PRODUCTION',
        merchantId: 'BCR2DN4T12345678',
        merchantName: 'Aqua Studio',
        gateway: 'stripe',
        gatewayMerchantId: 'pk_live_test_stripe_gateway',
        countryCode: 'US',
      }),
    });
    assert.equal(goodGpay.status, 200);
    assert.equal(((await goodGpay.json()) as any).config.gateway, 'stripe');

    // Direct fee charge + refund workflow
    const chargeRes = await fetch(`${baseUrl}/api/payments/charge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        purpose: 'post_publish_fee',
        tier: 'highlighted',
        paymentMethodId: bankMethod.id,
        description: 'Highlighted Post Fee Test',
      }),
    });
    assert.equal(chargeRes.status, 201);
    const tx = ((await chargeRes.json()) as any).transaction;
    assert.equal(tx.amountCents, 500);
    assert.equal(tx.status, 'paid');

    const refundRes = await fetch(`${baseUrl}/api/payments/transactions/${tx.id}/refund`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(refundRes.status, 200);
    assert.equal(((await refundRes.json()) as any).transaction.status, 'refunded');

    // Ledger contains transactions
    const ledgerRes = await fetch(`${baseUrl}/api/payments/transactions`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(ledgerRes.status, 200);
    assert.ok(((await ledgerRes.json()) as any).transactions.length >= 2);
  });

  it('enforces post publishing fees on POST /api/posts and binds payment tiers', async () => {
    // Ensure creator has a username and community in SQLite for requireOnboarded
    const now = new Date().toISOString();
    sqlite
      .prepare('UPDATE users SET username = ?, username_lower = ? WHERE uid = ?')
      .run('creator_one', 'creator_one', 'uid_creator_test');
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO communities (
          id, slug, name, division, category, description, visibility, join_policy,
          post_approval_required, allowed_post_types_json, owner_uid, member_count, post_count, created_at, updated_at
        ) VALUES ('com_test_1', 'test-dev', 'Test Dev', 'technology', 'Web Development', 'Test community for publishing fees', 'public', 'open', 0, '["text"]', 'uid_creator_test', 1, 0, ?, ?)`,
      )
      .run(now, now);

    // Unpaid POST /api/posts returns 402 Payment Required
    const unpaidPost = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        communityId: 'com_test_1',
        postType: 'text',
        title: 'Unpaid Post Title',
        body: 'Should require payment',
        postTier: 'standard',
      }),
    });
    assert.equal(unpaidPost.status, 402);

    // Fetch saved payment method and publish a Pinned Spotlight post ($15.00 = 1500 cents)
    const methodsRes = await fetch(`${baseUrl}/api/payments/methods`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    const pmId = ((await methodsRes.json()) as any).methods[0].id;

    const paidPost = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        communityId: 'com_test_1',
        postType: 'text',
        title: 'Paid Spotlight Thread',
        body: 'Published after paying publishing fee.',
        postTier: 'pinned',
        paymentMethodId: pmId,
      }),
    });
    assert.equal(paidPost.status, 201);
    const postData = (await paidPost.json()) as any;
    assert.equal(postData.post.postTier, 'pinned');
    assert.equal(postData.post.feePaidCents, 1500);
    assert.equal(postData.post.isPinned, true);
    assert.ok(postData.transaction?.id);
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

  it('supports Google Pay UPI payment methods, merchant UPI config, and Paid Manga series unlock paywall', async () => {
    // 1. Reader saves a Google Pay UPI method
    const invalidUpi = await fetch(`${baseUrl}/api/payments/methods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({
        type: 'upi',
        label: 'Bad UPI',
        upiId: 'not-a-vpa',
        billingName: 'Other User',
      }),
    });
    assert.equal(invalidUpi.status, 400);

    const upiRes = await fetch(`${baseUrl}/api/payments/methods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({
        type: 'upi',
        label: 'My Google Pay UPI',
        upiId: 'Reader@OkAxis',
        billingName: 'Other User',
        setAsDefault: true,
      }),
    });
    assert.equal(upiRes.status, 201);
    const upiMethod = ((await upiRes.json()) as any).method;
    assert.equal(upiMethod.type, 'upi');
    assert.equal(upiMethod.upiId, 'reader@okaxis');

    // 2. Creator configures Google Pay UPI VPA in gateway settings
    const gpayUpiRes = await fetch(`${baseUrl}/api/payments/gateway-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        enabled: true,
        environment: 'PRODUCTION',
        merchantId: '',
        merchantName: 'Aqua Studio',
        gateway: 'upi_direct',
        gatewayMerchantId: '',
        countryCode: 'IN',
        upiEnabled: true,
        upiVpa: 'studio@okicici',
        upiMerchantName: 'Aqua Manga Press',
      }),
    });
    assert.equal(gpayUpiRes.status, 200);
    const gpayConfig = ((await gpayUpiRes.json()) as any).config;
    assert.equal(gpayConfig.gateway, 'upi_direct');
    assert.equal(gpayConfig.upiVpa, 'studio@okicici');
    assert.equal(gpayConfig.upiEnabled, true);

    // 3. Creator publishes a Paid series ($4.99 USD with 1 free preview chapter)
    const paidSeriesRes = await fetch(`${baseUrl}/api/manga`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Crimson Lotus Paid Volume',
        format: 'Manga',
        readingMode: 'rtl',
        status: 'Ongoing',
        pricingType: 'paid',
        priceCents: 499,
        currency: 'USD',
        freePreviewChapters: 1,
        genres: ['Action', 'Fantasy'],
        synopsis: 'A paid serialized manga where Chapter 1 is a free preview and Chapter 2 requires unlocking.',
      }),
    });
    assert.equal(paidSeriesRes.status, 201);
    const paidSeries = ((await paidSeriesRes.json()) as any).series;
    assert.equal(paidSeries.pricingType, 'paid');
    assert.equal(paidSeries.priceCents, 499);

    // Publish Ch 1 and Ch 2
    const ch1Res = await fetch(`${baseUrl}/api/manga/${paidSeries.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 1,
        title: 'Free Preview Chapter',
        pages: ['/api/uploads/paid_ch1'],
      }),
    });
    assert.equal(ch1Res.status, 201);
    const ch1 = ((await ch1Res.json()) as any).chapter;

    const ch2Res = await fetch(`${baseUrl}/api/manga/${paidSeries.id}/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        chapterNumber: 2,
        title: 'Locked Paid Chapter',
        pages: ['/api/uploads/paid_ch2'],
      }),
    });
    assert.equal(ch2Res.status, 201);
    const ch2 = ((await ch2Res.json()) as any).chapter;

    // 4. Other user sees Ch 1 unlocked & Ch 2 locked on detail endpoint
    const otherDetailRes = await fetch(`${baseUrl}/api/manga/${paidSeries.slug}`, {
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(otherDetailRes.status, 200);
    const otherDetail = (await otherDetailRes.json()) as any;
    assert.equal(otherDetail.chapters[0].isLocked, false);
    assert.equal(otherDetail.chapters[1].isLocked, true);

    // Free preview chapter returns 200; paid chapter returns 402
    const freeReadRes = await fetch(`${baseUrl}/api/manga/${paidSeries.slug}/chapters/${ch1.id}`, {
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(freeReadRes.status, 200);

    const lockedReadRes = await fetch(`${baseUrl}/api/manga/${paidSeries.slug}/chapters/${ch2.id}`, {
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(lockedReadRes.status, 402);

    // Owner still reads Ch 2 with 200
    const ownerReadRes = await fetch(`${baseUrl}/api/manga/${paidSeries.slug}/chapters/${ch2.id}`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(ownerReadRes.status, 200);

    // 5. Other user unlocks the series using their saved UPI method
    const unlockRes = await fetch(`${baseUrl}/api/manga/${paidSeries.id}/unlock`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({ paymentMethodId: upiMethod.id }),
    });
    assert.equal(unlockRes.status, 201);
    const unlockJson = (await unlockRes.json()) as any;
    assert.equal(unlockJson.unlocked, true);
    assert.equal(unlockJson.transaction.purpose, 'manga_series_unlock');
    assert.equal(unlockJson.transaction.paymentType, 'upi');
    assert.equal(unlockJson.transaction.amountCents, 499);

    // Now Ch 2 is readable by the purchaser
    const unlockedReadRes = await fetch(`${baseUrl}/api/manga/${paidSeries.slug}/chapters/${ch2.id}`, {
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(unlockedReadRes.status, 200);
    assert.equal(((await unlockedReadRes.json()) as any).chapter.pages.length, 1);

    // Publisher analytics records the unlock & revenue
    const analyticsRes = await fetch(`${baseUrl}/api/manga/publisher/analytics`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    const { analytics } = (await analyticsRes.json()) as any;
    const paidRow = analytics.seriesBreakdown.find((r: any) => r.id === paidSeries.id);
    assert.equal(paidRow.unlocksCount, 1);
    assert.equal(paidRow.revenueCents, 499);
    assert.ok(analytics.totalUnlocks >= 1);
  });

  it('supports streamlined Add Card smart defaults and client card network detection', async () => {
    assert.equal(detectCardBrand('4242'), 'Visa');
    assert.equal(detectCardBrand('5100'), 'Mastercard');
    assert.equal(detectCardBrand('3782'), 'Amex');
    assert.equal(detectCardBrand('6011'), 'Discover');
    assert.equal(detectCardBrand('8123'), 'RuPay');
    assert.equal(formatCardDigitsDisplay('4242424242424242'), '4242 4242 4242 4242');
    assert.equal(isValidLuhn('4242424242424242'), true);
    assert.equal(isValidLuhn('4242424242424243'), false);
    assert.equal(formatExpiryInput('0830', ''), '08/30');
    assert.deepEqual(parseExpiryInput('08/30'), { expMonth: 8, expYear: 2030, error: null });

    // Minimal POST /api/payments/methods payload omits label & billingName -> server generates both cleanly
    const quickCardRes = await fetch(`${baseUrl}/api/payments/methods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        type: 'card',
        brand: 'Mastercard',
        last4: '5555',
        expMonth: 8,
        expYear: 2030,
      }),
    });
    assert.equal(quickCardRes.status, 201);
    const saved = ((await quickCardRes.json()) as any).method;
    assert.equal(saved.brand, 'Mastercard');
    assert.equal(saved.last4, '5555');
    assert.equal(saved.label, 'Mastercard ••5555');
    assert.equal(saved.billingName, 'Test Creator');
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

  it('allows owner to edit saved payment methods (PATCH /api/payments/methods/:id) and enforces ownership & validation', async () => {
    // 1. Create a card and a UPI method for creator
    const cardRes = await originalFetch(`${baseUrl}/api/payments/methods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        type: 'card',
        label: 'Studio Visa',
        brand: 'Visa',
        last4: '4242',
        expMonth: 6,
        expYear: 2029,
        billingName: 'Studio Owner',
      }),
    });
    assert.equal(cardRes.status, 201);
    const cardMethod = ((await cardRes.json()) as any).method;

    const upiRes = await originalFetch(`${baseUrl}/api/payments/methods`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        type: 'upi',
        label: 'Primary UPI',
        upiId: 'studio.old@okaxis',
        billingName: 'Studio Owner',
      }),
    });
    assert.equal(upiRes.status, 201);
    const upiMethod = ((await upiRes.json()) as any).method;

    // 2. Owner edits card label, billingName, and expiry pair
    const patchCardRes = await originalFetch(`${baseUrl}/api/payments/methods/${cardMethod.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        label: 'Updated Corporate Visa',
        billingName: 'Aqua Creative LLC',
        expMonth: 11,
        expYear: 2031,
      }),
    });
    assert.equal(patchCardRes.status, 200);
    const patchedCard = ((await patchCardRes.json()) as any).method;
    assert.equal(patchedCard.label, 'Updated Corporate Visa');
    assert.equal(patchedCard.billingName, 'Aqua Creative LLC');
    assert.equal(patchedCard.expMonth, 11);
    assert.equal(patchedCard.expYear, 2031);

    // 3. Owner edits UPI VPA & label -> normalizes lowercase VPA and @handle last4
    const patchUpiRes = await originalFetch(`${baseUrl}/api/payments/methods/${upiMethod.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        label: 'Business GPay UPI',
        upiId: 'Aqua.Press@OkHdfc',
      }),
    });
    assert.equal(patchUpiRes.status, 200);
    const patchedUpi = ((await patchUpiRes.json()) as any).method;
    assert.equal(patchedUpi.label, 'Business GPay UPI');
    assert.equal(patchedUpi.upiId, 'aqua.press@okhdfc');
    assert.equal(patchedUpi.last4, '@okhdfc');

    // 4. Rejects invalid UPI VPA and mismatched expiry month/year with 400
    const badUpiPatch = await originalFetch(`${baseUrl}/api/payments/methods/${upiMethod.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ upiId: 'invalid-vpa' }),
    });
    assert.equal(badUpiPatch.status, 400);

    const halfExpiryPatch = await originalFetch(`${baseUrl}/api/payments/methods/${cardMethod.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({ expMonth: 12 }),
    });
    assert.equal(halfExpiryPatch.status, 400);

    // 5. Non-owner cannot edit creator's payment method -> 403
    const forbiddenPatch = await originalFetch(`${baseUrl}/api/payments/methods/${cardMethod.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({ label: 'Hijacked Label' }),
    });
    assert.equal(forbiddenPatch.status, 403);
  });

  it('aggregates multi-currency creator manga earnings accurately without leaking buyer PII (GET /api/payments/earnings)', async () => {
    // 1. Creator creates an INR-priced paid manga series
    const inrSeriesRes = await originalFetch(`${baseUrl}/api/manga`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-valid-token',
      },
      body: JSON.stringify({
        title: 'Monsoon Blade Chronicles',
        format: 'Webtoon',
        readingMode: 'vertical',
        status: 'Ongoing',
        pricingType: 'paid',
        priceCents: 19900,
        currency: 'INR',
        freePreviewChapters: 0,
        genres: ['Action', 'Drama'],
        synopsis: 'Paid INR series for validating multi-currency creator earnings aggregation.',
      }),
    });
    assert.equal(inrSeriesRes.status, 201);
    const inrSeries = ((await inrSeriesRes.json()) as any).series;

    // 2. Other user unlocks the INR series using Google Pay direct receipt
    const unlockRes = await originalFetch(`${baseUrl}/api/manga/${inrSeries.id}/unlock`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-other-token',
      },
      body: JSON.stringify({
        googlePayReceipt: {
          paymentNetwork: 'Google Pay UPI',
          paymentLast4: 'reader@okaxis',
          paymentReference: 'upi_test_ref_19900',
        },
      }),
    });
    assert.equal(unlockRes.status, 201);

    // 3. Creator fetches GET /api/payments/earnings
    const earningsRes = await originalFetch(`${baseUrl}/api/payments/earnings`, {
      headers: { Authorization: 'Bearer test-valid-token' },
    });
    assert.equal(earningsRes.status, 200);
    const { earnings } = (await earningsRes.json()) as any;

    // Verify INR currency bucket is separated cleanly from USD
    const inrTotal = earnings.totalsByCurrency.find((t: any) => t.currency === 'INR');
    assert.ok(inrTotal);
    assert.equal(inrTotal.grossCents, 19900);
    assert.equal(inrTotal.unlockCount, 1);

    const seriesRow = earnings.seriesBreakdown.find((s: any) => s.seriesId === inrSeries.id);
    assert.ok(seriesRow);
    assert.equal(seriesRow.currency, 'INR');
    assert.equal(seriesRow.unlocksCount, 1);
    assert.equal(seriesRow.grossCents, 19900);

    const receipt = earnings.recentUnlocks.find((r: any) => r.seriesId === inrSeries.id);
    assert.ok(receipt);
    assert.equal(receipt.amountCents, 19900);
    assert.equal(receipt.currency, 'INR');
    assert.equal(receipt.paymentReference, 'upi_test_ref_19900');
    assert.equal((receipt as any).userUid, undefined);
    assert.equal((receipt as any).buyerUid, undefined);
    assert.equal((receipt as any).email, undefined);

    // 4. Non-creator user cannot view creator's earnings
    const otherEarningsRes = await originalFetch(`${baseUrl}/api/payments/earnings`, {
      headers: { Authorization: 'Bearer test-other-token' },
    });
    assert.equal(otherEarningsRes.status, 200);
    const otherEarnings = ((await otherEarningsRes.json()) as any).earnings;
    assert.equal(otherEarnings.seriesBreakdown.some((s: any) => s.seriesId === inrSeries.id), false);
    assert.equal(otherEarnings.recentUnlocks.some((r: any) => r.seriesId === inrSeries.id), false);

    // Cleanup INR test series
    await originalFetch(`${baseUrl}/api/manga/${inrSeries.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-valid-token' },
    });
  });
});
