/* Shared async primitives used by the HTTP client and services. */

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return e.name === 'AbortError' || e.name === 'TimeoutError' || e.code === 20;
}

export function abortError(): DOMException {
  return new DOMException('The operation was aborted.', 'AbortError');
}

const inflight = new Map<string, Promise<unknown>>();

/**
 * Coalesces identical concurrent requests. Followers share the leader's
 * promise; the entry is removed as soon as it settles so failures retry.
 */
export function withDedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fn().finally(() => {
    if (inflight.get(key) === promise) inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}
