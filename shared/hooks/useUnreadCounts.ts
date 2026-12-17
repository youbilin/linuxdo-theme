import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { LdCurrentUser, LdUnreadCounts } from '../types/discourse';
import { fetchCurrentSession } from '../services/discourse-api';
import { subscribeMessageBus } from '../services/message-bus';
import { usePolling } from './usePolling';

function countsFromUser(user: LdCurrentUser | null): LdUnreadCounts {
  if (!user) return { all: 0, notifications: 0, highPriority: 0, messages: 0 };
  return {
    all: user.all_unread_notifications_count || 0,
    notifications: user.unread_notifications || 0,
    highPriority: user.unread_high_priority_notifications || 0,
    messages: user.new_personal_messages_notifications_count || 0,
  };
}

function sameUnreadCounts(a: LdUnreadCounts, b: LdUnreadCounts): boolean {
  return (
    a.all === b.all &&
    a.notifications === b.notifications &&
    a.highPriority === b.highPriority &&
    a.messages === b.messages
  );
}

/**
 * Unread notification counter: combines instant MessageBus push on
 * `/notification/{userId}` with visibility-aware `usePolling` fallback.
 */
export function useUnreadCounts(opts: {
  user: LdCurrentUser | null;
  enabled: boolean;
  pollSeconds: number;
}): {
  unreadCounts: LdUnreadCounts;
  clearNotificationsUnread: () => void;
  decrementOne: () => void;
} {
  const { user, enabled, pollSeconds } = opts;
  const [unreadCounts, setUnreadCounts] = useState<LdUnreadCounts>(() => countsFromUser(user));
  const userIdRef = useRef<number | null>(user?.id ?? null);
  userIdRef.current = user?.id ?? null;

  useEffect(() => {
    const next = countsFromUser(user);
    setUnreadCounts((prev) => (sameUnreadCounts(prev, next) ? prev : next));
  }, [
    user?.id,
    user?.all_unread_notifications_count,
    user?.unread_notifications,
    user?.unread_high_priority_notifications,
    user?.new_personal_messages_notifications_count,
  ]);

  // Instant real-time updates via native Discourse MessageBus
  useEffect(() => {
    if (!enabled || !user?.id) return;
    return subscribeMessageBus(`/notification/${user.id}`, (raw) => {
      const payload = raw as {
        all_unread_notifications_count?: number;
        unread_notifications?: number;
        unread_high_priority_notifications?: number;
        unread_private_messages?: number;
      } | null;
      if (!payload || typeof payload !== 'object') return;
      if (typeof payload.all_unread_notifications_count === 'number') {
        setUnreadCounts((prev) => {
          const next: LdUnreadCounts = {
            all: payload.all_unread_notifications_count ?? prev.all,
            notifications: payload.unread_notifications ?? prev.notifications,
            highPriority: payload.unread_high_priority_notifications ?? prev.highPriority,
            messages: payload.unread_private_messages ?? prev.messages,
          };
          return sameUnreadCounts(prev, next) ? prev : next;
        });
      }
    });
  }, [enabled, user?.id]);

  const pollTask = useCallback(async () => {
    if (!userIdRef.current) return;
    const fresh = await fetchCurrentSession({ force: true, surfaceChallenge: false });
    if (fresh) {
      const next = countsFromUser(fresh);
      setUnreadCounts((prev) => (sameUnreadCounts(prev, next) ? prev : next));
    }
  }, []);

  usePolling(pollTask, {
    intervalMs: Math.max(30, pollSeconds) * 1000,
    enabled: Boolean(enabled && user?.id),
    maxIntervalMs: 300_000,
  });

  const clearNotificationsUnread = useCallback(() => {
    setUnreadCounts((prev) => ({ ...prev, all: 0, notifications: 0, highPriority: 0 }));
  }, []);

  const decrementOne = useCallback(() => {
    setUnreadCounts((prev) => ({
      ...prev,
      all: Math.max(0, prev.all - 1),
      notifications: Math.max(0, prev.notifications - 1),
    }));
  }, []);

  useEffect(() => {
    const onMarkedRead = (ev: Event) => {
      const detail = (ev as CustomEvent<{ all?: boolean; id?: number }>).detail;
      if (detail?.all === false) decrementOne();
      else clearNotificationsUnread();
    };
    window.addEventListener('ld:notifications-read', onMarkedRead);
    return () => window.removeEventListener('ld:notifications-read', onMarkedRead);
  }, [clearNotificationsUnread, decrementOne]);

  return { unreadCounts, clearNotificationsUnread, decrementOne };
}
