import { z } from 'zod';
import {
  ALL_CATEGORIES,
  GAME_ENGINES,
  POST_TYPES,
  PROJECT_STATUSES,
  REACTION_TYPES,
  REPORT_PRIORITIES,
  REPORT_RESOLUTION_ACTIONS,
  WATCHLIST_MEDIA_TYPES,
  WATCHLIST_STATUSES,
} from './taxonomy.ts';

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeAssetOrHttpUrl(url: string): boolean {
  if (!url) return true;
  if (url.includes('..')) return false;
  if (url.startsWith('/api/uploads/') || url.startsWith('/src/assets/')) return true;
  if (/^\/[a-zA-Z0-9._-]+\/src\/assets\//.test(url)) return true;
  return isSafeHttpUrl(url);
}

const safeOptionalUrlSchema = z
  .string()
  .trim()
  .max(600)
  .refine((val) => val === '' || isSafeAssetOrHttpUrl(val), 'Must be a valid http(s) URL or uploaded media path')
  .optional()
  .default('');

const safeHttpOptionalUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((val) => val === '' || isSafeHttpUrl(val), 'Must be a valid http(s) URL')
  .optional()
  .default('');

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(24, 'Username must be at most 24 characters')
  .regex(/^[a-zA-Z0-9_]+$/, 'Only letters, numbers, and underscores are allowed');

export const onboardingSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1).max(60),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  bio: z.string().trim().max(400),
  roleFlair: z
    .string()
    .trim()
    .max(32, 'Role flair must be at most 32 characters')
    .transform((val) => val.replace(/[\r\n\t]+/g, ' ').trim())
    .optional()
    .default(''),
  verifiedCreatorLabel: z
    .string()
    .trim()
    .max(32, 'Creator label must be at most 32 characters')
    .transform((val) => val.replace(/[\r\n\t]+/g, ' ').trim())
    .optional(),
  avatarUrl: safeOptionalUrlSchema,
  coverUrl: safeOptionalUrlSchema,
  theme: z.enum(['light', 'dark']),
  socialLinks: z.object({
    github: safeHttpOptionalUrlSchema,
    website: safeHttpOptionalUrlSchema,
    x: safeHttpOptionalUrlSchema,
  }),
  privacy: z.object({
    profileVisibility: z.enum(['public', 'members_only']),
    watchlistVisibility: z.enum(['public', 'private']),
    dmPermission: z.enum(['everyone', 'followers', 'mutuals', 'nobody']),
    showOnlineStatus: z.boolean(),
    autoRevealSpoilers: z.boolean(),
    publicSystem: z
      .object({
        creatorFocus: z.enum(['member', 'developer', 'manga_artist', 'full_stack']),
        publicHeadline: z.string().trim().max(140).default(''),
        showInDirectory: z.boolean(),
        showWatchlists: z.boolean(),
        showMangaWorks: z.boolean(),
        showShowcaseProjects: z.boolean(),
        showReputation: z.boolean(),
        allowSearchIndexing: z.boolean(),
      })
      .optional(),
    ageVerification: z
      .object({
        isMinimumAgeConfirmed: z.boolean(),
        isAdultVerified: z.boolean(),
        allowMatureContent: z.boolean(),
        verifiedAt: z.string().nullable().optional(),
      })
      .optional(),
  }),
  notificationPrefs: z.object({
    replies: z.boolean(),
    mentions: z.boolean(),
    votes: z.boolean(),
    follows: z.boolean(),
    messages: z.boolean(),
    moderation: z.boolean(),
  }),
});

export const communitySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Slug must be at least 2 characters')
  .max(32, 'Slug must be at most 32 characters')
  .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens');

export const createCommunitySchema = z.object({
  slug: communitySlugSchema,
  name: z.string().trim().min(2).max(60),
  division: z.enum(['entertainment', 'technology']),
  category: z.string().refine((val) => (ALL_CATEGORIES as readonly string[]).includes(val), {
    message: 'Select a valid category',
  }),
  description: z.string().trim().min(10).max(500),
  visibility: z.enum(['public', 'restricted', 'private']).default('public'),
  joinPolicy: z.enum(['open', 'approval_required']).default('open'),
  postApprovalRequired: z.boolean().default(false),
  acceptedGuidelines: z.literal(true, {
    error: 'You must accept the Community Guidelines',
  }),
});

export const updateCommunitySchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().min(10).max(500),
  iconUrl: safeOptionalUrlSchema,
  bannerUrl: safeOptionalUrlSchema,
  welcomeMessage: z.string().trim().max(500).optional().default(''),
  flairs: z.array(z.string().trim().min(1).max(40)).max(15).optional().default([]),
  isArchived: z.boolean().optional().default(false),
  accentColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Accent color must be a valid 6-digit hex color')
    .optional()
    .default('#0284c7'),
  memberLabel: z.string().trim().max(24).optional().default(''),
  defaultSort: z.enum(['hot', 'new', 'top']).optional().default('hot'),
  layoutDensity: z.enum(['comfortable', 'compact']).optional().default('comfortable'),
  requireFlair: z.boolean().optional().default(false),
  postingGuideline: z.string().trim().max(400).optional().default(''),
  customLinks: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        label: z.string().trim().min(2).max(40),
        url: z
          .string()
          .trim()
          .max(500)
          .refine(isSafeHttpUrl, 'Links must start with https:// or http://'),
      }),
    )
    .max(5)
    .optional()
    .default([]),
  visibility: z.enum(['public', 'restricted', 'private']),
  joinPolicy: z.enum(['open', 'approval_required']),
  postApprovalRequired: z.boolean(),
  allowedPostTypes: z.array(z.enum(POST_TYPES)).min(1),
  rules: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        title: z.string().trim().min(2).max(80),
        description: z.string().trim().min(2).max(300),
      }),
    )
    .max(15),
});

export const driveAttachmentSchema = z
  .object({
    fileId: z.string().min(1).max(200),
    name: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(150),
    webViewLink: z.string().refine(isSafeHttpUrl, 'Invalid Drive link'),
    sizeBytes: z.number().int().nonnegative().optional(),
  })
  .nullable()
  .optional();

export const createPostSchema = z.object({
  communityId: z.string().trim().max(80).optional().default(''),
  division: z.enum(['entertainment', 'technology', 'general']).optional().default('general'),
  category: z.string().trim().max(50).optional().default(''),
  postType: z.enum(POST_TYPES),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
  body: z.string().trim().max(20000).default(''),
  flair: z.string().trim().max(40).default(''),
  isSpoiler: z.boolean().default(false),
  mediaUrls: z.array(z.string().refine(isSafeAssetOrHttpUrl)).max(8).default([]),
  linkUrl: safeHttpOptionalUrlSchema,
  codeSnippet: z
    .object({
      language: z.string().trim().min(1).max(40),
      filename: z.string().trim().max(80).optional(),
      code: z.string().min(1).max(15000),
    })
    .nullable()
    .optional(),
  poll: z
    .object({
      options: z.array(z.string().trim().min(1).max(100)).min(2).max(6),
      durationHours: z.number().int().min(1).max(720),
    })
    .nullable()
    .optional(),
  vibePrompt: z
    .object({
      goal: z.string().trim().min(2).max(300),
      prompt: z.string().trim().min(2).max(6000),
      modelOrTool: z.string().trim().min(1).max(80),
      tag: z.enum(['Prompt Share', 'AI Debug', 'Workflow', 'Tool Review', 'Tutorial']),
      outcomeNotes: z.string().trim().max(2000).default(''),
      repoOrDemoUrl: safeHttpOptionalUrlSchema,
    })
    .nullable()
    .optional(),
  devlog: z
    .object({
      engine: z.enum(GAME_ENGINES),
      projectId: z.string().max(80).optional(),
      playableUrl: safeHttpOptionalUrlSchema,
      playtestRequested: z.boolean().default(false),
      milestone: z.string().trim().min(2).max(120),
    })
    .nullable()
    .optional(),
  driveAttachment: driveAttachmentSchema,
});

export const updatePostSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().max(20000),
  isSpoiler: z.boolean(),
  flair: z.string().trim().max(40),
});

export const voteSchema = z.object({
  targetType: z.enum(['post', 'comment', 'project']),
  targetId: z.string().min(1).max(80),
  value: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});

export const reactionSchema = z.object({
  reaction: z.enum(REACTION_TYPES),
});

export const createCommentSchema = z.object({
  postId: z.string().min(1).max(80),
  parentId: z.string().max(80).nullable().optional(),
  body: z.string().trim().min(1, 'Comment cannot be empty').max(5000),
});

export const updateCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export const watchlistEntrySchema = z.object({
  mediaType: z.enum(WATCHLIST_MEDIA_TYPES),
  title: z.string().trim().min(1).max(160),
  coverUrl: safeOptionalUrlSchema,
  status: z.enum(WATCHLIST_STATUSES),
  progress: z.number().int().min(0).max(50000),
  totalEpisodes: z.number().int().min(1).max(50000).nullable().optional(),
  rating: z.number().int().min(1).max(10).nullable().optional(),
  notes: z.string().trim().max(1000).default(''),
  isFavourite: z.boolean().default(false),
  visibility: z.enum(['public', 'private']).default('public'),
});

export const updateWatchlistSchema = z.object({
  mediaType: z.enum(WATCHLIST_MEDIA_TYPES).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  coverUrl: safeOptionalUrlSchema.optional(),
  status: z.enum(WATCHLIST_STATUSES).optional(),
  progress: z.number().int().min(0).max(50000).optional(),
  totalEpisodes: z.number().int().min(1).max(50000).nullable().optional(),
  rating: z.number().int().min(1).max(10).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  isFavourite: z.boolean().optional(),
  visibility: z.enum(['public', 'private']).optional(),
});

export const projectSchema = z.object({
  communityId: z.string().max(80).nullable().optional(),
  title: z.string().trim().min(2).max(120),
  tagline: z.string().trim().min(4).max(180),
  description: z.string().trim().min(10).max(15000),
  techStack: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  category: z.string().trim().min(2).max(60),
  status: z.enum(PROJECT_STATUSES),
  githubUrl: safeHttpOptionalUrlSchema,
  demoUrl: safeHttpOptionalUrlSchema,
  githubRepoFullName: z.string().trim().max(140).nullable().optional(),
  publishedSiteUrl: safeHttpOptionalUrlSchema,
  sourceType: z.enum(['manual', 'github']).optional().default('manual'),
  screenshots: z.array(z.string().refine(isSafeAssetOrHttpUrl)).max(6).default([]),
  driveAttachment: driveAttachmentSchema,
});

export const createConversationSchema = z.object({
  type: z.enum(['direct', 'group']),
  title: z.string().trim().max(80).optional().default(''),
  participantUids: z.array(z.string().min(1).max(128)).min(1).max(25),
});

export const sendMessageSchema = z.object({
  body: z.string().trim().max(4000).default(''),
  attachmentUrl: safeOptionalUrlSchema,
  attachmentName: z.string().trim().max(160).optional(),
  driveAttachment: driveAttachmentSchema,
  replyToId: z.string().max(80).nullable().optional(),
});

export const reportSchema = z.object({
  targetType: z.enum(['post', 'comment', 'user', 'community']),
  targetId: z.string().min(1).max(128),
  communityId: z.string().max(80).nullable().optional(),
  reasonCategory: z.string().trim().max(40).optional(),
  priority: z.enum(REPORT_PRIORITIES).optional(),
  reason: z.string().trim().min(3).max(120),
  details: z.string().trim().max(1000).default(''),
});

export const resolveReportSchema = z.object({
  status: z.enum(['in_review', 'resolved', 'dismissed']),
  resolutionAction: z.enum(REPORT_RESOLUTION_ACTIONS).optional().default('none'),
  resolutionNote: z.string().trim().max(500).optional().default(''),
  bulkForTarget: z.boolean().optional().default(false),
});

export const supportTicketSchema = z.object({
  email: z.string().trim().email('Valid email required').max(160),
  subject: z.string().trim().min(3).max(160),
  category: z.string().trim().min(2).max(60),
  message: z.string().trim().min(10).max(4000),
});

export const verifyAgeSchema = z.object({
  birthYear: z.number().int().min(1900).max(new Date().getFullYear()),
  birthMonth: z.number().int().min(1).max(12),
  allowMatureContent: z.boolean().optional().default(false),
});

export const ALLOWED_CHAT_REACTIONS = ['👍', '❤️', '😂', '😮', '🎉', '🙏'] as const;

export const sendChristmasCardSchema = z.object({
  recipientUsername: z.string().trim().min(2).max(24),
  message: z.string().trim().min(3).max(220),
  cardTheme: z.enum(['snowfall', 'starlight', 'cocoa']).default('snowfall'),
});

