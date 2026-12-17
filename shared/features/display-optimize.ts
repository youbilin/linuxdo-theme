/* ==========================================================================
   Display & Moyu Optimizations (from urzeye/linuxdo-moyu)
   - `displayOptimizeFeature`: pure CSS rules owned by Scope for hideAvatars,
     hideUserTitles, hideSidebar, hideTopicMap, compactMode, wideMode,
     fontSizeOffset, imageMaxWidth, highlightOP color.
   - `hideEmojiTextFeature`: replaces emoji images with `[alt]` text spans and
     restores cleanly on dispose.
   - `hideImagePlaceholderFeature`: replaces post images with clickable `[图]`
     placeholders for on-demand reveal/hide, restoring cleanly on dispose.
   - `opHighlightFeature`: marks OP posts and optionally filters Only-OP.
   ========================================================================== */

import type { DomAdapter } from '../runtime/dom-adapter';
import type { LdSettings } from '../types/discourse';
import type { FeatureModule } from './types';

export function buildDisplayOptimizeCss(settings: LdSettings, adapter: DomAdapter): string {
  const rules: string[] = [];
  const root = adapter.rootSelector;

  if (settings.hideAvatars) {
    rules.push(`${adapter.avatarSelector} { display: none !important; }`);
    if (adapter.surface === 'native') {
      rules.push(
        `body.reader-mode .topic-post .topic-avatar { width: 0 !important; padding: 0 !important; border: 0 !important; }`
      );
    }
  }
  if (settings.hideUserTitles) {
    rules.push(`${adapter.userTitleSelector} { display: none !important; }`);
  }
  if (settings.hideSidebar) {
    rules.push(`${adapter.sidebarSelector} { display: none !important; }`);
    if (adapter.surface === 'native') {
      rules.push(
        `:root { --d-sidebar-width: 0px !important; }` +
          `#main-outlet-wrapper { grid-template-columns: 0 minmax(0, 1fr) !important; }`
      );
    }
  }
  if (settings.hideTopicMap) {
    rules.push(`${adapter.topicMapSelector} { display: none !important; }`);
  }
  if (settings.compactMode) {
    rules.push(
      `${root} { --ld-compact-scale: 0.84; }` +
        `${adapter.topicRowSelector} { padding-top: 6px !important; padding-bottom: 6px !important; }`
    );
  }
  if (settings.wideMode) {
    if (adapter.surface === 'native') {
      rules.push(
        `${root} { --ld-wide-max-width: 100%; }` +
          `body:not(.reader-mode) #main-outlet, body:not(.reader-mode) .wrap { max-width: 100% !important; }` +
          `body.reader-mode { --reader-mode-topic-body-width: min(1160px, calc(100vw - 96px)); }`
      );
    } else {
      rules.push(
        `${root} { --ld-wide-max-width: 100%; }` +
          `${root} #main-outlet, ${root} .wrap { max-width: 100% !important; }`
      );
    }
  }
  if (settings.fontSizeOffset !== 0) {
    const px = Number(settings.fontSizeOffset) || 0;
    rules.push(
      `${root} { --ld-font-offset: ${px}px; }` +
        `${adapter.postBodySelector} { font-size: calc(15px + ${px}px) !important; }`
    );
    if (adapter.surface === 'native') {
      rules.push(
        `body.reader-mode { --reader-mode-font-size: calc(1em + ${px}px); }`
      );
    }
  }
  if (settings.imageMaxWidth > 0) {
    const maxW = Math.round(settings.imageMaxWidth);
    rules.push(
      `${adapter.postImageSelector} { max-width: min(100%, ${maxW}px) !important; height: auto !important; }`
    );
  }
  if (settings.highlightOP && settings.opHighlightColor) {
    rules.push(
      `${root} { --ld-op-color: ${settings.opHighlightColor}; }` +
        `[data-ld-is-op="1"]:not([data-post-number="1"]) { border-left: 3px solid ${settings.opHighlightColor} !important; }`
    );
  }
  return rules.join('\n');
}

export const displayOptimizeFeature: FeatureModule = {
  id: 'display-optimize',
  signature(settings) {
    const active =
      settings.hideAvatars ||
      settings.hideUserTitles ||
      settings.hideSidebar ||
      settings.hideTopicMap ||
      settings.compactMode ||
      settings.wideMode ||
      settings.fontSizeOffset !== 0 ||
      settings.imageMaxWidth > 0 ||
      settings.highlightOP;
    if (!active) return null;
    return JSON.stringify([
      settings.hideAvatars,
      settings.hideUserTitles,
      settings.hideSidebar,
      settings.hideTopicMap,
      settings.compactMode,
      settings.wideMode,
      settings.fontSizeOffset,
      settings.imageMaxWidth,
      settings.highlightOP,
      settings.opHighlightColor,
    ]);
  },
  mount(ctx) {
    const css = buildDisplayOptimizeCss(ctx.settings, ctx.adapter);
    if (css) ctx.scope.style('feat-display-optimize', css);
  },
};

export const hideEmojiTextFeature: FeatureModule = {
  id: 'hide-emoji-text',
  signature(settings) {
    return settings.hideEmoji ? 'on' : null;
  },
  mount(ctx) {
    const { scope, adapter } = ctx;
    scope.style(
      'feat-hide-emoji',
      `${adapter.emojiSelector} { display: none !important; }\n` +
        `[data-ld-emoji-alt] { color: inherit; opacity: 0.72; font-size: 12px; margin: 0 2px; font-family: monospace; }`
    );

    const scan = (root: Element) => {
      root.querySelectorAll<HTMLImageElement>(adapter.emojiSelector).forEach((img) => {
        if (img.getAttribute('data-ld-emoji-done') === '1') return;
        img.setAttribute('data-ld-emoji-done', '1');
        const next = img.nextElementSibling;
        if (next && next.hasAttribute('data-ld-emoji-alt')) return;
        const span = document.createElement('span');
        span.setAttribute('data-ld-emoji-alt', '1');
        span.setAttribute('data-ld-feat-own', '1');
        const label = (img.alt || img.title || '表情').replace(/^:|:$/g, '');
        span.textContent = `[${label}]`;
        img.insertAdjacentElement('afterend', span);
      });
    };

    scope.add(() => {
      ctx.root.querySelectorAll('[data-ld-emoji-alt]').forEach((el) => el.remove());
      ctx.root.querySelectorAll('[data-ld-emoji-done]').forEach((el) => {
        el.removeAttribute('data-ld-emoji-done');
      });
    });

    return { scan };
  },
};

export const hideImagePlaceholderFeature: FeatureModule = {
  id: 'hide-image-placeholder',
  signature(settings) {
    return settings.hidePostImages ? 'on' : null;
  },
  mount(ctx) {
    const { scope, adapter } = ctx;
    const imgTargets = new WeakMap<HTMLElement, HTMLImageElement>();

    scope.style(
      'feat-hide-images',
      `${adapter.postImageSelector}:not([data-ld-img-revealed="1"]) { display: none !important; }\n` +
        `[data-ld-img-ph] {\n` +
        `  display: inline-flex; align-items: center; gap: 4px;\n` +
        `  padding: 2px 8px; margin: 2px 4px; border-radius: 6px;\n` +
        `  border: 1px dashed rgba(128,128,128,0.45); background: rgba(128,128,128,0.1);\n` +
        `  font-size: 12px; cursor: pointer; user-select: none; color: inherit;\n` +
        `}`
    );

    scope.on(
      ctx.root as HTMLElement,
      'click',
      (e: MouseEvent) => {
        const targetEl = e.target as Element | null;
        const ph = targetEl?.closest?.<HTMLElement>('[data-ld-img-ph]');
        if (!ph) return;
        e.preventDefault();
        e.stopPropagation();
        const img = imgTargets.get(ph);
        if (!img || !img.isConnected) return;
        const open = img.getAttribute('data-ld-img-revealed') !== '1';
        if (open) {
          img.setAttribute('data-ld-img-revealed', '1');
          ph.textContent = '[收起图片]';
        } else {
          img.removeAttribute('data-ld-img-revealed');
          ph.textContent = ph.getAttribute('data-ld-img-label') || '[图]';
        }
      },
      true
    );

    const scan = (root: Element) => {
      root.querySelectorAll<HTMLImageElement>(adapter.postImageSelector).forEach((img) => {
        if (img.getAttribute('data-ld-img-ph-bound') === '1') return;
        img.setAttribute('data-ld-img-ph-bound', '1');
        const ph = document.createElement('button');
        ph.type = 'button';
        ph.setAttribute('data-ld-img-ph', '1');
        ph.setAttribute('data-ld-feat-own', '1');
        const label = img.alt ? `[图: ${img.alt.slice(0, 18)}]` : '[图]';
        ph.setAttribute('data-ld-img-label', label);
        ph.textContent = label;
        imgTargets.set(ph, img);
        img.insertAdjacentElement('beforebegin', ph);
      });
    };

    scope.add(() => {
      ctx.root.querySelectorAll('[data-ld-img-ph]').forEach((el) => el.remove());
      ctx.root.querySelectorAll('[data-ld-img-ph-bound]').forEach((el) => {
        el.removeAttribute('data-ld-img-ph-bound');
        el.removeAttribute('data-ld-img-revealed');
      });
    });

    return { scan };
  },
};

export const opHighlightFeature: FeatureModule = {
  id: 'op-highlight',
  signature(settings) {
    if (!settings.highlightOP && !settings.onlyOP) return null;
    return JSON.stringify([settings.highlightOP, settings.onlyOP, settings.opHighlightColor]);
  },
  mount(ctx) {
    const { scope, adapter, getSettings } = ctx;
    if (getSettings().onlyOP) {
      scope.style(
        'feat-only-op',
        `${adapter.postSelector}[data-ld-non-op="1"] { display: none !important; }`
      );
    }

    const scan = (root: Element) => {
      const settings = getSettings();
      const op = adapter.getTopicOwner(root);
      if (!op) return;
      root.querySelectorAll(adapter.postSelector).forEach((post) => {
        const author = adapter.getAuthorUsername(post);
        if (!author) return;
        if (author === op) {
          if (settings.highlightOP) post.setAttribute('data-ld-is-op', '1');
          post.removeAttribute('data-ld-non-op');
        } else {
          post.removeAttribute('data-ld-is-op');
          if (settings.onlyOP) post.setAttribute('data-ld-non-op', '1');
          else post.removeAttribute('data-ld-non-op');
        }
      });
    };

    scope.add(() => {
      ctx.root.querySelectorAll('[data-ld-is-op], [data-ld-non-op]').forEach((el) => {
        el.removeAttribute('data-ld-is-op');
        el.removeAttribute('data-ld-non-op');
      });
    });

    return { scan };
  },
};
