import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCommunityPage,
  LdCurrentUser,
  LdFeedKind,
  LdTopicDetail,
  LdTopPeriod,
} from '@ld-shared/types/discourse';
import { flushStorage, loadReadMap, markTopicRead } from '@ld-shared/services/storage';
import { fetchSiteCategories, readPreloadedCategories } from '@ld-shared/services/discourse-api';
import { filterTopicList } from '@ld-shared/services/filters';
import {
  buildCommunityPageUrl,
  buildFeedRouteUrl,
  buildTopicUrl,
  parseCurrentRoute,
} from '@ld-shared/router/routes';
import { useDocumentChrome } from '@ld-shared/hooks/useDocumentChrome';
import { useFeedController } from '@ld-shared/hooks/useFeedController';
import { useKeyboardCascade } from '@ld-shared/hooks/useKeyboardCascade';
import { useLiveTopics } from '@ld-shared/hooks/useLiveTopics';
import { useSettings } from '@ld-shared/hooks/useSettings';
import { useSiteCapabilities } from '@ld-shared/hooks/useSiteCapabilities';
import { useThemeMode } from '@ld-shared/hooks/useThemeMode';
import { useToasts } from '@ld-shared/hooks/useToasts';
import { useTopicPrefetch } from '@ld-shared/hooks/useTopicPrefetch';
import { useUnreadCounts } from '@ld-shared/hooks/useUnreadCounts';
import { resolveSiteCatalog, resolveSiteHref } from '@ld-shared/sites/catalog';
import { getDimensionAttributes } from '@ld-shared/theme/dimensions';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { useFeatureHost } from '@ld-shared/features/host';
import { CommunityPageView } from '@ld-shared/ui/CommunityPageView';
import { FabTools } from '@ld-shared/ui/FabTools';
import { QuickSearch } from '@ld-shared/ui/QuickSearch';
import { SettingsPanel } from '@ld-shared/ui/SettingsPanel';
import { SiteLauncher } from '@ld-shared/ui/SiteLauncher';
import { ShellHeader } from './components/ShellHeader';
import { TopicList } from './components/TopicList';
import { TopicReader } from './components/TopicReader';
import { ToastStack } from './components/Toast';

interface ActiveTopicRef {
  id: number;
  slug?: string;
  postNumber?: number;
}

/**
 * Multi-dimensional Discourse shell for a new theme.
 *
 * All non-visual contracts live in `@ld-shared`:
 *   preloaded hydration + SWR → useFeedController + readPreloadedCategories
 *   session + capabilities    → useSiteCapabilities
 *   settings + dimensions     → useSettings + useThemeMode + SettingsPanel
 *   intent prefetch           → useTopicPrefetch (hover / focus / pointerdown)
 *   sub-sites + custom jumps  → SiteLauncher (all official LINUX DO sites + custom)
 *   global search             → QuickSearch (⌘K / /)
 *   reading surface           → useTopicReader (floor jump, loadTail, reactions, reply)
 */
export function App() {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const features = useMemo(() => new Set(runtime.features || ['sites', 'search', 'reactions', 'composer']), [runtime.features]);
  const hasSites = features.has('sites');
  const hasSearch = features.has('search');
  const hasReactions = features.has('reactions');
  const hasComposer = features.has('composer');

  const baseTitleRef = useRef(document.title || runtime.brand.name);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLElement>(null);
  const returnUrlRef = useRef<string | null>(null);
  const scrollMemoryRef = useRef<Map<string, number>>(new Map());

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
      initialCommunityPage: route.communityPage,
      initialTopic: route.topicId
        ? { id: route.topicId, postNumber: route.topicPostNumber }
        : null,
    };
  }, []);

  const [categories, setCategories] = useState<LdCategory[]>(() => readPreloadedCategories());
  const [communityPage, setCommunityPage] = useState<LdCommunityPage | null>(
    initialRoute.initialCommunityPage
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sitesOpen, setSitesOpen] = useState(false);
  const [sitesAnchor, setSitesAnchor] = useState<{ top: number; right: number } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);
  const [activeTopic, setActiveTopic] = useState<ActiveTopicRef | null>(initialRoute.initialTopic);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [readMap, setReadMap] = useState(() => loadReadMap());

  const userRef = useRef<LdCurrentUser | null>(user);
  userRef.current = user;
  const themeRef = useRef(resolvedTheme);
  themeRef.current = resolvedTheme;
  const activeTopicRef = useRef(activeTopic);
  activeTopicRef.current = activeTopic;

  useEffect(() => {
    let alive = true;
    void fetchSiteCategories()
      .then((cats) => {
        if (alive && cats.length > 0) setCategories(cats);
      })
      .catch(() => {
        /* degrades to primary tabs */
      });
    return () => {
      alive = false;
    };
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<number, LdCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const { unreadCounts } = useUnreadCounts({
    user,
    enabled: settings.enabled,
    pollSeconds: settings.pollUnreadSeconds,
  });

  const feed = useFeedController({
    initial: initialRoute.initial,
    initialCategorySlug: initialRoute.initialCategorySlug,
    categoryMap,
    onError: pushToast,
    resolveUsername: () => userRef.current?.username || undefined,
  });

  const { topics, state: feedState, stateRef: feedStateRef, applyRoute, adaptForSession } = feed;
  const prefetch = useTopicPrefetch({ disabled: settings.lowMemoryMode });
  const { pendingCount, clearPending } = useLiveTopics(
    feedState.feedKind,
    feedState.activeCategoryId
  );

  useEffect(() => {
    adaptForSession(user?.username);
  }, [user?.username, adaptForSession]);

  const readTopicIds = useMemo(() => {
    const ids = new Set<number>();
    for (const k of Object.keys(readMap)) ids.add(Number(k));
    return ids;
  }, [readMap]);

  const filtered = useMemo(
    () =>
      filterTopicList(topics, settings, {
        readTopicIds,
        activeCategoryId: feedState.activeCategoryId,
      }),
    [topics, settings, readTopicIds, feedState.activeCategoryId]
  );
  const visibleTopics = filtered.visible;
  const visibleTopicsRef = useRef(visibleTopics);
  visibleTopicsRef.current = visibleTopics;

  // Track back-to-top button visibility without per-frame re-renders.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let raf = 0;
    let shown = false;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const next = el.scrollTop > 480;
        if (next !== shown) {
          shown = next;
          setShowBackTop(next);
        }
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      el.removeEventListener('scroll', onScroll);
    };
  }, []);

  const routeKey = (s: {
    feedKind: LdFeedKind;
    activeCategoryId: number | null;
    activeTagSlug?: string;
    topPeriod: LdTopPeriod;
  }) => `${s.feedKind}:${s.activeCategoryId ?? ''}:${s.activeTagSlug ?? ''}:${s.topPeriod}`;

  const pushUrl = useCallback(
    (url: string) => {
      try {
        if (location.pathname + location.search !== url) {
          history.pushState({ ldTheme: runtime.id }, '', url);
        }
      } catch {
        /* history is best-effort */
      }
    },
    [runtime.id]
  );

  const navigateFeed = useCallback(
    (kind: LdFeedKind, categoryId?: number | null, tagSlug?: string, period?: LdTopPeriod) => {
      const prevKey = routeKey(feedStateRef.current);
      if (scrollerRef.current) {
        const mem = scrollMemoryRef.current;
        mem.delete(prevKey);
        mem.set(prevKey, scrollerRef.current.scrollTop);
        if (mem.size > 32) {
          const oldest = mem.keys().next().value;
          if (oldest !== undefined) mem.delete(oldest);
        }
      }

      const nextPeriod = period ?? feedStateRef.current.topPeriod;
      const nextState = categoryId
        ? {
            feedKind: 'category' as LdFeedKind,
            activeCategoryId: categoryId,
            activeTagSlug: undefined,
            topPeriod: nextPeriod,
          }
        : tagSlug
          ? {
              feedKind: 'tag' as LdFeedKind,
              activeCategoryId: null,
              activeTagSlug: tagSlug,
              topPeriod: nextPeriod,
            }
          : {
              feedKind: kind,
              activeCategoryId: null,
              activeTagSlug: undefined,
              topPeriod: nextPeriod,
            };

      applyRoute(nextState);
      setCommunityPage(null);
      if (settingsRef.current.layoutMode !== 'split' && settingsRef.current.readerMode !== 'split') {
        setActiveTopic(null);
      }
      setSelectedIndex(-1);
      returnUrlRef.current = null;

      const savedTop = scrollMemoryRef.current.get(routeKey(nextState)) ?? 0;
      requestAnimationFrame(() => {
        if (scrollerRef.current) scrollerRef.current.scrollTop = savedTop;
      });

      const url = buildFeedRouteUrl(kind, {
        categoryId: categoryId ?? null,
        categorySlug: categoryMap.get(categoryId ?? -1)?.slug,
        tagSlug,
        topPeriod: nextPeriod,
      });
      pushUrl(url);
    },
    [applyRoute, categoryMap, feedStateRef, pushUrl, settingsRef]
  );

  const openTopic = useCallback(
    (topicId: number, postNumber?: number) => {
      if (!activeTopicRef.current) {
        returnUrlRef.current = location.pathname + location.search;
      }
      const hit = visibleTopicsRef.current.find((t) => t.id === topicId);
      setActiveTopic({ id: topicId, slug: hit?.slug, postNumber });
      pushUrl(buildTopicUrl(hit?.slug, topicId, postNumber));
    },
    [pushUrl]
  );

  const closeTopic = useCallback(() => {
    setActiveTopic(null);
    const back = returnUrlRef.current;
    returnUrlRef.current = null;
    if (back && !/^\/t\//.test(back)) {
      pushUrl(back);
      return;
    }
    const state = feedStateRef.current;
    pushUrl(
      buildFeedRouteUrl(state.feedKind, {
        categoryId: state.activeCategoryId,
        categorySlug: categoryMap.get(state.activeCategoryId ?? -1)?.slug,
        tagSlug: state.activeTagSlug,
        topPeriod: state.topPeriod,
      })
    );
  }, [categoryMap, feedStateRef, pushUrl]);

  const openCommunityPage = useCallback(
    (next: LdCommunityPage) => {
      setCommunityPage(next);
      setActiveTopic(null);
      if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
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

  useEffect(() => {
    const onPop = () => {
      returnUrlRef.current = null;
      const route = parseCurrentRoute();
      if (route.communityPage) {
        setActiveTopic(null);
        setCommunityPage(route.communityPage);
        return;
      }
      setCommunityPage(null);
      if (route.topicId) {
        setActiveTopic({ id: route.topicId, postNumber: route.topicPostNumber });
        return;
      }
      setActiveTopic(null);
      applyRoute({
        feedKind: route.feedKind,
        activeCategoryId: route.categoryId,
        activeTagSlug: route.tagSlug,
        topPeriod: route.topPeriod,
      });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [applyRoute]);

  useDocumentChrome({
    title: baseTitleRef,
    brandName: runtime.brand.name,
    activeTopic: activeTopic ? { id: activeTopic.id } : null,
    topics,
  });

  const stepTopic = useCallback(
    (delta: -1 | 1) => {
      const current = activeTopicRef.current;
      if (!current) return;
      const list = visibleTopicsRef.current;
      const idx = list.findIndex((t) => t.id === current.id);
      if (idx === -1) return;
      const next = list[idx + delta];
      if (next) openTopic(next.id);
    },
    [openTopic]
  );

  const disableTheme = useCallback(() => {
    updateSettings({ enabled: false });
    flushStorage();
    location.reload();
  }, [updateSettings]);

  const openSitesFromTrigger = useCallback((rect?: DOMRect) => {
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

  useKeyboardCascade({
    hasOverlay: settingsOpen || sitesOpen || searchOpen,
    hasTopic: Boolean(activeTopic),
    onEscape: () => {
      if (searchOpen) {
        setSearchOpen(false);
        return true;
      }
      if (sitesOpen) {
        setSitesOpen(false);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (!activeTopic) return false;
      closeTopic();
      return true;
    },
    onDisableTheme: disableTheme,
    onToggleSpotlight: () => {
      if (hasSearch) setSearchOpen((v) => !v);
    },
    onOpenSpotlight: () => {
      if (hasSearch) setSearchOpen(true);
    },
    onToggleTheme: () =>
      updateSettings({ theme: themeRef.current === 'dark' ? 'light' : 'dark' }),
    onRefreshFeed: () => {
      void feed.reload({ force: true });
      pushToast('已刷新列表');
    },
    onMoveSelection: (delta) =>
      setSelectedIndex((i) => {
        const list = visibleTopicsRef.current;
        if (list.length === 0) return -1;
        const nextIdx = Math.max(0, Math.min(list.length - 1, i + delta));
        const nextTopic = list[nextIdx];
        if (nextTopic) prefetch.schedule(nextTopic.id, nextTopic.last_read_post_number || undefined);
        return nextIdx;
      }),
    onOpenSelection: () => {
      const hit = visibleTopicsRef.current[selectedIndex];
      if (!hit) return false;
      openTopic(hit.id, hit.last_read_post_number || undefined);
      return true;
    },
    onPrevTopic: () => stepTopic(-1),
    onNextTopic: () => stepTopic(1),
    onToggleExpand: () =>
      updateSettings({ topicSheetExpanded: !settingsRef.current.topicSheetExpanded }),
  });

  const { reload: feedReload, loadMore: feedLoadMore, patchTopic: feedPatchTopic } = feed;

  const handleTopicLoaded = useCallback(
    (detail: LdTopicDetail) => {
      setReadMap(markTopicRead(detail.id, detail.posts_count));
      document.title = `${detail.title} - ${runtime.brand.name}`;
      const highestLoaded = detail.posts[detail.posts.length - 1]?.post_number || 1;
      feedPatchTopic(detail.id, {
        unseen: false,
        unread_posts: 0,
        last_read_post_number: Math.max(highestLoaded, detail.last_read_post_number || 0),
      });
    },
    [feedPatchTopic, runtime.brand.name]
  );

  const handleOpenSearch = useCallback(() => setSearchOpen(true), []);
  const handleCloseSearch = useCallback(() => setSearchOpen(false), []);
  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleCloseSites = useCallback(() => setSitesOpen(false), []);
  const handleToggleTheme = useCallback(
    () => updateSettings({ theme: themeRef.current === 'dark' ? 'light' : 'dark' }),
    [updateSettings]
  );
  const handleToggleExpand = useCallback(
    () => updateSettings({ topicSheetExpanded: !settingsRef.current.topicSheetExpanded }),
    [updateSettings, settingsRef]
  );
  const handleChangeSiteLinks = useCallback(
    (next: typeof settings.siteLinks) => updateSettings({ siteLinks: next }),
    [updateSettings]
  );
  const handleReloadFeed = useCallback(() => {
    clearPending();
    void feedReload({ force: true });
  }, [clearPending, feedReload]);
  const handleLoadMoreFeed = useCallback(() => {
    void feedLoadMore();
  }, [feedLoadMore]);
  const handleBackToFeed = useCallback(() => navigateFeed('latest', null), [navigateFeed]);
  const handleSelectCategory = useCallback(
    (catId: number) => navigateFeed('category', catId),
    [navigateFeed]
  );
  const handleSelectTag = useCallback(
    (slug: string) => navigateFeed('tag', null, slug),
    [navigateFeed]
  );

  const pinnedCategories = useMemo(() => {
    const pinnedSet = new Set(settings.pinnedCategoryIds);
    return categories
      .filter((c) => c.parent_category_id === null && pinnedSet.has(c.id))
      .slice(0, 8);
  }, [categories, settings.pinnedCategoryIds]);

  const pinnedSites = useMemo(
    () =>
      resolveSiteCatalog(settings.siteLinks, runtime.extraSites)
        .filter((s) => !s.hidden && s.pinned)
        .slice(0, 8),
    [settings.siteLinks, runtime.extraSites]
  );

  const effectiveReaderMode =
    settings.layoutMode === 'split' ? 'split' : settings.readerMode;
  const isSplitActive = effectiveReaderMode === 'split';
  const dimAttrs = getDimensionAttributes(settings);

  useFeatureHost(rootRef, settings, {
    onUpdateSettings: updateSettings,
    onOpenSettings: () => setSettingsOpen((v) => !v),
    onToggleNative: disableTheme,
    onToast: pushToast,
  });

  return (
    <div
      ref={rootRef}
      id={`${prefix}-root`}
      data-ld-theme-root=""
      data-theme={resolvedTheme}
      {...dimAttrs}
      class={`${prefix}-root${settings.lowMemoryMode ? ' is-low-memory' : ''}`}
    >
      <ShellHeader
        user={user}
        categories={categories}
        settings={settings}
        feedKind={feedState.feedKind}
        activeCategoryId={feedState.activeCategoryId}
        activeTagSlug={feedState.activeTagSlug}
        topPeriod={feedState.topPeriod}
        unreadTotal={unreadCounts.all}
        resolvedTheme={resolvedTheme}
        refreshing={feed.refreshing}
        hasSites={hasSites}
        hasSearch={hasSearch}
        onSelectFeed={navigateFeed}
        onOpenSearch={handleOpenSearch}
        onOpenSites={openSitesFromTrigger}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={handleOpenSettings}
      />

      {feed.refreshing && <div class={`${prefix}-refresh-bar`} aria-hidden="true" />}

      <div class={`${prefix}-workspace`}>
        {settings.layoutMode === 'sidebar' && (
          <aside class={`${prefix}-sidebar`} aria-label="侧边导航">
            <div class={`${prefix}-side-group`}>
              <div class={`${prefix}-side-title`}>信息流</div>
              {(
                [
                  { kind: 'latest', label: '最新话题' },
                  { kind: 'top', label: '热门精选' },
                  { kind: 'new', label: '新帖发现' },
                  { kind: 'unread', label: '未读更新' },
                  ...(user ? [{ kind: 'bookmarks' as LdFeedKind, label: '我的书签' }] : []),
                ] as Array<{ kind: LdFeedKind; label: string }>
              ).map((tab) => (
                <button
                  key={tab.kind}
                  type="button"
                  class={`${prefix}-side-item${feedState.feedKind === tab.kind ? ' is-active' : ''}`}
                  onClick={() => navigateFeed(tab.kind, null)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {pinnedCategories.length > 0 && (
              <div class={`${prefix}-side-group`}>
                <div class={`${prefix}-side-title`}>固定版块</div>
                {pinnedCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    class={`${prefix}-side-item${feedState.activeCategoryId === cat.id ? ' is-active' : ''}`}
                    onClick={() => navigateFeed('category', cat.id)}
                  >
                    <span class={`${prefix}-cat-dot`} style={{ backgroundColor: `#${cat.color}` }} />
                    <span>{cat.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div class={`${prefix}-side-group`}>
              <div class={`${prefix}-side-title`}>社区广场</div>
              {(
                [
                  { id: 'apps', label: '🧩 应用广场' },
                  { id: 'leaderboard', label: '🏆 声望排行' },
                  { id: 'badges', label: '🏅 社区徽章' },
                  { id: 'tags', label: '🏷️ 全部标签' },
                ] as Array<{ id: LdCommunityPage; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  class={`${prefix}-side-item${communityPage === item.id ? ' is-active' : ''}`}
                  onClick={() => openCommunityPage(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {hasSites && pinnedSites.length > 0 && (
              <div class={`${prefix}-side-group`}>
                <div class={`${prefix}-side-title`}>
                  <span>生态子站</span>
                  <button
                    type="button"
                    class={`${prefix}-side-more`}
                    onClick={() => openSitesFromTrigger()}
                  >
                    全部
                  </button>
                </div>
                {pinnedSites.map((site) => (
                  <a
                    key={site.id}
                    class={`${prefix}-side-item`}
                    href={resolveSiteHref(site.url)}
                    target={site.openInNewTab !== false ? '_blank' : undefined}
                    rel={site.openInNewTab !== false ? 'noopener noreferrer' : undefined}
                  >
                    <span aria-hidden="true">{site.icon || '🔗'}</span>
                    <span>{site.name}</span>
                  </a>
                ))}
              </div>
            )}
          </aside>
        )}

        <main ref={scrollerRef} class={`${prefix}-scroll`} data-ld-scroller="">
          {communityPage ? (
            <CommunityPageView
              page={communityPage}
              user={user}
              categories={categories}
              onBackToFeed={handleBackToFeed}
              onSelectCategory={handleSelectCategory}
              onSelectTag={handleSelectTag}
              onSwitchPage={openCommunityPage}
            />
          ) : (
            <>
              {pendingCount > 0 && !feed.loading && (
                <div class={`${prefix}-live-banner`}>
                  <button
                    type="button"
                    class={`${prefix}-live-pill`}
                    onClick={handleReloadFeed}
                  >
                    ↑ 有 {pendingCount} 条新动态，点击刷新
                  </button>
                </div>
              )}
              <TopicList
                topics={visibleTopics}
                totalCount={topics.length}
                categories={categoryMap}
                loading={feed.loading}
                loadingMore={feed.loadingMore}
                error={feed.error}
                hasMore={feed.hasMore}
                selectedIndex={selectedIndex}
                activeTopicId={activeTopic?.id ?? null}
                readTopicIds={readTopicIds}
                onOpenTopic={openTopic}
                onPrefetch={prefetch.schedule}
                onEagerPrefetch={prefetch.eager}
                onCancelPrefetch={prefetch.cancel}
                onReload={handleReloadFeed}
                onLoadMore={handleLoadMoreFeed}
              />
            </>
          )}
        </main>

        {isSplitActive && !activeTopic && (
          <section class={`${prefix}-split-placeholder`} aria-label="分屏阅读占位">
            <p>点击左侧任意话题即可在此实时阅读</p>
            <span>支持 J / K 快速切换，⌘K 全局搜索与子站跳转</span>
          </section>
        )}

        <TopicReader
          topicId={activeTopic?.id ?? null}
          topicSlug={activeTopic?.slug}
          initialFloor={activeTopic?.postNumber}
          expanded={settings.topicSheetExpanded}
          readerMode={effectiveReaderMode}
          autoFoldLongCode={settings.autoFoldLongCode}
          capabilities={capabilities}
          user={user}
          showReactions={hasReactions}
          showComposer={hasComposer}
          onToggleExpand={handleToggleExpand}
          onClose={closeTopic}
          onToast={pushToast}
          onLoaded={handleTopicLoaded}
        />
      </div>

      {showBackTop && (
        <button
          type="button"
          class={`${prefix}-back-top`}
          aria-label="返回顶部"
          title="返回顶部"
          onClick={() => scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          ↑
        </button>
      )}

      {hasSites && (
        <SiteLauncher
          open={sitesOpen}
          prefs={settings.siteLinks}
          anchorPos={sitesAnchor}
          onNavigateRoute={handleInternalRoute}
          onClose={handleCloseSites}
          onChangePrefs={handleChangeSiteLinks}
          onToast={pushToast}
        />
      )}

      {hasSearch && (
        <QuickSearch
          open={searchOpen}
          categories={categories}
          loadedTopics={visibleTopics}
          sitePrefs={settings.siteLinks}
          onNavigateRoute={handleInternalRoute}
          onClose={handleCloseSearch}
          onOpenTopic={openTopic}
          onSelectCategory={handleSelectCategory}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          categories={categories}
          onChange={updateSettings}
          onReset={resetSettings}
          onClose={handleCloseSettings}
          onDisable={disableTheme}
        />
      )}

      <FabTools
        settings={settings}
        hasActiveTopic={Boolean(activeTopic)}
        onBackToTop={() => scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
        onOpenSettings={handleOpenSettings}
        onToggleNative={disableTheme}
      />

      <ToastStack toasts={toasts} />
    </div>
  );
}
