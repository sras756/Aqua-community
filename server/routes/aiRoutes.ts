import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from '../auth.ts';
import type { TrendingTopicItem } from '../../src/shared/types.ts';
import {
  getSemanticIndexStatus,
  indexSemanticDocuments,
  searchSemanticIndex,
} from '../services/semanticSearchService.ts';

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

    const json = await generateStructuredJson<{ topics?: any[] }>(ai, prompt, schemaConfig);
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

async function generateStructuredJson<T>(
  ai: GoogleGenAI,
  prompt: string,
  schemaConfig: Record<string, any>,
): Promise<T> {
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
    throw lastError ?? new Error('Gemini request failed');
  }

  const rawText = (response.text ?? '{}').trim();
  return JSON.parse(rawText) as T;
}

const draftAssistSchema = z.object({
  title: z.string().max(250).optional().default(''),
  body: z.string().max(8000).optional().default(''),
  postType: z.string().max(40).optional().default('text'),
  communityName: z.string().max(80).optional().default(''),
  availableFlairs: z.array(z.string().max(40)).max(20).optional().default([]),
  extraContext: z.string().max(3000).optional().default(''),
});

aiRoutes.post('/ai/draft-assist', requireAuth, async (req: AuthRequest, res) => {
  const parsed = draftAssistSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid draft payload' });
  }

  const { title, body, postType, communityName, availableFlairs, extraContext } = parsed.data;
  if (!title.trim() && !body.trim() && !extraContext.trim()) {
    return res.status(400).json({ error: 'Write a title or draft content first before requesting AI feedback.' });
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  try {
    const prompt = [
      'You are a concise writing & posting assistant for Aqua Community (a forum for Anime/Manga/Drama fans and Software/AI/Game creators).',
      'Analyze the user\'s real draft below and return constructive, grounded suggestions:',
      `- Post type: ${postType}`,
      communityName ? `- Target community: ${communityName}` : '- Target: Personal profile feed',
      availableFlairs.length > 0
        ? `- Existing community flairs (prefer picking one of these verbatim if relevant): ${JSON.stringify(availableFlairs)}`
        : '- No preset community flairs; suggest a concise 1-2 word flair/tag if helpful.',
      '',
      `Draft Title: ${title.trim() || '(none yet)'}`,
      `Draft Body: ${body.trim().slice(0, 4000) || '(none yet)'}`,
      extraContext.trim() ? `Structured Fields:\n${extraContext.trim().slice(0, 2000)}` : '',
      '',
      'Rules:',
      '- Provide 1-3 sharper alternative titles in titleSuggestions.',
      '- Set spoilerWarning=true ONLY if the draft mentions plot twists, character deaths, or ending details of anime/manga/dramas/games.',
      '- Provide 1-3 specific, concise clarityTips to improve readability or structure.',
    ].join('\n');

    const schemaConfig = {
      systemInstruction:
        'You are a helpful editorial assistant. Output strictly valid JSON matching the schema without inventing facts.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          titleSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedFlair: { type: Type.STRING },
          spoilerWarning: { type: Type.BOOLEAN },
          spoilerReason: { type: Type.STRING },
          clarityTips: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['titleSuggestions', 'suggestedFlair', 'spoilerWarning', 'spoilerReason', 'clarityTips'],
      },
    };

    const raw = await generateStructuredJson<{
      titleSuggestions?: string[];
      suggestedFlair?: string;
      spoilerWarning?: boolean;
      spoilerReason?: string;
      clarityTips?: string[];
    }>(ai, prompt, schemaConfig);

    return res.json({
      titleSuggestions: (Array.isArray(raw.titleSuggestions) ? raw.titleSuggestions : [])
        .map((t) => String(t).trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 3),
      suggestedFlair: String(raw.suggestedFlair || '').trim().slice(0, 40),
      spoilerWarning: Boolean(raw.spoilerWarning),
      spoilerReason: String(raw.spoilerReason || '').trim().slice(0, 240),
      clarityTips: (Array.isArray(raw.clarityTips) ? raw.clarityTips : [])
        .map((t) => String(t).trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4),
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    const message = err?.message || 'AI draft analysis failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});

const threadDigestSchema = z.object({
  title: z.string().trim().min(1).max(250),
  body: z.string().max(6000).optional().default(''),
  authorUsername: z.string().max(60).optional().default('member'),
  comments: z
    .array(
      z.object({
        authorUsername: z.string().max(60),
        body: z.string().max(1500),
        score: z.number().optional().default(0),
      }),
    )
    .max(50)
    .default([]),
});

aiRoutes.post('/ai/thread-digest', async (req, res) => {
  const parsed = threadDigestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid thread payload' });
  }

  const { title, body, authorUsername, comments } = parsed.data;
  if (!body.trim() && comments.length === 0) {
    return res.status(400).json({ error: 'Not enough discussion content to summarize yet.' });
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  try {
    const cleanComments = comments.slice(0, 40).map((c) => ({
      author: `@${c.authorUsername}`,
      score: Math.round(c.score),
      body: c.body.trim().slice(0, 450),
    }));

    const prompt = [
      'Summarize ONLY the provided community post and real comments from Aqua Community.',
      'Rules:',
      '- Stay 100% grounded in the provided text; never invent comments, users, or claims.',
      '- If there are few comments, keep mainViewpoints and openQuestions brief or empty rather than padding.',
      '- Write clear, objective bullet items (max 4 per list).',
      '',
      `Post Title: ${title}`,
      `OP: @${authorUsername}`,
      `Post Body: ${body.trim().slice(0, 2500) || '(No body text)'}`,
      '',
      `Comments JSON (${cleanComments.length}):`,
      JSON.stringify(cleanComments),
    ].join('\n');

    const schemaConfig = {
      systemInstruction:
        'You are an accurate thread summarizer. Output strictly valid JSON matching the schema, grounded only in supplied text.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          keyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
          mainViewpoints: { type: Type.ARRAY, items: { type: Type.STRING } },
          openQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['summary', 'keyTakeaways', 'mainViewpoints', 'openQuestions'],
      },
    };

    const raw = await generateStructuredJson<{
      summary?: string;
      keyTakeaways?: string[];
      mainViewpoints?: string[];
      openQuestions?: string[];
    }>(ai, prompt, schemaConfig);

    return res.json({
      summary: String(raw.summary || '').trim().slice(0, 600),
      keyTakeaways: (Array.isArray(raw.keyTakeaways) ? raw.keyTakeaways : [])
        .map((s) => String(s).trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4),
      mainViewpoints: (Array.isArray(raw.mainViewpoints) ? raw.mainViewpoints : [])
        .map((s) => String(s).trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4),
      openQuestions: (Array.isArray(raw.openQuestions) ? raw.openQuestions : [])
        .map((s) => String(s).trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 3),
      analyzedComments: cleanComments.length,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    const message = err?.message || 'AI thread digest failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});

const codeReviewSchema = z.object({
  mode: z.enum(['code', 'vibe_prompt']),
  title: z.string().max(250).optional().default(''),
  languageOrTool: z.string().max(80).optional().default(''),
  goal: z.string().max(400).optional().default(''),
  content: z.string().trim().min(2).max(15000),
});

aiRoutes.post('/ai/code-review', async (req, res) => {
  const parsed = codeReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid code/prompt payload' });
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  const { mode, title, languageOrTool, goal, content } = parsed.data;
  try {
    const prompt =
      mode === 'code'
        ? [
            'Analyze this code snippet shared on Aqua Community.',
            title ? `Post title: ${title}` : '',
            languageOrTool ? `Language: ${languageOrTool}` : '',
            'Provide a concise overview of what the code does, its strengths, practical improvements, and edge cases to watch out for.',
            '',
            'Code:',
            content.slice(0, 10000),
          ].join('\n')
        : [
            'Analyze this Vibe Coding / AI prompt workflow shared on Aqua Community.',
            title ? `Post title: ${title}` : '',
            languageOrTool ? `Tool/Model: ${languageOrTool}` : '',
            goal ? `Stated goal: ${goal}` : '',
            'Provide a concise overview of how the prompt works, its strengths, how to make it more reliable, and edge cases/ambiguities.',
            '',
            'Prompt:',
            content.slice(0, 8000),
          ].join('\n');

    const schemaConfig = {
      systemInstruction:
        'You are a senior software engineer and prompt architect. Output strictly valid JSON matching the schema, grounded in the provided snippet.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overview: { type: Type.STRING },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
          edgeCases: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['overview', 'strengths', 'improvements', 'edgeCases'],
      },
    };

    const raw = await generateStructuredJson<{
      overview?: string;
      strengths?: string[];
      improvements?: string[];
      edgeCases?: string[];
    }>(ai, prompt, schemaConfig);

    return res.json({
      overview: String(raw.overview || '').trim().slice(0, 500),
      strengths: (Array.isArray(raw.strengths) ? raw.strengths : [])
        .map((s) => String(s).trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4),
      improvements: (Array.isArray(raw.improvements) ? raw.improvements : [])
        .map((s) => String(s).trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4),
      edgeCases: (Array.isArray(raw.edgeCases) ? raw.edgeCases : [])
        .map((s) => String(s).trim().slice(0, 220))
        .filter(Boolean)
        .slice(0, 4),
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    const message = err?.message || 'AI code/prompt analysis failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});

const semanticPostSchema = z.object({
  id: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(250),
  body: z.string().max(4000).optional().default(''),
  flair: z.string().max(60).optional().default(''),
  postType: z.string().max(40).optional().default('text'),
  communitySlug: z.string().max(64).optional().default(''),
  communityName: z.string().max(80).optional().default(''),
  communityCategory: z.string().max(80).optional().default(''),
  division: z.enum(['entertainment', 'technology', 'general']).optional().default('general'),
  authorUsername: z.string().max(40).optional().default('member'),
  vibePromptSummary: z.string().max(600).optional(),
  codeLanguage: z.string().max(60).optional(),
  devlogSummary: z.string().max(600).optional(),
  updatedAt: z.string().max(60).optional().default(''),
});

const semanticCommunitySchema = z.object({
  id: z.string().trim().min(1).max(64),
  slug: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(100),
  division: z.enum(['entertainment', 'technology', 'general']).optional().default('general'),
  category: z.string().max(80).optional().default('General'),
  description: z.string().max(2000).optional().default(''),
  welcomeMessage: z.string().max(800).optional().default(''),
  memberCount: z.number().optional().default(0),
  postCount: z.number().optional().default(0),
  updatedAt: z.string().max(60).optional().default(''),
});

const semanticIndexSchema = z.object({
  posts: z.array(semanticPostSchema).max(150).optional().default([]),
  communities: z.array(semanticCommunitySchema).max(80).optional().default([]),
  forceReindex: z.boolean().optional().default(false),
});

const semanticSearchSchema = z.object({
  query: z.string().trim().min(2, 'Enter at least 2 characters for semantic search.').max(300),
  posts: z.array(semanticPostSchema).max(150).optional(),
  communities: z.array(semanticCommunitySchema).max(80).optional(),
  allowedPostIds: z.array(z.string().min(1).max(128)).max(300).optional(),
  allowedCommunityIds: z.array(z.string().min(1).max(64)).max(150).optional(),
  division: z.enum(['all', 'entertainment', 'technology', 'general']).optional().default('all'),
  limit: z.number().int().min(1).max(30).optional().default(20),
});

aiRoutes.get('/ai/semantic-search/status', (_req, res) => {
  return res.json(getSemanticIndexStatus());
});

aiRoutes.post('/ai/semantic-search/index', async (req, res) => {
  const parsed = semanticIndexSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid semantic index payload' });
  }

  try {
    const indexStats = await indexSemanticDocuments(
      parsed.data.posts,
      parsed.data.communities,
      parsed.data.forceReindex,
    );
    return res.json({ indexStats });
  } catch (err: any) {
    if (err?.message === 'GEMINI_API_KEY_MISSING') {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
    }
    const message = err?.message || 'Semantic indexing failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});

aiRoutes.post('/ai/semantic-search', async (req, res) => {
  const parsed = semanticSearchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid semantic search query' });
  }

  try {
    const result = await searchSemanticIndex(parsed.data);
    return res.json(result);
  } catch (err: any) {
    if (err?.message === 'GEMINI_API_KEY_MISSING') {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
    }
    const message = err?.message || 'Semantic search request failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});

