#!/usr/bin/env node
/**
 * Imports a folder of sticker images into `assets/stickers/<id>/` and
 * regenerates `shared/stickers/builtin-packs.ts` so every theme can enable
 * the pack declaratively in `theme.json` without bloating the userscript
 * bundle with inline base64 data.
 *
 * Usage:
 *   npm run stickers:import -- --src="D:\Desktop\a\噜噜18" --id=lulu18 --name="噜噜18"
 *   npm run stickers:sync
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const stickersRoot = join(repoRoot, 'assets', 'stickers');
const generatedOut = join(repoRoot, 'shared', 'stickers', 'builtin-packs.ts');

const SUPPORTED_EXTS = new Set(['.gif', '.png', '.webp', '.jpg', '.jpeg']);

function parseCli(argv) {
  const map = new Map();
  const flags = new Set();
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq > 0) {
      map.set(token.slice(2, eq), token.slice(eq + 1));
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      map.set(token.slice(2), argv[i + 1]);
      i += 1;
    } else {
      flags.add(token.slice(2));
    }
  }
  return { get: (k, fb = '') => map.get(k) ?? fb, has: (k) => flags.has(k) || map.has(k) };
}

/** Reads natural width/height for GIF, PNG, WebP (VP8X/VP8/VP8L) without native deps. */
function readImageDimensions(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length >= 10 && buf.subarray(0, 3).toString('ascii') === 'GIF') {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (
    buf.length >= 30 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    const chunk = buf.subarray(12, 16).toString('ascii');
    if (chunk === 'VP8X') {
      const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width: w, height: h };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const b0 = buf[21];
      const b1 = buf[22];
      const b2 = buf[23];
      const b3 = buf[24];
      return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
    }
  }
  return { width: 240, height: 240 };
}

function importPack({ src, id, name, displaySize }) {
  if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id)) {
    throw new Error(`非法表情包 id "${id}"：仅允许小写字母、数字、-、_，长度 1-32`);
  }
  if (!existsSync(src)) {
    throw new Error(`源目录不存在: ${src}`);
  }
  const files = readdirSync(src)
    .filter((f) => SUPPORTED_EXTS.has(extname(f).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'en'));

  if (files.length === 0) {
    throw new Error(`源目录里没有找到支持的图片文件 (.gif/.png/.webp/.jpg): ${src}`);
  }

  const destDir = join(stickersRoot, id);
  if (existsSync(destDir)) {
    for (const old of readdirSync(destDir)) {
      if (SUPPORTED_EXTS.has(extname(old).toLowerCase())) {
        rmSync(join(destDir, old), { force: true });
      }
    }
  }
  mkdirSync(destDir, { recursive: true });

  const padLen = Math.max(2, String(files.length).length);
  const items = [];
  for (let i = 0; i < files.length; i += 1) {
    const srcFile = join(src, files[i]);
    const ext = extname(files[i]).toLowerCase();
    const indexStr = String(i + 1).padStart(padLen, '0');
    const outName = `${indexStr}${ext}`;
    const destFile = join(destDir, outName);
    copyFileSync(srcFile, destFile);
    const { width, height } = readImageDimensions(destFile);
    items.push({
      file: outName,
      label: `${name}-${indexStr}`,
      width,
      height,
    });
  }

  const manifest = {
    id,
    name,
    displaySize: Number(displaySize) || 120,
    cover: items[0].file,
    items,
  };
  writeFileSync(join(destDir, 'pack.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`[stickers:import] 已导入 "${name}" (${id})：${items.length} 张表情 → assets/stickers/${id}/`);
}

function syncRegistry() {
  mkdirSync(join(repoRoot, 'shared', 'stickers'), { recursive: true });
  const packs = [];
  if (existsSync(stickersRoot)) {
    const dirs = readdirSync(stickersRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b, 'en'));

    for (const dir of dirs) {
      const manifestPath = join(stickersRoot, dir, 'pack.json');
      if (!existsSync(manifestPath)) continue;
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      if (!manifest?.id || !Array.isArray(manifest.items) || manifest.items.length === 0) continue;
      packs.push(manifest);
    }
  }

  const compactPacks = packs.map((p) => {
    const uniformSize =
      p.items.every((it) => it.width === p.items[0].width && it.height === p.items[0].height);
    const rawUrls = p.items.map((it) => (typeof it.url === 'string' ? it.url : ''));
    const validUrls = rawUrls.filter((u) => /^https?:\/\//i.test(u));
    let urlBase;
    if (validUrls.length > 1) {
      let prefix = validUrls[0];
      for (let i = 1; i < validUrls.length; i += 1) {
        while (prefix && !validUrls[i].startsWith(prefix)) {
          prefix = prefix.slice(0, -1);
        }
      }
      const slash = prefix.lastIndexOf('/');
      if (slash > 8) urlBase = prefix.slice(0, slash + 1);
    }
    const urls =
      validUrls.length > 0
        ? rawUrls.map((u) => (urlBase && u.startsWith(urlBase) ? u.slice(urlBase.length) : u))
        : undefined;
    const cover = p.cover || p.items[0].file;
    const coverItem = p.items.find((it) => it.file === cover) || p.items[0];
    const coverNeedsExplicitUrl = coverItem?.url && coverItem !== p.items[0];
    return {
      id: p.id,
      name: p.name,
      displaySize: p.displaySize || 120,
      cover,
      ...(coverNeedsExplicitUrl ? { coverUrl: coverItem.url } : {}),
      defaultWidth: uniformSize ? p.items[0].width : undefined,
      defaultHeight: uniformSize ? p.items[0].height : undefined,
      files: uniformSize
        ? p.items.map((it) => it.file)
        : p.items.map((it) => [it.file, it.width, it.height, it.label]),
      ...(urlBase ? { urlBase } : {}),
      ...(urls ? { urls } : {}),
    };
  });

  const code = `/* ==========================================================================
   Auto-generated built-in sticker pack registry.
   Run \`npm run stickers:import -- --src=<dir> --id=<id> --name=<name>\`
   or \`npm run stickers:sync\` to update from \`assets/stickers/<id>/pack.json\`.
   ========================================================================== */

export interface BuiltinStickerPackSpec {
  id: string;
  name: string;
  displaySize: number;
  cover: string;
  coverUrl?: string;
  defaultWidth?: number;
  defaultHeight?: number;
  /** Compact list: either filename strings (uniform dimensions) or [file, w, h, label]. */
  files: ReadonlyArray<string | readonly [string, number, number, string?]>;
  /** Optional shared URL prefix factored out of \`urls\` to keep bundles small. */
  urlBase?: string;
  /** Optional permanent CDN URLs (relative to \`urlBase\` if set) indexed 1:1 with \`files\`. */
  urls?: readonly string[];
}

export const BUILTIN_STICKER_PACKS: readonly BuiltinStickerPackSpec[] = ${JSON.stringify(
    compactPacks,
    null,
    2
  )};
`;

  writeFileSync(generatedOut, code, 'utf8');
  console.log(`[stickers:sync] 已生成 shared/stickers/builtin-packs.ts（共 ${packs.length} 组内置表情包）`);
}

const cli = parseCli(process.argv.slice(2));
if (cli.has('help') || cli.has('h')) {
  console.log(
    '用法:\n' +
      '  npm run stickers:import -- --src="D:\\Desktop\\a\\噜噜18" --id=lulu18 --name="噜噜18" [--size=120]\n' +
      '  npm run stickers:sync'
  );
  process.exit(0);
}

if (!cli.has('sync') && cli.get('src')) {
  const src = cli.get('src');
  const id = cli.get('id');
  const name = cli.get('name') || id;
  const displaySize = cli.get('size', '120');
  if (!id) {
    console.error('[stickers:import] 缺少 --id 参数，例如 --id=lulu18');
    process.exit(1);
  }
  importPack({ src, id, name, displaySize });
}

syncRegistry();
