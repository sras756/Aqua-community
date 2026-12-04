import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { NextFunction, Request, Response } from 'express';
import { sqlite } from './db.ts';

function resolveFirebaseProjectId(): string {
  const fromEnv = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  )
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .replace(/\.(firebaseapp\.com|web\.app|appspot\.com)$/i, '');
  if (fromEnv) return fromEnv;

  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    } catch {
      // ignore invalid local config
    }
  }
  return '';
}

if (!getApps().length) {
  const projectId = resolveFirebaseProjectId();
  initializeApp(projectId ? { projectId } : undefined);
}

export const adminAuth = getAuth();

const INITIAL_ADMIN_EMAIL = 'srasmarkhor7289@gmail.com';

const DEFAULT_PRIVACY = JSON.stringify({
  profileVisibility: 'public',
  watchlistVisibility: 'public',
  dmPermission: 'everyone',
  showOnlineStatus: true,
  autoRevealSpoilers: false,
});

const DEFAULT_NOTIFICATION_PREFS = JSON.stringify({
  replies: true,
  mentions: true,
  votes: true,
  follows: true,
  messages: true,
  moderation: true,
});

export interface AuthenticatedUserRow {
  uid: string;
  username: string | null;
  display_name: string;
  email: string;
  email_verified: number;
  role: 'user' | 'admin';
  is_suspended: number;
}

export interface AuthRequest extends Request {
  authToken?: DecodedIdToken;
  currentUser?: AuthenticatedUserRow;
}

export function syncFirebaseUser(decoded: DecodedIdToken): AuthenticatedUserRow {
  const now = new Date().toISOString();
  const email = decoded.email || '';
  const emailVerified = decoded.email_verified ? 1 : 0;
  const displayName = (decoded.name || email.split('@')[0] || 'Aqua Member').slice(0, 60);
  const avatarUrl = typeof decoded.picture === 'string' ? decoded.picture : '';
  const isInitialAdmin =
    email.toLowerCase() === INITIAL_ADMIN_EMAIL && decoded.email_verified === true;

  const existing = sqlite
    .prepare('SELECT uid, username, display_name, email, email_verified, role, is_suspended FROM users WHERE uid = ?')
    .get(decoded.uid) as AuthenticatedUserRow | undefined;

  if (!existing) {
    const role = isInitialAdmin ? 'admin' : 'user';
    sqlite
      .prepare(
        `INSERT INTO users (
          uid, username, username_lower, display_name, email, email_verified,
          bio, avatar_url, cover_url, reputation, role, is_suspended,
          privacy_json, notification_prefs_json, theme, social_links_json,
          achievements_json, created_at, updated_at
        ) VALUES (?, NULL, NULL, ?, ?, ?, '', ?, '', 0, ?, 0, ?, ?, 'light', '{}', '[]', ?, ?)`,
      )
      .run(
        decoded.uid,
        displayName,
        email,
        emailVerified,
        avatarUrl,
        role,
        DEFAULT_PRIVACY,
        DEFAULT_NOTIFICATION_PREFS,
        now,
        now,
      );

    return {
      uid: decoded.uid,
      username: null,
      display_name: displayName,
      email,
      email_verified: emailVerified,
      role,
      is_suspended: 0,
    };
  }

  const nextRole = isInitialAdmin ? 'admin' : existing.role;
  sqlite
    .prepare(
      `UPDATE users
       SET email = ?, email_verified = ?, role = ?, updated_at = ?
       WHERE uid = ?`,
    )
    .run(email, emailVerified, nextRole, now, decoded.uid);

  return {
    ...existing,
    email,
    email_verified: emailVerified,
    role: nextRole,
  };
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return next();

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authToken = decoded;
    req.currentUser = syncFirebaseUser(decoded);
  } catch {
    // Ignore invalid optional tokens so guest browsing remains accessible
  }
  return next();
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authToken = decoded;
    const userRow = syncFirebaseUser(decoded);
    if (userRow.is_suspended) {
      return res.status(403).json({ error: 'Your account is currently suspended.' });
    }
    req.currentUser = userRow;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireOnboarded(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.currentUser) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (!req.currentUser.username) {
    return res.status(403).json({ error: 'Complete your username selection before performing this action.' });
  }
  return next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.currentUser || req.currentUser.role !== 'admin') {
    return res.status(403).json({ error: 'Platform administrator access required' });
  }
  return next();
}
