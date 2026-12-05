import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdvancedSearchQuery,
  countActiveSearchFilters,
  createEmptyAdvancedFilters,
  isRunnableSearchQuery,
} from '../shared/utils/search-query';

test('buildAdvancedSearchQuery composes full Discourse advanced search syntax cleanly', () => {
  const filters = {
    ...createEmptyAdvancedFilters(),
    categorySlug: 'develop:ai',
    author: '@neo',
    tags: '#claude, 开源  linux',
    status: 'solved' as const,
    scope: 'title' as const,
    timeRange: '7d' as const,
    minLikes: '10',
    minPosts: '5',
    order: 'likes' as const,
  };
  const now = new Date('2026-12-05T12:00:00Z');
  const q = buildAdvancedSearchQuery('docker', filters, now);

  assert.equal(
    q,
    'docker #develop:ai @neo tags:claude,开源,linux status:solved in:title after:2026-11-28 min_likes:10 min_posts:5 order:likes'
  );
  assert.equal(countActiveSearchFilters(filters), 9);
  assert.equal(isRunnableSearchQuery('', filters), true);
});

test('buildAdvancedSearchQuery respects custom date bounds and avoids duplicating typed operators', () => {
  const filters = {
    ...createEmptyAdvancedFilters(),
    author: 'bob',
    order: 'latest' as const,
    timeRange: 'custom' as const,
    after: '2026-01-01',
    before: '2026-06-30',
  };
  const q = buildAdvancedSearchQuery('nginx @alice order:views', filters);
  // Existing @alice and order:views in free text must not be duplicated
  assert.equal(q, 'nginx @alice order:views after:2026-01-01 before:2026-06-30');
});

test('isRunnableSearchQuery allows filter-only search and blocks single-char bare text', () => {
  const empty = createEmptyAdvancedFilters();
  assert.equal(isRunnableSearchQuery('', empty), false);
  assert.equal(isRunnableSearchQuery('a', empty), false);
  assert.equal(isRunnableSearchQuery('ai', empty), true);
  assert.equal(isRunnableSearchQuery('', { ...empty, status: 'solved' }), true);
});
