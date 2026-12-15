/* ==========================================================================
   FeatureHost — Unified Plugin Host & Preact Hook
   - Runs ALL shared feature modules with exact per-module signature diffing.
   - Each enabled feature owns its own child `Scope`; toggling feature A NEVER
     disposes or remounts feature B, and disabling any feature cleans up 100%
     of its styles, listeners, observers, timers, and DOM markers.
   - Shares ONE rAF-coalesced MutationObserver across all scanning features.
   ========================================================================== */

import { useEffect, useRef, useState } from 'preact/hooks';
import { createCoalescedObserver, PREACT_DOM_ADAPTER, type DomAdapter } from '../runtime/dom-adapter';
import { Scope } from '../runtime/scope';
import type { LdSettings } from '../types/discourse';
import { banAndMarkFeature } from './ban-and-mark';
import {
  displayOptimizeFeature,
  hideEmojiTextFeature,
  hideImagePlaceholderFeature,
  opHighlightFeature,
} from './display-optimize';
import { imageLightboxFeature } from './image-lightbox';
import { keywordFilterFeature } from './keyword-filter';
import { keywordHighlightFeature } from './keyword-highlight';
import { openInNewTabFeature } from './open-in-new-tab';
import { quoteJumpFeature } from './quote-jump';
import { shortcutsFeature } from './shortcuts';
import { spamFilterFeature } from './spam-filter';
import {
  emptyFeatureCounts,
  type FeatureCallbacks,
  type FeatureCounts,
  type FeatureId,
  type FeatureInstance,
  type FeatureModule,
} from './types';
import { watermarkFeature } from './watermark';

export const BUILTIN_FEATURE_MODULES: readonly FeatureModule[] = [
  displayOptimizeFeature,
  hideEmojiTextFeature,
  hideImagePlaceholderFeature,
  banAndMarkFeature,
  keywordFilterFeature,
  spamFilterFeature,
  keywordHighlightFeature,
  opHighlightFeature,
  openInNewTabFeature,
  imageLightboxFeature,
  watermarkFeature,
  shortcutsFeature,
  quoteJumpFeature,
];

interface ActiveModuleState {
  signature: string;
  scope: Scope;
  instance: FeatureInstance | null;
}

export interface FeatureHostHandle {
  reconcile: (nextSettings: LdSettings) => void;
  rescan: () => void;
  getCounts: () => FeatureCounts;
  dispose: () => void;
}

export function mountFeatureHost(options: {
  root: Element;
  initialSettings: LdSettings;
  adapter?: DomAdapter;
  modules?: readonly FeatureModule[];
  callbacks?: FeatureCallbacks;
  parentScope?: Scope;
}): FeatureHostHandle {
  const hostScope = options.parentScope ? options.parentScope.child() : new Scope();
  const adapter = options.adapter || PREACT_DOM_ADAPTER;
  const modules = options.modules || BUILTIN_FEATURE_MODULES;
  const callbacks = options.callbacks || {};

  let currentSettings = options.initialSettings;
  const active = new Map<FeatureId, ActiveModuleState>();
  const counts: FeatureCounts = emptyFeatureCounts();

  const reportCount = (partial: Partial<FeatureCounts>) => {
    let changed = false;
    for (const key of Object.keys(partial) as Array<keyof FeatureCounts>) {
      const nextVal = partial[key];
      if (typeof nextVal === 'number' && counts[key] !== nextVal) {
        counts[key] = nextVal;
        changed = true;
      }
    }
    if (changed) callbacks.onCountsChange?.({ ...counts });
  };

  const rescan = () => {
    if (hostScope.disposed) return;
    for (const entry of active.values()) {
      entry.instance?.scan?.(options.root);
    }
  };

  const reconcile = (nextSettings: LdSettings) => {
    if (hostScope.disposed) return;
    currentSettings = nextSettings;
    let mountedAnyScanner = false;

    for (const mod of modules) {
      const wanted = mod.signature(currentSettings);
      const existing = active.get(mod.id);

      // Exact signature match: untouched! Zero churn, zero observer restart.
      if (existing && existing.signature === wanted) {
        continue;
      }

      // Tear down old child scope cleanly before remounting or leaving off.
      if (existing) {
        existing.scope.dispose();
        active.delete(mod.id);
      }

      if (wanted === null) continue;

      const childScope = hostScope.child();
      try {
        const inst =
          mod.mount({
            scope: childScope,
            root: options.root,
            adapter,
            settings: currentSettings,
            getSettings: () => currentSettings,
            callbacks,
            reportCount,
          }) || null;
        active.set(mod.id, { signature: wanted, scope: childScope, instance: inst });
        if (inst?.scan) {
          inst.scan(options.root);
          mountedAnyScanner = true;
        }
      } catch (err) {
        childScope.dispose();
        console.error(`[features] failed to mount ${mod.id}`, err);
      }
    }

    if (mountedAnyScanner) {
      callbacks.onCountsChange?.({ ...counts });
    }
  };

  // Single shared coalesced MutationObserver for ALL DOM-scanning feature modules.
  createCoalescedObserver(hostScope, options.root, rescan, 120);
  reconcile(currentSettings);

  return {
    reconcile,
    rescan,
    getCounts: () => ({ ...counts }),
    dispose: () => hostScope.dispose(),
  };
}

/**
 * One-line Preact hook enabling ALL shared features inside any Preact theme.
 * Pass the theme root ref (`data-ld-theme-root`), current `settings`, and callbacks.
 */
export function useFeatureHost(
  rootRef: { current: HTMLElement | null },
  settings: LdSettings,
  callbacks: FeatureCallbacks,
  adapter: DomAdapter = PREACT_DOM_ADAPTER
): FeatureCounts {
  const [counts, setCounts] = useState<FeatureCounts>(emptyFeatureCounts);
  const hostRef = useRef<FeatureHostHandle | null>(null);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const host = mountFeatureHost({
      root,
      initialSettings: settings,
      adapter,
      callbacks: {
        onUpdateSettings: (patch) => cbRef.current.onUpdateSettings?.(patch),
        onOpenSettings: () => cbRef.current.onOpenSettings?.(),
        onToggleNative: () => cbRef.current.onToggleNative?.(),
        onJumpToPost: (n) => cbRef.current.onJumpToPost?.(n),
        onToast: (t, tone) => cbRef.current.onToast?.(t, tone),
        onCountsChange: (c) => {
          setCounts(c);
          cbRef.current.onCountsChange?.(c);
        },
      },
    });
    hostRef.current = host;
    return () => {
      host.dispose();
      hostRef.current = null;
    };
  }, [adapter]);

  useEffect(() => {
    hostRef.current?.reconcile(settings);
  }, [settings]);

  return counts;
}
