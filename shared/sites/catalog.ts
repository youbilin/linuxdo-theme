/* ==========================================================================
   LINUX DO Ecosystem Sub-Sites Catalog & Custom Jump Manager
   - Curated built-in list verified against https://linux.do/pub/resources
     and Discourse's live sidebar sections
   - Dynamic sidebar link discovery from `#data-preloaded` currentUser
   - Safe URL sanitization (rejects javascript:/data: schemes)
   - Pure CRUD helpers for user custom sites, overrides, pins, hiding & order
   ========================================================================== */

import type { LdSiteEntry, LdSiteGroup, LdSitePreferences } from '../types/discourse';
import { readPreloadedCurrentUser } from '../services/preloaded';
import { siteUrl } from '../theme/runtime';

export interface LdSiteGroupMeta {
  id: LdSiteGroup;
  label: string;
  hint: string;
}

export const SITE_GROUPS: LdSiteGroupMeta[] = [
  { id: 'subsystem', label: '官方子系统', hint: '账号、积分、邮箱与状态' },
  { id: 'metaverse', label: '社区元宇宙', hint: 'IDC、导航、Wiki、分发与工具' },
  { id: 'community', label: '站内扩展', hint: '应用广场、看板、榜单与活动' },
  { id: 'social', label: '客户端与社交', hint: 'App、Telegram 与开源组织' },
  { id: 'custom', label: '我的自定义', hint: '自定义快捷跳转' },
];

export const SITE_ICON_PRESETS = ['🌐', '⚡', '🔗', '💎', '🧭', '📚', '🎁', '🧪', '📡', '🚀', '🛠', '⭐'];

type SiteTuple = [
  id: string,
  name: string,
  url: string,
  desc: string,
  icon: string,
  group: LdSiteGroup,
  keywords?: string,
];

const BUILTIN_TUPLES: readonly SiteTuple[] = [
  // 官方子系统
  ['connect', 'Connect', 'https://connect.linux.do/', '信任等级与社区连接', '🔗', 'subsystem', 'tl trust level oauth 等级 升级'],
  ['credit', '积分站', 'https://credit.linux.do/', 'LDC 积分钱包与转账', '💎', 'subsystem', 'ldc credit wallet pay 钱包 转账'],
  ['webmail', 'Webmail', 'https://webmail.linux.do/', '社区专属邮箱服务', '✉️', 'subsystem', 'mail email 邮箱'],
  ['lottery', 'Lottery', 'https://lottery.linux.do/', '社区官方抽奖系统', '🎰', 'subsystem', '抽奖 福利 raffle'],
  ['status', 'Status', 'https://status.linux.do/', '服务可用性与运行状态', '📡', 'subsystem', '监控 健康 状态 uptime'],
  ['challenge', 'Challenge', 'https://linux.do/challenge', '社区验证与挑战页', '🛡️', 'subsystem', '验证 挑战'],
  // 社区元宇宙
  ['idc', 'IDC 站', 'https://idcflare.com/', 'IDC Flare 主机与服务器社区', '🖥️', 'metaverse', 'idcflare vps server 主机 服务器'],
  ['nav', '导航站', 'https://nav.linux.do/', '社区精选网址导航', '🧭', 'metaverse', 'navigation 网址 导航'],
  ['wiki', 'Wiki 站', 'https://wiki.linux.do/', '社区共建维基与文档库', '📚', 'metaverse', 'docs 文档 百科 知识库'],
  ['cdk', '分发站', 'https://cdk.linux.do/', '社区福利与 CDK 分发', '🎁', 'metaverse', 'cdk 福利 兑换 卡密'],
  ['rate', '评分站', 'https://rate.linux.do/', '社区项目与服务评分', '⭐', 'metaverse', 'rating 评价 打分'],
  ['check', '检测站', 'https://check.linux.do/', '节点与连通性检测工具', '🧪', 'metaverse', 'ping test 测速 检测'],
  ['hub', 'HUB 站', 'https://hub.linux.do/', '社区生态聚合中心', '🚀', 'metaverse', 'hub 中心 聚合'],
  ['2048', '2048', 'https://2048.linux.do/', '社区 2048 休闲小游戏', '🎮', 'metaverse', 'game 游戏'],
  // 站内扩展
  ['apps', '应用广场', '/apps', '社区微应用与扩展广场', '🧩', 'community', 'miniapp 微应用 小程序'],
  ['boards', '看板', '/boards', '社区协作看板', '📋', 'community', 'board kanban'],
  ['leaderboard', '排行榜', '/leaderboard', '社区声望与积分榜单', '🏆', 'community', 'rank 榜单 声望'],
  ['badges', '徽章', '/badges', '社区成就与徽章墙', '🏅', 'community', 'badge 成就'],
  ['tags', '标签广场', '/tags', '全站话题标签索引', '🏷️', 'community', 'tag 标签'],
  ['groups', '社区群组', '/g', '公开群组与兴趣小组', '👥', 'community', 'group 群组'],
  ['events', '近期活动', '/upcoming-events', '社区日历与近期活动', '📅', 'community', 'calendar 活动 日历'],
  ['about', '关于社区', '/about', '社区统计与管理团队', 'ℹ️', 'community', 'about 关于 统计'],
  ['resources', '子站总览', '/pub/resources', '官方子系统与元宇宙目录', '∞', 'community', 'more 资源 目录 pub'],
  // 客户端与社交
  ['ios-app', 'iOS App', 'https://apps.apple.com/app/linux-do-community/id6758321192', '官方 iOS 客户端', '📱', 'social', 'apple iphone appstore 客户端'],
  ['tg-channel', 'TG Channel', 'https://t.me/linux_do_channel', '官方 Telegram 频道', '📢', 'social', 'telegram 频道'],
  ['tg-group', 'TG Group', 'https://t.me/ja_netfilter_group', '官方 Telegram 交流群', '💬', 'social', 'telegram 群组'],
  ['github', 'GitHub', 'https://github.com/linux-do', 'LINUX DO 开源组织', '🐙', 'social', 'git 开源 代码'],
];

/** Official LINUX DO sub-sites & metaverse catalog (verified live from /pub/resources). */
export const BUILTIN_LINUXDO_SITES: readonly LdSiteEntry[] = BUILTIN_TUPLES.map(
  ([id, name, url, desc, icon, group, kw]) => ({
    id,
    name,
    url,
    desc,
    icon,
    group,
    openInNewTab: true,
    builtin: true,
    keywords: kw ? kw.split(' ') : undefined,
  })
);

export const DEFAULT_PINNED_SITE_IDS = ['connect', 'credit', 'cdk', 'wiki', 'idc', 'status'];

export const DEFAULT_SITE_PREFERENCES: LdSitePreferences = {
  customSites: [],
  hiddenSiteIds: [],
  pinnedSiteIds: [...DEFAULT_PINNED_SITE_IDS],
  siteOrder: [],
  siteOverrides: {},
};

/** Validates and normalizes a user-supplied URL; rejects javascript:/data:/vbscript:. */
export function sanitizeSiteUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t || /^(javascript|data|vbscript):/i.test(t)) return null;
  if (t.startsWith('/')) return t.startsWith('//') ? `https:${t}` : t;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(candidate);
    return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:'
      ? u.href
      : null;
  } catch {
    return null;
  }
}

export function resolveSiteHref(url: string): string {
  return !url ? '' : url.startsWith('/') ? siteUrl(url) : url;
}

export function formatSiteDomain(url: string): string {
  if (!url || url.startsWith('/')) return url;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    const path = u.pathname && u.pathname !== '/' ? u.pathname : '';
    return `${host}${path}`.slice(0, 36);
  } catch {
    return url.slice(0, 36);
  }
}

const normUrl = (url: string) => resolveSiteHref(url).toLowerCase().replace(/\/+$/, '');

/** Discovers extra official links from Discourse's live `sidebar_sections`. */
export function readSidebarOfficialSites(existingUrls: Set<string>): LdSiteEntry[] {
  const cu = readPreloadedCurrentUser();
  const sections = Array.isArray(cu?.sidebar_sections)
    ? (cu.sidebar_sections as Array<{
        title?: string;
        section_type?: string | null;
        links?: Array<{ id?: number; name?: string; value?: string; external?: boolean }>;
      }>)
    : [];

  const found: LdSiteEntry[] = [];
  for (const sec of sections) {
    if (sec.section_type === 'community') continue;
    for (const link of sec.links || []) {
      if (!link?.name || !link?.value) continue;
      const safe = sanitizeSiteUrl(link.value);
      if (!safe || /go\.linux\.do\/pub\/resources/i.test(safe)) continue;
      const key = normUrl(safe);
      if (existingUrls.has(key)) continue;
      existingUrls.add(key);
      found.push({
        id: `sidebar-${link.id ?? found.length}`,
        name: link.name.trim(),
        url: safe,
        desc: sec.title ? `官方侧栏 · ${sec.title}` : '官方侧栏链接',
        icon: '🔗',
        group: 'subsystem',
        openInNewTab: Boolean(link.external ?? !safe.startsWith('/')),
        builtin: true,
      });
    }
  }
  return found;
}

export function resolveSiteCatalog(
  prefs: LdSitePreferences,
  extraSites: LdSiteEntry[] = []
): LdSiteEntry[] {
  const seen = new Set<string>();
  const base: LdSiteEntry[] = [];
  for (const item of [...BUILTIN_LINUXDO_SITES, ...extraSites]) {
    const key = normUrl(item.url);
    if (seen.has(key)) continue;
    seen.add(key);
    base.push({ ...item, builtin: item.builtin !== false });
  }

  const hiddenSet = new Set(prefs.hiddenSiteIds || []);
  const pinnedSet = new Set(prefs.pinnedSiteIds || []);
  const overrides = prefs.siteOverrides || {};
  const orderMap = new Map<string, number>();
  (prefs.siteOrder || []).forEach((id, i) => orderMap.set(id, i));

  const merged = [
    ...base,
    ...readSidebarOfficialSites(seen),
    ...(prefs.customSites || []).map((item) => ({ ...item, builtin: false })),
  ].map((entry) => {
    const ov = overrides[entry.id];
    const p: LdSiteEntry = ov ? { ...entry, ...ov, id: entry.id, builtin: entry.builtin } : entry;
    return { ...p, hidden: hiddenSet.has(p.id), pinned: pinnedSet.has(p.id) };
  });

  if (orderMap.size > 0) {
    merged.sort(
      (a, b) =>
        (orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER)
    );
  }
  return merged;
}

export function filterSiteCatalog(entries: LdSiteEntry[], query: string): LdSiteEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((s) =>
    `${s.name} ${s.desc || ''} ${s.url} ${(s.keywords || []).join(' ')}`.toLowerCase().includes(q)
  );
}

export function addCustomSite(
  prefs: LdSitePreferences,
  input: {
    name: string;
    url: string;
    desc?: string;
    icon?: string;
    group?: LdSiteGroup;
    openInNewTab?: boolean;
    pinned?: boolean;
  }
): { next: LdSitePreferences; entry: LdSiteEntry } | { error: string } {
  const name = input.name.trim();
  if (!name) return { error: '请输入站点名称' };
  const safeUrl = sanitizeSiteUrl(input.url);
  if (!safeUrl) return { error: '请输入合法的 http(s) 或站内路径链接' };

  const entry: LdSiteEntry = {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: name.slice(0, 32),
    url: safeUrl,
    desc: (input.desc || '').trim().slice(0, 60) || undefined,
    icon: (input.icon || '🔗').trim().slice(0, 4) || '🔗',
    group: input.group || 'custom',
    openInNewTab: input.openInNewTab !== false,
    builtin: false,
  };

  return {
    entry,
    next: {
      ...prefs,
      customSites: [...prefs.customSites, entry],
      pinnedSiteIds: input.pinned
        ? [...new Set([...prefs.pinnedSiteIds, entry.id])]
        : prefs.pinnedSiteIds,
    },
  };
}

export function updateSiteItem(
  prefs: LdSitePreferences,
  id: string,
  patch: Partial<Pick<LdSiteEntry, 'name' | 'url' | 'desc' | 'icon' | 'group' | 'openInNewTab'>>
): { next: LdSitePreferences } | { error: string } {
  const clean = { ...patch };
  if (clean.name !== undefined) {
    clean.name = clean.name.trim().slice(0, 32);
    if (!clean.name) return { error: '站点名称不能为空' };
  }
  if (clean.url !== undefined) {
    const safe = sanitizeSiteUrl(clean.url);
    if (!safe) return { error: '请输入合法的 http(s) 或站内路径链接' };
    clean.url = safe;
  }
  if (clean.desc !== undefined) clean.desc = clean.desc.trim().slice(0, 60) || undefined;

  if (prefs.customSites.some((s) => s.id === id)) {
    return {
      next: {
        ...prefs,
        customSites: prefs.customSites.map((s) => (s.id === id ? { ...s, ...clean } : s)),
      },
    };
  }
  return {
    next: {
      ...prefs,
      siteOverrides: { ...prefs.siteOverrides, [id]: { ...(prefs.siteOverrides[id] || {}), ...clean } },
    },
  };
}

export function removeCustomSite(prefs: LdSitePreferences, id: string): LdSitePreferences {
  const siteOverrides = { ...prefs.siteOverrides };
  delete siteOverrides[id];
  return {
    ...prefs,
    customSites: prefs.customSites.filter((s) => s.id !== id),
    pinnedSiteIds: prefs.pinnedSiteIds.filter((x) => x !== id),
    hiddenSiteIds: prefs.hiddenSiteIds.filter((x) => x !== id),
    siteOrder: prefs.siteOrder.filter((x) => x !== id),
    siteOverrides,
  };
}

const toggleIn = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

export const toggleSitePin = (prefs: LdSitePreferences, id: string): LdSitePreferences => ({
  ...prefs,
  pinnedSiteIds: toggleIn(prefs.pinnedSiteIds, id),
});

export const toggleSiteHidden = (prefs: LdSitePreferences, id: string): LdSitePreferences => ({
  ...prefs,
  hiddenSiteIds: toggleIn(prefs.hiddenSiteIds, id),
});

export function moveSiteOrder(
  prefs: LdSitePreferences,
  allIds: string[],
  id: string,
  delta: -1 | 1
): LdSitePreferences {
  const cur = prefs.siteOrder.length > 0 ? [...prefs.siteOrder] : [...allIds];
  for (const itemId of allIds) if (!cur.includes(itemId)) cur.push(itemId);
  const i = cur.indexOf(id);
  const j = i + delta;
  if (i === -1 || j < 0 || j >= cur.length) return prefs;
  [cur[i], cur[j]] = [cur[j], cur[i]];
  return { ...prefs, siteOrder: cur };
}

export const resetSitePreferences = (): LdSitePreferences => ({
  customSites: [],
  hiddenSiteIds: [],
  pinnedSiteIds: [...DEFAULT_PINNED_SITE_IDS],
  siteOrder: [],
  siteOverrides: {},
});
