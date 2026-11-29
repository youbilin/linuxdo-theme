import { useEffect, useState } from 'preact/hooks';
import type { LdSettings } from '../types/discourse';
import { resolveTheme } from '../router/routes';
import { configureCacheMode } from '../services/discourse-api';

/**
 * Keeps three pieces of global chrome in sync with settings:
 *   1. `data-ld-theme` on <html> (pre-paint background + scrollbar colors)
 *   2. the resolved light/dark value handed to the app shell
 *   3. `ld-low-memory` for the no-blur / no-shadow mode
 *
 * The media query listener only exists while the mode is `auto`, so switching
 * to an explicit theme cannot leave a stale listener behind.
 */
export function useThemeMode(settings: LdSettings): 'light' | 'dark' {
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolveTheme(settings.theme));

  useEffect(() => {
    const apply = () => {
      const next = resolveTheme(settings.theme);
      setResolved(next);
      document.documentElement.setAttribute('data-ld-theme', next);
    };
    apply();
    if (settings.theme !== 'auto' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);

  useEffect(() => {
    configureCacheMode(Boolean(settings.lowMemoryMode));
    document.documentElement.classList.toggle('ld-low-memory', Boolean(settings.lowMemoryMode));
  }, [settings.lowMemoryMode]);

  return resolved;
}
