/* ==========================================================================
   Discourse preloaded payload
   Discourse ships its boot data in `<script type="application/json"
   id="data-preloaded">` whose *text content* is a JSON object of stringified
   sub-payloads (`site`, `siteSettings`, `currentUser`, …).

   Reading it with `getAttribute('data-preloaded')` always returns `null` — the
   payload is not an attribute. Every capability lookup in the SDK therefore
   silently fell back to hardcoded defaults (a fixed 6-emoji reaction set, no
   boost settings), which is how the reaction picker lost `distorted_face`,
   `tieba_087` and `bili_057` even though the site enables them.

   This module is the single reader, so a payload shape change has one place to
   fix instead of one per feature.
   ========================================================================== */

export interface LdPreloadedPayloads {
  /** True once `#data-preloaded` was located and parsed successfully. */
  ready?: boolean;
  site?: Record<string, unknown>;
  siteSettings?: Record<string, unknown>;
  currentUser?: Record<string, unknown> | null;
  topicList?: Record<string, unknown>;
  customEmoji?: Record<string, unknown>;
}

const PRELOADED_ID = 'data-preloaded';

function parseJsonObject<T>(value: unknown): T | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

/**
 * Reads and memoises the preloaded payloads lazily.
 *
 * The element does not exist at `document-start`: it lives inside
 * `<discourse-assets-json>` further down the document. A userscript that reads
 * capabilities during mount therefore sees nothing, and memoising that miss
 * would pin the hardcoded defaults for the rest of the page's life. The memo is
 * only stored once a parse actually succeeds.
 *
 * Each sub-payload (`site`, `siteSettings`, `currentUser`, `topic_list`,
 * `customEmoji`) is parsed on first access and its raw JSON string is released
 * immediately so we never keep duplicate multi-hundred-KB strings in memory.
 */
let cachedPayloads: LdPreloadedPayloads | null = null;
let topicListConsumed = false;
let releaseTopicListRef: (() => void) | null = null;

export function readPreloaded(): LdPreloadedPayloads {
  if (cachedPayloads) return cachedPayloads;
  if (typeof document === 'undefined') return {};
  const el = document.getElementById(PRELOADED_ID);
  if (!el) return {};

  // textContent, not an attribute: see the module comment.
  const raw =
    el.textContent ??
    el.innerHTML ??
    (el as HTMLScriptElement).text ??
    '';
  const parsed = parseJsonObject<Record<string, unknown>>(raw);
  if (!parsed) return {};

  const makeLazy = <T>(rawVal: unknown, nullFallback: T) => {
    let rawSlice = rawVal;
    let done = false;
    let val: T = nullFallback;
    return {
      get: (): T => {
        if (!done) {
          done = true;
          val = (parseJsonObject<T>(rawSlice) ?? nullFallback) as T;
          rawSlice = undefined;
        }
        return val;
      },
      clear: () => {
        done = true;
        rawSlice = undefined;
        val = nullFallback;
      },
    };
  };

  const siteSlot = makeLazy<Record<string, unknown> | undefined>(parsed.site, undefined);
  const settingsSlot = makeLazy<Record<string, unknown> | undefined>(parsed.siteSettings, undefined);
  const userSlot = makeLazy<Record<string, unknown> | null>(parsed.currentUser ?? '', null);
  const topicSlot = makeLazy<Record<string, unknown> | undefined>(
    topicListConsumed ? undefined : parsed.topic_list,
    undefined
  );
  const emojiSlot = makeLazy<Record<string, unknown> | undefined>(parsed.customEmoji, undefined);

  releaseTopicListRef = topicSlot.clear;

  const payloads: LdPreloadedPayloads = {
    ready: true,
    get site() {
      return siteSlot.get();
    },
    get siteSettings() {
      return settingsSlot.get();
    },
    get currentUser() {
      return userSlot.get();
    },
    get topicList() {
      return topicListConsumed ? undefined : topicSlot.get();
    },
    get customEmoji() {
      return emojiSlot.get();
    },
  };
  cachedPayloads = payloads;
  return payloads;
}

/**
 * Reads the initial preloaded `topic_list` once and immediately releases its
 * memory after consumption so the raw feed JSON does not stay pinned for the
 * lifetime of the tab.
 */
export function consumePreloadedTopicList(): Record<string, unknown> | undefined {
  if (topicListConsumed) return undefined;
  const list = readPreloaded().topicList;
  if (!list) return undefined;
  topicListConsumed = true;
  releaseTopicListRef?.();
  releaseTopicListRef = null;
  return list;
}

/** Site settings only — the cheapest slice most features need. */
export function readPreloadedSiteSettings(): Record<string, unknown> | null {
  return readPreloaded().siteSettings ?? null;
}

/** The preloaded `site` payload, which already includes categories + groups. */
export function readPreloadedSite(): Record<string, unknown> | null {
  return readPreloaded().site ?? null;
}

/** The preloaded `currentUser`, avoiding a `/session/current.json` round trip. */
export function readPreloadedCurrentUser(): Record<string, unknown> | null {
  return readPreloaded().currentUser ?? null;
}

/**
 * Discourse sends some settings as `a|b|c` strings and others as real booleans.
 * These helpers keep the parsing in one place.
 */
export function settingBoolean(settings: Record<string, unknown> | null, key: string, fallback: boolean): boolean {
  const value = settings?.[key];
  return typeof value === 'boolean' ? value : fallback;
}

export function settingNumber(settings: Record<string, unknown> | null, key: string, fallback: number): number {
  const value = settings?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return fallback;
}

export function settingList(settings: Record<string, unknown> | null, key: string, separator = '|'): string[] {
  const value = settings?.[key];
  if (typeof value !== 'string') return [];
  return value
    .split(separator)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function settingString(settings: Record<string, unknown> | null, key: string, fallback = ''): string {
  const value = settings?.[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

export interface LdCustomEmoji {
  name: string;
  url: string;
  group?: string;
}

let cachedEmoji: Map<string, LdCustomEmoji> | null = null;
const EMPTY_EMOJI_MAP: Map<string, LdCustomEmoji> = new Map();

/**
 * Site uploads custom emoji (`tieba_087`, `bili_057`, …) and uses them as
 * reaction ids. The preloaded `customEmoji` payload is the only place their
 * image URL is exposed, so without this lookup a custom reaction renders as a
 * placeholder glyph.
 *
 * An empty result is deliberately NOT memoised: the first render of a
 * userscript can happen before `#data-preloaded` is parsed, and caching that
 * miss pins every later reaction to the placeholder for the page's lifetime.
 */
export function getCustomEmojiMap(): Map<string, LdCustomEmoji> {
  if (cachedEmoji) return cachedEmoji;
  const raw = readPreloaded().customEmoji;
  if (!raw) return EMPTY_EMOJI_MAP;
  const map = new Map<string, LdCustomEmoji>();
  for (const value of Object.values(raw)) {
    const item = value as Partial<LdCustomEmoji> | null;
    if (!item || typeof item.name !== 'string' || typeof item.url !== 'string') continue;
    if (!item.name || !item.url) continue;
    map.set(item.name.toLowerCase(), {
      name: item.name,
      url: item.url,
      group: typeof item.group === 'string' ? item.group : undefined,
    });
  }
  if (map.size === 0) return EMPTY_EMOJI_MAP;
  cachedEmoji = map;
  return map;
}

/** Case-insensitive custom emoji lookup; `undefined` for built-in unicode reactions. */
export function lookupCustomEmoji(name: string): LdCustomEmoji | undefined {
  if (!name) return undefined;
  return getCustomEmojiMap().get(name.toLowerCase());
}

export function resetPreloadedCaches(): void {
  cachedPayloads = null;
  cachedEmoji = null;
  preloadedReady = null;
  topicListConsumed = false;
  releaseTopicListRef = null;
}

/**
 * Resolves once the preloaded payload is readable, or after `timeoutMs`.
 *
 * At `document-start` the element is not in the DOM yet. Anything that needs
 * capabilities at mount time should `await` this instead of caching a miss;
 * the promise settles on the first successful parse and is shared by all
 * callers.
 */
let preloadedReady: Promise<LdPreloadedPayloads> | null = null;

export function whenPreloadedReady(timeoutMs = 5_000): Promise<LdPreloadedPayloads> {
  const cached = readPreloaded();
  if (cached.ready) return Promise.resolve(cached);
  if (preloadedReady) return preloadedReady;

  const pending = new Promise<LdPreloadedPayloads>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      const payloads = readPreloaded();
      if (!payloads.ready) return;
      settled = true;
      cleanup();
      resolve(payloads);
    };
    const observer = new MutationObserver(finish);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      const latest = readPreloaded();
      // Do not pin a timed-out miss forever; allow a later retry if the DOM finishes loading.
      if (!latest.ready && preloadedReady === pending) preloadedReady = null;
      resolve(latest);
    }, timeoutMs);
    const onReady = () => finish();
    const cleanup = () => {
      observer.disconnect();
      clearTimeout(timer);
      document.removeEventListener('DOMContentLoaded', onReady);
    };

    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
    finish();
  });

  preloadedReady = pending;
  return pending;
}
