import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdBookmarkItem,
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdSettings,
  LdTopicDetail,
  LdTopicListItem,
  LdTopPeriod,
  ReadingHistoryItem,
  ToastMessage,
} from '@ld-shared/types/discourse';
import {
  clearReadingHistory,
  loadReadingHistory,
  loadReadMap,
  loadSettings,
  markTopicRead,
  recordReadingHistory,
  saveSettings,
} from '@ld-shared/services/storage';
import {
  configureCacheMode,
  fetchBookmarks,
  fetchCurrentSession,
  fetchSiteCategories,
  fetchTopicFeed,
  isAbortError,
} from '@ld-shared/services/discourse-api';
import {
  buildFeedRouteUrl,
  buildTopicUrl,
  parseCurrentRoute,
  resolveTheme,
} from '@ld-shared/router/routes';
import { fetchMyChatChannels } from '@ld-shared/services/chat-api';
import { filterTopicList } from '@ld-shared/services/filters';
import { useUnreadCounts } from '@ld-shared/hooks/useUnreadCounts';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { TopBar } from './components/TopBar';
import { FeedView } from './components/FeedView';
import { TopicSheet } from './components/TopicSheet';
import { ComposerModal } from './components/ComposerModal';
import { Spotlight } from './components/Spotlight';
import { InboxSheet, type InboxTab } from './components/InboxSheet';
import { ChatSheet } from './components/ChatSheet';
import { EcosystemSheet, type EcosystemTab } from './components/EcosystemSheet';
import { ProfileSheet } from './components/ProfileSheet';
import { SettingsModal } from './components/SettingsModal';
import { Lightbox } from './components/Lightbox';
import { ToastStack } from './components/Toast';

interface FeedState {
  feedKind: LdFeedKind;
  activeCategoryId: number | null;
  activeTagSlug?: string;
  topPeriod: LdTopPeriod;
}

export function App() {
  const runtime = getThemeRuntime();
  const initialRouteRef = useRef(parseCurrentRoute());
  const initialRoute = initialRouteRef.current;
  const baseTitleRef = useRef(document.title || runtime.brand.name);

  const [settings, setSettings] = useState<LdSettings>(() => loadSettings());
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    resolveTheme(loadSettings().theme)
  );

  // Core Discourse session & taxonomy
  const [user, setUser] = useState<LdCurrentUser | null>(null);
  const [categories, setCategories] = useState<LdCategory[]>([]);

  // Feed state
  const [feedKind, setFeedKind] = useState<LdFeedKind>(initialRoute.feedKind);
  const [topPeriod, setTopPeriod] = useState<LdTopPeriod>(initialRoute.topPeriod);
  const [activeCategoryId, setActiveCategoryId] = useState<number | null>(initialRoute.categoryId);
  const [activeTagSlug, setActiveTagSlug] = useState<string | undefined>(initialRoute.tagSlug);
  const [topics, setTopics] = useState<LdTopicListItem[]>([]);
  const [bookmarks, setBookmarks] = useState<LdBookmarkItem[]>([]);
  const [moreUrl, setMoreUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [temporarilyShowHidden, setTemporarilyShowHidden] = useState(false);

  // Read tracking & history
  const [readMap, setReadMap] = useState(() => loadReadMap());
  const [history, setHistory] = useState<ReadingHistoryItem[]>(() => loadReadingHistory());

  // Sheets & Modals
  const [activeTopic, setActiveTopic] = useState<{ id: number; postNumber?: number } | null>(() =>
    initialRoute.topicId
      ? { id: initialRoute.topicId, postNumber: initialRoute.topicPostNumber }
      : null
  );
  const [spotlightOpen, setSpotlightOpen] = useState(Boolean(initialRoute.searchQuery));
  const [spotlightQuery, setSpotlightQuery] = useState(initialRoute.searchQuery || '');
  const [composerState, setComposerState] = useState<{ open: boolean; recipient?: string | null }>({
    open: false,
    recipient: null,
  });
  const [inboxState, setInboxState] = useState<{ open: boolean; tab: InboxTab }>({
    open: initialRoute.inboxOpen,
    tab: initialRoute.inboxTab,
  });
  const [chatState, setChatState] = useState<{
    open: boolean;
    username?: string | null;
    channelId?: number | null;
  }>({
    open: initialRoute.chatOpen,
    username: null,
    channelId: initialRoute.chatChannelId ?? null,
  });
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [ecosystemState, setEcosystemState] = useState<{
    open: boolean;
    tab: EcosystemTab;
    transferTo?: string | null;
  }>({ open: false, tab: 'credit', transferTo: null });
  const [profileUsername, setProfileUsername] = useState<string | null>(initialRoute.profileUsername);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const feedScrollRef = useRef<HTMLDivElement>(null);
  const feedAbortRef = useRef<AbortController | null>(null);
  const toastSeqRef = useRef(1);
  const toastTimersRef = useRef<number[]>([]);
  const returnUrlRef = useRef<string | null>(null);

  const userRef = useRef<LdCurrentUser | null>(user);
  userRef.current = user;
  const topicsRef = useRef<LdTopicListItem[]>(topics);
  topicsRef.current = topics;
  const moreUrlRef = useRef<string | null>(moreUrl);
  moreUrlRef.current = moreUrl;
  const loadingMoreRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const resolvedThemeRef = useRef(resolvedTheme);
  resolvedThemeRef.current = resolvedTheme;
  const activeTopicRef = useRef(activeTopic);
  activeTopicRef.current = activeTopic;

  const feedStateRef = useRef<FeedState>({ feedKind, activeCategoryId, activeTagSlug, topPeriod });
  feedStateRef.current = { feedKind, activeCategoryId, activeTagSlug, topPeriod };

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'default') => {
      const id = toastSeqRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current = toastTimersRef.current.filter((t) => t !== timer);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
      toastTimersRef.current.push(timer);
    },
    []
  );

  useEffect(
    () => () => {
      toastTimersRef.current.forEach((t) => window.clearTimeout(t));
      toastTimersRef.current = [];
    },
    []
  );

  const updateSettings = useCallback((patch: Partial<LdSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // Theme & low-memory sync
  useEffect(() => {
    const apply = () => {
      const t = resolveTheme(settings.theme);
      setResolvedTheme(t);
      document.documentElement.setAttribute('data-ld-theme', t);
    };
    apply();
    if (settings.theme !== 'auto' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);

  useEffect(() => {
    configureCacheMode(settings.lowMemoryMode);
    document.documentElement.classList.toggle('ld-low-memory', Boolean(settings.lowMemoryMode));
  }, [settings.lowMemoryMode]);

  // Initial session + categories bootstrap. allSettled: a failed /site.json
  // must not discard a valid session (previous Promise.all bug).
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [session, cats] = await Promise.allSettled([
        fetchCurrentSession(),
        fetchSiteCategories(),
      ]);
      if (!alive) return;
      if (session.status === 'fulfilled') setUser(session.value);
      if (cats.status === 'fulfilled') setCategories(cats.value);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const { unreadCounts, clearNotificationsUnread, decrementOne } = useUnreadCounts({
    user,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
  });

  const categoryMap = useMemo(() => {
    const m = new Map<number, LdCategory>();
    for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  const categoryMapRef = useRef(categoryMap);
  categoryMapRef.current = categoryMap;

  // Chat badge: refresh on boot and whenever the tab becomes visible again.
  const refreshChatUnread = useCallback(() => {
    if (!userRef.current) return;
    void fetchMyChatChannels()
      .then((res) => setChatUnreadCount(res.totalUnread))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshChatUnread();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshChatUnread();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user?.id, refreshChatUnread]);

  // Stable loader — reads live state from refs so child props never churn.
  const loadFeed = useCallback(async (opts?: { force?: boolean }) => {
    feedAbortRef.current?.abort();
    const ctrl = new AbortController();
    feedAbortRef.current = ctrl;

    setLoading(true);
    setError(null);
    setSelectedIndex(-1);
    setTemporarilyShowHidden(false);

    const state = feedStateRef.current;
    try {
      if (state.feedKind === 'bookmarks') {
        const uname = userRef.current?.username || (await fetchCurrentSession())?.username;
        if (!uname) {
          if (!ctrl.signal.aborted) {
            setBookmarks([]);
            setTopics([]);
            setMoreUrl(null);
            setError('请先登录后查看书签');
          }
          return;
        }
        const list = await fetchBookmarks(uname);
        if (!ctrl.signal.aborted) {
          setBookmarks(list);
          setTopics([]);
          setMoreUrl(null);
        }
        return;
      }

      const cat = state.activeCategoryId
        ? categoryMapRef.current.get(state.activeCategoryId)
        : undefined;
      const res = await fetchTopicFeed(state.feedKind, {
        categoryId: state.activeCategoryId,
        categorySlug: cat?.slug || initialRouteRef.current.categorySlug || 'category',
        tagSlug: state.activeTagSlug,
        topPeriod: state.topPeriod,
        force: opts?.force,
        signal: ctrl.signal,
      });
      if (!ctrl.signal.aborted) {
        setTopics(res.topics);
        setMoreUrl(res.moreUrl);
      }
    } catch (err) {
      if (ctrl.signal.aborted || isAbortError(err)) return;
      setError(err instanceof Error ? err.message : '加载列表失败');
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
    return () => feedAbortRef.current?.abort();
  }, [feedKind, activeCategoryId, activeTagSlug, topPeriod, loadFeed]);

  // Reload bookmarks once the session resolves if we landed directly on /bookmarks
  useEffect(() => {
    if (feedKind === 'bookmarks' && user?.username && bookmarks.length === 0 && error) {
      void loadFeed({ force: true });
    }
  }, [feedKind, user?.username, bookmarks.length, error, loadFeed]);

  const handleLoadMore = useCallback(async () => {
    if (!moreUrlRef.current || loadingMoreRef.current) return;
    const kind = feedStateRef.current.feedKind;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await fetchTopicFeed(kind, { moreUrl: moreUrlRef.current });
      if (feedStateRef.current.feedKind !== kind) return;
      setTopics((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const extra = res.topics.filter((t) => !seen.has(t.id));
        return [...prev, ...extra];
      });
      setMoreUrl(res.moreUrl);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '加载更多失败', 'error');
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [pushToast]);

  // URL synchronization helpers
  const pushUrl = useCallback((url: string) => {
    try {
      if (location.pathname + location.search !== url) {
        window.history.pushState({ ldTheme: true }, '', url);
      }
    } catch {
      // ignore
    }
  }, []);

  const navigateFeed = useCallback(
    (kind: LdFeedKind, catId: number | null = null, tagSlug?: string, period?: LdTopPeriod) => {
      const nextPeriod = period || feedStateRef.current.topPeriod;
      setFeedKind(kind);
      setActiveCategoryId(catId);
      setActiveTagSlug(tagSlug);
      if (period) setTopPeriod(period);
      setActiveTopic(null);
      setSpotlightOpen(false);
      returnUrlRef.current = null;
      const cat = catId ? categoryMapRef.current.get(catId) : undefined;
      pushUrl(
        buildFeedRouteUrl(kind, {
          categoryId: catId,
          categorySlug: cat?.slug,
          tagSlug,
          topPeriod: nextPeriod,
        })
      );
      if (feedScrollRef.current) feedScrollRef.current.scrollTop = 0;
    },
    [pushUrl]
  );

  const openTopic = useCallback(
    (topicId: number, postNumber?: number) => {
      if (!activeTopicRef.current) {
        returnUrlRef.current = location.pathname + location.search;
      }
      setActiveTopic({ id: topicId, postNumber });
      const t = topicsRef.current.find((x) => x.id === topicId);
      pushUrl(buildTopicUrl(t?.slug, topicId, postNumber));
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
    const state = feedStateRef.current;
    const cat = state.activeCategoryId
      ? categoryMapRef.current.get(state.activeCategoryId)
      : undefined;
    pushUrl(
      buildFeedRouteUrl(state.feedKind, {
        categoryId: state.activeCategoryId,
        categorySlug: cat?.slug,
        tagSlug: state.activeTagSlug,
        topPeriod: state.topPeriod,
      })
    );
  }, [pushUrl]);

  // Browser back/forward sync
  useEffect(() => {
    const onPop = () => {
      returnUrlRef.current = null;
      const r = parseCurrentRoute();
      if (r.topicId) {
        setActiveTopic({ id: r.topicId, postNumber: r.topicPostNumber });
        return;
      }
      setActiveTopic(null);
      setFeedKind(r.feedKind);
      setActiveCategoryId(r.categoryId);
      setActiveTagSlug(r.tagSlug);
      setTopPeriod(r.topPeriod);
      setProfileUsername(r.profileUsername);
      setInboxState({ open: r.inboxOpen, tab: r.inboxTab });
      setChatState({ open: r.chatOpen, username: null, channelId: r.chatChannelId ?? null });
      if (r.searchQuery !== undefined) {
        setSpotlightQuery(r.searchQuery);
        setSpotlightOpen(Boolean(r.searchQuery));
      }
      document.title = baseTitleRef.current;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const handleTopicLoaded = useCallback((detail: LdTopicDetail) => {
    const op = detail.posts.find((p) => p.post_number === 1) || detail.posts[0];
    setReadMap(markTopicRead(detail.id, detail.posts_count));
    setHistory(
      recordReadingHistory({
        topicId: detail.id,
        title: detail.title,
        slug: detail.slug,
        authorName: op?.username || '',
        categoryId: detail.category_id,
      })
    );
    setTopics((prev) =>
      prev.map((t) =>
        t.id === detail.id
          ? {
              ...t,
              unseen: false,
              unread_posts: 0,
              last_read_post_number: Math.max(t.last_read_post_number || 0, detail.posts_count),
              highest_post_number: Math.max(t.highest_post_number, detail.highest_post_number),
            }
          : t
      )
    );
    document.title = `${detail.title} - ${runtime.brand.name}`;
  }, [runtime.brand.name]);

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
    if (activeTopicIndex > 0) {
      const prev = visibleTopics[activeTopicIndex - 1];
      openTopic(prev.id);
    }
  }, [activeTopicIndex, visibleTopics, openTopic]);

  const openNextTopic = useCallback(() => {
    if (activeTopicIndex >= 0 && activeTopicIndex < visibleTopics.length - 1) {
      const next = visibleTopics[activeTopicIndex + 1];
      openTopic(next.id);
    }
  }, [activeTopicIndex, visibleTopics, openTopic]);

  const disableTheme = useCallback(() => {
    updateSettings({ enabled: false });
    location.reload();
  }, [updateSettings]);

  const onSelectCategory = useCallback(
    (catId: number) => navigateFeed('category', catId),
    [navigateFeed]
  );
  const onSelectTag = useCallback(
    (slug: string) => navigateFeed('tag', null, slug),
    [navigateFeed]
  );
  const onChangeTopPeriod = useCallback(
    (period: LdTopPeriod) => navigateFeed('top', null, undefined, period),
    [navigateFeed]
  );
  const onRefreshFeed = useCallback(() => {
    void loadFeed({ force: true });
  }, [loadFeed]);
  const onLoadMore = useCallback(() => {
    void handleLoadMore();
  }, [handleLoadMore]);
  const onToggleTheme = useCallback(() => {
    updateSettings({ theme: resolvedThemeRef.current === 'dark' ? 'light' : 'dark' });
  }, [updateSettings]);
  const onToggleExpanded = useCallback(() => {
    updateSettings({ topicSheetExpanded: !settingsRef.current.topicSheetExpanded });
  }, [updateSettings]);
  const onToggleShowHidden = useCallback(() => {
    setTemporarilyShowHidden((v) => !v);
  }, []);
  const onOpenSpotlight = useCallback(() => setSpotlightOpen(true), []);
  const closeSpotlight = useCallback(() => setSpotlightOpen(false), []);
  const onOpenComposer = useCallback(
    () => setComposerState({ open: true, recipient: null }),
    []
  );
  const closeComposer = useCallback(() => setComposerState({ open: false, recipient: null }), []);
  const onOpenChat = useCallback(
    () => setChatState({ open: true, username: null, channelId: null }),
    []
  );
  const closeChat = useCallback(
    () => setChatState({ open: false, username: null, channelId: null }),
    []
  );
  const onOpenInbox = useCallback(() => setInboxState({ open: true, tab: 'all' }), []);
  const closeInbox = useCallback(() => setInboxState((s) => ({ ...s, open: false })), []);
  const onOpenEcosystem = useCallback(
    (tab: EcosystemTab) => setEcosystemState({ open: true, tab, transferTo: null }),
    []
  );
  const closeEcosystem = useCallback(
    () => setEcosystemState((s) => ({ ...s, open: false, transferTo: null })),
    []
  );
  const onOpenProfile = useCallback((uname: string) => setProfileUsername(uname), []);
  const closeProfile = useCallback(() => setProfileUsername(null), []);
  const onOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const onOpenImages = useCallback(
    (images: string[], index: number) => setLightboxState({ images, index }),
    []
  );
  const closeLightbox = useCallback(() => setLightboxState(null), []);
  const handleTopicCreated = useCallback(
    (topicId?: number) => {
      setComposerState({ open: false, recipient: null });
      if (topicId) openTopic(topicId);
      void loadFeed({ force: true });
    },
    [openTopic, loadFeed]
  );
  const handleClearHistory = useCallback(() => {
    setHistory(clearReadingHistory());
    pushToast('已清空阅读历史');
  }, [pushToast]);

  // One stable listener; the latest closure is read through a ref. The old
  // version resubscribed on ~20 dependencies (including the whole feed array).
  const keyboardRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyboardRef.current = (e: KeyboardEvent) => {
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      disableTheme();
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setSpotlightOpen((v) => !v);
      return;
    }

    if (e.key === 'Escape') {
      if (lightboxState) {
        setLightboxState(null);
      } else if (spotlightOpen) {
        setSpotlightOpen(false);
      } else if (composerState.open) {
        setComposerState({ open: false, recipient: null });
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (inboxState.open) {
        setInboxState((s) => ({ ...s, open: false }));
      } else if (chatState.open) {
        setChatState({ open: false, username: null, channelId: null });
      } else if (ecosystemState.open) {
        setEcosystemState((s) => ({ ...s, open: false, transferTo: null }));
      } else if (profileUsername) {
        setProfileUsername(null);
      } else if (activeTopic) {
        closeTopic();
      }
      return;
    }

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      (e.target as HTMLElement)?.isContentEditable
    ) {
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === '/') {
      e.preventDefault();
      setSpotlightOpen(true);
    } else if (activeTopic) {
      if (e.key === '[') {
        e.preventDefault();
        openPrevTopic();
      } else if (e.key === ']') {
        e.preventDefault();
        openNextTopic();
      } else if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        updateSettings({ topicSheetExpanded: !settingsRef.current.topicSheetExpanded });
      }
    } else if (
      !spotlightOpen &&
      !composerState.open &&
      !settingsOpen &&
      !inboxState.open &&
      !chatState.open &&
      !ecosystemState.open &&
      !profileUsername
    ) {
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        void loadFeed({ force: true });
        pushToast('已刷新话题流');
      } else if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(visibleTopics.length - 1, i + 1));
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && selectedIndex >= 0 && visibleTopics[selectedIndex]) {
        e.preventDefault();
        openTopic(visibleTopics[selectedIndex].id);
      }
    }
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => keyboardRef.current(e);
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <div
      id={`${runtime.classPrefix}-root`}
      data-theme={resolvedTheme}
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
        onOpenSpotlight={onOpenSpotlight}
        onOpenComposer={onOpenComposer}
        onOpenChat={onOpenChat}
        onOpenInbox={onOpenInbox}
        onOpenEcosystem={onOpenEcosystem}
        onOpenProfile={onOpenProfile}
        onOpenSettings={onOpenSettings}
        onToggleTheme={onToggleTheme}
        onDisableTheme={disableTheme}
      />

      <main ref={feedScrollRef} class="ld-main-scroll">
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
          loadingMore={loadingMore}
          error={error}
          hasMore={Boolean(moreUrl)}
          settings={settings}
          readTopicIds={readTopicIds}
          selectedIndex={selectedIndex}
          temporarilyShowHidden={temporarilyShowHidden}
          onChangeTopPeriod={onChangeTopPeriod}
          onSelectCategory={onSelectCategory}
          onSelectTag={onSelectTag}
          onOpenTopic={openTopic}
          onOpenProfile={onOpenProfile}
          onRefresh={onRefreshFeed}
          onLoadMore={onLoadMore}
          onUpdateSettings={updateSettings}
          onToggleShowHidden={onToggleShowHidden}
        />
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
        onToggleExpand={onToggleExpanded}
        onSelectCategory={onSelectCategory}
        onSelectTag={onSelectTag}
        onOpenTopic={openTopic}
        onOpenProfile={onOpenProfile}
        onOpenImages={onOpenImages}
        onTopicLoaded={handleTopicLoaded}
        onToast={pushToast}
      />

      {spotlightOpen && (
        <Spotlight
          initialQuery={spotlightQuery}
          categories={categories}
          loadedTopics={topics}
          history={history}
          onClose={closeSpotlight}
          onOpenTopic={openTopic}
          onSelectCategory={onSelectCategory}
          onSelectTag={onSelectTag}
          onOpenProfile={onOpenProfile}
          onClearHistory={handleClearHistory}
        />
      )}

      {composerState.open && (
        <ComposerModal
          categories={categories}
          defaultCategoryId={activeCategoryId}
          targetRecipient={composerState.recipient}
          onClose={closeComposer}
          onCreated={handleTopicCreated}
          onToast={pushToast}
        />
      )}

      {inboxState.open && (
        <InboxSheet
          user={user}
          initialTab={inboxState.tab}
          onClose={closeInbox}
          onOpenTopic={openTopic}
          onOpenChat={onOpenChat}
          onMarkedAllRead={clearNotificationsUnread}
          onMarkedOneRead={decrementOne}
          onToast={pushToast}
        />
      )}

      {chatState.open && (
        <ChatSheet
          user={user}
          initialUsername={chatState.username}
          initialChannelId={chatState.channelId}
          onClose={closeChat}
          onOpenProfile={onOpenProfile}
          onOpenTopic={openTopic}
          onOpenImages={onOpenImages}
          onUnreadTotalChange={setChatUnreadCount}
          onToast={pushToast}
        />
      )}

      {ecosystemState.open && (
        <EcosystemSheet
          initialTab={ecosystemState.tab}
          initialTransferUsername={ecosystemState.transferTo}
          user={user}
          onClose={closeEcosystem}
          onToast={pushToast}
        />
      )}

      {profileUsername && (
        <ProfileSheet
          username={profileUsername}
          currentUser={user}
          onClose={closeProfile}
          onOpenTopic={openTopic}
          onStartChat={(uname) => setChatState({ open: true, username: uname, channelId: null })}
          onSendMessage={(uname) => setComposerState({ open: true, recipient: uname })}
          onTransferLdc={(uname) =>
            setEcosystemState({ open: true, tab: 'credit', transferTo: uname })
          }
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          categories={categories}
          onUpdate={updateSettings}
          onToast={pushToast}
          onClose={closeSettings}
          onDisableTheme={disableTheme}
        />
      )}

      {lightboxState && (
        <Lightbox
          images={lightboxState.images}
          index={lightboxState.index}
          onChangeIndex={(index) => setLightboxState((s) => (s ? { ...s, index } : null))}
          onClose={closeLightbox}
        />
      )}

      <ToastStack toasts={toasts} />
    </div>
  );
}
