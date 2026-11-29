#!/usr/bin/env node
/**
 * Interaction smoke test for a built theme.
 *
 * Drives the shell the way a user would (open a topic, open each sheet, toggle
 * dark mode, resize to phone width) and reports what broke: missing nodes,
 * zero-size panels, overflow, console errors, and the geometry of each layer.
 *
 *   node scripts/dev-smoke.mjs --theme=apple-ui
 *   node scripts/dev-smoke.mjs --theme=apple-ui --url=https://linux.do/latest --keep
 *
 * Flags
 *   --theme=<id>   theme under themes/ (default: apple-ui)
 *   --url=<url>    navigate first
 *   --cdp=<url>    CDP endpoint (default: http://localhost:9222)
 *   --keep         leave overlays open at the end (inspection)
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(process.env.APPDATA || '', 'npm', 'node_modules', '/'));
const { chromium } = require('@playwright/cli/node_modules/playwright');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const themeId = flag('theme', 'apple-ui');
const cdp = flag('cdp', 'http://localhost:9222');
const url = flag('url', '');
const manifest = JSON.parse(readFileSync(join(repoRoot, 'themes', themeId, 'theme.json'), 'utf8'));
const bundle = readFileSync(join(repoRoot, 'themes', themeId, manifest.dist), 'utf8');
const { classPrefix, mountId } = manifest.runtime;
/**
 * Selectors are theme-agnostic: apple-ui exposes `.ld-topic-row`, a scaffolded
 * theme exposes `.<prefix>-row`. Parameters are `[appleUi, scaffold]`.
 */
const pick = (a, b) => `${a}, .${classPrefix}-${b}`;
const sel = {
  row: pick('.ld-topic-row', 'row'),
  topbar: pick('.ld-topbar', 'header'),
  sheetPanel: pick('.ld-sheet-panel', 'reader'),
  sheetHeader: pick('.ld-sheet-header', 'reader-head'),
  sheetScroll: pick('.ld-sheet-scroll', 'reader-body'),
  articleTitle: pick('.ld-article-title', 'reader h1'),
  postBlock: pick('.ld-post-block', 'post'),
  replyDock: '.ld-composer-dock, .ld-composer-box',
  moreBtn: '.ld-more-btn',
  accountPopover: '.ld-account-popover',
  userAvatar: '.ld-user-pill .ld-avatar',
  megaPopover: '.ld-mega-popover',
  megaCat: '.ld-mega-cat',
  chatPanel: '.ld-sheet-panel.is-chat',
  chatSidebar: '.ld-chat-sidebar',
  chatItem: '.ld-chat-item',
  spotlightCard: '.ld-modal-card',
  spotlightInput: '.ld-spotlight-input',
  settingsGroups: '.ld-settings-group',
};

const browser = await chromium.connectOverCDP(cdp);
const context = browser.contexts()[0];
const page = context.pages().find((p) => /linux\.do/.test(p.url())) || context.pages()[0];
if (!page) throw new Error('CDP 会话里没有可用页面');

/**
 * Console noise that never comes from the theme:
 *   - Turnstile/Cloudflare challenge frames (CSP, postMessage, WebGPU adapter)
 *   - its `%c`-formatted debug dumps, which arrive as "font-size:0" / "NaN"
 */
const NOISE = /challenges\.cloudflare\.com|cloudflarecaptcha|data:,|Turnstile|powerPreference|No available adapters|OTS parsing|postMessage|font-size:0|%c%[do]|^\s*NaN$|^\s*Object$/;

const errors = [];
page.on('console', (msg) => {
  if (msg.type() !== 'error') return;
  const text = msg.text();
  // Cloudflare Turnstile / WebGPU noise is unrelated to the theme.
  if (NOISE.test(text)) return;
  errors.push(text.slice(0, 200));
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

// Headless/background tabs throttle rAF to ~1fps, which freezes CSS
// transitions mid-flight. Reduced motion keeps geometry measurable.
await page.emulateMedia({ reducedMotion: 'reduce' });
if (url) await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(400);

/**
 * Tear down any previously injected theme (not just this one): the harness is
 * reused across themes, and a stale mount would keep serving the old DOM.
 */
await page.evaluate(
  ({ code, mountId, classPrefix }) => {
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-host"]')) el.remove();
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-ui-styles"]')) el.remove();
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-prepaint-css"]')) el.remove();
    const html = document.documentElement;
    for (const cls of [...html.classList]) {
      if (/^ld-[a-z0-9-]+-(active|prepaint)$/.test(cls)) html.classList.remove(cls);
    }
    html.removeAttribute('data-scrolled');
    document.getElementById(mountId)?.remove();
    try {
      new Function(`${code}\n//# sourceURL=ld-${classPrefix}-dev-inject.js`)();
    } catch (err) {
      window.__ldInjectError = String(err);
    }
  },
  { code: bundle, mountId, classPrefix }
);
await page.waitForTimeout(2200);

/**
 * Login state gate. LINUX DO rate-limits aggressively; when /session/current.json
 * returns 429 the theme legitimately renders the logged-out header, and steps
 * that need a user pill / chat button would fail for the wrong reason. Report
 * that as an environment problem instead of a UI regression.
 */
const session = await page.evaluate(async () => {
  try {
    const res = await fetch('/session/current.json', { headers: { Accept: 'application/json' } });
    if (!res.ok) return { ok: false, status: res.status };
    const json = await res.json();
    return { ok: Boolean(json.current_user), status: res.status, user: json.current_user?.username };
  } catch (err) {
    return { ok: false, status: 0, error: String(err) };
  }
});

const steps = [];
const geo = (selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      x: Math.round(r.x),
      y: Math.round(r.y),
      display: cs.display,
      visible: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0',
      text: (el.textContent || '').trim().slice(0, 40),
    };
  }, selector);

/**
 * Background tabs throttle rAF to ~1fps, so CSS transitions can be observed
 * frozen at their start value. Finishing every running animation makes the
 * reported geometry the settled one the user actually sees.
 */
async function settle() {
  await page.evaluate(() => {
    document.getAnimations().forEach((a) => {
      try {
        a.finish();
      } catch {
        /* infinite animations cannot finish */
      }
    });
  });
}

async function step(name, fn, check) {
  const before = errors.length;
  try {
    await fn();
    await page.waitForTimeout(600);
    await settle();
    const info = check ? await check() : null;
    steps.push({ step: name, ok: true, info, newErrors: errors.slice(before) });
  } catch (err) {
    steps.push({ step: name, ok: false, error: String(err && err.message ? err.message : err), newErrors: errors.slice(before) });
  }
}

// Steps that need apple-ui's full chrome are gated: a scaffolded theme only
// ships header + list + reader, and must not be reported as broken for it.
const fullChrome = await page.evaluate(() => Boolean(document.querySelector('.ld-more-btn')));
const loggedIn = session.ok && (await page.evaluate(() => Boolean(document.querySelector('.ld-user-pill'))));

await step('feed rows', async () => {}, async () => ({
  rows: await page.locator(sel.row).count(),
  topbar: await geo(sel.topbar),
  firstRow: await geo(sel.row),
}));

await step('open topic sheet', async () => {
  await page.locator(sel.row).nth(1).click();
}, async () => ({
  panel: await geo(sel.sheetPanel),
  header: await geo(sel.sheetHeader),
  title: await page.locator(sel.articleTitle).first().textContent().catch(() => null),
  posts: await page.locator(sel.postBlock).count(),
  replyDock: await geo(sel.replyDock),
}));

await step('close topic sheet', async () => {
  await page.keyboard.press('Escape');
}, async () => ({
  layerOpen: await page.evaluate(
    (panel) => Boolean(document.querySelector(panel)),
    sel.sheetPanel
  ),
}));

if (fullChrome) {
  await step('open more menu', async () => {
    await page.locator(sel.moreBtn).click();
  }, async () => ({
    popover: await geo(sel.megaPopover),
    categories: await page.locator(sel.megaCat).count(),
  }));

  await step('close more menu', async () => {
    await page.keyboard.press('Escape');
  });

  // The TL badge inside the pill has its own click handler (opens Connect), so
  // target the avatar to exercise the account menu itself.
  if (loggedIn) await step('open account menu', async () => {
    await page.locator(sel.userAvatar).click();
  }, async () => ({ popover: await geo(sel.accountPopover) }));

  if (loggedIn) await step('close account menu', async () => {
    await page.keyboard.press('Escape');
  });

  await step('open spotlight', async () => {
    await page.keyboard.press('Control+K');
  }, async () => ({ card: await geo(sel.spotlightCard), input: await geo(sel.spotlightInput) }));

  await step('close spotlight', async () => {
    await page.keyboard.press('Escape');
  });

  await step('open settings', async () => {
    await page.locator('[aria-label="偏好设置"]').click();
  }, async () => ({
    card: await geo(sel.spotlightCard),
    groups: await page.locator(sel.settingsGroups).count(),
  }));

  await step('close settings', async () => {
    await page.keyboard.press('Escape');
  });

  if (loggedIn) await step('open chat', async () => {
    await page.locator('[aria-label="实时聊天"]').click();
    // Channel list arrives asynchronously; wait for it instead of sampling.
    await page.locator(sel.chatItem).first().waitFor({ timeout: 8000 }).catch(() => {});
  }, async () => ({
    panel: await geo(sel.chatPanel),
    sidebar: await geo(sel.chatSidebar),
    items: await page.locator(sel.chatItem).count(),
  }));

  if (loggedIn) await step('close chat', async () => {
    await page.keyboard.press('Escape');
  });
}

await step('dark mode', async () => {
  await page.evaluate((prefix) => {
    const root = document.getElementById(`${prefix}-root`);
    root?.setAttribute('data-theme', 'dark');
    document.documentElement.setAttribute('data-ld-theme', 'dark');
  }, classPrefix);
}, async () => ({
  theme: await page.evaluate(
    (prefix) => document.getElementById(`${prefix}-root`)?.getAttribute('data-theme'),
    classPrefix
  ),
  tone: await geo(sel.topbar),
}));

await step('phone width', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
}, async () => ({
  topbar: await geo(sel.topbar),
  row: await geo(sel.row),
  overflow: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
}));

await step('phone topic sheet', async () => {
  await page.locator(sel.row).nth(1).click();
}, async () => ({ panel: await geo(sel.sheetPanel), scroll: await geo(sel.sheetScroll) }));

if (!args.includes('--keep')) {
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
}

console.log(
  JSON.stringify(
    {
      injection: await page.evaluate(() => window.__ldInjectError || 'ok'),
      session,
      loggedIn,
      skipped: loggedIn ? [] : ['open account menu', 'close account menu', 'open chat', 'close chat'],
      steps,
      errors: [...new Set(errors)].slice(0, 10),
    },
    null,
    2
  )
);
await browser.close();
