#!/usr/bin/env node
/**
 * Captures all 17 showcase screenshots in `docs/screenshots/showcase/` using
 * real Chromium loaded with the latest unpacked MV3 `extension/dist/`.
 *
 *   npm run build:extension && npm run capture:showcase
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const extRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(extRoot, '..');
const distDir = join(extRoot, 'dist');
const outDir = join(repoRoot, 'docs', 'screenshots', 'showcase');

function findBrowserExecutable() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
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

const AVATAR_SVG_DATA = (label, bg) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="32" y="41" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif" font-weight="700" font-size="28">${label}</text></svg>`
  );

const ARCH_DIAGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200" style="width:100%;max-width:600px;border-radius:10px;display:block;margin:12px 0;background:#111827">
  <rect x="24" y="34" width="160" height="58" rx="10" fill="#1e293b" stroke="#3b82f6" stroke-width="2"/>
  <text x="104" y="68" text-anchor="middle" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="15" font-weight="600">Gateway Proxy</text>
  <line x1="184" y1="63" x2="236" y2="63" stroke="#64748b" stroke-width="2"/>
  <rect x="236" y="34" width="168" height="58" rx="10" fill="#1e293b" stroke="#10b981" stroke-width="2"/>
  <text x="320" y="68" text-anchor="middle" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="15" font-weight="600">Worker Pool</text>
  <line x1="404" y1="63" x2="456" y2="63" stroke="#64748b" stroke-width="2"/>
  <rect x="456" y="34" width="160" height="58" rx="10" fill="#1e293b" stroke="#f97316" stroke-width="2"/>
  <text x="536" y="68" text-anchor="middle" fill="#f8fafc" font-family="system-ui,sans-serif" font-size="15" font-weight="600">Vector Cache</text>
  <rect x="24" y="122" width="592" height="50" rx="8" fill="#0f172a" stroke="#334155" stroke-width="1.2"/>
  <text x="44" y="152" fill="#94a3b8" font-family="ui-monospace,monospace" font-size="13">p99 latency: 14.2ms  |  throughput: 48,200 req/s  |  memory: 112 MB RSS</text>
</svg>`;

const CURRENT_USER = {
  id: 1,
  username: 'linus',
  name: '林晨',
  avatar_template: '/user_avatar/linux.do/linus/{size}/1.png',
  trust_level: 3,
  moderator: false,
  admin: false,
};

const CATEGORIES = [
  { id: 4, name: '开发调优', slug: 'develop', color: '3370FF', text_color: 'FFFFFF', parent_category_id: null },
  { id: 14, name: '开发调优, Lv1', slug: 'develop-lv1', color: '3370FF', text_color: 'FFFFFF', parent_category_id: 4 },
  { id: 15, name: '开发调优, Lv2', slug: 'develop-lv2', color: '3370FF', text_color: 'FFFFFF', parent_category_id: 4 },
  { id: 11, name: '人工智能', slug: 'ai', color: '8B5CF6', text_color: 'FFFFFF', parent_category_id: null },
  { id: 12, name: '资源荟萃', slug: 'resource', color: '10B981', text_color: 'FFFFFF', parent_category_id: null },
  { id: 13, name: '前沿快讯', slug: 'news', color: 'F59E0B', text_color: 'FFFFFF', parent_category_id: null },
  { id: 10, name: '搞七捻三', slug: 'chat', color: 'EC4899', text_color: 'FFFFFF', parent_category_id: null },
];

const USERS = [
  { id: 1, username: 'linus', name: '林晨', avatar_template: '/user_avatar/linux.do/linus/{size}/1.png' },
  { id: 2, username: 'chenwei', name: '陈伟', avatar_template: '/user_avatar/linux.do/chenwei/{size}/2.png' },
  { id: 3, username: 'sarah', name: 'Sarah', avatar_template: '/user_avatar/linux.do/sarah/{size}/3.png' },
  { id: 4, username: 'kaito', name: 'Kaito', avatar_template: '/user_avatar/linux.do/kaito/{size}/4.png' },
  { id: 5, username: 'moyu', name: 'Moyu', avatar_template: '/user_avatar/linux.do/moyu/{size}/5.png' },
];

const NOW = Date.now();
const minsAgo = (m) => new Date(NOW - m * 60_000).toISOString();

const MOCK_TOPICS = [
  {
    id: 99901,
    title: 'Q4 分布式网关与推理缓存架构评审纪要（含压测基准与回滚预案）',
    slug: 'q4-gateway-cache-review',
    posts_count: 3,
    reply_count: 2,
    highest_post_number: 3,
    created_at: minsAgo(45),
    last_posted_at: minsAgo(6),
    bumped_at: minsAgo(6),
    views: 1284,
    like_count: 28,
    category_id: 4,
    tags: [{ id: 1, name: 'architecture', slug: 'architecture' }, { id: 2, name: 'rust', slug: 'rust' }],
    pinned: true,
    closed: false,
    archived: false,
    unread_posts: 2,
    last_read_post_number: 1,
    posters: [{ user_id: 1, description: 'Original Poster' }],
  },
  {
    id: 99902,
    title: '关于统一前端构建管线升级 Vite 6 与 Tree-Shaking 产物体积对比',
    slug: 'vite6-shared-chunk-benchmark',
    posts_count: 28,
    reply_count: 27,
    highest_post_number: 28,
    created_at: minsAgo(90),
    last_posted_at: minsAgo(18),
    bumped_at: minsAgo(18),
    views: 842,
    like_count: 19,
    category_id: 14,
    tags: [{ id: 3, name: 'vite', slug: 'vite' }, { id: 4, name: 'frontend', slug: 'frontend' }],
    pinned: false,
    closed: false,
    archived: false,
    unread_posts: 5,
    last_read_post_number: 23,
    posters: [{ user_id: 2, description: 'Original Poster' }],
  },
  {
    id: 99903,
    title: '本地部署 vLLM + KV Cache 量化在双卡 4090 上的显存与吞吐实测',
    slug: 'vllm-kv-cache-quantization',
    posts_count: 52,
    reply_count: 51,
    highest_post_number: 52,
    created_at: minsAgo(160),
    last_posted_at: minsAgo(32),
    bumped_at: minsAgo(32),
    views: 2410,
    like_count: 46,
    category_id: 11,
    tags: [{ id: 5, name: 'llm', slug: 'llm' }, { id: 6, name: 'inference', slug: 'inference' }],
    pinned: false,
    closed: false,
    archived: false,
    posters: [{ user_id: 3, description: 'Original Poster' }],
  },
  {
    id: 99904,
    title: 'PostgreSQL 17 分区表索引膨胀排查与在线 VACUUM 调度实践',
    slug: 'postgres17-partition-vacuum',
    posts_count: 19,
    reply_count: 18,
    highest_post_number: 19,
    created_at: minsAgo(220),
    last_posted_at: minsAgo(55),
    bumped_at: minsAgo(55),
    views: 635,
    like_count: 15,
    category_id: 15,
    tags: [{ id: 7, name: 'postgres', slug: 'postgres' }],
    pinned: false,
    closed: false,
    archived: false,
    posters: [{ user_id: 4, description: 'Original Poster' }],
  },
  {
    id: 99905,
    title: '开源日志采集 Agent 内存泄漏定位：eBPF 火焰图完整复盘',
    slug: 'ebpf-flamegraph-memory-leak',
    posts_count: 34,
    reply_count: 33,
    highest_post_number: 34,
    created_at: minsAgo(310),
    last_posted_at: minsAgo(68),
    bumped_at: minsAgo(68),
    views: 1510,
    like_count: 37,
    category_id: 12,
    tags: [{ id: 8, name: 'ebpf', slug: 'ebpf' }],
    pinned: false,
    closed: false,
    archived: false,
    posters: [{ user_id: 5, description: 'Original Poster' }],
  },
  {
    id: 99906,
    title: 'WebGPU Compute Shader 实现浏览器端零拷贝矩阵计算调研',
    slug: 'webgpu-compute-shader-study',
    posts_count: 15,
    reply_count: 14,
    highest_post_number: 15,
    created_at: minsAgo(400),
    last_posted_at: minsAgo(125),
    bumped_at: minsAgo(125),
    views: 520,
    like_count: 14,
    category_id: 13,
    tags: [{ id: 9, name: 'webgpu', slug: 'webgpu' }],
    pinned: false,
    closed: false,
    archived: false,
    posters: [{ user_id: 1, description: 'Original Poster' }],
  },
];

const MOCK_TOPIC_99901 = {
  id: 99901,
  title: 'Q4 分布式网关与推理缓存架构评审纪要（含压测基准与回滚预案）',
  slug: 'q4-gateway-cache-review',
  category_id: 4,
  tags: [{ id: 1, name: 'architecture', slug: 'architecture' }, { id: 2, name: 'rust', slug: 'rust' }],
  posts_count: 3,
  highest_post_number: 3,
  views: 1284,
  like_count: 28,
  created_at: minsAgo(45),
  last_posted_at: minsAgo(6),
  closed: false,
  archived: false,
  pinned: true,
  details: { can_create_post: true },
  post_stream: {
    stream: [9101, 9102, 9103],
    posts: [
      {
        id: 9101,
        topic_id: 99901,
        post_number: 1,
        post_type: 1,
        username: 'linus',
        name: '林晨',
        avatar_template: '/user_avatar/linux.do/linus/{size}/1.png',
        created_at: minsAgo(45),
        cooked:
          '<h2>一、背景与目标</h2>' +
          '<p>针对 Q4 高峰期网关尾延迟抖动问题，我们重构了连接池与二级向量缓存，将 P99 延迟从 68ms 降至 <strong>14.2ms</strong>，同时单节点常驻内存稳定在 <strong>112 MB</strong> 以内。</p>' +
          ARCH_DIAGRAM_SVG +
          '<h2>二、核心连接池配置</h2>' +
          '<pre><code class="lang-ts">export interface PoolConfig {\n  maxIdlePerHost: number;\n  connectTimeoutMs: number;\n  keepAliveMs: number;\n  circuitBreakerThreshold: number;\n  backoffBaseMs: number;\n  enableZeroCopy: boolean;\n}\n\nexport function createGatewayPool(cfg: PoolConfig) {\n  return { maxIdle: cfg.maxIdlePerHost, zeroCopy: cfg.enableZeroCopy };\n}</code></pre>',
        reply_count: 2,
        like_count: 28,
        read: true,
        actions_summary: [{ id: 2, count: 28, can_act: true }],
      },
      {
        id: 9102,
        topic_id: 99901,
        post_number: 2,
        post_type: 1,
        username: 'chenwei',
        name: '陈伟',
        avatar_template: '/user_avatar/linux.do/chenwei/{size}/2.png',
        created_at: minsAgo(18),
        cooked: '<p>已复核压测数据，建议周四上午 10:00 先切 5% 非核心流量观察 24 小时，确认回滚开关毫秒级生效。</p>',
        reply_count: 0,
        like_count: 9,
        read: true,
        polls: [
          {
            name: 'poll',
            type: 'regular',
            status: 'open',
            voters: 38,
            options: [
              { id: 'opt1', html: '按 5% -> 25% -> 100% 渐进切流', votes: 26 },
              { id: 'opt2', html: '先在非核心集群双跑对比 48 小时', votes: 12 },
            ],
          },
        ],
        polls_votes: {},
        actions_summary: [{ id: 2, count: 9, can_act: true }],
      },
      {
        id: 9103,
        topic_id: 99901,
        post_number: 3,
        post_type: 1,
        username: 'sarah',
        name: 'Sarah',
        avatar_template: '/user_avatar/linux.do/sarah/{size}/3.png',
        created_at: minsAgo(6),
        cooked: '<p>补充一下 eBPF 观测结果：零拷贝路径上线后内核态拷贝耗时下降 62%，夜间批量请求毛刺也基本抹平了。</p>',
        reply_count: 0,
        like_count: 5,
        read: false,
        actions_summary: [{ id: 2, count: 5, can_act: true }],
      },
    ],
  },
};

const PRELOADED_JSON = JSON.stringify({
  currentUser: JSON.stringify(CURRENT_USER),
  site: JSON.stringify({
    categories: CATEGORIES,
    valid_reactions: ['heart', 'tieba_087', 'bili_057'],
  }),
  siteSettings: JSON.stringify({
    discourse_reactions_enabled: true,
    discourse_reactions_enabled_reactions: 'heart|tieba_087|bili_057',
  }),
  topic_list: JSON.stringify({
    topics: MOCK_TOPICS,
  }),
});

const MOCK_FORUM_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="generator" content="Discourse 3.5.0" />
  <meta name="csrf-token" content="showcase-csrf-token" />
  <title>LINUX DO</title>
</head>
<body>
  <script type="application/json" id="data-preloaded">${PRELOADED_JSON}</script>
  <section id="main"><div id="main-outlet"></div></section>
</body>
</html>`;

async function main() {
  assert.ok(existsSync(join(distDir, 'manifest.json')), 'extension/dist missing — run npm run build:extension first');
  mkdirSync(outDir, { recursive: true });
  const executablePath = findBrowserExecutable();
  const userDataDir = mkdtempSync(join(tmpdir(), 'ld-showcase-'));

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    executablePath,
    viewport: { width: 1440, height: 900 },
    args: [
      `--disable-extensions-except=${distDir}`,
      `--load-extension=${distDir}`,
      '--headless=new',
      '--no-sandbox',
    ],
  });

  const saved = [];
  const snap = async (page, filename, opts = {}) => {
    const dest = join(outDir, filename);
    await page.screenshot({ path: dest, ...opts });
    saved.push(filename);
    console.log(`  captured ${filename}`);
  };

  try {
    let [sw] = context.serviceWorkers();
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 10000 });
    const extId = new URL(sw.url()).host;

    await context.route('https://linux.do/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/latest.json')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ users: USERS, topic_list: { topics: MOCK_TOPICS } }),
        });
      } else if (url.includes('/t/99901.json') || url.includes('/t/q4-gateway-cache-review/99901.json')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(MOCK_TOPIC_99901),
        });
      } else if (url.includes('/site.json')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ categories: CATEGORIES }),
        });
      } else if (url.includes('/categories.json')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ category_list: { categories: CATEGORIES } }),
        });
      } else if (url.includes('/session/current.json')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ current_user: CURRENT_USER }),
        });
      } else if (url.includes('/notifications')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ notifications: [] }),
        });
      } else if (url.includes('/user_avatar/')) {
        const nameMatch = url.match(/\/user_avatar\/linux\.do\/([^/]+)/);
        const user = (nameMatch?.[1] || 'L').slice(0, 1).toUpperCase();
        const colors = { L: '#3370ff', C: '#10b981', S: '#8b5cf6', K: '#f59e0b', M: '#ec4899' };
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${colors[user] || '#3370ff'}"/><text x="32" y="42" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif" font-weight="700" font-size="28">${user}</text></svg>`;
        await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg });
      } else {
        await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MOCK_FORUM_HTML });
      }
    });

    // ── 1. Extension Panel Screenshots (408x586 @2x -> 816x1172) ────────────
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 408, height: 586 });
    const cdpPanel = await context.newCDPSession(panel);
    await cdpPanel.send('Emulation.setDeviceMetricsOverride', {
      width: 408,
      height: 586,
      deviceScaleFactor: 2,
      mobile: false,
    });

    await panel.goto(`chrome-extension://${extId}/panel.html`, { waitUntil: 'domcontentloaded' });
    await panel.waitForSelector('[data-theme-card="native"]');
    await panel.evaluate(async () => {
      await chrome.runtime.sendMessage({ type: 'LD_SET_THEME', themeId: 'native' });
      await chrome.runtime.sendMessage({ type: 'LD_PATCH_SETTINGS', patch: { theme: 'light' } });
    });
    await panel.waitForTimeout(250);
    await snap(panel, 'panel-apple-light-themes.png');

    await panel.click('.ext-tab:has-text("真实站点")');
    await panel.waitForTimeout(220);
    await snap(panel, 'panel-apple-light-hosts.png');

    await panel.click('.ext-tab:has-text("主题")');
    await panel.click('button[aria-label="切换浅色或深色模式"]');
    await panel.waitForSelector('html[data-panel-theme="dark"]');
    await panel.waitForTimeout(260);
    await snap(panel, 'panel-apple-dark-themes.png');

    await panel.click('button[aria-label="切换浅色或深色模式"]');
    await panel.waitForSelector('html[data-panel-theme="light"]');
    await panel.evaluate(async () => {
      await chrome.runtime.sendMessage({ type: 'LD_CLEAR_RELAY' });
    });

    // ── 2. GitHub Embedded (Light List & Dark Topic) ───────────────────────
    const ghHtml = (mode) => `<!doctype html>
<html data-color-mode="${mode}">
<head><title>facebook/react · GitHub</title>
<style>
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; background:${mode === 'dark' ? '#0d1117' : '#ffffff'}; color:${mode === 'dark' ? '#f0f6fc' : '#1f2328'}; }
  header { background:${mode === 'dark' ? '#010409' : '#f6f8fa'}; border-bottom:1px solid ${mode === 'dark' ? '#30363d' : '#d1d9e0'}; padding:12px 24px 0; }
  .repo { display:flex; align-items:center; gap:10px; font-size:15px; font-weight:600; margin-bottom:12px; }
  .UnderlineNav-body { list-style:none; margin:0; padding:0; display:flex; gap:14px; font-size:14px; }
  .UnderlineNav-item { display:inline-flex; align-items:center; gap:6px; padding:8px 8px 10px; color:inherit; text-decoration:none; border-bottom:2px solid transparent; }
  .UnderlineNav-item.selected { font-weight:600; border-bottom-color:#fd8c73; }
</style>
</head>
<body>
  <header>
    <div class="repo">
      <svg height="18" viewBox="0 0 16 16" width="18" fill="currentColor"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>
      <span>facebook / react</span>
    </div>
    <nav aria-label="Repository"><ul class="UnderlineNav-body">
      <li class="d-inline-flex"><a class="UnderlineNav-item" href="/facebook/react">Code</a></li>
      <li class="d-inline-flex"><a class="UnderlineNav-item" href="/facebook/react/issues">Issues</a></li>
      <li class="d-inline-flex"><a class="UnderlineNav-item" href="/facebook/react/pulls">Pull requests</a></li>
      <li class="d-inline-flex"><a class="UnderlineNav-item" href="/facebook/react/actions">Actions</a></li>
      <li class="d-inline-flex"><a class="UnderlineNav-item" href="/facebook/react/security">Security</a></li>
    </ul></nav>
  </header>
  <main id="js-repo-pjax-container"><div id="real-gh"></div></main>
</body></html>`;

    const gh = await context.newPage();
    await gh.setViewportSize({ width: 1440, height: 900 });
    await gh.route('https://github.com/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: ghHtml('light') });
    });
    await gh.goto('https://github.com/facebook/react', { waitUntil: 'domcontentloaded' });
    await gh.waitForSelector('[data-ld-gh-nav-tab="1"] a');
    await gh.click('[data-ld-gh-nav-tab="1"] a');
    await gh.waitForSelector('#ld-gh-host-root [data-ld-part="topic-row"]');
    await gh.waitForSelector('#ld-gh-host-root button:has-text("New issue")', { timeout: 6000 });
    await gh.waitForTimeout(250);
    await snap(gh, 'github-list-light.png');

    await gh.unroute('https://github.com/**');
    await gh.route('https://github.com/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: ghHtml('dark') });
    });
    await gh.goto('https://github.com/facebook/react', { waitUntil: 'domcontentloaded' });
    await gh.waitForSelector('[data-ld-gh-nav-tab="1"] a');
    await gh.click('[data-ld-gh-nav-tab="1"] a');
    await gh.waitForSelector('#ld-gh-host-root [data-ld-part="topic-row"]');
    await gh.click('#ld-gh-host-root [data-ld-part="topic-row"]');
    await gh.waitForSelector('#ld-gh-host-root [data-ld-part="article-title"]');
    await gh.waitForSelector('#ld-gh-host-root [data-ld-part="reply-dock"]', { timeout: 6000 });
    await gh.waitForTimeout(350);
    await snap(gh, 'github-topic-dark.png');
    await gh.close();

    // Clear relay before subsequent host captures
    await panel.evaluate(async () => {
      await chrome.runtime.sendMessage({ type: 'LD_CLEAR_RELAY' });
    });

    // ── 3. Feishu Cloud Docs Embedded ──────────────────────────────────────
    const feishuDoc = await context.newPage();
    await feishuDoc.setViewportSize({ width: 1440, height: 900 });
    await feishuDoc.route('https://workspace.feishu.cn/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><title>云空间 - 飞书云文档</title><style>
          body{margin:0;display:flex;flex-direction:column;height:100vh;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f2329}
          header{height:54px;border-bottom:1px solid #eceef2;display:flex;align-items:center;gap:14px;padding:0 20px;background:#fff}
          .brand{font-weight:700;color:#3370ff;font-size:15px}
          .search{height:32px;width:280px;border-radius:6px;background:#f2f3f5;display:flex;align-items:center;padding:0 12px;color:#8f959e;font-size:13px}
          .wrap{flex:1;display:flex;min-height:0}
          aside{width:240px;border-right:1px solid #eceef2;background:#f7f8fa;padding:12px 8px;font-size:13.5px}
          .nav-item{padding:8px 12px;border-radius:6px;color:#1f2329;margin-bottom:2px}
          main{flex:1;min-width:0;min-height:0;overflow:hidden;display:flex;flex-direction:column}
        </style></head><body>
          <header><span class="brand">飞书云文档</span><div class="search">搜索云文档、知识库...</div></header>
          <div class="wrap">
            <aside><nav><div class="nav-item">主页</div><div class="nav-item">云盘</div><div class="nav-item">知识库</div><div class="nav-item">与我共享</div></nav></aside>
            <main><div id="real-feishu"></div></main>
          </div></body></html>`,
      });
    });
    await feishuDoc.goto('https://workspace.feishu.cn/drive/home/', { waitUntil: 'domcontentloaded' });
    await feishuDoc.waitForSelector('[data-ld-feishu-doc-nav="1"]');
    await feishuDoc.click('[data-ld-feishu-doc-nav="1"]');
    await feishuDoc.waitForSelector('#ld-feishu-embedded-root [data-ld-part="topic-row"]');
    await feishuDoc.waitForSelector('#ld-feishu-embedded-root button:has-text("新建")', { timeout: 6000 });
    await feishuDoc.waitForTimeout(250);
    await snap(feishuDoc, 'feishu-embedded.png');
    await feishuDoc.close();

    // ── 4. Feishu Web Messenger Embedded ───────────────────────────────────
    const feishuChat = await context.newPage();
    await feishuChat.setViewportSize({ width: 1440, height: 900 });
    await feishuChat.route('https://workspace.feishu.cn/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><title>飞书消息</title><style>
          body{margin:0;display:flex;height:100vh;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f2329}
          .rail{width:64px;background:#1f2937;color:#cbd5e1;display:flex;flex-direction:column;align-items:center;gap:18px;padding:16px 0;font-size:12px}
          aside{width:296px;border-right:1px solid #e5e6eb;background:#fff;display:flex;flex-direction:column}
          .search{margin:12px;height:32px;border-radius:6px;background:#f2f3f5;display:flex;align-items:center;padding:0 10px;color:#8f959e;font-size:12.5px}
          .feed-list{flex:1;overflow:auto}
          .conv{display:flex;align-items:center;gap:10px;padding:10px 14px;font-size:13px}
          .ava{width:36px;height:36px;border-radius:8px;color:#fff;display:grid;place-items:center;font-weight:700;flex-shrink:0}
          main{flex:1;min-width:0;min-height:0;overflow:hidden;display:flex;flex-direction:column}
        </style></head><body>
          <div class="rail"><div>消息</div><div>云文档</div><div>日历</div></div>
          <aside>
            <div class="search">搜索联系人、群聊...</div>
            <div class="feed-list">
              <div class="conv" role="listitem"><span class="ava" style="background:#22c55e">产</span><div><div>产品研发大群</div><div style="font-size:11.5px;color:#8f959e">王总: 下午三点对一下排期</div></div></div>
              <div class="conv" role="listitem"><span class="ava" style="background:#f59e0b">运</span><div><div>线上告警通知</div><div style="font-size:11.5px;color:#8f959e">[已恢复] gateway-node-03</div></div></div>
            </div>
          </aside>
          <main><div id="real-chat"></div></main></body></html>`,
      });
    });
    await feishuChat.goto('https://workspace.feishu.cn/next/messenger/', { waitUntil: 'domcontentloaded' });
    await feishuChat.waitForSelector('[data-ld-chat-host-entry="1"]');
    await feishuChat.click('[data-ld-chat-host-entry="1"]');
    await feishuChat.waitForSelector('#ld-chat-embedded-root [data-ld-part="topic-row"]');
    await feishuChat.click('#ld-chat-embedded-root [data-ld-part="topic-row"]');
    await feishuChat.waitForSelector('#ld-chat-embedded-root [data-ld-part="post-block"]');
    await feishuChat.waitForSelector('#ld-chat-embedded-root [data-ld-part="reply-dock"]', { timeout: 6000 });
    await feishuChat.waitForTimeout(300);
    await snap(feishuChat, 'feishu-chat-embedded.png');
    await feishuChat.close();
    await panel.evaluate(async () => {
      await chrome.runtime.sendMessage({ type: 'LD_CLEAR_RELAY' });
    });

    // ── 5. Tencent Docs Sheet Embedded ─────────────────────────────────────
    const tencent = await context.newPage();
    await tencent.setViewportSize({ width: 1440, height: 900 });
    await tencent.route('https://docs.qq.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><title>Q4 研发排期总表 - 腾讯文档</title><style>
          body{margin:0;display:flex;flex-direction:column;height:100vh;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f2329}
          header{height:76px;border-bottom:1px solid #e3e6eb;background:#fff;padding:8px 16px;display:flex;flex-direction:column;justify-content:space-between}
          .trow{display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600}
          .badge{width:22px;height:22px;border-radius:4px;background:#1e6fff;color:#fff;display:grid;place-items:center;font-size:12px}
          .menu{display:flex;gap:16px;font-size:12.5px;color:#646a73}
          main{flex:1;min-height:0;display:flex;flex-direction:column}
          footer{height:32px;border-top:1px solid #e3e6eb;background:#f7f8fa;display:flex;align-items:center;padding:0 12px}
          .sheetbar-tabs{display:flex;align-items:center;gap:4px}
          .sheetbar-tabs button{height:26px;padding:0 12px;border:0;background:transparent;font:inherit;font-size:12px;color:#646a73}
        </style></head><body>
          <header>
            <div class="trow"><span class="badge">表</span><span>Q4 研发排期总表</span><span style="font-size:12px;font-weight:400;color:#8f959e">已保存到云端</span></div>
            <div class="menu"><span>文件</span><span>编辑</span><span>查看</span><span>插入</span><span>格式</span><span>数据</span></div>
          </header>
          <main><canvas id="real-canvas" width="1200" height="700"></canvas></main>
          <footer><div role="tablist" class="sheetbar-tabs"><button>总排期</button><button>里程碑</button></div></footer>
        </body></html>`,
      });
    });
    await tencent.goto('https://docs.qq.com/sheet/DQ999', { waitUntil: 'domcontentloaded' });
    await tencent.waitForSelector('[data-ld-tencent-nav="1"]');
    await tencent.click('[data-ld-tencent-nav="1"]');
    await tencent.waitForSelector('#ld-tencent-embedded-root .ld-et-empty-row');
    await tencent.waitForTimeout(300);
    await snap(tencent, 'tencent-sheet-embedded.png');
    await tencent.close();

    // ── 6. Enterprise Mail Embedded ────────────────────────────────────────
    const mail = await context.newPage();
    await mail.setViewportSize({ width: 1440, height: 900 });
    await mail.route('https://exmail.qq.com/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><title>腾讯企业邮箱</title><style>
          body{margin:0;display:flex;flex-direction:column;height:100vh;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f2329}
          header{height:52px;background:#1a73e8;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 20px;font-size:14px}
          .wrap{flex:1;display:flex;min-height:0}
          aside{width:210px;border-right:1px solid #e3e7ee;background:#f7f9fc;padding:14px 8px}
          .folder-list{list-style:none;margin:0;padding:0;font-size:13.5px}
          .folder-list li{padding:8px 12px;border-radius:6px;color:#1f2329}
          main{flex:1;min-width:0;min-height:0;overflow:hidden;display:flex;flex-direction:column}
        </style></head><body>
          <header><strong>腾讯企业邮箱</strong><span>linus@company.com</span></header>
          <div class="wrap">
            <aside><ul class="folder-list"><li>收件箱 (12)</li><li>星标邮件</li><li>已发送</li><li>草稿箱</li></ul></aside>
            <main><div id="real-mail"></div></main>
          </div></body></html>`,
      });
    });
    await mail.goto('https://exmail.qq.com/cgi-bin/frame_html', { waitUntil: 'domcontentloaded' });
    await mail.waitForSelector('[data-ld-mail-folder-entry="1"]');
    await mail.click('[data-ld-mail-folder-entry="1"]');
    await mail.waitForSelector('#ld-mail-embedded-root [data-ld-part="topic-row"]');
    await mail.waitForTimeout(300);
    await snap(mail, 'mail-embedded.png');
    await mail.close();

    // ── 7. Standalone Preact Themes (Lark / Word / Excel / WeCom / Terminal) ─
    const forum = await context.newPage();
    await forum.setViewportSize({ width: 1440, height: 900 });
    await forum.goto('https://linux.do/', { waitUntil: 'domcontentloaded' });

    const setTheme = async (themeId, rootSel) => {
      await panel.evaluate(async (tid) => {
        await chrome.runtime.sendMessage({ type: 'LD_SET_THEME', themeId: tid });
      }, themeId);
      await forum.waitForSelector(`${rootSel} [data-ld-part="topic-row"]`, { timeout: 8000 });
      await forum.waitForTimeout(300);
    };

    // Lark topic light
    await setTheme('lark', '#ld-lark-root');
    await forum.click('#ld-lark-root [data-ld-part="topic-row"]');
    await forum.waitForSelector('#ld-lark-root [data-ld-part="article-title"]');
    await forum.waitForTimeout(350);
    await snap(forum, 'lark-topic-light.png');

    // Word topic light (reload to reset route cleanly to feed then open topic)
    await forum.goto('https://linux.do/', { waitUntil: 'domcontentloaded' });
    await setTheme('word', '#ld-word-root');
    await forum.click('#ld-word-root [data-ld-part="topic-row"]');
    await forum.waitForSelector('#ld-word-root [data-ld-part="article-title"]');
    await forum.waitForTimeout(350);
    await snap(forum, 'word-topic-light.png');

    // Excel list (full-viewport 34-row gridlines)
    await forum.goto('https://linux.do/', { waitUntil: 'domcontentloaded' });
    await setTheme('excel', '#ld-excel-root');
    await forum.waitForSelector('#ld-excel-root .ld-excel-empty-row');
    await forum.waitForTimeout(300);
    await snap(forum, 'excel-list-tencent.png');

    // WeCom split light (list + active topic with PollCard)
    await forum.goto('https://linux.do/', { waitUntil: 'domcontentloaded' });
    await setTheme('wecom', '#ld-wecom-root');
    await forum.click('#ld-wecom-root [data-ld-part="topic-row"]');
    await forum.waitForSelector('#ld-wecom-root [data-ld-part="article-title"]');
    await forum.waitForTimeout(350);
    await snap(forum, 'wecom-split-light.png');

    // Terminal TUI (1280x800 @ 2x = 2560x1600)
    await forum.goto('https://linux.do/', { waitUntil: 'domcontentloaded' });
    await forum.setViewportSize({ width: 1280, height: 800 });
    const cdpForum = await context.newCDPSession(forum);
    await cdpForum.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await setTheme('terminal', '#ld-term-root');
    await forum.click('#ld-term-root .ld-term-tab:has-text("claude")');
    await forum.waitForTimeout(300);
    await snap(forum, 'terminal-list-claude.png');

    await forum.click('#ld-term-root .ld-term-tab:has-text("codex")');
    await forum.waitForTimeout(300);
    await snap(forum, 'terminal-list-codex.png');

    await forum.click('#ld-term-root .ld-term-tab:has-text("claude")');
    await forum.waitForTimeout(250);
    await forum.click('#ld-term-root [data-ld-part="topic-row"]');
    await forum.waitForSelector('#ld-term-root [data-ld-part="article-title"]');
    await forum.waitForTimeout(250);
    await forum.evaluate(() => {
      const el = document.querySelector('#ld-term-root .ld-term-viewport');
      if (el) el.scrollTop = 340;
    });
    await forum.waitForTimeout(200);
    await snap(forum, 'terminal-topic-claude.png');

    await forum.click('#ld-term-root .ld-term-tab:has-text("codex")');
    await forum.waitForTimeout(200);
    await forum.evaluate(() => {
      const el = document.querySelector('#ld-term-root .ld-term-viewport');
      if (el) el.scrollTop = 340;
    });
    await forum.waitForTimeout(200);
    await snap(forum, 'terminal-topic-codex.png');

    await forum.click('#ld-term-root .ld-term-tab:has-text("nvim")');
    await forum.waitForTimeout(200);
    await forum.evaluate(() => {
      const el = document.querySelector('#ld-term-root .ld-term-viewport');
      if (el) el.scrollTop = 0;
    });
    await forum.waitForTimeout(200);
    await snap(forum, 'terminal-topic-nvim.png');

    console.log(`\n[capture-showcase] Captured ${saved.length} screenshots in docs/screenshots/showcase/`);
  } finally {
    await context.close();
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

main().catch((err) => {
  console.error('[capture-showcase] FAILED:', err);
  process.exit(1);
});
