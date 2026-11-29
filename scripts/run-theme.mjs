#!/usr/bin/env node
/**
 * Shared task runner for one theme.
 *
 *   node scripts/run-theme.mjs <typecheck|build|dev> <theme-id>
 *
 * Uses the locally installed TypeScript / Vite binaries directly instead of
 * shelling out through npm, so it behaves the same on Windows and POSIX.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { findTheme, listThemes, repoRoot } from './themes.mjs';

const [task, themeIdArg] = process.argv.slice(2);
const skipTypecheck = process.argv.includes('--skip-typecheck');
if (!task) {
  console.error('用法: node scripts/run-theme.mjs <typecheck|build|dev> [theme-id]');
  process.exit(1);
}

let themeId = themeIdArg;
if (!themeId) {
  const first = listThemes()[0];
  if (!first) {
    console.error('[run-theme] 没有发现任何主题。');
    process.exit(1);
  }
  themeId = first.id;
  console.log(`[run-theme] 未指定主题，使用 ${themeId}`);
}

const theme = findTheme(themeId);
const tscBin = join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const tsconfig = join(theme.root, 'tsconfig.json');
const viteConfig = join(theme.root, 'vite.config.ts');

if (!existsSync(tscBin)) {
  console.error('[run-theme] 找不到本地 typescript，请先运行 npm install');
  process.exit(1);
}
if ((task === 'build' || task === 'dev') && !existsSync(viteBin)) {
  console.error('[run-theme] 找不到本地 vite，请先运行 npm install');
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: repoRoot, stdio: 'inherit' });
  if (result.error) {
    console.error(`[run-theme] 启动失败: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

if ((task === 'build' && !skipTypecheck) || task === 'typecheck') {
  const tscStatus = run(process.execPath, [tscBin, '-p', tsconfig, '--noEmit']);
  if (tscStatus !== 0) process.exit(tscStatus);
}

if (task === 'build') {
  process.exit(run(process.execPath, [viteBin, 'build', '--config', viteConfig]));
}

if (task === 'dev') {
  process.exit(run(process.execPath, [viteBin, '--config', viteConfig]));
}

if (task === 'typecheck') process.exit(0);

console.error(`[run-theme] 未知任务: ${task}`);
process.exit(1);
