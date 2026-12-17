/* ==========================================================================
   Shared Zero-FOUC Pre-Paint Guard & Theme Bootstrapper for LINUX DO (Discourse)
   - Runs synchronously at @run-at document-start BEFORE the first paint
   - Only hides Discourse's own shell containers (`section#main`, `#d-splash`,
     `.d-modal`) — NEVER hides Cloudflare Managed Challenge / Turnstile widgets
   - Immediately strips prepaint the microsecond any CF challenge marker parses
   - Provides a built-in native Cloudflare verification popup/tab bridge when an
     in-app API request hits CF Managed Challenge, auto-resuming once verified
   ========================================================================== */

import type { LdSettings } from '../types/discourse';
import type {} from '../types/gm';
import { isExcludedPath, isSupportedThemeRoute, resolveTheme } from '../router/routes';
import {
  CREDIT_BRIDGE_PARAM,
  CREDIT_BRIDGE_SOURCE,
  isActiveCreditChallenge,
  type CreditBridgePayload,
} from '../services/credit-session';
import {
  buildCfVerifyPageUrl,
  clearCfChallenge,
  subscribeCfChallenge,
  verifyCfSession,
} from '../services/http';
import { getThemeRuntime } from '../theme/runtime';

export interface LdThemeBootstrapOptions {
  classPrefix?: string;
  mountId?: string;
  lightBg?: string;
  darkBg?: string;
  menuToggleLabel?: string;
  loadSettings: () => LdSettings;
  saveSettings: (next: LdSettings) => void;
  mountApp: (host: HTMLElement) => void;
  /** Called on pagehide / tab hide to persist batched storage writes. */
  flushStorage?: () => void;
}

export const CF_VERIFY_PARAM = 'ld_cf_verify';
export const CF_VERIFIED_STORAGE_KEY = 'ld_cf_verified_at';
export const CF_TITLE_RE =
  /just a moment|attention required|checking your browser|one more step|verify you are human|security check|请稍候|稍等片刻|正在检查您的浏览器|安全检查/i;
const CF_DOM_SELECTOR = [
  '#challenge-running',
  '#challenge-form',
  '#challenge-stage',
  '#cf-wrapper',
  '#turnstile-wrapper',
  '.cf-browser-verification',
  'iframe[src*="challenges.cloudflare.com"]',
  'meta[http-equiv="refresh"][content*="__cf_chl"]',
].join(',');

export function isCfChallengeTitle(title?: string | null): boolean {
  return Boolean(title && CF_TITLE_RE.test(title));
}

/**
 * Strict selector list for Discourse 3.5+ native shell & FloatKit portal nodes.
 * Scoped EXCLUSIVELY to known Discourse containers so Cloudflare Managed
 * Challenge / Turnstile widgets and `[data-ld-*]` theme roots are NEVER hidden.
 */
export const DISCOURSE_NATIVE_SHELL_SELECTORS = [
  'body>section#main',
  'body>#d-splash',
  'body>.d-modal',
  'body>#discourse-modal',
  'body>.d-modal-container',
  'body>.modal-container',
  'body>.dialog-holder',
  'body>.dialog-overlay',
  'body>#d-menu-portals',
  'body>#d-tooltip-portals',
  'body>#d-toasts',
  'body>.fk-d-menu-portal-outlet',
  'body>.fk-d-tooltip-portal-outlet',
  'body>.fk-d-menu',
  'body>.fk-d-menu-modal',
  'body>.fk-d-tooltip',
  'body>.chat-drawer-outlet-container',
  'body>#discourse-chat-drawer',
  'body>.reader-mode-options',
  'body>.reader-mode-options-content',
] as const;

export function buildNativeShellHideCss(scopePrefix = ''): string {
  const joined = DISCOURSE_NATIVE_SHELL_SELECTORS.map((s) =>
    scopePrefix ? `${scopePrefix} ${s}` : s
  ).join(',');
  return (
    `${joined}{display:none!important}` +
    `${scopePrefix ? `${scopePrefix} ` : ''}body.reader-mode .topic-area#topic::before{display:none!important}`
  );
}

/**
 * Strips active Discourse `reader-mode` classes from `document.body` while a
 * custom theme owns the viewport, preventing native `discourse/reader-mode`
 * `!important` font/backdrop rules from leaking onto themed surfaces.
 */
export function neutralizeNativeReaderMode(): void {
  try {
    document.body?.classList.remove('reader-mode', 'reader-mode-transitioning');
  } catch {
    /* ignore */
  }
}

export function hasDiscourseMarkers(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector('meta[name="generator"][content*="Discourse"]') ||
      document.querySelector('section#main') ||
      document.querySelector('meta[name="csrf-token"]') ||
      document.getElementById('data-preloaded')
  );
}

/**
 * Detects a standalone Cloudflare Managed Challenge interstitial page.
 *
 * IMPORTANT: Normal Discourse pages behind Cloudflare carry Cloudflare's JS
 * Detection script (`/cdn-cgi/challenge-platform/scripts/jsd/main.js`) AND
 * post-challenge redirects carry `?__cf_chl_tk=...` in `location.search`.
 * Matching either of those would falsely suppress the theme on real Linux.do
 * pages — so Discourse markers ALWAYS take precedence and only dedicated
 * challenge-page containers/titles count as an active interstitial.
 */
export function isCloudflareChallengeDocument(): boolean {
  try {
    if (location.pathname.startsWith('/cdn-cgi/')) return true;
  } catch {
    /* ignore */
  }
  if (typeof document === 'undefined') return false;
  if (hasDiscourseMarkers()) return false;
  if (document.title && CF_TITLE_RE.test(document.title)) return true;
  return Boolean(document.querySelector(CF_DOM_SELECTOR));
}

let creditBridgeStarted = false;

/**
 * Runs only on credit.linux.do when opened as the sync window.
 * `fetch` here is first-party, so it carries the browser session that just
 * passed Turnstile. GM_xmlhttpRequest on linux.do cannot do that itself.
 */
function installCreditPageBridge(): void {
  if (creditBridgeStarted) return;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(location.search);
  } catch {
    return;
  }
  if (params.get(CREDIT_BRIDGE_PARAM) !== '1') return;
  creditBridgeStarted = true;

  const publish = (payload: CreditBridgePayload) => {
    const message = { source: CREDIT_BRIDGE_SOURCE, payload };
    try {
      if (window.opener && !window.opener.closed) window.opener.postMessage(message, '*');
    } catch {
      /* ignore a detached opener */
    }
  };

  const attempt = async (): Promise<boolean> => {
    if (isCloudflareChallengeDocument()) return false;
    const headers = { Accept: 'application/json', 'Cache-Control': 'no-cache' };
    const [userRes, dailyRes, rankRes] = await Promise.all([
      fetch('/api/v1/oauth/user-info', { credentials: 'include', cache: 'no-store', headers }),
      fetch('/api/v1/dashboard/stats/daily?days=7', { credentials: 'include', cache: 'no-store', headers }),
      fetch('/api/v1/leaderboard/me', { credentials: 'include', cache: 'no-store', headers }),
    ]);
    const userText = await userRes.text();
    const mitigated = userRes.headers.get('cf-mitigated') || '';
    if (isActiveCreditChallenge(userText, mitigated ? `cf-mitigated: ${mitigated}` : '')) return false;
    const trimmed = userText.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
    publish({
      userText,
      dailyText: await dailyRes.text(),
      rankText: await rankRes.text(),
    });
    return true;
  };

  let tries = 0;
  const loop = () => {
    void attempt()
      .then((done) => {
        if (done || tries >= 40) return;
        tries += 1;
        window.setTimeout(loop, 1500);
      })
      .catch(() => {
        if (tries >= 40) return;
        tries += 1;
        window.setTimeout(loop, 1500);
      });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loop, { once: true });
  } else {
    loop();
  }
}

export function isCfVerifyBypassTab(): boolean {
  try {
    return new URLSearchParams(location.search).get(CF_VERIFY_PARAM) === '1';
  } catch {
    return false;
  }
}

/** Names the request that actually tripped Cloudflare, instead of blaming "the background". */
export function describeCfRequest(sourceUrl?: string): string {
  const path = sourceUrl || '当前页面上的一次请求';
  let kind = '一次前台操作';
  if (/\/session\/current/i.test(path)) kind = '会话 / 过盾状态检测';
  else if (/\/topics\/timings/i.test(path)) kind = '已读状态同步';
  else if (/\/chat\//i.test(path)) kind = '后台聊天未读轮询';
  else if (/\/posts\/preview/i.test(path)) kind = '发帖预览';
  else if (/\/t\/\d+/i.test(path)) kind = '话题加载';
  return `${kind}（${path}）触发了 Cloudflare 人机验证，后台轮询与已读标记已暂停，避免误触风控。请点击「打开原站验证页」在新标签页完成勾选，通过后将自动恢复。`;
}

/**
 * Dedicated hands-off handler for `?ld_cf_verify=1` verification tabs.
 * Never mounts any theme UI or hides Cloudflare widgets; once genuine Discourse
 * loads (confirming Turnstile passed), notifies opener / other tabs cleanly.
 */
export function handleCfVerifyBypassTab(opts?: { onVerified?: () => void }): boolean {
  if (!isCfVerifyBypassTab()) return false;
  if (isCloudflareChallengeDocument() || !hasDiscourseMarkers()) {
    return true;
  }
  try {
    localStorage.setItem(CF_VERIFIED_STORAGE_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
  try {
    opts?.onVerified?.();
  } catch {
    /* ignore */
  }
  if (
    typeof document !== 'undefined' &&
    document.body &&
    !document.querySelector('[data-ld-cf-verified="1"]')
  ) {
    const done = document.createElement('div');
    done.setAttribute('data-ld-cf-verified', '1');
    done.style.cssText =
      'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483646;padding:10px 18px;border-radius:999px;background:#1a7d33;color:#fff;font:600 13px/1.3 -apple-system,BlinkMacSystemFont,"PingFang SC",system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,0.22);';
    const isAutoClose = (() => {
      try {
        return new URLSearchParams(location.search).get('ld_auto_close') === '1';
      } catch {
        return false;
      }
    })();
    done.textContent = isAutoClose
      ? '✓ Cloudflare 验证已通过，正在通知原标签页恢复并自动关闭…'
      : '✓ Cloudflare 验证已通过，已通知原标签页恢复（可关闭此标签页）';
    document.body.appendChild(done);
  }
  try {
    if (window.opener) {
      window.setTimeout(() => {
        try {
          window.close();
        } catch {
          /* ignore */
        }
      }, 650);
    }
  } catch {
    /* ignore */
  }
  return true;
}

const CF_BRIDGE_INSTALLED_KEY = '__LD_CF_BRIDGE_INSTALLED__';

/**
 * Surfaces a clean, visible verification modal whenever an in-app API request
 * gets intercepted by Cloudflare Managed Challenge. Works identically across
 * standalone userscripts AND MV3 extension content scripts.
 */
export function installCfChallengeBridge(opts?: {
  modalId?: string;
  onOpenVerify?: (verifyUrl: string) => void;
  onCleared?: () => void;
}): () => void {
  const g = globalThis as Record<string, unknown>;
  if (g[CF_BRIDGE_INSTALLED_KEY]) return () => {};
  g[CF_BRIDGE_INSTALLED_KEY] = true;

  const modalId = opts?.modalId || `${getThemeRuntime().classPrefix}-cf-modal`;

  const removeModal = () => {
    document.getElementById(modalId)?.remove();
  };

  const notifyResumed = () => {
    clearCfChallenge({ clearUpstream: true, forceNotify: true });
    removeModal();
    try {
      opts?.onCleared?.();
    } catch {
      /* ignore */
    }
  };

  const showModal = (sourceUrl?: string) => {
    if (document.getElementById(modalId) || !document.body) return;
    const isDark =
      document.documentElement.getAttribute('data-ld-theme') === 'dark' ||
      document.documentElement.getAttribute('data-theme') === 'dark';
    const verifyUrl = buildCfVerifyPageUrl();

    const layer = document.createElement('div');
    layer.id = modalId;
    layer.setAttribute('data-ld-cf-modal', '');
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', 'Cloudflare 人机验证');
    layer.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483645',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:20px',
      'background:rgba(0,0,0,0.46)',
      'backdrop-filter:blur(8px)',
      'font:400 14px/1.55 -apple-system,BlinkMacSystemFont,"PingFang SC",system-ui,sans-serif',
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'width:min(440px,100%)',
      'padding:22px 22px 18px',
      'border-radius:18px',
      `background:${isDark ? '#1c1c1e' : '#ffffff'}`,
      `color:${isDark ? '#f5f5f7' : '#1d1d1f'}`,
      `border:0.5px solid ${isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.1)'}`,
      'box-shadow:0 24px 64px rgba(0,0,0,0.34)',
    ].join(';');

    const title = document.createElement('div');
    title.textContent = '🛡️ 需要完成 Cloudflare 人机验证';
    title.style.cssText = 'font-size:16px;font-weight:700;margin-bottom:8px;';

    const desc = document.createElement('p');
    desc.textContent = describeCfRequest(sourceUrl);
    desc.style.cssText = `margin:0 0 12px;font-size:13px;color:${isDark ? '#a1a1a6' : '#5c5c61'};`;

    const statusLine = document.createElement('div');
    statusLine.style.cssText = `min-height:18px;margin:0 0 14px;font-size:12px;color:${isDark ? '#64d2ff' : '#0066cc'};`;

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;align-items:center;';

    const makeBtn = (label: string, primary: boolean, onClick: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = [
        'height:34px',
        'padding:0 14px',
        'border-radius:999px',
        'font:600 13px/1 inherit',
        'cursor:pointer',
        primary
          ? `border:none;background:${isDark ? '#0a6ed1' : '#0066cc'};color:#ffffff;`
          : `border:0.5px solid ${isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.14)'};background:transparent;color:inherit;`,
      ].join(';');
      b.addEventListener('click', onClick);
      return b;
    };

    const dismissBtn = makeBtn('暂不验证', false, () => {
      clearCfChallenge();
      removeModal();
    });

    const checkBtn = makeBtn('我已过盾，检测恢复', false, () => {
      checkBtn.disabled = true;
      statusLine.textContent = '正在检测验证状态…';
      void verifyCfSession({ clearCooldown: true, surfaceChallenge: false })
        .then((res) => {
          if (res.ok && !res.cfBlocked) {
            notifyResumed();
          } else {
            statusLine.textContent = res.cfBlocked
              ? '仍需完成 Cloudflare 勾选验证，请点击「打开原站验证页」'
              : res.error || '检测未通过，请稍后重试';
          }
        })
        .finally(() => {
          checkBtn.disabled = false;
        });
    });

    const reloadBtn = makeBtn('本页刷新', false, () => {
      clearCfChallenge({ clearUpstream: true });
      removeModal();
      window.location.reload();
    });

    const verifyAction = opts?.onOpenVerify
      ? makeBtn('打开原站验证页', true, () => {
          statusLine.textContent = '已打开原站验证标签页，完成勾选后将自动恢复…';
          opts.onOpenVerify?.(verifyUrl);
        })
      : (() => {
          const a = document.createElement('a');
          a.href = verifyUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = '打开原站验证页';
          a.style.cssText = [
            'height:34px',
            'padding:0 14px',
            'border-radius:999px',
            'font:600 13px/1 inherit',
            'display:inline-flex',
            'align-items:center',
            'text-decoration:none',
            `background:${isDark ? '#0a6ed1' : '#0066cc'}`,
            'color:#ffffff',
          ].join(';');
          a.addEventListener('click', () => {
            statusLine.textContent = '已在新标签页打开验证页，完成勾选后将自动恢复…';
          });
          return a;
        })();

    actions.append(dismissBtn, reloadBtn, checkBtn, verifyAction);
    card.append(title, desc, statusLine, actions);
    layer.append(card);
    document.body.appendChild(layer);
  };

  const unsub = subscribeCfChallenge((active, sourceUrl) => {
    if (active) showModal(sourceUrl);
    else removeModal();
  });

  const onStorage = (e: StorageEvent) => {
    if (e.key !== CF_VERIFIED_STORAGE_KEY || !e.newValue) return;
    notifyResumed();
  };
  window.addEventListener('storage', onStorage);

  return () => {
    unsub();
    window.removeEventListener('storage', onStorage);
    removeModal();
    g[CF_BRIDGE_INSTALLED_KEY] = false;
  };
}

export function bootstrapLinuxDoTheme(options: LdThemeBootstrapOptions): void {
  try {
    if (location.hostname === 'credit.linux.do') {
      installCreditPageBridge();
      return;
    }
  } catch {
    /* location may be unavailable in non-browser tests */
  }

  const runtime = getThemeRuntime();
  const { loadSettings, saveSettings, mountApp, flushStorage } = options;

  const classPrefix = options.classPrefix || runtime.classPrefix;
  const mountId = options.mountId || runtime.mountId;
  const lightBg = options.lightBg || runtime.colors.light;
  const darkBg = options.darkBg || runtime.colors.dark;
  const menuToggleLabel = options.menuToggleLabel || runtime.menu.toggleLabel;

  const prepaintClass = `${classPrefix}-prepaint`;
  const activeClass = `${classPrefix}-active`;
  const prepaintStyleId = `${classPrefix}-prepaint-css`;

  let failsafeTimer: number | null = null;
  let prepaintObserver: MutationObserver | null = null;
  let cfWatchObserver: MutationObserver | null = null;

  const clearPrePaint = (stripAll = false): void => {
    if (failsafeTimer !== null) {
      window.clearTimeout(failsafeTimer);
      failsafeTimer = null;
    }
    if (prepaintObserver !== null) {
      prepaintObserver.disconnect();
      prepaintObserver = null;
    }
    if (cfWatchObserver !== null) {
      cfWatchObserver.disconnect();
      cfWatchObserver = null;
    }
    const html = document.documentElement;
    html?.classList.remove(prepaintClass);
    if (stripAll) {
      html?.classList.remove(activeClass);
      document.getElementById(prepaintStyleId)?.remove();
    }
  };

  /**
   * Installs Zero-FOUC hide rules scoped STRICTLY to Discourse's native shell
   * containers (`section#main`, `#d-splash`, `.d-modal`, `#discourse-modal`).
   *
   * Never uses a wildcard `body > *` hide rule: on Cloudflare Managed Challenge
   * pages, hiding Turnstile's container with `visibility: hidden` / `opacity: 0`
   * breaks Cloudflare's visibility & anti-tamper checks and traps users in an
   * unpassable challenge loop.
   */
  const ensurePrepaintStyle = (): void => {
    if (document.getElementById(prepaintStyleId)) return;
    const style = document.createElement('style');
    style.id = prepaintStyleId;
    const prepaintSelectors = DISCOURSE_NATIVE_SHELL_SELECTORS.map(
      (s) => `html.${prepaintClass} ${s}`
    ).join(',');
    style.textContent =
      `${prepaintSelectors}{opacity:0!important;visibility:hidden!important}` +
      `html.${activeClass},html.${activeClass} body{background:${lightBg}!important;background-image:none!important}` +
      `html.${activeClass}[data-ld-theme="dark"],html.${activeClass}[data-ld-theme="dark"] body{background:${darkBg}!important;background-image:none!important}` +
      buildNativeShellHideCss(`html.${activeClass}`);
    (document.head || document.documentElement).appendChild(style);
  };

  /** Hints the browser to warm TLS for LINUX DO's static image/sticker CDN early. */
  const ensureCdnPreconnect = (): void => {
    const head = document.head;
    if (!head || head.querySelector('link[rel="preconnect"][href="https://cdn3.ldstatic.com"]')) return;
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = 'https://cdn3.ldstatic.com';
    link.crossOrigin = 'anonymous';
    head.appendChild(link);
  };

  const applyToHtml = (settings: LdSettings): boolean => {
    const html = document.documentElement;
    if (!html) return false;
    if (isCloudflareChallengeDocument()) {
      clearPrePaint(true);
      return true;
    }
    html.setAttribute('data-ld-theme', resolveTheme(settings.theme));
    html.classList.toggle('ld-low-memory', Boolean(settings.lowMemoryMode));
    html.classList.add(prepaintClass);
    ensurePrepaintStyle();

    // Watch <head>/<body> mutations during initial parse so the very first
    // Cloudflare challenge <title> or `/cdn-cgi/challenge-platform` script
    // immediately aborts prepaint before Turnstile renders.
    if (!cfWatchObserver) {
      cfWatchObserver = new MutationObserver(() => {
        if (isCloudflareChallengeDocument()) {
          clearPrePaint(true);
        }
      });
      cfWatchObserver.observe(html, { childList: true, subtree: true });
    }

    failsafeTimer = window.setTimeout(() => {
      if (isCloudflareChallengeDocument()) {
        clearPrePaint(true);
        return;
      }
      const isDiscourse = Boolean(
        document.querySelector('meta[name="generator"][content*="Discourse"]') ||
          document.querySelector('section#main') ||
          document.querySelector('meta[name="csrf-token"]')
      );
      clearPrePaint(!isDiscourse);
    }, 2_200);
    return true;
  };

  const installPrePaintGuard = (): void => {
    if (window.top !== window.self) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    if (isCfVerifyBypassTab() || isCloudflareChallengeDocument()) return;
    if (!isSupportedThemeRoute(location.pathname)) return;

    const settings = loadSettings();
    if (!settings.enabled) return;

    if (!applyToHtml(settings)) {
      const observer = new MutationObserver(() => {
        if (applyToHtml(settings)) {
          observer.disconnect();
          if (prepaintObserver === observer) prepaintObserver = null;
        }
      });
      prepaintObserver = observer;
      observer.observe(document, { childList: true });
    }
  };

  /**
   * Unobtrusive floating return pill mounted ONLY on native pass-through pages
   * (e.g. `/apps/<uuid>` mini-app sandbox, `/boards`, `/upcoming-events`,
   * `/pub/resources`) so users keep full native plugin fidelity and can jump
   * back into the themed shell in one click.
   */
  const mountNativeBridge = (settings: LdSettings): void => {
    const bridgeId = `${classPrefix}-native-bridge`;
    if (document.getElementById(bridgeId)) return;
    const isDark = resolveTheme(settings.theme) === 'dark';
    const wrap = document.createElement('div');
    wrap.id = bridgeId;
    wrap.setAttribute('data-ld-native-bridge', '');
    wrap.style.cssText = [
      'position:fixed',
      'right:16px',
      'bottom:calc(16px + env(safe-area-inset-bottom,0px))',
      'z-index:99995',
      'display:inline-flex',
      'align-items:center',
      'gap:6px',
      'height:36px',
      'padding:0 6px 0 12px',
      'border-radius:999px',
      `background:${isDark ? 'rgba(28,28,32,0.92)' : 'rgba(255,255,255,0.94)'}`,
      `color:${isDark ? '#f5f5f7' : '#1d1d1f'}`,
      `border:0.5px solid ${isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)'}`,
      'box-shadow:0 8px 28px rgba(0,0,0,0.2)',
      'backdrop-filter:saturate(180%) blur(18px)',
      'font:500 12.5px/1 -apple-system,BlinkMacSystemFont,"PingFang SC",system-ui,sans-serif',
    ].join(';');

    const link = document.createElement('a');
    link.href = '/latest';
    link.textContent = `← 返回 ${runtime.displayName}`;
    link.style.cssText = 'color:inherit;text-decoration:none;white-space:nowrap;';
    link.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.assign('/latest');
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', '隐藏返回胶囊');
    closeBtn.style.cssText = [
      'width:24px',
      'height:24px',
      'border:0',
      'border-radius:999px',
      'background:transparent',
      'color:inherit',
      'opacity:0.65',
      'cursor:pointer',
      'font:inherit',
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
    ].join(';');
    closeBtn.addEventListener('click', () => wrap.remove());

    wrap.append(link, closeBtn);
    document.body.appendChild(wrap);

    const watchRouteReturn = () => {
      if (isSupportedThemeRoute(location.pathname) && !document.getElementById(mountId)) {
        window.location.reload();
      }
    };
    window.addEventListener('popstate', watchRouteReturn);
    const origPush = history.pushState.bind(history);
    history.pushState = function patchedPushState(...args) {
      origPush(...args);
      watchRouteReturn();
    };
  };

  const isDiscourseDocument = (): boolean => {
    if (window.top !== window.self) return false;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return false;
    if (isExcludedPath(location.pathname)) return false;
    if (!hasDiscourseMarkers()) return false;
    return true;
  };

  let menuRegistered = false;
  const registerMenu = (): void => {
    if (menuRegistered) return;
    menuRegistered = true;
    try {
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand(menuToggleLabel, () => {
          const current = loadSettings();
          saveSettings({ ...current, enabled: !current.enabled });
          flushStorage?.();
          location.reload();
        });
      }
    } catch {
      // menu registration is optional
    }
  };

  const bootstrap = (): void => {
    // Dedicated native Cloudflare verification window: never mount theme UI;
    // once Discourse loads (meaning Turnstile succeeded), signal the opener tab
    // and close automatically.
    if (isCfVerifyBypassTab()) {
      clearPrePaint(true);
      handleCfVerifyBypassTab();
      return;
    }

    if (!isDiscourseDocument()) {
      clearPrePaint(true);
      return;
    }

    registerMenu();

    const settings = loadSettings();
    if (!settings.enabled) {
      clearPrePaint(true);
      return;
    }

    if (!isSupportedThemeRoute(location.pathname)) {
      clearPrePaint(true);
      mountNativeBridge(settings);
      return;
    }
    if (document.getElementById(mountId)) {
      document.documentElement.classList.add(activeClass);
      ensurePrepaintStyle();
      clearPrePaint(false);
      return;
    }

    // Only activate full-screen canvas hide + CDN preconnect once we've
    // confirmed this document is genuine Discourse (never a CF challenge page).
    document.documentElement.classList.add(activeClass);
    neutralizeNativeReaderMode();
    ensurePrepaintStyle();
    ensureCdnPreconnect();

    const host = document.createElement('div');
    host.id = mountId;
    document.body.appendChild(host);
    try {
      mountApp(host);
    } catch (err) {
      console.error(`[${runtime.id}] mount failed`, err);
      clearPrePaint(true);
      host.remove();
      return;
    }
    installCfChallengeBridge({ modalId: `${classPrefix}-cf-modal` });
    requestAnimationFrame(() => clearPrePaint(false));
  };

  if (flushStorage) {
    const tagged = flushStorage as (() => void) & { __ldFlushHooked?: boolean };
    if (!tagged.__ldFlushHooked) {
      tagged.__ldFlushHooked = true;
      window.addEventListener('pagehide', flushStorage);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushStorage();
      });
    }
  }

  installPrePaintGuard();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
