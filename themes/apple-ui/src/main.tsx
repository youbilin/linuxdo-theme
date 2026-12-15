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
import communityPagesCss from '@ld-shared/ui/community-pages.css?inline';
import dimensionsCss from '@ld-shared/ui/dimensions.css?inline';
import emojiBarCss from '@ld-shared/ui/emoji-bar.css?inline';
import markdownComposerCss from '@ld-shared/ui/markdown-composer.css?inline';
import siteLauncherCss from '@ld-shared/ui/site-launcher.css?inline';
import {
  displayName,
  id,
  runtime as manifestRuntime,
  userscript,
  version,
} from '../theme.json';
import tokensCss from './styles/tokens.css?inline';
import shellCss from './styles/shell.css?inline';
import { App } from './App';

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

let currentTokensCss = tokensCss;
let currentDimensionsCss = dimensionsCss;
let currentEmojiBarCss = emojiBarCss;
let currentMarkdownComposerCss = markdownComposerCss;
let currentSiteLauncherCss = siteLauncherCss;
let currentCommunityPagesCss = communityPagesCss;
let currentShellCss = shellCss;

export function mountTheme(host: HTMLElement): () => void {
  configureThemeRuntime(runtime);
  configureStorageNamespace(runtime.storagePrefix);
  const styleHandle = injectThemeStyles(
    joinCss(
      currentTokensCss,
      currentDimensionsCss,
      currentEmojiBarCss,
      currentMarkdownComposerCss,
      currentSiteLauncherCss,
      currentCommunityPagesCss,
      currentShellCss
    )
  );
  document.documentElement.classList.add(`${runtime.classPrefix}-active`);
  render(<App />, host);
  return () => {
    render(null, host);
    styleHandle.node?.remove();
    document.documentElement.classList.remove(`${runtime.classPrefix}-active`);
  };
}

if (!(globalThis as { __LD_EXTENSION_MODE__?: boolean }).__LD_EXTENSION_MODE__) {
  configureThemeRuntime(runtime);
  configureStorageNamespace(runtime.storagePrefix);

  bootstrapLinuxDoTheme({
    loadSettings,
    saveSettings,
    flushStorage,
    mountApp: (host) => {
      injectThemeStyles(
        joinCss(
          currentTokensCss,
          currentDimensionsCss,
          currentEmojiBarCss,
          currentMarkdownComposerCss,
          currentSiteLauncherCss,
          currentCommunityPagesCss,
          currentShellCss
        )
      );
      render(<App />, host);
    },
  });
}

if (import.meta.hot) {
  import.meta.hot.accept(
    [
      './styles/tokens.css?inline',
      '@ld-shared/ui/dimensions.css?inline',
      '@ld-shared/ui/emoji-bar.css?inline',
      '@ld-shared/ui/markdown-composer.css?inline',
      '@ld-shared/ui/site-launcher.css?inline',
      '@ld-shared/ui/community-pages.css?inline',
      './styles/shell.css?inline',
    ],
    ([nextTokens, nextDims, nextEmoji, nextMarkdown, nextSites, nextPages, nextShell]) => {
      if (nextTokens && typeof nextTokens.default === 'string') currentTokensCss = nextTokens.default;
      if (nextDims && typeof nextDims.default === 'string') currentDimensionsCss = nextDims.default;
      if (nextEmoji && typeof nextEmoji.default === 'string') currentEmojiBarCss = nextEmoji.default;
      if (nextMarkdown && typeof nextMarkdown.default === 'string') currentMarkdownComposerCss = nextMarkdown.default;
      if (nextSites && typeof nextSites.default === 'string') currentSiteLauncherCss = nextSites.default;
      if (nextPages && typeof nextPages.default === 'string') currentCommunityPagesCss = nextPages.default;
      if (nextShell && typeof nextShell.default === 'string') currentShellCss = nextShell.default;
      injectThemeStyles(
        joinCss(
          currentTokensCss,
          currentDimensionsCss,
          currentEmojiBarCss,
          currentMarkdownComposerCss,
          currentSiteLauncherCss,
          currentCommunityPagesCss,
          currentShellCss
        )
      );
    }
  );
}
