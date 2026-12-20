import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PackageOpen, Search, Star } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { CardFrame } from '../../components/aquaCards/CardFrame';
import { CardDetailModal } from '../../components/aquaCards/CardDetailModal';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { updatePlayerPreferences } from '../../lib/aquaCardsDb';
import { DIMENSIONS, EDITION_MAP } from '../../shared/aquaCards/constants';
import type { CardEdition, DimensionId } from '../../shared/aquaCards/types';

export const CardCollectionPage: React.FC = () => {
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { player, ownedCards, ownedCountByCardId, uniqueOwnedCount, catalogue, refreshPlayerState } =
    useAquaCards();
  const [search, setSearch] = useState('');
  const [dimension, setDimension] = useState<DimensionId | 'all'>('all');
  const [showFavouritesOnly, setShowFavouritesOnly] = useState(false);
  const [inspectCardId, setInspectCardId] = useState<string | null>(null);

  const groupedOwned = useMemo(() => {
    const groups = new Map<string, { count: number; bestEdition: CardEdition; cardId: string }>();
    const rank: Record<CardEdition, number> = {
      standard: 1,
      holographic: 2,
      full_art: 3,
      gold_frame: 4,
      secret_edition: 5,
    };
    for (const inst of ownedCards) {
      const prev = groups.get(inst.cardId);
      if (!prev) {
        groups.set(inst.cardId, { count: 1, bestEdition: inst.edition, cardId: inst.cardId });
      } else {
        prev.count += 1;
        if (rank[inst.edition] > rank[prev.bestEdition]) prev.bestEdition = inst.edition;
      }
    }
    return Array.from(groups.values()).filter((g) => {
      const def = catalogue.find((c) => c.id === g.cardId);
      if (!def) return false;
      if (dimension !== 'all' && def.dimension !== dimension) return false;
      if (showFavouritesOnly && !(player?.favouriteCardIds || []).includes(def.id)) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          def.name.toLowerCase().includes(q) ||
          def.id.toLowerCase().includes(q) ||
          def.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [ownedCards, catalogue, dimension, showFavouritesOnly, search, player?.favouriteCardIds]);

  const dimStats = useMemo(
    () =>
      DIMENSIONS.map((d) => {
        const total = catalogue.filter((c) => c.dimension === d.id).length;
        const owned = catalogue.filter(
          (c) => c.dimension === d.id && (ownedCountByCardId.get(c.id) ?? 0) > 0
        ).length;
        return { ...d, total, owned };
      }),
    [catalogue, ownedCountByCardId]
  );

  const toggleFav = async (cardId: string) => {
    if (!user?.uid || !player) return;
    const set = new Set(player.favouriteCardIds || []);
    if (set.has(cardId)) set.delete(cardId);
    else set.add(cardId);
    await updatePlayerPreferences(user.uid, { favouriteCardIds: Array.from(set) });
    await refreshPlayerState();
  };

  const inspectCard = inspectCardId ? catalogue.find((c) => c.id === inspectCardId) ?? null : null;

  if (!user) {
    return (
      <AquaCardsLayout>
        <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-4">
          <h1 className="font-display font-bold text-2xl">Your Digital Card Collection</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Sign in with your Aqua Community account to track owned cards, duplicate counts,
            editions, and Series 001 completion across all five dimensions.
          </p>
          <button
            type="button"
            onClick={openAuthModal}
            className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-sm cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </AquaCardsLayout>
    );
  }

  const pct = Math.round((uniqueOwnedCount / 300) * 100);

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Card Collection
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {uniqueOwnedCount}/300 unique ({pct}%) · {ownedCards.length} total copies owned
            </p>
          </div>
          <Link
            to="/cards/shop"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-xs"
          >
            <PackageOpen className="w-4 h-4" />
            Get More Packs
          </Link>
        </div>

        {/* Completion bars per dimension */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
          {dimStats.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDimension(dimension === d.id ? 'all' : d.id)}
              className={`rounded-xl p-3 text-left border transition-colors cursor-pointer ${
                dimension === d.id
                  ? 'bg-[#0a192f] border-cyan-400 text-white'
                  : 'bg-white dark:bg-[#0a192f] border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>{d.shortName}</span>
                <span className="font-mono tabular-nums text-cyan-500">
                  {d.owned}/{d.total}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-cyan-400"
                  style={{ width: `${Math.round((d.owned / Math.max(1, d.total)) * 100)}%` }}
                />
              </div>
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search owned cards by name, ID, or category..."
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFavouritesOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
              showFavouritesOnly
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-600 dark:text-amber-300'
                : 'bg-white dark:bg-[#0a192f] border-slate-200 dark:border-slate-800'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${showFavouritesOnly ? 'fill-amber-400' : ''}`} />
            Favourites
          </button>
        </div>

        {groupedOwned.length === 0 ? (
          <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {ownedCards.length === 0
                ? 'Your collection is empty. Claim your free Starter Pack on Aqua Cards Home or open a booster in the Shop!'
                : 'No owned cards match your current filters.'}
            </p>
            {ownedCards.length === 0 && (
              <Link
                to="/cards"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#071120] font-semibold text-xs"
              >
                Go Claim Starter Pack
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {groupedOwned.map((g) => {
              const def = catalogue.find((c) => c.id === g.cardId);
              if (!def) return null;
              return (
                <CardFrame
                  key={def.id}
                  card={def}
                  edition={g.bestEdition}
                  ownedCount={g.count}
                  isFavourite={(player?.favouriteCardIds || []).includes(def.id)}
                  onClick={() => setInspectCardId(def.id)}
                />
              );
            })}
          </div>
        )}

        {/* Recent acquisitions */}
        {ownedCards.length > 0 && (
          <section className="rounded-2xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
            <h2 className="font-display font-bold text-sm mb-3">Recent Acquisitions</h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {ownedCards.slice(0, 8).map((inst) => {
                const def = catalogue.find((c) => c.id === inst.cardId);
                return (
                  <div key={inst.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="truncate">
                      <span className="font-mono text-cyan-500 mr-2">{inst.cardId}</span>
                      <span className="font-medium">{def?.name ?? inst.cardId}</span>
                      <span className="text-slate-500 ml-2">· {EDITION_MAP[inst.edition].label}</span>
                    </div>
                    <div className="text-slate-500 shrink-0">
                      {inst.source} · {inst.transferable ? 'Transferable' : 'Bound'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <CardDetailModal
        card={inspectCard}
        ownedInstances={inspectCard ? ownedCards.filter((i) => i.cardId === inspectCard.id) : []}
        isFavourite={Boolean(inspectCard && player?.favouriteCardIds?.includes(inspectCard.id))}
        onToggleFavourite={toggleFav}
        onClose={() => setInspectCardId(null)}
        onSelectCardId={setInspectCardId}
      />
    </AquaCardsLayout>
  );
};
