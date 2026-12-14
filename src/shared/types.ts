import type {
  DivisionId,
  PostDivision,
  PostType,
  ProjectStatus,
  ReactionType,
  ReportPriority,
  ReportResolutionAction,
  ReportStatus,
  WatchlistStatus,
} from './taxonomy.ts';

export type CreatorFocus = 'member' | 'developer' | 'manga_artist' | 'full_stack';

export interface PublicSystemSettings {
  creatorFocus: CreatorFocus;
  publicHeadline: string;
  showInDirectory: boolean;
  showWatchlists: boolean;
  showMangaWorks: boolean;
  showShowcaseProjects: boolean;
  showReputation: boolean;
  allowSearchIndexing: boolean;
}

export interface UserPrivacySettings {
  profileVisibility: 'public' | 'members_only';
  watchlistVisibility: 'public' | 'private';
  dmPermission: 'everyone' | 'followers' | 'mutuals' | 'nobody';
  showOnlineStatus: boolean;
  autoRevealSpoilers: boolean;
  publicSystem?: PublicSystemSettings;
}

export interface UserNotificationPrefs {
  replies: boolean;
  mentions: boolean;
  votes: boolean;
  follows: boolean;
  messages: boolean;
  moderation: boolean;
}

export interface UserSocialLinks {
  github?: string;
  website?: string;
  x?: string;
}

export interface AchievementBadge {
  id: string;
  label: string;
  description: string;
  earnedAt: string;
}

export interface UserProfile {
  uid: string;
  username: string | null;
  displayName: string;
  email?: string;
  emailVerified: boolean;
  isAnonymous?: boolean;
  bio: string;
  avatarUrl: string;
  coverUrl: string;
  reputation: number;
  role: 'user' | 'admin';
  isSuspended: boolean;
  followersCount: number;
  followingCount: number;
  joinedCommunitiesCount: number;
  postCount?: number;
  postBanUntil?: string | null;
  postBanPermanent?: boolean;
  postBanReason?: string;
  policyStrikes?: number;
  lastViolationAt?: string | null;
  isFollowing?: boolean;
  isBlocked?: boolean;
  privacy: UserPrivacySettings;
  notificationPrefs: UserNotificationPrefs;
  theme: 'light' | 'dark';
  socialLinks: UserSocialLinks;
  achievements: AchievementBadge[];
  pinnedPostId?: string | null;
  createdAt: string;
}

export interface CommunityRule {
  id: string;
  title: string;
  description: string;
}

export interface Community {
  id: string;
  slug: string;
  name: string;
  division: DivisionId;
  category: string;
  description: string;
  iconUrl: string;
  bannerUrl: string;
  welcomeMessage?: string;
  flairs?: string[];
  isArchived?: boolean;
  rules: CommunityRule[];
  visibility: 'public' | 'restricted' | 'private';
  joinPolicy: 'open' | 'approval_required';
  postApprovalRequired: boolean;
  allowedPostTypes: PostType[];
  ownerUid: string;
  memberCount: number;
  postCount: number;
  membershipRole?: 'member' | 'moderator' | 'owner' | null;
  membershipStatus?: 'active' | 'pending' | 'banned' | 'muted' | null;
  createdAt: string;
  updatedAt: string;
}

export interface DriveAttachment {
  fileId: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  sizeBytes?: number;
}

export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  siteName: string;
}

export interface CodeSnippetPayload {
  language: string;
  filename?: string;
  code: string;
}

export interface PollOption {
  id: string;
  label: string;
  votes: number;
}

export interface PollPayload {
  options: PollOption[];
  expiresAt: string;
  totalVotes: number;
  userVoteOptionId?: string | null;
}

export interface VibePromptPayload {
  goal: string;
  prompt: string;
  modelOrTool: string;
  tag: 'Prompt Share' | 'AI Debug' | 'Workflow' | 'Tool Review' | 'Tutorial';
  outcomeNotes: string;
  repoOrDemoUrl?: string;
}

export interface DevlogPayload {
  engine: string;
  projectId?: string;
  projectTitle?: string;
  playableUrl?: string;
  playtestRequested: boolean;
  milestone: string;
}

export interface Post {
  id: string;
  communityId: string;
  communitySlug: string;
  communityName: string;
  communityDivision: PostDivision;
  communityCategory: string;
  authorUid: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  postType: PostType;
  title: string;
  body: string;
  flair: string;
  isSpoiler: boolean;
  isPinned: boolean;
  isLocked: boolean;
  approvalStatus: 'approved' | 'pending' | 'removed';
  mediaUrls: string[];
  linkUrl?: string;
  linkPreview?: LinkPreview | null;
  codeSnippet?: CodeSnippetPayload | null;
  poll?: PollPayload | null;
  vibePrompt?: VibePromptPayload | null;
  devlog?: DevlogPayload | null;
  driveAttachment?: DriveAttachment | null;
  score: number;
  upvotes: number;
  downvotes: number;
  commentCount: number;
  reactions: Record<ReactionType, number>;
  userReaction?: ReactionType | null;
  userVote: -1 | 0 | 1;
  isBookmarked: boolean;
  isDeleted: boolean;
  postTier?: 'standard' | 'highlighted' | 'pinned';
  feePaidCents?: number;
  paymentTransactionId?: string;
  editedAt?: string | null;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  postId: string;
  communitySlug?: string;
  authorUid: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  parentId: string | null;
  rootCommentId: string | null;
  depth: number;
  body: string;
  score: number;
  userVote: -1 | 0 | 1;
  replyCount: number;
  isDeleted: boolean;
  editedAt?: string | null;
  createdAt: string;
}

export interface WatchlistEntry {
  id: string;
  userUid: string;
  mediaType: string;
  title: string;
  coverUrl: string;
  status: WatchlistStatus;
  progress: number;
  totalEpisodes: number | null;
  rating: number | null;
  notes: string;
  isFavourite: boolean;
  visibility: 'public' | 'private';
  updatedAt: string;
  createdAt: string;
}

export interface ShowcaseProject {
  id: string;
  ownerUid: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  communityId?: string | null;
  communitySlug?: string | null;
  title: string;
  tagline: string;
  description: string;
  techStack: string[];
  category: string;
  status: ProjectStatus;
  githubUrl: string;
  demoUrl: string;
  githubRepoFullName?: string | null;
  publishedSiteUrl?: string | null;
  sourceType?: 'manual' | 'github';
  screenshots: string[];
  driveAttachment?: DriveAttachment | null;
  score: number;
  userVote: -1 | 0 | 1;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationParticipant {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  role: 'member' | 'admin';
  lastReadAt: string | null;
  typingUntil: string | null;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  creatorUid: string;
  participants: ConversationParticipant[];
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderUid: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string;
  body: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  driveAttachment?: DriveAttachment | null;
  replyToId?: string | null;
  replyToPreview?: string | null;
  isDeleted: boolean;
  editedAt?: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userUid: string;
  type: 'reply' | 'mention' | 'vote' | 'follow' | 'mod' | 'message' | 'system';
  actorUid: string | null;
  actorUsername?: string | null;
  actorAvatarUrl?: string | null;
  title: string;
  body: string;
  link: string;
  isRead: boolean;
  createdAt: string;
}

export interface ReportItem {
  id: string;
  reporterUid: string;
  reporterUsername: string;
  targetType: 'post' | 'comment' | 'user' | 'community';
  targetId: string;
  communityId: string | null;
  reasonCategory?: string;
  reason: string;
  details: string;
  priority: ReportPriority;
  status: ReportStatus;
  targetTitle?: string;
  targetPreview?: string;
  targetAuthorUid?: string | null;
  targetAuthorUsername?: string | null;
  targetLink?: string;
  resolvedBy: string | null;
  resolvedByUsername?: string | null;
  resolutionAction?: ReportResolutionAction;
  resolutionNote?: string;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userUid: string | null;
  email: string;
  subject: string;
  category: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
}

export interface ModLogItem {
  id: string;
  communityId: string | null;
  actorUid: string;
  actorUsername: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface AnnouncementItem {
  id: string;
  authorUid: string;
  title: string;
  body: string;
  isActive: boolean;
  createdAt: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
}

export interface TrendingTopicItem {
  tag: string;
  keyword: string;
  summary: string;
  division: 'entertainment' | 'technology' | 'general';
  mentions: number;
}

export interface GitHubUserSummary {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  description: string;
  htmlUrl: string;
  homepage: string;
  hasPages: boolean;
  pagesUrl: string;
  defaultBranch: string;
  language: string;
  topics: string[];
  stars: number;
  updatedAt: string;
  isPrivate: boolean;
}

export interface NewspaperArticle {
  id: string;
  title: string;
  summary: string;
  url: string;
  sourceName: string;
  category: string;
  publishedAt: string;
  imageUrl: string | null;
}

export interface AiDraftAssistResult {
  titleSuggestions: string[];
  suggestedFlair: string;
  spoilerWarning: boolean;
  spoilerReason: string;
  clarityTips: string[];
  generatedAt: string;
}

export interface AiThreadDigestResult {
  summary: string;
  keyTakeaways: string[];
  mainViewpoints: string[];
  openQuestions: string[];
  analyzedComments: number;
  generatedAt: string;
}

export interface AiCodeReviewResult {
  overview: string;
  strengths: string[];
  improvements: string[];
  edgeCases: string[];
  generatedAt: string;
}

export interface SemanticSearchPostPayload {
  id: string;
  title: string;
  body: string;
  flair: string;
  postType: string;
  communitySlug: string;
  communityName: string;
  communityCategory: string;
  division: 'entertainment' | 'technology' | 'general';
  authorUsername: string;
  vibePromptSummary?: string;
  codeLanguage?: string;
  devlogSummary?: string;
  updatedAt: string;
}

export interface SemanticSearchCommunityPayload {
  id: string;
  slug: string;
  name: string;
  division: 'entertainment' | 'technology' | 'general';
  category: string;
  description: string;
  welcomeMessage: string;
  memberCount: number;
  postCount: number;
  updatedAt: string;
}

export interface SemanticSearchMatch {
  id: string;
  kind: 'post' | 'community';
  score: number;
  relevancePercent: number;
  matchedContext: string;
}

export interface SemanticSearchIndexStats {
  indexedPosts: number;
  indexedCommunities: number;
  newlyEmbedded: number;
  cacheHits: number;
  model: string;
  indexedAt: string;
}

export interface SemanticSearchResponse {
  query: string;
  posts: SemanticSearchMatch[];
  communities: SemanticSearchMatch[];
  indexStats: SemanticSearchIndexStats;
  generatedAt: string;
}

export interface LeaderboardContributor extends UserProfile {
  projectsCount: number;
}

export interface LeaderboardResponse {
  contributors: LeaderboardContributor[];
  communities: Community[];
  topProjects: ShowcaseProject[];
  summary: {
    totalMembers: number;
    totalCommunities: number;
    totalProjects: number;
  };
}

export type NewsletterTopic = 'community' | 'developer' | 'manga';

export interface NewsletterSubscription {
  id: string;
  email: string;
  topics: NewsletterTopic[];
  frequency: 'daily' | 'weekly' | 'releases';
  status: 'active' | 'unsubscribed';
  createdAt: string;
  updatedAt: string;
}

export type MangaFormat = 'Manga' | 'Manhwa' | 'Manhua' | 'Webtoon' | 'One-Shot';
export type MangaReadingMode = 'vertical' | 'rtl' | 'ltr';
export type MangaSeriesStatus = 'Ongoing' | 'Completed' | 'Hiatus';
export type MangaReleaseSchedule = 'Weekly' | 'Biweekly' | 'Monthly' | 'Irregular' | 'Completed';
export type MangaLicenseType = 'All Rights Reserved' | 'Aqua Exclusive' | 'CC-BY' | 'Open Indie';
export type MangaChapterPublishStatus = 'published' | 'draft' | 'scheduled';
export type MangaPricingType = 'free' | 'paid';
export type MangaDemographic = 'None' | 'Shounen' | 'Seinen' | 'Shoujo' | 'Josei' | 'Kodomo';

export interface MangaSeries {
  id: string;
  slug: string;
  authorUid: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string;
  title: string;
  alternativeTitles?: string[];
  format: MangaFormat;
  readingMode: MangaReadingMode;
  status: MangaSeriesStatus;
  demographic?: MangaDemographic;
  authorCredit?: string;
  artistCredit?: string;
  releaseSchedule?: MangaReleaseSchedule;
  publicationImprint?: string;
  language?: string;
  licenseType?: MangaLicenseType;
  pricingType: MangaPricingType;
  priceCents: number;
  currency: MangaCurrency;
  freePreviewChapters: number;
  hasUnlocked?: boolean;
  purchasesCount?: number;
  genres: string[];
  synopsis: string;
  coverUrl: string;
  isMature: boolean;
  viewsCount: number;
  likesCount: number;
  chaptersCount: number;
  avgRating?: number;
  reviewsCount?: number;
  isBookmarked?: boolean;
  lastChapterId?: string | null;
  lastPageIndex?: number;
  createdAt: string;
  updatedAt: string;
}

export interface MangaChapter {
  id: string;
  seriesId: string;
  volumeNumber?: number | null;
  chapterNumber: number;
  title: string;
  authorNote: string;
  publishStatus?: MangaChapterPublishStatus;
  scheduledFor?: string | null;
  isLocked?: boolean;
  pages: string[];
  pageCount: number;
  viewsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MangaSeriesReview {
  id: string;
  seriesId: string;
  userUid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  rating: number;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface MangaChapterComment {
  id: string;
  seriesId: string;
  chapterId: string;
  userUid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  body: string;
  createdAt: string;
}

export interface MangaPublisherAnalytics {
  totalSeries: number;
  totalChapters: number;
  publishedChapters: number;
  draftChapters: number;
  scheduledChapters: number;
  totalViews: number;
  totalBookmarks: number;
  avgRating: number;
  totalReviews: number;
  totalUnlocks: number;
  totalRevenueCents: number;
  seriesBreakdown: Array<{
    id: string;
    slug: string;
    title: string;
    format: MangaFormat;
    status: MangaSeriesStatus;
    releaseSchedule: string;
    pricingType: MangaPricingType;
    priceCents: number;
    currency: MangaCurrency;
    publishedChapters: number;
    draftChapters: number;
    scheduledChapters: number;
    viewsCount: number;
    likesCount: number;
    avgRating: number;
    reviewsCount: number;
    unlocksCount: number;
    revenueCents: number;
    updatedAt: string;
  }>;
}

export interface PublicCreatorProfile {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  creatorFocus: CreatorFocus;
  publicHeadline: string;
  showInDirectory: boolean;
  showWatchlists: boolean;
  showMangaWorks: boolean;
  showShowcaseProjects: boolean;
  showReputation: boolean;
  allowSearchIndexing: boolean;
  updatedAt: string;
}

export type AdPlacementDivision = 'all' | 'entertainment' | 'technology';
export type SponsoredAdStatus = 'active' | 'paused';

export interface SponsoredAdPost {
  id: string;
  ownerUid: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  sponsorName: string;
  title: string;
  body: string;
  mediaUrl: string;
  destinationUrl: string;
  ctaLabel: string;
  division: AdPlacementDivision;
  category: string;
  status: SponsoredAdStatus;
  campaignTier?: 'starter' | 'spotlight' | 'takeover';
  feePaidCents?: number;
  paymentTransactionId?: string;
  impressionsCount: number;
  clicksCount: number;
  likesCount: number;
  isLiked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type WalletPassCategory = 'creator' | 'member' | 'event';

export interface WalletPassRecord {
  id: string;
  ownerUid: string;
  issuerId: string;
  classId: string;
  objectId: string;
  passType: WalletPassCategory;
  cardTitle: string;
  header: string;
  subheader: string;
  barcodeValue: string;
  heroImageUrl: string;
  hexBackgroundColor: string;
  saveUrl: string;
  syncedToGoogle: boolean;
  state: 'ACTIVE' | 'COMPLETED' | 'EXPIRED';
  createdAt: string;
  updatedAt: string;
}

export interface WalletIssuerProfile {
  issuerId: string;
  organizationName: string;
  defaultAccentColor: string;
  defaultPassType: WalletPassCategory;
  updatedAt: string;
}

export interface WalletConfigStatus {
  serverConfigured: boolean;
  hasServiceAccount: boolean;
  issuerId: string;
  apiEndpoint: string;
  userConfig?: WalletIssuerProfile | null;
}

export interface WalletVerifyResult {
  ok: boolean;
  authMode: 'oauth' | 'service_account' | 'none';
  issuerId: string;
  message: string;
  details: string[];
}

export type MangaCurrency = 'USD' | 'INR' | 'EUR' | 'GBP' | 'JPY';
export type GooglePayEnvironment = 'TEST' | 'PRODUCTION';
export type GooglePayGateway =
  | 'example'
  | 'stripe'
  | 'adyen'
  | 'braintree'
  | 'square'
  | 'razorpay'
  | 'checkoutltd'
  | 'upi_direct';

export interface GooglePayMerchantConfig {
  enabled: boolean;
  environment: GooglePayEnvironment;
  merchantId: string;
  merchantName: string;
  gateway: GooglePayGateway;
  gatewayMerchantId: string;
  countryCode: string;
  upiEnabled?: boolean;
  upiVpa?: string;
  upiMerchantName?: string;
  updatedAt: string;
}

export type PaymentMethodType = 'card' | 'google_pay' | 'upi' | 'bank_account';

export interface PaymentMethodRecord {
  id: string;
  ownerUid: string;
  type: PaymentMethodType;
  label: string;
  brand: string;
  last4: string;
  upiId?: string;
  expMonth: number | null;
  expYear: number | null;
  billingName: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PaymentTransactionPurpose = 'sponsored_ad' | 'post_publish_fee' | 'manga_series_unlock';

export interface PaymentTransactionRecord {
  id: string;
  userUid: string;
  purpose: PaymentTransactionPurpose;
  tier: string;
  targetId: string;
  description: string;
  amountCents: number;
  currency: MangaCurrency;
  paymentMethodId: string;
  paymentType: PaymentMethodType;
  brand: string;
  last4: string;
  paymentReference: string;
  status: 'paid' | 'refunded';
  createdAt: string;
}

export interface CreatorEarningsCurrencyTotal {
  currency: MangaCurrency;
  grossCents: number;
  unlockCount: number;
}

export interface CreatorSeriesEarningItem {
  seriesId: string;
  slug: string;
  title: string;
  pricingType: 'free' | 'paid';
  priceCents: number;
  currency: MangaCurrency;
  unlocksCount: number;
  grossCents: number;
}

export interface CreatorUnlockReceiptItem {
  id: string;
  seriesId: string;
  seriesSlug: string;
  seriesTitle: string;
  amountCents: number;
  currency: MangaCurrency;
  paymentMethod: string;
  paymentReference: string;
  createdAt: string;
}

export interface CreatorEarningsSummary {
  totalUnlocks: number;
  paidSeriesCount: number;
  totalsByCurrency: CreatorEarningsCurrencyTotal[];
  seriesBreakdown: CreatorSeriesEarningItem[];
  recentUnlocks: CreatorUnlockReceiptItem[];
}

export type ExternalLibraryProvider =
  | 'anilist'
  | 'myanimelist'
  | 'mangadex'
  | 'mangafire'
  | 'opds'
  | 'rss'
  | 'json'
  | 'csv'
  | 'html'
  | 'webpage';

export interface ImportedLibraryItem {
  title: string;
  mediaType: string;
  status: WatchlistStatus;
  progress: number;
  totalEpisodes: number | null;
  rating: number | null;
  coverUrl: string;
  sourceUrl: string;
  notes: string;
}

export interface LibraryImportPreviewResult {
  provider: ExternalLibraryProvider;
  sourceLabel: string;
  sourceUrl: string;
  items: ImportedLibraryItem[];
  warnings?: string[];
}

export type MangaConnectorType =
  | 'mangafire'
  | 'mangadex'
  | 'anilist'
  | 'jikan'
  | 'opds'
  | 'rss'
  | 'html_directory';

export interface MangaWebsiteConnector {
  id: string;
  ownerUid: string | null;
  name: string;
  baseUrl: string;
  connectorType: MangaConnectorType;
  searchPathTemplate: string;
  catalogUrl: string;
  defaultMediaType: string;
  isBuiltIn: boolean;
  status: 'active' | 'disabled';
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorTitleItem {
  title: string;
  url: string;
  coverUrl: string;
  mediaType: string;
  latestChapter: string;
  latestChapterNumber: number | null;
  description: string;
  connectorId: string;
  connectorName: string;
}

export interface ConnectorChapterItem {
  label: string;
  chapterNumber: number | null;
  url: string;
  publishedAt?: string;
}

export interface ConnectorSeriesDetail {
  title: string;
  url: string;
  coverUrl: string;
  synopsis: string;
  mediaType: string;
  status: string;
  genres: string[];
  chapters: ConnectorChapterItem[];
}

export type CollectionItemType = 'post' | 'manga' | 'project' | 'link';
export type CollectionVisibility = 'public' | 'private';
export type CollectionDivision = 'all' | 'entertainment' | 'technology';

export interface UserCollectionItem {
  id: string;
  collectionId: string;
  itemType: CollectionItemType;
  targetId: string;
  title: string;
  subtitle: string;
  url: string;
  coverUrl: string;
  note: string;
  createdAt: string;
}

export interface UserCollection {
  id: string;
  ownerUid: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  title: string;
  description: string;
  division: CollectionDivision;
  visibility: CollectionVisibility;
  itemsCount: number;
  items?: UserCollectionItem[];
  createdAt: string;
  updatedAt: string;
}

export interface MangaScheduledChapterItem {
  chapterId: string;
  seriesId: string;
  seriesSlug: string;
  seriesTitle: string;
  seriesCoverUrl: string;
  seriesFormat: MangaFormat;
  chapterNumber: number;
  volumeNumber: number | null;
  title: string;
  scheduledFor: string;
  authorUsername: string;
}

export interface MangaScheduleResponse {
  scheduledChapters: MangaScheduledChapterItem[];
  ongoingSeries: MangaSeries[];
  readerProgress: {
    bookmarkedCount: number;
    inProgressCount: number;
    recentProgress: Array<{
      seriesId: string;
      seriesSlug: string;
      seriesTitle: string;
      seriesCoverUrl: string;
      seriesFormat: MangaFormat;
      lastChapterId: string;
      lastPageIndex: number;
      chaptersCount: number;
      updatedAt: string;
    }>;
  } | null;
}

