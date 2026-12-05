#!/usr/bin/env node
/**
 * Drives the reading sheet's jump controls with real user input.
 *
 *   node scripts/probe-reader.mjs --theme=apple-ui
 *   node scripts/probe-reader.mjs --theme=apple-ui --floor=250
 *
 * Synthetic `dispatchEvent('submit')` does not reproduce what a user does, and
 * Preact's event delegation differs from React's — this clicks and types through
 * Playwright so the assertions match reality.
 *
 * Opening a topic fires a request that Cloudflare can answer with a challenge
 * (HTML + 429). That is an environment condition, not a UI bug, so the opener
 * retries a few rows before failing.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPlaywright, parseArgs, repoRoot } from './lib/harness.mjs';

const args = parseArgs();
const cdp = args.one('cdp', process.env.LINUXDO_CDP || 'http://localhost:9222');
const themeId = args.one('theme', 'apple-ui');
const targetFloor = Number(args.one('floor', '250'));
const startPath = args.one('path', '/latest');

const { chromium } = loadPlaywright();
const browser = await chromium.connectOverCDP(cdp);
const context = browser.contexts()[0];
const page =
  context.pages().find((p) => p.url().startsWith('https://linux.do')) || (await context.newPage());

const manifest = JSON.parse(readFileSync(join(repoRoot, 'themes', themeId, 'theme.json'), 'utf8'));
const prefix = manifest.runtime.classPrefix;
const bundle = readFileSync(join(repoRoot, 'themes', themeId, manifest.dist), 'utf8');

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name.padEnd(30)} ${detail}`);
};

const JUMP_BAR_SEL = '[data-ld-part="jump-bar"], [class*="-jumpbar"], [class*="-reader-nav"]';
const JUMP_PROGRESS_SEL = '[data-ld-part="jump-progress"], [class*="-jump-progress"], [class*="-reader-progress"]';
const SCROLLER_SEL = '[data-ld-part="sheet-scroll"], [class*="-sheet-scroll"], [class*="-reader-body"]';

/** Everything the assertions need, read from the live DOM in one round trip. */
function readState() {
  return page.evaluate(({ barSel, progressSel, scrollerSel }) => {
    const nums = [...document.querySelectorAll('[data-post-number]')].map((e) =>
      Number(e.dataset.postNumber)
    );
    const bar = document.querySelector(barSel);
    const scroller = document.querySelector(scrollerSel);
    const progress = document.querySelector(progressSel)?.textContent?.trim() || null;
    const gapText =
      document.querySelector('[class*="-jump-gap"], [class*="-jump-meta"]')?.textContent?.trim() ||
      (progress && /(?:还有|后续)\s*\d+\s*未加载/.test(progress) ? progress : null);
    const hasLoadMoreTail = Boolean(document.querySelector('[data-ld-part="reader-tail"]'));
    const hasReaderEnd = Boolean(document.querySelector('[data-ld-part="reader-end"]'));
    return {
      loaded: nums.length,
      maxFloor: Math.max(...nums, 0),
      floors: nums,
      progress,
      gap: gapText,
      hasBar: Boolean(bar),
      hasInput: Boolean(bar?.querySelector('input')),
      hasLoadMoreTail,
      hasReaderEnd,
      atEnd:
        scroller !== null &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 60,
      /** The highest loaded floor is inside the viewport — the real "bottom". */
      lastPostVisible: (() => {
        const top = Math.max(...nums, 0);
        const el = document.querySelector(`[data-post-number="${top}"]`);
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        return rect.top >= 0 && rect.top < window.innerHeight;
      })(),
      scroller: Boolean(scroller),
    };
  }, { barSel: JUMP_BAR_SEL, progressSel: JUMP_PROGRESS_SEL, scrollerSel: SCROLLER_SEL });
}

/** The sheet mounts after the click and its first page after a request. */
async function waitForSheet(timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await readState();
    if (state.hasBar) return state;
    await page.waitForTimeout(500);
  }
  return readState();
}

// `networkidle` never fires on a Cloudflare interstitial, and `domcontentloaded`
// can exceed the default budget while the challenge resolves.
await page
  .goto(`https://linux.do${startPath}`, { waitUntil: 'domcontentloaded', timeout: 60_000 })
  .catch((error) => {
    console.log(`[nav] ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`);
  });

// A Cloudflare interstitial has no Discourse markers and never mounts the shell.
const ready = await page
  .waitForFunction(
    () =>
      Boolean(
        document.querySelector('meta[name="csrf-token"]') ||
          document.querySelector('meta[name="generator"][content*="Discourse"]') ||
          document.querySelector('section#main')
      ),
    { timeout: 45_000 }
  )
  .then(() => true)
  .catch(() => false);

if (!ready) {
  const title = await page.title().catch(() => '(no title)');
  console.error(
    `[probe-reader] 页面停在人机验证（title=${title}）。请在 Chrome 里完成验证后重跑。`
  );
  await browser.close().catch(() => {});
  process.exit(2);
}

const injected = await page.evaluate(
  ({ code, classPrefix }) => {
    // Mirror dev-inject: clear a previous mount and the prepaint/active flags,
    // otherwise the injected script sees a stale host and refuses to mount.
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-host"]')) el.remove();
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-ui-styles"]')) el.remove();
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-prepaint-css"]')) el.remove();
    const html = document.documentElement;
    for (const cls of [...html.classList]) {
      if (/^ld-[a-z0-9-]+-(active|prepaint)$/.test(cls)) html.classList.remove(cls);
    }
    html.removeAttribute('data-scrolled');
    try {
      new Function(`${code}\n//# sourceURL=ld-${classPrefix}-probe.js`)();
      return 'ok';
    } catch (error) {
      return String((error && error.message) || error);
    }
  },
  { code: bundle, classPrefix: prefix }
);

await page.waitForSelector('[data-ld-theme-root] [role="link"]', { timeout: 25_000 }).catch(() => {});
record('bundle injected', injected === 'ok', injected);

const rowSel = '[data-ld-theme-root] [role="link"]';

async function openTopic(maxAttempts = 5) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const state = await readState();
    if (state.hasBar) return state;
    const rows = page.locator(rowSel);
    const count = await rows.count();
    if (count === 0) {
      await page.waitForTimeout(1500);
      continue;
    }
    const index = Math.min(1 + attempt, count - 1);
    await rows.nth(index).dispatchEvent('click');
    const after = await waitForSheet(7000);
    if (after.hasBar) return after;
  }
  return readState();
}

const initial = await openTopic();
record('jump bar present', initial.hasBar, initial.hasBar ? 'found' : 'missing');
record('progress shown', Boolean(initial.progress), initial.progress || '—');
record('initial page loaded', initial.loaded > 0, `${initial.loaded} 楼已加载`);

// ── 1. auto-extend on forward scroll (before jumping to bottom) ────────────
const scroller = page.locator(SCROLLER_SEL).first();
if ((await scroller.count()) > 0) {
  const before = await readState();
  for (let i = 0; i < 3; i += 1) {
    await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll'));
    });
    await page.waitForTimeout(1800);
  }
  const after = await readState();
  const extended = after.loaded > before.loaded || !before.hasLoadMoreTail;
  record(
    'auto-extend on scroll',
    extended,
    before.hasLoadMoreTail ? `loaded ${before.loaded} → ${after.loaded}` : `已全部加载 (${after.loaded} 楼)`
  );
} else {
  record('auto-extend on scroll', false, 'scroller missing');
}

// ── 2. jump to bottom & verify zero runaway gap loading ─────────────────────
const bottomBtn = page.locator(JUMP_BAR_SEL).locator('button', { hasText: '到底部' }).first();
if ((await bottomBtn.count()) > 0) {
  const beforeBottom = await readState();
  await bottomBtn.click();
  await page.waitForTimeout(6000);
  const after = await readState();
  const totalMatch = after.progress?.match(/\/\s*(\d+)/);
  const totalFloors = totalMatch ? Number(totalMatch[1]) : 0;
  const alreadyAtTail = totalFloors > 0 && beforeBottom.maxFloor >= totalFloors && after.lastPostVisible;
  record(
    'jump to bottom',
    after.loaded > beforeBottom.loaded || after.maxFloor > beforeBottom.maxFloor || !beforeBottom.hasLoadMoreTail || alreadyAtTail,
    `floor ${beforeBottom.maxFloor} → ${after.maxFloor}, loaded ${beforeBottom.loaded} → ${after.loaded}`
  );
  record('bottom reached', after.lastPostVisible, after.lastPostVisible ? 'last floor in view' : 'not in view');
  record(
    'bottom shows end (no load-more)',
    !after.hasLoadMoreTail && after.hasReaderEnd,
    `hasLoadMoreTail=${after.hasLoadMoreTail}, hasReaderEnd=${after.hasReaderEnd}`
  );

  // Soak scroll at bottom after jumping to tail: skipped earlier gaps must NOT auto-load.
  if ((await scroller.count()) > 0) {
    const countAtTail = after.loaded;
    for (let i = 0; i < 3; i += 1) {
      await scroller.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        el.dispatchEvent(new Event('scroll'));
      });
      await page.waitForTimeout(1000);
    }
    const afterSoak = await readState();
    record(
      'no runaway gap load at bottom',
      afterSoak.loaded === countAtTail,
      `loaded stayed ${countAtTail} → ${afterSoak.loaded}`
    );
  }
} else {
  record('jump to bottom', false, 'button missing');
  record('bottom reached', false, 'button missing');
}

// ── 3. floor input ──────────────────────────────────────────────────────────
const floorInput = page.locator(JUMP_BAR_SEL).locator('input').first();
if ((await floorInput.count()) > 0) {
  // Jumping fetches a page; Cloudflare can answer with a challenge. Retry a few
  // times with a pause instead of reporting a broken UI for a transient 429.
  let after = await readState();
  let jumped = after.floors.includes(targetFloor);
  for (let attempt = 0; attempt < 3 && !jumped; attempt += 1) {
    if (attempt > 0) await page.waitForTimeout(8000);
    await floorInput.click();
    await floorInput.fill(String(targetFloor));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(6000);
    after = await readState();
    jumped = after.floors.includes(targetFloor);
  }
  const highlighted = await page.evaluate(
    (floor) =>
      document.querySelector(`[data-post-number="${floor}"]`)?.classList.contains('is-highlighted') ??
      false,
    targetFloor
  );
  record(
    `floor input → #${targetFloor}`,
    jumped,
    jumped ? `loaded=${after.loaded}` : `未加载（loaded=${after.loaded}）`
  );
  record('jumped floor highlighted', highlighted, highlighted ? 'ring shown' : 'no ring');
} else {
  record('floor input', false, 'input missing');
  record('jumped floor highlighted', false, 'input missing');
}

const failed = results.filter((r) => !r.ok);
console.log(`\n[probe-reader] ${results.length - failed.length}/${results.length} 通过`);
if (failed.length > 0) {
  console.log(`失败: ${failed.map((f) => f.name).join(', ')}`);
  process.exitCode = 1;
}

await browser.close().catch(() => {});
process.exit(process.exitCode ?? 0);
