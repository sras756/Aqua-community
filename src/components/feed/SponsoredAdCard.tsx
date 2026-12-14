import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  EyeOff,
  Heart,
  Megaphone,
  Share2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatCount, getInitials, timeAgo } from '../../lib/format';
import { isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../../shared/validators';
import type { SponsoredAdPost } from '../../shared/types';
import { MarkdownRenderer } from '../ui/MarkdownRenderer';

interface SponsoredAdCardProps {
  ad: SponsoredAdPost;
  compact?: boolean;
  disableTracking?: boolean;
  onUpdated?: (next: SponsoredAdPost) => void;
  onDismiss?: (adId: string) => void;
}

export function SponsoredAdCard({
  ad: initialAd,
  compact = true,
  disableTracking = false,
  onUpdated,
  onDismiss,
}: SponsoredAdCardProps) {
  const { profile, loginWithGoogle } = useAuth();
  const [ad, setAd] = useState<SponsoredAdPost>(initialAd);
  const [copiedLink, setCopiedLink] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const cardRef = useRef<HTMLElement | null>(null);
  const impressionSentRef = useRef<string | null>(null);

  useEffect(() => {
    setAd(initialAd);
    setMediaError(false);
  }, [initialAd]);

  // Real impression tracking when visible in feed
  useEffect(() => {
    if (disableTracking || !ad.id || ad.status !== 'active') return;
    if (impressionSentRef.current === ad.id) return;

    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting && impressionSentRef.current !== ad.id) {
          impressionSentRef.current = ad.id;
          apiFetch<{ impressionsCount: number }>(`/api/ads/${ad.id}/impression`, {
            method: 'POST',
          })
            .then((data) => {
              setAd((prev) => {
                const next = { ...prev, impressionsCount: data.impressionsCount };
                onUpdated?.(next);
                return next;
              });
            })
            .catch(() => {
              // Ignore passive impression telemetry failure
            });
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [ad.id, ad.status, disableTracking, onUpdated]);

  const handleClickDestination = () => {
    if (disableTracking || !ad.id) return;
    apiFetch<{ clicksCount: number }>(`/api/ads/${ad.id}/click`, {
      method: 'POST',
    })
      .then((data) => {
        const next = { ...ad, clicksCount: data.clicksCount };
        setAd(next);
        onUpdated?.(next);
      })
      .catch(() => {
        // Never block outbound navigation
      });
  };

  const handleLike = async () => {
    if (disableTracking) return;
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    setErrorMsg('');
    try {
      const data = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/ads/${ad.id}/like`, {
        method: 'POST',
      });
      const next = { ...ad, isLiked: data.liked, likesCount: data.likesCount };
      setAd(next);
      onUpdated?.(next);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update reaction.');
    }
  };

  const handleShare = async () => {
    if (!isSafeHttpUrl(ad.destinationUrl)) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: ad.title, url: ad.destinationUrl });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(ad.destinationUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setErrorMsg('Unable to copy link');
    }
  };

  let destinationHostname = '';
  if (isSafeHttpUrl(ad.destinationUrl)) {
    try {
      destinationHostname = new URL(ad.destinationUrl).hostname.replace(/^www\./i, '');
    } catch {
      destinationHostname = '';
    }
  }

  const hasMedia = Boolean(ad.mediaUrl && isSafeAssetOrHttpUrl(ad.mediaUrl) && !mediaError);
  const isVideo = hasMedia && (ad.mediaUrl.endsWith('.mp4') || ad.mediaUrl.endsWith('.webm'));

  return (
    <article
      ref={cardRef}
      aria-label={`Sponsored post by ${ad.sponsorName}`}
      className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-sky-300 sm:p-5 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-sky-800/80"
    >
      <div className="flex gap-3 sm:gap-4">
        {/* Left Engagement Rail — matches PostCard rhythm */}
        <div className="flex flex-col items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={handleLike}
            aria-label={ad.isLiked ? 'Remove appreciation' : 'Appreciate sponsored post'}
            className={`rounded-md p-1.5 transition-colors ${
              ad.isLiked
                ? 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Heart className={`h-4 w-4 ${ad.isLiked ? 'fill-current' : ''}`} />
          </button>
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
            {formatCount(ad.likesCount)}
          </span>
        </div>

        {/* Main Sponsored Post Content */}
        <div className="min-w-0 flex-1">
          {/* Unboxed Zero-Pill Metadata Line */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                <Megaphone className="h-3.5 w-3.5" />
                Sponsored
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {ad.sponsorName}
              </span>
              {ad.ownerUsername && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    to={`/u/${ad.ownerUsername}`}
                    className="inline-flex items-center gap-1.5 hover:underline"
                  >
                    {ad.ownerAvatarUrl && isSafeAssetOrHttpUrl(ad.ownerAvatarUrl) ? (
                      <img
                        src={ad.ownerAvatarUrl}
                        alt={ad.ownerDisplayName || ad.ownerUsername}
                        referrerPolicy="no-referrer"
                        className="h-4 w-4 rounded-full object-cover"
                      />
                    ) : (
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-[9px] font-semibold text-white">
                        {getInitials(ad.ownerDisplayName || ad.sponsorName)}
                      </span>
                    )}
                    <span>@{ad.ownerUsername}</span>
                  </Link>
                </>
              )}
              {ad.category && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{ad.category}</span>
                </>
              )}
              {ad.division !== 'all' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{ad.division}</span>
                </>
              )}
              {ad.createdAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{timeAgo(ad.createdAt)}</span>
                </>
              )}
            </div>

            {onDismiss && (
              <button
                type="button"
                onClick={() => onDismiss(ad.id)}
                title="Hide this sponsored post"
                className="inline-flex items-center gap-1 text-xs text-slate-400 transition-colors hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Hide</span>
              </button>
            )}
          </div>

          <h3 className="mt-1.5 text-lg font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {isSafeHttpUrl(ad.destinationUrl) ? (
              <a
                href={ad.destinationUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleClickDestination}
                className="hover:text-sky-600 dark:hover:text-sky-400"
              >
                {ad.title}
              </a>
            ) : (
              ad.title
            )}
          </h3>

          <div className="mt-2.5 space-y-3">
            {ad.body && (
              <div className={compact ? 'line-clamp-4' : ''}>
                <MarkdownRenderer content={ad.body} />
              </div>
            )}

            {hasMedia && (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-200 dark:border-slate-800 dark:from-slate-800 dark:to-slate-900">
                {isVideo ? (
                  <video
                    src={ad.mediaUrl}
                    controls
                    className="max-h-96 w-full bg-black object-contain"
                  />
                ) : isSafeHttpUrl(ad.destinationUrl) ? (
                  <a
                    href={ad.destinationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleClickDestination}
                    className="block"
                  >
                    <img
                      src={ad.mediaUrl}
                      alt={`${ad.sponsorName} — ${ad.title}`}
                      referrerPolicy="no-referrer"
                      onError={() => setMediaError(true)}
                      className="max-h-96 w-full object-cover transition-opacity hover:opacity-95"
                    />
                  </a>
                ) : (
                  <img
                    src={ad.mediaUrl}
                    alt={`${ad.sponsorName} — ${ad.title}`}
                    referrerPolicy="no-referrer"
                    onError={() => setMediaError(true)}
                    className="max-h-96 w-full object-cover"
                  />
                )}
              </div>
            )}

            {/* Native Destination CTA Strip */}
            {isSafeHttpUrl(ad.destinationUrl) && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-[#f6f8fb] px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#070b12]">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                    {destinationHostname || ad.destinationUrl}
                  </p>
                  <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                    {ad.sponsorName}
                  </p>
                </div>
                <a
                  href={ad.destinationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleClickDestination}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
                >
                  <span>{ad.ctaLabel || 'Learn More'}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </div>

          {errorMsg && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
          )}

          {/* Action Bar — matches PostCard */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
                <span>{copiedLink ? 'Link Copied' : 'Share'}</span>
              </button>
              <Link
                to="/ads?create=1"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                Run Sponsored Ad
              </Link>
            </div>

            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
              {formatCount(ad.impressionsCount)} views · {formatCount(ad.clicksCount)} clicks
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
