/* ==========================================================================
   Web Messenger HostSiteAdapters (Feishu Web Chat + DingTalk Web)
   - Injects a single authentic disguised group chat row (e.g. "研发周报同步群")
     into the host's real left conversation list.
   - Clicking it takes over ONLY the right chat pane; clicking any real
     colleague conversation restores the real chat in 0ms.
   ========================================================================== */

import type { HostSiteAdapter } from '../types';
import { acquireResilientSlot, type SlotHandle } from '../slot-engine';
import { isFeishuDomain } from '../feishu/adapter';

const CHAT_ROW_ATTR = 'data-ld-chat-host-entry';
const SLOT_ID = 'ld-chat-host-slot';

function findChatListContainer(brand: 'feishu' | 'dingtalk'): HTMLElement | null {
  const sels =
    brand === 'feishu'
      ? [
          '[data-testid="feed-list"]',
          '[data-testid="conversation-list"]',
          '.feed-list',
          '[class*="feed-list" i]',
          '[class*="session-list" i]',
          'aside ul',
          'aside',
        ]
      : [
          '[data-testid="session-list"]',
          '.session-list',
          '[class*="conv-list" i]',
          '[class*="session-list" i]',
          'aside ul',
          'aside',
        ];
  for (const s of sels) {
    const el = document.querySelector<HTMLElement>(s);
    if (el) return el;
  }
  return null;
}

function findChatRightPane(): HTMLElement | null {
  const sels = [
    '[data-testid="chat-panel"]',
    '[data-testid="message-panel"]',
    '.chat-panel',
    '.message-panel',
    '[class*="chat-content" i]',
    '[class*="message-list-wrap" i]',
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

function createChatHostAdapter(opts: {
  id: string;
  brand: 'feishu' | 'dingtalk';
  matches: (loc: Location) => boolean;
  isEnabled: HostSiteAdapter['isEnabled'];
  accent: string;
}): HostSiteAdapter {
  let slotHandle: SlotHandle | null = null;

  return {
    id: opts.id,
    chunkPath: 'hosts/chat.js',
    matches: opts.matches,
    isEnabled: opts.isEnabled,
    resolveVariant: () => opts.brand,

    syncNavTrigger({ enabled, showNavTab, active, config, onToggle }) {
      const existing = document.querySelector<HTMLButtonElement>(`[${CHAT_ROW_ATTR}="1"]`);
      if (!enabled || !showNavTab) {
        existing?.remove();
        return;
      }

      const list = findChatListContainer(opts.brand);
      if (!list) return;

      const label = config.chatGroupLabel || '研发周报同步群';
      let row = existing;
      if (!row || !list.contains(row)) {
        existing?.remove();
        row = document.createElement('button');
        row.type = 'button';
        row.setAttribute(CHAT_ROW_ATTR, '1');
        row.style.cssText =
          'display:flex;align-items:center;gap:10px;width:calc(100% - 12px);margin:4px 6px;' +
          'padding:9px 10px;border:0;border-radius:8px;background:transparent;color:inherit;' +
          'font:inherit;cursor:pointer;text-align:left;transition:background 0.12s;';
        row.innerHTML =
          `<span style="width:36px;height:36px;border-radius:8px;background:${opts.accent};color:#fff;` +
          `display:grid;place-items:center;font-weight:700;font-size:14px;flex-shrink:0" data-ld-chat-ava="1"></span>` +
          `<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">` +
          `<span style="font-size:13.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" data-ld-chat-name="1"></span>` +
          `<span style="font-size:11.5px;opacity:0.6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">[群公告] 项目进度与技术评审同步</span>` +
          `</span>`;
        row.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        });
        list.prepend(row);
      }

      const ava = row.querySelector<HTMLElement>('[data-ld-chat-ava="1"]');
      const nameEl = row.querySelector<HTMLElement>('[data-ld-chat-name="1"]');
      if (ava) ava.textContent = label.slice(0, 1);
      if (nameEl) nameEl.textContent = label;
      row.style.background = active ? 'rgba(51, 112, 255, 0.14)' : 'transparent';
    },

    acquireSlot(): HTMLElement | null {
      if (slotHandle && slotHandle.el.isConnected) return slotHandle.el;
      slotHandle = acquireResilientSlot({
        slotId: SLOT_ID,
        findContainer: findChatRightPane,
        geometricDefaults: { top: 48, left: 320, right: 0, bottom: 0 },
        backgroundFallback: '#f5f6f7',
      });
      return slotHandle.el;
    },

    restoreSlot(): void {
      slotHandle?.restore();
      slotHandle = null;
    },
  };
}

export function createFeishuChatAdapter(): HostSiteAdapter {
  return createChatHostAdapter({
    id: 'feishu-chat',
    brand: 'feishu',
    matches: (loc) => isFeishuDomain(loc.hostname) && /^\/next\/messenger/i.test(loc.pathname),
    isEnabled: (cfg) => cfg.feishuChatEnabled,
    accent: '#3370ff',
  });
}

export function createDingTalkChatAdapter(): HostSiteAdapter {
  return createChatHostAdapter({
    id: 'dingtalk-chat',
    brand: 'dingtalk',
    matches: (loc) => /^im\.dingtalk\.com$/i.test(loc.hostname),
    isEnabled: (cfg) => cfg.dingtalkEnabled,
    accent: '#0089ff',
  });
}
