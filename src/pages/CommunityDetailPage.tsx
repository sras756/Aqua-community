import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Archive,
  ExternalLink,
  Flag,
  LayoutGrid,
  Link2,
  List,
  Megaphone,
  Plus,
  Settings,
  Shield,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { getInitials } from '../lib/format';
import { POST_TYPE_LABELS, type PostType } from '../shared/taxonomy';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import type { Community, Post } from '../shared/types';
import { PostCard } from '../components/feed/PostCard';
import { EmptyState } from '../components/ui/EmptyState';
import { ReportModal } from '../components/ui/ReportModal';
import { SeoHead } from '../components/seo/SeoHead';

interface ModeratorInfo {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  role: 'owner' | 'moderator';
}

export function CommunityDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { profile, loginWithGoogle, upgradeWithGoogle } = useAuth();
  const [community, setCommunity] = useState<Community | null>(null);
  const [moderators, setModerators] = useState<ModeratorInfo[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [sort, setSort] = useState<'hot' | 'new' | 'top'>('hot');
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [flairFilter, setFlairFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<'all' | PostType>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const hydratedDefaultsSlugRef = useRef<string | null>(null);

  const loadCommunity = useCallback(async (overrideSort?: 'hot' | 'new' | 'top') => {
    if (!slug) return;
    const effectiveSort = overrideSort || sort;
    setLoading(true);
    setError('');
    try {
      const [comData, feedData] = await Promise.all([
        apiFetch<{ community: Community; moderators: ModeratorInfo[] }>(`/api/communities/${slug}`),
        apiFetch<{ posts: Post[] }>(
          `/api/feed?community=${encodeURIComponent(slug)}&sort=${effectiveSort}`,
        ),
      ]);
      const loadedCom = comData.community;
      setCommunity(loadedCom);
      setModerators(comData.moderators || []);
      setPosts(feedData.posts || []);

      if (loadedCom && hydratedDefaultsSlugRef.current !== loadedCom.slug) {
        hydratedDefaultsSlugRef.current = loadedCom.slug;
        const comSort = loadedCom.defaultSort || 'hot';
        const comDensity = loadedCom.layoutDensity || 'comfortable';
        setDensity(comDensity);
        if (comSort !== effectiveSort) {
          setSort(comSort);
          const resorted = await apiFetch<{ posts: Post[] }>(
            `/api/feed?community=${encodeURIComponent(slug)}&sort=${comSort}`,
          ).catch(() => null);
          if (resorted?.posts) setPosts(resorted.posts);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load community');
    } finally {
      setLoading(false);
    }
  }, [slug, sort]);

  useEffect(() => {
    hydratedDefaultsSlugRef.current = null;
  }, [slug]);

  useEffect(() => {
    loadCommunity();
  }, [loadCommunity]);

  const handleJoinLeave = async () => {
    if (!community) return;
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    if (profile.isAnonymous) {
      await upgradeWithGoogle();
      return;
    }
    setActionError('');
    try {
      if (community.membershipStatus === 'active') {
        await apiFetch(`/api/communities/${community.slug}/leave`, { method: 'POST' });
      } else {
        await apiFetch(`/api/communities/${community.slug}/join`, { method: 'POST' });
      }
      await loadCommunity();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update community membership.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SeoHead
          title={slug ? `c/${slug}` : 'Loading Community'}
          description="Loading community discussions and creator threads on Aqua Community."
        />
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  if (error || !community) {
    return (
      <>
        <SeoHead
          title="Community Unavailable"
          description={error || 'This community does not exist or requires membership.'}
          noIndex
        />
        <EmptyState
          title="Community unavailable"
          description={error || 'This community does not exist or requires membership.'}
          actionLabel="Browse Communities"
          actionTo="/c"
        />
      </>
    );
  }

  const isMod =
    profile?.role === 'admin' ||
    (community.membershipStatus === 'active' &&
      (community.membershipRole === 'owner' || community.membershipRole === 'moderator'));

  const accentColor =
    community.accentColor && /^#[0-9a-fA-F]{6}$/.test(community.accentColor)
      ? community.accentColor
      : '#0284c7';
  const memberUnit = community.memberLabel?.trim() || 'members';

  return (
    <div className="space-y-6">
      <SeoHead
        title={`c/${community.slug} — ${community.name}`}
        description={
          community.description ||
          `Join ${community.name} (${community.category}) on Aqua Community.`
        }
        image={community.bannerUrl || community.iconUrl || null}
      />
      {/* Community Header */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div
          className="h-32 w-full"
          style={{ background: `linear-gradient(120deg, ${accentColor} 0%, #0f172a 100%)` }}
        >
          {community.bannerUrl && isSafeAssetOrHttpUrl(community.bannerUrl) && (
            <img
              src={community.bannerUrl}
              alt={community.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
        </div>
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {community.iconUrl && isSafeAssetOrHttpUrl(community.iconUrl) ? (
                <img
                  src={community.iconUrl}
                  alt={community.name}
                  referrerPolicy="no-referrer"
                  className="-mt-12 h-16 w-16 rounded-xl border-4 border-white object-cover dark:border-slate-900"
                />
              ) : (
                <div
                  className="-mt-12 flex h-16 w-16 items-center justify-center rounded-xl border-4 border-white text-lg font-bold text-white dark:border-slate-900"
                  style={{ backgroundColor: accentColor }}
                >
                  {getInitials(community.name)}
                </div>
              )}
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {community.name}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">c/{community.slug}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{community.division}</span>
                  <span aria-hidden="true">·</span>
                  <span>{community.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{community.memberCount} {memberUnit}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{community.postCount} posts</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {community.membershipRole !== 'owner' && (
                <button
                  type="button"
                  onClick={handleJoinLeave}
                  disabled={community.membershipStatus === 'pending' || community.membershipStatus === 'banned'}
                  style={
                    community.membershipStatus === 'active'
                      ? undefined
                      : { backgroundColor: accentColor }
                  }
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    community.membershipStatus === 'active'
                      ? 'border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                      : 'text-white hover:opacity-90'
                  }`}
                >
                  {community.membershipStatus === 'active'
                    ? 'Joined'
                    : community.membershipStatus === 'pending'
                    ? 'Pending Approval'
                    : community.membershipStatus === 'banned'
                    ? 'Banned'
                    : 'Join Community'}
                </button>
              )}

              {(!community.isArchived || isMod) && (
                <Link
                  to={`/submit?community=${community.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  New Post
                </Link>
              )}

              {isMod && (
                <Link
                  to={`/c/${community.slug}/manage`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <Settings className="h-4 w-4" />
                  Mod Tools
                </Link>
              )}

              {profile && community.membershipRole !== 'owner' && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-600 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:text-red-400"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Report
                </button>
              )}
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {community.description}
          </p>
        </div>
      </div>

      {/* Main Content + Sidebar */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          {actionError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {actionError}
            </div>
          )}

          {community.isArchived && (
            <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              <Archive className="h-4 w-4 shrink-0" />
              <span>This community is archived in read-only mode by the owner.</span>
            </div>
          )}

          {community.welcomeMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-sm text-slate-700 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-slate-200">
              <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <p className="leading-relaxed">{community.welcomeMessage}</p>
            </div>
          )}

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Posts ({posts.length})
                </h2>

                {flairFilter && (
                  <button
                    type="button"
                    onClick={() => setFlairFilter('')}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                  >
                    Flair: {flairFilter}
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  {(['hot', 'new', 'top'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSort(s)}
                      className={`rounded-md px-3 py-1 text-xs font-medium capitalize ${
                        sort === s
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Post density">
                  <button
                    type="button"
                    onClick={() => setDensity('comfortable')}
                    aria-label="Comfortable view"
                    className={`rounded-md p-1.5 ${
                      density === 'comfortable'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDensity('compact')}
                    aria-label="Compact view"
                    className={`rounded-md p-1.5 ${
                      density === 'compact'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {community.allowedPostTypes.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTypeFilter('all')}
                  style={typeFilter === 'all' ? { backgroundColor: accentColor } : undefined}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                    typeFilter === 'all'
                      ? 'text-white'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  All Formats
                </button>
                {community.allowedPostTypes.map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setTypeFilter(pt)}
                    style={typeFilter === pt ? { backgroundColor: accentColor } : undefined}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                      typeFilter === pt
                        ? 'text-white'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {POST_TYPE_LABELS[pt]}
                  </button>
                ))}
              </div>
            )}
          </div>

          {(() => {
            const visiblePosts = posts.filter((p) => {
              if (flairFilter && p.flair.toLowerCase() !== flairFilter.toLowerCase()) return false;
              if (typeFilter !== 'all' && p.postType !== typeFilter) return false;
              return true;
            });

            if (visiblePosts.length === 0) {
              const isFiltered = Boolean(flairFilter || typeFilter !== 'all');
              return (
                <EmptyState
                  title={isFiltered ? 'No matching posts in this filter' : 'No posts in this community yet'}
                  description={
                    isFiltered
                      ? 'Reset the flair or format filter to see all posts in this community.'
                      : 'Start the conversation by creating the first post.'
                  }
                  actionLabel={isFiltered ? 'Clear Filters' : 'Create Post'}
                  onAction={
                    isFiltered
                      ? () => {
                          setFlairFilter('');
                          setTypeFilter('all');
                        }
                      : undefined
                  }
                  actionTo={isFiltered ? undefined : `/submit?community=${community.id}`}
                />
              );
            }

            return (
              <div className={density === 'compact' ? 'space-y-2.5' : 'space-y-4'}>
                {visiblePosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    compact
                    density={density}
                    onUpdated={(next) =>
                      setPosts((prev) => prev.map((p) => (p.id === next.id ? next : p)))
                    }
                  />
                ))}
              </div>
            );
          })()}
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Community Rules
            </h2>
            {community.rules.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Platform-wide Aqua Community Guidelines apply.
              </p>
            ) : (
              <ol className="mt-3 space-y-3">
                {community.rules.map((rule, idx) => (
                  <li key={rule.id} className="text-xs">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      {idx + 1}. {rule.title}
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                      {rule.description}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {community.flairs && community.flairs.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Tag className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Filter by Flair
                </h2>
                {flairFilter && (
                  <button
                    type="button"
                    onClick={() => setFlairFilter('')}
                    className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Reset
                  </button>
                )}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {community.flairs.map((fl) => {
                  const active = flairFilter.toLowerCase() === fl.toLowerCase();
                  return (
                    <button
                      key={fl}
                      type="button"
                      onClick={() => setFlairFilter(active ? '' : fl)}
                      className={`rounded border px-2 py-0.5 text-xs transition-colors ${
                        active
                          ? 'border-sky-500 bg-sky-50 font-medium text-sky-700 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'border-slate-200 text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:text-slate-300 dark:hover:text-sky-300'
                      }`}
                    >
                      {fl}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {community.customLinks && community.customLinks.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Link2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                Community Links
              </h2>
              <div className="mt-2.5 space-y-2">
                {community.customLinks
                  .filter((lnk) => isSafeHttpUrl(lnk.url))
                  .map((lnk) => (
                    <a
                      key={lnk.id || lnk.url}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 dark:border-slate-800 dark:text-slate-200 dark:hover:text-sky-300"
                    >
                      <span className="truncate">{lnk.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </a>
                  ))}
              </div>
            </div>
          )}

          {community.postingGuideline && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Posting Guide
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {community.postingGuideline}
              </p>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Shield className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Moderators
            </h2>
            <div className="mt-3 space-y-2">
              {moderators.map((m) => (
                <Link
                  key={m.uid}
                  to={`/u/${m.username}`}
                  className="flex items-center justify-between text-xs hover:underline"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    @{m.username}
                  </span>
                  <span className="capitalize text-slate-500 dark:text-slate-400">{m.role}</span>
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="community"
        targetId={community.id}
        communityId={community.id}
        targetLabel={`Community c/${community.slug} (${community.name})`}
        targetPreview={community.description}
      />
    </div>
  );
}
