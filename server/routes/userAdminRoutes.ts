import { Router } from 'express';
import {
  adminAuth,
  optionalAuth,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from '../auth.ts';
import { sqlite, withTransaction } from '../db.ts';
import {
  createNotification,
  mapCommentRow,
  mapCommunityRow,
  mapPostRow,
  mapProjectRow,
  mapUserRow,
  mapWatchlistRow,
  newId,
  recordModLog,
} from '../helpers.ts';
import { onboardingSchema, updateProfileSchema } from '../../src/shared/validators.ts';

export const userAdminRoutes = Router();

userAdminRoutes.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  const row = sqlite.prepare('SELECT * FROM users WHERE uid = ?').get(req.currentUser!.uid) as Record<
    string,
    any
  >;
  res.json({ user: mapUserRow(row, req.currentUser!.uid, true) });
});

userAdminRoutes.post('/auth/onboarding', requireAuth, (req: AuthRequest, res) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid username' });
  }

  const uid = req.currentUser!.uid;
  const { username, displayName } = parsed.data;
  const usernameLower = username.toLowerCase();

  const reserved = new Set([
    'admin',
    'administrator',
    'support',
    'system',
    'aqua',
    'aquastudio',
    'moderator',
    'mod',
    'deleted',
    'null',
  ]);
  if (reserved.has(usernameLower)) {
    return res.status(400).json({ error: 'That username is reserved.' });
  }

  const existing = sqlite
    .prepare('SELECT uid FROM users WHERE username_lower = ?')
    .get(usernameLower) as { uid: string } | undefined;
  if (existing && existing.uid !== uid) {
    return res.status(409).json({ error: 'Username is already taken.' });
  }

  sqlite
    .prepare(
      `UPDATE users SET username = ?, username_lower = ?, display_name = ?, updated_at = ? WHERE uid = ?`,
    )
    .run(username, usernameLower, displayName, new Date().toISOString(), uid);

  const updated = sqlite.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as Record<string, any>;
  res.json({ user: mapUserRow(updated, uid, true) });
});

userAdminRoutes.patch('/settings', requireAuth, (req: AuthRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings' });
  }

  const d = parsed.data;
  const uid = req.currentUser!.uid;
  sqlite
    .prepare(
      `UPDATE users
       SET display_name = ?, bio = ?, avatar_url = ?, cover_url = ?, theme = ?,
           social_links_json = ?, privacy_json = ?, notification_prefs_json = ?, updated_at = ?
       WHERE uid = ?`,
    )
    .run(
      d.displayName,
      d.bio,
      d.avatarUrl || '',
      d.coverUrl || '',
      d.theme,
      JSON.stringify(d.socialLinks),
      JSON.stringify(d.privacy),
      JSON.stringify(d.notificationPrefs),
      new Date().toISOString(),
      uid,
    );

  const updated = sqlite.prepare('SELECT * FROM users WHERE uid = ?').get(uid) as Record<string, any>;
  res.json({ user: mapUserRow(updated, uid, true) });
});

userAdminRoutes.get('/settings/export', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const profile = sqlite.prepare('SELECT * FROM users WHERE uid = ?').get(uid);
  const posts = sqlite.prepare('SELECT * FROM posts WHERE author_uid = ?').all(uid);
  const comments = sqlite.prepare('SELECT * FROM comments WHERE author_uid = ?').all(uid);
  const bookmarks = sqlite.prepare('SELECT * FROM bookmarks WHERE user_uid = ?').all(uid);
  const watchlists = sqlite.prepare('SELECT * FROM watchlists WHERE user_uid = ?').all(uid);
  const projects = sqlite.prepare('SELECT * FROM projects WHERE owner_uid = ?').all(uid);
  const memberships = sqlite.prepare('SELECT * FROM memberships WHERE user_uid = ?').all(uid);

  const payload = {
    exportedAt: new Date().toISOString(),
    platform: 'Aqua Community',
    profile,
    posts,
    comments,
    bookmarks,
    watchlists,
    projects,
    memberships,
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="aqua-community-export-${new Date().toISOString().slice(0, 10)}.json"`,
  );
  res.send(JSON.stringify(payload, null, 2));
});

userAdminRoutes.delete('/settings/account', requireAuth, async (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite.prepare('DELETE FROM bookmarks WHERE user_uid = ?').run(uid);
    sqlite.prepare('DELETE FROM notifications WHERE user_uid = ? OR actor_uid = ?').run(uid, uid);
    sqlite.prepare('DELETE FROM follows WHERE follower_uid = ? OR following_uid = ?').run(uid, uid);
    sqlite.prepare('DELETE FROM blocks WHERE blocker_uid = ? OR blocked_uid = ?').run(uid, uid);
    sqlite.prepare('DELETE FROM watchlists WHERE user_uid = ?').run(uid);
    sqlite.prepare('DELETE FROM conversation_participants WHERE user_uid = ?').run(uid);
    sqlite
      .prepare("UPDATE posts SET is_deleted = 1, title = '[deleted]', body = '[deleted]', updated_at = ? WHERE author_uid = ?")
      .run(now, uid);
    sqlite
      .prepare("UPDATE comments SET is_deleted = 1, body = '[deleted]' WHERE author_uid = ?")
      .run(uid);
    sqlite
      .prepare(
        `UPDATE users
         SET username = NULL, username_lower = NULL, display_name = 'Deleted User',
             email = '', bio = '', avatar_url = '', cover_url = '',
             social_links_json = '{}', is_suspended = 1, updated_at = ?
         WHERE uid = ?`,
      )
      .run(now, uid);
  });

  try {
    await adminAuth.deleteUser(uid);
  } catch {
    // Ignore if Admin SDK lacks IAM permissions in starter environment; SQLite account is anonymized.
  }

  res.json({ deleted: true });
});

userAdminRoutes.get('/users/search', optionalAuth, (req: AuthRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const rows = q
    ? (sqlite
        .prepare(
          `SELECT * FROM users
           WHERE username IS NOT NULL AND is_suspended = 0
             AND (username_lower LIKE ? OR LOWER(display_name) LIKE ?)
           ORDER BY reputation DESC LIMIT 15`,
        )
        .all(`%${q}%`, `%${q}%`) as Record<string, any>[])
    : (sqlite
        .prepare(
          `SELECT * FROM users
           WHERE username IS NOT NULL AND is_suspended = 0
           ORDER BY reputation DESC LIMIT 15`,
        )
        .all() as Record<string, any>[]);

  res.json({
    users: rows
      .filter((r) => r.uid !== req.currentUser?.uid)
      .map((r) => mapUserRow(r, req.currentUser?.uid)),
  });
});

userAdminRoutes.get('/users/:username', optionalAuth, (req: AuthRequest, res) => {
  const unameLower = String(req.params.username || '').toLowerCase();
  const userRow = sqlite
    .prepare('SELECT * FROM users WHERE username_lower = ?')
    .get(unameLower) as Record<string, any> | undefined;

  if (!userRow) return res.status(404).json({ error: 'User not found' });

  const viewerUid = req.currentUser?.uid;
  const profile = mapUserRow(userRow, viewerUid, viewerUid === userRow.uid);

  if (
    profile.privacy.profileVisibility === 'members_only' &&
    !viewerUid &&
    userRow.uid !== viewerUid
  ) {
    return res.json({
      profile: {
        ...profile,
        bio: 'Sign in to view this member profile.',
      },
      restricted: true,
      posts: [],
      comments: [],
      watchlists: [],
      projects: [],
      communities: [],
    });
  }

  const posts = sqlite
    .prepare(
      `SELECT p.*, c.slug as community_slug, c.name as community_name, c.division as community_division, c.category as community_category,
              u.username as author_username, u.display_name as author_display_name, u.avatar_url as author_avatar_url
       FROM posts p
       JOIN communities c ON c.id = p.community_id
       JOIN users u ON u.uid = p.author_uid
       WHERE p.author_uid = ? AND p.is_deleted = 0 AND p.approval_status = 'approved' AND c.visibility != 'private'
       ORDER BY p.created_at DESC LIMIT 40`,
    )
    .all(userRow.uid) as Record<string, any>[];

  const comments = sqlite
    .prepare(
      `SELECT c.*, u.username as author_username, u.display_name as author_display_name, u.avatar_url as author_avatar_url
       FROM comments c
       JOIN users u ON u.uid = c.author_uid
       WHERE c.author_uid = ? AND c.is_deleted = 0
       ORDER BY c.created_at DESC LIMIT 40`,
    )
    .all(userRow.uid) as Record<string, any>[];

  const canSeeWatchlist =
    viewerUid === userRow.uid ||
    profile.privacy.watchlistVisibility === 'public' ||
    req.currentUser?.role === 'admin';

  const watchlists = canSeeWatchlist
    ? (sqlite
        .prepare(
          `SELECT * FROM watchlists
           WHERE user_uid = ? ${viewerUid === userRow.uid ? '' : "AND visibility = 'public'"}
           ORDER BY is_favourite DESC, updated_at DESC`,
        )
        .all(userRow.uid) as Record<string, any>[])
    : [];

  const projects = sqlite
    .prepare(
      `SELECT pr.*, u.username as owner_username, u.display_name as owner_display_name, u.avatar_url as owner_avatar_url,
              c.slug as community_slug
       FROM projects pr
       JOIN users u ON u.uid = pr.owner_uid
       LEFT JOIN communities c ON c.id = pr.community_id
       WHERE pr.owner_uid = ?
       ORDER BY pr.created_at DESC`,
    )
    .all(userRow.uid) as Record<string, any>[];

  const communities = sqlite
    .prepare(
      `SELECT c.* FROM communities c
       JOIN memberships m ON m.community_id = c.id
       WHERE m.user_uid = ? AND m.status = 'active' AND c.visibility != 'private'
       ORDER BY c.member_count DESC`,
    )
    .all(userRow.uid) as Record<string, any>[];

  res.json({
    profile,
    restricted: false,
    posts: posts.map((p) => mapPostRow(p, viewerUid)),
    comments: comments.map((c) => mapCommentRow(c, viewerUid)),
    watchlists: watchlists.map(mapWatchlistRow),
    projects: projects.map((pr) => mapProjectRow(pr, viewerUid)),
    communities: communities.map((c) => mapCommunityRow(c, viewerUid)),
  });
});

userAdminRoutes.post('/users/:uid/follow', requireAuth, (req: AuthRequest, res) => {
  const targetUid = req.params.uid;
  const selfUid = req.currentUser!.uid;
  if (targetUid === selfUid) return res.status(400).json({ error: 'Cannot follow yourself' });

  const exists = sqlite
    .prepare('SELECT 1 FROM follows WHERE follower_uid = ? AND following_uid = ?')
    .get(selfUid, targetUid);

  if (exists) {
    sqlite
      .prepare('DELETE FROM follows WHERE follower_uid = ? AND following_uid = ?')
      .run(selfUid, targetUid);
    return res.json({ following: false });
  }

  sqlite
    .prepare('INSERT INTO follows (follower_uid, following_uid, created_at) VALUES (?, ?, ?)')
    .run(selfUid, targetUid, new Date().toISOString());

  if (req.currentUser!.username) {
    createNotification({
      userUid: targetUid,
      type: 'follow',
      actorUid: selfUid,
      title: `@${req.currentUser!.username} followed you`,
      body: 'Visit their profile to view their posts and projects.',
      link: `/u/${req.currentUser!.username}`,
    });
  }

  res.json({ following: true });
});

userAdminRoutes.post('/users/:uid/block', requireAuth, (req: AuthRequest, res) => {
  const targetUid = req.params.uid;
  const selfUid = req.currentUser!.uid;
  if (targetUid === selfUid) return res.status(400).json({ error: 'Cannot block yourself' });

  const exists = sqlite
    .prepare('SELECT 1 FROM blocks WHERE blocker_uid = ? AND blocked_uid = ?')
    .get(selfUid, targetUid);

  if (exists) {
    sqlite
      .prepare('DELETE FROM blocks WHERE blocker_uid = ? AND blocked_uid = ?')
      .run(selfUid, targetUid);
    return res.json({ blocked: false });
  }

  withTransaction(() => {
    sqlite
      .prepare('INSERT INTO blocks (blocker_uid, blocked_uid, created_at) VALUES (?, ?, ?)')
      .run(selfUid, targetUid, new Date().toISOString());
    sqlite
      .prepare('DELETE FROM follows WHERE (follower_uid = ? AND following_uid = ?) OR (follower_uid = ? AND following_uid = ?)')
      .run(selfUid, targetUid, targetUid, selfUid);
  });

  res.json({ blocked: true });
});

userAdminRoutes.get('/platform-stats', (_req, res) => {
  const members = (sqlite.prepare('SELECT COUNT(*) as c FROM users WHERE username IS NOT NULL').get() as { c: number }).c;
  const communities = (sqlite.prepare('SELECT COUNT(*) as c FROM communities').get() as { c: number }).c;
  const posts = (sqlite.prepare('SELECT COUNT(*) as c FROM posts WHERE is_deleted = 0').get() as { c: number }).c;
  const projects = (sqlite.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c;
  res.json({ members, communities, posts, projects });
});

// Admin Dashboard Routes
userAdminRoutes.get('/admin/overview', requireAuth, requireAdmin, (_req: AuthRequest, res) => {
  const stats = {
    users: (sqlite.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
    communities: (sqlite.prepare('SELECT COUNT(*) as c FROM communities').get() as { c: number }).c,
    posts: (sqlite.prepare('SELECT COUNT(*) as c FROM posts WHERE is_deleted = 0').get() as { c: number }).c,
    openReports: (sqlite.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'open'").get() as { c: number }).c,
    openTickets: (sqlite.prepare("SELECT COUNT(*) as c FROM support_tickets WHERE status != 'resolved'").get() as { c: number }).c,
  };

  const users = sqlite
    .prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 100')
    .all() as Record<string, any>[];
  const communities = sqlite
    .prepare('SELECT * FROM communities ORDER BY created_at DESC LIMIT 100')
    .all() as Record<string, any>[];
  const reports = sqlite
    .prepare(
      `SELECT r.*, u.username as reporter_username
       FROM reports r LEFT JOIN users u ON u.uid = r.reporter_uid
       ORDER BY r.created_at DESC LIMIT 100`,
    )
    .all();
  const tickets = sqlite
    .prepare('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 100')
    .all();
  const announcements = sqlite
    .prepare('SELECT id, author_uid as authorUid, title, body, is_active as isActive, created_at as createdAt FROM announcements ORDER BY created_at DESC LIMIT 20')
    .all();
  const auditLogs = sqlite
    .prepare(
      `SELECT l.*, u.username as actor_username
       FROM mod_logs l LEFT JOIN users u ON u.uid = l.actor_uid
       ORDER BY l.created_at DESC LIMIT 100`,
    )
    .all();

  res.json({
    stats,
    users: users.map((u) => mapUserRow(u, undefined, true)),
    communities: communities.map((c) => mapCommunityRow(c)),
    reports,
    tickets,
    announcements,
    auditLogs,
  });
});

userAdminRoutes.post('/admin/users/:uid/suspend', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const { suspended } = req.body as { suspended?: boolean };
  const targetUid = req.params.uid;
  if (targetUid === req.currentUser!.uid) {
    return res.status(400).json({ error: 'You cannot suspend yourself.' });
  }
  sqlite
    .prepare('UPDATE users SET is_suspended = ?, updated_at = ? WHERE uid = ?')
    .run(suspended ? 1 : 0, new Date().toISOString(), targetUid);

  recordModLog({
    communityId: null,
    actorUid: req.currentUser!.uid,
    action: suspended ? 'user_suspend' : 'user_unsuspend',
    targetType: 'user',
    targetId: targetUid,
    details: `${suspended ? 'Suspended' : 'Restored'} user ${targetUid}`,
  });

  res.json({ ok: true });
});

userAdminRoutes.post('/admin/reports/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const { status } = req.body as { status?: 'resolved' | 'dismissed' };
  if (status !== 'resolved' && status !== 'dismissed') {
    return res.status(400).json({ error: 'Invalid status' });
  }
  sqlite
    .prepare('UPDATE reports SET status = ?, resolved_by = ? WHERE id = ?')
    .run(status, req.currentUser!.uid, req.params.id);

  recordModLog({
    communityId: null,
    actorUid: req.currentUser!.uid,
    action: `report_${status}`,
    targetType: 'report',
    targetId: req.params.id,
    details: `Marked report ${req.params.id} as ${status}`,
  });
  res.json({ ok: true });
});

userAdminRoutes.post('/admin/tickets/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const { status } = req.body as { status?: 'open' | 'in_progress' | 'resolved' };
  if (status !== 'open' && status !== 'in_progress' && status !== 'resolved') {
    return res.status(400).json({ error: 'Invalid status' });
  }
  sqlite.prepare('UPDATE support_tickets SET status = ? WHERE id = ?').run(status, req.params.id);
  recordModLog({
    communityId: null,
    actorUid: req.currentUser!.uid,
    action: `ticket_${status}`,
    targetType: 'support_ticket',
    targetId: req.params.id,
    details: `Updated ticket ${req.params.id} to ${status}`,
  });
  res.json({ ok: true });
});

userAdminRoutes.post('/admin/announcements', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const { title, body } = req.body as { title?: string; body?: string };
  if (!title?.trim() || !body?.trim()) {
    return res.status(400).json({ error: 'Title and body required' });
  }
  const id = newId('ann');
  sqlite
    .prepare(
      'INSERT INTO announcements (id, author_uid, title, body, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)',
    )
    .run(id, req.currentUser!.uid, title.trim().slice(0, 120), body.trim().slice(0, 500), new Date().toISOString());

  recordModLog({
    communityId: null,
    actorUid: req.currentUser!.uid,
    action: 'announcement_create',
    targetType: 'announcement',
    targetId: id,
    details: `Published announcement "${title.trim().slice(0, 60)}"`,
  });
  res.status(201).json({ id, ok: true });
});

userAdminRoutes.patch('/admin/announcements/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const { isActive } = req.body as { isActive?: boolean };
  sqlite
    .prepare('UPDATE announcements SET is_active = ? WHERE id = ?')
    .run(isActive ? 1 : 0, req.params.id);
  res.json({ ok: true });
});
