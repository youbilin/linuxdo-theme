/* ==========================================================================
   Architecture contract checks that run in CI (no browser).

     node scripts/check-architecture.mjs

   Rules enforced:
     1. `shared/` never imports from `themes/`
     2. `shared/` never hardcodes a theme's classPrefix / mountId / storagePrefix
     3. every theme.json has unique classPrefix / mountId / storagePrefix / name,
        a semver version and at least one userscript origin
     4. a theme directory name equals its manifest id
     5. `main.tsx` configures the runtime + storage namespace before bootstrap
     6. no theme/shared file exceeds the 1000-line budget
     7. CSS files are brace-balanced; selectors must be anchored to the theme's
        own namespace (unanchored ones and off-prefix ld- classes are warnings
        reported as debt, since they do not break a single-theme install)
     8. `templates/theme` only contains known placeholders, substitutes to valid
        JSON, and carries the `data-ld-theme-root` / `data-ld-scroller` contract

   Everything is returned as a report so a single run explains every violation.
   ========================================================================== */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listThemes, repoRoot } from './themes.mjs';

export const MAX_LINES = 1000;

/** Placeholders `scripts/create-theme.mjs` knows how to substitute. */
export const TEMPLATE_TOKENS = [
  'THEME_ID',
  'DISPLAY_NAME',
  'CLASS_PREFIX',
  'MOUNT_ID',
  'STORAGE_PREFIX',
];

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.css'];
const SKIP_DIRECTORIES = new Set(['node_modules', 'dist']);

/**
 * Class prefixes owned by the SDK itself (set on <html>, not by a theme).
 * A theme may style these, but it never invents them.
 */
export const SDK_CLASS_PREFIXES = ['ld-low-memory'];

/** Root selectors a theme is allowed to write on <html>. */
const ALLOWED_HTML_ROOTS = ['ld-low-memory'];

export function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRECTORIES.has(entry.name) || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

export function sourceFiles(root, ext = SOURCE_EXTENSIONS) {
  return walk(root).filter((file) => ext.some((e) => file.endsWith(e)));
}

/** Repo-relative path with forward slashes, stable on Windows and POSIX. */
export function posixPath(file) {
  return relative(repoRoot, file).replace(/\\/g, '/');
}

export function countLines(file) {  const text = readFileSync(file, 'utf8');
  if (text === '') return 0;
  return text.split(/\r?\n/).length - (text.endsWith('\n') ? 1 : 0);
}

export function checkBraces(text) {
  const open = (text.match(/\{/g) || []).length;
  const close = (text.match(/\}/g) || []).length;
  return { open, close, balanced: open === close };
}

/**
 * Minimal CSS selector extractor.
 *
 * Walks the stylesheet with a brace stack so declaration bodies, at-rule
 * preludes (`@media`, `@import`) and keyframe steps (`0%`, `50%`) are never
 * mistaken for selectors. Nested blocks inside `@media` / `@supports` are
 * still visited, because that is where responsive overrides live.
 */
export function cssSelectors(text) {
  const source = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  const stack = [];
  let buffer = '';
  let inDeclarations = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '{') {
      const prelude = buffer.trim();
      buffer = '';
      const isKeyframes = /^@(?:-[a-z]+-)?keyframes\b/i.test(prelude);
      const isFontFace = /^@font-face\b/i.test(prelude);
      const isAtRule = prelude.startsWith('@');
      if (isKeyframes) {
        stack.push({ kind: 'skip' });
        inDeclarations = true;
        continue;
      }
      if (isAtRule) {
        stack.push({ kind: isFontFace ? 'decl' : 'at' });
        inDeclarations = isFontFace;
        continue;
      }
      if (inDeclarations) {
        stack.push({ kind: 'decl' });
        continue;
      }
      if (prelude) selectors.push(prelude);
      stack.push({ kind: 'rule' });
      inDeclarations = true;
      continue;
    }
    if (ch === '}') {
      const closed = stack.pop();
      buffer = '';
      if (closed && (closed.kind === 'rule' || closed.kind === 'skip')) inDeclarations = false;
      const parent = stack[stack.length - 1];
      inDeclarations = Boolean(
        parent === undefined ? false : parent.kind === 'decl' || parent.kind === 'rule' || parent.kind === 'skip'
      );
      continue;
    }
    if (ch === ';' && (stack.length === 0 || stack[stack.length - 1]?.kind === 'at')) {
      buffer = '';
      continue;
    }
    if (!inDeclarations) buffer += ch;
  }

  return selectors
    .map((selector) => selector.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Splits a selector list on top-level commas only (`:where(a, b)` stays whole). */
export function splitSelectorList(selector) {
  const parts = [];
  let depth = 0;
  let buffer = '';
  for (const ch of selector) {
    if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      parts.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += ch;
  }
  if (buffer.trim()) parts.push(buffer.trim());
  return parts.filter(Boolean);
}

const IDENTITY_KEYS = ['classPrefix', 'mountId', 'storagePrefix'];

function checkSharedBoundary(sharedFiles, themes, fail) {
  const identities = [];
  for (const theme of themes) {
    const runtime = theme.manifest.runtime || {};
    for (const key of IDENTITY_KEYS) {
      const value = runtime[key];
      if (typeof value === 'string' && value) identities.push({ theme: theme.id, key, value });
    }
  }

  for (const file of sharedFiles) {
    const rel = posixPath(file);
    const text = readFileSync(file, 'utf8');
    if (/from\s+['"][^'"]*themes\//.test(text) || /@ld-theme\//.test(text)) {
      fail(`${rel} 从 shared 引用了主题代码`);
    }
    for (const identity of identities) {
      if (text.includes(identity.value)) {
        fail(
          `${rel} 硬编码了 ${identity.theme} 的 ${identity.key} (${identity.value})；改由 getThemeRuntime() 或 theme/dom.ts 解析`
        );
      }
    }
  }
}

function checkManifests(themes, fail) {
  const seen = {
    classPrefix: new Map(),
    mountId: new Map(),
    storagePrefix: new Map(),
    name: new Map(),
  };

  for (const theme of themes) {
    const runtime = theme.manifest.runtime || {};
    for (const key of IDENTITY_KEYS) {
      const value = runtime[key];
      if (!value) {
        fail(`${theme.id}: runtime.${key} 缺失`);
        continue;
      }
      if (seen[key].has(value)) {
        fail(`${theme.id}: runtime.${key} "${value}" 与 ${seen[key].get(value)} 冲突`);
      }
      seen[key].set(value, theme.id);
    }
    if (seen.name.has(theme.manifest.name)) {
      fail(`${theme.id}: 油猴脚本名 "${theme.manifest.name}" 与 ${seen.name.get(theme.manifest.name)} 冲突`);
    }
    seen.name.set(theme.manifest.name, theme.id);

    if (theme.manifest.id !== theme.dir) {
      fail(`${theme.id}: 目录名 "${theme.dir}" 与 theme.json 的 id "${theme.manifest.id}" 不一致`);
    }
    if (!/^\d+\.\d+\.\d+/.test(String(theme.manifest.version || ''))) {
      fail(`${theme.id}: version "${theme.manifest.version}" 不是 semver`);
    }
    if (!String(theme.manifest.name || '').startsWith('linuxdo-')) {
      fail(`${theme.id}: 油猴脚本名建议以 "linuxdo-" 开头，当前 "${theme.manifest.name}"`);
    }
    if (!Array.isArray(theme.manifest.userscript?.origins) || theme.manifest.userscript.origins.length === 0) {
      fail(`${theme.id}: userscript.origins 为空，油猴 @match 会退化成默认值`);
    }
    if (!runtime.uploadClientId) {
      fail(`${theme.id}: runtime.uploadClientId 缺失`);
    }
  }
}

function checkThemeSources(theme, themes, fail, warnings) {
  const runtime = theme.manifest.runtime || {};
  const prefix = runtime.classPrefix || '';
  const files = sourceFiles(theme.root);

  for (const file of files) {
    // `relative()` returns backslashes on Windows; every path comparison in
    // this file is POSIX-style, so normalise once here.
    const rel = relative(theme.root, file).replace(/\\/g, '/');
    const text = readFileSync(file, 'utf8');

    for (const other of themes) {
      if (other.id === theme.id) continue;
      const otherRuntime = other.manifest.runtime || {};
      for (const key of IDENTITY_KEYS) {
        const value = otherRuntime[key];
        if (value && text.includes(value)) {
          fail(`${theme.id}/${rel} 硬编码了 ${other.id} 的 ${key} (${value})`);
        }
      }
    }

    if (file.endsWith('.css')) {
      const braces = checkBraces(text);
      if (!braces.balanced) {
        fail(`${theme.id}/${rel} CSS 括号不平衡 (${braces.open} / ${braces.close})`);
      }

      // Scoping rule: every selector must be anchored to this theme —
      // `.<prefix>-…`, `#<prefix>-root`, `#<mountId>` or `html.<prefix>-active`.
      // Unanchored selectors leak into the native Discourse page, which is the
      // one failure mode a themed userscript cannot afford.
      const unprefixed = new Set();
      const unanchored = new Set();
      const offPrefix = new Set();
      const prefixPattern = prefix ? new RegExp(`\\.${prefix}-|#${prefix}-|html\\.${prefix}-`) : null;

      for (const selector of cssSelectors(text)) {
        for (const part of splitSelectorList(selector)) {
          if (!prefix) continue;

          const anchored = prefixPattern.test(part) || part.includes(`#${runtime.mountId}`);
          if (!anchored) {
            unanchored.add(part.slice(0, 70));
            continue;
          }

          const offPrefixHit = [...part.matchAll(/\.([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/g)].find(
            (m) =>
              m[1].startsWith('ld-') &&
              !m[1].startsWith(`${prefix}-`) &&
              m[1] !== prefix &&
              !SDK_CLASS_PREFIXES.includes(m[1])
          );
          if (offPrefixHit) offPrefix.add(offPrefixHit[1]);

          const htmlScoped = part.match(/^html\.([a-z0-9-]+)/);
          if (htmlScoped && !ALLOWED_HTML_ROOTS.includes(htmlScoped[1])) {
            if (!htmlScoped[1].startsWith(`${prefix}-`)) {
              fail(`${theme.id}/${rel} 在 <html> 上使用了不属于自己的类名: .${htmlScoped[1]}`);
            }
          }

          // `body` is only reachable through the anchored exception
          // (html.<prefix>-active body > ...), never on its own.
          for (const match of part.matchAll(/\.([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/g)) {
            const cls = match[1];
            if (cls.startsWith('ld-')) continue;
            if (cls.startsWith('is-') || cls.startsWith('has-')) continue;
            unprefixed.add(cls);
          }
        }
      }

      if (unanchored.size > 0) {
        warnings.push(
          `${theme.id}/${rel} 有 ${unanchored.size} 个选择器未锚定到 ${prefix} 命名空间: ${[...unanchored].slice(0, 3).join(' | ')}`
        );
      }
      if (offPrefix.size > 0) {
        warnings.push(
          `${theme.id}/${rel} 有 ${offPrefix.size} 个 ld- 类未带 ${prefix}- 前缀，两个主题同时安装时会互相命中: ${[...offPrefix].slice(0, 3).join(', ')}`
        );
      }
      if (unprefixed.size > 0) {
        warnings.push(
          `${theme.id}/${rel} 在自身作用域内样式化了 Discourse 原生类: ${[...unprefixed].slice(0, 4).join(', ')}`
        );
      }
    }

    if (rel === 'src/main.tsx') {
      const configured = text.indexOf('configureThemeRuntime(');
      const bootstrap = text.indexOf('bootstrapLinuxDoTheme(');
      if (configured === -1 || bootstrap === -1 || configured > bootstrap) {
        fail(`${theme.id}/src/main.tsx 必须先 configureThemeRuntime 再 bootstrap`);
      }
      if (!text.includes('configureStorageNamespace(')) {
        fail(`${theme.id}/src/main.tsx 必须调用 configureStorageNamespace(runtime.storagePrefix)`);
      }
    }

    const lines = countLines(file);
    if (lines > MAX_LINES) {
      fail(`${posixPath(file)} 共 ${lines} 行，超过 ${MAX_LINES} 行上限`);
    }
  }
}

function checkTemplate(fail, warnings) {
  const templateRoot = join(repoRoot, 'templates', 'theme');
  const files = walk(templateRoot);
  if (files.length === 0) {
    fail('templates/theme 不存在或为空，create-theme 无法工作');
    return;
  }

  const allowed = new Set(TEMPLATE_TOKENS);
  for (const file of files) {
    const rel = relative(templateRoot, file);
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)) {
      if (!allowed.has(match[1])) {
        fail(`templates/theme/${rel} 使用了未知占位符 {{${match[1]}}}`);
      }
    }
    if (file.endsWith('.json')) {
      try {
        JSON.parse(text.replace(/\{\{[A-Z0-9_]+\}\}/g, 'placeholder'));
      } catch (error) {
        fail(`templates/theme/${rel} 替换占位符后不是合法 JSON: ${error.message}`);
      }
    }
    if (file.endsWith('.css')) {
      const braces = checkBraces(text);
      if (!braces.balanced) {
        fail(`templates/theme/${rel} CSS 括号不平衡 (${braces.open} / ${braces.close})`);
      }
    }
    const lines = countLines(file);
    if (lines > MAX_LINES) {
      fail(`templates/theme/${rel} 共 ${lines} 行，超过 ${MAX_LINES} 行上限`);
    }
  }

  const required = [
    'theme.json',
    'README.md',
    'vite.config.ts',
    'tsconfig.json',
    'src/main.tsx',
    'src/App.tsx',
    'src/styles/theme.css',
  ];
  const present = new Set(files.map((file) => relative(templateRoot, file).replace(/\\/g, '/')));
  for (const file of required) {
    if (!present.has(file)) fail(`templates/theme 缺少 ${file}`);
  }

  const appEntry = join(templateRoot, 'src', 'App.tsx');
  const appText = readFileSync(appEntry, 'utf8');
  for (const marker of ['data-ld-theme-root', 'data-ld-scroller']) {
    if (!appText.includes(marker)) {
      warnings.push(`templates/theme/src/App.tsx 未标记 ${marker}，共享的滚动/焦点 hook 会退化`);
    }
  }
}

export function runChecks() {
  const failures = [];
  const warnings = [];
  const fail = (message) => failures.push(message);

  const sharedFiles = sourceFiles(join(repoRoot, 'shared'));
  const themes = listThemes();

  checkSharedBoundary(sharedFiles, themes, fail);
  checkManifests(themes, fail);
  for (const theme of themes) checkThemeSources(theme, themes, fail, warnings);
  checkTemplate(fail, warnings);

  for (const file of sharedFiles) {
    const lines = countLines(file);
    if (lines > MAX_LINES) {
      fail(`${posixPath(file)} 共 ${lines} 行，超过 ${MAX_LINES} 行上限`);
    }
  }

  return {
    themes: themes.map((theme) => theme.id),
    filesChecked:
      themes.reduce((n, theme) => n + sourceFiles(theme.root).length, 0) +
      sharedFiles.length +
      walk(join(repoRoot, 'templates', 'theme')).length,
    failures,
    warnings,
  };
}

const invokedDirectly =
  process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1]);
if (invokedDirectly) {
  const report = runChecks();
  console.log(JSON.stringify(report, null, 2));
  if (report.failures.length > 0) {
    console.error(`\n[check-architecture] ${report.failures.length} 项失败`);
    process.exit(1);
  }
  console.log('\n[check-architecture] 全部通过');
}
