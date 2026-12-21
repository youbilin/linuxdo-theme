import {
  buildNativeShellHideCss,
  DISCOURSE_NATIVE_SHELL_SELECTORS,
  handleCfVerifyBypassTab,
  installCfChallengeBridge,
  isCfVerifyBypassTab,
  isCloudflareChallengeDocument,
  neutralizeNativeReaderMode,
} from '../../../shared/bootstrap/prepaint';
import {
  clearCfChallenge,
  configureCfCooldownClearer,
  configureCfVerifyOpener,
} from '../../../shared/services/http';
import { configureBgSleep } from '../../../shared/utils/bg-timer';
import { isExcludedPath, isSupportedThemeRoute } from '../../../shared/router/routes';
import { mountFeatureHost, type FeatureHostHandle } from '../../../shared/features/host';
import { mountNativeAutoReader } from '../../../shared/features/native-autoread';
import { NATIVE_DOM_ADAPTER } from '../../../shared/runtime/dom-adapter';
import {
  configureStorageBackend,
  DEFAULT_SETTINGS,
  normalizeSettingsObject,
  notifyExternalSettings,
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
import { renderBossMaskContent } from './boss-mask';

// Signal theme chunks that they are managed by the MV3 extension runtime,
// NOT standalone userscripts (so they export `mountTheme` without auto-booting).
(globalThis as { __LD_EXTENSION_MODE__?: boolean }).__LD_EXTENSION_MODE__ = true;

interface LazyThemeModule {
  mountTheme: (host: HTMLElement, opts?: { onDisable?: () => void }) => () => void;
}

const HOST_ID = 'ld-ext-theme-host';
const HIDE_STYLE_ID = 'ld-ext-native-hide';
const PREPAINT_STYLE_ID = 'ld-ext-zero-fouc';
const BOSS_MASK_ID = 'ld-ext-boss-mask';
const THEME_HINT_KEY = '__ld_ext_theme_hint__';
const COLOR_HINT_KEY = '__ld_ext_color_hint__';

function saveThemeHint(themeId: ExtensionThemeId, colorMode?: string): void {
  try {
    localStorage.setItem(THEME_HINT_KEY, themeId);
    if (colorMode) localStorage.setItem(COLOR_HINT_KEY, colorMode);
  } catch {
    /* ignore */
  }
}

function readThemeHint(): { theme: string; color: string } {
  try {
    return {
      theme: localStorage.getItem(THEME_HINT_KEY) || 'native',
      color: localStorage.getItem(COLOR_HINT_KEY) || 'auto',
    };
  } catch {
    return { theme: 'native', color: 'auto' };
  }
}

let prepaintCfObserver: MutationObserver | null = null;

function removePrepaintShield(): void {
  if (prepaintCfObserver) {
    prepaintCfObserver.disconnect();
    prepaintCfObserver = null;
  }
  document.getElementById(PREPAINT_STYLE_ID)?.remove();
}

/**
 * Synchronous 0ms Zero-FOUC Prepaint Shield at `document_start`.
 * Prevents the native LINUX DO UI from flashing visibly before the disguise
 * theme chunk finishes loading. Automatically releases within 0ms on Cloudflare
 * challenge pages or `?ld_cf_verify=1` tabs so verification is never blocked.
 */
function applySyncPrepaintShield(): void {
  if (window.top !== window.self) return;
  if (isCfVerifyBypassTab() || isCloudflareChallengeDocument()) return;
  if (isExcludedPath(location.pathname) || !isSupportedThemeRoute(location.pathname)) return;
  const hint = readThemeHint();
  if (!hint.theme || hint.theme === 'native') return;

  const isDark =
    hint.color === 'dark' ||
    (hint.color !== 'light' &&
      (hint.theme === 'terminal' ||
        Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)));
  const bg = isDark ? '#141518' : '#ffffff';

  if (!document.getElementById(PREPAINT_STYLE_ID)) {
    const style = document.createElement('style');
    style.id = PREPAINT_STYLE_ID;
    style.textContent =
      `html,body{background:${bg}!important}` +
      `${DISCOURSE_NATIVE_SHELL_SELECTORS.join(',')}{visibility:hidden!important;opacity:0!important}`;
    (document.head || document.documentElement).appendChild(style);
  }

  // Release immediately the microsecond Cloudflare challenge markers parse
  if (!prepaintCfObserver && document.documentElement) {
    prepaintCfObserver = new MutationObserver(() => {
      if (isCloudflareChallengeDocument()) {
        removePrepaintShield();
      }
    });
    prepaintCfObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  // Failsafe: if Cloudflare challenge appears or boot stalls, always release shield
  window.setTimeout(() => {
    if (isCloudflareChallengeDocument() || !document.getElementById(HOST_ID)) {
      removePrepaintShield();
    }
  }, 4500);
}

// Execute synchronously at document_start BEFORE any async storage read!
applySyncPrepaintShield();

let currentConfig: ExtensionConfig = {
  activeTheme: 'native',
  settings: normalizeSettingsObject(DEFAULT_SETTINGS),
  hostFusion: { ...DEFAULT_HOST_FUSION },
  revision: 0,
};
let bossMaskActive = false;

function renderBossMaskNode(mask: HTMLElement): void {
  const isDark =
    currentConfig.settings?.theme === 'dark' ||
    (currentConfig.settings?.theme !== 'light' &&
      (activeThemeId === 'terminal' ||
        Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)));
  renderBossMaskContent(mask, {
    style: currentConfig.hostFusion.bossMaskStyle || 'auto',
    activeTheme: activeThemeId,
    isDark,
  });
}

function setBossMask(show: boolean): void {
  bossMaskActive = show;
  const existing = document.getElementById(BOSS_MASK_ID);
  if (!show) {
    existing?.remove();
    return;
  }
  if (existing) {
    renderBossMaskNode(existing);
    return;
  }
  const mask = document.createElement('div');
  mask.id = BOSS_MASK_ID;
  mask.setAttribute('data-ld-boss-mask', '1');
  renderBossMaskNode(mask);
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
let unmountNativeAutoRead: (() => void) | null = null;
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
  neutralizeNativeReaderMode();
  if (existing) return;
  const style = document.createElement('style');
  style.id = HIDE_STYLE_ID;
  style.textContent = buildNativeShellHideCss();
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
  if (unmountNativeAutoRead) {
    unmountNativeAutoRead();
    unmountNativeAutoRead = null;
  }
}

async function applyConfig(next: ExtensionConfig): Promise<void> {
  if (isExcludedPath(location.pathname) || isCloudflareChallengeDocument()) {
    teardownCurrent();
    return;
  }

  const themeChanged = next.activeTheme !== activeThemeId;
  currentConfig = next;

  // Same theme active: reconcile settings in-place with ZERO remount!
  if (!themeChanged) {
    saveThemeHint(next.activeTheme, next.settings?.theme);
    if (bossMaskActive) {
      const existingMask = document.getElementById(BOSS_MASK_ID);
      if (existingMask) renderBossMaskNode(existingMask);
    }
    if (activeThemeId === 'native' && nativeFeatureHost) {
      nativeFeatureHost.reconcile(next.settings);
      return;
    }
    if (activeThemeId !== 'native' && unmountThemeFn) {
      notifyExternalSettings(next.settings);
    }
    return;
  }

  await mountActiveTheme(next.activeTheme);
}

async function mountActiveTheme(themeId: ExtensionThemeId): Promise<void> {
  teardownCurrent();
  activeThemeId = themeId;
  saveThemeHint(themeId, currentConfig.settings?.theme);

  if (isCloudflareChallengeDocument()) {
    removePrepaintShield();
    return;
  }

  if (!document.body) return;

  if (themeId === 'native' || !isSupportedThemeRoute(location.pathname)) {
    removePrepaintShield();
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
    unmountNativeAutoRead = mountNativeAutoReader();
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
    removePrepaintShield();
  } catch (err) {
    console.error(`[ld-ext] failed to load theme "${themeId}"`, err);
    removePrepaintShield();
    teardownCurrent();
    activeThemeId = 'native';
  }
}

async function boot(): Promise<void> {
  if (window.top !== window.self) return;

  // Register first-party tab fetch relay BEFORE early-returning on `?ld_cf_verify=1`
  // so both active forum tabs and newly verified tabs can answer `LD_CHECK_SESSION`
  // or SW CF-fallback requests with native browser cookies & TLS fingerprint.
  chrome.runtime.onMessage.addListener((msg: ExtensionMessage, _sender, sendResponse) => {
    if (!msg || msg.type !== 'LD_TAB_FETCH') return false;
    if (isCloudflareChallengeDocument()) {
      sendResponse({ ok: false, status: 403, cfPaused: true, error: '当前标签页仍在 Cloudflare 验证中' });
      return false;
    }
    const ctrl = new AbortController();
    const timeoutMs = Math.max(2_000, Math.min(30_000, Number(msg.timeoutMs) || 12_000));
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    void fetch(msg.path, {
      method: msg.method || 'GET',
      credentials: 'same-origin',
      headers: msg.headers,
      body: msg.method && msg.method !== 'GET' ? msg.body : undefined,
      signal: ctrl.signal,
    })
      .then(async (res) => {
        const text = res.status === 204 ? '' : await res.text();
        const headerLines: string[] = [];
        res.headers.forEach((v, k) => headerLines.push(`${k}: ${v}`));
        sendResponse({
          ok: true,
          status: res.status,
          text,
          headers: headerLines.join('\n'),
          finalUrl: res.url,
        });
      })
      .catch((err) => {
        sendResponse({
          ok: false,
          status: 0,
          error: err instanceof Error ? err.message : '标签页请求失败',
        });
      })
      .finally(() => window.clearTimeout(timer));
    return true;
  });

  // Dedicated native Cloudflare verification tab (`?ld_cf_verify=1`): never mount
  // custom theme UI or prepaint hiding; once genuine Discourse loads, notify the
  // MV3 Service Worker + opener tab to resume immediately.
  if (isCfVerifyBypassTab()) {
    removePrepaintShield();
    const autoClose = (() => {
      try {
        return new URLSearchParams(location.search).get('ld_auto_close') === '1';
      } catch {
        return false;
      }
    })();
    const runVerifyDone = () => {
      handleCfVerifyBypassTab({
        onVerified: () => {
          void chrome.runtime
            .sendMessage({
              type: 'LD_CF_VERIFIED',
              origin: location.origin,
              autoClose,
            } satisfies ExtensionMessage)
            .catch(() => {});
        },
      });
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', runVerifyDone, { once: true });
    } else {
      runVerifyDone();
    }
    return;
  }

  if (isExcludedPath(location.pathname)) return;
  installStorageBridge();

  configureBgSleep(async (ms) => {
    await chrome.runtime.sendMessage({ type: 'LD_BG_SLEEP', ms } satisfies ExtensionMessage);
  });

  configureCfVerifyOpener((verifyUrl, origin, opts) => {
    void chrome.runtime
      .sendMessage({
        type: 'LD_OPEN_CF_VERIFY',
        origin: origin || location.origin,
        url: verifyUrl,
        active: opts?.active,
        autoClose: opts?.autoClose,
      } satisfies ExtensionMessage)
      .catch(() => {});
  });
  configureCfCooldownClearer((origin) => {
    void chrome.runtime
      .sendMessage({
        type: 'LD_CLEAR_CF_COOLDOWN',
        origin: origin || location.origin,
      } satisfies ExtensionMessage)
      .catch(() => {});
  });
  installCfChallengeBridge({
    modalId: 'ld-ext-cf-modal',
    onOpenVerify: (verifyUrl) => {
      void chrome.runtime
        .sendMessage({
          type: 'LD_OPEN_CF_VERIFY',
          origin: location.origin,
          url: verifyUrl,
        } satisfies ExtensionMessage)
        .catch(() => {});
    },
  });
  window.addEventListener('ld:cf-blocked', (ev) => {
    const sourceUrl = (ev as CustomEvent<{ sourceUrl?: string }>).detail?.sourceUrl;
    void chrome.runtime
      .sendMessage({
        type: 'LD_CF_BLOCKED_HINT',
        origin: location.origin,
        sourceUrl,
      } satisfies ExtensionMessage)
      .catch(() => {});
  });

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

  // Safety net on `document` capture phase (runs AFTER theme `window` capture listeners
  // and BEFORE Discourse's `document` bubble listener): prevents hidden Ember
  // `discourse/reader-mode` from toggling `body.reader-mode` while a custom theme is active.
  document.addEventListener(
    'keydown',
    (e) => {
      if (activeThemeId === 'native' || e.defaultPrevented) return;
      if (e.ctrlKey && e.altKey && (e.code === 'KeyR' || e.key.toLowerCase() === 'r' || e.key === '®')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        neutralizeNativeReaderMode();
      }
    },
    true
  );

  window.addEventListener('blur', () => {
    if (currentConfig.hostFusion?.hideOnBlur && !bossMaskActive) {
      handleBossTrigger(true);
    }
  });

  chrome.runtime.onMessage.addListener((msg: ExtensionMessage, _sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === 'LD_TOGGLE_AUTOREAD') {
      window.dispatchEvent(
        new CustomEvent('ld:toggle-autoread', { detail: { open: msg.open, mode: msg.mode } })
      );
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === 'LD_BOSS_TRIGGER') {
      handleBossTrigger(true);
      return false;
    }
    if (msg.type === 'LD_CF_CLEARED') {
      clearCfChallenge({ forceNotify: true });
      window.dispatchEvent(new CustomEvent('ld:ext-cf-cleared', { detail: { origin: msg.origin } }));
      return false;
    }
    if (msg.type === 'LD_CONFIG_UPDATED' && msg.config) {
      void applyConfig({
        ...msg.config,
        hostFusion: { ...DEFAULT_HOST_FUSION, ...(msg.config.hostFusion || {}) },
      });
    }
    return false;
  });
}

void boot();
