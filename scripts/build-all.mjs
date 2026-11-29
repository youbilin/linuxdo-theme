#!/usr/bin/env node
/**
 * Build every discovered theme (or a subset via --theme=<id>), then enforce a
 * per-theme bundle budget so the shared layer cannot silently bloat.
 *
 *   npm run build
 *   npm run build -- --theme=apple-ui
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { findTheme, formatBytes, listThemes, repoRoot } from './themes.mjs';

const DEFAULT_BUDGET = { raw: 320 * 1024, gzip: 96 * 1024 };
const runTheme = join(repoRoot, 'scripts', 'run-theme.mjs');

const args = process.argv.slice(2);
const only = args.find((arg) => arg.startsWith('--theme='))?.slice('--theme='.length);
const skipTypecheck = args.includes('--skip-typecheck');

const themes = only ? [findTheme(only)] : listThemes();
if (themes.length === 0) {
  console.error('[build-all] 没有发现任何主题。');
  process.exit(1);
}

function run(task, theme) {
  const childArgs = [runTheme, task, theme.id];
  if (skipTypecheck && task === 'build') childArgs.push('--skip-typecheck');
  const result = spawnSync(process.execPath, childArgs, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error) {
    console.error(`[build-all] ${theme.id}: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

const results = [];
let failed = false;

for (const theme of themes) {
  console.log(`\n[build-all] ▶ ${theme.id} v${theme.version}`);
  const status = run('build', theme);
  if (status !== 0) {
    failed = true;
    results.push({ theme: theme.id, status: 'BUILD FAILED' });
    continue;
  }

  const distPath = resolve(theme.root, theme.dist);
  if (!existsSync(distPath)) {
    failed = true;
    results.push({ theme: theme.id, status: `MISSING ${theme.dist}` });
    continue;
  }
  const raw = statSync(distPath).size;
  const gzip = gzipSync(readFileSync(distPath)).length;
  const budget = {
    raw: Number(theme.budget.raw) || DEFAULT_BUDGET.raw,
    gzip: Number(theme.budget.gzip) || DEFAULT_BUDGET.gzip,
  };
  const over = raw > budget.raw || gzip > budget.gzip;
  if (over) failed = true;
  results.push({
    theme: theme.id,
    status: over ? 'OVER BUDGET' : 'ok',
    raw,
    gzip,
    budget,
  });
}

console.log('\n[build-all] 构建汇总');
for (const item of results) {
  if (item.raw) {
    console.log(
      `  ${item.theme.padEnd(18)} ${item.status.padEnd(12)} raw ${formatBytes(item.raw).padStart(9)} / ${formatBytes(item.budget.raw)}   gzip ${formatBytes(item.gzip).padStart(8)} / ${formatBytes(item.budget.gzip)}`,
    );
  } else {
    console.log(`  ${item.theme.padEnd(18)} ${item.status}`);
  }
}

process.exit(failed ? 1 : 0);
