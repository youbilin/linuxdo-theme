#!/usr/bin/env node
/**
 * One-shot class rename: `ld-<name>` → `ld-apple-<name>` inside a theme.
 *
 *   node scripts/migrate-class-prefix.mjs --theme=apple-ui --dry-run
 *   node scripts/migrate-class-prefix.mjs --theme=apple-ui
 *
 * Only whole tokens are rewritten: `ld-btn` never eats `ld-btn-primary`, and
 * `--ld-btn` (a CSS variable) or `ld-shared` (a module path) are untouched
 * because the replacement is anchored on a negative lookbehind for `-` / `.`
 * and a negative lookahead for identifier characters.
 *
 * Every touched file is reported with its replacement count so the diff can be
 * reviewed before it is committed.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { findTheme, repoRoot } from './themes.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const themeId = flag('theme', 'apple-ui');
const dryRun = args.includes('--dry-run');

const theme = findTheme(themeId);
// The prefix lives in theme.json. Deriving it from the directory name is wrong
// for ids like `apple-ui` whose prefix is `ld-apple`.
const classPrefix = theme.manifest.runtime?.classPrefix;
if (!classPrefix || !/^ld-[a-z0-9-]+$/.test(classPrefix)) {
  console.error(`[migrate] ${themeId}: runtime.classPrefix 缺失或不合法 (${classPrefix})`);
  process.exit(1);
}

/** Tokens that must keep their name: SDK paths, shared hooks, CSS variables. */
const PROTECTED = new Set([
  'ld-shared',
  'ld-theme',
  'ld-low-memory',
  'ld-main-scroll',
  'ld-safe-left',
  'ld-safe-right',
  'ld-safe-top',
  'ld-safe-bottom',
]);

const themeRoot = join(repoRoot, 'themes', themeId);
const srcRoot = join(themeRoot, 'src');

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && /\.(tsx?|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(srcRoot);

// Collect the candidate class names from CSS selectors + JSX/class strings.
//
// Anchoring matters here: `ld-apple-ui-…` must not be read as `ld-apple`
// (already-prefixed) once `ld-apple` itself is a candidate, or a second run
// would produce `ld-apple-ui-ui-…`. The lookahead `(?![\w-])` in the token
// regex keeps whole tokens only.
const names = new Set();
const tokenPattern = /\bld-[a-z][a-z0-9-]*/g;

// Anything already carrying the theme prefix is finished, and the theme's own
// `classPrefix` is part of the design tokens (it appears in `#ld-apple-root`,
// `${prefix}-…` templates and CSS variables), never a migration target.
const alreadyPrefixed = (name) => name === classPrefix || name.startsWith(`${classPrefix}-`) || PROTECTED.has(name);

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(tokenPattern)) {
    const name = match[0];
    if (alreadyPrefixed(name)) continue;
    names.add(name);
  }
}

// CSS variables share the `ld-` namespace; never rename them.
const variables = new Set();
for (const file of files.filter((f) => f.endsWith('.css'))) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(/--ld-[a-z0-9-]+/g)) variables.add(match[0].slice(2));
}

const renamable = [...names].filter((n) => !variables.has(n)).sort((a, b) => b.length - a.length);

if (renamable.length === 0) {
  console.log('[migrate] 没有需要迁移的类名。');
  process.exit(0);
}

// Longest first, and each replacement is anchored so a shorter name cannot
// pre-empt a longer one.
//
// The lookbehind allows `.` (a class selector) and forbids a preceding `-`
// (so `--ld-btn` variables and `x-ld-btn` stay untouched) or an identifier
// character. The lookahead forbids `-` or an identifier character, which is
// what keeps `ld-btn` from eating `ld-btn-primary`.
const rules = renamable.map((name) => ({
  name,
  pattern: new RegExp(`(?<![-\\w])${name.replace(/-/g, '\\-')}(?![\\w-])`, 'g'),
}));

// Second-pass guard: a name that itself starts with the prefix (`ld-apple`)
// would otherwise expand to `ld-apple-apple`. Normalise any such run so the
// migration is idempotent no matter what the candidate set contains.
const prefixRepeats = new RegExp(`\\b${classPrefix}(?:-${classPrefix.slice(3)})+\\b`, 'g');
const normalisePrefix = (text) => text.replace(prefixRepeats, classPrefix);

const report = [];
let total = 0;

for (const file of files) {
  const before = readFileSync(file, 'utf8');
  let after = before;
  let count = 0;
  for (const rule of rules) {
    after = after.replace(rule.pattern, () => {
      count += 1;
      return `${classPrefix}-${rule.name.slice(3)}`;
    });
  }
  if (after !== before) {
    after = normalisePrefix(after);
    report.push({ file: relative(themeRoot, file), count });
    total += count;
    if (!dryRun) writeFileSync(file, after, 'utf8');
  }
}

report.sort((a, b) => b.count - a.count);
for (const item of report) {
  console.log(`${String(item.count).padStart(5)}  ${item.file}`);
}
console.log(
  `\n[migrate] ${dryRun ? '(dry run) ' : ''}${renamable.length} 个类名 · ${report.length} 个文件 · ${total} 处替换`
);
