#!/usr/bin/env node
/**
 * Scaffold a new theme from templates/theme.
 *
 *   npm run theme:create -- aurora "Aurora Glass"
 *   npm run theme:create -- aurora "Aurora Glass" --no-install-note
 *
 * The script only writes `themes/<id>/`; the registry, build, typecheck and CI
 * discover it automatically through `themes/<theme>/theme.json`.
 *
 * It refuses to write a theme that would fail `npm run check` on day one:
 * a duplicate id, a class prefix another theme already uses, or a leftover
 * `{{PLACEHOLDER}}` after substitution.
 */
import {
  cpSync,
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { listThemes, repoRoot, themesRoot } from './themes.mjs';

const argv = process.argv.slice(2);
const positional = argv.filter((arg) => !arg.startsWith('--'));
const [rawId, ...nameParts] = positional;
const quiet = argv.includes('--quiet');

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

const displayName = (
  nameParts.join(' ') || id.replace(/(^|-)([a-z])/g, (_, __, c) => ` ${c.toUpperCase()}`)
).trim();

if (displayName.length > 48) {
  console.error(`[create-theme] 显示名称过长（${displayName.length} > 48），油猴脚本名会被截断。`);
  process.exit(1);
}
if (/[\n\r"]/.test(displayName)) {
  console.error('[create-theme] 显示名称不能包含换行或双引号，会被写进 theme.json。');
  process.exit(1);
}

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

const classPrefix = `ld-${id}`;
const mountId = `${classPrefix}-host`;
const storagePrefix = `ld_${id.replace(/-/g, '_')}`;

const existing = listThemes();
const takeovers = existing.flatMap((theme) => {
  const runtime = theme.manifest.runtime || {};
  const hits = [];
  if (runtime.classPrefix === classPrefix) hits.push('classPrefix');
  if (runtime.mountId === mountId) hits.push('mountId');
  if (runtime.storagePrefix === storagePrefix) hits.push('storagePrefix');
  if (theme.manifest.name === `linuxdo-${id}`) hits.push('name');
  return hits.map((field) => ({ theme: theme.id, field }));
});
if (takeovers.length > 0) {
  const detail = takeovers.map((hit) => `${hit.field} 已被 ${hit.theme} 使用`).join('；');
  console.error(`[create-theme] 主题 id "${id}" 与现有主题冲突：${detail}`);
  process.exit(1);
}

const replacements = {
  '{{THEME_ID}}': id,
  '{{DISPLAY_NAME}}': displayName,
  '{{CLASS_PREFIX}}': classPrefix,
  '{{MOUNT_ID}}': mountId,
  '{{STORAGE_PREFIX}}': storagePrefix,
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

const leftovers = [];
for (const file of walk(target)) {
  if (statSync(file).size === 0) continue;
  const source = readFileSync(file, 'utf8');
  const output = transform(source);
  const remaining = output.match(/\{\{[A-Z0-9_]+\}\}/g);
  if (remaining) leftovers.push(`${relative(target, file)}: ${[...new Set(remaining)].join(', ')}`);
  writeFileSync(file, output, 'utf8');
}

if (leftovers.length > 0) {
  console.error('[create-theme] 模板里有未替换的占位符，生成结果不可用：');
  for (const line of leftovers) console.error(`  - ${line}`);
  process.exit(1);
}

// Validate the generated manifest before declaring success.
try {
  const manifest = JSON.parse(readFileSync(join(target, 'theme.json'), 'utf8'));
  if (manifest.id !== id) throw new Error(`theme.json id 仍是 "${manifest.id}"`);
  if (!existsSync(join(target, manifest.entry))) throw new Error(`entry 不存在: ${manifest.entry}`);
} catch (error) {
  console.error(`[create-theme] 生成的 theme.json 无效: ${error.message}`);
  process.exit(1);
}

if (!quiet) {
  console.log(`\n[create-theme] 已创建 themes/${id}  (${displayName})`);
  console.log(`  classPrefix    ${classPrefix}`);
  console.log(`  mountId        ${mountId}`);
  console.log(`  storagePrefix  ${storagePrefix}`);
  console.log('\n下一步:');
  console.log(`  1. 实现界面: themes/${id}/src/App.tsx`);
  console.log(`  2. 本地调试: npm run dev:theme -- ${id}`);
  console.log(`  3. 契约检查: npm run check`);
  console.log(`  4. 类型检查: npm run typecheck -- --theme=${id}`);
  console.log(`  5. 构建产物: npm run build -- --theme=${id}`);
  console.log('\n提示: 运行时 id / 挂载点 / 存储前缀全部来自 theme.json，无需修改 shared。');
}
