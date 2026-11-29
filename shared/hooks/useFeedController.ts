import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type {
  LdBookmarkItem,
  LdCategory,
  LdFeedKind,
  LdTopicListItem,
  LdTopPeriod,
} from '../types/discourse';
import { fetchBookmarks, fetchTopicFeed, isAbortError } from '../services/discourse-api';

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
 * Owns the topic list lifecycle: route → request → abort → state.
 *
 * `App` used to carry ~140 lines of feed bookkeeping interleaved with overlay
 * state, and each of those setters ended up in the load effect deps. Here the
 * fetch reads live state from refs, so `reload()` is a stable callback and the
 * effect only re-runs when the route actually changes.
 */
export function useFeedController(options: FeedControllerOptions): FeedController {
  const { initial, initialCategorySlug, categoryMap, onError, resolveUsername } = options;

  const [state, setState] = useState<FeedRouteState>(initial);
  const [topics, setTopics] = useState<LdTopicListItem[]>([]);
  const [bookmarks, setBookmarks] = useState<LdBookmarkItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef<FeedRouteState>(initial);
  stateRef.current = state;

  const categoryMapRef = useRef(categoryMap);
  categoryMapRef.current = categoryMap;

  const categorySlugRef = useRef(initialCategorySlug);
  const moreUrlRef = useRef<string | null>(null);
  const loadingMoreRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const resolveUsernameRef = useRef(resolveUsername);
  resolveUsernameRef.current = resolveUsername;

  const reload = useCallback(async (opts?: { force?: boolean }) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setLoading(true);
    setError(null);

    const route = stateRef.current;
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

      const category = route.activeCategoryId
        ? categoryMapRef.current.get(route.activeCategoryId)
        : undefined;
      const res = await fetchTopicFeed(route.feedKind, {
        categoryId: route.activeCategoryId,
        categorySlug: category?.slug || categorySlugRef.current || 'category',
        tagSlug: route.activeTagSlug,
        topPeriod: route.topPeriod,
        force: opts?.force,
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      setTopics(res.topics);
      moreUrlRef.current = res.moreUrl;
      setHasMore(Boolean(res.moreUrl));
    } catch (err) {
      if (ctrl.signal.aborted || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : '加载列表失败');
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [state.feedKind, state.activeCategoryId, state.activeTagSlug, state.topPeriod, reload]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const loadMore = useCallback(async () => {
    const nextUrl = moreUrlRef.current;
    if (!nextUrl || loadingMoreRef.current) return;
    const kind = stateRef.current.feedKind;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await fetchTopicFeed(kind, { moreUrl: nextUrl });
      if (stateRef.current.feedKind !== kind) return;
      setTopics((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...res.topics.filter((t) => !seen.has(t.id))];
      });
      moreUrlRef.current = res.moreUrl;
      setHasMore(Boolean(res.moreUrl));
    } catch (err) {
      onError(err instanceof Error ? err.message : '加载更多失败', 'error');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [onError]);

  const applyRoute = useCallback((next: Partial<FeedRouteState>) => {
    setState((prev) => ({ ...prev, ...next }));
  }, []);

  const setFeedKind = useCallback((feedKind: LdFeedKind) => {
    setState((prev) => ({ ...prev, feedKind }));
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
      if (bookmarks.length > 0) return;
      void reload({ force: true });
    },
    [bookmarks.length, reload]
  );

  return {
    state,
    stateRef,
    topics,
    bookmarks,
    loading,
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
