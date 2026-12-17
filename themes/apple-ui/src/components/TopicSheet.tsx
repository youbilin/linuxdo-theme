import { Fragment } from 'preact';
import { memo } from '@ld-shared/utils/memo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LdCategory, LdCurrentUser, LdPostItem, LdSettings, LdTopicDetail } from '@ld-shared/types/discourse';
import { fetchTopicSummary, type LdTopicSummaryResult } from '@ld-shared/services/discourse-api';
import { applyPostsMarkedRead, collectVisiblePostNumbers, createReadTracker } from '@ld-shared/features/read-track';
import { Scope } from '@ld-shared/runtime/scope';
import { useSiteCapabilities } from '@ld-shared/hooks/useSiteCapabilities';
import { useTopicReader, type TopicReaderController } from '@ld-shared/hooks/useTopicReader';
import { parseSameSiteLink, syncTopicFloorUrl } from '@ld-shared/router/routes';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { stripHtml } from '@ld-shared/utils/format';
import { scrollFloorIntoView } from '@ld-shared/utils/post-stream';
import { buildTopicMarkdown, downloadMarkdown } from '@ld-shared/utils/export-md';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import { QuotePopover } from '@ld-shared/ui/QuotePopover';
import { TopicSheetHeader, InPostSearch } from './topic/TopicSheetHeader';
import { TopicArticleHeader } from './topic/TopicArticleHeader';
import { JumpBar } from './topic/JumpBar';
import { PostGapDivider } from './topic/PostGapDivider';
import { ReaderTail } from './topic/ReaderTail';
import { ReaderState } from './topic/ReaderState';
import { SolutionBox } from './topic/SolutionBox';
import { usePostActions } from './topic/usePostActions';
import { TopicPostCard } from './TopicPostCard';
import { ReplyDock, type ReplyTarget } from './ReplyDock';

export interface TopicSheetReaderBridge {
  reader: TopicReaderController;
  scrollEl: HTMLElement | null;
  bodyEl: HTMLElement | null;
}

interface TopicSheetProps {
  topicId: number | null;
  initialPostNumber?: number;
  user: LdCurrentUser | null;
  categoryMap: Map<number, LdCategory>;
  settings: LdSettings;
  hasPrev: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrevTopic: () => void;
  onNextTopic: () => void;
  focusReader: boolean;
  onToggleFocusReader: () => void;
  autoReadRunning?: boolean;
  onToggleAutoRead?: () => void;
  onToggleExpand: () => void;
  onSelectCategory: (catId: number) => void;
  onSelectTag: (slug: string) => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onOpenProfile: (username: string) => void;
  onOpenImages: (images: string[], index: number) => void;
  onTopicLoaded: (detail: LdTopicDetail) => void;
  onPostsMarkedRead?: (topicId: number, postNumbers: number[]) => void;
  readerBridgeRef?: { current: TopicSheetReaderBridge | null };
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

export const TopicSheet = memo(function TopicSheet(props: TopicSheetProps) {
  const {
    topicId, initialPostNumber, user, categoryMap, settings, hasPrev, hasNext,
    onClose, onPrevTopic, onNextTopic, focusReader, onToggleFocusReader, autoReadRunning, onToggleAutoRead, onToggleExpand,
    onSelectCategory, onSelectTag, onOpenTopic, onOpenProfile, onOpenImages,
    onTopicLoaded, onPostsMarkedRead, readerBridgeRef, onToast,
  } = props;
  const [onlyOp, setOnlyOp] = useState(false);
  const [showStickyTitle, setShowStickyTitle] = useState(false);
  const [highlightedFloor, setHighlightedFloor] = useState<number | null>(null);
  const [activeFloor, setActiveFloor] = useState(1);

  // In-topic search & floor jump
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Reply dock target, focus & selection quote signal
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [replyFocusSeq, setReplyFocusSeq] = useState(0);
  const [quoteInsert, setQuoteInsert] = useState<{ seq: number; markdown: string } | null>(null);

  // Topic summary (AI summary or Discourse best-of summary)
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryData, setSummaryData] = useState<LdTopicSummaryResult | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const prevScrollTopRef = useRef(0);
  const postNodesRef = useRef<HTMLElement[]>([]);
  const stickyTitleRef = useRef(false);
  const activeFloorRef = useRef(1);
  const proseTextCacheRef = useRef(new Map<number, { cooked: string; text: string }>());
  const timeoutsRef = useRef<number[]>([]);
  const jumpedInitialRef = useRef('');
  const initialPostRef = useRef(initialPostNumber);
  initialPostRef.current = initialPostNumber;

  const later = useCallback((ms: number, fn: () => void) => {
    const id = window.setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  useEffect(
    () => () => {
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutsRef.current = [];
    },
    []
  );

  const handleReaderLoaded = useCallback(
    (d: LdTopicDetail) => {
      onTopicLoaded(d);
      const targetFloor = initialPostRef.current;
      const firstFloor = d.posts[0]?.post_number || 1;
      const landing = targetFloor && targetFloor > 1 ? targetFloor : firstFloor;
      activeFloorRef.current = landing;
      setActiveFloor(landing);
      if (targetFloor && targetFloor > 1) {
        jumpedInitialRef.current = `${d.id}:${targetFloor}`;
        setHighlightedFloor(targetFloor);
        later(120, () => {
          const el = bodyRef.current?.querySelector<HTMLElement>(
            `[data-post-number="${targetFloor}"]`
          );
          scrollFloorIntoView(scrollRef.current, el);
        });
        later(2800, () => {
          setHighlightedFloor((cur) => (cur === targetFloor ? null : cur));
        });
      } else if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
      }
    },
    [onTopicLoaded, later]
  );

  const reader = useTopicReader({
    topicId,
    initialPostNumber,
    onError: onToast,
    onLoaded: handleReaderLoaded,
  });
  const readerRef = useRef(reader);
  readerRef.current = reader;
  if (readerBridgeRef) {
    readerBridgeRef.current = topicId
      ? { get reader() { return readerRef.current; }, get scrollEl() { return scrollRef.current; }, get bodyEl() { return bodyRef.current; } }
      : null;
  }

  const {
    detail,
    posts,
    loading,
    loadingMore,
    error,
    trailingCount,
    skippedCount,
    totalUnloadedCount,
    leadingGap,
    gapsBeforePostId,
    lastLoadedFloor,
    exhausted: pagingExhausted,
    autoLoadPaused,
    reload: reloadTopic,
    setDetail,
    setPosts,
    trimEarlierPosts,
  } = reader;

  const { capabilities } = useSiteCapabilities();

  const handleSolutionChanged = useCallback(
    (post: LdPostItem, accepted: boolean) => {
      setDetail((prev) => {
        if (!prev || prev.id !== post.topic_id) return prev;
        const nextAnswers = accepted
          ? [
              {
                post_number: post.post_number,
                username: post.username,
                name: post.name,
                excerpt: post.cooked,
                accepter_username: user?.username,
                accepter_name: user?.name,
              },
            ]
          : (prev.accepted_answers || []).filter((a) => a.post_number !== post.post_number);
        return {
          ...prev,
          has_accepted_answer: nextAnswers.length > 0,
          accepted_answers: nextAnswers,
        };
      });
    },
    [setDetail, user?.username, user?.name]
  );

  const actions = usePostActions({
    user,
    topicArchived: Boolean(detail?.archived),
    capabilities,
    setPosts,
    onSolutionChanged: handleSolutionChanged,
    onToast,
  });
  const { resetPostActions, closePopovers, hasOpenPopover } = actions;

  // Reset sheet UI state whenever switching topics or closing the sheet
  useEffect(() => {
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
    jumpedInitialRef.current = '';
    setOnlyOp(false);
    setSearchOpen(false);
    setSearchTerm('');
    setReplyTarget(null);
    setSummaryOpen(false);
    setSummaryData(null);
    setSummaryLoading(false);
    setHighlightedFloor(null);
    const initialActive =
      topicId && initialPostRef.current && initialPostRef.current > 1 ? initialPostRef.current : 1;
    setActiveFloor(initialActive);
    activeFloorRef.current = initialActive;
    resetPostActions();
    setShowStickyTitle(false);
    stickyTitleRef.current = false;
    prevScrollTopRef.current = 0;
    if (progressRef.current) {
      progressRef.current.style.transform = 'scaleX(0)';
    }
  }, [topicId, resetPostActions]);

  useEffect(() => () => { if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current); }, []);

  const detailRef = useRef(detail);
  detailRef.current = detail;
  const onPostsMarkedReadRef = useRef(onPostsMarkedRead);
  onPostsMarkedReadRef.current = onPostsMarkedRead;
  const syncEnabledRef = useRef(false);
  syncEnabledRef.current = Boolean(settings.syncReadTimings && user);
  useEffect(() => {
    if (!topicId) return;
    const scope = new Scope();
    createReadTracker({
      scope,
      getTopicId: () => detailRef.current?.id ?? null,
      isEnabled: () => syncEnabledRef.current,
      scrollTarget: scrollRef.current || window,
      getVisiblePostNumbers: () => collectVisiblePostNumbers(bodyRef.current),
      onMarkedRead: (tid, postNums) => {
        if (detailRef.current?.id === tid) readerRef.current.setPosts((p) => applyPostsMarkedRead(p, postNums));
        onPostsMarkedReadRef.current?.(tid, postNums);
      },
      onSyncFailed: ({ cfBlocked }) => { if (cfBlocked) onToast?.('已读同步被 Cloudflare 拦截，过盾后自动补报', 'warning'); },
    });
    const onCfCleared = () => {
      const r = readerRef.current;
      if (r.error && r.posts.length === 0) r.reload();
      else if (r.autoLoadPaused) void r.loadMore({ manual: true });
    };
    window.addEventListener('ld:ext-cf-cleared', onCfCleared);
    return () => {
      window.removeEventListener('ld:ext-cf-cleared', onCfCleared);
      scope.dispose();
    };
  }, [topicId]);
  const postsRef = useRef(posts);
  postsRef.current = posts;
  const exportModeRef = useRef(settings.defaultMdExportMode);
  exportModeRef.current = settings.defaultMdExportMode;
  const categoryMapRef = useRef(categoryMap);
  categoryMapRef.current = categoryMap;
  const hasOpenPopoverRef = useRef(hasOpenPopover);
  hasOpenPopoverRef.current = hasOpenPopover;
  const searchOpenRef = useRef(searchOpen);
  searchOpenRef.current = searchOpen;

  // Capture-phase Escape + F/S shortcuts for open TopicSheet (stable listener, zero churn)
  useEffect(() => {
    if (!topicId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (hasOpenPopoverRef.current) {
          e.preventDefault();
          e.stopImmediatePropagation();
          closePopovers();
          return;
        }
        if (searchOpenRef.current) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setSearchOpen(false);
          setSearchTerm('');
          return;
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setSearchOpen(true);
        later(40, () => searchInputRef.current?.focus());
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        const curDetail = detailRef.current;
        if (curDetail) {
          const md = buildTopicMarkdown(
            curDetail,
            postsRef.current,
            exportModeRef.current,
            categoryMapRef.current.get(curDetail.category_id)
          );
          downloadMarkdown(curDetail.title, md);
          onToast('已导出 Markdown 文件', 'success');
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [topicId, closePopovers, onToast, later]);

  const opPost = useMemo(() => posts.find((p) => p.post_number === 1), [posts]);
  const opUsername = opPost?.username || '';

  const plainTextMap = useMemo(() => {
    const cache = proseTextCacheRef.current;
    const m = new Map<number, string>();
    for (const p of posts) {
      const hit = cache.get(p.id);
      if (hit && hit.cooked === p.cooked) {
        m.set(p.id, hit.text);
        continue;
      }
      const text = stripHtml(p.cooked).toLowerCase();
      cache.set(p.id, { cooked: p.cooked, text });
      m.set(p.id, text);
    }
    if (cache.size > posts.length * 2 + 40) {
      const alive = new Set(posts.map((p) => p.id));
      for (const key of cache.keys()) {
        if (!alive.has(key)) cache.delete(key);
      }
    }
    return m;
  }, [posts]);

  const visiblePosts = useMemo(() => {
    let list = posts;
    if (onlyOp && opUsername) {
      list = list.filter((p) => p.post_number === 1 || p.username === opUsername);
    }
    const q = searchTerm.trim().toLowerCase();
    if (q && !/^#?\d+$/.test(q)) {
      list = list.filter(
        (p) =>
          p.username.toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (plainTextMap.get(p.id) || '').includes(q)
      );
    }
    return list;
  }, [posts, onlyOp, opUsername, searchTerm, plainTextMap]);

  // Cache rendered floor elements whenever the visible post window changes
  // so scroll frames run O(log N) binary search instead of O(N) DOM scans.
  useEffect(() => {
    const body = bodyRef.current;
    postNodesRef.current = body
      ? Array.from(body.querySelectorAll<HTMLElement>('[data-post-number]'))
      : [];
  }, [visiblePosts]);

  const suppressAutoLoadUntilRef = useRef(0);
  const autoLoadRef = useRef<(() => void) | null>(null);
  const autoLoadLatchRef = useRef(false);
  const lastAutoLoadAtRef = useRef(0);

  const handleSetHighlightedFloor = useCallback((floor: number | null) => {
    setHighlightedFloor(floor);
    if (floor !== null) {
      activeFloorRef.current = floor;
      setActiveFloor(floor);
    }
  }, []);

  const jumpToFloor = useCallback(
    async (floorNum: number) => {
      const currentDetail = detailRef.current;
      if (!currentDetail || floorNum < 1) return;
      const existing = bodyRef.current?.querySelector<HTMLElement>(
        `[data-post-number="${floorNum}"]`
      );
      if (existing) {
        handleSetHighlightedFloor(floorNum);
        suppressAutoLoadUntilRef.current = Date.now() + 1600;
        scrollFloorIntoView(scrollRef.current, existing);
        return;
      }
      suppressAutoLoadUntilRef.current = Date.now() + 2400;
      const reqTopicId = currentDetail.id;
      const hit = await readerRef.current.jumpToFloor(floorNum);
      if (!hit || detailRef.current?.id !== reqTopicId) return;
      handleSetHighlightedFloor(hit.post_number);
      later(120, () => {
        if (detailRef.current?.id !== reqTopicId) return;
        const el = bodyRef.current?.querySelector<HTMLElement>(
          `[data-post-number="${hit.post_number}"]`
        );
        scrollFloorIntoView(scrollRef.current, el);
      });
    },
    [handleSetHighlightedFloor, later]
  );

  const jumpToTop = useCallback(async () => {
    if (!detailRef.current) return;
    suppressAutoLoadUntilRef.current = Date.now() + 1200;
    const hasFirst = postsRef.current.some((p) => p.post_number === 1);
    if (hasFirst && scrollRef.current) {
      handleSetHighlightedFloor(null);
      scrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    await jumpToFloor(1);
  }, [jumpToFloor, handleSetHighlightedFloor]);

  const jumpToBottom = useCallback(async () => {
    const currentDetail = detailRef.current;
    if (!currentDetail) return;
    suppressAutoLoadUntilRef.current = Date.now() + 2400;
    const reqTopicId = currentDetail.id;
    const landed = await readerRef.current.loadTail();
    if (landed === null || detailRef.current?.id !== reqTopicId) return;
    handleSetHighlightedFloor(landed);
    suppressAutoLoadUntilRef.current = Date.now() + 2200;
    const existing = bodyRef.current?.querySelector<HTMLElement>(
      `[data-post-number="${landed}"]`
    );
    if (existing) {
      scrollFloorIntoView(scrollRef.current, existing);
    } else {
      later(120, () => {
        if (detailRef.current?.id !== reqTopicId) return;
        const el = bodyRef.current?.querySelector<HTMLElement>(
          `[data-post-number="${landed}"]`
        );
        scrollFloorIntoView(scrollRef.current, el);
      });
    }
  }, [handleSetHighlightedFloor, later]);

  // If caller navigates to a different floor within the already-open topic, jump smoothly.
  useEffect(() => {
    if (!detail || !initialPostNumber || initialPostNumber <= 1) return;
    const key = `${detail.id}:${initialPostNumber}`;
    if (jumpedInitialRef.current === key) return;
    jumpedInitialRef.current = key;
    void jumpToFloor(initialPostNumber);
  }, [detail, initialPostNumber, jumpToFloor]);

  const isFiltered = onlyOp || searchTerm.trim().length > 0;

  autoLoadRef.current = () => {
    if (Date.now() < suppressAutoLoadUntilRef.current) return;
    if (pagingExhausted || autoLoadPaused || isFiltered) return;
    if (trailingCount === 0 || loadingMore) return;
    if (autoLoadLatchRef.current) return;
    if (Date.now() - lastAutoLoadAtRef.current < 600) return;
    autoLoadLatchRef.current = true;
    lastAutoLoadAtRef.current = Date.now();
    void readerRef.current.loadMore().finally(() => {
      autoLoadLatchRef.current = false;
    });
  };

  const handleReplyToPost = useCallback((postNumber: number, username: string) => {
    setReplyTarget({ postNumber, username });
    setReplyFocusSeq((n) => n + 1);
  }, []);

  const handleQuoteSelection = useCallback((markdown: string, postNumber: number, username: string) => {
    if (username) setReplyTarget({ postNumber, username });
    setQuoteInsert((prev) => ({ seq: (prev?.seq || 0) + 1, markdown }));
  }, []);

  const handleToggleSummary = useCallback(async () => {
    if (!detail) return;
    if (summaryOpen) {
      setSummaryOpen(false);
      return;
    }
    setSummaryOpen(true);
    if (summaryData || summaryLoading) return;
    setSummaryLoading(true);
    try {
      const res = await fetchTopicSummary(detail.id, { tryAi: Boolean(detail.summarizable) });
      setSummaryData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载话题精华摘要失败', 'error');
      setSummaryOpen(false);
    } finally {
      setSummaryLoading(false);
    }
  }, [detail, summaryOpen, summaryData, summaryLoading, onToast]);

  const handleTrimEarlierPosts = useCallback(() => {
    trimEarlierPosts(40);
    onToast('已收起早期楼层以释放内存', 'default');
  }, [trimEarlierPosts, onToast]);

  const detailIdRef = useRef<number | null>(null);
  detailIdRef.current = detail?.id ?? null;

  const handleReplied = useCallback(
    (created: LdPostItem) => {
      // Ignore late responses if the user already switched to another topic.
      if (created.topic_id && detailIdRef.current && created.topic_id !== detailIdRef.current) {
        return;
      }
      // Clear active filters that would otherwise hide the newly posted reply.
      if (onlyOp && opUsername && created.username !== opUsername) {
        setOnlyOp(false);
      }
      if (searchTerm.trim()) {
        setSearchTerm('');
      }
      suppressAutoLoadUntilRef.current = Date.now() + 2200;
      setPosts((prev) => {
        const map = new Map(prev.map((p) => [p.id, p]));
        map.set(created.id, created);
        return Array.from(map.values()).sort((a, b) => a.post_number - b.post_number);
      });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              posts_count: prev.posts_count + 1,
              highest_post_number: Math.max(prev.highest_post_number, created.post_number),
              stream: prev.stream.includes(created.id) ? prev.stream : [...prev.stream, created.id],
            }
          : prev
      );
      activeFloorRef.current = created.post_number;
      setActiveFloor(created.post_number);
      setHighlightedFloor(created.post_number);
      onToast(`已回复至 #${created.post_number}`, 'success');
      later(100, () => {
        const el = bodyRef.current?.querySelector<HTMLElement>(
          `[data-post-number="${created.post_number}"]`
        );
        scrollFloorIntoView(scrollRef.current, el);
      });
      later(2600, () => {
        setHighlightedFloor((cur) => (cur === created.post_number ? null : cur));
      });
    },
    [onlyOp, opUsername, searchTerm, onToast, later]
  );

  const collectGalleryImages = useCallback(
    (clickedUrl: string) => {
      const imgs = Array.from(
        bodyRef.current?.querySelectorAll<HTMLImageElement>('img.ld-apple-content-img') || []
      )
        .map((img) => {
          const a = img.closest('a.lightbox') as HTMLAnchorElement | null;
          return a?.href || img.src;
        })
        .filter(Boolean);
      const deduped = Array.from(new Set(imgs));
      const idx = deduped.indexOf(clickedUrl);
      if (idx >= 0) {
        onOpenImages(deduped, idx);
      } else {
        onOpenImages([clickedUrl], 0);
      }
    },
    [onOpenImages]
  );

  const handleProseClick = useCallback(
    (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.tagName === 'IMG' && target.classList.contains('ld-apple-content-img')) {
        e.preventDefault();
        const img = target as HTMLImageElement;
        const anchor = img.closest('a.lightbox') as HTMLAnchorElement | null;
        collectGalleryImages(anchor?.href || img.src);
        return;
      }
      const link = target.closest('a') as HTMLAnchorElement | null;
      if (!link) return;
      const href = link.getAttribute('href') || '';
      if (link.classList.contains('lightbox')) {
        e.preventDefault();
        collectGalleryImages(link.href);
        return;
      }
      if (href.startsWith('#fn') || link.classList.contains('footnote-ref') || link.classList.contains('footnote-backref')) {
        const fnTarget = bodyRef.current?.querySelector(`[id="${CSS.escape(href.slice(1))}"]`);
        if (fnTarget) { e.preventDefault(); fnTarget.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        return;
      }
      const resolved = parseSameSiteLink(href, getThemeRuntime().siteOrigin);
      if (!resolved) return;
      e.preventDefault();
      if (resolved.kind === 'topic') {
        if (resolved.topicId === detailRef.current?.id && resolved.postNumber) {
          void jumpToFloor(resolved.postNumber);
          return;
        }
        onOpenTopic(resolved.topicId, resolved.postNumber);
        return;
      }
      if (resolved.kind === 'category') { onClose(); onSelectCategory(resolved.categoryId); return; }
      if (resolved.kind === 'tag') { onClose(); onSelectTag(resolved.tagSlug); return; }
      onOpenProfile(resolved.username);
    },
    [collectGalleryImages, jumpToFloor, onClose, onSelectCategory, onSelectTag, onOpenTopic, onOpenProfile]
  );

  // Zero-re-render scroll handler using rAF + direct DOM transform + active floor tracking
  const handleScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollRef.current;
      if (!el) return;
      const nextSticky = el.scrollTop > 88;
      if (nextSticky !== stickyTitleRef.current) {
        stickyTitleRef.current = nextSticky;
        setShowStickyTitle(nextSticky);
      }
      if (progressRef.current) {
        const max = Math.max(1, el.scrollHeight - el.clientHeight);
        const ratio = Math.min(1, el.scrollTop / max);
        progressRef.current.style.transform = `scaleX(${ratio})`;
      }

      // O(log N) binary search over cached floor nodes so 500+ floor threads
      // stay 60/120fps without O(N) forced layout reads per animation frame.
      const nodes = postNodesRef.current;
      if (nodes.length > 0) {
        const viewportTop = el.getBoundingClientRect().top + 96;
        let lo = 0;
        let hi = nodes.length - 1;
        let hit = 0;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const top = nodes[mid].getBoundingClientRect().top;
          if (top <= viewportTop) {
            hit = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        const num = Number(nodes[hit]?.dataset.postNumber);
        if (Number.isFinite(num) && num !== activeFloorRef.current) {
          activeFloorRef.current = num;
          setActiveFloor(num);
          if (detailRef.current) syncTopicFloorUrl(detailRef.current.slug, detailRef.current.id, num);
        }
      }

      const movedDown = el.scrollTop >= prevScrollTopRef.current;
      prevScrollTopRef.current = el.scrollTop;

      const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 320;
      if (movedDown && nearBottom) autoLoadRef.current?.();
    });
  }, []);

  const handleToggleSearch = useCallback(() => {
    setSearchOpen((v) => !v);
    later(40, () => searchInputRef.current?.focus());
  }, [later]);
  const handleToggleOnlyOp = useCallback(() => setOnlyOp((v) => !v), []);
  const handleCloseSearch = useCallback(() => { setSearchOpen(false); setSearchTerm(''); }, []);
  const handleToggleSummaryClick = useCallback(() => { void handleToggleSummary(); }, [handleToggleSummary]);
  const handleCloseSummary = useCallback(() => setSummaryOpen(false), []);
  const handleClearReplyTarget = useCallback(() => setReplyTarget(null), []);
  const handleJumpToTop = useCallback(() => void jumpToTop(), [jumpToTop]);
  const handleJumpToFloor = useCallback((floor: number) => void jumpToFloor(floor), [jumpToFloor]);
  const handleJumpToBottom = useCallback(() => void jumpToBottom(), [jumpToBottom]);
  const handleLoadNextPage = useCallback(() => void readerRef.current.loadMore({ manual: true }), []);
  const handleExpandGap = useCallback(async (ids: readonly number[], edge: 'start' | 'end') => {
    const scroller = scrollRef.current;
    const prevHeight = edge === 'end' && scroller ? scroller.scrollHeight : 0;
    const loaded = await readerRef.current.loadGap(ids, edge);
    if (loaded > 0 && edge === 'end' && scroller && prevHeight > 0) {
      requestAnimationFrame(() => {
        const delta = scroller.scrollHeight - prevHeight;
        if (delta > 0) scroller.scrollTop += delta;
      });
    }
  }, []);

  const panelRef = useFocusTrap<HTMLDivElement>(Boolean(topicId), {
    initialFocus: '.ld-apple-icon-btn',
  });

  const hasOpInVisible = visiblePosts.some((p) => p.post_number === 1);
  const acceptedAnswers = useMemo(() => {
    const list = detail?.accepted_answers || [];
    if (list.length > 0) {
      return list.map((ans) => {
        if (ans.excerpt) return ans;
        const loaded = posts.find((p) => p.post_number === ans.post_number);
        return loaded ? { ...ans, excerpt: loaded.cooked } : ans;
      });
    }
    // Fallback if a solved post arrived via pagination without topic-root metadata
    return posts
      .filter((p) => p.accepted_answer)
      .map((p) => ({
        post_number: p.post_number,
        username: p.username,
        name: p.name,
        excerpt: p.cooked,
      }));
  }, [detail?.accepted_answers, posts]);
  const acceptedFloors = useMemo(
    () => new Set(acceptedAnswers.map((a) => a.post_number)),
    [acceptedAnswers]
  );
  const category = detail ? categoryMap.get(detail.category_id) : undefined;
  const canReplyTopic = Boolean(detail && user && detail.can_create_post && !detail.closed && !detail.archived);

  return (
    <div
      class={`ld-apple-sheet-layer ${topicId ? 'is-open' : ''} ${settings.readerMode === 'split' && !focusReader ? 'is-split' : ''} ${focusReader ? 'is-focus' : ''}`}
      aria-hidden={!topicId}
      data-ld-part="sheet-layer"
      data-ld-topic-id={detail?.id || topicId || ''}
    >
      <div class="ld-apple-sheet-scrim" onClick={onClose} />
      <div
        ref={panelRef}
        class={`ld-apple-sheet-panel ${settings.topicSheetExpanded ? 'is-expanded' : ''} ${settings.readerMode === 'centered' ? 'is-centered' : ''} ${focusReader ? 'is-focus' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={detail?.title || '话题阅读'}
        data-ld-part="sheet-panel"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = t && t.clientX < 36 ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = Math.abs(t.clientY - start.y);
          if (dx > 72 && dx > dy * 1.8) onClose();
        }}
      >
        <TopicSheetHeader
          detail={detail}
          posts={posts}
          opPost={opPost}
          category={category}
          settings={settings}
          stickyTitle={showStickyTitle}
          searchOpen={searchOpen}
          onlyOp={onlyOp}
          focusReader={focusReader}
          hasPrev={hasPrev}
          hasNext={hasNext}
          progressRef={progressRef}
          onClose={onClose}
          onPrevTopic={onPrevTopic}
          onNextTopic={onNextTopic}
          onToggleSearch={handleToggleSearch}
          onToggleOnlyOp={handleToggleOnlyOp}
          onToggleFocusReader={onToggleFocusReader}
          autoReadRunning={autoReadRunning}
          onToggleAutoRead={onToggleAutoRead}
          onToggleBookmark={actions.handleToggleBookmark}
          onToggleExpand={onToggleExpand}
          onToast={onToast}
        />

        <InPostSearch
          open={searchOpen}
          term={searchTerm}
          inputRef={searchInputRef}
          onChange={setSearchTerm}
          onJump={handleJumpToFloor}
          onClose={handleCloseSearch}
        />

        {/* Scrollable Content */}
        <div ref={scrollRef} class="ld-apple-sheet-scroll" onScroll={handleScroll} data-ld-part="sheet-scroll">
          <div ref={bodyRef} class="ld-apple-article-wrap" onClick={handleProseClick}>
            {loading && !detail && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '12px' }}>
                <div class="ld-apple-skel" style={{ width: '78%', height: '28px' }} />
                <div class="ld-apple-skel" style={{ width: '40%', height: '16px' }} />
                <div class="ld-apple-skel" style={{ width: '100%', height: '180px', borderRadius: '14px' }} />
                <div class="ld-apple-skel" style={{ width: '100%', height: '110px', borderRadius: '14px' }} />
              </div>
            )}

            {((error && !loading) || (!detail && !loading && !error)) && (
              <ReaderState
                prefix="ld-apple"
                error={error}
                topicId={topicId}
                onRetry={reloadTopic}
              />
            )}

            {detail && (
              <>
                <TopicArticleHeader
                  detail={detail}
                  category={category}
                  acceptedAnswers={acceptedAnswers}
                  summaryOpen={summaryOpen}
                  summaryLoading={summaryLoading}
                  summaryData={summaryData}
                  onClose={onClose}
                  onSelectCategory={onSelectCategory}
                  onSelectTag={onSelectTag}
                  onJumpToFloor={handleJumpToFloor}
                  onToggleSummary={handleToggleSummaryClick}
                  onCloseSummary={handleCloseSummary}
                />

                {posts.length > 100 && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
                    <button
                      type="button"
                      class="ld-apple-chip-btn"
                      onClick={handleTrimEarlierPosts}
                    >
                      已加载 {posts.length} 楼 · 收起早期楼层释放内存
                    </button>
                  </div>
                )}

                {!hasOpInVisible && acceptedAnswers.length > 0 && (
                  <SolutionBox
                    answers={acceptedAnswers}
                    onJumpToFloor={handleJumpToFloor}
                    onOpenProfile={onOpenProfile}
                    class="is-detached"
                  />
                )}

                {!isFiltered && leadingGap && (
                  <PostGapDivider
                    prefix="ld-apple"
                    gap={leadingGap}
                    busy={loadingMore}
                    onExpand={handleExpandGap}
                    onJumpToTop={handleJumpToTop}
                  />
                )}

                {visiblePosts.map((post) => {
                  const gapBefore = !isFiltered ? gapsBeforePostId.get(post.id) : undefined;
                  return (
                    <Fragment key={post.id}>
                      {gapBefore && (
                        <PostGapDivider
                          prefix="ld-apple"
                          gap={gapBefore}
                          busy={loadingMore}
                          onExpand={handleExpandGap}
                        />
                      )}
                      <TopicPostCard
                        post={post}
                        isOp={post.post_number === 1}
                        isOpAuthor={Boolean(opUsername && post.username === opUsername)}
                        isSolution={Boolean(post.accepted_answer || acceptedFloors.has(post.post_number))}
                        acceptedAnswers={post.post_number === 1 ? acceptedAnswers : undefined}
                        isHighlighted={highlightedFloor === post.post_number}
                        isEditing={actions.editingPostId === post.id}
                        editingRaw={actions.editingPostId === post.id ? actions.editingRaw : ''}
                        savingEdit={actions.editingPostId === post.id && actions.savingEdit}
                        isPickerOpen={actions.pickerPostId === post.id}
                        isBoostOpen={actions.boostPostId === post.id}
                        isReacting={actions.reactingIds.has(post.id)}
                        isBoosting={actions.boostingIds.has(post.id)}
                        canReply={canReplyTopic}
                        topicArchived={detail.archived}
                        autoFoldLongCode={settings.autoFoldLongCode}
                        pollsEnabled={settings.pollsEnabled}
                        user={user}
                        capabilities={capabilities}
                        onOpenProfile={onOpenProfile}
                        onJumpToFloor={jumpToFloor}
                        onToggleReaction={actions.handleToggleReaction}
                        onTogglePicker={actions.handleTogglePicker}
                        onToggleBoost={actions.handleToggleBoost}
                        onCreateBoost={actions.handleCreateBoost}
                        onDeleteBoost={actions.handleDeleteBoost}
                        onToggleBookmark={actions.handleToggleBookmark}
                        onToggleSolution={actions.handleToggleSolution}
                        onStartEdit={actions.handleStartEdit}
                        onChangeEditingRaw={actions.handleChangeEditingRaw}
                        onCancelEdit={actions.handleCancelEdit}
                        onSaveEdit={actions.handleSaveEdit}
                        onReplyToPost={handleReplyToPost}
                        onToast={onToast}
                      />
                    </Fragment>
                  );
                })}

                <ReaderTail
                  prefix="ld-apple"
                  trailingCount={trailingCount}
                  skippedCount={skippedCount}
                  lastLoadedFloor={lastLoadedFloor}
                  busy={loadingMore}
                  exhausted={pagingExhausted}
                  autoLoadPaused={autoLoadPaused}
                  onLoadMore={handleLoadNextPage}
                  onJumpToBottom={handleJumpToBottom}
                />
              </>
            )}
          </div>
        </div>

        {/* Docked floor navigation strip: stays in flex flow above ReplyDock so it
            never covers posts or the reply send button. */}
        {detail && (
          <JumpBar
            prefix="ld-apple"
            currentFloor={activeFloor}
            loadedCount={posts.length}
            totalCount={detail.stream.length || detail.posts_count}
            gapCount={totalUnloadedCount}
            maxFloor={detail.highest_post_number || detail.posts_count}
            busy={loadingMore}
            hasReplyDock={canReplyTopic}
            onJumpToTop={handleJumpToTop}
            onJumpToFloor={handleJumpToFloor}
            onJumpToBottom={handleJumpToBottom}
          />
        )}

        <QuotePopover
          containerRef={bodyRef}
          topicId={detail?.id ?? null}
          enabled={canReplyTopic}
          onQuote={handleQuoteSelection}
        />

        {/* Isolated Bottom Elastic Reply Composer */}
        {detail && canReplyTopic && (
          <ReplyDock
            topicId={detail.id}
            archetype={detail.archetype}
            minPostLength={
              detail.archetype === 'private_message'
                ? (capabilities.minPmPostLength ?? 3)
                : (capabilities.minPostLength ?? 16)
            }
            replyTarget={replyTarget}
            focusSeq={replyFocusSeq}
            quoteInsert={quoteInsert}
            onClearTarget={handleClearReplyTarget}
            onReplied={handleReplied}
            onToast={onToast}
          />
        )}
      </div>
    </div>
  );
});
