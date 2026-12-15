import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  Clock,
  Crown,
  ExternalLink,
  Eye,
  LayoutGrid,
  Link2,
  Lock,
  Palette,
  Pin,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Unlock,
  Upload,
  UserMinus,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { getInitials, timeAgo } from '../lib/format';
import {
  POST_TYPES,
  POST_TYPE_LABELS,
  REPORT_PRIORITIES,
  REPORT_STATUSES,
  type PostType,
  type ReportPriority,
  type ReportResolutionAction,
  type ReportStatus,
} from '../shared/taxonomy';
import { isSafeAssetOrHttpUrl } from '../shared/validators';
import type {
  Community,
  CommunityCustomLink,
  CommunityRule,
  ModLogItem,
  Post,
  ReportItem,
} from '../shared/types';
import { EmptyState } from '../components/ui/EmptyState';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { SeoHead } from '../components/seo/SeoHead';

interface MemberRow {
  uid: string;
  username: string;
  displayName: string;
  role: 'member' | 'moderator' | 'owner';
  status: 'active' | 'pending' | 'banned' | 'muted';
  joinedAt: string;
}

export function CommunityManagePage() {
  const { slug } = useParams<{ slug: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'settings' | 'queue' | 'members' | 'reports' | 'logs'>('settings');
  const [community, setCommunity] = useState<Community | null>(null);
  const [pendingPosts, setPendingPosts] = useState<Post[]>([]);
  const [allPosts, setAllPosts] = useState<Post[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [modLogs, setModLogs] = useState<ModLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  // Settings & Branding Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [flairs, setFlairs] = useState<string[]>([]);
  const [newFlair, setNewFlair] = useState('');
  const [isArchived, setIsArchived] = useState(false);
  const [accentColor, setAccentColor] = useState('#0284c7');
  const [memberLabel, setMemberLabel] = useState('');
  const [defaultSort, setDefaultSort] = useState<'hot' | 'new' | 'top'>('hot');
  const [layoutDensity, setLayoutDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [requireFlair, setRequireFlair] = useState(false);
  const [postingGuideline, setPostingGuideline] = useState('');
  const [customLinks, setCustomLinks] = useState<CommunityCustomLink[]>([]);
  const [visibility, setVisibility] = useState<'public' | 'restricted' | 'private'>('public');
  const [joinPolicy, setJoinPolicy] = useState<'open' | 'approval_required'>('open');
  const [postApprovalRequired, setPostApprovalRequired] = useState(false);
  const [allowedPostTypes, setAllowedPostTypes] = useState<PostType[]>([...POST_TYPES]);
  const [rules, setRules] = useState<CommunityRule[]>([]);
  const [uploadingAsset, setUploadingAsset] = useState<'icon' | 'banner' | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Posts & Queue Filters
  const [postFilter, setPostFilter] = useState<'pending' | 'all'>('pending');
  const [flairEdits, setFlairEdits] = useState<Record<string, string>>({});
  const [deletePostTarget, setDeletePostTarget] = useState<Post | null>(null);

  // Member Filters & Transfer Ownership
  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState<'all' | 'active' | 'pending' | 'muted' | 'banned'>('all');
  const [transferTarget, setTransferTarget] = useState<MemberRow | null>(null);

  // Report Triage Filters & Modal
  const [reportStatusFilter, setReportStatusFilter] = useState<'all' | ReportStatus>('all');
  const [reportPriorityFilter, setReportPriorityFilter] = useState<'all' | ReportPriority>('all');
  const [reportSearch, setReportSearch] = useState('');
  const [triageReport, setTriageReport] = useState<ReportItem | null>(null);
  const [triageStatus, setTriageStatus] = useState<'resolved' | 'dismissed'>('resolved');
  const [triageAction, setTriageAction] = useState<ReportResolutionAction>('none');
  const [triageNote, setTriageNote] = useState('');
  const [triageBulk, setTriageBulk] = useState(true);

  // Delete Community Modal
  const [deleteCommunityOpen, setDeleteCommunityOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        community: Community;
        pendingPosts: Post[];
        allPosts?: Post[];
        members: MemberRow[];
        reports: ReportItem[];
        modLogs: ModLogItem[];
      }>(`/api/communities/${slug}/manage`);
      setCommunity(data.community);
      setPendingPosts(data.pendingPosts || []);
      setAllPosts(data.allPosts || data.pendingPosts || []);
      setMembers(data.members || []);
      setReports(data.reports || []);
      setModLogs(data.modLogs || []);

      setName(data.community.name);
      setDescription(data.community.description);
      setIconUrl(data.community.iconUrl || '');
      setBannerUrl(data.community.bannerUrl || '');
      setWelcomeMessage(data.community.welcomeMessage || '');
      setFlairs(data.community.flairs || []);
      setIsArchived(Boolean(data.community.isArchived));
      setAccentColor(data.community.accentColor || '#0284c7');
      setMemberLabel(data.community.memberLabel || '');
      setDefaultSort(data.community.defaultSort || 'hot');
      setLayoutDensity(data.community.layoutDensity || 'comfortable');
      setRequireFlair(Boolean(data.community.requireFlair));
      setPostingGuideline(data.community.postingGuideline || '');
      setCustomLinks(data.community.customLinks || []);
      setVisibility(data.community.visibility);
      setJoinPolicy(data.community.joinPolicy);
      setPostApprovalRequired(data.community.postApprovalRequired);
      setAllowedPostTypes(data.community.allowedPostTypes);
      setRules(data.community.rules);
    } catch (err: any) {
      setError(err?.message || 'Unable to access community management');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUploadBrandImage = async (
    kind: 'icon' | 'banner',
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(kind);
    setError('');
    try {
      const uploaded = await uploadMediaFile(file);
      if (kind === 'icon') setIconUrl(uploaded.url);
      else setBannerUrl(uploaded.url);
    } catch (err: any) {
      setError(err?.message || 'Failed to upload image');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleAddFlair = () => {
    const trimmed = newFlair.trim().slice(0, 40);
    if (!trimmed || flairs.includes(trimmed) || flairs.length >= 15) return;
    setFlairs((prev) => [...prev, trimmed]);
    setNewFlair('');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug) return;
    setSavedNotice('');
    setError('');
    setSavingSettings(true);
    try {
      await apiFetch(`/api/communities/${slug}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          description,
          iconUrl: iconUrl.trim(),
          bannerUrl: bannerUrl.trim(),
          welcomeMessage: welcomeMessage.trim(),
          flairs,
          isArchived,
          accentColor: /^#[0-9a-fA-F]{6}$/.test(accentColor.trim()) ? accentColor.trim() : '#0284c7',
          memberLabel: memberLabel.trim(),
          defaultSort,
          layoutDensity,
          requireFlair,
          postingGuideline: postingGuideline.trim(),
          customLinks: customLinks
            .filter((l) => l.label.trim() && l.url.trim())
            .map((l) => ({ id: l.id, label: l.label.trim(), url: l.url.trim() })),
          visibility,
          joinPolicy,
          postApprovalRequired,
          allowedPostTypes,
          rules,
        }),
      });
      setSavedNotice('Community settings and customization saved.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Save failed');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleModPost = async (
    postId: string,
    action: 'approve' | 'remove' | 'pin' | 'unpin' | 'lock' | 'unlock' | 'delete' | 'flair',
    flairValue?: string,
  ) => {
    setActionBusy(true);
    try {
      await apiFetch(`/api/communities/${slug}/mod/posts/${postId}`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(action === 'flair' ? { flair: flairValue ?? '' } : {}),
        }),
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Post moderation action failed');
    } finally {
      setActionBusy(false);
    }
  };

  const handleModMember = async (targetUid: string, action: string) => {
    setActionBusy(true);
    try {
      await apiFetch(`/api/communities/${slug}/mod/members/${targetUid}`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Member action failed');
    } finally {
      setActionBusy(false);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    payload: {
      status: ReportStatus;
      resolutionAction?: ReportResolutionAction;
      resolutionNote?: string;
      bulkForTarget?: boolean;
    },
  ) => {
    setActionBusy(true);
    setError('');
    try {
      await apiFetch(`/api/communities/${slug}/reports/${reportId}`, {
        method: 'POST',
        body: JSON.stringify({
          status: payload.status,
          resolutionAction: payload.resolutionAction || 'none',
          resolutionNote: payload.resolutionNote || '',
          bulkForTarget: Boolean(payload.bulkForTarget),
        }),
      });
      setTriageReport(null);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Unable to update report');
    } finally {
      setActionBusy(false);
    }
  };

  const openTriageModal = (rep: ReportItem) => {
    setTriageReport(rep);
    setTriageStatus('resolved');
    setTriageAction(
      rep.targetType === 'post' || rep.targetType === 'comment' ? 'content_removed' : 'none',
    );
    setTriageNote('');
    setTriageBulk(true);
  };

  const handleDeleteCommunity = async () => {
    if (!community || deleteConfirmText.trim().toLowerCase() !== community.slug) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/communities/${community.slug}`, { method: 'DELETE' });
      setDeleteCommunityOpen(false);
      navigate('/c');
    } catch (err: any) {
      setError(err?.message || 'Unable to delete community');
      setDeleteCommunityOpen(false);
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <>
        <SeoHead
          title={slug ? `Manage c/${slug}` : 'Community Moderation'}
          description="Loading community moderation and settings workspace."
          noIndex
        />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </>
    );
  }

  if (!community) {
    return (
      <>
        <SeoHead
          title="Moderation Unavailable"
          description={error || 'You must be an owner or moderator of this community.'}
          noIndex
        />
        <EmptyState
          title="Moderation workspace unavailable"
          description={error || 'You must be an owner or moderator of this community.'}
          actionLabel="Back to Community"
          actionTo={`/c/${slug}`}
        />
      </>
    );
  }

  const isOwnerOrAdmin =
    profile?.role === 'admin' ||
    community.ownerUid === profile?.uid ||
    community.membershipRole === 'owner';

  const openReportsCount = reports.filter(
    (r) => r.status === 'open' || r.status === 'in_review',
  ).length;
  const displayedPosts = postFilter === 'pending' ? pendingPosts : allPosts;

  const priorityRank: Record<ReportPriority, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  const activeTargetCounts = reports.reduce<Record<string, number>>((acc, r) => {
    if (r.status === 'open' || r.status === 'in_review') {
      const key = `${r.targetType}:${r.targetId}`;
      acc[key] = (acc[key] || 0) + 1;
    }
    return acc;
  }, {});
  const filteredReports = reports
    .filter((r) => {
      if (reportStatusFilter !== 'all' && r.status !== reportStatusFilter) return false;
      if (reportPriorityFilter !== 'all' && (r.priority || 'medium') !== reportPriorityFilter) return false;
      if (reportSearch.trim()) {
        const q = reportSearch.trim().toLowerCase();
        const hay = `${r.reason} ${r.details} ${r.targetTitle || ''} ${r.targetPreview || ''} ${r.reporterUsername} ${r.targetAuthorUsername || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aActive = a.status === 'open' || a.status === 'in_review' ? 0 : 1;
      const bActive = b.status === 'open' || b.status === 'in_review' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      const pDiff = priorityRank[a.priority || 'medium'] - priorityRank[b.priority || 'medium'];
      if (pDiff !== 0) return pDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });

  const filteredMembers = members.filter((m) => {
    if (memberStatusFilter !== 'all' && m.status !== memberStatusFilter) return false;
    if (memberSearch.trim()) {
      const q = memberSearch.trim().toLowerCase();
      if (
        !m.username.toLowerCase().includes(q) &&
        !m.displayName.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <SeoHead
        title={`Manage c/${community.slug} — ${community.name}`}
        description={`Moderation workspace, branding, member controls, and audit logs for ${community.name}.`}
        noIndex
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to={`/c/${community.slug}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to c/{community.slug}
          </Link>
          <div className="mt-1 flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              Manage {community.name}
            </h1>
            {isOwnerOrAdmin && (
              <span className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                <Crown className="h-3 w-3" /> Owner Controls
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {([
            ['settings', 'Settings & Branding'],
            ['queue', `Posts (${allPosts.length})`],
            ['members', `Members (${members.length})`],
            ['reports', `Reports (${openReportsCount})`],
            ['logs', 'Mod Logs'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Members</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {community.memberCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Published Posts</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {community.postCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Approval</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {pendingPosts.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Open Reports</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {openReportsCount}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === 'settings' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            {savedNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                {savedNotice}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Visibility
                </label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="public">Public</option>
                  <option value="restricted">Restricted</option>
                  <option value="private">Private</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Description
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {/* Community Branding */}
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Branding & Announcement
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Community Icon URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={iconUrl}
                      onChange={(e) => setIconUrl(e.target.value)}
                      placeholder="https://... or upload image"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === 'icon' ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => handleUploadBrandImage('icon', e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {iconUrl && isSafeAssetOrHttpUrl(iconUrl) && (
                    <img
                      src={iconUrl}
                      alt="Icon preview"
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                    />
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Community Banner URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={bannerUrl}
                      onChange={(e) => setBannerUrl(e.target.value)}
                      placeholder="https://... or upload banner"
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingAsset === 'banner' ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => handleUploadBrandImage('banner', e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {bannerUrl && isSafeAssetOrHttpUrl(bannerUrl) && (
                    <img
                      src={bannerUrl}
                      alt="Banner preview"
                      referrerPolicy="no-referrer"
                      className="h-16 w-full rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Pinned Welcome / Announcement Message (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={welcomeMessage}
                  onChange={(e) => setWelcomeMessage(e.target.value)}
                  placeholder="Share community announcements, weekly episode threads, or contributor instructions..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Custom Post Flairs */}
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Tag className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Custom Post Flairs ({flairs.length}/15)
                </h2>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={40}
                  value={newFlair}
                  onChange={(e) => setNewFlair(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddFlair();
                    }
                  }}
                  placeholder="Add flair tag (e.g., Episode Thread, Showcase, Help)"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddFlair}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
              {flairs.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {flairs.map((fl) => (
                    <span
                      key={fl}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {fl}
                      <button
                        type="button"
                        onClick={() => setFlairs((prev) => prev.filter((item) => item !== fl))}
                        aria-label={`Remove flair ${fl}`}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Theme, Appearance & Live Preview */}
            <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Palette className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Theme, Member Identity &amp; Feed Defaults
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">Live header preview below</span>
              </div>

              {/* Live Header Preview */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60">
                <div
                  className="h-20 w-full"
                  style={{
                    background: `linear-gradient(120deg, ${accentColor || '#0284c7'} 0%, #0f172a 100%)`,
                  }}
                >
                  {bannerUrl && isSafeAssetOrHttpUrl(bannerUrl) && (
                    <img
                      src={bannerUrl}
                      alt="Banner live preview"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="flex items-center gap-3">
                    {iconUrl && isSafeAssetOrHttpUrl(iconUrl) ? (
                      <img
                        src={iconUrl}
                        alt={name || community.name}
                        referrerPolicy="no-referrer"
                        className="-mt-8 h-12 w-12 rounded-xl border-2 border-white object-cover dark:border-slate-900"
                      />
                    ) : (
                      <div
                        className="-mt-8 flex h-12 w-12 items-center justify-center rounded-xl border-2 border-white text-sm font-bold text-white dark:border-slate-900"
                        style={{ backgroundColor: accentColor || '#0284c7' }}
                      >
                        {getInitials(name || community.name)}
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {name || community.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        c/{community.slug} · {community.memberCount} {memberLabel.trim() || 'members'} · {defaultSort.toUpperCase()} / {layoutDensity}
                      </p>
                    </div>
                  </div>
                  <span
                    className="rounded-lg px-3 py-1 text-xs font-medium text-white"
                    style={{ backgroundColor: accentColor || '#0284c7' }}
                  >
                    Join Community
                  </span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Accent Color
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {['#0284c7', '#0d9488', '#4f46e5', '#9333ea', '#db2777', '#d97706', '#059669', '#dc2626'].map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setAccentColor(swatch)}
                        aria-label={`Select accent ${swatch}`}
                        className={`h-7 w-7 rounded-full border-2 transition-transform ${
                          accentColor.toLowerCase() === swatch
                            ? 'scale-110 border-slate-900 dark:border-white'
                            : 'border-transparent hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    ))}
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#0284c7'}
                      onChange={(e) => setAccentColor(e.target.value)}
                      aria-label="Custom accent color picker"
                      className="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      maxLength={7}
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      placeholder="#0284c7"
                      className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Custom Member Label (optional, e.g. Builders, Nakama, Readers)
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={memberLabel}
                    onChange={(e) => setMemberLabel(e.target.value)}
                    placeholder="members"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Default Feed Sort
                  </label>
                  <select
                    value={defaultSort}
                    onChange={(e) => setDefaultSort(e.target.value as 'hot' | 'new' | 'top')}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="hot">Hot (most active)</option>
                    <option value="new">New (latest first)</option>
                    <option value="top">Top (highest score)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <LayoutGrid className="h-3.5 w-3.5 text-slate-400" />
                    Default Post Density
                  </label>
                  <select
                    value={layoutDensity}
                    onChange={(e) => setLayoutDensity(e.target.value as 'comfortable' | 'compact')}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="comfortable">Comfortable cards</option>
                    <option value="compact">Compact stream</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Composer Posting Guide (shown in Create Post when posting to this community)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={postingGuideline}
                  onChange={(e) => setPostingGuideline(e.target.value)}
                  placeholder="Remind members what to include in titles, spoiler formatting, or source links..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Sidebar Resource Links */}
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Link2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Sidebar Resource Links ({customLinks.length}/5)
                </h2>
                <button
                  type="button"
                  disabled={customLinks.length >= 5}
                  onClick={() =>
                    setCustomLinks((prev) =>
                      prev.length >= 5
                        ? prev
                        : [...prev, { id: `lnk_${Date.now()}`, label: '', url: '' }],
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Link
                </button>
              </div>
              {customLinks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add up to 5 external links (Docs, Wiki, GitHub, Official Site) to display in your community sidebar.
                </p>
              ) : (
                <div className="space-y-2">
                  {customLinks.map((lnk, idx) => (
                    <div
                      key={lnk.id}
                      className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_2fr_auto] dark:border-slate-800"
                    >
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={40}
                        placeholder="Label (e.g. Wiki)"
                        value={lnk.label}
                        onChange={(e) =>
                          setCustomLinks((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <input
                        type="url"
                        required
                        maxLength={500}
                        placeholder="https://..."
                        value={lnk.url}
                        onChange={(e) =>
                          setCustomLinks((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item)),
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setCustomLinks((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-lg p-2 text-slate-400 hover:text-red-600"
                        aria-label="Remove link"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Policy & Archive Toggles */}
            <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Join Policy
                </label>
                <select
                  value={joinPolicy}
                  onChange={(e) => setJoinPolicy(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="open">Open</option>
                  <option value="approval_required">Approval Required</option>
                </select>
              </div>
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={postApprovalRequired}
                    onChange={(e) => setPostApprovalRequired(e.target.checked)}
                  />
                  Require moderator approval before new posts go live
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={requireFlair}
                    onChange={(e) => setRequireFlair(e.target.checked)}
                  />
                  Require a flair tag on every new post
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={isArchived}
                    onChange={(e) => setIsArchived(e.target.checked)}
                  />
                  <span className="inline-flex items-center gap-1">
                    <Archive className="h-3.5 w-3.5 text-amber-600" />
                    Archive community (read-only for non-owners)
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Allowed Post Formats
              </label>
              <div className="flex flex-wrap gap-2">
                {POST_TYPES.map((pt) => {
                  const checked = allowedPostTypes.includes(pt);
                  return (
                    <label
                      key={pt}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setAllowedPostTypes((prev) =>
                            checked
                              ? prev.length > 1
                                ? prev.filter((x) => x !== pt)
                                : prev
                              : [...prev, pt],
                          );
                        }}
                      />
                      {POST_TYPE_LABELS[pt]}
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Community Rules
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setRules((prev) => [
                      ...prev,
                      { id: `rule_${Date.now()}`, title: '', description: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Rule
                </button>
              </div>

              {rules.map((rule, idx) => (
                <div
                  key={rule.id}
                  className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_2fr_auto] dark:border-slate-800"
                >
                  <input
                    type="text"
                    required
                    placeholder="Rule title"
                    value={rule.title}
                    onChange={(e) =>
                      setRules((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)),
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Rule description"
                    value={rule.description}
                    onChange={(e) =>
                      setRules((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)),
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-lg p-2 text-slate-400 hover:text-red-600"
                    aria-label="Remove rule"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
              >
                {savingSettings ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>

          {/* Owner-Only Danger Zone */}
          {isOwnerOrAdmin && (
            <div className="rounded-xl border border-red-200 bg-red-50/50 p-6 dark:border-red-900/50 dark:bg-red-950/20">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-red-800 dark:text-red-300">
                    <AlertTriangle className="h-4 w-4" />
                    Danger Zone — Delete Community
                  </h2>
                  <p className="mt-1 text-xs text-red-700/90 dark:text-red-300/80">
                    Permanently remove <span className="font-mono font-semibold">c/{community.slug}</span> from Aqua Community. This action cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmText('');
                    setDeleteCommunityOpen(true);
                  }}
                  className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
                >
                  Delete Community
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'queue' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Manage community posts, pins, locks, and flairs
            </span>
            <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPostFilter('pending')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  postFilter === 'pending'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Pending ({pendingPosts.length})
              </button>
              <button
                type="button"
                onClick={() => setPostFilter('all')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  postFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                All Posts ({allPosts.length})
              </button>
            </div>
          </div>

          {displayedPosts.length === 0 ? (
            <EmptyState
              title={postFilter === 'pending' ? 'Approval queue is clear' : 'No posts in this community'}
              description={
                postFilter === 'pending'
                  ? 'All submitted posts in this community have been reviewed.'
                  : 'New posts in this community will appear here for moderation.'
              }
            />
          ) : (
            displayedPosts.map((p) => (
              <div
                key={p.id}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>@{p.authorUsername}</span>
                      <span>·</span>
                      <span>{p.postType}</span>
                      <span>·</span>
                      <span
                        className={`font-medium capitalize ${
                          p.approvalStatus === 'approved'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : p.approvalStatus === 'pending'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {p.approvalStatus}
                      </span>
                      {p.isPinned && <span className="font-semibold text-sky-600">Pinned</span>}
                      {p.isLocked && <span className="font-semibold text-amber-600">Locked</span>}
                      {p.flair && (
                        <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] dark:border-slate-700">
                          {p.flair}
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/c/${community.slug}/post/${p.id}`}
                      className="mt-1 block font-semibold text-slate-900 hover:underline dark:text-slate-100"
                    >
                      {p.title}
                    </Link>
                    {p.body && (
                      <p className="mt-1 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">
                        {p.body}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {p.approvalStatus !== 'approved' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleModPost(p.id, 'approve')}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                    )}
                    {p.approvalStatus !== 'removed' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleModPost(p.id, 'remove')}
                        className="rounded-lg border border-amber-200 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-900/50 dark:text-amber-300 dark:hover:bg-amber-950/40"
                      >
                        Remove
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleModPost(p.id, p.isPinned ? 'unpin' : 'pin')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Pin className="h-3.5 w-3.5" />
                      {p.isPinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleModPost(p.id, p.isLocked ? 'unlock' : 'lock')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {p.isLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      {p.isLocked ? 'Unlock' : 'Lock'}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => setDeletePostTarget(p)}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Quick Flair Editor */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Flair:</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={flairEdits[p.id] ?? p.flair ?? ''}
                    onChange={(e) =>
                      setFlairEdits((prev) => ({ ...prev, [p.id]: e.target.value }))
                    }
                    placeholder="Assign flair..."
                    className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {flairs.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        setFlairEdits((prev) => ({ ...prev, [p.id]: e.target.value }));
                      }}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="">Quick preset...</option>
                      {flairs.map((fl) => (
                        <option key={fl} value={fl}>
                          {fl}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleModPost(p.id, 'flair', flairEdits[p.id] ?? p.flair ?? '')}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-sky-600 hover:bg-slate-50 dark:border-slate-700 dark:text-sky-400 dark:hover:bg-slate-800"
                  >
                    Save Flair
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'members' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search members by @username or name..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-9 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <select
              value={memberStatusFilter}
              onChange={(e) => setMemberStatusFilter(e.target.value as any)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="muted">Muted</option>
              <option value="banned">Banned</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMembers.map((m) => (
                  <tr key={m.uid}>
                    <td className="px-4 py-3">
                      <Link
                        to={`/u/${m.username}`}
                        className="font-medium text-slate-900 hover:underline dark:text-slate-100"
                      >
                        @{m.username}
                      </Link>
                      <p className="text-xs text-slate-500">{m.displayName}</p>
                    </td>
                    <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">{m.role}</td>
                    <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">{m.status}</td>
                    <td className="px-4 py-3 text-right">
                      {m.role !== 'owner' && (
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {m.status === 'pending' && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => handleModMember(m.uid, 'approve_join')}
                              className="rounded bg-emerald-600 px-2.5 py-1 text-xs text-white"
                            >
                              Approve
                            </button>
                          )}
                          {isOwnerOrAdmin && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() =>
                                handleModMember(
                                  m.uid,
                                  m.role === 'moderator' ? 'demote_mod' : 'promote_mod',
                                )
                              }
                              className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              {m.role === 'moderator' ? 'Remove Mod' : 'Make Mod'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              handleModMember(m.uid, m.status === 'muted' ? 'unmute' : 'mute')
                            }
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {m.status === 'muted' ? 'Unmute' : 'Mute'}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() =>
                              handleModMember(m.uid, m.status === 'banned' ? 'unban' : 'ban')
                            }
                            className="rounded bg-red-600 px-2.5 py-1 text-xs text-white"
                          >
                            {m.status === 'banned' ? 'Unban' : 'Ban'}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleModMember(m.uid, 'kick')}
                            title="Remove member from community"
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:text-red-600 dark:border-slate-700 dark:text-slate-300"
                          >
                            <UserMinus className="h-3 w-3" /> Kick
                          </button>
                          {isOwnerOrAdmin && m.status === 'active' && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => setTransferTarget(m)}
                              className="inline-flex items-center gap-1 rounded border border-sky-200 px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50 dark:border-sky-900 dark:text-sky-300 dark:hover:bg-sky-950/40"
                            >
                              <Crown className="h-3 w-3" /> Transfer Owner
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          {/* Triage Summary Row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Open Queue</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {reports.filter((r) => r.status === 'open').length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">In Review</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400">
                {reports.filter((r) => r.status === 'in_review').length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Urgent Active</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-red-600 dark:text-red-400">
                {
                  reports.filter(
                    (r) =>
                      (r.status === 'open' || r.status === 'in_review') &&
                      (r.priority === 'critical' || r.priority === 'high'),
                  ).length
                }
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Resolved / Dismissed</p>
              <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {reports.filter((r) => r.status === 'resolved' || r.status === 'dismissed').length}
              </p>
            </div>
          </div>

          {/* Triage Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                placeholder="Search reports, target title, or @username..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              value={reportStatusFilter}
              onChange={(e) => setReportStatusFilter(e.target.value as 'all' | ReportStatus)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All statuses</option>
              {REPORT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st === 'in_review' ? 'In Review' : st.charAt(0).toUpperCase() + st.slice(1)}
                </option>
              ))}
            </select>

            <select
              value={reportPriorityFilter}
              onChange={(e) => setReportPriorityFilter(e.target.value as 'all' | ReportPriority)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium capitalize text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">All priorities</option>
              {REPORT_PRIORITIES.map((p) => (
                <option key={p} value={p} className="capitalize">
                  {p}
                </option>
              ))}
            </select>
          </div>

          {filteredReports.length === 0 ? (
            <EmptyState
              title="No matching reports"
              description="Reported posts, comments, or community issues matching your filters will appear here."
            />
          ) : (
            filteredReports.map((rep) => {
              const repPriority = rep.priority || 'medium';
              const targetKey = `${rep.targetType}:${rep.targetId}`;
              const dupCount = activeTargetCounts[targetKey] || 0;
              const isActive = rep.status === 'open' || rep.status === 'in_review';
              const priorityColor =
                repPriority === 'critical'
                  ? 'text-red-600 dark:text-red-400'
                  : repPriority === 'high'
                    ? 'text-amber-600 dark:text-amber-400'
                    : repPriority === 'medium'
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400';

              return (
                <div
                  key={rep.id}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className={`font-semibold uppercase tracking-wide ${priorityColor}`}>
                          {repPriority}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{rep.targetType}</span>
                        <span aria-hidden="true">·</span>
                        <span>Reported by @{rep.reporterUsername}</span>
                        <span aria-hidden="true">·</span>
                        <span>{timeAgo(rep.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold capitalize ${
                            rep.status === 'resolved'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : rep.status === 'in_review'
                                ? 'text-sky-600 dark:text-sky-400'
                                : rep.status === 'dismissed'
                                  ? 'text-slate-500'
                                  : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {rep.status === 'in_review' ? 'In Review' : rep.status}
                        </span>
                        {isActive && dupCount > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-red-600 dark:text-red-400">
                              {dupCount} active reports on this target
                            </span>
                          </>
                        )}
                      </div>

                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {rep.reason}
                      </p>

                      {(rep.targetTitle || rep.targetPreview) && (
                        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {rep.targetTitle || `${rep.targetType} ${rep.targetId}`}
                              {rep.targetAuthorUsername ? ` · by @${rep.targetAuthorUsername}` : ''}
                            </span>
                            {rep.targetLink && (
                              <Link
                                to={rep.targetLink}
                                className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                              >
                                <Eye className="h-3 w-3" /> View Target
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                            )}
                          </div>
                          {rep.targetPreview && (
                            <p className="mt-1 line-clamp-2 text-slate-600 dark:text-slate-400">
                              {rep.targetPreview}
                            </p>
                          )}
                        </div>
                      )}

                      {rep.details && (
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {rep.details}
                        </p>
                      )}

                      {!isActive && (rep.resolvedByUsername || rep.resolutionNote || rep.resolutionAction) && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Handled{rep.resolvedByUsername ? ` by @${rep.resolvedByUsername}` : ''}
                          {rep.resolutionAction && rep.resolutionAction !== 'none'
                            ? ` · Action: ${rep.resolutionAction.replace(/_/g, ' ')}`
                            : ''}
                          {rep.resolutionNote ? ` · Note: "${rep.resolutionNote}"` : ''}
                        </p>
                      )}
                    </div>

                    {isActive && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {rep.status === 'open' && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleResolveReport(rep.id, { status: 'in_review' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 whitespace-nowrap dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300"
                          >
                            <Clock className="h-3.5 w-3.5" /> In Review
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => openTriageModal(rep)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" /> Resolve &amp; Act
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            handleResolveReport(rep.id, {
                              status: 'dismissed',
                              bulkForTarget: dupCount > 1,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <X className="h-3.5 w-3.5" /> Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'logs' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {modLogs.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">No moderation events logged yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {modLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">@{log.actorUsername}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">{log.action}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Delete Post Confirmation */}
      <ConfirmModal
        open={Boolean(deletePostTarget)}
        onClose={() => setDeletePostTarget(null)}
        onConfirm={async () => {
          if (!deletePostTarget) return;
          await handleModPost(deletePostTarget.id, 'delete');
          setDeletePostTarget(null);
        }}
        title="Delete post from community?"
        description={`Permanently soft-delete "${deletePostTarget?.title || ''}"?`}
        confirmLabel="Delete Post"
        danger
        loading={actionBusy}
      />

      {/* Transfer Ownership Confirmation */}
      <ConfirmModal
        open={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        onConfirm={async () => {
          if (!transferTarget) return;
          await handleModMember(transferTarget.uid, 'transfer_owner');
          setTransferTarget(null);
        }}
        title="Transfer community ownership?"
        description={`Transfer full ownership of c/${community.slug} to @${transferTarget?.username || ''}? Your role will become moderator.`}
        confirmLabel="Transfer Ownership"
        danger
        loading={actionBusy}
      />

      {/* Delete Community Modal with Slug Confirmation */}
      {deleteCommunityOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setDeleteCommunityOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-red-700 dark:text-red-400">
              Delete c/{community.slug}?
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Type <span className="font-mono font-semibold">{community.slug}</span> below to permanently delete this community.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={community.slug}
              className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteCommunityOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  actionBusy || deleteConfirmText.trim().toLowerCase() !== community.slug
                }
                onClick={handleDeleteCommunity}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {actionBusy ? 'Deleting...' : 'Delete Forever'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Resolve Report & Content Moderation Modal */}
      <Modal
        open={Boolean(triageReport)}
        onClose={() => setTriageReport(null)}
        title="Resolve Report & Apply Action"
        maxWidth="max-w-lg"
      >
        {triageReport && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleResolveReport(triageReport.id, {
                status: triageStatus,
                resolutionAction: triageStatus === 'resolved' ? triageAction : 'none',
                resolutionNote: triageNote.trim(),
                bulkForTarget: triageBulk,
              });
            }}
            className="space-y-4"
          >
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {triageReport.reason}
              </p>
              {triageReport.targetTitle && (
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  Target: {triageReport.targetTitle}
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Decision Status
                </label>
                <select
                  value={triageStatus}
                  onChange={(e) => setTriageStatus(e.target.value as 'resolved' | 'dismissed')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="resolved">Resolved (Action Taken / Confirmed)</option>
                  <option value="dismissed">Dismissed (No Violation)</option>
                </select>
              </div>

              {triageStatus === 'resolved' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Content Enforcement
                  </label>
                  <select
                    value={triageAction}
                    onChange={(e) => setTriageAction(e.target.value as ReportResolutionAction)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="none">No content change (log only)</option>
                    {(triageReport.targetType === 'post' ||
                      triageReport.targetType === 'comment') && (
                      <>
                        <option value="content_removed">Remove from feed</option>
                        <option value="content_deleted">Soft-delete content</option>
                      </>
                    )}
                    {triageReport.targetType === 'post' && (
                      <option value="thread_locked">Lock post comments</option>
                    )}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Resolution Note (shared in audit log &amp; reporter status)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={triageNote}
                onChange={(e) => setTriageNote(e.target.value)}
                placeholder="Explain the moderation decision clearly..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={triageBulk}
                onChange={(e) => setTriageBulk(e.target.checked)}
                className="rounded border-slate-300"
              />
              Also close all open reports targeting this same item in bulk
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTriageReport(null)}
                disabled={actionBusy}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <ShieldAlert className="h-4 w-4" />
                {actionBusy ? 'Saving...' : 'Confirm Decision'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
