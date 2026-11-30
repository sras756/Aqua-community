import { Router } from 'express';
import { isSafeHttpUrl } from '../../src/shared/validators.ts';
import type { NewspaperArticle } from '../../src/shared/types.ts';

const router = Router();

const ALLOWED_CATEGORIES = ['all', 'technology', 'entertainment', 'gaming', 'world'] as const;
type NewspaperCategory = (typeof ALLOWED_CATEGORIES)[number];

const CATEGORY_QUERIES: Record<NewspaperCategory, { query: string; label: string }> = {
  all: {
    query: '(software engineering OR artificial intelligence OR anime OR indie games OR developer tools)',
    label: 'Top Dispatches',
  },
  technology: {
    query: '(software engineering OR open source OR web development OR artificial intelligence coding)',
    label: 'Technology',
  },
  entertainment: {
    query: '(anime OR manga OR korean drama OR cinema film industry)',
    label: 'Entertainment',
  },
  gaming: {
    query: '(indie game development OR godot OR unreal engine OR video games)',
    label: 'Game Dev & Gaming',
  },
  world: {
    query: '(global technology OR digital culture OR science innovation)',
    label: 'World & Culture',
  },
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const feedCache = new Map<
  string,
  {
    expiresAt: number;
    fetchedAt: string;
    provider: string;
    articles: NewspaperArticle[];
  }
>();

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(re);
  return match ? match[1].trim() : '';
}

function extractImageUrl(rawItem: string, rawDesc: string): string | null {
  const mediaMatch = rawItem.match(/<media:content[^>]+url=["']([^"']+)["']/i)
    || rawItem.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
  if (mediaMatch && isSafeHttpUrl(mediaMatch[1])) {
    return mediaMatch[1];
  }
  const decodedDesc = decodeHtmlEntities(rawDesc);
  const imgMatch = decodedDesc.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch && isSafeHttpUrl(imgMatch[1])) {
    return imgMatch[1];
  }
  return null;
}

function parseGoogleNewsRss(
  xml: string,
  category: NewspaperCategory,
  labelOverride?: string,
): NewspaperArticle[] {
  const items: NewspaperArticle[] = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  for (let i = 0; i < itemMatches.length && items.length < 18; i += 1) {
    const rawItem = itemMatches[i];
    const rawTitle = stripHtmlTags(extractTag(rawItem, 'title'));
    const rawLink = decodeHtmlEntities(extractTag(rawItem, 'link')).trim();
    const rawPubDate = stripHtmlTags(extractTag(rawItem, 'pubDate'));
    const rawSource = stripHtmlTags(extractTag(rawItem, 'source'));
    const rawDescTag = extractTag(rawItem, 'description');
    const rawDesc = stripHtmlTags(rawDescTag);

    if (!rawTitle || !rawLink || !isSafeHttpUrl(rawLink)) {
      continue;
    }

    // Google News RSS titles typically end with " - Source Name"
    let cleanTitle = rawTitle;
    let sourceName = rawSource || 'Google News';
    const dashIndex = rawTitle.lastIndexOf(' - ');
    if (dashIndex > 20 && (!rawSource || rawTitle.slice(dashIndex + 3).length <= 45)) {
      cleanTitle = rawTitle.slice(0, dashIndex).trim();
      if (!rawSource) {
        sourceName = rawTitle.slice(dashIndex + 3).trim() || 'Google News';
      }
    }

    let summary = rawDesc;
    if (summary === rawTitle || summary.startsWith(cleanTitle)) {
      summary = '';
    }

    const parsedDate = rawPubDate ? new Date(rawPubDate) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    items.push({
      id: `gn_${category}_${i}_${Buffer.from(rawLink).toString('base64url').slice(0, 12)}`,
      title: cleanTitle,
      summary: summary.slice(0, 280),
      url: rawLink,
      sourceName,
      category: labelOverride || CATEGORY_QUERIES[category].label,
      publishedAt,
      imageUrl: extractImageUrl(rawItem, rawDescTag),
    });
  }

  return items;
}

async function fetchFromGNewsApi(
  category: NewspaperCategory,
  apiKey: string,
  customQuery: string,
): Promise<NewspaperArticle[]> {
  let endpoint: string;
  if (customQuery) {
    endpoint = `https://gnews.io/api/v4/search?lang=en&max=15&q=${encodeURIComponent(customQuery)}&apikey=${encodeURIComponent(apiKey)}`;
  } else {
    const gnewsTopic =
      category === 'technology'
        ? 'technology'
        : category === 'entertainment'
        ? 'entertainment'
        : category === 'world'
        ? 'world'
        : 'general';
    const queryParam =
      category === 'gaming' ? '&q=' + encodeURIComponent('indie game OR game engine') : '';
    endpoint = `https://gnews.io/api/v4/top-headlines?lang=en&max=15&topic=${gnewsTopic}${queryParam}&apikey=${encodeURIComponent(apiKey)}`;
  }

  const res = await fetch(endpoint, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error(`News API responded with ${res.status}`);
  }
  const data = (await res.json()) as {
    articles?: Array<{
      title?: string;
      description?: string;
      url?: string;
      image?: string;
      publishedAt?: string;
      source?: { name?: string };
    }>;
  };

  return (data.articles || [])
    .filter((a) => a.title && a.url && isSafeHttpUrl(a.url))
    .slice(0, 18)
    .map((a, idx) => ({
      id: `gnews_${category}_${idx}`,
      title: String(a.title).trim(),
      summary: String(a.description || '').trim().slice(0, 280),
      url: String(a.url),
      sourceName: String(a.source?.name || 'Google News API'),
      category: customQuery ? `Search: ${customQuery}` : CATEGORY_QUERIES[category].label,
      publishedAt: a.publishedAt || new Date().toISOString(),
      imageUrl: a.image && isSafeHttpUrl(a.image) ? a.image : null,
    }));
}

async function fetchFromGoogleNewsRss(
  category: NewspaperCategory,
  customQuery: string,
): Promise<NewspaperArticle[]> {
  const searchQuery = customQuery || CATEGORY_QUERIES[category].query;
  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(searchQuery)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetch(rssUrl, {
    headers: {
      'User-Agent': 'AquaCommunityNewspaper/1.0 (+https://aqua.community)',
      Accept: 'application/rss+xml, application/xml, text/xml',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Google News feed responded with ${res.status}`);
  }
  const xml = await res.text();
  return parseGoogleNewsRss(
    xml,
    category,
    customQuery ? `Search: ${customQuery}` : undefined,
  );
}

router.get('/newspaper', async (req, res) => {
  const rawCat = String(req.query.category || 'all').toLowerCase();
  const category: NewspaperCategory = (ALLOWED_CATEGORIES as readonly string[]).includes(rawCat)
    ? (rawCat as NewspaperCategory)
    : 'all';
  const customQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const cacheKey = `${category}::${customQuery.toLowerCase()}`;

  const cached = feedCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({
      category,
      query: customQuery,
      fetchedAt: cached.fetchedAt,
      provider: cached.provider,
      articles: cached.articles,
    });
  }

  const newsApiKey = process.env.GNEWS_API_KEY || process.env.GOOGLE_NEWS_API_KEY || '';
  try {
    let articles: NewspaperArticle[] = [];
    let provider = 'Google News RSS';

    if (newsApiKey) {
      try {
        articles = await fetchFromGNewsApi(category, newsApiKey, customQuery);
        provider = 'Google News API';
      } catch {
        articles = await fetchFromGoogleNewsRss(category, customQuery);
      }
    } else {
      articles = await fetchFromGoogleNewsRss(category, customQuery);
    }

    const fetchedAt = new Date().toISOString();
    feedCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      fetchedAt,
      provider,
      articles,
    });

    return res.json({
      category,
      query: customQuery,
      fetchedAt,
      provider,
      articles,
    });
  } catch (err: any) {
    return res.status(200).json({
      category,
      query: customQuery,
      fetchedAt: new Date().toISOString(),
      provider: 'unavailable',
      articles: [],
      error: err?.message || 'Live Google News feed is currently unreachable.',
    });
  }
});

export default router;
