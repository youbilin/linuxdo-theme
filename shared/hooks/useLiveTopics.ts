import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { LdFeedKind } from '../types/discourse';
import { subscribeMessageBus } from '../services/message-bus';

/**
 * Tracks real-time incoming topics on `/latest` & `/new` via Discourse's native
 * MessageBus so feeds can show a non-intrusive "有 N 条新话题 · 点击刷新" pill
 * without auto-jumping the user's scroll position.
 */
export function useLiveTopics(feedKind: LdFeedKind, activeCategoryId: number | null): {
  pendingCount: number;
  clearPending: () => void;
} {
  const [pendingCount, setPendingCount] = useState(0);
  const seenIdsRef = useRef<Set<number>>(new Set());

  const clearPending = useCallback(() => {
    seenIdsRef.current.clear();
    setPendingCount(0);
  }, []);

  useEffect(() => {
    clearPending();
    if (feedKind !== 'latest' && feedKind !== 'new' && feedKind !== 'category') return;

    const channel = feedKind === 'new' ? '/new' : '/latest';
    return subscribeMessageBus(channel, (raw) => {
      if (document.visibilityState === 'hidden') return;
      const msg = raw as {
        message_type?: string;
        topic_id?: number;
        payload?: { category_id?: number };
      } | null;
      if (!msg || typeof msg.topic_id !== 'number') return;
      if (msg.message_type && msg.message_type !== 'new_topic' && msg.message_type !== 'latest') {
        return;
      }
      if (
        feedKind === 'category' &&
        activeCategoryId !== null &&
        msg.payload?.category_id !== activeCategoryId
      ) {
        return;
      }
      if (seenIdsRef.current.has(msg.topic_id)) return;
      // Bound Set memory if a tab stays open on /latest for many hours.
      if (seenIdsRef.current.size >= 200) return;
      seenIdsRef.current.add(msg.topic_id);
      setPendingCount(seenIdsRef.current.size);
    });
  }, [feedKind, activeCategoryId, clearPending]);

  return { pendingCount, clearPending };
}
