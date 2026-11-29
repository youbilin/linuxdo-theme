import { useCallback, useEffect, useState } from 'preact/hooks';
import type { LdCurrentUser, LdUnreadCounts } from '../types/discourse';
import { fetchCurrentSession } from '../services/discourse-api';
import { usePolling } from './usePolling';

function countsFromUser(user: LdCurrentUser): LdUnreadCounts {
  return {
    all:
      user.all_unread_notifications_count ||
      user.unread_notifications + user.unread_high_priority_notifications,
    notifications: user.unread_notifications || 0,
    highPriority: user.unread_high_priority_notifications || 0,
    messages: user.new_personal_messages_notifications_count || 0,
  };
}

export function useUnreadCounts(opts: {
  user: LdCurrentUser | null;
  enabled: boolean;
  pollSeconds: number;
}) {
  const { user, enabled, pollSeconds } = opts;

  const [counts, setCounts] = useState<LdUnreadCounts>(() =>
    user ? countsFromUser(user) : { all: 0, notifications: 0, highPriority: 0, messages: 0 }
  );

  useEffect(() => {
    if (!user) {
      setCounts({ all: 0, notifications: 0, highPriority: 0, messages: 0 });
      return;
    }
    setCounts(countsFromUser(user));
  }, [
    user?.id,
    user?.all_unread_notifications_count,
    user?.unread_notifications,
    user?.unread_high_priority_notifications,
    user?.new_personal_messages_notifications_count,
  ]);

  const refreshUnread = useCallback(async (): Promise<boolean> => {
    if (!user) return true;
    const fresh = await fetchCurrentSession({ force: true, ttlMs: 0 });
    if (!fresh) return false;
    setCounts(countsFromUser(fresh));
    return true;
  }, [user?.id]);

  /** Mark-all-read only affects the notification badge; unread PMs stay unread. */
  const clearNotificationsUnread = useCallback(() => {
    setCounts((prev) => ({ ...prev, all: 0, notifications: 0, highPriority: 0 }));
  }, []);

  const decrementOne = useCallback(() => {
    setCounts((prev) => ({
      ...prev,
      all: Math.max(0, prev.all - 1),
      notifications: Math.max(0, prev.notifications - 1),
    }));
  }, []);

  usePolling(refreshUnread, {
    enabled: enabled && Boolean(user) && pollSeconds > 0,
    intervalMs: Math.max(30, pollSeconds) * 1_000,
    maxIntervalMs: 5 * 60_000,
  });

  return {
    unreadCounts: counts,
    refreshUnread,
    clearNotificationsUnread,
    /** @deprecated use clearNotificationsUnread */
    clearAllUnread: clearNotificationsUnread,
    decrementOne,
  };
}
