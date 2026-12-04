import { memo } from '@ld-shared/utils/memo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCurrentUser,
  LdPostItem,
  LdSettings,
  LdTopicDetail,
} from '@ld-shared/types/discourse';
import {
  apiSendTimings,
  fetchTopicDetail,
  fetchTopicSummary,
  isAbortError,
  type LdTopicSummaryResult,
} from '@ld-shared/services/discourse-api';
import { useSiteCapabilities } from '@ld-shared/hooks/useSiteCapabilities';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { formatCompactCount, stripHtml } from '@ld-shared/utils/format';
import { buildTopicMarkdown, downloadMarkdown } from '@ld-shared/utils/export-md';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import { QuotePopover } from '@ld-shared/ui/QuotePopover';
import { TopicSheetHeader, InPostSearch } from './topic/TopicSheetHeader';
import { JumpBar } from './topic/JumpBar';
import { ReaderTail } from './topic/ReaderTail';
import { ReaderState } from './topic/ReaderState';
import { SolutionBox } from './topic/SolutionBox';
import { usePostActions } from './topic/usePostActions';
import { useReaderJump, useReaderPaging } from './topic/useReaderJump';
import { TopicPostCard } from './TopicPostCard';
import { ReplyDock, type ReplyTarget } from './ReplyDock';
import { IconCheck } from './Icons';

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
  onToggleExpand: () => void;
  onSelectCategory: (catId: number) => void;
  onSelectTag: (slug: string) => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onOpenProfile: (username: string) => void;
  onOpenImages: (images: string[], index: number) => void;
  onTopicLoaded: (detail: LdTopicDetail) => void;
  onToast: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
}

function isSameSiteHref(href: string): boolean {
  if (href.startsWith('/') && !href.startsWith('//')) return true;
  try {
    const parsed = new URL(href, location.origin);
    const configuredOrigin = new URL(getThemeRuntime().siteOrigin).origin;
    return parsed.origin === location.origin || parsed.origin === configuredOrigin;
  } catch {
    return false;
  }
}

export const TopicSheet = memo(function TopicSheet({
  topicId,
  initialPostNumber,
  user,
  categoryMap,
  settings,
  hasPrev,
  hasNext,
  onClose,
  onPrevTopic,
  onNextTopic,
  onToggleExpand,
  onSelectCategory,
  onSelectTag,
  onOpenTopic,
  onOpenProfile,
  onOpenImages,
  onTopicLoaded,
  onToast,
}: TopicSheetProps) {
  const [detail, setDetail] = useState<LdTopicDetail | null>(null);
  const [posts, setPosts] = useState<LdPostItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Bumped by the retry button to re-run the fetch effect. */
  const [reloadSeq, setReloadSeq] = useState(0);
  const reloadTopic = useCallback(() => setReloadSeq((n) => n + 1), []);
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
  const postNodesRef = useRef<HTMLElement[]>([]);
  const stickyTitleRef = useRef(false);
  const activeFloorRef = useRef(1);
  const sentTimingsRef = useRef<Set<number>>(new Set());
  const proseTextCacheRef = useRef(new Map<number, { cooked: string; text: string }>());
  const timeoutsRef = useRef<number[]>([]);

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
    [user?.username, user?.name]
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

  // Fetch topic when topicId changes
  useEffect(() => {
    if (!topicId) {
      setDetail(null);
      setPosts([]);
      setError(null);
      setHighlightedFloor(null);
      setActiveFloor(1);
      activeFloorRef.current = 1;
      resetPostActions();
      return;
    }

    const ctrl = new AbortController();
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
    setDetail(null);
    setPosts([]);
    setLoading(true);
    setError(null);
    setOnlyOp(false);
    setSearchOpen(false);
    setSearchTerm('');
    setReplyTarget(null);
    setSummaryOpen(false);
    setSummaryData(null);
    setSummaryLoading(false);
    setHighlightedFloor(null);
    setActiveFloor(initialPostNumber && initialPostNumber > 1 ? initialPostNumber : 1);
    activeFloorRef.current = initialPostNumber && initialPostNumber > 1 ? initialPostNumber : 1;
    resetPostActions();
    setShowStickyTitle(false);
    stickyTitleRef.current = false;
    sentTimingsRef.current.clear();
    if (progressRef.current) {
      progressRef.current.style.transform = 'scaleX(0)';
    }

    void fetchTopicDetail(topicId, { postNumber: initialPostNumber, signal: ctrl.signal })
      .then((d) => {
        setDetail(d);
        setPosts(d.posts);
        onTopicLoaded(d);
        const firstFloor = d.posts[0]?.post_number || 1;
        const landing = initialPostNumber && initialPostNumber > 1 ? initialPostNumber : firstFloor;
        activeFloorRef.current = landing;
        setActiveFloor(landing);
        if (initialPostNumber && initialPostNumber > 1) {
          setHighlightedFloor(initialPostNumber);
          later(120, () => {
            const el = bodyRef.current?.querySelector(`[data-post-number="${initialPostNumber}"]`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
          later(2800, () => {
            setHighlightedFloor((cur) => (cur === initialPostNumber ? null : cur));
          });
        } else if (scrollRef.current) {
          scrollRef.current.scrollTop = 0;
        }
      })
      .catch((err) => {
        if (isAbortError(err)) return;
        setError(err instanceof Error ? err.message : '加载话题失败');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [topicId, initialPostNumber, onTopicLoaded, later, reloadSeq, resetPostActions]);

  // Cancel any pending rAF on unmount
  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  // Sync Discourse read timings for newly loaded/visible posts
  useEffect(() => {
    if (!detail || !user || !settings.syncReadTimings || posts.length === 0) return;
    const unsent = posts
      .map((p) => p.post_number)
      .filter((n) => !sentTimingsRef.current.has(n))
      .slice(0, 12);
    if (unsent.length === 0) return;

    const timer = window.setTimeout(() => {
      for (const n of unsent) sentTimingsRef.current.add(n);
      void apiSendTimings(detail.id, unsent, 2500);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [detail?.id, posts.length, user, settings.syncReadTimings]);

  const detailRef = useRef(detail);
  detailRef.current = detail;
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

  const opUsername = useMemo(
    () => posts.find((p) => p.post_number === 1)?.username || posts[0]?.username || '',
    [posts]
  );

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

  const unloadedIds = useMemo(() => {
    if (!detail) return [];
    const loadedSet = new Set(posts.map((p) => p.id));
    return detail.stream.filter((id) => !loadedSet.has(id));
  }, [detail, posts]);

  const suppressAutoLoadUntilRef = useRef(0);
  const autoLoadRef = useRef<(() => void) | null>(null);
  const autoLoadLatchRef = useRef(false);
  const lastAutoLoadAtRef = useRef(0);

  const { loadNextPage, exhausted: pagingExhausted } = useReaderPaging({
    detail,
    unloadedIds,
    loadingMore,
    setPosts,
    setLoadingMore,
    onToast,
  });

  const handleSetHighlightedFloor = useCallback((floor: number | null) => {
    setHighlightedFloor(floor);
    if (floor !== null) {
      activeFloorRef.current = floor;
      setActiveFloor(floor);
    }
  }, []);

  const { jumpToFloor, jumpToTop, jumpToBottom } = useReaderJump({
    detail,
    posts,
    loadingMore,
    bodyRef,
    scrollRef,
    setPosts,
    setLoadingMore,
    setHighlightedFloor: handleSetHighlightedFloor,
    suppressAutoLoadUntilRef,
    later,
    onToast,
  });

  autoLoadRef.current = () => {
    if (Date.now() < suppressAutoLoadUntilRef.current) return;
    if (pagingExhausted) return;
    if (unloadedIds.length === 0 || loadingMore) return;
    if (autoLoadLatchRef.current) return;
    if (Date.now() - lastAutoLoadAtRef.current < 600) return;
    autoLoadLatchRef.current = true;
    lastAutoLoadAtRef.current = Date.now();
    void loadNextPage().finally(() => {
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
    setPosts((prev) => {
      if (prev.length <= 50) return prev;
      const op = prev.find((p) => p.post_number === 1);
      const tail = prev.slice(-40);
      return op && !tail.some((p) => p.id === op.id) ? [op, ...tail] : tail;
    });
    onToast('已收起早期楼层以释放内存', 'default');
  }, [onToast]);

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
        const el = bodyRef.current?.querySelector(`[data-post-number="${created.post_number}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      if (!isSameSiteHref(href)) return;
      const topicMatch = /^(?:https?:\/\/[^/]+)?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i.exec(href);
      if (topicMatch) {
        e.preventDefault();
        const targetTopicId = parseInt(topicMatch[1], 10);
        const targetFloor = topicMatch[2] ? parseInt(topicMatch[2], 10) : undefined;
        // Same-topic floor link (e.g. inside solution box or quote): jump smoothly without reloading the whole sheet.
        if (targetTopicId === detailRef.current?.id && targetFloor) {
          void jumpToFloor(targetFloor);
          return;
        }
        onOpenTopic(targetTopicId, targetFloor);
        return;
      }
      const userMatch = /^(?:https?:\/\/[^/]+)?\/u\/([^/?#]+)$/i.exec(href);
      if (userMatch) {
        e.preventDefault();
        onOpenProfile(decodeURIComponent(userMatch[1]));
      }
    },
    [collectGalleryImages, jumpToFloor, onOpenTopic, onOpenProfile]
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
        }
      }

      const nearBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 320;
      if (nearBottom) autoLoadRef.current?.();
    });
  }, []);

  const handleToggleSearch = useCallback(() => {
    setSearchOpen((v) => !v);
    later(40, () => searchInputRef.current?.focus());
  }, [later]);
  const handleToggleOnlyOp = useCallback(() => setOnlyOp((v) => !v), []);
  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchTerm('');
  }, []);
  const handleClearReplyTarget = useCallback(() => setReplyTarget(null), []);
  const handleJumpToTop = useCallback(() => void jumpToTop(), [jumpToTop]);
  const handleJumpToFloor = useCallback((floor: number) => void jumpToFloor(floor), [jumpToFloor]);
  const handleJumpToBottom = useCallback(() => void jumpToBottom(), [jumpToBottom]);
  const handleLoadNextPage = useCallback(() => void loadNextPage(), [loadNextPage]);

  const panelRef = useFocusTrap<HTMLDivElement>(Boolean(topicId), {
    initialFocus: '.ld-apple-icon-btn',
  });

  const opPost = posts.find((p) => p.post_number === 1) || posts[0];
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
    <div class={`ld-apple-sheet-layer ${topicId ? 'is-open' : ''}`} aria-hidden={!topicId} data-ld-part="sheet-layer">
      <div class="ld-apple-sheet-scrim" onClick={onClose} />
      <div
        ref={panelRef}
        class={`ld-apple-sheet-panel ${settings.topicSheetExpanded ? 'is-expanded' : ''} ${settings.readerMode === 'centered' ? 'is-centered' : ''}`}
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
          hasPrev={hasPrev}
          hasNext={hasNext}
          progressRef={progressRef}
          onClose={onClose}
          onPrevTopic={onPrevTopic}
          onNextTopic={onNextTopic}
          onToggleSearch={handleToggleSearch}
          onToggleOnlyOp={handleToggleOnlyOp}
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
                <h1 class="ld-apple-article-title" data-ld-part="article-title">{detail.title}</h1>
                <div class="ld-apple-article-tags">
                  {category && (
                    <button
                      type="button"
                      class="ld-apple-cat-pill"
                      onClick={() => {
                        onClose();
                        onSelectCategory(category.id);
                      }}
                    >
                      <span class="ld-apple-cat-dot" style={{ backgroundColor: `#${category.color}` }} />
                      {category.name}
                    </button>
                  )}
                  {detail.tags.map((t) => (
                    <button
                      key={t.slug}
                      type="button"
                      class="ld-apple-tag-pill"
                      onClick={() => {
                        onClose();
                        onSelectTag(t.slug);
                      }}
                    >
                      #{t.name}
                    </button>
                  ))}
                  {acceptedAnswers.length > 0 && (
                    <button
                      type="button"
                      class="ld-apple-micro-badge is-solved"
                      style={{ height: '24px', padding: '0 8px', fontSize: '11.5px', cursor: 'pointer' }}
                      onClick={() => handleJumpToFloor(acceptedAnswers[0].post_number)}
                      title={`跳转到解决方案 #${acceptedAnswers[0].post_number}`}
                    >
                      <IconCheck size={11} />
                      已解决 · #{acceptedAnswers[0].post_number}
                    </button>
                  )}
                  {(detail.has_summary || detail.posts_count >= 15) && (
                    <button
                      type="button"
                      class={`ld-apple-chip-btn ${summaryOpen ? 'is-active' : ''}`}
                      style={{ height: '24px', fontSize: '11.5px', padding: '0 8px' }}
                      onClick={() => void handleToggleSummary()}
                    >
                      ✨ {detail.summarizable ? 'AI 摘要' : '精华摘要'}
                    </button>
                  )}
                  <span
                    class="ld-apple-num"
                    style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)', marginLeft: 'auto' }}
                  >
                    {formatCompactCount(detail.views)} 浏览 · {detail.posts_count} 楼 · {detail.like_count} 赞
                  </span>
                </div>

                {summaryOpen && (
                  <div
                    style={{
                      marginBottom: '16px',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      background: 'var(--ld-bg-elevated)',
                      border: '0.5px solid var(--ld-border-hairline)',
                      fontSize: '13px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <strong>✨ {summaryData?.mode === 'ai' ? 'AI 话题总结' : '话题高赞精华楼层'}</strong>
                      <button type="button" class="ld-apple-chip-btn" style={{ height: '22px', fontSize: '11px' }} onClick={() => setSummaryOpen(false)}>
                        收起
                      </button>
                    </div>
                    {summaryLoading ? (
                      <div style={{ color: 'var(--ld-text-secondary)' }}>正在提取话题精华…</div>
                    ) : summaryData?.mode === 'ai' && summaryData.text ? (
                      <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>{summaryData.text}</div>
                    ) : summaryData?.posts && summaryData.posts.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {summaryData.posts.slice(0, 8).map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            style={{
                              textAlign: 'left',
                              padding: '7px 10px',
                              borderRadius: '8px',
                              background: 'var(--ld-bg-surface)',
                              display: 'flex',
                              gap: '8px',
                              alignItems: 'baseline',
                            }}
                            onClick={() => void jumpToFloor(sp.post_number)}
                          >
                            <span class="ld-apple-num" style={{ color: 'var(--ld-accent-ink)', fontWeight: 600, flexShrink: 0 }}>
                              #{sp.post_number}
                            </span>
                            <span style={{ fontWeight: 600, flexShrink: 0 }}>@{sp.username}</span>
                            <span style={{ color: 'var(--ld-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {stripHtml(sp.cooked).slice(0, 100)}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div style={{ color: 'var(--ld-text-secondary)' }}>暂无可提取的摘要内容</div>
                    )}
                  </div>
                )}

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

                {visiblePosts.map((post) => (
                  <TopicPostCard
                    key={post.id}
                    post={post}
                    isOp={post.post_number === 1}
                    isOpAuthor={post.username === opUsername}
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
                ))}

                <ReaderTail
                  prefix="ld-apple"
                  gapCount={unloadedIds.length}
                  busy={loadingMore}
                  exhausted={pagingExhausted}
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
            gapCount={unloadedIds.length}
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
