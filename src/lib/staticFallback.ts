import { auth, getWalletAccessToken } from './firebase';
import {
  getOrCreateCurrentUser,
  getPublicSystemMeFromFirestore,
  getPublicUserFeedFromFirestore,
  listPublicDirectoryFromFirestore,
} from './firestoreDb';
import {
  AD_CAMPAIGN_PLANS,
  POST_PUBLISH_PLANS,
  type AdCampaignTier,
  type PostPublishTier,
} from '../shared/pricing';
import type {
  AdPlacementDivision,
  CreatorEarningsCurrencyTotal,
  CreatorEarningsSummary,
  CreatorSeriesEarningItem,
  CreatorUnlockReceiptItem,
  GooglePayEnvironment,
  GooglePayGateway,
  GooglePayMerchantConfig,
  MangaChapter,
  MangaChapterComment,
  MangaChapterPublishStatus,
  MangaCurrency,
  MangaDemographic,
  MangaFormat,
  MangaLicenseType,
  MangaPricingType,
  MangaPublisherAnalytics,
  MangaReleaseSchedule,
  MangaSeries,
  MangaSeriesReview,
  MangaWebsiteConnector,
  NewsletterSubscription,
  NewsletterTopic,
  NewspaperArticle,
  PaymentMethodRecord,
  PaymentMethodType,
  PaymentTransactionPurpose,
  PaymentTransactionRecord,
  SponsoredAdPost,
  SponsoredAdStatus,
  TrendingTopicItem,
  UserCollection,
  UserCollectionItem,
  WalletIssuerProfile,
  WalletPassCategory,
  WalletPassRecord,
  WalletVerifyResult,
} from '../shared/types';
import {
  dedupeImportedItems,
  detectWebsiteSource,
  mapExternalMediaType,
  parseLibraryJson,
  sanitizeOptionalHttpUrl,
} from '../shared/libraryImport';
import {
  ANILIST_MANGA_BROWSE_QUERY,
  ANILIST_MANGA_DETAIL_QUERY,
  BUILTIN_MANGA_CONNECTORS,
  inferConnectorPreset,
  normalizeConnectorBaseUrl,
  parseAniListBrowseResponse,
  parseAniListSeriesDetailResponse,
  parseJikanBrowseResponse,
  parseJikanSeriesDetailResponse,
} from '../shared/mangaConnectors';
import { UPI_VPA_REGEX, isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';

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
const WALLET_PASSES_KEY = 'aqua_wallet_passes_v1';
const WALLET_CONFIGS_KEY = 'aqua_wallet_issuer_configs_v1';
const PAYMENTS_STORE_KEY = 'aqua_payments_store_v1';
const GOOGLE_PAY_CONFIG_KEY = 'aqua_google_pay_configs_v1';
const CONNECTORS_STORE_KEY = 'aqua_manga_connectors_v1';
const COLLECTIONS_STORE_KEY = 'aqua_user_collections_v1';
const PSI_CACHE_KEY = 'aqua_pagespeed_cache_v1';
const PSI_FRESH_TTL_MS = 6 * 60 * 60 * 1000;
const WALLET_API_BASE = 'https://walletobjects.googleapis.com/walletobjects/v1';

interface LocalMangaStore {
  series: MangaSeries[];
  chapters: MangaChapter[];
  bookmarks: Record<string, string[]>;
  progress: Record<string, Record<string, { chapterId: string; pageIndex: number }>>;
  reviews: MangaSeriesReview[];
  comments: MangaChapterComment[];
  unlocks: Record<
    string,
    Array<{
      userUid: string;
      amountCents: number;
      currency: MangaCurrency;
      paymentMethod?: string;
      paymentReference?: string;
      createdAt?: string;
    }>
  >;
}

interface LocalAdsStore {
  ads: SponsoredAdPost[];
  likes: Record<string, string[]>;
}

interface LocalPaymentsStore {
  methods: PaymentMethodRecord[];
  transactions: PaymentTransactionRecord[];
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
  const raw = readJsonStorage<Partial<LocalMangaStore>>(MANGA_STORE_KEY, {});
  return {
    series: Array.isArray(raw.series) ? raw.series : [],
    chapters: Array.isArray(raw.chapters) ? raw.chapters : [],
    bookmarks: raw.bookmarks || {},
    progress: raw.progress || {},
    reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
    comments: Array.isArray(raw.comments) ? raw.comments : [],
    unlocks: raw.unlocks || {},
  };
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

function readPaymentsStore(): LocalPaymentsStore {
  const raw = readJsonStorage<Partial<LocalPaymentsStore>>(PAYMENTS_STORE_KEY, {});
  return {
    methods: Array.isArray(raw.methods) ? raw.methods : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
  };
}

function writePaymentsStore(store: LocalPaymentsStore): void {
  writeJsonStorage(PAYMENTS_STORE_KEY, store);
}

function getLocalTierAmountCents(purpose: PaymentTransactionPurpose, tier: string): number {
  if (purpose === 'sponsored_ad') {
    const plan = AD_CAMPAIGN_PLANS[tier as AdCampaignTier];
    if (!plan) throw new StaticFallbackError('Invalid sponsored ad campaign tier.', 400);
    return plan.priceCents;
  }
  const plan = POST_PUBLISH_PLANS[tier as PostPublishTier];
  if (!plan) throw new StaticFallbackError('Invalid post publishing tier.', 400);
  return plan.priceCents;
}

function isChapterVisibleLocal(ch: MangaChapter, nowIso: string): boolean {
  const status = ch.publishStatus || 'published';
  if (status === 'published') return true;
  if (status === 'scheduled') {
    if (!ch.scheduledFor) return true;
    return ch.scheduledFor <= nowIso;
  }
  return false;
}

function computeSeriesReviewStats(store: LocalMangaStore, seriesId: string) {
  const list = store.reviews.filter((r) => r.seriesId === seriesId);
  if (list.length === 0) return { avgRating: 0, reviewsCount: 0 };
  const sum = list.reduce((acc, r) => acc + r.rating, 0);
  return { avgRating: Math.round((sum / list.length) * 10) / 10, reviewsCount: list.length };
}

function chargeLocalAmount(params: {
  userUid: string;
  purpose: PaymentTransactionPurpose;
  tier: string;
  amountCents: number;
  currency?: MangaCurrency;
  targetId?: string;
  description?: string;
  paymentMethodId?: string;
  googlePayReceipt?: { paymentNetwork?: string; paymentLast4?: string; paymentReference?: string };
}): PaymentTransactionRecord {
  const store = readPaymentsStore();
  let paymentType: PaymentMethodType = 'card';
  let brand = '';
  let last4 = '';
  let methodId = '';
  let reference = '';

  if (params.googlePayReceipt?.paymentReference && params.googlePayReceipt.paymentReference.trim().length >= 3) {
    const net = String(params.googlePayReceipt.paymentNetwork || 'Google Pay');
    const isUpi = net.toLowerCase().includes('upi');
    methodId = isUpi ? 'google_pay_upi' : 'google_pay_direct';
    paymentType = isUpi ? 'upi' : 'google_pay';
    brand = net;
    last4 = String(params.googlePayReceipt.paymentLast4 || '').slice(-16);
    reference = params.googlePayReceipt.paymentReference.trim();
  } else if (params.paymentMethodId) {
    const found = store.methods.find((m) => m.id === params.paymentMethodId && m.ownerUid === params.userUid);
    if (!found) {
      throw new StaticFallbackError('Selected payment method not found for your account.', 402);
    }
    methodId = found.id;
    paymentType = found.type;
    brand = found.brand;
    last4 = found.type === 'upi' ? found.upiId || found.last4 : found.last4;
    reference = `pm_${Date.now().toString(36)}`;
  } else {
    throw new StaticFallbackError(
      'Payment required: select a saved payment method or complete Google Pay checkout.',
      402,
    );
  }

  const tx: PaymentTransactionRecord = {
    id: `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    userUid: params.userUid,
    purpose: params.purpose,
    tier: params.tier,
    targetId: params.targetId || '',
    description: params.description || `${params.purpose} (${params.tier})`,
    amountCents: params.amountCents,
    currency: params.currency || 'USD',
    paymentMethodId: methodId,
    paymentType,
    brand,
    last4,
    paymentReference: reference,
    status: 'paid',
    createdAt: new Date().toISOString(),
  };
  store.transactions.unshift(tx);
  writePaymentsStore(store);
  return tx;
}

function chargeLocalFee(params: {
  userUid: string;
  purpose: PaymentTransactionPurpose;
  tier: string;
  targetId?: string;
  description?: string;
  paymentMethodId?: string;
  googlePayReceipt?: { paymentNetwork?: string; paymentLast4?: string; paymentReference?: string };
}): PaymentTransactionRecord {
  const amountCents = getLocalTierAmountCents(params.purpose, params.tier);
  return chargeLocalAmount({
    ...params,
    amountCents,
    currency: 'USD',
  });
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

  const apiKey = String(body.apiKey || '').trim();
  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('strategy', strategy);
  endpoint.searchParams.append('category', 'performance');
  endpoint.searchParams.append('category', 'accessibility');
  endpoint.searchParams.append('category', 'best-practices');
  endpoint.searchParams.append('category', 'seo');
  if (apiKey && /^[A-Za-z0-9_-]{20,80}$/.test(apiKey)) {
    endpoint.searchParams.set('key', apiKey);
  }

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
        'Google PageSpeed Insights shared daily quota was reached. Enter your own free Google PageSpeed Insights API key above to run live Lighthouse audits without shared rate limits.',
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
    const demographic = params.get('demographic') || '';
    const pricing = params.get('pricing') || '';
    const authorUid = params.get('authorUid') || '';
    const bookmarked = params.get('bookmarked') === '1';
    const q = (params.get('q') || '').trim().toLowerCase();
    const sort = params.get('sort') || 'recent';
    const userBookmarks = new Set(currentUid ? store.bookmarks[currentUid] || [] : []);
    const userProgress = currentUid ? store.progress[currentUid] || {} : {};

    let list = store.series.map((s) => {
      const unlocksList = store.unlocks[s.id] || [];
      const pricingType: MangaPricingType = s.pricingType === 'paid' ? 'paid' : 'free';
      const unlocked =
        pricingType === 'free' ||
        (Boolean(currentUid) &&
          (s.authorUid === currentUid || unlocksList.some((u) => u.userUid === currentUid)));
      return {
        ...s,
        alternativeTitles: Array.isArray(s.alternativeTitles) ? s.alternativeTitles : [],
        demographic: (s.demographic || 'None') as MangaDemographic,
        authorCredit: s.authorCredit || '',
        artistCredit: s.artistCredit || '',
        pricingType,
        priceCents: pricingType === 'paid' ? Number(s.priceCents || 0) : 0,
        currency: (s.currency || 'USD') as MangaCurrency,
        freePreviewChapters: s.freePreviewChapters ?? 1,
        hasUnlocked: unlocked,
        purchasesCount: unlocksList.length,
        isBookmarked: userBookmarks.has(s.id),
        lastChapterId: userProgress[s.id]?.chapterId || null,
        lastPageIndex: userProgress[s.id]?.pageIndex || 0,
      };
    });

    if (format && format !== 'All') list = list.filter((s) => s.format === format);
    if (status && status !== 'All') list = list.filter((s) => s.status === status);
    if (demographic && demographic !== 'All') list = list.filter((s) => (s.demographic || 'None') === demographic);
    if (pricing === 'free' || pricing === 'paid') list = list.filter((s) => s.pricingType === pricing);
    if (authorUid) list = list.filter((s) => s.authorUid === authorUid);
    if (bookmarked) list = list.filter((s) => s.isBookmarked);
    if (q) {
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          (s.alternativeTitles || []).some((alt) => alt.toLowerCase().includes(q)) ||
          (s.authorCredit || '').toLowerCase().includes(q) ||
          (s.artistCredit || '').toLowerCase().includes(q) ||
          s.synopsis.toLowerCase().includes(q) ||
          s.genres.some((g) => g.toLowerCase().includes(q)),
      );
    }
    if (sort === 'popular' || sort === 'views') {
      list.sort((a, b) => b.viewsCount - a.viewsCount || b.likesCount - a.likesCount);
    } else if (sort === 'liked' || sort === 'bookmarks') {
      list.sort((a, b) => b.likesCount - a.likesCount);
    } else {
      list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    }
    return { series: list, staticMode: true };
  }

  if (path === '/api/manga/publisher/analytics' && method === 'GET') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const store = readMangaStore();
    const nowIso = new Date().toISOString();
    const mySeries = store.series.filter((s) => s.authorUid === currentUid);

    let totalChapters = 0;
    let publishedChapters = 0;
    let draftChapters = 0;
    let scheduledChapters = 0;
    let totalViews = 0;
    let totalBookmarks = 0;
    let totalReviews = 0;
    let weightedSum = 0;
    let totalUnlocks = 0;
    let totalRevenueCents = 0;

    const seriesBreakdown = mySeries.map((s) => {
      const chs = store.chapters.filter((c) => c.seriesId === s.id);
      let pub = 0;
      let draft = 0;
      let sched = 0;
      for (const ch of chs) {
        if (ch.publishStatus === 'draft') draft += 1;
        else if (ch.publishStatus === 'scheduled' && ch.scheduledFor && ch.scheduledFor > nowIso) sched += 1;
        else pub += 1;
      }
      const rStats = computeSeriesReviewStats(store, s.id);
      const unlocksList = store.unlocks[s.id] || [];
      const unlocksCount = unlocksList.length;
      const revenueCents = unlocksList.reduce((acc, u) => acc + Number(u.amountCents || 0), 0);
      totalChapters += chs.length;
      publishedChapters += pub;
      draftChapters += draft;
      scheduledChapters += sched;
      totalViews += s.viewsCount;
      totalBookmarks += s.likesCount;
      totalReviews += rStats.reviewsCount;
      weightedSum += rStats.avgRating * rStats.reviewsCount;
      totalUnlocks += unlocksCount;
      totalRevenueCents += revenueCents;
      return {
        id: s.id,
        slug: s.slug,
        title: s.title,
        format: s.format,
        status: s.status,
        releaseSchedule: s.releaseSchedule || 'Weekly',
        pricingType: (s.pricingType === 'paid' ? 'paid' : 'free') as MangaPricingType,
        priceCents: s.pricingType === 'paid' ? Number(s.priceCents || 0) : 0,
        currency: (s.currency || 'USD') as MangaCurrency,
        publishedChapters: pub,
        draftChapters: draft,
        scheduledChapters: sched,
        viewsCount: s.viewsCount,
        likesCount: s.likesCount,
        avgRating: rStats.avgRating,
        reviewsCount: rStats.reviewsCount,
        unlocksCount,
        revenueCents,
        updatedAt: s.updatedAt,
      };
    });

    const analytics: MangaPublisherAnalytics = {
      totalSeries: mySeries.length,
      totalChapters,
      publishedChapters,
      draftChapters,
      scheduledChapters,
      totalViews,
      totalBookmarks,
      avgRating: totalReviews > 0 ? Math.round((weightedSum / totalReviews) * 10) / 10 : 0,
      totalReviews,
      totalUnlocks,
      totalRevenueCents,
      seriesBreakdown,
    };
    return { analytics };
  }

  if (path === '/api/manga/schedule' && method === 'GET') {
    const store = readMangaStore();
    const nowIso = new Date().toISOString();
    const seriesById = new Map(store.series.map((s) => [s.id, s]));
    const scheduledChapters = store.chapters
      .filter((ch) => ch.publishStatus === 'scheduled' && ch.scheduledFor && ch.scheduledFor > nowIso)
      .sort((a, b) => String(a.scheduledFor).localeCompare(String(b.scheduledFor)))
      .slice(0, 40)
      .map((ch) => {
        const s = seriesById.get(ch.seriesId);
        return {
          chapterId: ch.id,
          seriesId: ch.seriesId,
          seriesSlug: s?.slug || '',
          seriesTitle: s?.title || 'Untitled Series',
          seriesCoverUrl: s?.coverUrl || '',
          seriesFormat: s?.format || 'Manga',
          chapterNumber: ch.chapterNumber,
          volumeNumber: ch.volumeNumber ?? null,
          title: ch.title,
          scheduledFor: String(ch.scheduledFor),
          authorUsername: s?.authorUsername || 'creator',
        };
      });
    const ongoingSeries = store.series.filter((s) => s.status === 'Ongoing').slice(0, 40);
    let readerProgress = null;
    if (currentUid) {
      const bmIds = store.bookmarks[currentUid] || [];
      const progMap = store.progress[currentUid] || {};
      const recentProgress = Object.entries(progMap)
        .map(([seriesId, p]) => {
          const s = seriesById.get(seriesId);
          if (!s) return null;
          return {
            seriesId,
            seriesSlug: s.slug,
            seriesTitle: s.title,
            seriesCoverUrl: s.coverUrl,
            seriesFormat: s.format,
            lastChapterId: p.chapterId,
            lastPageIndex: p.pageIndex,
            chaptersCount: s.chaptersCount,
            updatedAt: s.updatedAt,
          };
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .slice(0, 12);
      readerProgress = {
        bookmarkedCount: bmIds.length,
        inProgressCount: Object.keys(progMap).length,
        recentProgress,
      };
    }
    return { scheduledChapters, ongoingSeries, readerProgress };
  }

  if (path === '/api/manga' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const store = readMangaStore();
    const now = new Date().toISOString();
    const title = String(body.title || '').trim();
    if (title.length < 2) throw new StaticFallbackError('Series title must be at least 2 characters.', 400);
    const pricingType: MangaPricingType = body.pricingType === 'paid' ? 'paid' : 'free';
    const priceCents = pricingType === 'paid' ? Math.round(Number(body.priceCents || 0)) : 0;
    if (pricingType === 'paid' && priceCents < 100) {
      throw new StaticFallbackError('Paid series price must be at least 1.00 in the selected currency.', 400);
    }
    const currency: MangaCurrency = (['USD', 'INR', 'EUR', 'GBP', 'JPY'].includes(body.currency)
      ? body.currency
      : 'USD') as MangaCurrency;
    const freePreviewChapters = Math.max(0, Math.min(50, Math.floor(Number(body.freePreviewChapters ?? 1))));

    const series: MangaSeries = {
      id: `mng_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      slug: slugifyTitle(title),
      authorUid: user.uid,
      authorUsername: user.username || 'creator',
      authorDisplayName: user.displayName,
      authorAvatarUrl: user.avatarUrl || '',
      title,
      alternativeTitles: Array.isArray(body.alternativeTitles)
        ? body.alternativeTitles.map(String).map((v: string) => v.trim()).filter(Boolean).slice(0, 8)
        : [],
      format: (body.format || 'Manga') as MangaFormat,
      readingMode: body.readingMode || 'vertical',
      status: body.status || 'Ongoing',
      demographic: (body.demographic || 'None') as MangaDemographic,
      authorCredit: String(body.authorCredit || '').trim(),
      artistCredit: String(body.artistCredit || '').trim(),
      releaseSchedule: (body.releaseSchedule || 'Weekly') as MangaReleaseSchedule,
      publicationImprint: String(body.publicationImprint || '').trim(),
      language: String(body.language || 'English').trim(),
      licenseType: (body.licenseType || 'All Rights Reserved') as MangaLicenseType,
      pricingType,
      priceCents,
      currency,
      freePreviewChapters,
      hasUnlocked: true,
      purchasesCount: 0,
      genres: Array.isArray(body.genres) ? body.genres.map(String).slice(0, 8) : [],
      synopsis: String(body.synopsis || '').trim(),
      coverUrl: String(body.coverUrl || '').trim(),
      isMature: Boolean(body.isMature),
      viewsCount: 0,
      likesCount: 0,
      chaptersCount: 0,
      avgRating: 0,
      reviewsCount: 0,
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
    const unlocksList = store.unlocks[series.id] || [];
    const pricingType: MangaPricingType = series.pricingType === 'paid' ? 'paid' : 'free';
    const unlocked =
      pricingType === 'free' ||
      (Boolean(currentUid) &&
        (series.authorUid === currentUid || unlocksList.some((u) => u.userUid === currentUid)));

    if (method === 'GET') {
      const nowIso = new Date().toISOString();
      const includeDrafts = params.get('includeDrafts') === '1' && currentUid === series.authorUid;
      const freePreviewCount = series.freePreviewChapters ?? 1;
      let publicIdx = 0;
      const chapters = store.chapters
        .filter((c) => c.seriesId === series.id && (includeDrafts || isChapterVisibleLocal(c, nowIso)))
        .sort((a, b) => a.chapterNumber - b.chapterNumber)
        .map((c) => {
          const isPublic = isChapterVisibleLocal(c, nowIso);
          const locked = pricingType === 'paid' && !unlocked && isPublic && publicIdx >= freePreviewCount;
          if (isPublic) publicIdx += 1;
          return {
            ...c,
            isLocked: locked,
            pages: locked ? [] : c.pages,
          };
        });
      const userBookmarks = new Set(currentUid ? store.bookmarks[currentUid] || [] : []);
      const prog = currentUid ? store.progress[currentUid]?.[series.id] : undefined;
      const rStats = computeSeriesReviewStats(store, series.id);
      const reviews = store.reviews
        .filter((r) => r.seriesId === series.id)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return {
        series: {
          ...series,
          pricingType,
          priceCents: pricingType === 'paid' ? Number(series.priceCents || 0) : 0,
          currency: (series.currency || 'USD') as MangaCurrency,
          freePreviewChapters: freePreviewCount,
          hasUnlocked: unlocked,
          purchasesCount: unlocksList.length,
          avgRating: rStats.avgRating,
          reviewsCount: rStats.reviewsCount,
          isBookmarked: userBookmarks.has(series.id),
          lastChapterId: prog?.chapterId || null,
          lastPageIndex: prog?.pageIndex || 0,
        },
        chapters,
        reviews,
        staticMode: true,
      };
    }
    if (method === 'PATCH') {
      if (!currentUid || series.authorUid !== currentUid) {
        throw new StaticFallbackError('Only the series creator can edit it.', 403);
      }
      const nextPricing: MangaPricingType =
        body.pricingType !== undefined
          ? body.pricingType === 'paid'
            ? 'paid'
            : 'free'
          : pricingType;
      const nextPriceCents =
        nextPricing === 'paid'
          ? body.priceCents !== undefined
            ? Math.round(Number(body.priceCents))
            : Number(series.priceCents || 0)
          : 0;
      if (nextPricing === 'paid' && nextPriceCents < 100) {
        throw new StaticFallbackError('Paid series price must be at least 1.00 in the selected currency.', 400);
      }
      const updated: MangaSeries = {
        ...series,
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(Array.isArray(body.alternativeTitles)
          ? { alternativeTitles: body.alternativeTitles.map(String).map((v: string) => v.trim()).filter(Boolean).slice(0, 8) }
          : {}),
        ...(body.format !== undefined ? { format: body.format } : {}),
        ...(body.readingMode !== undefined ? { readingMode: body.readingMode } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.demographic !== undefined ? { demographic: body.demographic } : {}),
        ...(body.authorCredit !== undefined ? { authorCredit: String(body.authorCredit).trim() } : {}),
        ...(body.artistCredit !== undefined ? { artistCredit: String(body.artistCredit).trim() } : {}),
        ...(body.releaseSchedule !== undefined ? { releaseSchedule: body.releaseSchedule } : {}),
        ...(body.publicationImprint !== undefined ? { publicationImprint: String(body.publicationImprint).trim() } : {}),
        ...(body.language !== undefined ? { language: String(body.language).trim() } : {}),
        ...(body.licenseType !== undefined ? { licenseType: body.licenseType } : {}),
        pricingType: nextPricing,
        priceCents: nextPriceCents,
        currency: (body.currency ?? series.currency ?? 'USD') as MangaCurrency,
        freePreviewChapters:
          body.freePreviewChapters !== undefined
            ? Math.max(0, Math.min(50, Math.floor(Number(body.freePreviewChapters))))
            : series.freePreviewChapters ?? 1,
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
      store.reviews = store.reviews.filter((r) => r.seriesId !== series.id);
      store.comments = store.comments.filter((c) => c.seriesId !== series.id);
      writeMangaStore(store);
      return { deleted: true };
    }
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/reviews$/);
  if (m && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const key = decodeURIComponent(m[1]);
    const store = readMangaStore();
    const series = store.series.find((s) => s.id === key || s.slug === key);
    if (!series) throw new StaticFallbackError('Series not found.', 404);
    const rating = Math.min(5, Math.max(1, Math.round(Number(body.rating || 5))));
    const now = new Date().toISOString();
    const existingIdx = store.reviews.findIndex((r) => r.seriesId === series.id && r.userUid === user.uid);
    let review: MangaSeriesReview;
    if (existingIdx >= 0) {
      review = {
        ...store.reviews[existingIdx],
        rating,
        body: String(body.body || '').trim(),
        updatedAt: now,
      };
      store.reviews[existingIdx] = review;
    } else {
      review = {
        id: `rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        seriesId: series.id,
        userUid: user.uid,
        username: user.username || 'reader',
        displayName: user.displayName || 'Reader',
        avatarUrl: user.avatarUrl || '',
        rating,
        body: String(body.body || '').trim(),
        createdAt: now,
        updatedAt: now,
      };
      store.reviews.unshift(review);
    }
    writeMangaStore(store);
    const stats = computeSeriesReviewStats(store, series.id);
    return { review, avgRating: stats.avgRating, reviewsCount: stats.reviewsCount };
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/reviews\/([^/]+)$/);
  if (m && method === 'DELETE') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const key = decodeURIComponent(m[1]);
    const reviewId = decodeURIComponent(m[2]);
    const store = readMangaStore();
    const series = store.series.find((s) => s.id === key || s.slug === key);
    if (!series) throw new StaticFallbackError('Series not found.', 404);
    const idx = store.reviews.findIndex((r) => r.id === reviewId && r.seriesId === series.id);
    if (idx === -1) throw new StaticFallbackError('Review not found.', 404);
    if (store.reviews[idx].userUid !== currentUid) throw new StaticFallbackError('Forbidden.', 403);
    store.reviews.splice(idx, 1);
    writeMangaStore(store);
    const stats = computeSeriesReviewStats(store, series.id);
    return { deleted: true, avgRating: stats.avgRating, reviewsCount: stats.reviewsCount };
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters$/);
  if (m && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const key = decodeURIComponent(m[1]);
    const store = readMangaStore();
    const sIdx = store.series.findIndex((s) => s.id === key || s.slug === key);
    if (sIdx === -1) throw new StaticFallbackError('Series not found.', 404);
    const series = store.series[sIdx];
    if (series.authorUid !== user.uid) {
      throw new StaticFallbackError('Only the series creator can add chapters.', 403);
    }
    const pages = Array.isArray(body.pages) ? body.pages.map(String).filter(Boolean) : [];
    if (pages.length === 0) throw new StaticFallbackError('Add at least one page image URL.', 400);
    const now = new Date().toISOString();
    const publishStatus: MangaChapterPublishStatus =
      body.publishStatus === 'draft' || body.publishStatus === 'scheduled' ? body.publishStatus : 'published';
    const chapter: MangaChapter = {
      id: `ch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      seriesId: series.id,
      volumeNumber:
        body.volumeNumber !== undefined && body.volumeNumber !== null && Number(body.volumeNumber) > 0
          ? Math.floor(Number(body.volumeNumber))
          : null,
      chapterNumber: Number(body.chapterNumber) || 1,
      title: String(body.title || `Chapter ${body.chapterNumber || 1}`).trim(),
      authorNote: String(body.authorNote || '').trim(),
      publishStatus,
      scheduledFor: publishStatus === 'scheduled' && body.scheduledFor ? String(body.scheduledFor) : null,
      pages,
      pageCount: pages.length,
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.chapters.push(chapter);
    series.chaptersCount = store.chapters.filter(
      (c) => c.seriesId === series.id && isChapterVisibleLocal(c, now),
    ).length;
    series.updatedAt = now;
    store.series[sIdx] = series;
    writeMangaStore(store);
    return { chapter };
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters\/([^/]+)\/comments$/);
  if (m) {
    const seriesKey = decodeURIComponent(m[1]);
    const chapterId = decodeURIComponent(m[2]);
    const store = readMangaStore();
    const series = store.series.find((s) => s.id === seriesKey || s.slug === seriesKey);
    if (!series) throw new StaticFallbackError('Series not found.', 404);
    if (method === 'GET') {
      const comments = store.comments
        .filter((c) => c.seriesId === series.id && c.chapterId === chapterId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { comments };
    }
    if (method === 'POST') {
      const { user } = await getOrCreateCurrentUser();
      const text = String(body.body || '').trim();
      if (!text) throw new StaticFallbackError('Comment cannot be empty.', 400);
      const comment: MangaChapterComment = {
        id: `mcm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        seriesId: series.id,
        chapterId,
        userUid: user.uid,
        username: user.username || 'reader',
        displayName: user.displayName || 'Reader',
        avatarUrl: user.avatarUrl || '',
        body: text,
        createdAt: new Date().toISOString(),
      };
      store.comments.unshift(comment);
      writeMangaStore(store);
      return { comment };
    }
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters\/([^/]+)\/comments\/([^/]+)$/);
  if (m && method === 'DELETE') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const seriesKey = decodeURIComponent(m[1]);
    const commentId = decodeURIComponent(m[3]);
    const store = readMangaStore();
    const series = store.series.find((s) => s.id === seriesKey || s.slug === seriesKey);
    if (!series) throw new StaticFallbackError('Series not found.', 404);
    const idx = store.comments.findIndex((c) => c.id === commentId && c.seriesId === series.id);
    if (idx === -1) throw new StaticFallbackError('Comment not found.', 404);
    if (store.comments[idx].userUid !== currentUid && series.authorUid !== currentUid) {
      throw new StaticFallbackError('Forbidden.', 403);
    }
    store.comments.splice(idx, 1);
    writeMangaStore(store);
    return { deleted: true };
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
      const nowIso = new Date().toISOString();
      const ch = store.chapters[cIdx];
      const visible = isChapterVisibleLocal(ch, nowIso);
      if (!visible && currentUid !== series.authorUid) {
        throw new StaticFallbackError('Chapter not found.', 404);
      }
      const publicChapters = store.chapters
        .filter((c) => c.seriesId === series.id && isChapterVisibleLocal(c, nowIso))
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      const publicIdx = publicChapters.findIndex((c) => c.id === ch.id);
      const pricingType: MangaPricingType = series.pricingType === 'paid' ? 'paid' : 'free';
      const freePreviewCount = series.freePreviewChapters ?? 1;
      const unlocksList = store.unlocks[series.id] || [];
      const unlocked =
        pricingType === 'free' ||
        (Boolean(currentUid) &&
          (series.authorUid === currentUid || unlocksList.some((u) => u.userUid === currentUid)));

      if (pricingType === 'paid' && !unlocked && currentUid !== series.authorUid && publicIdx >= freePreviewCount) {
        throw new StaticFallbackError('Unlock this paid series to read full chapters.', 402);
      }

      if (visible) {
        store.chapters[cIdx].viewsCount += 1;
        store.series[sIdx].viewsCount += 1;
        writeMangaStore(store);
      }
      const allChapters = store.chapters
        .filter((c) => c.seriesId === series.id && (currentUid === series.authorUid || isChapterVisibleLocal(c, nowIso)))
        .sort((a, b) => a.chapterNumber - b.chapterNumber);
      const curIdx = allChapters.findIndex((c) => c.id === ch.id);
      return {
        series: {
          ...store.series[sIdx],
          hasUnlocked: unlocked,
          purchasesCount: unlocksList.length,
        },
        chapter: store.chapters[cIdx],
        prevChapter: curIdx > 0 ? allChapters[curIdx - 1] : null,
        nextChapter: curIdx >= 0 && curIdx < allChapters.length - 1 ? allChapters[curIdx + 1] : null,
      };
    }
    if (method === 'PATCH') {
      if (!currentUid || series.authorUid !== currentUid) {
        throw new StaticFallbackError('Only the series creator can edit chapters.', 403);
      }
      const prev = store.chapters[cIdx];
      const pages = Array.isArray(body.pages) ? body.pages.map(String).filter(Boolean) : prev.pages;
      const now = new Date().toISOString();
      const nextStatus: MangaChapterPublishStatus =
        body.publishStatus !== undefined ? body.publishStatus : prev.publishStatus || 'published';
      store.chapters[cIdx] = {
        ...prev,
        ...(body.volumeNumber !== undefined
          ? {
              volumeNumber:
                body.volumeNumber !== null && Number(body.volumeNumber) > 0
                  ? Math.floor(Number(body.volumeNumber))
                  : null,
            }
          : {}),
        ...(body.chapterNumber !== undefined ? { chapterNumber: Number(body.chapterNumber) } : {}),
        ...(body.title !== undefined ? { title: String(body.title).trim() } : {}),
        ...(body.authorNote !== undefined ? { authorNote: String(body.authorNote) } : {}),
        publishStatus: nextStatus,
        scheduledFor:
          nextStatus === 'scheduled'
            ? body.scheduledFor !== undefined
              ? body.scheduledFor
              : prev.scheduledFor || null
            : null,
        pages,
        pageCount: pages.length,
        updatedAt: now,
      };
      store.series[sIdx].chaptersCount = store.chapters.filter(
        (c) => c.seriesId === series.id && isChapterVisibleLocal(c, now),
      ).length;
      writeMangaStore(store);
      return { chapter: store.chapters[cIdx] };
    }
    if (method === 'DELETE') {
      if (!currentUid || series.authorUid !== currentUid) {
        throw new StaticFallbackError('Only the series creator can delete chapters.', 403);
      }
      const now = new Date().toISOString();
      store.chapters.splice(cIdx, 1);
      store.series[sIdx].chaptersCount = store.chapters.filter(
        (c) => c.seriesId === series.id && isChapterVisibleLocal(c, now),
      ).length;
      writeMangaStore(store);
      return { deleted: true };
    }
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/unlock$/);
  if (m && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const key = decodeURIComponent(m[1]);
    const store = readMangaStore();
    const sIdx = store.series.findIndex((s) => s.id === key || s.slug === key);
    if (sIdx === -1) throw new StaticFallbackError('Series not found.', 404);
    const series = store.series[sIdx];
    if (series.pricingType !== 'paid' || Number(series.priceCents || 0) <= 0) {
      throw new StaticFallbackError('This series is already free to read.', 400);
    }
    const existingList = store.unlocks[series.id] || [];
    if (series.authorUid === user.uid || existingList.some((u) => u.userUid === user.uid)) {
      return { unlocked: true, alreadyUnlocked: true, series: { ...series, hasUnlocked: true } };
    }
    const amountCents = Number(series.priceCents || 0);
    const currency = (series.currency || 'USD') as MangaCurrency;
    const tx = chargeLocalAmount({
      userUid: user.uid,
      purpose: 'manga_series_unlock',
      tier: 'series_unlock',
      amountCents,
      currency,
      targetId: series.id,
      description: `Paid Manga Unlock: ${series.title}`,
      paymentMethodId: body.paymentMethodId,
      googlePayReceipt: body.googlePayReceipt,
    });
    store.unlocks[series.id] = [
      ...existingList,
      {
        userUid: user.uid,
        amountCents,
        currency,
        paymentMethod: tx.brand || tx.paymentType || 'card',
        paymentReference: tx.paymentReference || '',
        createdAt: tx.createdAt || new Date().toISOString(),
      },
    ];
    writeMangaStore(store);
    return {
      unlocked: true,
      transaction: tx,
      series: {
        ...series,
        hasUnlocked: true,
        purchasesCount: store.unlocks[series.id].length,
      },
    };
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

  // Live News Wire via CORS-enabled public developer & anime feeds (zero backend URL needed)
  if (path === '/api/newspaper' && method === 'GET') {
    const category = String(params.get('category') || 'all').toLowerCase();
    const q = (params.get('q') || '').trim();
    try {
      let articles: NewspaperArticle[] = [];
      let provider = 'Live Community Wire';

      if (category === 'entertainment' && !q) {
        const res = await fetch('https://api.jikan.moe/v4/top/anime?filter=airing&limit=14');
        const data = (await res.json().catch(() => null)) as { data?: any[] } | null;
        if (res.ok && Array.isArray(data?.data)) {
          articles = data.data
            .filter((item) => item?.title && isSafeHttpUrl(String(item.url || '')))
            .map((item, idx) => ({
              id: `jikan_${item.mal_id || idx}`,
              title: String(item.title),
              summary: String(item.synopsis || '').slice(0, 260),
              url: String(item.url),
              sourceName: 'MyAnimeList · Jikan',
              category: 'Entertainment',
              publishedAt: String(item.aired?.from || new Date().toISOString()),
              imageUrl: isSafeHttpUrl(String(item.images?.jpg?.large_image_url || ''))
                ? String(item.images.jpg.large_image_url)
                : null,
            }));
          provider = 'Jikan Anime Wire';
        }
      } else {
        const tagParam =
          category === 'gaming'
            ? '&tag=gamedev'
            : category === 'world'
              ? '&top=7'
              : category === 'technology'
                ? '&tag=webdev'
                : '';
        const devToRes = await fetch(`https://dev.to/api/articles?per_page=18${tagParam}`);
        const devToList = (await devToRes.json().catch(() => null)) as any[] | null;
        if (devToRes.ok && Array.isArray(devToList)) {
          const lowerQ = q.toLowerCase();
          articles = devToList
            .filter((a) => {
              if (!a?.title || !isSafeHttpUrl(String(a.url || ''))) return false;
              if (!lowerQ) return true;
              return `${a.title} ${a.description || ''} ${(a.tag_list || []).join(' ')}`
                .toLowerCase()
                .includes(lowerQ);
            })
            .slice(0, 14)
            .map((a) => ({
              id: `devto_${a.id}`,
              title: String(a.title),
              summary: String(a.description || '').slice(0, 260),
              url: String(a.url),
              sourceName: String(a.user?.name ? `${a.user.name} · DEV` : 'DEV Community'),
              category:
                category === 'gaming'
                  ? 'Gaming & Dev'
                  : category === 'technology'
                    ? 'Technology'
                    : 'All Editions',
              publishedAt: String(a.published_at || new Date().toISOString()),
              imageUrl: isSafeHttpUrl(String(a.cover_image || a.social_image || ''))
                ? String(a.cover_image || a.social_image)
                : null,
            }));
          provider = 'DEV Live Tech Wire';
        }

        if (articles.length === 0 && !q) {
          const hnIdsRes = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json');
          const hnIds = (await hnIdsRes.json().catch(() => [])) as number[];
          const topIds = Array.isArray(hnIds) ? hnIds.slice(0, 10) : [];
          const hnItems = await Promise.all(
            topIds.map((id) =>
              fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)
                .then((r) => r.json())
                .catch(() => null),
            ),
          );
          articles = hnItems
            .filter((item): item is any => Boolean(item?.title && isSafeHttpUrl(String(item.url || ''))))
            .map((item) => ({
              id: `hn_${item.id}`,
              title: String(item.title),
              summary: `${item.score || 0} points · ${item.descendants || 0} comments on Hacker News`,
              url: String(item.url),
              sourceName: 'Hacker News',
              category: 'Technology',
              publishedAt: new Date((Number(item.time) || Date.now() / 1000) * 1000).toISOString(),
              imageUrl: null,
            }));
          provider = 'Hacker News Wire';
        }
      }

      return {
        category,
        query: q,
        articles,
        provider,
        fetchedAt: new Date().toISOString(),
      };
    } catch {
      return {
        category,
        query: q,
        articles: [],
        provider: 'unavailable',
        fetchedAt: new Date().toISOString(),
        error: 'Unable to reach live external wire right now.',
      };
    }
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

    const campaignTier: AdCampaignTier =
      body.campaignTier === 'spotlight' || body.campaignTier === 'takeover' ? body.campaignTier : 'starter';
    const adId = `ad_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const tx = chargeLocalFee({
      userUid: user.uid,
      purpose: 'sponsored_ad',
      tier: campaignTier,
      targetId: adId,
      description: `Sponsored Ad (${AD_CAMPAIGN_PLANS[campaignTier].name}): ${title.slice(0, 80)}`,
      paymentMethodId: body.paymentMethodId,
      googlePayReceipt: body.googlePayReceipt,
    });

    const now = new Date().toISOString();
    const store = readAdsStore();
    const ad: SponsoredAdPost = {
      id: adId,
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
      campaignTier,
      feePaidCents: tx.amountCents,
      paymentTransactionId: tx.id,
      impressionsCount: 0,
      clicksCount: 0,
      likesCount: 0,
      isLiked: false,
      createdAt: now,
      updatedAt: now,
    };
    store.ads.unshift(ad);
    writeAdsStore(store);
    return { ad, transaction: tx };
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

  // Payment Method System & Billing (localStorage fallback on static sites without Express)
  if (path === '/api/payments/pricing' && method === 'GET') {
    return {
      adPlans: Object.values(AD_CAMPAIGN_PLANS),
      postPlans: Object.values(POST_PUBLISH_PLANS),
    };
  }

  if (path === '/api/payments/methods' && method === 'GET') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const store = readPaymentsStore();
    return {
      methods: store.methods
        .filter((x) => x.ownerUid === currentUid)
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.createdAt.localeCompare(a.createdAt)),
    };
  }

  if (path === '/api/payments/methods' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const type: PaymentMethodType =
      body.type === 'upi' || body.type === 'google_pay' || body.type === 'bank_account'
        ? body.type
        : 'card';
    const rawLast4 = String(body.last4 || '').trim();
    const upiId = type === 'upi' ? String(body.upiId || '').trim().toLowerCase() : '';

    if (type === 'upi' && !UPI_VPA_REGEX.test(upiId)) {
      throw new StaticFallbackError('Enter a valid UPI ID (e.g. name@okaxis or studio@okicici).', 400);
    }
    if (type !== 'google_pay' && type !== 'upi' && !/^[0-9]{4}$/.test(rawLast4)) {
      throw new StaticFallbackError('Provide the last 4 digits of your card or bank account.', 400);
    }

    const last4 =
      type === 'upi'
        ? `@${(upiId.split('@')[1] || 'upi').slice(0, 12)}`
        : rawLast4;
    const brand =
      type === 'upi'
        ? 'Google Pay UPI'
        : type === 'google_pay'
          ? 'Google Pay'
          : String(body.brand || (type === 'bank_account' ? 'Bank Account' : 'Card')).trim();
    const billingName =
      String(body.billingName || '').trim() || user.displayName || user.username || 'Account Holder';
    const label =
      String(body.label || '').trim() ||
      (type === 'upi'
        ? 'Google Pay UPI'
        : type === 'google_pay'
          ? 'Google Pay Wallet'
          : last4
            ? `${brand} ••${last4}`
            : brand);
    const store = readPaymentsStore();
    const now = new Date().toISOString();
    const mine = store.methods.filter((x) => x.ownerUid === user.uid);
    const isDefault = body.setAsDefault !== false || mine.length === 0;
    if (isDefault) {
      store.methods = store.methods.map((x) => (x.ownerUid === user.uid ? { ...x, isDefault: false, updatedAt: now } : x));
    }
    const methodRecord: PaymentMethodRecord = {
      id: `pm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ownerUid: user.uid,
      type,
      label,
      brand,
      last4,
      upiId,
      expMonth: type === 'card' && body.expMonth ? Number(body.expMonth) : null,
      expYear: type === 'card' && body.expYear ? Number(body.expYear) : null,
      billingName,
      isDefault,
      createdAt: now,
      updatedAt: now,
    };
    store.methods.unshift(methodRecord);
    writePaymentsStore(store);
    return { method: methodRecord };
  }

  m = path.match(/^\/api\/payments\/methods\/([^/]+)\/default$/);
  if (m && method === 'PATCH') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const id = decodeURIComponent(m[1]);
    const store = readPaymentsStore();
    const idx = store.methods.findIndex((x) => x.id === id);
    if (idx === -1) throw new StaticFallbackError('Payment method not found.', 404);
    if (store.methods[idx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden.', 403);
    const now = new Date().toISOString();
    store.methods = store.methods.map((x) =>
      x.ownerUid === currentUid ? { ...x, isDefault: x.id === id, updatedAt: now } : x,
    );
    writePaymentsStore(store);
    return { method: store.methods.find((x) => x.id === id) };
  }

  m = path.match(/^\/api\/payments\/methods\/([^/]+)$/);
  if (m && method === 'PATCH') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const id = decodeURIComponent(m[1]);
    const store = readPaymentsStore();
    const idx = store.methods.findIndex((x) => x.id === id);
    if (idx === -1) throw new StaticFallbackError('Payment method not found.', 404);
    if (store.methods[idx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden.', 403);
    const cur = store.methods[idx];
    const nextLabel = typeof body?.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 60) : cur.label;
    const nextBillingName =
      typeof body?.billingName === 'string' && body.billingName.trim()
        ? body.billingName.trim().slice(0, 80)
        : cur.billingName;
    let nextUpiId = cur.upiId || '';
    let nextLast4 = cur.last4 || '';
    if (cur.type === 'upi' && typeof body?.upiId === 'string' && body.upiId.trim()) {
      const candidate = body.upiId.trim().toLowerCase();
      if (!UPI_VPA_REGEX.test(candidate)) {
        throw new StaticFallbackError('Enter a valid UPI ID (e.g. username@okaxis).', 400);
      }
      nextUpiId = candidate;
      nextLast4 = `@${(candidate.split('@')[1] || 'upi').slice(0, 12)}`;
    }
    const nextExpMonth =
      cur.type === 'card' && body?.expMonth ? Number(body.expMonth) : cur.expMonth;
    const nextExpYear =
      cur.type === 'card' && body?.expYear ? Number(body.expYear) : cur.expYear;
    const updated: PaymentMethodRecord = {
      ...cur,
      label: nextLabel,
      billingName: nextBillingName,
      upiId: nextUpiId,
      last4: nextLast4,
      expMonth: nextExpMonth,
      expYear: nextExpYear,
      updatedAt: new Date().toISOString(),
    };
    store.methods[idx] = updated;
    writePaymentsStore(store);
    return { method: updated };
  }

  m = path.match(/^\/api\/payments\/methods\/([^/]+)$/);
  if (m && method === 'DELETE') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const id = decodeURIComponent(m[1]);
    const store = readPaymentsStore();
    const idx = store.methods.findIndex((x) => x.id === id);
    if (idx === -1) throw new StaticFallbackError('Payment method not found.', 404);
    if (store.methods[idx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden.', 403);
    const wasDefault = store.methods[idx].isDefault;
    store.methods.splice(idx, 1);
    if (wasDefault) {
      const next = store.methods.find((x) => x.ownerUid === currentUid);
      if (next) next.isDefault = true;
    }
    writePaymentsStore(store);
    return { deleted: true };
  }

  if (path === '/api/payments/transactions' && method === 'GET') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const store = readPaymentsStore();
    return {
      transactions: store.transactions
        .filter((t) => t.userUid === currentUid)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  if (path === '/api/payments/earnings' && method === 'GET') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const mangaStore = readMangaStore();
    const mySeries = mangaStore.series.filter((s) => s.authorUid === currentUid);
    const currencyMap = new Map<MangaCurrency, { grossCents: number; unlockCount: number }>();
    const seriesBreakdown: CreatorSeriesEarningItem[] = [];
    const recentUnlocks: CreatorUnlockReceiptItem[] = [];

    for (const s of mySeries) {
      const unlocks = mangaStore.unlocks[s.id] || [];
      const grossCents = unlocks.reduce((acc, u) => acc + Number(u.amountCents || 0), 0);
      for (const u of unlocks) {
        const cur = (u.currency || s.currency || 'USD') as MangaCurrency;
        const prev = currencyMap.get(cur) || { grossCents: 0, unlockCount: 0 };
        prev.grossCents += Number(u.amountCents || 0);
        prev.unlockCount += 1;
        currencyMap.set(cur, prev);
        const createdAt = u.createdAt || s.updatedAt || '';
        recentUnlocks.push({
          id: `${s.id}_${u.userUid}_${createdAt || recentUnlocks.length}`,
          seriesId: s.id,
          seriesSlug: s.slug,
          seriesTitle: s.title,
          amountCents: Number(u.amountCents || 0),
          currency: cur,
          paymentMethod: u.paymentMethod || 'card',
          paymentReference: u.paymentReference || '',
          createdAt,
        });
      }
      if (s.pricingType === 'paid' || unlocks.length > 0) {
        seriesBreakdown.push({
          seriesId: s.id,
          slug: s.slug,
          title: s.title,
          pricingType: s.pricingType === 'paid' ? 'paid' : 'free',
          priceCents: Number(s.priceCents || 0),
          currency: (s.currency || 'USD') as MangaCurrency,
          unlocksCount: unlocks.length,
          grossCents,
        });
      }
    }

    recentUnlocks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const totalsByCurrency: CreatorEarningsCurrencyTotal[] = Array.from(currencyMap.entries()).map(
      ([currency, stats]) => ({
        currency,
        grossCents: stats.grossCents,
        unlockCount: stats.unlockCount,
      }),
    );

    const earnings: CreatorEarningsSummary = {
      totalUnlocks: recentUnlocks.length,
      paidSeriesCount: mySeries.filter((s) => s.pricingType === 'paid').length,
      totalsByCurrency,
      seriesBreakdown,
      recentUnlocks: recentUnlocks.slice(0, 30),
    };
    return { earnings };
  }

  if (path === '/api/payments/charge' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const purpose: PaymentTransactionPurpose =
      body.purpose === 'post_publish_fee' ? 'post_publish_fee' : 'sponsored_ad';
    const tx = chargeLocalFee({
      userUid: user.uid,
      purpose,
      tier: String(body.tier || ''),
      targetId: String(body.targetId || ''),
      description: String(body.description || ''),
      paymentMethodId: body.paymentMethodId,
      googlePayReceipt: body.googlePayReceipt,
    });
    return { transaction: tx };
  }

  m = path.match(/^\/api\/payments\/transactions\/([^/]+)\/refund$/);
  if (m && method === 'POST') {
    if (!currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const id = decodeURIComponent(m[1]);
    const store = readPaymentsStore();
    const idx = store.transactions.findIndex((t) => t.id === id);
    if (idx === -1) throw new StaticFallbackError('Transaction not found.', 404);
    if (store.transactions[idx].userUid !== currentUid) throw new StaticFallbackError('Forbidden.', 403);
    store.transactions[idx] = { ...store.transactions[idx], status: 'refunded' };
    writePaymentsStore(store);
    return { transaction: store.transactions[idx] };
  }

  if (path === '/api/payments/gateway-config' && method === 'GET') {
    const map = readJsonStorage<Record<string, GooglePayMerchantConfig>>(GOOGLE_PAY_CONFIG_KEY, {});
    const found = currentUid ? map[currentUid] : undefined;
    return {
      config: found || {
        enabled: true,
        environment: 'TEST' as GooglePayEnvironment,
        merchantId: '',
        merchantName: 'Aqua Community',
        gateway: 'example' as GooglePayGateway,
        gatewayMerchantId: '',
        countryCode: 'US',
        upiEnabled: true,
        upiVpa: '',
        upiMerchantName: '',
        updatedAt: '',
      },
    };
  }

  if (path === '/api/payments/gateway-config' && method === 'PUT') {
    const { user } = await getOrCreateCurrentUser();
    const environment: GooglePayEnvironment = body.environment === 'PRODUCTION' ? 'PRODUCTION' : 'TEST';
    const merchantId = String(body.merchantId || '').trim();
    const merchantName = String(body.merchantName || 'Aqua Community').trim();
    const gateway = String(body.gateway || 'example').trim() as GooglePayGateway;
    const gatewayMerchantId = String(body.gatewayMerchantId || '').trim();
    const countryCode = (String(body.countryCode || 'US').trim().toUpperCase() || 'US').slice(0, 2);
    const upiEnabled = body.upiEnabled !== false;
    const upiVpa = String(body.upiVpa || '').trim().toLowerCase();
    const upiMerchantName = String(body.upiMerchantName || '').trim();

    if (merchantName.length < 2) {
      throw new StaticFallbackError('Merchant name must be at least 2 characters.', 400);
    }
    if (upiVpa && !UPI_VPA_REGEX.test(upiVpa)) {
      throw new StaticFallbackError('Enter a valid merchant UPI ID (e.g. studio@okicici).', 400);
    }
    if (environment === 'PRODUCTION') {
      if (gateway === 'upi_direct') {
        if (!upiVpa) {
          throw new StaticFallbackError('Merchant UPI VPA is required for PRODUCTION UPI Direct mode.', 400);
        }
      } else {
        if (merchantId.length < 6) {
          throw new StaticFallbackError('Google Pay Merchant ID is required for PRODUCTION.', 400);
        }
        if (gateway === 'example' || !gatewayMerchantId) {
          throw new StaticFallbackError('Select a real gateway and enter your Gateway Merchant ID for PRODUCTION.', 400);
        }
      }
    }

    const next: GooglePayMerchantConfig = {
      enabled: body.enabled !== false,
      environment,
      merchantId,
      merchantName,
      gateway,
      gatewayMerchantId,
      countryCode,
      upiEnabled,
      upiVpa,
      upiMerchantName,
      updatedAt: new Date().toISOString(),
    };
    const map = readJsonStorage<Record<string, GooglePayMerchantConfig>>(GOOGLE_PAY_CONFIG_KEY, {});
    map[user.uid] = next;
    writeJsonStorage(GOOGLE_PAY_CONFIG_KEY, map);
    return { config: next };
  }

  // Google Wallet REST API directly via browser OAuth token (no backend server required)
  if (path === '/api/wallet/status' && method === 'GET') {
    const allPasses = readJsonStorage<WalletPassRecord[]>(WALLET_PASSES_KEY, []);
    const configs = readJsonStorage<Record<string, WalletIssuerProfile>>(WALLET_CONFIGS_KEY, {});
    const userConfig = currentUid ? configs[currentUid] || null : null;
    const passes = currentUid ? allPasses.filter((p) => p.ownerUid === currentUid) : [];
    return {
      status: {
        serverConfigured: false,
        hasServiceAccount: false,
        issuerId: userConfig?.issuerId || '',
        apiEndpoint: WALLET_API_BASE,
        userConfig,
      },
      passes,
    };
  }

  if (path === '/api/wallet/config' && method === 'PUT') {
    const { user } = await getOrCreateCurrentUser();
    const issuerId = String(body.issuerId || '').trim().replace(/[^0-9]/g, '');
    if (!/^[0-9]{6,30}$/.test(issuerId)) {
      throw new StaticFallbackError('Google Wallet Issuer ID must be 6–30 digits.', 400);
    }
    const organizationName = String(body.organizationName || 'Aqua Creator Studio').trim();
    if (organizationName.length < 2) {
      throw new StaticFallbackError('Studio or brand name is required.', 400);
    }
    const defaultAccentColor = /^#[0-9a-fA-F]{6}$/.test(String(body.defaultAccentColor || ''))
      ? String(body.defaultAccentColor)
      : '#0284c7';
    const defaultPassType: WalletPassCategory =
      body.defaultPassType === 'member' || body.defaultPassType === 'event' ? body.defaultPassType : 'creator';

    const userConfig: WalletIssuerProfile = {
      issuerId,
      organizationName,
      defaultAccentColor,
      defaultPassType,
      updatedAt: new Date().toISOString(),
    };
    const configs = readJsonStorage<Record<string, WalletIssuerProfile>>(WALLET_CONFIGS_KEY, {});
    configs[user.uid] = userConfig;
    writeJsonStorage(WALLET_CONFIGS_KEY, configs);
    return { userConfig };
  }

  if (path === '/api/wallet/verify' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const configs = readJsonStorage<Record<string, WalletIssuerProfile>>(WALLET_CONFIGS_KEY, {});
    const userConfig = configs[user.uid];
    const issuerId = String(body.issuerId || userConfig?.issuerId || '').trim().replace(/[^0-9]/g, '');
    const walletToken = getWalletAccessToken();
    const details: string[] = [];

    if (!/^[0-9]{6,30}$/.test(issuerId)) {
      details.push('Issuer ID is missing or invalid.');
      const verification: WalletVerifyResult = {
        ok: false,
        authMode: walletToken ? 'oauth' : 'none',
        issuerId,
        message: 'Save your numeric Google Wallet Issuer ID first.',
        details,
      };
      return { verification };
    }
    details.push(`Issuer ID format valid (${issuerId})`);

    if (!walletToken) {
      details.push('No Google Wallet OAuth token authorized in this browser session.');
      const verification: WalletVerifyResult = {
        ok: false,
        authMode: 'none',
        issuerId,
        message: 'Click "Authorize Google Wallet" first to verify.',
        details,
      };
      return { verification };
    }

    const probeRes = await fetch(
      `${WALLET_API_BASE}/genericClass?issuerId=${encodeURIComponent(issuerId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${walletToken}` },
      },
    );
    if (probeRes.ok) {
      details.push('Google Wallet Objects API v1 accepted your Issuer ID and OAuth token.');
      return {
        verification: {
          ok: true,
          authMode: 'oauth',
          issuerId,
          message: 'Google Wallet connection verified! Ready to issue live Generic Passes.',
          details,
        } satisfies WalletVerifyResult,
      };
    }
    const errJson = (await probeRes.json().catch(() => null)) as any;
    const msg = errJson?.error?.message || `Google Wallet API returned HTTP ${probeRes.status}.`;
    details.push(msg);
    return {
      verification: {
        ok: false,
        authMode: 'oauth',
        issuerId,
        message: msg,
        details,
      } satisfies WalletVerifyResult,
    };
  }

  if (path === '/api/wallet/passes' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const walletToken = getWalletAccessToken();
    if (!walletToken) {
      throw new StaticFallbackError(
        'Connect Google Wallet first to authorize your Issuer account (https://www.googleapis.com/auth/wallet_object.issuer).',
        401,
      );
    }
    const configs = readJsonStorage<Record<string, WalletIssuerProfile>>(WALLET_CONFIGS_KEY, {});
    const issuerId = String(body.issuerId || configs[user.uid]?.issuerId || '').trim().replace(/[^0-9]/g, '');
    if (!/^[0-9]{6,30}$/.test(issuerId)) {
      throw new StaticFallbackError(
        'Enter your numeric Google Wallet Issuer ID from pay.google.com/business/console.',
        400,
      );
    }

    const passType: WalletPassCategory =
      body.passType === 'member' || body.passType === 'event' ? body.passType : 'creator';
    const cardTitle = String(body.cardTitle || '').trim();
    const header = String(body.header || '').trim();
    const subheader = String(body.subheader || '').trim();
    const barcodeValue = String(body.barcodeValue || '').trim();
    const heroImageUrl = String(body.heroImageUrl || '').trim();
    const hexBackgroundColor = /^#[0-9a-fA-F]{6}$/.test(String(body.hexBackgroundColor || ''))
      ? String(body.hexBackgroundColor)
      : '#0284c7';

    if (cardTitle.length < 2 || header.length < 2 || barcodeValue.length < 2) {
      throw new StaticFallbackError('Card title, header, and QR barcode value are required.', 400);
    }
    if (heroImageUrl && !isSafeHttpUrl(heroImageUrl)) {
      throw new StaticFallbackError('Hero image URL must be a valid http(s) URL.', 400);
    }

    const classSuffix = `aqua_${passType}_pass_v1`;
    const classId = `${issuerId}.${classSuffix}`;
    const passId = `wlt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const objectSuffix = `${passId}_${user.uid.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 12) || 'member'}`;
    const objectId = `${issuerId}.${objectSuffix}`;

    const classCheckRes = await fetch(
      `${WALLET_API_BASE}/genericClass/${encodeURIComponent(classId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${walletToken}` },
      },
    );

    if (classCheckRes.status === 404) {
      const classCreateRes = await fetch(`${WALLET_API_BASE}/genericClass`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${walletToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: classId,
          multipleDevicesAndHoldersAllowedStatus: 'MULTIPLE_HOLDERS',
        }),
      });
      if (!classCreateRes.ok && classCreateRes.status !== 409) {
        const errData = (await classCreateRes.json().catch(() => null)) as any;
        throw new StaticFallbackError(
          errData?.error?.message || `Google Wallet GenericClass failed (${classCreateRes.status}).`,
          classCreateRes.status,
        );
      }
    } else if (!classCheckRes.ok) {
      const errData = (await classCheckRes.json().catch(() => null)) as any;
      throw new StaticFallbackError(
        errData?.error?.message ||
          `Google Wallet API rejected Issuer lookup (${classCheckRes.status}). Verify your Issuer ID and enabled Google Wallet API.`,
        classCheckRes.status,
      );
    }

    const objRes = await fetch(`${WALLET_API_BASE}/genericObject`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${walletToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: objectId,
        classId,
        state: 'ACTIVE',
        hexBackgroundColor,
        cardTitle: { defaultValue: { language: 'en-US', value: cardTitle } },
        header: { defaultValue: { language: 'en-US', value: header } },
        ...(subheader
          ? { subheader: { defaultValue: { language: 'en-US', value: subheader } } }
          : {}),
        barcode: {
          type: 'QR_CODE',
          value: barcodeValue,
          alternateText: barcodeValue.slice(0, 40),
        },
        ...(heroImageUrl
          ? {
              heroImage: {
                sourceUri: { uri: heroImageUrl },
                contentDescription: {
                  defaultValue: { language: 'en-US', value: `${cardTitle} cover image` },
                },
              },
            }
          : {}),
      }),
    });

    if (!objRes.ok && objRes.status !== 409) {
      const errData = (await objRes.json().catch(() => null)) as any;
      throw new StaticFallbackError(
        errData?.error?.message || `Google Wallet GenericObject creation failed (${objRes.status}).`,
        objRes.status,
      );
    }

    const now = new Date().toISOString();
    const record: WalletPassRecord = {
      id: passId,
      ownerUid: user.uid,
      issuerId,
      classId,
      objectId,
      passType,
      cardTitle,
      header,
      subheader,
      barcodeValue,
      heroImageUrl,
      hexBackgroundColor,
      saveUrl: '',
      syncedToGoogle: true,
      state: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    const allPasses = readJsonStorage<WalletPassRecord[]>(WALLET_PASSES_KEY, []);
    allPasses.unshift(record);
    writeJsonStorage(WALLET_PASSES_KEY, allPasses);
    return { pass: record };
  }

  m = path.match(/^\/api\/wallet\/passes\/([^/]+)$/);
  if (m && method === 'PATCH') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const id = decodeURIComponent(m[1]);
    const allPasses = readJsonStorage<WalletPassRecord[]>(WALLET_PASSES_KEY, []);
    const idx = allPasses.findIndex((p) => p.id === id);
    if (idx === -1) throw new StaticFallbackError('Wallet pass not found.', 404);
    if (allPasses[idx].ownerUid !== currentUid) {
      throw new StaticFallbackError('Only the pass creator can update this pass.', 403);
    }
    const nextState: 'ACTIVE' | 'COMPLETED' | 'EXPIRED' =
      body.state === 'COMPLETED' || body.state === 'EXPIRED' ? body.state : 'ACTIVE';
    const walletToken = getWalletAccessToken();
    if (allPasses[idx].syncedToGoogle && walletToken) {
      await fetch(
        `${WALLET_API_BASE}/genericObject/${encodeURIComponent(allPasses[idx].objectId)}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${walletToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ state: nextState }),
        },
      ).catch(() => null);
    }
    allPasses[idx] = { ...allPasses[idx], state: nextState, updatedAt: new Date().toISOString() };
    writeJsonStorage(WALLET_PASSES_KEY, allPasses);
    return { pass: allPasses[idx] };
  }

  m = path.match(/^\/api\/wallet\/passes\/([^/]+)$/);
  if (m && method === 'DELETE') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const id = decodeURIComponent(m[1]);
    const allPasses = readJsonStorage<WalletPassRecord[]>(WALLET_PASSES_KEY, []);
    const idx = allPasses.findIndex((p) => p.id === id);
    if (idx === -1) throw new StaticFallbackError('Wallet pass not found.', 404);
    if (allPasses[idx].ownerUid !== currentUid) {
      throw new StaticFallbackError('Only the pass creator can delete this pass.', 403);
    }
    allPasses.splice(idx, 1);
    writeJsonStorage(WALLET_PASSES_KEY, allPasses);
    return { deleted: true };
  }

  if (path === '/api/library/import/url' && method === 'POST') {
    const rawUrl = String(body?.url || '').trim();
    const provider = String(body?.provider || 'auto');
    const username = String(body?.username || '').trim();
    const listType = body?.listType === 'ANIME' ? 'ANIME' : body?.listType === 'BOTH' ? 'BOTH' : 'MANGA';

    const fetchAniListClient = async (user: string, typeMode: 'MANGA' | 'ANIME' | 'BOTH') => {
      const types: Array<'MANGA' | 'ANIME'> = typeMode === 'BOTH' ? ['MANGA', 'ANIME'] : [typeMode];
      const allItems = [];
      const q = `query ($userName: String!, $type: MediaType!) {
        MediaListCollection(userName: $userName, type: $type) {
          lists { entries { status progress score(format: POINT_10) notes media { type format countryOfOrigin chapters episodes siteUrl title { english romaji native } coverImage { large medium } } } }
        }
      }`;
      for (const t of types) {
        const res = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query: q, variables: { userName: user, type: t } }),
        });
        const json = await res.json();
        if (!res.ok || json?.errors?.length) {
          throw new StaticFallbackError(
            json?.errors?.[0]?.message || `AniList returned HTTP ${res.status}.`,
            502,
          );
        }
        allItems.push(...parseLibraryJson(JSON.stringify(json), `https://anilist.co/user/${encodeURIComponent(user)}`));
      }
      return {
        provider: 'anilist' as const,
        sourceLabel: `AniList (${user})`,
        sourceUrl: `https://anilist.co/user/${encodeURIComponent(user)}/mangalist`,
        items: dedupeImportedItems(allItems),
      };
    };

    if (provider === 'anilist' && username) {
      return fetchAniListClient(username, listType);
    }

    if (rawUrl) {
      const detected = detectWebsiteSource(rawUrl);
      if (detected.kind === 'anilist' && detected.username) {
        return fetchAniListClient(detected.username, detected.listType || listType);
      }
      if (detected.kind === 'mangadex' && detected.listId) {
        const listRes = await fetch(`https://api.mangadex.org/list/${encodeURIComponent(detected.listId)}`);
        if (!listRes.ok) throw new StaticFallbackError(`MangaDex returned HTTP ${listRes.status}.`, 502);
        const listJson = await listRes.json();
        const ids: string[] = (listJson?.data?.relationships || [])
          .filter((r: any) => r?.type === 'manga' && r?.id)
          .map((r: any) => r.id)
          .slice(0, 100);
        if (ids.length === 0) {
          return { provider: 'mangadex', sourceLabel: 'MangaDex List', sourceUrl: rawUrl, items: [] };
        }
        const mRes = await fetch(
          `https://api.mangadex.org/manga?limit=100&${ids.map((id) => `ids[]=${encodeURIComponent(id)}`).join('&')}&includes[]=cover_art`,
        );
        const mJson = await mRes.json();
        const items = dedupeImportedItems(
          (mJson?.data || []).map((m: any) => {
            const titleObj = m?.attributes?.title || {};
            const title = titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || '';
            const coverRel = (m?.relationships || []).find((r: any) => r?.type === 'cover_art' && r?.attributes?.fileName);
            return {
              title: String(title || ''),
              mediaType: mapExternalMediaType(m?.attributes?.originalLanguage === 'ko' ? 'Manhwa' : 'Manga'),
              status: 'plan_to_watch' as const,
              progress: 0,
              totalEpisodes: m?.attributes?.lastChapter ? Number(m.attributes.lastChapter) || null : null,
              rating: null,
              coverUrl: coverRel ? sanitizeOptionalHttpUrl(`https://uploads.mangadex.org/covers/${m.id}/${coverRel.attributes.fileName}.256.jpg`) : '',
              sourceUrl: `https://mangadex.org/title/${m.id}`,
              notes: 'Imported from MangaDex list',
            };
          }),
        );
        return {
          provider: 'mangadex',
          sourceLabel: `MangaDex (${listJson?.data?.attributes?.name || 'List'})`,
          sourceUrl: rawUrl,
          items,
        };
      }
    }

    throw new StaticFallbackError(
      'Direct scraping of arbitrary websites requires the Aqua server proxy. Use an AniList/MangaDex URL or upload an XML/JSON/CSV/HTML Bookmarks export file.',
      503,
    );
  }

  if (path === '/api/connectors' && method === 'GET') {
    const custom = readJsonStorage<MangaWebsiteConnector[]>(CONNECTORS_STORE_KEY, []).filter(
      (c) => currentUid && c.ownerUid === currentUid,
    );
    return { connectors: [...BUILTIN_MANGA_CONNECTORS, ...custom] };
  }

  if (path === '/api/connectors' && method === 'POST') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const rawUrl = String(body?.url || '').trim();
    if (!rawUrl || !isSafeHttpUrl(rawUrl)) {
      throw new StaticFallbackError('Enter a valid public https:// or http:// website URL.', 400);
    }
    const baseUrl = normalizeConnectorBaseUrl(rawUrl);
    const preset = inferConnectorPreset(rawUrl, String(body?.name || ''));
    const all = readJsonStorage<MangaWebsiteConnector[]>(CONNECTORS_STORE_KEY, []);
    if (all.some((c) => c.ownerUid === currentUid && c.baseUrl.toLowerCase() === baseUrl.toLowerCase())) {
      throw new StaticFallbackError(`Website ${baseUrl} is already in your connectors.`, 409);
    }
    const now = new Date().toISOString();
    const connector: MangaWebsiteConnector = {
      id: `con_${Date.now().toString(36)}`,
      ownerUid: currentUid,
      name: preset.name,
      baseUrl: preset.baseUrl,
      connectorType: preset.connectorType,
      searchPathTemplate:
        typeof body?.searchPathTemplate === 'string' && body.searchPathTemplate.trim()
          ? body.searchPathTemplate.trim()
          : preset.searchPathTemplate,
      catalogUrl: preset.catalogUrl,
      defaultMediaType: String(body?.defaultMediaType || preset.defaultMediaType),
      isBuiltIn: false,
      status: 'active',
      lastSyncedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    all.unshift(connector);
    writeJsonStorage(CONNECTORS_STORE_KEY, all);
    return { connector };
  }

  m = path.match(/^\/api\/connectors\/([^/]+)$/);
  if (m && method === 'PATCH') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const id = decodeURIComponent(m[1]);
    const all = readJsonStorage<MangaWebsiteConnector[]>(CONNECTORS_STORE_KEY, []);
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) throw new StaticFallbackError('Connector not found.', 404);
    if (all[idx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden', 403);
    all[idx] = {
      ...all[idx],
      name: typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : all[idx].name,
      status: body?.status === 'disabled' ? 'disabled' : body?.status === 'active' ? 'active' : all[idx].status,
      updatedAt: new Date().toISOString(),
    };
    writeJsonStorage(CONNECTORS_STORE_KEY, all);
    return { connector: all[idx] };
  }

  m = path.match(/^\/api\/connectors\/([^/]+)$/);
  if (m && method === 'DELETE') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const id = decodeURIComponent(m[1]);
    const all = readJsonStorage<MangaWebsiteConnector[]>(CONNECTORS_STORE_KEY, []);
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) throw new StaticFallbackError('Connector not found.', 404);
    if (all[idx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden', 403);
    all.splice(idx, 1);
    writeJsonStorage(CONNECTORS_STORE_KEY, all);
    return { deleted: true };
  }

  m = path.match(/^\/api\/connectors\/([^/]+)\/browse$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const all = [
      ...BUILTIN_MANGA_CONNECTORS,
      ...readJsonStorage<MangaWebsiteConnector[]>(CONNECTORS_STORE_KEY, []),
    ];
    const connector = all.find((c) => c.id === id);
    if (!connector) throw new StaticFallbackError('Website connector not found.', 404);
    if (connector.connectorType === 'mangadex') {
      const q = String(body?.query || '').trim();
      const apiUrl = q
        ? `https://api.mangadex.org/manga?limit=24&title=${encodeURIComponent(q)}&order[followedCount]=desc&includes[]=cover_art`
        : 'https://api.mangadex.org/manga?limit=24&order[followedCount]=desc&includes[]=cover_art';
      const mRes = await fetch(apiUrl);
      const mJson = await mRes.json();
      const items = (mJson?.data || []).map((row: any) => {
        const attrs = row?.attributes || {};
        const titleObj = attrs?.title || {};
        const title = String(titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || '');
        const coverRel = (row?.relationships || []).find((r: any) => r?.type === 'cover_art' && r?.attributes?.fileName);
        return {
          title,
          url: `https://mangadex.org/title/${row.id}`,
          coverUrl: coverRel
            ? sanitizeOptionalHttpUrl(`https://uploads.mangadex.org/covers/${row.id}/${coverRel.attributes.fileName}.256.jpg`)
            : '',
          mediaType: mapExternalMediaType(attrs?.originalLanguage === 'ko' ? 'Manhwa' : 'Manga'),
          latestChapter: attrs?.lastChapter ? `Ch. ${attrs.lastChapter}` : '',
          latestChapterNumber: attrs?.lastChapter ? Number(attrs.lastChapter) || null : null,
          description: String(attrs?.description?.en || '').slice(0, 220),
          connectorId: connector.id,
          connectorName: connector.name,
        };
      });
      return { connector, fetchedUrl: connector.catalogUrl, items };
    }
    if (connector.connectorType === 'anilist') {
      const q = String(body?.query || '').trim();
      const gqlRes = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          query: ANILIST_MANGA_BROWSE_QUERY,
          variables: q ? { search: q, sort: ['POPULARITY_DESC'] } : { sort: ['TRENDING_DESC'] },
        }),
      });
      if (!gqlRes.ok) throw new StaticFallbackError(`AniList returned HTTP ${gqlRes.status}`, 502);
      const json = await gqlRes.json();
      return {
        connector,
        fetchedUrl: q ? `https://anilist.co/search/manga?search=${encodeURIComponent(q)}` : connector.catalogUrl,
        items: parseAniListBrowseResponse(json, connector),
      };
    }
    if (connector.connectorType === 'jikan') {
      const q = String(body?.query || '').trim();
      const apiUrl = q
        ? `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(q)}&limit=24&sfw`
        : 'https://api.jikan.moe/v4/top/manga?limit=24';
      const jRes = await fetch(apiUrl);
      if (!jRes.ok) throw new StaticFallbackError(`Jikan returned HTTP ${jRes.status}`, 502);
      const json = await jRes.json();
      return {
        connector,
        fetchedUrl: q ? `https://myanimelist.net/manga.php?q=${encodeURIComponent(q)}` : connector.catalogUrl,
        items: parseJikanBrowseResponse(json, connector),
      };
    }
    throw new StaticFallbackError(
      `Fetching live pages from ${connector.baseUrl} requires the Aqua server proxy. Open ${connector.baseUrl} directly or run with the backend server.`,
      503,
    );
  }

  m = path.match(/^\/api\/connectors\/([^/]+)\/series$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const all = [
      ...BUILTIN_MANGA_CONNECTORS,
      ...readJsonStorage<MangaWebsiteConnector[]>(CONNECTORS_STORE_KEY, []),
    ];
    const connector = all.find((c) => c.id === id);
    if (!connector) throw new StaticFallbackError('Website connector not found.', 404);
    const rawUrl = String(body?.url || '').trim();
    if (!rawUrl || !isSafeHttpUrl(rawUrl)) {
      throw new StaticFallbackError('Valid series URL is required.', 400);
    }
    const targetUrl = new URL(rawUrl);
    if (connector.connectorType === 'anilist') {
      const idMatch = targetUrl.pathname.match(/^\/manga\/(\d+)/);
      if (!idMatch) throw new StaticFallbackError('Invalid AniList manga URL.', 400);
      const gqlRes = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: ANILIST_MANGA_DETAIL_QUERY, variables: { id: Number(idMatch[1]) } }),
      });
      if (!gqlRes.ok) throw new StaticFallbackError(`AniList returned HTTP ${gqlRes.status}`, 502);
      const json = await gqlRes.json();
      return { detail: parseAniListSeriesDetailResponse(json, rawUrl) };
    }
    if (connector.connectorType === 'jikan') {
      const idMatch = targetUrl.pathname.match(/^\/manga\/(\d+)/);
      if (!idMatch) throw new StaticFallbackError('Invalid MyAnimeList manga URL.', 400);
      const jRes = await fetch(`https://api.jikan.moe/v4/manga/${idMatch[1]}/full`);
      if (!jRes.ok) throw new StaticFallbackError(`Jikan returned HTTP ${jRes.status}`, 502);
      const json = await jRes.json();
      return { detail: parseJikanSeriesDetailResponse(json, rawUrl) };
    }
    throw new StaticFallbackError(
      `Loading chapters from ${connector.baseUrl} requires the Aqua server proxy.`,
      503,
    );
  }

  if (path === '/api/collections' && method === 'GET') {
    const mineOnly = params.get('mine') === '1';
    const division = params.get('division') || 'all';
    const ownerUid = params.get('ownerUid') || '';
    const q = (params.get('q') || '').trim().toLowerCase();
    if (mineOnly && !currentUid) throw new StaticFallbackError('Authentication required.', 401);
    const store = readJsonStorage<{ collections: UserCollection[]; items: UserCollectionItem[] }>(
      COLLECTIONS_STORE_KEY,
      { collections: [], items: [] },
    );
    let list = store.collections.filter((c) => {
      if (mineOnly) return c.ownerUid === currentUid;
      if (ownerUid) return c.ownerUid === ownerUid && (ownerUid === currentUid || c.visibility === 'public');
      return c.visibility === 'public';
    });
    if (division === 'entertainment' || division === 'technology') {
      list = list.filter((c) => c.division === division || c.division === 'all');
    }
    if (q) {
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.ownerUsername.toLowerCase().includes(q),
      );
    }
    return { collections: list };
  }

  m = path.match(/^\/api\/collections\/([^/]+)$/);
  if (m && method === 'GET') {
    const id = decodeURIComponent(m[1]);
    const store = readJsonStorage<{ collections: UserCollection[]; items: UserCollectionItem[] }>(
      COLLECTIONS_STORE_KEY,
      { collections: [], items: [] },
    );
    const col = store.collections.find((c) => c.id === id);
    if (!col) throw new StaticFallbackError('Collection not found.', 404);
    if (col.visibility === 'private' && col.ownerUid !== currentUid) {
      throw new StaticFallbackError('This collection is private.', 403);
    }
    return {
      collection: {
        ...col,
        items: store.items.filter((it) => it.collectionId === id),
      },
    };
  }

  if (path === '/api/collections' && method === 'POST') {
    const { user } = await getOrCreateCurrentUser();
    const title = String(body?.title || '').trim();
    if (title.length < 2) throw new StaticFallbackError('Collection title must be at least 2 characters.', 400);
    const store = readJsonStorage<{ collections: UserCollection[]; items: UserCollectionItem[] }>(
      COLLECTIONS_STORE_KEY,
      { collections: [], items: [] },
    );
    const now = new Date().toISOString();
    const col: UserCollection = {
      id: `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ownerUid: user.uid,
      ownerUsername: user.username || 'member',
      ownerDisplayName: user.displayName,
      ownerAvatarUrl: user.avatarUrl || '',
      title,
      description: String(body?.description || '').trim(),
      division: ['all', 'entertainment', 'technology'].includes(body?.division) ? body.division : 'all',
      visibility: body?.visibility === 'private' ? 'private' : 'public',
      itemsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    store.collections.unshift(col);
    writeJsonStorage(COLLECTIONS_STORE_KEY, store);
    return { collection: col };
  }

  m = path.match(/^\/api\/collections\/([^/]+)$/);
  if (m && method === 'PATCH') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const id = decodeURIComponent(m[1]);
    const store = readJsonStorage<{ collections: UserCollection[]; items: UserCollectionItem[] }>(
      COLLECTIONS_STORE_KEY,
      { collections: [], items: [] },
    );
    const idx = store.collections.findIndex((c) => c.id === id);
    if (idx === -1) throw new StaticFallbackError('Collection not found.', 404);
    if (store.collections[idx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden', 403);
    store.collections[idx] = {
      ...store.collections[idx],
      title: typeof body?.title === 'string' && body.title.trim() ? body.title.trim() : store.collections[idx].title,
      description: typeof body?.description === 'string' ? body.description.trim() : store.collections[idx].description,
      division: ['all', 'entertainment', 'technology'].includes(body?.division)
        ? body.division
        : store.collections[idx].division,
      visibility:
        body?.visibility === 'private' || body?.visibility === 'public'
          ? body.visibility
          : store.collections[idx].visibility,
      updatedAt: new Date().toISOString(),
    };
    writeJsonStorage(COLLECTIONS_STORE_KEY, store);
    return { collection: store.collections[idx] };
  }

  m = path.match(/^\/api\/collections\/([^/]+)$/);
  if (m && method === 'DELETE') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const id = decodeURIComponent(m[1]);
    const store = readJsonStorage<{ collections: UserCollection[]; items: UserCollectionItem[] }>(
      COLLECTIONS_STORE_KEY,
      { collections: [], items: [] },
    );
    const idx = store.collections.findIndex((c) => c.id === id);
    if (idx === -1) throw new StaticFallbackError('Collection not found.', 404);
    if (store.collections[idx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden', 403);
    store.collections.splice(idx, 1);
    store.items = store.items.filter((it) => it.collectionId !== id);
    writeJsonStorage(COLLECTIONS_STORE_KEY, store);
    return { deleted: true };
  }

  m = path.match(/^\/api\/collections\/([^/]+)\/items$/);
  if (m && method === 'POST') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const collectionId = decodeURIComponent(m[1]);
    const store = readJsonStorage<{ collections: UserCollection[]; items: UserCollectionItem[] }>(
      COLLECTIONS_STORE_KEY,
      { collections: [], items: [] },
    );
    const colIdx = store.collections.findIndex((c) => c.id === collectionId);
    if (colIdx === -1) throw new StaticFallbackError('Collection not found.', 404);
    if (store.collections[colIdx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden', 403);
    const targetId = String(body?.targetId || '').trim();
    const itemType = ['post', 'manga', 'project', 'link'].includes(body?.itemType) ? body.itemType : 'link';
    if (targetId && store.items.some((i) => i.collectionId === collectionId && i.itemType === itemType && i.targetId === targetId)) {
      throw new StaticFallbackError('This item is already saved in the selected collection.', 409);
    }
    const now = new Date().toISOString();
    const item: UserCollectionItem = {
      id: `citem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      collectionId,
      itemType,
      targetId,
      title: String(body?.title || '').trim(),
      subtitle: String(body?.subtitle || '').trim(),
      url: String(body?.url || '').trim(),
      coverUrl: String(body?.coverUrl || '').trim(),
      note: String(body?.note || '').trim(),
      createdAt: now,
    };
    store.items.unshift(item);
    store.collections[colIdx] = {
      ...store.collections[colIdx],
      itemsCount: store.items.filter((it) => it.collectionId === collectionId).length,
      updatedAt: now,
    };
    writeJsonStorage(COLLECTIONS_STORE_KEY, store);
    return { item, collection: store.collections[colIdx] };
  }

  m = path.match(/^\/api\/collections\/([^/]+)\/items\/([^/]+)$/);
  if (m && method === 'DELETE') {
    if (!currentUid) throw new StaticFallbackError('Sign in required.', 401);
    const collectionId = decodeURIComponent(m[1]);
    const itemId = decodeURIComponent(m[2]);
    const store = readJsonStorage<{ collections: UserCollection[]; items: UserCollectionItem[] }>(
      COLLECTIONS_STORE_KEY,
      { collections: [], items: [] },
    );
    const colIdx = store.collections.findIndex((c) => c.id === collectionId);
    if (colIdx === -1) throw new StaticFallbackError('Collection not found.', 404);
    if (store.collections[colIdx].ownerUid !== currentUid) throw new StaticFallbackError('Forbidden', 403);
    store.items = store.items.filter((it) => !(it.id === itemId && it.collectionId === collectionId));
    store.collections[colIdx] = {
      ...store.collections[colIdx],
      itemsCount: store.items.filter((it) => it.collectionId === collectionId).length,
      updatedAt: new Date().toISOString(),
    };
    writeJsonStorage(COLLECTIONS_STORE_KEY, store);
    return { deleted: true };
  }

  throw new StaticFallbackError(
    'This server-side route is unavailable in standalone browser mode.',
    503,
  );
}
