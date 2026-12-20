import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gem, Info, PackageOpen } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { openAquaPack } from '../../lib/aquaCardsDb';
import { cardAudio } from '../../lib/cardAudio';
import { DIMENSIONS, PACK_DEFINITIONS, RARITY_MAP } from '../../shared/aquaCards/constants';
import type { DimensionId, PackDefinition } from '../../shared/aquaCards/types';

export const CardShopPage: React.FC = () => {
  const navigate = useNavigate();
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { player, refreshPlayerState } = useAquaCards();
  const [selectedDim, setSelectedDim] = useState<DimensionId>('celestia');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [oddsPack, setOddsPack] = useState<PackDefinition | null>(null);
  const [error, setError] = useState<string | null>(null);

  const todayUtc = new Date().toISOString().slice(0, 10);
  const canClaimDaily = Boolean(player && player.dailyPackClaimedDate !== todayUtc);

  const handleOpenPack = async (pack: PackDefinition, isDailyFree = false) => {
    if (!user?.uid) {
      openAuthModal();
      return;
    }
    setError(null);
    setOpeningId(isDailyFree ? 'daily' : pack.id);
    try {
      const res = await openAquaPack({
        uid: user.uid,
        packType: pack.id,
        dimensionLock: pack.dimensionLockAllowed ? selectedDim : undefined,
        isDailyFree,
      });
      cardAudio.playRareReveal(res.cards.some((c) => c.edition !== 'standard'));
      await refreshPlayerState();
      navigate('/cards/packs', { state: { lastPackResult: res } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open pack.');
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Aqua Card Shop
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              All odds are disclosed prior to opening. Packs use in-game earned Aqua Shards — real-money checkout is unavailable in this edition.
            </p>
          </div>
          {player && (
            <div className="flex items-center gap-2 text-sm font-mono tabular-nums text-amber-500 font-bold">
              <Gem className="w-4 h-4" />
              {player.shards.toLocaleString()} Shards
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}

        {/* Daily Free Reward Banner */}
        <div className="rounded-2xl p-5 bg-gradient-to-r from-[#0a192f] via-[#0e2744] to-[#0a192f] border border-amber-400/40 text-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-amber-300">
              Daily Free Reward
            </div>
            <h2 className="font-display font-bold text-lg text-white mt-0.5">
              Daily Rift Booster (10 Cards)
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Claim one complimentary Series 001 booster every UTC day to grow your collection for free.
            </p>
          </div>
          <button
            type="button"
            disabled={!canClaimDaily || openingId !== null}
            onClick={() =>
              void handleOpenPack(
                PACK_DEFINITIONS.find((p) => p.id === 'standard_booster')!,
                true
              )
            }
            className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#071120] font-semibold text-sm disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {!user
              ? 'Sign In to Claim'
              : openingId === 'daily'
                ? 'Opening...'
                : canClaimDaily
                  ? 'Claim Daily Pack'
                  : 'Claimed Today'}
          </button>
        </div>

        {/* All 6 Pack Products */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {PACK_DEFINITIONS.map((pack) => {
            const isStarterClaimed = pack.id === 'starter_pack' && Boolean(player?.starterClaimed);
            const canAfford = !player || player.shards >= pack.costShards;
            return (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 hover:border-cyan-400/60 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div
                        className="text-[11px] font-mono uppercase tracking-wider font-semibold"
                        style={{ color: pack.accentColor }}
                      >
                        {pack.tagline}
                      </div>
                      <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white mt-0.5">
                        {pack.name}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOddsPack(oddsPack?.id === pack.id ? null : pack)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-cyan-400 cursor-pointer"
                      aria-label={`View odds for ${pack.name}`}
                      title="Disclosed Drop Odds"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {pack.description}
                  </p>

                  <div className="text-xs font-mono tabular-nums space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Cards per pack</span>
                      <span className="font-semibold">{pack.cardCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Guaranteed</span>
                      <span className="text-cyan-600 dark:text-cyan-300 text-right">
                        {pack.guaranteedText}
                      </span>
                    </div>
                  </div>

                  {pack.dimensionLockAllowed && (
                    <div className="pt-1">
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Choose Dimension Focus:
                      </label>
                      <select
                        value={selectedDim}
                        onChange={(e) => setSelectedDim(e.target.value as DimensionId)}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
                      >
                        {DIMENSIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {oddsPack?.id === pack.id && (
                    <div className="rounded-xl p-3 bg-slate-50 dark:bg-[#071120] border border-slate-200 dark:border-slate-800 text-[11px] font-mono tabular-nums space-y-1">
                      <div className="font-sans font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Disclosed Rarity Odds
                      </div>
                      {pack.odds.map((o) => (
                        <div key={o.rarity} className="flex justify-between">
                          <span className={RARITY_MAP[o.rarity].textClass}>{o.label}</span>
                          <span>{o.chancePercent}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="font-mono tabular-nums font-bold text-sm flex items-center gap-1 text-amber-500">
                    {pack.costShards === 0 ? (
                      <span className="text-emerald-500">FREE</span>
                    ) : (
                      <>
                        <Gem className="w-3.5 h-3.5" />
                        {pack.costShards}
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={isStarterClaimed || openingId !== null || (!isStarterClaimed && !canAfford)}
                    onClick={() => void handleOpenPack(pack)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-xs disabled:opacity-45 cursor-pointer"
                  >
                    <PackageOpen className="w-3.5 h-3.5" />
                    {isStarterClaimed
                      ? 'Claimed'
                      : openingId === pack.id
                        ? 'Opening...'
                        : 'Open Pack'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AquaCardsLayout>
  );
};
