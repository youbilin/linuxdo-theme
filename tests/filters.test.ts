import test from 'node:test';
import assert from 'node:assert/strict';
import type { LdTopicListItem } from '../shared/types/discourse';
import { DEFAULT_SETTINGS } from '../shared/services/storage';
import { filterTopicList, validateKeywordPattern } from '../shared/services/filters';

function makeTopic(overrides: Partial<LdTopicListItem> = {}): LdTopicListItem {
  return {
    id: 1,
    title: 'Hello LINUX DO',
    slug: 'hello-linux-do',
    posts_count: 10,
    reply_count: 9,
    highest_post_number: 10,
    created_at: '2026-01-01T00:00:00Z',
    last_posted_at: '2026-01-01T00:00:00Z',
    bumped_at: '2026-01-01T00:00:00Z',
    views: 100,
    like_count: 5,
    category_id: 4,
    tags: [{ name: 'ai', slug: 'ai' }],
    pinned: false,
    closed: false,
    archived: false,
    author: { id: 10, username: 'alice', avatar_template: '' },
    lastPoster: null,
    ...overrides,
  };
}

test('validateKeywordPattern validates plain strings and rejects invalid/ReDoS regex', () => {
  assert.equal(validateKeywordPattern('deepseek', false), null);
  assert.equal(validateKeywordPattern('^claude|gemini$', true), null);
  assert.ok(validateKeywordPattern('', false));
  assert.ok(validateKeywordPattern('[unclosed', true));
  assert.ok(validateKeywordPattern('(a+)+$', true));
});

test('filterTopicList filters pinned, closed, muted, blocked, and keyword rules', () => {
  const topics = [
    makeTopic({ id: 1, title: 'Normal Topic' }),
    makeTopic({ id: 2, title: 'Pinned Announcement', pinned: true }),
    makeTopic({ id: 3, title: 'Closed Topic', closed: true }),
    makeTopic({ id: 4, title: 'Muted Category', category_id: 99 }),
    makeTopic({ id: 5, title: 'Spam Post', author: { id: 9, username: 'spammer', avatar_template: '' } }),
    makeTopic({ id: 6, title: 'Buy Cheap VPS' }),
  ];

  const settings = {
    ...DEFAULT_SETTINGS,
    hidePinnedTopics: true,
    hideClosedTopics: true,
    mutedCategoryIds: [99],
    blockedUsersLocal: ['spammer'],
    keywordFilters: [
      { id: 'r1', pattern: 'cheap\\s+vps', target: 'title' as const, isRegex: true, enabled: true },
    ],
  };

  const res = filterTopicList(topics, settings, { readTopicIds: new Set(), activeCategoryId: null });
  assert.deepEqual(res.visible.map((t) => t.id), [1]);
  assert.equal(res.hiddenCount, 5);

  const revealed = filterTopicList(topics, settings, {
    readTopicIds: new Set(),
    activeCategoryId: null,
    temporarilyShowHidden: true,
  });
  assert.equal(revealed.visible.length, 6);
});
