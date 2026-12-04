import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type {
  LdCurrentUser,
  LdNotificationItem,
  LdTopicListItem,
} from '@ld-shared/types/discourse';
import {
  apiMarkNotificationsRead,
  fetchNotifications,
  fetchPrivateMessages,
} from '@ld-shared/services/discourse-api';
import {
  formatNotificationDesc,
  formatRelativeTime,
  resolveAvatarUrl,
} from '@ld-shared/utils/format';
import { IconBell, IconCheck, IconClose, IconMessage } from './Icons';

export type InboxTab = 'all' | 'replies' | 'likes' | 'messages';

interface InboxSheetProps {
  user: LdCurrentUser | null;
  initialTab?: InboxTab;
  onClose: () => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onOpenChat: (username?: string) => void;
  onMarkedAllRead: () => void;
  onMarkedOneRead: () => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export function InboxSheet({
  user,
  initialTab = 'all',
  onClose,
  onOpenTopic,
  onOpenChat,
  onMarkedAllRead,
  onMarkedOneRead,
  onToast,
}: InboxSheetProps) {
  const [tab, setTab] = useState<InboxTab>(initialTab);
  const [notifications, setNotifications] = useState<LdNotificationItem[]>([]);
  const [messages, setMessages] = useState<LdTopicListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    []
  );

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [notifs, pms] = await Promise.all([
        fetchNotifications(50),
        fetchPrivateMessages(user.username).catch(() => []),
      ]);
      if (!mountedRef.current) return;
      setNotifications(notifs);
      setMessages(pms);
    } catch (err) {
      if (mountedRef.current) {
        onToast(err instanceof Error ? err.message : '加载通知失败', 'error');
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [user, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredNotifs = useMemo(() => {
    if (tab === 'replies') {
      return notifications.filter((n) => [1, 2, 3, 6, 7, 9].includes(n.notification_type));
    }
    if (tab === 'likes') {
      return notifications.filter((n) => [5, 19, 25].includes(n.notification_type));
    }
    return notifications;
  }, [notifications, tab]);

  const handleMarkAll = async () => {
    try {
      await apiMarkNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      onMarkedAllRead();
      onToast('全部通知已标记为已读', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleClickNotif = (n: LdNotificationItem) => {
    if (!n.read) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      onMarkedOneRead();
      void apiMarkNotificationsRead(n.id).catch(() => {});
    }
    if (n.topic_id) {
      onClose();
      onOpenTopic(n.topic_id, n.post_number);
    } else if (n.notification_type === 29 || n.notification_type === 30) {
      onClose();
      onOpenChat();
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const panelRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: '.ld-apple-icon-btn' });

  return (
    <div class="ld-apple-sheet-layer is-open">
      <div class="ld-apple-sheet-scrim" onClick={onClose} />
      <div ref={panelRef} class="ld-apple-sheet-panel is-medium" role="dialog" aria-modal="true" aria-label="通知与私信">
        <div class="ld-apple-sheet-header">
          <div class="ld-apple-sheet-header-left">
            <button type="button" class="ld-apple-icon-btn" onClick={onClose} aria-label="关闭">
              <IconClose size={17} />
            </button>
            <strong style={{ fontSize: '15px' }}>收件箱</strong>
          </div>

          <div class="ld-apple-sheet-header-right">
            {unreadCount > 0 && (
              <button type="button" class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm" onClick={() => void handleMarkAll()}>
                <IconCheck size={13} />
                全部已读
              </button>
            )}
          </div>
        </div>

        <div
          style={{
            padding: '10px 18px',
            borderBottom: '0.5px solid var(--ld-border-hairline)',
            display: 'flex',
            gap: '6px',
            flexWrap: 'wrap',
          }}
        >
          {(
            [
              { id: 'all', label: '全部通知' },
              { id: 'replies', label: '回复与 @我' },
              { id: 'likes', label: '赞与回应' },
              { id: 'messages', label: `私信 (${messages.length})` },
            ] as Array<{ id: InboxTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              class={`ld-apple-chip-btn ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div class="ld-apple-sheet-scroll" style={{ padding: '14px 18px 28px' }}>
          {loading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} class="ld-apple-skel" style={{ height: '62px', borderRadius: '12px' }} />
              ))}
            </div>
          ) : tab === 'messages' ? (
            <div class="ld-apple-grouped-list">
              {messages.length === 0 ? (
                <div class="ld-apple-empty">
                  <IconMessage size={24} />
                  <div>暂无私信会话</div>
                </div>
              ) : (
                messages.map((pm) => (
                  <div
                    key={pm.id}
                    class="ld-apple-topic-row"
                    onClick={() => {
                      onClose();
                      onOpenTopic(pm.id, pm.last_read_post_number || undefined);
                    }}
                  >
                    <img
                      class="ld-apple-avatar"
                      src={resolveAvatarUrl(pm.author?.avatar_template, 72)}
                      alt=""
                      width={34}
                      height={34}
                    />
                    <div class="ld-apple-topic-body">
                      <div class="ld-apple-topic-title-row">
                        <span class="ld-apple-topic-title" style={{ fontSize: '14px' }}>
                          {pm.title}
                        </span>
                      </div>
                      <div class="ld-apple-topic-meta">
                        {pm.author && <span>@{pm.author.username}</span>}
                        <span>· {formatRelativeTime(pm.last_posted_at || pm.created_at)}</span>
                        <span>· {pm.posts_count} 条消息</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div class="ld-apple-grouped-list">
              {filteredNotifs.length === 0 ? (
                <div class="ld-apple-empty">
                  <IconBell size={24} />
                  <div>暂时没有相关通知</div>
                </div>
              ) : (
                filteredNotifs.map((n) => {
                  const actor = n.data.display_username || n.acting_user_name || n.data.original_username || '';
                  const title = n.fancy_title || n.data.topic_title || '';
                  const desc = formatNotificationDesc(n.notification_type, n.data as Record<string, unknown>);
                  return (
                    <div
                      key={n.id}
                      class={`ld-apple-topic-row ${n.read ? 'is-read' : ''}`}
                      style={{ alignItems: 'flex-start', padding: '12px 14px' }}
                      onClick={() => handleClickNotif(n)}
                    >
                      <img
                        class="ld-apple-avatar"
                        src={resolveAvatarUrl(n.acting_user_avatar_template, 72)}
                        alt={actor}
                        width={34}
                        height={34}
                      />
                      <div class="ld-apple-topic-body">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px', minWidth: 0 }}>
                          {!n.read && (
                            <span
                              style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                background: 'var(--ld-accent)',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <strong style={{ fontSize: '13.5px', flexShrink: 0 }}>{actor || '系统'}</strong>
                          <span
                            style={{
                              fontSize: '12.5px',
                              color: 'var(--ld-text-secondary)',
                              minWidth: 0,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {desc}
                          </span>
                          <span
                            style={{
                              marginLeft: 'auto',
                              fontSize: '11.5px',
                              color: 'var(--ld-text-tertiary)',
                              flexShrink: 0,
                            }}
                          >
                            {formatRelativeTime(n.created_at)}
                          </span>
                        </div>
                        {title && (
                          <div
                            style={{
                              fontSize: '13px',
                              color: 'var(--ld-text-secondary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {title}
                            {n.post_number ? ` · #${n.post_number}` : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
