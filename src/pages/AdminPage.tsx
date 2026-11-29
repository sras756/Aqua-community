import React, { useCallback, useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type {
  AnnouncementItem,
  Community,
  ModLogItem,
  ReportItem,
  SupportTicket,
  UserProfile,
} from '../shared/types';
import { EmptyState } from '../components/ui/EmptyState';

export function AdminPage() {
  const { profile } = useAuth();
  const [tab, setTab] = useState<'overview' | 'users' | 'communities' | 'reports' | 'tickets' | 'announcements' | 'logs'>('overview');
  const [data, setData] = useState<{
    stats: { users: number; communities: number; posts: number; openReports: number; openTickets: number };
    users: UserProfile[];
    communities: Community[];
    reports: ReportItem[];
    tickets: SupportTicket[];
    announcements: AnnouncementItem[];
    auditLogs: ModLogItem[];
  } | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<NonNullable<typeof data>>('/api/admin/overview');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Admin access required');
    }
  }, []);

  useEffect(() => {
    if (profile?.role === 'admin') {
      load();
    }
  }, [profile, load]);

  if (!profile || profile.role !== 'admin') {
    return (
      <EmptyState
        title="Administrator access restricted"
        description={error || 'This console is strictly limited to verified Aqua Studio platform administrators.'}
        actionLabel="Return Home"
        actionTo="/"
      />
    );
  }

  if (!data) {
    return <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />;
  }

  const toggleSuspend = async (uid: string, suspended: boolean) => {
    await apiFetch(`/api/admin/users/${uid}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ suspended }),
    });
    load();
  };

  const resolveReport = async (id: string, status: 'resolved' | 'dismissed') => {
    await apiFetch(`/api/admin/reports/${id}`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    load();
  };

  const updateTicket = async (id: string, status: 'open' | 'in_progress' | 'resolved') => {
    await apiFetch(`/api/admin/tickets/${id}`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    load();
  };

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/admin/announcements', {
      method: 'POST',
      body: JSON.stringify({ title: annTitle, body: annBody }),
    });
    setAnnTitle('');
    setAnnBody('');
    load();
  };

  const toggleAnnouncement = async (id: string, isActive: boolean) => {
    await apiFetch(`/api/admin/announcements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Shield className="h-6 w-6 text-sky-600 dark:text-sky-400" />
          Platform Administration
        </h1>

        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {([
            ['overview', 'Overview'],
            ['users', 'Users'],
            ['communities', 'Communities'],
            ['reports', `Reports (${data.stats.openReports})`],
            ['tickets', `Support (${data.stats.openTickets})`],
            ['announcements', 'Announcements'],
            ['logs', 'Audit Logs'],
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

      {/* Metrics Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ['Total Accounts', data.stats.users],
          ['Communities', data.stats.communities],
          ['Active Posts', data.stats.posts],
          ['Open Reports', data.stats.openReports],
          ['Open Support', data.stats.openTickets],
        ].map(([label, val]) => (
          <div
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{val}</p>
          </div>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          Platform telemetry is computed live from Aqua Community records. Select a management tab above to review users, communities, global reports, support tickets, or publish announcements.
        </div>
      )}

      {tab === 'users' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Rep</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.users.map((u) => (
                <tr key={u.uid}>
                  <td className="px-4 py-3 font-medium">
                    {u.username ? `@${u.username}` : u.displayName}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{u.email}</td>
                  <td className="px-4 py-3 text-xs capitalize">{u.role}</td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums">{u.reputation}</td>
                  <td className="px-4 py-3 text-xs">{u.isSuspended ? 'Suspended' : 'Active'}</td>
                  <td className="px-4 py-3 text-right">
                    {u.uid !== profile.uid && (
                      <button
                        type="button"
                        onClick={() => toggleSuspend(u.uid, !u.isSuspended)}
                        className={`rounded px-2.5 py-1 text-xs font-medium ${
                          u.isSuspended ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                        }`}
                      >
                        {u.isSuspended ? 'Restore' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'communities' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">Community</th>
                <th className="px-4 py-3">Division</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Members</th>
                <th className="px-4 py-3">Posts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.communities.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">c/{c.slug} ({c.name})</td>
                  <td className="px-4 py-3 text-xs capitalize">{c.division}</td>
                  <td className="px-4 py-3 text-xs">{c.category}</td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums">{c.memberCount}</td>
                  <td className="px-4 py-3 font-mono text-xs tabular-nums">{c.postCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          {data.reports.length === 0 ? (
            <EmptyState title="No reports" description="Global moderation reports will appear here." />
          ) : (
            data.reports.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <p className="text-xs text-slate-500">
                    {r.targetType} ({r.targetId}) · By @{r.reporterUsername} · {r.status}
                  </p>
                  <p className="mt-1 font-semibold">{r.reason}</p>
                  {r.details && <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{r.details}</p>}
                </div>
                {r.status === 'open' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => resolveReport(r.id, 'resolved')}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveReport(r.id, 'dismissed')}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'tickets' && (
        <div className="space-y-3">
          {data.tickets.length === 0 ? (
            <EmptyState title="No support tickets" description="User support inquiries will appear here." />
          ) : (
            data.tickets.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <p className="text-xs text-slate-500">
                    {t.category} · {t.email} · Status: {t.status}
                  </p>
                  <p className="mt-1 font-semibold">{t.subject}</p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.message}</p>
                </div>
                <select
                  value={t.status}
                  onChange={(e) => updateTicket(t.id, e.target.value as any)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'announcements' && (
        <div className="space-y-4">
          <form
            onSubmit={createAnnouncement}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-semibold">Publish Global Announcement</h2>
            <input
              type="text"
              required
              placeholder="Announcement Title"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <textarea
              rows={2}
              required
              placeholder="Announcement Message"
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <button type="submit" className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white">
              Publish
            </button>
          </form>

          {data.announcements.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <p className="font-semibold">{a.title}</p>
                <p className="text-xs text-slate-500">{a.body}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleAnnouncement(a.id, !a.isActive)}
                className="rounded border border-slate-200 px-3 py-1 text-xs dark:border-slate-700"
              >
                {a.isActive ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'logs' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">@{l.actorUsername}</td>
                  <td className="px-4 py-2.5 font-medium">{l.action}</td>
                  <td className="px-4 py-2.5">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
