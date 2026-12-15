/* ==========================================================================
   Dynamic Configurable Keyboard Shortcuts (from urzeye/linuxdo-moyu)
   - Automatically suppressed inside inputs, textareas, selects, contenteditable.
   - Configurable key codes via `settings.shortcuts` (`KeyQ`, `KeyW`, `KeyE`,
     `KeyR`, `KeyS`, `KeyH`, etc.).
   ========================================================================== */

import type { LdSettings } from '../types/discourse';
import type { FeatureModule } from './types';

export interface ShortcutActionMeta {
  id: string;
  label: string;
  settingKey?: keyof LdSettings;
}

export const SHORTCUT_ACTIONS: ShortcutActionMeta[] = [
  { id: 'hideAvatars', label: '隐藏/显示头像', settingKey: 'hideAvatars' },
  { id: 'hideEmoji', label: '隐藏/显示表情', settingKey: 'hideEmoji' },
  { id: 'hidePostImages', label: '隐藏/显示楼内图片', settingKey: 'hidePostImages' },
  { id: 'onlyOP', label: '切换只看楼主', settingKey: 'onlyOP' },
  { id: 'hideSidebar', label: '隐藏/显示侧边栏', settingKey: 'hideSidebar' },
  { id: 'settingsPanel', label: '打开/关闭设置面板' },
];

export function isTypingElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"], .d-editor-input'));
}

export const shortcutsFeature: FeatureModule = {
  id: 'shortcuts',
  signature(settings) {
    if (!settings.dynamicShortcutsEnabled) return null;
    return JSON.stringify(settings.shortcuts || {});
  },
  mount(ctx) {
    const { scope, getSettings, callbacks } = ctx;

    scope.on(document, 'keydown', (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingElement(e.target)) return;

      const settings = getSettings();
      const map = settings.shortcuts || {};
      const code = e.code;
      if (!code) return;

      for (const action of SHORTCUT_ACTIONS) {
        if (map[action.id] !== code) continue;
        e.preventDefault();
        if (action.id === 'settingsPanel') {
          callbacks.onOpenSettings?.();
          return;
        }
        if (action.settingKey) {
          const prev = Boolean(settings[action.settingKey]);
          callbacks.onUpdateSettings?.({ [action.settingKey]: !prev } as Partial<LdSettings>);
          callbacks.onToast?.(`${action.label}：${!prev ? '已开启' : '已关闭'}`);
          return;
        }
      }
    });
  },
};
