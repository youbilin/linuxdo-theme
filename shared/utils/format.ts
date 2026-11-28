import type { LdTag } from '../types/discourse';

export const LD_OFFICIAL_LOGO_SMALL =
  'https://cdn3.ldstatic.com/original/4X/c/c/d/ccd8c210609d498cbeb3d5201d4c259348447562.png';

export const LD_OFFICIAL_LOGO_FULL =
  'https://cdn3.ldstatic.com/original/4X/d/1/4/d146c68151340881c884d95e0da4acdf369258c6.png';

export const REACTION_LIST: Array<{ id: string; emoji: string; label: string }> = [
  { id: 'heart', emoji: '❤️', label: '赞' },
  { id: '+1', emoji: '👍', label: '支持' },
  { id: 'clap', emoji: '👏', label: '鼓掌' },
  { id: 'laughing', emoji: '😆', label: '大笑' },
  { id: 'open_mouth', emoji: '😮', label: '惊讶' },
  { id: 'hugs', emoji: '🤗', label: '拥抱' },
  { id: 'thinking', emoji: '🤔', label: '思考' },
  { id: 'rocket', emoji: '🚀', label: '起飞' },
];

const REACTION_EMOJI_MAP: Record<string, string> = {
  heart: '❤️',
  '+1': '👍',
  thumbsup: '👍',
  clap: '👏',
  laughing: '😆',
  joy: '😂',
  open_mouth: '😮',
  hugs: '🤗',
  thinking: '🤔',
  rocket: '🚀',
  tada: '🎉',
  '100': '💯',
  fire: '🔥',
  cry: '😢',
  sob: '😭',
  eyes: '👀',
  pray: '🙏',
  distorted_face: '🫠',
  saluting_face: '🫡',
  melting_face: '🫠',
  partying_face: '🥳',
  star_struck: '🤩',
  poop: '💩',
  tieba_087: '😋',
  bili_057: '✨',
};

export function getReactionEmoji(id: string): string {
  return REACTION_EMOJI_MAP[id] || '✨';
}

export function resolveAvatarUrl(template: string | undefined | null, size = 96): string {
  if (!template) return LD_OFFICIAL_LOGO_SMALL;
  let url = template.replace('{size}', String(size));
  if (url.startsWith('//')) url = `https:${url}`;
  else if (url.startsWith('/')) url = `https://linux.do${url}`;
  return url;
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
    case 25:
      return `回应了你的帖子 ${getReactionEmoji(String(data.reaction_icon || 'heart'))}`;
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

export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}
