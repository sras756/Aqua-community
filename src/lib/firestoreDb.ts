import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { computeBanOutcome, evaluatePostPolicy, formatBanDurationRemaining } from '../shared/policyEngine';
import { ACHIEVEMENT_CATALOG, getUserPolicyStatus } from '../shared/ranks';
import {
  ALLOWED_CHAT_REACTIONS,
  communitySlugSchema,
  createCommentSchema,
  createCommunitySchema,
  createConversationSchema,
  createPostSchema,
  isSafeHttpUrl,
  onboardingSchema,
  projectSchema,
  reportSchema,
  resolveReportSchema,
  sendChristmasCardSchema,
  sendMessageSchema,
  supportTicketSchema,
  updateCommunitySchema,
  updateProfileSchema,
  updateWatchlistSchema,
  verifyAgeSchema,
  watchlistEntrySchema,
} from '../shared/validators';
import {
  REACTION_TYPES,
  REPORT_PRIORITIES,
  REPORT_REASONS,
  type DivisionId,
  type PostDivision,
  type PostType,
  type ReactionType,
  type ReportPriority,
  type ReportResolutionAction,
  type ReportStatus,
} from '../shared/taxonomy';
import type {
  AchievementBadge,
  AnnouncementItem,
  ChatMessage,
  ChristmasGiftSummary,
  CollectionDivision,
  CollectionItemType,
  CollectionVisibility,
  CommentItem,
  Community,
  Conversation,
  DailyCheckInDay,
  DailyCheckInSummary,
  LeaderboardContributor,
  LeaderboardResponse,
  MangaChapter,
  MangaChapterComment,
  MangaChapterPublishStatus,
  MangaDemographic,
  MangaFormat,
  MangaLicenseType,
  MangaPublisherAnalytics,
  MangaReadingMode,
  MangaReleaseSchedule,
  MangaScheduleResponse,
  MangaSeries,
  MangaSeriesReview,
  MangaSeriesStatus,
  ModLogItem,
  NewsletterSubscription,
  NewsletterTopic,
  AdminPostSummary,
  NotificationItem,
  PlatformConfig,
  Post,
  PublicCreatorProfile,
  ReportItem,
  ShowcaseProject,
  SupportTicket,
  UserCollection,
  UserCollectionItem,
  UserProfile,
  WatchlistEntry,
} from '../shared/types';

const INITIAL_ADMIN_EMAIL = 'srasmarkhor7289@gmail.com';
const VERIFIED_CREATOR_UIDS = new Set<string>(['88jWLSO9cJhlfhj9ygKcX98dyLz1']);

const DEFAULT_PUBLIC_SYSTEM = {
  creatorFocus: 'member' as const,
  publicHeadline: '',
  showInDirectory: true,
  showWatchlists: true,
  showMangaWorks: true,
  showShowcaseProjects: true,
  showReputation: true,
  allowSearchIndexing: true,
};

const DEFAULT_AGE_VERIFICATION = {
  isMinimumAgeConfirmed: false,
  isAdultVerified: false,
  allowMatureContent: false,
  verifiedAt: null as string | null,
};

const DEFAULT_PRIVACY = {
  profileVisibility: 'public' as const,
  watchlistVisibility: 'public' as const,
  dmPermission: 'everyone' as const,
  showOnlineStatus: true,
  autoRevealSpoilers: false,
  publicSystem: DEFAULT_PUBLIC_SYSTEM,
  ageVerification: DEFAULT_AGE_VERIFICATION,
};

const DEFAULT_NOTIFICATION_PREFS = {
  replies: true,
  mentions: true,
  votes: true,
  follows: true,
  messages: true,
  moderation: true,
};

export class FirestoreApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function toIso(value: unknown, fallback = new Date().toISOString()): string {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}

function toIsoOrNull(value: unknown): string | null {
  if (!value) return null;
  return toIso(value);
}

function isCurrentUserAdminEmail(): boolean {
  const u = auth.currentUser;
  return Boolean(
    u &&
      u.email?.toLowerCase() === INITIAL_ADMIN_EMAIL &&
      u.emailVerified === true,
  );
}

async function isCurrentUserAdmin(): Promise<boolean> {
  const u = auth.currentUser;
  if (!u) return false;
  if (isCurrentUserAdminEmail()) return true;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', u.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  id: 'site',
  maintenanceMode: false,
  maintenanceTitle: 'Scheduled Maintenance',
  maintenanceMessage:
    'Aqua Community is undergoing scheduled upgrades to improve speed and reliability. Please check back shortly.',
  maintenanceEta: '',
  allowNewPosts: true,
  allowComments: true,
  allowNewCommunities: true,
  allowGuestSignIn: true,
  siteBannerEnabled: false,
  siteBannerText: '',
  siteBannerTone: 'info',
  updatedByUid: 'system',
  updatedByUsername: 'system',
  updatedAt: new Date(0).toISOString(),
};

function mapPlatformConfigDoc(data: DocumentData | undefined): PlatformConfig {
  if (!data) return { ...DEFAULT_PLATFORM_CONFIG };
  const tone =
    data.siteBannerTone === 'warning' || data.siteBannerTone === 'success'
      ? data.siteBannerTone
      : 'info';
  return {
    id: 'site',
    maintenanceMode: Boolean(data.maintenanceMode),
    maintenanceTitle: String(data.maintenanceTitle || DEFAULT_PLATFORM_CONFIG.maintenanceTitle),
    maintenanceMessage: String(data.maintenanceMessage || DEFAULT_PLATFORM_CONFIG.maintenanceMessage),
    maintenanceEta: String(data.maintenanceEta || ''),
    allowNewPosts: data.allowNewPosts !== false,
    allowComments: data.allowComments !== false,
    allowNewCommunities: data.allowNewCommunities !== false,
    allowGuestSignIn: data.allowGuestSignIn !== false,
    siteBannerEnabled: Boolean(data.siteBannerEnabled),
    siteBannerText: String(data.siteBannerText || ''),
    siteBannerTone: tone,
    updatedByUid: String(data.updatedByUid || 'system'),
    updatedByUsername: String(data.updatedByUsername || 'admin'),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function getPlatformConfig(): Promise<{ config: PlatformConfig }> {
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'site'));
    return { config: snap.exists() ? mapPlatformConfigDoc(snap.data()) : { ...DEFAULT_PLATFORM_CONFIG } };
  } catch {
    return { config: { ...DEFAULT_PLATFORM_CONFIG } };
  }
}

export function subscribePlatformConfig(
  onUpdate: (config: PlatformConfig) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'platformConfig', 'site'),
    (snap) => {
      onUpdate(snap.exists() ? mapPlatformConfigDoc(snap.data()) : { ...DEFAULT_PLATFORM_CONFIG });
    },
    () => {
      onUpdate({ ...DEFAULT_PLATFORM_CONFIG });
    },
  );
}

async function assertPlatformFlag(
  flag: 'allowNewPosts' | 'allowComments' | 'allowNewCommunities',
  message: string,
) {
  if (await isCurrentUserAdmin()) return;
  const { config } = await getPlatformConfig();
  if (config.maintenanceMode) {
    throw new FirestoreApiError(
      config.maintenanceTitle || 'Aqua Community is currently in maintenance mode.',
      503,
    );
  }
  if (!config[flag]) {
    throw new FirestoreApiError(message, 403);
  }
}

function guestUsernameForUid(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase() || 'member';
  return `guest_${clean}`;
}

function requireSignedInUser(options?: { allowAnonymous?: boolean }) {
  const u = auth.currentUser;
  if (!u) {
    throw new FirestoreApiError('Authentication required. Please sign in or continue as a guest.', 401);
  }
  if (u.isAnonymous) {
    if (options?.allowAnonymous) {
      return u;
    }
    throw new FirestoreApiError(
      'Verified Google account required for this action. Link Google from your sidebar or the Sign In page.',
      403,
    );
  }
  if (!u.emailVerified) {
    throw new FirestoreApiError('Verified Google email required.', 403);
  }
  return u;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean as T;
}

function mapUserDoc(
  pub: DocumentData,
  priv?: DocumentData | null,
  options?: { isFollowing?: boolean; isBlocked?: boolean; includeEmail?: boolean },
): UserProfile {
  return {
    uid: String(pub.uid || ''),
    username: pub.username ?? null,
    displayName: String(pub.displayName || 'Aqua Member'),
    ...(options?.includeEmail && priv?.email ? { email: String(priv.email) } : {}),
    emailVerified: Boolean(priv?.emailVerified ?? !pub.isAnonymous),
    isAnonymous: Boolean(pub.isAnonymous),
    bio: String(pub.bio || ''),
    avatarUrl: String(pub.avatarUrl || ''),
    coverUrl: String(pub.coverUrl || ''),
    reputation: Number(pub.reputation || 0),
    role: pub.role === 'admin' ? 'admin' : 'user',
    isVerifiedCreator: Boolean(pub.isVerifiedCreator) || VERIFIED_CREATOR_UIDS.has(String(pub.uid || '')),
    verifiedCreatorLabel: pub.verifiedCreatorLabel
      ? String(pub.verifiedCreatorLabel)
      : VERIFIED_CREATOR_UIDS.has(String(pub.uid || ''))
        ? 'Verified Creator'
        : '',
    roleFlair: pub.roleFlair ? String(pub.roleFlair) : '',
    isSuspended: Boolean(pub.isSuspended),
    followersCount: Number(pub.followersCount || 0),
    followingCount: Number(pub.followingCount || 0),
    joinedCommunitiesCount: Number(pub.joinedCommunitiesCount || 0),
    postCount: Number(pub.postCount || 0),
    postBanUntil: toIsoOrNull(pub.postBanUntil),
    postBanPermanent: Boolean(pub.postBanPermanent),
    postBanReason: String(pub.postBanReason || ''),
    policyStrikes: Number(pub.policyStrikes || 0),
    lastViolationAt: toIsoOrNull(pub.lastViolationAt),
    ...(options?.isFollowing !== undefined ? { isFollowing: options.isFollowing } : {}),
    ...(options?.isBlocked !== undefined ? { isBlocked: options.isBlocked } : {}),
    privacy: priv?.privacy
      ? {
          ...DEFAULT_PRIVACY,
          ...priv.privacy,
          publicSystem: {
            ...DEFAULT_PUBLIC_SYSTEM,
            ...(priv.privacy.publicSystem || {}),
          },
          ageVerification: {
            ...DEFAULT_AGE_VERIFICATION,
            ...(priv.privacy.ageVerification || {}),
          },
        }
      : { ...DEFAULT_PRIVACY },
    notificationPrefs: priv?.notificationPrefs
      ? { ...DEFAULT_NOTIFICATION_PREFS, ...priv.notificationPrefs }
      : { ...DEFAULT_NOTIFICATION_PREFS },
    theme: priv?.theme === 'dark' ? 'dark' : 'light',
    socialLinks: (pub.socialLinks || {}) as UserProfile['socialLinks'],
    achievements: Array.isArray(pub.achievements) ? (pub.achievements as AchievementBadge[]) : [],
    pinnedPostId: pub.pinnedPostId ? String(pub.pinnedPostId) : null,
    createdAt: toIso(pub.createdAt),
  };
}

function mapCommunityDoc(
  data: DocumentData,
  membership?: { role?: 'member' | 'moderator' | 'owner'; status?: 'active' | 'pending' | 'banned' | 'muted' } | null,
): Community {
  return {
    id: String(data.id || data.slug),
    slug: String(data.slug),
    name: String(data.name),
    division: data.division as DivisionId,
    category: String(data.category),
    description: String(data.description || ''),
    iconUrl: String(data.iconUrl || ''),
    bannerUrl: String(data.bannerUrl || ''),
    welcomeMessage: String(data.welcomeMessage || ''),
    flairs: Array.isArray(data.flairs) ? data.flairs.map(String) : [],
    isArchived: Boolean(data.isArchived),
    accentColor:
      typeof data.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(data.accentColor)
        ? data.accentColor
        : '#0284c7',
    memberLabel: String(data.memberLabel || ''),
    defaultSort:
      data.defaultSort === 'new' || data.defaultSort === 'top' ? data.defaultSort : 'hot',
    layoutDensity: data.layoutDensity === 'compact' ? 'compact' : 'comfortable',
    requireFlair: Boolean(data.requireFlair),
    postingGuideline: String(data.postingGuideline || ''),
    customLinks: Array.isArray(data.customLinks)
      ? data.customLinks
          .filter((item) => item && typeof item === 'object' && item.label && item.url)
          .map((item) => ({
            id: String(item.id || ''),
            label: String(item.label),
            url: String(item.url),
          }))
      : [],
    rules: Array.isArray(data.rules) ? data.rules : [],
    visibility: data.visibility || 'public',
    joinPolicy: data.joinPolicy || 'open',
    postApprovalRequired: Boolean(data.postApprovalRequired),
    allowedPostTypes: Array.isArray(data.allowedPostTypes) ? data.allowedPostTypes : ['text'],
    ownerUid: String(data.ownerUid),
    memberCount: Number(data.memberCount || 0),
    postCount: Number(data.postCount || 0),
    membershipRole: membership?.role ?? null,
    membershipStatus: membership?.status ?? null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

type AuthorBadgeInfo = {
  isVerifiedCreator: boolean;
  roleFlair: string;
};

async function fetchAuthorBadgeMap(uids: string[]): Promise<Map<string, AuthorBadgeInfo>> {
  const uniqueUids = Array.from(new Set(uids.map((u) => u.trim()).filter(Boolean))).slice(0, 80);
  const map = new Map<string, AuthorBadgeInfo>();
  if (uniqueUids.length === 0) return map;
  const snaps = await Promise.all(
    uniqueUids.map((uid) => getDoc(doc(db, 'users', uid)).catch(() => null)),
  );
  for (const snap of snaps) {
    if (snap && snap.exists()) {
      const u = snap.data();
      map.set(snap.id, {
        isVerifiedCreator: Boolean(u.isVerifiedCreator) || VERIFIED_CREATOR_UIDS.has(snap.id),
        roleFlair: u.roleFlair ? String(u.roleFlair) : '',
      });
    }
  }
  return map;
}

function mapPostDoc(
  data: DocumentData,
  ctx?: {
    userVote?: -1 | 0 | 1;
    isBookmarked?: boolean;
    userReaction?: ReactionType | null;
    userPollOptionId?: string | null;
    authorBadge?: AuthorBadgeInfo | null;
  },
): Post {
  const reactions: Record<ReactionType, number> = {
    helpful: Number(data.reactions?.helpful || 0),
    insightful: Number(data.reactions?.insightful || 0),
    fire: Number(data.reactions?.fire || 0),
    heart: Number(data.reactions?.heart || 0),
  };

  let poll = data.poll || null;
  if (poll && ctx?.userPollOptionId !== undefined) {
    poll = {
      ...poll,
      userVoteOptionId: ctx.userPollOptionId,
    };
  }

  return {
    id: String(data.id),
    communityId: String(data.communityId || data.communitySlug || ''),
    communitySlug: String(data.communitySlug || ''),
    communityName: String(data.communityName || ''),
    communityDivision: (data.communityDivision || 'general') as PostDivision,
    communityCategory: String(data.communityCategory || ''),
    authorUid: String(data.authorUid),
    authorUsername: String(data.authorUsername),
    authorDisplayName: String(data.authorDisplayName),
    authorAvatarUrl: String(data.authorAvatarUrl || ''),
    authorVerifiedCreator:
      ctx?.authorBadge !== undefined && ctx.authorBadge !== null
        ? Boolean(ctx.authorBadge.isVerifiedCreator)
        : Boolean(data.authorVerifiedCreator) || VERIFIED_CREATOR_UIDS.has(String(data.authorUid || '')),
    authorRoleFlair:
      ctx?.authorBadge !== undefined && ctx.authorBadge !== null
        ? String(ctx.authorBadge.roleFlair || '')
        : String(data.authorRoleFlair || ''),
    postType: data.postType as PostType,
    title: String(data.title),
    body: String(data.body || ''),
    flair: String(data.flair || ''),
    isSpoiler: Boolean(data.isSpoiler),
    isPinned: Boolean(data.isPinned),
    isLocked: Boolean(data.isLocked),
    approvalStatus: data.approvalStatus || 'approved',
    mediaUrls: Array.isArray(data.mediaUrls) ? data.mediaUrls : [],
    linkUrl: data.linkUrl ? String(data.linkUrl) : undefined,
    linkPreview: data.linkPreview || null,
    codeSnippet: data.codeSnippet || null,
    poll,
    vibePrompt: data.vibePrompt || null,
    devlog: data.devlog || null,
    driveAttachment: data.driveAttachment || null,
    score: Number(data.score || 0),
    upvotes: Number(data.upvotes || 0),
    downvotes: Number(data.downvotes || 0),
    commentCount: Number(data.commentCount || 0),
    reactions,
    userReaction: ctx?.userReaction ?? null,
    userVote: ctx?.userVote ?? 0,
    isBookmarked: Boolean(ctx?.isBookmarked),
    isDeleted: Boolean(data.isDeleted),
    editedAt: toIsoOrNull(data.editedAt),
    createdAt: toIso(data.createdAt),
  };
}

function mapCommentDoc(data: DocumentData, userVote: -1 | 0 | 1 = 0): CommentItem {
  return {
    id: String(data.id),
    postId: String(data.postId),
    communitySlug: String(data.communitySlug || ''),
    authorUid: String(data.authorUid),
    authorUsername: String(data.authorUsername),
    authorDisplayName: String(data.authorDisplayName),
    authorAvatarUrl: String(data.authorAvatarUrl || ''),
    parentId: data.parentId ?? null,
    rootCommentId: data.rootCommentId ?? null,
    depth: Number(data.depth || 0),
    body: String(data.body || ''),
    score: Number(data.score || 0),
    userVote,
    replyCount: Number(data.replyCount || 0),
    isDeleted: Boolean(data.isDeleted),
    editedAt: toIsoOrNull(data.editedAt),
    createdAt: toIso(data.createdAt),
  };
}

function mapWatchlistDoc(data: DocumentData): WatchlistEntry {
  return {
    id: String(data.id),
    userUid: String(data.userUid),
    mediaType: String(data.mediaType),
    title: String(data.title),
    coverUrl: String(data.coverUrl || ''),
    status: data.status,
    progress: Number(data.progress || 0),
    totalEpisodes: data.totalEpisodes ?? null,
    rating: data.rating ?? null,
    notes: String(data.notes || ''),
    isFavourite: Boolean(data.isFavourite),
    visibility: data.visibility || 'public',
    updatedAt: toIso(data.updatedAt),
    createdAt: toIso(data.createdAt),
  };
}

function mapProjectDoc(data: DocumentData, userVote: -1 | 0 | 1 = 0): ShowcaseProject {
  return {
    id: String(data.id),
    ownerUid: String(data.ownerUid),
    ownerUsername: String(data.ownerUsername),
    ownerDisplayName: String(data.ownerDisplayName),
    ownerAvatarUrl: String(data.ownerAvatarUrl || ''),
    communityId: data.communityId ?? null,
    communitySlug: data.communitySlug || null,
    title: String(data.title),
    tagline: String(data.tagline),
    description: String(data.description),
    techStack: Array.isArray(data.techStack) ? data.techStack : [],
    category: String(data.category),
    status: data.status,
    githubUrl: String(data.githubUrl || ''),
    demoUrl: String(data.demoUrl || ''),
    githubRepoFullName: data.githubRepoFullName ? String(data.githubRepoFullName) : null,
    publishedSiteUrl: data.publishedSiteUrl ? String(data.publishedSiteUrl) : null,
    sourceType: data.sourceType === 'github' ? 'github' : 'manual',
    screenshots: Array.isArray(data.screenshots) ? data.screenshots : [],
    driveAttachment: data.driveAttachment || null,
    score: Number(data.score || 0),
    userVote,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapNotificationDoc(data: DocumentData): NotificationItem {
  return {
    id: String(data.id),
    userUid: String(data.userUid),
    type: data.type,
    actorUid: data.actorUid ?? null,
    actorUsername: data.actorUsername ?? null,
    actorAvatarUrl: data.actorAvatarUrl ?? null,
    title: String(data.title),
    body: String(data.body || ''),
    link: String(data.link || '/'),
    isRead: Boolean(data.isRead),
    createdAt: toIso(data.createdAt),
  };
}

function mapConversationDoc(data: DocumentData, viewerUid: string): Conversation {
  const lastReadBy = (data.lastReadBy || {}) as Record<string, unknown>;
  const typingBy = (data.typingBy || {}) as Record<string, unknown>;
  const participants = Array.isArray(data.participants)
    ? data.participants.map((p: any) => ({
        uid: String(p.uid),
        username: String(p.username || 'member'),
        displayName: String(p.displayName || 'Aqua Member'),
        avatarUrl: String(p.avatarUrl || ''),
        role: (p.role === 'admin' ? 'admin' : 'member') as 'member' | 'admin',
        lastReadAt: toIsoOrNull(lastReadBy[p.uid]),
        typingUntil: toIsoOrNull(typingBy[p.uid]),
      }))
    : [];

  const lastMessageAt = toIsoOrNull(data.lastMessageAt);
  const viewerReadAt = toIsoOrNull(lastReadBy[viewerUid]);
  const unreadCount =
    lastMessageAt && (!viewerReadAt || lastMessageAt > viewerReadAt) ? 1 : 0;

  const mutedBy = (data.mutedBy || {}) as Record<string, unknown>;

  return {
    id: String(data.id),
    type: data.type === 'group' ? 'group' : 'direct',
    title: String(data.title || ''),
    creatorUid: String(data.creatorUid),
    participants,
    unreadCount,
    lastMessageAt,
    lastMessagePreview: String(data.lastMessagePreview || ''),
    pinnedMessageId: data.pinnedMessageId ? String(data.pinnedMessageId) : null,
    pinnedMessagePreview: data.pinnedMessagePreview ? String(data.pinnedMessagePreview) : null,
    isMuted: Boolean(mutedBy[viewerUid]),
    createdAt: toIso(data.createdAt),
  };
}

function mapChatMessageDoc(data: DocumentData): ChatMessage {
  const rawReactions =
    data.reactions && typeof data.reactions === 'object' ? (data.reactions as Record<string, unknown>) : {};
  const reactions: Record<string, string[]> = {};
  for (const [emoji, list] of Object.entries(rawReactions)) {
    if (Array.isArray(list) && list.length > 0) {
      reactions[emoji] = list.map(String);
    }
  }
  return {
    id: String(data.id),
    conversationId: String(data.conversationId),
    senderUid: String(data.senderUid),
    senderUsername: String(data.senderUsername),
    senderDisplayName: String(data.senderDisplayName),
    senderAvatarUrl: String(data.senderAvatarUrl || ''),
    body: String(data.body || ''),
    attachmentUrl: data.attachmentUrl ?? null,
    attachmentName: data.attachmentName ?? null,
    driveAttachment: data.driveAttachment ?? null,
    replyToId: data.replyToId ?? null,
    replyToPreview: data.replyToPreview ?? null,
    reactions,
    isDeleted: Boolean(data.isDeleted),
    editedAt: toIsoOrNull(data.editedAt),
    createdAt: toIso(data.createdAt),
  };
}

function mapReportDoc(r: DocumentData): ReportItem {
  const priorityRaw = String(r.priority || 'medium');
  const priority: ReportPriority = (REPORT_PRIORITIES as readonly string[]).includes(priorityRaw)
    ? (priorityRaw as ReportPriority)
    : 'medium';
  const statusRaw = String(r.status || 'open');
  const status: ReportStatus =
    statusRaw === 'in_review' || statusRaw === 'resolved' || statusRaw === 'dismissed'
      ? statusRaw
      : 'open';

  return {
    id: String(r.id),
    reporterUid: String(r.reporterUid),
    reporterUsername: String(r.reporterUsername || 'member'),
    targetType: r.targetType,
    targetId: String(r.targetId),
    communityId: r.communityId ?? null,
    reasonCategory: r.reasonCategory ? String(r.reasonCategory) : undefined,
    reason: String(r.reason),
    details: String(r.details || ''),
    priority,
    status,
    targetTitle: r.targetTitle ? String(r.targetTitle) : undefined,
    targetPreview: r.targetPreview ? String(r.targetPreview) : undefined,
    targetAuthorUid: r.targetAuthorUid ? String(r.targetAuthorUid) : null,
    targetAuthorUsername: r.targetAuthorUsername ? String(r.targetAuthorUsername) : null,
    targetLink: r.targetLink ? String(r.targetLink) : undefined,
    resolvedBy: r.resolvedBy ?? null,
    resolvedByUsername: r.resolvedByUsername ? String(r.resolvedByUsername) : null,
    resolutionAction: (r.resolutionAction || 'none') as ReportResolutionAction,
    resolutionNote: r.resolutionNote ? String(r.resolutionNote) : '',
    resolvedAt: toIsoOrNull(r.resolvedAt),
    createdAt: toIso(r.createdAt),
  };
}

async function getViewerContext(uid: string | undefined) {
  if (!uid) {
    return {
      voteMap: new Map<string, -1 | 1>(),
      bookmarkSet: new Set<string>(),
      reactionMap: new Map<string, ReactionType>(),
      pollVoteMap: new Map<string, string>(),
      blockedSet: new Set<string>(),
      memberMap: new Map<string, { role: 'member' | 'moderator' | 'owner'; status: 'active' | 'pending' | 'banned' | 'muted' }>(),
    };
  }

  const [votesSnap, bookmarksSnap, reactionsSnap, pollVotesSnap, blocksSnap, membersSnap] =
    await Promise.all([
      getDocs(query(collection(db, 'votes'), where('uid', '==', uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'votes'),
      ),
      getDocs(query(collection(db, 'bookmarks'), where('uid', '==', uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'bookmarks'),
      ),
      getDocs(query(collection(db, 'postReactions'), where('uid', '==', uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'postReactions'),
      ),
      getDocs(query(collection(db, 'pollVotes'), where('uid', '==', uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'pollVotes'),
      ),
      getDocs(query(collection(db, 'blocks'), where('blockerUid', '==', uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'blocks'),
      ),
      getDocs(query(collection(db, 'communityMembers'), where('uid', '==', uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'communityMembers'),
      ),
    ]);

  const voteMap = new Map<string, -1 | 1>();
  votesSnap.forEach((d) => {
    const data = d.data();
    voteMap.set(`${data.targetType}:${data.targetId}`, data.value === -1 ? -1 : 1);
  });

  const bookmarkSet = new Set<string>();
  bookmarksSnap.forEach((d) => bookmarkSet.add(String(d.data().postId)));

  const reactionMap = new Map<string, ReactionType>();
  reactionsSnap.forEach((d) => reactionMap.set(String(d.data().postId), d.data().reaction));

  const pollVoteMap = new Map<string, string>();
  pollVotesSnap.forEach((d) => pollVoteMap.set(String(d.data().postId), String(d.data().optionId)));

  const blockedSet = new Set<string>();
  blocksSnap.forEach((d) => blockedSet.add(String(d.data().blockedUid)));

  const memberMap = new Map<
    string,
    { role: 'member' | 'moderator' | 'owner'; status: 'active' | 'pending' | 'banned' | 'muted' }
  >();
  membersSnap.forEach((d) => {
    const data = d.data();
    memberMap.set(String(data.communitySlug), {
      role: data.role,
      status: data.status,
    });
  });

  return { voteMap, bookmarkSet, reactionMap, pollVoteMap, blockedSet, memberMap };
}

async function getCurrentUserPublicRow(options?: { allowAnonymous?: boolean }): Promise<DocumentData> {
  const u = requireSignedInUser(options);
  const snap = await getDoc(doc(db, 'users', u.uid)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${u.uid}`),
  );
  if (!snap.exists()) {
    throw new FirestoreApiError('Account profile not initialized.', 401);
  }
  const data = snap.data();
  if (data.isSuspended) {
    throw new FirestoreApiError('Your account is currently suspended.', 403);
  }
  if (!data.username) {
    if (u.isAnonymous) {
      return { ...data, username: guestUsernameForUid(u.uid), isAnonymous: true };
    }
    throw new FirestoreApiError('Complete your username selection before performing this action.', 403);
  }
  return data;
}

async function createNotificationDoc(params: {
  userUid: string;
  type: NotificationItem['type'];
  actorUid: string;
  actorUsername: string;
  actorAvatarUrl: string;
  title: string;
  body: string;
  link: string;
}) {
  if (!params.userUid || params.userUid === params.actorUid) return;
  const id = newId('ntf');
  await setDoc(doc(db, 'notifications', id), {
    id,
    userUid: params.userUid,
    type: params.type,
    actorUid: params.actorUid,
    actorUsername: params.actorUsername,
    actorAvatarUrl: params.actorAvatarUrl,
    title: params.title.slice(0, 160),
    body: params.body.slice(0, 300),
    link: params.link.slice(0, 300),
    isRead: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `notifications/${id}`));
}

async function writeModLog(params: {
  communityId: string | null;
  communityOwnerUid?: string | null;
  actorUid: string;
  actorUsername: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}) {
  let ownerUid = params.communityOwnerUid ?? null;
  if (params.communityId && !ownerUid) {
    const comSnap = await getDoc(doc(db, 'communities', params.communityId)).catch(() => null);
    if (comSnap?.exists()) {
      ownerUid = String(comSnap.data().ownerUid || '');
    }
  }
  const id = newId('mod');
  await setDoc(
    doc(db, 'modLogs', id),
    stripUndefined({
      id,
      communityId: params.communityId,
      ...(ownerUid ? { communityOwnerUid: ownerUid } : {}),
      actorUid: params.actorUid,
      actorUsername: params.actorUsername,
      action: params.action.slice(0, 60),
      targetType: params.targetType.slice(0, 40),
      targetId: params.targetId.slice(0, 128),
      details: params.details.slice(0, 400),
      createdAt: serverTimestamp(),
    }),
  ).catch((e) => handleFirestoreError(e, OperationType.CREATE, `modLogs/${id}`));
}

function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_]{3,24})/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 10);
}

async function notifyMentions(params: {
  text: string;
  actorUid: string;
  actorUsername: string;
  actorAvatarUrl: string;
  title: string;
  link: string;
}) {
  const handles = extractMentions(params.text);
  for (const handle of handles) {
    const resSnap = await getDoc(doc(db, 'usernames', handle)).catch(() => null);
    const targetUid = resSnap?.exists() ? String(resSnap.data().uid) : null;
    if (targetUid && targetUid !== params.actorUid) {
      await createNotificationDoc({
        userUid: targetUid,
        type: 'mention',
        actorUid: params.actorUid,
        actorUsername: params.actorUsername,
        actorAvatarUrl: params.actorAvatarUrl,
        title: params.title,
        body: params.text.slice(0, 140),
        link: params.link,
      });
    }
  }
}

function buildAchievements(params: {
  existing: AchievementBadge[];
  reputation: number;
  postCount: number;
  followersCount?: number;
  projectsCount?: number;
  hasGithubSite?: boolean;
  watchlistsCount?: number;
  communitiesOwned?: number;
  streakDays?: number;
  mangaSeriesCount?: number;
  mangaChaptersCount?: number;
  mangaViewsCount?: number;
  mangaBookmarksCount?: number;
}): AchievementBadge[] {
  const map = new Map<string, AchievementBadge>(params.existing.map((a) => [a.id, a]));
  const now = new Date().toISOString();
  const award = (id: string, label: string, description: string) => {
    if (!map.has(id)) {
      map.set(id, { id, label, description, earnedAt: now });
    }
  };
  if (params.postCount >= 1) award('first_post', 'First Dispatch', 'Published your first post on Aqua Community.');
  if (params.postCount >= 5) award('prolific_writer', 'Chronicle Contributor', 'Published 5+ posts across Aqua Community.');
  if ((params.communitiesOwned || 0) >= 1) award('community_founder', 'Community Founder', 'Founded an Aqua Community space.');
  if ((params.followersCount || 0) >= 5) award('connected_voice', 'Connected Voice', 'Reached 5+ community followers.');
  if ((params.projectsCount || 0) >= 1) award('tech_builder', 'Tech Creator', 'Published a project to the Developer Showcase.');
  if (params.hasGithubSite) award('github_publisher', 'Open Web Publisher', 'Published a live website from a GitHub repository.');
  if ((params.watchlistsCount || 0) >= 5) award('archivist', 'Entertainment Archivist', 'Tracked 5+ titles in your Watchlist.');
  if ((params.watchlistsCount || 0) >= 15) award('grand_curator', 'Grand Curator', 'Tracked 15+ titles in your Watchlist.');
  if (params.reputation >= 25) award('rising_voice', 'Rising Voice', 'Reached 25 community reputation.');
  if (params.reputation >= 100) award('pillar', 'Community Pillar', 'Reached 100 community reputation.');
  if (params.reputation >= 250) award('luminary', 'Aqua Luminary', 'Reached 250 community reputation.');
  if ((params.streakDays || 0) >= 7) award('streak_7', 'Weekly Regular', 'Completed a 7-day daily check-in streak on Aqua Community.');
  if ((params.streakDays || 0) >= 30) award('streak_30', 'Dedicated Steward', 'Completed a 30-day daily check-in streak on Aqua Community.');
  if ((params.mangaSeriesCount || 0) >= 1) award('manga_debut', 'Manga Debut', 'Published an original Manga, Manhwa, or Webtoon series on Aqua Community.');
  if ((params.mangaChaptersCount || 0) >= 5) award('manga_prolific', 'Serialized Creator', 'Published 5+ manga or webtoon chapters on Aqua Community.');
  if ((params.mangaViewsCount || 0) >= 50 || (params.mangaBookmarksCount || 0) >= 5) {
    award('manga_acclaimed', 'Acclaimed Mangaka', 'Reached 50+ series reads or 5+ reader bookmarks on Aqua Community.');
  }
  return Array.from(map.values()).slice(0, 25);
}

// =========================================================================
// Auth & Onboarding & User Settings
// =========================================================================

async function getDocResilient(
  ref: ReturnType<typeof doc>,
  path: string,
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await getDoc(ref);
    } catch (err: any) {
      lastError = err;
      const code = String(err?.code || '').toLowerCase();
      const msg = String(err?.message || '').toLowerCase();
      const isTransientOffline =
        code === 'unavailable' || msg.includes('offline') || msg.includes('unavailable');
      if (!isTransientOffline || attempt === 2) {
        return handleFirestoreError(err, OperationType.GET, path);
      }
      await enableNetwork(db).catch(() => {});
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return handleFirestoreError(lastError, OperationType.GET, path);
}

const inFlightUserInit = new Map<string, Promise<{ user: UserProfile }>>();

export async function getOrCreateCurrentUser(): Promise<{ user: UserProfile }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const existingPromise = inFlightUserInit.get(u.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const initPromise = getOrCreateCurrentUserInternal(u).finally(() => {
    inFlightUserInit.delete(u.uid);
  });
  inFlightUserInit.set(u.uid, initPromise);
  return initPromise;
}

async function getOrCreateCurrentUserInternal(
  u: NonNullable<typeof auth.currentUser>,
): Promise<{ user: UserProfile }> {
  const userRef = doc(db, 'users', u.uid);
  const privRef = doc(db, 'usersPrivate', u.uid);

  const [pubSnap, privSnap] = await Promise.all([
    getDocResilient(userRef, `users/${u.uid}`),
    getDocResilient(privRef, `usersPrivate/${u.uid}`),
  ]);

  const shouldBeAdmin = isCurrentUserAdminEmail();

  if (!pubSnap.exists() || !privSnap.exists()) {
    const isAnon = Boolean(u.isAnonymous);
    const tokenResult = !isAnon ? await u.getIdTokenResult().catch(() => null) : null;
    const tokenEmail =
      !isAnon && typeof tokenResult?.claims?.email === 'string'
        ? tokenResult.claims.email
        : u.email || '';
    const tokenEmailVerified =
      !isAnon && typeof tokenResult?.claims?.email_verified === 'boolean'
        ? tokenResult.claims.email_verified
        : u.emailVerified;

    const batch = writeBatch(db);
    const guestHandle = guestUsernameForUid(u.uid);
    const displayName = isAnon
      ? 'Guest Explorer'
      : (u.displayName || tokenEmail.split('@')[0] || 'Aqua Member').trim().slice(0, 60) ||
        'Aqua Member';
    const avatarUrl = isAnon ? '' : (u.photoURL || '').slice(0, 600);
    const needsPub = !pubSnap.exists();
    const needsPriv = !privSnap.exists();
    const failedPath = needsPub ? `users/${u.uid}` : `usersPrivate/${u.uid}`;

    if (needsPub) {
      batch.set(userRef, {
        uid: u.uid,
        username: isAnon ? guestHandle : null,
        usernameLower: isAnon ? guestHandle.toLowerCase() : null,
        displayName,
        isAnonymous: isAnon,
        bio: '',
        avatarUrl,
        coverUrl: '',
        reputation: 0,
        role: !isAnon && shouldBeAdmin ? 'admin' : 'user',
        isVerifiedCreator: !isAnon && (shouldBeAdmin || VERIFIED_CREATOR_UIDS.has(u.uid)),
        verifiedCreatorLabel:
          !isAnon && (shouldBeAdmin || VERIFIED_CREATOR_UIDS.has(u.uid)) ? 'Verified Creator' : '',
        isSuspended: false,
        achievements: [],
        socialLinks: {},
        followersCount: 0,
        followingCount: 0,
        joinedCommunitiesCount: 0,
        postCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (needsPriv) {
      batch.set(privRef, {
        uid: u.uid,
        email: isAnon ? '' : tokenEmail,
        emailVerified: isAnon ? false : tokenEmailVerified,
        privacy: DEFAULT_PRIVACY,
        notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
        theme: 'light',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (e: any) {
      const code = String(e?.code || '').toLowerCase();
      // Another tab or concurrent sign-in callback may have created the profile between read and write.
      if (code === 'permission-denied' || code === 'already-exists') {
        const [retryPub, retryPriv] = await Promise.all([
          getDoc(userRef).catch(() => null),
          getDoc(privRef).catch(() => null),
        ]);
        if (retryPub?.exists() && retryPriv?.exists()) {
          return {
            user: mapUserDoc(retryPub.data()!, retryPriv.data()!, { includeEmail: true }),
          };
        }
      }
      handleFirestoreError(e, OperationType.WRITE, failedPath);
    }

    const [freshPub, freshPriv] = await Promise.all([
      getDoc(userRef).catch((e) => handleFirestoreError(e, OperationType.GET, `users/${u.uid}`)),
      getDoc(privRef).catch((e) => handleFirestoreError(e, OperationType.GET, `usersPrivate/${u.uid}`)),
    ]);
    return {
      user: mapUserDoc(freshPub.data()!, freshPriv.data()!, { includeEmail: true }),
    };
  }

  const pubData = pubSnap.data()!;
  const privData = privSnap.data()!;
  if (pubData.isSuspended) {
    throw new FirestoreApiError('Your account is currently suspended.', 403);
  }

  // Upgrade guest profile automatically after linkWithPopup to Google
  if (!u.isAnonymous && u.emailVerified && pubData.isAnonymous === true) {
    const nextDisplayName =
      pubData.displayName === 'Guest Explorer' && u.displayName
        ? u.displayName.slice(0, 60)
        : String(pubData.displayName || 'Aqua Member');
    const nextAvatarUrl =
      !pubData.avatarUrl && u.photoURL ? u.photoURL.slice(0, 600) : String(pubData.avatarUrl || '');
    const clearGuestHandle = String(pubData.username || '').startsWith('guest_');
    const nextUsername = clearGuestHandle ? null : pubData.username;
    const nextUsernameLower = clearGuestHandle ? null : pubData.usernameLower;

    const shouldGrantCreatorBadge = !u.isAnonymous && (shouldBeAdmin || VERIFIED_CREATOR_UIDS.has(u.uid));
    const upgradeBatch = writeBatch(db);
    upgradeBatch.update(userRef, {
      isAnonymous: false,
      displayName: nextDisplayName,
      avatarUrl: nextAvatarUrl,
      username: nextUsername,
      usernameLower: nextUsernameLower,
      ...(shouldBeAdmin ? { role: 'admin' } : {}),
      ...(shouldGrantCreatorBadge && shouldBeAdmin && !pubData.isVerifiedCreator
        ? {
            isVerifiedCreator: true,
            verifiedCreatorLabel: pubData.verifiedCreatorLabel || 'Verified Creator',
          }
        : {}),
      updatedAt: serverTimestamp(),
    });
    upgradeBatch.update(privRef, {
      email: u.email || '',
      emailVerified: u.emailVerified,
      updatedAt: serverTimestamp(),
    });
    await upgradeBatch.commit().catch((e) =>
      handleFirestoreError(e, OperationType.UPDATE, `users/${u.uid}`),
    );

    pubData.isAnonymous = false;
    pubData.displayName = nextDisplayName;
    pubData.avatarUrl = nextAvatarUrl;
    pubData.username = nextUsername;
    pubData.usernameLower = nextUsernameLower;
    if (shouldBeAdmin) pubData.role = 'admin';
    if (shouldGrantCreatorBadge && shouldBeAdmin && !pubData.isVerifiedCreator) {
      pubData.isVerifiedCreator = true;
      pubData.verifiedCreatorLabel = pubData.verifiedCreatorLabel || 'Verified Creator';
    }
    privData.email = u.email || '';
    privData.emailVerified = u.emailVerified;
  } else if (
    !u.isAnonymous &&
    shouldBeAdmin &&
    (pubData.role !== 'admin' || !pubData.isVerifiedCreator)
  ) {
    const nextCreatorLabel = pubData.verifiedCreatorLabel || 'Verified Creator';
    await updateDoc(userRef, {
      role: 'admin',
      isVerifiedCreator: true,
      verifiedCreatorLabel: nextCreatorLabel,
      updatedAt: serverTimestamp(),
    }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `users/${u.uid}`));
    pubData.role = 'admin';
    pubData.isVerifiedCreator = true;
    pubData.verifiedCreatorLabel = nextCreatorLabel;
  }

  if (!u.isAnonymous) {
    const existingAch = Array.isArray(pubData.achievements) ? (pubData.achievements as AchievementBadge[]) : [];
    const syncedAch = buildAchievements({
      existing: existingAch,
      reputation: Number(pubData.reputation || 0),
      postCount: Number(pubData.postCount || 0),
      followersCount: Number(pubData.followersCount || 0),
    });
    if (syncedAch.length > existingAch.length) {
      await updateDoc(userRef, {
        achievements: syncedAch,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      pubData.achievements = syncedAch;
    }
  }

  return {
    user: mapUserDoc(pubData, privData, { includeEmail: true }),
  };
}

export async function completeOnboarding(body: unknown): Promise<{ user: UserProfile }> {
  const u = requireSignedInUser();
  const parsed = onboardingSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid onboarding input', 400);
  }

  const { username, displayName } = parsed.data;
  const usernameLower = username.toLowerCase();

  const existingHandle = await getDoc(doc(db, 'usernames', usernameLower)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `usernames/${usernameLower}`),
  );
  if (existingHandle.exists() && existingHandle.data().uid !== u.uid) {
    throw new FirestoreApiError('That username is already taken. Choose another handle.', 409);
  }

  const userRef = doc(db, 'users', u.uid);
  const pubSnap = await getDoc(userRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${u.uid}`),
  );
  if (!pubSnap.exists()) {
    await getOrCreateCurrentUser();
  }
  const currentPub = (await getDoc(userRef)).data()!;
  if (currentPub.username && currentPub.usernameLower !== usernameLower) {
    throw new FirestoreApiError('Username is already set for this account.', 400);
  }

  const batch = writeBatch(db);
  if (!existingHandle.exists()) {
    batch.set(doc(db, 'usernames', usernameLower), {
      uid: u.uid,
      username,
      createdAt: serverTimestamp(),
    });
  }
  batch.update(userRef, {
    username,
    usernameLower,
    displayName,
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.WRITE, `usernames/${usernameLower}`));

  return getOrCreateCurrentUser();
}

export async function updateUserSettings(body: unknown): Promise<{ user: UserProfile }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid settings payload', 400);
  }

  const d = parsed.data;
  const cleanRoleFlair = (d.roleFlair || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 32);
  const [pubSnap, privSnap] = await Promise.all([
    getDoc(doc(db, 'users', u.uid)).catch(() => null),
    getDoc(doc(db, 'usersPrivate', u.uid)).catch(() => null),
  ]);
  const existingPub = pubSnap?.exists() ? pubSnap.data() : null;
  const existingPriv = privSnap?.exists() ? privSnap.data() : null;
  const existingAge = {
    ...DEFAULT_AGE_VERIFICATION,
    ...(existingPriv?.privacy?.ageVerification || {}),
  };
  const nextAgeVerification = {
    isMinimumAgeConfirmed: Boolean(existingAge.isMinimumAgeConfirmed),
    isAdultVerified: Boolean(existingAge.isAdultVerified),
    allowMatureContent: existingAge.isAdultVerified
      ? Boolean(d.privacy.ageVerification?.allowMatureContent ?? existingAge.allowMatureContent)
      : false,
    verifiedAt: existingAge.verifiedAt || null,
  };
  const canEditCreatorLabel = Boolean(existingPub?.isVerifiedCreator);
  const cleanCreatorLabel =
    d.verifiedCreatorLabel !== undefined
      ? d.verifiedCreatorLabel.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 32)
      : undefined;

  const userUpdatePayload: Record<string, unknown> = {
    displayName: d.displayName,
    bio: d.bio,
    roleFlair: cleanRoleFlair,
    avatarUrl: d.avatarUrl || '',
    coverUrl: d.coverUrl || '',
    socialLinks: stripUndefined({
      github: d.socialLinks.github || '',
      website: d.socialLinks.website || '',
      x: d.socialLinks.x || '',
    }),
    updatedAt: serverTimestamp(),
  };
  if (canEditCreatorLabel && cleanCreatorLabel !== undefined) {
    userUpdatePayload.verifiedCreatorLabel = cleanCreatorLabel || 'Verified Creator';
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', u.uid), userUpdatePayload);
  batch.update(doc(db, 'usersPrivate', u.uid), {
    theme: d.theme,
    privacy: stripUndefined({
      ...d.privacy,
      publicSystem: d.privacy.publicSystem ?? DEFAULT_PUBLIC_SYSTEM,
      ageVerification: nextAgeVerification,
    }),
    notificationPrefs: d.notificationPrefs,
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, `users/${u.uid}`));
  return getOrCreateCurrentUser();
}

export async function verifyUserAge(body: unknown): Promise<{ user: UserProfile; age: number }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const parsed = verifyAgeSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Enter a valid birth month and year.', 400);
  }
  const { birthYear, birthMonth, allowMatureContent } = parsed.data;
  const now = new Date();
  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth() + 1;
  const age = nowYear - birthYear - (nowMonth < birthMonth ? 1 : 0);

  if (age < 13) {
    throw new FirestoreApiError(
      'Aqua Community requires members to be at least 13 years old under our Terms & Privacy Policy.',
      403,
    );
  }

  const privRef = doc(db, 'usersPrivate', u.uid);
  const privSnap = await getDoc(privRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `usersPrivate/${u.uid}`),
  );
  if (!privSnap.exists()) {
    throw new FirestoreApiError('Account settings record not found.', 404);
  }
  const existingPriv = privSnap.data();
  const existingPrivacy = existingPriv.privacy || { ...DEFAULT_PRIVACY };
  const isAdultVerified = age >= 18;

  await updateDoc(privRef, {
    privacy: stripUndefined({
      ...existingPrivacy,
      ageVerification: {
        isMinimumAgeConfirmed: true,
        isAdultVerified,
        allowMatureContent: isAdultVerified ? Boolean(allowMatureContent) : false,
        verifiedAt: new Date().toISOString(),
      },
    }),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `usersPrivate/${u.uid}`));

  const updated = await getOrCreateCurrentUser();
  return { ...updated, age };
}

export async function updateUserTheme(body: unknown): Promise<{ theme: 'light' | 'dark' }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const nextTheme = (body as any)?.theme === 'dark' ? 'dark' : (body as any)?.theme === 'light' ? 'light' : null;
  if (!nextTheme) {
    throw new FirestoreApiError('Theme must be light or dark.', 400);
  }
  await updateDoc(doc(db, 'usersPrivate', u.uid), {
    theme: nextTheme,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `usersPrivate/${u.uid}`));
  return { theme: nextTheme };
}

export async function exportUserAccountData() {
  const u = requireSignedInUser({ allowAnonymous: true });
  const [pubSnap, privSnap, postsSnap, watchlistsSnap, projectsSnap, bookmarksSnap] =
    await Promise.all([
      getDoc(doc(db, 'users', u.uid)).catch((e) =>
        handleFirestoreError(e, OperationType.GET, `users/${u.uid}`),
      ),
      getDoc(doc(db, 'usersPrivate', u.uid)).catch((e) =>
        handleFirestoreError(e, OperationType.GET, `usersPrivate/${u.uid}`),
      ),
      getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'posts'),
      ),
      getDocs(query(collection(db, 'watchlists'), where('userUid', '==', u.uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'watchlists'),
      ),
      getDocs(query(collection(db, 'projects'), where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'projects'),
      ),
      getDocs(query(collection(db, 'bookmarks'), where('uid', '==', u.uid))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'bookmarks'),
      ),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    platform: 'Aqua Community',
    profile: pubSnap.exists()
      ? mapUserDoc(pubSnap.data()!, privSnap.exists() ? privSnap.data()! : null, { includeEmail: true })
      : null,
    posts: postsSnap.docs
      .map((d) => d.data())
      .filter((p) => p.authorUid === u.uid)
      .map((p) => mapPostDoc(p)),
    watchlists: watchlistsSnap.docs.map((d) => mapWatchlistDoc(d.data())),
    projects: projectsSnap.docs
      .map((d) => d.data())
      .filter((pr) => pr.ownerUid === u.uid)
      .map((pr) => mapProjectDoc(pr)),
    bookmarks: bookmarksSnap.docs.map((d) => ({
      postId: d.data().postId,
      createdAt: toIso(d.data().createdAt),
    })),
  };
}

export async function deleteOwnAccount(): Promise<{ deleted: true }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const pubSnap = await getDoc(doc(db, 'users', u.uid)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${u.uid}`),
  );
  const usernameLower = pubSnap.exists() ? pubSnap.data()?.usernameLower : null;
  const isAnonUser = Boolean(u.isAnonymous || pubSnap.data()?.isAnonymous);

  const batch = writeBatch(db);
  batch.delete(doc(db, 'usersPrivate', u.uid));
  batch.delete(doc(db, 'users', u.uid));
  if (usernameLower && !isAnonUser && !String(usernameLower).startsWith('guest_')) {
    const unameRef = doc(db, 'usernames', String(usernameLower));
    const unameSnap = await getDoc(unameRef).catch(() => null);
    if (unameSnap?.exists()) {
      batch.delete(unameRef);
    }
  }
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.DELETE, `users/${u.uid}`));
  return { deleted: true };
}

// =========================================================================
// Communities & Moderation
// =========================================================================

export async function listCommunities(params: URLSearchParams): Promise<{ communities: Community[] }> {
  const viewerUid = auth.currentUser?.uid;
  const division = params.get('division') || '';
  const category = params.get('category') || '';
  const qText = (params.get('q') || '').trim().toLowerCase();
  const sort = params.get('sort') || 'members';
  const joinedOnly = params.get('joined') === 'true';

  const isAdmin = await isCurrentUserAdmin();
  const comSnap = await getDocs(
    isAdmin
      ? collection(db, 'communities')
      : query(collection(db, 'communities'), where('visibility', 'in', ['public', 'restricted'])),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'communities'));

  const viewerCtx = await getViewerContext(viewerUid);

  let communities = comSnap.docs.map((d) => {
    const data = d.data();
    return mapCommunityDoc(data, viewerCtx.memberMap.get(String(data.slug)) || null);
  });

  if (division === 'entertainment' || division === 'technology') {
    communities = communities.filter((c) => c.division === division);
  }
  if (category) {
    communities = communities.filter((c) => c.category === category);
  }
  if (qText) {
    communities = communities.filter(
      (c) =>
        c.name.toLowerCase().includes(qText) ||
        c.slug.toLowerCase().includes(qText) ||
        c.description.toLowerCase().includes(qText) ||
        c.category.toLowerCase().includes(qText),
    );
  }
  if (joinedOnly) {
    communities = communities.filter((c) => c.membershipStatus === 'active');
  }

  communities.sort((a, b) => {
    if (sort === 'new') return b.createdAt.localeCompare(a.createdAt);
    if (sort === 'activity') return b.postCount - a.postCount || b.memberCount - a.memberCount;
    return b.memberCount - a.memberCount;
  });

  return { communities };
}

export async function createCommunity(body: unknown): Promise<{ community: Community }> {
  const userRow = await getCurrentUserPublicRow();
  await assertPlatformFlag(
    'allowNewCommunities',
    'Creating new communities is temporarily paused by platform administrators.',
  );
  const parsed = createCommunitySchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid community input', 400);
  }

  const d = parsed.data;
  const slugCheck = communitySlugSchema.safeParse(d.slug);
  if (!slugCheck.success) {
    throw new FirestoreApiError(slugCheck.error.issues[0]?.message || 'Invalid slug', 400);
  }
  const slug = slugCheck.data;

  const existing = await getDoc(doc(db, 'communities', slug)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
  );
  if (existing.exists()) {
    throw new FirestoreApiError(`A community with slug c/${slug} already exists.`, 409);
  }

  const defaultAllowed: PostType[] =
    d.division === 'entertainment'
      ? ['text', 'media', 'link', 'poll']
      : ['text', 'media', 'link', 'code', 'poll', 'showcase', 'vibe_prompt', 'devlog'];

  const batch = writeBatch(db);
  batch.set(doc(db, 'communities', slug), {
    id: slug,
    slug,
    name: d.name,
    division: d.division,
    category: d.category,
    description: d.description,
    iconUrl: '',
    bannerUrl: '',
    welcomeMessage: '',
    flairs: [],
    isArchived: false,
    accentColor: '#0284c7',
    memberLabel: '',
    defaultSort: 'hot',
    layoutDensity: 'comfortable',
    requireFlair: false,
    postingGuideline: '',
    customLinks: [],
    visibility: d.visibility,
    joinPolicy: d.joinPolicy,
    postApprovalRequired: d.postApprovalRequired,
    allowedPostTypes: defaultAllowed,
    rules: [],
    ownerUid: userRow.uid,
    memberCount: 1,
    postCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const memberId = `${slug}_${userRow.uid}`;
  batch.set(doc(db, 'communityMembers', memberId), {
    id: memberId,
    communitySlug: slug,
    uid: userRow.uid,
    username: String(userRow.username),
    displayName: String(userRow.displayName),
    avatarUrl: String(userRow.avatarUrl || ''),
    role: 'owner',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const nextAchievements = buildAchievements({
    existing: Array.isArray(userRow.achievements) ? userRow.achievements : [],
    reputation: Number(userRow.reputation || 0),
    postCount: Number(userRow.postCount || 0),
    communitiesOwned: 1,
  });

  batch.update(doc(db, 'users', userRow.uid), {
    joinedCommunitiesCount: Number(userRow.joinedCommunitiesCount || 0) + 1,
    achievements: nextAchievements,
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.CREATE, `communities/${slug}`));

  await writeModLog({
    communityId: slug,
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    action: 'community_created',
    targetType: 'community',
    targetId: slug,
    details: `Created c/${slug}`,
  });

  const snap = await getDoc(doc(db, 'communities', slug));
  return {
    community: mapCommunityDoc(snap.data()!, { role: 'owner', status: 'active' }),
  };
}

export async function getCommunityDetail(slugInput: string) {
  const slug = slugInput.toLowerCase();
  const viewerUid = auth.currentUser?.uid;

  const comSnap = await getDoc(doc(db, 'communities', slug)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
  );
  if (!comSnap.exists()) {
    throw new FirestoreApiError('Community not found', 404);
  }
  const comData = comSnap.data();

  let membership: { role: 'member' | 'moderator' | 'owner'; status: 'active' | 'pending' | 'banned' } | null = null;
  if (viewerUid) {
    const mSnap = await getDoc(doc(db, 'communityMembers', `${slug}_${viewerUid}`)).catch(() => null);
    if (mSnap?.exists()) {
      const md = mSnap.data();
      membership = { role: md.role, status: md.status };
    }
  }

  const activeSnap = await getDocs(
    query(collection(db, 'communityMembers'), where('status', '==', 'active')),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'communityMembers'));

  const moderators = activeSnap.docs
    .map((d) => d.data())
    .filter((m) => m.communitySlug === slug && (m.role === 'owner' || m.role === 'moderator'))
    .map((m) => ({
      uid: String(m.uid),
      username: String(m.username),
      displayName: String(m.displayName),
      avatarUrl: String(m.avatarUrl || ''),
      role: m.role as 'owner' | 'moderator',
    }));

  return {
    community: mapCommunityDoc(comData, membership),
    moderators,
  };
}

export async function joinCommunity(slugInput: string) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();

  const comSnap = await getDoc(doc(db, 'communities', slug)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
  );
  if (!comSnap.exists()) throw new FirestoreApiError('Community not found', 404);
  const comData = comSnap.data();

  const memberId = `${slug}_${userRow.uid}`;
  const memRef = doc(db, 'communityMembers', memberId);
  const memSnap = await getDoc(memRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communityMembers/${memberId}`),
  );

  if (memSnap.exists()) {
    const cur = memSnap.data();
    if (cur.status === 'banned') {
      throw new FirestoreApiError('You are banned from this community.', 403);
    }
    return { status: cur.status, role: cur.role };
  }

  const nextStatus = comData.joinPolicy === 'approval_required' ? 'pending' : 'active';
  const batch = writeBatch(db);
  batch.set(memRef, {
    id: memberId,
    communitySlug: slug,
    uid: userRow.uid,
    username: String(userRow.username),
    displayName: String(userRow.displayName),
    avatarUrl: String(userRow.avatarUrl || ''),
    role: 'member',
    status: nextStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (nextStatus === 'active') {
    batch.update(doc(db, 'communities', slug), {
      memberCount: Number(comData.memberCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', userRow.uid), {
      joinedCommunitiesCount: Number(userRow.joinedCommunitiesCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.WRITE, `communityMembers/${memberId}`));
  return { status: nextStatus, role: 'member' };
}

export async function leaveCommunity(slugInput: string) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();

  const comSnap = await getDoc(doc(db, 'communities', slug)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
  );
  if (!comSnap.exists()) throw new FirestoreApiError('Community not found', 404);
  const comData = comSnap.data();

  const memberId = `${slug}_${userRow.uid}`;
  const memSnap = await getDoc(doc(db, 'communityMembers', memberId)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communityMembers/${memberId}`),
  );
  if (!memSnap.exists()) throw new FirestoreApiError('You are not a member of this community.', 400);

  const mem = memSnap.data();
  if (mem.role === 'owner') {
    throw new FirestoreApiError('Community owners must transfer ownership before leaving.', 400);
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, 'communityMembers', memberId));
  if (mem.status === 'active') {
    batch.update(doc(db, 'communities', slug), {
      memberCount: Math.max(0, Number(comData.memberCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', userRow.uid), {
      joinedCommunitiesCount: Math.max(0, Number(userRow.joinedCommunitiesCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.DELETE, `communityMembers/${memberId}`));
  return { left: true };
}

async function assertCommunityMod(slug: string, uid: string) {
  const isAdmin = await isCurrentUserAdmin();
  const comSnap = await getDoc(doc(db, 'communities', slug)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
  );
  if (!comSnap.exists()) throw new FirestoreApiError('Community not found', 404);

  if (isAdmin) return { comData: comSnap.data(), isAdmin: true };

  const memSnap = await getDoc(doc(db, 'communityMembers', `${slug}_${uid}`)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communityMembers/${slug}_${uid}`),
  );
  if (!memSnap.exists()) throw new FirestoreApiError('Moderator or Owner permissions required', 403);
  const mem = memSnap.data();
  if (mem.status !== 'active' || (mem.role !== 'owner' && mem.role !== 'moderator')) {
    throw new FirestoreApiError('Moderator or Owner permissions required', 403);
  }
  return { comData: comSnap.data(), isAdmin: false };
}

export async function updateCommunity(slugInput: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();
  const { comData } = await assertCommunityMod(slug, userRow.uid);

  const parsed = updateCommunitySchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid community settings', 400);
  }
  const d = parsed.data;

  await updateDoc(doc(db, 'communities', slug), {
    name: d.name,
    description: d.description,
    iconUrl: d.iconUrl || '',
    bannerUrl: d.bannerUrl || '',
    welcomeMessage: d.welcomeMessage || '',
    flairs: d.flairs || [],
    isArchived: Boolean(d.isArchived),
    accentColor: d.accentColor || '#0284c7',
    memberLabel: d.memberLabel || '',
    defaultSort: d.defaultSort || 'hot',
    layoutDensity: d.layoutDensity || 'comfortable',
    requireFlair: Boolean(d.requireFlair),
    postingGuideline: d.postingGuideline || '',
    customLinks: (d.customLinks || []).slice(0, 5),
    visibility: d.visibility,
    joinPolicy: d.joinPolicy,
    postApprovalRequired: d.postApprovalRequired,
    allowedPostTypes: d.allowedPostTypes,
    rules: d.rules,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `communities/${slug}`));

  await writeModLog({
    communityId: slug,
    communityOwnerUid: String(comData.ownerUid),
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    action: 'update_settings',
    targetType: 'community',
    targetId: slug,
    details: `Updated settings for c/${slug}`,
  });

  const updated = await getDoc(doc(db, 'communities', slug));
  return { community: mapCommunityDoc(updated.data()!) };
}

export async function deleteCommunity(slugInput: string) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();
  const isAdmin = await isCurrentUserAdmin();
  const comRef = doc(db, 'communities', slug);
  const comSnap = await getDoc(comRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
  );
  if (!comSnap.exists()) throw new FirestoreApiError('Community not found', 404);
  const comData = comSnap.data();

  if (comData.ownerUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the community owner or a platform admin can delete this community.', 403);
  }

  const batch = writeBatch(db);
  batch.delete(comRef);
  const ownerMemberRef = doc(db, 'communityMembers', `${slug}_${comData.ownerUid}`);
  const ownerMemSnap = await getDoc(ownerMemberRef).catch(() => null);
  if (ownerMemSnap?.exists()) {
    batch.delete(ownerMemberRef);
  }
  if (comData.ownerUid === userRow.uid) {
    batch.update(doc(db, 'users', userRow.uid), {
      joinedCommunitiesCount: Math.max(0, Number(userRow.joinedCommunitiesCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.DELETE, `communities/${slug}`));

  await writeModLog({
    communityId: null,
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    action: 'community_deleted',
    targetType: 'community',
    targetId: slug,
    details: `Deleted community c/${slug}`,
  });

  return { deleted: true };
}

export async function getCommunityManage(slugInput: string) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();
  const { comData, isAdmin } = await assertCommunityMod(slug, userRow.uid);

  const isOwnerOrAdmin = isAdmin || comData.ownerUid === userRow.uid;

  const [postsSnap, membersSnap, reportsSnap, actorLogsSnap, ownerLogsSnap] = await Promise.all([
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'posts'),
    ),
    getDocs(
      query(collection(db, 'communityMembers'), where('status', 'in', ['active', 'pending', 'muted', 'banned'])),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'communityMembers')),
    getDocs(
      isAdmin
        ? collection(db, 'reports')
        : isOwnerOrAdmin
        ? query(collection(db, 'reports'), where('communityOwnerUid', '==', userRow.uid))
        : query(collection(db, 'reports'), where('communityModUids', 'array-contains', userRow.uid)),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'reports')),
    getDocs(
      isAdmin
        ? collection(db, 'modLogs')
        : query(collection(db, 'modLogs'), where('actorUid', '==', userRow.uid)),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'modLogs')),
    isOwnerOrAdmin && !isAdmin
      ? getDocs(query(collection(db, 'modLogs'), where('communityOwnerUid', '==', userRow.uid))).catch(() => null)
      : Promise.resolve(null),
  ]);

  const communityPosts = postsSnap.docs
    .map((d) => d.data())
    .filter((p) => p.communitySlug === slug)
    .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
    .map((p) => mapPostDoc(p));

  const pendingPosts = communityPosts.filter((p) => p.approvalStatus === 'pending');

  const members = membersSnap.docs
    .map((d) => d.data())
    .filter((m) => m.communitySlug === slug)
    .map((m) => ({
      uid: String(m.uid),
      username: String(m.username),
      displayName: String(m.displayName),
      role: m.role as 'member' | 'moderator' | 'owner',
      status: m.status as 'active' | 'pending' | 'muted' | 'banned',
      joinedAt: toIso(m.createdAt),
    }))
    .sort((a, b) => {
      const rank = (r: string) => (r === 'owner' ? 0 : r === 'moderator' ? 1 : 2);
      return rank(a.role) - rank(b.role);
    });

  const viewerMembership = members.find((m) => m.uid === userRow.uid);

  const reports = reportsSnap.docs
    .map((d) => d.data())
    .filter((r) => r.communityId === slug)
    .map((r) => mapReportDoc(r))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const logDocMap = new Map<string, DocumentData>();
  actorLogsSnap.docs.forEach((d) => logDocMap.set(d.id, d.data()));
  ownerLogsSnap?.docs.forEach((d) => logDocMap.set(d.id, d.data()));

  const modLogs = Array.from(logDocMap.values())
    .filter((l) => l.communityId === slug)
    .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
    .map((l) => ({
      id: String(l.id),
      communityId: l.communityId ?? null,
      actorUid: String(l.actorUid),
      actorUsername: String(l.actorUsername),
      action: String(l.action),
      targetType: String(l.targetType),
      targetId: String(l.targetId),
      details: String(l.details),
      createdAt: toIso(l.createdAt),
    }));

  return {
    community: mapCommunityDoc(
      comData,
      viewerMembership
        ? { role: viewerMembership.role, status: viewerMembership.status }
        : comData.ownerUid === userRow.uid
        ? { role: 'owner', status: 'active' }
        : null,
    ),
    pendingPosts,
    allPosts: communityPosts,
    members,
    reports,
    modLogs,
  };
}

export async function resolveCommunityReport(slugInput: string, reportId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();
  const { comData, isAdmin } = await assertCommunityMod(slug, userRow.uid);
  const isOwnerOrAdmin = isAdmin || comData.ownerUid === userRow.uid;

  const parsed = resolveReportSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid report resolution payload.', 400);
  }
  const { status, resolutionAction, resolutionNote, bulkForTarget } = parsed.data;

  const reportRef = doc(db, 'reports', reportId);
  const reportSnap = await getDoc(reportRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `reports/${reportId}`),
  );
  if (!reportSnap.exists() || reportSnap.data().communityId !== slug) {
    throw new FirestoreApiError('Report not found in this community.', 404);
  }
  const repData = reportSnap.data();

  const reportsToUpdate: Array<{ id: string; reporterUid: string }> = [
    { id: reportId, reporterUid: String(repData.reporterUid) },
  ];

  if (bulkForTarget && (status === 'resolved' || status === 'dismissed')) {
    const relatedSnap = await getDocs(
      isAdmin
        ? collection(db, 'reports')
        : isOwnerOrAdmin
        ? query(collection(db, 'reports'), where('communityOwnerUid', '==', userRow.uid))
        : query(collection(db, 'reports'), where('communityModUids', 'array-contains', userRow.uid)),
    ).catch(() => null);
    if (relatedSnap) {
      relatedSnap.docs.forEach((d) => {
        const rd = d.data();
        if (
          d.id !== reportId &&
          rd.communityId === slug &&
          rd.targetType === repData.targetType &&
          rd.targetId === repData.targetId &&
          (rd.status === 'open' || rd.status === 'in_review')
        ) {
          reportsToUpdate.push({ id: d.id, reporterUid: String(rd.reporterUid) });
        }
      });
    }
  }

  const batch = writeBatch(db);
  const resolvedStamp = status === 'resolved' || status === 'dismissed' ? serverTimestamp() : null;
  for (const item of reportsToUpdate) {
    batch.update(doc(db, 'reports', item.id), {
      status,
      resolvedBy: userRow.uid,
      resolvedByUsername: String(userRow.username),
      resolutionAction: status === 'resolved' ? resolutionAction : 'none',
      resolutionNote: resolutionNote || '',
      resolvedAt: resolvedStamp,
      updatedAt: serverTimestamp(),
    });
  }

  let appliedContentMod = '';
  if (status === 'resolved' && resolutionAction !== 'none') {
    if (repData.targetType === 'post') {
      const pRef = doc(db, 'posts', String(repData.targetId));
      const pSnap = await getDoc(pRef).catch(() => null);
      if (pSnap?.exists() && pSnap.data().communitySlug === slug) {
        const pData = pSnap.data();
        if (resolutionAction === 'content_removed') {
          batch.update(pRef, { approvalStatus: 'removed', updatedAt: serverTimestamp() });
          if (pData.approvalStatus === 'approved') {
            batch.update(doc(db, 'communities', slug), {
              postCount: Math.max(0, Number(comData.postCount || 1) - 1),
              updatedAt: serverTimestamp(),
            });
          }
          appliedContentMod = 'removed post from feed';
        } else if (resolutionAction === 'content_deleted') {
          batch.update(pRef, { isDeleted: true, updatedAt: serverTimestamp() });
          if (pData.approvalStatus === 'approved') {
            batch.update(doc(db, 'communities', slug), {
              postCount: Math.max(0, Number(comData.postCount || 1) - 1),
              updatedAt: serverTimestamp(),
            });
          }
          appliedContentMod = 'deleted post';
        } else if (resolutionAction === 'thread_locked') {
          batch.update(pRef, { isLocked: true, updatedAt: serverTimestamp() });
          appliedContentMod = 'locked post comments';
        }
      }
    } else if (
      repData.targetType === 'comment' &&
      (resolutionAction === 'content_removed' || resolutionAction === 'content_deleted')
    ) {
      const cRef = doc(db, 'comments', String(repData.targetId));
      const cSnap = await getDoc(cRef).catch(() => null);
      if (cSnap?.exists() && cSnap.data().communitySlug === slug) {
        batch.update(cRef, {
          isDeleted: true,
          body: '[removed by moderator]',
          updatedAt: serverTimestamp(),
        });
        appliedContentMod = 'removed comment';
      }
    }
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, `reports/${reportId}`));

  await writeModLog({
    communityId: slug,
    communityOwnerUid: String(comData.ownerUid),
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    action: `report_${status}`,
    targetType: String(repData.targetType || 'report'),
    targetId: String(repData.targetId || reportId),
    details: `Marked ${reportsToUpdate.length} report(s) as ${status}${appliedContentMod ? ` and ${appliedContentMod}` : ''}${resolutionNote ? `: ${resolutionNote}` : ''}`.slice(0, 400),
  });

  if (status === 'resolved' || status === 'dismissed') {
    const notifiedUids = new Set<string>();
    for (const item of reportsToUpdate) {
      if (item.reporterUid && item.reporterUid !== userRow.uid && !notifiedUids.has(item.reporterUid)) {
        notifiedUids.add(item.reporterUid);
        await createNotificationDoc({
          userUid: item.reporterUid,
          type: 'mod',
          actorUid: userRow.uid,
          actorUsername: String(userRow.username),
          actorAvatarUrl: String(userRow.avatarUrl || ''),
          title: `Your c/${slug} report was ${status}`,
          body:
            resolutionNote ||
            (appliedContentMod
              ? `Moderator action taken (${appliedContentMod}).`
              : `Moderators reviewed your report and marked it ${status}.`),
          link: '/settings#my-reports',
        }).catch(() => {});
      }
    }
  }

  return { ok: true, updatedCount: reportsToUpdate.length };
}

export async function moderateCommunityPost(slugInput: string, postId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();
  const { comData } = await assertCommunityMod(slug, userRow.uid);

  const action = String((body as any)?.action || '');
  const postSnap = await getDoc(doc(db, 'posts', postId)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `posts/${postId}`),
  );
  if (!postSnap.exists() || postSnap.data().communitySlug !== slug) {
    throw new FirestoreApiError('Post not found in this community', 404);
  }
  const postData = postSnap.data();

  const batch = writeBatch(db);
  if (action === 'approve') {
    batch.update(doc(db, 'posts', postId), {
      approvalStatus: 'approved',
      updatedAt: serverTimestamp(),
    });
    if (postData.approvalStatus !== 'approved') {
      batch.update(doc(db, 'communities', slug), {
        postCount: Number(comData.postCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
  } else if (action === 'remove') {
    batch.update(doc(db, 'posts', postId), {
      approvalStatus: 'removed',
      updatedAt: serverTimestamp(),
    });
    if (postData.approvalStatus === 'approved') {
      batch.update(doc(db, 'communities', slug), {
        postCount: Math.max(0, Number(comData.postCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    }
  } else if (action === 'delete') {
    batch.update(doc(db, 'posts', postId), {
      isDeleted: true,
      updatedAt: serverTimestamp(),
    });
    if (postData.approvalStatus === 'approved') {
      batch.update(doc(db, 'communities', slug), {
        postCount: Math.max(0, Number(comData.postCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    }
  } else if (action === 'pin' || action === 'unpin') {
    batch.update(doc(db, 'posts', postId), {
      isPinned: action === 'pin',
      updatedAt: serverTimestamp(),
    });
  } else if (action === 'lock' || action === 'unlock') {
    batch.update(doc(db, 'posts', postId), {
      isLocked: action === 'lock',
      updatedAt: serverTimestamp(),
    });
  } else if (action === 'flair') {
    const nextFlair = String((body as any)?.flair || '').trim().slice(0, 40);
    batch.update(doc(db, 'posts', postId), {
      flair: nextFlair,
      updatedAt: serverTimestamp(),
    });
  } else {
    throw new FirestoreApiError('Unsupported moderation action', 400);
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, `posts/${postId}`));

  if (action === 'approve') {
    await createNotificationDoc({
      userUid: String(postData.authorUid),
      type: 'mod',
      actorUid: userRow.uid,
      actorUsername: String(userRow.username),
      actorAvatarUrl: String(userRow.avatarUrl || ''),
      title: `Post approved in c/${slug}`,
      body: String(postData.title),
      link: `/c/${slug}/post/${postId}`,
    });
  }

  await writeModLog({
    communityId: slug,
    communityOwnerUid: String(comData.ownerUid),
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    action: `post_${action}`,
    targetType: 'post',
    targetId: postId,
    details: `${action} on "${String(postData.title).slice(0, 60)}"`,
  });

  return { ok: true };
}

export async function moderateCommunityMember(slugInput: string, targetUid: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const slug = slugInput.toLowerCase();
  const { comData, isAdmin } = await assertCommunityMod(slug, userRow.uid);

  const action = String((body as any)?.action || '');
  if (targetUid === comData.ownerUid && action !== 'transfer_owner') {
    throw new FirestoreApiError('Cannot moderate the community owner.', 400);
  }
  if (action === 'transfer_owner' && targetUid === comData.ownerUid) {
    throw new FirestoreApiError('This user is already the community owner.', 400);
  }

  const memberId = `${slug}_${targetUid}`;
  const memSnap = await getDoc(doc(db, 'communityMembers', memberId)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communityMembers/${memberId}`),
  );
  if (!memSnap.exists()) throw new FirestoreApiError('Member not found', 404);
  const memData = memSnap.data();

  const batch = writeBatch(db);
  if (action === 'approve_join') {
    batch.update(doc(db, 'communityMembers', memberId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    if (memData.status !== 'active') {
      batch.update(doc(db, 'communities', slug), {
        memberCount: Number(comData.memberCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
  } else if (action === 'promote_mod') {
    if (comData.ownerUid !== userRow.uid && !isAdmin) {
      throw new FirestoreApiError('Only the community owner can assign moderators.', 403);
    }
    batch.update(doc(db, 'communityMembers', memberId), {
      role: 'moderator',
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } else if (action === 'demote_member' || action === 'demote_mod') {
    if (comData.ownerUid !== userRow.uid && !isAdmin) {
      throw new FirestoreApiError('Only the community owner can demote moderators.', 403);
    }
    batch.update(doc(db, 'communityMembers', memberId), {
      role: 'member',
      updatedAt: serverTimestamp(),
    });
  } else if (action === 'mute') {
    batch.update(doc(db, 'communityMembers', memberId), {
      status: 'muted',
      updatedAt: serverTimestamp(),
    });
  } else if (action === 'ban') {
    batch.update(doc(db, 'communityMembers', memberId), {
      status: 'banned',
      role: 'member',
      updatedAt: serverTimestamp(),
    });
    if (memData.status === 'active' || memData.status === 'muted') {
      batch.update(doc(db, 'communities', slug), {
        memberCount: Math.max(0, Number(comData.memberCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    }
  } else if (action === 'unban' || action === 'unmute' || action === 'activate') {
    batch.update(doc(db, 'communityMembers', memberId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    if (memData.status !== 'active' && memData.status !== 'muted') {
      batch.update(doc(db, 'communities', slug), {
        memberCount: Number(comData.memberCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
  } else if (action === 'kick') {
    batch.delete(doc(db, 'communityMembers', memberId));
    if (memData.status === 'active' || memData.status === 'muted') {
      batch.update(doc(db, 'communities', slug), {
        memberCount: Math.max(0, Number(comData.memberCount || 1) - 1),
        updatedAt: serverTimestamp(),
      });
    }
  } else if (action === 'transfer_owner') {
    if (comData.ownerUid !== userRow.uid && !isAdmin) {
      throw new FirestoreApiError('Only the current community owner can transfer ownership.', 403);
    }
    if (memData.status === 'banned') {
      throw new FirestoreApiError('Cannot transfer ownership to a banned member.', 400);
    }
    const oldOwnerMemberRef = doc(db, 'communityMembers', `${slug}_${comData.ownerUid}`);
    batch.update(doc(db, 'communities', slug), {
      ownerUid: targetUid,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'communityMembers', memberId), {
      role: 'owner',
      status: 'active',
      updatedAt: serverTimestamp(),
    });
    const oldMemSnap = await getDoc(oldOwnerMemberRef).catch(() => null);
    if (oldMemSnap?.exists()) {
      batch.update(oldOwnerMemberRef, {
        role: 'moderator',
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    throw new FirestoreApiError('Unsupported member action', 400);
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, `communityMembers/${memberId}`));

  await writeModLog({
    communityId: slug,
    communityOwnerUid: action === 'transfer_owner' ? targetUid : String(comData.ownerUid),
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    action: `member_${action}`,
    targetType: 'user',
    targetId: targetUid,
    details: `${action} applied to @${memData.username}`,
  });

  return { ok: true };
}

// =========================================================================
// Feed, Explore, Search, Posts, Votes, Polls, Reactions, Bookmarks, Comments
// =========================================================================

function sortPosts(posts: Post[], sort: string): Post[] {
  const copy = [...posts];
  if (sort === 'new') {
    return copy.sort((a, b) => (a.isPinned !== b.isPinned ? (a.isPinned ? -1 : 1) : b.createdAt.localeCompare(a.createdAt)));
  }
  if (sort === 'top') {
    return copy.sort((a, b) => (a.isPinned !== b.isPinned ? (a.isPinned ? -1 : 1) : b.score - a.score || b.createdAt.localeCompare(a.createdAt)));
  }
  // Hot score
  const hotVal = (p: Post) => {
    const ageHours = Math.max(1, (Date.now() - new Date(p.createdAt).getTime()) / 3600000);
    return (p.score + p.commentCount * 0.5) / Math.pow(ageHours + 2, 1.35);
  };
  return copy.sort((a, b) => (a.isPinned !== b.isPinned ? (a.isPinned ? -1 : 1) : hotVal(b) - hotVal(a)));
}

export async function getFeed(params: URLSearchParams) {
  const viewerUid = auth.currentUser?.uid;
  const sort = params.get('sort') || 'hot';
  const division = params.get('division') || '';
  const communitySlug = (params.get('community') || '').toLowerCase();
  const mode = params.get('mode') || 'all';
  const source = params.get('source') || 'all';

  const [postsSnap, announcementsSnap, viewerCtx] = await Promise.all([
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'posts'),
    ),
    getDocs(query(collection(db, 'announcements'), where('isActive', '==', true))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'announcements'),
    ),
    getViewerContext(viewerUid),
  ]);

  let followingUids = new Set<string>();
  if (viewerUid && mode === 'personal') {
    const fSnap = await getDocs(
      query(collection(db, 'follows'), where('followerUid', '==', viewerUid)),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'follows'));
    followingUids = new Set(fSnap.docs.map((d) => String(d.data().followingUid)));
  }

  let posts = postsSnap.docs
    .map((d) => d.data())
    .filter((p) => {
      if (p.approvalStatus !== 'approved') return false;
      if (viewerCtx.blockedSet.has(String(p.authorUid))) return false;
      const slug = String(p.communitySlug || '');
      if (source === 'standalone' && slug !== '') return false;
      if (source === 'community' && slug === '') return false;
      if (communitySlug && slug !== communitySlug) return false;
      if ((division === 'entertainment' || division === 'technology' || division === 'general') && p.communityDivision !== division) {
        return false;
      }
      if (mode === 'personal' && viewerUid) {
        const isJoined = slug ? viewerCtx.memberMap.get(slug)?.status === 'active' : false;
        const isFollowed = followingUids.has(String(p.authorUid));
        return isJoined || isFollowed || p.authorUid === viewerUid;
      }
      return true;
    })
    .map((p) =>
      mapPostDoc(p, {
        userVote: viewerCtx.voteMap.get(`post:${p.id}`) ?? 0,
        isBookmarked: viewerCtx.bookmarkSet.has(String(p.id)),
        userReaction: viewerCtx.reactionMap.get(String(p.id)) ?? null,
        userPollOptionId: viewerCtx.pollVoteMap.get(String(p.id)) ?? null,
      }),
    );

  posts = sortPosts(posts, sort).slice(0, 60);
  const feedAuthorBadges = await fetchAuthorBadgeMap(posts.map((p) => p.authorUid));
  posts = posts.map((p) => {
    const ab = feedAuthorBadges.get(p.authorUid);
    return ab
      ? { ...p, authorVerifiedCreator: ab.isVerifiedCreator, authorRoleFlair: ab.roleFlair }
      : p;
  });

  const announcements: AnnouncementItem[] = announcementsSnap.docs
    .map((d) => {
      const a = d.data();
      return {
        id: String(a.id),
        authorUid: String(a.authorUid),
        title: String(a.title),
        body: String(a.body),
        isActive: Boolean(a.isActive),
        createdAt: toIso(a.createdAt),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);

  return { posts, announcements };
}

export async function getExplore(params: URLSearchParams) {
  const viewerUid = auth.currentUser?.uid;
  const division = params.get('division') || '';
  const category = params.get('category') || '';

  const [comSnap, postsSnap, projSnap, viewerCtx] = await Promise.all([
    getDocs(query(collection(db, 'communities'), where('visibility', 'in', ['public', 'restricted']))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'communities'),
    ),
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'posts'),
    ),
    getDocs(
      query(
        collection(db, 'projects'),
        where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']),
      ),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'projects')),
    getViewerContext(viewerUid),
  ]);

  const trendingCommunities = comSnap.docs
    .map((d) => d.data())
    .filter((c) => {
      if ((division === 'entertainment' || division === 'technology') && c.division !== division) return false;
      if (category && c.category !== category) return false;
      return true;
    })
    .map((c) => mapCommunityDoc(c, viewerCtx.memberMap.get(String(c.slug)) || null))
    .sort((a, b) => b.memberCount - a.memberCount || b.postCount - a.postCount)
    .slice(0, 12);

  let risingPosts = sortPosts(
    postsSnap.docs
      .map((d) => d.data())
      .filter((p) => {
        if (p.approvalStatus !== 'approved') return false;
        if ((division === 'entertainment' || division === 'technology') && p.communityDivision !== division) return false;
        if (category && p.communityCategory !== category) return false;
        return true;
      })
      .map((p) =>
        mapPostDoc(p, {
          userVote: viewerCtx.voteMap.get(`post:${p.id}`) ?? 0,
          isBookmarked: viewerCtx.bookmarkSet.has(String(p.id)),
          userReaction: viewerCtx.reactionMap.get(String(p.id)) ?? null,
          userPollOptionId: viewerCtx.pollVoteMap.get(String(p.id)) ?? null,
        }),
      ),
    'hot',
  ).slice(0, 20);
  const exploreAuthorBadges = await fetchAuthorBadgeMap(risingPosts.map((p) => p.authorUid));
  risingPosts = risingPosts.map((p) => {
    const ab = exploreAuthorBadges.get(p.authorUid);
    return ab
      ? { ...p, authorVerifiedCreator: ab.isVerifiedCreator, authorRoleFlair: ab.roleFlair }
      : p;
  });

  const showcaseHighlights = projSnap.docs
    .map((d) => mapProjectDoc(d.data(), viewerCtx.voteMap.get(`project:${d.id}`) ?? 0))
    .sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  return { trendingCommunities, risingPosts, showcaseHighlights };
}

export async function unifiedSearch(params: URLSearchParams) {
  const viewerUid = auth.currentUser?.uid;
  const qText = (params.get('q') || '').trim().toLowerCase();
  if (!qText) {
    return { posts: [], communities: [], users: [], projects: [] };
  }

  const [postsSnap, comSnap, usersSnap, projSnap, viewerCtx] = await Promise.all([
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'posts'),
    ),
    getDocs(query(collection(db, 'communities'), where('visibility', 'in', ['public', 'restricted']))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'communities'),
    ),
    getDocs(query(collection(db, 'users'), where('isSuspended', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'users'),
    ),
    getDocs(
      query(
        collection(db, 'projects'),
        where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']),
      ),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'projects')),
    getViewerContext(viewerUid),
  ]);

  const matchedPostsRaw = postsSnap.docs
    .map((d) => d.data())
    .filter(
      (p) =>
        p.approvalStatus === 'approved' &&
        (String(p.title).toLowerCase().includes(qText) ||
          String(p.body).toLowerCase().includes(qText) ||
          String(p.flair).toLowerCase().includes(qText)),
    )
    .slice(0, 30);

  const searchBadgeMap = await fetchAuthorBadgeMap(
    matchedPostsRaw.map((p) => String(p.authorUid || '')),
  );

  const posts = matchedPostsRaw.map((p) =>
    mapPostDoc(p, {
      userVote: viewerCtx.voteMap.get(`post:${p.id}`) ?? 0,
      isBookmarked: viewerCtx.bookmarkSet.has(String(p.id)),
      userReaction: viewerCtx.reactionMap.get(String(p.id)) ?? null,
      userPollOptionId: viewerCtx.pollVoteMap.get(String(p.id)) ?? null,
      authorBadge: searchBadgeMap.get(String(p.authorUid || '')) || null,
    }),
  );

  const communities = comSnap.docs
    .map((d) => d.data())
    .filter(
      (c) =>
        String(c.name).toLowerCase().includes(qText) ||
        String(c.slug).toLowerCase().includes(qText) ||
        String(c.description).toLowerCase().includes(qText) ||
        String(c.category).toLowerCase().includes(qText),
    )
    .map((c) => mapCommunityDoc(c, viewerCtx.memberMap.get(String(c.slug)) || null))
    .slice(0, 30);

  const users = usersSnap.docs
    .map((d) => d.data())
    .filter(
      (u) =>
        u.username &&
        (String(u.username).toLowerCase().includes(qText) ||
          String(u.displayName).toLowerCase().includes(qText) ||
          String(u.bio).toLowerCase().includes(qText)),
    )
    .map((u) => mapUserDoc(u))
    .slice(0, 30);

  const projects = projSnap.docs
    .map((d) => d.data())
    .filter(
      (pr) =>
        String(pr.title).toLowerCase().includes(qText) ||
        String(pr.tagline).toLowerCase().includes(qText) ||
        (Array.isArray(pr.techStack) && pr.techStack.join(' ').toLowerCase().includes(qText)),
    )
    .map((pr) => mapProjectDoc(pr, viewerCtx.voteMap.get(`project:${pr.id}`) ?? 0))
    .slice(0, 30);

  return { posts, communities, users, projects };
}

export async function getSemanticSearchCorpus(): Promise<{
  posts: Post[];
  communities: Community[];
}> {
  const viewerUid = auth.currentUser?.uid;

  const [postsSnap, comSnap, viewerCtx] = await Promise.all([
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'posts'),
    ),
    getDocs(query(collection(db, 'communities'), where('visibility', 'in', ['public', 'restricted']))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'communities'),
    ),
    getViewerContext(viewerUid),
  ]);

  const communities = comSnap.docs
    .map((d) => d.data())
    .map((c) => mapCommunityDoc(c, viewerCtx.memberMap.get(String(c.slug)) || null))
    .sort((a, b) => b.memberCount - a.memberCount || b.postCount - a.postCount)
    .slice(0, 80);

  const publicCommunitySlugs = new Set(communities.map((c) => c.slug));

  const posts = postsSnap.docs
    .map((d) => d.data())
    .filter((p) => {
      if (p.approvalStatus !== 'approved') return false;
      if (viewerCtx.blockedSet.has(String(p.authorUid))) return false;
      const slug = String(p.communitySlug || '');
      // Exclude posts from private communities so private content is never sent to the shared semantic index
      if (slug && !publicCommunitySlugs.has(slug)) return false;
      return true;
    })
    .map((p) =>
      mapPostDoc(p, {
        userVote: viewerCtx.voteMap.get(`post:${p.id}`) ?? 0,
        isBookmarked: viewerCtx.bookmarkSet.has(String(p.id)),
        userReaction: viewerCtx.reactionMap.get(String(p.id)) ?? null,
        userPollOptionId: viewerCtx.pollVoteMap.get(String(p.id)) ?? null,
      }),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 140);

  return { posts, communities };
}

export async function createPost(body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  await assertPlatformFlag(
    'allowNewPosts',
    'New posts are temporarily paused by platform administrators.',
  );
  const policyStatus = getUserPolicyStatus({
    postBanUntil: toIsoOrNull(userRow.postBanUntil),
    postBanPermanent: Boolean(userRow.postBanPermanent),
    postBanReason: String(userRow.postBanReason || ''),
    policyStrikes: Number(userRow.policyStrikes || 0),
    lastViolationAt: toIsoOrNull(userRow.lastViolationAt),
  });

  if (policyStatus.isPostBanned) {
    if (policyStatus.isPermanent) {
      throw new FirestoreApiError(
        `Your posting privileges are permanently suspended (${policyStatus.reason}). You can still use the rest of Aqua Community, including reading, commenting, voting, watchlists, and messaging.`,
        403,
      );
    }
    const remaining = policyStatus.banUntil ? formatBanDurationRemaining(policyStatus.banUntil) : '';
    throw new FirestoreApiError(
      `Your posting privileges are temporarily suspended (${remaining}${policyStatus.reason ? ` — ${policyStatus.reason}` : ''}). You can still browse, comment, vote, and use all other features.`,
      403,
    );
  }

  const parsed = createPostSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid post payload', 400);
  }
  const d = parsed.data;
  const slug = (d.communityId || '').trim().toLowerCase();

  // Check automated policy & posting-velocity rules against recent activity
  const recentPostsSnap = await getDocs(
    query(collection(db, 'posts'), where('isDeleted', '==', false)),
  ).catch(() => null);
  const recentPosts = recentPostsSnap
    ? recentPostsSnap.docs
        .map((docSnap) => docSnap.data())
        .filter((p) => p.authorUid === userRow.uid)
        .map((p) => ({
          title: String(p.title || ''),
          createdAt: toIso(p.createdAt),
        }))
    : [];

  const policyCheck = evaluatePostPolicy({
    title: d.title,
    body: d.body,
    linkUrl: d.linkUrl,
    vibePrompt: d.vibePrompt,
    codeSnippet: d.codeSnippet,
    poll: d.poll,
    recentPosts,
  });

  if (!policyCheck.allowed) {
    const outcome = computeBanOutcome(
      Number(userRow.policyStrikes || 0),
      policyCheck.severity === 'severe' ? 'severe' : 'moderate',
    );
    const banUntilTimestamp = outcome.postBanUntilMs
      ? Timestamp.fromMillis(outcome.postBanUntilMs)
      : null;

    await updateDoc(doc(db, 'users', userRow.uid), {
      policyStrikes: outcome.nextStrikes,
      postBanPermanent: outcome.postBanPermanent,
      postBanUntil: banUntilTimestamp,
      postBanReason: policyCheck.reason.slice(0, 300),
      lastViolationAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    const notifId = newId('ntf');
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      userUid: userRow.uid,
      type: 'system',
      actorUid: userRow.uid,
      actorUsername: String(userRow.username),
      actorAvatarUrl: String(userRow.avatarUrl || ''),
      title: `Automated Policy Action: ${outcome.banLabel}`,
      body: `${policyCheck.reason} You can continue using the website, but uploading new posts is restricted.`.slice(0, 300),
      link: '/settings',
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    throw new FirestoreApiError(
      `${policyCheck.reason} Automated system issued a ${outcome.banLabel}. You can still use the website, but uploading posts is restricted.`,
      403,
    );
  }

  let com: DocumentData | null = null;
  if (slug) {
    const comSnap = await getDoc(doc(db, 'communities', slug)).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
    );
    if (!comSnap.exists()) throw new FirestoreApiError('Community not found', 404);
    com = comSnap.data();

    const memSnap = await getDoc(doc(db, 'communityMembers', `${slug}_${userRow.uid}`)).catch(() => null);
    const mem = memSnap?.exists() ? memSnap.data() : null;
    if (mem?.status === 'banned') {
      throw new FirestoreApiError('You are banned from posting in this community.', 403);
    }
    if (mem?.status === 'muted') {
      throw new FirestoreApiError('You are currently muted in this community.', 403);
    }
    if (com.isArchived && com.ownerUid !== userRow.uid) {
      throw new FirestoreApiError('This community is archived and paused for new posts.', 403);
    }
    if (com.visibility !== 'public' && (!mem || mem.status !== 'active')) {
      throw new FirestoreApiError('Only active members can post in this community.', 403);
    }

    const allowedPostTypes = Array.isArray(com.allowedPostTypes) ? com.allowedPostTypes : ['text'];
    if (!allowedPostTypes.includes(d.postType)) {
      throw new FirestoreApiError(`Post type "${d.postType}" is disabled in c/${slug}.`, 400);
    }
  }

  const postId = newId('pst');
  const isCreatorVerified =
    Boolean(userRow.isVerifiedCreator) || VERIFIED_CREATOR_UIDS.has(String(userRow.uid || ''));
  const approvalStatus = com?.postApprovalRequired && !isCreatorVerified ? 'pending' : 'approved';
  const postDivision: PostDivision = com
    ? (com.division as DivisionId)
    : d.division || 'general';
  const postCategory = com
    ? String(com.category)
    : d.category?.trim() ||
      (postDivision === 'entertainment'
        ? 'Entertainment'
        : postDivision === 'technology'
        ? 'Technology'
        : 'Personal');

  const pollPayload =
    d.postType === 'poll' && d.poll
      ? {
          options: d.poll.options.map((label, idx) => ({
            id: `opt_${idx + 1}`,
            label,
            votes: 0,
          })),
          expiresAt: new Date(Date.now() + d.poll.durationHours * 3600000).toISOString(),
          totalVotes: 0,
        }
      : null;

  const postDoc: Record<string, unknown> = {
    id: postId,
    communityId: slug,
    communitySlug: slug,
    communityName: com ? String(com.name) : '',
    communityDivision: postDivision,
    communityCategory: postCategory,
    authorUid: userRow.uid,
    authorUsername: String(userRow.username),
    authorDisplayName: String(userRow.displayName),
    authorAvatarUrl: String(userRow.avatarUrl || ''),
    authorVerifiedCreator: Boolean(userRow.isVerifiedCreator),
    authorRoleFlair: userRow.roleFlair ? String(userRow.roleFlair).slice(0, 32) : '',
    postType: d.postType,
    title: d.title,
    body: d.body,
    flair: d.flair || '',
    isSpoiler: Boolean(d.isSpoiler),
    isPinned: false,
    isLocked: false,
    approvalStatus,
    mediaUrls: d.mediaUrls || [],
    linkUrl: d.linkUrl || '',
    score: 1,
    upvotes: 1,
    downvotes: 0,
    commentCount: 0,
    reactions: { helpful: 0, insightful: 0, fire: 0, heart: 0 },
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (d.codeSnippet) postDoc.codeSnippet = stripUndefined(d.codeSnippet);
  if (pollPayload) postDoc.poll = pollPayload;
  if (d.vibePrompt) postDoc.vibePrompt = stripUndefined(d.vibePrompt);
  if (d.devlog) postDoc.devlog = stripUndefined(d.devlog);
  if (d.driveAttachment) postDoc.driveAttachment = stripUndefined(d.driveAttachment);

  const nextPostCount = Number(userRow.postCount || 0) + 1;
  const nextAchievements = buildAchievements({
    existing: Array.isArray(userRow.achievements) ? userRow.achievements : [],
    reputation: Number(userRow.reputation || 0),
    postCount: nextPostCount,
    followersCount: Number(userRow.followersCount || 0),
  });

  const voteId = `post_${postId}_${userRow.uid}`;
  const batch = writeBatch(db);
  batch.set(doc(db, 'posts', postId), postDoc);
  batch.set(doc(db, 'votes', voteId), {
    id: voteId,
    targetType: 'post',
    targetId: postId,
    uid: userRow.uid,
    value: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', userRow.uid), {
    postCount: nextPostCount,
    achievements: nextAchievements,
    updatedAt: serverTimestamp(),
  });
  if (com && slug && approvalStatus === 'approved') {
    batch.update(doc(db, 'communities', slug), {
      postCount: Number(com.postCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.CREATE, `posts/${postId}`));

  await notifyMentions({
    text: `${d.title} ${d.body}`,
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    actorAvatarUrl: String(userRow.avatarUrl || ''),
    title: `@${userRow.username} mentioned you in a post`,
    link: slug ? `/c/${slug}/post/${postId}` : `/post/${postId}`,
  });

  const createdSnap = await getDoc(doc(db, 'posts', postId));
  return {
    post: mapPostDoc(createdSnap.data()!, { userVote: 1, isBookmarked: false }),
  };
}

async function getActivePostDocById(postId: string) {
  const snap = await getDocs(
    query(
      collection(db, 'posts'),
      where('id', '==', postId),
      where('isDeleted', '==', false),
      limit(1),
    ),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'posts'));
  return snap.docs[0] ?? null;
}

export async function getPostDetail(postId: string, params: URLSearchParams) {
  const viewerUid = auth.currentUser?.uid;
  const commentSort = params.get('commentSort') || 'top';

  const postSnap = await getActivePostDocById(postId);
  if (!postSnap) {
    throw new FirestoreApiError('Post not found', 404);
  }
  const postData = postSnap.data();
  const slug = String(postData.communitySlug || '');

  const [comSnap, commentsSnap, postsSnap, viewerCtx] = await Promise.all([
    slug
      ? getDoc(doc(db, 'communities', slug)).catch((e) =>
          handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
        )
      : Promise.resolve(null),
    getDocs(query(collection(db, 'comments'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'comments'),
    ),
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch(() => null),
    getViewerContext(viewerUid),
  ]);

  if (slug && (!comSnap || !comSnap.exists())) {
    throw new FirestoreApiError('Community not found', 404);
  }

  const comments = commentsSnap.docs
    .map((d) => d.data())
    .filter((c) => c.postId === postId)
    .map((c) => mapCommentDoc(c, viewerCtx.voteMap.get(`comment:${c.id}`) ?? 0))
    .sort((a, b) => {
      if (commentSort === 'new') return b.createdAt.localeCompare(a.createdAt);
      if (commentSort === 'old') return a.createdAt.localeCompare(b.createdAt);
      return b.score - a.score || a.createdAt.localeCompare(b.createdAt);
    });

  const postCategory = String(postData.communityCategory || '');
  const postDivision = String(postData.communityDivision || '');
  const relatedSlice = (postsSnap?.docs || [])
    .map((d) => d.data())
    .filter((p) => {
      if (String(p.id) === postId) return false;
      if (p.approvalStatus !== 'approved') return false;
      if (viewerCtx.blockedSet.has(String(p.authorUid))) return false;
      return true;
    })
    .map((p) => {
      let weight = 0;
      if (slug && String(p.communitySlug || '') === slug) weight = 3;
      else if (postCategory && String(p.communityCategory || '') === postCategory) weight = 2;
      else if (postDivision && String(p.communityDivision || '') === postDivision) weight = 1;
      return { raw: p, weight };
    })
    .filter((entry) => entry.weight > 0)
    .sort(
      (a, b) =>
        b.weight - a.weight ||
        Number(b.raw.score || 0) - Number(a.raw.score || 0) ||
        toIso(b.raw.createdAt).localeCompare(toIso(a.raw.createdAt)),
    )
    .slice(0, 4);

  const detailBadgeMap = await fetchAuthorBadgeMap([
    String(postData.authorUid || ''),
    ...relatedSlice.map((e) => String(e.raw.authorUid || '')),
  ]);

  const relatedPosts = relatedSlice.map((entry) =>
    mapPostDoc(entry.raw, {
      userVote: viewerCtx.voteMap.get(`post:${entry.raw.id}`) ?? 0,
      isBookmarked: viewerCtx.bookmarkSet.has(String(entry.raw.id)),
      userReaction: viewerCtx.reactionMap.get(String(entry.raw.id)) ?? null,
      userPollOptionId: viewerCtx.pollVoteMap.get(String(entry.raw.id)) ?? null,
      authorBadge: detailBadgeMap.get(String(entry.raw.authorUid || '')) || null,
    }),
  );

  return {
    post: mapPostDoc(postData, {
      userVote: viewerCtx.voteMap.get(`post:${postId}`) ?? 0,
      isBookmarked: viewerCtx.bookmarkSet.has(postId),
      userReaction: viewerCtx.reactionMap.get(postId) ?? null,
      userPollOptionId: viewerCtx.pollVoteMap.get(postId) ?? null,
      authorBadge: detailBadgeMap.get(String(postData.authorUid || '')) || null,
    }),
    community:
      comSnap && comSnap.exists()
        ? mapCommunityDoc(comSnap.data()!, viewerCtx.memberMap.get(slug) || null)
        : null,
    comments,
    relatedPosts,
  };
}

export async function updatePost(postId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const postRef = doc(db, 'posts', postId);
  const snap = await getDoc(postRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `posts/${postId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Post not found', 404);
  const p = snap.data();

  const isAdmin = await isCurrentUserAdmin();
  if (p.authorUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('You can only edit your own posts.', 403);
  }

  const input = body as { title?: string; body?: string; flair?: string; isSpoiler?: boolean };
  const title = (input.title ?? p.title).trim();
  if (title.length < 3 || title.length > 200) {
    throw new FirestoreApiError('Title must be between 3 and 200 characters.', 400);
  }
  const nextBody = String(input.body ?? p.body).slice(0, 20000);

  if (!isAdmin) {
    const policyCheck = evaluatePostPolicy({
      title,
      body: nextBody,
      linkUrl: String(p.linkUrl || ''),
    });
    if (!policyCheck.allowed) {
      throw new FirestoreApiError(policyCheck.reason, 403);
    }
  }

  await updateDoc(postRef, {
    title,
    body: nextBody,
    flair: String(input.flair ?? p.flair).slice(0, 40),
    isSpoiler: Boolean(input.isSpoiler ?? p.isSpoiler),
    editedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `posts/${postId}`));

  return { ok: true };
}

export async function deletePost(postId: string) {
  const userRow = await getCurrentUserPublicRow();
  const postRef = doc(db, 'posts', postId);
  const snap = await getDoc(postRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `posts/${postId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Post not found', 404);
  const p = snap.data();
  const slug = String(p.communitySlug || '');

  const isAdmin = await isCurrentUserAdmin();
  if (p.authorUid !== userRow.uid && !isAdmin) {
    if (!slug) {
      throw new FirestoreApiError('You can only delete your own posts.', 403);
    }
    await assertCommunityMod(slug, userRow.uid);
  }

  const comSnap = slug ? await getDoc(doc(db, 'communities', slug)) : null;
  const batch = writeBatch(db);
  batch.update(postRef, {
    isDeleted: true,
    updatedAt: serverTimestamp(),
  });
  if (slug && comSnap?.exists() && p.approvalStatus === 'approved') {
    batch.update(doc(db, 'communities', slug), {
      postCount: Math.max(0, Number(comSnap.data().postCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, `posts/${postId}`));
  return { deleted: true };
}

export async function castVote(body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const { targetType, targetId, value } = body as {
    targetType?: 'post' | 'comment' | 'project';
    targetId?: string;
    value?: 1 | -1 | 0;
  };
  if (!targetType || !['post', 'comment', 'project'].includes(targetType) || !targetId) {
    throw new FirestoreApiError('Invalid vote target', 400);
  }
  if (value !== 1 && value !== -1 && value !== 0) {
    throw new FirestoreApiError('Vote value must be 1, -1, or 0', 400);
  }

  const colName = targetType === 'post' ? 'posts' : targetType === 'comment' ? 'comments' : 'projects';
  const targetRef = doc(db, colName, targetId);
  const voteId = `${targetType}_${targetId}_${userRow.uid}`;
  const voteRef = doc(db, 'votes', voteId);

  const result = await runTransaction(db, async (tx) => {
    const [targetSnap, voteSnap] = await Promise.all([tx.get(targetRef), tx.get(voteRef)]);
    if (!targetSnap.exists()) throw new FirestoreApiError('Target not found', 404);

    const tData = targetSnap.data();
    const prevValue: -1 | 0 | 1 = voteSnap.exists() ? (voteSnap.data().value === -1 ? -1 : 1) : 0;
    const nextValue: -1 | 0 | 1 = prevValue === value ? 0 : value;
    const delta = nextValue - prevValue;

    if (nextValue === 0 && voteSnap.exists()) {
      tx.delete(voteRef);
    } else if (nextValue !== 0) {
      if (voteSnap.exists()) {
        tx.update(voteRef, { value: nextValue, updatedAt: serverTimestamp() });
      } else {
        tx.set(voteRef, {
          id: voteId,
          targetType,
          targetId,
          uid: userRow.uid,
          value: nextValue,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const nextScore = Number(tData.score || 0) + delta;
    if (targetType === 'post') {
      const prevUp = Number(tData.upvotes || 0);
      const prevDown = Number(tData.downvotes || 0);
      const upDelta = (nextValue === 1 ? 1 : 0) - (prevValue === 1 ? 1 : 0);
      const downDelta = (nextValue === -1 ? 1 : 0) - (prevValue === -1 ? 1 : 0);
      tx.update(targetRef, {
        score: nextScore,
        upvotes: Math.max(0, prevUp + upDelta),
        downvotes: Math.max(0, prevDown + downDelta),
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.update(targetRef, {
        score: nextScore,
        updatedAt: serverTimestamp(),
      });
    }

    const authorUid = String(tData.authorUid || tData.ownerUid || '');
    return { score: nextScore, userVote: nextValue, delta, authorUid, title: String(tData.title || '') };
  }).catch((e) => {
    if (e instanceof FirestoreApiError) throw e;
    return handleFirestoreError(e, OperationType.WRITE, `${colName}/${targetId}`);
  });

  if (!auth.currentUser?.isAnonymous && result.delta !== 0 && result.authorUid && result.authorUid !== userRow.uid) {
    const authorRef = doc(db, 'users', result.authorUid);
    const authorSnap = await getDoc(authorRef).catch(() => null);
    if (authorSnap?.exists()) {
      await updateDoc(authorRef, {
        reputation: Number(authorSnap.data().reputation || 0) + result.delta,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    if (result.delta > 0 && targetType === 'post') {
      await createNotificationDoc({
        userUid: result.authorUid,
        type: 'vote',
        actorUid: userRow.uid,
        actorUsername: String(userRow.username),
        actorAvatarUrl: String(userRow.avatarUrl || ''),
        title: `@${userRow.username} upvoted your post`,
        body: result.title,
        link: `/post/${targetId}`,
      }).catch(() => {});
    }
  }

  return { score: result.score, userVote: result.userVote };
}

export async function votePoll(postId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const optionId = String((body as any)?.optionId || '');
  if (!optionId) throw new FirestoreApiError('Option ID required', 400);

  const voteId = `${postId}_${userRow.uid}`;
  const postRef = doc(db, 'posts', postId);
  const pollVoteRef = doc(db, 'pollVotes', voteId);

  const poll = await runTransaction(db, async (tx) => {
    const [postSnap, pvSnap] = await Promise.all([tx.get(postRef), tx.get(pollVoteRef)]);
    if (!postSnap.exists()) throw new FirestoreApiError('Post not found', 404);
    if (pvSnap.exists()) throw new FirestoreApiError('You have already voted in this poll.', 409);

    const pData = postSnap.data();
    const curPoll = pData.poll;
    if (!curPoll || !Array.isArray(curPoll.options)) {
      throw new FirestoreApiError('This post does not contain a poll.', 400);
    }
    if (!curPoll.options.some((o: any) => o.id === optionId)) {
      throw new FirestoreApiError('Invalid poll option', 400);
    }

    const updatedPoll = {
      ...curPoll,
      totalVotes: Number(curPoll.totalVotes || 0) + 1,
      options: curPoll.options.map((o: any) =>
        o.id === optionId ? { ...o, votes: Number(o.votes || 0) + 1 } : o,
      ),
    };

    tx.set(pollVoteRef, {
      id: voteId,
      postId,
      uid: userRow.uid,
      optionId,
      createdAt: serverTimestamp(),
    });
    tx.update(postRef, {
      poll: updatedPoll,
      updatedAt: serverTimestamp(),
    });
    return { ...updatedPoll, userVoteOptionId: optionId };
  }).catch((e) => {
    if (e instanceof FirestoreApiError) throw e;
    return handleFirestoreError(e, OperationType.WRITE, `pollVotes/${voteId}`);
  });

  return { poll };
}

export async function reactPost(postId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const reaction = String((body as any)?.reaction || '') as ReactionType;
  if (!REACTION_TYPES.includes(reaction)) {
    throw new FirestoreApiError('Invalid reaction type', 400);
  }

  const reactionId = `${postId}_${userRow.uid}`;
  const postRef = doc(db, 'posts', postId);
  const reactRef = doc(db, 'postReactions', reactionId);

  const result = await runTransaction(db, async (tx) => {
    const [postSnap, reactSnap] = await Promise.all([tx.get(postRef), tx.get(reactRef)]);
    if (!postSnap.exists()) throw new FirestoreApiError('Post not found', 404);

    const pData = postSnap.data();
    const counts: Record<ReactionType, number> = {
      helpful: Number(pData.reactions?.helpful || 0),
      insightful: Number(pData.reactions?.insightful || 0),
      fire: Number(pData.reactions?.fire || 0),
      heart: Number(pData.reactions?.heart || 0),
    };

    let nextUserReaction: ReactionType | null = reaction;
    if (reactSnap.exists()) {
      const prev = reactSnap.data().reaction as ReactionType;
      if (prev === reaction) {
        tx.delete(reactRef);
        counts[prev] = Math.max(0, counts[prev] - 1);
        nextUserReaction = null;
      } else {
        tx.update(reactRef, { reaction, updatedAt: serverTimestamp() });
        counts[prev] = Math.max(0, counts[prev] - 1);
        counts[reaction] = counts[reaction] + 1;
      }
    } else {
      tx.set(reactRef, {
        id: reactionId,
        postId,
        uid: userRow.uid,
        reaction,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      counts[reaction] = counts[reaction] + 1;
    }

    tx.update(postRef, { reactions: counts, updatedAt: serverTimestamp() });
    return { reactions: counts, userReaction: nextUserReaction };
  }).catch((e) => {
    if (e instanceof FirestoreApiError) throw e;
    return handleFirestoreError(e, OperationType.WRITE, `postReactions/${reactionId}`);
  });

  return result;
}

export async function listBookmarks() {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const viewerCtx = await getViewerContext(userRow.uid);

  const bmSnap = await getDocs(
    query(collection(db, 'bookmarks'), where('uid', '==', userRow.uid)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'bookmarks'));

  const postIds = bmSnap.docs
    .map((d) => ({ postId: String(d.data().postId), createdAt: toIso(d.data().createdAt) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((b) => b.postId);

  const postSnaps = await Promise.all(
    postIds.map((id) => getDoc(doc(db, 'posts', id)).catch(() => null)),
  );

  const bmValidSnaps = postSnaps.filter(
    (s): s is NonNullable<typeof s> => Boolean(s && s.exists() && !s.data()?.isDeleted),
  );
  const bmBadgeMap = await fetchAuthorBadgeMap(
    bmValidSnaps.map((s) => String(s.data()!.authorUid || '')),
  );

  const posts = bmValidSnaps.map((s) => {
    const raw = s.data()!;
    return mapPostDoc(raw, {
      userVote: viewerCtx.voteMap.get(`post:${s.id}`) ?? 0,
      isBookmarked: true,
      userReaction: viewerCtx.reactionMap.get(s.id) ?? null,
      userPollOptionId: viewerCtx.pollVoteMap.get(s.id) ?? null,
      authorBadge: bmBadgeMap.get(String(raw.authorUid || '')) || null,
    });
  });

  return { posts };
}

export async function toggleBookmark(postId: string) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const bookmarkId = `${userRow.uid}_${postId}`;
  const bmRef = doc(db, 'bookmarks', bookmarkId);
  const snap = await getDoc(bmRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `bookmarks/${bookmarkId}`),
  );
  if (snap.exists()) {
    await deleteDoc(bmRef).catch((e) =>
      handleFirestoreError(e, OperationType.DELETE, `bookmarks/${bookmarkId}`),
    );
    return { bookmarked: false };
  }
  await setDoc(bmRef, {
    id: bookmarkId,
    uid: userRow.uid,
    postId,
    createdAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `bookmarks/${bookmarkId}`));
  return { bookmarked: true };
}

export async function createComment(body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  await assertPlatformFlag(
    'allowComments',
    'New comments are temporarily paused by platform administrators.',
  );
  const parsed = createCommentSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid comment', 400);
  }
  const d = parsed.data;

  const postRef = doc(db, 'posts', d.postId);
  const postSnap = await getActivePostDocById(d.postId);
  if (!postSnap) {
    throw new FirestoreApiError('Post not found', 404);
  }
  const postData = postSnap.data();
  if (postData.isLocked) {
    throw new FirestoreApiError('Comments are locked on this post.', 403);
  }

  let depth = 0;
  let rootCommentId: string | null = null;
  let parentAuthorUid: string | null = null;
  if (d.parentId) {
    const parentSnap = await getDoc(doc(db, 'comments', d.parentId)).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `comments/${d.parentId}`),
    );
    if (!parentSnap.exists() || parentSnap.data().postId !== d.postId) {
      throw new FirestoreApiError('Parent comment not found', 404);
    }
    const pCom = parentSnap.data();
    depth = Math.min(12, Number(pCom.depth || 0) + 1);
    rootCommentId = pCom.rootCommentId || pCom.id;
    parentAuthorUid = String(pCom.authorUid);
  }

  const postSlug = String(postData.communitySlug || '');
  const postLink = postSlug ? `/c/${postSlug}/post/${d.postId}` : `/post/${d.postId}`;

  const commentId = newId('cmt');
  const voteId = `comment_${commentId}_${userRow.uid}`;
  const batch = writeBatch(db);
  batch.set(doc(db, 'comments', commentId), {
    id: commentId,
    postId: d.postId,
    communitySlug: postSlug,
    parentId: d.parentId || null,
    rootCommentId,
    depth,
    authorUid: userRow.uid,
    authorUsername: String(userRow.username),
    authorDisplayName: String(userRow.displayName),
    authorAvatarUrl: String(userRow.avatarUrl || ''),
    body: d.body,
    score: 1,
    replyCount: 0,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'votes', voteId), {
    id: voteId,
    targetType: 'comment',
    targetId: commentId,
    uid: userRow.uid,
    value: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(postRef, {
    commentCount: Number(postData.commentCount || 0) + 1,
    updatedAt: serverTimestamp(),
  });
  if (d.parentId) {
    const parentSnap = await getDoc(doc(db, 'comments', d.parentId));
    if (parentSnap.exists()) {
      batch.update(doc(db, 'comments', d.parentId), {
        replyCount: Number(parentSnap.data().replyCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.CREATE, `comments/${commentId}`));

  if (!auth.currentUser?.isAnonymous) {
    const notifyUid = parentAuthorUid || String(postData.authorUid);
    if (notifyUid !== userRow.uid) {
      await createNotificationDoc({
        userUid: notifyUid,
        type: 'reply',
        actorUid: userRow.uid,
        actorUsername: String(userRow.username),
        actorAvatarUrl: String(userRow.avatarUrl || ''),
        title: parentAuthorUid
          ? `@${userRow.username} replied to your comment`
          : `@${userRow.username} commented on your post`,
        body: d.body.slice(0, 140),
        link: postLink,
      }).catch(() => {});
    }

    await notifyMentions({
      text: d.body,
      actorUid: userRow.uid,
      actorUsername: String(userRow.username),
      actorAvatarUrl: String(userRow.avatarUrl || ''),
      title: `@${userRow.username} mentioned you in a comment`,
      link: postLink,
    }).catch(() => {});
  }

  const cSnap = await getDoc(doc(db, 'comments', commentId));
  return { comment: mapCommentDoc(cSnap.data()!, 1) };
}

export async function updateComment(commentId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const nextBody = String((body as any)?.body || '').trim();
  if (!nextBody || nextBody.length > 5000) {
    throw new FirestoreApiError('Comment body must be 1–5000 characters.', 400);
  }
  const ref = doc(db, 'comments', commentId);
  const snap = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `comments/${commentId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Comment not found', 404);
  if (snap.data().authorUid !== userRow.uid) {
    throw new FirestoreApiError('You can only edit your own comments.', 403);
  }

  await updateDoc(ref, {
    body: nextBody,
    editedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `comments/${commentId}`));

  return { ok: true };
}

export async function deleteComment(commentId: string) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const ref = doc(db, 'comments', commentId);
  const snap = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `comments/${commentId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Comment not found', 404);
  const c = snap.data();

  const isAdmin = await isCurrentUserAdmin();
  if (c.authorUid !== userRow.uid && !isAdmin) {
    const slug = String(c.communitySlug || '');
    if (!slug) {
      throw new FirestoreApiError('You can only delete your own comments.', 403);
    }
    await assertCommunityMod(slug, userRow.uid);
  }

  await updateDoc(ref, {
    isDeleted: true,
    body: '[deleted]',
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `comments/${commentId}`));
  return { deleted: true };
}

// =========================================================================
// Watchlists, Projects, Users, Follows, Blocks
// =========================================================================

export async function listMyWatchlists(): Promise<{ items: WatchlistEntry[] }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const snap = await getDocs(
    query(collection(db, 'watchlists'), where('userUid', '==', u.uid)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'watchlists'));

  const items = snap.docs
    .map((d) => mapWatchlistDoc(d.data()))
    .sort((a, b) => Number(b.isFavourite) - Number(a.isFavourite) || b.updatedAt.localeCompare(a.updatedAt));

  return { items };
}

export async function createWatchlistItem(body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const parsed = watchlistEntrySchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid watchlist entry', 400);
  }
  const d = parsed.data;
  const id = newId('wl');

  await setDoc(doc(db, 'watchlists', id), {
    id,
    userUid: userRow.uid,
    mediaType: d.mediaType,
    title: d.title,
    coverUrl: d.coverUrl || '',
    status: d.status,
    progress: d.progress,
    totalEpisodes: d.totalEpisodes ?? null,
    rating: d.rating ?? null,
    notes: d.notes || '',
    isFavourite: Boolean(d.isFavourite),
    visibility: d.visibility,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `watchlists/${id}`));

  const existingLists = await getDocs(
    query(collection(db, 'watchlists'), where('userUid', '==', userRow.uid)),
  ).catch(() => null);
  const nextAchievements = buildAchievements({
    existing: Array.isArray(userRow.achievements) ? userRow.achievements : [],
    reputation: Number(userRow.reputation || 0),
    postCount: Number(userRow.postCount || 0),
    watchlistsCount: existingLists?.size || 1,
  });
  await updateDoc(doc(db, 'users', userRow.uid), {
    achievements: nextAchievements,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  const snap = await getDoc(doc(db, 'watchlists', id));
  return { item: mapWatchlistDoc(snap.data()!) };
}

export async function updateWatchlistItem(id: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const parsed = updateWatchlistSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid watchlist update', 400);
  }
  const ref = doc(db, 'watchlists', id);
  const snap = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `watchlists/${id}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Watchlist item not found', 404);
  if (snap.data().userUid !== userRow.uid) {
    throw new FirestoreApiError('Cannot edit another user’s watchlist item', 403);
  }

  const cur = snap.data();
  const d = parsed.data;
  const nextProgress = d.progress !== undefined ? d.progress : Number(cur.progress || 0);
  const nextTotal = d.totalEpisodes !== undefined ? d.totalEpisodes : (cur.totalEpisodes ?? null);
  let nextStatus = d.status ?? cur.status;
  if (d.status === undefined && nextTotal && nextProgress >= Number(nextTotal) && cur.status === 'watching') {
    nextStatus = 'completed';
  }

  await updateDoc(
    ref,
    stripUndefined({
      mediaType: d.mediaType !== undefined ? d.mediaType : String(cur.mediaType || 'Anime'),
      title: d.title !== undefined ? d.title : String(cur.title || ''),
      coverUrl: d.coverUrl !== undefined ? d.coverUrl : String(cur.coverUrl || ''),
      status: nextStatus,
      progress: nextProgress,
      totalEpisodes: nextTotal,
      rating: d.rating !== undefined ? d.rating : (cur.rating ?? null),
      notes: d.notes !== undefined ? d.notes : String(cur.notes || ''),
      isFavourite: d.isFavourite !== undefined ? d.isFavourite : Boolean(cur.isFavourite),
      visibility: d.visibility !== undefined ? d.visibility : (cur.visibility || 'public'),
      updatedAt: serverTimestamp(),
    }),
  ).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `watchlists/${id}`));

  const updated = await getDoc(ref);
  return { item: mapWatchlistDoc(updated.data()!) };
}

export async function deleteWatchlistItem(id: string) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const ref = doc(db, 'watchlists', id);
  const snap = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `watchlists/${id}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Watchlist item not found', 404);
  if (snap.data().userUid !== userRow.uid) {
    throw new FirestoreApiError('Cannot delete another user’s watchlist item', 403);
  }
  await deleteDoc(ref).catch((e) => handleFirestoreError(e, OperationType.DELETE, `watchlists/${id}`));
  return { deleted: true };
}

export async function setPinnedProfilePost(postId: string | null) {
  const userRow = await getCurrentUserPublicRow();
  if (postId) {
    const pSnap = await getActivePostDocById(postId);
    if (!pSnap) {
      throw new FirestoreApiError('Post not found', 404);
    }
    if (pSnap.data().authorUid !== userRow.uid) {
      throw new FirestoreApiError('You can only pin your own posts.', 403);
    }
  }
  await updateDoc(doc(db, 'users', userRow.uid), {
    pinnedPostId: postId || null,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `users/${userRow.uid}`));
  return { pinnedPostId: postId || null };
}

export async function getUserConnections(uid: string, type: 'followers' | 'following') {
  const field = type === 'followers' ? 'followingUid' : 'followerUid';
  const targetField = type === 'followers' ? 'followerUid' : 'followingUid';

  const snap = await getDocs(
    query(collection(db, 'follows'), where(field, '==', uid)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'follows'));

  const targetUids = Array.from(
    new Set(snap.docs.map((d) => String(d.data()[targetField] || '')).filter(Boolean)),
  ).slice(0, 100);

  const userSnaps = await Promise.all(
    targetUids.map((id) => getDoc(doc(db, 'users', id)).catch(() => null)),
  );

  const users = userSnaps
    .filter((s): s is NonNullable<typeof s> => Boolean(s && s.exists() && !s.data()?.isSuspended))
    .map((s) => mapUserDoc(s.data()!));

  return { users };
}

export async function listProjects(params: URLSearchParams) {
  const viewerUid = auth.currentUser?.uid;
  const qText = (params.get('q') || '').trim().toLowerCase();
  const category = (params.get('category') || '').trim().toLowerCase();
  const status = (params.get('status') || '').trim();
  const sourceType = (params.get('sourceType') || '').trim();
  const sort = params.get('sort') || 'top';

  const [projSnap, viewerCtx] = await Promise.all([
    getDocs(
      query(
        collection(db, 'projects'),
        where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']),
      ),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'projects')),
    getViewerContext(viewerUid),
  ]);

  let projects = projSnap.docs
    .map((d) => mapProjectDoc(d.data(), viewerCtx.voteMap.get(`project:${d.id}`) ?? 0))
    .filter((p) => {
      if (status && p.status !== status) return false;
      if (category && p.category.toLowerCase() !== category) return false;
      if (sourceType && (p.sourceType || 'manual') !== sourceType) return false;
      if (qText) {
        const hay = `${p.title} ${p.tagline} ${p.description} ${p.category} ${p.techStack.join(' ')} @${p.ownerUsername}`.toLowerCase();
        if (!hay.includes(qText)) return false;
      }
      return true;
    });

  if (sort === 'new') {
    projects = projects.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else {
    projects = projects.sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt));
  }

  return { projects };
}

export async function createProject(body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid project showcase', 400);
  }
  const d = parsed.data;
  const id = newId('prj');
  const voteId = `project_${id}_${userRow.uid}`;

  const projectDoc: Record<string, unknown> = {
    id,
    ownerUid: userRow.uid,
    ownerUsername: String(userRow.username),
    ownerDisplayName: String(userRow.displayName),
    ownerAvatarUrl: String(userRow.avatarUrl || ''),
    communityId: d.communityId || null,
    communitySlug: d.communityId || '',
    title: d.title,
    tagline: d.tagline,
    description: d.description,
    techStack: d.techStack,
    category: d.category,
    status: d.status,
    githubUrl: d.githubUrl || '',
    demoUrl: d.demoUrl || '',
    githubRepoFullName: d.githubRepoFullName || null,
    publishedSiteUrl: d.publishedSiteUrl || '',
    sourceType: d.sourceType || 'manual',
    screenshots: d.screenshots || [],
    score: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (d.driveAttachment) projectDoc.driveAttachment = stripUndefined(d.driveAttachment);

  const nextAchievements = buildAchievements({
    existing: Array.isArray(userRow.achievements) ? userRow.achievements : [],
    reputation: Number(userRow.reputation || 0),
    postCount: Number(userRow.postCount || 0),
    followersCount: Number(userRow.followersCount || 0),
    projectsCount: 1,
    hasGithubSite: d.sourceType === 'github' || Boolean(d.publishedSiteUrl),
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'projects', id), projectDoc);
  batch.set(doc(db, 'votes', voteId), {
    id: voteId,
    targetType: 'project',
    targetId: id,
    uid: userRow.uid,
    value: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', userRow.uid), {
    achievements: nextAchievements,
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.CREATE, `projects/${id}`));
  const snap = await getDoc(doc(db, 'projects', id));
  return { project: mapProjectDoc(snap.data()!, 1) };
}

export async function updateProject(id: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const ref = doc(db, 'projects', id);
  const snap = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `projects/${id}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Project not found', 404);
  if (snap.data().ownerUid !== userRow.uid) {
    throw new FirestoreApiError('You can only update your own showcase projects.', 403);
  }
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid project update', 400);
  }
  const d = parsed.data;
  await updateDoc(
    ref,
    stripUndefined({
      communityId: d.communityId || null,
      communitySlug: d.communityId || '',
      title: d.title,
      tagline: d.tagline,
      description: d.description,
      techStack: d.techStack,
      category: d.category,
      status: d.status,
      githubUrl: d.githubUrl || '',
      demoUrl: d.demoUrl || '',
      githubRepoFullName: d.githubRepoFullName || null,
      publishedSiteUrl: d.publishedSiteUrl || '',
      sourceType: d.sourceType || 'manual',
      screenshots: d.screenshots || [],
      ...(d.driveAttachment !== undefined ? { driveAttachment: d.driveAttachment ? stripUndefined(d.driveAttachment) : null } : {}),
      updatedAt: serverTimestamp(),
    }),
  ).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `projects/${id}`));

  const updated = await getDoc(ref);
  return { project: mapProjectDoc(updated.data()!, 1) };
}

export async function deleteProject(id: string) {
  const userRow = await getCurrentUserPublicRow();
  const ref = doc(db, 'projects', id);
  const snap = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `projects/${id}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Project not found', 404);
  const isAdmin = await isCurrentUserAdmin();
  if (snap.data().ownerUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('You can only delete your own showcase projects.', 403);
  }
  await deleteDoc(ref).catch((e) => handleFirestoreError(e, OperationType.DELETE, `projects/${id}`));
  return { deleted: true };
}

export async function searchUsers(params: URLSearchParams) {
  const qText = (params.get('q') || '').trim().toLowerCase();
  const selfUid = auth.currentUser?.uid;

  const snap = await getDocs(
    query(collection(db, 'users'), where('isSuspended', '==', false)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'users'));

  const users = snap.docs
    .map((d) => d.data())
    .filter((u) => {
      if (!u.username || u.uid === selfUid) return false;
      if (!qText) return true;
      return (
        String(u.username).toLowerCase().includes(qText) ||
        String(u.displayName).toLowerCase().includes(qText)
      );
    })
    .sort((a, b) => Number(b.reputation || 0) - Number(a.reputation || 0))
    .slice(0, 15)
    .map((u) => mapUserDoc(u));

  return { users };
}

export async function getUserProfileByUsername(username: string) {
  const unameLower = username.toLowerCase();
  const viewerUid = auth.currentUser?.uid;

  const handleSnap = await getDoc(doc(db, 'usernames', unameLower)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `usernames/${unameLower}`),
  );
  if (!handleSnap.exists()) {
    throw new FirestoreApiError('User not found', 404);
  }
  const targetUid = String(handleSnap.data().uid);

  const [pubSnap, isFollowSnap, isBlockSnap] = await Promise.all([
    getDoc(doc(db, 'users', targetUid)).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `users/${targetUid}`),
    ),
    viewerUid
      ? getDoc(doc(db, 'follows', `${viewerUid}_${targetUid}`)).catch(() => null)
      : Promise.resolve(null),
    viewerUid
      ? getDoc(doc(db, 'blocks', `${viewerUid}_${targetUid}`)).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!pubSnap.exists()) throw new FirestoreApiError('User not found', 404);
  const pubData = pubSnap.data();

  const [postsSnap, commentsSnap, watchlistsSnap, projectsSnap, membersSnap, comSnap, viewerCtx] =
    await Promise.all([
      getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'posts'),
      ),
      getDocs(query(collection(db, 'comments'), where('isDeleted', '==', false))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'comments'),
      ),
      getDocs(
        viewerUid === targetUid
          ? query(collection(db, 'watchlists'), where('userUid', '==', targetUid))
          : query(collection(db, 'watchlists'), where('visibility', '==', 'public')),
      ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'watchlists')),
      getDocs(
        query(
          collection(db, 'projects'),
          where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']),
        ),
      ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'projects')),
      getDocs(query(collection(db, 'communityMembers'), where('status', '==', 'active'))).catch((e) =>
        handleFirestoreError(e, OperationType.LIST, 'communityMembers'),
      ),
      getDocs(query(collection(db, 'communities'), where('visibility', 'in', ['public', 'restricted']))).catch(
        (e) => handleFirestoreError(e, OperationType.LIST, 'communities'),
      ),
      getViewerContext(viewerUid),
    ]);

  const joinedSlugs = new Set(
    membersSnap.docs
      .map((d) => d.data())
      .filter((m) => m.uid === targetUid)
      .map((m) => String(m.communitySlug)),
  );

  const profile = mapUserDoc(pubData, null, {
    isFollowing: Boolean(isFollowSnap?.exists()),
    isBlocked: Boolean(isBlockSnap?.exists()),
  });

  const targetAuthorBadge: AuthorBadgeInfo = {
    isVerifiedCreator: Boolean(pubData.isVerifiedCreator) || VERIFIED_CREATOR_UIDS.has(targetUid),
    roleFlair: pubData.roleFlair ? String(pubData.roleFlair) : '',
  };

  const posts = postsSnap.docs
    .map((d) => d.data())
    .filter((p) => p.authorUid === targetUid && p.approvalStatus === 'approved')
    .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
    .slice(0, 40)
    .map((p) =>
      mapPostDoc(p, {
        userVote: viewerCtx.voteMap.get(`post:${p.id}`) ?? 0,
        isBookmarked: viewerCtx.bookmarkSet.has(String(p.id)),
        userReaction: viewerCtx.reactionMap.get(String(p.id)) ?? null,
        userPollOptionId: viewerCtx.pollVoteMap.get(String(p.id)) ?? null,
        authorBadge: targetAuthorBadge,
      }),
    );

  const comments = commentsSnap.docs
    .map((d) => d.data())
    .filter((c) => c.authorUid === targetUid)
    .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
    .slice(0, 40)
    .map((c) => mapCommentDoc(c, viewerCtx.voteMap.get(`comment:${c.id}`) ?? 0));

  const watchlists = watchlistsSnap.docs
    .map((d) => d.data())
    .filter((w) => w.userUid === targetUid)
    .map(mapWatchlistDoc)
    .sort((a, b) => Number(b.isFavourite) - Number(a.isFavourite) || b.updatedAt.localeCompare(a.updatedAt));

  const projects = projectsSnap.docs
    .map((d) => d.data())
    .filter((pr) => pr.ownerUid === targetUid)
    .map((pr) => mapProjectDoc(pr, viewerCtx.voteMap.get(`project:${pr.id}`) ?? 0))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const communities = comSnap.docs
    .map((d) => d.data())
    .filter((c) => joinedSlugs.has(String(c.slug)))
    .map((c) => mapCommunityDoc(c, viewerCtx.memberMap.get(String(c.slug)) || null))
    .sort((a, b) => b.memberCount - a.memberCount);

  return { profile, restricted: false, posts, comments, watchlists, projects, communities };
}

export async function toggleFollow(targetUid: string) {
  const userRow = await getCurrentUserPublicRow();
  if (targetUid === userRow.uid) {
    throw new FirestoreApiError('Cannot follow yourself', 400);
  }
  const followId = `${userRow.uid}_${targetUid}`;
  const followRef = doc(db, 'follows', followId);
  const targetRef = doc(db, 'users', targetUid);

  const [fSnap, tSnap] = await Promise.all([
    getDoc(followRef).catch((e) => handleFirestoreError(e, OperationType.GET, `follows/${followId}`)),
    getDoc(targetRef).catch((e) => handleFirestoreError(e, OperationType.GET, `users/${targetUid}`)),
  ]);
  if (!tSnap.exists()) throw new FirestoreApiError('User not found', 404);
  const tData = tSnap.data();

  const batch = writeBatch(db);
  if (fSnap.exists()) {
    batch.delete(followRef);
    batch.update(targetRef, {
      followersCount: Math.max(0, Number(tData.followersCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', userRow.uid), {
      followingCount: Math.max(0, Number(userRow.followingCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit().catch((e) => handleFirestoreError(e, OperationType.DELETE, `follows/${followId}`));
    return { following: false };
  }

  batch.set(followRef, {
    id: followId,
    followerUid: userRow.uid,
    followingUid: targetUid,
    createdAt: serverTimestamp(),
  });
  batch.update(targetRef, {
    followersCount: Number(tData.followersCount || 0) + 1,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', userRow.uid), {
    followingCount: Number(userRow.followingCount || 0) + 1,
    updatedAt: serverTimestamp(),
  });
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.CREATE, `follows/${followId}`));

  await createNotificationDoc({
    userUid: targetUid,
    type: 'follow',
    actorUid: userRow.uid,
    actorUsername: String(userRow.username),
    actorAvatarUrl: String(userRow.avatarUrl || ''),
    title: `@${userRow.username} started following you`,
    body: 'View their profile and posts.',
    link: `/u/${userRow.username}`,
  });

  return { following: true };
}

export async function toggleBlock(targetUid: string) {
  const userRow = await getCurrentUserPublicRow();
  if (targetUid === userRow.uid) {
    throw new FirestoreApiError('Cannot block yourself', 400);
  }
  const blockId = `${userRow.uid}_${targetUid}`;
  const blockRef = doc(db, 'blocks', blockId);
  const bSnap = await getDoc(blockRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `blocks/${blockId}`),
  );

  if (bSnap.exists()) {
    await deleteDoc(blockRef).catch((e) =>
      handleFirestoreError(e, OperationType.DELETE, `blocks/${blockId}`),
    );
    return { blocked: false };
  }

  await setDoc(blockRef, {
    id: blockId,
    blockerUid: userRow.uid,
    blockedUid: targetUid,
    createdAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `blocks/${blockId}`));
  return { blocked: true };
}

// =========================================================================
// Messaging & Real-Time Subscriptions
// =========================================================================

export async function listConversations() {
  const userRow = await getCurrentUserPublicRow();
  const snap = await getDocs(
    query(collection(db, 'conversations'), where('participantUids', 'array-contains', userRow.uid)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'conversations'));

  const conversations = snap.docs
    .map((d) => mapConversationDoc(d.data(), userRow.uid))
    .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));

  return { conversations };
}

export async function createConversation(body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid conversation payload', 400);
  }
  const d = parsed.data;
  const participantUids = Array.from(new Set([userRow.uid, ...d.participantUids])).slice(0, 50);
  if (participantUids.length < 2) {
    throw new FirestoreApiError('Select at least one other member to message.', 400);
  }

  if (d.type === 'direct' && participantUids.length === 2) {
    const existingSnap = await getDocs(
      query(collection(db, 'conversations'), where('participantUids', 'array-contains', userRow.uid)),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'conversations'));

    const otherUid = participantUids.find((id) => id !== userRow.uid)!;
    const found = existingSnap.docs.find((docSnap) => {
      const data = docSnap.data();
      return (
        data.type === 'direct' &&
        Array.isArray(data.participantUids) &&
        data.participantUids.length === 2 &&
        data.participantUids.includes(otherUid)
      );
    });
    if (found) {
      return { conversation: mapConversationDoc(found.data(), userRow.uid) };
    }
  }

  const userSnaps = await Promise.all(
    participantUids.map((uid) => getDoc(doc(db, 'users', uid)).catch(() => null)),
  );
  const participants = userSnaps
    .filter((s): s is NonNullable<typeof s> => Boolean(s && s.exists()))
    .map((s) => {
      const u = s.data()!;
      return {
        uid: String(u.uid),
        username: String(u.username || 'member'),
        displayName: String(u.displayName || 'Aqua Member'),
        avatarUrl: String(u.avatarUrl || ''),
        role: u.uid === userRow.uid ? 'admin' : 'member',
      };
    });

  const convId = newId('cnv');
  await setDoc(doc(db, 'conversations', convId), {
    id: convId,
    type: d.type,
    title: d.type === 'group' ? d.title || 'Group Chat' : '',
    creatorUid: userRow.uid,
    participantUids,
    participants,
    lastReadBy: { [userRow.uid]: serverTimestamp() },
    typingBy: {},
    lastMessagePreview: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `conversations/${convId}`));

  const snap = await getDoc(doc(db, 'conversations', convId));
  return { conversation: mapConversationDoc(snap.data()!, userRow.uid) };
}

export async function listMessages(conversationId: string) {
  const userRow = await getCurrentUserPublicRow();
  const convRef = doc(db, 'conversations', conversationId);
  const convSnap = await getDoc(convRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}`),
  );
  if (!convSnap.exists()) throw new FirestoreApiError('Conversation not found', 404);
  const convData = convSnap.data();
  if (!Array.isArray(convData.participantUids) || !convData.participantUids.includes(userRow.uid)) {
    throw new FirestoreApiError('Access denied', 403);
  }

  const msgSnap = await getDocs(
    query(
      collection(db, 'conversations', conversationId, 'messages'),
      where('participantUids', 'array-contains', userRow.uid),
    ),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, `conversations/${conversationId}/messages`));

  await updateDoc(convRef, {
    [`lastReadBy.${userRow.uid}`]: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  const messages = msgSnap.docs
    .map((d) => mapChatMessageDoc(d.data()))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    conversation: mapConversationDoc(convData, userRow.uid),
    messages,
  };
}

export async function sendMessage(conversationId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const parsed = sendMessageSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid message', 400);
  }
  const d = parsed.data;

  const convRef = doc(db, 'conversations', conversationId);
  const convSnap = await getDoc(convRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}`),
  );
  if (!convSnap.exists()) throw new FirestoreApiError('Conversation not found', 404);
  const convData = convSnap.data();
  if (!Array.isArray(convData.participantUids) || !convData.participantUids.includes(userRow.uid)) {
    throw new FirestoreApiError('Access denied', 403);
  }

  let replyToPreview: string | null = null;
  if (d.replyToId) {
    const rSnap = await getDoc(doc(db, 'conversations', conversationId, 'messages', d.replyToId)).catch(
      () => null,
    );
    if (rSnap?.exists()) {
      replyToPreview = String(rSnap.data().body || '').slice(0, 140);
    }
  }

  const msgId = newId('msg');
  const preview = (d.body || d.attachmentName || d.driveAttachment?.name || 'Attachment').slice(0, 120);

  const msgDoc: Record<string, unknown> = {
    id: msgId,
    conversationId,
    senderUid: userRow.uid,
    senderUsername: String(userRow.username),
    senderDisplayName: String(userRow.displayName),
    senderAvatarUrl: String(userRow.avatarUrl || ''),
    participantUids: convData.participantUids,
    body: d.body,
    attachmentUrl: d.attachmentUrl || null,
    attachmentName: d.attachmentName || null,
    replyToId: d.replyToId || null,
    replyToPreview,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (d.driveAttachment) msgDoc.driveAttachment = stripUndefined(d.driveAttachment);

  const batch = writeBatch(db);
  batch.set(doc(db, 'conversations', conversationId, 'messages', msgId), msgDoc);
  batch.update(convRef, {
    lastMessageAt: serverTimestamp(),
    lastMessagePreview: preview,
    [`lastReadBy.${userRow.uid}`]: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.CREATE, `conversations/${conversationId}/messages/${msgId}`),
  );

  for (const targetUid of convData.participantUids as string[]) {
    const isMuted = Boolean(convData.mutedBy && convData.mutedBy[targetUid]);
    if (targetUid !== userRow.uid && !isMuted) {
      await createNotificationDoc({
        userUid: targetUid,
        type: 'message',
        actorUid: userRow.uid,
        actorUsername: String(userRow.username),
        actorAvatarUrl: String(userRow.avatarUrl || ''),
        title: `New message from @${userRow.username}`,
        body: preview,
        link: `/messages/${conversationId}`,
      });
    }
  }

  const saved = await getDoc(doc(db, 'conversations', conversationId, 'messages', msgId));
  return { message: mapChatMessageDoc(saved.data()!) };
}

export async function editMessage(conversationId: string, msgId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const nextBody = String((body as any)?.body || '').trim();
  if (!nextBody || nextBody.length > 4000) {
    throw new FirestoreApiError('Message body must be 1–4000 characters.', 400);
  }
  const msgRef = doc(db, 'conversations', conversationId, 'messages', msgId);
  const snap = await getDoc(msgRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}/messages/${msgId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Message not found', 404);
  if (snap.data().senderUid !== userRow.uid) {
    throw new FirestoreApiError('You can only edit your own messages.', 403);
  }

  await updateDoc(msgRef, {
    body: nextBody,
    editedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}/messages/${msgId}`),
  );
  return { ok: true };
}

export async function deleteMessage(conversationId: string, msgId: string) {
  const userRow = await getCurrentUserPublicRow();
  const msgRef = doc(db, 'conversations', conversationId, 'messages', msgId);
  const snap = await getDoc(msgRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}/messages/${msgId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Message not found', 404);
  if (snap.data().senderUid !== userRow.uid) {
    throw new FirestoreApiError('You can only delete your own messages.', 403);
  }

  await updateDoc(msgRef, {
    isDeleted: true,
    body: '[message deleted]',
    attachmentUrl: null,
    attachmentName: null,
    driveAttachment: null,
    updatedAt: serverTimestamp(),
  }).catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}/messages/${msgId}`),
  );
  return { deleted: true };
}

export async function leaveConversation(conversationId: string) {
  const userRow = await getCurrentUserPublicRow();
  const convRef = doc(db, 'conversations', conversationId);
  const snap = await getDoc(convRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Conversation not found', 404);
  const data = snap.data();

  const nextUids = (data.participantUids as string[]).filter((u) => u !== userRow.uid);
  const nextParticipants = (data.participants as any[]).filter((p) => p.uid !== userRow.uid);

  await updateDoc(convRef, {
    participantUids: nextUids.length > 0 ? nextUids : [data.creatorUid],
    participants: nextParticipants.length > 0 ? nextParticipants : data.participants,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}`));

  return { left: true };
}

export async function toggleMessageReaction(conversationId: string, msgId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const emoji = String((body as any)?.emoji || '').trim();
  if (!(ALLOWED_CHAT_REACTIONS as readonly string[]).includes(emoji)) {
    throw new FirestoreApiError('Unsupported emoji reaction.', 400);
  }
  const msgRef = doc(db, 'conversations', conversationId, 'messages', msgId);
  const snap = await getDoc(msgRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}/messages/${msgId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Message not found', 404);
  const data = snap.data();
  if (!Array.isArray(data.participantUids) || !data.participantUids.includes(userRow.uid)) {
    throw new FirestoreApiError('Access denied', 403);
  }
  if (data.isDeleted) {
    throw new FirestoreApiError('Cannot react to a deleted message.', 400);
  }

  const prev =
    data.reactions && typeof data.reactions === 'object'
      ? { ...(data.reactions as Record<string, string[]>) }
      : {};
  const list = Array.isArray(prev[emoji]) ? prev[emoji].map(String) : [];
  const exists = list.includes(userRow.uid);
  const nextList = exists ? list.filter((id) => id !== userRow.uid) : [...list, userRow.uid];
  if (nextList.length === 0) {
    delete prev[emoji];
  } else {
    prev[emoji] = nextList;
  }

  await updateDoc(msgRef, {
    reactions: prev,
    updatedAt: serverTimestamp(),
  }).catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}/messages/${msgId}`),
  );
  return { reactions: prev };
}

export async function pinConversationMessage(conversationId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const messageId = (body as any)?.messageId ? String((body as any).messageId) : null;
  const convRef = doc(db, 'conversations', conversationId);
  const convSnap = await getDoc(convRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}`),
  );
  if (!convSnap.exists()) throw new FirestoreApiError('Conversation not found', 404);
  const convData = convSnap.data();
  if (!Array.isArray(convData.participantUids) || !convData.participantUids.includes(userRow.uid)) {
    throw new FirestoreApiError('Access denied', 403);
  }

  if (!messageId) {
    await updateDoc(convRef, {
      pinnedMessageId: null,
      pinnedMessagePreview: null,
      updatedAt: serverTimestamp(),
    }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}`));
    return { pinnedMessageId: null, pinnedMessagePreview: null };
  }

  const msgSnap = await getDoc(doc(db, 'conversations', conversationId, 'messages', messageId)).catch(
    () => null,
  );
  if (!msgSnap?.exists() || msgSnap.data().isDeleted) {
    throw new FirestoreApiError('Message cannot be pinned.', 400);
  }
  const msgData = msgSnap.data();
  const preview = `@${msgData.senderUsername}: ${
    String(msgData.body || msgData.attachmentName || msgData.driveAttachment?.name || 'Attachment')
  }`.slice(0, 150);

  await updateDoc(convRef, {
    pinnedMessageId: messageId,
    pinnedMessagePreview: preview,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}`));

  return { pinnedMessageId: messageId, pinnedMessagePreview: preview };
}

export async function toggleConversationMute(conversationId: string) {
  const userRow = await getCurrentUserPublicRow();
  const convRef = doc(db, 'conversations', conversationId);
  const snap = await getDoc(convRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Conversation not found', 404);
  const data = snap.data();
  if (!Array.isArray(data.participantUids) || !data.participantUids.includes(userRow.uid)) {
    throw new FirestoreApiError('Access denied', 403);
  }
  const nextMuted = !Boolean(data.mutedBy && data.mutedBy[userRow.uid]);
  await updateDoc(convRef, {
    [`mutedBy.${userRow.uid}`]: nextMuted,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}`));
  return { isMuted: nextMuted };
}

export async function markConversationUnread(conversationId: string) {
  const userRow = await getCurrentUserPublicRow();
  const convRef = doc(db, 'conversations', conversationId);
  const snap = await getDoc(convRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `conversations/${conversationId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Conversation not found', 404);
  const data = snap.data();
  if (!Array.isArray(data.participantUids) || !data.participantUids.includes(userRow.uid)) {
    throw new FirestoreApiError('Access denied', 403);
  }
  await updateDoc(convRef, {
    [`lastReadBy.${userRow.uid}`]: null,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `conversations/${conversationId}`));
  return { ok: true };
}

export function subscribeUserNotifications(
  uid: string,
  onData: (items: NotificationItem[], unreadCount: number) => void,
): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('userUid', '==', uid), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapNotificationDoc(d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 80);
      const unread = items.filter((n) => !n.isRead).length;
      onData(items, unread);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'notifications');
    },
  );
}

export function subscribeUserConversations(
  uid: string,
  onChange: () => void,
): Unsubscribe {
  const q = query(
    collection(db, 'conversations'),
    where('participantUids', 'array-contains', uid),
    limit(50),
  );
  return onSnapshot(
    q,
    () => onChange(),
    (err) => handleFirestoreError(err, OperationType.LIST, 'conversations'),
  );
}

export function subscribeConversationMessages(
  conversationId: string,
  uid: string,
  onMessages: (messages: ChatMessage[]) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    where('participantUids', 'array-contains', uid),
    limit(200),
  );
  return onSnapshot(
    q,
    (snap) => {
      const msgs = snap.docs
        .map((d) => mapChatMessageDoc(d.data()))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onMessages(msgs);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `conversations/${conversationId}/messages`);
    },
  );
}

export async function sendTypingSignal(conversationId: string, uid: string) {
  const until = new Date(Date.now() + 5000).toISOString();
  await updateDoc(doc(db, 'conversations', conversationId), {
    [`typingBy.${uid}`]: until,
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

// =========================================================================
// Notifications, Reports, Support Tickets, Platform Stats, Admin
// =========================================================================

export async function listNotifications() {
  const u = requireSignedInUser({ allowAnonymous: true });
  const snap = await getDocs(
    query(collection(db, 'notifications'), where('userUid', '==', u.uid)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'notifications'));

  const notifications = snap.docs
    .map((d) => mapNotificationDoc(d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 80);

  return {
    notifications,
    unreadCount: notifications.filter((n) => !n.isRead).length,
  };
}

export async function markAllNotificationsRead() {
  const u = requireSignedInUser({ allowAnonymous: true });
  const snap = await getDocs(
    query(collection(db, 'notifications'), where('userUid', '==', u.uid)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'notifications'));

  const batch = writeBatch(db);
  snap.docs.forEach((d) => {
    if (!d.data().isRead) {
      batch.update(d.ref, { isRead: true, updatedAt: serverTimestamp() });
    }
  });
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, 'notifications'));
  return { ok: true };
}

export async function markNotificationRead(id: string) {
  requireSignedInUser({ allowAnonymous: true });
  await updateDoc(doc(db, 'notifications', id), {
    isRead: true,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `notifications/${id}`));
  return { ok: true };
}

export async function createReport(body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid report', 400);
  }
  const d = parsed.data;

  if (d.targetType === 'user' && d.targetId === userRow.uid) {
    throw new FirestoreApiError('You cannot submit a report against your own account.', 400);
  }

  // Prevent duplicate active reports from the same reporter on the same target
  const existingMine = await getDocs(
    query(collection(db, 'reports'), where('reporterUid', '==', userRow.uid)),
  ).catch(() => null);
  const duplicate = existingMine?.docs.find((snap) => {
    const rd = snap.data();
    return (
      rd.targetType === d.targetType &&
      rd.targetId === d.targetId &&
      (rd.status === 'open' || rd.status === 'in_review')
    );
  });
  if (duplicate) {
    throw new FirestoreApiError(
      'You already have an active report under review for this item.',
      409,
    );
  }

  const id = newId('rpt');
  let communityId: string | null = null;
  let communityOwnerUid: string | null = null;
  let communityModUids: string[] = [];
  let targetTitle = '';
  let targetPreview = '';
  let targetAuthorUid: string | null = null;
  let targetAuthorUsername: string | null = null;
  let targetLink = '/';

  if (d.targetType === 'post') {
    const pSnap = await getDoc(doc(db, 'posts', d.targetId)).catch(() => null);
    if (!pSnap?.exists()) throw new FirestoreApiError('Reported post not found.', 404);
    const p = pSnap.data();
    const slug = String(p.communitySlug || '').trim();
    communityId = slug ? slug.slice(0, 32) : null;
    targetTitle = String(p.title || 'Post').slice(0, 140);
    targetPreview = String(p.body || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    targetAuthorUid = String(p.authorUid || '');
    targetAuthorUsername = String(p.authorUsername || '');
    targetLink = slug ? `/c/${slug}/post/${d.targetId}` : `/post/${d.targetId}`;
  } else if (d.targetType === 'comment') {
    const cSnap = await getDoc(doc(db, 'comments', d.targetId)).catch(() => null);
    if (!cSnap?.exists()) throw new FirestoreApiError('Reported comment not found.', 404);
    const c = cSnap.data();
    const slug = String(c.communitySlug || '').trim();
    communityId = slug ? slug.slice(0, 32) : null;
    targetTitle = `Comment by @${String(c.authorUsername || 'member')}`.slice(0, 140);
    targetPreview = String(c.body || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    targetAuthorUid = String(c.authorUid || '');
    targetAuthorUsername = String(c.authorUsername || '');
    targetLink = slug ? `/c/${slug}/post/${String(c.postId)}` : `/post/${String(c.postId)}`;
  } else if (d.targetType === 'user') {
    const uSnap = await getDoc(doc(db, 'users', d.targetId)).catch(() => null);
    if (!uSnap?.exists()) throw new FirestoreApiError('Reported user profile not found.', 404);
    const tu = uSnap.data();
    targetAuthorUid = String(tu.uid || d.targetId);
    targetAuthorUsername = tu.username ? String(tu.username) : null;
    targetTitle = targetAuthorUsername ? `@${targetAuthorUsername}` : String(tu.displayName || 'Member');
    targetPreview = String(tu.bio || tu.displayName || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    targetLink = targetAuthorUsername ? `/u/${targetAuthorUsername}` : '/';
  } else if (d.targetType === 'community') {
    const slug = d.targetId.slice(0, 32).toLowerCase();
    communityId = slug;
    const comSnap = await getDoc(doc(db, 'communities', slug)).catch(() => null);
    if (!comSnap?.exists()) throw new FirestoreApiError('Reported community not found.', 404);
    const com = comSnap.data();
    targetTitle = `c/${slug} · ${String(com.name || slug)}`.slice(0, 140);
    targetPreview = String(com.description || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    targetAuthorUid = String(com.ownerUid || '');
    targetLink = `/c/${slug}`;
  }

  if (communityId) {
    const [comSnap, memsSnap] = await Promise.all([
      getDoc(doc(db, 'communities', communityId)).catch(() => null),
      getDocs(query(collection(db, 'communityMembers'), where('status', '==', 'active'))).catch(() => null),
    ]);
    if (comSnap?.exists()) {
      communityOwnerUid = String(comSnap.data().ownerUid || '');
    }
    if (memsSnap) {
      communityModUids = Array.from(
        new Set(
          memsSnap.docs
            .map((m) => m.data())
            .filter(
              (m) =>
                m.communitySlug === communityId &&
                (m.role === 'owner' || m.role === 'moderator'),
            )
            .map((m) => String(m.uid)),
        ),
      ).slice(0, 25);
    }
  }

  const matchedReason = REPORT_REASONS.find(
    (r) =>
      r.id === d.reasonCategory ||
      r.label.toLowerCase() === d.reason.toLowerCase(),
  );
  const priority: ReportPriority =
    d.priority || matchedReason?.defaultPriority || 'medium';

  await setDoc(
    doc(db, 'reports', id),
    stripUndefined({
      id,
      reporterUid: userRow.uid,
      reporterUsername: String(userRow.username),
      targetType: d.targetType,
      targetId: d.targetId,
      communityId,
      ...(communityOwnerUid ? { communityOwnerUid } : {}),
      ...(communityModUids.length > 0 ? { communityModUids } : {}),
      ...(matchedReason?.id || d.reasonCategory
        ? { reasonCategory: (d.reasonCategory || matchedReason?.id || '').slice(0, 40) }
        : {}),
      reason: d.reason,
      details: d.details || '',
      priority,
      status: 'open',
      targetTitle: targetTitle || undefined,
      targetPreview: targetPreview || undefined,
      targetAuthorUid: targetAuthorUid || undefined,
      targetAuthorUsername: targetAuthorUsername || undefined,
      targetLink: targetLink || undefined,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  ).catch((e) => handleFirestoreError(e, OperationType.CREATE, `reports/${id}`));

  if (
    !auth.currentUser?.isAnonymous &&
    communityId &&
    communityOwnerUid &&
    communityOwnerUid !== userRow.uid &&
    (priority === 'high' || priority === 'critical')
  ) {
    await createNotificationDoc({
      userUid: communityOwnerUid,
      type: 'mod',
      actorUid: userRow.uid,
      actorUsername: String(userRow.username),
      actorAvatarUrl: String(userRow.avatarUrl || ''),
      title: `${priority.toUpperCase()} report in c/${communityId}`,
      body: `${d.reason}${targetTitle ? ` — ${targetTitle}` : ''}`,
      link: `/c/${communityId}/manage`,
    }).catch(() => {});
  }

  return { id, priority, ok: true };
}

export async function listMyReports(): Promise<{ reports: ReportItem[] }> {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const snap = await getDocs(
    query(collection(db, 'reports'), where('reporterUid', '==', userRow.uid)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'reports'));

  const reports = snap.docs
    .map((d) => mapReportDoc(d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { reports };
}

export async function createSupportTicket(body: unknown) {
  const u = requireSignedInUser();
  const parsed = supportTicketSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid support ticket', 400);
  }
  const d = parsed.data;
  const id = newId('tkt');

  await setDoc(doc(db, 'supportTickets', id), {
    id,
    userUid: u.uid,
    email: d.email,
    subject: d.subject,
    category: d.category,
    message: d.message,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `supportTickets/${id}`));

  return { id, ok: true };
}

export async function getPlatformStats() {
  const [usersSnap, comSnap, postsSnap, projSnap] = await Promise.all([
    getDocs(query(collection(db, 'users'), where('isSuspended', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'users'),
    ),
    getDocs(query(collection(db, 'communities'), where('visibility', 'in', ['public', 'restricted']))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'communities'),
    ),
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'posts'),
    ),
    getDocs(
      query(
        collection(db, 'projects'),
        where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']),
      ),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'projects')),
  ]);

  return {
    members: usersSnap.docs.filter((d) => Boolean(d.data().username)).length,
    communities: comSnap.size,
    posts: postsSnap.size,
    projects: projSnap.size,
  };
}

export async function getLeaderboard(): Promise<LeaderboardResponse> {
  const viewerUid = auth.currentUser?.uid;
  const [usersSnap, comSnap, projSnap, viewerCtx] = await Promise.all([
    getDocs(query(collection(db, 'users'), where('isSuspended', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'users'),
    ),
    getDocs(query(collection(db, 'communities'), where('visibility', 'in', ['public', 'restricted']))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'communities'),
    ),
    getDocs(
      query(
        collection(db, 'projects'),
        where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']),
      ),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'projects')),
    getViewerContext(viewerUid),
  ]);

  const projectCountsByUid = new Map<string, number>();
  const allProjects = projSnap.docs.map((d) => {
    const raw = d.data();
    const uid = String(raw.ownerUid || '');
    if (uid) projectCountsByUid.set(uid, (projectCountsByUid.get(uid) || 0) + 1);
    return mapProjectDoc(raw, viewerCtx.voteMap.get(`project:${d.id}`) ?? 0);
  });

  const contributors: LeaderboardContributor[] = usersSnap.docs
    .map((d) => d.data())
    .filter((u) => Boolean(u.username) && u.isAnonymous !== true)
    .map((u) => {
      const mapped = mapUserDoc(u);
      return {
        ...mapped,
        projectsCount: projectCountsByUid.get(mapped.uid) || 0,
      };
    })
    .sort(
      (a, b) =>
        b.reputation - a.reputation ||
        Number(b.postCount || 0) - Number(a.postCount || 0) ||
        b.followersCount - a.followersCount ||
        a.createdAt.localeCompare(b.createdAt),
    )
    .slice(0, 50);

  const communities = comSnap.docs
    .map((d) => mapCommunityDoc(d.data(), viewerCtx.memberMap.get(String(d.data().slug)) || null))
    .sort((a, b) => b.memberCount - a.memberCount || b.postCount - a.postCount)
    .slice(0, 50);

  const topProjects = allProjects
    .sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 12);

  return {
    contributors,
    communities,
    topProjects,
    summary: {
      totalMembers: contributors.length,
      totalCommunities: comSnap.size,
      totalProjects: projSnap.size,
    },
  };
}

async function assertAdmin() {
  const userRow = await getCurrentUserPublicRow();
  const ok = await isCurrentUserAdmin();
  if (!ok) {
    throw new FirestoreApiError('Platform administrator access required', 403);
  }
  return userRow;
}

export async function getAdminOverview() {
  await assertAdmin();

  const [
    usersSnap,
    privSnap,
    comSnap,
    postsSnap,
    reportsSnap,
    ticketsSnap,
    annSnap,
    logsSnap,
    adminsSnap,
    configRes,
  ] = await Promise.all([
    getDocs(collection(db, 'users')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'users'),
    ),
    getDocs(collection(db, 'usersPrivate')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'usersPrivate'),
    ),
    getDocs(collection(db, 'communities')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'communities'),
    ),
    getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'posts'),
    ),
    getDocs(collection(db, 'reports')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'reports'),
    ),
    getDocs(collection(db, 'supportTickets')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'supportTickets'),
    ),
    getDocs(collection(db, 'announcements')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'announcements'),
    ),
    getDocs(collection(db, 'modLogs')).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'modLogs'),
    ),
    getDocs(collection(db, 'admins')).catch(() => null),
    getPlatformConfig(),
  ]);

  const privMap = new Map(privSnap.docs.map((d) => [d.id, d.data()]));
  const adminUids = adminsSnap ? adminsSnap.docs.map((d) => d.id) : [];
  const adminUidSet = new Set(adminUids);
  const users = usersSnap.docs
    .map((d) => {
      const priv = privMap.get(d.id) || null;
      const mapped = mapUserDoc(d.data(), priv, { includeEmail: true });
      const emailLower = String(priv?.email || '').toLowerCase();
      if (adminUidSet.has(d.id) || emailLower === INITIAL_ADMIN_EMAIL) {
        mapped.role = 'admin';
      }
      return mapped;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const communities = comSnap.docs
    .map((d) => mapCommunityDoc(d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const recentPosts: AdminPostSummary[] = postsSnap.docs
    .map((d) => {
      const p = d.data();
      const approval =
        p.approvalStatus === 'pending' || p.approvalStatus === 'removed'
          ? p.approvalStatus
          : 'approved';
      return {
        id: String(p.id || d.id),
        title: String(p.title || 'Untitled'),
        communitySlug: String(p.communitySlug || ''),
        communityName: String(p.communityName || 'Personal'),
        authorUid: String(p.authorUid || ''),
        authorUsername: String(p.authorUsername || 'member'),
        postType: (p.postType || 'text') as PostType,
        approvalStatus: approval,
        isPinned: Boolean(p.isPinned),
        isLocked: Boolean(p.isLocked),
        isDeleted: Boolean(p.isDeleted),
        score: Number(p.score || 0),
        commentCount: Number(p.commentCount || 0),
        createdAt: toIso(p.createdAt),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 80);

  const reports: ReportItem[] = reportsSnap.docs
    .map((d) => mapReportDoc(d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const tickets: SupportTicket[] = ticketsSnap.docs
    .map((d) => {
      const t = d.data();
      return {
        id: String(t.id),
        userUid: t.userUid ?? null,
        email: String(t.email),
        subject: String(t.subject),
        category: String(t.category),
        message: String(t.message),
        status: t.status,
        createdAt: toIso(t.createdAt),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const announcements: AnnouncementItem[] = annSnap.docs
    .map((d) => {
      const a = d.data();
      return {
        id: String(a.id),
        authorUid: String(a.authorUid),
        title: String(a.title),
        body: String(a.body),
        isActive: Boolean(a.isActive),
        createdAt: toIso(a.createdAt),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const auditLogs: ModLogItem[] = logsSnap.docs
    .map((d) => {
      const l = d.data();
      return {
        id: String(l.id),
        communityId: l.communityId ?? null,
        actorUid: String(l.actorUid),
        actorUsername: String(l.actorUsername),
        action: String(l.action),
        targetType: String(l.targetType),
        targetId: String(l.targetId),
        details: String(l.details),
        createdAt: toIso(l.createdAt),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    stats: {
      users: users.length,
      communities: communities.length,
      posts: postsSnap.size,
      openReports: reports.filter((r) => r.status === 'open').length,
      openTickets: tickets.filter((t) => t.status !== 'resolved').length,
      admins: users.filter((u) => u.role === 'admin').length,
      pendingPosts: recentPosts.filter((p) => p.approvalStatus === 'pending').length,
    },
    users,
    communities,
    recentPosts,
    reports,
    tickets,
    announcements,
    auditLogs,
    adminUids,
    platformConfig: configRes.config,
  };
}

export async function adminUpdatePlatformConfig(body: unknown): Promise<{ config: PlatformConfig }> {
  const adminRow = await assertAdmin();
  const payload = (body || {}) as Partial<PlatformConfig>;
  const { config: current } = await getPlatformConfig();

  const nextTone: 'info' | 'warning' | 'success' =
    payload.siteBannerTone === 'warning' || payload.siteBannerTone === 'success'
      ? payload.siteBannerTone
      : payload.siteBannerTone === 'info'
        ? 'info'
        : current.siteBannerTone;

  const nextDoc = {
    id: 'site' as const,
    maintenanceMode:
      typeof payload.maintenanceMode === 'boolean'
        ? payload.maintenanceMode
        : current.maintenanceMode,
    maintenanceTitle: String(payload.maintenanceTitle ?? current.maintenanceTitle)
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 120) || 'Scheduled Maintenance',
    maintenanceMessage: String(payload.maintenanceMessage ?? current.maintenanceMessage)
      .trim()
      .slice(0, 600),
    maintenanceEta: String(payload.maintenanceEta ?? current.maintenanceEta)
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 80),
    allowNewPosts:
      typeof payload.allowNewPosts === 'boolean' ? payload.allowNewPosts : current.allowNewPosts,
    allowComments:
      typeof payload.allowComments === 'boolean' ? payload.allowComments : current.allowComments,
    allowNewCommunities:
      typeof payload.allowNewCommunities === 'boolean'
        ? payload.allowNewCommunities
        : current.allowNewCommunities,
    allowGuestSignIn:
      typeof payload.allowGuestSignIn === 'boolean'
        ? payload.allowGuestSignIn
        : current.allowGuestSignIn,
    siteBannerEnabled:
      typeof payload.siteBannerEnabled === 'boolean'
        ? payload.siteBannerEnabled
        : current.siteBannerEnabled,
    siteBannerText: String(payload.siteBannerText ?? current.siteBannerText)
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 200),
    siteBannerTone: nextTone,
    updatedByUid: adminRow.uid,
    updatedByUsername: String(adminRow.username || 'admin').slice(0, 24),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'platformConfig', 'site'), nextDoc).catch((e) =>
    handleFirestoreError(e, OperationType.WRITE, 'platformConfig/site'),
  );

  const changes: string[] = [];
  if (nextDoc.maintenanceMode !== current.maintenanceMode) {
    changes.push(`maintenanceMode=${nextDoc.maintenanceMode ? 'ON' : 'OFF'}`);
  }
  if (nextDoc.allowNewPosts !== current.allowNewPosts) {
    changes.push(`allowNewPosts=${nextDoc.allowNewPosts}`);
  }
  if (nextDoc.allowComments !== current.allowComments) {
    changes.push(`allowComments=${nextDoc.allowComments}`);
  }
  if (nextDoc.allowNewCommunities !== current.allowNewCommunities) {
    changes.push(`allowNewCommunities=${nextDoc.allowNewCommunities}`);
  }
  if (nextDoc.allowGuestSignIn !== current.allowGuestSignIn) {
    changes.push(`allowGuestSignIn=${nextDoc.allowGuestSignIn}`);
  }
  if (nextDoc.siteBannerEnabled !== current.siteBannerEnabled) {
    changes.push(`siteBanner=${nextDoc.siteBannerEnabled ? 'ON' : 'OFF'}`);
  }

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username || 'admin'),
    action: nextDoc.maintenanceMode !== current.maintenanceMode
      ? nextDoc.maintenanceMode ? 'maintenance_enabled' : 'maintenance_disabled'
      : 'platform_config_updated',
    targetType: 'platform_config',
    targetId: 'site',
    details: `Updated site settings${changes.length ? `: ${changes.join(', ')}` : ''}`.slice(0, 400),
  });

  return {
    config: {
      ...nextDoc,
      updatedAt: new Date().toISOString(),
    },
  };
}

export async function adminSetUserAdminRole(targetUid: string, body: unknown) {
  const adminRow = await assertAdmin();
  const makeAdmin = Boolean((body as { isAdmin?: boolean })?.isAdmin);

  if (!targetUid || !/^[a-zA-Z0-9_-]+$/.test(targetUid)) {
    throw new FirestoreApiError('Invalid user ID.', 400);
  }
  if (targetUid === adminRow.uid && !makeAdmin) {
    throw new FirestoreApiError('You cannot revoke your own administrator access.', 400);
  }

  const targetRef = doc(db, 'users', targetUid);
  const targetSnap = await getDoc(targetRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${targetUid}`),
  );
  if (!targetSnap.exists()) {
    throw new FirestoreApiError('Member account not found.', 404);
  }
  const targetData = targetSnap.data();

  if (targetData.isAnonymous) {
    throw new FirestoreApiError('Guest accounts cannot be promoted to administrator.', 400);
  }

  const privSnap = await getDoc(doc(db, 'usersPrivate', targetUid)).catch(() => null);
  const targetEmail = String(privSnap?.data()?.email || '').toLowerCase();
  if (!makeAdmin && targetEmail === INITIAL_ADMIN_EMAIL) {
    throw new FirestoreApiError('The primary platform owner account cannot be demoted.', 400);
  }

  const batch = writeBatch(db);
  const adminMarkerRef = doc(db, 'admins', targetUid);
  if (makeAdmin) {
    batch.set(adminMarkerRef, {
      uid: targetUid,
      createdAt: serverTimestamp(),
    });
    batch.update(targetRef, {
      role: 'admin',
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.delete(adminMarkerRef);
    batch.update(targetRef, {
      role: 'user',
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.WRITE, `admins/${targetUid}`),
  );

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username || 'admin'),
    action: makeAdmin ? 'admin_promoted' : 'admin_revoked',
    targetType: 'user',
    targetId: targetUid,
    details: makeAdmin
      ? `Promoted @${targetData.username || targetUid} to Platform Administrator`
      : `Revoked Platform Administrator role from @${targetData.username || targetUid}`,
  });

  if (targetUid !== adminRow.uid) {
    await createNotificationDoc({
      userUid: targetUid,
      type: 'system',
      actorUid: adminRow.uid,
      actorUsername: String(adminRow.username || 'admin'),
      actorAvatarUrl: String(adminRow.avatarUrl || ''),
      title: makeAdmin ? 'You are now a Platform Admin' : 'Admin access updated',
      body: makeAdmin
        ? 'An administrator granted you full access to the Aqua Community Moderation Console.'
        : 'Your platform administrator privileges have been revoked.',
      link: makeAdmin ? '/moderation' : '/',
    }).catch(() => {});
  }

  return { ok: true, uid: targetUid, role: makeAdmin ? 'admin' : 'user' };
}

export async function adminPromoteAdminByIdentifier(body: unknown) {
  await assertAdmin();
  const raw = String((body as { identifier?: string })?.identifier || '').trim();
  if (!raw) {
    throw new FirestoreApiError('Enter a @username or user UID to promote.', 400);
  }
  const cleanHandle = raw.replace(/^@/, '').trim();
  let targetUid = '';

  const lowerHandle = cleanHandle.toLowerCase();
  if (/^[a-z0-9_]{3,24}$/.test(lowerHandle)) {
    const unameSnap = await getDoc(doc(db, 'usernames', lowerHandle)).catch(() => null);
    if (unameSnap?.exists()) {
      targetUid = String(unameSnap.data().uid || '');
    }
  }
  if (!targetUid && /^[a-zA-Z0-9_-]{1,128}$/.test(cleanHandle)) {
    const directUserSnap = await getDoc(doc(db, 'users', cleanHandle)).catch(() => null);
    if (directUserSnap?.exists()) {
      targetUid = directUserSnap.id;
    }
  }
  if (!targetUid) {
    throw new FirestoreApiError(`No member found matching "${raw}".`, 404);
  }

  return adminSetUserAdminRole(targetUid, { isAdmin: true });
}

export async function adminModeratePost(postId: string, body: unknown) {
  const adminRow = await assertAdmin();
  const action = String((body as { action?: string })?.action || '');
  const allowed = ['approve', 'remove', 'restore', 'pin', 'unpin', 'lock', 'unlock', 'delete'];
  if (!allowed.includes(action)) {
    throw new FirestoreApiError('Unsupported post moderation action.', 400);
  }

  const postRef = doc(db, 'posts', postId);
  const postSnap = await getDoc(postRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `posts/${postId}`),
  );
  if (!postSnap.exists()) {
    throw new FirestoreApiError('Post not found.', 404);
  }
  const pData = postSnap.data();
  const batch = writeBatch(db);
  const prevStatus = String(pData.approvalStatus || 'approved');
  const slug = String(pData.communitySlug || '');

  const adjustCommunityCount = async (delta: number) => {
    if (!slug || delta === 0) return;
    const cRef = doc(db, 'communities', slug);
    const cSnap = await getDoc(cRef).catch(() => null);
    if (cSnap?.exists()) {
      batch.update(cRef, {
        postCount: Math.max(0, Number(cSnap.data().postCount || 0) + delta),
        updatedAt: serverTimestamp(),
      });
    }
  };

  if (action === 'approve' || action === 'restore') {
    batch.update(postRef, { approvalStatus: 'approved', updatedAt: serverTimestamp() });
    if (prevStatus !== 'approved') await adjustCommunityCount(1);
  } else if (action === 'remove') {
    batch.update(postRef, { approvalStatus: 'removed', updatedAt: serverTimestamp() });
    if (prevStatus === 'approved') await adjustCommunityCount(-1);
  } else if (action === 'delete') {
    batch.update(postRef, { isDeleted: true, updatedAt: serverTimestamp() });
    if (prevStatus === 'approved') await adjustCommunityCount(-1);
  } else if (action === 'pin') {
    batch.update(postRef, { isPinned: true, updatedAt: serverTimestamp() });
  } else if (action === 'unpin') {
    batch.update(postRef, { isPinned: false, updatedAt: serverTimestamp() });
  } else if (action === 'lock') {
    batch.update(postRef, { isLocked: true, updatedAt: serverTimestamp() });
  } else if (action === 'unlock') {
    batch.update(postRef, { isLocked: false, updatedAt: serverTimestamp() });
  }

  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `posts/${postId}`),
  );

  await writeModLog({
    communityId: slug || null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username || 'admin'),
    action: `post_${action}`,
    targetType: 'post',
    targetId: postId,
    details: `Applied "${action}" to post "${String(pData.title || postId).slice(0, 80)}"`,
  });

  return { ok: true };
}

export async function adminToggleCommunityArchive(slug: string, body: unknown) {
  const adminRow = await assertAdmin();
  const isArchived = Boolean((body as { isArchived?: boolean })?.isArchived);
  const cRef = doc(db, 'communities', slug);
  const cSnap = await getDoc(cRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `communities/${slug}`),
  );
  if (!cSnap.exists()) throw new FirestoreApiError('Community not found.', 404);

  await updateDoc(cRef, {
    isArchived,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `communities/${slug}`));

  await writeModLog({
    communityId: slug,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username || 'admin'),
    action: isArchived ? 'community_archived' : 'community_unarchived',
    targetType: 'community',
    targetId: slug,
    details: `${isArchived ? 'Archived' : 'Restored'} community /c/${slug}`,
  });

  return { ok: true, isArchived };
}

export async function adminBroadcastNotification(body: unknown) {
  const adminRow = await assertAdmin();
  const payload = (body || {}) as { title?: string; body?: string; link?: string };
  const title = String(payload.title || '').trim().slice(0, 140);
  const message = String(payload.body || '').trim().slice(0, 280);
  const rawLink = String(payload.link || '/').trim().slice(0, 200);
  const link = rawLink.startsWith('/') ? rawLink : '/';

  if (title.length < 2 || message.length < 2) {
    throw new FirestoreApiError('Broadcast title and message must be at least 2 characters.', 400);
  }

  const usersSnap = await getDocs(
    query(collection(db, 'users'), where('isSuspended', '==', false), limit(50)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'users'));

  const batch = writeBatch(db);
  let sentCount = 0;
  usersSnap.forEach((docSnap) => {
    const uid = docSnap.id;
    if (uid === adminRow.uid) return;
    const id = newId('ntf');
    batch.set(doc(db, 'notifications', id), {
      id,
      userUid: uid,
      type: 'system',
      actorUid: adminRow.uid,
      actorUsername: String(adminRow.username || 'admin').slice(0, 24),
      actorAvatarUrl: String(adminRow.avatarUrl || '').slice(0, 600),
      title,
      body: message,
      link,
      isRead: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    sentCount += 1;
  });

  if (sentCount > 0) {
    await batch.commit().catch((e) =>
      handleFirestoreError(e, OperationType.WRITE, 'notifications'),
    );
  }

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username || 'admin'),
    action: 'broadcast_sent',
    targetType: 'notification',
    targetId: 'broadcast',
    details: `Broadcast "${title.slice(0, 60)}" to ${sentCount} active members`,
  });

  return { ok: true, sentCount };
}

export async function adminSuspendUser(targetUid: string, body: unknown) {
  const adminRow = await assertAdmin();
  if (targetUid === adminRow.uid) {
    throw new FirestoreApiError('You cannot suspend yourself.', 400);
  }
  const suspended = Boolean((body as any)?.suspended);
  await updateDoc(doc(db, 'users', targetUid), {
    isSuspended: suspended,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `users/${targetUid}`));

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username),
    action: suspended ? 'user_suspend' : 'user_unsuspend',
    targetType: 'user',
    targetId: targetUid,
    details: `${suspended ? 'Suspended' : 'Restored'} user ${targetUid}`,
  });

  return { ok: true };
}

export async function adminResolveReport(id: string, body: unknown) {
  const adminRow = await assertAdmin();
  const parsed = resolveReportSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(parsed.error.issues[0]?.message || 'Invalid report status', 400);
  }
  const { status, resolutionAction, resolutionNote, bulkForTarget } = parsed.data;
  const repRef = doc(db, 'reports', id);
  const repSnap = await getDoc(repRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `reports/${id}`),
  );
  if (!repSnap.exists()) {
    throw new FirestoreApiError('Report not found', 404);
  }
  const repData = repSnap.data();
  const reportsToUpdate: Array<{ id: string }> = [{ id }];

  if (bulkForTarget && (status === 'resolved' || status === 'dismissed')) {
    const siblingSnap = await getDocs(
      query(
        collection(db, 'reports'),
        where('targetType', '==', repData.targetType),
        where('targetId', '==', repData.targetId),
      ),
    ).catch(() => null);
    if (siblingSnap) {
      siblingSnap.forEach((docSnap) => {
        const sData = docSnap.data();
        if (docSnap.id !== id && (sData.status === 'open' || sData.status === 'in_review')) {
          reportsToUpdate.push({ id: docSnap.id });
        }
      });
    }
  }

  const batch = writeBatch(db);
  const resolvedStamp = status === 'resolved' || status === 'dismissed' ? serverTimestamp() : null;
  for (const item of reportsToUpdate) {
    batch.update(doc(db, 'reports', item.id), {
      status,
      resolvedBy: adminRow.uid,
      resolvedByUsername: String(adminRow.username),
      resolutionAction: status === 'resolved' ? resolutionAction : 'none',
      resolutionNote: resolutionNote || '',
      resolvedAt: resolvedStamp,
      updatedAt: serverTimestamp(),
    });
  }

  let appliedContentMod = '';
  if (status === 'resolved' && resolutionAction !== 'none') {
    if (repData.targetType === 'post') {
      const pRef = doc(db, 'posts', String(repData.targetId));
      const pSnap = await getDoc(pRef).catch(() => null);
      if (pSnap?.exists()) {
        const pData = pSnap.data();
        if (resolutionAction === 'content_removed') {
          batch.update(pRef, { approvalStatus: 'removed', updatedAt: serverTimestamp() });
          appliedContentMod = 'removed post from feed';
        } else if (resolutionAction === 'content_deleted') {
          batch.update(pRef, { isDeleted: true, updatedAt: serverTimestamp() });
          appliedContentMod = 'deleted post';
        } else if (resolutionAction === 'thread_locked') {
          batch.update(pRef, { isLocked: true, updatedAt: serverTimestamp() });
          appliedContentMod = 'locked post comments';
        }
        if (
          (resolutionAction === 'content_removed' || resolutionAction === 'content_deleted') &&
          pData.approvalStatus === 'approved' &&
          pData.communitySlug
        ) {
          const cRef = doc(db, 'communities', String(pData.communitySlug));
          const cSnap = await getDoc(cRef).catch(() => null);
          if (cSnap?.exists()) {
            batch.update(cRef, {
              postCount: Math.max(0, Number(cSnap.data().postCount || 1) - 1),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
    } else if (
      repData.targetType === 'comment' &&
      (resolutionAction === 'content_removed' || resolutionAction === 'content_deleted')
    ) {
      const cRef = doc(db, 'comments', String(repData.targetId));
      const cSnap = await getDoc(cRef).catch(() => null);
      if (cSnap?.exists()) {
        batch.update(cRef, { isDeleted: true, body: '[Removed by moderator]', updatedAt: serverTimestamp() });
        appliedContentMod = 'removed comment';
      }
    }
  }

  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, `reports/${id}`));

  const detailSuffix = [
    reportsToUpdate.length > 1 ? `(${reportsToUpdate.length} grouped reports)` : '',
    appliedContentMod ? `and ${appliedContentMod}` : '',
    resolutionNote ? `: ${resolutionNote}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  await writeModLog({
    communityId: repData.communityId ?? null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username),
    action: `report_${status}`,
    targetType: 'report',
    targetId: id,
    details: `Marked report ${id} as ${status}${detailSuffix ? ` ${detailSuffix}` : ''}`.slice(0, 400),
  });

  if (repData.reporterUid && repData.reporterUid !== adminRow.uid && (status === 'resolved' || status === 'dismissed')) {
    await createNotificationDoc({
      userUid: String(repData.reporterUid),
      type: 'mod',
      actorUid: adminRow.uid,
      actorUsername: String(adminRow.username),
      actorAvatarUrl: String(adminRow.avatarUrl || ''),
      title: `Report ${status}`,
      body: `Your report regarding a ${repData.targetType} has been ${status}.${resolutionNote ? ` Note: ${resolutionNote}` : ''}`.slice(0, 280),
      link: '/settings',
    }).catch(() => {});
  }

  return { ok: true, updatedCount: reportsToUpdate.length, appliedContentMod };
}

export async function adminUpdateUserModeration(targetUid: string, body: unknown) {
  const adminRow = await assertAdmin();
  if (targetUid === adminRow.uid) {
    throw new FirestoreApiError('You cannot apply strikes or post bans to yourself.', 400);
  }
  const payload = (body || {}) as {
    strikeDelta?: number;
    setStrikes?: number;
    banDurationHours?: number | null;
    postBanPermanent?: boolean;
    clearPostBan?: boolean;
    postBanReason?: string;
  };

  const targetRef = doc(db, 'users', targetUid);
  const targetSnap = await getDoc(targetRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${targetUid}`),
  );
  if (!targetSnap.exists()) throw new FirestoreApiError('User not found', 404);
  const targetData = targetSnap.data();

  const currentStrikes = Math.max(0, Number(targetData.policyStrikes || 0));
  let nextStrikes = currentStrikes;
  if (typeof payload.setStrikes === 'number' && Number.isFinite(payload.setStrikes)) {
    nextStrikes = Math.max(0, Math.min(99, Math.round(payload.setStrikes)));
  } else if (typeof payload.strikeDelta === 'number' && Number.isFinite(payload.strikeDelta)) {
    nextStrikes = Math.max(0, Math.min(99, currentStrikes + Math.round(payload.strikeDelta)));
  }

  const cleanReason = String(payload.postBanReason ?? targetData.postBanReason ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 300);

  const updates: Record<string, unknown> = {
    policyStrikes: nextStrikes,
    updatedAt: serverTimestamp(),
  };

  const logParts: string[] = [];
  if (nextStrikes !== currentStrikes) {
    logParts.push(`strikes ${currentStrikes} → ${nextStrikes}`);
    if (nextStrikes > currentStrikes) {
      updates.lastViolationAt = serverTimestamp();
    }
  }

  let notifTitle = 'Account moderation update';
  let notifBody = '';

  if (payload.clearPostBan) {
    updates.postBanPermanent = false;
    updates.postBanUntil = null;
    updates.postBanReason = '';
    logParts.push('cleared post ban');
    notifTitle = 'Posting restriction lifted';
    notifBody = 'Your posting privileges on Aqua Community have been restored by a moderator.';
  } else if (payload.postBanPermanent === true) {
    updates.postBanPermanent = true;
    updates.postBanUntil = null;
    updates.postBanReason = cleanReason || 'Repeated community guideline violations';
    updates.lastViolationAt = serverTimestamp();
    logParts.push('permanent post ban');
    notifTitle = 'Permanent posting restriction applied';
    notifBody = `Reason: ${updates.postBanReason}`;
  } else if (
    typeof payload.banDurationHours === 'number' &&
    Number.isFinite(payload.banDurationHours) &&
    payload.banDurationHours > 0
  ) {
    const hours = Math.min(24 * 365, Math.max(1, Math.round(payload.banDurationHours)));
    const untilDate = new Date(Date.now() + hours * 60 * 60 * 1000);
    updates.postBanPermanent = false;
    updates.postBanUntil = Timestamp.fromDate(untilDate);
    updates.postBanReason = cleanReason || 'Temporary restriction due to policy violation';
    updates.lastViolationAt = serverTimestamp();
    logParts.push(`${hours}h post ban`);
    notifTitle = `Temporary posting restriction (${hours}h)`;
    notifBody = `Reason: ${updates.postBanReason}`;
  } else if (nextStrikes > currentStrikes) {
    updates.postBanReason = cleanReason;
    notifTitle = `Policy strike recorded (${nextStrikes})`;
    notifBody = cleanReason
      ? `A moderator added a policy strike: ${cleanReason}`
      : 'A moderator recorded a policy strike on your account. Review the Community Guidelines.';
  } else if (nextStrikes < currentStrikes) {
    notifTitle = 'Policy strike updated';
    notifBody = `Your active policy strike count is now ${nextStrikes}.`;
  }

  await updateDoc(targetRef, updates).catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `users/${targetUid}`),
  );

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username),
    action: payload.clearPostBan
      ? 'user_ban_cleared'
      : payload.postBanPermanent
        ? 'user_perm_ban'
        : payload.banDurationHours
          ? 'user_temp_ban'
          : 'user_strikes_updated',
    targetType: 'user',
    targetId: targetUid,
    details: `Updated @${targetData.username || targetUid}: ${logParts.join(', ') || 'moderation metadata'}${cleanReason ? ` (${cleanReason})` : ''}`.slice(0, 400),
  });

  if (notifBody) {
    await createNotificationDoc({
      userUid: targetUid,
      type: 'mod',
      actorUid: adminRow.uid,
      actorUsername: String(adminRow.username),
      actorAvatarUrl: String(adminRow.avatarUrl || ''),
      title: notifTitle,
      body: notifBody,
      link: '/guidelines',
    }).catch(() => {});
  }

  return {
    ok: true,
    policyStrikes: nextStrikes,
    postBanPermanent: Boolean(updates.postBanPermanent ?? targetData.postBanPermanent),
    postBanUntil:
      updates.postBanUntil instanceof Timestamp
        ? updates.postBanUntil.toDate().toISOString()
        : updates.postBanUntil === null
          ? null
          : toIso(targetData.postBanUntil),
    postBanReason: String(updates.postBanReason ?? targetData.postBanReason ?? ''),
  };
}

export async function adminUpdateUserBadges(targetUid: string, body: unknown) {
  const adminRow = await assertAdmin();
  const payload = (body || {}) as {
    isVerifiedCreator?: boolean;
    verifiedCreatorLabel?: string;
    roleFlair?: string;
    grantBadgeId?: string;
    revokeBadgeId?: string;
  };

  const targetRef = doc(db, 'users', targetUid);
  const targetSnap = await getDoc(targetRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${targetUid}`),
  );
  if (!targetSnap.exists()) throw new FirestoreApiError('User not found', 404);
  const targetData = targetSnap.data();

  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const logParts: string[] = [];
  let notifMessage = '';

  if (typeof payload.isVerifiedCreator === 'boolean') {
    updates.isVerifiedCreator = payload.isVerifiedCreator;
    const label = payload.isVerifiedCreator
      ? String(payload.verifiedCreatorLabel ?? targetData.verifiedCreatorLabel ?? 'Verified Creator')
          .replace(/[\r\n\t]+/g, ' ')
          .trim()
          .slice(0, 32) || 'Verified Creator'
      : '';
    updates.verifiedCreatorLabel = label;
    logParts.push(
      payload.isVerifiedCreator
        ? `verified creator "${label}"`
        : 'revoked verified creator',
    );
    notifMessage = payload.isVerifiedCreator
      ? `You were granted the "${label}" Verified Creator badge!`
      : 'Your Verified Creator badge was updated by an administrator.';
  } else if (typeof payload.verifiedCreatorLabel === 'string') {
    const label = payload.verifiedCreatorLabel
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 32);
    updates.verifiedCreatorLabel = label;
    logParts.push(`creator label "${label}"`);
  }

  if (typeof payload.roleFlair === 'string') {
    const cleanFlair = payload.roleFlair
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 32);
    updates.roleFlair = cleanFlair;
    logParts.push(cleanFlair ? `role flair "${cleanFlair}"` : 'cleared role flair');
  }

  const currentAchievements: AchievementBadge[] = Array.isArray(targetData.achievements)
    ? targetData.achievements
    : [];
  let nextAchievements = [...currentAchievements];

  if (payload.grantBadgeId) {
    const def = ACHIEVEMENT_CATALOG.find((b) => b.id === payload.grantBadgeId);
    if (!def) throw new FirestoreApiError('Unknown achievement badge ID', 400);
    if (!nextAchievements.some((b) => b.id === def.id)) {
      if (nextAchievements.length >= 25) {
        throw new FirestoreApiError('User has reached the maximum limit of 25 badges.', 400);
      }
      nextAchievements.push({
        id: def.id,
        label: def.label,
        description: def.description,
        earnedAt: new Date().toISOString(),
      });
      updates.achievements = nextAchievements;
      logParts.push(`granted badge "${def.label}"`);
      notifMessage = `You earned the "${def.label}" badge from Aqua Community moderation!`;
    }
  }

  if (payload.revokeBadgeId) {
    const before = nextAchievements.length;
    nextAchievements = nextAchievements.filter((b) => b.id !== payload.revokeBadgeId);
    if (nextAchievements.length !== before) {
      updates.achievements = nextAchievements;
      logParts.push(`revoked badge "${payload.revokeBadgeId}"`);
    }
  }

  if (logParts.length === 0) {
    return { ok: true, achievements: nextAchievements };
  }

  await updateDoc(targetRef, updates).catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `users/${targetUid}`),
  );

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username),
    action: 'user_badges_updated',
    targetType: 'user',
    targetId: targetUid,
    details: `Updated @${targetData.username || targetUid}: ${logParts.join(', ')}`.slice(0, 400),
  });

  if (notifMessage) {
    await createNotificationDoc({
      userUid: targetUid,
      type: 'system',
      actorUid: adminRow.uid,
      actorUsername: String(adminRow.username),
      actorAvatarUrl: String(adminRow.avatarUrl || ''),
      title: 'Badge & Recognition Update',
      body: notifMessage,
      link: targetData.username ? `/u/${targetData.username}` : '/settings',
    }).catch(() => {});
  }

  return {
    ok: true,
    isVerifiedCreator: Boolean(updates.isVerifiedCreator ?? targetData.isVerifiedCreator),
    verifiedCreatorLabel: String(updates.verifiedCreatorLabel ?? targetData.verifiedCreatorLabel ?? ''),
    roleFlair: String(updates.roleFlair ?? targetData.roleFlair ?? ''),
    achievements: nextAchievements,
  };
}

export async function adminUpdateTicket(id: string, body: unknown) {
  const adminRow = await assertAdmin();
  const status = (body as any)?.status;
  if (status !== 'open' && status !== 'in_progress' && status !== 'resolved') {
    throw new FirestoreApiError('Invalid ticket status', 400);
  }
  await updateDoc(doc(db, 'supportTickets', id), {
    status,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `supportTickets/${id}`));

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username),
    action: `ticket_${status}`,
    targetType: 'support_ticket',
    targetId: id,
    details: `Updated ticket ${id} to ${status}`,
  });
  return { ok: true };
}

export async function adminCreateAnnouncement(body: unknown) {
  const adminRow = await assertAdmin();
  const { title, body: msgBody } = body as { title?: string; body?: string };
  if (!title?.trim() || title.trim().length < 2 || !msgBody?.trim() || msgBody.trim().length < 2) {
    throw new FirestoreApiError('Title and body must be at least 2 characters.', 400);
  }
  const id = newId('ann');
  await setDoc(doc(db, 'announcements', id), {
    id,
    authorUid: adminRow.uid,
    title: title.trim().slice(0, 120),
    body: msgBody.trim().slice(0, 500),
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.CREATE, `announcements/${id}`));

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username),
    action: 'announcement_create',
    targetType: 'announcement',
    targetId: id,
    details: `Published announcement "${title.trim().slice(0, 60)}"`,
  });
  return { id, ok: true };
}

export async function adminToggleAnnouncement(id: string, body: unknown) {
  await assertAdmin();
  const isActive = Boolean((body as any)?.isActive);
  await updateDoc(doc(db, 'announcements', id), {
    isActive,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `announcements/${id}`));
  return { ok: true };
}

export async function listAnnouncements(): Promise<{ announcements: AnnouncementItem[] }> {
  const q = query(
    collection(db, 'announcements'),
    where('isActive', '==', true),
    limit(15),
  );
  const snap = await getDocs(q).catch((e) =>
    handleFirestoreError(e, OperationType.LIST, 'announcements'),
  );
  const announcements: AnnouncementItem[] = snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        authorUid: String(data.authorUid || ''),
        title: String(data.title || ''),
        body: String(data.body || ''),
        isActive: Boolean(data.isActive),
        createdAt: toIso(data.createdAt),
      };
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { announcements };
}

export async function getPublicSystemMeFromFirestore() {
  const { user } = await getOrCreateCurrentUser();
  const ps = user.privacy.publicSystem || DEFAULT_PUBLIC_SYSTEM;
  return {
    settings: {
      uid: user.uid,
      username: user.username || '',
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || '',
      creatorFocus: ps.creatorFocus,
      publicHeadline: ps.publicHeadline || '',
      showInDirectory: ps.showInDirectory,
      showWatchlists: ps.showWatchlists,
      showMangaWorks: ps.showMangaWorks,
      showShowcaseProjects: ps.showShowcaseProjects,
      showReputation: ps.showReputation,
      allowSearchIndexing: ps.allowSearchIndexing,
      updatedAt: user.createdAt,
    },
  };
}

export async function listPublicDirectoryFromFirestore(params: URLSearchParams) {
  const focus = (params.get('focus') || '').trim();
  const qText = (params.get('q') || '').trim().toLowerCase();
  const usersSnap = await getDocs(
    query(collection(db, 'users'), where('isSuspended', '==', false), limit(80)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'users'));

  const creators = usersSnap.docs
    .map((d) => {
      const u = d.data();
      return {
        uid: String(u.uid || d.id),
        username: String(u.username || ''),
        displayName: String(u.displayName || 'Aqua Member'),
        avatarUrl: String(u.avatarUrl || ''),
        creatorFocus: 'member' as const,
        publicHeadline: String(u.bio || '').slice(0, 120),
        showInDirectory: true,
        showWatchlists: true,
        showMangaWorks: true,
        showShowcaseProjects: true,
        showReputation: true,
        allowSearchIndexing: true,
        updatedAt: toIso(u.updatedAt || u.createdAt),
        isAnonymous: Boolean(u.isAnonymous),
      };
    })
    .filter((c) => {
      if (c.isAnonymous || !c.username) return false;
      if (focus && focus !== 'all' && c.creatorFocus !== focus) return false;
      if (
        qText &&
        !c.username.toLowerCase().includes(qText) &&
        !c.displayName.toLowerCase().includes(qText) &&
        !c.publicHeadline.toLowerCase().includes(qText)
      ) {
        return false;
      }
      return true;
    })
    .map(({ isAnonymous: _anon, ...rest }) => rest)
    .slice(0, 50);

  return { creators };
}

export async function updatePublicSystemMeInFirestore(body: unknown) {
  const u = requireSignedInUser({ allowAnonymous: true });
  const raw = (body || {}) as Record<string, unknown>;
  const validFocus = ['member', 'developer', 'manga_artist', 'full_stack'].includes(
    String(raw.creatorFocus || ''),
  )
    ? (String(raw.creatorFocus) as PublicCreatorProfile['creatorFocus'])
    : 'member';

  const nextPublicSystem = {
    creatorFocus: validFocus,
    publicHeadline: String(raw.publicHeadline || '').trim().slice(0, 140),
    showInDirectory: raw.showInDirectory !== false,
    showWatchlists: raw.showWatchlists !== false,
    showMangaWorks: raw.showMangaWorks !== false,
    showShowcaseProjects: raw.showShowcaseProjects !== false,
    showReputation: raw.showReputation !== false,
    allowSearchIndexing: raw.allowSearchIndexing !== false,
  };

  const privRef = doc(db, 'usersPrivate', u.uid);
  const privSnap = await getDoc(privRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `usersPrivate/${u.uid}`),
  );
  const currentPrivacy = privSnap.exists() ? privSnap.data()?.privacy || {} : DEFAULT_PRIVACY;

  await updateDoc(privRef, {
    privacy: stripUndefined({
      ...DEFAULT_PRIVACY,
      ...currentPrivacy,
      publicSystem: nextPublicSystem,
    }),
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `usersPrivate/${u.uid}`));

  return getPublicSystemMeFromFirestore();
}

export async function getPublicUserFeedFromFirestore(uidOrUsername: string) {
  const data = await getUserProfileByUsername(uidOrUsername);
  const ps = data.profile.privacy.publicSystem || DEFAULT_PUBLIC_SYSTEM;
  let mangaWorks: MangaSeries[] = [];
  if (ps.showMangaWorks) {
    try {
      const mSnap = await getDocs(
        query(
          collection(db, 'mangaSeries'),
          where('authorUid', '==', data.profile.uid),
          where('status', 'in', ['Ongoing', 'Completed', 'Hiatus', 'One-Shot']),
        ),
      );
      mangaWorks = mSnap.docs.map((d) => mapMangaSeriesDoc(d.data()));
    } catch {
      mangaWorks = [];
    }
  }
  return {
    profile: {
      uid: data.profile.uid,
      username: data.profile.username || uidOrUsername,
      displayName: data.profile.displayName,
      avatarUrl: data.profile.avatarUrl || '',
      creatorFocus: ps.creatorFocus,
      publicHeadline: ps.publicHeadline || data.profile.bio || '',
      showInDirectory: ps.showInDirectory,
      showWatchlists: ps.showWatchlists,
      showMangaWorks: ps.showMangaWorks,
      showShowcaseProjects: ps.showShowcaseProjects,
      showReputation: ps.showReputation,
      allowSearchIndexing: ps.allowSearchIndexing,
      updatedAt: data.profile.createdAt,
    },
    mangaWorks,
    watchlists: ps.showWatchlists ? data.watchlists : [],
    projects: ps.showShowcaseProjects ? data.projects : [],
  };
}

// =========================================================================
// Admin Creator Verification
// =========================================================================

export async function adminVerifyCreator(targetUid: string, body: unknown) {
  const adminRow = await getCurrentUserPublicRow();
  if (!(await isCurrentUserAdmin())) {
    throw new FirestoreApiError('Admin privileges are required to verify creators.', 403);
  }
  const payload = (body || {}) as { verified?: boolean; label?: string };
  const verified = Boolean(payload.verified);
  const cleanLabel = verified
    ? String(payload.label || 'Verified Creator')
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, 32) || 'Verified Creator'
    : '';

  const targetRef = doc(db, 'users', targetUid);
  const targetSnap = await getDoc(targetRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${targetUid}`),
  );
  if (!targetSnap.exists()) throw new FirestoreApiError('User not found', 404);
  const targetData = targetSnap.data();

  await updateDoc(targetRef, {
    isVerifiedCreator: verified,
    verifiedCreatorLabel: cleanLabel,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `users/${targetUid}`));

  await writeModLog({
    communityId: null,
    actorUid: adminRow.uid,
    actorUsername: String(adminRow.username || 'admin'),
    action: verified ? 'creator_verified' : 'creator_unverified',
    targetType: 'user',
    targetId: targetUid,
    details: verified
      ? `Granted "${cleanLabel}" badge to @${targetData.username || targetUid}`
      : `Revoked Verified Creator badge from @${targetData.username || targetUid}`,
  });

  return { ok: true, isVerifiedCreator: verified, verifiedCreatorLabel: cleanLabel };
}

// =========================================================================
// Curated Collections (Firestore-backed)
// =========================================================================

function mapCollectionDoc(data: DocumentData, items?: UserCollectionItem[]): UserCollection {
  return {
    id: String(data.id),
    ownerUid: String(data.ownerUid),
    ownerUsername: String(data.ownerUsername || 'member'),
    ownerDisplayName: String(data.ownerDisplayName || 'Aqua Member'),
    ownerAvatarUrl: String(data.ownerAvatarUrl || ''),
    title: String(data.title || 'Untitled Collection'),
    description: String(data.description || ''),
    division:
      data.division === 'entertainment' || data.division === 'technology'
        ? (data.division as CollectionDivision)
        : 'all',
    visibility: data.visibility === 'private' ? 'private' : 'public',
    itemsCount: Number(data.itemsCount || 0),
    ...(items ? { items } : {}),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapCollectionItemDoc(data: DocumentData): UserCollectionItem {
  return {
    id: String(data.id),
    collectionId: String(data.collectionId),
    itemType: (['post', 'manga', 'project', 'link'].includes(String(data.itemType))
      ? data.itemType
      : 'link') as CollectionItemType,
    targetId: String(data.targetId || ''),
    title: String(data.title || ''),
    subtitle: String(data.subtitle || ''),
    url: String(data.url || ''),
    coverUrl: String(data.coverUrl || ''),
    note: String(data.note || ''),
    createdAt: toIso(data.createdAt),
  };
}

function isSafeCollectionItemUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function listCollections(params: URLSearchParams) {
  const viewerUid = auth.currentUser?.uid || null;
  const mine = params.get('mine') === '1';
  const ownerUidParam = (params.get('ownerUid') || '').trim();
  const division = (params.get('division') || 'all').trim();
  const qText = (params.get('q') || '').trim().toLowerCase();

  let snaps;
  if (mine) {
    const u = requireSignedInUser({ allowAnonymous: true });
    snaps = await getDocs(
      query(collection(db, 'collections'), where('ownerUid', '==', u.uid)),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'collections'));
  } else if (ownerUidParam && viewerUid && ownerUidParam === viewerUid) {
    snaps = await getDocs(
      query(collection(db, 'collections'), where('ownerUid', '==', ownerUidParam)),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'collections'));
  } else {
    snaps = await getDocs(
      query(collection(db, 'collections'), where('visibility', '==', 'public')),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'collections'));
  }

  let rows = snaps.docs.map((d) => mapCollectionDoc(d.data()));

  // Also include caller's own private collections when browsing general feed without owner filter
  if (!mine && !ownerUidParam && viewerUid) {
    const ownSnap = await getDocs(
      query(collection(db, 'collections'), where('ownerUid', '==', viewerUid)),
    ).catch(() => null);
    if (ownSnap) {
      const seen = new Set(rows.map((r) => r.id));
      for (const d of ownSnap.docs) {
        if (!seen.has(d.id)) {
          rows.push(mapCollectionDoc(d.data()));
        }
      }
    }
  }

  rows = rows
    .filter((c) => {
      if (ownerUidParam && c.ownerUid !== ownerUidParam) return false;
      if (division !== 'all' && c.division !== division) return false;
      if (
        qText &&
        !c.title.toLowerCase().includes(qText) &&
        !c.description.toLowerCase().includes(qText) &&
        !c.ownerUsername.toLowerCase().includes(qText)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 60);

  return { collections: rows };
}

export async function getCollectionDetail(collectionId: string) {
  const viewerUid = auth.currentUser?.uid || null;
  const colSnap = await getDoc(doc(db, 'collections', collectionId)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `collections/${collectionId}`),
  );
  if (!colSnap.exists()) throw new FirestoreApiError('Collection not found', 404);
  const colData = colSnap.data();

  const isOwner = Boolean(viewerUid && colData.ownerUid === viewerUid);
  if (colData.visibility === 'private' && !isOwner) {
    const isAdmin = viewerUid ? await isCurrentUserAdmin() : false;
    if (!isAdmin) {
      throw new FirestoreApiError('This collection is private.', 403);
    }
  }

  const itemSnap = await getDocs(
    isOwner
      ? query(collection(db, 'collectionItems'), where('ownerUid', '==', colData.ownerUid))
      : query(collection(db, 'collectionItems'), where('visibility', '==', 'public')),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'collectionItems'));

  const items = itemSnap.docs
    .map((d) => d.data())
    .filter((it) => String(it.collectionId) === collectionId)
    .map(mapCollectionItemDoc)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return { collection: mapCollectionDoc(colData, items) };
}

export async function createCollection(body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const raw = (body || {}) as Record<string, unknown>;
  const title = String(raw.title || '').trim();
  if (title.length < 2 || title.length > 100) {
    throw new FirestoreApiError('Collection title must be 2 to 100 characters.', 400);
  }
  const description = String(raw.description || '').trim().slice(0, 400);
  const division: CollectionDivision =
    raw.division === 'entertainment' || raw.division === 'technology' ? raw.division : 'all';
  const visibility: CollectionVisibility = raw.visibility === 'private' ? 'private' : 'public';
  const id = newId('col');

  const docData = {
    id,
    ownerUid: userRow.uid,
    ownerUsername: String(userRow.username || 'member'),
    ownerDisplayName: String(userRow.displayName || 'Aqua Member'),
    ownerAvatarUrl: String(userRow.avatarUrl || ''),
    title,
    description,
    division,
    visibility,
    itemsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'collections', id), docData).catch((e) =>
    handleFirestoreError(e, OperationType.CREATE, `collections/${id}`),
  );

  const fresh = await getDoc(doc(db, 'collections', id)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `collections/${id}`),
  );
  return { collection: mapCollectionDoc(fresh.data() || docData, []) };
}

export async function updateCollection(collectionId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const colRef = doc(db, 'collections', collectionId);
  const snap = await getDoc(colRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `collections/${collectionId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Collection not found', 404);
  const existing = snap.data();
  const isAdmin = await isCurrentUserAdmin();
  if (existing.ownerUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the collection owner can update it.', 403);
  }

  const raw = (body || {}) as Record<string, unknown>;
  const title = raw.title !== undefined ? String(raw.title).trim() : String(existing.title);
  if (title.length < 2 || title.length > 100) {
    throw new FirestoreApiError('Collection title must be 2 to 100 characters.', 400);
  }
  const description =
    raw.description !== undefined ? String(raw.description).trim().slice(0, 400) : String(existing.description || '');
  const division: CollectionDivision =
    raw.division === 'entertainment' || raw.division === 'technology' || raw.division === 'all'
      ? raw.division
      : (existing.division as CollectionDivision) || 'all';
  const visibility: CollectionVisibility =
    raw.visibility === 'private' || raw.visibility === 'public'
      ? raw.visibility
      : (existing.visibility as CollectionVisibility) || 'public';

  await updateDoc(colRef, {
    title,
    description,
    division,
    visibility,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.UPDATE, `collections/${collectionId}`));

  // Keep item visibility in sync if visibility changed
  if (visibility !== existing.visibility) {
    const itemsSnap = await getDocs(
      query(collection(db, 'collectionItems'), where('ownerUid', '==', String(existing.ownerUid))),
    ).catch(() => null);
    if (itemsSnap) {
      const batch = writeBatch(db);
      let count = 0;
      for (const d of itemsSnap.docs) {
        if (String(d.data().collectionId) === collectionId) {
          batch.update(d.ref, { visibility });
          count += 1;
        }
      }
      if (count > 0) await batch.commit().catch(() => {});
    }
  }

  const updated = await getDoc(colRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `collections/${collectionId}`),
  );
  return { collection: mapCollectionDoc(updated.data()!) };
}

export async function deleteCollection(collectionId: string) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const colRef = doc(db, 'collections', collectionId);
  const snap = await getDoc(colRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `collections/${collectionId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Collection not found', 404);
  const existing = snap.data();
  const isAdmin = await isCurrentUserAdmin();
  if (existing.ownerUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the collection owner can delete it.', 403);
  }

  const itemsSnap = await getDocs(
    query(collection(db, 'collectionItems'), where('ownerUid', '==', String(existing.ownerUid))),
  ).catch(() => null);
  const batch = writeBatch(db);
  batch.delete(colRef);
  if (itemsSnap) {
    for (const d of itemsSnap.docs) {
      if (String(d.data().collectionId) === collectionId) {
        batch.delete(d.ref);
      }
    }
  }
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.DELETE, `collections/${collectionId}`));
  return { deleted: true };
}

export async function addCollectionItem(collectionId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const colRef = doc(db, 'collections', collectionId);
  const colSnap = await getDoc(colRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `collections/${collectionId}`),
  );
  if (!colSnap.exists()) throw new FirestoreApiError('Collection not found', 404);
  const colData = colSnap.data();
  if (colData.ownerUid !== userRow.uid) {
    throw new FirestoreApiError('Only the collection owner can add items.', 403);
  }

  const raw = (body || {}) as Record<string, unknown>;
  const itemType: CollectionItemType = ['post', 'manga', 'project', 'link'].includes(
    String(raw.itemType),
  )
    ? (String(raw.itemType) as CollectionItemType)
    : 'link';
  const title = String(raw.title || '').trim().slice(0, 160);
  const url = String(raw.url || '').trim().slice(0, 600);
  if (!title) throw new FirestoreApiError('Item title is required.', 400);
  if (!isSafeCollectionItemUrl(url)) {
    throw new FirestoreApiError('Provide a valid http(s) URL or internal path.', 400);
  }

  const itemId = newId('cit');
  const itemDoc = {
    id: itemId,
    collectionId,
    ownerUid: userRow.uid,
    visibility: colData.visibility === 'private' ? 'private' : 'public',
    itemType,
    targetId: String(raw.targetId || '').trim().slice(0, 128),
    title,
    subtitle: String(raw.subtitle || '').trim().slice(0, 160),
    url,
    coverUrl: String(raw.coverUrl || '').trim().slice(0, 600),
    note: String(raw.note || '').trim().slice(0, 240),
    createdAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'collectionItems', itemId), itemDoc);
  batch.update(colRef, {
    itemsCount: Number(colData.itemsCount || 0) + 1,
    updatedAt: serverTimestamp(),
  });
  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.CREATE, `collectionItems/${itemId}`),
  );

  const [freshCol, freshItem] = await Promise.all([
    getDoc(colRef).catch(() => null),
    getDoc(doc(db, 'collectionItems', itemId)).catch(() => null),
  ]);

  return {
    item: mapCollectionItemDoc(freshItem?.data() || { ...itemDoc, createdAt: new Date().toISOString() }),
    collection: mapCollectionDoc(freshCol?.data() || { ...colData, itemsCount: Number(colData.itemsCount || 0) + 1 }),
  };
}

export async function removeCollectionItem(collectionId: string, itemId: string) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const colRef = doc(db, 'collections', collectionId);
  const itemRef = doc(db, 'collectionItems', itemId);
  const [colSnap, itemSnap] = await Promise.all([
    getDoc(colRef).catch((e) => handleFirestoreError(e, OperationType.GET, `collections/${collectionId}`)),
    getDoc(itemRef).catch((e) => handleFirestoreError(e, OperationType.GET, `collectionItems/${itemId}`)),
  ]);
  if (!colSnap.exists()) throw new FirestoreApiError('Collection not found', 404);
  if (!itemSnap.exists() || itemSnap.data().collectionId !== collectionId) {
    throw new FirestoreApiError('Collection item not found', 404);
  }
  const colData = colSnap.data();
  const isAdmin = await isCurrentUserAdmin();
  if (colData.ownerUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the collection owner can remove items.', 403);
  }

  const batch = writeBatch(db);
  batch.delete(itemRef);
  batch.update(colRef, {
    itemsCount: Math.max(0, Number(colData.itemsCount || 1) - 1),
    updatedAt: serverTimestamp(),
  });
  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.DELETE, `collectionItems/${itemId}`),
  );

  return { deleted: true };
}

// =========================================================================
// Manga & Read Hub (Firestore-backed)
// =========================================================================

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'series';
}

function mapMangaSeriesDoc(
  data: DocumentData,
  extra?: {
    isBookmarked?: boolean;
    lastChapterId?: string | null;
    lastPageIndex?: number;
    authorVerifiedCreator?: boolean;
  },
): MangaSeries {
  const authorUid = String(data.authorUid);
  return {
    id: String(data.id),
    slug: String(data.slug),
    authorUid,
    authorUsername: String(data.authorUsername || 'creator'),
    authorDisplayName: String(data.authorDisplayName || 'Creator'),
    authorAvatarUrl: String(data.authorAvatarUrl || ''),
    authorVerifiedCreator:
      extra?.authorVerifiedCreator ?? Boolean(VERIFIED_CREATOR_UIDS.has(authorUid)),
    title: String(data.title || 'Untitled Series'),
    alternativeTitles: Array.isArray(data.alternativeTitles) ? data.alternativeTitles.map(String) : [],
    format: (data.format || 'Manga') as MangaFormat,
    readingMode: (data.readingMode || 'vertical') as MangaReadingMode,
    status: (data.status || 'Ongoing') as MangaSeriesStatus,
    demographic: (data.demographic || 'None') as MangaDemographic,
    authorCredit: String(data.authorCredit || ''),
    artistCredit: String(data.artistCredit || ''),
    releaseSchedule: (data.releaseSchedule || 'Weekly') as MangaReleaseSchedule,
    publicationImprint: String(data.publicationImprint || ''),
    language: String(data.language || 'English'),
    licenseType: (data.licenseType || 'All Rights Reserved') as MangaLicenseType,
    genres: Array.isArray(data.genres) ? data.genres.map(String) : [],
    synopsis: String(data.synopsis || ''),
    coverUrl: String(data.coverUrl || ''),
    supportUrl: String(data.supportUrl || ''),
    isMature: Boolean(data.isMature),
    viewsCount: Number(data.viewsCount || 0),
    likesCount: Number(data.likesCount || 0),
    chaptersCount: Number(data.chaptersCount || 0),
    avgRating: Number(data.avgRating || 0),
    reviewsCount: Number(data.reviewsCount || 0),
    isBookmarked: extra?.isBookmarked ?? false,
    lastChapterId: extra?.lastChapterId ?? null,
    lastPageIndex: extra?.lastPageIndex ?? 0,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapMangaChapterDoc(data: DocumentData): MangaChapter {
  const pages = Array.isArray(data.pages) ? data.pages.map(String) : [];
  return {
    id: String(data.id),
    seriesId: String(data.seriesId),
    volumeNumber: data.volumeNumber !== undefined && data.volumeNumber !== null ? Number(data.volumeNumber) : null,
    chapterNumber: Number(data.chapterNumber || 1),
    title: String(data.title || ''),
    authorNote: String(data.authorNote || ''),
    publishStatus: (data.publishStatus || 'published') as MangaChapterPublishStatus,
    scheduledFor: toIsoOrNull(data.scheduledFor),
    pages,
    pageCount: Number(data.pageCount ?? pages.length),
    viewsCount: Number(data.viewsCount || 0),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapMangaReviewDoc(data: DocumentData): MangaSeriesReview {
  return {
    id: String(data.id),
    seriesId: String(data.seriesId),
    userUid: String(data.userUid),
    username: String(data.username || 'reader'),
    displayName: String(data.displayName || 'Aqua Reader'),
    avatarUrl: String(data.avatarUrl || ''),
    rating: Number(data.rating || 5),
    body: String(data.body || ''),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

function mapMangaChapterCommentDoc(data: DocumentData): MangaChapterComment {
  return {
    id: String(data.id),
    seriesId: String(data.seriesId),
    chapterId: String(data.chapterId),
    userUid: String(data.userUid),
    username: String(data.username || 'reader'),
    displayName: String(data.displayName || 'Aqua Reader'),
    avatarUrl: String(data.avatarUrl || ''),
    body: String(data.body || ''),
    createdAt: toIso(data.createdAt),
  };
}

const MANGA_ALLOWED_STATUSES: string[] = ['Ongoing', 'Completed', 'Hiatus', 'One-Shot'];

async function resolveMangaSeriesDoc(idOrSlug: string) {
  const directRef = doc(db, 'mangaSeries', idOrSlug);
  const directSnap = await getDoc(directRef).catch(() => null);
  if (directSnap && directSnap.exists()) return directSnap;

  const slugSnap = await getDocs(
    query(
      collection(db, 'mangaSeries'),
      where('slug', '==', idOrSlug.toLowerCase()),
      where('status', 'in', MANGA_ALLOWED_STATUSES),
      limit(1),
    ),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'mangaSeries'));
  if (!slugSnap.empty) return slugSnap.docs[0];
  throw new FirestoreApiError('Manga series not found', 404);
}

export async function listMangaSeries(params: URLSearchParams) {
  const viewerUid = auth.currentUser?.uid || null;
  const format = (params.get('format') || 'all').trim();
  const status = (params.get('status') || 'all').trim();
  const demographic = (params.get('demographic') || 'all').trim();
  const sort = (params.get('sort') || 'recent').trim();
  const qText = (params.get('q') || '').trim().toLowerCase();
  const authorUid = (params.get('authorUid') || '').trim();
  const bookmarkedOnly = params.get('bookmarked') === '1';

  const statusQuery = MANGA_ALLOWED_STATUSES.includes(status)
    ? query(collection(db, 'mangaSeries'), where('status', '==', status))
    : query(collection(db, 'mangaSeries'), where('status', 'in', MANGA_ALLOWED_STATUSES));

  const [seriesSnap, bmSnap, progSnap] = await Promise.all([
    getDocs(statusQuery).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'mangaSeries'),
    ),
    viewerUid
      ? getDocs(query(collection(db, 'mangaBookmarks'), where('uid', '==', viewerUid))).catch(() => null)
      : Promise.resolve(null),
    viewerUid
      ? getDocs(query(collection(db, 'mangaProgress'), where('uid', '==', viewerUid))).catch(() => null)
      : Promise.resolve(null),
  ]);

  const bmSet = new Set<string>((bmSnap?.docs || []).map((d) => String(d.data().seriesId)));
  const progMap = new Map<string, { lastChapterId: string | null; lastPageIndex: number }>();
  for (const d of progSnap?.docs || []) {
    const p = d.data();
    progMap.set(String(p.seriesId), {
      lastChapterId: p.chapterId ? String(p.chapterId) : null,
      lastPageIndex: Number(p.pageIndex || 0),
    });
  }

  let series = seriesSnap.docs
    .map((d) => {
      const data = d.data();
      const sid = String(data.id);
      const prog = progMap.get(sid);
      return mapMangaSeriesDoc(data, {
        isBookmarked: bmSet.has(sid),
        lastChapterId: prog?.lastChapterId ?? null,
        lastPageIndex: prog?.lastPageIndex ?? 0,
      });
    })
    .filter((s) => {
      if (format !== 'all' && s.format !== format) return false;
      if (status !== 'all' && s.status !== status) return false;
      if (demographic !== 'all' && (s.demographic || 'None') !== demographic) return false;
      if (authorUid && s.authorUid !== authorUid) return false;
      if (bookmarkedOnly && !s.isBookmarked) return false;
      if (qText) {
        const hay = [
          s.title,
          s.synopsis,
          s.authorUsername,
          s.authorDisplayName,
          s.authorCredit || '',
          s.artistCredit || '',
          ...(s.genres || []),
          ...(s.alternativeTitles || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(qText)) return false;
      }
      return true;
    });

  if (sort === 'popular') {
    series.sort((a, b) => b.viewsCount + b.likesCount * 5 - (a.viewsCount + a.likesCount * 5));
  } else if (sort === 'rating') {
    series.sort((a, b) => (b.avgRating || 0) - (a.avgRating || 0) || b.viewsCount - a.viewsCount);
  } else {
    series.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  return { series: series.slice(0, 80) };
}

export async function getMangaSchedule(): Promise<MangaScheduleResponse> {
  const viewerUid = auth.currentUser?.uid || null;
  const [seriesSnap, chSnap, bmSnap, progSnap] = await Promise.all([
    getDocs(
      query(collection(db, 'mangaSeries'), where('status', 'in', MANGA_ALLOWED_STATUSES)),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'mangaSeries')),
    getDocs(query(collection(db, 'mangaChapters'), where('publishStatus', '==', 'scheduled'))).catch(
      () => null,
    ),
    viewerUid
      ? getDocs(query(collection(db, 'mangaBookmarks'), where('uid', '==', viewerUid))).catch(() => null)
      : Promise.resolve(null),
    viewerUid
      ? getDocs(query(collection(db, 'mangaProgress'), where('uid', '==', viewerUid))).catch(() => null)
      : Promise.resolve(null),
  ]);

  const seriesMap = new Map<string, MangaSeries>();
  for (const d of seriesSnap?.docs || []) {
    const s = mapMangaSeriesDoc(d.data());
    seriesMap.set(s.id, s);
  }

  const ongoingSeries = Array.from(seriesMap.values())
    .filter((s) => s.status === 'Ongoing')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 12);

  const scheduledChapters = (chSnap?.docs || [])
    .map((d) => mapMangaChapterDoc(d.data()))
    .filter((ch) => ch.scheduledFor && seriesMap.has(ch.seriesId))
    .map((ch) => {
      const s = seriesMap.get(ch.seriesId)!;
      return {
        chapterId: ch.id,
        seriesId: s.id,
        seriesSlug: s.slug,
        seriesTitle: s.title,
        seriesCoverUrl: s.coverUrl,
        seriesFormat: s.format,
        chapterNumber: ch.chapterNumber,
        volumeNumber: ch.volumeNumber ?? null,
        title: ch.title,
        scheduledFor: ch.scheduledFor!,
        authorUsername: s.authorUsername,
      };
    })
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))
    .slice(0, 20);

  let readerProgress: MangaScheduleResponse['readerProgress'] = null;
  if (viewerUid) {
    const recentProgress = (progSnap?.docs || [])
      .map((d) => d.data())
      .filter((p) => seriesMap.has(String(p.seriesId)))
      .map((p) => {
        const s = seriesMap.get(String(p.seriesId))!;
        return {
          seriesId: s.id,
          seriesSlug: s.slug,
          seriesTitle: s.title,
          seriesCoverUrl: s.coverUrl,
          seriesFormat: s.format,
          lastChapterId: String(p.chapterId || ''),
          lastPageIndex: Number(p.pageIndex || 0),
          chaptersCount: s.chaptersCount,
          updatedAt: toIso(p.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 12);

    readerProgress = {
      bookmarkedCount: bmSnap?.size || 0,
      inProgressCount: progSnap?.size || 0,
      recentProgress,
    };
  }

  return { scheduledChapters, ongoingSeries, readerProgress };
}

export async function getMangaPublisherAnalytics(): Promise<{ analytics: MangaPublisherAnalytics }> {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const [seriesSnap, chSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'mangaSeries'),
        where('authorUid', '==', userRow.uid),
        where('status', 'in', MANGA_ALLOWED_STATUSES),
      ),
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'mangaSeries')),
    getDocs(query(collection(db, 'mangaChapters'), where('authorUid', '==', userRow.uid))).catch((e) =>
      handleFirestoreError(e, OperationType.LIST, 'mangaChapters'),
    ),
  ]);

  const seriesList = seriesSnap.docs.map((d) => mapMangaSeriesDoc(d.data()));
  const chaptersBySeries = new Map<string, MangaChapter[]>();
  for (const d of chSnap.docs) {
    const ch = mapMangaChapterDoc(d.data());
    const arr = chaptersBySeries.get(ch.seriesId) || [];
    arr.push(ch);
    chaptersBySeries.set(ch.seriesId, arr);
  }

  let totalChapters = 0;
  let publishedChapters = 0;
  let draftChapters = 0;
  let scheduledChapters = 0;
  let totalViews = 0;
  let totalBookmarks = 0;
  let totalReviews = 0;
  let weightedRating = 0;

  const seriesBreakdown = seriesList.map((s) => {
    const chs = chaptersBySeries.get(s.id) || [];
    const pubCount = chs.filter((c) => (c.publishStatus || 'published') === 'published').length;
    const draftCount = chs.filter((c) => c.publishStatus === 'draft').length;
    const schedCount = chs.filter((c) => c.publishStatus === 'scheduled').length;
    totalChapters += chs.length;
    publishedChapters += pubCount;
    draftChapters += draftCount;
    scheduledChapters += schedCount;
    totalViews += s.viewsCount;
    totalBookmarks += s.likesCount;
    totalReviews += s.reviewsCount || 0;
    weightedRating += (s.avgRating || 0) * (s.reviewsCount || 0);
    return {
      id: s.id,
      slug: s.slug,
      title: s.title,
      format: s.format,
      status: s.status,
      releaseSchedule: s.releaseSchedule || 'Weekly',
      publishedChapters: pubCount,
      draftChapters: draftCount,
      scheduledChapters: schedCount,
      viewsCount: s.viewsCount,
      likesCount: s.likesCount,
      avgRating: s.avgRating || 0,
      reviewsCount: s.reviewsCount || 0,
      updatedAt: s.updatedAt,
    };
  });

  return {
    analytics: {
      totalSeries: seriesList.length,
      totalChapters,
      publishedChapters,
      draftChapters,
      scheduledChapters,
      totalViews,
      totalBookmarks,
      avgRating: totalReviews > 0 ? Number((weightedRating / totalReviews).toFixed(2)) : 0,
      totalReviews,
      seriesBreakdown,
    },
  };
}

export async function getMangaDetail(idOrSlug: string) {
  const viewerUid = auth.currentUser?.uid || null;
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesData = seriesSnap.data();
  const seriesId = String(seriesData.id || seriesSnap.id);
  const isOwner = Boolean(viewerUid && seriesData.authorUid === viewerUid);

  const [pubChSnap, ownChSnap, reviewsSnap, bmSnap, progSnap, authorUserSnap] = await Promise.all([
    getDocs(query(collection(db, 'mangaChapters'), where('publishStatus', '==', 'published'))).catch(() => null),
    isOwner
      ? getDocs(query(collection(db, 'mangaChapters'), where('authorUid', '==', viewerUid))).catch(() => null)
      : Promise.resolve(null),
    getDocs(
      query(
        collection(db, 'mangaReviews'),
        where('seriesId', '==', seriesId),
        where('rating', '>=', 1),
        where('rating', '<=', 10),
      ),
    ).catch(() => null),
    viewerUid ? getDoc(doc(db, 'mangaBookmarks', `${seriesId}_${viewerUid}`)).catch(() => null) : Promise.resolve(null),
    viewerUid ? getDoc(doc(db, 'mangaProgress', `${seriesId}_${viewerUid}`)).catch(() => null) : Promise.resolve(null),
    getDoc(doc(db, 'users', String(seriesData.authorUid))).catch(() => null),
  ]);

  const chapterMap = new Map<string, MangaChapter>();
  for (const d of pubChSnap?.docs || []) {
    const ch = mapMangaChapterDoc(d.data());
    if (ch.seriesId === seriesId) chapterMap.set(ch.id, ch);
  }
  for (const d of ownChSnap?.docs || []) {
    const ch = mapMangaChapterDoc(d.data());
    if (ch.seriesId === seriesId) chapterMap.set(ch.id, ch);
  }

  const chapters = Array.from(chapterMap.values()).sort(
    (a, b) => a.chapterNumber - b.chapterNumber || a.createdAt.localeCompare(b.createdAt),
  );
  const reviews = (reviewsSnap?.docs || [])
    .map((d) => mapMangaReviewDoc(d.data()))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const authorVerifiedCreator = Boolean(
    authorUserSnap?.exists()
      ? authorUserSnap.data()?.isVerifiedCreator || VERIFIED_CREATOR_UIDS.has(String(seriesData.authorUid))
      : VERIFIED_CREATOR_UIDS.has(String(seriesData.authorUid)),
  );

  const series = mapMangaSeriesDoc(seriesData, {
    isBookmarked: Boolean(bmSnap?.exists()),
    lastChapterId: progSnap?.exists() ? String(progSnap.data()?.chapterId || '') || null : null,
    lastPageIndex: progSnap?.exists() ? Number(progSnap.data()?.pageIndex || 0) : 0,
    authorVerifiedCreator,
  });

  return { series, chapters, reviews };
}

export async function createMangaSeries(body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const raw = (body || {}) as Record<string, unknown>;
  const title = String(raw.title || '').trim();
  const synopsis = String(raw.synopsis || '').trim();
  if (title.length < 2 || title.length > 120) {
    throw new FirestoreApiError('Series title must be 2 to 120 characters.', 400);
  }
  if (synopsis.length < 10) {
    throw new FirestoreApiError('Synopsis must be at least 10 characters.', 400);
  }

  const id = newId('mng');
  const baseSlug = slugifyTitle(title);
  const existingSlugSnap = await getDocs(
    query(
      collection(db, 'mangaSeries'),
      where('slug', '==', baseSlug),
      where('status', 'in', MANGA_ALLOWED_STATUSES),
      limit(1),
    ),
  ).catch(() => null);
  const slug = existingSlugSnap && !existingSlugSnap.empty ? `${baseSlug}-${id.slice(-4)}` : baseSlug;

  const seriesDoc = {
    id,
    slug,
    authorUid: userRow.uid,
    authorUsername: String(userRow.username || 'creator'),
    authorDisplayName: String(userRow.displayName || 'Creator'),
    authorAvatarUrl: String(userRow.avatarUrl || ''),
    title,
    alternativeTitles: Array.isArray(raw.alternativeTitles)
      ? raw.alternativeTitles.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [],
    format: String(raw.format || 'Manga'),
    readingMode: String(raw.readingMode || 'vertical'),
    status: String(raw.status || 'Ongoing'),
    demographic: String(raw.demographic || 'None'),
    authorCredit: String(raw.authorCredit || '').trim().slice(0, 80),
    artistCredit: String(raw.artistCredit || '').trim().slice(0, 80),
    releaseSchedule: String(raw.releaseSchedule || 'Weekly'),
    publicationImprint: String(raw.publicationImprint || '').trim().slice(0, 80),
    language: String(raw.language || 'English').trim().slice(0, 40),
    licenseType: String(raw.licenseType || 'All Rights Reserved'),
    genres: Array.isArray(raw.genres)
      ? raw.genres.map((g) => String(g).trim()).filter(Boolean).slice(0, 10)
      : [],
    synopsis: synopsis.slice(0, 4000),
    coverUrl: String(raw.coverUrl || '').trim().slice(0, 600),
    supportUrl: (() => {
      const s = String(raw.supportUrl || '').trim().slice(0, 500);
      if (!s) return '';
      if (!isSafeHttpUrl(s)) throw new FirestoreApiError('Support URL must start with http:// or https://.', 400);
      return s;
    })(),
    isMature: Boolean(raw.isMature),
    viewsCount: 0,
    likesCount: 0,
    chaptersCount: 0,
    avgRating: 0,
    reviewsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'mangaSeries', id), seriesDoc).catch((e) =>
    handleFirestoreError(e, OperationType.CREATE, `mangaSeries/${id}`),
  );

  // Best-effort unlock Manga Debut achievement for the artist
  const nextAch = buildAchievements({
    existing: Array.isArray(userRow.achievements) ? userRow.achievements : [],
    reputation: Number(userRow.reputation || 0),
    postCount: Number(userRow.postCount || 0),
    followersCount: Number(userRow.followersCount || 0),
    mangaSeriesCount: 1,
  });
  void updateDoc(doc(db, 'users', userRow.uid), {
    achievements: nextAch,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  const fresh = await getDoc(doc(db, 'mangaSeries', id)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaSeries/${id}`),
  );
  return { series: mapMangaSeriesDoc(fresh.data() || seriesDoc) };
}

export async function updateMangaSeries(idOrSlug: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const snap = await resolveMangaSeriesDoc(idOrSlug);
  const existing = snap.data();
  const isAdmin = await isCurrentUserAdmin();
  if (existing.authorUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the series creator can edit this series.', 403);
  }

  const raw = (body || {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (raw.title !== undefined) {
    const t = String(raw.title).trim();
    if (t.length < 2 || t.length > 120) throw new FirestoreApiError('Invalid series title.', 400);
    patch.title = t;
  }
  if (raw.synopsis !== undefined) patch.synopsis = String(raw.synopsis).trim().slice(0, 4000);
  if (raw.format !== undefined) patch.format = String(raw.format);
  if (raw.readingMode !== undefined) patch.readingMode = String(raw.readingMode);
  if (raw.status !== undefined) patch.status = String(raw.status);
  if (raw.demographic !== undefined) patch.demographic = String(raw.demographic);
  if (raw.authorCredit !== undefined) patch.authorCredit = String(raw.authorCredit).trim().slice(0, 80);
  if (raw.artistCredit !== undefined) patch.artistCredit = String(raw.artistCredit).trim().slice(0, 80);
  if (raw.releaseSchedule !== undefined) patch.releaseSchedule = String(raw.releaseSchedule);
  if (raw.publicationImprint !== undefined) patch.publicationImprint = String(raw.publicationImprint).trim().slice(0, 80);
  if (raw.language !== undefined) patch.language = String(raw.language).trim().slice(0, 40);
  if (raw.licenseType !== undefined) patch.licenseType = String(raw.licenseType);
  if (raw.coverUrl !== undefined) patch.coverUrl = String(raw.coverUrl).trim().slice(0, 600);
  if (raw.supportUrl !== undefined) {
    const s = String(raw.supportUrl).trim().slice(0, 500);
    if (s && !isSafeHttpUrl(s)) throw new FirestoreApiError('Support URL must start with http:// or https://.', 400);
    patch.supportUrl = s;
  }
  if (raw.isMature !== undefined) patch.isMature = Boolean(raw.isMature);
  if (Array.isArray(raw.genres)) {
    patch.genres = raw.genres.map((g) => String(g).trim()).filter(Boolean).slice(0, 10);
  }
  if (Array.isArray(raw.alternativeTitles)) {
    patch.alternativeTitles = raw.alternativeTitles.map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
  }

  await updateDoc(snap.ref, patch).catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `mangaSeries/${snap.id}`),
  );
  const fresh = await getDoc(snap.ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaSeries/${snap.id}`),
  );
  return { series: mapMangaSeriesDoc(fresh.data()!) };
}

export async function deleteMangaSeries(idOrSlug: string) {
  const userRow = await getCurrentUserPublicRow();
  const snap = await resolveMangaSeriesDoc(idOrSlug);
  const existing = snap.data();
  const isAdmin = await isCurrentUserAdmin();
  if (existing.authorUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the series creator can delete this series.', 403);
  }

  const chSnap = await getDocs(
    query(collection(db, 'mangaChapters'), where('authorUid', '==', String(existing.authorUid))),
  ).catch(() => null);
  const batch = writeBatch(db);
  batch.delete(snap.ref);
  for (const d of chSnap?.docs || []) {
    if (String(d.data().seriesId) === String(existing.id || snap.id)) {
      batch.delete(d.ref);
    }
  }
  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.DELETE, `mangaSeries/${snap.id}`),
  );
  return { deleted: true };
}

export async function createMangaChapter(idOrSlug: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesData = seriesSnap.data();
  if (seriesData.authorUid !== userRow.uid) {
    const isAdmin = await isCurrentUserAdmin();
    if (!isAdmin) throw new FirestoreApiError('Only the series creator can upload chapters.', 403);
  }

  const raw = (body || {}) as Record<string, unknown>;
  const pages = Array.isArray(raw.pages) ? raw.pages.map((p) => String(p).trim()).filter(Boolean) : [];
  if (pages.length === 0) {
    throw new FirestoreApiError('At least one chapter page image is required.', 400);
  }
  const chapterNumber = Number(raw.chapterNumber || 1);
  const volumeNumber = raw.volumeNumber !== undefined && raw.volumeNumber !== null && raw.volumeNumber !== '' ? Number(raw.volumeNumber) : null;
  const publishStatus: MangaChapterPublishStatus =
    raw.publishStatus === 'draft' || raw.publishStatus === 'scheduled' ? raw.publishStatus : 'published';
  const chId = newId('chp');

  const chDoc = {
    id: chId,
    seriesId: String(seriesData.id || seriesSnap.id),
    authorUid: String(seriesData.authorUid),
    volumeNumber,
    chapterNumber,
    title: String(raw.title || `Chapter ${chapterNumber}`).trim().slice(0, 140),
    authorNote: String(raw.authorNote || '').trim().slice(0, 1000),
    publishStatus,
    scheduledFor: raw.scheduledFor ? String(raw.scheduledFor) : null,
    pages: pages.slice(0, 120),
    pageCount: Math.min(120, pages.length),
    viewsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'mangaChapters', chId), chDoc);
  batch.update(seriesSnap.ref, {
    chaptersCount: Number(seriesData.chaptersCount || 0) + (publishStatus === 'published' ? 1 : 0),
    updatedAt: serverTimestamp(),
  });
  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.CREATE, `mangaChapters/${chId}`),
  );

  // Best-effort unlock Manga Prolific / Serialized Creator badge
  if (seriesData.authorUid === userRow.uid) {
    getDocs(query(collection(db, 'mangaChapters'), where('authorUid', '==', userRow.uid)))
      .then((chSnap) => {
        const nextAch = buildAchievements({
          existing: Array.isArray(userRow.achievements) ? userRow.achievements : [],
          reputation: Number(userRow.reputation || 0),
          postCount: Number(userRow.postCount || 0),
          followersCount: Number(userRow.followersCount || 0),
          mangaSeriesCount: 1,
          mangaChaptersCount: chSnap.size,
        });
        return updateDoc(doc(db, 'users', userRow.uid), {
          achievements: nextAch,
          updatedAt: serverTimestamp(),
        });
      })
      .catch(() => {});
  }

  const fresh = await getDoc(doc(db, 'mangaChapters', chId)).catch(() => null);
  return { chapter: mapMangaChapterDoc(fresh?.data() || chDoc) };
}

export async function getMangaChapter(idOrSlug: string, chapterId: string) {
  const viewerUid = auth.currentUser?.uid || null;
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesData = seriesSnap.data();
  const chRef = doc(db, 'mangaChapters', chapterId);
  const chSnap = await getDoc(chRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaChapters/${chapterId}`),
  );
  if (!chSnap.exists() || String(chSnap.data().seriesId) !== String(seriesData.id || seriesSnap.id)) {
    throw new FirestoreApiError('Chapter not found', 404);
  }
  const chData = chSnap.data();
  if (chData.publishStatus !== 'published' && chData.authorUid !== viewerUid) {
    const isAdmin = viewerUid ? await isCurrentUserAdmin() : false;
    if (!isAdmin) throw new FirestoreApiError('This chapter is not published yet.', 403);
  }

  // Increment views best-effort
  const nextChViews = Number(chData.viewsCount || 0) + 1;
  const nextSeriesViews = Number(seriesData.viewsCount || 0) + 1;
  void updateDoc(chRef, { viewsCount: nextChViews, updatedAt: serverTimestamp() }).catch(() => {});
  void updateDoc(seriesSnap.ref, { viewsCount: nextSeriesViews, updatedAt: serverTimestamp() }).catch(() => {});

  return {
    series: mapMangaSeriesDoc(seriesData),
    chapter: mapMangaChapterDoc({ ...chData, viewsCount: nextChViews }),
  };
}

export async function updateMangaChapter(idOrSlug: string, chapterId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesData = seriesSnap.data();
  const chRef = doc(db, 'mangaChapters', chapterId);
  const chSnap = await getDoc(chRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaChapters/${chapterId}`),
  );
  if (!chSnap.exists()) throw new FirestoreApiError('Chapter not found', 404);
  const existing = chSnap.data();
  const isAdmin = await isCurrentUserAdmin();
  if (existing.authorUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the series creator can update chapters.', 403);
  }

  const raw = (body || {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (raw.title !== undefined) patch.title = String(raw.title).trim().slice(0, 140);
  if (raw.authorNote !== undefined) patch.authorNote = String(raw.authorNote).trim().slice(0, 1000);
  if (raw.chapterNumber !== undefined) patch.chapterNumber = Number(raw.chapterNumber);
  if (raw.volumeNumber !== undefined) {
    patch.volumeNumber = raw.volumeNumber === null || raw.volumeNumber === '' ? null : Number(raw.volumeNumber);
  }
  if (raw.publishStatus !== undefined) {
    patch.publishStatus =
      raw.publishStatus === 'draft' || raw.publishStatus === 'scheduled' ? raw.publishStatus : 'published';
  }
  if (raw.scheduledFor !== undefined) {
    patch.scheduledFor = raw.scheduledFor ? String(raw.scheduledFor) : null;
  }
  if (Array.isArray(raw.pages) && raw.pages.length > 0) {
    const cleanPages = raw.pages.map((p) => String(p).trim()).filter(Boolean).slice(0, 120);
    patch.pages = cleanPages;
    patch.pageCount = cleanPages.length;
  }

  const batch = writeBatch(db);
  batch.update(chRef, patch);
  if (patch.publishStatus && patch.publishStatus !== existing.publishStatus) {
    const delta =
      patch.publishStatus === 'published' && existing.publishStatus !== 'published'
        ? 1
        : patch.publishStatus !== 'published' && existing.publishStatus === 'published'
          ? -1
          : 0;
    if (delta !== 0) {
      batch.update(seriesSnap.ref, {
        chaptersCount: Math.max(0, Number(seriesData.chaptersCount || 0) + delta),
        updatedAt: serverTimestamp(),
      });
    }
  }
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.UPDATE, `mangaChapters/${chapterId}`));
  const fresh = await getDoc(chRef).catch(() => null);
  return { chapter: mapMangaChapterDoc(fresh?.data() || { ...existing, ...patch }) };
}

export async function deleteMangaChapter(idOrSlug: string, chapterId: string) {
  const userRow = await getCurrentUserPublicRow();
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesData = seriesSnap.data();
  const chRef = doc(db, 'mangaChapters', chapterId);
  const chSnap = await getDoc(chRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaChapters/${chapterId}`),
  );
  if (!chSnap.exists()) throw new FirestoreApiError('Chapter not found', 404);
  const existing = chSnap.data();
  const isAdmin = await isCurrentUserAdmin();
  if (existing.authorUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Only the series creator can delete chapters.', 403);
  }

  const batch = writeBatch(db);
  batch.delete(chRef);
  if ((existing.publishStatus || 'published') === 'published') {
    batch.update(seriesSnap.ref, {
      chaptersCount: Math.max(0, Number(seriesData.chaptersCount || 1) - 1),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit().catch((e) => handleFirestoreError(e, OperationType.DELETE, `mangaChapters/${chapterId}`));
  return { deleted: true };
}

async function recalculateMangaRating(seriesRef: ReturnType<typeof doc>, seriesId: string) {
  const revSnap = await getDocs(
    query(
      collection(db, 'mangaReviews'),
      where('seriesId', '==', seriesId),
      where('rating', '>=', 1),
      where('rating', '<=', 10),
    ),
  ).catch(() => null);
  if (!revSnap) return;
  const ratings = revSnap.docs.map((d) => Number(d.data().rating || 0)).filter((r) => r >= 1 && r <= 10);
  const reviewsCount = ratings.length;
  const avgRating =
    reviewsCount > 0 ? Number((ratings.reduce((a, b) => a + b, 0) / reviewsCount).toFixed(2)) : 0;
  await updateDoc(seriesRef, {
    reviewsCount,
    avgRating,
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

export async function upsertMangaReview(idOrSlug: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesId = String(seriesSnap.data().id || seriesSnap.id);
  const raw = (body || {}) as Record<string, unknown>;
  const rating = Math.min(10, Math.max(1, Math.round(Number(raw.rating || 5))));
  const reviewBody = String(raw.body || '').trim().slice(0, 2000);
  if (!reviewBody) throw new FirestoreApiError('Review text is required.', 400);

  const revId = `${seriesId}_${userRow.uid}`;
  const revRef = doc(db, 'mangaReviews', revId);
  const existing = await getDoc(revRef).catch(() => null);

  const revDoc = {
    id: revId,
    seriesId,
    userUid: userRow.uid,
    username: String(userRow.username || 'reader'),
    displayName: String(userRow.displayName || 'Aqua Reader'),
    avatarUrl: String(userRow.avatarUrl || ''),
    rating,
    body: reviewBody,
    createdAt: existing?.exists() ? existing.data()!.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(revRef, revDoc).catch((e) =>
    handleFirestoreError(e, OperationType.WRITE, `mangaReviews/${revId}`),
  );
  await recalculateMangaRating(seriesSnap.ref, seriesId);
  const fresh = await getDoc(revRef).catch(() => null);
  return { review: mapMangaReviewDoc(fresh?.data() || revDoc) };
}

export async function deleteMangaReview(idOrSlug: string, reviewId: string) {
  const userRow = await getCurrentUserPublicRow();
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesId = String(seriesSnap.data().id || seriesSnap.id);
  const revRef = doc(db, 'mangaReviews', reviewId);
  const revSnap = await getDoc(revRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaReviews/${reviewId}`),
  );
  if (!revSnap.exists()) throw new FirestoreApiError('Review not found', 404);
  const isAdmin = await isCurrentUserAdmin();
  if (revSnap.data().userUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Not allowed to delete this review.', 403);
  }
  await deleteDoc(revRef).catch((e) =>
    handleFirestoreError(e, OperationType.DELETE, `mangaReviews/${reviewId}`),
  );
  await recalculateMangaRating(seriesSnap.ref, seriesId);
  return { deleted: true };
}

export async function listMangaChapterComments(idOrSlug: string, chapterId: string) {
  await resolveMangaSeriesDoc(idOrSlug);
  const snap = await getDocs(
    query(collection(db, 'mangaChapterComments'), where('chapterId', '==', chapterId)),
  ).catch((e) => handleFirestoreError(e, OperationType.LIST, 'mangaChapterComments'));
  const comments = snap.docs
    .map((d) => mapMangaChapterCommentDoc(d.data()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { comments };
}

export async function createMangaChapterComment(idOrSlug: string, chapterId: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow();
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesId = String(seriesSnap.data().id || seriesSnap.id);
  const text = String((body as any)?.body || '').trim().slice(0, 2000);
  if (!text) throw new FirestoreApiError('Comment cannot be empty.', 400);

  const commentId = newId('mcc');
  const commentDoc = {
    id: commentId,
    seriesId,
    chapterId,
    userUid: userRow.uid,
    username: String(userRow.username || 'reader'),
    displayName: String(userRow.displayName || 'Aqua Reader'),
    avatarUrl: String(userRow.avatarUrl || ''),
    body: text,
    createdAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'mangaChapterComments', commentId), commentDoc).catch((e) =>
    handleFirestoreError(e, OperationType.CREATE, `mangaChapterComments/${commentId}`),
  );
  const fresh = await getDoc(doc(db, 'mangaChapterComments', commentId)).catch(() => null);
  return { comment: mapMangaChapterCommentDoc(fresh?.data() || commentDoc) };
}

export async function deleteMangaChapterComment(_idOrSlug: string, _chapterId: string, commentId: string) {
  const userRow = await getCurrentUserPublicRow();
  const ref = doc(db, 'mangaChapterComments', commentId);
  const snap = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaChapterComments/${commentId}`),
  );
  if (!snap.exists()) throw new FirestoreApiError('Comment not found', 404);
  const isAdmin = await isCurrentUserAdmin();
  if (snap.data().userUid !== userRow.uid && !isAdmin) {
    throw new FirestoreApiError('Not allowed to delete this comment.', 403);
  }
  await deleteDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.DELETE, `mangaChapterComments/${commentId}`),
  );
  return { deleted: true };
}

export async function toggleMangaBookmark(idOrSlug: string) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesData = seriesSnap.data();
  const seriesId = String(seriesData.id || seriesSnap.id);
  const bmId = `${seriesId}_${userRow.uid}`;
  const bmRef = doc(db, 'mangaBookmarks', bmId);
  const bmSnap = await getDoc(bmRef).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `mangaBookmarks/${bmId}`),
  );

  const batch = writeBatch(db);
  if (bmSnap.exists()) {
    const nextLikes = Math.max(0, Number(seriesData.likesCount || 1) - 1);
    batch.delete(bmRef);
    batch.update(seriesSnap.ref, { likesCount: nextLikes, updatedAt: serverTimestamp() });
    await batch.commit().catch((e) =>
      handleFirestoreError(e, OperationType.DELETE, `mangaBookmarks/${bmId}`),
    );
    return { bookmarked: false, likesCount: nextLikes };
  }

  const nextLikes = Number(seriesData.likesCount || 0) + 1;
  batch.set(bmRef, {
    id: bmId,
    seriesId,
    uid: userRow.uid,
    createdAt: serverTimestamp(),
  });
  batch.update(seriesSnap.ref, { likesCount: nextLikes, updatedAt: serverTimestamp() });
  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.CREATE, `mangaBookmarks/${bmId}`),
  );
  return { bookmarked: true, likesCount: nextLikes };
}

export async function saveMangaProgress(idOrSlug: string, body: unknown) {
  const userRow = await getCurrentUserPublicRow({ allowAnonymous: true });
  const seriesSnap = await resolveMangaSeriesDoc(idOrSlug);
  const seriesId = String(seriesSnap.data().id || seriesSnap.id);
  const raw = (body || {}) as { chapterId?: string; pageIndex?: number };
  const chapterId = String(raw.chapterId || '').trim();
  const pageIndex = Math.max(0, Math.round(Number(raw.pageIndex || 0)));
  if (!chapterId) throw new FirestoreApiError('chapterId is required.', 400);

  const progId = `${seriesId}_${userRow.uid}`;
  await setDoc(doc(db, 'mangaProgress', progId), {
    id: progId,
    seriesId,
    uid: userRow.uid,
    chapterId,
    pageIndex,
    updatedAt: serverTimestamp(),
  }).catch((e) => handleFirestoreError(e, OperationType.WRITE, `mangaProgress/${progId}`));

  return { ok: true, chapterId, pageIndex };
}

// =========================================================================
// Newsletter Subscriptions (Firestore-backed)
// =========================================================================

function mapNewsletterDoc(data: DocumentData): NewsletterSubscription {
  const topicsRaw = Array.isArray(data.topics) ? data.topics.map(String) : ['community', 'developer', 'manga'];
  const validTopics = topicsRaw.filter((t): t is NewsletterTopic =>
    t === 'community' || t === 'developer' || t === 'manga',
  );
  return {
    id: String(data.id),
    email: String(data.email),
    topics: validTopics.length > 0 ? validTopics : ['community'],
    frequency:
      data.frequency === 'daily' || data.frequency === 'releases' ? data.frequency : 'weekly',
    status: data.status === 'unsubscribed' ? 'unsubscribed' : 'active',
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function getNewsletterStatus(): Promise<{ subscription: NewsletterSubscription | null }> {
  const u = auth.currentUser;
  if (!u) return { subscription: null };
  const subId = `sub_${u.uid}`;
  const snap = await getDoc(doc(db, 'newsletterSubscriptions', subId)).catch(() => null);
  if (!snap || !snap.exists()) return { subscription: null };
  return { subscription: mapNewsletterDoc(snap.data()) };
}

export async function subscribeNewsletter(body: unknown) {
  const u = requireSignedInUser({ allowAnonymous: true });
  const raw = (body || {}) as { email?: string; topics?: unknown[]; frequency?: string };
  const email = String(raw.email || u.email || '').trim().toLowerCase().slice(0, 254);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new FirestoreApiError('Please enter a valid email address.', 400);
  }
  const topics = Array.isArray(raw.topics)
    ? raw.topics
        .map(String)
        .filter((t): t is NewsletterTopic => t === 'community' || t === 'developer' || t === 'manga')
    : (['community', 'developer', 'manga'] as NewsletterTopic[]);
  const frequency =
    raw.frequency === 'daily' || raw.frequency === 'releases' ? raw.frequency : 'weekly';

  const subId = `sub_${u.uid}`;
  const ref = doc(db, 'newsletterSubscriptions', subId);
  const existing = await getDoc(ref).catch(() => null);
  const reactivated = Boolean(existing?.exists() && existing.data()?.status === 'unsubscribed');

  const payload = {
    id: subId,
    uid: u.uid,
    email,
    topics: topics.length > 0 ? topics : ['community'],
    frequency,
    status: 'active',
    createdAt: existing?.exists() ? existing.data()!.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(ref, payload).catch((e) =>
    handleFirestoreError(e, OperationType.WRITE, `newsletterSubscriptions/${subId}`),
  );
  const fresh = await getDoc(ref).catch(() => null);
  return {
    subscription: mapNewsletterDoc(fresh?.data() || payload),
    reactivated,
  };
}

export async function unsubscribeNewsletter() {
  const u = requireSignedInUser({ allowAnonymous: true });
  const subId = `sub_${u.uid}`;
  const ref = doc(db, 'newsletterSubscriptions', subId);
  const existing = await getDoc(ref).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `newsletterSubscriptions/${subId}`),
  );
  if (!existing.exists()) {
    throw new FirestoreApiError('Subscription not found.', 404);
  }
  await updateDoc(ref, {
    status: 'unsubscribed',
    updatedAt: serverTimestamp(),
  }).catch((e) =>
    handleFirestoreError(e, OperationType.UPDATE, `newsletterSubscriptions/${subId}`),
  );
  const fresh = await getDoc(ref).catch(() => null);
  return {
    subscription: mapNewsletterDoc(fresh?.data() || { ...existing.data(), status: 'unsubscribed' }),
  };
}

// =========================================================================
// Daily Check-In Streak & Creator Bonus Rewards
// =========================================================================

function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function shiftUtcDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatUtcShortDay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).slice(0, 2);
}

function computeCheckInReward(
  nextStreak: number,
  isVerifiedCreator: boolean,
  isMangaCreator = false,
): {
  baseRewardRep: number;
  streakBonusRep: number;
  creatorBonusRep: number;
  totalRep: number;
} {
  const baseRewardRep = 5;
  let streakBonusRep = 0;
  if (nextStreak > 0 && nextStreak % 7 === 0) {
    streakBonusRep = 10;
  } else if (nextStreak >= 7) {
    streakBonusRep = 5;
  } else if (nextStreak >= 3) {
    streakBonusRep = 3;
  }
  const creatorBonusRep = (isVerifiedCreator ? 5 : 0) + (isMangaCreator ? 2 : 0);
  const totalRep = Math.min(20, baseRewardRep + streakBonusRep + creatorBonusRep);
  return {
    baseRewardRep,
    streakBonusRep,
    creatorBonusRep,
    totalRep,
  };
}

function buildDailyCheckInSummary(params: {
  uid: string;
  isVerifiedCreator: boolean;
  isMangaCreator?: boolean;
  data: DocumentData | null;
  todayKey: string;
}): DailyCheckInSummary {
  const yesterdayKey = shiftUtcDateKey(params.todayKey, -1);
  const rawLastDate = params.data?.lastCheckInDate ? String(params.data.lastCheckInDate) : null;
  const checkedInToday = rawLastDate === params.todayKey;
  const isStreakAlive = checkedInToday || rawLastDate === yesterdayKey;

  const storedStreak = Math.max(0, Number(params.data?.currentStreak || 0));
  const currentStreak = isStreakAlive ? storedStreak : 0;
  const longestStreak = Math.max(currentStreak, Number(params.data?.longestStreak || 0));
  const totalCheckIns = Math.max(0, Number(params.data?.totalCheckIns || 0));
  const totalBonusRep = Math.max(0, Number(params.data?.totalBonusRep || 0));
  const recentDates = Array.isArray(params.data?.recentDates)
    ? params.data!.recentDates.map(String)
    : [];

  const targetStreak = currentStreak + 1;
  const reward = computeCheckInReward(targetStreak, params.isVerifiedCreator, Boolean(params.isMangaCreator));
  const recentSet = new Set(recentDates);

  const weekDays: DailyCheckInDay[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const key = shiftUtcDateKey(params.todayKey, offset);
    weekDays.push({
      date: key,
      label: formatUtcShortDay(key),
      completed: recentSet.has(key),
      isToday: offset === 0,
    });
  }

  return {
    uid: params.uid,
    currentStreak,
    longestStreak,
    totalCheckIns,
    totalBonusRep,
    lastCheckInDate: rawLastDate,
    recentDates,
    checkedInToday,
    baseRewardRep: reward.baseRewardRep,
    streakBonusRep: reward.streakBonusRep,
    creatorBonusRep: reward.creatorBonusRep,
    nextRewardRep: reward.totalRep,
    weekDays,
  };
}

export async function getDailyCheckInStatus(): Promise<{ checkIn: DailyCheckInSummary }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const todayKey = getUtcDateKey();

  const [userSnap, checkInSnap, mangaSnap] = await Promise.all([
    getDoc(doc(db, 'users', u.uid)).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `users/${u.uid}`),
    ),
    getDoc(doc(db, 'dailyCheckIns', u.uid)).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `dailyCheckIns/${u.uid}`),
    ),
    getDocs(
      query(
        collection(db, 'mangaSeries'),
        where('authorUid', '==', u.uid),
        where('status', 'in', MANGA_ALLOWED_STATUSES),
        limit(1),
      ),
    ).catch(() => null),
  ]);

  const userData = userSnap.exists() ? userSnap.data() : {};
  const isVerifiedCreator =
    Boolean(userData?.isVerifiedCreator) || VERIFIED_CREATOR_UIDS.has(u.uid);
  const isMangaCreator = Boolean(mangaSnap && !mangaSnap.empty);

  return {
    checkIn: buildDailyCheckInSummary({
      uid: u.uid,
      isVerifiedCreator,
      isMangaCreator,
      data: checkInSnap.exists() ? checkInSnap.data() : null,
      todayKey,
    }),
  };
}

export async function claimDailyCheckIn(): Promise<{
  checkIn: DailyCheckInSummary;
  earnedRep: number;
  newReputation: number;
}> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const todayKey = getUtcDateKey();
  const yesterdayKey = shiftUtcDateKey(todayKey, -1);

  const userRef = doc(db, 'users', u.uid);
  const checkInRef = doc(db, 'dailyCheckIns', u.uid);

  const [userSnap, checkInSnap, mangaSnap] = await Promise.all([
    getDoc(userRef).catch((e) => handleFirestoreError(e, OperationType.GET, `users/${u.uid}`)),
    getDoc(checkInRef).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `dailyCheckIns/${u.uid}`),
    ),
    getDocs(
      query(
        collection(db, 'mangaSeries'),
        where('authorUid', '==', u.uid),
        where('status', 'in', MANGA_ALLOWED_STATUSES),
        limit(1),
      ),
    ).catch(() => null),
  ]);

  if (!userSnap.exists()) {
    throw new FirestoreApiError('Account profile not initialized.', 401);
  }
  const userData = userSnap.data();
  if (userData.isSuspended) {
    throw new FirestoreApiError('Your account is currently suspended.', 403);
  }

  const existing = checkInSnap.exists() ? checkInSnap.data() : null;
  if (existing && String(existing.lastCheckInDate) === todayKey) {
    throw new FirestoreApiError("You have already claimed today's daily check-in reward.", 409);
  }

  const prevStreak = Math.max(0, Number(existing?.currentStreak || 0));
  const continued = existing && String(existing.lastCheckInDate) === yesterdayKey;
  const nextStreak = continued ? prevStreak + 1 : 1;
  const longestStreak = Math.max(nextStreak, Number(existing?.longestStreak || 0));
  const totalCheckIns = Number(existing?.totalCheckIns || 0) + 1;

  const isVerifiedCreator =
    Boolean(userData.isVerifiedCreator) || VERIFIED_CREATOR_UIDS.has(u.uid);
  const isMangaCreator = Boolean(mangaSnap && !mangaSnap.empty);
  const reward = computeCheckInReward(nextStreak, isVerifiedCreator, isMangaCreator);

  const prevRecent = Array.isArray(existing?.recentDates)
    ? existing!.recentDates.map(String).filter((d) => d !== todayKey)
    : [];
  const recentDates = [...prevRecent, todayKey].slice(-7);
  const totalBonusRep = Number(existing?.totalBonusRep || 0) + reward.totalRep;

  const currentRep = Number(userData.reputation || 0);
  const newReputation = currentRep + reward.totalRep;
  const nextAchievements = buildAchievements({
    existing: Array.isArray(userData.achievements) ? userData.achievements : [],
    reputation: newReputation,
    postCount: Number(userData.postCount || 0),
    followersCount: Number(userData.followersCount || 0),
    streakDays: nextStreak,
    mangaSeriesCount: isMangaCreator ? 1 : 0,
  });

  const batch = writeBatch(db);
  if (!existing) {
    batch.set(checkInRef, {
      uid: u.uid,
      currentStreak: nextStreak,
      longestStreak,
      totalCheckIns,
      totalBonusRep,
      lastCheckInDate: todayKey,
      recentDates,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(checkInRef, {
      currentStreak: nextStreak,
      longestStreak,
      totalCheckIns,
      totalBonusRep,
      lastCheckInDate: todayKey,
      recentDates,
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(userRef, {
    reputation: newReputation,
    achievements: nextAchievements,
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.WRITE, `dailyCheckIns/${u.uid}`),
  );

  return {
    earnedRep: reward.totalRep,
    newReputation,
    checkIn: buildDailyCheckInSummary({
      uid: u.uid,
      isVerifiedCreator,
      isMangaCreator,
      data: {
        uid: u.uid,
        currentStreak: nextStreak,
        longestStreak,
        totalCheckIns,
        totalBonusRep,
        lastCheckInDate: todayKey,
        recentDates,
      },
      todayKey,
    }),
  };
}

// =========================================================================
// Seasonal Christmas Gift Crates & Holiday Cards
// =========================================================================

const CHRISTMAS_EVENT_YEAR = 2026;
const CHRISTMAS_GIFT_REP_BONUS = 12;

function mapChristmasGiftSummary(uid: string, data?: DocumentData | null): ChristmasGiftSummary {
  return {
    uid,
    year: Number(data?.year || CHRISTMAS_EVENT_YEAR),
    claimedGiftIds: Array.isArray(data?.claimedGiftIds) ? data!.claimedGiftIds.map(String) : [],
    giftsSentCount: Number(data?.giftsSentCount || 0),
    giftsReceivedCount: Number(data?.giftsReceivedCount || 0),
    totalGiftBonusRep: Number(data?.totalGiftBonusRep || 0),
    lastClaimedAt: toIsoOrNull(data?.updatedAt),
  };
}

export async function getChristmasGiftStatus(): Promise<{ gifts: ChristmasGiftSummary }> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const snap = await getDoc(doc(db, 'christmasGifts', u.uid)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `christmasGifts/${u.uid}`),
  );
  return {
    gifts: mapChristmasGiftSummary(u.uid, snap.exists() ? snap.data() : null),
  };
}

export async function claimChristmasGift(body: unknown): Promise<{
  gifts: ChristmasGiftSummary;
  earnedRep: number;
  newReputation: number;
}> {
  const u = requireSignedInUser({ allowAnonymous: true });
  const giftId = String((body as any)?.giftId || '');
  if (giftId !== 'holiday_badge' && giftId !== 'holiday_rep_boost') {
    throw new FirestoreApiError('Unknown holiday gift selection.', 400);
  }

  const userRef = doc(db, 'users', u.uid);
  const giftRef = doc(db, 'christmasGifts', u.uid);

  const [userSnap, giftSnap] = await Promise.all([
    getDoc(userRef).catch((e) => handleFirestoreError(e, OperationType.GET, `users/${u.uid}`)),
    getDoc(giftRef).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `christmasGifts/${u.uid}`),
    ),
  ]);

  if (!userSnap.exists()) {
    throw new FirestoreApiError('Account profile not initialized.', 401);
  }
  const userData = userSnap.data();
  if (userData.isSuspended) {
    throw new FirestoreApiError('Your account is currently suspended.', 403);
  }

  const existingGift = giftSnap.exists() ? giftSnap.data() : null;
  const claimed = Array.isArray(existingGift?.claimedGiftIds)
    ? existingGift!.claimedGiftIds.map(String)
    : [];
  if (claimed.includes(giftId)) {
    throw new FirestoreApiError('You have already unwrapped this holiday gift.', 409);
  }

  const nextClaimed = [...claimed, giftId].slice(0, 6);
  const prevRepBonus = Number(existingGift?.totalGiftBonusRep || 0);
  const earnedRep =
    giftId === 'holiday_rep_boost' && prevRepBonus === 0 ? CHRISTMAS_GIFT_REP_BONUS : 0;
  const nextTotalBonusRep = Math.min(15, prevRepBonus + earnedRep);

  const currentRep = Number(userData.reputation || 0);
  const newReputation = currentRep + earnedRep;

  const baseAchievements = buildAchievements({
    existing: Array.isArray(userData.achievements) ? userData.achievements : [],
    reputation: newReputation,
    postCount: Number(userData.postCount || 0),
    followersCount: Number(userData.followersCount || 0),
  });
  const achMap = new Map(baseAchievements.map((a) => [a.id, a]));
  if (giftId === 'holiday_badge' && !achMap.has('winter_cheer_2026')) {
    achMap.set('winter_cheer_2026', {
      id: 'winter_cheer_2026',
      label: 'Winter Cheer 2026',
      description: 'Unwrapped your 2026 Christmas Holiday Gift Crate on Aqua Community.',
      earnedAt: new Date().toISOString(),
    });
  }
  const nextAchievements = Array.from(achMap.values()).slice(0, 25);

  const batch = writeBatch(db);
  if (!existingGift) {
    batch.set(giftRef, {
      uid: u.uid,
      year: CHRISTMAS_EVENT_YEAR,
      claimedGiftIds: nextClaimed,
      giftsSentCount: 0,
      giftsReceivedCount: 0,
      totalGiftBonusRep: nextTotalBonusRep,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(giftRef, {
      claimedGiftIds: nextClaimed,
      totalGiftBonusRep: nextTotalBonusRep,
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(userRef, {
    reputation: newReputation,
    achievements: nextAchievements,
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.WRITE, `christmasGifts/${u.uid}`),
  );

  return {
    earnedRep,
    newReputation,
    gifts: mapChristmasGiftSummary(u.uid, {
      uid: u.uid,
      year: CHRISTMAS_EVENT_YEAR,
      claimedGiftIds: nextClaimed,
      giftsSentCount: Number(existingGift?.giftsSentCount || 0),
      giftsReceivedCount: Number(existingGift?.giftsReceivedCount || 0),
      totalGiftBonusRep: nextTotalBonusRep,
    }),
  };
}

export async function sendChristmasGiftCard(body: unknown): Promise<{
  gifts: ChristmasGiftSummary;
  recipientUsername: string;
}> {
  const senderRow = await getCurrentUserPublicRow();
  const parsed = sendChristmasCardSchema.safeParse(body);
  if (!parsed.success) {
    throw new FirestoreApiError(
      parsed.error.issues[0]?.message || 'Enter a recipient @username and holiday message.',
      400,
    );
  }

  const handleLower = parsed.data.recipientUsername.replace(/^@/, '').toLowerCase();
  const handleSnap = await getDoc(doc(db, 'usernames', handleLower)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `usernames/${handleLower}`),
  );
  if (!handleSnap.exists()) {
    throw new FirestoreApiError(`Member @${handleLower} was not found.`, 404);
  }
  const targetUid = String(handleSnap.data().uid || '');
  if (!targetUid) {
    throw new FirestoreApiError(`Member @${handleLower} was not found.`, 404);
  }
  if (targetUid === senderRow.uid) {
    throw new FirestoreApiError('Pick a community friend rather than yourself.', 400);
  }
  const targetUserSnap = await getDoc(doc(db, 'users', targetUid)).catch((e) =>
    handleFirestoreError(e, OperationType.GET, `users/${targetUid}`),
  );
  if (!targetUserSnap.exists() || targetUserSnap.data().isSuspended) {
    throw new FirestoreApiError(`Member @${handleLower} was not found.`, 404);
  }
  const targetUser = targetUserSnap.data();

  const themePrefix =
    parsed.data.cardTheme === 'starlight'
      ? '✨ Starlight Card'
      : parsed.data.cardTheme === 'cocoa'
        ? '☕ Cozy Cocoa Card'
        : '❄️ Snowfall Card';

  await createNotificationDoc({
    userUid: String(targetUser.uid),
    type: 'system',
    actorUid: senderRow.uid,
    actorUsername: String(senderRow.username),
    actorAvatarUrl: String(senderRow.avatarUrl || ''),
    title: `🎁 Holiday Gift Card from @${senderRow.username}`,
    body: `${themePrefix}: "${parsed.data.message}"`,
    link: `/u/${senderRow.username}`,
  });

  const userRef = doc(db, 'users', senderRow.uid);
  const giftRef = doc(db, 'christmasGifts', senderRow.uid);
  const [userSnap, giftSnap] = await Promise.all([
    getDoc(userRef).catch((e) => handleFirestoreError(e, OperationType.GET, `users/${senderRow.uid}`)),
    getDoc(giftRef).catch((e) =>
      handleFirestoreError(e, OperationType.GET, `christmasGifts/${senderRow.uid}`),
    ),
  ]);

  const userData = userSnap.exists() ? userSnap.data() : {};
  const existingGift = giftSnap.exists() ? giftSnap.data() : null;
  const prevClaimed = Array.isArray(existingGift?.claimedGiftIds)
    ? existingGift!.claimedGiftIds.map(String)
    : [];
  const nextClaimed = prevClaimed.includes('holiday_card_sent')
    ? prevClaimed
    : [...prevClaimed, 'holiday_card_sent'].slice(0, 6);
  const nextSentCount = Number(existingGift?.giftsSentCount || 0) + 1;

  const existingAch = Array.isArray(userData.achievements) ? [...userData.achievements] : [];
  if (!existingAch.some((a: any) => a?.id === 'holiday_patron_2026')) {
    existingAch.push({
      id: 'holiday_patron_2026',
      label: 'Secret Santa Spirit',
      description: 'Sent an Aqua Christmas Holiday Card to a community friend.',
      earnedAt: new Date().toISOString(),
    });
  }

  const batch = writeBatch(db);
  if (!existingGift) {
    batch.set(giftRef, {
      uid: senderRow.uid,
      year: CHRISTMAS_EVENT_YEAR,
      claimedGiftIds: nextClaimed,
      giftsSentCount: nextSentCount,
      giftsReceivedCount: 0,
      totalGiftBonusRep: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(giftRef, {
      claimedGiftIds: nextClaimed,
      giftsSentCount: nextSentCount,
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(userRef, {
    reputation: Number(userData.reputation || 0),
    achievements: existingAch.slice(0, 25),
    updatedAt: serverTimestamp(),
  });

  await batch.commit().catch((e) =>
    handleFirestoreError(e, OperationType.WRITE, `christmasGifts/${senderRow.uid}`),
  );

  return {
    recipientUsername: String(targetUser.username),
    gifts: mapChristmasGiftSummary(senderRow.uid, {
      uid: senderRow.uid,
      year: CHRISTMAS_EVENT_YEAR,
      claimedGiftIds: nextClaimed,
      giftsSentCount: nextSentCount,
      giftsReceivedCount: Number(existingGift?.giftsReceivedCount || 0),
      totalGiftBonusRep: Number(existingGift?.totalGiftBonusRep || 0),
    }),
  };
}



