import { memo } from '@ld-shared/utils/memo';
import { useEffect, useRef } from 'preact/hooks';
import type { LdCategory, LdTopicListItem } from '@ld-shared/types/discourse';
import { formatCompactCount, formatRelativeTime, resolveAvatarUrl } from '@ld-shared/utils/format';
import { themeScrollElement } from '@ld-shared/theme/dom';
import { getThemeRuntime } from '@ld-shared/theme/runtime';

interface TopicListProps {
  topics: LdTopicListItem[];
  /** Raw topic count before filtering, so empty states can distinguish "no data" from "all filtered". */
  totalCount: number;
  categories: Map<number, LdCategory>;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  selectedIndex: number;
  activeTopicId?: number | null;
  readTopicIds?: Set<number>;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onPrefetch?: (topicId: number, postNumber?: number) => void;
  onEagerPrefetch?: (topicId: number, postNumber?: number) => void;
  onCancelPrefetch?: () => void;
  onReload: () => void;
  onLoadMore: () => void;
}

interface TopicRowProps {
  prefix: string;
  topic: LdTopicListItem;
  category?: LdCategory;
  selected: boolean;
  active: boolean;
  isRead: boolean;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onPrefetch?: (topicId: number, postNumber?: number) => void;
  onEagerPrefetch?: (topicId: number, postNumber?: number) => void;
  onCancelPrefetch?: () => void;
}

const TopicRow = memo(function TopicRow({
  prefix,
  topic,
  category,
  selected,
  active,
  isRead,
  onOpenTopic,
  onPrefetch,
  onEagerPrefetch,
  onCancelPrefetch,
}: TopicRowProps) {
  const unread = topic.unread_posts ?? 0;
  const targetFloor = topic.last_read_post_number || undefined;

  return (
    <li>
      <div
        class={`${prefix}-row${selected ? ' is-selected' : ''}${active ? ' is-active' : ''}${unread > 0 ? ' is-unread' : ''}${isRead ? ' is-read' : ''}`}
        role="link"
        tabIndex={0}
        data-ld-part="topic-row"
        aria-label={topic.title}
        aria-current={selected || active ? 'true' : undefined}
        onPointerDown={() => onEagerPrefetch?.(topic.id, targetFloor)}
        onMouseEnter={() => onPrefetch?.(topic.id, targetFloor)}
        onMouseLeave={() => onCancelPrefetch?.()}
        onFocus={() => onPrefetch?.(topic.id, targetFloor)}
        onBlur={() => onCancelPrefetch?.()}
        onClick={() => onOpenTopic(topic.id, targetFloor)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenTopic(topic.id, targetFloor);
          }
        }}
      >
        <img
          class={`${prefix}-avatar`}
          src={resolveAvatarUrl(topic.author?.avatar_template, 72)}
          alt=""
          width={36}
          height={36}
          loading="lazy"
          decoding="async"
        />
        <div class={`${prefix}-row-body`}>
          <div class={`${prefix}-row-title`}>{topic.title}</div>
          <div class={`${prefix}-row-meta`}>
            {topic.has_accepted_answer && <span class={`${prefix}-solved-badge`}>✓ 已解决</span>}
            {category && <span class={`${prefix}-cat`}>{category.name}</span>}
            <span>{formatRelativeTime(topic.bumped_at || topic.last_posted_at)}</span>
            <span>
              {formatCompactCount(topic.reply_count)} 回复 · {formatCompactCount(topic.views)} 阅
            </span>
          </div>
        </div>
        {unread > 0 && <span class={`${prefix}-unread`}>+{unread}</span>}
      </div>
    </li>
  );
});

/**
 * Memoized topic list with `content-visibility: auto`, pointerdown/hover
 * intent prefetching, and IntersectionObserver infinite scrolling.
 */
export const TopicList = memo(function TopicList({
  topics,
  totalCount,
  categories,
  loading,
  loadingMore,
  error,
  hasMore,
  selectedIndex,
  activeTopicId = null,
  readTopicIds,
  onOpenTopic,
  onPrefetch,
  onEagerPrefetch,
  onCancelPrefetch,
  onReload,
  onLoadMore,
}: TopicListProps) {
  const prefix = getThemeRuntime().classPrefix;
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasMore || loading || loadingMore) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore();
      },
      { root: themeScrollElement(), rootMargin: '320px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, onLoadMore]);

  if (error) {
    return (
      <div class={`${prefix}-state`} role="alert">
        <p>{error}</p>
        <button type="button" class={`${prefix}-btn`} onClick={onReload}>
          重新加载
        </button>
      </div>
    );
  }

  if (loading && totalCount === 0) {
    return (
      <ul class={`${prefix}-list`} aria-busy="true" aria-label="正在加载话题">
        {Array.from({ length: 8 }).map((_, i) => (
          <li key={i} class={`${prefix}-row is-skeleton`}>
            <span class={`${prefix}-skel`} style={{ width: '36px', height: '36px', borderRadius: '50%' }} />
            <span class={`${prefix}-skel`} style={{ flex: '1 1 auto', height: '14px' }} />
          </li>
        ))}
      </ul>
    );
  }

  if (topics.length === 0) {
    return (
      <div class={`${prefix}-state`}>
        {totalCount > 0 ? '当前筛选条件下没有话题。' : '当前列表没有话题。'}
      </div>
    );
  }

  return (
    <>
      <ul class={`${prefix}-list`} aria-label="话题列表">
        {topics.map((topic, index) => (
          <TopicRow
            key={topic.id}
            prefix={prefix}
            topic={topic}
            category={categories.get(topic.category_id)}
            selected={selectedIndex === index}
            active={activeTopicId === topic.id}
            isRead={Boolean(readTopicIds?.has(topic.id))}
            onOpenTopic={onOpenTopic}
            onPrefetch={onPrefetch}
            onEagerPrefetch={onEagerPrefetch}
            onCancelPrefetch={onCancelPrefetch}
          />
        ))}
      </ul>

      {hasMore && (
        <div ref={sentinelRef} class={`${prefix}-more`}>
          <button
            type="button"
            class={`${prefix}-btn`}
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? '加载中…' : '加载更多'}
          </button>
        </div>
      )}
    </>
  );
});
