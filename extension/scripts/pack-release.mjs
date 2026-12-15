#!/usr/bin/env node
/**
 * Builds submission-ready release packages for both:
 *   1. Chrome Web Store  -> release/chrome-web-store/
 *   2. Microsoft Edge Add-ons -> release/edge-addons/
 *
 * Each package includes:
 *   - Clean MV3 .zip (manifest.json at archive root, zero dev/map files)
 *   - store-assets/ (1280x800 PNG screenshots, 440x280 promo tile, 128px icon)
 *   - STORE-LISTING.md (ready-to-paste bilingual listing + permission justifications)
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const extRoot = resolve(__dirname, '..');
const repoRoot = resolve(extRoot, '..');
const distDir = join(extRoot, 'dist');
const releaseRoot = join(repoRoot, 'release');
const storeAssetsSrc = join(releaseRoot, 'store-assets');

function createZip(sourceDir, outZipPath) {
  if (existsSync(outZipPath)) rmSync(outZipPath, { force: true });
  if (process.platform === 'win32') {
    const psCmd = `Compress-Archive -Path '${sourceDir}\\*' -DestinationPath '${outZipPath}' -CompressionLevel Optimal -Force`;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', psCmd], { stdio: 'inherit' });
  } else {
    execFileSync('zip', ['-rq', '-9', outZipPath, '.'], { cwd: sourceDir, stdio: 'inherit' });
  }
}

function buildListingDoc(storeName, version) {
  return `# ${storeName} Submission Kit — LINUX DO Theme Studio v${version}

## 1. Extension Name
- **中文**: LINUX DO 多主题与办公站点融合扩展
- **English**: LINUX DO Theme Studio & Workplace Fusion

## 2. Short Summary (<= 132 chars)
- **中文**: 面向 LINUX DO 的全 Preact 多主题切换（Apple UI / 飞书 / Word / Excel / 企微 / Claude Code 终端）、6 大办公站点无壳穿插与全局老板键扩展。
- **English**: All-Preact multi-theme switcher (Apple UI, Feishu, Word, Excel, WeCom, Claude Code/Codex CLI) & frameless workplace fusion for LINUX DO.

## 3. Category & Language
- **Category**: Productivity / 效率工具
- **Languages**: Simplified Chinese (zh_CN), English (en)

## 4. Detailed Description (中文)
LINUX DO Theme Studio 是一款专为 LINUX DO（Discourse 3.5+）社区打造的高性能、零内存泄漏 Manifest V3 浏览器扩展：

- **Apple UI 液态玻璃控制中心（Popup + Chrome/Edge 侧边栏双态）**：支持 Ceramic Light / Obsidian Dark，顶部智能感知当前标签页，一键切换「原版界面 + 6 套独立主题」，未启用主题 0 字节内存占用，改设置零重载原地生效。
- **6 套纯血独立 Preact 主题**：Apple UI、飞书云文档、Word 文档视图、Excel 摸鱼表格（腾讯文档 / MS Office 双皮肤）、纯独立企业微信 5.x、终端 TUI（Claude Code CLI / OpenAI Codex CLI 双模式）。支持分类大类与子等级（如开发调优 Lv1/Lv2/Lv3）细选。
- **6 大真实办公站点无壳穿插 + 跨站阅读接力**：支持 GitHub、飞书云文档/知识库（任意租户前缀）、飞书网页聊天、腾讯文档/企微微文档、钉钉网页版、腾讯企业邮箱。默认休眠零占用、公司域名零 localStorage 痕迹、按 Alt+M 穿插、按 Alt+B 浏览器级全局老板键 0ms 还原。
- **共享 16 项社区治理与效率工具**：黑名单、彩色用户备注、屏蔽词（ReDoS 防护）、水贴折叠、关注词高亮、顺序分页与中间楼层补齐、图片灯箱、本地稍后阅读队列与可选分片云同步（chrome.storage.sync）。

## 5. Permission Justifications (For Store Reviewers)
- \`storage\`: Persists user theme choice, content governance lists (blacklist, remarks, watch/mute keywords), local Read-Later queue, and opt-in sharded \`chrome.storage.sync\` settings. Zero data is sent to any third-party server.
- \`tabs\`: Queries the active tab URL to display the current-site status banner in the popup, and broadcasts live config updates / global Boss Key (\`Alt+B\`) across matched tabs.
- \`sidePanel\`: Allows users to expand the Apple UI control panel into Chrome/Edge's native Side Panel for spacious governance list & Read-Later management.
- \`host_permissions\` (\`linux.do\`, \`idcflare.com\`): Used exclusively by the Service Worker proxy (\`LD_PROXY_FETCH\` / \`LD_PROXY_MEDIA\`) with a strict origin allowlist to fetch Discourse JSON and images when the user activates embedded fusion on a workplace tab, reusing the user's own authenticated browser session.
- **Privacy Policy**: This extension collects ZERO personal data, analytics, or telemetry. All settings and local bookmarks stay strictly inside the user's browser storage.
`;
}

function main() {
  // 1. Ensure fresh MV3 dist build
  execFileSync(process.execPath, [join(__dirname, 'build-extension.mjs')], { stdio: 'inherit' });

  const manifest = JSON.parse(readFileSync(join(distDir, 'manifest.json'), 'utf8'));
  const version = manifest.version || '2.3.0';

  const targets = [
    {
      dirName: 'chrome-web-store',
      storeName: 'Chrome Web Store',
      zipName: `linuxdo-theme-extension-v${version}-chrome.zip`,
    },
    {
      dirName: 'edge-addons',
      storeName: 'Microsoft Edge Add-ons',
      zipName: `linuxdo-theme-extension-v${version}-edge.zip`,
    },
  ];

  const iconSrc = join(extRoot, 'icons', 'linuxdo-logo.png');

  for (const t of targets) {
    const outDir = join(releaseRoot, t.dirName);
    const assetsDir = join(outDir, 'store-assets');
    mkdirSync(assetsDir, { recursive: true });

    const zipPath = join(outDir, t.zipName);
    createZip(distDir, zipPath);

    if (existsSync(iconSrc)) {
      copyFileSync(iconSrc, join(assetsDir, 'icon-128.png'));
    }

    if (existsSync(storeAssetsSrc)) {
      for (const f of readdirSync(storeAssetsSrc)) {
        if (f.endsWith('.png') || f.endsWith('.jpg')) {
          copyFileSync(join(storeAssetsSrc, f), join(assetsDir, f));
        }
      }
    }

    writeFileSync(join(outDir, 'STORE-LISTING.md'), buildListingDoc(t.storeName, version), 'utf8');
    const sizeKb = (statSync(zipPath).size / 1024).toFixed(1);
    console.log(`[pack-release] ${t.storeName} -> release/${t.dirName}/${t.zipName} (${sizeKb} kB)`);
  }
}

main();
