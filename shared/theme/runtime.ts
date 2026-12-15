/* ==========================================================================
   Theme Runtime — the single place where a theme tells the shared SDK who it is
   - Shared services never hardcode a theme id, mount id, storage prefix or origin
   - `configureThemeRuntime()` runs once in each theme entry before bootstrapping
   ========================================================================== */

import type {
  LdAccentPreset,
  LdDensity,
  LdFontScale,
  LdLayoutMode,
  LdMotionProfile,
  LdReaderMode,
  LdSiteEntry,
  LdThemeSettingDef,
} from '../types/discourse';

export interface LdThemeBrand {
  name: string;
  logoSmall: string;
  logoFull: string;
}

export interface LdThemeDefaults {
  density?: LdDensity;
  layoutMode?: LdLayoutMode;
  readerMode?: LdReaderMode;
  motionProfile?: LdMotionProfile;
  accentPreset?: LdAccentPreset;
  fontScale?: LdFontScale;
}

export interface LdThemeRuntime {
  /** Stable theme id, also used as `themes/<id>` directory name. */
  id: string;
  displayName: string;
  version: string;
  /** Prefix for all generated CSS classes (`${classPrefix}-active`, ...). */
  classPrefix: string;
  /** DOM id of the host element the theme mounts into. */
  mountId: string;
  /** Prefix for GM_* / localStorage keys. */
  storagePrefix: string;
  /** `client_id` sent with native Discourse uploads. */
  uploadClientId: string;
  /** Origin used to resolve relative Discourse URLs. */
  siteOrigin: string;
  brand: LdThemeBrand;
  colors: { light: string; dark: string };
  menu: { toggleLabel: string };
  /** Style preset id declared at scaffold time (e.g. `glass`, `minimal`, `editorial`, `terminal`). */
  preset?: string;
  /** Enabled scaffold feature modules (`sites`, `search`, `reactions`, `composer`, `stickers`, `ecosystem`). */
  features?: string[];
  /** Theme-declared initial multi-dimensional defaults (density, layout, reader, motion, accent, fontScale). */
  defaults?: LdThemeDefaults;
  /** Optional extra sub-sites bundled by this theme in addition to the official LINUX DO catalog. */
  extraSites?: LdSiteEntry[];
  /** Built-in sticker pack ids enabled by this theme (from `assets/stickers/<id>`). */
  stickerPacks?: string[];
  /** Primary CDN base URL for built-in sticker assets (no trailing slash). */
  stickerCdnBase?: string;
  /** Fallback base URL when the primary CDN fails to load. */
  stickerFallbackBase?: string;
  /** Theme-specific declarative settings rendered in SettingsPanel "本主题" tab. */
  themeSettings?: LdThemeSettingDef[];
}

export const DEFAULT_LOGO_SMALL =
  'https://cdn3.ldstatic.com/original/4X/c/c/d/ccd8c210609d498cbeb3d5201d4c259348447562.png';

export const DEFAULT_LOGO_FULL =
  'https://cdn3.ldstatic.com/original/4X/d/1/4/d146c68151340881c884d95e0da4acdf369258c6.png';

export const DEFAULT_SITE_ORIGIN = 'https://linux.do';

/**
 * Neutral fallback runtime.
 *
 * Nothing theme-specific may live here: `configureThemeRuntime()` is the only
 * source of a theme's identity, and a placeholder id keeps a mis-ordered import
 * from silently inheriting another theme's prefixes or storage namespace.
 */
const BASE_RUNTIME: LdThemeRuntime = {
  id: 'unconfigured',
  displayName: 'Unconfigured Theme',
  version: '0.0.0',
  classPrefix: 'ld-theme',
  mountId: 'ld-theme-host',
  storagePrefix: 'ld_theme',
  uploadClientId: 'ld-theme',
  siteOrigin: DEFAULT_SITE_ORIGIN,
  brand: {
    name: 'LINUX DO',
    logoSmall: DEFAULT_LOGO_SMALL,
    logoFull: DEFAULT_LOGO_FULL,
  },
  colors: { light: '#f5f5f7', dark: '#0e0e10' },
  menu: { toggleLabel: '切换主题 / 原版界面' },
};

let current: LdThemeRuntime = { ...BASE_RUNTIME };

export type ThemeRuntimeInput = Partial<
  Omit<LdThemeRuntime, 'brand' | 'colors' | 'menu' | 'defaults'>
> & {
  id: string;
  brand?: Partial<LdThemeBrand>;
  colors?: Partial<LdThemeRuntime['colors']>;
  menu?: Partial<LdThemeRuntime['menu']>;
  /** Accepts widened strings from JSON imports (`import manifest from '../theme.json'`). */
  defaults?: {
    density?: string;
    layoutMode?: string;
    readerMode?: string;
    motionProfile?: string;
    accentPreset?: string;
    fontScale?: string;
  };
};

/**
 * Freezes the runtime config for this userscript. Called once from the theme
 * entry before any service performs a request or reads storage.
 */
export function configureThemeRuntime(input: ThemeRuntimeInput): LdThemeRuntime {
  current = {
    ...BASE_RUNTIME,
    ...(input as Partial<LdThemeRuntime>),
    id: input.id,
    brand: { ...BASE_RUNTIME.brand, ...(input.brand || {}) },
    colors: { ...BASE_RUNTIME.colors, ...(input.colors || {}) },
    menu: { ...BASE_RUNTIME.menu, ...(input.menu || {}) },
  };
  return current;
}

export function getThemeRuntime(): LdThemeRuntime {
  return current;
}

/** Resolves a Discourse-relative URL (`/uploads/...`, `//cdn...`) against the configured origin. */
export function siteUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('//')) return `https:${path}`;
  const origin = current.siteOrigin.replace(/\/+$/, '');
  if (path.startsWith('/')) return `${origin}${path}`;
  return `${origin}/${path}`;
}

/** Absolute URL for a topic, keeping the slug when we have one. */
export function topicUrl(slug: string | undefined | null, topicId: number): string {
  const safeSlug = slug && slug !== 'topic' ? encodeURIComponent(slug) : 'topic';
  return `${current.siteOrigin.replace(/\/+$/, '')}/t/${safeSlug}/${topicId}`;
}
