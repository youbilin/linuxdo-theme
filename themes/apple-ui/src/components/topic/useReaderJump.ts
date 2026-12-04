import { useCallback, useEffect, useRef } from 'preact/hooks';
import type { LdPostItem, LdTopicDetail } from '@ld-shared/types/discourse';
import {
  fetchTopicDetail,
  fetchTopicPostsByIds,
  isAbortError,
} from '@ld-shared/services/discourse-api';

export interface UseReaderJumpOptions {
  detail: LdTopicDetail | null;
  posts: LdPostItem[];
  loadingMore: boolean;
  bodyRef: { current: HTMLDivElement | null };
  scrollRef?: { current: HTMLDivElement | null };
  setPosts: (updater: (prev: LdPostItem[]) => LdPostItem[]) => void;
  setLoadingMore: (value: boolean) => void;
  setHighlightedFloor: (floor: number | null) => void;
  /**
   * Timestamp (ms) before which auto-load must not run. Jumping inserts posts
   * above the viewport, which re-triggers the near-bottom check and would drag
   * the user away from the floor they asked for.
   */
  suppressAutoLoadUntilRef: { current: number };
  /** Runs `fn` after the next paint, with a small delay for the DOM to commit. */
  later: (ms: number, fn: () => void) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/**
 * Floor navigation for a paged reading surface.
 *
 * A topic ships one page of posts at a time, so "scroll to the bottom" only
 * reaches the end of the loaded page. These helpers fetch the page that contains
 * the target floor (or the tail page) and then scroll to the post itself.
 *
 * Floors, not ids: `highest_post_number` is the last post's floor and can exceed
 * `posts_count` when posts were deleted, while `stream` holds post **ids**.
 */
export function useReaderJump(options: UseReaderJumpOptions) {
  const {
    detail,
    posts,
    loadingMore,
    bodyRef,
    scrollRef,
    setPosts,
    setLoadingMore,
    setHighlightedFloor,
    suppressAutoLoadUntilRef,
    later,
    onToast,
  } = options;

  const detailRef = useRef(detail);
  detailRef.current = detail;
  const postsRef = useRef(posts);
  postsRef.current = posts;
  const loadingMoreRef = useRef(loadingMore);
  loadingMoreRef.current = loadingMore;
  const abortRef = useRef<AbortController | null>(null);

  // Abort any in-flight jump when switching to a different topic or unmounting.
  const currentTopicId = detail?.id ?? null;
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
      jumpingRef.current = false;
    };
  }, [currentTopicId]);

  // Guards a second jump while the first page is still in flight: pressing
  // Enter twice fired two requests and tripped Cloudflare's rate limit.
  const jumpingRef = useRef(false);

  const jumpToFloor = useCallback(
    async (floorNum: number) => {
      const currentDetail = detailRef.current;
      if (!currentDetail || floorNum < 1) return;
      const existing = bodyRef.current?.querySelector<HTMLElement>(
        `[data-post-number="${floorNum}"]`
      );
      if (existing) {
        setHighlightedFloor(floorNum);
        suppressAutoLoadUntilRef.current = Date.now() + 1600;
        existing.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (jumpingRef.current) return;
      const reqTopicId = currentDetail.id;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      jumpingRef.current = true;
      setLoadingMore(true);
      suppressAutoLoadUntilRef.current = Date.now() + 2400;
      try {
        const upperBound = Math.max(
          currentDetail.highest_post_number || 0,
          currentDetail.posts_count || 0,
          currentDetail.stream?.length || 0
        );

        let around = await fetchTopicDetail(reqTopicId, {
          postNumber: floorNum,
          force: true,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted || detailRef.current?.id !== reqTopicId) return;
        if (around.posts.length === 0 && floorNum > upperBound) {
          around = await fetchTopicDetail(reqTopicId, {
            postNumber: upperBound,
            force: true,
            signal: ctrl.signal,
          });
          if (ctrl.signal.aborted || detailRef.current?.id !== reqTopicId) return;
        }

        if (around.posts.length === 0) {
          onToast(`无法定位 #${floorNum}，该楼层可能已被删除`, 'warning');
          return;
        }

        setPosts((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const p of around.posts) map.set(p.id, p);
          return Array.from(map.values()).sort((a, b) => a.post_number - b.post_number);
        });

        const landed = around.posts.reduce<number | null>((best, p) => {
          if (p.post_number === floorNum) return p.post_number;
          if (best === null) return p.post_number;
          return Math.abs(p.post_number - floorNum) < Math.abs(best - floorNum)
            ? p.post_number
            : best;
        }, null);
        setHighlightedFloor(landed ?? floorNum);
        later(140, () => {
          if (detailRef.current?.id !== reqTopicId) return;
          const el = bodyRef.current?.querySelector<HTMLElement>(
            `[data-post-number="${landed ?? floorNum}"]`
          );
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      } catch (err) {
        if (!ctrl.signal.aborted && !isAbortError(err) && detailRef.current?.id === reqTopicId) {
          onToast(err instanceof Error ? err.message : `无法跳转到 #${floorNum}`, 'error');
        }
      } finally {
        if (detailRef.current?.id === reqTopicId) {
          jumpingRef.current = false;
          setLoadingMore(false);
        }
      }
    },
    [bodyRef, setPosts, setLoadingMore, setHighlightedFloor, suppressAutoLoadUntilRef, later, onToast]
  );

  const jumpToTop = useCallback(async () => {
    if (!detailRef.current) return;
    suppressAutoLoadUntilRef.current = Date.now() + 1200;
    const hasFirst = postsRef.current.some((p) => p.post_number === 1);
    if (hasFirst && scrollRef?.current) {
      setHighlightedFloor(null);
      scrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    await jumpToFloor(1);
  }, [jumpToFloor, scrollRef, setHighlightedFloor, suppressAutoLoadUntilRef]);

  const jumpToBottom = useCallback(async () => {
    const currentDetail = detailRef.current;
    if (!currentDetail) return;
    const currentPosts = postsRef.current;

    const lastLiveFloor =
      currentPosts.length > 0 ? currentPosts[currentPosts.length - 1].post_number : 1;
    const lastFloor = Math.max(
      1,
      currentDetail.highest_post_number || 0,
      currentDetail.posts_count || 0,
      lastLiveFloor
    );

    const loadedIds = new Set(currentPosts.map((p) => p.id));
    const streamFullyLoaded =
      currentDetail.stream.length > 0 && currentDetail.stream.every((id) => loadedIds.has(id));
    const lastFloorLoaded = currentPosts.some((p) => p.post_number >= lastFloor);

    if (lastFloorLoaded || streamFullyLoaded) {
      const targetFloor = lastFloorLoaded ? lastFloor : lastLiveFloor;
      const el = bodyRef.current?.querySelector<HTMLElement>(
        `[data-post-number="${targetFloor}"]`
      );
      suppressAutoLoadUntilRef.current = Date.now() + 1600;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedFloor(targetFloor);
      return;
    }

    if (jumpingRef.current || loadingMoreRef.current) return;
    const reqTopicId = currentDetail.id;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    jumpingRef.current = true;
    setLoadingMore(true);
    suppressAutoLoadUntilRef.current = Date.now() + 2400;
    try {
      const tail = await fetchTopicDetail(reqTopicId, {
        postNumber: lastFloor,
        force: true,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted || detailRef.current?.id !== reqTopicId) return;
      if (tail.posts.length === 0) {
        onToast('末尾楼层加载失败，请稍后重试', 'error');
        return;
      }
      setPosts((prev) => {
        const map = new Map(prev.map((p) => [p.id, p]));
        for (const p of tail.posts) map.set(p.id, p);
        return Array.from(map.values()).sort((a, b) => a.post_number - b.post_number);
      });
      const landed = tail.posts.reduce((max, p) => Math.max(max, p.post_number), 1);
      setHighlightedFloor(landed);
      suppressAutoLoadUntilRef.current = Date.now() + 2200;
      later(140, () => {
        if (detailRef.current?.id !== reqTopicId) return;
        const el = bodyRef.current?.querySelector<HTMLElement>(
          `[data-post-number="${landed}"]`
        );
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    } catch (err) {
      if (!ctrl.signal.aborted && !isAbortError(err) && detailRef.current?.id === reqTopicId) {
        onToast(err instanceof Error ? err.message : '加载末尾失败', 'error');
      }
    } finally {
      if (detailRef.current?.id === reqTopicId) {
        jumpingRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [bodyRef, setPosts, setLoadingMore, setHighlightedFloor, suppressAutoLoadUntilRef, later, onToast]);

  return { jumpToFloor, jumpToTop, jumpToBottom };
}

export interface UseReaderPagingOptions {
  detail: LdTopicDetail | null;
  unloadedIds: number[];
  loadingMore: boolean;
  setPosts: (updater: (prev: LdPostItem[]) => LdPostItem[]) => void;
  setLoadingMore: (value: boolean) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

/** Appends the next page of posts by id. */
export function useReaderPaging(options: UseReaderPagingOptions) {
  const { detail, unloadedIds, loadingMore, setPosts, setLoadingMore, onToast } = options;

  /**
   * Ids the server refused to return, and consecutive empty responses.
   *
   * A topic whose `stream` contains ids that no longer resolve (deleted posts,
   * ghost ids from a merged thread) will answer 200 with fewer posts than asked
   * for — or none at all. Without bookkeeping, `unloadedIds` still contained
   * those ids after every load, `nearBottom` stayed true, and the sheet
   * re-requested the same page on every scroll frame: an endless spinner over a
   * thread that can never finish loading.
   *
   * Once an id has been requested it is remembered; after a couple of empty
   * rounds the auto-extend stops and the tail switcher takes over.
   */
  const detailRef = useRef(detail);
  detailRef.current = detail;
  const unloadedIdsRef = useRef(unloadedIds);
  unloadedIdsRef.current = unloadedIds;
  const loadingMoreRef = useRef(loadingMore);
  loadingMoreRef.current = loadingMore;
  const abortRef = useRef<AbortController | null>(null);

  const requestedIdsRef = useRef<Set<number>>(new Set());
  const emptyRoundsRef = useRef(0);
  const exhaustedRef = useRef(false);

  // A different topic starts with a clean slate and aborts any stale page load.
  const topicId = detail?.id ?? null;
  const lastTopicRef = useRef<number | null>(null);
  if (topicId !== lastTopicRef.current) {
    lastTopicRef.current = topicId;
    requestedIdsRef.current = new Set();
    emptyRoundsRef.current = 0;
    exhaustedRef.current = false;
  }

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [topicId]);

  const loadNextPage = useCallback(async () => {
    const currentDetail = detailRef.current;
    if (!currentDetail || loadingMoreRef.current || exhaustedRef.current) return;

    const remaining = unloadedIdsRef.current;
    if (remaining.length === 0) {
      exhaustedRef.current = true;
      return;
    }

    const pending = remaining.filter((id) => !requestedIdsRef.current.has(id)).slice(0, 20);
    if (pending.length === 0) {
      exhaustedRef.current = true;
      return;
    }
    for (const id of pending) requestedIdsRef.current.add(id);

    const reqTopicId = currentDetail.id;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoadingMore(true);
    try {
      const more = await fetchTopicPostsByIds(reqTopicId, pending, ctrl.signal);
      if (ctrl.signal.aborted || detailRef.current?.id !== reqTopicId) return;

      if (more.length === 0) {
        emptyRoundsRef.current += 1;
        if (emptyRoundsRef.current >= 2) {
          exhaustedRef.current = true;
          onToast('部分楼层已不可用，已停止自动续载', 'warning');
        }
        return;
      }

      emptyRoundsRef.current = 0;
      setPosts((prev) => {
        const map = new Map(prev.map((p) => [p.id, p]));
        for (const post of more) map.set(post.id, post);
        return Array.from(map.values()).sort((a, b) => a.post_number - b.post_number);
      });
    } catch (err) {
      if (ctrl.signal.aborted || isAbortError(err) || detailRef.current?.id !== reqTopicId) return;
      emptyRoundsRef.current += 1;
      if (emptyRoundsRef.current >= 2) exhaustedRef.current = true;
      onToast(err instanceof Error ? err.message : '加载更多回复失败', 'error');
    } finally {
      if (detailRef.current?.id === reqTopicId) setLoadingMore(false);
    }
  }, [setPosts, setLoadingMore, onToast]);

  return { loadNextPage, exhausted: exhaustedRef.current };
}
