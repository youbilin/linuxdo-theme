import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { getThemeRuntime } from '../theme/runtime';

export interface QuoteSelection {
  text: string;
  postNumber: number;
  username: string;
  top: number;
  left: number;
}

interface QuotePopoverProps {
  containerRef: RefObject<HTMLElement>;
  topicId: number | null;
  enabled: boolean;
  onQuote: (markdown: string, postNumber: number, username: string) => void;
}

/**
 * Floating "❝ 引用回复" pill that appears above highlighted text inside any
 * post's `[data-ld-part="prose"]`, generating canonical Discourse `[quote=...]`
 * markdown with one click.
 */
export function QuotePopover({ containerRef, topicId, enabled, onQuote }: QuotePopoverProps) {
  const prefix = getThemeRuntime().classPrefix;
  const [quote, setQuote] = useState<QuoteSelection | null>(null);
  const quoteRef = useRef<QuoteSelection | null>(null);
  quoteRef.current = quote;

  useEffect(() => {
    if (!enabled || !topicId) {
      if (quoteRef.current !== null) setQuote(null);
      return;
    }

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
      const anchor =
        range.commonAncestorContainer.nodeType === 1
          ? (range.commonAncestorContainer as HTMLElement)
          : range.commonAncestorContainer.parentElement;
      if (!anchor || !container.contains(anchor)) {
        clearQuote();
        return;
      }
      const prose = anchor.closest(`[data-ld-part="prose"], .${prefix}-prose`);
      const postBlock = anchor.closest<HTMLElement>('[data-post-number]');
      if (!prose || !postBlock) {
        clearQuote();
        return;
      }
      const postNumber = Number(postBlock.dataset.postNumber || 1);
      const username = postBlock.dataset.postUsername || '';
      const rect = range.getBoundingClientRect();
      if ((rect.width === 0 && rect.height === 0) || rect.bottom < 0 || rect.top > window.innerHeight) {
        clearQuote();
        return;
      }
      const left = Math.max(70, Math.min(window.innerWidth - 70, rect.left + rect.width / 2));
      const top = Math.max(64, rect.top - 42);
      setQuote({ text, postNumber, username, top, left });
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
    const onSelectionChange = () => schedule(110);
    // Passive scroll listener that short-circuits immediately when no selection pill is active.
    const onScroll = () => clearQuote();

    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keyup', onMouseUp);
    document.addEventListener('selectionchange', onSelectionChange);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('keyup', onMouseUp);
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [containerRef, topicId, enabled, prefix]);

  if (!quote || !topicId) return null;

  const handleApply = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const header = quote.username
      ? `[quote="${quote.username}, post:${quote.postNumber}, topic:${topicId}"]`
      : `[quote="post:${quote.postNumber}, topic:${topicId}"]`;
    const markdown = `${header}\n${quote.text}\n[/quote]\n\n`;
    window.getSelection()?.removeAllRanges();
    setQuote(null);
    onQuote(markdown, quote.postNumber, quote.username);
  };

  return (
    <button
      type="button"
      class={`${prefix}-quote-pop`}
      style={{
        position: 'fixed',
        top: `${Math.round(quote.top)}px`,
        left: `${Math.round(quote.left)}px`,
        transform: 'translateX(-50%)',
        zIndex: 130,
        height: '32px',
        padding: '0 13px',
        border: 'none',
        borderRadius: '999px',
        background: 'var(--ld-accent-fill, #0066cc)',
        color: '#ffffff',
        fontSize: '12.5px',
        fontWeight: 600,
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={handleApply}
    >
      ❝ 引用 #{quote.postNumber}
    </button>
  );
}
