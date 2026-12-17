import type { LdCommunityPage, LdFeedKind, LdTopPeriod, ThemeMode } from '../types/discourse';

export const EXCLUDED_PREFIXES = [
  '/login',
  '/signup',
  '/session/',
  '/auth/',
  '/admin',
  '/my/preferences',
  '/safe-mode',
  '/invites',
  '/password-reset',
  '/email/',
  '/cdn-cgi/',
] as const;

/** Paths that need a real page and must NEVER have any theme chrome injected. */
export function isExcludedPath(pathname: string): boolean {
  if (EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))) return true;
  if (/^\/u\/[^/]+\/(preferences|admin)/i.test(pathname)) return true;
  return false;
}

function cleanPathname(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '');
  return clean || '/';
}

/**
 * Strict allowlist of routes the themed SPA shell actually implements.
 *
 * Any valid Discourse page NOT matched here (e.g. `/apps/<uuid>` mini-app
 * sandbox, `/boards`, `/upcoming-events`, `/pub/resources`, `/u/<user>/apps`,
 * `/u/<user>/activity/drafts`, `/review`, `/challenge`, `/tos`, `/privacy`)
 * passes straight through to native Discourse intact instead of being hijacked
 * into `/latest`.
 */
export function isSupportedThemeRoute(pathname: string): boolean {
  if (isExcludedPath(pathname)) return false;
  const p = cleanPathname(pathname);

  if (
    p === '/' ||
    p === '/latest' ||
    p === '/new' ||
    p === '/unread' ||
    p === '/unseen' ||
    p === '/hot' ||
    p === '/posted' ||
    p === '/read' ||
    p === '/top' ||
    /^\/top\/(daily|weekly|monthly|quarterly|yearly|all)$/i.test(p)
  ) {
    return true;
  }

  // Categories, tags, topics, search, chat
  if (/^\/c\/.+\/\d+$/i.test(p) || /^\/c\/[^/]+(?:\/[^/]+)?\/\d+\/l\//i.test(p)) return true;
  if (/^\/tag\/[^/?#]+(?:\/\d+)?$/i.test(p) || /^\/tags\/intersection\/[^/?#]+/i.test(p)) return true;
  if (/^\/t\/(?:[^/]+\/)?\d+(?:\/\d+)?$/i.test(p)) return true;
  if (p === '/search') return true;
  if (p === '/chat' || /^\/chat\/c\/(?:[^/]+\/)?\d+$/i.test(p)) return true;

  // Handled community pages (exact index views; deep sub-routes like `/apps/<uuid>`
  // or `/badges/<id>/<slug>` pass through natively so plugins keep full fidelity)
  if (
    p === '/apps' ||
    p === '/leaderboard' ||
    /^\/leaderboard\/\d+$/i.test(p) ||
    p === '/badges' ||
    p === '/tags' ||
    p === '/categories' ||
    p === '/g' ||
    p === '/groups' ||
    p === '/about'
  ) {
    return true;
  }

  // Handled user / personal routes
  if (
    p === '/my/notifications' ||
    p === '/my/messages' ||
    p === '/my/activity/bookmarks' ||
    /^\/u\/[^/]+$/i.test(p) ||
    /^\/u\/[^/]+\/(notifications|messages)$/i.test(p) ||
    /^\/u\/[^/]+\/activity\/bookmarks$/i.test(p)
  ) {
    return true;
  }

  return false;
}

/**
 * Userscript `@exclude` patterns derived from the same rule set, so the build
 * config and the runtime guard can never drift apart.
 */
export function buildUserscriptExclude(
  origins: string[] = ['https://linux.do', 'https://www.linux.do']
): string[] {
  const patterns: string[] = [];
  for (const origin of origins) {
    const base = origin.replace(/\/+$/, '');
    for (const prefix of EXCLUDED_PREFIXES) {
      patterns.push(`${base}${prefix}*`);
    }
    patterns.push(`${base}/u/*/preferences*`);
    patterns.push(`${base}/u/*/admin*`);
    patterns.push(`${base}/g/*/requests*`);
  }
  return patterns;
}

export interface ParsedLdRoute {
  feedKind: LdFeedKind;
  communityPage: LdCommunityPage | null;
  categoryId: number | null;
  categorySlug?: string;
  tagSlug?: string;
  topPeriod: LdTopPeriod;
  searchQuery?: string;
  topicId: number | null;
  topicPostNumber?: number;
  profileUsername: string | null;
  inboxOpen: boolean;
  inboxTab: 'all' | 'replies' | 'messages';
  chatOpen: boolean;
  chatChannelId?: number | null;
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function parseCurrentRoute(pathnameInput?: string, searchInput?: string): ParsedLdRoute {
  const path = cleanPathname(pathnameInput ?? location.pathname);
  const params = new URLSearchParams(searchInput ?? location.search);

  const base: ParsedLdRoute = {
    feedKind: 'latest',
    communityPage: null,
    categoryId: null,
    topPeriod: 'daily',
    topicId: null,
    profileUsername: null,
    inboxOpen: false,
    inboxTab: 'all',
    chatOpen: false,
    chatChannelId: null,
  };

  // Dedicated themed community pages
  if (path === '/apps') {
    base.communityPage = 'apps';
    return base;
  }
  if (path === '/leaderboard' || /^\/leaderboard\/\d+$/i.test(path)) {
    base.communityPage = 'leaderboard';
    return base;
  }
  if (path === '/badges') {
    base.communityPage = 'badges';
    return base;
  }
  if (path === '/tags') {
    base.communityPage = 'tags';
    return base;
  }
  if (path === '/categories') {
    base.communityPage = 'categories';
    return base;
  }
  if (path === '/g' || path === '/groups') {
    base.communityPage = 'groups';
    return base;
  }
  if (path === '/about') {
    base.communityPage = 'about';
    return base;
  }

  // Chat route: /chat or /chat/c/{slug}/{channelId}
  if (path === '/chat' || path.startsWith('/chat/')) {
    base.chatOpen = true;
    const chMatch = /^\/chat\/c\/(?:[^/]+\/)?(\d+)/i.exec(path);
    if (chMatch) base.chatChannelId = parseInt(chMatch[1], 10);
    return base;
  }

  // Topic route: /t/{slug}/{id} or /t/{slug}/{id}/{postNumber} or /t/{id}
  const tMatch = /^\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i.exec(path);
  if (tMatch) {
    base.topicId = parseInt(tMatch[1], 10);
    if (tMatch[2]) base.topicPostNumber = parseInt(tMatch[2], 10);
    return base;
  }

  // Category route: /c/{slug}/{id} or /c/{parent}/{slug}/{id}
  const cMatch = /^\/c\/(.+?)\/(\d+)(?:\/|$)/i.exec(path);
  if (cMatch) {
    base.feedKind = 'category';
    base.categorySlug = cMatch[1];
    base.categoryId = parseInt(cMatch[2], 10);
    return base;
  }

  // Tag route: /tag/{slug}, /tag/{slug}/{id}, or /tags/intersection/{a}/{b}
  const tagMatch = /^\/tag\/([^/?#]+)/i.exec(path);
  if (tagMatch) {
    base.feedKind = 'tag';
    base.tagSlug = decodeURIComponent(tagMatch[1]);
    return base;
  }
  const tagIntersection = /^\/tags\/intersection\/([^/?#]+)/i.exec(path);
  if (tagIntersection) {
    base.feedKind = 'tag';
    base.tagSlug = decodeURIComponent(tagIntersection[1]);
    return base;
  }

  // User profile or notifications/bookmarks/messages
  const uMatch = /^\/u\/([^/?#]+)(?:\/([^/?#]+))?/i.exec(path);
  if (uMatch) {
    const uname = decodeURIComponent(uMatch[1]);
    const sub = (uMatch[2] || '').toLowerCase();
    if (sub === 'notifications') {
      base.inboxOpen = true;
      base.inboxTab = 'all';
    } else if (sub === 'messages') {
      base.inboxOpen = true;
      base.inboxTab = 'messages';
    } else if (sub === 'activity' && path.includes('/bookmarks')) {
      base.feedKind = 'bookmarks';
    } else {
      base.profileUsername = uname;
    }
    return base;
  }

  if (path.startsWith('/my/notifications')) {
    base.inboxOpen = true;
    base.inboxTab = 'all';
    return base;
  }
  if (path.startsWith('/my/messages')) {
    base.inboxOpen = true;
    base.inboxTab = 'messages';
    return base;
  }
  if (path.startsWith('/my/activity/bookmarks')) {
    base.feedKind = 'bookmarks';
    return base;
  }

  if (path === '/new') {
    base.feedKind = 'new';
    return base;
  }
  if (path === '/unread') {
    base.feedKind = 'unread';
    return base;
  }
  if (path === '/unseen') {
    base.feedKind = 'unseen';
    return base;
  }
  if (path === '/hot') {
    base.feedKind = 'hot';
    return base;
  }
  if (path === '/posted') {
    base.feedKind = 'posted';
    return base;
  }
  if (path === '/read') {
    base.feedKind = 'read';
    return base;
  }
  if (path === '/top' || path.startsWith('/top/')) {
    base.feedKind = 'top';
    const periodParam = (params.get('period') || path.split('/')[2] || 'daily').toLowerCase();
    if (
      periodParam === 'daily' ||
      periodParam === 'weekly' ||
      periodParam === 'monthly' ||
      periodParam === 'quarterly' ||
      periodParam === 'yearly' ||
      periodParam === 'all'
    ) {
      base.topPeriod = periodParam;
    }
    return base;
  }
  if (path === '/search') {
    base.feedKind = 'latest';
    base.searchQuery = params.get('q') || '';
    return base;
  }

  return base;
}

export function buildCommunityPageUrl(page: LdCommunityPage): string {
  if (page === 'groups') return '/g';
  return `/${page}`;
}

export function buildFeedRouteUrl(
  feedKind: LdFeedKind,
  opts?: {
    categoryId?: number | null;
    categorySlug?: string;
    tagSlug?: string;
    topPeriod?: LdTopPeriod;
    searchQuery?: string;
  }
): string {
  if (feedKind === 'latest') return '/latest';
  if (feedKind === 'new') return '/new';
  if (feedKind === 'unread') return '/unread';
  if (feedKind === 'unseen') return '/unseen';
  if (feedKind === 'hot') return '/hot';
  if (feedKind === 'posted') return '/posted';
  if (feedKind === 'read') return '/read';
  if (feedKind === 'top') return `/top?period=${opts?.topPeriod || 'daily'}`;
  if (feedKind === 'bookmarks') return '/my/activity/bookmarks';
  if (feedKind === 'category' && opts?.categoryId) {
    return `/c/${opts.categorySlug || 'category'}/${opts.categoryId}`;
  }
  if (feedKind === 'tag' && opts?.tagSlug) {
    return `/tag/${encodeURIComponent(opts.tagSlug)}`;
  }
  if (feedKind === 'search' && opts?.searchQuery) {
    return `/search?q=${encodeURIComponent(opts.searchQuery)}`;
  }
  return '/';
}

/** Canonical topic URL; Discourse resolves by id even when the slug is stale. */
export function buildTopicUrl(
  slug: string | undefined | null,
  topicId: number,
  postNumber?: number
): string {
  const safeSlug = slug && slug !== 'topic' ? encodeURIComponent(slug) : 'topic';
  const floor = postNumber && postNumber > 1 ? `/${postNumber}` : '';
  return `/t/${safeSlug}/${topicId}${floor}`;
}

/**
 * Updates the browser URL floor silently via `history.replaceState` while reading
 * a topic, so reloading the page (including Cloudflare `本页刷新`) lands on the
 * current floor instead of resetting back to post #1.
 */
export function syncTopicFloorUrl(
  slug: string | undefined | null,
  topicId: number,
  floor?: number
): void {
  if (!topicId || topicId <= 0 || typeof location === 'undefined' || typeof history === 'undefined') return;
  try {
    const match = /^\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i.exec(location.pathname);
    if (!match || Number(match[1]) !== topicId) return;
    const target = buildTopicUrl(slug, topicId, floor && floor > 1 ? Math.floor(floor) : undefined);
    if (location.pathname + location.search !== target) {
      history.replaceState(history.state, '', target);
    }
  } catch {
    /* ignore history restriction */
  }
}

export function buildChatChannelUrl(slug: string | undefined | null, channelId: number): string {
  return slug ? `/chat/c/${encodeURIComponent(slug)}/${channelId}` : `/chat/c/-/${channelId}`;
}

export type SameSiteLinkTarget =
  | { kind: 'topic'; topicId: number; postNumber?: number }
  | { kind: 'user'; username: string }
  | { kind: 'category'; categoryId: number }
  | { kind: 'tag'; tagSlug: string };

/**
 * Resolves a link href to an in-app Discourse topic, user, category, or tag target
 * only when it points to the current origin or the configured `siteOrigin`.
 */
export function parseSameSiteLink(href: string, siteOrigin?: string): SameSiteLinkTarget | null {
  if (!href) return null;
  const isRelative = href.startsWith('/') && !href.startsWith('//');
  if (!isRelative) {
    try {
      const parsed = new URL(href, location.origin);
      const allowedOrigin = siteOrigin ? new URL(siteOrigin).origin : location.origin;
      if (parsed.origin !== location.origin && parsed.origin !== allowedOrigin) return null;
    } catch {
      return null;
    }
  }
  const topicMatch = /^(?:https?:\/\/[^/]+)?\/t\/(?:[^/]+\/)?(\d+)(?:\/(\d+))?/i.exec(href);
  if (topicMatch) {
    return {
      kind: 'topic',
      topicId: parseInt(topicMatch[1], 10),
      postNumber: topicMatch[2] ? parseInt(topicMatch[2], 10) : undefined,
    };
  }
  const userMatch = /^(?:https?:\/\/[^/]+)?\/u\/([^/?#]+)$/i.exec(href);
  if (userMatch) {
    return { kind: 'user', username: decodeURIComponent(userMatch[1]) };
  }
  const catMatch = /^(?:https?:\/\/[^/]+)?\/c\/.+?\/(\d+)(?:\/|$|[?#])/i.exec(href);
  if (catMatch) {
    return { kind: 'category', categoryId: parseInt(catMatch[1], 10) };
  }
  const tagMatch = /^(?:https?:\/\/[^/]+)?\/tag\/([^/?#]+)/i.exec(href);
  if (tagMatch) {
    return { kind: 'tag', tagSlug: decodeURIComponent(tagMatch[1]) };
  }
  return null;
}
