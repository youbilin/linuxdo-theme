#!/usr/bin/env node
/**
 * Scaffold a new theme from templates/theme.
 *
 *   npm run theme:create -- aurora "Aurora Glass"
 *
 * The script only writes `themes/<id>/`; the registry, build, typecheck and CI
 * discover it automatically through `themes/<theme>/theme.json`.
 */
import { cpSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { repoRoot, themesRoot } from './themes.mjs';

const [rawId, ...nameParts] = process.argv.slice(2);
if (!rawId) {
  console.error('用法: npm run theme:create -- <theme-id> ["显示名称"]');
  console.error('示例: npm run theme:create -- aurora "Aurora Glass"');
  process.exit(1);
}

const id = rawId.trim().toLowerCase();
if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)) {
  console.error(`[create-theme] 非法主题 id "${rawId}"。只允许小写字母、数字和单个连字符，且以字母开头。`);
  process.exit(1);
}

const displayName = (nameParts.join(' ') || id.replace(/(^|-)([a-z])/g, (_, __, c) => ` ${c.toUpperCase()}`)).trim();
const target = join(themesRoot, id);
const template = join(repoRoot, 'templates', 'theme');

if (existsSync(target)) {
  console.error(`[create-theme] 目录已存在: ${relative(repoRoot, target)}`);
  process.exit(1);
}
if (!existsSync(template)) {
  console.error('[create-theme] 缺少模板目录 templates/theme。');
  process.exit(1);
}

const replacements = {
  '{{THEME_ID}}': id,
  '{{DISPLAY_NAME}}': displayName,
  '{{CLASS_PREFIX}}': `ld-${id}`,
  '{{MOUNT_ID}}': `ld-${id}-host`,
  '{{STORAGE_PREFIX}}': `ld_${id.replace(/-/g, '_')}`,
};

function transform(source) {
  let output = source;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output;
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

cpSync(template, target, { recursive: true });
for (const file of walk(target)) {
  if (statSync(file).size === 0) continue;
  const source = readFileSync(file, 'utf8');
  writeFileSync(file, transform(source), 'utf8');
}

console.log(`\n[create-theme] 已创建 themes/${id}  (${displayName})`);
console.log('\n下一步:');
console.log(`  1. 实现界面: themes/${id}/src/App.tsx`);
console.log(`  2. 本地调试: npm run dev:theme -- ${id}`);
console.log(`  3. 类型检查: npm run typecheck -- --theme=${id}`);
console.log(`  4. 构建产物: npm run build -- --theme=${id}`);
console.log('\n提示: 运行时 id / 挂载点 / 存储前缀全部来自 theme.json，无需修改 shared。');
