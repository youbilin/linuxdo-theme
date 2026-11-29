import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '@ld-shared/hooks/useFocusTrap';
import type {
  LdCategory,
  LdSearchResult,
  LdTopicListItem,
  ReadingHistoryItem,
} from '@ld-shared/types/discourse';
import { fuzzyScore } from '@ld-shared/utils/fuzzy';
import { fetchSearch, isAbortError } from '@ld-shared/services/discourse-api';
import { formatRelativeTime, resolveAvatarUrl } from '@ld-shared/utils/format';
import { IconClose, IconSearch, IconSparkles } from './Icons';

interface SpotlightProps {
  initialQuery?: string;
  categories: LdCategory[];
  loadedTopics: LdTopicListItem[];
  history: ReadingHistoryItem[];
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
  color?: string;
  avatar?: string;
  action: () => void;
}

export function Spotlight({
  initialQuery = '',
  categories,
  loadedTopics,
  history,
  onClose,
  onOpenTopic,
  onSelectCategory,
  onSelectTag,
  onOpenProfile,
  onClearHistory,
}: SpotlightProps) {
  const [query, setQuery] = useState(initialQuery);
  const [remote, setRemote] = useState<LdSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const catMap = useMemo(() => {
    const m = new Map<number, LdCategory>();
    for (const c of categories) m.set(c.id, c);
    return m;
  }, [categories]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  // Debounced live Discourse /search.json
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setRemote(null);
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      void fetchSearch(q, ctrl.signal)
        .then((res) => setRemote(res))
        .catch((err) => {
          if (!isAbortError(err)) setRemote(null);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 260);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);

  const items = useMemo<SpotlightItem[]>(() => {
    const q = query.trim();
    const out: SpotlightItem[] = [];

    if (!q) {
      // Recent reading history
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
      // Popular categories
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

    // Matching categories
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
      if (out.length >= 5) break;
    }

    // Local loaded topics match
    const seenTopicIds = new Set<number>();
    for (const t of loadedTopics) {
      if (fuzzyScore(`${t.title} ${t.author?.username || ''} ${t.tags.map((x) => x.name).join(' ')}`, q).matched) {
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
        if (seenTopicIds.size >= 6) break;
      }
    }

    // Live Discourse Search results
    if (remote) {
      for (const t of remote.topics.slice(0, 12)) {
        if (seenTopicIds.has(t.id)) continue;
        seenTopicIds.add(t.id);
        const cat = catMap.get(t.category_id);
        out.push({
          key: `remote-t:${t.id}`,
          group: '社区全站话题',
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
  }, [query, history, categories, loadedTopics, remote, catMap, onClose, onOpenTopic, onSelectCategory, onOpenProfile, onSelectTag]);

  useEffect(() => {
    setActiveIdx(0);
  }, [items.length, query]);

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
    <div class="ld-modal-layer" onClick={onClose}>
      <div ref={cardRef} class="ld-modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div class="ld-spotlight-input-row">
          <IconSearch size={18} />
          <input
            ref={inputRef}
            class="ld-spotlight-input"
            placeholder="搜索 LINUX DO 全站话题、版块、用户或标签…"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={handleKeyDown}
          />
          {searching && (
            <span style={{ fontSize: '12px', color: 'var(--ld-text-tertiary)' }}>搜索中…</span>
          )}
          <button type="button" class="ld-icon-btn" onClick={onClose} aria-label="关闭搜索">
            <IconClose size={16} />
          </button>
        </div>

        <div class="ld-spotlight-body">
          {!query && history.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0 8px' }}>
              <button
                type="button"
                class="ld-btn ld-btn-ghost ld-btn-sm"
                onClick={onClearHistory}
              >
                清空阅读历史
              </button>
            </div>
          )}

          {items.length === 0 ? (
            <div class="ld-empty" style={{ padding: '32px 16px' }}>
              <IconSparkles size={22} />
              <div>{searching ? '正在向 LINUX DO 检索结果…' : '没有找到匹配的结果'}</div>
            </div>
          ) : (
            items.map((item, idx) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              return (
                <div key={item.key}>
                  {showGroup && <div class="ld-group-label">{item.group}</div>}
                  <button
                    type="button"
                    class={`ld-menu-item ${idx === activeIdx ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={item.action}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '9px',
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      {item.avatar ? (
                        <img
                          class="ld-avatar"
                          src={item.avatar}
                          alt=""
                          width={24}
                          height={24}
                        />
                      ) : item.color ? (
                        <span class="ld-cat-dot" style={{ backgroundColor: `#${item.color}` }} />
                      ) : null}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.title}
                        </div>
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
            })
          )}
        </div>
      </div>
    </div>
  );
}
