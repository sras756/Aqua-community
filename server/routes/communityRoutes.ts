import { Router } from 'express';
import { optionalAuth, requireAuth, requireOnboarded, type AuthRequest } from '../auth.ts';
import { sqlite, withTransaction } from '../db.ts';
import { evaluateAchievements } from '../achievements.ts';
import {
  createNotification,
  getMembership,
  mapCommunityRow,
  mapPostRow,
  newId,
  recordModLog,
} from '../helpers.ts';
import { createCommunitySchema, updateCommunitySchema } from '../../src/shared/validators.ts';
import { POST_TYPES } from '../../src/shared/taxonomy.ts';

export const communityRoutes = Router();

communityRoutes.get('/communities', optionalAuth, (req: AuthRequest, res) => {
  const division = typeof req.query.division === 'string' ? req.query.division : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'members';

  const whereClauses = ["(visibility != 'private' OR owner_uid = ?)"];
  const params: (string | number)[] = [req.currentUser?.uid || ''];

  if (division === 'entertainment' || division === 'technology') {
    whereClauses.push('division = ?');
    params.push(division);
  }
  if (category) {
    whereClauses.push('category = ?');
    params.push(category);
  }
  if (q) {
    whereClauses.push('(LOWER(name) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(description) LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  let orderSql = 'member_count DESC, created_at DESC';
  if (sort === 'activity') orderSql = 'post_count DESC, updated_at DESC';
  if (sort === 'new') orderSql = 'created_at DESC';

  const rows = sqlite
    .prepare(`SELECT * FROM communities WHERE ${whereClauses.join(' AND ')} ORDER BY ${orderSql} LIMIT 100`)
    .all(...params) as Record<string, any>[];

  res.json({
    communities: rows.map((r) => mapCommunityRow(r, req.currentUser?.uid)),
  });
});

communityRoutes.post('/communities', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const parsed = createCommunitySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid community data' });
  }

  const data = parsed.data;
  const uid = req.currentUser!.uid;
  const existing = sqlite.prepare('SELECT id FROM communities WHERE slug = ?').get(data.slug);
  if (existing) {
    return res.status(409).json({ error: 'A community with this slug already exists.' });
  }

  const now = new Date().toISOString();
  const id = newId('com');

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO communities (
          id, slug, name, division, category, description, icon_url, banner_url,
          rules_json, visibility, join_policy, post_approval_required,
          allowed_post_types_json, owner_uid, member_count, post_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, '', '', '[]', ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
      )
      .run(
        id,
        data.slug,
        data.name,
        data.division,
        data.category,
        data.description,
        data.visibility,
        data.joinPolicy,
        data.postApprovalRequired ? 1 : 0,
        JSON.stringify(POST_TYPES),
        uid,
        now,
        now,
      );

    sqlite
      .prepare(
        `INSERT INTO memberships (community_id, user_uid, role, status, created_at)
         VALUES (?, ?, 'owner', 'active', ?)`,
      )
      .run(id, uid, now);
  });

  evaluateAchievements(uid);
  const created = sqlite.prepare('SELECT * FROM communities WHERE id = ?').get(id) as Record<string, any>;
  res.status(201).json({ community: mapCommunityRow(created, uid) });
});

communityRoutes.get('/communities/:slug', optionalAuth, (req: AuthRequest, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const row = sqlite.prepare('SELECT * FROM communities WHERE slug = ?').get(slug) as
    | Record<string, any>
    | undefined;
  if (!row) {
    return res.status(404).json({ error: 'Community not found' });
  }

  const viewerUid = req.currentUser?.uid;
  const membership = getMembership(row.id, viewerUid);
  if (
    row.visibility === 'private' &&
    req.currentUser?.role !== 'admin' &&
    (!membership || membership.status !== 'active')
  ) {
    return res.status(403).json({
      error: 'This community is private.',
      community: {
        id: row.id,
        slug: row.slug,
        name: row.name,
        division: row.division,
        category: row.category,
        visibility: row.visibility,
        joinPolicy: row.join_policy,
        membershipStatus: membership?.status ?? null,
      },
    });
  }

  const moderators = sqlite
    .prepare(
      `SELECT u.uid, u.username, u.display_name as displayName, u.avatar_url as avatarUrl, m.role
       FROM memberships m
       JOIN users u ON u.uid = m.user_uid
       WHERE m.community_id = ? AND m.status = 'active' AND m.role IN ('owner', 'moderator')
       ORDER BY CASE WHEN m.role = 'owner' THEN 0 ELSE 1 END, m.created_at ASC`,
    )
    .all(row.id);

  res.json({
    community: mapCommunityRow(row, viewerUid),
    moderators,
  });
});

communityRoutes.post('/communities/:slug/join', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const com = sqlite.prepare('SELECT * FROM communities WHERE slug = ?').get(slug) as
    | Record<string, any>
    | undefined;
  if (!com) return res.status(404).json({ error: 'Community not found' });

  const uid = req.currentUser!.uid;
  const existing = getMembership(com.id, uid);
  if (existing?.status === 'banned') {
    return res.status(403).json({ error: 'You are banned from this community.' });
  }
  if (existing?.status === 'active') {
    return res.json({ status: 'active', role: existing.role });
  }

  const nextStatus = com.join_policy === 'approval_required' ? 'pending' : 'active';
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO memberships (community_id, user_uid, role, status, created_at)
         VALUES (?, ?, 'member', ?, ?)
         ON CONFLICT(community_id, user_uid) DO UPDATE SET status = excluded.status`,
      )
      .run(com.id, uid, nextStatus, now);

    if (nextStatus === 'active') {
      sqlite
        .prepare('UPDATE communities SET member_count = member_count + 1, updated_at = ? WHERE id = ?')
        .run(now, com.id);
    }
  });

  if (nextStatus === 'pending') {
    createNotification({
      userUid: com.owner_uid,
      type: 'mod',
      actorUid: uid,
      title: `New join request in c/${com.slug}`,
      body: `@${req.currentUser!.username} requested to join ${com.name}.`,
      link: `/c/${com.slug}/manage`,
    });
  }

  res.json({ status: nextStatus, role: 'member' });
});

communityRoutes.post('/communities/:slug/leave', requireAuth, (req: AuthRequest, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const com = sqlite.prepare('SELECT * FROM communities WHERE slug = ?').get(slug) as
    | Record<string, any>
    | undefined;
  if (!com) return res.status(404).json({ error: 'Community not found' });

  const uid = req.currentUser!.uid;
  if (com.owner_uid === uid) {
    return res.status(400).json({ error: 'Transfer ownership before leaving your community.' });
  }

  const existing = getMembership(com.id, uid);
  if (!existing) return res.json({ left: true });

  withTransaction(() => {
    sqlite
      .prepare('DELETE FROM memberships WHERE community_id = ? AND user_uid = ?')
      .run(com.id, uid);
    if (existing.status === 'active') {
      sqlite
        .prepare(
          'UPDATE communities SET member_count = MAX(0, member_count - 1), updated_at = ? WHERE id = ?',
        )
        .run(new Date().toISOString(), com.id);
    }
  });

  res.json({ left: true });
});

type CommunityModResult =
  | { ok: false; error: number; message: string }
  | { ok: true; com: Record<string, any>; role: string };

function requireCommunityMod(slug: string, uid: string, isGlobalAdmin: boolean): CommunityModResult {
  const com = sqlite.prepare('SELECT * FROM communities WHERE slug = ?').get(slug) as
    | Record<string, any>
    | undefined;
  if (!com) return { ok: false, error: 404, message: 'Community not found' };
  if (isGlobalAdmin) return { ok: true, com, role: 'owner' };
  const mem = getMembership(com.id, uid);
  if (!mem || mem.status !== 'active' || (mem.role !== 'owner' && mem.role !== 'moderator')) {
    return { ok: false, error: 403, message: 'Moderator or Owner permissions required' };
  }
  return { ok: true, com, role: mem.role };
}

communityRoutes.patch('/communities/:slug', requireAuth, (req: AuthRequest, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const check = requireCommunityMod(slug, req.currentUser!.uid, req.currentUser!.role === 'admin');
  if (!check.ok) return res.status(check.error).json({ error: check.message });

  const parsed = updateCommunitySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid community settings' });
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE communities
       SET name = ?, description = ?, icon_url = ?, banner_url = ?,
           welcome_message = ?, flairs_json = ?, is_archived = ?,
           accent_color = ?, member_label = ?, default_sort = ?, layout_density = ?,
           require_flair = ?, posting_guideline = ?, custom_links_json = ?,
           visibility = ?, join_policy = ?, post_approval_required = ?,
           allowed_post_types_json = ?, rules_json = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      d.name,
      d.description,
      d.iconUrl || '',
      d.bannerUrl || '',
      d.welcomeMessage || '',
      JSON.stringify(d.flairs || []),
      d.isArchived ? 1 : 0,
      d.accentColor || '#0284c7',
      d.memberLabel || '',
      d.defaultSort || 'hot',
      d.layoutDensity || 'comfortable',
      d.requireFlair ? 1 : 0,
      d.postingGuideline || '',
      JSON.stringify(d.customLinks || []),
      d.visibility,
      d.joinPolicy,
      d.postApprovalRequired ? 1 : 0,
      JSON.stringify(d.allowedPostTypes),
      JSON.stringify(d.rules),
      now,
      check.com.id,
    );

  recordModLog({
    communityId: check.com.id,
    actorUid: req.currentUser!.uid,
    action: 'update_settings',
    targetType: 'community',
    targetId: check.com.id,
    details: `Updated settings for c/${check.com.slug}`,
  });

  const updated = sqlite.prepare('SELECT * FROM communities WHERE id = ?').get(check.com.id) as Record<
    string,
    any
  >;
  res.json({ community: mapCommunityRow(updated, req.currentUser!.uid) });
});

communityRoutes.get('/communities/:slug/manage', requireAuth, (req: AuthRequest, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const check = requireCommunityMod(slug, req.currentUser!.uid, req.currentUser!.role === 'admin');
  if (!check.ok) return res.status(check.error).json({ error: check.message });

  const pendingPosts = sqlite
    .prepare(
      `SELECT p.*, c.slug as community_slug, c.name as community_name, c.division as community_division, c.category as community_category,
              u.username as author_username, u.display_name as author_display_name, u.avatar_url as author_avatar_url
       FROM posts p
       JOIN communities c ON c.id = p.community_id
       JOIN users u ON u.uid = p.author_uid
       WHERE p.community_id = ? AND p.approval_status = 'pending' AND p.is_deleted = 0
       ORDER BY p.created_at DESC`,
    )
    .all(check.com.id) as Record<string, any>[];

  const members = sqlite
    .prepare(
      `SELECT m.user_uid as uid, m.role, m.status, m.created_at as joinedAt,
              u.username, u.display_name as displayName, u.avatar_url as avatarUrl
       FROM memberships m
       JOIN users u ON u.uid = m.user_uid
       WHERE m.community_id = ?
       ORDER BY CASE WHEN m.role = 'owner' THEN 0 WHEN m.role = 'moderator' THEN 1 ELSE 2 END, m.created_at DESC`,
    )
    .all(check.com.id);

  const reports = sqlite
    .prepare(
      `SELECT r.*, u.username as reporter_username
       FROM reports r
       JOIN users u ON u.uid = r.reporter_uid
       WHERE r.community_id = ?
       ORDER BY r.created_at DESC LIMIT 50`,
    )
    .all(check.com.id);

  const modLogs = sqlite
    .prepare(
      `SELECT l.*, u.username as actor_username
       FROM mod_logs l
       JOIN users u ON u.uid = l.actor_uid
       WHERE l.community_id = ?
       ORDER BY l.created_at DESC LIMIT 50`,
    )
    .all(check.com.id);

  res.json({
    community: mapCommunityRow(check.com, req.currentUser!.uid),
    pendingPosts: pendingPosts.map((p) => mapPostRow(p, req.currentUser!.uid)),
    members,
    reports,
    modLogs,
  });
});

communityRoutes.post('/communities/:slug/mod/posts/:postId', requireAuth, (req: AuthRequest, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const check = requireCommunityMod(slug, req.currentUser!.uid, req.currentUser!.role === 'admin');
  if (!check.ok) return res.status(check.error).json({ error: check.message });

  const { action } = req.body as { action?: string };
  const post = sqlite
    .prepare('SELECT * FROM posts WHERE id = ? AND community_id = ?')
    .get(req.params.postId, check.com.id) as Record<string, any> | undefined;
  if (!post) return res.status(404).json({ error: 'Post not found in this community' });

  const now = new Date().toISOString();
  if (action === 'approve') {
    sqlite
      .prepare("UPDATE posts SET approval_status = 'approved', updated_at = ? WHERE id = ?")
      .run(now, post.id);
    if (post.approval_status !== 'approved') {
      sqlite
        .prepare('UPDATE communities SET post_count = post_count + 1 WHERE id = ?')
        .run(check.com.id);
    }
    createNotification({
      userUid: post.author_uid,
      type: 'mod',
      actorUid: req.currentUser!.uid,
      title: `Post approved in c/${check.com.slug}`,
      body: post.title,
      link: `/c/${check.com.slug}/post/${post.id}`,
    });
  } else if (action === 'remove') {
    sqlite
      .prepare("UPDATE posts SET approval_status = 'removed', updated_at = ? WHERE id = ?")
      .run(now, post.id);
    if (post.approval_status === 'approved') {
      sqlite
        .prepare('UPDATE communities SET post_count = MAX(0, post_count - 1) WHERE id = ?')
        .run(check.com.id);
    }
  } else if (action === 'pin' || action === 'unpin') {
    sqlite
      .prepare('UPDATE posts SET is_pinned = ?, updated_at = ? WHERE id = ?')
      .run(action === 'pin' ? 1 : 0, now, post.id);
  } else if (action === 'lock' || action === 'unlock') {
    sqlite
      .prepare('UPDATE posts SET is_locked = ?, updated_at = ? WHERE id = ?')
      .run(action === 'lock' ? 1 : 0, now, post.id);
  } else {
    return res.status(400).json({ error: 'Unsupported moderation action' });
  }

  recordModLog({
    communityId: check.com.id,
    actorUid: req.currentUser!.uid,
    action: `post_${action}`,
    targetType: 'post',
    targetId: post.id,
    details: `${action} on "${post.title.slice(0, 60)}"`,
  });

  res.json({ ok: true });
});

communityRoutes.post('/communities/:slug/mod/members/:targetUid', requireAuth, (req: AuthRequest, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const check = requireCommunityMod(slug, req.currentUser!.uid, req.currentUser!.role === 'admin');
  if (!check.ok) return res.status(check.error).json({ error: check.message });

  const targetUid = req.params.targetUid;
  const { action } = req.body as { action?: string };
  if (targetUid === check.com.owner_uid && action !== 'transfer_owner') {
    return res.status(400).json({ error: 'Cannot moderate the community owner.' });
  }

  const targetMem = getMembership(check.com.id, targetUid);
  if (!targetMem) return res.status(404).json({ error: 'Member not found' });

  const now = new Date().toISOString();
  if (action === 'approve_join') {
    withTransaction(() => {
      sqlite
        .prepare("UPDATE memberships SET status = 'active' WHERE community_id = ? AND user_uid = ?")
        .run(check.com.id, targetUid);
      if (targetMem.status !== 'active') {
        sqlite
          .prepare('UPDATE communities SET member_count = member_count + 1 WHERE id = ?')
          .run(check.com.id);
      }
    });
    createNotification({
      userUid: targetUid,
      type: 'mod',
      actorUid: req.currentUser!.uid,
      title: `Membership approved in c/${check.com.slug}`,
      body: `You are now a member of ${check.com.name}.`,
      link: `/c/${check.com.slug}`,
    });
  } else if (action === 'ban' || action === 'mute' || action === 'activate') {
    const nextStatus = action === 'ban' ? 'banned' : action === 'mute' ? 'muted' : 'active';
    withTransaction(() => {
      sqlite
        .prepare('UPDATE memberships SET status = ?, role = ? WHERE community_id = ? AND user_uid = ?')
        .run(nextStatus, action === 'ban' ? 'member' : targetMem.role, check.com.id, targetUid);
      if (targetMem.status === 'active' && nextStatus === 'banned') {
        sqlite
          .prepare('UPDATE communities SET member_count = MAX(0, member_count - 1) WHERE id = ?')
          .run(check.com.id);
      } else if (targetMem.status !== 'active' && nextStatus === 'active') {
        sqlite
          .prepare('UPDATE communities SET member_count = member_count + 1 WHERE id = ?')
          .run(check.com.id);
      }
    });
  } else if (action === 'promote_mod' || action === 'demote_mod') {
    if (check.role !== 'owner' && req.currentUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Only the community owner can manage moderators.' });
    }
    sqlite
      .prepare('UPDATE memberships SET role = ? WHERE community_id = ? AND user_uid = ?')
      .run(action === 'promote_mod' ? 'moderator' : 'member', check.com.id, targetUid);
  } else if (action === 'transfer_owner') {
    if (check.role !== 'owner' && req.currentUser!.role !== 'admin') {
      return res.status(403).json({ error: 'Only the owner can transfer ownership.' });
    }
    withTransaction(() => {
      sqlite
        .prepare("UPDATE memberships SET role = 'moderator' WHERE community_id = ? AND user_uid = ?")
        .run(check.com.id, check.com.owner_uid);
      sqlite
        .prepare("UPDATE memberships SET role = 'owner', status = 'active' WHERE community_id = ? AND user_uid = ?")
        .run(check.com.id, targetUid);
      sqlite
        .prepare('UPDATE communities SET owner_uid = ?, updated_at = ? WHERE id = ?')
        .run(targetUid, now, check.com.id);
    });
  } else {
    return res.status(400).json({ error: 'Unsupported member moderation action' });
  }

  recordModLog({
    communityId: check.com.id,
    actorUid: req.currentUser!.uid,
    action: `member_${action}`,
    targetType: 'user',
    targetId: targetUid,
    details: `${action} applied to user ${targetUid}`,
  });

  res.json({ ok: true });
});
