import { CARD_BY_ID } from './catalogue';
import { DIMENSION_MAP, GAME_RULES, PLAYABLE_UNIT_CATEGORIES, STORY_STAGES } from './constants';
import { buildLegalAutoDeck } from './deckValidator';
import type {
  BattleCardInstance,
  BattleMode,
  BattleSideState,
  BattleState,
  DimensionId,
} from './types';

let uidCounter = 1;
function nextBattleUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createBattleCard(cardId: string, ownerPrefix: string): BattleCardInstance {
  const def = CARD_BY_ID[cardId];
  return {
    uid: nextBattleUid(ownerPrefix),
    cardId: def.id,
    name: def.name,
    category: def.category,
    dimension: def.dimension,
    affinity: def.affinity,
    rarity: def.rarity,
    cost: def.cost,
    maxHp: def.hp,
    hp: def.hp,
    atk: def.atk,
    def: def.def,
    spd: def.spd,
    awakened: false,
    hasAttacked: false,
    shield: 0,
    mechanics: [...def.mechanics],
    ultimateUsed: false,
  };
}

function makeEmptySide(
  id: 'player' | 'opponent',
  name: string,
  deckIds: string[]
): BattleSideState {
  const shuffled = shuffle(deckIds);
  // Guarantee at least 1 unit in starting hand so matches never stall turn 1
  const handIds: string[] = [];
  const rest: string[] = [];
  for (const cid of shuffled) {
    if (handIds.length === 0 && PLAYABLE_UNIT_CATEGORIES.has(CARD_BY_ID[cid]?.category)) {
      handIds.push(cid);
    } else {
      rest.push(cid);
    }
  }
  while (handIds.length < GAME_RULES.startingHand && rest.length > 0) {
    handIds.push(rest.shift()!);
  }
  return {
    id,
    name,
    charge: 2,
    maxCharge: 2,
    vp: 0,
    deckIds: rest,
    hand: handIds.map((cid) => createBattleCard(cid, id === 'player' ? 'P' : 'O')),
    frontline: [null, null, null],
    reserve: [null, null, null],
    discardIds: [],
    hasDrawnThisTurn: true,
    hasChargedThisTurn: true,
  };
}

export function initBattle(params: {
  mode: BattleMode;
  playerName: string;
  playerDeckIds: string[];
  opponentName?: string;
  opponentDeckIds?: string[];
  storyStage?: number;
}): BattleState {
  const stageMeta = params.storyStage
    ? STORY_STAGES.find((s) => s.stage === params.storyStage)
    : undefined;
  const oppDimension: DimensionId | undefined = stageMeta?.dimension;
  const pDeck =
    params.playerDeckIds.length === GAME_RULES.deckSize
      ? params.playerDeckIds
      : buildLegalAutoDeck(undefined, 'celestia');
  const oDeck =
    params.opponentDeckIds && params.opponentDeckIds.length === GAME_RULES.deckSize
      ? params.opponentDeckIds
      : buildLegalAutoDeck(undefined, oppDimension ?? 'abyss');

  const oppName = params.opponentName ?? stageMeta?.opponentName ?? 'Rift Sentinel AI';

  const state: BattleState = {
    mode: params.mode,
    storyStage: params.storyStage,
    turn: 1,
    activeSide: 'player',
    phase: 'deployment',
    territoryCardId: null,
    territoryOwner: null,
    player: makeEmptySide('player', params.playerName, pDeck),
    opponent: makeEmptySide('opponent', oppName, oDeck),
    selectedAttackerUid: null,
    winner: null,
    winReason: null,
    log: [
      {
        turn: 1,
        actor: 'system',
        text: `Aqua Combat initialized (${params.mode.toUpperCase()}) vs ${oppName}. Deploy frontline units and race to ${GAME_RULES.victoryPointsToWin} Victory Points.`,
      },
    ],
  };

  // Seed opponent's opening board cleanly so player has targets on turn 1
  const oppUnitIdx = state.opponent.hand.findIndex((c) => PLAYABLE_UNIT_CATEGORIES.has(c.category));
  if (oppUnitIdx >= 0) {
    const [unit] = state.opponent.hand.splice(oppUnitIdx, 1);
    state.opponent.frontline[0] = unit;
    state.log.push({
      turn: 1,
      actor: 'opponent',
      text: `${oppName} deployed ${unit.name} to Frontline Slot 1.`,
    });
  }

  return state;
}

function cloneState(s: BattleState): BattleState {
  return structuredClone(s);
}

function getActiveUnits(side: BattleSideState): BattleCardInstance[] {
  return [...side.frontline, ...side.reserve].filter(
    (u): u is BattleCardInstance => u !== null
  );
}

function getResonanceBonus(side: BattleSideState, unit: BattleCardInstance): number {
  const allies = getActiveUnits(side);
  const sameDim = allies.filter((u) => u.uid !== unit.uid && u.dimension === unit.dimension).length;
  return sameDim > 0 && unit.mechanics.includes('Resonance') ? 14 : 0;
}

function getTerritoryBonus(state: BattleState, unit: BattleCardInstance): { atk: number; def: number } {
  if (!state.territoryCardId) return { atk: 0, def: 0 };
  const tDef = CARD_BY_ID[state.territoryCardId];
  if (tDef && tDef.dimension === unit.dimension) {
    return { atk: 12, def: 8 };
  }
  return { atk: 0, def: 0 };
}

function checkBattleOutcome(state: BattleState, checkEmptyBoard: boolean) {
  if (state.player.vp >= GAME_RULES.victoryPointsToWin) {
    state.winner = 'player';
    state.phase = 'finished';
    state.winReason = `Reached ${GAME_RULES.victoryPointsToWin} Victory Points!`;
    return;
  }
  if (state.opponent.vp >= GAME_RULES.victoryPointsToWin) {
    state.winner = 'opponent';
    state.phase = 'finished';
    state.winReason = `${state.opponent.name} reached ${GAME_RULES.victoryPointsToWin} Victory Points.`;
    return;
  }
  if (checkEmptyBoard && state.turn > 2) {
    const pUnits = getActiveUnits(state.player).length + state.player.hand.filter((c) => PLAYABLE_UNIT_CATEGORIES.has(c.category)).length;
    const oUnits = getActiveUnits(state.opponent).length + state.opponent.hand.filter((c) => PLAYABLE_UNIT_CATEGORIES.has(c.category)).length;
    if (pUnits === 0 && oUnits === 0) {
      state.winner = 'draw';
      state.phase = 'finished';
      state.winReason = 'Both players exhausted all deployable units.';
    } else if (oUnits === 0) {
      state.winner = 'player';
      state.phase = 'finished';
      state.winReason = `${state.opponent.name} cannot maintain a frontline or reserve.`;
    } else if (pUnits === 0) {
      state.winner = 'opponent';
      state.phase = 'finished';
      state.winReason = 'You cannot maintain a frontline or reserve.';
    }
  }
}

export function drawCard(state: BattleState, sideKey: 'player' | 'opponent'): BattleState {
  const s = cloneState(state);
  const side = s[sideKey];
  if (side.deckIds.length > 0 && side.hand.length < 9) {
    const nextId = side.deckIds.shift()!;
    side.hand.push(createBattleCard(nextId, sideKey === 'player' ? 'P' : 'O'));
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `${side.name} drew a card (${side.deckIds.length} left in deck).`,
    });
  }
  side.hasDrawnThisTurn = true;
  if (!side.hasChargedThisTurn) s.phase = 'charge';
  return s;
}

export function gainTurnCharge(state: BattleState, sideKey: 'player' | 'opponent'): BattleState {
  const s = cloneState(state);
  const side = s[sideKey];
  side.maxCharge = Math.min(GAME_RULES.maxCharge, side.maxCharge + 1);
  side.charge = side.maxCharge;
  side.hasChargedThisTurn = true;
  s.phase = 'deployment';
  s.log.push({
    turn: s.turn,
    actor: sideKey,
    text: `${side.name} recharged to ${side.charge}/${side.maxCharge} Aqua Charge.`,
  });
  return s;
}

export function playCardFromHand(
  state: BattleState,
  sideKey: 'player' | 'opponent',
  handUid: string,
  targetZone: 'frontline' | 'reserve' = 'frontline',
  slotIndex?: number
): BattleState {
  const s = cloneState(state);
  if (s.phase === 'finished') return s;
  const side = s[sideKey];
  const opp = s[sideKey === 'player' ? 'opponent' : 'player'];
  const idx = side.hand.findIndex((c) => c.uid === handUid);
  if (idx < 0) return s;
  const card = side.hand[idx];
  const effectiveCost = Math.min(card.cost, side.maxCharge);
  if (side.charge < effectiveCost) return s;

  if (PLAYABLE_UNIT_CATEGORIES.has(card.category)) {
    const zone = side[targetZone];
    const openIdx =
      slotIndex !== undefined && zone[slotIndex] === null
        ? slotIndex
        : zone.findIndex((slot) => slot === null);
    if (openIdx < 0) return s;
    side.hand.splice(idx, 1);
    side.charge -= effectiveCost;
    zone[openIdx] = card;
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `${side.name} deployed ${card.name} to ${targetZone === 'frontline' ? 'Frontline' : 'Reserve'} #${openIdx + 1} (${effectiveCost} Charge).`,
    });
    return s;
  }

  // Non-unit tactical cards
  side.hand.splice(idx, 1);
  side.charge -= effectiveCost;
  side.discardIds.push(card.cardId);

  if (card.category === 'Territory') {
    s.territoryCardId = card.cardId;
    s.territoryOwner = sideKey;
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `${side.name} shifted the arena to ${card.name} (${DIMENSION_MAP[card.dimension].shortName} boost).`,
    });
  } else if (card.category === 'Artifact') {
    side.charge = Math.min(GAME_RULES.maxCharge + 2, side.charge + 2);
    side.frontline.forEach((u) => {
      if (u) u.shield += 30;
    });
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `${side.name} activated Artifact ${card.name}: +2 Aqua Charge & +30 frontline shield.`,
    });
  } else if (card.category === 'Support') {
    if (side.deckIds.length > 0 && side.hand.length < 9) {
      side.hand.push(createBattleCard(side.deckIds.shift()!, sideKey === 'player' ? 'P' : 'O'));
    }
    const target = side.frontline.find((u) => u !== null) ?? side.reserve.find((u) => u !== null);
    if (target) {
      target.hp = Math.min(target.maxHp, target.hp + 35);
    }
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `${side.name} played Support ${card.name}: drew 1 card & healed ${target ? target.name : 'squad'} (+35 HP).`,
    });
  } else if (card.category === 'Equipment') {
    const target = side.frontline.find((u) => u !== null);
    if (target) {
      target.atk += 22;
      target.def += 16;
      target.maxHp += 25;
      target.hp += 25;
      target.equipmentCardId = card.cardId;
      s.log.push({
        turn: s.turn,
        actor: sideKey,
        text: `${side.name} equipped ${card.name} onto ${target.name} (+22 ATK, +16 DEF, +25 HP).`,
      });
    } else {
      s.log.push({
        turn: s.turn,
        actor: sideKey,
        text: `${side.name} used ${card.name}, but no frontline unit was present.`,
      });
    }
  } else if (card.category === 'Skill') {
    const enemyTarget = opp.frontline.find((u) => u !== null);
    const dmg = 45 + effectiveCost * 15;
    if (enemyTarget) {
      applyDamage(s, side, opp, enemyTarget, dmg, false);
      s.log.push({
        turn: s.turn,
        actor: sideKey,
        text: `${side.name} cast ${card.name} for ${dmg} tactical damage on ${enemyTarget.name}!`,
      });
    } else {
      side.frontline.forEach((u) => {
        if (u) u.shield += 40;
      });
      s.log.push({
        turn: s.turn,
        actor: sideKey,
        text: `${side.name} cast ${card.name} to reinforce frontline shields (+40).`,
      });
    }
  }

  checkBattleOutcome(s, false);
  return s;
}

function applyDamage(
  state: BattleState,
  attackerSide: BattleSideState,
  defenderSide: BattleSideState,
  target: BattleCardInstance,
  rawDamage: number,
  riftBreak: boolean
) {
  let dmg = Math.max(12, Math.round(rawDamage));
  if (target.shield > 0 && !riftBreak) {
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed;
    dmg -= absorbed;
  } else if (riftBreak && target.shield > 0) {
    target.shield = 0;
  }
  target.hp -= dmg;

  if (target.hp <= 0) {
    // Remove knocked-out unit and promote reserve if needed
    const fIdx = defenderSide.frontline.findIndex((u) => u?.uid === target.uid);
    if (fIdx >= 0) {
      defenderSide.frontline[fIdx] = null;
      const rIdx = defenderSide.reserve.findIndex((u) => u !== null);
      if (rIdx >= 0) {
        defenderSide.frontline[fIdx] = defenderSide.reserve[rIdx];
        defenderSide.reserve[rIdx] = null;
      }
    } else {
      const rIdx = defenderSide.reserve.findIndex((u) => u?.uid === target.uid);
      if (rIdx >= 0) defenderSide.reserve[rIdx] = null;
    }
    defenderSide.discardIds.push(target.cardId);
    attackerSide.vp += 1;
    state.log.push({
      turn: state.turn,
      actor: attackerSide.id,
      text: `${target.name} was knocked out! ${attackerSide.name} gains +1 VP (${attackerSide.vp}/${GAME_RULES.victoryPointsToWin}).`,
    });
  }
}

export function triggerUnitMechanic(
  state: BattleState,
  sideKey: 'player' | 'opponent',
  unitUid: string,
  action: 'awaken' | 'dimension_shift' | 'soul_link' | 'echo_return' | 'ultimate'
): BattleState {
  const s = cloneState(state);
  if (s.phase === 'finished') return s;
  const side = s[sideKey];
  const opp = s[sideKey === 'player' ? 'opponent' : 'player'];
  const unit = side.frontline.find((u) => u?.uid === unitUid);

  if (action === 'echo_return') {
    if (side.charge < 2 || side.discardIds.length === 0 || side.hand.length >= 9) return s;
    const recoveredId = side.discardIds.pop()!;
    side.charge -= 2;
    side.hand.push(createBattleCard(recoveredId, sideKey === 'player' ? 'P' : 'O'));
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `Echo Return! ${side.name} recovered ${CARD_BY_ID[recoveredId]?.name ?? recoveredId} from discard.`,
    });
    return s;
  }

  if (!unit) return s;

  if (action === 'awaken' && !unit.awakened && side.charge >= 2) {
    side.charge -= 2;
    unit.awakened = true;
    unit.atk = Math.round(unit.atk * 1.25);
    unit.def = Math.round(unit.def * 1.2);
    unit.hp = Math.min(unit.maxHp, unit.hp + Math.round(unit.maxHp * 0.25));
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `Awakening! ${unit.name} ascended (+25% ATK, +20% DEF, +25% HP).`,
    });
  } else if (action === 'dimension_shift') {
    const rIdx = side.reserve.findIndex((u) => u !== null);
    const fIdx = side.frontline.findIndex((u) => u?.uid === unit.uid);
    if (rIdx >= 0 && fIdx >= 0) {
      const swap = side.reserve[rIdx]!;
      side.reserve[rIdx] = unit;
      side.frontline[fIdx] = swap;
      if (swap.dimension !== unit.dimension) {
        side.charge = Math.min(GAME_RULES.maxCharge, side.charge + 1);
      }
      s.log.push({
        turn: s.turn,
        actor: sideKey,
        text: `Dimension Shift! ${unit.name} swapped with ${swap.name}.`,
      });
    }
  } else if (action === 'soul_link') {
    const partner = side.reserve.find((u) => u !== null);
    if (partner && side.charge >= 1) {
      side.charge -= 1;
      unit.soulLinkedToUid = partner.uid;
      unit.shield += 35;
      partner.shield += 25;
      s.log.push({
        turn: s.turn,
        actor: sideKey,
        text: `Soul Link! ${unit.name} linked with ${partner.name} (+35/+25 shields).`,
      });
    }
  } else if (action === 'ultimate' && !unit.ultimateUsed && side.charge >= 4) {
    side.charge -= 4;
    unit.ultimateUsed = true;
    unit.hasAttacked = true;
    const targets = opp.frontline.filter((u): u is BattleCardInstance => u !== null);
    const ultDmg = Math.round(unit.atk * 1.35);
    targets.forEach((t) => applyDamage(s, side, opp, t, ultDmg, true));
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `Ultimate Release! ${unit.name} unleashed ${ultDmg} Rift-Break damage across the enemy frontline!`,
    });
    checkBattleOutcome(s, false);
  }

  return s;
}

export function performAttack(
  state: BattleState,
  sideKey: 'player' | 'opponent',
  attackerUid: string,
  targetUid?: string
): BattleState {
  const s = cloneState(state);
  if (s.phase === 'finished') return s;
  const side = s[sideKey];
  const opp = s[sideKey === 'player' ? 'opponent' : 'player'];
  const attacker = side.frontline.find((u) => u?.uid === attackerUid);
  if (!attacker || attacker.hasAttacked) return s;

  s.phase = 'battle';
  const target =
    (targetUid ? opp.frontline.find((u) => u?.uid === targetUid) : null) ??
    opp.frontline.find((u) => u !== null) ??
    opp.reserve.find((u) => u !== null);

  attacker.hasAttacked = true;
  s.selectedAttackerUid = null;

  if (!target) {
    // Direct strike against empty board scores +1 VP!
    side.vp += 1;
    s.log.push({
      turn: s.turn,
      actor: sideKey,
      text: `${attacker.name} struck an open Rift lane directly! ${side.name} scores +1 VP (${side.vp}/${GAME_RULES.victoryPointsToWin}).`,
    });
    checkBattleOutcome(s, false);
    return s;
  }

  const atkTerrain = getTerritoryBonus(s, attacker);
  const defTerrain = getTerritoryBonus(s, target);
  const resonance = getResonanceBonus(side, attacker);
  const riftBreak = attacker.mechanics.includes('Rift Break');

  const raw =
    attacker.atk +
    atkTerrain.atk +
    resonance -
    Math.round((target.def + defTerrain.def) * (riftBreak ? 0.25 : 0.45));
  const finalDmg = Math.max(18, raw);

  s.log.push({
    turn: s.turn,
    actor: sideKey,
    text: `${attacker.name} attacks ${target.name} for ${finalDmg} damage${riftBreak ? ' (Rift Break)' : ''}${resonance > 0 ? ' (Resonance +14)' : ''}.`,
  });

  applyDamage(s, side, opp, target, finalDmg, riftBreak);
  checkBattleOutcome(s, false);
  return s;
}

export function endPlayerTurnAndRunAI(state: BattleState): BattleState {
  let s = cloneState(state);
  if (s.phase === 'finished') return s;

  // Reset player's attack flags for next turn
  s.player.frontline.forEach((u) => {
    if (u) u.hasAttacked = false;
  });

  // --- OPPONENT TURN ---
  s.activeSide = 'opponent';
  s.log.push({
    turn: s.turn,
    actor: 'system',
    text: `${s.opponent.name}'s turn begins.`,
  });

  s = drawCard(s, 'opponent');
  s = gainTurnCharge(s, 'opponent');

  // AI deployment: deploy units first, then useful spells
  const deployOrder = [...s.opponent.hand].sort((a, b) => {
    const aUnit = PLAYABLE_UNIT_CATEGORIES.has(a.category) ? 0 : 1;
    const bUnit = PLAYABLE_UNIT_CATEGORIES.has(b.category) ? 0 : 1;
    return aUnit - bUnit || b.cost - a.cost;
  });

  for (const card of deployOrder) {
    if (s.phase === 'finished') break;
    if (card.cost <= s.opponent.charge) {
      if (PLAYABLE_UNIT_CATEGORIES.has(card.category)) {
        if (s.opponent.frontline.some((slot) => slot === null)) {
          s = playCardFromHand(s, 'opponent', card.uid, 'frontline');
        } else if (s.opponent.reserve.some((slot) => slot === null)) {
          s = playCardFromHand(s, 'opponent', card.uid, 'reserve');
        }
      } else if (card.category === 'Territory' || card.category === 'Artifact' || card.category === 'Skill' || card.category === 'Support' || card.category === 'Equipment') {
        s = playCardFromHand(s, 'opponent', card.uid);
      }
    }
  }

  // AI occasionally awakens its strongest unit
  const strongest = s.opponent.frontline
    .filter((u): u is BattleCardInstance => u !== null && !u.awakened)
    .sort((a, b) => b.atk - a.atk)[0];
  if (strongest && s.opponent.charge >= 2) {
    s = triggerUnitMechanic(s, 'opponent', strongest.uid, 'awaken');
  }

  // AI attacks with every ready frontline unit
  const attackers = s.opponent.frontline.filter((u): u is BattleCardInstance => u !== null);
  for (const unit of attackers) {
    if (s.phase === 'finished') break;
    unit.hasAttacked = false;
    const lowestTarget = s.player.frontline
      .filter((t): t is BattleCardInstance => t !== null)
      .sort((a, b) => a.hp - b.hp)[0];
    s = performAttack(s, 'opponent', unit.uid, lowestTarget?.uid);
  }

  if (s.phase === 'finished') return s;

  // --- BACK TO PLAYER ---
  s.opponent.frontline.forEach((u) => {
    if (u) u.hasAttacked = false;
  });
  s.turn += 1;
  s.activeSide = 'player';
  s = drawCard(s, 'player');
  s = gainTurnCharge(s, 'player');
  s.phase = 'deployment';
  checkBattleOutcome(s, true);
  return s;
}
