import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowBigDown, ArrowBigUp, CornerDownRight, Edit3, Flag, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import type { CommentItem } from '../../shared/types';
import { MarkdownRenderer } from '../ui/MarkdownRenderer';
import { ConfirmModal } from '../ui/Modal';
import { ReportModal } from '../ui/ReportModal';

interface CommentTreeProps {
  postId: string;
  postAuthorUid?: string;
  isLocked: boolean;
  comments: CommentItem[];
  searchQuery?: string;
  opOnly?: boolean;
  onRefresh: () => void;
}

interface CommentNode extends CommentItem {
  children: CommentNode[];
}

export function CommentComposer({
  postId,
  parentId = null,
  placeholder = 'Write a comment... Supports Markdown, ||spoilers||, and @mentions.',
  onSubmitted,
  onCancel,
}: {
  postId: string;
  parentId?: string | null;
  placeholder?: string;
  onSubmitted: () => void;
  onCancel?: () => void;
}) {
  const { profile, loginWithGoogle, loginAnonymously } = useAuth();
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!profile) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <span>Join the discussion:</span>
        <button
          type="button"
          onClick={() => loginWithGoogle()}
          className="font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          Sign in with Google
        </button>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => loginAnonymously()}
          className="font-medium text-slate-700 hover:underline dark:text-slate-200"
        >
          Continue as Guest
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/comments', {
        method: 'POST',
        body: JSON.stringify({ postId, parentId, body }),
      });
      setBody('');
      onSubmitted();
    } catch (err: any) {
      setError(err?.message || 'Failed to post comment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <textarea
        rows={parentId ? 3 : 4}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || !body.trim()}
          className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50 dark:bg-sky-500 dark:hover:bg-sky-600"
        >
          {submitting ? 'Posting...' : parentId ? 'Reply' : 'Comment'}
        </button>
      </div>
    </form>
  );
}

function CommentBranch({
  node,
  postId,
  postAuthorUid,
  isLocked,
  depthLevel,
  onRefresh,
  focusedRootId,
  onFocusThread,
}: {
  node: CommentNode;
  postId: string;
  postAuthorUid?: string;
  isLocked: boolean;
  depthLevel: number;
  onRefresh: () => void;
  focusedRootId: string | null;
  onFocusThread: (id: string) => void;
}) {
  const { profile, loginWithGoogle } = useAuth();
  const [replyOpen, setReplyOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(node.body);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const handleVote = async (val: 1 | -1) => {
    if (!profile) {
      await loginWithGoogle();
      return;
    }
    const nextVal = node.userVote === val ? 0 : val;
    await apiFetch('/api/votes', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'comment', targetId: node.id, value: nextVal }),
    });
    onRefresh();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch(`/api/comments/${node.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ body: editBody }),
    });
    setEditing(false);
    onRefresh();
  };

  const handleDelete = async () => {
    await apiFetch(`/api/comments/${node.id}`, { method: 'DELETE' });
    setDeleteOpen(false);
    onRefresh();
  };

  const visualCap = 5;
  const canEdit = Boolean(profile && !node.isDeleted && (profile.uid === node.authorUid || profile.role === 'admin'));

  return (
    <div className={depthLevel > 0 ? 'mt-3 pl-4 sm:pl-6 border-l border-slate-200 dark:border-slate-800' : 'mt-4'}>
      <div className="flex items-start gap-2.5">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="font-mono text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              title={collapsed ? 'Expand thread' : 'Collapse thread'}
            >
              [{collapsed ? '+' : '−'}]
            </button>
            {node.isDeleted ? (
              <span className="font-medium text-slate-500">[deleted]</span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Link to={`/u/${node.authorUsername}`} className="font-semibold text-slate-800 hover:underline dark:text-slate-200">
                  @{node.authorUsername}
                </Link>
                {postAuthorUid && node.authorUid === postAuthorUid && (
                  <span className="font-mono text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                    OP
                  </span>
                )}
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span>{timeAgo(node.createdAt)}</span>
            {node.editedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Edited</span>
              </>
            )}
          </div>

          {!collapsed && (
            <>
              <div className="mt-1.5">
                {editing ? (
                  <form onSubmit={handleSaveEdit} className="space-y-2">
                    <textarea
                      rows={3}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <MarkdownRenderer
                    content={node.body}
                    autoRevealSpoilers={Boolean(profile?.privacy.autoRevealSpoilers)}
                  />
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleVote(1)}
                    aria-label="Upvote comment"
                    className={node.userVote === 1 ? 'text-sky-600 dark:text-sky-400' : 'hover:text-slate-800 dark:hover:text-slate-200'}
                  >
                    <ArrowBigUp className="h-4 w-4" />
                  </button>
                  <span className="font-mono tabular-nums font-medium">{node.score}</span>
                  <button
                    type="button"
                    onClick={() => handleVote(-1)}
                    aria-label="Downvote comment"
                    className={node.userVote === -1 ? 'text-red-600 dark:text-red-400' : 'hover:text-slate-800 dark:hover:text-slate-200'}
                  >
                    <ArrowBigDown className="h-4 w-4" />
                  </button>
                </div>

                {!isLocked && !node.isDeleted && (
                  <button
                    type="button"
                    onClick={() => setReplyOpen((r) => !r)}
                    className="inline-flex items-center gap-1 font-medium hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <CornerDownRight className="h-3.5 w-3.5" /> Reply
                  </button>
                )}

                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditBody(node.body);
                        setEditing(true);
                      }}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteOpen(true)}
                      className="inline-flex items-center gap-1 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </>
                )}

                {profile && !node.isDeleted && profile.uid !== node.authorUid && (
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    className="inline-flex items-center gap-1 hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Flag className="h-3.5 w-3.5" /> Report
                  </button>
                )}
              </div>

              {replyOpen && (
                <div className="mt-3">
                  <CommentComposer
                    postId={postId}
                    parentId={node.id}
                    placeholder={`Reply to @${node.authorUsername}...`}
                    onCancel={() => setReplyOpen(false)}
                    onSubmitted={() => {
                      setReplyOpen(false);
                      onRefresh();
                    }}
                  />
                </div>
              )}

              {node.children.length > 0 && (
                <div>
                  {depthLevel >= visualCap && focusedRootId !== node.id ? (
                    <button
                      type="button"
                      onClick={() => onFocusThread(node.id)}
                      className="mt-2 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Continue this thread ({node.children.length} more) →
                    </button>
                  ) : (
                    node.children.map((child) => (
                      <CommentBranch
                        key={child.id}
                        node={child}
                        postId={postId}
                        postAuthorUid={postAuthorUid}
                        isLocked={isLocked}
                        depthLevel={depthLevel + 1}
                        onRefresh={onRefresh}
                        focusedRootId={focusedRootId}
                        onFocusThread={onFocusThread}
                      />
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete Comment"
        description="This will remove your comment content while keeping any nested replies intact."
        confirmLabel="Delete Comment"
        danger
      />

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="comment"
        targetId={node.id}
        communityId={node.communitySlug || null}
        targetLabel={`Comment by @${node.authorUsername}`}
        targetPreview={node.body}
      />
    </div>
  );
}

export function CommentTree({
  postId,
  postAuthorUid,
  isLocked,
  comments,
  searchQuery = '',
  opOnly = false,
  onRefresh,
}: CommentTreeProps) {
  const [focusedRootId, setFocusedRootId] = useState<string | null>(null);

  const tree = useMemo(() => {
    const map = new Map<string, CommentNode>();
    for (const c of comments) {
      map.set(c.id, { ...c, children: [] });
    }
    const roots: CommentNode[] = [];
    for (const c of comments) {
      const node = map.get(c.id)!;
      if (c.parentId && map.has(c.parentId)) {
        map.get(c.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const filterTree = (nodes: CommentNode[]): CommentNode[] => {
      if (!q && !opOnly) return nodes;
      const out: CommentNode[] = [];
      for (const n of nodes) {
        const filteredChildren = filterTree(n.children);
        const matchesQ =
          !q ||
          n.body.toLowerCase().includes(q) ||
          n.authorUsername.toLowerCase().includes(q);
        const matchesOp = !opOnly || (Boolean(postAuthorUid) && n.authorUid === postAuthorUid);
        if ((matchesQ && matchesOp) || filteredChildren.length > 0) {
          out.push({ ...n, children: filteredChildren });
        }
      }
      return out;
    };

    if (focusedRootId && map.has(focusedRootId)) {
      return filterTree([map.get(focusedRootId)!]);
    }
    return filterTree(roots);
  }, [comments, focusedRootId, searchQuery, opOnly, postAuthorUid]);

  const isFiltered = Boolean(searchQuery.trim() || opOnly);

  return (
    <div className="space-y-4">
      {focusedRootId && (
        <button
          type="button"
          onClick={() => setFocusedRootId(null)}
          className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          ← View full comment tree
        </button>
      )}
      {tree.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
          {isFiltered
            ? 'No comments match the current filter.'
            : 'No comments yet. Start the discussion above.'}
        </p>
      ) : (
        tree.map((node) => (
          <CommentBranch
            key={node.id}
            node={node}
            postId={postId}
            postAuthorUid={postAuthorUid}
            isLocked={isLocked}
            depthLevel={0}
            onRefresh={onRefresh}
            focusedRootId={focusedRootId}
            onFocusThread={setFocusedRootId}
          />
        ))
      )}
    </div>
  );
}
