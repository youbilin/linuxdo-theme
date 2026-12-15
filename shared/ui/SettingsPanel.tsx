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
  const defaults = getDefaultSettings();
  const panelRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: '[data-autofocus]' });
  const importRef = useRef<HTMLInputElement>(null);

  const [group, setGroup] = useState<SettingGroupId>('appearance');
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

  const groups = useMemo(() => {
    if (themeSettings.length === 0) return SETTING_GROUPS;
    return [
      ...SETTING_GROUPS,
      { id: 'theme' as SettingGroupId, label: '本主题', hint: `${runtime.displayName} 专属选项` },
    ];
  }, [themeSettings.length, runtime.displayName]);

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
          <span class={`${prefix}-number-unit`}>
            {num}
            {field.unit || ''}
          </span>
        </span>
      );
    }

    if (field.kind === 'color') {
      return (
        <input
          type="color"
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

  return (
    <div class={`${prefix}-modal-layer`} role="presentation" onClick={onClose}>
      <div
        ref={panelRef}
        class={`${prefix}-modal-card`}
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        data-ld-part="dialog-card"
        onClick={(e) => e.stopPropagation()}
      >
        <header class={`${prefix}-modal-head`}>
          <h2 class={`${prefix}-modal-title`}>设置 · {runtime.displayName}</h2>
          <button
            type="button"
            class={`${prefix}-icon-btn`}
            data-autofocus
            onClick={onClose}
            aria-label="关闭设置"
          >
            ✕
          </button>
        </header>

        <nav class={`${prefix}-settings-tabs`} aria-label="设置分组">
          {groups.map((item) => (
            <button
              key={item.id}
              type="button"
              class={`${prefix}-settings-tab${group === item.id ? ' is-active' : ''}`}
              aria-current={group === item.id ? 'page' : undefined}
              onClick={() => setGroup(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div class={`${prefix}-settings-body`} data-ld-part="settings-group">
          {group === 'theme' ? (
            themeSettings.map((def) => {
              const curVal = settings.themePrefs?.[runtime.id]?.[def.key] ?? def.default;
              return (
                <div key={def.key} class={`${prefix}-settings-row`}>
                  <div class={`${prefix}-settings-label`}>
                    <span>{def.label}</span>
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
            })
          ) : (
            <>
              {fieldsForGroup(group).map((field) => (
                <div key={String(field.key)} class={`${prefix}-settings-row`}>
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
              ))}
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
                          {isRec ? '请按键 (Esc取消)' : code}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <footer class={`${prefix}-modal-foot`}>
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
          {backupMsg && (
            <span class={`${prefix}-hint`} style={{ marginRight: 'auto' }}>
              {backupMsg}
            </span>
          )}
          <button type="button" class={`${prefix}-btn`} onClick={handleExport}>
            导出配置
          </button>
          <button type="button" class={`${prefix}-btn`} onClick={() => importRef.current?.click()}>
            导入配置
          </button>
          <button type="button" class={`${prefix}-btn`} onClick={onReset} title="保留黑名单、备注与关键词">
            恢复默认
          </button>
          <button type="button" class={`${prefix}-btn`} onClick={onDisable}>
            切回原版界面
          </button>
          <button type="button" class={`${prefix}-btn ${prefix}-btn-primary`} onClick={onClose}>
            完成
          </button>
        </footer>
      </div>
    </div>
  );
}
