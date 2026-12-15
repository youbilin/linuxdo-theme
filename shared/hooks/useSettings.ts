import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LdSettings } from '../types/discourse';
import {
  flushStorage,
  getDefaultSettings,
  loadSettings,
  resetSettingsPreserveLists,
  saveSettings,
  subscribeExternalSettings,
} from '../services/storage';

export interface SettingsController {
  settings: LdSettings;
  /** Writes go to the in-memory authority and queue a batched flush. */
  update: (patch: Partial<LdSettings>) => void;
  /** Resets preferences while keeping blacklist, remarks, keyword rules & watch words. */
  reset: () => void;
  /** Full reset including user lists. */
  resetAll: () => void;
  /** Stable ref for callbacks that must not re-subscribe. */
  settingsRef: { current: LdSettings };
  /** True when anything differs from the theme's effective default settings. */
  dirty: boolean;
}

export function useSettings(): SettingsController {
  const [settings, setSettings] = useState<LdSettings>(() => loadSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(
    () =>
      subscribeExternalSettings((next) => {
        setSettings((prev) => {
          if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
          return next;
        });
      }),
    []
  );

  const update = useCallback((patch: Partial<LdSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setSettings((prev) => {
      const next = resetSettingsPreserveLists(prev);
      saveSettings(next);
      flushStorage();
      return next;
    });
  }, []);

  const resetAll = useCallback(() => {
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

  return { settings, update, reset, resetAll, settingsRef, dirty };
}
