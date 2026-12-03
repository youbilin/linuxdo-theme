/* ==========================================================================
   Settings schema
   `LdSettings` has 17 fields but a scaffolded theme only read three of them, so
   most of the model was dead weight. This file describes each setting once
   (label, kind, range, grouping) so themes can render a real panel from data
   instead of hand-writing 400 lines of markup per theme.
   ========================================================================== */

import type { LdSettings } from '../types/discourse';

export type SettingKind = 'boolean' | 'select' | 'number' | 'categories';

export interface SettingOption {
  value: string;
  label: string;
}

export interface SettingField {
  key: keyof LdSettings;
  label: string;
  hint?: string;
  kind: SettingKind;
  /** `select` only. */
  options?: SettingOption[];
  /** `number` only. */
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  group: SettingGroupId;
}

export type SettingGroupId = 'appearance' | 'experience' | 'feed' | 'reading' | 'notifications';

export interface SettingGroup {
  id: SettingGroupId;
  label: string;
  hint?: string;
}

export const SETTING_GROUPS: SettingGroup[] = [
  { id: 'appearance', label: '外观', hint: '主题模式与性能取舍' },
  { id: 'experience', label: '多维体验', hint: '密度、布局形态、动效与强调色' },
  { id: 'feed', label: '信息流', hint: '列表里显示什么、隐藏什么' },
  { id: 'reading', label: '阅读', hint: '打开话题时的默认行为' },
  { id: 'notifications', label: '通知', hint: '未读轮询节奏' },
];

export const SETTING_FIELDS: SettingField[] = [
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
    key: 'hideClosedTopics',
    label: '隐藏已关闭话题',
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
    hint: '上报 /topics/timings，影响 TL3 统计',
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
  {
    key: 'pollUnreadSeconds',
    label: '未读轮询间隔',
    kind: 'number',
    group: 'notifications',
    min: 30,
    max: 600,
    step: 30,
    unit: '秒',
  },
];

/** Fields for one group, in declaration order. */
export function fieldsForGroup(group: SettingGroupId): SettingField[] {
  return SETTING_FIELDS.filter((field) => field.group === group);
}

export interface SettingChange {
  key: keyof LdSettings;
  value: unknown;
}

/** Applies one field's new value, coercing per `kind`. */
export function applySettingChange(
  settings: LdSettings,
  field: SettingField,
  raw: unknown
): Partial<LdSettings> {
  switch (field.kind) {
    case 'boolean':
      return { [field.key]: Boolean(raw) } as Partial<LdSettings>;
    case 'number': {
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
    case 'select':
    default:
      return { [field.key]: String(raw) } as Partial<LdSettings>;
  }
}

/** True when the value differs from the field's default, for a "changed" dot. */
export function isChanged(settings: LdSettings, defaults: LdSettings, key: keyof LdSettings): boolean {
  const current = settings[key];
  const fallback = defaults[key];
  if (Array.isArray(current) && Array.isArray(fallback)) {
    return current.length !== fallback.length || current.some((v, i) => v !== fallback[i]);
  }
  return current !== fallback;
}
