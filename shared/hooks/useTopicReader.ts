import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LdPostItem, LdTopicDetail } from '../types/discourse';
import {
  fetchTopicDetail,
  fetchTopicPostsByIds,
  isAbortError,
  isRateLimitOrChallengeError,
} from '../services/discourse-api';
import {
  analyzePostStream,
  collectTailGhostIds,
  sliceGapBatch,
  type PostStreamGap,
} from '../utils/post-stream';

export interface TopicReaderControllerOptions {
  topicId: number | null;
  /** Optional initial floor to load directly (reuses prefetched cache when available). */
  initialPostNumber?: number;
  /** Rows fetched per "load more" / gap batch. */
  batchSize?: number;
  onError?: (message: string, tone?: 'error' | 'warning') => void;
  /** Fires once per topic after the first page lands. */
  onLoaded?: (detail: LdTopicDetail) => void;
}

export interface TopicReaderController {
  detail: LdTopicDetail | null;
  posts: LdPostItem[];
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  /** Reachable posts still unloaded strictly AFTER the last loaded post. */
  trailingCount: number;
  /** Reachable posts omitted in leading or middle gaps (on-demand only, never auto-loaded). */
  skippedCount: number;
  /** Total reachable unloaded posts across leading, middle, and trailing ranges. */
  totalUnloadedCount: number;
  /** Alias of `trailingCount` for backwards compatibility with tail paging UIs. */
  unloadedCount: number;
  /** Leading gap before the first loaded post (e.g. deep-linked past #1). */
  leadingGap: PostStreamGap | null;
  /** Internal skipped gaps keyed by the `post.id` immediately following each gap. */
  gapsBeforePostId: Map<number, PostStreamGap>;
  /** Highest floor number currently loaded (0 when empty). */
  lastLoadedFloor: number;
  /** True when at least one post is loaded and no reachable posts remain after the tail. */
  atBottom: boolean;
  /** True when the end of the topic stream is loaded or remaining tail IDs are unreachable. */
  atEnd: boolean;
  /** True when remaining tail stream IDs returned empty repeatedly (ghost/deleted IDs). */
  exhausted: boolean;
  /** True after a transient error/429; pauses scroll auto-load until manual retry. */
  autoLoadPaused: boolean;
  reload: () => void;
  /** Appends the next trailing batch strictly after the last loaded post. */
  loadMore: (opts?: { manual?: boolean }) => Promise<void>;
  /** Explicitly loads one batch from a skipped leading/middle gap on user click. */
  loadGap: (gapIds: readonly number[], edge?: 'start' | 'end') => Promise<number>;
  /**
   * Jumps to a floor. Loads the page containing it first when it is outside the
   * loaded window, so the caller can rely on the post being present afterwards.
   */
  jumpToFloor: (floorNumber: number) => Promise<LdPostItem | null>;
  /**
   * Loads the tail of the topic and returns the last post number, so "scroll to
   * bottom" means the real end of the thread, not the end of what happens to be
   * loaded. `stream` only holds post **ids**, so the tail page is fetched by
   * floor number.
   */
  loadTail: () => Promise<number | null>;
  patchPost: (postId: number, patch: Partial<LdPostItem>) => void;
  /** Trims earlier loaded posts (keeping OP #1 + tail) to reclaim DOM memory. */
  trimEarlierPosts: (keepTail?: number) => void;
  setDetail: (updater: (prev: LdTopicDetail | null) => LdTopicDetail | null) => void;
  setPosts: (updater: (prev: LdPostItem[]) => LdPostItem[]) => void;
}

function byPostNumber(a: LdPostItem, b: LdPostItem): number {
  return a.post_number - b.post_number;
}

/**
 * Post-window management for a topic reading surface.
 *
 * Uses `analyzePostStream` to separate skipped leading/middle gaps from true
 * trailing posts so jumping to the bottom (or deep-linking to #250) never
 * auto-loads earlier skipped floors in the background or triggers Cloudflare
 * rate limits.
 */
export function useTopicReader(options: TopicReaderControllerOptions): TopicReaderController {
  const { topicId, initialPostNumber, batchSize = 20, onError, onLoaded } = options;

  const [detail, setDetail] = useState<LdTopicDetail | null>(null);
  const [posts, setPosts] = useState<LdPostItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [autoLoadPaused, setAutoLoadPaused] = useState(false);
  const [unreachableVersion, setUnreachableVersion] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const topicIdRef = useRef<number | null>(topicId);
  topicIdRef.current = topicId;
  const initialFloorRef = useRef<number | undefined>(initialPostNumber);
  initialFloorRef.current = initialPostNumber;
  const postsRef = useRef<LdPostItem[]>(posts);
  postsRef.current = posts;
  const detailRef = useRef<LdTopicDetail | null>(detail);
  detailRef.current = detail;
  const loadingMoreRef = useRef(false);
  const unreachableIdsRef = useRef<Set<number>>(new Set());
  const emptyRoundsRef = useRef(0);
  const exhaustedRef = useRef(false);
  const autoLoadPausedRef = useRef(false);

  // Keep callbacks in refs so inline arrows in callers never restart `reload()`.
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const markUnreachable = useCallback((ids: readonly number[]) => {
    let changed = false;
    for (const id of ids) {
      if (!unreachableIdsRef.current.has(id)) {
        unreachableIdsRef.current.add(id);
        changed = true;
      }
    }
    if (changed) setUnreachableVersion((v) => v + 1);
  }, []);

  const mergePosts = useCallback((incoming: LdPostItem[]) => {
    setPosts((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const post of incoming) map.set(post.id, post);
      return [...map.values()].sort(byPostNumber);
    });
  }, []);

  const streamLayout = useMemo(
    () =>
      analyzePostStream(detail?.stream || [], posts, {
        unreachableIds: unreachableIdsRef.current,
      }),
    [detail?.stream, posts, unreachableVersion]
  );
  const streamLayoutRef = useRef(streamLayout);
  streamLayoutRef.current = streamLayout;

  const reload = useCallback(() => {
    abortRef.current?.abort();
    loadingMoreRef.current = false;
    setLoadingMore(false);
    unreachableIdsRef.current = new Set();
    setUnreachableVersion((v) => v + 1);
    emptyRoundsRef.current = 0;
    exhaustedRef.current = false;
    setExhausted(false);
    autoLoadPausedRef.current = false;
    setAutoLoadPaused(false);

    if (!topicId) {
      setDetail(null);
      setPosts([]);
      setError(null);
      setLoading(false);
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    // Clear previous topic immediately when switching topics so stale posts never flash.
    if (detailRef.current && detailRef.current.id !== topicId) {
      setDetail(null);
      setPosts([]);
    }
    setLoading(true);
    setError(null);

    const reqPostNum =
      initialFloorRef.current && initialFloorRef.current > 1 ? initialFloorRef.current : undefined;

    void fetchTopicDetail(topicId, { postNumber: reqPostNum, signal: ctrl.signal })
      .then((next) => {
        if (ctrl.signal.aborted || topicIdRef.current !== topicId) return;
        const sorted = [...next.posts].sort(byPostNumber);
        if (reqPostNum && next.highest_post_number > 0 && reqPostNum >= next.highest_post_number) {
          const ghosts = collectTailGhostIds(next.stream, sorted, reqPostNum, next.highest_post_number);
          if (ghosts.length > 0) markUnreachable(ghosts);
        }
        setDetail(next);
        setPosts(sorted);
        onLoadedRef.current?.(next);
      })
      .catch((err) => {
        if (ctrl.signal.aborted || isAbortError(err) || topicIdRef.current !== topicId) return;
        const message = err instanceof Error ? err.message : '加载话题失败';
        setError(message);
        onErrorRef.current?.(message, 'error');
      })
      .finally(() => {
        if (!ctrl.signal.aborted && topicIdRef.current === topicId) setLoading(false);
      });
  }, [topicId, markUnreachable]);

  useEffect(() => {
    reload();
    return () => abortRef.current?.abort();
  }, [reload]);

  const loadMore = useCallback(
    async (opts?: { manual?: boolean }) => {
      const current = detailRef.current;
      if (!current || loadingMoreRef.current || exhaustedRef.current) return;
      if (opts?.manual) {
        autoLoadPausedRef.current = false;
        setAutoLoadPaused(false);
      } else if (autoLoadPausedRef.current) {
        return;
      }

      const ids = streamLayoutRef.current.trailingIds.slice(0, batchSize);
      if (ids.length === 0) return;

      const requestTopicId = current.id;
      loadingMoreRef.current = true;
      setLoadingMore(true);
      try {
        const more = await fetchTopicPostsByIds(requestTopicId, ids, abortRef.current?.signal);
        if (topicIdRef.current !== requestTopicId) return;

        const returnedIds = new Set(more.map((p) => p.id));
        const missingFromBatch = ids.filter((id) => !returnedIds.has(id));
        if (missingFromBatch.length > 0) markUnreachable(missingFromBatch);

        if (more.length === 0) {
          emptyRoundsRef.current += 1;
          if (emptyRoundsRef.current >= 2) {
            exhaustedRef.current = true;
            setExhausted(true);
            onErrorRef.current?.('部分楼层已不可用，已停止自动续载', 'warning');
          }
          return;
        }
        emptyRoundsRef.current = 0;
        mergePosts(more);
      } catch (err) {
        if (isAbortError(err) || topicIdRef.current !== requestTopicId) return;
        // Pause scroll auto-load on ANY error (especially 429 / Cloudflare) so
        // scrolling never loops into rate limits; user can click to retry manually.
        autoLoadPausedRef.current = true;
        setAutoLoadPaused(true);
        if (!isRateLimitOrChallengeError(err)) {
          emptyRoundsRef.current += 1;
          if (emptyRoundsRef.current >= 3) {
            exhaustedRef.current = true;
            setExhausted(true);
          }
        }
        onErrorRef.current?.(err instanceof Error ? err.message : '加载更多回复失败', 'error');
      } finally {
        if (topicIdRef.current === requestTopicId) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [batchSize, markUnreachable, mergePosts]
  );

  const loadGap = useCallback(
    async (gapIds: readonly number[], edge: 'start' | 'end' = 'end'): Promise<number> => {
      const current = detailRef.current;
      if (!current || loadingMoreRef.current) return 0;
      const batch = sliceGapBatch(gapIds, batchSize, edge);
      if (batch.length === 0) return 0;

      const requestTopicId = current.id;
      loadingMoreRef.current = true;
      setLoadingMore(true);
      try {
        const more = await fetchTopicPostsByIds(requestTopicId, batch, abortRef.current?.signal);
        if (topicIdRef.current !== requestTopicId) return 0;
        const returnedIds = new Set(more.map((p) => p.id));
        const missingFromBatch = batch.filter((id) => !returnedIds.has(id));
        if (missingFromBatch.length > 0) markUnreachable(missingFromBatch);
        if (more.length > 0) mergePosts(more);
        else onErrorRef.current?.('该区间的楼层可能已被删除', 'warning');
        return more.length;
      } catch (err) {
        if (!isAbortError(err) && topicIdRef.current === requestTopicId) {
          onErrorRef.current?.(err instanceof Error ? err.message : '加载跳过楼层失败', 'error');
        }
        return 0;
      } finally {
        if (topicIdRef.current === requestTopicId) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [batchSize, markUnreachable, mergePosts]
  );

  const jumpToFloor = useCallback(
    async (floorNumber: number): Promise<LdPostItem | null> => {
      const current = detailRef.current;
      if (!current || !Number.isFinite(floorNumber) || floorNumber < 1) return null;

      const loaded = postsRef.current.find((p) => p.post_number === floorNumber);
      if (loaded) return loaded;
      if (loadingMoreRef.current) return null;

      const requestTopicId = current.id;
      loadingMoreRef.current = true;
      setLoadingMore(true);
      try {
        const upperBound = Math.max(
          current.highest_post_number || 0,
          current.posts_count || 0,
          current.stream.length || 0
        );
        let page = await fetchTopicDetail(requestTopicId, {
          postNumber: floorNumber,
          force: true,
          signal: abortRef.current?.signal,
        });
        if (topicIdRef.current !== requestTopicId) return null;
        if (page.posts.length === 0 && upperBound > 0 && floorNumber > upperBound) {
          page = await fetchTopicDetail(requestTopicId, {
            postNumber: upperBound,
            force: true,
            signal: abortRef.current?.signal,
          });
          if (topicIdRef.current !== requestTopicId) return null;
        }
        if (page.posts.length === 0) {
          onErrorRef.current?.(`无法定位 #${floorNumber}，该楼层可能已被删除`, 'warning');
          return null;
        }
        const nextStream = page.stream.length >= current.stream.length ? page.stream : current.stream;
        const nextHighest = Math.max(current.highest_post_number, page.highest_post_number);
        if (floorNumber >= nextHighest) {
          const ghosts = collectTailGhostIds(nextStream, page.posts, floorNumber, nextHighest);
          if (ghosts.length > 0) markUnreachable(ghosts);
        }
        setDetail((prev) =>
          prev && prev.id === page.id
            ? {
                ...prev,
                posts_count: Math.max(prev.posts_count, page.posts_count),
                highest_post_number: Math.max(prev.highest_post_number, page.highest_post_number),
                stream: page.stream.length >= prev.stream.length ? page.stream : prev.stream,
              }
            : prev
        );
        mergePosts(page.posts);
        const hit = page.posts.reduce<LdPostItem | null>((best, p) => {
          if (p.post_number === floorNumber) return p;
          if (!best) return p;
          return Math.abs(p.post_number - floorNumber) < Math.abs(best.post_number - floorNumber)
            ? p
            : best;
        }, null);
        return hit;
      } catch (err) {
        if (!isAbortError(err) && topicIdRef.current === requestTopicId) {
          onErrorRef.current?.(
            err instanceof Error ? err.message : `无法跳转到 #${floorNumber}`,
            'error'
          );
        }
        return null;
      } finally {
        if (topicIdRef.current === requestTopicId) {
          loadingMoreRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [markUnreachable, mergePosts]
  );

  const loadTail = useCallback(async (): Promise<number | null> => {
    const current = detailRef.current;
    if (!current || loadingMoreRef.current) return null;

    const currentPosts = postsRef.current;
    if (streamLayoutRef.current.atBottom && currentPosts.length > 0) {
      return currentPosts[currentPosts.length - 1].post_number;
    }

    const lastFloor = Math.max(
      1,
      current.highest_post_number || 0,
      current.posts_count || 0,
      currentPosts.length > 0 ? currentPosts[currentPosts.length - 1].post_number : 0
    );

    const requestTopicId = current.id;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const tail = await fetchTopicDetail(requestTopicId, {
        postNumber: lastFloor,
        force: true,
        signal: abortRef.current?.signal,
      });
      if (topicIdRef.current !== requestTopicId) return null;
      if (tail.posts.length === 0) {
        onErrorRef.current?.('末尾楼层加载失败，请稍后重试', 'error');
        return null;
      }
      const nextStream = tail.stream.length >= current.stream.length ? tail.stream : current.stream;
      const nextHighest = Math.max(current.highest_post_number, tail.highest_post_number);
      const ghosts = collectTailGhostIds(nextStream, tail.posts, lastFloor, nextHighest);
      if (ghosts.length > 0) markUnreachable(ghosts);

      setDetail((prev) =>
        prev && prev.id === tail.id
          ? {
              ...prev,
              posts_count: Math.max(prev.posts_count, tail.posts_count),
              highest_post_number: Math.max(prev.highest_post_number, tail.highest_post_number),
              stream: tail.stream.length >= prev.stream.length ? tail.stream : prev.stream,
            }
          : prev
      );
      mergePosts(tail.posts);
      return tail.posts.reduce((max, p) => Math.max(max, p.post_number), 0) || lastFloor;
    } catch (err) {
      if (!isAbortError(err) && topicIdRef.current === requestTopicId) {
        onErrorRef.current?.(err instanceof Error ? err.message : '加载末尾失败', 'error');
      }
      return null;
    } finally {
      if (topicIdRef.current === requestTopicId) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [markUnreachable, mergePosts]);

  const patchPost = useCallback((postId: number, patch: Partial<LdPostItem>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...patch } : p)));
  }, []);

  const trimEarlierPosts = useCallback((keepTail = 40) => {
    setPosts((prev) => {
      if (prev.length <= keepTail + 10) return prev;
      const op = prev.find((p) => p.post_number === 1);
      const tail = prev.slice(-keepTail);
      const kept = op && !tail.some((p) => p.id === op.id) ? [op, ...tail] : tail;
      const keptIds = new Set(kept.map((p) => p.id));
      let unmarked = false;
      for (const p of prev) {
        if (!keptIds.has(p.id) && unreachableIdsRef.current.delete(p.id)) unmarked = true;
      }
      if (unmarked) setUnreachableVersion((v) => v + 1);
      return kept;
    });
  }, []);

  const trailingCount = streamLayout.trailingIds.length;

  return {
    detail,
    posts,
    loading,
    loadingMore,
    error,
    trailingCount,
    skippedCount: streamLayout.skippedCount,
    totalUnloadedCount: streamLayout.totalUnloadedCount,
    unloadedCount: trailingCount,
    leadingGap: streamLayout.leadingGap,
    gapsBeforePostId: streamLayout.gapsBeforePostId,
    lastLoadedFloor: streamLayout.lastLoadedFloor,
    atBottom: streamLayout.atBottom,
    atEnd: streamLayout.atBottom || exhausted,
    exhausted,
    autoLoadPaused,
    reload,
    loadMore,
    loadGap,
    jumpToFloor,
    loadTail,
    patchPost,
    trimEarlierPosts,
    setDetail,
    setPosts,
  };
}
