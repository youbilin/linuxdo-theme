/* ==========================================================================
   Byte-budgeted LRU + TTL cache shared by every theme.
   - Entries are evicted by both count and approximate byte size
   - Low-memory mode shrinks both budgets and TTL
   - `cachedFetch()` coalesces concurrent loads (stampede protection)
   ========================================================================== */

import { withDedupe } from '../utils/async';

interface CacheEntry {
  value: unknown;
  expiresAt: number;
  staleUntil: number;
  bytes: number;
}

const cacheMap = new Map<string, CacheEntry>();
let totalCacheBytes = 0;
let maxCacheEntries = 64;
let maxCacheBytes = 6 * 1024 * 1024;
let defaultTtlMs = 45_000;
const STALE_GRACE_MS = 5 * 60_000;

export interface CacheBudget {
  maxEntries: number;
  maxBytes: number;
  defaultTtlMs: number;
}

export function configureCacheMode(lowMemory: boolean): void {
  maxCacheEntries = lowMemory ? 20 : 64;
  maxCacheBytes = lowMemory ? 2 * 1024 * 1024 : 6 * 1024 * 1024;
  defaultTtlMs = lowMemory ? 20_000 : 45_000;
  evictCache();
}

export function getCacheBudget(): CacheBudget {
  return { maxEntries: maxCacheEntries, maxBytes: maxCacheBytes, defaultTtlMs };
}

function estimateBytes(value: unknown, depth = 0): number {
  if (value == null) return 64;
  if (typeof value === 'string') return value.length * 2;
  if (typeof value === 'number' || typeof value === 'boolean') return 8;
  if (depth >= 6) return 128;
  if (Array.isArray(value)) {
    let sum = 64;
    for (let i = 0; i < value.length; i += 1) sum += estimateBytes(value[i], depth + 1);
    return sum;
  }
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (Array.isArray(o.posts)) {
      let sum = 2048;
      for (const p of o.posts as Array<{ cooked?: string; raw?: string }>) {
        sum += (p?.cooked?.length || 0) * 2 + (p?.raw?.length || 0) * 2 + 512;
      }
      return sum;
    }
    if (Array.isArray(o.topics)) {
      return (o.topics as unknown[]).length * 768 + 512;
    }
    let sum = 64;
    for (const key in o) {
      if (Object.prototype.hasOwnProperty.call(o, key)) {
        sum += key.length * 2 + estimateBytes(o[key], depth + 1);
      }
    }
    return sum;
  }
  return 512;
}

function evictCache(): void {
  const now = Date.now();
  for (const [key, entry] of cacheMap) {
    if (entry.staleUntil <= now) {
      totalCacheBytes = Math.max(0, totalCacheBytes - entry.bytes);
      cacheMap.delete(key);
    }
  }
  while (cacheMap.size > maxCacheEntries || totalCacheBytes > maxCacheBytes) {
    const first = cacheMap.keys().next().value;
    if (first === undefined) break;
    const entry = cacheMap.get(first);
    if (entry) totalCacheBytes = Math.max(0, totalCacheBytes - entry.bytes);
    cacheMap.delete(first);
  }
}

export function cacheGet<T>(key: string): T | null {
  const entry = cacheMap.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (entry.expiresAt <= now) {
    if (entry.staleUntil <= now) {
      totalCacheBytes = Math.max(0, totalCacheBytes - entry.bytes);
      cacheMap.delete(key);
    }
    return null;
  }
  // Touch for LRU ordering
  cacheMap.delete(key);
  cacheMap.set(key, entry);
  return entry.value as T;
}

/**
 * Stale-While-Revalidate peek: returns fresh hits with `fresh: true`, and
 * recently-expired hits (within the stale grace window) with `fresh: false` so
 * feed switches paint immediately while revalidating silently in the background.
 */
export function cacheGetStale<T>(key: string): { value: T; fresh: boolean } | null {
  const entry = cacheMap.get(key);
  if (!entry) return null;
  const now = Date.now();
  if (entry.staleUntil <= now) {
    totalCacheBytes = Math.max(0, totalCacheBytes - entry.bytes);
    cacheMap.delete(key);
    return null;
  }
  cacheMap.delete(key);
  cacheMap.set(key, entry);
  return { value: entry.value as T, fresh: entry.expiresAt > now };
}

export function cacheSet(key: string, value: unknown, ttlMs = defaultTtlMs): void {
  const bytes = estimateBytes(value);
  // Never let one entry eat the whole budget
  if (bytes > maxCacheBytes * 0.45) return;
  const old = cacheMap.get(key);
  if (old) {
    totalCacheBytes = Math.max(0, totalCacheBytes - old.bytes);
    cacheMap.delete(key);
  }
  const now = Date.now();
  cacheMap.set(key, {
    value,
    expiresAt: now + ttlMs,
    staleUntil: now + ttlMs + STALE_GRACE_MS,
    bytes,
  });
  totalCacheBytes += bytes;
  evictCache();
}

export function cacheDelete(key: string): void {
  const entry = cacheMap.get(key);
  if (!entry) return;
  totalCacheBytes = Math.max(0, totalCacheBytes - entry.bytes);
  cacheMap.delete(key);
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    cacheMap.clear();
    totalCacheBytes = 0;
    return;
  }
  for (const [key, entry] of cacheMap) {
    if (key.startsWith(prefix)) {
      totalCacheBytes = Math.max(0, totalCacheBytes - entry.bytes);
      cacheMap.delete(key);
    }
  }
}

/** Read-through cache with request coalescing; `loader` & `cacheSet` only run once per miss. */
export async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const hit = cacheGet<T>(key);
  if (hit !== null) return hit;
  return withDedupe(key, async () => {
    const value = await loader();
    cacheSet(key, value, ttlMs);
    return value;
  });
}

export function cacheStats(): { entries: number; bytes: number } {
  return { entries: cacheMap.size, bytes: totalCacheBytes };
}
