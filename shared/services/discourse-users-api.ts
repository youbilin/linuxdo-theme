/* ==========================================================================
   Discourse Users, Notifications, Private Messages, Search & Tag Autocomplete
   ========================================================================== */

import type {
  LdNotificationItem,
  LdSearchResult,
  LdTagSuggestion,
  LdTopicListItem,
  LdUserActionItem,
  LdUserProfile,
} from '../types/discourse';
import { normalizeTags } from '../utils/format';
import { cacheGet, cacheSet, invalidateCache } from './cache';
import { normalizeTopicList } from './discourse-normalizers';
import { HttpError, requestJson, requestMutation } from './http';

function fetchJson<T>(url: string, opts?: { signal?: AbortSignal }): Promise<T> {
  return requestJson<T>(url, { signal: opts?.signal });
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
  const params = new URLSearchParams();
  if (notificationId && Number.isFinite(notificationId) && notificationId > 0) {
    params.set('id', String(Math.floor(notificationId)));
  }
  const body = params.toString() ? params : undefined;
  try {
    await requestMutation('/notifications/mark-read', 'PUT', body);
  } catch (err) {
    if (err instanceof HttpError && (err.status === 404 || err.status === 405)) {
      await requestMutation('/notifications/mark-read.json', 'PUT', notificationId ? { id: notificationId } : {});
    } else {
      throw err;
    }
  }
  invalidateCache('session:');
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      const ev =
        typeof CustomEvent === 'function'
          ? new CustomEvent('ld:notifications-read', {
              detail: { all: !notificationId, id: notificationId },
            })
          : new Event('ld:notifications-read');
      window.dispatchEvent(ev);
    } catch {
      /* ignore */
    }
  }
}

export async function fetchPrivateMessages(username: string): Promise<LdTopicListItem[]> {
  const raw = await fetchJson<Record<string, unknown>>(
    `/topics/private-messages/${encodeURIComponent(username)}.json`
  );
  return normalizeTopicList(raw).topics;
}

export async function fetchSearch(
  query: string,
  signalOrOpts?: AbortSignal | { page?: number; signal?: AbortSignal }
): Promise<LdSearchResult> {
  const isSignal =
    signalOrOpts &&
    typeof signalOrOpts === 'object' &&
    'aborted' in signalOrOpts;
  const signal = isSignal
    ? (signalOrOpts as AbortSignal)
    : (signalOrOpts as { signal?: AbortSignal } | undefined)?.signal;
  const page = isSignal
    ? 1
    : Math.max(1, Math.floor((signalOrOpts as { page?: number } | undefined)?.page ?? 1));
  const url =
    page > 1
      ? `/search.json?q=${encodeURIComponent(query)}&page=${page}`
      : `/search.json?q=${encodeURIComponent(query)}`;
  const raw = await fetchJson<Record<string, unknown>>(url, { signal });
  const grouped = raw.grouped_search_result as Record<string, unknown> | undefined;
  const hasMore = Boolean(grouped?.more_full_page_results);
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
    hasMore,
  };
}

export async function fetchUserProfile(username: string): Promise<LdUserProfile> {
  const key = `user:${username.toLowerCase()}`;
  const hit = cacheGet<LdUserProfile>(key);
  if (hit) return hit;

  const [uRes, sRes] = await Promise.all([
    fetchJson<{ user?: Record<string, unknown> }>(`/u/${encodeURIComponent(username)}.json`),
    fetchJson<{ user_summary?: Record<string, unknown> }>(
      `/u/${encodeURIComponent(username)}/summary.json`
    ).catch(() => ({ user_summary: undefined })),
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
