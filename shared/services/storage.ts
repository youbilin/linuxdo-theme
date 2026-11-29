import type {
  ExportMdMode,
  KeywordFilterRule,
  LdSettings,
  ReadingHistoryItem,
  ThemeMode,
} from '../types/discourse';

declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue<T>(key: string, value: T): void;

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
  storagePrefix = clean;
  memory.settings = undefined;
  memory.readMap = undefined;
  memory.history = undefined;
  memory.drafts = undefined;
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

// Default popular linux.do parent categories:
// 4 开发调优, 14 资源荟萃, 11 搞七捻三, 34 前沿快讯, 36 福利羊毛, 10 跳蚤市场
export const DEFAULT_PINNED_CATEGORY_IDS = [4, 14, 11, 34, 36, 10];

export const DEFAULT_SETTINGS: LdSettings = {
  enabled: true,
  theme: 'auto',
  pinnedCategoryIds: [...DEFAULT_PINNED_CATEGORY_IDS],
  hidePinnedTopics: false,
  hideReadTopics: false,
  hideClosedTopics: false,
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
};

function gmGet<T>(key: string, fallback: T): T {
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

export function loadSettings(): LdSettings {
  if (memory.settings) return memory.settings;
  const saved = gmGet<Partial<LdSettings>>(kSettings(), {});
  const theme: ThemeMode =
    saved.theme === 'light' || saved.theme === 'dark' || saved.theme === 'auto'
      ? saved.theme
      : DEFAULT_SETTINGS.theme;
  const exportMode: ExportMdMode =
    saved.defaultMdExportMode === 'op' ||
    saved.defaultMdExportMode === 'op-replies' ||
    saved.defaultMdExportMode === 'all'
      ? saved.defaultMdExportMode
      : DEFAULT_SETTINGS.defaultMdExportMode;

  const pinnedCategoryIds = Array.isArray(saved.pinnedCategoryIds)
    ? saved.pinnedCategoryIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)
    : [...DEFAULT_PINNED_CATEGORY_IDS];

  const keywordFilters: KeywordFilterRule[] = Array.isArray(saved.keywordFilters)
    ? saved.keywordFilters.filter((r): r is KeywordFilterRule => Boolean(r && r.pattern))
    : [];

  const settings: LdSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    theme,
    defaultMdExportMode: exportMode,
    pinnedCategoryIds,
    keywordFilters,
    blockedUsersLocal: Array.isArray(saved.blockedUsersLocal) ? saved.blockedUsersLocal : [],
    mutedCategoryIds: Array.isArray(saved.mutedCategoryIds) ? saved.mutedCategoryIds : [],
  };
  memory.settings = settings;
  return settings;
}

export function saveSettings(next: LdSettings): void {
  memory.settings = next;
  gmSet(kSettings(), next);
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

function writeDraft(key: string, value: string): void {
  const map = { ...loadDrafts() };
  if (!value.trim()) delete map[key];
  else map[key] = value;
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
  window.addEventListener('pagehide', flushStorage);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushStorage();
  });
}

hookPersistenceFlush();
