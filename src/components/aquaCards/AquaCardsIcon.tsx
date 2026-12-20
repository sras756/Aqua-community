import React from 'react';

/**
 * Distinctive original dimensional card emblem for Aqua Cards main navigation.
 */
export const AquaCardsIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="4" y="3" width="13" height="17" rx="2.5" transform="rotate(-6 10.5 11.5)" />
    <rect
      x="7"
      y="4"
      width="13"
      height="17"
      rx="2.5"
      className="fill-cyan-500/15"
      transform="rotate(4 13.5 12.5)"
    />
    <path d="M13.5 8.5l2.8 4-2.8 4-2.8-4 2.8-4z" className="fill-cyan-400/35" />
    <circle cx="13.5" cy="12.5" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);
