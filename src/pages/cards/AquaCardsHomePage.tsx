import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Gem,
  Layers,
  PackageOpen,
  Shield,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { CardFrame } from '../../components/aquaCards/CardFrame';
import { CardDetailModal } from '../../components/aquaCards/CardDetailModal';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { openAquaPack } from '../../lib/aquaCardsDb';
import { cardAudio } from '../../lib/cardAudio';
import {
  AQUA_CARDS_BRAND,
  DIMENSIONS,
  getRankTier,
  MECHANICS_GLOSSARY,
} from '../../shared/aquaCards/constants';

export const AquaCardsHomePage: React.FC = () => {
  const navigate = useNavigate();
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { player, catalogue, ownedCards, ownedCountByCardId, uniqueOwnedCount, refreshPlayerState } =
    useAquaCards();
  const [inspectCardId, setInspectCardId] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<'starter' | 'daily' | null>(null);
  const [claimMsg, setClaimMsg] = useState<string | null>(null);

  const todayUtc = new Date().toISOString().slice(0, 10);
  const canClaimDaily = Boolean(player && player.dailyPackClaimedDate !== todayUtc);
  const canClaimStarter = Boolean(player && !player.starterClaimed);
  const rankTier = getRankTier(player?.rating ?? 1000);

  const showcaseCards = useMemo(() => {
    const ids = ['AC-059', 'AC-119', 'AC-179', 'AC-239', 'AC-300'];
    return ids.map((id) => catalogue.find((c) => c.id === id)).filter(Boolean);
  }, [catalogue]);

  const dimProgress = useMemo(() => {
    return DIMENSIONS.map((d) => {
      const dimCards = catalogue.filter((c) => c.dimension === d.id);
      const owned = dimCards.filter((c) => (ownedCountByCardId.get(c.id) ?? 0) > 0).length;
      return { ...d, total: dimCards.length, owned };
    });
  }, [catalogue, ownedCountByCardId]);

  const handleQuickClaim = async (kind: 'starter' | 'daily') => {
    if (!user?.uid) {
      openAuthModal();
      return;
    }
    setClaiming(kind);
    setClaimMsg(null);
    try {
      const res = await openAquaPack({
        uid: user.uid,
        packType: kind === 'starter' ? 'starter_pack' : 'standard_booster',
        isDailyFree: kind === 'daily',
      });
      cardAudio.playRareReveal(res.cards.some((c) => c.edition !== 'standard'));
      await refreshPlayerState();
      setClaimMsg(`Opened ${res.packName} — received ${res.cards.length} cards!`);
      navigate('/cards/packs', { state: { lastPackResult: res } });
    } catch (err) {
      setClaimMsg(err instanceof Error ? err.message : 'Unable to claim pack right now.');
    } finally {
      setClaiming(null);
    }
  };

  const inspectCard = inspectCardId ? catalogue.find((c) => c.id === inspectCardId) ?? null : null;

  return (
    <AquaCardsLayout>
      {/* Hero Rift Banner */}
      <section className="relative rounded-2xl overflow-hidden bg-[#071120] border border-cyan-500/25 shadow-xl">
        <img
          src={AQUA_CARDS_BRAND.heroImage}
          alt="Aqua Cards — The First Rift"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071120] via-[#071120]/80 to-[#071120]/30" />

        <div className="relative z-10 p-6 sm:p-10 max-w-2xl space-y-4 text-slate-100">
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-cyan-300">
            {AQUA_CARDS_BRAND.ipOwner} · {AQUA_CARDS_BRAND.seriesName}
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight leading-[1.08] text-white">
            {AQUA_CARDS_BRAND.tagline}
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Collect 300 original digital cards across five converging anime dimensions. Build
            40-card tactical decks, battle in Aqua Combat, trade securely with the community, and
            climb the ranked tiers.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {!user ? (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-sm transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Sign In to Begin
              </button>
            ) : canClaimStarter ? (
              <button
                type="button"
                disabled={claiming !== null}
                onClick={() => void handleQuickClaim('starter')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#071120] font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                <PackageOpen className="w-4 h-4" />
                {claiming === 'starter' ? 'Opening Starter...' : 'Claim Free Starter Pack (12)'}
              </button>
            ) : (
              <Link
                to="/cards/arena"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-sm transition-colors"
              >
                <Swords className="w-4 h-4" />
                Enter Battle Arena
              </Link>
            )}

            {user && canClaimDaily && (
              <button
                type="button"
                disabled={claiming !== null}
                onClick={() => void handleQuickClaim('daily')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-amber-300/60 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                <Gem className="w-4 h-4" />
                {claiming === 'daily' ? 'Claiming...' : 'Claim Daily Pack'}
              </button>
            )}

            <Link
              to="/cards/library"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-500/50 bg-[#071120]/60 hover:border-cyan-400/60 text-slate-100 font-medium text-sm transition-colors"
            >
              <BookOpen className="w-4 h-4" />
              Browse 300 Cards
            </Link>
          </div>

          {claimMsg && (
            <p className="text-xs text-amber-200 font-medium pt-1">{claimMsg}</p>
          )}
        </div>
      </section>

      {/* Player live telemetry strip (only real user records) */}
      {player && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Link
            to="/cards/collection"
            className="rounded-xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 hover:border-cyan-400/60 transition-colors"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-cyan-500" /> Collection
            </div>
            <div className="text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
              {uniqueOwnedCount} <span className="text-sm font-normal text-slate-500">/ 300</span>
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
              {ownedCards.length} total digital copies
            </div>
          </Link>

          <Link
            to="/cards/shop"
            className="rounded-xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 hover:border-amber-400/60 transition-colors"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Gem className="w-3.5 h-3.5 text-amber-500" /> Aqua Shards
            </div>
            <div className="text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
              {player.shards.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Earned in-game currency</div>
          </Link>

          <Link
            to="/cards/rankings"
            className="rounded-xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 hover:border-cyan-400/60 transition-colors"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-sky-500" /> Rank Tier
            </div>
            <div className={`text-xl font-display font-bold mt-1 ${rankTier.colorClass}`}>
              {rankTier.name}
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              {player.rating} rating · {player.wins}W-{player.losses}L
            </div>
          </Link>

          <Link
            to="/cards/decks"
            className="rounded-xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 hover:border-cyan-400/60 transition-colors"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-indigo-400" /> Level & Progress
            </div>
            <div className="text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
              Lv. {player.level}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
              {player.xp} XP · Story Stage {player.storyStage}/5
            </div>
          </Link>
        </section>
      )}

      {/* Five Dimensions Portal Grid */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="font-display font-bold text-xl text-slate-900 dark:text-white">
              Five Converging Dimensions
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              60 unique original cards per realm across Series 001.
            </p>
          </div>
          <Link
            to="/cards/library"
            className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 inline-flex items-center gap-1 hover:underline"
          >
            Full Library <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {dimProgress.map((dim) => (
            <Link
              key={dim.id}
              to={`/cards/library?dimension=${dim.id}`}
              className="group relative rounded-xl overflow-hidden aspect-[3/4] bg-[#071120] border border-slate-800 hover:border-cyan-400/70 transition-all"
            >
              <img
                src={dim.image}
                alt={dim.name}
                loading="lazy"
                className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#071120] via-[#071120]/35 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-3 text-slate-100">
                <div className={`text-[10px] font-mono uppercase tracking-wider ${dim.textClass}`}>
                  AC-{String(dim.rangeStart).padStart(3, '0')} – AC-{String(dim.rangeEnd).padStart(3, '0')}
                </div>
                <h3 className="font-display font-bold text-base leading-tight text-white mt-0.5">
                  {dim.name}
                </h3>
                <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">{dim.styleTag}</p>
                {player && (
                  <div className="mt-2 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all"
                      style={{ width: `${Math.round((dim.owned / Math.max(1, dim.total)) * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Mythic Rare Apex Entities */}
      <section className="space-y-3">
        <div>
          <h2 className="font-display font-bold text-xl text-slate-900 dark:text-white">
            Apex Rifts — Series 001 Spotlights
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Higher rarity widens tactical mechanics without breaking balanced Aqua Charge cost scaling.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {showcaseCards.map((card) =>
            card ? (
              <CardFrame
                key={card.id}
                card={card}
                edition="gold_frame"
                ownedCount={player ? ownedCountByCardId.get(card.id) ?? 0 : undefined}
                onClick={() => setInspectCardId(card.id)}
              />
            ) : null
          )}
        </div>
      </section>

      {/* Original Mechanics Glossary */}
      <section className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
        <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white mb-3">
          Aqua Combat Signature Mechanics
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MECHANICS_GLOSSARY.map((m) => (
            <div key={m.tag} className="space-y-1">
              <div className="text-sm font-semibold text-cyan-600 dark:text-cyan-300">{m.tag}</div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {m.summary}
              </p>
            </div>
          ))}
        </div>
      </section>

      <CardDetailModal
        card={inspectCard}
        ownedInstances={inspectCard ? ownedCards.filter((i) => i.cardId === inspectCard.id) : []}
        isFavourite={Boolean(inspectCard && player?.favouriteCardIds?.includes(inspectCard.id))}
        onClose={() => setInspectCardId(null)}
        onSelectCardId={setInspectCardId}
      />
    </AquaCardsLayout>
  );
};
