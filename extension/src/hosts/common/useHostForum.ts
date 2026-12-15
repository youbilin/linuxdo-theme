/* ==========================================================================
   Shared Headless Forum Hook for All Embedded Real-Site Host Views
   - Zero URL bar mutation, zero document.title mutation, zero favicon mutation.
   - Reuses full @ld-shared capabilities: feed, sequential pagination + PostGapBar,
     prose enhancements, FeatureHost (16 features), honest Cloudflare pause banner,
     reply composer, QuickSearch, SettingsPanel, NotificationPopover.
   ========================================================================== */

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LdCategory, LdFeedKind, LdTopicDetail, LdTopicListItem } from '../../../../shared/types/discourse';
import type { PostStreamGap } from '../../../../shared/utils/post-stream';
import { apiCreateReply, fetchSiteCategories } from '../../../../shared/services/discourse-api';
import { isCfChallengeActive, subscribeCfChallenge } from '../../../../shared/services/http';
import { filterTopicList } from '../../../../shared/services/filters';
import { loadReadMap, markTopicRead } from '../../../../shared/services/storage';
import { useFeedController } from '../../../../shared/hooks/useFeedController';
import { useSettings } from '../../../../shared/hooks/useSettings';
import { useSiteCapabilities } from '../../../../shared/hooks/useSiteCapabilities';
import { useToasts } from '../../../../shared/hooks/useToasts';
import { useTopicPrefetch } from '../../../../shared/hooks/useTopicPrefetch';
import { useTopicReader } from '../../../../shared/hooks/useTopicReader';
import { useFeatureHost } from '../../../../shared/features/host';
import { enhanceDiscourseProse } from '../../../../shared/utils/rich-render';
import { detectHostColorMode } from '../slot-engine';
import {
  clearMediaProxyCache,
  hydrateProxiedImages,
  rewriteCookedForHost,
} from './media-proxy';

export function rewriteCookedUrls(html: string, origin: string): string {
  return rewriteCookedForHost(html, origin);
}

export interface UseHostForumOptions {
  rootRef: { current: HTMLElement | null };
  scrollRef: { current: HTMLElement | null };
  apiOrigin: string;
  onExit: () => void;
}

export function useHostForum({ rootRef, scrollRef, apiOrigin, onExit }: UseHostForumOptions) {
  const [hostTheme, setHostTheme] = useState<'light' | 'dark'>(() => detectHostColorMode());
  const [categories, setCategories] = useState<LdCategory[]>([]);
  const [activeTopic, setActiveTopic] = useState<{ id: number; slug?: string; postNumber?: number } | null>(null);
  const [readMap, setReadMap] = useState(() => loadReadMap());
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [cfPaused, setCfPaused] = useState(() => isCfChallengeActive());
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [expandedSpamIds, setExpandedSpamIds] = useState<Set<number>>(() => new Set());
  const [revealedBanIds, setRevealedBanIds] = useState<Set<number>>(() => new Set());

  const { settings, update: updateSettings, reset: resetSettings } = useSettings();
  const { toasts, pushToast } = useToasts();
  const { capabilities, user } = useSiteCapabilities();
  const userRef = useRef(user);
  userRef.current = user;

  // Sync host dark/light mode live
  useEffect(() => {
    const sync = () => setHostTheme(detectHostColorMode());
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-color-mode', 'data-theme', 'theme-mode', 'class'],
    });
    if (document.body) {
      obs.observe(document.body, {
        attributes: true,
        attributeFilter: ['data-theme', 'theme-mode', 'class'],
      });
    }
    return () => obs.disconnect();
  }, []);

  useEffect(() => subscribeCfChallenge((active) => setCfPaused(active)), []);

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

  const handleApiError = useCallback(
    (msg: string, tone?: 'error' | 'warning') => {
      if (/cloudflare|人机验证|登录状态|401/i.test(msg)) {
        setSessionError(msg);
      }
      pushToast(msg, tone || 'error');
    },
    [pushToast]
  );

  const feed = useFeedController({
    initial: { feedKind: 'latest', activeCategoryId: null, activeTagSlug: undefined, topPeriod: 'weekly' },
    categoryMap,
    onError: (msg) => handleApiError(msg, 'error'),
    resolveUsername: () => userRef.current?.username || undefined,
  });

  useEffect(() => {
    feed.adaptForSession(user?.username);
  }, [user?.username, feed.adaptForSession]);

  const prefetch = useTopicPrefetch({ disabled: settings.lowMemoryMode });

  const readTopicIds = useMemo(() => {
    const set = new Set<number>();
    for (const id of Object.keys(readMap)) {
      const n = Number(id);
      if (Number.isFinite(n) && n > 0) set.add(n);
    }
    return set;
  }, [readMap]);

  const visibleTopics = useMemo(
    () =>
      filterTopicList(feed.topics, settings, {
        readTopicIds,
        activeCategoryId: feed.state.activeCategoryId,
      }).visible,
    [feed.topics, settings, readTopicIds, feed.state.activeCategoryId]
  );

  const reader = useTopicReader({
    topicId: activeTopic?.id ?? null,
    initialPostNumber: activeTopic?.postNumber,
    onError: handleApiError,
    onLoaded: (detail: LdTopicDetail) => {
      setSessionError(null);
      setReadMap(markTopicRead(detail.id, detail.posts_count));
    },
  });

  const readerRef = useRef(reader);
  readerRef.current = reader;

  const expandGap = useCallback(
    async (gap: PostStreamGap, edge: 'start' | 'end' = 'start') => {
      const scroller = scrollRef.current;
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

  // Automatic sequential pagination near bottom of embedded scroller
  useEffect(() => {
    const scroller = scrollRef.current;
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
        if (remaining <= 300) void cur.loadMore();
      });
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [scrollRef, activeTopic]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (reader.posts.length > 0) {
      enhanceDiscourseProse(root, {
        autoFoldLongCode: settings.autoFoldLongCode,
        onToast: pushToast,
      });
    }
    hydrateProxiedImages(root, {
      apiOrigin,
      hidePostImages: settings.hidePostImages,
      hideAvatars: settings.hideAvatars,
    });
  }, [rootRef, reader.posts, visibleTopics, apiOrigin, settings.autoFoldLongCode, settings.hidePostImages, settings.hideAvatars, pushToast]);

  // When hidePostImages is enabled and the user clicks a placeholder to reveal one image,
  // hydrate that newly revealed image through the SW media proxy on demand.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onRevealClick = () => {
      requestAnimationFrame(() => {
        if (!root.isConnected) return;
        hydrateProxiedImages(root, {
          apiOrigin,
          hidePostImages: settings.hidePostImages,
          hideAvatars: settings.hideAvatars,
        });
      });
    };
    root.addEventListener('click', onRevealClick, true);
    return () => root.removeEventListener('click', onRevealClick, true);
  }, [rootRef, apiOrigin, settings.hidePostImages, settings.hideAvatars]);

  useEffect(() => () => clearMediaProxyCache(), []);

  useFeatureHost(rootRef, settings, {
    onUpdateSettings: updateSettings,
    onOpenSettings: () => setSettingsOpen((v) => !v),
    onToggleNative: onExit,
    onJumpToPost: (n) => void reader.jumpToFloor(n),
    onToast: pushToast,
  });

  // Intercept internal Discourse topic links so user stays inside the real work site
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      const m = href.match(/^(?:https?:\/\/(?:www\.)?(?:linux\.do|idcflare\.com))?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i);
      if (m) {
        e.preventDefault();
        e.stopPropagation();
        const tid = Number(m[1]);
        const pnum = m[2] ? Number(m[2]) : undefined;
        if (tid > 0) setActiveTopic({ id: tid, postNumber: pnum });
      }
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [rootRef]);

  const navigateFeed = useCallback(
    (kind: LdFeedKind, categoryId: number | null = null) => {
      setActiveTopic(null);
      feed.applyRoute({
        feedKind: kind,
        activeCategoryId: categoryId,
        activeTagSlug: undefined,
        topPeriod: feed.state.topPeriod,
      });
    },
    [feed]
  );

  const openTopic = useCallback(
    (topic: Pick<LdTopicListItem, 'id' | 'slug'> | { id: number; slug?: string; postNumber?: number }) => {
      setActiveTopic({
        id: topic.id,
        slug: topic.slug,
        postNumber: 'postNumber' in topic ? topic.postNumber : undefined,
      });
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    },
    [scrollRef]
  );

  const handleSendReply = useCallback(async (): Promise<boolean> => {
    if (!reader.detail || !replyText.trim() || replying) return false;
    setReplying(true);
    try {
      const res = await apiCreateReply({
        topicId: reader.detail.id,
        raw: replyText.trim(),
      });
      if (res?.post) {
        const created = res.post;
        reader.setPosts((prev) => (prev.some((p) => p.id === created.id) ? prev : [...prev, created]));
      }
      setReplyText('');
      pushToast('已发送', 'success');
      return true;
    } catch (err) {
      handleApiError(err instanceof Error ? err.message : '发送失败', 'error');
      return false;
    } finally {
      setReplying(false);
    }
  }, [handleApiError, pushToast, reader, replyText, replying]);

  const retrySession = useCallback(() => {
    setSessionError(null);
    setCfPaused(false);
    if (activeTopic) reader.reload();
    else feed.reload();
  }, [activeTopic, feed, reader]);

  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';

  return {
    apiOrigin,
    hostTheme,
    settings,
    updateSettings,
    resetSettings,
    capabilities,
    user,
    categories,
    categoryMap,
    feed,
    visibleTopics,
    readTopicIds,
    prefetch,
    activeTopic,
    setActiveTopic,
    reader,
    expandGap,
    opUsername,
    navigateFeed,
    openTopic,
    searchOpen,
    setSearchOpen,
    settingsOpen,
    setSettingsOpen,
    notifOpen,
    setNotifOpen,
    replyText,
    setReplyText,
    replying,
    handleSendReply,
    cfPaused,
    sessionError,
    retrySession,
    expandedSpamIds,
    setExpandedSpamIds,
    revealedBanIds,
    setRevealedBanIds,
    toasts,
    pushToast,
  };
}
