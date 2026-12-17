import { useEffect, useState } from 'preact/hooks';
import type { LdSettings } from '../types/discourse';
import { resolveTheme } from '../router/routes';
import { configureCacheMode } from '../services/discourse-api';
import { themeRootElement } from '../theme/dom';

/**
 * Keeps global chrome and multi-dimensional runtime attributes in sync:
 *   1. `data-ld-theme` on <html> (pre-paint background + scrollbar colors)
 *   2. the resolved light/dark value handed to the app shell
 *   3. `ld-low-memory` for the no-blur / no-shadow mode
 *   4. runtime dimensions (`data-density`, `data-motion`, `data-accent`,
 *      `data-font-scale`, `data-layout`, `data-reader-mode`)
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

  // Guard against hidden native Discourse `discourse/reader-mode` mutating `body.classList`
  // while a custom theme owns the viewport.
  useEffect(() => {
    const body = document.body;
    if (!body) return;
    const strip = () => {
      if (body.classList.contains('reader-mode') || body.classList.contains('reader-mode-transitioning')) {
        body.classList.remove('reader-mode', 'reader-mode-transitioning');
      }
    };
    strip();
    const obs = new MutationObserver(strip);
    obs.observe(body, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const root = themeRootElement();
    if (!root) return;
    root.setAttribute('data-density', settings.density);
    root.setAttribute('data-layout', settings.layoutMode);
    root.setAttribute('data-reader-mode', settings.readerMode);
    root.setAttribute('data-motion', settings.motionProfile);
    root.setAttribute('data-accent', settings.accentPreset);
    root.setAttribute('data-font-scale', settings.fontScale);
  }, [
    settings.density,
    settings.layoutMode,
    settings.readerMode,
    settings.motionProfile,
    settings.accentPreset,
    settings.fontScale,
  ]);

  return resolved;
}
