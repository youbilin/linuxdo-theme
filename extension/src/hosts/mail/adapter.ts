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
    '[data-testid="folder-list"]',
    '#folder_personal',
    '#leftPanel ul',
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
        btn.style.cssText =
          'display:flex;align-items:center;gap:8px;width:calc(100% - 14px);margin:3px 7px;' +
          'height:32px;padding:0 10px;border:0;border-radius:5px;background:transparent;' +
          'color:inherit;font:inherit;font-size:13px;cursor:pointer;text-align:left;';
        btn.innerHTML =
          `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;opacity:0.8">` +
          `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 13h5l2 3h4l2-3h5"/></svg>` +
          `<span data-ld-mail-label="1" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>`;
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        });
        list.appendChild(btn);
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
        geometricDefaults: { top: 56, left: 210, right: 0, bottom: 0 },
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
