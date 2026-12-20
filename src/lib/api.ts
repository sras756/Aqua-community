import {
  getDriveAccessToken,
  getFreshIdToken,
} from './firebase';
import {
  addCollectionItem,
  adminBroadcastNotification,
  adminCreateAnnouncement,
  adminModeratePost,
  adminPromoteAdminByIdentifier,
  adminResolveReport,
  adminSetUserAdminRole,
  adminSuspendUser,
  adminToggleAnnouncement,
  adminToggleCommunityArchive,
  adminUpdatePlatformConfig,
  adminUpdateTicket,
  adminUpdateUserBadges,
  adminUpdateUserModeration,
  adminVerifyCreator,
  castVote,
  claimChristmasGift,
  getAdminOverview,
  getPlatformConfig,
  claimDailyCheckIn,
  completeOnboarding,
  createCollection,
  createComment,
  createCommunity,
  createConversation,
  createMangaChapter,
  createMangaChapterComment,
  createMangaSeries,
  createPost,
  createProject,
  createReport,
  createSupportTicket,
  createWatchlistItem,
  deleteCollection,
  deleteComment,
  deleteCommunity,
  deleteMangaChapter,
  deleteMangaChapterComment,
  deleteMangaReview,
  deleteMangaSeries,
  deleteMessage,
  deleteOwnAccount,
  deletePost,
  deleteProject,
  deleteWatchlistItem,
  editMessage,
  FirestoreApiError,
  getChristmasGiftStatus,
  getCollectionDetail,
  getCommunityDetail,
  getCommunityManage,
  getDailyCheckInStatus,
  getExplore,
  getFeed,
  getLeaderboard,
  getMangaChapter,
  getMangaDetail,
  getMangaPublisherAnalytics,
  getMangaSchedule,
  getNewsletterStatus,
  getOrCreateCurrentUser,
  getPlatformStats,
  getPostDetail,
  getPublicSystemMeFromFirestore,
  getPublicUserFeedFromFirestore,
  getSemanticSearchCorpus,
  getUserConnections,
  getUserProfileByUsername,
  joinCommunity,
  leaveCommunity,
  leaveConversation,
  listAnnouncements,
  listBookmarks,
  listCollections,
  listCommunities,
  listConversations,
  listMangaChapterComments,
  listMangaSeries,
  listMessages,
  listMyReports,
  listMyWatchlists,
  listNotifications,
  listProjects,
  listPublicDirectoryFromFirestore,
  markAllNotificationsRead,
  markConversationUnread,
  markNotificationRead,
  moderateCommunityMember,
  moderateCommunityPost,
  pinConversationMessage,
  reactPost,
  removeCollectionItem,
  resolveCommunityReport,
  saveMangaProgress,
  searchUsers,
  sendChristmasGiftCard,
  sendMessage,
  setPinnedProfilePost,
  subscribeNewsletter,
  toggleBlock,
  toggleBookmark,
  toggleConversationMute,
  toggleFollow,
  toggleMangaBookmark,
  toggleMessageReaction,
  unifiedSearch,
  unsubscribeNewsletter,
  verifyUserAge,
  updateCollection,
  updateComment,
  updateCommunity,
  updateMangaChapter,
  updateMangaSeries,
  updatePost,
  updateProject,
  updatePublicSystemMeInFirestore,
  updateUserSettings,
  updateUserTheme,
  updateWatchlistItem,
  upsertMangaReview,
  votePoll,
} from './firestoreDb';
import {
  fallbackAiCodeReview,
  fallbackAiDraftAssist,
  fallbackAiThreadDigest,
  fallbackConnectorBrowse,
  fallbackConnectorSeries,
  fallbackConnectorsList,
  fallbackNewspaper,
  fallbackOsvQuery,
  fallbackPageSpeed,
  fallbackSemanticIndex,
  fallbackSemanticSearch,
  fallbackTrendingTopics,
} from './staticFallbacks';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function parseJsonBody(body: RequestInit['body']): unknown {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body;
}

async function dispatchFirestoreRoute(
  pathWithQuery: string,
  options: RequestInit,
): Promise<unknown | undefined> {
  const method = (options.method || 'GET').toUpperCase();
  const [rawPath, queryStr = ''] = pathWithQuery.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(queryStr);
  const body = parseJsonBody(options.body);

  // Auth & Settings
  if (path === '/api/auth/me' && method === 'GET') return getOrCreateCurrentUser();
  if (path === '/api/auth/onboarding' && method === 'POST') return completeOnboarding(body);
  if (path === '/api/settings' && method === 'PATCH') return updateUserSettings(body);
  if (path === '/api/settings/theme' && method === 'PATCH') return updateUserTheme(body);
  if (path === '/api/settings/age-verification' && method === 'POST') return verifyUserAge(body);
  if (path === '/api/settings/account' && method === 'DELETE') return deleteOwnAccount();
  if (path === '/api/check-in' && method === 'GET') return getDailyCheckInStatus();
  if (path === '/api/check-in' && method === 'POST') return claimDailyCheckIn();
  if (path === '/api/seasonal/christmas-gifts' && method === 'GET') return getChristmasGiftStatus();
  if (path === '/api/seasonal/christmas-gifts/claim' && method === 'POST') {
    return claimChristmasGift(body);
  }
  if (path === '/api/seasonal/christmas-gifts/send-card' && method === 'POST') {
    return sendChristmasGiftCard(body);
  }

  // Public Platform Config (Maintenance Mode, Feature Freezes, Global Banner)
  if (path === '/api/platform-config' && method === 'GET') {
    return getPlatformConfig();
  }

  // Global Admin Moderation Console
  if (path === '/api/admin/overview' && method === 'GET') {
    return getAdminOverview();
  }
  if (path === '/api/admin/platform-config' && method === 'PATCH') {
    return adminUpdatePlatformConfig(body);
  }
  if (path === '/api/admin/admins/promote' && method === 'POST') {
    return adminPromoteAdminByIdentifier(body);
  }
  if (path === '/api/admin/broadcast' && method === 'POST') {
    return adminBroadcastNotification(body);
  }
  let m = path.match(/^\/api\/admin\/users\/([^/]+)\/verify-creator$/);
  if (m && method === 'POST') {
    return adminVerifyCreator(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/users\/([^/]+)\/admin-role$/);
  if (m && method === 'PATCH') {
    return adminSetUserAdminRole(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/users\/([^/]+)\/suspend$/);
  if (m && method === 'PATCH') {
    return adminSuspendUser(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/users\/([^/]+)\/moderation$/);
  if (m && method === 'PATCH') {
    return adminUpdateUserModeration(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/users\/([^/]+)\/badges$/);
  if (m && method === 'PATCH') {
    return adminUpdateUserBadges(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/posts\/([^/]+)\/moderate$/);
  if (m && method === 'PATCH') {
    return adminModeratePost(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/communities\/([^/]+)\/archive$/);
  if (m && method === 'PATCH') {
    return adminToggleCommunityArchive(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/reports\/([^/]+)$/);
  if (m && method === 'PATCH') {
    return adminResolveReport(decodeURIComponent(m[1]), body);
  }
  m = path.match(/^\/api\/admin\/tickets\/([^/]+)$/);
  if (m && method === 'PATCH') {
    return adminUpdateTicket(decodeURIComponent(m[1]), body);
  }
  if (path === '/api/admin/announcements' && method === 'POST') {
    return adminCreateAnnouncement(body);
  }
  m = path.match(/^\/api\/admin\/announcements\/([^/]+)$/);
  if (m && method === 'PATCH') {
    return adminToggleAnnouncement(decodeURIComponent(m[1]), body);
  }

  // Public System Profiles & Directory
  if (path === '/api/public-system/me' && method === 'GET') return getPublicSystemMeFromFirestore();
  if (path === '/api/public-system/me' && method === 'PATCH') return updatePublicSystemMeInFirestore(body);
  if (path === '/api/public-system/directory' && method === 'GET') {
    return listPublicDirectoryFromFirestore(params);
  }
  m = path.match(/^\/api\/public-system\/users\/([^/]+)$/);
  if (m && method === 'GET') return getPublicUserFeedFromFirestore(decodeURIComponent(m[1]));

  // Communities
  if (path === '/api/communities' && method === 'GET') return listCommunities(params);
  if (path === '/api/communities' && method === 'POST') return createCommunity(body);

  m = path.match(/^\/api\/communities\/([^/]+)$/);
  if (m && method === 'GET') return getCommunityDetail(decodeURIComponent(m[1]));
  if (m && method === 'PATCH') return updateCommunity(decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteCommunity(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/communities\/([^/]+)\/join$/);
  if (m && method === 'POST') return joinCommunity(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/communities\/([^/]+)\/leave$/);
  if (m && method === 'POST') return leaveCommunity(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/communities\/([^/]+)\/manage$/);
  if (m && method === 'GET') return getCommunityManage(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/communities\/([^/]+)\/mod\/posts\/([^/]+)$/);
  if (m && method === 'POST') {
    return moderateCommunityPost(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }

  m = path.match(/^\/api\/communities\/([^/]+)\/mod\/members\/([^/]+)$/);
  if (m && method === 'POST') {
    return moderateCommunityMember(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }

  m = path.match(/^\/api\/communities\/([^/]+)\/reports\/([^/]+)$/);
  if (m && method === 'POST') {
    return resolveCommunityReport(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }

  // Feed, Explore, Search, Platform Stats
  if (path === '/api/feed' && method === 'GET') return getFeed(params);
  if (path === '/api/explore' && method === 'GET') return getExplore(params);
  if (path === '/api/search' && method === 'GET') return unifiedSearch(params);
  if (path === '/api/search/corpus' && method === 'GET') return getSemanticSearchCorpus();
  if (path === '/api/platform-stats' && method === 'GET') return getPlatformStats();
  if (path === '/api/leaderboard' && method === 'GET') return getLeaderboard();
  if (path === '/api/announcements' && method === 'GET') return listAnnouncements();

  // Posts, Votes, Polls, Reactions, Bookmarks, Comments
  if (path === '/api/posts' && method === 'POST') return createPost(body);

  m = path.match(/^\/api\/posts\/([^/]+)$/);
  if (m && method === 'GET') return getPostDetail(decodeURIComponent(m[1]), params);
  if (m && method === 'PATCH') return updatePost(decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deletePost(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/posts\/([^/]+)\/poll-vote$/);
  if (m && method === 'POST') return votePoll(decodeURIComponent(m[1]), body);

  m = path.match(/^\/api\/posts\/([^/]+)\/react$/);
  if (m && method === 'POST') return reactPost(decodeURIComponent(m[1]), body);

  if (path === '/api/votes' && method === 'POST') return castVote(body);

  if (path === '/api/bookmarks' && method === 'GET') return listBookmarks();
  m = path.match(/^\/api\/bookmarks\/([^/]+)$/);
  if (m && method === 'POST') return toggleBookmark(decodeURIComponent(m[1]));

  if (path === '/api/comments' && method === 'POST') return createComment(body);
  m = path.match(/^\/api\/comments\/([^/]+)$/);
  if (m && method === 'PATCH') return updateComment(decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteComment(decodeURIComponent(m[1]));

  // Curated Collections
  if (path === '/api/collections' && method === 'GET') return listCollections(params);
  if (path === '/api/collections' && method === 'POST') return createCollection(body);
  m = path.match(/^\/api\/collections\/([^/]+)$/);
  if (m && method === 'GET') return getCollectionDetail(decodeURIComponent(m[1]));
  if (m && method === 'PATCH') return updateCollection(decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteCollection(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/collections\/([^/]+)\/items$/);
  if (m && method === 'POST') return addCollectionItem(decodeURIComponent(m[1]), body);

  m = path.match(/^\/api\/collections\/([^/]+)\/items\/([^/]+)$/);
  if (m && method === 'DELETE') {
    return removeCollectionItem(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }

  // Manga & Read Hub
  if (path === '/api/manga' && method === 'GET') return listMangaSeries(params);
  if (path === '/api/manga' && method === 'POST') return createMangaSeries(body);
  if (path === '/api/manga/schedule' && method === 'GET') return getMangaSchedule();
  if (path === '/api/manga/publisher/analytics' && method === 'GET') {
    return getMangaPublisherAnalytics();
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters\/([^/]+)\/comments$/);
  if (m && method === 'GET') {
    return listMangaChapterComments(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }
  if (m && method === 'POST') {
    return createMangaChapterComment(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters\/([^/]+)\/comments\/([^/]+)$/);
  if (m && method === 'DELETE') {
    return deleteMangaChapterComment(
      decodeURIComponent(m[1]),
      decodeURIComponent(m[2]),
      decodeURIComponent(m[3]),
    );
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters$/);
  if (m && method === 'POST') return createMangaChapter(decodeURIComponent(m[1]), body);

  m = path.match(/^\/api\/manga\/([^/]+)\/chapters\/([^/]+)$/);
  if (m && method === 'GET') {
    return getMangaChapter(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }
  if (m && method === 'PATCH') {
    return updateMangaChapter(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }
  if (m && method === 'DELETE') {
    return deleteMangaChapter(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/reviews$/);
  if (m && method === 'POST') return upsertMangaReview(decodeURIComponent(m[1]), body);

  m = path.match(/^\/api\/manga\/([^/]+)\/reviews\/([^/]+)$/);
  if (m && method === 'DELETE') {
    return deleteMangaReview(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }

  m = path.match(/^\/api\/manga\/([^/]+)\/bookmark$/);
  if (m && method === 'POST') return toggleMangaBookmark(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/manga\/([^/]+)\/progress$/);
  if (m && method === 'POST') return saveMangaProgress(decodeURIComponent(m[1]), body);

  m = path.match(/^\/api\/manga\/([^/]+)$/);
  if (m && method === 'GET') return getMangaDetail(decodeURIComponent(m[1]));
  if (m && method === 'PATCH') return updateMangaSeries(decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteMangaSeries(decodeURIComponent(m[1]));

  // Newsletter Subscriptions
  if (path === '/api/newsletter/status' && method === 'GET') return getNewsletterStatus();
  if (path === '/api/newsletter/subscribe' && method === 'POST') return subscribeNewsletter(body);
  if (path === '/api/newsletter/unsubscribe' && method === 'POST') return unsubscribeNewsletter();

  // Watchlists & Projects
  if (path === '/api/watchlists/mine' && method === 'GET') return listMyWatchlists();
  if (path === '/api/watchlists' && method === 'POST') return createWatchlistItem(body);
  m = path.match(/^\/api\/watchlists\/([^/]+)$/);
  if (m && method === 'PATCH') return updateWatchlistItem(decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteWatchlistItem(decodeURIComponent(m[1]));

  if (path === '/api/projects' && method === 'GET') return listProjects(params);
  if (path === '/api/projects' && method === 'POST') return createProject(body);
  m = path.match(/^\/api\/projects\/([^/]+)$/);
  if (m && method === 'PATCH') return updateProject(decodeURIComponent(m[1]), body);
  if (m && method === 'DELETE') return deleteProject(decodeURIComponent(m[1]));

  // Users, Follow, Block
  if (path === '/api/users/search' && method === 'GET') return searchUsers(params);
  if (path === '/api/users/me/pin-post' && method === 'POST') {
    return setPinnedProfilePost((body as any)?.postId || null);
  }
  m = path.match(/^\/api\/users\/([^/]+)\/connections$/);
  if (m && method === 'GET') {
    const connType = params.get('type') === 'following' ? 'following' : 'followers';
    return getUserConnections(decodeURIComponent(m[1]), connType);
  }
  m = path.match(/^\/api\/users\/([^/]+)\/follow$/);
  if (m && method === 'POST') return toggleFollow(decodeURIComponent(m[1]));
  m = path.match(/^\/api\/users\/([^/]+)\/block$/);
  if (m && method === 'POST') return toggleBlock(decodeURIComponent(m[1]));
  m = path.match(/^\/api\/users\/([^/]+)$/);
  if (m && method === 'GET') return getUserProfileByUsername(decodeURIComponent(m[1]));

  // Messaging
  if (path === '/api/conversations' && method === 'GET') return listConversations();
  if (path === '/api/conversations' && method === 'POST') return createConversation(body);

  m = path.match(/^\/api\/conversations\/([^/]+)\/messages$/);
  if (m && method === 'GET') return listMessages(decodeURIComponent(m[1]));
  if (m && method === 'POST') return sendMessage(decodeURIComponent(m[1]), body);

  m = path.match(/^\/api\/conversations\/([^/]+)\/messages\/([^/]+)\/react$/);
  if (m && method === 'POST') {
    return toggleMessageReaction(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }

  m = path.match(/^\/api\/conversations\/([^/]+)\/messages\/([^/]+)$/);
  if (m && method === 'PATCH') {
    return editMessage(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }
  if (m && method === 'DELETE') {
    return deleteMessage(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }

  m = path.match(/^\/api\/conversations\/([^/]+)\/pin$/);
  if (m && method === 'POST') return pinConversationMessage(decodeURIComponent(m[1]), body);

  m = path.match(/^\/api\/conversations\/([^/]+)\/mute$/);
  if (m && method === 'POST') return toggleConversationMute(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/conversations\/([^/]+)\/unread$/);
  if (m && method === 'POST') return markConversationUnread(decodeURIComponent(m[1]));

  m = path.match(/^\/api\/conversations\/([^/]+)\/leave$/);
  if (m && method === 'DELETE') return leaveConversation(decodeURIComponent(m[1]));

  // Notifications, Reports, Support Tickets
  if (path === '/api/notifications' && method === 'GET') return listNotifications();
  if (path === '/api/notifications/read-all' && method === 'POST') return markAllNotificationsRead();
  m = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (m && method === 'POST') return markNotificationRead(decodeURIComponent(m[1]));

  if (path === '/api/reports/mine' && method === 'GET') return listMyReports();
  if (path === '/api/reports' && method === 'POST') return createReport(body);
  if (path === '/api/support-tickets' && method === 'POST') return createSupportTicket(body);

  return undefined;
}

async function dispatchStaticHostFallback(
  pathWithQuery: string,
  options: RequestInit,
): Promise<unknown | undefined> {
  const method = (options.method || 'GET').toUpperCase();
  const [rawPath, queryStr = ''] = pathWithQuery.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(queryStr);
  const body = parseJsonBody(options.body);

  // Feed & Discovery widgets
  if (path === '/api/ai/trending-topics' && method === 'POST') return fallbackTrendingTopics(body);
  if (path === '/api/newspaper' && method === 'GET') return fallbackNewspaper(params);

  // Semantic Search & AI helpers
  if (path === '/api/ai/semantic-search' && method === 'POST') return fallbackSemanticSearch(body);
  if (path === '/api/ai/semantic-search/index' && method === 'POST') {
    return fallbackSemanticIndex(body);
  }
  if (path === '/api/ai/draft-assist' && method === 'POST') return fallbackAiDraftAssist(body);
  if (path === '/api/ai/thread-digest' && method === 'POST') return fallbackAiThreadDigest(body);
  if (path === '/api/ai/code-review' && method === 'POST') return fallbackAiCodeReview(body);

  // Google PageSpeed & OSV Security (CORS-compatible public Google APIs)
  if (path === '/api/dev-tools/pagespeed' && method === 'POST') return fallbackPageSpeed(body);
  if (path === '/api/dev-tools/osv' && method === 'POST') return fallbackOsvQuery(body);

  // Manga Website Connectors
  if (path === '/api/connectors' && method === 'GET') return fallbackConnectorsList();
  let m = path.match(/^\/api\/connectors\/([^/]+)\/browse$/);
  if (m && method === 'POST') return fallbackConnectorBrowse(decodeURIComponent(m[1]), body);
  m = path.match(/^\/api\/connectors\/([^/]+)\/series$/);
  if (m && method === 'POST') return fallbackConnectorSeries(decodeURIComponent(m[1]), body);

  // GitHub status probe on ShowcasePage (must not throw 404 on static hosting)
  if (path === '/api/github/status' && method === 'GET') {
    return { configured: false, connected: false, user: null, callbackUrl: '' };
  }
  if (path === '/api/github/repos' && method === 'GET') {
    return { repos: [] };
  }

  // Informative errors for server-only integrations when deployed on static hosting
  if (path === '/api/library/import/url') {
    throw new ApiError(
      'External URL scraping requires a running backend server. Use manual watchlist entry or CSV/JSON import.',
      501,
    );
  }
  if (path.startsWith('/api/github/')) {
    throw new ApiError(
      'GitHub OAuth integration requires a running backend server. Add project links manually in the Showcase form.',
      501,
    );
  }
  if (path.startsWith('/api/drive/')) {
    throw new ApiError(
      'Google Drive backup requires a running backend server. Your account data remains safely persisted in Cloud Firestore.',
      501,
    );
  }
  if (path.startsWith('/api/dev-tools/')) {
    throw new ApiError(
      'This server-side developer probe requires the Node.js backend; PageSpeed Insights and OSV Security work directly in browser mode.',
      501,
    );
  }
  if (path.startsWith('/api/admin/api-keys') || path.startsWith('/api/v1')) {
    throw new ApiError(
      'External API key management requires the Node.js backend server.',
      501,
    );
  }

  return undefined;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { requireDriveToken?: boolean } = {},
): Promise<T> {
  try {
    const handled = await dispatchFirestoreRoute(path, options);
    if (handled !== undefined) {
      return handled as T;
    }
  } catch (err: any) {
    if (err instanceof FirestoreApiError) {
      throw new ApiError(err.message, err.status);
    }
    throw new ApiError(err?.message || 'Firestore operation failed', 400);
  }

  const { requireDriveToken, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders || {});

  const idToken = await getFreshIdToken();
  if (idToken) {
    headers.set('Authorization', `Bearer ${idToken}`);
  }

  if (requireDriveToken) {
    const driveToken = getDriveAccessToken();
    if (!driveToken) {
      throw new ApiError(
        'Google Drive authorization required. Please sign in again to grant Drive access.',
        401,
      );
    }
    headers.set('X-Google-Access-Token', driveToken);
  }

  if (
    rest.body &&
    !(rest.body instanceof ArrayBuffer) &&
    !(rest.body instanceof Uint8Array) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response | null = null;
  try {
    res = await fetch(path, {
      ...rest,
      headers,
    });
  } catch {
    const fallback = await dispatchStaticHostFallback(path, options);
    if (fallback !== undefined) {
      return fallback as T;
    }
    throw new ApiError('Unable to reach server endpoint.', 503);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isSpaHtmlRewrite = contentType.includes('text/html');

  // Firebase Hosting & static hosts return 404, 405, or index.html (200 text/html) for /api/* routes
  if (res.status === 404 || res.status === 405 || isSpaHtmlRewrite) {
    const fallback = await dispatchStaticHostFallback(path, options);
    if (fallback !== undefined) {
      return fallback as T;
    }
  }

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const data = await res.json().catch(() => null);
      if (data?.error) errMsg = data.error;
    }
    throw new ApiError(errMsg, res.status);
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }

  const text = await res.text();
  if (!text.trim()) {
    return {} as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    const fallback = await dispatchStaticHostFallback(path, options);
    if (fallback !== undefined) {
      return fallback as T;
    }
    throw new ApiError('Unexpected non-JSON response from server.', 502);
  }
}

function inferMediaMimeType(file: File): string {
  const raw = String(file.type || '').split(';')[0].trim().toLowerCase();
  if (raw === 'image/jpg' || raw === 'image/pjpeg') return 'image/jpeg';
  if (raw) return raw;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  return '';
}

export async function uploadMediaFile(file: File): Promise<{
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  name: string;
}> {
  const idToken = await getFreshIdToken();
  if (!idToken) {
    throw new ApiError('Sign in to upload media.', 401);
  }
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
    throw new ApiError('File must be under 10 MB.', 400);
  }
  const mimeType = inferMediaMimeType(file);
  if (!mimeType) {
    throw new ApiError('Unsupported image format. Use JPEG, PNG, WebP, or GIF.', 400);
  }
  const buffer = await file.arrayBuffer();
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': mimeType,
      'X-File-Name': file.name,
    },
    body: buffer,
  });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.status === 404 || res.status === 405 || contentType.includes('text/html')) {
    throw new ApiError(
      'Direct media upload requires a running backend server; paste an image URL instead.',
      res.status || 404,
    );
  }
  const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok || !data) {
    throw new ApiError(data?.error || `Upload failed (${res.status})`, res.status);
  }
  return data;
}
