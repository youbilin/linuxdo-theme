#!/usr/bin/env node
/**
 * Live smoke-test harness for theme bundles.
 *
 * Connects to an already running, logged-in Chrome started with
 *   --remote-debugging-port=9222 --user-data-dir=.playwright-cli/profile
 * injects the freshly built userscript, then reports shell state, DOM metrics,
 * console errors and optional screenshots.
 *
 *   node scripts/dev-inject.mjs --theme=apple-ui
 *   node scripts/dev-inject.mjs --theme=apple-ui --shot=topic --shot=dark
 *   node scripts/dev-inject.mjs --theme=aurora --url=https://linux.do/latest
 *
 * Flags
 *   --theme=<id>   theme folder under themes/ (default: apple-ui)
 *   --shot=<name>  feed | dark | topic | more | account | spotlight | w=1280x800
 *   --url=<url>    navigate before injecting
 *   --wait=<ms>    settle time after injection (default: 2600)
 *   --out=<dir>    screenshot dir (default: docs/tmp)
 *   --cdp=<url>    CDP endpoint (default: http://localhost:9222)
 *   --json         print only the JSON report
 *
 * The bundle only probes `typeof GM_*`, so inside the page it transparently
 * falls back to localStorage + fetch — no userscript manager required.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const globalModules = join(process.env.APPDATA || '', 'npm', 'node_modules', '/');
const require = createRequire(globalModules);
const { chromium } = require('@playwright/cli/node_modules/playwright');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const shots = args.filter((a) => a.startsWith('--shot=')).map((a) => a.slice(7));

const themeId = flag('theme', 'apple-ui');
const outDir = resolve(repoRoot, flag('out', 'docs/tmp'));
const cdp = flag('cdp', 'http://localhost:9222');
const waitMs = Number(flag('wait', '2600'));
const targetUrl = flag('url', '');
const quiet = args.includes('--json');

const manifest = JSON.parse(readFileSync(join(repoRoot, 'themes', themeId, 'theme.json'), 'utf8'));
const bundle = readFileSync(join(repoRoot, 'themes', themeId, manifest.dist), 'utf8');
const { classPrefix, mountId } = manifest.runtime;

const browser = await chromium.connectOverCDP(cdp);
const context = browser.contexts()[0];
const page =
  context.pages().find((p) => /linux\.do/.test(p.url())) || context.pages()[0];
if (!page) throw new Error('CDP 会话里没有可用页面');

/**
 * Console noise that never comes from the theme:
 *   - Turnstile/Cloudflare challenge frames (CSP, postMessage, WebGPU adapter)
 *   - its `%c`-formatted debug dumps, which arrive as "font-size:0" / "NaN"
 */
const NOISE = /challenges\.cloudflare\.com|cloudflarecaptcha|data:,|Turnstile|powerPreference|No available adapters|OTS parsing|postMessage|font-size:0|%c%[do]|^\s*NaN$|^\s*Object$/;

const logs = [];
page.on('console', (msg) => {
  const type = msg.type();
  if (type !== 'error' && type !== 'warning') return;
  const text = msg.text();
  // Cloudflare Turnstile / WebGPU noise is unrelated to the theme.
  if (NOISE.test(text)) return;
  logs.push(`[${type}] ${text}`);
});
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`));

// Headless/background tabs throttle rAF to ~1fps, which freezes CSS
// transitions mid-flight. Reduced motion makes every layer measurable.
await page.emulateMedia({ reducedMotion: 'reduce' });
if (targetUrl) await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
const viewport = flag('viewport', '');
if (viewport) {
  const [w, h] = viewport.split('x').map(Number);
  await page.setViewportSize({ width: w, height: h });
}
await page.waitForTimeout(500);

const injected = await page.evaluate(
  ({ code, mountId, classPrefix }) => {
    // Clear any previously injected theme, not only this one.
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-host"]')) el.remove();
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-ui-styles"]')) el.remove();
    for (const el of document.querySelectorAll('[id^="ld-"][id$="-prepaint-css"]')) el.remove();
    const html = document.documentElement;
    for (const cls of [...html.classList]) {
      if (/^ld-[a-z0-9-]+-(active|prepaint)$/.test(cls)) html.classList.remove(cls);
    }
    html.removeAttribute('data-scrolled');
    try {
      new Function(`${code}\n//# sourceURL=ld-${classPrefix}-dev-inject.js`)();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  },
  { code: bundle, mountId, classPrefix }
);

await page.waitForTimeout(waitMs);

const report = await page.evaluate(
  ({ mountId, classPrefix }) => {
    const host = document.getElementById(mountId);
    const root = host?.firstElementChild || document.getElementById(`${classPrefix}-root`);
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const rows = [...(root?.querySelectorAll('[class*="-row"]') || [])].filter(
      (el) => !el.className.toString().includes('skeleton')
    );
    const scroller = root?.querySelector('[class*="-scroll"], .ld-main-scroll');
    const tinyTargets = [...(root?.querySelectorAll('button, a[href]') || [])]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.height < 24 || r.width < 24))
      .slice(0, 8)
      .map(({ el, r }) => ({
        cls: el.className?.toString().slice(0, 40),
        w: Math.round(r.width),
        h: Math.round(r.height),
        label: (el.textContent || '').trim().slice(0, 14),
      }));

    return {
      viewport: { w: innerWidth, h: innerHeight },
      mounted: Boolean(host),
      themeAttr: root?.getAttribute('data-theme') ?? null,
      htmlTheme: document.documentElement.getAttribute('data-ld-theme'),
      activeClass: document.documentElement.classList.contains(`${classPrefix}-active`),
      title: document.title,
      url: location.href,
      rootRect: rect(root),
      scrollerRect: rect(scroller),
      rowCount: rows.length,
      firstRow: rect(rows[0]),
      rowHeights: rows.slice(0, 6).map((r) => Math.round(r.getBoundingClientRect().height)),
      textTertiary: root
        ? getComputedStyle(root).getPropertyValue('--ld-text-tertiary').trim() ||
          getComputedStyle(root).getPropertyValue(`--${classPrefix}-text-dim`).trim()
        : null,
      tinyTargets,
      hasHorizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      bodyText: (root?.textContent || '').trim().slice(0, 120),
    };
  },
  { mountId, classPrefix }
);

mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const captured = [];

async function shot(name) {
  const file = join(outDir, `${themeId}-${name}-${stamp}.png`);
  try {
    await page.screenshot({
      path: file,
      animations: 'disabled',
      caret: 'hide',
      timeout: 15_000,
    });
    captured.push(file);
  } catch (err) {
    logs.push(`[shot:${name}] ${err instanceof Error ? err.message : String(err)}`);
  }
}

if (!args.includes('--no-shot')) await shot('feed');

for (const spec of shots) {
  try {
    if (spec.startsWith('w=')) {
      const [w, h] = spec.slice(2).split('x').map(Number);
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(700);
      await shot(`${w}x${h}`);
      continue;
    }
    if (spec === 'dark') {
      await page.evaluate((prefix) => {
        const root = document.getElementById(`${prefix}-root`) || document.querySelector('[data-theme]');
        root?.setAttribute('data-theme', 'dark');
        document.documentElement.setAttribute('data-ld-theme', 'dark');
      }, classPrefix);
      await page.waitForTimeout(450);
      await shot('dark');
    } else if (spec === 'topic') {
      await page.evaluate(() => {
        const row = document.querySelectorAll('[class*="-row"]')[2];
        row?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await page.waitForTimeout(2200);
      await shot('topic');
    } else if (spec === 'more' || spec === 'account') {
      const selector = spec === 'more' ? '.ld-more-btn' : '.ld-user-pill';
      await page.evaluate((sel) => {
        document.querySelector(sel)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }, selector);
      await page.waitForTimeout(700);
      await shot(spec);
    } else if (spec === 'spotlight') {
      await page.keyboard.press('Control+K');
      await page.waitForTimeout(900);
      await shot('spotlight');
      await page.keyboard.press('Escape');
    }
  } catch (err) {
    logs.push(`[shot:${spec}] ${err instanceof Error ? err.message : String(err)}`);
  }
}

const final = { injected, report, screenshots: captured, logs: logs.slice(-20) };
if (quiet) {
  console.log(JSON.stringify(final, null, 2));
} else {
  console.log(JSON.stringify(final, null, 2));
}

await browser.close();
