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
  table:
    | 'posts'
    | 'comments'
    | 'api_keys'
    | 'manga_orders'
    | 'manga_products'
    | 'manga_series'
    | 'manga_chapters'
    | 'sponsored_posts'
    | 'payment_methods'
    | 'google_pay_configs',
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

CREATE TABLE IF NOT EXISTS wallet_passes (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  issuer_id TEXT NOT NULL,
  class_id TEXT NOT NULL,
  object_id TEXT NOT NULL,
  pass_type TEXT NOT NULL DEFAULT 'creator',
  card_title TEXT NOT NULL,
  header TEXT NOT NULL,
  subheader TEXT NOT NULL DEFAULT '',
  barcode_value TEXT NOT NULL,
  hero_image_url TEXT NOT NULL DEFAULT '',
  hex_background_color TEXT NOT NULL DEFAULT '#0284c7',
  save_url TEXT NOT NULL DEFAULT '',
  synced_to_google INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wallet_passes_owner ON wallet_passes(owner_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS manga_products (
  id TEXT PRIMARY KEY,
  series_id TEXT,
  series_slug TEXT NOT NULL DEFAULT '',
  series_title TEXT NOT NULL DEFAULT '',
  seller_uid TEXT NOT NULL,
  seller_username TEXT NOT NULL DEFAULT '',
  seller_display_name TEXT NOT NULL DEFAULT '',
  seller_avatar_url TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  edition_type TEXT NOT NULL DEFAULT 'digital_volume',
  format TEXT NOT NULL DEFAULT 'Manga',
  price_cents INTEGER NOT NULL,
  compare_at_price_cents INTEGER,
  currency TEXT NOT NULL DEFAULT 'USD',
  cover_url TEXT NOT NULL DEFAULT '',
  checkout_url TEXT NOT NULL DEFAULT '',
  inventory_count INTEGER,
  sold_count INTEGER NOT NULL DEFAULT 0,
  revenue_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_manga_products_status ON manga_products(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_manga_products_seller ON manga_products(seller_uid, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_manga_products_series ON manga_products(series_id, status);

CREATE TABLE IF NOT EXISTS manga_promo_codes (
  id TEXT PRIMARY KEY,
  seller_uid TEXT NOT NULL,
  series_id TEXT,
  series_title TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  discount_percent INTEGER NOT NULL,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (seller_uid, code)
);

CREATE INDEX IF NOT EXISTS idx_manga_promos_seller ON manga_promo_codes(seller_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS manga_orders (
  id TEXT PRIMARY KEY,
  buyer_uid TEXT NOT NULL,
  buyer_username TEXT NOT NULL DEFAULT '',
  buyer_display_name TEXT NOT NULL DEFAULT '',
  seller_uid TEXT NOT NULL,
  seller_username TEXT NOT NULL DEFAULT '',
  product_id TEXT NOT NULL,
  product_title TEXT NOT NULL,
  series_id TEXT,
  series_title TEXT NOT NULL DEFAULT '',
  edition_type TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  promo_code TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_manga_orders_buyer ON manga_orders(buyer_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_manga_orders_seller ON manga_orders(seller_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS google_pay_configs (
  seller_uid TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  environment TEXT NOT NULL DEFAULT 'TEST',
  merchant_id TEXT NOT NULL DEFAULT '',
  merchant_name TEXT NOT NULL DEFAULT 'Aqua Manga Storefront',
  gateway TEXT NOT NULL DEFAULT 'example',
  gateway_merchant_id TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT 'US',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS artist_tips (
  id TEXT PRIMARY KEY,
  artist_uid TEXT NOT NULL,
  artist_username TEXT NOT NULL DEFAULT '',
  artist_display_name TEXT NOT NULL DEFAULT '',
  tipper_uid TEXT NOT NULL,
  tipper_username TEXT NOT NULL DEFAULT '',
  tipper_display_name TEXT NOT NULL DEFAULT '',
  series_id TEXT,
  series_title TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  message TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'standard',
  payment_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_artist_tips_artist ON artist_tips(artist_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_artist_tips_tipper ON artist_tips(tipper_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS artist_membership_tiers (
  id TEXT PRIMARY KEY,
  artist_uid TEXT NOT NULL,
  artist_username TEXT NOT NULL DEFAULT '',
  artist_display_name TEXT NOT NULL DEFAULT '',
  artist_avatar_url TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  price_monthly_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  perks_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  subscriber_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_artist_tiers_artist ON artist_membership_tiers(artist_uid, is_active);

CREATE TABLE IF NOT EXISTS artist_subscriptions (
  id TEXT PRIMARY KEY,
  tier_id TEXT NOT NULL,
  tier_name TEXT NOT NULL,
  artist_uid TEXT NOT NULL,
  artist_username TEXT NOT NULL DEFAULT '',
  artist_display_name TEXT NOT NULL DEFAULT '',
  subscriber_uid TEXT NOT NULL,
  subscriber_username TEXT NOT NULL DEFAULT '',
  subscriber_display_name TEXT NOT NULL DEFAULT '',
  price_monthly_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'active',
  payment_method TEXT NOT NULL DEFAULT 'standard',
  payment_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (tier_id) REFERENCES artist_membership_tiers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_artist_subs_subscriber ON artist_subscriptions(subscriber_uid, status);
CREATE INDEX IF NOT EXISTS idx_artist_subs_artist ON artist_subscriptions(artist_uid, status);

CREATE TABLE IF NOT EXISTS artist_commission_offers (
  id TEXT PRIMARY KEY,
  artist_uid TEXT NOT NULL,
  artist_username TEXT NOT NULL DEFAULT '',
  artist_display_name TEXT NOT NULL DEFAULT '',
  artist_avatar_url TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'character_art',
  description TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  turnaround_days INTEGER NOT NULL DEFAULT 14,
  slots_open INTEGER NOT NULL DEFAULT 3,
  sample_image_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_artist_comm_offers_status ON artist_commission_offers(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_artist_comm_offers_artist ON artist_commission_offers(artist_uid, updated_at DESC);

CREATE TABLE IF NOT EXISTS artist_commission_requests (
  id TEXT PRIMARY KEY,
  offer_id TEXT NOT NULL,
  offer_title TEXT NOT NULL,
  artist_uid TEXT NOT NULL,
  artist_username TEXT NOT NULL DEFAULT '',
  client_uid TEXT NOT NULL,
  client_username TEXT NOT NULL DEFAULT '',
  client_display_name TEXT NOT NULL DEFAULT '',
  brief TEXT NOT NULL,
  reference_url TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'requested',
  delivery_url TEXT NOT NULL DEFAULT '',
  artist_note TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'standard',
  payment_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (offer_id) REFERENCES artist_commission_offers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_artist_comm_req_client ON artist_commission_requests(client_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_artist_comm_req_artist ON artist_commission_requests(artist_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS artist_collabs (
  id TEXT PRIMARY KEY,
  author_uid TEXT NOT NULL,
  author_username TEXT NOT NULL DEFAULT '',
  author_display_name TEXT NOT NULL DEFAULT '',
  author_avatar_url TEXT NOT NULL DEFAULT '',
  series_id TEXT,
  series_title TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  role_needed TEXT NOT NULL DEFAULT 'line_artist',
  compensation_type TEXT NOT NULL DEFAULT 'revenue_share',
  budget_note TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  applicants_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_artist_collabs_status ON artist_collabs(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS artist_collab_applications (
  id TEXT PRIMARY KEY,
  collab_id TEXT NOT NULL,
  collab_title TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  applicant_uid TEXT NOT NULL,
  applicant_username TEXT NOT NULL DEFAULT '',
  applicant_display_name TEXT NOT NULL DEFAULT '',
  portfolio_url TEXT NOT NULL DEFAULT '',
  pitch TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  UNIQUE (collab_id, applicant_uid),
  FOREIGN KEY (collab_id) REFERENCES artist_collabs(id) ON DELETE CASCADE
);
`);

ensureColumn('manga_products', 'access_notes', "TEXT NOT NULL DEFAULT ''");
ensureColumn('manga_orders', 'payment_method', "TEXT NOT NULL DEFAULT 'standard'");
ensureColumn('manga_orders', 'payment_network', "TEXT NOT NULL DEFAULT ''");
ensureColumn('manga_orders', 'payment_last4', "TEXT NOT NULL DEFAULT ''");
ensureColumn('manga_orders', 'payment_environment', "TEXT NOT NULL DEFAULT ''");
ensureColumn('manga_orders', 'payment_reference', "TEXT NOT NULL DEFAULT ''");
ensureColumn('manga_orders', 'fulfillment_status', "TEXT NOT NULL DEFAULT 'completed'");
ensureColumn('manga_orders', 'tracking_note', "TEXT NOT NULL DEFAULT ''");

ensureColumn('posts', 'post_tier', "TEXT NOT NULL DEFAULT 'standard'");
ensureColumn('posts', 'fee_paid_cents', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('posts', 'payment_transaction_id', "TEXT NOT NULL DEFAULT ''");

ensureColumn('sponsored_posts', 'campaign_tier', "TEXT NOT NULL DEFAULT 'starter'");
ensureColumn('sponsored_posts', 'fee_paid_cents', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('sponsored_posts', 'payment_transaction_id', "TEXT NOT NULL DEFAULT ''");

ensureColumn('manga_series', 'release_schedule', "TEXT NOT NULL DEFAULT 'Weekly'");
ensureColumn('manga_series', 'publication_imprint', "TEXT NOT NULL DEFAULT ''");
ensureColumn('manga_series', 'language', "TEXT NOT NULL DEFAULT 'English'");
ensureColumn('manga_series', 'license_type', "TEXT NOT NULL DEFAULT 'All Rights Reserved'");
ensureColumn('manga_series', 'pricing_type', "TEXT NOT NULL DEFAULT 'free'");
ensureColumn('manga_series', 'price_cents', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('manga_series', 'currency', "TEXT NOT NULL DEFAULT 'USD'");
ensureColumn('manga_series', 'free_preview_chapters', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('manga_series', 'alternative_titles_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('manga_series', 'demographic', "TEXT NOT NULL DEFAULT 'None'");
ensureColumn('manga_series', 'author_credit', "TEXT NOT NULL DEFAULT ''");
ensureColumn('manga_series', 'artist_credit', "TEXT NOT NULL DEFAULT ''");

ensureColumn('manga_chapters', 'publish_status', "TEXT NOT NULL DEFAULT 'published'");
ensureColumn('manga_chapters', 'scheduled_for', 'TEXT');
ensureColumn('manga_chapters', 'volume_number', 'INTEGER');

sqlite.exec(`
CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'card',
  label TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  last4 TEXT NOT NULL DEFAULT '',
  exp_month INTEGER,
  exp_year INTEGER,
  billing_name TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_owner ON payment_methods(owner_uid, is_default DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  user_uid TEXT NOT NULL,
  purpose TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'standard',
  target_id TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_method_id TEXT NOT NULL DEFAULT '',
  payment_type TEXT NOT NULL DEFAULT 'card',
  brand TEXT NOT NULL DEFAULT '',
  last4 TEXT NOT NULL DEFAULT '',
  payment_reference TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'paid',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_user ON payment_transactions(user_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS wallet_issuer_configs (
  owner_uid TEXT PRIMARY KEY,
  issuer_id TEXT NOT NULL,
  organization_name TEXT NOT NULL DEFAULT 'Aqua Creator Studio',
  default_accent_color TEXT NOT NULL DEFAULT '#0284c7',
  default_pass_type TEXT NOT NULL DEFAULT 'creator',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS manga_reviews (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (series_id, user_uid),
  FOREIGN KEY (series_id) REFERENCES manga_series(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_manga_reviews_series ON manga_reviews(series_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS manga_chapter_comments (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (series_id) REFERENCES manga_series(id) ON DELETE CASCADE,
  FOREIGN KEY (chapter_id) REFERENCES manga_chapters(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_manga_chap_comments ON manga_chapter_comments(chapter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS manga_series_unlocks (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_transaction_id TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'card',
  payment_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (series_id, user_uid),
  FOREIGN KEY (series_id) REFERENCES manga_series(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_manga_unlocks_series ON manga_series_unlocks(series_id, user_uid);
`);

ensureColumn('payment_methods', 'upi_id', "TEXT NOT NULL DEFAULT ''");
ensureColumn('google_pay_configs', 'upi_enabled', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('google_pay_configs', 'upi_vpa', "TEXT NOT NULL DEFAULT ''");
ensureColumn('google_pay_configs', 'upi_merchant_name', "TEXT NOT NULL DEFAULT ''");

sqlite.exec(`
CREATE TABLE IF NOT EXISTS manga_website_connectors (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  connector_type TEXT NOT NULL DEFAULT 'html_directory',
  search_path_template TEXT NOT NULL DEFAULT '/search?q={query}',
  catalog_url TEXT NOT NULL,
  default_media_type TEXT NOT NULL DEFAULT 'Manga',
  status TEXT NOT NULL DEFAULT 'active',
  last_synced_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_manga_connectors_owner ON manga_website_connectors(owner_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS user_collections (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  owner_username TEXT NOT NULL DEFAULT '',
  owner_display_name TEXT NOT NULL DEFAULT '',
  owner_avatar_url TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  division TEXT NOT NULL DEFAULT 'all',
  visibility TEXT NOT NULL DEFAULT 'public',
  items_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_collections_owner ON user_collections(owner_uid, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_collections_vis ON user_collections(visibility, division, updated_at DESC);

CREATE TABLE IF NOT EXISTS user_collection_items (
  id TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL,
  item_type TEXT NOT NULL,
  target_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (collection_id) REFERENCES user_collections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_collection_items_col ON user_collection_items(collection_id, created_at DESC);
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
