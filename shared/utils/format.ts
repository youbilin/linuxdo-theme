import type { LdTag } from '../types/discourse';
import { DEFAULT_LOGO_FULL, DEFAULT_LOGO_SMALL, siteUrl } from '../theme/runtime';
import { lookupCustomEmoji } from '../services/preloaded';

export { escapeHtml, stripHtml, truncateText } from './html';

export const LD_OFFICIAL_LOGO_SMALL = DEFAULT_LOGO_SMALL;
export const LD_OFFICIAL_LOGO_FULL = DEFAULT_LOGO_FULL;

const REACTION_EMOJI_MAP: Record<string, string> = {
  heart: '❤️',
  '+1': '👍',
  thumbsup: '👍',
  '-1': '👎',
  clap: '👏',
  laughing: '😆',
  joy: '😂',
  rofl: '🤣',
  smile: '😄',
  grin: '😁',
  open_mouth: '😮',
  astonished: '😲',
  hugs: '🤗',
  thinking: '🤔',
  rocket: '🚀',
  tada: '🎉',
  confetti_ball: '🎊',
  '100': '💯',
  fire: '🔥',
  cry: '😢',
  sob: '😭',
  eyes: '👀',
  pray: '🙏',
  ok_hand: '👌',
  muscle: '💪',
  sparkles: '✨',
  star: '⭐',
  star_struck: '🤩',
  partying_face: '🥳',
  saluting_face: '🫡',
  melting_face: '🫠',
  distorted_face: '🫠',
  exploding_head: '🤯',
  smiling_face_with_tear: '🥲',
  face_holding_back_tears: '🥹',
  heart_eyes: '😍',
  sunglasses: '😎',
  poop: '💩',
  tieba_087: '😋',
  bili_057: '✨',
};

const REACTION_LABEL_MAP: Record<string, string> = {
  heart: '赞',
  '+1': '支持',
  thumbsup: '支持',
  clap: '鼓掌',
  laughing: '大笑',
  joy: '笑哭',
  open_mouth: '惊讶',
  confetti_ball: '庆祝',
  hugs: '拥抱',
  tada: '太棒了',
  thinking: '思考',
  rocket: '起飞',
  fire: '火热',
  '100': '满分',
  eyes: '围观',
  pray: '感谢',
  cry: '难过',
  sob: '大哭',
  saluting_face: '致敬',
  melting_face: '融化',
  distorted_face: '扭曲',
  partying_face: '狂欢',
  star_struck: '崇拜',
};

export const REACTION_LIST: Array<{ id: string; emoji: string; label: string }> = [
  'heart', '+1', 'clap', 'laughing', 'open_mouth', 'confetti_ball', 'hugs', 'tada', 'thinking', 'rocket',
].map((id) => ({ id, emoji: REACTION_EMOJI_MAP[id], label: REACTION_LABEL_MAP[id] }));

export function getReactionEmoji(id: string): string {
  // Custom emoji win: the site uploads `tieba_087` / `bili_057` as images, and a
  // stale built-in fallback for the same id would mask the real asset (the
  // site's own artwork is not the same picture as the unicode stand-in).
  const custom = lookupCustomEmoji(id);
  if (custom) return custom.url;
  const mapped = REACTION_EMOJI_MAP[id];
  if (mapped) return mapped;
  // Custom sites often use raw unicode emoji as the reaction id.
  return /[^\x00-\x7F]/.test(id) ? id : '✨';
}

/** True when the reaction renders as an <img> rather than a text glyph. */
export function isImageReaction(emoji: string): boolean {
  return /^https?:\/\//i.test(emoji) || emoji.startsWith('/');
}

export function getReactionLabel(id: string): string {
  const custom = lookupCustomEmoji(id);
  if (custom) return custom.name;
  return REACTION_LABEL_MAP[id] || id;
}

export function buildReactionPickerOptions(
  enabledIds: string[],
  mainReactionId = 'heart'
): Array<{ id: string; emoji: string; label: string }> {
  const ordered = [mainReactionId, ...enabledIds.filter((id) => id && id !== mainReactionId)];
  const seen = new Set<string>();
  const out: Array<{ id: string; emoji: string; label: string }> = [];
  for (const id of ordered) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      emoji: getReactionEmoji(id),
      label: getReactionLabel(id),
    });
  }
  return out.length > 0 ? out : REACTION_LIST;
}

export function resolveAvatarUrl(template: string | undefined | null, size = 96): string {
  if (!template) return LD_OFFICIAL_LOGO_SMALL;
  const url = template.replace('{size}', String(size));
  return siteUrl(url);
}

export function normalizeTag(raw: unknown): LdTag | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    return s ? { name: s, slug: s } : null;
  }
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const name = String(o.name || o.slug || '').trim();
    const slug = String(o.slug || o.name || '').trim();
    if (!name) return null;
    return {
      id: typeof o.id === 'number' ? o.id : undefined,
      name,
      slug,
    };
  }
  return null;
}

export function normalizeTags(raw: unknown): LdTag[] {
  if (!Array.isArray(raw)) return [];
  const out: LdTag[] = [];
  for (const item of raw) {
    const t = normalizeTag(item);
    if (t) out.push(t);
  }
  return out;
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}天前`;
  const d = new Date(ts);
  const y = d.getFullYear();
  const nowY = new Date().getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return y === nowY ? `${mm}-${dd}` : `${y}-${mm}-${dd}`;
}

export function formatExactTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatReadDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '0 分钟';
  const hours = Math.floor(seconds / 3600);
  if (hours >= 24) {
    const days = (hours / 24).toFixed(1);
    return `${days} 天`;
  }
  if (hours >= 1) return `${hours} 小时`;
  return `${Math.max(1, Math.floor(seconds / 60))} 分钟`;
}

export function formatCompactCount(n: number): string {
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}w`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatTrustLevel(tl?: number): {
  short: string;
  label: string;
  tone: 'low' | 'mid' | 'high' | 'leader';
} {
  const lv = typeof tl === 'number' ? tl : 0;
  if (lv >= 4) return { short: 'TL4', label: 'TL4 领袖', tone: 'leader' };
  if (lv === 3) return { short: 'TL3', label: 'TL3 活跃', tone: 'high' };
  if (lv === 2) return { short: 'TL2', label: 'TL2 成员', tone: 'mid' };
  if (lv === 1) return { short: 'TL1', label: 'TL1 基础', tone: 'low' };
  return { short: 'TL0', label: 'TL0 新用户', tone: 'low' };
}

export function formatNotificationDesc(type: number, data: Record<string, unknown>): string {
  const count = typeof data.count === 'number' ? data.count : 0;
  if (typeof data.boost_raw === 'string' && data.boost_raw) {
    return `Boost 了你的帖子：「${data.boost_raw}」`;
  }
  switch (type) {
    case 1:
      return '在帖子中提到了你';
    case 2:
      return '回复了你的帖子';
    case 3:
      return '引用了你的发言';
    case 4:
      return '编辑了你的帖子';
    case 5:
      return '赞了你的帖子';
    case 6:
      return '给你发来私信';
    case 7:
      return '邀请你加入私信对话';
    case 9:
      return '发表了新回复';
    case 10:
      return '移动了你的帖子';
    case 11:
      return '链接了你的话题';
    case 12:
      return `授予了徽章「${String(data.badge_name || '')}」`;
    case 17:
      return '发布了你关注的新主题';
    case 19:
      return count > 1 ? `等 ${count} 人赞了你的帖子` : '赞了你的帖子';
    case 20:
      return '认可了你的帖子';
    case 24:
      return '书签提醒';
    case 25: {
      const iconId = String(data.reaction_icon || 'heart');
      const glyph = getReactionEmoji(iconId);
      const display = isImageReaction(glyph) ? `「${getReactionLabel(iconId)}」` : glyph;
      return `回应了你的帖子 ${display}`;
    }
    case 29:
    case 30:
      return '在聊天频道发来消息';
    case 800:
      return '关注了你';
    case 801:
      return '发布了新话题（你关注的用户）';
    case 802:
      return '发表了新回复（你关注的用户）';
    default:
      return '发来新通知';
  }
}

const SMALL_ACTION_MAP: Record<string, string> = {
  'closed.enabled': '关闭了这个话题',
  'closed.disabled': '重新打开了这个话题',
  'autoclosed.enabled': '自动关闭了这个话题',
  'autoclosed.disabled': '自动重新打开了这个话题',
  'archived.enabled': '归档了这个话题',
  'archived.disabled': '取消归档了这个话题',
  'pinned.enabled': '置顶了这个话题',
  'pinned.disabled': '取消置顶了这个话题',
  'pinned_globally.enabled': '全局置顶了这个话题',
  'pinned_globally.disabled': '取消全局置顶了这个话题',
  'banner.enabled': '将此话题设为横幅',
  'banner.disabled': '取消了此话题的横幅',
  'visible.disabled': '隐藏了这个话题（未列出）',
  'visible.enabled': '恢复公开了这个话题',
  category_changed: '更改了话题所属版块',
  tags_changed: '更新了话题标签',
  split_topic: '拆分了部分回复到新话题',
  merged_topic: '合并了话题',
  public_topic: '将此私信转为公开话题',
  private_topic: '将此话题转为私信',
  invited_user: '邀请了成员加入对话',
  removed_user: '移出了对话成员',
  user_left: '退出了对话',
  'slow_mode.enabled': '开启了慢速模式',
  'slow_mode.disabled': '关闭了慢速模式',
};

/** Formats Discourse `post_type === 3` small-action system events into readable Chinese labels. */
export function formatSmallActionText(actionCode?: string | null, who?: string | null): string {
  const code = (actionCode || '').trim();
  const base = SMALL_ACTION_MAP[code] || (code ? `执行了系统操作 (${code})` : '系统动态');
  return who ? `${base} · @${who}` : base;
}
