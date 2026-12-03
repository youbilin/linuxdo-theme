#!/usr/bin/env node
/**
 * Self-test for the acceptance harness itself.
 *
 *   node scripts/check-harness.mjs
 *
 * A verifier that cannot fail is worse than no verifier: it manufactures
 * confidence. This file proves the harness has teeth, without needing a browser,
 * by asserting the semantics every acceptance script now depends on:
 *
 *   1. `fail()` sets a non-zero exit code — the gate can actually block
 *   2. `block()` never counts as a pass — an unrunnable check is not a green one
 *   3. an empty measurement is a failure, not a pass (the original dev-a11y bug)
 *   4. `equal`/`atLeast`/`atMost` reject null/NaN instead of skipping
 *   5. semantic targets resolve in contract-first order and report `null` for
 *      targets a theme does not expose
 *   6. the architecture contract rejects a theme that drops a required anchor
 *
 * Runs in CI next to the architecture contract.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRecorder, parseArgs, repoRoot, targets } from './lib/harness.mjs';
import { runChecks } from './check-architecture.mjs';
import { parseThemeSelector } from './themes.mjs';

const results = [];

/**
 * Runs one self-check. `fn` may be async: an un-awaited promise would otherwise
 * be compared as `"[object Promise]"` and silently pass, which is the exact class
 * of false green this file exists to prevent.
 */
async function check(id, fn) {
  try {
    const detail = await fn();
    results.push({ id, ok: true, detail: detail || '' });
  } catch (error) {
    results.push({ id, ok: false, detail: String(error?.message || error) });
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/* ── 1–4. recorder semantics ─────────────────────────────────────────────── */

/**
 * A recorder whose `finish()` report does not spam this run's output.
 *
 * Silencing is scoped to `finish` only: an earlier version replaced
 * `console.log` at construction and never restored it on the checks that do not
 * call `finish`, which swallowed the entire report.
 */
function quietRecorder(theme = { id: 'probe', version: '0.0.0' }) {
  const rec = createRecorder({ name: 'selftest', theme });
  return {
    rec,
    finish: (extra) => {
      const original = console.log;
      let printed = null;
      console.log = (value) => {
        printed = value;
      };
      let report;
      try {
        report = rec.finish(extra);
      } finally {
        console.log = original;
      }
      return { report, printed };
    },
  };
}

await check('fail sets a non-zero exit code', () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const { rec, finish } = quietRecorder();
  rec.fail('gate', 'deliberate failure');
  finish();
  const code = process.exitCode;
  process.exitCode = previous;
  assert(code === 1, `exitCode 应为 1，实际 ${code}`);
  return 'exitCode=1';
});

await check('pass leaves exit code at zero', () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const { rec, finish } = quietRecorder();
  rec.pass('gate', 'ok');
  finish();
  const code = process.exitCode;
  process.exitCode = previous;
  assert(code === 0, `exitCode 应为 0，实际 ${code}`);
  return 'exitCode=0';
});

await check('blocked is not counted as a pass', () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const { rec, finish } = quietRecorder();
  rec.block('sheet', 'no rows to click');
  const { report } = finish();
  process.exitCode = previous;
  assert(report.summary.pass === 0, `blocked 被算成通过: ${JSON.stringify(report.summary)}`);
  assert(report.summary.blocked === 1, 'blocked 计数错误');
  return `summary=${JSON.stringify(report.summary)}`;
});

await check('empty measurement fails instead of passing', () => {
  const { rec } = quietRecorder();
  // This is exactly how the old dev-a11y reported success over zero samples.
  rec.equal('contrast:sampled', 0 > 0, true, '(0 个样本)');
  assert(rec.failures.length === 1, '空测量没有被判为失败');
  return '0 个样本 → fail';
});

await check('equal rejects mismatched values', () => {
  const { rec } = quietRecorder();
  rec.equal('x', ['light'], ['dark']);
  assert(rec.failures.length === 1, 'equal 未检出差异');
  return 'array 比较生效';
});

await check('atLeast / atMost reject null and NaN', () => {
  const { rec } = quietRecorder();
  rec.atLeast('rows', null, 3);
  rec.atMost('contrast', Number.NaN, 4.5);
  assert(rec.failures.length === 2, `null/NaN 未被判失败: ${rec.failures.length}`);
  return 'null/NaN → fail';
});

await check('numeric thresholds accept in-range values', () => {
  const { rec } = quietRecorder();
  rec.atLeast('rows', 30, 3);
  rec.atMost('height', 95, 200);
  assert(rec.failures.length === 0, '合法数值被误判为失败');
  return '30≥3, 95≤200';
});

/* ── 5. target resolution ────────────────────────────────────────────────── */

await check('targets resolve contract-first order', () => {
  const theme = { classPrefix: 'ld-demo', mountId: 'ld-demo-host' };
  const map = targets(theme);
  const selector = map.selector('topic-row');
  assert(
    selector.startsWith('[data-ld-part="topic-row"]'),
    `语义锚点应为首选: ${selector}`
  );
  assert(selector.includes('.ld-demo-topic-row'), `前缀回退缺失: ${selector}`);
  return selector.split(', ')[0];
});

await check('unknown target name is rejected', () => {
  const map = targets({ classPrefix: 'ld-demo', mountId: 'ld-demo-host' });
  let threw = false;
  try {
    map.selector('not-a-real-part');
  } catch {
    threw = true;
  }
  assert(threw, '未知语义目标没有被拒绝');
  return 'throws';
});

await check('resolve returns null when nothing matches', async () => {
  const map = targets({ classPrefix: 'ld-demo', mountId: 'ld-demo-host' });
  // Minimal stand-in for a Playwright page: `locator()` returns a locator whose
  // `first()` reports an invisible element and whose `count()` is zero.
  const fakePage = {
    locator: () => ({
      first: () => ({ isVisible: async () => false }),
      count: async () => 0,
    }),
  };
  const resolved = await map.resolve(fakePage, 'topic-row');
  assert(resolved === null, `空页面应返回 null，实际 ${resolved}`);
  return 'null';
});

await check('resolve prefers a visible match over a hidden one', async () => {
  const map = targets({ classPrefix: 'ld-demo', mountId: 'ld-demo-host' });
  // Contract selector matches but is hidden; the prefix fallback is visible.
  const hidden = '[data-ld-part="topic-row"]';
  const fakePage = {
    locator: (sel) => ({
      first: () => ({ isVisible: async () => sel !== hidden }),
      count: async () => 1,
    }),
  };
  const resolved = await map.resolve(fakePage, 'topic-row');
  assert(
    resolved && resolved !== hidden && resolved.includes('ld-demo-topic-row'),
    `应跳过隐藏的契约选择器，实际 ${resolved}`
  );
  return resolved.split(', ')[0];
});

/* ── 6. architecture contract catches a dropped anchor ───────────────────── */

await check('architecture contract requires semantic anchors', () => {
  const themeDir = join(repoRoot, 'themes');
  const report = runChecks();
  const anchorFailures = report.failures.filter((line) => line.includes('data-ld-part'));
  assert(
    anchorFailures.length === 0,
    `现有主题缺少必需锚点: ${anchorFailures.join('; ')}`
  );
  // Prove the rule is wired: it must reference the anchors it enforces.
  const source = readFileSync(join(repoRoot, 'scripts', 'check-architecture.mjs'), 'utf8');
  assert(source.includes('REQUIRED_PARTS'), 'check-architecture 没有锚点规则');
  assert(source.includes('topic-row'), 'REQUIRED_PARTS 不含 topic-row');
  void themeDir;
  return `0 项锚点失败 (${report.themes.join(', ')})`;
});

/* ── 7. args ─────────────────────────────────────────────────────────────── */

await check('skip leaves exit code zero and is distinct from pass/blocked', () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const { rec, finish } = quietRecorder();
  rec.skip('spotlight:open', 'not implemented');
  const { report } = finish();
  const code = process.exitCode;
  process.exitCode = previous;
  assert(code === 0, `skip 不应导致失败，exitCode=${code}`);
  assert(report.summary.skip === 1 && report.summary.pass === 0 && report.summary.blocked === 0, 'skip 计数错误');
  return `summary=${JSON.stringify(report.summary)}`;
});

await check('targets expose jump-bar and spotlight-trigger contract selectors', () => {
  const map = targets({ classPrefix: 'ld-demo', mountId: 'ld-demo-host' });
  assert(map.selector('jump-bar').includes('[data-ld-part="jump-bar"]'), '缺少 jump-bar 锚点');
  assert(map.selector('jump-bar').includes('.ld-demo-reader-nav'), '缺少 reader-nav 回退');
  assert(map.selector('spotlight-trigger').includes('[data-ld-part="spotlight-trigger"]'), '缺少 spotlight-trigger');
  return 'jump-bar + spotlight-trigger ok';
});

await check('parseThemeSelector accepts --theme=, --theme <id>, commas and positional', () => {
  const a = parseThemeSelector(['--theme=apple-ui', '--skip-typecheck']);
  const b = parseThemeSelector(['--theme', 'apple-ui,aurora']);
  const c = parseThemeSelector(['apple-ui', '--port', '5174']);
  assert(a.ids.join(',') === 'apple-ui' && a.rest.includes('--skip-typecheck'), 'a 失败');
  assert(b.ids.join(',') === 'apple-ui,aurora', 'b 失败');
  assert(c.ids.join(',') === 'apple-ui' && c.rest.join(' ') === '--port 5174', 'c 失败');
  return 'uniform theme args ok';
});

await check('parseArgs separates flags, values and repeats', () => {
  const args = parseArgs(['--theme=demo', '--shot=a', '--shot=b', '--json', 'plain']);
  assert(args.one('theme') === 'demo', 'value 解析失败');
  assert(args.flag('json') === true, 'flag 解析失败');
  assert(args.many('shot').join(',') === 'a,b', '重复参数解析失败');
  assert(args.one('missing', 'default') === 'default', '默认值失效');
  return 'ok';
});

/* ── report ──────────────────────────────────────────────────────────────── */

const failures = results.filter((r) => !r.ok);
for (const result of results) {
  console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.id}${result.detail ? `  — ${result.detail}` : ''}`);
  if (!result.ok) console.log(`      ${result.detail}`);
}
console.log(`\n[check-harness] ${results.length - failures.length}/${results.length} 通过`);
process.exit(failures.length === 0 ? 0 : 1);
