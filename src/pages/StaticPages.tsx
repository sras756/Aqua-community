import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { AquaLogo } from '../components/ui/AquaLogo';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';

export function AboutPage() {
  const [stats, setStats] = useState<{
    members: number;
    communities: number;
    posts: number;
    projects: number;
  } | null>(null);

  useEffect(() => {
    apiFetch<NonNullable<typeof stats>>('/api/platform-stats').then(setStats).catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="h-56 w-full bg-gradient-to-br from-sky-700 via-cyan-700 to-slate-900">
          <img
            src={`${import.meta.env.BASE_URL}src/assets/images/aqua_hero_banner_1795875406970.jpg`}
            alt="Aqua Studio Architecture"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="h-56 w-full object-cover"
          />
        </div>
        <div className="p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <AquaLogo className="h-9 w-9 shrink-0" />
            <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100">
              About Aqua Community
            </h1>
          </div>
          <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
            Built by <strong>Aqua Studio</strong> under the Aqua ecosystem, Aqua Community brings together passionate entertainment fans across anime, manga, manhwa, donghua, and global dramas alongside software engineers, vibe coders, and indie game creators.
          </p>
        </div>
      </div>

      {stats && (
        <div className="grid gap-4 sm:grid-cols-4">
          {[
            ['Members', stats.members],
            ['Communities', stats.communities],
            ['Posts', stats.posts],
            ['Showcase Projects', stats.projects],
          ].map(([label, val]) => (
            <div
              key={String(label)}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{val}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function GuidelinesPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <h1 className="text-2xl font-bold">Community Guidelines</h1>
      <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          1. Respectful Dialogue
        </h2>
        <p>
          Engage constructively across fandoms and technical stacks. Harassment, hate speech, doxxing, and targeted brigading result in immediate suspension.
        </p>
        <h2 className="pt-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          2. Spoiler Etiquette
        </h2>
        <p>
          Always toggle post-level spoiler protection or wrap plot-sensitive details with <code>||spoiler||</code> tags in Entertainment discussions.
        </p>
        <h2 className="pt-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          3. Honest Attribution & Safe Code
        </h2>
        <p>
          Credit original creators, open-source maintainers, and AI-assisted workflows transparently. Never share malicious executables or credential-harvesting links.
        </p>
      </section>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <h1 className="text-2xl font-bold">Terms of Service</h1>
      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        Aqua Community is operated by Aqua Studio. By signing in and publishing content, you retain ownership of your original posts, code snippets, and showcase materials while granting Aqua Community permission to host and display them to community members according to your chosen visibility settings.
      </p>
      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        Community moderators and platform administrators may remove content or restrict accounts that violate our Community Guidelines or applicable law.
      </p>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <h1 className="text-2xl font-bold">Privacy Policy</h1>
      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        We store only the account profile, community memberships, posts, watchlists, messages, and preferences required to operate Aqua Community. Google Drive access tokens are kept strictly in browser memory for your active session and are never persisted to localStorage or server storage.
      </p>
      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        You can download a complete JSON archive of your data or permanently delete and anonymize your account at any time from{' '}
        <Link to="/settings" className="text-sky-600 hover:underline dark:text-sky-400">
          Settings
        </Link>.
      </p>
    </div>
  );
}

export function SupportPage() {
  const { profile } = useAuth();
  const [email, setEmail] = useState(profile?.email || '');
  const [category, setCategory] = useState('General Support');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await apiFetch<{ id: string }>('/api/support-tickets', {
        method: 'POST',
        body: JSON.stringify({ email, category, subject, message }),
      });
      setTicketId(data.id);
      setSubject('');
      setMessage('');
    } catch (err: any) {
      setError(err?.message || 'Unable to submit support ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <div>
        <h1 className="text-2xl font-bold">Contact & Support</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Submit a support request to the Aqua Studio team.
        </p>
      </div>

      {ticketId && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          Support ticket <span className="font-mono font-semibold">{ticketId}</span> received. Our team will review it shortly.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option>General Support</option>
              <option>Account & Privacy</option>
              <option>Moderation Appeal</option>
              <option>Bug Report</option>
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Subject</label>
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief summary..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Message</label>
          <textarea
            rows={5}
            required
            minLength={10}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Describe how we can help..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
        >
          {submitting ? 'Submitting...' : 'Submit Ticket'}
        </button>
      </form>
    </div>
  );
}

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const { profile, loginWithGoogle } = useAuth();

  return (
    <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex justify-center">
        <AquaLogo className="h-12 w-12" />
      </div>
      <h1 className="text-2xl font-bold">
        {mode === 'register'
          ? 'Join Aqua Community'
          : mode === 'forgot'
          ? 'Google Account Recovery'
          : 'Sign in to Aqua Community'}
      </h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        {mode === 'forgot'
          ? 'Aqua Community uses Google Sign-In. Manage your Google password directly via Google Account Security.'
          : 'Authenticate securely with your Google account to participate in communities, watchlists, and Google Drive integrations.'}
      </p>
      <div className="mt-6 flex justify-center">
        {profile ? (
          <Link
            to="/"
            className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white"
          >
            Continue to Feed
          </Link>
        ) : (
          <GoogleSignInButton onClick={loginWithGoogle} />
        )}
      </div>
    </div>
  );
}
