import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Router } from 'express';
import { z } from 'zod';
import type { TrendingTopicItem } from '../../src/shared/types.ts';

export const aiRoutes = Router();

const trendingInputSchema = z.object({
  forceRefresh: z.boolean().optional().default(false),
  posts: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        title: z.string().min(1).max(250),
        body: z.string().max(1000).optional().default(''),
        category: z.string().max(80).optional().default(''),
        flair: z.string().max(60).optional().default(''),
        division: z.enum(['entertainment', 'technology', 'general']).optional().default('general'),
        score: z.number().optional().default(0),
        commentCount: z.number().optional().default(0),
      }),
    )
    .max(40),
});

interface CachedTopicsEntry {
  topics: TrendingTopicItem[];
  analyzedCount: number;
  generatedAt: string;
  expiresAt: number;
}

const CACHE_TTL_MS = 3 * 60 * 1000;
const topicsCache = new Map<string, CachedTopicsEntry>();

function pruneCache() {
  const now = Date.now();
  for (const [key, entry] of topicsCache.entries()) {
    if (entry.expiresAt <= now) {
      topicsCache.delete(key);
    }
  }
  if (topicsCache.size > 32) {
    const oldestKey = topicsCache.keys().next().value;
    if (oldestKey) topicsCache.delete(oldestKey);
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

aiRoutes.post('/ai/trending-topics', async (req, res) => {
  const parsed = trendingInputSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid posts payload for topic analysis.' });
  }

  const { posts, forceRefresh } = parsed.data;
  if (posts.length === 0) {
    return res.json({
      topics: [],
      analyzedCount: 0,
      emptyReason: 'no_posts',
      generatedAt: new Date().toISOString(),
    });
  }

  const normalizedPosts = posts.slice(0, 35).map((p) => ({
    id: p.id,
    title: p.title.trim(),
    body: p.body.trim().slice(0, 280),
    category: p.category.trim(),
    flair: p.flair.trim(),
    division: p.division,
    score: Math.round(p.score),
    comments: Math.round(p.commentCount),
  }));

  const fingerprint = crypto
    .createHash('sha256')
    .update(JSON.stringify(normalizedPosts.map((p) => [p.id, p.title, p.flair, p.score, p.comments])))
    .digest('hex');

  if (!forceRefresh) {
    const cached = topicsCache.get(fingerprint);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({
        topics: cached.topics,
        analyzedCount: cached.analyzedCount,
        generatedAt: cached.generatedAt,
        cached: true,
      });
    }
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
  }

  try {
    const targetCount = normalizedPosts.length < 3 ? '2 to 4' : '5 to 8';
    const prompt = [
      'Analyze these recent public community posts from Aqua Community (which covers Anime/Manga/Dramas and Technology/Vibe Coding/Indie Game Dev).',
      `Extract ${targetCount} trending keywords or hashtags that accurately reflect what users are actually discussing in these posts.`,
      'Rules:',
      '- Every topic must be directly grounded in the provided posts (never invent topics not present in the posts).',
      '- Use concise 1-3 word keywords (and a clean alphanumeric #Hashtag with no spaces or punctuation).',
      '- Count accurately how many posts in the list relate to each topic for "mentions" (integer >= 1).',
      '- Provide a short 1-sentence summary of the conversation around that topic.',
      '',
      'Posts JSON:',
      JSON.stringify(normalizedPosts),
    ].join('\n');

    const schemaConfig = {
      systemInstruction:
        'You are a precise community topic analyst. Return strictly valid JSON matching the schema, grounded solely in the supplied posts.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          topics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                tag: {
                  type: Type.STRING,
                  description: 'Concise alphanumeric hashtag starting with #, e.g. #VibeCoding or #Godot4',
                },
                keyword: {
                  type: Type.STRING,
                  description: 'Clean searchable keyword phrase without #',
                },
                summary: {
                  type: Type.STRING,
                  description: 'Short one-sentence description of what posts are discussing',
                },
                division: {
                  type: Type.STRING,
                  description: 'One of: entertainment, technology, general',
                },
                mentions: {
                  type: Type.INTEGER,
                  description: 'Number of provided posts matching this topic',
                },
              },
              required: ['tag', 'keyword', 'summary', 'division', 'mentions'],
            },
          },
        },
        required: ['topics'],
      },
    };

    const attempts: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    ];

    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastError: any = null;

    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      try {
        response = await ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: {
            ...schemaConfig,
            thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
          },
        });
        break;
      } catch (err: any) {
        lastError = err;
        const status = typeof err?.status === 'number' ? err.status : 0;
        const msg = String(err?.message || '');
        const isTransient = status === 503 || status === 429 || msg.includes('503') || msg.includes('UNAVAILABLE');
        if (!isTransient || i === attempts.length - 1) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 400 * (i + 1)));
      }
    }

    if (!response) {
      throw lastError ?? new Error('Gemini topic analysis failed');
    }

    const rawText = (response.text ?? '{"topics":[]}').trim();
    const json = JSON.parse(rawText) as { topics?: any[] };
    const items = Array.isArray(json.topics) ? json.topics : [];

    const topics: TrendingTopicItem[] = items
      .slice(0, 8)
      .map((item) => {
        const rawKeyword = String(item?.keyword || item?.tag || '')
          .replace(/^#+/, '')
          .replace(/[^a-zA-Z0-9\s._-]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 40);
        const cleanTagBody = String(item?.tag || rawKeyword)
          .replace(/^#+/, '')
          .replace(/[^a-zA-Z0-9_]/g, '')
          .slice(0, 32);
        const rawTag = cleanTagBody ? `#${cleanTagBody}` : rawKeyword ? `#${rawKeyword.replace(/[^a-zA-Z0-9_]/g, '')}` : '';
        const rawDiv = String(item?.division || 'general').toLowerCase();
        const division: TrendingTopicItem['division'] =
          rawDiv === 'entertainment' || rawDiv === 'technology' ? rawDiv : 'general';
        return {
          tag: rawTag || '#Trending',
          keyword: rawKeyword || cleanTagBody || 'Trending',
          summary: String(item?.summary || '').trim().slice(0, 140),
          division,
          mentions: Math.max(1, Math.min(normalizedPosts.length, Number(item?.mentions) || 1)),
        };
      })
      .filter((t) => Boolean(t.keyword) && t.tag.length > 1);

    const generatedAt = new Date().toISOString();
    pruneCache();
    topicsCache.set(fingerprint, {
      topics,
      analyzedCount: normalizedPosts.length,
      generatedAt,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });

    return res.json({
      topics,
      analyzedCount: normalizedPosts.length,
      generatedAt,
    });
  } catch (err: any) {
    const message = err?.message || 'Gemini topic analysis failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});
