/* ==========================================================================
   Feishu / Lark Cloud Docs HostSiteAdapter
   - Matches ANY tenant subdomain: *.feishu.cn, *.larkoffice.com, *.larksuite.com
     (excluding /next/messenger which is handled by the Feishu Chat adapter).
   - Injects a subtle Feishu-native sidebar entry ("共享备忘") and uses the
     3-Tier Resilient Slot Engine to take over ONLY the right workspace canvas
     (keeping real Feishu topbar, left Drive/Wiki tree, URL bar & favicon).
   ========================================================================== */

import type { HostSiteAdapter } from '../types';
import { acquireResilientSlot, type SlotHandle } from '../slot-engine';

const NAV_ATTR = 'data-ld-feishu-doc-nav';
const SLOT_ID = 'ld-feishu-doc-slot';

export function isFeishuDomain(hostname: string): boolean {
  return /(^|\.)(feishu\.cn|larkoffice\.com|larksuite\.com)$/i.test(hostname);
}

function findFeishuSidebarNav(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('.workspace-main-sidebar .scroll-right-padding') ||
    document.querySelector<HTMLElement>('.workspace-next-sidebar-container .scroll-right-padding') ||
    document.querySelector<HTMLElement>('.workspace-main-sidebar') ||
    document.querySelector<HTMLElement>('.vmok-sidebar-container') ||
    document.querySelector<HTMLElement>('[data-testid="sidebar-nav"]') ||
    document.querySelector<HTMLElement>('aside nav') ||
    document.querySelector<HTMLElement>('aside ul') ||
    document.querySelector<HTMLElement>('[class*="sidebar" i] ul') ||
    document.querySelector<HTMLElement>('nav[aria-label]') ||
    document.querySelector<HTMLElement>('aside')
  );
}

function findFeishuWorkspaceMain(): HTMLElement | null {
  const candidates = [
    '.home-main-list-container',
    '.app-main.main__content',
    '.main__content',
    '[data-testid="drive-main"]',
    '[data-testid="wiki-content"]',
    '.drive-main-container',
    '.wiki-content-container',
    '.docx-editor-container',
    '.bear-web-x-container',
    'main[role="main"]',
    'main',
  ];
  for (const sel of candidates) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width >= 400 && r.height >= 260) return el;
    }
  }
  return null;
}

export function createFeishuDocsAdapter(): HostSiteAdapter {
  let slotHandle: SlotHandle | null = null;

  return {
    id: 'feishu-docs',
    chunkPath: 'hosts/feishu.js',

    matches(loc: Location): boolean {
      if (!isFeishuDomain(loc.hostname)) return false;
      return !/^\/next\/messenger/i.test(loc.pathname);
    },

    isEnabled(cfg) {
      return cfg.feishuDocsEnabled;
    },

    syncNavTrigger({ enabled, showNavTab, active, config, onToggle }) {
      const existing = document.querySelector<HTMLButtonElement>(`[${NAV_ATTR}="1"]`);
      if (!enabled || !showNavTab) {
        existing?.remove();
        return;
      }

      const nav = findFeishuSidebarNav();
      if (!nav) return;

      const label = config.feishuDocsNavLabel || '共享备忘';
      let item = existing;
      if (!item || !nav.contains(item)) {
        existing?.remove();
        item = document.createElement('button');
        item.type = 'button';
        item.setAttribute(NAV_ATTR, '1');
        item.style.cssText =
          'display:flex;align-items:center;gap:10px;width:calc(100% - 16px);margin:2px 8px;' +
          'height:36px;padding:0 12px;border:0;border-radius:6px;background:transparent;' +
          'color:#1f2329;font:inherit;font-size:14px;cursor:pointer;text-align:left;' +
          'transition:background 0.12s,color 0.12s;box-sizing:border-box;';
        item.innerHTML =
          `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;opacity:0.85">` +
          `<path d="M6 3h8l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/>` +
          `<path d="M14 3v5h5M8 13h8M8 17h6"/></svg>` +
          `<span data-ld-nav-text="1" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>`;
        item.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        });
        nav.appendChild(item);
      }

      const span = item.querySelector<HTMLElement>('[data-ld-nav-text="1"]');
      if (span) span.textContent = label;
      item.style.background = active ? 'rgba(51, 112, 255, 0.12)' : 'transparent';
      item.style.color = active ? '#3370ff' : 'inherit';
      item.style.fontWeight = active ? '600' : '400';
    },

    acquireSlot(): HTMLElement | null {
      if (slotHandle && slotHandle.el.isConnected) return slotHandle.el;
      slotHandle = acquireResilientSlot({
        slotId: SLOT_ID,
        findContainer: findFeishuWorkspaceMain,
        geometricDefaults: { top: 64, left: 300, right: 0, bottom: 0 },
        backgroundFallback: '#ffffff',
      });
      return slotHandle.el;
    },

    restoreSlot(): void {
      slotHandle?.restore();
      slotHandle = null;
    },
  };
}
