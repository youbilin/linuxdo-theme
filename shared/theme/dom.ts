/* ==========================================================================
   Theme DOM contract
   The shell root and its scroll container are addressed through the runtime
   config plus one data attribute, so a shared hook never hardcodes a theme id.
   ========================================================================== */

import { getThemeRuntime } from './runtime';

/** Attribute a theme puts on the element whose scrollTop drives chrome state. */
export const SCROLLER_ATTRIBUTE = 'data-ld-scroller';

/** `#<classPrefix>-root`, the shell element rendered inside the mount host. */
export function themeRootElement(): HTMLElement | null {
  const prefix = getThemeRuntime().classPrefix;
  const byId = document.getElementById(`${prefix}-root`);
  if (byId) return byId;
  return document.querySelector<HTMLElement>('[data-ld-theme-root]');
}

/** Scroll container used by `useDocumentChrome` and any scroll-driven chrome. */
export function themeScrollElement(): HTMLElement | null {
  const root = themeRootElement();
  if (!root) return null;
  const marked = root.querySelector<HTMLElement>(`[${SCROLLER_ATTRIBUTE}]`);
  if (marked) return marked;
  return root.querySelector<HTMLElement>(`.${getThemeRuntime().classPrefix}-scroll`);
}

/**
 * Inserts `snippet` at a textarea/input's active selection range, returning the
 * updated text and restoring focus + caret position on the next paint.
 */
export function insertTextAtCursor(
  el: HTMLTextAreaElement | HTMLInputElement | null,
  current: string,
  snippet: string,
  wrapNewlines = false
): string {
  const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : current.length;
  const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : current.length;
  const before = current.slice(0, start);
  const after = current.slice(end);
  const prefix = wrapNewlines && before.length > 0 && !before.endsWith('\n') ? '\n' : '';
  const suffix = wrapNewlines && (!after.length || !after.startsWith('\n')) ? '\n' : '';
  const insertion = `${prefix}${snippet}${suffix}`;
  const nextPos = start + insertion.length;
  window.requestAnimationFrame(() => {
    if (!el || !el.isConnected) return;
    el.focus();
    try {
      el.setSelectionRange(nextPos, nextPos);
    } catch {
      /* ignore selection errors on hidden inputs */
    }
  });
  return `${before}${insertion}${after}`;
}
