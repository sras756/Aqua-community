import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { AquaLogo } from '../components/ui/AquaLogo';
import { SeoHead } from '../components/seo/SeoHead';
import { Select } from '../components/ui/AnimatedSelect';

interface TocSection {
  id: string;
  label: string;
}

function LegalDocumentShell({
  title,
  subtitle,
  activePage,
  sections,
  children,
}: {
  title: string;
  subtitle: string;
  activePage: 'guidelines' | 'terms' | 'privacy';
  sections: TocSection[];
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-5xl grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* Left Sticky Table of Contents & Legal Switcher */}
      <aside className="lg:sticky lg:top-20 lg:self-start space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Policy Suite
          </p>
          <nav className="mt-2.5 flex flex-col gap-1 text-xs font-medium">
            <Link
              to="/guidelines"
              className={`rounded-md px-2.5 py-1.5 transition-colors ${
                activePage === 'guidelines'
                  ? 'bg-sky-50 font-semibold text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50'
              }`}
            >
              Community Guidelines
            </Link>
            <Link
              to="/terms"
              className={`rounded-md px-2.5 py-1.5 transition-colors ${
                activePage === 'terms'
                  ? 'bg-sky-50 font-semibold text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50'
              }`}
            >
              Terms &amp; Conditions
            </Link>
            <Link
              to="/privacy"
              className={`rounded-md px-2.5 py-1.5 transition-colors ${
                activePage === 'privacy'
                  ? 'bg-sky-50 font-semibold text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/50'
              }`}
            >
              Privacy Policy
            </Link>
          </nav>

          <p className="mt-5 border-t border-slate-100 pt-4 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800 dark:text-slate-500">
            On This Page
          </p>
          <ul className="mt-2 space-y-1 text-xs">
            {sections.map((sec) => (
              <li key={sec.id}>
                <a
                  href={`#${sec.id}`}
                  className="block rounded px-2 py-1 text-slate-600 hover:bg-[#f6f8fb] hover:text-sky-600 dark:text-slate-400 dark:hover:bg-[#070b12] dark:hover:text-sky-400"
                >
                  {sec.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Main Document */}
      <article className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-8 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-100">
        <header className="border-b border-slate-200 pb-5 dark:border-slate-800">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-slate-100">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
          <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
            Effective Date: December 16, 2026 · Operated by Aqua Studio
          </p>
        </header>

        <div className="mt-6 space-y-7 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {children}
        </div>
      </article>
    </div>
  );
}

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
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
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
            Built by <strong>Aqua Studio</strong> under the Aqua ecosystem, Aqua Community brings together passionate entertainment fans across anime, manga, manhwa, donghua, and global dramas alongside software engineers, vibe coders, independent manga artists, and indie game creators—powered by real-time messaging, daily creator streaks, seasonal community events, and transparent safety controls.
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
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {val}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const GUIDELINES_TOC: TocSection[] = [
  { id: 'dialogue', label: '1. Respectful Dialogue' },
  { id: 'spoilers', label: '2. Spoilers & 18+ Labels' },
  { id: 'manga-rights', label: '3. Manga, Tips & Events' },
  { id: 'safe-code', label: '4. Safe Code & Attribution' },
  { id: 'messaging-enforcement', label: '5. Messages & Strikes' },
];

export function GuidelinesPage() {
  return (
    <>
      <SeoHead
        title="Community Guidelines"
        description="Read Aqua Community rules covering respectful dialogue, 18+ content labels, manga creator rights, seasonal events, safe code, and direct messaging."
      />
      <LegalDocumentShell
        title="Aqua Community Guidelines"
        subtitle="Shared standards keeping fandom discussions, engineering showcases, manga publishing, seasonal events, and direct messaging constructive and safe."
        activePage="guidelines"
        sections={GUIDELINES_TOC}
      >
        <section id="dialogue" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Respectful Dialogue &amp; Community Conduct
          </h2>
          <p>
            Engage constructively across anime, manga, drama, software engineering, and indie game communities. Critique artwork, architectures, and stories thoughtfully without attacking individuals. Harassment, hate speech, targeted brigading, doxxing, and impersonation of creators, verified badges, or moderators are strictly prohibited.
          </p>
        </section>

        <section id="spoilers" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. Spoiler Protection &amp; Mature (18+) Content Labeling
          </h2>
          <p>
            Always enable post-level spoiler protection when discussing recent anime episodes, finale chapters, or plot twists, and wrap inline spoiler text using <code>||spoiler||</code> syntax. Creators publishing mature-themed fiction or graphic novels inside the Manga Studio must accurately enable the <strong>Mature (18+)</strong> flag so underage members remain protected by our Age Verification Gate. Sexually explicit illegal material, non-consensual content, and any sexualization of minors result in immediate permanent bans.
          </p>
        </section>

        <section id="manga-rights" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. Original Manga, Creator Tip Links &amp; Seasonal Fair Play
          </h2>
          <p>
            In the Manga Artist Studio, publish only original illustrations, comic chapters, or works you have explicit legal authority to distribute for free community reading. Re-uploading commercial scanlations or pirated chapters results in immediate removal. Verified creators and artists sharing external Reader Tip / Support links (e.g., Ko-fi, Patreon) must ensure URLs lead solely to legitimate creator pages. Multi-account farming of Daily Check-In streaks, votes, or seasonal Christmas/New Year/Ramadan gift rewards is prohibited.
          </p>
        </section>

        <section id="safe-code" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Safe Code, Vibe Prompts &amp; Honest Attribution
          </h2>
          <p>
            Credit open-source libraries, collaborators, artists, and AI-assisted coding workflows transparently. Never publish live API keys, private tokens, OAuth client secrets, phishing URLs, IP grabbers, obfuscated droppers, or malicious executables in posts, showcase entries, direct messages, or comments.
          </p>
        </section>

        <section id="messaging-enforcement" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            5. Direct Messaging, Library Connectors &amp; Enforcement
          </h2>
          <p>
            Respect member inbox preferences configured in{' '}
            <Link to="/settings" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Settings
            </Link>
            . Unsolicited bulk messaging, abusive reactions, holiday card spam, scam solicitations, or harmful links inside private or group chats are grounds for immediate messaging and account restrictions. Use Reading Library Connectors solely to organize your own reading progress. Violations follow our 3-strike escalation policy (3-day ban, 7-day ban, then permanent restriction), with appeals handled via{' '}
            <Link to="/support" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Contact &amp; Support
            </Link>
            .
          </p>
        </section>
      </LegalDocumentShell>
    </>
  );
}

const TERMS_TOC: TocSection[] = [
  { id: 'accounts', label: '1. Age & Account Modes' },
  { id: 'content', label: '2. Content, Manga & Tips' },
  { id: 'connectors', label: '3. Imports & Connectors' },
  { id: 'enforcement', label: '4. Policy & 3-Strike Bans' },
  { id: 'moderation', label: '5. Reporting & Appeals' },
  { id: 'ai-ranks', label: '6. Ranks, Gifts & AI' },
  { id: 'termination', label: '7. Third Parties & Closure' },
];

export function TermsPage() {
  return (
    <>
      <SeoHead
        title="Terms & Conditions"
        description="Review Aqua Community Terms and Conditions covering age verification, accounts, manga studio rights, external tip links, seasonal rewards, and safety enforcement."
      />
      <LegalDocumentShell
        title="Aqua Community Terms &amp; Conditions"
        subtitle="Binding terms governing age eligibility, creator publishing, direct messaging, seasonal rewards, and automated safety controls."
        activePage="terms"
        sections={TERMS_TOC}
      >
        <section id="accounts" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Acceptance, Age Eligibility (13+ / 18+) &amp; Account Modes
          </h2>
          <p>
            By accessing or using Aqua Community, you confirm that you are at least <strong>13 years old</strong> (or the minimum digital consent age required in your jurisdiction) and agree to these Terms &amp; Conditions, our{' '}
            <Link to="/guidelines" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Community Guidelines
            </Link>
            , and our{' '}
            <Link to="/privacy" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Privacy Policy
            </Link>
            . Access to content flagged as <strong>Mature (18+)</strong> requires completing in-app Age Verification confirming you are 18 or older and opting in under Settings &rarr; Privacy &amp; Safety.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Verified Google Members:</strong> Full access to publish posts, create or moderate communities, publish free series in the Manga Artist Studio, send direct/group messages, unwrap seasonal gifts, and appear on the Leaderboard.
            </li>
            <li>
              <strong>Anonymous Guest Sessions:</strong> Temporary browser-scoped access to browse public feeds, comment, vote, bookmark discussions, maintain personal watchlists, and submit safety reports. Clearing browser storage or signing out permanently ends access to an unlinked guest session.
            </li>
          </ul>
        </section>

        <section id="content" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. User Content, Manga Studio &amp; Direct Creator Support Links
          </h2>
          <p>
            You retain full ownership of all posts, comments, vibe prompts, code snippets, developer showcase entries, watchlists, direct messages, and original manga/manhwa chapters you upload. By publishing public content on Aqua Community, you grant Aqua Studio a non-exclusive, worldwide, royalty-free license to host, format, cache, and display your content in accordance with your chosen visibility settings. Creators who attach external tip or storefront links (such as Ko-fi, Patreon, or personal websites) do so independently: Aqua Community charges 0% commission, processes no payment transactions, and is not a party to any external creator transaction.
          </p>
        </section>

        <section id="connectors" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. Read Library Imports &amp; External Website Connectors
          </h2>
          <p>
            Reading Tracker import tools and external catalog connectors (such as reading list URL parsers and manga catalog metadata lookups) are provided solely to help you organize personal reading lists and discover public titles. You agree not to abuse connector endpoints for automated bulk scraping, denial-of-service requests, or circumvention of third-party site restrictions.
          </p>
        </section>

        <section id="enforcement" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Prohibited Conduct &amp; Automated 3-Strike Policy
          </h2>
          <p>
            You may not publish leaked credentials, phishing or malware URLs, scams, rapid automated spam floods, non-consensual private information, misrepresentation of age verification, or violent threats. Our automated policy system enforces the following escalation alongside human review:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>First violation: temporary 3-day posting restriction.</li>
            <li>Second violation: temporary 7-day posting restriction.</li>
            <li>Third strike or critical safety violation: permanent posting ban or full account suspension.</li>
          </ul>
        </section>

        <section id="moderation" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            5. Safety Reporting, Community Moderation &amp; Appeals
          </h2>
          <p>
            Community owners, moderators, and platform administrators investigate user-submitted safety reports and may remove content, lock threads, or restrict community access. You can track reports you have filed inside{' '}
            <Link to="/settings#my-reports" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Settings &rarr; Privacy &amp; Safety
            </Link>
            , and file moderation appeals through{' '}
            <Link to="/support" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Contact &amp; Support
            </Link>
            .
          </p>
        </section>

        <section id="ai-ranks" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            6. Reputation, Streaks, Seasonal Gifts &amp; AI Disclaimers
          </h2>
          <p>
            Leaderboard standings, reputation scores, daily check-in streaks, Verified Creator seals, seasonal holiday gifts/cards, and achievement badges are virtual community recognition features with zero monetary or redeemable cash value. Aqua Studio may adjust or revoke seasonal perks or badges obtained through manipulation. Optional AI-assisted utilities—such as semantic search, thread digests, draft polish, and code breakdowns—are convenience aids whose outputs you must independently verify before use.
          </p>
        </section>

        <section id="termination" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            7. Third-Party Services &amp; Account Termination
          </h2>
          <p>
            Aqua Community is provided &ldquo;as is&rdquo; and &ldquo;as available.&rdquo; Attached Google Drive files, GitHub repositories, external manga catalogs, external creator support pages, and linked publisher articles remain governed by their respective third-party terms. You may permanently delete your account at any time in{' '}
            <Link to="/settings" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Account Settings
            </Link>
            .
          </p>
        </section>
      </LegalDocumentShell>
    </>
  );
}

const PRIVACY_TOC: TocSection[] = [
  { id: 'collected-data', label: '1. Account & Age Data' },
  { id: 'messaging-data', label: '2. Messages, Pins & Reactions' },
  { id: 'google-services', label: '3. Google Services' },
  { id: 'imports-storage', label: '4. Imports & Browser Storage' },
  { id: 'safety-ai', label: '5. Safety & Search Scope' },
  { id: 'controls-deletion', label: '6. Controls, Export & Deletion' },
];

export function PrivacyPage() {
  return (
    <>
      <SeoHead
        title="Privacy Policy"
        description="Understand how Aqua Community protects profile data, age verification status, private messages, Google Drive integrations, exports, and deletion."
      />
      <LegalDocumentShell
        title="Aqua Community Privacy Policy"
        subtitle="How we collect, isolate, protect, export, and delete your account, age eligibility, messaging, and reading records."
        activePage="privacy"
        sections={PRIVACY_TOC}
      >
        <section id="collected-data" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            1. Account, Profile &amp; Age Verification Data
          </h2>
          <p>
            Aqua Community stores records across Google Cloud Firestore with strict separation between public profile records and private account records:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Verified Google Accounts:</strong> Public profile fields (handle, display name, bio, avatar/cover URLs, social links, reputation, badges, role flair), plus private account fields (email address, notification settings, privacy controls, and policy status) accessible only to you and authorized administrators.
            </li>
            <li>
              <strong>Age Verification Privacy (Minimum Data Principle):</strong> When you complete Age Verification (13+ eligibility or 18+ Mature content access), your birth month and year are evaluated solely to verify age thresholds. Only boolean eligibility flags (<code>isMinimumAgeConfirmed</code>, <code>isAdultVerified</code>, <code>allowMatureContent</code>) and timestamp are stored in your private account settings—never on public profiles, feeds, or public creator JSON endpoints.
            </li>
            <li>
              <strong>Anonymous Guest Sessions:</strong> Temporary browser-associated identifier, guest handle, votes, comments, bookmarks, watchlists, daily check-ins, and submitted safety reports. No email address is collected during guest sessions.
            </li>
          </ul>
        </section>

        <section id="messaging-data" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            2. Direct Messages, Reactions, Pins &amp; Attachments
          </h2>
          <p>
            Messages, replies, edits, emoji reactions, pinned message previews, mute preferences, image uploads, and Google Drive file links sent inside Direct and Group conversations are restricted strictly to authenticated participants of that thread. Private messages are never exposed to public feeds, public creator JSON feeds, or community search indexes.
          </p>
        </section>

        <section id="google-services" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            3. Connected Google Services (Drive &amp; News)
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Google Drive &amp; Picker:</strong> Your OAuth Drive access token stays strictly in active browser memory for your session and is never stored on disk or localStorage. Only file metadata and view links you explicitly attach or backup files you export are written.
            </li>
            <li>
              <strong>Google News &amp; Dev Tools:</strong> News headlines in The Aqua Chronicle and optional PageSpeed/OSV developer audits execute without disclosing private user identifiers to third-party publishers.
            </li>
          </ul>
        </section>

        <section id="imports-storage" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            4. Library Imports, Browser Storage &amp; Zero Ad Trackers
          </h2>
          <p>
            External reading lists imported into your Manga or Watchlist tracker are stored strictly inside your own library records. Browser localStorage is used exclusively for interface preferences (light/dark theme, seasonal theme preference, reader canvas theme), New Year local goal lists, Ramadan city preference, and unsaved post composer drafts. Aqua Community does not sell user data or deploy third-party cross-site advertising trackers.
          </p>
        </section>

        <section id="safety-ai" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            5. Automated Safety Signals &amp; Search Scope
          </h2>
          <p>
            Submitted public posts are checked automatically for leaked credentials, malicious URLs, and flood spam, storing strike records when policy violations occur. When you invoke semantic search, thread digests, or draft polish, only the active query and relevant public post content are processed—private emails, age verification flags, and direct messages are always excluded.
          </p>
        </section>

        <section id="controls-deletion" className="scroll-mt-24 space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            6. Your Controls, Data Export &amp; Account Deletion
          </h2>
          <p>
            From{' '}
            <Link to="/settings" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Settings &amp; Account Center
            </Link>
            , you can manage age verification &amp; 18+ content filtering, profile visibility, watchlist visibility, DM inbox permissions, Public Creator Directory listing, and search engine indexing. You can download a complete JSON archive of your account, export reading lists as Markdown from{' '}
            <Link to="/bookmarks" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Bookmarks
            </Link>
            , export chat transcripts directly in Messages, or permanently delete your private records and anonymize public thread authorship at any time. Privacy requests can also be sent via{' '}
            <Link to="/support" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Contact &amp; Support
            </Link>
            .
          </p>
        </section>
      </LegalDocumentShell>
    </>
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
    <div className="mx-auto max-w-2xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 sm:p-8 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-100">
      <SeoHead
        title="Contact & Support"
        description="Submit a support ticket, bug report, account inquiry, or moderation appeal to the Aqua Community team."
      />
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Contact &amp; Support</h1>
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
              className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Category</label>
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            >
              <option>General Support</option>
              <option>Account &amp; Privacy</option>
              <option>Moderation Appeal</option>
              <option>Bug Report</option>
            </Select>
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
            className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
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
            className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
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
