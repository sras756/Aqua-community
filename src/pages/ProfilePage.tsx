import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowBigUp,
  Award,
  BadgeCheck,
  ExternalLink,
  FileText,
  Flag,
  FolderHeart,
  Globe,
  Lock,
  MessageCircle,
  MessageSquarePlus,
  Minus,
  Pencil,
  Pin,
  Plus,
  Search,
  Star,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { getInitials, timeAgo } from '../lib/format';
import { getUserRank, mergeCatalogAchievements } from '../shared/ranks';
import {
  PROJECT_STATUSES,
  WATCHLIST_MEDIA_TYPES,
  WATCHLIST_STATUSES,
  WATCHLIST_STATUS_LABELS,
  type ProjectStatus,
  type WatchlistStatus,
} from '../shared/taxonomy';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import type {
  CommentItem,
  Community,
  DriveAttachment,
  MangaSeries,
  Post,
  ShowcaseProject,
  UserCollection,
  UserProfile,
  WatchlistEntry,
} from '../shared/types';
import { PostCard } from '../components/feed/PostCard';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { DrivePickerModal } from '../components/ui/DrivePickerModal';
import { GoogleDevToolsModal } from '../components/ui/GoogleDevToolsModal';
import { ReportModal } from '../components/ui/ReportModal';
import { ImportReadingLibraryModal } from '../components/library/ImportReadingLibraryModal';
import { SeoHead } from '../components/seo/SeoHead';
import { RoleFlairTag, VERIFIED_CREATOR_LABELS, VerifiedCreatorBadge } from '../components/ui/CreatorBadge';
import { Select } from '../components/ui/AnimatedSelect';

function watchlistMediaTypeToCategory(mediaType: string): string {
  if (mediaType === 'Pakistani drama') return 'Pakistani dramas';
  if (mediaType === 'Indian drama') return 'Indian dramas';
  if (mediaType === 'Turkish drama') return 'Turkish dramas';
  return mediaType;
}

export function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { profile: selfProfile, loginWithGoogle, upgradeWithGoogle, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const initialTab = (searchParams.get('tab') as any) || 'posts';
  const [tab, setTab] = useState<'posts' | 'comments' | 'watchlists' | 'projects' | 'manga' | 'collections' | 'communities'>(
    ['posts', 'comments', 'watchlists', 'projects', 'manga', 'collections', 'communities'].includes(initialTab)
      ? initialTab
      : 'posts',
  );

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistEntry[]>([]);
  const [projects, setProjects] = useState<ShowcaseProject[]>([]);
  const [mangaWorks, setMangaWorks] = useState<MangaSeries[]>([]);
  const [userCollections, setUserCollections] = useState<UserCollection[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [devToolsOpen, setDevToolsOpen] = useState(false);
  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);

  // Connections (Followers / Following) Modal
  const [connectionsModal, setConnectionsModal] = useState<'followers' | 'following' | null>(null);
  const [connectionsList, setConnectionsList] = useState<UserProfile[]>([]);
  const [connectionsLoading, setConnectionsLoading] = useState(false);

  // Watchlist Modal & Filters
  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);
  const [importLibraryOpen, setImportLibraryOpen] = useState(false);
  const [editingWatchlist, setEditingWatchlist] = useState<WatchlistEntry | null>(null);
  const [wMediaType, setWMediaType] = useState<string>(WATCHLIST_MEDIA_TYPES[0]);
  const [wTitle, setWTitle] = useState('');
  const [wStatus, setWStatus] = useState<WatchlistStatus>('watching');
  const [wProgress, setWProgress] = useState(0);
  const [wTotal, setWTotal] = useState('');
  const [wRating, setWRating] = useState('');
  const [wNotes, setWNotes] = useState('');
  const [wFav, setWFav] = useState(false);
  const [wVisibility, setWVisibility] = useState<'public' | 'private'>('public');
  const [wStatusFilter, setWStatusFilter] = useState<'all' | WatchlistStatus>('all');
  const [wTypeFilter, setWTypeFilter] = useState<string>('all');
  const [wQuery, setWQuery] = useState('');

  // Project Modal
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pTagline, setPTagline] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pStack, setPStack] = useState('');
  const [pCategory, setPCategory] = useState('Web development');
  const [pStatus, setPStatus] = useState<ProjectStatus>('In Progress');
  const [pGithub, setPGithub] = useState('');
  const [pDemo, setPDemo] = useState('');
  const [pDrive, setPDrive] = useState<DriveAttachment | null>(null);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);

  // Admin Verified Creator Modal
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyBadgeLabel, setVerifyBadgeLabel] = useState<string>('Verified Creator');
  const [verifySaving, setVerifySaving] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!username) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        profile: UserProfile;
        posts: Post[];
        comments: CommentItem[];
        watchlists: WatchlistEntry[];
        projects: ShowcaseProject[];
        communities: Community[];
      }>(`/api/users/${username}`);
      setUserProfile(data.profile);
      setCoverImgFailed(false);
      setAvatarImgFailed(false);
      setPosts(data.posts || []);
      setComments(data.comments || []);
      setWatchlists(data.watchlists || []);
      setProjects(data.projects || []);
      setCommunities(data.communities || []);
      if (data.profile?.uid) {
        apiFetch<{ series: MangaSeries[] }>(`/api/manga?authorUid=${encodeURIComponent(data.profile.uid)}`)
          .then((res) => setMangaWorks(res.series || []))
          .catch(() => setMangaWorks([]));
        apiFetch<{ collections: UserCollection[] }>(`/api/collections?ownerUid=${encodeURIComponent(data.profile.uid)}`)
          .then((res) => setUserCollections(res.collections || []))
          .catch(() => setUserCollections([]));
      }
    } catch (err: any) {
      setError(err?.message || 'Profile not found');
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['posts', 'comments', 'watchlists', 'projects', 'manga', 'collections', 'communities'].includes(t)) {
      setTab(t as any);
    }
  }, [searchParams]);

  const openConnectionsModal = async (type: 'followers' | 'following') => {
    if (!userProfile) return;
    setConnectionsModal(type);
    setConnectionsLoading(true);
    try {
      const data = await apiFetch<{ users: UserProfile[] }>(
        `/api/users/${userProfile.uid}/connections?type=${type}`,
      );
      setConnectionsList(data.users || []);
    } catch {
      setConnectionsList([]);
    } finally {
      setConnectionsLoading(false);
    }
  };

  const handleFollow = async () => {
    if (!userProfile) return;
    if (!selfProfile) {
      await loginWithGoogle();
      return;
    }
    if (selfProfile.isAnonymous) {
      await upgradeWithGoogle();
      return;
    }
    setActionError('');
    try {
      await apiFetch(`/api/users/${userProfile.uid}/follow`, { method: 'POST' });
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update follow status.');
    }
  };

  const handleBlock = async () => {
    if (!userProfile || !selfProfile) return;
    if (selfProfile.isAnonymous) {
      await upgradeWithGoogle();
      return;
    }
    setActionError('');
    try {
      await apiFetch(`/api/users/${userProfile.uid}/block`, { method: 'POST' });
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update block status.');
    }
  };

  const handleMessage = async () => {
    if (!userProfile) return;
    if (!selfProfile) {
      await loginWithGoogle();
      return;
    }
    if (selfProfile.isAnonymous) {
      await upgradeWithGoogle();
      return;
    }
    setActionError('');
    try {
      const data = await apiFetch<{ conversation: { id: string } }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ type: 'direct', participantUids: [userProfile.uid] }),
      });
      navigate(`/messages/${data.conversation.id}`);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to start direct message.');
    }
  };

  const openWatchlistModal = (existing?: WatchlistEntry) => {
    setActionError('');
    if (existing) {
      setEditingWatchlist(existing);
      setWMediaType(existing.mediaType);
      setWTitle(existing.title);
      setWStatus(existing.status);
      setWProgress(existing.progress);
      setWTotal(existing.totalEpisodes ? String(existing.totalEpisodes) : '');
      setWRating(existing.rating ? String(existing.rating) : '');
      setWNotes(existing.notes || '');
      setWFav(existing.isFavourite);
      setWVisibility(existing.visibility);
    } else {
      setEditingWatchlist(null);
      setWMediaType(WATCHLIST_MEDIA_TYPES[0]);
      setWTitle('');
      setWStatus('watching');
      setWProgress(0);
      setWTotal('');
      setWRating('');
      setWNotes('');
      setWFav(false);
      setWVisibility('public');
    }
    setWatchlistModalOpen(true);
  };

  const handleSaveWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    const payload = {
      mediaType: wMediaType,
      title: wTitle.trim(),
      status: wStatus,
      progress: Number(wProgress) || 0,
      totalEpisodes: wTotal ? Number(wTotal) : null,
      rating: wRating ? Number(wRating) : null,
      notes: wNotes.trim(),
      isFavourite: wFav,
      visibility: wVisibility,
    };
    try {
      if (editingWatchlist) {
        await apiFetch(`/api/watchlists/${editingWatchlist.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/watchlists', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setWatchlistModalOpen(false);
      setEditingWatchlist(null);
      setWTitle('');
      setWNotes('');
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to save watchlist entry.');
    }
  };

  const handleUpdateWatchlist = async (
    id: string,
    patch: Partial<{ progress: number; status: WatchlistStatus; isFavourite: boolean }>,
  ) => {
    setWatchlists((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
    try {
      const data = await apiFetch<{ item: WatchlistEntry }>(`/api/watchlists/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setWatchlists((prev) => prev.map((w) => (w.id === id ? data.item : w)));
    } catch {
      loadProfile();
    }
  };

  const handleDeleteWatchlist = async (id: string) => {
    setActionError('');
    try {
      await apiFetch(`/api/watchlists/${id}`, { method: 'DELETE' });
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to remove watchlist entry.');
    }
  };

  const handleTogglePinPost = async (postId: string | null) => {
    setActionError('');
    try {
      await apiFetch('/api/users/me/pin-post', {
        method: 'POST',
        body: JSON.stringify({ postId }),
      });
      await refreshProfile();
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update pinned post.');
    }
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    try {
      await apiFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: pTitle.trim(),
          tagline: pTagline.trim(),
          description: pDesc.trim(),
          techStack: pStack
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          category: pCategory,
          status: pStatus,
          githubUrl: pGithub.trim(),
          demoUrl: pDemo.trim(),
          driveAttachment: pDrive,
        }),
      });
      setProjectModalOpen(false);
      setPTitle('');
      setPTagline('');
      setPDesc('');
      setPStack('');
      setPDrive(null);
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to publish project.');
    }
  };

  const handleVoteProject = async (project: ShowcaseProject) => {
    if (!selfProfile) {
      await loginWithGoogle();
      return;
    }
    setActionError('');
    try {
      const nextVal = project.userVote === 1 ? 0 : 1;
      await apiFetch('/api/votes', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'project', targetId: project.id, value: nextVal }),
      });
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to cast vote.');
    }
  };

  const handleDeleteProject = async (id: string) => {
    setActionError('');
    try {
      await apiFetch(`/api/projects/${id}`, { method: 'DELETE' });
      loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to delete project.');
    }
  };

  const handleSaveCreatorVerification = async (nextVerified: boolean) => {
    if (!userProfile) return;
    setActionError('');
    setVerifySaving(true);
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(userProfile.uid)}/verify-creator`, {
        method: 'POST',
        body: JSON.stringify({
          verified: nextVerified,
          label: nextVerified ? verifyBadgeLabel.trim() || 'Verified Creator' : '',
        }),
      });
      setVerifyModalOpen(false);
      await refreshProfile();
      await loadProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update creator verification.');
    } finally {
      setVerifySaving(false);
    }
  };

  if (loading) {
    return (
      <>
        <SeoHead
          title={username ? `@${username}` : 'Loading Profile'}
          description="Loading creator profile, watchlists, posts, and showcase projects on Aqua Community."
          type="profile"
        />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </>
    );
  }

  if (error || !userProfile) {
    return (
      <>
        <SeoHead
          title="Profile Unavailable"
          description={error || 'This user handle does not exist on Aqua Community.'}
          noIndex
        />
        <EmptyState
          title="Profile unavailable"
          description={error || 'This user handle does not exist.'}
          actionLabel="Explore Communities"
          actionTo="/explore"
        />
      </>
    );
  }

  const isSelf = selfProfile?.uid === userProfile.uid;
  const rankInfo = getUserRank(userProfile);
  const badgeCatalog = mergeCatalogAchievements(userProfile.achievements);
  const pinnedPost = userProfile.pinnedPostId
    ? posts.find((p) => p.id === userProfile.pinnedPostId) || null
    : null;
  const regularPosts = pinnedPost ? posts.filter((p) => p.id !== pinnedPost.id) : posts;
  const socialLinks = [
    { label: 'GitHub', url: userProfile.socialLinks?.github },
    { label: 'Website', url: userProfile.socialLinks?.website },
    { label: 'X / Social', url: userProfile.socialLinks?.x },
  ].filter((item): item is { label: string; url: string } => Boolean(item.url && isSafeHttpUrl(item.url)));

  const profileDescription =
    userProfile.bio?.trim() ||
    `Level ${rankInfo.current.level} ${rankInfo.current.title} (${userProfile.reputation} reputation) on Aqua Community — posts, watchlists, and showcase projects.`;

  const profileStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      '@type': 'Person',
      name: userProfile.displayName,
      alternateName: `@${userProfile.username}`,
      description: profileDescription,
    },
  };

  const pubSystem = userProfile.privacy.publicSystem;

  return (
    <div className="space-y-6">
      <SeoHead
        title={`${userProfile.displayName} (@${userProfile.username})`}
        description={pubSystem?.publicHeadline?.trim() || profileDescription}
        type="profile"
        image={userProfile.coverUrl || userProfile.avatarUrl || null}
        structuredData={profileStructuredData}
        noIndex={pubSystem?.allowSearchIndexing === false}
      />
      {/* Header Card */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="h-36 w-full bg-gradient-to-r from-sky-800 via-cyan-800 to-slate-900">
          {userProfile.coverUrl && isSafeAssetOrHttpUrl(userProfile.coverUrl) && !coverImgFailed && (
            <img
              key={userProfile.coverUrl}
              src={userProfile.coverUrl}
              alt={userProfile.displayName}
              referrerPolicy="no-referrer"
              onError={() => setCoverImgFailed(true)}
              className="h-full w-full object-cover"
            />
          )}
        </div>
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {userProfile.avatarUrl && isSafeAssetOrHttpUrl(userProfile.avatarUrl) && !avatarImgFailed ? (
                <img
                  key={userProfile.avatarUrl}
                  src={userProfile.avatarUrl}
                  alt={userProfile.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarImgFailed(true)}
                  className="-mt-12 h-20 w-20 rounded-full border-4 border-white object-cover dark:border-slate-900"
                />
              ) : (
                <div className="-mt-12 flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-sky-600 text-xl font-bold text-white dark:border-slate-900">
                  {getInitials(userProfile.displayName)}
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                    {userProfile.displayName}
                  </h1>
                  <VerifiedCreatorBadge
                    verified={userProfile.isVerifiedCreator}
                    label={userProfile.verifiedCreatorLabel}
                    showLabel
                    size="md"
                  />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">@{userProfile.username}</span>
                  {userProfile.roleFlair && (
                    <>
                      <span aria-hidden="true">·</span>
                      <RoleFlairTag flair={userProfile.roleFlair} />
                    </>
                  )}
                  {(isSelf || pubSystem?.showReputation !== false) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${rankInfo.current.accentClass}`}>
                        Lv.{rankInfo.current.level} {rankInfo.current.title}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{userProfile.reputation} reputation</span>
                    </>
                  )}
                  {pubSystem?.creatorFocus && pubSystem.creatorFocus !== 'member' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium capitalize text-sky-700 dark:text-sky-400">
                        {pubSystem.creatorFocus.replace('_', ' ')}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => openConnectionsModal('followers')}
                    className="tabular-nums hover:text-sky-600 hover:underline dark:hover:text-sky-400"
                  >
                    {userProfile.followersCount} followers
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => openConnectionsModal('following')}
                    className="tabular-nums hover:text-sky-600 hover:underline dark:hover:text-sky-400"
                  >
                    {userProfile.followingCount} following
                  </button>
                </div>
                {pubSystem?.publicHeadline && (
                  <p className="mt-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {pubSystem.publicHeadline}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSelf ? (
                <>
                  <Link
                    to="/submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                  >
                    <Plus className="h-4 w-4" /> New Post
                  </Link>
                  <Link
                    to="/settings"
                    className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Edit Profile
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDevToolsOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Wrench className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <span>Google Dev Tools</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleFollow}
                    className={`rounded-lg px-4 py-2 text-sm font-medium ${
                      userProfile.isFollowing
                        ? 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                        : 'bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500'
                    }`}
                  >
                    {userProfile.isFollowing ? 'Following' : 'Follow'}
                  </button>
                  <button
                    type="button"
                    onClick={handleMessage}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <MessageCircle className="h-4 w-4" /> Message
                  </button>
                  {selfProfile && (
                    <>
                      <button
                        type="button"
                        onClick={handleBlock}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-600 dark:border-slate-700"
                      >
                        {userProfile.isBlocked ? 'Unblock' : 'Block'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-600 dark:border-slate-700"
                      >
                        <Flag className="h-3.5 w-3.5" /> Report
                      </button>
                    </>
                  )}
                </>
              )}
              {selfProfile?.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setVerifyBadgeLabel(userProfile.verifiedCreatorLabel || 'Verified Creator');
                    setVerifyModalOpen(true);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
                    userProfile.isVerifiedCreator
                      ? 'border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <BadgeCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  <span>{userProfile.isVerifiedCreator ? 'Verified Creator' : 'Verify Creator'}</span>
                </button>
              )}
            </div>
          </div>

          {userProfile.bio && (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {userProfile.bio}
            </p>
          )}

          {socialLinks.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
              {socialLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  <Globe className="h-3.5 w-3.5" />
                  {item.label}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ))}
            </div>
          )}

          {/* Community Rank & Achievement Badges */}
          <div className="mt-5 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            {(isSelf || pubSystem?.showReputation !== false) && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Community Rank
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <span className={rankInfo.current.accentClass}>
                    Level {rankInfo.current.level} · {rankInfo.current.title}
                  </span>{' '}
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    — {rankInfo.current.summary}
                  </span>
                </p>
              </div>
              <div className="min-w-48">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>{userProfile.reputation} rep</span>
                  <span>
                    {rankInfo.next
                      ? `${rankInfo.repToNext} rep to ${rankInfo.next.title}`
                      : 'Max Rank Achieved'}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-600 transition-all dark:bg-sky-400"
                    style={{ width: `${rankInfo.progressPercent}%` }}
                  />
                </div>
              </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Achievement Badges ({badgeCatalog.earnedList.length} / {badgeCatalog.earnedList.length + badgeCatalog.lockedList.length})
                </p>
              </div>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {badgeCatalog.earnedList.map((ach) => (
                  <div
                    key={ach.id}
                    className="flex items-start gap-2.5 rounded-lg border border-sky-200/80 bg-sky-50/40 p-2.5 text-xs dark:border-sky-900/50 dark:bg-sky-950/20"
                  >
                    <Award className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{ach.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        {ach.description}
                      </p>
                    </div>
                  </div>
                ))}
                {(isSelf ? badgeCatalog.lockedList : badgeCatalog.lockedList.slice(0, 3)).map((def) => (
                  <div
                    key={def.id}
                    className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5 text-xs opacity-75 dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-700 dark:text-slate-300">{def.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {def.milestoneHint}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {actionError}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
          {([
            ['posts', `Posts (${posts.length})`, true],
            ['comments', `Comments (${comments.length})`, true],
            ['watchlists', `Watchlists (${watchlists.length})`, isSelf || pubSystem?.showWatchlists !== false],
            ['projects', `Projects (${projects.length})`, isSelf || pubSystem?.showShowcaseProjects !== false],
            ['manga', `Manga (${mangaWorks.length})`, isSelf || pubSystem?.showMangaWorks !== false],
            ['collections', `Collections (${userCollections.length})`, true],
            ['communities', `Communities (${communities.length})`, true],
          ] as const)
            .filter(([, , visible]) => visible)
            .map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setSearchParams({ tab: key });
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
          <Link
            to="/cards/profile"
            className="rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 text-cyan-700 hover:bg-cyan-50 dark:text-cyan-300 dark:hover:bg-cyan-950/50"
          >
            Aqua Cards
          </Link>
        </div>

        {isSelf && tab === 'watchlists' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportLibraryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Import from Website
            </button>
            <button
              type="button"
              onClick={() => openWatchlistModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add Title
            </button>
          </div>
        )}

        {isSelf && tab === 'projects' && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/showcase"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Publish Site via GitHub
            </Link>
            <button
              type="button"
              onClick={() => setProjectModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" /> Add Project
            </button>
          </div>
        )}
      </div>

      {/* Tab Content */}
      {tab === 'posts' && (
        posts.length === 0 ? (
          <EmptyState
            title="No posts yet"
            description={
              isSelf
                ? 'Publish a standalone personal post or join a community to start sharing.'
                : 'Posts published by this user will appear here.'
            }
            actionLabel={isSelf ? 'Create Post' : undefined}
            actionTo={isSelf ? '/submit' : undefined}
          />
        ) : (
          <div className="space-y-4">
            {pinnedPost && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1 text-xs font-semibold text-sky-700 dark:text-sky-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Pin className="h-3.5 w-3.5" /> Pinned on Profile
                  </span>
                  {isSelf && (
                    <button
                      type="button"
                      onClick={() => handleTogglePinPost(null)}
                      className="font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Unpin
                    </button>
                  )}
                </div>
                <PostCard
                  post={pinnedPost}
                  compact
                  onUpdated={(next) =>
                    setPosts((prev) => prev.map((item) => (item.id === next.id ? next : item)))
                  }
                />
              </div>
            )}

            {regularPosts.map((p) => (
              <div key={p.id} className="space-y-1">
                {isSelf && userProfile.pinnedPostId !== p.id && (
                  <div className="flex justify-end px-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePinPost(p.id)}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      <Pin className="h-3 w-3" /> Pin to Profile
                    </button>
                  </div>
                )}
                <PostCard
                  post={p}
                  compact
                  onUpdated={(next) =>
                    setPosts((prev) => prev.map((item) => (item.id === next.id ? next : item)))
                  }
                />
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'comments' && (
        comments.length === 0 ? (
          <EmptyState title="No comments yet" description="Comments written by this user will appear here." />
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {comments.map((c) => (
              <Link
                key={c.id}
                to={c.communitySlug ? `/c/${c.communitySlug}/post/${c.postId}` : `/post/${c.postId}`}
                className="block p-4 hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <p className="text-xs text-slate-500">
                  {c.communitySlug ? `c/${c.communitySlug} · ` : 'Personal Post · '}
                  {timeAgo(c.createdAt)} · Score {c.score}
                </p>
                <p className="mt-1 text-sm text-slate-800 dark:text-slate-200">{c.body}</p>
              </Link>
            ))}
          </div>
        )
      )}

      {tab === 'watchlists' && (() => {
        if (!isSelf && pubSystem?.showWatchlists === false) {
          return (
            <EmptyState
              title="Watchlist is private"
              description="This creator keeps their watchlist hidden in Public System settings."
            />
          );
        }
        if (watchlists.length === 0) {
          return (
            <div className="space-y-3">
              <EmptyState
                title="Watchlist is empty"
                description="Track Anime, Manga, Manhwa, Donghua, and Drama series — or import your reading library from AniList, MyAnimeList, MangaDex, OPDS, or backup files."
                actionLabel={isSelf ? 'Add First Title' : undefined}
                onAction={isSelf ? () => openWatchlistModal() : undefined}
              />
              {isSelf && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setImportLibraryOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Globe className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Import Reading Library from Website
                  </button>
                </div>
              )}
            </div>
          );
        }

        const totalTitles = watchlists.length;
        const watchingCount = watchlists.filter((w) => w.status === 'watching').length;
        const completedCount = watchlists.filter((w) => w.status === 'completed').length;
        const totalEpisodesLogged = watchlists.reduce((sum, w) => sum + (Number(w.progress) || 0), 0);
        const ratedEntries = watchlists.filter((w) => typeof w.rating === 'number' && w.rating >= 1);
        const meanScore =
          ratedEntries.length > 0
            ? (ratedEntries.reduce((sum, w) => sum + (w.rating || 0), 0) / ratedEntries.length).toFixed(1)
            : '—';

        const q = wQuery.trim().toLowerCase();
        const filteredWatchlists = watchlists.filter((w) => {
          if (wStatusFilter !== 'all' && w.status !== wStatusFilter) return false;
          if (wTypeFilter !== 'all' && w.mediaType !== wTypeFilter) return false;
          if (q && !w.title.toLowerCase().includes(q) && !(w.notes || '').toLowerCase().includes(q)) {
            return false;
          }
          return true;
        });

        const hasWatchlistFilters = wStatusFilter !== 'all' || wTypeFilter !== 'all' || Boolean(q);
        const presentMediaTypes = Array.from(new Set(watchlists.map((w) => w.mediaType)));

        return (
          <div className="space-y-4">
            {/* Real Computed Watchlist Insights */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tracked Titles</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {totalTitles}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Active</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  {watchingCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Completed</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {completedCount}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Ep / Ch Logged</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {totalEpisodesLogged}
                </p>
              </div>
              <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-3.5 sm:col-span-1 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Mean Score</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {meanScore === '—' ? '—' : `${meanScore}/10`}
                </p>
              </div>
            </div>

            {/* Watchlist Filter Bar */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="relative min-w-[180px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={wQuery}
                  onChange={(e) => setWQuery(e.target.value)}
                  placeholder="Filter by title or note..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <Select
                value={wStatusFilter}
                onChange={(e) => setWStatusFilter(e.target.value as 'all' | WatchlistStatus)}
                aria-label="Filter by status"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="all">All Statuses</option>
                {WATCHLIST_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {WATCHLIST_STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
              <Select
                value={wTypeFilter}
                onChange={(e) => setWTypeFilter(e.target.value)}
                aria-label="Filter by media type"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="all">All Formats</option>
                {presentMediaTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </Select>
              {hasWatchlistFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setWStatusFilter('all');
                    setWTypeFilter('all');
                    setWQuery('');
                  }}
                  className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Reset
                </button>
              )}
            </div>

            {filteredWatchlists.length === 0 ? (
              <EmptyState
                title="No matching titles"
                description="No watchlist entries match your active filters."
                actionLabel="Clear Filters"
                onAction={() => {
                  setWStatusFilter('all');
                  setWTypeFilter('all');
                  setWQuery('');
                }}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Title</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Progress</th>
                      <th className="px-4 py-3">Rating</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredWatchlists.map((w) => {
                      const pct =
                        w.totalEpisodes && w.totalEpisodes > 0
                          ? Math.min(100, Math.round((w.progress / w.totalEpisodes) * 100))
                          : null;
                      return (
                        <tr key={w.id}>
                          <td className="px-4 py-3 font-medium">
                            <div className="flex items-center gap-1.5">
                              {isSelf ? (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateWatchlist(w.id, { isFavourite: !w.isFavourite })}
                                  aria-label={w.isFavourite ? 'Remove from favourites' : 'Mark as favourite'}
                                  className="text-slate-300 hover:text-amber-500 dark:text-slate-600"
                                >
                                  <Star
                                    className={`h-3.5 w-3.5 ${
                                      w.isFavourite ? 'fill-amber-400 text-amber-500' : ''
                                    }`}
                                  />
                                </button>
                              ) : (
                                w.isFavourite && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                              )}
                              <span>{w.title}</span>
                            </div>
                            {w.notes && <p className="mt-0.5 text-xs font-normal text-slate-500">{w.notes}</p>}
                          </td>
                          <td className="px-4 py-3 text-xs">{w.mediaType}</td>
                          <td className="px-4 py-3 text-xs">
                            {isSelf ? (
                              <Select
                                value={w.status}
                                onChange={(e) =>
                                  handleUpdateWatchlist(w.id, { status: e.target.value as WatchlistStatus })
                                }
                                aria-label={`Status for ${w.title}`}
                                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                              >
                                {WATCHLIST_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {WATCHLIST_STATUS_LABELS[s]}
                                  </option>
                                ))}
                              </Select>
                            ) : (
                              WATCHLIST_STATUS_LABELS[w.status]
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                              {isSelf && (
                                <button
                                  type="button"
                                  disabled={w.progress <= 0}
                                  onClick={() =>
                                    handleUpdateWatchlist(w.id, { progress: Math.max(0, w.progress - 1) })
                                  }
                                  aria-label="Decrease progress"
                                  className="rounded border border-slate-200 p-0.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                              )}
                              <span>
                                {w.progress}
                                {w.totalEpisodes ? ` / ${w.totalEpisodes}` : ''}
                              </span>
                              {isSelf && (
                                <button
                                  type="button"
                                  disabled={Boolean(w.totalEpisodes && w.progress >= w.totalEpisodes)}
                                  onClick={() => handleUpdateWatchlist(w.id, { progress: w.progress + 1 })}
                                  aria-label="Increase progress"
                                  className="rounded border border-slate-200 p-0.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            {pct !== null && (
                              <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-sky-600 dark:bg-sky-400"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums">
                            {w.rating ? `${w.rating}/10` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const progressLine = `Progress: ${w.progress}${w.totalEpisodes ? ` / ${w.totalEpisodes}` : ''} (${WATCHLIST_STATUS_LABELS[w.status]})`;
                                  const ratingLine = w.rating ? `Rating: ${w.rating}/10` : '';
                                  const body = [
                                    `${w.mediaType} · ${progressLine}${ratingLine ? ` · ${ratingLine}` : ''}`,
                                    w.notes ? `\n${w.notes}` : '',
                                    '\nWhat are your thoughts on this series?',
                                  ]
                                    .filter(Boolean)
                                    .join('\n');
                                  navigate('/submit', {
                                    state: {
                                      prefill: {
                                        postType: 'text',
                                        division: 'entertainment',
                                        category: watchlistMediaTypeToCategory(w.mediaType),
                                        title: `${w.title} — Discussion & Impressions`,
                                        flair: w.mediaType,
                                        body,
                                      },
                                    },
                                  });
                                }}
                                title="Discuss in Feed"
                                aria-label={`Discuss ${w.title}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-sky-600 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                              >
                                <MessageSquarePlus className="h-4 w-4" />
                              </button>
                              {isSelf && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openWatchlistModal(w)}
                                    title="Edit entry"
                                    aria-label={`Edit ${w.title}`}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteWatchlist(w.id)}
                                    title="Remove entry"
                                    aria-label="Remove watchlist item"
                                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {tab === 'projects' && (
        !isSelf && pubSystem?.showShowcaseProjects === false ? (
          <EmptyState
            title="Showcase projects are private"
            description="This creator keeps their Developer Showcase projects hidden in Public System settings."
          />
        ) : projects.length === 0 ? (
          <EmptyState
            title="No Developer Showcase projects yet"
            description="Showcase software tools, AI workflows, open-source repositories, and indie games."
            actionLabel={isSelf ? 'Publish Project' : undefined}
            onAction={isSelf ? () => setProjectModalOpen(true) : undefined}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {projects.map((proj) => (
              <div
                key={proj.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{proj.status} · {proj.category}</span>
                    <button
                      type="button"
                      onClick={() => handleVoteProject(proj)}
                      className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                        proj.userVote === 1 ? 'text-sky-600 dark:text-sky-400' : ''
                      }`}
                    >
                      <ArrowBigUp className="h-4 w-4" />
                      {proj.score}
                    </button>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold">{proj.title}</h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{proj.tagline}</p>
                  <p className="mt-2 text-xs text-slate-500">{proj.techStack.join(' · ')}</p>
                  {proj.driveAttachment && isSafeHttpUrl(proj.driveAttachment.webViewLink) && (
                    <a
                      href={proj.driveAttachment.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 text-xs text-sky-600 hover:underline dark:text-sky-400"
                    >
                      <FileText className="h-3.5 w-3.5" /> {proj.driveAttachment.name}
                    </a>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex items-center gap-4">
                    {(proj.publishedSiteUrl || proj.demoUrl) && isSafeHttpUrl(proj.publishedSiteUrl || proj.demoUrl) && (
                      <a
                        href={proj.publishedSiteUrl || proj.demoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                      >
                        {proj.publishedSiteUrl ? 'Visit Site' : 'Live Demo'} <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {proj.githubUrl && isSafeHttpUrl(proj.githubUrl) && (
                      <a href={proj.githubUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400">
                        GitHub <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  {isSelf && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProject(proj.id)}
                      aria-label={`Delete ${proj.title}`}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'manga' && (
        !isSelf && pubSystem?.showMangaWorks === false ? (
          <EmptyState
            title="Manga works are private"
            description="This creator keeps their Manga & Manhwa works hidden in Public System settings."
          />
        ) : mangaWorks.length === 0 ? (
          <EmptyState
            title="No manga or manhwa series published yet"
            description="Creators can publish original Manga, Manhwa, Manhua, and Webtoons from the Manga Reader Studio."
            actionLabel={isSelf ? 'Open Manga Studio' : undefined}
            actionTo={isSelf ? '/manga' : undefined}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {mangaWorks.map((m) => (
              <Link
                key={m.id}
                to={`/manga/${m.slug}`}
                className="flex gap-3.5 rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="h-24 w-18 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-slate-800 to-sky-900">
                  {m.coverUrl && isSafeAssetOrHttpUrl(m.coverUrl) && (
                    <img
                      src={m.coverUrl}
                      alt={m.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                    {m.format} · {m.status}
                  </p>
                  <h3 className="mt-0.5 truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                    {m.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {m.synopsis}
                  </p>
                  <p className="mt-2 font-mono text-[11px] text-slate-500 tabular-nums">
                    {m.chaptersCount} chapters · {m.viewsCount} reads
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )
      )}

      {tab === 'collections' && (
        userCollections.length === 0 ? (
          <EmptyState
            title="No curated collections yet"
            description={
              isSelf
                ? 'Organize posts, manga series, and showcase projects into curated collections.'
                : 'Public curated collections by this creator will appear here.'
            }
            actionLabel={isSelf ? 'Open Collections' : undefined}
            actionTo={isSelf ? '/collections' : undefined}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {userCollections.map((col) => (
              <Link
                key={col.id}
                to="/collections"
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 capitalize">
                      <FolderHeart className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                      {col.visibility} · {col.division === 'all' ? 'All Divisions' : col.division}
                    </span>
                    <span className="font-mono tabular-nums">{col.itemsCount} items</span>
                  </div>
                  <h3 className="mt-1.5 font-semibold text-slate-900 dark:text-slate-100">
                    {col.title}
                  </h3>
                  {col.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {col.description}
                    </p>
                  )}
                </div>
                <p className="mt-3 text-[11px] text-slate-400">Updated {timeAgo(col.updatedAt)}</p>
              </Link>
            ))}
          </div>
        )
      )}

      {tab === 'communities' && (
        communities.length === 0 ? (
          <EmptyState
            title="No joined communities"
            description="Joined communities appear here."
            actionLabel="Browse Communities"
            actionTo="/c"
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {communities.map((com) => (
              <Link
                key={com.id}
                to={`/c/${com.slug}`}
                className="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                <p className="text-xs text-slate-500">{com.category} · {com.memberCount} members</p>
                <h3 className="mt-1 font-semibold">{com.name}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{com.description}</p>
              </Link>
            ))}
          </div>
        )
      )}

      {/* Followers / Following Modal */}
      <Modal
        open={Boolean(connectionsModal)}
        onClose={() => setConnectionsModal(null)}
        title={connectionsModal === 'followers' ? 'Followers' : 'Following'}
        maxWidth="max-w-md"
      >
        {connectionsLoading ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : connectionsList.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
            <Users className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            {connectionsModal === 'followers'
              ? 'No followers yet.'
              : 'Not following anyone yet.'}
          </div>
        ) : (
          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {connectionsList.map((u) => (
              <Link
                key={u.uid}
                to={`/u/${u.username}`}
                onClick={() => setConnectionsModal(null)}
                className="flex items-center justify-between gap-3 py-3 hover:opacity-85"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {u.avatarUrl && isSafeAssetOrHttpUrl(u.avatarUrl) ? (
                    <img
                      src={u.avatarUrl}
                      alt={u.displayName}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-600 text-xs font-semibold text-white">
                      {getInitials(u.displayName)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {u.displayName}
                    </p>
                    <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                      @{u.username}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {u.reputation} rep
                </span>
              </Link>
            ))}
          </div>
        )}
      </Modal>

      {/* Watchlist Modal */}
      <Modal
        open={watchlistModalOpen}
        onClose={() => {
          setWatchlistModalOpen(false);
          setEditingWatchlist(null);
        }}
        title={editingWatchlist ? 'Edit Watchlist Entry' : 'Add to Watchlist'}
      >
        <form onSubmit={handleSaveWatchlist} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Media Type</label>
              <Select
                value={wMediaType}
                onChange={(e) => setWMediaType(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {WATCHLIST_MEDIA_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Status</label>
              <Select
                value={wStatus}
                onChange={(e) => setWStatus(e.target.value as WatchlistStatus)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {WATCHLIST_STATUSES.map((s) => (
                  <option key={s} value={s}>{WATCHLIST_STATUS_LABELS[s]}</option>
                ))}
              </Select>
            </div>
          </div>

          <input
            type="text"
            required
            placeholder="Title (e.g., Frieren, Solo Leveling, Moving...)"
            value={wTitle}
            onChange={(e) => setWTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Progress</label>
              <input
                type="number"
                min={0}
                value={wProgress}
                onChange={(e) => setWProgress(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Total Ep/Ch</label>
              <input
                type="number"
                min={1}
                value={wTotal}
                onChange={(e) => setWTotal(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Rating (1-10)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={wRating}
                onChange={(e) => setWRating(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <textarea
            rows={2}
            placeholder="Personal notes..."
            value={wNotes}
            onChange={(e) => setWNotes(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={wFav} onChange={(e) => setWFav(e.target.checked)} />
              Mark as Favourite
            </label>
            <Select
              value={wVisibility}
              onChange={(e) => setWVisibility(e.target.value as any)}
              className="rounded border border-slate-200 bg-white px-2 py-1 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="public">Public</option>
              <option value="private">Private</option>
            </Select>
          </div>

          <button type="submit" className="w-full rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white">
            Save Entry
          </button>
        </form>
      </Modal>

      {/* Project Showcase Modal */}
      <Modal open={projectModalOpen} onClose={() => setProjectModalOpen(false)} title="Publish Developer Showcase">
        <form onSubmit={handleAddProject} className="space-y-3">
          <input
            type="text"
            required
            placeholder="Project Title"
            value={pTitle}
            onChange={(e) => setPTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="text"
            required
            placeholder="One-line Tagline"
            value={pTagline}
            onChange={(e) => setPTagline(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <textarea
            rows={3}
            required
            placeholder="Describe architecture, features, or game mechanics..."
            value={pDesc}
            onChange={(e) => setPDesc(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="text"
            required
            placeholder="Tech stack (comma-separated: TypeScript, Godot, React...)"
            value={pStack}
            onChange={(e) => setPStack(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              value={pCategory}
              onChange={(e) => setPCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option>Vibe Coding</option>
              <option>Web development</option>
              <option>Indie games</option>
              <option>Open-source projects</option>
              <option>AI-assisted programming</option>
            </Select>
            <Select
              value={pStatus}
              onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="url"
              placeholder="GitHub Repo URL"
              value={pGithub}
              onChange={(e) => setPGithub(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <input
              type="url"
              placeholder="Live Demo URL"
              value={pDemo}
              onChange={(e) => setPDemo(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setDrivePickerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
            >
              <FileText className="h-3.5 w-3.5 text-sky-600" />
              {pDrive ? `Drive: ${pDrive.name}` : 'Attach Google Drive Asset'}
            </button>
            <button type="submit" className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white">
              Publish
            </button>
          </div>
        </form>
      </Modal>

      <DrivePickerModal
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        onSelect={(att) => setPDrive(att)}
      />

      {userProfile && (
        <ReportModal
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          targetType="user"
          targetId={userProfile.uid}
          targetLabel={`Member @${userProfile.username}`}
          targetPreview={userProfile.bio || userProfile.displayName}
        />
      )}

      {userProfile && isSelf && (
        <GoogleDevToolsModal
          open={devToolsOpen}
          onClose={() => setDevToolsOpen(false)}
        />
      )}

      {isSelf && (
        <ImportReadingLibraryModal
          open={importLibraryOpen}
          onClose={() => setImportLibraryOpen(false)}
          existingWatchlist={watchlists}
          onImported={() => loadProfile()}
        />
      )}

      {userProfile && selfProfile?.role === 'admin' && (
        <Modal
          open={verifyModalOpen}
          onClose={() => setVerifyModalOpen(false)}
          title={`Creator Verification · @${userProfile.username}`}
        >
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Grant or revoke a Verified Creator badge on this member&apos;s profile and post headers. Only platform administrators can update creator verification status.
            </p>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Verification Badge Label
              </label>
              <input
                type="text"
                maxLength={32}
                value={verifyBadgeLabel}
                onChange={(e) => setVerifyBadgeLabel(e.target.value.replace(/[\r\n\t]+/g, ' '))}
                placeholder="Verified Creator"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {VERIFIED_CREATOR_LABELS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setVerifyBadgeLabel(preset)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      verifyBadgeLabel.trim() === preset
                        ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              {userProfile.isVerifiedCreator && (
                <button
                  type="button"
                  disabled={verifySaving}
                  onClick={() => handleSaveCreatorVerification(false)}
                  className="rounded-lg border border-red-200 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  Revoke Badge
                </button>
              )}
              <button
                type="button"
                disabled={verifySaving}
                onClick={() => handleSaveCreatorVerification(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-60"
              >
                <BadgeCheck className="h-3.5 w-3.5" />
                {verifySaving
                  ? 'Saving...'
                  : userProfile.isVerifiedCreator
                    ? 'Update Badge Label'
                    : 'Verify Creator'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
