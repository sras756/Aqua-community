import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Gem, PackageOpen, Swords } from 'lucide-react';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { AQUA_CARDS_BRAND, getRankTier } from '../../shared/aquaCards/constants';
import { AquaCardsIcon } from '../aquaCards/AquaCardsIcon';

export function HomeAquaCardsWidget() {
  const { profile } = useAuth();
  const { player, uniqueOwnedCount } = useAquaCards();

  const todayUtc = new Date().toISOString().slice(0, 10);
  const canClaimStarter = Boolean(player && !player.starterClaimed);
  const canClaimDaily = Boolean(player && player.dailyPackClaimedDate !== todayUtc);
  const hasPackReady = canClaimStarter || canClaimDaily;
  const pct = Math.min(100, Math.round((uniqueOwnedCount / AQUA_CARDS_BRAND.totalCards) * 100));
  const rankTier = getRankTier(player?.rating ?? 1000);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]">
      <div className="relative h-20 overflow-hidden bg-[#071120]">
        <img
          src={AQUA_CARDS_BRAND.heroImage}
          alt="Aqua Cards — The First Rift"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#071120]/95 via-[#071120]/45 to-transparent" />
        <div className="absolute inset-x-3.5 bottom-2.5 flex items-center justify-between gap-2 text-white">
          <div className="flex min-w-0 items-center gap-2">
            <AquaCardsIcon className="h-4 w-4 shrink-0 text-cyan-300" />
            <span className="truncate text-sm font-semibold tracking-tight">Aqua Cards</span>
          </div>
          <span className="text-[11px] font-medium text-cyan-200 whitespace-nowrap shrink-0">
            Series 001
          </span>
        </div>
      </div>

      <div className="space-y-3 p-3.5">
        {profile && player ? (
          <>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                Collection{' '}
                <strong className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {uniqueOwnedCount}/{AQUA_CARDS_BRAND.totalCards}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                <Gem className="h-3.5 w-3.5" />
                {player.shards.toLocaleString()}
              </span>
            </div>

            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-600 transition-all duration-300 dark:bg-cyan-400"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Rank: <span className={`font-medium ${rankTier.colorClass}`}>{rankTier.name}</span>
              </span>
              <span className="font-mono tabular-nums">
                {player.wins}W-{player.losses}L
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <Link
                to={hasPackReady ? '/cards/packs' : '/cards/arena'}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-sky-700 whitespace-nowrap dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                {hasPackReady ? (
                  <>
                    <PackageOpen className="h-3.5 w-3.5" />
                    <span>{canClaimStarter ? 'Starter Pack' : 'Daily Pack'}</span>
                  </>
                ) : (
                  <>
                    <Swords className="h-3.5 w-3.5" />
                    <span>Arena</span>
                  </>
                )}
              </Link>
              <Link
                to="/cards/library"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Card Library
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Collect 300 original cards across five anime dimensions, build 40-card decks, and battle in Aqua Combat.
            </p>
            <Link
              to="/cards"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              <span>Open Aqua Cards</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
