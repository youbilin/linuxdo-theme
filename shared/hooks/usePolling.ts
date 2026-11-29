import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

export interface PollingOptions {
  intervalMs: number;
  enabled?: boolean;
  /** Run once immediately after mount instead of waiting a full interval. */
  immediate?: boolean;
  maxIntervalMs?: number;
  /**
   * Restart (and abort the in-flight run) when this value changes, e.g. the
   * active chat channel. Without it, a slow response for the previous key can
   * land after the UI switched and merge stale data into the new view.
   */
  resetKey?: string | number;
}

/**
 * Visibility-aware polling on a self-rescheduling timeout:
 * - never overlaps runs
 * - pauses while the tab is hidden and catches up on return
 * - backs off on failures, resets on success (return `false` to force backoff)
 */
export function usePolling(
  task: (signal: AbortSignal) => Promise<boolean | void> | boolean | void,
  options: PollingOptions
): void {
  const taskRef = useRef(task);
  taskRef.current = task;
  const {
    intervalMs,
    enabled = true,
    immediate = false,
    maxIntervalMs = 5 * 60_000,
    resetKey,
  } = options;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const controller = new AbortController();
    let timer: number | null = null;
    let running = false;
    let delay = Math.max(1_000, intervalMs);

    const schedule = (ms: number) => {
      if (cancelled) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(tick, ms);
    };

    const tick = async () => {
      if (cancelled || controller.signal.aborted) return;
      if (document.visibilityState !== 'visible') {
        schedule(Math.max(1_000, intervalMs));
        return;
      }
      if (running) {
        schedule(delay);
        return;
      }
      running = true;
      try {
        const result = await taskRef.current(controller.signal);
        delay = result === false
          ? Math.min(maxIntervalMs, Math.max(intervalMs, delay * 2))
          : Math.max(1_000, intervalMs);
      } catch {
        delay = Math.min(maxIntervalMs, Math.max(intervalMs, delay * 2));
      } finally {
        running = false;
        schedule(delay);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || cancelled) return;
      delay = Math.max(1_000, intervalMs);
      if (timer !== null) window.clearTimeout(timer);
      schedule(0);
    };

    document.addEventListener('visibilitychange', onVisibility);
    schedule(immediate ? 0 : Math.max(1_000, intervalMs));

    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, intervalMs, immediate, maxIntervalMs, resetKey]);
}
