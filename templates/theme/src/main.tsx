import { render } from 'preact';
import { bootstrapLinuxDoTheme } from '@ld-shared/bootstrap/prepaint';
import {
  configureStorageNamespace,
  flushStorage,
  loadSettings,
  saveSettings,
} from '@ld-shared/services/storage';
import { configureThemeRuntime } from '@ld-shared/theme/runtime';
import manifest from '../theme.json';
import themeCss from './styles/theme.css?inline';
import { App } from './App';

declare function GM_addStyle(css: string): void;

// Single source of truth: every id/prefix/origin comes from theme.json.
// main.tsx contains no theme-specific literal, which is what lets a new theme
// be created by copying templates/theme without touching shared code.
const runtime = {
  id: manifest.id,
  displayName: manifest.displayName,
  version: manifest.version,
  ...manifest.runtime,
};

configureThemeRuntime(runtime);
configureStorageNamespace(runtime.storagePrefix);

const STYLE_MARKER_ID = `${runtime.classPrefix}-ui-styles`;

function injectStyles(): void {
  if (document.getElementById(STYLE_MARKER_ID)) return;
  try {
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(themeCss);
      const marker = document.createElement('meta');
      marker.id = STYLE_MARKER_ID;
      (document.head || document.documentElement)?.appendChild(marker);
      return;
    }
  } catch {
    // fall through to <style>
  }
  const style = document.createElement('style');
  style.id = STYLE_MARKER_ID;
  style.textContent = themeCss;
  (document.head || document.documentElement)?.appendChild(style);
}

bootstrapLinuxDoTheme({
  loadSettings,
  saveSettings,
  flushStorage,
  mountApp: (host) => {
    injectStyles();
    render(<App />, host);
  },
});
