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
import {
  clearCfChallenge,
  isCfChallengeActive,
  openCfVerificationPage,
  subscribeCfChallenge,
} from '../../../../shared/services/http';
import {
  applyPostsMarkedRead,
  collectVisiblePostNumbers,
  computeTopicReadPatch,
  createReadTracker,
  isTopicUnread,
} from '../../../../shared/features/read-track';
import { Scope } from '../../../../shared/runtime/scope';
import { filterTopicList } from '../../../../shared/services/filters';
import { loadReadMap, markTopicRead } from '../../../../shared/services/storage';
import { useFeedController } from '../../../../shared/hooks/useFeedController';
import { useSettings } from '../../../../shared/hooks/useSettings';
import { useSiteCapabilities } from '../../../../shared/hooks/useSiteCapabilities';
import { useToasts } from '../../../../shared/hooks/useToasts';
import { useTopicPrefetch } from '../../../../shared/hooks/useTopicPrefetch';
import { useTopicReader } from '../../../../shared/hooks/useTopicReader';
import { useAutoReader } from '../../../../shared/hooks/useAutoReader';
import { useFeatureHost } from '../../../../shared/features/host';
import { enhanceDiscourseProse } from '../../../../shared/utils/rich-render';
import {
  groupCategoriesHierarchy,
  resolveActiveCategoryContext,
} from '../../../../shared/utils/categories';
import { detectHostColorMode } from '../slot-engine';
import type {
  ExtensionMessage,
  HostRelayState,
  HostRelayTopic,
  ReadLaterItem,
} from '../../types';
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
  initialTopic?: HostRelayTopic;
  windowScroll?: boolean;
  onExit: () => void;
}

export function useHostForum({
  rootRef,
  scrollRef,
  apiOrigin,
  initialTopic,
  windowScroll = false,
  onExit,
}: UseHostForumOptions) {
  const [hostTheme, setHostTheme] = useState<'light' | 'dark'>(() => detectHostColorMode());
  const [categories, setCategories] = useState<LdCategory[]>([]);
  const [activeTopic, setActiveTopic] = useState<{ id: number; slug?: string; postNumber?: number } | null>(
    () => (initialTopic ? { id: initialTopic.id, slug: initialTopic.slug, postNumber: initialTopic.postNumber } : null)
  );
  const [readMap, setReadMap] = useState(() => loadReadMap());
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [replyText, setReplyTextState] = useState('');
  const [replying, setReplying] = useState(false);
  const [cfPaused, setCfPaused] = useState(() => isCfChallengeActive());
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [expandedSpamIds, setExpandedSpamIds] = useState<Set<number>>(() => new Set());
  const [revealedBanIds, setRevealedBanIds] = useState<Set<number>>(() => new Set());
  const [readLaterIds, setReadLaterIds] = useState<Set<number>>(() => new Set());

  const draftsRef = useRef<Record<string, string>>({});
  const pendingScrollRestoreRef = useRef<number | null>(null);
  const relayHydratedRef = useRef(false);
  const relayTimerRef = useRef<number | null>(null);

  const { settings, update: updateSettings, reset: resetSettings, settingsRef } = useSettings();
  const { toasts, pushToast } = useToasts();
  const { capabilities, user, refresh: refreshSession } = useSiteCapabilities();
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

  const categoryHierarchy = useMemo(() => groupCategoriesHierarchy(categories), [categories]);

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
      if (!userRef.current) {
        setReadMap(markTopicRead(detail.id, detail.posts_count));
      }
    },
  });

  const activeTopicRef = useRef(activeTopic);
  activeTopicRef.current = activeTopic;
  const feedStateRef = useRef(feed.state);
  feedStateRef.current = feed.state;
  const topicsRef = useRef(feed.topics);
  topicsRef.current = feed.topics;
  const readerRef = useRef(reader);
  readerRef.current = reader;

  const markPostsConfirmedRead = useCallback(
    (tid: number, postNums: readonly number[]) => {
      if (!tid || postNums.length === 0) return;
      if (activeTopicRef.current?.id === tid) {
        readerRef.current.setPosts((prev) => applyPostsMarkedRead(prev, postNums));
      }
      const curTopic = topicsRef.current.find((t) => t.id === tid);
      const patch = computeTopicReadPatch(curTopic, postNums, {
        atEnd: readerRef.current.atEnd,
        maxLoadedPostNumber: readerRef.current.lastLoadedFloor,
      });
      if (patch) {
        feed.patchTopic(tid, patch);
      }
      const maxNum = postNums.reduce((m, n) => (n > m ? n : m), 0);
      setReadMap(markTopicRead(tid, Math.max(curTopic?.posts_count || 0, maxNum)));
    },
    [feed]
  );
  const markPostsConfirmedReadRef = useRef(markPostsConfirmedRead);
  markPostsConfirmedReadRef.current = markPostsConfirmedRead;

  // Real Discourse screen-track timings in workplace hosts (marks posts read ONLY on HTTP 2xx OK)
  useEffect(() => {
    const scope = new Scope();
    createReadTracker({
      scope,
      getTopicId: () => activeTopicRef.current?.id ?? null,
      isEnabled: () => Boolean(settingsRef.current.syncReadTimings && userRef.current),
      scrollTarget: windowScroll ? window : scrollRef.current || window,
      getVisiblePostNumbers: () => collectVisiblePostNumbers(rootRef.current),
      onMarkedRead: (tid, postNums) => markPostsConfirmedReadRef.current(tid, postNums),
      onSyncFailed: ({ cfBlocked }) => {
        if (cfBlocked) pushToast('已读状态同步被 Cloudflare 拦截，过盾后将自动补报', 'warning');
      },
    });
    return () => scope.dispose();
  }, [rootRef, scrollRef, settingsRef, windowScroll]);

  // Auto-resume smoothly when user finishes verifying on a real linux.do tab
  useEffect(() => {
    const onCleared = () => {
      setCfPaused(false);
      setSessionError(null);
      refreshSession();
      const curReader = readerRef.current;
      if (activeTopicRef.current) {
        if (curReader.error && curReader.posts.length === 0) curReader.reload();
        else if (curReader.autoLoadPaused) void curReader.loadMore({ manual: true });
      }
      else feed.reload();
    };
    window.addEventListener('ld:ext-cf-cleared', onCleared);
    return () => window.removeEventListener('ld:ext-cf-cleared', onCleared);
  }, [feed, refreshSession]);

  const getCurrentScrollTop = useCallback((): number => {
    if (windowScroll) return Math.max(0, Math.round(window.scrollY || 0));
    return Math.max(0, Math.round(scrollRef.current?.scrollTop || 0));
  }, [scrollRef, windowScroll]);

  const detectCurrentFloor = useCallback((): number | undefined => {
    const root = rootRef.current;
    if (!root) return activeTopicRef.current?.postNumber;
    const posts = root.querySelectorAll<HTMLElement>('[data-post-number]');
    if (posts.length === 0) return activeTopicRef.current?.postNumber;
    const anchorTop = windowScroll
      ? 120
      : (scrollRef.current?.getBoundingClientRect().top ?? 0) + 80;
    let best: number | undefined;
    posts.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top <= anchorTop + 40) {
        const n = Number(el.getAttribute('data-post-number'));
        if (Number.isFinite(n) && n > 0) best = n;
      }
    });
    return best ?? activeTopicRef.current?.postNumber;
  }, [rootRef, scrollRef, windowScroll]);

  const flushRelayNow = useCallback(() => {
    if (!relayHydratedRef.current) return;
    if (relayTimerRef.current !== null) {
      window.clearTimeout(relayTimerRef.current);
      relayTimerRef.current = null;
    }
    const topic = activeTopicRef.current;
    const relay: HostRelayState = {
      feedKind: feedStateRef.current.feedKind || 'latest',
      activeCategoryId: feedStateRef.current.activeCategoryId ?? null,
      activeTopic: topic
        ? {
            id: topic.id,
            slug: topic.slug || readerRef.current.detail?.slug,
            title: readerRef.current.detail?.title,
            postNumber: detectCurrentFloor(),
          }
        : null,
      scrollTop: getCurrentScrollTop(),
      drafts: { ...draftsRef.current },
      updatedAt: Date.now(),
    };
    void chrome.runtime
      .sendMessage({ type: 'LD_SET_RELAY', relay } satisfies ExtensionMessage)
      .catch(() => {});
  }, [detectCurrentFloor, getCurrentScrollTop]);

  const scheduleRelaySave = useCallback(() => {
    if (!relayHydratedRef.current) return;
    if (relayTimerRef.current !== null) window.clearTimeout(relayTimerRef.current);
    relayTimerRef.current = window.setTimeout(() => {
      relayTimerRef.current = null;
      flushRelayNow();
    }, 400);
  }, [flushRelayNow]);

  const setReplyText = useCallback(
    (next: string | ((prev: string) => string)) => {
      setReplyTextState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        const tid = activeTopicRef.current?.id;
        if (tid) {
          const key = String(tid);
          if (resolved.trim()) draftsRef.current[key] = resolved;
          else delete draftsRef.current[key];
          scheduleRelaySave();
        }
        return resolved;
      });
    },
    [scheduleRelaySave]
  );

  // Hydrate cross-site relay state & drafts from extension-isolated chrome.storage.local
  useEffect(() => {
    let alive = true;
    void chrome.runtime
      .sendMessage({ type: 'LD_GET_RELAY' } satisfies ExtensionMessage)
      .then((res: { ok?: boolean; relay?: HostRelayState | null } | undefined) => {
        if (!alive) return;
        const relay = res?.ok ? res.relay : null;
        if (relay) {
          draftsRef.current = { ...(relay.drafts || {}) };
          if (!initialTopic) {
            if (relay.feedKind && relay.feedKind !== 'latest' || relay.activeCategoryId !== null) {
              feed.applyRoute({
                feedKind: (relay.feedKind as LdFeedKind) || 'latest',
                activeCategoryId: relay.activeCategoryId ?? null,
                activeTagSlug: undefined,
                topPeriod: feed.state.topPeriod,
              });
            }
            if (relay.activeTopic && relay.activeTopic.id > 0) {
              setActiveTopic({
                id: relay.activeTopic.id,
                slug: relay.activeTopic.slug,
                postNumber: relay.activeTopic.postNumber,
              });
              setReplyTextState(draftsRef.current[String(relay.activeTopic.id)] || '');
              pendingScrollRestoreRef.current = relay.scrollTop || 0;
            }
          } else {
            setReplyTextState(draftsRef.current[String(initialTopic.id)] || '');
          }
        }
        relayHydratedRef.current = true;
      })
      .catch(() => {
        relayHydratedRef.current = true;
      });
    return () => {
      alive = false;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep reply composer text synced to current topic's draft & persist topic/feed switches
  useEffect(() => {
    if (activeTopic?.id) {
      setReplyTextState(draftsRef.current[String(activeTopic.id)] || '');
    } else {
      setReplyTextState('');
    }
    scheduleRelaySave();
  }, [activeTopic?.id, feed.state.feedKind, feed.state.activeCategoryId, scheduleRelaySave]);

  // Restore saved scroll offset once posts arrive after cross-site relay resume
  useEffect(() => {
    if (pendingScrollRestoreRef.current === null || reader.loading || reader.posts.length === 0) return;
    const targetScroll = pendingScrollRestoreRef.current;
    pendingScrollRestoreRef.current = null;
    if (targetScroll > 0) {
      requestAnimationFrame(() => {
        if (windowScroll) window.scrollTo(0, targetScroll);
        else if (scrollRef.current) scrollRef.current.scrollTop = targetScroll;
      });
    }
  }, [reader.loading, reader.posts.length, scrollRef, windowScroll]);

  // Flush exact floor, scroll position & draft immediately before unmount (Alt+M / Alt+B)
  useEffect(() => () => flushRelayNow(), [flushRelayNow]);

  const expandGap = useCallback(
    async (gap: PostStreamGap, edge: 'start' | 'end' = 'start') => {
      const scroller = scrollRef.current;
      const prevHeight =
        edge === 'end'
          ? windowScroll
            ? document.documentElement.scrollHeight
            : scroller?.scrollHeight || 0
          : 0;
      const loaded = await readerRef.current.loadGap(gap.ids, edge);
      if (loaded > 0 && edge === 'end' && prevHeight > 0) {
        requestAnimationFrame(() => {
          if (windowScroll) {
            const delta = document.documentElement.scrollHeight - prevHeight;
            if (delta > 0) window.scrollBy(0, delta);
          } else if (scroller) {
            const delta = scroller.scrollHeight - prevHeight;
            if (delta > 0) scroller.scrollTop += delta;
          }
        });
      }
    },
    [scrollRef, windowScroll]
  );

  // Automatic sequential pagination near bottom + debounced relay scroll tracking
  useEffect(() => {
    const target: Window | HTMLElement | null = windowScroll ? window : scrollRef.current;
    if (!target || !activeTopic) return;
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        scheduleRelaySave();
        const cur = readerRef.current;
        if (cur.loading || cur.loadingMore || cur.atEnd || cur.autoLoadPaused || cur.trailingCount <= 0) {
          return;
        }
        const remaining = windowScroll
          ? document.documentElement.scrollHeight - (window.scrollY + window.innerHeight)
          : (scrollRef.current?.scrollHeight || 0) -
            ((scrollRef.current?.scrollTop || 0) + (scrollRef.current?.clientHeight || 0));
        if (remaining <= 320) void cur.loadMore();
      });
    };
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      target.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [scrollRef, activeTopic, windowScroll, scheduleRelaySave]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (reader.posts.length > 0) {
      enhanceDiscourseProse(root, {
        autoFoldLongCode: settings.autoFoldLongCode,
        origin: apiOrigin,
        isWorkplaceHost: true,
        hideRawPolls: settings.pollsEnabled,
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

  // Intercept internal Discourse links (topics, same-topic floors, categories, tags,
  // footnotes & lightboxes) so user ALWAYS stays inside the real work site
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';

      // Footnote anchor jumps inside scrollable reader pane
      if (href.startsWith('#fn') || a.classList.contains('footnote-ref') || a.classList.contains('footnote-backref')) {
        const id = href.replace(/^#/, '');
        if (id) {
          const target = root.querySelector(`[id="${CSS.escape(id)}"]`);
          if (target) {
            e.preventDefault();
            e.stopPropagation();
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
        return;
      }

      // Prevent `a.lightbox` from navigating workplace tab to linux.do/uploads/...
      if (a.classList.contains('lightbox')) {
        e.preventDefault();
        return;
      }

      const topicMatch = href.match(
        /^(?:https?:\/\/(?:www\.)?(?:linux\.do|idcflare\.com))?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i
      );
      if (topicMatch) {
        e.preventDefault();
        e.stopPropagation();
        const tid = Number(topicMatch[1]);
        const pnum = topicMatch[2] ? Number(topicMatch[2]) : undefined;
        if (tid > 0) {
          if (activeTopicRef.current?.id === tid && pnum) {
            void readerRef.current.jumpToFloor(pnum).then(() => {
              requestAnimationFrame(() => {
                const el = root.querySelector(
                  `[data-post-number="${pnum}"], [data-ld-post-number="${pnum}"]`
                );
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              });
            });
          } else {
            setActiveTopic({ id: tid, postNumber: pnum });
          }
        }
        return;
      }

      const catMatch = href.match(
        /^(?:https?:\/\/(?:www\.)?(?:linux\.do|idcflare\.com))?\/c\/.+?\/(\d+)(?:\/|$|[?#])/i
      );
      if (catMatch) {
        const cid = Number(catMatch[1]);
        if (cid > 0) {
          e.preventDefault();
          e.stopPropagation();
          setActiveTopic(null);
          feed.applyRoute({
            feedKind: 'category',
            activeCategoryId: cid,
            activeTagSlug: undefined,
            topPeriod: feed.state.topPeriod,
          });
        }
        return;
      }

      const tagMatch = href.match(
        /^(?:https?:\/\/(?:www\.)?(?:linux\.do|idcflare\.com))?\/tag\/([^/?#]+)/i
      );
      if (tagMatch) {
        const slug = decodeURIComponent(tagMatch[1]);
        if (slug) {
          e.preventDefault();
          e.stopPropagation();
          setActiveTopic(null);
          feed.applyRoute({
            feedKind: 'tag',
            activeCategoryId: null,
            activeTagSlug: slug,
            topPeriod: feed.state.topPeriod,
          });
        }
      }
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [rootRef, feed]);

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
      const explicitPostNumber = 'postNumber' in topic ? topic.postNumber : undefined;
      const listItem =
        explicitPostNumber === undefined ? topicsRef.current.find((t) => t.id === topic.id) : undefined;
      const unreadFloor =
        listItem && listItem.last_read_post_number && listItem.last_read_post_number > 0 && isTopicUnread(listItem)
          ? listItem.last_read_post_number
          : undefined;
      setActiveTopic({
        id: topic.id,
        slug: topic.slug,
        postNumber: explicitPostNumber ?? unreadFloor,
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

  useEffect(() => {
    let alive = true;
    void chrome.runtime
      .sendMessage({ type: 'LD_GET_READ_LATER' } satisfies ExtensionMessage)
      .then((res: { ok?: boolean; items?: ReadLaterItem[] } | undefined) => {
        if (alive && res?.ok && Array.isArray(res.items)) {
          setReadLaterIds(new Set(res.items.map((x) => x.id)));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const toggleReadLater = useCallback(
    async (item: { id: number; slug?: string; title: string; categoryName?: string; postsCount?: number }) => {
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'LD_TOGGLE_READ_LATER',
          item,
        } satisfies ExtensionMessage)) as { ok?: boolean; saved?: boolean; items?: ReadLaterItem[] } | undefined;
        if (res?.ok && Array.isArray(res.items)) {
          setReadLaterIds(new Set(res.items.map((x) => x.id)));
          pushToast(res.saved ? '已加入本地稍后阅读' : '已移出稍后阅读', 'success');
        }
      } catch {
        pushToast('更新稍后阅读失败', 'error');
      }
    },
    [pushToast]
  );

  const openCfVerify = useCallback(() => {
    openCfVerificationPage(apiOrigin);
    pushToast('已打开原站过盾验证页，完成勾选后将自动恢复');
  }, [apiOrigin, pushToast]);

  const retrySession = useCallback(() => {
    setSessionError(null);
    setCfPaused(false);
    clearCfChallenge({ clearUpstream: true, origin: apiOrigin });
    refreshSession();
    if (activeTopic) reader.reload();
    else feed.reload({ force: true });
  }, [activeTopic, apiOrigin, feed, reader, refreshSession]);

  const autoReader = useAutoReader({
    getActiveTopicId: () => activeTopicRef.current?.id ?? null,
    getTopics: () => topicsRef.current,
    getReader: () => readerRef.current,
    getScrollContainer: () => (windowScroll ? null : scrollRef.current),
    getPostRoot: () => rootRef.current,
    openTopic,
    onPostsMarkedRead: (tid, nums) => markPostsConfirmedReadRef.current(tid, nums),
    apiOrigin,
    autoOpenCfVerify: settings.autoOpenCfVerify,
    onToggleAutoOpenCfVerify: (next) => updateSettings({ autoOpenCfVerify: next }),
    onToast: pushToast,
  });

  const opUsername = reader.posts[0]?.username || reader.detail?.posts?.[0]?.username || '';

  const categoryContext = useMemo(
    () => resolveActiveCategoryContext(feed.state.activeCategoryId, categoryHierarchy, categoryMap),
    [feed.state.activeCategoryId, categoryHierarchy, categoryMap]
  );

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
    categoryHierarchy,
    categoryContext,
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
    openCfVerify,
    retrySession,
    markPostsConfirmedRead,
    autoReader,
    expandedSpamIds,
    setExpandedSpamIds,
    revealedBanIds,
    setRevealedBanIds,
    readLaterIds,
    toggleReadLater,
    toasts,
    pushToast,
  };
}
