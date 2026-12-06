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
  sanitizePlainText,
  sanitizeRichContent,
  sanitizeTagList,
} from '../services/sanitize.ts';
import { POST_TYPES } from '../../src/shared/taxonomy.ts';

export const apiV1Routes = Router();

apiV1Routes.use('/v1', corsApiV1, preAuthRateLimit, requireApiKey, rateLimitApiV1);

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
