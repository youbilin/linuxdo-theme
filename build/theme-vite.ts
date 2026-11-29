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

import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { UserConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';
import { buildUserscriptExclude } from '../shared/router/routes';

export interface ThemeRuntimeManifest {
  classPrefix: string;
  mountId: string;
  storagePrefix: string;
  uploadClientId: string;
  siteOrigin: string;
  brand: { name: string; logoSmall: string; logoFull: string };
  colors: { light: string; dark: string };
  menu: { toggleLabel: string };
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
  tags?: string[];
  runtime: ThemeRuntimeManifest;
  userscript: {
    namespace: string;
    homepage: string;
    support: string;
    rawBase: string;
    origins?: string[];
    connect?: string[];
  };
}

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
  const scriptUrl = `${rawBase}/themes/${manifest.id}/${distRel}`;

  return {
    root: themeRoot,
    resolve: {
      alias: {
        '@ld-shared': resolve(repoRoot, 'shared'),
      },
    },
    plugins: [
      preact(),
      monkey({
        entry: resolve(themeRoot, manifest.entry),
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
          grant: [
            'unsafeWindow',
            'GM_getValue',
            'GM_setValue',
            'GM_deleteValue',
            'GM_registerMenuCommand',
            'GM_addStyle',
            'GM_xmlhttpRequest',
          ],
        },
        build: {
          fileName: basename(manifest.dist),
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
    ],
    build: {
      outDir: resolve(themeRoot, 'dist'),
      emptyOutDir: true,
      target: 'es2022',
      minify: 'esbuild',
      reportCompressedSize: true,
    },
  };
}
