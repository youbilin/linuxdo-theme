#!/usr/bin/env node
/**
 * Build every discovered theme (or a subset via --theme=<id> or positional <id>),
 * then enforce a per-theme bundle budget so the shared layer cannot silently bloat.
 *
 *   npm run build
 *   npm run build -- --theme=apple-ui
 *   npm run build -- apple-ui
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { formatBytes, parseThemeSelector, repoRoot, resolveSelectedThemes } from './themes.mjs';

const DEFAULT_BUDGET = { raw: 320 * 1024, gzip: 96 * 1024 };
const runTheme = join(repoRoot, 'scripts', 'run-theme.mjs');

const { ids, rest } = parseThemeSelector(process.argv.slice(2));
const skipTypecheck = rest.includes('--skip-typecheck');

const themes = resolveSelectedThemes(ids);
if (themes.length === 0) {
  console.error('[build-all] 没有发现任何主题。');
  process.exit(1);
}

function buildArgs(theme) {
  const childArgs = [runTheme, 'build', theme.id];
  if (skipTypecheck) childArgs.push('--skip-typecheck');
  return childArgs;
}

function runAsync(theme) {
  return new Promise((resolveRun) => {
    const start = Date.now();
    const child = spawn(process.execPath, buildArgs(theme), {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
    });
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    child.on('error', (err) => {
      resolveRun({ theme, status: 1, output: err.message, ms: Date.now() - start });
    });
    child.on('close', (code) => {
      resolveRun({ theme, status: code ?? 1, output: output.trim(), ms: Date.now() - start });
    });
  });
}

const outcomes =
  themes.length === 1
    ? (() => {
        const theme = themes[0];
        const start = Date.now();
        console.log(`\n[build-all] ▶ ${theme.id} v${theme.version}`);
        const res = spawnSync(process.execPath, buildArgs(theme), {
          cwd: repoRoot,
          stdio: 'inherit',
        });
        const status = res.error ? 1 : (res.status ?? 1);
        return [{ theme, status, output: '', ms: Date.now() - start }];
      })()
    : await Promise.all(themes.map(runAsync));

const results = [];
let failed = false;

for (const { theme, status, output, ms } of outcomes) {
  if (themes.length > 1) {
    console.log(`\n[build-all] ▶ ${theme.id} v${theme.version} (${ms}ms)`);
    if (output) console.log(output);
  }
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
  if (typeof item.raw === 'number') {
    console.log(
      `  ${item.theme.padEnd(18)} ${item.status.padEnd(12)} raw ${formatBytes(item.raw).padStart(9)} / ${formatBytes(item.budget.raw)}   gzip ${formatBytes(item.gzip).padStart(8)} / ${formatBytes(item.budget.gzip)}`,
    );
  } else {
    console.log(`  ${item.theme.padEnd(18)} ${item.status}`);
  }
}

process.exit(failed ? 1 : 0);
