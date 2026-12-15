import crypto from 'node:crypto';
import { safeJsonParse, sqlite } from './db.ts';
import { emitToUsers } from './ws.ts';
import type {
  CommentItem,
  Community,
  CommunityCustomLink,
  CommunityRule,
  Post,
  ShowcaseProject,
  UserProfile,
  WatchlistEntry,
} from '../src/shared/types.ts';
import type { DivisionId, PostType, ProjectStatus, ReactionType, WatchlistStatus } from '../src/shared/taxonomy.ts';

export function newId(prefix = ''): string {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return prefix ? `${prefix}_${id}` : id;
}

export function createNotification(params: {
  userUid: string;
  type: 'reply' | 'mention' | 'vote' | 'follow' | 'mod' | 'message' | 'system';
  actorUid?: string | null;
  title: string;
  body: string;
  link?: string;
}) {
  if (params.actorUid && params.actorUid === params.userUid) return;

  const user = sqlite
    .prepare('SELECT notification_prefs_json FROM users WHERE uid = ?')
    .get(params.userUid) as { notification_prefs_json: string } | undefined;
  if (!user) return;

  const prefs = safeJsonParse<Record<string, boolean>>(user.notification_prefs_json, {});
  const prefKeyMap: Record<string, string> = {
    reply: 'replies',
    mention: 'mentions',
    vote: 'votes',
    follow: 'follows',
    message: 'messages',
    mod: 'moderation',
  };
  const prefKey = prefKeyMap[params.type];
  if (prefKey && prefs[prefKey] === false) return;

  const id = newId('ntf');
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO notifications (id, user_uid, type, actor_uid, title, body, link, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    )
    .run(
      id,
      params.userUid,
      params.type,
      params.actorUid ?? null,
      params.title,
      params.body,
      params.link || '/',
      now,
    );

  const actor = params.actorUid
    ? (sqlite
        .prepare('SELECT username, avatar_url FROM users WHERE uid = ?')
        .get(params.actorUid) as { username: string | null; avatar_url: string } | undefined)
    : undefined;

  emitToUsers([params.userUid], {
    type: 'notification:new',
    payload: {
      id,
      userUid: params.userUid,
      type: params.type,
      actorUid: params.actorUid ?? null,
      actorUsername: actor?.username ?? null,
      actorAvatarUrl: actor?.avatar_url ?? null,
      title: params.title,
      body: params.body,
      link: params.link || '/',
      isRead: false,
      createdAt: now,
    },
  });
}

export function extractMentions(text: string): string[] {
  const matches = text.matchAll(/(?:^|\s)@([a-zA-Z0-9_]{3,24})\b/g);
  const unique = new Set<string>();
  for (const m of matches) {
    if (m[1]) unique.add(m[1].toLowerCase());
  }
  return Array.from(unique).slice(0, 10);
}

export function notifyMentions(params: {
  text: string;
  actorUid: string;
  actorUsername: string;
  link: string;
  contextTitle: string;
}) {
  const usernames = extractMentions(params.text);
  for (const uname of usernames) {
    const target = sqlite
      .prepare('SELECT uid FROM users WHERE username_lower = ? AND is_suspended = 0')
      .get(uname) as { uid: string } | undefined;
    if (target && target.uid !== params.actorUid) {
      createNotification({
        userUid: target.uid,
        type: 'mention',
        actorUid: params.actorUid,
        title: `@${params.actorUsername} mentioned you`,
        body: params.contextTitle,
        link: params.link,
      });
    }
  }
}

export function mapUserRow(
  row: Record<string, any>,
  viewerUid?: string,
  includePrivate = false,
): UserProfile {
  const followersCount = (
    sqlite.prepare('SELECT COUNT(*) as c FROM follows WHERE following_uid = ?').get(row.uid) as {
      c: number;
    }
  ).c;
  const followingCount = (
    sqlite.prepare('SELECT COUNT(*) as c FROM follows WHERE follower_uid = ?').get(row.uid) as {
      c: number;
    }
  ).c;
  const joinedCommunitiesCount = (
    sqlite
      .prepare("SELECT COUNT(*) as c FROM memberships WHERE user_uid = ? AND status = 'active'")
      .get(row.uid) as { c: number }
  ).c;

  let isFollowing = false;
  let isBlocked = false;
  if (viewerUid && viewerUid !== row.uid) {
    isFollowing = Boolean(
      sqlite
        .prepare('SELECT 1 FROM follows WHERE follower_uid = ? AND following_uid = ?')
        .get(viewerUid, row.uid),
    );
    isBlocked = Boolean(
      sqlite
        .prepare('SELECT 1 FROM blocks WHERE blocker_uid = ? AND blocked_uid = ?')
        .get(viewerUid, row.uid),
    );
  }

  return {
    uid: row.uid,
    username: row.username ?? null,
    displayName: row.display_name,
    ...(includePrivate ? { email: row.email } : {}),
    emailVerified: Boolean(row.email_verified),
    bio: row.bio || '',
    avatarUrl: row.avatar_url || '',
    coverUrl: row.cover_url || '',
    reputation: Number(row.reputation || 0),
    role: row.role === 'admin' ? 'admin' : 'user',
    isSuspended: Boolean(row.is_suspended),
    followersCount,
    followingCount,
    joinedCommunitiesCount,
    isFollowing,
    isBlocked,
    privacy: safeJsonParse(row.privacy_json, {
      profileVisibility: 'public',
      watchlistVisibility: 'public',
      dmPermission: 'everyone',
      showOnlineStatus: true,
      autoRevealSpoilers: false,
    }),
    notificationPrefs: safeJsonParse(row.notification_prefs_json, {
      replies: true,
      mentions: true,
      votes: true,
      follows: true,
      messages: true,
      moderation: true,
    }),
    theme: row.theme === 'dark' ? 'dark' : 'light',
    socialLinks: safeJsonParse(row.social_links_json, {}),
    achievements: safeJsonParse(row.achievements_json, []),
    createdAt: row.created_at,
  };
}

export function getMembership(communityId: string, userUid?: string) {
  if (!userUid) return null;
  return sqlite
    .prepare('SELECT role, status FROM memberships WHERE community_id = ? AND user_uid = ?')
    .get(communityId, userUid) as {
    role: 'member' | 'moderator' | 'owner';
    status: 'active' | 'pending' | 'banned' | 'muted';
  } | undefined;
}

export function mapCommunityRow(row: Record<string, any>, viewerUid?: string): Community {
  const membership = getMembership(row.id, viewerUid);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    division: row.division as DivisionId,
    category: row.category,
    description: row.description,
    iconUrl: row.icon_url || '',
    bannerUrl: row.banner_url || '',
    welcomeMessage: row.welcome_message || '',
    flairs: safeJsonParse<string[]>(row.flairs_json, []),
    isArchived: Boolean(row.is_archived),
    accentColor: row.accent_color || '#0284c7',
    memberLabel: row.member_label || '',
    defaultSort:
      row.default_sort === 'new' || row.default_sort === 'top' ? row.default_sort : 'hot',
    layoutDensity: row.layout_density === 'compact' ? 'compact' : 'comfortable',
    requireFlair: Boolean(row.require_flair),
    postingGuideline: row.posting_guideline || '',
    customLinks: safeJsonParse<CommunityCustomLink[]>(row.custom_links_json, []),
    rules: safeJsonParse<CommunityRule[]>(row.rules_json, []),
    visibility: row.visibility,
    joinPolicy: row.join_policy,
    postApprovalRequired: Boolean(row.post_approval_required),
    allowedPostTypes: safeJsonParse<PostType[]>(row.allowed_post_types_json, [
      'text',
      'media',
      'link',
      'code',
      'poll',
      'showcase',
      'vibe_prompt',
      'devlog',
    ]),
    ownerUid: row.owner_uid,
    memberCount: Number(row.member_count || 0),
    postCount: Number(row.post_count || 0),
    membershipRole: membership?.role ?? null,
    membershipStatus: membership?.status ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapPostRow(row: Record<string, any>, viewerUid?: string): Post {
  let userVote: -1 | 0 | 1 = 0;
  let isBookmarked = false;
  let userReaction: ReactionType | null = null;
  let userPollOption: string | null = null;

  if (viewerUid) {
    const v = sqlite
      .prepare("SELECT value FROM votes WHERE target_type = 'post' AND target_id = ? AND user_uid = ?")
      .get(row.id, viewerUid) as { value: number } | undefined;
    if (v && (v.value === 1 || v.value === -1)) userVote = v.value;

    isBookmarked = Boolean(
      sqlite
        .prepare('SELECT 1 FROM bookmarks WHERE user_uid = ? AND post_id = ?')
        .get(viewerUid, row.id),
    );

    const r = sqlite
      .prepare('SELECT reaction FROM post_reactions WHERE post_id = ? AND user_uid = ?')
      .get(row.id, viewerUid) as { reaction: ReactionType } | undefined;
    if (r) userReaction = r.reaction;

    const pv = sqlite
      .prepare('SELECT option_id FROM poll_votes WHERE post_id = ? AND user_uid = ?')
      .get(row.id, viewerUid) as { option_id: string } | undefined;
    if (pv) userPollOption = pv.option_id;
  }

  const pollData = safeJsonParse<Post['poll']>(row.poll_json, null);
  if (pollData) {
    pollData.userVoteOptionId = userPollOption;
  }

  return {
    id: row.id,
    communityId: row.community_id,
    communitySlug: row.community_slug || '',
    communityName: row.community_name || '',
    communityDivision: (row.community_division || 'technology') as DivisionId,
    communityCategory: row.community_category || '',
    authorUid: row.author_uid,
    authorUsername: row.author_username || 'deleted',
    authorDisplayName: row.author_display_name || 'Deleted User',
    authorAvatarUrl: row.author_avatar_url || '',
    postType: row.post_type as PostType,
    title: row.is_deleted ? '[deleted]' : row.title,
    body: row.is_deleted ? '[This post was deleted]' : row.body,
    flair: row.flair || '',
    isSpoiler: Boolean(row.is_spoiler),
    isPinned: Boolean(row.is_pinned),
    isLocked: Boolean(row.is_locked),
    approvalStatus: row.approval_status,
    mediaUrls: row.is_deleted ? [] : safeJsonParse<string[]>(row.media_urls_json, []),
    linkUrl: row.is_deleted ? undefined : row.link_url || undefined,
    linkPreview: row.is_deleted ? null : safeJsonParse(row.link_preview_json, null),
    codeSnippet: row.is_deleted ? null : safeJsonParse(row.code_snippet_json, null),
    poll: row.is_deleted ? null : pollData,
    vibePrompt: row.is_deleted ? null : safeJsonParse(row.vibe_prompt_json, null),
    devlog: row.is_deleted ? null : safeJsonParse(row.devlog_json, null),
    driveAttachment: row.is_deleted ? null : safeJsonParse(row.drive_attachment_json, null),
    score: Number(row.score || 0),
    upvotes: Number(row.upvotes || 0),
    downvotes: Number(row.downvotes || 0),
    commentCount: Number(row.comment_count || 0),
    reactions: safeJsonParse(row.reactions_json, {
      helpful: 0,
      insightful: 0,
      fire: 0,
      heart: 0,
    }),
    userReaction,
    userVote,
    isBookmarked,
    isDeleted: Boolean(row.is_deleted),
    editedAt: row.edited_at || null,
    createdAt: row.created_at,
  };
}

export function mapCommentRow(row: Record<string, any>, viewerUid?: string): CommentItem {
  let userVote: -1 | 0 | 1 = 0;
  if (viewerUid) {
    const v = sqlite
      .prepare(
        "SELECT value FROM votes WHERE target_type = 'comment' AND target_id = ? AND user_uid = ?",
      )
      .get(row.id, viewerUid) as { value: number } | undefined;
    if (v && (v.value === 1 || v.value === -1)) userVote = v.value;
  }

  return {
    id: row.id,
    postId: row.post_id,
    authorUid: row.is_deleted ? 'deleted' : row.author_uid,
    authorUsername: row.is_deleted ? 'deleted' : row.author_username || 'member',
    authorDisplayName: row.is_deleted ? '[deleted]' : row.author_display_name || 'Member',
    authorAvatarUrl: row.is_deleted ? '' : row.author_avatar_url || '',
    parentId: row.parent_id || null,
    rootCommentId: row.root_comment_id || null,
    depth: Number(row.depth || 0),
    body: row.is_deleted ? '[deleted]' : row.body,
    score: Number(row.score || 0),
    userVote,
    replyCount: Number(row.reply_count || 0),
    isDeleted: Boolean(row.is_deleted),
    editedAt: row.edited_at || null,
    createdAt: row.created_at,
  };
}

export function mapWatchlistRow(row: Record<string, any>): WatchlistEntry {
  return {
    id: row.id,
    userUid: row.user_uid,
    mediaType: row.media_type,
    title: row.title,
    coverUrl: row.cover_url || '',
    status: row.status as WatchlistStatus,
    progress: Number(row.progress || 0),
    totalEpisodes: row.total_episodes !== null ? Number(row.total_episodes) : null,
    rating: row.rating !== null ? Number(row.rating) : null,
    notes: row.notes || '',
    isFavourite: Boolean(row.is_favourite),
    visibility: row.visibility === 'private' ? 'private' : 'public',
    updatedAt: row.updated_at,
    createdAt: row.created_at,
  };
}

export function mapProjectRow(row: Record<string, any>, viewerUid?: string): ShowcaseProject {
  let userVote: -1 | 0 | 1 = 0;
  if (viewerUid) {
    const v = sqlite
      .prepare(
        "SELECT value FROM votes WHERE target_type = 'project' AND target_id = ? AND user_uid = ?",
      )
      .get(row.id, viewerUid) as { value: number } | undefined;
    if (v && (v.value === 1 || v.value === -1)) userVote = v.value;
  }

  return {
    id: row.id,
    ownerUid: row.owner_uid,
    ownerUsername: row.owner_username || 'member',
    ownerDisplayName: row.owner_display_name || 'Member',
    ownerAvatarUrl: row.owner_avatar_url || '',
    communityId: row.community_id || null,
    communitySlug: row.community_slug || null,
    title: row.title,
    tagline: row.tagline,
    description: row.description,
    techStack: safeJsonParse<string[]>(row.tech_stack_json, []),
    category: row.category,
    status: row.status as ProjectStatus,
    githubUrl: row.github_url || '',
    demoUrl: row.demo_url || '',
    screenshots: safeJsonParse<string[]>(row.screenshots_json, []),
    driveAttachment: safeJsonParse(row.drive_attachment_json, null),
    score: Number(row.score || 0),
    userVote,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function recordModLog(params: {
  communityId: string | null;
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}) {
  sqlite
    .prepare(
      `INSERT INTO mod_logs (id, community_id, actor_uid, action, target_type, target_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      newId('log'),
      params.communityId,
      params.actorUid,
      params.action,
      params.targetType,
      params.targetId,
      params.details,
      new Date().toISOString(),
    );
}
