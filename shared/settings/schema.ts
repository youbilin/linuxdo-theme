/* ==========================================================================
   Settings Schema (Data-Driven Panel & Extension Configuration)
   - Single source of truth for all shared settings across Preact themes and
     the MV3 browser extension panel.
   ========================================================================== */

import type { LdSettings } from '../types/discourse';

export type SettingKind =
  | 'boolean'
  | 'select'
  | 'number'
  | 'range'
  | 'color'
  | 'text'
  | 'tags'
  | 'categories';

export interface SettingOption {
  value: string;
  label: string;
}

export interface SettingField {
  key: keyof LdSettings;
  label: string;
  hint?: string;
  kind: SettingKind;
  options?: SettingOption[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  group: SettingGroupId;
}

export type SettingGroupId =
  | 'appearance'
  | 'display'
  | 'content'
  | 'experience'
  | 'feed'
  | 'reading'
  | 'shortcuts'
  | 'theme';

export interface SettingGroup {
  id: SettingGroupId;
  label: string;
  hint?: string;
}

export const SETTING_GROUPS: SettingGroup[] = [
  { id: 'appearance', label: '外观', hint: '明暗模式与性能取舍' },
  { id: 'display', label: '摸鱼显示', hint: '隐藏头像/表情/图片、紧凑宽屏与字号微调' },
  { id: 'content', label: '内容治理', hint: '黑名单/备注、水贴折叠、关注词与过滤' },
  { id: 'reading', label: '阅读增强', hint: '灯箱、引用跳转、投票、水印与 FAB' },
  { id: 'feed', label: '信息流', hint: '列表显示与静默版块' },
  { id: 'experience', label: '多维体验', hint: '密度、布局、动效与强调色' },
  { id: 'shortcuts', label: '快捷键', hint: '动态全局快捷键配置' },
];

export const SETTING_FIELDS: SettingField[] = [
  // ── Appearance ──────────────────────────────────────────────────────────
  {
    key: 'theme',
    label: '明暗模式',
    kind: 'select',
    group: 'appearance',
    options: [
      { value: 'auto', label: '跟随系统' },
      { value: 'light', label: '浅色' },
      { value: 'dark', label: '深色' },
    ],
  },
  {
    key: 'lowMemoryMode',
    label: '省内存模式',
    hint: '关闭毛玻璃、悬停预取与大阴影',
    kind: 'boolean',
    group: 'appearance',
  },
  {
    key: 'showTopBarTrustLevel',
    label: '显示信任等级徽章',
    kind: 'boolean',
    group: 'appearance',
  },

  // ── Moyu / Display Optimization (urzeye) ───────────────────────────────
  {
    key: 'hideAvatars',
    label: '隐藏头像',
    hint: '快捷键 Q 随时切换',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'hideEmoji',
    label: '隐藏表情（替换为 [alt]）',
    hint: '保留语义文本，快捷键 W 切换',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'hidePostImages',
    label: '隐藏楼内图片（[图] 占位）',
    hint: '点击占位符临时展开单张图，快捷键 E 切换',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'hideUserTitles',
    label: '隐藏用户头衔与状态文案',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'hideSidebar',
    label: '隐藏侧边栏',
    hint: '快捷键 H 切换',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'hideTopicMap',
    label: '隐藏话题统计地图',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'compactMode',
    label: '紧凑模式',
    hint: '压缩列表行高与楼层间距',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'wideMode',
    label: '宽屏模式',
    kind: 'boolean',
    group: 'display',
  },
  {
    key: 'fontSizeOffset',
    label: '正文字号偏移',
    hint: '实时调整正文基准字号（-4 ~ +4 px）',
    kind: 'range',
    min: -4,
    max: 4,
    step: 0.5,
    unit: 'px',
    group: 'display',
  },
  {
    key: 'imageMaxWidth',
    label: '楼内图片最大宽度',
    hint: '0 表示不限制',
    kind: 'range',
    min: 0,
    max: 960,
    step: 40,
    unit: 'px',
    group: 'display',
  },

  // ── Content Governance (urzeye + czm15053) ─────────────────────────────
  {
    key: 'highlightOP',
    label: '高亮楼主',
    kind: 'boolean',
    group: 'content',
  },
  {
    key: 'opHighlightColor',
    label: '楼主高亮色',
    kind: 'color',
    group: 'content',
  },
  {
    key: 'onlyOP',
    label: '只看楼主',
    hint: '快捷键 R 随时切换',
    kind: 'boolean',
    group: 'content',
  },
  {
    key: 'banMode',
    label: '黑名单屏蔽模式',
    hint: '折叠占位可点击临时展开，彻底移除不占位',
    kind: 'select',
    group: 'content',
    options: [
      { value: 'hide', label: '折叠占位（可临时展开）' },
      { value: 'remove', label: '彻底隐藏移除' },
    ],
  },
  {
    key: 'blockedUsersLocal',
    label: '黑名单用户',
    hint: '输入用户名回车添加',
    kind: 'tags',
    placeholder: '输入用户名…',
    group: 'content',
  },
  {
    key: 'watchHighlightEnabled',
    label: '开启关注词高亮',
    hint: '命中话题左侧附微指示条，正文高亮显示',
    kind: 'boolean',
    group: 'content',
  },
  {
    key: 'watchKeywords',
    label: '关注词列表',
    hint: '输入关键词回车添加',
    kind: 'tags',
    placeholder: '输入关注词…',
    group: 'content',
  },
  {
    key: 'spamFilterEnabled',
    label: '开启水贴自动折叠',
    hint: '自动折叠短水回复与水贴词，支持点击就地展开',
    kind: 'boolean',
    group: 'content',
  },
  {
    key: 'spamMaxLength',
    label: '短水贴字数阈值',
    kind: 'number',
    min: 1,
    max: 60,
    step: 1,
    unit: '字',
    group: 'content',
  },
  {
    key: 'spamShortKeywords',
    label: '短回复水贴词库',
    kind: 'tags',
    placeholder: '添加短水词…',
    group: 'content',
  },
  {
    key: 'spamGlobalKeywords',
    label: '全局水贴词库',
    kind: 'tags',
    placeholder: '添加全局水贴词…',
    group: 'content',
  },

  // ── Reading & Interactions ─────────────────────────────────────────────
  {
    key: 'openTopicInNewTab',
    label: '新标签打开话题',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'enhancedImageViewer',
    label: '图片增强预览灯箱',
    hint: '支持缩放、拖拽、旋转与 ←/→ 切图',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'quoteJumpEnabled',
    label: '引用楼层点击跳转与返回栈',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'pollsEnabled',
    label: '内置话题投票交互',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'showFabTools',
    label: '显示右下角悬浮快捷钮（跳楼/回顶）',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'fabPosition',
    label: '悬浮快捷钮位置',
    kind: 'select',
    group: 'reading',
    options: [
      { value: 'right', label: '右下角' },
      { value: 'left', label: '左下角' },
    ],
  },
  {
    key: 'watermarkEnabled',
    label: '开启防窥屏幕水印',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'watermarkText',
    label: '水印文案',
    kind: 'text',
    placeholder: 'linux.do · 内部资料',
    group: 'reading',
  },
  {
    key: 'watermarkGap',
    label: '水印间距',
    kind: 'range',
    min: 120,
    max: 480,
    step: 20,
    unit: 'px',
    group: 'reading',
  },
  {
    key: 'watermarkOpacity',
    label: '水印透明度',
    kind: 'range',
    min: 0.02,
    max: 0.3,
    step: 0.01,
    group: 'reading',
  },
  {
    key: 'autoFoldLongCode',
    label: '自动折叠长代码块',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'topicSheetExpanded',
    label: '默认宽幅阅读',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'syncReadTimings',
    label: '同步阅读进度',
    hint: '按真实可见楼层上报 /topics/timings（影响 TL3 统计）',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'autoOpenCfVerify',
    label: '触发盾时自动新开页过盾',
    hint: '自动浏览触发 Cloudflare 时打开原站后台标签页验证，通过后自动关闭并续跑',
    kind: 'boolean',
    group: 'reading',
  },
  {
    key: 'defaultMdExportMode',
    label: 'Markdown 导出范围',
    kind: 'select',
    group: 'reading',
    options: [
      { value: 'op', label: '仅楼主' },
      { value: 'op-replies', label: '楼主 + 回复' },
      { value: 'all', label: '全部楼层' },
    ],
  },

  // ── Feed ───────────────────────────────────────────────────────────────
  {
    key: 'hidePinnedTopics',
    label: '隐藏置顶话题',
    kind: 'boolean',
    group: 'feed',
  },
  {
    key: 'hideReadTopics',
    label: '隐藏已读话题',
    kind: 'boolean',
    group: 'feed',
  },
  {
    key: 'pinnedCategoryIds',
    label: '顶栏固定版块',
    hint: '在信息流顶部直达',
    kind: 'categories',
    group: 'feed',
  },
  {
    key: 'mutedCategoryIds',
    label: '静默版块',
    hint: '这些版块的话题不会出现',
    kind: 'categories',
    group: 'feed',
  },

  // ── Experience Dimensions ──────────────────────────────────────────────
  {
    key: 'density',
    label: '信息密度',
    hint: '控制列表行距与呼吸感',
    kind: 'select',
    group: 'experience',
    options: [
      { value: 'compact', label: '紧凑（高密度）' },
      { value: 'comfortable', label: '标准（均衡）' },
      { value: 'spacious', label: '舒展（留白）' },
    ],
  },
  {
    key: 'layoutMode',
    label: '界面布局骨架',
    hint: '顶栏 / 左侧导轨 / 宽屏双栏工作台',
    kind: 'select',
    group: 'experience',
    options: [
      { value: 'topbar', label: '顶部导航' },
      { value: 'sidebar', label: '左侧导航栏' },
      { value: 'split', label: '宽屏双栏分屏' },
    ],
  },
  {
    key: 'readerMode',
    label: '话题阅读形态',
    hint: '切换右侧纸张浮层、居中聚焦或分屏并排',
    kind: 'select',
    group: 'experience',
    options: [
      { value: 'sheet', label: '右侧悬浮纸张' },
      { value: 'centered', label: '居中聚焦阅读' },
      { value: 'split', label: '并排分屏阅读' },
    ],
  },
  {
    key: 'motionProfile',
    label: '动效流畅档位',
    hint: '在丝滑弹簧与极致迅捷间切换',
    kind: 'select',
    group: 'experience',
    options: [
      { value: 'silky', label: '丝滑弹簧' },
      { value: 'snappy', label: '迅捷干脆' },
      { value: 'reduced', label: '极简无动效' },
    ],
  },
  {
    key: 'accentPreset',
    label: '主题强调色',
    hint: '明暗双模均通过 WCAG AA 对比度校验',
    kind: 'select',
    group: 'experience',
    options: [
      { value: 'theme', label: '主题默认' },
      { value: 'ocean', label: '海蓝' },
      { value: 'emerald', label: '翠绿' },
      { value: 'violet', label: '紫罗兰' },
      { value: 'amber', label: '琥珀' },
      { value: 'rose', label: '玫瑰' },
    ],
  },
  {
    key: 'fontScale',
    label: '正文字号缩放',
    kind: 'select',
    group: 'experience',
    options: [
      { value: 'sm', label: '精巧（14px）' },
      { value: 'md', label: '标准（15px）' },
      { value: 'lg', label: '舒适（16.5px）' },
    ],
  },

  // ── Shortcuts ──────────────────────────────────────────────────────────
  {
    key: 'dynamicShortcutsEnabled',
    label: '启用全局快捷键',
    hint: '输入框与编辑器内自动禁用',
    kind: 'boolean',
    group: 'shortcuts',
  },
];

export function fieldsForGroup(group: SettingGroupId): SettingField[] {
  return SETTING_FIELDS.filter((field) => field.group === group);
}

export interface SettingChange {
  key: keyof LdSettings;
  value: unknown;
}

export function applySettingChange(
  _settings: LdSettings,
  field: SettingField,
  raw: unknown
): Partial<LdSettings> {
  switch (field.kind) {
    case 'boolean':
      return { [field.key]: Boolean(raw) } as Partial<LdSettings>;
    case 'number':
    case 'range': {
      const value = Number(raw);
      if (!Number.isFinite(value)) return {};
      const min = field.min ?? value;
      const max = field.max ?? value;
      return { [field.key]: Math.min(max, Math.max(min, value)) } as Partial<LdSettings>;
    }
    case 'categories': {
      const ids = Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
      return { [field.key]: [...new Set(ids)] } as Partial<LdSettings>;
    }
    case 'tags': {
      const list = Array.isArray(raw)
        ? [...new Set(raw.map((s) => String(s).trim()).filter(Boolean))]
        : [];
      return { [field.key]: list } as Partial<LdSettings>;
    }
    case 'text':
    case 'color':
    case 'select':
    default:
      return { [field.key]: String(raw) } as Partial<LdSettings>;
  }
}

export function isChanged(settings: LdSettings, defaults: LdSettings, key: keyof LdSettings): boolean {
  const current = settings[key];
  const fallback = defaults[key];
  if (Array.isArray(current) && Array.isArray(fallback)) {
    return current.length !== fallback.length || current.some((v, i) => v !== fallback[i]);
  }
  return current !== fallback;
}
