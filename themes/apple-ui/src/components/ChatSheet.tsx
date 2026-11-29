import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { usePolling } from '@ld-shared/hooks/usePolling';
import type {
  LdChatChannel,
  LdChatMessage,
  LdChatUpload,
  LdChatUser,
  LdCurrentUser,
} from '@ld-shared/types/discourse';
import {
  apiCreateOrOpenDmChannel,
  apiDeleteChatMessage,
  apiJoinChatChannel,
  apiMarkChatChannelRead,
  apiReactChatMessage,
  apiSendChatMessage,
  fetchChatMessages,
  fetchMyChatChannels,
  fetchPublicChatChannels,
} from '@ld-shared/services/chat-api';
import { apiUploadImage, isAbortError } from '@ld-shared/services/discourse-api';
import { siteUrl } from '@ld-shared/theme/runtime';
import {
  formatExactTime,
  formatRelativeTime,
  getReactionEmoji,
  resolveAvatarUrl,
  stripHtml,
} from '@ld-shared/utils/format';
import {
  IconChevronUp,
  IconClose,
  IconExternal,
  IconImage,
  IconMessage,
  IconPlus,
  IconRefresh,
  IconReply,
  IconSend,
  IconTrash,
} from './Icons';

interface ChatSheetProps {
  user: LdCurrentUser | null;
  initialUsername?: string | null;
  initialChannelId?: number | null;
  onClose: () => void;
  onOpenProfile: (username: string) => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onOpenImages: (images: string[], index: number) => void;
  onUnreadTotalChange?: (total: number) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

const QUICK_CHAT_REACTIONS = ['heart', '+1', 'laughing'];
const MAX_LIVE_MESSAGES = 600;

function getDmPartner(channel: LdChatChannel, meUsername?: string): LdChatUser | null {
  if (channel.chatable_type !== 'DirectMessage') return null;
  const me = (meUsername || '').toLowerCase();
  return (
    channel.dm_users.find((u) => u.username.toLowerCase() !== me) ||
    channel.dm_users[0] ||
    null
  );
}

function getChannelDisplayName(channel: LdChatChannel, meUsername?: string): string {
  const partner = getDmPartner(channel, meUsername);
  if (partner) {
    return partner.name || partner.username;
  }
  return channel.unicode_title || channel.title || `频道 #${channel.id}`;
}

function mergeMessages(
  prev: LdChatMessage[],
  incoming: LdChatMessage[],
  cap?: number
): LdChatMessage[] {
  const map = new Map(prev.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  const next = Array.from(map.values()).sort((a, b) => a.id - b.id);
  return cap && next.length > cap ? next.slice(-cap) : next;
}

export function ChatSheet({
  user,
  initialUsername,
  initialChannelId,
  onClose,
  onOpenProfile,
  onOpenTopic,
  onOpenImages,
  onUnreadTotalChange,
  onToast,
}: ChatSheetProps) {
  const [sidebarMode, setSidebarMode] = useState<'my' | 'browse'>('my');
  const [dmChannels, setDmChannels] = useState<LdChatChannel[]>([]);
  const [publicChannels, setPublicChannels] = useState<LdChatChannel[]>([]);
  const [browseChannels, setBrowseChannels] = useState<LdChatChannel[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingBrowse, setLoadingBrowse] = useState(false);

  const [activeChannelId, setActiveChannelId] = useState<number | null>(initialChannelId ?? null);
  const [messages, setMessages] = useState<LdChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [canLoadOlder, setCanLoadOlder] = useState(false);

  // Mobile narrow-screen view toggle
  const [mobileShowStage, setMobileShowStage] = useState(Boolean(initialUsername || initialChannelId));

  // New DM quick input
  const [newDmOpen, setNewDmOpen] = useState(false);
  const [newDmName, setNewDmName] = useState('');
  const [openingDm, setOpeningDm] = useState(false);

  // Composer state
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<LdChatMessage | null>(null);
  const [pendingUploads, setPendingUploads] = useState<LdChatUpload[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const newDmInputRef = useRef<HTMLInputElement>(null);
  const latestMsgIdRef = useRef<number>(0);
  const lastMarkedReadRef = useRef<number>(0);

  const allMyChannels = useMemo(
    () => [...dmChannels, ...publicChannels],
    [dmChannels, publicChannels]
  );

  const activeChannel = useMemo(
    () =>
      allMyChannels.find((c) => c.id === activeChannelId) ||
      browseChannels.find((c) => c.id === activeChannelId) ||
      null,
    [allMyChannels, browseChannels, activeChannelId]
  );

  // Keep total unread synchronized with TopBar badge
  useEffect(() => {
    const sum = allMyChannels.reduce((acc, ch) => acc + (ch.unread_count || 0), 0);
    onUnreadTotalChange?.(sum);
  }, [allMyChannels, onUnreadTotalChange]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  }, []);

  const isNearBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }, []);

  /** Only advance the read marker forward; polling used to PUT on every tick. */
  const markChannelRead = useCallback((channelId: number, messageId: number) => {
    if (!messageId || messageId <= lastMarkedReadRef.current) return;
    lastMarkedReadRef.current = messageId;
    void apiMarkChatChannelRead(channelId, messageId).catch(() => {
      lastMarkedReadRef.current = 0;
    });
  }, []);

  // Load user's channels
  const loadMyChannels = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoadingChannels(true);
      try {
        const res = await fetchMyChatChannels();
        setDmChannels(res.dmChannels);
        setPublicChannels(res.publicChannels);
        if (!silent && !initialUsername && !initialChannelId) {
          setActiveChannelId((cur) => {
            if (cur) return cur;
            const firstUnread = [...res.dmChannels, ...res.publicChannels].find((c) => c.unread_count > 0);
            return firstUnread?.id ?? res.dmChannels[0]?.id ?? res.publicChannels[0]?.id ?? null;
          });
        }
      } catch (err) {
        if (!silent) {
          onToast(err instanceof Error ? err.message : '加载聊天列表失败', 'error');
        }
      } finally {
        if (!silent) setLoadingChannels(false);
      }
    },
    [user, initialUsername, initialChannelId, onToast]
  );

  useEffect(() => {
    void loadMyChannels();
  }, [loadMyChannels]);

  // Open direct message channel directly when launched from ProfileSheet (or New DM)
  const openDmWithUser = useCallback(
    async (username: string) => {
      const clean = username.replace(/^@/, '').trim();
      if (!clean) return;
      setOpeningDm(true);
      try {
        const channel = await apiCreateOrOpenDmChannel(clean);
        setDmChannels((prev) => {
          const exists = prev.some((c) => c.id === channel.id);
          return exists ? prev : [channel, ...prev];
        });
        setSidebarMode('my');
        setActiveChannelId(channel.id);
        setMobileShowStage(true);
        setNewDmOpen(false);
        setNewDmName('');
        window.setTimeout(() => textareaRef.current?.focus(), 80);
      } catch (err) {
        onToast(err instanceof Error ? err.message : `无法向 @${clean} 发起聊天`, 'error');
      } finally {
        setOpeningDm(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (initialUsername && user) {
      void openDmWithUser(initialUsername);
    }
  }, [initialUsername, user, openDmWithUser]);

  // Load browseable public channels when switching to browse tab
  useEffect(() => {
    if (sidebarMode !== 'browse' || browseChannels.length > 0) return;
    setLoadingBrowse(true);
    void fetchPublicChatChannels()
      .then((list) => setBrowseChannels(list))
      .catch((err) => onToast(err instanceof Error ? err.message : '加载公开频道失败', 'error'))
      .finally(() => setLoadingBrowse(false));
  }, [sidebarMode, browseChannels.length, onToast]);

  // Load messages for active channel
  useEffect(() => {
    if (!activeChannelId) {
      setMessages([]);
      setCanLoadOlder(false);
      latestMsgIdRef.current = 0;
      lastMarkedReadRef.current = 0;
      return;
    }

    const ctrl = new AbortController();
    setLoadingMessages(true);
    setReplyTo(null);
    setPendingUploads([]);
    latestMsgIdRef.current = 0;
    lastMarkedReadRef.current = 0;

    void fetchChatMessages(activeChannelId, { pageSize: 40, signal: ctrl.signal })
      .then((res) => {
        setMessages(res.messages);
        setCanLoadOlder(res.canLoadMorePast);
        const lastId = res.messages[res.messages.length - 1]?.id || 0;
        latestMsgIdRef.current = lastId;
        if (lastId > 0) {
          markChannelRead(activeChannelId, lastId);
          setDmChannels((prev) =>
            prev.map((c) => (c.id === activeChannelId ? { ...c, unread_count: 0, mention_count: 0 } : c))
          );
          setPublicChannels((prev) =>
            prev.map((c) => (c.id === activeChannelId ? { ...c, unread_count: 0, mention_count: 0 } : c))
          );
        }
        window.setTimeout(() => scrollToBottom(false), 30);
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        onToast(err instanceof Error ? err.message : '加载消息失败', 'error');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoadingMessages(false);
      });

    return () => ctrl.abort();
  }, [activeChannelId, onToast, scrollToBottom, markChannelRead]);

  // Gentle live polling while ChatSheet is open & tab visible.
  // `usePolling` pauses on hidden tabs, never overlaps runs, and backs off on
  // failures instead of hammering a broken endpoint every 4.5s.
  usePolling(
    async (signal) => {
      if (!activeChannelId || !user) return false;
      const channelId = activeChannelId;
      const latestId = latestMsgIdRef.current;
      try {
        const res = await fetchChatMessages(
          channelId,
          latestId > 0
            ? { pageSize: 30, targetMessageId: latestId, direction: 'future', signal }
            : { pageSize: 30, signal }
        );
        if (signal.aborted) return true;
        if (res.messages.length === 0) return true;

        const shouldStick = isNearBottom();
        let addedNew = false;
        setMessages((prev) => {
          const known = new Set(prev.map((m) => m.id));
          for (const m of res.messages) {
            if (!known.has(m.id)) addedNew = true;
          }
          const next = mergeMessages(
            prev,
            res.messages,
            shouldStick ? MAX_LIVE_MESSAGES : MAX_LIVE_MESSAGES * 2
          );
          latestMsgIdRef.current = next[next.length - 1]?.id || latestMsgIdRef.current;
          return next;
        });

        if (addedNew) {
          const newest = res.messages[res.messages.length - 1]?.id || 0;
          markChannelRead(channelId, newest);
          if (shouldStick) {
            window.setTimeout(() => scrollToBottom(true), 40);
          }
        }
        return true;
      } catch {
        return false;
      }
    },
    {
      enabled: Boolean(activeChannelId && user),
      intervalMs: 4_500,
      maxIntervalMs: 30_000,
      resetKey: activeChannelId ?? 0,
    }
  );

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, Math.max(36, el.scrollHeight))}px`;
  }, [draft]);

  const handleLoadOlder = async () => {
    if (!activeChannelId || loadingOlder || messages.length === 0) return;
    const oldestId = messages[0].id;
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight || 0;
    setLoadingOlder(true);
    try {
      const res = await fetchChatMessages(activeChannelId, {
        pageSize: 40,
        targetMessageId: oldestId,
        direction: 'past',
      });
      setCanLoadOlder(res.canLoadMorePast);
      setMessages((prev) => mergeMessages(prev, res.messages));
      window.setTimeout(() => {
        if (el) {
          el.scrollTop += el.scrollHeight - prevHeight;
        }
      }, 20);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载历史消息失败', 'error');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleUploadImage = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      if (res.id > 0) {
        setPendingUploads((prev) => [
          ...prev,
          { id: res.id, url: res.url, short_url: res.short_url, original_filename: file.name },
        ]);
      } else {
        setDraft((prev) => (prev ? `${prev}\n${res.markdown}` : res.markdown));
      }
      onToast('图片已上传，发送即可附带', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSend = async () => {
    if (!activeChannelId || !user || sending) return;
    const text = draft.trim();
    if (!text && pendingUploads.length === 0) return;
    setSending(true);
    try {
      const uploadIds = pendingUploads.map((u) => u.id).filter((id) => id > 0);
      await apiSendChatMessage({
        channelId: activeChannelId,
        message: text,
        inReplyToId: replyTo?.id ?? null,
        uploadIds: uploadIds.length > 0 ? uploadIds : undefined,
      });
      setDraft('');
      setReplyTo(null);
      setPendingUploads([]);

      // The message is already sent; a failed refresh must not surface as a
      // "send failed" toast.
      try {
        const latestId = latestMsgIdRef.current;
        const fresh = await fetchChatMessages(
          activeChannelId,
          latestId > 0
            ? { pageSize: 20, targetMessageId: latestId, direction: 'future' }
            : { pageSize: 25 }
        );
        setMessages((prev) => {
          const next = mergeMessages(prev, fresh.messages);
          latestMsgIdRef.current = next[next.length - 1]?.id || latestMsgIdRef.current;
          return next;
        });
        const newest = fresh.messages[fresh.messages.length - 1]?.id || 0;
        if (newest > 0) markChannelRead(activeChannelId, newest);
        window.setTimeout(() => scrollToBottom(true), 40);
      } catch {
        // ignore refresh failure
      }
      void loadMyChannels(true);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '发送失败', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleReactMessage = async (msg: LdChatMessage, emoji: string) => {
    if (!activeChannelId) return;
    const existing = msg.reactions.find((r) => r.emoji === emoji);
    const action: 'add' | 'remove' = existing?.reacted ? 'remove' : 'add';

    // Optimistic update
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msg.id) return m;
        const nextReactions = m.reactions.map((r) => ({ ...r }));
        const idx = nextReactions.findIndex((r) => r.emoji === emoji);
        if (action === 'add') {
          if (idx >= 0) {
            nextReactions[idx].count += 1;
            nextReactions[idx].reacted = true;
          } else {
            nextReactions.push({ emoji, count: 1, reacted: true });
          }
        } else if (idx >= 0) {
          nextReactions[idx].count = Math.max(0, nextReactions[idx].count - 1);
          nextReactions[idx].reacted = false;
        }
        return { ...m, reactions: nextReactions.filter((r) => r.count > 0) };
      })
    );

    try {
      await apiReactChatMessage(activeChannelId, msg.id, emoji, action);
    } catch (err) {
      // Revert on failure
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
      onToast(err instanceof Error ? err.message : '表情回应失败', 'error');
    }
  };

  const handleDeleteMessage = async (msg: LdChatMessage) => {
    if (!activeChannelId) return;
    const snapshotRef: { current: LdChatMessage[] | null } = { current: null };
    setMessages((prev) => {
      snapshotRef.current = prev;
      return prev.filter((m) => m.id !== msg.id);
    });
    try {
      await apiDeleteChatMessage(activeChannelId, msg.id);
      onToast('已撤回消息', 'default');
    } catch (err) {
      if (snapshotRef.current) setMessages(snapshotRef.current);
      onToast(err instanceof Error ? err.message : '撤回失败', 'error');
    }
  };

  const handleJoinChannel = async (ch: LdChatChannel) => {
    try {
      await apiJoinChatChannel(ch.id);
      setPublicChannels((prev) => (prev.some((x) => x.id === ch.id) ? prev : [...prev, ch]));
      setSidebarMode('my');
      setActiveChannelId(ch.id);
      setMobileShowStage(true);
      onToast(`已加入频道「${ch.unicode_title || ch.title}」`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加入频道失败', 'error');
    }
  };

  const handleMessageAreaClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.tagName === 'IMG' && !target.classList.contains('emoji') && !target.classList.contains('ld-avatar')) {
      e.preventDefault();
      const img = target as HTMLImageElement;
      const anchor = img.closest('a') as HTMLAnchorElement | null;
      onOpenImages([anchor?.href || img.src], 0);
      return;
    }
    const link = target.closest('a') as HTMLAnchorElement | null;
    if (!link) return;
    const href = link.getAttribute('href') || '';
    const topicMatch = /^(?:https?:\/\/[^/]+)?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i.exec(href);
    if (topicMatch) {
      e.preventDefault();
      onClose();
      onOpenTopic(parseInt(topicMatch[1], 10), topicMatch[2] ? parseInt(topicMatch[2], 10) : undefined);
      return;
    }
    const userMatch = /^(?:https?:\/\/[^/]+)?\/u\/([^/?#]+)$/i.exec(href);
    if (userMatch) {
      e.preventDefault();
      onClose();
      onOpenProfile(decodeURIComponent(userMatch[1]));
    }
  };

  const activePartner = activeChannel ? getDmPartner(activeChannel, user?.username) : null;
  const activeTitle = activeChannel ? getChannelDisplayName(activeChannel, user?.username) : '选择一个会话';
  const joinedPublicIds = useMemo(() => new Set(publicChannels.map((c) => c.id)), [publicChannels]);
  const nativeChatUrl = activeChannel
    ? `/chat/c/${encodeURIComponent(activeChannel.slug || '-')}/${activeChannel.id}`
    : '/chat';

  return (
    <div class="ld-sheet-layer is-open">
      <div class="ld-sheet-scrim" onClick={onClose} />
      <div
        class={`ld-sheet-panel is-chat ${mobileShowStage ? 'is-mobile-stage' : ''}`}
        role="dialog"
        aria-label="LINUX DO 聊天"
      >
        <div class="ld-chat-shell">
          {/* ── Left Sidebar: Channels & Direct Messages ── */}
          <aside class="ld-chat-sidebar">
            <div class="ld-chat-side-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button type="button" class="ld-icon-btn" onClick={onClose} title="关闭 (Esc)">
                  <IconClose size={17} />
                </button>
                <strong style={{ fontSize: '15.5px' }}>聊天</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <button
                  type="button"
                  class={`ld-icon-btn ${newDmOpen ? 'is-active' : ''}`}
                  onClick={() => {
                    setNewDmOpen((v) => !v);
                    window.setTimeout(() => newDmInputRef.current?.focus(), 40);
                  }}
                  title="发起新私聊"
                >
                  <IconPlus size={16} />
                </button>
                <button
                  type="button"
                  class={`ld-icon-btn ${loadingChannels ? 'is-spinning' : ''}`}
                  onClick={() => void loadMyChannels()}
                  title="刷新会话列表"
                >
                  <IconRefresh size={15} />
                </button>
              </div>
            </div>

            {/* New DM Quick Input */}
            {newDmOpen && (
              <div class="ld-chat-newdm">
                <input
                  ref={newDmInputRef}
                  class="ld-input"
                  style={{ flex: 1, height: '30px', fontSize: '12.5px' }}
                  placeholder="输入对方用户名发起私聊…"
                  value={newDmName}
                  onInput={(e) => setNewDmName((e.target as HTMLInputElement).value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void openDmWithUser(newDmName);
                    } else if (e.key === 'Escape') {
                      e.stopPropagation();
                      setNewDmOpen(false);
                    }
                  }}
                />
                <button
                  type="button"
                  class="ld-btn ld-btn-primary ld-btn-sm"
                  disabled={openingDm || !newDmName.trim()}
                  onClick={() => void openDmWithUser(newDmName)}
                >
                  {openingDm ? '…' : '开聊'}
                </button>
              </div>
            )}

            {/* Sidebar Tabs */}
            <div class="ld-chat-side-tabs">
              <div class="ld-seg-inline" style={{ width: '100%' }}>
                <button
                  type="button"
                  class={`ld-seg-inline-btn ${sidebarMode === 'my' ? 'is-active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setSidebarMode('my')}
                >
                  我的会话
                </button>
                <button
                  type="button"
                  class={`ld-seg-inline-btn ${sidebarMode === 'browse' ? 'is-active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setSidebarMode('browse')}
                >
                  发现频道
                </button>
              </div>
            </div>

            {/* Channel / DM List */}
            <div class="ld-chat-side-list">
              {sidebarMode === 'my' ? (
                loadingChannels && allMyChannels.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px' }}>
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div key={idx} class="ld-skel" style={{ height: '52px', borderRadius: '12px' }} />
                    ))}
                  </div>
                ) : (
                  <>
                    <div class="ld-chat-section-label">私聊会话 ({dmChannels.length})</div>
                    {dmChannels.length === 0 ? (
                      <div class="ld-chat-side-empty">暂无私聊，点击右上角 + 或去对方主页发起</div>
                    ) : (
                      dmChannels.map((ch) => {
                        const partner = getDmPartner(ch, user?.username);
                        const name = getChannelDisplayName(ch, user?.username);
                        const preview = ch.last_message
                          ? stripHtml(ch.last_message.cooked || ch.last_message.message).slice(0, 42)
                          : '';
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            class={`ld-chat-item ${activeChannelId === ch.id ? 'is-active' : ''}`}
                            onClick={() => {
                              setActiveChannelId(ch.id);
                              setMobileShowStage(true);
                            }}
                          >
                            <img
                              class="ld-avatar"
                              src={resolveAvatarUrl(partner?.avatar_template, 72)}
                              alt={name}
                              width={36}
                              height={36}
                              loading="lazy"
                            />
                            <div class="ld-chat-item-body">
                              <div class="ld-chat-item-top">
                                <span class="ld-chat-item-name">{name}</span>
                                {ch.last_message?.created_at && (
                                  <span class="ld-chat-item-time">
                                    {formatRelativeTime(ch.last_message.created_at)}
                                  </span>
                                )}
                              </div>
                              <div class="ld-chat-item-sub">
                                <span class="ld-chat-item-preview">{preview || `@${partner?.username || ''}`}</span>
                                {ch.unread_count > 0 && (
                                  <span class="ld-chat-unread-pill ld-num">
                                    {ch.unread_count > 99 ? '99+' : ch.unread_count}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}

                    <div class="ld-chat-section-label" style={{ marginTop: '10px' }}>
                      公开频道 ({publicChannels.length})
                    </div>
                    {publicChannels.length === 0 ? (
                      <div class="ld-chat-side-empty">暂未加入公开频道，可切换「发现频道」浏览</div>
                    ) : (
                      publicChannels.map((ch) => {
                        const preview = ch.last_message
                          ? stripHtml(ch.last_message.cooked || ch.last_message.message).slice(0, 42)
                          : ch.description || '';
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            class={`ld-chat-item ${activeChannelId === ch.id ? 'is-active' : ''}`}
                            onClick={() => {
                              setActiveChannelId(ch.id);
                              setMobileShowStage(true);
                            }}
                          >
                            <span
                              class="ld-chat-ch-badge"
                              style={{
                                backgroundColor: ch.category_color ? `#${ch.category_color}22` : 'var(--ld-accent-soft)',
                                color: ch.category_color ? `#${ch.category_color}` : 'var(--ld-accent)',
                              }}
                            >
                              #
                            </span>
                            <div class="ld-chat-item-body">
                              <div class="ld-chat-item-top">
                                <span class="ld-chat-item-name">{ch.unicode_title || ch.title}</span>
                                {ch.last_message?.created_at && (
                                  <span class="ld-chat-item-time">
                                    {formatRelativeTime(ch.last_message.created_at)}
                                  </span>
                                )}
                              </div>
                              <div class="ld-chat-item-sub">
                                <span class="ld-chat-item-preview">{preview || `${ch.memberships_count} 位成员`}</span>
                                {ch.unread_count > 0 && (
                                  <span class="ld-chat-unread-pill ld-num">
                                    {ch.unread_count > 99 ? '99+' : ch.unread_count}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </>
                )
              ) : loadingBrowse ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '10px' }}>
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <div key={idx} class="ld-skel" style={{ height: '58px', borderRadius: '12px' }} />
                  ))}
                </div>
              ) : browseChannels.length === 0 ? (
                <div class="ld-chat-side-empty">暂无可加入的公开频道</div>
              ) : (
                browseChannels.map((ch) => {
                  const joined = joinedPublicIds.has(ch.id) || ch.following;
                  return (
                    <div key={ch.id} class="ld-chat-browse-card">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            class="ld-cat-dot"
                            style={{ backgroundColor: `#${ch.category_color || '0071e3'}` }}
                          />
                          <strong style={{ fontSize: '13.5px' }}>{ch.unicode_title || ch.title}</strong>
                        </div>
                        {ch.description && (
                          <div class="ld-chat-item-preview" style={{ marginTop: '3px' }}>
                            {ch.description}
                          </div>
                        )}
                        <div style={{ fontSize: '11px', color: 'var(--ld-text-tertiary)', marginTop: '3px' }}>
                          {ch.memberships_count} 人已加入
                        </div>
                      </div>
                      {joined ? (
                        <button
                          type="button"
                          class="ld-btn ld-btn-secondary ld-btn-sm"
                          onClick={() => {
                            setSidebarMode('my');
                            setActiveChannelId(ch.id);
                            setMobileShowStage(true);
                          }}
                        >
                          进入
                        </button>
                      ) : (
                        <button
                          type="button"
                          class="ld-btn ld-btn-primary ld-btn-sm"
                          onClick={() => void handleJoinChannel(ch)}
                        >
                          加入
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* ── Right Stage: Active Conversation ── */}
          <section class="ld-chat-stage">
            <div class="ld-sheet-header">
              <div class="ld-sheet-header-left" style={{ minWidth: 0 }}>
                <button
                  type="button"
                  class="ld-icon-btn ld-chat-mobile-back"
                  onClick={() => setMobileShowStage(false)}
                  title="返回会话列表"
                >
                  <IconChevronUp size={16} />
                </button>
                {activePartner ? (
                  <button
                    type="button"
                    class="ld-chat-stage-title-btn"
                    onClick={() => {
                      onClose();
                      onOpenProfile(activePartner.username);
                    }}
                    title={`查看 @${activePartner.username} 个人主页`}
                  >
                    <img
                      class="ld-avatar"
                      src={resolveAvatarUrl(activePartner.avatar_template, 64)}
                      alt={activePartner.username}
                      width={28}
                      height={28}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div class="ld-chat-stage-name">{activeTitle}</div>
                      <div class="ld-chat-stage-sub">@{activePartner.username}</div>
                    </div>
                  </button>
                ) : activeChannel ? (
                  <div class="ld-chat-stage-title-btn">
                    <span
                      class="ld-chat-ch-badge is-sm"
                      style={{
                        backgroundColor: activeChannel.category_color
                          ? `#${activeChannel.category_color}22`
                          : 'var(--ld-accent-soft)',
                        color: activeChannel.category_color
                          ? `#${activeChannel.category_color}`
                          : 'var(--ld-accent)',
                      }}
                    >
                      #
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div class="ld-chat-stage-name">{activeTitle}</div>
                      <div class="ld-chat-stage-sub">
                        {activeChannel.description || `${activeChannel.memberships_count} 位成员`}
                      </div>
                    </div>
                  </div>
                ) : (
                  <strong style={{ fontSize: '15px' }}>LINUX DO 聊天</strong>
                )}
              </div>

              <div class="ld-sheet-header-right">
                {activeChannel && (
                  <button
                    type="button"
                    class={`ld-icon-btn ${loadingMessages ? 'is-spinning' : ''}`}
                    onClick={() => {
                      if (!activeChannelId) return;
                      setLoadingMessages(true);
                      void fetchChatMessages(activeChannelId, { pageSize: 40 })
                        .then((res) => {
                          setMessages(res.messages);
                          setCanLoadOlder(res.canLoadMorePast);
                          const lastId = res.messages[res.messages.length - 1]?.id || 0;
                          latestMsgIdRef.current = lastId;
                          if (lastId > 0) markChannelRead(activeChannelId, lastId);
                          window.setTimeout(() => scrollToBottom(true), 30);
                        })
                        .catch((err) => {
                          onToast(err instanceof Error ? err.message : '刷新消息失败', 'error');
                        })
                        .finally(() => setLoadingMessages(false));
                    }}
                    title="刷新消息"
                  >
                    <IconRefresh size={15} />
                  </button>
                )}
                <a
                  class="ld-icon-btn"
                  href={nativeChatUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="在新标签页打开原生 Chat"
                >
                  <IconExternal size={15} />
                </a>
                <button type="button" class="ld-icon-btn" onClick={onClose} title="关闭 (Esc)">
                  <IconClose size={17} />
                </button>
              </div>
            </div>

            {!activeChannel ? (
              <div class="ld-chat-empty-stage">
                <IconMessage size={32} />
                <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--ld-text-primary)' }}>
                  选择一个私聊或频道开始聊天
                </div>
                <div style={{ fontSize: '13px', color: 'var(--ld-text-tertiary)' }}>
                  你也可以在任意用户主页点击「Chat」直接发起实时私聊
                </div>
              </div>
            ) : (
              <>
                <div
                  ref={scrollRef}
                  class="ld-chat-scroll"
                  onClick={handleMessageAreaClick}
                >
                  {canLoadOlder && (
                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
                      <button
                        type="button"
                        class="ld-btn ld-btn-secondary ld-btn-sm"
                        disabled={loadingOlder}
                        onClick={() => void handleLoadOlder()}
                      >
                        {loadingOlder ? '正在加载更早消息…' : '加载更早消息'}
                      </button>
                    </div>
                  )}

                  {loadingMessages && messages.length === 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '12px 0' }}>
                      <div class="ld-skel" style={{ width: '52%', height: '42px', borderRadius: '16px' }} />
                      <div class="ld-skel" style={{ width: '44%', height: '38px', borderRadius: '16px', alignSelf: 'flex-end' }} />
                      <div class="ld-skel" style={{ width: '60%', height: '54px', borderRadius: '16px' }} />
                    </div>
                  ) : messages.length === 0 ? (
                    <div class="ld-empty" style={{ padding: '48px 16px' }}>
                      <IconMessage size={26} />
                      <div>还没有消息，打个招呼吧</div>
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const prev = idx > 0 ? messages[idx - 1] : null;
                      const isMine = Boolean(
                        user && msg.user.username.toLowerCase() === user.username.toLowerCase()
                      );
                      const prevTs = prev ? Date.parse(prev.created_at) : 0;
                      const curTs = Date.parse(msg.created_at);
                      const grouped =
                        Boolean(prev) &&
                        prev!.user.username === msg.user.username &&
                        Number.isFinite(curTs - prevTs) &&
                        curTs - prevTs < 5 * 60_000;

                      return (
                        <div
                          key={msg.id}
                          class={`ld-chat-msg ${isMine ? 'is-mine' : 'is-other'} ${grouped ? 'is-grouped' : ''}`}
                        >
                          {!isMine && (
                            <div class="ld-chat-msg-avatar-col">
                              {!grouped && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onOpenProfile(msg.user.username);
                                  }}
                                  title={`@${msg.user.username}`}
                                >
                                  <img
                                    class="ld-avatar"
                                    src={resolveAvatarUrl(msg.user.avatar_template, 64)}
                                    alt={msg.user.username}
                                    width={30}
                                    height={30}
                                    loading="lazy"
                                  />
                                </button>
                              )}
                            </div>
                          )}

                          <div class="ld-chat-msg-main">
                            {!grouped && (
                              <div class="ld-chat-msg-meta">
                                {!isMine && (
                                  <button
                                    type="button"
                                    class="ld-chat-msg-author"
                                    onClick={() => {
                                      onClose();
                                      onOpenProfile(msg.user.username);
                                    }}
                                  >
                                    {msg.user.name || msg.user.username}
                                  </button>
                                )}
                                <span title={formatExactTime(msg.created_at)}>
                                  {formatRelativeTime(msg.created_at)}
                                </span>
                                {msg.edited && <span>· 已编辑</span>}
                              </div>
                            )}

                            <div class="ld-chat-bubble-wrap">
                              <div class={`ld-chat-bubble ${isMine ? 'is-mine' : ''}`}>
                                {msg.in_reply_to && (
                                  <div class="ld-chat-quote">
                                    <strong>@{msg.in_reply_to.user.username}</strong>
                                    <span>{stripHtml(msg.in_reply_to.excerpt).slice(0, 64)}</span>
                                  </div>
                                )}

                                {(msg.cooked || msg.message) && (
                                  <div
                                    class="ld-chat-cooked"
                                    dangerouslySetInnerHTML={{
                                      __html: msg.cooked || msg.message,
                                    }}
                                  />
                                )}

                                {msg.uploads.length > 0 && (
                                  <div class="ld-chat-uploads">
                                    {msg.uploads.map((u) => (
                                      <img
                                        key={u.id || u.url}
                                        src={u.url.startsWith('/') ? siteUrl(u.url) : u.url}
                                        alt={u.original_filename || ''}
                                        class="ld-chat-upload-img"
                                        loading="lazy"
                                      />
                                    ))}
                                  </div>
                                )}
                              </div>

                              {/* Hover Quick Actions */}
                              <div class="ld-chat-hover-actions">
                                {QUICK_CHAT_REACTIONS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    class="ld-chat-act-btn"
                                    title={emoji}
                                    onClick={() => void handleReactMessage(msg, emoji)}
                                  >
                                    {getReactionEmoji(emoji)}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  class="ld-chat-act-btn"
                                  title="回复此消息"
                                  onClick={() => {
                                    setReplyTo(msg);
                                    textareaRef.current?.focus();
                                  }}
                                >
                                  <IconReply size={12} />
                                </button>
                                {isMine && (
                                  <button
                                    type="button"
                                    class="ld-chat-act-btn is-danger"
                                    title="撤回消息"
                                    onClick={() => void handleDeleteMessage(msg)}
                                  >
                                    <IconTrash size={12} />
                                  </button>
                                )}
                              </div>
                            </div>

                            {msg.reactions.length > 0 && (
                              <div class={`ld-chat-reactions ${isMine ? 'is-mine' : ''}`}>
                                {msg.reactions.map((r) => (
                                  <button
                                    key={r.emoji}
                                    type="button"
                                    class={`ld-chat-react-chip ${r.reacted ? 'is-reacted' : ''}`}
                                    onClick={() => void handleReactMessage(msg, r.emoji)}
                                  >
                                    <span>{getReactionEmoji(r.emoji)}</span>
                                    <span class="ld-num">{r.count}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Bottom Chat Composer */}
                <div class="ld-composer-dock" style={{ padding: '10px 16px 12px' }}>
                  {replyTo && (
                    <div class="ld-composer-reply-bar">
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        回复 @{replyTo.user.username}：{stripHtml(replyTo.cooked || replyTo.message).slice(0, 50)}
                      </span>
                      <button type="button" onClick={() => setReplyTo(null)}>
                        <IconClose size={14} />
                      </button>
                    </div>
                  )}

                  {pendingUploads.length > 0 && (
                    <div class="ld-chat-pending-uploads">
                      {pendingUploads.map((u) => (
                        <div key={u.id} class="ld-chat-pending-thumb">
                          <img src={u.url.startsWith('/') ? siteUrl(u.url) : u.url} alt="" />
                          <button
                            type="button"
                            aria-label="移除图片"
                            onClick={() =>
                              setPendingUploads((prev) => prev.filter((x) => x.id !== u.id))
                            }
                          >
                            <IconClose size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div class="ld-composer-box">
                    <textarea
                      ref={textareaRef}
                      class="ld-composer-textarea"
                      rows={1}
                      style={{ minHeight: '36px', maxHeight: '140px' }}
                      placeholder={`发消息给 ${activeTitle}…（Enter 发送，Shift+Enter 换行，支持粘贴图片）`}
                      value={draft}
                      onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
                      onPaste={(e) => {
                        const files = Array.from(e.clipboardData?.files || []).filter((f) =>
                          f.type.startsWith('image/')
                        );
                        if (files.length > 0) {
                          e.preventDefault();
                          void handleUploadImage(files[0]);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                          e.preventDefault();
                          void handleSend();
                        }
                      }}
                    />

                    <div class="ld-composer-bar">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const f = (e.target as HTMLInputElement).files?.[0];
                            if (f) void handleUploadImage(f);
                            (e.target as HTMLInputElement).value = '';
                          }}
                        />
                        <button
                          type="button"
                          class="ld-btn ld-btn-ghost ld-btn-sm"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <IconImage size={14} />
                          {uploading ? '上传中…' : '图片'}
                        </button>
                      </div>

                      <button
                        type="button"
                        class="ld-btn ld-btn-primary ld-btn-sm"
                        disabled={sending || (!draft.trim() && pendingUploads.length === 0)}
                        onClick={() => void handleSend()}
                      >
                        <IconSend size={13} />
                        {sending ? '发送中…' : '发送'}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
