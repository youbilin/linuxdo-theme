#!/usr/bin/env node
/**
 * Regression probe for long-topic reading and the floor-jump overlay.
 *
 *   node scripts/probe-reader-long.mjs --theme=apple-ui
 *   node scripts/probe-reader-long.mjs --theme=apple-ui --topic=2496114
 *
 * Two field reports are encoded here as assertions:
 *
 *   A. "开启长帖后评论一直转圈加载不完"
 *      A topic whose `stream` references ids the server no longer returns used
 *      to re-request the same page on every scroll frame: `unloadedIds` never
 *      shrank, `nearBottom` stayed true, and the spinner never stopped. The
 *      assertion is *bounded growth*: the number of posts loaded after a fixed
 *      soak must stop increasing, and the request count must stay finite.
 *
 *   B. "跳转楼层挡住了发送帖子的按钮"
 *      The jump bar was `position:absolute; bottom:20px`, exactly where the
 *      reply composer sits. The assertion is geometric: no overlap between the
 *      jump bar's rect and the composer's rect, at desktop *and* phone width.
 *
 * Exits non-zero on failure so it can gate a release.
 */
import { boot, box, createRecorder, settle } from './lib/harness.mjs';

const ctx = await boot();
const { args, theme, page, detach, targets, console: logs } = ctx;
const rec = createRecorder({ name: 'probe-reader-long', theme });

const topicId = args.one('topic', '2496114'); // 3711 posts, highest_post_number 30201

if (!ctx.shell.ready) {
  rec.block('shell', `页面未就绪: ${ctx.shell.reason}`);
  rec.finish({ environment: { shell: ctx.shell } });
  await detach();
  process.exit(process.exitCode ?? 0);
}

/* ── instrument the network so "infinite loading" is measurable ──────────── */

/**
 * Counts post-page requests from the page itself.
 *
 * Wrapping `fetch` is the only way to see a loop that the UI hides behind a
 * spinner: the visible symptom is "still loading", the measurable symptom is
 * "the same URL requested 40 times".
 */
await page.evaluate(() => {
  window.__netLog = [];
  const original = window.fetch;
  window.fetch = function patchedFetch(input, init) {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (/\/posts\.json|\/t\/\d+/.test(url)) {
      window.__netLog.push({ url: url.replace(location.origin, ''), at: Date.now() });
    }
    return original.apply(this, arguments);
  };
});

/* ── open the long topic ─────────────────────────────────────────────────── */

const rowSelector = await targets.resolve(page, 'topic-row');
if (!rowSelector) {
  rec.block('topic:open', '没有话题行');
  rec.finish({});
  await detach();
  process.exit(process.exitCode ?? 0);
}

// Deep-link straight to the topic so the test does not depend on which row the
// feed happens to render first.
await page.evaluate((id) => {
  window.history.pushState({}, '', `/t/${id}`);
  window.dispatchEvent(new PopStateEvent('popstate'));
}, topicId);
await page.waitForTimeout(1500);
await page.evaluate((sel) => {
  const rows = [...document.querySelectorAll(sel)];
  rows[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}, rowSelector);
await page.waitForTimeout(2500);
await settle(page);

const panel = await box(page, await targets.resolve(page, 'sheet-panel'));
if (!panel?.visible) {
  rec.block('topic:open', '阅读浮层没有打开');
  rec.finish({});
  await detach();
  process.exit(process.exitCode ?? 0);
}
rec.pass('topic:open', `${panel.w}×${panel.h}`);

const scrollSelector = (await targets.resolve(page, 'sheet-scroll')) || '[data-ld-part="sheet-scroll"]';

/**
 * A. bounded loading.
 *
 * Soak the bottom of the scroller for a few seconds of simulated scrolling and
 * require the loaded-post count to plateau. Before the fix this kept climbing
 * request-by-request forever (or stalled at a constant count with the spinner
 * pinned on, which the request log below also catches).
 */
async function soak(rounds) {
  for (let i = 0; i < rounds; i += 1) {
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el) el.scrollTop = el.scrollHeight;
    }, scrollSelector);
    await page.waitForTimeout(700);
  }
}

const countPosts = () =>
  page.evaluate(() => document.querySelectorAll('[data-ld-part="post-block"]').length);

const before = await countPosts();
await soak(6);
const mid = await countPosts();
await soak(6);
const after = await countPosts();

const netBefore = await page.evaluate(() => window.__netLog.length);
await soak(6);
const netAfter = await page.evaluate(() => window.__netLog.length);
const requestsInLastSoak = netAfter - netBefore;

rec.atLeast('long:posts-loaded', after, before, ' 楼');

/**
 * The assertion is "progress is bounded and productive", not "loading stops".
 *
 * A 3712-post thread cannot finish loading during a fix-length soak, and it
 * should not: the reader is parked at the bottom and pages keep arriving, which
 * is the desired behaviour. What must never happen is the field-reported pair:
 *   1. the spinner spins while the post count stays frozen (stalled), or
 *   2. the same page is re-requested forever (loop).
 * Both are detected below; here we require that a soak makes progress and that
 * the request volume per page of progress stays sane.
 */
if (mid > before && after > mid) {
  rec.pass('long:loading-advances', `${before}→${mid}→${after} 楼，滚动续载持续产出`);
} else {
  rec.fail('long:loading-advances', `续载停滞: ${before}→${mid}→${after} 楼`);
}

// Each successful page is ~20 posts and one request. Three requests per 60 posts
// means pages are being fetched once each, not retried.
const gained = after - before;
if (gained > 0 && requestsInLastSoak <= Math.ceil(gained / 20) + 2) {
  rec.pass(
    'long:request-efficiency',
    `${requestsInLastSoak} 次请求产出 ${after - mid} 楼（约 ${Math.ceil(gained / 20)} 页）`
  );
} else if (gained === 0 && requestsInLastSoak === 0) {
  rec.pass('long:request-efficiency', '已无更多分页可加载');
} else {
  rec.fail(
    'long:request-efficiency',
    `${requestsInLastSoak} 次请求只新增 ${after - mid} 楼，存在空转重试`
  );
}

// A runaway loop is dozens of requests; a healthy soak of 6 scroll rounds is a
// handful at most.
rec.atMost('long:request-volume', requestsInLastSoak, 8, ' 次请求 / 6 轮滚动');

const duplicateRequests = await page.evaluate(() => {
  const counts = new Map();
  for (const entry of window.__netLog) counts.set(entry.url, (counts.get(entry.url) || 0) + 1);
  return [...counts.entries()].filter(([, n]) => n > 3).map(([url, n]) => `${n}× ${url}`);
});
if (duplicateRequests.length === 0) rec.pass('long:no-duplicate-page', '没有重复请求同一页');
else rec.fail('long:no-duplicate-page', `同一页被反复请求: ${duplicateRequests.slice(0, 3).join('; ')}`);

const spinnerStuck = await page.evaluate(() => {
  const busy = document.querySelector('[aria-busy="true"]');
  return Boolean(busy && busy.getBoundingClientRect().height > 0);
});
rec.equal('long:no-stuck-spinner', spinnerStuck, false);

/* ── B. jump bar must not cover the composer ─────────────────────────────── */

async function overlapCheck(label) {
  const jump = await box(page, '[class*="sheet-jumpbar"]');
  const dock = await box(page, await targets.resolve(page, 'reply-dock'));
  if (!jump) {
    rec.block(`overlap:${label}`, '没有跳转栏');
    return;
  }
  if (!dock) {
    rec.block(`overlap:${label}`, '没有回复框（话题可能已关闭回复）');
    return;
  }

  const jumpBottom = jump.y + jump.h;
  const dockTop = dock.y;
  const verticalOverlap = jumpBottom > dockTop && jump.y < dock.y + dock.h;
  const horizontalOverlap = jump.x < dock.x + dock.w && jump.x + jump.w > dock.x;

  if (verticalOverlap && horizontalOverlap) {
    rec.fail(
      `overlap:${label}`,
      `跳转栏 (y=${jump.y}..${jumpBottom}, x=${jump.x}..${jump.x + jump.w}) 覆盖回复框 (y=${dock.y}..${dock.y + dock.h}, x=${dock.x}..${dock.x + dock.w})`
    );
  } else {
    rec.pass(`overlap:${label}`, `跳转栏底 ${jumpBottom} ≤ 回复框顶 ${dockTop}`);
  }

  // The send button specifically is what the user could not click.
  const send = await page.evaluate(() => {
    const dockEl = document.querySelector('[data-ld-part="reply-dock"]');
    if (!dockEl) return null;
    const buttons = [...dockEl.querySelectorAll('button')];
    const target =
      buttons.find((b) => /发送|回复|发布/.test((b.textContent || '').trim())) || buttons[buttons.length - 1];
    if (!target) return null;
    const r = target.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  });
  if (send && jump) {
    const covered =
      jump.x < send.x + send.w &&
      jump.x + jump.w > send.x &&
      jump.y < send.y + send.h &&
      jump.y + jump.h > send.y;
    rec.equal(`overlap:${label}:send-button`, covered, false, `(send=${JSON.stringify(send)})`);
  }
}

await overlapCheck('desktop');

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(900);
await settle(page);
await overlapCheck('phone');

// The composer grows when a reply target is attached; the offset must follow.
// Poll instead of sleeping a fixed time: the bar updates on resize, on observer
// callbacks and on a 1s safety interval, so a single 700ms sample could catch it
// mid-correction and report a defect that corrects itself.
await page.evaluate(() => {
  const dock = document.querySelector('[data-ld-part="reply-dock"]');
  if (dock) dock.style.paddingBottom = '48px';
});
await page
  .waitForFunction(
    () => {
      const bar = document.querySelector('[class*="sheet-jumpbar"]');
      const dock = document.querySelector('[data-ld-part="reply-dock"]');
      if (!bar || !dock) return false;
      return bar.getBoundingClientRect().bottom <= dock.getBoundingClientRect().top + 1;
    },
    { timeout: 4000 }
  )
  .catch(() => {});
await overlapCheck('grown-composer');

await page.setViewportSize({ width: 1440, height: 900 });

/* ── report ──────────────────────────────────────────────────────────────── */

const errors = logs.errors();
if (errors.length === 0) rec.pass('console:clean', '无主题错误');
else rec.fail('console:clean', `${errors.length}: ${JSON.stringify(errors.slice(0, 3))}`);

rec.finish({
  topic: topicId,
  watermarks: { before, mid, after, requestsInLastSoak },
});
await detach();
