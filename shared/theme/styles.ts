/* ==========================================================================
   Style injection
   Every theme entry re-implemented the same `injectStyles()`: guard on a marker
   id, try GM_addStyle, fall back to a <style> node. Two copies already drifted
   (apple-ui concatenates tokens + shell, the scaffold had one file). This module
   owns it so the entry becomes two lines.
   ========================================================================== */

import { getThemeRuntime } from '../theme/runtime';
import type { StyleHandle } from './types';
import type {} from '../types/gm';

/** Nodes carrying this attribute are removed by `clearInjectedStyles()`. */
const STYLE_MARKER_ATTRIBUTE = 'data-ld-injected-style';

interface InjectOptions {
  /** Extra marker id, defaults to `<classPrefix>-ui-styles`. */
  markerId?: string;
  /** Keep existing styles instead of replacing them. Default: replace. */
  replace?: boolean;
}

let handle: StyleHandle | null = null;

function markerIdFor(options?: InjectOptions): string {
  return options?.markerId || `${getThemeRuntime().classPrefix}-ui-styles`;
}

/** Removes stylesheets injected by the active theme (dev reload, theme switch). */
export function clearInjectedStyles(): void {
  const prefix = getThemeRuntime().classPrefix;
  for (const node of document.querySelectorAll(`[${STYLE_MARKER_ATTRIBUTE}="${prefix}"]`)) {
    node.remove();
  }
  document.getElementById(`${prefix}-ui-styles`)?.remove();
  handle = null;
}

/**
 * Injects CSS once and returns a handle.
 *
 * The marker exists because `GM_addStyle` gives no node back: without a marker,
 * a second injection (hot reload, two tabs sharing a DOM) doubles every rule.
 */
export function injectThemeStyles(css: string, options?: InjectOptions): StyleHandle {
  const prefix = getThemeRuntime().classPrefix;
  const id = markerIdFor(options);

  if (options?.replace !== false) clearInjectedStyles();
  else if (document.getElementById(id)) return { id, node: document.getElementById(id) };

  const prepared = css.trim();
  if (!prepared) return { id, node: null };

  try {
    if (typeof GM_addStyle === 'function') {
      const added = GM_addStyle(prepared);
      if (added instanceof HTMLElement) {
        added.id = id;
        added.setAttribute(STYLE_MARKER_ATTRIBUTE, prefix);
        handle = { id, node: added };
        return handle;
      }
      const marker = document.createElement('meta');
      marker.id = id;
      marker.setAttribute(STYLE_MARKER_ATTRIBUTE, prefix);
      (document.head || document.documentElement)?.appendChild(marker);
      handle = { id, node: marker };
      return handle;
    }
  } catch {
    // fall through to a real <style> node
  }

  const style = document.createElement('style');
  style.id = id;
  style.setAttribute(STYLE_MARKER_ATTRIBUTE, prefix);
  style.textContent = prepared;
  (document.head || document.documentElement)?.appendChild(style);
  handle = { id, node: style };
  return handle;
}

/** The handle from the last successful injection, if any. */
export function currentStyleHandle(): StyleHandle | null {
  return handle;
}

/** Joins several `?inline` CSS imports in cascade order. */
export function joinCss(...parts: Array<string | undefined | null>): string {
  return parts.filter((part): part is string => Boolean(part && part.trim())).join('\n');
}
