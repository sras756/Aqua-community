import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthRequest } from '../auth.ts';
import { sqlite } from '../db.ts';
import { isSafeAssetOrHttpUrl } from '../../src/shared/validators.ts';
import type { CreatorFocus, PublicCreatorProfile } from '../../src/shared/types.ts';

export const publicSystemRoutes = Router();

const CREATOR_FOCUSES = ['member', 'developer', 'manga_artist', 'full_stack'] as const;

const updatePublicSystemSchema = z.object({
  username: z.string().trim().max(40).optional(),
  displayName: z.string().trim().max(60).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(600)
    .refine((v) => v === '' || isSafeAssetOrHttpUrl(v), 'Invalid avatar URL')
    .optional(),
  creatorFocus: z.enum(CREATOR_FOCUSES).default('member'),
  publicHeadline: z.string().trim().max(140).default(''),
  showInDirectory: z.boolean().default(true),
  showWatchlists: z.boolean().default(true),
  showMangaWorks: z.boolean().default(true),
  showShowcaseProjects: z.boolean().default(true),
  showReputation: z.boolean().default(true),
  allowSearchIndexing: z.boolean().default(true),
});

function mapRow(row: Record<string, any>): PublicCreatorProfile {
  return {
    uid: String(row.uid),
    username: String(row.username || ''),
    displayName: String(row.display_name || ''),
    avatarUrl: String(row.avatar_url || ''),
    creatorFocus: (CREATOR_FOCUSES.includes(row.creator_focus)
      ? row.creator_focus
      : 'member') as CreatorFocus,
    publicHeadline: String(row.public_headline || ''),
    showInDirectory: Boolean(row.show_in_directory),
    showWatchlists: Boolean(row.show_watchlists),
    showMangaWorks: Boolean(row.show_manga_works),
    showShowcaseProjects: Boolean(row.show_showcase_projects),
    showReputation: Boolean(row.show_reputation),
    allowSearchIndexing: Boolean(row.allow_search_indexing),
    updatedAt: String(row.updated_at || ''),
  };
}

publicSystemRoutes.get('/public-system/me', requireAuth, (req: AuthRequest, res) => {
  const uid = req.currentUser!.uid;
  const row = sqlite
    .prepare('SELECT * FROM public_system_profiles WHERE uid = ?')
    .get(uid) as Record<string, any> | undefined;

  if (!row) {
    return res.json({
      settings: {
        uid,
        username: req.currentUser!.username || '',
        displayName: req.currentUser!.display_name || '',
        avatarUrl: '',
        creatorFocus: 'member' as CreatorFocus,
        publicHeadline: '',
        showInDirectory: true,
        showWatchlists: true,
        showMangaWorks: true,
        showShowcaseProjects: true,
        showReputation: true,
        allowSearchIndexing: true,
        updatedAt: new Date().toISOString(),
      },
    });
  }

  return res.json({ settings: mapRow(row) });
});

publicSystemRoutes.put('/public-system/me', requireAuth, (req: AuthRequest, res) => {
  const parsed = updatePublicSystemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Public System payload.' });
  }

  const u = req.currentUser!;
  const d = parsed.data;
  const now = new Date().toISOString();

  sqlite
    .prepare(
      `INSERT INTO public_system_profiles (
        uid, username, display_name, avatar_url, creator_focus, public_headline,
        show_in_directory, show_watchlists, show_manga_works, show_showcase_projects,
        show_reputation, allow_search_indexing, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(uid) DO UPDATE SET
        username = COALESCE(NULLIF(excluded.username, ''), public_system_profiles.username),
        display_name = COALESCE(NULLIF(excluded.display_name, ''), public_system_profiles.display_name),
        avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE public_system_profiles.avatar_url END,
        creator_focus = excluded.creator_focus,
        public_headline = excluded.public_headline,
        show_in_directory = excluded.show_in_directory,
        show_watchlists = excluded.show_watchlists,
        show_manga_works = excluded.show_manga_works,
        show_showcase_projects = excluded.show_showcase_projects,
        show_reputation = excluded.show_reputation,
        allow_search_indexing = excluded.allow_search_indexing,
        updated_at = excluded.updated_at`,
    )
    .run(
      u.uid,
      d.username || u.username || '',
      d.displayName || u.display_name || '',
      d.avatarUrl || '',
      d.creatorFocus,
      d.publicHeadline,
      d.showInDirectory ? 1 : 0,
      d.showWatchlists ? 1 : 0,
      d.showMangaWorks ? 1 : 0,
      d.showShowcaseProjects ? 1 : 0,
      d.showReputation ? 1 : 0,
      d.allowSearchIndexing ? 1 : 0,
      now,
    );

  const saved = sqlite
    .prepare('SELECT * FROM public_system_profiles WHERE uid = ?')
    .get(u.uid) as Record<string, any>;

  return res.json({ settings: mapRow(saved) });
});

publicSystemRoutes.get('/public-system/directory', (req, res) => {
  const focus = String(req.query.focus || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  const conditions = ['show_in_directory = 1', "username != ''"];
  const params: string[] = [];

  if (focus && focus !== 'all') {
    conditions.push('creator_focus = ?');
    params.push(focus);
  }

  const rows = sqlite
    .prepare(
      `SELECT * FROM public_system_profiles WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC LIMIT 60`,
    )
    .all(...params) as Array<Record<string, any>>;

  let creators = rows.map(mapRow);
  if (q) {
    creators = creators.filter(
      (c) =>
        c.username.toLowerCase().includes(q) ||
        c.displayName.toLowerCase().includes(q) ||
        c.publicHeadline.toLowerCase().includes(q),
    );
  }

  return res.json({ creators });
});

publicSystemRoutes.get('/public-system/user/:uidOrUsername', (req, res) => {
  const target = String(req.params.uidOrUsername || '').trim();
  const row = sqlite
    .prepare('SELECT * FROM public_system_profiles WHERE uid = ? OR LOWER(username) = LOWER(?) LIMIT 1')
    .get(target, target) as Record<string, any> | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Public profile configuration not found.' });
  }

  const profile = mapRow(row);
  const mangaWorks = profile.showMangaWorks
    ? (sqlite
        .prepare(
          'SELECT id, slug, title, format, status, cover_url, chapters_count, views_count, updated_at FROM manga_series WHERE author_uid = ? ORDER BY updated_at DESC LIMIT 20',
        )
        .all(profile.uid) as Array<Record<string, any>>)
    : [];

  return res.json({
    profile,
    mangaWorks: mangaWorks.map((m) => ({
      id: m.id,
      slug: m.slug,
      title: m.title,
      format: m.format,
      status: m.status,
      coverUrl: m.cover_url,
      chaptersCount: Number(m.chapters_count || 0),
      viewsCount: Number(m.views_count || 0),
      updatedAt: m.updated_at,
    })),
  });
});
