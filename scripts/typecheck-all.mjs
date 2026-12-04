#!/usr/bin/env node
/**
 * Typecheck every discovered theme (or a subset via --theme=<id> or positional <id>)
 * with its own tsconfig.
 *
 *   npm run typecheck
 *   npm run typecheck -- --theme=apple-ui
 *   npm run typecheck -- apple-ui
 */
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseThemeSelector, repoRoot, resolveSelectedThemes } from './themes.mjs';

const { ids } = parseThemeSelector(process.argv.slice(2));
const themes = resolveSelectedThemes(ids);
const runTheme = join(repoRoot, 'scripts', 'run-theme.mjs');

if (themes.length === 0) {
  console.error('[typecheck-all] 没有发现任何主题。');
  process.exit(1);
}

function runAsync(theme) {
  return new Promise((resolveRun) => {
    const start = Date.now();
    const child = spawn(process.execPath, [runTheme, 'typecheck', theme.id], {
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

let failed = false;
if (themes.length === 1) {
  const theme = themes[0];
  console.log(`\n[typecheck-all] ▶ ${theme.id}`);
  const result = spawnSync(process.execPath, [runTheme, 'typecheck', theme.id], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (result.error || (result.status ?? 1) !== 0) failed = true;
} else {
  const outcomes = await Promise.all(themes.map(runAsync));
  for (const item of outcomes) {
    console.log(`\n[typecheck-all] ▶ ${item.theme.id} (${item.ms}ms)`);
    if (item.output) console.log(item.output);
    if (item.status !== 0) failed = true;
  }
}

process.exit(failed ? 1 : 0);
