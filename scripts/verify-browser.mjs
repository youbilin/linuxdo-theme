#!/usr/bin/env node
/**
 * Runs every browser acceptance script for one theme and reports one verdict.
 *
 *   node scripts/verify-browser.mjs
 *   node scripts/verify-browser.mjs --theme=apple-ui
 *   node scripts/verify-browser.mjs --theme=apple-ui --only=a11y,smoke
 *   node scripts/verify-browser.mjs --theme=apple-ui --out=docs/tmp/browser
 *   node scripts/verify-browser.mjs --allow-blocked      # exit 0 even if env blocked a check
 *
 * Why this exists
 * ---------------
 * The three scripts used to be run by hand, and each printed a wall of JSON that
 * a human had to read. Nothing aggregated them, so "did the browser checks pass"
 * had no single answer — and before the rewrite, nothing could fail anyway.
 *
 * This runner:
 *   · executes inject → smoke → a11y in that order (cheap checks fail fast)
 *   · parses each child's JSON report instead of trusting its exit code alone
 *   · prints a compact table plus the failing check ids
 *   · exits 1 on any failure, or on `blocked` checks unless --allow-blocked
 *
 * CI runs this against a hosted instance; locally it runs against the operator's
 * logged-in Chrome on port 9222.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, repoRoot, loadTheme } from './lib/harness.mjs';

const args = parseArgs();
const themeId = args.one('theme', 'apple-ui');
const allowBlocked = args.flag('allow-blocked');
const outDir = args.one('out', '');
const only = args.one('only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// Forward connection and gate flags to every child script so callers do not
// have to set environment variables for --cdp / --url / --strict-optional.
const forwarded = [];
if (args.one('cdp', '')) forwarded.push(`--cdp=${args.one('cdp')}`);
if (args.one('url', '')) forwarded.push(`--url=${args.one('url')}`);
if (args.one('shell-timeout', '')) forwarded.push(`--shell-timeout=${args.one('shell-timeout')}`);
if (args.flag('strict-optional')) forwarded.push('--strict-optional');

const SCRIPTS = [
  { key: 'inject', file: 'dev-inject.mjs', label: '挂载与几何', extra: ['--no-shot'] },
  { key: 'smoke', file: 'dev-smoke.mjs', label: '交互与响应式' },
  { key: 'a11y', file: 'dev-a11y.mjs', label: '对比度与焦点' },
];

let theme;
try {
  theme = loadTheme(themeId);
} catch (error) {
  console.error(`[verify:browser] ${error.message}`);
  process.exit(1);
}

const selected = only.length > 0 ? SCRIPTS.filter((s) => only.includes(s.key)) : SCRIPTS;
if (selected.length === 0) {
  console.error(`[verify:browser] --only 没有匹配任何脚本: ${only.join(',')}`);
  process.exit(1);
}

const results = [];

for (const spec of selected) {
  const started = Date.now();
  const child = spawnSync(
    process.execPath,
    [join(repoRoot, 'scripts', spec.file), `--theme=${themeId}`, ...forwarded, ...(spec.extra || [])],
    { cwd: repoRoot, encoding: 'utf8', timeout: 10 * 60 * 1000 }
  );

  const stdout = child.stdout || '';
  const durationMs = Date.now() - started;

  // Each script prints exactly one JSON object; isolate it from any stray logs.
  let report = null;
  const first = stdout.indexOf('{');
  const last = stdout.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try {
      report = JSON.parse(stdout.slice(first, last + 1));
    } catch {
      report = null;
    }
  }

  if (!report) {
    results.push({
      key: spec.key,
      label: spec.label,
      status: 'crashed',
      durationMs,
      exitCode: child.status,
      failures: [child.stderr?.trim().split('\n').slice(-3).join(' / ') || '无输出'],
      blocked: [],
      pass: 0,
    });
    continue;
  }

  const failures = report.checks
    .filter((c) => c.status === 'fail')
    .map((c) => `${c.id}: ${c.detail}`);
  const blocked = report.checks
    .filter((c) => c.status === 'blocked')
    .map((c) => `${c.id}: ${c.detail}`);
  const skipped = report.checks
    .filter((c) => c.status === 'skip')
    .map((c) => `${c.id}: ${c.detail}`);

  results.push({
    key: spec.key,
    label: spec.label,
    status: failures.length > 0 ? 'fail' : blocked.length > 0 ? 'blocked' : 'pass',
    durationMs,
    exitCode: child.status,
    pass: report.checks.filter((c) => c.status === 'pass').length,
    failures,
    blocked,
    skipped,
    environment: report.environment || null,
  });
}

/* ── report ──────────────────────────────────────────────────────────────── */

const failed = results.filter((r) => r.status === 'fail' || r.status === 'crashed');
const blocked = results.filter((r) => r.status === 'blocked');
const totalPass = results.reduce((n, r) => n + r.pass, 0);

const pad = (s, n) => String(s).padEnd(n);
const ICON = { pass: '✓', fail: '✗', blocked: '!', crashed: '✗' };

console.log(`\n[verify:browser] ${theme.id} v${theme.version}`);
console.log(`  ${pad('检查', 22)}${pad('结果', 10)}${pad('通过', 8)}耗时`);
for (const r of results) {
  console.log(
    `  ${pad(r.label, 22)}${pad(`${ICON[r.status]} ${r.status}`, 10)}${pad(r.pass, 8)}${(r.durationMs / 1000).toFixed(1)}s`
  );
}

for (const r of [...failed, ...blocked]) {
  if (r.status === 'crashed') {
    console.log(`\n  ${r.label} 崩溃:`);
    for (const line of r.failures) console.log(`    - ${line}`);
    continue;
  }
  if (r.failures.length > 0) {
    console.log(`\n  ${r.label} 失败 ${r.failures.length} 项:`);
    for (const line of r.failures) console.log(`    - ${line}`);
  }
  if (r.blocked?.length > 0) {
    console.log(`\n  ${r.label} 被环境阻塞 ${r.blocked.length} 项:`);
    for (const line of r.blocked) console.log(`    - ${line}`);
  }
  if (r.skipped?.length > 0) {
    console.log(`\n  ${r.label} 跳过 ${r.skipped.length} 项（主题未实现该能力）:`);
    for (const line of r.skipped) console.log(`    - ${line}`);
  }
}

if (blocked.length > 0 && failed.length === 0) {
  console.log(
    `\n  提示: 有 ${blocked.length} 个脚本因环境受限（限流/未登录/挑战页）未能完成全部检查。` +
      `\n  稍后重跑，或加 --allow-blocked 让本步骤通过。`
  );
}

const ok = failed.length === 0 && (allowBlocked || blocked.length === 0);
console.log(
  `\n[verify:browser] ${ok ? '通过' : '未通过'} — ${totalPass} 项检查通过，` +
    `${failed.length} 个脚本失败，${blocked.length} 个被阻塞\n`
);

if (outDir) {
  const dir = join(repoRoot, outDir);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${theme.id}-browser-report.json`);
  writeFileSync(
    file,
    JSON.stringify(
      {
        theme: { id: theme.id, version: theme.version },
        ok,
        generatedAt: new Date().toISOString(),
        results,
      },
      null,
      2
    ),
    'utf8'
  );
  console.log(`[verify:browser] 报告: ${file}\n`);
}

process.exit(ok ? 0 : 1);
