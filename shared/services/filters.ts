import type { KeywordFilterRule, LdSettings, LdTopicListItem } from '../types/discourse';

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

type HiddenReason = keyof FilterResult['hiddenByReason'];

interface CompiledRule {
  target: KeywordFilterRule['target'];
  re?: RegExp;
  needle?: string;
}

interface CompiledFilters {
  blockedSet: Set<string>;
  mutedCats: Set<number>;
  rules: CompiledRule[];
  hidePinned: boolean;
  hideClosed: boolean;
  hideRead: boolean;
}

// Settings are replaced immutably by the app, so a WeakMap keyed on the object
// is a safe and free memo. Recompiling regexes for every keystroke was the
// single most expensive part of filtering.
const compiledFilters = new WeakMap<LdSettings, CompiledFilters>();

function compile(settings: LdSettings): CompiledFilters {
  const blockedSet = new Set(
    settings.blockedUsersLocal.map((u) => u.trim().toLowerCase()).filter(Boolean)
  );
  const rules: CompiledRule[] = [];
  for (const rule of settings.keywordFilters) {
    if (!rule.enabled || !rule.pattern.trim()) continue;
    if (rule.isRegex) {
      try {
        rules.push({ target: rule.target, re: new RegExp(rule.pattern, 'i') });
      } catch {
        // Invalid regex is rejected in SettingsModal; ignore legacy bad rules.
      }
    } else {
      rules.push({ target: rule.target, needle: rule.pattern.toLowerCase() });
    }
  }
  return {
    blockedSet,
    mutedCats: new Set(settings.mutedCategoryIds || []),
    rules,
    hidePinned: settings.hidePinnedTopics,
    hideClosed: settings.hideClosedTopics,
    hideRead: settings.hideReadTopics,
  };
}

function getCompiled(settings: LdSettings): CompiledFilters {
  const hit = compiledFilters.get(settings);
  if (hit) return hit;
  const next = compile(settings);
  compiledFilters.set(settings, next);
  return next;
}

/** Returns a human-readable error, or null when the rule is usable. */
export function validateKeywordPattern(pattern: string, isRegex: boolean): string | null {
  const trimmed = pattern.trim();
  if (!trimmed) return '请输入关键词';
  if (trimmed.length > 200) return '关键词过长（最多 200 字符）';
  if (isRegex) {
    // Reject obvious nested quantifiers like `(a+)+` that cause catastrophic ReDoS backtracking.
    if (/\([^)]*[+*][^)]*\)[+*{]/.test(trimmed)) {
      return '正则表达式存在嵌套量词风险，请简化表达式';
    }
    try {
      new RegExp(trimmed, 'i');
    } catch (err) {
      return `正则表达式无效：${err instanceof Error ? err.message : '语法错误'}`;
    }
  }
  return null;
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
  const { blockedSet, mutedCats, rules, hidePinned, hideClosed, hideRead } = getCompiled(settings);
  const hiddenByReason: FilterResult['hiddenByReason'] = {
    pinned: 0,
    closed: 0,
    category: 0,
    keyword: 0,
    user: 0,
    read: 0,
  };

  const visible: LdTopicListItem[] = [];
  let hiddenCount = 0;

  for (const item of items) {
    let reason: HiddenReason | null = null;

    if (hidePinned && item.pinned) {
      reason = 'pinned';
    } else if (hideClosed && (item.closed || item.archived)) {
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
      hideRead &&
      (options.readTopicIds.has(item.id) ||
        (item.unseen === false &&
          (item.unread_posts ?? 0) === 0 &&
          (item.last_read_post_number ?? 0) >= item.highest_post_number))
    ) {
      reason = 'read';
    } else if (rules.length > 0) {
      const titleLower = item.title.toLowerCase();
      const authorLower = (item.author?.username || '').toLowerCase();
      const tagStr = (item.tags || []).map((t) => t.name.toLowerCase()).join(' ');

      for (const rule of rules) {
        const hay =
          rule.target === 'title'
            ? titleLower
            : rule.target === 'author'
              ? authorLower
              : rule.target === 'tag'
                ? tagStr
                : `${titleLower} ${authorLower} ${tagStr}`;
        const hit = rule.re ? rule.re.test(hay) : rule.needle ? hay.includes(rule.needle) : false;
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
