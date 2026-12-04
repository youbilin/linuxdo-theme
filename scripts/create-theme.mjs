#!/usr/bin/env node
/**
 * Multi-dimensional scaffold generator for new themes from `templates/theme`.
 *
 *   npm run theme:create -- aurora "Aurora Glass"
 *   npm run theme:create -- ink "Ink Reader" --preset=editorial --layout=sidebar --density=spacious
 *   npm run theme:create -- term "Hacker Term" --preset=terminal --layout=split --accent=emerald --features=all
 *   npm run theme:create -- --list-presets
 *
 * All validation and template rendering run in memory before touching disk, so
 * a failed run never leaves a half-baked directory behind.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import {
  ACCENT_PRESETS,
  DENSITY_MODES,
  FONT_SCALES,
  LAYOUT_MODES,
  MOTION_PROFILES,
  READER_MODES,
  STYLE_PRESETS,
  formatDimensionsTable,
  parseFeaturesArg,
} from './scaffold-presets.mjs';
import { listThemes, repoRoot, themesRoot } from './themes.mjs';

const RESERVED_IDS = new Set([
  'shared',
  'template',
  'templates',
  'build',
  'scripts',
  'docs',
  'dist',
  'node_modules',
  'theme',
]);

const RESERVED_PREFIXES = new Set([
  'ld-theme',
  'ld-shared',
  'ld-low-memory',
  'ld-main-scroll',
  'ld-reaction-img',
  'ld-safe-left',
  'ld-safe-right',
  'ld-safe-top',
  'ld-safe-bottom',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '.md',
  '.txt',
  '.html',
  '.svg',
]);

const USAGE = `用法:
  npm run theme:create -- <theme-id> ["显示名称"] [选项]

基础选项:
  --prefix=<ld-xxx>          自定义 classPrefix（默认 ld-<theme-id>）
  --author=<name>            自定义 theme.json 的 author
  --description=<text>       自定义 theme.json 的 description
  --dry-run                  仅校验并预览将生成的文件，不写入磁盘
  --verify                   创建后自动执行 check + typecheck + build
  --quiet                    仅在失败时输出错误
  --no-install-note          不打印后续操作提示
  --list-presets             列出所有多维预设、布局、密度与功能模块
  -h, --help                 显示帮助

多维脚手架选项:
  --preset=<name>            视觉预设: ${Object.keys(STYLE_PRESETS).join(' | ')}（默认 glass）
  --layout=<mode>            布局骨架: ${LAYOUT_MODES.join(' | ')}（默认 topbar）
  --reader=<mode>            阅读形态: ${READER_MODES.join(' | ')}（split 布局默认 split，其余 sheet）
  --density=<mode>           信息密度: ${DENSITY_MODES.join(' | ')}（默认 comfortable）
  --motion=<mode>            动效档位: ${MOTION_PROFILES.join(' | ')}（默认 silky）
  --accent=<name>            强调色系: ${ACCENT_PRESETS.join(' | ')}（默认 theme）
  --font-scale=<size>        正文字号: ${FONT_SCALES.join(' | ')}（默认 md）
  --features=<list|all>      功能模块: sites,search,reactions,composer,stickers,ecosystem | all | minimal

示例:
  npm run theme:create -- aurora "Aurora Glass"
  npm run theme:create -- paper "Warm Paper" --preset=editorial --layout=sidebar --density=spacious
  npm run theme:create -- term "Term Split" --preset=terminal --layout=split --features=all --dry-run`;

const VALUE_FLAGS = [
  'prefix',
  'author',
  'description',
  'preset',
  'layout',
  'reader',
  'density',
  'motion',
  'accent',
  'font-scale',
  'features',
];

const argv = process.argv.slice(2);
const positional = [];
const options = {
  help: false,
  listPresets: false,
  dryRun: false,
  quiet: false,
  noInstallNote: false,
  verify: false,
  prefix: '',
  author: '',
  description: '',
  preset: 'glass',
  layout: 'topbar',
  reader: '',
  density: 'comfortable',
  motion: 'silky',
  accent: 'theme',
  'font-scale': 'md',
  features: '',
};

const valueFlagRe = new RegExp(`^--(${VALUE_FLAGS.join('|')})=(.*)$`);

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === '-h' || arg === '--help') {
    options.help = true;
    continue;
  }
  if (arg === '--list-presets') {
    options.listPresets = true;
    continue;
  }
  if (arg === '--dry-run') {
    options.dryRun = true;
    continue;
  }
  if (arg === '--quiet') {
    options.quiet = true;
    continue;
  }
  if (arg === '--no-install-note') {
    options.noInstallNote = true;
    continue;
  }
  if (arg === '--verify') {
    options.verify = true;
    continue;
  }
  const valueFlag = arg.match(valueFlagRe);
  if (valueFlag) {
    options[valueFlag[1]] = valueFlag[2].trim();
    continue;
  }
  if (arg.startsWith('--') && VALUE_FLAGS.includes(arg.slice(2))) {
    if (i + 1 >= argv.length) {
      console.error(`[create-theme] 参数 ${arg} 缺少取值。`);
      process.exit(1);
    }
    options[arg.slice(2)] = argv[i + 1].trim();
    i += 1;
    continue;
  }
  if (arg.startsWith('-')) {
    console.error(`[create-theme] 未知参数 "${arg}"。运行 --help 查看可用选项。`);
    process.exit(1);
  }
  positional.push(arg);
}

if (options.listPresets) {
  console.log(formatDimensionsTable());
  process.exit(0);
}

if (options.help) {
  console.log(USAGE);
  process.exit(0);
}

const [rawId, ...nameParts] = positional;
if (!rawId) {
  console.error(USAGE);
  process.exit(1);
}

const id = rawId.trim().toLowerCase();
if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id)) {
  console.error(`[create-theme] 非法主题 id "${rawId}"。只允许小写字母、数字和单个连字符，且以字母开头。`);
  process.exit(1);
}
if (RESERVED_IDS.has(id)) {
  console.error(`[create-theme] 主题 id "${id}" 是保留名称，请换一个 id。`);
  process.exit(1);
}

const presetKey = options.preset.toLowerCase();
const preset = STYLE_PRESETS[presetKey];
if (!preset) {
  console.error(
    `[create-theme] 未知视觉预设 "${options.preset}"。可选: ${Object.keys(STYLE_PRESETS).join(', ')}`
  );
  process.exit(1);
}

const layoutMode = options.layout.toLowerCase();
if (!LAYOUT_MODES.includes(layoutMode)) {
  console.error(`[create-theme] 未知布局模式 "${options.layout}"。可选: ${LAYOUT_MODES.join(', ')}`);
  process.exit(1);
}

const readerMode = (options.reader || (layoutMode === 'split' ? 'split' : 'sheet')).toLowerCase();
if (!READER_MODES.includes(readerMode)) {
  console.error(`[create-theme] 未知阅读形态 "${options.reader}"。可选: ${READER_MODES.join(', ')}`);
  process.exit(1);
}

const density = options.density.toLowerCase();
if (!DENSITY_MODES.includes(density)) {
  console.error(`[create-theme] 未知密度 "${options.density}"。可选: ${DENSITY_MODES.join(', ')}`);
  process.exit(1);
}

const motionProfile = options.motion.toLowerCase();
if (!MOTION_PROFILES.includes(motionProfile)) {
  console.error(`[create-theme] 未知动效档位 "${options.motion}"。可选: ${MOTION_PROFILES.join(', ')}`);
  process.exit(1);
}

const accentPreset = options.accent.toLowerCase();
if (!ACCENT_PRESETS.includes(accentPreset)) {
  console.error(`[create-theme] 未知强调色 "${options.accent}"。可选: ${ACCENT_PRESETS.join(', ')}`);
  process.exit(1);
}

const fontScale = options['font-scale'].toLowerCase();
if (!FONT_SCALES.includes(fontScale)) {
  console.error(`[create-theme] 未知正文字号 "${options['font-scale']}"。可选: ${FONT_SCALES.join(', ')}`);
  process.exit(1);
}

let featureList;
try {
  featureList = parseFeaturesArg(options.features);
} catch (error) {
  console.error(`[create-theme] ${error.message}`);
  process.exit(1);
}

const displayName = (
  nameParts.join(' ') || id.replace(/(^|-)([a-z])/g, (_, __, c) => ` ${c.toUpperCase()}`)
).trim();

if (displayName.length > 48) {
  console.error(`[create-theme] 显示名称过长（${displayName.length} > 48），油猴脚本名会被截断。`);
  process.exit(1);
}
if (/[\n\r"\\]/.test(displayName)) {
  console.error('[create-theme] 显示名称不能包含换行、双引号或反斜杠，会被写进 theme.json。');
  process.exit(1);
}

const classPrefix = (options.prefix || `ld-${id}`).toLowerCase();
if (!/^ld-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(classPrefix)) {
  console.error(
    `[create-theme] 非法 classPrefix "${classPrefix}"。必须以 "ld-" 开头，只含小写字母、数字和单个连字符。`
  );
  process.exit(1);
}
if (RESERVED_PREFIXES.has(classPrefix)) {
  console.error(`[create-theme] classPrefix "${classPrefix}" 是 SDK 保留前缀，请换一个。`);
  process.exit(1);
}

const mountId = `${classPrefix}-host`;
const storagePrefix = classPrefix.replace(/-/g, '_');
const uploadClientId = `ld-${id}`;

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

const existing = listThemes();
const takeovers = existing.flatMap((theme) => {
  const runtime = theme.manifest.runtime || {};
  const hits = [];
  if (theme.id === id) hits.push('id');
  if (runtime.classPrefix === classPrefix) hits.push('classPrefix');
  if (runtime.mountId === mountId) hits.push('mountId');
  if (runtime.storagePrefix === storagePrefix) hits.push('storagePrefix');
  if (runtime.uploadClientId === uploadClientId) hits.push('uploadClientId');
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
  '{{LIGHT_BG}}': preset.lightBg,
  '{{DARK_BG}}': preset.darkBg,
  '{{LIGHT_SURFACE}}': preset.lightSurface,
  '{{DARK_SURFACE}}': preset.darkSurface,
  '{{LIGHT_ACCENT}}': preset.lightAccent,
  '{{LIGHT_ACCENT_INK}}': preset.lightAccentInk,
  '{{LIGHT_ACCENT_FILL}}': preset.lightAccentFill,
  '{{DARK_ACCENT}}': preset.darkAccent,
  '{{DARK_ACCENT_INK}}': preset.darkAccentInk,
  '{{DARK_ACCENT_FILL}}': preset.darkAccentFill,
  '{{RADIUS}}': preset.radius,
  '{{FONT_STACK}}': preset.fontStack,
  '{{HEADER_BLUR}}': preset.headerBlur,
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

// Render and validate every file in memory BEFORE creating anything on disk.
const planned = [];
const leftovers = [];

for (const sourcePath of walk(template)) {
  const rel = relative(template, sourcePath).replace(/\\/g, '/');
  const isText = TEXT_EXTENSIONS.has(extname(sourcePath).toLowerCase());
  if (!isText || statSync(sourcePath).size === 0) {
    planned.push({ rel, sourcePath, content: null });
    continue;
  }
  const output = transform(readFileSync(sourcePath, 'utf8'));
  const remaining = output.match(/\{\{[A-Z0-9_]+\}\}/g);
  if (remaining) {
    leftovers.push(`${rel}: ${[...new Set(remaining)].join(', ')}`);
  }
  planned.push({ rel, sourcePath, content: output });
}

if (leftovers.length > 0) {
  console.error('[create-theme] 模板里有未替换的占位符，未写入任何文件：');
  for (const line of leftovers) console.error(`  - ${line}`);
  process.exit(1);
}

const manifestEntry = planned.find((item) => item.rel === 'theme.json');
if (!manifestEntry || manifestEntry.content === null) {
  console.error('[create-theme] 模板缺少 theme.json，未写入任何文件。');
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(manifestEntry.content);
  if (options.author) manifest.author = options.author;
  if (options.description) manifest.description = options.description;
  manifest.runtime.preset = presetKey;
  manifest.runtime.features = featureList;
  manifest.runtime.defaults = {
    density,
    layoutMode,
    readerMode,
    motionProfile,
    accentPreset,
    fontScale,
  };
  if (featureList.includes('stickers')) {
    manifest.runtime.stickerPacks = ['lulu18'];
  }
  if (featureList.includes('ecosystem')) {
    manifest.userscript.connect = ['credit.linux.do', 'connect.linux.do'];
  }
  manifest.tags = [...new Set([...(manifest.tags || []), presetKey, `layout-${layoutMode}`])];

  if (manifest.id !== id) throw new Error(`theme.json id 仍是 "${manifest.id}"`);
  if (!planned.some((item) => item.rel === manifest.entry)) {
    throw new Error(`entry 不存在: ${manifest.entry}`);
  }
  manifestEntry.content = `${JSON.stringify(manifest, null, 2)}\n`;
} catch (error) {
  console.error(`[create-theme] 生成的 theme.json 无效，未写入任何文件: ${error.message}`);
  process.exit(1);
}

if (options.dryRun) {
  if (!options.quiet) {
    console.log(`\n[create-theme] (dry-run) 将创建 themes/${id}  (${displayName})`);
    console.log(`  classPrefix    ${classPrefix}`);
    console.log(`  mountId        ${mountId}`);
    console.log(`  storagePrefix  ${storagePrefix}`);
    console.log(`  dimensions     preset=${presetKey}  layout=${layoutMode}  reader=${readerMode}  density=${density}  motion=${motionProfile}  accent=${accentPreset}`);
    console.log(`  features       ${featureList.join(', ')}`);
    console.log(`  author         ${manifest.author}`);
    console.log(`  files (${planned.length}):`);
    for (const item of planned) console.log(`    - themes/${id}/${item.rel}`);
  }
  process.exit(0);
}

try {
  mkdirSync(target, { recursive: true });
  for (const item of planned) {
    const dest = join(target, item.rel);
    mkdirSync(dirname(dest), { recursive: true });
    if (item.content === null) {
      copyFileSync(item.sourcePath, dest);
    } else {
      writeFileSync(dest, item.content, 'utf8');
    }
  }
} catch (error) {
  rmSync(target, { recursive: true, force: true });
  console.error(`[create-theme] 写入失败，已自动回滚目录: ${error.message}`);
  process.exit(1);
}

if (!options.quiet) {
  console.log(`\n[create-theme] 已创建 themes/${id}  (${displayName})`);
  console.log(`  classPrefix    ${classPrefix}`);
  console.log(`  mountId        ${mountId}`);
  console.log(`  storagePrefix  ${storagePrefix}`);
  console.log(`  dimensions     preset=${presetKey}  layout=${layoutMode}  reader=${readerMode}  density=${density}  motion=${motionProfile}  accent=${accentPreset}`);
  console.log(`  features       ${featureList.join(', ')}`);
  if (!options.noInstallNote) {
    console.log('\n下一步:');
    console.log(`  1. 实现界面: themes/${id}/src/App.tsx`);
    console.log(`  2. 本地调试: npm run dev:theme -- ${id}`);
    console.log(`  3. 契约检查: npm run check -- --theme=${id}`);
    console.log(`  4. 类型检查: npm run typecheck -- --theme=${id}`);
    console.log(`  5. 构建产物: npm run build -- --theme=${id}`);
    console.log('\n提示: 运行时 id / 挂载点 / 存储前缀 / 多维默认配置全部来自 theme.json，无需修改 shared。');
  }
}

if (options.verify) {
  const steps = [
    ['check', [join(repoRoot, 'scripts', 'check-architecture.mjs'), `--theme=${id}`]],
    ['typecheck', [join(repoRoot, 'scripts', 'typecheck-all.mjs'), `--theme=${id}`]],
    ['build', [join(repoRoot, 'scripts', 'build-all.mjs'), `--theme=${id}`, '--skip-typecheck']],
  ];
  for (const [label, stepArgs] of steps) {
    if (!options.quiet) console.log(`\n[create-theme] ▶ 验证 ${label} (${id})`);
    const res = spawnSync(process.execPath, stepArgs, { cwd: repoRoot, stdio: 'inherit' });
    if (res.error || (res.status ?? 1) !== 0) {
      console.error(`[create-theme] 验证失败: ${label}`);
      process.exit(res.status ?? 1);
    }
  }
}
