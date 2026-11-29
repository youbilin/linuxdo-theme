#!/usr/bin/env node
/**
 * Theme registry.
 *
 * A theme is any directory under `themes/` that contains a valid theme.json.
 * Nothing else in the repo keeps a hardcoded list of theme ids: the build,
 * typecheck, CI and the create-theme script all discover themes through here.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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

export function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

// CLI: node scripts/themes.mjs [list|json]
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = process.argv[2] || 'list';
  const themes = listThemes();
  if (command === 'json') {
    console.log(JSON.stringify(themes.map(({ manifest, ...rest }) => ({ ...rest, tags: manifest.tags || [] })), null, 2));
  } else {
    if (themes.length === 0) {
      console.log('没有发现主题。运行 npm run theme:create -- <id> "<名字>" 创建第一个。');
    } else {
      console.log(`发现 ${themes.length} 个主题:`);
      for (const theme of themes) {
        console.log(`  - ${theme.id.padEnd(18)} v${theme.version.padEnd(8)} ${theme.manifest.displayName || theme.name}`);
      }
    }
  }
}
