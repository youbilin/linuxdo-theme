import type {
  LdBookmarkItem,
  LdCategory,
  LdCurrentUser,
  LdFeedKind,
  LdPostItem,
  LdTopicDetail,
  LdTopicListItem,
  LdTopPeriod,
} from '../types/discourse';
import { normalizeTags } from '../utils/format';
import {
  normalizeAcceptedAnswers,
  normalizePost as normalizePostWithCaps,
  normalizeTopicList,
} from './discourse-normalizers';
import {
  cacheGet,
  cacheGetStale,
  cacheSet,
  configureCacheMode,
  invalidateCache,
} from './cache';
import { withDedupe } from '../utils/async';
import {
  DiscourseApiError,
  getCsrfToken,
  isAbortError,
  isRateLimitOrChallengeError,
  requestJson,
} from './http';
import {
  consumePreloadedTopicList,
  readPreloaded,
  readPreloadedSite,
} from './preloaded';
import { getSiteCapabilities, invalidateSiteCapabilities } from './site-capabilities';
import {
  apiAcceptSolution,
  apiCreateBookmark,
  apiCreateBoost,
  apiCreateReply,
  apiCreateTopic,
  apiDeleteBookmark,
  apiDeleteBoost,
  apiDeleteServerDraft,
  apiEditPost,
  apiFetchServerDraft,
  apiSaveServerDraft,
  apiSendTimings,
  apiSendTimingsDetailed,
  apiSendTimingsMap,
  apiSendTimingsMapDetailed,
  apiToggleReaction,
  apiUnacceptSolution,
  apiUploadImage,
  fetchTopicSummary,
  type LdCreateReplyResult,
  type LdPostReactionPatch,
  type LdTopicSummaryResult,
  type TimingsSyncResult,
} from './discourse-posts-api';
import {
  apiMarkNotificationsRead,
  fetchNotifications,
  fetchPrivateMessages,
  fetchSearch,
  fetchUserActions,
  fetchUserProfile,
  searchTags,
} from './discourse-users-api';

// Public re-exports keep existing theme imports working while allowing full
// ES-module tree-shaking per theme.
export {
  configureCacheMode,
  invalidateCache,
  DiscourseApiError,
  getCsrfToken,
  isAbortError,
  isRateLimitOrChallengeError,
  getSiteCapabilities,
  invalidateSiteCapabilities,
  apiToggleReaction,
  apiCreateBoost,
  apiDeleteBoost,
  apiCreateBookmark,
  apiDeleteBookmark,
  apiAcceptSolution,
  apiUnacceptSolution,
  apiCreateReply,
  apiCreateTopic,
  apiEditPost,
  apiUploadImage,
  apiSendTimings,
  apiSendTimingsDetailed,
  apiSendTimingsMap,
  apiSendTimingsMapDetailed,
  fetchTopicSummary,
  apiFetchServerDraft,
  apiSaveServerDraft,
  apiDeleteServerDraft,
  apiMarkNotificationsRead,
  fetchNotifications,
  fetchPrivateMessages,
  fetchSearch,
  fetchUserActions,
  fetchUserProfile,
  searchTags,
};
export type { LdCreateReplyResult, LdPostReactionPatch, LdTopicSummaryResult };

const dedupe = withDedupe;
const CAT_PERSIST_KEY = 'ld_site_categories_swr_v1';
const CAT_PERSIST_MAX_AGE_MS = 12 * 60 * 60_000;

function fetchJson<T>(
  url: string,
  opts?: { signal?: AbortSignal; surfaceChallenge?: boolean }
): Promise<T> {
  return requestJson<T>(url, {
    signal: opts?.signal,
    surfaceChallenge: opts?.surfaceChallenge,
  });
}

function normalizePost(p: Record<string, unknown>): LdPostItem {
  return normalizePostWithCaps(p, getSiteCapabilities());
}

// ── Session & Categories (with Preloaded + localStorage SWR persistence) ─────
let sessionCache: { user: LdCurrentUser | null; at: number } | null = null;

export function invalidateSessionCache(): void {
  sessionCache = null;
}

export async function fetchCurrentSession(opts?: {
  force?: boolean;
  ttlMs?: number;
  /** Background unread polling must not raise the Cloudflare dialog. */
  surfaceChallenge?: boolean;
}): Promise<LdCurrentUser | null> {
  const ttl = opts?.ttlMs ?? 5_000;
  if (!opts?.force && sessionCache && Date.now() - sessionCache.at < ttl) {
    return sessionCache.user;
  }
  try {
    const res = await fetchJson<{ current_user?: Record<string, unknown> }>('/session/current.json', {
      surfaceChallenge: opts?.surfaceChallenge,
    });
    const u = res.current_user;
    if (!u || !u.id) {
      sessionCache = { user: null, at: Date.now() };
      return null;
    }
    const user: LdCurrentUser = {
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
      new_personal_messages_notifications_count: Number(
        u.new_personal_messages_notifications_count || 0
      ),
      can_create_topic: u.can_create_topic !== false,
      can_chat: Boolean(u.can_chat),
    };
    sessionCache = { user, at: Date.now() };
    return user;
  } catch {
    return null;
  }
}

function normalizeCategories(raw: Array<Record<string, unknown>>): LdCategory[] {
  return raw.map((c) => ({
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
}

function getCustomBackend(): {
  get<T>(key: string, fallback: T): T;
  set<T>(key: string, value: T): void;
} | null {
  const b = (globalThis as Record<string, unknown>).__LD_STORAGE_BACKEND__;
  return b && typeof b === 'object' ? (b as { get<T>(k: string, f: T): T; set<T>(k: string, v: T): void }) : null;
}

function persistCategoriesSwr(cats: LdCategory[]): void {
  try {
    if (cats.length === 0) return;
    const backend = getCustomBackend();
    if (backend) {
      backend.set(CAT_PERSIST_KEY, { ts: Date.now(), cats });
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CAT_PERSIST_KEY, JSON.stringify({ ts: Date.now(), cats }));
    }
  } catch {
    /* ignore storage quota errors */
  }
}

function readPersistedCategoriesSwr(): LdCategory[] {
  try {
    const backend = getCustomBackend();
    if (backend) {
      const parsed = backend.get<{ ts?: number; cats?: LdCategory[] } | null>(CAT_PERSIST_KEY, null);
      if (!parsed?.ts || Date.now() - parsed.ts > CAT_PERSIST_MAX_AGE_MS) return [];
      return Array.isArray(parsed.cats) ? parsed.cats : [];
    }
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CAT_PERSIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { ts?: number; cats?: LdCategory[] };
    if (!parsed?.ts || Date.now() - parsed.ts > CAT_PERSIST_MAX_AGE_MS) return [];
    return Array.isArray(parsed.cats) ? parsed.cats : [];
  } catch {
    return [];
  }
}

/**
 * Reads categories synchronously from `#data-preloaded` (or 12h localStorage SWR
 * fallback on cold non-root entry routes), avoiding an initial `/site.json` wait.
 */
export function readPreloadedCategories(): LdCategory[] {
  const key = 'site:categories';
  const hit = cacheGet<LdCategory[]>(key);
  if (hit) return hit;
  const site = readPreloadedSite();
  const rawCats = Array.isArray(site?.categories)
    ? (site.categories as Array<Record<string, unknown>>)
    : [];
  if (rawCats.length > 0) {
    const cats = normalizeCategories(rawCats);
    cacheSet(key, cats, 5 * 60_000);
    persistCategoriesSwr(cats);
    return cats;
  }
  return readPersistedCategoriesSwr();
}

export async function fetchSiteCategories(force = false): Promise<LdCategory[]> {
  const key = 'site:categories';
  if (!force) {
    const hit = cacheGet<LdCategory[]>(key);
    if (hit) return hit;
    const site = readPreloadedSite();
    const rawCats = Array.isArray(site?.categories)
      ? (site.categories as Array<Record<string, unknown>>)
      : [];
    if (rawCats.length > 0) {
      const cats = normalizeCategories(rawCats);
      cacheSet(key, cats, 5 * 60_000);
      persistCategoriesSwr(cats);
      return cats;
    }
  }
  return dedupe(key, async () => {
    const res = await fetchJson<{ categories?: Array<Record<string, unknown>> }>('/site.json');
    const cats = normalizeCategories(res.categories || []);
    cacheSet(key, cats, 5 * 60_000);
    persistCategoriesSwr(cats);
    return cats;
  });
}

// ── Topic Feeds & Bookmarks ──────────────────────────────────────────────────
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
    return opts.moreUrl.includes('.json')
      ? opts.moreUrl
      : opts.moreUrl.replace(/(\?|$)/, '.json$1');
  }
  const page = opts.page || 0;
  const pageParam = page > 0 ? `page=${page}` : '';
  if (kind === 'new') return pageParam ? `/new.json?${pageParam}` : '/new.json';
  if (kind === 'unread') return pageParam ? `/unread.json?${pageParam}` : '/unread.json';
  if (kind === 'unseen') return pageParam ? `/unseen.json?${pageParam}` : '/unseen.json';
  if (kind === 'hot') return pageParam ? `/hot.json?${pageParam}` : '/hot.json';
  if (kind === 'posted') return pageParam ? `/posted.json?${pageParam}` : '/posted.json';
  if (kind === 'read') return pageParam ? `/read.json?${pageParam}` : '/read.json';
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

let preloadedFeedConsumed = false;

function matchesPreloadedFilter(
  filter: string,
  kind: LdFeedKind,
  opts: { categoryId?: number | null; tagSlug?: string; topPeriod?: LdTopPeriod }
): boolean {
  const f = filter.toLowerCase().trim();
  if (kind === 'latest') return f === 'latest' || f === '';
  if (kind === 'new') return f === 'new';
  if (kind === 'unread') return f === 'unread';
  if (kind === 'unseen') return f === 'unseen';
  if (kind === 'hot') return f === 'hot';
  if (kind === 'posted') return f === 'posted';
  if (kind === 'read') return f === 'read';
  if (kind === 'top') {
    const period = (opts.topPeriod || 'daily').toLowerCase();
    return f === 'top' || f === `top/${period}` || f.startsWith(`top/${period}`);
  }
  if (kind === 'category' && opts.categoryId) {
    return f.includes(`/${opts.categoryId}/`) || f.endsWith(`/${opts.categoryId}`);
  }
  if (kind === 'tag' && opts.tagSlug) {
    return f.includes(opts.tagSlug.toLowerCase());
  }
  return false;
}

export function peekFeedCache(
  kind: LdFeedKind,
  opts: {
    categoryId?: number | null;
    categorySlug?: string;
    tagSlug?: string;
    topPeriod?: LdTopPeriod;
    cacheKey?: string;
  } = {}
): { value: FeedPageResult; fresh: boolean; source: 'preloaded' | 'cache' } | null {
  if (kind === 'bookmarks' || kind === 'search') return null;
  const apiUrl = buildTopicListApiUrl(kind, opts);
  const key = `feed:${opts.cacheKey || apiUrl}`;
  const cached = cacheGetStale<FeedPageResult>(key);
  if (cached) return { ...cached, source: 'cache' };

  if (!preloadedFeedConsumed) {
    const pre = readPreloaded().topicList;
    const inner = (pre?.topic_list || {}) as Record<string, unknown>;
    const rawTopics = Array.isArray(inner.topics) ? inner.topics : [];
    const filter = typeof inner.filter === 'string' ? inner.filter : '';
    if (rawTopics.length > 0 && matchesPreloadedFilter(filter, kind, opts)) {
      preloadedFeedConsumed = true;
      const consumed = consumePreloadedTopicList() || pre;
      const parsed = normalizeTopicList(consumed as Record<string, unknown>);
      cacheSet(key, parsed);
      return { value: parsed, fresh: true, source: 'preloaded' };
    }
  }
  return null;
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
  const url =
    page > 0
      ? `/u/${encodeURIComponent(username)}/bookmarks.json?page=${page}`
      : `/u/${encodeURIComponent(username)}/bookmarks.json`;
  const raw = await fetchJson<{ user_bookmark_list?: { bookmarks?: Array<Record<string, unknown>> } }>(
    url
  );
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

// ── Topic Detail & Stream Windowing ──────────────────────────────────────────
export async function fetchTopicDetail(
  topicId: number,
  opts?: { postNumber?: number; force?: boolean; signal?: AbortSignal; surfaceChallenge?: boolean }
): Promise<LdTopicDetail> {
  const postNum = opts?.postNumber && opts.postNumber > 1 ? opts.postNumber : undefined;
  const key = `topic:${topicId}:${postNum || 1}`;
  if (!opts?.force) {
    const hit = cacheGet<LdTopicDetail>(key);
    if (hit) return hit;
  }
  const run = async (): Promise<LdTopicDetail> => {
    const url = postNum ? `/t/${topicId}/${postNum}.json` : `/t/${topicId}.json`;
    const raw = await fetchJson<Record<string, unknown>>(url, {
      signal: opts?.signal,
      surfaceChallenge: opts?.surfaceChallenge,
    });
    const ps = (raw.post_stream || {}) as Record<string, unknown>;
    const stream = Array.isArray(ps.stream) ? (ps.stream as number[]) : [];
    const rawPosts = Array.isArray(ps.posts) ? (ps.posts as Array<Record<string, unknown>>) : [];
    const details = (raw.details || {}) as Record<string, unknown>;

    const posts = rawPosts.map(normalizePost);
    const acceptedAnswers = normalizeAcceptedAnswers(raw, posts);
    if (acceptedAnswers.length > 0) {
      const solvedFloors = new Set(acceptedAnswers.map((a) => a.post_number));
      for (const p of posts) {
        if (solvedFloors.has(p.post_number)) p.accepted_answer = true;
      }
    }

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
      has_summary: Boolean(raw.has_summary || raw.summarizable),
      summarizable: Boolean(raw.summarizable),
      has_accepted_answer: Boolean(raw.has_accepted_answer || acceptedAnswers.length > 0),
      accepted_answers: acceptedAnswers,
      stream,
      posts,
      can_create_post: details.can_create_post !== false && raw.can_create_post !== false,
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

  if (!opts?.force && !opts?.signal) {
    return dedupe(key, run);
  }
  return run();
}

export function prefetchTopic(topicId: number, postNumber?: number): void {
  const postNum = postNumber && postNumber > 1 ? postNumber : undefined;
  const key = `topic:${topicId}:${postNum || 1}`;
  if (cacheGet(key)) return;
  void fetchTopicDetail(topicId, { postNumber: postNum, surfaceChallenge: false }).catch(() => {});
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
