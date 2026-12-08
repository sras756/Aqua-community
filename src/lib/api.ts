import { getDriveAccessToken, getFreshIdToken } from './firebase';
import {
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
  getCommunityDetail,
  getCommunityManage,
  getExplore,
  getFeed,
  getLeaderboard,
  getOrCreateCurrentUser,
  getPlatformStats,
  getPostDetail,
  getSemanticSearchCorpus,
  getUserConnections,
  getUserProfileByUsername,
  joinCommunity,
  leaveCommunity,
  leaveConversation,
  listBookmarks,
  listCommunities,
  listConversations,
  listMessages,
  listMyReports,
  listMyWatchlists,
  listNotifications,
  listAnnouncements,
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
  updateUserTheme,
  updateWatchlistItem,
  votePoll,
} from './firestoreDb';
import { handleStaticFallback, StaticFallbackError } from './staticFallback';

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

  if (path === '/api/reports/mine' && method === 'GET') return listMyReports();
  if (path === '/api/reports' && method === 'POST') return createReport(body);
  if (path === '/api/support-tickets' && method === 'POST') return createSupportTicket(body);

  return undefined;
}

let sessionBackendMissing = false;

export function isStaticHostingMode(): boolean {
  const configuredBase = String(import.meta.env.VITE_API_BASE_URL || '').trim();
  if (configuredBase) return false;
  if (sessionBackendMissing) return true;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app')) {
    return false;
  }
  return (
    host.endsWith('.github.io') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.pages.dev')
  );
}

function resolveServerUrl(path: string): string {
  const base = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!base) return path;
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
}

async function runStaticFallback<T>(path: string, options: RequestInit): Promise<T> {
  try {
    return (await handleStaticFallback(path, options)) as T;
  } catch (err: any) {
    if (err instanceof StaticFallbackError) {
      throw new ApiError(err.message, err.status);
    }
    throw new ApiError(err?.message || 'Static fallback operation failed', 400);
  }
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

  if (isStaticHostingMode()) {
    return runStaticFallback<T>(path, options);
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
    if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
      sessionBackendMissing = true;
      return runStaticFallback<T>(path, options);
    }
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
    sessionBackendMissing = true;
    return runStaticFallback<T>(path, options);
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
  if (isStaticHostingMode()) {
    throw new ApiError(
      'Direct file uploads require a connected Aqua backend server (VITE_API_BASE_URL). Paste an HTTPS image URL directly instead.',
      503,
    );
  }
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
  const res = await fetch(resolveServerUrl('/api/uploads'), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': mimeType,
      'X-File-Name': file.name,
    },
    body: buffer,
  });
  const contentType = res.headers.get('content-type') || '';
  if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
    sessionBackendMissing = true;
    throw new ApiError(
      'Direct file uploads require a connected Aqua backend server (VITE_API_BASE_URL). Paste an HTTPS image URL directly instead.',
      503,
    );
  }
  const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    throw new ApiError(data?.error || `Upload failed (${res.status})`, res.status);
  }
  return data;
}
