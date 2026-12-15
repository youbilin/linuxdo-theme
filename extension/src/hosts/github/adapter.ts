/* ==========================================================================
   GitHub HostSiteAdapter
   - Default dormant: zero visual change except an optional subtle Primer-native
     "Notes" tab appended to GitHub's repo UnderlineNav (can be hidden in settings).
   - Non-destructive slot takeover: hides native `<main>` children via a scoped
     CSS attribute (`data-ld-gh-hidden="1"`) so GitHub's Turbo SPA DOM stays 100%
     intact and restores in 0ms on Boss Key / Esc / Alt+M / native nav click.
   ========================================================================== */

import type { HostSiteAdapter } from '../types';

const NAV_TAB_ATTR = 'data-ld-gh-nav-tab';
const SLOT_ID = 'ld-gh-host-slot';
const HIDE_STYLE_ID = 'ld-gh-native-hide-style';

function ensureHideStyle(): void {
  if (document.getElementById(HIDE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = HIDE_STYLE_ID;
  style.textContent = `[data-ld-gh-hidden="1"] { display: none !important; }`;
  (document.head || document.documentElement).appendChild(style);
}

function findGitHubMain(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('main#js-repo-pjax-container') ||
    document.querySelector<HTMLElement>('main[data-turbo-body]') ||
    document.querySelector<HTMLElement>('main') ||
    document.querySelector<HTMLElement>('.application-main')
  );
}

function findGitHubNavList(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('nav[aria-label="Repository"] ul.UnderlineNav-body') ||
    document.querySelector<HTMLElement>('ul.UnderlineNav-body') ||
    document.querySelector<HTMLElement>('nav.UnderlineNav ul')
  );
}

export function createGitHubAdapter(): HostSiteAdapter {
  let hiddenNodes: HTMLElement[] = [];
  let slotEl: HTMLElement | null = null;

  return {
    id: 'github',
    chunkPath: 'hosts/github.js',

    matches(loc: Location): boolean {
      return /(^|\.)github\.com$/i.test(loc.hostname);
    },

    isEnabled(cfg) {
      return cfg.githubEnabled;
    },

    syncNavTrigger({ enabled, showNavTab, active, config, onToggle }) {
      const existing = document.querySelector<HTMLElement>(`[${NAV_TAB_ATTR}="1"]`);
      if (!enabled || !showNavTab || !config.githubShowNavTab) {
        existing?.remove();
        return;
      }

      const ul = findGitHubNavList();
      if (!ul) return;

      let li = existing;
      if (!li || !ul.contains(li)) {
        existing?.remove();
        li = document.createElement('li');
        li.className = 'd-inline-flex';
        li.setAttribute(NAV_TAB_ATTR, '1');

        const btn = document.createElement('a');
        btn.href = '#notes';
        btn.className = 'UnderlineNav-item no-wrap js-responsive-underlinenav-item';
        btn.setAttribute('role', 'button');
        btn.innerHTML =
          `<svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16" fill="currentColor" class="octicon UnderlineNav-octicon d-none d-sm-inline">` +
          `<path d="M0 1.75A.75.75 0 0 1 .75 1h4.253c1.227 0 2.317.59 3 1.501A3.743 3.743 0 0 1 11.006 1h4.245a.75.75 0 0 1 .75.75v10.5a.75.75 0 0 1-.75.75h-4.507a2.25 2.25 0 0 0-1.591.659l-.622.621a.75.75 0 0 1-1.06 0l-.622-.621A2.25 2.25 0 0 0 5.258 13H.75a.75.75 0 0 1-.75-.75Zm7.251 10.324.004-5.073-.002-2.253A2.25 2.25 0 0 0 5.003 2.5H1.5v9h3.757a3.75 3.75 0 0 1 1.994.574ZM8.755 4.75l-.004 7.322a3.752 3.752 0 0 1 1.992-.572H14.5v-9h-3.495a2.25 2.25 0 0 0-2.25 2.25Z"></path>` +
          `</svg>` +
          `<span data-content="Notes">Notes</span>`;
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        });
        li.appendChild(btn);
        ul.appendChild(li);
      }

      const anchor = li.querySelector('a');
      if (anchor) {
        anchor.classList.toggle('selected', active);
        anchor.setAttribute('aria-current', active ? 'page' : 'false');
      }
    },

    acquireSlot(): HTMLElement | null {
      const main = findGitHubMain();
      if (!main) return null;
      ensureHideStyle();

      // Already acquired
      if (slotEl && slotEl.isConnected) return slotEl;

      hiddenNodes = [];
      for (const child of Array.from(main.children)) {
        if (child instanceof HTMLElement && child.id !== SLOT_ID) {
          if (child.getAttribute('data-ld-gh-hidden') !== '1') {
            child.setAttribute('data-ld-gh-hidden', '1');
            hiddenNodes.push(child);
          }
        }
      }

      slotEl = document.createElement('div');
      slotEl.id = SLOT_ID;
      main.appendChild(slotEl);
      return slotEl;
    },

    restoreSlot(): void {
      if (slotEl) {
        slotEl.remove();
        slotEl = null;
      }
      for (const node of hiddenNodes) {
        if (node.isConnected) node.removeAttribute('data-ld-gh-hidden');
      }
      hiddenNodes = [];
      document.querySelectorAll<HTMLElement>('[data-ld-gh-hidden="1"]').forEach((el) => {
        el.removeAttribute('data-ld-gh-hidden');
      });
    },
  };
}
