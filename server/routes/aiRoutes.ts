import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from '../auth.ts';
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

const adminAuditSchema = z.object({
  scopeName: z.string().min(1).max(120),
  posts: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        title: z.string().min(1).max(250),
        body: z.string().max(1200).optional().default(''),
        authorUsername: z.string().max(60).optional().default('member'),
        approvalStatus: z.string().max(40).optional().default('approved'),
        isSpoiler: z.boolean().optional().default(false),
        isLocked: z.boolean().optional().default(false),
        score: z.number().optional().default(0),
        commentCount: z.number().optional().default(0),
      }),
    )
    .max(40),
  reports: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        targetType: z.string().max(40),
        targetId: z.string().max(120),
        reason: z.string().max(240),
        details: z.string().max(500).optional().default(''),
        status: z.string().max(40).optional().default('open'),
      }),
    )
    .max(30)
    .optional()
    .default([]),
});

aiRoutes.post('/ai/admin-audit', requireAuth, async (req: AuthRequest, res) => {
  const parsed = adminAuditSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid audit payload' });
  }

  const { scopeName, posts, reports } = parsed.data;
  if (posts.length === 0 && reports.length === 0) {
    return res.json({
      healthStatus: 'healthy',
      executiveSummary: `No posts or open reports were found in ${scopeName} to audit yet.`,
      flaggedItems: [],
      policySuggestions: [],
      analyzedPosts: 0,
      analyzedReports: 0,
      generatedAt: new Date().toISOString(),
    });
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
    const cleanPosts = posts.slice(0, 35).map((p) => ({
      id: p.id,
      title: p.title.trim(),
      body: p.body.trim().slice(0, 350),
      author: p.authorUsername,
      approvalStatus: p.approvalStatus,
      isSpoiler: p.isSpoiler,
      isLocked: p.isLocked,
      score: Math.round(p.score),
      comments: Math.round(p.commentCount),
    }));
    const cleanReports = reports.slice(0, 25).map((r) => ({
      id: r.id,
      targetType: r.targetType,
      targetId: r.targetId,
      reason: r.reason.trim(),
      details: r.details.trim().slice(0, 250),
      status: r.status,
    }));

    const prompt = [
      `You are the AI Community Admin for "${scopeName}" on Aqua Community.`,
      'Audit ONLY the real posts and reports provided below for safety, spam, unmarked spoilers, harassment, pending approvals, or rule issues.',
      'Rules:',
      '- Never invent fake posts, fake usernames, or fake IDs. Every flagged item MUST reference an exact id from the supplied posts or reports.',
      '- If everything looks healthy and safe, return an empty flaggedItems array and healthStatus "healthy".',
      '- For pending posts that look constructive and safe, you may include them with riskLevel "low" and recommendedAction "approve".',
      '- For open reports, recommend "resolve" or "dismiss" based on evidence.',
      '- Keep executiveSummary concise (1-3 sentences) and policySuggestions strictly practical (max 3 items).',
      '',
      'Posts JSON:',
      JSON.stringify(cleanPosts),
      '',
      'Reports JSON:',
      JSON.stringify(cleanReports),
    ].join('\n');

    const schemaConfig = {
      systemInstruction:
        'You are an objective, accurate AI community moderator and administrator. Output strictly valid JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          healthStatus: { type: Type.STRING, description: 'healthy, attention, or critical' },
          executiveSummary: { type: Type.STRING },
          flaggedItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                targetType: { type: Type.STRING, description: 'post or report' },
                targetId: { type: Type.STRING },
                title: { type: Type.STRING },
                riskLevel: { type: Type.STRING, description: 'low, medium, or high' },
                reason: { type: Type.STRING },
                recommendedAction: {
                  type: Type.STRING,
                  description: 'approve, remove, lock, resolve, dismiss, or keep',
                },
              },
              required: ['targetType', 'targetId', 'title', 'riskLevel', 'reason', 'recommendedAction'],
            },
          },
          policySuggestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['healthStatus', 'executiveSummary', 'flaggedItems', 'policySuggestions'],
      },
    };

    const raw = await generateStructuredJson<{
      healthStatus?: string;
      executiveSummary?: string;
      flaggedItems?: any[];
      policySuggestions?: string[];
    }>(ai, prompt, schemaConfig);

    const validPostIds = new Set(cleanPosts.map((p) => p.id));
    const validReportIds = new Set(cleanReports.map((r) => r.id));

    const flaggedItems = (Array.isArray(raw.flaggedItems) ? raw.flaggedItems : [])
      .map((item) => {
        const targetType: 'post' | 'report' = item?.targetType === 'report' ? 'report' : 'post';
        const targetId = String(item?.targetId || '').trim();
        const exists = targetType === 'post' ? validPostIds.has(targetId) : validReportIds.has(targetId);
        if (!exists) return null;

        const riskLevel =
          item?.riskLevel === 'high' || item?.riskLevel === 'medium' ? item.riskLevel : 'low';
        const allowedActions = ['approve', 'remove', 'lock', 'resolve', 'dismiss', 'keep'] as const;
        const recommendedAction = allowedActions.includes(item?.recommendedAction)
          ? (item.recommendedAction as (typeof allowedActions)[number])
          : 'keep';

        return {
          targetType,
          targetId,
          title: String(item?.title || targetId).trim().slice(0, 140),
          riskLevel,
          reason: String(item?.reason || '').trim().slice(0, 260),
          recommendedAction,
        };
      })
      .filter((v): v is NonNullable<typeof v> => Boolean(v))
      .slice(0, 12);

    const healthStatus =
      raw.healthStatus === 'critical' || raw.healthStatus === 'attention'
        ? raw.healthStatus
        : 'healthy';

    return res.json({
      healthStatus,
      executiveSummary: String(raw.executiveSummary || 'Audit complete.').trim().slice(0, 500),
      flaggedItems,
      policySuggestions: (Array.isArray(raw.policySuggestions) ? raw.policySuggestions : [])
        .map((s) => String(s).trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 4),
      analyzedPosts: cleanPosts.length,
      analyzedReports: cleanReports.length,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    const message = err?.message || 'AI Admin audit failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});

const adminAssistSchema = z.object({
  instruction: z.string().trim().min(3).max(800),
  community: z
    .object({
      name: z.string().max(80),
      division: z.string().max(40),
      category: z.string().max(80),
      description: z.string().max(500).optional().default(''),
      welcomeMessage: z.string().max(500).optional().default(''),
      flairs: z.array(z.string().max(40)).max(20).optional().default([]),
      rules: z
        .array(z.object({ title: z.string().max(100), description: z.string().max(300) }))
        .max(20)
        .optional()
        .default([]),
    })
    .optional(),
});

aiRoutes.post('/ai/admin-assist', requireAuth, async (req: AuthRequest, res) => {
  const parsed = adminAssistSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid assistant request' });
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return res.status(503).json({
      error: 'Gemini API key is not configured on the server.',
    });
  }

  const { instruction, community } = parsed.data;
  try {
    const prompt = [
      'You are the AI Admin Copilot for Aqua Community (a platform for anime/drama fans and software/game creators).',
      'Help the user with community administration, moderation policies, welcome messages, or post flairs.',
      community
        ? `Target Community Context:\n${JSON.stringify(community)}`
        : 'Context: General Aqua Community administration.',
      '',
      `User Request: ${instruction}`,
      '',
      'Provide a concise helpful reply. Only fill suggestedWelcomeMessage, suggestedRule, or suggestedFlairs if relevant to the user request; otherwise leave them empty/null.',
    ].join('\n');

    const schemaConfig = {
      systemInstruction:
        'You are a practical, clear AI Community Admin assistant. Return strictly valid JSON matching the schema.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          suggestedWelcomeMessage: { type: Type.STRING },
          suggestedRuleTitle: { type: Type.STRING },
          suggestedRuleDescription: { type: Type.STRING },
          suggestedFlairs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['reply', 'suggestedWelcomeMessage', 'suggestedRuleTitle', 'suggestedRuleDescription', 'suggestedFlairs'],
      },
    };

    const raw = await generateStructuredJson<{
      reply?: string;
      suggestedWelcomeMessage?: string;
      suggestedRuleTitle?: string;
      suggestedRuleDescription?: string;
      suggestedFlairs?: string[];
    }>(ai, prompt, schemaConfig);

    const ruleTitle = String(raw.suggestedRuleTitle || '').trim().slice(0, 80);
    const ruleDesc = String(raw.suggestedRuleDescription || '').trim().slice(0, 280);

    return res.json({
      reply: String(raw.reply || '').trim().slice(0, 1500),
      suggestedWelcomeMessage: String(raw.suggestedWelcomeMessage || '').trim().slice(0, 400),
      suggestedRule: ruleTitle && ruleDesc ? { title: ruleTitle, description: ruleDesc } : null,
      suggestedFlairs: (Array.isArray(raw.suggestedFlairs) ? raw.suggestedFlairs : [])
        .map((f) => String(f).trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 8),
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    const message = err?.message || 'AI Admin copilot failed';
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({ error: message });
  }
});

