import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LdSiteEntry, LdSiteGroup, LdSitePreferences } from '../types/discourse';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { getThemeRuntime } from '../theme/runtime';
import {
  addCustomSite,
  filterSiteCatalog,
  formatSiteDomain,
  moveSiteOrder,
  removeCustomSite,
  resetSitePreferences,
  resolveSiteCatalog,
  resolveSiteHref,
  SITE_GROUPS,
  SITE_ICON_PRESETS,
  toggleSiteHidden,
  toggleSitePin,
  updateSiteItem,
} from '../sites/catalog';

export interface SiteInAppAction {
  label: string;
  onTrigger: () => void;
}

export interface SiteLauncherProps {
  open: boolean;
  prefs: LdSitePreferences;
  anchorPos?: { top: number; right: number } | null;
  onClose: () => void;
  onChangePrefs: (next: LdSitePreferences) => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
  inAppActions?: Record<string, SiteInAppAction>;
  /** Optional SPA route handler for handled same-origin pages (e.g. `/apps`, `/leaderboard`, `/badges`). */
  onNavigateRoute?: (path: string) => boolean;
}

/**
 * Unified LINUX DO sub-site & custom jump popover.
 * Ships all official sub-sites + live sidebar discovery + inline custom CRUD.
 */
export function SiteLauncher({
  open,
  prefs,
  anchorPos,
  onClose,
  onChangePrefs,
  onToast,
  inAppActions,
  onNavigateRoute,
}: SiteLauncherProps) {
  const runtime = getThemeRuntime();
  const c = (name: string) => `${runtime.classPrefix}-sl-${name}`;
  const panelRef = useFocusTrap<HTMLDivElement>(open, { initialFocus: '[data-autofocus]' });

  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<LdSiteGroup | 'all'>('all');
  const [managing, setManaging] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newIcon, setNewIcon] = useState('🔗');
  const [newGroup, setNewGroup] = useState<LdSiteGroup>('custom');
  const [newTab, setNewTab] = useState(true);
  const [formErr, setFormErr] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [edit, setEdit] = useState({ name: '', url: '', desc: '', icon: '🔗', openInNewTab: true });

  useEffect(() => {
    if (!open) {
      setQuery('');
      setManaging(false);
      setEditingId(null);
      setFormErr('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (editingId) setEditingId(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, editingId, onClose]);

  const catalog = useMemo(
    () => (open ? resolveSiteCatalog(prefs, runtime.extraSites) : []),
    [open, prefs, runtime.extraSites]
  );
  const visible = useMemo(() => catalog.filter((s) => !s.hidden), [catalog]);
  const pinned = useMemo(() => visible.filter((s) => s.pinned), [visible]);
  const filtered = useMemo(() => {
    if (!open) return [];
    const byGroup = group === 'all' ? visible : visible.filter((s) => s.group === group);
    return filterSiteCatalog(byGroup, query);
  }, [open, visible, group, query]);

  const sections = useMemo(() => {
    if (!open) return [];
    const buckets = new Map<LdSiteGroup, LdSiteEntry[]>();
    for (const item of filtered) {
      const arr = buckets.get(item.group) || [];
      arr.push(item);
      buckets.set(item.group, arr);
    }
    return SITE_GROUPS.map((meta) => ({ meta, items: buckets.get(meta.id) || [] })).filter(
      (s) => s.items.length > 0
    );
  }, [open, filtered]);

  if (!open) return null;

  const allIds = catalog.map((s) => s.id);
  const handleLinkClick = (e: MouseEvent, entry: LdSiteEntry) => {
    if (
      onNavigateRoute &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      entry.url.startsWith('/') &&
      onNavigateRoute(entry.url)
    ) {
      e.preventDefault();
    }
    onClose();
  };
  const openEntry = (entry: LdSiteEntry) => {
    if (onNavigateRoute && entry.url.startsWith('/') && onNavigateRoute(entry.url)) {
      onClose();
      return;
    }
    const href = resolveSiteHref(entry.url);
    if (!href) return;
    if (entry.openInNewTab === false) window.location.assign(href);
    else window.open(href, '_blank', 'noopener,noreferrer');
    onClose();
  };

  const handleAdd = () => {
    const res = addCustomSite(prefs, {
      name: newName,
      url: newUrl,
      desc: newDesc,
      icon: newIcon,
      group: newGroup,
      openInNewTab: newTab,
      pinned: true,
    });
    if ('error' in res) return setFormErr(res.error);
    onChangePrefs(res.next);
    setNewName('');
    setNewUrl('');
    setNewDesc('');
    setFormErr('');
    onToast?.(`已添加跳转「${res.entry.name}」`, 'success');
  };

  const startEdit = (item: LdSiteEntry) => {
    setEditingId(item.id);
    setEdit({
      name: item.name,
      url: item.url,
      desc: item.desc || '',
      icon: item.icon || '🔗',
      openInNewTab: item.openInNewTab !== false,
    });
  };

  const saveEdit = () => {
    if (!editingId) return;
    const res = updateSiteItem(prefs, editingId, edit);
    if ('error' in res) return onToast?.(res.error, 'error');
    onChangePrefs(res.next);
    setEditingId(null);
    onToast?.('已更新跳转项', 'success');
  };

  return (
    <div class={c('layer')} role="presentation">
      <div class={c('backdrop')} onClick={onClose} />
      <div
        ref={panelRef}
        class={c('panel')}
        style={anchorPos ? { top: `${anchorPos.top}px`, right: `${anchorPos.right}px` } : undefined}
        role="dialog"
        aria-modal="true"
        aria-label="LINUX DO 子站与自定义跳转"
        data-ld-part="site-launcher"
        onClick={(e) => e.stopPropagation()}
      >
        <header class={c('head')}>
          <div class={c('row')}>
            <h2 class={c('title')}>生态子站与跳转</h2>
            <span class={c('count')}>{visible.length}</span>
          </div>
          <div class={c('row')}>
            <button
              type="button"
              class={`${c('btn')}${managing ? ' is-active' : ''}`}
              onClick={() => {
                setManaging((v) => !v);
                setEditingId(null);
              }}
            >
              {managing ? '完成管理' : '自定义管理'}
            </button>
            <button type="button" class={c('close')} onClick={onClose} aria-label="关闭子站导航">
              ✕
            </button>
          </div>
        </header>

        {!managing ? (
          <>
            <div class={c('sbar')}>
              <input
                type="search"
                data-autofocus
                class={c('in')}
                placeholder="搜索子站或别名（cdk、ldc、wiki、idc…），回车直达"
                aria-label="搜索子站"
                value={query}
                onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filtered.length > 0) {
                    e.preventDefault();
                    openEntry(filtered[0]);
                  }
                }}
              />
            </div>

            <div class={c('tbar')} role="tablist" aria-label="子站分组">
              <button
                type="button"
                role="tab"
                aria-selected={group === 'all'}
                class={`${c('tab')}${group === 'all' ? ' is-active' : ''}`}
                onClick={() => setGroup('all')}
              >
                全部
              </button>
              {SITE_GROUPS.map((g) =>
                g.id === 'custom' && !visible.some((s) => s.group === 'custom') ? null : (
                  <button
                    key={g.id}
                    type="button"
                    role="tab"
                    aria-selected={group === g.id}
                    class={`${c('tab')}${group === g.id ? ' is-active' : ''}`}
                    onClick={() => setGroup(g.id)}
                  >
                    {g.label}
                  </button>
                )
              )}
            </div>

            <div class={c('scroll')}>
              {!query.trim() && group === 'all' && pinned.length > 0 && (
                <section class={c('sec')}>
                  <div class={c('stitle')}>置顶常用</div>
                  <div class={c('pbar')}>
                    {pinned.map((item) => (
                      <a
                        key={item.id}
                        class={c('pin')}
                        href={resolveSiteHref(item.url)}
                        target={item.openInNewTab !== false ? '_blank' : undefined}
                        rel={item.openInNewTab !== false ? 'noopener noreferrer' : undefined}
                        onClick={(e) => handleLinkClick(e, item)}
                        title={item.desc || item.url}
                      >
                        <span aria-hidden="true">{item.icon || '🔗'}</span>
                        <span>{item.name}</span>
                      </a>
                    ))}
                  </div>
                </section>
              )}

              {sections.length === 0 ? (
                <div class={c('empty')}>
                  <div>没有匹配的子站或自定义跳转</div>
                  <button
                    type="button"
                    class={c('btn')}
                    onClick={() => {
                      setManaging(true);
                      if (query.trim()) setNewName(query.trim());
                    }}
                  >
                    + 添加为自定义跳转
                  </button>
                </div>
              ) : (
                sections.map(({ meta, items }) => (
                  <section key={meta.id} class={c('sec')}>
                    <div class={c('stitle')}>
                      <span>{meta.label}</span>
                      <span class={c('shint')}>{meta.hint}</span>
                    </div>
                    <div class={c('grid')}>
                      {items.map((item) => {
                        const action = inAppActions?.[item.id];
                        return (
                          <div key={item.id} class={c('cwrap')}>
                            <a
                              class={c('card')}
                              href={resolveSiteHref(item.url)}
                              target={item.openInNewTab !== false ? '_blank' : undefined}
                              rel={item.openInNewTab !== false ? 'noopener noreferrer' : undefined}
                              onClick={(e) => handleLinkClick(e, item)}
                            >
                              <span class={c('ico')} aria-hidden="true">
                                {item.icon || '🔗'}
                              </span>
                              <span class={c('cbody')}>
                                <span class={c('cname')}>{item.name}</span>
                                <span class={c('cdesc')}>
                                  {item.desc || formatSiteDomain(item.url)}
                                </span>
                              </span>
                            </a>
                            {action && (
                              <button
                                type="button"
                                class={c('act')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onClose();
                                  action.onTrigger();
                                }}
                                title={`站内打开 ${item.name} 面板`}
                              >
                                {action.label}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </div>
          </>
        ) : (
          <div class={c('scroll')}>
            <section class={c('fbox')}>
              <div class={c('stitle')}>添加自定义跳转</div>
              <div class={c('frow')}>
                <input
                  data-autofocus
                  class={c('in')}
                  placeholder="名称（如 我的面板）"
                  aria-label="自定义站点名称"
                  value={newName}
                  onInput={(e) => {
                    setNewName((e.target as HTMLInputElement).value);
                    if (formErr) setFormErr('');
                  }}
                />
                <input
                  class={c('in')}
                  placeholder="https://... 或 /c/welfare/36"
                  aria-label="自定义站点链接"
                  value={newUrl}
                  onInput={(e) => {
                    setNewUrl((e.target as HTMLInputElement).value);
                    if (formErr) setFormErr('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAdd();
                  }}
                />
              </div>
              <div class={c('frow')}>
                <input
                  class={c('in')}
                  placeholder="简短描述（可选）"
                  aria-label="自定义站点描述"
                  value={newDesc}
                  onInput={(e) => setNewDesc((e.target as HTMLInputElement).value)}
                />
                <select
                  class={c('in')}
                  aria-label="所属分组"
                  value={newGroup}
                  onChange={(e) => setNewGroup((e.target as HTMLSelectElement).value as LdSiteGroup)}
                >
                  {SITE_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
              <div class={c('ebar')} role="group" aria-label="选择图标">
                {SITE_ICON_PRESETS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    class={`${c('emo')}${newIcon === ic ? ' is-active' : ''}`}
                    aria-pressed={newIcon === ic}
                    onClick={() => setNewIcon(ic)}
                  >
                    {ic}
                  </button>
                ))}
              </div>
              {formErr && <div class={c('err')}>{formErr}</div>}
              <div class={c('ffoot')}>
                <label class={c('chk')}>
                  <input
                    type="checkbox"
                    checked={newTab}
                    onChange={(e) => setNewTab((e.target as HTMLInputElement).checked)}
                  />
                  <span>新标签页打开</span>
                </label>
                <button type="button" class={c('pri')} onClick={handleAdd}>
                  + 添加跳转
                </button>
              </div>
            </section>

            <section class={c('sec')}>
              <div class={c('stitle')}>
                <span>全部站点（置顶 / 排序 / 编辑 / 显隐）</span>
                <button
                  type="button"
                  class={c('rst')}
                  onClick={() => {
                    onChangePrefs(resetSitePreferences());
                    onToast?.('已恢复官方默认子站列表', 'success');
                  }}
                >
                  恢复默认
                </button>
              </div>
              <div class={c('mlist')}>
                {catalog.map((item, idx) => (
                  <div key={item.id} class={`${c('mrow')}${item.hidden ? ' is-hidden' : ''}`}>
                    {editingId === item.id ? (
                      <div class={c('ebox')}>
                        <div class={c('frow')}>
                          <input
                            class={c('in')}
                            style={{ width: '48px', flex: '0 0 48px', textAlign: 'center' }}
                            value={edit.icon}
                            aria-label="编辑图标"
                            onInput={(e) =>
                              setEdit((s) => ({ ...s, icon: (e.target as HTMLInputElement).value }))
                            }
                          />
                          <input
                            class={c('in')}
                            value={edit.name}
                            aria-label="编辑名称"
                            onInput={(e) =>
                              setEdit((s) => ({ ...s, name: (e.target as HTMLInputElement).value }))
                            }
                          />
                        </div>
                        <input
                          class={c('in')}
                          value={edit.url}
                          aria-label="编辑链接"
                          onInput={(e) =>
                            setEdit((s) => ({ ...s, url: (e.target as HTMLInputElement).value }))
                          }
                        />
                        <input
                          class={c('in')}
                          value={edit.desc}
                          placeholder="描述（可选）"
                          aria-label="编辑描述"
                          onInput={(e) =>
                            setEdit((s) => ({ ...s, desc: (e.target as HTMLInputElement).value }))
                          }
                        />
                        <div class={c('ffoot')}>
                          <label class={c('chk')}>
                            <input
                              type="checkbox"
                              checked={edit.openInNewTab}
                              onChange={(e) =>
                                setEdit((s) => ({
                                  ...s,
                                  openInNewTab: (e.target as HTMLInputElement).checked,
                                }))
                              }
                            />
                            <span>新标签页</span>
                          </label>
                          <div class={c('row')}>
                            <button type="button" class={c('btn')} onClick={() => setEditingId(null)}>
                              取消
                            </button>
                            <button type="button" class={c('pri')} onClick={saveEdit}>
                              保存
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span class={c('ico')} aria-hidden="true">
                          {item.icon || '🔗'}
                        </span>
                        <div class={c('cbody')}>
                          <div class={c('cname')}>
                            {item.name}
                            {!item.builtin && <span class={c('ctag')}>自定义</span>}
                          </div>
                          <div class={c('cdesc')}>{formatSiteDomain(item.url)}</div>
                        </div>
                        <div class={c('obar')}>
                          <button
                            type="button"
                            class={`${c('op')}${item.pinned ? ' is-active' : ''}`}
                            aria-label={item.pinned ? `取消置顶 ${item.name}` : `置顶 ${item.name}`}
                            aria-pressed={item.pinned}
                            onClick={() => onChangePrefs(toggleSitePin(prefs, item.id))}
                          >
                            📌
                          </button>
                          <button
                            type="button"
                            class={c('op')}
                            disabled={idx === 0}
                            aria-label={`上移 ${item.name}`}
                            onClick={() => onChangePrefs(moveSiteOrder(prefs, allIds, item.id, -1))}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            class={c('op')}
                            disabled={idx === catalog.length - 1}
                            aria-label={`下移 ${item.name}`}
                            onClick={() => onChangePrefs(moveSiteOrder(prefs, allIds, item.id, 1))}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            class={c('op')}
                            aria-label={`编辑 ${item.name}`}
                            onClick={() => startEdit(item)}
                          >
                            ✎
                          </button>
                          {item.builtin ? (
                            <button
                              type="button"
                              class={`${c('op')}${item.hidden ? ' is-active' : ''}`}
                              aria-label={item.hidden ? `显示 ${item.name}` : `隐藏 ${item.name}`}
                              onClick={() => onChangePrefs(toggleSiteHidden(prefs, item.id))}
                            >
                              {item.hidden ? '显示' : '隐藏'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              class={`${c('op')} is-danger`}
                              aria-label={`删除 ${item.name}`}
                              onClick={() => {
                                onChangePrefs(removeCustomSite(prefs, item.id));
                                onToast?.(`已删除「${item.name}」`);
                              }}
                            >
                              删除
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
