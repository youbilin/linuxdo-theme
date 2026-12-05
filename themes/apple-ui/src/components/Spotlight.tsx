import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type {
  LdCategory,
  LdSearchResult,
  LdSitePreferences,
  LdTopicListItem,
  ReadingHistoryItem,
} from '@ld-shared/types/discourse';
import { fuzzyScore } from '@ld-shared/utils/fuzzy';
import { fetchSearch, isAbortError } from '@ld-shared/services/discourse-api';
import {
  filterSiteCatalog,
  formatSiteDomain,
  resolveSiteCatalog,
  resolveSiteHref,
} from '@ld-shared/sites/catalog';
import { getThemeRuntime } from '@ld-shared/theme/runtime';
import { formatRelativeTime, resolveAvatarUrl } from '@ld-shared/utils/format';
import {
  buildAdvancedSearchQuery,
  countActiveSearchFilters,
  createEmptyAdvancedFilters,
  isRunnableSearchQuery,
  SEARCH_ORDER_OPTIONS,
  SEARCH_SCOPE_OPTIONS,
  SEARCH_STATUS_OPTIONS,
  SEARCH_TIME_OPTIONS,
  type LdAdvancedSearchFilters,
  type LdSearchOrder,
  type LdSearchScope,
  type LdSearchStatus,
  type LdSearchTimeRange,
} from '@ld-shared/utils/search-query';
import { IconClose, IconExternal, IconSearch, IconSparkles } from './Icons';

interface SpotlightProps {
  initialQuery?: string;
  categories: LdCategory[];
  loadedTopics: LdTopicListItem[];
  history: ReadingHistoryItem[];
  sitePrefs?: LdSitePreferences;
  onNavigateRoute?: (path: string) => boolean;
  onClose: () => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onSelectCategory: (catId: number) => void;
  onSelectTag: (slug: string) => void;
  onOpenProfile: (username: string) => void;
  onClearHistory: () => void;
}

interface SpotlightItem {
  key: string;
  group: string;
  title: string;
  subtitle?: string;
  blurb?: string;
  badge?: string;
  color?: string;
  avatar?: string;
  action: () => void;
}

export function Spotlight({
  initialQuery = '',
  categories,
  loadedTopics,
  history,
  sitePrefs,
  onNavigateRoute,
  onClose,
  onOpenTopic,
  onSelectCategory,
  onSelectTag,
  onOpenProfile,
  onClearHistory,
}: SpotlightProps) {
  const [query, setQuery] = useState(initialQuery);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [filters, setFilters] = useState<LdAdvancedSearchFilters>(createEmptyAdvancedFilters);
  const [remote, setRemote] = useState<LdSearchResult | null>(null);
  const [page, setPage] = useState(1);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const moreAbortRef = useRef<AbortController | null>(null);

  const catMap = useMemo(() => {
    const m = new Map<number, LdCategory>();
    for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  const categoryOptions = useMemo(() => {
    const parents = categories
      .filter((c) => c.parent_category_id === null)
      .sort((a, b) => b.topic_count - a.topic_count);
    const out: Array<{ slug: string; label: string }> = [];
    for (const p of parents) {
      out.push({ slug: p.slug, label: p.name });
      const subs = categories
        .filter((c) => c.parent_category_id === p.id)
        .sort((a, b) => b.topic_count - a.topic_count);
      for (const s of subs) {
        out.push({ slug: `${p.slug}:${s.slug}`, label: `　└ ${s.name}` });
      }
    }
    return out;
  }, [categories]);

  const visibleSites = useMemo(
    () =>
      sitePrefs
        ? resolveSiteCatalog(sitePrefs, getThemeRuntime().extraSites).filter((s) => !s.hidden)
        : [],
    [sitePrefs]
  );

  const activeFilterCount = useMemo(() => countActiveSearchFilters(filters), [filters]);
  const composedQuery = useMemo(() => buildAdvancedSearchQuery(query, filters), [query, filters]);
  const canSearch = useMemo(() => isRunnableSearchQuery(query, filters), [query, filters]);

  const patchFilters = (patch: Partial<LdAdvancedSearchFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  useEffect(() => {
    inputRef.current?.focus();
    return () => moreAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  // Debounced live Discourse /search.json (supports full advanced search syntax)
  useEffect(() => {
    moreAbortRef.current?.abort();
    setLoadingMore(false);
    setPage(1);
    if (!canSearch || !composedQuery) {
      setRemote(null);
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      void fetchSearch(composedQuery, { page: 1, signal: ctrl.signal })
        .then((res) => {
          if (!ctrl.signal.aborted) setRemote(res);
        })
        .catch((err) => {
          if (!isAbortError(err) && !ctrl.signal.aborted) setRemote(null);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 260);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [canSearch, composedQuery]);

  const handleLoadMore = async () => {
    if (!composedQuery || loadingMore || !remote?.hasMore) return;
    moreAbortRef.current?.abort();
    const ctrl = new AbortController();
    moreAbortRef.current = ctrl;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const more = await fetchSearch(composedQuery, { page: nextPage, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setPage(nextPage);
      setRemote((prev) => {
        if (!prev) return more;
        const topicMap = new Map(prev.topics.map((t) => [t.id, t]));
        for (const t of more.topics) topicMap.set(t.id, t);
        const postMap = new Map(prev.posts.map((p) => [p.id, p]));
        for (const p of more.posts) postMap.set(p.id, p);
        return {
          ...prev,
          topics: Array.from(topicMap.values()),
          posts: Array.from(postMap.values()),
          hasMore: more.hasMore,
        };
      });
    } catch {
      /* ignore transient load-more errors */
    } finally {
      if (!ctrl.signal.aborted) setLoadingMore(false);
    }
  };

  const items = useMemo<SpotlightItem[]>(() => {
    const q = query.trim();
    const out: SpotlightItem[] = [];

    if (!q && activeFilterCount === 0) {
      for (const h of history.slice(0, 6)) {
        const cat = catMap.get(h.categoryId);
        out.push({
          key: `hist:${h.topicId}`,
          group: '最近阅读',
          title: h.title,
          subtitle: `${h.authorName ? `@${h.authorName} · ` : ''}${cat ? cat.name : ''}`,
          color: cat?.color,
          action: () => {
            onClose();
            onOpenTopic(h.topicId);
          },
        });
      }
      for (const c of categories.filter((x) => x.parent_category_id === null).slice(0, 8)) {
        out.push({
          key: `cat:${c.id}`,
          group: '热门版块',
          title: c.name,
          subtitle: c.description_text || `${c.topic_count} 个话题`,
          color: c.color,
          action: () => {
            onClose();
            onSelectCategory(c.id);
          },
        });
      }
      return out;
    }

    // Only mix quick local site/category/topic matches when no advanced filters restrict scope
    const seenTopicIds = new Set<number>();
    if (q && activeFilterCount === 0) {
      if (visibleSites.length > 0) {
        for (const s of filterSiteCatalog(visibleSites, q).slice(0, 4)) {
          out.push({
            key: `site:${s.id}`,
            group: '生态子站与跳转',
            title: `${s.icon ? `${s.icon} ` : ''}${s.name}`,
            subtitle: s.desc || formatSiteDomain(s.url),
            action: () => {
              onClose();
              if (onNavigateRoute && s.url.startsWith('/') && onNavigateRoute(s.url)) return;
              const href = resolveSiteHref(s.url);
              if (!href) return;
              if (s.openInNewTab === false) window.location.assign(href);
              else window.open(href, '_blank', 'noopener,noreferrer');
            },
          });
        }
      }

      for (const c of categories) {
        if (fuzzyScore(`${c.name} ${c.slug}`, q).matched) {
          out.push({
            key: `cat:${c.id}`,
            group: '版块直达',
            title: c.name,
            subtitle: c.description_text || c.slug,
            color: c.color,
            action: () => {
              onClose();
              onSelectCategory(c.id);
            },
          });
        }
        if (out.length >= 8) break;
      }

      for (const t of loadedTopics) {
        if (
          fuzzyScore(`${t.title} ${t.author?.username || ''} ${t.tags.map((x) => x.name).join(' ')}`, q)
            .matched
        ) {
          seenTopicIds.add(t.id);
          const cat = catMap.get(t.category_id);
          out.push({
            key: `local:${t.id}`,
            group: '当前列表匹配',
            title: t.title,
            subtitle: `${t.author ? `@${t.author.username} · ` : ''}${cat?.name || ''} · ${formatRelativeTime(t.last_posted_at)}`,
            color: cat?.color,
            action: () => {
              onClose();
              onOpenTopic(t.id);
            },
          });
          if (seenTopicIds.size >= 5) break;
        }
      }
    }

    // Live Discourse Search results (posts with blurb + direct floor jump, then remaining topics)
    if (remote) {
      const topicById = new Map(remote.topics.map((t) => [t.id, t]));
      const shownRemoteTopics = new Set<number>();

      for (const p of remote.posts) {
        const topic = topicById.get(p.topic_id);
        if (!topic) continue;
        shownRemoteTopics.add(topic.id);
        const cat = catMap.get(topic.category_id);
        const metaParts = [
          p.username ? `@${p.username}` : '',
          cat?.name || '',
          `${topic.posts_count} 楼`,
          p.like_count > 0 ? `${p.like_count} 赞` : '',
          formatRelativeTime(p.created_at || topic.last_posted_at || topic.created_at),
        ].filter(Boolean);
        out.push({
          key: `remote-p:${p.id}`,
          group: activeFilterCount > 0 ? '高级搜索结果' : '社区全站帖子',
          title: topic.title,
          badge: p.post_number > 1 ? `#${p.post_number}` : undefined,
          subtitle: metaParts.join(' · '),
          blurb: p.blurb || undefined,
          color: cat?.color,
          action: () => {
            onClose();
            onOpenTopic(p.topic_id, p.post_number > 1 ? p.post_number : undefined);
          },
        });
      }

      for (const t of remote.topics) {
        if (shownRemoteTopics.has(t.id) || seenTopicIds.has(t.id)) continue;
        seenTopicIds.add(t.id);
        const cat = catMap.get(t.category_id);
        out.push({
          key: `remote-t:${t.id}`,
          group: activeFilterCount > 0 ? '高级搜索结果' : '社区全站话题',
          title: t.title,
          subtitle: `${cat?.name || '话题'} · ${t.posts_count} 楼 · ${formatRelativeTime(t.last_posted_at || t.created_at)}`,
          color: cat?.color,
          action: () => {
            onClose();
            onOpenTopic(t.id);
          },
        });
      }

      for (const u of remote.users.slice(0, 4)) {
        out.push({
          key: `remote-u:${u.username}`,
          group: '用户',
          title: u.name ? `${u.name} (@${u.username})` : `@${u.username}`,
          avatar: resolveAvatarUrl(u.avatar_template, 64),
          action: () => {
            onClose();
            onOpenProfile(u.username);
          },
        });
      }
      for (const tag of remote.tags.slice(0, 5)) {
        out.push({
          key: `remote-tag:${tag.slug}`,
          group: '标签',
          title: `#${tag.name}`,
          action: () => {
            onClose();
            onSelectTag(tag.slug);
          },
        });
      }
    }

    return out;
  }, [
    query,
    activeFilterCount,
    history,
    categories,
    loadedTopics,
    remote,
    catMap,
    visibleSites,
    onNavigateRoute,
    onClose,
    onOpenTopic,
    onSelectCategory,
    onOpenProfile,
    onSelectTag,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [items.length, composedQuery]);

  useEffect(() => {
    const el = bodyRef.current?.querySelector<HTMLElement>('.ld-apple-menu-item.is-active');
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && items[activeIdx]) {
      e.preventDefault();
      items[activeIdx].action();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';
  const cardRef = useFocusTrap<HTMLDivElement>(true);

  return (
    <div class="ld-apple-modal-layer" onClick={onClose}>
      <div
        ref={cardRef}
        class={`ld-apple-modal-card ${advancedOpen ? 'is-spotlight-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="站内搜索"
        data-ld-part="dialog-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="ld-apple-spotlight-input-row">
          <IconSearch size={18} />
          <input
            ref={inputRef}
            class="ld-apple-spotlight-input"
            data-ld-part="spotlight-input"
            placeholder="搜索全站话题、正文或支持语法（@作者 #版块 tags:标签 status:solved）…"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={handleKeyDown}
          />
          {searching && (
            <span style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)', flexShrink: 0 }}>搜索中…</span>
          )}
          <button
            type="button"
            class={`ld-apple-chip-btn ${advancedOpen || activeFilterCount > 0 ? 'is-active' : ''}`}
            data-ld-part="advanced-search-toggle"
            style={{ height: '28px', padding: '0 10px', fontSize: '12px', flexShrink: 0 }}
            onClick={() => setAdvancedOpen((v) => !v)}
            title="展开/收起高级搜索筛选条件"
          >
            高级筛选{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
          <button type="button" class="ld-apple-icon-btn" onClick={onClose} aria-label="关闭搜索">
            <IconClose size={16} />
          </button>
        </div>

        {/* Collapsible Discourse Advanced Search Filter Drawer */}
        {advancedOpen && (
          <div class="ld-apple-adv-search" data-ld-part="advanced-search-panel">
            <div class="ld-apple-adv-grid">
              <label class="ld-apple-adv-field">
                <span>版块</span>
                <select
                  class="ld-apple-select"
                  value={filters.categorySlug}
                  onChange={(e) => patchFilters({ categorySlug: (e.target as HTMLSelectElement).value })}
                >
                  <option value="">全部版块</option>
                  {categoryOptions.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label class="ld-apple-adv-field">
                <span>作者</span>
                <input
                  class="ld-apple-input"
                  placeholder="@用户名"
                  value={filters.author}
                  onInput={(e) => patchFilters({ author: (e.target as HTMLInputElement).value })}
                />
              </label>

              <label class="ld-apple-adv-field">
                <span>标签</span>
                <input
                  class="ld-apple-input"
                  placeholder="标签（逗号分隔）"
                  value={filters.tags}
                  onInput={(e) => patchFilters({ tags: (e.target as HTMLInputElement).value })}
                />
              </label>

              <label class="ld-apple-adv-field">
                <span>排序</span>
                <select
                  class="ld-apple-select"
                  value={filters.order}
                  onChange={(e) => patchFilters({ order: (e.target as HTMLSelectElement).value as LdSearchOrder })}
                >
                  {SEARCH_ORDER_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <label class="ld-apple-adv-field">
                <span>状态</span>
                <select
                  class="ld-apple-select"
                  value={filters.status}
                  onChange={(e) => patchFilters({ status: (e.target as HTMLSelectElement).value as LdSearchStatus })}
                >
                  {SEARCH_STATUS_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <label class="ld-apple-adv-field">
                <span>范围</span>
                <select
                  class="ld-apple-select"
                  value={filters.scope}
                  onChange={(e) => patchFilters({ scope: (e.target as HTMLSelectElement).value as LdSearchScope })}
                >
                  {SEARCH_SCOPE_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div class="ld-apple-adv-row">
              <div class="ld-apple-chip-row">
                {SEARCH_TIME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id || 'all'}
                    type="button"
                    class={`ld-apple-chip-btn ${filters.timeRange === opt.id ? 'is-active' : ''}`}
                    style={{ height: '24px', fontSize: '11.5px', padding: '0 8px' }}
                    onClick={() => patchFilters({ timeRange: opt.id as LdSearchTimeRange })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div class="ld-apple-adv-nums">
                <input
                  class="ld-apple-input ld-apple-num"
                  type="number"
                  min={1}
                  placeholder="赞 ≥"
                  aria-label="最少点赞数"
                  value={filters.minLikes}
                  onInput={(e) => patchFilters({ minLikes: (e.target as HTMLInputElement).value })}
                />
                <input
                  class="ld-apple-input ld-apple-num"
                  type="number"
                  min={1}
                  placeholder="楼 ≥"
                  aria-label="最少回复楼层"
                  value={filters.minPosts}
                  onInput={(e) => patchFilters({ minPosts: (e.target as HTMLInputElement).value })}
                />
              </div>
            </div>

            {filters.timeRange === 'custom' && (
              <div class="ld-apple-adv-dates">
                <label class="ld-apple-adv-field">
                  <span>起始日期</span>
                  <input
                    class="ld-apple-input"
                    type="date"
                    value={filters.after}
                    onInput={(e) => patchFilters({ after: (e.target as HTMLInputElement).value })}
                  />
                </label>
                <label class="ld-apple-adv-field">
                  <span>截止日期</span>
                  <input
                    class="ld-apple-input"
                    type="date"
                    value={filters.before}
                    onInput={(e) => patchFilters({ before: (e.target as HTMLInputElement).value })}
                  />
                </label>
              </div>
            )}

            <div class="ld-apple-adv-foot">
              <span class="ld-apple-adv-syntax" title={composedQuery || '选择条件或输入关键词开始高级搜索'}>
                {composedQuery ? `查询：${composedQuery}` : '选择任意条件或输入关键词即可实时检索'}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    class="ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm"
                    onClick={() => setFilters(createEmptyAdvancedFilters())}
                  >
                    重置筛选
                  </button>
                )}
                {composedQuery && (
                  <a
                    class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm"
                    href={`/search?q=${encodeURIComponent(composedQuery)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="在 Discourse 原生搜索页打开"
                  >
                    原生搜索
                    <IconExternal size={12} />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        <div ref={bodyRef} class="ld-apple-spotlight-body">
          {!query && activeFilterCount === 0 && history.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0 8px' }}>
              <button
                type="button"
                class="ld-apple-btn ld-apple-btn-ghost ld-apple-btn-sm"
                onClick={onClearHistory}
              >
                清空阅读历史
              </button>
            </div>
          )}

          {items.length === 0 ? (
            <div class="ld-apple-empty" style={{ padding: '32px 16px' }}>
              <IconSparkles size={22} />
              <div>{searching ? '正在向 LINUX DO 检索结果…' : '没有找到匹配的结果'}</div>
            </div>
          ) : (
            <>
              {items.map((item, idx) => {
                const showGroup = item.group !== lastGroup;
                lastGroup = item.group;
                return (
                  <div key={item.key}>
                    {showGroup && <div class="ld-apple-group-label">{item.group}</div>}
                    <button
                      type="button"
                      class={`ld-apple-menu-item ${idx === activeIdx ? 'is-active' : ''}`}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={item.action}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '9px',
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {item.avatar ? (
                          <img
                            class="ld-apple-avatar"
                            src={item.avatar}
                            alt=""
                            width={24}
                            height={24}
                          />
                        ) : item.color ? (
                          <span
                            class="ld-apple-cat-dot"
                            style={{ backgroundColor: `#${item.color}`, marginTop: '6px' }}
                          />
                        ) : null}
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.title}
                            </span>
                            {item.badge && (
                              <span class="ld-apple-micro-badge is-pin ld-apple-num">{item.badge}</span>
                            )}
                          </div>
                          {item.blurb && (
                            <div class="ld-apple-search-blurb">{item.blurb}</div>
                          )}
                          {item.subtitle && (
                            <div
                              style={{
                                fontSize: '11.5px',
                                color: 'var(--ld-text-tertiary)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}

              {remote?.hasMore && (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 4px' }}>
                  <button
                    type="button"
                    class="ld-apple-btn ld-apple-btn-secondary ld-apple-btn-sm"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                  >
                    {loadingMore ? '正在加载更多结果…' : '加载更多搜索结果'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
