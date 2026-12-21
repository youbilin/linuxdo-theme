#!/usr/bin/env node
/**
 * Builds the MV3 browser extension into `extension/dist/`:
 *   - manifest.json
 *   - background.js (ES module service worker)
 *   - content.js (classic IIFE content script; zero theme code bundled!)
 *   - panel.html / panel.css / panel.js (Preact popup + side panel)
 *   - themes/<id>.js (independent lazy ES module chunks for each theme)
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import preact from '@preact/preset-vite';
import { listThemes } from '../../scripts/themes.mjs';

const extRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(extRoot, '..');
const outDir = join(extRoot, 'dist');
const themesOutDir = join(outDir, 'themes');
const hostsOutDir = join(outDir, 'hosts');
const sharedDir = join(repoRoot, 'shared');

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

async function bundleEntry({ entry, fileName, format, targetDir, isLib = false }) {
  await build({
    configFile: false,
    logLevel: 'silent',
    root: repoRoot,
    resolve: {
      alias: {
        '@ld-shared': sharedDir,
      },
    },
    plugins: [preact()],
    esbuild: {
      legalComments: 'none',
      drop: ['debugger'],
    },
    build: {
      outDir: targetDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: 'esbuild',
      cssMinify: 'esbuild',
      ...(isLib
        ? {
            lib: {
              entry,
              formats: [format],
              fileName: () => fileName,
            },
          }
        : {
            rollupOptions: {
              input: entry,
              output: {
                format,
                entryFileNames: fileName,
                inlineDynamicImports: true,
              },
            },
          }),
    },
  });
}

async function bundleSharedEsEntries({ entries, targetDir }) {
  await build({
    configFile: false,
    logLevel: 'silent',
    root: repoRoot,
    resolve: {
      alias: {
        '@ld-shared': sharedDir,
      },
    },
    plugins: [preact()],
    esbuild: {
      legalComments: 'none',
      drop: ['debugger'],
    },
    build: {
      outDir: targetDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: 'esbuild',
      cssMinify: 'esbuild',
      rollupOptions: {
        input: entries,
        preserveEntrySignatures: 'strict',
        output: {
          format: 'es',
          entryFileNames: '[name].js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          manualChunks(id) {
            const norm = id.replace(/\\/g, '/');
            if (norm.includes('/node_modules/preact/')) return 'preact';
            if (norm.includes('/shared/') && !norm.includes('.css')) return 'shared-core';
            return undefined;
          },
        },
      },
    },
  });
}

function getDirTotalSize(dir) {
  let total = 0;
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name);
    if (name.isDirectory()) total += getDirTotalSize(full);
    else if (name.isFile()) total += statSync(full).size;
  }
  return total;
}

async function main() {
  const start = Date.now();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(themesOutDir, { recursive: true });
  mkdirSync(hostsOutDir, { recursive: true });

  // 1. Static manifest + panel assets + official LINUX DO logo icons
  cpSync(join(extRoot, 'manifest.json'), join(outDir, 'manifest.json'));
  cpSync(join(extRoot, 'src', 'panel', 'panel.html'), join(outDir, 'panel.html'));
  cpSync(join(extRoot, 'src', 'panel', 'panel.css'), join(outDir, 'panel.css'));
  if (existsSync(join(extRoot, 'icons'))) {
    cpSync(join(extRoot, 'icons'), join(outDir, 'icons'), { recursive: true });
  }

  // 2. Core extension scripts
  await bundleEntry({
    entry: join(extRoot, 'src', 'background', 'index.ts'),
    fileName: 'background.js',
    format: 'es',
    targetDir: outDir,
  });
  await bundleEntry({
    entry: join(extRoot, 'src', 'content', 'boot.ts'),
    fileName: 'content.js',
    format: 'iife',
    targetDir: outDir,
  });
  await bundleEntry({
    entry: join(extRoot, 'src', 'content', 'host-boot.ts'),
    fileName: 'host-boot.js',
    format: 'iife',
    targetDir: outDir,
  });
  await bundleEntry({
    entry: join(extRoot, 'src', 'panel', 'main.tsx'),
    fileName: 'panel.js',
    format: 'es',
    targetDir: outDir,
  });

  // 2b & 3. Unified multi-entry ES build for all 5 workplace hosts + 6 themes
  //         so Preact & shared-core are emitted once into `chunks/*.js`!
  const hostChunks = [
    { id: 'github', entry: join(extRoot, 'src', 'hosts', 'github', 'entry.ts') },
    { id: 'feishu', entry: join(extRoot, 'src', 'hosts', 'feishu', 'entry.ts') },
    { id: 'tencent', entry: join(extRoot, 'src', 'hosts', 'tencent', 'entry.ts') },
    { id: 'chat', entry: join(extRoot, 'src', 'hosts', 'chat', 'entry.ts') },
    { id: 'mail', entry: join(extRoot, 'src', 'hosts', 'mail', 'entry.ts') },
  ];

  const themes = listThemes();
  const sharedEntries = {};
  for (const hc of hostChunks) {
    sharedEntries[`hosts/${hc.id}`] = hc.entry;
  }
  for (const theme of themes) {
    const entry = join(theme.root, theme.entry);
    if (!existsSync(entry)) {
      throw new Error(`[build-extension] 缺少入口: ${entry}`);
    }
    sharedEntries[`themes/${theme.id}`] = entry;
  }

  await bundleSharedEsEntries({
    entries: sharedEntries,
    targetDir: outDir,
  });

  // 4. Isolation assertions: content.js & host-boot.js must stay lean and never inline UI chunks
  const contentCode = readFileSync(join(outDir, 'content.js'), 'utf8');
  for (const marker of ['ld-lark-root', 'ld-word-root', 'ld-excel-root', 'ld-wecom-root', 'ld-term-root']) {
    if (contentCode.includes(marker)) {
      throw new Error(`[build-extension] 懒加载隔离失败: content.js 意外内联了主题标记 "${marker}"`);
    }
  }
  const hostBootCode = readFileSync(join(outDir, 'host-boot.js'), 'utf8');
  for (const marker of [
    'ld-gh-host-root',
    'ld-feishu-embedded-root',
    'ld-tencent-embedded-root',
    'ld-chat-embedded-root',
    'ld-mail-embedded-root',
  ]) {
    if (hostBootCode.includes(marker)) {
      throw new Error(`[build-extension] 懒加载隔离失败: host-boot.js 意外内联了宿主 UI "${marker}"`);
    }
  }
  for (const hc of hostChunks) {
    const code = readFileSync(join(hostsOutDir, `${hc.id}.js`), 'utf8');
    if (!code.includes('mountHostApp')) {
      throw new Error(`[build-extension] hosts/${hc.id}.js 缺少 mountHostApp 导出`);
    }
  }

  console.log(`\n[build-extension] MV3 扩展构建完成 (${Date.now() - start}ms) → extension/dist/`);
  for (const file of ['background.js', 'content.js', 'host-boot.js', 'panel.js']) {
    const size = statSync(join(outDir, file)).size;
    console.log(`  ${file.padEnd(26)} ${formatKb(size)}`);
  }
  const chunksOutDir = join(outDir, 'chunks');
  if (existsSync(chunksOutDir)) {
    for (const chunkFile of readdirSync(chunksOutDir).sort()) {
      const size = statSync(join(chunksOutDir, chunkFile)).size;
      console.log(`  ${`chunks/${chunkFile}`.padEnd(26)} ${formatKb(size)}  (shared ES chunk)`);
    }
  }
  for (const hc of hostChunks) {
    const size = statSync(join(hostsOutDir, `${hc.id}.js`)).size;
    console.log(`  ${`hosts/${hc.id}.js`.padEnd(26)} ${formatKb(size)}  (lazy ES entry)`);
  }
  for (const theme of themes) {
    const file = join(themesOutDir, `${theme.id}.js`);
    const size = statSync(file).size;
    const code = readFileSync(file, 'utf8');
    if (!code.includes('mountTheme')) {
      throw new Error(`[build-extension] themes/${theme.id}.js 缺少 mountTheme 导出`);
    }
    console.log(`  ${`themes/${theme.id}.js`.padEnd(26)} ${formatKb(size)}  (lazy ES entry)`);
  }
  const totalBytes = getDirTotalSize(outDir);
  console.log(`  TOTAL extension/dist/      ${(totalBytes / 1024).toFixed(1)} kB (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
