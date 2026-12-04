import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cacheDelete,
  cachedFetch,
  cacheGet,
  cacheGetStale,
  cacheSet,
  cacheStats,
  configureCacheMode,
  getCacheBudget,
  invalidateCache,
} from '../shared/services/cache';

test('cache supports fresh hits, SWR stale hits, prefix invalidation, and budget eviction', async () => {
  invalidateCache();
  configureCacheMode(false);

  cacheSet('feed:latest', { topics: [1, 2, 3] }, 40);
  assert.deepEqual(cacheGet('feed:latest'), { topics: [1, 2, 3] });
  const freshPeek = cacheGetStale<{ topics: number[] }>('feed:latest');
  assert.equal(freshPeek?.fresh, true);

  // Wait past TTL -> cacheGet returns null, but SWR cacheGetStale still serves stale value
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(cacheGet('feed:latest'), null);
  const stalePeek = cacheGetStale<{ topics: number[] }>('feed:latest');
  assert.equal(stalePeek?.fresh, false);
  assert.deepEqual(stalePeek?.value, { topics: [1, 2, 3] });

  // Prefix invalidation
  cacheSet('topic:10:1', { id: 10 }, 10_000);
  cacheSet('topic:10:2', { id: 10 }, 10_000);
  cacheSet('topic:20:1', { id: 20 }, 10_000);
  invalidateCache('topic:10:');
  assert.equal(cacheGet('topic:10:1'), null);
  assert.equal(cacheGet('topic:10:2'), null);
  assert.deepEqual(cacheGet('topic:20:1'), { id: 20 });

  // Reject single entry > 45% of max byte budget
  const huge = 'x'.repeat(2 * 1024 * 1024); // ~4 MB in UTF-16 (> 45% of 6 MB)
  cacheSet('huge:entry', huge, 10_000);
  assert.equal(cacheGet('huge:entry'), null);

  // Low-memory mode shrinks budgets
  configureCacheMode(true);
  assert.equal(getCacheBudget().maxEntries, 20);
  for (let i = 0; i < 30; i += 1) cacheSet(`k:${i}`, { i }, 10_000);
  assert.ok(cacheStats().entries <= 20);

  cacheDelete('k:29');
  assert.equal(cacheGet('k:29'), null);
  configureCacheMode(false);
  invalidateCache();
});

test('cachedFetch coalesces concurrent misses and handles deep objects safely', async () => {
  invalidateCache();
  let calls = 0;
  const loader = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, count: calls };
  };

  const [a, b, c] = await Promise.all([
    cachedFetch('coalesce:1', 10_000, loader),
    cachedFetch('coalesce:1', 10_000, loader),
    cachedFetch('coalesce:1', 10_000, loader),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a, { ok: true, count: 1 });
  assert.deepEqual(b, a);
  assert.deepEqual(c, a);

  // Cyclic object should not overflow stack in estimateBytes
  const cyclic: Record<string, unknown> = { name: 'loop' };
  cyclic.self = cyclic;
  assert.doesNotThrow(() => cacheSet('cyclic:1', cyclic, 10_000));
  assert.equal(cacheGet<{ name: string }>('cyclic:1')?.name, 'loop');
  invalidateCache();
});
