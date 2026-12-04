/* ==========================================================================
   Theme build config factory
   A theme's `vite.config.ts` is now three lines:

     import { defineConfig } from 'vite';
     import { createThemeViteConfig } from '../../build/theme-vite';
     export default defineConfig(createThemeViteConfig(__dirname));

   Everything theme-specific (name, version, description, download URL,
   userscript excludes) comes from `theme.json`, so metadata can no longer
   drift between package.json / theme.json / vite.config.ts.
   ========================================================================== */

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, resolve, sep } from 'node:path';
import type { Plugin, UserConfig } from 'vite';
import { transform as esbuildTransform } from 'esbuild';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';
import { buildUserscriptExclude } from '../shared/router/routes';

/**
 * Finalizes the userscript output after `vite-plugin-monkey` runs its internal
 * non-minified IIFE pass (`minify: false`). Preserves the `// ==UserScript==`
 * banner verbatim while running full esbuild minification on the JS body with
 * UTF-8 charset so CJK literals stay compact instead of `\uXXXX`-escaped.
 */
function ldMinifyUserscriptPlugin(): Plugin {
  const BANNER_END = '// ==/UserScript==';
  return {
    name: 'ld-minify-userscript',
    enforce: 'post',
    apply: 'build',
    async generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk' || !chunk.fileName.endsWith('.user.js')) continue;
        const idx = chunk.code.indexOf(BANNER_END);
        if (idx === -1) continue;
        const header = chunk.code.slice(0, idx + BANNER_END.length);
        const body = chunk.code.slice(idx + BANNER_END.length);
        const result = await esbuildTransform(body, {
          minify: true,
          target: 'es2022',
          charset: 'utf8',
          legalComments: 'none',
        });
        chunk.code = `${header}\n\n${result.code}`;
      }
    },
  };
}

const STICKER_MIME: Record<string, string> = {
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

/** Serves `assets/stickers/*` under `/__ld_stickers/*` during local `vite dev`. */
function ldStickerAssetsPlugin(repoRoot: string): Plugin {
  const stickersDir = resolve(repoRoot, 'assets', 'stickers');
  const stickersPrefix = stickersDir.endsWith(sep) ? stickersDir : `${stickersDir}${sep}`;
  return {
    name: 'ld-sticker-assets',
    configureServer(server) {
      server.middlewares.use('/__ld_stickers', (req, res, next) => {
        const rawPath = (req.url || '').split('?')[0].replace(/^\/+/, '');
        let decoded = '';
        try {
          decoded = decodeURIComponent(rawPath);
        } catch {
          next();
          return;
        }
        if (!decoded || decoded.includes('..') || decoded.includes('\\')) {
          next();
          return;
        }
        const target = resolve(stickersDir, decoded);
        if (!target.startsWith(stickersPrefix) || !existsSync(target) || !statSync(target).isFile()) {
          next();
          return;
        }
        const ext = extname(target).toLowerCase();
        res.setHeader('Content-Type', STICKER_MIME[ext] || 'application/octet-stream');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        createReadStream(target).pipe(res);
      });
    },
  };
}

export interface ThemeRuntimeManifest {
  classPrefix: string;
  mountId: string;
  storagePrefix: string;
  uploadClientId: string;
  siteOrigin: string;
  brand: { name: string; logoSmall: string; logoFull: string };
  colors: { light: string; dark: string };
  menu: { toggleLabel: string };
  preset?: string;
  features?: string[];
  defaults?: {
    density?: 'compact' | 'comfortable' | 'spacious';
    layoutMode?: 'topbar' | 'sidebar' | 'split';
    readerMode?: 'sheet' | 'centered' | 'split';
    motionProfile?: 'silky' | 'snappy' | 'reduced';
    accentPreset?: 'theme' | 'ocean' | 'emerald' | 'violet' | 'amber' | 'rose';
    fontScale?: 'sm' | 'md' | 'lg';
  };
  extraSites?: Array<{
    id: string;
    name: string;
    url: string;
    desc?: string;
    icon?: string;
    group: 'subsystem' | 'metaverse' | 'community' | 'social' | 'custom';
    openInNewTab?: boolean;
  }>;
  stickerPacks?: string[];
  stickerCdnBase?: string;
  stickerFallbackBase?: string;
}

export interface ThemeManifest {
  id: string;
  name: string;
  displayName: string;
  version: string;
  author: string;
  license: string;
  description: string;
  entry: string;
  dist: string;
  build?: {
    budget?: {
      raw?: number;
      gzip?: number;
    };
  };
  tags?: string[];
  runtime: ThemeRuntimeManifest;
  userscript: {
    namespace: string;
    homepage: string;
    support: string;
    rawBase: string;
    origins?: string[];
    connect?: string[];
    grant?: string[];
  };
}

const DEFAULT_GRANTS = [
  'unsafeWindow',
  'GM_getValue',
  'GM_setValue',
  'GM_deleteValue',
  'GM_registerMenuCommand',
  'GM_addStyle',
  'GM_xmlhttpRequest',
];

export function readThemeManifest(themeRoot: string): ThemeManifest {
  const manifestPath = resolve(themeRoot, 'theme.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`[theme-vite] 缺少 theme.json: ${manifestPath}`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ThemeManifest;
  const required: Array<keyof ThemeManifest> = [
    'id',
    'name',
    'displayName',
    'version',
    'entry',
    'dist',
    'runtime',
    'userscript',
  ];
  for (const key of required) {
    if (!manifest[key]) throw new Error(`[theme-vite] theme.json 缺少字段 "${String(key)}"`);
  }
  for (const key of ['classPrefix', 'mountId', 'storagePrefix'] as const) {
    if (!manifest.runtime[key]) {
      throw new Error(`[theme-vite] theme.json 缺少字段 "runtime.${key}"`);
    }
  }
  if (!manifest.runtime.brand?.logoSmall) {
    throw new Error('[theme-vite] theme.json 缺少字段 "runtime.brand.logoSmall"');
  }
  if (!manifest.userscript.rawBase) {
    throw new Error('[theme-vite] theme.json 缺少字段 "userscript.rawBase"');
  }
  if (!existsSync(resolve(themeRoot, manifest.entry))) {
    throw new Error(`[theme-vite] entry 不存在: ${resolve(themeRoot, manifest.entry)}`);
  }
  return manifest;
}

export function createThemeViteConfig(themeRoot: string): UserConfig {
  const repoRoot = resolve(themeRoot, '../..');
  const manifest = readThemeManifest(themeRoot);
  const origins = manifest.userscript.origins?.length
    ? manifest.userscript.origins
    : ['https://linux.do', 'https://www.linux.do'];
  const rawBase = manifest.userscript.rawBase.replace(/\/+$/, '');
  const distRel = manifest.dist.replace(/^\.?\//, '');
  const distAbs = resolve(themeRoot, manifest.dist);
  const scriptUrl = `${rawBase}/themes/${manifest.id}/${distRel}`;
  const grants = manifest.userscript.grant?.length ? manifest.userscript.grant : DEFAULT_GRANTS;

  return {
    root: themeRoot,
    server: {
      fs: {
        // Allow Vite dev server to read `@ld-shared/*` outside `themes/<id>`.
        allow: [repoRoot],
      },
    },
    resolve: {
      alias: {
        '@ld-shared': resolve(repoRoot, 'shared'),
      },
    },
    plugins: [
      ldStickerAssetsPlugin(repoRoot),
      preact(),
      monkey({
        entry: resolve(themeRoot, manifest.entry),
        server: {
          // Expose GM_* globals on window during `vite` dev mode so shared
          // storage, GM_addStyle and GM_xmlhttpRequest work under HMR too.
          mountGmApi: true,
        },
        userscript: {
          name: manifest.name,
          namespace: manifest.userscript.namespace,
          version: manifest.version,
          description: manifest.description,
          author: manifest.author,
          license: manifest.license,
          homepageURL: manifest.userscript.homepage,
          supportURL: manifest.userscript.support,
          downloadURL: scriptUrl,
          updateURL: scriptUrl,
          match: origins.map((origin) => `${origin.replace(/\/+$/, '')}/*`),
          exclude: buildUserscriptExclude(origins),
          icon: manifest.runtime.brand.logoSmall,
          'run-at': 'document-start',
          connect: manifest.userscript.connect || [],
          grant: grants,
        },
        build: {
          fileName: basename(distAbs),
          cssSideEffects: () => {
            return (css: string) => {
              if (typeof GM_addStyle === 'function') {
                GM_addStyle(css);
                return;
              }
              const mountCss = () => {
                const target = document.head || document.documentElement;
                if (!target) return false;
                const style = document.createElement('style');
                style.textContent = css;
                target.append(style);
                return true;
              };
              if (!mountCss()) {
                const observer = new MutationObserver(() => {
                  if (mountCss()) observer.disconnect();
                });
                observer.observe(document, { childList: true, subtree: true });
              }
            };
          },
        },
      }),
      ldMinifyUserscriptPlugin(),
    ],
    esbuild: {
      legalComments: 'none',
      drop: ['debugger'],
    },
    build: {
      outDir: dirname(distAbs),
      emptyOutDir: true,
      target: 'es2022',
      minify: 'esbuild',
      cssMinify: 'esbuild',
      reportCompressedSize: true,
    },
  };
}
