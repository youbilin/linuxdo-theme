/* ==========================================================================
   Screen-Track Reading Timings Reporter (from czm15053/im + Discourse core)
   - Counts real visible reading time per post number on a 1s visibility-aware
     Scope interval.
   - Pauses after 3 minutes without scroll activity (`PAUSE_UNLESS_SCROLLED`),
     caps each post at 6 minutes per session (`MAX_TRACKING_TIME`), and flushes
     every 15 seconds + on route change / tab hide / dispose.
   ========================================================================== */

import type { Scope } from '../runtime/scope';
import { requestMutation } from '../services/http';

const TICK_MS = 1000;
const PAUSE_UNLESS_SCROLLED_MS = 3 * 60 * 1000;
const MAX_POST_MS = 6 * 60 * 1000;
const FLUSH_INTERVAL_MS = 15 * 1000;
const MAX_TICK_GAP_MS = 60 * 1000;

export interface ReadTrackerOptions {
  scope: Scope;
  getTopicId: () => number | null;
  getVisiblePostNumbers: () => number[];
  isEnabled: () => boolean;
  scrollTarget?: EventTarget | null;
}

export interface ReadTrackerHandle {
  notifyActivity: () => void;
  flush: () => Promise<void>;
  resetTopic: () => void;
}

export function createReadTracker(options: ReadTrackerOptions): ReadTrackerHandle {
  const { scope, getTopicId, getVisiblePostNumbers, isEnabled } = options;

  let activeTopicId: number | null = null;
  let pendingTopicMs = 0;
  let pendingPosts = new Map<number, number>();
  let totalPerPost = new Map<number, number>();
  let lastTickAt = Date.now();
  let lastActivityAt = Date.now();
  let lastFlushAt = Date.now();
  let flushing = false;

  const notifyActivity = () => {
    lastActivityAt = Date.now();
  };

  const resetTopic = () => {
    pendingTopicMs = 0;
    pendingPosts = new Map();
    totalPerPost = new Map();
    lastTickAt = Date.now();
    lastFlushAt = Date.now();
  };

  const flush = async (): Promise<void> => {
    if (flushing || !activeTopicId || pendingPosts.size === 0 || !isEnabled()) return;
    const topicId = activeTopicId;
    const timings: Record<number, number> = {};
    for (const [postNum, ms] of pendingPosts) {
      if (ms > 0) timings[postNum] = Math.round(ms);
    }
    const topicTime = Math.round(pendingTopicMs);
    pendingPosts = new Map();
    pendingTopicMs = 0;
    lastFlushAt = Date.now();

    if (Object.keys(timings).length === 0) return;
    flushing = true;
    try {
      await requestMutation('/topics/timings', 'POST', {
        topic_id: topicId,
        topic_time: Math.max(1000, topicTime),
        timings,
      });
    } catch {
      /* ignore transient network/429 errors */
    } finally {
      flushing = false;
    }
  };

  const tick = () => {
    const now = Date.now();
    const gap = now - lastTickAt;
    lastTickAt = now;

    if (!isEnabled() || (typeof document !== 'undefined' && document.hidden)) return;
    if (gap <= 0 || gap > MAX_TICK_GAP_MS) return;

    const topicId = getTopicId();
    if (!topicId) {
      if (activeTopicId !== null) {
        void flush();
        activeTopicId = null;
        resetTopic();
      }
      return;
    }
    if (activeTopicId !== null && activeTopicId !== topicId) {
      void flush();
      resetTopic();
    }
    activeTopicId = topicId;

    if (now - lastActivityAt > PAUSE_UNLESS_SCROLLED_MS) return;

    const visible = getVisiblePostNumbers();
    if (visible.length === 0) return;

    let addedAny = false;
    for (const postNum of visible) {
      if (postNum <= 0) continue;
      const seen = totalPerPost.get(postNum) || 0;
      if (seen >= MAX_POST_MS) continue;
      const inc = Math.min(gap, MAX_POST_MS - seen);
      totalPerPost.set(postNum, seen + inc);
      pendingPosts.set(postNum, (pendingPosts.get(postNum) || 0) + inc);
      addedAny = true;
    }
    if (addedAny) {
      pendingTopicMs += gap;
    }

    if (now - lastFlushAt >= FLUSH_INTERVAL_MS && pendingPosts.size > 0) {
      void flush();
    }
  };

  scope.interval(tick, TICK_MS, { pauseWhenHidden: true });

  const target = options.scrollTarget || (typeof window !== 'undefined' ? window : null);
  if (target) {
    scope.on(target, 'scroll', notifyActivity, { passive: true });
    scope.on(target, 'wheel', notifyActivity, { passive: true });
  }
  if (typeof document !== 'undefined') {
    scope.on(document, 'visibilitychange', () => {
      if (document.hidden) void flush();
      else {
        lastTickAt = Date.now();
        notifyActivity();
      }
    });
  }
  if (typeof window !== 'undefined') {
    scope.on(window, 'pagehide', () => {
      void flush();
    });
  }

  scope.add(() => {
    void flush();
    resetTopic();
  });

  return { notifyActivity, flush, resetTopic };
}
