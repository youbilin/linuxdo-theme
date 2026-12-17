import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNativeShellHideCss,
  DISCOURSE_NATIVE_SHELL_SELECTORS,
  isCfChallengeTitle,
} from '../shared/bootstrap/prepaint';
import { buildDisplayOptimizeCss } from '../shared/features/display-optimize';
import { resolveFullImageSrc } from '../shared/features/image-lightbox';
import {
  applyPostsMarkedRead,
  computeTopicReadPatch,
  createReadTracker,
  isTopicUnread,
  resetReadTrackerRetryQueueForTest,
} from '../shared/features/read-track';
import { Scope } from '../shared/runtime/scope';
import { computeResumeStreamOffset } from '../shared/features/native-autoread';
import {
  collectPendingAutoReadPosts,
  collectUnreadPostNumbers,
  isTopicFullyRead,
  pickNextRandomTopic,
} from '../shared/hooks/useAutoReader';
import { NATIVE_DOM_ADAPTER, PREACT_DOM_ADAPTER } from '../shared/runtime/dom-adapter';
import { parseSameSiteLink, syncTopicFloorUrl } from '../shared/router/routes';
import { normalizePost } from '../shared/services/discourse-normalizers';
import { cacheGet, cacheSet, invalidateCache } from '../shared/services/cache';
import { apiSendTimings, apiSendTimingsDetailed } from '../shared/services/discourse-posts-api';
import { apiMarkNotificationsRead } from '../shared/services/discourse-users-api';
import {
  buildCfVerifyPageUrl,
  clearCfChallenge,
  configureCfVerifyOpener,
  configureHttpTransport,
  invalidateCsrfToken,
  isCfChallengeActive,
  isChallengePage,
  notifyCfChallenge,
  openCfVerificationPage,
  requestMutation,
  subscribeCfChallenge,
  verifyCfSession,
} from '../shared/services/http';
import { DEFAULT_SETTINGS, normalizeSettingsObject } from '../shared/services/storage';
import { bgSleep, configureBgSleep } from '../shared/utils/bg-timer';
import { formatSmallActionText } from '../shared/utils/format';
import type { LdPostItem, LdTopicDetail, LdTopicListItem } from '../shared/types/discourse';

test('buildNativeShellHideCss hides Discourse 3.5+ portals & reader-mode without touching Cloudflare', () => {
  assert.ok(DISCOURSE_NATIVE_SHELL_SELECTORS.includes('body>#d-menu-portals'));
  assert.ok(DISCOURSE_NATIVE_SHELL_SELECTORS.includes('body>#d-tooltip-portals'));
  assert.ok(DISCOURSE_NATIVE_SHELL_SELECTORS.includes('body>.fk-d-menu-portal-outlet'));
  assert.ok(DISCOURSE_NATIVE_SHELL_SELECTORS.includes('body>.reader-mode-options'));

  const css = buildNativeShellHideCss('html.ld-test-active');
  assert.match(css, /html\.ld-test-active body>#d-tooltip-portals/);
  assert.match(css, /body\.reader-mode \.topic-area#topic::before\{display:none!important\}/);
  // Must NEVER use wildcard `body>*` or touch Cloudflare challenge containers
  assert.equal(/body\s*>\s*\*/.test(css), false);
  assert.equal(/cf-wrapper|challenge-running|challenge-stage/i.test(css), false);
});

test('buildDisplayOptimizeCss harmonizes native Discourse reader-mode & sidebar collapse', () => {
  const css = buildDisplayOptimizeCss(
    {
      ...DEFAULT_SETTINGS,
      hideAvatars: true,
      hideSidebar: true,
      wideMode: true,
      fontSizeOffset: 2,
    },
    NATIVE_DOM_ADAPTER
  );

  assert.match(css, /body\.reader-mode \.topic-post \.topic-avatar/);
  assert.match(css, /--d-sidebar-width:\s*0px !important/);
  assert.match(css, /#main-outlet-wrapper\s*\{\s*grid-template-columns:\s*0 minmax\(0,\s*1fr\) !important;/);
  assert.match(css, /body:not\(\.reader-mode\) #main-outlet/);
  assert.match(css, /--reader-mode-topic-body-width:/);
  assert.match(css, /--reader-mode-font-size:\s*calc\(1em \+ 2px\)/);
});

test('DOM adapters exclude onebox favicons, avatars, and emojis from postImageSelector', () => {
  for (const adapter of [PREACT_DOM_ADAPTER, NATIVE_DOM_ADAPTER]) {
    assert.match(adapter.postImageSelector, /:not\(\.site-icon\)/);
    assert.match(adapter.postImageSelector, /:not\(\.onebox-avatar\)/);
    assert.match(adapter.postImageSelector, /:not\(\.emoji-only\)/);
  }
});

test('parseSameSiteLink resolves topics, users, categories, and tags while rejecting external URLs', () => {
  const prevLocation = (globalThis as { location?: unknown }).location;
  (globalThis as { location?: { origin: string } }).location = { origin: 'https://linux.do' };
  try {
    assert.deepEqual(parseSameSiteLink('/t/hello/12345/8', 'https://linux.do'), {
      kind: 'topic',
      topicId: 12345,
      postNumber: 8,
    });
    assert.deepEqual(parseSameSiteLink('/u/neo', 'https://linux.do'), {
      kind: 'user',
      username: 'neo',
    });
    assert.deepEqual(parseSameSiteLink('/c/develop/lv2/42', 'https://linux.do'), {
      kind: 'category',
      categoryId: 42,
    });
    assert.deepEqual(parseSameSiteLink('https://linux.do/tag/claude', 'https://linux.do'), {
      kind: 'tag',
      tagSlug: 'claude',
    });
    assert.equal(parseSameSiteLink('https://example.com/t/hello/12345', 'https://linux.do'), null);
  } finally {
    if (prevLocation === undefined) delete (globalThis as { location?: unknown }).location;
    else (globalThis as { location?: unknown }).location = prevLocation;
  }
});

test('formatSmallActionText and normalizePost synthesize safe readable small-action rows', () => {
  assert.equal(formatSmallActionText('closed.enabled'), '关闭了这个话题');
  assert.equal(formatSmallActionText('category_changed', 'neo'), '更改了话题所属版块 · @neo');

  const post = normalizePost(
    {
      id: 9001,
      topic_id: 100,
      post_number: 5,
      post_type: 3,
      action_code: 'pinned.enabled',
      action_code_who: '<script>x</script>',
      username: 'system',
      cooked: '',
    },
    {
      reactionsEnabled: true,
      mainReactionId: 'heart',
      enabledReactions: ['heart'],
      boostsEnabled: true,
      boostsMaxPerPost: 50,
    }
  );

  assert.equal(post.action_code, 'pinned.enabled');
  assert.match(post.cooked, /data-ld-small-action="1"/);
  assert.match(post.cooked, /置顶了这个话题/);
  assert.equal(post.cooked.includes('<script>'), false);
  assert.match(post.cooked, /&lt;script&gt;/);
});

test('resolveFullImageSrc never leaks raw origin lightbox href for SW-proxied workplace images', () => {
  const proxiedImg = {
    src: 'data:image/png;base64,AAAA',
    currentSrc: 'data:image/png;base64,AAAA',
    dataset: { ldProxyLoaded: '1' },
    hasAttribute: (name: string) => name === 'data-ld-proxy-src',
    closest: () => ({ href: 'https://linux.do/uploads/default/original/1.png' }),
  } as unknown as HTMLImageElement;

  assert.equal(resolveFullImageSrc(proxiedImg), 'data:image/png;base64,AAAA');

  const directImg = {
    src: 'https://linux.do/uploads/default/optimized/1.png',
    currentSrc: 'https://linux.do/uploads/default/optimized/1.png',
    dataset: {},
    hasAttribute: () => false,
    closest: () => ({ href: 'https://linux.do/uploads/default/original/1.png' }),
  } as unknown as HTMLImageElement;

  assert.equal(resolveFullImageSrc(directImg), 'https://linux.do/uploads/default/original/1.png');
});

test('Cloudflare coordination uses globalThis shared state, builds ?ld_cf_verify=1 URL, and detects challenge titles', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    setTimeout,
    clearTimeout,
  };
  try {
    assert.equal(buildCfVerifyPageUrl('https://linux.do/'), 'https://linux.do/latest?ld_cf_verify=1');
    assert.equal(
      buildCfVerifyPageUrl('https://linux.do/', { autoClose: true }),
      'https://linux.do/latest?ld_cf_verify=1&ld_auto_close=1'
    );
    assert.equal(
      isChallengePage(JSON.stringify({ errors: ['Invalid access'] }), 'content-type: application/json'),
      false
    );
    assert.equal(
      isChallengePage('<!doctype html><html><title>Just a moment...</title></html>', 'content-type: text/html'),
      true
    );
    assert.equal(isCfChallengeTitle('Just a moment...'), true);
    assert.equal(isCfChallengeTitle('请稍候…'), true);
    assert.equal(isCfChallengeTitle('LINUX DO - 新的理想型社区'), false);

    let openedUrl = '';
    configureCfVerifyOpener((url) => {
      openedUrl = url;
    });
    openCfVerificationPage('https://linux.do');
    assert.equal(openedUrl, 'https://linux.do/latest?ld_cf_verify=1');

    const events: boolean[] = [];
    const unsub = subscribeCfChallenge((active) => events.push(active));
    notifyCfChallenge('/topics/timings', true);
    assert.equal(isCfChallengeActive(), true);
    clearCfChallenge();
    assert.equal(isCfChallengeActive(), false);
    assert.deepEqual(events, [true, false]);
    unsub();

    // Preflight detects Cloudflare challenge vs logged-in session honestly
    configureHttpTransport(async () => ({
      status: 403,
      text: '<!doctype html><html><head><title>Just a moment...</title></head><body><div id="challenge-running"></div></body></html>',
      headers: 'cf-mitigated: challenge',
    }), 'https://linux.do');
    const blocked = await verifyCfSession({ surfaceChallenge: false });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.cfBlocked, true);
    assert.equal(isCfChallengeActive(), true);

    configureHttpTransport(async () => ({
      status: 200,
      text: JSON.stringify({ current_user: { username: 'neo' } }),
      headers: 'content-type: application/json',
    }), 'https://linux.do');
    const okRes = await verifyCfSession({ clearCooldown: true, surfaceChallenge: false });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.cfBlocked, false);
    assert.equal(okRes.loggedIn, true);
    assert.equal(okRes.username, 'neo');
    assert.equal(isCfChallengeActive(), false);
  } finally {
    configureCfVerifyOpener(null);
    configureHttpTransport(null, '');
    clearCfChallenge();
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('normalizePost preserves read flag and read-track helpers only mark confirmed posts read', () => {
  const caps = {
    reactionsEnabled: true,
    mainReactionId: 'heart',
    enabledReactions: ['heart'],
    boostsEnabled: true,
    boostsMaxPerPost: 50,
  };
  const unreadPost = normalizePost(
    { id: 1, topic_id: 77, post_number: 1, post_type: 1, username: 'a', cooked: '<p>hi</p>', read: false },
    caps
  );
  const readPost = normalizePost(
    { id: 2, topic_id: 77, post_number: 2, post_type: 1, username: 'b', cooked: '<p>ok</p>', read: true },
    caps
  );
  assert.equal(unreadPost.read, false);
  assert.equal(readPost.read, true);

  const updated = applyPostsMarkedRead([unreadPost, readPost], [1]);
  assert.equal(updated[0].read, true);
  assert.equal(updated[1].read, true);

  assert.equal(
    isTopicUnread({ unseen: true, unread_posts: 0, last_read_post_number: 0, highest_post_number: 5 }),
    true
  );
  assert.equal(
    isTopicUnread({ unseen: false, unread_posts: 0, last_read_post_number: 5, highest_post_number: 5 }),
    false
  );

  const patch = computeTopicReadPatch(
    { highest_post_number: 10, posts_count: 10, last_read_post_number: 2, unread_posts: 8, unseen: false },
    [3, 4, 5]
  );
  assert.deepEqual(patch, { unseen: false, last_read_post_number: 5, unread_posts: 5 });

  const endPatch = computeTopicReadPatch(
    { highest_post_number: 10, posts_count: 8, last_read_post_number: 2, unread_posts: 8, unseen: true },
    [8],
    { atEnd: true }
  );
  assert.deepEqual(endPatch, { unseen: false, last_read_post_number: 10, unread_posts: 0 });
});

test('computeTopicReadPatch only clears remaining tail unreads when maxLoadedPostNumber is reached', () => {
  const unseenSmallTopic = {
    highest_post_number: 5,
    posts_count: 5,
    last_read_post_number: 0,
    unread_posts: 5,
    unseen: true,
  };
  // Even when `atEnd: true` (all 5 posts fit in one page), reading only post #1 must keep #2..#5 unread.
  const partialPatch = computeTopicReadPatch(unseenSmallTopic, [1], {
    atEnd: true,
    maxLoadedPostNumber: 5,
  });
  assert.deepEqual(partialPatch, {
    unseen: false,
    last_read_post_number: 1,
    unread_posts: 4,
  });

  // Reading the last loaded post #5 on a topic with tail ghost #6 (atEnd: true) clears remaining unreads.
  const ghostTailTopic = {
    highest_post_number: 6,
    posts_count: 5,
    last_read_post_number: 4,
    unread_posts: 2,
    unseen: false,
  };
  const tailClearedPatch = computeTopicReadPatch(ghostTailTopic, [5], {
    atEnd: true,
    maxLoadedPostNumber: 5,
  });
  assert.deepEqual(tailClearedPatch, {
    unseen: false,
    last_read_post_number: 6,
    unread_posts: 0,
  });
});

test('createReadTracker fast-flushes newly scrolled unread posts and retries CF-blocked timings across topic switches', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  const origDateNow = Date.now;
  let fakeNow = 1_700_000_000_000;
  Date.now = () => fakeNow;
  (globalThis as { window?: unknown }).window = {
    setTimeout: () => 1,
    clearTimeout: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  let currentTopicId: number | null = 100;
  let visiblePosts = [1];
  let failTimingsWithCf = false;
  const sentTimings: Array<{ topicId: number; postNumbers: number[] }> = [];
  const markedEvents: Array<{ topicId: number; postNumbers: number[] }> = [];
  const syncFailures: Array<{ topicId: number; cfBlocked: boolean }> = [];
  const ticks: Array<() => void> = [];

  const scope = new Scope();
  scope.interval = (fn) => {
    ticks.push(fn);
    return () => {};
  };

  try {
    resetReadTrackerRetryQueueForTest();
    clearCfChallenge();
    configureHttpTransport(async (req) => {
      if (req.url.endsWith('/session/csrf.json')) {
        return { status: 200, text: JSON.stringify({ csrf: 'csrf-tok' }), headers: '' };
      }
      if (req.url.endsWith('/topics/timings')) {
        if (failTimingsWithCf) {
          return {
            status: 403,
            text: '<html dir="ltr"><head><title>Just a moment...</title></head></html>',
            headers: 'cf-mitigated: challenge',
          };
        }
        const params = new URLSearchParams(req.body || '');
        const tid = Number(params.get('topic_id') || 0);
        const postNumbers: number[] = [];
        for (const k of params.keys()) {
          const m = k.match(/^timings\[(\d+)\]$/);
          if (m) postNumbers.push(Number(m[1]));
        }
        sentTimings.push({ topicId: tid, postNumbers });
        return { status: 200, text: '', headers: 'content-type: text/plain' };
      }
      return { status: 404, text: '', headers: '' };
    }, 'https://linux.do');

    createReadTracker({
      scope,
      getTopicId: () => currentTopicId,
      getVisiblePostNumbers: () => visiblePosts,
      isEnabled: () => true,
      onMarkedRead: (topicId, postNumbers) => markedEvents.push({ topicId, postNumbers }),
      onSyncFailed: (info) => syncFailures.push(info),
    });

    assert.equal(ticks.length, 1);
    const runTick = () => {
      fakeNow += 1000;
      ticks[0]();
    };

    // 1. Initial flush at 2s marks post #1 read
    runTick();
    runTick();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(sentTimings, [{ topicId: 100, postNumbers: [1] }]);
    assert.deepEqual(markedEvents, [{ topicId: 100, postNumbers: [1] }]);

    // 2. Scroll to newly visible unread post #2 -> flushes in 2s (NOT 8s!)
    visiblePosts = [1, 2];
    runTick();
    runTick();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(sentTimings.length, 2);
    assert.ok(sentTimings[1].postNumbers.includes(2));

    // 3. Scroll to unread post #3 when CF blocks POST /topics/timings, then switch to topic 200
    failTimingsWithCf = true;
    visiblePosts = [3];
    runTick();
    currentTopicId = 200;
    visiblePosts = [1];
    runTick();
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(isCfChallengeActive(), true);
    assert.equal(syncFailures.length, 1);
    assert.equal(syncFailures[0].topicId, 100);
    assert.equal(syncFailures[0].cfBlocked, true);
    assert.equal(
      markedEvents.some((e) => e.topicId === 100 && e.postNumbers.includes(3)),
      false
    );

    // 4. CF clears -> queued topic 100 post #3 automatically retries and marks read!
    failTimingsWithCf = false;
    clearCfChallenge();
    await new Promise((r) => setTimeout(r, 30));

    assert.equal(
      sentTimings.some((s) => s.topicId === 100 && s.postNumbers.includes(3)),
      true
    );
    assert.equal(
      markedEvents.some((e) => e.topicId === 100 && e.postNumbers.includes(3)),
      true
    );
  } finally {
    scope.dispose();
    resetReadTrackerRetryQueueForTest();
    configureHttpTransport(null, '');
    clearCfChallenge();
    Date.now = origDateNow;
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('apiSendTimings sends urlencoded Discourse timings payload, refreshes CSRF after CF, and invalidates caches', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    setTimeout,
    clearTimeout,
  };
  const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
  let csrfFetches = 0;

  try {
    configureHttpTransport(async (req) => {
      calls.push({ url: req.url, method: req.method, headers: req.headers, body: req.body });
      if (req.url.endsWith('/session/csrf.json')) {
        csrfFetches += 1;
        return {
          status: 200,
          text: JSON.stringify({ csrf: `csrf-token-${csrfFetches}` }),
          headers: 'content-type: application/json',
        };
      }
      return {
        status: 200,
        text: '',
        headers: 'content-type: application/json',
      };
    }, 'https://linux.do');

    // Simulate CF active -> cleared, ensuring stale CSRF is invalidated and empty 200 clears CF
    notifyCfChallenge('/topics/timings', false);
    assert.equal(isCfChallengeActive(), true);
    clearCfChallenge();
    assert.equal(isCfChallengeActive(), false);

    cacheSet('topic:555:1', { id: 555 });
    cacheSet('feed:/latest.json', { topics: [] });

    const ok = await apiSendTimings(555, [1, 2], 2400);
    assert.equal(ok, true);
    assert.equal(csrfFetches, 1);

    const timingCall = calls.find((c) => c.url.endsWith('/topics/timings'));
    assert.ok(timingCall);
    assert.equal(timingCall.method, 'POST');
    assert.equal(timingCall.headers['Content-Type'], 'application/x-www-form-urlencoded; charset=UTF-8');
    assert.equal(timingCall.headers['X-SILENCE-LOGGER'], 'true');
    assert.equal(timingCall.headers['Discourse-Background'], 'true');
    assert.equal(timingCall.headers['Discourse-Logged-In'], 'true');
    assert.equal(timingCall.headers['X-CSRF-Token'], 'csrf-token-1');

    const params = new URLSearchParams(timingCall.body || '');
    assert.equal(params.get('topic_id'), '555');
    assert.equal(params.get('timings[1]'), '2400');
    assert.equal(params.get('timings[2]'), '2400');
    assert.equal(cacheGet('topic:555:1'), null);
    assert.equal(cacheGet('feed:/latest.json'), null);

    // Passing CF again must force a fresh CSRF token on the next mutation, and empty 200 clears active CF
    clearCfChallenge();
    notifyCfChallenge('/t/1.json', false);
    assert.equal(isCfChallengeActive(), true);
    await requestMutation('/topics/timings', 'POST', new URLSearchParams({ topic_id: '555' }));
    assert.equal(csrfFetches, 2);
    assert.equal(isCfChallengeActive(), false);
  } finally {
    invalidateCache();
    configureHttpTransport(null, '');
    clearCfChallenge();
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('bgSleep supports background provider & AbortSignal and autoOpenCfVerify defaults false', async () => {
  assert.equal(DEFAULT_SETTINGS.autoOpenCfVerify, false);
  assert.equal(normalizeSettingsObject({ autoOpenCfVerify: true }).autoOpenCfVerify, true);

  let calledWithMs = 0;
  try {
    configureBgSleep(async (ms) => {
      calledWithMs = ms;
    });
    const ok = await bgSleep(125);
    assert.equal(ok, true);
    assert.equal(calledWithMs, 125);

    configureBgSleep(
      (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        })
    );
    const ctrl = new AbortController();
    const pending = bgSleep(5000, ctrl.signal);
    ctrl.abort();
    const cancelled = await pending;
    assert.equal(cancelled, false);
  } finally {
    configureBgSleep(null);
  }
});

test('Auto-Read helpers prioritize unread random topics and enforce strict 100% read completion', () => {
  const mkTopic = (id: number, unseen: boolean, unread: number): LdTopicListItem => ({
    id,
    title: `Topic ${id}`,
    slug: `topic-${id}`,
    posts_count: 5,
    reply_count: 4,
    highest_post_number: 5,
    created_at: '',
    last_posted_at: '',
    bumped_at: '',
    views: 10,
    like_count: 1,
    category_id: 1,
    tags: [],
    pinned: false,
    closed: false,
    archived: false,
    unseen,
    unread_posts: unread,
    last_read_post_number: unseen ? undefined : 5 - unread,
    author: null,
    lastPoster: null,
  });

  const topics = [mkTopic(1, false, 0), mkTopic(2, true, 0), mkTopic(3, false, 2)];
  const picked = pickNextRandomTopic(topics, new Set([2]), null, () => 0);
  assert.equal(picked?.id, 3);

  const mkPost = (n: number, read: boolean): LdPostItem => ({
    id: n * 10,
    topic_id: 99,
    post_number: n,
    post_type: 1,
    username: 'u',
    avatar_template: '',
    created_at: '',
    cooked: '<p>x</p>',
    reply_count: 0,
    yours: false,
    can_edit: false,
    can_delete: false,
    reactions: [],
    current_user_reaction: null,
    like_count: 0,
    liked: false,
    can_like: true,
    can_undo_like: true,
    boosts: [],
    can_boost: false,
    bookmarked: false,
    read,
  });

  const detail = { id: 99, posts_count: 2 } as LdTopicDetail;
  const p1Unread = mkPost(1, false);
  const p2Read = mkPost(2, true);

  assert.deepEqual(collectUnreadPostNumbers([p1Unread, p2Read]), [1]);
  assert.equal(
    isTopicFullyRead({
      detail,
      posts: [p1Unread, p2Read],
      leadingGap: null,
      gapsBeforePostId: new Map(),
      trailingCount: 0,
      atEnd: true,
      exhausted: false,
    }),
    false
  );
  // Still false if trailing posts remain unloaded even when loaded posts are read
  assert.equal(
    isTopicFullyRead({
      detail,
      posts: [mkPost(1, true), p2Read],
      leadingGap: null,
      gapsBeforePostId: new Map(),
      trailingCount: 5,
      atEnd: false,
      exhausted: false,
    }),
    false
  );
  // True ONLY when zero gaps, zero trailing, and every post is confirmed `read === true`
  assert.equal(
    isTopicFullyRead({
      detail,
      posts: [mkPost(1, true), p2Read],
      leadingGap: null,
      gapsBeforePostId: new Map(),
      trailingCount: 0,
      atEnd: true,
      exhausted: false,
    }),
    true
  );
});

test('Auto-Read CF resume skips already-read/earlier floors, aligns native stream chunk, and syncs URL floor', () => {
  const mkPost = (n: number, read: boolean): LdPostItem => ({
    id: 1000 + n,
    topic_id: 42,
    post_number: n,
    post_type: 1,
    username: 'u',
    avatar_template: '',
    created_at: '',
    cooked: '<p>x</p>',
    reply_count: 0,
    yours: false,
    can_edit: false,
    can_delete: false,
    reactions: [],
    current_user_reaction: null,
    like_count: 0,
    liked: false,
    can_like: true,
    can_undo_like: true,
    boosts: [],
    can_boost: false,
    bookmarked: false,
    read,
  });

  // Even with empty `scrolledFloors` after CF interruption at floor #16,
  // already-read/earlier floors #1..#15 must NOT be re-queued from floor #1.
  const posts = [1, 2, 15, 16, 17].map((n) => mkPost(n, n <= 2));
  const pending = collectPendingAutoReadPosts(posts, new Set(), new Set([1, 2]), 16);
  assert.deepEqual(
    pending.map((p) => p.post_number),
    [16, 17]
  );

  // Native Auto-Read resume aligns stream offset directly to the 20-post chunk containing #35.
  const streamIds = Array.from({ length: 60 }, (_, i) => 1000 + i + 1);
  assert.equal(computeResumeStreamOffset(streamIds, [{ id: 1035, post_number: 35 }], 35), 20);
  assert.equal(computeResumeStreamOffset(streamIds, [{ id: 1035, post_number: 35 }], 1), 0);

  // URL floor sync replaces current topic URL floor without polluting unrelated routes.
  const prevLoc = (globalThis as { location?: unknown }).location;
  const prevHist = (globalThis as { history?: unknown }).history;
  const replaced: string[] = [];
  (globalThis as { location?: { pathname: string; search: string } }).location = {
    pathname: '/t/topic/42',
    search: '',
  };
  (globalThis as { history?: { state: unknown; replaceState: (s: unknown, t: string, u: string) => void } }).history = {
    state: null,
    replaceState: (_s, _t, url) => replaced.push(url),
  };
  try {
    syncTopicFloorUrl('hello', 42, 25);
    syncTopicFloorUrl('other', 999, 10);
    assert.deepEqual(replaced, ['/t/hello/42/25']);
  } finally {
    if (prevLoc === undefined) delete (globalThis as { location?: unknown }).location;
    else (globalThis as { location?: unknown }).location = prevLoc;
    if (prevHist === undefined) delete (globalThis as { history?: unknown }).history;
    else (globalThis as { history?: unknown }).history = prevHist;
  }
});

test('apiSendTimingsDetailed auto-recovers stale 403 CSRF, flags 429 rate-limit, and mid-topic resume allows leadingGap', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { setTimeout, clearTimeout };
  let csrfSeq = 0;
  let timingAttempts = 0;
  let force429 = false;

  try {
    invalidateCsrfToken();
    configureHttpTransport(async (req) => {
      if (req.url.endsWith('/session/csrf.json')) {
        csrfSeq += 1;
        return { status: 200, text: JSON.stringify({ csrf: `fresh-${csrfSeq}` }), headers: '' };
      }
      if (req.url.endsWith('/topics/timings')) {
        timingAttempts += 1;
        if (force429) {
          return { status: 429, text: JSON.stringify({ errors: ['Too many requests'] }), headers: '' };
        }
        // First POST rejects with localized non-English 403 body -> must auto-refresh CSRF & succeed on retry
        if (timingAttempts === 1) {
          return { status: 403, text: JSON.stringify({ errors: ['无权执行此操作'] }), headers: '' };
        }
        return { status: 200, text: '', headers: '' };
      }
      return { status: 404, text: '', headers: '' };
    }, 'https://linux.do');

    const recovered = await apiSendTimingsDetailed(777, [10, 11], 2000);
    assert.equal(recovered.ok, true);
    assert.equal(csrfSeq, 2);
    assert.equal(timingAttempts, 2);

    force429 = true;
    const limited = await apiSendTimingsDetailed(777, [12], 2000);
    assert.equal(limited.ok, false);
    assert.equal(limited.rateLimited, true);
    assert.equal(limited.cfBlocked, false);

    // Mid-topic resume (resumeFloor=16) considers topic complete even when earlier read floors sit in leadingGap
    const detail = { id: 777, posts_count: 20 } as LdTopicDetail;
    const p16 = { id: 160, topic_id: 777, post_number: 16, read: true } as LdPostItem;
    assert.equal(
      isTopicFullyRead(
        {
          detail,
          posts: [p16],
          leadingGap: { ids: [1, 2, 3], beforePostId: 160, afterPostNumber: 0, beforePostNumber: 16 },
          gapsBeforePostId: new Map(),
          trailingCount: 0,
          atEnd: true,
          exhausted: false,
        },
        undefined,
        16
      ),
      true
    );
  } finally {
    invalidateCache();
    configureHttpTransport(null, '');
    clearCfChallenge();
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('apiMarkNotificationsRead uses PUT /notifications/mark-read with fallback and emits ld:notifications-read', async () => {
  const prevWin = (globalThis as { window?: unknown }).window;
  const dispatched: Array<{ type: string; detail?: unknown }> = [];
  (globalThis as { window?: unknown }).window = {
    setTimeout,
    clearTimeout,
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      dispatched.push({ type: ev.type, detail: ev.detail });
      return true;
    },
  };
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  let failPrimary404 = false;

  try {
    configureHttpTransport(async (req) => {
      calls.push({ url: req.url, method: req.method, body: req.body });
      if (req.url.endsWith('/session/csrf.json')) {
        return { status: 200, text: JSON.stringify({ csrf: 'csrf-notif' }), headers: '' };
      }
      if (req.url.endsWith('/notifications/mark-read') && failPrimary404) {
        return { status: 404, text: '', headers: '' };
      }
      return { status: 200, text: JSON.stringify({ success: 'OK' }), headers: '' };
    }, 'https://linux.do');

    await apiMarkNotificationsRead();
    assert.ok(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/notifications/mark-read')));
    assert.equal(dispatched[0]?.type, 'ld:notifications-read');

    failPrimary404 = true;
    await apiMarkNotificationsRead(888);
    assert.ok(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/notifications/mark-read.json')));
    assert.equal(dispatched.length, 2);
  } finally {
    invalidateCache();
    configureHttpTransport(null, '');
    clearCfChallenge();
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});
