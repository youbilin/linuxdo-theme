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

/** Active modal stack — only the top-most trap intercepts Tab/Shift+Tab. */
const activeTrapStack: HTMLElement[] = [];

/**
 * Modal focus contract for every sheet / dialog in the shell.
 *
 * Without this, Tab walks straight out of an open topic sheet into the feed
 * behind it, and closing the sheet drops focus on <body> so the next Tab
 * restarts at the top of the page. Stacking traps ensures nested overlays
 * (e.g. Lightbox or ProfileSheet opened on top of TopicSheet) own Tab cleanly.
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

    const existingIdx = activeTrapStack.indexOf(container);
    if (existingIdx >= 0) activeTrapStack.splice(existingIdx, 1);
    activeTrapStack.push(container);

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
      if (activeTrapStack[activeTrapStack.length - 1] !== container) return;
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
      // Yield to any nested overlay mounted above this trap.
      if (activeTrapStack[activeTrapStack.length - 1] !== container) return;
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
      const idx = activeTrapStack.lastIndexOf(container);
      if (idx >= 0) activeTrapStack.splice(idx, 1);

      const back = restoreRef.current;
      restoreRef.current = null;
      if (back && document.contains(back)) {
        back.focus({ preventScroll: true });
        return;
      }
      // If another modal remains active underneath, hand focus back to it
      // rather than dropping out to the background scroller.
      const nextTop = activeTrapStack[activeTrapStack.length - 1];
      if (nextTop && document.contains(nextTop)) {
        const target = focusableWithin(nextTop)[0] || nextTop;
        target.focus({ preventScroll: true });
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
