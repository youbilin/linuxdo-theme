/* ==========================================================================
   Background-Safe Sleep Timer
   - Avoids Chrome's hidden-tab timer throttling (>=1000ms / 60s clamp) so
     Auto-Browse keeps running smoothly when the user switches to other tabs.
   - Priority:
       1. MV3 Service Worker `LD_BG_SLEEP` bridge (`globalThis.__LD_BG_SLEEP__`)
       2. Inline Blob Web Worker timer fallback (for standalone userscripts)
       3. Standard `setTimeout` fallback
   ========================================================================== */

export type BgSleepFn = (ms: number, signal?: AbortSignal) => Promise<void>;

const GLOBAL_BG_SLEEP_KEY = '__LD_BG_SLEEP__';

export function configureBgSleep(fn: BgSleepFn | null): void {
  const g = globalThis as Record<string, unknown>;
  if (fn) g[GLOBAL_BG_SLEEP_KEY] = fn;
  else delete g[GLOBAL_BG_SLEEP_KEY];
}

function getConfiguredBgSleep(): BgSleepFn | null {
  const g = globalThis as Record<string, unknown>;
  const fn = g[GLOBAL_BG_SLEEP_KEY];
  return typeof fn === 'function' ? (fn as BgSleepFn) : null;
}

let workerSingleton: Worker | null | undefined;
let workerSeq = 0;
const workerWaiters = new Map<number, () => void>();

function getTimerWorker(): Worker | null {
  if (workerSingleton !== undefined) return workerSingleton;
  if (typeof Worker !== 'function' || typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function') {
    workerSingleton = null;
    return null;
  }
  try {
    const src = 'self.onmessage=function(e){var d=e.data;setTimeout(function(){self.postMessage(d.id);},d.ms);};';
    const blob = new Blob([src], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    w.onmessage = (e: MessageEvent<number>) => {
      const cb = workerWaiters.get(e.data);
      if (cb) {
        workerWaiters.delete(e.data);
        cb();
      }
    };
    w.onerror = () => {
      workerSingleton = null;
      for (const cb of workerWaiters.values()) cb();
      workerWaiters.clear();
    };
    workerSingleton = w;
  } catch {
    workerSingleton = null;
  }
  return workerSingleton;
}

/**
 * Sleeps for `ms` without background-tab throttling.
 * Resolves `true` when the timer completes, or `false` if aborted via `signal`.
 */
export async function bgSleep(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return false;
  const delay = Math.max(0, Math.round(ms));
  if (delay === 0) return true;

  const custom = getConfiguredBgSleep();
  if (custom) {
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          reject(new Error('aborted'));
        };
        if (signal) {
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener('abort', onAbort, { once: true });
        }
        void custom(delay, signal)
          .then(() => {
            if (settled) return;
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            resolve();
          })
          .catch((err) => {
            if (settled) return;
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            reject(err);
          });
      });
      return !signal?.aborted;
    } catch {
      if (signal?.aborted) return false;
      /* fall through to worker / setTimeout */
    }
  }

  const worker = getTimerWorker();
  if (worker) {
    return new Promise<boolean>((resolve) => {
      const id = ++workerSeq;
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        workerWaiters.delete(id);
        signal?.removeEventListener('abort', onAbort);
        resolve(ok);
      };
      const onAbort = () => finish(false);
      signal?.addEventListener('abort', onAbort, { once: true });
      workerWaiters.set(id, () => finish(true));
      try {
        worker.postMessage({ id, ms: delay });
      } catch {
        workerWaiters.delete(id);
        signal?.removeEventListener('abort', onAbort);
        const timer = globalThis.setTimeout(() => finish(true), delay);
        signal?.addEventListener(
          'abort',
          () => {
            globalThis.clearTimeout(timer);
            finish(false);
          },
          { once: true }
        );
      }
    });
  }

  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', onAbort);
      resolve(ok);
    };
    const timer = globalThis.setTimeout(() => finish(true), delay);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      finish(false);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
