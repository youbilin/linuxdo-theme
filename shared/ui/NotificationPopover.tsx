/* ==========================================================================
   NotificationPopover — Real Discourse Notification Dropdown
   - Fetches notifications on demand when opened (zero background polling).
   - Supports mark-all-read and clicking any item to jump straight to topic/post.
   ========================================================================== */

import { useEffect, useState } from 'preact/hooks';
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

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    void fetchNotifications(24)
      .then((list) => {
        if (alive) setItems(list);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      alive = false;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div data-ld-notif-layer="1" onClick={onClose}>
      <div
        data-ld-notif-pop="1"
        role="dialog"
        aria-label="消息通知"
        onClick={(e) => e.stopPropagation()}
      >
        <div data-ld-notif-head="1">
          <strong>通知中心</strong>
          <button
            type="button"
            onClick={async () => {
              try {
                await apiMarkNotificationsRead();
                setItems((prev) => prev.map((x) => ({ ...x, read: true })));
              } catch {
                /* ignore */
              }
            }}
          >
            全部已读
          </button>
        </div>
        <div data-ld-notif-list="1">
          {loading && items.length === 0 && <div data-ld-notif-empty="1">加载中…</div>}
          {!loading && items.length === 0 && <div data-ld-notif-empty="1">暂无新通知</div>}
          {items.map((item) => {
            const title = item.data?.topic_title || item.fancy_title || item.data?.badge_name || '系统通知';
            const actor = item.data?.display_username || item.acting_user_name || '';
            return (
              <button
                key={item.id}
                type="button"
                data-ld-notif-row="1"
                data-unread={item.read ? '0' : '1'}
                onClick={() => {
                  if (item.topic_id) {
                    onOpenTopic(item.topic_id, item.slug, item.post_number);
                  }
                  onClose();
                }}
              >
                <div data-ld-notif-title="1">{title}</div>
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
