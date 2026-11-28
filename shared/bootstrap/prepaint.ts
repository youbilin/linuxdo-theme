/* ==========================================================================
   Shared Zero-FOUC Pre-Paint Guard & Theme Bootstrapper for LINUX DO (Discourse)
   - Runs synchronously at @run-at document-start BEFORE first browser paint
   - Hides Discourse Ember app (`section#main`) cleanly with 2.2s failsafe
   - Automatically backs off on login/auth/admin/chat/Cloudflare challenge pages
   ========================================================================== */

import type { LdSettings } from '../types/discourse';
import { isExcludedPath, resolveTheme } from '../router/routes';

declare function GM_registerMenuCommand(caption: string, onClick: () => void): void;

export interface LdThemeBootstrapOptions {
  classPrefix: string;
  mountId: string;
  lightBg: string;
  darkBg: string;
  menuToggleLabel: string;
  loadSettings: () => LdSettings;
  saveSettings: (next: LdSettings) => void;
  mountApp: (host: HTMLElement) => void;
}

export function bootstrapLinuxDoTheme(options: LdThemeBootstrapOptions): void {
  const {
    classPrefix,
    mountId,
    lightBg,
    darkBg,
    menuToggleLabel,
    loadSettings,
    saveSettings,
    mountApp,
  } = options;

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

  const installPrePaintGuard = (): void => {
    if (window.top !== window.self) return;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    if (isExcludedPath(location.pathname)) return;

    const settings = loadSettings();
    if (!settings.enabled) return;

    const applyToHtml = (): boolean => {
      const html = document.documentElement;
      if (!html) return false;
      const theme = resolveTheme(settings.theme);
      html.setAttribute('data-ld-theme', theme);
      html.classList.add(prepaintClass, activeClass);

      if (!document.getElementById(prepaintStyleId)) {
        const s = document.createElement('style');
        s.id = prepaintStyleId;
        s.textContent = `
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
        (document.head || html).appendChild(s);
      }

      failsafeTimer = window.setTimeout(() => {
        const isDiscourse = Boolean(
          document.getElementById(mountId) ||
            document.querySelector('meta[name="generator"][content*="Discourse"]') ||
            document.querySelector('section#main')
        );
        clearPrePaint(!isDiscourse);
      }, 2200);
      return true;
    };

    if (!applyToHtml()) {
      const mo = new MutationObserver(() => {
        if (applyToHtml()) {
          mo.disconnect();
          if (prepaintObserver === mo) prepaintObserver = null;
        }
      });
      prepaintObserver = mo;
      mo.observe(document, { childList: true });
    }
  };

  const shouldSkipMount = (): boolean => {
    if (window.top !== window.self) return true;
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return true;
    if (isExcludedPath(location.pathname)) return true;

    // Back off immediately on Cloudflare challenge / interstitial pages
    if (
      document.title.includes('Just a moment') ||
      document.title.includes('请稍候') ||
      document.getElementById('challenge-running') ||
      document.getElementById('challenge-form')
    ) {
      return true;
    }

    const isDiscourse = Boolean(
      document.querySelector('meta[name="generator"][content*="Discourse"]') ||
        document.querySelector('section#main') ||
        document.querySelector('meta[name="csrf-token"]')
    );
    return !isDiscourse;
  };

  const bootstrap = (): void => {
    if (shouldSkipMount()) {
      clearPrePaint(true);
      return;
    }
    if (document.getElementById(mountId)) {
      clearPrePaint(false);
      return;
    }

    try {
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand(menuToggleLabel, () => {
          const current = loadSettings();
          saveSettings({ ...current, enabled: !current.enabled });
          location.reload();
        });
      }
    } catch {
      // ignore
    }

    const host = document.createElement('div');
    host.id = mountId;
    document.body.appendChild(host);
    mountApp(host);
    requestAnimationFrame(() => clearPrePaint(false));
  };

  installPrePaintGuard();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
