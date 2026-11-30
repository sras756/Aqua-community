export interface RecentPostRecord {
  title: string;
  createdAt: string;
}

export interface PolicyEvaluationInput {
  title: string;
  body?: string;
  linkUrl?: string;
  vibePrompt?: {
    goal?: string;
    prompt?: string;
    outcomeNotes?: string;
    repoOrDemoUrl?: string;
  } | null;
  codeSnippet?: {
    code?: string;
  } | null;
  poll?: {
    options?: string[];
  } | null;
  recentPosts?: RecentPostRecord[];
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  severity: 'none' | 'moderate' | 'severe';
  reason: string;
  code: string;
}

const SECRET_LEAK_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bAIza[0-9A-Za-z\-_]{35}\b/, label: 'Exposed Google API key' },
  { pattern: /\bghp_[0-9A-Za-z]{36}\b/, label: 'Exposed GitHub personal access token' },
  { pattern: /\bAKIA[0-9A-Z]{16}\b/, label: 'Exposed AWS access key' },
  { pattern: /\bsk-(?:live|test|proj)-[0-9A-Za-z\-_]{20,}\b/, label: 'Exposed API secret key' },
  { pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, label: 'Exposed private cryptographic key' },
];

const SEVERE_PHISHING_OR_MALWARE_PATTERNS: RegExp[] = [
  /\b(?:grabify\.link|iplogger\.org|2no\.co|blasze\.com|yip\.su)\b/i,
  /\b(?:steal(?:er|ing)|token\s+logger|discord\s+nitro\s+generator|cracked\s+executor\s+download)\b/i,
  /\b(?:kill\s+yourself|kys\b|doxx(?:ing|ed)?\s+(?:address|phone|ssn))/i,
];

const SPAM_SCAM_PATTERNS: RegExp[] = [
  /\b(?:free\s+crypto\s+airdrop|claim\s+airdrop\s+now|guaranteed\s+10x\s+profit)\b/i,
  /\b(?:whatsapp\s+me\s+for\s+(?:signals|loans|forex)|telegram\s+@[a-z0-9_]+\s+for\s+(?:signals|binary|crypto))\b/i,
  /\b(?:earn\s+\$\d{3,}\s+daily\s+from\s+home|click\s+here\s+for\s+free\s+robux)\b/i,
];

const HARASSMENT_PATTERNS: RegExp[] = [
  /\b(?:go\s+die\b|worthless\s+trash\b|subhuman\b)\b/i,
];

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)]+/gi);
  return matches ? Array.from(new Set(matches)) : [];
}

export function evaluatePostPolicy(input: PolicyEvaluationInput): PolicyEvaluationResult {
  const combinedText = [
    input.title || '',
    input.body || '',
    input.linkUrl || '',
    input.vibePrompt?.goal || '',
    input.vibePrompt?.prompt || '',
    input.vibePrompt?.outcomeNotes || '',
    input.vibePrompt?.repoOrDemoUrl || '',
    input.codeSnippet?.code || '',
    ...(input.poll?.options || []),
  ]
    .filter(Boolean)
    .join('\n');

  for (const { pattern, label } of SECRET_LEAK_PATTERNS) {
    if (pattern.test(combinedText)) {
      return {
        allowed: false,
        severity: 'severe',
        code: 'CREDENTIAL_LEAK',
        reason: `Automatic safety block: ${label} detected in post content. Never publish live keys or private tokens.`,
      };
    }
  }

  for (const pattern of SEVERE_PHISHING_OR_MALWARE_PATTERNS) {
    if (pattern.test(combinedText)) {
      return {
        allowed: false,
        severity: 'severe',
        code: 'MALWARE_PHISHING_OR_SEVERE_ABUSE',
        reason:
          'Severe policy violation: malicious phishing/IP-grabber links, credential-theft lures, or violent threats are strictly prohibited.',
      };
    }
  }

  for (const pattern of SPAM_SCAM_PATTERNS) {
    if (pattern.test(combinedText)) {
      return {
        allowed: false,
        severity: 'moderate',
        code: 'SPAM_SCAM_LURE',
        reason:
          'Policy violation: unsolicited scam promotions, crypto/forex signal spam, or deceptive referral lures are prohibited.',
      };
    }
  }

  for (const pattern of HARASSMENT_PATTERNS) {
    if (pattern.test(combinedText)) {
      return {
        allowed: false,
        severity: 'moderate',
        code: 'HARASSMENT',
        reason:
          'Policy violation: targeted harassment and abusive language are prohibited on Aqua Community.',
      };
    }
  }

  const urls = extractUrls(combinedText);
  if (urls.length >= 6 && (input.body || '').trim().length < 240) {
    return {
      allowed: false,
      severity: 'moderate',
      code: 'LINK_SPAM',
      reason:
        'Policy violation: excessive external links inside a short promotional post detected as automated link spam.',
    };
  }

  const now = Date.now();
  const recentPosts = input.recentPosts || [];
  const postsLastFiveMin = recentPosts.filter((p) => {
    const ts = new Date(p.createdAt).getTime();
    return !Number.isNaN(ts) && now - ts <= 5 * 60 * 1000;
  });

  if (postsLastFiveMin.length >= 4) {
    return {
      allowed: false,
      severity: 'moderate',
      code: 'POST_FLOODING',
      reason:
        'Activity violation: rapid automated post flooding detected (4+ posts in under 5 minutes).',
    };
  }

  const normalizedTitle = input.title.trim().toLowerCase();
  const duplicateRecent = recentPosts.some((p) => {
    const ts = new Date(p.createdAt).getTime();
    return (
      !Number.isNaN(ts) &&
      now - ts <= 15 * 60 * 1000 &&
      p.title.trim().toLowerCase() === normalizedTitle
    );
  });

  if (duplicateRecent) {
    return {
      allowed: false,
      severity: 'moderate',
      code: 'DUPLICATE_SPAM',
      reason:
        'Activity violation: duplicate post flood detected within 15 minutes.',
    };
  }

  return {
    allowed: true,
    severity: 'none',
    code: 'OK',
    reason: '',
  };
}

export function computeBanOutcome(
  currentStrikes: number,
  severity: 'moderate' | 'severe',
): {
  nextStrikes: number;
  postBanPermanent: boolean;
  postBanUntilMs: number | null;
  banLabel: string;
} {
  const nextStrikes = Math.max(1, currentStrikes + 1);
  if (severity === 'severe' || nextStrikes >= 3) {
    return {
      nextStrikes,
      postBanPermanent: true,
      postBanUntilMs: null,
      banLabel: 'Permanent posting ban',
    };
  }

  const days = nextStrikes === 1 ? 3 : 7;
  const postBanUntilMs = Date.now() + days * 24 * 60 * 60 * 1000;
  return {
    nextStrikes,
    postBanPermanent: false,
    postBanUntilMs,
    banLabel: `${days}-day posting ban`,
  };
}

export function formatBanDurationRemaining(untilIso: string | null): string {
  if (!untilIso) return '';
  const diff = new Date(untilIso).getTime() - Date.now();
  if (Number.isNaN(diff) || diff <= 0) return 'Expired';
  const totalMinutes = Math.ceil(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h ${mins}m remaining`;
  return `${mins}m remaining`;
}
