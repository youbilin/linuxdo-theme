import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdBoostItem,
  LdCategory,
  LdCurrentUser,
  LdPostItem,
  LdSettings,
  LdTopicDetail,
} from '@ld-shared/types/discourse';
import {
  apiCreateBookmark,
  apiCreateBoost,
  apiDeleteBookmark,
  apiDeleteBoost,
  apiEditPost,
  apiSendTimings,
  apiToggleReaction,
  fetchPostRaw,
  fetchTopicDetail,
  fetchTopicPostsByIds,
  getSiteCapabilities,
  isAbortError,
} from '@ld-shared/services/discourse-api';
import { formatCompactCount, stripHtml } from '@ld-shared/utils/format';
import { escapeHtml } from '@ld-shared/utils/html';
import { buildTopicMarkdown, downloadMarkdown } from '@ld-shared/utils/export-md';
import {
  IconBookmark,
  IconChevronDown,
  IconChevronUp,
  IconClose,
  IconDownload,
  IconExpand,
  IconExternal,
  IconSearch,
} from './Icons';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import { TopicSheetHeader, InPostSearch } from './topic/TopicSheetHeader';
import { TopicPostCard } from './TopicPostCard';
import { ReplyDock, type ReplyTarget } from './ReplyDock';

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

function applyOptimisticReaction(
  post: LdPostItem,
  reactionId: string,
  mainReactionId: string
): LdPostItem {
  const prevCur = post.current_user_reaction?.id || (post.liked ? mainReactionId : null);
  const removing = prevCur === reactionId;
  const nextReactions = post.reactions.map((r) => ({ ...r }));

  if (prevCur) {
    const idx = nextReactions.findIndex((r) => r.id === prevCur);
    if (idx >= 0) {
      nextReactions[idx].count = Math.max(0, nextReactions[idx].count - 1);
    }
  }
  if (!removing) {
    const idx = nextReactions.findIndex((r) => r.id === reactionId);
    if (idx >= 0) {
      nextReactions[idx].count += 1;
    } else {
      nextReactions.push({ id: reactionId, type: 'emoji', count: 1 });
    }
  }

  const filtered = nextReactions.filter((r) => r.count > 0);
  const nextMain = filtered.find((r) => r.id === mainReactionId);
  const nextLiked = !removing && reactionId === mainReactionId;
  const nextLikeCount =
    nextMain?.count ??
    (reactionId === mainReactionId
      ? Math.max(0, post.like_count + (removing ? -1 : 1))
      : prevCur === mainReactionId
        ? Math.max(0, post.like_count - 1)
        : post.like_count);

  return {
    ...post,
    reactions: filtered,
    current_user_reaction: removing ? null : { id: reactionId, type: 'emoji', can_undo: true },
    current_user_used_main_reaction: nextLiked,
    liked: nextLiked,
    like_count: nextLikeCount,
    can_undo_like: true,
  };
}

export function TopicSheet({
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
  const [onlyOp, setOnlyOp] = useState(false);
  const [showStickyTitle, setShowStickyTitle] = useState(false);
  const [highlightedFloor, setHighlightedFloor] = useState<number | null>(null);

  // In-topic search & floor jump
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Popover & per-post pending states
  const [pickerPostId, setPickerPostId] = useState<number | null>(null);
  const [boostPostId, setBoostPostId] = useState<number | null>(null);
  const [reactingIds, setReactingIds] = useState<Set<number>>(() => new Set());
  const [boostingIds, setBoostingIds] = useState<Set<number>>(() => new Set());
  const reactingRef = useRef<Set<number>>(new Set());
  const boostingRef = useRef<Set<number>>(new Set());

  // Reply dock target & focus signal
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [replyFocusSeq, setReplyFocusSeq] = useState(0);

  // Post inline editing state
  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [editingRaw, setEditingRaw] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const editingRawRef = useRef('');
  const savingEditRef = useRef(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const stickyTitleRef = useRef(false);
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

  const capabilities = useMemo(() => getSiteCapabilities(), []);

  // Fetch topic when topicId changes
  useEffect(() => {
    if (!topicId) {
      setDetail(null);
      setPosts([]);
      setError(null);
      setPickerPostId(null);
      setBoostPostId(null);
      return;
    }

    const ctrl = new AbortController();
    timeoutsRef.current.forEach((id) => window.clearTimeout(id));
    timeoutsRef.current = [];
    setLoading(true);
    setError(null);
    setOnlyOp(false);
    setSearchOpen(false);
    setSearchTerm('');
    setReplyTarget(null);
    setEditingPostId(null);
    editingRawRef.current = '';
    setPickerPostId(null);
    setBoostPostId(null);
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
        if (initialPostNumber && initialPostNumber > 1) {
          setHighlightedFloor(initialPostNumber);
          later(120, () => {
            const el = bodyRef.current?.querySelector(`[data-post-number="${initialPostNumber}"]`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
  }, [topicId, initialPostNumber, onTopicLoaded, later]);

  // Cancel any pending rAF on unmount
  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  // Close reaction picker & boost popover on outside click
  useEffect(() => {
    if (pickerPostId === null && boostPostId === null) return;
    const onDocClick = () => {
      setPickerPostId(null);
      setBoostPostId(null);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [pickerPostId, boostPostId]);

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

  // Capture-phase Escape + F/S shortcuts for open TopicSheet
  useEffect(() => {
    if (!topicId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pickerPostId !== null || boostPostId !== null) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setPickerPostId(null);
          setBoostPostId(null);
          return;
        }
        if (searchOpen) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setSearchOpen(false);
          setSearchTerm('');
          return;
        }
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setSearchOpen(true);
        later(40, () => searchInputRef.current?.focus());
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        if (detail) {
          const md = buildTopicMarkdown(
            detail,
            posts,
            settings.defaultMdExportMode,
            categoryMap.get(detail.category_id)
          );
          downloadMarkdown(detail.title, md);
          onToast('已导出 Markdown 文件', 'success');
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    topicId,
    detail,
    posts,
    pickerPostId,
    boostPostId,
    searchOpen,
    settings.defaultMdExportMode,
    categoryMap,
    onToast,
    later,
  ]);

  const opUsername = useMemo(
    () => posts.find((p) => p.post_number === 1)?.username || posts[0]?.username || '',
    [posts]
  );

  // Pre-strip plain text for accurate in-topic search (won't match HTML tags/classes).
  // The cache keyed by cooked HTML means reactions / edit flags don't re-run
  // the regex over every post body.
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

  const unloadedIds = useMemo(() => {
    if (!detail) return [];
    const loadedSet = new Set(posts.map((p) => p.id));
    return detail.stream.filter((id) => !loadedSet.has(id));
  }, [detail, posts]);

  const handleLoadMorePosts = useCallback(async () => {
    if (!detail || loadingMore || unloadedIds.length === 0) return;
    setLoadingMore(true);
    try {
      const nextIds = unloadedIds.slice(0, 20);
      const more = await fetchTopicPostsByIds(detail.id, nextIds);
      setPosts((prev) => {
        const map = new Map(prev.map((p) => [p.id, p]));
        for (const m of more) map.set(m.id, m);
        return Array.from(map.values()).sort((a, b) => a.post_number - b.post_number);
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : '加载更多回复失败', 'error');
    } finally {
      setLoadingMore(false);
    }
  }, [detail, loadingMore, unloadedIds, onToast]);

  const jumpToFloor = useCallback(
    async (floorNum: number) => {
      if (!detail || floorNum < 1) return;
      const existing = bodyRef.current?.querySelector(`[data-post-number="${floorNum}"]`);
      if (existing) {
        setHighlightedFloor(floorNum);
        existing.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      try {
        setLoadingMore(true);
        const around = await fetchTopicDetail(detail.id, { postNumber: floorNum, force: true });
        setPosts((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const p of around.posts) map.set(p.id, p);
          return Array.from(map.values()).sort((a, b) => a.post_number - b.post_number);
        });
        setHighlightedFloor(floorNum);
        later(120, () => {
          const el = bodyRef.current?.querySelector(`[data-post-number="${floorNum}"]`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      } catch (err) {
        onToast(err instanceof Error ? err.message : `无法跳转到 #${floorNum}`, 'error');
      } finally {
        setLoadingMore(false);
      }
    },
    [detail, onToast, later]
  );

  const handleToggleReaction = useCallback(
    async (post: LdPostItem, reactionId: string) => {
      if (!user) {
        onToast('请先登录后再点赞或回应', 'warning');
        return;
      }
      if (post.yours) {
        onToast('不能给自己的帖子点赞或回应', 'warning');
        return;
      }
      if (detail?.archived) {
        onToast('已归档的话题无法互动', 'warning');
        return;
      }
      if (post.current_user_reaction && !post.can_undo_like) {
        onToast('已超过取消/修改回应的时间窗口', 'warning');
        return;
      }

      setPickerPostId(null);

      // Synchronous guard against concurrent double-clicks on the same post
      if (reactingRef.current.has(post.id)) return;
      reactingRef.current.add(post.id);
      setReactingIds(new Set(reactingRef.current));

      const snapshot = post;
      const optimistic = applyOptimisticReaction(post, reactionId, capabilities.mainReactionId);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? optimistic : p)));

      try {
        const patch = await apiToggleReaction(post.id, reactionId, {
          currentlyLiked: snapshot.liked,
          topicId: snapshot.topic_id,
        });
        if (patch) {
          setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...patch } : p)));
        }
      } catch (err) {
        // Roll back only the reaction fields, never the whole post: an edit or
        // bookmark that landed while the request was in flight must survive.
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? {
                  ...p,
                  reactions: snapshot.reactions,
                  like_count: snapshot.like_count,
                  liked: snapshot.liked,
                  current_user_reaction: snapshot.current_user_reaction,
                  can_undo_like: snapshot.can_undo_like,
                }
              : p
          )
        );
        onToast(err instanceof Error ? err.message : '回应失败', 'error');
      } finally {
        reactingRef.current.delete(post.id);
        setReactingIds(new Set(reactingRef.current));
      }
    },
    [user, detail?.archived, capabilities.mainReactionId, onToast]
  );

  const handleTogglePicker = useCallback((postId: number) => {
    setBoostPostId(null);
    setPickerPostId((cur) => (cur === postId ? null : postId));
  }, []);

  const handleToggleBoost = useCallback((postId: number) => {
    setPickerPostId(null);
    setBoostPostId((cur) => (cur === postId ? null : postId));
  }, []);

  const handleCreateBoost = useCallback(
    async (post: LdPostItem, raw: string): Promise<boolean> => {
      if (!user) {
        onToast('请先登录后再发送 Boost', 'warning');
        return false;
      }
      if (post.yours) {
        onToast('不能给自己的帖子发送 Boost', 'warning');
        return false;
      }

      const tempId = `pending-${Date.now()}`;
      const optimisticBoost: LdBoostItem = {
        id: tempId,
        raw,
        cooked: `<p>${escapeHtml(raw)}</p>`,
        can_delete: true,
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          avatar_template: user.avatar_template,
        },
      };

      if (boostingRef.current.has(post.id)) return false;
      boostingRef.current.add(post.id);
      setBoostingIds(new Set(boostingRef.current));
      setBoostPostId(null);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, boosts: [...p.boosts, optimisticBoost], can_boost: false }
            : p
        )
      );

      try {
        const created = await apiCreateBoost(post.id, raw, post.topic_id);
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, boosts: p.boosts.map((b) => (b.id === tempId ? created : b)), can_boost: false }
              : p
          )
        );
        onToast('已发送 Boost 快捷回复', 'success');
        return true;
      } catch (err) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, boosts: p.boosts.filter((b) => b.id !== tempId), can_boost: true }
              : p
          )
        );
        onToast(err instanceof Error ? err.message : 'Boost 发送失败', 'error');
        return false;
      } finally {
        boostingRef.current.delete(post.id);
        setBoostingIds(new Set(boostingRef.current));
      }
    },
    [user, onToast]
  );

  const handleDeleteBoost = useCallback(
    async (post: LdPostItem, boost: LdBoostItem) => {
      if (String(boost.id).startsWith('pending-')) return;
      const removedIndexRef: { current: number } = { current: -1 };
      const isMine = user && boost.user.id === user.id;

      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== post.id) return p;
          removedIndexRef.current = p.boosts.findIndex((b) => b.id === boost.id);
          return {
            ...p,
            boosts: p.boosts.filter((b) => b.id !== boost.id),
            can_boost: isMine ? true : p.can_boost,
          };
        })
      );

      try {
        await apiDeleteBoost(boost.id, post.topic_id);
        onToast('已撤回 Boost', 'default');
      } catch (err) {
        // Re-insert only this boost. Replacing the whole array would erase a
        // boost that another tab / poll added while the DELETE was in flight.
        const removedIndex = removedIndexRef.current;
        setPosts((prev) =>
          prev.map((p) => {
            if (p.id !== post.id || p.boosts.some((b) => b.id === boost.id)) return p;
            const boosts = [...p.boosts];
            boosts.splice(Math.max(0, removedIndex), 0, boost);
            return { ...p, boosts, can_boost: post.can_boost };
          })
        );
        onToast(err instanceof Error ? err.message : '删除 Boost 失败', 'error');
      }
    },
    [user, onToast]
  );

  const handleToggleBookmark = useCallback(
    async (post: LdPostItem) => {
      if (!user) {
        onToast('请先登录后再收藏书签', 'warning');
        return;
      }
      try {
        if (post.bookmarked && post.bookmark_id) {
          await apiDeleteBookmark(post.bookmark_id);
          setPosts((prev) =>
            prev.map((p) => (p.id === post.id ? { ...p, bookmarked: false, bookmark_id: null } : p))
          );
          onToast('已取消书签', 'default');
        } else {
          const res = await apiCreateBookmark(post.id);
          setPosts((prev) =>
            prev.map((p) =>
              p.id === post.id ? { ...p, bookmarked: true, bookmark_id: res.id || null } : p
            )
          );
          onToast('已添加到我的书签', 'success');
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : '书签操作失败', 'error');
      }
    },
    [user, onToast]
  );

  const handleStartEdit = useCallback(
    async (post: LdPostItem) => {
      try {
        const raw = post.raw || (await fetchPostRaw(post.id));
        editingRawRef.current = raw;
        setEditingPostId(post.id);
        setEditingRaw(raw);
      } catch (err) {
        onToast(err instanceof Error ? err.message : '获取帖子源码失败', 'error');
      }
    },
    [onToast]
  );

  const handleChangeEditingRaw = useCallback((value: string) => {
    editingRawRef.current = value;
    setEditingRaw(value);
  }, []);

  const handleSaveEdit = useCallback(
    async (post: LdPostItem) => {
      const raw = editingRawRef.current.trim();
      if (!raw || savingEditRef.current) return;
      savingEditRef.current = true;
      setSavingEdit(true);
      try {
        const updated = await apiEditPost(post.id, raw, post.topic_id);
        setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...updated } : p)));
        setEditingPostId(null);
        editingRawRef.current = '';
        onToast('帖子已更新', 'success');
      } catch (err) {
        onToast(err instanceof Error ? err.message : '更新失败', 'error');
      } finally {
        savingEditRef.current = false;
        setSavingEdit(false);
      }
    },
    [onToast]
  );

  const handleCancelEdit = useCallback(() => {
    editingRawRef.current = '';
    setEditingPostId(null);
  }, []);

  const handleReplyToPost = useCallback((postNumber: number, username: string) => {
    setReplyTarget({ postNumber, username });
    setReplyFocusSeq((n) => n + 1);
  }, []);

  const handleReplied = useCallback(
    (created: LdPostItem) => {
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
      onToast(`已回复至 #${created.post_number}`, 'success');
      later(100, () => {
        const el = bodyRef.current?.querySelector(`[data-post-number="${created.post_number}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    },
    [onToast, later]
  );

  const collectGalleryImages = useCallback(
    (clickedUrl: string) => {
      const imgs = Array.from(
        bodyRef.current?.querySelectorAll<HTMLImageElement>('img.ld-content-img') || []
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
      if (target.tagName === 'IMG' && target.classList.contains('ld-content-img')) {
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
      const topicMatch = /^(?:https?:\/\/[^/]+)?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i.exec(href);
      if (topicMatch) {
        e.preventDefault();
        onOpenTopic(parseInt(topicMatch[1], 10), topicMatch[2] ? parseInt(topicMatch[2], 10) : undefined);
        return;
      }
      const userMatch = /^(?:https?:\/\/[^/]+)?\/u\/([^/?#]+)$/i.exec(href);
      if (userMatch) {
        e.preventDefault();
        onOpenProfile(decodeURIComponent(userMatch[1]));
      }
    },
    [collectGalleryImages, onOpenTopic, onOpenProfile]
  );

  // Zero-re-render scroll handler using rAF + direct DOM transform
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
    });
  }, []);

  const panelRef = useFocusTrap<HTMLDivElement>(Boolean(topicId), {
    initialFocus: '.ld-icon-btn',
  });

  const opPost = posts.find((p) => p.post_number === 1) || posts[0];
  const category = detail ? categoryMap.get(detail.category_id) : undefined;
  const canReplyTopic = Boolean(detail && user && detail.can_create_post && !detail.closed && !detail.archived);

  return (
    <div class={`ld-sheet-layer ${topicId ? 'is-open' : ''}`} aria-hidden={!topicId}>
      <div class="ld-sheet-scrim" onClick={onClose} />
      <div
        ref={panelRef}
        class={`ld-sheet-panel ${settings.topicSheetExpanded ? 'is-expanded' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={detail?.title || '话题阅读'}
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
          onToggleSearch={() => {
            setSearchOpen((v) => !v);
            later(40, () => searchInputRef.current?.focus());
          }}
          onToggleOnlyOp={() => setOnlyOp((v) => !v)}
          onToggleBookmark={handleToggleBookmark}
          onToggleExpand={onToggleExpand}
          onToast={onToast}
        />

        <InPostSearch
          open={searchOpen}
          term={searchTerm}
          inputRef={searchInputRef}
          onChange={setSearchTerm}
          onJump={(floor) => void jumpToFloor(floor)}
          onClose={() => {
            setSearchOpen(false);
            setSearchTerm('');
          }}
        />

        {/* Scrollable Content */}
        <div ref={scrollRef} class="ld-sheet-scroll" onScroll={handleScroll}>
          <div ref={bodyRef} class="ld-article-wrap" onClick={handleProseClick}>
            {loading && !detail && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '12px' }}>
                <div class="ld-skel" style={{ width: '78%', height: '28px' }} />
                <div class="ld-skel" style={{ width: '40%', height: '16px' }} />
                <div class="ld-skel" style={{ width: '100%', height: '180px', borderRadius: '14px' }} />
                <div class="ld-skel" style={{ width: '100%', height: '110px', borderRadius: '14px' }} />
              </div>
            )}

            {error && !loading && (
              <div class="ld-empty">
                <div style={{ fontWeight: 600 }}>{error}</div>
                {topicId && (
                  <a class="ld-btn ld-btn-secondary ld-btn-sm" href={`/t/${topicId}`}>
                    前往原帖查看
                  </a>
                )}
              </div>
            )}

            {detail && (
              <>
                <h1 class="ld-article-title">{detail.title}</h1>
                <div class="ld-article-tags">
                  {category && (
                    <button
                      type="button"
                      class="ld-cat-pill"
                      onClick={() => {
                        onClose();
                        onSelectCategory(category.id);
                      }}
                    >
                      <span class="ld-cat-dot" style={{ backgroundColor: `#${category.color}` }} />
                      {category.name}
                    </button>
                  )}
                  {detail.tags.map((t) => (
                    <button
                      key={t.slug}
                      type="button"
                      class="ld-tag-pill"
                      onClick={() => {
                        onClose();
                        onSelectTag(t.slug);
                      }}
                    >
                      #{t.name}
                    </button>
                  ))}
                  <span
                    class="ld-num"
                    style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)', marginLeft: 'auto' }}
                  >
                    {formatCompactCount(detail.views)} 浏览 · {detail.posts_count} 楼 · {detail.like_count} 赞
                  </span>
                </div>

                {visiblePosts.map((post) => (
                  <TopicPostCard
                    key={post.id}
                    post={post}
                    isOp={post.post_number === 1}
                    isOpAuthor={post.username === opUsername}
                    isHighlighted={highlightedFloor === post.post_number}
                    isEditing={editingPostId === post.id}
                    editingRaw={editingPostId === post.id ? editingRaw : ''}
                    savingEdit={editingPostId === post.id && savingEdit}
                    isPickerOpen={pickerPostId === post.id}
                    isBoostOpen={boostPostId === post.id}
                    isReacting={reactingIds.has(post.id)}
                    isBoosting={boostingIds.has(post.id)}
                    canReply={canReplyTopic}
                    topicArchived={detail.archived}
                    autoFoldLongCode={settings.autoFoldLongCode}
                    user={user}
                    capabilities={capabilities}
                    onOpenProfile={onOpenProfile}
                    onJumpToFloor={jumpToFloor}
                    onToggleReaction={handleToggleReaction}
                    onTogglePicker={handleTogglePicker}
                    onToggleBoost={handleToggleBoost}
                    onCreateBoost={handleCreateBoost}
                    onDeleteBoost={handleDeleteBoost}
                    onToggleBookmark={handleToggleBookmark}
                    onStartEdit={handleStartEdit}
                    onChangeEditingRaw={handleChangeEditingRaw}
                    onCancelEdit={handleCancelEdit}
                    onSaveEdit={handleSaveEdit}
                    onReplyToPost={handleReplyToPost}
                    onToast={onToast}
                  />
                ))}

                {unloadedIds.length > 0 && (
                  <div class="ld-load-more">
                    <button
                      type="button"
                      class="ld-btn ld-btn-secondary"
                      disabled={loadingMore}
                      onClick={() => void handleLoadMorePosts()}
                    >
                      {loadingMore
                        ? '正在加载后续回复…'
                        : `加载后续回复（剩余 ${unloadedIds.length} 楼）`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Isolated Bottom Elastic Reply Composer */}
        {detail && canReplyTopic && (
          <ReplyDock
            topicId={detail.id}
            replyTarget={replyTarget}
            focusSeq={replyFocusSeq}
            onClearTarget={() => setReplyTarget(null)}
            onReplied={handleReplied}
            onToast={onToast}
          />
        )}
      </div>
    </div>
  );
}
