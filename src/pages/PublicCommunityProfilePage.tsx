import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FolderGit2,
  Globe,
  Mail,
  MapPin,
  Megaphone,
  MessageSquare,
  Pencil,
  Save,
  Share2,
  Users,
} from 'lucide-react';
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getInitials, timeAgo } from '../lib/format';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import { AQUA_CARDS_BRAND } from '../shared/aquaCards/constants';
import type {
  AnnouncementItem,
  Community,
  MangaSeries,
  Post,
  ShowcaseProject,
  UserProfile,
} from '../shared/types';
import { AquaCardsIcon } from '../components/aquaCards/AquaCardsIcon';
import { AquaLogo } from '../components/ui/AquaLogo';
import { Modal } from '../components/ui/Modal';
import { SeoHead } from '../components/seo/SeoHead';

interface OfficialPublicProfile {
  id: 'aqua-community';
  displayName: string;
  handle: string;
  tagline: string;
  bio: string;
  location: string;
  websiteUrl: string;
  contactEmail: string;
  bannerUrl: string;
  discordUrl: string;
  githubUrl: string;
  xUrl: string;
  youtubeUrl: string;
  focusAreas: string[];
  updatedByUid?: string;
  updatedAt?: unknown;
}

const DEFAULT_OFFICIAL_PROFILE: OfficialPublicProfile = {
  id: 'aqua-community',
  displayName: 'Aqua Community',
  handle: 'aquacommunity',
  tagline: 'Where anime, manga, creators, developers, and Aqua Cards converge.',
  bio: 'Aqua Community is an open social platform built by Aqua Studio for fans, readers, indie developers, and collectible card players. Discover community discussions, read original manga and webtoons, showcase software and games, and play Aqua Cards — The First Rift (Series 001).',
  location: 'Global · Online',
  websiteUrl: '',
  contactEmail: '',
  bannerUrl: '',
  discordUrl: '',
  githubUrl: '',
  xUrl: '',
  youtubeUrl: '',
  focusAreas: ['Anime & Entertainment', 'Aqua Cards TCG', 'Manga & Webtoons', 'Dev Showcase', 'Open Communities'],
};

type PublicTab = 'overview' | 'posts' | 'communities' | 'members' | 'ecosystem';

interface EcosystemCounts {
  members: number;
  communities: number;
  posts: number;
  manga: number;
  projects: number;
  cardPlayers: number;
}

export function PublicCommunityProfilePage() {
  const { firebaseUser, profile: selfProfile } = useAuth();
  const isAdmin = selfProfile?.role === 'admin';

  const [tab, setTab] = useState<PublicTab>('overview');
  const [official, setOfficial] = useState<OfficialPublicProfile>(DEFAULT_OFFICIAL_PROFILE);
  const [counts, setCounts] = useState<EcosystemCounts>({
    members: 0,
    communities: 0,
    posts: 0,
    manga: 0,
    projects: 0,
    cardPlayers: 0,
  });
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [mangaList, setMangaList] = useState<MangaSeries[]>([]);
  const [projects, setProjects] = useState<ShowcaseProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  // Admin Edit Modal
  const [editOpen, setEditOpen] = useState(false);
  const [draft, setDraft] = useState<OfficialPublicProfile>(DEFAULT_OFFICIAL_PROFILE);
  const [focusInput, setFocusInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      // Load saved official profile overrides (publicly readable)
      try {
        const snap = await getDoc(doc(db, 'publicProfiles', 'aqua-community'));
        if (snap.exists()) {
          const data = snap.data() as Partial<OfficialPublicProfile>;
          const merged: OfficialPublicProfile = {
            ...DEFAULT_OFFICIAL_PROFILE,
            ...data,
            id: 'aqua-community',
            focusAreas: Array.isArray(data.focusAreas) && data.focusAreas.length > 0
              ? data.focusAreas
              : DEFAULT_OFFICIAL_PROFILE.focusAreas,
          };
          setOfficial(merged);
        }
      } catch {
        // Fallback to default official brand metadata if doc not yet published
      }

      // Live Firestore counts & public lists (strictly compliant with firestore.rules)
      const [
        usersSnap,
        commSnap,
        postsSnap,
        annSnap,
        mangaSnap,
        projSnap,
        acPlayersCount,
        usersCount,
        commCount,
        postsCount,
        mangaCount,
        projCount,
      ] = await Promise.allSettled([
        getDocs(query(collection(db, 'users'), where('isSuspended', '==', false), limit(24))),
        getDocs(query(collection(db, 'communities'), where('visibility', '==', 'public'), limit(20))),
        getDocs(query(collection(db, 'posts'), where('isDeleted', '==', false), limit(15))),
        getDocs(query(collection(db, 'announcements'), where('isActive', '==', true), limit(6))),
        getDocs(query(collection(db, 'mangaSeries'), where('status', 'in', ['Ongoing', 'Completed', 'Hiatus', 'One-Shot']), limit(8))),
        getDocs(query(collection(db, 'projects'), where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']), limit(8))),
        getCountFromServer(query(collection(db, 'acPlayers'), where('uid', '!=', ''))),
        getCountFromServer(query(collection(db, 'users'), where('isSuspended', '==', false))),
        getCountFromServer(query(collection(db, 'communities'), where('visibility', '==', 'public'))),
        getCountFromServer(query(collection(db, 'posts'), where('isDeleted', '==', false))),
        getCountFromServer(query(collection(db, 'mangaSeries'), where('status', 'in', ['Ongoing', 'Completed', 'Hiatus', 'One-Shot']))),
        getCountFromServer(query(collection(db, 'projects'), where('status', 'in', ['Concept', 'In Progress', 'Released', 'Open Source']))),
      ]);

      const safeUsers = usersSnap.status === 'fulfilled'
        ? usersSnap.value.docs
            .map((d) => d.data() as UserProfile)
            .sort((a, b) => (b.reputation ?? 0) - (a.reputation ?? 0))
        : [];
      const safeComms = commSnap.status === 'fulfilled'
        ? commSnap.value.docs
            .map((d) => d.data() as Community)
            .sort((a, b) => (b.memberCount ?? 0) - (a.memberCount ?? 0))
        : [];
      const safePosts = postsSnap.status === 'fulfilled'
        ? postsSnap.value.docs
            .map((d) => d.data() as Post)
            .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
        : [];
      const safeAnns = annSnap.status === 'fulfilled'
        ? annSnap.value.docs.map((d) => d.data() as AnnouncementItem)
        : [];
      const safeManga = mangaSnap.status === 'fulfilled'
        ? mangaSnap.value.docs.map((d) => d.data() as MangaSeries)
        : [];
      const safeProj = projSnap.status === 'fulfilled'
        ? projSnap.value.docs.map((d) => d.data() as ShowcaseProject)
        : [];

      setMembers(safeUsers);
      setCommunities(safeComms);
      setPosts(safePosts);
      setAnnouncements(safeAnns);
      setMangaList(safeManga);
      setProjects(safeProj);

      setCounts({
        members: usersCount.status === 'fulfilled' ? usersCount.value.data().count : safeUsers.length,
        communities: commCount.status === 'fulfilled' ? commCount.value.data().count : safeComms.length,
        posts: postsCount.status === 'fulfilled' ? postsCount.value.data().count : safePosts.length,
        manga: mangaCount.status === 'fulfilled' ? mangaCount.value.data().count : safeManga.length,
        projects: projCount.status === 'fulfilled' ? projCount.value.data().count : safeProj.length,
        cardPlayers: acPlayersCount.status === 'fulfilled' ? acPlayersCount.value.data().count : 0,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const publicUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/aqua-community`
      : '/aqua-community';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard may be unavailable in restricted frames
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: official.displayName,
          text: official.tagline,
          url: publicUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await handleCopyLink();
  };

  const openEditor = () => {
    setDraft({ ...official });
    setFocusInput(official.focusAreas.join(', '));
    setSaveMsg('');
    setEditOpen(true);
  };

  const handleSaveOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !isAdmin) return;
    setSaving(true);
    setSaveMsg('');
    try {
      const nextFocus = focusInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);
      const payload = {
        id: 'aqua-community' as const,
        displayName: draft.displayName.trim().slice(0, 80) || 'Aqua Community',
        handle: draft.handle.trim().replace(/^@/, '').slice(0, 40) || 'aquacommunity',
        tagline: draft.tagline.trim().slice(0, 160),
        bio: draft.bio.trim().slice(0, 1500),
        location: draft.location.trim().slice(0, 80),
        websiteUrl: draft.websiteUrl.trim().slice(0, 240),
        contactEmail: draft.contactEmail.trim().slice(0, 120),
        bannerUrl: draft.bannerUrl.trim().slice(0, 400),
        discordUrl: draft.discordUrl.trim().slice(0, 240),
        githubUrl: draft.githubUrl.trim().slice(0, 240),
        xUrl: draft.xUrl.trim().slice(0, 240),
        youtubeUrl: draft.youtubeUrl.trim().slice(0, 240),
        focusAreas: nextFocus.length > 0 ? nextFocus : DEFAULT_OFFICIAL_PROFILE.focusAreas,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'publicProfiles', 'aqua-community'), payload);
      setOfficial({ ...payload, updatedAt: new Date().toISOString() });
      setSaveMsg('Public Aqua Community profile updated!');
      window.setTimeout(() => setEditOpen(false), 600);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'publicProfiles/aqua-community');
      } catch (wrapped) {
        setSaveMsg(wrapped instanceof Error ? wrapped.message : 'Unable to save public profile.');
      }
    } finally {
      setSaving(false);
    }
  };

  const bannerSrc =
    official.bannerUrl && isSafeAssetOrHttpUrl(official.bannerUrl)
      ? official.bannerUrl
      : AQUA_CARDS_BRAND.heroImage;

  const socialLinks = [
    { label: 'Website', url: official.websiteUrl },
    { label: 'GitHub', url: official.githubUrl },
    { label: 'Discord', url: official.discordUrl },
    { label: 'X', url: official.xUrl },
    { label: 'YouTube', url: official.youtubeUrl },
  ].filter((item) => item.url && isSafeHttpUrl(item.url));

  const tabs: { id: PublicTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'posts', label: 'Posts', count: counts.posts },
    { id: 'communities', label: 'Communities', count: counts.communities },
    { id: 'members', label: 'Members', count: counts.members },
    { id: 'ecosystem', label: 'Ecosystem' },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <SeoHead
        title={`${official.displayName} (@${official.handle})`}
        description={official.tagline}
      />

      {/* Verified Public Profile Hero Card */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0d1420]">
        {/* Banner */}
        <div className="relative h-44 sm:h-56 bg-[#071120] overflow-hidden">
          <img
            src={bannerSrc}
            alt={`${official.displayName} cover banner`}
            className="h-full w-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#071120] via-[#071120]/30 to-transparent" />
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/40 bg-[#071120]/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:border-cyan-300 cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link Copied' : 'Copy Link'}
            </button>
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/40 bg-[#071120]/75 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition-colors hover:border-cyan-300 cursor-pointer whitespace-nowrap"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          </div>
        </div>

        {/* Identity Row */}
        <div className="px-5 pb-6 sm:px-7">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 -mt-10 relative z-10">
            <div className="flex items-end gap-4 min-w-0">
              <div className="flex h-20 w-20 sm:h-24 sm:w-24 shrink-0 items-center justify-center rounded-2xl border-4 border-white bg-[#071120] shadow-lg dark:border-[#0d1420]">
                <AquaLogo className="h-12 w-12 sm:h-14 sm:w-14" />
              </div>
              <div className="pb-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    {official.displayName}
                  </h1>
                  <BadgeCheck
                    className="h-5 w-5 shrink-0 text-sky-500"
                    aria-label="Official Verified Platform"
                  />
                </div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  @{official.handle} · Official Public Profile
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isAdmin && (
                <button
                  type="button"
                  onClick={openEditor}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Profile
                </button>
              )}
              <Link
                to="/c"
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition-colors whitespace-nowrap"
              >
                <Users className="h-3.5 w-3.5" />
                Browse Communities
              </Link>
              <Link
                to="/cards"
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300 whitespace-nowrap"
              >
                <AquaCardsIcon className="h-3.5 w-3.5" />
                Play Aqua Cards
              </Link>
            </div>
          </div>

          {/* Tagline, Bio & Meta Line */}
          <div className="mt-4 max-w-3xl space-y-2">
            <p className="text-sm sm:text-base font-medium text-slate-800 dark:text-slate-100">
              {official.tagline}
            </p>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {official.bio}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-500 dark:text-slate-400">
              {official.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {official.location}
                </span>
              )}
              {official.contactEmail && (
                <a
                  href={`mailto:${official.contactEmail}`}
                  className="inline-flex items-center gap-1 hover:text-sky-600 dark:hover:text-sky-400"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {official.contactEmail}
                </a>
              )}
              {socialLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400"
                >
                  <Globe className="h-3.5 w-3.5" />
                  {link.label}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ))}
            </div>
          </div>

          {/* Live Ecosystem Metrics */}
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            {[
              { label: 'Members', value: counts.members, to: undefined },
              { label: 'Communities', value: counts.communities, to: '/c' },
              { label: 'Public Posts', value: counts.posts, to: '/' },
              { label: 'Manga Series', value: counts.manga, to: '/manga' },
              { label: 'Dev Projects', value: counts.projects, to: '/showcase' },
              { label: 'Card Players', value: counts.cardPlayers, to: '/cards/rankings' },
            ].map((stat) => (
              <div key={stat.label} className="min-w-0">
                <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {loading ? '—' : stat.value.toLocaleString()}
                </div>
                {stat.to ? (
                  <Link
                    to={stat.to}
                    className="text-xs text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400"
                  >
                    {stat.label}
                  </Link>
                ) : (
                  <div className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300'
                : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && !loading && (
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {item.count.toLocaleString()}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-5">
            {/* Focus Areas */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Platform Pillars
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {official.focusAreas.join(' · ')}
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Link
                  to="/cards"
                  className="group rounded-xl border border-slate-200 p-4 transition-colors hover:border-cyan-400 dark:border-slate-800"
                >
                  <AquaCardsIcon className="h-5 w-5 text-cyan-500" />
                  <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                    Aqua Cards TCG
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    300 original Series 001 cards across 5 dimensions with deck building and Aqua Combat.
                  </p>
                </Link>
                <Link
                  to="/manga"
                  className="group rounded-xl border border-slate-200 p-4 transition-colors hover:border-sky-400 dark:border-slate-800"
                >
                  <BookOpen className="h-5 w-5 text-sky-500" />
                  <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                    Manga &amp; Reading
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Original creator-published manga, webtoons, comics, and light novels.
                  </p>
                </Link>
                <Link
                  to="/showcase"
                  className="group rounded-xl border border-slate-200 p-4 transition-colors hover:border-indigo-400 dark:border-slate-800"
                >
                  <Code2 className="h-5 w-5 text-indigo-500" />
                  <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                    Dev Showcase
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Indie games, open-source apps, and creative tools shared by the community.
                  </p>
                </Link>
              </div>
            </section>

            {/* Announcements */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
                  <Megaphone className="h-4 w-4 text-sky-500" />
                  Official Announcements
                </h2>
                <Link to="/cards/news" className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
                  Game News
                </Link>
              </div>
              {announcements.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                  No active announcements posted right now.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
                  {announcements.map((a) => (
                    <div key={a.id} className="py-3 first:pt-1 last:pb-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {a.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {a.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Rail: Top Communities & Links */}
          <aside className="lg:col-span-4 space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Featured Communities
                </h2>
                <Link to="/c" className="text-xs text-sky-600 hover:underline dark:text-sky-400">
                  All
                </Link>
              </div>
              {communities.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No public communities created yet.</p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {communities.slice(0, 5).map((c) => (
                    <Link
                      key={c.id}
                      to={`/c/${c.slug}`}
                      className="flex items-center justify-between gap-2 text-xs hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        c/{c.slug}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400 shrink-0">
                        {c.memberCount ?? 0} members
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420] space-y-2 text-xs">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Platform Policies &amp; Support
              </h2>
              <div className="flex flex-col gap-1.5 text-slate-600 dark:text-slate-300">
                <Link to="/about" className="hover:text-sky-600 dark:hover:text-sky-400">About Aqua Community</Link>
                <Link to="/guidelines" className="hover:text-sky-600 dark:hover:text-sky-400">Community Guidelines</Link>
                <Link to="/terms" className="hover:text-sky-600 dark:hover:text-sky-400">Terms &amp; Conditions</Link>
                <Link to="/privacy" className="hover:text-sky-600 dark:hover:text-sky-400">Privacy Policy</Link>
                <Link to="/support" className="hover:text-sky-600 dark:hover:text-sky-400">Support Desk</Link>
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* POSTS TAB */}
      {tab === 'posts' && (
        <section className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-200 dark:border-slate-800 dark:bg-[#0d1420] dark:divide-slate-800">
          {posts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No public posts published yet.
            </div>
          ) : (
            posts.map((p) => (
              <Link
                key={p.id}
                to={p.communitySlug ? `/c/${p.communitySlug}/post/${p.id}` : `/post/${p.id}`}
                className="block p-4 hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {p.communitySlug ? `c/${p.communitySlug}` : 'General'} · @{p.authorUsername} ·{' '}
                  {timeAgo(p.createdAt)}
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white">
                  {p.title}
                </h3>
                <div className="mt-1.5 flex items-center gap-4 text-xs font-mono tabular-nums text-slate-500">
                  <span>{p.score ?? 0} score</span>
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="h-3.5 w-3.5" />
                    {p.commentCount ?? 0}
                  </span>
                </div>
              </Link>
            ))
          )}
        </section>
      )}

      {/* COMMUNITIES TAB */}
      {tab === 'communities' && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {communities.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0d1420]">
              No public communities yet.
            </div>
          ) : (
            communities.map((c) => (
              <Link
                key={c.id}
                to={`/c/${c.slug}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-slate-900 dark:text-white truncate">
                    {c.name}
                  </h3>
                  <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                    {c.memberCount ?? 0} members
                  </span>
                </div>
                <p className="text-xs font-mono text-sky-600 dark:text-sky-400 mt-0.5">c/{c.slug}</p>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                  {c.description || 'Community space on Aqua Community.'}
                </p>
              </Link>
            ))
          )}
        </section>
      )}

      {/* MEMBERS TAB */}
      {tab === 'members' && (
        <section className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {members.length === 0 ? (
            <div className="sm:col-span-2 md:col-span-3 lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0d1420]">
              No public member profiles found yet.
            </div>
          ) : (
            members.map((m) => (
              <Link
                key={m.uid}
                to={`/u/${m.username}`}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
              >
                {m.avatarUrl && isSafeAssetOrHttpUrl(m.avatarUrl) ? (
                  <img
                    src={m.avatarUrl}
                    alt={m.displayName || m.username || 'Member'}
                    className="h-10 w-10 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 text-xs font-bold text-sky-700 dark:bg-sky-950 dark:text-sky-300">
                    {getInitials(m.displayName || m.username || 'Member')}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1 font-semibold text-sm text-slate-900 dark:text-white truncate">
                    <span className="truncate">{m.displayName || m.username}</span>
                    {m.role === 'admin' && <BadgeCheck className="h-3.5 w-3.5 text-sky-500 shrink-0" />}
                  </div>
                  <div className="text-xs font-mono text-slate-500 tabular-nums truncate">
                    @{m.username} · {m.reputation ?? 0} rep
                  </div>
                </div>
              </Link>
            ))
          )}
        </section>
      )}

      {/* ECOSYSTEM TAB */}
      {tab === 'ecosystem' && (
        <div className="grid gap-5 md:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                <BookOpen className="h-4 w-4 text-sky-500" />
                Manga &amp; Reading Series
              </h2>
              <Link to="/manga" className="text-xs text-sky-600 hover:underline inline-flex items-center gap-1 dark:text-sky-400">
                Open Hub <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            {mangaList.length === 0 ? (
              <p className="text-xs text-slate-500">No published manga series yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {mangaList.map((s) => (
                  <Link
                    key={s.id}
                    to={`/manga/${s.slug}`}
                    className="py-2.5 flex items-center justify-between hover:text-sky-600 dark:hover:text-sky-400"
                  >
                    <span className="font-semibold truncate">{s.title}</span>
                    <span className="text-slate-400 shrink-0">{s.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                <FolderGit2 className="h-4 w-4 text-indigo-500" />
                Dev Showcase Projects
              </h2>
              <Link to="/showcase" className="text-xs text-sky-600 hover:underline inline-flex items-center gap-1 dark:text-sky-400">
                Open Showcase <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            {projects.length === 0 ? (
              <p className="text-xs text-slate-500">No showcase projects published yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {projects.map((pr) => (
                  <Link
                    key={pr.id}
                    to="/showcase"
                    className="py-2.5 flex items-center justify-between hover:text-sky-600 dark:hover:text-sky-400"
                  >
                    <span className="font-semibold truncate">{pr.title}</span>
                    <span className="text-slate-400 shrink-0">{pr.status}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Admin Edit Public Profile Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Official Aqua Community Profile"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveOfficial} className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">Display Name</span>
              <input
                required
                value={draft.displayName}
                onChange={(e) => setDraft((d) => ({ ...d, displayName: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">Public Handle</span>
              <input
                required
                value={draft.handle}
                onChange={(e) => setDraft((d) => ({ ...d, handle: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-mono dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-slate-500 font-medium">Tagline</span>
            <input
              value={draft.tagline}
              onChange={(e) => setDraft((d) => ({ ...d, tagline: e.target.value }))}
              maxLength={160}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-slate-500 font-medium">Bio</span>
            <textarea
              rows={3}
              value={draft.bio}
              onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))}
              maxLength={1500}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">Location</span>
              <input
                value={draft.location}
                onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">Contact Email</span>
              <input
                type="email"
                value={draft.contactEmail}
                onChange={(e) => setDraft((d) => ({ ...d, contactEmail: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">Website URL</span>
              <input
                value={draft.websiteUrl}
                onChange={(e) => setDraft((d) => ({ ...d, websiteUrl: e.target.value }))}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">Banner Image URL</span>
              <input
                value={draft.bannerUrl}
                onChange={(e) => setDraft((d) => ({ ...d, bannerUrl: e.target.value }))}
                placeholder="Optional https://..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">GitHub URL</span>
              <input
                value={draft.githubUrl}
                onChange={(e) => setDraft((d) => ({ ...d, githubUrl: e.target.value }))}
                placeholder="https://github.com/..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">Discord URL</span>
              <input
                value={draft.discordUrl}
                onChange={(e) => setDraft((d) => ({ ...d, discordUrl: e.target.value }))}
                placeholder="https://discord.gg/..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">X / Twitter URL</span>
              <input
                value={draft.xUrl}
                onChange={(e) => setDraft((d) => ({ ...d, xUrl: e.target.value }))}
                placeholder="https://x.com/..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 font-medium">YouTube URL</span>
              <input
                value={draft.youtubeUrl}
                onChange={(e) => setDraft((d) => ({ ...d, youtubeUrl: e.target.value }))}
                placeholder="https://youtube.com/..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-slate-500 font-medium">Focus Areas (comma-separated)</span>
            <input
              value={focusInput}
              onChange={(e) => setFocusInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#071120]"
            />
          </label>
          {saveMsg && <p className="text-sky-600 dark:text-sky-400 font-medium">{saveMsg}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 font-medium dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 font-semibold text-white hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Public Profile'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
