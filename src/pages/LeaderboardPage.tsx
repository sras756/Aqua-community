import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FolderGit2,
  Lock,
  RefreshCw,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { formatCount, getInitials } from '../lib/format';
import {
  ACHIEVEMENT_CATALOG,
  COMMUNITY_RANKS,
  VERIFIED_CREATOR_BENEFITS,
  getUserRank,
  mergeCatalogAchievements,
  type AchievementDefinition,
} from '../shared/ranks';
import type { LeaderboardResponse } from '../shared/types';
import { isSafeAssetOrHttpUrl } from '../shared/validators';
import { EmptyState } from '../components/ui/EmptyState';
import { SeoHead } from '../components/seo/SeoHead';
import { VerifiedCreatorBadge } from '../components/ui/CreatorBadge';

type LeaderboardTab = 'contributors' | 'communities' | 'ranks';
type ContributorMetric = 'reputation' | 'posts' | 'followers' | 'projects';
type CommunitySort = 'members' | 'posts';
type DivisionFilter = 'all' | 'entertainment' | 'technology';

export function LeaderboardPage() {
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ((): LeaderboardTab => {
    const t = searchParams.get('tab');
    if (t === 'communities' || t === 'ranks') return t;
    return 'contributors';
  })();

  const [tab, setTab] = useState<LeaderboardTab>(initialTab);
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [contributorMetric, setContributorMetric] = useState<ContributorMetric>('reputation');
  const [memberSearch, setMemberSearch] = useState('');
  const [divisionFilter, setDivisionFilter] = useState<DivisionFilter>('all');
  const [communitySort, setCommunitySort] = useState<CommunitySort>('members');
  const [badgeCategory, setBadgeCategory] = useState<'All' | AchievementDefinition['category']>('All');

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<LeaderboardResponse>('/api/leaderboard');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Unable to load community leaderboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  const handleSelectTab = (next: LeaderboardTab) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const myRank = useMemo(() => (profile ? getUserRank(profile) : null), [profile]);
  const myAchievements = useMemo(
    () => mergeCatalogAchievements(profile?.achievements || []),
    [profile?.achievements],
  );

  const sortedContributors = useMemo(() => {
    if (!data) return [];
    const q = memberSearch.trim().toLowerCase();
    const list = data.contributors.filter((u) => {
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (contributorMetric === 'posts') {
        return Number(b.postCount || 0) - Number(a.postCount || 0) || b.reputation - a.reputation;
      }
      if (contributorMetric === 'followers') {
        return b.followersCount - a.followersCount || b.reputation - a.reputation;
      }
      if (contributorMetric === 'projects') {
        return b.projectsCount - a.projectsCount || b.reputation - a.reputation;
      }
      return b.reputation - a.reputation || Number(b.postCount || 0) - Number(a.postCount || 0);
    });
  }, [data, contributorMetric, memberSearch]);

  const sortedCommunities = useMemo(() => {
    if (!data) return [];
    const list = data.communities.filter((c) => {
      if (divisionFilter !== 'all' && c.division !== divisionFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (communitySort === 'posts') {
        return b.postCount - a.postCount || b.memberCount - a.memberCount;
      }
      return b.memberCount - a.memberCount || b.postCount - a.postCount;
    });
  }, [data, divisionFilter, communitySort]);

  const filteredBadges = useMemo(() => {
    return ACHIEVEMENT_CATALOG.filter(
      (b) => badgeCategory === 'All' || b.category === badgeCategory,
    );
  }, [badgeCategory]);

  const myLeaderboardPosition = useMemo(() => {
    if (!profile || !data) return null;
    const idx = data.contributors.findIndex((c) => c.uid === profile.uid);
    return idx >= 0 ? idx + 1 : null;
  }, [profile, data]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SeoHead
        title="Leaderboard, Ranks & Achievements"
        description="Explore top Aqua Community contributors, fastest-growing Entertainment & Technology spaces, and the full rank & achievement ladder."
      />

      {/* Editorial Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0d1420]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              <Trophy className="h-4 w-4" />
              <span>Community Standings</span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
              Leaderboard, Ranks &amp; Badges
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Live rankings across contributors, Entertainment &amp; Technology communities, and milestone achievements earned through real participation.
            </p>
          </div>

          {data && (
            <div className="grid grid-cols-3 gap-4 border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Ranked Members</p>
                <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCount(data.summary.totalMembers)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Communities</p>
                <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCount(data.summary.totalCommunities)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Showcase Builds</p>
                <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCount(data.summary.totalProjects)}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Personal Standing Strip when Signed In */}
        {profile && myRank && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              {profile.avatarUrl && isSafeAssetOrHttpUrl(profile.avatarUrl) ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white">
                  {getInitials(profile.displayName)}
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {profile.displayName}
                  </span>
                  <span className={`font-semibold ${myRank.current.accentClass}`}>
                    Tier {myRank.current.level} · {myRank.current.title}
                  </span>
                  {myLeaderboardPosition && (
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                      Rank #{myLeaderboardPosition}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                    {profile.reputation}
                  </span>{' '}
                  reputation ·{' '}
                  <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                    {myAchievements.earnedList.length}/{ACHIEVEMENT_CATALOG.length}
                  </span>{' '}
                  badges unlocked
                  {myRank.next
                    ? ` · ${myRank.repToNext} rep to ${myRank.next.title}`
                    : ' · Top tier reached'}
                </p>
              </div>
            </div>

            <div className="w-full max-w-xs space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{myRank.current.title}</span>
                <span className="font-mono tabular-nums">
                  {myRank.next ? `${myRank.progressPercent}% to ${myRank.next.title}` : '100% Max'}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-sky-600 transition-all dark:bg-sky-500"
                  style={{ width: `${myRank.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Primary Tab Bar */}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          {([
            { id: 'contributors', label: 'Top Contributors', icon: Trophy },
            { id: 'communities', label: 'Top Communities', icon: Users },
            { id: 'ranks', label: 'Rank Ladder & Badges', icon: Award },
          ] as const).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-600 text-white dark:bg-sky-500'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={loadLeaderboard}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0 dark:border-red-800 dark:bg-[#0d1420] dark:text-red-300"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Tab 1: Contributors */}
      {tab === 'contributors' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Filter ranked members by name or @handle..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'reputation', label: 'Reputation' },
                { id: 'posts', label: 'Posts' },
                { id: 'followers', label: 'Followers' },
                { id: 'projects', label: 'Builds' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setContributorMetric(m.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    contributorMetric === m.id
                      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]"
                />
              ))}
            </div>
          ) : sortedContributors.length === 0 ? (
            <EmptyState
              title="No matching contributors"
              description="Try clearing your search filter or publish discussions to climb the leaderboard."
              actionLabel="Browse Feed"
              actionTo="/"
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-[#0d1420] dark:divide-slate-800">
              {sortedContributors.map((member, index) => {
                const rankPos = index + 1;
                const rankInfo = getUserRank(member);
                const isMe = profile?.uid === member.uid;
                return (
                  <Link
                    key={member.uid}
                    to={`/u/${member.username}`}
                    className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/50 ${
                      isMe ? 'bg-sky-50/50 dark:bg-sky-950/20' : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3.5">
                      <span
                        className={`w-8 shrink-0 text-center font-mono text-sm font-bold tabular-nums ${
                          rankPos === 1
                            ? 'text-amber-600 dark:text-amber-400'
                            : rankPos === 2
                            ? 'text-slate-500 dark:text-slate-300'
                            : rankPos === 3
                            ? 'text-orange-700 dark:text-orange-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        #{rankPos}
                      </span>

                      {member.avatarUrl && isSafeAssetOrHttpUrl(member.avatarUrl) ? (
                        <img
                          src={member.avatarUrl}
                          alt={member.displayName}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 shrink-0 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white">
                          {getInitials(member.displayName)}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {member.displayName}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            @{member.username}
                          </span>
                          {isMe && (
                            <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                              · You
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className={`font-medium ${rankInfo.current.accentClass}`}>
                            {rankInfo.current.title}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {member.achievements.length} badges
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-4 text-right text-xs sm:gap-6">
                      <div>
                        <p className="text-slate-400 dark:text-slate-500">Rep</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCount(member.reputation)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400 dark:text-slate-500">Posts</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCount(member.postCount || 0)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400 dark:text-slate-500">Followers</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCount(member.followersCount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400 dark:text-slate-500">Builds</p>
                        <p className="font-mono text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCount(member.projectsCount)}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Top Showcase Projects Strip */}
          {data && data.topProjects.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  <FolderGit2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Top-Rated Developer Showcase Projects
                </h2>
                <Link
                  to="/showcase"
                  className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Open Showcase →
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.topProjects.slice(0, 6).map((proj, idx) => (
                  <Link
                    key={proj.id}
                    to="/showcase"
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-sky-500"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                          #{idx + 1} · {proj.category}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCount(proj.score)} pts
                        </span>
                      </div>
                      <h3 className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {proj.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                        {proj.tagline}
                      </p>
                    </div>
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      by @{proj.ownerUsername}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Communities */}
      {tab === 'communities' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: 'all', label: 'All Divisions' },
                { id: 'entertainment', label: 'Entertainment' },
                { id: 'technology', label: 'Technology' },
              ] as const).map((div) => (
                <button
                  key={div.id}
                  type="button"
                  onClick={() => setDivisionFilter(div.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    divisionFilter === div.id
                      ? 'bg-sky-600 text-white dark:bg-sky-500'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {div.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {([
                { id: 'members', label: 'Most Members' },
                { id: 'posts', label: 'Most Discussions' },
              ] as const).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setCommunitySort(s.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    communitySort === s.id
                      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]"
                />
              ))}
            </div>
          ) : sortedCommunities.length === 0 ? (
            <EmptyState
              title="No communities found"
              description="No public communities match this division filter yet."
              actionLabel="Browse Directory"
              actionTo="/c"
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-800 dark:bg-[#0d1420] dark:divide-slate-800">
              {sortedCommunities.map((com, index) => (
                <Link
                  key={com.id}
                  to={`/c/${com.slug}`}
                  className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-slate-50/90 dark:hover:bg-slate-800/50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <span className="w-8 shrink-0 text-center font-mono text-sm font-bold tabular-nums text-slate-500 dark:text-slate-400">
                      #{index + 1}
                    </span>
                    {com.iconUrl && isSafeAssetOrHttpUrl(com.iconUrl) ? (
                      <img
                        src={com.iconUrl}
                        alt={com.name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-xs font-bold text-white dark:bg-sky-500">
                        {getInitials(com.name)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {com.name}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          c/{com.slug}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">
                        {com.category} · {com.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 text-right text-xs">
                    <div>
                      <p className="text-slate-400 dark:text-slate-500">Members</p>
                      <p className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCount(com.memberCount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400 dark:text-slate-500">Posts</p>
                      <p className="font-mono text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        {formatCount(com.postCount)}
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Rank Ladder & Badges */}
      {tab === 'ranks' && (
        <section className="space-y-6">
          {/* Verified Creator Crest & Benefits */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-start gap-3.5">
                <VerifiedCreatorBadge verified size="lg" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Aqua Verified Creator Program
                    </h2>
                    {profile?.isVerifiedCreator && (
                      <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                        · Active on your account
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Creators recognized for original manga, software builds, or consistent community leadership receive the sculpted Aqua Creator Crest and platform perks.
                  </p>
                </div>
              </div>
              {profile?.isVerifiedCreator && (
                <Link
                  to="/settings"
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Customize Title
                </Link>
              )}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {VERIFIED_CREATOR_BENEFITS.map((perk) => (
                <div
                  key={perk.id}
                  className="rounded-lg border border-slate-200 bg-[#f6f8fb] p-3.5 dark:border-slate-800 dark:bg-[#070b12]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {perk.title}
                    </h3>
                    <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-400">
                      {perk.highlight}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {perk.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* 7-Tier Rank Progression */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Reputation Rank Ladder
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Advance through seven community tiers by publishing discussions, earning upvotes, and helping fellow members.
            </p>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {COMMUNITY_RANKS.map((tier) => {
                const isCurrentTier = myRank?.current.level === tier.level;
                const isUnlocked = Boolean(
                  profile && (profile.reputation || 0) >= tier.minReputation,
                );
                return (
                  <div
                    key={tier.level}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 ${
                      isCurrentTier ? 'bg-sky-50/40 px-3 -mx-3 rounded-lg dark:bg-sky-950/20' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-12 font-mono text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                        Tier {tier.level}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`text-sm font-semibold ${tier.accentClass}`}>
                            {tier.title}
                          </span>
                          {isCurrentTier && (
                            <span className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                              · Current Tier
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {tier.summary}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        {tier.minReputation}+ rep
                      </span>
                      {profile &&
                        (isUnlocked ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Lock className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 11-Badge Achievement Catalog */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Achievement Milestones ({ACHIEVEMENT_CATALOG.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Unlocked automatically as your contributions grow across Aqua Community.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', 'Writing', 'Building', 'Community', 'Curation', 'Reputation'] as const).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setBadgeCategory(cat)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        badgeCategory === cat
                          ? 'bg-sky-600 text-white dark:bg-sky-500'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cat}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredBadges.map((badge) => {
                const earned = myAchievements.earnedList.find((e) => e.id === badge.id);
                return (
                  <div
                    key={badge.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      earned
                        ? 'border-sky-300 bg-sky-50/40 dark:border-sky-800/70 dark:bg-sky-950/20'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                          {badge.category}
                        </p>
                        <h3 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {badge.label}
                        </h3>
                      </div>
                      {earned ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Lock className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                      )}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {badge.description}
                    </p>
                    <p className="mt-3 text-xs font-medium text-sky-700 dark:text-sky-400">
                      {earned
                        ? `Unlocked ${new Date(earned.earnedAt).toLocaleDateString()}`
                        : `Requirement: ${badge.milestoneHint}`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
