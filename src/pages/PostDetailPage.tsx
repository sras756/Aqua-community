import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit3, Lock, Pin, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import type { CommentItem, Community, Post } from '../shared/types';
import { PostCard } from '../components/feed/PostCard';
import { CommentComposer, CommentTree } from '../components/comments/CommentTree';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';

export function PostDetailPage() {
  const { postId } = useParams<{ postId: string; slug?: string }>();
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [post, setPost] = useState<Post | null>(null);
  const [community, setCommunity] = useState<Community | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentSort, setCommentSort] = useState<'best' | 'new' | 'old'>('best');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editFlair, setEditFlair] = useState('');
  const [editSpoiler, setEditSpoiler] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loadPost = useCallback(async () => {
    if (!postId) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{
        post: Post;
        community: Community | null;
        comments: CommentItem[];
      }>(`/api/posts/${postId}?commentSort=${commentSort}`);
      setPost(data.post);
      setCommunity(data.community);
      setComments(data.comments || []);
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

  if (loading) {
    return <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />;
  }

  if (error || !post) {
    return (
      <EmptyState
        title="Post unavailable"
        description={error || 'This post may have been removed or belongs to a private community.'}
        actionLabel="Back to Feed"
        actionTo="/"
      />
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

  return (
    <div className="mx-auto max-w-4xl space-y-5">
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

      <PostCard post={post} onUpdated={setPost} />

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

        <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Comments ({comments.length})
          </h2>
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

        <CommentTree
          postId={post.id}
          isLocked={post.isLocked}
          comments={comments}
          onRefresh={loadPost}
        />
      </section>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Post">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Title</label>
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Flair</label>
            <input
              type="text"
              value={editFlair}
              onChange={(e) => setEditFlair(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Body</label>
            <textarea
              rows={6}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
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
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700"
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
