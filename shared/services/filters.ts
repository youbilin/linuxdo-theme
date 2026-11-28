import type { LdSettings, LdTopicListItem } from '../types/discourse';

export interface FilterResult {
  visible: LdTopicListItem[];
  hiddenCount: number;
  hiddenByReason: {
    pinned: number;
    closed: number;
    category: number;
    keyword: number;
    user: number;
    read: number;
  };
}

export function filterTopicList(
  items: LdTopicListItem[],
  settings: LdSettings,
  options: {
    readTopicIds: Set<number>;
    activeCategoryId?: number | null;
    temporarilyShowHidden?: boolean;
  }
): FilterResult {
  const hiddenByReason = {
    pinned: 0,
    closed: 0,
    category: 0,
    keyword: 0,
    user: 0,
    read: 0,
  };

  const blockedSet = new Set(settings.blockedUsersLocal.map((u) => u.trim().toLowerCase()).filter(Boolean));
  const mutedCats = new Set(settings.mutedCategoryIds || []);
  const activeRules = settings.keywordFilters
    .filter((r) => r.enabled && r.pattern.trim())
    .map((r) => {
      if (r.isRegex) {
        try {
          return { ...r, re: new RegExp(r.pattern, 'i') };
        } catch {
          return null;
        }
      }
      return { ...r, needle: r.pattern.toLowerCase() };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const visible: LdTopicListItem[] = [];
  let hiddenCount = 0;

  for (const item of items) {
    let reason: keyof typeof hiddenByReason | null = null;

    if (settings.hidePinnedTopics && item.pinned) {
      reason = 'pinned';
    } else if (settings.hideClosedTopics && (item.closed || item.archived)) {
      reason = 'closed';
    } else if (
      mutedCats.size > 0 &&
      mutedCats.has(item.category_id) &&
      options.activeCategoryId !== item.category_id
    ) {
      reason = 'category';
    } else if (item.author && blockedSet.has(item.author.username.toLowerCase())) {
      reason = 'user';
    } else if (
      settings.hideReadTopics &&
      (options.readTopicIds.has(item.id) ||
        (item.unseen === false && (item.unread_posts ?? 0) === 0 && (item.last_read_post_number ?? 0) >= item.highest_post_number))
    ) {
      reason = 'read';
    } else if (activeRules.length > 0) {
      const titleLower = item.title.toLowerCase();
      const authorLower = (item.author?.username || '').toLowerCase();
      const tagStr = item.tags.map((t) => t.name.toLowerCase()).join(' ');
      for (const rule of activeRules) {
        const hay =
          rule.target === 'title'
            ? titleLower
            : rule.target === 'author'
              ? authorLower
              : rule.target === 'tag'
                ? tagStr
                : `${titleLower} ${authorLower} ${tagStr}`;
        const hit = 're' in rule && rule.re ? rule.re.test(hay) : 'needle' in rule && rule.needle ? hay.includes(rule.needle) : false;
        if (hit) {
          reason = 'keyword';
          break;
        }
      }
    }

    if (reason) {
      hiddenByReason[reason]++;
      hiddenCount++;
      if (options.temporarilyShowHidden) visible.push(item);
    } else {
      visible.push(item);
    }
  }

  return { visible, hiddenCount, hiddenByReason };
}
