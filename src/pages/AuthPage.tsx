import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookmarkCheck,
  Check,
  Code2,
  ExternalLink,
  Eye,
  Film,
  FolderOpen,
  LockKeyhole,
  Newspaper,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { DIVISION_META } from '../shared/taxonomy';
import { getUserRank } from '../shared/ranks';
import { getSeasonalThemeMeta } from '../shared/seasonalEvents';
import { AquaLogo } from '../components/ui/AquaLogo';
import { SeasonalAccentIcon } from '../components/ui/SeasonalDecor';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { SeoHead } from '../components/seo/SeoHead';

const PLATFORM_FEATURES = [
  {
    icon: Film,
    title: 'Watchlists & Tracker',
    desc: 'Log episode or chapter progress, private vs. public lists, and star ratings.',
  },
  {
    icon: Code2,
    title: 'Dev Showcase & Prompts',
    desc: 'Share code snippets, vibe-coding workflows, and playable indie devlogs.',
  },
  {
    icon: Newspaper,
    title: 'The Aqua Chronicle',
    desc: 'Read curated community dispatches alongside live Google News editions.',
  },
  {
    icon: FolderOpen,
    title: 'Google Drive & Picker',
    desc: 'Attach specs or screenshots via Google Picker and back up your account JSON.',
  },
];

const ACCESS_COMPARISON = [
  {
    capability: 'Browse feeds, Explore, Chronicle & Search',
    google: true,
    guest: true,
  },
  {
    capability: 'Upvote, react, poll vote & comment on threads',
    google: true,
    guest: true,
  },
  {
    capability: 'Maintain personal watchlists, bookmarks & safety reports',
    google: true,
    guest: true,
  },
  {
    capability: 'Create posts, launch communities & send direct messages',
    google: true,
    guest: false,
  },
  {
    capability: 'Google Drive Picker attachments & JSON Drive backups',
    google: true,
    guest: false,
  },
  {
    capability: 'Permanent @handle, achievements & cross-device sync',
    google: true,
    guest: false,
  },
];

export function AuthPage({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const {
    profile,
    isAnonymous,
    loginWithGoogle,
    loginAnonymously,
    upgradeWithGoogle,
    logout,
  } = useAuth();
  const { activeSeason } = useTheme();
  const seasonMeta = getSeasonalThemeMeta(activeSeason);
  const navigate = useNavigate();

  const [busyAction, setBusyAction] = useState<'google' | 'guest' | 'upgrade' | null>(null);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const authTitle =
    mode === 'register'
      ? 'Join Aqua Community'
      : mode === 'forgot'
        ? 'Account Recovery & Access Help'
        : 'Sign In to Aqua Community';

  const handleGoogleSignIn = async () => {
    setError('');
    setStatusMsg('');
    setBusyAction('google');
    try {
      const signedIn = await loginWithGoogle();
      if (signedIn) {
        navigate('/');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to complete Google Sign-In. Please allow popups and try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAnonymousSignIn = async () => {
    setError('');
    setStatusMsg('');
    setBusyAction('guest');
    try {
      await loginAnonymously();
      navigate('/');
    } catch (err: any) {
      setError(
        err?.message ||
          'Unable to start an anonymous guest session. Ensure Anonymous sign-in is enabled in Firebase Authentication.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpgrade = async () => {
    setError('');
    setStatusMsg('');
    setBusyAction('upgrade');
    try {
      const linked = await upgradeWithGoogle();
      if (linked) {
        setStatusMsg('Guest session linked to Google. Your watchlists, bookmarks, and activity are preserved.');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not link Google account to this guest session.');
    } finally {
      setBusyAction(null);
    }
  };

  const rank = profile ? getUserRank(profile) : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <SeoHead
        title={authTitle}
        description="Sign in with Google or start an Anonymous Guest session to explore anime, manga, dramas, software engineering, and indie game dev on Aqua Community."
        noIndex
      />

      <div className="grid items-stretch gap-6 lg:grid-cols-12">
        {/* Left Column: Platform Architecture & Capability Comparison */}
        <section className={`flex flex-col justify-between space-y-6 rounded-xl border ${seasonMeta.borderClass} bg-white p-6 sm:p-8 lg:col-span-7 dark:bg-slate-900`}>
          <div className="space-y-6">
            <div className="flex items-start gap-3.5">
              <AquaLogo className="h-11 w-11 shrink-0" />
              <div>
                <p className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${seasonMeta.accentTextClass}`}>
                  <SeasonalAccentIcon season={activeSeason} className="h-3.5 w-3.5 shrink-0" />
                  <span>Aqua Studio · {seasonMeta.badge}</span>
                </p>
                <h1 className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
                  Aqua Community
                </h1>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  One structured space uniting Entertainment fandoms and Technology builders — with real-time feeds, moderated communities, watchlists, and developer showcases.
                </p>
              </div>
            </div>

            {/* Divisions */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {DIVISION_META.entertainment.label}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {DIVISION_META.entertainment.categories.slice(0, 8).join(' · ')} · International dramas
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {DIVISION_META.technology.label}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {DIVISION_META.technology.categories.slice(0, 7).join(' · ')} · Indie games
                </p>
              </div>
            </div>

            {/* Core Workspace Modules */}
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Included Workspace Modules
              </h2>
              <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                {PLATFORM_FEATURES.map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {feat.title}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                          {feat.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Access Comparison */}
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Google Member vs. Anonymous Guest Access
              </h2>
              <div className="mt-2 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2 font-medium">Capability</th>
                      <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Google</th>
                      <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Guest</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ACCESS_COMPARISON.map((row) => (
                      <tr key={row.capability}>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{row.capability}</td>
                        <td className="px-3 py-2 text-center text-emerald-600 dark:text-emerald-400">
                          {row.google ? <Check className="mx-auto h-3.5 w-3.5" /> : '—'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {row.guest ? (
                            <Check className="mx-auto h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">Upgrade</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <Link to="/privacy" className="hover:text-sky-600 hover:underline dark:hover:text-sky-400">
              Privacy Policy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms" className="hover:text-sky-600 hover:underline dark:hover:text-sky-400">
              Terms of Service
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/guidelines" className="hover:text-sky-600 hover:underline dark:hover:text-sky-400">
              Community Guidelines
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/support" className="hover:text-sky-600 hover:underline dark:hover:text-sky-400">
              Support & Appeals
            </Link>
          </div>
        </section>

        {/* Right Column: Sign-In / Guest / Recovery Controls */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-5">
            {/* Auth Mode Navigation Tabs */}
            <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <Link
                to="/login"
                className={`flex-1 rounded-md px-3 py-1.5 text-center text-xs font-medium whitespace-nowrap shrink-0 ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className={`flex-1 rounded-md px-3 py-1.5 text-center text-xs font-medium whitespace-nowrap shrink-0 ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </Link>
              <Link
                to="/forgot-password"
                className={`flex-1 rounded-md px-3 py-1.5 text-center text-xs font-medium whitespace-nowrap shrink-0 ${
                  mode === 'forgot'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Recovery
              </Link>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-300">
                {error}
              </div>
            )}

            {statusMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-300">
                {statusMsg}
              </div>
            )}

            {profile && !isAnonymous ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/25">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="h-4 w-4" />
                    <span>Verified Google Session Active</span>
                  </div>
                  <p className="mt-2 text-base font-bold text-slate-900 dark:text-slate-100">
                    {profile.displayName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    @{profile.username || 'pending_handle'} · {profile.email}
                  </p>
                  {rank && (
                    <p className="mt-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {rank.current.title} · <span className="font-mono tabular-nums">{profile.reputation}</span> pts
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2.5">
                  <Link
                    to="/"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600"
                  >
                    <span>Continue to Home Feed</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={profile.username ? `/u/${profile.username}` : '/settings'}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-center text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      My Profile
                    </Link>
                    <Link
                      to="/settings"
                      className="rounded-lg border border-slate-200 px-3 py-2 text-center text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Account Settings
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : profile && isAnonymous ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900/60 dark:bg-sky-950/30">
                  <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-300">
                    <Eye className="h-4 w-4" />
                    <span>Anonymous Guest Session Active</span>
                  </div>
                  <p className="mt-2 text-base font-bold text-slate-900 dark:text-slate-100">
                    {profile.displayName}
                  </p>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    @{profile.username}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    You can vote, react, comment, track watchlists, bookmark threads, and submit moderation reports right now. Link your Google account whenever you want to claim a custom handle, publish posts, send DMs, or back up to Google Drive — all guest activity stays attached to your account.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleUpgrade}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {busyAction === 'upgrade'
                        ? 'Linking Google Account...'
                        : 'Link Google Account & Keep Activity'}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/"
                      className="rounded-lg border border-slate-200 px-3 py-2 text-center text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Continue to Feed
                    </Link>
                    <Link
                      to="/settings"
                      className="rounded-lg border border-slate-200 px-3 py-2 text-center text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Guest Settings
                    </Link>
                  </div>

                  <button
                    type="button"
                    onClick={() => logout()}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    End Guest Session
                  </button>
                </div>
              </div>
            ) : mode === 'forgot' ? (
              <div className="space-y-4">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                    <LockKeyhole className="h-5 w-5 text-sky-600 dark:text-sky-400" />
                    Passwordless Recovery
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Aqua Community never stores or manages passwords locally. Member accounts authenticate directly through Google OAuth, and temporary sessions use Firebase Anonymous Auth.
                  </p>
                </div>

                <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950/50">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Recovery Checklist
                  </p>
                  <ul className="list-disc space-y-1.5 pl-4 text-slate-600 dark:text-slate-400">
                    <li>Recover or reset your Google password via Google Account Recovery.</li>
                    <li>Verify two-factor security alerts in Google Account Security.</li>
                    <li>Need help with a suspended handle or appeal? Contact Aqua Support.</li>
                  </ul>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <a
                      href="https://accounts.google.com/signin/recovery"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Google Recovery <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href="https://myaccount.google.com/security"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Google Security <ExternalLink className="h-3 w-3" />
                    </a>
                    <Link
                      to="/support"
                      className="font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Aqua Support
                    </Link>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <GoogleSignInButton
                    label="Sign in with Google"
                    onClick={handleGoogleSignIn}
                    disabled={busyAction !== null}
                    className="w-full"
                  />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleAnonymousSignIn}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <UserCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <span>
                      {busyAction === 'guest' ? 'Starting Guest Session...' : 'Continue as Anonymous Guest'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {mode === 'register' ? 'Create your Aqua account' : 'Welcome back'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {mode === 'register'
                      ? 'Authenticate with Google for full creator & community tools, or enter as an Anonymous Guest to explore right away.'
                      : 'Choose Google Sign-In for full access, or start an Anonymous Guest session with zero sign-up friction.'}
                  </p>
                </div>

                <div className="space-y-3">
                  <GoogleSignInButton
                    label={
                      busyAction === 'google'
                        ? 'Connecting to Google...'
                        : mode === 'register'
                          ? 'Create Account with Google'
                          : 'Continue with Google'
                    }
                    onClick={handleGoogleSignIn}
                    disabled={busyAction !== null}
                    className="w-full"
                  />

                  <div className="relative flex items-center py-1">
                    <div className="grow border-t border-slate-200 dark:border-slate-800" />
                    <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      or explore immediately
                    </span>
                    <div className="grow border-t border-slate-200 dark:border-slate-800" />
                  </div>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleAnonymousSignIn}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    <UserCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    <span>
                      {busyAction === 'guest'
                        ? 'Starting Anonymous Session...'
                        : 'Continue as Anonymous Guest'}
                    </span>
                  </button>
                </div>

                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <div className="flex items-start gap-2">
                    <BookmarkCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span>
                      <strong>Upgrade anytime:</strong> Activity created in an Anonymous Guest session stays linked when you later connect your Google account.
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span>
                      <strong>Safety first:</strong> Anonymous guests can flag unsafe posts, comments, profiles, or communities and track report status in Settings.
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <p className="mt-6 border-t border-slate-200 pt-4 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
            By continuing, you agree to the{' '}
            <Link to="/terms" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Terms of Service
            </Link>
            ,{' '}
            <Link to="/privacy" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Privacy Policy
            </Link>
            , and{' '}
            <Link to="/guidelines" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
              Community Guidelines
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
