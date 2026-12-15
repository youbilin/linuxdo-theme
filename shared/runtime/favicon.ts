/* ==========================================================================
   Page Disguise — Authentic Favicon & Document Title Guard
   - Replaces `<link rel="icon">` and `document.title` with the active theme's
     native app icon & title, resists Discourse SPA overwrites, and restores
     both 100% cleanly on unmount via Scope.
   - Enforces a single active title observer at a time (preventing two callers
     from ever entering a MutationObserver ping-pong loop).
   ========================================================================== */

import { useEffect } from 'preact/hooks';
import { Scope } from './scope';

const ACTIVE_KEY = '__LD_ACTIVE_DISGUISE_RELEASE__';
const ORIG_TITLE_KEY = '__LD_ORIG_PAGE_TITLE__';

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg.trim())}`;
}

export function applyPageDisguise(
  scope: Scope,
  opts: { title?: string; faviconUrl?: string }
): void {
  if (typeof document === 'undefined') return;
  if (!opts.title && !opts.faviconUrl) return;

  const g = globalThis as Record<string, unknown>;
  // Release any previous active disguise observer before attaching a new one
  // so two title guards can NEVER fight each other in a MutationObserver loop.
  if (typeof g[ACTIVE_KEY] === 'function') {
    try {
      (g[ACTIVE_KEY] as () => void)();
    } catch {
      /* ignore */
    }
  }

  if (typeof g[ORIG_TITLE_KEY] !== 'string') {
    g[ORIG_TITLE_KEY] = document.title;
  }
  const origTitle = g[ORIG_TITLE_KEY] as string;
  const origIcons: Array<{ el: HTMLLinkElement; href: string }> = [];

  if (opts.faviconUrl) {
    const head = document.head || document.documentElement;
    head
      .querySelectorAll<HTMLLinkElement>('link[rel*="icon"]:not([data-ld-disguise-icon])')
      .forEach((el) => {
        origIcons.push({ el, href: el.href });
        el.href = opts.faviconUrl!;
      });

    let link = head.querySelector<HTMLLinkElement>('link[data-ld-disguise-icon="1"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      link.setAttribute('data-ld-disguise-icon', '1');
      scope.mountNode(head, link);
    }
    link.href = opts.faviconUrl;
  }

  let observer: MutationObserver | null = null;
  let updating = false;
  let burstCount = 0;
  let burstStart = 0;

  if (opts.title) {
    document.title = opts.title;
    const titleEl = document.querySelector('head > title');
    if (titleEl) {
      observer = new MutationObserver(() => {
        if (updating || !opts.title || document.title === opts.title) return;
        const now = Date.now();
        if (now - burstStart > 1000) {
          burstStart = now;
          burstCount = 0;
        }
        if (++burstCount > 20) return; // hard circuit-breaker against external loops
        updating = true;
        try {
          document.title = opts.title;
        } finally {
          updating = false;
        }
      });
      observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  }

  const releaseObserver = () => {
    observer?.disconnect();
    observer = null;
  };
  g[ACTIVE_KEY] = releaseObserver;

  scope.add(() => {
    releaseObserver();
    if (g[ACTIVE_KEY] === releaseObserver) {
      delete g[ACTIVE_KEY];
      if (opts.title) document.title = origTitle;
      delete g[ORIG_TITLE_KEY];
    }
    for (const item of origIcons) {
      if (item.el.isConnected) item.el.href = item.href;
    }
  });
}

export function usePageDisguise(title?: string, faviconUrl?: string): void {
  useEffect(() => {
    if (!title && !faviconUrl) return;
    const scope = new Scope();
    applyPageDisguise(scope, { title, faviconUrl });
    return () => scope.dispose();
  }, [title, faviconUrl]);
}
