/* ==========================================================================
   Host DOM Adapter & Single Coalesced Mutation Observer
   - Decouples shared features from host DOM structure so the same feature code
     runs identically across Preact themes (via `data-ld-part` / `data-ld-*`)
     and Native Discourse mode in the MV3 browser extension.
   - Uses a single rAF-coalesced MutationObserver to avoid per-feature tree scans.
   ========================================================================== */

import type { Scope } from './scope';

export type HostSurface = 'preact' | 'native';

export interface DomAdapter {
  surface: HostSurface;
  /** Selector for the root container holding the themed or native UI. */
  rootSelector: string;
  /** Selector for topic list rows. */
  topicRowSelector: string;
  /** Selector for topic title link/element inside a topic row. */
  topicTitleSelector: string;
  /** Selector for post containers inside a topic view. */
  postSelector: string;
  /** Selector for post cooked body container inside a post. */
  postBodySelector: string;
  /** Selector for avatar elements (for hide-avatars). */
  avatarSelector: string;
  /** Selector for user titles / status badges (for hide-user-titles). */
  userTitleSelector: string;
  /** Selector for sidebar navigation (for hide-sidebar). */
  sidebarSelector: string;
  /** Selector for topic map / summary bar (for hide-topic-map). */
  topicMapSelector: string;
  /** Selector for emoji images inside posts/rows. */
  emojiSelector: string;
  /** Selector for content images inside post bodies (excluding emoji/avatars). */
  postImageSelector: string;
  /** Extracts the author username from a topic row or post element. */
  getAuthorUsername(el: Element): string;
  /** Extracts the topic OP username for the currently visible topic. */
  getTopicOwner(root: ParentNode): string;
  /** Extracts the post number (1-based) from a post element. */
  getPostNumber(el: Element): number;
  /** Extracts the topic link anchor from a topic row (for open-in-new-tab). */
  getTopicLink(row: Element): HTMLAnchorElement | null;
}

export const PREACT_DOM_ADAPTER: DomAdapter = {
  surface: 'preact',
  rootSelector: '[data-ld-theme-root]',
  topicRowSelector: '[data-ld-part="topic-row"]',
  topicTitleSelector: '[data-ld-part="topic-title"], h3, a',
  postSelector: '[data-ld-part="post-card"], [data-ld-part="post-block"]',
  postBodySelector: '[data-ld-part="post-body"], [data-ld-part="prose"]',
  avatarSelector: '[data-ld-part="avatar"], img[data-ld-avatar], img[class*="avatar"]',
  userTitleSelector: '[data-ld-part="user-title"]',
  sidebarSelector: '[data-ld-part="sidebar"]',
  topicMapSelector: '[data-ld-part="topic-map"]',
  emojiSelector:
    '[data-ld-part="post-body"] img.emoji, [data-ld-part="prose"] img.emoji, [data-ld-part="prose"] img.emoji-only, [data-ld-part="topic-row"] img.emoji',
  postImageSelector:
    '[data-ld-part="post-body"] img:not(.emoji):not(.emoji-only):not(.avatar):not(.site-icon):not(.onebox-avatar):not([data-ld-avatar]):not([class*="-reaction-img"]), [data-ld-part="prose"] img:not(.emoji):not(.emoji-only):not(.avatar):not(.site-icon):not(.onebox-avatar):not([data-ld-avatar]):not([class*="-reaction-img"])',
  getAuthorUsername(el: Element): string {
    return (
      el.getAttribute('data-ld-author') ||
      el.getAttribute('data-post-username') ||
      el.querySelector('[data-ld-author]')?.getAttribute('data-ld-author') ||
      el.querySelector('[data-post-username]')?.getAttribute('data-post-username') ||
      ''
    )
      .trim()
      .toLowerCase();
  },
  getTopicOwner(root: ParentNode): string {
    const ownerHolder = root.querySelector('[data-ld-topic-owner]');
    if (ownerHolder) {
      const val = ownerHolder.getAttribute('data-ld-topic-owner')?.trim().toLowerCase();
      if (val) return val;
    }
    const first =
      root.querySelector('[data-ld-part="post-card"][data-ld-post-number="1"]') ||
      root.querySelector('[data-ld-part="post-block"][data-post-number="1"]');
    return first
      ? (first.getAttribute('data-ld-author') || first.getAttribute('data-post-username') || '')
          .trim()
          .toLowerCase()
      : '';
  },
  getPostNumber(el: Element): number {
    const raw = el.getAttribute('data-ld-post-number') || el.getAttribute('data-post-number');
    return raw ? Number(raw) || 0 : 0;
  },
  getTopicLink(row: Element): HTMLAnchorElement | null {
    return (
      row.querySelector<HTMLAnchorElement>('a[data-ld-part="topic-link"]') ||
      row.querySelector<HTMLAnchorElement>('a[href*="/t/"]')
    );
  },
};

export const NATIVE_DOM_ADAPTER: DomAdapter = {
  surface: 'native',
  rootSelector: 'body',
  topicRowSelector: 'tr.topic-list-item, .topic-list-item, .fps-result',
  topicTitleSelector: 'a.raw-topic-link, a.title, .search-link',
  postSelector: '.topic-post, article[data-post-id]',
  postBodySelector: '.cooked',
  avatarSelector: 'img.avatar, .topic-avatar, td.posters img',
  userTitleSelector: '.user-title, .user-status-message, .avatar-flair',
  sidebarSelector: '.sidebar-wrapper, .d-header .hamburger-dropdown',
  topicMapSelector: '.topic-map',
  emojiSelector: '.cooked img.emoji, .cooked img.emoji-only, .topic-list img.emoji',
  postImageSelector: '.cooked img:not(.emoji):not(.emoji-only):not(.avatar):not(.site-icon):not(.onebox-avatar):not(.thumbnail)',
  getAuthorUsername(el: Element): string {
    const card =
      el.querySelector('[data-user-card]')?.getAttribute('data-user-card') ||
      el.getAttribute('data-user-card') ||
      '';
    return card.trim().toLowerCase();
  },
  getTopicOwner(root: ParentNode): string {
    const opPost =
      root.querySelector('.topic-post.topic-owner [data-user-card]') ||
      root.querySelector('#post_1 [data-user-card]') ||
      root.querySelector('article[data-post-number="1"] [data-user-card]');
    return (opPost?.getAttribute('data-user-card') || '').trim().toLowerCase();
  },
  getPostNumber(el: Element): number {
    const raw =
      el.getAttribute('data-post-number') ||
      el.querySelector('[data-post-number]')?.getAttribute('data-post-number') ||
      '';
    return raw ? Number(raw) || 0 : 0;
  },
  getTopicLink(row: Element): HTMLAnchorElement | null {
    return row.querySelector<HTMLAnchorElement>('a.raw-topic-link, a.title, a.search-link');
  },
};

/**
 * Installs a single rAF-coalesced MutationObserver on `target` so multiple
 * feature modules share one DOM observation pass instead of scanning independently.
 */
export function createCoalescedObserver(
  scope: Scope,
  target: Node,
  onBatch: () => void,
  throttleMs = 120
): void {
  let scheduled = false;
  let lastRun = 0;
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let rafId: number | null = null;

  const flush = () => {
    scheduled = false;
    timer = null;
    rafId = null;
    if (scope.disposed) return;
    lastRun = Date.now();
    onBatch();
  };

  const schedule = () => {
    if (scheduled || scope.disposed) return;
    scheduled = true;
    const wait = Math.max(0, throttleMs - (Date.now() - lastRun));
    if (wait === 0 && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(flush);
    } else {
      timer = globalThis.setTimeout(() => {
        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(flush);
        } else {
          flush();
        }
      }, wait);
    }
  };

  scope.observe(target, (mutations) => {
    for (const m of mutations) {
      if (m.type === 'childList' && m.addedNodes.length > 0) {
        // Ignore our own feature-injected marker nodes to prevent feedback loops.
        let external = false;
        for (const node of m.addedNodes) {
          if (
            node.nodeType === 1 &&
            (node as Element).hasAttribute('data-ld-feat-own')
          ) {
            continue;
          }
          external = true;
          break;
        }
        if (external) {
          schedule();
          return;
        }
      }
    }
  }, { childList: true, subtree: true });

  scope.add(() => {
    if (timer !== null) globalThis.clearTimeout(timer);
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
  });
}
