#!/usr/bin/env node
/**
 * Accessibility + focus-contract checks for a built theme.
 *
 *   node scripts/dev-a11y.mjs --theme=apple-ui
 *
 * Verifies, inside the live page:
 *   1. opening the topic sheet moves focus into it and Tab cannot escape
 *   2. closing restores focus to the row that opened it
 *   3. every dialog has an accessible name
 *   4. no interactive element is unreachable by keyboard
 *   5. text tokens used for small copy meet 4.5:1 against their surface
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
const manifest = JSON.parse(readFileSync(join(repoRoot, 'themes', themeId, 'theme.json'), 'utf8'));
const bundle = readFileSync(join(repoRoot, 'themes', themeId, manifest.dist), 'utf8');
const { classPrefix, mountId } = manifest.runtime;

/**
 * Console noise that never comes from the theme:
 *   - Turnstile/Cloudflare challenge frames (CSP, postMessage, WebGPU adapter)
 *   - its `%c`-formatted debug dumps, which arrive as "font-size:0" / "NaN"
 */
const NOISE = /challenges\.cloudflare\.com|cloudflarecaptcha|data:,|Turnstile|powerPreference|No available adapters|OTS parsing|postMessage|font-size:0|%c%[do]|^\s*NaN$|^\s*Object$/;

const browser = await chromium.connectOverCDP(flag('cdp', 'http://localhost:9222'));
const page = browser.contexts()[0].pages().find((p) => /linux\.do/.test(p.url()));
if (!page) throw new Error('CDP 会话里没有可用页面');

await page.emulateMedia({ reducedMotion: 'reduce' });
await page.setViewportSize({ width: 1440, height: 900 });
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
    document.documentElement.classList.remove(`${classPrefix}-active`, `${classPrefix}-prepaint`);
    try {
      new Function(`${code}\n//# sourceURL=ld-${classPrefix}-dev-inject.js`)();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  },
  { code: bundle, mountId, classPrefix }
);
await page.waitForTimeout(2200);

const results = {};

/** Contrast of the small copy against its real (composited) background. */
const contrastProbe = (mode) =>
  page.evaluate(({ prefix, mode }) => {
  const root = document.getElementById(`${prefix}-root`);
  if (!root) return null;
  root.setAttribute('data-theme', mode);
  document.documentElement.setAttribute('data-ld-theme', mode);
  const lum = (rgb) => {
    const m = rgb.match(/[\d.]+/g);
    if (!m) return null;
    const [r, g, b] = m.slice(0, 3).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (fg, bg) => {
    const a = lum(fg);
    const b = lum(bg);
    if (a == null || b == null) return null;
    return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
  };
  const surface = getComputedStyle(root).backgroundColor;

  /**
   * Pills use alpha backgrounds; comparing text against a translucent color
   * reports nonsense. Composite every layer down to an opaque RGB first.
   */
  const composite = (bg, base) => {
    const parse = (v) => {
      const m = v.match(/[\d.]+/g);
      if (!m) return null;
      return { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] };
    };
    let out = parse(base) || { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of bg) {
      const c = parse(layer);
      if (!c) continue;
      out = {
        r: c.r * c.a + out.r * (1 - c.a),
        g: c.g * c.a + out.g * (1 - c.a),
        b: c.b * c.a + out.b * (1 - c.a),
        a: 1,
      };
    }
    return `rgb(${Math.round(out.r)}, ${Math.round(out.g)}, ${Math.round(out.b)})`;
  };

  const sample = (selector, label) => {
    const el = root.querySelector(selector);
    if (!el) return null;
    const cs = getComputedStyle(el);
    const chain = [];
    for (let node = el; node && node !== root; node = node.parentElement) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)') chain.unshift(bg);
    }
    const bg = composite(chain, surface);
    return {
      label,
      size: cs.fontSize,
      fg: cs.color,
      bg,
      ratio: ratio(cs.color, bg),
    };
  };
  return [
    sample('.ld-feed-subtitle', 'feed subtitle'),
    sample('.ld-topic-meta', 'topic meta'),
    sample('.ld-topic-stats-sub', 'topic stats'),
    sample('.ld-tag-pill', 'tag pill'),
    sample('.ld-micro-badge', 'micro badge'),
    sample('.ld-seg-item', 'nav item'),
  ].filter(Boolean);
  }, { prefix: classPrefix, mode });

// Switching data-theme re-resolves custom properties; sample after a frame so
// the probe never reads the previous mode's computed values.
async function sampleMode(mode) {
  await page.evaluate(({ prefix, mode }) => {
    const root = document.getElementById(`${prefix}-root`);
    root?.setAttribute('data-theme', mode);
    document.documentElement.setAttribute('data-ld-theme', mode);
  }, { prefix: classPrefix, mode });
  await page.waitForTimeout(220);
  return contrastProbe(mode);
}

results.contrastLight = await sampleMode('light');
results.contrastDark = await sampleMode('dark');
await sampleMode('light');

// Click through the DOM: the row lives in a scroller whose transition can
// leave Playwright's actionability check waiting for "stable" forever.
await page.evaluate(() => {
  const rows = document.querySelectorAll('.ld-topic-row');
  rows[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
});
await page.waitForTimeout(1400);
await page.evaluate(() => {
  // Infinite animations (skeleton pulse) cannot finish; skip them.
  for (const a of document.getAnimations()) {
    try {
      a.finish();
    } catch {
      /* infinite target effect */
    }
  }
});

results.focusAfterOpen = await page.evaluate(() => {
  const active = document.activeElement;
  const panel = document.querySelector('.ld-sheet-panel');
  return {
    tag: active?.tagName,
    cls: active?.className?.toString().slice(0, 40),
    insidePanel: Boolean(panel && panel.contains(active)),
  };
});

// Tab 25 times: focus must stay inside the panel.
let escaped = 0;
for (let i = 0; i < 25; i++) {
  await page.keyboard.press('Tab');
  const inside = await page.evaluate(() =>
    Boolean(document.querySelector('.ld-sheet-panel')?.contains(document.activeElement))
  );
  if (!inside) escaped++;
}
results.tabEscapes = escaped;

results.dialogs = await page.evaluate(() => {
  const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(
    (el) => el.getBoundingClientRect().width > 0
  );
  return dialogs.map((el) => ({
    label: el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || null,
    modal: el.getAttribute('aria-modal'),
  }));
});

await page.keyboard.press('Escape');
await page.waitForTimeout(700);
results.focusAfterClose = await page.evaluate(() => {
  const active = document.activeElement;
  return {
    tag: active?.tagName,
    cls: active?.className?.toString().slice(0, 40),
    isRow: Boolean(active?.closest?.('.ld-topic-row')),
  };
});

results.keyboardReachability = await page.evaluate((prefix) => {
  const root = document.getElementById(`${prefix}-root`);
  if (!root) return null;
  const interactive = [...root.querySelectorAll('button, a[href], [role="link"]')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  });
  const unreachable = interactive
    .filter((el) => el.tabIndex < 0 && !el.hasAttribute('disabled'))
    .slice(0, 8)
    .map((el) => ({
      cls: el.className?.toString().slice(0, 36),
      text: (el.textContent || '').trim().slice(0, 18),
    }));
  const unnamedIconButtons = interactive
    .filter((el) => {
      const text = (el.textContent || '').trim();
      const hasLabel = el.getAttribute('aria-label') || el.getAttribute('title');
      return !text && !hasLabel && el.tagName === 'BUTTON';
    })
    .slice(0, 8)
    .map((el) => el.className?.toString().slice(0, 36));
  return { total: interactive.length, unreachable, unnamedIconButtons };
}, classPrefix);

console.log(JSON.stringify({ theme: themeId, injection: await page.evaluate(() => window.__ldInjectError || 'ok'), ...results }, null, 2));
await browser.close();
