import React from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { SeoHead } from './components/seo/SeoHead';
import { EmptyState } from './components/ui/EmptyState';
import { AuthProvider } from './contexts/AuthContext';
import { RealtimeProvider } from './contexts/RealtimeContext';
import { ThemeProvider } from './contexts/ThemeContext';
import {
  firebaseInitError,
  isFirebaseConfigured,
  missingFirebaseConfigKeys,
} from './lib/firebase';
import { BookmarksPage } from './pages/BookmarksPage';
import { CommunitiesPage } from './pages/CommunitiesPage';
import { CommunityDetailPage } from './pages/CommunityDetailPage';
import { CommunityManagePage } from './pages/CommunityManagePage';
import { ExplorePage } from './pages/ExplorePage';
import { HomePage } from './pages/HomePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { MessagesPage } from './pages/MessagesPage';
import { NewspaperPage } from './pages/NewspaperPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PostDetailPage } from './pages/PostDetailPage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { ShowcasePage } from './pages/ShowcasePage';
import { AuthPage } from './pages/AuthPage';
import {
  AboutPage,
  GuidelinesPage,
  PrivacyPage,
  SupportPage,
  TermsPage,
} from './pages/StaticPages';
import { SubmitPostPage } from './pages/SubmitPostPage';
import { MangaPage } from './pages/MangaPage';
import { MangaReaderPage } from './pages/MangaReaderPage';
import { AdsPage } from './pages/AdsPage';
import { PageSpeedPage } from './pages/PageSpeedPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { CollectionsPage } from './pages/CollectionsPage';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb] px-4 dark:bg-[#070b12]">
          <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-[#0d1420]">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.assign(import.meta.env.BASE_URL || '/')}
              className="mt-4 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
            >
              Return Home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFoundPage() {
  return (
    <>
      <SeoHead
        title="Page Not Found"
        description="The requested route could not be found on Aqua Community."
        noIndex
      />
      <EmptyState
        title="Page not found"
        description="The route you requested does not exist on Aqua Community."
        actionLabel="Back to Home Feed"
        actionTo="/"
      />
    </>
  );
}

export default function App() {
  const rawBase = import.meta.env.BASE_URL || '/';
  const routerBase = rawBase.startsWith('/') ? rawBase : '/';

  if (!isFirebaseConfigured) {
    return (
      <HelmetProvider>
        <SeoHead
          title="Firebase Configuration Required"
          description="Configure Firebase environment variables to launch Aqua Community."
          noIndex
        />
        <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb] px-4 dark:bg-[#070b12]">
          <div className="max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#0d1420]">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Firebase Configuration Required
            </h1>
            {firebaseInitError ? (
              <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {firebaseInitError}
              </p>
            ) : null}
            {missingFirebaseConfigKeys.length > 0 && (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                Missing at build time: <span className="font-mono">{missingFirebaseConfigKeys.join(', ')}</span>
              </p>
            )}
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Add your <code className="font-mono text-xs">VITE_FIREBASE_API_KEY</code>,{' '}
              <code className="font-mono text-xs">VITE_FIREBASE_PROJECT_ID</code>,{' '}
              <code className="font-mono text-xs">VITE_FIREBASE_APP_ID</code>,{' '}
              <code className="font-mono text-xs">VITE_FIREBASE_AUTH_DOMAIN</code>, and{' '}
              <code className="font-mono text-xs">VITE_FIREBASE_FIRESTORE_DATABASE_ID</code> repository secrets or variables in GitHub Settings &rarr; Secrets and variables &rarr; Actions (without surrounding quotes), then re-run the GitHub Pages workflow.
            </p>
          </div>
        </div>
      </HelmetProvider>
    );
  }

  return (
    <HelmetProvider>
      <ErrorBoundary>
        <ThemeProvider>
          <AuthProvider>
            <RealtimeProvider>
              <BrowserRouter basename={routerBase}>
                <AppShell>
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                    <Route path="/explore" element={<ExplorePage />} />
                    <Route path="/manga" element={<MangaPage />} />
                    <Route path="/manga/:slug" element={<MangaPage />} />
                    <Route path="/manga/:slug/chapter/:chapterId" element={<MangaReaderPage />} />
                    <Route path="/newspaper" element={<NewspaperPage />} />
                    <Route path="/showcase" element={<ShowcasePage />} />
                    <Route path="/leaderboard" element={<LeaderboardPage />} />
                    <Route path="/c" element={<CommunitiesPage />} />
                    <Route path="/c/:slug" element={<CommunityDetailPage />} />
                    <Route path="/c/:slug/manage" element={<CommunityManagePage />} />
                    <Route path="/c/:slug/post/:postId" element={<PostDetailPage />} />
                    <Route path="/post/:postId" element={<PostDetailPage />} />
                    <Route path="/submit" element={<SubmitPostPage />} />
                    <Route path="/ads" element={<AdsPage />} />
                    <Route path="/collections" element={<CollectionsPage />} />
                    <Route path="/pagespeed" element={<PageSpeedPage />} />
                    <Route path="/wallet" element={<PaymentsPage defaultTab="wallet" />} />
                    <Route path="/payments" element={<PaymentsPage />} />
                    <Route path="/messages" element={<MessagesPage />} />
                    <Route path="/messages/:conversationId" element={<MessagesPage />} />
                    <Route path="/notifications" element={<NotificationsPage />} />
                    <Route path="/u/:username" element={<ProfilePage />} />
                    <Route path="/bookmarks" element={<BookmarksPage />} />
                    <Route path="/search" element={<SearchPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/guidelines" element={<GuidelinesPage />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/privacy" element={<PrivacyPage />} />
                    <Route path="/support" element={<SupportPage />} />
                    <Route path="/login" element={<AuthPage mode="login" />} />
                    <Route path="/register" element={<AuthPage mode="register" />} />
                    <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </AppShell>
              </BrowserRouter>
            </RealtimeProvider>
          </AuthProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </HelmetProvider>
  );
}
