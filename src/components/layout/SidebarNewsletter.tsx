import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import type { NewsletterSubscription, NewsletterTopic } from '../../shared/types';
import { Select } from '../ui/AnimatedSelect';

const TOPIC_OPTIONS: Array<{ id: NewsletterTopic; label: string }> = [
  { id: 'community', label: 'Community' },
  { id: 'developer', label: 'Dev Hub' },
  { id: 'manga', label: 'Manga Drops' },
];

export function SidebarNewsletter() {
  const { profile } = useAuth();
  const [email, setEmail] = useState('');
  const [topics, setTopics] = useState<NewsletterTopic[]>(['community', 'developer', 'manga']);
  const [frequency, setFrequency] = useState<'daily' | 'weekly' | 'releases'>('weekly');
  const [subscription, setSubscription] = useState<NewsletterSubscription | null>(null);
  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (profile?.email && !email) {
      setEmail(profile.email);
    }
  }, [profile?.email, email]);

  useEffect(() => {
    let active = true;
    const loadStatus = async () => {
      try {
        const qs = profile?.email ? `?email=${encodeURIComponent(profile.email)}` : '';
        const res = await apiFetch<{ subscription: NewsletterSubscription | null }>(
          `/api/newsletter/status${qs}`,
        );
        if (!active) return;
        if (res.subscription) {
          setSubscription(res.subscription);
          setEmail(res.subscription.email);
          setTopics(res.subscription.topics);
          setFrequency(res.subscription.frequency);
        }
      } catch {
        // Silent when backend is unavailable or unauthenticated
      }
    };
    if (profile) {
      void loadStatus();
    }
    return () => {
      active = false;
    };
  }, [profile]);

  const toggleTopic = (topic: NewsletterTopic) => {
    setTopics((prev) => {
      if (prev.includes(topic)) {
        return prev.length > 1 ? prev.filter((t) => t !== topic) : prev;
      }
      return [...prev, topic];
    });
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ subscription: NewsletterSubscription; reactivated: boolean }>(
        '/api/newsletter/subscribe',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            topics,
            frequency,
          }),
        },
      );
      setSubscription(res.subscription);
      setEditing(false);
      setFeedback(res.reactivated ? 'Subscription reactivated.' : 'Subscribed to Aqua Digest.');
    } catch (err: any) {
      setError(err?.message || 'Unable to save newsletter preferences.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnsubscribe = async () => {
    if (!subscription?.email) return;
    setSubmitting(true);
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ subscription: NewsletterSubscription }>(
        '/api/newsletter/unsubscribe',
        {
          method: 'POST',
          body: JSON.stringify({ email: subscription.email }),
        },
      );
      setSubscription(res.subscription);
      setEditing(false);
      setFeedback('You have unsubscribed.');
    } catch (err: any) {
      setError(err?.message || 'Unable to unsubscribe.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSubscribed = subscription?.status === 'active' && !editing;

  return (
    <section
      aria-label="Community Newsletter Signup"
      className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <Mail className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          <span>Aqua Digest</span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
          {frequency}
        </span>
      </div>

      {isSubscribed ? (
        <div className="mt-2 space-y-2 text-xs">
          <div className="flex items-start gap-1.5 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium">Subscribed</p>
              <p className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-400">
                {subscription.email}
              </p>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Topics: {subscription.topics.join(' · ')}
          </p>
          <div className="flex items-center gap-3 pt-0.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Preferences
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleUnsubscribe}
              className="text-[11px] text-slate-500 hover:text-red-600 hover:underline dark:text-slate-400"
            >
              Unsubscribe
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubscribe} className="mt-2 space-y-2">
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            Weekly community threads, dev tools updates, and new manga/manhwa releases.
          </p>

          <div className="grid grid-cols-3 gap-1">
            {TOPIC_OPTIONS.map((opt) => {
              const active = topics.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleTopic(opt.id)}
                  className={`rounded-md border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                    active
                      ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-label="Newsletter email address"
            className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <div className="flex items-center gap-1.5">
            <Select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as any)}
              aria-label="Digest frequency"
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="weekly">Weekly</option>
              <option value="daily">Daily</option>
              <option value="releases">Releases</option>
            </Select>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-md bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              {submitting ? 'Saving...' : subscription?.status === 'active' ? 'Update' : 'Subscribe'}
            </button>
          </div>

          {editing && (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-[11px] text-slate-500 hover:underline dark:text-slate-400"
            >
              Cancel
            </button>
          )}
        </form>
      )}

      {feedback && (
        <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">{feedback}</p>
      )}
      {error && <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
}
