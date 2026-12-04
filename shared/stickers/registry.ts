/* ==========================================================================
   Shared Sticker & Emoji Pack Registry
   - Resolves built-in packs (`assets/stickers/*`) to jsDelivr CDN + GitHub Raw
     fallback (and `/__ld_stickers/*` in Vite dev mode)
   - Groups live Discourse site custom emojis from `#data-preloaded`
   - Persists user-created custom packs and recent picks per theme storagePrefix
   ========================================================================== */

import type {} from '../types/gm';
import { getCustomEmojiMap } from '../services/preloaded';
import { getThemeRuntime } from '../theme/runtime';
import { BUILTIN_STICKER_PACKS, type BuiltinStickerPackSpec } from './builtin-packs';
import type {
  LdEmojiEntry,
  LdEmojiPack,
  LdUserStickerPack,
} from './types';

const UNICODE_QUICK_LIST: ReadonlyArray<readonly [string, string]> = [
  ['😀', '开心'], ['😂', '笑哭'], ['🤣', '大笑'], ['😅', '汗颜'],
  ['😊', '微笑'], ['😍', '花痴'], ['🥰', '贴贴'], ['🤔', '思考'],
  ['😎', '酷'], ['🥳', '庆祝'], ['😭', '大哭'], ['😤', '哼'],
  ['🤯', '震撼'], ['😱', '震惊'], ['🙏', '感谢'], ['👍', '赞'],
  ['👎', '踩'], ['👏', '鼓掌'], ['🔥', '火'], ['❤️', '爱心'],
  ['✨', '闪耀'], ['🎉', '撒花'], ['🚀', '起飞'], ['💯', '满分'],
  ['👀', '围观'], ['🤝', '握手'], ['💪', '加油'], ['👌', 'OK'],
  ['🫡', '致敬'], ['🫠', '融化'], ['🥹', '感动'], ['🤡', '小丑'],
  ['💀', '寄了'], ['🐶', '狗头'], ['🐱', '猫猫'], ['🐸', '青蛙'],
  ['☕', '咖啡'], ['🍺', '干杯'], ['🍕', '披萨'], ['🎂', '蛋糕'],
  ['💡', '灵感'], ['📌', '置顶'], ['⚠️', '警告'], ['✅', '完成'],
  ['❌', '错误'], ['❓', '疑问'], ['🫶', '比心'], ['🙌', '举手'],
];

const RECENT_LIMIT = 24;

function storageGet<T>(key: string, fallback: T): T {
  try {
    if (typeof GM_getValue === 'function') {
      const val = GM_getValue<T | undefined>(key, undefined as unknown as T);
      if (val !== undefined && val !== null) return val;
    }
  } catch {
    // fallback
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as T | null | undefined;
      if (parsed !== null && parsed !== undefined) return parsed;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function storageSet<T>(key: string, value: T): void {
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(key, value);
      return;
    }
  } catch {
    // fallback
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function customPacksKey(): string {
  return `${getThemeRuntime().storagePrefix}_custom_stickers_v1`;
}

function recentKey(): string {
  return `${getThemeRuntime().storagePrefix}_emoji_recent_v1`;
}

/**
 * Derives primary (jsDelivr) + fallback (GitHub raw) asset bases from a theme's
 * `userscript.rawBase` URL so sticker URLs stay DRY and fast in China & globally.
 */
export function resolveStickerBases(rawBase: string): {
  stickerCdnBase: string;
  stickerFallbackBase: string;
} {
  const clean = rawBase.replace(/\/+$/, '');
  const gh = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)$/i.exec(clean);
  if (gh) {
    const [, owner, repo, branch] = gh;
    return {
      stickerCdnBase: `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/assets/stickers`,
      stickerFallbackBase: `${clean}/assets/stickers`,
    };
  }
  return {
    stickerCdnBase: `${clean}/assets/stickers`,
    stickerFallbackBase: `${clean}/assets/stickers`,
  };
}

function buildStickerMarkdown(label: string, url: string, size: number): string {
  const safeLabel = label.replace(/[\[\]|()]/g, '').trim() || 'sticker';
  const dim = Math.max(48, Math.min(240, Math.round(size || 120)));
  return `![${safeLabel}|${dim}x${dim}](${url})`;
}

function expandMirrorUrls(primary: string, fallback: string, hosted?: string): string[] {
  const candidates: string[] = [];
  const push = (u?: string) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };
  if (hosted && /^https?:\/\//i.test(hosted)) push(hosted);
  push(primary);
  if (/^https:\/\/cdn\.jsdelivr\.net\//i.test(primary)) {
    push(primary.replace(/^https:\/\/cdn\.jsdelivr\.net\//i, 'https://fastly.jsdelivr.net/'));
    push(primary.replace(/^https:\/\/cdn\.jsdelivr\.net\//i, 'https://gcore.jsdelivr.net/'));
  }
  push(fallback);
  return candidates;
}

function hydrateBuiltinPack(spec: BuiltinStickerPackSpec): LdEmojiPack {
  const runtime = getThemeRuntime();
  const primaryBase = (
    runtime.stickerCdnBase ||
    'https://cdn.jsdelivr.net/gh/youbilin/linuxdo-theme@main/assets/stickers'
  ).replace(/\/+$/, '');
  const fallbackBase = (
    runtime.stickerFallbackBase ||
    'https://raw.githubusercontent.com/youbilin/linuxdo-theme/main/assets/stickers'
  ).replace(/\/+$/, '');

  const resolveSpecUrl = (raw?: string): string => {
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    return spec.urlBase ? `${spec.urlBase}${raw}` : raw;
  };

  const size = spec.displaySize || 120;
  const items: LdEmojiEntry[] = spec.files.map((entry, idx) => {
    const file = typeof entry === 'string' ? entry : entry[0];
    const label =
      typeof entry === 'string'
        ? `${spec.name}-${String(idx + 1).padStart(2, '0')}`
        : entry[3] || `${spec.name}-${String(idx + 1).padStart(2, '0')}`;
    const hosted = resolveSpecUrl(spec.urls?.[idx]);
    const mirrors = expandMirrorUrls(
      `${primaryBase}/${spec.id}/${file}`,
      `${fallbackBase}/${spec.id}/${file}`,
      hosted
    );
    const url = mirrors[0] || '';
    const fallbackUrls = mirrors.slice(1);
    // For Markdown inserted into live Discourse posts, never emit a localhost dev URL
    // if a permanent hosted or public fallback URL exists.
    const postUrl =
      hosted ||
      mirrors.find((u) => /^https?:\/\//i.test(u) && !/^https?:\/\/(localhost|127\.0\.0\.1)\b/i.test(u)) ||
      url;
    return {
      kind: 'sticker',
      id: `${spec.id}:${file}`,
      label,
      insertText: buildStickerMarkdown(label, postUrl, size),
      url,
      fallbackUrl: fallbackUrls[0],
      fallbackUrls,
      packId: `builtin:${spec.id}`,
    };
  });

  const coverFile = spec.cover || items[0]?.id.split(':')[1] || '';
  const coverMirrors = coverFile
    ? expandMirrorUrls(
        `${primaryBase}/${spec.id}/${coverFile}`,
        `${fallbackBase}/${spec.id}/${coverFile}`,
        resolveSpecUrl(spec.coverUrl || spec.urls?.[0])
      )
    : [];
  return {
    id: `builtin:${spec.id}`,
    name: spec.name,
    kind: 'builtin-sticker',
    iconUrl: coverMirrors[0] || items[0]?.url,
    iconFallbackUrl: coverMirrors[1],
    iconFallbackUrls: coverMirrors.slice(1),
    items,
  };
}

/** Built-in packs enabled by the current theme's `runtime.stickerPacks`. */
export function getBuiltinStickerPacks(enabledIds?: readonly string[]): LdEmojiPack[] {
  const wanted = enabledIds ?? getThemeRuntime().stickerPacks;
  if (!wanted || wanted.length === 0) return [];
  const wantedSet = new Set(wanted);
  const byId = new Map(BUILTIN_STICKER_PACKS.map((p) => [p.id, p]));
  const out: LdEmojiPack[] = [];
  for (const id of wantedSet) {
    const spec = byId.get(id);
    if (spec) out.push(hydrateBuiltinPack(spec));
  }
  return out;
}

/** User-created custom sticker packs persisted in storage. */
export function loadUserStickerPacks(): LdUserStickerPack[] {
  const raw = storageGet<unknown>(customPacksKey(), []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is LdUserStickerPack => {
      if (!p || typeof p !== 'object') return false;
      const item = p as Partial<LdUserStickerPack>;
      return Boolean(item.id && item.name && Array.isArray(item.items) && item.items.length > 0);
    })
    .map((p) => ({
      id: String(p.id),
      name: String(p.name),
      displaySize: Number(p.displaySize) || 120,
      items: p.items
        .filter((x) => x && typeof x.url === 'string' && x.url.trim().length > 0)
        .map((x, idx) => ({
          label: String(x.label || `${p.name}-${idx + 1}`),
          url: x.url.trim(),
        })),
    }))
    .filter((p) => p.items.length > 0);
}

export function saveUserStickerPacks(packs: LdUserStickerPack[]): void {
  storageSet(customPacksKey(), packs);
}

export function addUserStickerPack(pack: Omit<LdUserStickerPack, 'id'>): LdUserStickerPack[] {
  const nextPack: LdUserStickerPack = {
    id: `u_${Date.now().toString(36)}`,
    name: pack.name.trim() || '自定义表情',
    displaySize: pack.displaySize || 120,
    items: pack.items,
  };
  const next = [nextPack, ...loadUserStickerPacks()];
  saveUserStickerPacks(next);
  return next;
}

export function removeUserStickerPack(packId: string): LdUserStickerPack[] {
  const cleanId = packId.replace(/^custom:/, '');
  const next = loadUserStickerPacks().filter((p) => p.id !== cleanId);
  saveUserStickerPacks(next);
  return next;
}

function hydrateUserPacks(userPacks: LdUserStickerPack[]): LdEmojiPack[] {
  return userPacks.map((pack) => ({
    id: `custom:${pack.id}`,
    name: pack.name,
    kind: 'custom-sticker',
    iconUrl: pack.items[0]?.url,
    editable: true,
    items: pack.items.map((it, idx) => ({
      kind: 'sticker',
      id: `custom:${pack.id}:${idx}`,
      label: it.label,
      insertText: buildStickerMarkdown(it.label, it.url, pack.displaySize),
      url: it.url,
      packId: `custom:${pack.id}`,
    })),
  }));
}

/** Live Discourse custom emojis from `#data-preloaded` grouped by `group`. */
export function getSiteCustomEmojiPacks(): LdEmojiPack[] {
  const map = getCustomEmojiMap();
  if (map.size === 0) return [];
  const grouped = new Map<string, LdEmojiEntry[]>();
  for (const emoji of map.values()) {
    const groupName = (emoji.group || '站点表情').trim() || '站点表情';
    let list = grouped.get(groupName);
    if (!list) {
      list = [];
      grouped.set(groupName, list);
    }
    list.push({
      kind: 'site-emoji',
      id: `site:${emoji.name}`,
      label: emoji.name,
      insertText: `:${emoji.name}:`,
      url: emoji.url,
      packId: `site:${groupName}`,
    });
  }

  const out: LdEmojiPack[] = [];
  for (const [groupName, items] of grouped.entries()) {
    out.push({
      id: `site:${groupName}`,
      name: groupName,
      kind: 'site-emoji',
      iconUrl: items[0]?.url,
      items,
    });
  }
  return out;
}

export function getUnicodeEmojiPack(): LdEmojiPack {
  return {
    id: 'unicode:common',
    name: '常用',
    kind: 'unicode',
    iconGlyph: '😀',
    items: UNICODE_QUICK_LIST.map(([glyph, label]) => ({
      kind: 'unicode',
      id: `u:${glyph}`,
      label,
      glyph,
      insertText: glyph,
      packId: 'unicode:common',
    })),
  };
}

export function loadRecentEmojis(): LdEmojiEntry[] {
  const raw = storageGet<unknown>(recentKey(), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (e): e is LdEmojiEntry =>
      Boolean(e && typeof e === 'object' && typeof (e as LdEmojiEntry).id === 'string' && typeof (e as LdEmojiEntry).insertText === 'string')
  );
}

export function recordRecentEmoji(entry: LdEmojiEntry): LdEmojiEntry[] {
  const prev = loadRecentEmojis().filter((e) => e.id !== entry.id);
  const next = [entry, ...prev].slice(0, RECENT_LIMIT);
  storageSet(recentKey(), next);
  return next;
}

export function clearRecentEmojis(): LdEmojiEntry[] {
  storageSet(recentKey(), []);
  return [];
}

export interface BuildEmojiPacksOptions {
  /** Set false for contexts that only allow inline emoji/shortcodes (e.g. Boost). */
  includeStickers?: boolean;
  /** Override theme's default `runtime.stickerPacks`. */
  stickerPacks?: readonly string[];
  userPacks?: LdUserStickerPack[];
  recent?: LdEmojiEntry[];
}

export function buildAllEmojiPacks(opts: BuildEmojiPacksOptions = {}): LdEmojiPack[] {
  const includeStickers = opts.includeStickers ?? true;
  const packs: LdEmojiPack[] = [];

  const recentRaw = opts.recent ?? loadRecentEmojis();
  const recent = includeStickers
    ? recentRaw
    : recentRaw.filter((e) => e.kind !== 'sticker');

  if (includeStickers) {
    packs.push(...getBuiltinStickerPacks(opts.stickerPacks));
    packs.push(...hydrateUserPacks(opts.userPacks ?? loadUserStickerPacks()));
  }

  packs.push(...getSiteCustomEmojiPacks());
  packs.push(getUnicodeEmojiPack());

  // Re-hydrate stored recent entries against live packs so upgraded sticker
  // CDN URLs immediately replace any stale 404 URLs saved in localStorage/GM.
  if (recent.length > 0) {
    const liveById = new Map<string, LdEmojiEntry>();
    for (const pack of packs) {
      for (const item of pack.items) liveById.set(item.id, item);
    }
    const freshRecent = recent.map((entry) => liveById.get(entry.id) || entry);
    packs.unshift({
      id: 'recent',
      name: '最近',
      kind: 'recent',
      iconGlyph: '🕒',
      items: freshRecent,
    });
  }

  return packs;
}
