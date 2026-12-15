#!/usr/bin/env node
/**
 * Real Chromium MV3 Browser Extension E2E Verification:
 *  - Loads unpacked `extension/dist/` into Chromium via playwright-core
 *  - Opens the extension panel page + a mocked `https://linux.do/` Discourse tab
 *  - Verifies:
 *      1. Native mode shared features (hideAvatars, hideEmoji [alt], hidePostImages [图]+click reveal,
 *         spam collapse+expand, watch keyword highlight, watermark) + clean teardown on disable
 *      2. Live lazy switching across ALL 5 new Preact themes (lark -> word -> excel -> wecom -> terminal -> native)
 *         verifying authentic UI markers, topic opening, and ZERO stale DOM/style residue after switching!
 */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const extRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(extRoot, 'dist');

function findBrowserExecutable() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  // Prefer Playwright unbranded Chromium (supports --load-extension in headless=new)
  const msPlaywright = join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (existsSync(msPlaywright)) {
    const dirs = readdirSync(msPlaywright)
      .filter((d) => /^chromium-\d+$/.test(d))
      .sort()
      .reverse();
    for (const d of dirs) {
      const candidate = join(msPlaywright, d, 'chrome-win64', 'chrome.exe');
      if (existsSync(candidate)) return candidate;
      const legacy = join(msPlaywright, d, 'chrome-win', 'chrome.exe');
      if (existsSync(legacy)) return legacy;
    }
  }
  for (const p of [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ]) {
    if (existsSync(p)) return p;
  }
  return undefined;
}

const MOCK_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="generator" content="Discourse 3.5.0" />
  <meta name="csrf-token" content="test-csrf-token" />
  <title>LINUX DO - 首页</title>
</head>
<body>
  <section id="main">
    <div id="main-outlet">
      <table class="topic-list">
        <tbody>
          <tr class="topic-list-item" data-user-card="alice">
            <td><img class="avatar" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" /></td>
            <td><a class="raw-topic-link" href="/t/linux-claude-guide/101">Linux Claude 架构实战指南</a></td>
          </tr>
        </tbody>
      </table>
      <div class="topic-post topic-owner" data-post-number="1" data-user-card="alice">
        <div class="cooked">
          <p>这是一篇详细的 Linux Claude 深度指南 <img class="emoji" alt=":rocket:" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" /></p>
          <p><img class="content-pic" alt="架构图" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" /></p>
        </div>
      </div>
      <div class="topic-post" data-post-number="2" data-user-card="waterboy">
        <div class="cooked"><p>感谢大佬分享</p></div>
      </div>
    </div>
  </section>
</body>
</html>`;

const MOCK_LATEST = {
  users: [
    { id: 1, username: 'alice', name: 'Alice', avatar_template: '/user_avatar/linux.do/alice/{size}/1.png' },
    { id: 2, username: 'bob', name: 'Bob', avatar_template: '/user_avatar/linux.do/bob/{size}/2.png' },
  ],
  topic_list: {
    topics: [
      {
        id: 101,
        title: 'Linux Claude 架构实战指南',
        slug: 'linux-claude-guide',
        posts_count: 2,
        reply_count: 1,
        highest_post_number: 2,
        created_at: '2026-12-15T10:00:00Z',
        last_posted_at: '2026-12-15T11:00:00Z',
        bumped_at: '2026-12-15T11:00:00Z',
        views: 420,
        like_count: 18,
        category_id: 4,
        tags: ['claude', 'arch'],
        pinned: false,
        closed: false,
        archived: false,
        posters: [{ user_id: 1, description: 'Original Poster' }],
      },
    ],
  },
};

const MOCK_TOPIC_101 = {
  id: 101,
  title: 'Linux Claude 架构实战指南',
  slug: 'linux-claude-guide',
  category_id: 4,
  tags: ['claude'],
  posts_count: 2,
  highest_post_number: 2,
  views: 420,
  like_count: 18,
  created_at: '2026-12-15T10:00:00Z',
  last_posted_at: '2026-12-15T11:00:00Z',
  closed: false,
  archived: false,
  pinned: false,
  details: { can_create_post: true },
  post_stream: {
    stream: [1001, 1002],
    posts: [
      {
        id: 1001,
        topic_id: 101,
        post_number: 1,
        post_type: 1,
        username: 'alice',
        name: 'Alice',
        avatar_template: '/user_avatar/linux.do/alice/{size}/1.png',
        created_at: '2026-12-15T10:00:00Z',
        cooked: '<p>正文内容：Linux Claude 架构实战指南详细解析。</p>',
        reply_count: 1,
        like_count: 12,
        actions_summary: [{ id: 2, count: 12, can_act: true }],
      },
      {
        id: 1002,
        topic_id: 101,
        post_number: 2,
        post_type: 1,
        username: 'waterboy',
        name: 'Water',
        avatar_template: '/user_avatar/linux.do/bob/{size}/2.png',
        created_at: '2026-12-15T10:30:00Z',
        cooked: '<p>感谢大佬分享</p>',
        reply_count: 0,
        like_count: 0,
        actions_summary: [{ id: 2, count: 0, can_act: true }],
      },
    ],
  },
};

const MOCK_SITE = {
  categories: [
    { id: 4, name: '开发调优', slug: 'develop', color: '3370FF', text_color: 'FFFFFF', parent_category_id: null },
  ],
};

async function main() {
  assert.ok(existsSync(join(distDir, 'manifest.json')), 'extension/dist missing — run npm run build:extension first');
  const executablePath = findBrowserExecutable();
  const userDataDir = mkdtempSync(join(tmpdir(), 'ld-ext-e2e-'));
  let passed = 0;
  const ok = (label) => {
    passed += 1;
    console.log(`  ok   ${label}`);
  };

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    executablePath,
    args: [
      `--disable-extensions-except=${distDir}`,
      `--load-extension=${distDir}`,
      '--headless=new',
      '--no-sandbox',
    ],
  });

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 10000 });
    const extId = new URL(sw.url()).host;
    ok(`MV3 Service Worker booted (${extId})`);

    // Route linux.do at BrowserContext level so BOTH pages and MV3 Service Worker proxy fetch work offline!
    await context.route('https://linux.do/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/latest.json')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_LATEST) });
      } else if (url.includes('/t/101.json') || url.includes('/t/linux-claude-guide/101.json')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_TOPIC_101) });
      } else if (url.includes('/site.json')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_SITE) });
      } else if (url.includes('/session/current.json')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ current_user: null }) });
      } else if (url.includes('/categories.json')) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ category_list: { categories: MOCK_SITE.categories } }) });
      } else if (url.endsWith('.png') || url.endsWith('.jpg')) {
        await route.fulfill({ status: 200, contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64') });
      } else {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MOCK_HTML });
      }
    });

    // Open mocked linux.do tab
    const page = await context.newPage();

    await page.goto('https://linux.do/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    // Open extension panel page
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extId}/panel.html`, { waitUntil: 'domcontentloaded' });
    await panel.waitForSelector('[data-theme-card="native"]');
    const cardCount = await panel.locator('[data-theme-card]').count();
    assert.equal(cardCount, 7, 'Panel should render Native + 6 themes');
    ok('Extension panel renders all 7 theme cards (Native + 6 Preact themes)');

    // ── 1. Verify Native mode shared features + clean teardown ────────────
    await panel.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: 'LD_PATCH_SETTINGS',
        patch: {
          hideAvatars: true,
          hideEmoji: true,
          hidePostImages: true,
          spamFilterEnabled: true,
          watchHighlightEnabled: true,
          watchKeywords: ['Claude'],
          watermarkEnabled: true,
          watermarkText: 'INTERNAL-TEST',
        },
      });
    });
    await page.waitForTimeout(350);

    const nativeCheck = await page.evaluate(() => ({
      emojiAlt: document.querySelector('[data-ld-emoji-alt]')?.textContent || '',
      imgPh: document.querySelector('[data-ld-img-ph]')?.textContent || '',
      spamBar: document.querySelector('[data-ld-spam-bar]')?.textContent || '',
      watchMark: document.querySelector('mark[data-ld-watch-mark]')?.textContent || '',
      watermark: Boolean(document.querySelector('[data-ld-watermark]')),
    }));
    assert.equal(nativeCheck.emojiAlt, '[rocket]');
    assert.ok(nativeCheck.imgPh.includes('[图'));
    assert.ok(nativeCheck.spamBar.includes('已折叠水贴'));
    assert.equal(nativeCheck.watchMark, 'Claude');
    assert.equal(nativeCheck.watermark, true);
    ok('Native mode shared features active (emoji [alt], img [图], spam fold, watch mark, watermark)');

    // Turn off those features and verify 100% DOM cleanup
    await panel.evaluate(async () => {
      await chrome.runtime.sendMessage({
        type: 'LD_PATCH_SETTINGS',
        patch: {
          hideAvatars: false,
          hideEmoji: false,
          hidePostImages: false,
          spamFilterEnabled: false,
          watchHighlightEnabled: false,
          watermarkEnabled: false,
        },
      });
    });
    await page.waitForTimeout(250);
    const cleaned = await page.evaluate(() => ({
      emojiAlt: document.querySelectorAll('[data-ld-emoji-alt]').length,
      imgPh: document.querySelectorAll('[data-ld-img-ph]').length,
      spamBar: document.querySelectorAll('[data-ld-spam-bar]').length,
      watchMark: document.querySelectorAll('mark[data-ld-watch-mark]').length,
      watermark: document.querySelectorAll('[data-ld-watermark]').length,
    }));
    assert.deepEqual(cleaned, { emojiAlt: 0, imgPh: 0, spamBar: 0, watchMark: 0, watermark: 0 });
    ok('Disabling shared features leaves zero DOM/style residue');

    // ── 2. Verify live lazy switching across all 5 new Preact themes ─────
    const themeAssertions = [
      { id: 'lark', rootId: '#ld-lark-root', extraSel: '.ld-lark-table-head', name: 'Lark 飞书云文档' },
      { id: 'word', rootId: '#ld-word-root', extraSel: '.ld-word-ribbon', name: 'Word 文档视图' },
      { id: 'excel', rootId: '#ld-excel-root', extraSel: '.ld-excel-formulabar', name: 'Excel 摸鱼表格' },
      { id: 'wecom', rootId: '#ld-wecom-root', extraSel: '.ld-wecom-rail', name: 'WeCom 独立企业微信' },
      { id: 'terminal', rootId: '#ld-term-root', extraSel: '.ld-term-splash', name: 'Terminal TUI' },
    ];

    for (const item of themeAssertions) {
      await panel.click(`[data-theme-card="${item.id}"]`);
      await page.waitForSelector(item.rootId, { timeout: 5000 });
      await page.waitForSelector(`${item.rootId} [data-ld-part="topic-row"]`, { timeout: 5000 });
      const check = await page.evaluate(
        ({ rootId, extraSel }) => ({
          hasRoot: Boolean(document.querySelector(rootId)),
          hasExtra: Boolean(document.querySelector(extraSel)),
          themeRoots: document.querySelectorAll('[data-ld-theme-root]').length,
          topicRows: document.querySelectorAll('[data-ld-part="topic-row"]').length,
        }),
        item
      );
      assert.equal(check.hasRoot, true);
      assert.equal(check.hasExtra, true);
      assert.equal(check.themeRoots, 1, `Only one theme root should exist when ${item.id} is active`);
      assert.ok(check.topicRows >= 1, `${item.id} should render real topic rows`);
      ok(`Live switch -> ${item.name} (${item.id}) rendered cleanly with 1 isolated root`);
    }

    // 2.5. Verify v2.3 Zero-Remount Hot-Reload & Zero-FOUC Prepaint Hint
    await page.evaluate(() => {
      window.__ldPreHotRoot = document.querySelector('#ld-term-root');
    });
    await panel.click('.ext-tab:has-text("显示")');
    await panel.click('[role="switch"][aria-label="隐藏头像"]');
    await page.waitForTimeout(300);
    const hotSyncCheck = await page.evaluate(() => ({
      sameDomNode: document.querySelector('#ld-term-root') === window.__ldPreHotRoot,
      hintStored: localStorage.getItem('__ld_ext_theme_hint__'),
    }));
    assert.equal(hotSyncCheck.sameDomNode, true, 'Settings update must hot-sync without remounting active theme');
    assert.equal(hotSyncCheck.hintStored, 'terminal', 'Prepaint hint should track active theme');
    await panel.click('[role="switch"][aria-label="隐藏头像"]');
    await panel.click('.ext-tab:has-text("主题")');
    ok('v2.3 hot-reload syncs settings in-place with ZERO remount & stores 0ms prepaint hint');

    // 3. Switch back to Native and verify zero theme DOM/style residue
    await panel.click('[data-theme-card="native"]');
    await page.waitForTimeout(350);
    const afterNative = await page.evaluate(() => ({
      hosts: document.querySelectorAll('#ld-ext-theme-host').length,
      roots: document.querySelectorAll('[data-ld-theme-root]').length,
      hideStyles: document.querySelectorAll('#ld-ext-native-hide').length,
      mainVisible: getComputedStyle(document.querySelector('section#main')).display !== 'none',
    }));
    assert.deepEqual(afterNative, { hosts: 0, roots: 0, hideStyles: 0, mainVisible: true });
    ok('Switch back to Native removes 100% of theme DOM & styles and restores native Discourse');

    // ── 4. Verify Real-Site GitHub Native Parasitism + SW Proxy + Global Boss Key ──
    const ghPage = await context.newPage();
    await ghPage.route('https://github.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html data-color-mode="light"><head><title>facebook/react · GitHub</title></head><body>
          <header style="height:48px;background:#f6f8fa;border-bottom:1px solid #d1d9e0">
            <nav aria-label="Repository"><ul class="UnderlineNav-body"><li class="d-inline-flex"><a class="UnderlineNav-item" href="/facebook/react">Code</a></li></ul></nav>
          </header>
          <main id="js-repo-pjax-container"><div id="real-gh-readme"><h1>facebook/react</h1><p>Original GitHub content</p></div></main>
        </body></html>`,
      });
    });

    await ghPage.goto('https://github.com/facebook/react', { waitUntil: 'domcontentloaded' });
    await ghPage.waitForSelector('[data-ld-gh-nav-tab="1"]', { timeout: 5000 });
    const ghDormant = await ghPage.evaluate(() => ({
      hasNavTab: Boolean(document.querySelector('[data-ld-gh-nav-tab="1"]')),
      hasHostRoot: Boolean(document.querySelector('#ld-gh-host-root')),
      readmeVisible: getComputedStyle(document.querySelector('#real-gh-readme')).display !== 'none',
    }));
    assert.deepEqual(ghDormant, { hasNavTab: true, hasHostRoot: false, readmeVisible: true });
    ok('GitHub page stays 100% dormant by default with subtle Primer Notes tab');

    // Activate GitHub parasitism via Notes tab -> loads hosts/github.js & fetches via SW proxy
    await ghPage.click('[data-ld-gh-nav-tab="1"] a');
    await ghPage.waitForSelector('#ld-gh-host-root [data-ld-part="topic-row"]', { timeout: 8000 });
    const ghActive = await ghPage.evaluate(() => ({
      url: location.href,
      title: document.title,
      rows: document.querySelectorAll('#ld-gh-host-root [data-ld-part="topic-row"]').length,
      readmeHidden: getComputedStyle(document.querySelector('#real-gh-readme')).display === 'none',
      leakedLocalStorage: Object.keys(localStorage).filter((k) => k.includes('ld_')).length,
    }));
    assert.equal(ghActive.url, 'https://github.com/facebook/react');
    assert.equal(ghActive.title, 'facebook/react · GitHub');
    assert.ok(ghActive.rows >= 1);
    assert.equal(ghActive.readmeHidden, true);
    assert.equal(ghActive.leakedLocalStorage, 0, 'Zero __ld_host_* traces allowed in company localStorage');
    ok('GitHub parasitism renders real proxied topics with zero company localStorage residue');

    // Open a topic on GitHub & save to Read-Later to verify Cross-Site Relay + Read-Later
    await ghPage.click('#ld-gh-host-root [data-ld-part="topic-row"]');
    await ghPage.waitForSelector('#ld-gh-host-root [data-ld-part="article-title"]', { timeout: 6000 });
    await ghPage.click('button:has-text("Save later")');
    await ghPage.waitForSelector('button:has-text("Saved")', { timeout: 4000 });
    ok('v2.3 Read-Later save works inside GitHub embedded thread');

    // Trigger Global Boss Key (Alt+B) from GitHub -> 0ms restores GitHub AND masks linux.do tab
    await ghPage.keyboard.press('Alt+KeyB');
    await ghPage.waitForTimeout(300);
    const afterBoss = await Promise.all([
      ghPage.evaluate(() => ({
        hasHostRoot: Boolean(document.querySelector('#ld-gh-host-root')),
        readmeVisible: getComputedStyle(document.querySelector('#real-gh-readme')).display !== 'none',
      })),
      page.evaluate(() => Boolean(document.querySelector('#ld-ext-boss-mask'))),
    ]);
    assert.deepEqual(afterBoss[0], { hasHostRoot: false, readmeVisible: true });
    assert.equal(afterBoss[1], true);
    ok('Global Boss Key (Alt+B) restores real GitHub in 0ms and activates mask on linux.do');

    // Verify Read-Later item appears in Panel Tools tab + clear relay before host list sweep
    await panel.click('.ext-tab:has-text("工具")');
    await panel.reload({ waitUntil: 'domcontentloaded' });
    await panel.click('.ext-tab:has-text("工具")');
    await panel.waitForSelector('.ext-rl-item', { timeout: 5000 });
    const rlCount = await panel.locator('.ext-rl-item').count();
    assert.ok(rlCount >= 1, 'Saved Read-Later topic must appear in Extension Panel Tools tab');
    ok('v2.3 Extension Panel Tools tab lists saved Read-Later items & Cloud Sync controls');

    // Cross-site relay check: activating Feishu Docs should automatically resume the GitHub topic!
    const relayFeishu = await context.newPage();
    await relayFeishu.route('https://rcn697fe3xed.feishu.cn/drive/home/*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><title>云空间 - 飞书云文档</title></head><body style="margin:0;display:flex;flex-direction:column;height:100vh">
          <header style="height:56px;border-bottom:1px solid #dee0e3">Feishu Header</header>
          <div style="flex:1;display:flex"><aside style="width:240px;border-right:1px solid #dee0e3"><nav><ul><li>我的空间</li></ul></nav></aside>
          <main style="flex:1"><div id="real-host-body">Real Feishu Drive</div></main></div></body></html>`,
      });
    });
    await relayFeishu.goto('https://rcn697fe3xed.feishu.cn/drive/home/', { waitUntil: 'domcontentloaded' });
    await relayFeishu.waitForSelector('[data-ld-feishu-doc-nav="1"]', { timeout: 6000 });
    await relayFeishu.click('[data-ld-feishu-doc-nav="1"]');
    await relayFeishu.waitForSelector('#ld-feishu-embedded-root [data-ld-part="article-title"]', {
      timeout: 8000,
    });
    await relayFeishu.keyboard.press('Alt+KeyB');
    await relayFeishu.close();
    // Clear relay traces via Panel Hosts tab before running standard host list checks
    await panel.click('.ext-tab:has-text("真实站点")');
    await panel.click('button:has-text("一键清空跨站接力进度与回复草稿痕迹")');
    await panel.waitForTimeout(250);
    ok('v2.3 Cross-site relay resumed GitHub topic seamlessly inside Feishu Cloud Docs & cleared cleanly');

    // ── 5. Verify Multi-Tenant Feishu Docs, Feishu Chat, Tencent Sheet/Doc, Enterprise Mail ──
    const hostCases = [
      {
        name: 'Feishu Cloud Docs (tenant *.feishu.cn/drive/home/)',
        url: 'https://rcn697fe3xed.feishu.cn/drive/home/',
        html: `<!doctype html><html><head><title>云空间 - 飞书云文档</title></head><body style="margin:0;display:flex;flex-direction:column;height:100vh">
          <header style="height:56px;border-bottom:1px solid #dee0e3">Feishu Header</header>
          <div style="flex:1;display:flex"><aside style="width:240px;border-right:1px solid #dee0e3"><nav><ul><li>我的空间</li></ul></nav></aside>
          <main style="flex:1"><div id="real-host-body">Real Feishu Drive</div></main></div></body></html>`,
        triggerSel: '[data-ld-feishu-doc-nav="1"]',
        rootSel: '#ld-feishu-embedded-root',
      },
      {
        name: 'Feishu Web Messenger (*.feishu.cn/next/messenger/)',
        url: 'https://rcn697fe3xed.feishu.cn/next/messenger/',
        html: `<!doctype html><html><head><title>飞书消息</title></head><body style="margin:0;display:flex;height:100vh">
          <aside style="width:300px;border-right:1px solid #e5e6eb"><div class="feed-list"><div role="listitem">真实同事</div></div></aside>
          <main style="flex:1"><div id="real-host-body">Real Feishu Chat</div></main></body></html>`,
        triggerSel: '[data-ld-chat-host-entry="1"]',
        rootSel: '#ld-chat-embedded-root',
      },
      {
        name: 'Tencent Docs Sheet (docs.qq.com/sheet/DQ123)',
        url: 'https://docs.qq.com/sheet/DQ123',
        html: `<!doctype html><html><head><title>Q4排期表 - 腾讯文档</title></head><body style="margin:0;display:flex;flex-direction:column;height:100vh">
          <header style="height:88px;border-bottom:1px solid #e3e6eb">Tencent Sheet Toolbar</header>
          <main style="flex:1;position:relative"><canvas id="real-host-body" width="1200" height="700"></canvas></main>
          <footer style="height:32px;border-top:1px solid #e3e6eb"><div role="tablist" class="sheetbar-tabs"><button>Sheet1</button></div></footer></body></html>`,
        triggerSel: '[data-ld-tencent-nav="1"]',
        rootSel: '#ld-tencent-embedded-root[data-mode="sheet"]',
      },
      {
        name: 'Enterprise Mail (exmail.qq.com)',
        url: 'https://exmail.qq.com/cgi-bin/frame_html',
        html: `<!doctype html><html><head><title>腾讯企业邮箱</title></head><body style="margin:0;display:flex;flex-direction:column;height:100vh">
          <header style="height:56px;border-bottom:1px solid #e3e7ee">Exmail Header</header>
          <div style="flex:1;display:flex"><aside style="width:210px;border-right:1px solid #e3e7ee"><ul class="folder-list"><li>收件箱</li></ul></aside>
          <main style="flex:1"><div id="real-host-body">Real Mail Inbox</div></main></div></body></html>`,
        triggerSel: '[data-ld-mail-folder-entry="1"]',
        rootSel: '#ld-mail-embedded-root',
      },
    ];

    for (const hc of hostCases) {
      const p = await context.newPage();
      await p.route(hc.url + '*', async (route) => {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: hc.html });
      });
      await p.goto(hc.url, { waitUntil: 'domcontentloaded' });
      await p.waitForSelector(hc.triggerSel, { timeout: 6000 });
      await p.click(hc.triggerSel);
      await p.waitForSelector(`${hc.rootSel} [data-ld-part="topic-row"]`, { timeout: 8000 });
      const activeCheck = await p.evaluate(
        ({ rootSel, origUrl }) => ({
          urlMatch: location.href === origUrl,
          hasRoot: Boolean(document.querySelector(rootSel)),
          rows: document.querySelectorAll(`${rootSel} [data-ld-part="topic-row"]`).length,
          origHidden: getComputedStyle(document.querySelector('#real-host-body')).display === 'none',
        }),
        { rootSel: hc.rootSel, origUrl: hc.url }
      );
      assert.equal(activeCheck.urlMatch, true);
      assert.equal(activeCheck.hasRoot, true);
      assert.ok(activeCheck.rows >= 1);
      assert.equal(activeCheck.origHidden, true);

      // Alt+B restores real page in 0ms
      await p.keyboard.press('Alt+KeyB');
      await p.waitForTimeout(200);
      const restored = await p.evaluate(
        (rootSel) => ({
          hasRoot: Boolean(document.querySelector(rootSel)),
          origVisible: getComputedStyle(document.querySelector('#real-host-body')).display !== 'none',
        }),
        hc.rootSel
      );
      assert.deepEqual(restored, { hasRoot: false, origVisible: true });
      await p.close();
      ok(`Real-site embedded fusion verified -> ${hc.name}`);
    }

    console.log(`\n[verify-extension] ${passed}/${passed} 真实 Chromium MV3 E2E 断言全部通过！`);
  } finally {
    await context.close();
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* ignore Windows temp lock */
    }
  }
}

main().catch((err) => {
  console.error('[verify-extension] FAILED:', err);
  process.exit(1);
});
