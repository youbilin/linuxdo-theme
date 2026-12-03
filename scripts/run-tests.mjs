#!/usr/bin/env node
/**
 * Zero-dependency unit test runner using esbuild (from Vite) + Node's built-in
 * `node:test`. Works uniformly across Node 20, 22, 24, and 26 without extra deps.
 *
 *   npm run test
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const testsDir = join(repoRoot, 'tests');
const entries = readdirSync(testsDir)
  .filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.mjs'))
  .sort()
  .map((f) => join(testsDir, f));

if (entries.length === 0) {
  console.error('[test] 未在 tests/ 目录下找到测试文件');
  process.exit(1);
}

const outDir = mkdtempSync(join(tmpdir(), 'ld-theme-tests-'));
try {
  await build({
    entryPoints: entries,
    outdir: outDir,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outExtension: { '.js': '.mjs' },
    alias: {
      '@ld-shared': join(repoRoot, 'shared'),
    },
    external: ['node:*'],
  });

  const builtFiles = readdirSync(outDir)
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .map((f) => join(outDir, f));

  const res = spawnSync(process.execPath, ['--test', ...builtFiles], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  process.exitCode = res.status ?? 1;
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
