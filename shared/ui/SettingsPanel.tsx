import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LdCategory, LdSettings, LdThemeSettingDef } from '../types/discourse';
import { getThemeRuntime } from '../theme/runtime';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { SHORTCUT_ACTIONS } from '../features/shortcuts';
import {
  exportThemeConfigJson,
  getDefaultSettings,
  importThemeConfigJson,
} from '../services/storage';
import {
  fieldsForGroup,
  isChanged,
  applySettingChange,
  SETTING_FIELDS,
  SETTING_GROUPS,
  type SettingField,
  type SettingGroupId,
} from '../settings/schema';

export interface SettingsPanelProps {
  settings: LdSettings;
  categories?: LdCategory[];
  onChange: (patch: Partial<LdSettings>) => void;
  onReset: () => void;
  onClose: () => void;
  onDisable: () => void;
}

const GROUP_ICON_PATHS: Record<SettingGroupId, string> = {
  appearance: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
  display: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  content: 'M22 3H2l8 9.46V19l4 2v-8.54L22 3Z',
  reading: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20',
  feed: 'M4 6h16M4 12h16M4 18h10',
  experience: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4',
  shortcuts: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm4 8h8',
  theme: 'm12 3 2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8L12 3Z',
};

function GroupIcon({ id }: { id: SettingGroupId }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d={GROUP_ICON_PATHS[id] || GROUP_ICON_PATHS.theme} />
    </svg>
  );
}

export function SettingsPanel({
  settings,
  categories = [],
  onChange,
  onReset,
  onClose,
  onDisable,
}: SettingsPanelProps) {
  const runtime = getThemeRuntime();
  const prefix = runtime.classPrefix;
  const themeSettings: LdThemeSettingDef[] = runtime.themeSettings || [];
  const defaults = useMemo(() => getDefaultSettings(), []);
  const panelRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: '[data-autofocus]' });
  const importRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const [group, setGroup] = useState<SettingGroupId>('appearance');
  const [query, setQuery] = useState('');
  const [backupMsg, setBackupMsg] = useState('');
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [textDrafts, setTextDrafts] = useState<Record<string, string>>({});
  const [recordingKey, setRecordingKey] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const textDraftsRef = useRef(textDrafts);
  textDraftsRef.current = textDrafts;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Commit any buffered text drafts cleanly on unmount (e.g. Esc close).
  useEffect(() => {
    return () => {
      const drafts = textDraftsRef.current;
      const latest = settingsRef.current;
      const patchObj: Partial<LdSettings> = {};
      let hasChange = false;
      for (const [k, val] of Object.entries(drafts)) {
        const key = k as keyof LdSettings;
        if (String(latest[key] ?? '') !== val) {
          (patchObj as Record<string, unknown>)[key] = val;
          hasChange = true;
        }
      }
      if (hasChange) onChangeRef.current(patchObj);
    };
  }, []);

  // Close on Escape when not actively recording a shortcut
  useEffect(() => {
    if (recordingKey) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onEsc, true);
    return () => window.removeEventListener('keydown', onEsc, true);
  }, [recordingKey]);

  // Shortcut key recorder
  useEffect(() => {
    if (!recordingKey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingKey(null);
        return;
      }
      if (e.code) {
        onChangeRef.current({
          shortcuts: { ...(settingsRef.current.shortcuts || {}), [recordingKey]: e.code },
        });
      }
      setRecordingKey(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recordingKey]);

  // Reset scroll to top on group change
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [group, query]);

  const groups = useMemo(() => {
    if (themeSettings.length === 0) return SETTING_GROUPS;
    return [
      ...SETTING_GROUPS,
      { id: 'theme' as SettingGroupId, label: '本主题', hint: `${runtime.displayName} 专属选项` },
    ];
  }, [themeSettings.length, runtime.displayName]);

  const changedCounts = useMemo(() => {
    const map = new Map<SettingGroupId, number>();
    for (const g of SETTING_GROUPS) {
      let n = 0;
      for (const f of fieldsForGroup(g.id)) {
        if (isChanged(settings, defaults, f.key)) n += 1;
      }
      if (n > 0) map.set(g.id, n);
    }
    if (themeSettings.length > 0) {
      let n = 0;
      const curPrefs = settings.themePrefs?.[runtime.id] || {};
      for (const def of themeSettings) {
        if (curPrefs[def.key] !== undefined && curPrefs[def.key] !== def.default) n += 1;
      }
      if (n > 0) map.set('theme', n);
    }
    return map;
  }, [settings, defaults, themeSettings, runtime.id]);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredFields = useMemo(() => {
    if (!normalizedQuery) return null;
    return SETTING_FIELDS.filter(
      (f) =>
        f.label.toLowerCase().includes(normalizedQuery) ||
        (f.hint || '').toLowerCase().includes(normalizedQuery) ||
        String(f.key).toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const filteredThemeDefs = useMemo(() => {
    if (!normalizedQuery) return [];
    return themeSettings.filter(
      (d) =>
        d.label.toLowerCase().includes(normalizedQuery) ||
        (d.hint || '').toLowerCase().includes(normalizedQuery) ||
        d.key.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery, themeSettings]);

  const topLevelCategories = useMemo(
    () => categories.filter((c) => c.parent_category_id === null).slice(0, 24),
    [categories]
  );

  const handleExport = () => {
    const json = exportThemeConfigJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `linuxdo-${runtime.id}-backup.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setBackupMsg('已导出配置 JSON');
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const res = importThemeConfigJson(text);
    if (!res.ok) {
      setBackupMsg(res.error);
      return;
    }
    onChange(res.settings);
    setBackupMsg('配置已导入生效');
  };

  const patch = (field: SettingField, raw: unknown) => {
    onChange(applySettingChange(settings, field, raw));
  };

  const updateThemePref = (key: string, value: string | number | boolean) => {
    const cur = settings.themePrefs?.[runtime.id] || {};
    onChange({
      themePrefs: {
        ...(settings.themePrefs || {}),
        [runtime.id]: { ...cur, [key]: value },
      },
    });
  };

  const renderControl = (field: SettingField) => {
    const value = settings[field.key];

    if (field.kind === 'boolean') {
      const checked = Boolean(value);
      return (
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={field.label}
          class={`${prefix}-switch${checked ? ' is-on' : ''}`}
          onClick={() => patch(field, !checked)}
        >
          <span class={`${prefix}-switch-knob`} />
        </button>
      );
    }

    if (field.kind === 'select') {
      return (
        <select
          class={`${prefix}-select`}
          aria-label={field.label}
          value={String(value)}
          onChange={(e) => patch(field, (e.target as HTMLSelectElement).value)}
        >
          {(field.options || []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    }

    if (field.kind === 'range') {
      const num = Number(value) || 0;
      const defVal = Number(defaults[field.key]) || 0;
      const modified = num !== defVal;
      return (
        <span data-ld-setting-range="1">
          <input
            type="range"
            aria-label={field.label}
            min={field.min}
            max={field.max}
            step={field.step}
            value={num}
            onInput={(e) => patch(field, (e.target as HTMLInputElement).value)}
          />
          <button
            type="button"
            data-ld-setting-val-pill="1"
            data-modified={modified ? '1' : '0'}
            title={modified ? '点击恢复默认数值' : undefined}
            onClick={() => {
              if (modified) patch(field, defVal);
            }}
          >
            {num}
            {field.unit || ''}
          </button>
        </span>
      );
    }

    if (field.kind === 'color') {
      return (
        <input
          type="color"
          data-ld-setting-color="1"
          aria-label={field.label}
          value={String(value || '#e74c3c')}
          onInput={(e) => patch(field, (e.target as HTMLInputElement).value)}
        />
      );
    }

    if (field.kind === 'text') {
      const k = String(field.key);
      const val = k in textDrafts ? textDrafts[k] : String(value ?? '');
      return (
        <input
          type="text"
          data-ld-setting-text="1"
          aria-label={field.label}
          placeholder={field.placeholder}
          value={val}
          onInput={(e) =>
            setTextDrafts((prev) => ({ ...prev, [k]: (e.target as HTMLInputElement).value }))
          }
          onBlur={() => {
            if (k in textDrafts) {
              patch(field, textDrafts[k]);
              setTextDrafts((prev) => {
                const next = { ...prev };
                delete next[k];
                return next;
              });
            }
          }}
        />
      );
    }

    if (field.kind === 'tags') {
      const k = String(field.key);
      const list = Array.isArray(value) ? (value as string[]) : [];
      const draft = tagDrafts[k] || '';
      const addItem = () => {
        const clean = draft.trim();
        if (!clean) return;
        patch(field, [...list, clean]);
        setTagDrafts((prev) => ({ ...prev, [k]: '' }));
      };
      return (
        <div data-ld-setting-tags="1">
          <div data-ld-setting-tag-input="1">
            <input
              type="text"
              placeholder={field.placeholder || '输入后回车'}
              value={draft}
              onInput={(e) =>
                setTagDrafts((prev) => ({ ...prev, [k]: (e.target as HTMLInputElement).value }))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addItem();
                }
              }}
            />
            <button type="button" class={`${prefix}-btn`} onClick={addItem}>
              +
            </button>
          </div>
          {list.length > 0 && (
            <div data-ld-setting-tags-list="1">
              {list.map((item) => (
                <span key={item} data-ld-setting-tag="1">
                  {item}
                  <button
                    type="button"
                    aria-label={`移除 ${item}`}
                    onClick={() => patch(field, list.filter((x) => x !== item))}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (field.kind === 'number') {
      return (
        <span class={`${prefix}-number-wrap`}>
          <input
            class={`${prefix}-number`}
            type="number"
            aria-label={field.label}
            value={Number(value)}
            min={field.min}
            max={field.max}
            step={field.step}
            onChange={(e) => patch(field, (e.target as HTMLInputElement).value)}
          />
          {field.unit && <span class={`${prefix}-number-unit`}>{field.unit}</span>}
        </span>
      );
    }

    // categories
    const selected = new Set(Array.isArray(value) ? (value as number[]) : []);
    return (
      <div class={`${prefix}-cat-picker`}>
        {topLevelCategories.length === 0 && <span class={`${prefix}-hint`}>分类加载中…</span>}
        {topLevelCategories.map((cat) => {
          const on = selected.has(cat.id);
          return (
            <button
              key={cat.id}
              type="button"
              class={`${prefix}-chip-btn${on ? ' is-active' : ''}`}
              aria-pressed={on}
              onClick={() => {
                const next = new Set(selected);
                if (on) next.delete(cat.id);
                else next.add(cat.id);
                patch(field, [...next]);
              }}
            >
              {cat.name}
            </button>
          );
        })}
      </div>
    );
  };

  const renderThemeSettingRow = (def: LdThemeSettingDef) => {
    const curVal = settings.themePrefs?.[runtime.id]?.[def.key] ?? def.default;
    const modified = curVal !== def.default;
    return (
      <div key={def.key} class={`${prefix}-settings-row`}>
        <div class={`${prefix}-settings-label`}>
          <span>
            {def.label}
            {modified && <span class={`${prefix}-settings-dot`} aria-label="已修改" />}
          </span>
          {def.hint && <span class={`${prefix}-hint`}>{def.hint}</span>}
        </div>
        <div class={`${prefix}-settings-control`}>
          {def.kind === 'boolean' ? (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(curVal)}
              class={`${prefix}-switch${curVal ? ' is-on' : ''}`}
              onClick={() => updateThemePref(def.key, !curVal)}
            >
              <span class={`${prefix}-switch-knob`} />
            </button>
          ) : def.kind === 'select' ? (
            <select
              class={`${prefix}-select`}
              value={String(curVal)}
              onChange={(e) => updateThemePref(def.key, (e.target as HTMLSelectElement).value)}
            >
              {(def.options || []).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ) : def.kind === 'number' ? (
            <input
              class={`${prefix}-number`}
              type="number"
              value={Number(curVal)}
              min={def.min}
              max={def.max}
              step={def.step}
              onChange={(e) =>
                updateThemePref(def.key, Number((e.target as HTMLInputElement).value))
              }
            />
          ) : (
            <input
              type="text"
              data-ld-setting-text="1"
              value={String(curVal)}
              onChange={(e) => updateThemePref(def.key, (e.target as HTMLInputElement).value)}
            />
          )}
        </div>
      </div>
    );
  };

  const renderFieldRow = (field: SettingField) => {
    const stacked = field.kind === 'categories' || field.kind === 'tags';
    return (
      <div
        key={String(field.key)}
        class={`${prefix}-settings-row`}
        data-ld-setting-stacked={stacked ? '1' : undefined}
      >
        <div class={`${prefix}-settings-label`}>
          <span>
            {field.label}
            {isChanged(settings, defaults, field.key) && (
              <span class={`${prefix}-settings-dot`} aria-label="已修改" />
            )}
          </span>
          {field.hint && <span class={`${prefix}-hint`}>{field.hint}</span>}
        </div>
        <div class={`${prefix}-settings-control`}>{renderControl(field)}</div>
      </div>
    );
  };

  const activeGroupMeta = groups.find((g) => g.id === group) || groups[0];

  return (
    <div class={`${prefix}-modal-layer`} role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        class={`${prefix}-modal-card`}
        data-ld-settings-dialog="1"
        role="dialog"
        aria-modal="true"
        aria-label="偏好设置"
        data-ld-part="dialog-card"
        onClick={(e) => e.stopPropagation()}
      >
        <header class={`${prefix}-modal-head`}>
          <div data-ld-settings-head-left="1">
            <h2 class={`${prefix}-modal-title`}>偏好设置</h2>
            <span data-ld-settings-theme-pill="1">{runtime.displayName}</span>
          </div>
          <div data-ld-settings-head-right="1">
            <input
              type="search"
              data-ld-settings-search="1"
              placeholder="搜索设置项…"
              aria-label="搜索设置项"
              value={query}
              onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            />
            <button
              type="button"
              class={`${prefix}-icon-btn`}
              data-autofocus
              onClick={onClose}
              aria-label="关闭设置"
            >
              ✕
            </button>
          </div>
        </header>

        <div data-ld-settings-shell="1">
          <nav class={`${prefix}-settings-tabs`} data-ld-settings-nav="1" aria-label="设置分组">
            {groups.map((item) => {
              const modCount = changedCounts.get(item.id) || 0;
              const isActive = !normalizedQuery && group === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  class={`${prefix}-settings-tab${isActive ? ' is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    setQuery('');
                    setGroup(item.id);
                  }}
                >
                  <GroupIcon id={item.id} />
                  <span>{item.label}</span>
                  {modCount > 0 && <span data-ld-settings-nav-badge="1">{modCount}</span>}
                </button>
              );
            })}
          </nav>

          <div
            ref={bodyRef}
            class={`${prefix}-settings-body`}
            data-ld-settings-pane="1"
            data-ld-part="settings-group"
          >
            {normalizedQuery ? (
              <>
                <div data-ld-settings-pane-head="1">
                  <h3>搜索结果</h3>
                  <span>
                    匹配 {(filteredFields?.length || 0) + filteredThemeDefs.length} 项设置
                  </span>
                </div>
                {(filteredFields?.length || 0) + filteredThemeDefs.length === 0 ? (
                  <div data-ld-settings-empty="1">没有找到包含「{query}」的设置项</div>
                ) : (
                  <div data-ld-settings-card="1">
                    {filteredFields?.map(renderFieldRow)}
                    {filteredThemeDefs.map(renderThemeSettingRow)}
                  </div>
                )}
              </>
            ) : (
              <>
                <div data-ld-settings-pane-head="1">
                  <h3>{activeGroupMeta?.label}</h3>
                  {activeGroupMeta?.hint && <span>{activeGroupMeta.hint}</span>}
                </div>

                {group === 'theme' ? (
                  <div data-ld-settings-card="1">
                    {themeSettings.map(renderThemeSettingRow)}
                  </div>
                ) : (
                  <>
                    <div data-ld-settings-card="1">
                      {fieldsForGroup(group).map(renderFieldRow)}
                    </div>
                    {group === 'shortcuts' && settings.dynamicShortcutsEnabled && (
                      <div data-ld-shortcut-grid="1">
                        {SHORTCUT_ACTIONS.map((act) => {
                          const code = settings.shortcuts?.[act.id] || '未设置';
                          const isRec = recordingKey === act.id;
                          return (
                            <div key={act.id} data-ld-shortcut-row="1">
                              <span>{act.label}</span>
                              <button
                                type="button"
                                data-ld-shortcut-key="1"
                                data-recording={isRec ? '1' : '0'}
                                onClick={() => setRecordingKey(isRec ? null : act.id)}
                              >
                                {isRec ? '请按键…' : code}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>

        <footer class={`${prefix}-modal-foot`} data-ld-settings-foot="1">
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = (e.target as HTMLInputElement).files?.[0];
              void handleImportFile(file);
              (e.target as HTMLInputElement).value = '';
            }}
          />
          <div data-ld-settings-foot-left="1">
            <button type="button" class={`${prefix}-btn`} onClick={handleExport}>
              导出配置
            </button>
            <button type="button" class={`${prefix}-btn`} onClick={() => importRef.current?.click()}>
              导入配置
            </button>
            <button type="button" class={`${prefix}-btn`} onClick={onReset} title="保留黑名单、备注与关键词">
              恢复默认
            </button>
            {backupMsg && <span class={`${prefix}-hint`}>{backupMsg}</span>}
          </div>
          <div data-ld-settings-foot-right="1">
            <button type="button" class={`${prefix}-btn`} onClick={onDisable}>
              切回原版
            </button>
            <button type="button" class={`${prefix}-btn ${prefix}-btn-primary`} onClick={onClose}>
              完成
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
