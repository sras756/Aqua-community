import React, { useEffect, useState } from 'react';
import {
  Flame,
  Heart,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { listPlayerMatches, recordCompletedMatch } from '../../lib/aquaCardsDb';
import { cardAudio } from '../../lib/cardAudio';
import {
  endPlayerTurnAndRunAI,
  initBattle,
  performAttack,
  playCardFromHand,
  triggerUnitMechanic,
} from '../../shared/aquaCards/battleEngine';
import {
  DIMENSION_MAP,
  GAME_RULES,
  PLAYABLE_UNIT_CATEGORIES,
  STORY_STAGES,
} from '../../shared/aquaCards/constants';
import { buildLegalAutoDeck } from '../../shared/aquaCards/deckValidator';
import type {
  BattleCardInstance,
  BattleMode,
  BattleState,
  MatchRecord,
} from '../../shared/aquaCards/types';

export const BattleArenaPage: React.FC = () => {
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { player, decks, catalogue, refreshPlayerState } = useAquaCards();
  const [selectedMode, setSelectedMode] = useState<BattleMode>('training');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('auto');
  const [storyStage, setStoryStage] = useState<number>(1);
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [selectedAttacker, setSelectedAttacker] = useState<string | null>(null);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [rewardNotice, setRewardNotice] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState(false);

  useEffect(() => {
    if (!user?.uid) return;
    void listPlayerMatches(user.uid, 12).then(setMatches).catch(() => {});
  }, [user?.uid, savedResult]);

  useEffect(() => {
    if (!battle || battle.phase !== 'finished' || savedResult) return;
    if (battle.winner === 'player') cardAudio.playVictory();
    else cardAudio.playDefeat();
    setSavedResult(true);

    if (user?.uid && player) {
      void recordCompletedMatch({
        mode: battle.mode,
        playerUid: user.uid,
        playerName: player.displayName || player.username,
        opponentName: battle.opponent.name,
        won: battle.winner === 'player',
        draw: battle.winner === 'draw',
        playerVp: battle.player.vp,
        opponentVp: battle.opponent.vp,
        turns: battle.turn,
        storyStage: battle.storyStage,
        logSummary: battle.log
          .slice(-6)
          .map((l) => `T${l.turn}: ${l.text}`)
          .join(' | '),
      })
        .then(async (res) => {
          setRewardNotice(
            `Match recorded! +${res.shardsEarned} Aqua Shards · +${res.xpEarned} XP${
              res.ratingDelta !== 0 ? ` · Rating ${res.ratingDelta > 0 ? '+' : ''}${res.ratingDelta}` : ''
            }`
          );
          await refreshPlayerState();
        })
        .catch(() => {});
    }
  }, [battle, savedResult, user?.uid, player, refreshPlayerState]);

  const startMatch = () => {
    if (selectedMode === 'ranked' && !user) {
      openAuthModal();
      return;
    }
    const chosenDeck = decks.find((d) => d.id === selectedDeckId && d.isLegal);
    const playerDeckIds = chosenDeck ? chosenDeck.cardIds : buildLegalAutoDeck(undefined, 'celestia');
    const next = initBattle({
      mode: selectedMode,
      playerName: player?.displayName || player?.username || 'You',
      playerDeckIds,
      storyStage: selectedMode === 'story' ? storyStage : undefined,
    });
    setBattle(next);
    setSelectedAttacker(null);
    setSavedResult(false);
    setRewardNotice(null);
    cardAudio.playDeploy();
  };

  const handlePlayHand = (card: BattleCardInstance) => {
    if (!battle || battle.phase === 'finished') return;
    const zone = PLAYABLE_UNIT_CATEGORIES.has(card.category)
      ? battle.player.frontline.some((s) => s === null)
        ? 'frontline'
        : 'reserve'
      : 'frontline';
    setBattle(playCardFromHand(battle, 'player', card.uid, zone));
    cardAudio.playDeploy();
  };

  const handleAttack = (attackerUid: string, targetUid?: string) => {
    if (!battle || battle.phase === 'finished') return;
    setBattle(performAttack(battle, 'player', attackerUid, targetUid));
    setSelectedAttacker(null);
    cardAudio.playAttack();
  };

  const handleMechanic = (
    unitUid: string,
    action: 'awaken' | 'dimension_shift' | 'soul_link' | 'echo_return' | 'ultimate'
  ) => {
    if (!battle || battle.phase === 'finished') return;
    setBattle(triggerUnitMechanic(battle, 'player', unitUid, action));
    cardAudio.playRareReveal(action === 'ultimate');
  };

  const handleEndTurn = () => {
    if (!battle || battle.phase === 'finished') return;
    setBattle(endPlayerTurnAndRunAI(battle));
    setSelectedAttacker(null);
    cardAudio.playCardFlip();
  };

  const territoryDef = battle?.territoryCardId
    ? catalogue.find((c) => c.id === battle.territoryCardId)
    : undefined;

  return (
    <AquaCardsLayout>
      {!battle ? (
        <div className="space-y-6">
          <div className="rounded-2xl p-6 bg-[#071120] border border-cyan-500/30 text-slate-100 space-y-5">
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                Aqua Combat Engine
              </p>
              <h1 className="font-display font-bold text-2xl sm:text-3xl text-white mt-0.5">
                Battle Arena
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                Deploy up to 3 frontline + 3 reserve units, build Aqua Charge up to 10, trigger
                Awakening & Rift Break, and race to 5 Victory Points.
              </p>
            </div>

            {/* Modes */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  { id: 'training', label: 'Training vs AI', desc: 'Practice with any deck' },
                  { id: 'story', label: 'Story Rift Trials', desc: '5 dimensional bosses' },
                  { id: 'casual', label: 'Casual Match', desc: 'Earn shards & XP' },
                  { id: 'ranked', label: 'Ranked Arena', desc: 'Climb 7 rank tiers' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMode(m.id)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    selectedMode === m.id
                      ? 'bg-cyan-500/20 border-cyan-400 text-white'
                      : 'bg-[#0a192f] border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="font-display font-bold text-sm">{m.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>

            {selectedMode === 'story' && (
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {STORY_STAGES.map((st) => (
                  <button
                    key={st.stage}
                    type="button"
                    onClick={() => setStoryStage(st.stage)}
                    className={`p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                      storyStage === st.stage
                        ? 'bg-amber-400/15 border-amber-300 text-amber-100'
                        : 'bg-[#0a192f] border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="font-mono text-[10px] text-amber-300">
                      Stage {st.stage} · {st.difficulty}
                    </div>
                    <div className="font-semibold mt-0.5">{st.title}</div>
                    <div className="text-[10px] text-slate-400">{st.opponentName}</div>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedDeckId}
                onChange={(e) => setSelectedDeckId(e.target.value)}
                className="px-3 py-2.5 rounded-xl text-sm bg-[#0a192f] border border-slate-700 text-white"
              >
                <option value="auto">Balanced Auto-Deck (Celestia Mix · 40)</option>
                {decks
                  .filter((d) => d.isLegal)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} (Legal 40)
                    </option>
                  ))}
              </select>

              <button
                type="button"
                onClick={startMatch}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-bold text-sm cursor-pointer"
              >
                <Swords className="w-4 h-4" />
                Launch Aqua Combat
              </button>
            </div>

            <p className="text-[11px] text-slate-400">
              Note: Live head-to-head Friend Challenges, Draft Pods, and real-time Ranked queues require dedicated multiplayer matchmaking sync. Training, Story Trials, Casual, and Ranked AI Ladder matches save live results, ratings, and Aqua Shards directly to your profile.
            </p>
          </div>

          {matches.length > 0 && (
            <section className="rounded-2xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
              <h2 className="font-display font-bold text-sm mb-3">Recent Battle History</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {matches.map((m) => (
                  <div key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span
                        className={`font-semibold mr-2 ${
                          m.winnerUid === user?.uid
                            ? 'text-emerald-500'
                            : m.winnerUid === 'draw'
                              ? 'text-amber-500'
                              : 'text-rose-500'
                        }`}
                      >
                        {m.winnerUid === user?.uid ? 'WIN' : m.winnerUid === 'draw' ? 'DRAW' : 'LOSS'}
                      </span>
                      <span className="font-medium">vs {m.player2Name}</span>
                      <span className="text-slate-500 ml-2">
                        · {m.mode} · {m.turns} turns
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-slate-500">
                      VP {m.p1Vp}-{m.p2Vp} · +{m.shardsEarned} Shards
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* ACTIVE BATTLE BOARD */
        <div className="rounded-2xl overflow-hidden bg-[#060f1e] border border-cyan-500/30 text-slate-100 p-3 sm:p-5 space-y-4">
          {/* Top HUD */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-4 font-mono tabular-nums text-xs">
              <span className="text-rose-300 font-bold">
                {battle.opponent.name} · VP {battle.opponent.vp}/{GAME_RULES.victoryPointsToWin}
              </span>
              <span className="text-slate-500">Deck {battle.opponent.deckIds.length}</span>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-cyan-300 font-semibold">Turn {battle.turn}</span>
              <button
                type="button"
                onClick={() => setBattle(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Leave
              </button>
            </div>
          </div>

          {/* Opponent Frontline */}
          <div className="grid grid-cols-3 gap-2">
            {battle.opponent.frontline.map((unit, idx) => (
              <div
                key={`of-${idx}`}
                onClick={() => {
                  if (selectedAttacker && unit) handleAttack(selectedAttacker, unit.uid);
                }}
                className={`min-h-[96px] rounded-xl p-2.5 border transition-all ${
                  unit
                    ? selectedAttacker
                      ? 'bg-rose-950/50 border-rose-400 cursor-pointer hover:scale-[1.02]'
                      : 'bg-[#0b1b33] border-slate-700'
                    : 'bg-[#071120]/60 border-dashed border-slate-800 flex items-center justify-center text-[11px] text-slate-600'
                }`}
              >
                {unit ? (
                  <div className="space-y-1">
                    <div className="text-xs font-display font-bold text-white truncate">
                      {unit.name}
                      {unit.awakened ? ' ★' : ''}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      <span className={DIMENSION_MAP[unit.dimension].textClass}>
                        {DIMENSION_MAP[unit.dimension].shortName}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-rose-400"
                        style={{ width: `${Math.max(0, Math.round((unit.hp / Math.max(1, unit.maxHp)) * 100))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums pt-0.5">
                      <span className="text-emerald-300 flex items-center gap-0.5">
                        <Heart className="w-2.5 h-2.5" /> {unit.hp}
                      </span>
                      <span className="text-rose-300 flex items-center gap-0.5">
                        <Swords className="w-2.5 h-2.5" /> {unit.atk}
                      </span>
                      <span className="text-sky-300 flex items-center gap-0.5">
                        <Shield className="w-2.5 h-2.5" /> {unit.shield > 0 ? `+${unit.shield}` : unit.def}
                      </span>
                    </div>
                  </div>
                ) : (
                  `Enemy Slot ${idx + 1}`
                )}
              </div>
            ))}
          </div>

          {/* Center Rift Field */}
          <div className="rounded-xl px-4 py-2 bg-gradient-to-r from-[#071120] via-cyan-950/40 to-[#071120] border border-cyan-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono text-cyan-300">
              {territoryDef
                ? `Active Territory: ${territoryDef.name} (${DIMENSION_MAP[territoryDef.dimension].shortName} +12 ATK / +8 DEF)`
                : 'Neutral Rift Zone — Play a Territory card to claim realm bonus'}
            </span>
            {battle.opponent.frontline.every((u) => u === null) && selectedAttacker && (
              <button
                type="button"
                onClick={() => handleAttack(selectedAttacker)}
                className="px-3 py-1 rounded-lg bg-amber-400 text-[#071120] font-bold cursor-pointer"
              >
                Direct Rift Strike (+1 VP)
              </button>
            )}
          </div>

          {/* Player Frontline */}
          <div className="grid grid-cols-3 gap-2">
            {battle.player.frontline.map((unit, idx) => (
              <div
                key={`pf-${idx}`}
                className={`min-h-[120px] rounded-xl p-2.5 border ${
                  unit
                    ? selectedAttacker === unit.uid
                      ? 'bg-cyan-950/60 border-cyan-300 ring-1 ring-cyan-300'
                      : 'bg-[#0b1b33] border-cyan-500/40'
                    : 'bg-[#071120]/60 border-dashed border-slate-800 flex items-center justify-center text-[11px] text-slate-600'
                }`}
              >
                {unit ? (
                  <div className="space-y-1.5">
                    <div className="text-xs font-display font-bold text-white truncate">
                      {unit.name}
                      {unit.awakened ? ' ★' : ''}
                    </div>
                    <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400"
                        style={{ width: `${Math.max(0, Math.round((unit.hp / Math.max(1, unit.maxHp)) * 100))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="text-emerald-300">{unit.hp}/{unit.maxHp}</span>
                      <span className="text-rose-300">ATK {unit.atk}</span>
                      <span className="text-sky-300">
                        {unit.shield > 0 ? `SHD ${unit.shield}` : `DEF ${unit.def}`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      <button
                        type="button"
                        disabled={unit.hasAttacked || battle.phase === 'finished'}
                        onClick={() => {
                          if (battle.opponent.frontline.some((u) => u !== null)) {
                            setSelectedAttacker(unit.uid);
                          } else {
                            handleAttack(unit.uid);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-rose-500/80 hover:bg-rose-400 text-white text-[10px] font-semibold disabled:opacity-35 cursor-pointer"
                      >
                        {selectedAttacker === unit.uid ? 'Pick Target' : unit.hasAttacked ? 'Spent' : 'Attack'}
                      </button>
                      {!unit.awakened && (
                        <button
                          type="button"
                          disabled={battle.player.charge < 2 || battle.phase === 'finished'}
                          onClick={() => handleMechanic(unit.uid, 'awaken')}
                          className="px-1.5 py-0.5 rounded border border-amber-400/50 text-amber-200 text-[10px] disabled:opacity-30 cursor-pointer"
                        >
                          Awaken 2⚡
                        </button>
                      )}
                      {!unit.ultimateUsed && (
                        <button
                          type="button"
                          disabled={battle.player.charge < 4 || battle.phase === 'finished'}
                          onClick={() => handleMechanic(unit.uid, 'ultimate')}
                          className="px-1.5 py-0.5 rounded border border-cyan-400/50 text-cyan-200 text-[10px] disabled:opacity-30 cursor-pointer inline-flex items-center gap-0.5"
                        >
                          <Flame className="w-2.5 h-2.5" /> Ult 4⚡
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  `Frontline ${idx + 1}`
                )}
              </div>
            ))}
          </div>

          {/* Player Reserve strip */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-slate-500 font-mono">Reserve:</span>
            {battle.player.reserve.map((u, idx) => (
              <span
                key={`pr-${idx}`}
                className="px-2 py-1 rounded-lg bg-[#0b1b33] border border-slate-800 text-slate-300"
              >
                {u ? `${u.name} (${u.hp} HP)` : `Slot ${idx + 1} empty`}
              </span>
            ))}
          </div>

          {/* Player HUD & Hand */}
          <div className="pt-3 border-t border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4 font-mono tabular-nums text-xs">
                <span className="text-emerald-300 font-bold">
                  {battle.player.name} · VP {battle.player.vp}/{GAME_RULES.victoryPointsToWin}
                </span>
                <span className="text-cyan-300 flex items-center gap-1 font-bold">
                  <Zap className="w-3.5 h-3.5" />
                  {battle.player.charge}/{battle.player.maxCharge} Charge
                </span>
                <span className="text-slate-400">Deck {battle.player.deckIds.length}</span>
              </div>
              <div className="flex items-center gap-2">
                {battle.player.discardIds.length > 0 && (
                  <button
                    type="button"
                    disabled={battle.player.charge < 2 || battle.phase === 'finished'}
                    onClick={() => handleMechanic('', 'echo_return')}
                    className="px-2.5 py-1.5 rounded-lg border border-indigo-400/50 text-indigo-200 text-[11px] font-semibold disabled:opacity-35 cursor-pointer"
                  >
                    Echo Return (2⚡)
                  </button>
                )}
                <button
                  type="button"
                  disabled={battle.phase === 'finished'}
                  onClick={handleEndTurn}
                  className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-bold text-xs cursor-pointer disabled:opacity-40"
                >
                  End Turn
                </button>
              </div>
            </div>

            <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
              {battle.player.hand.map((card) => {
                const effCost = Math.min(card.cost, battle.player.maxCharge);
                const playable = battle.player.charge >= effCost && battle.phase !== 'finished';
                return (
                  <button
                    key={card.uid}
                    type="button"
                    disabled={!playable}
                    onClick={() => handlePlayHand(card)}
                    className={`shrink-0 w-36 rounded-xl p-2.5 border text-left transition-all ${
                      playable
                        ? 'bg-[#0c1e38] border-cyan-500/50 hover:border-amber-300 cursor-pointer'
                        : 'bg-[#081326] border-slate-800 opacity-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className={DIMENSION_MAP[card.dimension].textClass}>
                        {DIMENSION_MAP[card.dimension].shortName}
                      </span>
                      <span className="text-cyan-300 font-bold">{effCost}⚡</span>
                    </div>
                    <div className="font-display font-bold text-xs text-white truncate mt-0.5">
                      {card.name}
                    </div>
                    <div className="text-[10px] text-slate-400">{card.category}</div>
                    {card.maxHp > 0 && (
                      <div className="text-[10px] font-mono tabular-nums text-slate-300 mt-1">
                        HP {card.maxHp} · ATK {card.atk}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Match Finished Overlay Banner */}
          {battle.phase === 'finished' && (
            <div className="rounded-xl p-4 bg-gradient-to-r from-[#0a192f] via-cyan-950/60 to-[#0a192f] border border-amber-300/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Trophy className="w-6 h-6 text-amber-300" />
                <div>
                  <div className="font-display font-bold text-lg text-white">
                    {battle.winner === 'player'
                      ? 'Victory!'
                      : battle.winner === 'draw'
                        ? 'Match Drawn'
                        : 'Defeat'}
                  </div>
                  <div className="text-xs text-slate-300">{battle.winReason}</div>
                  {rewardNotice && (
                    <div className="text-xs text-amber-200 font-medium mt-1 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" /> {rewardNotice}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={startMatch}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#071120] font-bold text-xs cursor-pointer"
              >
                Play Again
              </button>
            </div>
          )}

          {/* Combat Log */}
          <div className="rounded-xl p-3 bg-[#050c18] border border-slate-800 max-h-36 overflow-y-auto text-[11px] font-mono space-y-1">
            {battle.log
              .slice()
              .reverse()
              .slice(0, 12)
              .map((entry, idx) => (
                <div key={idx} className="text-slate-300">
                  <span className="text-slate-500 mr-2">T{entry.turn}</span>
                  <span
                    className={
                      entry.actor === 'player'
                        ? 'text-cyan-300'
                        : entry.actor === 'opponent'
                          ? 'text-rose-300'
                          : 'text-amber-300'
                    }
                  >
                    {entry.text}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </AquaCardsLayout>
  );
};
