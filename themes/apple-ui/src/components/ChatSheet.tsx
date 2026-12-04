import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { usePolling } from '@ld-shared/hooks/usePolling';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import { subscribeMessageBus } from '@ld-shared/services/message-bus';
import type {
  LdChatChannel,
  LdChatMessage,
  LdChatUpload,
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
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { resolveAvatarUrl } from '@ld-shared/utils/format';
import { CHAT_GROUP_WINDOW_MS, ChatMessageRow } from './chat/ChatMessageRow';
import { ChatChannelList, getDmPartner, getChannelDisplayName } from './chat/ChatChannelList';
import { ChatComposer } from './chat/ChatComposer';
import {
  IconChevronUp,
  IconClose,
  IconExternal,
  IconMessage,
  IconPlus,
  IconRefresh,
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

const MAX_LIVE_MESSAGES = 600;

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
  const [emojiOpen, setEmojiOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const newDmInputRef = useRef<HTMLInputElement>(null);
  const latestMsgIdRef = useRef<number>(0);
  const lastMarkedReadRef = useRef<number>(0);
  const activeChannelIdRef = useRef<number | null>(activeChannelId);
  activeChannelIdRef.current = activeChannelId;
  const timersRef = useRef<number[]>([]);

  const scheduleTimer = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  useEffect(
    () => () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    },
    []
  );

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
        scheduleTimer(80, () => textareaRef.current?.focus());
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
        scheduleTimer(30, () => scrollToBottom(false));
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        onToast(err instanceof Error ? err.message : '加载消息失败', 'error');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoadingMessages(false);
      });

    return () => ctrl.abort();
  }, [activeChannelId, onToast, scrollToBottom, markChannelRead, scheduleTimer]);

  // Real-time MessageBus push for active chat channel (instant message arrival)
  useEffect(() => {
    if (!activeChannelId || !user) return;
    let alive = true;
    let refreshing = false;
    const unsub = subscribeMessageBus(`/chat/${activeChannelId}`, () => {
      if (!alive || refreshing || document.visibilityState === 'hidden') return;
      refreshing = true;
      const channelId = activeChannelId;
      void fetchChatMessages(channelId, {
        pageSize: 20,
        targetMessageId: latestMsgIdRef.current > 0 ? latestMsgIdRef.current : undefined,
        direction: latestMsgIdRef.current > 0 ? 'future' : undefined,
      })
        .then((res) => {
          if (!alive || channelId !== activeChannelIdRef.current || res.messages.length === 0) return;
          const wasNearBottom = isNearBottom();
          setMessages((prev) =>
            mergeMessages(prev, res.messages, wasNearBottom ? MAX_LIVE_MESSAGES : MAX_LIVE_MESSAGES * 2)
          );
          const newestId = res.messages[res.messages.length - 1]?.id || 0;
          if (newestId > latestMsgIdRef.current) {
            latestMsgIdRef.current = newestId;
            markChannelRead(channelId, newestId);
            if (wasNearBottom) scheduleTimer(20, () => scrollToBottom(true));
          }
        })
        .catch(() => {})
        .finally(() => {
          refreshing = false;
        });
    });
    return () => {
      alive = false;
      unsub();
    };
  }, [activeChannelId, user, isNearBottom, markChannelRead, scrollToBottom, scheduleTimer]);

  // Gentle live polling fallback while ChatSheet is open & tab visible.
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
            scheduleTimer(40, () => scrollToBottom(true));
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

  // Auto-resize composer textarea without forced reflow when empty
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!draft) {
      el.style.height = '36px';
      return;
    }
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
      scheduleTimer(20, () => {
        if (el) {
          el.scrollTop += el.scrollHeight - prevHeight;
        }
      });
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
        scheduleTimer(40, () => scrollToBottom(true));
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

  const handleReactMessage = useCallback(
    async (msg: LdChatMessage, emoji: string) => {
      const chId = activeChannelIdRef.current;
      if (!chId) return;
      const existing = msg.reactions.find((r) => r.emoji === emoji);
      const action: 'add' | 'remove' = existing?.reacted ? 'remove' : 'add';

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
        await apiReactChatMessage(chId, msg.id, emoji, action);
      } catch (err) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
        onToast(err instanceof Error ? err.message : '表情回应失败', 'error');
      }
    },
    [onToast]
  );

  const handleDeleteMessage = useCallback(
    async (msg: LdChatMessage) => {
      const chId = activeChannelIdRef.current;
      if (!chId) return;
      const snapshotRef: { current: LdChatMessage[] | null } = { current: null };
      setMessages((prev) => {
        snapshotRef.current = prev;
        return prev.filter((m) => m.id !== msg.id);
      });
      try {
        await apiDeleteChatMessage(chId, msg.id);
        onToast('已撤回消息', 'default');
      } catch (err) {
        if (snapshotRef.current) setMessages(snapshotRef.current);
        onToast(err instanceof Error ? err.message : '撤回失败', 'error');
      }
    },
    [onToast]
  );

  const handleJoinChannel = useCallback(
    async (ch: LdChatChannel) => {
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
    },
    [onToast]
  );

  const handleSelectChannel = useCallback((id: number) => {
    setActiveChannelId(id);
    setMobileShowStage(true);
  }, []);

  const handleJoinChannelAction = useCallback(
    (ch: LdChatChannel) => {
      void handleJoinChannel(ch);
    },
    [handleJoinChannel]
  );

  const handleReplyMessage = useCallback((m: LdChatMessage) => {
    setReplyTo(m);
    textareaRef.current?.focus();
  }, []);

  const handleOpenProfileFromChat = useCallback(
    (username: string) => {
      onClose();
      onOpenProfile(username);
    },
    [onClose, onOpenProfile]
  );

  const handleMessageAreaClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.tagName === 'IMG' && !target.classList.contains('emoji') && !target.classList.contains('ld-apple-avatar')) {
      e.preventDefault();
      const img = target as HTMLImageElement;
      const anchor = img.closest('a') as HTMLAnchorElement | null;
      onOpenImages([anchor?.href || img.src], 0);
      return;
    }
    const link = target.closest('a') as HTMLAnchorElement | null;
    if (!link) return;
    const href = link.getAttribute('href') || '';
    const isSameOrigin =
      (href.startsWith('/') && !href.startsWith('//')) ||
      (() => {
        try {
          const parsed = new URL(href, location.origin);
          return (
            parsed.origin === location.origin ||
            parsed.origin === new URL(getThemeRuntime().siteOrigin).origin
          );
        } catch {
          return false;
        }
      })();
    if (!isSameOrigin) return;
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

  const chatPanelRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: '.ld-apple-icon-btn' });

  const activePartner = activeChannel ? getDmPartner(activeChannel, user?.username) : null;
  const activeTitle = activeChannel ? getChannelDisplayName(activeChannel, user?.username) : '选择一个会话';
  const joinedPublicIds = useMemo(() => new Set(publicChannels.map((c) => c.id)), [publicChannels]);
  const nativeChatUrl = activeChannel
    ? `/chat/c/${encodeURIComponent(activeChannel.slug || '-')}/${activeChannel.id}`
    : '/chat';

  return (
    <div class="ld-apple-sheet-layer is-open">
      <div class="ld-apple-sheet-scrim" onClick={onClose} />
      <div
        ref={chatPanelRef}
        class={`ld-apple-sheet-panel is-chat ${mobileShowStage ? 'is-mobile-stage' : ''}`}
        role="dialog"
        data-ld-part="chat-panel"
        aria-modal="true"
        aria-label="LINUX DO 聊天"
      >
        <div class="ld-apple-chat-shell">
          {/* ── Left Sidebar: Channels & Direct Messages ── */}
          <aside class="ld-apple-chat-sidebar" data-ld-part="chat-sidebar">
            <div class="ld-apple-chat-side-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button type="button" class="ld-apple-icon-btn" onClick={onClose} title="关闭 (Esc)">
                  <IconClose size={17} />
                </button>
                <strong style={{ fontSize: '15.5px' }}>聊天</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <button
                  type="button"
                  class={`ld-apple-icon-btn ${newDmOpen ? 'is-active' : ''}`}
                  onClick={() => {
                    setNewDmOpen((v) => !v);
                    scheduleTimer(40, () => newDmInputRef.current?.focus());
                  }}
                  title="发起新私聊"
                >
                  <IconPlus size={16} />
                </button>
                <button
                  type="button"
                  class={`ld-apple-icon-btn ${loadingChannels ? 'is-spinning' : ''}`}
                  onClick={() => void loadMyChannels()}
                  title="刷新会话列表"
                >
                  <IconRefresh size={15} />
                </button>
              </div>
            </div>

            {/* New DM Quick Input */}
            {newDmOpen && (
              <div class="ld-apple-chat-newdm">
                <input
                  ref={newDmInputRef}
                  class="ld-apple-input"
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
                  class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm"
                  disabled={openingDm || !newDmName.trim()}
                  onClick={() => void openDmWithUser(newDmName)}
                >
                  {openingDm ? '…' : '开聊'}
                </button>
              </div>
            )}

            {/* Sidebar Tabs */}
            <div class="ld-apple-chat-side-tabs">
              <div class="ld-apple-seg-inline" style={{ width: '100%' }}>
                <button
                  type="button"
                  class={`ld-apple-seg-inline-btn ${sidebarMode === 'my' ? 'is-active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setSidebarMode('my')}
                >
                  我的会话
                </button>
                <button
                  type="button"
                  class={`ld-apple-seg-inline-btn ${sidebarMode === 'browse' ? 'is-active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setSidebarMode('browse')}
                >
                  发现频道
                </button>
              </div>
            </div>

            {/* Channel / DM List */}
            <div class="ld-apple-chat-side-list">
              <ChatChannelList
                mode={sidebarMode}
                loadingChannels={loadingChannels}
                loadingBrowse={loadingBrowse}
                activeChannelId={activeChannelId}
                dmChannels={dmChannels}
                publicChannels={publicChannels}
                browseChannels={browseChannels}
                joinedPublicIds={joinedPublicIds}
                meUsername={user?.username}
                onSelect={handleSelectChannel}
                onJoin={handleJoinChannelAction}
              />
            </div>
          </aside>

          {/* ── Right Stage: Active Conversation ── */}
          <section class="ld-apple-chat-stage">
            <div class="ld-apple-sheet-header">
              <div class="ld-apple-sheet-header-left" style={{ minWidth: 0 }}>
                <button
                  type="button"
                  class="ld-apple-icon-btn ld-apple-chat-mobile-back"
                  onClick={() => setMobileShowStage(false)}
                  title="返回会话列表"
                >
                  <IconChevronUp size={16} />
                </button>
                {activePartner ? (
                  <button
                    type="button"
                    class="ld-apple-chat-stage-title-btn"
                    onClick={() => {
                      onClose();
                      onOpenProfile(activePartner.username);
                    }}
                    title={`查看 @${activePartner.username} 个人主页`}
                  >
                    <img
                      class="ld-apple-avatar"
                      src={resolveAvatarUrl(activePartner.avatar_template, 64)}
                      alt={activePartner.username}
                      width={28}
                      height={28}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div class="ld-apple-chat-stage-name">{activeTitle}</div>
                      <div class="ld-apple-chat-stage-sub">@{activePartner.username}</div>
                    </div>
                  </button>
                ) : activeChannel ? (
                  <div class="ld-apple-chat-stage-title-btn">
                    <span
                      class="ld-apple-chat-ch-badge is-sm"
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
                      <div class="ld-apple-chat-stage-name">{activeTitle}</div>
                      <div class="ld-apple-chat-stage-sub">
                        {activeChannel.description || `${activeChannel.memberships_count} 位成员`}
                      </div>
                    </div>
                  </div>
                ) : (
                  <strong style={{ fontSize: '15px' }}>LINUX DO 聊天</strong>
                )}
              </div>

              <div class="ld-apple-sheet-header-right">
                {activeChannel && (
                  <button
                    type="button"
                    class={`ld-apple-icon-btn ${loadingMessages ? 'is-spinning' : ''}`}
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
                          scheduleTimer(30, () => scrollToBottom(true));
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
                  class="ld-apple-icon-btn"
                  href={nativeChatUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="在新标签页打开原生 Chat"
                >
                  <IconExternal size={15} />
                </a>
                <button type="button" class="ld-apple-icon-btn" onClick={onClose} title="关闭 (Esc)">
                  <IconClose size={17} />
                </button>
              </div>
            </div>

            {!activeChannel ? (
              <div class="ld-apple-chat-empty-stage">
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
                  class="ld-apple-chat-scroll"
                  onClick={handleMessageAreaClick}
                >
                  {canLoadOlder && (
                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
                      <button
                        type="button"
                        class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm"
                        disabled={loadingOlder}
                        onClick={() => void handleLoadOlder()}
                      >
                        {loadingOlder ? '正在加载更早消息…' : '加载更早消息'}
                      </button>
                    </div>
                  )}

                  {loadingMessages && messages.length === 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '12px 0' }}>
                      <div class="ld-apple-skel" style={{ width: '52%', height: '42px', borderRadius: '16px' }} />
                      <div class="ld-apple-skel" style={{ width: '44%', height: '38px', borderRadius: '16px', alignSelf: 'flex-end' }} />
                      <div class="ld-apple-skel" style={{ width: '60%', height: '54px', borderRadius: '16px' }} />
                    </div>
                  ) : messages.length === 0 ? (
                    <div class="ld-apple-empty" style={{ padding: '48px 16px' }}>
                      <IconMessage size={26} />
                      <div>还没有消息，打个招呼吧</div>
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const prev = idx > 0 ? messages[idx - 1] : null;
                      const prevTs = prev ? Date.parse(prev.created_at) : 0;
                      const curTs = Date.parse(msg.created_at);
                      const isGrouped =
                        Boolean(prev) &&
                        prev!.user.username === msg.user.username &&
                        Number.isFinite(curTs - prevTs) &&
                        curTs - prevTs < CHAT_GROUP_WINDOW_MS;
                      return (
                        <ChatMessageRow
                          key={msg.id}
                          msg={msg}
                          isGrouped={isGrouped}
                          meUsername={user?.username}
                          onReact={handleReactMessage}
                          onReply={handleReplyMessage}
                          onDelete={handleDeleteMessage}
                          onOpenProfile={handleOpenProfileFromChat}
                        />
                      );
                    })
                  )}
                </div>

                <ChatComposer
                  activeTitle={activeTitle}
                  draft={draft}
                  sending={sending}
                  uploading={uploading}
                  emojiOpen={emojiOpen}
                  replyTo={replyTo}
                  pendingUploads={pendingUploads}
                  textareaRef={textareaRef}
                  fileInputRef={fileInputRef}
                  onChangeDraft={setDraft}
                  onToggleEmoji={() => setEmojiOpen((v) => !v)}
                  onCloseEmoji={() => setEmojiOpen(false)}
                  onClearReply={() => setReplyTo(null)}
                  onRemoveUpload={(id) =>
                    setPendingUploads((prev) => prev.filter((x) => x.id !== id))
                  }
                  onUploadFile={(f) => void handleUploadImage(f)}
                  onSend={() => void handleSend()}
                  onToast={onToast}
                />
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
