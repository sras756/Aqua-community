import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  getOrCreatePlayerProfile,
  listCardOverrides,
  listPlayerCards,
  listPlayerDecks,
} from '../lib/aquaCardsDb';
import { AQUA_CARD_CATALOGUE } from '../shared/aquaCards/catalogue';
import type {
  AquaDeck,
  CardDefinition,
  CardOverride,
  OwnedCardInstance,
  PlayerGameProfile,
} from '../shared/aquaCards/types';

interface AquaCardsContextValue {
  player: PlayerGameProfile | null;
  ownedCards: OwnedCardInstance[];
  ownedCountByCardId: Map<string, number>;
  uniqueOwnedCount: number;
  decks: AquaDeck[];
  overrides: Record<string, CardOverride>;
  catalogue: CardDefinition[];
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  isGuest: boolean;
  promptSignIn: () => void;
  refreshPlayerState: () => Promise<void>;
  refreshDecks: () => Promise<void>;
  refreshOverrides: () => Promise<void>;
  getEffectiveCard: (cardId: string) => CardDefinition | undefined;
}

const AquaCardsContext = createContext<AquaCardsContextValue | null>(null);

export const AquaCardsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { firebaseUser: user, profile: authProfile, isAnonymous: isGuest, loginWithGoogle } = useAuth();
  const isAdmin = authProfile?.role === 'admin';
  const promptSignIn = useCallback(() => {
    void loginWithGoogle();
  }, [loginWithGoogle]);
  const [player, setPlayer] = useState<PlayerGameProfile | null>(null);
  const [ownedCards, setOwnedCards] = useState<OwnedCardInstance[]>([]);
  const [decks, setDecks] = useState<AquaDeck[]>([]);
  const [overrides, setOverrides] = useState<Record<string, CardOverride>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshOverrides = useCallback(async () => {
    try {
      const ov = await listCardOverrides();
      setOverrides(ov);
    } catch {
      // Public catalogue fallback remains intact
    }
  }, []);

  const refreshPlayerState = useCallback(async () => {
    if (!user?.uid) {
      setPlayer(null);
      setOwnedCards([]);
      setDecks([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [p, cards, dks] = await Promise.all([
        getOrCreatePlayerProfile({
          uid: user.uid,
          username: authProfile?.username || (isGuest ? `guest_${user.uid.slice(0, 6)}` : 'duelist'),
          displayName: authProfile?.displayName || authProfile?.username || 'Aqua Duelist',
          avatarUrl: authProfile?.avatarUrl || '',
        }),
        listPlayerCards(user.uid),
        listPlayerDecks(user.uid),
      ]);
      setPlayer(p);
      setOwnedCards(cards);
      setDecks(dks);
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to load Aqua Cards profile.';
      setError(raw.startsWith('{') ? 'Permission or network issue loading Aqua Cards data.' : raw);
    } finally {
      setLoading(false);
    }
  }, [user?.uid, authProfile?.username, authProfile?.displayName, authProfile?.avatarUrl, isGuest]);

  const refreshDecks = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const dks = await listPlayerDecks(user.uid);
      setDecks(dks);
    } catch {
      // Ignore silent refresh failure
    }
  }, [user?.uid]);

  useEffect(() => {
    void refreshOverrides();
  }, [refreshOverrides]);

  useEffect(() => {
    void refreshPlayerState();
  }, [refreshPlayerState]);

  const ownedCountByCardId = useMemo(() => {
    const map = new Map<string, number>();
    for (const inst of ownedCards) {
      map.set(inst.cardId, (map.get(inst.cardId) ?? 0) + 1);
    }
    return map;
  }, [ownedCards]);

  const catalogue = useMemo(() => {
    return AQUA_CARD_CATALOGUE.map((card) => {
      const ov = overrides[card.id];
      if (!ov) return card;
      return {
        ...card,
        name: ov.customName || card.name,
        title: ov.customTitle || card.title,
        hp: typeof ov.customHp === 'number' ? ov.customHp : card.hp,
        atk: typeof ov.customAtk === 'number' ? ov.customAtk : card.atk,
        def: typeof ov.customDef === 'number' ? ov.customDef : card.def,
        spd: typeof ov.customSpd === 'number' ? ov.customSpd : card.spd,
        cost: typeof ov.customCost === 'number' ? ov.customCost : card.cost,
        rulesText: ov.customRulesText || card.rulesText,
      };
    });
  }, [overrides]);

  const getEffectiveCard = useCallback(
    (cardId: string) => catalogue.find((c) => c.id === cardId),
    [catalogue]
  );

  const value = useMemo<AquaCardsContextValue>(
    () => ({
      player,
      ownedCards,
      ownedCountByCardId,
      uniqueOwnedCount: ownedCountByCardId.size,
      decks,
      overrides,
      catalogue,
      loading,
      error,
      isAdmin,
      isGuest,
      promptSignIn,
      refreshPlayerState,
      refreshDecks,
      refreshOverrides,
      getEffectiveCard,
    }),
    [
      player,
      ownedCards,
      ownedCountByCardId,
      decks,
      overrides,
      catalogue,
      loading,
      error,
      isAdmin,
      isGuest,
      promptSignIn,
      refreshPlayerState,
      refreshDecks,
      refreshOverrides,
      getEffectiveCard,
    ]
  );

  return <AquaCardsContext.Provider value={value}>{children}</AquaCardsContext.Provider>;
};

export function useAquaCards(): AquaCardsContextValue {
  const ctx = useContext(AquaCardsContext);
  if (!ctx) {
    throw new Error('useAquaCards must be used inside AquaCardsProvider.');
  }
  return ctx;
}
