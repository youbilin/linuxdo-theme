import { render } from 'preact';
import { bootstrapLinuxDoTheme } from '@ld-shared/bootstrap/prepaint';
import {
  configureStorageNamespace,
  flushStorage,
  loadSettings,
  saveSettings,
} from '@ld-shared/services/storage';
import { configureThemeRuntime } from '@ld-shared/theme/runtime';
import { injectThemeStyles, joinCss } from '@ld-shared/theme/styles';
import { resolveStickerBases } from '@ld-shared/stickers/registry';
import {
  displayName,
  id,
  runtime as manifestRuntime,
  userscript,
  version,
} from '../theme.json';
import uiCss from '@ld-shared/ui/ui.css?inline';
import themeCss from './styles/theme.css?inline';
import { App } from './App';

// Single source of truth: every id/prefix/origin comes from theme.json.
// main.tsx contains no theme-specific literal, which is what lets a new theme
// be created by copying templates/theme without touching shared code.
const stickerBases = resolveStickerBases(userscript.rawBase);
const devStickerBase = import.meta.env.DEV
  ? `${new URL(import.meta.url).origin}/__ld_stickers`
  : undefined;

const runtime = {
  id,
  displayName,
  version,
  ...stickerBases,
  ...(devStickerBase ? { stickerCdnBase: devStickerBase } : {}),
  ...manifestRuntime,
};

configureThemeRuntime(runtime);
configureStorageNamespace(runtime.storagePrefix);

let currentUiCss = uiCss;
let currentThemeCss = themeCss;

bootstrapLinuxDoTheme({
  loadSettings,
  saveSettings,
  flushStorage,
  mountApp: (host) => {
    // Shared UI defaults first, theme overrides second: cascade order is the
    // only thing a theme needs to get right to restyle the settings panel.
    injectThemeStyles(joinCss(currentUiCss, currentThemeCss));
    render(<App />, host);
  },
});

// Live CSS hot-swap during `npm run dev:theme` without reloading the forum page.
// Stripped automatically by Vite in production builds.
if (import.meta.hot) {
  import.meta.hot.accept(['@ld-shared/ui/ui.css?inline', './styles/theme.css?inline'], ([nextUi, nextTheme]) => {
    if (nextUi && typeof nextUi.default === 'string') currentUiCss = nextUi.default;
    if (nextTheme && typeof nextTheme.default === 'string') currentThemeCss = nextTheme.default;
    injectThemeStyles(joinCss(currentUiCss, currentThemeCss));
  });
}
