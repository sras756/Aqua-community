export type DivisionId = 'entertainment' | 'technology';
export type PostDivision = DivisionId | 'general';

export const ENTERTAINMENT_CATEGORIES = [
  'Anime',
  'Manga',
  'Manhwa',
  'Manhua',
  'Donghua',
  'K-drama',
  'J-drama',
  'C-drama',
  'Pakistani dramas',
  'Indian dramas',
  'Turkish dramas',
] as const;

export const TECHNOLOGY_CATEGORIES = [
  'Vibe Coding',
  'AI-assisted programming',
  'Web development',
  'Android development',
  'iOS development',
  'Software engineering',
  'Programming languages',
  'Game development',
  'Game engines',
  'Indie games',
  'Open-source projects',
] as const;

export type EntertainmentCategory = (typeof ENTERTAINMENT_CATEGORIES)[number];
export type TechnologyCategory = (typeof TECHNOLOGY_CATEGORIES)[number];
export type CommunityCategory = EntertainmentCategory | TechnologyCategory;

export const ALL_CATEGORIES: readonly CommunityCategory[] = [
  ...ENTERTAINMENT_CATEGORIES,
  ...TECHNOLOGY_CATEGORIES,
];

export const DIVISION_META: Record<
  DivisionId,
  {
    id: DivisionId;
    label: string;
    subtitle: string;
    categories: readonly string[];
  }
> = {
  entertainment: {
    id: 'entertainment',
    label: 'Entertainment',
    subtitle: 'Anime, manga, manhwa, donghua, and Asian & international dramas.',
    categories: ENTERTAINMENT_CATEGORIES,
  },
  technology: {
    id: 'technology',
    label: 'Technology',
    subtitle: 'Vibe coding, AI-assisted development, software engineering, and indie games.',
    categories: TECHNOLOGY_CATEGORIES,
  },
};

export const POST_TYPES = [
  'text',
  'media',
  'link',
  'code',
  'poll',
  'showcase',
  'vibe_prompt',
  'devlog',
] as const;

export type PostType = (typeof POST_TYPES)[number];

export const POST_TYPE_LABELS: Record<PostType, string> = {
  text: 'Discussion',
  media: 'Media',
  link: 'Link',
  code: 'Code Snippet',
  poll: 'Poll',
  showcase: 'Showcase',
  vibe_prompt: 'Vibe Prompt',
  devlog: 'Game Devlog',
};

export const REACTION_TYPES = ['helpful', 'insightful', 'fire', 'heart'] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export const REACTION_LABELS: Record<ReactionType, string> = {
  helpful: 'Helpful',
  insightful: 'Insightful',
  fire: 'Fire',
  heart: 'Heart',
};

export const WATCHLIST_MEDIA_TYPES = [
  'Anime',
  'Manga',
  'Manhwa',
  'Manhua',
  'Donghua',
  'K-drama',
  'J-drama',
  'C-drama',
  'Pakistani drama',
  'Indian drama',
  'Turkish drama',
] as const;

export type WatchlistMediaType = (typeof WATCHLIST_MEDIA_TYPES)[number];

export const WATCHLIST_STATUSES = [
  'watching',
  'completed',
  'plan_to_watch',
  'dropped',
] as const;

export type WatchlistStatus = (typeof WATCHLIST_STATUSES)[number];

export const WATCHLIST_STATUS_LABELS: Record<WatchlistStatus, string> = {
  watching: 'Currently Watching / Reading',
  completed: 'Completed',
  plan_to_watch: 'Plan to Watch / Read',
  dropped: 'Dropped',
};

export const GAME_ENGINES = [
  'Godot',
  'Unity',
  'Unreal',
  'Custom',
  'WebGL',
  'Three.js',
  'Phaser',
  'Bevy',
] as const;

export const PROJECT_STATUSES = [
  'Concept',
  'In Progress',
  'Released',
  'Open Source',
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
