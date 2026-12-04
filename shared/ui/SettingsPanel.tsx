import { useMemo, useRef, useState } from 'preact/hooks';
import type { LdCategory, LdSettings } from '../types/discourse';
import { getThemeRuntime } from '../theme/runtime';
import { useFocusTrap } from '../hooks/useFocusTrap';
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

/**
 * Data-driven settings panel.
 *
 * Every control is generated from `settings/schema.ts`, so a theme gets a
 * complete panel for all 17 settings without hand-writing markup and without
 * drifting from the storage model when a field is added.
 */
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
  const defaults = getDefaultSettings();
  const panelRef = useFocusTrap<HTMLDivElement>(true, { initialFocus: '[data-autofocus]' });
  const importRef = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState<SettingGroupId>('appearance');
  const [backupMsg, setBackupMsg] = useState('');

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

  const topLevelCategories = useMemo(
    () => categories.filter((c) => c.parent_category_id === null).slice(0, 24),
    [categories]
  );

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
          <h2 class={`${prefix}-modal-title`}>设置</h2>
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
          {SETTING_GROUPS.map((item) => (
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
          <button type="button" class={`${prefix}-btn`} onClick={onReset}>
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
