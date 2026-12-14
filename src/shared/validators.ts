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
  postTier: z.enum(['standard', 'highlighted', 'pinned']).optional().default('standard'),
  paymentTransactionId: z.string().trim().max(100).optional(),
  paymentMethodId: z.string().trim().max(100).optional(),
  googlePayReceipt: z
    .object({
      paymentNetwork: z.string().trim().max(40).optional().default('CARD'),
      paymentLast4: z.string().trim().max(8).optional().default(''),
      paymentReference: z.string().trim().min(3).max(160),
    })
    .optional(),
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

export const createSponsoredAdSchema = z.object({
  sponsorName: z.string().trim().min(2, 'Sponsor name must be at least 2 characters').max(80),
  title: z.string().trim().min(3, 'Headline must be at least 3 characters').max(160),
  body: z.string().trim().min(5, 'Ad copy must be at least 5 characters').max(4000),
  mediaUrl: safeOptionalUrlSchema,
  destinationUrl: z
    .string()
    .trim()
    .max(500)
    .refine((val) => isSafeHttpUrl(val), 'Destination URL must start with http:// or https://'),
  ctaLabel: z.string().trim().min(2, 'CTA label required').max(32).default('Learn More'),
  division: z.enum(['all', 'entertainment', 'technology']).default('all'),
  category: z.string().trim().max(50).default(''),
  status: z.enum(['active', 'paused']).default('active'),
  campaignTier: z.enum(['starter', 'spotlight', 'takeover']).default('starter'),
  paymentMethodId: z.string().trim().max(100).optional(),
  googlePayReceipt: z
    .object({
      paymentNetwork: z.string().trim().max(40).optional().default('CARD'),
      paymentLast4: z.string().trim().max(8).optional().default(''),
      paymentReference: z.string().trim().min(3).max(160),
    })
    .optional(),
});

export const updateSponsoredAdSchema = z.object({
  sponsorName: z.string().trim().min(2).max(80).optional(),
  title: z.string().trim().min(3).max(160).optional(),
  body: z.string().trim().min(5).max(4000).optional(),
  mediaUrl: safeOptionalUrlSchema.optional(),
  destinationUrl: z
    .string()
    .trim()
    .max(500)
    .refine((val) => isSafeHttpUrl(val), 'Destination URL must start with http:// or https://')
    .optional(),
  ctaLabel: z.string().trim().min(2).max(32).optional(),
  division: z.enum(['all', 'entertainment', 'technology']).optional(),
  category: z.string().trim().max(50).optional(),
  status: z.enum(['active', 'paused']).optional(),
});

export const createWalletPassSchema = z.object({
  issuerId: z
    .string()
    .trim()
    .regex(/^[0-9]{6,30}$/, 'Google Wallet Issuer ID must be a numeric ID from Google Pay & Wallet Console')
    .optional()
    .or(z.literal('')),
  passType: z.enum(['creator', 'member', 'event']).default('creator'),
  cardTitle: z.string().trim().min(2, 'Card title must be at least 2 characters').max(60),
  header: z.string().trim().min(2, 'Header must be at least 2 characters').max(80),
  subheader: z.string().trim().max(80).default(''),
  barcodeValue: z.string().trim().min(2, 'QR / Barcode value required').max(300),
  heroImageUrl: safeOptionalUrlSchema,
  hexBackgroundColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use a 6-digit hex color like #0284c7')
    .default('#0284c7'),
});

export const updateWalletIssuerConfigSchema = z.object({
  issuerId: z
    .string()
    .trim()
    .regex(/^[0-9]{6,30}$/, 'Google Wallet Issuer ID must be 6–30 digits from Google Pay & Wallet Console'),
  organizationName: z.string().trim().min(2, 'Studio or brand name required').max(80),
  defaultAccentColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use a 6-digit hex color like #0284c7')
    .default('#0284c7'),
  defaultPassType: z.enum(['creator', 'member', 'event']).default('creator'),
});

export const updateWalletPassStateSchema = z.object({
  state: z.enum(['ACTIVE', 'COMPLETED', 'EXPIRED']),
});

export const UPI_VPA_REGEX = /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z0-9]{2,32}$/;

export const createPaymentMethodSchema = z
  .object({
    type: z.enum(['card', 'google_pay', 'upi', 'bank_account']).default('card'),
    label: z.string().trim().max(60).optional().default(''),
    brand: z.string().trim().max(32).optional().default('Visa'),
    last4: z
      .string()
      .trim()
      .regex(/^[0-9]{4}$/, 'Enter exactly the last 4 digits (masked storage only)')
      .optional()
      .or(z.literal('')),
    upiId: z
      .string()
      .trim()
      .max(100)
      .optional()
      .default(''),
    expMonth: z.number().int().min(1).max(12).nullable().optional().default(null),
    expYear: z.number().int().min(2025).max(2055).nullable().optional().default(null),
    billingName: z.string().trim().max(80).optional().default(''),
    setAsDefault: z.boolean().optional().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.type === 'upi') {
      if (!val.upiId || !UPI_VPA_REGEX.test(val.upiId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['upiId'],
          message: 'Enter a valid UPI ID (e.g. username@okaxis or name@okicici).',
        });
      }
      return;
    }
    if (val.type !== 'google_pay' && (!val.last4 || !/^[0-9]{4}$/.test(val.last4))) {
      ctx.addIssue({
        code: 'custom',
        path: ['last4'],
        message: 'Provide the last 4 digits of your card or bank account.',
      });
    }
    if (val.type === 'card' && (!val.expMonth || !val.expYear)) {
      ctx.addIssue({
        code: 'custom',
        path: ['expMonth'],
        message: 'Provide card expiration month and year.',
      });
    }
  });

export const updatePaymentMethodSchema = z
  .object({
    label: z.string().trim().min(1, 'Label cannot be empty').max(60).optional(),
    billingName: z.string().trim().min(1, 'Billing name cannot be empty').max(80).optional(),
    upiId: z.string().trim().max(100).optional(),
    expMonth: z.number().int().min(1).max(12).nullable().optional(),
    expYear: z.number().int().min(2025).max(2055).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.upiId !== undefined && val.upiId !== '' && !UPI_VPA_REGEX.test(val.upiId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['upiId'],
        message: 'Enter a valid UPI ID (e.g. username@okaxis).',
      });
    }
    if ((val.expMonth !== undefined && val.expMonth !== null) !== (val.expYear !== undefined && val.expYear !== null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['expMonth'],
        message: 'Provide both expiration month and year.',
      });
    }
  });

export const chargeFeeSchema = z.object({
  purpose: z.enum(['sponsored_ad', 'post_publish_fee']),
  tier: z.string().trim().min(2).max(40),
  targetId: z.string().trim().max(100).optional().default(''),
  description: z.string().trim().max(200).optional().default(''),
  paymentMethodId: z.string().trim().max(100).optional(),
  googlePayReceipt: z
    .object({
      paymentNetwork: z.string().trim().max(40).optional().default('CARD'),
      paymentLast4: z.string().trim().max(16).optional().default(''),
      paymentReference: z.string().trim().min(3).max(160),
    })
    .optional(),
});

export const googlePayConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    environment: z.enum(['TEST', 'PRODUCTION']).default('TEST'),
    merchantId: z.string().trim().max(64).default(''),
    merchantName: z.string().trim().min(2, 'Merchant name must be at least 2 characters').max(80),
    gateway: z
      .enum(['example', 'stripe', 'adyen', 'braintree', 'square', 'razorpay', 'checkoutltd', 'upi_direct'])
      .default('example'),
    gatewayMerchantId: z.string().trim().max(120).default(''),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, 'Use a 2-letter ISO country code like US or IN')
      .default('US'),
    upiEnabled: z.boolean().optional().default(true),
    upiVpa: z.string().trim().max(100).optional().default(''),
    upiMerchantName: z.string().trim().max(80).optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.upiVpa && !UPI_VPA_REGEX.test(val.upiVpa)) {
      ctx.addIssue({
        code: 'custom',
        path: ['upiVpa'],
        message: 'Enter a valid Merchant UPI VPA (e.g. studio@okaxis or merchant@icici).',
      });
    }
    if (val.environment === 'PRODUCTION') {
      if (val.gateway === 'upi_direct') {
        if (!val.upiEnabled || !val.upiVpa || !UPI_VPA_REGEX.test(val.upiVpa)) {
          ctx.addIssue({
            code: 'custom',
            path: ['upiVpa'],
            message: 'A valid Merchant UPI VPA is required when UPI Direct is selected for PRODUCTION.',
          });
        }
        return;
      }
      if (!val.merchantId || val.merchantId.length < 6) {
        ctx.addIssue({
          code: 'custom',
          path: ['merchantId'],
          message: 'Google Pay Merchant ID from Google Pay & Wallet Console is required for PRODUCTION.',
        });
      }
      if (val.gateway === 'example') {
        ctx.addIssue({
          code: 'custom',
          path: ['gateway'],
          message: 'Select a real Payment Gateway (Stripe, Razorpay, Adyen, UPI Direct, etc.) for PRODUCTION.',
        });
      }
      if (!val.gatewayMerchantId) {
        ctx.addIssue({
          code: 'custom',
          path: ['gatewayMerchantId'],
          message: 'Gateway Merchant ID (or Razorpay / Stripe merchant key) is required for PRODUCTION.',
        });
      }
    }
  });


