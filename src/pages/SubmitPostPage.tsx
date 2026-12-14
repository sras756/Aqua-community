import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart2,
  Bold,
  Check,
  Code2,
  Eye,
  EyeOff,
  FileText,
  Gamepad2,
  Heading2,
  Image as ImageIcon,
  Link2,
  MessageSquareText,
  Plus,
  Rocket,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { formatBanDurationRemaining } from '../shared/policyEngine';
import { getUserPolicyStatus } from '../shared/ranks';
import {
  DIVISION_META,
  GAME_ENGINES,
  POST_TYPES,
  POST_TYPE_LABELS,
  type PostDivision,
  type PostType,
} from '../shared/taxonomy';
import { POST_PUBLISH_PLANS, formatUsdCents, type PostPublishTier } from '../shared/pricing';
import type {
  AiDraftAssistResult,
  Community,
  DriveAttachment,
  PaymentTransactionRecord,
  Post,
} from '../shared/types';
import { PaymentCheckoutPanel, type CheckoutSelectionState } from '../components/payments/PaymentCheckoutPanel';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { DrivePickerModal } from '../components/ui/DrivePickerModal';
import { MarkdownRenderer } from '../components/ui/MarkdownRenderer';
import { SeoHead } from '../components/seo/SeoHead';

const STARTER_TEMPLATES: Array<{
  id: string;
  label: string;
  postType: PostType;
  division: PostDivision;
  category: string;
  flair: string;
  bodySkeleton: string;
}> = [
  {
    id: 'manga_review',
    label: 'Manga Critique',
    postType: 'text',
    division: 'entertainment',
    category: 'Manga',
    flair: 'Critique',
    bodySkeleton: '## Premise\n\n\n## Art & Pacing\n\n\n## Questions for Readers\n',
  },
  {
    id: 'vibe_workflow',
    label: 'Vibe Workflow',
    postType: 'vibe_prompt',
    division: 'technology',
    category: 'Vibe Coding',
    flair: 'Workflow',
    bodySkeleton: '## Context\n\n\n## Iteration Notes\n',
  },
  {
    id: 'indie_devlog',
    label: 'Indie Devlog',
    postType: 'devlog',
    division: 'technology',
    category: 'Indie games',
    flair: 'Devlog',
    bodySkeleton: '## What Shipped\n\n\n## Technical Challenge\n\n\n## Playtest Focus\n',
  },
];

const POST_TYPE_ICONS: Record<PostType, React.ComponentType<{ className?: string }>> = {
  text: MessageSquareText,
  media: ImageIcon,
  link: Link2,
  code: Code2,
  poll: BarChart2,
  vibe_prompt: Sparkles,
  devlog: Gamepad2,
  showcase: Rocket,
};

const DRAFT_STORAGE_KEY = 'aqua_post_draft_v1';

interface SavedDraft {
  title?: string;
  body?: string;
  postType?: PostType;
  flair?: string;
  division?: PostDivision;
  category?: string;
}

function loadSavedDraft(): SavedDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavedDraft;
  } catch {
    return null;
  }
}

interface PrefillState {
  prefill?: {
    title?: string;
    body?: string;
    flair?: string;
    division?: PostDivision;
    category?: string;
    postType?: PostType;
    linkUrl?: string;
    communityId?: string;
    devlogMilestone?: string;
    devlogPlayableUrl?: string;
  };
}

export function SubmitPostPage() {
  const { profile, isAnonymous, loginWithGoogle, upgradeWithGoogle, refreshProfile } = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const prefill = (location.state as PrefillState | null)?.prefill;
  const requestedCommunity = prefill?.communityId || searchParams.get('community') || '';
  const requestedType = prefill?.postType || (searchParams.get('type') as PostType | null);
  const initialDraft = prefill ? null : loadSavedDraft();

  const rawDivision = prefill?.division || initialDraft?.division;
  const initialDivision: PostDivision =
    rawDivision === 'entertainment' || rawDivision === 'technology' || rawDivision === 'general'
      ? rawDivision
      : 'general';

  const [communities, setCommunities] = useState<Community[]>([]);
  const [communityId, setCommunityId] = useState(requestedCommunity);
  const [division, setDivision] = useState<PostDivision>(initialDivision);
  const [category, setCategory] = useState<string>(
    prefill?.category || initialDraft?.category || 'Personal',
  );
  const [postType, setPostType] = useState<PostType>(
    requestedType && POST_TYPES.includes(requestedType)
      ? requestedType
      : initialDraft?.postType && POST_TYPES.includes(initialDraft.postType)
      ? initialDraft.postType
      : 'text',
  );
  const [title, setTitle] = useState(prefill?.title || initialDraft?.title || '');
  const [body, setBody] = useState(prefill?.body || initialDraft?.body || '');
  const [flair, setFlair] = useState(prefill?.flair || initialDraft?.flair || '');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  // Media
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Link
  const [linkUrl, setLinkUrl] = useState(prefill?.linkUrl || '');

  // Code
  const [codeLang, setCodeLang] = useState('typescript');
  const [codeFilename, setCodeFilename] = useState('');
  const [codeText, setCodeText] = useState('');

  // Poll
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollDurationHours, setPollDurationHours] = useState(72);

  // Vibe Prompt
  const [vibeGoal, setVibeGoal] = useState('');
  const [vibePromptText, setVibePromptText] = useState('');
  const [vibeTool, setVibeTool] = useState('Gemini');
  const [vibeTag, setVibeTag] = useState<'Prompt Share' | 'AI Debug' | 'Workflow' | 'Tool Review' | 'Tutorial'>('Prompt Share');
  const [vibeOutcome, setVibeOutcome] = useState('');
  const [vibeRepoUrl, setVibeRepoUrl] = useState('');

  // Devlog
  const [devlogEngine, setDevlogEngine] = useState<string>('Godot');
  const [devlogMilestone, setDevlogMilestone] = useState(prefill?.devlogMilestone || '');
  const [devlogPlayableUrl, setDevlogPlayableUrl] = useState(prefill?.devlogPlayableUrl || '');
  const [devlogPlaytest, setDevlogPlaytest] = useState(false);

  // Google Drive Attachment
  const [driveAttachment, setDriveAttachment] = useState<DriveAttachment | null>(null);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);

  // Draft Polish
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<AiDraftAssistResult | null>(null);

  // Post Publishing Fee & Payment
  const [postTier, setPostTier] = useState<PostPublishTier>('standard');
  const [checkoutState, setCheckoutState] = useState<CheckoutSelectionState>({
    readyToPay: false,
    label: 'No payment method selected',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ communities: Community[] }>('/api/communities?sort=members')
      .then((data) => {
        setCommunities(data.communities || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const hasContent = Boolean(title.trim() || body.trim() || flair.trim());
    try {
      if (hasContent) {
        localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ title, body, postType, flair, division, category }),
        );
      } else {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota issues
    }
  }, [title, body, postType, flair, division, category]);

  const handleClearDraft = () => {
    setTitle('');
    setBody('');
    setFlair('');
    setPostType('text');
    setDivision('general');
    setCategory('Personal');
    setMediaUrls([]);
    setLinkUrl('');
    setCodeText('');
    setDriveAttachment(null);
    setAiResult(null);
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const insertBodySnippet = (snippet: string) => {
    setBody((prev) => (prev ? `${prev}${prev.endsWith('\n') ? '' : '\n'}${snippet}` : snippet));
  };

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0d1420]">
        <SeoHead
          title="Create Post"
          description="Sign in to publish discussions, code snippets, vibe coding prompts, polls, or game devlogs on Aqua Community."
          noIndex
        />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Sign in to create a post
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Publish personal threads or community discussions, code snippets, vibe coding prompts, polls, or game devlogs on Aqua Community.
        </p>
        <div className="mt-5 flex flex-col items-center gap-3">
          <GoogleSignInButton onClick={loginWithGoogle} />
          <Link
            to="/login"
            className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            View all sign-in options or browse as Anonymous Guest &rarr;
          </Link>
        </div>
      </div>
    );
  }

  if (isAnonymous) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0d1420]">
        <SeoHead
          title="Google Verification Required — Create Post"
          description="Link your Google account to publish posts on Aqua Community."
          noIndex
        />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Link Google Account to Publish Posts
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          You are currently browsing as Anonymous Guest (<span className="font-mono">@{profile.username}</span>). Publishing top-level threads requires a verified Google account. Linking Google preserves all your saved watchlists, votes, and bookmarks.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <GoogleSignInButton
            label="Link Google Account"
            onClick={upgradeWithGoogle}
          />
          <Link
            to="/"
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Back to Feed
          </Link>
        </div>
      </div>
    );
  }

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploadingMedia(true);
    setError('');
    try {
      for (const file of files.slice(0, 4)) {
        const uploaded = await uploadMediaFile(file);
        setMediaUrls((prev) => [...prev, uploaded.url]);
      }
    } catch (err: any) {
      setError(err?.message || 'Media upload failed');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDivisionChange = (nextDiv: PostDivision) => {
    setDivision(nextDiv);
    if (nextDiv === 'general') {
      setCategory('Personal');
    } else {
      setCategory(DIVISION_META[nextDiv].categories[0]);
    }
  };

  const policyStatus = getUserPolicyStatus(profile);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (policyStatus.isPostBanned) {
      setError('Uploading new posts is currently restricted on your account. You can still browse, comment, vote, and message members.');
      return;
    }
    setError('');

    if (title.trim().length < 3) {
      setError('Title must be at least 3 characters.');
      return;
    }
    if (postType === 'poll') {
      const cleaned = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (cleaned.length < 2) {
        setError('Provide at least 2 poll options.');
        return;
      }
    }
    if (!checkoutState.readyToPay) {
      setError('Select or add a saved payment method (or use Google Pay) to pay the post publishing fee.');
      return;
    }

    setSubmitting(true);
    let chargedTxId = '';
    try {
      const payload: Record<string, any> = {
        communityId: communityId.trim(),
        postType,
        postTier,
        title: title.trim(),
        body: body.trim(),
        flair: flair.trim(),
        isSpoiler,
        mediaUrls,
        driveAttachment,
      };

      if (!communityId.trim()) {
        payload.division = division;
        payload.category =
          category.trim() ||
          (division === 'general' ? 'Personal' : DIVISION_META[division]?.categories?.[0] || 'Personal');
      }

      if (postType === 'link') payload.linkUrl = linkUrl.trim();
      if (postType === 'code') {
        payload.codeSnippet = {
          language: codeLang.trim() || 'text',
          filename: codeFilename.trim() || undefined,
          code: codeText,
        };
      }
      if (postType === 'poll') {
        const cleaned = pollOptions.map((o) => o.trim()).filter(Boolean);
        payload.poll = { options: cleaned, durationHours: Number(pollDurationHours) };
      }
      if (postType === 'vibe_prompt') {
        payload.vibePrompt = {
          goal: vibeGoal.trim(),
          prompt: vibePromptText,
          modelOrTool: vibeTool.trim(),
          tag: vibeTag,
          outcomeNotes: vibeOutcome.trim(),
          repoOrDemoUrl: vibeRepoUrl.trim(),
        };
      }
      if (postType === 'devlog') {
        payload.devlog = {
          engine: devlogEngine,
          milestone: devlogMilestone.trim(),
          playableUrl: devlogPlayableUrl.trim(),
          playtestRequested: devlogPlaytest,
        };
      }

      const chargeRes = await apiFetch<{ transaction: PaymentTransactionRecord }>('/api/payments/charge', {
        method: 'POST',
        body: JSON.stringify({
          purpose: 'post_publish_fee',
          tier: postTier,
          description: `Post Publishing Fee: ${title.trim().slice(0, 80)}`,
          paymentMethodId: checkoutState.paymentMethodId,
          googlePayReceipt: checkoutState.googlePayReceipt,
        }),
      });
      chargedTxId = chargeRes.transaction.id;
      payload.paymentTransactionId = chargedTxId;

      const data = await apiFetch<{ post: Post }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }

      await refreshProfile();
      navigate(data.post.communitySlug ? `/c/${data.post.communitySlug}/post/${data.post.id}` : `/post/${data.post.id}`);
    } catch (err: any) {
      if (chargedTxId) {
        await apiFetch(`/api/payments/transactions/${chargedTxId}/refund`, { method: 'POST' }).catch(() => {});
      }
      await refreshProfile();
      setError(err?.message || 'Unable to publish post');
    } finally {
      setSubmitting(false);
    }
  };

  const hasDraft = Boolean(title.trim() || body.trim() || flair.trim() || mediaUrls.length > 0 || codeText.trim());
  const selectedCommunity = communities.find((c) => c.id === communityId) || null;
  const activePlan = POST_PUBLISH_PLANS[postTier];

  const handleDraftAssist = async () => {
    setAiError('');
    setAiLoading(true);
    try {
      let extraContext = '';
      if (postType === 'vibe_prompt') {
        extraContext = `Goal: ${vibeGoal}\nTool: ${vibeTool}\nPrompt: ${vibePromptText}`;
      } else if (postType === 'code') {
        extraContext = `Language: ${codeLang}\nCode:\n${codeText.slice(0, 1500)}`;
      } else if (postType === 'devlog') {
        extraContext = `Engine: ${devlogEngine}\nMilestone: ${devlogMilestone}`;
      }
      const data = await apiFetch<AiDraftAssistResult>('/api/ai/draft-assist', {
        method: 'POST',
        body: JSON.stringify({
          title,
          body,
          postType,
          communityName: selectedCommunity?.name || '',
          availableFlairs: selectedCommunity?.flairs || [],
          extraContext,
        }),
      });
      if (!data || typeof data !== 'object') {
        throw new Error('Unexpected response from Draft Polish.');
      }
      setAiResult({
        titleSuggestions: Array.isArray(data.titleSuggestions) ? data.titleSuggestions : [],
        suggestedFlair: typeof data.suggestedFlair === 'string' ? data.suggestedFlair : '',
        spoilerWarning: Boolean(data.spoilerWarning),
        spoilerReason: typeof data.spoilerReason === 'string' ? data.spoilerReason : '',
        clarityTips: Array.isArray(data.clarityTips) ? data.clarityTips : [],
        generatedAt: typeof data.generatedAt === 'string' ? data.generatedAt : new Date().toISOString(),
      });
    } catch (err: any) {
      setAiError(err?.message || 'Unable to analyze draft right now.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <SeoHead
        title="Create Community Post"
        description="Compose a discussion, media gallery, link, code snippet, vibe coding prompt, poll, or game devlog on Aqua Community."
        noIndex
      />

      {/* Editorial Studio Header — Strictly for Normal Posts */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0d1420]">
        <div>
          <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
            Community &amp; Profile Publishing
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
            Create Post
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Compose an organic thread, media gallery, code snippet, poll, vibe coding prompt, or indie devlog.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={aiLoading || (!title.trim() && !body.trim())}
            onClick={handleDraftAssist}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 whitespace-nowrap shrink-0 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-950/70"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? 'Polishing...' : 'Polish Draft'}
          </button>
          {hasDraft && (
            <button
              type="button"
              onClick={handleClearDraft}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Draft
            </button>
          )}
          <button
            type="button"
            onClick={() => setPreviewMode((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Eye className="h-3.5 w-3.5" />
            {previewMode ? 'Edit Mode' : 'Preview Body'}
          </button>
        </div>
      </div>

      {policyStatus.isPostBanned && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-100">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold">
                {policyStatus.isPermanent
                  ? 'Permanent Post Upload Restriction Active'
                  : `Temporary Post Upload Restriction (${formatBanDurationRemaining(policyStatus.banUntil)})`}
              </p>
              <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                {policyStatus.reason} Strikes on record: <span className="font-mono font-semibold tabular-nums">{policyStatus.strikes}</span>.
              </p>
              <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                You can continue using every other part of Aqua Community — reading feeds, commenting, voting, watchlists, and direct messages. Need a review?{' '}
                <Link to="/support" className="font-semibold underline">
                  Submit a moderation appeal
                </Link>
                .
              </p>
            </div>
          </div>
        </div>
      )}

      {aiError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {aiError}
        </div>
      )}

      {aiResult && (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900/60 dark:bg-sky-950/25">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-800 dark:text-sky-300">
              <Sparkles className="h-4 w-4" />
              <span>Draft Suggestions</span>
            </div>
            <button
              type="button"
              onClick={() => setAiResult(null)}
              aria-label="Dismiss suggestions"
              className="rounded p-1 text-slate-500 hover:bg-white/70 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {aiResult.spoilerWarning && !isSpoiler && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Possible plot spoiler detected: {aiResult.spoilerReason || 'Consider marking this post as a spoiler.'}
              </span>
              <button
                type="button"
                onClick={() => setIsSpoiler(true)}
                className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
              >
                Enable Spoiler Flag
              </button>
            </div>
          )}

          {Array.isArray(aiResult.titleSuggestions) && aiResult.titleSuggestions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Suggested Headlines
              </p>
              <div className="space-y-1.5">
                {aiResult.titleSuggestions.map((sugg) => (
                  <div
                    key={sugg}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#0d1420]"
                  >
                    <span className="text-slate-800 dark:text-slate-200">{sugg}</span>
                    <button
                      type="button"
                      onClick={() => setTitle(sugg)}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-200 px-2 py-0.5 text-xs font-medium text-sky-700 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-300 dark:hover:bg-sky-950/60"
                    >
                      <Check className="h-3 w-3" /> Use
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {aiResult.suggestedFlair && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">Suggested Flair:</span>
              <button
                type="button"
                onClick={() => setFlair(aiResult.suggestedFlair)}
                className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white px-2.5 py-1 font-medium text-sky-700 hover:bg-sky-50 dark:border-sky-800 dark:bg-[#0d1420] dark:text-sky-300"
              >
                {aiResult.suggestedFlair} · Apply
              </button>
            </div>
          )}

          {Array.isArray(aiResult.clarityTips) && aiResult.clarityTips.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Clarity Tips
              </p>
              <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                {aiResult.clarityTips.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 2-Column Editorial Composer + Publishing Inspector */}
      <form onSubmit={handleSubmit} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left Main Composer Column */}
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0d1420]">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {selectedCommunity?.isArchived && selectedCommunity.ownerUid !== profile.uid && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              c/{selectedCommunity.slug} is currently archived by its owner and does not accept new posts.
            </div>
          )}

          {/* 01. Audience & Destination */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                01. Destination &amp; Audience
              </h2>
              <Link to="/c?create=1" className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
                + Create Community
              </Link>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setCommunityId('')}
                className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  !communityId
                    ? 'border-sky-600 bg-sky-50/70 text-slate-900 dark:border-sky-500 dark:bg-sky-950/35 dark:text-slate-100'
                    : 'border-slate-200 bg-[#f6f8fb] text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#070b12] dark:text-slate-300'
                }`}
              >
                <User className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold">Personal Profile Feed</p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    Publish directly as @{profile.username}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!communityId && communities.length > 0) {
                    setCommunityId(communities[0].id);
                  }
                }}
                className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  communityId
                    ? 'border-sky-600 bg-sky-50/70 text-slate-900 dark:border-sky-500 dark:bg-sky-950/35 dark:text-slate-100'
                    : 'border-slate-200 bg-[#f6f8fb] text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-[#070b12] dark:text-slate-300'
                }`}
              >
                <Users className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold">Community Thread</p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {selectedCommunity ? `c/${selectedCommunity.slug}` : 'Select a topic community'}
                  </p>
                </div>
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Community
                </label>
                <select
                  value={communityId}
                  onChange={(e) => setCommunityId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                >
                  <option value="">Personal Profile (No Community)</option>
                  {communities.map((c) => (
                    <option key={c.id} value={c.id}>
                      c/{c.slug} — {c.name} ({c.category})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Flair / Topic Tag (optional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={flair}
                  onChange={(e) => setFlair(e.target.value)}
                  placeholder="Episode Discussion, Tutorial, Release..."
                  className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
                {selectedCommunity?.flairs && selectedCommunity.flairs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedCommunity.flairs.map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        onClick={() => setFlair(fl)}
                        className={`rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${
                          flair === fl
                            ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                            : 'border-slate-200 text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {fl}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {!communityId && (
              <div className="grid gap-3 rounded-lg border border-slate-200 bg-[#f6f8fb] p-3.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-[#070b12]">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Feed Division
                  </label>
                  <select
                    value={division}
                    onChange={(e) => handleDivisionChange(e.target.value as PostDivision)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                  >
                    <option value="general">General / Personal</option>
                    <option value="entertainment">Entertainment</option>
                    <option value="technology">Technology</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Topic Category
                  </label>
                  {division === 'general' ? (
                    <input
                      type="text"
                      maxLength={50}
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="Personal, Journal, Showcase..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    />
                  ) : (
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    >
                      {(DIVISION_META[division]?.categories || []).map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 02. Post Format & Outlines */}
          <section className="space-y-3 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                02. Post Format
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {STARTER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setPostType(tpl.postType);
                      if (!communityId) {
                        setDivision(tpl.division);
                        setCategory(tpl.category);
                      }
                      if (!flair.trim()) setFlair(tpl.flair);
                      if (!body.trim()) setBody(tpl.bodySkeleton);
                    }}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-sky-400 hover:text-sky-700 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:text-sky-300"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg bg-[#f6f8fb] p-1 dark:bg-[#070b12]">
              {POST_TYPES.map((pt) => {
                const Icon = POST_TYPE_ICONS[pt];
                return (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setPostType(pt)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      postType === pt
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{POST_TYPE_LABELS[pt]}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 03. Compose Post Content */}
          <section className="space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              03. Content &amp; Attachments
            </h2>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Post Title
                </label>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {title.length} / 200
                </span>
              </div>
              <input
                type="text"
                required
                minLength={3}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Write a clear, descriptive headline..."
                className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
              />
            </div>

            {postType === 'media' && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-[#f6f8fb] p-4 dark:border-slate-800 dark:bg-[#070b12]">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:hover:bg-slate-800">
                  <Upload className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <span>{uploadingMedia ? 'Uploading...' : 'Upload Images or Video (max 10MB)'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                    onChange={handleUploadFiles}
                    className="hidden"
                  />
                </label>
                {mediaUrls.length > 0 && (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {mediaUrls.map((url, idx) => (
                      <div key={url} className="relative overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#0d1420]">
                        <img
                          src={url}
                          alt={`Upload ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-36 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setMediaUrls((prev) => prev.filter((u) => u !== url))}
                          aria-label={`Remove upload ${idx + 1}`}
                          className="absolute right-2 top-2 rounded-md bg-slate-900/80 p-1.5 text-white hover:bg-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {postType === 'link' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  External URL (https://)
                </label>
                <input
                  type="url"
                  required
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://github.com/..."
                  className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              </div>
            )}

            {postType === 'code' && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-[#f6f8fb] p-4 dark:border-slate-800 dark:bg-[#070b12]">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Language</label>
                    <input
                      type="text"
                      required
                      value={codeLang}
                      onChange={(e) => setCodeLang(e.target.value)}
                      placeholder="typescript, python, gdscript..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Filename (optional)</label>
                    <input
                      type="text"
                      value={codeFilename}
                      onChange={(e) => setCodeFilename(e.target.value)}
                      placeholder="player_controller.gd"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    />
                  </div>
                </div>
                <textarea
                  rows={8}
                  required
                  value={codeText}
                  onChange={(e) => setCodeText(e.target.value)}
                  placeholder="Paste your code snippet..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                />
              </div>
            )}

            {postType === 'poll' && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-[#f6f8fb] p-4 dark:border-slate-800 dark:bg-[#070b12]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Poll Options (2–6)</span>
                  <select
                    value={pollDurationHours}
                    onChange={(e) => setPollDurationHours(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                  >
                    <option value={24}>24 hours</option>
                    <option value={72}>3 days</option>
                    <option value={168}>7 days</option>
                  </select>
                </div>
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={opt}
                      onChange={(e) =>
                        setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-lg p-2 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Option
                  </button>
                )}
              </div>
            )}

            {postType === 'vibe_prompt' && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-[#f6f8fb] p-4 dark:border-slate-800 dark:bg-[#070b12]">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Workflow Tag</label>
                    <select
                      value={vibeTag}
                      onChange={(e) => setVibeTag(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    >
                      <option>Prompt Share</option>
                      <option>AI Debug</option>
                      <option>Workflow</option>
                      <option>Tool Review</option>
                      <option>Tutorial</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Model / Tool Used</label>
                    <input
                      type="text"
                      required
                      value={vibeTool}
                      onChange={(e) => setVibeTool(e.target.value)}
                      placeholder="Gemini, Cursor, Claude Code..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Goal</label>
                  <input
                    type="text"
                    required
                    value={vibeGoal}
                    onChange={(e) => setVibeGoal(e.target.value)}
                    placeholder="What problem does this prompt/workflow solve?"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">System / User Prompt</label>
                  <textarea
                    rows={5}
                    required
                    value={vibePromptText}
                    onChange={(e) => setVibePromptText(e.target.value)}
                    placeholder="Paste the exact prompt template..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={vibeOutcome}
                    onChange={(e) => setVibeOutcome(e.target.value)}
                    placeholder="Outcome notes (optional)"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                  />
                  <input
                    type="url"
                    value={vibeRepoUrl}
                    onChange={(e) => setVibeRepoUrl(e.target.value)}
                    placeholder="Demo or GitHub URL (optional)"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                  />
                </div>
              </div>
            )}

            {postType === 'devlog' && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-[#f6f8fb] p-4 dark:border-slate-800 dark:bg-[#070b12]">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Game Engine</label>
                    <select
                      value={devlogEngine}
                      onChange={(e) => setDevlogEngine(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    >
                      {GAME_ENGINES.map((eng) => (
                        <option key={eng} value={eng}>
                          {eng}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Milestone</label>
                    <input
                      type="text"
                      required
                      value={devlogMilestone}
                      onChange={(e) => setDevlogMilestone(e.target.value)}
                      placeholder="Combat prototype v0.3, Shader pass..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                    />
                  </div>
                </div>
                <input
                  type="url"
                  value={devlogPlayableUrl}
                  onChange={(e) => setDevlogPlayableUrl(e.target.value)}
                  placeholder="Playable build URL (optional)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                />
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={devlogPlaytest}
                    onChange={(e) => setDevlogPlaytest(e.target.checked)}
                  />
                  Request structured playtest feedback
                </label>
              </div>
            )}

            {/* Markdown Body + Toolbar */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Body (Markdown, ||inline spoilers||, @mentions)
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertBodySnippet('## ')}
                    title="Heading"
                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Heading2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertBodySnippet('**bold**')}
                    title="Bold"
                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Bold className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertBodySnippet('||spoiler text||')}
                    title="Inline spoiler"
                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {previewMode ? (
                <div className="min-h-40 rounded-lg border border-slate-200 bg-[#f6f8fb] p-4 dark:border-slate-800 dark:bg-[#070b12]">
                  <h3 className="mb-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                    {title || 'Untitled Post'}
                  </h3>
                  <MarkdownRenderer content={body || '*Nothing written yet.*'} />
                </div>
              ) : (
                <textarea
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Share your thoughts, technical notes, or discussion context..."
                  className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
              )}
              {hasDraft && (
                <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                  Draft auto-saved locally on this device.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDrivePickerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileText className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  {driveAttachment ? `Attached: ${driveAttachment.name}` : 'Attach via Google Picker'}
                </button>
                {driveAttachment && (
                  <button
                    type="button"
                    onClick={() => setDriveAttachment(null)}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={isSpoiler}
                  onChange={(e) => setIsSpoiler(e.target.checked)}
                />
                Mark entire post as Spoiler
              </label>
            </div>
          </section>
        </div>

        {/* Right Sticky Publishing Inspector */}
        <aside className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          {/* Feed Appearance Summary */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Post Summary Preview
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {selectedCommunity ? `c/${selectedCommunity.slug}` : `@${profile.username}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>{POST_TYPE_LABELS[postType]}</span>
              {flair.trim() && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{flair.trim()}</span>
                </>
              )}
              {isSpoiler && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-amber-600 dark:text-amber-400">Spoiler</span>
                </>
              )}
            </div>
            <p className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {title.trim() || 'Your post headline appears here'}
            </p>
          </div>

          {/* Publishing Tier & Checkout */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0d1420]">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Publishing Tier &amp; Checkout
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Choose placement visibility for your normal community post.
              </p>
            </div>

            <div className="space-y-2">
              {Object.values(POST_PUBLISH_PLANS).map((plan) => {
                const active = postTier === plan.id;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setPostTier(plan.id)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      active
                        ? 'border-sky-600 bg-sky-50/70 dark:border-sky-500 dark:bg-sky-950/35'
                        : 'border-slate-200 bg-[#f6f8fb] hover:border-slate-300 dark:border-slate-800 dark:bg-[#070b12] dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {plan.name}
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-sky-600 dark:text-sky-400">
                        {formatUsdCents(plan.priceCents)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {plan.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            <PaymentCheckoutPanel
              amountCents={activePlan.priceCents}
              purposeLabel={`Post Fee · ${activePlan.name}`}
              onChange={setCheckoutState}
            />

            <button
              type="submit"
              disabled={submitting || policyStatus.isPostBanned || !checkoutState.readyToPay}
              className="w-full rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              {policyStatus.isPostBanned
                ? 'Posting Restricted'
                : submitting
                ? 'Processing Payment...'
                : `Pay ${formatUsdCents(activePlan.priceCents)} & Publish Post`}
            </button>

            <p className="text-center text-xs text-slate-500 dark:text-slate-400">
              Need native feed promotion instead? Use{' '}
              <Link to="/ads" className="font-medium text-sky-600 hover:underline dark:text-sky-400">
                Sponsored Ads Studio
              </Link>
              .
            </p>
          </div>
        </aside>
      </form>

      <DrivePickerModal
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        onSelect={(att) => setDriveAttachment(att)}
      />
    </div>
  );
}
