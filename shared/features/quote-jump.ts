/* ==========================================================================
   Quote Jump & Return Stack (from czm15053/im)
   - Clicking an `aside.quote[data-post]` jumps to the referenced floor with
     a highlight pulse and pushes the origin onto a return stack.
   - Displays a compact "返回 #N" floating pill to jump right back.
   ========================================================================== */

import type { FeatureModule } from './types';

export interface QuoteJumpEntry {
  postNumber: number;
  scrollTop: number;
}

export class QuoteJumpStack {
  private stack: QuoteJumpEntry[] = [];

  push(entry: QuoteJumpEntry): void {
    if (entry.postNumber <= 0 && entry.scrollTop < 0) return;
    this.stack.push(entry);
    if (this.stack.length > 20) this.stack.shift();
  }

  pop(): QuoteJumpEntry | null {
    return this.stack.pop() || null;
  }

  peek(): QuoteJumpEntry | null {
    return this.stack.length ? this.stack[this.stack.length - 1] : null;
  }

  get size(): number {
    return this.stack.length;
  }

  clear(): void {
    this.stack.length = 0;
  }
}

const QUOTE_JUMP_STYLE = `
[data-ld-quote-return] {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 2147482500;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid rgba(128, 128, 128, 0.35);
  background: rgba(24, 26, 32, 0.92);
  color: #f5f5f7;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
}
[data-ld-quote-flash="1"] {
  outline: 2px solid #3370ff !important;
  outline-offset: 2px;
  transition: outline-color 0.6s ease;
}
`;

export const quoteJumpFeature: FeatureModule = {
  id: 'quote-jump',
  signature(settings) {
    return settings.quoteJumpEnabled ? 'on' : null;
  },
  mount(ctx) {
    const { scope, adapter, callbacks } = ctx;
    scope.style('feat-quote-jump', QUOTE_JUMP_STYLE);

    const stack = new QuoteJumpStack();
    let returnBtn: HTMLButtonElement | null = null;

    const getScroller = (): HTMLElement | null =>
      ctx.root.querySelector<HTMLElement>('[data-ld-part="sheet-scroll"], [data-ld-scroller]') ||
      (document.scrollingElement as HTMLElement | null);

    const resolveCurrentTopicId = (): number => {
      const attr =
        ctx.root.getAttribute('data-ld-topic-id') ||
        ctx.root.querySelector('[data-ld-topic-id]')?.getAttribute('data-ld-topic-id');
      if (attr) {
        const n = Number(attr);
        if (Number.isFinite(n) && n > 0) return n;
      }
      try {
        const m = /^\/t\/(?:[^/]+\/)?(\d+)/i.exec(location.pathname);
        if (m) return Number(m[1]) || 0;
      } catch {
        /* ignore */
      }
      return 0;
    };

    const flashPost = (el: Element) => {
      el.setAttribute('data-ld-quote-flash', '1');
      scope.timeout(() => el.removeAttribute('data-ld-quote-flash'), 1400);
    };

    const syncReturnPill = () => {
      const top = stack.peek();
      if (!top) {
        returnBtn?.remove();
        returnBtn = null;
        return;
      }
      if (!returnBtn) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-ld-quote-return', '1');
        btn.setAttribute('data-ld-feat-own', '1');
        btn.addEventListener('click', () => {
          const entry = stack.pop();
          if (entry) {
            const scroller = getScroller();
            if (scroller && entry.scrollTop >= 0) {
              scroller.scrollTo({ top: entry.scrollTop, behavior: 'smooth' });
            } else if (entry.postNumber > 0) {
              callbacks.onJumpToPost?.(entry.postNumber);
            }
          }
          syncReturnPill();
        });
        document.body.appendChild(btn);
        returnBtn = btn;
      }
      returnBtn.textContent = `↩ 返回 #${top.postNumber || '原处'} (${stack.size})`;
    };

    scope.on(ctx.root as HTMLElement, 'click', (e: MouseEvent) => {
      const target = e.target as Element | null;
      const quote = target?.closest?.<HTMLElement>('aside.quote[data-post]');
      if (!quote) return;
      // Don't hijack explicit external links inside quote body
      if (target?.closest('a[href]')) return;
      const targetPost = Number(quote.getAttribute('data-post') || 0);
      if (!targetPost) return;

      // Guard cross-topic quotes: never jump to `#N` of the CURRENT topic if
      // the quoted block explicitly references a DIFFERENT Discourse topic.
      const quoteTopicId = Number(quote.getAttribute('data-topic') || 0);
      const currentTopicId = resolveCurrentTopicId();
      if (quoteTopicId > 0 && currentTopicId > 0 && quoteTopicId !== currentTopicId) {
        const backLink = quote.querySelector<HTMLAnchorElement>('.title a[href], a.back[href]');
        if (backLink) backLink.click();
        return;
      }

      const sourcePostEl = quote.closest(adapter.postSelector);
      const sourcePostNum = sourcePostEl ? adapter.getPostNumber(sourcePostEl) : 0;
      const scroller = getScroller();
      stack.push({
        postNumber: sourcePostNum,
        scrollTop: scroller ? scroller.scrollTop : window.scrollY,
      });

      const dest = ctx.root.querySelector(
        `${adapter.postSelector}[data-ld-post-number="${targetPost}"], ${adapter.postSelector}[data-post-number="${targetPost}"], #post_${targetPost}`
      );
      if (dest) {
        e.preventDefault();
        dest.scrollIntoView({ behavior: 'smooth', block: 'center' });
        flashPost(dest);
        syncReturnPill();
      } else if (callbacks.onJumpToPost) {
        e.preventDefault();
        callbacks.onJumpToPost(targetPost);
        syncReturnPill();
      }
    });

    scope.add(() => {
      stack.clear();
      returnBtn?.remove();
      returnBtn = null;
    });
  },
};
