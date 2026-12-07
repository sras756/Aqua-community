import type { NextFunction, Request, Response } from 'express';
import {
  verifyBearerApiKey,
  type ApiKeyMetadata,
} from '../services/apiKeyService.ts';

export interface ApiV1Request extends Request {
  apiKey?: ApiKeyMetadata;
  clientIp?: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
const WINDOW_MS = 60_000;

export function clearApiV1RateLimits() {
  rateBuckets.clear();
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 80);
  }
  return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 80);
}

function getAllowedCorsOrigins(): Set<string> {
  const origins = new Set<string>([
    'https://gen-lang-client-0405170912.web.app',
    'https://gen-lang-client-0405170912.firebaseapp.com',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);

  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    origins.add(appUrl);
  }

  const rawList = (process.env.API_V1_CORS_ORIGINS || '').trim();
  if (rawList) {
    for (const entry of rawList.split(',')) {
      const cleaned = entry.trim().replace(/\/+$/, '');
      if (cleaned && cleaned !== '*' && /^https?:\/\//i.test(cleaned)) {
        origins.add(cleaned);
      }
    }
  }

  return origins;
}

export function corsApiV1(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  if (origin) {
    const allowedOrigins = getAllowedCorsOrigins();
    const isAllowed = allowedOrigins.has(origin);
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
    } else if (req.method === 'OPTIONS') {
      return res.status(403).json({ error: 'CORS origin not allowed for /api/v1.' });
    }
  }

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  return next();
}

function applyRateLimit(
  bucketKey: string,
  limit: number,
  res: Response,
): { allowed: boolean } {
  const now = Date.now();
  let bucket = rateBuckets.get(bucketKey);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    rateBuckets.set(bucketKey, bucket);
  }

  if (rateBuckets.size > 5000) {
    for (const [k, b] of rateBuckets.entries()) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
  }

  bucket.count += 1;
  const remaining = Math.max(0, limit - bucket.count);
  const resetSeconds = Math.ceil(bucket.resetAt / 1000);

  res.setHeader('X-RateLimit-Limit', String(limit));
  res.setHeader('X-RateLimit-Remaining', String(remaining));
  res.setHeader('X-RateLimit-Reset', String(resetSeconds));

  if (bucket.count > limit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    return { allowed: false };
  }

  return { allowed: true };
}

export function preAuthRateLimit(req: ApiV1Request, res: Response, next: NextFunction) {
  const ip = getClientIp(req);
  req.clientIp = ip;
  const preLimit = Number.parseInt(process.env.API_V1_PREAUTH_RATE_LIMIT_PER_MIN || '300', 10);
  const effectiveLimit = Number.isFinite(preLimit) && preLimit > 0 ? preLimit : 300;
  const { allowed } = applyRateLimit(`ip:${ip}`, effectiveLimit, res);
  if (!allowed) {
    return res.status(429).json({
      error: 'Too many requests from this IP. Please slow down and retry later.',
    });
  }
  return next();
}

export function requireApiKey(req: ApiV1Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Missing Bearer API key in Authorization header.',
    });
  }

  const rawKey = authHeader.slice('Bearer '.length).trim();
  if (!rawKey) {
    return res.status(401).json({
      error: 'Missing Bearer API key in Authorization header.',
    });
  }

  const clientIp = req.clientIp || getClientIp(req);
  req.clientIp = clientIp;
  const verification = verifyBearerApiKey(rawKey, clientIp);
  if (!verification.valid || !verification.apiKey) {
    if (verification.reason === 'revoked') {
      return res.status(401).json({ error: 'API key has been revoked.' });
    }
    if (verification.reason === 'expired') {
      return res.status(401).json({ error: 'API key has expired.' });
    }
    if (verification.reason === 'ip_not_allowed') {
      return res.status(403).json({ error: 'Client IP address is not allowlisted for this API key.' });
    }
    if (verification.reason === 'suspended') {
      return res.status(403).json({ error: 'Associated author account is suspended.' });
    }
    return res.status(401).json({ error: 'Invalid API key.' });
  }

  req.apiKey = verification.apiKey;
  return next();
}

export function rateLimitApiV1(req: ApiV1Request, res: Response, next: NextFunction) {
  const key = req.apiKey;
  if (!key) {
    return res.status(401).json({ error: 'API key authentication required.' });
  }

  const { allowed } = applyRateLimit(`key:${key.id}`, key.rateLimitPerMinute, res);
  if (!allowed) {
    return res.status(429).json({
      error: `Rate limit exceeded (${key.rateLimitPerMinute} requests per minute).`,
    });
  }

  return next();
}

export function requireWriteScope(req: ApiV1Request, res: Response, next: NextFunction) {
  if (!req.apiKey) {
    return res.status(401).json({ error: 'API key authentication required.' });
  }
  if (req.apiKey.scope !== 'read-write') {
    return res.status(403).json({
      error: 'Forbidden: this endpoint requires a read-write API key scope.',
    });
  }
  return next();
}
