/* ==========================================================================
   Shared Feature Module Contract (inspired by urzeye/linuxdo-moyu)
   - Every cross-theme capability registers as a self-contained FeatureModule.
   - `signature(settings)` returns `null` when disabled or a deterministic key
     when enabled; the host only tears down & remounts a module when its own
     signature changes.
   - All DOM/timer/observer/style resources belong to the module's child Scope.
   ========================================================================== */

import type { DomAdapter } from '../runtime/dom-adapter';
import type { Scope } from '../runtime/scope';
import type { LdSettings } from '../types/discourse';

export type FeatureId =
  | 'display-optimize'
  | 'hide-emoji-text'
  | 'hide-image-placeholder'
  | 'ban-and-mark'
  | 'keyword-filter'
  | 'spam-filter'
  | 'keyword-highlight'
  | 'op-highlight'
  | 'open-in-new-tab'
  | 'image-lightbox'
  | 'watermark'
  | 'shortcuts'
  | 'quote-jump';

export interface FeatureCounts {
  hiddenTopics: number;
  hiddenPosts: number;
  collapsedSpam: number;
  highlightedMarks: number;
}

export interface FeatureCallbacks {
  onUpdateSettings?: (patch: Partial<LdSettings>) => void;
  onOpenSettings?: () => void;
  onToggleNative?: () => void;
  onJumpToPost?: (postNumber: number) => void;
  onToast?: (text: string, tone?: 'default' | 'success' | 'error' | 'warning') => void;
  onCountsChange?: (counts: FeatureCounts) => void;
}

export interface FeatureModuleContext {
  scope: Scope;
  root: Element;
  adapter: DomAdapter;
  settings: LdSettings;
  getSettings: () => LdSettings;
  callbacks: FeatureCallbacks;
  reportCount: (partial: Partial<FeatureCounts>) => void;
}

export interface FeatureInstance {
  /** Called on mount and whenever the single shared coalesced observer sees new nodes. */
  scan?: (root: Element) => void;
}

export interface FeatureModule {
  id: FeatureId;
  /** Returns null when disabled; otherwise a deterministic signature string. */
  signature: (settings: LdSettings) => string | null;
  /** Mounts the feature into its dedicated child scope. */
  mount: (ctx: FeatureModuleContext) => FeatureInstance | void;
}

export function emptyFeatureCounts(): FeatureCounts {
  return {
    hiddenTopics: 0,
    hiddenPosts: 0,
    collapsedSpam: 0,
    highlightedMarks: 0,
  };
}
