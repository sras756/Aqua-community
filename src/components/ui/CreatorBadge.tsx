import { useId } from 'react';

interface VerifiedCreatorBadgeProps {
  verified?: boolean;
  label?: string;
  showLabel?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Bespoke Aqua Creator Seal — an 8-point sculpted geometric rosette
 * with layered ocean-to-teal gradients, an inner prism ring, and a crisp check mark.
 */
export function AquaCreatorSeal({
  className = 'h-4 w-4',
}: {
  className?: string;
}) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const fillGradId = `aqua-seal-fill-${uid}`;
  const rimGradId = `aqua-seal-rim-${uid}`;
  const shineGradId = `aqua-seal-shine-${uid}`;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={fillGradId} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="48%" stopColor="#0284c7" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
        <linearGradient id={rimGradId} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.95" />
          <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={shineGradId} x1="12" y1="4" x2="12" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* 8-point sculpted rosette crest */}
      <path
        d="M12 1.6L14.52 3.34L17.56 3.16L18.78 5.95L21.39 7.45L20.84 10.44L22.25 13.14L20.17 15.37L19.86 18.41L16.95 19.27L15.13 21.71L12.22 20.81L9.28 21.71L7.46 19.27L4.55 18.41L4.24 15.37L2.16 13.14L3.57 10.44L3.02 7.45L5.63 5.95L6.85 3.16L9.89 3.34L12 1.6Z"
        fill={`url(#${fillGradId})`}
        stroke={`url(#${rimGradId})`}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />

      {/* Top specular facet */}
      <path
        d="M12 3.2L14.05 4.65L16.52 4.5L17.51 6.77L19.45 7.89L19 10.35L17.1 11.7C14.1 10.1 9.9 10.1 6.9 11.7L5 10.35L4.55 7.89L6.49 6.77L7.48 4.5L9.95 4.65L12 3.2Z"
        fill={`url(#${shineGradId})`}
      />

      {/* Inner octagonal precision frame */}
      <circle
        cx="12"
        cy="12"
        r="6.15"
        stroke="#e0f2fe"
        strokeOpacity="0.45"
        strokeWidth="0.75"
      />

      {/* Sculpted check emblem */}
      <path
        d="M8.85 12.15L10.95 14.25L15.4 9.7"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function VerifiedCreatorBadge({
  verified,
  label,
  showLabel = false,
  size = 'sm',
}: VerifiedCreatorBadgeProps) {
  if (!verified) return null;
  const title = (label && label.trim()) || 'Verified Creator';
  const iconClass =
    size === 'lg'
      ? 'h-9 w-9 shrink-0 drop-shadow-sm'
      : size === 'md'
        ? 'h-[18px] w-[18px] shrink-0'
        : 'h-4 w-4 shrink-0';

  if (showLabel) {
    return (
      <span
        title={title}
        aria-label={title}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300"
      >
        <AquaCreatorSeal className={iconClass} />
        <span>{title}</span>
      </span>
    );
  }

  return (
    <span
      title={title}
      aria-label={title}
      className="inline-flex items-center"
    >
      <AquaCreatorSeal className={iconClass} />
    </span>
  );
}

interface RoleFlairTagProps {
  flair?: string;
  className?: string;
}

export function RoleFlairTag({ flair, className = '' }: RoleFlairTagProps) {
  const clean = (flair || '').trim();
  if (!clean) return null;

  return (
    <span
      className={`font-medium text-indigo-700 dark:text-indigo-300 ${className}`.trim()}
      title={`Role flair: ${clean}`}
    >
      {clean}
    </span>
  );
}

export const ROLE_FLAIR_PRESETS = [
  'Indie Developer',
  'Full-Stack Builder',
  'Manga Artist',
  'Anime Critic',
  'Game Dev',
  'Open Source Maintainer',
  'UI Architect',
  'Reader & Curator',
] as const;

export const VERIFIED_CREATOR_LABELS = [
  'Verified Creator',
  'Verified Developer',
  'Verified Manga Artist',
  'Verified Publisher',
  'Official Maintainer',
] as const;
