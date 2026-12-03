#!/usr/bin/env node
/**
 * Theme registry.
 *
 * A theme is any directory under `themes/` that contains a valid theme.json.
 * Nothing else in the repo keeps a hardcoded list of theme ids: the build,
 * typecheck, CI and the create-theme script all discover themes through here.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const themesRoot = join(repoRoot, 'themes');

export function listThemes() {
  if (!existsSync(themesRoot)) return [];
  const themes = [];
  for (const entry of readdirSync(themesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const themeRoot = join(themesRoot, entry.name);
    const manifestPath = join(themeRoot, 'theme.json');
    if (!existsSync(manifestPath)) continue;
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      throw new Error(`[themes] ${manifestPath} 不是合法 JSON: ${error.message}`);
    }
    themes.push({
      dir: entry.name,
      root: themeRoot,
      manifest,
      id: manifest.id || entry.name,
      name: manifest.name || entry.name,
      version: manifest.version || '0.0.0',
      entry: manifest.entry || 'src/main.tsx',
      dist: manifest.dist || `dist/${manifest.name || entry.name}.user.js`,
      budget: manifest.build?.budget || {},
    });
  }
  const seen = new Map();
  for (const theme of themes) {
    if (seen.has(theme.id)) {
      throw new Error(`[themes] 主题 id 重复: "${theme.id}" (${seen.get(theme.id)} / ${theme.dir})`);
    }
    seen.set(theme.id, theme.dir);
  }
  return themes.sort((a, b) => a.dir.localeCompare(b.dir));
}

export function findTheme(id) {
  const theme = listThemes().find((item) => item.id === id || item.dir === id);
  if (!theme) {
    const available = listThemes().map((item) => item.id).join(', ') || '(none)';
    throw new Error(`[themes] 找不到主题 "${id}"，可用主题: ${available}`);
  }
  return theme;
}

const BOOLEAN_FLAGS = new Set([
  '--skip-typecheck',
  '--open',
  '--force',
  '--cors',
  '--strictPort',
  '--clearScreen',
  '--debug',
  '--watch',
  '--quiet',
  '--json',
  '-h',
  '--help',
]);

/**
 * Parses theme selection uniformly across `run-theme`, `build-all` and `typecheck-all`.
 * Accepts `--theme=<id>`, `--theme=<a,b>`, `--theme <id>`, or positional `<id>`,
 * while keeping extra flags (e.g. `--port 5174`) intact in `rest`.
 */
export function parseThemeSelector(argv = []) {
  const ids = [];
  const rest = [];
  const addIds = (raw) => {
    for (const part of String(raw || '').split(',')) {
      const clean = part.trim();
      if (clean && !ids.includes(clean)) ids.push(clean);
    }
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      rest.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith('--theme=')) {
      addIds(arg.slice('--theme='.length));
      continue;
    }
    if (arg === '--theme' && i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
      addIds(argv[i + 1]);
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      rest.push(arg);
      if (!arg.includes('=') && !BOOLEAN_FLAGS.has(arg) && i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        rest.push(argv[i + 1]);
        i += 1;
      }
      continue;
    }
    addIds(arg);
  }
  return { ids, rest };
}

export function resolveSelectedThemes(ids = []) {
  if (ids.length === 0) return listThemes();
  return ids.map((id) => findTheme(id));
}

export function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

// CLI: node scripts/themes.mjs [list|json]
const isMain =
  process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const command = process.argv[2] || 'list';
  const themes = listThemes();
  if (command === 'json') {
    console.log(
      JSON.stringify(
        themes.map(({ manifest, ...rest }) => ({
          ...rest,
          classPrefix: manifest.runtime?.classPrefix || null,
          tags: manifest.tags || [],
        })),
        null,
        2
      )
    );
  } else {
    if (themes.length === 0) {
      console.log('没有发现主题。运行 npm run theme:create -- <id> "<名字>" 创建第一个。');
    } else {
      console.log(`发现 ${themes.length} 个主题:`);
      for (const theme of themes) {
        const prefix = theme.manifest.runtime?.classPrefix || '-';
        const preset = theme.manifest.runtime?.preset || '';
        const layout = theme.manifest.runtime?.defaults?.layoutMode || '';
        const dimNote = preset || layout ? `[${[preset, layout].filter(Boolean).join('/')}]` : '';
        const distAbs = resolve(theme.root, theme.dist);
        const distNote = existsSync(distAbs) ? formatBytes(statSync(distAbs).size) : '未构建';
        console.log(
          `  - ${theme.id.padEnd(18)} v${theme.version.padEnd(8)} ${prefix.padEnd(16)} ${distNote.padEnd(10)} ${dimNote.padEnd(18)} ${theme.manifest.displayName || theme.name}`
        );
      }
    }
  }
}
