import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { AQUA_CARD_CATALOGUE, CARD_BY_ID } from '../shared/aquaCards/catalogue';
import {
  GAME_ACHIEVEMENTS,
  GAME_RULES,
  PACK_MAP,
  PLAYABLE_UNIT_CATEGORIES,
  RARITY_MAP,
} from '../shared/aquaCards/constants';
import type {
  AquaDeck,
  BattleMode,
  CardEdition,
  CardOverride,
  DimensionId,
  GameNewsItem,
  MarketListing,
  MatchRecord,
  OwnedCardInstance,
  PackHistoryEntry,
  PackType,
  PlayerGameProfile,
  Rarity,
  TournamentRecord,
  TradeOffer,
} from '../shared/aquaCards/types';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function getTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function pickWeightedRarity(odds: { rarity: Rarity; chancePercent: number }[], minRarity?: Rarity): Rarity {
  const minRank = minRarity ? RARITY_MAP[minRarity].rank : 1;
  const eligible = odds.filter((o) => RARITY_MAP[o.rarity].rank >= minRank);
  const pool = eligible.length > 0 ? eligible : odds;
  const total = pool.reduce((sum, o) => sum + o.chancePercent, 0);
  let r = Math.random() * total;
  for (const entry of pool) {
    r -= entry.chancePercent;
    if (r <= 0) return entry.rarity;
  }
  return pool[pool.length - 1].rarity;
}

function pickEdition(boostPercent: number, guaranteedFullArt = false): CardEdition {
  if (guaranteedFullArt) {
    const roll = Math.random() * 100;
    if (roll < 8) return 'secret_edition';
    if (roll < 28) return 'gold_frame';
    return 'full_art';
  }
  const roll = Math.random() * 100;
  if (roll > boostPercent) return 'standard';
  const tier = Math.random() * 100;
  if (tier < 5) return 'secret_edition';
  if (tier < 18) return 'gold_frame';
  if (tier < 42) return 'full_art';
  return 'holographic';
}

function pickCardByRarity(rarity: Rarity, dimensionLock?: DimensionId, forceUnit = false): string {
  let pool = AQUA_CARD_CATALOGUE.filter((c) => c.rarity === rarity);
  if (dimensionLock) {
    const dimPool = pool.filter((c) => c.dimension === dimensionLock);
    if (dimPool.length > 0) pool = dimPool;
  }
  if (forceUnit) {
    const unitPool = pool.filter((c) => PLAYABLE_UNIT_CATEGORIES.has(c.category));
    if (unitPool.length > 0) pool = unitPool;
  }
  if (pool.length === 0) {
    pool = dimensionLock
      ? AQUA_CARD_CATALOGUE.filter((c) => c.dimension === dimensionLock)
      : AQUA_CARD_CATALOGUE;
  }
  return pool[Math.floor(Math.random() * pool.length)].id;
}

function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 100)) + 1);
}

// =============================================================================
// PLAYER GAME PROFILE
// =============================================================================

export async function getPlayerProfile(uid: string): Promise<PlayerGameProfile | null> {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'acPlayers', uid));
    if (!snap.exists()) return null;
    return snap.data() as PlayerGameProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `acPlayers/${uid}`);
  }
}

export async function getOrCreatePlayerProfile(user: {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
}): Promise<PlayerGameProfile> {
  const path = `acPlayers/${user.uid}`;
  try {
    const ref = doc(db, 'acPlayers', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as PlayerGameProfile;
    }
    const now = serverTimestamp();
    const fresh: PlayerGameProfile = {
      uid: user.uid,
      username: user.username || 'player',
      displayName: user.displayName || user.username || 'Aqua Duelist',
      avatarUrl: user.avatarUrl || '',
      shards: 240, // Starting Aqua Shards to explore the shop immediately (in-game currency)
      level: 1,
      xp: 0,
      rating: 1000,
      wins: 0,
      losses: 0,
      draws: 0,
      streak: 0,
      bestStreak: 0,
      featuredCardId: 'AC-001',
      favouriteCardIds: [],
      showCollectionPublic: true,
      showStatsPublic: true,
      achievements: [],
      dailyPackClaimedDate: '',
      starterClaimed: false,
      storyStage: 1,
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(ref, fresh);
    return { ...fresh, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updatePlayerPreferences(
  uid: string,
  updates: Partial<Pick<PlayerGameProfile, 'featuredCardId' | 'favouriteCardIds' | 'showCollectionPublic' | 'showStatsPublic'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'acPlayers', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `acPlayers/${uid}`);
  }
}

export async function listPlayerRankings(maxCount = 50): Promise<PlayerGameProfile[]> {
  try {
    const q = query(
      collection(db, 'acPlayers'),
      orderBy('rating', 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PlayerGameProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acPlayers');
  }
}

// =============================================================================
// OWNED CARD INSTANCES
// =============================================================================

export async function listPlayerCards(ownerUid: string): Promise<OwnedCardInstance[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'acCards'),
      where('ownerUid', '==', ownerUid),
      limit(1000)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as OwnedCardInstance)
      .sort((a, b) => (b.acquiredAt || '').localeCompare(a.acquiredAt || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acCards');
  }
}

export async function listPackHistory(ownerUid: string, maxCount = 20): Promise<PackHistoryEntry[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'acPackHistory'),
      where('ownerUid', '==', ownerUid),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PackHistoryEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acPackHistory');
  }
}

// =============================================================================
// PACK OPENING, STARTER PACK & DAILY REWARDS
// =============================================================================

export interface PackOpenResult {
  cards: OwnedCardInstance[];
  packType: PackType;
  packName: string;
  costShards: number;
  newShards: number;
  unlockedAchievements: string[];
}

export async function openAquaPack(params: {
  uid: string;
  packType: PackType;
  dimensionLock?: DimensionId;
  isDailyFree?: boolean;
}): Promise<PackOpenResult> {
  const pack = PACK_MAP[params.packType];
  if (!pack) throw new Error('Unknown pack product.');
  const currentUid = auth?.currentUser?.uid;
  if (!currentUid || currentUid !== params.uid) {
    throw new Error('You must be signed in to open packs.');
  }

  const today = getTodayUtc();
  const effectiveCost = params.isDailyFree ? 0 : pack.costShards;
  const pullCardIds: string[] = [];
  const pullEditions: CardEdition[] = [];

  for (let i = 0; i < pack.cardCount; i += 1) {
    const isLast = i === pack.cardCount - 1;
    const forceUnit = params.packType === 'starter_pack' && i < 8;
    const minRarity: Rarity | undefined = isLast
      ? pack.guaranteedMinRarity
      : params.packType === 'collector_box' && i >= pack.cardCount - 3
        ? 'rare'
        : undefined;
    const rarity = pickWeightedRarity(pack.odds, minRarity);
    const cardId = pickCardByRarity(rarity, params.dimensionLock, forceUnit);
    const guaranteedFullArt = params.packType === 'anniversary_edition' && isLast;
    const edition = pickEdition(pack.editionBoostPercent, guaranteedFullArt);
    pullCardIds.push(cardId);
    pullEditions.push(edition);
  }

  const nowIso = new Date().toISOString();
  const pulledInstances: OwnedCardInstance[] = pullCardIds.map((cardId, idx) => ({
    id: makeId('ac'),
    cardId,
    ownerUid: params.uid,
    edition: pullEditions[idx],
    source: params.isDailyFree ? 'Daily Reward Pack' : pack.name,
    transferable: params.packType !== 'starter_pack' && !params.isDailyFree,
    status: 'active',
    acquiredAt: nowIso,
  }));

  const unlockedAchievements: string[] = [];
  let resultingShards = 0;

  try {
    await runTransaction(db, async (tx) => {
      const playerRef = doc(db, 'acPlayers', params.uid);
      const pSnap = await tx.get(playerRef);
      if (!pSnap.exists()) throw new Error('Player game profile not found.');
      const player = pSnap.data() as PlayerGameProfile;

      if (params.packType === 'starter_pack' && player.starterClaimed) {
        throw new Error('Starter Pack has already been claimed on this account.');
      }
      if (params.isDailyFree && player.dailyPackClaimedDate === today) {
        throw new Error('Daily free reward pack already claimed today. Come back tomorrow!');
      }
      if (player.shards < effectiveCost) {
        throw new Error(`Not enough Aqua Shards (need ${effectiveCost}, have ${player.shards}).`);
      }

      const ach = new Set(player.achievements || []);
      let bonusShards = 0;
      if (!ach.has('first_pull')) {
        ach.add('first_pull');
        unlockedAchievements.push('first_pull');
        bonusShards += GAME_ACHIEVEMENTS.find((a) => a.id === 'first_pull')?.shardReward ?? 0;
      }
      const pulledMythic = pullCardIds.some((cid) => CARD_BY_ID[cid]?.rarity === 'mythic_rare');
      if (pulledMythic && !ach.has('mythic_pull')) {
        ach.add('mythic_pull');
        unlockedAchievements.push('mythic_pull');
        bonusShards += GAME_ACHIEVEMENTS.find((a) => a.id === 'mythic_pull')?.shardReward ?? 0;
      }

      const xpGain = params.isDailyFree ? 25 : 40;
      const newXp = (player.xp || 0) + xpGain;
      resultingShards = Math.max(0, player.shards - effectiveCost) + bonusShards;

      tx.update(playerRef, {
        shards: resultingShards,
        xp: newXp,
        level: computeLevelFromXp(newXp),
        achievements: Array.from(ach),
        starterClaimed: params.packType === 'starter_pack' ? true : Boolean(player.starterClaimed),
        dailyPackClaimedDate: params.isDailyFree ? today : player.dailyPackClaimedDate || '',
        updatedAt: serverTimestamp(),
      });

      const histRef = doc(db, 'acPackHistory', makeId('ph'));
      tx.set(histRef, {
        id: histRef.id,
        ownerUid: params.uid,
        packType: params.packType,
        packName: params.isDailyFree ? 'Daily Reward Pack' : pack.name,
        costShards: effectiveCost,
        receivedCardIds: pullCardIds,
        receivedEditions: pullEditions,
        createdAt: serverTimestamp(),
      });
    });

    // Write pulled card instances in a clean batch (Firestore allows up to 500 writes/batch)
    const batch = writeBatch(db);
    for (const inst of pulledInstances) {
      batch.set(doc(db, 'acCards', inst.id), {
        ...inst,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      cards: pulledInstances,
      packType: params.packType,
      packName: params.isDailyFree ? 'Daily Reward Pack' : pack.name,
      costShards: effectiveCost,
      newShards: resultingShards,
      unlockedAchievements,
    };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Starter Pack') || err.message.includes('Daily free') || err.message.includes('Not enough'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'acCards');
  }
}

export async function claimDailyShardsBonus(uid: string): Promise<{ shardsAdded: number; totalShards: number }> {
  const result = await openAquaPack({ uid, packType: 'standard_booster', isDailyFree: true });
  return { shardsAdded: result.cards.length, totalShards: result.newShards };
}

// =============================================================================
// DECKS
// =============================================================================

export async function listPlayerDecks(ownerUid: string): Promise<AquaDeck[]> {
  if (!ownerUid) return [];
  try {
    const q = query(
      collection(db, 'acDecks'),
      where('ownerUid', '==', ownerUid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AquaDeck);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acDecks');
  }
}

export async function saveDeck(deck: {
  id?: string;
  ownerUid: string;
  name: string;
  cardIds: string[];
  isFavourite?: boolean;
  isLegal: boolean;
}): Promise<AquaDeck> {
  const id = deck.id || makeId('deck');
  const ref = doc(db, 'acDecks', id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      id,
      ownerUid: deck.ownerUid,
      name: deck.name.trim().slice(0, 60) || 'Untitled Deck',
      cardIds: deck.cardIds.slice(0, 60),
      isFavourite: Boolean(deck.isFavourite),
      isLegal: deck.isLegal,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);

    // Award first legal deck achievement
    if (deck.isLegal) {
      const pRef = doc(db, 'acPlayers', deck.ownerUid);
      const pSnap = await getDoc(pRef);
      if (pSnap.exists()) {
        const p = pSnap.data() as PlayerGameProfile;
        if (!(p.achievements || []).includes('first_deck')) {
          const reward = GAME_ACHIEVEMENTS.find((a) => a.id === 'first_deck')?.shardReward ?? 100;
          await updateDoc(pRef, {
            achievements: [...(p.achievements || []), 'first_deck'],
            shards: (p.shards || 0) + reward,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    return payload as AquaDeck;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `acDecks/${id}`);
  }
}

export async function deleteDeck(deckId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'acDecks', deckId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `acDecks/${deckId}`);
  }
}

// =============================================================================
// MATCHES & RESULTS
// =============================================================================

export async function listPlayerMatches(uid: string, maxCount = 25): Promise<MatchRecord[]> {
  if (!uid) return [];
  try {
    const q = query(
      collection(db, 'acMatches'),
      where('player1Uid', '==', uid),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as MatchRecord)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acMatches');
  }
}

export async function recordCompletedMatch(params: {
  mode: BattleMode;
  playerUid: string;
  playerName: string;
  opponentName: string;
  won: boolean;
  draw: boolean;
  playerVp: number;
  opponentVp: number;
  turns: number;
  logSummary: string;
  storyStage?: number;
}): Promise<{ shardsEarned: number; xpEarned: number; ratingDelta: number }> {
  const shardsEarned = params.won
    ? params.mode === 'ranked'
      ? 65
      : params.mode === 'story'
        ? 95
        : 40
    : params.draw
      ? 25
      : 15;
  const xpEarned = params.won ? 60 : params.draw ? 30 : 20;
  const ratingDelta =
    params.mode === 'ranked' ? (params.won ? 24 : params.draw ? 0 : -14) : 0;

  const matchId = makeId('match');
  try {
    await runTransaction(db, async (tx) => {
      const pRef = doc(db, 'acPlayers', params.playerUid);
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists()) return;
      const p = pSnap.data() as PlayerGameProfile;

      const wins = (p.wins || 0) + (params.won ? 1 : 0);
      const losses = (p.losses || 0) + (!params.won && !params.draw ? 1 : 0);
      const draws = (p.draws || 0) + (params.draw ? 1 : 0);
      const streak = params.won ? (p.streak || 0) + 1 : 0;
      const bestStreak = Math.max(p.bestStreak || 0, streak);
      const rating = Math.max(0, (p.rating ?? 1000) + ratingDelta);
      const ach = new Set(p.achievements || []);
      let bonus = 0;
      if (params.won && !ach.has('first_win')) {
        ach.add('first_win');
        bonus += 100;
      }
      if (streak >= 3 && !ach.has('win_streak_3')) {
        ach.add('win_streak_3');
        bonus += 150;
      }
      const newXp = (p.xp || 0) + xpEarned;
      const nextStoryStage =
        params.won && params.mode === 'story' && params.storyStage && params.storyStage >= (p.storyStage || 1)
          ? Math.min(5, params.storyStage + 1)
          : p.storyStage || 1;

      tx.update(pRef, {
        wins,
        losses,
        draws,
        streak,
        bestStreak,
        rating,
        xp: newXp,
        level: computeLevelFromXp(newXp),
        shards: (p.shards || 0) + shardsEarned + bonus,
        achievements: Array.from(ach),
        storyStage: nextStoryStage,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'acMatches', matchId), {
        id: matchId,
        mode: params.mode,
        status: 'completed',
        player1Uid: params.playerUid,
        player1Name: params.playerName,
        player2Uid: 'ai_sentinel',
        player2Name: params.opponentName,
        winnerUid: params.draw ? 'draw' : params.won ? params.playerUid : 'ai_sentinel',
        p1Vp: params.playerVp,
        p2Vp: params.opponentVp,
        turns: params.turns,
        ratingDelta,
        xpEarned,
        shardsEarned,
        logSummary: params.logSummary.slice(0, 800),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    return { shardsEarned, xpEarned, ratingDelta };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `acMatches/${matchId}`);
  }
}

// =============================================================================
// TRADING CENTRE
// =============================================================================

export async function listMyTrades(uid: string): Promise<TradeOffer[]> {
  if (!uid) return [];
  try {
    const [sentSnap, recvSnap] = await Promise.all([
      getDocs(query(collection(db, 'acTrades'), where('senderUid', '==', uid), limit(30))),
      getDocs(query(collection(db, 'acTrades'), where('receiverUid', '==', uid), limit(30))),
    ]);
    const map = new Map<string, TradeOffer>();
    sentSnap.docs.forEach((d) => map.set(d.id, d.data() as TradeOffer));
    recvSnap.docs.forEach((d) => map.set(d.id, d.data() as TradeOffer));
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acTrades');
  }
}

export async function findPlayerByUsername(username: string): Promise<PlayerGameProfile | null> {
  const clean = username.trim().replace(/^@/, '');
  if (!clean) return null;
  try {
    const q = query(collection(db, 'acPlayers'), where('username', '==', clean), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs[0].data() as PlayerGameProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acPlayers');
  }
}

export async function createTradeOffer(params: {
  senderUid: string;
  senderUsername: string;
  receiverUid: string;
  receiverUsername: string;
  offeredInstanceIds: string[];
  offeredCardIds: string[];
  requestedInstanceIds: string[];
  requestedCardIds: string[];
  note: string;
}): Promise<TradeOffer> {
  const id = makeId('trade');
  try {
    const offer: TradeOffer = {
      id,
      senderUid: params.senderUid,
      senderUsername: params.senderUsername,
      receiverUid: params.receiverUid,
      receiverUsername: params.receiverUsername,
      offeredInstanceIds: params.offeredInstanceIds,
      offeredCardIds: params.offeredCardIds,
      requestedInstanceIds: params.requestedInstanceIds,
      requestedCardIds: params.requestedCardIds,
      note: params.note.trim().slice(0, 240),
      status: 'pending',
      senderConfirmed: true,
      receiverConfirmed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'acTrades', id), offer);
    return offer;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `acTrades/${id}`);
  }
}

export async function respondToTradeOffer(
  tradeId: string,
  action: 'accept' | 'reject' | 'cancel'
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const tRef = doc(db, 'acTrades', tradeId);
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists()) throw new Error('Trade offer not found.');
      const trade = tSnap.data() as TradeOffer;
      if (trade.status !== 'pending') throw new Error('Trade is no longer pending.');

      if (action === 'reject' || action === 'cancel') {
        tx.update(tRef, {
          status: action === 'reject' ? 'rejected' : 'cancelled',
          updatedAt: serverTimestamp(),
        });
        return;
      }

      // Atomic ownership swap
      const offeredRefs = trade.offeredInstanceIds.map((id) => doc(db, 'acCards', id));
      const requestedRefs = trade.requestedInstanceIds.map((id) => doc(db, 'acCards', id));
      const offeredSnaps = await Promise.all(offeredRefs.map((r) => tx.get(r)));
      const requestedSnaps = await Promise.all(requestedRefs.map((r) => tx.get(r)));

      for (const s of offeredSnaps) {
        if (!s.exists()) throw new Error('One of the offered cards is no longer available.');
        const c = s.data() as OwnedCardInstance;
        if (c.ownerUid !== trade.senderUid || !c.transferable || c.status !== 'active') {
          throw new Error('Offered card cannot be transferred.');
        }
      }
      for (const s of requestedSnaps) {
        if (!s.exists()) throw new Error('One of the requested cards is no longer available.');
        const c = s.data() as OwnedCardInstance;
        if (c.ownerUid !== trade.receiverUid || !c.transferable || c.status !== 'active') {
          throw new Error('Requested card cannot be transferred.');
        }
      }

      offeredRefs.forEach((r) => {
        tx.update(r, {
          ownerUid: trade.receiverUid,
          source: `Trade with @${trade.senderUsername}`,
          updatedAt: serverTimestamp(),
        });
      });
      requestedRefs.forEach((r) => {
        tx.update(r, {
          ownerUid: trade.senderUid,
          source: `Trade with @${trade.receiverUsername}`,
          updatedAt: serverTimestamp(),
        });
      });
      tx.update(tRef, {
        status: 'accepted',
        receiverConfirmed: true,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `acTrades/${tradeId}`);
  }
}

// =============================================================================
// MARKETPLACE
// =============================================================================

export async function listActiveMarketListings(maxCount = 80): Promise<MarketListing[]> {
  try {
    const q = query(
      collection(db, 'acListings'),
      where('status', '==', 'active'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MarketListing);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acListings');
  }
}

export async function createMarketListing(params: {
  sellerUid: string;
  sellerUsername: string;
  instance: OwnedCardInstance;
  priceShards: number;
  daysValid?: number;
}): Promise<MarketListing> {
  if (!params.instance.transferable) {
    throw new Error('Account-bound starter or daily reward cards cannot be listed.');
  }
  const price = Math.max(20, Math.min(50000, Math.round(params.priceShards)));
  const feeShards = Math.max(1, Math.round(price * GAME_RULES.marketFeeRate));
  const id = makeId('mkt');
  const expiresAt = new Date(Date.now() + (params.daysValid ?? 7) * 86400000).toISOString();

  try {
    const listing: MarketListing = {
      id,
      sellerUid: params.sellerUid,
      sellerUsername: params.sellerUsername,
      instanceId: params.instance.id,
      cardId: params.instance.cardId,
      edition: params.instance.edition,
      priceShards: price,
      feeShards,
      status: 'active',
      buyerUid: '',
      buyerUsername: '',
      expiresAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await runTransaction(db, async (tx) => {
      const cardRef = doc(db, 'acCards', params.instance.id);
      const cSnap = await tx.get(cardRef);
      if (!cSnap.exists()) throw new Error('Card not found.');
      const card = cSnap.data() as OwnedCardInstance;
      if (card.ownerUid !== params.sellerUid || card.status !== 'active') {
        throw new Error('Card is already listed or unavailable.');
      }
      tx.update(cardRef, { status: 'listed', updatedAt: serverTimestamp() });
      tx.set(doc(db, 'acListings', id), listing);
    });
    return listing;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `acListings/${id}`);
  }
}

export async function buyMarketListing(params: {
  listingId: string;
  buyerUid: string;
  buyerUsername: string;
}): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const lRef = doc(db, 'acListings', params.listingId);
      const lSnap = await tx.get(lRef);
      if (!lSnap.exists()) throw new Error('Listing not found.');
      const listing = lSnap.data() as MarketListing;
      if (listing.status !== 'active') throw new Error('Listing is no longer active.');
      if (listing.sellerUid === params.buyerUid) throw new Error('You cannot buy your own listing.');

      const buyerRef = doc(db, 'acPlayers', params.buyerUid);
      const sellerRef = doc(db, 'acPlayers', listing.sellerUid);
      const cardRef = doc(db, 'acCards', listing.instanceId);

      const [bSnap, sSnap] = await Promise.all([tx.get(buyerRef), tx.get(sellerRef)]);
      if (!bSnap.exists()) throw new Error('Buyer profile not found.');
      const buyer = bSnap.data() as PlayerGameProfile;
      if (buyer.shards < listing.priceShards) {
        throw new Error(`Not enough Aqua Shards (need ${listing.priceShards}, have ${buyer.shards}).`);
      }

      const sellerProceeds = Math.max(0, listing.priceShards - listing.feeShards);
      tx.update(buyerRef, {
        shards: buyer.shards - listing.priceShards,
        updatedAt: serverTimestamp(),
      });
      if (sSnap.exists()) {
        const seller = sSnap.data() as PlayerGameProfile;
        tx.update(sellerRef, {
          shards: (seller.shards || 0) + sellerProceeds,
          updatedAt: serverTimestamp(),
        });
      }
      tx.update(cardRef, {
        ownerUid: params.buyerUid,
        status: 'active',
        source: `Marketplace (@${listing.sellerUsername})`,
        updatedAt: serverTimestamp(),
      });
      tx.update(lRef, {
        status: 'sold',
        buyerUid: params.buyerUid,
        buyerUsername: params.buyerUsername,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) throw err;
    handleFirestoreError(err, OperationType.WRITE, `acListings/${params.listingId}`);
  }
}

export async function cancelMarketListing(listingId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const lRef = doc(db, 'acListings', listingId);
      const lSnap = await tx.get(lRef);
      if (!lSnap.exists()) throw new Error('Listing not found.');
      const listing = lSnap.data() as MarketListing;
      if (listing.status !== 'active') return;
      tx.update(doc(db, 'acCards', listing.instanceId), {
        status: 'active',
        updatedAt: serverTimestamp(),
      });
      tx.update(lRef, { status: 'cancelled', updatedAt: serverTimestamp() });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `acListings/${listingId}`);
  }
}

// =============================================================================
// TOURNAMENTS
// =============================================================================

export async function listTournaments(): Promise<TournamentRecord[]> {
  try {
    const q = query(collection(db, 'acTournaments'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TournamentRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acTournaments');
  }
}

export async function createTournament(params: {
  title: string;
  description: string;
  format: string;
  maxPlayers: number;
  prizeShards: number;
  startsAt: string;
  createdByUid: string;
}): Promise<TournamentRecord> {
  const id = makeId('trn');
  const record: TournamentRecord = {
    id,
    title: params.title.trim().slice(0, 80),
    description: params.description.trim().slice(0, 400),
    format: params.format.trim().slice(0, 60),
    status: 'registration',
    maxPlayers: Math.max(4, Math.min(128, params.maxPlayers)),
    prizeShards: Math.max(0, Math.min(50000, params.prizeShards)),
    participantUids: [],
    participantNames: [],
    winnerUid: '',
    winnerName: '',
    createdByUid: params.createdByUid,
    startsAt: params.startsAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'acTournaments', id), record);
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `acTournaments/${id}`);
  }
}

export async function joinTournament(tournamentId: string, uid: string, username: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'acTournaments', tournamentId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Tournament not found.');
      const t = snap.data() as TournamentRecord;
      if (t.status !== 'registration') throw new Error('Registration is closed.');
      if (t.participantUids.includes(uid)) return;
      if (t.participantUids.length >= t.maxPlayers) throw new Error('Tournament bracket is full.');
      tx.update(ref, {
        participantUids: [...t.participantUids, uid],
        participantNames: [...t.participantNames, username],
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('permission')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `acTournaments/${tournamentId}`);
  }
}

// =============================================================================
// GAME NEWS & ADMIN CMS
// =============================================================================

export async function listGameNews(maxCount = 30): Promise<GameNewsItem[]> {
  try {
    const q = query(collection(db, 'acNews'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as GameNewsItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acNews');
  }
}

export async function publishGameNews(params: {
  title: string;
  body: string;
  category: GameNewsItem['category'];
  authorUid: string;
  authorUsername: string;
  featuredCardId?: string;
}): Promise<GameNewsItem> {
  const id = makeId('news');
  const item: GameNewsItem = {
    id,
    title: params.title.trim().slice(0, 120),
    body: params.body.trim().slice(0, 3000),
    category: params.category,
    authorUid: params.authorUid,
    authorUsername: params.authorUsername,
    featuredCardId: params.featuredCardId || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'acNews', id), item);
    return item;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `acNews/${id}`);
  }
}

export async function listCardOverrides(): Promise<Record<string, CardOverride>> {
  try {
    const snap = await getDocs(query(collection(db, 'acCardOverrides'), limit(350)));
    const out: Record<string, CardOverride> = {};
    snap.docs.forEach((d) => {
      out[d.id] = d.data() as CardOverride;
    });
    return out;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'acCardOverrides');
  }
}

export async function saveCardOverride(override: Omit<CardOverride, 'updatedAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'acCardOverrides', override.id), {
      ...override,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `acCardOverrides/${override.id}`);
  }
}
