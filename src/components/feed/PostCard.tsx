import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowBigDown,
  ArrowBigUp,
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Flag,
  FolderPlus,
  Lock,
  MessageSquare,
  Pin,
  Share2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { formatBytes, formatCount, timeAgo } from '../../lib/format';
import { POST_TYPE_LABELS, REACTION_LABELS, REACTION_TYPES, type ReactionType } from '../../shared/taxonomy';
import { isSafeHttpUrl } from '../../shared/validators';
import type { Post } from '../../shared/types';
import { CodeSnippetBlock, MarkdownRenderer } from '../ui/MarkdownRenderer';
import { ReportModal } from '../ui/ReportModal';
import { ImageLightbox } from '../ui/ImageLightbox';
import { SaveToCollectionModal } from '../collections/SaveToCollectionModal';
import { RoleFlairTag, VerifiedCreatorBadge } from '../ui/CreatorBadge';

interface PostCardProps {
  post: Post;
  compact?: boolean;
  density?: 'comfortable' | 'compact';
  onUpdated?: (next: Post) => void;
}

export function PostCard({
  post: initialPost,
  compact = false,
  density = 'comfortable',
  onUpdated,
}: PostCardProps) {
  const { profile, loginWithGoogle } = useAuth();
  const [post, setPost] = useState<Post>(initialPost);
  const [spoilerOpen, setSpoilerOpen] = useState(
    Boolean(profile?.privacy.autoRevealSpoilers) || !initialPost.isSpoiler,
  );
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [collectOpen, setCollectOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setPost(initialPost);
  }, [initialPost]);

  const updatePost = (next: Post) => {
    setPost(next);
    onUpdated?.(next);
  };

  const wordCount = post.body ? post.body.trim().split(/\s+/).filter(Boolean).length : 0;
  const readingMinutes = wordCount >= 140 ? Math.max(1, Math.round(wordCount / 220)) : 0;
  const imageMediaUrls = post.mediaUrls.filter(
    (url) => !url.endsWith('.mp4') && !url.endsWith('.webm'),
  );

  const handleVote = async (dir: 1 | -1) => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    const prevPost = post;
    const nextVal: -1 | 0 | 1 = post.userVote === dir ? 0 : dir;
    const delta = nextVal - post.userVote;
    setErrorMsg('');
    updatePost({ ...post, score: post.score + delta, userVote: nextVal });
    try {
      const data = await apiFetch<{ score: number; userVote: -1 | 0 | 1 }>('/api/votes', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'post', targetId: post.id, value: nextVal }),
      });
      updatePost({ ...post, score: data.score, userVote: data.userVote });
    } catch (err: any) {
      updatePost(prevPost);
      setErrorMsg(err?.message || 'Vote failed');
    }
  };

  const handleBookmark = async () => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    const prevPost = post;
    setErrorMsg('');
    updatePost({ ...post, isBookmarked: !post.isBookmarked });
    try {
      const data = await apiFetch<{ bookmarked: boolean }>(`/api/bookmarks/${post.id}`, {
        method: 'POST',
      });
      updatePost({ ...post, isBookmarked: data.bookmarked });
    } catch (err: any) {
      updatePost(prevPost);
      setErrorMsg(err?.message || 'Bookmark failed');
    }
  };

  const handleReaction = async (reaction: ReactionType) => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    try {
      const data = await apiFetch<{
        reactions: Record<ReactionType, number>;
        userReaction: ReactionType | null;
      }>(`/api/posts/${post.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ reaction }),
      });
      updatePost({ ...post, reactions: data.reactions, userReaction: data.userReaction });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Reaction failed');
    }
  };

  const handlePollVote = async (optionId: string) => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    try {
      const data = await apiFetch<{ poll: Post['poll'] }>(`/api/posts/${post.id}/poll-vote`, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      updatePost({ ...post, poll: data.poll });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Poll vote failed');
    }
  };

  const postUrl = post.communitySlug ? `/c/${post.communitySlug}/post/${post.id}` : `/post/${post.id}`;

  const handleShare = async () => {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const url = `${window.location.origin}${base}${postUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: post.title, url });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setErrorMsg('Unable to copy link to clipboard');
    }
  };

  const autoReveal = Boolean(profile?.privacy.autoRevealSpoilers);
  const isDense = density === 'compact';

  return (
    <article
      className={`rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#0d1420] dark:hover:border-slate-700 ${
        isDense ? 'p-3.5 sm:px-4 sm:py-3.5' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex gap-3 sm:gap-4">
        {/* Vote Rail */}
        <div className="flex flex-col items-center gap-0.5 pt-0.5">
          <button
            type="button"
            onClick={() => handleVote(1)}
            aria-label="Upvote post"
            className={`rounded-md p-1 transition-colors ${
              post.userVote === 1
                ? 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ArrowBigUp className="h-5 w-5" />
          </button>
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
            {formatCount(post.score)}
          </span>
          <button
            type="button"
            onClick={() => handleVote(-1)}
            aria-label="Downvote post"
            className={`rounded-md p-1 transition-colors ${
              post.userVote === -1
                ? 'bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ArrowBigDown className="h-5 w-5" />
          </button>
        </div>

        {/* Main Content */}
        <div className="min-w-0 flex-1">
          {/* Unboxed Zero-Pill Metadata Line */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            {post.communitySlug ? (
              <Link
                to={`/c/${post.communitySlug}`}
                className="font-semibold text-slate-800 hover:text-sky-600 dark:text-slate-200 dark:hover:text-sky-400"
              >
                c/{post.communitySlug}
              </Link>
            ) : (
              <Link
                to={`/u/${post.authorUsername}`}
                className="font-semibold text-sky-700 hover:text-sky-600 dark:text-sky-400 dark:hover:text-sky-300"
              >
                Personal Post
              </Link>
            )}
            {post.communityCategory && (
              <>
                <span aria-hidden="true">·</span>
                <span>{post.communityCategory}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Link to={`/u/${post.authorUsername}`} className="hover:underline">
                @{post.authorUsername}
              </Link>
              <VerifiedCreatorBadge verified={post.authorVerifiedCreator} />
            </span>
            {post.authorRoleFlair && (
              <>
                <span aria-hidden="true">·</span>
                <RoleFlairTag flair={post.authorRoleFlair} />
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{timeAgo(post.createdAt)}</span>
            {post.editedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Edited</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{POST_TYPE_LABELS[post.postType]}</span>
            {readingMinutes > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{readingMinutes} min read</span>
              </>
            )}
            {post.flair && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-sky-700 dark:text-sky-300">{post.flair}</span>
              </>
            )}
            {post.isPinned && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <Pin className="h-3 w-3" /> Pinned
                </span>
              </>
            )}
            {post.isLocked && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <Lock className="h-3 w-3" /> Locked
                </span>
              </>
            )}
          </div>

          <h3
            className={`mt-1.5 font-semibold leading-snug text-slate-900 dark:text-slate-100 ${
              isDense ? 'text-base' : 'text-lg'
            }`}
          >
            {compact ? (
              <Link to={postUrl} className="hover:text-sky-600 dark:hover:text-sky-400">
                {post.title}
              </Link>
            ) : (
              post.title
            )}
          </h3>

          {post.isSpoiler && !spoilerOpen ? (
            <div className="mt-3 flex flex-col items-center justify-center rounded-lg bg-slate-100/80 px-4 py-7 text-center dark:bg-slate-900/70">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Contains Spoilers
              </p>
              <button
                type="button"
                onClick={() => setSpoilerOpen(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-600"
              >
                <Eye className="h-3.5 w-3.5" />
                Click to Reveal
              </button>
            </div>
          ) : (
            <div className={isDense ? 'mt-1.5 space-y-2' : 'mt-2.5 space-y-3'}>
              {post.body && (
                <div className={compact ? (isDense ? 'line-clamp-2 text-sm' : 'line-clamp-4') : ''}>
                  <MarkdownRenderer content={post.body} autoRevealSpoilers={autoReveal} />
                </div>
              )}

              {/* Media Gallery */}
              {post.mediaUrls.length > 0 && !isDense && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {post.mediaUrls.map((url, idx) => {
                    const isVideo = url.endsWith('.mp4') || url.endsWith('.webm');
                    const imgIdx = isVideo ? -1 : imageMediaUrls.indexOf(url);
                    return isVideo ? (
                      <video
                        key={idx}
                        src={url}
                        controls
                        className="max-h-96 w-full rounded-lg bg-black object-contain"
                      />
                    ) : (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          if (imgIdx >= 0) setLightboxIndex(imgIdx);
                        }}
                        aria-label={`View ${post.title} image ${idx + 1} full screen`}
                        className="group relative block overflow-hidden rounded-lg bg-slate-100 text-left dark:bg-slate-900"
                      >
                        <img
                          src={url}
                          alt={`${post.title} media ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="max-h-96 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Link Preview — Flat Tonal Surface */}
              {post.linkUrl && isSafeHttpUrl(post.linkUrl) && (
                <a
                  href={post.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 p-3.5 transition-colors hover:bg-slate-100/80 dark:bg-slate-900/70 dark:hover:bg-slate-800/70"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {post.linkPreview?.siteName || new URL(post.linkUrl).hostname}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {post.linkPreview?.title || post.linkUrl}
                    </p>
                    {!isDense && post.linkPreview?.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                        {post.linkPreview.description}
                      </p>
                    )}
                  </div>
                  <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                </a>
              )}

              {/* Code Snippet */}
              {post.codeSnippet && !isDense && (
                <CodeSnippetBlock
                  code={post.codeSnippet.code}
                  language={post.codeSnippet.language}
                  filename={post.codeSnippet.filename}
                />
              )}

              {/* Interactive Poll — Hairline Section */}
              {post.poll && (
                <div className="space-y-2 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">Community Poll</span>
                    <span className="tabular-nums">
                      {post.poll.totalVotes} votes · Closes{' '}
                      {new Date(post.poll.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {post.poll.options.map((opt) => {
                      const pct =
                        post.poll && post.poll.totalVotes > 0
                          ? Math.round((opt.votes / post.poll.totalVotes) * 100)
                          : 0;
                      const picked = post.poll?.userVoteOptionId === opt.id;
                      const locked =
                        Boolean(post.poll?.userVoteOptionId) ||
                        new Date(post.poll!.expiresAt).getTime() < Date.now();
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={locked}
                          onClick={() => handlePollVote(opt.id)}
                          className={`relative w-full overflow-hidden rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                            picked
                              ? 'bg-sky-50/80 text-sky-900 ring-1 ring-sky-500/60 dark:bg-sky-950/40 dark:text-sky-100'
                              : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/80 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-sky-500/15 dark:bg-sky-400/15"
                            style={{ width: `${post.poll?.userVoteOptionId ? pct : 0}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-800 dark:text-slate-100">
                              {opt.label}
                            </span>
                            {post.poll?.userVoteOptionId && (
                              <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                                {pct}% ({opt.votes})
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Vibe Coding Prompt Block — Hairline & Tonal */}
              {post.vibePrompt && !isDense && (
                <div className="space-y-2.5 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {post.vibePrompt.tag}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{post.vibePrompt.modelOrTool}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(post.vibePrompt!.prompt);
                        setCopiedPrompt(true);
                        setTimeout(() => setCopiedPrompt(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {copiedPrompt ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedPrompt ? 'Copied Prompt' : 'Copy Prompt'}
                    </button>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Goal: {post.vibePrompt.goal}
                  </p>
                  <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:bg-[#070b12] dark:text-slate-200">
                    {post.vibePrompt.prompt}
                  </pre>
                  {post.vibePrompt.outcomeNotes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Outcome: {post.vibePrompt.outcomeNotes}
                    </p>
                  )}
                  {post.vibePrompt.repoOrDemoUrl && isSafeHttpUrl(post.vibePrompt.repoOrDemoUrl) && (
                    <a
                      href={post.vibePrompt.repoOrDemoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Live Demo / Repository <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              )}

              {/* Game Devlog Metadata — Hairline Separation */}
              {post.devlog && !isDense && (
                <div className="space-y-1.5 border-t border-slate-200/70 pt-3 dark:border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Engine: {post.devlog.engine}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Milestone: {post.devlog.milestone}</span>
                    {post.devlog.playtestRequested && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-sky-600 dark:text-sky-400">
                          Playtest Feedback Requested
                        </span>
                      </>
                    )}
                  </div>
                  {post.devlog.playableUrl && isSafeHttpUrl(post.devlog.playableUrl) && (
                    <a
                      href={post.devlog.playableUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Open Playable Build <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              )}

              {/* Google Drive Attachment */}
              {post.driveAttachment && isSafeHttpUrl(post.driveAttachment.webViewLink) && (
                <a
                  href={post.driveAttachment.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3.5 py-2.5 transition-colors hover:bg-slate-100 dark:bg-slate-900/70 dark:hover:bg-slate-800/70"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {post.driveAttachment.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Google Drive Attachment
                        {post.driveAttachment.sizeBytes
                          ? ` · ${formatBytes(post.driveAttachment.sizeBytes)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
                </a>
              )}
            </div>
          )}

          {errorMsg && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
          )}

          {/* Action Row */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
              <Link
                to={postUrl}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span className="tabular-nums">{post.commentCount}</span>
                <span>Comments</span>
              </Link>

              <button
                type="button"
                onClick={handleBookmark}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors ${
                  post.isBookmarked
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>{post.isBookmarked ? 'Saved' : 'Save'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCollectOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>Collect</span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{copiedLink ? 'Link Copied' : 'Share'}</span>
              </button>

              {profile && profile.uid !== post.authorUid && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Report</span>
                </button>
              )}
            </div>

            {/* Lightweight Reactions */}
            <div className="flex flex-wrap items-center gap-1">
              {REACTION_TYPES.map((rKey) => {
                const count = post.reactions?.[rKey] || 0;
                const active = post.userReaction === rKey;
                return (
                  <button
                    key={rKey}
                    type="button"
                    onClick={() => handleReaction(rKey)}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors tabular-nums ${
                      active
                        ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {REACTION_LABELS[rKey]} {count > 0 ? count : ''}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="post"
        targetId={post.id}
        communityId={post.communityId || null}
        targetLabel={`Post: ${post.title}`}
        targetPreview={post.body}
      />

      <SaveToCollectionModal
        open={collectOpen}
        onClose={() => setCollectOpen(false)}
        item={{
          itemType: 'post',
          targetId: post.id,
          title: post.title,
          subtitle: post.communitySlug ? `c/${post.communitySlug} · @${post.authorUsername}` : `@${post.authorUsername}`,
          url: postUrl,
          coverUrl: post.mediaUrls?.[0] || '',
        }}
      />

      <ImageLightbox
        images={imageMediaUrls}
        activeIndex={lightboxIndex}
        altPrefix={post.title}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />
    </article>
  );
}
