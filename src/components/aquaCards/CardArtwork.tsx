import React from 'react';
import { DIMENSION_MAP } from '../../shared/aquaCards/constants';
import type { CardDefinition, CardEdition } from '../../shared/aquaCards/types';

interface CardArtworkProps {
  card: CardDefinition;
  edition?: CardEdition;
  customArtworkUrl?: string;
  compact?: boolean;
}

const CROP_POSITIONS = [
  'center 22%',
  'left 30%',
  'right 25%',
  'center 55%',
  'left 70%',
  'right 60%',
];

const HUE_SHIFTS = [0, 14, -14, 24, -22, 8];

export const CardArtwork: React.FC<CardArtworkProps> = ({
  card,
  edition = 'standard',
  customArtworkUrl,
  compact = false,
}) => {
  const dim = DIMENSION_MAP[card.dimension];
  const imgSrc = customArtworkUrl || dim.image;
  const pos = CROP_POSITIONS[card.defaultArtVariant % CROP_POSITIONS.length];
  const hue = HUE_SHIFTS[card.defaultArtVariant % HUE_SHIFTS.length];
  const seed = card.visualSeed;
  const ringCount = 1 + (seed % 3);
  const rot = seed % 360;
  const secondaryRot = (seed >>> 4) % 180;
  const isHolo = edition === 'holographic' || edition === 'full_art' || edition === 'secret_edition';
  const isGold = edition === 'gold_frame' || edition === 'secret_edition';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#071120] select-none">
      <img
        src={imgSrc}
        alt={card.name}
        loading="lazy"
        style={{
          objectPosition: pos,
          filter: hue ? `hue-rotate(${hue}deg) saturate(1.08)` : undefined,
        }}
        className="w-full h-full object-cover opacity-85 transition-transform duration-500 group-hover:scale-105"
      />

      {/* Measured scrim for emblem clarity */}
      <div
        className={`absolute inset-0 bg-gradient-to-t from-[#071120] via-[#071120]/25 to-transparent ${
          edition === 'full_art' ? 'opacity-65' : 'opacity-85'
        }`}
      />

      {/* Unique deterministic geometric dimensional crest */}
      <svg
        viewBox="0 0 120 120"
        className={`absolute inset-0 m-auto ${compact ? 'w-14 h-14' : 'w-28 h-28'} pointer-events-none opacity-80`}
        aria-hidden="true"
      >
        <g transform={`rotate(${rot} 60 60)`}>
          {Array.from({ length: ringCount }).map((_, idx) => (
            <circle
              key={idx}
              cx="60"
              cy="60"
              r={26 + idx * 12}
              fill="none"
              stroke={isGold ? '#fde68a' : dim.accentHex}
              strokeOpacity={0.38 - idx * 0.08}
              strokeWidth={idx === 0 ? 1.4 : 0.9}
              strokeDasharray={idx % 2 === 0 ? '4 4' : '12 6'}
            />
          ))}
        </g>

        <g transform={`rotate(${secondaryRot} 60 60)`}>
          {card.category === 'Warrior' && (
            <polygon
              points="60,20 74,60 60,100 46,60"
              fill={dim.accentHex}
              fillOpacity="0.16"
              stroke={isGold ? '#fde68a' : dim.accentHex}
              strokeWidth="1.5"
            />
          )}
          {card.category === 'Character' && (
            <polygon
              points="60,22 92,60 60,98 28,60"
              fill="none"
              stroke={isGold ? '#fde68a' : '#e2e8f0'}
              strokeOpacity="0.72"
              strokeWidth="1.4"
            />
          )}
          {card.category === 'Creature' && (
            <path
              d="M60 22 C82 32, 92 58, 60 98 C28 58, 38 32, 60 22 Z"
              fill={dim.accentHex}
              fillOpacity="0.18"
              stroke={isGold ? '#fde68a' : dim.accentHex}
              strokeWidth="1.5"
            />
          )}
          {(card.category === 'Skill' || card.category === 'Support') && (
            <polygon
              points="60,20 88,40 88,80 60,100 32,80 32,40"
              fill={dim.accentHex}
              fillOpacity="0.14"
              stroke={isGold ? '#fde68a' : '#bae6fd'}
              strokeWidth="1.4"
            />
          )}
          {(card.category === 'Equipment' || card.category === 'Artifact' || card.category === 'Territory') && (
            <rect
              x="34"
              y="34"
              width="52"
              height="52"
              rx="6"
              fill={dim.accentHex}
              fillOpacity="0.14"
              stroke={isGold ? '#fde68a' : dim.accentHex}
              strokeWidth="1.5"
            />
          )}
        </g>

        <circle
          cx="60"
          cy="60"
          r={compact ? 6 : 8}
          fill={isGold ? '#fef08a' : dim.accentHex}
          fillOpacity="0.88"
        />
      </svg>

      {/* Subtle holographic / edition sheen overlay */}
      {isHolo && (
        <div
          className="absolute inset-0 pointer-events-none opacity-35 mix-blend-screen"
          style={{
            background:
              edition === 'secret_edition'
                ? 'linear-gradient(125deg, transparent 15%, rgba(253,230,138,0.55) 38%, rgba(34,211,238,0.45) 55%, transparent 80%)'
                : 'linear-gradient(125deg, transparent 20%, rgba(56,189,248,0.45) 45%, rgba(167,139,250,0.35) 60%, transparent 82%)',
          }}
        />
      )}
    </div>
  );
};
