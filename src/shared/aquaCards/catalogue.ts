import type {
  Affinity,
  CardCategory,
  CardDefinition,
  DimensionId,
  MechanicTag,
  Rarity,
} from './types';

/**
 * Official Series 001: The First Rift — Complete 300-card original IP catalogue.
 * Exact distribution across 5 dimensions (60 cards each):
 *   Celestia Realm  : AC-001 to AC-060
 *   Neon Dimension  : AC-061 to AC-120
 *   Abyss Realm     : AC-121 to AC-180
 *   Earth Dimension : AC-181 to AC-240
 *   Origin Dimension: AC-241 to AC-300
 *
 * Exact global rarity totals (300 cards total):
 *   common: 90 | uncommon: 75 | rare: 60 | super_rare: 36 | ultra_rare: 21 | legendary_rare: 12 | mythic_rare: 6
 */

interface DimensionBlueprint {
  id: DimensionId;
  offset: number;
  label: string;
  primaryAffinities: Affinity[];
  prefixes: string[];
  roots: string[];
  titles: string[];
  families: string[];
  nonUnitNames: Record<'Support' | 'Skill' | 'Equipment' | 'Territory' | 'Artifact', string[]>;
  loreTemplate: (name: string, family: string, cat: CardCategory) => string;
}

const BLUEPRINTS: DimensionBlueprint[] = [
  {
    id: 'celestia',
    offset: 1,
    label: 'Celestia Realm',
    primaryAffinities: ['Radiant', 'Tide', 'Astral'],
    prefixes: [
      'Aurelia', 'Seraph', 'Sorael', 'Lyra', 'Caelum', 'Valen', 'Elowen', 'Kaelith',
      'Isera', 'Thalios', 'Mirelle', 'Orian', 'Vaelis', 'Selene', 'Alaris', 'Nyxia',
      'Solenne', 'Dorian', 'Caelith', 'Fiora',
    ],
    roots: [
      'Dawnwing', 'Skyward', 'Sunveil', 'Cloudbreaker', 'Starcrest', 'Galeheart',
      'Silverlance', 'Haloframe', 'Brightspire', 'Mistfeather', 'Prismguard', 'Aetherborne',
    ],
    titles: [
      'Skyward Sentinel', 'Sanctuary Oathkeeper', 'Chorus Weaver', 'Vanguard of Spires',
      'Radiant Arbiter', 'Cloudsea Lancer', 'Halo Chronicler', 'Keeper of Dawn',
      'Aether Tactician', 'Sovereign of Light', 'Citadel Herald', 'Whispering Seraph',
    ],
    families: ['House Solis', 'Silver Choir', 'Spire Order', 'Gale Kin', 'Sanctum Guild'],
    nonUnitNames: {
      Support: ['Skybridge Dispatch', 'Choir of Mending', 'Citadel Envoy', 'Cloudwright Aid', 'Dawn Supply', 'Sanctuary Beacon'],
      Skill: ['Solar Judgement', 'Featherstep Feint', 'Prism Refraction', 'Radiant Gale', 'Aether Lance', 'Luminous Ward', 'Vaulting Strike'],
      Equipment: ['Silverwing Halberd', 'Sunweave Mantle', 'Spire Aegis', 'Halo Pauldrons', 'Crested Bow', 'Zephyr Greaves'],
      Territory: ['Floating Sanctum', 'Azure Spire Court', 'Cascade Terrace', 'Sunlit Cloudsea', 'Oathkeeper Garden', 'First Choir Hall'],
      Artifact: ['Feather of First Dawn', 'Chalice of Still Sky', 'Astrolabe Pendant', 'Sunshard Compass', 'Bell of Eternity'],
    },
    loreTemplate: (name, family, cat) =>
      `${name} serves the ${family} above the silver waterfalls of Celestia Realm, preserving balance between drifting islands as a sworn ${cat.toLowerCase()}.`,
  },
  {
    id: 'neon',
    offset: 61,
    label: 'Neon Dimension',
    primaryAffinities: ['Pulse', 'Tide', 'Kinetic'],
    prefixes: [
      'Kira', 'Vex', 'Juno', 'Renji', 'Zara', 'Taro', 'Mina', 'Draven',
      'Sato', 'Nova', 'Cinder', 'Riku', 'Hana', 'Corvus', 'Echo', 'Nori',
      'Axel', 'Yuki', 'Kuro', 'Sable',
    ],
    roots: [
      'Circuit', 'Pulseblade', 'Synapse', 'Gridrunner', 'Overclock', 'Voltline',
      'Datastream', 'Mirage', 'Vector', 'Arcwire', 'Cipher', 'Glassjack',
    ],
    titles: [
      'Rainline Operator', 'Neural Courier', 'Syndicate Breaker', 'Arc-Grid Specialist',
      'Hologram Tactician', 'Zero-Ping Duelist', 'Cybernetic Enforcer', 'Sub-Level Broker',
      'Pulseframe Architect', 'Nightfall Hacksmith', 'Skybridge Phantom', 'Core Decryptor',
    ],
    families: ['Sector Nine', 'Pulse Syndicate', 'Glass Collective', 'Helix Foundry', 'Rainline Unit'],
    nonUnitNames: {
      Support: ['Drone Relay', 'Signal Patch', 'Street Med-Link', 'Firewall Analyst', 'Blackout Broker', 'Metro Operator'],
      Skill: ['EMP Cascade', 'Ghost Protocol', 'Overclock Burst', 'Laser Ricochet', 'Data Sever', 'Subroutine Shift', 'Neon Mirage'],
      Equipment: ['Monowire Katana', 'Optical Raincoat', 'Arc-Shield Bracer', 'Synapse Visor', 'Ion Thruster Boots', 'Pulse Carbine'],
      Territory: ['Rain-Slicked Skybridge', 'Sector Nine Plaza', 'Holo-Market Alley', 'Core Server Vault', 'Subway Conduit', 'Monolith Roof'],
      Artifact: ['Source Key Drive', 'Prism Memory Chip', 'Zero-Latency Core', 'Quantum ID Tag', 'First Pulse Cell'],
    },
    loreTemplate: (name, family, cat) =>
      `Recorded across Sector Nine under the rain canopy, ${name} executes high-frequency directives for ${family} as an unregistered ${cat.toLowerCase()}.`,
  },
  {
    id: 'abyss',
    offset: 121,
    label: 'Abyss Realm',
    primaryAffinities: ['Shadow', 'Tide', 'Astral'],
    prefixes: [
      'Malakor', 'Vesper', 'Noctis', 'Lilithra', 'Morvath', 'Umbra', 'Caelor', 'Sable',
      'Ravenous', 'Orpheus', 'Kestrel', 'Thren', 'Erebus', 'Nereia', 'Vorian', 'Dusk',
      'Sephyra', 'Graven', 'Asher', 'Vane',
    ],
    roots: [
      'Nightveil', 'Hollowfang', 'Graveborn', 'Duskblade', 'Obsidian', 'Wraithsong',
      'Cinderash', 'Mireclaw', 'Voidstep', 'Eclipse', 'Shardbound', 'Bleakhorn',
    ],
    titles: [
      'Cathedral Warden', 'Bearer of Ash', 'Spectral Knight', 'Pact Weaver',
      'Obsidian Sentinel', 'Lantern of Woe', 'Echo Revenant', 'Dusk Inquisitor',
      'Riftbound Harvester', 'Curse Breaker', 'Hollow Champion', 'Abyssal Scribe',
    ],
    families: ['Obsidian Choir', 'Hollow Pact', 'Cinder March', 'Umbral Court', 'Dusk Order'],
    nonUnitNames: {
      Support: ['Lantern Guide', 'Ashen Confessor', 'Crypt Archivist', 'Wraith Messenger', 'Shroud Mender', 'Sable Herald'],
      Skill: ['Eclipse Rend', 'Soul Siphon', 'Abyssal Chain', 'Obsidian Spike', 'Umbral Fade', 'Hex of Stillness', 'Rift Toll'],
      Equipment: ['Nightiron Glaive', 'Shroud Cloak', 'Crystalthorn Armor', 'Lantern of Embers', 'Hollow Signet', 'Revenant Mask'],
      Territory: ['Obsidian Cathedral', 'Cracked Rift Bridge', 'Cavern of Sighs', 'Ashen Spire Base', 'Violet Flame Vault', 'Silent Chasm'],
      Artifact: ['Crown of Shattered Dusk', 'Hourglass of Ash', 'Binding Reliquary', 'Tear of the Abyss', 'Cursed Monolith Shard'],
    },
    loreTemplate: (name, family, cat) =>
      `Carved from violet flame and drifting obsidian, ${name} upholds the ancient vows of ${family} in the silent chasms of Abyss Realm as a feared ${cat.toLowerCase()}.`,
  },
  {
    id: 'earth',
    offset: 181,
    label: 'Earth Dimension',
    primaryAffinities: ['Kinetic', 'Radiant', 'Tide'],
    prefixes: [
      'Haruto', 'Maya', 'Kenji', 'Elena', 'Daiki', 'Mei', 'Leo', 'Aoi',
      'Rina', 'Tomas', 'Sora', 'Natsuki', 'Hinata', 'Marco', 'Kana', 'Emi',
      'Shun', 'Claire', 'Yuto', 'Fumiko',
    ],
    roots: [
      'Harbor', 'Compass', 'Crosswalk', 'Kite', 'Bellwether', 'Transit',
      'Lantern', 'Breakwater', 'Chronicle', 'Rooftop', 'Monsoon', 'Horizon',
    ],
    titles: [
      'Rift Investigator', 'Rooftop Spotter', 'Harbor Analyst', 'Archive Student',
      'Twilight Courier', 'Metro Tactician', 'Relic Appraiser', 'Street Protector',
      'Signal Researcher', 'Evening Watchman', 'Coastal Warden', 'City Chronicler',
    ],
    families: ['Harbor Division', 'Twilight Bureau', 'Eastline Club', 'Civic Archive', 'Coastal Watch'],
    nonUnitNames: {
      Support: ['Field Medic Van', 'Station Dispatch', 'Archive Librarian', 'Harbor Lookout', 'Coffee Break Strategist', 'Weather Observer'],
      Skill: ['Sudden Evade', 'Flash Snapshot', 'Counter Tactician', 'Breakwater Guard', 'Split-Second Dash', 'Compass Bearing', 'Signal Flare'],
      Equipment: ['Brass Rift Compass', 'Reinforced Trenchcoat', 'Grapple Anchor', 'Carbon Baton', 'Polaroid Scanner', 'Harbor Radio'],
      Territory: ['Twilight Rooftop', 'Harbor Overlook', 'Rainy Train Platform', 'Civic Observatory', 'Old Lighthouse Pier', 'Downtown Crossing'],
      Artifact: ['Grandfather Chronometer', 'Cracked Sky Lens', 'Folded Paper Crane', 'Seaside Seal Stone', 'Red String Ledger'],
    },
    loreTemplate: (name, family, cat) =>
      `Stationed overlooking the glittering twilight harbor, ${name} works alongside ${family} to catalogue subtle dimensional cracks as a dedicated ${cat.toLowerCase()}.`,
  },
  {
    id: 'origin',
    offset: 241,
    label: 'Origin Dimension',
    primaryAffinities: ['Astral', 'Radiant', 'Shadow'],
    prefixes: [
      'Astrea', 'Chronos', 'Solstice', 'Aetheris', 'Vaeloria', 'Lyricon', 'Phaedra', 'Orin',
      'Eternis', 'Zenith', 'Kalyx', 'Seren', 'Icarus', 'Opaline', 'Veritas', 'Luminos',
      'Celes', 'Hyperia', 'Axion', 'Thaleia',
    ],
    roots: [
      'Astrolabe', 'Starforge', 'Genesis', 'Continuum', 'Meridian', 'Primeval',
      'Celestial', 'Nebula', 'Concord', 'Solstice', 'Equinox', 'Parallax',
    ],
    titles: [
      'Prime Weaver', 'Forge Architect', 'Keeper of Rings', 'Epoch Sentinel',
      'Concord Arbiter', 'Astral Sculptor', 'Horizon Witness', 'Reality Binder',
      'Starcore Guardian', 'First Rift Sovereign', 'Void Calibrator', 'Timeless Oracle',
    ],
    families: ['First Concord', 'Starforge Circle', 'Ring Architects', 'Epoch Keepers', 'Zero Choir'],
    nonUnitNames: {
      Support: ['Astrolabe Tuner', 'Nebula Scribe', 'Epoch Conduit', 'Ring Attendant', 'Meridian Envoy', 'Starlight Tender'],
      Skill: ['Orbital Align', 'Timefold Echo', 'Cosmic Pulse', 'Gravity Loom', 'Genesis Flare', 'Rift Convergence', 'Void Rewrite'],
      Equipment: ['Golden Orrery', 'Continuum Mantle', 'Stardust Blade', 'Aether Ring', 'Parallax Crown', 'Epoch Scepter'],
      Territory: ['Star-Forge Horizon', 'Hall of Rings', 'Zero Meridian', 'Nebula Cradle', 'First Rift Altar', 'Timeless Axis'],
      Artifact: ['Core of the First Rift', 'Seed of Five Realms', 'Infinite Astrolabe', 'Prism of Origin', 'Astral Covenant'],
    },
    loreTemplate: (name, family, cat) =>
      `Suspended within the concentric gold and cyan rings of the Star-Forge, ${name} shapes the equilibrium of all five realms for ${family} as a primordial ${cat.toLowerCase()}.`,
  },
];

// Per-dimension exact rarity distribution:
// 18 common + 15 uncommon + 12 rare + 7 super_rare + 4 ultra_rare + 2 legendary_rare + 1 mythic_rare = 59
// Plus +1 extra slot per dimension to hit global totals exactly:
// global: common=90 (18*5), uncommon=75 (15*5), rare=60 (12*5), super_rare=36 (7*5 + 1),
//         ultra_rare=21 (4*5 + 1), legendary_rare=12 (2*5 + 2), mythic_rare=6 (1*5 + 1)
function buildDimensionRarities(dimIdx: number): Rarity[] {
  const list: Rarity[] = [];
  for (let i = 0; i < 18; i++) list.push('common');
  for (let i = 0; i < 15; i++) list.push('uncommon');
  for (let i = 0; i < 12; i++) list.push('rare');
  for (let i = 0; i < 7; i++) list.push('super_rare');
  for (let i = 0; i < 4; i++) list.push('ultra_rare');
  for (let i = 0; i < 2; i++) list.push('legendary_rare');
  list.push('mythic_rare');

  // 60th card allocation across 5 dimensions:
  // dim 0 (celestia): +super_rare
  // dim 1 (neon):     +ultra_rare
  // dim 2 (abyss):    +legendary_rare
  // dim 3 (earth):    +legendary_rare
  // dim 4 (origin):   +mythic_rare
  const bonus: Rarity[] = [
    'super_rare',
    'ultra_rare',
    'legendary_rare',
    'legendary_rare',
    'mythic_rare',
  ];
  list.push(bonus[dimIdx]);
  return list;
}

// Per-dimension category mix (total 60):
// 14 Character, 10 Warrior, 10 Creature, 6 Support, 7 Skill, 5 Equipment, 4 Territory, 4 Artifact = 60
// Units = 34/60 (56.7%) so decks always have strong playable variety.
const CATEGORY_SEQUENCE: CardCategory[] = [
  'Character', 'Warrior', 'Creature', 'Character', 'Warrior', 'Creature',
  'Support', 'Skill', 'Equipment', 'Territory',
  'Character', 'Warrior', 'Creature', 'Character', 'Warrior', 'Creature',
  'Support', 'Skill', 'Equipment', 'Artifact',
  'Character', 'Warrior', 'Creature', 'Character', 'Warrior', 'Creature',
  'Support', 'Skill', 'Equipment', 'Territory',
  'Character', 'Warrior', 'Creature', 'Character', 'Warrior', 'Creature',
  'Support', 'Skill', 'Equipment', 'Artifact',
  'Character', 'Warrior', 'Creature', 'Character', 'Warrior', 'Creature',
  'Support', 'Skill', 'Equipment', 'Territory',
  'Character', 'Warrior', 'Creature', 'Character', 'Skill', 'Support',
  'Skill', 'Territory', 'Artifact', 'Artifact',
];

const ALL_MECHANICS: MechanicTag[] = [
  'Dimension Shift',
  'Awakening',
  'Resonance',
  'Rift Break',
  'Soul Link',
  'Ultimate Release',
  'Echo Return',
];

function deterministicHash(seed: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

function buildBalancedUnitStats(
  rarity: Rarity,
  category: CardCategory,
  cost: number,
  hash: number
): { hp: number; atk: number; def: number; spd: number } {
  // Intentionally non-pay-to-win: rarity mainly widens tactical flexibility/mechanics,
  // while raw stats stay tightly scaled to Aqua Charge cost.
  const baseBudget = 160 + cost * 38;
  const rarityNudge =
    rarity === 'mythic_rare'
      ? 14
      : rarity === 'legendary_rare'
        ? 10
        : rarity === 'ultra_rare'
          ? 7
          : rarity === 'super_rare'
            ? 4
            : 0;
  const variance = (hash % 15) - 7;
  const total = baseBudget + rarityNudge + variance;

  const isWarrior = category === 'Warrior';
  const isCreature = category === 'Creature';
  const hp = Math.round(total * (isCreature ? 0.50 : isWarrior ? 0.44 : 0.46));
  const atk = Math.round((total - hp) * (isWarrior ? 0.48 : isCreature ? 0.43 : 0.40));
  const def = Math.round((total - hp) * (isCreature ? 0.31 : 0.30));
  const spd = Math.max(12, Math.round(45 + cost * 5 + (hash % 24)));
  return { hp: Math.max(85, hp), atk: Math.max(24, atk), def: Math.max(16, def), spd };
}

function generateCatalogue(): CardDefinition[] {
  const cards: CardDefinition[] = [];
  const usedNames = new Set<string>();

  BLUEPRINTS.forEach((bp, dimIdx) => {
    const rarities = buildDimensionRarities(dimIdx);
    const nonUnitCursor: Record<'Support' | 'Skill' | 'Equipment' | 'Territory' | 'Artifact', number> = {
      Support: 0,
      Skill: 0,
      Equipment: 0,
      Territory: 0,
      Artifact: 0,
    };

    for (let i = 0; i < 60; i++) {
      const cardNumber = bp.offset + i;
      const cardId = `AC-${String(cardNumber).padStart(3, '0')}`;
      const category = CATEGORY_SEQUENCE[i];
      const rarity = rarities[i];
      const h = deterministicHash(cardNumber * 7919 + dimIdx * 31);
      const isUnit = category === 'Character' || category === 'Warrior' || category === 'Creature';

      let name = '';
      if (isUnit) {
        const prefix = bp.prefixes[i % bp.prefixes.length];
        const root = bp.roots[(i + Math.floor(i / 4) + dimIdx) % bp.roots.length];
        name = `${prefix} ${root}`;
        let bump = 0;
        while (usedNames.has(name)) {
          bump += 1;
          name = `${bp.prefixes[(i + bump) % bp.prefixes.length]} ${bp.roots[(i + bump * 2) % bp.roots.length]}`;
        }
      } else {
        const pool = bp.nonUnitNames[category];
        const cursor = nonUnitCursor[category];
        nonUnitCursor[category] += 1;
        const rawName = pool[cursor % pool.length];
        name = usedNames.has(rawName) ? `${rawName} II` : rawName;
      }
      usedNames.add(name);

      const affinity = bp.primaryAffinities[h % bp.primaryAffinities.length];
      const family = bp.families[(h >>> 3) % bp.families.length];
      const title = bp.titles[(h >>> 5) % bp.titles.length];
      const isUnique = rarity === 'legendary_rare' || rarity === 'mythic_rare';

      // Balanced charge curve (0 to 7)
      const cost = isUnit
        ? Math.min(7, Math.max(1, 1 + (h % 5) + (rarity === 'mythic_rare' || rarity === 'legendary_rare' ? 1 : 0)))
        : category === 'Territory' || category === 'Artifact'
          ? 2 + (h % 3)
          : 1 + (h % 3);

      const stats = isUnit
        ? buildBalancedUnitStats(rarity, category, cost, h)
        : { hp: 0, atk: 0, def: 0, spd: 0 };

      const mech1 = ALL_MECHANICS[h % ALL_MECHANICS.length];
      const mech2 = ALL_MECHANICS[(h + 3) % ALL_MECHANICS.length];
      const mechanics: MechanicTag[] =
        rarity === 'common'
          ? [mech1]
          : rarity === 'uncommon' || rarity === 'rare'
            ? [mech1]
            : [mech1, mech2 === mech1 ? 'Resonance' : mech2];

      const mainAbilityName = isUnit
        ? `${bp.roots[i % bp.roots.length]} Strike`
        : category === 'Equipment'
          ? `Equip: ${name}`
          : category === 'Territory'
            ? `Domain: ${name}`
            : name;

      const mainPower = isUnit ? Math.max(18, Math.round(stats.atk * 0.92)) : undefined;

      const mainAbility = {
        name: mainAbilityName,
        cost: 0,
        power: mainPower,
        mechanic: mechanics[0],
        description: isUnit
          ? `Deal ${mainPower} ${affinity} damage. Triggers ${mechanics[0]} synergy when conditions align.`
          : category === 'Equipment'
            ? `Attach to an allied frontline unit: grants +22 ATK, +16 DEF, and +25 Max HP.`
            : category === 'Skill'
              ? `Instant tactical surge: deals ${45 + cost * 15} damage to the enemy frontline or grants +40 shield.`
              : category === 'Support'
                ? `Draw 1 card and restore +35 HP to your lowest-health frontline unit.`
                : category === 'Territory'
                  ? `Sets the active Rift Territory: ${bp.label} allies gain +12 ATK and +8 DEF each turn.`
                  : `Generates +2 Aqua Charge this turn and shields your frontline for +30.`,
      };

      const secondaryAbility =
        isUnit && (rarity === 'rare' || rarity === 'super_rare' || rarity === 'ultra_rare' || isUnique)
          ? {
              name: `${affinity} Pulse`,
              cost: 2,
              power: Math.round(stats.atk * 1.15),
              mechanic: mechanics[mechanics.length - 1],
              description: `Spend 2 Charge to trigger ${mechanics[mechanics.length - 1]}, dealing boosted damage and fortifying shield by 20.`,
            }
          : undefined;

      const ultimateAbility =
        isUnit && (rarity === 'ultra_rare' || isUnique)
          ? {
              name: `Rift Finality: ${bp.prefixes[i % bp.prefixes.length]}`,
              cost: 4,
              power: Math.round(stats.atk * 1.75),
              mechanic: 'Ultimate Release' as MechanicTag,
              description: `Once per match: unleash ${Math.round(stats.atk * 1.75)} piercing damage across the enemy frontline.`,
            }
          : undefined;

      // Link evolutions/resonance pairs inside the same dimension
      let linkCardId: string | undefined;
      let linkType: CardDefinition['linkType'];
      if (isUnit && i < 50 && (rarity === 'common' || rarity === 'uncommon' || rarity === 'rare')) {
        const partnerIdx = Math.min(59, i + 5);
        linkCardId = `AC-${String(bp.offset + partnerIdx).padStart(3, '0')}`;
        linkType =
          i % 4 === 0
            ? 'Awakening'
            : i % 4 === 1
              ? 'Soul Link'
              : i % 4 === 2
                ? 'Resonance'
                : 'Dimension Shift';
      }

      cards.push({
        id: cardId,
        number: cardNumber,
        series: 'The First Rift — Series 001',
        name,
        title,
        family,
        dimension: bp.id,
        category,
        rarity,
        affinity,
        isUnique,
        cost,
        hp: stats.hp,
        atk: stats.atk,
        def: stats.def,
        spd: stats.spd,
        mechanics,
        mainAbility,
        secondaryAbility,
        ultimateAbility,
        rulesText: isUnit
          ? isUnique
            ? `Unique — max 1 copy per deck. ${mechanics.join(' · ')} unit from ${bp.label}.`
            : `Standard — up to 3 copies per deck. ${mechanics[0]} synergy with ${family}.`
          : mainAbility.description,
        bio: bp.loreTemplate(name, family, category),
        linkCardId,
        linkType,
        visualSeed: h,
        defaultArtVariant: i % 6,
      });
    }
  });

  return cards;
}

export const AQUA_CARD_CATALOGUE: CardDefinition[] = generateCatalogue();

export const CARD_BY_ID: Record<string, CardDefinition> = AQUA_CARD_CATALOGUE.reduce(
  (acc, card) => {
    acc[card.id] = card;
    return acc;
  },
  {} as Record<string, CardDefinition>
);

export const CARDS_BY_DIMENSION: Record<DimensionId, CardDefinition[]> = {
  celestia: AQUA_CARD_CATALOGUE.filter((c) => c.dimension === 'celestia'),
  neon: AQUA_CARD_CATALOGUE.filter((c) => c.dimension === 'neon'),
  abyss: AQUA_CARD_CATALOGUE.filter((c) => c.dimension === 'abyss'),
  earth: AQUA_CARD_CATALOGUE.filter((c) => c.dimension === 'earth'),
  origin: AQUA_CARD_CATALOGUE.filter((c) => c.dimension === 'origin'),
};

export function getCardCatalogueSummary() {
  const byRarity: Record<Rarity, number> = {
    common: 0,
    uncommon: 0,
    rare: 0,
    super_rare: 0,
    ultra_rare: 0,
    legendary_rare: 0,
    mythic_rare: 0,
  };
  const byDimension: Record<DimensionId, number> = {
    celestia: 0,
    neon: 0,
    abyss: 0,
    earth: 0,
    origin: 0,
  };
  const byCategory: Record<CardCategory, number> = {
    Character: 0,
    Creature: 0,
    Warrior: 0,
    Support: 0,
    Skill: 0,
    Equipment: 0,
    Territory: 0,
    Artifact: 0,
  };
  for (const card of AQUA_CARD_CATALOGUE) {
    byRarity[card.rarity] += 1;
    byDimension[card.dimension] += 1;
    byCategory[card.category] += 1;
  }
  return {
    total: AQUA_CARD_CATALOGUE.length,
    uniqueIds: new Set(AQUA_CARD_CATALOGUE.map((c) => c.id)).size,
    byRarity,
    byDimension,
    byCategory,
  };
}
