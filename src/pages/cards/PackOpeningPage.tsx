import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { Eye, Layers, Sparkles } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { CardFrame } from '../../components/aquaCards/CardFrame';
import { CardDetailModal } from '../../components/aquaCards/CardDetailModal';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { listPackHistory, type PackOpenResult } from '../../lib/aquaCardsDb';
import { cardAudio } from '../../lib/cardAudio';
import { RARITY_MAP } from '../../shared/aquaCards/constants';
import type { PackHistoryEntry } from '../../shared/aquaCards/types';

export const PackOpeningPage: React.FC = () => {
  const location = useLocation();
  const { firebaseUser: user } = useAuth();
  const { catalogue, ownedCards } = useAquaCards();
  const initialResult = (location.state as { lastPackResult?: PackOpenResult } | null)?.lastPackResult ?? null;

  const [packResult, setPackResult] = useState<PackOpenResult | null>(initialResult);
  const [revealedCount, setRevealedCount] = useState(0);
  const [history, setHistory] = useState<PackHistoryEntry[]>([]);
  const [inspectCardId, setInspectCardId] = useState<string | null>(null);

  useEffect(() => {
    if (initialResult) {
      setPackResult(initialResult);
      setRevealedCount(0);
    }
  }, [initialResult]);

  useEffect(() => {
    if (!user?.uid) return;
    void listPackHistory(user.uid, 20).then(setHistory).catch(() => {});
  }, [user?.uid, packResult]);

  const revealNext = () => {
    if (!packResult || revealedCount >= packResult.cards.length) return;
    const nextInst = packResult.cards[revealedCount];
    const def = catalogue.find((c) => c.id === nextInst.cardId);
    const rank = def ? RARITY_MAP[def.rarity].rank : 1;
    if (rank >= 6) cardAudio.playRareReveal(rank === 7);
    else if (rank >= 4) cardAudio.playRareReveal(false);
    else cardAudio.playCardFlip();
    setRevealedCount((n) => n + 1);
  };

  const revealAll = () => {
    if (!packResult) return;
    cardAudio.playRareReveal(true);
    setRevealedCount(packResult.cards.length);
  };

  const inspectCard = inspectCardId ? catalogue.find((c) => c.id === inspectCardId) ?? null : null;

  return (
    <AquaCardsLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Pack Opening Chamber
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Reveal your newly opened cards one by one or flip the full pack at once.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/cards/shop"
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-xs"
            >
              Visit Card Shop
            </Link>
            <Link
              to="/cards/collection"
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Layers className="w-3.5 h-3.5" />
              Collection
            </Link>
          </div>
        </div>

        {packResult ? (
          <section className="rounded-2xl p-6 bg-[#071120] border border-cyan-500/30 text-slate-100 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-cyan-300">
                  {packResult.packName}
                </p>
                <h2 className="font-display font-bold text-xl text-white">
                  {revealedCount} / {packResult.cards.length} Cards Revealed
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {revealedCount < packResult.cards.length && (
                  <>
                    <button
                      type="button"
                      onClick={revealNext}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-xs cursor-pointer"
                    >
                      Reveal Next Card
                    </button>
                    <button
                      type="button"
                      onClick={revealAll}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300/60 text-amber-200 font-semibold text-xs cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Reveal All
                    </button>
                  </>
                )}
              </div>
            </div>

            {packResult.unlockedAchievements.length > 0 && (
              <div className="rounded-xl p-3 bg-amber-400/15 border border-amber-300/40 text-xs text-amber-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                Achievement unlocked during this opening! Bonus Aqua Shards added to your account.
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {packResult.cards.map((inst, idx) => {
                const def = catalogue.find((c) => c.id === inst.cardId);
                if (!def) return null;
                const isRevealed = idx < revealedCount;

                if (!isRevealed) {
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      onClick={revealNext}
                      className="aspect-[3/4] min-h-[210px] rounded-xl border border-cyan-500/40 bg-gradient-to-br from-[#0e2744] via-[#0a192f] to-[#071120] flex flex-col items-center justify-center gap-2 hover:border-amber-300/80 transition-colors cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-lg border border-cyan-400/50 rotate-45 flex items-center justify-center">
                        <Sparkles className="w-5 h-5 -rotate-45 text-cyan-300" />
                      </div>
                      <span className="text-[11px] font-mono text-cyan-300">Tap to Reveal</span>
                    </button>
                  );
                }

                return (
                  <motion.div
                    key={inst.id}
                    initial={{ opacity: 0, scale: 0.9, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{ duration: 0.28 }}
                  >
                    <CardFrame
                      card={def}
                      edition={inst.edition}
                      onClick={() => setInspectCardId(def.id)}
                    />
                  </motion.div>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-display font-bold text-lg">No Active Pack to Reveal</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Head to the Card Shop or claim your free Daily / Starter Pack to launch an animated opening here.
            </p>
            <Link
              to="/cards/shop"
              className="inline-flex px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-sm"
            >
              Open a Pack
            </Link>
          </div>
        )}

        {/* History ledger */}
        {history.length > 0 && (
          <section className="rounded-2xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800">
            <h2 className="font-display font-bold text-sm mb-3">Pack Opening History</h2>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {history.map((entry) => (
                <div key={entry.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold">{entry.packName}</span>
                    <span className="text-slate-500 ml-2 font-mono tabular-nums">
                      · {entry.receivedCardIds?.length ?? 0} cards
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-amber-500">
                    {entry.costShards === 0 ? 'FREE' : `${entry.costShards} Shards`}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <CardDetailModal
        card={inspectCard}
        ownedInstances={inspectCard ? ownedCards.filter((i) => i.cardId === inspectCard.id) : []}
        onClose={() => setInspectCardId(null)}
        onSelectCardId={setInspectCardId}
      />
    </AquaCardsLayout>
  );
};
