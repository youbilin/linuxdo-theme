/* ==========================================================================
   Shared Zero-FOUC Pre-Paint Guard & Theme Bootstrapper for LINUX DO (Discourse)
   - Runs synchronously at @run-at document-start BEFORE the first paint
   - Hides the native Ember app until the theme is mounted (2.2s failsafe)
   - Backs off on login/auth/admin/preferences/Cloudflare challenge pages
   - Runtime config comes from the theme manifest, so this file has no
     hardcoded theme id, mount id or storage prefix
   ========================================================================== */

import type { LdSettings } from '../types/discourse';
import { isExcludedPath, resolveTheme } from '../router/routes';
import { getThemeRuntime } from '../theme/runtime';

declare function GM_registerMenuCommand(caption: string, onClick: () => void): void;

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
    style.textContent = `
      html.${prepaintClass},
      html.${prepaintClass} body {
        background: ${lightBg} !important;
        background-image: none !important;
      }
      html.${prepaintClass}[data-ld-theme="dark"],
      html.${prepaintClass}[data-ld-theme="dark"] body {
        background: ${darkBg} !important;
        background-image: none !important;
      }
      html.${prepaintClass} body > *:not(#${mountId}) {
        opacity: 0 !important;
        visibility: hidden !important;
      }
      html.${activeClass} body > section#main,
      html.${activeClass} body > .d-modal,
      html.${activeClass} body > #d-splash {
        display: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  };

  const applyToHtml = (settings: LdSettings): boolean => {
    const html = document.documentElement;
    if (!html) return false;
    html.setAttribute('data-ld-theme', resolveTheme(settings.theme));
    html.classList.toggle('ld-low-memory', Boolean(settings.lowMemoryMode));
    html.classList.add(prepaintClass, activeClass);
    ensurePrepaintStyle();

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
    if (isExcludedPath(location.pathname)) return;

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

  const shouldSkipMount = (): boolean => {
    if (window.top !== window.self) return true;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return true;
    if (isExcludedPath(location.pathname)) return true;

    if (
      document.title.includes('Just a moment') ||
      document.title.includes('请稍候') ||
      document.getElementById('challenge-running') ||
      document.getElementById('challenge-form')
    ) {
      return true;
    }

    return !(
      document.querySelector('meta[name="generator"][content*="Discourse"]') ||
      document.querySelector('section#main') ||
      document.querySelector('meta[name="csrf-token"]')
    );
  };

  const registerMenu = (): void => {
    try {
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand(menuToggleLabel, () => {
          const current = loadSettings();
          saveSettings({ ...current, enabled: !current.enabled });
          location.reload();
        });
      }
    } catch {
      // menu registration is optional
    }
  };

  const bootstrap = (): void => {
    const settings = loadSettings();
    if (!settings.enabled) {
      clearPrePaint(true);
      return;
    }
    if (shouldSkipMount()) {
      clearPrePaint(true);
      return;
    }
    if (document.getElementById(mountId)) {
      // Another instance (bookmarklet/dev reload) already mounted.
      document.documentElement.classList.add(activeClass);
      ensurePrepaintStyle();
      clearPrePaint(false);
      return;
    }

    registerMenu();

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
    window.addEventListener('pagehide', flushStorage);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushStorage();
    });
  }

  installPrePaintGuard();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
