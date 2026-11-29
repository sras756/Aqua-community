import { getDriveAccessToken, getFreshIdToken } from './firebase';
import {
  adminCreateAnnouncement,
  adminResolveReport,
  adminSuspendUser,
  adminToggleAnnouncement,
  adminUpdateTicket,
  castVote,
  completeOnboarding,
  createComment,
  createCommunity,
  createConversation,
  createPost,
  createProject,
  createReport,
  createSupportTicket,
  createWatchlistItem,
  deleteComment,
  deleteCommunity,
  deleteMessage,
  deleteOwnAccount,
  deletePost,
  deleteProject,
  deleteWatchlistItem,
  editMessage,
  FirestoreApiError,
  getAdminOverview,
  getCommunityDetail,
  getCommunityManage,
  getExplore,
  getFeed,
  getOrCreateCurrentUser,
  getPlatformStats,
  getPostDetail,
  getUserConnections,
  getUserProfileByUsername,
  joinCommunity,
  leaveCommunity,
  leaveConversation,
  listBookmarks,
  listCommunities,
  listConversations,
  listMessages,
  listNotifications,
  listProjects,
  markAllNotificationsRead,
  markNotificationRead,
  moderateCommunityMember,
  moderateCommunityPost,
  reactPost,
  resolveCommunityReport,
  searchUsers,
  sendMessage,
  setPinnedProfilePost,
  toggleBlock,
  toggleBookmark,
  toggleFollow,
  unifiedSearch,
  updateComment,
  updateCommunity,
  updatePost,
  updateProject,
  updateUserSettings,
  updateWatchlistItem,
  votePoll,
} from './firestoreDb';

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
  if (path === '/api/settings/account' && method === 'DELETE') return deleteOwnAccount();

  // Communities
  if (path === '/api/communities' && method === 'GET') return listCommunities(params);
  if (path === '/api/communities' && method === 'POST') return createCommunity(body);

  let m = path.match(/^\/api\/communities\/([^/]+)$/);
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
  if (path === '/api/platform-stats' && method === 'GET') return getPlatformStats();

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

  // Watchlists & Projects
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

  m = path.match(/^\/api\/conversations\/([^/]+)\/messages\/([^/]+)$/);
  if (m && method === 'PATCH') {
    return editMessage(decodeURIComponent(m[1]), decodeURIComponent(m[2]), body);
  }
  if (m && method === 'DELETE') {
    return deleteMessage(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
  }

  m = path.match(/^\/api\/conversations\/([^/]+)\/leave$/);
  if (m && method === 'DELETE') return leaveConversation(decodeURIComponent(m[1]));

  // Notifications, Reports, Support Tickets
  if (path === '/api/notifications' && method === 'GET') return listNotifications();
  if (path === '/api/notifications/read-all' && method === 'POST') return markAllNotificationsRead();
  m = path.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (m && method === 'POST') return markNotificationRead(decodeURIComponent(m[1]));

  if (path === '/api/reports' && method === 'POST') return createReport(body);
  if (path === '/api/support-tickets' && method === 'POST') return createSupportTicket(body);

  // Admin
  if (path === '/api/admin/overview' && method === 'GET') return getAdminOverview();
  m = path.match(/^\/api\/admin\/users\/([^/]+)\/suspend$/);
  if (m && method === 'POST') return adminSuspendUser(decodeURIComponent(m[1]), body);
  m = path.match(/^\/api\/admin\/reports\/([^/]+)$/);
  if (m && method === 'POST') return adminResolveReport(decodeURIComponent(m[1]), body);
  m = path.match(/^\/api\/admin\/tickets\/([^/]+)$/);
  if (m && method === 'POST') return adminUpdateTicket(decodeURIComponent(m[1]), body);
  if (path === '/api/admin/announcements' && method === 'POST') return adminCreateAnnouncement(body);
  m = path.match(/^\/api\/admin\/announcements\/([^/]+)$/);
  if (m && method === 'PATCH') return adminToggleAnnouncement(decodeURIComponent(m[1]), body);

  return undefined;
}

function resolveServerUrl(path: string): string {
  const base = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!base) return path;
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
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

  const res = await fetch(resolveServerUrl(path), {
    ...rest,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const data = await res.json().catch(() => null);
      if (data?.error) errMsg = data.error;
    }
    throw new ApiError(errMsg, res.status);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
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
  const buffer = await file.arrayBuffer();
  const res = await fetch(resolveServerUrl('/api/uploads'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': file.type,
      'X-File-Name': file.name,
    },
    body: buffer,
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    throw new ApiError(data?.error || `Upload failed (${res.status})`, res.status);
  }
  return data;
}
