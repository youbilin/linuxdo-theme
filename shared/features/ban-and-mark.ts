/* ==========================================================================
   Blacklist & Colorful User Remarks (from urzeye/linuxdo-moyu)
   - Blacklist modes: `hide` (collapsible placeholder) or `remove` (fully hidden).
   - Multi-tag colorful remarks per username (`Record<string, LdUserMarkTag[]>`).
   - Pure helpers for Preact themes + DOM enforcement for native surface.
   ========================================================================== */

import type { LdSettings, LdUserMarkTag } from '../types/discourse';
import type { FeatureModule } from './types';

const MARK_PALETTE = [
  '#2563eb',
  '#0d9488',
  '#7c3aed',
  '#db2777',
  '#d97706',
  '#059669',
  '#dc2626',
  '#4f46e5',
];

export function randomMarkColor(seed?: string): string {
  if (!seed) {
    return MARK_PALETTE[Math.floor(Math.random() * MARK_PALETTE.length)];
  }
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return MARK_PALETTE[Math.abs(hash) % MARK_PALETTE.length];
}

/** Picks high-contrast foreground text color (`#ffffff` or `#111827`) for any hex badge bg. */
export function markFgFor(hex: string): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#111827' : '#ffffff';
}

export function isUserBlocked(username: string | null | undefined, settings: LdSettings): boolean {
  if (!username) return false;
  const target = username.trim().toLowerCase();
  if (!target) return false;
  return (settings.blockedUsersLocal || []).some((u) => u.trim().toLowerCase() === target);
}

export function getUserMarks(
  username: string | null | undefined,
  settings: LdSettings
): LdUserMarkTag[] {
  if (!username) return [];
  const key = username.trim().toLowerCase();
  return settings.userMarks?.[key] || [];
}

export function toggleBlockedUser(
  settings: LdSettings,
  username: string
): Partial<LdSettings> {
  const clean = username.trim().toLowerCase();
  if (!clean) return {};
  const list = settings.blockedUsersLocal || [];
  const exists = list.some((u) => u.trim().toLowerCase() === clean);
  return {
    blockedUsersLocal: exists
      ? list.filter((u) => u.trim().toLowerCase() !== clean)
      : [...list, clean],
  };
}

export function addUserMark(
  settings: LdSettings,
  username: string,
  text: string,
  color?: string
): Partial<LdSettings> {
  const key = username.trim().toLowerCase();
  const cleanText = text.trim().slice(0, 32);
  if (!key || !cleanText) return {};
  const prev = settings.userMarks?.[key] || [];
  if (prev.some((t) => t.text === cleanText)) return {};
  const tag: LdUserMarkTag = {
    text: cleanText,
    color: color || randomMarkColor(`${key}:${cleanText}`),
  };
  return {
    userMarks: {
      ...(settings.userMarks || {}),
      [key]: [...prev.slice(0, 11), tag],
    },
  };
}

export function removeUserMark(
  settings: LdSettings,
  username: string,
  text: string
): Partial<LdSettings> {
  const key = username.trim().toLowerCase();
  if (!key || !settings.userMarks?.[key]) return {};
  const nextList = settings.userMarks[key].filter((t) => t.text !== text);
  const nextMarks = { ...settings.userMarks };
  if (nextList.length === 0) delete nextMarks[key];
  else nextMarks[key] = nextList;
  return { userMarks: nextMarks };
}

const BAN_MARK_STYLE = `
[data-ld-ban-state="remove"] {
  display: none !important;
}
[data-ld-ban-state="hide"] [data-ld-part="post-body"],
[data-ld-ban-state="hide"] .cooked {
  display: none !important;
}
[data-ld-ban-placeholder] {
  padding: 6px 10px;
  margin: 4px 0;
  border-radius: 6px;
  font-size: 12px;
  background: rgba(220, 38, 38, 0.08);
  color: inherit;
  cursor: pointer;
}
[data-ld-mark-group] {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: 6px;
  vertical-align: middle;
}
[data-ld-mark-pill] {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.45;
}
`;

export const banAndMarkFeature: FeatureModule = {
  id: 'ban-and-mark',
  signature(settings) {
    const hasBans = (settings.blockedUsersLocal?.length || 0) > 0;
    const hasMarks = Object.keys(settings.userMarks || {}).length > 0;
    if (!hasBans && !hasMarks) return null;
    return JSON.stringify([settings.banMode, settings.blockedUsersLocal, settings.userMarks]);
  },
  mount(ctx) {
    const { scope, adapter, getSettings, reportCount } = ctx;
    if (adapter.surface === 'preact') return;

    scope.style('feat-ban-mark', BAN_MARK_STYLE);
    const revealed = new WeakSet<Element>();

    const scan = (root: Element) => {
      const settings = getSettings();
      const blocked = new Set((settings.blockedUsersLocal || []).map((u) => u.trim().toLowerCase()));
      let hiddenTopics = 0;
      let hiddenPosts = 0;

      // Filter topic list rows by blocked author
      if (blocked.size > 0) {
        root.querySelectorAll(adapter.topicRowSelector).forEach((row) => {
          const author = adapter.getAuthorUsername(row);
          if (author && blocked.has(author)) {
            row.setAttribute('data-ld-ban-state', 'remove');
            hiddenTopics += 1;
          } else if (row.hasAttribute('data-ld-ban-state')) {
            row.removeAttribute('data-ld-ban-state');
          }
        });
      }

      // Posts: ban collapse/remove + colorful remark pills
      root.querySelectorAll(adapter.postSelector).forEach((post) => {
        const author = adapter.getAuthorUsername(post);
        if (!author) return;

        if (blocked.has(author) && !revealed.has(post)) {
          post.setAttribute('data-ld-ban-state', settings.banMode);
          hiddenPosts += 1;
          if (settings.banMode === 'hide' && !post.querySelector('[data-ld-ban-placeholder]')) {
            const ph = document.createElement('div');
            ph.setAttribute('data-ld-ban-placeholder', '1');
            ph.setAttribute('data-ld-feat-own', '1');
            ph.textContent = `🚫 已屏蔽用户 @${author} 的楼层 — 点击临时展开`;
            ph.addEventListener('click', () => {
              revealed.add(post);
              post.removeAttribute('data-ld-ban-state');
              ph.remove();
            });
            const body = post.querySelector(adapter.postBodySelector);
            body?.parentNode?.insertBefore(ph, body);
          }
        }

        const tags = settings.userMarks?.[author];
        if (tags && tags.length > 0 && !post.querySelector('[data-ld-mark-group]')) {
          const anchor =
            post.querySelector('.names, .username, [data-user-card]') ||
            post.querySelector(adapter.postBodySelector);
          if (anchor) {
            const group = document.createElement('span');
            group.setAttribute('data-ld-mark-group', '1');
            group.setAttribute('data-ld-feat-own', '1');
            for (const tag of tags) {
              const pill = document.createElement('span');
              pill.setAttribute('data-ld-mark-pill', '1');
              pill.textContent = tag.text;
              pill.style.backgroundColor = tag.color;
              pill.style.color = markFgFor(tag.color);
              group.appendChild(pill);
            }
            anchor.appendChild(group);
          }
        }
      });

      reportCount({ hiddenTopics, hiddenPosts });
    };

    scope.add(() => {
      ctx.root.querySelectorAll('[data-ld-ban-state]').forEach((el) => {
        el.removeAttribute('data-ld-ban-state');
      });
      ctx.root.querySelectorAll('[data-ld-ban-placeholder], [data-ld-mark-group]').forEach((el) => {
        el.remove();
      });
      reportCount({ hiddenTopics: 0, hiddenPosts: 0 });
    });

    return { scan };
  },
};
