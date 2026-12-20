import React, { useMemo, useState } from 'react';
import { Copy, Plus, Save, Star, Trash2, Wand2 } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import { deleteDeck, saveDeck } from '../../lib/aquaCardsDb';
import {
  DIMENSIONS,
  DIMENSION_MAP,
  GAME_RULES,
  RARITY_MAP,
} from '../../shared/aquaCards/constants';
import { buildLegalAutoDeck, validateDeck } from '../../shared/aquaCards/deckValidator';
import type { DimensionId } from '../../shared/aquaCards/types';

export const DeckBuilderPage: React.FC = () => {
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { catalogue, decks, ownedCountByCardId, refreshDecks, refreshPlayerState } = useAquaCards();

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('New Rift Deck');
  const [cardIds, setCardIds] = useState<string[]>([]);
  const [isFav, setIsFav] = useState(false);
  const [dimFilter, setDimFilter] = useState<DimensionId | 'all'>('all');
  const [search, setSearch] = useState('');
  const [useOwnedOnly, setUseOwnedOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const validation = useMemo(() => validateDeck(cardIds), [cardIds]);

  const deckCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const cid of cardIds) map.set(cid, (map.get(cid) ?? 0) + 1);
    return map;
  }, [cardIds]);

  const pool = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogue
      .filter((c) => {
        if (dimFilter !== 'all' && c.dimension !== dimFilter) return false;
        if (useOwnedOnly && (ownedCountByCardId.get(c.id) ?? 0) === 0) return false;
        if (q) {
          return (
            c.name.toLowerCase().includes(q) ||
            c.id.toLowerCase().includes(q) ||
            c.category.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .slice(0, 60);
  }, [catalogue, dimFilter, useOwnedOnly, search, ownedCountByCardId]);

  const addCard = (cardId: string) => {
    const def = catalogue.find((c) => c.id === cardId);
    if (!def) return;
    const limit = def.isUnique ? GAME_RULES.maxUniqueCopies : GAME_RULES.maxOrdinaryCopies;
    const current = deckCountMap.get(cardId) ?? 0;
    if (current >= limit || cardIds.length >= GAME_RULES.deckSize) return;
    setCardIds((prev) => [...prev, cardId]);
  };

  const removeCard = (cardId: string) => {
    setCardIds((prev) => {
      const idx = prev.indexOf(cardId);
      if (idx < 0) return prev;
      const copy = [...prev];
      copy.splice(idx, 1);
      return copy;
    });
  };

  const handleSave = async () => {
    if (!user?.uid) {
      openAuthModal();
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const saved = await saveDeck({
        id: editingId,
        ownerUid: user.uid,
        name,
        cardIds,
        isFavourite: isFav,
        isLegal: validation.isLegal,
      });
      setEditingId(saved.id);
      await refreshDecks();
      await refreshPlayerState();
      setStatusMsg(
        validation.isLegal
          ? `Saved legal 40-card deck "${saved.name}".`
          : `Saved draft "${saved.name}" (fix validation notices before ranked play).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save deck.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteDeck(id);
    if (editingId === id) {
      setEditingId(undefined);
      setName('New Rift Deck');
      setCardIds([]);
    }
    await refreshDecks();
  };

  const handleAutoBuild = () => {
    const preferred = dimFilter === 'all' ? 'celestia' : dimFilter;
    const auto = buildLegalAutoDeck(
      useOwnedOnly ? ownedCountByCardId : undefined,
      preferred
    );
    setCardIds(auto);
    setStatusMsg(
      useOwnedOnly
        ? `Built ${auto.length}/40 deck from your owned cards.`
        : `Generated a legal 40-card ${DIMENSION_MAP[preferred].shortName} blueprint (usable in Training & practice).`
    );
  };

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Deck Builder
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Rules: exactly 40 cards · min 8 playable units · max 3 ordinary copies · max 1 Unique copy.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAutoBuild}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 text-xs font-semibold cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Auto-Fill 40
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingId(undefined);
                setName('New Rift Deck');
                setCardIds([]);
                setIsFav(false);
                setStatusMsg(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Deck
            </button>
          </div>
        </div>

        {/* Saved Decks Strip */}
        {decks.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {decks.map((d) => (
              <div
                key={d.id}
                className={`shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${
                  editingId === d.id
                    ? 'bg-[#0a192f] border-cyan-400 text-white'
                    : 'bg-white dark:bg-[#0a192f] border-slate-200 dark:border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(d.id);
                    setName(d.name);
                    setCardIds(d.cardIds || []);
                    setIsFav(Boolean(d.isFavourite));
                  }}
                  className="font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {d.isFavourite && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                  {d.name}
                  <span className="font-mono text-slate-400 tabular-nums">
                    ({d.cardIds?.length ?? 0}/40)
                  </span>
                </button>
                <button
                  type="button"
                  title="Duplicate deck"
                  onClick={() => {
                    setEditingId(undefined);
                    setName(`${d.name} Copy`);
                    setCardIds([...(d.cardIds || [])]);
                  }}
                  className="text-slate-400 hover:text-cyan-400 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Delete deck"
                  onClick={() => void handleDelete(d.id)}
                  className="text-slate-400 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Card Pool */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search card pool..."
                className="flex-1 min-w-[160px] px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800"
              />
              <select
                value={dimFilter}
                onChange={(e) => setDimFilter(e.target.value as DimensionId | 'all')}
                className="px-2.5 py-2 rounded-xl text-xs bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800"
              >
                <option value="all">All Dimensions</option>
                {DIMENSIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.shortName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setUseOwnedOnly((v) => !v)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                  useOwnedOnly
                    ? 'bg-cyan-500 text-[#071120] border-cyan-500'
                    : 'bg-white dark:bg-[#0a192f] border-slate-200 dark:border-slate-800'
                }`}
              >
                {useOwnedOnly ? 'Owned Only' : 'Full Registry'}
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0a192f] divide-y divide-slate-200 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
              {pool.map((card) => {
                const count = deckCountMap.get(card.id) ?? 0;
                const limit = card.isUnique ? 1 : 3;
                return (
                  <div
                    key={card.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-900/50"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate flex items-center gap-1.5">
                        <span className="font-mono text-slate-400">{card.id}</span>
                        <span>{card.name}</span>
                        <span className={`text-[10px] ${RARITY_MAP[card.rarity].textClass}`}>
                          {RARITY_MAP[card.rarity].shortLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        <span className={DIMENSION_MAP[card.dimension].textClass}>
                          {DIMENSION_MAP[card.dimension].shortName}
                        </span>
                        {' · '}
                        {card.category} · {card.cost}⚡
                        {card.hp > 0 ? ` · HP ${card.hp} / ATK ${card.atk}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                      <span className="text-slate-400">
                        {count}/{limit}
                      </span>
                      <button
                        type="button"
                        disabled={count === 0}
                        onClick={() => removeCard(card.id)}
                        className="w-6 h-6 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-30 cursor-pointer"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        disabled={count >= limit || cardIds.length >= GAME_RULES.deckSize}
                        onClick={() => addCard(card.id)}
                        className="w-6 h-6 rounded bg-cyan-500 text-[#071120] font-bold disabled:opacity-30 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Active Deck Panel */}
          <div className="lg:col-span-5 space-y-3">
            <div className="rounded-2xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl text-sm font-semibold bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => setIsFav((v) => !v)}
                  className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 cursor-pointer"
                  aria-label="Toggle favourite deck"
                >
                  <Star className={`w-4 h-4 ${isFav ? 'text-amber-400 fill-amber-400' : 'text-slate-400'}`} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono tabular-nums py-2 border-y border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-slate-500">Total</div>
                  <div className={`text-base font-bold ${validation.totalCards === 40 ? 'text-emerald-500' : ''}`}>
                    {validation.totalCards}/40
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Units</div>
                  <div className={`text-base font-bold ${validation.unitCount >= 8 ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {validation.unitCount}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Avg Cost</div>
                  <div className="text-base font-bold">{validation.avgCost}⚡</div>
                </div>
              </div>

              {/* Aqua Charge Curve */}
              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1.5">Aqua Charge Curve</div>
                <div className="grid grid-cols-8 gap-1 items-end h-14">
                  {validation.chargeCurve.map((count, cost) => {
                    const maxVal = Math.max(1, ...validation.chargeCurve);
                    return (
                      <div key={cost} className="flex flex-col items-center gap-0.5 h-full justify-end">
                        <div
                          className="w-full rounded-t bg-cyan-500/80"
                          style={{ height: `${Math.max(4, Math.round((count / maxVal) * 40))}px` }}
                        />
                        <span className="text-[10px] font-mono text-slate-500">{cost}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {validation.errors.length > 0 && (
                <div className="rounded-xl p-2.5 bg-amber-500/10 border border-amber-400/35 text-[11px] text-amber-700 dark:text-amber-200 space-y-0.5">
                  {validation.errors.slice(0, 4).map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              )}

              <div className="max-h-56 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {Array.from(deckCountMap.entries()).map(([cid, count]) => {
                  const def = catalogue.find((c) => c.id === cid);
                  return (
                    <div key={cid} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="truncate">
                        <span className="font-mono text-cyan-500 mr-1.5">×{count}</span>
                        {def?.name ?? cid}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeCard(cid)}
                        className="text-slate-400 hover:text-rose-400 text-[11px] cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>

              {statusMsg && (
                <p className="text-xs text-cyan-600 dark:text-cyan-300 font-medium">{statusMsg}</p>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#071120] font-semibold text-sm disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : editingId ? 'Update Deck' : 'Save Deck'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </AquaCardsLayout>
  );
};
