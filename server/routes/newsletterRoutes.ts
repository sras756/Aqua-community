import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, type AuthRequest } from '../auth.ts';
import { safeJsonParse, sqlite } from '../db.ts';
import { newId } from '../helpers.ts';
import type { NewsletterSubscription, NewsletterTopic } from '../../src/shared/types.ts';

export const newsletterRoutes = Router();

const TOPICS = ['community', 'developer', 'manga'] as const;

const subscribeSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(180),
  topics: z.array(z.enum(TOPICS)).min(1, 'Select at least one update topic.').max(3).default(['community']),
  frequency: z.enum(['daily', 'weekly', 'releases']).optional().default('weekly'),
});

function mapSubscriberRow(row: Record<string, any>): NewsletterSubscription {
  return {
    id: String(row.id),
    email: String(row.email),
    topics: safeJsonParse<NewsletterTopic[]>(row.topics_json, ['community']),
    frequency:
      row.frequency === 'daily' || row.frequency === 'releases' ? row.frequency : 'weekly',
    status: row.status === 'unsubscribed' ? 'unsubscribed' : 'active',
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

newsletterRoutes.get('/newsletter/status', optionalAuth, (req: AuthRequest, res) => {
  const emailParam = String(req.query.email || '').trim().toLowerCase();
  const uid = req.currentUser?.uid;

  let row: Record<string, any> | undefined;
  if (emailParam) {
    row = sqlite
      .prepare('SELECT * FROM newsletter_subscribers WHERE LOWER(email) = ?')
      .get(emailParam) as Record<string, any> | undefined;
  } else if (uid) {
    row = sqlite
      .prepare('SELECT * FROM newsletter_subscribers WHERE uid = ? ORDER BY updated_at DESC LIMIT 1')
      .get(uid) as Record<string, any> | undefined;
  }

  return res.json({
    subscription: row ? mapSubscriberRow(row) : null,
  });
});

newsletterRoutes.post('/newsletter/subscribe', optionalAuth, (req: AuthRequest, res) => {
  const parsed = subscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid newsletter input.' });
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const topics = Array.from(new Set(parsed.data.topics));
  const frequency = parsed.data.frequency;
  const uid = req.currentUser?.uid || null;
  const now = new Date().toISOString();

  const existing = sqlite
    .prepare('SELECT * FROM newsletter_subscribers WHERE LOWER(email) = ?')
    .get(normalizedEmail) as Record<string, any> | undefined;

  if (existing) {
    sqlite
      .prepare(
        `UPDATE newsletter_subscribers
         SET uid = COALESCE(?, uid),
             topics_json = ?,
             frequency = ?,
             status = 'active',
             updated_at = ?
         WHERE id = ?`,
      )
      .run(uid, JSON.stringify(topics), frequency, now, existing.id);

    const updated = sqlite
      .prepare('SELECT * FROM newsletter_subscribers WHERE id = ?')
      .get(existing.id) as Record<string, any>;

    return res.json({
      subscription: mapSubscriberRow(updated),
      reactivated: existing.status === 'unsubscribed',
    });
  }

  const id = newId('sub');
  sqlite
    .prepare(
      `INSERT INTO newsletter_subscribers (id, email, uid, topics_json, frequency, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .run(id, normalizedEmail, uid, JSON.stringify(topics), frequency, now, now);

  const created = sqlite
    .prepare('SELECT * FROM newsletter_subscribers WHERE id = ?')
    .get(id) as Record<string, any>;

  return res.status(201).json({
    subscription: mapSubscriberRow(created),
    reactivated: false,
  });
});

newsletterRoutes.post('/newsletter/unsubscribe', optionalAuth, (req: AuthRequest, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const uid = req.currentUser?.uid;

  if (!email && !uid) {
    return res.status(400).json({ error: 'Provide an email address to unsubscribe.' });
  }

  const now = new Date().toISOString();
  if (email) {
    const existing = sqlite
      .prepare('SELECT * FROM newsletter_subscribers WHERE LOWER(email) = ?')
      .get(email) as Record<string, any> | undefined;
    if (!existing) {
      return res.status(404).json({ error: 'No newsletter subscription found for that email.' });
    }
    sqlite
      .prepare("UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ? WHERE id = ?")
      .run(now, existing.id);
    const updated = sqlite
      .prepare('SELECT * FROM newsletter_subscribers WHERE id = ?')
      .get(existing.id) as Record<string, any>;
    return res.json({ subscription: mapSubscriberRow(updated) });
  }

  const existingByUid = sqlite
    .prepare('SELECT * FROM newsletter_subscribers WHERE uid = ? LIMIT 1')
    .get(uid!) as Record<string, any> | undefined;
  if (!existingByUid) {
    return res.status(404).json({ error: 'No active newsletter subscription found.' });
  }
  sqlite
    .prepare("UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ? WHERE id = ?")
    .run(now, existingByUid.id);
  const updated = sqlite
    .prepare('SELECT * FROM newsletter_subscribers WHERE id = ?')
    .get(existingByUid.id) as Record<string, any>;
  return res.json({ subscription: mapSubscriberRow(updated) });
});
