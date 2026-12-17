import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type {
  LdBookmarkItem,
  LdCategory,
  LdFeedKind,
  LdTopicListItem,
  LdTopPeriod,
} from '../types/discourse';
import {
  fetchBookmarks,
  fetchTopicFeed,
  isAbortError,
  peekFeedCache,
} from '../services/discourse-api';

export interface FeedRouteState {
  feedKind: LdFeedKind;
  activeCategoryId: number | null;
  activeTagSlug?: string;
  topPeriod: LdTopPeriod;
}

export interface FeedControllerOptions {
  initial: FeedRouteState;
  /** Slug captured from the deep link (`/c/{slug}/{id}`); kept for URL building. */
  initialCategorySlug?: string;
  /** Live category map — read through a ref so the loader stays identity-stable. */
  categoryMap: Map<number, LdCategory>;
  /** Fire-and-forget error surface; the feed keeps its last good data. */
  onError: (message: string, tone?: 'error') => void;
  /** Resolves the username lazily for the bookmarks feed. */
  resolveUsername: () => Promise<string | undefined> | string | undefined;
}

export interface FeedController {
  state: FeedRouteState;
  /** Mutable mirror of `state` for callbacks that must not re-subscribe. */
  stateRef: { current: FeedRouteState };
  topics: LdTopicListItem[];
  bookmarks: LdBookmarkItem[];
  loading: boolean;
  /** True during silent SWR background revalidation while cached topics stay visible. */
  refreshing: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  categorySlug: string | undefined;
  setFeedKind: (kind: LdFeedKind) => void;
  setTopPeriod: (period: LdTopPeriod) => void;
  setCategory: (categoryId: number | null) => void;
  setTag: (slug?: string) => void;
  /** Applies every route field at once (popstate / deep links). */
  applyRoute: (next: Partial<FeedRouteState>) => void;
  reload: (opts?: { force?: boolean }) => Promise<void>;
  loadMore: () => Promise<void>;
  /** Optimistic patch after a topic has been read/created. */
  patchTopic: (topicId: number, patch: Partial<LdTopicListItem>) => void;
  /** Bookmarks feed needs one reload once the session resolves. */
  adaptForSession: (username: string | undefined) => void;
}

/**
 * Owns the topic list lifecycle: route → preloaded/SWR cache → request → abort → state.
 *
 * Hydrates synchronously from Discourse's `#data-preloaded` payload on first
 * mount (zero skeleton flash), and serves stale cached feeds immediately while
 * revalidating in the background when switching tabs or categories.
 */
export function useFeedController(options: FeedControllerOptions): FeedController {
  const { initial, initialCategorySlug, categoryMap, onError, resolveUsername } = options;

  // Lazy ref initialization: avoid calling `peekFeedCache()` on every render.
  const initialSeedRef = useRef<ReturnType<typeof peekFeedCache> | undefined>(undefined);
  if (initialSeedRef.current === undefined) {
    initialSeedRef.current = peekFeedCache(initial.feedKind, {
      categoryId: initial.activeCategoryId,
      categorySlug: initialCategorySlug || 'category',
      tagSlug: initial.activeTagSlug,
      topPeriod: initial.topPeriod,
    });
  }
  const initialSeed = initialSeedRef.current;

  const [state, setState] = useState<FeedRouteState>(initial);
  const [topics, setTopics] = useState<LdTopicListItem[]>(() => initialSeed?.value.topics ?? []);
  const [bookmarks, setBookmarks] = useState<LdBookmarkItem[]>([]);
  const [hasMore, setHasMore] = useState(() => Boolean(initialSeed?.value.moreUrl));
  const [loading, setLoading] = useState(() => !initialSeed);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef<FeedRouteState>(initial);
  stateRef.current = state;

  const categoryMapRef = useRef(categoryMap);
  categoryMapRef.current = categoryMap;

  const categorySlugRef = useRef(initialCategorySlug);
  const moreUrlRef = useRef<string | null>(initialSeed?.value.moreUrl ?? null);
  const loadingMoreRef = useRef(false);
  const errorRef = useRef<string | null>(error);
  errorRef.current = error;
  const abortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const routeEpochRef = useRef(0);
  const bookmarksLenRef = useRef(0);
  bookmarksLenRef.current = bookmarks.length;
  const resolveUsernameRef = useRef(resolveUsername);
  resolveUsernameRef.current = resolveUsername;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const skipFirstFetchRef = useRef(Boolean(initialSeed?.fresh));

  const reload = useCallback(async (opts?: { force?: boolean }) => {
    routeEpochRef.current += 1;
    abortRef.current?.abort();
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    loadingMoreRef.current = false;
    setLoadingMore(false);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const route = stateRef.current;
    const category = route.activeCategoryId
      ? categoryMapRef.current.get(route.activeCategoryId)
      : undefined;
    const feedOpts = {
      categoryId: route.activeCategoryId,
      categorySlug: category?.slug || categorySlugRef.current || 'category',
      tagSlug: route.activeTagSlug,
      topPeriod: route.topPeriod,
    };

    // Stale-While-Revalidate: paint immediately if we have a cached snapshot
    // (fresh or stale) and avoid blanking the viewport with skeletons.
    let servedStale = false;
    if (!opts?.force && route.feedKind !== 'bookmarks') {
      const peek = peekFeedCache(route.feedKind, feedOpts);
      if (peek) {
        setTopics(peek.value.topics);
        moreUrlRef.current = peek.value.moreUrl;
        setHasMore(Boolean(peek.value.moreUrl));
        setError(null);
        setLoading(false);
        if (peek.fresh) {
          setRefreshing(false);
          return;
        }
        servedStale = true;
        setRefreshing(true);
      }
    }

    if (!servedStale) {
      setLoading(true);
      setRefreshing(Boolean(opts?.force));
      setError(null);
    }

    try {
      if (route.feedKind === 'bookmarks') {
        const username = await resolveUsernameRef.current();
        if (!username) {
          if (!ctrl.signal.aborted) {
            setBookmarks([]);
            setTopics([]);
            setHasMore(false);
            moreUrlRef.current = null;
            setError('请先登录后查看书签');
          }
          return;
        }
        const list = await fetchBookmarks(username);
        if (ctrl.signal.aborted) return;
        setBookmarks(list);
        setTopics([]);
        setHasMore(false);
        moreUrlRef.current = null;
        return;
      }

      const res = await fetchTopicFeed(route.feedKind, {
        ...feedOpts,
        force: opts?.force || servedStale,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      setTopics(res.topics);
      moreUrlRef.current = res.moreUrl;
      setHasMore(Boolean(res.moreUrl));
    } catch (err) {
      if (ctrl.signal.aborted || isAbortError(err)) return;
      const msg = err instanceof Error ? err.message : '加载列表失败';
      if (servedStale) {
        onErrorRef.current(msg, 'error');
      } else {
        setError(msg);
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (skipFirstFetchRef.current) {
      skipFirstFetchRef.current = false;
      return;
    }
    void reload();
  }, [state.feedKind, state.activeCategoryId, state.activeTagSlug, state.topPeriod, reload]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
    },
    []
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onCfCleared = () => {
      if (errorRef.current) {
        void reload({ force: true });
      }
    };
    window.addEventListener('ld:ext-cf-cleared', onCfCleared);
    return () => window.removeEventListener('ld:ext-cf-cleared', onCfCleared);
  }, [reload]);

  const loadMore = useCallback(async () => {
    const nextUrl = moreUrlRef.current;
    if (!nextUrl || loadingMoreRef.current) return;
    const kind = stateRef.current.feedKind;
    const epoch = routeEpochRef.current;
    loadMoreAbortRef.current?.abort();
    const ctrl = new AbortController();
    loadMoreAbortRef.current = ctrl;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await fetchTopicFeed(kind, { moreUrl: nextUrl, signal: ctrl.signal });
      if (ctrl.signal.aborted || routeEpochRef.current !== epoch) return;
      setTopics((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const added = res.topics.filter((t) => !seen.has(t.id));
        return added.length > 0 ? [...prev, ...added] : prev;
      });
      moreUrlRef.current = res.moreUrl;
      setHasMore(Boolean(res.moreUrl));
    } catch (err) {
      if (ctrl.signal.aborted || isAbortError(err) || routeEpochRef.current !== epoch) return;
      onErrorRef.current(err instanceof Error ? err.message : '加载更多失败', 'error');
    } finally {
      if (routeEpochRef.current === epoch) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, []);

  const applyRoute = useCallback((next: Partial<FeedRouteState>) => {
    setState((prev) => ({ ...prev, ...next }));
  }, []);

  const setFeedKind = useCallback((feedKind: LdFeedKind) => {
    setState((prev) => ({
      ...prev,
      feedKind,
      ...(feedKind !== 'category' ? { activeCategoryId: null } : {}),
      ...(feedKind !== 'tag' ? { activeTagSlug: undefined } : {}),
    }));
  }, []);

  const setTopPeriod = useCallback((topPeriod: LdTopPeriod) => {
    setState((prev) => ({ ...prev, topPeriod }));
  }, []);

  const setCategory = useCallback((activeCategoryId: number | null) => {
    setState((prev) => ({
      ...prev,
      feedKind: activeCategoryId ? 'category' : 'latest',
      activeCategoryId,
      activeTagSlug: undefined,
    }));
  }, []);

  const setTag = useCallback((activeTagSlug?: string) => {
    setState((prev) => ({
      ...prev,
      feedKind: 'tag',
      activeCategoryId: null,
      activeTagSlug,
    }));
  }, []);

  const patchTopic = useCallback((topicId: number, patch: Partial<LdTopicListItem>) => {
    setTopics((prev) => prev.map((t) => (t.id === topicId ? { ...t, ...patch } : t)));
  }, []);

  const adaptForSession = useCallback(
    (username: string | undefined) => {
      if (stateRef.current.feedKind !== 'bookmarks' || !username) return;
      if (bookmarksLenRef.current > 0) return;
      void reload({ force: true });
    },
    [reload]
  );

  return {
    state,
    stateRef,
    topics,
    bookmarks,
    loading,
    refreshing,
    loadingMore,
    error,
    hasMore,
    categorySlug: categorySlugRef.current,
    setFeedKind,
    setTopPeriod,
    setCategory,
    setTag,
    applyRoute,
    reload,
    loadMore,
    patchTopic,
    adaptForSession,
  };
}
