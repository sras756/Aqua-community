import heroRiftImg from '../../assets/images/aqua_cards_hero_rift_1797773015747.jpg';
import celestiaImg from '../../assets/images/dim_celestia_realm_1797773016764.jpg';
import neonImg from '../../assets/images/dim_neon_dimension_1797773017719.jpg';
import abyssImg from '../../assets/images/dim_abyss_realm_1797773017199.jpg';
import earthImg from '../../assets/images/dim_earth_dimension_1797773018790.jpg';
import originImg from '../../assets/images/dim_origin_dimension_1797773016971.jpg';
import type {
  Affinity,
  CardCategory,
  CardEdition,
  DimensionId,
  GameAchievementDef,
  MechanicTag,
  PackDefinition,
  RankTierInfo,
  Rarity,
} from './types';

export const AQUA_CARDS_BRAND = {
  gameName: 'Aqua Cards',
  parentPlatform: 'Aqua Community',
  ipOwner: 'Aqua Studio',
  seriesName: 'The First Rift — Series 001',
  tagline: 'Beyond Dimensions. Beyond Limits.',
  totalCards: 300,
  heroImage: heroRiftImg,
} as const;

export const GAME_RULES = {
  deckSize: 40,
  minPlayableUnits: 8,
  maxOrdinaryCopies: 3,
  maxUniqueCopies: 1,
  startingHand: 5,
  maxCharge: 10,
  victoryPointsToWin: 5,
  frontlineSlots: 3,
  reserveSlots: 3,
  marketFeeRate: 0.05, // 5% Aqua Shard marketplace fee
} as const;

export const PLAYABLE_UNIT_CATEGORIES: ReadonlySet<CardCategory> = new Set([
  'Character',
  'Creature',
  'Warrior',
]);

export interface DimensionMeta {
  id: DimensionId;
  name: string;
  shortName: string;
  rangeStart: number;
  rangeEnd: number;
  styleTag: string;
  description: string;
  image: string;
  accentHex: string;
  surfaceClass: string;
  textClass: string;
  borderClass: string;
  gradientClass: string;
}

export const DIMENSIONS: DimensionMeta[] = [
  {
    id: 'celestia',
    name: 'Celestia Realm',
    shortName: 'Celestia',
    rangeStart: 1,
    rangeEnd: 60,
    styleTag: 'Sacred Fantasy',
    description:
      'Floating silver sanctuaries, winged wardens, and luminous sky-borne oaths bound above the Rift.',
    image: celestiaImg,
    accentHex: '#38bdf8',
    surfaceClass: 'bg-sky-950/60',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-400/40',
    gradientClass: 'from-sky-500/20 via-blue-900/40 to-[#071120]',
  },
  {
    id: 'neon',
    name: 'Neon Dimension',
    shortName: 'Neon',
    rangeStart: 61,
    rangeEnd: 120,
    styleTag: 'Cyberpunk Pulse',
    description:
      'Rain-slicked arcologies where synthetic minds, pulse blades, and holographic syndicates wage silent wars.',
    image: neonImg,
    accentHex: '#22d3ee',
    surfaceClass: 'bg-cyan-950/60',
    textClass: 'text-cyan-300',
    borderClass: 'border-cyan-400/40',
    gradientClass: 'from-cyan-500/20 via-indigo-950/50 to-[#071120]',
  },
  {
    id: 'abyss',
    name: 'Abyss Realm',
    shortName: 'Abyss',
    rangeStart: 121,
    rangeEnd: 180,
    styleTag: 'Dark Rift',
    description:
      'Obsidian cathedrals and spectral tides haunted by shadow sentinels, eclipse fiends, and forbidden pacts.',
    image: abyssImg,
    accentHex: '#818cf8',
    surfaceClass: 'bg-indigo-950/60',
    textClass: 'text-indigo-300',
    borderClass: 'border-indigo-400/40',
    gradientClass: 'from-indigo-500/20 via-slate-950/60 to-[#071120]',
  },
  {
    id: 'earth',
    name: 'Earth Dimension',
    shortName: 'Earth',
    rangeStart: 181,
    rangeEnd: 240,
    styleTag: 'Modern Urban',
    description:
      'Contemporary harbors and twilight rooftops where human investigators confront fractures in everyday reality.',
    image: earthImg,
    accentHex: '#f59e0b',
    surfaceClass: 'bg-slate-900/70',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/40',
    gradientClass: 'from-amber-500/20 via-slate-900/50 to-[#071120]',
  },
  {
    id: 'origin',
    name: 'Origin Dimension',
    shortName: 'Origin',
    rangeStart: 241,
    rangeEnd: 300,
    styleTag: 'Cosmic Astral',
    description:
      'Primordial star-forges inhabited by architects of time, dimensional weavers, and echoes of the First Rift.',
    image: originImg,
    accentHex: '#fbbf24',
    surfaceClass: 'bg-blue-950/70',
    textClass: 'text-amber-200',
    borderClass: 'border-amber-300/45',
    gradientClass: 'from-amber-400/20 via-cyan-950/40 to-[#071120]',
  },
];

export const DIMENSION_MAP: Record<DimensionId, DimensionMeta> = DIMENSIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<DimensionId, DimensionMeta>
);

export const CARD_CATEGORIES: CardCategory[] = [
  'Character',
  'Creature',
  'Warrior',
  'Support',
  'Skill',
  'Equipment',
  'Territory',
  'Artifact',
];

export const AFFINITIES: Affinity[] = [
  'Radiant',
  'Pulse',
  'Shadow',
  'Kinetic',
  'Astral',
  'Tide',
];

export const AFFINITY_COLORS: Record<Affinity, string> = {
  Radiant: 'text-sky-300',
  Pulse: 'text-cyan-300',
  Shadow: 'text-indigo-300',
  Kinetic: 'text-amber-300',
  Astral: 'text-yellow-200',
  Tide: 'text-teal-300',
};

export interface RarityMeta {
  id: Rarity;
  label: string;
  shortLabel: string;
  targetCount: number;
  textClass: string;
  borderClass: string;
  glowClass: string;
  hex: string;
  rank: number;
}

export const RARITIES: RarityMeta[] = [
  {
    id: 'common',
    label: 'Common',
    shortLabel: 'C',
    targetCount: 90,
    textClass: 'text-slate-300',
    borderClass: 'border-slate-500/45',
    glowClass: '',
    hex: '#94a3b8',
    rank: 1,
  },
  {
    id: 'uncommon',
    label: 'Uncommon',
    shortLabel: 'U',
    targetCount: 75,
    textClass: 'text-teal-300',
    borderClass: 'border-teal-400/50',
    glowClass: 'shadow-teal-500/15',
    hex: '#2dd4bf',
    rank: 2,
  },
  {
    id: 'rare',
    label: 'Rare',
    shortLabel: 'R',
    targetCount: 60,
    textClass: 'text-sky-300',
    borderClass: 'border-sky-400/60',
    glowClass: 'shadow-sky-500/20',
    hex: '#38bdf8',
    rank: 3,
  },
  {
    id: 'super_rare',
    label: 'Super Rare',
    shortLabel: 'SR',
    targetCount: 36,
    textClass: 'text-cyan-200',
    borderClass: 'border-cyan-300/70',
    glowClass: 'shadow-cyan-400/25',
    hex: '#22d3ee',
    rank: 4,
  },
  {
    id: 'ultra_rare',
    label: 'Ultra Rare',
    shortLabel: 'UR',
    targetCount: 21,
    textClass: 'text-indigo-200',
    borderClass: 'border-indigo-300/75',
    glowClass: 'shadow-indigo-400/30',
    hex: '#a5b4fc',
    rank: 5,
  },
  {
    id: 'legendary_rare',
    label: 'Legendary Rare',
    shortLabel: 'LR',
    targetCount: 12,
    textClass: 'text-amber-300',
    borderClass: 'border-amber-300/80',
    glowClass: 'shadow-amber-400/30',
    hex: '#fbbf24',
    rank: 6,
  },
  {
    id: 'mythic_rare',
    label: 'Mythic Rare',
    shortLabel: 'MR',
    targetCount: 6,
    textClass: 'text-yellow-100',
    borderClass: 'border-amber-200/90',
    glowClass: 'shadow-amber-300/40',
    hex: '#fde68a',
    rank: 7,
  },
];

export const RARITY_MAP: Record<Rarity, RarityMeta> = RARITIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<Rarity, RarityMeta>
);

export const EDITIONS: { id: CardEdition; label: string; multiplier: number }[] = [
  { id: 'standard', label: 'Standard', multiplier: 1 },
  { id: 'holographic', label: 'Holographic', multiplier: 1.5 },
  { id: 'full_art', label: 'Full Art', multiplier: 2.2 },
  { id: 'gold_frame', label: 'Gold Frame', multiplier: 3.4 },
  { id: 'secret_edition', label: 'Secret Edition', multiplier: 5 },
];

export const EDITION_MAP: Record<CardEdition, { id: CardEdition; label: string; multiplier: number }> =
  EDITIONS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<CardEdition, { id: CardEdition; label: string; multiplier: number }>
  );

export const MECHANICS_GLOSSARY: { tag: MechanicTag; summary: string }[] = [
  {
    tag: 'Dimension Shift',
    summary: 'Swap a deployed unit with a reserve ally from another realm and gain +1 Aqua Charge once per turn.',
  },
  {
    tag: 'Awakening',
    summary: 'Pay 2 Aqua Charge to awaken a unit, restoring 20% HP and raising ATK/DEF until leaving play.',
  },
  {
    tag: 'Resonance',
    summary: 'Gain bonus attack or shield when at least two allies share the same dimension or affinity.',
  },
  {
    tag: 'Rift Break',
    summary: 'Pierce through enemy defense shields to deal extra unblocked damage against guarded targets.',
  },
  {
    tag: 'Soul Link',
    summary: 'Bind a unit to an adjacent reserve ally, sharing a protective barrier when attacked.',
  },
  {
    tag: 'Ultimate Release',
    summary: 'Once per match per unit at 4+ Aqua Charge, unleash a signature high-impact dimensional burst.',
  },
  {
    tag: 'Echo Return',
    summary: 'Recover a defeated card from discard back to hand when tactical conditions are fulfilled.',
  },
];

export const RANK_TIERS: RankTierInfo[] = [
  { id: 'bronze', name: 'Bronze', minRating: 0, maxRating: 999, colorClass: 'text-amber-600 dark:text-amber-500', hex: '#b45309' },
  { id: 'silver', name: 'Silver', minRating: 1000, maxRating: 1199, colorClass: 'text-slate-300', hex: '#cbd5e1' },
  { id: 'gold', name: 'Gold', minRating: 1200, maxRating: 1399, colorClass: 'text-amber-300', hex: '#fbbf24' },
  { id: 'platinum', name: 'Platinum', minRating: 1400, maxRating: 1599, colorClass: 'text-cyan-300', hex: '#22d3ee' },
  { id: 'diamond', name: 'Diamond', minRating: 1600, maxRating: 1849, colorClass: 'text-sky-300', hex: '#38bdf8' },
  { id: 'master', name: 'Master', minRating: 1850, maxRating: 2099, colorClass: 'text-indigo-300', hex: '#818cf8' },
  { id: 'aqua_champion', name: 'Aqua Champion', minRating: 2100, maxRating: 99999, colorClass: 'text-yellow-200', hex: '#fef08a' },
];

export function getRankTier(rating: number): RankTierInfo {
  for (let i = RANK_TIERS.length - 1; i >= 0; i -= 1) {
    if (rating >= RANK_TIERS[i].minRating) return RANK_TIERS[i];
  }
  return RANK_TIERS[0];
}

export const PACK_DEFINITIONS: PackDefinition[] = [
  {
    id: 'starter_pack',
    name: 'Starter Pack',
    tagline: 'First Rift Initiation',
    description:
      'One-time complimentary 12-card initiation set containing balanced playable units and supports across the five dimensions.',
    cardCount: 12,
    costShards: 0,
    guaranteedMinRarity: 'rare',
    guaranteedText: '1 guaranteed Rare+ & 8 playable units',
    editionBoostPercent: 8,
    accentColor: '#38bdf8',
    odds: [
      { rarity: 'common', label: 'Common', chancePercent: 50 },
      { rarity: 'uncommon', label: 'Uncommon', chancePercent: 30 },
      { rarity: 'rare', label: 'Rare', chancePercent: 16 },
      { rarity: 'super_rare', label: 'Super Rare', chancePercent: 4 },
    ],
  },
  {
    id: 'standard_booster',
    name: 'Standard Booster Pack',
    tagline: 'Series 001 Core Pull',
    description:
      'Ten Series 001 cards spanning Celestia, Neon, Abyss, Earth, and Origin with full rarity odds clearly disclosed.',
    cardCount: 10,
    costShards: 120,
    guaranteedMinRarity: 'uncommon',
    guaranteedText: '1 guaranteed Rare or higher on slot 10',
    editionBoostPercent: 12,
    accentColor: '#22d3ee',
    odds: [
      { rarity: 'common', label: 'Common', chancePercent: 50 },
      { rarity: 'uncommon', label: 'Uncommon', chancePercent: 28 },
      { rarity: 'rare', label: 'Rare', chancePercent: 13 },
      { rarity: 'super_rare', label: 'Super Rare', chancePercent: 5.5 },
      { rarity: 'ultra_rare', label: 'Ultra Rare', chancePercent: 2.3 },
      { rarity: 'legendary_rare', label: 'Legendary Rare', chancePercent: 0.9 },
      { rarity: 'mythic_rare', label: 'Mythic Rare', chancePercent: 0.3 },
    ],
  },
  {
    id: 'premium_booster',
    name: 'Premium Booster',
    tagline: 'Elevated Rift Yield',
    description:
      'Ten high-signal Series 001 cards featuring elevated Super Rare and edition finish chances.',
    cardCount: 10,
    costShards: 260,
    guaranteedMinRarity: 'super_rare',
    guaranteedText: '1 guaranteed Super Rare+ & higher holo rate',
    editionBoostPercent: 28,
    accentColor: '#818cf8',
    odds: [
      { rarity: 'common', label: 'Common', chancePercent: 25 },
      { rarity: 'uncommon', label: 'Uncommon', chancePercent: 32 },
      { rarity: 'rare', label: 'Rare', chancePercent: 23 },
      { rarity: 'super_rare', label: 'Super Rare', chancePercent: 11 },
      { rarity: 'ultra_rare', label: 'Ultra Rare', chancePercent: 5.2 },
      { rarity: 'legendary_rare', label: 'Legendary Rare', chancePercent: 2.8 },
      { rarity: 'mythic_rare', label: 'Mythic Rare', chancePercent: 1.0 },
    ],
  },
  {
    id: 'collector_box',
    name: 'Collector Box',
    tagline: 'Three-Pack Archive Vault',
    description:
      'Thirty curated pulls in one vault session with guaranteed Ultra Rare or higher chase card and Gold Frame roll.',
    cardCount: 30,
    costShards: 680,
    guaranteedMinRarity: 'ultra_rare',
    guaranteedText: '1 guaranteed Ultra Rare+ & 2 Rare+ bonus slots',
    editionBoostPercent: 36,
    accentColor: '#fbbf24',
    odds: [
      { rarity: 'common', label: 'Common', chancePercent: 35 },
      { rarity: 'uncommon', label: 'Uncommon', chancePercent: 30 },
      { rarity: 'rare', label: 'Rare', chancePercent: 19 },
      { rarity: 'super_rare', label: 'Super Rare', chancePercent: 9 },
      { rarity: 'ultra_rare', label: 'Ultra Rare', chancePercent: 4 },
      { rarity: 'legendary_rare', label: 'Legendary Rare', chancePercent: 2.1 },
      { rarity: 'mythic_rare', label: 'Mythic Rare', chancePercent: 0.9 },
    ],
  },
  {
    id: 'dimension_box',
    name: 'Dimension Box',
    tagline: 'Focused Realm Signal',
    description:
      'Twelve cards exclusively pulled from one chosen dimension — ideal for refining Resonance and mono-realm decks.',
    cardCount: 12,
    costShards: 320,
    guaranteedMinRarity: 'rare',
    guaranteedText: '100% chosen dimension + 1 guaranteed Rare+',
    editionBoostPercent: 22,
    dimensionLockAllowed: true,
    accentColor: '#2dd4bf',
    odds: [
      { rarity: 'common', label: 'Common', chancePercent: 40 },
      { rarity: 'uncommon', label: 'Uncommon', chancePercent: 30 },
      { rarity: 'rare', label: 'Rare', chancePercent: 17 },
      { rarity: 'super_rare', label: 'Super Rare', chancePercent: 7.5 },
      { rarity: 'ultra_rare', label: 'Ultra Rare', chancePercent: 3.3 },
      { rarity: 'legendary_rare', label: 'Legendary Rare', chancePercent: 1.6 },
      { rarity: 'mythic_rare', label: 'Mythic Rare', chancePercent: 0.6 },
    ],
  },
  {
    id: 'anniversary_edition',
    name: 'Anniversary Edition',
    tagline: 'Aqua Studio Commemorative',
    description:
      'Limited commemorative 10-card archive pack celebrating Series 001 with boosted Full Art and Secret Edition finishes.',
    cardCount: 10,
    costShards: 450,
    guaranteedMinRarity: 'ultra_rare',
    guaranteedText: '1 guaranteed Ultra Rare+ & 1 Full Art+ edition',
    editionBoostPercent: 52,
    accentColor: '#fde68a',
    odds: [
      { rarity: 'common', label: 'Common', chancePercent: 15 },
      { rarity: 'uncommon', label: 'Uncommon', chancePercent: 25 },
      { rarity: 'rare', label: 'Rare', chancePercent: 28 },
      { rarity: 'super_rare', label: 'Super Rare', chancePercent: 16 },
      { rarity: 'ultra_rare', label: 'Ultra Rare', chancePercent: 9 },
      { rarity: 'legendary_rare', label: 'Legendary Rare', chancePercent: 5 },
      { rarity: 'mythic_rare', label: 'Mythic Rare', chancePercent: 2 },
    ],
  },
];

export const PACK_MAP: Record<string, PackDefinition> = PACK_DEFINITIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, PackDefinition>
);

export const GAME_ACHIEVEMENTS: GameAchievementDef[] = [
  { id: 'first_pull', title: 'Rift Initiated', description: 'Claim your Starter Pack or open your first pack.', shardReward: 80 },
  { id: 'collector_25', title: 'Archivist Novice', description: 'Collect 25 unique Series 001 cards.', shardReward: 120 },
  { id: 'collector_100', title: 'Multiverse Keeper', description: 'Collect 100 unique Series 001 cards.', shardReward: 250 },
  { id: 'first_deck', title: 'Tactical Blueprint', description: 'Save your first legal 40-card deck.', shardReward: 100 },
  { id: 'first_win', title: 'First Victory', description: 'Win any Aqua Combat match.', shardReward: 100 },
  { id: 'win_streak_3', title: 'Unbroken Surge', description: 'Reach a 3-match win streak.', shardReward: 150 },
  { id: 'first_trade', title: 'Dimensional Broker', description: 'Complete a player-to-player trade.', shardReward: 120 },
  { id: 'mythic_pull', title: 'Origin Witness', description: 'Obtain a Mythic Rare card.', shardReward: 200 },
];

export const STORY_STAGES = [
  { stage: 1, title: 'Threshold of Celestia', dimension: 'celestia' as DimensionId, opponentName: 'Squire Valen', rewardShards: 90, difficulty: 'Novice' },
  { stage: 2, title: 'Rain Over Sector 9', dimension: 'neon' as DimensionId, opponentName: 'Cipher Unit K-7', rewardShards: 110, difficulty: 'Standard' },
  { stage: 3, title: 'Choir of Obsidian', dimension: 'abyss' as DimensionId, opponentName: 'Vesper the Hollow', rewardShards: 130, difficulty: 'Adept' },
  { stage: 4, title: 'Harbor Fracture', dimension: 'earth' as DimensionId, opponentName: 'Inspector Ren', rewardShards: 150, difficulty: 'Veteran' },
  { stage: 5, title: 'The First Astrolabe', dimension: 'origin' as DimensionId, opponentName: 'Solstice Weaver', rewardShards: 220, difficulty: 'Master' },
];
