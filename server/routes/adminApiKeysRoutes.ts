import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth, type AuthRequest } from '../auth.ts';
import { getClientIp } from '../middleware/apiV1Security.ts';
import {
  createApiKey,
  listApiAuditLogs,
  listApiKeys,
  recordApiAuditLog,
  resolveAuthorAccount,
  revokeApiKey,
  rotateApiKey,
} from '../services/apiKeyService.ts';
import { sanitizePlainText } from '../services/sanitize.ts';

export const adminApiKeysRoutes = Router();

adminApiKeysRoutes.use('/admin/api-keys', requireAuth, requireAdmin);

const createKeySchema = z.object({
  name: z.string().trim().min(2, 'Key name must be at least 2 characters.').max(80),
  scope: z.enum(['read-only', 'read-write']).default('read-only'),
  authorUid: z.string().trim().max(128).optional(),
  rateLimitPerMinute: z.number().int().min(1).max(10000).optional(),
});

adminApiKeysRoutes.get('/admin/api-keys', (req: AuthRequest, res) => {
  const limit = Math.max(1, Math.min(200, Number.parseInt(String(req.query.logLimit || '40'), 10) || 40));
  return res.json({
    keys: listApiKeys(),
    auditLogs: listApiAuditLogs(limit),
    defaultAuthorUid: resolveAuthorAccount(req.currentUser?.uid),
  });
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

  const created = createApiKey({
    name: cleanName,
    scope: parsed.data.scope,
    createdByUid: req.currentUser!.uid,
    authorUid: parsed.data.authorUid || req.currentUser!.uid,
    rateLimitPerMinute: parsed.data.rateLimitPerMinute,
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
    },
    ipAddress: getClientIp(req),
  });

  return res.status(201).json({
    apiKey: created.apiKey,
    rawKey: created.rawKey,
  });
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

adminApiKeysRoutes.delete('/admin/api-keys/:id', (req: AuthRequest, res) => {
  const id = String(req.params.id || '').trim();
  const revoked = revokeApiKey(id, req.currentUser!.uid, getClientIp(req));
  if (!revoked) {
    return res.status(404).json({ error: 'API key not found.' });
  }
  return res.json({ apiKey: revoked });
});
