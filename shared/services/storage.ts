import type {
  ExportMdMode,
  KeywordFilterRule,
  LdSettings,
  ReadingHistoryItem,
  ThemeMode,
} from '../types/discourse';

declare function GM_getValue<T>(key: string, defaultValue: T): T;
declare function GM_setValue<T>(key: string, value: T): void;

let storagePrefix = 'ld_apple';

export function configureStorageNamespace(prefix: string): void {
  const clean = prefix.trim();
  if (clean) storagePrefix = clean;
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

  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    theme,
    defaultMdExportMode: exportMode,
    pinnedCategoryIds,
    keywordFilters,
    blockedUsersLocal: Array.isArray(saved.blockedUsersLocal) ? saved.blockedUsersLocal : [],
    mutedCategoryIds: Array.isArray(saved.mutedCategoryIds) ? saved.mutedCategoryIds : [],
  };
}

export function saveSettings(next: LdSettings): void {
  gmSet(kSettings(), next);
}

export interface ReadRecord {
  posts: number;
  ts: number;
}

export function loadReadMap(): Record<string, ReadRecord> {
  return gmGet<Record<string, ReadRecord>>(kReadMap(), {});
}

export function markTopicRead(topicId: number, postsCount: number): Record<string, ReadRecord> {
  const map = loadReadMap();
  map[String(topicId)] = { posts: postsCount, ts: Date.now() };
  const keys = Object.keys(map);
  if (keys.length > 600) {
    keys
      .sort((a, b) => (map[a]?.ts || 0) - (map[b]?.ts || 0))
      .slice(0, keys.length - 500)
      .forEach((k) => delete map[k]);
  }
  gmSet(kReadMap(), map);
  return map;
}

export function loadReadingHistory(): ReadingHistoryItem[] {
  const list = gmGet<ReadingHistoryItem[]>(kHistory(), []);
  return Array.isArray(list) ? list : [];
}

export function recordReadingHistory(item: Omit<ReadingHistoryItem, 'visitedAt'>): ReadingHistoryItem[] {
  const prev = loadReadingHistory().filter((x) => x.topicId !== item.topicId);
  const next = [{ ...item, visitedAt: Date.now() }, ...prev].slice(0, 80);
  gmSet(kHistory(), next);
  return next;
}

export function clearReadingHistory(): ReadingHistoryItem[] {
  gmSet(kHistory(), []);
  return [];
}

export function loadDraft(key: string): string {
  const map = gmGet<Record<string, string>>(kDrafts(), {});
  return map[key] || '';
}

export function saveDraft(key: string, value: string): void {
  const map = gmGet<Record<string, string>>(kDrafts(), {});
  if (!value.trim()) {
    delete map[key];
  } else {
    map[key] = value;
  }
  gmSet(kDrafts(), map);
}

const draftTimers = new Map<string, number>();

export function saveDraftDebounced(key: string, value: string, delayMs = 360): void {
  const prev = draftTimers.get(key);
  if (prev !== undefined) window.clearTimeout(prev);
  const id = window.setTimeout(() => {
    draftTimers.delete(key);
    saveDraft(key, value);
  }, delayMs);
  draftTimers.set(key, id);
}

export function flushDraft(key: string, value: string): void {
  const prev = draftTimers.get(key);
  if (prev !== undefined) {
    window.clearTimeout(prev);
    draftTimers.delete(key);
  }
  saveDraft(key, value);
}
