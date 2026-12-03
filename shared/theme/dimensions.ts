/* ==========================================================================
   Runtime Multi-Dimensional Experience System
   Single source of truth for orthogonal UX dimensions shared by every theme:
     - density       : compact | comfortable | spacious
     - layoutMode    : topbar | sidebar | split
     - readerMode    : sheet | centered | split
     - motionProfile : silky | snappy | reduced
     - accentPreset  : theme | ocean | emerald | violet | amber | rose
     - fontScale     : sm | md | lg

   Accent palettes are applied purely via CSS custom properties in
   `shared/ui/dimensions.css` (`--ld-dim-accent*`), so flipping `data-theme`
   never leaves stale inline styles behind.
   ========================================================================== */

import type {
  LdAccentPreset,
  LdDensity,
  LdFontScale,
  LdLayoutMode,
  LdMotionProfile,
  LdReaderMode,
  LdSettings,
} from '../types/discourse';

export interface AccentPaletteMeta {
  id: Exclude<LdAccentPreset, 'theme'>;
  label: string;
  swatch: string;
}

export const ACCENT_PALETTES: AccentPaletteMeta[] = [
  { id: 'ocean', label: '海蓝', swatch: '#0071e3' },
  { id: 'emerald', label: '翠绿', swatch: '#137a3b' },
  { id: 'violet', label: '紫罗兰', swatch: '#6d28d9' },
  { id: 'amber', label: '琥珀', swatch: '#a85500' },
  { id: 'rose', label: '玫瑰', swatch: '#c81e4a' },
];

export const DENSITY_VALUES: readonly LdDensity[] = ['compact', 'comfortable', 'spacious'];
export const LAYOUT_VALUES: readonly LdLayoutMode[] = ['topbar', 'sidebar', 'split'];
export const READER_VALUES: readonly LdReaderMode[] = ['sheet', 'centered', 'split'];
export const MOTION_VALUES: readonly LdMotionProfile[] = ['silky', 'snappy', 'reduced'];
export const ACCENT_VALUES: readonly LdAccentPreset[] = [
  'theme',
  'ocean',
  'emerald',
  'violet',
  'amber',
  'rose',
];
export const FONT_SCALE_VALUES: readonly LdFontScale[] = ['sm', 'md', 'lg'];

export function isValidDimension<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/** Stamps active runtime dimensions onto `[data-ld-theme-root]`. */
export function getDimensionAttributes(
  settings: Pick<
    LdSettings,
    'density' | 'layoutMode' | 'readerMode' | 'motionProfile' | 'accentPreset' | 'fontScale'
  >
): Record<string, string> {
  return {
    'data-density': settings.density,
    'data-layout': settings.layoutMode,
    'data-reader-mode': settings.readerMode,
    'data-motion': settings.motionProfile,
    'data-accent': settings.accentPreset,
    'data-font-scale': settings.fontScale,
  };
}
