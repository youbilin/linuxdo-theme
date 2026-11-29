import type { LdFeedKind, LdTopPeriod, ThemeMode } from '../types/discourse';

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
] as const;

/** Paths that need a real page (never boot the themed shell). */
export function isExcludedPath(pathname: string): boolean {
  if (EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))) return true;
  if (/^\/u\/[^/]+\/(preferences|admin)/i.test(pathname)) return true;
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

export function parseCurrentRoute(): ParsedLdRoute {
  const path = location.pathname;
  const params = new URLSearchParams(location.search);

  const base: ParsedLdRoute = {
    feedKind: 'latest',
    categoryId: null,
    topPeriod: 'daily',
    topicId: null,
    profileUsername: null,
    inboxOpen: false,
    inboxTab: 'all',
    chatOpen: false,
    chatChannelId: null,
  };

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

  // Tag route: /tag/{slug} or /tags/intersection/{a}/{b}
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

  if (path === '/new' || path.startsWith('/new/')) {
    base.feedKind = 'new';
    return base;
  }
  if (path === '/unread' || path.startsWith('/unread/')) {
    base.feedKind = 'unread';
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
    // Discourse search is a page-level feature; the themed shell keeps the
    // latest feed behind it and surfaces the query in Spotlight.
    base.feedKind = 'latest';
    base.searchQuery = params.get('q') || '';
    return base;
  }

  return base;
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

export function buildChatChannelUrl(slug: string | undefined | null, channelId: number): string {
  return slug ? `/chat/c/${encodeURIComponent(slug)}/${channelId}` : `/chat/c/-/${channelId}`;
}
