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
}: QuickSearchProps) {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const panelRef = useFocusTrap<HTMLDivElement>(open, { initialFocus: '[data-autofocus]' });
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<LdSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setRemote(null);
      setSearching(false);
      abortRef.current?.abort();
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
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
    return () => window.clearTimeout(timer);
  }, [open, query]);

  const sites = useMemo(() => {
    const all = resolveSiteCatalog(sitePrefs, runtime.extraSites).filter((s) => !s.hidden);
    return query.trim() ? filterSiteCatalog(all, query).slice(0, 6) : all.filter((s) => s.pinned).slice(0, 6);
  }, [sitePrefs, runtime.extraSites, query]);

  const localTopics = useMemo(() => {
    const q = query.trim();
    if (!q) return loadedTopics.slice(0, 5);
    return loadedTopics.filter((t) => fuzzyScore(t.title, q).matched).slice(0, 6);
  }, [loadedTopics, query]);

  const matchedCats = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return categories.filter((c) => fuzzyScore(c.name, q).matched).slice(0, 4);
  }, [categories, query]);

  if (!open) return null;

  const remoteTopics = remote?.topics?.slice(0, 8) || [];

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

        <div class={`${prefix}-qs-body`}>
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
                    onClick={onClose}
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
            <div class={`${prefix}-qs-group`}>
              <div class={`${prefix}-qs-gtitle`}>全站搜索结果</div>
              {remoteTopics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  class={`${prefix}-qs-item`}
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
            <div class={`${prefix}-qs-group`}>
              <div class={`${prefix}-qs-gtitle`}>
                {query.trim() ? '当前列表匹配' : '当前列表话题'}
              </div>
              {localTopics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  class={`${prefix}-qs-item`}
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

          {searching && <div class={`${prefix}-qs-hint`}>正在全站搜索…</div>}
        </div>
      </div>
    </div>
  );
}
