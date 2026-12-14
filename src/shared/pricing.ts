export type AdCampaignTier = 'starter' | 'spotlight' | 'takeover';
export type PostPublishTier = 'standard' | 'highlighted' | 'pinned';

export interface FeePlanDefinition<T extends string> {
  id: T;
  name: string;
  priceCents: number;
  summary: string;
  perks: string[];
}

export const AD_CAMPAIGN_PLANS: Record<AdCampaignTier, FeePlanDefinition<AdCampaignTier>> = {
  starter: {
    id: 'starter',
    name: 'Starter Boost',
    priceCents: 500,
    summary: '7-day native feed placement in your chosen division',
    perks: ['Native in-feed card', 'Impression & click tracking', 'Division targeting'],
  },
  spotlight: {
    id: 'spotlight',
    name: 'Division Spotlight',
    priceCents: 1500,
    summary: '14-day priority placement across category & division feeds',
    perks: ['14-day priority rotation', 'Custom media + CTA button', 'Full CTR analytics'],
  },
  takeover: {
    id: 'takeover',
    name: 'All-Feed Takeover',
    priceCents: 3500,
    summary: '30-day maximum reach across Home, Technology & Entertainment',
    perks: ['All-feed reach', '30-day campaign duration', 'Top-tier impression priority'],
  },
};

export const POST_PUBLISH_PLANS: Record<PostPublishTier, FeePlanDefinition<PostPublishTier>> = {
  standard: {
    id: 'standard',
    name: 'Standard Post',
    priceCents: 100,
    summary: 'Verified publishing fee for standard community & profile posts',
    perks: ['Full markdown, code & polls', 'Community or personal feed', 'Permanent thread URL'],
  },
  highlighted: {
    id: 'highlighted',
    name: 'Highlighted Post',
    priceCents: 500,
    summary: 'Promoted highlight border & badge in feed listings',
    perks: ['Promoted highlight styling', 'Higher visual contrast', 'All Standard Post features'],
  },
  pinned: {
    id: 'pinned',
    name: 'Pinned Spotlight',
    priceCents: 1500,
    summary: 'Top spotlight placement with pinned priority indicator',
    perks: ['Pinned priority flag', 'Spotlight feed badge', 'Maximum thread visibility'],
  },
};

export function formatCurrencyCents(cents: number, currency: 'USD' | 'INR' | 'EUR' | 'GBP' | 'JPY' = 'USD'): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format((cents || 0) / 100);
}

export function formatUsdCents(cents: number): string {
  return formatCurrencyCents(cents, 'USD');
}
