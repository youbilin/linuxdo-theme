import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCommunityPageUrl,
  buildFeedRouteUrl,
  buildTopicUrl,
  isExcludedPath,
  isSupportedThemeRoute,
  parseCurrentRoute,
} from '../shared/router/routes';
import {
  clearCfChallenge,
  isCfChallengeActive,
  isChallengePage,
  notifyCfChallenge,
  subscribeCfChallenge,
} from '../shared/services/http';

test('isExcludedPath blocks auth, admin, preferences, and Cloudflare cdn-cgi', () => {
  for (const p of [
    '/login',
    '/signup',
    '/admin',
    '/admin/users',
    '/my/preferences',
    '/u/neo/preferences/account',
    '/cdn-cgi/challenge-platform/h/b/orchestrate',
  ]) {
    assert.equal(isExcludedPath(p), true, `expected excluded: ${p}`);
    assert.equal(isSupportedThemeRoute(p), false, `expected unsupported: ${p}`);
  }
});

test('Cloudflare challenge detection and pause bus coordinate cleanly', () => {
  assert.equal(isChallengePage('<!DOCTYPE html><html><title>Just a moment...</title></html>'), true);
  assert.equal(isChallengePage('<html><title>稍等片刻...</title><script src="/cdn-cgi/challenge-platform/x"></script></html>'), true);
  // Real Discourse HTML containing passive Cloudflare JSD script must NOT be treated as a CF challenge.
  assert.equal(
    isChallengePage(
      '<!DOCTYPE html><html><head><meta name="generator" content="Discourse 3.5"><script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script></head></html>'
    ),
    false
  );
  assert.equal(isChallengePage('{"topics": []}'), false);
  // Passive JSD plus the words “请稍候” in body copy is not an interstitial.
  assert.equal(
    isChallengePage(
      '<html><title>LINUX DO</title><script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script><p>请稍候</p></html>'
    ),
    false
  );

  const events: boolean[] = [];
  const unsub = subscribeCfChallenge((active) => events.push(active));
  clearCfChallenge();
  assert.equal(isCfChallengeActive(), false);
  notifyCfChallenge('/latest.json');
  assert.equal(isCfChallengeActive(), true);
  // Duplicate triggers while active do not spam duplicate modal events.
  notifyCfChallenge('/t/1.json');
  assert.deepEqual(events, [true]);
  clearCfChallenge();
  assert.equal(isCfChallengeActive(), false);
  assert.deepEqual(events, [true, false]);
  unsub();
});

test('isSupportedThemeRoute allows core feeds, topics, and handled community pages', () => {
  const allowed = [
    '/',
    '/latest',
    '/new',
    '/unread',
    '/unseen',
    '/hot',
    '/posted',
    '/read',
    '/top',
    '/top/weekly',
    '/c/develop/4',
    '/tag/ai',
    '/t/hello-world/12345',
    '/t/hello-world/12345/42',
    '/search',
    '/chat',
    '/chat/c/general/2',
    '/u/neo',
    '/u/neo/notifications',
    '/my/messages',
    '/my/activity/bookmarks',
    '/apps',
    '/leaderboard',
    '/leaderboard/1',
    '/badges',
    '/tags',
    '/categories',
    '/g',
    '/groups',
    '/about',
  ];
  for (const p of allowed) {
    assert.equal(isSupportedThemeRoute(p), true, `expected allowed: ${p}`);
  }
});

test('isSupportedThemeRoute passes unhandled plugin and deep routes through natively', () => {
  const passthrough = [
    '/apps/01a23aa7-4590-76df-be6e-2ba9c7f6f1be',
    '/u/Yolon/apps',
    '/u/Yolon/activity/drafts',
    '/boards',
    '/boards/1',
    '/upcoming-events',
    '/pub/resources',
    '/badges/120/some-badge',
    '/g/g-adsfree',
    '/u',
    '/review',
    '/filter',
    '/challenge',
    '/tos',
    '/privacy',
  ];
  for (const p of passthrough) {
    assert.equal(isSupportedThemeRoute(p), false, `expected native pass-through: ${p}`);
  }
});

test('parseCurrentRoute parses community pages, extra feeds, topics, and top periods', () => {
  assert.equal(parseCurrentRoute('/apps', '').communityPage, 'apps');
  assert.equal(parseCurrentRoute('/leaderboard', '').communityPage, 'leaderboard');
  assert.equal(parseCurrentRoute('/badges', '').communityPage, 'badges');
  assert.equal(parseCurrentRoute('/tags', '').communityPage, 'tags');
  assert.equal(parseCurrentRoute('/g', '').communityPage, 'groups');
  assert.equal(parseCurrentRoute('/about', '').communityPage, 'about');

  assert.equal(parseCurrentRoute('/hot', '').feedKind, 'hot');
  assert.equal(parseCurrentRoute('/unseen', '').feedKind, 'unseen');
  assert.equal(parseCurrentRoute('/posted', '').feedKind, 'posted');
  assert.equal(parseCurrentRoute('/read', '').feedKind, 'read');

  const topic = parseCurrentRoute('/t/demo-slug/98765/12', '');
  assert.equal(topic.topicId, 98765);
  assert.equal(topic.topicPostNumber, 12);

  const top = parseCurrentRoute('/top', '?period=monthly');
  assert.equal(top.feedKind, 'top');
  assert.equal(top.topPeriod, 'monthly');
});

test('URL builders stay canonical', () => {
  assert.equal(buildCommunityPageUrl('apps'), '/apps');
  assert.equal(buildCommunityPageUrl('groups'), '/g');
  assert.equal(buildFeedRouteUrl('hot'), '/hot');
  assert.equal(buildFeedRouteUrl('top', { topPeriod: 'weekly' }), '/top?period=weekly');
  assert.equal(buildTopicUrl('my-topic', 42, 8), '/t/my-topic/42/8');
  assert.equal(buildTopicUrl('my-topic', 42, 1), '/t/my-topic/42');
});
