/* ==========================================================================
   Tencent Docs / WeCom Docs HostSiteAdapter
   - Matches: docs.qq.com, *.docs.qq.com, doc.weixin.qq.com
   - Auto-resolves mode from pathname:
       /sheet*   -> 'sheet'   (injects Sheet_Notes in bottom sheet bar, hides <canvas> viewport)
       /doc*     -> 'doc'     (Word A4 paper canvas inside real Tencent Doc editor chrome)
       /aio*     -> 'doc'     (Smart Canvas / Doc view)
       /desktop* -> 'desktop' (Drive file grid inside real Tencent Docs desktop chrome)
   ========================================================================== */

import type { HostSiteAdapter } from '../types';
import { acquireResilientSlot, type SlotHandle } from '../slot-engine';

const NAV_ATTR = 'data-ld-tencent-nav';
const SLOT_ID = 'ld-tencent-slot';

export function resolveTencentVariant(pathname: string): 'sheet' | 'doc' | 'desktop' {
  if (/^\/sheet/i.test(pathname)) return 'sheet';
  if (/^\/(doc|aio|mind|form)/i.test(pathname)) return 'doc';
  return 'desktop';
}

function findTencentSheetBar(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('.docs-tab-bar-scrollable-scroller') ||
    document.querySelector<HTMLElement>('.docs-tab-bar') ||
    document.querySelector<HTMLElement>('#statusbar-tab-bar-container') ||
    document.querySelector<HTMLElement>('[data-testid="sheet-tab-bar"]') ||
    document.querySelector<HTMLElement>('.sheetbar-tabs') ||
    document.querySelector<HTMLElement>('[class*="sheet-bar" i]') ||
    document.querySelector<HTMLElement>('[class*="sheetbar" i]') ||
    document.querySelector<HTMLElement>('footer [role="tablist"]')
  );
}

function findTencentSidebarNav(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('.desktop-nav-overflow') ||
    document.querySelector<HTMLElement>('aside.desktop-sidebar-nav') ||
    document.querySelector<HTMLElement>('[data-testid="desktop-nav"]') ||
    document.querySelector<HTMLElement>('aside nav') ||
    document.querySelector<HTMLElement>('aside ul') ||
    document.querySelector<HTMLElement>('[class*="sidebar" i] ul') ||
    document.querySelector<HTMLElement>('aside')
  );
}

function findTencentCanvasContainer(variant: 'sheet' | 'doc' | 'desktop'): HTMLElement | null {
  if (variant === 'desktop') {
    const desktopMain =
      document.querySelector<HTMLElement>('main.desktop-layout-main-pc') ||
      document.querySelector<HTMLElement>('.desktop-layout-main-inner-pc');
    if (desktopMain) {
      const r = desktopMain.getBoundingClientRect();
      if (r.width >= 420 && r.height >= 260) return desktopMain;
    }
  }
  const sels = [
    '#grid-root',
    '#workbench-content-container',
    '[data-testid="canvas-container"]',
    '[data-testid="doc-editor"]',
    '[data-testid="desktop-main"]',
    '.alloy-editor-container',
    '.doc-editor-container',
    'main',
  ];
  for (const s of sels) {
    const el = document.querySelector<HTMLElement>(s);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width >= 420 && r.height >= 260) return el;
    }
  }
  if (variant === 'sheet') {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas');
    if (canvas) {
      let cur: HTMLElement | null = canvas.parentElement;
      while (cur && cur !== document.body) {
        const r = cur.getBoundingClientRect();
        if (r.width >= 500 && r.height >= 260) return cur;
        cur = cur.parentElement;
      }
    }
  }
  return null;
}

export function createTencentDocsAdapter(): HostSiteAdapter {
  let slotHandle: SlotHandle | null = null;

  return {
    id: 'tencent-docs',
    chunkPath: 'hosts/tencent.js',

    matches(loc: Location): boolean {
      return /(^|\.)docs\.qq\.com$/i.test(loc.hostname) || /^doc\.weixin\.qq\.com$/i.test(loc.hostname);
    },

    isEnabled(cfg) {
      return cfg.tencentDocsEnabled;
    },

    resolveVariant(loc: Location): string {
      return resolveTencentVariant(loc.pathname);
    },

    syncNavTrigger({ enabled, showNavTab, active, config, onToggle }) {
      const existing = document.querySelector<HTMLButtonElement>(`[${NAV_ATTR}="1"]`);
      if (!enabled || !showNavTab) {
        existing?.remove();
        return;
      }

      const variant = resolveTencentVariant(location.pathname);
      const hostBar = variant === 'sheet' ? findTencentSheetBar() : findTencentSidebarNav();
      if (!hostBar) return;

      const label = variant === 'sheet' ? config.tencentSheetLabel || 'Sheet_Notes' : '共享备忘';
      let item = existing;
      if (!item || !hostBar.contains(item)) {
        existing?.remove();
        item = document.createElement('button');
        item.type = 'button';
        item.setAttribute(NAV_ATTR, '1');
        if (variant === 'sheet') {
          item.style.cssText =
            'height:26px;padding:0 12px;margin-left:4px;border:0;border-bottom:2px solid transparent;' +
            'background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap;';
        } else {
          item.style.cssText =
            'display:flex;align-items:center;gap:8px;width:calc(100% - 16px);margin:4px 8px;' +
            'height:34px;padding:0 10px;border:0;border-radius:6px;background:transparent;' +
            'color:inherit;font:inherit;font-size:13px;cursor:pointer;text-align:left;';
        }
        item.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        });
        hostBar.appendChild(item);
      }

      item.textContent = label;
      if (variant === 'sheet') {
        item.style.borderBottomColor = active ? '#1e6fff' : 'transparent';
        item.style.color = active ? '#1e6fff' : 'inherit';
        item.style.fontWeight = active ? '600' : '400';
      } else {
        item.style.background = active ? 'rgba(30, 111, 255, 0.1)' : 'transparent';
        item.style.color = active ? '#1e6fff' : 'inherit';
        item.style.fontWeight = active ? '600' : '400';
      }
    },

    acquireSlot(): HTMLElement | null {
      if (slotHandle && slotHandle.el.isConnected) return slotHandle.el;
      const variant = resolveTencentVariant(location.pathname);
      slotHandle = acquireResilientSlot({
        slotId: SLOT_ID,
        findContainer: () => findTencentCanvasContainer(variant),
        geometricDefaults:
          variant === 'sheet'
            ? { top: 41, left: 0, right: 0, bottom: 32 }
            : variant === 'doc'
              ? { top: 41, left: 0, right: 0, bottom: 32 }
              : { top: 68, left: 240, right: 0, bottom: 0 },
        backgroundFallback: variant === 'doc' ? '#f3f5f7' : '#ffffff',
      });
      return slotHandle.el;
    },

    restoreSlot(): void {
      slotHandle?.restore();
      slotHandle = null;
    },
  };
}
