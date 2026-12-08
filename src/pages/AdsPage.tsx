import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Edit3,
  Megaphone,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { formatCount } from '../lib/format';
import type { AdPlacementDivision, SponsoredAdPost, SponsoredAdStatus } from '../shared/types';
import { SponsoredAdCard } from '../components/feed/SponsoredAdCard';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { SeoHead } from '../components/seo/SeoHead';

const CTA_PRESETS = ['Learn More', 'Visit Site', 'Try Now', 'Read Docs', 'Watch Trailer', 'Get Started'];

export function AdsPage() {
  const { profile, isAnonymous, loginWithGoogle, upgradeWithGoogle } = useAuth();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState<'active' | 'mine'>(
    searchParams.get('create') === '1' ? 'mine' : 'active',
  );
  const [activeAds, setActiveAds] = useState<SponsoredAdPost[]>([]);
  const [myAds, setMyAds] = useState<SponsoredAdPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Composer / Editor state
  const [composerOpen, setComposerOpen] = useState(searchParams.get('create') === '1');
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [sponsorName, setSponsorName] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Learn More');
  const [division, setDivision] = useState<AdPlacementDivision>('all');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<SponsoredAdStatus>('active');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const loadAds = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests: Promise<any>[] = [
        apiFetch<{ ads: SponsoredAdPost[] }>('/api/ads?status=active'),
      ];
      if (profile && !isAnonymous) {
        requests.push(apiFetch<{ ads: SponsoredAdPost[] }>('/api/ads?mine=1&status=all'));
      }
      const [activeRes, mineRes] = await Promise.all(requests);
      setActiveAds(activeRes.ads || []);
      if (mineRes) {
        setMyAds(mineRes.ads || []);
      } else {
        setMyAds([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load sponsored ads.');
    } finally {
      setLoading(false);
    }
  }, [profile, isAnonymous]);

  useEffect(() => {
    loadAds();
  }, [loadAds]);

  const resetForm = () => {
    setEditingAdId(null);
    setSponsorName('');
    setTitle('');
    setBody('');
    setDestinationUrl('');
    setMediaUrl('');
    setCtaLabel('Learn More');
    setDivision('all');
    setCategory('');
    setStatus('active');
    setFormError('');
  };

  const startEdit = (ad: SponsoredAdPost) => {
    setEditingAdId(ad.id);
    setSponsorName(ad.sponsorName);
    setTitle(ad.title);
    setBody(ad.body);
    setDestinationUrl(ad.destinationUrl);
    setMediaUrl(ad.mediaUrl);
    setCtaLabel(ad.ctaLabel);
    setDivision(ad.division);
    setCategory(ad.category);
    setStatus(ad.status);
    setFormError('');
    setComposerOpen(true);
  };

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    setFormError('');
    try {
      const uploaded = await uploadMediaFile(file);
      setMediaUrl(uploaded.url);
    } catch (err: any) {
      setFormError(err?.message || 'Media upload failed');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload = {
        sponsorName: sponsorName.trim(),
        title: title.trim(),
        body: body.trim(),
        mediaUrl: mediaUrl.trim(),
        destinationUrl: destinationUrl.trim(),
        ctaLabel: ctaLabel.trim() || 'Learn More',
        division,
        category: category.trim(),
        status,
      };
      if (editingAdId) {
        await apiFetch<{ ad: SponsoredAdPost }>(`/api/ads/${editingAdId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch<{ ad: SponsoredAdPost }>('/api/ads', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      resetForm();
      setComposerOpen(false);
      setTab('mine');
      await loadAds();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save sponsored ad.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (ad: SponsoredAdPost) => {
    const nextStatus: SponsoredAdStatus = ad.status === 'active' ? 'paused' : 'active';
    try {
      await apiFetch<{ ad: SponsoredAdPost }>(`/api/ads/${ad.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAds();
    } catch (err: any) {
      setError(err?.message || 'Unable to update ad status.');
    }
  };

  const handleDelete = async (adId: string) => {
    try {
      await apiFetch(`/api/ads/${adId}`, { method: 'DELETE' });
      await loadAds();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete sponsored ad.');
    }
  };

  const metricsSource = myAds.length > 0 ? myAds : activeAds;
  const stats = useMemo(() => {
    const totalImpressions = metricsSource.reduce((acc, a) => acc + a.impressionsCount, 0);
    const totalClicks = metricsSource.reduce((acc, a) => acc + a.clicksCount, 0);
    const activeCount = metricsSource.filter((a) => a.status === 'active').length;
    const ctr = totalImpressions > 0 ? `${((totalClicks / totalImpressions) * 100).toFixed(1)}%` : '—';
    return { totalImpressions, totalClicks, activeCount, ctr };
  }, [metricsSource]);

  const previewAd: SponsoredAdPost = {
    id: editingAdId || 'preview',
    ownerUid: profile?.uid || 'preview',
    ownerUsername: profile?.username || 'creator',
    ownerDisplayName: profile?.displayName || 'Creator',
    ownerAvatarUrl: profile?.avatarUrl || '',
    sponsorName: sponsorName.trim() || 'Your Brand or Project',
    title: title.trim() || 'Your Sponsored Post Headline',
    body: body.trim() || 'Write clear, helpful copy explaining what your project or community offers.',
    mediaUrl: mediaUrl.trim(),
    destinationUrl: destinationUrl.trim() || 'https://example.com',
    ctaLabel: ctaLabel.trim() || 'Learn More',
    division,
    category: category.trim() || 'Promotion',
    status,
    impressionsCount: 0,
    clicksCount: 0,
    likesCount: 0,
    isLiked: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const displayedList = tab === 'mine' ? myAds : activeAds;

  return (
    <div className="space-y-6">
      <SeoHead
        title="Sponsored Ad Posts — Aqua Studio"
        description="Publish and manage native in-feed sponsored posts on Aqua Community."
      />

      {/* Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            <Megaphone className="h-6 w-6 text-sky-600 dark:text-sky-400" />
            <span>Sponsored Ad Posts</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Native in-feed posts for launches, tools, manga releases, and community events — clearly labeled and tracked in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/submit"
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Standard Post
          </Link>
          {profile && !isAnonymous ? (
            <button
              type="button"
              onClick={() => {
                if (composerOpen && !editingAdId) {
                  setComposerOpen(false);
                } else {
                  resetForm();
                  setComposerOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              <Plus className="h-4 w-4" />
              <span>{composerOpen && !editingAdId ? 'Close Composer' : 'Create Sponsored Ad'}</span>
            </button>
          ) : (
            <GoogleSignInButton
              label={isAnonymous ? 'Link Google to Run Ads' : 'Sign in to Create Ad'}
              onClick={isAnonymous ? upgradeWithGoogle : loginWithGoogle}
            />
          )}
        </div>
      </div>

      {/* Real Metric Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {myAds.length > 0 ? 'Your Active Ads' : 'Active Community Ads'}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCount(stats.activeCount)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Impressions</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCount(stats.totalImpressions)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Outbound Clicks</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCount(stats.totalClicks)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Click-Through Rate</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.ctr}
          </p>
        </div>
      </div>

      {/* Create / Edit Ad Post + Live Post Preview */}
      {composerOpen && profile && !isAnonymous && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingAdId ? 'Edit Sponsored Ad Post' : 'New Sponsored Ad Post'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setComposerOpen(false);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Cancel
              </button>
            </div>

            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {formError}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Sponsor / Brand Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={sponsorName}
                  onChange={(e) => setSponsorName(e.target.value)}
                  placeholder="Aqua Studio, IndieForge..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Feed Division
                </label>
                <select
                  value={division}
                  onChange={(e) => setDivision(e.target.value as AdPlacementDivision)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="all">All Feeds</option>
                  <option value="technology">Technology</option>
                  <option value="entertainment">Entertainment</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Post Headline
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Write a clear, post-style headline..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Body Copy (Markdown supported)
              </label>
              <textarea
                rows={4}
                required
                minLength={5}
                maxLength={4000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Describe your product, chapter release, dev tool, or community event..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Destination URL (https://)
                </label>
                <input
                  type="url"
                  required
                  value={destinationUrl}
                  onChange={(e) => setDestinationUrl(e.target.value)}
                  placeholder="https://your-site.example"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Button Label (CTA)
                </label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="Learn More"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {CTA_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCtaLabel(preset)}
                      className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                        ctaLabel === preset
                          ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                          : 'border-slate-200 text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category Label (optional)
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Dev Tools, Webtoon, Indie Game..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Campaign Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SponsoredAdStatus)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="active">Active (Live in Feed)</option>
                  <option value="paused">Paused</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Creative Image / Video URL (optional)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://... or upload image"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingMedia ? 'Uploading...' : 'Upload'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                    onChange={handleUploadMedia}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                {submitting
                  ? 'Saving...'
                  : editingAdId
                  ? 'Save Changes'
                  : 'Publish Sponsored Ad'}
              </button>
            </div>
          </form>

          {/* Live Feed Card Preview */}
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Feed Post Preview
            </p>
            <SponsoredAdCard ad={previewAd} disableTracking />
          </div>
        </div>
      )}

      {/* List Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'active'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Active In-Feed Ads ({activeAds.length})
          </button>
          {profile && !isAnonymous && (
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'mine'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              My Campaigns ({myAds.length})
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : displayedList.length === 0 ? (
        <EmptyState
          title={
            tab === 'mine'
              ? 'You have not created any sponsored ads yet'
              : 'No active sponsored ad posts'
          }
          description={
            tab === 'mine'
              ? 'Create a sponsored post with a headline, markdown copy, optional image, and a destination CTA button.'
              : 'Real sponsored posts created by community members or admins appear here and in matching feeds.'
          }
          actionLabel={profile && !isAnonymous ? 'Create Sponsored Ad' : 'Back to Home Feed'}
          onAction={
            profile && !isAnonymous
              ? () => {
                  resetForm();
                  setComposerOpen(true);
                }
              : undefined
          }
          actionTo={profile && !isAnonymous ? undefined : '/'}
        />
      ) : (
        <div className="space-y-4">
          {displayedList.map((ad) => {
            const canManage =
              Boolean(profile) && (ad.ownerUid === profile?.uid || profile?.role === 'admin');
            const ctr =
              ad.impressionsCount > 0
                ? `${((ad.clicksCount / ad.impressionsCount) * 100).toFixed(1)}%`
                : '0.0%';

            return (
              <div key={ad.id} className="space-y-2">
                <SponsoredAdCard ad={ad} disableTracking={tab === 'mine'} />
                {canManage && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
                      <span
                        className={`font-semibold capitalize ${
                          ad.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {ad.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <BarChart3 className="h-3.5 w-3.5 text-slate-400" />
                        {formatCount(ad.impressionsCount)} imp · {formatCount(ad.clicksCount)} clicks · {ctr} CTR
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(ad)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {ad.status === 'active' ? (
                          <>
                            <Pause className="h-3 w-3" /> Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" /> Resume
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(ad)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(ad.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
