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
import { buildFeedRouteUrl, parseCurrentRoute, resolveTheme } from '@ld-shared/router/routes';
import { fetchMyChatChannels } from '@ld-shared/services/chat-api';
import { filterTopicList } from '@ld-shared/services/filters';
import { useUnreadCounts } from '@ld-shared/hooks/useUnreadCounts';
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

export function App() {
  const initialRoute = useMemo(() => parseCurrentRoute(), []);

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
  const [spotlightOpen, setSpotlightOpen] = useState(false);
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
  const userRef = useRef<LdCurrentUser | null>(user);
  userRef.current = user;
  const topicsRef = useRef<LdTopicListItem[]>(topics);
  topicsRef.current = topics;

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'default') => {
      const id = toastSeqRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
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
  }, [settings.lowMemoryMode]);

  // Initial session + categories bootstrap
  useEffect(() => {
    void Promise.all([fetchCurrentSession(), fetchSiteCategories()])
      .then(([u, cats]) => {
        setUser(u);
        setCategories(cats);
        if (u) {
          void fetchMyChatChannels()
            .then((res) => setChatUnreadCount(res.totalUnread))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  const { unreadCounts, clearAllUnread, decrementOne } = useUnreadCounts({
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

  // Fetch feed whenever feedKind / category / tag / topPeriod changes (avoiding startup double-fetch)
  const loadFeed = useCallback(
    async (opts?: { force?: boolean }) => {
      feedAbortRef.current?.abort();
      const ctrl = new AbortController();
      feedAbortRef.current = ctrl;

      setLoading(true);
      setError(null);
      setSelectedIndex(-1);
      setTemporarilyShowHidden(false);

      try {
        if (feedKind === 'bookmarks') {
          const uname = userRef.current?.username || (await fetchCurrentSession())?.username;
          if (!uname) {
            setBookmarks([]);
            setError('请先登录后查看书签');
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

        const cat = activeCategoryId ? categoryMapRef.current.get(activeCategoryId) : undefined;
        const res = await fetchTopicFeed(feedKind, {
          categoryId: activeCategoryId,
          categorySlug: cat?.slug || initialRoute.categorySlug || 'category',
          tagSlug: activeTagSlug,
          topPeriod,
          force: opts?.force,
          signal: ctrl.signal,
        });
        if (!ctrl.signal.aborted) {
          setTopics(res.topics);
          setMoreUrl(res.moreUrl);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : '加载列表失败');
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    },
    [feedKind, activeCategoryId, activeTagSlug, topPeriod, initialRoute.categorySlug]
  );

  useEffect(() => {
    void loadFeed();
    return () => feedAbortRef.current?.abort();
  }, [loadFeed]);

  // Reload bookmarks once session resolves if landed directly on /bookmarks
  useEffect(() => {
    if (feedKind === 'bookmarks' && user?.username && bookmarks.length === 0 && error) {
      void loadFeed({ force: true });
    }
  }, [feedKind, user?.username, bookmarks.length, error, loadFeed]);

  const handleLoadMore = useCallback(async () => {
    if (!moreUrl || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchTopicFeed(feedKind, { moreUrl });
      setTopics((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const extra = res.topics.filter((t) => !seen.has(t.id));
        return [...prev, ...extra];
      });
      setMoreUrl(res.moreUrl);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '加载更多失败', 'error');
    } finally {
      setLoadingMore(false);
    }
  }, [moreUrl, loadingMore, feedKind, pushToast]);

  // URL synchronization helpers
  const pushUrl = useCallback((url: string) => {
    try {
      if (location.pathname + location.search !== url) {
        window.history.pushState({ ldApple: true }, '', url);
      }
    } catch {
      // ignore
    }
  }, []);

  const navigateFeed = useCallback(
    (kind: LdFeedKind, catId: number | null = null, tagSlug?: string, period?: LdTopPeriod) => {
      const nextPeriod = period || topPeriod;
      setFeedKind(kind);
      setActiveCategoryId(catId);
      setActiveTagSlug(tagSlug);
      if (period) setTopPeriod(period);
      setActiveTopic(null);
      const cat = catId ? categoryMap.get(catId) : undefined;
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
    [topPeriod, categoryMap, pushUrl]
  );

  const openTopic = useCallback(
    (topicId: number, postNumber?: number) => {
      setActiveTopic({ id: topicId, postNumber });
      const t = topicsRef.current.find((x) => x.id === topicId);
      const slug = t?.slug || 'topic';
      const url = postNumber && postNumber > 1 ? `/t/${slug}/${topicId}/${postNumber}` : `/t/${slug}/${topicId}`;
      pushUrl(url);
    },
    [pushUrl]
  );

  const closeTopic = useCallback(() => {
    setActiveTopic(null);
    document.title = 'LINUX DO';
    const cat = activeCategoryId ? categoryMapRef.current.get(activeCategoryId) : undefined;
    pushUrl(
      buildFeedRouteUrl(feedKind, {
        categoryId: activeCategoryId,
        categorySlug: cat?.slug,
        tagSlug: activeTagSlug,
        topPeriod,
      })
    );
  }, [feedKind, activeCategoryId, activeTagSlug, topPeriod, pushUrl]);

  // Browser back/forward sync
  useEffect(() => {
    const onPop = () => {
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
    document.title = `${detail.title} - LINUX DO`;
  }, []);

  const disableTheme = useCallback(() => {
    updateSettings({ enabled: false });
    location.reload();
  }, [updateSettings]);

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

  // Prev / Next topic navigation in TopicSheet (aligned with visible filtered list)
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

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Alt+Shift+O -> toggle back to original Discourse
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        disableTheme();
        return;
      }

      // Cmd/Ctrl+K -> Spotlight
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
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) {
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
          updateSettings({ topicSheetExpanded: !settings.topicSheetExpanded });
        }
      } else if (!spotlightOpen && !composerState.open && !settingsOpen && !inboxState.open && !chatState.open && !ecosystemState.open && !profileUsername) {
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

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    disableTheme,
    lightboxState,
    spotlightOpen,
    composerState.open,
    settingsOpen,
    inboxState.open,
    chatState.open,
    ecosystemState.open,
    profileUsername,
    activeTopic,
    closeTopic,
    openPrevTopic,
    openNextTopic,
    updateSettings,
    settings.topicSheetExpanded,
    loadFeed,
    pushToast,
    visibleTopics,
    selectedIndex,
    openTopic,
  ]);

  return (
    <div id="ld-apple-root" data-theme={resolvedTheme} class={settings.lowMemoryMode ? 'is-low-memory' : ''}>
      <TopBar
        user={user}
        categories={categories}
        settings={settings}
        resolvedTheme={resolvedTheme}
        feedKind={feedKind}
        activeCategoryId={activeCategoryId}
        unreadCounts={unreadCounts}
        chatUnreadCount={chatUnreadCount}
        onSelectFeed={(kind, catId) => navigateFeed(kind, catId ?? null)}
        onOpenSpotlight={() => setSpotlightOpen(true)}
        onOpenComposer={() => setComposerState({ open: true, recipient: null })}
        onOpenChat={() => setChatState({ open: true, username: null, channelId: null })}
        onOpenInbox={() => setInboxState({ open: true, tab: 'all' })}
        onOpenEcosystem={(tab) => setEcosystemState({ open: true, tab, transferTo: null })}
        onOpenProfile={(uname) => setProfileUsername(uname)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={() =>
          updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })
        }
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
          onChangeTopPeriod={(p) => navigateFeed('top', null, undefined, p)}
          onSelectCategory={(catId) => navigateFeed('category', catId)}
          onSelectTag={(slug) => navigateFeed('tag', null, slug)}
          onOpenTopic={openTopic}
          onOpenProfile={(uname) => setProfileUsername(uname)}
          onRefresh={() => void loadFeed({ force: true })}
          onLoadMore={() => void handleLoadMore()}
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
        onToggleExpand={() => updateSettings({ topicSheetExpanded: !settings.topicSheetExpanded })}
        onSelectCategory={(catId) => navigateFeed('category', catId)}
        onSelectTag={(slug) => navigateFeed('tag', null, slug)}
        onOpenTopic={openTopic}
        onOpenProfile={(uname) => setProfileUsername(uname)}
        onOpenImages={(images, index) => setLightboxState({ images, index })}
        onTopicLoaded={handleTopicLoaded}
        onToast={pushToast}
      />

      {spotlightOpen && (
        <Spotlight
          categories={categories}
          loadedTopics={topics}
          history={history}
          onClose={() => setSpotlightOpen(false)}
          onOpenTopic={openTopic}
          onSelectCategory={(catId) => navigateFeed('category', catId)}
          onSelectTag={(slug) => navigateFeed('tag', null, slug)}
          onOpenProfile={(uname) => setProfileUsername(uname)}
          onClearHistory={() => {
            setHistory(clearReadingHistory());
            pushToast('已清空阅读历史');
          }}
        />
      )}

      {composerState.open && (
        <ComposerModal
          categories={categories}
          defaultCategoryId={activeCategoryId}
          targetRecipient={composerState.recipient}
          onClose={() => setComposerState({ open: false, recipient: null })}
          onCreated={(topicId) => {
            setComposerState({ open: false, recipient: null });
            if (topicId) openTopic(topicId);
            void loadFeed({ force: true });
          }}
          onToast={pushToast}
        />
      )}

      {inboxState.open && (
        <InboxSheet
          user={user}
          initialTab={inboxState.tab}
          onClose={() => setInboxState((s) => ({ ...s, open: false }))}
          onOpenTopic={openTopic}
          onOpenChat={() => setChatState({ open: true, username: null, channelId: null })}
          onMarkedAllRead={clearAllUnread}
          onMarkedOneRead={decrementOne}
          onToast={pushToast}
        />
      )}

      {chatState.open && (
        <ChatSheet
          user={user}
          initialUsername={chatState.username}
          initialChannelId={chatState.channelId}
          onClose={() => setChatState({ open: false, username: null, channelId: null })}
          onOpenProfile={(uname) => setProfileUsername(uname)}
          onOpenTopic={openTopic}
          onOpenImages={(images, index) => setLightboxState({ images, index })}
          onUnreadTotalChange={setChatUnreadCount}
          onToast={pushToast}
        />
      )}

      {ecosystemState.open && (
        <EcosystemSheet
          initialTab={ecosystemState.tab}
          initialTransferUsername={ecosystemState.transferTo}
          user={user}
          onClose={() => setEcosystemState((s) => ({ ...s, open: false, transferTo: null }))}
          onToast={pushToast}
        />
      )}

      {profileUsername && (
        <ProfileSheet
          username={profileUsername}
          currentUser={user}
          onClose={() => setProfileUsername(null)}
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
