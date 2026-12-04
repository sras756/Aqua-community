import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Edit3,
  FileText,
  Image as ImageIcon,
  LogOut,
  Plus,
  Reply,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { subscribeConversationMessages } from '../lib/firestoreDb';
import { timeAgo } from '../lib/format';
import { isSafeHttpUrl } from '../shared/validators';
import type { ChatMessage, Conversation, DriveAttachment, UserProfile } from '../shared/types';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { DrivePickerModal } from '../components/ui/DrivePickerModal';
import { SeoHead } from '../components/seo/SeoHead';

export function MessagesPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const { profile, isAnonymous, loginWithGoogle, upgradeWithGoogle } = useAuth();
  const { subscribe, sendTyping } = useRealtime();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(conversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, number>>({});
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const [driveAttachment, setDriveAttachment] = useState<DriveAttachment | null>(null);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [chatType, setChatType] = useState<'direct' | 'group'>('direct');
  const [groupTitle, setGroupTitle] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [foundUsers, setFoundUsers] = useState<UserProfile[]>([]);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [chatError, setChatError] = useState('');

  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [editText, setEditText] = useState('');
  const [deleteMsgTarget, setDeleteMsgTarget] = useState<ChatMessage | null>(null);
  const [threadError, setThreadError] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await apiFetch<{ conversations: Conversation[] }>('/api/conversations');
      setConversations(data.conversations || []);
      if (!activeId && data.conversations.length > 0 && !conversationId) {
        setActiveId(data.conversations[0].id);
      }
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to load conversations.');
    }
  }, [profile, activeId, conversationId]);

  const loadMessages = useCallback(async (id: string) => {
    try {
      const data = await apiFetch<{ conversation: Conversation; messages: ChatMessage[] }>(
        `/api/conversations/${id}/messages`,
      );
      setMessages(data.messages || []);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...data.conversation, unreadCount: 0 } : c)),
      );
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to load messages.');
    }
  }, []);

  useEffect(() => {
    if (conversationId) setActiveId(conversationId);
  }, [conversationId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId || !profile) return;
    loadMessages(activeId);
    const unsub = subscribeConversationMessages(activeId, profile.uid, (nextMsgs) => {
      setMessages(nextMsgs);
    });
    return () => unsub();
  }, [activeId, profile, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    return subscribe((event) => {
      if (event.type === 'conversations:updated') {
        loadConversations();
      } else if (event.type === 'message:new') {
        const msg = event.payload as ChatMessage;
        if (msg.conversationId === activeId) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        }
        loadConversations();
      } else if (event.type === 'message:updated') {
        const upd = event.payload as { conversationId: string; id: string; body: string; editedAt: string };
        if (upd.conversationId === activeId) {
          setMessages((prev) =>
            prev.map((m) => (m.id === upd.id ? { ...m, body: upd.body, editedAt: upd.editedAt } : m)),
          );
        }
      } else if (event.type === 'message:deleted') {
        const del = event.payload as { conversationId: string; id: string };
        if (del.conversationId === activeId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === del.id
                ? { ...m, isDeleted: true, body: '[message deleted]', attachmentUrl: null, driveAttachment: null }
                : m,
            ),
          );
        }
      } else if (event.type === 'conversation:typing') {
        const tp = event.payload as { conversationId: string; uid: string; typingUntil: string };
        if (tp.conversationId === activeId) {
          setTypingUsers((prev) => ({
            ...prev,
            [tp.uid]: new Date(tp.typingUntil).getTime(),
          }));
        }
      }
    });
  }, [activeId, subscribe, loadConversations]);

  useEffect(() => {
    if (!newChatOpen) return;
    apiFetch<{ users: UserProfile[] }>(`/api/users/search?q=${encodeURIComponent(userSearch)}`)
      .then((d) => setFoundUsers(d.users || []))
      .catch(() => setFoundUsers([]));
  }, [newChatOpen, userSearch]);

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <SeoHead
          title="Messages"
          description="Sign in to exchange private direct messages and group conversations on Aqua Community."
          noIndex
        />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Real-Time Messaging</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Sign in with Google to exchange private direct messages and group conversations.
        </p>
        <div className="mt-5 flex flex-col items-center gap-3">
          <GoogleSignInButton onClick={loginWithGoogle} />
          <Link
            to="/login"
            className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            View sign-in options &rarr;
          </Link>
        </div>
      </div>
    );
  }

  if (isAnonymous) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <SeoHead
          title="Google Verification Required — Messages"
          description="Link your Google account to send direct messages on Aqua Community."
          noIndex
        />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Link Google Account for Messaging
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Anonymous guest sessions cannot initiate private direct messages or group chats. Link your Google account to unlock messaging while keeping all guest activity.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <GoogleSignInButton label="Link Google Account" onClick={upgradeWithGoogle} />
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

  const activeConversation = conversations.find((c) => c.id === activeId) || null;
  const activeTypingNames = activeConversation
    ? activeConversation.participants
        .filter((p) => p.uid !== profile.uid && (typingUsers[p.uid] || 0) > Date.now())
        .map((p) => `@${p.username}`)
    : [];

  const getConvLabel = (conv: Conversation) => {
    if (conv.type === 'group') return conv.title || 'Group Chat';
    const other = conv.participants.find((p) => p.uid !== profile.uid);
    return other ? `@${other.username}` : 'Direct Message';
  };

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    setChatError('');
    try {
      const data = await apiFetch<{ conversation: Conversation }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({
          type: chatType,
          title: groupTitle,
          participantUids: selectedUids,
        }),
      });
      setNewChatOpen(false);
      setSelectedUids([]);
      setGroupTitle('');
      await loadConversations();
      setActiveId(data.conversation.id);
      navigate(`/messages/${data.conversation.id}`);
    } catch (err: any) {
      setChatError(err?.message || 'Unable to start conversation');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || (!text.trim() && !attachment && !driveAttachment)) return;
    setThreadError('');
    try {
      await apiFetch(`/api/conversations/${activeId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          body: text.trim(),
          attachmentUrl: attachment?.url || '',
          attachmentName: attachment?.name || undefined,
          driveAttachment,
          replyToId: replyTo?.id || null,
        }),
      });
      setText('');
      setReplyTo(null);
      setAttachment(null);
      setDriveAttachment(null);
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to send message.');
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setThreadError('');
    try {
      const uploaded = await uploadMediaFile(file);
      setAttachment({ url: uploaded.url, name: uploaded.name });
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to upload attachment.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !editingMsg) return;
    setThreadError('');
    try {
      await apiFetch(`/api/conversations/${activeId}/messages/${editingMsg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ body: editText }),
      });
      setEditingMsg(null);
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to edit message.');
    }
  };

  const handleDeleteMsg = async () => {
    if (!activeId || !deleteMsgTarget) return;
    setThreadError('');
    try {
      await apiFetch(`/api/conversations/${activeId}/messages/${deleteMsgTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteMsgTarget(null);
    } catch (err: any) {
      setDeleteMsgTarget(null);
      setThreadError(err?.message || 'Unable to delete message.');
    }
  };

  const handleLeaveGroup = async () => {
    if (!activeId) return;
    setThreadError('');
    try {
      await apiFetch(`/api/conversations/${activeId}/leave`, { method: 'DELETE' });
      setActiveId(null);
      setMessages([]);
      loadConversations();
      navigate('/messages');
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to leave group.');
    }
  };

  return (
    <div className="grid h-[calc(100vh-8.5rem)] min-h-[520px] overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-[300px_minmax(0,1fr)] dark:border-slate-800 dark:bg-slate-900">
      <SeoHead
        title={activeConversation ? `${getConvLabel(activeConversation)} — Messages` : 'Messages'}
        description="Private direct messages and group conversations on Aqua Community."
        noIndex
      />
      {/* Left Conversation List */}
      <div className="flex flex-col border-b border-slate-200 md:border-b-0 md:border-r dark:border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">Messages</h1>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {conversations.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              No conversations yet. Start a direct message or group chat.
            </p>
          ) : (
            conversations.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => {
                  setActiveId(conv.id);
                  navigate(`/messages/${conv.id}`);
                }}
                className={`w-full px-4 py-3 text-left transition-colors ${
                  activeId === conv.id
                    ? 'bg-sky-50 dark:bg-sky-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {getConvLabel(conv)}
                  </span>
                  {conv.unreadCount > 0 && (
                    <span className="font-mono text-xs font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                      {conv.unreadCount} new
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {conv.lastMessagePreview || 'No messages yet'}
                </p>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right Thread View */}
      <div className="flex min-h-0 flex-col">
        {!activeConversation ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <Users className="h-8 w-8 text-slate-300 dark:text-slate-700" />
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Select a conversation or start a new one.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {getConvLabel(activeConversation)}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeConversation.participants.map((p) => `@${p.username}`).join(', ')}
                </p>
              </div>
              {activeConversation.type === 'group' && (
                <button
                  type="button"
                  onClick={handleLeaveGroup}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                >
                  <LogOut className="h-3.5 w-3.5" /> Leave Group
                </button>
              )}
            </div>

            {threadError && (
              <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {threadError}
              </div>
            )}

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.map((msg) => {
                const isSelf = msg.senderUid === profile.uid;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-sm ${
                        isSelf
                          ? 'bg-sky-600 text-white dark:bg-sky-500'
                          : 'border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-[11px] opacity-80">
                        <span className="font-semibold">@{msg.senderUsername}</span>
                        <span>{timeAgo(msg.createdAt)}</span>
                        {msg.editedAt && <span>· Edited</span>}
                      </div>

                      {msg.replyToPreview && (
                        <div className="mb-1.5 rounded bg-black/10 px-2 py-1 text-xs opacity-90">
                          Replying to: {msg.replyToPreview}
                        </div>
                      )}

                      <p className="whitespace-pre-wrap">{msg.body}</p>

                      {msg.attachmentUrl && (
                        <img
                          src={msg.attachmentUrl}
                          alt={msg.attachmentName || 'Attachment'}
                          className="mt-2 max-h-56 rounded-lg object-cover"
                        />
                      )}

                      {msg.driveAttachment && isSafeHttpUrl(msg.driveAttachment.webViewLink) && (
                        <a
                          href={msg.driveAttachment.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 flex items-center gap-1.5 rounded bg-black/15 px-2.5 py-1.5 text-xs underline"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {msg.driveAttachment.name}
                        </a>
                      )}
                    </div>

                    {!msg.isDeleted && (
                      <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-slate-400">
                        <button
                          type="button"
                          onClick={() => setReplyTo(msg)}
                          className="hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Reply className="inline h-3 w-3" /> Reply
                        </button>
                        {isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsg(msg);
                                setEditText(msg.body);
                              }}
                              className="hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              <Edit3 className="inline h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteMsgTarget(msg)}
                              className="hover:text-red-500"
                            >
                              <Trash2 className="inline h-3 w-3" /> Delete
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {activeTypingNames.length > 0 && (
              <p className="px-4 pb-1 text-xs text-slate-500">
                {activeTypingNames.join(', ')} typing...
              </p>
            )}

            <form
              onSubmit={handleSend}
              className="space-y-2 border-t border-slate-200 p-3 dark:border-slate-800"
            >
              {(replyTo || attachment || driveAttachment) && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  {replyTo && (
                    <span className="rounded bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      Replying to @{replyTo.senderUsername}{' '}
                      <button type="button" onClick={() => setReplyTo(null)} className="ml-1 text-red-500">
                        ×
                      </button>
                    </span>
                  )}
                  {attachment && (
                    <span className="rounded bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      File: {attachment.name}{' '}
                      <button type="button" onClick={() => setAttachment(null)} className="ml-1 text-red-500">
                        ×
                      </button>
                    </span>
                  )}
                  {driveAttachment && (
                    <span className="rounded bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      Drive: {driveAttachment.name}{' '}
                      <button type="button" onClick={() => setDriveAttachment(null)} className="ml-1 text-red-500">
                        ×
                      </button>
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                  <ImageIcon className="h-4 w-4" />
                  <input type="file" accept="image/*" onChange={handleUploadAttachment} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => setDrivePickerOpen(true)}
                  title="Attach from Google Drive"
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <FileText className="h-4 w-4" />
                </button>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (activeId) sendTyping(activeId);
                  }}
                  placeholder="Write a message..."
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* New Conversation Modal */}
      <Modal open={newChatOpen} onClose={() => setNewChatOpen(false)} title="Start Conversation">
        <form onSubmit={handleCreateConversation} className="space-y-4">
          {chatError && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {chatError}
            </div>
          )}

          <div className="flex gap-2">
            {(['direct', 'group'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setChatType(t);
                  setSelectedUids([]);
                }}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium capitalize ${
                  chatType === t
                    ? 'border-sky-600 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {t === 'direct' ? 'Direct (1-on-1)' : 'Group Chat'}
              </button>
            ))}
          </div>

          {chatType === 'group' && (
            <input
              type="text"
              required
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Group title..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          )}

          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search members by @username..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <div className="max-h-48 space-y-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {foundUsers.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No matching members found.</p>
            ) : (
              foundUsers.map((u) => {
                const picked = selectedUids.includes(u.uid);
                return (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => {
                      if (chatType === 'direct') {
                        setSelectedUids([u.uid]);
                      } else {
                        setSelectedUids((prev) =>
                          picked ? prev.filter((id) => id !== u.uid) : [...prev, u.uid],
                        );
                      }
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm text-slate-900 dark:text-slate-100 ${
                      picked ? 'bg-sky-50 dark:bg-sky-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span>
                      @{u.username} · {u.displayName}
                    </span>
                    <span className="text-xs text-sky-600 dark:text-sky-400">{picked ? 'Selected' : 'Select'}</span>
                  </button>
                );
              })
            )}
          </div>

          <button
            type="submit"
            disabled={selectedUids.length === 0}
            className="w-full rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Start Conversation
          </button>
        </form>
      </Modal>

      {/* Edit Message Modal */}
      <Modal open={Boolean(editingMsg)} onClose={() => setEditingMsg(null)} title="Edit Message">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <textarea
            rows={3}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingMsg(null)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700">
              Save
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteMsgTarget)}
        onClose={() => setDeleteMsgTarget(null)}
        onConfirm={handleDeleteMsg}
        title="Delete Message"
        description="Remove this message from the conversation?"
        confirmLabel="Delete"
        danger
      />

      <DrivePickerModal
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        onSelect={(att) => setDriveAttachment(att)}
      />
    </div>
  );
}
