import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, type AuthRequest } from '../auth.ts';
import { sqlite, withTransaction } from '../db.ts';
import { newId } from '../helpers.ts';
import { isSafeAssetOrHttpUrl } from '../../src/shared/validators.ts';
import type {
  CollectionDivision,
  CollectionItemType,
  CollectionVisibility,
  UserCollection,
  UserCollectionItem,
} from '../../src/shared/types.ts';

export const collectionRoutes = Router();

const DIVISIONS = ['all', 'entertainment', 'technology'] as const;
const VISIBILITIES = ['public', 'private'] as const;
const ITEM_TYPES = ['post', 'manga', 'project', 'link'] as const;

function isSafeCollectionUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith('/') && !value.startsWith('//')) {
    return true;
  }
  return isSafeAssetOrHttpUrl(value);
}

const createCollectionSchema = z.object({
  title: z.string().trim().min(2, 'Collection title must be at least 2 characters.').max(100),
  description: z.string().trim().max(500).optional().default(''),
  division: z.enum(DIVISIONS).optional().default('all'),
  visibility: z.enum(VISIBILITIES).optional().default('public'),
});

const updateCollectionSchema = z.object({
  title: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  division: z.enum(DIVISIONS).optional(),
  visibility: z.enum(VISIBILITIES).optional(),
});

const addItemSchema = z.object({
  itemType: z.enum(ITEM_TYPES),
  targetId: z.string().trim().max(120).optional().default(''),
  title: z.string().trim().min(1, 'Item title is required.').max(180),
  subtitle: z.string().trim().max(220).optional().default(''),
  url: z
    .string()
    .trim()
    .max(600)
    .optional()
    .default('')
    .refine(isSafeCollectionUrl, 'Invalid item URL.'),
  coverUrl: z
    .string()
    .trim()
    .max(600)
    .optional()
    .default('')
    .refine((val) => val === '' || isSafeAssetOrHttpUrl(val), 'Invalid cover image URL.'),
  note: z.string().trim().max(320).optional().default(''),
});

function mapCollectionRow(row: Record<string, any>): UserCollection {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid),
    ownerUsername: String(row.owner_username || ''),
    ownerDisplayName: String(row.owner_display_name || ''),
    ownerAvatarUrl: String(row.owner_avatar_url || ''),
    title: String(row.title),
    description: String(row.description || ''),
    division: (DIVISIONS.includes(row.division) ? row.division : 'all') as CollectionDivision,
    visibility: (VISIBILITIES.includes(row.visibility) ? row.visibility : 'public') as CollectionVisibility,
    itemsCount: Number(row.items_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapItemRow(row: Record<string, any>): UserCollectionItem {
  return {
    id: String(row.id),
    collectionId: String(row.collection_id),
    itemType: (ITEM_TYPES.includes(row.item_type) ? row.item_type : 'link') as CollectionItemType,
    targetId: String(row.target_id || ''),
    title: String(row.title),
    subtitle: String(row.subtitle || ''),
    url: String(row.url || ''),
    coverUrl: String(row.cover_url || ''),
    note: String(row.note || ''),
    createdAt: String(row.created_at),
  };
}

function lookupOwnerProfile(uid: string, fallbackUsername?: string, fallbackDisplay?: string, fallbackAvatar?: string) {
  const userRow = sqlite
    .prepare('SELECT username, display_name, avatar_url FROM users WHERE uid = ? LIMIT 1')
    .get(uid) as { username?: string; display_name?: string; avatar_url?: string } | undefined;
  return {
    username: String(userRow?.username || fallbackUsername || 'member'),
    displayName: String(userRow?.display_name || fallbackDisplay || 'Aqua Member'),
    avatarUrl: String(userRow?.avatar_url || fallbackAvatar || ''),
  };
}

collectionRoutes.get('/collections', optionalAuth, (req: AuthRequest, res) => {
  const mineOnly = req.query.mine === '1';
  const division = String(req.query.division || 'all').trim();
  const ownerUid = String(req.query.ownerUid || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();
  const viewerUid = req.currentUser?.uid || '';

  if (mineOnly && !viewerUid) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (mineOnly) {
    conditions.push('owner_uid = ?');
    params.push(viewerUid);
  } else if (ownerUid) {
    conditions.push('owner_uid = ?');
    params.push(ownerUid);
    if (ownerUid !== viewerUid) {
      conditions.push("visibility = 'public'");
    }
  } else {
    conditions.push("visibility = 'public'");
  }

  if (division !== 'all' && (division === 'entertainment' || division === 'technology')) {
    conditions.push('(division = ? OR division = ?)');
    params.push(division, 'all');
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = sqlite
    .prepare(`SELECT * FROM user_collections ${where} ORDER BY updated_at DESC LIMIT 60`)
    .all(...params) as Array<Record<string, any>>;

  let collections = rows.map(mapCollectionRow);
  if (q) {
    collections = collections.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.ownerUsername.toLowerCase().includes(q) ||
        c.ownerDisplayName.toLowerCase().includes(q),
    );
  }

  return res.json({ collections });
});

collectionRoutes.get('/collections/:id', optionalAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '');
  const row = sqlite.prepare('SELECT * FROM user_collections WHERE id = ? LIMIT 1').get(id) as
    | Record<string, any>
    | undefined;
  if (!row) {
    return res.status(404).json({ error: 'Collection not found' });
  }
  const viewerUid = req.currentUser?.uid || '';
  if (row.visibility === 'private' && row.owner_uid !== viewerUid && req.currentUser?.role !== 'admin') {
    return res.status(403).json({ error: 'This collection is private' });
  }

  const itemRows = sqlite
    .prepare('SELECT * FROM user_collection_items WHERE collection_id = ? ORDER BY created_at DESC LIMIT 200')
    .all(id) as Array<Record<string, any>>;

  const collection = mapCollectionRow(row);
  collection.items = itemRows.map(mapItemRow);
  return res.json({ collection });
});

collectionRoutes.post('/collections', requireAuth, (req: AuthRequest, res) => {
  const parsed = createCollectionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid collection payload' });
  }

  const uid = req.currentUser!.uid;
  const owner = lookupOwnerProfile(
    uid,
    typeof req.body?.ownerUsername === 'string' ? req.body.ownerUsername : undefined,
    req.currentUser?.display_name || req.authToken?.name,
    typeof req.authToken?.picture === 'string' ? req.authToken.picture : undefined,
  );
  const id = newId('col');
  const now = new Date().toISOString();

  sqlite
    .prepare(
      `INSERT INTO user_collections (
        id, owner_uid, owner_username, owner_display_name, owner_avatar_url,
        title, description, division, visibility, items_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(
      id,
      uid,
      owner.username,
      owner.displayName,
      owner.avatarUrl,
      parsed.data.title,
      parsed.data.description,
      parsed.data.division,
      parsed.data.visibility,
      now,
      now,
    );

  const created = sqlite.prepare('SELECT * FROM user_collections WHERE id = ?').get(id) as Record<string, any>;
  return res.status(201).json({ collection: mapCollectionRow(created) });
});

collectionRoutes.patch('/collections/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '');
  const existing = sqlite.prepare('SELECT * FROM user_collections WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Collection not found' });
  if (existing.owner_uid !== req.currentUser!.uid && req.currentUser?.role !== 'admin') {
    return res.status(403).json({ error: 'You do not have permission to edit this collection' });
  }

  const parsed = updateCollectionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
  }

  const now = new Date().toISOString();
  sqlite
    .prepare(
      `UPDATE user_collections
       SET title = ?, description = ?, division = ?, visibility = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      parsed.data.title ?? existing.title,
      parsed.data.description ?? existing.description,
      parsed.data.division ?? existing.division,
      parsed.data.visibility ?? existing.visibility,
      now,
      id,
    );

  const updated = sqlite.prepare('SELECT * FROM user_collections WHERE id = ?').get(id) as Record<string, any>;
  return res.json({ collection: mapCollectionRow(updated) });
});

collectionRoutes.delete('/collections/:id', requireAuth, (req: AuthRequest, res) => {
  const id = String(req.params.id || '');
  const existing = sqlite.prepare('SELECT * FROM user_collections WHERE id = ?').get(id) as
    | Record<string, any>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Collection not found' });
  if (existing.owner_uid !== req.currentUser!.uid && req.currentUser?.role !== 'admin') {
    return res.status(403).json({ error: 'You do not have permission to delete this collection' });
  }

  sqlite.prepare('DELETE FROM user_collections WHERE id = ?').run(id);
  return res.json({ deleted: true });
});

collectionRoutes.post('/collections/:id/items', requireAuth, (req: AuthRequest, res) => {
  const collectionId = String(req.params.id || '');
  const existing = sqlite.prepare('SELECT * FROM user_collections WHERE id = ?').get(collectionId) as
    | Record<string, any>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Collection not found' });
  if (existing.owner_uid !== req.currentUser!.uid && req.currentUser?.role !== 'admin') {
    return res.status(403).json({ error: 'You do not have permission to add items to this collection' });
  }

  const parsed = addItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid item payload' });
  }

  const duplicate = parsed.data.targetId
    ? sqlite
        .prepare(
          'SELECT * FROM user_collection_items WHERE collection_id = ? AND item_type = ? AND target_id = ? LIMIT 1',
        )
        .get(collectionId, parsed.data.itemType, parsed.data.targetId)
    : undefined;
  if (duplicate) {
    return res.status(409).json({ error: 'This item is already saved in the selected collection.' });
  }

  const itemId = newId('citem');
  const now = new Date().toISOString();

  withTransaction(() => {
    sqlite
      .prepare(
        `INSERT INTO user_collection_items (
          id, collection_id, item_type, target_id, title, subtitle, url, cover_url, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        itemId,
        collectionId,
        parsed.data.itemType,
        parsed.data.targetId,
        parsed.data.title,
        parsed.data.subtitle,
        parsed.data.url,
        parsed.data.coverUrl,
        parsed.data.note,
        now,
      );

    sqlite
      .prepare(
        `UPDATE user_collections
         SET items_count = (SELECT COUNT(*) FROM user_collection_items WHERE collection_id = ?),
             updated_at = ?
         WHERE id = ?`,
      )
      .run(collectionId, now, collectionId);
  });

  const itemRow = sqlite.prepare('SELECT * FROM user_collection_items WHERE id = ?').get(itemId) as Record<string, any>;
  const colRow = sqlite.prepare('SELECT * FROM user_collections WHERE id = ?').get(collectionId) as Record<string, any>;
  return res.status(201).json({
    item: mapItemRow(itemRow),
    collection: mapCollectionRow(colRow),
  });
});

collectionRoutes.delete('/collections/:id/items/:itemId', requireAuth, (req: AuthRequest, res) => {
  const collectionId = String(req.params.id || '');
  const itemId = String(req.params.itemId || '');
  const existing = sqlite.prepare('SELECT * FROM user_collections WHERE id = ?').get(collectionId) as
    | Record<string, any>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Collection not found' });
  if (existing.owner_uid !== req.currentUser!.uid && req.currentUser?.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const item = sqlite
    .prepare('SELECT * FROM user_collection_items WHERE id = ? AND collection_id = ?')
    .get(itemId, collectionId);
  if (!item) return res.status(404).json({ error: 'Collection item not found' });

  const now = new Date().toISOString();
  withTransaction(() => {
    sqlite.prepare('DELETE FROM user_collection_items WHERE id = ? AND collection_id = ?').run(itemId, collectionId);
    sqlite
      .prepare(
        `UPDATE user_collections
         SET items_count = (SELECT COUNT(*) FROM user_collection_items WHERE collection_id = ?),
             updated_at = ?
         WHERE id = ?`,
      )
      .run(collectionId, now, collectionId);
  });

  return res.json({ deleted: true });
});
