import test from 'node:test';
import assert from 'node:assert/strict';
import type { LdPostItem } from '../shared/types/discourse';
import {
  analyzePostStream,
  collectTailGhostIds,
  sliceGapBatch,
} from '../shared/utils/post-stream';

function makePost(floor: number, id = floor * 10): LdPostItem {
  return {
    id,
    topic_id: 1000,
    post_number: floor,
    post_type: 1,
    username: `u${floor}`,
    avatar_template: '',
    created_at: '2026-01-01T00:00:00Z',
    cooked: `<p>post ${floor}</p>`,
    reply_count: 0,
    reactions: [],
    current_user_reaction: null,
    like_count: 0,
    liked: false,
    can_like: true,
    can_undo_like: true,
    boosts: [],
    can_boost: true,
    bookmarked: false,
  };
}

function makeStream(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i + 1) * 10);
}

test('analyzePostStream: initial page has only trailing posts and no skipped gaps', () => {
  const stream = makeStream(300);
  const posts = Array.from({ length: 20 }, (_, i) => makePost(i + 1));

  const layout = analyzePostStream(stream, posts);
  assert.equal(layout.leadingGap, null);
  assert.equal(layout.gapsBeforePostId.size, 0);
  assert.equal(layout.skippedCount, 0);
  assert.equal(layout.trailingIds.length, 280);
  assert.equal(layout.trailingIds[0], 210);
  assert.equal(layout.atBottom, false);
  assert.equal(layout.lastLoadedFloor, 20);
});

test('analyzePostStream: jumping to bottom yields zero trailing IDs and one on-demand middle gap', () => {
  const stream = makeStream(300);
  const firstPage = Array.from({ length: 20 }, (_, i) => makePost(i + 1));
  const tailPage = Array.from({ length: 20 }, (_, i) => makePost(281 + i));
  const posts = [...firstPage, ...tailPage];

  const layout = analyzePostStream(stream, posts);
  assert.equal(layout.leadingGap, null);
  assert.equal(layout.trailingIds.length, 0);
  assert.equal(layout.atBottom, true);
  assert.equal(layout.skippedCount, 260);
  assert.equal(layout.lastLoadedFloor, 300);

  const midGap = layout.gapsBeforePostId.get(2810);
  assert.ok(midGap);
  assert.equal(midGap.isLeading, false);
  assert.equal(midGap.afterPostNumber, 20);
  assert.equal(midGap.beforePostNumber, 281);
  assert.equal(midGap.ids.length, 260);
  assert.equal(midGap.ids[0], 210);
  assert.equal(midGap.ids[midGap.ids.length - 1], 2800);
});

test('analyzePostStream: jumping to middle floor advances trailingIds forward, never backward into gap', () => {
  const stream = makeStream(300);
  const posts = [
    ...Array.from({ length: 20 }, (_, i) => makePost(i + 1)),
    ...Array.from({ length: 20 }, (_, i) => makePost(141 + i)),
  ];

  const layout = analyzePostStream(stream, posts);
  assert.equal(layout.atBottom, false);
  assert.equal(layout.skippedCount, 120);
  assert.equal(layout.trailingIds.length, 140);
  // Trailing batch starts at #161 (id 1610), NOT #21 (id 210)!
  assert.equal(layout.trailingIds[0], 1610);
  assert.equal(layout.trailingIds[layout.trailingIds.length - 1], 3000);

  const midGap = layout.gapsBeforePostId.get(1410);
  assert.ok(midGap);
  assert.equal(midGap.ids.length, 120);
  assert.equal(midGap.ids[0], 210);
  assert.equal(midGap.ids[midGap.ids.length - 1], 1400);
});

test('analyzePostStream: deep-linking past #1 exposes leadingGap separately from trailingIds', () => {
  const stream = makeStream(120);
  const posts = Array.from({ length: 20 }, (_, i) => makePost(41 + i));

  const layout = analyzePostStream(stream, posts);
  assert.ok(layout.leadingGap);
  assert.equal(layout.leadingGap.isLeading, true);
  assert.equal(layout.leadingGap.afterPostNumber, null);
  assert.equal(layout.leadingGap.beforePostNumber, 41);
  assert.equal(layout.leadingGap.ids.length, 40);
  assert.equal(layout.leadingGap.ids[0], 10);
  assert.equal(layout.leadingGap.ids[39], 400);

  assert.equal(layout.trailingIds.length, 60);
  assert.equal(layout.trailingIds[0], 610);
  assert.equal(layout.atBottom, false);
});

test('collectTailGhostIds marks trailing deleted/whisper IDs unreachable without hiding new replies', () => {
  // Stream ends with two ghost IDs (990, 1000) after the last visible post #98 (id 980).
  const stream = makeStream(100);
  const returned = Array.from({ length: 18 }, (_, i) => makePost(81 + i));

  const ghosts = collectTailGhostIds(stream, returned, 100, 100);
  assert.deepEqual(ghosts, [990, 1000]);

  const layout = analyzePostStream(stream, [makePost(1), ...returned], {
    unreachableIds: new Set(ghosts),
  });
  assert.equal(layout.trailingIds.length, 0);
  assert.equal(layout.atBottom, true);

  // If freshHighestFloor grew beyond requestedFloor (new replies arrived), do NOT drop them!
  const withNewReplies = collectTailGhostIds(makeStream(105), returned, 100, 105);
  assert.deepEqual(withNewReplies, []);
});

test('sliceGapBatch selects from either edge of a skipped gap', () => {
  const ids = [210, 220, 230, 240, 250];
  assert.deepEqual(sliceGapBatch(ids, 2, 'start'), [210, 220]);
  assert.deepEqual(sliceGapBatch(ids, 2, 'end'), [240, 250]);
  assert.deepEqual(sliceGapBatch(ids, 20, 'end'), ids);
});
