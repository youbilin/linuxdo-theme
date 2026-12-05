import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  LdCategory,
  LdSearchResult,
  LdSitePreferences,
  LdTopicListItem,
} from '../types/discourse';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { fetchSearch } from '../services/discourse-api';
import {
  filterSiteCatalog,
  resolveSiteCatalog,
  resolveSiteHref,
} from '../sites/catalog';
import { getThemeRuntime } from '../theme/runtime';
import { fuzzyScore } from '../utils/fuzzy';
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
} from '../utils/search-query';

export interface QuickSearchProps {
  open: boolean;
  categories: LdCategory[];
  loadedTopics: LdTopicListItem[];
  sitePrefs: LdSitePreferences;
  onClose: () => void;
  onOpenTopic: (topicId: number, postNumber?: number) => void;
  onSelectCategory: (categoryId: number) => void;
  onNavigateRoute?: (path: string) => boolean;
}

/**
 * Shared lightweight ⌘K command & advanced search palette for scaffolded themes.
 * Supports full Discourse advanced search operators (category, author, tags,
 * order, status, scope, time range), post-level blurbs with floor jump, and
 * multi-page results alongside local topics & sub-site navigation.
 */
export function QuickSearch({
  open,
  categories,
  loadedTopics,
  sitePrefs,
  onClose,
  onOpenTopic,
  onSelectCategory,
  onNavigateRoute,
}: QuickSearchProps) {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const panelRef = useFocusTrap<HTMLDivElement>(open, { initialFocus: '[data-autofocus]' });
  const bodyRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [advOpen, setAdvOpen] = useState(false);
  const [filters, setFilters] = useState<LdAdvancedSearchFilters>(createEmptyAdvancedFilters);
  const [remote, setRemote] = useState<LdSearchResult | null>(null);
  const [page, setPage] = useState(1);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const moreAbortRef = useRef<AbortController | null>(null);

  const activeFilterCount = useMemo(() => countActiveSearchFilters(filters), [filters]);
  const composedQuery = useMemo(() => buildAdvancedSearchQuery(query, filters), [query, filters]);
  const canSearch = useMemo(() => isRunnableSearchQuery(query, filters), [query, filters]);

  const patchFilters = (patch: Partial<LdAdvancedSearchFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      moreAbortRef.current?.abort();
      moreAbortRef.current = null;
      setQuery('');
      setAdvOpen(false);
      setFilters(createEmptyAdvancedFilters());
      setRemote(null);
      setPage(1);
      setSearching(false);
      setLoadingMore(false);
      setActiveIdx(0);
      return;
    }
    moreAbortRef.current?.abort();
    setLoadingMore(false);
    setPage(1);
    if (!canSearch || !composedQuery) {
      abortRef.current?.abort();
      abortRef.current = null;
      setRemote(null);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setSearching(true);
      void fetchSearch(composedQuery, { page: 1, signal: ctrl.signal })
        .then((res) => {
          if (!ctrl.signal.aborted) setRemote(res);
        })
        .catch(() => {})
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [open, canSearch, composedQuery]);

  const loadMore = async () => {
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
        const tMap = new Map(prev.topics.map((t) => [t.id, t]));
        for (const t of more.topics) tMap.set(t.id, t);
        const pMap = new Map(prev.posts.map((p) => [p.id, p]));
        for (const p of more.posts) pMap.set(p.id, p);
        return {
          ...prev,
          topics: Array.from(tMap.values()),
          posts: Array.from(pMap.values()),
          hasMore: more.hasMore,
        };
      });
    } catch {
      /* ignore */
    } finally {
      if (!ctrl.signal.aborted) setLoadingMore(false);
    }
  };

  const categoryOptions = useMemo(() => {
    const parents = categories
      .filter((c) => c.parent_category_id === null)
      .sort((a, b) => b.topic_count - a.topic_count);
    const out: Array<{ slug: string; label: string }> = [];
    for (const p of parents) {
      out.push({ slug: p.slug, label: p.name });
      for (const s of categories.filter((c) => c.parent_category_id === p.id)) {
        out.push({ slug: `${p.slug}:${s.slug}`, label: `└ ${s.name}` });
      }
    }
    return out;
  }, [categories]);

  const sites = useMemo(() => {
    if (!open || activeFilterCount > 0) return [];
    const all = resolveSiteCatalog(sitePrefs, runtime.extraSites).filter((s) => !s.hidden);
    return query.trim() ? filterSiteCatalog(all, query).slice(0, 6) : all.filter((s) => s.pinned).slice(0, 6);
  }, [open, activeFilterCount, sitePrefs, runtime.extraSites, query]);

  const localTopics = useMemo(() => {
    if (!open || activeFilterCount > 0) return [];
    const q = query.trim();
    if (!q) return loadedTopics.slice(0, 5);
    return loadedTopics.filter((t) => fuzzyScore(t.title, q).matched).slice(0, 6);
  }, [open, activeFilterCount, loadedTopics, query]);

  const matchedCats = useMemo(() => {
    if (!open || activeFilterCount > 0) return [];
    const q = query.trim();
    if (!q) return [];
    return categories.filter((c) => fuzzyScore(c.name, q).matched).slice(0, 4);
  }, [open, activeFilterCount, categories, query]);

  const remoteHits = useMemo(() => {
    if (!open || !remote) return [];
    const topicById = new Map(remote.topics.map((t) => [t.id, t]));
    const out: Array<{
      key: string;
      topicId: number;
      postNumber?: number;
      title: string;
      blurb?: string;
      meta: string;
    }> = [];
    const shownTopics = new Set<number>();
    for (const p of remote.posts) {
      const t = topicById.get(p.topic_id);
      if (!t) continue;
      shownTopics.add(t.id);
      out.push({
        key: `p:${p.id}`,
        topicId: p.topic_id,
        postNumber: p.post_number > 1 ? p.post_number : undefined,
        title: t.title,
        blurb: p.blurb || undefined,
        meta: `${p.username ? `@${p.username} · ` : ''}${p.post_number > 1 ? `#${p.post_number} · ` : ''}${t.posts_count} 楼`,
      });
    }
    for (const t of remote.topics) {
      if (shownTopics.has(t.id)) continue;
      out.push({
        key: `t:${t.id}`,
        topicId: t.id,
        title: t.title,
        meta: `${t.reply_count} 回复`,
      });
    }
    return out;
  }, [open, remote]);

  const navigableTopics = useMemo(
    () => [
      ...remoteHits.map((h) => ({ id: h.topicId, postNumber: h.postNumber, key: h.key })),
      ...localTopics.map((t) => ({ id: t.id, postNumber: undefined, key: `l:${t.id}` })),
    ],
    [remoteHits, localTopics]
  );

  useEffect(() => {
    setActiveIdx(0);
  }, [composedQuery, navigableTopics.length]);

  useEffect(() => {
    if (!open) return;
    const el = bodyRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIdx]);

  if (!open) return null;

  const handleInputKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' && navigableTopics.length > 0) {
      e.preventDefault();
      setActiveIdx((i) => Math.min(navigableTopics.length - 1, i + 1));
    } else if (e.key === 'ArrowUp' && navigableTopics.length > 0) {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && navigableTopics[activeIdx]) {
      e.preventDefault();
      const target = navigableTopics[activeIdx];
      onOpenTopic(target.id, target.postNumber);
      onClose();
    }
  };

  return (
    <div class={`${prefix}-qs-layer`} role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        class={`${prefix}-qs-card`}
        role="dialog"
        aria-modal="true"
        aria-label="全局快速搜索"
        data-ld-part="dialog-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div class={`${prefix}-qs-head`}>
          <input
            type="search"
            data-autofocus
            data-ld-part="spotlight-input"
            class={`${prefix}-qs-input`}
            placeholder="搜索话题或语法（@作者 #版块 tags:标签 status:solved）…"
            aria-label="搜索话题或子站"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={handleInputKeyDown}
          />
          <button
            type="button"
            class={`${prefix}-qs-tog${advOpen || activeFilterCount > 0 ? ' is-active' : ''}`}
            data-ld-part="advanced-search-toggle"
            onClick={() => setAdvOpen((v) => !v)}
          >
            高级{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
          <button
            type="button"
            class={`${prefix}-qs-esc`}
            onClick={onClose}
            aria-label="关闭搜索"
          >
            Esc
          </button>
        </div>

        {advOpen && (
          <div class={`${prefix}-qs-adv`} data-ld-part="advanced-search-panel">
            <div class={`${prefix}-qs-grid`}>
              <label class={`${prefix}-qs-fld`}>
                <span>版块</span>
                <select
                  class={`${prefix}-qs-ctrl`}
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
              <label class={`${prefix}-qs-fld`}>
                <span>作者</span>
                <input
                  class={`${prefix}-qs-ctrl`}
                  placeholder="@用户名"
                  value={filters.author}
                  onInput={(e) => patchFilters({ author: (e.target as HTMLInputElement).value })}
                />
              </label>
              <label class={`${prefix}-qs-fld`}>
                <span>标签</span>
                <input
                  class={`${prefix}-qs-ctrl`}
                  placeholder="标签（逗号分隔）"
                  value={filters.tags}
                  onInput={(e) => patchFilters({ tags: (e.target as HTMLInputElement).value })}
                />
              </label>
              <label class={`${prefix}-qs-fld`}>
                <span>排序</span>
                <select
                  class={`${prefix}-qs-ctrl`}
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
              <label class={`${prefix}-qs-fld`}>
                <span>状态</span>
                <select
                  class={`${prefix}-qs-ctrl`}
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
              <label class={`${prefix}-qs-fld`}>
                <span>范围</span>
                <select
                  class={`${prefix}-qs-ctrl`}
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
            <div class={`${prefix}-qs-trow`}>
              {SEARCH_TIME_OPTIONS.map((opt) => (
                <button
                  key={opt.id || 'all'}
                  type="button"
                  class={`${prefix}-qs-chip${filters.timeRange === opt.id ? ' is-active' : ''}`}
                  onClick={() => patchFilters({ timeRange: opt.id as LdSearchTimeRange })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {filters.timeRange === 'custom' && (
              <div class={`${prefix}-qs-grid`}>
                <label class={`${prefix}-qs-fld`}>
                  <span>起始日期</span>
                  <input
                    class={`${prefix}-qs-ctrl`}
                    type="date"
                    value={filters.after}
                    onInput={(e) => patchFilters({ after: (e.target as HTMLInputElement).value })}
                  />
                </label>
                <label class={`${prefix}-qs-fld`}>
                  <span>截止日期</span>
                  <input
                    class={`${prefix}-qs-ctrl`}
                    type="date"
                    value={filters.before}
                    onInput={(e) => patchFilters({ before: (e.target as HTMLInputElement).value })}
                  />
                </label>
              </div>
            )}
            <div class={`${prefix}-qs-foot`}>
              <span>{composedQuery ? `查询：${composedQuery}` : '选择筛选条件即可实时检索'}</span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  class={`${prefix}-qs-esc`}
                  onClick={() => setFilters(createEmptyAdvancedFilters())}
                >
                  重置
                </button>
              )}
            </div>
          </div>
        )}

        <div ref={bodyRef} class={`${prefix}-qs-body`}>
          {sites.length > 0 && (
            <div class={`${prefix}-qs-group`}>
              <div class={`${prefix}-qs-gtitle`}>
                {query.trim() ? '匹配子站与跳转' : '常用子站直达'}
              </div>
              <div class={`${prefix}-qs-cbar`}>
                {sites.map((s) => (
                  <a
                    key={s.id}
                    class={`${prefix}-qs-chip`}
                    href={resolveSiteHref(s.url)}
                    target={s.openInNewTab !== false ? '_blank' : undefined}
                    rel={s.openInNewTab !== false ? 'noopener noreferrer' : undefined}
                    onClick={(e) => {
                      if (
                        onNavigateRoute &&
                        !e.metaKey &&
                        !e.ctrlKey &&
                        !e.shiftKey &&
                        s.url.startsWith('/') &&
                        onNavigateRoute(s.url)
                      ) {
                        e.preventDefault();
                      }
                      onClose();
                    }}
                  >
                    <span aria-hidden="true">{s.icon || '🔗'}</span>
                    <span>{s.name}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {matchedCats.length > 0 && (
            <div class={`${prefix}-qs-group`}>
              <div class={`${prefix}-qs-gtitle`}>版块</div>
              <div class={`${prefix}-qs-cbar`}>
                {matchedCats.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    class={`${prefix}-qs-chip`}
                    onClick={() => {
                      onSelectCategory(cat.id);
                      onClose();
                    }}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {remoteHits.length > 0 && (
            <div class={`${prefix}-qs-group`} role="listbox" aria-label="全站搜索结果">
              <div class={`${prefix}-qs-gtitle`}>
                {activeFilterCount > 0 ? '高级搜索结果' : '全站搜索结果'}
              </div>
              {remoteHits.map((hit, idx) => (
                <button
                  key={hit.key}
                  type="button"
                  role="option"
                  aria-selected={activeIdx === idx}
                  class={`${prefix}-qs-item${activeIdx === idx ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onOpenTopic(hit.topicId, hit.postNumber);
                    onClose();
                  }}
                >
                  <span class={`${prefix}-qs-ititle`}>
                    {hit.title}
                    {hit.blurb && <span class={`${prefix}-qs-blurb`}>{hit.blurb}</span>}
                  </span>
                  <span class={`${prefix}-qs-imeta`}>{hit.meta}</span>
                </button>
              ))}
              {remote?.hasMore && (
                <button
                  type="button"
                  class={`${prefix}-qs-more`}
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                >
                  {loadingMore ? '正在加载更多…' : '加载更多搜索结果'}
                </button>
              )}
            </div>
          )}

          {localTopics.length > 0 && (
            <div class={`${prefix}-qs-group`} role="listbox" aria-label="当前列表话题">
              <div class={`${prefix}-qs-gtitle`}>
                {query.trim() ? '当前列表匹配' : '当前列表话题'}
              </div>
              {localTopics.map((t, idx) => {
                const flatIdx = remoteHits.length + idx;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={activeIdx === flatIdx}
                    class={`${prefix}-qs-item${activeIdx === flatIdx ? ' is-active' : ''}`}
                    onMouseEnter={() => setActiveIdx(flatIdx)}
                    onClick={() => {
                      onOpenTopic(t.id);
                      onClose();
                    }}
                  >
                    <span class={`${prefix}-qs-ititle`}>{t.title}</span>
                    <span class={`${prefix}-qs-imeta`}>{t.reply_count} 回复</span>
                  </button>
                );
              })}
            </div>
          )}

          {searching && <div class={`${prefix}-qs-hint`}>正在全站搜索…</div>}
        </div>
      </div>
    </div>
  );
}
