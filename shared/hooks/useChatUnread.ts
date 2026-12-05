import { useCallback, useEffect, useState } from 'preact/hooks';
import { fetchMyChatChannels } from '../services/chat-api';
import { usePolling } from './usePolling';

const chatUnreadListeners = new Set<(total: number) => void>();

/**
 * Synchronizes the TopBar chat unread badge immediately when an open ChatSheet
 * marks channels as read or receives live messages.
 */
export function syncChatUnreadCount(total: number): void {
  const safe = Math.max(0, Math.floor(total || 0));
  for (const fn of chatUnreadListeners) fn(safe);
}

/**
 * Chat badge total for the top bar.
 *
 * Uses `usePolling` (visibility-aware, abortable, exponential backoff) so
 * hidden tabs pause polling and 429s never cause retry storms. Open ChatSheets
 * can push immediate updates via `syncChatUnreadCount()`.
 */
export function useChatUnread(userId: number | undefined, intervalMs = 120_000): number {
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!userId) {
      setTotal(0);
      return;
    }
    const listener = (next: number) => setTotal(next);
    chatUnreadListeners.add(listener);
    return () => {
      chatUnreadListeners.delete(listener);
    };
  }, [userId]);

  const poll = useCallback(async (signal: AbortSignal) => {
    if (!userId) return true;
    try {
      const res = await fetchMyChatChannels(signal, { surfaceChallenge: false });
      if (!signal.aborted) setTotal(res.totalUnread);
      return true;
    } catch {
      return false;
    }
  }, [userId]);

  usePolling(poll, {
    enabled: Boolean(userId),
    intervalMs,
    // Stagger slightly after boot so initial page load doesn't burst extra API
    // calls alongside Discourse hydration and trip Cloudflare rate limits.
    initialDelayMs: 4_500,
    maxIntervalMs: 5 * 60_000,
    resetKey: userId ?? 0,
  });

  return total;
}
