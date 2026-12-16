import React from 'react';

interface FlakeSpec {
  left: string;
  size: number;
  duration: string;
  delay: string;
  drift: string;
  opacity: number;
  crystal: boolean;
}

const SNOWFLAKES: FlakeSpec[] = [
  { left: '4%', size: 8, duration: '13s', delay: '-2s', drift: '18px', opacity: 0.65, crystal: true },
  { left: '9%', size: 5, duration: '16s', delay: '-9s', drift: '-14px', opacity: 0.45, crystal: false },
  { left: '14%', size: 9, duration: '14s', delay: '-5s', drift: '22px', opacity: 0.6, crystal: true },
  { left: '19%', size: 4, duration: '18s', delay: '-12s', drift: '-10px', opacity: 0.4, crystal: false },
  { left: '25%', size: 7, duration: '12s', delay: '-3s', drift: '16px', opacity: 0.55, crystal: false },
  { left: '31%', size: 10, duration: '15s', delay: '-8s', drift: '-20px', opacity: 0.65, crystal: true },
  { left: '37%', size: 5, duration: '17s', delay: '-14s', drift: '12px', opacity: 0.45, crystal: false },
  { left: '43%', size: 8, duration: '13.5s', delay: '-1s', drift: '-16px', opacity: 0.55, crystal: true },
  { left: '49%', size: 4, duration: '19s', delay: '-6s', drift: '14px', opacity: 0.4, crystal: false },
  { left: '54%', size: 9, duration: '14.5s', delay: '-10s', drift: '-22px', opacity: 0.6, crystal: true },
  { left: '60%', size: 5, duration: '16.5s', delay: '-4s', drift: '18px', opacity: 0.45, crystal: false },
  { left: '66%', size: 8, duration: '12.5s', delay: '-7s', drift: '-14px', opacity: 0.6, crystal: true },
  { left: '72%', size: 4, duration: '18.5s', delay: '-15s', drift: '10px', opacity: 0.4, crystal: false },
  { left: '78%', size: 10, duration: '15.5s', delay: '-2.5s', drift: '-18px', opacity: 0.65, crystal: true },
  { left: '84%', size: 5, duration: '17.5s', delay: '-11s', drift: '15px', opacity: 0.45, crystal: false },
  { left: '90%', size: 8, duration: '13.8s', delay: '-5.5s', drift: '-16px', opacity: 0.6, crystal: true },
  { left: '95%', size: 6, duration: '16s', delay: '-13s', drift: '12px', opacity: 0.5, crystal: false },
  { left: '28%', size: 6, duration: '14.2s', delay: '-9.5s', drift: '20px', opacity: 0.5, crystal: false },
  { left: '63%', size: 7, duration: '15.2s', delay: '-0.8s', drift: '-19px', opacity: 0.52, crystal: true },
  { left: '81%', size: 5, duration: '19.2s', delay: '-6.5s', drift: '11px', opacity: 0.42, crystal: false },
];

export function SnowfallOverlay({ enabled = true }: { enabled?: boolean }) {
  if (!enabled) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
      aria-hidden="true"
    >
      {SNOWFLAKES.map((flake, idx) => (
        <span
          key={idx}
          className="xmas-snowflake absolute -top-6 text-sky-400/75 dark:text-sky-100/80"
          style={
            {
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
              '--flake-drift': flake.drift,
              '--flake-opacity': String(flake.opacity),
            } as React.CSSProperties
          }
        >
          {flake.crystal ? (
            <svg viewBox="0 0 16 16" fill="none" className="h-full w-full">
              <path
                d="M8 1v14M1.94 4.5l12.12 7M14.06 4.5l-12.12 7"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <span className="block h-full w-full rounded-full bg-current" />
          )}
        </span>
      ))}
    </div>
  );
}

const LIGHT_BULBS = [
  { cx: 36, cy: 8.5, color: '#dc2626', delay: '0s' },
  { cx: 108, cy: 9.5, color: '#16a34a', delay: '0.45s' },
  { cx: 180, cy: 8.5, color: '#f59e0b', delay: '0.9s' },
  { cx: 252, cy: 9.5, color: '#0ea5e9', delay: '1.35s' },
  { cx: 324, cy: 8.5, color: '#dc2626', delay: '0.25s' },
  { cx: 396, cy: 9.5, color: '#16a34a', delay: '0.7s' },
  { cx: 468, cy: 8.5, color: '#f59e0b', delay: '1.15s' },
  { cx: 540, cy: 9.5, color: '#0ea5e9', delay: '1.6s' },
  { cx: 612, cy: 8.5, color: '#dc2626', delay: '0.35s' },
  { cx: 684, cy: 9.5, color: '#16a34a', delay: '0.85s' },
  { cx: 756, cy: 8.5, color: '#f59e0b', delay: '1.25s' },
  { cx: 828, cy: 9.5, color: '#0ea5e9', delay: '1.75s' },
  { cx: 900, cy: 8.5, color: '#dc2626', delay: '0.5s' },
  { cx: 972, cy: 9.5, color: '#16a34a', delay: '1.05s' },
  { cx: 1044, cy: 8.5, color: '#f59e0b', delay: '1.5s' },
  { cx: 1116, cy: 9.5, color: '#0ea5e9', delay: '0.2s' },
  { cx: 1188, cy: 8.5, color: '#dc2626', delay: '0.65s' },
  { cx: 1260, cy: 9.5, color: '#16a34a', delay: '1.1s' },
  { cx: 1332, cy: 8.5, color: '#f59e0b', delay: '1.55s' },
  { cx: 1404, cy: 9.5, color: '#0ea5e9', delay: '0.4s' },
];

/**
 * Zero-height pointer-events-none fairy-light strand anchored cleanly along the bottom border
 * of the sticky header without altering the 64px header footprint.
 */
export function ChristmasLightsStrip() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 -bottom-2.5 h-3 overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1440 14"
        preserveAspectRatio="none"
        className="h-full w-full"
        fill="none"
      >
        <path
          d="M0 1.5 Q 36 6, 72 1.5 T 144 1.5 T 216 1.5 T 288 1.5 T 360 1.5 T 432 1.5 T 504 1.5 T 576 1.5 T 648 1.5 T 720 1.5 T 792 1.5 T 864 1.5 T 936 1.5 T 1008 1.5 T 1080 1.5 T 1152 1.5 T 1224 1.5 T 1296 1.5 T 1368 1.5 T 1440 1.5"
          stroke="currentColor"
          className="text-emerald-700/45 dark:text-emerald-400/35"
          strokeWidth="1.2"
        />
        {LIGHT_BULBS.map((bulb, i) => (
          <g key={i} className="xmas-bulb" style={{ animationDelay: bulb.delay }}>
            <rect
              x={bulb.cx - 1.6}
              y={bulb.cy - 4.4}
              width="3.2"
              height="2.2"
              rx="0.6"
              fill="#475569"
            />
            <circle cx={bulb.cx} cy={bulb.cy} r="3.4" fill={bulb.color} fillOpacity="0.24" />
            <ellipse cx={bulb.cx} cy={bulb.cy} rx="2.1" ry="2.8" fill={bulb.color} />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * Crisp inline vector holly leaves & crimson berries accent for festive headers/cards.
 */
export function ChristmasHollyAccent({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M11.5 11.5C8.5 11 5.5 12.2 3.2 14.8C5.2 15.2 6.8 16.5 7.4 18.4C9.5 16.8 11 14.4 11.5 11.5Z"
        fill="#15803d"
      />
      <path
        d="M12.5 11.5C13 8.5 14.5 6 17.2 4.2C17.4 6.1 18.6 7.8 20.4 8.5C18.5 10.6 15.7 11.7 12.5 11.5Z"
        fill="#16a34a"
      />
      <path
        d="M12.2 11.8C14.8 12.8 17.4 12.4 19.6 10.5C19.2 12.5 19.8 14.3 21.2 15.6C18.5 16.1 15.2 14.9 12.2 11.8Z"
        fill="#15803d"
        fillOpacity="0.9"
      />
      <circle cx="10.2" cy="11.2" r="2.2" fill="#dc2626" />
      <circle cx="13.4" cy="12.6" r="2.1" fill="#b91c1c" />
      <circle cx="11.5" cy="14.2" r="2.0" fill="#ef4444" />
      <circle cx="9.6" cy="10.6" r="0.6" fill="#fecaca" />
    </svg>
  );
}
