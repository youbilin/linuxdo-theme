import { useCallback, useEffect, useState } from 'preact/hooks';
import { fetchMyChatChannels } from '../services/chat-api';

/**
 * Chat badge total for the top bar.
 *
 * Refreshes on sign-in, when the tab becomes visible again, and on a slow
 * timer while visible. The open ChatSheet writes through `onUnreadTotalChange`
 * so the badge does not lag behind read receipts.
 */
export function useChatUnread(userId: number | undefined, intervalMs = 120_000): number {
  const [total, setTotal] = useState(0);

  const refresh = useCallback(() => {
    if (!userId) {
      setTotal(0);
      return Promise.resolve();
    }
    return fetchMyChatChannels()
      .then((res) => setTotal(res.totalUnread))
      .catch(() => {});
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setTotal(0);
      return;
    }
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(onVisible, intervalMs);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [userId, refresh, intervalMs]);

  return total;
}
