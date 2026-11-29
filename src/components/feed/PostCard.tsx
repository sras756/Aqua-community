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
import { Modal } from '../ui/Modal';

interface PostCardProps {
  post: Post;
  compact?: boolean;
  onUpdated?: (next: Post) => void;
}

export function PostCard({ post: initialPost, compact = false, onUpdated }: PostCardProps) {
  const { profile, loginWithGoogle } = useAuth();
  const [post, setPost] = useState<Post>(initialPost);
  const [spoilerOpen, setSpoilerOpen] = useState(
    Boolean(profile?.privacy.autoRevealSpoilers) || !initialPost.isSpoiler,
  );
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or self-promotion');
  const [reportDetails, setReportDetails] = useState('');
  const [reportDone, setReportDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setPost(initialPost);
  }, [initialPost]);

  const updatePost = (next: Post) => {
    setPost(next);
    onUpdated?.(next);
  };

  const handleVote = async (dir: 1 | -1) => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    const nextVal = post.userVote === dir ? 0 : dir;
    try {
      const data = await apiFetch<{ score: number; userVote: -1 | 0 | 1 }>('/api/votes', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'post', targetId: post.id, value: nextVal }),
      });
      updatePost({ ...post, score: data.score, userVote: data.userVote });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Vote failed');
    }
  };

  const handleBookmark = async () => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    try {
      const data = await apiFetch<{ bookmarked: boolean }>(`/api/bookmarks/${post.id}`, {
        method: 'POST',
      });
      updatePost({ ...post, isBookmarked: data.bookmarked });
    } catch (err: any) {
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

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'post',
          targetId: post.id,
          communityId: post.communityId,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      setReportDone(true);
      setTimeout(() => {
        setReportOpen(false);
        setReportDone(false);
        setReportDetails('');
      }, 1200);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Report failed');
    }
  };

  const autoReveal = Boolean(profile?.privacy.autoRevealSpoilers);

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 sm:p-5 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700">
      <div className="flex gap-3 sm:gap-4">
        {/* Vote Rail */}
        <div className="flex flex-col items-center gap-1 pt-0.5">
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
            <Link to={`/u/${post.authorUsername}`} className="hover:underline">
              @{post.authorUsername}
            </Link>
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

          <h3 className="mt-1.5 text-lg font-semibold leading-snug text-slate-900 dark:text-slate-100">
            {compact ? (
              <Link to={postUrl} className="hover:text-sky-600 dark:hover:text-sky-400">
                {post.title}
              </Link>
            ) : (
              post.title
            )}
          </h3>

          {post.isSpoiler && !spoilerOpen ? (
            <div className="mt-3 flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-100/80 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-800/60">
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
            <div className="mt-2.5 space-y-3">
              {post.body && (
                <div className={compact ? 'line-clamp-4' : ''}>
                  <MarkdownRenderer content={post.body} autoRevealSpoilers={autoReveal} />
                </div>
              )}

              {/* Media Gallery */}
              {post.mediaUrls.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {post.mediaUrls.map((url, idx) => {
                    const isVideo = url.endsWith('.mp4') || url.endsWith('.webm');
                    return isVideo ? (
                      <video
                        key={idx}
                        src={url}
                        controls
                        className="max-h-96 w-full rounded-lg border border-slate-200 bg-black object-contain dark:border-slate-800"
                      />
                    ) : (
                      <img
                        key={idx}
                        src={url}
                        alt={`${post.title} media ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="max-h-96 w-full rounded-lg border border-slate-200 object-cover dark:border-slate-800"
                      />
                    );
                  })}
                </div>
              )}

              {/* Link Preview */}
              {post.linkUrl && isSafeHttpUrl(post.linkUrl) && (
                <a
                  href={post.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {post.linkPreview?.siteName || new URL(post.linkUrl).hostname}
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {post.linkPreview?.title || post.linkUrl}
                    </p>
                    {post.linkPreview?.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                        {post.linkPreview.description}
                      </p>
                    )}
                  </div>
                  <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                </a>
              )}

              {/* Code Snippet */}
              {post.codeSnippet && (
                <CodeSnippetBlock
                  code={post.codeSnippet.code}
                  language={post.codeSnippet.language}
                  filename={post.codeSnippet.filename}
                />
              )}

              {/* Interactive Poll */}
              {post.poll && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium">Community Poll</span>
                    <span className="tabular-nums">
                      {post.poll.totalVotes} votes · Closes{' '}
                      {new Date(post.poll.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {post.poll.options.map((opt) => {
                      const pct =
                        post.poll && post.poll.totalVotes > 0
                          ? Math.round((opt.votes / post.poll.totalVotes) * 100)
                          : 0;
                      const picked = post.poll?.userVoteOptionId === opt.id;
                      const locked = Boolean(post.poll?.userVoteOptionId) || new Date(post.poll!.expiresAt).getTime() < Date.now();
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={locked}
                          onClick={() => handlePollVote(opt.id)}
                          className={`relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                            picked
                              ? 'border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/40'
                              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'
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

              {/* Vibe Coding Prompt Block */}
              {post.vibePrompt && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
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
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {copiedPrompt ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedPrompt ? 'Copied Prompt' : 'Copy Prompt'}
                    </button>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Goal: {post.vibePrompt.goal}
                  </p>
                  <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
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

              {/* Game Devlog Metadata */}
              {post.devlog && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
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
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 transition-colors hover:border-sky-400 dark:border-slate-800 dark:bg-slate-800/50"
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
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-1 sm:gap-2">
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
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 font-medium transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{copiedLink ? 'Link Copied' : 'Share'}</span>
              </button>

              {profile && (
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
                        : 'hover:bg-slate-100 text-slate-600 dark:text-slate-400 dark:hover:bg-slate-800'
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

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="Report Post" maxWidth="max-w-md">
        {reportDone ? (
          <p className="py-4 text-sm font-medium text-emerald-600 dark:text-emerald-400">
            Report submitted to community moderators.
          </p>
        ) : (
          <form onSubmit={submitReport} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Reason
              </label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option>Spam or self-promotion</option>
                <option>Unmarked spoiler</option>
                <option>Harassment or hate speech</option>
                <option>Misinformation or unsafe link</option>
                <option>Off-topic or violates community rules</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Additional context (optional)
              </label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Submit Report
              </button>
            </div>
          </form>
        )}
      </Modal>
    </article>
  );
}
