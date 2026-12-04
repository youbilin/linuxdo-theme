/* ==========================================================================
   Shared Community Pages API
   Covers live LINUX DO community endpoints verified against production:
     - /apps         → /mini-app-api/apps.json
     - /leaderboard  → /leaderboard/1.json
     - /badges       → /badges.json
     - /tags         → /tags.json
     - /g (/groups)  → /groups.json
     - /about        → /about.json
   ========================================================================== */

import type {
  LdAboutResponse,
  LdBadgesResponse,
  LdGroupItem,
  LdLeaderboardResponse,
  LdLeaderboardUser,
  LdMiniApp,
  LdMiniAppsResponse,
  LdTagDirectoryItem,
  LdTopPeriod,
} from '../types/discourse';
import { cachedFetch, cacheGet, cacheSet } from './cache';
import { requestJson } from './http';

export type MiniAppSort = 'latest' | 'hot' | 'rating';

/** Cache-aware helper that still hits memory cache even when callers pass an AbortSignal. */
async function cachedWithSignal<T>(
  key: string,
  ttlMs: number,
  signal: AbortSignal | undefined,
  loader: () => Promise<T>
): Promise<T> {
  const hit = cacheGet<T>(key);
  if (hit !== null) return hit;
  if (!signal) return cachedFetch(key, ttlMs, loader);
  const value = await loader();
  cacheSet(key, value, ttlMs);
  return value;
}

export async function fetchMiniApps(opts: {
  sort?: MiniAppSort;
  q?: string;
  page?: number;
  favorite?: boolean;
  tag?: string;
  signal?: AbortSignal;
} = {}): Promise<LdMiniAppsResponse> {
  const params = new URLSearchParams({
    sort: opts.sort || 'latest',
    q: (opts.q || '').trim(),
    page: String(opts.page || 0),
    favorite: String(Boolean(opts.favorite)),
    tag: (opts.tag || '').trim(),
    untagged: 'false',
  });
  const url = `/mini-app-api/apps.json?${params.toString()}`;
  const run = async (): Promise<LdMiniAppsResponse> => {
    const raw = await requestJson<Record<string, unknown>>(url, { signal: opts.signal });
    const list = Array.isArray(raw.apps) ? (raw.apps as Array<Record<string, unknown>>) : [];
    const apps: LdMiniApp[] = list.map((a) => ({
      app_id: String(a.app_id || ''),
      name: String(a.name || ''),
      description: String(a.description || ''),
      tags: Array.isArray(a.tags) ? a.tags.map(String).filter(Boolean) : [],
      icon_url: typeof a.icon_url === 'string' ? a.icon_url : null,
      version: String(a.version || ''),
      published_at: typeof a.published_at === 'string' ? a.published_at : undefined,
      rating_average: typeof a.rating_average === 'number' ? a.rating_average : null,
      rating_count: Number(a.rating_count || 0),
      usage_count: Number(a.usage_count || 0),
      recent_usage_count: Number(a.recent_usage_count || 0),
      tip_status: typeof a.tip_status === 'string' ? a.tip_status : undefined,
      is_favorited: Boolean(a.is_favorited),
      author:
        a.author && typeof a.author === 'object'
          ? {
              id: Number((a.author as Record<string, unknown>).id || 0),
              username: String((a.author as Record<string, unknown>).username || ''),
              name:
                typeof (a.author as Record<string, unknown>).name === 'string'
                  ? String((a.author as Record<string, unknown>).name)
                  : undefined,
              avatar_template:
                typeof (a.author as Record<string, unknown>).avatar_template === 'string'
                  ? String((a.author as Record<string, unknown>).avatar_template)
                  : undefined,
            }
          : null,
    }));
    return {
      apps,
      page: Number(raw.page || 0),
      total: Number(raw.total || apps.length),
      per_page: Number(raw.per_page || 40),
      sort: String(raw.sort || opts.sort || 'latest'),
    };
  };

  return cachedWithSignal(`community:${url}`, 60_000, opts.signal, run);
}

export async function fetchLeaderboard(opts: {
  id?: number;
  period?: LdTopPeriod;
  signal?: AbortSignal;
} = {}): Promise<LdLeaderboardResponse> {
  const id = opts.id || 1;
  const period = opts.period || 'all';
  const url = `/leaderboard/${id}.json?period=${encodeURIComponent(period)}`;
  const run = async (): Promise<LdLeaderboardResponse> => {
    const raw = await requestJson<Record<string, unknown>>(url, { signal: opts.signal });
    const lb = (raw.leaderboard || {}) as Record<string, unknown>;
    const normUser = (u: Record<string, unknown>): LdLeaderboardUser => ({
      id: Number(u.id || 0),
      username: String(u.username || ''),
      name: typeof u.name === 'string' ? u.name : undefined,
      avatar_template: String(u.avatar_template || ''),
      total_score: Number(u.total_score || 0),
      position: Number(u.position || 0),
    });
    const users = Array.isArray(raw.users)
      ? (raw.users as Array<Record<string, unknown>>).map(normUser)
      : [];
    const personalRaw = raw.personal as { position?: number; user?: Record<string, unknown> } | null;
    const personal =
      personalRaw?.user && typeof personalRaw.user === 'object'
        ? {
            position: Number(personalRaw.position || personalRaw.user.position || 0),
            user: normUser(personalRaw.user),
          }
        : null;
    return {
      name: String(lb.name || '社区排行榜'),
      personal,
      users,
    };
  };
  return cachedWithSignal(`community:${url}`, 90_000, opts.signal, run);
}

export async function fetchBadges(signal?: AbortSignal): Promise<LdBadgesResponse> {
  const run = async (): Promise<LdBadgesResponse> => {
    const raw = await requestJson<Record<string, unknown>>('/badges.json', { signal });
    const types = Array.isArray(raw.badge_types)
      ? (raw.badge_types as Array<Record<string, unknown>>).map((t) => ({
          id: Number(t.id),
          name: String(t.name || ''),
        }))
      : [];
    const groupings = Array.isArray(raw.badge_groupings)
      ? (raw.badge_groupings as Array<Record<string, unknown>>)
          .map((g) => ({
            id: Number(g.id),
            name: String(g.name || ''),
            position: Number(g.position || 0),
          }))
          .sort((a, b) => a.position - b.position)
      : [];
    const badges = Array.isArray(raw.badges)
      ? (raw.badges as Array<Record<string, unknown>>)
          .filter((b) => b.enabled !== false && b.listable !== false)
          .map((b) => ({
            id: Number(b.id),
            name: String(b.name || ''),
            description: String(b.description || ''),
            long_description: typeof b.long_description === 'string' ? b.long_description : undefined,
            grant_count: Number(b.grant_count || 0),
            icon: typeof b.icon === 'string' ? b.icon : null,
            image_url: typeof b.image_url === 'string' ? b.image_url : null,
            badge_grouping_id: Number(b.badge_grouping_id || 0),
            badge_type_id: Number(b.badge_type_id || 3),
            has_badge: Boolean(b.has_badge),
            slug: String(b.slug || ''),
          }))
      : [];
    return { types, groupings, badges };
  };
  return cachedWithSignal('community:/badges.json', 5 * 60_000, signal, run);
}

export async function fetchAllTags(signal?: AbortSignal): Promise<LdTagDirectoryItem[]> {
  const run = async (): Promise<LdTagDirectoryItem[]> => {
    const raw = await requestJson<{ tags?: Array<Record<string, unknown>> }>('/tags.json', {
      signal,
    });
    return (raw.tags || [])
      .filter((t) => !t.pm_only)
      .map((t) => ({
        id: typeof t.id === 'number' ? t.id : undefined,
        name: String(t.name || t.text || ''),
        slug: String(t.slug || t.name || t.text || ''),
        count: Number(t.count || 0),
        description: typeof t.description === 'string' ? t.description : null,
      }))
      .filter((t) => t.name)
      .sort((a, b) => b.count - a.count);
  };
  return cachedWithSignal('community:/tags.json', 5 * 60_000, signal, run);
}

export async function fetchGroups(signal?: AbortSignal): Promise<LdGroupItem[]> {
  const run = async (): Promise<LdGroupItem[]> => {
    const raw = await requestJson<{ groups?: Array<Record<string, unknown>> }>('/groups.json', {
      signal,
    });
    return (raw.groups || []).map((g) => ({
      id: Number(g.id),
      name: String(g.name || ''),
      full_name: typeof g.full_name === 'string' ? g.full_name : null,
      title: typeof g.title === 'string' ? g.title : null,
      user_count: Number(g.user_count || 0),
      bio_excerpt: typeof g.bio_excerpt === 'string' ? g.bio_excerpt : null,
      flair_url: typeof g.flair_url === 'string' ? g.flair_url : null,
      public_admission: Boolean(g.public_admission),
      is_group_user: Boolean(g.is_group_user),
    }));
  };
  return cachedWithSignal('community:/groups.json', 3 * 60_000, signal, run);
}

export async function fetchAboutInfo(signal?: AbortSignal): Promise<LdAboutResponse> {
  const run = async (): Promise<LdAboutResponse> => {
    const raw = await requestJson<{
      about?: Record<string, unknown>;
      users?: Array<Record<string, unknown>>;
    }>('/about.json', { signal });
    const about = raw.about || {};
    const statsRaw = (about.stats || {}) as Record<string, unknown>;
    const stats: Record<string, number> = {};
    for (const [k, v] of Object.entries(statsRaw)) {
      if (typeof v === 'number') stats[k] = v;
    }
    const staff = (raw.users || []).map((u) => ({
      id: Number(u.id || 0),
      username: String(u.username || ''),
      name: typeof u.name === 'string' ? u.name : undefined,
      avatar_template: String(u.avatar_template || ''),
      title: typeof u.title === 'string' ? u.title : null,
    }));
    return {
      title: String(about.title || 'LINUX DO'),
      description: String(about.description || ''),
      stats,
      staff,
    };
  };
  return cachedWithSignal('community:/about.json', 5 * 60_000, signal, run);
}
