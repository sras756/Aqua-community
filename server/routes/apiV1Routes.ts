import { Router } from 'express';
import { z } from 'zod';
import { safeJsonParse, sqlite, withTransaction } from '../db.ts';
import { newId } from '../helpers.ts';
import {
  corsApiV1,
  getClientIp,
  preAuthRateLimit,
  rateLimitApiV1,
  requireApiKey,
  requireWriteScope,
  type ApiV1Request,
} from '../middleware/apiV1Security.ts';
import { recordApiAuditLog, resolveAuthorAccount } from '../services/apiKeyService.ts';
import {
  normalizeSlug,
  sanitizeHttpUrl,
  sanitizePlainText,
  sanitizeRichContent,
  sanitizeTagList,
} from '../services/sanitize.ts';
import { ALL_CATEGORIES, POST_TYPES, PROJECT_STATUSES } from '../../src/shared/taxonomy.ts';

export const apiV1Routes = Router();

apiV1Routes.use('/v1', corsApiV1, preAuthRateLimit, requireApiKey, rateLimitApiV1);

apiV1Routes.get('/v1/whoami', (req: ApiV1Request, res) => {
  const key = req.apiKey!;
  const authorRow = sqlite
    .prepare(
      `SELECT uid, username, display_name, bio, avatar_url, reputation, role, is_suspended
       FROM users WHERE uid = ?`,
    )
    .get(key.authorUid) as Record<string, any> | undefined;

  return res.json({
    key: {
      id: key.id,
      name: key.name,
      keyPrefix: key.keyPrefix,
      scope: key.scope,
      rateLimitPerMinute: key.rateLimitPerMinute,
      expiresAt: key.expiresAt,
      requestCount: key.requestCount,
    },
    author: authorRow
      ? {
          uid: String(authorRow.uid),
          username: authorRow.username ? String(authorRow.username) : null,
          displayName: String(authorRow.display_name || 'Aqua Member'),
          role: authorRow.role === 'admin' ? 'admin' : 'user',
          reputation: Number(authorRow.reputation || 0),
        }
      : { uid: key.authorUid, username: null, displayName: 'Aqua Member', role: 'user', reputation: 0 },
  });
});

function ensureCommunity(communitySlugInput?: string): {
  id: string;
  slug: string;
  name: string;
  division: string;
  category: string;
} {
  const defaultSlug = (process.env.API_V1_DEFAULT_COMMUNITY_SLUG || 'aqua-general')
    .trim()
    .toLowerCase() || 'aqua-general';
  const targetSlug = (communitySlugInput || defaultSlug).trim().toLowerCase();

  const existing = sqlite
    .prepare('SELECT id, slug, name, division, category FROM communities WHERE slug = ?')
    .get(targetSlug) as
    | { id: string; slug: string; name: string; division: string; category: string }
    | undefined;

  if (existing) {
    return existing;
  }

  if (communitySlugInput && targetSlug !== defaultSlug) {
    throw new Error(`COMMUNITY_NOT_FOUND:${targetSlug}`);
  }

  const ownerUid = resolveAuthorAccount();
  const id = newId('com');
  const now = new Date().toISOString();
  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO communities (
          id, slug, name, division, category, description, icon_url, banner_url,
          rules_json, visibility, join_policy, post_approval_required,
          allowed_post_types_json, owner_uid, member_count, post_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, '', '', '[]', 'public', 'open', 0, ?, ?, 1, 0, ?, ?)`,
      )
      .run(
        id,
        defaultSlug,
        'Aqua General',
        'technology',
        'General',
        'General community discussions and published articles on Aqua Community.',
        JSON.stringify(POST_TYPES),
        ownerUid,
        now,
        now,
      );

    sqlite
      .prepare(
        `INSERT OR IGNORE INTO memberships (community_id, user_uid, role, status, created_at)
         VALUES (?, ?, 'owner', 'active', ?)`,
      )
      .run(id, ownerUid, now);
  });

  return {
    id,
    slug: defaultSlug,
    name: 'Aqua General',
    division: 'technology',
    category: 'General',
  };
}

function generateUniqueSlug(baseRaw: string, excludePostId?: string): string {
  const base = normalizeSlug(baseRaw);
  let candidate = base;
  let suffix = 0;

  while (true) {
    const row = sqlite
      .prepare('SELECT id FROM posts WHERE slug = ?')
      .get(candidate) as { id: string } | undefined;
    if (!row || (excludePostId && row.id === excludePostId)) {
      return candidate;
    }
    suffix += 1;
    const tag = suffix <= 5 ? String(suffix + 1) : newId().slice(0, 6);
    candidate = `${base.slice(0, 72)}-${tag}`;
  }
}

function mapArticleRow(row: Record<string, any>) {
  return {
    id: String(row.id),
    slug: row.slug ? String(row.slug) : String(row.id),
    title: String(row.title),
    body: String(row.body || ''),
    tags: safeJsonParse<string[]>(row.tags_json, []),
    flair: String(row.flair || ''),
    status: String(row.status || (row.is_deleted ? 'deleted' : 'published')),
    postType: String(row.post_type || 'text'),
    isDeleted: Boolean(row.is_deleted),
    community: {
      id: String(row.community_id),
      slug: String(row.community_slug || ''),
      name: String(row.community_name || ''),
      division: String(row.community_division || 'technology'),
      category: String(row.community_category || 'General'),
    },
    author: {
      uid: String(row.author_uid),
      username: row.author_username ? String(row.author_username) : null,
      displayName: String(row.author_display_name || 'Aqua Member'),
      avatarUrl: String(row.author_avatar_url || ''),
      role: row.author_role === 'admin' ? 'admin' : 'user',
    },
    score: Number(row.score || 0),
    commentCount: Number(row.comment_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    editedAt: row.edited_at ? String(row.edited_at) : null,
  };
}

function mapPublicCommentRow(row: Record<string, any>) {
  return {
    id: String(row.id),
    articleId: String(row.post_id),
    parentId: row.parent_id ? String(row.parent_id) : null,
    depth: Number(row.depth || 0),
    body: row.is_deleted ? '[deleted]' : String(row.body || ''),
    status: String(row.status || (row.is_deleted ? 'deleted' : 'approved')),
    isDeleted: Boolean(row.is_deleted),
    author: {
      uid: String(row.author_uid),
      username: row.author_username ? String(row.author_username) : null,
      displayName: String(row.author_display_name || 'Aqua Member'),
      avatarUrl: String(row.author_avatar_url || ''),
      role: row.author_role === 'admin' ? 'admin' : 'user',
    },
    score: Number(row.score || 0),
    replyCount: Number(row.reply_count || 0),
    createdAt: String(row.created_at),
    editedAt: row.edited_at ? String(row.edited_at) : null,
  };
}

function mapPublicUserRow(row: Record<string, any>) {
  return {
    uid: String(row.uid),
    username: row.username ? String(row.username) : null,
    displayName: String(row.display_name || 'Aqua Member'),
    bio: String(row.bio || ''),
    avatarUrl: String(row.avatar_url || ''),
    coverUrl: String(row.cover_url || ''),
    reputation: Number(row.reputation || 0),
    role: row.role === 'admin' ? 'admin' : 'user',
    isSuspended: Boolean(row.is_suspended),
    achievements: safeJsonParse<string[]>(row.achievements_json, []),
    socialLinks: safeJsonParse<Record<string, string>>(row.social_links_json, {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function recalculatePostCommentCount(postId: string) {
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) AS c FROM comments
       WHERE post_id = ? AND is_deleted = 0 AND status = 'approved'`,
    )
    .get(postId) as { c: number };
  sqlite.prepare('UPDATE posts SET comment_count = ? WHERE id = ?').run(row.c, postId);
}

const ARTICLE_SELECT_BASE = `
  SELECT p.*,
         c.slug AS community_slug, c.name AS community_name,
         c.division AS community_division, c.category AS community_category,
         u.username AS author_username, u.display_name AS author_display_name,
         u.avatar_url AS author_avatar_url, u.role AS author_role
  FROM posts p
  LEFT JOIN communities c ON c.id = p.community_id
  LEFT JOIN users u ON u.uid = p.author_uid
`;

const COMMENT_SELECT_BASE = `
  SELECT cm.*,
         u.username AS author_username, u.display_name AS author_display_name,
         u.avatar_url AS author_avatar_url, u.role AS author_role
  FROM comments cm
  LEFT JOIN users u ON u.uid = cm.author_uid
`;

// ---------------------------------------------------------------------------
// ARTICLES (/api/v1/articles)
// ---------------------------------------------------------------------------

apiV1Routes.get('/v1/articles', (req: ApiV1Request, res) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.max(
    1,
    Math.min(100, Number.parseInt(String(req.query.limit || '20'), 10) || 20),
  );
  const offset = (page - 1) * limit;

  const search = typeof req.query.q === 'string'
    ? req.query.q.trim().toLowerCase()
    : typeof req.query.search === 'string'
      ? req.query.search.trim().toLowerCase()
      : '';
  const author = typeof req.query.author === 'string' ? req.query.author.trim().toLowerCase() : '';
  const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : '';
  const dateFrom = typeof req.query.dateFrom === 'string'
    ? req.query.dateFrom.trim()
    : typeof req.query.from === 'string'
      ? req.query.from.trim()
      : '';
  const dateTo = typeof req.query.dateTo === 'string'
    ? req.query.dateTo.trim()
    : typeof req.query.to === 'string'
      ? req.query.to.trim()
      : '';
  const statusParam = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'published';
  const includeDeleted = String(req.query.includeDeleted || '').toLowerCase() === 'true';

  const where: string[] = [];
  const params: Array<string | number> = [];

  if (!includeDeleted) {
    where.push("p.is_deleted = 0 AND p.status != 'deleted'");
  }

  if (statusParam === 'published' || statusParam === 'draft') {
    where.push('p.status = ?');
    params.push(statusParam);
  } else if (statusParam === 'deleted' && includeDeleted) {
    where.push("(p.is_deleted = 1 OR p.status = 'deleted')");
  }

  if (search) {
    where.push(
      "(LOWER(p.title) LIKE ? OR LOWER(p.body) LIKE ? OR LOWER(COALESCE(p.slug, '')) LIKE ? OR LOWER(p.tags_json) LIKE ?)",
    );
    const pat = `%${search}%`;
    params.push(pat, pat, pat, pat);
  }

  if (author) {
    where.push("(LOWER(p.author_uid) = ? OR LOWER(COALESCE(u.username, '')) = ?)");
    params.push(author, author);
  }

  if (tag) {
    where.push('(LOWER(p.tags_json) LIKE ? OR LOWER(p.flair) = ?)');
    params.push(`%"${tag}"%`, tag);
  }

  if (dateFrom) {
    const parsedFrom = Date.parse(dateFrom);
    if (!Number.isNaN(parsedFrom)) {
      where.push('p.created_at >= ?');
      params.push(new Date(parsedFrom).toISOString());
    }
  }

  if (dateTo) {
    const parsedTo = Date.parse(dateTo);
    if (!Number.isNaN(parsedTo)) {
      where.push('p.created_at <= ?');
      params.push(new Date(parsedTo).toISOString());
    }
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const totalRow = sqlite
    .prepare(
      `SELECT COUNT(*) AS c
       FROM posts p
       LEFT JOIN users u ON u.uid = p.author_uid
       ${whereSql}`,
    )
    .get(...params) as { c: number };

  const rows = sqlite
    .prepare(
      `${ARTICLE_SELECT_BASE}
       ${whereSql}
       ORDER BY p.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Record<string, any>[];

  return res.json({
    articles: rows.map(mapArticleRow),
    pagination: {
      page,
      limit,
      total: totalRow.c,
      totalPages: Math.max(1, Math.ceil(totalRow.c / limit)),
    },
  });
});

apiV1Routes.get('/v1/articles/:idOrSlug', (req: ApiV1Request, res) => {
  const idOrSlug = String(req.params.idOrSlug || '').trim();
  if (!idOrSlug) {
    return res.status(400).json({ error: 'Article ID or slug is required.' });
  }

  const row = sqlite
    .prepare(
      `${ARTICLE_SELECT_BASE}
       WHERE (p.id = ? OR LOWER(p.slug) = LOWER(?))
         AND p.is_deleted = 0
         AND p.status != 'deleted'
       LIMIT 1`,
    )
    .get(idOrSlug, idOrSlug) as Record<string, any> | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Article not found.' });
  }

  const commentRows = sqlite
    .prepare(
      `${COMMENT_SELECT_BASE}
       WHERE cm.post_id = ? AND cm.is_deleted = 0 AND cm.status = 'approved'
       ORDER BY cm.created_at ASC`,
    )
    .all(row.id) as Record<string, any>[];

  return res.json({
    article: mapArticleRow(row),
    comments: commentRows.map(mapPublicCommentRow),
  });
});

const createArticleSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(200),
  body: z.string().trim().min(1, 'Article body is required.').max(50000),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-zA-Z0-9-]+$/, 'Slug may only contain letters, numbers, and hyphens.')
    .optional(),
  tags: z.array(z.string().trim().min(1).max(36)).max(12).optional().default([]),
  flair: z.string().trim().max(40).optional().default(''),
  communitySlug: z.string().trim().max(40).optional(),
  status: z.enum(['published', 'draft']).optional().default('published'),
});

apiV1Routes.post('/v1/articles', requireWriteScope, (req: ApiV1Request, res) => {
  const parsed = createArticleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid article payload.' });
  }

  const cleanTitle = sanitizePlainText(parsed.data.title, 200);
  const cleanBody = sanitizeRichContent(parsed.data.body, 50000);
  const cleanTags = sanitizeTagList(parsed.data.tags, 12);
  const cleanFlair = sanitizePlainText(parsed.data.flair || cleanTags[0] || '', 40);

  if (cleanTitle.length < 3) {
    return res.status(400).json({ error: 'Title must contain at least 3 valid characters.' });
  }
  if (!cleanBody) {
    return res.status(400).json({ error: 'Article body cannot be empty after sanitization.' });
  }

  let community: ReturnType<typeof ensureCommunity>;
  try {
    community = ensureCommunity(parsed.data.communitySlug);
  } catch (err: any) {
    if (String(err?.message || '').startsWith('COMMUNITY_NOT_FOUND:')) {
      return res.status(404).json({ error: 'Target community not found.' });
    }
    throw err;
  }

  const apiKey = req.apiKey!;
  const authorUid = resolveAuthorAccount(apiKey.authorUid);
  const id = newId('post');
  const slug = generateUniqueSlug(parsed.data.slug || cleanTitle);
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO posts (
          id, community_id, author_uid, post_type, title, body, flair,
          slug, tags_json, status,
          is_spoiler, is_pinned, is_locked, approval_status, media_urls_json,
          link_url, score, upvotes, downvotes, comment_count,
          is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, 'text', ?, ?, ?, ?, ?, ?, 0, 0, 0, 'approved', '[]', '', 0, 0, 0, 0, 0, ?, ?)`,
      )
      .run(
        id,
        community.id,
        authorUid,
        cleanTitle,
        cleanBody,
        cleanFlair,
        slug,
        JSON.stringify(cleanTags),
        parsed.data.status,
        now,
        now,
      );

    if (parsed.data.status === 'published') {
      sqlite
        .prepare('UPDATE communities SET post_count = post_count + 1, updated_at = ? WHERE id = ?')
        .run(now, community.id);
    }

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'article.create',
      targetType: 'article',
      targetId: id,
      changes: {
        title: cleanTitle,
        slug,
        tags: cleanTags,
        status: parsed.data.status,
        communitySlug: community.slug,
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const created = sqlite
    .prepare(`${ARTICLE_SELECT_BASE} WHERE p.id = ?`)
    .get(id) as Record<string, any>;

  return res.status(201).json({ article: mapArticleRow(created) });
});

const patchArticleSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  body: z.string().trim().min(1).max(50000).optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-zA-Z0-9-]+$/, 'Slug may only contain letters, numbers, and hyphens.')
    .optional(),
  tags: z.array(z.string().trim().min(1).max(36)).max(12).optional(),
  flair: z.string().trim().max(40).optional(),
  status: z.enum(['published', 'draft']).optional(),
});

const putArticleSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(200),
  body: z.string().trim().min(1, 'Article body is required.').max(50000),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-zA-Z0-9-]+$/, 'Slug may only contain letters, numbers, and hyphens.')
    .optional(),
  tags: z.array(z.string().trim().min(1).max(36)).max(12).optional().default([]),
  flair: z.string().trim().max(40).optional().default(''),
  status: z.enum(['published', 'draft']).optional().default('published'),
});

function handleUpdateArticle(req: ApiV1Request, res: any, isPut: boolean) {
  const id = String(req.params.id || '').trim();
  const existing = sqlite
    .prepare("SELECT * FROM posts WHERE id = ? AND is_deleted = 0 AND status != 'deleted'")
    .get(id) as Record<string, any> | undefined;

  if (!existing) {
    return res.status(404).json({ error: 'Article not found.' });
  }

  const parsed = isPut
    ? putArticleSchema.safeParse(req.body)
    : patchArticleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
  }

  const data = parsed.data;
  const nextTitle =
    data.title !== undefined ? sanitizePlainText(data.title, 200) : String(existing.title);
  const nextBody =
    data.body !== undefined ? sanitizeRichContent(data.body, 50000) : String(existing.body);
  const nextTags =
    data.tags !== undefined
      ? sanitizeTagList(data.tags, 12)
      : safeJsonParse<string[]>(existing.tags_json, []);
  const nextFlair =
    data.flair !== undefined ? sanitizePlainText(data.flair, 40) : String(existing.flair || '');
  const nextStatus = data.status ?? String(existing.status || 'published');
  const nextSlug =
    data.slug !== undefined
      ? generateUniqueSlug(data.slug, id)
      : existing.slug
        ? String(existing.slug)
        : generateUniqueSlug(nextTitle, id);

  if (nextTitle.length < 3) {
    return res.status(400).json({ error: 'Title must contain at least 3 valid characters.' });
  }
  if (!nextBody) {
    return res.status(400).json({ error: 'Article body cannot be empty.' });
  }

  const now = new Date().toISOString();
  const apiKey = req.apiKey!;

  withTransaction(() => {
    sqlite
      .prepare(
        `UPDATE posts
         SET title = ?, body = ?, slug = ?, tags_json = ?, flair = ?, status = ?,
             edited_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextTitle,
        nextBody,
        nextSlug,
        JSON.stringify(nextTags),
        nextFlair,
        nextStatus,
        now,
        now,
        id,
      );

    if (existing.status !== nextStatus) {
      if (existing.status === 'published' && nextStatus === 'draft') {
        sqlite
          .prepare('UPDATE communities SET post_count = MAX(0, post_count - 1), updated_at = ? WHERE id = ?')
          .run(now, existing.community_id);
      } else if (existing.status !== 'published' && nextStatus === 'published') {
        sqlite
          .prepare('UPDATE communities SET post_count = post_count + 1, updated_at = ? WHERE id = ?')
          .run(now, existing.community_id);
      }
    }

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'article.update',
      targetType: 'article',
      targetId: id,
      changes: {
        titleChanged: nextTitle !== existing.title,
        bodyChanged: nextBody !== existing.body,
        slug: nextSlug,
        tags: nextTags,
        status: nextStatus,
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const updated = sqlite
    .prepare(`${ARTICLE_SELECT_BASE} WHERE p.id = ?`)
    .get(id) as Record<string, any>;

  return res.json({ article: mapArticleRow(updated) });
}

apiV1Routes.patch('/v1/articles/:id', requireWriteScope, (req: ApiV1Request, res) =>
  handleUpdateArticle(req, res, false),
);

apiV1Routes.put('/v1/articles/:id', requireWriteScope, (req: ApiV1Request, res) =>
  handleUpdateArticle(req, res, true),
);

apiV1Routes.delete('/v1/articles/:id', requireWriteScope, (req: ApiV1Request, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite
    .prepare('SELECT * FROM posts WHERE id = ?')
    .get(id) as Record<string, any> | undefined;

  if (!existing || existing.is_deleted) {
    return res.status(404).json({ error: 'Article not found.' });
  }

  const mode = String(req.query.mode || 'soft_delete').toLowerCase() === 'unpublish'
    ? 'unpublish'
    : 'soft_delete';
  const now = new Date().toISOString();
  const apiKey = req.apiKey!;

  withTransaction(() => {
    if (mode === 'unpublish') {
      sqlite
        .prepare("UPDATE posts SET status = 'draft', updated_at = ? WHERE id = ?")
        .run(now, id);
    } else {
      sqlite
        .prepare("UPDATE posts SET is_deleted = 1, status = 'deleted', updated_at = ? WHERE id = ?")
        .run(now, id);
    }

    if (existing.status === 'published') {
      sqlite
        .prepare('UPDATE communities SET post_count = MAX(0, post_count - 1), updated_at = ? WHERE id = ?')
        .run(now, existing.community_id);
    }

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: mode === 'unpublish' ? 'article.unpublish' : 'article.soft_delete',
      targetType: 'article',
      targetId: id,
      changes: {
        mode,
        previousStatus: existing.status,
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  return res.json({
    ok: true,
    id,
    mode,
    status: mode === 'unpublish' ? 'draft' : 'deleted',
    isDeleted: mode !== 'unpublish',
  });
});

// ---------------------------------------------------------------------------
// COMMENTS (/api/v1/comments)
// ---------------------------------------------------------------------------

apiV1Routes.get('/v1/comments', (req: ApiV1Request, res) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.max(
    1,
    Math.min(100, Number.parseInt(String(req.query.limit || '30'), 10) || 30),
  );
  const offset = (page - 1) * limit;

  const articleId = typeof req.query.articleId === 'string'
    ? req.query.articleId.trim()
    : typeof req.query.postId === 'string'
      ? req.query.postId.trim()
      : '';
  const author = typeof req.query.author === 'string' ? req.query.author.trim().toLowerCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const includeDeleted = String(req.query.includeDeleted || '').toLowerCase() === 'true';

  const where: string[] = [];
  const params: Array<string | number> = [];

  if (status === 'approved' || status === 'hidden') {
    where.push('cm.status = ? AND cm.is_deleted = 0');
    params.push(status);
  } else if (status === 'deleted') {
    where.push("(cm.is_deleted = 1 OR cm.status = 'deleted')");
  } else if (!includeDeleted) {
    where.push("cm.is_deleted = 0 AND cm.status != 'deleted'");
  }

  if (articleId) {
    where.push('cm.post_id = ?');
    params.push(articleId);
  }

  if (author) {
    where.push("(LOWER(cm.author_uid) = ? OR LOWER(COALESCE(u.username, '')) = ?)");
    params.push(author, author);
  }

  if (search) {
    where.push('LOWER(cm.body) LIKE ?');
    params.push(`%${search}%`);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = sqlite
    .prepare(
      `SELECT COUNT(*) AS c
       FROM comments cm
       LEFT JOIN users u ON u.uid = cm.author_uid
       ${whereSql}`,
    )
    .get(...params) as { c: number };

  const rows = sqlite
    .prepare(
      `${COMMENT_SELECT_BASE}
       ${whereSql}
       ORDER BY cm.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Record<string, any>[];

  return res.json({
    comments: rows.map(mapPublicCommentRow),
    pagination: {
      page,
      limit,
      total: totalRow.c,
      totalPages: Math.max(1, Math.ceil(totalRow.c / limit)),
    },
  });
});

const createCommentSchema = z.object({
  articleId: z.string().trim().min(1, 'articleId is required.').max(128).optional(),
  postId: z.string().trim().min(1).max(128).optional(),
  body: z.string().trim().min(1, 'Comment body is required.').max(10000),
  parentId: z.string().trim().max(128).nullable().optional(),
  status: z.enum(['approved', 'hidden']).optional().default('approved'),
});

apiV1Routes.post('/v1/comments', requireWriteScope, (req: ApiV1Request, res) => {
  const parsed = createCommentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid comment payload.' });
  }

  const targetArticleId = (parsed.data.articleId || parsed.data.postId || '').trim();
  if (!targetArticleId) {
    return res.status(400).json({ error: 'articleId is required.' });
  }

  const article = sqlite
    .prepare("SELECT id, is_deleted, is_locked, status FROM posts WHERE id = ? OR LOWER(slug) = LOWER(?)")
    .get(targetArticleId, targetArticleId) as
    | { id: string; is_deleted: number; is_locked: number; status: string }
    | undefined;

  if (!article || article.is_deleted || article.status === 'deleted') {
    return res.status(404).json({ error: 'Target article not found.' });
  }
  if (article.is_locked) {
    return res.status(403).json({ error: 'Comments are locked on this article.' });
  }

  const cleanBody = sanitizeRichContent(parsed.data.body, 10000);
  if (!cleanBody) {
    return res.status(400).json({ error: 'Comment body cannot be empty after sanitization.' });
  }

  let depth = 0;
  let rootCommentId: string | null = null;
  const parentId = parsed.data.parentId ? parsed.data.parentId.trim() : null;

  if (parentId) {
    const parent = sqlite
      .prepare('SELECT id, post_id, depth, root_comment_id, is_deleted FROM comments WHERE id = ?')
      .get(parentId) as
      | { id: string; post_id: string; depth: number; root_comment_id: string | null; is_deleted: number }
      | undefined;
    if (!parent || parent.post_id !== article.id || parent.is_deleted) {
      return res.status(404).json({ error: 'Parent comment not found on this article.' });
    }
    depth = Math.min(8, Number(parent.depth || 0) + 1);
    rootCommentId = parent.root_comment_id || parent.id;
  }

  const apiKey = req.apiKey!;
  const authorUid = resolveAuthorAccount(apiKey.authorUid);
  const id = newId('cmt');
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO comments (
          id, post_id, author_uid, parent_id, root_comment_id, depth,
          body, status, score, reply_count, is_deleted, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)`,
      )
      .run(
        id,
        article.id,
        authorUid,
        parentId,
        rootCommentId,
        depth,
        cleanBody,
        parsed.data.status,
        now,
      );

    if (parentId) {
      sqlite.prepare('UPDATE comments SET reply_count = reply_count + 1 WHERE id = ?').run(parentId);
    }

    recalculatePostCommentCount(article.id);

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'comment.create',
      targetType: 'comment',
      targetId: id,
      changes: {
        articleId: article.id,
        parentId,
        status: parsed.data.status,
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const created = sqlite
    .prepare(`${COMMENT_SELECT_BASE} WHERE cm.id = ?`)
    .get(id) as Record<string, any>;

  return res.status(201).json({ comment: mapPublicCommentRow(created) });
});

const moderateCommentSchema = z.object({
  action: z.enum(['approve', 'hide', 'soft_delete']).optional(),
  status: z.enum(['approved', 'hidden', 'deleted']).optional(),
  body: z.string().trim().min(1).max(10000).optional(),
  reason: z.string().trim().max(300).optional().default(''),
});

apiV1Routes.patch('/v1/comments/:id', requireWriteScope, (req: ApiV1Request, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite
    .prepare('SELECT * FROM comments WHERE id = ?')
    .get(id) as Record<string, any> | undefined;

  if (!existing) {
    return res.status(404).json({ error: 'Comment not found.' });
  }

  const parsed = moderateCommentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid comment update.' });
  }

  let nextStatus = String(existing.status || 'approved');
  let nextDeleted = Boolean(existing.is_deleted);

  if (parsed.data.action === 'approve' || parsed.data.status === 'approved') {
    nextStatus = 'approved';
    nextDeleted = false;
  } else if (parsed.data.action === 'hide' || parsed.data.status === 'hidden') {
    nextStatus = 'hidden';
    nextDeleted = false;
  } else if (parsed.data.action === 'soft_delete' || parsed.data.status === 'deleted') {
    nextStatus = 'deleted';
    nextDeleted = true;
  }

  const nextBody =
    parsed.data.body !== undefined ? sanitizeRichContent(parsed.data.body, 10000) : String(existing.body);
  if (parsed.data.body !== undefined && !nextBody) {
    return res.status(400).json({ error: 'Comment body cannot be empty after sanitization.' });
  }

  const now = new Date().toISOString();
  const apiKey = req.apiKey!;

  withTransaction(() => {
    sqlite
      .prepare(
        `UPDATE comments
         SET body = ?, status = ?, is_deleted = ?, edited_at = ?
         WHERE id = ?`,
      )
      .run(nextBody, nextStatus, nextDeleted ? 1 : 0, now, id);

    recalculatePostCommentCount(String(existing.post_id));

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: `comment.${parsed.data.action || (parsed.data.status ? `status_${parsed.data.status}` : 'update')}`,
      targetType: 'comment',
      targetId: id,
      changes: {
        previousStatus: existing.status,
        nextStatus,
        isDeleted: nextDeleted,
        reason: sanitizePlainText(parsed.data.reason, 300),
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const updated = sqlite
    .prepare(`${COMMENT_SELECT_BASE} WHERE cm.id = ?`)
    .get(id) as Record<string, any>;

  return res.json({ comment: mapPublicCommentRow(updated) });
});

apiV1Routes.delete('/v1/comments/:id', requireWriteScope, (req: ApiV1Request, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite
    .prepare('SELECT * FROM comments WHERE id = ?')
    .get(id) as Record<string, any> | undefined;

  if (!existing || existing.is_deleted) {
    return res.status(404).json({ error: 'Comment not found.' });
  }

  const now = new Date().toISOString();
  const apiKey = req.apiKey!;

  withTransaction(() => {
    sqlite
      .prepare("UPDATE comments SET is_deleted = 1, status = 'deleted', edited_at = ? WHERE id = ?")
      .run(now, id);

    recalculatePostCommentCount(String(existing.post_id));

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'comment.soft_delete',
      targetType: 'comment',
      targetId: id,
      changes: { previousStatus: existing.status, nextStatus: 'deleted' },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  return res.json({ ok: true, id, status: 'deleted', isDeleted: true });
});

// ---------------------------------------------------------------------------
// USERS (/api/v1/users) — Public fields only
// ---------------------------------------------------------------------------

apiV1Routes.get('/v1/users', (req: ApiV1Request, res) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.max(
    1,
    Math.min(100, Number.parseInt(String(req.query.limit || '25'), 10) || 25),
  );
  const offset = (page - 1) * limit;

  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const role = typeof req.query.role === 'string' ? req.query.role.trim().toLowerCase() : '';

  const where: string[] = [];
  const params: Array<string | number> = [];

  if (search) {
    where.push("(LOWER(COALESCE(username, '')) LIKE ? OR LOWER(display_name) LIKE ? OR LOWER(bio) LIKE ?)");
    const pat = `%${search}%`;
    params.push(pat, pat, pat);
  }

  if (role === 'user' || role === 'admin') {
    where.push('role = ?');
    params.push(role);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = sqlite
    .prepare(`SELECT COUNT(*) AS c FROM users ${whereSql}`)
    .get(...params) as { c: number };

  const rows = sqlite
    .prepare(
      `SELECT uid, username, display_name, bio, avatar_url, cover_url,
              reputation, role, is_suspended, achievements_json, social_links_json,
              created_at, updated_at
       FROM users
       ${whereSql}
       ORDER BY reputation DESC, created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Record<string, any>[];

  return res.json({
    users: rows.map(mapPublicUserRow),
    pagination: {
      page,
      limit,
      total: totalRow.c,
      totalPages: Math.max(1, Math.ceil(totalRow.c / limit)),
    },
  });
});

apiV1Routes.get('/v1/users/:uidOrUsername', (req: ApiV1Request, res) => {
  const key = String(req.params.uidOrUsername || '').trim();
  if (!key) {
    return res.status(400).json({ error: 'User UID or username is required.' });
  }

  const row = sqlite
    .prepare(
      `SELECT uid, username, display_name, bio, avatar_url, cover_url,
              reputation, role, is_suspended, achievements_json, social_links_json,
              created_at, updated_at
       FROM users
       WHERE uid = ? OR username_lower = LOWER(?)
       LIMIT 1`,
    )
    .get(key, key) as Record<string, any> | undefined;

  if (!row) {
    return res.status(404).json({ error: 'User not found.' });
  }

  return res.json({ user: mapPublicUserRow(row) });
});

const patchPublicUserSchema = z.object({
  displayName: z.string().trim().min(2).max(60).optional(),
  bio: z.string().trim().max(400).optional(),
  socialLinks: z
    .object({
      github: z.string().trim().max(300).optional(),
      website: z.string().trim().max(300).optional(),
      x: z.string().trim().max(300).optional(),
    })
    .optional(),
});

apiV1Routes.patch('/v1/users/:uidOrUsername', requireWriteScope, (req: ApiV1Request, res) => {
  const targetKey = String(req.params.uidOrUsername || '').trim();
  const target = sqlite
    .prepare('SELECT * FROM users WHERE uid = ? OR username_lower = LOWER(?) LIMIT 1')
    .get(targetKey, targetKey) as Record<string, any> | undefined;

  if (!target) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const apiKey = req.apiKey!;
  const actorRow = sqlite
    .prepare('SELECT uid, role FROM users WHERE uid = ?')
    .get(apiKey.authorUid) as { uid: string; role: string } | undefined;

  if (target.uid !== apiKey.authorUid && actorRow?.role !== 'admin') {
    return res.status(403).json({
      error: 'Forbidden: API key can only update its linked author profile unless linked to an admin.',
    });
  }

  const parsed = patchPublicUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user update payload.' });
  }

  const nextDisplayName =
    parsed.data.displayName !== undefined
      ? sanitizePlainText(parsed.data.displayName, 60)
      : String(target.display_name);
  if (nextDisplayName.length < 2) {
    return res.status(400).json({ error: 'displayName must be at least 2 valid characters.' });
  }

  const nextBio =
    parsed.data.bio !== undefined ? sanitizePlainText(parsed.data.bio, 400) : String(target.bio || '');
  const existingSocial = safeJsonParse<Record<string, string>>(target.social_links_json, {});
  const nextSocial: Record<string, string> = { ...existingSocial };
  if (parsed.data.socialLinks) {
    if (parsed.data.socialLinks.github !== undefined) {
      nextSocial.github = sanitizeHttpUrl(parsed.data.socialLinks.github, 300);
    }
    if (parsed.data.socialLinks.website !== undefined) {
      nextSocial.website = sanitizeHttpUrl(parsed.data.socialLinks.website, 300);
    }
    if (parsed.data.socialLinks.x !== undefined) {
      nextSocial.x = sanitizeHttpUrl(parsed.data.socialLinks.x, 300);
    }
  }

  const now = new Date().toISOString();
  withTransaction(() => {
    sqlite
      .prepare(
        `UPDATE users SET display_name = ?, bio = ?, social_links_json = ?, updated_at = ? WHERE uid = ?`,
      )
      .run(nextDisplayName, nextBio, JSON.stringify(nextSocial), now, target.uid);

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'user.profile_update',
      targetType: 'user',
      targetId: String(target.uid),
      changes: {
        displayNameChanged: nextDisplayName !== target.display_name,
        bioChanged: nextBio !== target.bio,
        socialLinksUpdated: Boolean(parsed.data.socialLinks),
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const updated = sqlite
    .prepare(
      `SELECT uid, username, display_name, bio, avatar_url, cover_url,
              reputation, role, is_suspended, achievements_json, social_links_json,
              created_at, updated_at
       FROM users WHERE uid = ?`,
    )
    .get(target.uid) as Record<string, any>;

  return res.json({ user: mapPublicUserRow(updated) });
});

// ---------------------------------------------------------------------------
// COMMUNITIES (/api/v1/communities)
// ---------------------------------------------------------------------------

function mapCommunityRow(row: Record<string, any>) {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    division: String(row.division),
    category: String(row.category),
    description: String(row.description || ''),
    rules: safeJsonParse<string[]>(row.rules_json, []),
    visibility: String(row.visibility || 'public'),
    joinPolicy: String(row.join_policy || 'open'),
    postApprovalRequired: Boolean(row.post_approval_required),
    allowedPostTypes: safeJsonParse<string[]>(row.allowed_post_types_json, [...POST_TYPES]),
    ownerUid: String(row.owner_uid),
    memberCount: Number(row.member_count || 0),
    postCount: Number(row.post_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

apiV1Routes.get('/v1/communities', (req: ApiV1Request, res) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.max(
    1,
    Math.min(100, Number.parseInt(String(req.query.limit || '20'), 10) || 20),
  );
  const offset = (page - 1) * limit;
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const division = typeof req.query.division === 'string' ? req.query.division.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';

  const where: string[] = ["visibility = 'public'"];
  const params: Array<string | number> = [];

  if (search) {
    where.push('(LOWER(name) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(description) LIKE ?)');
    const pat = `%${search}%`;
    params.push(pat, pat, pat);
  }
  if (division === 'entertainment' || division === 'technology') {
    where.push('LOWER(division) = ?');
    params.push(division);
  }
  if (category) {
    where.push('LOWER(category) = ?');
    params.push(category);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const totalRow = sqlite
    .prepare(`SELECT COUNT(*) AS c FROM communities ${whereSql}`)
    .get(...params) as { c: number };
  const rows = sqlite
    .prepare(
      `SELECT * FROM communities ${whereSql}
       ORDER BY member_count DESC, created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Record<string, any>[];

  return res.json({
    communities: rows.map(mapCommunityRow),
    pagination: {
      page,
      limit,
      total: totalRow.c,
      totalPages: Math.max(1, Math.ceil(totalRow.c / limit)),
    },
  });
});

apiV1Routes.get('/v1/communities/:idOrSlug', (req: ApiV1Request, res) => {
  const idOrSlug = String(req.params.idOrSlug || '').trim();
  const row = sqlite
    .prepare("SELECT * FROM communities WHERE (id = ? OR LOWER(slug) = LOWER(?)) AND visibility = 'public' LIMIT 1")
    .get(idOrSlug, idOrSlug) as Record<string, any> | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Community not found.' });
  }
  return res.json({ community: mapCommunityRow(row) });
});

const createCommunitySchema = z.object({
  name: z.string().trim().min(3, 'Community name must be at least 3 characters.').max(60),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-zA-Z0-9-]+$/, 'Slug may only contain letters, numbers, and hyphens.')
    .optional(),
  division: z.enum(['entertainment', 'technology']).default('technology'),
  category: z.string().trim().min(2).max(50).default('Open-source projects'),
  description: z.string().trim().min(5).max(500),
  rules: z.array(z.string().trim().min(2).max(200)).max(15).optional().default([]),
  joinPolicy: z.enum(['open', 'approval']).optional().default('open'),
});

apiV1Routes.post('/v1/communities', requireWriteScope, (req: ApiV1Request, res) => {
  const parsed = createCommunitySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid community payload.' });
  }

  const cleanName = sanitizePlainText(parsed.data.name, 60);
  const cleanDescription = sanitizeRichContent(parsed.data.description, 500);
  const cleanCategory = sanitizePlainText(parsed.data.category, 50) || 'General';
  const cleanRules = parsed.data.rules
    .map((r) => sanitizePlainText(r, 200))
    .filter(Boolean);

  if (cleanName.length < 3 || cleanDescription.length < 5) {
    return res.status(400).json({ error: 'Community name and description are too short after sanitization.' });
  }

  const baseSlug = normalizeSlug(parsed.data.slug || cleanName).slice(0, 40);
  const existingSlug = sqlite
    .prepare('SELECT id FROM communities WHERE LOWER(slug) = LOWER(?)')
    .get(baseSlug) as { id: string } | undefined;
  if (existingSlug) {
    return res.status(409).json({ error: `Community slug "${baseSlug}" already exists.` });
  }

  const apiKey = req.apiKey!;
  const ownerUid = resolveAuthorAccount(apiKey.authorUid);
  const id = newId('com');
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO communities (
          id, slug, name, division, category, description, icon_url, banner_url,
          rules_json, visibility, join_policy, post_approval_required,
          allowed_post_types_json, owner_uid, member_count, post_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, '', '', ?, 'public', ?, 0, ?, ?, 1, 0, ?, ?)`,
      )
      .run(
        id,
        baseSlug,
        cleanName,
        parsed.data.division,
        cleanCategory,
        cleanDescription,
        JSON.stringify(cleanRules),
        parsed.data.joinPolicy,
        JSON.stringify(POST_TYPES),
        ownerUid,
        now,
        now,
      );

    sqlite
      .prepare(
        `INSERT OR IGNORE INTO memberships (community_id, user_uid, role, status, created_at)
         VALUES (?, ?, 'owner', 'active', ?)`,
      )
      .run(id, ownerUid, now);

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: ownerUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'community.create',
      targetType: 'community',
      targetId: id,
      changes: {
        slug: baseSlug,
        name: cleanName,
        division: parsed.data.division,
        category: cleanCategory,
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const created = sqlite.prepare('SELECT * FROM communities WHERE id = ?').get(id) as Record<string, any>;
  return res.status(201).json({ community: mapCommunityRow(created) });
});

const patchCommunitySchema = z.object({
  name: z.string().trim().min(3).max(60).optional(),
  description: z.string().trim().min(5).max(500).optional(),
  category: z.string().trim().min(2).max(50).optional(),
  rules: z.array(z.string().trim().min(2).max(200)).max(15).optional(),
  joinPolicy: z.enum(['open', 'approval']).optional(),
});

apiV1Routes.patch('/v1/communities/:idOrSlug', requireWriteScope, (req: ApiV1Request, res) => {
  const idOrSlug = String(req.params.idOrSlug || '').trim();
  const existing = sqlite
    .prepare('SELECT * FROM communities WHERE id = ? OR LOWER(slug) = LOWER(?) LIMIT 1')
    .get(idOrSlug, idOrSlug) as Record<string, any> | undefined;

  if (!existing) {
    return res.status(404).json({ error: 'Community not found.' });
  }

  const parsed = patchCommunitySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid community update payload.' });
  }

  const nextName =
    parsed.data.name !== undefined ? sanitizePlainText(parsed.data.name, 60) : String(existing.name);
  const nextDescription =
    parsed.data.description !== undefined
      ? sanitizeRichContent(parsed.data.description, 500)
      : String(existing.description);
  const nextCategory =
    parsed.data.category !== undefined
      ? sanitizePlainText(parsed.data.category, 50)
      : String(existing.category);
  const nextRules =
    parsed.data.rules !== undefined
      ? parsed.data.rules.map((r) => sanitizePlainText(r, 200)).filter(Boolean)
      : safeJsonParse<string[]>(existing.rules_json, []);
  const nextJoinPolicy = parsed.data.joinPolicy ?? String(existing.join_policy || 'open');

  const now = new Date().toISOString();
  const apiKey = req.apiKey!;

  withTransaction(() => {
    sqlite
      .prepare(
        `UPDATE communities
         SET name = ?, description = ?, category = ?, rules_json = ?, join_policy = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextName,
        nextDescription,
        nextCategory,
        JSON.stringify(nextRules),
        nextJoinPolicy,
        now,
        existing.id,
      );

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'community.update',
      targetType: 'community',
      targetId: String(existing.id),
      changes: {
        name: nextName,
        category: nextCategory,
        joinPolicy: nextJoinPolicy,
      },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const updated = sqlite.prepare('SELECT * FROM communities WHERE id = ?').get(existing.id) as Record<string, any>;
  return res.json({ community: mapCommunityRow(updated) });
});

// ---------------------------------------------------------------------------
// ANNOUNCEMENTS (/api/v1/announcements)
// ---------------------------------------------------------------------------

function mapAnnouncementRow(row: Record<string, any>) {
  return {
    id: String(row.id),
    authorUid: String(row.author_uid),
    title: String(row.title),
    body: String(row.body),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at),
  };
}

apiV1Routes.get('/v1/announcements', (req: ApiV1Request, res) => {
  const includeInactive = String(req.query.includeInactive || '').toLowerCase() === 'true';
  const limit = Math.max(
    1,
    Math.min(50, Number.parseInt(String(req.query.limit || '20'), 10) || 20),
  );

  const whereSql = includeInactive ? '' : 'WHERE is_active = 1';
  const rows = sqlite
    .prepare(`SELECT * FROM announcements ${whereSql} ORDER BY created_at DESC LIMIT ?`)
    .all(limit) as Record<string, any>[];

  return res.json({ announcements: rows.map(mapAnnouncementRow) });
});

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(140),
  body: z.string().trim().min(3, 'Announcement body is required.').max(4000),
  isActive: z.boolean().optional().default(true),
});

apiV1Routes.post('/v1/announcements', requireWriteScope, (req: ApiV1Request, res) => {
  const parsed = createAnnouncementSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement payload.' });
  }

  const cleanTitle = sanitizePlainText(parsed.data.title, 140);
  const cleanBody = sanitizeRichContent(parsed.data.body, 4000);
  if (cleanTitle.length < 3 || cleanBody.length < 3) {
    return res.status(400).json({ error: 'Announcement title and body cannot be empty.' });
  }

  const apiKey = req.apiKey!;
  const authorUid = resolveAuthorAccount(apiKey.authorUid);
  const id = newId('ann');
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO announcements (id, author_uid, title, body, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, authorUid, cleanTitle, cleanBody, parsed.data.isActive ? 1 : 0, now);

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'announcement.create',
      targetType: 'announcement',
      targetId: id,
      changes: { title: cleanTitle, isActive: parsed.data.isActive },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const created = sqlite.prepare('SELECT * FROM announcements WHERE id = ?').get(id) as Record<string, any>;
  return res.status(201).json({ announcement: mapAnnouncementRow(created) });
});

const patchAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  body: z.string().trim().min(3).max(4000).optional(),
  isActive: z.boolean().optional(),
});

apiV1Routes.patch('/v1/announcements/:id', requireWriteScope, (req: ApiV1Request, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT * FROM announcements WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Announcement not found.' });
  }

  const parsed = patchAnnouncementSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement update.' });
  }

  const nextTitle =
    parsed.data.title !== undefined ? sanitizePlainText(parsed.data.title, 140) : String(existing.title);
  const nextBody =
    parsed.data.body !== undefined ? sanitizeRichContent(parsed.data.body, 4000) : String(existing.body);
  const nextActive =
    parsed.data.isActive !== undefined ? parsed.data.isActive : Boolean(existing.is_active);
  const apiKey = req.apiKey!;

  withTransaction(() => {
    sqlite
      .prepare('UPDATE announcements SET title = ?, body = ?, is_active = ? WHERE id = ?')
      .run(nextTitle, nextBody, nextActive ? 1 : 0, id);

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'announcement.update',
      targetType: 'announcement',
      targetId: id,
      changes: { title: nextTitle, isActive: nextActive },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const updated = sqlite.prepare('SELECT * FROM announcements WHERE id = ?').get(id) as Record<string, any>;
  return res.json({ announcement: mapAnnouncementRow(updated) });
});

apiV1Routes.delete('/v1/announcements/:id', requireWriteScope, (req: ApiV1Request, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT * FROM announcements WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Announcement not found.' });
  }

  const apiKey = req.apiKey!;
  withTransaction(() => {
    sqlite.prepare('UPDATE announcements SET is_active = 0 WHERE id = ?').run(id);
    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'announcement.deactivate',
      targetType: 'announcement',
      targetId: id,
      changes: { previousIsActive: Boolean(existing.is_active), nextIsActive: false },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  return res.json({ ok: true, id, isActive: false });
});

// ---------------------------------------------------------------------------
// PROJECTS / SHOWCASE (/api/v1/projects)
// ---------------------------------------------------------------------------

function mapProjectRow(row: Record<string, any>) {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid),
    communityId: row.community_id ? String(row.community_id) : null,
    title: String(row.title),
    tagline: String(row.tagline),
    description: String(row.description),
    techStack: safeJsonParse<string[]>(row.tech_stack_json, []),
    category: String(row.category),
    status: String(row.status),
    githubUrl: String(row.github_url || ''),
    demoUrl: String(row.demo_url || ''),
    score: Number(row.score || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

apiV1Routes.get('/v1/projects', (req: ApiV1Request, res) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.max(
    1,
    Math.min(100, Number.parseInt(String(req.query.limit || '20'), 10) || 20),
  );
  const offset = (page - 1) * limit;
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
  const owner = typeof req.query.owner === 'string' ? req.query.owner.trim() : '';

  const where: string[] = [];
  const params: Array<string | number> = [];

  if (search) {
    where.push(
      '(LOWER(title) LIKE ? OR LOWER(tagline) LIKE ? OR LOWER(description) LIKE ? OR LOWER(tech_stack_json) LIKE ?)',
    );
    const pat = `%${search}%`;
    params.push(pat, pat, pat, pat);
  }
  if (category) {
    where.push('LOWER(category) = ?');
    params.push(category);
  }
  if (status) {
    where.push('LOWER(status) = ?');
    params.push(status);
  }
  if (owner) {
    where.push('owner_uid = ?');
    params.push(owner);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = sqlite
    .prepare(`SELECT COUNT(*) AS c FROM projects ${whereSql}`)
    .get(...params) as { c: number };
  const rows = sqlite
    .prepare(
      `SELECT * FROM projects ${whereSql}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Record<string, any>[];

  return res.json({
    projects: rows.map(mapProjectRow),
    pagination: {
      page,
      limit,
      total: totalRow.c,
      totalPages: Math.max(1, Math.ceil(totalRow.c / limit)),
    },
  });
});

apiV1Routes.get('/v1/projects/:id', (req: ApiV1Request, res) => {
  const id = String(req.params.id || '').trim();
  const row = sqlite.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) {
    return res.status(404).json({ error: 'Project not found.' });
  }
  return res.json({ project: mapProjectRow(row) });
});

const createProjectSchema = z.object({
  title: z.string().trim().min(2).max(100),
  tagline: z.string().trim().min(4).max(180),
  description: z.string().trim().min(10).max(10000),
  techStack: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  category: z.string().trim().min(2).max(60).default(ALL_CATEGORIES[ALL_CATEGORIES.length - 1]),
  status: z.enum(PROJECT_STATUSES).optional().default('In Progress'),
  githubUrl: z.string().trim().max(500).optional().default(''),
  demoUrl: z.string().trim().max(500).optional().default(''),
  communityId: z.string().trim().max(128).nullable().optional().default(null),
});

apiV1Routes.post('/v1/projects', requireWriteScope, (req: ApiV1Request, res) => {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project payload.' });
  }

  const cleanTitle = sanitizePlainText(parsed.data.title, 100);
  const cleanTagline = sanitizePlainText(parsed.data.tagline, 180);
  const cleanDescription = sanitizeRichContent(parsed.data.description, 10000);
  const cleanCategory = sanitizePlainText(parsed.data.category, 60);
  const cleanTech = parsed.data.techStack.map((t) => sanitizePlainText(t, 40)).filter(Boolean);
  const cleanGithub = sanitizeHttpUrl(parsed.data.githubUrl, 500);
  const cleanDemo = sanitizeHttpUrl(parsed.data.demoUrl, 500);

  if (cleanTitle.length < 2 || cleanTagline.length < 4 || !cleanDescription) {
    return res.status(400).json({ error: 'Project fields cannot be empty after sanitization.' });
  }

  const apiKey = req.apiKey!;
  const ownerUid = resolveAuthorAccount(apiKey.authorUid);
  const id = newId('prj');
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO projects (
          id, owner_uid, community_id, title, tagline, description,
          tech_stack_json, category, status, github_url, demo_url,
          screenshots_json, score, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?, ?)`,
      )
      .run(
        id,
        ownerUid,
        parsed.data.communityId || null,
        cleanTitle,
        cleanTagline,
        cleanDescription,
        JSON.stringify(cleanTech),
        cleanCategory,
        parsed.data.status,
        cleanGithub,
        cleanDemo,
        now,
        now,
      );

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: ownerUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'project.create',
      targetType: 'project',
      targetId: id,
      changes: { title: cleanTitle, category: cleanCategory, status: parsed.data.status },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const created = sqlite.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Record<string, any>;
  return res.status(201).json({ project: mapProjectRow(created) });
});

const patchProjectSchema = z.object({
  title: z.string().trim().min(2).max(100).optional(),
  tagline: z.string().trim().min(4).max(180).optional(),
  description: z.string().trim().min(10).max(10000).optional(),
  techStack: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  githubUrl: z.string().trim().max(500).optional(),
  demoUrl: z.string().trim().max(500).optional(),
});

apiV1Routes.patch('/v1/projects/:id', requireWriteScope, (req: ApiV1Request, res) => {
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Project not found.' });
  }

  const parsed = patchProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project update.' });
  }

  const nextTitle =
    parsed.data.title !== undefined ? sanitizePlainText(parsed.data.title, 100) : String(existing.title);
  const nextTagline =
    parsed.data.tagline !== undefined
      ? sanitizePlainText(parsed.data.tagline, 180)
      : String(existing.tagline);
  const nextDescription =
    parsed.data.description !== undefined
      ? sanitizeRichContent(parsed.data.description, 10000)
      : String(existing.description);
  const nextCategory =
    parsed.data.category !== undefined
      ? sanitizePlainText(parsed.data.category, 60)
      : String(existing.category);
  const nextStatus = parsed.data.status ?? String(existing.status);
  const nextTech =
    parsed.data.techStack !== undefined
      ? parsed.data.techStack.map((t) => sanitizePlainText(t, 40)).filter(Boolean)
      : safeJsonParse<string[]>(existing.tech_stack_json, []);
  const nextGithub =
    parsed.data.githubUrl !== undefined
      ? sanitizeHttpUrl(parsed.data.githubUrl, 500)
      : String(existing.github_url || '');
  const nextDemo =
    parsed.data.demoUrl !== undefined
      ? sanitizeHttpUrl(parsed.data.demoUrl, 500)
      : String(existing.demo_url || '');

  const now = new Date().toISOString();
  const apiKey = req.apiKey!;

  withTransaction(() => {
    sqlite
      .prepare(
        `UPDATE projects
         SET title = ?, tagline = ?, description = ?, tech_stack_json = ?,
             category = ?, status = ?, github_url = ?, demo_url = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextTitle,
        nextTagline,
        nextDescription,
        JSON.stringify(nextTech),
        nextCategory,
        nextStatus,
        nextGithub,
        nextDemo,
        now,
        id,
      );

    recordApiAuditLog({
      apiKeyId: apiKey.id,
      apiKeyName: apiKey.name,
      actorUid: apiKey.authorUid,
      method: req.method,
      path: req.originalUrl || req.path,
      action: 'project.update',
      targetType: 'project',
      targetId: id,
      changes: { title: nextTitle, status: nextStatus },
      ipAddress: req.clientIp || getClientIp(req),
    });
  });

  const updated = sqlite.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Record<string, any>;
  return res.json({ project: mapProjectRow(updated) });
});
