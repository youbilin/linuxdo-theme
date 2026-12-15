/* ==========================================================================
   Open Topic In New Tab (from urzeye/linuxdo-moyu)
   - Capture-phase click handler on topic links so clicks open in a new tab
     without being hijacked by SPA routing.
   ========================================================================== */

import type { FeatureModule } from './types';

export const openInNewTabFeature: FeatureModule = {
  id: 'open-in-new-tab',
  signature(settings) {
    return settings.openTopicInNewTab ? 'on' : null;
  },
  mount(ctx) {
    const { scope, adapter } = ctx;
    scope.on(
      ctx.root as HTMLElement,
      'click',
      (e: MouseEvent) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
          return;
        }
        const target = e.target as Element | null;
        if (!target) return;
        // Skip interactive buttons inside rows (like bookmark / category chip)
        if (target.closest('button')) return;
        const row = target.closest(adapter.topicRowSelector);
        if (!row) return;
        const link = target.closest<HTMLAnchorElement>('a[href*="/t/"]') || adapter.getTopicLink(row);
        if (!link?.href) return;
        e.preventDefault();
        e.stopPropagation();
        window.open(link.href, '_blank', 'noopener,noreferrer');
      },
      true
    );
  },
};
