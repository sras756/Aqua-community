import crypto from 'node:crypto';
import { sqlite, withTransaction } from '../db.ts';
import { newId } from '../helpers.ts';

export type ApiKeyScope = 'read-only' | 'read-write';

export interface ApiKeyMetadata {
  id: string;
  name: string;
  keyPrefix: string;
  scope: ApiKeyScope;
  authorUid: string;
  createdByUid: string;
  rateLimitPerMinute: number;
  rotatedFromId: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ApiAuditLogEntry {
  id: string;
  apiKeyId: string | null;
  apiKeyName: string;
  actorUid: string;
  method: string;
  path: string;
  action: string;
  targetType: string;
  targetId: string;
  changes: Record<string, unknown>;
  ipAddress: string;
  createdAt: string;
}

const DEFAULT_ADMIN_EMAIL = 'srasmarkhor7289@gmail.com';
const DEFAULT_PRIVACY = JSON.stringify({
  profileVisibility: 'public',
  watchlistVisibility: 'public',
  dmPermission: 'everyone',
  showOnlineStatus: true,
  autoRevealSpoilers: false,
});
const DEFAULT_NOTIFS = JSON.stringify({
  replies: true,
  mentions: true,
  votes: true,
  follows: true,
  messages: true,
  moderation: true,
});

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function generateRawApiKey(): string {
  return `aq_live_${crypto.randomBytes(32).toString('base64url')}`;
}

export function getDefaultRateLimitPerMin(): number {
  const parsed = Number.parseInt(process.env.API_V1_RATE_LIMIT_PER_MIN || '120', 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10000) return 120;
  return parsed;
}

export function resolveAuthorAccount(preferredUid?: string): string {
  const candidates = [
    preferredUid?.trim(),
    (process.env.API_V1_DEFAULT_AUTHOR_UID || '').trim(),
  ].filter(Boolean) as string[];

  for (const uid of candidates) {
    const existing = sqlite
      .prepare('SELECT uid FROM users WHERE uid = ? AND is_suspended = 0')
      .get(uid) as { uid: string } | undefined;
    if (existing) return existing.uid;
  }

  const existingAdmin = sqlite
    .prepare(
      `SELECT uid FROM users
       WHERE role = 'admin' AND is_suspended = 0
       ORDER BY CASE WHEN LOWER(email) = ? THEN 0 ELSE 1 END, created_at ASC
       LIMIT 1`,
    )
    .get(DEFAULT_ADMIN_EMAIL) as { uid: string } | undefined;

  if (existingAdmin) {
    return existingAdmin.uid;
  }

  // Bootstrap platform owner account in SQLite if no admin user has signed into SQLite yet
  const uid = 'admin_aqua_owner';
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO users (
        uid, username, username_lower, display_name, email, email_verified,
        bio, avatar_url, cover_url, reputation, role, is_suspended,
        privacy_json, notification_prefs_json, theme, social_links_json,
        achievements_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, '', '', '', 0, 'admin', 0, ?, ?, 'light', '{}', '[]', ?, ?)`,
    )
    .run(
      uid,
      'aqua_owner',
      'aqua_owner',
      'Aqua Owner',
      DEFAULT_ADMIN_EMAIL,
      DEFAULT_PRIVACY,
      DEFAULT_NOTIFS,
      now,
      now,
    );

  return uid;
}

function mapApiKeyRow(row: Record<string, any>): ApiKeyMetadata {
  return {
    id: String(row.id),
    name: String(row.name),
    keyPrefix: String(row.key_prefix),
    scope: row.scope === 'read-write' ? 'read-write' : 'read-only',
    authorUid: String(row.author_uid),
    createdByUid: String(row.created_by_uid),
    rateLimitPerMinute: Number(row.rate_limit_per_min || 120),
    rotatedFromId: row.rotated_from_id ? String(row.rotated_from_id) : null,
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    createdAt: String(row.created_at),
  };
}

export function createApiKey(params: {
  name: string;
  scope: ApiKeyScope;
  createdByUid: string;
  authorUid?: string;
  rateLimitPerMinute?: number;
  rotatedFromId?: string | null;
}): { apiKey: ApiKeyMetadata; rawKey: string } {
  const id = newId('key');
  const rawKey = generateRawApiKey();
  const keyHash = hashApiKey(rawKey);
  const keyPrefix = rawKey.slice(0, 14);
  const now = new Date().toISOString();
  const authorUid = resolveAuthorAccount(params.authorUid);
  const rateLimit =
    typeof params.rateLimitPerMinute === 'number' && params.rateLimitPerMinute >= 1
      ? Math.min(10000, Math.floor(params.rateLimitPerMinute))
      : getDefaultRateLimitPerMin();

  sqlite
    .prepare(
      `INSERT INTO api_keys (
        id, name, key_prefix, key_hash, scope, author_uid, created_by_uid,
        rate_limit_per_min, rotated_from_id, last_used_at, revoked_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)`,
    )
    .run(
      id,
      params.name.trim().slice(0, 80),
      keyPrefix,
      keyHash,
      params.scope,
      authorUid,
      params.createdByUid,
      rateLimit,
      params.rotatedFromId ?? null,
      now,
    );

  const created = sqlite.prepare('SELECT * FROM api_keys WHERE id = ?').get(id) as Record<string, any>;
  return {
    apiKey: mapApiKeyRow(created),
    rawKey,
  };
}

export function listApiKeys(): ApiKeyMetadata[] {
  const rows = sqlite
    .prepare('SELECT * FROM api_keys ORDER BY created_at DESC')
    .all() as Record<string, any>[];
  return rows.map(mapApiKeyRow);
}

export function getApiKeyById(id: string): ApiKeyMetadata | null {
  const row = sqlite.prepare('SELECT * FROM api_keys WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  return row ? mapApiKeyRow(row) : null;
}

export function revokeApiKey(id: string, actorUid: string, ipAddress = ''): ApiKeyMetadata | null {
  const existing = getApiKeyById(id);
  if (!existing) return null;
  if (!existing.revokedAt) {
    const now = new Date().toISOString();
    sqlite.prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ?').run(now, id);
    recordApiAuditLog({
      apiKeyId: id,
      apiKeyName: existing.name,
      actorUid,
      method: 'POST',
      path: `/api/admin/api-keys/${id}/revoke`,
      action: 'api_key.revoke',
      targetType: 'api_key',
      targetId: id,
      changes: { revokedAt: now },
      ipAddress,
    });
  }
  return getApiKeyById(id);
}

export function rotateApiKey(
  id: string,
  actorUid: string,
  ipAddress = '',
): { apiKey: ApiKeyMetadata; rawKey: string } | null {
  const existing = getApiKeyById(id);
  if (!existing) return null;

  return withTransaction(() => {
    const now = new Date().toISOString();
    if (!existing.revokedAt) {
      sqlite.prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ?').run(now, id);
    }
    const created = createApiKey({
      name: existing.name,
      scope: existing.scope,
      createdByUid: actorUid,
      authorUid: existing.authorUid,
      rateLimitPerMinute: existing.rateLimitPerMinute,
      rotatedFromId: existing.id,
    });
    recordApiAuditLog({
      apiKeyId: created.apiKey.id,
      apiKeyName: created.apiKey.name,
      actorUid,
      method: 'POST',
      path: `/api/admin/api-keys/${id}/rotate`,
      action: 'api_key.rotate',
      targetType: 'api_key',
      targetId: created.apiKey.id,
      changes: { rotatedFromId: existing.id },
      ipAddress,
    });
    return created;
  });
}

export function verifyBearerApiKey(rawKey: string): {
  valid: boolean;
  reason?: 'invalid' | 'revoked' | 'suspended';
  apiKey?: ApiKeyMetadata;
} {
  if (!rawKey || !rawKey.startsWith('aq_live_')) {
    return { valid: false, reason: 'invalid' };
  }

  const candidateHash = hashApiKey(rawKey);
  const row = sqlite
    .prepare('SELECT * FROM api_keys WHERE key_hash = ?')
    .get(candidateHash) as Record<string, any> | undefined;

  if (!row) {
    return { valid: false, reason: 'invalid' };
  }

  const storedBuf = Buffer.from(String(row.key_hash), 'utf8');
  const candidateBuf = Buffer.from(candidateHash, 'utf8');
  if (storedBuf.length !== candidateBuf.length || !crypto.timingSafeEqual(storedBuf, candidateBuf)) {
    return { valid: false, reason: 'invalid' };
  }

  if (row.revoked_at) {
    return { valid: false, reason: 'revoked' };
  }

  const authorRow = sqlite
    .prepare('SELECT is_suspended FROM users WHERE uid = ?')
    .get(String(row.author_uid)) as { is_suspended: number } | undefined;
  if (authorRow?.is_suspended) {
    return { valid: false, reason: 'suspended' };
  }

  const now = new Date().toISOString();
  sqlite.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(now, row.id);

  return {
    valid: true,
    apiKey: mapApiKeyRow({ ...row, last_used_at: now }),
  };
}

export function recordApiAuditLog(params: {
  apiKeyId: string | null;
  apiKeyName: string;
  actorUid: string;
  method: string;
  path: string;
  action: string;
  targetType: string;
  targetId: string;
  changes?: Record<string, unknown>;
  ipAddress?: string;
}) {
  sqlite
    .prepare(
      `INSERT INTO api_audit_logs (
        id, api_key_id, api_key_name, actor_uid, method, path,
        action, target_type, target_id, changes_json, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      newId('aud'),
      params.apiKeyId,
      params.apiKeyName.slice(0, 80),
      params.actorUid,
      params.method.slice(0, 12),
      params.path.slice(0, 240),
      params.action.slice(0, 80),
      params.targetType.slice(0, 40),
      params.targetId.slice(0, 128),
      JSON.stringify(params.changes || {}).slice(0, 4000),
      (params.ipAddress || '').slice(0, 80),
      new Date().toISOString(),
    );
}

export function listApiAuditLogs(limit = 50): ApiAuditLogEntry[] {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = sqlite
    .prepare('SELECT * FROM api_audit_logs ORDER BY created_at DESC LIMIT ?')
    .all(safeLimit) as Record<string, any>[];

  return rows.map((row) => {
    let changes: Record<string, unknown> = {};
    try {
      changes = JSON.parse(String(row.changes_json || '{}'));
    } catch {
      changes = {};
    }
    return {
      id: String(row.id),
      apiKeyId: row.api_key_id ? String(row.api_key_id) : null,
      apiKeyName: String(row.api_key_name),
      actorUid: String(row.actor_uid),
      method: String(row.method),
      path: String(row.path),
      action: String(row.action),
      targetType: String(row.target_type),
      targetId: String(row.target_id),
      changes,
      ipAddress: String(row.ip_address || ''),
      createdAt: String(row.created_at),
    };
  });
}
