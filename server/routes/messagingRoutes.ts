import { Router } from 'express';
import { requireAuth, requireOnboarded, type AuthRequest } from '../auth.ts';
import { safeJsonParse, sqlite, withTransaction } from '../db.ts';
import { createNotification, newId } from '../helpers.ts';
import { emitToUsers } from '../ws.ts';
import { createConversationSchema, sendMessageSchema } from '../../src/shared/validators.ts';
import type { ChatMessage, Conversation, ConversationParticipant } from '../../src/shared/types.ts';

export const messagingRoutes = Router();

function getConversationDto(convRow: Record<string, any>, viewerUid: string): Conversation {
  const partRows = sqlite
    .prepare(
      `SELECT cp.user_uid as uid, cp.role, cp.last_read_at as lastReadAt, cp.typing_until as typingUntil,
              u.username, u.display_name as displayName, u.avatar_url as avatarUrl
       FROM conversation_participants cp
       JOIN users u ON u.uid = cp.user_uid
       WHERE cp.conversation_id = ?`,
    )
    .all(convRow.id) as unknown as ConversationParticipant[];

  const selfPart = partRows.find((p) => p.uid === viewerUid);
  const unreadRow = sqlite
    .prepare(
      `SELECT COUNT(*) as c FROM messages
       WHERE conversation_id = ? AND sender_uid != ? AND is_deleted = 0
         AND (? IS NULL OR created_at > ?)`,
    )
    .get(
      convRow.id,
      viewerUid,
      selfPart?.lastReadAt ?? null,
      selfPart?.lastReadAt ?? null,
    ) as { c: number };

  return {
    id: convRow.id,
    type: convRow.type,
    title: convRow.title || '',
    creatorUid: convRow.creator_uid,
    participants: partRows,
    unreadCount: Number(unreadRow?.c || 0),
    lastMessageAt: convRow.last_message_at || null,
    lastMessagePreview: convRow.last_message_preview || '',
    createdAt: convRow.created_at,
  };
}

function canMessageUser(senderUid: string, recipientUid: string): { ok: boolean; reason?: string } {
  if (senderUid === recipientUid) return { ok: true };
  const blocked = sqlite
    .prepare(
      'SELECT 1 FROM blocks WHERE (blocker_uid = ? AND blocked_uid = ?) OR (blocker_uid = ? AND blocked_uid = ?)',
    )
    .get(senderUid, recipientUid, recipientUid, senderUid);
  if (blocked) return { ok: false, reason: 'Messaging is unavailable between these users.' };

  const target = sqlite
    .prepare('SELECT privacy_json, is_suspended FROM users WHERE uid = ?')
    .get(recipientUid) as { privacy_json: string; is_suspended: number } | undefined;
  if (!target || target.is_suspended) return { ok: false, reason: 'Recipient unavailable.' };

  const privacy = safeJsonParse<{ dmPermission?: string }>(target.privacy_json, {});
  const perm = privacy.dmPermission || 'everyone';
  if (perm === 'nobody') return { ok: false, reason: 'This user does not accept direct messages.' };

  if (perm === 'followers') {
    const follows = sqlite
      .prepare('SELECT 1 FROM follows WHERE follower_uid = ? AND following_uid = ?')
      .get(recipientUid, senderUid);
    if (!follows) return { ok: false, reason: 'Only users they follow can message this account.' };
  }

  if (perm === 'mutuals') {
    const a = sqlite
      .prepare('SELECT 1 FROM follows WHERE follower_uid = ? AND following_uid = ?')
      .get(senderUid, recipientUid);
    const b = sqlite
      .prepare('SELECT 1 FROM follows WHERE follower_uid = ? AND following_uid = ?')
      .get(recipientUid, senderUid);
    if (!a || !b) return { ok: false, reason: 'Only mutual followers can message this account.' };
  }

  return { ok: true };
}

messagingRoutes.get('/conversations', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const rows = sqlite
    .prepare(
      `SELECT c.* FROM conversations c
       JOIN conversation_participants cp ON cp.conversation_id = c.id
       WHERE cp.user_uid = ?
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC`,
    )
    .all(uid) as Record<string, any>[];

  res.json({
    conversations: rows.map((r) => getConversationDto(r, uid)),
  });
});

messagingRoutes.post('/conversations', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const parsed = createConversationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid conversation' });
  }

  const uid = req.currentUser!.uid;
  const uniqueOthers = Array.from(new Set(parsed.data.participantUids.filter((u) => u !== uid)));
  if (uniqueOthers.length === 0) {
    return res.status(400).json({ error: 'Select at least one other user.' });
  }

  for (const targetUid of uniqueOthers) {
    const check = canMessageUser(uid, targetUid);
    if (!check.ok) {
      return res.status(403).json({ error: check.reason });
    }
  }

  if (parsed.data.type === 'direct' && uniqueOthers.length === 1) {
    const otherUid = uniqueOthers[0];
    const existing = sqlite
      .prepare(
        `SELECT c.* FROM conversations c
         JOIN conversation_participants p1 ON p1.conversation_id = c.id AND p1.user_uid = ?
         JOIN conversation_participants p2 ON p2.conversation_id = c.id AND p2.user_uid = ?
         WHERE c.type = 'direct'
         LIMIT 1`,
      )
      .get(uid, otherUid) as Record<string, any> | undefined;

    if (existing) {
      return res.json({ conversation: getConversationDto(existing, uid) });
    }
  }

  const convId = newId('cnv');
  const now = new Date().toISOString();
  const title = parsed.data.type === 'group' ? parsed.data.title || 'Group Conversation' : '';

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO conversations (id, type, title, creator_uid, last_message_at, last_message_preview, created_at)
         VALUES (?, ?, ?, ?, NULL, '', ?)`,
      )
      .run(convId, parsed.data.type, title, uid, now);

    sqlite
      .prepare(
        `INSERT INTO conversation_participants (conversation_id, user_uid, role, last_read_at)
         VALUES (?, ?, 'admin', ?)`,
      )
      .run(convId, uid, now);

    for (const targetUid of uniqueOthers) {
      sqlite
        .prepare(
          `INSERT INTO conversation_participants (conversation_id, user_uid, role, last_read_at)
           VALUES (?, ?, 'member', NULL)`,
        )
        .run(convId, targetUid);
    }
  });

  const conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as Record<string, any>;
  res.status(201).json({ conversation: getConversationDto(conv, uid) });
});

messagingRoutes.get('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const convId = req.params.id;
  const isMember = sqlite
    .prepare('SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_uid = ?')
    .get(convId, uid);
  if (!isMember) return res.status(403).json({ error: 'Not a participant in this conversation.' });

  const conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as Record<string, any>;
  const rows = sqlite
    .prepare(
      `SELECT m.*, u.username as sender_username, u.display_name as sender_display_name, u.avatar_url as sender_avatar_url,
              rp.body as reply_body
       FROM messages m
       JOIN users u ON u.uid = m.sender_uid
       LEFT JOIN messages rp ON rp.id = m.reply_to_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC LIMIT 200`,
    )
    .all(convId) as Record<string, any>[];

  const now = new Date().toISOString();
  sqlite
    .prepare('UPDATE conversation_participants SET last_read_at = ? WHERE conversation_id = ? AND user_uid = ?')
    .run(now, convId, uid);

  const messages: ChatMessage[] = rows.map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    senderUid: r.sender_uid,
    senderUsername: r.sender_username || 'member',
    senderDisplayName: r.sender_display_name || 'Member',
    senderAvatarUrl: r.sender_avatar_url || '',
    body: r.is_deleted ? '[message deleted]' : r.body,
    attachmentUrl: r.is_deleted ? null : r.attachment_url || null,
    attachmentName: r.is_deleted ? null : r.attachment_name || null,
    driveAttachment: r.is_deleted ? null : safeJsonParse(r.drive_attachment_json, null),
    replyToId: r.reply_to_id || null,
    replyToPreview: r.reply_body ? String(r.reply_body).slice(0, 80) : null,
    isDeleted: Boolean(r.is_deleted),
    editedAt: r.edited_at || null,
    createdAt: r.created_at,
  }));

  res.json({
    conversation: getConversationDto(conv, uid),
    messages,
  });
});

messagingRoutes.post('/conversations/:id/messages', requireAuth, requireOnboarded, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const convId = req.params.id;
  const isMember = sqlite
    .prepare('SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_uid = ?')
    .get(convId, uid);
  if (!isMember) return res.status(403).json({ error: 'Not a participant in this conversation.' });

  const parsed = sendMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message' });
  }
  const d = parsed.data;
  if (!d.body && !d.attachmentUrl && !d.driveAttachment) {
    return res.status(400).json({ error: 'Message content or attachment required.' });
  }

  const msgId = newId('msg');
  const now = new Date().toISOString();
  const preview = d.body ? d.body.slice(0, 80) : d.driveAttachment ? `Drive: ${d.driveAttachment.name}` : 'Attachment';

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO messages (
          id, conversation_id, sender_uid, body, attachment_url, attachment_name,
          drive_attachment_json, reply_to_id, is_deleted, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(
        msgId,
        convId,
        uid,
        d.body,
        d.attachmentUrl || null,
        d.attachmentName || null,
        d.driveAttachment ? JSON.stringify(d.driveAttachment) : null,
        d.replyToId || null,
        now,
      );

    sqlite
      .prepare(
        'UPDATE conversations SET last_message_at = ?, last_message_preview = ? WHERE id = ?',
      )
      .run(now, preview, convId);

    sqlite
      .prepare(
        'UPDATE conversation_participants SET last_read_at = ?, typing_until = NULL WHERE conversation_id = ? AND user_uid = ?',
      )
      .run(now, convId, uid);
  });

  const sender = sqlite
    .prepare('SELECT username, display_name, avatar_url FROM users WHERE uid = ?')
    .get(uid) as { username: string; display_name: string; avatar_url: string };

  let replyPreview: string | null = null;
  if (d.replyToId) {
    const rp = sqlite.prepare('SELECT body FROM messages WHERE id = ?').get(d.replyToId) as
      | { body: string }
      | undefined;
    replyPreview = rp?.body ? rp.body.slice(0, 80) : null;
  }

  const messageDto: ChatMessage = {
    id: msgId,
    conversationId: convId,
    senderUid: uid,
    senderUsername: sender.username,
    senderDisplayName: sender.display_name,
    senderAvatarUrl: sender.avatar_url,
    body: d.body,
    attachmentUrl: d.attachmentUrl || null,
    attachmentName: d.attachmentName || null,
    driveAttachment: d.driveAttachment || null,
    replyToId: d.replyToId || null,
    replyToPreview: replyPreview,
    isDeleted: false,
    editedAt: null,
    createdAt: now,
  };

  const participants = sqlite
    .prepare('SELECT user_uid FROM conversation_participants WHERE conversation_id = ?')
    .all(convId) as { user_uid: string }[];
  const recipientUids = participants.map((p) => p.user_uid);

  emitToUsers(recipientUids, {
    type: 'message:new',
    payload: messageDto,
  });

  for (const rUid of recipientUids) {
    if (rUid !== uid) {
      createNotification({
        userUid: rUid,
        type: 'message',
        actorUid: uid,
        title: `New message from @${sender.username}`,
        body: preview,
        link: `/messages/${convId}`,
      });
    }
  }

  res.status(201).json({ message: messageDto });
});

messagingRoutes.patch('/conversations/:id/messages/:msgId', requireAuth, (req: AuthRequest, res) => {
  const { body } = req.body as { body?: string };
  if (!body || typeof body !== 'string' || !body.trim()) {
    return res.status(400).json({ error: 'Message body required' });
  }
  const msg = sqlite
    .prepare('SELECT * FROM messages WHERE id = ? AND conversation_id = ?')
    .get(req.params.msgId, req.params.id) as Record<string, any> | undefined;
  if (!msg || msg.is_deleted) return res.status(404).json({ error: 'Message not found' });
  if (msg.sender_uid !== req.currentUser!.uid) return res.status(403).json({ error: 'Forbidden' });

  const now = new Date().toISOString();
  sqlite.prepare('UPDATE messages SET body = ?, edited_at = ? WHERE id = ?').run(body.trim().slice(0, 4000), now, msg.id);

  const participants = sqlite
    .prepare('SELECT user_uid FROM conversation_participants WHERE conversation_id = ?')
    .all(req.params.id) as { user_uid: string }[];
  emitToUsers(
    participants.map((p) => p.user_uid),
    {
      type: 'message:updated',
      payload: { conversationId: req.params.id, id: msg.id, body: body.trim().slice(0, 4000), editedAt: now },
    },
  );

  res.json({ ok: true });
});

messagingRoutes.delete('/conversations/:id/messages/:msgId', requireAuth, (req: AuthRequest, res) => {
  const msg = sqlite
    .prepare('SELECT * FROM messages WHERE id = ? AND conversation_id = ?')
    .get(req.params.msgId, req.params.id) as Record<string, any> | undefined;
  if (!msg) return res.status(404).json({ error: 'Message not found' });
  if (msg.sender_uid !== req.currentUser!.uid) return res.status(403).json({ error: 'Forbidden' });

  sqlite
    .prepare("UPDATE messages SET is_deleted = 1, body = '[message deleted]', attachment_url = NULL, drive_attachment_json = NULL WHERE id = ?")
    .run(msg.id);

  const participants = sqlite
    .prepare('SELECT user_uid FROM conversation_participants WHERE conversation_id = ?')
    .all(req.params.id) as { user_uid: string }[];
  emitToUsers(
    participants.map((p) => p.user_uid),
    {
      type: 'message:deleted',
      payload: { conversationId: req.params.id, id: msg.id },
    },
  );

  res.json({ deleted: true });
});

messagingRoutes.post('/conversations/:id/participants', requireAuth, (req: AuthRequest, res) => {
  const conv = sqlite.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
    | Record<string, any>
    | undefined;
  if (!conv || conv.type !== 'group') return res.status(404).json({ error: 'Group not found' });

  const self = sqlite
    .prepare('SELECT role FROM conversation_participants WHERE conversation_id = ? AND user_uid = ?')
    .get(conv.id, req.currentUser!.uid) as { role: string } | undefined;
  if (!self || self.role !== 'admin') return res.status(403).json({ error: 'Group admin required' });

  const { userUid } = req.body as { userUid?: string };
  if (!userUid) return res.status(400).json({ error: 'userUid required' });

  sqlite
    .prepare(
      `INSERT OR IGNORE INTO conversation_participants (conversation_id, user_uid, role, last_read_at)
       VALUES (?, ?, 'member', NULL)`,
    )
    .run(conv.id, userUid);

  res.json({ ok: true });
});

messagingRoutes.delete('/conversations/:id/leave', requireAuth, (req: AuthRequest, res) => {
  sqlite
    .prepare('DELETE FROM conversation_participants WHERE conversation_id = ? AND user_uid = ?')
    .run(req.params.id, req.currentUser!.uid);
  res.json({ left: true });
});

// Notifications
messagingRoutes.get('/notifications', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const rows = sqlite
    .prepare(
      `SELECT n.*, u.username as actor_username, u.avatar_url as actor_avatar_url
       FROM notifications n
       LEFT JOIN users u ON u.uid = n.actor_uid
       WHERE n.user_uid = ?
       ORDER BY n.created_at DESC LIMIT 80`,
    )
    .all(uid) as Record<string, any>[];

  res.json({
    notifications: rows.map((r) => ({
      id: r.id,
      userUid: r.user_uid,
      type: r.type,
      actorUid: r.actor_uid,
      actorUsername: r.actor_username || null,
      actorAvatarUrl: r.actor_avatar_url || null,
      title: r.title,
      body: r.body,
      link: r.link,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    })),
    unreadCount: rows.filter((r) => !r.is_read).length,
  });
});

messagingRoutes.post('/notifications/read-all', requireAuth, (req: AuthRequest, res) => {
  sqlite.prepare('UPDATE notifications SET is_read = 1 WHERE user_uid = ?').run(req.currentUser!.uid);
  res.json({ ok: true });
});

messagingRoutes.post('/notifications/:id/read', requireAuth, (req: AuthRequest, res) => {
  sqlite
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_uid = ?')
    .run(req.params.id, req.currentUser!.uid);
  res.json({ ok: true });
});

// Google Drive Proxy Endpoints (Bearer token from client in-memory Google OAuth credential)
messagingRoutes.get('/drive/files', requireAuth, async (req: AuthRequest, res) => {
  const driveToken = String(req.headers['x-google-access-token'] || '').trim();
  if (!driveToken) {
    return res.status(401).json({ error: 'Google Drive authorization required. Re-connect Google Drive.' });
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const queryParts = ['trashed = false'];
  if (q) {
    const escaped = q.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    queryParts.push(`name contains '${escaped}'`);
  }

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('pageSize', '25');
  url.searchParams.set('fields', 'files(id,name,mimeType,size,modifiedTime,webViewLink,iconLink)');
  url.searchParams.set('orderBy', 'modifiedTime desc');
  url.searchParams.set('q', queryParts.join(' and '));

  const driveRes = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${driveToken}` },
  });
  const payload = await driveRes.json();
  if (!driveRes.ok) {
    return res.status(driveRes.status).json({ error: payload?.error?.message || 'Google Drive API error' });
  }
  return res.json({ files: payload.files || [] });
});

messagingRoutes.post('/drive/export', requireAuth, async (req: AuthRequest, res) => {
  const driveToken = String(req.headers['x-google-access-token'] || '').trim();
  if (!driveToken) {
    return res.status(401).json({ error: 'Google Drive authorization required.' });
  }

  const uid = req.currentUser!.uid;
  const clientExport = (req.body as { exportData?: unknown } | undefined)?.exportData;
  const exportObject =
    clientExport && typeof clientExport === 'object'
      ? clientExport
      : {
          exportedAt: new Date().toISOString(),
          platform: 'Aqua Community',
          profile: sqlite.prepare('SELECT * FROM users WHERE uid = ?').get(uid),
          posts: sqlite.prepare('SELECT * FROM posts WHERE author_uid = ?').all(uid),
          watchlists: sqlite.prepare('SELECT * FROM watchlists WHERE user_uid = ?').all(uid),
          projects: sqlite.prepare('SELECT * FROM projects WHERE owner_uid = ?').all(uid),
          bookmarks: sqlite.prepare('SELECT * FROM bookmarks WHERE user_uid = ?').all(uid),
        };

  const exportPayload = JSON.stringify(exportObject, null, 2);
  if (exportPayload.length > 5 * 1024 * 1024) {
    return res.status(413).json({ error: 'Export payload exceeds 5MB limit.' });
  }

  const filename = `aqua-community-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const boundary = 'aqua_drive_boundary_' + Date.now();
  const metadata = JSON.stringify({
    name: filename,
    mimeType: 'application/json',
    description: 'Aqua Community account backup',
  });

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    exportPayload,
    `--${boundary}--`,
  ].join('\r\n');

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,modifiedTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${driveToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    },
  );
  const result = await uploadRes.json();
  if (!uploadRes.ok) {
    return res.status(uploadRes.status).json({ error: result?.error?.message || 'Drive upload failed' });
  }

  return res.status(201).json({ file: result });
});

messagingRoutes.delete('/drive/files/:fileId', requireAuth, async (req: AuthRequest, res) => {
  const driveToken = String(req.headers['x-google-access-token'] || '').trim();
  if (!driveToken) {
    return res.status(401).json({ error: 'Google Drive authorization required.' });
  }
  const fileId = String(req.params.fileId || '');
  if (!/^[a-zA-Z0-9_-]+$/.test(fileId)) {
    return res.status(400).json({ error: 'Invalid Drive file ID' });
  }

  const delRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${driveToken}` },
  });
  if (!delRes.ok) {
    const errBody = await delRes.json().catch(() => ({}));
    return res.status(delRes.status).json({ error: errBody?.error?.message || 'Delete failed' });
  }
  return res.json({ deleted: true });
});
