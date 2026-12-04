import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { sqlite } from '../db.ts';
import type {
  SemanticSearchCommunityPayload,
  SemanticSearchIndexStats,
  SemanticSearchMatch,
  SemanticSearchPostPayload,
  SemanticSearchResponse,
} from '../../src/shared/types.ts';

const EMBEDDING_MODEL = 'gemini-embedding-2';
const EMBED_BATCH_SIZE = 16;
const MAX_INDEX_ITEMS = 2500;
const QUERY_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_QUERY_CACHE = 64;
const MIN_COSINE_SCORE = 0.28;

interface IndexedRecord {
  docKey: string;
  kind: 'post' | 'community';
  docId: string;
  contentHash: string;
  division: 'entertainment' | 'technology' | 'general';
  matchedContext: string;
  vector: number[];
  norm: number;
  model: string;
  updatedAt: string;
}

interface CachedQueryEmbedding {
  vector: number[];
  norm: number;
  expiresAt: number;
}

const memoryIndex = new Map<string, IndexedRecord>();
const queryCache = new Map<string, CachedQueryEmbedding>();
let dbHydrated = false;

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

function computeNorm(vec: number[]): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

function cosineSimilarity(a: number[], normA: number, b: number[], normB: number): number {
  if (normA === 0 || normB === 0 || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return dot / (normA * normB);
}

function hydrateFromDb() {
  if (dbHydrated) return;
  dbHydrated = true;
  try {
    const rows = sqlite
      .prepare(
        `SELECT doc_key, kind, doc_id, content_hash, division, matched_context, vector_json, model, updated_at
         FROM semantic_index
         ORDER BY updated_at DESC
         LIMIT ?`,
      )
      .all(MAX_INDEX_ITEMS) as Array<{
      doc_key: string;
      kind: string;
      doc_id: string;
      content_hash: string;
      division: string;
      matched_context: string;
      vector_json: string;
      model: string;
      updated_at: string;
    }>;

    for (const row of rows) {
      if (row.model !== EMBEDDING_MODEL) continue;
      if (row.kind !== 'post' && row.kind !== 'community') continue;
      try {
        const parsed = JSON.parse(row.vector_json);
        if (!Array.isArray(parsed) || parsed.length === 0) continue;
        const vector = parsed.map(Number).filter((n) => Number.isFinite(n));
        if (vector.length !== parsed.length) continue;
        const division: IndexedRecord['division'] =
          row.division === 'entertainment' || row.division === 'technology'
            ? row.division
            : 'general';
        memoryIndex.set(row.doc_key, {
          docKey: row.doc_key,
          kind: row.kind,
          docId: row.doc_id,
          contentHash: row.content_hash,
          division,
          matchedContext: row.matched_context || '',
          vector,
          norm: computeNorm(vector),
          model: row.model,
          updatedAt: row.updated_at,
        });
      } catch {
        // Skip corrupted row
      }
    }
  } catch {
    // Continue gracefully if SQLite read fails
  }
}

function persistRecord(record: IndexedRecord) {
  memoryIndex.set(record.docKey, record);
  if (memoryIndex.size > MAX_INDEX_ITEMS) {
    const oldestKey = memoryIndex.keys().next().value;
    if (oldestKey) memoryIndex.delete(oldestKey);
  }
  try {
    sqlite
      .prepare(
        `INSERT INTO semantic_index (
           doc_key, kind, doc_id, content_hash, division, matched_context, vector_json, model, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(doc_key) DO UPDATE SET
           content_hash = excluded.content_hash,
           division = excluded.division,
           matched_context = excluded.matched_context,
           vector_json = excluded.vector_json,
           model = excluded.model,
           updated_at = excluded.updated_at`,
      )
      .run(
        record.docKey,
        record.kind,
        record.docId,
        record.contentHash,
        record.division,
        record.matchedContext,
        JSON.stringify(record.vector),
        record.model,
        record.updatedAt,
      );
  } catch {
    // Non-fatal persistence error; in-memory index remains active
  }
}

function buildPostDocument(post: SemanticSearchPostPayload): {
  text: string;
  contentHash: string;
  matchedContext: string;
} {
  const parts: string[] = [
    `Post Title: ${post.title.trim()}`,
    post.communityName ? `Community: ${post.communityName} (c/${post.communitySlug})` : 'Space: Personal Feed',
    `Division: ${post.division}`,
    post.communityCategory ? `Category: ${post.communityCategory}` : '',
    post.flair ? `Flair: ${post.flair}` : '',
    post.postType ? `Type: ${post.postType}` : '',
    post.authorUsername ? `Author: @${post.authorUsername}` : '',
    post.body.trim() ? `Discussion:\n${post.body.trim().slice(0, 1800)}` : '',
    post.vibePromptSummary?.trim() ? `Vibe Prompt:\n${post.vibePromptSummary.trim().slice(0, 500)}` : '',
    post.codeLanguage?.trim() ? `Code Language: ${post.codeLanguage.trim().slice(0, 60)}` : '',
    post.devlogSummary?.trim() ? `Devlog:\n${post.devlogSummary.trim().slice(0, 500)}` : '',
  ].filter(Boolean);

  const text = parts.join('\n').slice(0, 3200);
  const contentHash = crypto.createHash('sha256').update(`${EMBEDDING_MODEL}:post:${text}`).digest('hex');

  const contextFields = [
    post.flair ? `Flair: ${post.flair}` : '',
    post.communityName ? `in ${post.communityName}` : 'Personal post',
    post.vibePromptSummary ? 'Includes Vibe Prompt' : '',
    post.codeLanguage ? `Code (${post.codeLanguage})` : '',
    post.devlogSummary ? 'Includes Devlog' : '',
  ].filter(Boolean);

  return {
    text,
    contentHash,
    matchedContext: contextFields.join(' · ').slice(0, 140),
  };
}

function buildCommunityDocument(community: SemanticSearchCommunityPayload): {
  text: string;
  contentHash: string;
  matchedContext: string;
} {
  const parts: string[] = [
    `Community Name: ${community.name.trim()}`,
    `Slug: c/${community.slug.trim()}`,
    `Division: ${community.division}`,
    `Category: ${community.category.trim()}`,
    community.description.trim() ? `Description: ${community.description.trim().slice(0, 1400)}` : '',
    community.welcomeMessage.trim()
      ? `Welcome Message: ${community.welcomeMessage.trim().slice(0, 600)}`
      : '',
  ].filter(Boolean);

  const text = parts.join('\n').slice(0, 2600);
  const contentHash = crypto
    .createHash('sha256')
    .update(`${EMBEDDING_MODEL}:community:${text}`)
    .digest('hex');

  const matchedContext = `${community.category} · ${community.division}`.slice(0, 140);
  return { text, contentHash, matchedContext };
}

async function embedTextsWithRetry(
  ai: GoogleGenAI,
  texts: string[],
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY',
): Promise<number[][]> {
  let lastErr: any = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: texts,
        config: {
          taskType,
        },
      });
      const embeddings = response.embeddings || [];
      if (embeddings.length !== texts.length) {
        throw new Error(`Expected ${texts.length} embeddings, received ${embeddings.length}`);
      }
      return embeddings.map((entry) => {
        const vals = Array.isArray(entry.values) ? entry.values : [];
        if (vals.length === 0) {
          throw new Error('Received empty embedding vector from Gemini.');
        }
        return vals;
      });
    } catch (err: any) {
      lastErr = err;
      const status = typeof err?.status === 'number' ? err.status : 0;
      const msg = String(err?.message || '');
      const isTransient = status === 429 || status === 503 || msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === 2) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * Math.pow(2, attempt)));
    }
  }
  throw lastErr ?? new Error('Gemini embedding failed');
}

interface PendingEmbedItem {
  docKey: string;
  kind: 'post' | 'community';
  docId: string;
  contentHash: string;
  division: 'entertainment' | 'technology' | 'general';
  matchedContext: string;
  text: string;
  updatedAt: string;
}

export async function indexSemanticDocuments(
  posts: SemanticSearchPostPayload[],
  communities: SemanticSearchCommunityPayload[],
  forceReindex = false,
): Promise<SemanticSearchIndexStats> {
  hydrateFromDb();

  const pending: PendingEmbedItem[] = [];
  let cacheHits = 0;

  for (const post of posts) {
    const docKey = `post:${post.id}`;
    const { text, contentHash, matchedContext } = buildPostDocument(post);
    const existing = memoryIndex.get(docKey);
    if (!forceReindex && existing && existing.contentHash === contentHash && existing.vector.length > 0) {
      cacheHits++;
      continue;
    }
    pending.push({
      docKey,
      kind: 'post',
      docId: post.id,
      contentHash,
      division: post.division,
      matchedContext,
      text,
      updatedAt: post.updatedAt || new Date().toISOString(),
    });
  }

  for (const community of communities) {
    const docKey = `community:${community.id}`;
    const { text, contentHash, matchedContext } = buildCommunityDocument(community);
    const existing = memoryIndex.get(docKey);
    if (!forceReindex && existing && existing.contentHash === contentHash && existing.vector.length > 0) {
      cacheHits++;
      continue;
    }
    pending.push({
      docKey,
      kind: 'community',
      docId: community.id,
      contentHash,
      division: community.division,
      matchedContext,
      text,
      updatedAt: community.updatedAt || new Date().toISOString(),
    });
  }

  let newlyEmbedded = 0;
  if (pending.length > 0) {
    const ai = getGeminiClient();
    for (let i = 0; i < pending.length; i += EMBED_BATCH_SIZE) {
      const batch = pending.slice(i, i + EMBED_BATCH_SIZE);
      const vectors = await embedTextsWithRetry(
        ai,
        batch.map((item) => item.text),
        'RETRIEVAL_DOCUMENT',
      );
      const nowIso = new Date().toISOString();
      for (let j = 0; j < batch.length; j++) {
        const item = batch[j];
        const vector = vectors[j];
        persistRecord({
          docKey: item.docKey,
          kind: item.kind,
          docId: item.docId,
          contentHash: item.contentHash,
          division: item.division,
          matchedContext: item.matchedContext,
          vector,
          norm: computeNorm(vector),
          model: EMBEDDING_MODEL,
          updatedAt: item.updatedAt || nowIso,
        });
        newlyEmbedded++;
      }
    }
  }

  let totalPosts = 0;
  let totalCommunities = 0;
  for (const rec of memoryIndex.values()) {
    if (rec.kind === 'post') totalPosts++;
    else if (rec.kind === 'community') totalCommunities++;
  }

  return {
    indexedPosts: posts.length > 0 ? posts.length : totalPosts,
    indexedCommunities: communities.length > 0 ? communities.length : totalCommunities,
    newlyEmbedded,
    cacheHits,
    model: EMBEDDING_MODEL,
    indexedAt: new Date().toISOString(),
  };
}

async function getQueryVector(queryText: string): Promise<{ vector: number[]; norm: number }> {
  const normalized = queryText.trim().toLowerCase();
  const cached = queryCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return { vector: cached.vector, norm: cached.norm };
  }

  const ai = getGeminiClient();
  const [vector] = await embedTextsWithRetry(ai, [queryText.trim()], 'RETRIEVAL_QUERY');
  const norm = computeNorm(vector);

  const now = Date.now();
  for (const [k, v] of queryCache.entries()) {
    if (v.expiresAt <= now) queryCache.delete(k);
  }
  if (queryCache.size >= MAX_QUERY_CACHE) {
    const oldest = queryCache.keys().next().value;
    if (oldest) queryCache.delete(oldest);
  }
  queryCache.set(normalized, {
    vector,
    norm,
    expiresAt: now + QUERY_CACHE_TTL_MS,
  });

  return { vector, norm };
}

export async function searchSemanticIndex(params: {
  query: string;
  posts?: SemanticSearchPostPayload[];
  communities?: SemanticSearchCommunityPayload[];
  allowedPostIds?: string[];
  allowedCommunityIds?: string[];
  division?: 'all' | 'entertainment' | 'technology' | 'general';
  limit?: number;
}): Promise<SemanticSearchResponse> {
  hydrateFromDb();

  const posts = params.posts || [];
  const communities = params.communities || [];

  const indexStats = await indexSemanticDocuments(posts, communities, false);
  const { vector: queryVector, norm: queryNorm } = await getQueryVector(params.query);

  const allowedPostSet = params.allowedPostIds
    ? new Set(params.allowedPostIds)
    : posts.length > 0
      ? new Set(posts.map((p) => p.id))
      : null;

  const allowedCommunitySet = params.allowedCommunityIds
    ? new Set(params.allowedCommunityIds)
    : communities.length > 0
      ? new Set(communities.map((c) => c.id))
      : null;

  const divisionFilter = params.division && params.division !== 'all' ? params.division : null;
  const maxResults = Math.max(1, Math.min(30, params.limit ?? 20));

  const postMatches: SemanticSearchMatch[] = [];
  const communityMatches: SemanticSearchMatch[] = [];

  for (const rec of memoryIndex.values()) {
    if (divisionFilter && rec.division !== divisionFilter) continue;

    if (rec.kind === 'post') {
      if (allowedPostSet && !allowedPostSet.has(rec.docId)) continue;
      const score = cosineSimilarity(queryVector, queryNorm, rec.vector, rec.norm);
      if (score >= MIN_COSINE_SCORE) {
        postMatches.push({
          id: rec.docId,
          kind: 'post',
          score: Number(score.toFixed(4)),
          relevancePercent: Math.max(1, Math.min(99, Math.round(score * 100))),
          matchedContext: rec.matchedContext,
        });
      }
    } else if (rec.kind === 'community') {
      if (allowedCommunitySet && !allowedCommunitySet.has(rec.docId)) continue;
      const score = cosineSimilarity(queryVector, queryNorm, rec.vector, rec.norm);
      if (score >= MIN_COSINE_SCORE) {
        communityMatches.push({
          id: rec.docId,
          kind: 'community',
          score: Number(score.toFixed(4)),
          relevancePercent: Math.max(1, Math.min(99, Math.round(score * 100))),
          matchedContext: rec.matchedContext,
        });
      }
    }
  }

  postMatches.sort((a, b) => b.score - a.score);
  communityMatches.sort((a, b) => b.score - a.score);

  return {
    query: params.query.trim(),
    posts: postMatches.slice(0, maxResults),
    communities: communityMatches.slice(0, maxResults),
    indexStats,
    generatedAt: new Date().toISOString(),
  };
}

export function getSemanticIndexStatus() {
  hydrateFromDb();
  let indexedPosts = 0;
  let indexedCommunities = 0;
  for (const rec of memoryIndex.values()) {
    if (rec.kind === 'post') indexedPosts++;
    else if (rec.kind === 'community') indexedCommunities++;
  }
  return {
    indexedPosts,
    indexedCommunities,
    model: EMBEDDING_MODEL,
  };
}
