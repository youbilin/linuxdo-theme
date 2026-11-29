import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdSettings,
  LdTopicDetail,
  LdTopPeriod,
  ReadingHistoryItem,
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
import { fetchCurrentSession, fetchSiteCategories } from '@ld-shared/services/discourse-api';
import {
  buildFeedRouteUrl,
  buildTopicUrl,
  parseCurrentRoute,
} from '@ld-shared/router/routes';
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
import { useToasts } from '@ld-shared/hooks/useToasts';
import { useThemeMode } from '@ld-shared/hooks/useThemeMode';
import { useFeedController } from '@ld-shared/hooks/useFeedController';
import { useKeyboardCascade } from '@ld-shared/hooks/useKeyboardCascade';
import { useChatUnread } from '@ld-shared/hooks/useChatUnread';
import { useDocumentChrome } from '@ld-shared/hooks/useDocumentChrome';

interface OverlayState {
  spotlight: boolean;
  composer: { open: boolean; recipient: string | null };
  inbox: { open: boolean; tab: InboxTab };
  chat: { open: boolean; username: string | null; channelId: number | null };
  ecosystem: { open: boolean; tab: EcosystemTab; transferTo: string | null };
}

export function App() {
  const runtime = getThemeRuntime();
  const initialRouteRef = useRef(parseCurrentRoute());
  const initialRoute = initialRouteRef.current;
  const baseTitleRef = useRef(document.title || runtime.brand.name);

  const [settings, setSettings] = useState<LdSettings>(() => loadSettings());
  const resolvedTheme = useThemeMode(settings);
  const { toasts, pushToast } = useToasts();

  // Core Discourse session & taxonomy
  const [user, setUser] = useState<LdCurrentUser | null>(null);
  const [categories, setCategories] = useState<LdCategory[]>([]);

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
  const [profileUsername, setProfileUsername] = useState<string | null>(initialRoute.profileUsername);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [temporarilyShowHidden, setTemporarilyShowHidden] = useState(false);

  const feedScrollRef = useRef<HTMLDivElement>(null);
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

  // ── Session + taxonomy ─────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    void (async () => {
      // allSettled: a failed /site.json must not discard a valid session.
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

  const { feedKind, activeCategoryId, activeTagSlug, topPeriod } = feedState;
  const topicsRef = useRef(topics);
  topicsRef.current = topics;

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

  const navigateFeed = useCallback(
    (kind: LdFeedKind, catId: number | null = null, tagSlug?: string, period?: LdTopPeriod) => {
      if (period) setTopPeriod(period);
      if (tagSlug !== undefined) {
        setTag(tagSlug);
      } else if (catId !== null) {
        setCategory(catId);
      } else {
        setCategory(null);
        setFeedKind(kind);
      }
      setActiveTopic(null);
      setOverlays((prev) => ({ ...prev, spotlight: false }));
      returnUrlRef.current = null;
      setSelectedIndex(-1);
      if (feedScrollRef.current) feedScrollRef.current.scrollTop = 0;

      const cat = catId ? categoryMap.get(catId) : undefined;
      pushUrl(
        buildFeedRouteUrl(kind, {
          categoryId: catId,
          categorySlug: cat?.slug,
          tagSlug,
          topPeriod: period || feedStateRef.current.topPeriod,
        })
      );
    },
    [categoryMap, feedStateRef, pushUrl, setCategory, setFeedKind, setTag, setTopPeriod]
  );

  // Keep the address bar in sync with tag/category selection made elsewhere.
  useEffect(() => {
    if (activeTopicRef.current) return;
    updateFeedUrl();
  }, [feedKind, activeCategoryId, activeTagSlug, topPeriod, updateFeedUrl]);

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
      patchTopic(detail.id, {
        unseen: false,
        unread_posts: 0,
        last_read_post_number: Math.max(
          topicsRef.current.find((t) => t.id === detail.id)?.last_read_post_number || 0,
          detail.posts_count
        ),
        highest_post_number: Math.max(detail.highest_post_number, detail.posts_count),
      });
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
  ]);

  const hasOverlay =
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
      if (topic) openTopic(topic.id);
    },
    onPrevTopic: openPrevTopic,
    onNextTopic: openNextTopic,
    onToggleExpand: () =>
      updateSettings({ topicSheetExpanded: !settingsRef.current.topicSheetExpanded }),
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

  return (
    <div
      id={`${runtime.classPrefix}-root`}
      data-ld-theme-root=""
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
        onOpenSpotlight={() => setOverlays((prev) => ({ ...prev, spotlight: true }))}
        onOpenComposer={() =>
          setOverlays((prev) => ({ ...prev, composer: { open: true, recipient: null } }))
        }
        onOpenChat={() =>
          setOverlays((prev) => ({ ...prev, chat: { open: true, username: null, channelId: null } }))
        }
        onOpenInbox={() =>
          setOverlays((prev) => ({ ...prev, inbox: { open: true, tab: prev.inbox.tab } }))
        }
        onOpenEcosystem={(tab) =>
          setOverlays((prev) => ({ ...prev, ecosystem: { open: true, tab, transferTo: null } }))
        }
        onOpenProfile={setProfileUsername}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={() =>
          updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })
        }
        onDisableTheme={disableTheme}
      />

      <main ref={feedScrollRef} class="ld-main-scroll" data-ld-scroller="">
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
          hasMore={hasMore}
          settings={settings}
          readTopicIds={readTopicIds}
          selectedIndex={selectedIndex}
          temporarilyShowHidden={temporarilyShowHidden}
          onChangeTopPeriod={(period) => navigateFeed('top', null, undefined, period)}
          onSelectCategory={(catId) => navigateFeed('category', catId)}
          onSelectTag={(slug) => navigateFeed('tag', null, slug)}
          onOpenTopic={openTopic}
          onOpenProfile={setProfileUsername}
          onRefresh={() => void reload({ force: true })}
          onLoadMore={() => void loadMore()}
          onUpdateSettings={updateSettings}
          onToggleShowHidden={() => setTemporarilyShowHidden((v) => !v)}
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
        onToggleExpand={() =>
          updateSettings({ topicSheetExpanded: !settings.topicSheetExpanded })
        }
        onSelectCategory={(catId) => navigateFeed('category', catId)}
        onSelectTag={(slug) => navigateFeed('tag', null, slug)}
        onOpenTopic={openTopic}
        onOpenProfile={setProfileUsername}
        onOpenImages={(images, index) => setLightboxState({ images, index })}
        onTopicLoaded={handleTopicLoaded}
        onToast={pushToast}
      />

      {overlays.spotlight && (
        <Spotlight
          initialQuery={spotlightQuery}
          categories={categories}
          loadedTopics={topics}
          history={history}
          onClose={() => setOverlays((prev) => ({ ...prev, spotlight: false }))}
          onOpenTopic={openTopic}
          onSelectCategory={(catId) => navigateFeed('category', catId)}
          onSelectTag={(slug) => navigateFeed('tag', null, slug)}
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
          onOpenImages={(images, index) => setLightboxState({ images, index })}
          onUnreadTotalChange={() => {}}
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
          onClose={() => setSettingsOpen(false)}
          onDisableTheme={disableTheme}
        />
      )}

      {lightboxState && (
        <Lightbox
          images={lightboxState.images}
          index={lightboxState.index}
          onChangeIndex={(index) => setLightboxState((s) => (s ? { ...s, index } : null))}
          onClose={() => setLightboxState(null)}
        />
      )}

      <ToastStack toasts={toasts} />
    </div>
  );
}
