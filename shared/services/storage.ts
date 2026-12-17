import type {
  ExportMdMode,
  KeywordFilterRule,
  LdSettings,
  LdSiteEntry,
  LdSitePreferences,
  LdUserMarkTag,
  ReadingHistoryItem,
  ThemeMode,
} from '../types/discourse';
import type {} from '../types/gm';
import {
  ACCENT_VALUES,
  DENSITY_VALUES,
  FONT_SCALE_VALUES,
  isValidDimension,
  LAYOUT_VALUES,
  MOTION_VALUES,
  READER_VALUES,
} from '../theme/dimensions';
import { getThemeRuntime } from '../theme/runtime';
import { DEFAULT_SITE_PREFERENCES, sanitizeSiteUrl } from '../sites/catalog';

// Neutral default on purpose: the theme entry must call
// `configureStorageNamespace(runtime.storagePrefix)` before reading storage, so
// a missing call surfaces as an empty namespace instead of another theme's data.
let storagePrefix = 'ld_theme';

// ── In-memory layer ──────────────────────────────────────────────────────────
// GM_getValue / GM_setValue are synchronous IPC calls. Reading + parsing the
// whole read-map on every topic open, then writing it back, blocks the main
// thread. We keep authoritative copies in memory and batch writes.
interface StorageMemory {
  settings?: LdSettings;
  readMap?: Record<string, ReadRecord>;
  history?: ReadingHistoryItem[];
  drafts?: Record<string, string>;
}
const memory: StorageMemory = {};

let readMapDirty = false;
let historyDirty = false;
let flushTimer: number | null = null;

export function configureStorageNamespace(prefix: string): void {
  const clean = prefix.trim();
  if (!clean || clean === storagePrefix) return;
  flushStorage();
  storagePrefix = clean;
  memory.settings = undefined;
  memory.readMap = undefined;
  memory.history = undefined;
  memory.drafts = undefined;
  readMapDirty = false;
  historyDirty = false;
}

function kSettings(): string {
  return `${storagePrefix}_settings_v1`;
}
function kReadMap(): string {
  return `${storagePrefix}_read_map_v1`;
}
function kDrafts(): string {
  return `${storagePrefix}_drafts_v1`;
}
function kHistory(): string {
  return `${storagePrefix}_history_v1`;
}

export interface StorageBackend {
  get<T>(key: string, fallback: T): T;
  set<T>(key: string, value: T): void;
}

const GLOBAL_BACKEND_KEY = '__LD_STORAGE_BACKEND__';
const GLOBAL_SETTINGS_SUBS_KEY = '__LD_SETTINGS_LISTENERS__';
let customBackend: StorageBackend | null = null;

type SettingsListener = (next: LdSettings) => void;

function getSettingsListenerSet(): Set<SettingsListener> {
  const g = globalThis as Record<string, unknown>;
  let set = g[GLOBAL_SETTINGS_SUBS_KEY] as Set<SettingsListener> | undefined;
  if (!set || !(set instanceof Set)) {
    set = new Set<SettingsListener>();
    g[GLOBAL_SETTINGS_SUBS_KEY] = set;
  }
  return set;
}

/**
 * Subscribe to external settings pushes (e.g. MV3 extension popup updating
 * settings live without tearing down or remounting an active theme/host).
 */
export function subscribeExternalSettings(listener: SettingsListener): () => void {
  const set = getSettingsListenerSet();
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

/**
 * Push a freshly synchronized settings object to all mounted Preact hooks
 * across independent lazy ES chunks in the current tab.
 */
export function notifyExternalSettings(next: LdSettings): void {
  const normalized = normalizeSettingsObject(next);
  memory.settings = normalized;
  for (const fn of getSettingsListenerSet()) {
    try {
      fn(normalized);
    } catch {
      /* isolate listener errors */
    }
  }
}

function getActiveBackend(): StorageBackend | null {
  if (customBackend) return customBackend;
  const g = globalThis as Record<string, unknown>;
  const shared = g[GLOBAL_BACKEND_KEY];
  return shared && typeof shared === 'object' ? (shared as StorageBackend) : null;
}

/**
 * Allows the MV3 browser extension (or tests) to plug in a memory-mirrored
 * `chrome.storage.local` backend shared across independent lazy ES chunks.
 */
export function configureStorageBackend(backend: StorageBackend | null): void {
  flushStorage();
  customBackend = backend;
  const g = globalThis as Record<string, unknown>;
  if (backend) g[GLOBAL_BACKEND_KEY] = backend;
  else delete g[GLOBAL_BACKEND_KEY];
  memory.settings = undefined;
  memory.readMap = undefined;
  memory.history = undefined;
  memory.drafts = undefined;
  readMapDirty = false;
  historyDirty = false;
}

export const SETTINGS_REV = 2;

export const DEFAULT_SPAM_SHORT_KEYWORDS = [
  '谢',
  'mark',
  'cy',
  'bd',
  'dd',
  '顶',
  '赞',
  '支持',
  '好帖',
  '学习',
  '666',
  '牛',
  '强',
  '收藏',
];

export const DEFAULT_SPAM_GLOBAL_KEYWORDS = [
  '感谢',
  '感谢大佬',
  '感谢分享',
  '谢谢',
  '谢谢大佬',
  '谢谢分享',
  '插眼',
  '战略性mark',
  '先马',
  '马住',
  '前排撸猫',
  '学到了',
  '学习了',
];

export const DEFAULT_SHORTCUTS: Record<string, string> = {
  hideAvatars: 'KeyQ',
  hideEmoji: 'KeyW',
  hidePostImages: 'KeyE',
  onlyOP: 'KeyR',
  settingsPanel: 'KeyS',
  hideSidebar: 'KeyH',
};

// Default popular linux.do parent categories:
// 4 开发调优, 14 资源荟萃, 11 搞七捻三, 34 前沿快讯, 36 福利羊毛, 10 跳蚤市场
export const DEFAULT_PINNED_CATEGORY_IDS = [4, 14, 11, 34, 36, 10];

export const DEFAULT_SETTINGS: LdSettings = {
  enabled: true,
  settingsRev: SETTINGS_REV,
  theme: 'auto',
  pinnedCategoryIds: [...DEFAULT_PINNED_CATEGORY_IDS],
  hidePinnedTopics: false,
  hideReadTopics: false,
  autoFoldLongCode: true,
  showTopBarTrustLevel: true,
  defaultMdExportMode: 'op-replies',
  topicSheetExpanded: false,
  lowMemoryMode: false,
  syncReadTimings: true,
  keywordFilters: [],
  blockedUsersLocal: [],
  mutedCategoryIds: [],
  pollUnreadSeconds: 60,
  density: 'comfortable',
  layoutMode: 'topbar',
  readerMode: 'sheet',
  motionProfile: 'silky',
  accentPreset: 'theme',
  fontScale: 'md',
  siteLinks: {
    customSites: [],
    hiddenSiteIds: [],
    pinnedSiteIds: [...DEFAULT_SITE_PREFERENCES.pinnedSiteIds],
    siteOrder: [],
    siteOverrides: {},
  },
  hideAvatars: false,
  hideEmoji: false,
  hidePostImages: false,
  hideUserTitles: false,
  hideSidebar: false,
  hideTopicMap: false,
  compactMode: false,
  wideMode: false,
  fontSizeOffset: 0,
  imageMaxWidth: 0,
  banMode: 'hide',
  userMarks: {},
  highlightOP: true,
  opHighlightColor: '#e74c3c',
  onlyOP: false,
  watchHighlightEnabled: false,
  watchKeywords: [],
  spamFilterEnabled: false,
  spamMaxLength: 12,
  spamShortKeywords: [...DEFAULT_SPAM_SHORT_KEYWORDS],
  spamGlobalKeywords: [...DEFAULT_SPAM_GLOBAL_KEYWORDS],
  openTopicInNewTab: false,
  enhancedImageViewer: true,
  showFabTools: true,
  fabPosition: 'right',
  quoteJumpEnabled: true,
  pollsEnabled: true,
  watermarkEnabled: false,
  watermarkText: 'linux.do · 内部资料',
  watermarkGap: 220,
  watermarkOpacity: 0.08,
  dynamicShortcutsEnabled: true,
  shortcuts: { ...DEFAULT_SHORTCUTS },
  autoOpenCfVerify: false,
  themePrefs: {},
};

/** Effective defaults combining SDK defaults with the active theme's manifest defaults. */
export function getDefaultSettings(): LdSettings {
  const runtime = getThemeRuntime();
  const d = runtime.defaults;
  const themePrefs: Record<string, Record<string, string | number | boolean>> = {};
  if (runtime.themeSettings && runtime.themeSettings.length > 0 && runtime.id) {
    const map: Record<string, string | number | boolean> = {};
    for (const def of runtime.themeSettings) {
      if (def && def.key) map[def.key] = def.default;
    }
    themePrefs[runtime.id] = map;
  }
  return {
    ...DEFAULT_SETTINGS,
    pinnedCategoryIds: [...DEFAULT_PINNED_CATEGORY_IDS],
    spamShortKeywords: [...DEFAULT_SPAM_SHORT_KEYWORDS],
    spamGlobalKeywords: [...DEFAULT_SPAM_GLOBAL_KEYWORDS],
    shortcuts: { ...DEFAULT_SHORTCUTS },
    userMarks: {},
    watchKeywords: [],
    keywordFilters: [],
    blockedUsersLocal: [],
    mutedCategoryIds: [],
    themePrefs,
    density: isValidDimension(d?.density, DENSITY_VALUES, DEFAULT_SETTINGS.density),
    layoutMode: isValidDimension(d?.layoutMode, LAYOUT_VALUES, DEFAULT_SETTINGS.layoutMode),
    readerMode: isValidDimension(d?.readerMode, READER_VALUES, DEFAULT_SETTINGS.readerMode),
    motionProfile: isValidDimension(d?.motionProfile, MOTION_VALUES, DEFAULT_SETTINGS.motionProfile),
    accentPreset: isValidDimension(d?.accentPreset, ACCENT_VALUES, DEFAULT_SETTINGS.accentPreset),
    fontScale: isValidDimension(d?.fontScale, FONT_SCALE_VALUES, DEFAULT_SETTINGS.fontScale),
    siteLinks: {
      customSites: [],
      hiddenSiteIds: [],
      pinnedSiteIds: [...DEFAULT_SITE_PREFERENCES.pinnedSiteIds],
      siteOrder: [],
      siteOverrides: {},
    },
  };
}

function normalizeSitePreferences(raw: unknown): LdSitePreferences {
  if (!raw || typeof raw !== 'object') {
    return {
      customSites: [],
      hiddenSiteIds: [],
      pinnedSiteIds: [...DEFAULT_SITE_PREFERENCES.pinnedSiteIds],
      siteOrder: [],
      siteOverrides: {},
    };
  }
  const obj = raw as Partial<LdSitePreferences>;
  const customSites: LdSiteEntry[] = [];
  if (Array.isArray(obj.customSites)) {
    for (const item of obj.customSites) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
      const cleanName = item.name.trim().slice(0, 32);
      const safeUrl = sanitizeSiteUrl(item.url || '');
      if (!cleanName || !safeUrl) continue;
      customSites.push({
        ...item,
        name: cleanName,
        url: safeUrl,
        builtin: false,
      });
    }
  }

  return {
    customSites,
    hiddenSiteIds: Array.isArray(obj.hiddenSiteIds)
      ? obj.hiddenSiteIds.filter((x): x is string => typeof x === 'string')
      : [],
    pinnedSiteIds: Array.isArray(obj.pinnedSiteIds)
      ? obj.pinnedSiteIds.filter((x): x is string => typeof x === 'string')
      : [...DEFAULT_SITE_PREFERENCES.pinnedSiteIds],
    siteOrder: Array.isArray(obj.siteOrder)
      ? obj.siteOrder.filter((x): x is string => typeof x === 'string')
      : [],
    siteOverrides:
      obj.siteOverrides && typeof obj.siteOverrides === 'object' ? obj.siteOverrides : {},
  };
}

function gmGet<T>(key: string, fallback: T): T {
  const backend = getActiveBackend();
  if (backend) {
    try {
      return backend.get(key, fallback);
    } catch {
      /* fallback */
    }
  }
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

function gmSet<T>(key: string, value: T): void {
  const backend = getActiveBackend();
  if (backend) {
    try {
      backend.set(key, value);
      return;
    } catch {
      /* fallback */
    }
  }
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

function clampNum(raw: unknown, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeStringList(raw: unknown, fallback: string[], limit = 200): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, 120);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

function normalizeUserMarks(raw: unknown): Record<string, LdUserMarkTag[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, LdUserMarkTag[]> = {};
  let users = 0;
  for (const [key, list] of Object.entries(raw as Record<string, unknown>)) {
    const user = key.trim().toLowerCase().slice(0, 64);
    if (!user || !Array.isArray(list)) continue;
    const tags: LdUserMarkTag[] = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<LdUserMarkTag>;
      const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 32) : '';
      const color =
        typeof obj.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(obj.color.trim())
          ? obj.color.trim()
          : '#3b82f6';
      if (text) tags.push({ text, color });
      if (tags.length >= 12) break;
    }
    if (tags.length > 0) {
      out[user] = tags;
      users += 1;
      if (users >= 500) break;
    }
  }
  return out;
}

function normalizeThemePrefs(
  raw: unknown,
  defaults: Record<string, Record<string, string | number | boolean>>
): Record<string, Record<string, string | number | boolean>> {
  const out: Record<string, Record<string, string | number | boolean>> = {};
  for (const [tid, map] of Object.entries(defaults)) {
    out[tid] = { ...map };
  }
  if (!raw || typeof raw !== 'object') return out;
  for (const [tid, map] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z0-9-]{1,32}$/.test(tid) || !map || typeof map !== 'object') continue;
    const bucket = out[tid] ? { ...out[tid] } : {};
    for (const [k, v] of Object.entries(map as Record<string, unknown>)) {
      if (!/^[a-zA-Z0-9_-]{1,48}$/.test(k)) continue;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        bucket[k] = typeof v === 'string' ? v.slice(0, 200) : v;
      }
    }
    out[tid] = bucket;
  }
  return out;
}

export function normalizeSettingsObject(saved: Partial<LdSettings>): LdSettings {
  const defaults = getDefaultSettings();
  const theme: ThemeMode =
    saved.theme === 'light' || saved.theme === 'dark' || saved.theme === 'auto'
      ? saved.theme
      : defaults.theme;
  const exportMode: ExportMdMode =
    saved.defaultMdExportMode === 'op' ||
    saved.defaultMdExportMode === 'op-replies' ||
    saved.defaultMdExportMode === 'all'
      ? saved.defaultMdExportMode
      : defaults.defaultMdExportMode;

  const pinnedCategoryIds = Array.isArray(saved.pinnedCategoryIds)
    ? saved.pinnedCategoryIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)
    : [...DEFAULT_PINNED_CATEGORY_IDS];

  const keywordFilters: KeywordFilterRule[] = Array.isArray(saved.keywordFilters)
    ? saved.keywordFilters.filter((r): r is KeywordFilterRule => Boolean(r && r.pattern))
    : [];

  const shortcuts: Record<string, string> = { ...DEFAULT_SHORTCUTS };
  if (saved.shortcuts && typeof saved.shortcuts === 'object') {
    for (const [k, v] of Object.entries(saved.shortcuts)) {
      if (typeof v === 'string' && v.length <= 24) shortcuts[k] = v;
    }
  }

  return {
    ...defaults,
    ...saved,
    settingsRev: SETTINGS_REV,
    theme,
    defaultMdExportMode: exportMode,
    pinnedCategoryIds,
    keywordFilters,
    blockedUsersLocal: normalizeStringList(saved.blockedUsersLocal, [], 500),
    mutedCategoryIds: Array.isArray(saved.mutedCategoryIds) ? saved.mutedCategoryIds : [],
    density: isValidDimension(saved.density, DENSITY_VALUES, defaults.density),
    layoutMode: isValidDimension(saved.layoutMode, LAYOUT_VALUES, defaults.layoutMode),
    readerMode: isValidDimension(saved.readerMode, READER_VALUES, defaults.readerMode),
    motionProfile: isValidDimension(saved.motionProfile, MOTION_VALUES, defaults.motionProfile),
    accentPreset: isValidDimension(saved.accentPreset, ACCENT_VALUES, defaults.accentPreset),
    fontScale: isValidDimension(saved.fontScale, FONT_SCALE_VALUES, defaults.fontScale),
    siteLinks: normalizeSitePreferences(saved.siteLinks),
    fontSizeOffset: clampNum(saved.fontSizeOffset, defaults.fontSizeOffset, -4, 4),
    imageMaxWidth: clampNum(saved.imageMaxWidth, defaults.imageMaxWidth, 0, 1200),
    banMode: saved.banMode === 'remove' ? 'remove' : 'hide',
    userMarks: normalizeUserMarks(saved.userMarks),
    opHighlightColor:
      typeof saved.opHighlightColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(saved.opHighlightColor)
        ? saved.opHighlightColor
        : defaults.opHighlightColor,
    watchKeywords: normalizeStringList(saved.watchKeywords, [], 200),
    spamMaxLength: clampNum(saved.spamMaxLength, defaults.spamMaxLength, 1, 100),
    spamShortKeywords: normalizeStringList(saved.spamShortKeywords, DEFAULT_SPAM_SHORT_KEYWORDS, 200),
    spamGlobalKeywords: normalizeStringList(saved.spamGlobalKeywords, DEFAULT_SPAM_GLOBAL_KEYWORDS, 200),
    fabPosition: saved.fabPosition === 'left' ? 'left' : 'right',
    watermarkText:
      typeof saved.watermarkText === 'string' ? saved.watermarkText.slice(0, 80) : defaults.watermarkText,
    watermarkGap: clampNum(saved.watermarkGap, defaults.watermarkGap, 120, 480),
    watermarkOpacity: clampNum(saved.watermarkOpacity, defaults.watermarkOpacity, 0.02, 0.35),
    autoOpenCfVerify: Boolean(saved.autoOpenCfVerify),
    shortcuts,
    themePrefs: normalizeThemePrefs(saved.themePrefs, defaults.themePrefs),
  };
}

/**
 * Resets appearance & toggle settings to defaults while preserving user-curated
 * lists (blacklist, remarks, keyword rules, watch keywords) — matching urzeye's safety rule.
 */
export function resetSettingsPreserveLists(current: LdSettings): LdSettings {
  const fresh = getDefaultSettings();
  return {
    ...fresh,
    blockedUsersLocal: [...current.blockedUsersLocal],
    userMarks: { ...current.userMarks },
    keywordFilters: [...current.keywordFilters],
    watchKeywords: [...current.watchKeywords],
  };
}

export function loadSettings(): LdSettings {
  if (!getActiveBackend() && memory.settings) return memory.settings;
  const saved = gmGet<Partial<LdSettings>>(kSettings(), {});
  const settings = normalizeSettingsObject(saved && typeof saved === 'object' ? saved : {});
  memory.settings = settings;
  return settings;
}

export function saveSettings(next: LdSettings): void {
  memory.settings = next;
  gmSet(kSettings(), next);
}

/** Exports all user settings, custom sub-sites, filters & custom sticker packs as JSON. */
export function exportThemeConfigJson(): string {
  const runtime = getThemeRuntime();
  const stickersKey = `${storagePrefix}_custom_stickers_v1`;
  const customStickers = gmGet<unknown[]>(stickersKey, []);
  return JSON.stringify(
    {
      schema: 'linuxdo-theme-backup',
      version: 1,
      themeId: runtime.id,
      exportedAt: new Date().toISOString(),
      settings: loadSettings(),
      customStickers: Array.isArray(customStickers) ? customStickers : [],
    },
    null,
    2
  );
}

/** Validates and imports a backup JSON produced by `exportThemeConfigJson()`. */
export function importThemeConfigJson(
  rawJson: string
): { ok: true; settings: LdSettings } | { ok: false; error: string } {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    return { ok: false, error: '配置文件不是合法的 JSON 格式' };
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.settings || typeof parsed.settings !== 'object') {
    return { ok: false, error: '缺少有效的 settings 配置字段' };
  }
  // Normalize in memory before touching persistent storage so malformed fields are stripped.
  const normalized = normalizeSettingsObject(parsed.settings as Partial<LdSettings>);
  saveSettings(normalized);

  if (Array.isArray(parsed.customStickers)) {
    gmSet(`${storagePrefix}_custom_stickers_v1`, parsed.customStickers);
  }
  flushStorage();
  return { ok: true, settings: normalized };
}

export interface ReadRecord {
  posts: number;
  ts: number;
}

export function loadReadMap(): Record<string, ReadRecord> {
  if (memory.readMap) return memory.readMap;
  const saved = gmGet<Record<string, ReadRecord>>(kReadMap(), {});
  memory.readMap = saved && typeof saved === 'object' ? saved : {};
  return memory.readMap;
}

export function markTopicRead(topicId: number, postsCount: number): Record<string, ReadRecord> {
  const prev = loadReadMap();
  const next: Record<string, ReadRecord> = {
    ...prev,
    [String(topicId)]: { posts: postsCount, ts: Date.now() },
  };
  const keys = Object.keys(next);
  if (keys.length > 600) {
    keys
      .sort((a, b) => (next[a]?.ts || 0) - (next[b]?.ts || 0))
      .slice(0, keys.length - 500)
      .forEach((k) => delete next[k]);
  }
  memory.readMap = next;
  readMapDirty = true;
  scheduleFlush();
  return next;
}

export function loadReadingHistory(): ReadingHistoryItem[] {
  if (memory.history) return memory.history;
  const list = gmGet<ReadingHistoryItem[]>(kHistory(), []);
  memory.history = Array.isArray(list) ? list : [];
  return memory.history;
}

export function recordReadingHistory(
  item: Omit<ReadingHistoryItem, 'visitedAt'>
): ReadingHistoryItem[] {
  const prev = loadReadingHistory().filter((x) => x.topicId !== item.topicId);
  const next = [{ ...item, visitedAt: Date.now() }, ...prev].slice(0, 80);
  memory.history = next;
  historyDirty = true;
  scheduleFlush();
  return next;
}

export function clearReadingHistory(): ReadingHistoryItem[] {
  memory.history = [];
  historyDirty = false;
  gmSet(kHistory(), []);
  return [];
}

function loadDrafts(): Record<string, string> {
  if (memory.drafts) return memory.drafts;
  const saved = gmGet<Record<string, string>>(kDrafts(), {});
  memory.drafts = saved && typeof saved === 'object' ? saved : {};
  return memory.drafts;
}

export function loadDraft(key: string): string {
  return loadDrafts()[key] || '';
}

const MAX_DRAFTS = 40;

function writeDraft(key: string, value: string): void {
  const prev = loadDrafts();
  const trimmedEmpty = !value.trim();
  if (trimmedEmpty && !(key in prev)) return;
  const map: Record<string, string> = { ...prev };
  delete map[key];
  if (!trimmedEmpty) {
    map[key] = value;
    const keys = Object.keys(map);
    if (keys.length > MAX_DRAFTS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_DRAFTS)) {
        delete map[oldKey];
      }
    }
  }
  memory.drafts = map;
  gmSet(kDrafts(), map);
}

export function saveDraft(key: string, value: string): void {
  writeDraft(key, value);
}

const draftTimers = new Map<string, { id: number; value: string }>();

export function saveDraftDebounced(key: string, value: string, delayMs = 360): void {
  const prev = draftTimers.get(key);
  if (prev !== undefined) window.clearTimeout(prev.id);
  const id = window.setTimeout(() => {
    draftTimers.delete(key);
    writeDraft(key, value);
  }, delayMs);
  draftTimers.set(key, { id, value });
}

export function flushDraft(key: string, value: string): void {
  const prev = draftTimers.get(key);
  if (prev !== undefined) {
    window.clearTimeout(prev.id);
    draftTimers.delete(key);
  }
  writeDraft(key, value);
}

// ── Batched persistence ──────────────────────────────────────────────────────
function scheduleFlush(): void {
  if (flushTimer !== null) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    flushStorage();
  }, 500);
}

/** Persists every dirty store immediately; safe to call repeatedly. */
export function flushStorage(): void {
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (readMapDirty && memory.readMap) {
    gmSet(kReadMap(), memory.readMap);
    readMapDirty = false;
  }
  if (historyDirty && memory.history) {
    gmSet(kHistory(), memory.history);
    historyDirty = false;
  }
  if (draftTimers.size > 0) {
    for (const [key, entry] of draftTimers) {
      window.clearTimeout(entry.id);
      writeDraft(key, entry.value);
    }
    draftTimers.clear();
  }
}

let flushHooked = false;
function hookPersistenceFlush(): void {
  if (flushHooked || typeof window === 'undefined') return;
  flushHooked = true;
  (flushStorage as (() => void) & { __ldFlushHooked?: boolean }).__ldFlushHooked = true;
  window.addEventListener('pagehide', flushStorage);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushStorage();
  });
}

hookPersistenceFlush();
