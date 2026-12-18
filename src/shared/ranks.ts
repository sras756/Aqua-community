import type { AchievementBadge } from './types';

export interface CommunityRank {
  level: number;
  title: string;
  minReputation: number;
  summary: string;
  accentClass: string;
}

export const COMMUNITY_RANKS: CommunityRank[] = [
  {
    level: 1,
    title: 'Newcomer',
    minReputation: 0,
    summary: 'Joined Aqua Community and exploring discussions.',
    accentClass: 'text-slate-600 dark:text-slate-400',
  },
  {
    level: 2,
    title: 'Contributor',
    minReputation: 10,
    summary: 'Active participant sharing posts, reviews, or builds.',
    accentClass: 'text-sky-700 dark:text-sky-400',
  },
  {
    level: 3,
    title: 'Pathfinder',
    minReputation: 25,
    summary: 'Recognized voice helping shape community threads.',
    accentClass: 'text-cyan-700 dark:text-cyan-400',
  },
  {
    level: 4,
    title: 'Architect',
    minReputation: 75,
    summary: 'Consistent creator building projects and deep discussions.',
    accentClass: 'text-indigo-700 dark:text-indigo-400',
  },
  {
    level: 5,
    title: 'Vanguard',
    minReputation: 150,
    summary: 'Trusted veteran mentoring builders and curators.',
    accentClass: 'text-emerald-700 dark:text-emerald-400',
  },
  {
    level: 6,
    title: 'Luminary',
    minReputation: 300,
    summary: 'High-impact member known across Entertainment & Tech.',
    accentClass: 'text-amber-700 dark:text-amber-400',
  },
  {
    level: 7,
    title: 'Grand Sovereign',
    minReputation: 600,
    summary: 'Top-tier Aqua Community steward and hall-of-fame contributor.',
    accentClass: 'text-rose-700 dark:text-rose-400',
  },
];

export function getUserRank(profile?: { reputation?: number | null } | null): {
  current: CommunityRank;
  next: CommunityRank | null;
  progressPercent: number;
  repToNext: number;
} {
  const rep = Math.max(0, Number(profile?.reputation || 0));
  let current = COMMUNITY_RANKS[0];
  let next: CommunityRank | null = COMMUNITY_RANKS[1] ?? null;

  for (let i = 0; i < COMMUNITY_RANKS.length; i += 1) {
    if (rep >= COMMUNITY_RANKS[i].minReputation) {
      current = COMMUNITY_RANKS[i];
      next = COMMUNITY_RANKS[i + 1] ?? null;
    }
  }

  if (!next) {
    return {
      current,
      next: null,
      progressPercent: 100,
      repToNext: 0,
    };
  }

  const span = Math.max(1, next.minReputation - current.minReputation);
  const progress = Math.min(100, Math.max(0, Math.round(((rep - current.minReputation) / span) * 100)));
  return {
    current,
    next,
    progressPercent: progress,
    repToNext: Math.max(0, next.minReputation - rep),
  };
}

export interface AchievementDefinition {
  id: string;
  label: string;
  description: string;
  category: 'Writing' | 'Building' | 'Community' | 'Curation' | 'Reputation';
  milestoneHint: string;
}

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  {
    id: 'first_post',
    label: 'First Dispatch',
    description: 'Published your first post on Aqua Community.',
    category: 'Writing',
    milestoneHint: 'Publish 1 post',
  },
  {
    id: 'prolific_writer',
    label: 'Chronicle Contributor',
    description: 'Published 5+ posts across Aqua Community.',
    category: 'Writing',
    milestoneHint: 'Publish 5 posts',
  },
  {
    id: 'community_founder',
    label: 'Community Founder',
    description: 'Founded an Aqua Community space.',
    category: 'Community',
    milestoneHint: 'Create a community',
  },
  {
    id: 'connected_voice',
    label: 'Connected Voice',
    description: 'Reached 5+ community followers.',
    category: 'Community',
    milestoneHint: 'Reach 5 followers',
  },
  {
    id: 'tech_builder',
    label: 'Tech Creator',
    description: 'Published a project to the Developer Showcase.',
    category: 'Building',
    milestoneHint: 'Add 1 showcase project',
  },
  {
    id: 'github_publisher',
    label: 'Open Web Publisher',
    description: 'Published a live website from a GitHub repository.',
    category: 'Building',
    milestoneHint: 'Publish a GitHub Pages site',
  },
  {
    id: 'archivist',
    label: 'Entertainment Archivist',
    description: 'Tracked 5+ titles in your Watchlist.',
    category: 'Curation',
    milestoneHint: 'Track 5 watchlist titles',
  },
  {
    id: 'grand_curator',
    label: 'Grand Curator',
    description: 'Tracked 15+ titles in your Watchlist.',
    category: 'Curation',
    milestoneHint: 'Track 15 watchlist titles',
  },
  {
    id: 'rising_voice',
    label: 'Rising Voice',
    description: 'Reached 25 community reputation.',
    category: 'Reputation',
    milestoneHint: 'Earn 25 reputation',
  },
  {
    id: 'pillar',
    label: 'Community Pillar',
    description: 'Reached 100 community reputation.',
    category: 'Reputation',
    milestoneHint: 'Earn 100 reputation',
  },
  {
    id: 'luminary',
    label: 'Aqua Luminary',
    description: 'Reached 250 community reputation.',
    category: 'Reputation',
    milestoneHint: 'Earn 250 reputation',
  },
  {
    id: 'streak_7',
    label: 'Weekly Regular',
    description: 'Completed a 7-day daily check-in streak on Aqua Community.',
    category: 'Community',
    milestoneHint: '7-day check-in streak',
  },
  {
    id: 'streak_30',
    label: 'Dedicated Steward',
    description: 'Completed a 30-day daily check-in streak on Aqua Community.',
    category: 'Community',
    milestoneHint: '30-day check-in streak',
  },
  {
    id: 'manga_debut',
    label: 'Manga Debut',
    description: 'Published an original Manga, Manhwa, or Webtoon series on Aqua Community.',
    category: 'Building',
    milestoneHint: 'Publish 1 manga series',
  },
  {
    id: 'manga_prolific',
    label: 'Serialized Creator',
    description: 'Published 5+ manga or webtoon chapters on Aqua Community.',
    category: 'Building',
    milestoneHint: 'Publish 5+ manga chapters',
  },
  {
    id: 'manga_acclaimed',
    label: 'Acclaimed Mangaka',
    description: 'Reached 50+ series reads or 5+ reader bookmarks on Aqua Community.',
    category: 'Community',
    milestoneHint: '50+ reads or 5+ bookmarks',
  },
  {
    id: 'winter_cheer_2026',
    label: 'Winter Cheer 2026',
    description: 'Unwrapped your 2026 Christmas Holiday Gift Crate on Aqua Community.',
    category: 'Community',
    milestoneHint: 'Unwrap Christmas Gift Crate',
  },
  {
    id: 'holiday_patron_2026',
    label: 'Secret Santa Spirit',
    description: 'Sent an Aqua Christmas Holiday Card to a community friend.',
    category: 'Community',
    milestoneHint: 'Send a Holiday Card',
  },
];

export interface VerifiedCreatorBenefit {
  id: string;
  title: string;
  highlight: string;
  description: string;
}

export const VERIFIED_CREATOR_BENEFITS: VerifiedCreatorBenefit[] = [
  {
    id: 'daily_checkin_bonus',
    title: 'Daily Check-In Multiplier',
    highlight: '+5 rep/day',
    description:
      'Earn +5 bonus reputation on every daily check-in on top of base and streak rewards (up to +20 rep per day).',
  },
  {
    id: 'priority_auto_approval',
    title: 'Priority Auto-Approval',
    highlight: 'Instant publish',
    description:
      'Posts submitted to moderated communities with approval queues publish immediately without waiting for queue review.',
  },
  {
    id: 'custom_verified_seal',
    title: 'Sculpted Creator Crest & Custom Title',
    highlight: 'Identity perk',
    description:
      'Display the signature Aqua Creator Seal beside your name and customize your verified creator title in Settings.',
  },
  {
    id: 'directory_recognition',
    title: 'Elevated Creator Recognition',
    highlight: 'Cross-feed trust',
    description:
      'Stand out across posts, comment threads, Manga Series headers, Developer Showcases, and the Creator Directory.',
  },
];

export const MANGA_ARTIST_BENEFITS: VerifiedCreatorBenefit[] = [
  {
    id: 'manga_craft_bonus',
    title: 'Creator Craft Check-In Bonus',
    highlight: '+2 rep/day',
    description:
      'Published Manga, Manhwa, and Webtoon creators automatically receive +2 extra reputation on every daily check-in.',
  },
  {
    id: 'direct_tip_support',
    title: 'Direct Reader Tip & Support Links',
    highlight: '0% fee',
    description:
      'Link your Ko-fi, Patreon, BuyMeACoffee, or storefront directly on Series headers and Chapter Reader end-cards.',
  },
  {
    id: 'batch_sorted_upload',
    title: 'Smart Natural Page Ordering & Scheduling',
    highlight: '120 pages/ch',
    description:
      'Batch-drop multi-page chapter files with automatic natural filename sorting (Page 2 before Page 10) plus scheduled chapter drops.',
  },
  {
    id: 'feed_spotlight_telemetry',
    title: 'Feed Release Spotlights & CSV Telemetry',
    highlight: 'Analytics + Feed',
    description:
      'Announce new chapters to the Home Feed in one click, unlock Mangaka achievement badges, and export per-series analytics CSV.',
  },
];

export function mergeCatalogAchievements(earned: AchievementBadge[] = []): {
  earnedIds: Set<string>;
  earnedList: AchievementBadge[];
  lockedList: AchievementDefinition[];
} {
  const earnedIds = new Set(earned.map((b) => b.id));
  const lockedList = ACHIEVEMENT_CATALOG.filter((def) => !earnedIds.has(def.id));
  return {
    earnedIds,
    earnedList: earned,
    lockedList,
  };
}

export interface PolicyStatusSummary {
  isPostBanned: boolean;
  isPermanent: boolean;
  banUntil: string | null;
  reason: string;
  strikes: number;
  lastViolationAt: string | null;
}

export function getUserPolicyStatus(
  profile?: {
    postBanUntil?: string | null;
    postBanPermanent?: boolean;
    postBanReason?: string;
    policyStrikes?: number;
    lastViolationAt?: string | null;
  } | null,
): PolicyStatusSummary {
  const strikes = Math.max(0, Number(profile?.policyStrikes || 0));
  const isPermanent = Boolean(profile?.postBanPermanent);
  const rawUntil = profile?.postBanUntil || null;
  const untilMs = rawUntil ? new Date(rawUntil).getTime() : NaN;
  const activeTemp = !Number.isNaN(untilMs) && untilMs > Date.now();
  const isPostBanned = isPermanent || activeTemp;

  return {
    isPostBanned,
    isPermanent,
    banUntil: activeTemp ? rawUntil : null,
    reason: isPostBanned
      ? String(profile?.postBanReason || 'Automated community policy enforcement')
      : '',
    strikes,
    lastViolationAt: profile?.lastViolationAt || null,
  };
}
