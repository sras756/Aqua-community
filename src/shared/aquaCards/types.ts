export type DimensionId = 'celestia' | 'neon' | 'abyss' | 'earth' | 'origin';

export type CardCategory =
  | 'Character'
  | 'Creature'
  | 'Warrior'
  | 'Support'
  | 'Skill'
  | 'Equipment'
  | 'Territory'
  | 'Artifact';

export type Rarity =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'super_rare'
  | 'ultra_rare'
  | 'legendary_rare'
  | 'mythic_rare';

export type CardEdition =
  | 'standard'
  | 'holographic'
  | 'full_art'
  | 'gold_frame'
  | 'secret_edition';

export type Affinity =
  | 'Radiant'
  | 'Pulse'
  | 'Shadow'
  | 'Kinetic'
  | 'Astral'
  | 'Tide';

export type MechanicTag =
  | 'Dimension Shift'
  | 'Awakening'
  | 'Resonance'
  | 'Rift Break'
  | 'Soul Link'
  | 'Ultimate Release'
  | 'Echo Return';

export type PackType =
  | 'starter_pack'
  | 'standard_booster'
  | 'premium_booster'
  | 'collector_box'
  | 'dimension_box'
  | 'anniversary_edition';

export type RankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master'
  | 'aqua_champion';

export type BattleMode =
  | 'training'
  | 'story'
  | 'casual'
  | 'ranked'
  | 'friend'
  | 'draft'
  | 'tournament';

export type BattlePhase =
  | 'draw'
  | 'charge'
  | 'deployment'
  | 'action'
  | 'battle'
  | 'end'
  | 'finished';

export interface CardAbility {
  name: string;
  cost: number;
  power?: number;
  mechanic?: MechanicTag;
  description: string;
}

export interface CardDefinition {
  id: string; // AC-001 to AC-300
  number: number; // 1 to 300
  series: 'The First Rift — Series 001';
  name: string;
  title: string;
  family: string;
  dimension: DimensionId;
  category: CardCategory;
  rarity: Rarity;
  affinity: Affinity;
  isUnique: boolean;
  cost: number; // Aqua Charge cost (0–8)
  hp: number; // 0 for non-unit cards
  atk: number;
  def: number;
  spd: number;
  mechanics: MechanicTag[];
  mainAbility: CardAbility;
  secondaryAbility?: CardAbility;
  ultimateAbility?: CardAbility;
  rulesText: string;
  bio: string;
  linkCardId?: string;
  linkType?: 'Awakening' | 'Dimension Shift' | 'Soul Link' | 'Resonance';
  visualSeed: number;
  defaultArtVariant: number; // 0..5 crop/hue variation
}

export interface CardOverride {
  id: string;
  isPublished: boolean;
  isRetired: boolean;
  customName?: string;
  customTitle?: string;
  customHp?: number;
  customAtk?: number;
  customDef?: number;
  customSpd?: number;
  customCost?: number;
  customRulesText?: string;
  customArtworkUrl?: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export interface OwnedCardInstance {
  id: string;
  cardId: string;
  ownerUid: string;
  edition: CardEdition;
  source: string;
  transferable: boolean;
  status: 'active' | 'listed' | 'locked_trade';
  acquiredAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AquaDeck {
  id: string;
  ownerUid: string;
  name: string;
  cardIds: string[]; // Length 40 when legal
  isFavourite: boolean;
  isLegal: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlayerGameProfile {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  shards: number;
  level: number;
  xp: number;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
  featuredCardId: string;
  favouriteCardIds: string[];
  showCollectionPublic: boolean;
  showStatsPublic: boolean;
  achievements: string[];
  dailyPackClaimedDate: string;
  starterClaimed: boolean;
  storyStage: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PackOddsEntry {
  rarity: Rarity;
  label: string;
  chancePercent: number;
}

export interface PackDefinition {
  id: PackType;
  name: string;
  tagline: string;
  description: string;
  cardCount: number;
  costShards: number;
  guaranteedMinRarity: Rarity;
  guaranteedText: string;
  editionBoostPercent: number;
  odds: PackOddsEntry[];
  limitPerDay?: number;
  dimensionLockAllowed?: boolean;
  accentColor: string;
}

export interface PackHistoryEntry {
  id: string;
  ownerUid: string;
  packType: PackType;
  packName: string;
  costShards: number;
  receivedCardIds: string[];
  receivedEditions: CardEdition[];
  createdAt?: unknown;
}

export interface BattleCardInstance {
  uid: string;
  cardId: string;
  name: string;
  category: CardCategory;
  dimension: DimensionId;
  affinity: Affinity;
  rarity: Rarity;
  cost: number;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  awakened: boolean;
  hasAttacked: boolean;
  shield: number;
  equipmentCardId?: string;
  soulLinkedToUid?: string;
  mechanics: MechanicTag[];
  ultimateUsed: boolean;
}

export interface BattleSideState {
  id: 'player' | 'opponent';
  name: string;
  charge: number;
  maxCharge: number;
  vp: number;
  deckIds: string[];
  hand: BattleCardInstance[];
  frontline: (BattleCardInstance | null)[]; // 3 slots
  reserve: (BattleCardInstance | null)[]; // 3 slots
  discardIds: string[];
  hasDrawnThisTurn: boolean;
  hasChargedThisTurn: boolean;
}

export interface BattleLogEntry {
  turn: number;
  actor: 'player' | 'opponent' | 'system';
  text: string;
}

export interface BattleState {
  mode: BattleMode;
  storyStage?: number;
  turn: number;
  activeSide: 'player' | 'opponent';
  phase: BattlePhase;
  territoryCardId: string | null;
  territoryOwner: 'player' | 'opponent' | null;
  player: BattleSideState;
  opponent: BattleSideState;
  selectedAttackerUid: string | null;
  winner: 'player' | 'opponent' | 'draw' | null;
  winReason: string | null;
  log: BattleLogEntry[];
}

export interface MatchRecord {
  id: string;
  mode: BattleMode;
  status: 'active' | 'completed' | 'abandoned';
  player1Uid: string;
  player1Name: string;
  player2Uid: string;
  player2Name: string;
  winnerUid: string;
  p1Vp: number;
  p2Vp: number;
  turns: number;
  ratingDelta: number;
  xpEarned: number;
  shardsEarned: number;
  logSummary: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TradeOffer {
  id: string;
  senderUid: string;
  senderUsername: string;
  receiverUid: string;
  receiverUsername: string;
  offeredInstanceIds: string[];
  offeredCardIds: string[];
  requestedInstanceIds: string[];
  requestedCardIds: string[];
  note: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  senderConfirmed: boolean;
  receiverConfirmed: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketListing {
  id: string;
  sellerUid: string;
  sellerUsername: string;
  instanceId: string;
  cardId: string;
  edition: CardEdition;
  priceShards: number;
  feeShards: number;
  status: 'active' | 'sold' | 'cancelled' | 'expired';
  buyerUid: string;
  buyerUsername: string;
  expiresAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TournamentRecord {
  id: string;
  title: string;
  description: string;
  format: string;
  status: 'registration' | 'active' | 'completed';
  maxPlayers: number;
  prizeShards: number;
  participantUids: string[];
  participantNames: string[];
  winnerUid: string;
  winnerName: string;
  createdByUid: string;
  startsAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GameNewsItem {
  id: string;
  title: string;
  body: string;
  category: 'Expansion' | 'Balance' | 'Tournament' | 'Event' | 'System';
  authorUid: string;
  authorUsername: string;
  featuredCardId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RankTierInfo {
  id: RankTierId;
  name: string;
  minRating: number;
  maxRating: number;
  colorClass: string;
  hex: string;
}

export interface GameAchievementDef {
  id: string;
  title: string;
  description: string;
  shardReward: number;
}
