import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  Bell,
  BellOff,
  Check,
  ChevronLeft,
  Code2,
  Copy,
  Download,
  Edit3,
  EyeOff,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Info,
  LogOut,
  Mail,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  Reply,
  Search,
  Send,
  SmilePlus,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useRealtime } from '../contexts/RealtimeContext';
import { useTheme } from '../contexts/ThemeContext';
import { apiFetch, uploadMediaFile } from '../lib/api';
import { subscribeConversationMessages } from '../lib/firestoreDb';
import { getInitials, timeAgo } from '../lib/format';
import { ALLOWED_CHAT_REACTIONS, isSafeAssetOrHttpUrl, isSafeHttpUrl } from '../shared/validators';
import type { ChatMessage, Conversation, DriveAttachment, UserProfile } from '../shared/types';
import { GoogleSignInButton } from '../components/ui/GoogleSignInButton';
import { ConfirmModal, Modal } from '../components/ui/Modal';
import { DrivePickerModal } from '../components/ui/DrivePickerModal';
import { SeoHead } from '../components/seo/SeoHead';

type ConversationFilter = 'all' | 'unread' | 'direct' | 'group';

function formatDayDivider(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function getDayKey(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function MessagesPage() {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const { profile, isAnonymous, loginWithGoogle, upgradeWithGoogle } = useAuth();
  const { subscribe, sendTyping } = useRealtime();
  const { activeSeason } = useTheme();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(conversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, number>>({});
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sending, setSending] = useState(false);
  const [driveAttachment, setDriveAttachment] = useState<DriveAttachment | null>(null);
  const [drivePickerOpen, setDrivePickerOpen] = useState(false);

  // Rail Filters & Thread Utilities
  const [convSearch, setConvSearch] = useState('');
  const [convFilter, setConvFilter] = useState<ConversationFilter>('all');
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [openReactionMsgId, setOpenReactionMsgId] = useState<string | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const [mentionPickerOpen, setMentionPickerOpen] = useState(false);

  // New Chat Modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [chatType, setChatType] = useState<'direct' | 'group'>('direct');
  const [groupTitle, setGroupTitle] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [foundUsers, setFoundUsers] = useState<UserProfile[]>([]);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [chatError, setChatError] = useState('');

  // Message Edit / Delete / Leave
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [editText, setEditText] = useState('');
  const [deleteMsgTarget, setDeleteMsgTarget] = useState<ChatMessage | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [threadError, setThreadError] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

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
    if (conversationId) {
      setActiveId(conversationId);
    }
  }, [conversationId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId || !profile) return;
    setThreadSearchQuery('');
    setThreadSearchOpen(false);
    loadMessages(activeId);
    const unsub = subscribeConversationMessages(activeId, profile.uid, (nextMsgs) => {
      setMessages(nextMsgs);
    });
    return () => unsub();
  }, [activeId, profile, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeId]);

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

  const getConvLabel = useCallback(
    (conv: Conversation) => {
      if (conv.type === 'group') return conv.title || 'Group Chat';
      const other = conv.participants.find((p) => p.uid !== profile?.uid);
      return other ? other.displayName || `@${other.username}` : 'Direct Message';
    },
    [profile?.uid],
  );

  const getConvSubLabel = useCallback(
    (conv: Conversation) => {
      if (conv.type === 'group') {
        return `${conv.participants.length} members`;
      }
      const other = conv.participants.find((p) => p.uid !== profile?.uid);
      return other ? `@${other.username}` : '';
    },
    [profile?.uid],
  );

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (convFilter === 'unread' && conv.unreadCount <= 0) return false;
      if (convFilter === 'direct' && conv.type !== 'direct') return false;
      if (convFilter === 'group' && conv.type !== 'group') return false;
      if (!q) return true;
      const label = getConvLabel(conv).toLowerCase();
      const participantsText = conv.participants
        .map((p) => `${p.username} ${p.displayName}`.toLowerCase())
        .join(' ');
      return (
        label.includes(q) ||
        participantsText.includes(q) ||
        (conv.lastMessagePreview || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, convFilter, convSearch, getConvLabel]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [conversations],
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId],
  );

  const visibleMessages = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        m.senderUsername.toLowerCase().includes(q) ||
        (m.attachmentName || '').toLowerCase().includes(q) ||
        (m.driveAttachment?.name || '').toLowerCase().includes(q),
    );
  }, [messages, threadSearchQuery]);

  const sharedMedia = useMemo(
    () =>
      messages.filter(
        (m) => !m.isDeleted && Boolean(m.attachmentUrl && isSafeAssetOrHttpUrl(m.attachmentUrl)),
      ),
    [messages],
  );

  const sharedDriveFiles = useMemo(
    () =>
      messages.filter(
        (m) => !m.isDeleted && Boolean(m.driveAttachment && isSafeHttpUrl(m.driveAttachment.webViewLink)),
      ),
    [messages],
  );

  if (!profile) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0d1420]">
        <SeoHead
          title="Messages"
          description="Sign in to exchange private direct messages and group conversations on Aqua Community."
          noIndex
        />
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Direct &amp; Group Messaging</h1>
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
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-[#0d1420]">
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

  const activeTypingNames = activeConversation
    ? activeConversation.participants
        .filter((p) => p.uid !== profile.uid && (typingUsers[p.uid] || 0) > Date.now())
        .map((p) => `@${p.username}`)
    : [];

  const dmPeer =
    activeConversation?.type === 'direct'
      ? activeConversation.participants.find((p) => p.uid !== profile.uid) || null
      : null;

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

  const sendCurrentMessage = async () => {
    if (!activeId || sending || (!text.trim() && !attachment && !driveAttachment)) return;
    setThreadError('');
    setSending(true);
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
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendCurrentMessage();
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setThreadError('');
    setUploadingAttachment(true);
    try {
      const uploaded = await uploadMediaFile(file);
      setAttachment({ url: uploaded.url, name: uploaded.name });
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to upload attachment.');
    } finally {
      setUploadingAttachment(false);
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
      setLeaveConfirmOpen(false);
      setDetailsOpen(false);
      setActiveId(null);
      setMessages([]);
      loadConversations();
      navigate('/messages');
    } catch (err: any) {
      setLeaveConfirmOpen(false);
      setThreadError(err?.message || 'Unable to leave group.');
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    if (!msg.body) return;
    try {
      await navigator.clipboard.writeText(msg.body);
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleToggleReaction = async (msgId: string, emoji: string) => {
    if (!activeId) return;
    setThreadError('');
    try {
      const data = await apiFetch<{ reactions: Record<string, string[]> }>(
        `/api/conversations/${activeId}/messages/${msgId}/react`,
        {
          method: 'POST',
          body: JSON.stringify({ emoji }),
        },
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, reactions: data.reactions } : m)),
      );
      setOpenReactionMsgId(null);
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to update reaction.');
    }
  };

  const handlePinMessage = async (msgId: string | null) => {
    if (!activeId) return;
    setThreadError('');
    try {
      const data = await apiFetch<{ pinnedMessageId: string | null; pinnedMessagePreview: string | null }>(
        `/api/conversations/${activeId}/pin`,
        {
          method: 'POST',
          body: JSON.stringify({ messageId: msgId }),
        },
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? {
                ...c,
                pinnedMessageId: data.pinnedMessageId,
                pinnedMessagePreview: data.pinnedMessagePreview,
              }
            : c,
        ),
      );
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to update pinned message.');
    }
  };

  const handleToggleMute = async () => {
    if (!activeId) return;
    setThreadError('');
    try {
      const data = await apiFetch<{ isMuted: boolean }>(`/api/conversations/${activeId}/mute`, {
        method: 'POST',
      });
      setConversations((prev) =>
        prev.map((c) => (c.id === activeId ? { ...c, isMuted: data.isMuted } : c)),
      );
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to toggle notification mute.');
    }
  };

  const handleMarkUnread = async () => {
    if (!activeId) return;
    setThreadError('');
    const targetId = activeId;
    try {
      await apiFetch(`/api/conversations/${targetId}/unread`, { method: 'POST' });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetId ? { ...c, unreadCount: Math.max(1, c.unreadCount || 1) } : c,
        ),
      );
      setDetailsOpen(false);
      setActiveId(null);
      navigate('/messages');
    } catch (err: any) {
      setThreadError(err?.message || 'Unable to mark conversation unread.');
    }
  };

  const jumpToMessage = (msgId: string) => {
    const el = document.getElementById(`msg_${msgId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(msgId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === msgId ? null : cur));
    }, 1800);
  };

  const insertComposerSnippet = (snippet: string) => {
    setText((prev) => {
      const needsSpace = prev.length > 0 && !prev.endsWith(' ') && !prev.endsWith('\n');
      return `${prev}${needsSpace ? ' ' : ''}${snippet}`;
    });
    setMentionPickerOpen(false);
    composerRef.current?.focus();
  };

  const seasonalGreetingSnippet =
    activeSeason === 'christmas'
      ? 'Merry Christmas! Wishing you warm holidays and joyful reading!'
      : activeSeason === 'newyear'
        ? 'Happy New Year! Wishing you a creative year ahead!'
        : activeSeason === 'ramadan'
          ? 'Ramadan Mubarak! Wishing you peace and blessings!'
          : '';

  const handleExportTranscript = (format: 'txt' | 'md' = 'txt') => {
    if (!activeConversation) return;
    const title = getConvLabel(activeConversation);
    const participantsList = activeConversation.participants.map((p) => `@${p.username}`).join(', ');
    let content = '';
    if (format === 'md') {
      const header = `# ${title} — Aqua Community Transcript\n\n- **Exported:** ${new Date().toISOString()}\n- **Participants:** ${participantsList}\n\n---\n\n`;
      const lines = messages.map((m) => {
        const ts = new Date(m.createdAt).toLocaleString();
        const extra = m.attachmentUrl
          ? `\n  - Attachment: ${m.attachmentName || m.attachmentUrl}`
          : m.driveAttachment
            ? `\n  - Google Drive: [${m.driveAttachment.name}](${m.driveAttachment.webViewLink})`
            : '';
        return `**@${m.senderUsername}** _(${ts})_\n\n${m.body || '_[attachment]_'}${extra}\n`;
      });
      content = header + lines.join('\n---\n\n');
    } else {
      const header = `Aqua Community Transcript — ${title}\nExported: ${new Date().toISOString()}\nParticipants: ${participantsList}\n\n`;
      const lines = messages.map((m) => {
        const ts = new Date(m.createdAt).toLocaleString();
        const extra = m.attachmentUrl
          ? ` [Attachment: ${m.attachmentName || m.attachmentUrl}]`
          : m.driveAttachment
            ? ` [Drive: ${m.driveAttachment.name}]`
            : '';
        return `[${ts}] @${m.senderUsername}: ${m.body}${extra}`;
      });
      content = header + lines.join('\n');
    }
    const mimeType = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aqua-chat-${activeConversation.id.slice(0, 8)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderMessageBody = (msg: ChatMessage, isSelf: boolean) => {
    const parts = msg.body.split(/(\|\|[^|\n]+\|\|)/g);
    return (
      <p className="whitespace-pre-wrap break-words leading-relaxed">
        {parts.map((part, idx) => {
          if (part.startsWith('||') && part.endsWith('||') && part.length > 4) {
            const key = `${msg.id}_${idx}`;
            const revealed = Boolean(revealedSpoilers[key]);
            return (
              <button
                key={key}
                type="button"
                onClick={() => setRevealedSpoilers((prev) => ({ ...prev, [key]: !prev[key] }))}
                title={revealed ? 'Click to hide spoiler' : 'Click to reveal spoiler'}
                className={`mx-0.5 inline rounded px-1.5 py-0.5 text-left transition-colors ${
                  revealed
                    ? isSelf
                      ? 'bg-black/20 text-white'
                      : 'bg-slate-200/80 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                    : isSelf
                      ? 'bg-sky-900/70 text-transparent select-none hover:bg-sky-900/85'
                      : 'bg-slate-800 text-transparent select-none hover:bg-slate-700 dark:bg-slate-950'
                }`}
              >
                <span className={revealed ? '' : 'blur-[3px]'}>{part.slice(2, -2)}</span>
              </button>
            );
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
      </p>
    );
  };

  const handleScrollMessages = () => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 240);
  };

  return (
    <div
      className={`grid h-[calc(100vh-8.5rem)] min-h-[560px] overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420] ${
        detailsOpen && activeConversation
          ? 'md:grid-cols-[310px_minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)_290px]'
          : 'md:grid-cols-[310px_minmax(0,1fr)]'
      }`}
    >
      <SeoHead
        title={activeConversation ? `${getConvLabel(activeConversation)} — Messages` : 'Messages'}
        description="Private direct messages and group conversations on Aqua Community."
        noIndex
      />

      {/* Left Conversation Rail (hidden on mobile when thread selected) */}
      <aside
        className={`flex min-h-0 flex-col border-slate-200 md:border-r dark:border-slate-800 ${
          activeId ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="space-y-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">Messages</h1>
              {totalUnread > 0 && (
                <span className="font-mono text-xs font-semibold tabular-nums text-sky-600 dark:text-sky-400">
                  {totalUnread} unread
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 whitespace-nowrap shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
            >
              <Plus className="h-3.5 w-3.5" /> New Chat
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Search chats or @username..."
              className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-800 dark:bg-[#070b12] dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#f6f8fb] p-1 text-xs dark:bg-[#070b12]">
            {([
              ['all', 'All'],
              ['unread', 'Unread'],
              ['direct', 'Direct'],
              ['group', 'Groups'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setConvFilter(key)}
                className={`rounded-md py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                  convFilter === key
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0d1420] dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
          {filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {conversations.length === 0
                ? 'No conversations yet. Start a direct message or group chat.'
                : 'No conversations match your current filter.'}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const other =
                conv.type === 'direct'
                  ? conv.participants.find((p) => p.uid !== profile.uid) || null
                  : null;
              const avatarUrl = other?.avatarUrl || '';
              const showAvatar =
                Boolean(avatarUrl && isSafeAssetOrHttpUrl(avatarUrl) && !failedImages[`conv_${conv.id}`]);

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveId(conv.id);
                    navigate(`/messages/${conv.id}`);
                  }}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                    activeId === conv.id
                      ? 'bg-sky-50/80 dark:bg-sky-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  {conv.type === 'group' ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <Users className="h-4 w-4" />
                    </div>
                  ) : showAvatar ? (
                    <img
                      src={avatarUrl}
                      alt={getConvLabel(conv)}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((p) => ({ ...p, [`conv_${conv.id}`]: true }))}
                      className="h-9 w-9 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white">
                      {getInitials(getConvLabel(conv))}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span className="truncate">{getConvLabel(conv)}</span>
                        {conv.isMuted && (
                          <BellOff
                            className="h-3 w-3 shrink-0 text-slate-400"
                            aria-label="Muted conversation"
                          />
                        )}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                        {conv.lastMessageAt ? timeAgo(conv.lastMessageAt) : ''}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {conv.lastMessagePreview || getConvSubLabel(conv) || 'No messages yet'}
                      </p>
                      {conv.unreadCount > 0 && (
                        <span className="font-mono text-xs font-bold tabular-nums text-sky-600 shrink-0 dark:text-sky-400">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Center Thread Viewport */}
      <section className={`relative flex min-h-0 flex-col ${!activeId ? 'hidden md:flex' : 'flex'}`}>
        {!activeConversation ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <MessageSquare className="h-9 w-9 text-slate-300 dark:text-slate-700" />
            <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
              Select a conversation
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Pick an existing direct message or group thread from the left, or start a new conversation.
            </p>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-medium text-white hover:bg-sky-700 dark:bg-sky-500"
            >
              <Plus className="h-3.5 w-3.5" /> Start New Chat
            </button>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(null);
                    navigate('/messages');
                  }}
                  aria-label="Back to conversations"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                {activeConversation.type === 'group' ? (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Users className="h-4 w-4" />
                  </div>
                ) : dmPeer?.avatarUrl &&
                  isSafeAssetOrHttpUrl(dmPeer.avatarUrl) &&
                  !failedImages[`hdr_${activeConversation.id}`] ? (
                  <img
                    src={dmPeer.avatarUrl}
                    alt={getConvLabel(activeConversation)}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((p) => ({ ...p, [`hdr_${activeConversation.id}`]: true }))
                    }
                    className="h-9 w-9 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white">
                    {getInitials(getConvLabel(activeConversation))}
                  </div>
                )}

                <div className="min-w-0">
                  {dmPeer?.username ? (
                    <Link
                      to={`/u/${dmPeer.username}`}
                      className="block truncate text-sm font-semibold text-slate-900 hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-400"
                    >
                      {getConvLabel(activeConversation)}
                    </Link>
                  ) : (
                    <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {getConvLabel(activeConversation)}
                    </h2>
                  )}
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {activeConversation.type === 'group'
                      ? activeConversation.participants.map((p) => `@${p.username}`).join(', ')
                      : dmPeer
                        ? `@${dmPeer.username}`
                        : 'Direct Conversation'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  title={activeConversation.isMuted ? 'Unmute notifications' : 'Mute notifications'}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    activeConversation.isMuted
                      ? 'border-amber-500/60 bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {activeConversation.isMuted ? (
                    <>
                      <BellOff className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Muted</span>
                    </>
                  ) : (
                    <>
                      <Bell className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Mute</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleMarkUnread}
                  title="Mark conversation unread"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 transition-colors dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">Mark Unread</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setThreadSearchOpen((v) => !v);
                    if (threadSearchOpen) setThreadSearchQuery('');
                  }}
                  title="Search inside conversation"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    threadSearchOpen
                      ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Search</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDetailsOpen((v) => !v)}
                  title="Thread details, participants, and shared files"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    detailsOpen
                      ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Info className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Details</span>
                </button>

                {activeConversation.type === 'group' && (
                  <button
                    type="button"
                    onClick={() => setLeaveConfirmOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Leave</span>
                  </button>
                )}
              </div>
            </header>

            {/* Pinned Message Banner */}
            {activeConversation.pinnedMessageId && activeConversation.pinnedMessagePreview && (
              <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/70 px-4 py-2 text-xs dark:border-amber-900/50 dark:bg-amber-950/25">
                <button
                  type="button"
                  onClick={() => jumpToMessage(activeConversation.pinnedMessageId!)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-amber-900 hover:underline dark:text-amber-200"
                >
                  <Pin className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span className="font-semibold shrink-0">Pinned:</span>
                  <span className="truncate">{activeConversation.pinnedMessagePreview}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePinMessage(null)}
                  aria-label="Unpin message"
                  title="Unpin message"
                  className="rounded p-1 text-amber-700 hover:bg-amber-100 shrink-0 dark:text-amber-300 dark:hover:bg-amber-900/40"
                >
                  <PinOff className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* In-Thread Search Strip */}
            {threadSearchOpen && (
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-[#f6f8fb] px-4 py-2 dark:border-slate-800 dark:bg-[#070b12]">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    autoFocus
                    value={threadSearchQuery}
                    onChange={(e) => setThreadSearchQuery(e.target.value)}
                    placeholder="Find messages, handles, or file names in this thread..."
                    className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-100"
                  />
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap shrink-0 dark:text-slate-400">
                  {visibleMessages.length} / {messages.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setThreadSearchOpen(false);
                    setThreadSearchQuery('');
                  }}
                  aria-label="Close thread search"
                  className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {threadError && (
              <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {threadError}
              </div>
            )}

            {/* Message Stream */}
            <div
              ref={scrollAreaRef}
              onScroll={handleScrollMessages}
              className="flex-1 space-y-2 overflow-y-auto bg-[#f6f8fb]/50 p-4 dark:bg-[#070b12]/40"
            >
              {visibleMessages.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  {threadSearchQuery.trim()
                    ? 'No messages match your search inside this thread.'
                    : 'No messages yet. Say hello below.'}
                </div>
              ) : (
                visibleMessages.map((msg, index) => {
                  const isSelf = msg.senderUid === profile.uid;
                  const prevMsg = index > 0 ? visibleMessages[index - 1] : null;
                  const dayKey = getDayKey(msg.createdAt);
                  const prevDayKey = prevMsg ? getDayKey(prevMsg.createdAt) : '';
                  const showDayDivider = dayKey !== prevDayKey;
                  const isGroupedWithPrev =
                    Boolean(prevMsg) &&
                    !showDayDivider &&
                    prevMsg!.senderUid === msg.senderUid &&
                    Math.abs(new Date(msg.createdAt).getTime() - new Date(prevMsg!.createdAt).getTime()) <
                      300_000;

                  const hasImg = Boolean(
                    msg.attachmentUrl && isSafeAssetOrHttpUrl(msg.attachmentUrl) && !failedImages[msg.id],
                  );

                  return (
                    <React.Fragment key={msg.id}>
                      {showDayDivider && (
                        <div className="flex items-center gap-3 py-2">
                          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                          <span className="font-mono text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            {formatDayDivider(msg.createdAt)}
                          </span>
                          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                        </div>
                      )}

                      <div
                        id={`msg_${msg.id}`}
                        className={`group flex flex-col rounded-xl transition-colors ${
                          isSelf ? 'items-end' : 'items-start'
                        } ${isGroupedWithPrev ? 'mt-0.5' : 'mt-2'} ${
                          highlightedMsgId === msg.id ? 'bg-amber-100/60 p-1 dark:bg-amber-900/20' : ''
                        }`}
                      >
                        <div
                          className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm sm:max-w-[74%] ${
                            msg.isDeleted
                              ? 'border border-slate-200 bg-white/70 italic text-slate-400 dark:border-slate-800 dark:bg-[#0d1420]/60 dark:text-slate-500'
                              : isSelf
                                ? 'bg-sky-600 text-white dark:bg-sky-500'
                                : 'border border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-[#0d1420] dark:text-slate-100'
                          }`}
                        >
                          {!isGroupedWithPrev && (
                            <div className="mb-1 flex items-center gap-2 text-[11px] opacity-80">
                              <span className="font-semibold">@{msg.senderUsername}</span>
                              <span>{timeAgo(msg.createdAt)}</span>
                              {msg.editedAt && <span>· Edited</span>}
                              {activeConversation.pinnedMessageId === msg.id && (
                                <span className="inline-flex items-center gap-0.5 font-medium">
                                  · <Pin className="h-2.5 w-2.5" /> Pinned
                                </span>
                              )}
                            </div>
                          )}

                          {msg.replyToPreview && (
                            <div
                              className={`mb-1.5 rounded-md px-2.5 py-1 text-xs ${
                                isSelf
                                  ? 'bg-black/15 text-white/90'
                                  : 'bg-[#f6f8fb] text-slate-600 dark:bg-[#070b12] dark:text-slate-300'
                              }`}
                            >
                              Replying to: {msg.replyToPreview}
                            </div>
                          )}

                          {msg.body && renderMessageBody(msg, isSelf)}

                          {hasImg && msg.attachmentUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImage({
                                  url: msg.attachmentUrl!,
                                  name: msg.attachmentName || 'Attachment',
                                })
                              }
                              aria-label={`Preview ${msg.attachmentName || 'attachment image'}`}
                              className="mt-2 block overflow-hidden rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-400"
                            >
                              <img
                                src={msg.attachmentUrl}
                                alt={msg.attachmentName || 'Attachment'}
                                referrerPolicy="no-referrer"
                                onError={() => setFailedImages((p) => ({ ...p, [msg.id]: true }))}
                                className="max-h-64 rounded-lg object-cover transition-transform hover:scale-[1.01]"
                              />
                            </button>
                          )}

                          {msg.driveAttachment && isSafeHttpUrl(msg.driveAttachment.webViewLink) && (
                            <a
                              href={msg.driveAttachment.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`mt-2 flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs underline ${
                                isSelf
                                  ? 'bg-black/15 text-white'
                                  : 'bg-[#f6f8fb] text-sky-700 dark:bg-[#070b12] dark:text-sky-300'
                              }`}
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{msg.driveAttachment.name}</span>
                            </a>
                          )}
                        </div>

                        {/* Existing Emoji Reactions */}
                        {!msg.isDeleted &&
                          msg.reactions &&
                          Object.keys(msg.reactions).length > 0 && (
                            <div className="mt-1 flex flex-wrap items-center gap-1 px-1">
                              {Object.entries(msg.reactions)
                                .filter(([, uids]) => Array.isArray(uids) && uids.length > 0)
                                .map(([emoji, uids]) => {
                                  const reacted = uids.includes(profile.uid);
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => handleToggleReaction(msg.id, emoji)}
                                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
                                        reacted
                                          ? 'border-sky-500 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-200'
                                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-300'
                                      }`}
                                    >
                                      <span>{emoji}</span>
                                      <span className="font-mono text-[11px] tabular-nums">
                                        {uids.length}
                                      </span>
                                    </button>
                                  );
                                })}
                            </div>
                          )}

                        {/* Reaction Picker Strip */}
                        {!msg.isDeleted && openReactionMsgId === msg.id && (
                          <div className="mt-1 flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 shadow-xs dark:border-slate-700 dark:bg-[#0d1420]">
                            {ALLOWED_CHAT_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => handleToggleReaction(msg.id, emoji)}
                                className="rounded px-1.5 py-0.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        {!msg.isDeleted && (
                          <div className="mt-1 flex flex-wrap items-center gap-2.5 px-1 text-[11px] text-slate-400">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenReactionMsgId((cur) => (cur === msg.id ? null : msg.id))
                              }
                              className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              <SmilePlus className="h-3 w-3" /> React
                            </button>
                            <button
                              type="button"
                              onClick={() => setReplyTo(msg)}
                              className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              <Reply className="h-3 w-3" /> Reply
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handlePinMessage(
                                  activeConversation.pinnedMessageId === msg.id ? null : msg.id,
                                )
                              }
                              className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              {activeConversation.pinnedMessageId === msg.id ? (
                                <>
                                  <PinOff className="h-3 w-3" /> Unpin
                                </>
                              ) : (
                                <>
                                  <Pin className="h-3 w-3" /> Pin
                                </>
                              )}
                            </button>
                            {msg.body && (
                              <button
                                type="button"
                                onClick={() => handleCopyMessage(msg)}
                                className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                {copiedMsgId === msg.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-500" /> Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" /> Copy
                                  </>
                                )}
                              </button>
                            )}
                            {isSelf && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsg(msg);
                                    setEditText(msg.body);
                                  }}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200"
                                >
                                  <Edit3 className="h-3 w-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteMsgTarget(msg)}
                                  className="inline-flex items-center gap-1 hover:text-red-500"
                                >
                                  <Trash2 className="h-3 w-3" /> Delete
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {showScrollBottom && (
              <button
                type="button"
                onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}
                aria-label="Scroll to latest message"
                className="absolute bottom-20 right-5 z-10 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200"
              >
                <ArrowDown className="h-3.5 w-3.5" /> Latest
              </button>
            )}

            {activeTypingNames.length > 0 && (
              <p className="border-t border-slate-100 px-4 py-1 text-xs text-slate-500 dark:border-slate-800/70 dark:text-slate-400">
                {activeTypingNames.join(', ')} typing...
              </p>
            )}

            {/* Message Composer */}
            <form
              onSubmit={handleSend}
              className="space-y-2 border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0d1420]"
            >
              {(replyTo || attachment || driveAttachment) && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  {replyTo && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1 dark:border-slate-800 dark:bg-[#070b12]">
                      Replying to @{replyTo.senderUsername}
                      <button
                        type="button"
                        onClick={() => setReplyTo(null)}
                        aria-label="Cancel reply"
                        className="text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}
                  {attachment && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1 dark:border-slate-800 dark:bg-[#070b12]">
                      Image: {attachment.name}
                      <button
                        type="button"
                        onClick={() => setAttachment(null)}
                        aria-label="Remove image"
                        className="text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}
                  {driveAttachment && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#f6f8fb] px-2.5 py-1 dark:border-slate-800 dark:bg-[#070b12]">
                      Drive: {driveAttachment.name}
                      <button
                        type="button"
                        onClick={() => setDriveAttachment(null)}
                        aria-label="Remove Drive attachment"
                        className="text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}
                </div>
              )}

              {/* Quick Formatting & Mention Helpers */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => insertComposerSnippet('||spoiler||')}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#f6f8fb] px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <EyeOff className="h-3 w-3" /> Spoiler
                  </button>
                  <button
                    type="button"
                    onClick={() => insertComposerSnippet('```\ncode\n```')}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#f6f8fb] px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Code2 className="h-3 w-3" /> Code
                  </button>
                  {activeConversation.participants.some((p) => p.uid !== profile.uid) && (
                    <button
                      type="button"
                      onClick={() => setMentionPickerOpen((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#f6f8fb] px-2 py-1 font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      @Mention
                    </button>
                  )}
                  {seasonalGreetingSnippet && (
                    <button
                      type="button"
                      onClick={() => insertComposerSnippet(seasonalGreetingSnippet)}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-300/70 bg-amber-50 px-2 py-1 font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-900/40"
                    >
                      <Sparkles className="h-3 w-3" /> Seasonal Greeting
                    </button>
                  )}
                </div>
                <span className="hidden text-[11px] text-slate-400 sm:inline">
                  Press ArrowUp to edit your last message
                </span>
              </div>

              {mentionPickerOpen && (
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-[#f6f8fb] p-2 dark:border-slate-800 dark:bg-[#070b12]">
                  {activeConversation.participants
                    .filter((p) => p.uid !== profile.uid)
                    .map((p) => (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => insertComposerSnippet(`@${p.username} `)}
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:text-sky-400"
                      >
                        @{p.username}
                      </button>
                    ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <label
                  title={uploadingAttachment ? 'Uploading...' : 'Attach image'}
                  className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 shrink-0 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <ImageIcon className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingAttachment}
                    onChange={handleUploadAttachment}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setDrivePickerOpen(true)}
                  title="Attach from Google Drive"
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 shrink-0 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <FileText className="h-4 w-4" />
                </button>
                <textarea
                  ref={composerRef}
                  rows={1}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (activeId) sendTyping(activeId);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void sendCurrentMessage();
                    } else if (e.key === 'ArrowUp' && text === '') {
                      const lastOwn = [...messages]
                        .reverse()
                        .find((m) => m.senderUid === profile.uid && !m.isDeleted);
                      if (lastOwn) {
                        e.preventDefault();
                        setEditingMsg(lastOwn);
                        setEditText(lastOwn.body);
                      }
                    }
                  }}
                  placeholder={
                    uploadingAttachment
                      ? 'Uploading attachment...'
                      : 'Write a message (Enter to send, Shift+Enter for new line)...'
                  }
                  className="max-h-28 min-h-[38px] flex-1 resize-none rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={sending || uploadingAttachment || (!text.trim() && !attachment && !driveAttachment)}
                  aria-label="Send message"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 shrink-0 dark:bg-sky-500 dark:hover:bg-sky-600"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">{sending ? 'Sending' : 'Send'}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </section>

      {/* Right Collapsible Thread Details Drawer */}
      {detailsOpen && activeConversation && (
        <aside className="hidden min-h-0 flex-col border-l border-slate-200 bg-[#f6f8fb] p-4 xl:flex dark:border-slate-800 dark:bg-[#070b12]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Thread Details
            </h3>
            <button
              type="button"
              onClick={() => setDetailsOpen(false)}
              aria-label="Close thread details"
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 flex-1 space-y-5 overflow-y-auto text-xs">
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0d1420]">
                <p className="text-slate-500 dark:text-slate-400">Messages</p>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {messages.length}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0d1420]">
                <p className="text-slate-500 dark:text-slate-400">Members</p>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {activeConversation.participants.length}
                </p>
              </div>
            </div>

            {/* Participants */}
            <div className="space-y-2">
              <p className="font-semibold text-slate-700 dark:text-slate-300">Participants</p>
              <div className="space-y-1.5">
                {activeConversation.participants.map((p) => (
                  <Link
                    key={p.uid}
                    to={`/u/${p.username}`}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420]"
                  >
                    {p.avatarUrl && isSafeAssetOrHttpUrl(p.avatarUrl) ? (
                      <img
                        src={p.avatarUrl}
                        alt={p.displayName}
                        referrerPolicy="no-referrer"
                        className="h-6 w-6 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
                        {getInitials(p.displayName || p.username)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {p.displayName || `@${p.username}`}
                      </p>
                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        @{p.username}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            {/* Pinned Message Summary */}
            {activeConversation.pinnedMessageId && activeConversation.pinnedMessagePreview && (
              <div className="space-y-2">
                <p className="font-semibold text-slate-700 dark:text-slate-300">Pinned Message</p>
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/25">
                  <p className="text-slate-800 dark:text-slate-100">
                    {activeConversation.pinnedMessagePreview}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => jumpToMessage(activeConversation.pinnedMessageId!)}
                      className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      Jump to message
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePinMessage(null)}
                      className="text-xs font-medium text-slate-500 hover:text-red-500 dark:text-slate-400"
                    >
                      Unpin
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Shared Media */}
            <div className="space-y-2">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Shared Images (<span className="font-mono tabular-nums">{sharedMedia.length}</span>)
              </p>
              {sharedMedia.length === 0 ? (
                <p className="text-slate-400 dark:text-slate-500">No images shared in this thread.</p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {sharedMedia.slice(0, 6).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setPreviewImage({
                          url: m.attachmentUrl!,
                          name: m.attachmentName || 'Shared image',
                        })
                      }
                      aria-label={`Open ${m.attachmentName || 'shared image'}`}
                      className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0d1420]"
                    >
                      <img
                        src={m.attachmentUrl!}
                        alt={m.attachmentName || 'Shared image'}
                        referrerPolicy="no-referrer"
                        className="h-16 w-full object-cover transition-transform hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Shared Drive Files */}
            {sharedDriveFiles.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Google Drive Files (<span className="font-mono tabular-nums">{sharedDriveFiles.length}</span>)
                </p>
                <div className="space-y-1.5">
                  {sharedDriveFiles.map((m) => (
                    <a
                      key={m.id}
                      href={m.driveAttachment!.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sky-700 hover:border-sky-400 dark:border-slate-800 dark:bg-[#0d1420] dark:text-sky-300"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{m.driveAttachment!.name}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleExportTranscript('txt')}
                  disabled={messages.length === 0}
                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" /> .txt
                </button>
                <button
                  type="button"
                  onClick={() => handleExportTranscript('md')}
                  disabled={messages.length === 0}
                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-[#0d1420] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" /> .md
                </button>
              </div>

              {activeConversation.type === 'group' && (
                <button
                  type="button"
                  onClick={() => setLeaveConfirmOpen(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-[#0d1420] dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  <LogOut className="h-3.5 w-3.5" /> Leave Group Chat
                </button>
              )}
            </div>
          </div>
        </aside>
      )}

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
              className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
            />
          )}

          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Search members by @username..."
            className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
          />

          <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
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
                    <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
                      {picked ? 'Selected' : 'Select'}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <button
            type="submit"
            disabled={selectedUids.length === 0}
            className="w-full rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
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
            className="w-full rounded-lg border border-slate-200 bg-[#f6f8fb] px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#070b12] dark:text-slate-100"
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
              Save Changes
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

      <ConfirmModal
        open={leaveConfirmOpen}
        onClose={() => setLeaveConfirmOpen(false)}
        onConfirm={handleLeaveGroup}
        title="Leave Group Chat"
        description="Are you sure you want to leave this group conversation? You will stop receiving new messages from this thread."
        confirmLabel="Leave Group"
        danger
      />

      <DrivePickerModal
        open={drivePickerOpen}
        onClose={() => setDrivePickerOpen(false)}
        onSelect={(att) => setDriveAttachment(att)}
      />

      {/* Image Lightbox Modal */}
      <Modal
        open={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        title={previewImage?.name || 'Image Preview'}
        maxWidth="max-w-2xl"
      >
        {previewImage && (
          <div className="space-y-3">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-[#f6f8fb] dark:border-slate-800 dark:bg-[#070b12]">
              <img
                src={previewImage.url}
                alt={previewImage.name}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[65vh] w-auto object-contain"
              />
            </div>
            <div className="flex justify-end">
              <a
                href={previewImage.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Original
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
