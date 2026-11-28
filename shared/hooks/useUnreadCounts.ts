import { useCallback, useEffect, useState } from 'preact/hooks';
import type { LdCurrentUser, LdUnreadCounts } from '../types/discourse';
import { fetchCurrentSession } from '../services/discourse-api';

export function useUnreadCounts(opts: {
  user: LdCurrentUser | null;
  enabled: boolean;
  pollSeconds: number;
}) {
  const { user, enabled, pollSeconds } = opts;

  const [counts, setCounts] = useState<LdUnreadCounts>(() => ({
    all: user?.all_unread_notifications_count || 0,
    notifications: user?.unread_notifications || 0,
    highPriority: user?.unread_high_priority_notifications || 0,
    messages: user?.new_personal_messages_notifications_count || 0,
  }));

  useEffect(() => {
    if (!user) {
      setCounts({ all: 0, notifications: 0, highPriority: 0, messages: 0 });
      return;
    }
    setCounts({
      all:
        user.all_unread_notifications_count ||
        user.unread_notifications + user.unread_high_priority_notifications,
      notifications: user.unread_notifications || 0,
      highPriority: user.unread_high_priority_notifications || 0,
      messages: user.new_personal_messages_notifications_count || 0,
    });
  }, [
    user?.id,
    user?.all_unread_notifications_count,
    user?.unread_notifications,
    user?.unread_high_priority_notifications,
    user?.new_personal_messages_notifications_count,
  ]);

  const refreshUnread = useCallback(async () => {
    if (!user) return;
    const fresh = await fetchCurrentSession();
    if (!fresh) return;
    setCounts({
      all:
        fresh.all_unread_notifications_count ||
        fresh.unread_notifications + fresh.unread_high_priority_notifications,
      notifications: fresh.unread_notifications || 0,
      highPriority: fresh.unread_high_priority_notifications || 0,
      messages: fresh.new_personal_messages_notifications_count || 0,
    });
  }, [user]);

  const clearAllUnread = useCallback(() => {
    setCounts({ all: 0, notifications: 0, highPriority: 0, messages: 0 });
  }, []);

  const decrementOne = useCallback(() => {
    setCounts((prev) => ({
      ...prev,
      all: Math.max(0, prev.all - 1),
      notifications: Math.max(0, prev.notifications - 1),
    }));
  }, []);

  useEffect(() => {
    if (!enabled || !user || pollSeconds <= 0) return;
    const ms = Math.max(30, pollSeconds) * 1000;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshUnread();
      }
    }, ms);
    return () => window.clearInterval(id);
  }, [enabled, user, pollSeconds, refreshUnread]);

  return { unreadCounts: counts, refreshUnread, clearAllUnread, decrementOne };
}
