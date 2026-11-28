import { render } from 'preact';
import { bootstrapLinuxDoTheme } from '@ld-shared/bootstrap/prepaint';
import { configureStorageNamespace, loadSettings, saveSettings } from '@ld-shared/services/storage';
import tokensCss from './styles/tokens.css?inline';
import shellCss from './styles/shell.css?inline';
import { App } from './App';

declare function GM_addStyle(css: string): void;

configureStorageNamespace('ld_apple');

function injectStyles(): void {
  const fullCss = `${tokensCss}\n${shellCss}`;
  if (document.getElementById('ld-apple-ui-styles')) return;
  try {
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(fullCss);
      const marker = document.createElement('meta');
      marker.id = 'ld-apple-ui-styles';
      (document.head || document.documentElement)?.appendChild(marker);
      return;
    }
  } catch {
    // fallback
  }
  const style = document.createElement('style');
  style.id = 'ld-apple-ui-styles';
  style.textContent = fullCss;
  (document.head || document.documentElement)?.appendChild(style);
}

bootstrapLinuxDoTheme({
  classPrefix: 'ld-apple',
  mountId: 'ld-apple-host',
  lightBg: '#f5f5f7',
  darkBg: '#0e0e10',
  menuToggleLabel: '切换 LINUX DO Apple UI / 原版界面',
  loadSettings,
  saveSettings,
  mountApp: (host) => {
    injectStyles();
    render(<App />, host);
  },
});
