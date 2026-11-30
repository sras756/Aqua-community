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
    <div className="mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Community Guidelines</h1>
      <section className="space-y-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          1. Respectful Dialogue
        </h2>
        <p>
          Engage constructively across fandoms and technical stacks. Harassment, hate speech, doxxing, and targeted brigading result in automated posting restrictions or account suspension.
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
          Credit original creators, open-source maintainers, and AI-assisted workflows transparently. Never publish live API keys, private credentials, phishing links, or malicious executables.
        </p>
      </section>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          Aqua Community Terms & Conditions
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Effective Date: November 2026 · Operated by Aqua Studio
        </p>
      </div>

      <section className="space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Acceptance of Terms & Eligibility
          </h2>
          <p className="mt-1">
            By accessing or signing in to Aqua Community with a verified Google account, you agree to comply with these Terms & Conditions, our Community Guidelines, and our Privacy Policy. You must provide accurate account information and maintain the security of your Google credentials.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. User Content & Ownership
          </h2>
          <p className="mt-1">
            You retain full ownership of the original posts, code snippets, developer showcase entries, watchlists, and comments you publish on Aqua Community. By publishing content, you grant Aqua Studio a non-exclusive, worldwide, royalty-free license to host, format, and display that content within Aqua Community in accordance with your selected community and profile visibility settings.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. Prohibited Conduct & Automated Policy Enforcement
          </h2>
          <p className="mt-1">
            You agree not to upload exposed secrets or API keys, phishing or IP-grabbing URLs, malware, scams, unsolicited promotional link spam, rapid automated post floods, harassment, or threats. Aqua Community operates an automated data policy control system that evaluates submitted posts and posting velocity:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>First policy violation issues a temporary 3-day posting restriction.</li>
            <li>Second policy violation issues a temporary 7-day posting restriction.</li>
            <li>Third strike or severe safety violations (such as leaked credentials, phishing, or violent threats) result in a permanent posting ban.</li>
            <li>Users under a posting ban retain access to read feeds, read The Aqua Chronicle newspaper, comment, vote, bookmark, track watchlists, and exchange direct messages, while new post uploads remain blocked until the restriction expires or is appealed.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Community Ranks, Reputation & Achievements
          </h2>
          <p className="mt-1">
            Community ranks and achievement badges are computed dynamically from real member participation, votes received, published showcase projects, watchlists, and communities founded. Vote manipulation or coordinated brigading to inflate rank may result in score reset or restriction.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            5. Third-Party Services & News Aggregation
          </h2>
          <p className="mt-1">
            The Aqua Chronicle newspaper surfaces live headlines and summaries from external publishers via Google News alongside community discussions. Linked external articles, GitHub repositories, and Google Drive files remain governed by their respective third-party terms.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            6. Appeals & Termination
          </h2>
          <p className="mt-1">
            You may delete your account at any time from{' '}
            <Link to="/settings" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Account Settings
            </Link>
            . If you believe an automated posting restriction was issued in error, submit an appeal via{' '}
            <Link to="/support" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Contact & Support
            </Link>
            .
          </p>
        </div>
      </section>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          Aqua Community Privacy Policy
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Last Updated: November 2026 · Aqua Studio
        </p>
      </div>

      <section className="space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Information We Collect
          </h2>
          <p className="mt-1">
            When you sign in via Google Authentication, we store your chosen username, display name, bio, avatar/cover URLs, community memberships, posts, comments, watchlists, showcase entries, direct messages, and interface preferences (including light/dark theme) in Cloud Firestore. Your verified email address and private preference flags are isolated in a private collection accessible only to you and authorized platform administrators.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. Automated Safety & Policy Signals
          </h2>
          <p className="mt-1">
            To protect members from credential leaks, scam links, and automated flooding, our policy engine inspects submitted post text and recent posting frequency in real time. When a rule violation occurs, strike counts, posting-ban timestamps, and a brief reason summary are recorded on your account record so posting restrictions can be enforced fairly and shown in your Account Settings.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. Google Drive & GitHub Integrations
          </h2>
          <p className="mt-1">
            If you attach files from Google Drive or export a backup, your Google Drive OAuth access token is held strictly in active browser memory for your current session and is never written to browser localStorage or stored on Aqua Community servers. GitHub repository imports read public repository metadata you explicitly request.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Browser Storage & Interface Theme
          </h2>
          <p className="mt-1">
            Aqua Community uses local browser storage solely to persist your light/dark interface theme preference and unsaved post draft text on your device. We do not deploy third-party advertising trackers.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            5. Your Rights: Export & Permanent Deletion
          </h2>
          <p className="mt-1">
            You control your profile visibility, watchlist privacy, and direct-message permissions at any time. You can download a full JSON archive of your data or permanently delete your private records and anonymize public thread authorship from{' '}
            <Link to="/settings" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Account Settings
            </Link>
            .
          </p>
        </div>
      </section>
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
    <div className="mx-auto max-w-2xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Contact & Support</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Submit a support request or posting-ban appeal to the Aqua Studio team.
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
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option>General Support</option>
              <option>Account & Privacy</option>
              <option>Moderation Appeal</option>
              <option>Bug Report</option>
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Subject</label>
          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief summary..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Message</label>
          <textarea
            rows={5}
            required
            minLength={10}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Describe how we can help..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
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
    <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <div className="mb-4 flex justify-center">
        <AquaLogo className="h-12 w-12" />
      </div>
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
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
