import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { CardFrame } from '../../components/aquaCards/CardFrame';
import { CardDetailModal } from '../../components/aquaCards/CardDetailModal';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { updatePlayerPreferences } from '../../lib/aquaCardsDb';
import {
  AFFINITIES,
  CARD_CATEGORIES,
  DIMENSIONS,
  RARITIES,
  RARITY_MAP,
} from '../../shared/aquaCards/constants';
import type { Affinity, CardCategory, DimensionId, Rarity } from '../../shared/aquaCards/types';

const PAGE_SIZE = 30;

export const CardLibraryPage: React.FC = () => {
  const [params] = useSearchParams();
  const initialDim = (params.get('dimension') as DimensionId) || 'all';
  const urlQuery = params.get('q') || '';
  const urlCard = params.get('card') || null;
  const { firebaseUser: user } = useAuth();
  const { catalogue, ownedCards, ownedCountByCardId, player, overrides, refreshPlayerState } =
    useAquaCards();

  const [search, setSearch] = useState(urlQuery);
  const [dimension, setDimension] = useState<DimensionId | 'all'>(
    DIMENSIONS.some((d) => d.id === initialDim) ? initialDim : 'all'
  );
  const [rarity, setRarity] = useState<Rarity | 'all'>('all');
  const [category, setCategory] = useState<CardCategory | 'all'>('all');
  const [affinity, setAffinity] = useState<Affinity | 'all'>('all');
  const [ownership, setOwnership] = useState<'all' | 'owned' | 'unowned'>('all');
  const [sortBy, setSortBy] = useState<'number' | 'name' | 'rarity' | 'cost' | 'atk'>('number');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [inspectCardId, setInspectCardId] = useState<string | null>(urlCard);

  useEffect(() => {
    if (urlQuery) setSearch(urlQuery);
    if (urlCard) setInspectCardId(urlCard);
  }, [urlQuery, urlCard]);

  useEffect(() => {
    if (DIMENSIONS.some((d) => d.id === initialDim)) {
      setDimension(initialDim);
    }
  }, [initialDim]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = catalogue.filter((c) => {
      if (overrides[c.id]?.isPublished === false) return false;
      if (dimension !== 'all' && c.dimension !== dimension) return false;
      if (rarity !== 'all' && c.rarity !== rarity) return false;
      if (category !== 'all' && c.category !== category) return false;
      if (affinity !== 'all' && c.affinity !== affinity) return false;
      const count = ownedCountByCardId.get(c.id) ?? 0;
      if (ownership === 'owned' && count === 0) return false;
      if (ownership === 'unowned' && count > 0) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.family.toLowerCase().includes(q) ||
          c.mechanics.some((m) => m.toLowerCase().includes(q))
        );
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'rarity') return RARITY_MAP[b.rarity].rank - RARITY_MAP[a.rarity].rank;
      if (sortBy === 'cost') return a.cost - b.cost || a.number - b.number;
      if (sortBy === 'atk') return b.atk - a.atk || a.number - b.number;
      return a.number - b.number;
    });
  }, [catalogue, overrides, dimension, rarity, category, affinity, ownership, search, sortBy, ownedCountByCardId]);

  const displayed = filtered.slice(0, visibleCount);
  const inspectCard = inspectCardId ? catalogue.find((c) => c.id === inspectCardId) ?? null : null;

  const toggleFav = async (cardId: string) => {
    if (!user?.uid || !player) return;
    const set = new Set(player.favouriteCardIds || []);
    if (set.has(cardId)) set.delete(cardId);
    else set.add(cardId);
    await updatePlayerPreferences(user.uid, { favouriteCardIds: Array.from(set) });
    await refreshPlayerState();
  };

  return (
    <AquaCardsLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Official Card Library
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              The First Rift — Series 001 · Showing {displayed.length} of {filtered.length} cards
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setDimension('all');
              setRarity('all');
              setCategory('all');
              setAffinity('all');
              setOwnership('all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
          >
            Reset Filters
          </button>
        </div>

        {/* Search & Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Search name, ID, family, mechanic..."
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <select
            value={dimension}
            onChange={(e) => {
              setDimension(e.target.value as DimensionId | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800"
          >
            <option value="all">All 5 Dimensions</option>
            {DIMENSIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={rarity}
            onChange={(e) => {
              setRarity(e.target.value as Rarity | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800"
          >
            <option value="all">All Rarities (300)</option>
            {RARITIES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} ({r.targetCount})
              </option>
            ))}
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as CardCategory | 'all');
              setVisibleCount(PAGE_SIZE);
            }}
            className="px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800"
          >
            <option value="all">All Categories</option>
            {CARD_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800"
          >
            <option value="number">Sort: Card ID</option>
            <option value="rarity">Sort: Rarity</option>
            <option value="cost">Sort: Charge Cost</option>
            <option value="atk">Sort: ATK Power</option>
            <option value="name">Sort: Name A-Z</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={affinity}
            onChange={(e) => setAffinity(e.target.value as Affinity | 'all')}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800"
          >
            <option value="all">Any Affinity</option>
            {AFFINITIES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          {player && (
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              {(['all', 'owned', 'unowned'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOwnership(opt)}
                  className={`px-3 py-1.5 font-medium capitalize cursor-pointer ${
                    ownership === opt
                      ? 'bg-cyan-500 text-[#071120]'
                      : 'bg-white dark:bg-[#0a192f] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Cards Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {displayed.map((card) => (
            <CardFrame
              key={card.id}
              card={card}
              ownedCount={player ? ownedCountByCardId.get(card.id) ?? 0 : undefined}
              dimUnowned={Boolean(player)}
              isFavourite={(player?.favouriteCardIds || []).includes(card.id)}
              customArtworkUrl={overrides[card.id]?.customArtworkUrl}
              onClick={() => setInspectCardId(card.id)}
            />
          ))}
        </div>

        {visibleCount < filtered.length && (
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              className="px-6 py-2.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 text-sm font-semibold cursor-pointer"
            >
              Load More ({filtered.length - visibleCount} remaining)
            </button>
          </div>
        )}
      </div>

      <CardDetailModal
        card={inspectCard}
        ownedInstances={inspectCard ? ownedCards.filter((i) => i.cardId === inspectCard.id) : []}
        isFavourite={Boolean(inspectCard && player?.favouriteCardIds?.includes(inspectCard.id))}
        onToggleFavourite={toggleFav}
        onClose={() => setInspectCardId(null)}
        onSelectCardId={setInspectCardId}
        customArtworkUrl={inspectCard ? overrides[inspectCard.id]?.customArtworkUrl : undefined}
      />
    </AquaCardsLayout>
  );
};
