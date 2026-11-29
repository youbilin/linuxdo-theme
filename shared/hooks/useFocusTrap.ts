import { useEffect, useRef } from 'preact/hooks';
import { themeScrollElement } from '../theme/dom';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) =>
      el.offsetParent !== null ||
      el.getClientRects().length > 0 ||
      el === document.activeElement
  );
}

/**
 * Modal focus contract for every sheet / dialog in the shell.
 *
 * Without this, Tab walks straight out of an open topic sheet into the feed
 * behind it, and closing the sheet drops focus on <body> so the next Tab
 * restarts at the top of the page. This hook:
 *   1. remembers the element that opened the layer,
 *   2. moves focus to the layer (or its first focusable child),
 *   3. keeps Tab/Shift+Tab cycling inside it,
 *   4. restores focus on unmount.
 *
 * `active` is false for layers that are mounted-but-closed (the topic sheet and
 * chat sheet keep their DOM around for the transition).
 */
export function useFocusTrap<T extends HTMLElement>(
  active: boolean,
  options?: { initialFocus?: string }
) {
  const containerRef = useRef<T>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previous = document.activeElement as HTMLElement | null;
    restoreRef.current = previous && previous !== document.body ? previous : null;

    const pickInitial = () => {
      const initial = options?.initialFocus
        ? container.querySelector<HTMLElement>(options.initialFocus)
        : null;
      return initial || focusableWithin(container)[0] || container;
    };

    // The layer animates in (visibility/opacity/transform). Focusing a node
    // that is still `visibility: hidden` is a silent no-op, so retry across a
    // few frames until the container is really visible. Bounded: ~1s, then give
    // up rather than fighting the user.
    let raf = 0;
    let attempts = 0;
    const tryFocus = () => {
      attempts += 1;
      const style = getComputedStyle(container);
      const ready =
        style.visibility !== 'hidden' && container.getClientRects().length > 0;
      if (ready) {
        if (!container.contains(document.activeElement)) {
          const target = pickInitial();
          if (target === container && !container.hasAttribute('tabindex')) {
            container.setAttribute('tabindex', '-1');
          }
          target.focus({ preventScroll: true });
        }
        if (container.contains(document.activeElement)) return;
      }
      if (attempts < 60) raf = requestAnimationFrame(tryFocus);
    };
    raf = requestAnimationFrame(tryFocus);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = focusableWithin(container);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (!current || !container.contains(current)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown, true);
      const back = restoreRef.current;
      restoreRef.current = null;
      if (back && document.contains(back)) {
        back.focus({ preventScroll: true });
        return;
      }
      // The opener is often a list row that just re-rendered (read state changed)
      // and lost its DOM node. Fall back to the nearest stable target: the
      // scroller itself, so the next Tab continues from the feed.
      const scroller = themeScrollElement();
      if (scroller) {
        if (!scroller.hasAttribute('tabindex')) scroller.setAttribute('tabindex', '-1');
        scroller.focus({ preventScroll: true });
      }
    };
  }, [active, options?.initialFocus]);

  return containerRef;
}
