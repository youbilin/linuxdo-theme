import { memo } from '@ld-shared/utils/memo';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import type {
  LdBookmarkItem,
  LdCategory,
  LdFeedKind,
  LdSettings,
  LdTopicListItem,
  LdTopPeriod,
} from '@ld-shared/types/discourse';
import {
  formatCompactCount,
  formatRelativeTime,
  resolveAvatarUrl,
  stripHtml,
} from '@ld-shared/utils/format';
import { useTopicPrefetch } from '@ld-shared/hooks/useTopicPrefetch';
import { themeScrollElement } from '@ld-shared/theme/dom';
import { IconBookmark, IconCheck, IconRefresh } from './Icons';

interface FeedViewProps {
  feedKind: LdFeedKind;
  topPeriod: LdTopPeriod;
  activeCategoryId: number | null;
  activeTagSlug?: string;
  categories: LdCategory[];
  categoryMap: Map<number, LdCategory>;
  topics: LdTopicListItem[];
  visibleTopics: LdTopicListItem[];
  hiddenCount: number;
  bookmarks: LdBookmarkItem[];
  loading: boolean;
  refreshing?: boolean;
  pendingNewCount?: number;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  settings: LdSettings;
  readTopicIds: Set<number>;
  selectedIndex: number;
  temporarilyShowHidden: boolean;
  onChangeTopPeriod: (period: LdTopPeriod) => void;
  onSelectCategory: (catId: number) => void;
  onSelectTag: (slug: string) => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onOpenProfile: (username: string) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onUpdateSettings: (patch: Partial<LdSettings>) => void;
  onToggleShowHidden: () => void;
}

const TOP_PERIODS: Array<{ id: LdTopPeriod; label: string }> = [
  { id: 'daily', label: '今日' },
  { id: 'weekly', label: '本周' },
  { id: 'monthly', label: '本月' },
  { id: 'quarterly', label: '本季' },
  { id: 'yearly', label: '年度' },
  { id: 'all', label: '全部' },
];

interface TopicRowProps {
  topic: LdTopicListItem;
  category?: LdCategory;
  isRead: boolean;
  isSelected: boolean;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onOpenProfile: (username: string) => void;
  onSelectCategory: (catId: number) => void;
  onSelectTag: (slug: string) => void;
  onPrefetch: (topicId: number, postNumber?: number) => void;
  onEagerPrefetch: (topicId: number, postNumber?: number) => void;
  onCancelPrefetch: () => void;
}

/**
 * Memoized row: with 30 topics and J/K navigation, only the two rows whose
 * `isSelected` changed re-render instead of the whole list.
 */
const TopicRow = memo(function TopicRow({
  topic,
  category,
  isRead,
  isSelected,
  onOpenTopic,
  onOpenProfile,
  onSelectCategory,
  onSelectTag,
  onPrefetch,
  onEagerPrefetch,
  onCancelPrefetch,
}: TopicRowProps) {
  const unreadCount = topic.unread_posts && topic.unread_posts > 0 ? topic.unread_posts : 0;
  const author = topic.author;
  const targetFloor = topic.last_read_post_number || undefined;
  const open = () => {
    onCancelPrefetch();
    onOpenTopic(topic.id, targetFloor);
  };

  return (
    <div
      class={`ld-apple-topic-row ${isRead ? 'is-read' : ''} ${isSelected ? 'is-selected' : ''} ${unreadCount > 0 ? 'is-unread' : ''}`}
      role="link"
      tabIndex={0}
      data-ld-part="topic-row"
      aria-label={`${topic.title}${unreadCount > 0 ? `，${unreadCount} 条未读` : ''}`}
      onPointerDown={() => onEagerPrefetch(topic.id, targetFloor)}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      }}
      onMouseEnter={() => onPrefetch(topic.id, targetFloor)}
      onMouseLeave={onCancelPrefetch}
      onFocus={() => onPrefetch(topic.id, targetFloor)}
      onBlur={onCancelPrefetch}
    >
      <button
        type="button"
        style={{ flexShrink: 0 }}
        onClick={(e) => {
          e.stopPropagation();
          if (author?.username) onOpenProfile(author.username);
        }}
        title={author?.username ? `查看 @${author.username}` : undefined}
      >
        <img
          class="ld-apple-avatar"
          src={resolveAvatarUrl(author?.avatar_template, 72)}
          alt={author?.username || ''}
          width={36}
          height={36}
          loading="lazy"
          decoding="async"
        />
      </button>

      <div class="ld-apple-topic-body">
        <div class="ld-apple-topic-title-row">
          {topic.pinned && <span class="ld-apple-micro-badge is-pin">置顶</span>}
          {topic.has_accepted_answer && (
            <span class="ld-apple-micro-badge is-solved">
              <IconCheck size={11} />
              已解决
            </span>
          )}
          {(topic.closed || topic.archived) && <span class="ld-apple-micro-badge is-closed">已闭</span>}
          <span class="ld-apple-topic-title">{topic.title}</span>
        </div>

        <div class="ld-apple-topic-meta">
          {author && (
            <button
              type="button"
              style={{ fontWeight: 500, color: 'var(--ld-text-secondary)' }}
              onClick={(e) => {
                e.stopPropagation();
                onOpenProfile(author.username);
              }}
            >
              {author.username}
            </button>
          )}
          <span>· {formatRelativeTime(topic.last_posted_at || topic.created_at)}</span>
          {category && (
            <button
              type="button"
              class="ld-apple-cat-pill"
              onClick={(e) => {
                e.stopPropagation();
                onSelectCategory(category.id);
              }}
            >
              <span class="ld-apple-cat-dot" style={{ backgroundColor: `#${category.color}` }} />
              {category.name}
            </button>
          )}
          {(topic.tags || []).slice(0, 2).map((t) => (
            <button
              key={t.slug}
              type="button"
              class="ld-apple-tag-pill"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTag(t.slug);
              }}
            >
              #{t.name}
            </button>
          ))}
          <span class="ld-apple-topic-meta-stats ld-apple-num">
            <span class={`ld-apple-reply-pill is-inline ${unreadCount > 0 ? 'has-unread' : ''}`} aria-hidden="true">
              {unreadCount > 0 ? `+${unreadCount}` : formatCompactCount(topic.reply_count)}
            </span>
            <span class="ld-apple-topic-stats-sub is-inline">
              {formatCompactCount(topic.views)} 阅
              {topic.like_count > 0 ? ` · ${formatCompactCount(topic.like_count)} 赞` : ''}
            </span>
          </span>
        </div>
      </div>

      <div class="ld-apple-topic-right">
        <span
          class={`ld-apple-reply-pill ld-apple-num ${unreadCount > 0 ? 'has-unread' : ''}`}
          title={unreadCount > 0 ? `${unreadCount} 条未读回复` : `${topic.reply_count} 条回复`}
        >
          {unreadCount > 0 ? `+${unreadCount}` : formatCompactCount(topic.reply_count)}
        </span>
        <span class="ld-apple-topic-stats-sub ld-apple-num">
          {formatCompactCount(topic.views)} 阅
          {topic.like_count > 0 ? ` · ${formatCompactCount(topic.like_count)} 赞` : ''}
        </span>
      </div>
    </div>
  );
});

export const FeedView = memo(function FeedView({
  feedKind,
  topPeriod,
  activeCategoryId,
  activeTagSlug,
  categories,
  categoryMap,
  topics,
  visibleTopics,
  hiddenCount,
  bookmarks,
  loading,
  refreshing = false,
  pendingNewCount = 0,
  loadingMore,
  error,
  hasMore,
  settings,
  readTopicIds,
  selectedIndex,
  temporarilyShowHidden,
  onChangeTopPeriod,
  onSelectCategory,
  onSelectTag,
  onOpenTopic,
  onOpenProfile,
  onRefresh,
  onLoadMore,
  onUpdateSettings,
  onToggleShowHidden,
}: FeedViewProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const prefetch = useTopicPrefetch({ disabled: settings.lowMemoryMode });

  const activeCategory = activeCategoryId ? categoryMap.get(activeCategoryId) || null : null;

  // Subcategories for the current category's parent group
  const siblingSubcategories = useMemo(() => {
    if (feedKind !== 'category' || !activeCategory) return null;
    const parentId = activeCategory.parent_category_id ?? activeCategory.id;
    const parent = categoryMap.get(parentId) || activeCategory;
    const children = categories
      .filter((c) => c.parent_category_id === parentId)
      .sort((a, b) => b.topic_count - a.topic_count);
    if (children.length === 0) return null;
    return { parent, children };
  }, [feedKind, activeCategory, categories, categoryMap]);

  // Infinite scroll observer
  useEffect(() => {
    if (!hasMore || loading || loadingMore || feedKind === 'bookmarks') return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onLoadMore();
        }
      },
      { root: themeScrollElement(), rootMargin: '280px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, feedKind, onLoadMore]);

  const titleInfo = useMemo(() => {
    if (feedKind === 'top') return { title: '热门话题', sub: '社区高互动与高赞精选' };
    if (feedKind === 'hot') return { title: '热议话题', sub: '当下讨论最活跃的话题' };
    if (feedKind === 'new') return { title: '新帖发现', sub: '你尚未浏览过的最新主题' };
    if (feedKind === 'unseen') return { title: '未看话题', sub: '尚未点开阅读的新话题' };
    if (feedKind === 'unread') return { title: '未读更新', sub: '已追踪话题的最新回复' };
    if (feedKind === 'posted') return { title: '我参与的', sub: '你发帖或回复过的话题' };
    if (feedKind === 'read') return { title: '最近已读', sub: '近期浏览过的话题记录' };
    if (feedKind === 'bookmarks') return { title: '我的书签', sub: `共 ${bookmarks.length} 条已收藏帖子` };
    if (feedKind === 'tag') return { title: `#${activeTagSlug || ''}`, sub: '标签聚合话题流' };
    if (feedKind === 'category' && activeCategory) {
      return {
        title: activeCategory.name,
        sub: activeCategory.description_text || '版块话题列表',
      };
    }
    return { title: '最新话题', sub: 'LINUX DO 实时动态流' };
  }, [feedKind, activeCategory, activeTagSlug, bookmarks.length]);

  const hasLeftToolbar = feedKind === 'top' || Boolean(siblingSubcategories);

  const filterChips = (
    <div class="ld-apple-chip-row">
      <button
        type="button"
        class={`ld-apple-chip-btn ${settings.hidePinnedTopics ? 'is-active' : ''}`}
        onClick={() => onUpdateSettings({ hidePinnedTopics: !settings.hidePinnedTopics })}
      >
        隐藏置顶
      </button>
      <button
        type="button"
        class={`ld-apple-chip-btn ${settings.hideClosedTopics ? 'is-active' : ''}`}
        onClick={() => onUpdateSettings({ hideClosedTopics: !settings.hideClosedTopics })}
      >
        隐藏已闭
      </button>
      {hiddenCount > 0 && (
        <button
          type="button"
          class={`ld-apple-chip-btn ${temporarilyShowHidden ? 'is-active' : ''}`}
          onClick={onToggleShowHidden}
        >
          {temporarilyShowHidden ? '恢复屏蔽' : `已过滤 ${hiddenCount} 条`}
        </button>
      )}
    </div>
  );

  return (
    <div class="ld-apple-feed-container">
      <div class="ld-apple-feed-header">
        <div class="ld-apple-feed-title-wrap">
          {feedKind === 'category' && activeCategory && (
            <span
              class="ld-apple-cat-dot"
              style={{
                width: '11px',
                height: '11px',
                backgroundColor: `#${activeCategory.color}`,
                alignSelf: 'center',
              }}
            />
          )}
          <h1 class="ld-apple-feed-title">{titleInfo.title}</h1>
          <span class="ld-apple-feed-subtitle">{titleInfo.sub}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {feedKind !== 'bookmarks' && !hasLeftToolbar && filterChips}
          <button
            type="button"
            class={`ld-apple-icon-btn ${loading || refreshing ? 'is-spinning' : ''}`}
            onClick={onRefresh}
            title="刷新列表 (R)"
            aria-label="刷新列表"
          >
            <IconRefresh size={16} />
          </button>
        </div>
      </div>

      {/* Contextual Toolbar (only rendered when Top periods or Subcategories exist) */}
      {feedKind !== 'bookmarks' && hasLeftToolbar && (
        <div class="ld-apple-feed-toolbar">
          <div class="ld-apple-chip-row">
            {feedKind === 'top' && (
              <div class="ld-apple-seg-inline" role="tablist" aria-label="热门周期">
                {TOP_PERIODS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={topPeriod === p.id}
                    class={`ld-apple-seg-inline-btn ${topPeriod === p.id ? 'is-active' : ''}`}
                    onClick={() => onChangeTopPeriod(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            {siblingSubcategories && (
              <>
                <button
                  type="button"
                  class={`ld-apple-chip-btn ${activeCategoryId === siblingSubcategories.parent.id ? 'is-active' : ''}`}
                  onClick={() => onSelectCategory(siblingSubcategories.parent.id)}
                >
                  全部 {siblingSubcategories.parent.name}
                </button>
                {siblingSubcategories.children.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    class={`ld-apple-chip-btn ${activeCategoryId === sub.id ? 'is-active' : ''}`}
                    onClick={() => onSelectCategory(sub.id)}
                  >
                    <span class="ld-apple-cat-dot" style={{ backgroundColor: `#${sub.color}` }} />
                    {sub.name}
                  </button>
                ))}
              </>
            )}
          </div>

          {filterChips}
        </div>
      )}

      {/* Live MessageBus New Topics Banner */}
      {pendingNewCount > 0 && feedKind !== 'bookmarks' && !loading && (
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
          <button
            type="button"
            class="ld-apple-chip-btn is-active"
            style={{ height: '30px', padding: '0 14px', fontWeight: 600 }}
            onClick={onRefresh}
          >
            ↑ 有 {pendingNewCount} 条新动态，点击刷新
          </button>
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <div class="ld-apple-grouped-list">
          <div class="ld-apple-empty">
            <div style={{ fontWeight: 600 }}>{error}</div>
            <button type="button" class="ld-apple-btn ld-apple-btn-primary ld-apple-btn-sm" onClick={onRefresh}>
              重新加载
            </button>
          </div>
        </div>
      )}

      {/* Skeleton Loading */}
      {loading && topics.length === 0 && bookmarks.length === 0 && (
        <div class="ld-apple-grouped-list">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} class="ld-apple-skeleton-row">
              <div class="ld-apple-skel" style={{ width: '36px', height: '36px', borderRadius: '50%' }} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div class="ld-apple-skel" style={{ width: `${55 + (idx % 4) * 9}%`, height: '16px' }} />
                <div class="ld-apple-skel" style={{ width: '36%', height: '12px' }} />
              </div>
              <div class="ld-apple-skel" style={{ width: '42px', height: '22px', borderRadius: '999px' }} />
            </div>
          ))}
        </div>
      )}

      {/* Bookmarks List */}
      {feedKind === 'bookmarks' && !loading && !error && (
        <div class="ld-apple-grouped-list">
          {bookmarks.length === 0 ? (
            <div class="ld-apple-empty">
              <IconBookmark size={28} />
              <div>还没有收藏任何书签</div>
            </div>
          ) : (
            bookmarks.map((bm) => {
              const cat = categoryMap.get(bm.category_id);
              const excerpt = bm.excerpt ? stripHtml(bm.excerpt).slice(0, 120) : '';
              return (
                <div
                  key={bm.id}
                  class="ld-apple-topic-row"
                  onClick={() => onOpenTopic(bm.topic_id, bm.linked_post_number)}
                >
                  <img
                    class="ld-apple-avatar"
                    src={resolveAvatarUrl(bm.user?.avatar_template, 72)}
                    alt={bm.user?.username || ''}
                    width={36}
                    height={36}
                    loading="lazy"
                    decoding="async"
                  />
                  <div class="ld-apple-topic-body">
                    <div class="ld-apple-topic-title-row">
                      <span class="ld-apple-topic-title">{bm.title}</span>
                      <span class="ld-apple-micro-badge is-pin">#{bm.linked_post_number}</span>
                    </div>
                    {excerpt && (
                      <div
                        style={{
                          fontSize: '12.5px',
                          color: 'var(--ld-text-secondary)',
                          marginBottom: '5px',
                        }}
                      >
                        {excerpt}
                      </div>
                    )}
                    <div class="ld-apple-topic-meta">
                      {bm.user?.username && <span>@{bm.user.username}</span>}
                      <span>· {formatRelativeTime(bm.bumped_at || bm.created_at)}</span>
                      {cat && (
                        <button
                          type="button"
                          class="ld-apple-cat-pill"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectCategory(cat.id);
                          }}
                        >
                          <span class="ld-apple-cat-dot" style={{ backgroundColor: `#${cat.color}` }} />
                          {cat.name}
                        </button>
                      )}
                      {(bm.tags || []).slice(0, 3).map((t) => (
                        <button
                          key={t.slug}
                          type="button"
                          class="ld-apple-tag-pill"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTag(t.slug);
                          }}
                        >
                          #{t.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Standard Topic Feed */}
      {feedKind !== 'bookmarks' && !error && !(loading && topics.length === 0) && (
        <>
          <div class="ld-apple-grouped-list">
            {visibleTopics.length === 0 ? (
              <div class="ld-apple-empty">
                <div>当前列表没有符合条件的话题</div>
                {hiddenCount > 0 && (
                  <button
                    type="button"
                    class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm"
                    onClick={onToggleShowHidden}
                  >
                    显示被过滤的 {hiddenCount} 条话题
                  </button>
                )}
              </div>
            ) : (
              visibleTopics.map((topic, idx) => (
                <TopicRow
                  key={topic.id}
                  topic={topic}
                  category={categoryMap.get(topic.category_id)}
                  isRead={
                    readTopicIds.has(topic.id) ||
                    (topic.unseen === false &&
                      (topic.unread_posts ?? 0) === 0 &&
                      (topic.last_read_post_number ?? 0) >= topic.highest_post_number)
                  }
                  isSelected={selectedIndex === idx}
                  onOpenTopic={onOpenTopic}
                  onOpenProfile={onOpenProfile}
                  onSelectCategory={onSelectCategory}
                  onSelectTag={onSelectTag}
                  onPrefetch={prefetch.schedule}
                  onEagerPrefetch={prefetch.eager}
                  onCancelPrefetch={prefetch.cancel}
                />
              ))
            )}
          </div>

          {hasMore && (
            <div ref={sentinelRef} class="ld-apple-load-more">
              <button
                type="button"
                class="ld-apple-btn ld-apple-btn-secondary"
                disabled={loadingMore}
                onClick={onLoadMore}
              >
                {loadingMore ? '正在加载更多…' : '加载更多话题'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
});
