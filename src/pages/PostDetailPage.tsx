import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Code2,
  Copy,
  Edit3,
  Link2,
  Lock,
  MessageSquare,
  Pin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type {
  AiCodeReviewResult,
  AiThreadDigestResult,
  CommentItem,
  Community,
  Post,
} from '../shared/types';
import { PostCard } from '../components/feed/PostCard';
import { CommentComposer, CommentTree } from '../components/comments/CommentTree';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { SeoHead } from '../components/seo/SeoHead';

export function PostDetailPage() {
  const { postId } = useParams<{ postId: string; slug?: string }>();
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [post, setPost] = useState<Post | null>(null);
  const [community, setCommunity] = useState<Community | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [relatedPosts, setRelatedPosts] = useState<Post[]>([]);
  const [commentSort, setCommentSort] = useState<'best' | 'new' | 'old'>('best');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [copiedMode, setCopiedMode] = useState<'link' | 'markdown' | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editFlair, setEditFlair] = useState('');
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Comment search / OP filter
  const [commentSearch, setCommentSearch] = useState('');
  const [opOnly, setOpOnly] = useState(false);

  // AI Thread Digest & Code/Prompt Review
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState('');
  const [digestResult, setDigestResult] = useState<AiThreadDigestResult | null>(null);

  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewResult, setReviewResult] = useState<AiCodeReviewResult | null>(null);

  const loadPost = useCallback(async () => {
    if (!postId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        post: Post;
        community: Community | null;
        comments: CommentItem[];
        relatedPosts?: Post[];
      }>(`/api/posts/${postId}?commentSort=${commentSort}`);
      setPost(data.post);
      setCommunity(data.community);
      setComments(data.comments || []);
      setRelatedPosts(data.relatedPosts || []);
    } catch (err: any) {
      setError(err?.message || 'Post not found');
    } finally {
      setLoading(false);
    }
  }, [postId, commentSort]);

  useEffect(() => {
    loadPost();
  }, [loadPost]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post) return;
    setActionError('');
    try {
      await apiFetch(`/api/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          body: editBody,
          flair: editFlair,
          isSpoiler: editSpoiler,
        }),
      });
      setEditOpen(false);
      loadPost();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update post.');
    }
  };

  const handleDeletePost = async () => {
    if (!post) return;
    setActionError('');
    try {
      await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
      setDeleteOpen(false);
      navigate(community ? `/c/${community.slug}` : `/u/${post.authorUsername}`);
    } catch (err: any) {
      setDeleteOpen(false);
      setActionError(err?.message || 'Failed to delete post.');
    }
  };

  const handleModAction = async (action: 'pin' | 'unpin' | 'lock' | 'unlock') => {
    if (!post || !community) return;
    setActionError('');
    try {
      await apiFetch(`/api/communities/${community.slug}/mod/posts/${post.id}`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      loadPost();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to apply moderation action.');
    }
  };

  const handleToggleProfilePin = async () => {
    if (!post) return;
    setActionError('');
    try {
      const isPinnedToProfile = profile?.pinnedPostId === post.id;
      await apiFetch('/api/users/me/pin-post', {
        method: 'POST',
        body: JSON.stringify({ postId: isPinnedToProfile ? null : post.id }),
      });
      await refreshProfile();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update pinned post.');
    }
  };

  const handleGenerateDigest = async () => {
    if (!post) return;
    setDigestError('');
    setDigestLoading(true);
    try {
      const data = await apiFetch<AiThreadDigestResult>('/api/ai/thread-digest', {
        method: 'POST',
        body: JSON.stringify({
          title: post.title,
          body: post.body,
          authorUsername: post.authorUsername,
          comments: comments
            .filter((c) => !c.isDeleted)
            .slice(0, 40)
            .map((c) => ({
              authorUsername: c.authorUsername,
              body: c.body,
              score: c.score,
            })),
        }),
      });
      setDigestResult({
        summary: typeof data?.summary === 'string' ? data.summary : '',
        keyTakeaways: Array.isArray(data?.keyTakeaways) ? data.keyTakeaways : [],
        mainViewpoints: Array.isArray(data?.mainViewpoints) ? data.mainViewpoints : [],
        openQuestions: Array.isArray(data?.openQuestions) ? data.openQuestions : [],
        analyzedComments: Number(data?.analyzedComments) || 0,
        generatedAt: typeof data?.generatedAt === 'string' ? data.generatedAt : new Date().toISOString(),
      });
    } catch (err: any) {
      setDigestError(err?.message || 'Unable to generate thread digest.');
    } finally {
      setDigestLoading(false);
    }
  };

  const handleAnalyzeSnippet = async () => {
    if (!post) return;
    const isCode = Boolean(post.codeSnippet?.code);
    const isVibe = Boolean(post.vibePrompt?.prompt);
    if (!isCode && !isVibe) return;

    setReviewError('');
    setReviewLoading(true);
    try {
      const data = await apiFetch<AiCodeReviewResult>('/api/ai/code-review', {
        method: 'POST',
        body: JSON.stringify({
          mode: isCode ? 'code' : 'vibe_prompt',
          title: post.title,
          languageOrTool: isCode ? post.codeSnippet?.language : post.vibePrompt?.modelOrTool,
          goal: isVibe ? post.vibePrompt?.goal : '',
          content: isCode ? post.codeSnippet!.code : post.vibePrompt!.prompt,
        }),
      });
      setReviewResult({
        overview: typeof data?.overview === 'string' ? data.overview : '',
        strengths: Array.isArray(data?.strengths) ? data.strengths : [],
        improvements: Array.isArray(data?.improvements) ? data.improvements : [],
        edgeCases: Array.isArray(data?.edgeCases) ? data.edgeCases : [],
        generatedAt: typeof data?.generatedAt === 'string' ? data.generatedAt : new Date().toISOString(),
      });
    } catch (err: any) {
      setReviewError(err?.message || 'Unable to analyze snippet.');
    } finally {
      setReviewLoading(false);
    }
  };

  if (loading) {
    return (
      <>
        <SeoHead
          title="Loading Discussion"
          description="Loading discussion thread and comments on Aqua Community."
        />
        <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </>
    );
  }

  if (error || !post) {
    return (
      <>
        <SeoHead
          title="Post Unavailable"
          description={error || 'This post may have been removed or belongs to a private community.'}
          noIndex
        />
        <EmptyState
          title="Post unavailable"
          description={error || 'This post may have been removed or belongs to a private community.'}
          actionLabel="Back to Feed"
          actionTo="/"
        />
      </>
    );
  }

  const isAuthor = profile?.uid === post.authorUid;
  const isPinnedToProfile = Boolean(isAuthor && profile?.pinnedPostId === post.id);
  const isMod = Boolean(
    community &&
      (profile?.role === 'admin' ||
        (community.membershipStatus === 'active' &&
          (community.membershipRole === 'owner' || community.membershipRole === 'moderator'))),
  );

  const postSeoDescription = post.isSpoiler
    ? 'Spoiler-protected community discussion on Aqua Community. Open thread to reveal details and replies.'
    : post.body?.trim() || `${post.postType} post by @${post.authorUsername} on Aqua Community.`;

  const postStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'DiscussionForumPosting',
    headline: post.title,
    datePublished: post.createdAt,
    author: {
      '@type': 'Person',
      name: post.authorDisplayName || `@${post.authorUsername}`,
    },
    interactionStatistic: {
      '@type': 'InteractionCounter',
      interactionType: 'https://schema.org/CommentAction',
      userInteractionCount: post.commentCount,
    },
  };

  const wordCount = [
    post.title,
    post.body,
    post.codeSnippet?.code || '',
    post.vibePrompt?.prompt || '',
    post.vibePrompt?.outcomeNotes || '',
  ]
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 200));

  const postPath = post.communitySlug ? `/c/${post.communitySlug}/post/${post.id}` : `/post/${post.id}`;
  const fullPostUrl = `${window.location.origin}${(import.meta.env.BASE_URL || '/').replace(/\/$/, '')}${postPath}`;

  const handleCopyShare = async (mode: 'link' | 'markdown') => {
    const payload = mode === 'markdown' ? `[${post.title}](${fullPostUrl})` : fullPostUrl;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      setActionError('Unable to copy to clipboard.');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <SeoHead
        title={post.communitySlug ? `${post.title} — c/${post.communitySlug}` : post.title}
        description={postSeoDescription}
        type="article"
        image={post.isSpoiler ? null : post.mediaUrls?.[0] || null}
        structuredData={postStructuredData}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {community ? (
          <Link
            to={`/c/${community.slug}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            <ArrowLeft className="h-4 w-4" /> c/{community.slug}
          </Link>
        ) : (
          <Link
            to={post.authorUsername && post.authorUsername !== 'deleted-user' ? `/u/${post.authorUsername}` : '/'}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            <ArrowLeft className="h-4 w-4" />{' '}
            {post.authorUsername && post.authorUsername !== 'deleted-user'
              ? `@${post.authorUsername} · Personal Post`
              : 'Back to Feed'}
          </Link>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {isAuthor && !post.isDeleted && (
            <button
              type="button"
              onClick={handleToggleProfilePin}
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                isPinnedToProfile
                  ? 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Pin className="h-3.5 w-3.5" /> {isPinnedToProfile ? 'Pinned to Profile' : 'Pin to Profile'}
            </button>
          )}

          {(isAuthor || profile?.role === 'admin') && !post.isDeleted && (
            <button
              type="button"
              onClick={() => {
                setEditTitle(post.title);
                setEditBody(post.body);
                setEditFlair(post.flair);
                setEditSpoiler(post.isSpoiler);
                setEditOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Edit3 className="h-3.5 w-3.5" /> Edit
            </button>
          )}

          {(isAuthor || isMod) && !post.isDeleted && (
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}

          {isMod && (
            <>
              <button
                type="button"
                onClick={() => handleModAction(post.isPinned ? 'unpin' : 'pin')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Pin className="h-3.5 w-3.5" /> {post.isPinned ? 'Unpin' : 'Pin'}
              </button>
              <button
                type="button"
                onClick={() => handleModAction(post.isLocked ? 'unlock' : 'lock')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Lock className="h-3.5 w-3.5" /> {post.isLocked ? 'Unlock' : 'Lock'}
              </button>
            </>
          )}
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
          {actionError}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
            <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span className="font-mono tabular-nums">~{readingMinutes} min read</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{wordCount} words</span>
          {post.editedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span>Edited {new Date(post.editedAt).toLocaleDateString()}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCopyShare('link')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedMode === 'link' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            <span>{copiedMode === 'link' ? 'Copied Link' : 'Copy Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopyShare('markdown')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedMode === 'markdown' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedMode === 'markdown' ? 'Copied Markdown' : 'Copy Markdown'}</span>
          </button>
        </div>
      </div>

      <PostCard post={post} onUpdated={setPost} />

      {/* On-Demand AI Thread Digest & Code/Prompt Analyzer Controls */}
      {(Boolean(post.body.trim()) || comments.length > 0 || Boolean(post.codeSnippet?.code) || Boolean(post.vibePrompt?.prompt)) && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(Boolean(post.body.trim()) || comments.length > 0) && (
              <button
                type="button"
                disabled={digestLoading}
                onClick={handleGenerateDigest}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-50 disabled:opacity-50 dark:border-sky-900/60 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-sky-950/50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {digestLoading ? 'Summarizing Thread...' : digestResult ? 'Refresh AI Digest' : 'AI Thread Digest'}
              </button>
            )}

            {(Boolean(post.codeSnippet?.code) || Boolean(post.vibePrompt?.prompt)) && (
              <button
                type="button"
                disabled={reviewLoading}
                onClick={handleAnalyzeSnippet}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Code2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                {reviewLoading
                  ? 'Analyzing...'
                  : post.codeSnippet
                  ? 'AI Code Breakdown'
                  : 'AI Prompt Review'}
              </button>
            )}
          </div>

          {digestError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {digestError}
            </div>
          )}

          {digestResult && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900/60 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <Sparkles className="h-4 w-4" />
                  Thread Digest ({digestResult.analyzedComments} comments analyzed)
                </span>
                <button
                  type="button"
                  onClick={() => setDigestResult(null)}
                  aria-label="Close AI digest"
                  className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {digestResult.summary}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {digestResult.keyTakeaways.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Key Takeaways
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                      {digestResult.keyTakeaways.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {digestResult.mainViewpoints.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Discussion Viewpoints
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                      {digestResult.mainViewpoints.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {digestResult.openQuestions.length > 0 && (
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Open questions: </span>
                  {digestResult.openQuestions.join(' · ')}
                </div>
              )}
            </div>
          )}

          {reviewError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
              {reviewError}
            </div>
          )}

          {reviewResult && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <Code2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  {post.codeSnippet ? 'AI Code Breakdown' : 'AI Prompt Review'}
                </span>
                <button
                  type="button"
                  onClick={() => setReviewResult(null)}
                  aria-label="Close AI breakdown"
                  className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {reviewResult.overview}
              </p>
              <div className="grid gap-3 md:grid-cols-3">
                {reviewResult.strengths.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Strengths
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                      {reviewResult.strengths.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {reviewResult.improvements.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                      Improvements
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                      {reviewResult.improvements.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {reviewResult.edgeCases.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                      Edge Cases
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700 dark:text-slate-300">
                      {reviewResult.edgeCases.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        {post.isLocked ? (
          <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            This thread is locked by moderators. New comments are disabled.
          </p>
        ) : (
          <div className="mb-6">
            <CommentComposer postId={post.id} onSubmitted={loadPost} />
          </div>
        )}

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Comments ({comments.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            {comments.length > 0 && (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={commentSearch}
                    onChange={(e) => setCommentSearch(e.target.value)}
                    placeholder="Filter comments..."
                    aria-label="Filter comments"
                    className="w-40 rounded-lg border border-slate-200 bg-slate-50 py-1 pr-2.5 pl-8 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setOpOnly((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    opOnly
                      ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-500/70 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  OP Replies
                </button>
              </>
            )}

            <div className="flex items-center rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['best', 'new', 'old'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setCommentSort(s)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                    commentSort === s
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>

        <CommentTree
          postId={post.id}
          postAuthorUid={post.authorUid}
          isLocked={post.isLocked}
          comments={comments}
          searchQuery={commentSearch}
          opOnly={opOnly}
          onRefresh={loadPost}
        />
      </section>

      {relatedPosts.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Related Discussions
            </h2>
            {post.communitySlug && (
              <Link
                to={`/c/${post.communitySlug}`}
                className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                More in c/{post.communitySlug} →
              </Link>
            )}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {relatedPosts.map((rp) => {
              const target = rp.communitySlug ? `/c/${rp.communitySlug}/post/${rp.id}` : `/post/${rp.id}`;
              return (
                <Link
                  key={rp.id}
                  to={target}
                  className="flex flex-col justify-between rounded-lg border border-slate-200 p-3.5 transition-colors hover:border-sky-400 dark:border-slate-800 dark:hover:border-sky-500"
                >
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {rp.communitySlug ? `c/${rp.communitySlug}` : 'Personal Post'}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>@{rp.authorUsername}</span>
                    </p>
                    <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rp.title}
                    </h3>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{rp.score} pts</span>
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" />
                      {rp.commentCount}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Post">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Title</label>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Flair</label>
            <input
              type="text"
              value={editFlair}
              onChange={(e) => setEditFlair(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Body</label>
            <textarea
              rows={6}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={editSpoiler}
              onChange={(e) => setEditSpoiler(e.target.checked)}
            />
            Mark post as spoiler
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white dark:bg-sky-500"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDeletePost}
        title="Delete Post"
        description="Are you sure you want to delete this post? This action cannot be undone."
        confirmLabel="Delete Post"
        danger
      />
    </div>
  );
}
