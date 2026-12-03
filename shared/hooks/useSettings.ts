import { useCallback, useMemo, useRef, useState } from 'preact/hooks';
import type { LdSettings } from '../types/discourse';
import { flushStorage, getDefaultSettings, loadSettings, saveSettings } from '../services/storage';

export interface SettingsController {
  settings: LdSettings;
  /** Writes go to the in-memory authority and queue a batched flush. */
  update: (patch: Partial<LdSettings>) => void;
  reset: () => void;
  /** Stable ref for callbacks that must not re-subscribe. */
  settingsRef: { current: LdSettings };
  /** True when anything differs from the theme's effective default settings. */
  dirty: boolean;
}

/**
 * Settings state for a theme shell.
 *
 * The old scaffold called `useState(() => loadSettings())` and wrote through
 * `saveSettings` inside the updater, which duplicated the storage module's
 * batching and lost writes when two components patched in the same tick. This
 * hook keeps one authority and exposes a single `update`.
 */
export function useSettings(): SettingsController {
  const [settings, setSettings] = useState<LdSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const update = useCallback((patch: Partial<LdSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    const next = getDefaultSettings();
    saveSettings(next);
    flushStorage();
    setSettings(next);
  }, []);

  const dirty = useMemo(() => {
    const defaults = getDefaultSettings();
    return (Object.keys(defaults) as Array<keyof LdSettings>).some((key) => {
      const a = settings[key];
      const b = defaults[key];
      if (Array.isArray(a) && Array.isArray(b)) {
        return a.length !== b.length || a.some((v, i) => v !== b[i]);
      }
      if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
        return JSON.stringify(a) !== JSON.stringify(b);
      }
      return a !== b;
    });
  }, [settings]);

  return { settings, update, reset, settingsRef, dirty };
}
