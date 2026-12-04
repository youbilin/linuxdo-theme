/* ==========================================================================
   Multi-Dimensional Scaffold Presets for `npm run theme:create`
   Combines orthogonal dimensions:
     - preset   : glass | minimal | editorial | terminal
     - layout   : topbar | sidebar | split
     - reader   : sheet | centered | split
     - density  : compact | comfortable | spacious
     - motion   : silky | snappy | reduced
     - accent   : theme | ocean | emerald | violet | amber | rose
     - features : sites, search, reactions, composer, stickers, ecosystem

   Every light + dark palette here is WCAG AA (>= 4.5:1) compliant.
   ========================================================================== */

export const STYLE_PRESETS = {
  glass: {
    label: 'Liquid Glass（通透毛玻璃，大圆角现代感）',
    lightBg: '#f5f5f7',
    darkBg: '#0e0e10',
    lightSurface: '#ffffff',
    darkSurface: '#1c1c1e',
    lightAccent: '#0071e3',
    lightAccentInk: '#0055ad',
    lightAccentFill: '#0066cc',
    darkAccent: '#409cff',
    darkAccentInk: '#7cc0ff',
    darkAccentFill: '#0a6ed1',
    radius: '16px',
    fontStack:
      "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif",
    headerBlur: 'saturate(180%) blur(20px)',
  },
  minimal: {
    label: 'Swiss Minimal（极简克制，干脆细线与低阴影）',
    lightBg: '#f8f9fa',
    darkBg: '#111214',
    lightSurface: '#ffffff',
    darkSurface: '#191b1f',
    lightAccent: '#2563eb',
    lightAccentInk: '#1d4ed8',
    lightAccentFill: '#1d4ed8',
    darkAccent: '#60a5fa',
    darkAccentInk: '#93c5fd',
    darkAccentFill: '#1d4ed8',
    radius: '10px',
    fontStack:
      "Inter, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif",
    headerBlur: 'saturate(140%) blur(12px)',
  },
  editorial: {
    label: 'Editorial Paper（暖纸张阅读风，衬线标题质感）',
    lightBg: '#faf8f5',
    darkBg: '#141312',
    lightSurface: '#ffffff',
    darkSurface: '#1f1d1b',
    lightAccent: '#a85500',
    lightAccentInk: '#8c4400',
    lightAccentFill: '#9c4b00',
    darkAccent: '#fbbf24',
    darkAccentInk: '#fcd34d',
    darkAccentFill: '#a15000',
    radius: '12px',
    fontStack:
      "'Noto Serif SC', 'Songti SC', Georgia, -apple-system, BlinkMacSystemFont, 'PingFang SC', serif",
    headerBlur: 'saturate(130%) blur(14px)',
  },
  terminal: {
    label: 'Terminal Hacker（高对比极客风，等宽韵律）',
    lightBg: '#f2f6f4',
    darkBg: '#0a0f0d',
    lightSurface: '#ffffff',
    darkSurface: '#121a17',
    lightAccent: '#137a3b',
    lightAccentInk: '#0e602e',
    lightAccentFill: '#137a3b',
    darkAccent: '#34d399',
    darkAccentInk: '#6ee7b7',
    darkAccentFill: '#0f7a44',
    radius: '6px',
    fontStack:
      "'JetBrains Mono', 'SF Mono', ui-monospace, Menlo, 'PingFang SC', 'Noto Sans SC', monospace",
    headerBlur: 'saturate(120%) blur(10px)',
  },
};

export const LAYOUT_MODES = ['topbar', 'sidebar', 'split'];
export const READER_MODES = ['sheet', 'centered', 'split'];
export const DENSITY_MODES = ['compact', 'comfortable', 'spacious'];
export const MOTION_PROFILES = ['silky', 'snappy', 'reduced'];
export const ACCENT_PRESETS = ['theme', 'ocean', 'emerald', 'violet', 'amber', 'rose'];
export const FONT_SCALES = ['sm', 'md', 'lg'];

export const ALL_FEATURES = ['sites', 'search', 'reactions', 'composer', 'stickers', 'ecosystem'];
export const DEFAULT_FEATURES = ['sites', 'search', 'reactions', 'composer'];
export const MINIMAL_FEATURES = ['sites', 'reactions'];

export function parseFeaturesArg(raw) {
  if (!raw) return [...DEFAULT_FEATURES];
  const clean = raw.trim().toLowerCase();
  if (clean === 'all') return [...ALL_FEATURES];
  if (clean === 'minimal' || clean === 'none') return [...MINIMAL_FEATURES];
  const list = clean
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const invalid = list.filter((f) => !ALL_FEATURES.includes(f));
  if (invalid.length > 0) {
    throw new Error(
      `未知功能模块: ${invalid.join(', ')}。可选值: ${ALL_FEATURES.join(', ')} | all | minimal`
    );
  }
  return [...new Set(list)];
}

export function formatDimensionsTable() {
  const lines = [
    '可用多维脚手架参数：',
    '',
    '  1. 视觉风格预设 (--preset=<name>，默认 glass):',
    ...Object.entries(STYLE_PRESETS).map(([k, v]) => `     - ${k.padEnd(10)} ${v.label}`),
    '',
    `  2. 布局骨架 (--layout=<mode>，默认 topbar): ${LAYOUT_MODES.join(' | ')}`,
    `  3. 阅读形态 (--reader=<mode>，默认随 layout): ${READER_MODES.join(' | ')}`,
    `  4. 列表密度 (--density=<mode>，默认 comfortable): ${DENSITY_MODES.join(' | ')}`,
    `  5. 动效档位 (--motion=<mode>，默认 silky): ${MOTION_PROFILES.join(' | ')}`,
    `  6. 强调色系 (--accent=<name>，默认 theme): ${ACCENT_PRESETS.join(' | ')}`,
    `  7. 正文字号 (--font-scale=<size>，默认 md): ${FONT_SCALES.join(' | ')}`,
    `  8. 功能模块 (--features=<a,b|all|minimal>，默认 ${DEFAULT_FEATURES.join(',')}):`,
    '     - sites      官方全量 LINUX DO 子站聚合面板 + 自定义跳转管理',
    '     - search     ⌘K / / 全局快速搜索（本地 + 远程 + 子站直达）',
    '     - reactions  Discourse 表情回应条（含自定义表情图片）',
    '     - composer   阅读浮层内置快捷回复框（支持 Ctrl+Enter）',
    '     - stickers   启用仓库内置表情包与自定义贴纸栏',
    '     - ecosystem  自动声明 credit.linux.do / connect.linux.do 跨域权限',
  ];
  return lines.join('\n');
}
