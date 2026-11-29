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
import tokensCss from './styles/tokens.css?inline';
import shellCss from './styles/shell.css?inline';
import { App } from './App';

declare function GM_addStyle(css: string): void;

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
  const fullCss = `${tokensCss}\n${shellCss}`;
  if (document.getElementById(STYLE_MARKER_ID)) return;
  try {
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(fullCss);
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
  style.textContent = fullCss;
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
