/* ==========================================================================
   NotificationPopover — Real Discourse Notification Dropdown
   - Fetches notifications on demand when opened (zero background polling).
   - Supports mark-all-read & per-item mark-read with instant badge sync
     across all themes and workplace hosts.
   ========================================================================== */

import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdNotificationItem } from '../types/discourse';
import { apiMarkNotificationsRead, fetchNotifications } from '../services/discourse-users-api';
import { formatRelativeTime } from '../utils/format';

export interface NotificationPopoverProps {
  open: boolean;
  onClose: () => void;
  onOpenTopic: (topicId: number, slug?: string, postNumber?: number) => void;
}

export function NotificationPopover({ open, onClose, onOpenTopic }: NotificationPopoverProps) {
  const [items, setItems] = useState<LdNotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setErrorMsg('');
    void fetchNotifications(30)
      .then((list) => {
        if (alive) setItems(list);
      })
      .catch((err) => {
        if (alive) setErrorMsg(err instanceof Error ? err.message : '加载通知失败');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;

  const unreadCount = items.filter((x) => !x.read).length;

  const handleMarkAllRead = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    setErrorMsg('');
    try {
      await apiMarkNotificationsRead();
      setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '标记已读失败，请检查登录或过盾状态');
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div data-ld-notif-layer="1" onClick={onClose}>
      <div
        data-ld-notif-pop="1"
        role="dialog"
        aria-label="消息通知"
        onClick={(e) => e.stopPropagation()}
      >
        <div data-ld-notif-head="1">
          <div data-ld-notif-head-title="1">
            <strong>通知中心</strong>
            {unreadCount > 0 && <span data-ld-notif-badge="1">{unreadCount} 未读</span>}
          </div>
          <button
            type="button"
            disabled={markingAll || (items.length > 0 && unreadCount === 0)}
            onClick={() => void handleMarkAllRead()}
          >
            {markingAll ? '标记中…' : unreadCount === 0 && items.length > 0 ? '已全部已读' : '全部已读'}
          </button>
        </div>
        {errorMsg && <div data-ld-notif-err="1">{errorMsg}</div>}
        <div data-ld-notif-list="1">
          {loading && items.length === 0 && <div data-ld-notif-empty="1">加载中…</div>}
          {!loading && !errorMsg && items.length === 0 && (
            <div data-ld-notif-empty="1">暂无新通知</div>
          )}
          {items.map((item) => {
            const title =
              item.data?.topic_title || item.fancy_title || item.data?.badge_name || '系统通知';
            const actor = item.data?.display_username || item.acting_user_name || '';
            return (
              <button
                key={item.id}
                type="button"
                data-ld-notif-row="1"
                data-unread={item.read ? '0' : '1'}
                onClick={() => {
                  if (!item.read) {
                    setItems((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, read: true } : x))
                    );
                    void apiMarkNotificationsRead(item.id).catch(() => {});
                  }
                  if (item.topic_id) {
                    onOpenTopic(item.topic_id, item.slug, item.post_number);
                  }
                  onClose();
                }}
              >
                <div data-ld-notif-title="1">
                  {!item.read && <span data-ld-notif-dot="1" aria-hidden="true" />}
                  <span>{title}</span>
                </div>
                <div data-ld-notif-meta="1">
                  <span>{actor ? `@${actor}` : '通知'}</span>
                  <span>{formatRelativeTime(item.created_at)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
