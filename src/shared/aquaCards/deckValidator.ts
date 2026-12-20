import { AQUA_CARD_CATALOGUE, CARD_BY_ID } from './catalogue';
import { GAME_RULES, PLAYABLE_UNIT_CATEGORIES } from './constants';
import type { CardCategory, DimensionId } from './types';

export interface DeckValidationResult {
  isLegal: boolean;
  totalCards: number;
  unitCount: number;
  errors: string[];
  dimensionBreakdown: Record<DimensionId, number>;
  categoryBreakdown: Record<CardCategory, number>;
  chargeCurve: number[]; // index 0..7+
  avgCost: number;
}

export function validateDeck(cardIds: string[]): DeckValidationResult {
  const counts = new Map<string, number>();
  const dimensionBreakdown: Record<DimensionId, number> = {
    celestia: 0,
    neon: 0,
    abyss: 0,
    earth: 0,
    origin: 0,
  };
  const categoryBreakdown: Record<CardCategory, number> = {
    Character: 0,
    Creature: 0,
    Warrior: 0,
    Support: 0,
    Skill: 0,
    Equipment: 0,
    Territory: 0,
    Artifact: 0,
  };
  const chargeCurve = [0, 0, 0, 0, 0, 0, 0, 0];
  let unitCount = 0;
  let totalCost = 0;
  const errors: string[] = [];

  for (const id of cardIds) {
    const def = CARD_BY_ID[id];
    if (!def) {
      errors.push(`Unknown card ID: ${id}`);
      continue;
    }
    counts.set(id, (counts.get(id) ?? 0) + 1);
    dimensionBreakdown[def.dimension] += 1;
    categoryBreakdown[def.category] += 1;
    if (PLAYABLE_UNIT_CATEGORIES.has(def.category)) unitCount += 1;
    chargeCurve[Math.min(7, Math.max(0, def.cost))] += 1;
    totalCost += def.cost;
  }

  if (cardIds.length !== GAME_RULES.deckSize) {
    errors.push(
      `Deck must contain exactly ${GAME_RULES.deckSize} cards (currently ${cardIds.length}).`
    );
  }
  if (unitCount < GAME_RULES.minPlayableUnits) {
    errors.push(
      `Deck needs at least ${GAME_RULES.minPlayableUnits} playable Character, Warrior, or Creature cards (currently ${unitCount}).`
    );
  }

  counts.forEach((count, id) => {
    const def = CARD_BY_ID[id];
    if (!def) return;
    const limit = def.isUnique ? GAME_RULES.maxUniqueCopies : GAME_RULES.maxOrdinaryCopies;
    if (count > limit) {
      errors.push(
        `${def.name} (${def.id}) exceeds the ${limit}-copy limit (${def.isUnique ? 'Unique' : 'Standard'}).`
      );
    }
  });

  return {
    isLegal: errors.length === 0,
    totalCards: cardIds.length,
    unitCount,
    errors,
    dimensionBreakdown,
    categoryBreakdown,
    chargeCurve,
    avgCost: cardIds.length > 0 ? Number((totalCost / cardIds.length).toFixed(2)) : 0,
  };
}

/**
 * Generates a legal 40-card balanced deck from a pool of owned counts (or the official registry for AI/Training).
 */
export function buildLegalAutoDeck(
  availableCounts?: Map<string, number>,
  preferredDimension?: DimensionId
): string[] {
  const pool = [...AQUA_CARD_CATALOGUE].sort((a, b) => {
    const aDim = preferredDimension && a.dimension === preferredDimension ? 0 : 1;
    const bDim = preferredDimension && b.dimension === preferredDimension ? 0 : 1;
    if (aDim !== bDim) return aDim - bDim;
    return a.cost - b.cost;
  });

  const deck: string[] = [];
  const used = new Map<string, number>();

  const canTake = (cardId: string) => {
    const def = CARD_BY_ID[cardId];
    if (!def) return false;
    const maxCopy = def.isUnique ? GAME_RULES.maxUniqueCopies : GAME_RULES.maxOrdinaryCopies;
    const ownedMax = availableCounts ? Math.min(maxCopy, availableCounts.get(cardId) ?? 0) : maxCopy;
    return (used.get(cardId) ?? 0) < ownedMax;
  };

  // Pass 1: add 24 playable units with low-to-mid curve
  for (const card of pool) {
    if (deck.length >= 24) break;
    if (!PLAYABLE_UNIT_CATEGORIES.has(card.category)) continue;
    while (canTake(card.id) && deck.length < 24 && (used.get(card.id) ?? 0) < 2) {
      deck.push(card.id);
      used.set(card.id, (used.get(card.id) ?? 0) + 1);
    }
  }

  // Pass 2: add supports, skills, equipment, territory, artifact
  for (const card of pool) {
    if (deck.length >= GAME_RULES.deckSize) break;
    if (PLAYABLE_UNIT_CATEGORIES.has(card.category)) continue;
    if (canTake(card.id)) {
      deck.push(card.id);
      used.set(card.id, (used.get(card.id) ?? 0) + 1);
    }
  }

  // Pass 3: fill remaining slots with any legal card
  for (const card of pool) {
    if (deck.length >= GAME_RULES.deckSize) break;
    while (canTake(card.id) && deck.length < GAME_RULES.deckSize) {
      deck.push(card.id);
      used.set(card.id, (used.get(card.id) ?? 0) + 1);
    }
  }

  return deck;
}
