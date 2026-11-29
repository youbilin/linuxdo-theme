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
