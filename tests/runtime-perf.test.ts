import test from 'node:test';
import assert from 'node:assert/strict';
import { formatNotificationDesc } from '../shared/utils/format';
import {
  consumePreloadedTopicList,
  getCustomEmojiMap,
  readPreloaded,
  resetPreloadedCaches,
} from '../shared/services/preloaded';
import { normalizeAcceptedAnswers } from '../shared/services/discourse-normalizers';
import { memo } from '../shared/utils/memo';

function mountMockPreloaded(payload: Record<string, unknown>) {
  resetPreloadedCaches();
  const json = JSON.stringify(payload);
  (globalThis as unknown as { document: unknown }).document = {
    getElementById: (id: string) => (id === 'data-preloaded' ? { textContent: json } : null),
  };
}

test('preloaded parses lazily, releases topic_list on consume, and formats custom image reactions safely', () => {
  mountMockPreloaded({
    siteSettings: JSON.stringify({ discourse_reactions_enabled: true }),
    topic_list: JSON.stringify({ topic_list: { filter: 'latest', topics: [{ id: 101 }] } }),
    customEmoji: JSON.stringify({
      tieba_087: {
        name: 'tieba_087',
        url: 'https://cdn3.ldstatic.com/uploads/default/original/tieba_087.png',
        group: 'tieba',
      },
    }),
  });

  const pre = readPreloaded();
  assert.equal(pre.ready, true);
  assert.equal(pre.siteSettings?.discourse_reactions_enabled, true);

  // Consume initial topic_list once and release reference immediately
  const first = consumePreloadedTopicList();
  assert.ok(first);
  assert.equal(consumePreloadedTopicList(), undefined);
  assert.equal(readPreloaded().topicList, undefined);

  // Custom emoji map resolves and notification description never prints raw image URLs
  const emojiMap = getCustomEmojiMap();
  assert.equal(
    emojiMap.get('tieba_087')?.url,
    'https://cdn3.ldstatic.com/uploads/default/original/tieba_087.png'
  );
  const customDesc = formatNotificationDesc(25, { reaction_icon: 'tieba_087' });
  assert.equal(customDesc.includes('https://'), false);
  assert.ok(customDesc.includes('tieba_087'));

  const unicodeDesc = formatNotificationDesc(25, { reaction_icon: 'heart' });
  assert.ok(unicodeDesc.includes('❤️'));

  resetPreloadedCaches();
});

test('pure-Preact memo skips updates on shallow-equal props and supports custom comparers', () => {
  const Base = (props: { count: number; label: string }) => props.count as unknown as null;
  const Memoed = memo(Base) as unknown as {
    new (props: { count: number; label: string }): {
      props: { count: number; label: string };
      shouldComponentUpdate(next: { count: number; label: string }): boolean;
    };
    displayName: string;
  };
  assert.equal(Memoed.displayName, 'Memo(Base)');
  const inst = new Memoed({ count: 1, label: 'a' });
  inst.props = { count: 1, label: 'a' };
  assert.equal(inst.shouldComponentUpdate({ count: 1, label: 'a' }), false);
  assert.equal(inst.shouldComponentUpdate({ count: 2, label: 'a' }), true);

  const Custom = memo(Base, (prev, next) => prev.count === next.count) as unknown as typeof Memoed;
  const cInst = new Custom({ count: 1, label: 'a' });
  cInst.props = { count: 1, label: 'a' };
  assert.equal(cInst.shouldComponentUpdate({ count: 1, label: 'b' }), false);
  assert.equal(cInst.shouldComponentUpdate({ count: 2, label: 'b' }), true);
});

test('normalizeAcceptedAnswers supports Discourse 2026 array, classic object, and post-level fallback', () => {
  // Discourse 2026: `accepted_answers` array
  const v2026 = normalizeAcceptedAnswers(
    {
      has_accepted_answer: true,
      accepted_answers: [
        {
          post_number: 12,
          username: 'solver',
          name: 'Solver',
          excerpt: '<p>Run npm run verify</p>',
          accepter_username: 'op_user',
        },
      ],
    },
    []
  );
  assert.equal(v2026.length, 1);
  assert.equal(v2026[0].post_number, 12);
  assert.equal(v2026[0].username, 'solver');
  assert.equal(v2026[0].accepter_username, 'op_user');

  // Classic Discourse: `accepted_answer` single object
  const classic = normalizeAcceptedAnswers(
    {
      accepted_answer: { post_number: 5, username: 'helper', excerpt: '<p>Fixed</p>' },
    },
    []
  );
  assert.equal(classic.length, 1);
  assert.equal(classic[0].post_number, 5);

  // Fallback to post-level `accepted_answer: true`
  const fallback = normalizeAcceptedAnswers({}, [
    {
      id: 99,
      topic_id: 3299174,
      post_number: 8,
      post_type: 1,
      username: 'alice',
      avatar_template: '',
      created_at: '',
      cooked: '<p>Use this setting</p>',
      reply_count: 0,
      reactions: [],
      current_user_reaction: null,
      like_count: 0,
      liked: false,
      can_like: false,
      can_undo_like: false,
      boosts: [],
      can_boost: false,
      bookmarked: false,
      accepted_answer: true,
    },
  ]);
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].post_number, 8);
  assert.equal(fallback[0].username, 'alice');
});
