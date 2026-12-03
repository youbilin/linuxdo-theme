#!/usr/bin/env node
/**
 * Interaction acceptance for a built theme.
 *
 *   node scripts/dev-smoke.mjs --theme=apple-ui
 *   node scripts/dev-smoke.mjs --theme=apple-ui --url=https://linux.do/latest --keep
 *   node scripts/dev-smoke.mjs --theme=apple-ui --strict-optional
 *
 * Drives the shell the way a user does — open a topic, page through sheets,
 * toggle dark mode, shrink to phone width — and turns each observation into a
 * pass/fail/blocked verdict with a non-zero exit code on failure.
 *
 * Why this file was rewritten
 * ---------------------------
 * Login was gated on the hardcoded `.ld-user-pill`, but the theme renders
 * `.ld-apple-user-pill`. Every run therefore reported `loggedIn: false` and
 * silently *skipped* the account menu and the whole chat sheet on a browser that
 * was in fact signed in — the most complex layer in the product was never
 * exercised, and the run still looked green. Changeability was announced as
 * coverage.
 *
 * This version resolves targets through `data-ld-part` + the theme's own prefix,
 * asks Discourse for the real session, and separates three outcomes:
 *   · fail    — the theme is wrong
 *   · blocked — the environment cannot answer (429, challenge, sheet missing)
 *   · skip    — an optional capability the theme legitimately omits
 */
import { boot, box, createRecorder, settle } from './lib/harness.mjs';

const ctx = await boot();
const { args, theme, page, detach, focus, shell, targets, console: logs } = ctx;
const rec = createRecorder({ name: 'dev-smoke', theme });
const strictOptional = args.flag('strict-optional');

if (!shell.ready) {
  rec.block('shell', `页面未就绪: ${shell.reason}（host=${shell.host}, rows=${shell.rows}）`);
  rec.finish({ environment: { shell, focus } });
  await detach();
  process.exit(process.exitCode ?? 0);
}
rec.pass('shell:mounted', `${shell.rows} 行已渲染`);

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

/**
 * Whether the *rendered shell* exposes a signed-in affordance.
 *
 * The session is the authority on login state; this is the cross-check that the
 * theme actually reflected it. Reporting both makes the old bug (session ok,
 * header rendered logged-out) visible instead of silent.
 */
const accountSelector = await targets.resolve(page, 'account-button');
const accountVisible = accountSelector ? (await box(page, accountSelector))?.visible === true : false;

if (session.ok) {
  if (accountVisible) rec.pass('session:reflected', `已登录 @${session.user}，顶栏显示账号按钮`);
  else rec.fail('session:reflected', `会话有效 (@${session.user}) 但顶栏没有账号入口`);
} else {
  rec.block('session', `未登录或限流 (status=${session.status})：账号菜单与聊天面板无法验收`);
}

const loggedIn = session.ok && accountVisible;

/* ── helpers ─────────────────────────────────────────────────────────────── */

async function step(name, fn) {
  const mark = logs.size();
  try {
    await fn();
    await page.waitForTimeout(600);
    await settle(page);
    const newErrors = logs.since(mark).filter((e) => !e.transient);
    if (newErrors.length > 0) {
      rec.fail(name, `步骤产生了控制台错误: ${JSON.stringify(newErrors.slice(0, 2))}`);
      return false;
    }
    return true;
  } catch (error) {
    rec.fail(name, String(error?.message || error));
    return false;
  }
}

/** Clicks through the DOM; transitions and overlays defeat actionability waits. */
async function tap(selector, index = 0) {
  await page.evaluate(
    ({ sel, idx }) => {
      document.querySelectorAll(sel)[idx]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    },
    { sel: selector, idx: index }
  );
  await page.waitForTimeout(500);
}

async function visible(name) {
  const selector = await targets.resolve(page, name);
  if (!selector) return { selector: null, box: null };
  return { selector, box: await box(page, selector) };
}

/* ── 1. feed ─────────────────────────────────────────────────────────────── */

const feed = await visible('topic-row');
if (!feed.selector) {
  rec.fail('feed:rows', '主题没有渲染任何话题行');
} else {
  const count = await page.locator(feed.selector).count();
  rec.atLeast('feed:rows', count, 3, ' 行');
  rec.equal('feed:first-visible', feed.box?.visible === true, true);
  if (feed.box && feed.box.h > 200) rec.fail('feed:row-height', `单行高度 ${feed.box.h}px 异常`);
}

const topbar = await visible('topbar');
if (!topbar.selector) rec.fail('topbar:present', '缺少顶栏语义目标');
else {
  rec.pass('topbar:present', `${topbar.box?.w}×${topbar.box?.h}`);
  rec.equal('topbar:at-top', topbar.box?.y, 0, `(y=${topbar.box?.y})`);
}

/* ── 2. reading sheet ────────────────────────────────────────────────────── */

if (feed.selector) {
  const panelBefore = await visible('sheet-panel');
  await step('sheet:open', () => tap(feed.selector, 1));

  // Wait for the topic JSON response to paint before asserting title & posts:
  // pinned mega-topics can take >1.5s to return from Discourse on cold loads.
  const postWaitDeadline = Date.now() + 6_000;
  while (Date.now() < postWaitDeadline) {
    const ready = await visible('post-block');
    if (ready.selector && (await page.locator(ready.selector).count()) > 0) break;
    await page.waitForTimeout(250);
  }

  const panel = await visible('sheet-panel');
  if (!panel.box || !panel.box.visible) {
    rec.fail('sheet:open', '点击话题行后阅读浮层没有出现');
  } else {
    rec.pass('sheet:open', `${panel.box.w}×${panel.box.h}`);

    const title = await visible('article-title');
    rec.equal('sheet:title', Boolean(title.box?.text), true, title.box?.text ? `"${title.box.text}"` : '');

    const posts = await visible('post-block');
    const postCount = posts.selector ? await page.locator(posts.selector).count() : 0;
    rec.atLeast('sheet:posts', postCount, 1, ' 楼');

    const dock = await visible('reply-dock');
    if (dock.selector) {
      rec.equal('sheet:reply-dock-visible', dock.box?.visible === true, true);
      if (panel.box && dock.box && dock.box.y + dock.box.h > panel.box.y + panel.box.h + 4) {
        rec.fail('sheet:reply-dock-inside', `回复框越出浮层 (dock.b=${dock.box.y + dock.box.h}, panel.b=${panel.box.y + panel.box.h})`);
      } else rec.pass('sheet:reply-dock-inside', '回复框位于浮层内');
    } else if (strictOptional) {
      rec.fail('sheet:reply-dock', '主题未暴露 reply-dock（--strict-optional）');
    } else {
      rec.skip('sheet:reply-dock', '主题未实现回复框（模板壳层默认省略）');
    }

    const overflow = await page.evaluate(
      (sel) => {
        const el = document.querySelector(sel);
        return el ? el.scrollWidth > el.clientWidth + 2 : false;
      },
      await targets.resolve(page, 'sheet-scroll')
    );
    rec.equal('sheet:no-h-overflow', overflow, false);

    await step('sheet:close', () => page.keyboard.press('Escape'));
    const panelAfter = await page.evaluate(() => {
      const open = document.querySelector('[class*="sheet-layer"].is-open, [class*="reader-layer"].is-open');
      const panelEl = document.querySelector('[data-ld-part="sheet-panel"], [class*="sheet-panel"], [class$="-reader"]');
      const visiblePanel = panelEl
        ? getComputedStyle(panelEl).visibility !== 'hidden' && panelEl.getBoundingClientRect().width > 0
        : false;
      return { openLayer: Boolean(open), panelGone: !panelEl || !visiblePanel };
    });
    rec.equal(
      'sheet:closed',
      panelAfter.openLayer === false && panelAfter.panelGone,
      true,
      `(openLayer=${panelAfter.openLayer}, panelGone=${panelAfter.panelGone})`
    );
    void panelBefore;
  }
}

/* ── 3. optional chrome: menus, spotlight, settings ──────────────────────── */

const optional = [];

async function optionalStep(id, run, check) {
  const selector = await targets.resolve(page, id === 'category-menu' ? 'more-button' : id);
  if (!selector) {
    optional.push({ id, reason: 'trigger-not-exposed' });
    if (strictOptional) rec.fail(id, '主题没有暴露该能力的触发点（--strict-optional）');
    return;
  }
  const ok = await run();
  if (!ok) return;
  const result = await check();
  if (result) rec.pass(id, result);
  else rec.fail(id, '触发后没有出现预期面板');
}

await optionalStep(
  'category-menu',
  async () => {
    const trigger = await targets.resolve(page, 'more-button');
    return step('menu:open', () => tap(trigger));
  },
  async () => {
    const menu = await visible('category-menu');
    if (!menu.box?.visible) return null;
    const items = await visible('category-item');
    const count = items.selector ? await page.locator(items.selector).count() : 0;
    await page.keyboard.press('Escape');
    return `${menu.box.w}×${menu.box.h}，${count} 个版块`;
  }
);

const settingsTrigger = await targets.resolve(page, 'settings-trigger');
if (settingsTrigger) {
  const ok = await step('settings:open', () => tap(settingsTrigger));
  if (ok) {
    const card = await visible('dialog-card');
    if (card.box?.visible) {
      const groups = await visible('settings-group');
      const count = groups.selector ? await page.locator(groups.selector).count() : 0;
      rec.atLeast('settings:open', count, 1, ' 组设置');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    } else rec.fail('settings:open', '偏好设置弹层没有出现');
  }
}

const sitesTrigger = await targets.resolve(page, 'site-launcher-trigger');
if (sitesTrigger) {
  const ok = await step('sites:open', () => tap(sitesTrigger));
  if (ok) {
    const panel = await visible('site-launcher');
    if (panel.box?.visible) {
      const linksCount = await page.evaluate(
        (sel) => document.querySelector(sel)?.querySelectorAll('a[href]').length ?? 0,
        panel.selector
      );
      rec.atLeast('sites:open', linksCount, 10, ' 个子站入口');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    } else rec.fail('sites:open', '子站导航面板没有出现');
  }
} else if (strictOptional) {
  rec.fail('sites:open', '主题未暴露子站入口（--strict-optional）');
} else {
  rec.skip('sites:open', '主题未启用子站导航');
}

/**
 * Spotlight needs a pristine document.
 *
 * The shell binds one document-level keydown listener per mount. Earlier steps
 * open and close overlays, and a stale listener left behind by a re-injection
 * makes ⌘K toggle twice — which reads as "shortcut broken". Reloading first
 * gives this check exactly one live listener, so a failure here is a real one.
 */
const reset = await ctx.reset();
if (!reset.shell.ready) {
  rec.block('spotlight:open', `重置后页面未就绪: ${reset.shell.reason}`);
} else {
  const hasSpotlightTrigger = await targets.exists(page, 'spotlight-trigger');
  await step('spotlight:open', () => page.keyboard.press('Control+K'));
  const spotlight = await visible('spotlight-input');
  if (spotlight.box?.visible) {
    rec.pass('spotlight:open', '⌘K 唤出搜索');

    // A real query, typed as a user would: the previous suite only opened the
    // panel and never proved it returned anything.
    await page.locator(spotlight.selector).first().fill('linux', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const results = await page.evaluate(() => {
      const card = document.querySelector('[data-ld-part="dialog-card"], [class*="modal-card"]');
      if (!card) return null;
      return {
        items: card.querySelectorAll('[role="option"], [role="link"], li, button').length,
        text: (card.textContent || '').trim().slice(0, 60),
      };
    });
    if (results === null) rec.block('spotlight:query', '搜索面板已关闭，无法验证结果');
    else if (results.items > 0) rec.pass('spotlight:query', `输入后出现 ${results.items} 个可交互结果`);
    else rec.fail('spotlight:query', `输入后没有结果 (${results.text})`);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  } else if (!hasSpotlightTrigger && !strictOptional) {
    rec.skip('spotlight:open', '主题未实现搜索浮层（模板壳层默认省略）');
  } else {
    rec.fail('spotlight:open', '⌘K 没有唤出搜索面板');
  }
  void reset;
}

/* ── 4. chat (needs a real session) ──────────────────────────────────────── */

if (!loggedIn) {
  rec.block('chat:open', '未登录/限流，聊天面板依赖真实会话');
} else {
  const trigger = await targets.resolve(page, 'chat-trigger');
  if (!trigger) {
    if (strictOptional) rec.fail('chat:open', '主题没有暴露聊天入口（--strict-optional）');
    else rec.skip('chat:open', '该主题未实现聊天能力');
  } else {
    const ok = await step('chat:open', () => tap(trigger));
    if (ok) {
      const panel = await visible('chat-panel');
      if (!panel.box?.visible) {
        rec.fail('chat:open', '点击聊天后没有出现面板');
      } else {
        rec.pass('chat:open', `${panel.box.w}×${panel.box.h}`);
        const sidebar = await visible('chat-sidebar');
        if (sidebar.box) rec.equal('chat:sidebar', sidebar.box.visible, true);

        // Channels load asynchronously; poll instead of sampling once.
        let items = 0;
        for (let i = 0; i < 12; i += 1) {
          const item = await visible('chat-item');
          items = item.selector ? await page.locator(item.selector).count() : 0;
          if (items > 0) break;
          await page.waitForTimeout(400);
        }
        if (items > 0) rec.atLeast('chat:channels', items, 1, ' 个会话/频道');
        else rec.block('chat:channels', '聊天面板打开但没有会话数据（新账号或接口限流）');

        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        const closed = await page.evaluate(
          () => !document.querySelector('[class*="is-chat"][class*="sheet-panel"], [data-ld-part="chat-panel"]')
        );
        if (closed) rec.pass('chat:close', 'Esc 关闭聊天面板');
      }
    }
  }
}

/* ── 5. theme mode ───────────────────────────────────────────────────────── */

await step('theme:dark', async () => {
  await page.evaluate((prefix) => {
    document.getElementById(`${prefix}-root`)?.setAttribute('data-theme', 'dark');
    document.documentElement.setAttribute('data-ld-theme', 'dark');
  }, theme.classPrefix);
});
const dark = await page.evaluate((prefix) => ({
  root: document.getElementById(`${prefix}-root`)?.getAttribute('data-theme'),
  html: document.documentElement.getAttribute('data-ld-theme'),
  bg: getComputedStyle(document.getElementById(`${prefix}-root`) || document.body).backgroundColor,
}), theme.classPrefix);
rec.equal('theme:dark-applied', [dark.root, dark.html], ['dark', 'dark'], `(bg=${dark.bg})`);

// A dark canvas must actually be dark; a token typo leaving #f5f5f7 here would
// pass every structural check while looking broken.
const rgb = (dark.bg.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
if (rgb.length === 3) {
  const mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
  rec.atMost('theme:dark-canvas', Math.round(mean), 80, ' (均值亮度)');
}

await step('theme:light', async () => {
  await page.evaluate((prefix) => {
    document.getElementById(`${prefix}-root`)?.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-ld-theme', 'light');
  }, theme.classPrefix);
});

/* ── 6. responsive ───────────────────────────────────────────────────────── */

const phone = { width: 390, height: 844 };
await step('viewport:phone', () => page.setViewportSize(phone));

const phoneLayout = await page.evaluate(() => ({
  overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
  docWidth: document.documentElement.scrollWidth,
  inner: window.innerWidth,
}));
rec.equal('viewport:no-overflow', phoneLayout.overflowX, false, `(${phoneLayout.docWidth} vs ${phoneLayout.inner})`);

const phoneTopbar = await visible('topbar');
if (phoneTopbar.box) {
  rec.equal('viewport:topbar-fits', phoneTopbar.box.w <= phone.width + 1, true, `(${phoneTopbar.box.w}px)`);
}

if (feed.selector) {
  await step('viewport:phone-sheet', () => tap(feed.selector, 1));
  const phonePanel = await visible('sheet-panel');
  if (!phonePanel.box?.visible) {
    rec.fail('viewport:phone-sheet', '手机宽度下阅读浮层没有打开');
  } else {
    // A floating sheet that still leaves desktop margins on a 390px screen is a
    // layout bug, not a style choice.
    const fits = phonePanel.box.w <= phone.width + 1 && phonePanel.box.x >= -1;
    rec.equal('viewport:phone-sheet-fits', fits, true, `(${phonePanel.box.w}px @x=${phonePanel.box.x})`);
    await page.keyboard.press('Escape');
  }
}

if (!args.flag('keep')) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.keyboard.press('Escape');
}

/* ── 7. console ──────────────────────────────────────────────────────────── */

const errors = logs.errors();
if (errors.length === 0) rec.pass('console:clean', `无主题错误（瞬时网络错误 ${logs.transient().length} 条已忽略）`);
else rec.fail('console:clean', `${errors.length} 个错误: ${JSON.stringify(errors.slice(0, 4))}`);

/* ── report ──────────────────────────────────────────────────────────────── */

if (optional.length > 0 && !strictOptional) {
  rec.checks.push({
    id: 'optional-capabilities',
    status: 'info',
    detail: `本主题未提供: ${optional.map((o) => o.id).join(', ')}（用 --strict-optional 升级为失败）`,
  });
}

rec.finish({
  environment: {
    shell,
    focus,
    session,
    loggedIn,
    viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight })),
  },
});

await detach();
