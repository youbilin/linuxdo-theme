#!/usr/bin/env node
/**
 * Uploads a local sticker pack (`assets/stickers/<id>/*`) to LINUX DO's native
 * image CDN (`POST /uploads.json`) using the logged-in Chrome debug browser
 * (CDP port 9222), saves the permanent `cdn3.ldstatic.com` URLs into
 * `assets/stickers/<id>/pack.json`, and runs `stickers:sync` to regenerate
 * `shared/stickers/builtin-packs.ts`.
 *
 * Usage:
 *   npm run stickers:upload -- --id=lulu18
 *   npm run stickers:upload -- --id=lulu18 --force
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { connect, parseArgs, repoRoot } from './lib/harness.mjs';

const MIME = {
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

const args = parseArgs();
const id = args.one('id', '');
const force = args.flag('force');
const cdp = args.one('cdp', process.env.LINUXDO_CDP || 'http://127.0.0.1:9222');

if (!id) {
  console.error('用法: npm run stickers:upload -- --id=<pack-id> [--force]');
  process.exit(1);
}

const packDir = join(repoRoot, 'assets', 'stickers', id);
const manifestPath = join(packDir, 'pack.json');
if (!existsSync(manifestPath)) {
  console.error(`[stickers:upload] 找不到 pack.json: ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (!Array.isArray(manifest.items) || manifest.items.length === 0) {
  console.error(`[stickers:upload] pack.json 没有可上传的图片项: ${manifestPath}`);
  process.exit(1);
}

const pending = manifest.items.filter((item) => force || !item.url || !/^https?:\/\//i.test(item.url));
if (pending.length === 0) {
  console.log(`[stickers:upload] "${manifest.name}" (${id}) 全部 ${manifest.items.length} 张已有直链，跳过上传。`);
  spawnSync(process.execPath, [join(repoRoot, 'scripts', 'import-stickers.mjs'), '--sync'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  process.exit(0);
}

const { page, detach } = await connect({ cdp });
try {
  // Ensure we are on linux.do with a valid session + CSRF token.
  if (!/^https:\/\/(www\.)?linux\.do\b/i.test(page.url())) {
    await page.goto('https://linux.do/latest', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  }

  const csrf = await page.evaluate(async () => {
    const meta = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')?.trim();
    if (meta && meta !== 'undefined' && meta !== 'null') return meta;
    const res = await fetch('/session/csrf.json', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!res.ok) return '';
    const json = await res.json();
    return json.csrf || '';
  });

  if (!csrf) {
    throw new Error('未能获取 CSRF token，请确认调试浏览器已登录 https://linux.do');
  }

  console.log(`[stickers:upload] 开始上传 "${manifest.name}" (${id})：共 ${pending.length} 张图片到 LINUX DO 图床…`);

  let uploadedCount = 0;
  for (let i = 0; i < manifest.items.length; i += 1) {
    const item = manifest.items[i];
    if (!force && item.url && /^https?:\/\//i.test(item.url)) continue;

    const filePath = join(packDir, item.file);
    if (!existsSync(filePath)) {
      throw new Error(`缺少本地图片文件: ${filePath}`);
    }
    const base64 = readFileSync(filePath).toString('base64');
    const mime = MIME[extname(item.file).toLowerCase()] || 'application/octet-stream';
    const uploadName = `${id}_${item.file}`;

    let result = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      result = await page.evaluate(
        async ({ b64, fileName, mimeType, csrfToken }) => {
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let k = 0; k < binary.length; k += 1) bytes[k] = binary.charCodeAt(k);
          const blob = new Blob([bytes], { type: mimeType });
          const fd = new FormData();
          fd.append('type', 'composer');
          fd.append('synchronous', 'true');
          fd.append('files[]', blob, fileName);

          const res = await fetch('/uploads.json?client_id=ld-sticker-sync', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              Accept: 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              'X-CSRF-Token': csrfToken,
              'Discourse-Present': 'true',
              'Discourse-Logged-In': 'true',
            },
            body: fd,
          });
          const text = await res.text();
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {
            /* ignore */
          }
          const retryAfter = Number(res.headers.get('retry-after') || 0);
          return { status: res.status, retryAfter, json, text: text.slice(0, 200) };
        },
        { b64: base64, fileName: uploadName, mimeType: mime, csrfToken: csrf }
      );

      if (result.status === 429) {
        const serverWait = Number(result.json?.extras?.wait_seconds || result.retryAfter || 0);
        const waitSec = Math.max(serverWait + 2, 15 * (attempt + 1));
        console.log(`  [429] ${item.file} 触发限流，等待 ${waitSec}s 后继续…`);
        await page.waitForTimeout(waitSec * 1000);
        continue;
      }
      break;
    }

    if (!result || result.status < 200 || result.status >= 300 || !result.json?.url) {
      throw new Error(
        `上传 ${item.file} 失败 (HTTP ${result?.status ?? 0}): ${JSON.stringify(result?.json?.errors || result?.text)}`
      );
    }

    const rawUrl = String(result.json.url);
    const fullUrl = rawUrl.startsWith('//')
      ? `https:${rawUrl}`
      : rawUrl.startsWith('/')
        ? `https://linux.do${rawUrl}`
        : rawUrl;

    item.url = fullUrl;
    if (result.json.short_url) item.shortUrl = String(result.json.short_url);
    if (result.json.width) item.width = Number(result.json.width);
    if (result.json.height) item.height = Number(result.json.height);
    uploadedCount += 1;

    // Persist progressively after each upload so interruption never loses completed URLs.
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(`  [${String(uploadedCount).padStart(2, '0')}/${pending.length}] ${item.file} → ${fullUrl}`);

    // Gentle pacing to avoid Discourse upload rate limiting.
    if (uploadedCount < pending.length) {
      await page.waitForTimeout(900);
    }
  }

  console.log(`[stickers:upload] 上传完成（${uploadedCount} 张），正在同步 builtin-packs.ts…`);
  const sync = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'import-stickers.mjs'), '--sync'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (sync.error || (sync.status ?? 1) !== 0) {
    process.exit(sync.status ?? 1);
  }
} finally {
  await detach();
}
