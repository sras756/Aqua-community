import crypto from 'node:crypto';
import { safeJsonParse, sqlite, withTransaction } from '../db.ts';
import { newId } from '../helpers.ts';

export type ApiKeyScope = 'read-only' | 'read-write';

export interface ApiKeyMetadata {
  id: string;
  name: string;
  description: string;
  keyPrefix: string;
  scope: ApiKeyScope;
  authorUid: string;
  createdByUid: string;
  rateLimitPerMinute: number;
  allowedIps: string[];
  expiresAt: string | null;
  requestCount: number;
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

export interface ApiKeyOverviewStats {
  totalKeys: number;
  activeKeys: number;
  revokedKeys: number;
  expiredKeys: number;
  totalRequests: number;
  writeActionsLast24h: number;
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

// Short-TTL cache for verified keys + buffered usage writes to keep high-frequency AI calls fast.
interface CachedKeyEntry {
  apiKey: ApiKeyMetadata;
  keyHash: string;
  authorSuspended: boolean;
  cachedAt: number;
  pendingRequests: number;
  lastFlushedAt: number;
}

const KEY_CACHE_TTL_MS = 15_000;
const NEGATIVE_CACHE_TTL_MS = 10_000;
const USAGE_FLUSH_INTERVAL_MS = 10_000;
const MAX_KEY_CACHE_ENTRIES = 500;
const API_KEY_FORMAT_RE = /^aq_live_[A-Za-z0-9_-]{32,96}$/;

const keyVerifyCache = new Map<string, CachedKeyEntry>();
const negativeVerifyCache = new Map<string, { reason: 'invalid' | 'revoked'; cachedAt: number }>();

export function clearApiKeyCache() {
  keyVerifyCache.clear();
  negativeVerifyCache.clear();
}

function setNegativeCache(hash: string, reason: 'invalid' | 'revoked') {
  if (negativeVerifyCache.size >= MAX_KEY_CACHE_ENTRIES) {
    const firstKey = negativeVerifyCache.keys().next().value;
    if (firstKey) negativeVerifyCache.delete(firstKey);
  }
  negativeVerifyCache.set(hash, { reason, cachedAt: Date.now() });
}

function setPositiveCache(hash: string, entry: CachedKeyEntry) {
  negativeVerifyCache.delete(hash);
  if (!keyVerifyCache.has(hash) && keyVerifyCache.size >= MAX_KEY_CACHE_ENTRIES) {
    const firstKey = keyVerifyCache.keys().next().value;
    if (firstKey) {
      const oldest = keyVerifyCache.get(firstKey);
      if (oldest && oldest.pendingRequests > 0) flushCachedUsage(oldest);
      keyVerifyCache.delete(firstKey);
    }
  }
  keyVerifyCache.set(hash, entry);
}

function invalidateKeyCacheById(id: string) {
  negativeVerifyCache.clear();
  for (const [hash, entry] of keyVerifyCache.entries()) {
    if (entry.apiKey.id === id) {
      if (entry.pendingRequests > 0) {
        flushCachedUsage(entry);
      }
      keyVerifyCache.delete(hash);
    }
  }
}

function flushCachedUsage(entry: CachedKeyEntry) {
  if (entry.pendingRequests <= 0) return;
  const delta = entry.pendingRequests;
  const lastUsedAt = entry.apiKey.lastUsedAt || new Date().toISOString();
  entry.pendingRequests = 0;
  entry.lastFlushedAt = Date.now();
  try {
    sqlite
      .prepare(
        `UPDATE api_keys
         SET last_used_at = ?, request_count = request_count + ?
         WHERE id = ?`,
      )
      .run(lastUsedAt, delta, entry.apiKey.id);
  } catch {
    // Ignore usage write errors on closed test DB handles
  }
}

export function flushAllPendingApiKeyUsage() {
  for (const entry of keyVerifyCache.values()) {
    flushCachedUsage(entry);
  }
}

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

export function normalizeAllowedIps(input?: string[] | string): string[] {
  const rawItems = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,\n]/)
      : [];
  const unique = new Set<string>();
  for (const item of rawItems) {
    const cleaned = String(item || '').trim().slice(0, 64);
    if (!cleaned) continue;
    // Allow IPv4, IPv6, or simple CIDR notation (no arbitrary strings)
    if (/^[0-9a-fA-F:./]+$/.test(cleaned)) {
      unique.add(cleaned);
    }
  }
  return Array.from(unique).slice(0, 20);
}

export function normalizeIpForMatch(ip: string): string {
  const trimmed = ip.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice('::ffff:'.length);
  }
  return trimmed;
}

function ipMatchesRule(clientIpRaw: string, ruleRaw: string): boolean {
  const clientIp = normalizeIpForMatch(clientIpRaw);
  const rule = normalizeIpForMatch(ruleRaw);
  if (!clientIp || !rule) return false;
  if (clientIp === rule) return true;
  if (rule === '127.0.0.1' && clientIp === '::1') return true;
  if (rule === '::1' && clientIp === '127.0.0.1') return true;

  // Support IPv4 /prefix CIDR matching (e.g., 10.0.0.0/24)
  if (rule.includes('/') && !rule.includes(':') && !clientIp.includes(':')) {
    const [subnetStr, bitsStr] = rule.split('/');
    const bits = Number.parseInt(bitsStr, 10);
    if (!Number.isFinite(bits) || bits < 0 || bits > 32) return false;
    const toInt = (ipStr: string): number | null => {
      const parts = ipStr.split('.');
      if (parts.length !== 4) return null;
      let acc = 0;
      for (const p of parts) {
        const n = Number.parseInt(p, 10);
        if (!Number.isFinite(n) || n < 0 || n > 255) return null;
        acc = (acc << 8) | n;
      }
      return acc >>> 0;
    };
    const subnetInt = toInt(subnetStr);
    const clientInt = toInt(clientIp);
    if (subnetInt === null || clientInt === null) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (subnetInt & mask) === (clientInt & mask);
  }

  return false;
}

export function isClientIpAllowed(clientIp: string, allowedIps: string[]): boolean {
  if (!allowedIps || allowedIps.length === 0) return true;
  return allowedIps.some((rule) => ipMatchesRule(clientIp, rule));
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
    description: String(row.description || ''),
    keyPrefix: String(row.key_prefix),
    scope: row.scope === 'read-write' ? 'read-write' : 'read-only',
    authorUid: String(row.author_uid),
    createdByUid: String(row.created_by_uid),
    rateLimitPerMinute: Number(row.rate_limit_per_min || 120),
    allowedIps: safeJsonParse<string[]>(row.allowed_ips_json, []),
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    requestCount: Number(row.request_count || 0),
    rotatedFromId: row.rotated_from_id ? String(row.rotated_from_id) : null,
    lastUsedAt: row.last_used_at ? String(row.last_used_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    createdAt: String(row.created_at),
  };
}

export function createApiKey(params: {
  name: string;
  description?: string;
  scope: ApiKeyScope;
  createdByUid: string;
  authorUid?: string;
  rateLimitPerMinute?: number;
  allowedIps?: string[] | string;
  expiresAt?: string | null;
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
  const cleanDescription = String(params.description || '').trim().slice(0, 240);
  const cleanAllowedIps = normalizeAllowedIps(params.allowedIps);
  const cleanExpiresAt = params.expiresAt ? new Date(params.expiresAt).toISOString() : null;

  sqlite
    .prepare(
      `INSERT INTO api_keys (
        id, name, description, key_prefix, key_hash, scope, author_uid, created_by_uid,
        rate_limit_per_min, allowed_ips_json, expires_at, request_count,
        rotated_from_id, last_used_at, revoked_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, NULL, ?)`,
    )
    .run(
      id,
      params.name.trim().slice(0, 80),
      cleanDescription,
      keyPrefix,
      keyHash,
      params.scope,
      authorUid,
      params.createdByUid,
      rateLimit,
      JSON.stringify(cleanAllowedIps),
      cleanExpiresAt,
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
  flushAllPendingApiKeyUsage();
  const rows = sqlite
    .prepare('SELECT * FROM api_keys ORDER BY created_at DESC')
    .all() as Record<string, any>[];
  return rows.map(mapApiKeyRow);
}

export function getApiKeyById(id: string): ApiKeyMetadata | null {
  flushAllPendingApiKeyUsage();
  const row = sqlite.prepare('SELECT * FROM api_keys WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  return row ? mapApiKeyRow(row) : null;
}

export function getApiKeyOverviewStats(): ApiKeyOverviewStats {
  flushAllPendingApiKeyUsage();
  const keys = listApiKeys();
  const nowMs = Date.now();
  let activeKeys = 0;
  let revokedKeys = 0;
  let expiredKeys = 0;
  let totalRequests = 0;

  for (const k of keys) {
    totalRequests += k.requestCount;
    if (k.revokedAt) {
      revokedKeys += 1;
    } else if (k.expiresAt && Date.parse(k.expiresAt) <= nowMs) {
      expiredKeys += 1;
    } else {
      activeKeys += 1;
    }
  }

  const sinceIso = new Date(nowMs - 86_400_000).toISOString();
  const auditRow = sqlite
    .prepare('SELECT COUNT(*) AS c FROM api_audit_logs WHERE created_at >= ?')
    .get(sinceIso) as { c: number };

  return {
    totalKeys: keys.length,
    activeKeys,
    revokedKeys,
    expiredKeys,
    totalRequests,
    writeActionsLast24h: Number(auditRow?.c || 0),
  };
}

export function updateApiKey(
  id: string,
  updates: {
    name?: string;
    description?: string;
    scope?: ApiKeyScope;
    rateLimitPerMinute?: number;
    allowedIps?: string[] | string;
    expiresAt?: string | null;
  },
  actorUid: string,
  ipAddress = '',
): ApiKeyMetadata | null {
  const existing = getApiKeyById(id);
  if (!existing) return null;

  const nextName =
    updates.name !== undefined ? updates.name.trim().slice(0, 80) : existing.name;
  const nextDescription =
    updates.description !== undefined ? updates.description.trim().slice(0, 240) : existing.description;
  const nextScope = updates.scope ?? existing.scope;
  const nextRateLimit =
    typeof updates.rateLimitPerMinute === 'number'
      ? Math.max(1, Math.min(10000, Math.floor(updates.rateLimitPerMinute)))
      : existing.rateLimitPerMinute;
  const nextAllowedIps =
    updates.allowedIps !== undefined ? normalizeAllowedIps(updates.allowedIps) : existing.allowedIps;
  const nextExpiresAt =
    updates.expiresAt === undefined
      ? existing.expiresAt
      : updates.expiresAt === null || updates.expiresAt === ''
        ? null
        : new Date(updates.expiresAt).toISOString();

  sqlite
    .prepare(
      `UPDATE api_keys
       SET name = ?, description = ?, scope = ?, rate_limit_per_min = ?,
           allowed_ips_json = ?, expires_at = ?
       WHERE id = ?`,
    )
    .run(
      nextName,
      nextDescription,
      nextScope,
      nextRateLimit,
      JSON.stringify(nextAllowedIps),
      nextExpiresAt,
      id,
    );

  invalidateKeyCacheById(id);

  recordApiAuditLog({
    apiKeyId: id,
    apiKeyName: nextName,
    actorUid,
    method: 'PATCH',
    path: `/api/admin/api-keys/${id}`,
    action: 'api_key.update',
    targetType: 'api_key',
    targetId: id,
    changes: {
      name: nextName,
      scope: nextScope,
      rateLimitPerMinute: nextRateLimit,
      allowedIps: nextAllowedIps,
      expiresAt: nextExpiresAt,
    },
    ipAddress,
  });

  return getApiKeyById(id);
}

export function revokeApiKey(id: string, actorUid: string, ipAddress = ''): ApiKeyMetadata | null {
  const existing = getApiKeyById(id);
  if (!existing) return null;
  if (!existing.revokedAt) {
    const now = new Date().toISOString();
    sqlite.prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ?').run(now, id);
    invalidateKeyCacheById(id);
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
    invalidateKeyCacheById(id);

    const created = createApiKey({
      name: existing.name,
      description: existing.description,
      scope: existing.scope,
      createdByUid: actorUid,
      authorUid: existing.authorUid,
      rateLimitPerMinute: existing.rateLimitPerMinute,
      allowedIps: existing.allowedIps,
      expiresAt: existing.expiresAt,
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

export function purgeInactiveApiKeys(actorUid: string, ipAddress = ''): { deletedCount: number } {
  flushAllPendingApiKeyUsage();
  const nowIso = new Date().toISOString();
  const result = sqlite
    .prepare(
      `DELETE FROM api_keys
       WHERE revoked_at IS NOT NULL OR (expires_at IS NOT NULL AND expires_at <= ?)`,
    )
    .run(nowIso);
  const deletedCount = Number(result.changes || 0);
  clearApiKeyCache();
  if (deletedCount > 0) {
    recordApiAuditLog({
      apiKeyId: null,
      apiKeyName: 'admin',
      actorUid,
      method: 'DELETE',
      path: '/api/admin/api-keys/inactive',
      action: 'api_key.purge_inactive',
      targetType: 'api_key',
      targetId: `count:${deletedCount}`,
      changes: { deletedCount },
      ipAddress,
    });
  }
  return { deletedCount };
}

export function verifyBearerApiKey(rawKey: string, clientIp = ''): {
  valid: boolean;
  reason?: 'invalid' | 'revoked' | 'expired' | 'suspended' | 'ip_not_allowed';
  apiKey?: ApiKeyMetadata;
} {
  if (!rawKey || !API_KEY_FORMAT_RE.test(rawKey)) {
    return { valid: false, reason: 'invalid' };
  }

  const candidateHash = hashApiKey(rawKey);
  const nowMs = Date.now();

  const neg = negativeVerifyCache.get(candidateHash);
  if (neg && nowMs - neg.cachedAt <= NEGATIVE_CACHE_TTL_MS) {
    return { valid: false, reason: neg.reason };
  }

  const cached = keyVerifyCache.get(candidateHash);
  let entry: CachedKeyEntry | undefined = cached;

  if (!entry || nowMs - entry.cachedAt > KEY_CACHE_TTL_MS) {
    if (entry && entry.pendingRequests > 0) {
      flushCachedUsage(entry);
    }

    const row = sqlite
      .prepare('SELECT * FROM api_keys WHERE key_hash = ?')
      .get(candidateHash) as Record<string, any> | undefined;

    if (!row) {
      keyVerifyCache.delete(candidateHash);
      setNegativeCache(candidateHash, 'invalid');
      return { valid: false, reason: 'invalid' };
    }

    const storedBuf = Buffer.from(String(row.key_hash), 'utf8');
    const candidateBuf = Buffer.from(candidateHash, 'utf8');
    if (storedBuf.length !== candidateBuf.length || !crypto.timingSafeEqual(storedBuf, candidateBuf)) {
      setNegativeCache(candidateHash, 'invalid');
      return { valid: false, reason: 'invalid' };
    }

    if (row.revoked_at) {
      keyVerifyCache.delete(candidateHash);
      setNegativeCache(candidateHash, 'revoked');
      return { valid: false, reason: 'revoked' };
    }

    const mapped = mapApiKeyRow(row);
    const authorRow = sqlite
      .prepare('SELECT is_suspended FROM users WHERE uid = ?')
      .get(mapped.authorUid) as { is_suspended: number } | undefined;

    entry = {
      apiKey: mapped,
      keyHash: candidateHash,
      authorSuspended: Boolean(authorRow?.is_suspended),
      cachedAt: nowMs,
      pendingRequests: 0,
      lastFlushedAt: nowMs,
    };
    setPositiveCache(candidateHash, entry);
  }

  if (entry.apiKey.revokedAt) {
    return { valid: false, reason: 'revoked' };
  }

  if (entry.apiKey.expiresAt && Date.parse(entry.apiKey.expiresAt) <= nowMs) {
    return { valid: false, reason: 'expired' };
  }

  if (entry.authorSuspended) {
    return { valid: false, reason: 'suspended' };
  }

  if (clientIp && !isClientIpAllowed(clientIp, entry.apiKey.allowedIps)) {
    return { valid: false, reason: 'ip_not_allowed' };
  }

  const nowIso = new Date(nowMs).toISOString();
  entry.apiKey.lastUsedAt = nowIso;
  entry.apiKey.requestCount += 1;
  entry.pendingRequests += 1;

  // Persist first hit immediately, then batch subsequent hits every USAGE_FLUSH_INTERVAL_MS
  if (entry.apiKey.requestCount === 1 || nowMs - entry.lastFlushedAt >= USAGE_FLUSH_INTERVAL_MS) {
    flushCachedUsage(entry);
  }

  return {
    valid: true,
    apiKey: { ...entry.apiKey },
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

export function listApiAuditLogs(limit = 50, actionFilter = ''): ApiAuditLogEntry[] {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const cleanFilter = actionFilter.trim().toLowerCase();
  const rows = cleanFilter
    ? (sqlite
        .prepare(
          `SELECT * FROM api_audit_logs
           WHERE LOWER(action) LIKE ? OR LOWER(api_key_name) LIKE ? OR LOWER(target_id) LIKE ?
           ORDER BY created_at DESC LIMIT ?`,
        )
        .all(`%${cleanFilter}%`, `%${cleanFilter}%`, `%${cleanFilter}%`, safeLimit) as Record<string, any>[])
    : (sqlite
        .prepare('SELECT * FROM api_audit_logs ORDER BY created_at DESC LIMIT ?')
        .all(safeLimit) as Record<string, any>[]);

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
