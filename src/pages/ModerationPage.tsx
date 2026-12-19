import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  Clock,
  History,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
  TicketCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { getInitials, timeAgo } from '../lib/format';
import { ACHIEVEMENT_CATALOG, getUserPolicyStatus } from '../shared/ranks';
import { REPORT_RESOLUTION_ACTIONS, type ReportResolutionAction, type ReportStatus } from '../shared/taxonomy';
import type {
  AnnouncementItem,
  Community,
  ModLogItem,
  ReportItem,
  SupportTicket,
  UserProfile,
} from '../shared/types';
import { isSafeAssetOrHttpUrl } from '../shared/validators';
import { SeoHead } from '../components/seo/SeoHead';
import {
  ROLE_FLAIR_PRESETS,
  VERIFIED_CREATOR_LABELS,
  VerifiedCreatorBadge,
} from '../components/ui/CreatorBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';

interface AdminOverviewResponse {
  stats: {
    users: number;
    communities: number;
    posts: number;
    openReports: number;
    openTickets: number;
  };
  users: UserProfile[];
  communities: Community[];
  reports: ReportItem[];
  tickets: SupportTicket[];
  announcements: AnnouncementItem[];
  auditLogs: ModLogItem[];
}

type ModTab = 'reports' | 'members' | 'tickets' | 'announcements' | 'audit';
type MemberFilter = 'all' | 'verified' | 'flagged' | 'restricted';

const RESOLUTION_LABELS: Record<ReportResolutionAction, string> = {
  none: 'No content change',
  content_removed: 'Hide from feed (Removed)',
  content_deleted: 'Soft-delete content',
  thread_locked: 'Lock comment thread',
};

const REPORT_STATUS_COLORS: Record<ReportStatus, string> = {
  open: 'text-amber-700 dark:text-amber-300',
  in_review: 'text-sky-700 dark:text-sky-300',
  resolved: 'text-emerald-700 dark:text-emerald-400',
  dismissed: 'text-slate-500 dark:text-slate-400',
};

export function ModerationPage() {
  const { profile, loading: authLoading } = useAuth();
  const isAdmin = profile?.role === 'admin';

  const [tab, setTab] = useState<ModTab>('reports');
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Reports state
  const [reportFilter, setReportFilter] = useState<'active' | ReportStatus | 'all'>('active');
  const [reportQuery, setReportQuery] = useState('');
  const [resolvingReport, setResolvingReport] = useState<ReportItem | null>(null);
  const [resolveStatus, setResolveStatus] = useState<'in_review' | 'resolved' | 'dismissed'>('resolved');
  const [resolveAction, setResolveAction] = useState<ReportResolutionAction>('none');
  const [resolveNote, setResolveNote] = useState('');
  const [resolveBulk, setResolveBulk] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Members state
  const [memberFilter, setMemberFilter] = useState<MemberFilter>('all');
  const [memberQuery, setMemberQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<UserProfile | null>(null);
  const [memberModalTab, setMemberModalTab] = useState<'moderation' | 'badges'>('moderation');
  const [banReason, setBanReason] = useState('');
  const [creatorLabelInput, setCreatorLabelInput] = useState('Verified Creator');
  const [roleFlairInput, setRoleFlairInput] = useState('');

  // Tickets state
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');

  // Announcements state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  // Audit state
  const [auditQuery, setAuditQuery] = useState('');

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((prev) => (prev === msg ? '' : prev)), 4000);
  };

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<AdminOverviewResponse>('/api/admin/overview');
      setData(res);
      setSelectedMember((prev) => {
        if (!prev) return null;
        return res.users.find((u) => u.uid === prev.uid) || null;
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to load moderation overview.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      loadOverview();
    }
  }, [isAdmin, loadOverview]);

  const openMemberModal = (member: UserProfile, initialTab: 'moderation' | 'badges' = 'moderation') => {
    setSelectedMember(member);
    setMemberModalTab(initialTab);
    setBanReason(member.postBanReason || '');
    setCreatorLabelInput(member.verifiedCreatorLabel || 'Verified Creator');
    setRoleFlairInput(member.roleFlair || '');
  };

  const filteredReports = useMemo(() => {
    if (!data) return [];
    const q = reportQuery.trim().toLowerCase();
    return data.reports.filter((r) => {
      if (reportFilter === 'active' && r.status !== 'open' && r.status !== 'in_review') return false;
      if (reportFilter !== 'active' && reportFilter !== 'all' && r.status !== reportFilter) return false;
      if (!q) return true;
      return (
        r.reason.toLowerCase().includes(q) ||
        r.details.toLowerCase().includes(q) ||
        r.reporterUsername.toLowerCase().includes(q) ||
        r.targetType.toLowerCase().includes(q) ||
        r.targetId.toLowerCase().includes(q)
      );
    });
  }, [data, reportFilter, reportQuery]);

  const filteredMembers = useMemo(() => {
    if (!data) return [];
    const q = memberQuery.trim().toLowerCase();
    return data.users.filter((u) => {
      const policy = getUserPolicyStatus(u);
      if (memberFilter === 'verified' && !u.isVerifiedCreator) return false;
      if (memberFilter === 'flagged' && policy.strikes === 0 && !policy.isPostBanned) return false;
      if (memberFilter === 'restricted' && !u.isSuspended && !policy.isPostBanned) return false;
      if (!q) return true;
      return (
        (u.username || '').toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [data, memberFilter, memberQuery]);

  const filteredTickets = useMemo(() => {
    if (!data) return [];
    if (ticketFilter === 'all') return data.tickets;
    return data.tickets.filter((t) => t.status === ticketFilter);
  }, [data, ticketFilter]);

  const filteredLogs = useMemo(() => {
    if (!data) return [];
    const q = auditQuery.trim().toLowerCase();
    if (!q) return data.auditLogs;
    return data.auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actorUsername.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.targetId.toLowerCase().includes(q),
    );
  }, [data, auditQuery]);

  const handleOpenResolve = (rep: ReportItem) => {
    setResolvingReport(rep);
    setResolveStatus('resolved');
    setResolveAction('none');
    setResolveNote('');
    setResolveBulk(true);
  };

  const handleSubmitResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingReport) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/admin/reports/${encodeURIComponent(resolvingReport.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: resolveStatus,
          resolutionAction: resolveStatus === 'resolved' ? resolveAction : 'none',
          resolutionNote: resolveNote.trim(),
          bulkForTarget: resolveBulk,
        }),
      });
      setResolvingReport(null);
      showToast(`Report marked as ${resolveStatus}.`);
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to update report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMemberModeration = async (payload: {
    strikeDelta?: number;
    setStrikes?: number;
    banDurationHours?: number | null;
    postBanPermanent?: boolean;
    clearPostBan?: boolean;
  }) => {
    if (!selectedMember) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(selectedMember.uid)}/moderation`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...payload,
          postBanReason: banReason.trim(),
        }),
      });
      showToast(`Updated moderation state for @${selectedMember.username || selectedMember.displayName}.`);
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to apply moderation update.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSuspend = async () => {
    if (!selectedMember) return;
    const nextSuspended = !selectedMember.isSuspended;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(selectedMember.uid)}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ suspended: nextSuspended }),
      });
      showToast(
        nextSuspended
          ? `Suspended @${selectedMember.username || selectedMember.displayName}.`
          : `Restored @${selectedMember.username || selectedMember.displayName}.`,
      );
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to update suspension status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBadgeUpdate = async (payload: {
    isVerifiedCreator?: boolean;
    verifiedCreatorLabel?: string;
    roleFlair?: string;
    grantBadgeId?: string;
    revokeBadgeId?: string;
  }) => {
    if (!selectedMember) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(selectedMember.uid)}/badges`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast(`Updated badges for @${selectedMember.username || selectedMember.displayName}.`);
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to update badges.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTicketStatus = async (ticketId: string, status: SupportTicket['status']) => {
    setError('');
    try {
      await apiFetch(`/api/admin/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Ticket updated to ${status.replace('_', ' ')}.`);
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to update ticket.');
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: annTitle.trim(), body: annBody.trim() }),
      });
      setAnnTitle('');
      setAnnBody('');
      showToast('Announcement published to the Home feed.');
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to publish announcement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAnnouncement = async (ann: AnnouncementItem) => {
    setError('');
    try {
      await apiFetch(`/api/admin/announcements/${encodeURIComponent(ann.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !ann.isActive }),
      });
      showToast(ann.isActive ? 'Announcement hidden.' : 'Announcement activated.');
      await loadOverview();
    } catch (err: any) {
      setError(err?.message || 'Failed to toggle announcement.');
    }
  };

  if (authLoading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <>
        <SeoHead
          title="Moderation Console"
          description="Global platform moderation queue and badge management for Aqua Community administrators."
          noIndex
        />
        <EmptyState
          title="Administrator access required"
          description="This moderation console is restricted to Aqua Community platform administrators. Community moderators can manage their own spaces from each community's Manage tab."
          actionLabel="Return to Feed"
          actionTo="/"
        />
      </>
    );
  }

  const tabs: Array<{ id: ModTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }> = [
    { id: 'reports', label: 'Reports', icon: ShieldAlert, count: data?.stats.openReports },
    { id: 'members', label: 'Members & Badges', icon: Users, count: data?.stats.users },
    { id: 'tickets', label: 'Tickets', icon: TicketCheck, count: data?.stats.openTickets },
    { id: 'announcements', label: 'Announcements', icon: Megaphone, count: data?.announcements.filter((a) => a.isActive).length },
    { id: 'audit', label: 'Audit Log', icon: History, count: data?.auditLogs.length },
  ];

  const selectedPolicy = selectedMember ? getUserPolicyStatus(selectedMember) : null;
  const selectedEarnedIds = new Set((selectedMember?.achievements || []).map((b) => b.id));

  return (
    <div className="space-y-6">
      <SeoHead
        title="Moderation Console"
        description="Manage reports, policy strikes, posting restrictions, and verified creator badges across Aqua Community."
        noIndex
      />

      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-sky-600 dark:text-sky-400">
            <ShieldCheck className="h-4 w-4" />
            <span>Global Governance</span>
          </div>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Moderation Console
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Review reports, manage policy strikes and post bans, and issue creator verification or achievement badges.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Feedback banners */}
      {error && (
        <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { label: 'Members', value: data?.stats.users ?? 0, accent: 'text-slate-900 dark:text-slate-100' },
          { label: 'Communities', value: data?.stats.communities ?? 0, accent: 'text-slate-900 dark:text-slate-100' },
          { label: 'Active Posts', value: data?.stats.posts ?? 0, accent: 'text-slate-900 dark:text-slate-100' },
          {
            label: 'Open Reports',
            value: data?.stats.openReports ?? 0,
            accent: (data?.stats.openReports ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100',
          },
          {
            label: 'Open Tickets',
            value: data?.stats.openTickets ?? 0,
            accent: (data?.stats.openTickets ?? 0) > 0 ? 'text-sky-600 dark:text-sky-400' : 'text-slate-900 dark:text-slate-100',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-[#0d1420]"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className={`mt-1 text-2xl font-bold tracking-tight tabular-nums ${kpi.accent}`}>
              {kpi.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Primary Section Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* REPORTS TAB */}
      {tab === 'reports' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              {([
                ['active', 'Active Queue'],
                ['open', 'Open'],
                ['in_review', 'In Review'],
                ['resolved', 'Resolved'],
                ['dismissed', 'Dismissed'],
                ['all', 'All'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setReportFilter(val)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    reportFilter === val
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={reportQuery}
                onChange={(e) => setReportQuery(e.target.value)}
                placeholder="Search reports..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
              />
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <EmptyState
              title="No reports in this queue"
              description={
                reportFilter === 'active'
                  ? 'All open and in-review reports have been handled.'
                  : 'No matching reports found for the selected filter.'
              }
            />
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0d1420]">
              {filteredReports.map((rep) => (
                <div key={rep.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      <span className={`font-semibold uppercase tracking-wider ${REPORT_STATUS_COLORS[rep.status]}`}>
                        {rep.status.replace('_', ' ')}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-medium capitalize text-slate-700 dark:text-slate-300">
                        {rep.targetType}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {rep.priority} priority
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-500 tabular-nums dark:text-slate-400">
                        {timeAgo(rep.createdAt)}
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rep.reason}
                    </p>
                    {rep.details && (
                      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                        {rep.details}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>Reported by @{rep.reporterUsername}</span>
                      <span className="font-mono">Target: {rep.targetId}</span>
                      {rep.targetType === 'post' && (
                        <Link
                          to={`/post/${rep.targetId}`}
                          className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                        >
                          Open Post
                        </Link>
                      )}
                      {rep.targetType === 'user' && (
                        <button
                          type="button"
                          onClick={() => {
                            const found = data?.users.find((u) => u.uid === rep.targetId);
                            if (found) openMemberModal(found, 'moderation');
                          }}
                          className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                        >
                          Manage Member
                        </button>
                      )}
                    </div>

                    {rep.resolutionNote && (
                      <p className="mt-1 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-900/70 dark:text-slate-300">
                        <span className="font-semibold">Note ({rep.resolvedByUsername || 'admin'}):</span> {rep.resolutionNote}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenResolve(rep)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-300"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>{rep.status === 'open' || rep.status === 'in_review' ? 'Review & Act' : 'Update'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* MEMBERS & BADGES TAB */}
      {tab === 'members' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              {([
                ['all', 'All Members'],
                ['verified', 'Verified Creators'],
                ['flagged', 'With Strikes'],
                ['restricted', 'Restricted'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMemberFilter(val)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    memberFilter === val
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Search @username, name, or email..."
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
              />
            </div>
          </div>

          {filteredMembers.length === 0 ? (
            <EmptyState
              title="No matching members"
              description="Adjust your search term or member filter to view accounts."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm dark:divide-slate-800">
                  <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Member</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Strikes</th>
                      <th className="px-4 py-3 text-right">Badges</th>
                      <th className="px-4 py-3 text-right">Rep</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredMembers.map((member) => {
                      const policy = getUserPolicyStatus(member);
                      return (
                        <tr key={member.uid} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/40">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {member.avatarUrl && isSafeAssetOrHttpUrl(member.avatarUrl) ? (
                                <img
                                  src={member.avatarUrl}
                                  alt={member.displayName}
                                  referrerPolicy="no-referrer"
                                  className="h-9 w-9 shrink-0 rounded-full object-cover"
                                />
                              ) : (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-600 text-xs font-semibold text-white">
                                  {getInitials(member.displayName)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                    {member.displayName}
                                  </span>
                                  <VerifiedCreatorBadge
                                    verified={member.isVerifiedCreator}
                                    label={member.verifiedCreatorLabel}
                                    size="sm"
                                  />
                                  {member.role === 'admin' && (
                                    <span className="font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                                      ADMIN
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                  {member.username ? `@${member.username}` : 'No handle'}
                                  {member.roleFlair ? ` · ${member.roleFlair}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {member.isSuspended ? (
                              <span className="font-semibold text-red-600 dark:text-red-400">Suspended</span>
                            ) : policy.isPermanent ? (
                              <span className="font-semibold text-red-600 dark:text-red-400">Perm Post Ban</span>
                            ) : policy.isPostBanned ? (
                              <span className="font-semibold text-amber-600 dark:text-amber-400">Temp Post Ban</span>
                            ) : (
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">Active</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            <span className={policy.strikes > 0 ? 'font-bold text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}>
                              {policy.strikes}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                            {member.achievements?.length || 0}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                            {member.reputation}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openMemberModal(member, 'badges')}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400 hover:text-sky-700 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-300"
                              >
                                Badges
                              </button>
                              <button
                                type="button"
                                onClick={() => openMemberModal(member, 'moderation')}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-amber-400 hover:text-amber-700 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-300"
                              >
                                Strikes
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TICKETS TAB */}
      {tab === 'tickets' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1 w-fit dark:bg-slate-900">
            {([
              ['all', 'All Tickets'],
              ['open', 'Open'],
              ['in_progress', 'In Progress'],
              ['resolved', 'Resolved'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTicketFilter(val)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  ticketFilter === val
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredTickets.length === 0 ? (
            <EmptyState
              title="No support tickets"
              description="Submitted member support inquiries will appear here for triage."
            />
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0d1420]">
              {filteredTickets.map((ticket) => (
                <div key={ticket.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{ticket.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ticket.email}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{timeAgo(ticket.createdAt)}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ticket.subject}</h3>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{ticket.message}</p>
                  </div>
                  <select
                    aria-label="Update ticket status"
                    value={ticket.status}
                    onChange={(e) => handleTicketStatus(ticket.id, e.target.value as SupportTicket['status'])}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ANNOUNCEMENTS TAB */}
      {tab === 'announcements' && (
        <section className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <form
            onSubmit={handleCreateAnnouncement}
            className="h-fit space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Megaphone className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span>Publish Announcement</span>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Headline
              </label>
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                maxLength={120}
                required
                placeholder="e.g., Scheduled Maintenance or Contest"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Message
              </label>
              <textarea
                rows={4}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                maxLength={500}
                required
                placeholder="Short announcement shown at the top of the Home feed."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !annTitle.trim() || !annBody.trim()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              <Plus className="h-4 w-4" />
              <span>Publish to Home Feed</span>
            </button>
          </form>

          <div className="space-y-3">
            {(!data || data.announcements.length === 0) ? (
              <EmptyState
                title="No announcements yet"
                description="Publish a global announcement to share updates with every member on the Home feed."
              />
            ) : (
              data.announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800 dark:bg-[#0d1420]"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`font-semibold uppercase tracking-wider ${
                          ann.isActive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {ann.isActive ? 'Live' : 'Hidden'}
                      </span>
                      <span className="text-slate-400 tabular-nums">{timeAgo(ann.createdAt)}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ann.title}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{ann.body}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleAnnouncement(ann)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {ann.isActive ? 'Hide' : 'Show'}
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* AUDIT LOG TAB */}
      {tab === 'audit' && (
        <section className="space-y-4">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder="Filter audit entries..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
            />
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              title="No audit events"
              description="Moderation actions, strike changes, badge updates, and ticket updates are logged automatically."
            />
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0d1420]">
              {filteredLogs.map((log) => (
                <div key={log.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">
                        {log.action}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>@{log.actorUsername}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{log.targetType}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-200">{log.details}</p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400 tabular-nums">{timeAgo(log.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Resolve Report Modal */}
      <Modal
        open={Boolean(resolvingReport)}
        onClose={() => setResolvingReport(null)}
        title="Review Report"
        maxWidth="max-w-lg"
      >
        {resolvingReport && (
          <form onSubmit={handleSubmitResolve} className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-slate-100">{resolvingReport.reason}</p>
              {resolvingReport.details && <p className="mt-1">{resolvingReport.details}</p>}
              <p className="mt-1.5 font-mono text-slate-500">
                {resolvingReport.targetType} · {resolvingReport.targetId}
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Decision Status
              </label>
              <select
                value={resolveStatus}
                onChange={(e) => setResolveStatus(e.target.value as 'in_review' | 'resolved' | 'dismissed')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              >
                <option value="in_review">Mark In Review</option>
                <option value="resolved">Resolve Report</option>
                <option value="dismissed">Dismiss Report</option>
              </select>
            </div>

            {resolveStatus === 'resolved' && (resolvingReport.targetType === 'post' || resolvingReport.targetType === 'comment') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Content Enforcement Action
                </label>
                <select
                  value={resolveAction}
                  onChange={(e) => setResolveAction(e.target.value as ReportResolutionAction)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                >
                  {REPORT_RESOLUTION_ACTIONS.map((act) => (
                    <option key={act} value={act}>
                      {RESOLUTION_LABELS[act]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Resolution Note (shared with reporter)
              </label>
              <textarea
                rows={3}
                value={resolveNote}
                onChange={(e) => setResolveNote(e.target.value)}
                maxLength={500}
                placeholder="Explain the moderation decision briefly..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>

            {(resolveStatus === 'resolved' || resolveStatus === 'dismissed') && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={resolveBulk}
                  onChange={(e) => setResolveBulk(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Also close sibling active reports targeting this same item</span>
              </label>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setResolvingReport(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                {resolveStatus === 'dismissed' ? <XCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                <span>Save Decision</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Member Strikes & Badge Management Modal */}
      <Modal
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        title={selectedMember ? `Manage @${selectedMember.username || selectedMember.displayName}` : 'Manage Member'}
        maxWidth="max-w-2xl"
      >
        {selectedMember && selectedPolicy && (
          <div className="space-y-5">
            {/* Member Summary */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-3">
                {selectedMember.avatarUrl && isSafeAssetOrHttpUrl(selectedMember.avatarUrl) ? (
                  <img
                    src={selectedMember.avatarUrl}
                    alt={selectedMember.displayName}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-600 text-xs font-semibold text-white">
                    {getInitials(selectedMember.displayName)}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {selectedMember.displayName}
                    </span>
                    <VerifiedCreatorBadge
                      verified={selectedMember.isVerifiedCreator}
                      label={selectedMember.verifiedCreatorLabel}
                      size="sm"
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedMember.email || selectedMember.uid} · Rep {selectedMember.reputation} · Strikes{' '}
                    <span className="font-mono font-semibold">{selectedPolicy.strikes}</span>
                  </p>
                </div>
              </div>
              {selectedMember.username && (
                <Link
                  to={`/u/${selectedMember.username}`}
                  className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  View Profile
                </Link>
              )}
            </div>

            {/* Modal Sub-tabs */}
            <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setMemberModalTab('moderation')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                  memberModalTab === 'moderation'
                    ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Strikes &amp; Restrictions
              </button>
              <button
                type="button"
                onClick={() => setMemberModalTab('badges')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                  memberModalTab === 'badges'
                    ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Award className="h-3.5 w-3.5" />
                Creator Crest &amp; Badges ({selectedMember.achievements?.length || 0}/25)
              </button>
            </div>

            {memberModalTab === 'moderation' ? (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Reason / Moderator Note
                  </label>
                  <input
                    type="text"
                    value={banReason}
                    onChange={(e) => setBanReason(e.target.value)}
                    maxLength={300}
                    placeholder="Reason shown to member on strike or posting ban..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>

                {/* Strike controls */}
                <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Policy Strikes</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Current active strikes:{' '}
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {selectedPolicy.strikes}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={submitting || selectedMember.uid === profile?.uid}
                        onClick={() => handleMemberModeration({ strikeDelta: 1 })}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        +1 Strike
                      </button>
                      <button
                        type="button"
                        disabled={submitting || selectedPolicy.strikes === 0 || selectedMember.uid === profile?.uid}
                        onClick={() => handleMemberModeration({ strikeDelta: -1 })}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        -1 Strike
                      </button>
                      <button
                        type="button"
                        disabled={submitting || selectedPolicy.strikes === 0 || selectedMember.uid === profile?.uid}
                        onClick={() => handleMemberModeration({ setStrikes: 0 })}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Reset to 0
                      </button>
                    </div>
                  </div>
                </div>

                {/* Posting Restrictions */}
                <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Posting Restrictions</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedPolicy.isPermanent
                          ? 'Permanent post ban is currently active.'
                          : selectedPolicy.isPostBanned && selectedPolicy.banUntil
                            ? `Temporary ban active until ${new Date(selectedPolicy.banUntil).toLocaleString()}.`
                            : 'Member currently has full posting access.'}
                      </p>
                    </div>
                    {selectedPolicy.isPostBanned && (
                      <button
                        type="button"
                        disabled={submitting || selectedMember.uid === profile?.uid}
                        onClick={() => handleMemberModeration({ clearPostBan: true })}
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        Lift Post Ban
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { label: '24h Ban', hours: 24 },
                      { label: '72h Ban', hours: 72 },
                      { label: '7d Ban', hours: 168 },
                      { label: '30d Ban', hours: 720 },
                    ].map((opt) => (
                      <button
                        key={opt.hours}
                        type="button"
                        disabled={submitting || selectedMember.uid === profile?.uid}
                        onClick={() => handleMemberModeration({ banDurationHours: opt.hours })}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-amber-400 hover:text-amber-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:border-amber-500 dark:hover:text-amber-300"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {opt.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={submitting || selectedMember.uid === profile?.uid}
                      onClick={() => handleMemberModeration({ postBanPermanent: true })}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Permanent Ban
                    </button>
                  </div>
                </div>

                {/* Account Suspension */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200/80 bg-red-50/40 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Account Suspension
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Suspended accounts cannot sign in to interact or publish anywhere on the platform.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={submitting || selectedMember.uid === profile?.uid}
                    onClick={handleToggleSuspend}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0 ${
                      selectedMember.isSuspended
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    {selectedMember.isSuspended ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
                    <span>{selectedMember.isSuspended ? 'Restore Account' : 'Suspend Account'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Verified Creator Controls */}
                <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <VerifiedCreatorBadge verified label={creatorLabelInput} size="md" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Verified Creator Seal
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Grants priority auto-approval, +5 daily check-in rep, and custom crest title.
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={creatorLabelInput}
                      onChange={(e) => setCreatorLabelInput(e.target.value)}
                      maxLength={32}
                      list="creator-label-presets"
                      placeholder="Badge title (max 32 chars)"
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                    />
                    <datalist id="creator-label-presets">
                      {VERIFIED_CREATOR_LABELS.map((lbl) => (
                        <option key={lbl} value={lbl} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        handleBadgeUpdate({
                          isVerifiedCreator: !selectedMember.isVerifiedCreator,
                          verifiedCreatorLabel: creatorLabelInput,
                        })
                      }
                      className={`rounded-lg px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 whitespace-nowrap shrink-0 ${
                        selectedMember.isVerifiedCreator
                          ? 'bg-slate-600 hover:bg-slate-700'
                          : 'bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600'
                      }`}
                    >
                      {selectedMember.isVerifiedCreator ? 'Revoke Crest' : 'Grant Verified Crest'}
                    </button>
                  </div>
                  {selectedMember.isVerifiedCreator && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleBadgeUpdate({ verifiedCreatorLabel: creatorLabelInput })}
                      className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Save Updated Label Only
                    </button>
                  )}
                </div>

                {/* Role Flair */}
                <div className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Role Flair</p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={roleFlairInput}
                      onChange={(e) => setRoleFlairInput(e.target.value)}
                      maxLength={32}
                      list="role-flair-presets"
                      placeholder="e.g., Manga Artist, Indie Developer"
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                    />
                    <datalist id="role-flair-presets">
                      {ROLE_FLAIR_PRESETS.map((lbl) => (
                        <option key={lbl} value={lbl} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleBadgeUpdate({ roleFlair: roleFlairInput })}
                      className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Update Flair
                    </button>
                  </div>
                </div>

                {/* Achievement Badges */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Achievement Badges
                    </p>
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {selectedMember.achievements?.length || 0} / 25 max
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ACHIEVEMENT_CATALOG.map((badge) => {
                      const earned = selectedEarnedIds.has(badge.id);
                      return (
                        <div
                          key={badge.id}
                          className={`flex items-start justify-between gap-2 rounded-lg border p-3 ${
                            earned
                              ? 'border-sky-300 bg-sky-50/50 dark:border-sky-800 dark:bg-sky-950/30'
                              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {badge.label}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                              {badge.milestoneHint}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              handleBadgeUpdate(
                                earned ? { revokeBadgeId: badge.id } : { grantBadgeId: badge.id },
                              )
                            }
                            className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 disabled:opacity-50 ${
                              earned
                                ? 'border border-slate-200 text-slate-600 hover:bg-white dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                                : 'bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600'
                            }`}
                          >
                            {earned ? 'Revoke' : 'Grant'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
