#!/usr/bin/env node
/**
 * Pre-flight check for a built theme: does it mount, paint, and stay quiet?
 *
 *   node scripts/dev-inject.mjs --theme=apple-ui
 *   node scripts/dev-inject.mjs --theme=apple-ui --shot=feed --shot=dark
 *   node scripts/dev-inject.mjs --theme=apple-ui --url=https://linux.do/latest
 *
 * This is the *first* gate to run and the only one that captures screenshots.
 * It answers three questions and exits non-zero if any answer is "no":
 *   1. did the bundle evaluate and mount inside a real page?
 *   2. did the shell paint real rows, with sane geometry and no overflow?
 *   3. did mounting produce zero theme console errors?
 *
 * Flags
 *   --theme=<id>        theme folder under themes/ (default: apple-ui)
 *   --url=<url>         navigate before injecting
 *   --cdp=<url>         CDP endpoint (default: http://127.0.0.1:9222)
 *   --shot=<name>       feed | dark | topic | more | account | spotlight | w=1280x800
 *   --out=<dir>         screenshot directory (default: docs/tmp)
 *   --json              print only the JSON report
 *   --no-shot           skip screenshots entirely
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { boot, box, createRecorder, repoRoot, settle } from './lib/harness.mjs';

const ctx = await boot();
const { args, theme, page, detach, focus, shell, targets, console: logs } = ctx;
const rec = createRecorder({ name: 'dev-inject', theme });

/* ── 1. injection & mount ────────────────────────────────────────────────── */

if (!ctx.injected.ok) {
  rec.fail('inject:evaluate', `产物求值抛错: ${ctx.injected.error}`);
} else {
  rec.pass('inject:evaluate', `${Math.round(theme.bundle.length / 1024)} kB`);
}

if (!shell.ready) {
  rec.fail('mount:shell', `未渲染出话题行 (reason=${shell.reason}, host=${shell.host}, rows=${shell.rows})`);
  rec.finish({ environment: { shell, focus } });
  await detach();
  process.exit(process.exitCode ?? 0);
}
rec.pass('mount:shell', `${shell.rows} 行`);

const root = await page.evaluate(({ prefix, mountId }) => {
  const host = document.getElementById(mountId);
  const el = document.querySelector('[data-ld-theme-root]') || document.getElementById(`${prefix}-root`);
  if (!el) return null;
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  return {
    mountedInHost: Boolean(host && host.contains(el)),
    scrollContainer: Boolean(el.querySelector('[data-ld-scroller]')),
    display: cs.display,
    position: cs.position,
    size: { w: Math.round(r.width), h: Math.round(r.height) },
    bg: cs.backgroundColor,
    fontFamily: cs.fontFamily.split(',')[0],
  };
}, { prefix: theme.classPrefix, mountId: theme.mountId });

if (!root) {
  rec.fail('mount:root', '找到了行但没有找到 data-ld-theme-root');
} else {
  rec.equal('mount:root', root.mountedInHost, true, `(${root.size.w}×${root.size.h})`);
  rec.equal('mount:scroller', root.scrollContainer, true, 'data-ld-scroller 契约');
  rec.equal('mount:positioned', ['fixed', 'absolute'].includes(root.position), true, `(position=${root.position})`);
  rec.equal('mount:display', root.display, 'flex', `(display=${root.display})`);
}

/* ── 2. layout sanity ────────────────────────────────────────────────────── */

const layout = await page.evaluate(() => ({
  overflowX: document.documentElement.scrollWidth > innerWidth + 1,
  /**
   * Discourse's own shell is collapsed, not removed: it keeps `display:block`
   * with zero box size while the theme owns the viewport. Testing `display` alone
   * reported a "double UI" that does not exist, so the check is "takes no space
   * and paints nothing visible".
   */
  nativeCollapsed: (() => {
    const nodes = ['#main-outlet', '.d-header', '#topic-list'].map((s) => document.querySelector(s));
    return nodes
      .filter(Boolean)
      .every((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return true;
        const r = el.getBoundingClientRect();
        return r.width <= 1 || r.height <= 1;
      });
  })(),
  scrollable: (() => {
    const el = document.querySelector('[data-ld-scroller]');
    return el ? el.scrollHeight > el.clientHeight : false;
  })(),
}));

rec.equal('layout:no-h-overflow', layout.overflowX, false);
rec.equal('layout:scroll-container', layout.scrollable, true, '内容超出时滚动条交给主题容器');
if (layout.nativeCollapsed) rec.pass('layout:native-collapsed', '原生 Discourse 壳层已让出视口');
else rec.fail('layout:native-collapsed', '原生 Discourse 内容仍占位（会出现双层界面）');

/* ── 3. row geometry ─────────────────────────────────────────────────────── */

const rowSelector = await targets.resolve(page, 'topic-row');
if (!rowSelector) {
  rec.fail('rows:target', '主题没有渲染话题行');
} else {
  const rows = await page.evaluate((sel) => {
    const list = [...document.querySelectorAll(sel)].slice(0, 8);
    return list.map((el) => {
      const r = el.getBoundingClientRect();
      return { h: Math.round(r.height), w: Math.round(r.width), y: Math.round(r.y) };
    });
  }, rowSelector);

  rec.atLeast('rows:count', rows.length, 3, ' 行');
  const heights = rows.map((r) => r.h);
  const minH = Math.min(...heights);
  const maxH = Math.max(...heights);
  rec.atLeast('rows:min-height', minH, 40, 'px');
  // A row taller than 200px means the feed has collapsed into cards, which
  // breaks scanning; a 3x spread means the layout is unstable.
  rec.atMost('rows:max-height', maxH, 200, 'px');
  rec.atMost('rows:height-spread', maxH - minH, 120, 'px');

  const clipped = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    return el.scrollWidth > el.clientWidth + 2;
  }, rowSelector);
  rec.equal('rows:no-clip', clipped, false);
}

/* ── 4. console ──────────────────────────────────────────────────────────── */

const errors = logs.errors();
const transient = logs.transient();
if (errors.length === 0) {
  rec.pass(
    'console:clean',
    transient.length === 0 ? '挂载过程无错误' : `无主题错误（${transient.length} 条瞬时网络错误已忽略）`
  );
} else {
  rec.fail('console:clean', `${errors.length} 个错误: ${JSON.stringify(errors.slice(0, 4))}`);
}

/* ── 5. screenshots ──────────────────────────────────────────────────────── */

const outDir = join(repoRoot, args.one('out', 'docs/tmp'));
const captured = [];
const shots = args.many('shot');

if (!args.flag('no-shot')) {
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  const shot = async (name) => {
    const file = join(outDir, `${theme.id}-${name}-${stamp}.png`);
    try {
      await page.screenshot({ path: file, animations: 'disabled', caret: 'hide', timeout: 20_000 });
      captured.push({ name, file });
      return true;
    } catch (error) {
      rec.fail(`shot:${name}`, String(error?.message || error));
      return false;
    }
  };

  const shotsTaken = [];
  if (shots.length === 0) {
    shotsTaken.push(await shot('feed'));
  } else {
    for (const spec of shots) {
      if (spec.startsWith('w=')) {
        const [w, h] = spec.slice(2).split('x').map(Number);
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(700);
        await settle(page);
        shotsTaken.push(await shot(`${w}x${h}`));
        continue;
      }

      const actions = {
        dark: async () => {
          await page.evaluate((prefix) => {
            document.getElementById(`${prefix}-root`)?.setAttribute('data-theme', 'dark');
            document.documentElement.setAttribute('data-ld-theme', 'dark');
          }, theme.classPrefix);
          await page.waitForTimeout(450);
        },
        topic: async () => {
          const row = await targets.resolve(page, 'topic-row');
          await page.evaluate((sel) => {
            document.querySelectorAll(sel)[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }, row);
          const deadline = Date.now() + 7_000;
          while (Date.now() < deadline) {
            const postSel = await targets.resolve(page, 'post-block');
            if (postSel && (await page.locator(postSel).count()) > 0) break;
            await page.waitForTimeout(250);
          }
          await page.waitForTimeout(300);
          await settle(page);
        },
        more: async () => {
          const trigger = await targets.resolve(page, 'more-button');
          if (!trigger) throw new Error('该主题没有 more-button');
          await page.evaluate((sel) => {
            document.querySelector(sel)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }, trigger);
          await page.waitForTimeout(700);
        },
        account: async () => {
          const trigger = await targets.resolve(page, 'account-button');
          if (!trigger) throw new Error('该主题没有 account-button（未登录？）');
          await page.evaluate((sel) => {
            document.querySelector(sel)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }, trigger);
          await page.waitForTimeout(700);
        },
        spotlight: async () => {
          await page.keyboard.press('Control+k');
          await page.waitForTimeout(900);
        },
      };

      const action = actions[spec];
      if (!action) {
        rec.fail(`shot:${spec}`, `未知的截图场景: ${spec}`);
        continue;
      }
      try {
        await action();
        shotsTaken.push(await shot(spec));
      } catch (error) {
        rec.fail(`shot:${spec}`, String(error?.message || error));
      }
    }
  }

  if (shotsTaken.some((ok) => ok === false)) rec.fail('shots', '有截图未能生成');
  else if (shotsTaken.length > 0) rec.pass('shots', captured.map((c) => c.name).join(', '));
}

/* ── report ──────────────────────────────────────────────────────────────── */

const report = rec.finish({
  environment: {
    shell,
    focus,
    viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight })),
    url: page.url(),
  },
  theme: theme.id,
  bundleKb: Math.round(theme.bundle.length / 1024),
  screenshots: captured,
  console: logs.entries.slice(-10),
  topbar: await box(page, await targets.resolve(page, 'topbar')),
  firstRow: await box(page, rowSelector),
});

void report;
await detach();
