import { memo } from 'preact/compat';
import type { LdCategory, LdTopicListItem } from '@ld-shared/types/discourse';
import { formatCompactCount, formatRelativeTime } from '@ld-shared/utils/format';
import { getThemeRuntime } from '@ld-shared/theme/runtime';

interface TopicListProps {
  topics: LdTopicListItem[];
  categories: Map<number, LdCategory>;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  selectedIndex: number;
  onOpenTopic: (topicId: number) => void;
  onReload: () => void;
  onLoadMore: () => void;
}

/**
 * The row is a `<button>`-like div with explicit keyboard handling so J/K
 * navigation and Tab focus both work. Keep `content-visibility` on the row:
 * 30+ topics otherwise cost a full layout pass on every feed swap.
 */
export const TopicList = memo(function TopicList({
  topics,
  categories,
  loading,
  loadingMore,
  error,
  hasMore,
  selectedIndex,
  onOpenTopic,
  onReload,
  onLoadMore,
}: TopicListProps) {
  const prefix = getThemeRuntime().classPrefix;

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

  if (loading && topics.length === 0) {
    return (
      <ul class={`${prefix}-list`} aria-busy="true" aria-label="正在加载话题">
        {Array.from({ length: 8 }).map((_, i) => (
          <li key={i} class={`${prefix}-row is-skeleton`}>
            <span class={`${prefix}-skel`} style={{ width: '36px', height: '36px' }} />
            <span class={`${prefix}-skel`} style={{ flex: 1, height: '14px' }} />
          </li>
        ))}
      </ul>
    );
  }

  if (topics.length === 0) {
    return <div class={`${prefix}-state`}>当前列表没有话题。</div>;
  }

  return (
    <>
      <ul class={`${prefix}-list`} aria-label="话题列表">
        {topics.map((topic, index) => {
          const cat = categories.get(topic.category_id);
          const unread = topic.unread_posts ?? 0;
          const selected = selectedIndex === index;
          return (
            <li key={topic.id}>
              <div
                class={`${prefix}-row${selected ? ' is-selected' : ''}${unread > 0 ? ' is-unread' : ''}`}
                role="link"
                tabIndex={0}
                aria-label={topic.title}
                aria-current={selected ? 'true' : undefined}
                onClick={() => onOpenTopic(topic.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenTopic(topic.id);
                  }
                }}
              >
                <img
                  class={`${prefix}-avatar`}
                  src={
                    topic.author?.avatar_template
                      ? topic.author.avatar_template.replace('{size}', '72')
                      : ''
                  }
                  alt=""
                  width={36}
                  height={36}
                  loading="lazy"
                  decoding="async"
                />
                <div class={`${prefix}-row-body`}>
                  <div class={`${prefix}-row-title`}>{topic.title}</div>
                  <div class={`${prefix}-row-meta`}>
                    {cat && <span class={`${prefix}-cat`}>{cat.name}</span>}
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
        })}
      </ul>

      {hasMore && (
        <div class={`${prefix}-more`}>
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
