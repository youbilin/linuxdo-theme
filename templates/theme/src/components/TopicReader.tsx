import { Fragment } from 'preact';
import { memo } from '@ld-shared/utils/memo';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type {
  LdAcceptedAnswer,
  LdCurrentUser,
  LdPostItem,
  LdReaderMode,
  LdSiteCapabilities,
  LdTopicDetail,
} from '@ld-shared/types/discourse';
import { apiCreateReply } from '@ld-shared/services/discourse-api';
import { buildTopicUrl } from '@ld-shared/router/routes';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import { useTopicReader } from '@ld-shared/hooks/useTopicReader';
import { insertTextAtCursor } from '@ld-shared/theme/dom';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { EmojiBar } from '@ld-shared/ui/EmojiBar';
import { QuotePopover } from '@ld-shared/ui/QuotePopover';
import { scrollFloorIntoView, type PostStreamGap } from '@ld-shared/utils/post-stream';
import { enhanceDiscourseProse } from '@ld-shared/utils/rich-render';
import { ReactionBar } from './ReactionBar';

type ToastTone = 'default' | 'success' | 'error' | 'warning';

interface TopicReaderProps {
  topicId: number | null;
  onClose: () => void;
  onToast: (text: string, tone?: ToastTone) => void;
  topicSlug?: string;
  onLoaded?: (detail: LdTopicDetail) => void;
  initialFloor?: number;
  expanded?: boolean;
  readerMode?: LdReaderMode;
  autoFoldLongCode?: boolean;
  capabilities?: LdSiteCapabilities;
  user?: LdCurrentUser | null;
  showReactions?: boolean;
  showComposer?: boolean;
  onToggleExpand?: () => void;
}

interface ReaderPostRowProps {
  prefix: string;
  post: LdPostItem;
  isHighlighted: boolean;
  isSolution: boolean;
  opSolutions?: LdAcceptedAnswer[];
  showReactions: boolean;
  capabilities?: LdSiteCapabilities;
  onJumpToFloor: (floor: number) => void;
  onPatch: (postId: number, patch: Partial<LdPostItem>) => void;
  onToast: (text: string, tone?: ToastTone) => void;
}

/** Memoized post row so typing in the reply dock or floor input never re-renders all posts. */
const ReaderPostRow = memo(function ReaderPostRow({
  prefix,
  post,
  isHighlighted,
  isSolution,
  opSolutions,
  showReactions,
  capabilities,
  onJumpToFloor,
  onPatch,
  onToast,
}: ReaderPostRowProps) {
  return (
    <div
      class={`${prefix}-post${isSolution ? ' is-solution' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
      data-post-number={post.post_number}
      data-post-username={post.username}
      data-ld-part="post-block"
    >
      <div class={`${prefix}-post-author`}>
        @{post.username}
        <span>#{post.post_number}</span>
        {isSolution && <span class={`${prefix}-solved-badge`} data-ld-part="solution-badge">✓ 解决方案</span>}
      </div>
      <div
        class={`${prefix}-prose`}
        data-ld-part="prose"
        dangerouslySetInnerHTML={{ __html: post.cooked }}
      />
      {opSolutions && opSolutions.length > 0 && (
        <div class={`${prefix}-solution-box`} data-ld-part="solution-box">
          {opSolutions.map((ans) => (
            <aside key={ans.post_number} class={`${prefix}-solution-card`} aria-label={`解决方案 #${ans.post_number}`}>
              <div class={`${prefix}-solution-head`}>
                <span class={`${prefix}-solved-badge`}>✓ 解决方案</span>
                <span>
                  由 {ans.name || (ans.username ? `@${ans.username}` : '坛友')} 在 #{ans.post_number} 楼解决
                </span>
                <button
                  type="button"
                  class={`${prefix}-solution-jump`}
                  onClick={() => onJumpToFloor(ans.post_number)}
                >
                  跳转 #{ans.post_number} →
                </button>
              </div>
              {ans.excerpt && (
                <div
                  class={`${prefix}-solution-excerpt ${prefix}-prose`}
                  dangerouslySetInnerHTML={{ __html: ans.excerpt }}
                />
              )}
            </aside>
          ))}
        </div>
      )}
      {showReactions && (
        <ReactionBar
          post={post}
          capabilities={capabilities}
          onPatch={onPatch}
          onToast={onToast}
        />
      )}
    </div>
  );
});

/**
 * Multi-mode reading surface (`sheet` | `centered` | `split`):
 * - Floor-based pagination & jumpToFloor / loadTail via `useTopicReader`
 * - Incremental O(1) prose enhancement via `enhanceDiscourseProse`
 * - Memoized post rows + optional ReactionBar + quick reply dock (`apiCreateReply`)
 * - GPU-composited transitions & focus trap when displayed as an overlay
 */
export const TopicReader = memo(function TopicReader({
  topicId,
  onClose,
  onToast,
  topicSlug,
  onLoaded,
  initialFloor,
  expanded = false,
  readerMode = 'sheet',
  autoFoldLongCode = true,
  capabilities,
  user,
  showReactions = true,
  showComposer = true,
  onToggleExpand,
}: TopicReaderProps) {
  const prefix = getThemeRuntime().classPrefix;
  const isOverlay = readerMode !== 'split';
  const panelRef = useFocusTrap<HTMLElement>(Boolean(topicId) && isOverlay, {
    initialFocus: '[data-autofocus]',
  });
  const bodyRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const suppressAutoLoadUntilRef = useRef(0);
  const jumpedInitialRef = useRef<string>('');
  const [floorInput, setFloorInput] = useState('');
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const replyInputRef = useRef<HTMLTextAreaElement>(null);

  const handleError = useCallback(
    (message: string, tone: ToastTone = 'error') => onToast(message, tone),
    [onToast]
  );

  const reader = useTopicReader({
    topicId,
    initialPostNumber: initialFloor,
    onError: handleError,
    onLoaded,
  });
  const readerRef = useRef(reader);
  readerRef.current = reader;

  const {
    detail,
    posts,
    loading,
    loadingMore,
    error,
    trailingCount,
    skippedCount,
    leadingGap,
    gapsBeforePostId,
    atEnd,
    exhausted,
    autoLoadPaused,
  } = reader;

  const scrollToFloor = useCallback((floor: number) => {
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-post-number="${floor}"]`);
    return scrollFloorIntoView(bodyRef.current, el);
  }, []);

  const expandGap = useCallback(async (gap: PostStreamGap, edge: 'start' | 'end') => {
    const scroller = bodyRef.current;
    const prevHeight = edge === 'end' && scroller ? scroller.scrollHeight : 0;
    const loaded = await readerRef.current.loadGap(gap.ids, edge);
    if (loaded > 0 && edge === 'end' && scroller && prevHeight > 0) {
      requestAnimationFrame(() => {
        const delta = scroller.scrollHeight - prevHeight;
        if (delta > 0) scroller.scrollTop += delta;
      });
    }
  }, []);

  const jumpToFloor = useCallback(
    async (floor: number) => {
      suppressAutoLoadUntilRef.current = Date.now() + 2200;
      const hit = await readerRef.current.jumpToFloor(floor);
      if (!hit) return;
      setHighlighted(hit.post_number);
      requestAnimationFrame(() => scrollToFloor(hit.post_number));
    },
    [scrollToFloor]
  );

  useEffect(() => {
    if (!detail || !initialFloor || initialFloor <= 1) return;
    const key = `${detail.id}:${initialFloor}`;
    if (jumpedInitialRef.current === key) return;
    jumpedInitialRef.current = key;
    void jumpToFloor(initialFloor);
  }, [detail, initialFloor, jumpToFloor]);

  useEffect(() => {
    if (!topicId) {
      jumpedInitialRef.current = '';
      setReplyText('');
    }
  }, [topicId]);

  const jumpToEnd = useCallback(async () => {
    if (!detail) return;
    suppressAutoLoadUntilRef.current = Date.now() + 2400;
    const alreadyLoaded = posts.length > 0 ? posts[posts.length - 1].post_number : 0;
    if (atEnd && alreadyLoaded > 0) {
      setHighlighted(alreadyLoaded);
      scrollToFloor(alreadyLoaded);
      return;
    }
    const floor = await readerRef.current.loadTail();
    if (floor === null) return;
    setHighlighted(floor);
    requestAnimationFrame(() => scrollToFloor(floor));
  }, [atEnd, detail, posts, scrollToFloor]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || posts.length === 0) return;
    enhanceDiscourseProse(body, { autoFoldLongCode, onToast });
  }, [posts, autoFoldLongCode, onToast]);

  // Passive scroll listener for progress line + automatic trailing pagination near bottom.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !topicId) return;
    let frame = 0;
    let prevTop = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (progressRef.current) {
          const max = Math.max(1, body.scrollHeight - body.clientHeight);
          progressRef.current.style.transform = `scaleX(${Math.min(1, body.scrollTop / max)})`;
        }
        const movedDown = body.scrollTop >= prevTop;
        prevTop = body.scrollTop;
        if (!movedDown || Date.now() < suppressAutoLoadUntilRef.current) return;
        const current = readerRef.current;
        if (
          current.loadingMore ||
          current.exhausted ||
          current.autoLoadPaused ||
          current.trailingCount <= 0
        ) {
          return;
        }
        const nearBottom = body.scrollTop + body.clientHeight >= body.scrollHeight - 280;
        if (nearBottom) void current.loadMore();
      });
    };
    body.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      body.removeEventListener('scroll', onScroll);
    };
  }, [topicId]);

  useEffect(() => {
    if (!highlighted) return;
    const timer = window.setTimeout(() => setHighlighted(null), 2200);
    return () => window.clearTimeout(timer);
  }, [highlighted]);

  const sendReply = async () => {
    if (!detail || sendingReply) return;
    const raw = replyText.trim();
    const minLen =
      detail.archetype === 'private_message'
        ? (capabilities?.minPmPostLength ?? 3)
        : (capabilities?.minPostLength ?? 16);
    if (raw.length < minLen) {
      onToast(`回复内容至少需要 ${minLen} 个字符`, 'warning');
      return;
    }
    setSendingReply(true);
    try {
      const created = await apiCreateReply({ topicId: detail.id, raw });
      setReplyText('');
      if (created.enqueued) {
        onToast(created.message || '回复已提交，等待审核', 'default');
        return;
      }
      onToast(
        created.post?.post_number ? `已回复至 #${created.post.post_number}` : '回复已发布',
        'success'
      );
      const floor = await readerRef.current.loadTail();
      if (floor) {
        setHighlighted(floor);
        requestAnimationFrame(() => scrollToFloor(floor));
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '发送回复失败', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  if (!topicId) return null;

  const totalFloors = detail ? Math.max(detail.highest_post_number || 0, detail.posts_count) : 0;
  const lastLoadedFloor = posts.length > 0 ? posts[posts.length - 1].post_number : 0;
  const acceptedAnswers = (detail?.accepted_answers || []).map((ans) => {
    if (ans.excerpt) return ans;
    const hit = posts.find((p) => p.post_number === ans.post_number);
    return hit ? { ...ans, excerpt: hit.cooked } : ans;
  });
  const opSolutions = acceptedAnswers.filter((a) => a.post_number !== 1);
  const solvedFloors = new Set(acceptedAnswers.map((a) => a.post_number));
  const hasOp = posts.some((p) => p.post_number === 1);
  const canReply = Boolean(
    showComposer && detail && user && detail.can_create_post && !detail.closed && !detail.archived
  );

  const panel = (
    <section
      ref={panelRef}
      class={`${prefix}-reader${expanded ? ' is-expanded' : ''}${readerMode === 'centered' ? ' is-centered' : ''}${readerMode === 'split' ? ' is-split' : ''}`}
      role={isOverlay ? 'dialog' : 'region'}
      aria-modal={isOverlay ? 'true' : undefined}
      aria-label={detail?.title || '话题阅读'}
      data-ld-part="sheet-panel"
      onClick={(e) => e.stopPropagation()}
    >
      <header class={`${prefix}-reader-head`} data-ld-part="sheet-header">
        <button
          type="button"
          class={`${prefix}-icon-btn`}
          data-autofocus
          onClick={onClose}
          aria-label="关闭话题"
        >
          ✕
        </button>
        <span>{detail?.title || '加载中…'}</span>
        {onToggleExpand && readerMode !== 'split' && (
          <button
            type="button"
            class={`${prefix}-icon-btn`}
            onClick={onToggleExpand}
            aria-label={expanded ? '退出宽幅阅读' : '宽幅阅读'}
            title="切换宽幅阅读 (W)"
          >
            {expanded ? '⇥' : '⇤'}
          </button>
        )}
        {detail && (
          <a
            class={`${prefix}-reader-link`}
            href={buildTopicUrl(detail.slug || topicSlug, detail.id)}
            target="_blank"
            rel="noreferrer"
          >
            原帖
          </a>
        )}
        <div ref={progressRef} class={`${prefix}-progress-line`} aria-hidden="true" />
      </header>

      {detail && (
        <div class={`${prefix}-reader-nav`} data-ld-part="jump-bar" role="group" aria-label="话题导航">
          <span class={`${prefix}-reader-progress`} data-ld-part="jump-progress">
            {posts.length} / {detail.stream.length || totalFloors} 楼
            {trailingCount > 0 && !exhausted
              ? ` · 后续 ${trailingCount} 未加载`
              : skippedCount > 0
                ? ` · 已跳过 ${skippedCount} 楼`
                : ''}
          </span>
          <div class={`${prefix}-reader-nav-actions`}>
            {trailingCount > 0 && !exhausted && (
              <button
                type="button"
                class={`${prefix}-btn`}
                disabled={loadingMore}
                onClick={() => void reader.loadMore({ manual: true })}
              >
                {loadingMore ? '加载中…' : '加载更多'}
              </button>
            )}
            <button
              type="button"
              class={`${prefix}-btn ${prefix}-btn-primary`}
              disabled={loadingMore}
              onClick={() => void jumpToEnd()}
              title={`跳到最后一楼（#${totalFloors}）`}
            >
              {loadingMore ? '…' : '到底部'}
            </button>
            <form
              class={`${prefix}-floor-form`}
              onSubmit={(e) => {
                e.preventDefault();
                const floor = Number(floorInput);
                if (Number.isFinite(floor) && floor >= 1) void jumpToFloor(floor);
                setFloorInput('');
              }}
            >
              <input
                class={`${prefix}-floor-input`}
                type="number"
                min={1}
                max={totalFloors || undefined}
                placeholder="楼层"
                aria-label="跳转到楼层"
                value={floorInput}
                onInput={(e) => setFloorInput((e.target as HTMLInputElement).value)}
              />
            </form>
          </div>
        </div>
      )}

      <div ref={bodyRef} class={`${prefix}-reader-body`} data-ld-part="sheet-scroll">
        {loading && !detail && <div class={`${prefix}-state`}>正在加载话题…</div>}
        {error && !loading && (
          <div class={`${prefix}-state`} role="alert">
            <p>{error}</p>
            <button type="button" class={`${prefix}-btn`} onClick={reader.reload}>
              重试
            </button>
          </div>
        )}
        {detail && (
          <article>
            <h1 class={`${prefix}-reader-title`} data-ld-part="article-title">
              {detail.title}
            </h1>
            <p class={`${prefix}-reader-meta`}>
              {detail.posts_count} 楼 · {detail.views} 浏览 · {detail.like_count} 赞
              {acceptedAnswers.length > 0 && (
                <>
                  {' · '}
                  <button
                    type="button"
                    class={`${prefix}-solved-badge`}
                    onClick={() => void jumpToFloor(acceptedAnswers[0].post_number)}
                  >
                    ✓ 已解决 #{acceptedAnswers[0].post_number}
                  </button>
                </>
              )}
            </p>
            {!hasOp && acceptedAnswers.length > 0 && (
              <div class={`${prefix}-solution-box`} data-ld-part="solution-box">
                {acceptedAnswers.map((ans) => (
                  <aside key={ans.post_number} class={`${prefix}-solution-card`} aria-label={`解决方案 #${ans.post_number}`}>
                    <div class={`${prefix}-solution-head`}>
                      <span class={`${prefix}-solved-badge`}>✓ 解决方案</span>
                      <span>
                        由 {ans.name || (ans.username ? `@${ans.username}` : '坛友')} 在 #{ans.post_number} 楼解决
                      </span>
                      <button
                        type="button"
                        class={`${prefix}-solution-jump`}
                        onClick={() => void jumpToFloor(ans.post_number)}
                      >
                        跳转 #{ans.post_number} →
                      </button>
                    </div>
                    {ans.excerpt && (
                      <div
                        class={`${prefix}-solution-excerpt ${prefix}-prose`}
                        dangerouslySetInnerHTML={{ __html: ans.excerpt }}
                      />
                    )}
                  </aside>
                ))}
              </div>
            )}
            {leadingGap && (
              <div class={`${prefix}-gap`} data-ld-part="post-gap">
                <span>前面已省略 {leadingGap.ids.length} 楼</span>
                <button
                  type="button"
                  class={`${prefix}-btn`}
                  disabled={loadingMore}
                  onClick={() => void expandGap(leadingGap, 'end')}
                >
                  {loadingMore ? '加载中…' : `加载上文 ${Math.min(20, leadingGap.ids.length)} 楼`}
                </button>
                <button
                  type="button"
                  class={`${prefix}-btn`}
                  disabled={loadingMore}
                  onClick={() => void jumpToFloor(1)}
                >
                  回到 #1
                </button>
              </div>
            )}

            {posts.map((post) => {
              const gapBefore = gapsBeforePostId.get(post.id);
              return (
                <Fragment key={post.id}>
                  {gapBefore && (
                    <div class={`${prefix}-gap`} data-ld-part="post-gap">
                      <span>已跳过 {gapBefore.ids.length} 楼</span>
                      {gapBefore.ids.length <= 20 ? (
                        <button
                          type="button"
                          class={`${prefix}-btn`}
                          disabled={loadingMore}
                          onClick={() => void expandGap(gapBefore, 'start')}
                        >
                          展开 {gapBefore.ids.length} 楼
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            class={`${prefix}-btn`}
                            disabled={loadingMore}
                            onClick={() => void expandGap(gapBefore, 'start')}
                          >
                            向下 20 楼
                          </button>
                          <button
                            type="button"
                            class={`${prefix}-btn`}
                            disabled={loadingMore}
                            onClick={() => void expandGap(gapBefore, 'end')}
                          >
                            向上 20 楼
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  <ReaderPostRow
                    prefix={prefix}
                    post={post}
                    isHighlighted={highlighted === post.post_number}
                    isSolution={Boolean(post.accepted_answer || solvedFloors.has(post.post_number))}
                    opSolutions={post.post_number === 1 ? opSolutions : undefined}
                    showReactions={showReactions}
                    capabilities={capabilities}
                    onJumpToFloor={jumpToFloor}
                    onPatch={reader.patchPost}
                    onToast={onToast}
                  />
                </Fragment>
              );
            })}

            {trailingCount > 0 && !exhausted && (
              <div class={`${prefix}-reader-tail`} data-ld-part="reader-tail">
                <button
                  type="button"
                  class={`${prefix}-btn`}
                  disabled={loadingMore}
                  onClick={() => void reader.loadMore({ manual: true })}
                >
                  {loadingMore
                    ? '加载中…'
                    : autoLoadPaused
                      ? `继续加载后续（还剩 ${trailingCount} 楼）`
                      : `加载后续（还剩 ${trailingCount} 楼）`}
                </button>
                <button
                  type="button"
                  class={`${prefix}-btn`}
                  disabled={loadingMore}
                  onClick={() => void jumpToEnd()}
                >
                  直接到底部
                </button>
              </div>
            )}

            {atEnd && posts.length > 0 && (
              <p class={`${prefix}-reader-end`} data-ld-part="reader-end">
                已经到最后一楼（#{lastLoadedFloor}）
                {skippedCount > 0 ? ` · 前面已跳过 ${skippedCount} 楼` : ''}
              </p>
            )}
          </article>
        )}
      </div>

      <QuotePopover
        containerRef={bodyRef}
        topicId={detail?.id ?? null}
        enabled={canReply}
        onQuote={(markdown) => {
          setReplyText((prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}${markdown}`);
          requestAnimationFrame(() => replyInputRef.current?.focus());
        }}
      />

      {canReply && (
        <div class={`${prefix}-reply-dock`} data-ld-part="reply-dock">
          <div class={`${prefix}-emoji-anchor`}>
            <button
              type="button"
              class={`${prefix}-icon-btn`}
              data-ld-emoji-trigger=""
              aria-expanded={emojiOpen}
              aria-label="打开表情与贴纸栏"
              title="插入表情或贴纸"
              onClick={() => setEmojiOpen((v) => !v)}
            >
              ☺
            </button>
            {emojiOpen && (
              <EmojiBar
                placement="above"
                onSelect={(entry) => {
                  setReplyText((prev) =>
                    insertTextAtCursor(
                      replyInputRef.current,
                      prev,
                      entry.insertText,
                      entry.kind === 'sticker'
                    )
                  );
                  if (entry.kind === 'sticker') setEmojiOpen(false);
                }}
                onClose={() => setEmojiOpen(false)}
                onToast={onToast}
              />
            )}
          </div>
          <textarea
            ref={replyInputRef}
            class={`${prefix}-reply-input`}
            rows={2}
            placeholder="快速回复此话题（Ctrl+Enter 发送）…"
            aria-label="回复内容"
            value={replyText}
            onInput={(e) => setReplyText((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void sendReply();
              }
            }}
          />
          <button
            type="button"
            class={`${prefix}-btn ${prefix}-btn-primary`}
            disabled={sendingReply || !replyText.trim()}
            onClick={() => void sendReply()}
          >
            {sendingReply ? '发送中…' : '回复'}
          </button>
        </div>
      )}
    </section>
  );

  if (readerMode === 'split') return panel;

  return (
    <div
      class={`${prefix}-reader-layer${readerMode === 'centered' ? ' is-centered' : ''}`}
      role="presentation"
      onClick={onClose}
      data-ld-part="sheet-layer"
    >
      {panel}
    </div>
  );
});
