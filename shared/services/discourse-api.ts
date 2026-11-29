import type {
  LdBookmarkItem,
  LdBoostItem,
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdNotificationItem,
  LdPostItem,
  LdSearchResult,
  LdSiteCapabilities,
  LdTagSuggestion,
  LdTopicDetail,
  LdTopicListItem,
  LdTopPeriod,
  LdUserActionItem,
  LdUserBrief,
  LdUserProfile,
} from '../types/discourse';
import { normalizeTags } from '../utils/format';

export class DiscourseApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DiscourseApiError';
    this.status = status;
  }
}

// ── Live Discourse Site Capabilities (from #data-preloaded siteSettings) ─────
const DEFAULT_CAPABILITIES: LdSiteCapabilities = {
  reactionsEnabled: true,
  mainReactionId: 'heart',
  enabledReactions: ['+1', 'clap', 'laughing', 'open_mouth', 'confetti_ball', 'hugs'],
  boostsEnabled: true,
  boostsMaxPerPost: 50,
};

let cachedCapabilities: LdSiteCapabilities | null = null;

export function getSiteCapabilities(): LdSiteCapabilities {
  if (cachedCapabilities) return cachedCapabilities;
  try {
    const el = document.getElementById('data-preloaded');
    const rawPreloaded = el?.getAttribute('data-preloaded');
    if (rawPreloaded) {
      const preloaded = JSON.parse(rawPreloaded) as Record<string, string>;
      if (preloaded.siteSettings) {
        const ss = JSON.parse(preloaded.siteSettings) as Record<string, unknown>;
        const mainRaw =
          typeof ss.discourse_reactions_reaction_for_like === 'string' &&
          ss.discourse_reactions_reaction_for_like.trim()
            ? ss.discourse_reactions_reaction_for_like.trim().replace(/-/g, '')
            : 'heart';
        const enabledRaw =
          typeof ss.discourse_reactions_enabled_reactions === 'string'
            ? ss.discourse_reactions_enabled_reactions
                .split('|')
                .map((s) => s.trim())
                .filter(Boolean)
            : DEFAULT_CAPABILITIES.enabledReactions;
        cachedCapabilities = {
          reactionsEnabled: ss.discourse_reactions_enabled !== false,
          mainReactionId: mainRaw,
          enabledReactions: enabledRaw.length > 0 ? enabledRaw : DEFAULT_CAPABILITIES.enabledReactions,
          boostsEnabled: ss.discourse_boosts_enabled !== false,
          boostsMaxPerPost:
            typeof ss.discourse_boosts_max_per_post === 'number' && ss.discourse_boosts_max_per_post > 0
              ? ss.discourse_boosts_max_per_post
              : 50,
        };
        return cachedCapabilities;
      }
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_CAPABILITIES;
}

// ── Concurrency Limiter (max 4 concurrent Discourse requests) ────────────────
const MAX_CONCURRENT = 4;
let activeRequests = 0;
const waitQueue: Array<() => void> = [];

async function withConcurrency<T>(fn: () => Promise<T>): Promise<T> {
  if (activeRequests >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => waitQueue.push(resolve));
  }
  activeRequests++;
  try {
    return await fn();
  } finally {
    activeRequests--;
    const next = waitQueue.shift();
    if (next) next();
  }
}

// ── Byte-Budgeted LRU TTL Cache ──────────────────────────────────────────────
interface CacheEntry {
  value: unknown;
  expiresAt: number;
  bytes: number;
}

const cacheMap = new Map<string, CacheEntry>();
let totalCacheBytes = 0;
let maxCacheEntries = 64;
let maxCacheBytes = 6 * 1024 * 1024;
let defaultTtlMs = 45_000;

export function configureCacheMode(lowMemory: boolean): void {
  maxCacheEntries = lowMemory ? 20 : 64;
  maxCacheBytes = lowMemory ? 2 * 1024 * 1024 : 6 * 1024 * 1024;
  defaultTtlMs = lowMemory ? 20_000 : 45_000;
  evictCache();
}

function estimateBytes(v: unknown): number {
  if (v == null) return 64;
  if (typeof v === 'string') return v.length * 2;
  if (Array.isArray(v)) {
    return v.length * 512 + 256;
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.posts)) {
      let sum = 2048;
      for (const p of o.posts as Array<{ cooked?: string }>) {
        sum += (p?.cooked?.length || 200) * 2 + 512;
      }
      return sum;
    }
    if (Array.isArray(o.topics)) {
      return (o.topics as unknown[]).length * 768 + 512;
    }
  }
  try {
    return JSON.stringify(v).length * 2;
  } catch {
    return 4096;
  }
}

function evictCache(): void {
  const now = Date.now();
  for (const [k, e] of cacheMap) {
    if (e.expiresAt <= now) {
      totalCacheBytes -= e.bytes;
      cacheMap.delete(k);
    }
  }
  while (cacheMap.size > maxCacheEntries || totalCacheBytes > maxCacheBytes) {
    const first = cacheMap.keys().next().value;
    if (first === undefined) break;
    const entry = cacheMap.get(first);
    if (entry) totalCacheBytes -= entry.bytes;
    cacheMap.delete(first);
  }
}

function cacheGet<T>(key: string): T | null {
  const entry = cacheMap.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    totalCacheBytes -= entry.bytes;
    cacheMap.delete(key);
    return null;
  }
  cacheMap.delete(key);
  cacheMap.set(key, entry);
  return entry.value as T;
}

function cacheSet(key: string, value: unknown, ttlMs = defaultTtlMs): void {
  const bytes = estimateBytes(value);
  if (bytes > maxCacheBytes * 0.45) return;
  const old = cacheMap.get(key);
  if (old) {
    totalCacheBytes -= old.bytes;
    cacheMap.delete(key);
  }
  cacheMap.set(key, { value, expiresAt: Date.now() + ttlMs, bytes });
  totalCacheBytes += bytes;
  evictCache();
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    cacheMap.clear();
    totalCacheBytes = 0;
    return;
  }
  for (const [k, e] of cacheMap) {
    if (k.startsWith(prefix)) {
      totalCacheBytes -= e.bytes;
      cacheMap.delete(k);
    }
  }
}

export function isAbortError(err: unknown): boolean {
  return Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');
}

// In-flight deduplication
const inflight = new Map<string, Promise<unknown>>();
function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const p = fn().finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, p);
  return p;
}

// ── CSRF Token & HTTP Helpers ────────────────────────────────────────────────
let cachedCsrf = '';

export async function getCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    if (cachedCsrf) return cachedCsrf;
    const meta = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')?.trim();
    if (meta && meta !== 'undefined' && meta !== 'null') {
      cachedCsrf = meta;
      return meta;
    }
  }
  try {
    const res = await fetch('/session/csrf.json', {
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Discourse-Present': 'true',
      },
    });
    if (res.ok) {
      const data = (await res.json()) as { csrf?: string };
      if (data.csrf) {
        cachedCsrf = data.csrf;
        const metaEl = document.querySelector('meta[name="csrf-token"]');
        if (metaEl) metaEl.setAttribute('content', data.csrf);
        return data.csrf;
      }
    }
  } catch {
    // ignore
  }
  return cachedCsrf;
}

async function fetchJson<T>(url: string, opts?: { signal?: AbortSignal }): Promise<T> {
  return withConcurrency(async () => {
    const res = await fetch(url, {
      credentials: 'same-origin',
      signal: opts?.signal,
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Discourse-Present': 'true',
      },
    });
    if (!res.ok) {
      if (res.status === 429) throw new DiscourseApiError('请求过于频繁，请稍候片刻重试', 429);
      if (res.status === 403) throw new DiscourseApiError('当前账号无权限访问该内容', 403);
      if (res.status === 404) throw new DiscourseApiError('内容不存在或已被删除', 404);
      throw new DiscourseApiError(`HTTP ${res.status}`, res.status);
    }
    return (await res.json()) as T;
  });
}

async function mutateJson<T>(
  url: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: Record<string, unknown> | FormData,
  retriedCsrf = false
): Promise<T> {
  const csrf = await getCsrfToken(retriedCsrf);
  const isForm = body instanceof FormData;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'Discourse-Present': 'true',
  };
  if (csrf) headers['X-CSRF-Token'] = csrf;
  if (!isForm && body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers,
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) {
    return {} as T;
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    // non-json response
  }

  if (!res.ok) {
    const errs = Array.isArray(parsed.errors) ? parsed.errors.join('；') : '';
    const errText = errs || (typeof parsed.error === 'string' ? parsed.error : '') || text;
    // Retry once with a fresh CSRF token if Discourse rejected a stale token
    if (
      !retriedCsrf &&
      res.status === 403 &&
      (/csrf|authenticity/i.test(errText) || !errText.trim())
    ) {
      cachedCsrf = '';
      return mutateJson<T>(url, method, body, true);
    }
    if (res.status === 429) {
      throw new DiscourseApiError(errs || '操作过于频繁，请稍候片刻再试', 429);
    }
    throw new DiscourseApiError(
      errs || (typeof parsed.error === 'string' ? parsed.error : `请求失败 (HTTP ${res.status})`),
      res.status
    );
  }
  return parsed as T;
}

// ── Normalizers ──────────────────────────────────────────────────────────────
function normalizeTopicList(raw: Record<string, unknown>): {
  topics: LdTopicListItem[];
  moreUrl: string | null;
} {
  const usersArr = Array.isArray(raw.users) ? (raw.users as Array<Record<string, unknown>>) : [];
  const userMap = new Map<number, LdUserBrief>();
  for (const u of usersArr) {
    const id = Number(u.id);
    if (!id) continue;
    userMap.set(id, {
      id,
      username: String(u.username || ''),
      name: typeof u.name === 'string' ? u.name : undefined,
      avatar_template: String(u.avatar_template || ''),
      trust_level: typeof u.trust_level === 'number' ? u.trust_level : undefined,
      admin: Boolean(u.admin),
      moderator: Boolean(u.moderator),
      flair_name: typeof u.flair_name === 'string' ? u.flair_name : null,
    });
  }

  const tl = (raw.topic_list || {}) as Record<string, unknown>;
  const rawTopics = Array.isArray(tl.topics) ? (tl.topics as Array<Record<string, unknown>>) : [];
  const topics: LdTopicListItem[] = [];

  for (const t of rawTopics) {
    const id = Number(t.id);
    if (!id) continue;
    const posters = Array.isArray(t.posters) ? (t.posters as Array<Record<string, unknown>>) : [];
    const firstPosterId = Number(posters[0]?.user_id || 0);
    const lastPosterEntry =
      posters.find((p) => String(p.extras || '').includes('latest')) || posters[posters.length - 1];
    const lastPosterId = Number(lastPosterEntry?.user_id || firstPosterId);

    topics.push({
      id,
      title: String(t.title || ''),
      slug: String(t.slug || 'topic'),
      posts_count: Number(t.posts_count || 1),
      reply_count: Number(t.reply_count || Math.max(0, Number(t.posts_count || 1) - 1)),
      highest_post_number: Number(t.highest_post_number || t.posts_count || 1),
      created_at: String(t.created_at || ''),
      last_posted_at: String(t.last_posted_at || t.bumped_at || t.created_at || ''),
      bumped_at: String(t.bumped_at || t.last_posted_at || t.created_at || ''),
      views: Number(t.views || 0),
      like_count: Number(t.like_count || 0),
      category_id: Number(t.category_id || 0),
      tags: normalizeTags(t.tags),
      pinned: Boolean(t.pinned || t.pinned_globally),
      closed: Boolean(t.closed),
      archived: Boolean(t.archived),
      unseen: typeof t.unseen === 'boolean' ? t.unseen : undefined,
      unread_posts: typeof t.unread_posts === 'number' ? t.unread_posts : undefined,
      last_read_post_number:
        typeof t.last_read_post_number === 'number' ? t.last_read_post_number : undefined,
      excerpt: typeof t.excerpt === 'string' ? t.excerpt : undefined,
      has_accepted_answer: Boolean(t.has_accepted_answer),
      author: userMap.get(firstPosterId) || null,
      lastPoster: userMap.get(lastPosterId) || null,
      archetype: typeof t.archetype === 'string' ? t.archetype : undefined,
    });
  }

  const moreUrl = typeof tl.more_topics_url === 'string' && tl.more_topics_url ? tl.more_topics_url : null;
  return { topics, moreUrl };
}

function normalizeBoost(b: Record<string, unknown>): LdBoostItem | null {
  const id = b.id;
  if (id === undefined || id === null) return null;
  const u = (b.user || {}) as Record<string, unknown>;
  return {
    id: typeof id === 'number' ? id : String(id),
    cooked: String(b.cooked || ''),
    raw: typeof b.raw === 'string' ? b.raw : undefined,
    can_delete: typeof b.can_delete === 'boolean' ? b.can_delete : undefined,
    can_flag: typeof b.can_flag === 'boolean' ? b.can_flag : undefined,
    user: {
      id: Number(u.id || 0),
      username: String(u.username || ''),
      name: typeof u.name === 'string' ? u.name : undefined,
      avatar_template: String(u.avatar_template || ''),
    },
  };
}

function normalizePost(p: Record<string, unknown>): LdPostItem {
  const caps = getSiteCapabilities();
  const mainReactionId = caps.mainReactionId;
  const actions = Array.isArray(p.actions_summary) ? (p.actions_summary as Array<Record<string, unknown>>) : [];
  const likeAction = actions.find((a) => Number(a.id) === 2);
  const rawReactions = Array.isArray(p.reactions) ? (p.reactions as Array<Record<string, unknown>>) : [];
  const reactions = rawReactions
    .map((r) => ({
      id: String(r.id || ''),
      type: String(r.type || 'emoji'),
      count: Number(r.count || 0),
    }))
    .filter((r) => r.id && r.count > 0);

  const curReactRaw = p.current_user_reaction as Record<string, unknown> | null | undefined;
  const current_user_reaction =
    curReactRaw && curReactRaw.id
      ? {
          id: String(curReactRaw.id),
          type: String(curReactRaw.type || 'emoji'),
          can_undo: curReactRaw.can_undo !== false,
        }
      : null;

  const yours = Boolean(p.yours);
  const mainReactionEntry = reactions.find((r) => r.id === mainReactionId);
  const usedMainReaction =
    Boolean(p.current_user_used_main_reaction) ||
    current_user_reaction?.id === mainReactionId ||
    Boolean(likeAction?.acted && !current_user_reaction);

  const like_count = Math.max(
    Number(likeAction?.count || 0),
    Number(mainReactionEntry?.count || 0)
  );
  const can_undo_like = current_user_reaction
    ? current_user_reaction.can_undo !== false
    : likeAction?.acted
      ? likeAction.can_undo !== false
      : true;
  const can_like =
    !yours &&
    (likeAction
      ? Boolean(likeAction.can_act || (likeAction.acted && can_undo_like))
      : !current_user_reaction || can_undo_like);

  const rawBoosts = Array.isArray(p.boosts) ? (p.boosts as Array<Record<string, unknown>>) : [];
  const boosts = rawBoosts
    .map(normalizeBoost)
    .filter((b): b is LdBoostItem => Boolean(b));

  const replyToUserRaw = p.reply_to_user as Record<string, unknown> | null | undefined;

  return {
    id: Number(p.id),
    topic_id: Number(p.topic_id),
    post_number: Number(p.post_number || 1),
    post_type: Number(p.post_type || 1),
    username: String(p.username || ''),
    name: typeof p.name === 'string' ? p.name : undefined,
    display_username: typeof p.display_username === 'string' ? p.display_username : undefined,
    avatar_template: String(p.avatar_template || ''),
    created_at: String(p.created_at || ''),
    updated_at: typeof p.updated_at === 'string' ? p.updated_at : undefined,
    cooked: String(p.cooked || ''),
    raw: typeof p.raw === 'string' ? p.raw : undefined,
    reply_count: Number(p.reply_count || 0),
    reply_to_post_number:
      typeof p.reply_to_post_number === 'number' ? p.reply_to_post_number : null,
    reply_to_user: replyToUserRaw?.username
      ? {
          username: String(replyToUserRaw.username),
          name: typeof replyToUserRaw.name === 'string' ? replyToUserRaw.name : undefined,
          avatar_template:
            typeof replyToUserRaw.avatar_template === 'string' ? replyToUserRaw.avatar_template : undefined,
        }
      : null,
    yours,
    can_edit: Boolean(p.can_edit),
    can_delete: Boolean(p.can_delete),
    trust_level: typeof p.trust_level === 'number' ? p.trust_level : undefined,
    admin: Boolean(p.admin),
    moderator: Boolean(p.moderator),
    staff: Boolean(p.staff),
    primary_group_name: typeof p.primary_group_name === 'string' ? p.primary_group_name : null,
    flair_name: typeof p.flair_name === 'string' ? p.flair_name : null,
    reactions,
    current_user_reaction,
    current_user_used_main_reaction: usedMainReaction,
    reaction_users_count:
      typeof p.reaction_users_count === 'number' ? p.reaction_users_count : undefined,
    like_count,
    liked: usedMainReaction,
    can_like,
    can_undo_like,
    boosts,
    can_boost:
      typeof p.can_boost === 'boolean'
        ? p.can_boost
        : caps.boostsEnabled && !yours,
    bookmarked: Boolean(p.bookmarked),
    bookmark_id: typeof p.bookmark_id === 'number' ? p.bookmark_id : null,
    reads: typeof p.reads === 'number' ? p.reads : undefined,
    accepted_answer: Boolean(p.accepted_answer),
  };
}

// ── Public API Methods ───────────────────────────────────────────────────────
export async function fetchCurrentSession(): Promise<LdCurrentUser | null> {
  try {
    const res = await fetchJson<{ current_user?: Record<string, unknown> }>('/session/current.json');
    const u = res.current_user;
    if (!u || !u.id) return null;
    return {
      id: Number(u.id),
      username: String(u.username || ''),
      name: typeof u.name === 'string' ? u.name : undefined,
      avatar_template: String(u.avatar_template || ''),
      trust_level: Number(u.trust_level ?? 0),
      admin: Boolean(u.admin),
      moderator: Boolean(u.moderator),
      unread_notifications: Number(u.unread_notifications || 0),
      unread_high_priority_notifications: Number(u.unread_high_priority_notifications || 0),
      all_unread_notifications_count: Number(u.all_unread_notifications_count || 0),
      new_personal_messages_notifications_count: Number(u.new_personal_messages_notifications_count || 0),
      can_create_topic: u.can_create_topic !== false,
      can_chat: Boolean(u.can_chat),
    };
  } catch {
    return null;
  }
}

export async function fetchSiteCategories(force = false): Promise<LdCategory[]> {
  const key = 'site:categories';
  if (!force) {
    const hit = cacheGet<LdCategory[]>(key);
    if (hit) return hit;
  }
  return dedupe(key, async () => {
    const res = await fetchJson<{ categories?: Array<Record<string, unknown>> }>('/site.json');
    const cats: LdCategory[] = (res.categories || []).map((c) => ({
      id: Number(c.id),
      name: String(c.name || ''),
      slug: String(c.slug || ''),
      color: String(c.color || '0071e3'),
      text_color: String(c.text_color || 'ffffff'),
      parent_category_id: typeof c.parent_category_id === 'number' ? c.parent_category_id : null,
      description_text: String(c.description_text || ''),
      topic_count: Number(c.topic_count || 0),
      read_restricted: Boolean(c.read_restricted),
      uploaded_logo:
        c.uploaded_logo && typeof (c.uploaded_logo as Record<string, unknown>).url === 'string'
          ? String((c.uploaded_logo as Record<string, unknown>).url)
          : null,
    }));
    cacheSet(key, cats, 5 * 60_000);
    return cats;
  });
}

export interface FeedPageResult {
  topics: LdTopicListItem[];
  moreUrl: string | null;
}

function buildTopicListApiUrl(
  kind: LdFeedKind,
  opts: {
    page?: number;
    moreUrl?: string | null;
    categoryId?: number | null;
    categorySlug?: string;
    tagSlug?: string;
    topPeriod?: LdTopPeriod;
    username?: string;
  }
): string {
  if (opts.moreUrl) {
    const base = opts.moreUrl.includes('.json')
      ? opts.moreUrl
      : opts.moreUrl.replace(/(\?|$)/, '.json$1');
    return base;
  }
  const page = opts.page || 0;
  const pageParam = page > 0 ? `page=${page}` : '';
  if (kind === 'new') return pageParam ? `/new.json?${pageParam}` : '/new.json';
  if (kind === 'unread') return pageParam ? `/unread.json?${pageParam}` : '/unread.json';
  if (kind === 'top') {
    const p = opts.topPeriod || 'daily';
    return pageParam ? `/top.json?period=${p}&${pageParam}` : `/top.json?period=${p}`;
  }
  if (kind === 'category' && opts.categoryId) {
    const slug = opts.categorySlug || 'category';
    return pageParam
      ? `/c/${slug}/${opts.categoryId}.json?${pageParam}`
      : `/c/${slug}/${opts.categoryId}.json`;
  }
  if (kind === 'tag' && opts.tagSlug) {
    const s = encodeURIComponent(opts.tagSlug);
    return pageParam ? `/tag/${s}.json?${pageParam}` : `/tag/${s}.json`;
  }
  return pageParam ? `/latest.json?${pageParam}` : '/latest.json';
}

export function peekCachedFeed(cacheKey: string): FeedPageResult | null {
  return cacheGet<FeedPageResult>(`feed:${cacheKey}`);
}

export async function fetchTopicFeed(
  kind: LdFeedKind,
  opts: {
    page?: number;
    moreUrl?: string | null;
    categoryId?: number | null;
    categorySlug?: string;
    tagSlug?: string;
    topPeriod?: LdTopPeriod;
    username?: string;
    force?: boolean;
    signal?: AbortSignal;
    cacheKey?: string;
  } = {}
): Promise<FeedPageResult> {
  const apiUrl = buildTopicListApiUrl(kind, opts);
  const key = `feed:${opts.cacheKey || apiUrl}`;
  if (!opts.force && !opts.moreUrl) {
    const hit = cacheGet<FeedPageResult>(key);
    if (hit) return hit;
  }
  const raw = await fetchJson<Record<string, unknown>>(apiUrl, { signal: opts.signal });
  const parsed = normalizeTopicList(raw);
  if (!opts.moreUrl) cacheSet(key, parsed);
  return parsed;
}

export async function fetchBookmarks(username: string, page = 0): Promise<LdBookmarkItem[]> {
  const url = page > 0
    ? `/u/${encodeURIComponent(username)}/bookmarks.json?page=${page}`
    : `/u/${encodeURIComponent(username)}/bookmarks.json`;
  const raw = await fetchJson<{ user_bookmark_list?: { bookmarks?: Array<Record<string, unknown>> } }>(url);
  const list = raw.user_bookmark_list?.bookmarks || [];
  return list.map((b) => ({
    id: Number(b.id),
    bookmarkable_id: Number(b.bookmarkable_id || 0),
    bookmarkable_type: String(b.bookmarkable_type || 'Post'),
    topic_id: Number(b.topic_id || 0),
    linked_post_number: Number(b.linked_post_number || 1),
    title: String(b.title || b.fancy_title || ''),
    slug: String(b.slug || 'topic'),
    category_id: Number(b.category_id || 0),
    tags: normalizeTags(b.tags),
    excerpt: typeof b.excerpt === 'string' ? b.excerpt : undefined,
    name: typeof b.name === 'string' ? b.name : undefined,
    created_at: String(b.created_at || ''),
    bumped_at: typeof b.bumped_at === 'string' ? b.bumped_at : undefined,
    user: b.user
      ? {
          id: Number((b.user as Record<string, unknown>).id || 0),
          username: String((b.user as Record<string, unknown>).username || ''),
          avatar_template: String((b.user as Record<string, unknown>).avatar_template || ''),
        }
      : undefined,
  }));
}

export async function fetchTopicDetail(
  topicId: number,
  opts?: { postNumber?: number; force?: boolean; signal?: AbortSignal }
): Promise<LdTopicDetail> {
  const postNum = opts?.postNumber && opts.postNumber > 1 ? opts.postNumber : undefined;
  const key = `topic:${topicId}:${postNum || 1}`;
  if (!opts?.force) {
    const hit = cacheGet<LdTopicDetail>(key);
    if (hit) return hit;
  }
  const run = async (): Promise<LdTopicDetail> => {
    const url = postNum ? `/t/${topicId}/${postNum}.json` : `/t/${topicId}.json`;
    const raw = await fetchJson<Record<string, unknown>>(url, { signal: opts?.signal });
    const ps = (raw.post_stream || {}) as Record<string, unknown>;
    const stream = Array.isArray(ps.stream) ? (ps.stream as number[]) : [];
    const rawPosts = Array.isArray(ps.posts) ? (ps.posts as Array<Record<string, unknown>>) : [];
    const details = (raw.details || {}) as Record<string, unknown>;

    const detail: LdTopicDetail = {
      id: Number(raw.id || topicId),
      title: String(raw.title || ''),
      slug: String(raw.slug || 'topic'),
      category_id: Number(raw.category_id || 0),
      tags: normalizeTags(raw.tags),
      posts_count: Number(raw.posts_count || rawPosts.length || 1),
      highest_post_number: Number(raw.highest_post_number || raw.posts_count || 1),
      last_read_post_number:
        typeof raw.last_read_post_number === 'number' ? raw.last_read_post_number : undefined,
      views: Number(raw.views || 0),
      like_count: Number(raw.like_count || 0),
      created_at: String(raw.created_at || ''),
      last_posted_at: String(raw.last_posted_at || raw.created_at || ''),
      closed: Boolean(raw.closed),
      archived: Boolean(raw.archived),
      pinned: Boolean(raw.pinned),
      archetype: typeof raw.archetype === 'string' ? raw.archetype : undefined,
      stream,
      posts: rawPosts.map(normalizePost),
      can_create_post: details.can_create_post !== false,
      bookmarked: Boolean(raw.bookmarked),
      participants: Array.isArray(details.participants)
        ? (details.participants as Array<Record<string, unknown>>).map((u) => ({
            id: Number(u.id || 0),
            username: String(u.username || ''),
            name: typeof u.name === 'string' ? u.name : undefined,
            avatar_template: String(u.avatar_template || ''),
            post_count: Number(u.post_count || 1),
          }))
        : undefined,
    };

    cacheSet(key, detail, 30_000);
    return detail;
  };

  // Deduplicate concurrent requests for the same topic when not force-refreshing
  if (!opts?.force && !opts?.signal) {
    return dedupe(key, run);
  }
  const existing = !opts?.force ? inflight.get(key) : undefined;
  if (existing) return existing as Promise<LdTopicDetail>;
  return run();
}

export function prefetchTopic(topicId: number): void {
  const key = `topic:${topicId}:1`;
  if (cacheGet(key)) return;
  void fetchTopicDetail(topicId).catch(() => {});
}

export async function fetchTopicPostsByIds(
  topicId: number,
  postIds: number[],
  signal?: AbortSignal
): Promise<LdPostItem[]> {
  if (postIds.length === 0) return [];
  const qs = postIds.map((id) => `post_ids[]=${id}`).join('&');
  const raw = await fetchJson<{ post_stream?: { posts?: Array<Record<string, unknown>> } }>(
    `/t/${topicId}/posts.json?${qs}`,
    { signal }
  );
  return (raw.post_stream?.posts || []).map(normalizePost);
}

export async function fetchPostRaw(postId: number): Promise<string> {
  const raw = await fetchJson<{ raw?: string }>(`/posts/${postId}.json`);
  return raw.raw || '';
}

export type LdPostReactionPatch = Pick<
  LdPostItem,
  | 'reactions'
  | 'current_user_reaction'
  | 'current_user_used_main_reaction'
  | 'reaction_users_count'
  | 'like_count'
  | 'liked'
  | 'can_like'
  | 'can_undo_like'
>;

export async function apiToggleReaction(
  postId: number,
  reactionId: string,
  opts?: { currentlyLiked?: boolean; topicId?: number }
): Promise<LdPostReactionPatch | null> {
  const caps = getSiteCapabilities();
  const safeReaction = encodeURIComponent(reactionId).replace(/%2B/gi, '+');
  try {
    const raw = await mutateJson<Record<string, unknown>>(
      `/discourse-reactions/posts/${postId}/custom-reactions/${safeReaction}/toggle.json`,
      'PUT'
    );
    if (opts?.topicId) invalidateCache(`topic:${opts.topicId}:`);
    if (raw && (Array.isArray(raw.reactions) || Array.isArray(raw.actions_summary) || raw.id)) {
      const norm = normalizePost(raw);
      return {
        reactions: norm.reactions,
        current_user_reaction: norm.current_user_reaction,
        current_user_used_main_reaction: norm.current_user_used_main_reaction,
        reaction_users_count: norm.reaction_users_count,
        like_count: norm.like_count,
        liked: norm.liked,
        can_like: norm.can_like,
        can_undo_like: norm.can_undo_like,
      };
    }
    return null;
  } catch (e) {
    // Only fall back to core Discourse post_actions when reactions plugin endpoint returns 404
    const status = e instanceof DiscourseApiError ? e.status : 0;
    if (status === 404 && reactionId === caps.mainReactionId) {
      if (opts?.currentlyLiked) {
        await mutateJson(`/post_actions/${postId}.json?post_action_type_id=2`, 'DELETE');
      } else {
        await mutateJson('/post_actions.json', 'POST', {
          id: postId,
          post_action_type_id: 2,
          flag_topic: false,
        });
      }
      if (opts?.topicId) invalidateCache(`topic:${opts.topicId}:`);
      return null;
    }
    throw e;
  }
}

export async function apiCreateBoost(
  postId: number,
  raw: string,
  topicId?: number
): Promise<LdBoostItem> {
  const trimmed = raw.trim();
  if (!trimmed) throw new DiscourseApiError('Boost 内容不能为空', 400);
  const res = await mutateJson<Record<string, unknown>>(
    `/discourse-boosts/posts/${postId}/boosts.json`,
    'POST',
    { raw: trimmed }
  );
  if (topicId) invalidateCache(`topic:${topicId}:`);
  const parsed = normalizeBoost(res);
  if (!parsed) throw new DiscourseApiError('Boost 返回数据异常', 500);
  return parsed;
}

export async function apiDeleteBoost(boostId: number | string, topicId?: number): Promise<void> {
  await mutateJson(`/discourse-boosts/boosts/${boostId}.json`, 'DELETE');
  if (topicId) invalidateCache(`topic:${topicId}:`);
}

export async function apiCreateBookmark(postId: number): Promise<{ id?: number }> {
  return mutateJson('/bookmarks.json', 'POST', {
    bookmarkable_id: postId,
    bookmarkable_type: 'Post',
    auto_delete_preference: 3,
  });
}

export async function apiDeleteBookmark(bookmarkId: number): Promise<void> {
  await mutateJson(`/bookmarks/${bookmarkId}.json`, 'DELETE');
}

export async function apiCreateReply(opts: {
  topicId: number;
  raw: string;
  replyToPostNumber?: number | null;
}): Promise<LdPostItem> {
  const body: Record<string, unknown> = {
    topic_id: opts.topicId,
    raw: opts.raw,
    archetype: 'regular',
  };
  if (opts.replyToPostNumber) body.reply_to_post_number = opts.replyToPostNumber;
  const res = await mutateJson<Record<string, unknown>>('/posts.json', 'POST', body);
  invalidateCache(`topic:${opts.topicId}:`);
  return normalizePost(res);
}

export async function apiCreateTopic(opts: {
  title: string;
  raw: string;
  categoryId: number;
  tags?: string[];
  targetRecipients?: string;
}): Promise<{ topicId: number; postId: number }> {
  const body: Record<string, unknown> = {
    title: opts.title,
    raw: opts.raw,
    archetype: opts.targetRecipients ? 'private_message' : 'regular',
  };
  if (opts.targetRecipients) {
    body.target_recipients = opts.targetRecipients;
  } else {
    body.category = opts.categoryId;
    if (opts.tags && opts.tags.length > 0) body.tags = opts.tags;
  }
  const res = await mutateJson<Record<string, unknown>>('/posts.json', 'POST', body);
  invalidateCache('feed:');
  return {
    topicId: Number(res.topic_id || 0),
    postId: Number(res.id || 0),
  };
}

export async function apiEditPost(postId: number, raw: string, topicId?: number): Promise<LdPostItem> {
  const res = await mutateJson<{ post?: Record<string, unknown> }>(`/posts/${postId}.json`, 'PUT', {
    post: { raw },
  });
  if (topicId) invalidateCache(`topic:${topicId}:`);
  return normalizePost((res.post || res) as Record<string, unknown>);
}

export async function apiUploadImage(file: File): Promise<{
  id: number;
  url: string;
  short_url?: string;
  markdown: string;
}> {
  const form = new FormData();
  form.append('upload_type', 'composer');
  form.append('type', 'composer');
  form.append('synchronous', 'true');
  form.append('files[]', file, file.name || `image-${Date.now()}.png`);
  const res = await mutateJson<Record<string, unknown>>('/uploads.json?client_id=ld-apple-ui', 'POST', form);
  const id = Number(res.id || 0);
  const url = String(res.url || res.short_url || '');
  const shortUrl = typeof res.short_url === 'string' ? res.short_url : url;
  const w = Number(res.width || 0);
  const h = Number(res.height || 0);
  const alt = (file.name || 'image').replace(/\.[^.]+$/, '');
  const dims = w > 0 && h > 0 ? `|${w}x${h}` : '';
  return {
    id,
    url,
    short_url: shortUrl,
    markdown: `![${alt}${dims}](${shortUrl})`,
  };
}

export async function apiSendTimings(topicId: number, postNumbers: number[], ms = 2500): Promise<void> {
  if (postNumbers.length === 0) return;
  const timings: Record<string, number> = {};
  for (const pn of postNumbers.slice(0, 12)) {
    timings[String(pn)] = ms;
  }
  try {
    await mutateJson('/topics/timings', 'POST', {
      topic_id: topicId,
      topic_time: ms,
      timings,
    });
  } catch {
    // non-critical reading-time telemetry
  }
}

export async function fetchNotifications(limit = 40): Promise<LdNotificationItem[]> {
  const res = await fetchJson<{ notifications?: Array<Record<string, unknown>> }>(
    `/notifications.json?limit=${limit}`
  );
  return (res.notifications || []).map((n) => ({
    id: Number(n.id),
    notification_type: Number(n.notification_type || 0),
    read: Boolean(n.read),
    high_priority: Boolean(n.high_priority),
    created_at: String(n.created_at || ''),
    post_number: typeof n.post_number === 'number' ? n.post_number : undefined,
    topic_id: typeof n.topic_id === 'number' ? n.topic_id : undefined,
    slug: typeof n.slug === 'string' ? n.slug : undefined,
    fancy_title: typeof n.fancy_title === 'string' ? n.fancy_title : undefined,
    acting_user_avatar_template:
      typeof n.acting_user_avatar_template === 'string' ? n.acting_user_avatar_template : undefined,
    acting_user_name: typeof n.acting_user_name === 'string' ? n.acting_user_name : undefined,
    data: (n.data || {}) as LdNotificationItem['data'],
  }));
}

export async function apiMarkNotificationsRead(notificationId?: number): Promise<void> {
  const body = notificationId ? { id: notificationId } : {};
  await mutateJson('/notifications/mark-read.json', 'PUT', body);
}

export async function fetchPrivateMessages(username: string): Promise<LdTopicListItem[]> {
  const raw = await fetchJson<Record<string, unknown>>(
    `/topics/private-messages/${encodeURIComponent(username)}.json`
  );
  return normalizeTopicList(raw).topics;
}

export async function fetchSearch(query: string, signal?: AbortSignal): Promise<LdSearchResult> {
  const raw = await fetchJson<Record<string, unknown>>(
    `/search.json?q=${encodeURIComponent(query)}`,
    { signal }
  );
  const topics = (Array.isArray(raw.topics) ? (raw.topics as Array<Record<string, unknown>>) : []).map((t) => ({
    id: Number(t.id),
    title: String(t.title || ''),
    slug: String(t.slug || 'topic'),
    posts_count: Number(t.posts_count || 1),
    reply_count: Number(t.reply_count || 0),
    views: typeof t.views === 'number' ? t.views : undefined,
    like_count: typeof t.like_count === 'number' ? t.like_count : undefined,
    category_id: Number(t.category_id || 0),
    tags: normalizeTags(t.tags),
    created_at: String(t.created_at || ''),
    last_posted_at: typeof t.last_posted_at === 'string' ? t.last_posted_at : undefined,
    closed: Boolean(t.closed),
    archived: Boolean(t.archived),
  }));

  const posts = (Array.isArray(raw.posts) ? (raw.posts as Array<Record<string, unknown>>) : []).map((p) => ({
    id: Number(p.id),
    username: String(p.username || ''),
    avatar_template: String(p.avatar_template || ''),
    created_at: String(p.created_at || ''),
    like_count: Number(p.like_count || 0),
    blurb: String(p.blurb || ''),
    post_number: Number(p.post_number || 1),
    topic_id: Number(p.topic_id || 0),
  }));

  const users = (Array.isArray(raw.users) ? (raw.users as Array<Record<string, unknown>>) : []).map((u) => ({
    id: Number(u.id || 0),
    username: String(u.username || ''),
    name: typeof u.name === 'string' ? u.name : undefined,
    avatar_template: String(u.avatar_template || ''),
    trust_level: typeof u.trust_level === 'number' ? u.trust_level : undefined,
  }));

  const categories = (
    Array.isArray(raw.categories) ? (raw.categories as Array<Record<string, unknown>>) : []
  ).map((c) => ({
    id: Number(c.id),
    name: String(c.name || ''),
    slug: String(c.slug || ''),
    color: String(c.color || '0071e3'),
    text_color: String(c.text_color || 'ffffff'),
    parent_category_id: typeof c.parent_category_id === 'number' ? c.parent_category_id : null,
    description_text: String(c.description_text || ''),
    topic_count: Number(c.topic_count || 0),
    read_restricted: Boolean(c.read_restricted),
  }));

  return {
    topics,
    posts,
    users,
    categories,
    tags: normalizeTags(raw.tags),
  };
}

export async function fetchUserProfile(username: string): Promise<LdUserProfile> {
  const key = `user:${username.toLowerCase()}`;
  const hit = cacheGet<LdUserProfile>(key);
  if (hit) return hit;

  const [uRes, sRes] = await Promise.all([
    fetchJson<{ user?: Record<string, unknown> }>(`/u/${encodeURIComponent(username)}.json`),
    fetchJson<{ user_summary?: Record<string, unknown> }>(`/u/${encodeURIComponent(username)}/summary.json`).catch(
      () => ({ user_summary: undefined })
    ),
  ]);

  const u = uRes.user || {};
  const s = sRes.user_summary;
  const profile: LdUserProfile = {
    id: Number(u.id || 0),
    username: String(u.username || username),
    name: typeof u.name === 'string' ? u.name : undefined,
    avatar_template: String(u.avatar_template || ''),
    trust_level: Number(u.trust_level ?? 0),
    admin: Boolean(u.admin),
    moderator: Boolean(u.moderator),
    title: typeof u.title === 'string' ? u.title : null,
    bio_cooked: typeof u.bio_cooked === 'string' ? u.bio_cooked : undefined,
    bio_raw: typeof u.bio_raw === 'string' ? u.bio_raw : undefined,
    location: typeof u.location === 'string' ? u.location : undefined,
    website_name: typeof u.website_name === 'string' ? u.website_name : undefined,
    website: typeof u.website === 'string' ? u.website : undefined,
    created_at: typeof u.created_at === 'string' ? u.created_at : undefined,
    last_seen_at: typeof u.last_seen_at === 'string' ? u.last_seen_at : undefined,
    badge_count: typeof u.badge_count === 'number' ? u.badge_count : undefined,
    profile_view_count: typeof u.profile_view_count === 'number' ? u.profile_view_count : undefined,
    gamification_score: typeof u.gamification_score === 'number' ? u.gamification_score : undefined,
    summary: s
      ? {
          likes_given: Number(s.likes_given || 0),
          likes_received: Number(s.likes_received || 0),
          days_visited: Number(s.days_visited || 0),
          posts_read_count: Number(s.posts_read_count || 0),
          topics_entered: Number(s.topics_entered || 0),
          topic_count: Number(s.topic_count || 0),
          post_count: Number(s.post_count || 0),
          time_read: Number(s.time_read || 0),
        }
      : undefined,
  };
  cacheSet(key, profile, 60_000);
  return profile;
}

export async function fetchUserActions(
  username: string,
  filter: 4 | 5
): Promise<LdUserActionItem[]> {
  const res = await fetchJson<{ user_actions?: Array<Record<string, unknown>> }>(
    `/user_actions.json?username=${encodeURIComponent(username)}&filter=${filter}&offset=0`
  );
  return (res.user_actions || []).map((a) => ({
    action_type: Number(a.action_type || filter),
    created_at: String(a.created_at || ''),
    excerpt: String(a.excerpt || ''),
    post_number: Number(a.post_number || 1),
    topic_id: Number(a.topic_id || 0),
    slug: String(a.slug || 'topic'),
    title: String(a.title || ''),
    category_id: Number(a.category_id || 0),
    username: String(a.username || username),
    avatar_template: String(a.avatar_template || ''),
  }));
}

export async function searchTags(
  query: string,
  opts?: { categoryId?: number | null; limit?: number; selectedTags?: string[]; signal?: AbortSignal }
): Promise<LdTagSuggestion[]> {
  const params = new URLSearchParams();
  params.set('q', query.trim());
  params.set('limit', String(Math.min(8, opts?.limit ?? 8)));
  if (opts?.categoryId && opts.categoryId > 0) {
    params.set('categoryId', String(opts.categoryId));
  }
  if (opts?.selectedTags && opts.selectedTags.length > 0) {
    for (const t of opts.selectedTags) {
      params.append('selected_tags[]', t);
    }
  }
  const res = await fetchJson<{ results?: Array<Record<string, unknown>> }>(
    `/tags/filter/search.json?${params.toString()}`,
    { signal: opts?.signal }
  );
  return (res.results || [])
    .map((r) => {
      const targetTag = r.target_tag as Record<string, unknown> | null | undefined;
      const name = String(r.name || r.text || '').trim();
      const slug = String(r.slug || name).trim();
      return {
        id: typeof r.id === 'number' ? r.id : undefined,
        name,
        slug,
        count: Number(r.count || 0),
        targetTagName: targetTag && typeof targetTag.name === 'string' ? targetTag.name : undefined,
      };
    })
    .filter((t) => Boolean(t.name));
}
