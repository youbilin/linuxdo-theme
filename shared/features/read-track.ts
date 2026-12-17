/* ==========================================================================
   Screen-Track Reading Timings Reporter (from czm15053/im + Discourse core)
   - Counts real visible reading time per post number on a 1s visibility-aware
     Scope interval.
   - Pauses after 3 minutes without scroll activity (`PAUSE_UNLESS_SCROLLED`),
     caps each post at 6 minutes per session (`MAX_POST_MS`), flushes newly
     viewed unread posts within ~2s and repeats extra dwell updates every 8s +
     on route change / tab hide / dispose.
   - NEVER falsely marks posts read when Cloudflare / network rejects
     `POST /topics/timings`: preserves unsent timings across CF lockouts and
     topic switches in a bounded retry queue and only invokes `onMarkedRead`
     after a genuine HTTP 2xx server response.
   ========================================================================== */

import type { Scope } from '../runtime/scope';
import type { LdPostItem, LdTopicListItem } from '../types/discourse';
import { CF_VERIFIED_STORAGE_KEY } from '../bootstrap/prepaint';
import { apiSendTimingsMap } from '../services/discourse-posts-api';
import { isCfChallengeActive, subscribeCfChallenge } from '../services/http';

const TICK_MS = 1000;
const PAUSE_UNLESS_SCROLLED_MS = 3 * 60 * 1000;
const MAX_POST_MS = 6 * 60 * 1000;
const INITIAL_FLUSH_MS = 2000;
const FLUSH_INTERVAL_MS = 8000;
const MAX_TICK_GAP_MS = 60 * 1000;
const MAX_RETRY_TOPICS = 10;
const MAX_RETRY_ATTEMPTS = 4;
const SYNC_FAIL_THROTTLE_MS = 15_000;

interface QueuedTimings {
  timings: Record<number, number>;
  topicTime: number;
  attempts: number;
  nextRetryAt: number;
}

const failedTimingsQueue = new Map<number, QueuedTimings>();
const activeMarkCallbacks = new Set<(topicId: number, postNumbers: number[]) => void>();
let drainingRetryQueue = false;

function enqueueFailedTimings(
  topicId: number,
  timings: Record<number, number>,
  topicTime: number,
  delayMs = 6000,
  attempts?: number
): void {
  if (!topicId || topicId <= 0) return;
  const existing = failedTimingsQueue.get(topicId);
  const merged: Record<number, number> = existing ? { ...existing.timings } : {};
  let hasAny = false;
  for (const [k, v] of Object.entries(timings)) {
    const pn = Math.floor(Number(k));
    const ms = Math.round(Number(v));
    if (pn > 0 && ms > 0) {
      merged[pn] = Math.min(MAX_POST_MS, (merged[pn] || 0) + ms);
      hasAny = true;
    }
  }
  if (!hasAny) return;
  if (!existing && failedTimingsQueue.size >= MAX_RETRY_TOPICS) {
    const oldestKey = failedTimingsQueue.keys().next().value;
    if (typeof oldestKey === 'number') failedTimingsQueue.delete(oldestKey);
  }
  const nextRetryAt = Date.now() + Math.max(0, delayMs);
  failedTimingsQueue.set(topicId, {
    timings: merged,
    topicTime: Math.min(MAX_POST_MS * 4, (existing?.topicTime || 0) + Math.max(1000, Math.round(topicTime))),
    attempts: attempts ?? existing?.attempts ?? 0,
    nextRetryAt: existing ? Math.min(existing.nextRetryAt, nextRetryAt) : nextRetryAt,
  });
}

async function drainFailedTimingsQueue(forceNow = false): Promise<void> {
  if (drainingRetryQueue || failedTimingsQueue.size === 0 || isCfChallengeActive()) return;
  drainingRetryQueue = true;
  try {
    const entries = [...failedTimingsQueue.entries()];
    const now = Date.now();
    for (const [tid, entry] of entries) {
      if (!forceNow && entry.nextRetryAt > now) continue;
      if (isCfChallengeActive()) break;
      failedTimingsQueue.delete(tid);
      const nums = Object.keys(entry.timings)
        .map(Number)
        .filter((n) => n > 0);
      if (nums.length === 0) continue;
      const ok = await apiSendTimingsMap(tid, entry.timings, entry.topicTime);
      if (ok) {
        for (const cb of activeMarkCallbacks) {
          try {
            cb(tid, nums);
          } catch {
            /* ignore listener error */
          }
        }
      } else {
        const nextAttempts = entry.attempts + 1;
        if (nextAttempts < MAX_RETRY_ATTEMPTS) {
          const delay = isCfChallengeActive() ? 21_000 : Math.min(30_000, 6000 * nextAttempts);
          enqueueFailedTimings(tid, entry.timings, entry.topicTime, delay, nextAttempts);
        }
      }
    }
  } finally {
    drainingRetryQueue = false;
  }
}

/** Clears module-level pending timing retries (intended for isolated unit tests). */
export function resetReadTrackerRetryQueueForTest(): void {
  failedTimingsQueue.clear();
  activeMarkCallbacks.clear();
  drainingRetryQueue = false;
}

export interface ReadTrackerOptions {
  scope: Scope;
  getTopicId: () => number | null;
  getVisiblePostNumbers: () => number[];
  isEnabled: () => boolean;
  scrollTarget?: EventTarget | null;
  /** Invoked ONLY after `POST /topics/timings` returns HTTP 2xx OK. */
  onMarkedRead?: (topicId: number, postNumbers: number[]) => void;
  /** Invoked (throttled) when `POST /topics/timings` fails to sync. */
  onSyncFailed?: (info: { topicId: number; cfBlocked: boolean }) => void;
}

export interface ReadTrackerHandle {
  notifyActivity: () => void;
  flush: (opts?: { leavingTopic?: boolean }) => Promise<boolean>;
  markPostsNow: (topicId: number, postNumbers: number[], ms?: number) => Promise<boolean>;
  resetTopic: () => void;
}

/** Pure helper: determines if a topic has unread state per Discourse server fields. */
export function isTopicUnread(
  topic: Pick<
    LdTopicListItem,
    'unseen' | 'unread_posts' | 'last_read_post_number' | 'highest_post_number'
  >
): boolean {
  if (topic.unseen === true) return true;
  if (typeof topic.unread_posts === 'number' && topic.unread_posts > 0) return true;
  if (
    typeof topic.last_read_post_number === 'number' &&
    topic.last_read_post_number > 0 &&
    topic.highest_post_number > topic.last_read_post_number
  ) {
    return true;
  }
  return false;
}

/** Pure helper: sets `read: true` on posts confirmed read by Discourse. */
export function applyPostsMarkedRead(
  posts: LdPostItem[],
  postNumbers: readonly number[]
): LdPostItem[] {
  if (postNumbers.length === 0 || posts.length === 0) return posts;
  const set = new Set(postNumbers);
  let changed = false;
  const next = posts.map((p) => {
    if (set.has(p.post_number) && p.read !== true) {
      changed = true;
      return { ...p, read: true };
    }
    return p;
  });
  return changed ? next : posts;
}

/** Pure helper: computes accurate topic-list unread patch after server read confirmation. */
export function computeTopicReadPatch(
  topic:
    | Pick<
        LdTopicListItem,
        'highest_post_number' | 'posts_count' | 'last_read_post_number' | 'unread_posts' | 'unseen'
      >
    | undefined,
  markedPostNumbers: readonly number[],
  opts?: { atEnd?: boolean; maxLoadedPostNumber?: number }
): Partial<LdTopicListItem> | null {
  if (markedPostNumbers.length === 0) return null;
  let maxMarked = 0;
  for (const n of markedPostNumbers) {
    if (Number.isFinite(n) && n > maxMarked) maxMarked = n;
  }
  if (maxMarked <= 0) return null;
  const prevLastRead = topic?.last_read_post_number || 0;
  const highest = Math.max(topic?.highest_post_number || 0, topic?.posts_count || 0, maxMarked);
  // Only apply tail-ghost clearing (`atEnd`) when the user has actually read
  // the last loaded post — never mark unseen lower posts read when only #1 was viewed.
  const reachedLoadedEnd =
    Boolean(opts?.atEnd) &&
    (opts?.maxLoadedPostNumber === undefined ||
      opts.maxLoadedPostNumber <= 0 ||
      maxMarked >= opts.maxLoadedPostNumber);
  const nextLastRead = reachedLoadedEnd
    ? Math.max(prevLastRead, maxMarked, highest)
    : Math.max(prevLastRead, maxMarked);
  const remaining = reachedLoadedEnd ? 0 : Math.max(0, highest - nextLastRead);
  return {
    unseen: false,
    last_read_post_number: nextLastRead,
    unread_posts: remaining,
  };
}

/** Collects post numbers currently intersecting the visible viewport. */
export function collectVisiblePostNumbers(root: HTMLElement | null): number[] {
  if (!root || typeof window === 'undefined') return [];
  const vh = window.innerHeight || 800;
  const nums: number[] = [];
  root
    .querySelectorAll('[data-ld-part="post-block"], [data-ld-part="post-card"], [data-post-number]')
    .forEach((el) => {
      const n = Number(
        el.getAttribute('data-post-number') || el.getAttribute('data-ld-post-number') || 0
      );
      if (!n || n <= 0) return;
      const rect = el.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > 40 && rect.top < vh - 20) {
        nums.push(n);
      }
    });
  return Array.from(new Set(nums));
}

export function createReadTracker(options: ReadTrackerOptions): ReadTrackerHandle {
  const { scope, getTopicId, getVisiblePostNumbers, isEnabled, onMarkedRead, onSyncFailed } = options;

  let activeTopicId: number | null = null;
  let pendingTopicMs = 0;
  let pendingPosts = new Map<number, number>();
  let totalPerPost = new Map<number, number>();
  let reportedPosts = new Set<number>();
  let lastTickAt = Date.now();
  let lastActivityAt = Date.now();
  let lastFlushAt = Date.now();
  let lastSyncFailAt = 0;
  let topicHasFlushedOnce = false;
  let flushing = false;

  const emitMarkedRead = (topicId: number, postNumbers: number[]) => {
    if (activeTopicId === topicId) {
      for (const pn of postNumbers) reportedPosts.add(pn);
    }
    onMarkedRead?.(topicId, postNumbers);
  };
  activeMarkCallbacks.add(emitMarkedRead);

  const emitSyncFailed = (topicId: number) => {
    if (!onSyncFailed) return;
    const now = Date.now();
    if (now - lastSyncFailAt < SYNC_FAIL_THROTTLE_MS) return;
    lastSyncFailAt = now;
    onSyncFailed({ topicId, cfBlocked: isCfChallengeActive() });
  };

  const notifyActivity = () => {
    lastActivityAt = Date.now();
  };

  const resetTopic = () => {
    pendingTopicMs = 0;
    pendingPosts = new Map();
    totalPerPost = new Map();
    reportedPosts = new Set();
    lastTickAt = Date.now();
    lastFlushAt = Date.now();
    topicHasFlushedOnce = false;
    notifyActivity();
  };

  const buildTimingsSnapshot = (snapshot: Map<number, number>): Record<number, number> => {
    const timings: Record<number, number> = {};
    for (const [postNum, ms] of snapshot) {
      if (ms > 0) timings[postNum] = Math.round(ms);
    }
    return timings;
  };

  const sendTimingsBatch = async (
    topicId: number,
    timings: Record<number, number>,
    topicTime: number
  ): Promise<boolean> => {
    const nums = Object.keys(timings)
      .map(Number)
      .filter((n) => n > 0);
    if (nums.length === 0) return true;
    if (isCfChallengeActive()) return false;
    const ok = await apiSendTimingsMap(topicId, timings, topicTime);
    if (ok) {
      emitMarkedRead(topicId, nums);
    }
    return ok;
  };

  const flush = async (opts?: { leavingTopic?: boolean }): Promise<boolean> => {
    const leavingTopic = Boolean(opts?.leavingTopic);
    if (!activeTopicId || pendingPosts.size === 0 || !isEnabled()) return false;

    const topicId = activeTopicId;
    if (flushing || isCfChallengeActive()) {
      if (leavingTopic) {
        const timings = buildTimingsSnapshot(pendingPosts);
        const topicTime = Math.round(pendingTopicMs);
        pendingPosts = new Map();
        pendingTopicMs = 0;
        enqueueFailedTimings(topicId, timings, topicTime, isCfChallengeActive() ? 21_000 : 3000);
        if (isCfChallengeActive()) emitSyncFailed(topicId);
      }
      return false;
    }

    const snapshot = new Map(pendingPosts);
    const timings = buildTimingsSnapshot(snapshot);
    const topicTime = Math.round(pendingTopicMs);
    pendingPosts = new Map();
    pendingTopicMs = 0;
    lastFlushAt = Date.now();

    if (Object.keys(timings).length === 0) return false;
    flushing = true;
    try {
      const ok = await sendTimingsBatch(topicId, timings, topicTime);
      if (ok) {
        topicHasFlushedOnce = true;
        return true;
      }
      emitSyncFailed(topicId);
      // Preserve unsent timings in `pendingPosts` when still on the same topic, or
      // move them to the cross-topic retry queue so switching topics never loses reads.
      if (!leavingTopic && activeTopicId === topicId) {
        for (const [postNum, ms] of snapshot) {
          pendingPosts.set(postNum, (pendingPosts.get(postNum) || 0) + ms);
        }
        pendingTopicMs += topicTime;
      } else {
        enqueueFailedTimings(topicId, timings, topicTime, isCfChallengeActive() ? 21_000 : 6000);
      }
      return false;
    } finally {
      flushing = false;
    }
  };

  const markPostsNow = async (
    topicId: number,
    postNumbers: number[],
    ms = 2200
  ): Promise<boolean> => {
    if (!topicId || !isEnabled() || isCfChallengeActive()) return false;
    const unique = Array.from(
      new Set(postNumbers.filter((n) => Number.isFinite(n) && n > 0).map((n) => Math.floor(n)))
    );
    if (unique.length === 0) return true;
    const duration = Math.max(1000, Math.round(ms));
    for (let i = 0; i < unique.length; i += 20) {
      const slice = unique.slice(i, i + 20);
      const timings: Record<number, number> = {};
      for (const pn of slice) timings[pn] = duration;
      const ok = await sendTimingsBatch(topicId, timings, Math.max(duration, slice.length * 400));
      if (!ok) {
        emitSyncFailed(topicId);
        return false;
      }
    }
    return true;
  };

  const tick = () => {
    const now = Date.now();
    const gap = now - lastTickAt;
    lastTickAt = now;

    if (!isEnabled() || (typeof document !== 'undefined' && document.hidden)) return;
    if (gap <= 0 || gap > MAX_TICK_GAP_MS) return;

    if (!isCfChallengeActive() && failedTimingsQueue.size > 0) {
      void drainFailedTimingsQueue(false);
    }

    const topicId = getTopicId();
    if (!topicId) {
      if (activeTopicId !== null) {
        void flush({ leavingTopic: true });
        activeTopicId = null;
        resetTopic();
      }
      return;
    }
    if (activeTopicId !== null && activeTopicId !== topicId) {
      void flush({ leavingTopic: true });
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

    let hasUnreportedPending = false;
    for (const postNum of pendingPosts.keys()) {
      if (!reportedPosts.has(postNum)) {
        hasUnreportedPending = true;
        break;
      }
    }
    const flushEvery =
      !topicHasFlushedOnce || hasUnreportedPending ? INITIAL_FLUSH_MS : FLUSH_INTERVAL_MS;
    if (now - lastFlushAt >= flushEvery && pendingPosts.size > 0 && !isCfChallengeActive()) {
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
    scope.on(document, 'scroll', notifyActivity, { passive: true, capture: true });
    scope.on(document, 'pointerdown', notifyActivity, { passive: true, capture: true });
    scope.on(document, 'keydown', notifyActivity, { passive: true, capture: true });
    scope.on(document, 'visibilitychange', () => {
      if (document.hidden) void flush();
      else {
        lastTickAt = Date.now();
        notifyActivity();
      }
    });
  }
  const triggerCfResumeFlush = () => {
    notifyActivity();
    if (failedTimingsQueue.size > 0) {
      void drainFailedTimingsQueue(true);
    }
    if (pendingPosts.size > 0) {
      void flush();
    }
    if (typeof window !== 'undefined' && (pendingPosts.size > 0 || failedTimingsQueue.size > 0)) {
      const timer = window.setTimeout(() => {
        if (failedTimingsQueue.size > 0) void drainFailedTimingsQueue(true);
        if (pendingPosts.size > 0) void flush();
      }, 500);
      scope.add(() => window.clearTimeout(timer));
    }
  };
  if (typeof window !== 'undefined') {
    scope.on(window, 'pagehide', () => {
      void flush({ leavingTopic: true });
    });
    scope.on(window, 'ld:ext-cf-cleared', triggerCfResumeFlush);
    scope.on(window, 'storage', (e: Event) => {
      const se = e as StorageEvent;
      if (se.key === CF_VERIFIED_STORAGE_KEY && se.newValue) {
        triggerCfResumeFlush();
      }
    });
  }
  scope.add(
    subscribeCfChallenge((active) => {
      if (!active) triggerCfResumeFlush();
    })
  );

  scope.add(() => {
    void flush({ leavingTopic: true });
    resetTopic();
    activeMarkCallbacks.delete(emitMarkedRead);
  });

  return { notifyActivity, flush, markPostsNow, resetTopic };
}
