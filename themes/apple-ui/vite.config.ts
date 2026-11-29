import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import monkey from 'vite-plugin-monkey';

const THEME_ROOT = __dirname;
const SCRIPT_FILENAME = 'linuxdo-apple-ui.user.js';
const RAW_SCRIPT_URL =
  'https://raw.githubusercontent.com/youbilin/linuxdo-theme/main/themes/apple-ui/dist/linuxdo-apple-ui.user.js';

export default defineConfig({
  root: THEME_ROOT,
  resolve: {
    alias: {
      '@ld-shared': resolve(THEME_ROOT, '../../shared'),
    },
  },
  plugins: [
    preact(),
    monkey({
      entry: resolve(THEME_ROOT, 'src/main.tsx'),
      userscript: {
        name: 'linuxdo-apple-ui',
        namespace: 'https://github.com/youbilin/linuxdo-theme',
        version: '1.2.0',
        description:
          'Minimalist Apple-inspired SPA theme for LINUX DO (Discourse): Ceramic Light & Obsidian Dark, Liquid Glass TopBar, iPadOS floating reading sheet, Discourse reactions, Boost quick-reply & bookmarks, tag autocomplete, LDC Credit wallet & transfer, Connect Trust Level progress, native image paste upload & Spotlight search (⌘K).',
        author: 'youbilin',
        license: 'MIT',
        homepageURL: 'https://github.com/youbilin/linuxdo-theme',
        supportURL: 'https://github.com/youbilin/linuxdo-theme/issues',
        downloadURL: RAW_SCRIPT_URL,
        updateURL: RAW_SCRIPT_URL,
        match: ['https://linux.do/*', 'https://www.linux.do/*'],
        exclude: [
          'https://linux.do/login*',
          'https://linux.do/signup*',
          'https://linux.do/session/*',
          'https://linux.do/auth/*',
          'https://linux.do/admin*',
          'https://linux.do/chat*',
          'https://linux.do/my/preferences*',
          'https://linux.do/u/*/preferences*',
          'https://www.linux.do/login*',
          'https://www.linux.do/signup*',
          'https://www.linux.do/session/*',
          'https://www.linux.do/auth/*',
          'https://www.linux.do/admin*',
          'https://www.linux.do/chat*',
        ],
        icon: 'https://cdn3.ldstatic.com/original/4X/c/c/d/ccd8c210609d498cbeb3d5201d4c259348447562.png',
        'run-at': 'document-start',
        connect: ['credit.linux.do', 'connect.linux.do'],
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
        fileName: SCRIPT_FILENAME,
        cssSideEffects: () => {
          return (e: string) => {
            if (typeof GM_addStyle == 'function') {
              GM_addStyle(e);
              return;
            }
            const mountCss = () => {
              const target = document.head || document.documentElement;
              if (!target) return false;
              const o = document.createElement('style');
              o.textContent = e;
              target.append(o);
              return true;
            };
            if (!mountCss()) {
              const mo = new MutationObserver(() => {
                if (mountCss()) mo.disconnect();
              });
              mo.observe(document, { childList: true, subtree: true });
            }
          };
        },
      },
    }),
  ],
  build: {
    outDir: resolve(THEME_ROOT, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    minify: 'esbuild',
  },
});
