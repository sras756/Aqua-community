import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Globe,
  Lock,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { exportUserAccountData } from '../lib/firestoreDb';
import { getInitials, timeAgo } from '../lib/format';
import { formatBanDurationRemaining } from '../shared/policyEngine';
import { getUserPolicyStatus, getUserRank, mergeCatalogAchievements } from '../shared/ranks';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import type { CreatorFocus, DriveAttachment, PublicCreatorProfile, ReportItem, UserProfile } from '../shared/types';
import { DrivePickerModal } from '../components/ui/DrivePickerModal';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { GoogleDevToolsModal } from '../components/ui/GoogleDevToolsModal';
import { ConfirmModal } from '../components/ui/Modal';
import { AdminApiKeysSection } from '../components/ui/AdminApiKeysSection';
import { SeoHead } from '../components/seo/SeoHead';

export function SettingsPage() {
  const {
    profile,
    isAnonymous,
    setProfile,
    driveConnected,
    loginWithGoogle,
    upgradeWithGoogle,
    logout,
  } = useAuth();
  const { setTheme } = useTheme();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [themePref, setThemePref] = useState<'light' | 'dark'>('light');
  const [github, setGithub] = useState('');
  const [website, setWebsite] = useState('');
  const [xHandle, setXHandle] = useState('');

  const [profileVisibility, setProfileVisibility] = useState<'public' | 'members_only'>('public');
  const [watchlistVisibility, setWatchlistVisibility] = useState<'public' | 'private'>('public');
  const [dmPermission, setDmPermission] = useState<'everyone' | 'followers' | 'mutuals' | 'nobody'>('everyone');
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);
  const [autoRevealSpoilers, setAutoRevealSpoilers] = useState(false);

  // Public System & Creator Discovery State
  const [creatorFocus, setCreatorFocus] = useState<CreatorFocus>('member');
  const [publicHeadline, setPublicHeadline] = useState('');
  const [showInDirectory, setShowInDirectory] = useState(true);
  const [showWatchlistsPub, setShowWatchlistsPub] = useState(true);
  const [showMangaWorksPub, setShowMangaWorksPub] = useState(true);
  const [showShowcasePub, setShowShowcasePub] = useState(true);
  const [showReputationPub, setShowReputationPub] = useState(true);
  const [allowSearchIndexing, setAllowSearchIndexing] = useState(true);
  const [copiedKey, setCopiedKey] = useState<'profile' | 'feed' | null>(null);
  const [publicDirectory, setPublicDirectory] = useState<PublicCreatorProfile[]>([]);

  const [notifPrefs, setNotifPrefs] = useState({
    replies: true,
    mentions: true,
    votes: true,
    follows: true,
    messages: true,
    moderation: true,
  });

  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'avatar' | 'cover' | null>(null);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const [coverImgFailed, setCoverImgFailed] = useState(false);

  // Google Drive Backup & Confirmation States
  const [driveBackupConfirmOpen, setDriveBackupConfirmOpen] = useState(false);
  const [driveUploading, setDriveUploading] = useState(false);
  const [driveBackupResult, setDriveBackupResult] = useState<{
    id: string;
    name: string;
    webViewLink?: string;
  } | null>(null);
  const [driveDeleteConfirmOpen, setDriveDeleteConfirmOpen] = useState(false);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);
  const [pickedDriveFile, setPickedDriveFile] = useState<DriveAttachment | null>(null);

  // Account Deletion Confirmation
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [devToolsModalOpen, setDevToolsModalOpen] = useState(false);

  // Guest Upgrade & My Submitted Reports
  const [upgradingGuest, setUpgradingGuest] = useState(false);
  const [myReports, setMyReports] = useState<ReportItem[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState('');

  const loadMyReports = async () => {
    setReportsLoading(true);
    setReportsError('');
    try {
      const res = await apiFetch<{ reports: ReportItem[] }>('/api/reports/mine');
      setMyReports(res.reports || []);
    } catch (err: any) {
      setReportsError(err?.message || 'Unable to load submitted reports.');
    } finally {
      setReportsLoading(false);
    }
  };

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setBio(profile.bio);
    setAvatarUrl(profile.avatarUrl);
    setCoverUrl(profile.coverUrl);
    setAvatarImgFailed(false);
    setCoverImgFailed(false);
    setThemePref(profile.theme);
    setGithub(profile.socialLinks.github || '');
    setWebsite(profile.socialLinks.website || '');
    setXHandle(profile.socialLinks.x || '');
    setProfileVisibility(profile.privacy.profileVisibility);
    setWatchlistVisibility(profile.privacy.watchlistVisibility);
    setDmPermission(profile.privacy.dmPermission);
    setShowOnlineStatus(profile.privacy.showOnlineStatus);
    setAutoRevealSpoilers(profile.privacy.autoRevealSpoilers);
    const ps = profile.privacy.publicSystem;
    if (ps) {
      setCreatorFocus(ps.creatorFocus);
      setPublicHeadline(ps.publicHeadline || '');
      setShowInDirectory(ps.showInDirectory);
      setShowWatchlistsPub(ps.showWatchlists);
      setShowMangaWorksPub(ps.showMangaWorks);
      setShowShowcasePub(ps.showShowcaseProjects);
      setShowReputationPub(ps.showReputation);
      setAllowSearchIndexing(ps.allowSearchIndexing);
    }
    void apiFetch<{ settings: PublicCreatorProfile }>('/api/public-system/me')
      .then((res) => {
        if (!res.settings) return;
        setCreatorFocus(res.settings.creatorFocus);
        setPublicHeadline(res.settings.publicHeadline || '');
        setShowInDirectory(res.settings.showInDirectory);
        setShowWatchlistsPub(res.settings.showWatchlists);
        setShowMangaWorksPub(res.settings.showMangaWorks);
        setShowShowcasePub(res.settings.showShowcaseProjects);
        setShowReputationPub(res.settings.showReputation);
        setAllowSearchIndexing(res.settings.allowSearchIndexing);
      })
      .catch(() => {});
    void apiFetch<{ creators: PublicCreatorProfile[] }>('/api/public-system/directory')
      .then((res) => setPublicDirectory(res.creators || []))
      .catch(() => {});
    setNotifPrefs(profile.notificationPrefs);
    void loadMyReports();
  }, [profile]);

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <SeoHead
          title="Account Settings"
          description="Sign in to manage your Aqua Community profile, theme, privacy controls, and Google Drive backups."
          noIndex
        />
        <h1 className="text-xl font-bold">Account Settings</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Sign in with Google to manage your account identity, privacy, notifications, and exports.
        </p>
        <div className="mt-5 flex justify-center">
          <GoogleSignInButton onClick={loginWithGoogle} />
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setErrorMsg('');
    setSaving(true);
    try {
      const publicSystemPayload = {
        creatorFocus,
        publicHeadline: publicHeadline.trim(),
        showInDirectory,
        showWatchlists: showWatchlistsPub,
        showMangaWorks: showMangaWorksPub,
        showShowcaseProjects: showShowcasePub,
        showReputation: showReputationPub,
        allowSearchIndexing,
      };
      const data = await apiFetch<{ user: UserProfile }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          bio: bio.trim(),
          avatarUrl: avatarUrl.trim(),
          coverUrl: coverUrl.trim(),
          theme: themePref,
          socialLinks: { github: github.trim(), website: website.trim(), x: xHandle.trim() },
          privacy: {
            profileVisibility,
            watchlistVisibility,
            dmPermission,
            showOnlineStatus,
            autoRevealSpoilers,
            publicSystem: publicSystemPayload,
          },
          notificationPrefs: notifPrefs,
        }),
      });
      await apiFetch('/api/public-system/me', {
        method: 'PUT',
        body: JSON.stringify({
          username: data.user.username || '',
          displayName: data.user.displayName,
          avatarUrl: data.user.avatarUrl || '',
          ...publicSystemPayload,
        }),
      }).catch(() => {});
      void apiFetch<{ creators: PublicCreatorProfile[] }>('/api/public-system/directory')
        .then((res) => setPublicDirectory(res.creators || []))
        .catch(() => {});
      setProfile(data.user);
      setTheme(data.user.theme);
      setSavedMsg('Account & Public System settings saved.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>, target: 'avatar' | 'cover') => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    setUploadingTarget(target);
    setErrorMsg('');
    setSavedMsg('');
    try {
      const uploaded = await uploadMediaFile(file);
      if (target === 'avatar') {
        setAvatarUrl(uploaded.url);
        setAvatarImgFailed(false);
        setSavedMsg('Avatar image uploaded. Click "Save Settings" below to apply it to your profile.');
      } else {
        setCoverUrl(uploaded.url);
        setCoverImgFailed(false);
        setSavedMsg('Profile cover banner uploaded. Click "Save Settings" below to apply it to your profile.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Image upload failed');
    } finally {
      inputEl.value = '';
      setUploadingTarget(null);
    }
  };

  const handleDownloadExport = async () => {
    const payload = await exportUserAccountData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aqua-community-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBackupToDrive = async () => {
    setDriveUploading(true);
    setErrorMsg('');
    try {
      const exportData = await exportUserAccountData();
      const data = await apiFetch<{ file: { id: string; name: string; webViewLink?: string } }>(
        '/api/drive/export',
        {
          method: 'POST',
          requireDriveToken: true,
          body: JSON.stringify({ exportData }),
        },
      );
      setDriveBackupResult(data.file);
      setDriveBackupConfirmOpen(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google Drive export failed');
      setDriveBackupConfirmOpen(false);
    } finally {
      setDriveUploading(false);
    }
  };

  const handleDeleteDriveBackup = async () => {
    if (!driveBackupResult) return;
    setDriveUploading(true);
    try {
      await apiFetch(`/api/drive/files/${driveBackupResult.id}`, {
        method: 'DELETE',
        requireDriveToken: true,
      });
      setDriveBackupResult(null);
      setDriveDeleteConfirmOpen(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to delete Drive file');
      setDriveDeleteConfirmOpen(false);
    } finally {
      setDriveUploading(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await apiFetch('/api/settings/account', { method: 'DELETE' });
      await logout();
      setDeleteAccountOpen(false);
      navigate('/');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to delete account');
      setDeletingAccount(false);
    }
  };

  const handleUpgradeGuest = async () => {
    setErrorMsg('');
    setSavedMsg('');
    setUpgradingGuest(true);
    try {
      const linked = await upgradeWithGoogle();
      if (linked) {
        setSavedMsg('Guest session linked to Google. Your activity is now permanently synced.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to link Google account right now.');
    } finally {
      setUpgradingGuest(false);
    }
  };

  const previewName = displayName.trim() || profile.displayName;
  const rankInfo = getUserRank(profile);
  const policyStatus = getUserPolicyStatus(profile);
  const badgeCatalog = mergeCatalogAchievements(profile.achievements);
  const joinedDate = new Date(profile.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <SeoHead
        title="Account & Privacy Settings"
        description="Manage your Aqua Community profile identity, light/dark theme, privacy controls, and Google Drive exports."
        noIndex
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Account & Privacy Settings
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Manage your Aqua identity, appearance, privacy controls, and backups.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {profile.username && (
            <Link
              to={`/u/${profile.username}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <UserIcon className="h-3.5 w-3.5" /> View Profile
            </Link>
          )}
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {isAnonymous && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900/60 dark:bg-sky-950/30">
          <div className="space-y-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Anonymous Guest Session Active
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Link a Google account to claim a custom handle, publish posts, send DMs, join communities, and enable Google Drive backups — while keeping all guest watchlists, votes, bookmarks, and reports.
            </p>
          </div>
          <button
            type="button"
            disabled={upgradingGuest}
            onClick={handleUpgradeGuest}
            className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
          >
            {upgradingGuest ? 'Linking Google...' : 'Link Google Account'}
          </button>
        </section>
      )}

      {/* Live Account Overview & Identity Preview Card */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="h-28 w-full bg-gradient-to-r from-sky-700 via-cyan-700 to-slate-900">
          {coverUrl && isSafeAssetOrHttpUrl(coverUrl) && !coverImgFailed && (
            <img
              key={coverUrl}
              src={coverUrl}
              alt="Cover preview"
              referrerPolicy="no-referrer"
              onError={() => setCoverImgFailed(true)}
              className="h-full w-full object-cover"
            />
          )}
        </div>
        <div className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-4">
              {avatarUrl && isSafeAssetOrHttpUrl(avatarUrl) && !avatarImgFailed ? (
                <img
                  key={avatarUrl}
                  src={avatarUrl}
                  alt={previewName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarImgFailed(true)}
                  className="-mt-12 h-16 w-16 rounded-full border-4 border-white object-cover dark:border-slate-900"
                />
              ) : (
                <div className="-mt-12 flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-sky-600 text-lg font-bold text-white dark:border-slate-900">
                  {getInitials(previewName)}
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {previewName}
                  </h2>
                  {profile.role === 'admin' && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400">
                      <ShieldCheck className="h-3.5 w-3.5" /> Admin
                    </span>
                  )}
                </div>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  @{profile.username}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
              {profile.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  {profile.email}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Joined {joinedDate}
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-center sm:grid-cols-4 dark:border-slate-800">
            <div>
              <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {profile.reputation}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Reputation</p>
            </div>
            <div>
              <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {profile.followersCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Followers</p>
            </div>
            <div>
              <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {profile.followingCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Following</p>
            </div>
            <div>
              <p className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {profile.joinedCommunitiesCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Communities</p>
            </div>
          </div>
        </div>
      </section>

      {/* Community Rank, Achievements & Automated Policy Standing */}
      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Community Rank & Standing
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
              <span className={rankInfo.current.accentClass}>
                Level {rankInfo.current.level} · {rankInfo.current.title}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {rankInfo.current.summary}
            </p>
          </div>
          <div className="min-w-52">
            <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
              <span>{profile.reputation} rep</span>
              <span>
                {rankInfo.next ? `${rankInfo.repToNext} rep to ${rankInfo.next.title}` : 'Top Rank'}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-600 dark:bg-sky-400"
                style={{ width: `${rankInfo.progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        <div
          className={`rounded-lg border p-3.5 text-xs ${
            policyStatus.isPostBanned
              ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100'
              : 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/25 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {policyStatus.isPostBanned ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            ) : (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">
                {policyStatus.isPostBanned
                  ? policyStatus.isPermanent
                    ? 'Automated Policy System: Permanent Post Upload Ban'
                    : `Automated Policy System: Temporary Post Upload Ban (${formatBanDurationRemaining(policyStatus.banUntil)})`
                  : `Automated Policy Standing: Good Standing (${policyStatus.strikes} strikes on record)`}
              </p>
              <p className="leading-relaxed opacity-90">
                {policyStatus.isPostBanned
                  ? `${policyStatus.reason} You can still browse feeds, read The Aqua Chronicle, comment, vote, manage watchlists, and send direct messages, while uploading new posts is blocked.`
                  : 'Automated policy protection monitors submitted posts for leaked credentials, malicious links, scams, and spam flooding.'}
              </p>
            </div>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Achievement Badges ({badgeCatalog.earnedList.length} / {badgeCatalog.earnedList.length + badgeCatalog.lockedList.length} Unlocked)
          </p>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {badgeCatalog.earnedList.map((ach) => (
              <div
                key={ach.id}
                className="flex items-start gap-2.5 rounded-lg border border-sky-200/80 bg-sky-50/40 p-2.5 text-xs dark:border-sky-900/50 dark:bg-sky-950/20"
              >
                <Award className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{ach.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{ach.description}</p>
                </div>
              </div>
            ))}
            {badgeCatalog.lockedList.slice(0, 4).map((def) => (
              <div
                key={def.id}
                className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5 text-xs opacity-75 dark:border-slate-800 dark:bg-slate-800/30"
              >
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                <div>
                  <p className="font-semibold text-slate-700 dark:text-slate-300">{def.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{def.milestoneHint}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {savedMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Profile & Appearance</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Display Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Interface Theme</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setThemePref('light');
                  setTheme('light');
                }}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  themePref === 'light'
                    ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Sun className="h-3.5 w-3.5" /> Light
              </button>
              <button
                type="button"
                onClick={() => {
                  setThemePref('dark');
                  setTheme('dark');
                }}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  themePref === 'dark'
                    ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> Dark
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Bio</label>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {bio.length} / 400
            </span>
          </div>
          <textarea
            rows={3}
            maxLength={400}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Tell the community what you watch, build, or create..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        {/* Avatar & Cover URL / Upload Controls */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Avatar Image</label>
            <input
              type="text"
              placeholder="https://... or upload an image"
              value={avatarUrl}
              onChange={(e) => {
                setAvatarUrl(e.target.value);
                setAvatarImgFailed(false);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="flex items-center gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {uploadingTarget === 'avatar' ? 'Uploading...' : 'Upload Avatar'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => handleUploadImage(e, 'avatar')}
                  className="hidden"
                />
              </label>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarUrl('');
                    setAvatarImgFailed(false);
                  }}
                  className="text-slate-500 hover:text-red-600"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Profile Cover Banner</label>
            <input
              type="text"
              placeholder="https://... or upload a banner"
              value={coverUrl}
              onChange={(e) => {
                setCoverUrl(e.target.value);
                setCoverImgFailed(false);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="flex items-center gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {uploadingTarget === 'cover' ? 'Uploading...' : 'Upload Cover'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => handleUploadImage(e, 'cover')}
                  className="hidden"
                />
              </label>
              {coverUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCoverUrl('');
                    setCoverImgFailed(false);
                  }}
                  className="text-slate-500 hover:text-red-600"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="url"
            placeholder="GitHub URL"
            value={github}
            onChange={(e) => setGithub(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="url"
            placeholder="Website URL"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <input
            type="url"
            placeholder="X / Social URL"
            value={xHandle}
            onChange={(e) => setXHandle(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-100">Privacy & Content Controls</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Profile Visibility</label>
              <select
                value={profileVisibility}
                onChange={(e) => setProfileVisibility(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="public">Public</option>
                <option value="members_only">Signed-in Members Only</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Watchlist Visibility</label>
              <select
                value={watchlistVisibility}
                onChange={(e) => setWatchlistVisibility(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Who Can DM Me</label>
              <select
                value={dmPermission}
                onChange={(e) => setDmPermission(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="everyone">Everyone</option>
                <option value="followers">People I Follow</option>
                <option value="mutuals">Mutual Followers</option>
                <option value="nobody">Nobody</option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-6 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={showOnlineStatus}
                onChange={(e) => setShowOnlineStatus(e.target.checked)}
              />
              Show typing & presence status
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={autoRevealSpoilers}
                onChange={(e) => setAutoRevealSpoilers(e.target.checked)}
              />
              Auto-expand spoilers (uncheck to blur by default)
            </label>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                <Globe className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <span>Public System &amp; Creator Discovery</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Configure how your public creator card, works, and JSON feed appear across the public web and directory.
              </p>
            </div>
            {profile.username && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/u/${profile.username}`;
                    void navigator.clipboard.writeText(url);
                    setCopiedKey('profile');
                    setTimeout(() => setCopiedKey(null), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'profile' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy Public URL
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/api/public-system/user/${profile.username}`;
                    void navigator.clipboard.writeText(url);
                    setCopiedKey('feed');
                    setTimeout(() => setCopiedKey(null), 2000);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'feed' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy Public JSON Feed
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Public Creator Focus
              </label>
              <select
                value={creatorFocus}
                onChange={(e) => setCreatorFocus(e.target.value as CreatorFocus)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="member">Community Reader &amp; Member</option>
                <option value="developer">Software Developer</option>
                <option value="manga_artist">Manga &amp; Manhwa Artist</option>
                <option value="full_stack">Full-Stack Creator (Code + Art)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Public Directory Headline
              </label>
              <input
                type="text"
                maxLength={140}
                value={publicHeadline}
                onChange={(e) => setPublicHeadline(e.target.value)}
                placeholder="e.g. Indie webtoon artist & TypeScript builder"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="mt-4 grid gap-2 text-xs text-slate-700 sm:grid-cols-2 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={showInDirectory}
                onChange={(e) => setShowInDirectory(e.target.checked)}
              />
              List profile in Public Creator Directory
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={allowSearchIndexing}
                onChange={(e) => setAllowSearchIndexing(e.target.checked)}
              />
              Allow search engine indexing (SEO meta)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={showMangaWorksPub}
                onChange={(e) => setShowMangaWorksPub(e.target.checked)}
              />
              Expose published Manga &amp; Manhwa works publicly
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={showShowcasePub}
                onChange={(e) => setShowShowcasePub(e.target.checked)}
              />
              Expose Developer Showcase projects publicly
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={showWatchlistsPub}
                onChange={(e) => setShowWatchlistsPub(e.target.checked)}
              />
              Display watchlists on public profile
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={showReputationPub}
                onChange={(e) => setShowReputationPub(e.target.checked)}
              />
              Display community rank &amp; reputation publicly
            </label>
          </div>

          {publicDirectory.length > 0 && (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Active Public Directory Creators ({publicDirectory.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {publicDirectory.slice(0, 8).map((c) => (
                  <Link
                    key={c.uid}
                    to={`/u/${c.username}`}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-sky-300"
                  >
                    @{c.username}
                    {c.creatorFocus !== 'member' ? ` · ${c.creatorFocus.replace('_', ' ')}` : ''}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-slate-100">Notifications</h2>
          <div className="grid gap-2 text-xs text-slate-700 sm:grid-cols-3 dark:text-slate-300">
            {(Object.keys(notifPrefs) as Array<keyof typeof notifPrefs>).map((k) => (
              <label key={k} className="inline-flex items-center gap-2 capitalize">
                <input
                  type="checkbox"
                  checked={notifPrefs[k]}
                  onChange={(e) => setNotifPrefs((prev) => ({ ...prev, [k]: e.target.checked }))}
                />
                {k} alerts
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Google Drive Backup & Account Data Export */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Data Export & Google Drive Backup</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Download a complete JSON archive of your profile, posts, comments, watchlists, bookmarks, and projects, or save a backup directly to Google Drive.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" /> Download JSON Export
          </button>

          {isAnonymous ? (
            <GoogleSignInButton
              label={upgradingGuest ? 'Linking Google...' : 'Link Google to Enable Drive Backup'}
              onClick={handleUpgradeGuest}
              disabled={upgradingGuest}
            />
          ) : driveConnected ? (
            <>
              <button
                type="button"
                onClick={() => setDriveBackupConfirmOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <FileText className="h-4 w-4" /> Save Backup to Google Drive
              </button>
              <button
                type="button"
                onClick={() => setDrivePickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileText className="h-4 w-4 text-sky-600 dark:text-sky-400" /> Open Google Picker
              </button>
            </>
          ) : (
            <GoogleSignInButton label="Connect Google Drive & Picker" onClick={loginWithGoogle} />
          )}
        </div>

        {pickedDriveFile && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50/60 p-3 text-xs dark:border-sky-900/50 dark:bg-sky-950/20">
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Selected via Google Picker: {pickedDriveFile.name}
              </p>
              <p className="mt-0.5 text-slate-500 dark:text-slate-400">{pickedDriveFile.mimeType}</p>
            </div>
            <div className="flex items-center gap-3">
              {isSafeHttpUrl(pickedDriveFile.webViewLink) && (
                <a
                  href={pickedDriveFile.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  Open in Drive <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setPickedDriveFile(null)}
                className="text-slate-500 hover:text-red-600 dark:text-slate-400"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {driveBackupResult && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
            <div>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Saved to Google Drive: {driveBackupResult.name}
              </p>
              {driveBackupResult.webViewLink && isSafeHttpUrl(driveBackupResult.webViewLink) && (
                <a
                  href={driveBackupResult.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 inline-flex items-center gap-1 text-sky-600 hover:underline dark:text-sky-400"
                >
                  Open in Google Drive <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDriveDeleteConfirmOpen(true)}
              className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove from Drive
            </button>
          </div>
        )}
      </div>

      {/* Google Developer Services */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Wrench className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span>Google Developer Services</span>
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Run live Google PageSpeed Insights / Lighthouse audits, scan open-source dependencies with Google OSV, and search official docs with Google Search grounding.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDevToolsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
          >
            <Wrench className="h-4 w-4" />
            <span>Open Dev Tools</span>
          </button>
        </div>
      </div>

      {profile.role === 'admin' && <AdminApiKeysSection />}

      {/* My Safety & Submitted Reports Tracker */}
      <section
        id="my-reports"
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Flag className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              My Safety &amp; Submitted Reports
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Track live moderation progress and resolutions on content or profiles you have reported.
            </p>
          </div>
          <button
            type="button"
            disabled={reportsLoading}
            onClick={() => void loadMyReports()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reportsLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {reportsError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-300">
            {reportsError}
          </div>
        )}

        {reportsLoading && myReports.length === 0 ? (
          <div className="h-20 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800" />
        ) : myReports.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
            You have not submitted any safety reports yet. Use the Report action on any post, comment, profile, or community if you spot a rule violation.
          </p>
        ) : (
          <div className="space-y-2.5">
            {myReports.map((rep) => {
              const priorityColor =
                rep.priority === 'critical'
                  ? 'text-red-600 dark:text-red-400'
                  : rep.priority === 'high'
                    ? 'text-amber-600 dark:text-amber-400'
                    : rep.priority === 'medium'
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400';

              const statusColor =
                rep.status === 'resolved'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : rep.status === 'in_review'
                    ? 'text-sky-600 dark:text-sky-400'
                    : rep.status === 'dismissed'
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-amber-600 dark:text-amber-400';

              return (
                <div
                  key={rep.id}
                  className="rounded-lg border border-slate-200 p-3.5 text-xs dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                      <span className={`font-semibold uppercase tracking-wide ${priorityColor}`}>
                        {rep.priority || 'medium'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{rep.targetType}</span>
                      {rep.communityId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">c/{rep.communityId}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{timeAgo(rep.createdAt)}</span>
                    </div>
                    <span className={`font-semibold capitalize ${statusColor}`}>
                      {rep.status === 'in_review' ? 'In Review' : rep.status}
                    </span>
                  </div>

                  <p className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    {rep.reason}
                  </p>

                  {rep.targetTitle && (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                      <span className="truncate">{rep.targetTitle}</span>
                      {rep.targetLink && (
                        <Link
                          to={rep.targetLink}
                          className="font-medium text-sky-600 hover:underline shrink-0 dark:text-sky-400"
                        >
                          Open Target &rarr;
                        </Link>
                      )}
                    </div>
                  )}

                  {(rep.resolutionAction && rep.resolutionAction !== 'none') || rep.resolutionNote ? (
                    <p className="mt-2 border-t border-slate-100 pt-2 text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      Resolution:{' '}
                      {rep.resolutionAction && rep.resolutionAction !== 'none'
                        ? rep.resolutionAction.replace(/_/g, ' ')
                        : 'Reviewed'}
                      {rep.resolutionNote ? ` — "${rep.resolutionNote}"` : ''}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Danger Zone */}
      <div className="rounded-xl border border-red-200 bg-white p-6 dark:border-red-900/50 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-red-600 dark:text-red-400">Delete Account</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Permanently remove your account, private bookmarks, watchlists, and personal profile data while anonymizing public thread authorship.
        </p>
        <button
          type="button"
          onClick={() => setDeleteAccountOpen(true)}
          className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Delete My Account
        </button>
      </div>

      <ConfirmModal
        open={driveBackupConfirmOpen}
        onClose={() => setDriveBackupConfirmOpen(false)}
        onConfirm={handleBackupToDrive}
        loading={driveUploading}
        title="Save Backup to Google Drive?"
        description="This will create a new JSON backup file in your Google Drive containing your Aqua Community profile, posts, watchlists, bookmarks, and projects."
        confirmLabel="Upload to Drive"
      />

      <ConfirmModal
        open={driveDeleteConfirmOpen}
        onClose={() => setDriveDeleteConfirmOpen(false)}
        onConfirm={handleDeleteDriveBackup}
        loading={driveUploading}
        title="Delete Backup from Google Drive?"
        description={`Are you sure you want to permanently delete "${driveBackupResult?.name}" from your Google Drive?`}
        confirmLabel="Delete from Drive"
        danger
      />

      <ConfirmModal
        open={deleteAccountOpen}
        onClose={() => setDeleteAccountOpen(false)}
        onConfirm={handleDeleteAccount}
        loading={deletingAccount}
        title="Delete Aqua Community Account?"
        description="This action permanently deletes your personal profile, watchlists, bookmarks, and notifications, and anonymizes your public posts and comments. This cannot be undone."
        confirmLabel="Permanently Delete Account"
        danger
      />

      <DrivePickerModal
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        onSelect={(att) => setPickedDriveFile(att)}
      />

      <GoogleDevToolsModal
        open={devToolsModalOpen}
        onClose={() => setDevToolsModalOpen(false)}
      />
    </div>
  );
}
