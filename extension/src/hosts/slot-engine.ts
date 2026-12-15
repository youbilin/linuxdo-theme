/* ==========================================================================
   3-Tier Resilient Slot Engine for Real-Site Embedded Fusion
   - Tier 1 (Semantic): locates real content container via ARIA / semantic
     selectors, hides native children non-destructively (`data-ld-host-hidden`),
     and mounts our frameless slot inside.
   - Tier 2 (Geometric Chrome-Aware Fallback): if an SPA obfuscates or changes
     its class names, measures the real topbar, left sidebar, and bottom bar
     bounding rects and positions the embedded canvas cleanly inside them —
     ALWAYS keeping real topbar, sidebar, URL bar & favicon visible!
   - Tier 3 (0ms Restore): removes the slot and restores all hidden nodes with
     zero DOM or style residue.
   ========================================================================== */

const HIDE_ATTR = 'data-ld-host-hidden';
const HIDE_STYLE_ID = 'ld-host-engine-hide-style';

function ensureHideStyle(): void {
  if (document.getElementById(HIDE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = HIDE_STYLE_ID;
  style.textContent = `[${HIDE_ATTR}="1"] { display: none !important; }`;
  (document.head || document.documentElement).appendChild(style);
}

export interface SlotHandle {
  el: HTMLElement;
  tier: 1 | 2;
  restore: () => void;
}

export interface GeometricBounds {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/**
 * Measures real rendered header / left-sidebar / bottom-bar chrome so Tier 2
 * geometric takeover fits cleanly INSIDE the host app's real shell.
 */
export function measureHostChromeBounds(defaults?: Partial<GeometricBounds>): GeometricBounds {
  const vw = window.innerWidth || 1440;
  const vh = window.innerHeight || 900;
  let top = defaults?.top ?? 56;
  let left = defaults?.left ?? 0;
  const right = defaults?.right ?? 0;
  let bottom = defaults?.bottom ?? 0;

  // Detect real top bar (header or full-width top strip)
  const headerCandidates = document.querySelectorAll<HTMLElement>(
    'header, [role="banner"], [class*="header" i], [class*="topbar" i], [class*="toolbar" i]'
  );
  let measuredTop = 0;
  headerCandidates.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width >= vw * 0.55 && r.top <= 16 && r.height >= 32 && r.height <= 136) {
      measuredTop = Math.max(measuredTop, Math.round(r.bottom));
    }
  });
  if (measuredTop >= 32 && measuredTop <= 160) {
    top = measuredTop;
  }

  // Detect real left sidebar (nav / aside / left rail / session list)
  const sideCandidates = document.querySelectorAll<HTMLElement>(
    'aside, nav, [role="navigation"], [role="complementary"], [class*="sidebar" i], [class*="sider" i], [class*="session-list" i], [class*="conversation" i], [class*="folder" i]'
  );
  let measuredLeft = 0;
  sideCandidates.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.left <= 16 && r.width >= 150 && r.width <= Math.min(420, vw * 0.4) && r.height >= vh * 0.45) {
      measuredLeft = Math.max(measuredLeft, Math.round(r.right));
    }
  });
  if (measuredLeft >= 150) {
    left = measuredLeft;
  }

  // Detect real bottom bar (e.g. Tencent Docs sheet tab bar)
  const footCandidates = document.querySelectorAll<HTMLElement>(
    'footer, [role="tablist"], [class*="sheet-bar" i], [class*="sheetbar" i], [class*="footer" i]'
  );
  let measuredBottom = 0;
  footCandidates.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width >= vw * 0.5 && r.bottom >= vh - 8 && r.height >= 22 && r.height <= 46) {
      measuredBottom = Math.max(measuredBottom, Math.round(vh - r.top));
    }
  });
  if (measuredBottom >= 22 && measuredBottom <= 46) {
    bottom = measuredBottom;
  }

  return { top, left, right, bottom };
}

export function acquireResilientSlot(opts: {
  slotId: string;
  findContainer: () => HTMLElement | null;
  geometricDefaults?: Partial<GeometricBounds>;
  backgroundFallback?: string;
}): SlotHandle {
  ensureHideStyle();

  // Tier 1: Non-destructive semantic container takeover
  const container = opts.findContainer();
  if (container && container.isConnected) {
    const hiddenNodes: HTMLElement[] = [];
    for (const child of Array.from(container.children)) {
      if (child instanceof HTMLElement && child.id !== opts.slotId) {
        if (child.getAttribute(HIDE_ATTR) !== '1') {
          child.setAttribute(HIDE_ATTR, '1');
          hiddenNodes.push(child);
        }
      }
    }

    let slot = document.getElementById(opts.slotId);
    if (!slot) {
      slot = document.createElement('div');
      slot.id = opts.slotId;
      slot.setAttribute('data-ld-host-slot', '1');
      slot.style.cssText = 'width:100%;height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;';
      container.appendChild(slot);
    }

    return {
      el: slot,
      tier: 1,
      restore: () => {
        slot?.remove();
        for (const n of hiddenNodes) {
          if (n.isConnected) n.removeAttribute(HIDE_ATTR);
        }
        document.querySelectorAll<HTMLElement>(`[${HIDE_ATTR}="1"]`).forEach((el) => {
          el.removeAttribute(HIDE_ATTR);
        });
      },
    };
  }

  // Tier 2: Geometric chrome-aware overlay strictly inside real topbar/sidebar/bottombar
  const bounds = measureHostChromeBounds(opts.geometricDefaults);
  const overlay = document.createElement('div');
  overlay.id = opts.slotId;
  overlay.setAttribute('data-ld-host-slot', '2');
  overlay.style.cssText =
    `position:fixed;top:${bounds.top}px;left:${bounds.left}px;right:${bounds.right}px;bottom:${bounds.bottom}px;` +
    `z-index:92;display:flex;flex-direction:column;overflow:hidden;` +
    `background:${opts.backgroundFallback || 'var(--bg-body, #ffffff)'};`;
  (document.body || document.documentElement).appendChild(overlay);

  return {
    el: overlay,
    tier: 2,
    restore: () => {
      overlay.remove();
    },
  };
}

export function detectHostColorMode(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  const html = document.documentElement;
  const attrs = [
    html.getAttribute('data-color-mode'),
    html.getAttribute('data-theme'),
    html.getAttribute('theme-mode'),
    document.body?.getAttribute('data-theme'),
    document.body?.getAttribute('theme-mode'),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (attrs.includes('dark')) return 'dark';
  if (attrs.includes('light')) return 'light';
  if (html.classList.contains('dark') || document.body?.classList.contains('dark')) return 'dark';

  try {
    const bg = getComputedStyle(document.body).backgroundColor || '';
    const m = bg.match(/\d+/g);
    if (m && m.length >= 3) {
      const lum = 0.299 * Number(m[0]) + 0.587 * Number(m[1]) + 0.114 * Number(m[2]);
      if (lum < 120 && !(Number(m[0]) === 0 && Number(m[1]) === 0 && Number(m[2]) === 0 && bg.includes('0)'))) {
        return 'dark';
      }
    }
  } catch {
    /* ignore */
  }
  return 'light';
}
