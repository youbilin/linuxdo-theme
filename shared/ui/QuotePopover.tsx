import { render } from 'preact';
import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { themeRootElement } from '../theme/dom';
import { getThemeRuntime } from '../theme/runtime';
import { computeQuotePopoverPosition } from '../utils/quote-position';

export interface QuoteSelection {
  text: string;
  postNumber: number;
  username: string;
  top: number;
  left: number;
  placement: 'above' | 'below';
}

interface QuotePopoverProps {
  containerRef: RefObject<HTMLElement>;
  topicId: number | null;
  enabled: boolean;
  onQuote: (markdown: string, postNumber: number, username: string) => void;
}

function nodeToElement(node: Node | null): HTMLElement | null {
  if (!node) return null;
  return node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
}

function isEditableNode(el: HTMLElement | null): boolean {
  if (!el) return false;
  return Boolean(el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
}

/**
 * Checks whether `el` or any of its ancestors establishes a transformed /
 * contained fixed-position containing block. Rendering `position: fixed` inside
 * such an ancestor shifts viewport coordinates by the ancestor's rect and clips
 * against `overflow: hidden` — which is why mounting inside a sheet panel sent
 * the quote button flying off-screen.
 */
function hasFixedOffsetAncestor(el: HTMLElement | null): boolean {
  let cur: HTMLElement | null = el;
  while (cur && cur !== document.documentElement && cur !== document.body) {
    const cs = window.getComputedStyle(cur);
    if (
      (cs.transform && cs.transform !== 'none') ||
      (cs.perspective && cs.perspective !== 'none') ||
      (cs.filter && cs.filter !== 'none') ||
      (cs.backdropFilter && cs.backdropFilter !== 'none') ||
      /\b(layout|paint|strict|content)\b/.test(cs.contain || '')
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function resolvePortalParent(): HTMLElement {
  const root = themeRootElement();
  if (root && !hasFixedOffsetAncestor(root)) return root;
  return document.body || document.documentElement;
}

/**
 * Floating "❝ 引用 #N" pill that appears cleanly anchored next to highlighted
 * text inside any post's `[data-ld-part="prose"]`, generating canonical
 * Discourse `[quote=...]` markdown with one click.
 *
 * Renders into a viewport-anchored portal outside the reading sheet's
 * `transform` / `contain: layout` / `overflow: hidden` panel so coordinates
 * from `Range.getClientRects()` always align pixel-accurately with the text.
 */
export function QuotePopover({ containerRef, topicId, enabled, onQuote }: QuotePopoverProps) {
  const prefix = getThemeRuntime().classPrefix;
  const [quote, setQuote] = useState<QuoteSelection | null>(null);
  const quoteRef = useRef<QuoteSelection | null>(null);
  quoteRef.current = quote;
  const onQuoteRef = useRef(onQuote);
  onQuoteRef.current = onQuote;
  const portalHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled || !topicId) {
      if (quoteRef.current !== null) setQuote(null);
      return;
    }

    const proseSelector = `[data-ld-part="prose"], .${prefix}-prose`;

    const clearQuote = () => {
      if (quoteRef.current !== null) setQuote(null);
    };

    const updateSelection = () => {
      const container = containerRef.current;
      const sel = window.getSelection();
      if (!container || !sel || sel.isCollapsed || sel.rangeCount === 0) {
        clearQuote();
        return;
      }
      const text = sel.toString().trim();
      if (text.length < 2 || text.length > 1200) {
        clearQuote();
        return;
      }

      const range = sel.getRangeAt(0);
      const startEl = nodeToElement(range.startContainer);
      const endEl = nodeToElement(range.endContainer);
      const commonEl = nodeToElement(range.commonAncestorContainer);
      if (!startEl || !endEl || !commonEl) {
        clearQuote();
        return;
      }
      if (!container.contains(startEl) || !container.contains(endEl)) {
        clearQuote();
        return;
      }
      if (isEditableNode(startEl) || isEditableNode(endEl)) {
        clearQuote();
        return;
      }

      // Allow dragging slightly past the end of a prose paragraph into the same
      // post block's padding without losing the quote pill.
      const prose =
        commonEl.closest(proseSelector) ||
        startEl.closest(proseSelector) ||
        endEl.closest(proseSelector);
      const postBlock =
        startEl.closest<HTMLElement>('[data-post-number]') ||
        commonEl.closest<HTMLElement>('[data-post-number]');
      if (!prose || !postBlock) {
        clearQuote();
        return;
      }

      const postNumber = Number(postBlock.dataset.postNumber || 1);
      const username = postBlock.dataset.postUsername || '';
      const scroller = container.closest<HTMLElement>('[data-ld-part="sheet-scroll"]') || container;
      const pos = computeQuotePopoverPosition({
        clientRects: Array.from(range.getClientRects()),
        boundingRect: range.getBoundingClientRect(),
        containerBounds: scroller.getBoundingClientRect(),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      });
      if (!pos) {
        clearQuote();
        return;
      }
      setQuote({ text, postNumber, username, ...pos });
    };

    let timer: number | null = null;
    const schedule = (delay = 20) => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        updateSelection();
      }, delay);
    };
    const onMouseUp = () => schedule(15);
    const onSelectionChange = () => schedule(100);
    const onScrollOrResize = () => clearQuote();
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && portalHostRef.current?.contains(target)) return;
      clearQuote();
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('touchend', onMouseUp, { passive: true });
    document.addEventListener('keyup', onMouseUp);
    document.addEventListener('selectionchange', onSelectionChange);
    window.addEventListener('scroll', onScrollOrResize, { capture: true, passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('touchend', onMouseUp);
      document.removeEventListener('keyup', onMouseUp);
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [containerRef, topicId, enabled, prefix]);

  // Mount/unmount the viewport-anchored portal cleanly without requiring `preact/compat`.
  useEffect(() => {
    if (!quote || !topicId) {
      if (portalHostRef.current) {
        render(null, portalHostRef.current);
        portalHostRef.current.remove();
        portalHostRef.current = null;
      }
      return;
    }

    let host = portalHostRef.current;
    const parent = resolvePortalParent();
    if (!host || host.parentElement !== parent) {
      if (host) {
        render(null, host);
        host.remove();
      }
      host = document.createElement('div');
      host.setAttribute('data-ld-quote-portal', '');
      host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:95;';
      parent.appendChild(host);
      portalHostRef.current = host;
    }

    const handleApply = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const header = quote.username
        ? `[quote="${quote.username}, post:${quote.postNumber}, topic:${topicId}"]`
        : `[quote="post:${quote.postNumber}, topic:${topicId}"]`;
      const markdown = `${header}\n${quote.text}\n[/quote]\n\n`;
      window.getSelection()?.removeAllRanges();
      setQuote(null);
      onQuoteRef.current(markdown, quote.postNumber, quote.username);
    };

    render(
      <button
        type="button"
        class={`${prefix}-quote-pop`}
        data-ld-part="quote-popover"
        data-placement={quote.placement}
        style={{
          top: `${quote.top}px`,
          left: `${quote.left}px`,
        }}
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleApply}
      >
        ❝ 引用 #{quote.postNumber}
      </button>,
      host
    );
  }, [quote, topicId, prefix]);

  useEffect(
    () => () => {
      if (portalHostRef.current) {
        render(null, portalHostRef.current);
        portalHostRef.current.remove();
        portalHostRef.current = null;
      }
    },
    []
  );

  return null;
}
