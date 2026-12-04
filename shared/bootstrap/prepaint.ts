/* ==========================================================================
   Shared Zero-FOUC Pre-Paint Guard & Theme Bootstrapper for LINUX DO (Discourse)
   - Runs synchronously at @run-at document-start BEFORE the first paint
   - Hides the native Ember app until the theme is mounted (2.2s failsafe)
   - Backs off on login/auth/admin/preferences/Cloudflare challenge pages
   - Runtime config comes from the theme manifest, so this file has no
     hardcoded theme id, mount id or storage prefix
   ========================================================================== */

import type { LdSettings } from '../types/discourse';
import type {} from '../types/gm';
import { isExcludedPath, isSupportedThemeRoute, resolveTheme } from '../router/routes';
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

export function bootstrapLinuxDoTheme(options: LdThemeBootstrapOptions): void {
  const runtime = getThemeRuntime();
  const {
    loadSettings,
    saveSettings,
    mountApp,
    flushStorage,
  } = options;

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

  const clearPrePaint = (stripAll = false): void => {
    if (failsafeTimer !== null) {
      window.clearTimeout(failsafeTimer);
      failsafeTimer = null;
    }
    if (prepaintObserver !== null) {
      prepaintObserver.disconnect();
      prepaintObserver = null;
    }
    const html = document.documentElement;
    html.classList.remove(prepaintClass);
    if (stripAll) {
      html.classList.remove(activeClass);
      document.getElementById(prepaintStyleId)?.remove();
    }
  };

  /** (Re)installs the stylesheet; also required for the `activeClass` hide rules. */
  const ensurePrepaintStyle = (): void => {
    if (document.getElementById(prepaintStyleId)) return;
    const style = document.createElement('style');
    style.id = prepaintStyleId;
    style.textContent =
      `html.${prepaintClass},html.${prepaintClass} body{background:${lightBg}!important;background-image:none!important}` +
      `html.${prepaintClass}[data-ld-theme="dark"],html.${prepaintClass}[data-ld-theme="dark"] body{background:${darkBg}!important;background-image:none!important}` +
      `html.${prepaintClass} body>*:not(#${mountId}){opacity:0!important;visibility:hidden!important}` +
      `html.${activeClass} body>section#main,html.${activeClass} body>.d-modal,html.${activeClass} body>#d-splash{display:none!important}`;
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
    html.setAttribute('data-ld-theme', resolveTheme(settings.theme));
    html.classList.toggle('ld-low-memory', Boolean(settings.lowMemoryMode));
    html.classList.add(prepaintClass, activeClass);
    ensurePrepaintStyle();
    ensureCdnPreconnect();

    failsafeTimer = window.setTimeout(() => {
      const isDiscourse = Boolean(
        document.querySelector('meta[name="generator"][content*="Discourse"]') ||
          document.querySelector('section#main') ||
          document.querySelector('meta[name="csrf-token"]')
      );
      // If this is Discourse, keep the active class: the theme is still coming.
      // Stripping it here was the cause of native + themed UI double-rendering
      // on slow connections.
      clearPrePaint(!isDiscourse);
    }, 2_200);
    return true;
  };

  const installPrePaintGuard = (): void => {
    if (window.top !== window.self) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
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
    link.style.cssText = `color:inherit;text-decoration:none;white-space:nowrap;`;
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

    // If native Ember SPA navigates back to a supported theme route (e.g. clicking
    // the Discourse header logo `/` or a topic link `/t/...`), reload cleanly so
    // the themed shell takes over seamlessly.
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

    if (
      document.title.includes('Just a moment') ||
      document.title.includes('请稍候') ||
      document.getElementById('challenge-running') ||
      document.getElementById('challenge-form')
    ) {
      return false;
    }

    return Boolean(
      document.querySelector('meta[name="generator"][content*="Discourse"]') ||
        document.querySelector('section#main') ||
        document.querySelector('meta[name="csrf-token"]')
    );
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
    if (!isDiscourseDocument()) {
      clearPrePaint(true);
      return;
    }

    // Always register the GM toggle menu on valid Discourse pages, even when
    // disabled — otherwise turning a theme off removes the only way to turn it
    // back on from Tampermonkey.
    registerMenu();

    const settings = loadSettings();
    if (!settings.enabled) {
      clearPrePaint(true);
      return;
    }

    // Unhandled Discourse plugin/sub-routes (`/apps/<uuid>`, `/boards`,
    // `/upcoming-events`, `/pub/resources`, `/u/*/activity/drafts`, …) pass
    // straight through natively with an unobtrusive return pill.
    if (!isSupportedThemeRoute(location.pathname)) {
      clearPrePaint(true);
      mountNativeBridge(settings);
      return;
    }
    if (document.getElementById(mountId)) {
      // Another instance (bookmarklet/dev reload) already mounted.
      document.documentElement.classList.add(activeClass);
      ensurePrepaintStyle();
      clearPrePaint(false);
      return;
    }

    // Re-assert the hide rule even if the failsafe stripped it before the
    // page was recognisable as Discourse.
    document.documentElement.classList.add(activeClass);
    ensurePrepaintStyle();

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
    requestAnimationFrame(() => clearPrePaint(false));
  };

  if (flushStorage) {
    // Avoid duplicate pagehide/visibilitychange registration when the caller passes
    // storage.ts's already-hooked flush function (or bootstrap runs twice in dev).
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
