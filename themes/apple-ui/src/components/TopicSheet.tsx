import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdCurrentUser,
  LdPostItem,
  LdSettings,
  LdTopicDetail,
} from '@ld-shared/types/discourse';
import {
  apiCreateBookmark,
  apiCreateReply,
  apiDeleteBookmark,
  apiEditPost,
  apiSendTimings,
  apiToggleReaction,
  apiUploadImage,
  fetchPostRaw,
  fetchTopicDetail,
  fetchTopicPostsByIds,
  isAbortError,
} from '@ld-shared/services/discourse-api';
import {
  formatCompactCount,
  formatExactTime,
  formatRelativeTime,
  formatTrustLevel,
  getReactionEmoji,
  REACTION_LIST,
  resolveAvatarUrl,
} from '@ld-shared/utils/format';
import { enhanceDiscourseProse } from '@ld-shared/utils/rich-render';
import { buildTopicMarkdown, downloadMarkdown } from '@ld-shared/utils/export-md';
import { loadDraft, saveDraft } from '@ld-shared/services/storage';
import {
  IconBookmark,
  IconChevronDown,
  IconChevronUp,
  IconClose,
  IconDownload,
  IconEdit,
  IconExpand,
  IconExternal,
  IconImage,
  IconReply,
  IconSearch,
  IconSend,
  IconSmile,
} from './Icons';

interface TopicSheetProps {
  topicId: number | null;
  initialPostNumber?: number;
  user: LdCurrentUser | null;
  categories: LdCategory[];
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

export function TopicSheet({
  topicId,
  initialPostNumber,
  user,
  categories,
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
  const [scrollProgress, setScrollProgress] = useState(0);
  const [highlightedFloor, setHighlightedFloor] = useState<number | null>(null);

  // In-topic search & floor jump
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Reaction picker state (postId)
  const [pickerPostId, setPickerPostId] = useState<number | null>(null);

  // Reply composer state
  const [replyText, setReplyText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ postNumber: number; username: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Post inline editing state
  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [editingRaw, setEditingRaw] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const categoryMap = useMemo(() => {
    const m = new Map<number, LdCategory>();
    for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  // Fetch topic when topicId changes
  useEffect(() => {
    if (!topicId) {
      setDetail(null);
      setPosts([]);
      setError(null);
      return;
    }

    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    setOnlyOp(false);
    setSearchOpen(false);
    setSearchTerm('');
    setReplyTarget(null);
    setEditingPostId(null);
    setPickerPostId(null);
    setShowStickyTitle(false);
    setScrollProgress(0);
    setReplyText(loadDraft(`reply:${topicId}`));

    void fetchTopicDetail(topicId, { postNumber: initialPostNumber, signal: ctrl.signal })
      .then((d) => {
        setDetail(d);
        setPosts(d.posts);
        onTopicLoaded(d);
        if (initialPostNumber && initialPostNumber > 1) {
          setHighlightedFloor(initialPostNumber);
          window.setTimeout(() => {
            const el = bodyRef.current?.querySelector(`[data-post-number="${initialPostNumber}"]`);
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 120);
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
  }, [topicId, initialPostNumber]);

  // Sync Discourse read timings so TL3 stats & unread badges stay accurate
  useEffect(() => {
    if (!detail || !user || !settings.syncReadTimings || posts.length === 0) return;
    const timer = window.setTimeout(() => {
      const nums = posts.slice(0, 12).map((p) => p.post_number);
      void apiSendTimings(detail.id, nums, 2500);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [detail?.id, posts.length, user, settings.syncReadTimings]);

  // Enhance Discourse cooked prose whenever posts render
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || posts.length === 0) return;
    enhanceDiscourseProse(el, {
      autoFoldLongCode: settings.autoFoldLongCode,
      onToast,
    });
  }, [posts, settings.autoFoldLongCode, onToast]);

  // Keyboard shortcuts specific to open TopicSheet (F search, S export)
  useEffect(() => {
    if (!topicId) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        if (detail) {
          const md = buildTopicMarkdown(detail, posts, settings.defaultMdExportMode, categoryMap.get(detail.category_id));
          downloadMarkdown(detail.title, md);
          onToast('已导出 Markdown 文件', 'success');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [topicId, detail, posts, settings.defaultMdExportMode, categoryMap, onToast]);

  const opUsername = useMemo(
    () => posts.find((p) => p.post_number === 1)?.username || posts[0]?.username || '',
    [posts]
  );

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
          p.cooked.toLowerCase().includes(q)
      );
    }
    return list;
  }, [posts, onlyOp, opUsername, searchTerm]);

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
      // Fetch topic centered around that floor
      try {
        setLoadingMore(true);
        const around = await fetchTopicDetail(detail.id, { postNumber: floorNum, force: true });
        setPosts((prev) => {
          const map = new Map(prev.map((p) => [p.id, p]));
          for (const p of around.posts) map.set(p.id, p);
          return Array.from(map.values()).sort((a, b) => a.post_number - b.post_number);
        });
        setHighlightedFloor(floorNum);
        window.setTimeout(() => {
          const el = bodyRef.current?.querySelector(`[data-post-number="${floorNum}"]`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 120);
      } catch (err) {
        onToast(err instanceof Error ? err.message : `无法跳转到 #${floorNum}`, 'error');
      } finally {
        setLoadingMore(false);
      }
    },
    [detail, onToast]
  );

  const handleToggleReaction = async (post: LdPostItem, reactionId: string) => {
    if (!user) {
      onToast('请先登录后再回应帖子', 'warning');
      return;
    }
    setPickerPostId(null);
    try {
      const res = await apiToggleReaction(post.id, reactionId);
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== post.id) return p;
          if (res.reactions) {
            return {
              ...p,
              reactions: res.reactions.filter((r) => r.count > 0),
              current_user_reaction: res.current_user_reaction ?? null,
            };
          }
          // Optimistic fallback for heart
          const nextLiked = !p.liked;
          return {
            ...p,
            liked: nextLiked,
            like_count: Math.max(0, p.like_count + (nextLiked ? 1 : -1)),
          };
        })
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '回应失败', 'error');
    }
  };

  const handleToggleBookmark = async (post: LdPostItem) => {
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
  };

  const handleStartEdit = async (post: LdPostItem) => {
    try {
      const raw = post.raw || (await fetchPostRaw(post.id));
      setEditingPostId(post.id);
      setEditingRaw(raw);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '获取帖子源码失败', 'error');
    }
  };

  const handleSaveEdit = async (post: LdPostItem) => {
    if (!editingRaw.trim() || savingEdit) return;
    setSavingEdit(true);
    try {
      const updated = await apiEditPost(post.id, editingRaw.trim(), post.topic_id);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...updated } : p)));
      setEditingPostId(null);
      onToast('帖子已更新', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '更新失败', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const uploadImageFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await apiUploadImage(file);
      const next = replyText ? `${replyText}\n${res.markdown}\n` : `${res.markdown}\n`;
      setReplyText(next);
      if (topicId) saveDraft(`reply:${topicId}`, next);
      onToast('图片已上传并插入 Markdown', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitReply = async () => {
    if (!detail || !replyText.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await apiCreateReply({
        topicId: detail.id,
        raw: replyText.trim(),
        replyToPostNumber: replyTarget?.postNumber || null,
      });
      setPosts((prev) => [...prev, created]);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              posts_count: prev.posts_count + 1,
              highest_post_number: Math.max(prev.highest_post_number, created.post_number),
              stream: [...prev.stream, created.id],
            }
          : prev
      );
      setReplyText('');
      setReplyTarget(null);
      saveDraft(`reply:${detail.id}`, '');
      onToast(`已回复至 #${created.post_number}`, 'success');
      window.setTimeout(() => {
        const el = bodyRef.current?.querySelector(`[data-post-number="${created.post_number}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '回复发送失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const collectGalleryImages = (clickedUrl: string) => {
    const imgs = Array.from(bodyRef.current?.querySelectorAll<HTMLImageElement>('img.ld-content-img') || [])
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
  };

  const handleProseClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // Image click -> Lightbox
    if (target.tagName === 'IMG' && target.classList.contains('ld-content-img')) {
      e.preventDefault();
      const img = target as HTMLImageElement;
      const anchor = img.closest('a.lightbox') as HTMLAnchorElement | null;
      collectGalleryImages(anchor?.href || img.src);
      return;
    }
    // Internal Discourse link interception
    const link = target.closest('a') as HTMLAnchorElement | null;
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (link.classList.contains('lightbox')) {
      e.preventDefault();
      collectGalleryImages(link.href);
      return;
    }
    const topicMatch = /^(?:https?:\/\/linux\.do)?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i.exec(href);
    if (topicMatch) {
      e.preventDefault();
      onOpenTopic(parseInt(topicMatch[1], 10), topicMatch[2] ? parseInt(topicMatch[2], 10) : undefined);
      return;
    }
    const userMatch = /^(?:https?:\/\/linux\.do)?\/u\/([^/?#]+)$/i.exec(href);
    if (userMatch) {
      e.preventDefault();
      onOpenProfile(decodeURIComponent(userMatch[1]));
    }
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowStickyTitle(el.scrollTop > 88);
    const max = Math.max(1, el.scrollHeight - el.clientHeight);
    setScrollProgress(Math.min(1, el.scrollTop / max));
  };

  const opPost = posts.find((p) => p.post_number === 1) || posts[0];
  const category = detail ? categoryMap.get(detail.category_id) : undefined;

  return (
    <div class={`ld-sheet-layer ${topicId ? 'is-open' : ''}`} aria-hidden={!topicId}>
      <div class="ld-sheet-scrim" onClick={onClose} />
      <div
        class={`ld-sheet-panel ${settings.topicSheetExpanded ? 'is-expanded' : ''}`}
        role="dialog"
        aria-label={detail?.title || '话题阅读'}
      >
        <div class="ld-sheet-header">
          <div class="ld-sheet-header-left">
            <button type="button" class="ld-icon-btn" onClick={onClose} title="关闭 (Esc)">
              <IconClose size={17} />
            </button>
            <button
              type="button"
              class="ld-icon-btn"
              disabled={!hasPrev}
              onClick={onPrevTopic}
              title="上一篇 ([)"
            >
              <IconChevronUp size={16} />
            </button>
            <button
              type="button"
              class="ld-icon-btn"
              disabled={!hasNext}
              onClick={onNextTopic}
              title="下一篇 (])"
            >
              <IconChevronDown size={16} />
            </button>
          </div>

          <div class={`ld-sheet-header-title ${showStickyTitle ? 'is-visible' : ''}`}>
            {detail?.title || ''}
          </div>

          <div class="ld-sheet-header-right">
            <button
              type="button"
              class={`ld-icon-btn ${searchOpen ? 'is-active' : ''}`}
              onClick={() => {
                setSearchOpen((v) => !v);
                window.setTimeout(() => searchInputRef.current?.focus(), 40);
              }}
              title="帖内搜索或跳转楼层 (F)"
            >
              <IconSearch size={15} />
            </button>
            <button
              type="button"
              class={`ld-chip-btn ${onlyOp ? 'is-active' : ''}`}
              onClick={() => setOnlyOp((v) => !v)}
              title="只看楼主发言"
            >
              只看楼主
            </button>
            {opPost && (
              <button
                type="button"
                class={`ld-icon-btn ${opPost.bookmarked ? 'is-active' : ''}`}
                onClick={() => handleToggleBookmark(opPost)}
                title={opPost.bookmarked ? '取消书签' : '收藏到书签'}
              >
                <IconBookmark size={15} filled={opPost.bookmarked} />
              </button>
            )}
            {detail && (
              <button
                type="button"
                class="ld-icon-btn"
                onClick={() => {
                  const md = buildTopicMarkdown(detail, posts, settings.defaultMdExportMode, category);
                  downloadMarkdown(detail.title, md);
                  onToast('已导出 Markdown 文件', 'success');
                }}
                title="导出 Markdown (S)"
              >
                <IconDownload size={15} />
              </button>
            )}
            <button
              type="button"
              class={`ld-icon-btn ${settings.topicSheetExpanded ? 'is-active' : ''}`}
              onClick={onToggleExpand}
              title="切换阅读宽幅 (W)"
            >
              <IconExpand size={15} />
            </button>
            {detail && (
              <a
                class="ld-icon-btn"
                href={`/t/${detail.slug}/${detail.id}`}
                target="_blank"
                rel="noopener noreferrer"
                title="新标签页打开原帖"
              >
                <IconExternal size={15} />
              </a>
            )}
          </div>

          <div class="ld-progress-line" style={{ transform: `scaleX(${scrollProgress})` }} />
        </div>

        {/* In-topic search & floor jumper */}
        {searchOpen && (
          <div class="ld-inpost-search">
            <IconSearch size={14} />
            <input
              ref={searchInputRef}
              class="ld-input"
              style={{ flex: 1, height: '30px' }}
              placeholder="输入关键词筛选楼层，或输入 #楼层号（如 #25）回车直达…"
              value={searchTerm}
              onInput={(e) => setSearchTerm((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const m = /^#?(\d+)$/.exec(searchTerm.trim());
                  if (m) void jumpToFloor(parseInt(m[1], 10));
                }
              }}
            />
            {/^#?\d+$/.test(searchTerm.trim()) && (
              <button
                type="button"
                class="ld-btn ld-btn-primary ld-btn-sm"
                onClick={() => {
                  const m = /^#?(\d+)$/.exec(searchTerm.trim());
                  if (m) void jumpToFloor(parseInt(m[1], 10));
                }}
              >
                跳转
              </button>
            )}
            <button
              type="button"
              class="ld-icon-btn"
              style={{ width: '28px', height: '28px' }}
              onClick={() => {
                setSearchOpen(false);
                setSearchTerm('');
              }}
            >
              <IconClose size={14} />
            </button>
          </div>
        )}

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

                {visiblePosts.map((post) => {
                  const isOp = post.post_number === 1;
                  const isOpAuthor = post.username === opUsername;
                  const tl = typeof post.trust_level === 'number' ? formatTrustLevel(post.trust_level) : null;
                  const isEditing = editingPostId === post.id;

                  return (
                    <article
                      key={post.id}
                      data-post-number={post.post_number}
                      class={`ld-post-block ${isOp ? 'is-op' : ''} ${highlightedFloor === post.post_number ? 'is-highlighted' : ''}`}
                    >
                      <div class="ld-post-head">
                        <button
                          type="button"
                          class="ld-author-line"
                          onClick={() => onOpenProfile(post.username)}
                        >
                          <img
                            class="ld-avatar"
                            src={resolveAvatarUrl(post.avatar_template, 80)}
                            alt={post.username}
                            width={36}
                            height={36}
                            loading="lazy"
                          />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span class="ld-author-name">{post.name || post.username}</span>
                              {isOpAuthor && <span class="ld-micro-badge is-pin">楼主</span>}
                              {tl && <span class={`ld-tl-badge is-${tl.tone}`}>{tl.short}</span>}
                              {(post.admin || post.moderator) && (
                                <span class="ld-micro-badge is-solved">管理</span>
                              )}
                            </div>
                            <div class="ld-author-sub">
                              <span>@{post.username}</span>
                              <span title={formatExactTime(post.created_at)}>
                                · {formatRelativeTime(post.created_at)}
                              </span>
                            </div>
                          </div>
                        </button>

                        <span class="ld-floor-num ld-num">#{post.post_number}</span>
                      </div>

                      {post.reply_to_post_number && (
                        <button
                          type="button"
                          class="ld-reply-ref"
                          onClick={() => void jumpToFloor(post.reply_to_post_number!)}
                        >
                          <IconReply size={12} />
                          <span>
                            回复 #{post.reply_to_post_number}
                            {post.reply_to_user?.username ? ` @${post.reply_to_user.username}` : ''}
                          </span>
                        </button>
                      )}

                      {isEditing ? (
                        <div class="ld-composer-box" style={{ marginBottom: '10px' }}>
                          <textarea
                            class="ld-composer-textarea"
                            rows={6}
                            value={editingRaw}
                            onInput={(e) => setEditingRaw((e.target as HTMLTextAreaElement).value)}
                          />
                          <div class="ld-composer-bar">
                            <span style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)' }}>
                              编辑 #{post.post_number}
                            </span>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button
                                type="button"
                                class="ld-btn ld-btn-ghost ld-btn-sm"
                                onClick={() => setEditingPostId(null)}
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                class="ld-btn ld-btn-primary ld-btn-sm"
                                disabled={savingEdit}
                                onClick={() => void handleSaveEdit(post)}
                              >
                                {savingEdit ? '保存中…' : '保存修改'}
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div class="ld-prose" dangerouslySetInnerHTML={{ __html: post.cooked }} />
                      )}

                      {/* Reactions & Post Actions */}
                      <div class="ld-post-actions">
                        <div class="ld-reactions-row">
                          {post.reactions.length > 0 ? (
                            post.reactions.map((r) => {
                              const mine = post.current_user_reaction?.id === r.id;
                              return (
                                <button
                                  key={r.id}
                                  type="button"
                                  class={`ld-react-pill ${mine ? 'is-mine' : ''}`}
                                  onClick={() => void handleToggleReaction(post, r.id)}
                                  title={r.id}
                                >
                                  <span>{getReactionEmoji(r.id)}</span>
                                  <span class="ld-num">{r.count}</span>
                                </button>
                              );
                            })
                          ) : (
                            <button
                              type="button"
                              class={`ld-react-pill ${post.liked ? 'is-mine' : ''}`}
                              onClick={() => void handleToggleReaction(post, 'heart')}
                            >
                              <span>❤️</span>
                              {post.like_count > 0 && <span class="ld-num">{post.like_count}</span>}
                            </button>
                          )}

                          <button
                            type="button"
                            class="ld-react-pill"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPickerPostId((cur) => (cur === post.id ? null : post.id));
                            }}
                            title="更多表情回应"
                          >
                            <IconSmile size={14} />
                          </button>

                          {pickerPostId === post.id && (
                            <div class="ld-react-picker" onClick={(e) => e.stopPropagation()}>
                              {REACTION_LIST.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  class="ld-react-opt"
                                  title={item.label}
                                  onClick={() => void handleToggleReaction(post, item.id)}
                                >
                                  {item.emoji}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          {post.can_edit && !isEditing && (
                            <button
                              type="button"
                              class="ld-btn ld-btn-ghost ld-btn-sm"
                              onClick={() => void handleStartEdit(post)}
                            >
                              <IconEdit size={13} />
                              编辑
                            </button>
                          )}
                          <button
                            type="button"
                            class={`ld-btn ld-btn-ghost ld-btn-sm ${post.bookmarked ? 'is-active' : ''}`}
                            onClick={() => void handleToggleBookmark(post)}
                          >
                            <IconBookmark size={13} filled={post.bookmarked} />
                            {post.bookmarked ? '已收藏' : '书签'}
                          </button>
                          {user && detail.can_create_post && !detail.closed && (
                            <button
                              type="button"
                              class="ld-btn ld-btn-ghost ld-btn-sm"
                              onClick={() => {
                                setReplyTarget({ postNumber: post.post_number, username: post.username });
                                textareaRef.current?.focus();
                              }}
                            >
                              <IconReply size={13} />
                              回复
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}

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

        {/* Bottom Elastic Reply Composer */}
        {detail && user && detail.can_create_post && !detail.closed && (
          <div class="ld-composer-dock">
            {replyTarget && (
              <div class="ld-composer-reply-bar">
                <span>
                  正在回复 #{replyTarget.postNumber} @{replyTarget.username}
                </span>
                <button type="button" onClick={() => setReplyTarget(null)}>
                  <IconClose size={14} />
                </button>
              </div>
            )}

            <div class="ld-composer-box">
              <textarea
                ref={textareaRef}
                class="ld-composer-textarea"
                rows={replyText.includes('\n') ? 3 : 2}
                placeholder="写下你的想法…支持 Markdown、Ctrl+V 粘贴图片、Ctrl+Enter 发送"
                value={replyText}
                onInput={(e) => {
                  const val = (e.target as HTMLTextAreaElement).value;
                  setReplyText(val);
                  if (topicId) saveDraft(`reply:${topicId}`, val);
                }}
                onPaste={(e) => {
                  const files = Array.from(e.clipboardData?.files || []).filter((f) =>
                    f.type.startsWith('image/')
                  );
                  if (files.length > 0) {
                    e.preventDefault();
                    void uploadImageFile(files[0]);
                  }
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleSubmitReply();
                  }
                }}
              />

              <div class="ld-composer-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = (e.target as HTMLInputElement).files?.[0];
                      if (file) void uploadImageFile(file);
                      (e.target as HTMLInputElement).value = '';
                    }}
                  />
                  <button
                    type="button"
                    class="ld-btn ld-btn-ghost ld-btn-sm"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <IconImage size={14} />
                    {uploading ? '上传中…' : '上传图片'}
                  </button>
                </div>

                <button
                  type="button"
                  class="ld-btn ld-btn-primary ld-btn-sm"
                  disabled={submitting || !replyText.trim()}
                  onClick={() => void handleSubmitReply()}
                >
                  <IconSend size={13} />
                  {submitting ? '发送中…' : '发布回复'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
