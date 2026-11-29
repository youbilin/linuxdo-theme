#!/usr/bin/env node
/**
 * Second-pass probe: the endpoints and fields the SDK's richer features depend
 * on, plus a live mount test of the built userscript.
 *
 *   node scripts/probe-api.mjs                    # baseline contract
 *   node scripts/probe-deep.mjs                   # reactions, chat, tags, search…
 *   node scripts/probe-deep.mjs --mount=apple-ui   # inject dist/*.user.js too
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const globalModules = resolve(process.env.APPDATA || '', 'npm', 'node_modules');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const cdp = flag('cdp', 'http://localhost:9222');
const mountTheme = flag('mount', '');
const jsonOnly = args.includes('--json');

function loadPlaywright() {
  for (const candidate of [
    globalModules + '/@playwright/cli/node_modules/playwright',
    globalModules + '/playwright',
    resolve(repoRoot, 'node_modules/playwright'),
  ]) {
    try {
      return createRequire(candidate + '/')('playwright');
    } catch {
      /* try next */
    }
  }
  throw new Error('找不到 playwright');
}

const { chromium } = loadPlaywright();
const browser = await chromium.connectOverCDP(cdp);
const context = browser.contexts()[0];
const page =
  context.pages().find((p) => p.url().startsWith('https://linux.do')) ||
  (await context.newPage());
if (!page.url().startsWith('https://linux.do')) {
  await page.goto('https://linux.do/latest', { waitUntil: 'domcontentloaded', timeout: 45_000 });
}

const results = [];
const record = (name, ok, summary, notes = []) => {
  results.push({ name, ok, summary, notes });
  if (jsonOnly) return;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name.padEnd(30)} ${summary}`);
  for (const note of notes) console.log(`        · ${note}`);
};

const out = await page.evaluate(async () => {
  const get = async (path) => {
    const res = await fetch(path, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const text = await res.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = { __nonJson: text.slice(0, 160) };
    }
    return { status: res.status, type: res.headers.get('content-type'), body };
  };

  const res = {};
  // Where the enabled reaction set actually lives.
  res.site = await get('/site.json');
  res.session = await get('/session/current.json');
  res.tags = await get('/tags.json');
  res.search = await get('/search.json?q=linux');
  res.chatChannels = await get('/chat/api/channels');
  res.user = null;
  const username = res.session.body?.current_user?.username;
  if (username) {
    res.user = await get(`/u/${encodeURIComponent(username)}.json`);
    res.bookmarks = await get(`/u/${encodeURIComponent(username)}/bookmarks.json`);
  }
  res.latest = await get('/latest.json');
  return res;
});

// ── Reactions configuration ─────────────────────────────────────────────────
const siteBody = out.site.body || {};
const reactionSources = {
  'site.json → reactions': siteBody.reactions,
  'site.json → discourse_reactions': siteBody.discourse_reactions,
  'site.json → enabled_reactions': siteBody.enabled_reactions,
};
const reactionKeys = Object.entries(reactionSources).filter(([, v]) => v != null);
record(
  'reactions 配置来源',
  true,
  reactionKeys.length > 0
    ? reactionKeys.map(([k]) => k).join(', ')
    : 'site.json 未暴露 reactions，需从 /plugins 或 post actions 派生',
  [
    `site.json 顶层含 reactions 字样: ${Object.keys(siteBody).filter((k) => /reaction/i.test(k)).join(', ') || '(none)'}`,
  ]
);

// ── Tags ───────────────────────────────────────────────────────────────────
const tagList = out.tags.body?.tags || [];
record('tags.json', out.tags.status === 200, `HTTP ${out.tags.status} · ${tagList.length} 个标签`, [
  tagList.length ? `sample: ${tagList.slice(0, 5).map((t) => `${t.name}(${t.count})`).join(', ')}` : '',
].filter(Boolean));

// ── Search ─────────────────────────────────────────────────────────────────
const searchTopics = out.search.body?.topics || [];
record('search.json', out.search.status === 200, `HTTP ${out.search.status} · ${searchTopics.length} 结果`, [
  searchTopics.length ? `tags/posts 也在响应中: ${Object.keys(out.search.body).join(', ')}` : '',
  searchTopics.length ? `sample: ${searchTopics[0].title?.slice(0, 30)}` : '',
].filter(Boolean));

// ── Chat ───────────────────────────────────────────────────────────────────
const channels = out.chatChannels.body?.public_channels || out.chatChannels.body?.channels || [];
record(
  'chat/api/channels',
  out.chatChannels.status === 200,
  `HTTP ${out.chatChannels.status} · ${Array.isArray(channels) ? channels.length : 0} 频道`,
  [
    `body keys: ${Object.keys(out.chatChannels.body || {}).join(', ') || '(empty)'}`,
    Array.isArray(channels) && channels[0]
      ? `channel keys: ${Object.keys(channels[0]).slice(0, 12).join(', ')}`
      : '',
  ].filter(Boolean)
);

// ── User profile ───────────────────────────────────────────────────────────
if (out.user) {
  const u = out.user.body?.user || {};
  record('u/{username}.json', out.user.status === 200, `HTTP ${out.user.status} · @${u.username} TL${u.trust_level}`, [
    `keys: ${Object.keys(u).slice(0, 12).join(', ')}`,
    `stats: topics=${u.topic_count} posts=${u.post_count} likes_given=${u.likes_given} likes_received=${u.likes_received}`,
  ]);
}

// ── Bookmarks ──────────────────────────────────────────────────────────────
if (out.bookmarks) {
  const list = out.bookmarks.body?.user_bookmark_list?.bookmarks || [];
  record('bookmarks.json', out.bookmarks.status === 200, `HTTP ${out.bookmarks.status} · ${list.length} 条`, [
    `body keys: ${Object.keys(out.bookmarks.body || {}).join(', ') || '(empty)'}`,
    list[0] ? `bookmark keys: ${Object.keys(list[0]).slice(0, 10).join(', ')}` : '',
  ].filter(Boolean));
}

// ── Topic detail: bookmarked flag + can_create_post ────────────────────────
const sampleId = out.latest.body?.topic_list?.topics?.[0]?.id;
if (sampleId) {
  const detail = await page.evaluate(async (id) => {
    const res = await fetch(`/t/${id}.json`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  }, sampleId);
  const b = detail.body || {};
  record('topic detail 字段', detail.status === 200, `#${sampleId} · ${b.posts_count} 楼`, [
    `can_create_post: ${JSON.stringify(b.can_create_post)}`,
    `bookmarked: ${JSON.stringify(b.bookmarked)} · bookmarks: ${JSON.stringify(b.bookmarks ?? null)}`,
    `details 里的 can_*: ${Object.keys(b.details || {}).filter((k) => k.startsWith('can_')).join(', ') || '(none)'}`,
    `accepted_answer 等插件字段: ${Object.keys(b).filter((k) => /solved|answer|vote/i.test(k)).join(', ') || '(none)'}`,
  ]);
}

// ── Mount test ─────────────────────────────────────────────────────────────
if (mountTheme) {
  const manifest = JSON.parse(readFileSync(join(repoRoot, 'themes', mountTheme, 'theme.json'), 'utf8'));
  const bundle = readFileSync(join(repoRoot, 'themes', mountTheme, manifest.dist), 'utf8');
  const before = await page.evaluate(() => ({
    mountPresent: Boolean(document.querySelector('[data-ld-theme-root]')),
    scrollPresent: Boolean(document.querySelector('[data-ld-scroller]')),
  }));

  await page.evaluate((code) => {
    // Same injection path as dev-inject.mjs: no userscript manager in play.
    new Function(code)();
  }, bundle);

  await page.waitForTimeout(3200);

  const after = await page.evaluate(() => {
    const root = document.querySelector('[data-ld-theme-root]');
    const scroller = document.querySelector('[data-ld-scroller]');
    const prefixed = root ? root.id : null;
    return {
      mountPresent: Boolean(root),
      scrollPresent: Boolean(scroller),
      rootId: prefixed,
      scrollClass: scroller?.className || null,
      rows: document.querySelectorAll('[role="link"]').length,
      title: document.title,
      htmlClasses: document.documentElement.className,
      dataScrolled: root?.getAttribute('data-scrolled') ?? null,
    };
  });

  record(
    '挂载：data-ld-theme-root',
    after.mountPresent,
    after.mountPresent ? `#${after.rootId}` : '未找到根节点',
    [`注入前: ${JSON.stringify(before)}`]
  );
  record(
    '挂载：data-ld-scroller',
    after.scrollPresent,
    after.scrollPresent ? `.${after.scrollClass}` : '未找到滚动容器',
    [`列表行数: ${after.rows} · title: ${after.title.slice(0, 40)}`]
  );
  record(
    '挂载：useDocumentChrome 写 data-scrolled',
    after.dataScrolled !== null,
    `data-scrolled=${JSON.stringify(after.dataScrolled)}`,
    [`html.class: ${after.htmlClasses}`]
  );
}

const failed = results.filter((r) => !r.ok);
if (jsonOnly) {
  console.log(JSON.stringify({ checks: results }, null, 2));
} else {
  console.log(`\n[probe-deep] ${results.length - failed.length}/${results.length} 通过`);
  if (failed.length) {
    console.log(`失败: ${failed.map((r) => r.name).join(', ')}`);
    process.exitCode = 1;
  }
}
