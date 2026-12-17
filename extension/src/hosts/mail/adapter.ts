/* ==========================================================================
   Enterprise Mail HostSiteAdapter (Tencent Exmail / WeCom Mail / QQ Mail)
   - Matches: exmail.qq.com, *.exmail.qq.com, wx.mail.qq.com, mail.qq.com
   - Injects a subtle folder item ("归档周报", customizable) into the real
     left mailbox folder tree; clicking it takes over ONLY the right mail
     list / reading pane with a frameless authentic enterprise email UI.
   ========================================================================== */

import type { HostSiteAdapter } from '../types';
import { acquireResilientSlot, type SlotHandle } from '../slot-engine';

const NAV_ATTR = 'data-ld-mail-folder-entry';
const SLOT_ID = 'ld-mail-host-slot';

function findMailFolderList(): HTMLElement | null {
  const sels = [
    '.sidebar-menus',
    '.frame-sidebar .ui-float-scroll-body',
    '.frame-sidebar',
    '#SysFolderList',
    '#navMidBar',
    '[data-testid="folder-list"]',
    '#folder_personal',
    '.folder-list',
    '[class*="folder-list" i]',
    'aside nav',
    'aside ul',
    'aside',
  ];
  for (const s of sels) {
    const el = document.querySelector<HTMLElement>(s);
    if (el) return el;
  }
  return null;
}

function findMailMainPane(): HTMLElement | null {
  const sels = [
    '.frame-route-content',
    '.mail-list-page',
    '[data-testid="mail-list-main"]',
    '#mainFrameContainer',
    '.mail-list-container',
    '[class*="mail-main" i]',
    'main',
  ];
  for (const s of sels) {
    const el = document.querySelector<HTMLElement>(s);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width >= 420 && r.height >= 260) return el;
    }
  }
  return null;
}

export function createEnterpriseMailAdapter(): HostSiteAdapter {
  let slotHandle: SlotHandle | null = null;

  return {
    id: 'enterprise-mail',
    chunkPath: 'hosts/mail.js',

    matches(loc: Location): boolean {
      return /(^|\.)(exmail\.qq\.com|wx\.mail\.qq\.com|mail\.qq\.com)$/i.test(loc.hostname);
    },

    isEnabled(cfg) {
      return cfg.mailEnabled;
    },

    syncNavTrigger({ enabled, showNavTab, active, config, onToggle }) {
      const existing = document.querySelector<HTMLButtonElement>(`[${NAV_ATTR}="1"]`);
      if (!enabled || !showNavTab) {
        existing?.remove();
        return;
      }

      const list = findMailFolderList();
      if (!list) return;

      const label = config.mailFolderLabel || '归档周报';
      let btn = existing;
      if (!btn || !list.contains(btn)) {
        existing?.remove();
        btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute(NAV_ATTR, '1');
        const isClassicExmail = list.id === 'SysFolderList' || list.id === 'navMidBar';
        btn.style.cssText = isClassicExmail
          ? 'display:flex;align-items:center;gap:8px;width:calc(100% - 10px);margin:2px 5px;' +
            'height:24px;padding:0 8px;border:0;border-radius:3px;background:transparent;' +
            'color:#1f2329;font:inherit;font-size:12.5px;cursor:pointer;text-align:left;box-sizing:border-box;'
          : 'display:flex;align-items:center;gap:10px;width:100%;margin:2px 0;' +
            'height:32px;padding:0 12px;border:0;border-radius:6px;background:transparent;' +
            'color:#1f2329;font:inherit;font-size:13.5px;cursor:pointer;text-align:left;box-sizing:border-box;';
        btn.innerHTML =
          `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;opacity:0.8">` +
          `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 13h5l2 3h4l2-3h5"/></svg>` +
          `<span data-ld-mail-label="1" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>`;
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        });
        const featureTitle = list.querySelector<HTMLElement>('.sidebar-feature-title');
        if (featureTitle && featureTitle.parentElement === list) {
          list.insertBefore(btn, featureTitle);
        } else {
          list.appendChild(btn);
        }
      }

      const span = btn.querySelector<HTMLElement>('[data-ld-mail-label="1"]');
      if (span) span.textContent = label;
      btn.style.background = active ? 'rgba(26, 115, 232, 0.12)' : 'transparent';
      btn.style.color = active ? '#1a73e8' : 'inherit';
      btn.style.fontWeight = active ? '600' : '400';
    },

    acquireSlot(): HTMLElement | null {
      if (slotHandle && slotHandle.el.isConnected) return slotHandle.el;
      slotHandle = acquireResilientSlot({
        slotId: SLOT_ID,
        findContainer: findMailMainPane,
        geometricDefaults: { top: 60, left: 232, right: 24, bottom: 0 },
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
