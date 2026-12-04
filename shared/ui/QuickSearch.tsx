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
 * Shared lightweight ⌘K command & search palette for scaffolded themes.
 * Searches loaded topics, live `/search.json`, categories, and all LINUX DO
 * sub-sites + custom jumps in one keyboard-navigable surface.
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
  const [remote, setRemote] = useState<LdSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setQuery('');
      setRemote(null);
      setSearching(false);
      setActiveIdx(0);
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      // Abort any in-flight search so stale results never flash after clearing the input.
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
      void fetchSearch(q, ctrl.signal)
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
  }, [open, query]);

  const sites = useMemo(() => {
    if (!open) return [];
    const all = resolveSiteCatalog(sitePrefs, runtime.extraSites).filter((s) => !s.hidden);
    return query.trim() ? filterSiteCatalog(all, query).slice(0, 6) : all.filter((s) => s.pinned).slice(0, 6);
  }, [open, sitePrefs, runtime.extraSites, query]);

  const localTopics = useMemo(() => {
    if (!open) return [];
    const q = query.trim();
    if (!q) return loadedTopics.slice(0, 5);
    return loadedTopics.filter((t) => fuzzyScore(t.title, q).matched).slice(0, 6);
  }, [open, loadedTopics, query]);

  const matchedCats = useMemo(() => {
    if (!open) return [];
    const q = query.trim();
    if (!q) return [];
    return categories.filter((c) => fuzzyScore(c.name, q).matched).slice(0, 4);
  }, [open, categories, query]);

  const remoteTopics = useMemo(
    () => (open ? remote?.topics?.slice(0, 8) || [] : []),
    [open, remote]
  );

  // Unified flat list for ArrowUp / ArrowDown / Enter keyboard navigation over topic hits.
  const navigableTopics = useMemo(
    () => [
      ...remoteTopics.map((t) => ({ id: t.id, key: `r:${t.id}` })),
      ...localTopics.map((t) => ({ id: t.id, key: `l:${t.id}` })),
    ],
    [remoteTopics, localTopics]
  );

  useEffect(() => {
    setActiveIdx(0);
  }, [query, navigableTopics.length]);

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
      onOpenTopic(navigableTopics[activeIdx].id);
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
            placeholder="搜索话题、版块或子站（如 credit、cdk、wiki）…"
            aria-label="搜索话题或子站"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={handleInputKeyDown}
          />
          <button
            type="button"
            class={`${prefix}-qs-esc`}
            onClick={onClose}
            aria-label="关闭搜索"
          >
            Esc
          </button>
        </div>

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

          {remoteTopics.length > 0 && (
            <div class={`${prefix}-qs-group`} role="listbox" aria-label="全站搜索结果">
              <div class={`${prefix}-qs-gtitle`}>全站搜索结果</div>
              {remoteTopics.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  aria-selected={activeIdx === idx}
                  class={`${prefix}-qs-item${activeIdx === idx ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onOpenTopic(t.id);
                    onClose();
                  }}
                >
                  <span class={`${prefix}-qs-ititle`}>{t.title}</span>
                  <span class={`${prefix}-qs-imeta`}>{t.reply_count} 回复</span>
                </button>
              ))}
            </div>
          )}

          {localTopics.length > 0 && (
            <div class={`${prefix}-qs-group`} role="listbox" aria-label="当前列表话题">
              <div class={`${prefix}-qs-gtitle`}>
                {query.trim() ? '当前列表匹配' : '当前列表话题'}
              </div>
              {localTopics.map((t, idx) => {
                const flatIdx = remoteTopics.length + idx;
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
