import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdSettings,
  LdTopPeriod,
} from '@ld-shared/types/discourse';
import { flushStorage, loadSettings, saveSettings } from '@ld-shared/services/storage';
import { fetchCurrentSession, fetchSiteCategories } from '@ld-shared/services/discourse-api';
import { buildFeedRouteUrl, parseCurrentRoute } from '@ld-shared/router/routes';
import { useDocumentChrome } from '@ld-shared/hooks/useDocumentChrome';
import { useFeedController } from '@ld-shared/hooks/useFeedController';
import { useKeyboardCascade } from '@ld-shared/hooks/useKeyboardCascade';
import { useThemeMode } from '@ld-shared/hooks/useThemeMode';
import { useToasts } from '@ld-shared/hooks/useToasts';
import { useUnreadCounts } from '@ld-shared/hooks/useUnreadCounts';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { ShellHeader } from './components/ShellHeader';
import { TopicList } from './components/TopicList';
import { TopicReader } from './components/TopicReader';
import { ToastStack } from './components/Toast';

/**
 * Working Discourse shell for a new theme.
 *
 * Everything that is not visual lives in `@ld-shared`:
 *   session + taxonomy  → fetchCurrentSession / fetchSiteCategories
 *   route parsing       → parseCurrentRoute / buildFeedRouteUrl
 *   feed lifecycle      → useFeedController (abort, pagination, bookmarks)
 *   theme mode          → useThemeMode (auto/light/dark + low-memory)
 *   unread badge        → useUnreadCounts (visibility-aware polling)
 *   toasts / shortcuts  → useToasts / useKeyboardCascade
 *
 * Replace the markup and the CSS; keep calling the hooks so the theme inherits
 * the same behaviour guarantees as every other theme in this repo.
 */
export function App() {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const baseTitleRef = useRef(document.title || runtime.brand.name);

  const [settings, setSettings] = useState<LdSettings>(() => loadSettings());
  const resolvedTheme = useThemeMode(settings);
  const { toasts, pushToast } = useToasts();

  const [user, setUser] = useState<LdCurrentUser | null>(null);
  const [categories, setCategories] = useState<LdCategory[]>([]);
  const [openTopicId, setOpenTopicId] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const userRef = useRef<LdCurrentUser | null>(user);
  userRef.current = user;
  const themeRef = useRef(resolvedTheme);
  themeRef.current = resolvedTheme;

  const updateSettings = useCallback((patch: Partial<LdSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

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

  // Deep links: the first render starts from the URL, not from `latest`.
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
      openTopicId: route.topicId,
    };
  }, []);
  const [pendingTopicId, setPendingTopicId] = useState<number | null>(initialRoute.openTopicId);

  const feed = useFeedController({
    initial: initialRoute.initial,
    initialCategorySlug: initialRoute.initialCategorySlug,
    categoryMap,
    onError: pushToast,
    resolveUsername: () => userRef.current?.username || undefined,
  });

  const { topics } = feed;

  useEffect(() => {
    if (pendingTopicId === null) return;
    setOpenTopicId(pendingTopicId);
    setPendingTopicId(null);
  }, [pendingTopicId]);

  // Keep `/latest`, `/top?period=`, `/c/...`, `/tag/...` in step with the shell.
  const navigateFeed = useCallback(
    (kind: LdFeedKind, categoryId?: number | null, tagSlug?: string, period?: LdTopPeriod) => {
      if (categoryId) feed.setCategory(categoryId);
      else if (tagSlug) feed.setTag(tagSlug);
      else {
        feed.setFeedKind(kind);
        if (period) feed.setTopPeriod(period);
      }
      const url = buildFeedRouteUrl(kind, {
        categoryId: categoryId ?? null,
        categorySlug: categoryMap.get(categoryId ?? -1)?.slug,
        tagSlug,
        topPeriod: period ?? feed.state.topPeriod,
      });
      if (location.pathname + location.search !== url) {
        history.pushState({ ldTheme: runtime.id }, '', url);
      }
    },
    [categoryMap, feed, runtime.id]
  );

  useDocumentChrome({
    title: baseTitleRef,
    brandName: runtime.brand.name,
    activeTopic: openTopicId ? { id: openTopicId } : null,
    topics,
  });

  const openTopic = useCallback((topicId: number) => {
    setOpenTopicId(topicId);
  }, []);
  const closeTopic = useCallback(() => setOpenTopicId(null), []);

  useKeyboardCascade({
    hasOverlay: Boolean(openTopicId),
    hasTopic: Boolean(openTopicId),
    onEscape: () => {
      if (!openTopicId) return false;
      closeTopic();
      return true;
    },
    onDisableTheme: () => {
      updateSettings({ enabled: false });
      flushStorage();
      location.reload();
    },
    onToggleSpotlight: () => pushToast('在 App.tsx 里接你的搜索浮层'),
    onOpenSpotlight: () => pushToast('在 App.tsx 里接你的搜索浮层'),
    onToggleTheme: () =>
      updateSettings({ theme: themeRef.current === 'dark' ? 'light' : 'dark' }),
    onRefreshFeed: () => {
      void feed.reload({ force: true });
      pushToast('已刷新列表');
    },
    onMoveSelection: (delta) =>
      setSelectedIndex((i) => {
        if (topics.length === 0) return -1;
        return Math.max(0, Math.min(topics.length - 1, i + delta));
      }),
    onOpenSelection: () => {
      const hit = topics[selectedIndex];
      if (hit) openTopic(hit.id);
    },
    onPrevTopic: () => {},
    onNextTopic: () => {},
    onToggleExpand: () => {},
  });

  return (
    <div
      id={`${prefix}-root`}
      data-ld-theme-root=""
      data-theme={resolvedTheme}
      class={`${prefix}-root${settings.lowMemoryMode ? ' is-low-memory' : ''}`}
    >
      <ShellHeader
        user={user}
        categories={categories}
        feedKind={feed.state.feedKind}
        activeCategoryId={feed.state.activeCategoryId}
        activeTagSlug={feed.state.activeTagSlug}
        topPeriod={feed.state.topPeriod}
        unreadTotal={unreadCounts.all}
        resolvedTheme={resolvedTheme}
        onSelectFeed={navigateFeed}
        onToggleTheme={() =>
          updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })
        }
        onSettings={() => pushToast('在 src/components/ShellHeader.tsx 里接你的设置面板')}
      />

      <main class={`${prefix}-scroll`} data-ld-scroller="">
        <TopicList
          topics={topics}
          categories={categoryMap}
          loading={feed.loading}
          loadingMore={feed.loadingMore}
          error={feed.error}
          hasMore={feed.hasMore}
          selectedIndex={selectedIndex}
          onOpenTopic={openTopic}
          onReload={() => void feed.reload({ force: true })}
          onLoadMore={() => void feed.loadMore()}
        />
      </main>

      <TopicReader topicId={openTopicId} onClose={closeTopic} onToast={pushToast} />

      <ToastStack toasts={toasts} />
    </div>
  );
}
