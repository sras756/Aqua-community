import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, Gem, Search, Store } from 'lucide-react';
import { AquaCardsLayout } from '../../components/aquaCards/AquaCardsLayout';
import { useAquaCards } from '../../contexts/AquaCardsContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  buyMarketListing,
  cancelMarketListing,
  createMarketListing,
  createTradeOffer,
  findPlayerByUsername,
  listActiveMarketListings,
  listMyTrades,
  listPlayerCards,
  respondToTradeOffer,
} from '../../lib/aquaCardsDb';
import { EDITION_MAP, GAME_RULES, RARITY_MAP } from '../../shared/aquaCards/constants';
import type {
  MarketListing,
  OwnedCardInstance,
  PlayerGameProfile,
  TradeOffer,
} from '../../shared/aquaCards/types';

export const TradingCentrePage: React.FC = () => {
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { player, ownedCards, catalogue, refreshPlayerState } = useAquaCards();

  const [trades, setTrades] = useState<TradeOffer[]>([]);
  const [partnerUsername, setPartnerUsername] = useState('');
  const [partner, setPartner] = useState<PlayerGameProfile | null>(null);
  const [partnerCards, setPartnerCards] = useState<OwnedCardInstance[]>([]);
  const [offeredIds, setOfferedIds] = useState<string[]>([]);
  const [requestedIds, setRequestedIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const transferableMine = ownedCards.filter((c) => c.transferable && c.status === 'active');

  const loadTrades = async () => {
    if (!user?.uid) return;
    setTrades(await listMyTrades(user.uid));
  };

  useEffect(() => {
    void loadTrades();
  }, [user?.uid]);

  const handleFindPartner = async () => {
    setMsg(null);
    const found = await findPlayerByUsername(partnerUsername);
    if (!found || found.uid === user?.uid) {
      setPartner(null);
      setPartnerCards([]);
      setMsg('No other Aqua Cards player found with that exact username.');
      return;
    }
    setPartner(found);
    const pCards = await listPlayerCards(found.uid);
    setPartnerCards(pCards.filter((c) => c.transferable && c.status === 'active'));
  };

  const handleSendOffer = async () => {
    if (!user?.uid || !player || !partner) return;
    if (offeredIds.length === 0 || requestedIds.length === 0) {
      setMsg('Select at least one card to offer and one card to request.');
      return;
    }
    try {
      await createTradeOffer({
        senderUid: user.uid,
        senderUsername: player.username,
        receiverUid: partner.uid,
        receiverUsername: partner.username,
        offeredInstanceIds: offeredIds,
        offeredCardIds: offeredIds.map((id) => transferableMine.find((c) => c.id === id)?.cardId || ''),
        requestedInstanceIds: requestedIds,
        requestedCardIds: requestedIds.map((id) => partnerCards.find((c) => c.id === id)?.cardId || ''),
        note,
      });
      setOfferedIds([]);
      setRequestedIds([]);
      setNote('');
      setMsg(`Trade offer sent to @${partner.username}.`);
      await loadTrades();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to send trade offer.');
    }
  };

  const handleRespond = async (tradeId: string, action: 'accept' | 'reject' | 'cancel') => {
    setMsg(null);
    try {
      await respondToTradeOffer(tradeId, action);
      setMsg(`Trade ${action}ed.`);
      await Promise.all([loadTrades(), refreshPlayerState()]);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not update trade.');
    }
  };

  if (!user) {
    return (
      <AquaCardsLayout>
        <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
          <h1 className="font-display font-bold text-2xl">Trading Centre</h1>
          <p className="text-sm text-slate-500">Sign in to trade transferable cards with other players.</p>
          <button
            type="button"
            onClick={openAuthModal}
            className="px-5 py-2.5 rounded-xl bg-cyan-500 text-[#071120] font-semibold text-sm cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </AquaCardsLayout>
    );
  }

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
            Trading Centre
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Atomic player-to-player swaps. Account-bound Starter and Daily Reward cards are automatically protected from trading.
          </p>
        </div>

        {msg && <div className="text-xs font-medium text-cyan-500">{msg}</div>}

        {/* New trade builder */}
        <div className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-cyan-500" /> Propose a Trade
          </h2>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={partnerUsername}
                onChange={(e) => setPartnerUsername(e.target.value)}
                placeholder="Enter exact partner username..."
                className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleFindPartner()}
              className="px-4 py-2 rounded-xl bg-cyan-500 text-[#071120] font-semibold text-xs cursor-pointer"
            >
              Find Player
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-semibold mb-2">
                Your Transferable Cards ({transferableMine.length})
              </div>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {transferableMine.length === 0 ? (
                  <div className="p-3 text-slate-500">
                    No transferable cards yet. Cards from booster packs purchased with Aqua Shards can be traded.
                  </div>
                ) : (
                  transferableMine.map((inst) => {
                    const def = catalogue.find((c) => c.id === inst.cardId);
                    const picked = offeredIds.includes(inst.id);
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        onClick={() =>
                          setOfferedIds((prev) =>
                            picked ? prev.filter((id) => id !== inst.id) : [...prev, inst.id]
                          )
                        }
                        className={`w-full px-3 py-2 text-left flex justify-between cursor-pointer ${
                          picked ? 'bg-cyan-500/20 text-cyan-200' : ''
                        }`}
                      >
                        <span>
                          {def?.name ?? inst.cardId} · {EDITION_MAP[inst.edition].label}
                        </span>
                        <span className="font-mono">{picked ? 'Selected' : 'Pick'}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold mb-2">
                {partner ? `@${partner.username}'s Transferable Cards` : 'Partner Cards'}
              </div>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {!partner ? (
                  <div className="p-3 text-slate-500">Search for a player username above to browse their transferable cards.</div>
                ) : partnerCards.length === 0 ? (
                  <div className="p-3 text-slate-500">This player has no transferable cards available.</div>
                ) : (
                  partnerCards.map((inst) => {
                    const def = catalogue.find((c) => c.id === inst.cardId);
                    const picked = requestedIds.includes(inst.id);
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        onClick={() =>
                          setRequestedIds((prev) =>
                            picked ? prev.filter((id) => id !== inst.id) : [...prev, inst.id]
                          )
                        }
                        className={`w-full px-3 py-2 text-left flex justify-between cursor-pointer ${
                          picked ? 'bg-amber-400/20 text-amber-200' : ''
                        }`}
                      >
                        <span>
                          {def?.name ?? inst.cardId} · {EDITION_MAP[inst.edition].label}
                        </span>
                        <span className="font-mono">{picked ? 'Selected' : 'Pick'}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {partner && (
            <div className="flex flex-wrap gap-2">
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note to partner..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
              />
              <button
                type="button"
                onClick={() => void handleSendOffer()}
                className="px-4 py-2 rounded-xl bg-amber-400 text-[#071120] font-semibold text-xs cursor-pointer"
              >
                Send Trade Offer
              </button>
            </div>
          )}
        </div>

        {/* Active & Past Trades */}
        <section className="rounded-2xl p-5 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-3">
          <h2 className="font-display font-bold text-base">Your Trade Offers</h2>
          {trades.length === 0 ? (
            <p className="text-xs text-slate-500">No trade offers yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {trades.map((t) => {
                const isReceiver = t.receiverUid === user.uid;
                return (
                  <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold">
                        @{t.senderUsername} → @{t.receiverUsername}
                      </span>
                      <span className="ml-2 font-mono text-cyan-500 uppercase">{t.status}</span>
                      <div className="text-slate-500 mt-0.5">
                        Offers {t.offeredCardIds.join(', ')} for {t.requestedCardIds.join(', ')}
                      </div>
                    </div>
                    {t.status === 'pending' && (
                      <div className="flex gap-2">
                        {isReceiver ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleRespond(t.id, 'accept')}
                              className="px-3 py-1 rounded-lg bg-emerald-500 text-white font-semibold cursor-pointer"
                            >
                              Accept Swap
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRespond(t.id, 'reject')}
                              className="px-3 py-1 rounded-lg border border-slate-400 cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleRespond(t.id, 'cancel')}
                            className="px-3 py-1 rounded-lg border border-rose-400 text-rose-400 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AquaCardsLayout>
  );
};

export const CardMarketplacePage: React.FC = () => {
  const { firebaseUser: user, loginWithGoogle } = useAuth();
  const openAuthModal = () => { void loginWithGoogle(); };
  const { player, ownedCards, catalogue, refreshPlayerState } = useAquaCards();
  const [listings, setListings] = useState<MarketListing[]>([]);
  const [selectedInstId, setSelectedInstId] = useState('');
  const [priceShards, setPriceShards] = useState(150);
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const transferableMine = ownedCards.filter((c) => c.transferable && c.status === 'active');

  const load = async () => {
    setLoading(true);
    try {
      setListings(await listActiveMarketListings(80));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !player) {
      openAuthModal();
      return;
    }
    const inst = transferableMine.find((c) => c.id === selectedInstId);
    if (!inst) return;
    try {
      await createMarketListing({
        sellerUid: user.uid,
        sellerUsername: player.username,
        instance: inst,
        priceShards,
      });
      setSelectedInstId('');
      setMsg('Card listed on the Aqua Marketplace!');
      await Promise.all([load(), refreshPlayerState()]);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to create listing.');
    }
  };

  const handleBuy = async (listing: MarketListing) => {
    if (!user?.uid || !player) {
      openAuthModal();
      return;
    }
    try {
      await buyMarketListing({
        listingId: listing.id,
        buyerUid: user.uid,
        buyerUsername: player.username,
      });
      setMsg(`Purchased ${listing.cardId} for ${listing.priceShards} Aqua Shards!`);
      await Promise.all([load(), refreshPlayerState()]);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Purchase failed.');
    }
  };

  const handleCancel = async (listingId: string) => {
    await cancelMarketListing(listingId);
    setMsg('Listing cancelled and card returned to active collection.');
    await Promise.all([load(), refreshPlayerState()]);
  };

  return (
    <AquaCardsLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display font-bold text-2xl text-slate-900 dark:text-white">
              Card Marketplace
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Buy and sell transferable cards using Aqua Shards ({Math.round(GAME_RULES.marketFeeRate * 100)}% platform fee). No real-money payments.
            </p>
          </div>
          {player && (
            <div className="font-mono tabular-nums text-sm font-bold text-amber-500 flex items-center gap-1.5">
              <Gem className="w-4 h-4" />
              {player.shards.toLocaleString()} Shards
            </div>
          )}
        </div>

        {msg && <div className="text-xs font-medium text-cyan-500">{msg}</div>}

        {/* Create listing form */}
        {user && (
          <form
            onSubmit={handleList}
            className="rounded-2xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3"
          >
            <select
              value={selectedInstId}
              onChange={(e) => setSelectedInstId(e.target.value)}
              className="flex-1 min-w-[220px] px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            >
              <option value="">
                {transferableMine.length > 0
                  ? 'Select a transferable card to list...'
                  : 'No transferable cards owned yet'}
              </option>
              {transferableMine.map((inst) => {
                const def = catalogue.find((c) => c.id === inst.cardId);
                return (
                  <option key={inst.id} value={inst.id}>
                    {inst.cardId} · {def?.name} ({EDITION_MAP[inst.edition].label})
                  </option>
                );
              })}
            </select>
            <input
              type="number"
              min={20}
              max={50000}
              value={priceShards}
              onChange={(e) => setPriceShards(Number(e.target.value))}
              className="w-32 px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#071120] border border-slate-300 dark:border-slate-700"
            />
            <button
              type="submit"
              disabled={!selectedInstId}
              className="px-4 py-2 rounded-xl bg-cyan-500 text-[#071120] font-semibold text-xs disabled:opacity-40 cursor-pointer"
            >
              List for Sale
            </button>
          </form>
        )}

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading listings...</div>
        ) : listings.length === 0 ? (
          <div className="rounded-2xl p-10 text-center bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 space-y-2">
            <Store className="w-7 h-7 mx-auto text-slate-400" />
            <h2 className="font-display font-bold text-base">Marketplace Is Currently Empty</h2>
            <p className="text-xs text-slate-500">
              Be the first player to list a transferable duplicate card for Aqua Shards.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {listings.map((l) => {
              const def = catalogue.find((c) => c.id === l.cardId);
              const isMine = l.sellerUid === user?.uid;
              return (
                <div
                  key={l.id}
                  className="rounded-2xl p-4 bg-white dark:bg-[#0a192f] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-cyan-500">{l.cardId}</span>
                      <span className={def ? RARITY_MAP[def.rarity].textClass : ''}>
                        {def ? RARITY_MAP[def.rarity].label : ''}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-base mt-0.5">
                      {def?.name ?? l.cardId}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {EDITION_MAP[l.edition].label} · Seller{' '}
                      <Link to={`/u/${l.sellerUsername}`} className="hover:text-cyan-400">
                        @{l.sellerUsername}
                      </Link>
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="font-mono tabular-nums font-bold text-amber-500 text-sm flex items-center gap-1">
                      <Gem className="w-3.5 h-3.5" />
                      {l.priceShards}
                    </div>
                    {isMine ? (
                      <button
                        type="button"
                        onClick={() => void handleCancel(l.id)}
                        className="px-3 py-1.5 rounded-lg border border-rose-400/60 text-rose-400 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleBuy(l)}
                        className="px-4 py-1.5 rounded-lg bg-cyan-500 text-[#071120] text-xs font-semibold cursor-pointer"
                      >
                        Buy Now
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AquaCardsLayout>
  );
};
