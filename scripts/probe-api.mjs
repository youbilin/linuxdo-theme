#!/usr/bin/env node
/**
 * Live API probe for the shared SDK.
 *
 * Connects to a Chrome you already started with `--remote-debugging-port=9222`
 * and a logged-in LINUX DO session, then exercises the exact Discourse
 * endpoints the SDK depends on and reports the shape of each response.
 *
 *   node scripts/probe-api.mjs
 *   node scripts/probe-api.mjs --cdp=http://localhost:9222 --json
 *   node scripts/probe-api.mjs --only=session,feed,topic
 *   node scripts/probe-api.mjs --url=https://linux.do/latest
 *
 * The probe never writes to the site: every call is a GET. Write endpoints are
 * only checked for presence (CSRF token + status of a preflight), never fired.
 */
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const globalModules = resolve(process.env.APPDATA || '', 'npm', 'node_modules');
const require = createRequire(globalModules + '/');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const cdp = flag('cdp', 'http://localhost:9222');
const targetUrl = flag('url', 'https://linux.do/latest');
const jsonOnly = args.includes('--json');
const only = flag('only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function loadPlaywright() {
  const candidates = [
    globalModules + '/@playwright/cli/node_modules/playwright',
    globalModules + '/playwright',
    resolve(repoRoot, 'node_modules/playwright'),
  ];
  let lastError;
  for (const candidate of candidates) {
    try {
      return createRequire(candidate + '/')('playwright');
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`找不到 playwright，已尝试:\n  ${candidates.join('\n  ')}\n最后错误: ${lastError?.message}`);
}

const { chromium } = loadPlaywright();

const browser = await chromium.connectOverCDP(cdp);
const context = browser.contexts()[0];
if (!context) throw new Error('CDP 会话里没有浏览器上下文');

let page = context.pages().find((p) => /linux\.do/.test(p.url()) && p.url().startsWith('https://linux.do'));
if (!page) {
  page = await context.newPage();
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
} else if (!page.url().startsWith('https://linux.do')) {
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
}

const results = [];
const record = (name, data) => {
  results.push({ name, ...data });
  if (!jsonOnly) {
    const flagText = data.ok ? 'ok  ' : 'FAIL';
    console.log(`${flagText}  ${name.padEnd(28)} ${data.summary}`);
    for (const note of data.notes || []) console.log(`        · ${note}`);
  }
};

/**
 * Runs inside the page so cookies, CSRF meta and same-origin fetch all behave
 * exactly like the userscript does after GM fallback.
 */
const probe = async (spec) => {
  return page.evaluate(async (plan) => {
    const out = {};
    const meta = (name) => document.querySelector(`meta[name="${name}"]`)?.content || null;

    const readJson = async (path) => {
      const res = await fetch(path, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      const text = await res.text();
      let body = null;
      try {
        body = JSON.parse(text);
      } catch {
        body = { __nonJson: text.slice(0, 180) };
      }
      return { status: res.status, contentType: res.headers.get('content-type'), body };
    };

    out.env = {
      url: location.href,
      title: document.title,
      generator: meta('generator'),
      csrfMeta: Boolean(meta('csrf-token')),
      loggedIn: document.body.classList.contains('logged-in'),
      viewport: { w: innerWidth, h: innerHeight },
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    };

    for (const step of plan) {
      try {
        if (step.kind === 'json') {
          const res = await readJson(step.path);
          out[step.key] = { status: res.status, contentType: res.contentType, body: res.body };
        } else if (step.kind === 'csrf') {
          const res = await readJson('/session/csrf.json');
          out[step.key] = { status: res.status, body: res.body };
        }
      } catch (error) {
        out[step.key] = { error: String(error) };
      }
    }
    return out;
  }, spec);
};

const allSteps = [
  { key: 'csrf', kind: 'csrf' },
  { key: 'session', kind: 'json', path: '/session/current.json' },
  { key: 'site', kind: 'json', path: '/site.json' },
  { key: 'latest', kind: 'json', path: '/latest.json' },
  { key: 'top', kind: 'json', path: '/top.json?period=daily' },
  { key: 'categories', kind: 'json', path: '/categories.json' },
  { key: 'notifications', kind: 'json', path: '/notifications.json?limit=5' },
];

const steps = only.length === 0 ? allSteps : allSteps.filter((s) => only.includes(s.key));

const data = await probe(steps);

// ── Environment ────────────────────────────────────────────────────────────
record('environment', {
  ok: Boolean(data.env?.generator?.toLowerCase().includes('discourse')),
  summary: `${data.env.title} · ${data.env.url}`,
  notes: [
    `logged-in: ${data.env.loggedIn}`,
    `csrf meta: ${data.env.csrfMeta}`,
    `viewport: ${data.env.viewport.w}×${data.env.viewport.h}`,
  ],
});

// ── CSRF ───────────────────────────────────────────────────────────────────
if (data.csrf && !data.csrf.error) {
  record('session/csrf.json', {
    ok: data.csrf.status === 200 && typeof data.csrf.body?.csrf === 'string',
    summary: `HTTP ${data.csrf.status} · csrf=${data.csrf.body?.csrf ? `${data.csrf.body.csrf.slice(0, 8)}…` : 'missing'}`,
  });
}

// ── Session ────────────────────────────────────────────────────────────────
if (data.session && !data.session.error) {
  const user = data.session.body?.current_user;
  record('session/current.json', {
    ok: data.session.status === 200,
    summary: user
      ? `HTTP ${data.session.status} · @${user.username} TL${user.trust_level}`
      : `HTTP ${data.session.status} · 未登录`,
    notes: user
      ? [
          `keys: ${Object.keys(user).slice(0, 12).join(', ')}`,
          `unread: all=${user.all_unread_notifications_count ?? 0} pm=${user.new_personal_messages_notifications_count ?? 0}`,
          `can_chat=${user.can_chat} can_create_topic=${user.can_create_topic}`,
        ]
      : [`body keys: ${Object.keys(data.session.body || {}).join(', ') || '(empty)'}`],
  });
}

// ── Site ───────────────────────────────────────────────────────────────────
if (data.site && !data.site.error) {
  const b = data.site.body || {};
  record('site.json', {
    ok: data.site.status === 200,
    summary: `HTTP ${data.site.status} · ${b.categories?.length ?? 0} 顶层分类 · ${b.users?.length ?? 0} 在线用户`,
    notes: [
      `top-level keys: ${Object.keys(b).slice(0, 14).join(', ')}`,
      `filters: ${(b.filters || []).join(', ') || '(none)'}`,
      `reactions: ${JSON.stringify(b.reactions || null).slice(0, 90)}`,
    ],
  });
}

// ── Feed ───────────────────────────────────────────────────────────────────
for (const key of ['latest', 'top']) {
  const feed = data[key];
  if (!feed || feed.error) continue;
  const topics = feed.body?.topic_list?.topics || [];
  const first = topics[0] || {};
  record(`${key}.json`, {
    ok: feed.status === 200 && topics.length > 0,
    summary: `HTTP ${feed.status} · ${topics.length} topics · more=${feed.body?.topic_list?.more_topics_url ? 'yes' : 'no'}`,
    notes: [
      `topic keys: ${Object.keys(first).slice(0, 16).join(', ') || '(none)'}`,
      first.id
        ? `sample: #${first.id} unread=${first.unread_posts ?? 0}/${first.new_posts ?? 0} unseen=${first.unseen} pinned=${first.pinned}`
        : 'no sample topic',
    ],
  });
}

// ── Categories ─────────────────────────────────────────────────────────────
if (data.categories && !data.categories.error) {
  const list = data.categories.body?.category_list?.categories || [];
  record('categories.json', {
    ok: data.categories.status === 200 && list.length > 0,
    summary: `HTTP ${data.categories.status} · ${list.length} 个顶层分类`,
    notes: [
      `first: ${list[0]?.name} (id=${list[0]?.id}, children=${list[0]?.subcategory_ids?.length ?? 0})`,
      `keys: ${Object.keys(list[0] || {}).slice(0, 12).join(', ')}`,
    ],
  });
}

// ── Notifications ──────────────────────────────────────────────────────────
if (data.notifications && !data.notifications.error) {
  const list = data.notifications.body?.notifications || [];
  record('notifications.json', {
    ok: data.notifications.status === 200,
    summary: `HTTP ${data.notifications.status} · ${list.length} 条`,
    notes: list.length > 0 ? [`types: ${[...new Set(list.map((n) => n.notification_type))].join(', ')}`] : [],
  });
}

// ── Topic detail (needs a real id from the feed) ────────────────────────────
let sampleTopic = null;
if (steps.some((s) => s.key === 'latest') && data.latest?.body?.topic_list?.topics?.length) {
  const t = data.latest.body.topic_list.topics[0];
  const detail = await page.evaluate(async (id) => {
    const res = await fetch(`/t/${id}.json`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  }, t.id);
  const posts = detail.body?.post_stream?.posts || [];
  sampleTopic = { status: detail.status, body: detail.body, posts };
  record(`t/${t.id}.json`, {
    ok: detail.status === 200 && posts.length > 0,
    summary: `HTTP ${detail.status} · ${detail.body?.title?.slice(0, 28)} · ${posts.length} posts loaded / ${detail.body?.posts_count} total`,
    notes: [
      `post keys: ${Object.keys(posts[0] || {}).slice(0, 14).join(', ')}`,
      `stream: ${(detail.body?.post_stream?.stream || []).length} ids`,
      `actions: bookmarked=${detail.body?.bookmarked} can_create_post=${detail.body?.can_create_post}`,
      `has cooked: ${Boolean(posts[0]?.cooked)} · has raw: ${Boolean(posts[0]?.raw)}`,
    ],
  });
}

// ── Load-more pagination shape ─────────────────────────────────────────────
const moreUrl = data.latest?.body?.topic_list?.more_topics_url;
if (moreUrl) {
  const more = await page.evaluate(async (url) => {
    const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  }, moreUrl);
  record('latest.json (page 2)', {
    ok: more.status === 200,
    summary: `HTTP ${more.status} · ${more.body?.topic_list?.topics?.length ?? 0} topics · next=${more.body?.topic_list?.more_topics_url ? 'yes' : 'no'}`,
    notes: [`more_topics_url: ${moreUrl}`],
  });
}

// ── Cross-origin ecosystem (GM-only surface) ───────────────────────────────
const eco = await page.evaluate(async () => {
  const targets = ['https://credit.linux.do/api/balance', 'https://connect.linux.do/api/profile'];
  const out = {};
  for (const url of targets) {
    try {
      const res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
      out[url] = { status: res.status, type: res.headers.get('content-type') };
    } catch (error) {
      out[url] = { error: String(error) };
    }
  }
  return out;
});
const ecoOk = Object.values(eco).some((r) => r.status && r.status < 400);
record('ecosystem (cross-origin)', {
  ok: true,
  summary: Object.entries(eco)
    .map(([url, r]) => `${new URL(url).host}${new URL(url).pathname}=${r.status ?? 'err'}`)
    .join(' · '),
  notes: ecoOk ? [] : ['同源 fetch 被跨域拦截属预期；产物走 GM_xmlhttpRequest'],
});

const report = {
  cdp,
  generatedAt: new Date().toISOString(),
  environment: data.env,
  checks: results,
  sampleTopicId: sampleTopic?.body?.id ?? null,
};

if (jsonOnly) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n[probe-api] ${results.length - failed.length}/${results.length} 通过`);
  if (failed.length > 0) {
    console.log(`失败: ${failed.map((f) => f.name).join(', ')}`);
    process.exitCode = 1;
  }
}

await browser.close().catch(() => {});
// connectOverCDP().close() would kill the user's browser; detach instead.
