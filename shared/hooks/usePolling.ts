import { useEffect, useRef } from 'preact/hooks';
import { isCfChallengeActive } from '../services/http';

export interface PollingOptions {
  intervalMs: number;
  enabled?: boolean;
  /** Run once immediately after mount instead of waiting a full interval. */
  immediate?: boolean;
  /** Optional staggered delay before the first run (avoids boot-time request bursts). */
  initialDelayMs?: number;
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
    initialDelayMs,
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
    let lastRunAt = 0;

    const schedule = (ms: number) => {
      if (cancelled) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(tick, ms);
    };

    const tick = async () => {
      if (cancelled || controller.signal.aborted) return;
      if (document.visibilityState !== 'visible' || isCfChallengeActive()) {
        schedule(Math.max(1_000, intervalMs));
        return;
      }
      if (running) {
        schedule(delay);
        return;
      }
      running = true;
      lastRunAt = Date.now();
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
      if (document.visibilityState !== 'visible' || cancelled || isCfChallengeActive()) return;
      const base = Math.max(1_000, intervalMs);
      delay = base;
      const elapsed = Date.now() - lastRunAt;
      // Avoid firing a burst of requests when switching browser tabs rapidly;
      // catch up immediately only when at least a brief cooldown has elapsed.
      const cooldown = Math.min(base, 15_000);
      const wait = elapsed >= cooldown ? 0 : Math.max(250, cooldown - elapsed);
      schedule(wait);
    };

    document.addEventListener('visibilitychange', onVisibility);
    const firstWait =
      typeof initialDelayMs === 'number'
        ? Math.max(0, initialDelayMs)
        : immediate
          ? 0
          : Math.max(1_000, intervalMs);
    schedule(firstWait);

    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, intervalMs, immediate, initialDelayMs, maxIntervalMs, resetKey]);
}
