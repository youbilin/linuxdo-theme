#!/usr/bin/env node
/**
 * Accessibility + focus-contract acceptance for a built theme.
 *
 *   node scripts/dev-a11y.mjs --theme=apple-ui
 *   node scripts/dev-a11y.mjs --theme=apple-ui --json
 *
 * Exits non-zero when a check fails, so it can gate a release instead of just
 * printing a report.
 *
 * Why this file was rewritten
 * ---------------------------
 * The previous version hardcoded six `ld-`-prefixed selectors (`.ld-feed-subtitle`,
 * `.ld-topic-meta`, …). After the theme migrated its classes to `.<prefix>-…`
 * every sample missed, `contrastLight` / `contrastDark` came back as `[]`, and
 * the script exited 0 — a passing report over zero measurements. It also ran the
 * focus assertions without foregounding the tab, so 25 phantom Tab escapes were
 * reported for a panel that traps correctly.
 *
 * This version:
 *   · discovers contrast samples from the page (no hardcoded class list)
 *   · refuses to report a pass when it measured nothing
 *   · foregrounds the tab and verifies the trap actually engaged first
 *   · reports environment problems as `blocked`, not as theme failures
 */
import { boot, box, createRecorder, settle } from './lib/harness.mjs';

const ctx = await boot();
const { args, theme, page, detach, focus, shell, targets, console: logs } = ctx;
const rec = createRecorder({ name: 'dev-a11y', theme });

if (!shell.ready) {
  rec.block('shell', `页面未就绪: ${shell.reason}`);
  rec.finish({ environment: { shell, focus } });
  await detach();
  process.exit(process.exitCode ?? 0);
}

if (focus.hidden) rec.block('foreground', '标签页仍处于后台，焦点断言不可信');

/**
 * Rate limiting is an environment condition, not a theme defect.
 *
 * LINUX DO answers `/session/current.json` with 429 under load; the theme then
 * legitimately renders the logged-out shell (a sign-in button, an empty feed).
 * Without this gate the run would report "topic-row missing" and "primary button
 * contrast 3.65:1" — both true statements about a page that is not the product.
 */
const session = await page.evaluate(async () => {
  try {
    const res = await fetch('/session/current.json', {
      headers: { Accept: 'application/json' },
      credentials: 'include',
    });
    if (!res.ok) return { ok: false, status: res.status };
    const json = await res.json();
    return { ok: Boolean(json.current_user), status: res.status, user: json.current_user?.username || null };
  } catch (error) {
    return { ok: false, status: 0, error: String(error) };
  }
});

const degraded = !session.ok && (session.status === 429 || session.status === 403);
if (degraded) {
  rec.block(
    'session',
    `Discourse 返回 ${session.status}（限流/挑战），页面退化为未登录壳层，交互与对比度不可代表产品`
  );
}

/* ── 1. real contrast, discovered from the page ──────────────────────────── */

/**
 * One round trip: discover the elements and measure them.
 *
 * Kept as a single stringified function body so the page-side helpers close over
 * the live DOM instead of receiving detached nodes.
 */
function measureInPage() {
  /* eslint-disable no-undef */
  const root = document.querySelector('[data-ld-theme-root]');
  if (!root) return [];

  /**
   * Reject anything the theme does not own.
   *
   * `querySelectorAll` on `root` only guarantees the *results* are inside it,
   * but a candidate can still be a native Discourse node that happens to live
   * under the host (docks, the Ember outlet) or a node whose text comes from a
   * font icon. Those reported ratios like 1.22:1 for the theme's own brand text,
   * which is a measurement bug, not a design defect. Ownership is therefore
   * decided by `contains()`, and text without letters/digits (icon glyphs) is
   * skipped because it has no contrast requirement of its own.
   */
  const owns = (el) => root === el || root.contains(el);

  /**
   * Parses every colour syntax Blink can return.
   *
   * A regex over `[\d.]+` silently mis-reads modern syntax: for
   * `color(srgb 1 1 1 / 0.82)` (Chrome's computed form of `rgba(255,255,255,.82)`)
   * it returned `{r:1,g:1,b:1,a:1}` — an almost-black background — so dark text
   * over a near-white header was measured as 1.22:1. Handling `color()`,
   * `rgba()`, `hsl()` and hex keeps the probe honest on glass surfaces, which is
   * where a real theme spends its transparency.
   */
  const parse = (value) => {
    if (!value) return null;
    const v = value.trim();

    if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

    const hex = v.match(/^#([0-9a-f]{3,8})$/i);
    if (hex) {
      const h = hex[1];
      const expand = (s) => parseInt(s.length === 1 ? s + s : s, 16);
      if (h.length === 3 || h.length === 4) {
        return {
          r: expand(h[0]),
          g: expand(h[1]),
          b: expand(h[2]),
          a: h.length === 4 ? expand(h[3]) / 255 : 1,
        };
      }
      return {
        r: expand(h.slice(0, 2)),
        g: expand(h.slice(2, 4)),
        b: expand(h.slice(4, 6)),
        a: h.length === 8 ? expand(h.slice(6, 8)) / 255 : 1,
      };
    }

    // color(srgb r g b / a) — channel values are 0..1, not 0..255.
    const srgb = v.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\)$/i);
    if (srgb) {
      const alpha = srgb[4] === undefined
        ? 1
        : srgb[4].endsWith('%')
          ? parseFloat(srgb[4]) / 100
          : parseFloat(srgb[4]);
      return {
        r: parseFloat(srgb[1]) * 255,
        g: parseFloat(srgb[2]) * 255,
        b: parseFloat(srgb[3]) * 255,
        a: alpha,
      };
    }

    const nums = v.match(/[\d.]+%?/g);
    if (!nums) return null;
    const channel = (token, max) =>
      token.endsWith('%') ? (parseFloat(token) / 100) * max : parseFloat(token);
    const alphaOf = (token) =>
      token === undefined ? 1 : token.endsWith('%') ? parseFloat(token) / 100 : parseFloat(token);

    if (/^hsla?\(/i.test(v)) {
      const h = parseFloat(nums[0]) / 360;
      const s = channel(nums[1], 1);
      const l = channel(nums[2], 1);
      const a = alphaOf(nums[3]);
      const hue2rgb = (p, q, t) => {
        let x = t;
        if (x < 0) x += 1;
        if (x > 1) x -= 1;
        if (x < 1 / 6) return p + (q - p) * 6 * x;
        if (x < 1 / 2) return q;
        if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
        return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      return {
        r: hue2rgb(p, q, h + 1 / 3) * 255,
        g: hue2rgb(p, q, h) * 255,
        b: hue2rgb(p, q, h - 1 / 3) * 255,
        a,
      };
    }

    return {
      r: channel(nums[0], 255),
      g: channel(nums[1], 255),
      b: channel(nums[2], 255),
      a: alphaOf(nums[3]),
    };
  };
  const lum = (c) => {
    const f = (v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const blend = (layers, base) => {
    let out = base;
    for (const layer of layers) {
      const c = parse(layer);
      if (!c) continue;
      out = {
        r: c.r * c.a + out.r * (1 - c.a),
        g: c.g * c.a + out.g * (1 - c.a),
        b: c.b * c.a + out.b * (1 - c.a),
        a: 1,
      };
    }
    return out;
  };
  const ratio = (a, b) => {
    const la = lum(a);
    const lb = lum(b);
    return Math.round(((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)) * 100) / 100;
  };

  const out = [];
  const seen = new Set();
  const candidates = root.querySelectorAll('span, div, p, li, a, button, small, time, h1, h2, h3');

  for (const el of candidates) {
    if (out.length >= 160) break;
    if (!owns(el)) continue;

    const own = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join(' ')
      .trim();
    if (!own || own.length > 120) continue;
    // Icon glyphs (☾, ⚙, →) carry no reading requirement.
    if (!/[\p{L}\p{N}]/u.test(own)) continue;

    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    if (rect.bottom < 0 || rect.top > innerHeight) continue;

    const size = parseFloat(cs.fontSize);
    if (!size) continue;
    const key = `${el.className}|${size}|${cs.color}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // Walk up to the first opaque layer that is still inside the theme root;
    // beyond that the background belongs to the page, not the theme.
    const chain = [];
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let node = el; node; node = node.parentElement) {
      const bgValue = getComputedStyle(node).backgroundColor;
      const parsed = parse(bgValue);
      if (parsed && parsed.a > 0) {
        if (parsed.a === 1) {
          base = parsed;
          break;
        }
        chain.unshift(bgValue);
      }
      if (node === root) break;
    }
    const bg = blend(chain, base);
    const fg = parse(cs.color);

    out.push({
      label: own.replace(/\s+/g, ' ').slice(0, 28),
      cls: el.className?.toString().slice(0, 44) || el.tagName.toLowerCase(),
      size,
      large: size >= 18.66 || (size >= 14 && Number(cs.fontWeight) >= 700),
      fg: cs.color,
      bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
      ratio: fg ? ratio(fg, bg) : null,
    });
  }
  return out;
  /* eslint-enable no-undef */
}

/** Samples one theme mode; re-resolves custom properties before measuring. */
async function measureMode(mode) {
  await page.evaluate(({ prefix, mode }) => {
    document.getElementById(`${prefix}-root`)?.setAttribute('data-theme', mode);
    document.documentElement.setAttribute('data-ld-theme', mode);
  }, { prefix: theme.classPrefix, mode });
  // Two rAFs, not a fixed sleep: custom properties re-resolve on the next style
  // recalc, and sampling before that recalc returns the *previous* mode's
  // composited values — which is how a correct dark theme measured 1.21:1.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  await page.waitForTimeout(120);
  return page.evaluate(measureInPage);
}

const contrast = {};
for (const mode of ['light', 'dark']) {
  const samples = await measureMode(mode);
  contrast[mode] = samples;

  if (samples.length === 0) {
    // The regression this rewrite exists to catch: an empty sample set is a
    // harness failure, never a pass.
    rec.fail(`contrast:${mode}:sampled`, '没有发现可测量的文本节点（探针失效或主题未渲染）');
    continue;
  }
  rec.pass(`contrast:${mode}:sampled`, `${samples.length} 个文本节点`);

  const withRatio = samples.filter((s) => typeof s.ratio === 'number');
  const failures = withRatio.filter((s) => s.ratio < (s.large ? 3 : 4.5));
  rec.equal(`contrast:${mode}:measured`, withRatio.length > 0, true, `(${withRatio.length} 个可测)`);

  if (degraded) {
    // The degraded shell is Discourse's fallback, not the theme's design.
    rec.block(`contrast:${mode}:AA`, `会话降级 (${session.status})，当前壳层不代表产品配色`);
    continue;
  }

  if (failures.length === 0) {
    const lowest = withRatio.reduce((min, s) => (s.ratio < min.ratio ? s : min), withRatio[0]);
    rec.pass(
      `contrast:${mode}:AA`,
      `全部达标，最低 ${lowest?.ratio ?? 'n/a'}:1 (${lowest?.cls ?? ''})`
    );
  } else {
    const worst = failures
      .sort((a, b) => a.ratio - b.ratio)
      .slice(0, 5)
      .map((s) => `${s.ratio}:1 ${s.size}px "${s.label}" (${s.cls})`)
      .join('; ');
    rec.fail(`contrast:${mode}:AA`, `${failures.length} 处低于 AA: ${worst}`);
  }
}
await measureMode('light');

/* ── 2. focus contract inside the reading sheet ──────────────────────────── */

const rowSelector = await targets.resolve(page, 'topic-row');
const layerSelector = (await targets.exists(page, 'sheet-layer'))
  ? targets.selectorFor('sheet-layer')
  : null;

if (!rowSelector) {
  rec.fail('focus:open', '主题没有暴露 topic-row 语义目标');
} else if (degraded) {
  rec.block('focus:open', `会话降级 (${session.status})，没有可点击的话题行`);
} else {
  // Open first, then ask whether a reader appeared.
  //
  // Themes differ here: apple-ui keeps the sheet mounted and merely
  // `visibility:hidden`, the scaffold renders it only while a topic is open. A
  // pre-open look-up therefore cannot tell "not exposed" from "not open yet", and
  // used to fail the scaffold for a correct implementation.
  //
  // Click the first row that is actually on screen: `[1]` can be a pinned row
  // scrolled out of view, and clicking it opens nothing.
  await page.evaluate((sel) => {
    const rows = [...document.querySelectorAll(sel)];
    const target =
      rows.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
      }) || rows[0];
    target?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }, rowSelector);
  await page.waitForTimeout(1600);
  await settle(page);

  // Re-resolve now that the layer is open: the selector that matched while the
  // sheet was closed may point at a hidden node.
  const openPanelSelector =
    (await targets.resolve(page, 'sheet-panel')) || targets.selectorFor('sheet-panel');
  const panelInDom = await targets.exists(page, 'sheet-panel');
  if (!panelInDom) rec.fail('focus:panel', '点击行后没有出现阅读浮层节点');

  const opened = await page.evaluate((sel) => {
    const panel = document.querySelector(sel);
    if (!panel) return null;
    const layer = panel.closest('[class*="sheet-layer"], [class*="reader-layer"]');
    const cs = getComputedStyle(panel);
    return {
      present: true,
      visible: cs.visibility !== 'hidden' && panel.getBoundingClientRect().width > 0,
      layerOpen: layer ? /is-open/.test(layer.className) : true,
    };
  }, openPanelSelector);

  if (!opened?.visible) {
    rec.fail('focus:open', `阅读浮层没有打开 (panel=${openPanelSelector})`);
  } else {
    rec.pass('focus:open', '阅读浮层已打开');

    const afterOpen = await page.evaluate((sel) => {
      const panel = document.querySelector(sel);
      const active = document.activeElement;
      return {
        tag: active?.tagName || null,
        inside: Boolean(panel && active && panel.contains(active)),
      };
    }, openPanelSelector);

    if (afterOpen.inside) rec.pass('focus:enter', `焦点位于浮层内 (${afterOpen.tag})`);
    else rec.fail('focus:enter', `打开后焦点在 ${afterOpen.tag}，未进入浮层`);

    // Tab around the full cycle: the trap must hold on both directions.
    let escapes = 0;
    for (let i = 0; i < 25; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(
        (sel) => Boolean(document.querySelector(sel)?.contains(document.activeElement)),
        openPanelSelector
      );
      if (!inside) escapes += 1;
    }
    await page.keyboard.press('Shift+Tab');
    const shiftInside = await page.evaluate(
      (sel) => Boolean(document.querySelector(sel)?.contains(document.activeElement)),
      openPanelSelector
    );

    if (escapes === 0 && shiftInside) rec.pass('focus:trap', 'Tab / Shift+Tab 均未逃逸');
    else rec.fail('focus:trap', `Tab 逃逸 ${escapes}/25 次，Shift+Tab ${shiftInside ? '正常' : '逃逸'}`);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);

    const afterClose = await page.evaluate(
      ({ rowSel, layerSel }) => {
        const layer = layerSel ? document.querySelector(layerSel) : null;
        const active = document.activeElement;
        return {
          bodyFocused: active === document.body,
          onRow: Boolean(active?.closest?.(rowSel)),
          layerOpen: layer ? /\bis-open\b/.test(layer.className) : null,
          tag: active?.tagName || null,
        };
      },
      { rowSel: rowSelector, layerSel: layerSelector }
    );

    if (afterClose.layerOpen === false) rec.pass('sheet:close', 'Esc 已关闭浮层');
    else if (afterClose.layerOpen === null) rec.pass('sheet:close', '浮层已从 DOM 移除');
    else rec.fail('sheet:close', 'Esc 之后浮层仍处于打开状态');

    // Falling back to <body> is the documented failure mode useFocusTrap avoids.
    if (afterClose.bodyFocused) rec.fail('focus:restore', '关闭后焦点退回 <body>，下次 Tab 会从页首开始');
    else rec.pass('focus:restore', `焦点已归位 (${afterClose.tag}${afterClose.onRow ? ' · 行内' : ''})`);
  }
}

/* ── 3. dialogs are named ────────────────────────────────────────────────── */

/**
 * Opens every dialog trigger the theme exposes and reads its accessible name.
 *
 * A dialog without a name announces only "dialog" to a screen reader, so this
 * is a hard requirement rather than a nicety.
 */
const dialogProbe = async (triggerName, closeKey = 'Escape') => {
  const selector = await targets.resolve(page, triggerName);
  if (!selector) return null;

  await page.locator(selector).first().click({ timeout: 5000 }).catch(async () => {
    await page.evaluate((sel) => {
      document.querySelector(sel)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, selector);
  });
  await page.waitForTimeout(800);
  await settle(page);

  const info = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(
      (el) => el.getBoundingClientRect().width > 0
    );
    return dialogs.map((el) => ({
      label:
        el.getAttribute('aria-label') ||
        el.getAttribute('aria-labelledby') ||
        null,
      modal: el.getAttribute('aria-modal'),
      cls: el.className?.toString().slice(0, 40),
    }));
  });

  await page.keyboard.press(closeKey);
  await page.waitForTimeout(500);
  return info;
};

for (const [name, trigger] of [
  ['settings', 'settings-trigger'],
  ['spotlight', 'spotlight-input'],
]) {
  if (degraded) {
    rec.block(`dialog:${name}`, `会话降级 (${session.status})，顶部操作区不完整`);
    continue;
  }
  if (trigger === 'spotlight-input') {
    // Spotlight opens on the keyboard shortcut, not a click target.
    await page.keyboard.press('Control+K');
    await page.waitForTimeout(800);
    await settle(page);
  }
  const dialogs = trigger === 'spotlight-input' ? null : await dialogProbe(trigger, 'Escape');
  if (trigger === 'spotlight-input') {
    const info = await page.evaluate(() =>
      [...document.querySelectorAll('[role="dialog"]')]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => ({
          label: el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || null,
          modal: el.getAttribute('aria-modal'),
          cls: el.className?.toString().slice(0, 40),
        }))
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    if (info.length === 0) {
      /**
       * Distinguish "not implemented" from "broken".
       *
       * The scaffold deliberately does not ship a search sheet, and its ⌘K
       * handler only pushes a toast. Reported as `blocked` that reads like a
       * failure the theme owner must chase; reported as `skip` it states the
       * truth: this capability is absent, so there is no accessible name to
       * judge. A theme that *does* render a spotlight is still checked.
       */
      const spotlightCapable = await targets.exists(page, 'spotlight-trigger').catch(() => false);
      if (!spotlightCapable) rec.skip(`dialog:${name}`, '主题未实现搜索浮层');
      else rec.fail(`dialog:${name}`, '主题有搜索入口但 ⌘K 未打开搜索浮层');
    } else if (info.every((d) => d.label)) {
      rec.pass(`dialog:${name}`, `可访问名: ${info.map((d) => d.label).join(', ')}`);
    } else {
      rec.fail(`dialog:${name}`, `弹层缺少可访问名: ${JSON.stringify(info)}`);
    }
    continue;
  }

  if (!dialogs) rec.block(`dialog:${name}`, '主题没有暴露该触发点');
  else if (dialogs.length === 0) rec.block(`dialog:${name}`, '未能打开该弹层');
  else if (dialogs.every((d) => d.label)) rec.pass(`dialog:${name}`, `可访问名: ${dialogs.map((d) => d.label).join(', ')}`);
  else rec.fail(`dialog:${name}`, `弹层缺少可访问名: ${JSON.stringify(dialogs)}`);
}

/* ── 4. keyboard reachability & naming ───────────────────────────────────── */

const reach = await page.evaluate(() => {
  const root = document.querySelector('[data-ld-theme-root]');
  if (!root) return null;
  const interactive = [...root.querySelectorAll('button, a[href], [role="link"]')].filter(
    (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    }
  );
  return {
    total: interactive.length,
    unreachable: interactive
      .filter((el) => el.tabIndex < 0 && !el.hasAttribute('disabled'))
      .slice(0, 8)
      .map((el) => ({
        cls: el.className?.toString().slice(0, 36),
        text: (el.textContent || '').trim().slice(0, 18),
      })),
    unnamed: interactive
      .filter(
        (el) =>
          el.tagName === 'BUTTON' &&
          !(el.textContent || '').trim() &&
          !el.getAttribute('aria-label') &&
          !el.getAttribute('title')
      )
      .slice(0, 8)
      .map((el) => el.className?.toString().slice(0, 36)),
  };
});

if (!reach) rec.block('keyboard', '找不到主题根节点');
else {
  rec.atLeast('keyboard:interactive', reach.total, 1, ' 个可交互元素');
  if (reach.unreachable.length === 0) rec.pass('keyboard:reachable', '全部可交互元素可 Tab 到达');
  else rec.fail('keyboard:reachable', `不可达: ${JSON.stringify(reach.unreachable)}`);
  if (reach.unnamed.length === 0) rec.pass('a11y:button-names', '图标按钮均有可访问名');
  else rec.fail('a11y:button-names', `无名称图标按钮: ${JSON.stringify(reach.unnamed)}`);
}

/* ── 5. touch target size on wide screens ────────────────────────────────── */

const tiny = await page.evaluate(() => {
  const root = document.querySelector('[data-ld-theme-root]');
  if (!root) return [];
  return [...root.querySelectorAll('button, a[href], [role="link"]')]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && r.height > 0 && (r.height < 24 || r.width < 24))
    .slice(0, 10)
    .map(({ el, r }) => ({
      cls: el.className?.toString().slice(0, 40),
      w: Math.round(r.width),
      h: Math.round(r.height),
      text: (el.textContent || '').trim().slice(0, 16),
    }));
});

// Reported as information: Apple HIG's 44px is a goal, and inline text links
// legitimately stay smaller. Failing the gate on it would train people to
// ignore the report.
if (tiny.length > 0) {
  rec.checks.push({
    id: 'touch-targets',
    status: 'info',
    detail: `${tiny.length} 个目标小于 24px: ${JSON.stringify(tiny.slice(0, 4))}`,
  });
}

/* ── report ──────────────────────────────────────────────────────────────── */

const consoleErrors = logs.errors();
const transient = logs.transient();
if (consoleErrors.length === 0) {
  rec.pass(
    'console:clean',
    transient.length === 0
      ? '无页面错误'
      : `无主题错误（忽略 ${transient.length} 条限流/网络瞬时错误）`
  );
} else {
  rec.fail(`console:clean`, `${consoleErrors.length} 个错误: ${JSON.stringify(consoleErrors.slice(0, 3))}`);
}

rec.finish({
  environment: { shell, focus, viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight })) },
  contrast: {
    light: contrast.light?.slice(0, 30),
    dark: contrast.dark?.slice(0, 30),
  },
  geometry: await box(page, targetSafe()),
});

function targetSafe() {
  return `[data-ld-theme-root], #${theme.classPrefix}-root`;
}

await detach();
