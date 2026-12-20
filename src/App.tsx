import React, { Suspense, lazy } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { SeoHead } from './components/seo/SeoHead';
import { EmptyState } from './components/ui/EmptyState';
import { AquaCardsProvider } from './contexts/AquaCardsContext';
import { AuthProvider } from './contexts/AuthContext';
import { PlatformConfigProvider } from './contexts/PlatformConfigContext';
import { RealtimeProvider } from './contexts/RealtimeContext';
import { ThemeProvider } from './contexts/ThemeContext';
import {
  firebaseInitError,
  isFirebaseConfigured,
  missingFirebaseConfigKeys,
} from './lib/firebase';

const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const ExplorePage = lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const MangaPage = lazy(() => import('./pages/MangaPage').then((m) => ({ default: m.MangaPage })));
const MangaReaderPage = lazy(() =>
  import('./pages/MangaReaderPage').then((m) => ({ default: m.MangaReaderPage })),
);
const NewspaperPage = lazy(() =>
  import('./pages/NewspaperPage').then((m) => ({ default: m.NewspaperPage })),
);
const ShowcasePage = lazy(() =>
  import('./pages/ShowcasePage').then((m) => ({ default: m.ShowcasePage })),
);
const LeaderboardPage = lazy(() =>
  import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
);
const CommunitiesPage = lazy(() =>
  import('./pages/CommunitiesPage').then((m) => ({ default: m.CommunitiesPage })),
);
const CommunityDetailPage = lazy(() =>
  import('./pages/CommunityDetailPage').then((m) => ({ default: m.CommunityDetailPage })),
);
const CommunityManagePage = lazy(() =>
  import('./pages/CommunityManagePage').then((m) => ({ default: m.CommunityManagePage })),
);
const PostDetailPage = lazy(() =>
  import('./pages/PostDetailPage').then((m) => ({ default: m.PostDetailPage })),
);
const SubmitPostPage = lazy(() =>
  import('./pages/SubmitPostPage').then((m) => ({ default: m.SubmitPostPage })),
);
const CollectionsPage = lazy(() =>
  import('./pages/CollectionsPage').then((m) => ({ default: m.CollectionsPage })),
);
const PageSpeedPage = lazy(() =>
  import('./pages/PageSpeedPage').then((m) => ({ default: m.PageSpeedPage })),
);
const MessagesPage = lazy(() =>
  import('./pages/MessagesPage').then((m) => ({ default: m.MessagesPage })),
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const BookmarksPage = lazy(() =>
  import('./pages/BookmarksPage').then((m) => ({ default: m.BookmarksPage })),
);
const SearchPage = lazy(() =>
  import('./pages/SearchPage').then((m) => ({ default: m.SearchPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const ModerationPage = lazy(() =>
  import('./pages/ModerationPage').then((m) => ({ default: m.ModerationPage })),
);
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const AboutPage = lazy(() =>
  import('./pages/StaticPages').then((m) => ({ default: m.AboutPage })),
);
const GuidelinesPage = lazy(() =>
  import('./pages/StaticPages').then((m) => ({ default: m.GuidelinesPage })),
);
const TermsPage = lazy(() =>
  import('./pages/StaticPages').then((m) => ({ default: m.TermsPage })),
);
const PrivacyPage = lazy(() =>
  import('./pages/StaticPages').then((m) => ({ default: m.PrivacyPage })),
);
const SupportPage = lazy(() =>
  import('./pages/StaticPages').then((m) => ({ default: m.SupportPage })),
);
const PublicCommunityProfilePage = lazy(() =>
  import('./pages/PublicCommunityProfilePage').then((m) => ({
    default: m.PublicCommunityProfilePage,
  })),
);

// Aqua Cards (Series 001 — The First Rift)
const AquaCardsHomePage = lazy(() =>
  import('./pages/cards/AquaCardsHomePage').then((m) => ({ default: m.AquaCardsHomePage })),
);
const CardCollectionPage = lazy(() =>
  import('./pages/cards/CardCollectionPage').then((m) => ({ default: m.CardCollectionPage })),
);
const CardLibraryPage = lazy(() =>
  import('./pages/cards/CardLibraryPage').then((m) => ({ default: m.CardLibraryPage })),
);
const CardShopPage = lazy(() =>
  import('./pages/cards/CardShopPage').then((m) => ({ default: m.CardShopPage })),
);
const PackOpeningPage = lazy(() =>
  import('./pages/cards/PackOpeningPage').then((m) => ({ default: m.PackOpeningPage })),
);
const DeckBuilderPage = lazy(() =>
  import('./pages/cards/DeckBuilderPage').then((m) => ({ default: m.DeckBuilderPage })),
);
const BattleArenaPage = lazy(() =>
  import('./pages/cards/BattleArenaPage').then((m) => ({ default: m.BattleArenaPage })),
);
const PlayerRankingsPage = lazy(() =>
  import('./pages/cards/RankingsAndTournamentsPages').then((m) => ({ default: m.PlayerRankingsPage })),
);
const TournamentsPage = lazy(() =>
  import('./pages/cards/RankingsAndTournamentsPages').then((m) => ({ default: m.TournamentsPage })),
);
const TradingCentrePage = lazy(() =>
  import('./pages/cards/TradingAndMarketPages').then((m) => ({ default: m.TradingCentrePage })),
);
const CardMarketplacePage = lazy(() =>
  import('./pages/cards/TradingAndMarketPages').then((m) => ({ default: m.CardMarketplacePage })),
);
const GameNewsPage = lazy(() =>
  import('./pages/cards/GameNewsAndProfilePages').then((m) => ({ default: m.GameNewsPage })),
);
const GameProfilePage = lazy(() =>
  import('./pages/cards/GameNewsAndProfilePages').then((m) => ({ default: m.GameProfilePage })),
);
const AquaCardsAdminPage = lazy(() =>
  import('./pages/cards/AquaCardsAdminPage').then((m) => ({ default: m.AquaCardsAdminPage })),
);

function RouteSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading page">
      <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
      <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
      <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]" />
    </div>
  );
}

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
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Because <code className="font-mono text-xs">firebase-applet-config.json</code> is excluded from Git, external builds must provide these environment variables at build time (without surrounding quotes):
            </p>
            <ul className="mt-2.5 space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              <li>VITE_FIREBASE_API_KEY</li>
              <li>VITE_FIREBASE_PROJECT_ID</li>
              <li>VITE_FIREBASE_APP_ID</li>
              <li>VITE_FIREBASE_AUTH_DOMAIN</li>
              <li>VITE_FIREBASE_FIRESTORE_DATABASE_ID</li>
              <li>VITE_FIREBASE_STORAGE_BUCKET</li>
              <li>VITE_FIREBASE_MESSAGING_SENDER_ID</li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Add them in <span className="font-medium text-slate-700 dark:text-slate-300">Cloudflare Workers &rarr; Settings &rarr; Builds &rarr; Build variables</span> (or GitHub Settings &rarr; Secrets and variables &rarr; Actions / Netlify / Vercel env vars), then trigger a fresh build. Also add your live domain under Firebase Console &rarr; Authentication &rarr; Settings &rarr; Authorized domains.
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
          <PlatformConfigProvider>
            <AuthProvider>
              <AquaCardsProvider>
                <RealtimeProvider>
                  <BrowserRouter basename={routerBase}>
                    <AppShell>
                      <Suspense fallback={<RouteSkeleton />}>
                        <Routes>
                          <Route path="/" element={<HomePage />} />
                          <Route path="/explore" element={<ExplorePage />} />
                          <Route path="/cards" element={<AquaCardsHomePage />} />
                          <Route path="/cards/collection" element={<CardCollectionPage />} />
                          <Route path="/cards/library" element={<CardLibraryPage />} />
                          <Route path="/cards/shop" element={<CardShopPage />} />
                          <Route path="/cards/packs" element={<PackOpeningPage />} />
                          <Route path="/cards/decks" element={<DeckBuilderPage />} />
                          <Route path="/cards/arena" element={<BattleArenaPage />} />
                          <Route path="/cards/rankings" element={<PlayerRankingsPage />} />
                          <Route path="/cards/trading" element={<TradingCentrePage />} />
                          <Route path="/cards/tournaments" element={<TournamentsPage />} />
                          <Route path="/cards/marketplace" element={<CardMarketplacePage />} />
                          <Route path="/cards/news" element={<GameNewsPage />} />
                          <Route path="/cards/profile" element={<GameProfilePage />} />
                          <Route path="/cards/admin" element={<AquaCardsAdminPage />} />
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
                          <Route path="/collections" element={<CollectionsPage />} />
                          <Route path="/pagespeed" element={<PageSpeedPage />} />
                          <Route path="/messages" element={<MessagesPage />} />
                          <Route path="/messages/:conversationId" element={<MessagesPage />} />
                          <Route path="/notifications" element={<NotificationsPage />} />
                          <Route path="/u/:username" element={<ProfilePage />} />
                          <Route path="/bookmarks" element={<BookmarksPage />} />
                          <Route path="/search" element={<SearchPage />} />
                          <Route path="/settings" element={<SettingsPage />} />
                          <Route path="/moderation" element={<ModerationPage />} />
                          <Route path="/about" element={<AboutPage />} />
                          <Route path="/aqua-community" element={<PublicCommunityProfilePage />} />
                          <Route path="/community" element={<PublicCommunityProfilePage />} />
                          <Route path="/guidelines" element={<GuidelinesPage />} />
                          <Route path="/terms" element={<TermsPage />} />
                          <Route path="/privacy" element={<PrivacyPage />} />
                          <Route path="/support" element={<SupportPage />} />
                          <Route path="/login" element={<AuthPage mode="login" />} />
                          <Route path="/register" element={<AuthPage mode="register" />} />
                          <Route path="/forgot-password" element={<AuthPage mode="forgot" />} />
                          <Route path="*" element={<NotFoundPage />} />
                        </Routes>
                      </Suspense>
                    </AppShell>
                  </BrowserRouter>
                </RealtimeProvider>
              </AquaCardsProvider>
            </AuthProvider>
          </PlatformConfigProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </HelmetProvider>
  );
}
