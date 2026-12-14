import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { apiFetch } from '../lib/api';
import { timeAgo } from '../lib/format';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { EmptyState } from '../components/ui/EmptyState';
import { SeoHead } from '../components/seo/SeoHead';

export function NotificationsPage() {
  const { profile, loginWithGoogle, loginAnonymously } = useAuth();
  const { notifications, refreshNotifications } = useRealtime();
  const [filter, setFilter] = useState<'all' | 'unread' | 'reply' | 'message' | 'mod'>('all');
  const [actionError, setActionError] = useState('');

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0d1420]">
        <SeoHead
          title="Notifications"
          description="Real-time replies, mentions, follows, and moderation updates on Aqua Community."
          noIndex
        />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Notifications</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Sign in with Google or start a Guest session to receive alerts and moderation report updates.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <GoogleSignInButton onClick={loginWithGoogle} />
          <button
            type="button"
            onClick={() => loginAnonymously()}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Continue as Guest
          </button>
        </div>
      </div>
    );
  }

  const filtered = notifications.filter((n) => {
    if (filter === 'unread') return !n.isRead;
    if (filter === 'reply') return n.type === 'reply' || n.type === 'mention';
    if (filter === 'message') return n.type === 'message';
    if (filter === 'mod') return n.type === 'mod';
    return true;
  });

  const handleMarkAllRead = async () => {
    setActionError('');
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      refreshNotifications();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to mark notifications as read.');
    }
  };

  const handleMarkOne = async (id: string) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
      refreshNotifications();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update notification status.');
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <SeoHead
        title={unreadCount > 0 ? `(${unreadCount}) Notifications` : 'Notifications'}
        description="Real-time replies, mentions, follows, messages, and moderation updates on Aqua Community."
        noIndex
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
          <Bell className="h-5 w-5 text-sky-600 dark:text-sky-400" />
          Notifications
        </h1>
        <button
          type="button"
          onClick={handleMarkAllRead}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          Mark all read
        </button>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {actionError}
        </div>
      )}

      <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-[#070b12]">
        {([
          ['all', 'All'],
          ['unread', 'Unread'],
          ['reply', 'Replies & Mentions'],
          ['message', 'Messages'],
          ['mod', 'Moderation'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              filter === key
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No notifications here"
          description="Replies, @mentions, upvotes, new followers, and moderation updates will appear here in real time."
        />
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0d1420]">
          {filtered.map((n) => (
            <Link
              key={n.id}
              to={n.link || '/'}
              onClick={() => {
                if (!n.isRead) handleMarkOne(n.id);
              }}
              className={`block px-4 py-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                !n.isRead ? 'bg-sky-50/50 dark:bg-sky-950/20' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="capitalize">{n.type}</span>
                <span>{timeAgo(n.createdAt)}</span>
              </div>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {n.title}
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{n.body}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
