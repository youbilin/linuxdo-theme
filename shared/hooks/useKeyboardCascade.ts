import { useEffect, useRef } from 'preact/hooks';

export type KeyboardLayer =
  | 'lightbox'
  | 'spotlight'
  | 'composer'
  | 'settings'
  | 'inbox'
  | 'chat'
  | 'ecosystem'
  | 'profile'
  | 'topic';

export interface KeyboardCommandHandlers {
  onToggleSpotlight: () => void;
  onToggleTheme: () => void;
  onOpenSpotlight: () => void;
  onDisableTheme: () => void;
  onRefreshFeed: () => void;
  onNextTopic: () => void;
  onPrevTopic: () => void;
  onToggleExpand: () => void;
  onToggleReaderMode?: () => void;
  onMoveSelection: (delta: 1 | -1) => void;
  /** Opens the currently highlighted feed row; return `true` when handled. */
  onOpenSelection: () => boolean | void;
  /** Closes the top-most layer only. */
  onEscape: () => boolean;
  /** True while any overlay owns the keyboard. */
  hasOverlay: boolean;
  hasTopic: boolean;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(el.isContentEditable);
}

/** Native interactive elements that own Enter activation when keyboard-focused. */
function isInteractiveTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest('button, a[href], summary, [role="button"], [role="link"], [role="tab"], [role="switch"]'));
}

/**
 * One document-level keydown listener for the whole shell.
 *
 * The previous version resubscribed on ~20 dependencies (including the feed
 * array), so every poll tick tore down and rebuilt the listener. This hook
 * subscribes once and reads the latest handlers through a ref; it also keeps
 * the shortcut table in a single readable place instead of a 90-line if-tree.
 */
export function useKeyboardCascade(handlers: KeyboardCommandHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const h = ref.current;
      const meta = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Alt+Shift+O — always available emergency escape hatch.
      if (e.altKey && e.shiftKey && key === 'o') {
        e.preventDefault();
        h.onDisableTheme();
        return;
      }

      // Ctrl+Alt+R — override Discourse's hidden `discourse/reader-mode` hotkey so it
      // never toggles `body.reader-mode` behind a custom theme.
      if (e.ctrlKey && e.altKey && (e.code === 'KeyR' || key === 'r' || e.key === '®')) {
        e.preventDefault();
        e.stopPropagation();
        h.onToggleReaderMode?.();
        return;
      }

      // ⌘/Ctrl+K — toggle Spotlight from anywhere, even inside an input.
      if (meta && key === 'k') {
        e.preventDefault();
        h.onToggleSpotlight();
        return;
      }

      if (e.key === 'Escape') {
        if (h.onEscape()) e.preventDefault();
        return;
      }

      if (isTypingTarget(e.target)) return;
      if (meta || e.altKey) return;

      // Any modal overlay on top of the shell/topic owns non-typing keys.
      if (h.hasOverlay) return;

      if (e.key === '/') {
        e.preventDefault();
        h.onOpenSpotlight();
        return;
      }

      if (h.hasTopic) {
        if (e.key === '[') {
          e.preventDefault();
          h.onPrevTopic();
        } else if (e.key === ']') {
          e.preventDefault();
          h.onNextTopic();
        } else if (key === 'w') {
          e.preventDefault();
          h.onToggleExpand();
        }
        return;
      }

      switch (key) {
        case 'r':
          e.preventDefault();
          h.onRefreshFeed();
          break;
        case 'j':
          e.preventDefault();
          h.onMoveSelection(1);
          break;
        case 'k':
          e.preventDefault();
          h.onMoveSelection(-1);
          break;
        case 'enter':
          if (!isInteractiveTarget(e.target) && h.onOpenSelection) {
            const handled = h.onOpenSelection();
            if (handled !== false) e.preventDefault();
          }
          break;
        case 't':
          e.preventDefault();
          h.onToggleTheme();
          break;
        default:
          break;
      }
    };

    // Capture phase on `window`, not bubble.
    //
    // Discourse's own shell binds document-level shortcut handlers and calls
    // `stopPropagation()` on keys it owns. A bubble-phase listener on `window`
    // therefore never runs for real key presses — the shortcut looks dead — while
    // a synthetic `dispatchEvent` (which skips that path) still works, so the bug
    // hides from naive tests. Capture runs before any document handler and cannot
    // be cancelled by them.
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
