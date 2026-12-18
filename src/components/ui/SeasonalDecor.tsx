import React from 'react';
import type { SeasonalEvent } from '../../shared/seasonalEvents';
import { ChristmasHollyAccent, ChristmasLightsStrip, SnowfallOverlay } from './ChristmasDecor';

interface SparkSpec {
  left: string;
  size: number;
  duration: string;
  delay: string;
  drift: string;
  opacity: number;
  colorClass: string;
  shape: 'star' | 'confetti';
}

const NEW_YEAR_SPARKS: SparkSpec[] = [
  { left: '5%', size: 10, duration: '11s', delay: '-1s', drift: '18px', opacity: 0.72, colorClass: 'text-amber-400 dark:text-amber-300', shape: 'star' },
  { left: '11%', size: 6, duration: '14s', delay: '-7s', drift: '-14px', opacity: 0.55, colorClass: 'text-sky-400 dark:text-sky-300', shape: 'confetti' },
  { left: '17%', size: 9, duration: '12.5s', delay: '-4s', drift: '20px', opacity: 0.65, colorClass: 'text-yellow-400 dark:text-yellow-300', shape: 'star' },
  { left: '24%', size: 5, duration: '15s', delay: '-9s', drift: '-12px', opacity: 0.5, colorClass: 'text-indigo-400 dark:text-indigo-300', shape: 'confetti' },
  { left: '31%', size: 10, duration: '10.8s', delay: '-2.5s', drift: '16px', opacity: 0.7, colorClass: 'text-amber-500 dark:text-amber-300', shape: 'star' },
  { left: '39%', size: 6, duration: '13.5s', delay: '-11s', drift: '-18px', opacity: 0.52, colorClass: 'text-cyan-400 dark:text-cyan-300', shape: 'confetti' },
  { left: '47%', size: 8, duration: '12s', delay: '-5.5s', drift: '14px', opacity: 0.62, colorClass: 'text-amber-400 dark:text-amber-200', shape: 'star' },
  { left: '55%', size: 5, duration: '16s', delay: '-3s', drift: '-16px', opacity: 0.48, colorClass: 'text-sky-500 dark:text-sky-300', shape: 'confetti' },
  { left: '62%', size: 11, duration: '11.4s', delay: '-8.2s', drift: '20px', opacity: 0.72, colorClass: 'text-yellow-500 dark:text-amber-300', shape: 'star' },
  { left: '69%', size: 6, duration: '14.2s', delay: '-1.8s', drift: '-14px', opacity: 0.54, colorClass: 'text-indigo-400 dark:text-indigo-300', shape: 'confetti' },
  { left: '76%', size: 9, duration: '12.8s', delay: '-6.5s', drift: '15px', opacity: 0.68, colorClass: 'text-amber-400 dark:text-amber-300', shape: 'star' },
  { left: '84%', size: 6, duration: '15.2s', delay: '-10s', drift: '-18px', opacity: 0.5, colorClass: 'text-sky-400 dark:text-sky-300', shape: 'confetti' },
  { left: '91%', size: 10, duration: '11.8s', delay: '-4.2s', drift: '12px', opacity: 0.7, colorClass: 'text-amber-500 dark:text-amber-300', shape: 'star' },
];

const RAMADAN_MOTES = [
  { left: '7%', size: 12, duration: '15s', delay: '-2s', opacity: 0.55, crescent: true },
  { left: '16%', size: 7, duration: '18s', delay: '-9s', opacity: 0.45, crescent: false },
  { left: '27%', size: 10, duration: '16s', delay: '-5s', opacity: 0.5, crescent: false },
  { left: '41%', size: 11, duration: '17s', delay: '-11s', opacity: 0.52, crescent: true },
  { left: '58%', size: 8, duration: '14.5s', delay: '-4s', opacity: 0.48, crescent: false },
  { left: '72%', size: 12, duration: '16.5s', delay: '-7.5s', opacity: 0.55, crescent: true },
  { left: '85%', size: 9, duration: '15.5s', delay: '-12s', opacity: 0.48, crescent: false },
  { left: '93%', size: 11, duration: '17.5s', delay: '-3s', opacity: 0.52, crescent: true },
];

export function SeasonalAmbientOverlay({
  season,
  enabled = true,
}: {
  season: SeasonalEvent;
  enabled?: boolean;
}) {
  if (!enabled || season === 'none') return null;

  if (season === 'christmas') {
    return <SnowfallOverlay enabled={enabled} />;
  }

  if (season === 'newyear') {
    return (
      <div
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
        aria-hidden="true"
      >
        {NEW_YEAR_SPARKS.map((spark, idx) => (
          <span
            key={idx}
            className={`season-spark-rise absolute -bottom-6 ${spark.colorClass}`}
            style={
              {
                left: spark.left,
                width: `${spark.size}px`,
                height: `${spark.size}px`,
                animationDuration: spark.duration,
                animationDelay: spark.delay,
                '--flake-drift': spark.drift,
                '--flake-opacity': String(spark.opacity),
              } as React.CSSProperties
            }
          >
            {spark.shape === 'star' ? (
              <svg viewBox="0 0 16 16" fill="currentColor" className="h-full w-full">
                <path d="M8 0.5L9.7 6.3L15.5 8L9.7 9.7L8 15.5L6.3 9.7L0.5 8L6.3 6.3L8 0.5Z" />
              </svg>
            ) : (
              <span className="block h-full w-full rotate-45 rounded-[2px] bg-current" />
            )}
          </span>
        ))}
      </div>
    );
  }

  // Ramadan: glowing corner hanging fanous lanterns + soft golden crescent/star motes
  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Top-corner subtle decorative hanging fanous silhouettes */}
      <svg
        viewBox="0 0 80 140"
        className="season-lantern-sway absolute top-14 right-4 hidden h-28 w-16 text-amber-500/35 sm:block dark:text-amber-400/30"
        fill="none"
      >
        <line x1="40" y1="0" x2="40" y2="26" stroke="currentColor" strokeWidth="1.5" />
        <path d="M28 42L40 26L52 42Z" fill="currentColor" fillOpacity="0.45" stroke="currentColor" strokeWidth="1.3" />
        <rect x="26" y="42" width="28" height="44" rx="4" stroke="currentColor" strokeWidth="1.5" fill="currentColor" fillOpacity="0.16" />
        <circle cx="40" cy="64" r="5.5" fill="currentColor" fillOpacity="0.55" />
        <path d="M28 86L40 100L52 86Z" fill="currentColor" fillOpacity="0.4" stroke="currentColor" strokeWidth="1.3" />
      </svg>

      {RAMADAN_MOTES.map((mote, idx) => (
        <span
          key={idx}
          className="xmas-snowflake absolute -top-6 text-amber-500/55 dark:text-amber-300/60"
          style={
            {
              left: mote.left,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              animationDuration: mote.duration,
              animationDelay: mote.delay,
              '--flake-drift': idx % 2 === 0 ? '14px' : '-14px',
              '--flake-opacity': String(mote.opacity),
            } as React.CSSProperties
          }
        >
          {mote.crescent ? (
            <svg viewBox="0 0 16 16" fill="currentColor" className="h-full w-full">
              <path d="M10.5 2.2A5.8 5.8 0 1 0 13.8 11a4.7 4.7 0 0 1-3.3-8.8Z" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" fill="currentColor" className="h-full w-full">
              <path d="M8 1L9.5 6.5L15 8L9.5 9.5L8 15L6.5 9.5L1 8L6.5 6.5L8 1Z" />
            </svg>
          )}
        </span>
      ))}
    </div>
  );
}

const NEW_YEAR_NODES = [
  { cx: 52, cy: 8.5, color: '#f59e0b', delay: '0s' },
  { cx: 144, cy: 9.5, color: '#38bdf8', delay: '0.45s' },
  { cx: 236, cy: 8.5, color: '#fbbf24', delay: '0.9s' },
  { cx: 328, cy: 9.5, color: '#818cf8', delay: '1.35s' },
  { cx: 420, cy: 8.5, color: '#f59e0b', delay: '0.25s' },
  { cx: 512, cy: 9.5, color: '#38bdf8', delay: '0.7s' },
  { cx: 604, cy: 8.5, color: '#fbbf24', delay: '1.15s' },
  { cx: 696, cy: 9.5, color: '#818cf8', delay: '1.6s' },
  { cx: 788, cy: 8.5, color: '#f59e0b', delay: '0.35s' },
  { cx: 880, cy: 9.5, color: '#38bdf8', delay: '0.85s' },
  { cx: 972, cy: 8.5, color: '#fbbf24', delay: '1.25s' },
  { cx: 1064, cy: 9.5, color: '#818cf8', delay: '0.2s' },
  { cx: 1156, cy: 8.5, color: '#f59e0b', delay: '0.65s' },
  { cx: 1248, cy: 9.5, color: '#38bdf8', delay: '1.1s' },
  { cx: 1340, cy: 8.5, color: '#fbbf24', delay: '1.5s' },
];

const RAMADAN_LANTERN_NODES = [
  { cx: 60, delay: '0s' },
  { cx: 204, delay: '0.5s' },
  { cx: 348, delay: '1.0s' },
  { cx: 492, delay: '0.3s' },
  { cx: 636, delay: '0.8s' },
  { cx: 780, delay: '1.2s' },
  { cx: 924, delay: '0.4s' },
  { cx: 1068, delay: '0.9s' },
  { cx: 1212, delay: '1.3s' },
  { cx: 1356, delay: '0.6s' },
];

export function SeasonalHeaderStrip({ season }: { season: SeasonalEvent }) {
  if (season === 'none') return null;
  if (season === 'christmas') return <ChristmasLightsStrip />;

  if (season === 'newyear') {
    return (
      <div
        className="pointer-events-none absolute inset-x-0 -bottom-2.5 h-3 overflow-hidden"
        aria-hidden="true"
      >
        <svg viewBox="0 0 1440 14" preserveAspectRatio="none" className="h-full w-full" fill="none">
          <path
            d="M0 1.5 Q 46 6.5, 92 1.5 T 184 1.5 T 276 1.5 T 368 1.5 T 460 1.5 T 552 1.5 T 644 1.5 T 736 1.5 T 828 1.5 T 920 1.5 T 1012 1.5 T 1104 1.5 T 1196 1.5 T 1288 1.5 T 1380 1.5 T 1440 1.5"
            stroke="currentColor"
            className="text-amber-500/45 dark:text-amber-400/40"
            strokeWidth="1.2"
          />
          {NEW_YEAR_NODES.map((node, i) => (
            <g key={i} className="xmas-bulb" style={{ animationDelay: node.delay }}>
              <circle cx={node.cx} cy={node.cy} r="3.4" fill={node.color} fillOpacity="0.26" />
              <path
                d={`M${node.cx} ${node.cy - 3.6} L${node.cx + 1.1} ${node.cy - 1.1} L${node.cx + 3.6} ${node.cy} L${node.cx + 1.1} ${node.cy + 1.1} L${node.cx} ${node.cy + 3.6} L${node.cx - 1.1} ${node.cy + 1.1} L${node.cx - 3.6} ${node.cy} L${node.cx - 1.1} ${node.cy - 1.1} Z`}
                fill={node.color}
              />
            </g>
          ))}
        </svg>
      </div>
    );
  }

  // Ramadan mini-fanous & emerald-gold arch garland
  return (
    <div
      className="pointer-events-none absolute inset-x-0 -bottom-2.5 h-3.5 overflow-hidden"
      aria-hidden="true"
    >
      <svg viewBox="0 0 1440 16" preserveAspectRatio="none" className="h-full w-full" fill="none">
        <path
          d="M0 1.5 Q 72 7.5, 144 1.5 T 288 1.5 T 432 1.5 T 576 1.5 T 720 1.5 T 864 1.5 T 1008 1.5 T 1152 1.5 T 1296 1.5 T 1440 1.5"
          stroke="currentColor"
          className="text-amber-600/45 dark:text-amber-400/40"
          strokeWidth="1.2"
        />
        {RAMADAN_LANTERN_NODES.map((node, i) => (
          <g key={i} className="xmas-bulb" style={{ animationDelay: node.delay }}>
            <circle cx={node.cx} cy="9.5" r="4.2" fill="#f59e0b" fillOpacity="0.22" />
            <rect x={node.cx - 2} y="6.2" width="4" height="5.5" rx="1" fill={i % 2 === 0 ? '#f59e0b' : '#10b981'} />
            <path d={`M${node.cx - 2.3} 6.2 L${node.cx} 4 L${node.cx + 2.3} 6.2 Z`} fill="#d97706" />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function SeasonalAccentIcon({
  season,
  className = 'h-4 w-4',
}: {
  season: SeasonalEvent;
  className?: string;
}) {
  if (season === 'christmas') {
    return <ChristmasHollyAccent className={className} />;
  }

  if (season === 'newyear') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M12 2L14.3 9.7L22 12L14.3 14.3L12 22L9.7 14.3L2 12L9.7 9.7L12 2Z"
          fill="#f59e0b"
        />
        <circle cx="19" cy="5" r="1.6" fill="#38bdf8" />
        <circle cx="5" cy="19" r="1.4" fill="#fbbf24" />
      </svg>
    );
  }

  if (season === 'ramadan') {
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M14.8 3.6A8.6 8.6 0 1 0 20.4 17.6A7.1 7.1 0 0 1 14.8 3.6Z"
          fill="#f59e0b"
        />
        <path
          d="M18.2 5.4L19.1 7.9L21.6 8.8L19.1 9.7L18.2 12.2L17.3 9.7L14.8 8.8L17.3 7.9L18.2 5.4Z"
          fill="#10b981"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="4.5" fill="#0284c7" />
    </svg>
  );
}
