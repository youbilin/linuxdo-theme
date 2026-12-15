import { isCloudflareChallengeDocument } from '../../../shared/bootstrap/prepaint';
import { isExcludedPath, isSupportedThemeRoute } from '../../../shared/router/routes';
import { mountFeatureHost, type FeatureHostHandle } from '../../../shared/features/host';
import { NATIVE_DOM_ADAPTER } from '../../../shared/runtime/dom-adapter';
import {
  configureStorageBackend,
  DEFAULT_SETTINGS,
  normalizeSettingsObject,
} from '../../../shared/services/storage';
import type { LdSettings } from '../../../shared/types/discourse';
import {
  DEFAULT_HOST_FUSION,
  EXTENSION_CONFIG_KEY,
  type ExtensionConfig,
  type ExtensionMessage,
  type ExtensionThemeId,
} from '../types';
import { matchesShortcut } from '../hosts/shortcut';

// Signal theme chunks that they are managed by the MV3 extension runtime,
// NOT standalone userscripts (so they export `mountTheme` without auto-booting).
(globalThis as { __LD_EXTENSION_MODE__?: boolean }).__LD_EXTENSION_MODE__ = true;

interface LazyThemeModule {
  mountTheme: (host: HTMLElement, opts?: { onDisable?: () => void }) => () => void;
}

const HOST_ID = 'ld-ext-theme-host';
const HIDE_STYLE_ID = 'ld-ext-native-hide';
const BOSS_MASK_ID = 'ld-ext-boss-mask';

let currentConfig: ExtensionConfig = {
  activeTheme: 'native',
  settings: normalizeSettingsObject(DEFAULT_SETTINGS),
  hostFusion: { ...DEFAULT_HOST_FUSION },
  revision: 0,
};
let bossMaskActive = false;

function setBossMask(show: boolean): void {
  bossMaskActive = show;
  const existing = document.getElementById(BOSS_MASK_ID);
  if (!show) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const mask = document.createElement('div');
  mask.id = BOSS_MASK_ID;
  mask.setAttribute('data-ld-boss-mask', '1');
  mask.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:#ffffff;color:#1f2328;' +
    'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;';
  mask.innerHTML =
    '<div style="max-width:420px;text-align:center;opacity:0.72">' +
    '<div style="font-size:15px;font-weight:600;margin-bottom:6px">Workspace Ready</div>' +
    '<div style="font-size:12.5px;color:#59636e">Press ' +
    (currentConfig.hostFusion.bossKeyShortcut || 'Alt+B') +
    ' to resume.</div>' +
    '</div>';
  mask.addEventListener('dblclick', () => setBossMask(false));
  (document.body || document.documentElement).appendChild(mask);
}

function handleBossTrigger(forceShow = false): void {
  const cfg = currentConfig.hostFusion || DEFAULT_HOST_FUSION;
  if (cfg.bossKeyMode === 'redirect' && cfg.bossKeyUrl) {
    location.assign(cfg.bossKeyUrl);
    return;
  }
  setBossMask(forceShow ? true : !bossMaskActive);
}
let activeThemeId: ExtensionThemeId = 'native';
let unmountThemeFn: (() => void) | null = null;
let nativeFeatureHost: FeatureHostHandle | null = null;
const memoryMirror = new Map<string, unknown>();

function installStorageBridge(): void {
  configureStorageBackend({
    get<T>(key: string, fallback: T): T {
      if (key.endsWith('_settings_v1')) {
        return currentConfig.settings as unknown as T;
      }
      if (memoryMirror.has(key)) return memoryMirror.get(key) as T;
      try {
        const raw = localStorage.getItem(key);
        if (raw) return JSON.parse(raw) as T;
      } catch {
        /* ignore */
      }
      return fallback;
    },
    set<T>(key: string, value: T): void {
      memoryMirror.set(key, value);
      if (key.endsWith('_settings_v1') && value && typeof value === 'object') {
        const nextSettings = value as unknown as LdSettings;
        currentConfig = { ...currentConfig, settings: nextSettings };
        void chrome.runtime
          .sendMessage({ type: 'LD_PATCH_SETTINGS', patch: nextSettings } satisfies ExtensionMessage)
          .catch(() => {});
        return;
      }
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* ignore */
      }
    },
  });
}

function setNativeShellHidden(hidden: boolean): void {
  const existing = document.getElementById(HIDE_STYLE_ID);
  if (!hidden) {
    existing?.remove();
    return;
  }
  if (existing) return;
  const style = document.createElement('style');
  style.id = HIDE_STYLE_ID;
  style.textContent =
    'body>section#main,body>#d-splash,body>.d-modal,body>#discourse-modal{display:none!important}';
  (document.head || document.documentElement).appendChild(style);
}

function teardownCurrent(): void {
  if (unmountThemeFn) {
    try {
      unmountThemeFn();
    } catch (err) {
      console.error('[ld-ext] unmount theme failed', err);
    }
    unmountThemeFn = null;
  }
  document.getElementById(HOST_ID)?.remove();
  setNativeShellHidden(false);
  if (nativeFeatureHost) {
    nativeFeatureHost.dispose();
    nativeFeatureHost = null;
  }
}

async function applyConfig(next: ExtensionConfig): Promise<void> {
  if (isExcludedPath(location.pathname) || isCloudflareChallengeDocument()) {
    teardownCurrent();
    return;
  }

  const themeChanged = next.activeTheme !== activeThemeId;
  currentConfig = next;

  // Same theme active: reconcile settings in-place!
  if (!themeChanged) {
    if (activeThemeId === 'native' && nativeFeatureHost) {
      nativeFeatureHost.reconcile(next.settings);
      return;
    }
    // For Preact themes, if settings came from the extension panel, re-mount or sync cleanly.
    if (activeThemeId !== 'native' && unmountThemeFn) {
      // Re-mount cleanly so Preact useSettings picks up the latest mirrored settings without leak.
      await mountActiveTheme(activeThemeId);
    }
    return;
  }

  await mountActiveTheme(next.activeTheme);
}

async function mountActiveTheme(themeId: ExtensionThemeId): Promise<void> {
  teardownCurrent();
  activeThemeId = themeId;

  if (!document.body) return;

  if (themeId === 'native' || !isSupportedThemeRoute(location.pathname)) {
    nativeFeatureHost = mountFeatureHost({
      root: document.body,
      initialSettings: currentConfig.settings,
      adapter: NATIVE_DOM_ADAPTER,
      callbacks: {
        onUpdateSettings: (patch) => {
          void chrome.runtime
            .sendMessage({ type: 'LD_PATCH_SETTINGS', patch } satisfies ExtensionMessage)
            .catch(() => {});
        },
      },
    });
    return;
  }

  setNativeShellHidden(true);
  const host = document.createElement('div');
  host.id = HOST_ID;
  document.body.appendChild(host);

  try {
    const chunkUrl = chrome.runtime.getURL(`themes/${themeId}.js`);
    const mod = (await import(chunkUrl)) as LazyThemeModule;
    if (activeThemeId !== themeId) {
      host.remove();
      return;
    }
    if (typeof mod.mountTheme !== 'function') {
      throw new Error(`Theme chunk ${themeId} missing mountTheme export`);
    }
    unmountThemeFn = mod.mountTheme(host, {
      onDisable: () => {
        void chrome.runtime
          .sendMessage({ type: 'LD_SET_THEME', themeId: 'native' } satisfies ExtensionMessage)
          .catch(() => {});
      },
    });
  } catch (err) {
    console.error(`[ld-ext] failed to load theme "${themeId}"`, err);
    teardownCurrent();
    activeThemeId = 'native';
  }
}

async function boot(): Promise<void> {
  if (window.top !== window.self) return;
  if (isExcludedPath(location.pathname)) return;
  installStorageBridge();

  try {
    const data = await chrome.storage.local.get(EXTENSION_CONFIG_KEY);
    const saved = data?.[EXTENSION_CONFIG_KEY] as Partial<ExtensionConfig> | undefined;
    if (saved && typeof saved === 'object') {
      currentConfig = {
        activeTheme: (saved.activeTheme as ExtensionThemeId) || 'native',
        settings: normalizeSettingsObject(saved.settings || {}),
        hostFusion: { ...DEFAULT_HOST_FUSION, ...(saved.hostFusion || {}) },
        revision: Number(saved.revision) || 1,
      };
    }
  } catch {
    /* default config */
  }

  const runMount = () => {
    void mountActiveTheme(currentConfig.activeTheme);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runMount, { once: true });
  } else {
    runMount();
  }

  // Global Boss Key + optional auto-hide on window blur
  window.addEventListener(
    'keydown',
    (e) => {
      if (matchesShortcut(e, currentConfig.hostFusion?.bossKeyShortcut || 'Alt+B')) {
        e.preventDefault();
        e.stopPropagation();
        handleBossTrigger(false);
      }
    },
    true
  );

  window.addEventListener('blur', () => {
    if (currentConfig.hostFusion?.hideOnBlur && !bossMaskActive) {
      handleBossTrigger(true);
    }
  });

  chrome.runtime.onMessage.addListener((msg: ExtensionMessage) => {
    if (!msg) return;
    if (msg.type === 'LD_BOSS_TRIGGER') {
      handleBossTrigger(true);
      return;
    }
    if (msg.type === 'LD_CONFIG_UPDATED' && msg.config) {
      void applyConfig({
        ...msg.config,
        hostFusion: { ...DEFAULT_HOST_FUSION, ...(msg.config.hostFusion || {}) },
      });
    }
  });
}

void boot();
