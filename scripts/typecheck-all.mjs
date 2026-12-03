#!/usr/bin/env node
/**
 * Typecheck every discovered theme (or a subset via --theme=<id> or positional <id>)
 * with its own tsconfig.
 *
 *   npm run typecheck
 *   npm run typecheck -- --theme=apple-ui
 *   npm run typecheck -- apple-ui
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseThemeSelector, repoRoot, resolveSelectedThemes } from './themes.mjs';

const { ids } = parseThemeSelector(process.argv.slice(2));
const themes = resolveSelectedThemes(ids);
const runTheme = join(repoRoot, 'scripts', 'run-theme.mjs');

if (themes.length === 0) {
  console.error('[typecheck-all] 没有发现任何主题。');
  process.exit(1);
}

let failed = false;
for (const theme of themes) {
  console.log(`\n[typecheck-all] ▶ ${theme.id}`);
  const result = spawnSync(process.execPath, [runTheme, 'typecheck', theme.id], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(`[typecheck-all] ${theme.id}: ${result.error.message}`);
    failed = true;
  } else if ((result.status ?? 1) !== 0) {
    failed = true;
  }
}

process.exit(failed ? 1 : 0);
