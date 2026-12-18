import { useId } from 'react';
import { useTheme } from '../../contexts/ThemeContext';

export function AquaLogo({ className = 'w-6 h-6' }: { className?: string }) {
  const { activeSeason } = useTheme();
  const uid = useId().replace(/:/g, '');
  const bgId = `aqua-bg-${uid}`;
  const dropId = `aqua-drop-${uid}`;
  const waveId = `aqua-wave-${uid}`;

  const gradientColors =
    activeSeason === 'newyear'
      ? ['#1E1B4B', '#3730A3', '#0284C7']
      : activeSeason === 'ramadan'
        ? ['#064E3B', '#047857', '#0D9488']
        : ['#0369A1', '#0284C7', '#06B6D4'];

  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={gradientColors[0]} />
          <stop offset="52%" stopColor={gradientColors[1]} />
          <stop offset="100%" stopColor={gradientColors[2]} />
        </linearGradient>
        <linearGradient id={dropId} x1="18" y1="6.5" x2="18" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E0F2FE" />
        </linearGradient>
        <linearGradient id={waveId} x1="8" y1="21" x2="28" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.9" />
        </linearGradient>
      </defs>

      {/* Deep ocean prism container */}
      <rect width="36" height="36" rx="10" fill={`url(#${bgId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="34.5"
        height="34.5"
        rx="9.25"
        stroke="white"
        strokeOpacity="0.22"
        strokeWidth="1.5"
      />

      {/* Stylized Aqua A-Droplet Crest */}
      <path
        d="M18 6.5C18 6.5 10.25 14.8 10.25 20.6C10.25 24.95 13.72 28.5 18 28.5C22.28 28.5 25.75 24.95 25.75 20.6C25.75 14.8 18 6.5 18 6.5Z"
        fill={`url(#${dropId})`}
        fillOpacity="0.18"
        stroke={`url(#${dropId})`}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />

      {/* Inner prism facet / wave */}
      <path
        d="M11.6 22.3C13.6 20.4 15.8 20.4 18 22.3C20.2 24.2 22.4 24.2 24.4 22.3"
        stroke={`url(#${waveId})`}
        strokeWidth="2.1"
        strokeLinecap="round"
      />

      {/* Apex shimmer */}
      <circle cx="18" cy="14.2" r="1.65" fill="white" fillOpacity="0.95" />

      {/* Seasonal Crest */}
      {activeSeason === 'christmas' && (
        <>
          <path
            d="M19.5 6.8C22 3.2 27.2 2.4 30.8 5.2C28.4 5.5 27.6 6.8 28.4 8.4L19.5 6.8Z"
            fill="#DC2626"
            stroke="#991B1B"
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <rect
            x="18.2"
            y="6.1"
            width="10.8"
            height="2.9"
            rx="1.45"
            transform="rotate(9 18.2 6.1)"
            fill="#FFFFFF"
            stroke="#E2E8F0"
            strokeWidth="0.6"
          />
          <circle cx="31.2" cy="5.7" r="1.8" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="0.6" />
        </>
      )}

      {activeSeason === 'newyear' && (
        <>
          <path
            d="M27.5 3.2L28.8 6.5L32.1 7.8L28.8 9.1L27.5 12.4L26.2 9.1L22.9 7.8L26.2 6.5L27.5 3.2Z"
            fill="#FBBF24"
            stroke="#F59E0B"
            strokeWidth="0.6"
          />
          <circle cx="8" cy="7.5" r="1.4" fill="#FDE68A" />
          <circle cx="30.5" cy="27.5" r="1.2" fill="#7DD3FC" />
        </>
      )}

      {activeSeason === 'ramadan' && (
        <>
          <path
            d="M28.2 4.2A4.8 4.8 0 1 0 31.6 11.8A4 4 0 0 1 28.2 4.2Z"
            fill="#FBBF24"
            stroke="#D97706"
            strokeWidth="0.5"
          />
          <circle cx="30.5" cy="6.8" r="1.05" fill="#FEF3C7" />
        </>
      )}
    </svg>
  );
}
