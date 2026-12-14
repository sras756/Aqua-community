import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { optionalAuth, requireAuth, requireOnboarded, type AuthRequest } from '../auth.ts';
import { safeJsonParse, sqlite, UPLOADS_DIR, withTransaction } from '../db.ts';
import { evaluateAchievements } from '../achievements.ts';
import {
  createNotification,
  getMembership,
  mapCommentRow,
  mapCommunityRow,
  mapPostRow,
  mapProjectRow,
  mapUserRow,
  mapWatchlistRow,
  newId,
  notifyMentions,
} from '../helpers.ts';
import { fetchSafeLinkPreview } from '../ssrf.ts';
import { chargeUserFeeTx, PaymentError, verifyAndBindTransactionTx } from './paymentRoutes.ts';
import {
  createCommentSchema,
  createPostSchema,
  projectSchema,
  reactionSchema,
  reportSchema,
  supportTicketSchema,
  updateCommentSchema,
  updatePostSchema,
  voteSchema,
  watchlistEntrySchema,
} from '../../src/shared/validators.ts';
import type { PaymentTransactionRecord, PollPayload } from '../../src/shared/types.ts';

export const socialRoutes = Router();

const POST_SELECT = `
  SELECT p.*, c.slug as community_slug, c.name as community_name, c.division as community_division, c.category as community_category,
         u.username as author_username, u.display_name as author_display_name, u.avatar_url as author_avatar_url
  FROM posts p
  JOIN communities c ON c.id = p.community_id
  JOIN users u ON u.uid = p.author_uid
`;

socialRoutes.get('/feed', optionalAuth, (req: AuthRequest, res) => {
  const viewerUid = req.currentUser?.uid;
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'hot';
  const division = typeof req.query.division === 'string' ? req.query.division : '';
  const communitySlug = typeof req.query.community === 'string' ? req.query.community.toLowerCase() : '';
  const mode = typeof req.query.mode === 'string' ? req.query.mode : 'auto';
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const conditions = [
    "p.approval_status = 'approved'",
    'p.is_deleted = 0',
    "(c.visibility != 'private' OR EXISTS (SELECT 1 FROM memberships m2 WHERE m2.community_id = c.id AND m2.user_uid = ? AND m2.status = 'active'))",
  ];
  const params: (string | number)[] = [viewerUid || ''];

  if (viewerUid) {
    conditions.push('NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_uid = ? AND b.blocked_uid = p.author_uid)');
    params.push(viewerUid);
  }

  if (communitySlug) {
    conditions.push('c.slug = ?');
    params.push(communitySlug);
  }
  if (division === 'entertainment' || division === 'technology') {
    conditions.push('c.division = ?');
    params.push(division);
  }

  if (mode === 'personal' && viewerUid && !communitySlug) {
    conditions.push(
      `(EXISTS (SELECT 1 FROM memberships m WHERE m.community_id = p.community_id AND m.user_uid = ? AND m.status = 'active')
        OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_uid = ? AND f.following_uid = p.author_uid))`,
    );
    params.push(viewerUid, viewerUid);
  }

  let orderSql = 'p.is_pinned DESC, (p.score + p.comment_count * 0.5) DESC, p.created_at DESC';
  if (sort === 'new') orderSql = 'p.is_pinned DESC, p.created_at DESC';
  if (sort === 'top') orderSql = 'p.is_pinned DESC, p.score DESC, p.created_at DESC';

  const rows = sqlite
    .prepare(`${POST_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as Record<string, any>[];

  const activeAnnouncements = sqlite
    .prepare('SELECT id, author_uid as authorUid, title, body, is_active as isActive, created_at as createdAt FROM announcements WHERE is_active = 1 ORDER BY created_at DESC LIMIT 3')
    .all();

  res.json({
    posts: rows.map((r) => mapPostRow(r, viewerUid)),
    announcements: activeAnnouncements,
  });
});

socialRoutes.get('/explore', optionalAuth, (req: AuthRequest, res) => {
  const viewerUid = req.currentUser?.uid;
  const division = typeof req.query.division === 'string' ? req.query.division : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';

  const comConditions = ["c.visibility != 'private'"];
  const comParams: string[] = [];
  if (division === 'entertainment' || division === 'technology') {
    comConditions.push('c.division = ?');
    comParams.push(division);
  }
  if (category) {
    comConditions.push('c.category = ?');
    comParams.push(category);
  }

  const trendingCommunities = sqlite
    .prepare(
      `SELECT * FROM communities c WHERE ${comConditions.join(' AND ')}
       ORDER BY c.member_count DESC, c.post_count DESC LIMIT 12`,
    )
    .all(...comParams) as Record<string, any>[];

  const postConditions = ["p.approval_status = 'approved'", 'p.is_deleted = 0', "c.visibility != 'private'"];
  const postParams: string[] = [];
  if (division === 'entertainment' || division === 'technology') {
    postConditions.push('c.division = ?');
    postParams.push(division);
  }
  if (category) {
    postConditions.push('c.category = ?');
    postParams.push(category);
  }

  const risingPosts = sqlite
    .prepare(
      `${POST_SELECT} WHERE ${postConditions.join(' AND ')}
       ORDER BY (p.score + p.comment_count) DESC, p.created_at DESC LIMIT 12`,
    )
    .all(...postParams) as Record<string, any>[];

  const showcaseHighlights = sqlite
    .prepare(
      `SELECT pr.*, u.username as owner_username, u.display_name as owner_display_name, u.avatar_url as owner_avatar_url,
              c.slug as community_slug
       FROM projects pr
       JOIN users u ON u.uid = pr.owner_uid
       LEFT JOIN communities c ON c.id = pr.community_id
       ORDER BY pr.score DESC, pr.created_at DESC LIMIT 6`,
    )
    .all() as Record<string, any>[];

  res.json({
    trendingCommunities: trendingCommunities.map((c) => mapCommunityRow(c, viewerUid)),
    risingPosts: risingPosts.map((p) => mapPostRow(p, viewerUid)),
    showcaseHighlights: showcaseHighlights.map((p) => mapProjectRow(p, viewerUid)),
  });
});

socialRoutes.get('/search', optionalAuth, (req: AuthRequest, res) => {
  const viewerUid = req.currentUser?.uid;
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  if (!q) {
    return res.json({ posts: [], communities: [], users: [], projects: [] });
  }
  const like = `%${q}%`;

  const posts = sqlite
    .prepare(
      `${POST_SELECT}
       WHERE p.approval_status = 'approved' AND p.is_deleted = 0 AND c.visibility != 'private'
         AND (LOWER(p.title) LIKE ? OR LOWER(p.body) LIKE ? OR LOWER(p.flair) LIKE ?)
       ORDER BY p.score DESC, p.created_at DESC LIMIT 30`,
    )
    .all(like, like, like) as Record<string, any>[];

  const communities = sqlite
    .prepare(
      `SELECT * FROM communities
       WHERE visibility != 'private'
         AND (LOWER(name) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(description) LIKE ? OR LOWER(category) LIKE ?)
       ORDER BY member_count DESC LIMIT 30`,
    )
    .all(like, like, like, like) as Record<string, any>[];

  const users = sqlite
    .prepare(
      `SELECT * FROM users
       WHERE username IS NOT NULL AND is_suspended = 0
         AND (LOWER(username) LIKE ? OR LOWER(display_name) LIKE ? OR LOWER(bio) LIKE ?)
       ORDER BY reputation DESC LIMIT 30`,
    )
    .all(like, like, like) as Record<string, any>[];

  const projects = sqlite
    .prepare(
      `SELECT pr.*, u.username as owner_username, u.display_name as owner_display_name, u.avatar_url as owner_avatar_url,
              c.slug as community_slug
       FROM projects pr
       JOIN users u ON u.uid = pr.owner_uid
       LEFT JOIN communities c ON c.id = pr.community_id
       WHERE LOWER(pr.title) LIKE ? OR LOWER(pr.tagline) LIKE ? OR LOWER(pr.tech_stack_json) LIKE ?
       ORDER BY pr.score DESC, pr.created_at DESC LIMIT 30`,
    )
    .all(like, like, like) as Record<string, any>[];

  res.json({
    posts: posts.map((p) => mapPostRow(p, viewerUid)),
    communities: communities.map((c) => mapCommunityRow(c, viewerUid)),
    users: users.map((u) => mapUserRow(u, viewerUid)),
    projects: projects.map((pr) => mapProjectRow(pr, viewerUid)),
  });
});

socialRoutes.post('/link-preview', requireAuth, async (req: AuthRequest, res) => {
  const { url } = req.body as { url?: string };
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'URL is required' });
  }
  try {
    const preview = await fetchSafeLinkPreview(url.trim());
    return res.json({ preview });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Unable to preview URL' });
  }
});

const ALLOWED_UPLOAD_MIMES = new Map<string, string>([
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/pjpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
  ['video/mp4', '.mp4'],
  ['video/webm', '.webm'],
]);

socialRoutes.post(
  '/uploads',
  requireAuth,
  express.raw({ type: ['image/*', 'video/mp4', 'video/webm'], limit: '10mb' }),
  (req: AuthRequest, res) => {
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_UPLOAD_MIMES.get(mime);
    if (!ext) {
      return res.status(400).json({ error: 'Unsupported media type. Allowed: JPEG, PNG, WebP, GIF, MP4, WebM.' });
    }
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || buf.length === 0 || buf.length > 10 * 1024 * 1024) {
      return res.status(400).json({ error: 'Invalid upload size (max 10MB).' });
    }

    const id = newId('med');
    const storageName = `${id}${ext}`;
    const resolved = path.resolve(UPLOADS_DIR, storageName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ error: 'Invalid storage path' });
    }

    fs.writeFileSync(resolved, buf);
    const originalName = String(req.headers['x-file-name'] || `upload${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    sqlite
      .prepare(
        `INSERT INTO uploads (id, owner_uid, filename, mime_type, size_bytes, storage_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, req.currentUser!.uid, originalName, mime, buf.length, storageName, new Date().toISOString());

    res.status(201).json({
      id,
      url: `/api/uploads/${id}`,
      mimeType: mime,
      sizeBytes: buf.length,
      name: originalName,
    });
  },
);

socialRoutes.get('/uploads/:id', (req, res) => {
  const id = String(req.params.id || '');
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    return res.status(400).json({ error: 'Invalid media ID' });
  }
  const row = sqlite.prepare('SELECT mime_type, storage_name FROM uploads WHERE id = ?').get(id) as
    | { mime_type: string; storage_name: string }
    | undefined;
  if (!row) return res.status(404).json({ error: 'Media not found' });

  const resolved = path.resolve(UPLOADS_DIR, row.storage_name);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'Media file missing' });
  }

  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  fs.createReadStream(resolved).pipe(res);
});

socialRoutes.post('/posts', requireAuth, requireOnboarded, async (req: AuthRequest, res) => {
  const parsed = createPostSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid post payload' });
  }

  const d = parsed.data;
  const uid = req.currentUser!.uid;
  const com = sqlite.prepare('SELECT * FROM communities WHERE id = ?').get(d.communityId) as
    | Record<string, any>
    | undefined;
  if (!com) return res.status(404).json({ error: 'Community not found' });

  const membership = getMembership(com.id, uid);
  if (membership?.status === 'banned' || membership?.status === 'muted') {
    return res.status(403).json({ error: `You are currently ${membership.status} in c/${com.slug}.` });
  }
  if (
    (com.visibility === 'private' || com.visibility === 'restricted') &&
    (!membership || membership.status !== 'active') &&
    req.currentUser!.role !== 'admin'
  ) {
    return res.status(403).json({ error: `Join c/${com.slug} to post in this community.` });
  }

  let linkPreview = null;
  if (d.linkUrl) {
    try {
      linkPreview = await fetchSafeLinkPreview(d.linkUrl);
    } catch {
      linkPreview = {
        url: d.linkUrl,
        title: d.linkUrl,
        description: '',
        siteName: new URL(d.linkUrl).hostname,
      };
    }
  }

  let pollPayload: PollPayload | null = null;
  if (d.postType === 'poll' && d.poll) {
    const expiresAt = new Date(Date.now() + d.poll.durationHours * 3600 * 1000).toISOString();
    pollPayload = {
      options: d.poll.options.map((label, idx) => ({
        id: `opt_${idx}_${crypto.randomBytes(3).toString('hex')}`,
        label,
        votes: 0,
      })),
      expiresAt,
      totalVotes: 0,
    };
  }

  let devlogData: Record<string, unknown> | null = null;
  if (d.devlog) {
    let projectTitle: string | undefined;
    if (d.devlog.projectId) {
      const proj = sqlite
        .prepare('SELECT title FROM projects WHERE id = ?')
        .get(d.devlog.projectId) as { title: string } | undefined;
      projectTitle = proj?.title;
    }
    devlogData = { ...d.devlog, ...(projectTitle ? { projectTitle } : {}) };
  }

  const approvalStatus =
    com.post_approval_required &&
    membership?.role !== 'owner' &&
    membership?.role !== 'moderator' &&
    req.currentUser!.role !== 'admin'
      ? 'pending'
      : 'approved';

  const id = newId('pst');
  const now = new Date().toISOString();
  const postTier = d.postTier || 'standard';

  let txRecord: PaymentTransactionRecord;
  try {
    txRecord = withTransaction(() => {
      const tx = d.paymentTransactionId
        ? verifyAndBindTransactionTx({
            transactionId: d.paymentTransactionId,
            userUid: uid,
            purpose: 'post_publish_fee',
            tier: postTier,
            targetId: id,
          })
        : chargeUserFeeTx({
            userUid: uid,
            purpose: 'post_publish_fee',
            tier: postTier,
            targetId: id,
            description: `Post Publishing Fee: ${d.title.slice(0, 80)}`,
            paymentMethodId: d.paymentMethodId,
            googlePayReceipt: d.googlePayReceipt,
          });

      sqlite
        .prepare(
          `INSERT INTO posts (
            id, community_id, author_uid, post_type, title, body, flair,
            is_spoiler, is_pinned, is_locked, approval_status, media_urls_json,
            link_url, link_preview_json, code_snippet_json, poll_json,
            vibe_prompt_json, devlog_json, drive_attachment_json,
            post_tier, fee_paid_cents, payment_transaction_id,
            score, upvotes, downvotes, comment_count, reactions_json,
            is_deleted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, 0, '{"helpful":0,"insightful":0,"fire":0,"heart":0}', 0, ?, ?)`,
        )
        .run(
          id,
          com.id,
          uid,
          d.postType,
          d.title,
          d.body,
          d.flair,
          d.isSpoiler ? 1 : 0,
          postTier === 'pinned' ? 1 : 0,
          approvalStatus,
          JSON.stringify(d.mediaUrls),
          d.linkUrl || '',
          linkPreview ? JSON.stringify(linkPreview) : null,
          d.codeSnippet ? JSON.stringify(d.codeSnippet) : null,
          pollPayload ? JSON.stringify(pollPayload) : null,
          d.vibePrompt ? JSON.stringify(d.vibePrompt) : null,
          devlogData ? JSON.stringify(devlogData) : null,
          d.driveAttachment ? JSON.stringify(d.driveAttachment) : null,
          postTier,
          tx.amountCents,
          tx.id,
          now,
          now,
        );

      sqlite
        .prepare("INSERT INTO votes (target_type, target_id, user_uid, value, created_at) VALUES ('post', ?, ?, 1, ?)")
        .run(id, uid, now);

      if (approvalStatus === 'approved') {
        sqlite
          .prepare('UPDATE communities SET post_count = post_count + 1, updated_at = ? WHERE id = ?')
          .run(now, com.id);
      }

      return tx;
    });
  } catch (err: any) {
    if (err instanceof PaymentError) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(500).json({ error: err?.message || 'Unable to publish post.' });
  }

  evaluateAchievements(uid);
  notifyMentions({
    text: `${d.title}\n${d.body}`,
    actorUid: uid,
    actorUsername: req.currentUser!.username!,
    link: `/c/${com.slug}/post/${id}`,
    contextTitle: d.title,
  });

  const row = sqlite.prepare(`${POST_SELECT} WHERE p.id = ?`).get(id) as Record<string, any>;
  res.status(201).json({ post: mapPostRow(row, uid), transaction: txRecord });
});

socialRoutes.get('/posts/:postId', optionalAuth, (req: AuthRequest, res) => {
  const viewerUid = req.currentUser?.uid;
  const row = sqlite.prepare(`${POST_SELECT} WHERE p.id = ?`).get(req.params.postId) as
    | Record<string, any>
    | undefined;
  if (!row) return res.status(404).json({ error: 'Post not found' });

  const com = sqlite.prepare('SELECT * FROM communities WHERE id = ?').get(row.community_id) as Record<
    string,
    any
  >;
  const membership = getMembership(com.id, viewerUid);
  if (
    com.visibility === 'private' &&
    req.currentUser?.role !== 'admin' &&
    (!membership || membership.status !== 'active')
  ) {
    return res.status(403).json({ error: 'Private community post' });
  }

  const sort = typeof req.query.commentSort === 'string' ? req.query.commentSort : 'best';
  let commentOrder = 'c.score DESC, c.created_at ASC';
  if (sort === 'new') commentOrder = 'c.created_at DESC';
  if (sort === 'old') commentOrder = 'c.created_at ASC';

  const commentRows = sqlite
    .prepare(
      `SELECT c.*, u.username as author_username, u.display_name as author_display_name, u.avatar_url as author_avatar_url
       FROM comments c
       LEFT JOIN users u ON u.uid = c.author_uid
       WHERE c.post_id = ?
       ORDER BY ${commentOrder}`,
    )
    .all(row.id) as Record<string, any>[];

  res.json({
    post: mapPostRow(row, viewerUid),
    community: mapCommunityRow(com, viewerUid),
    comments: commentRows.map((c) => mapCommentRow(c, viewerUid)),
  });
});

socialRoutes.patch('/posts/:postId', requireAuth, (req: AuthRequest, res) => {
  const post = sqlite.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.postId) as
    | Record<string, any>
    | undefined;
  if (!post || post.is_deleted) return res.status(404).json({ error: 'Post not found' });
  if (post.author_uid !== req.currentUser!.uid && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'You can only edit your own posts.' });
  }

  const parsed = updatePostSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update' });
  }

  const now = new Date().toISOString();
  sqlite
    .prepare(
      'UPDATE posts SET title = ?, body = ?, is_spoiler = ?, flair = ?, edited_at = ?, updated_at = ? WHERE id = ?',
    )
    .run(
      parsed.data.title,
      parsed.data.body,
      parsed.data.isSpoiler ? 1 : 0,
      parsed.data.flair,
      now,
      now,
      post.id,
    );

  const row = sqlite.prepare(`${POST_SELECT} WHERE p.id = ?`).get(post.id) as Record<string, any>;
  res.json({ post: mapPostRow(row, req.currentUser!.uid) });
});

socialRoutes.delete('/posts/:postId', requireAuth, (req: AuthRequest, res) => {
  const post = sqlite.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.postId) as
    | Record<string, any>
    | undefined;
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const membership = getMembership(post.community_id, req.currentUser!.uid);
  const isMod = membership?.status === 'active' && (membership.role === 'owner' || membership.role === 'moderator');
  if (post.author_uid !== req.currentUser!.uid && !isMod && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const now = new Date().toISOString();
  withTransaction(() => {
    sqlite.prepare('UPDATE posts SET is_deleted = 1, updated_at = ? WHERE id = ?').run(now, post.id);
    if (post.approval_status === 'approved' && !post.is_deleted) {
      sqlite
        .prepare('UPDATE communities SET post_count = MAX(0, post_count - 1) WHERE id = ?')
        .run(post.community_id);
    }
  });

  res.json({ deleted: true });
});

socialRoutes.post('/votes', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const parsed = voteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid vote request' });
  }

  const { targetType, targetId, value } = parsed.data;
  const uid = req.currentUser!.uid;
  const now = new Date().toISOString();

  let targetTable = 'posts';
  let authorCol = 'author_uid';
  if (targetType === 'comment') targetTable = 'comments';
  if (targetType === 'project') {
    targetTable = 'projects';
    authorCol = 'owner_uid';
  }

  const target = sqlite.prepare(`SELECT id, ${authorCol} as authorUid, score FROM ${targetTable} WHERE id = ?`).get(
    targetId,
  ) as { id: string; authorUid: string; score: number } | undefined;

  if (!target) return res.status(404).json({ error: 'Target not found' });

  const existing = sqlite
    .prepare('SELECT value FROM votes WHERE target_type = ? AND target_id = ? AND user_uid = ?')
    .get(targetType, targetId, uid) as { value: number } | undefined;

  const oldValue = existing?.value ?? 0;
  const delta = value - oldValue;

  withTransaction(() => {
    if (value === 0) {
      sqlite
        .prepare('DELETE FROM votes WHERE target_type = ? AND target_id = ? AND user_uid = ?')
        .run(targetType, targetId, uid);
    } else {
      sqlite
        .prepare(
          `INSERT INTO votes (target_type, target_id, user_uid, value, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(target_type, target_id, user_uid) DO UPDATE SET value = excluded.value`,
        )
        .run(targetType, targetId, uid, value, now);
    }

    if (delta !== 0) {
      sqlite
        .prepare(`UPDATE ${targetTable} SET score = score + ? WHERE id = ?`)
        .run(delta, targetId);

      if (targetType === 'post') {
        const upDelta = (value === 1 ? 1 : 0) - (oldValue === 1 ? 1 : 0);
        const downDelta = (value === -1 ? 1 : 0) - (oldValue === -1 ? 1 : 0);
        sqlite
          .prepare('UPDATE posts SET upvotes = upvotes + ?, downvotes = downvotes + ? WHERE id = ?')
          .run(upDelta, downDelta, targetId);
      }

      if (target.authorUid && target.authorUid !== uid && target.authorUid !== 'deleted') {
        sqlite
          .prepare('UPDATE users SET reputation = reputation + ? WHERE uid = ?')
          .run(delta, target.authorUid);
      }
    }
  });

  if (target.authorUid && target.authorUid !== uid && value === 1 && oldValue !== 1) {
    evaluateAchievements(target.authorUid);
    if (target.score + delta === 5 || target.score + delta === 25) {
      createNotification({
        userUid: target.authorUid,
        type: 'vote',
        actorUid: uid,
        title: `Your ${targetType} reached ${target.score + delta} score`,
        body: 'Community members are finding your contribution valuable.',
        link: targetType === 'post' ? `/post/${targetId}` : targetType === 'project' ? '/explore' : '/',
      });
    }
  }

  const updated = sqlite.prepare(`SELECT score FROM ${targetTable} WHERE id = ?`).get(targetId) as {
    score: number;
  };
  res.json({ score: updated.score, userVote: value });
});

socialRoutes.post('/posts/:postId/poll-vote', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const { optionId } = req.body as { optionId?: string };
  if (!optionId) return res.status(400).json({ error: 'Option ID required' });

  const post = sqlite.prepare('SELECT id, poll_json FROM posts WHERE id = ? AND is_deleted = 0').get(req.params.postId) as
    | { id: string; poll_json: string | null }
    | undefined;
  if (!post || !post.poll_json) return res.status(404).json({ error: 'Poll not found' });

  const poll = safeJsonParse<PollPayload | null>(post.poll_json, null);
  if (!poll) return res.status(400).json({ error: 'Invalid poll data' });

  if (new Date(poll.expiresAt).getTime() < Date.now()) {
    return res.status(400).json({ error: 'This poll has closed.' });
  }
  const opt = poll.options.find((o) => o.id === optionId);
  if (!opt) return res.status(400).json({ error: 'Invalid poll option' });

  const uid = req.currentUser!.uid;
  const existing = sqlite
    .prepare('SELECT option_id FROM poll_votes WHERE post_id = ? AND user_uid = ?')
    .get(post.id, uid) as { option_id: string } | undefined;

  if (existing) {
    return res.status(409).json({ error: 'You have already voted in this poll.' });
  }

  opt.votes += 1;
  poll.totalVotes += 1;

  withTransaction(() => {
    sqlite
      .prepare('INSERT INTO poll_votes (post_id, user_uid, option_id, created_at) VALUES (?, ?, ?, ?)')
      .run(post.id, uid, optionId, new Date().toISOString());
    sqlite
      .prepare('UPDATE posts SET poll_json = ? WHERE id = ?')
      .run(JSON.stringify(poll), post.id);
  });

  res.json({ poll: { ...poll, userVoteOptionId: optionId } });
});

socialRoutes.post('/posts/:postId/react', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const parsed = reactionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid reaction' });

  const post = sqlite.prepare('SELECT id, reactions_json FROM posts WHERE id = ? AND is_deleted = 0').get(req.params.postId) as
    | { id: string; reactions_json: string }
    | undefined;
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const uid = req.currentUser!.uid;
  const reactions = safeJsonParse<Record<string, number>>(post.reactions_json, {
    helpful: 0,
    insightful: 0,
    fire: 0,
    heart: 0,
  });

  const existing = sqlite
    .prepare('SELECT reaction FROM post_reactions WHERE post_id = ? AND user_uid = ?')
    .get(post.id, uid) as { reaction: string } | undefined;

  let nextReaction: string | null = parsed.data.reaction;

  withTransaction(() => {
    if (existing?.reaction === parsed.data.reaction) {
      sqlite.prepare('DELETE FROM post_reactions WHERE post_id = ? AND user_uid = ?').run(post.id, uid);
      reactions[existing.reaction] = Math.max(0, (reactions[existing.reaction] || 0) - 1);
      nextReaction = null;
    } else {
      if (existing) {
        reactions[existing.reaction] = Math.max(0, (reactions[existing.reaction] || 0) - 1);
      }
      reactions[parsed.data.reaction] = (reactions[parsed.data.reaction] || 0) + 1;
      sqlite
        .prepare(
          `INSERT INTO post_reactions (post_id, user_uid, reaction, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(post_id, user_uid) DO UPDATE SET reaction = excluded.reaction`,
        )
        .run(post.id, uid, parsed.data.reaction, new Date().toISOString());
    }
    sqlite.prepare('UPDATE posts SET reactions_json = ? WHERE id = ?').run(JSON.stringify(reactions), post.id);
  });

  res.json({ reactions, userReaction: nextReaction });
});

socialRoutes.post('/bookmarks/:postId', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const postId = req.params.postId;
  const exists = sqlite.prepare('SELECT 1 FROM posts WHERE id = ?').get(postId);
  if (!exists) return res.status(404).json({ error: 'Post not found' });

  const saved = sqlite
    .prepare('SELECT 1 FROM bookmarks WHERE user_uid = ? AND post_id = ?')
    .get(uid, postId);
  if (saved) {
    sqlite.prepare('DELETE FROM bookmarks WHERE user_uid = ? AND post_id = ?').run(uid, postId);
    return res.json({ bookmarked: false });
  }

  sqlite
    .prepare('INSERT INTO bookmarks (user_uid, post_id, created_at) VALUES (?, ?, ?)')
    .run(uid, postId, new Date().toISOString());
  return res.json({ bookmarked: true });
});

socialRoutes.get('/bookmarks', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const rows = sqlite
    .prepare(
      `${POST_SELECT}
       JOIN bookmarks b ON b.post_id = p.id
       WHERE b.user_uid = ? AND p.is_deleted = 0
       ORDER BY b.created_at DESC`,
    )
    .all(uid) as Record<string, any>[];

  res.json({ posts: rows.map((r) => mapPostRow(r, uid)) });
});

socialRoutes.post('/comments', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const parsed = createCommentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid comment' });
  }

  const d = parsed.data;
  const uid = req.currentUser!.uid;
  const post = sqlite
    .prepare(
      `SELECT p.*, c.slug as community_slug
       FROM posts p JOIN communities c ON c.id = p.community_id
       WHERE p.id = ? AND p.is_deleted = 0`,
    )
    .get(d.postId) as Record<string, any> | undefined;
  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.is_locked) return res.status(403).json({ error: 'This thread is locked.' });

  const membership = getMembership(post.community_id, uid);
  if (membership?.status === 'banned' || membership?.status === 'muted') {
    return res.status(403).json({ error: `You are ${membership.status} in this community.` });
  }

  let depth = 0;
  let rootCommentId: string | null = null;
  let parentAuthorUid: string | null = null;

  if (d.parentId) {
    const parent = sqlite
      .prepare('SELECT id, author_uid, root_comment_id, depth FROM comments WHERE id = ? AND post_id = ?')
      .get(d.parentId, post.id) as
      | { id: string; author_uid: string; root_comment_id: string | null; depth: number }
      | undefined;
    if (!parent) return res.status(404).json({ error: 'Parent comment not found' });
    depth = parent.depth + 1;
    rootCommentId = parent.root_comment_id || parent.id;
    parentAuthorUid = parent.author_uid;
  }

  const id = newId('cmt');
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO comments (id, post_id, author_uid, parent_id, root_comment_id, depth, body, score, reply_count, is_deleted, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?)`,
      )
      .run(id, post.id, uid, d.parentId || null, rootCommentId, depth, d.body, now);

    sqlite
      .prepare("INSERT INTO votes (target_type, target_id, user_uid, value, created_at) VALUES ('comment', ?, ?, 1, ?)")
      .run(id, uid, now);

    sqlite
      .prepare('UPDATE posts SET comment_count = comment_count + 1, updated_at = ? WHERE id = ?')
      .run(now, post.id);

    if (d.parentId) {
      sqlite
        .prepare('UPDATE comments SET reply_count = reply_count + 1 WHERE id = ?')
        .run(d.parentId);
    }
  });

  const link = `/c/${post.community_slug}/post/${post.id}`;
  if (parentAuthorUid && parentAuthorUid !== 'deleted') {
    createNotification({
      userUid: parentAuthorUid,
      type: 'reply',
      actorUid: uid,
      title: `@${req.currentUser!.username} replied to your comment`,
      body: d.body.slice(0, 120),
      link,
    });
  } else if (post.author_uid !== uid) {
    createNotification({
      userUid: post.author_uid,
      type: 'reply',
      actorUid: uid,
      title: `@${req.currentUser!.username} commented on "${post.title.slice(0, 50)}"`,
      body: d.body.slice(0, 120),
      link,
    });
  }

  notifyMentions({
    text: d.body,
    actorUid: uid,
    actorUsername: req.currentUser!.username!,
    link,
    contextTitle: d.body.slice(0, 120),
  });

  const created = sqlite
    .prepare(
      `SELECT c.*, u.username as author_username, u.display_name as author_display_name, u.avatar_url as author_avatar_url
       FROM comments c LEFT JOIN users u ON u.uid = c.author_uid WHERE c.id = ?`,
    )
    .get(id) as Record<string, any>;

  res.status(201).json({ comment: mapCommentRow(created, uid) });
});

socialRoutes.patch('/comments/:commentId', requireAuth, (req: AuthRequest, res) => {
  const cmt = sqlite.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.commentId) as
    | Record<string, any>
    | undefined;
  if (!cmt || cmt.is_deleted) return res.status(404).json({ error: 'Comment not found' });
  if (cmt.author_uid !== req.currentUser!.uid && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'You can only edit your own comments.' });
  }
  const parsed = updateCommentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid comment body' });

  const now = new Date().toISOString();
  sqlite
    .prepare('UPDATE comments SET body = ?, edited_at = ? WHERE id = ?')
    .run(parsed.data.body, now, cmt.id);

  res.json({ body: parsed.data.body, editedAt: now });
});

socialRoutes.delete('/comments/:commentId', requireAuth, (req: AuthRequest, res) => {
  const cmt = sqlite.prepare('SELECT * FROM comments WHERE id = ?').get(req.params.commentId) as
    | Record<string, any>
    | undefined;
  if (!cmt) return res.status(404).json({ error: 'Comment not found' });

  const post = sqlite.prepare('SELECT community_id FROM posts WHERE id = ?').get(cmt.post_id) as
    | { community_id: string }
    | undefined;
  const mem = post ? getMembership(post.community_id, req.currentUser!.uid) : null;
  const isMod = mem?.status === 'active' && (mem.role === 'owner' || mem.role === 'moderator');

  if (cmt.author_uid !== req.currentUser!.uid && !isMod && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  sqlite.prepare("UPDATE comments SET is_deleted = 1, body = '[deleted]' WHERE id = ?").run(cmt.id);
  res.json({ deleted: true });
});

// Watchlists
socialRoutes.get('/watchlists', optionalAuth, (req: AuthRequest, res) => {
  const targetUid = typeof req.query.uid === 'string' ? req.query.uid : req.currentUser?.uid;
  if (!targetUid) return res.json({ items: [] });

  const isOwner = req.currentUser?.uid === targetUid;
  const targetUser = sqlite.prepare('SELECT privacy_json FROM users WHERE uid = ?').get(targetUid) as
    | { privacy_json: string }
    | undefined;
  if (!targetUser) return res.json({ items: [] });

  const privacy = safeJsonParse<{ watchlistVisibility?: string }>(targetUser.privacy_json, {});
  if (!isOwner && privacy.watchlistVisibility === 'private' && req.currentUser?.role !== 'admin') {
    return res.json({ items: [], isPrivate: true });
  }

  const rows = sqlite
    .prepare(
      `SELECT * FROM watchlists
       WHERE user_uid = ? ${isOwner ? '' : "AND visibility = 'public'"}
       ORDER BY is_favourite DESC, updated_at DESC`,
    )
    .all(targetUid) as Record<string, any>[];

  res.json({ items: rows.map(mapWatchlistRow) });
});

socialRoutes.post('/watchlists', requireAuth, (req: AuthRequest, res) => {
  const parsed = watchlistEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid watchlist entry' });
  }
  const d = parsed.data;
  const uid = req.currentUser!.uid;
  const id = newId('wch');
  const now = new Date().toISOString();

  sqlite
    .prepare(
      `INSERT INTO watchlists (
        id, user_uid, media_type, title, cover_url, status, progress,
        total_episodes, rating, notes, is_favourite, visibility, updated_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      uid,
      d.mediaType,
      d.title,
      d.coverUrl || '',
      d.status,
      d.progress,
      d.totalEpisodes ?? null,
      d.rating ?? null,
      d.notes,
      d.isFavourite ? 1 : 0,
      d.visibility,
      now,
      now,
    );

  evaluateAchievements(uid);
  const created = sqlite.prepare('SELECT * FROM watchlists WHERE id = ?').get(id) as Record<string, any>;
  res.status(201).json({ item: mapWatchlistRow(created) });
});

socialRoutes.patch('/watchlists/:id', requireAuth, (req: AuthRequest, res) => {
  const existing = sqlite.prepare('SELECT * FROM watchlists WHERE id = ?').get(req.params.id) as
    | Record<string, any>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Entry not found' });
  if (existing.user_uid !== req.currentUser!.uid) return res.status(403).json({ error: 'Forbidden' });

  const parsed = watchlistEntrySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid watchlist entry' });
  }
  const d = parsed.data;
  const now = new Date().toISOString();

  sqlite
    .prepare(
      `UPDATE watchlists
       SET media_type = ?, title = ?, cover_url = ?, status = ?, progress = ?,
           total_episodes = ?, rating = ?, notes = ?, is_favourite = ?, visibility = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      d.mediaType,
      d.title,
      d.coverUrl || '',
      d.status,
      d.progress,
      d.totalEpisodes ?? null,
      d.rating ?? null,
      d.notes,
      d.isFavourite ? 1 : 0,
      d.visibility,
      now,
      existing.id,
    );

  const updated = sqlite.prepare('SELECT * FROM watchlists WHERE id = ?').get(existing.id) as Record<string, any>;
  res.json({ item: mapWatchlistRow(updated) });
});

socialRoutes.delete('/watchlists/:id', requireAuth, (req: AuthRequest, res) => {
  const existing = sqlite.prepare('SELECT user_uid FROM watchlists WHERE id = ?').get(req.params.id) as
    | { user_uid: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Entry not found' });
  if (existing.user_uid !== req.currentUser!.uid) return res.status(403).json({ error: 'Forbidden' });
  sqlite.prepare('DELETE FROM watchlists WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// Developer Showcase Projects
socialRoutes.get('/projects', optionalAuth, (req: AuthRequest, res) => {
  const ownerUid = typeof req.query.ownerUid === 'string' ? req.query.ownerUid : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const where: string[] = ['1=1'];
  const params: string[] = [];
  if (ownerUid) {
    where.push('pr.owner_uid = ?');
    params.push(ownerUid);
  }
  if (status) {
    where.push('pr.status = ?');
    params.push(status);
  }

  const rows = sqlite
    .prepare(
      `SELECT pr.*, u.username as owner_username, u.display_name as owner_display_name, u.avatar_url as owner_avatar_url,
              c.slug as community_slug
       FROM projects pr
       JOIN users u ON u.uid = pr.owner_uid
       LEFT JOIN communities c ON c.id = pr.community_id
       WHERE ${where.join(' AND ')}
       ORDER BY pr.score DESC, pr.created_at DESC LIMIT 60`,
    )
    .all(...params) as Record<string, any>[];

  res.json({ projects: rows.map((r) => mapProjectRow(r, req.currentUser?.uid)) });
});

socialRoutes.post('/projects', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const parsed = projectSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project' });
  }
  const d = parsed.data;
  const uid = req.currentUser!.uid;
  const id = newId('prj');
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO projects (
          id, owner_uid, community_id, title, tagline, description, tech_stack_json,
          category, status, github_url, demo_url, screenshots_json, drive_attachment_json,
          score, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        id,
        uid,
        d.communityId || null,
        d.title,
        d.tagline,
        d.description,
        JSON.stringify(d.techStack),
        d.category,
        d.status,
        d.githubUrl || '',
        d.demoUrl || '',
        JSON.stringify(d.screenshots),
        d.driveAttachment ? JSON.stringify(d.driveAttachment) : null,
        now,
        now,
      );

    sqlite
      .prepare("INSERT INTO votes (target_type, target_id, user_uid, value, created_at) VALUES ('project', ?, ?, 1, ?)")
      .run(id, uid, now);
  });

  evaluateAchievements(uid);
  const created = sqlite
    .prepare(
      `SELECT pr.*, u.username as owner_username, u.display_name as owner_display_name, u.avatar_url as owner_avatar_url,
              c.slug as community_slug
       FROM projects pr JOIN users u ON u.uid = pr.owner_uid LEFT JOIN communities c ON c.id = pr.community_id
       WHERE pr.id = ?`,
    )
    .get(id) as Record<string, any>;

  res.status(201).json({ project: mapProjectRow(created, uid) });
});

socialRoutes.delete('/projects/:id', requireAuth, (req: AuthRequest, res) => {
  const existing = sqlite.prepare('SELECT owner_uid FROM projects WHERE id = ?').get(req.params.id) as
    | { owner_uid: string }
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Project not found' });
  if (existing.owner_uid !== req.currentUser!.uid && req.currentUser!.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  sqlite.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);
  res.json({ deleted: true });
});

// Reports & Support Tickets
socialRoutes.post('/reports', requireAuth, (req: AuthRequest, res) => {
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report' });
  }
  const d = parsed.data;
  const id = newId('rep');
  sqlite
    .prepare(
      `INSERT INTO reports (id, reporter_uid, target_type, target_id, community_id, reason, details, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    )
    .run(
      id,
      req.currentUser!.uid,
      d.targetType,
      d.targetId,
      d.communityId || null,
      d.reason,
      d.details,
      new Date().toISOString(),
    );
  res.status(201).json({ id, ok: true });
});

socialRoutes.post('/support-tickets', optionalAuth, (req: AuthRequest, res) => {
  const parsed = supportTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid support request' });
  }
  const d = parsed.data;
  const id = newId('sup');
  sqlite
    .prepare(
      `INSERT INTO support_tickets (id, user_uid, email, subject, category, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
    )
    .run(
      id,
      req.currentUser?.uid || null,
      d.email,
      d.subject,
      d.category,
      d.message,
      new Date().toISOString(),
    );
  res.status(201).json({ id, ok: true });
});
