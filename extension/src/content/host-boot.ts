/* ==========================================================================
   Lightweight Real-Site Host Boot Script
   - Runs dormant across GitHub, Feishu Docs/Chat (*.feishu.cn, *.larkoffice.com),
     Tencent Docs (docs.qq.com, doc.weixin.qq.com), DingTalk (im.dingtalk.com),
     and Enterprise Mail (exmail.qq.com, wx.mail.qq.com, mail.qq.com).
   - ZERO Preact or UI chunk loaded until the user clicks the subtle native
     entry or presses Alt+M.
   - Instant 0ms Boss Key (Alt+B / Esc / window blur / clicking any real host
     nav or colleague chat) restores 100% of the real page with zero residue.
   ========================================================================== */

import {
  configureStorageBackend,
  DEFAULT_SETTINGS,
  normalizeSettingsObject,
  notifyExternalSettings,
} from '../../../shared/services/storage';
import {
  clearCfChallenge,
  configureCfCooldownClearer,
  configureCfVerifyOpener,
  configureHttpTransport,
  notifyCfChallenge,
} from '../../../shared/services/http';
import { configureBgSleep } from '../../../shared/utils/bg-timer';
import type { LdSettings } from '../../../shared/types/discourse';
import {
  DEFAULT_HOST_FUSION,
  EXTENSION_CONFIG_KEY,
  type ExtensionConfig,
  type ExtensionMessage,
  type HostRelayTopic,
  type ProxyFetchResponse,
} from '../types';
import { isEditableTarget, matchesShortcut } from '../hosts/shortcut';
import type { HostSiteAdapter, LazyHostModule } from '../hosts/types';
import { createGitHubAdapter } from '../hosts/github/adapter';
import { createFeishuChatAdapter, createDingTalkChatAdapter } from '../hosts/chat/adapter';
import { createFeishuDocsAdapter } from '../hosts/feishu/adapter';
import { createTencentDocsAdapter } from '../hosts/tencent/adapter';
import { createEnterpriseMailAdapter } from '../hosts/mail/adapter';

// Order matters: Feishu Chat (/next/messenger) must match before Feishu Docs!
const HOST_ADAPTERS: readonly HostSiteAdapter[] = [
  createGitHubAdapter(),
  createFeishuChatAdapter(),
  createFeishuDocsAdapter(),
  createTencentDocsAdapter(),
  createDingTalkChatAdapter(),
  createEnterpriseMailAdapter(),
];

const HOST_LABELS: Record<string, string> = {
  github: 'GitHub',
  'feishu-chat': '飞书网页聊天',
  'feishu-docs': '飞书云文档 / 知识库',
  'tencent-docs': '腾讯文档 / 企微微文档',
  'dingtalk-chat': '钉钉网页版',
  'enterprise-mail': '腾讯企业邮箱',
};

const OWN_TRIGGER_SELECTOR =
  '[data-ld-gh-nav-tab="1"], [data-ld-feishu-doc-nav="1"], [data-ld-tencent-nav="1"], [data-ld-chat-host-entry="1"], [data-ld-mail-folder-entry="1"]';

let currentConfig: ExtensionConfig = {
  activeTheme: 'native',
  settings: normalizeSettingsObject(DEFAULT_SETTINGS),
  hostFusion: { ...DEFAULT_HOST_FUSION },
  revision: 0,
};

let activeAdapter: HostSiteAdapter | null = null;
let mounted = false;
let loadingChunk = false;
let unmountHostFn: (() => void) | null = null;
let lastHref = '';
const memoryMirror = new Map<string, unknown>();

function resolveAdapter(): HostSiteAdapter | null {
  return HOST_ADAPTERS.find((a) => a.matches(location)) || null;
}

function installBridges(): void {
  // Strictly zero writes to company workplace localStorage:
  // settings live in extension storage, ephemeral caches stay in RAM only.
  configureStorageBackend({
    get<T>(key: string, fallback: T): T {
      if (key.endsWith('_settings_v1')) {
        return currentConfig.settings as unknown as T;
      }
      if (memoryMirror.has(key)) return memoryMirror.get(key) as T;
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
      }
    },
  });

  const apiOrigin = currentConfig.hostFusion.apiOrigin || 'https://linux.do';

  configureBgSleep(async (ms) => {
    await chrome.runtime.sendMessage({ type: 'LD_BG_SLEEP', ms } satisfies ExtensionMessage);
  });

  configureCfVerifyOpener((verifyUrl, origin, opts) => {
    void chrome.runtime
      .sendMessage({
        type: 'LD_OPEN_CF_VERIFY',
        origin: origin || apiOrigin,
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
        origin: origin || apiOrigin,
      } satisfies ExtensionMessage)
      .catch(() => {});
  });

  configureHttpTransport(
    async (req) => {
      const res = (await chrome.runtime.sendMessage({
        type: 'LD_PROXY_FETCH',
        url: req.url,
        method: req.method,
        headers: req.headers,
        body: req.body,
        timeoutMs: req.timeoutMs,
      } satisfies ExtensionMessage)) as ProxyFetchResponse | undefined;

      if (!res || !res.ok) {
        if (res?.cfPaused) {
          notifyCfChallenge(req.url, true);
        }
        throw new Error(res?.error || '跨站代理不可用');
      }
      return {
        status: res.status,
        text: res.text,
        headers: res.headers,
        finalUrl: res.finalUrl,
      };
    },
    apiOrigin
  );
}

function syncTrigger(): void {
  const nextAdapter = resolveAdapter();
  if (nextAdapter !== activeAdapter) {
    if (mounted) deactivate();
    activeAdapter = nextAdapter;
  }
  if (!activeAdapter) return;
  const enabled = activeAdapter.isEnabled(currentConfig.hostFusion);
  activeAdapter.syncNavTrigger({
    enabled,
    showNavTab: currentConfig.hostFusion.showHostNavEntry,
    active: mounted,
    config: currentConfig.hostFusion,
    onToggle: () => {
      if (mounted) deactivate();
      else void activate();
    },
  });
}

function deactivate(): void {
  if (!mounted && !loadingChunk) return;
  mounted = false;
  loadingChunk = false;
  if (unmountHostFn) {
    try {
      unmountHostFn();
    } catch {
      /* ignore */
    }
    unmountHostFn = null;
  }
  activeAdapter?.restoreSlot();
  syncTrigger();
}

async function activate(initialTopic?: HostRelayTopic): Promise<void> {
  activeAdapter = resolveAdapter();
  if (!activeAdapter || !activeAdapter.isEnabled(currentConfig.hostFusion)) return;
  if (mounted && initialTopic) {
    deactivate();
  }
  if (mounted || loadingChunk) return;

  const slot = activeAdapter.acquireSlot();
  if (!slot) return;

  loadingChunk = true;
  installBridges();

  try {
    const chunkUrl = chrome.runtime.getURL(activeAdapter.chunkPath);
    const mod = (await import(chunkUrl)) as LazyHostModule;
    if (!loadingChunk) {
      activeAdapter.restoreSlot();
      return;
    }
    if (typeof mod.mountHostApp !== 'function') {
      throw new Error(`Host chunk ${activeAdapter.chunkPath} missing mountHostApp export`);
    }
    mounted = true;
    loadingChunk = false;
    unmountHostFn = mod.mountHostApp(slot, {
      apiOrigin: currentConfig.hostFusion.apiOrigin || 'https://linux.do',
      hostFusion: currentConfig.hostFusion,
      variant: activeAdapter.resolveVariant?.(location),
      initialTopic,
      onExit: () => deactivate(),
      onBossKey: () => triggerGlobalBoss(),
    });
    syncTrigger();
  } catch (err) {
    console.error('[ld-host] mount failed', err);
    deactivate();
  }
}

function triggerGlobalBoss(): void {
  deactivate();
  void chrome.runtime
    .sendMessage({ type: 'LD_BOSS_TRIGGER' } satisfies ExtensionMessage)
    .catch(() => {});
}

async function loadInitialConfig(): Promise<void> {
  try {
    const data = await chrome.storage.local.get(EXTENSION_CONFIG_KEY);
    const saved = data?.[EXTENSION_CONFIG_KEY] as Partial<ExtensionConfig> | undefined;
    if (saved && typeof saved === 'object') {
      currentConfig = {
        activeTheme: saved.activeTheme || 'native',
        settings: normalizeSettingsObject(saved.settings || {}),
        hostFusion: { ...DEFAULT_HOST_FUSION, ...(saved.hostFusion || {}) },
        revision: Number(saved.revision) || 1,
      };
    }
  } catch {
    /* keep defaults */
  }
}

async function boot(): Promise<void> {
  if (window.top !== window.self) return;
  activeAdapter = resolveAdapter();
  if (!activeAdapter) return;

  lastHref = location.href;
  await loadInitialConfig();

  const runSync = () => syncTrigger();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runSync, { once: true });
  } else {
    runSync();
  }

  // Heavy SPAs (Feishu / Tencent Docs / DingTalk) hydrate navbars asynchronously:
  // perform a few bounded hydration syncs + lightweight SPA route watcher.
  for (const delay of [350, 1200, 2800]) {
    window.setTimeout(runSync, delay);
  }

  let syncRaf = 0;
  const bodyObserver = new MutationObserver(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      if (mounted) deactivate();
    }
    if (syncRaf) return;
    syncRaf = requestAnimationFrame(() => {
      syncRaf = 0;
      if (!document.querySelector(OWN_TRIGGER_SELECTOR)) {
        syncTrigger();
      }
    });
  });
  if (document.body) {
    bodyObserver.observe(document.body, { childList: true, subtree: true });
  }

  document.addEventListener('turbo:load', () => {
    if (mounted) deactivate();
    syncTrigger();
  });
  window.addEventListener('popstate', () => {
    if (mounted) deactivate();
    syncTrigger();
  });

  // Clicking any real host nav item / colleague chat / sheet tab immediately exits parasitism in 0ms
  document.addEventListener(
    'click',
    (e) => {
      if (!mounted) return;
      const target = e.target as Element | null;
      if (!target) return;
      if (
        target.closest('[data-ld-host-slot]') ||
        target.closest('#ld-gh-host-slot') ||
        target.closest(OWN_TRIGGER_SELECTOR)
      ) {
        return;
      }
      if (
        target.closest(
          'a[href], [role="tab"], [role="listitem"], [role="treeitem"], aside button, nav button, footer button'
        )
      ) {
        deactivate();
      }
    },
    true
  );

  // Shortcuts: Boss Key (always fires even inside inputs!), Toggle (Alt+M), Esc
  window.addEventListener(
    'keydown',
    (e) => {
      const adapter = resolveAdapter();
      if (!adapter || !adapter.isEnabled(currentConfig.hostFusion)) return;

      if (matchesShortcut(e, currentConfig.hostFusion.bossKeyShortcut)) {
        e.preventDefault();
        e.stopPropagation();
        triggerGlobalBoss();
        return;
      }
      if (matchesShortcut(e, currentConfig.hostFusion.toggleShortcut)) {
        e.preventDefault();
        e.stopPropagation();
        if (mounted) deactivate();
        else void activate();
        return;
      }
      if (mounted && e.key === 'Escape' && !isEditableTarget(e.target)) {
        const openDialog = document.querySelector('[data-ld-host-slot] [role="dialog"], #ld-gh-host-slot [role="dialog"]');
        if (!openDialog) deactivate();
      }
    },
    true
  );

  window.addEventListener('blur', () => {
    if (mounted && currentConfig.hostFusion.hideOnBlur) {
      deactivate();
    }
  });

  chrome.runtime.onMessage.addListener((msg: ExtensionMessage, _sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === 'LD_BOSS_TRIGGER') {
      deactivate();
      return false;
    }
    if (msg.type === 'LD_CF_CLEARED') {
      clearCfChallenge({ forceNotify: true });
      window.dispatchEvent(new CustomEvent('ld:ext-cf-cleared', { detail: { origin: msg.origin } }));
      return false;
    }
    if (msg.type === 'LD_HOST_GET_STATUS') {
      const adapter = resolveAdapter();
      sendResponse({
        kind: adapter ? 'host' : 'other',
        hostId: adapter?.id,
        hostLabel: adapter ? HOST_LABELS[adapter.id] || adapter.id : undefined,
        enabled: adapter ? adapter.isEnabled(currentConfig.hostFusion) : false,
        mounted,
        url: location.href,
      });
      return false;
    }
    if (msg.type === 'LD_TOGGLE_AUTOREAD') {
      window.dispatchEvent(
        new CustomEvent('ld:toggle-autoread', { detail: { open: msg.open, mode: msg.mode } })
      );
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === 'LD_HOST_TOGGLE') {
      const adapter = resolveAdapter();
      if (!adapter || !adapter.isEnabled(currentConfig.hostFusion)) {
        sendResponse({ ok: false, mounted });
        return false;
      }
      if (mounted && !msg.topic && !msg.openAutoRead) {
        deactivate();
        sendResponse({ ok: true, mounted: false });
      } else {
        void activate(msg.topic).then(() => {
          if (msg.openAutoRead) {
            window.setTimeout(() => {
              window.dispatchEvent(new CustomEvent('ld:toggle-autoread', { detail: { open: true } }));
            }, 120);
          }
          sendResponse({ ok: true, mounted });
        });
        return true;
      }
      return false;
    }
    if (msg.type === 'LD_CONFIG_UPDATED' && msg.config) {
      currentConfig = {
        ...msg.config,
        hostFusion: { ...DEFAULT_HOST_FUSION, ...(msg.config.hostFusion || {}) },
      };
      if (activeAdapter && !activeAdapter.isEnabled(currentConfig.hostFusion) && mounted) {
        deactivate();
      } else {
        if (mounted) {
          notifyExternalSettings(currentConfig.settings);
        }
        syncTrigger();
      }
    }
    return false;
  });
}

void boot();
