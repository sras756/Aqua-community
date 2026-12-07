import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth, type AuthRequest } from '../auth.ts';
import { getClientIp } from '../middleware/apiV1Security.ts';
import {
  createApiKey,
  getApiKeyOverviewStats,
  listApiAuditLogs,
  listApiKeys,
  normalizeAllowedIps,
  purgeInactiveApiKeys,
  recordApiAuditLog,
  resolveAuthorAccount,
  revokeApiKey,
  rotateApiKey,
  updateApiKey,
} from '../services/apiKeyService.ts';
import { sanitizePlainText } from '../services/sanitize.ts';

export const adminApiKeysRoutes = Router();

adminApiKeysRoutes.use('/admin/api-keys', requireAuth, requireAdmin);

function resolveExpiresAt(expiresInDays?: number | null, expiresAt?: string | null): string | null | undefined {
  if (expiresInDays === null || expiresAt === null || expiresAt === '') {
    return null;
  }
  if (typeof expiresInDays === 'number' && Number.isFinite(expiresInDays) && expiresInDays > 0) {
    return new Date(Date.now() + expiresInDays * 86_400_000).toISOString();
  }
  if (typeof expiresAt === 'string' && expiresAt.trim()) {
    const parsed = Date.parse(expiresAt.trim());
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return undefined;
}

const createKeySchema = z.object({
  name: z.string().trim().min(2, 'Key name must be at least 2 characters.').max(80),
  description: z.string().trim().max(240).optional().default(''),
  scope: z.enum(['read-only', 'read-write']).default('read-only'),
  authorUid: z.string().trim().max(128).optional(),
  rateLimitPerMinute: z.number().int().min(1).max(10000).optional(),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
  allowedIps: z.union([z.array(z.string().trim().max(64)), z.string().max(1000)]).optional(),
});

const updateKeySchema = z.object({
  name: z.string().trim().min(2, 'Key name must be at least 2 characters.').max(80).optional(),
  description: z.string().trim().max(240).optional(),
  scope: z.enum(['read-only', 'read-write']).optional(),
  rateLimitPerMinute: z.number().int().min(1).max(10000).optional(),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
  allowedIps: z.union([z.array(z.string().trim().max(64)), z.string().max(1000)]).optional(),
});

adminApiKeysRoutes.get('/admin/api-keys', (req: AuthRequest, res) => {
  const limit = Math.max(1, Math.min(200, Number.parseInt(String(req.query.logLimit || '50'), 10) || 50));
  const auditFilter = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  return res.json({
    keys: listApiKeys(),
    auditLogs: listApiAuditLogs(limit, auditFilter),
    stats: getApiKeyOverviewStats(),
    defaultAuthorUid: resolveAuthorAccount(req.currentUser?.uid),
  });
});

adminApiKeysRoutes.get('/admin/api-keys/claude-plugin', (req: AuthRequest, res) => {
  const format = String(req.query.format || 'script').toLowerCase();
  const baseOrigin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

  if (format === 'config') {
    return res.json({
      mcpServers: {
        'aqua-community': {
          command: 'node',
          args: ['./aqua-claude-mcp.mjs'],
          env: {
            AQUA_BASE_URL: baseOrigin,
            AQUA_API_KEY: 'aq_live_replace_with_your_api_key',
          },
        },
      },
    });
  }

  const pluginPath = path.resolve(process.cwd(), 'plugins/claude-aqua-mcp/index.mjs');
  if (!fs.existsSync(pluginPath)) {
    return res.status(404).json({ error: 'Claude MCP plugin file not found on server.' });
  }

  const content = fs.readFileSync(pluginPath, 'utf8');
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="aqua-claude-mcp.mjs"');
  return res.send(content);
});

adminApiKeysRoutes.post('/admin/api-keys', (req: AuthRequest, res) => {
  const parsed = createKeySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid API key payload.' });
  }

  const cleanName = sanitizePlainText(parsed.data.name, 80);
  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Key name must contain at least 2 valid characters.' });
  }

  const cleanDescription = sanitizePlainText(parsed.data.description || '', 240);
  const expiresAt = resolveExpiresAt(parsed.data.expiresInDays, parsed.data.expiresAt) ?? null;
  const allowedIps = normalizeAllowedIps(parsed.data.allowedIps);

  const created = createApiKey({
    name: cleanName,
    description: cleanDescription,
    scope: parsed.data.scope,
    createdByUid: req.currentUser!.uid,
    authorUid: parsed.data.authorUid || req.currentUser!.uid,
    rateLimitPerMinute: parsed.data.rateLimitPerMinute,
    allowedIps,
    expiresAt,
  });

  recordApiAuditLog({
    apiKeyId: created.apiKey.id,
    apiKeyName: created.apiKey.name,
    actorUid: req.currentUser!.uid,
    method: req.method,
    path: req.originalUrl || req.path,
    action: 'api_key.create',
    targetType: 'api_key',
    targetId: created.apiKey.id,
    changes: {
      scope: created.apiKey.scope,
      authorUid: created.apiKey.authorUid,
      rateLimitPerMinute: created.apiKey.rateLimitPerMinute,
      expiresAt: created.apiKey.expiresAt,
      allowedIps: created.apiKey.allowedIps,
    },
    ipAddress: getClientIp(req),
  });

  return res.status(201).json({
    apiKey: created.apiKey,
    rawKey: created.rawKey,
  });
});

adminApiKeysRoutes.patch('/admin/api-keys/:id', (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const parsed = updateKeySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid key update payload.' });
  }

  const cleanName =
    parsed.data.name !== undefined ? sanitizePlainText(parsed.data.name, 80) : undefined;
  if (cleanName !== undefined && cleanName.length < 2) {
    return res.status(400).json({ error: 'Key name must contain at least 2 valid characters.' });
  }

  const cleanDescription =
    parsed.data.description !== undefined
      ? sanitizePlainText(parsed.data.description, 240)
      : undefined;
  const nextExpiresAt = resolveExpiresAt(parsed.data.expiresInDays, parsed.data.expiresAt);

  const updated = updateApiKey(
    id,
    {
      name: cleanName,
      description: cleanDescription,
      scope: parsed.data.scope,
      rateLimitPerMinute: parsed.data.rateLimitPerMinute,
      allowedIps: parsed.data.allowedIps,
      expiresAt: nextExpiresAt,
    },
    req.currentUser!.uid,
    getClientIp(req),
  );

  if (!updated) {
    return res.status(404).json({ error: 'API key not found.' });
  }

  return res.json({ apiKey: updated });
});

adminApiKeysRoutes.post('/admin/api-keys/:id/rotate', (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const rotated = rotateApiKey(id, req.currentUser!.uid, getClientIp(req));
  if (!rotated) {
    return res.status(404).json({ error: 'API key not found.' });
  }
  return res.json({
    apiKey: rotated.apiKey,
    rawKey: rotated.rawKey,
  });
});

adminApiKeysRoutes.post('/admin/api-keys/:id/revoke', (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const revoked = revokeApiKey(id, req.currentUser!.uid, getClientIp(req));
  if (!revoked) {
    return res.status(404).json({ error: 'API key not found.' });
  }
  return res.json({ apiKey: revoked });
});

adminApiKeysRoutes.delete('/admin/api-keys/inactive', (req: AuthRequest, res) => {
  const result = purgeInactiveApiKeys(req.currentUser!.uid, getClientIp(req));
  return res.json(result);
});

adminApiKeysRoutes.delete('/admin/api-keys/:id', (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const revoked = revokeApiKey(id, req.currentUser!.uid, getClientIp(req));
  if (!revoked) {
    return res.status(404).json({ error: 'API key not found.' });
  }
  return res.json({ apiKey: revoked });
});
