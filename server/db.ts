import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const configuredDbPath = (process.env.AQUA_DB_PATH || '').trim();
const DB_PATH = configuredDbPath || path.join(DATA_DIR, 'aqua.db');

if (DB_PATH !== ':memory:') {
  const dbDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const sqlite = new DatabaseSync(DB_PATH);

sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

sqlite.exec(`
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  username TEXT UNIQUE,
  username_lower TEXT UNIQUE,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  email_verified INTEGER NOT NULL DEFAULT 0,
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',
  reputation INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'user',
  is_suspended INTEGER NOT NULL DEFAULT 0,
  privacy_json TEXT NOT NULL,
  notification_prefs_json TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT 'light',
  social_links_json TEXT NOT NULL,
  achievements_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS follows (
  follower_uid TEXT NOT NULL,
  following_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (follower_uid, following_uid)
);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_uid TEXT NOT NULL,
  blocked_uid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocker_uid, blocked_uid)
);

CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  division TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  icon_url TEXT NOT NULL DEFAULT '',
  banner_url TEXT NOT NULL DEFAULT '',
  rules_json TEXT NOT NULL DEFAULT '[]',
  visibility TEXT NOT NULL DEFAULT 'public',
  join_policy TEXT NOT NULL DEFAULT 'open',
  post_approval_required INTEGER NOT NULL DEFAULT 0,
  allowed_post_types_json TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  member_count INTEGER NOT NULL DEFAULT 1,
  post_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  community_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  PRIMARY KEY (community_id, user_uid)
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  community_id TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  post_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  flair TEXT NOT NULL DEFAULT '',
  is_spoiler INTEGER NOT NULL DEFAULT 0,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_locked INTEGER NOT NULL DEFAULT 0,
  approval_status TEXT NOT NULL DEFAULT 'approved',
  media_urls_json TEXT NOT NULL DEFAULT '[]',
  link_url TEXT NOT NULL DEFAULT '',
  link_preview_json TEXT,
  code_snippet_json TEXT,
  poll_json TEXT,
  vibe_prompt_json TEXT,
  devlog_json TEXT,
  drive_attachment_json TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  upvotes INTEGER NOT NULL DEFAULT 0,
  downvotes INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  reactions_json TEXT NOT NULL DEFAULT '{"helpful":0,"insightful":0,"fire":0,"heart":0}',
  is_deleted INTEGER NOT NULL DEFAULT 0,
  edited_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_posts_community_created ON posts(community_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_score ON posts(score DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS votes (
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  value INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (target_type, target_id, user_uid)
);

CREATE TABLE IF NOT EXISTS poll_votes (
  post_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  option_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_uid)
);

CREATE TABLE IF NOT EXISTS post_reactions (
  post_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  reaction TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_uid)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  user_uid TEXT NOT NULL,
  post_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_uid, post_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  parent_id TEXT,
  root_comment_id TEXT,
  depth INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  edited_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS watchlists (
  id TEXT PRIMARY KEY,
  user_uid TEXT NOT NULL,
  media_type TEXT NOT NULL,
  title TEXT NOT NULL,
  cover_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  total_episodes INTEGER,
  rating INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  is_favourite INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'public',
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  community_id TEXT,
  title TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  tech_stack_json TEXT NOT NULL DEFAULT '[]',
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  github_url TEXT NOT NULL DEFAULT '',
  demo_url TEXT NOT NULL DEFAULT '',
  screenshots_json TEXT NOT NULL DEFAULT '[]',
  drive_attachment_json TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  creator_uid TEXT NOT NULL,
  last_message_at TEXT,
  last_message_preview TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversation_participants (
  conversation_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  last_read_at TEXT,
  typing_until TEXT,
  PRIMARY KEY (conversation_id, user_uid)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_uid TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  attachment_name TEXT,
  drive_attachment_json TEXT,
  reply_to_id TEXT,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  edited_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_uid TEXT NOT NULL,
  type TEXT NOT NULL,
  actor_uid TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '/',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_uid TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  community_id TEXT,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  resolved_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  user_uid TEXT,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mod_logs (
  id TEXT PRIMARY KEY,
  community_id TEXT,
  actor_uid TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  author_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS semantic_index (
  doc_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  doc_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT 'general',
  matched_context TEXT NOT NULL DEFAULT '',
  vector_json TEXT NOT NULL,
  model TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_semantic_kind ON semantic_index(kind, updated_at DESC);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('read-only', 'read-write')),
  author_uid TEXT NOT NULL,
  created_by_uid TEXT NOT NULL,
  rate_limit_per_min INTEGER NOT NULL DEFAULT 120,
  rotated_from_id TEXT,
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);

CREATE TABLE IF NOT EXISTS api_audit_logs (
  id TEXT PRIMARY KEY,
  api_key_id TEXT,
  api_key_name TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  changes_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_audit_created ON api_audit_logs(created_at DESC);
`);

function ensureColumn(
  table: 'posts' | 'comments' | 'api_keys',
  column: string,
  definition: string,
) {
  const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('posts', 'slug', 'TEXT');
ensureColumn('posts', 'tags_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('posts', 'status', "TEXT NOT NULL DEFAULT 'published'");
ensureColumn('comments', 'status', "TEXT NOT NULL DEFAULT 'approved'");
ensureColumn('api_keys', 'description', "TEXT NOT NULL DEFAULT ''");
ensureColumn('api_keys', 'allowed_ips_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('api_keys', 'expires_at', 'TEXT');
ensureColumn('api_keys', 'request_count', 'INTEGER NOT NULL DEFAULT 0');

sqlite.exec(`
CREATE UNIQUE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_posts_status_created ON posts(status, is_deleted, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_status ON comments(post_id, status, is_deleted, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_api_keys_revoked_expires ON api_keys(revoked_at, expires_at);

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  uid TEXT,
  topics_json TEXT NOT NULL DEFAULT '["community"]',
  frequency TEXT NOT NULL DEFAULT 'weekly',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_newsletter_uid ON newsletter_subscribers(uid);
CREATE INDEX IF NOT EXISTS idx_newsletter_status ON newsletter_subscribers(status);

CREATE TABLE IF NOT EXISTS pagespeed_cache (
  cache_key TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  strategy TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS manga_series (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  author_uid TEXT NOT NULL,
  author_username TEXT NOT NULL,
  author_display_name TEXT NOT NULL,
  author_avatar_url TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  format TEXT NOT NULL,
  reading_mode TEXT NOT NULL DEFAULT 'vertical',
  status TEXT NOT NULL DEFAULT 'Ongoing',
  genres_json TEXT NOT NULL DEFAULT '[]',
  synopsis TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',
  is_mature INTEGER NOT NULL DEFAULT 0,
  views_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0,
  chapters_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_manga_series_format ON manga_series(format, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_manga_series_author ON manga_series(author_uid, updated_at DESC);

CREATE TABLE IF NOT EXISTS manga_chapters (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL,
  chapter_number REAL NOT NULL,
  title TEXT NOT NULL,
  author_note TEXT NOT NULL DEFAULT '',
  pages_json TEXT NOT NULL DEFAULT '[]',
  views_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (series_id) REFERENCES manga_series(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_manga_chapters_series ON manga_chapters(series_id, chapter_number ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS manga_bookmarks (
  user_uid TEXT NOT NULL,
  series_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_uid, series_id),
  FOREIGN KEY (series_id) REFERENCES manga_series(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS manga_progress (
  user_uid TEXT NOT NULL,
  series_id TEXT NOT NULL,
  last_chapter_id TEXT NOT NULL,
  last_page_index INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_uid, series_id),
  FOREIGN KEY (series_id) REFERENCES manga_series(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public_system_profiles (
  uid TEXT PRIMARY KEY,
  username TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  creator_focus TEXT NOT NULL DEFAULT 'member',
  public_headline TEXT NOT NULL DEFAULT '',
  show_in_directory INTEGER NOT NULL DEFAULT 1,
  show_watchlists INTEGER NOT NULL DEFAULT 1,
  show_manga_works INTEGER NOT NULL DEFAULT 1,
  show_showcase_projects INTEGER NOT NULL DEFAULT 1,
  show_reputation INTEGER NOT NULL DEFAULT 1,
  allow_search_indexing INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_public_system_dir ON public_system_profiles(show_in_directory, updated_at DESC);

CREATE TABLE IF NOT EXISTS sponsored_posts (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  owner_username TEXT NOT NULL DEFAULT '',
  owner_display_name TEXT NOT NULL DEFAULT '',
  owner_avatar_url TEXT NOT NULL DEFAULT '',
  sponsor_name TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  media_url TEXT NOT NULL DEFAULT '',
  destination_url TEXT NOT NULL,
  cta_label TEXT NOT NULL DEFAULT 'Learn More',
  division TEXT NOT NULL DEFAULT 'all',
  category TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  impressions_count INTEGER NOT NULL DEFAULT 0,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sponsored_posts_status_div ON sponsored_posts(status, division, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_sponsored_posts_owner ON sponsored_posts(owner_uid, updated_at DESC);

CREATE TABLE IF NOT EXISTS sponsored_post_likes (
  user_uid TEXT NOT NULL,
  ad_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_uid, ad_id),
  FOREIGN KEY (ad_id) REFERENCES sponsored_posts(id) ON DELETE CASCADE
);
`);

export function withTransaction<T>(fn: () => T): T {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    sqlite.exec('COMMIT');
    return result;
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
