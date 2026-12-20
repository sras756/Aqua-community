import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ArrowRightLeft,
  BookOpen,
  Compass,
  Gem,
  Layers,
  Newspaper,
  PackageOpen,
  Shield,
  ShoppingBag,
  Store,
  Swords,
  Trophy,
  UserCircle2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { cardAudio } from '../../lib/cardAudio';
import { AQUA_CARDS_BRAND } from '../../shared/aquaCards/constants';

const AQUA_CARDS_NAV = [
  { to: '/cards', label: 'Home', icon: Compass, end: true },
  { to: '/cards/collection', label: 'Collection', icon: Layers },
  { to: '/cards/library', label: 'Library', icon: BookOpen },
  { to: '/cards/shop', label: 'Shop', icon: ShoppingBag },
  { to: '/cards/packs', label: 'Packs', icon: PackageOpen },
  { to: '/cards/decks', label: 'Decks', icon: Shield },
  { to: '/cards/arena', label: 'Arena', icon: Swords },
  { to: '/cards/rankings', label: 'Rankings', icon: Trophy },
  { to: '/cards/trading', label: 'Trading', icon: ArrowRightLeft },
  { to: '/cards/tournaments', label: 'Tournaments', icon: Trophy },
  { to: '/cards/marketplace', label: 'Market', icon: Store },
  { to: '/cards/news', label: 'News', icon: Newspaper },
  { to: '/cards/profile', label: 'My Profile', icon: UserCircle2 },
];

export const AquaCardsLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { player, uniqueOwnedCount, error, isAdmin } = useAquaCards();
  const [muted, setMuted] = useState(() => cardAudio.isMuted());

  const todayUtc = new Date().toISOString().slice(0, 10);
  const hasPackReady = Boolean(
    player && (!player.starterClaimed || player.dailyPackClaimedDate !== todayUtc),
  );

  return (
    <div className="aqua-page-enter space-y-5">
      {/* Compact game ecosystem header & all 13 internal nav links */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-[#071120] text-slate-100 shadow-sm dark:border-cyan-500/25">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-gradient-to-r from-[#071120] via-[#0b1e38] to-[#071120] px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap sm:text-lg">
              {AQUA_CARDS_BRAND.gameName}
            </span>
            <span className="hidden truncate text-xs text-cyan-300/85 sm:inline">
              {AQUA_CARDS_BRAND.seriesName}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-3 font-mono text-xs tabular-nums">
            {player && (
              <>
                <span className="flex items-center gap-1 text-amber-200 whitespace-nowrap" title="Aqua Shards (in-game currency)">
                  <Gem className="h-3.5 w-3.5" />
                  {player.shards.toLocaleString()}
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-cyan-300 whitespace-nowrap">
                  {uniqueOwnedCount}/{AQUA_CARDS_BRAND.totalCards}
                </span>
              </>
            )}
            {isAdmin && (
              <NavLink
                to="/cards/admin"
                className={({ isActive }) =>
                  `rounded-md border px-2 py-1 font-sans text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                      : 'border-slate-700 text-slate-300 hover:text-white'
                  }`
                }
              >
                Studio CMS
              </NavLink>
            )}
            <button
              type="button"
              onClick={() => setMuted(cardAudio.toggleMute())}
              className="rounded-md border border-slate-700 p-1.5 text-slate-300 transition-colors hover:text-cyan-300"
              aria-label={muted ? 'Unmute game sound effects' : 'Mute game sound effects'}
              title={muted ? 'Sound off' : 'Sound on'}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Scrollable horizontal nav bar covering all 13 sections cleanly */}
        <nav
          aria-label="Aqua Cards sections"
          className="scrollbar-none flex items-center gap-1 overflow-x-auto px-2 py-2"
        >
          {AQUA_CARDS_NAV.map((item) => {
            const Icon = item.icon;
            const showPackReady = item.to === '/cards/packs' && hasPackReady;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200'
                      : 'border-transparent text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
                {showPackReady && (
                  <span className="ml-0.5 font-mono text-[10px] font-semibold text-amber-300">
                    (Free)
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {children}
    </div>
  );
};
