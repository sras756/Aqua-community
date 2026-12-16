import type {
  AiCodeReviewResult,
  AiDraftAssistResult,
  AiThreadDigestResult,
  ConnectorSeriesDetail,
  ConnectorTitleItem,
  MangaWebsiteConnector,
  NewspaperArticle,
  SemanticSearchCommunityPayload,
  SemanticSearchMatch,
  SemanticSearchPostPayload,
  SemanticSearchResponse,
  TrendingTopicItem,
} from '../shared/types';
import type { LighthousePageSpeedResult } from '../components/dev/PageSpeedAnalyzer';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'have', 'just',
  'about', 'what', 'when', 'where', 'which', 'their', 'there', 'they', 'them', 'then',
  'than', 'some', 'more', 'very', 'also', 'only', 'like', 'been', 'will', 'would',
  'could', 'should', 'make', 'made', 'over', 'such', 'after', 'before', 'here', 'still',
  'even', 'much', 'most', 'need', 'want', 'using', 'used', 'work', 'how', 'why', 'who',
  'are', 'was', 'were', 'has', 'had', 'not', 'but', 'can', 'out', 'all', 'any', 'our',
  'you', 'its', 'new', 'one', 'two', 'now', 'get', 'see', 'way', 'day', 'post', 'posts',
]);

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9_+#.-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

export function fallbackTrendingTopics(body: unknown): {
  topics: TrendingTopicItem[];
  analyzedCount: number;
  generatedAt: string;
} {
  const payload = (body || {}) as {
    posts?: Array<{
      id?: string;
      title?: string;
      body?: string;
      category?: string;
      flair?: string;
      division?: string;
      score?: number;
      commentCount?: number;
    }>;
  };
  const posts = Array.isArray(payload.posts) ? payload.posts : [];

  const buckets = new Map<
    string,
    {
      label: string;
      weight: number;
      mentions: number;
      divisions: Record<string, number>;
      sampleTitle: string;
    }
  >();

  for (const p of posts) {
    const engagement = Math.max(1, Number(p.score || 0) + Number(p.commentCount || 0) * 1.5);
    const div =
      p.division === 'entertainment' || p.division === 'technology' ? p.division : 'general';
    const seenInPost = new Set<string>();

    const candidates: Array<{ key: string; label: string; boost: number }> = [];
    if (p.flair && String(p.flair).trim().length >= 2) {
      const f = String(p.flair).trim();
      candidates.push({ key: f.toLowerCase(), label: f, boost: 2.2 });
    }
    if (p.category && String(p.category).trim().length >= 2) {
      const c = String(p.category).trim();
      candidates.push({ key: c.toLowerCase(), label: c, boost: 1.5 });
    }
    const words = tokenize(`${p.title || ''} ${String(p.body || '').slice(0, 220)}`);
    for (const w of words) {
      candidates.push({ key: w, label: w.charAt(0).toUpperCase() + w.slice(1), boost: 1 });
    }

    for (const cand of candidates) {
      if (seenInPost.has(cand.key)) continue;
      seenInPost.add(cand.key);
      const cur = buckets.get(cand.key) || {
        label: cand.label,
        weight: 0,
        mentions: 0,
        divisions: { entertainment: 0, technology: 0, general: 0 },
        sampleTitle: String(p.title || '').slice(0, 90),
      };
      cur.weight += engagement * cand.boost;
      cur.mentions += 1;
      cur.divisions[div] = (cur.divisions[div] || 0) + 1;
      buckets.set(cand.key, cur);
    }
  }

  const topics: TrendingTopicItem[] = Array.from(buckets.entries())
    .sort((a, b) => b[1].mentions - a[1].mentions || b[1].weight - a[1].weight)
    .slice(0, 6)
    .map(([key, info]) => {
      const topDiv = (Object.entries(info.divisions).sort((a, b) => b[1] - a[1])[0]?.[0] ||
        'general') as TrendingTopicItem['division'];
      return {
        tag: info.label.replace(/\s+/g, ''),
        keyword: key,
        summary: info.sampleTitle
          ? `Active in "${info.sampleTitle}"`
          : `Discussed across ${info.mentions} recent public posts`,
        division: topDiv,
        mentions: info.mentions,
      };
    });

  return {
    topics,
    analyzedCount: posts.length,
    generatedAt: new Date().toISOString(),
  };
}

export async function fallbackNewspaper(params: URLSearchParams): Promise<{
  articles: NewspaperArticle[];
  error?: string;
}> {
  const category = (params.get('category') || 'all').toLowerCase();
  const articles: NewspaperArticle[] = [];

  const tasks: Array<Promise<void>> = [];

  if (category === 'all' || category === 'technology' || category === 'dev' || category === 'ai') {
    tasks.push(
      fetch('https://dev.to/api/articles?per_page=8')
        .then((r) => (r.ok ? r.json() : []))
        .then((rows: any[]) => {
          if (!Array.isArray(rows)) return;
          for (const item of rows) {
            if (!item?.title || !item?.url) continue;
            articles.push({
              id: `devto_${item.id}`,
              title: String(item.title),
              summary: String(item.description || ''),
              url: String(item.url),
              sourceName: 'DEV Community',
              category: 'Technology',
              publishedAt: String(item.published_at || new Date().toISOString()),
              imageUrl: item.cover_image ? String(item.cover_image) : null,
            });
          }
        })
        .catch(() => {}),
    );

    tasks.push(
      fetch('https://hacker-news.firebaseio.com/v0/topstories.json')
        .then((r) => (r.ok ? r.json() : []))
        .then(async (ids: number[]) => {
          if (!Array.isArray(ids)) return;
          const items = await Promise.all(
            ids.slice(0, 6).map((id) =>
              fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null),
            ),
          );
          for (const it of items) {
            if (!it?.title || !it?.url) continue;
            articles.push({
              id: `hn_${it.id}`,
              title: String(it.title),
              summary: `${Number(it.score || 0)} points · ${Number(it.descendants || 0)} comments on Hacker News`,
              url: String(it.url),
              sourceName: 'Hacker News',
              category: 'Technology',
              publishedAt: it.time ? new Date(Number(it.time) * 1000).toISOString() : new Date().toISOString(),
              imageUrl: null,
            });
          }
        })
        .catch(() => {}),
    );
  }

  if (category === 'all' || category === 'entertainment' || category === 'anime' || category === 'manga') {
    tasks.push(
      fetch('https://api.jikan.moe/v4/top/anime?filter=airing&limit=6')
        .then((r) => (r.ok ? r.json() : null))
        .then((json: any) => {
          const rows = Array.isArray(json?.data) ? json.data : [];
          for (const item of rows) {
            if (!item?.title || !item?.url) continue;
            articles.push({
              id: `jikan_${item.mal_id}`,
              title: `${item.title} (${item.type || 'Anime'}${item.score ? ` · ★ ${item.score}` : ''})`,
              summary: String(item.synopsis || '').slice(0, 220),
              url: String(item.url),
              sourceName: 'MyAnimeList / Jikan',
              category: 'Entertainment',
              publishedAt: item.aired?.from || new Date().toISOString(),
              imageUrl: item.images?.jpg?.image_url || null,
            });
          }
        })
        .catch(() => {}),
    );
  }

  await Promise.all(tasks);
  articles.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return {
    articles: articles.slice(0, 18),
    ...(articles.length === 0
      ? { error: 'No external headlines available from live feeds right now.' }
      : {}),
  };
}

export function fallbackSemanticSearch(body: unknown): SemanticSearchResponse {
  const payload = (body || {}) as {
    query?: string;
    posts?: SemanticSearchPostPayload[];
    communities?: SemanticSearchCommunityPayload[];
  };
  const q = String(payload.query || '').trim();
  const qLower = q.toLowerCase();
  const qTokens = tokenize(q);
  const posts = Array.isArray(payload.posts) ? payload.posts : [];
  const communities = Array.isArray(payload.communities) ? payload.communities : [];

  const scoreText = (haystack: string): number => {
    const hLower = haystack.toLowerCase();
    let score = 0;
    if (qLower && hLower.includes(qLower)) score += 3;
    const hTokens = new Set(tokenize(haystack));
    for (const qt of qTokens) {
      if (hTokens.has(qt)) score += 1.5;
      else if (hLower.includes(qt)) score += 0.7;
    }
    return score;
  };

  const postMatches: SemanticSearchMatch[] = posts
    .map((p) => {
      const hay = `${p.title} ${p.body} ${p.flair} ${p.communityName} ${p.communityCategory} ${p.vibePromptSummary || ''}`;
      const raw = scoreText(hay);
      return {
        id: p.id,
        kind: 'post' as const,
        score: raw,
        relevancePercent: Math.min(99, Math.round(raw * 18)),
        matchedContext: p.title,
      };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  const communityMatches: SemanticSearchMatch[] = communities
    .map((c) => {
      const hay = `${c.name} ${c.slug} ${c.category} ${c.description} ${c.welcomeMessage}`;
      const raw = scoreText(hay);
      return {
        id: c.id,
        kind: 'community' as const,
        score: raw,
        relevancePercent: Math.min(99, Math.round(raw * 18)),
        matchedContext: c.name,
      };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  return {
    query: q,
    posts: postMatches,
    communities: communityMatches,
    indexStats: {
      indexedPosts: posts.length,
      indexedCommunities: communities.length,
      newlyEmbedded: posts.length + communities.length,
      cacheHits: 0,
      model: 'client-bm25-lexical',
      indexedAt: new Date().toISOString(),
    },
    generatedAt: new Date().toISOString(),
  };
}

export function fallbackSemanticIndex(body: unknown) {
  const payload = (body || {}) as { posts?: unknown[]; communities?: unknown[] };
  const pLen = Array.isArray(payload.posts) ? payload.posts.length : 0;
  const cLen = Array.isArray(payload.communities) ? payload.communities.length : 0;
  return {
    indexStats: {
      indexedPosts: pLen,
      indexedCommunities: cLen,
      newlyEmbedded: pLen + cLen,
      cacheHits: 0,
      model: 'client-bm25-lexical',
      indexedAt: new Date().toISOString(),
    },
  };
}

export function fallbackAiDraftAssist(body: unknown): AiDraftAssistResult {
  const payload = (body || {}) as { title?: string; body?: string; postType?: string };
  const title = String(payload.title || '').trim();
  const text = String(payload.body || '').trim();
  const combined = `${title} ${text}`.toLowerCase();
  const spoilerWarning = /\b(ending|finale|dies|died|killed|twist|leak|spoiler|chapter\s*\d+)\b/i.test(
    combined,
  );
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  return {
    titleSuggestions: title
      ? [
          title.length < 30 ? `${title} — Discussion & Thoughts` : title,
          `[Discussion] ${title}`,
        ]
      : ['Share a clear question or takeaway in your title'],
    suggestedFlair:
      payload.postType === 'code'
        ? 'Code Help'
        : payload.postType === 'vibe_prompt'
          ? 'Prompt Share'
          : payload.postType === 'devlog'
            ? 'Devlog'
            : spoilerWarning
              ? 'Spoiler'
              : 'Discussion',
    spoilerWarning,
    spoilerReason: spoilerWarning
      ? 'Detected plot/ending keywords; consider toggling the Spoiler tag.'
      : '',
    clarityTips: [
      wordCount < 20
        ? 'Add a few extra sentences of context or specific goals to invite deeper replies.'
        : 'Post length gives clear context for community discussion.',
      'Add a relevant flair so members browsing by topic can find your thread.',
    ],
    generatedAt: new Date().toISOString(),
  };
}

export function fallbackAiThreadDigest(body: unknown): AiThreadDigestResult {
  const payload = (body || {}) as {
    title?: string;
    body?: string;
    comments?: Array<{ authorUsername?: string; body?: string; score?: number }>;
  };
  const comments = Array.isArray(payload.comments) ? payload.comments : [];
  const topComments = [...comments]
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
    .slice(0, 4);

  const takeaways = topComments
    .map((c) => `@${c.authorUsername || 'member'}: ${String(c.body || '').slice(0, 140)}`)
    .filter(Boolean);
  const questions = comments
    .filter((c) => String(c.body || '').includes('?'))
    .slice(0, 3)
    .map((c) => String(c.body || '').slice(0, 140));

  return {
    summary: `Thread "${String(payload.title || 'Discussion')}" has ${comments.length} ${comments.length === 1 ? 'reply' : 'replies'}. ${String(payload.body || '').slice(0, 180)}`.trim(),
    keyTakeaways: takeaways.length > 0 ? takeaways : ['No replies yet — be the first to contribute.'],
    mainViewpoints: topComments.slice(0, 2).map((c) => String(c.body || '').slice(0, 120)),
    openQuestions: questions,
    analyzedComments: comments.length,
    generatedAt: new Date().toISOString(),
  };
}

export function fallbackAiCodeReview(body: unknown): AiCodeReviewResult {
  const payload = (body || {}) as { language?: string; code?: string };
  const code = String(payload.code || '');
  const lines = code.split('\n').length;
  const hasAnyType = /\bany\b/.test(code);
  const hasConsole = /console\.log/.test(code);
  const hasTryCatch = /\btry\s*\{/.test(code);

  return {
    overview: `Static quick check on ${lines} lines of ${payload.language || 'code'}.`,
    strengths: [
      lines > 0 ? `Contains ${lines} lines of structured code.` : 'Empty snippet.',
      ...(hasTryCatch ? ['Includes explicit try/catch error handling.'] : []),
    ],
    improvements: [
      ...(hasAnyType ? ['Consider replacing `any` types with stricter TypeScript interfaces.'] : []),
      ...(hasConsole ? ['Remove debug `console.log` statements before production release.'] : []),
      ...(!hasAnyType && !hasConsole
        ? ['Consider adding inline edge-case assertions or unit tests for boundary inputs.']
        : []),
    ],
    edgeCases: [
      'Verify null/undefined handling on external inputs and empty collections.',
      'Ensure async operations handle rejections cleanly.',
    ],
    generatedAt: new Date().toISOString(),
  };
}

export async function fallbackPageSpeed(body: unknown): Promise<LighthousePageSpeedResult> {
  const payload = (body || {}) as { url?: string; strategy?: string; apiKey?: string };
  const targetUrl = String(payload.url || '').trim();
  const strategy: 'mobile' | 'desktop' = payload.strategy === 'desktop' ? 'desktop' : 'mobile';
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
    throw new Error('Enter a valid http(s) URL to analyze.');
  }

  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('strategy', strategy);
  endpoint.searchParams.append('category', 'performance');
  endpoint.searchParams.append('category', 'accessibility');
  endpoint.searchParams.append('category', 'best-practices');
  endpoint.searchParams.append('category', 'seo');
  if (payload.apiKey?.trim()) {
    endpoint.searchParams.set('key', payload.apiKey.trim());
  }

  const res = await fetch(endpoint.toString());
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.lighthouseResult) {
    throw new Error(
      data?.error?.message ||
        `Google PageSpeed API returned status ${res.status}. Try supplying a PageSpeed API key or retry shortly.`,
    );
  }

  const lr = data.lighthouseResult;
  const cats = lr.categories || {};
  const audits = lr.audits || {};
  const pct = (c: any) => (typeof c?.score === 'number' ? Math.round(c.score * 100) : null);

  const vitalKeys: Array<[string, string]> = [
    ['first-contentful-paint', 'First Contentful Paint (FCP)'],
    ['largest-contentful-paint', 'Largest Contentful Paint (LCP)'],
    ['total-blocking-time', 'Total Blocking Time (TBT)'],
    ['cumulative-layout-shift', 'Cumulative Layout Shift (CLS)'],
    ['speed-index', 'Speed Index'],
  ];

  const vitals = vitalKeys
    .filter(([id]) => Boolean(audits[id]))
    .map(([id, label]) => ({
      id,
      label,
      displayValue: String(audits[id].displayValue || '—'),
      score: typeof audits[id].score === 'number' ? audits[id].score : null,
    }));

  const opportunities = Object.values(audits)
    .filter((a: any) => a?.details?.type === 'opportunity' && typeof a.score === 'number' && a.score < 0.9)
    .slice(0, 6)
    .map((a: any) => ({
      id: String(a.id),
      title: String(a.title),
      displayValue: String(a.displayValue || ''),
      score: typeof a.score === 'number' ? a.score : null,
    }));

  return {
    mode: 'pagespeed',
    finalUrl: String(lr.finalDisplayedUrl || lr.requestedUrl || targetUrl),
    strategy,
    fetchTime: String(lr.fetchTime || new Date().toISOString()),
    lighthouseVersion: String(lr.lighthouseVersion || '11'),
    scores: {
      performance: pct(cats.performance),
      accessibility: pct(cats.accessibility),
      bestPractices: pct(cats['best-practices']),
      seo: pct(cats.seo),
    },
    vitals,
    opportunities,
  };
}

export async function fallbackOsvQuery(body: unknown) {
  const payload = (body || {}) as { ecosystem?: string; packageName?: string; version?: string };
  const ecosystem = String(payload.ecosystem || 'npm').trim() || 'npm';
  const name = String(payload.packageName || '').trim();
  const version = String(payload.version || '').trim();
  if (!name) throw new Error('Package name is required.');

  const reqBody: Record<string, unknown> = { package: { name, ecosystem } };
  if (version) reqBody.version = version;

  const res = await fetch('https://api.osv.dev/v1/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || `OSV API returned status ${res.status}`);
  }
  const vulns = Array.isArray(data?.vulns) ? data.vulns : [];
  return {
    ecosystem,
    packageName: name,
    version: version || null,
    totalCount: vulns.length,
    vulnerabilities: vulns.slice(0, 20).map((v: any) => ({
      id: String(v.id || ''),
      summary: String(v.summary || v.details || 'Security advisory').slice(0, 220),
      severity: Array.isArray(v.severity) && v.severity[0]?.score ? String(v.severity[0].score) : 'Advisory',
      published: v.published ? String(v.published) : null,
      modified: v.modified ? String(v.modified) : null,
      aliases: Array.isArray(v.aliases) ? v.aliases.map(String).slice(0, 5) : [],
      referenceUrl:
        (Array.isArray(v.references) && v.references.find((r: any) => r?.url)?.url) ||
        `https://osv.dev/vulnerability/${encodeURIComponent(String(v.id || ''))}`,
    })),
  };
}

const BUILTIN_CONNECTORS: MangaWebsiteConnector[] = [
  {
    id: 'builtin_jikan_manga',
    ownerUid: null,
    name: 'MyAnimeList (Jikan API)',
    baseUrl: 'https://api.jikan.moe/v4',
    connectorType: 'jikan',
    searchPathTemplate: '/manga?q={query}',
    catalogUrl: 'https://myanimelist.net/manga.php',
    defaultMediaType: 'Manga',
    isBuiltIn: true,
    status: 'active',
    lastSyncedAt: null,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  },
  {
    id: 'builtin_anilist_manga',
    ownerUid: null,
    name: 'AniList Public Catalog',
    baseUrl: 'https://graphql.anilist.co',
    connectorType: 'anilist',
    searchPathTemplate: '',
    catalogUrl: 'https://anilist.co/search/manga',
    defaultMediaType: 'Manga',
    isBuiltIn: true,
    status: 'active',
    lastSyncedAt: null,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  },
];

export function fallbackConnectorsList(): { connectors: MangaWebsiteConnector[] } {
  return { connectors: BUILTIN_CONNECTORS };
}

export async function fallbackConnectorBrowse(
  connectorId: string,
  body: unknown,
): Promise<{
  connector: MangaWebsiteConnector;
  fetchedUrl: string;
  items: ConnectorTitleItem[];
}> {
  const payload = (body || {}) as { query?: string };
  const q = String(payload.query || '').trim() || 'Solo Leveling';
  const connector =
    BUILTIN_CONNECTORS.find((c) => c.id === connectorId) || BUILTIN_CONNECTORS[0];

  if (connectorId.includes('anilist')) {
    const queryStr = `
      query ($search: String) {
        Page(page: 1, perPage: 12) {
          media(search: $search, type: MANGA, sort: POPULARITY_DESC) {
            id
            title { romaji english }
            coverImage { large }
            siteUrl
            chapters
            description(asHtml: false)
          }
        }
      }
    `;
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: queryStr, variables: { search: q } }),
    });
    const json = await res.json().catch(() => null);
    const list = Array.isArray(json?.data?.Page?.media) ? json.data.Page.media : [];
    const items: ConnectorTitleItem[] = list.map((m: any) => ({
      title: String(m.title?.english || m.title?.romaji || 'Untitled'),
      url: String(m.siteUrl || ''),
      coverUrl: String(m.coverImage?.large || ''),
      mediaType: 'Manga',
      latestChapter: m.chapters ? `Ch. ${m.chapters}` : 'Ongoing',
      latestChapterNumber: typeof m.chapters === 'number' ? m.chapters : null,
      description: String(m.description || '').replace(/<[^>]+>/g, '').slice(0, 220),
      connectorId: connector.id,
      connectorName: connector.name,
    }));
    return { connector, fetchedUrl: 'https://anilist.co/search/manga', items };
  }

  const jikanUrl = `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(q)}&limit=12`;
  const res = await fetch(jikanUrl);
  const json = await res.json().catch(() => null);
  const rows = Array.isArray(json?.data) ? json.data : [];
  const items: ConnectorTitleItem[] = rows.map((m: any) => ({
    title: String(m.title || 'Untitled'),
    url: String(m.url || ''),
    coverUrl: String(m.images?.jpg?.image_url || ''),
    mediaType: String(m.type || 'Manga'),
    latestChapter: m.chapters ? `Ch. ${m.chapters}` : 'Ongoing',
    latestChapterNumber: typeof m.chapters === 'number' ? m.chapters : null,
    description: String(m.synopsis || '').slice(0, 220),
    connectorId: connector.id,
    connectorName: connector.name,
  }));
  return { connector, fetchedUrl: jikanUrl, items };
}

export async function fallbackConnectorSeries(
  _connectorId: string,
  body: unknown,
): Promise<{ detail: ConnectorSeriesDetail }> {
  const url = String((body as any)?.url || '').trim();
  const malMatch = url.match(/myanimelist\.net\/manga\/(\d+)/i);
  if (malMatch) {
    const res = await fetch(`https://api.jikan.moe/v4/manga/${malMatch[1]}/full`);
    const json = await res.json().catch(() => null);
    const m = json?.data;
    if (m) {
      const chCount = typeof m.chapters === 'number' && m.chapters > 0 ? Math.min(m.chapters, 30) : 0;
      return {
        detail: {
          title: String(m.title || 'Series'),
          url,
          coverUrl: String(m.images?.jpg?.large_image_url || m.images?.jpg?.image_url || ''),
          synopsis: String(m.synopsis || ''),
          mediaType: String(m.type || 'Manga'),
          status: String(m.status || 'Unknown'),
          genres: Array.isArray(m.genres) ? m.genres.map((g: any) => String(g.name)) : [],
          chapters: Array.from({ length: chCount }, (_, i) => ({
            label: `Chapter ${chCount - i}`,
            chapterNumber: chCount - i,
            url,
          })),
        },
      };
    }
  }
  const anilistMatch = url.match(/anilist\.co\/manga\/(\d+)/i);
  if (anilistMatch) {
    const q = `query ($id: Int) { Media(id: $id, type: MANGA) { title { romaji english } coverImage { large } description(asHtml: false) status genres chapters } }`;
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: q, variables: { id: Number(anilistMatch[1]) } }),
    });
    const json = await res.json().catch(() => null);
    const m = json?.data?.Media;
    if (m) {
      const chCount = typeof m.chapters === 'number' && m.chapters > 0 ? Math.min(m.chapters, 30) : 0;
      return {
        detail: {
          title: String(m.title?.english || m.title?.romaji || 'Series'),
          url,
          coverUrl: String(m.coverImage?.large || ''),
          synopsis: String(m.description || '').replace(/<[^>]+>/g, ''),
          mediaType: 'Manga',
          status: String(m.status || 'Unknown'),
          genres: Array.isArray(m.genres) ? m.genres.map(String) : [],
          chapters: Array.from({ length: chCount }, (_, i) => ({
            label: `Chapter ${chCount - i}`,
            chapterNumber: chCount - i,
            url,
          })),
        },
      };
    }
  }
  return {
    detail: {
      title: 'External Series',
      url,
      coverUrl: '',
      synopsis: 'Open the source URL directly to view full chapter listings.',
      mediaType: 'Manga',
      status: 'External',
      genres: [],
      chapters: [],
    },
  };
}
