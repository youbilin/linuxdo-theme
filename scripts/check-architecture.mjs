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

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listThemes, parseThemeSelector, repoRoot } from './themes.mjs';

export const MAX_LINES = 1000;

/** Placeholders `scripts/create-theme.mjs` knows how to substitute. */
export const TEMPLATE_TOKENS = [
  'THEME_ID',
  'DISPLAY_NAME',
  'CLASS_PREFIX',
  'MOUNT_ID',
  'STORAGE_PREFIX',
  'LIGHT_BG',
  'DARK_BG',
  'LIGHT_SURFACE',
  'DARK_SURFACE',
  'LIGHT_ACCENT',
  'LIGHT_ACCENT_INK',
  'LIGHT_ACCENT_FILL',
  'DARK_ACCENT',
  'DARK_ACCENT_INK',
  'DARK_ACCENT_FILL',
  'RADIUS',
  'FONT_STACK',
  'HEADER_BLUR',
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

/**
 * `ld-*` tokens that are shared infrastructure rather than a theme's classes:
 * SDK module paths, the scroll hook's contract class, and the low-memory flag.
 */
export const SHARED_CLASS_TOKENS = new Set([
  'ld-shared',
  'ld-theme',
  'ld-low-memory',
  'ld-main-scroll',
  'ld-reaction-img',
  'ld-safe-left',
  'ld-safe-right',
  'ld-safe-top',
  'ld-safe-bottom',
]);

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

/**
 * Yields `{ selector, declaration }` for every `display` declaration in a
 * stylesheet, so rules can be reasoned about without a CSS parser dependency.
 */
export function* displayDeclarations(text) {
  const source = text.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const block of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = block[1].replace(/\s+/g, ' ').trim();
    if (!selector || selector.startsWith('@') || /^\d+%$/.test(selector)) continue;
    const body = block[2];
    for (const decl of body.matchAll(/display\s*:\s*([^;]+);?/gi)) {
      yield { selector, declaration: `display: ${decl[1].trim()}` };
    }
  }
}

function stripCodeComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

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

    // Shared TS/TSX must not hardcode bare theme class names like `.ld-prose` or `.ld-icon-btn`;
    // every DOM class emitted or queried by shared must use `getThemeRuntime().classPrefix`
    // or a `data-ld-*` contract attribute.
    if (!file.endsWith('.css') && rel !== 'shared/theme/runtime.ts') {
      const code = stripCodeComments(text);
      const leaked = new Set();
      for (const match of code.matchAll(/(?<![-\w])ld-[a-z][a-z0-9]*(?:-[a-z0-9]+)*/g)) {
        const token = match[0];
        if (SHARED_CLASS_TOKENS.has(token)) continue;
        // Skip `data-ld-*` attributes (handled by negative lookbehind on `-`,
        // but double-guard `ld-theme-host` neutral fallback just in case).
        if (token === 'ld-theme-host') continue;
        leaked.add(token);
      }
      if (leaked.size > 0) {
        fail(
          `${rel} 在 shared 中硬编码了裸 ld-* 类名: ${[...leaked].slice(0, 5).join(', ')}；请改用 getThemeRuntime().classPrefix 或 data-ld-* 属性`
        );
      }
    }
  }
}

function isHttpUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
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
    if (runtime.classPrefix && !/^ld-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(runtime.classPrefix)) {
      fail(`${theme.id}: runtime.classPrefix "${runtime.classPrefix}" 格式不合法（应为 ld-<kebab-case>）`);
    }
    if (!isHttpUrl(runtime.siteOrigin)) {
      fail(`${theme.id}: runtime.siteOrigin "${runtime.siteOrigin}" 不是合法 http/https URL`);
    }
    if (!runtime.brand?.name || !runtime.brand?.logoSmall) {
      fail(`${theme.id}: runtime.brand.name / logoSmall 缺失`);
    }
    if (!runtime.colors?.light || !runtime.colors?.dark) {
      fail(`${theme.id}: runtime.colors.light / dark 缺失`);
    }
    if (!isHttpUrl(theme.manifest.userscript?.rawBase)) {
      fail(`${theme.id}: userscript.rawBase 缺失或不是合法 URL`);
    }
    if (!Array.isArray(theme.manifest.userscript?.origins) || theme.manifest.userscript.origins.length === 0) {
      fail(`${theme.id}: userscript.origins 为空，油猴 @match 会退化成默认值`);
    }
    if (!runtime.uploadClientId) {
      fail(`${theme.id}: runtime.uploadClientId 缺失`);
    }
    if (!existsSync(join(theme.root, theme.entry))) {
      fail(`${theme.id}: entry 文件不存在 (${theme.entry})`);
    }
    const budget = theme.manifest.build?.budget;
    if (budget) {
      for (const field of ['raw', 'gzip']) {
        if (budget[field] !== undefined && (!Number.isFinite(Number(budget[field])) || Number(budget[field]) <= 0)) {
          fail(`${theme.id}: build.budget.${field} 必须是正数`);
        }
      }
    }
  }
}

/**
 * Semantic anchors the browser acceptance scripts resolve against.
 *
 * `data-ld-part` decouples the live tests from class names: a theme may rename
 * every class and the checks still find their targets. The minimum set below is
 * what `dev-inject` / `dev-smoke` / `dev-a11y` cannot verify without — a theme
 * that omits them is not "different", it is unverifiable, and the failure only
 * shows up as a silently skipped browser check much later.
 *
 * Optional anchors (chat, spotlight, settings…) are warned about instead,
 * because the scaffold deliberately ships a smaller shell.
 */
export const REQUIRED_PARTS = ['topic-row', 'topbar', 'sheet-panel', 'sheet-scroll'];
export const RECOMMENDED_PARTS = [
  'article-title',
  'reply-dock',
  'dialog-card',
  'sheet-header',
  'sheet-layer',
];

function collectSemanticParts(files) {
  const found = new Set();
  const sharedUiImported = new Set();

  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/data-ld-part=\{?["'`]([a-z][a-z0-9-]*)["'`]/g)) {
      found.add(match[1]);
    }
    // Include semantic anchors provided by `@ld-shared/ui/*` components this theme imports.
    for (const match of text.matchAll(/from\s+['"]@ld-shared\/ui\/([^'"]+)['"]/g)) {
      sharedUiImported.add(match[1]);
    }
  }

  for (const mod of sharedUiImported) {
    for (const ext of ['', '.tsx', '.ts']) {
      const candidate = join(repoRoot, 'shared', 'ui', `${mod}${ext}`);
      if (!existsSync(candidate)) continue;
      const text = readFileSync(candidate, 'utf8');
      for (const match of text.matchAll(/data-ld-part=\{?["'`]([a-z][a-z0-9-]*)["'`]/g)) {
        found.add(match[1]);
      }
      break;
    }
  }

  return found;
}

function checkSemanticParts(theme, fail, warnings) {
  const files = sourceFiles(theme.root);
  if (files.length === 0) return;

  const found = collectSemanticParts(files);

  for (const part of REQUIRED_PARTS) {
    if (!found.has(part)) {
      fail(
        `${theme.id} 缺少必需的语义锚点 data-ld-part="${part}"，浏览器验收无法定位该节点`
      );
    }
  }
  for (const part of RECOMMENDED_PARTS) {
    if (!found.has(part)) {
      warnings.push(`${theme.id} 未提供 data-ld-part="${part}"，对应的验收检查会被跳过`);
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

    // Non-CSS sources carry class names as string literals; a bare `ld-foo`
    // there collides with another theme just like a selector would.
    if (!file.endsWith('.css') && prefix) {
      const stale = new Set();
      for (const match of text.matchAll(/(?<![-\w.])ld-[a-z][a-z0-9]*(?:-[a-z0-9]+)*/g)) {
        const cls = match[0];
        if (SHARED_CLASS_TOKENS.has(cls)) continue;
        if (cls === prefix || cls.startsWith(`${prefix}-`)) continue;
        stale.add(cls);
      }
      if (stale.size > 0) {
        fail(
          `${theme.id}/${rel} 有 ${stale.size} 个类名未带 ${prefix}- 前缀: ${[...stale].slice(0, 5).join(', ')}`
        );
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
              !SDK_CLASS_PREFIXES.includes(m[1]) &&
              !SHARED_CLASS_TOKENS.has(m[1])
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
      if (unprefixed.size > 0) {
        warnings.push(
          `${theme.id}/${rel} 在自身作用域内样式化了 Discourse 原生类: ${[...unprefixed].slice(0, 4).join(', ')}`
        );
      }
      // Cross-theme collision is a hard failure: two installed themes would
      // style each other's nodes.
      if (offPrefix.size > 0) {
        fail(
          `${theme.id}/${rel} 有 ${offPrefix.size} 个 ld- 类未带 ${prefix}- 前缀，两个主题同时安装时会互相命中: ${[...offPrefix].slice(0, 4).join(', ')}`
        );
      }

      // A flex/grid child is blockified (CSS Display §2.7), so an `inline-*`
      // declaration on it is inert. Catching it statically keeps a future reader
      // from "fixing" a computed `block` that is actually correct.
      for (const { selector, declaration } of displayDeclarations(text)) {
        if (!/display\s*:\s*inline/i.test(declaration)) continue;
        if (!/inline-reaction-img|reaction-img/.test(selector)) continue;
        warnings.push(
          `${theme.id}/${rel} 在 flex 子项上声明了 ${declaration.trim()}（${selector.slice(0, 40)}）：flex/grid 子项会被块化，该声明无效`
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
    const rel = relative(templateRoot, file).replace(/\\/g, '/');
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

  if (present.has('src/App.tsx')) {
    const appText = readFileSync(join(templateRoot, 'src', 'App.tsx'), 'utf8');
    for (const marker of ['data-ld-theme-root', 'data-ld-scroller']) {
      if (!appText.includes(marker)) {
        warnings.push(`templates/theme/src/App.tsx 未标记 ${marker}，共享的滚动/焦点 hook 会退化`);
      }
    }
  }

  if (present.has('src/main.tsx')) {
    const mainText = readFileSync(join(templateRoot, 'src', 'main.tsx'), 'utf8');
    for (const call of ['configureThemeRuntime(', 'configureStorageNamespace(', 'injectThemeStyles(']) {
      if (!mainText.includes(call)) {
        fail(`templates/theme/src/main.tsx 缺少 ${call}`);
      }
    }
  }

  const templateParts = collectSemanticParts(sourceFiles(templateRoot));
  for (const part of REQUIRED_PARTS) {
    if (!templateParts.has(part)) {
      fail(`templates/theme 缺少必需的语义锚点 data-ld-part="${part}"`);
    }
  }
}

/**
 * Guard against `[class*='-foo']` substring collisions in `shared/ui/*.css`.
 *
 * Prefix-agnostic stylesheets use `[class*='-foo']`; if the same stylesheet
 * also styles `-foos` or `-foo-bar`, an untagged `[class*='-foo']` silently
 * hits both elements (stacking paddings / collapsing icons). Enforcing
 * prefix-free suffixes here catches the defect statically in CI.
 */
function checkSharedUiCssCollisions(sharedFiles, fail) {
  for (const file of sharedFiles) {
    if (!file.endsWith('.css')) continue;
    const rel = posixPath(file);
    if (!rel.startsWith('shared/ui/')) continue;
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const allTokens = new Set();
    const untaggedTokens = new Set();

    for (const match of text.matchAll(/([a-z0-9]*)?\[class\*=['"](-[a-z0-9-]+)['"]\]/gi)) {
      const tag = (match[1] || '').trim();
      const token = match[2];
      allTokens.add(token);
      if (!tag) untaggedTokens.add(token);
    }

    const tokenList = [...allTokens];
    for (const prefixTok of untaggedTokens) {
      for (const other of tokenList) {
        if (other === prefixTok) continue;
        if (other.startsWith(prefixTok)) {
          // Allow deliberate base + modifier pairs like `-btn` & `-btn-primary` where the
          // component actually carries both classes (`class="...-btn ...-btn-primary"`).
          if (other === `${prefixTok}-primary` || other === `${prefixTok}-secondary`) continue;
          fail(
            `${rel} 存在子串选择器碰撞: [class*='${prefixTok}'] 会误命中 [class*='${other}']，请改用互斥后缀或标签限定`
          );
        }
      }
    }
  }
}

export function runChecks(options = {}) {
  const failures = [];
  const warnings = [];
  const fail = (message) => failures.push(message);

  const sharedFiles = sourceFiles(join(repoRoot, 'shared'));
  const allThemes = listThemes();
  const filterIds = Array.isArray(options.themeIds) && options.themeIds.length > 0 ? options.themeIds : null;
  const themes = filterIds
    ? allThemes.filter((t) => filterIds.includes(t.id) || filterIds.includes(t.dir))
    : allThemes;

  if (filterIds && themes.length === 0) {
    fail(`找不到指定主题: ${filterIds.join(', ')}`);
  }

  checkSharedBoundary(sharedFiles, allThemes, fail);
  checkSharedUiCssCollisions(sharedFiles, fail);
  checkManifests(allThemes, fail);
  for (const theme of themes) {
    checkThemeSources(theme, allThemes, fail, warnings);
    checkSemanticParts(theme, fail, warnings);
  }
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
  process.argv[1] &&
  resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (invokedDirectly) {
  const { ids } = parseThemeSelector(process.argv.slice(2));
  const report = runChecks({ themeIds: ids });
  console.log(JSON.stringify(report, null, 2));
  if (report.failures.length > 0) {
    console.error(`\n[check-architecture] ${report.failures.length} 项失败`);
    process.exit(1);
  }
  console.log('\n[check-architecture] 全部通过');
}
