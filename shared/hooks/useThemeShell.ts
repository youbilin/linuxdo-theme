/* ==========================================================================
   useThemeShell — Shared Headless Preact Forum Controller
   - Unifies feed loading, topic reading, routing, preloaded hydration, unread
     badges, reading history, and the 16-module FeatureHost for every Preact
     theme so each theme's `src/` stays 100% focused on its authentic UI.
   ========================================================================== */

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdTopicDetail,
  LdTopicListItem,
  LdTopPeriod,
} from '../types/discourse';
import { flushStorage, loadReadMap, markTopicRead, recordReadingHistory } from '../services/storage';
import {
  apiCreateReply,
  apiToggleReaction,
  fetchSiteCategories,
  readPreloadedCategories,
} from '../services/discourse-api';
import { filterTopicList } from '../services/filters';
import { buildFeedRouteUrl, buildTopicUrl, parseCurrentRoute } from '../router/routes';
import { useFeedController } from './useFeedController';
import { useLiveTopics } from './useLiveTopics';
import { useSettings } from './useSettings';
import { useSiteCapabilities } from './useSiteCapabilities';
import { useThemeMode } from './useThemeMode';
import { useToasts } from './useToasts';
import { useTopicPrefetch } from './useTopicPrefetch';
import { useTopicReader } from './useTopicReader';
import { useUnreadCounts } from './useUnreadCounts';
import { useChatUnread } from './useChatUnread';
import { useFeatureHost } from '../features/host';
import { getThemeRuntime } from '../theme/runtime';
import { Scope } from '../runtime/scope';
import { usePageDisguise } from '../runtime/favicon';
import { createReadTracker } from '../features/read-track';
import { enhanceDiscourseProse } from '../utils/rich-render';
import {
  groupCategoriesHierarchy,
  resolveActiveCategoryContext,
} from '../utils/categories';
import type { PostStreamGap } from '../utils/post-stream';

export interface ActiveTopicRef {
  id: number;
  slug?: string;
  postNumber?: number;
}

export interface UseThemeShellOptions {
  rootRef: { current: HTMLElement | null };
  scrollRef?: { current: HTMLElement | null };
  /** Custom document title override (e.g. Excel workbook title or Terminal disguised title). */
  customTitle?: string;
  /** Custom favicon data-URI to disguise the browser tab icon. */
  customFavicon?: string;
  /** Set true when the theme manages its own reactive `usePageDisguise(...)` call. */
  disableDefaultDisguise?: boolean;
  /** Optional disable handler override (used by MV3 extension to switch back to native without reload). */
  onDisableOverride?: () => void;
}

export function useThemeShell(options: UseThemeShellOptions) {
  const {
    rootRef,
    scrollRef,
    customTitle,
    customFavicon,
    disableDefaultDisguise = false,
    onDisableOverride,
  } = options;
  const runtime = getThemeRuntime();

  const { settings, update: updateSettings, reset: resetSettings, settingsRef } = useSettings();
  const resolvedTheme = useThemeMode(settings);
  const { toasts, pushToast } = useToasts();
  const { capabilities, user } = useSiteCapabilities();

  const initialRoute = useMemo(() => {
    const route = parseCurrentRoute();
    return {
      initial: {
        feedKind: route.feedKind,
        activeCategoryId: route.categoryId,
        activeTagSlug: route.tagSlug,
        topPeriod: route.topPeriod,
      },
      initialCategorySlug: route.categorySlug,
      initialTopic: route.topicId
        ? { id: route.topicId, postNumber: route.topicPostNumber }
        : null,
    };
  }, []);

  const [categories, setCategories] = useState<LdCategory[]>(() => readPreloadedCategories());
  const [activeTopic, setActiveTopic] = useState<ActiveTopicRef | null>(initialRoute.initialTopic);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sitesOpen, setSitesOpen] = useState(false);
  const [readMap, setReadMap] = useState(() => loadReadMap());
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const userRef = useRef<LdCurrentUser | null>(user);
  userRef.current = user;
  const activeTopicRef = useRef(activeTopic);
  activeTopicRef.current = activeTopic;
  const returnUrlRef = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchSiteCategories()
      .then((cats) => {
        if (alive && cats.length > 0) setCategories(cats);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<number, LdCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const categoryHierarchy = useMemo(() => groupCategoriesHierarchy(categories), [categories]);

  const { unreadCounts } = useUnreadCounts({
    user,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
  });
  const chatUnread = useChatUnread(user?.id);

  const feed = useFeedController({
    initial: initialRoute.initial,
    initialCategorySlug: initialRoute.initialCategorySlug,
    categoryMap,
    onError: pushToast,
    resolveUsername: () => userRef.current?.username || undefined,
  });

  const { topics, state: feedState, applyRoute, adaptForSession } = feed;
  const prefetch = useTopicPrefetch({ disabled: settings.lowMemoryMode });
  const { pendingCount, clearPending } = useLiveTopics(
    feedState.feedKind,
    feedState.activeCategoryId
  );

  useEffect(() => {
    adaptForSession(user?.username);
  }, [user?.username, adaptForSession]);

  const readTopicIds = useMemo(() => {
    const set = new Set<number>();
    for (const id of Object.keys(readMap)) {
      const n = Number(id);
      if (Number.isFinite(n) && n > 0) set.add(n);
    }
    return set;
  }, [readMap]);

  const filteredFeed = useMemo(
    () =>
      filterTopicList(topics, settings, {
        readTopicIds,
        activeCategoryId: feedState.activeCategoryId,
      }),
    [topics, settings, readTopicIds, feedState.activeCategoryId]
  );

  const reader = useTopicReader({
    topicId: activeTopic?.id ?? null,
    initialPostNumber: activeTopic?.postNumber,
    onError: (msg, tone) => pushToast(msg, tone || 'error'),
    onLoaded: (detail: LdTopicDetail) => {
      setReadMap(markTopicRead(detail.id, detail.posts_count));
      recordReadingHistory({
        topicId: detail.id,
        title: detail.title,
        slug: detail.slug,
        authorName: detail.posts[0]?.username || '',
        categoryId: detail.category_id,
      });
    },
  });

  const readerRef = useRef(reader);
  readerRef.current = reader;

  // Scroll-compensated gap expansion (for leading & middle skipped ranges)
  const expandGap = useCallback(
    async (gap: PostStreamGap, edge: 'start' | 'end' = 'start') => {
      const scroller = scrollRef?.current || null;
      const prevHeight = edge === 'end' && scroller ? scroller.scrollHeight : 0;
      const loaded = await readerRef.current.loadGap(gap.ids, edge);
      if (loaded > 0 && edge === 'end' && scroller && prevHeight > 0) {
        requestAnimationFrame(() => {
          const delta = scroller.scrollHeight - prevHeight;
          if (delta > 0) scroller.scrollTop += delta;
        });
      }
    },
    [scrollRef]
  );

  // Automatic sequential pagination when scrolling near bottom of topic stream
  useEffect(() => {
    const scroller = scrollRef?.current;
    if (!scroller || !activeTopic) return;
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const cur = readerRef.current;
        if (cur.loading || cur.loadingMore || cur.atEnd || cur.autoLoadPaused || cur.trailingCount <= 0) {
          return;
        }
        const remaining = scroller.scrollHeight - (scroller.scrollTop + scroller.clientHeight);
        if (remaining <= 320) {
          void cur.loadMore();
        }
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [scrollRef, activeTopic]);

  const handleToggleLike = useCallback(
    async (post: { id: number; liked: boolean; like_count: number; topic_id?: number }) => {
      try {
        const patch = await apiToggleReaction(post.id, capabilities.mainReactionId || 'heart', {
          currentlyLiked: post.liked,
          topicId: post.topic_id || activeTopicRef.current?.id,
        });
        if (patch) {
          reader.patchPost(post.id, patch);
        } else {
          reader.patchPost(post.id, {
            liked: !post.liked,
            like_count: Math.max(0, post.like_count + (post.liked ? -1 : 1)),
          });
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : '点赞失败', 'error');
      }
    },
    [capabilities.mainReactionId, pushToast, reader]
  );

  const handleCreateReply = useCallback(
    async (raw: string, replyToPostNumber?: number | null): Promise<boolean> => {
      const tid = activeTopicRef.current?.id;
      if (!tid || !raw.trim()) return false;
      try {
        const res = await apiCreateReply({
          topicId: tid,
          raw: raw.trim(),
          replyToPostNumber: replyToPostNumber ?? null,
        });
        if (res?.post) {
          const created = res.post;
          reader.setPosts((prev) =>
            prev.some((p) => p.id === created.id) ? prev : [...prev, created]
          );
        }
        pushToast('回复已发布', 'success');
        return true;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : '回复失败', 'error');
        return false;
      }
    },
    [pushToast, reader]
  );

  // Sync authentic disguised browser title + favicon cleanly & restore on unmount
  const effectiveTitle = disableDefaultDisguise
    ? undefined
    : customTitle || (reader.detail?.title ? `${reader.detail.title} - ${runtime.displayName}` : undefined);
  usePageDisguise(effectiveTitle, disableDefaultDisguise ? undefined : customFavicon);

  // Enhance Discourse prose (code copy, long-code folding, spoiler reveal) incrementally
  useEffect(() => {
    const root = rootRef.current;
    if (!root || reader.posts.length === 0) return;
    enhanceDiscourseProse(root, {
      autoFoldLongCode: settings.autoFoldLongCode,
      onToast: pushToast,
    });
  }, [rootRef, reader.posts, settings.autoFoldLongCode, pushToast]);

  // Accurate screen-track reading timings via Scope
  useEffect(() => {
    const scope = new Scope();
    createReadTracker({
      scope,
      getTopicId: () => activeTopicRef.current?.id ?? null,
      isEnabled: () => Boolean(settingsRef.current.syncReadTimings && userRef.current),
      scrollTarget: scrollRef?.current || window,
      getVisiblePostNumbers: () => {
        const root = rootRef.current;
        if (!root) return [];
        const vh = window.innerHeight || 800;
        const nums: number[] = [];
        root.querySelectorAll('[data-ld-part="post-block"], [data-ld-part="post-card"]').forEach((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.bottom > 40 && rect.top < vh - 20) {
            const n = Number(el.getAttribute('data-post-number') || el.getAttribute('data-ld-post-number') || 0);
            if (n > 0) nums.push(n);
          }
        });
        return nums;
      },
    });
    return () => scope.dispose();
  }, [rootRef, scrollRef, settingsRef]);

  const navigateFeed = useCallback(
    (
      kind: LdFeedKind,
      categoryId: number | null = null,
      tagSlug: string | null = null,
      topPeriod: LdTopPeriod = feedState.topPeriod
    ) => {
      setActiveTopic(null);
      setSelectedIndex(-1);
      clearPending();
      const cat = categoryId ? categoryMap.get(categoryId) || null : null;
      const url = buildFeedRouteUrl(kind, {
        categoryId,
        categorySlug: cat?.slug,
        tagSlug: tagSlug || undefined,
        topPeriod,
      });
      try {
        history.pushState({ ldFeed: true }, '', url);
      } catch {
        /* ignore */
      }
      applyRoute({
        feedKind: kind,
        activeCategoryId: categoryId,
        activeTagSlug: tagSlug || undefined,
        topPeriod,
      });
    },
    [applyRoute, categoryMap, clearPending, feedState.topPeriod]
  );

  const openTopic = useCallback(
    (topic: Pick<LdTopicListItem, 'id' | 'slug'> | { id: number; slug?: string; postNumber?: number }) => {
      if (!activeTopicRef.current) {
        returnUrlRef.current = location.pathname + location.search;
      }
      const next: ActiveTopicRef = {
        id: topic.id,
        slug: topic.slug,
        postNumber: 'postNumber' in topic ? topic.postNumber : undefined,
      };
      setActiveTopic(next);
      const url = buildTopicUrl(topic.slug, topic.id, next.postNumber);
      try {
        history.pushState({ ldTopic: topic.id }, '', url);
      } catch {
        /* ignore */
      }
    },
    []
  );

  const closeTopic = useCallback(() => {
    setActiveTopic(null);
    const backUrl = returnUrlRef.current || '/latest';
    try {
      history.pushState({ ldFeed: true }, '', backUrl);
    } catch {
      /* ignore */
    }
  }, []);

  // Browser back / forward sync
  useEffect(() => {
    const onPop = () => {
      const route = parseCurrentRoute();
      if (route.topicId) {
        setActiveTopic({ id: route.topicId, postNumber: route.topicPostNumber });
      } else {
        setActiveTopic(null);
        applyRoute({
          feedKind: route.feedKind,
          activeCategoryId: route.categoryId,
          activeTagSlug: route.tagSlug,
          topPeriod: route.topPeriod,
        });
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [applyRoute]);

  const disableTheme = useCallback(() => {
    if (onDisableOverride) {
      onDisableOverride();
      return;
    }
    updateSettings({ enabled: false });
    flushStorage();
    location.reload();
  }, [onDisableOverride, updateSettings]);

  const toggleThemeMode = useCallback(() => {
    updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
  }, [resolvedTheme, updateSettings]);

  const getThemePref = useCallback(
    <T extends string | number | boolean>(key: string, fallback: T): T => {
      const val = settings.themePrefs?.[runtime.id]?.[key];
      return val !== undefined ? (val as T) : fallback;
    },
    [settings.themePrefs, runtime.id]
  );

  const setThemePref = useCallback(
    (key: string, value: string | number | boolean) => {
      const cur = settingsRef.current.themePrefs?.[runtime.id] || {};
      updateSettings({
        themePrefs: {
          ...(settingsRef.current.themePrefs || {}),
          [runtime.id]: { ...cur, [key]: value },
        },
      });
    },
    [runtime.id, settingsRef, updateSettings]
  );

  const featureCounts = useFeatureHost(rootRef, settings, {
    onUpdateSettings: updateSettings,
    onOpenSettings: () => setSettingsOpen((v) => !v),
    onToggleNative: disableTheme,
    onJumpToPost: (n) => void reader.jumpToFloor(n),
    onToast: pushToast,
  });

  // Global Cmd/Ctrl+K search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const unreadTotal = unreadCounts.all + chatUnread;

  const categoryContext = useMemo(
    () => resolveActiveCategoryContext(feed.state.activeCategoryId, categoryHierarchy, categoryMap),
    [feed.state.activeCategoryId, categoryHierarchy, categoryMap]
  );

  return {
    runtime,
    settings,
    updateSettings,
    resetSettings,
    resolvedTheme,
    toggleThemeMode,
    getThemePref,
    setThemePref,
    toasts,
    pushToast,
    capabilities,
    user,
    categories,
    categoryMap,
    categoryHierarchy,
    categoryContext,
    unreadCounts,
    chatUnread,
    unreadTotal,
    feed,
    visibleTopics: filteredFeed.visible,
    hiddenCount: filteredFeed.hiddenCount,
    readTopicIds,
    prefetch,
    pendingCount,
    clearPending,
    activeTopic,
    reader,
    expandGap,
    navigateFeed,
    openTopic,
    closeTopic,
    handleToggleLike,
    handleCreateReply,
    settingsOpen,
    setSettingsOpen,
    searchOpen,
    setSearchOpen,
    sitesOpen,
    setSitesOpen,
    selectedIndex,
    setSelectedIndex,
    disableTheme,
    featureCounts,
  };
}
