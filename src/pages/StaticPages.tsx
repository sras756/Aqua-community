import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { AquaLogo } from '../components/ui/AquaLogo';
import { SeoHead } from '../components/seo/SeoHead';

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

  const orgStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Aqua Studio',
    brand: 'Aqua Community',
    description:
      'Built by Aqua Studio, Aqua Community unites anime, manga, and drama fans with software engineers, vibe coders, and indie game creators.',
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <SeoHead
        title="About Aqua Community"
        description="Learn how Aqua Community by Aqua Studio unites entertainment fandoms, software engineers, vibe coders, and indie game creators."
        structuredData={orgStructuredData}
      />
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
      <SeoHead
        title="Community Guidelines"
        description="Read Aqua Community standards for respectful dialogue, spoiler etiquette, honest attribution, and safe code sharing."
      />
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
      <SeoHead
        title="Terms & Conditions"
        description="Review Aqua Community Terms and Conditions covering Google and Anonymous Guest accounts, user content, safety reporting, AI tools, automated enforcement, and appeals."
      />
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Aqua Community Terms &amp; Conditions
          </h1>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link to="/privacy" className="text-sky-600 hover:underline dark:text-sky-400">
              Privacy Policy
            </Link>
            <Link to="/guidelines" className="text-sky-600 hover:underline dark:text-sky-400">
              Community Guidelines
            </Link>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Effective Date: December 2026 · Operated by Aqua Studio
        </p>
      </div>

      <section className="space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Acceptance of Terms &amp; Account Types
          </h2>
          <p className="mt-1">
            By accessing or using Aqua Community, you agree to comply with these Terms &amp; Conditions, our{' '}
            <Link to="/guidelines" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Community Guidelines
            </Link>
            , and our{' '}
            <Link to="/privacy" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Privacy Policy
            </Link>
            . Aqua Community offers two participation modes:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <strong>Verified Google Members:</strong> Full access to publish posts, create and moderate communities, upload Developer Showcase projects, follow members, send direct messages, and appear on the public Leaderboard.
            </li>
            <li>
              <strong>Anonymous Guest Sessions:</strong> Temporary browser-based access to browse feeds, vote, comment, bookmark discussions, track watchlists, and submit safety reports. Guest sessions are tied to your current browser identity unless upgraded to a Google Account; clearing browser storage or signing out permanently ends access to an unlinked guest session.
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. User Content, Watchlists &amp; Ownership
          </h2>
          <p className="mt-1">
            You retain full ownership of all original posts, comments, vibe-coding prompts, code snippets, developer showcase entries, and watchlist notes you submit. By publishing public or community content, you grant Aqua Studio a non-exclusive, worldwide, royalty-free license to host, index, format, and display that content within Aqua Community according to your chosen profile, community, and watchlist visibility settings.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. Prohibited Conduct &amp; Automated Policy Enforcement
          </h2>
          <p className="mt-1">
            You may not publish exposed secrets or API keys, phishing or IP-grabbing URLs, malware, scams, unsolicited promotional link spam, rapid automated post floods, non-consensual personal information (doxxing), harassment, or violent threats. Aqua Community operates an automated policy control system alongside community moderation:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>First policy violation issues a temporary 3-day posting restriction.</li>
            <li>Second policy violation issues a temporary 7-day posting restriction.</li>
            <li>Third strike or severe safety violations (such as leaked credentials, phishing, or violent threats) result in a permanent posting ban or account suspension.</li>
            <li>Members under a temporary or permanent posting restriction retain read-only feed access and may submit an appeal through Support.</li>
          </ul>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Safety Reporting &amp; Community Moderation
          </h2>
          <p className="mt-1">
            Members and guests may report posts, comments, user profiles, or communities that violate platform rules. Community owners, designated moderators, and platform administrators review reports and may remove violating content, lock threads, mute/ban community members, or dismiss unfounded reports. Abusing the reporting system with false or harassing reports may lead to account restrictions.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            5. Ranks, Leaderboards &amp; Achievements
          </h2>
          <p className="mt-1">
            Public standings on the{' '}
            <Link to="/leaderboard" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Leaderboard
            </Link>
            , reputation tiers (from Newcomer through Grand Sovereign), and milestone badges are calculated from authentic community activity, votes, posts, showcase builds, and watchlists. Vote manipulation, multi-account farming, or coordinated brigading is prohibited and may result in rank reset or account suspension.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            6. AI-Assisted Features &amp; Output Disclaimer
          </h2>
          <p className="mt-1">
            Optional AI-assisted tools—including semantic search ranking, thread digests, code and prompt breakdowns, and draft writing assistance—are provided for convenience only. AI summaries and code suggestions may contain inaccuracies; you remain solely responsible for reviewing any code, commands, or information before relying on them.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            7. Third-Party Services &amp; News Aggregation
          </h2>
          <p className="mt-1">
            The Aqua Chronicle newspaper surfaces live headlines and summaries from external publishers via Google News alongside community coverage. Attached Google Drive files, linked GitHub repositories, GitHub Pages deployments, and external URLs remain subject to their respective third-party terms and licenses.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            8. Disclaimers, Appeals &amp; Account Termination
          </h2>
          <p className="mt-1">
            Aqua Community is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of uninterrupted availability. You may delete your account at any time in{' '}
            <Link to="/settings" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Account Settings
            </Link>
            . To appeal a moderation decision or report a legal/safety concern, contact us via{' '}
            <Link to="/support" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Contact &amp; Support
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
      <SeoHead
        title="Privacy Policy"
        description="Understand how Aqua Community handles Google and Anonymous Guest sessions, Cloud Firestore data, safety reports, AI search/digests, Google Drive Picker, exports, and deletion."
      />
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Aqua Community Privacy Policy
          </h1>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link to="/terms" className="text-sky-600 hover:underline dark:text-sky-400">
              Terms &amp; Conditions
            </Link>
            <Link to="/settings" className="text-sky-600 hover:underline dark:text-sky-400">
              Privacy Settings
            </Link>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Last Updated: December 2026 · Aqua Studio
        </p>
      </div>

      <section className="space-y-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Information We Collect &amp; How It Is Stored
          </h2>
          <p className="mt-1">
            Depending on how you participate, Aqua Community stores the following records in Google Cloud Firestore:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <strong>Verified Google Accounts:</strong> Public profile details (chosen username, display name, bio, avatar/cover URLs, social links, reputation, and achievements), community memberships, posts, comments, votes, bookmarks, watchlists, showcase entries, and direct messages. Your Google email address, verification status, notification settings, and privacy preferences are stored separately in a private user collection accessible only to you and authorized platform administrators.
            </li>
            <li>
              <strong>Anonymous Guest Sessions:</strong> A temporary guest identifier, guest handle, comments, votes, bookmarks, watchlists, and submitted safety reports. No email address is collected during a guest session unless you choose to link a Google Account.
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. Safety Reports, Moderation Logs &amp; Policy Signals
          </h2>
          <p className="mt-1">
            When you submit a report against a post, comment, profile, or community, we record your reporter identifier, chosen reason category, details, and target preview so community moderators or platform administrators can investigate and display resolution updates in your Settings safety tracker. To prevent credential leaks, scam links, and automated spam, our policy engine inspects post text and posting frequency, recording strike counts and active posting restrictions on your account record when violations occur.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. AI Features &amp; Semantic Search Processing
          </h2>
          <p className="mt-1">
            When you actively trigger semantic search on the Search page or request an AI Thread Digest, AI Code/Prompt Review, or Draft Assist, only the search query and relevant public post/community text are sent through Aqua Community&rsquo;s backend API to Gemini models to generate rankings or summaries. Private direct messages and private user email records are never sent to AI search indexing.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Google Drive Picker, GitHub &amp; Google News
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              <strong>Google Drive:</strong> If you use Google Picker to attach Drive files to posts or showcase entries, your Google OAuth Drive access token is held strictly in active browser memory for your current session and is never saved to localStorage or Aqua Community servers. Only the file metadata and shareable view link you explicitly choose to attach are saved with your post or project.
            </li>
            <li>
              <strong>GitHub:</strong> Connecting GitHub in the Developer Showcase reads your selected repository metadata so you can publish project cards and GitHub Pages links.
            </li>
            <li>
              <strong>Google News:</strong> Headlines displayed in The Aqua Chronicle are fetched via public news feeds without sharing your personal account identity with external publishers.
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            5. Browser Storage &amp; No Ad Tracking
          </h2>
          <p className="mt-1">
            Firebase Authentication uses standard browser IndexedDB/storage solely to keep you signed in across page reloads, and Aqua Community uses browser storage to remember your light/dark interface theme and unsaved composer drafts on your device. We do not sell your personal data or deploy third-party advertising trackers.
          </p>
        </div>

        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            6. Visibility Controls, Data Export &amp; Account Deletion
          </h2>
          <p className="mt-1">
            You can configure profile visibility (Public or Members Only), watchlist visibility (Public or Private), direct-message permissions, and notification preferences at any time from{' '}
            <Link to="/settings" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Account Settings
            </Link>
            . You can also export your saved reading list as Markdown from{' '}
            <Link to="/bookmarks" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Saved Bookmarks
            </Link>
            , download a full JSON archive of your account data, or permanently delete your private records and anonymize public thread authorship from Settings. For privacy inquiries, contact us via{' '}
            <Link to="/support" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Contact &amp; Support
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
      <SeoHead
        title="Contact & Support"
        description="Submit a support ticket, bug report, account inquiry, or moderation appeal to the Aqua Community team."
      />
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

