import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { LdPostItem, LdTopicDetail } from '../types/discourse';
import { fetchTopicDetail, fetchTopicPostsByIds, isAbortError } from '../services/discourse-api';

export interface TopicReaderControllerOptions {
  topicId: number | null;
  /** Rows fetched per "load more" batch. */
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
  /** Posts still missing from `posts`, in reading order. */
  unloadedCount: number;
  /** True when every post in the stream is loaded or remaining ids are unreachable. */
  atEnd: boolean;
  /** True when remaining stream ids returned empty/failed repeatedly (ghost/deleted ids). */
  exhausted: boolean;
  reload: () => void;
  /** Appends the next batch, in stream order. */
  loadMore: () => Promise<void>;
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
}

function byPostNumber(a: LdPostItem, b: LdPostItem): number {
  return a.post_number - b.post_number;
}

/**
 * Post-window management for a topic reading surface.
 *
 * A topic has two independent numbers: `posts_count` (how many posts exist) and
 * `highest_post_number` (the floor number of the last post). Small actions,
 * whispers and deleted posts make them diverge, and Discourse's `stream` array
 * holds post **ids**, not floor numbers. Getting any of those wrong is why
 * "jump to #last" lands on a post the user never asked for, and why a
 * scaffolded reader could only scroll through the first page.
 */
export function useTopicReader(options: TopicReaderControllerOptions): TopicReaderController {
  const { topicId, batchSize = 20, onError, onLoaded } = options;

  const [detail, setDetail] = useState<LdTopicDetail | null>(null);
  const [posts, setPosts] = useState<LdPostItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const topicIdRef = useRef<number | null>(topicId);
  topicIdRef.current = topicId;
  const postsRef = useRef<LdPostItem[]>(posts);
  postsRef.current = posts;
  const detailRef = useRef<LdTopicDetail | null>(detail);
  detailRef.current = detail;
  const loadingMoreRef = useRef(false);
  const requestedIdsRef = useRef<Set<number>>(new Set());
  const emptyRoundsRef = useRef(0);
  const exhaustedRef = useRef(false);

  // Keep callbacks in refs so inline arrows in callers never restart `reload()`.
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const mergePosts = useCallback((incoming: LdPostItem[]) => {
    setPosts((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const post of incoming) map.set(post.id, post);
      return [...map.values()].sort(byPostNumber);
    });
  }, []);

  const reload = useCallback(() => {
    abortRef.current?.abort();
    loadingMoreRef.current = false;
    setLoadingMore(false);
    requestedIdsRef.current = new Set();
    emptyRoundsRef.current = 0;
    exhaustedRef.current = false;
    setExhausted(false);

    if (!topicId) {
      setDetail(null);
      setPosts([]);
      setError(null);
      setLoading(false);
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);

    void fetchTopicDetail(topicId, { signal: ctrl.signal })
      .then((next) => {
        if (ctrl.signal.aborted || topicIdRef.current !== topicId) return;
        setDetail(next);
        setPosts([...next.posts].sort(byPostNumber));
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
  }, [topicId]);

  useEffect(() => {
    reload();
    return () => abortRef.current?.abort();
  }, [reload]);

  const missingIds = useCallback((): number[] => {
    const current = detailRef.current;
    if (!current) return [];
    const loaded = new Set(postsRef.current.map((p) => p.id));
    return current.stream.filter((id) => !loaded.has(id) && !requestedIdsRef.current.has(id));
  }, []);

  const loadMore = useCallback(async () => {
    const current = detailRef.current;
    if (!current || loadingMoreRef.current || exhaustedRef.current) return;
    const ids = missingIds().slice(0, batchSize);
    if (ids.length === 0) {
      exhaustedRef.current = true;
      setExhausted(true);
      return;
    }
    for (const id of ids) requestedIdsRef.current.add(id);

    const requestTopicId = current.id;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const more = await fetchTopicPostsByIds(requestTopicId, ids, abortRef.current?.signal);
      if (topicIdRef.current !== requestTopicId) return;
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
      // Allow retrying transient errors on the next manual/scroll attempt up to 2 failures.
      for (const id of ids) requestedIdsRef.current.delete(id);
      emptyRoundsRef.current += 1;
      if (emptyRoundsRef.current >= 2) {
        exhaustedRef.current = true;
        setExhausted(true);
      }
      onErrorRef.current?.(err instanceof Error ? err.message : '加载更多回复失败', 'error');
    } finally {
      if (topicIdRef.current === requestTopicId) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [batchSize, mergePosts, missingIds]);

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
        // Land on the exact floor when present, otherwise the nearest returned post.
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
    [mergePosts]
  );

  const loadTail = useCallback(async (): Promise<number | null> => {
    const current = detailRef.current;
    if (!current || loadingMoreRef.current) return null;

    const currentPosts = postsRef.current;
    const loadedIds = new Set(currentPosts.map((p) => p.id));
    const streamComplete =
      current.stream.length > 0 && current.stream.every((id) => loadedIds.has(id));
    if (streamComplete && currentPosts.length > 0) {
      return currentPosts[currentPosts.length - 1].post_number;
    }

    // Floor numbers, not post ids: `highest_post_number` is the floor of the
    // last post and already accounts for deleted/whisper gaps.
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
      // Report the highest floor actually returned so deleted trailing floors
      // never point scrollToFloor() at a non-existent DOM node.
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
  }, [mergePosts]);

  const patchPost = useCallback((postId: number, patch: Partial<LdPostItem>) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...patch } : p)));
  }, []);

  const unloadedCount = detail ? Math.max(0, detail.stream.length - posts.length) : 0;

  return {
    detail,
    posts,
    loading,
    loadingMore,
    error,
    unloadedCount,
    atEnd: unloadedCount === 0 || exhausted,
    exhausted,
    reload,
    loadMore,
    jumpToFloor,
    loadTail,
    patchPost,
  };
}
