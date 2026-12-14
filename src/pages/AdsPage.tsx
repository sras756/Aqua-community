import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Edit3,
  Megaphone,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { formatCount } from '../lib/format';
import { AD_CAMPAIGN_PLANS, formatUsdCents, type AdCampaignTier } from '../shared/pricing';
import type { AdPlacementDivision, SponsoredAdPost, SponsoredAdStatus } from '../shared/types';
import { PaymentCheckoutPanel, type CheckoutSelectionState } from '../components/payments/PaymentCheckoutPanel';
import { SponsoredAdCard } from '../components/feed/SponsoredAdCard';
import { EmptyState } from '../components/ui/EmptyState';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { ConfirmModal } from '../components/ui/Modal';
import { SeoHead } from '../components/seo/SeoHead';

const CTA_PRESETS = ['Learn More', 'Visit Site', 'Try Now', 'Read Docs', 'Watch Trailer', 'Get Started'];

export function AdsPage() {
  const { profile, isAnonymous, loginWithGoogle, upgradeWithGoogle } = useAuth();
  const [searchParams] = useState(() => new URLSearchParams(window.location.search));

  const [tab, setTab] = useState<'active' | 'mine'>(
    searchParams.get('create') === '1' ? 'mine' : 'active',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>('all');

  const [activeAds, setActiveAds] = useState<SponsoredAdPost[]>([]);
  const [myAds, setMyAds] = useState<SponsoredAdPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Campaign Builder / Editor state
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
  const [campaignTier, setCampaignTier] = useState<AdCampaignTier>('starter');
  const [checkoutState, setCheckoutState] = useState<CheckoutSelectionState>({
    readyToPay: false,
    label: 'No payment method selected',
  });
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SponsoredAdPost | null>(null);
  const [deleting, setDeleting] = useState(false);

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
    setCampaignTier('starter');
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
    if (!editingAdId && !checkoutState.readyToPay) {
      setFormError('Select or add a saved payment method (or complete Google Pay checkout) before publishing.');
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, any> = {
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
        payload.campaignTier = campaignTier;
        if (checkoutState.googlePayReceipt) {
          payload.googlePayReceipt = checkoutState.googlePayReceipt;
        } else if (checkoutState.paymentMethodId) {
          payload.paymentMethodId = checkoutState.paymentMethodId;
        }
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

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/ads/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadAds();
    } catch (err: any) {
      setDeleteTarget(null);
      setError(err?.message || 'Unable to delete sponsored ad.');
    } finally {
      setDeleting(false);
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
    body: body.trim() || 'Write clear, helpful copy explaining what your project or release offers.',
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

  const baseList = tab === 'mine' ? myAds : activeAds;
  const displayedList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return baseList.filter((ad) => {
      if (tab === 'mine' && statusFilter !== 'all' && ad.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        ad.sponsorName.toLowerCase().includes(q) ||
        ad.title.toLowerCase().includes(q) ||
        ad.category.toLowerCase().includes(q)
      );
    });
  }, [baseList, searchQuery, statusFilter, tab]);

  return (
    <div className="space-y-6">
      <SeoHead
        title="Sponsored Ads Studio"
        description="Launch, preview, and track native in-feed sponsored ad campaigns on Aqua Community."
      />

      {/* Dedicated Sponsored Ads Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
        <div>
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
            Native Promotional Campaigns
          </p>
          <h1 className="mt-0.5 flex items-center gap-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            <Megaphone className="h-6 w-6 text-sky-600 dark:text-sky-400" />
            <span>Sponsored Ads Studio</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Launch clearly labeled native ad campaigns for software tools, manga releases, indie games, and community events with real-time impression and click tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              <span>{composerOpen && !editingAdId ? 'Close Builder' : 'Launch Campaign'}</span>
            </button>
          ) : (
            <GoogleSignInButton
              label={isAnonymous ? 'Link Google to Run Ads' : 'Sign in to Run Ads'}
              onClick={isAnonymous ? upgradeWithGoogle : loginWithGoogle}
            />
          )}
        </div>
      </div>

      {/* Real Metric Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {myAds.length > 0 ? 'Your Active Campaigns' : 'Active Community Ads'}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCount(stats.activeCount)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Impressions</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCount(stats.totalImpressions)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Outbound Clicks</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatCount(stats.totalClicks)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Click-Through Rate</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.ctr}
          </p>
        </div>
      </div>

      {/* 3-Step Campaign Builder + Sticky Live In-Feed Preview */}
      {composerOpen && profile && !isAnonymous && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0d1420]"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {editingAdId ? 'Edit Sponsored Campaign' : 'New Sponsored Ad Campaign'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All sponsored entries are clearly marked in feeds and include verified outbound tracking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setComposerOpen(false);
                }}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Cancel
              </button>
            </div>

            {formError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {formError}
              </div>
            )}

            {/* 01. Brand & Placement */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                01. Brand &amp; Placement
              </h3>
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
                    className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target Feed Division
                  </label>
                  <select
                    value={division}
                    onChange={(e) => setDivision(e.target.value as AdPlacementDivision)}
                    className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  >
                    <option value="all">All Feeds</option>
                    <option value="technology">Technology</option>
                    <option value="entertainment">Entertainment</option>
                  </select>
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
                    placeholder="Dev Tools, Manga, Indie Game..."
                    className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Campaign Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SponsoredAdStatus)}
                    className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  >
                    <option value="active">Active (Live in Feed)</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
              </div>
            </section>

            {/* 02. Ad Creative & Destination CTA */}
            <section className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                02. Ad Creative &amp; Destination CTA
              </h3>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Ad Headline
                  </label>
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {title.length} / 160
                  </span>
                </div>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Write a clear, honest campaign headline..."
                  className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Body Copy (Markdown supported)
                  </label>
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {body.length} / 4000
                  </span>
                </div>
                <textarea
                  rows={4}
                  required
                  minLength={5}
                  maxLength={4000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Describe your product, chapter release, dev tool, or community event..."
                  className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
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
                    className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Call-to-Action Button
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={ctaLabel}
                    onChange={(e) => setCtaLabel(e.target.value)}
                    placeholder="Learn More"
                    className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {CTA_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCtaLabel(preset)}
                        className={`rounded-md border px-2 py-0.5 text-xs transition-colors ${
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

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Creative Image or Video URL (optional)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://... or upload creative asset"
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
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
            </section>

            {/* 03. Campaign Tier & Checkout */}
            {!editingAdId && (
              <section className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    03. Campaign Tier &amp; Checkout
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Sponsored campaigns require a one-time publishing fee settled via your saved payment method, UPI, or Google Pay.
                  </p>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {Object.values(AD_CAMPAIGN_PLANS).map((plan) => {
                    const active = campaignTier === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setCampaignTier(plan.id)}
                        className={`rounded-lg border p-3 text-left transition-colors ${
                          active
                            ? 'border-sky-600 bg-sky-50/70 dark:border-sky-500 dark:bg-sky-950/35'
                            : 'border-slate-200 bg-[#f6f8fb] hover:border-slate-300 dark:border-slate-800 dark:bg-[#070b12] dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {plan.name}
                          </span>
                          <span className="font-mono text-xs font-bold tabular-nums text-sky-600 dark:text-sky-400">
                            {formatUsdCents(plan.priceCents)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {plan.summary}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <PaymentCheckoutPanel
                  amountCents={AD_CAMPAIGN_PLANS[campaignTier].priceCents}
                  purposeLabel={`Sponsored Ad · ${AD_CAMPAIGN_PLANS[campaignTier].name}`}
                  onChange={setCheckoutState}
                />
              </section>
            )}

            <div className="flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="submit"
                disabled={submitting || (!editingAdId && !checkoutState.readyToPay)}
                className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                {submitting
                  ? 'Processing Payment...'
                  : editingAdId
                  ? 'Save Campaign Changes'
                  : `Pay ${formatUsdCents(AD_CAMPAIGN_PLANS[campaignTier].priceCents)} & Launch Campaign`}
              </button>
            </div>
          </form>

          {/* Sticky Live In-Feed Preview */}
          <aside className="space-y-3 xl:sticky xl:top-20 xl:self-start">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Live In-Feed Card Preview
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Preview how your campaign renders inside Technology, Entertainment, and Home feeds.
              </p>
            </div>
            <SponsoredAdCard ad={previewAd} disableTracking />
          </aside>
        </div>
      )}

      {/* Campaign Tabs, Search & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center rounded-lg border border-slate-200 bg-[#f6f8fb] p-1 dark:border-slate-800 dark:bg-[#070b12]">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'active'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Active In-Feed Ads (<span className="font-mono tabular-nums">{activeAds.length}</span>)
          </button>
          {profile && !isAnonymous && (
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'mine'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              My Campaigns (<span className="font-mono tabular-nums">{myAds.length}</span>)
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter campaigns..."
              className="w-48 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none sm:w-56 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-100"
            />
          </div>

          {tab === 'mine' && (
            <div className="flex items-center rounded-lg border border-slate-200 bg-[#f6f8fb] p-0.5 text-xs dark:border-slate-800 dark:bg-[#070b12]">
              {(['all', 'active', 'paused'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 capitalize transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-white font-medium text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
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
              className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]"
            />
          ))}
        </div>
      ) : displayedList.length === 0 ? (
        <EmptyState
          title={
            searchQuery.trim() || statusFilter !== 'all'
              ? 'No matching sponsored campaigns'
              : tab === 'mine'
              ? 'You have not created any sponsored campaigns yet'
              : 'No active sponsored ad posts'
          }
          description={
            searchQuery.trim() || statusFilter !== 'all'
              ? 'Try clearing your filter or search query to inspect all campaigns.'
              : tab === 'mine'
              ? 'Launch a sponsored campaign with a headline, markdown copy, optional creative, and a tracked destination CTA.'
              : 'Real sponsored campaigns launched by creators and sponsors appear here and inside matching feeds.'
          }
          actionLabel={
            searchQuery.trim() || statusFilter !== 'all'
              ? 'Reset Filters'
              : profile && !isAnonymous
              ? 'Launch Campaign'
              : 'Back to Home Feed'
          }
          onAction={
            searchQuery.trim() || statusFilter !== 'all'
              ? () => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }
              : profile && !isAnonymous
              ? () => {
                  resetForm();
                  setComposerOpen(true);
                }
              : undefined
          }
          actionTo={
            searchQuery.trim() || statusFilter !== 'all'
              ? undefined
              : profile && !isAnonymous
              ? undefined
              : '/'
          }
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
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-[#0d1420]">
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
                      {ad.feePaidCents ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {AD_CAMPAIGN_PLANS[ad.campaignTier || 'starter']?.name || 'Paid'} · {formatUsdCents(ad.feePaidCents)} paid
                          </span>
                        </>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(ad)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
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
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ad)}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 font-medium text-red-600 hover:bg-red-50 whitespace-nowrap shrink-0 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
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

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title="Delete Sponsored Campaign"
        description={
          deleteTarget
            ? `Permanently remove "${deleteTarget.title}" from Sponsored Ads Studio and feed placements?`
            : ''
        }
        confirmLabel="Delete Campaign"
        danger
      />
    </div>
  );
}
