import { Router } from 'express';
import crypto from 'node:crypto';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import { sqlite, withTransaction } from '../db.ts';
import { createSponsoredAdSchema, updateSponsoredAdSchema } from '../../src/shared/validators.ts';
import { AD_CAMPAIGN_PLANS, type AdCampaignTier } from '../../src/shared/pricing.ts';
import { chargeUserFeeTx, PaymentError } from './paymentRoutes.ts';
import type {
  AdPlacementDivision,
  SponsoredAdPost,
  SponsoredAdStatus,
} from '../../src/shared/types.ts';

export const adsRoutes = Router();

function mapAdRow(row: Record<string, any>, likedIds?: Set<string>): SponsoredAdPost {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid),
    ownerUsername: String(row.owner_username || ''),
    ownerDisplayName: String(row.owner_display_name || ''),
    ownerAvatarUrl: String(row.owner_avatar_url || ''),
    sponsorName: String(row.sponsor_name || ''),
    title: String(row.title || ''),
    body: String(row.body || ''),
    mediaUrl: String(row.media_url || ''),
    destinationUrl: String(row.destination_url || ''),
    ctaLabel: String(row.cta_label || 'Learn More'),
    division: (['all', 'entertainment', 'technology'].includes(row.division)
      ? row.division
      : 'all') as AdPlacementDivision,
    category: String(row.category || ''),
    status: (row.status === 'paused' ? 'paused' : 'active') as SponsoredAdStatus,
    campaignTier: (['starter', 'spotlight', 'takeover'].includes(row.campaign_tier)
      ? row.campaign_tier
      : 'starter') as AdCampaignTier,
    feePaidCents: Number(row.fee_paid_cents || 0),
    paymentTransactionId: String(row.payment_transaction_id || ''),
    impressionsCount: Number(row.impressions_count || 0),
    clicksCount: Number(row.clicks_count || 0),
    likesCount: Number(row.likes_count || 0),
    isLiked: likedIds ? likedIds.has(String(row.id)) : false,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function getUserLikedAdIds(uid?: string): Set<string> {
  if (!uid) return new Set();
  const rows = sqlite
    .prepare('SELECT ad_id FROM sponsored_post_likes WHERE user_uid = ?')
    .all(uid) as Array<{ ad_id: string }>;
  return new Set(rows.map((r) => r.ad_id));
}

adsRoutes.get('/ads', optionalAuth, (req: AuthRequest, res) => {
  const division = String(req.query.division || 'all').trim();
  const mine = req.query.mine === '1' || req.query.mine === 'true';
  const statusFilter = String(req.query.status || (mine ? 'all' : 'active')).trim();

  if (mine) {
    if (!req.currentUser) {
      return res.status(401).json({ error: 'Authentication required to view your sponsored ads.' });
    }
    const conditions = ['owner_uid = ?'];
    const params: any[] = [req.currentUser.uid];
    if (statusFilter === 'active' || statusFilter === 'paused') {
      conditions.push('status = ?');
      params.push(statusFilter);
    }
    const rows = sqlite
      .prepare(`SELECT * FROM sponsored_posts WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC`)
      .all(...params) as Array<Record<string, any>>;
    const likedIds = getUserLikedAdIds(req.currentUser.uid);
    return res.json({ ads: rows.map((r) => mapAdRow(r, likedIds)) });
  }

  const conditions: string[] = [];
  const params: any[] = [];

  if (statusFilter === 'all') {
    if (req.currentUser?.role === 'admin') {
      // Admin may inspect all statuses
    } else {
      conditions.push("status = 'active'");
    }
  } else if (statusFilter === 'paused') {
    if (req.currentUser?.role === 'admin') {
      conditions.push("status = 'paused'");
    } else {
      conditions.push("status = 'active'");
    }
  } else {
    conditions.push("status = 'active'");
  }

  if (division === 'entertainment' || division === 'technology') {
    conditions.push("(division = 'all' OR division = ?)");
    params.push(division);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = sqlite
    .prepare(`SELECT * FROM sponsored_posts ${whereClause} ORDER BY created_at DESC LIMIT 40`)
    .all(...params) as Array<Record<string, any>>;

  const likedIds = getUserLikedAdIds(req.currentUser?.uid);
  return res.json({ ads: rows.map((r) => mapAdRow(r, likedIds)) });
});

adsRoutes.post('/ads', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  if (user.is_suspended) {
    return res.status(403).json({ error: 'Account is restricted from publishing sponsored ads.' });
  }

  const parsed = createSponsoredAdSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sponsored ad payload.' });
  }

  const d = parsed.data;
  const now = new Date().toISOString();
  const id = `ad_${crypto.randomBytes(6).toString('hex')}`;
  const plan = AD_CAMPAIGN_PLANS[d.campaignTier];

  const ownerRow = sqlite
    .prepare('SELECT avatar_url FROM users WHERE uid = ?')
    .get(user.uid) as { avatar_url?: string } | undefined;

  const ownerUsername = user.username || user.display_name.toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'creator';
  const ownerAvatarUrl = ownerRow?.avatar_url || '';

  try {
    const result = withTransaction(() => {
      const transaction = chargeUserFeeTx({
        userUid: user.uid,
        purpose: 'sponsored_ad',
        tier: d.campaignTier,
        targetId: id,
        description: `Sponsored Ad (${plan.name}): ${d.title.slice(0, 80)}`,
        paymentMethodId: d.paymentMethodId,
        googlePayReceipt: d.googlePayReceipt,
      });

      sqlite
        .prepare(
          `INSERT INTO sponsored_posts (
            id, owner_uid, owner_username, owner_display_name, owner_avatar_url,
            sponsor_name, title, body, media_url, destination_url, cta_label,
            division, category, status, campaign_tier, fee_paid_cents, payment_transaction_id,
            impressions_count, clicks_count, likes_count,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
        )
        .run(
          id,
          user.uid,
          ownerUsername,
          user.display_name,
          ownerAvatarUrl,
          d.sponsorName,
          d.title,
          d.body,
          d.mediaUrl || '',
          d.destinationUrl,
          d.ctaLabel,
          d.division,
          d.category,
          d.status,
          d.campaignTier,
          transaction.amountCents,
          transaction.id,
          now,
          now,
        );

      const created = sqlite.prepare('SELECT * FROM sponsored_posts WHERE id = ?').get(id) as Record<string, any>;
      return { ad: mapAdRow(created), transaction };
    });

    return res.status(201).json(result);
  } catch (err: any) {
    if (err instanceof PaymentError) {
      return res.status(err.status).json({ error: err.message });
    }
    return res.status(500).json({ error: err?.message || 'Unable to publish sponsored ad.' });
  }
});

adsRoutes.patch('/ads/:id', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT * FROM sponsored_posts WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;

  if (!existing) {
    return res.status(404).json({ error: 'Sponsored ad not found.' });
  }
  if (existing.owner_uid !== user.uid && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the ad creator or an admin can modify this ad.' });
  }

  const parsed = updateSponsoredAdSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
  }

  const d = parsed.data;
  const now = new Date().toISOString();

  sqlite
    .prepare(
      `UPDATE sponsored_posts SET
        sponsor_name = COALESCE(?, sponsor_name),
        title = COALESCE(?, title),
        body = COALESCE(?, body),
        media_url = COALESCE(?, media_url),
        destination_url = COALESCE(?, destination_url),
        cta_label = COALESCE(?, cta_label),
        division = COALESCE(?, division),
        category = COALESCE(?, category),
        status = COALESCE(?, status),
        updated_at = ?
      WHERE id = ?`,
    )
    .run(
      d.sponsorName ?? null,
      d.title ?? null,
      d.body ?? null,
      d.mediaUrl ?? null,
      d.destinationUrl ?? null,
      d.ctaLabel ?? null,
      d.division ?? null,
      d.category ?? null,
      d.status ?? null,
      now,
      id,
    );

  const updated = sqlite.prepare('SELECT * FROM sponsored_posts WHERE id = ?').get(id) as Record<string, any>;
  const likedIds = getUserLikedAdIds(user.uid);
  return res.json({ ad: mapAdRow(updated, likedIds) });
});

adsRoutes.delete('/ads/:id', requireAuth, (req: AuthRequest, res) => {
  const user = req.currentUser!;
  const id = String(req.params.id || '').trim();
  const existing = sqlite.prepare('SELECT owner_uid FROM sponsored_posts WHERE id = ?').get(id) as
    | { owner_uid: string }
    | undefined;

  if (!existing) {
    return res.status(404).json({ error: 'Sponsored ad not found.' });
  }
  if (existing.owner_uid !== user.uid && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only the ad creator or an admin can delete this ad.' });
  }

  sqlite.prepare('DELETE FROM sponsored_posts WHERE id = ?').run(id);
  return res.json({ deleted: true });
});

adsRoutes.post('/ads/:id/impression', (req, res) => {
  const id = String(req.params.id || '').trim();
  const row = sqlite.prepare('SELECT id, status FROM sponsored_posts WHERE id = ?').get(id) as
    | { id: string; status: string }
    | undefined;
  if (!row) {
    return res.status(404).json({ error: 'Sponsored ad not found.' });
  }
  if (row.status === 'active') {
    sqlite.prepare('UPDATE sponsored_posts SET impressions_count = impressions_count + 1 WHERE id = ?').run(id);
  }
  const updated = sqlite.prepare('SELECT impressions_count FROM sponsored_posts WHERE id = ?').get(id) as {
    impressions_count: number;
  };
  return res.json({ impressionsCount: Number(updated?.impressions_count || 0) });
});

adsRoutes.post('/ads/:id/click', (req, res) => {
  const id = String(req.params.id || '').trim();
  const row = sqlite.prepare('SELECT id FROM sponsored_posts WHERE id = ?').get(id) as { id: string } | undefined;
  if (!row) {
    return res.status(404).json({ error: 'Sponsored ad not found.' });
  }
  sqlite.prepare('UPDATE sponsored_posts SET clicks_count = clicks_count + 1 WHERE id = ?').run(id);
  const updated = sqlite.prepare('SELECT clicks_count FROM sponsored_posts WHERE id = ?').get(id) as {
    clicks_count: number;
  };
  return res.json({ clicksCount: Number(updated?.clicks_count || 0) });
});

adsRoutes.post('/ads/:id/like', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const id = String(req.params.id || '').trim();

  const existing = sqlite.prepare('SELECT id FROM sponsored_posts WHERE id = ?').get(id) as { id: string } | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'Sponsored ad not found.' });
  }

  const result = withTransaction(() => {
    const alreadyLiked = sqlite
      .prepare('SELECT 1 FROM sponsored_post_likes WHERE user_uid = ? AND ad_id = ?')
      .get(uid, id);

    let liked = false;
    if (alreadyLiked) {
      sqlite.prepare('DELETE FROM sponsored_post_likes WHERE user_uid = ? AND ad_id = ?').run(uid, id);
      sqlite
        .prepare('UPDATE sponsored_posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?')
        .run(id);
    } else {
      sqlite
        .prepare('INSERT INTO sponsored_post_likes (user_uid, ad_id, created_at) VALUES (?, ?, ?)')
        .run(uid, id, new Date().toISOString());
      sqlite.prepare('UPDATE sponsored_posts SET likes_count = likes_count + 1 WHERE id = ?').run(id);
      liked = true;
    }

    const row = sqlite.prepare('SELECT likes_count FROM sponsored_posts WHERE id = ?').get(id) as {
      likes_count: number;
    };
    return { liked, likesCount: Number(row?.likes_count || 0) };
  });

  return res.json(result);
});
