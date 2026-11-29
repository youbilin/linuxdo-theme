import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { ToastMessage } from '../types/discourse';

const MAX_VISIBLE = 3;
const TOAST_TTL = 2800;

export type ToastPush = (text: string, tone?: ToastMessage['tone']) => void;

/**
 * Toast queue with a bounded stack. Timers live in a ref so unmount never
 * leaves a pending `setState` behind, and a burst of errors collapses into the
 * newest three instead of scrolling off-screen.
 */
export function useToasts(): { toasts: ToastMessage[]; pushToast: ToastPush } {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const seqRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(
    () => () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
    },
    []
  );

  const pushToast = useCallback<ToastPush>((text, tone = 'default') => {
    const id = seqRef.current++;
    setToasts((prev) => [...prev.slice(-(MAX_VISIBLE - 1)), { id, text, tone }]);
    const timer = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== timer);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, TOAST_TTL);
    timersRef.current.push(timer);
  }, []);

  return { toasts, pushToast };
}
