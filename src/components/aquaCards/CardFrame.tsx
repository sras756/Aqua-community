import React from 'react';
import { Heart, Shield, Sparkles, Star, Swords } from 'lucide-react';
import { CardArtwork } from './CardArtwork';
import {
  DIMENSION_MAP,
  EDITION_MAP,
  PLAYABLE_UNIT_CATEGORIES,
  RARITY_MAP,
} from '../../shared/aquaCards/constants';
import type { CardDefinition, CardEdition } from '../../shared/aquaCards/types';

interface CardFrameProps {
  card: CardDefinition;
  edition?: CardEdition;
  ownedCount?: number;
  dimUnowned?: boolean;
  isFavourite?: boolean;
  customArtworkUrl?: string;
  compact?: boolean;
  onClick?: () => void;
  footerSlot?: React.ReactNode;
}

export const CardFrame: React.FC<CardFrameProps> = ({
  card,
  edition = 'standard',
  ownedCount,
  dimUnowned = false,
  isFavourite = false,
  customArtworkUrl,
  compact = false,
  onClick,
  footerSlot,
}) => {
  const rarity = RARITY_MAP[card.rarity];
  const dim = DIMENSION_MAP[card.dimension];
  const isUnit = PLAYABLE_UNIT_CATEGORIES.has(card.category);
  const isUnowned = dimUnowned && (ownedCount ?? 0) === 0;
  const isGoldFrame = edition === 'gold_frame' || edition === 'secret_edition';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`group relative flex flex-col rounded-xl overflow-hidden border transition-all duration-200 text-left bg-[#091526] text-slate-100 ${
        isGoldFrame ? 'border-amber-300/80 ring-1 ring-amber-300/40' : rarity.borderClass
      } ${rarity.glowClass ? `shadow-md ${rarity.glowClass}` : ''} ${
        onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:border-cyan-300/80' : ''
      } ${isUnowned ? 'opacity-55 grayscale-[35%] hover:opacity-90 hover:grayscale-0' : ''}`}
    >
      {/* Artwork window */}
      <div className={`relative w-full ${compact ? 'aspect-[4/3]' : 'aspect-[3/4] max-h-48'} overflow-hidden`}>
        <CardArtwork
          card={card}
          edition={edition}
          customArtworkUrl={customArtworkUrl}
          compact={compact}
        />

        {/* Top typographic bar (no pill clutter) */}
        <div className="absolute top-0 inset-x-0 flex items-center justify-between px-2.5 py-1.5 bg-gradient-to-b from-[#071120]/90 to-transparent text-[11px] font-mono tabular-nums">
          <span className="text-slate-200 tracking-wide">{card.id}</span>
          <span className="flex items-center gap-1.5">
            {isFavourite && <Star className="w-3 h-3 text-amber-300 fill-amber-300" />}
            <span className="text-cyan-200 font-semibold">{card.cost}⚡</span>
          </span>
        </div>

        {/* Bottom-of-art edition & rarity text line */}
        <div className="absolute bottom-0 inset-x-0 flex items-end justify-between px-2.5 pb-1.5 pt-4 bg-gradient-to-t from-[#071120] to-transparent">
          <span className={`text-[10px] font-semibold uppercase tracking-wider ${rarity.textClass}`}>
            {rarity.label}
          </span>
          {edition !== 'standard' && (
            <span className="text-[10px] font-medium text-amber-200/95 flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" />
              {EDITION_MAP[edition].label}
            </span>
          )}
        </div>
      </div>

      {/* Card body */}
      <div className="flex-1 flex flex-col justify-between p-2.5 gap-1.5 bg-[#0a192f]">
        <div>
          <h3 className="font-display font-semibold text-sm leading-tight text-white line-clamp-1">
            {card.name}
          </h3>
          <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
            <span className={dim.textClass}>{dim.shortName}</span>
            {' · '}
            {card.category}
            {card.isUnique ? ' · Unique' : ''}
          </p>
        </div>

        {isUnit ? (
          <div className="flex items-center justify-between pt-1.5 border-t border-slate-700/60 text-[11px] font-mono tabular-nums text-slate-200">
            <span className="flex items-center gap-1 text-emerald-300" title="HP">
              <Heart className="w-3 h-3" />
              {card.hp}
            </span>
            <span className="flex items-center gap-1 text-rose-300" title="ATK">
              <Swords className="w-3 h-3" />
              {card.atk}
            </span>
            <span className="flex items-center gap-1 text-sky-300" title="DEF">
              <Shield className="w-3 h-3" />
              {card.def}
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-slate-300 line-clamp-2 pt-1 border-t border-slate-700/60 leading-snug">
            {card.mainAbility.description}
          </p>
        )}

        {(ownedCount !== undefined || footerSlot) && (
          <div className="flex items-center justify-between pt-1 text-[11px] font-mono tabular-nums text-slate-400">
            {ownedCount !== undefined ? (
              <span className={ownedCount > 0 ? 'text-cyan-300 font-semibold' : 'text-slate-500'}>
                {ownedCount > 0 ? `Owned ×${ownedCount}` : 'Unowned'}
              </span>
            ) : (
              <span />
            )}
            {footerSlot}
          </div>
        )}
      </div>
    </div>
  );
};
