export type LdSearchOrder = '' | 'latest' | 'likes' | 'views' | 'latest_topic';
export type LdSearchStatus = '' | 'solved' | 'unsolved' | 'open' | 'closed' | 'noreplies';
export type LdSearchScope =
  | ''
  | 'title'
  | 'first'
  | 'likes'
  | 'bookmarks'
  | 'posted'
  | 'seen'
  | 'unseen';
export type LdSearchTimeRange = '' | '1d' | '7d' | '30d' | '365d' | 'custom';

export interface LdAdvancedSearchFilters {
  /** Category slug (or `parent:sub` for subcategories). */
  categorySlug: string;
  /** Author username (with or without leading `@`). */
  author: string;
  /** Comma- or space-separated tag slugs. */
  tags: string;
  order: LdSearchOrder;
  status: LdSearchStatus;
  scope: LdSearchScope;
  timeRange: LdSearchTimeRange;
  /** Inclusive lower date bound (`YYYY-MM-DD`) when `timeRange === 'custom'`. */
  after: string;
  /** Inclusive upper date bound (`YYYY-MM-DD`) when `timeRange === 'custom'`. */
  before: string;
  minLikes: string;
  minPosts: string;
}

export const EMPTY_ADVANCED_FILTERS: Readonly<LdAdvancedSearchFilters> = Object.freeze({
  categorySlug: '',
  author: '',
  tags: '',
  order: '',
  status: '',
  scope: '',
  timeRange: '',
  after: '',
  before: '',
  minLikes: '',
  minPosts: '',
});

export function createEmptyAdvancedFilters(): LdAdvancedSearchFilters {
  return { ...EMPTY_ADVANCED_FILTERS };
}

export const SEARCH_ORDER_OPTIONS: ReadonlyArray<{ id: LdSearchOrder; label: string }> = [
  { id: '', label: '默认相关度' },
  { id: 'latest', label: '最新回复' },
  { id: 'latest_topic', label: '最新发帖' },
  { id: 'likes', label: '最多点赞' },
  { id: 'views', label: '最多浏览' },
];

export const SEARCH_STATUS_OPTIONS: ReadonlyArray<{ id: LdSearchStatus; label: string }> = [
  { id: '', label: '全部状态' },
  { id: 'solved', label: '已解决' },
  { id: 'unsolved', label: '未解决' },
  { id: 'open', label: '讨论中' },
  { id: 'closed', label: '已关闭' },
  { id: 'noreplies', label: '零回复' },
];

export const SEARCH_SCOPE_OPTIONS: ReadonlyArray<{ id: LdSearchScope; label: string }> = [
  { id: '', label: '标题与正文' },
  { id: 'title', label: '仅搜标题' },
  { id: 'first', label: '仅搜主楼' },
  { id: 'bookmarks', label: '我的书签' },
  { id: 'likes', label: '我赞过的' },
  { id: 'posted', label: '我参与的' },
  { id: 'seen', label: '我看过的' },
  { id: 'unseen', label: '我未看的' },
];

export const SEARCH_TIME_OPTIONS: ReadonlyArray<{ id: LdSearchTimeRange; label: string }> = [
  { id: '', label: '不限时间' },
  { id: '1d', label: '24 小时' },
  { id: '7d', label: '近 7 天' },
  { id: '30d', label: '近 30 天' },
  { id: '365d', label: '近 1 年' },
  { id: 'custom', label: '自定义' },
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function relativeAfterDate(range: LdSearchTimeRange, now: Date): string {
  const days =
    range === '1d' ? 1 : range === '7d' ? 7 : range === '30d' ? 30 : range === '365d' ? 365 : 0;
  if (days <= 0) return '';
  return formatIsoDate(new Date(now.getTime() - days * 86_400_000));
}

function parsePositiveInt(raw: string): number | null {
  const n = parseInt(raw.trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function countActiveSearchFilters(f: LdAdvancedSearchFilters): number {
  let count = 0;
  if (f.categorySlug.trim()) count += 1;
  if (f.author.replace(/^@/, '').trim()) count += 1;
  if (f.tags.replace(/[#,\s，]+/g, '').length > 0) count += 1;
  if (f.order) count += 1;
  if (f.status) count += 1;
  if (f.scope) count += 1;
  if (f.timeRange && f.timeRange !== 'custom') count += 1;
  else if (f.timeRange === 'custom' && (ISO_DATE_RE.test(f.after) || ISO_DATE_RE.test(f.before))) {
    count += 1;
  }
  if (parsePositiveInt(f.minLikes) !== null) count += 1;
  if (parsePositiveInt(f.minPosts) !== null) count += 1;
  return count;
}

export function hasActiveSearchFilters(f: LdAdvancedSearchFilters): boolean {
  return countActiveSearchFilters(f) > 0;
}

/**
 * Composes canonical Discourse `/search.json?q=...` query syntax from free text
 * plus structured advanced search filters, avoiding duplicate operators when
 * the user already typed an operator directly in the search box.
 */
export function buildAdvancedSearchQuery(
  baseQuery: string,
  filters: LdAdvancedSearchFilters,
  now: Date = new Date()
): string {
  const base = baseQuery.trim();
  const parts: string[] = [];
  if (base) parts.push(base);

  const hasOp = (re: RegExp) => re.test(base);

  const catSlug = filters.categorySlug.replace(/^#/, '').trim();
  if (catSlug && !hasOp(/(?:^|\s)(?:#|category:)/i)) {
    parts.push(`#${catSlug}`);
  }

  const author = filters.author.replace(/^@/, '').trim();
  if (author && !hasOp(/(?:^|\s)@[^\s]+/i)) {
    parts.push(`@${author}`);
  }

  const tagList = filters.tags
    .split(/[\s,，]+/)
    .map((t) => t.replace(/^#/, '').trim())
    .filter(Boolean);
  if (tagList.length > 0 && !hasOp(/(?:^|\s)tags?:/i)) {
    parts.push(`tags:${tagList.join(',')}`);
  }

  if (filters.status && !hasOp(/(?:^|\s)status:/i)) {
    parts.push(`status:${filters.status}`);
  }

  if (filters.scope && !hasOp(/(?:^|\s)in:/i)) {
    parts.push(`in:${filters.scope}`);
  }

  if (filters.timeRange && filters.timeRange !== 'custom') {
    if (!hasOp(/(?:^|\s)after:/i)) {
      const after = relativeAfterDate(filters.timeRange, now);
      if (after) parts.push(`after:${after}`);
    }
  } else if (filters.timeRange === 'custom') {
    if (ISO_DATE_RE.test(filters.after) && !hasOp(/(?:^|\s)after:/i)) {
      parts.push(`after:${filters.after}`);
    }
    if (ISO_DATE_RE.test(filters.before) && !hasOp(/(?:^|\s)before:/i)) {
      parts.push(`before:${filters.before}`);
    }
  }

  const minLikes = parsePositiveInt(filters.minLikes);
  if (minLikes !== null && !hasOp(/(?:^|\s)min_likes:/i)) {
    parts.push(`min_likes:${minLikes}`);
  }

  const minPosts = parsePositiveInt(filters.minPosts);
  if (minPosts !== null && !hasOp(/(?:^|\s)min_posts:/i)) {
    parts.push(`min_posts:${minPosts}`);
  }

  if (filters.order && !hasOp(/(?:^|\s)order:/i)) {
    parts.push(`order:${filters.order}`);
  }

  return parts.join(' ').trim();
}

export function isRunnableSearchQuery(baseQuery: string, filters: LdAdvancedSearchFilters): boolean {
  return baseQuery.trim().length >= 2 || hasActiveSearchFilters(filters);
}
