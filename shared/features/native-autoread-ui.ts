/* ==========================================================================
   Native Discourse Auto-Browse Styles & Pure Helpers
   ========================================================================== */

export const NATIVE_AUTOREAD_STYLE_CSS = `
[data-ld-native-autoread-fab='1'],
[data-ld-native-autoread-panel='1'] {
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", system-ui, sans-serif;
  box-sizing: border-box;
}
[data-ld-native-autoread-fab='1'] {
  position: fixed;
  left: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  z-index: 99994;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid rgba(0, 0, 0, 0.14);
  background: rgba(255, 255, 255, 0.94);
  color: #1d1d1f;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
  backdrop-filter: saturate(180%) blur(14px);
}
[data-ld-native-autoread-fab='1'][data-dark='1'] {
  background: rgba(28, 29, 34, 0.94);
  color: #f3f4f6;
  border-color: rgba(255, 255, 255, 0.16);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
}
[data-ld-native-autoread-fab='1'][data-running='1'] {
  background: #0088cc;
  color: #fff;
  border-color: transparent;
}
[data-ld-native-autoread-panel='1'] {
  position: fixed;
  left: 16px;
  bottom: calc(58px + env(safe-area-inset-bottom, 0px));
  z-index: 99995;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(350px, calc(100vw - 32px));
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.97);
  color: #1d1d1f;
  border: 1px solid rgba(0, 0, 0, 0.12);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.2);
  backdrop-filter: saturate(180%) blur(16px);
  font-size: 12.5px;
  line-height: 1.4;
}
[data-ld-native-autoread-panel='1'][data-dark='1'] {
  background: rgba(26, 27, 32, 0.96);
  color: #f3f4f6;
  border-color: rgba(255, 255, 255, 0.15);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.46);
}
[data-ld-na-row='1'] { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
[data-ld-na-head='1'] { justify-content: space-between; }
[data-ld-na-title='1'] { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; }
[data-ld-na-dot='1'] { width: 8px; height: 8px; border-radius: 999px; background: #8e8e93; }
[data-ld-na-dot='1'][data-state='running'] { background: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.24); }
[data-ld-na-dot='1'][data-state='waiting-cf'] { background: #f59e0b; box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.26); }
[data-ld-na-seg='1'] { display: inline-flex; border-radius: 8px; padding: 2px; background: rgba(128, 128, 128, 0.13); gap: 2px; }
[data-ld-na-seg-btn='1'] { height: 24px; padding: 0 9px; border: none; border-radius: 6px; background: transparent; color: inherit; font: 500 12px/1 inherit; cursor: pointer; opacity: 0.78; }
[data-ld-na-seg-btn='1'][data-active='1'] { background: #0088cc; color: #fff; opacity: 1; }
[data-ld-na-btn='1'] { height: 28px; padding: 0 11px; border-radius: 8px; border: 1px solid rgba(128, 128, 128, 0.3); background: transparent; color: inherit; font: 600 12px/1 inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
[data-ld-na-btn='1'][data-primary='1'] { border-color: transparent; background: #0088cc; color: #fff; }
[data-ld-na-btn='1'][data-danger='1'] { border-color: rgba(239, 68, 68, 0.38); color: #ef4444; }
[data-ld-na-btn='1']:disabled { opacity: 0.5; cursor: not-allowed; }
[data-ld-na-meta='1'] { font-size: 11.5px; opacity: 0.8; display: flex; flex-direction: column; gap: 3px; }
[data-ld-na-opt='1'] { display: flex; align-items: center; gap: 6px; font-size: 11.5px; opacity: 0.9; cursor: pointer; user-select: none; }
[data-ld-na-opt='1'] input { margin: 0; accent-color: #0088cc; cursor: pointer; }
`;

export function detectNativeDark(): boolean {
  try {
    const html = document.documentElement;
    if (html.classList.contains('dark') || html.getAttribute('data-theme') === 'dark') return true;
    const cs = document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') || '';
    if (cs.includes('dark') && !cs.includes('light')) return true;
    return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}

export function parseTopicIdFromLocation(): number | null {
  const m = /\/t\/(?:[^/]+\/)?(\d+)(?:\/|$|\?)/i.exec(location.pathname);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** Pure helper: aligns `streamIds` resume offset to the 20-post chunk containing `resumeFloor`. */
export function computeResumeStreamOffset(
  streamIds: readonly number[],
  loadedPosts: readonly { id: number; post_number: number }[],
  resumeFloor: number
): number {
  if (resumeFloor <= 1 || streamIds.length === 0 || loadedPosts.length === 0) return 0;
  const anchor = loadedPosts.find((p) => p.post_number >= resumeFloor) || loadedPosts[0];
  if (!anchor) return 0;
  const idx = streamIds.indexOf(anchor.id);
  if (idx <= 0) return 0;
  return Math.floor(idx / 20) * 20;
}

export function isEditableTarget(el: EventTarget | null): boolean {
  const node = el as HTMLElement | null;
  if (!node) return false;
  const tag = node.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
}
