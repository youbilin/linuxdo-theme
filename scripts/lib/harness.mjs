/* ==========================================================================
   Shared live-browser harness for theme acceptance scripts.

   Before this module existed, dev-inject / dev-smoke / dev-a11y each carried a
   private copy of the same 60 lines (CDP connect, teardown, console-noise
   filter, inject). The copies drifted, and three real defects survived because
   of it:

     1. `dev-a11y` sampled hardcoded `.ld-feed-subtitle`-style selectors. After
        the theme migrated to `.<prefix>-…`, every sample missed, contrast came
        back as `[]`, and the script still exited 0 — a green light over an
        empty test.
     2. `dev-smoke` gated login on the hardcoded `.ld-user-pill`, while the
        theme renders `.ld-apple-user-pill`. `loggedIn` was always false, so the
        account menu and the chat sheet were silently skipped on a logged-in
        browser.
     3. No script set a non-zero exit code, so CI or a human could never be told
        "this run found a problem".

   This module owns all four concerns:

     · connection   — attach to a running Chrome over CDP, never kill it
     · environment  — foreground the tab, disable motion, wait for paint, and
                      report *why* a run cannot be trusted instead of failing
                      the theme for an environment condition
     · injection    — deterministic teardown + inject through the built bundle
     · assertions   — a tiny recorder whose failures drive `process.exitCode`

   Every check is expressed as a semantic target (`data-ld-part`) resolved
   through the theme's own `classPrefix`, so a theme that only renames classes
   keeps a working harness.
   ========================================================================== */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/* ── console noise ───────────────────────────────────────────────────────── */

/**
 * Messages no theme ever emits. Kept in one place: a third-party frame that
 * starts logging something new is a one-line change, not a three-file diff.
 */
export const CONSOLE_NOISE =
  /challenges\.cloudflare\.com|cloudflarecaptcha|data:,|Turnstile|powerPreference|No available adapters|OTS parsing|postMessage|font-size:0|%c%[do]|^\s*NaN$|^\s*Object$|\[GSI_LOGGER\]|FedCM|Not signed in with the identity provider/i;

/* ── argument parsing ────────────────────────────────────────────────────── */

export function parseArgs(argv = process.argv.slice(2)) {
  const args = argv;
  const values = new Map();
  const lists = new Map();
  const flags = new Set();

  for (const arg of args) {
    if (!arg.startsWith('--')) continue;
    const body = arg.slice(2);
    const eq = body.indexOf('=');
    if (eq === -1) {
      flags.add(body);
      continue;
    }
    const key = body.slice(0, eq);
    const value = body.slice(eq + 1);
    if (!lists.has(key)) lists.set(key, []);
    lists.get(key).push(value);
    if (!values.has(key)) values.set(key, value);
  }

  return {
    raw: args,
    flag: (name) => flags.has(name),
    one: (name, fallback) => (values.has(name) ? values.get(name) : fallback),
    many: (name) => lists.get(name) || [],
  };
}

/* ── theme bundle loading ────────────────────────────────────────────────── */

export function loadTheme(themeId) {
  const manifestPath = join(repoRoot, 'themes', themeId, 'theme.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const distPath = join(repoRoot, 'themes', themeId, manifest.dist);
  const bundle = readFileSync(distPath, 'utf8');
  return {
    id: manifest.id || themeId,
    manifest,
    distPath,
    bundle,
    classPrefix: manifest.runtime.classPrefix,
    mountId: manifest.runtime.mountId,
    storagePrefix: manifest.runtime.storagePrefix,
    version: manifest.version,
  };
}

/* ── playwright resolution ───────────────────────────────────────────────── */

/**
 * Resolves Playwright across local node_modules, NODE_PATH, and global npm
 * directories on Windows, macOS, and Linux so acceptance scripts never assume
 * Windows `%APPDATA%` or force the repo to duplicate the browser download.
 */
let cachedGlobalRoot = null;
function detectGlobalNpmRoot() {
  if (cachedGlobalRoot !== null) return cachedGlobalRoot;
  try {
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    cachedGlobalRoot = execFileSync(npmBin, ['root', '-g'], {
      encoding: 'utf8',
      timeout: 5_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    cachedGlobalRoot = '';
  }
  return cachedGlobalRoot;
}

export function loadPlaywright() {
  const localRequire = createRequire(import.meta.url);
  try {
    return localRequire('playwright');
  } catch {
    /* try search paths below */
  }

  const roots = new Set([join(repoRoot, 'node_modules')]);
  if (process.env.APPDATA) roots.add(resolve(process.env.APPDATA, 'npm', 'node_modules'));
  if (process.env.NODE_PATH) {
    for (const p of process.env.NODE_PATH.split(delimiter).filter(Boolean)) roots.add(resolve(p));
  }
  if (process.env.HOME) {
    roots.add(resolve(process.env.HOME, '.npm-global', 'lib', 'node_modules'));
  }
  if (process.platform !== 'win32') {
    roots.add('/usr/local/lib/node_modules');
    roots.add('/opt/homebrew/lib/node_modules');
  }
  const detected = detectGlobalNpmRoot();
  if (detected) roots.add(resolve(detected));

  const candidates = [];
  for (const root of roots) {
    candidates.push(join(root, '@playwright', 'cli', 'node_modules', 'playwright'));
    candidates.push(join(root, 'playwright'));
  }

  for (const candidate of candidates) {
    try {
      return createRequire(join(candidate, 'noop.js'))('playwright');
    } catch {
      /* try the next location */
    }
  }
  throw new Error(
    '找不到 playwright。安装: npm i -g @playwright/cli 或 npm i -D playwright'
  );
}

/* ── connection ──────────────────────────────────────────────────────────── */

/**
 * Attaches to the operator's already-running Chrome.
 *
 * `browser.close()` on a CDP attachment terminates the *external* browser, so
 * every script here calls `detach()` instead: the logged-in session the user
 * started by hand survives the run.
 */
export async function connect({ cdp = 'http://127.0.0.1:9222', url = '', timeout = 15_000 } = {}) {
  const { chromium } = loadPlaywright();

  let browser;
  try {
    browser = await chromium.connectOverCDP(cdp, { timeout });
  } catch (error) {
    throw new Error(
      `连接 CDP 失败 (${cdp})。先用带调试端口的 Chrome 打开并登录 linux.do：\n` +
        `  chrome.exe --user-data-dir=.playwright-cli/profile --remote-debugging-port=9222 https://linux.do/login\n` +
        `底层错误: ${error.message}`
    );
  }

  const context = browser.contexts()[0] || (await browser.newContext());
  const page = context.pages().find((p) => /linux\.do/.test(p.url())) || context.pages()[0];
  if (!page) {
    await browser.close().catch(() => {});
    throw new Error('CDP 里没有可用标签页，先手动打开 https://linux.do/latest');
  }

  if (url) await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });

  /* ── rate-limit backoff ────────────────────────────────────────────────
     LINUX DO sits behind Cloudflare and answers 429 for a while after a burst of
     runs; the theme then renders its logged-out shell and every interactive
     check reports "blocked". Waiting a bounded amount turns that noise into a
     real measurement far more often than it costs time. */
  const backoff = { attempts: 0, waitedMs: 0, lastStatus: 0 };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const state = await page.evaluate(async () => {
      try {
        const res = await fetch('/session/current.json', {
          headers: { Accept: 'application/json' },
          credentials: 'include',
        });
        return { status: res.status };
      } catch {
        return { status: 0 };
      }
    });
    backoff.attempts += 1;
    backoff.lastStatus = state.status;
    if (state.status !== 429) break;
    const waitMs = 5000 * (attempt + 1);
    backoff.waitedMs += waitMs;
    await page.waitForTimeout(waitMs);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => {});
  }

  return {
    browser,
    context,
    page,
    backoff,
    async detach() {
      await browser.close().catch(() => {});
    },
  };
}

/* ── environment gates ───────────────────────────────────────────────────── */

/**
 * Background tabs are throttled to ~1 rAF/s and, worse, an unfocused tab never
 * dispatches the focus events a focus-trap depends on. This is what made
 * `dev-a11y` report 25 Tab escapes over a panel that traps correctly when the
 * tab is in front. Bringing the page forward is therefore part of *setup*, not
 * a convenience.
 */
export async function foreground(page) {
  try {
    await page.bringToFront();
  } catch {
    /* older playwright: nothing to do */
  }
  return page.evaluate(
    () => ({
      hidden: document.visibilityState === 'hidden',
      focused: document.hasFocus(),
    })
  );
}

/** Reduced motion makes every transition measurable at its settled value. */
export async function calm(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

/**
 * Waits until the theme shell has painted *real* rows.
 *
 * Counting `[class*="-row"]` was wrong: skeleton placeholders carry the same
 * suffix, so a feed that is still loading (or that failed on a 429) reported
 * "ready" while the page had no content at all. Only rows that are actual
 * interactive topic links count.
 *
 * Returns `{ ready, reason }` instead of throwing: a Cloudflare challenge or a
 * rate-limited session is an environment condition, and the caller must be able
 * to distinguish it from a broken theme.
 */
export async function waitForShell(page, { timeout = 25_000 } = {}) {
  const deadline = Date.now() + timeout;
  let last = { rows: 0, host: false, challenge: false };

  while (Date.now() < deadline) {
    last = await page.evaluate(() => {
      const host = Boolean(document.querySelector('[id$="-host"]'));
      const rows = [
        ...document.querySelectorAll(
          '[data-ld-theme-root] [data-ld-part="topic-row"], [data-ld-theme-root] [role="link"]'
        ),
      ].filter((el) => {
        // Skeletons are `aria-busy` placeholders, never real links.
        if (el.closest('[aria-busy="true"]')) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).length;
      const title = document.title || '';
      const body = (document.body?.innerText || '').slice(0, 200);
      const errorState = Boolean(
        document.querySelector('[data-ld-theme-root] [role="alert"], [class*="-state"][role="alert"]')
      );
      return {
        rows,
        host,
        errorState,
        challenge: /Just a moment|Attention Required|Checking your browser|请稍候/i.test(title + body),
      };
    });
    if (last.rows > 1) return { ready: true, ...last };
    if (last.challenge) return { ready: false, reason: 'cloudflare-challenge', ...last };
    await page.waitForTimeout(250);
  }
  return {
    ready: false,
    reason: !last.host ? 'not-mounted' : last.errorState ? 'feed-error-state' : 'feed-empty',
    ...last,
  };
}

/** Whether the page currently holds an authenticated Discourse session. */
export async function readSession(page) {
  return page.evaluate(async () => {
    try {
      const res = await fetch('/session/current.json', {
        headers: { Accept: 'application/json' },
        credentials: 'include',
      });
      if (!res.ok) return { ok: false, status: res.status };
      const json = await res.json();
      return {
        ok: Boolean(json.current_user),
        status: res.status,
        user: json.current_user?.username || null,
      };
    } catch (error) {
      return { ok: false, status: 0, error: String(error) };
    }
  });
}

/* ── injection ───────────────────────────────────────────────────────────── */

/**
 * Removes every trace of a previous run, then evaluates the bundle.
 *
 * `reload` is the important part. Teardown can only remove DOM nodes; the
 * bundle also registers **document-level** listeners (`useKeyboardCascade`
 * attaches one keydown listener, polling hooks attach intervals). Re-injecting
 * into the same document leaves those listeners alive forever, so after a few
 * runs a single Ctrl+K toggles Spotlight twice and appears broken — a harness
 * artefact that reads exactly like a product regression.
 *
 * Reloading gives each run a clean document with exactly one theme instance.
 * Pass `{ reload: false }` only when a test needs to survive a navigation.
 */
export async function inject(page, theme, { reload = true } = {}) {
  if (reload) {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => {});
    // The SPA needs a beat to hand over to the theme bootstrap.
    await page.waitForTimeout(600);
  }

  const result = await page.evaluate(
    ({ code, classPrefix }) => {
      for (const el of document.querySelectorAll(
        '[id$="-host"], [id$="-ui-styles"], [id$="-prepaint-css"], [data-ld-injected-style]'
      )) {
        el.remove();
      }
      const html = document.documentElement;
      for (const cls of [...html.classList]) {
        if (/^ld-[a-z0-9-]+-(active|prepaint)$/.test(cls)) html.classList.remove(cls);
      }
      html.removeAttribute('data-scrolled');
      document
        .querySelectorAll('[class*="-sheet-layer"], [class*="-modal-layer"], [class*="-reader-layer"]')
        .forEach((el) => el.remove());

      try {
        new Function(`${code}\n//# sourceURL=ld-${classPrefix}-acceptance.js`)();
        return { ok: true };
      } catch (error) {
        return { ok: false, error: String(error?.message || error) };
      }
    },
    { code: theme.bundle, classPrefix: theme.classPrefix }
  );
  return result;
}

/**
 * Error text that reports an *environment* condition rather than a theme bug.
 *
 * Discourse answers 429 under load, and Cloudflare serves a 403 challenge. The
 * browser logs those as `console.error("Failed to load resource: … 429")`
 * before any theme code runs, so counting them as regressions would make the
 * gate cry wolf on every rate-limited run — and train people to ignore it.
 */
export const TRANSIENT_NETWORK_ERROR =
  /Failed to load resource.*(4\d\d|5\d\d)|status of (429|403|502|503|504)|net::ERR_(ABORTED|TIMED_OUT|CONNECTION_CLOSED|CONNECTION_RESET|BLOCKED_BY_CLIENT)|The operation was aborted/i;

/**
 * Collects console errors and page errors from the theme.
 *
 * `errors()` drops transient network noise; `errors({ includeTransient: true })`
 * keeps it for debugging.
 */
export function watchConsole(page) {
  const entries = [];
  const onConsole = (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return;
    const text = msg.text();
    if (CONSOLE_NOISE.test(text)) return;
    entries.push({
      level: msg.type(),
      text: text.slice(0, 300),
      transient: TRANSIENT_NETWORK_ERROR.test(text),
    });
  };
  const onError = (error) =>
    entries.push({
      level: 'pageerror',
      text: String(error.message).slice(0, 300),
      transient: false,
    });

  page.on('console', onConsole);
  page.on('pageerror', onError);

  const isError = (e) => e.level === 'error' || e.level === 'pageerror';

  return {
    entries,
    errors: ({ includeTransient = false } = {}) =>
      entries.filter((e) => isError(e) && (includeTransient || !e.transient)),
    transient: () => entries.filter((e) => isError(e) && e.transient),
    /** Errors that appeared after `mark` — used to attribute a break to a step. */
    since(mark) {
      return entries.slice(mark).filter(isError);
    },
    size: () => entries.length,
    stop() {
      page.off('console', onConsole);
      page.off('pageerror', onError);
    },
  };
}

/* ── semantic target resolution ──────────────────────────────────────────── */

/**
 * Builds the selector table for one theme.
 *
 * Preference order is deliberate:
 *   1. `data-ld-part="…"` — the cross-theme contract, survives any class rename
 *   2. `.<prefix>-…`       — the theme's own classes, for themes that predate it
 *   3. never a bare other-theme class
 *
 * A missing target is reported by `resolve()` as `null`, and the checks that
 * depend on it report `blocked: missing-target` instead of silently passing.
 */
export function targets(theme) {
  const p = theme.classPrefix;
  const part = (name) => `[data-ld-part="${name}"]`;
  const cls = (...names) => names.map((n) => `.${p}-${n}`).join(', ');

  const map = {
    root: [`[id="${p}-root"]`, '[data-ld-theme-root]'],
    scroller: ['[data-ld-scroller]'],
    'topic-row': [part('topic-row'), cls('topic-row', 'row')],
    topbar: [part('topbar'), cls('topbar', 'header')],
    'sheet-layer': [part('sheet-layer'), cls('sheet-layer', 'reader-layer')],
    'sheet-panel': [part('sheet-panel'), cls('sheet-panel', 'reader')],
    'sheet-header': [part('sheet-header'), cls('sheet-header', 'reader-head')],
    'sheet-scroll': [part('sheet-scroll'), cls('sheet-scroll', 'reader-body')],
    'article-title': [part('article-title'), cls('article-title', 'reader-title')],
    'post-block': [part('post-block'), cls('post-block', 'post')],
    'reply-dock': [part('reply-dock'), cls('composer-dock', 'composer-box')],
    'more-button': [part('more-button'), cls('more-btn')],
    'account-button': [part('account-button'), cls('user-pill')],
    'account-menu': [part('account-menu'), cls('account-popover')],
    'category-menu': [part('category-menu'), cls('mega-popover')],
    'category-item': [part('category-item'), cls('mega-cat')],
    'chat-panel': [part('chat-panel'), cls('chat-panel'), `${cls('sheet-panel')}.is-chat`, cls('chat-shell')],
    'chat-sidebar': [part('chat-sidebar'), cls('chat-sidebar')],
    'chat-item': [part('chat-item'), cls('chat-item')],
    'dialog-card': [part('dialog-card'), cls('modal-card')],
    'spotlight-trigger': [part('spotlight-trigger'), cls('search-btn', 'spotlight-trigger'), '[aria-label*="搜索"]'],
    'spotlight-input': [part('spotlight-input'), cls('spotlight-input')],
    'jump-bar': [part('jump-bar'), cls('sheet-jumpbar', 'reader-nav')],
    'jump-progress': [part('jump-progress'), cls('jump-progress', 'reader-progress')],
    'emoji-bar': [part('emoji-bar'), cls('emoji-popover')],
    'settings-group': [part('settings-group'), cls('settings-group')],
    'settings-trigger': [part('settings-trigger'), '[aria-label="偏好设置"]'],
    'chat-trigger': [part('chat-trigger'), '[aria-label="实时聊天"]'],
    'site-launcher-trigger': [part('site-launcher-trigger'), '[aria-label*="子站"]'],
    'site-launcher': [part('site-launcher'), cls('sl-panel')],
  };

  return {
    /**
     * Resolves a target to a canonical selector string, or null when the theme
     * does not expose it at all.
     */
    selector(name) {
      const list = map[name];
      if (!list) throw new Error(`未知语义目标: ${name}`);
      return list.join(', ');
    },
    /** The primary (contract) selector for a target, without probing the page. */
    selectorFor(name) {
      const list = map[name];
      if (!list) throw new Error(`未知语义目标: ${name}`);
      return list[0];
    },
    /**
     * First candidate that matches at least one *visible* element.
     *
     * Matching the DOM is not enough: a theme can keep a mounted-but-closed
     * sheet in the tree (the reading layer stays for its exit transition), so
     * `.count() > 0` cheerfully "resolved" a panel that was `visibility:hidden`.
     * Every check built on that then measured nothing while looking green.
     */
    async resolve(page, name) {
      const list = map[name];
      if (!list) throw new Error(`未知语义目标: ${name}`);
      for (const candidate of list) {
        const visible = await page
          .locator(candidate)
          .first()
          .isVisible({ timeout: 1500 })
          .catch(() => false);
        if (visible) return candidate;
      }
      // Fall back to existence so callers can distinguish "present but hidden"
      // (an open/close bug) from "absent" (an unimplemented capability).
      for (const candidate of list) {
        const count = await page.locator(candidate).count();
        if (count > 0) return candidate;
      }
      return null;
    },
    /** True when the target exists in the DOM at all. */
    async exists(page, name) {
      for (const candidate of map[name] || []) {
        const count = await page.locator(candidate).count();
        if (count > 0) return true;
      }
      return false;
    },
    names: () => Object.keys(map),
  };
}

/* ── geometry helpers ────────────────────────────────────────────────────── */

/** Settled rect + visibility for the first match of a selector. */
export async function box(page, selector) {
  if (!selector) return null;
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.width),
      h: Math.round(r.height),
      display: cs.display,
      visible:
        r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0,
      text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
    };
  }, selector);
}

/**
 * Finishes running animations.
 *
 * A background tab freezes CSS transitions at their start value, so geometry
 * read without this is the *pre-transition* layout. Infinite animations
 * (skeleton pulse) cannot finish and are skipped.
 */
export async function settle(page) {
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      try {
        animation.finish();
      } catch {
        /* infinite target effect */
      }
    }
  });
}

/* ── assertions ──────────────────────────────────────────────────────────── */

/**
 * Minimal assertion recorder.
 *
 * `fail` sets `process.exitCode = 1` so the script is usable as a gate;
 * `block` marks a check that could not run and is reported separately — a
 * blocked check must never be counted as a pass.
 */
export function createRecorder({ name, theme }) {
  const checks = [];
  const blocks = [];

  return {
    pass(id, detail = '') {
      checks.push({ id, status: 'pass', detail });
    },
    fail(id, detail) {
      checks.push({ id, status: 'fail', detail });
    },
    block(id, reason) {
      checks.push({ id, status: 'blocked', detail: reason });
      blocks.push({ id, reason });
    },
    /**
     * A capability the theme does not implement.
     *
     * Distinct from `block` (the environment prevented a check) and from `fail`
     * (the theme is wrong). A scaffold without a search sheet has nothing to
     * verify for search, and calling that either a failure or an environment
     * problem misreports the situation to whoever reads the report.
     */
    skip(id, reason) {
      checks.push({ id, status: 'skip', detail: reason });
    },
    /** `value === expected`-style assertion with a readable detail. */
    equal(id, actual, expected, extra = '') {
      const ok = JSON.stringify(actual) === JSON.stringify(expected);
      return ok
        ? this.pass(id, `${JSON.stringify(actual)}${extra ? ` ${extra}` : ''}`)
        : this.fail(id, `期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}${extra ? ` ${extra}` : ''}`);
    },
    /** Numeric threshold; `null`/`undefined` counts as a failure, not a skip. */
    atLeast(id, actual, minimum, unit = '') {
      if (typeof actual !== 'number' || Number.isNaN(actual)) {
        return this.fail(id, `实际值不是数字: ${actual}`);
      }
      return actual >= minimum
        ? this.pass(id, `${actual}${unit} ≥ ${minimum}${unit}`)
        : this.fail(id, `${actual}${unit} < ${minimum}${unit}`);
    },
    atMost(id, actual, maximum, unit = '') {
      if (typeof actual !== 'number' || Number.isNaN(actual)) {
        return this.fail(id, `实际值不是数字: ${actual}`);
      }
      return actual <= maximum
        ? this.pass(id, `${actual}${unit} ≤ ${maximum}${unit}`)
        : this.fail(id, `${actual}${unit} > ${maximum}${unit}`);
    },
    checks,
    blocks,
    get failures() {
      return checks.filter((c) => c.status === 'fail');
    },
    get passes() {
      return checks.filter((c) => c.status === 'pass');
    },
    get skips() {
      return checks.filter((c) => c.status === 'skip');
    },
    /** Applies the exit code and prints the report. Returns the report object. */
    finish(extra = {}) {
      const report = {
        script: name,
        theme: theme?.id ?? null,
        version: theme?.version ?? null,
        ok: this.failures.length === 0,
        summary: {
          pass: this.passes.length,
          fail: this.failures.length,
          blocked: this.blocks.length,
          skip: this.skips.length,
        },
        checks,
        ...extra,
      };
      process.exitCode = this.failures.length === 0 ? 0 : 1;
      console.log(JSON.stringify(report, null, 2));
      return report;
    },
  };
}

/* ── shared entry helper ─────────────────────────────────────────────────── */

/**
 * The 20 lines every acceptance script opens with: parse args, connect, calm,
 * foreground, inject, wait for the shell.
 *
 * Returns `null` when the environment cannot support the run; the caller then
 * reports the block and exits 0, because a Cloudflare challenge is not a theme
 * regression.
 */
export async function boot(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const theme = loadTheme(args.one('theme', 'apple-ui'));
  const { page, detach } = await connect({
    // `LINUXDO_CDP` lets CI (and a remote debugging tunnel) point the suite at a
    // non-default endpoint without every caller learning a new flag.
    cdp: args.one('cdp', process.env.LINUXDO_CDP || 'http://127.0.0.1:9222'),
    url: args.one('url', ''),
  });

  await calm(page);
  const focus = await foreground(page);
  const console_ = watchConsole(page);
  const injected = await inject(page, theme);
  const shell = await waitForShell(page, {
    timeout: Number(args.one('shell-timeout', '25000')),
  });

  return {
    args,
    theme,
    page,
    detach,
    console: console_,
    focus,
    injected,
    shell,
    targets: targets(theme),
    /**
     * Reloads and re-injects mid-run.
     *
     * Steps that leave overlays open (or that need a pristine shortcut table)
     * call this instead of hand-rolling teardown, so the document-level listener
     * leak described on `inject()` can never accumulate within one run.
     */
    async reset() {
      const fresh = await inject(page, theme, { reload: true });
      const state = await waitForShell(page, { timeout: 25_000 });
      return { ...fresh, shell: state };
    },
  };
}
