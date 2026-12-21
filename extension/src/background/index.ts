import {
  DEFAULT_SETTINGS,
  normalizeSettingsObject,
  resetSettingsPreserveLists,
} from '../../../shared/services/storage';
import { isCfChallengeTitle } from '../../../shared/bootstrap/prepaint';
import { isChallengePage } from '../../../shared/services/http';
import {
  DEFAULT_HOST_FUSION,
  EXTENSION_CONFIG_KEY,
  VALID_THEME_IDS,
  type BossMaskStyle,
  type ExtensionConfig,
  type ExtensionMessage,
  type ExtensionResponse,
  type ExtensionThemeId,
  type HostFusionConfig,
  type HostRelayState,
  type ProxyFetchResponse,
  type ProxyMediaResponse,
  type ReadLaterItem,
} from '../types';
import {
  clearOriginCooldown,
  executeProxyFetch,
  executeProxyMedia,
  isAllowedProxyUrl,
} from './proxy';
import {
  pullConfigFromCloud,
  pushConfigToCloud,
  readSyncStatus,
  writeSyncStatus,
} from './sync';

const RELAY_STORAGE_KEY = 'ld_ext_relay_v1';
const READ_LATER_STORAGE_KEY = 'ld_ext_read_later_v1';
const MAX_READ_LATER = 100;

async function readReadLaterList(): Promise<ReadLaterItem[]> {
  try {
    const data = await chrome.storage.local.get(READ_LATER_STORAGE_KEY);
    const raw = data?.[READ_LATER_STORAGE_KEY];
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is ReadLaterItem => Boolean(x && typeof x === 'object' && Number(x.id) > 0))
      .slice(0, MAX_READ_LATER);
  } catch {
    return [];
  }
}

function sanitizeRelay(raw?: Partial<HostRelayState> | null): HostRelayState | null {
  if (!raw || typeof raw !== 'object') return null;
  const drafts: Record<string, string> = {};
  if (raw.drafts && typeof raw.drafts === 'object') {
    const entries = Object.entries(raw.drafts)
      .filter(([k, v]) => /^\d+$/.test(k) && typeof v === 'string' && v.trim().length > 0)
      .slice(-20);
    for (const [k, v] of entries) {
      drafts[k] = v.slice(0, 8000);
    }
  }
  const activeTopic =
    raw.activeTopic && typeof raw.activeTopic === 'object' && Number(raw.activeTopic.id) > 0
      ? {
          id: Number(raw.activeTopic.id),
          slug: typeof raw.activeTopic.slug === 'string' ? raw.activeTopic.slug.slice(0, 120) : undefined,
          title: typeof raw.activeTopic.title === 'string' ? raw.activeTopic.title.slice(0, 200) : undefined,
          postNumber:
            Number(raw.activeTopic.postNumber) > 0 ? Number(raw.activeTopic.postNumber) : undefined,
        }
      : null;

  return {
    feedKind: typeof raw.feedKind === 'string' ? raw.feedKind : 'latest',
    activeCategoryId: typeof raw.activeCategoryId === 'number' ? raw.activeCategoryId : null,
    activeTopic,
    scrollTop: Math.max(0, Math.round(Number(raw.scrollTop) || 0)),
    drafts,
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

const MANAGED_TAB_PATTERNS = [
  'https://linux.do/*',
  'https://www.linux.do/*',
  'https://idcflare.com/*',
  'https://github.com/*',
  'https://*.feishu.cn/*',
  'https://*.larkoffice.com/*',
  'https://*.larksuite.com/*',
  'https://docs.qq.com/*',
  'https://*.docs.qq.com/*',
  'https://doc.weixin.qq.com/*',
  'https://im.dingtalk.com/*',
  'https://exmail.qq.com/*',
  'https://*.exmail.qq.com/*',
  'https://wx.mail.qq.com/*',
  'https://mail.qq.com/*',
];

let writeQueue: Promise<unknown> = Promise.resolve();

function sanitizeBossUrl(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_HOST_FUSION.bossKeyUrl;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    /* ignore */
  }
  return DEFAULT_HOST_FUSION.bossKeyUrl;
}

function cleanLabel(raw: unknown, fallback: string, maxLen = 20): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed || fallback;
}

const VALID_BOSS_MASK_STYLES = new Set<BossMaskStyle>(['auto', 'doc', 'sheet', 'terminal', 'blank']);

function normalizeBossMaskStyle(raw: unknown): BossMaskStyle {
  if (typeof raw === 'string' && VALID_BOSS_MASK_STYLES.has(raw as BossMaskStyle)) {
    return raw as BossMaskStyle;
  }
  return DEFAULT_HOST_FUSION.bossMaskStyle;
}

function normalizeHostFusion(raw?: Partial<HostFusionConfig> | null): HostFusionConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const apiOrigin =
    typeof src.apiOrigin === 'string' && isAllowedProxyUrl(src.apiOrigin)
      ? new URL(src.apiOrigin).origin
      : DEFAULT_HOST_FUSION.apiOrigin;
  return {
    githubEnabled:
      typeof src.githubEnabled === 'boolean' ? src.githubEnabled : DEFAULT_HOST_FUSION.githubEnabled,
    githubShowNavTab:
      typeof src.githubShowNavTab === 'boolean'
        ? src.githubShowNavTab
        : DEFAULT_HOST_FUSION.githubShowNavTab,
    feishuDocsEnabled:
      typeof src.feishuDocsEnabled === 'boolean'
        ? src.feishuDocsEnabled
        : DEFAULT_HOST_FUSION.feishuDocsEnabled,
    feishuDocsNavLabel: cleanLabel(src.feishuDocsNavLabel, DEFAULT_HOST_FUSION.feishuDocsNavLabel),
    feishuChatEnabled:
      typeof src.feishuChatEnabled === 'boolean'
        ? src.feishuChatEnabled
        : DEFAULT_HOST_FUSION.feishuChatEnabled,
    tencentDocsEnabled:
      typeof src.tencentDocsEnabled === 'boolean'
        ? src.tencentDocsEnabled
        : DEFAULT_HOST_FUSION.tencentDocsEnabled,
    tencentSheetLabel: cleanLabel(src.tencentSheetLabel, DEFAULT_HOST_FUSION.tencentSheetLabel),
    dingtalkEnabled:
      typeof src.dingtalkEnabled === 'boolean'
        ? src.dingtalkEnabled
        : DEFAULT_HOST_FUSION.dingtalkEnabled,
    chatGroupLabel: cleanLabel(src.chatGroupLabel, DEFAULT_HOST_FUSION.chatGroupLabel),
    mailEnabled:
      typeof src.mailEnabled === 'boolean' ? src.mailEnabled : DEFAULT_HOST_FUSION.mailEnabled,
    mailFolderLabel: cleanLabel(src.mailFolderLabel, DEFAULT_HOST_FUSION.mailFolderLabel),
    showHostNavEntry:
      typeof src.showHostNavEntry === 'boolean'
        ? src.showHostNavEntry
        : DEFAULT_HOST_FUSION.showHostNavEntry,
    toggleShortcut:
      typeof src.toggleShortcut === 'string' && src.toggleShortcut.trim()
        ? src.toggleShortcut.trim().slice(0, 24)
        : DEFAULT_HOST_FUSION.toggleShortcut,
    bossKeyShortcut:
      typeof src.bossKeyShortcut === 'string' && src.bossKeyShortcut.trim()
        ? src.bossKeyShortcut.trim().slice(0, 24)
        : DEFAULT_HOST_FUSION.bossKeyShortcut,
    hideOnBlur:
      typeof src.hideOnBlur === 'boolean' ? src.hideOnBlur : DEFAULT_HOST_FUSION.hideOnBlur,
    bossKeyMode: src.bossKeyMode === 'redirect' ? 'redirect' : 'mask',
    bossMaskStyle: normalizeBossMaskStyle(src.bossMaskStyle),
    bossKeyUrl: sanitizeBossUrl(src.bossKeyUrl),
    apiOrigin,
  };
}

function defaultConfig(): ExtensionConfig {
  return {
    activeTheme: 'native',
    settings: normalizeSettingsObject(DEFAULT_SETTINGS),
    hostFusion: { ...DEFAULT_HOST_FUSION },
    revision: 1,
  };
}

async function readConfig(): Promise<ExtensionConfig> {
  const data = await chrome.storage.local.get(EXTENSION_CONFIG_KEY);
  const raw = data?.[EXTENSION_CONFIG_KEY] as Partial<ExtensionConfig> | undefined;
  if (!raw || typeof raw !== 'object') return defaultConfig();
  const activeTheme: ExtensionThemeId =
    typeof raw.activeTheme === 'string' && VALID_THEME_IDS.has(raw.activeTheme)
      ? (raw.activeTheme as ExtensionThemeId)
      : 'native';
  return {
    activeTheme,
    settings: normalizeSettingsObject(raw.settings || {}),
    hostFusion: normalizeHostFusion(raw.hostFusion),
    revision: Number(raw.revision) || 1,
  };
}

async function broadcastMessage(msg: ExtensionMessage): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: MANAGED_TAB_PATTERNS });
    for (const tab of tabs) {
      if (tab.id !== undefined) {
        chrome.tabs.sendMessage(tab.id, msg).catch(() => {
          /* tab might not have content script injected yet */
        });
      }
    }
  } catch {
    /* ignore */
  }
}

async function writeConfig(
  next: ExtensionConfig,
  opts?: { skipCloudPush?: boolean }
): Promise<ExtensionConfig> {
  await chrome.storage.local.set({ [EXTENSION_CONFIG_KEY]: next });
  await broadcastMessage({ type: 'LD_CONFIG_UPDATED', config: next });
  if (!opts?.skipCloudPush) {
    void readSyncStatus().then((st) => {
      if (st.enabled) void pushConfigToCloud(next);
    });
  }
  return next;
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

const PROXY_ORIGIN_RULE_IDS = [9101, 9102, 9103, 9111, 9112, 9113];
const PROXY_ORIGIN_TARGETS: Array<{ refererRuleId: number; originRuleId: number; origin: string }> = [
  { refererRuleId: 9101, originRuleId: 9111, origin: 'https://linux.do' },
  { refererRuleId: 9102, originRuleId: 9112, origin: 'https://www.linux.do' },
  { refererRuleId: 9103, originRuleId: 9113, origin: 'https://idcflare.com' },
];

async function ensureProxyOriginRules(): Promise<void> {
  if (!chrome.declarativeNetRequest?.updateDynamicRules) return;
  const extensionId = chrome.runtime?.id;
  if (!extensionId) return;
  try {
    const resourceTypes = [
      'xmlhttprequest' as chrome.declarativeNetRequest.ResourceType,
      'other' as chrome.declarativeNetRequest.ResourceType,
    ];
    const addRules: chrome.declarativeNetRequest.Rule[] = PROXY_ORIGIN_TARGETS.flatMap(
      ({ refererRuleId, originRuleId, origin }) => [
        {
          id: refererRuleId,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              {
                header: 'Referer',
                operation: 'set' as chrome.declarativeNetRequest.HeaderOperation,
                value: `${origin}/`,
              },
            ],
          },
          condition: {
            urlFilter: `|${origin}/`,
            initiatorDomains: [extensionId],
            resourceTypes,
          },
        },
        {
          id: originRuleId,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              {
                header: 'Origin',
                operation: 'set' as chrome.declarativeNetRequest.HeaderOperation,
                value: origin,
              },
            ],
          },
          condition: {
            urlFilter: `|${origin}/`,
            initiatorDomains: [extensionId],
            resourceTypes,
            requestMethods: [
              'post' as chrome.declarativeNetRequest.RequestMethod,
              'put' as chrome.declarativeNetRequest.RequestMethod,
              'delete' as chrome.declarativeNetRequest.RequestMethod,
              'patch' as chrome.declarativeNetRequest.RequestMethod,
            ],
          },
        },
      ]
    );
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: PROXY_ORIGIN_RULE_IDS,
      addRules,
    });
  } catch (err) {
    console.warn('[ld-ext] failed to register DNR proxy origin rules', err);
  }
}

const SESSION_PROBE_OK_TTL_MS = 10_000;
const sessionProbeCache = new Map<string, { at: number; payload: Record<string, unknown> }>();
const sessionProbeInFlight = new Map<string, Promise<Record<string, unknown>>>();

async function notifyCfCleared(origin: string): Promise<void> {
  sessionProbeCache.delete(origin);
  clearOriginCooldown(origin);
  await broadcastMessage({ type: 'LD_CF_CLEARED', origin });
  try {
    await chrome.runtime.sendMessage({ type: 'LD_CF_CLEARED', origin } satisfies ExtensionMessage);
  } catch {
    /* popup / sidePanel may not be open */
  }
}

async function fetchViaOpenForumTab(
  origin: string,
  req: {
    path: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  }
): Promise<ProxyFetchResponse | null> {
  try {
    const tabs = await chrome.tabs.query({ url: `${origin}/*` });
    const readyTabs = tabs
      .filter((t) => {
        if (t.id === undefined || t.status !== 'complete' || typeof t.url !== 'string') return false;
        const parsed = isAllowedProxyUrl(t.url);
        if (!parsed || parsed.pathname.startsWith('/cdn-cgi/')) return false;
        const title = (t.title || '').trim();
        if (!title || /^https?:\/\//i.test(title) || isCfChallengeTitle(title)) return false;
        return true;
      })
      .sort((a, b) => {
        const aVerify = typeof a.url === 'string' && a.url.includes('ld_cf_verify=1') ? 1 : 0;
        const bVerify = typeof b.url === 'string' && b.url.includes('ld_cf_verify=1') ? 1 : 0;
        return aVerify - bVerify;
      });

    for (const tab of readyTabs) {
      if (tab.id === undefined) continue;
      try {
        const res = (await chrome.tabs.sendMessage(tab.id, {
          type: 'LD_TAB_FETCH',
          path: req.path,
          method: req.method,
          headers: req.headers,
          body: req.body,
          timeoutMs: req.timeoutMs,
        } satisfies ExtensionMessage)) as ProxyFetchResponse | undefined;
        if (res && typeof res.ok === 'boolean') return res;
      } catch {
        /* try next ready tab */
      }
    }
  } catch {
    /* tabs query unavailable */
  }
  return null;
}

let proxyOriginRulesReady: Promise<void> = ensureProxyOriginRules();
if (chrome.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(() => {
    proxyOriginRulesReady = ensureProxyOriginRules();
  });
}

// Browser-level MV3 commands: work globally even when focus is on an unrelated tab,
// DevTools, or the address bar.
if (chrome.commands?.onCommand) {
  chrome.commands.onCommand.addListener((command) => {
    if (command === 'boss-key') {
      void broadcastMessage({ type: 'LD_BOSS_TRIGGER' });
      return;
    }
    if (command === 'toggle-host-fusion') {
      void chrome.tabs
        .query({ active: true, currentWindow: true })
        .then((tabs) => {
          const active = tabs[0];
          if (active?.id !== undefined) {
            void chrome.tabs.sendMessage(active.id, { type: 'LD_HOST_TOGGLE' } satisfies ExtensionMessage).catch(() => {});
          }
        })
        .catch(() => {});
    }
  });
}

chrome.runtime.onMessage.addListener(
  (
    msg: ExtensionMessage,
    sender,
    sendResponse: (
      res:
        | ExtensionResponse
        | ProxyFetchResponse
        | ProxyMediaResponse
        | { ok: true; [k: string]: unknown }
        | { ok: false; error: string; [k: string]: unknown }
    ) => void
  ) => {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) return false;

    if (msg.type === 'LD_BG_SLEEP') {
      const ms = Math.max(0, Math.min(30_000, Math.round(Number(msg.ms) || 0)));
      setTimeout(() => sendResponse({ ok: true }), ms);
      return true;
    }

    if (msg.type === 'LD_PROXY_FETCH') {
      void (async () => {
        if (msg.method && msg.method.toUpperCase() !== 'GET') {
          await Promise.race([
            proxyOriginRulesReady,
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]).catch(() => {});
        }
        const res = await executeProxyFetch(msg);
        const parsed = isAllowedProxyUrl(msg.url);
        const swChallenge =
          (!res.ok && res.cfPaused) || (res.ok && isChallengePage(res.text, res.headers));
        const isMutationBlocked =
          Boolean(msg.method && msg.method.toUpperCase() !== 'GET') &&
          ((res.ok && (res.status === 403 || res.status === 429)) ||
            (!res.ok && (res.status === 403 || res.status === 429)));
        if (parsed && (swChallenge || isMutationBlocked)) {
          const tabRes = await fetchViaOpenForumTab(parsed.origin, {
            path: `${parsed.pathname}${parsed.search}`,
            method: msg.method,
            headers: msg.headers,
            body: msg.body,
            timeoutMs: msg.timeoutMs,
          });
          if (tabRes && tabRes.ok && !isChallengePage(tabRes.text, tabRes.headers)) {
            clearOriginCooldown(parsed.origin);
            sendResponse(tabRes);
            return;
          }
        }
        if (parsed && swChallenge) {
          sessionProbeCache.delete(parsed.origin);
        }
        sendResponse(res);
      })().catch((err) =>
        sendResponse({
          ok: false,
          status: 0,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return true;
    }

    if (msg.type === 'LD_PROXY_MEDIA') {
      void executeProxyMedia(msg)
        .then((res) => sendResponse(res))
        .catch((err) =>
          sendResponse({
            ok: false,
            status: 0,
            error: err instanceof Error ? err.message : String(err),
          })
        );
      return true;
    }

    if (msg.type === 'LD_OPEN_CF_VERIFY') {
      void readConfig()
        .then(async (cfg) => {
          const requestedOrigin = (msg.origin || cfg.hostFusion.apiOrigin || 'https://linux.do').replace(/\/+$/, '');
          const allowed = isAllowedProxyUrl(requestedOrigin) || new URL('https://linux.do');
          sessionProbeCache.delete(allowed.origin);
          const verifyUrl = `${allowed.origin}/latest?ld_cf_verify=1${msg.autoClose ? '&ld_auto_close=1' : ''}`;
          const makeActive = msg.active !== false;
          const existingTabs = await chrome.tabs.query({ url: `${allowed.origin}/*` });
          const existingVerify = existingTabs.find(
            (t) => typeof t.url === 'string' && t.url.includes('ld_cf_verify=1') && t.id !== undefined
          );
          if (existingVerify && existingVerify.id !== undefined) {
            await chrome.tabs.update(existingVerify.id, { active: makeActive, url: verifyUrl });
            if (makeActive && existingVerify.windowId !== undefined) {
              await chrome.windows.update(existingVerify.windowId, { focused: true }).catch(() => {});
            }
            sendResponse({ ok: true, tabId: existingVerify.id, url: verifyUrl });
            return;
          }
          const created = await chrome.tabs.create({ url: verifyUrl, active: makeActive });
          sendResponse({ ok: true, tabId: created.id, url: verifyUrl });
        })
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_CF_BLOCKED_HINT') {
      const rawOrigin = msg.origin || sender.tab?.url || 'https://linux.do';
      const allowed = isAllowedProxyUrl(rawOrigin);
      const origin = allowed ? allowed.origin : 'https://linux.do';
      sessionProbeCache.delete(origin);
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === 'LD_CLEAR_CF_COOLDOWN') {
      const allowed = msg.origin ? isAllowedProxyUrl(msg.origin) : null;
      clearOriginCooldown(allowed ? allowed.origin : undefined);
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === 'LD_CF_VERIFIED') {
      const rawOrigin = msg.origin || sender.tab?.url || 'https://linux.do';
      const allowed = isAllowedProxyUrl(rawOrigin);
      const origin = allowed ? allowed.origin : 'https://linux.do';
      const senderTabId = sender.tab?.id;
      const shouldAutoClose = Boolean(msg.autoClose && senderTabId !== undefined);
      void notifyCfCleared(origin).then(() => {
        if (shouldAutoClose && senderTabId !== undefined) {
          setTimeout(() => {
            void chrome.tabs
              .get(senderTabId)
              .then((t) => {
                if (typeof t.url === 'string' && t.url.includes('ld_cf_verify=1')) {
                  return chrome.tabs.remove(senderTabId);
                }
              })
              .catch(() => {});
          }, 900);
        }
        sendResponse({ ok: true, origin });
      });
      return true;
    }

    if (msg.type === 'LD_CHECK_SESSION') {
      void readConfig()
        .then(async (cfg) => {
          const origin = (cfg.hostFusion.apiOrigin || 'https://linux.do').replace(/\/+$/, '');
          const cached = sessionProbeCache.get(origin);
          if (cached && Date.now() - cached.at < SESSION_PROBE_OK_TTL_MS) {
            sendResponse(cached.payload as { ok: true; [k: string]: unknown });
            return;
          }

          let pending = sessionProbeInFlight.get(origin);
          if (!pending) {
            pending = (async (): Promise<Record<string, unknown>> => {
              if (msg.force !== false) {
                clearOriginCooldown(origin);
              }
              const sessionHeaders = {
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                'Discourse-Present': 'true',
              };
              let res = await fetchViaOpenForumTab(origin, {
                path: '/session/current.json',
                method: 'GET',
                headers: sessionHeaders,
                timeoutMs: 10_000,
              });
              if (res === null) {
                res = await executeProxyFetch({
                  type: 'LD_PROXY_FETCH',
                  url: `${origin}/session/current.json`,
                  method: 'GET',
                  headers: sessionHeaders,
                  timeoutMs: 10_000,
                });
              } else if (res.ok && !isChallengePage(res.text, res.headers)) {
                clearOriginCooldown(origin);
              }

              if (!res.ok) {
                return {
                  ok: false,
                  status: res.status,
                  cf: Boolean(res.cfPaused),
                  error: res.error,
                  origin,
                };
              }
              if (isChallengePage(res.text || '', res.headers || '')) {
                return {
                  ok: false,
                  status: res.status,
                  cf: true,
                  origin,
                  error: '需要先前往源站完成人机验证',
                };
              }
              if (res.status === 429) {
                return { ok: false, status: 429, cf: false, origin, error: '触发频控 (429)，请稍后再试' };
              }
              if (res.status >= 500) {
                return {
                  ok: false,
                  status: res.status,
                  cf: false,
                  origin,
                  error: `源站繁忙 (${res.status})，请稍后重试`,
                };
              }
              if (res.status === 404 || res.status === 401 || res.status === 403) {
                const payload = { ok: true, loggedIn: false, status: res.status, origin };
                sessionProbeCache.set(origin, { at: Date.now(), payload });
                return payload;
              }
              try {
                const parsed = JSON.parse(res.text) as {
                  current_user?: { username?: string; name?: string; trust_level?: number };
                };
                const u = parsed.current_user;
                const payload = u?.username
                  ? {
                      ok: true,
                      loggedIn: true,
                      username: u.username,
                      name: u.name || u.username,
                      trustLevel: u.trust_level ?? 0,
                      origin,
                    }
                  : { ok: true, loggedIn: false, status: res.status, origin };
                sessionProbeCache.set(origin, { at: Date.now(), payload });
                return payload;
              } catch {
                return { ok: false, status: res.status, origin, error: '会话响应解析失败' };
              }
            })().finally(() => {
              sessionProbeInFlight.delete(origin);
            });
            sessionProbeInFlight.set(origin, pending);
          }

          const result = await pending;
          sendResponse(result as { ok: true; [k: string]: unknown } | { ok: false; error: string; [k: string]: unknown });
        })
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_BOSS_TRIGGER') {
      void broadcastMessage({
        type: 'LD_BOSS_TRIGGER',
        sourceTabId: sender.tab?.id,
      }).then(() => sendResponse({ ok: true }));
      return true;
    }

    if (msg.type === 'LD_GET_RELAY') {
      void chrome.storage.local
        .get(RELAY_STORAGE_KEY)
        .then((data) => {
          const relay = sanitizeRelay(data?.[RELAY_STORAGE_KEY] as Partial<HostRelayState> | undefined);
          sendResponse({ ok: true, relay });
        })
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_SET_RELAY') {
      void enqueue(async () => {
        const clean = sanitizeRelay(msg.relay);
        if (clean) {
          await chrome.storage.local.set({ [RELAY_STORAGE_KEY]: clean });
        }
        return clean;
      })
        .then((relay) => sendResponse({ ok: true, relay }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_CLEAR_RELAY') {
      void enqueue(async () => {
        await chrome.storage.local.remove(RELAY_STORAGE_KEY);
      })
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_GET_READ_LATER') {
      void readReadLaterList()
        .then((items) => sendResponse({ ok: true, items }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_TOGGLE_READ_LATER') {
      void enqueue(async () => {
        const list = await readReadLaterList();
        const tid = Number(msg.item?.id);
        if (!Number.isFinite(tid) || tid <= 0) return { items: list, saved: false };
        const exists = list.some((x) => x.id === tid);
        let next: ReadLaterItem[];
        if (exists) {
          next = list.filter((x) => x.id !== tid);
        } else {
          const entry: ReadLaterItem = {
            id: tid,
            slug: typeof msg.item.slug === 'string' ? msg.item.slug.slice(0, 120) : undefined,
            title: String(msg.item.title || `话题 #${tid}`).slice(0, 180),
            categoryName:
              typeof msg.item.categoryName === 'string' ? msg.item.categoryName.slice(0, 48) : undefined,
            postsCount: Number(msg.item.postsCount) || undefined,
            savedAt: Date.now(),
          };
          next = [entry, ...list].slice(0, MAX_READ_LATER);
        }
        await chrome.storage.local.set({ [READ_LATER_STORAGE_KEY]: next });
        return { items: next, saved: !exists };
      })
        .then((res) => sendResponse({ ok: true, ...res }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_REMOVE_READ_LATER') {
      void enqueue(async () => {
        const list = await readReadLaterList();
        const next = list.filter((x) => x.id !== Number(msg.topicId));
        await chrome.storage.local.set({ [READ_LATER_STORAGE_KEY]: next });
        return next;
      })
        .then((items) => sendResponse({ ok: true, items }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_SYNC_GET_STATUS') {
      void readSyncStatus()
        .then((sync) => sendResponse({ ok: true, sync }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_SYNC_SET_ENABLED') {
      void enqueue(async () => {
        const prev = await readSyncStatus();
        const next = await writeSyncStatus({
          ...prev,
          enabled: Boolean(msg.enabled),
          lastError: null,
        });
        if (next.enabled) {
          const cfg = await readConfig();
          return pushConfigToCloud(cfg);
        }
        return next;
      })
        .then((sync) => sendResponse({ ok: true, sync }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_SYNC_PUSH') {
      void enqueue(async () => {
        const cfg = await readConfig();
        return pushConfigToCloud(cfg);
      })
        .then((sync) => sendResponse({ ok: true, sync }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_SYNC_PULL') {
      void enqueue(async () => {
        const { payload, error } = await pullConfigFromCloud();
        if (!payload) {
          const prev = await readSyncStatus();
          const sync = await writeSyncStatus({ ...prev, lastError: error || '拉取失败' });
          return { ok: false as const, error: error || '拉取失败', sync };
        }
        const cur = await readConfig();
        const activeTheme: ExtensionThemeId =
          payload.activeTheme && VALID_THEME_IDS.has(payload.activeTheme)
            ? (payload.activeTheme as ExtensionThemeId)
            : cur.activeTheme;
        const next: ExtensionConfig = {
          activeTheme,
          settings: normalizeSettingsObject(payload.settings || cur.settings),
          hostFusion: payload.hostFusion ? normalizeHostFusion(payload.hostFusion) : cur.hostFusion,
          revision: Math.max(cur.revision + 1, Number(payload.revision) || 1),
        };
        await writeConfig(next, { skipCloudPush: true });
        const prev = await readSyncStatus();
        const sync = await writeSyncStatus({ ...prev, lastSyncedAt: Date.now(), lastError: null });
        return { ok: true as const, config: next, sync };
      })
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_GET_CONFIG') {
      void readConfig()
        .then((config) => sendResponse({ ok: true, config }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_SET_THEME') {
      if (!VALID_THEME_IDS.has(msg.themeId)) {
        sendResponse({ ok: false, error: `未知主题: ${String(msg.themeId)}` });
        return false;
      }
      void enqueue(async () => {
        const cur = await readConfig();
        const next: ExtensionConfig = {
          ...cur,
          activeTheme: msg.themeId,
          revision: cur.revision + 1,
        };
        return writeConfig(next);
      })
        .then((config) => sendResponse({ ok: true, config }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_PATCH_SETTINGS') {
      void enqueue(async () => {
        const cur = await readConfig();
        const merged = normalizeSettingsObject({ ...cur.settings, ...(msg.patch || {}) });
        const next: ExtensionConfig = {
          ...cur,
          settings: merged,
          revision: cur.revision + 1,
        };
        return writeConfig(next);
      })
        .then((config) => sendResponse({ ok: true, config }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_PATCH_HOST_CONFIG') {
      void enqueue(async () => {
        const cur = await readConfig();
        const next: ExtensionConfig = {
          ...cur,
          hostFusion: normalizeHostFusion({ ...cur.hostFusion, ...(msg.patch || {}) }),
          revision: cur.revision + 1,
        };
        return writeConfig(next);
      })
        .then((config) => sendResponse({ ok: true, config }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_RESET_SETTINGS') {
      void enqueue(async () => {
        const cur = await readConfig();
        const next: ExtensionConfig = {
          ...cur,
          settings: resetSettingsPreserveLists(cur.settings),
          revision: cur.revision + 1,
        };
        return writeConfig(next);
      })
        .then((config) => sendResponse({ ok: true, config }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'LD_IMPORT_CONFIG') {
      void enqueue(async () => {
        const parsed = JSON.parse(msg.rawJson) as {
          activeTheme?: string;
          settings?: Partial<ExtensionConfig['settings']>;
          hostFusion?: Partial<HostFusionConfig>;
        };
        if (!parsed || typeof parsed !== 'object' || !parsed.settings) {
          throw new Error('缺少有效的 settings 字段');
        }
        const cur = await readConfig();
        const activeTheme: ExtensionThemeId =
          parsed.activeTheme && VALID_THEME_IDS.has(parsed.activeTheme)
            ? (parsed.activeTheme as ExtensionThemeId)
            : cur.activeTheme;
        const next: ExtensionConfig = {
          activeTheme,
          settings: normalizeSettingsObject(parsed.settings),
          hostFusion: parsed.hostFusion ? normalizeHostFusion(parsed.hostFusion) : cur.hostFusion,
          revision: cur.revision + 1,
        };
        return writeConfig(next);
      })
        .then((config) => sendResponse({ ok: true, config }))
        .catch((err) =>
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) })
        );
      return true;
    }

    return false;
  }
);

// Auto-resume embedded workplace hosts & forum tabs as soon as the user
// finishes completing Cloudflare Turnstile / login on a real linux.do tab.
if (chrome.tabs?.onUpdated) {
  chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete' || !tab.url) return;
    const allowed = isAllowedProxyUrl(tab.url);
    if (!allowed || allowed.pathname.startsWith('/cdn-cgi/')) return;
    const title = (tab.title || '').trim();
    if (!title || /^https?:\/\//i.test(title) || isCfChallengeTitle(title)) return;
    clearOriginCooldown(allowed.origin);
    void notifyCfCleared(allowed.origin);
  });
}

// Listen for remote cloud sync changes from other devices (only when user opted in)
if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync' || !changes.ld_sync_meta_v1) return;
    void enqueue(async () => {
      const status = await readSyncStatus();
      if (!status.enabled) return;
      const cur = await readConfig();
      const { payload } = await pullConfigFromCloud();
      if (!payload || (Number(payload.revision) || 0) <= cur.revision) return;
      const activeTheme: ExtensionThemeId =
        payload.activeTheme && VALID_THEME_IDS.has(payload.activeTheme)
          ? (payload.activeTheme as ExtensionThemeId)
          : cur.activeTheme;
      const next: ExtensionConfig = {
        activeTheme,
        settings: normalizeSettingsObject(payload.settings || cur.settings),
        hostFusion: payload.hostFusion ? normalizeHostFusion(payload.hostFusion) : cur.hostFusion,
        revision: Number(payload.revision) || cur.revision + 1,
      };
      await writeConfig(next, { skipCloudPush: true });
      await writeSyncStatus({ ...status, lastSyncedAt: Date.now(), lastError: null });
    });
  });
}
