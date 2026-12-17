import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCommunityPage,
  LdCurrentUser,
  LdFeedKind,
  LdSettings,
  LdTopicDetail,
  LdTopPeriod,
  ReadingHistoryItem,
} from '@ld-shared/types/discourse';
import {
  clearReadingHistory,
  flushStorage,
  loadReadingHistory,
  loadReadMap,
  loadSettings,
  markTopicRead,
  recordReadingHistory,
  saveSettings,
} from '@ld-shared/services/storage';
import { fetchSiteCategories, readPreloadedCategories } from '@ld-shared/services/discourse-api';
import {
  buildCommunityPageUrl,
  buildFeedRouteUrl,
  buildTopicUrl,
  parseCurrentRoute,
} from '@ld-shared/router/routes';
import { filterTopicList } from '@ld-shared/services/filters';
import { useSiteCapabilities } from '@ld-shared/hooks/useSiteCapabilities';
import { useUnreadCounts } from '@ld-shared/hooks/useUnreadCounts';
import { getDimensionAttributes } from '@ld-shared/theme/dimensions';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { useFeatureHost } from '@ld-shared/features/host';
import { CommunityPageView } from '@ld-shared/ui/CommunityPageView';
import { SiteLauncher } from '@ld-shared/ui/SiteLauncher';
import { TopBar } from './components/TopBar';
import { FeedView } from './components/FeedView';
import { TopicSheet, type TopicSheetReaderBridge } from './components/TopicSheet';
import { ComposerModal } from './components/ComposerModal';
import { Spotlight } from './components/Spotlight';
import { InboxSheet, type InboxTab } from './components/InboxSheet';
import { ChatSheet } from './components/ChatSheet';
import { EcosystemSheet, type EcosystemTab } from './components/EcosystemSheet';
import { ProfileSheet } from './components/ProfileSheet';
import { SettingsModal } from './components/SettingsModal';
import { Lightbox } from './components/Lightbox';
import { ToastStack } from './components/Toast';
import { useToasts } from '@ld-shared/hooks/useToasts';
import { useThemeMode } from '@ld-shared/hooks/useThemeMode';
import { applyPostsMarkedRead, computeTopicReadPatch } from '@ld-shared/features/read-track';
import { useAutoReader } from '@ld-shared/hooks/useAutoReader';
import { AutoReadDock } from '@ld-shared/ui/AutoReadDock';
import { useFeedController } from '@ld-shared/hooks/useFeedController';
import { useKeyboardCascade } from '@ld-shared/hooks/useKeyboardCascade';
import { syncChatUnreadCount, useChatUnread } from '@ld-shared/hooks/useChatUnread';
import { useDocumentChrome } from '@ld-shared/hooks/useDocumentChrome';
import { useLiveTopics } from '@ld-shared/hooks/useLiveTopics';

interface OverlayState {
  spotlight: boolean;
  composer: { open: boolean; recipient: string | null };
  inbox: { open: boolean; tab: InboxTab };
  chat: { open: boolean; username: string | null; channelId: number | null };
  ecosystem: { open: boolean; tab: EcosystemTab; transferTo: string | null };
}

export function App() {
  const runtime = getThemeRuntime();
  const initialRoute = useMemo(() => parseCurrentRoute(), []);
  const baseTitleRef = useRef(document.title || runtime.brand.name);

  const [settings, setSettings] = useState<LdSettings>(() => loadSettings());
  const resolvedTheme = useThemeMode(settings);
  const { toasts, pushToast } = useToasts();

  // Core Discourse session & taxonomy (hydrated synchronously from #data-preloaded)
  const { user } = useSiteCapabilities();
  const [categories, setCategories] = useState<LdCategory[]>(() => readPreloadedCategories());

  // Read tracking & history
  const [readMap, setReadMap] = useState(() => loadReadMap());
  const [history, setHistory] = useState<ReadingHistoryItem[]>(() => loadReadingHistory());

  // Topic & overlays
  const [activeTopic, setActiveTopic] = useState<{ id: number; postNumber?: number } | null>(() =>
    initialRoute.topicId
      ? { id: initialRoute.topicId, postNumber: initialRoute.topicPostNumber }
      : null
  );
  const [spotlightQuery, setSpotlightQuery] = useState(initialRoute.searchQuery || '');
  const [overlays, setOverlays] = useState<OverlayState>(() => ({
    spotlight: Boolean(initialRoute.searchQuery),
    composer: { open: false, recipient: null },
    inbox: { open: initialRoute.inboxOpen, tab: initialRoute.inboxTab },
    chat: { open: initialRoute.chatOpen, username: null, channelId: initialRoute.chatChannelId ?? null },
    ecosystem: { open: false, tab: 'credit', transferTo: null },
  }));
  const [sitesOpen, setSitesOpen] = useState(false);
  const [sitesAnchor, setSitesAnchor] = useState<{ top: number; right: number } | null>(null);
  const [communityPage, setCommunityPage] = useState<LdCommunityPage | null>(
    initialRoute.communityPage
  );
  const communityPageRef = useRef<LdCommunityPage | null>(communityPage);
  communityPageRef.current = communityPage;
  const [profileUsername, setProfileUsername] = useState<string | null>(initialRoute.profileUsername);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [focusReader, setFocusReader] = useState(false);
  const [temporarilyShowHidden, setTemporarilyShowHidden] = useState(false);

  const feedScrollRef = useRef<HTMLDivElement>(null);
  const scrollMemoryRef = useRef<Map<string, number>>(new Map());
  const returnUrlRef = useRef<string | null>(null);

  const userRef = useRef<LdCurrentUser | null>(user);
  userRef.current = user;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const resolvedThemeRef = useRef(resolvedTheme);
  resolvedThemeRef.current = resolvedTheme;
  const activeTopicRef = useRef(activeTopic);
  activeTopicRef.current = activeTopic;

  const updateSettings = useCallback((patch: Partial<LdSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // ── Taxonomy fallback (only fetches if #data-preloaded had no categories) ─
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
    const m = new Map<number, LdCategory>();
    for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  const { unreadCounts, clearNotificationsUnread, decrementOne } = useUnreadCounts({
    user,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
  });

  const chatUnreadCount = useChatUnread(user?.id);

  // ── Feed ──────────────────────────────────────────────────────────────────
  const {
    state: feedState,
    stateRef: feedStateRef,
    topics,
    bookmarks,
    loading,
    refreshing,
    loadingMore,
    error,
    hasMore,
    setFeedKind,
    setTopPeriod,
    setCategory,
    setTag,
    applyRoute,
    reload,
    loadMore,
    patchTopic,
    adaptForSession,
  } = useFeedController({
    initial: {
      feedKind: initialRoute.feedKind,
      activeCategoryId: initialRoute.categoryId,
      activeTagSlug: initialRoute.tagSlug,
      topPeriod: initialRoute.topPeriod,
    },
    initialCategorySlug: initialRoute.categorySlug,
    categoryMap,
    onError: pushToast,
    resolveUsername: () => userRef.current?.username || undefined,
  });

  useEffect(() => {
    adaptForSession(user?.username);
  }, [user?.username, adaptForSession]);

  const { feedKind, activeCategoryId, activeTagSlug, topPeriod } = feedState;
  const topicsRef = useRef(topics);
  topicsRef.current = topics;
  const { pendingCount: pendingNewCount, clearPending: clearPendingNew } = useLiveTopics(
    feedKind,
    activeCategoryId
  );

  // URL synchronisation
  const pushUrl = useCallback((url: string) => {
    try {
      if (location.pathname + location.search !== url) {
        window.history.pushState({ ldTheme: true }, '', url);
      }
    } catch {
      // history is best-effort; the SPA state is authoritative
    }
  }, []);

  const updateFeedUrl = useCallback(() => {
    const state = feedStateRef.current;
    const cat = state.activeCategoryId ? categoryMap.get(state.activeCategoryId) : undefined;
    pushUrl(
      buildFeedRouteUrl(state.feedKind, {
        categoryId: state.activeCategoryId,
        categorySlug: cat?.slug,
        tagSlug: state.activeTagSlug,
        topPeriod: state.topPeriod,
      })
    );
  }, [categoryMap, feedStateRef, pushUrl]);

  const feedScrollKey = (s: {
    feedKind: LdFeedKind;
    activeCategoryId: number | null;
    activeTagSlug?: string;
    topPeriod: LdTopPeriod;
  }) => `${s.feedKind}:${s.activeCategoryId ?? ''}:${s.activeTagSlug ?? ''}:${s.topPeriod}`;

  const navigateFeed = useCallback(
    (kind: LdFeedKind, catId: number | null = null, tagSlug?: string, period?: LdTopPeriod) => {
      if (feedScrollRef.current) {
        const mem = scrollMemoryRef.current;
        const prevKey = feedScrollKey(feedStateRef.current);
        mem.delete(prevKey);
        mem.set(prevKey, feedScrollRef.current.scrollTop);
        if (mem.size > 32) {
          const oldest = mem.keys().next().value;
          if (oldest !== undefined) mem.delete(oldest);
        }
      }
      const nextPeriod = period || feedStateRef.current.topPeriod;
      if (period) setTopPeriod(period);
      if (tagSlug !== undefined) {
        setTag(tagSlug);
      } else if (catId !== null) {
        setCategory(catId);
      } else {
        setCategory(null);
        setFeedKind(kind);
      }
      setCommunityPage(null);
      setActiveTopic(null);
      setOverlays((prev) => ({ ...prev, spotlight: false }));
      returnUrlRef.current = null;
      setSelectedIndex(-1);

      const nextKey = feedScrollKey({
        feedKind: tagSlug !== undefined ? 'tag' : catId !== null ? 'category' : kind,
        activeCategoryId: tagSlug !== undefined ? null : catId,
        activeTagSlug: tagSlug,
        topPeriod: nextPeriod,
      });
      const savedTop = scrollMemoryRef.current.get(nextKey) ?? 0;
      requestAnimationFrame(() => {
        if (feedScrollRef.current) feedScrollRef.current.scrollTop = savedTop;
      });

      const cat = catId ? categoryMap.get(catId) : undefined;
      pushUrl(
        buildFeedRouteUrl(kind, {
          categoryId: catId,
          categorySlug: cat?.slug,
          tagSlug,
          topPeriod: nextPeriod,
        })
      );
    },
    [categoryMap, feedStateRef, pushUrl, setCategory, setFeedKind, setTag, setTopPeriod]
  );

  // Keep the address bar in sync with feed changes without clobbering deep-linked
  // overlay URLs (`/u/...`, `/chat`, `/my/notifications`, `/search?q=...`) on initial mount.
  const didSyncInitialFeedUrlRef = useRef(false);
  useEffect(() => {
    if (!didSyncInitialFeedUrlRef.current) {
      didSyncInitialFeedUrlRef.current = true;
      if (
        initialRoute.profileUsername ||
        initialRoute.chatOpen ||
        initialRoute.inboxOpen ||
        initialRoute.searchQuery
      ) {
        return;
      }
    }
    if (activeTopicRef.current || communityPageRef.current) return;
    updateFeedUrl();
  }, [feedKind, activeCategoryId, activeTagSlug, topPeriod, updateFeedUrl, initialRoute]);

  const openCommunityPage = useCallback(
    (next: LdCommunityPage) => {
      setCommunityPage(next);
      setActiveTopic(null);
      setOverlays((prev) => ({ ...prev, spotlight: false }));
      if (feedScrollRef.current) feedScrollRef.current.scrollTop = 0;
      pushUrl(buildCommunityPageUrl(next));
    },
    [pushUrl]
  );

  const handleInternalRoute = useCallback(
    (path: string): boolean => {
      const parsed = parseCurrentRoute(path, '');
      if (parsed.communityPage) {
        openCommunityPage(parsed.communityPage);
        return true;
      }
      return false;
    },
    [openCommunityPage]
  );

  // ── Topic open / close ────────────────────────────────────────────────────
  const openTopic = useCallback(
    (topicId: number, postNumber?: number) => {
      if (!activeTopicRef.current) {
        returnUrlRef.current = location.pathname + location.search;
      }
      setActiveTopic({ id: topicId, postNumber });
      const hit = topicsRef.current.find((x) => x.id === topicId);
      pushUrl(buildTopicUrl(hit?.slug, topicId, postNumber));
    },
    [pushUrl]
  );

  const closeTopic = useCallback(() => {
    setActiveTopic(null);
    document.title = baseTitleRef.current;
    const back = returnUrlRef.current;
    returnUrlRef.current = null;
    if (back && !/^\/t\//.test(back)) {
      pushUrl(back);
      return;
    }
    updateFeedUrl();
  }, [pushUrl, updateFeedUrl]);

  // Browser back/forward sync
  useEffect(() => {
    const onPop = () => {
      returnUrlRef.current = null;
      const r = parseCurrentRoute();
      if (r.communityPage) {
        setActiveTopic(null);
        setCommunityPage(r.communityPage);
        return;
      }
      setCommunityPage(null);
      if (r.topicId) {
        setActiveTopic({ id: r.topicId, postNumber: r.topicPostNumber });
        return;
      }
      setActiveTopic(null);
      applyRoute({
        feedKind: r.feedKind,
        activeCategoryId: r.categoryId,
        activeTagSlug: r.tagSlug,
        topPeriod: r.topPeriod,
      });
      setProfileUsername(r.profileUsername);
      setOverlays((prev) => ({
        ...prev,
        inbox: { open: r.inboxOpen, tab: r.inboxTab },
        chat: { open: r.chatOpen, username: null, channelId: r.chatChannelId ?? null },
        spotlight: Boolean(r.searchQuery),
      }));
      if (r.searchQuery !== undefined) setSpotlightQuery(r.searchQuery);
      document.title = baseTitleRef.current;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [applyRoute]);

  useDocumentChrome({
    title: baseTitleRef,
    activeTopic,
    topics,
    brandName: runtime.brand.name,
  });

  const handleTopicLoaded = useCallback(
    (detail: LdTopicDetail) => {
      const op = detail.posts.find((p) => p.post_number === 1) || detail.posts[0];
      if (!userRef.current) {
        setReadMap(markTopicRead(detail.id, detail.posts_count));
      }
      setHistory(
        recordReadingHistory({
          topicId: detail.id,
          title: detail.title,
          slug: detail.slug,
          authorName: op?.username || '',
          categoryId: detail.category_id,
        })
      );
      patchTopic(detail.id, {
        has_accepted_answer: detail.has_accepted_answer,
        ...(typeof detail.last_read_post_number === 'number'
          ? {
              last_read_post_number: Math.max(
                topicsRef.current.find((t) => t.id === detail.id)?.last_read_post_number || 0,
                detail.last_read_post_number
              ),
            }
          : {}),
        highest_post_number: Math.max(detail.highest_post_number, detail.posts_count),
      });
    },
    [patchTopic]
  );

  const handlePostsMarkedRead = useCallback(
    (tid: number, postNumbers: number[]) => {
      if (!tid || postNumbers.length === 0) return;
      const bridge = sheetBridgeRef.current;
      if (bridge && bridge.reader.detail?.id === tid) {
        bridge.reader.setPosts((prev) => applyPostsMarkedRead(prev, postNumbers));
      }
      const cur = topicsRef.current.find((t) => t.id === tid);
      const patch = computeTopicReadPatch(cur, postNumbers, { atEnd: bridge?.reader.atEnd, maxLoadedPostNumber: bridge?.reader.lastLoadedFloor });
      if (patch) patchTopic(tid, patch);
      const maxNum = postNumbers.reduce((m, n) => (n > m ? n : m), 0);
      setReadMap(markTopicRead(tid, Math.max(cur?.posts_count || 0, maxNum)));
    },
    [patchTopic]
  );

  // ── Derived feed data ─────────────────────────────────────────────────────
  const readTopicIds = useMemo(() => {
    const s = new Set<number>();
    for (const k of Object.keys(readMap)) s.add(Number(k));
    return s;
  }, [readMap]);

  const filteredFeed = useMemo(
    () =>
      filterTopicList(topics, settings, {
        readTopicIds,
        activeCategoryId,
        temporarilyShowHidden,
      }),
    [topics, settings, readTopicIds, activeCategoryId, temporarilyShowHidden]
  );

  const visibleTopics = filteredFeed.visible;

  const activeTopicIndex = useMemo(
    () => (activeTopic ? visibleTopics.findIndex((t) => t.id === activeTopic.id) : -1),
    [activeTopic, visibleTopics]
  );

  const openPrevTopic = useCallback(() => {
    if (activeTopicIndex > 0) openTopic(visibleTopics[activeTopicIndex - 1].id);
  }, [activeTopicIndex, visibleTopics, openTopic]);

  const openNextTopic = useCallback(() => {
    if (activeTopicIndex >= 0 && activeTopicIndex < visibleTopics.length - 1) {
      openTopic(visibleTopics[activeTopicIndex + 1].id);
    }
  }, [activeTopicIndex, visibleTopics, openTopic]);

  // ── Overlay helpers ───────────────────────────────────────────────────────
  const disableTheme = useCallback(() => {
    updateSettings({ enabled: false });
    flushStorage();
    location.reload();
  }, [updateSettings]);

  const closeEcosystem = useCallback(
    () => setOverlays((prev) => ({ ...prev, ecosystem: { ...prev.ecosystem, open: false, transferTo: null } })),
    []
  );
  const closeInbox = useCallback(
    () => setOverlays((prev) => ({ ...prev, inbox: { ...prev.inbox, open: false } })),
    []
  );
  const closeChat = useCallback(
    () => setOverlays((prev) => ({ ...prev, chat: { open: false, username: null, channelId: null } })),
    []
  );
  const closeComposer = useCallback(
    () => setOverlays((prev) => ({ ...prev, composer: { open: false, recipient: null } })),
    []
  );

  const closeTopLayer = useCallback((): boolean => {
    if (lightboxState) {
      setLightboxState(null);
      return true;
    }
    if (sitesOpen) {
      setSitesOpen(false);
      return true;
    }
    if (overlays.spotlight) {
      setOverlays((prev) => ({ ...prev, spotlight: false }));
      return true;
    }
    if (overlays.composer.open) {
      closeComposer();
      return true;
    }
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    if (overlays.inbox.open) {
      closeInbox();
      return true;
    }
    if (overlays.chat.open) {
      closeChat();
      return true;
    }
    if (overlays.ecosystem.open) {
      closeEcosystem();
      return true;
    }
    if (profileUsername) {
      setProfileUsername(null);
      return true;
    }
    if (activeTopic) {
      closeTopic();
      return true;
    }
    return false;
  }, [
    activeTopic,
    closeChat,
    closeComposer,
    closeEcosystem,
    closeInbox,
    closeTopic,
    lightboxState,
    overlays.chat.open,
    overlays.composer.open,
    overlays.ecosystem.open,
    overlays.inbox.open,
    overlays.spotlight,
    profileUsername,
    settingsOpen,
    sitesOpen,
  ]);

  const hasOverlay =
    sitesOpen ||
    overlays.spotlight ||
    overlays.composer.open ||
    overlays.inbox.open ||
    overlays.chat.open ||
    overlays.ecosystem.open ||
    settingsOpen ||
    Boolean(profileUsername) ||
    Boolean(lightboxState);

  useKeyboardCascade({
    hasOverlay,
    hasTopic: Boolean(activeTopic),
    onEscape: closeTopLayer,
    onDisableTheme: disableTheme,
    onToggleSpotlight: () => setOverlays((prev) => ({ ...prev, spotlight: !prev.spotlight })),
    onOpenSpotlight: () => setOverlays((prev) => ({ ...prev, spotlight: true })),
    onToggleTheme: () =>
      updateSettings({ theme: resolvedThemeRef.current === 'dark' ? 'light' : 'dark' }),
    onRefreshFeed: () => {
      void reload({ force: true });
      pushToast('已刷新话题流');
    },
    onMoveSelection: (delta) =>
      setSelectedIndex((i) =>
        Math.max(0, Math.min(visibleTopics.length - 1, i + delta))
      ),
    onOpenSelection: () => {
      const topic = visibleTopics[selectedIndex];
      if (!topic) return false;
      openTopic(topic.id, topic.last_read_post_number || undefined);
      return true;
    },
    onPrevTopic: openPrevTopic,
    onNextTopic: openNextTopic,
    onToggleExpand: () =>
      updateSettings({ topicSheetExpanded: !settingsRef.current.topicSheetExpanded }),
    onToggleReaderMode: () => {
      if (activeTopicRef.current) {
        setFocusReader((v) => {
          pushToast(!v ? '已进入专注阅读模式' : '已退出专注阅读模式');
          return !v;
        });
        return;
      }
      const order: Array<'sheet' | 'centered' | 'split'> = ['sheet', 'centered', 'split'];
      const labels = { sheet: '悬浮纸张', centered: '居中聚焦阅读', split: '并排分屏阅读' };
      const cur = settingsRef.current.readerMode;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      updateSettings({ readerMode: next });
      pushToast(`阅读形态已切换：${labels[next]}`);
    },
  });

  const handleTopicCreated = useCallback(
    (topicId?: number) => {
      closeComposer();
      if (topicId) openTopic(topicId);
      void reload({ force: true });
    },
    [closeComposer, openTopic, reload]
  );

  const handleClearHistory = useCallback(() => {
    setHistory(clearReadingHistory());
    pushToast('已清空阅读历史');
  }, [pushToast]);

  const openSitesLauncher = useCallback((rect?: DOMRect) => {
    if (rect) {
      setSitesAnchor({
        top: Math.round(rect.bottom + 8),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    } else {
      setSitesAnchor(null);
    }
    setSitesOpen((v) => !v);
  }, []);

  const siteInAppActions = useMemo(
    () => ({
      credit: {
        label: '面板',
        onTrigger: () =>
          setOverlays((prev) => ({ ...prev, ecosystem: { open: true, tab: 'credit', transferTo: null } })),
      },
      connect: {
        label: '面板',
        onTrigger: () =>
          setOverlays((prev) => ({ ...prev, ecosystem: { open: true, tab: 'connect', transferTo: null } })),
      },
    }),
    []
  );

  const handleOpenSpotlight = useCallback(
    () => setOverlays((prev) => ({ ...prev, spotlight: true })),
    []
  );
  const handleCloseSpotlight = useCallback(
    () => setOverlays((prev) => ({ ...prev, spotlight: false })),
    []
  );
  const handleOpenComposer = useCallback(
    () => setOverlays((prev) => ({ ...prev, composer: { open: true, recipient: null } })),
    []
  );
  const handleOpenChat = useCallback(
    () => setOverlays((prev) => ({ ...prev, chat: { open: true, username: null, channelId: null } })),
    []
  );
  const handleOpenInbox = useCallback(
    () => setOverlays((prev) => ({ ...prev, inbox: { open: true, tab: prev.inbox.tab } })),
    []
  );
  const handleOpenEcosystem = useCallback(
    (tab: EcosystemTab) =>
      setOverlays((prev) => ({ ...prev, ecosystem: { open: true, tab, transferTo: null } })),
    []
  );
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleCloseSites = useCallback(() => setSitesOpen(false), []);
  const handleToggleTheme = useCallback(
    () => updateSettings({ theme: resolvedThemeRef.current === 'dark' ? 'light' : 'dark' }),
    [updateSettings]
  );
  const handleToggleExpand = useCallback(
    () => updateSettings({ topicSheetExpanded: !settingsRef.current.topicSheetExpanded }),
    [updateSettings]
  );
  const handleToggleFocusReader = useCallback(() => setFocusReader((v) => !v), []);
  const handleChangeTopPeriod = useCallback(
    (period: LdTopPeriod) => navigateFeed('top', null, undefined, period),
    [navigateFeed]
  );
  const handleSelectCategory = useCallback(
    (catId: number) => navigateFeed('category', catId),
    [navigateFeed]
  );
  const handleSelectTag = useCallback(
    (slug: string) => navigateFeed('tag', null, slug),
    [navigateFeed]
  );
  const handleBackToFeed = useCallback(() => navigateFeed('latest', null), [navigateFeed]);
  const handleRefreshFeed = useCallback(() => {
    clearPendingNew();
    void reload({ force: true });
  }, [clearPendingNew, reload]);
  const handleLoadMoreFeed = useCallback(() => {
    void loadMore();
  }, [loadMore]);
  const handleToggleShowHidden = useCallback(() => setTemporarilyShowHidden((v) => !v), []);
  const handleOpenImages = useCallback(
    (images: string[], index: number) => setLightboxState({ images, index }),
    []
  );
  const handleChangeSiteLinks = useCallback(
    (next: LdSettings['siteLinks']) => updateSettings({ siteLinks: next }),
    [updateSettings]
  );

  const rootRef = useRef<HTMLDivElement>(null);
  const sheetBridgeRef = useRef<TopicSheetReaderBridge | null>(null);
  const dimAttrs = getDimensionAttributes(settings);

  const autoReader = useAutoReader({
    getActiveTopicId: () => activeTopicRef.current?.id ?? null,
    getTopics: () => topicsRef.current,
    getReader: () => sheetBridgeRef.current?.reader ?? null,
    getScrollContainer: () => sheetBridgeRef.current?.scrollEl ?? null,
    getPostRoot: () => sheetBridgeRef.current?.bodyEl ?? rootRef.current,
    openTopic: (t) => openTopic(t.id, t.postNumber),
    onPostsMarkedRead: handlePostsMarkedRead,
    autoOpenCfVerify: settings.autoOpenCfVerify,
    onToggleAutoOpenCfVerify: (next) => updateSettings({ autoOpenCfVerify: next }),
    onToast: pushToast,
  });
  const handleToggleAutoRead = useCallback(() => autoReader.setPanelOpen((v) => !v), [autoReader.setPanelOpen]);

  useFeatureHost(rootRef, settings, {
    onUpdateSettings: updateSettings,
    onOpenSettings: () => setSettingsOpen((v) => !v),
    onToggleNative: disableTheme,
    onToast: pushToast,
  });

  return (
    <div
      ref={rootRef}
      id={`${runtime.classPrefix}-root`}
      data-ld-theme-root=""
      data-theme={resolvedTheme}
      {...dimAttrs}
      class={settings.lowMemoryMode ? 'is-low-memory' : ''}
    >
      <TopBar
        user={user}
        categories={categories}
        settings={settings}
        resolvedTheme={resolvedTheme}
        feedKind={feedKind}
        activeCategoryId={activeCategoryId}
        unreadCounts={unreadCounts}
        chatUnreadCount={chatUnreadCount}
        onSelectFeed={navigateFeed}
        onOpenCommunityPage={openCommunityPage}
        onOpenSpotlight={handleOpenSpotlight}
        onOpenSites={openSitesLauncher}
        onOpenComposer={handleOpenComposer}
        onOpenChat={handleOpenChat}
        onOpenInbox={handleOpenInbox}
        onOpenEcosystem={handleOpenEcosystem}
        onOpenProfile={setProfileUsername}
        onOpenSettings={handleOpenSettings}
        autoReadRunning={autoReader.state.status === 'running' || autoReader.state.status === 'checking-cf'}
        onToggleAutoRead={handleToggleAutoRead}
        onToggleTheme={handleToggleTheme}
        onDisableTheme={disableTheme}
      />

      <main ref={feedScrollRef} class="ld-apple-main-scroll" data-ld-scroller="">
        {communityPage ? (
          <CommunityPageView
            page={communityPage}
            user={user}
            categories={categories}
            onBackToFeed={handleBackToFeed}
            onSelectCategory={handleSelectCategory}
            onSelectTag={handleSelectTag}
            onOpenProfile={setProfileUsername}
            onSwitchPage={openCommunityPage}
          />
        ) : (
          <FeedView
            feedKind={feedKind}
            topPeriod={topPeriod}
            activeCategoryId={activeCategoryId}
            activeTagSlug={activeTagSlug}
            categories={categories}
            categoryMap={categoryMap}
            topics={topics}
            visibleTopics={visibleTopics}
            hiddenCount={filteredFeed.hiddenCount}
            bookmarks={bookmarks}
            loading={loading}
            refreshing={refreshing}
            pendingNewCount={pendingNewCount}
            loadingMore={loadingMore}
            error={error}
            hasMore={hasMore}
            settings={settings}
            readTopicIds={readTopicIds}
            selectedIndex={selectedIndex}
            temporarilyShowHidden={temporarilyShowHidden}
            onChangeTopPeriod={handleChangeTopPeriod}
            onSelectCategory={handleSelectCategory}
            onSelectTag={handleSelectTag}
            onOpenTopic={openTopic}
            onOpenProfile={setProfileUsername}
            onRefresh={handleRefreshFeed}
            onLoadMore={handleLoadMoreFeed}
            onUpdateSettings={updateSettings}
            onToggleShowHidden={handleToggleShowHidden}
          />
        )}
      </main>

      <TopicSheet
        topicId={activeTopic?.id ?? null}
        initialPostNumber={activeTopic?.postNumber}
        user={user}
        categoryMap={categoryMap}
        settings={settings}
        hasPrev={activeTopicIndex > 0}
        hasNext={activeTopicIndex >= 0 && activeTopicIndex < visibleTopics.length - 1}
        onClose={closeTopic}
        onPrevTopic={openPrevTopic}
        onNextTopic={openNextTopic}
        focusReader={focusReader}
        onToggleFocusReader={handleToggleFocusReader}
        autoReadRunning={autoReader.state.status === 'running' || autoReader.state.status === 'checking-cf'}
        onToggleAutoRead={handleToggleAutoRead}
        onToggleExpand={handleToggleExpand}
        onSelectCategory={handleSelectCategory}
        onSelectTag={handleSelectTag}
        onOpenTopic={openTopic}
        onOpenProfile={setProfileUsername}
        onOpenImages={handleOpenImages}
        onTopicLoaded={handleTopicLoaded}
        onPostsMarkedRead={handlePostsMarkedRead}
        readerBridgeRef={sheetBridgeRef}
        onToast={pushToast}
      />

      {overlays.spotlight && (
        <Spotlight
          initialQuery={spotlightQuery}
          categories={categories}
          loadedTopics={topics}
          history={history}
          sitePrefs={settings.siteLinks}
          onNavigateRoute={handleInternalRoute}
          onClose={handleCloseSpotlight}
          onOpenTopic={openTopic}
          onSelectCategory={handleSelectCategory}
          onSelectTag={handleSelectTag}
          onOpenProfile={setProfileUsername}
          onClearHistory={handleClearHistory}
        />
      )}

      {overlays.composer.open && (
        <ComposerModal
          categories={categories}
          defaultCategoryId={activeCategoryId}
          targetRecipient={overlays.composer.recipient}
          onClose={closeComposer}
          onCreated={handleTopicCreated}
          onToast={pushToast}
        />
      )}

      {overlays.inbox.open && (
        <InboxSheet
          user={user}
          initialTab={overlays.inbox.tab}
          onClose={closeInbox}
          onOpenTopic={openTopic}
          onOpenChat={(username) =>
            setOverlays((prev) => ({
              ...prev,
              chat: { open: true, username: username ?? null, channelId: null },
            }))
          }
          onMarkedAllRead={clearNotificationsUnread}
          onMarkedOneRead={decrementOne}
          onToast={pushToast}
        />
      )}

      {overlays.chat.open && (
        <ChatSheet
          user={user}
          initialUsername={overlays.chat.username}
          initialChannelId={overlays.chat.channelId}
          onClose={closeChat}
          onOpenProfile={setProfileUsername}
          onOpenTopic={openTopic}
          onOpenImages={handleOpenImages}
          onUnreadTotalChange={syncChatUnreadCount}
          onToast={pushToast}
        />
      )}

      {overlays.ecosystem.open && (
        <EcosystemSheet
          initialTab={overlays.ecosystem.tab}
          initialTransferUsername={overlays.ecosystem.transferTo}
          user={user}
          onClose={closeEcosystem}
          onToast={pushToast}
        />
      )}

      {profileUsername && (
        <ProfileSheet
          username={profileUsername}
          currentUser={user}
          onClose={() => setProfileUsername(null)}
          onOpenTopic={openTopic}
          onStartChat={(uname) =>
            setOverlays((prev) => ({ ...prev, chat: { open: true, username: uname, channelId: null } }))
          }
          onSendMessage={(uname) =>
            setOverlays((prev) => ({ ...prev, composer: { open: true, recipient: uname } }))
          }
          onTransferLdc={(uname) =>
            setOverlays((prev) => ({
              ...prev,
              ecosystem: { open: true, tab: 'credit', transferTo: uname },
            }))
          }
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          categories={categories}
          onUpdate={updateSettings}
          onToast={pushToast}
          onClose={handleCloseSettings}
          onDisableTheme={disableTheme}
        />
      )}

      <SiteLauncher
        open={sitesOpen}
        prefs={settings.siteLinks}
        anchorPos={sitesAnchor}
        inAppActions={siteInAppActions}
        onNavigateRoute={handleInternalRoute}
        onClose={handleCloseSites}
        onChangePrefs={handleChangeSiteLinks}
        onToast={pushToast}
      />

      {lightboxState && (
        <Lightbox
          images={lightboxState.images}
          index={lightboxState.index}
          onChangeIndex={(index) => setLightboxState((s) => (s ? { ...s, index } : null))}
          onClose={() => setLightboxState(null)}
        />
      )}

      <AutoReadDock autoReader={autoReader} hasActiveTopic={Boolean(activeTopic)} />

      <ToastStack toasts={toasts} />
    </div>
  );
}
