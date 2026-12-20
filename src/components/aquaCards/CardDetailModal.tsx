import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRightLeft,
  Heart,
  Maximize2,
  Minimize2,
  Share2,
  Shield,
  Sparkles,
  Star,
  Swords,
  Wind,
  Zap,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { CardArtwork } from './CardArtwork';
import { CARD_BY_ID } from '../../shared/aquaCards/catalogue';
import {
  AFFINITY_COLORS,
  DIMENSION_MAP,
  EDITION_MAP,
  PLAYABLE_UNIT_CATEGORIES,
  RARITY_MAP,
} from '../../shared/aquaCards/constants';
import type { CardDefinition, CardEdition, OwnedCardInstance } from '../../shared/aquaCards/types';

interface CardDetailModalProps {
  card: CardDefinition | null;
  edition?: CardEdition;
  ownedInstances?: OwnedCardInstance[];
  isFavourite?: boolean;
  onToggleFavourite?: (cardId: string) => void;
  onClose: () => void;
  onSelectCardId?: (cardId: string) => void;
  customArtworkUrl?: string;
}

export const CardDetailModal: React.FC<CardDetailModalProps> = ({
  card,
  edition = 'standard',
  ownedInstances = [],
  isFavourite = false,
  onToggleFavourite,
  onClose,
  onSelectCardId,
  customArtworkUrl,
}) => {
  const [enlarged, setEnlarged] = useState(false);

  if (!card) return null;
  const dim = DIMENSION_MAP[card.dimension];
  const rarity = RARITY_MAP[card.rarity];
  const isUnit = PLAYABLE_UNIT_CATEGORIES.has(card.category);
  const linked = card.linkCardId ? CARD_BY_ID[card.linkCardId] : undefined;

  return (
    <Modal open={Boolean(card)} onClose={onClose} title={`${card.id} · ${card.name}`} maxWidth="max-w-4xl">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 text-slate-900 dark:text-slate-100">
        {/* Artwork column */}
        <div className={enlarged ? 'md:col-span-7' : 'md:col-span-5'}>
          <div
            className={`relative rounded-xl overflow-hidden border-2 ${rarity.borderClass} bg-[#071120] ${
              enlarged ? 'aspect-[3/4] max-h-[520px]' : 'aspect-[3/4] max-h-[380px]'
            } w-full`}
          >
            <CardArtwork
              card={card}
              edition={edition}
              customArtworkUrl={customArtworkUrl}
            />
            <button
              type="button"
              onClick={() => setEnlarged((v) => !v)}
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-[#071120]/80 text-slate-200 hover:text-cyan-300 border border-slate-600/60"
              aria-label={enlarged ? 'Shrink artwork' : 'Enlarge artwork'}
            >
              {enlarged ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs font-mono">
              <span className={`font-semibold uppercase ${rarity.textClass}`}>
                {rarity.label}
              </span>
              <span className="text-amber-200 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                {EDITION_MAP[edition].label}
              </span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {onToggleFavourite && (
              <button
                type="button"
                onClick={() => onToggleFavourite(card.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  isFavourite
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-600 dark:text-amber-300'
                    : 'border-slate-300 dark:border-slate-700 hover:border-cyan-400/60'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${isFavourite ? 'fill-amber-400' : ''}`} />
                {isFavourite ? 'Favourited' : 'Favourite'}
              </button>
            )}
            <Link
              to={`/submit?card=${card.id}`}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:border-cyan-400/60"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share in Post
            </Link>
            {ownedInstances.some((i) => i.transferable && i.status === 'active') && (
              <Link
                to="/cards/marketplace"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-cyan-500/40 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/10"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Trade / List
              </Link>
            )}
          </div>
        </div>

        {/* Details column */}
        <div className={`${enlarged ? 'md:col-span-5' : 'md:col-span-7'} space-y-4`}>
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {card.series} · <span className={dim.textClass}>{dim.name}</span> · {card.family}
            </p>
            <h2 className="text-2xl font-display font-bold mt-1">{card.name}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {card.title} · {card.category} ·{' '}
              <span className={AFFINITY_COLORS[card.affinity]}>{card.affinity} Affinity</span>
              {card.isUnique ? ' · Unique (max 1/deck)' : ' · Standard (max 3/deck)'}
            </p>
          </div>

          {isUnit && (
            <div className="grid grid-cols-5 gap-2 py-3 border-y border-slate-200 dark:border-slate-800 text-center font-mono tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                  <Zap className="w-3 h-3 text-cyan-400" /> Cost
                </div>
                <div className="text-lg font-bold">{card.cost}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                  <Heart className="w-3 h-3 text-emerald-400" /> HP
                </div>
                <div className="text-lg font-bold">{card.hp}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                  <Swords className="w-3 h-3 text-rose-400" /> ATK
                </div>
                <div className="text-lg font-bold">{card.atk}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                  <Shield className="w-3 h-3 text-sky-400" /> DEF
                </div>
                <div className="text-lg font-bold">{card.def}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
                  <Wind className="w-3 h-3 text-amber-400" /> SPD
                </div>
                <div className="text-lg font-bold">{card.spd}</div>
              </div>
            </div>
          )}

          {/* Abilities */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Abilities & Rules Text
            </h4>
            <div className="rounded-lg p-3 bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between text-sm font-semibold">
                <span>{card.mainAbility.name}</span>
                <span className="font-mono text-xs text-cyan-600 dark:text-cyan-300 tabular-nums">
                  {card.mainAbility.power ? `${card.mainAbility.power} DMG` : `${card.cost}⚡`}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {card.mainAbility.description}
              </p>
            </div>
            {card.secondaryAbility && (
              <div className="rounded-lg p-3 bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>{card.secondaryAbility.name}</span>
                  <span className="font-mono text-xs text-cyan-600 dark:text-cyan-300 tabular-nums">
                    {card.secondaryAbility.cost}⚡ · {card.secondaryAbility.power} DMG
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {card.secondaryAbility.description}
                </p>
              </div>
            )}
            {card.ultimateAbility && (
              <div className="rounded-lg p-3 bg-amber-500/10 border border-amber-400/40">
                <div className="flex items-center justify-between text-sm font-semibold text-amber-700 dark:text-amber-200">
                  <span>{card.ultimateAbility.name}</span>
                  <span className="font-mono text-xs tabular-nums">
                    {card.ultimateAbility.cost}⚡ Ultimate
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 mt-1">
                  {card.ultimateAbility.description}
                </p>
              </div>
            )}
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 italic">
            {card.bio}
          </p>

          {linked && (
            <div className="text-xs pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">
                {card.linkType} Link: <strong className="text-slate-900 dark:text-white">{linked.name}</strong> ({linked.id})
              </span>
              {onSelectCardId && (
                <button
                  type="button"
                  onClick={() => onSelectCardId(linked.id)}
                  className="text-cyan-600 dark:text-cyan-300 font-semibold hover:underline"
                >
                  Inspect
                </button>
              )}
            </div>
          )}

          {/* Ownership summary */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-center justify-between font-medium">
              <span className="text-slate-500 dark:text-slate-400">Your Digital Ownership</span>
              <span className="font-mono tabular-nums text-cyan-600 dark:text-cyan-300">
                {ownedInstances.length} {ownedInstances.length === 1 ? 'copy' : 'copies'} owned
              </span>
            </div>
            {ownedInstances.length > 0 && (
              <div className="mt-2 max-h-24 overflow-y-auto space-y-1">
                {ownedInstances.slice(0, 6).map((inst) => (
                  <div
                    key={inst.id}
                    className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400"
                  >
                    <span>
                      {EDITION_MAP[inst.edition].label} · {inst.source}
                    </span>
                    <span>
                      {inst.status} · {inst.transferable ? 'Transferable' : 'Account-bound'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
