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

  return (
    <div className="space-y-5">
      {/* Compact game ecosystem header & all 13 internal nav links */}
      <div className="rounded-2xl overflow-hidden bg-[#071120] border border-cyan-500/25 text-slate-100 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800/80 bg-gradient-to-r from-[#071120] via-[#0b1e38] to-[#071120]">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display font-bold text-base sm:text-lg tracking-tight text-white whitespace-nowrap">
              {AQUA_CARDS_BRAND.gameName}
            </span>
            <span className="hidden sm:inline text-xs text-cyan-300/85 truncate">
              {AQUA_CARDS_BRAND.seriesName}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums shrink-0">
            {player && (
              <>
                <span className="flex items-center gap-1 text-amber-200 whitespace-nowrap" title="Aqua Shards (in-game currency)">
                  <Gem className="w-3.5 h-3.5" />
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
                  `whitespace-nowrap px-2 py-1 rounded-md border text-[11px] font-sans font-semibold transition-colors ${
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
              className="p-1.5 rounded-md border border-slate-700 text-slate-300 hover:text-cyan-300 transition-colors"
              aria-label={muted ? 'Unmute game sound effects' : 'Mute game sound effects'}
              title={muted ? 'Sound off' : 'Sound on'}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Scrollable horizontal nav bar covering all 13 sections cleanly */}
        <nav
          aria-label="Aqua Cards sections"
          className="flex items-center gap-1 overflow-x-auto px-2 py-2 scrollbar-none"
        >
          {AQUA_CARDS_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent'
                  }`
                }
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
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
