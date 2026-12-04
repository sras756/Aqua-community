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

export const REPORT_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export type ReportPriority = (typeof REPORT_PRIORITIES)[number];

export const REPORT_STATUSES = ['open', 'in_review', 'resolved', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_RESOLUTION_ACTIONS = [
  'none',
  'content_removed',
  'content_deleted',
  'thread_locked',
] as const;
export type ReportResolutionAction = (typeof REPORT_RESOLUTION_ACTIONS)[number];

export type ReportTargetType = 'post' | 'comment' | 'user' | 'community';

export interface ReportReasonOption {
  id: string;
  label: string;
  description: string;
  defaultPriority: ReportPriority;
  targets: readonly ReportTargetType[];
}

export const REPORT_REASONS: readonly ReportReasonOption[] = [
  {
    id: 'harassment',
    label: 'Harassment, bullying, or hate speech',
    description: 'Targeted abuse, slurs, threats, or dehumanizing attacks against a member or group.',
    defaultPriority: 'critical',
    targets: ['post', 'comment', 'user', 'community'],
  },
  {
    id: 'unsafe_link',
    label: 'Malicious link, phishing, or unsafe download',
    description: 'Credential phishing, malware binaries, scam giveaways, or deceptive redirects.',
    defaultPriority: 'critical',
    targets: ['post', 'comment', 'user', 'community'],
  },
  {
    id: 'prohibited_content',
    label: 'Explicit, violent, or prohibited content',
    description: 'Graphic violence, non-consensual media, doxxing, or severe safety violations.',
    defaultPriority: 'critical',
    targets: ['post', 'comment', 'user', 'community'],
  },
  {
    id: 'impersonation',
    label: 'Impersonation or deceptive identity',
    description: 'Pretending to represent another creator, moderator, studio, or community.',
    defaultPriority: 'high',
    targets: ['user', 'community'],
  },
  {
    id: 'spam',
    label: 'Spam, bot activity, or repetitive self-promotion',
    description: 'Unsolicited promotional blasts, duplicate threads, or automated link farming.',
    defaultPriority: 'medium',
    targets: ['post', 'comment', 'user', 'community'],
  },
  {
    id: 'misinformation',
    label: 'Misleading claims or fabricated news',
    description: 'Deliberately deceptive technical advice, fake patch notes, or manipulated news.',
    defaultPriority: 'medium',
    targets: ['post', 'comment', 'community'],
  },
  {
    id: 'spoiler',
    label: 'Unmarked major spoiler',
    description: 'Plot twists or endings for anime, manga, dramas, or games posted without spoiler tags.',
    defaultPriority: 'low',
    targets: ['post', 'comment'],
  },
  {
    id: 'off_topic',
    label: 'Off-topic or community rule violation',
    description: 'Content that does not fit the community scope, flairs, or posted guidelines.',
    defaultPriority: 'low',
    targets: ['post', 'comment', 'community'],
  },
] as const;

