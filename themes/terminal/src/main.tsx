import { render } from 'preact';
import manifest from '../theme.json';
import { bootstrapLinuxDoTheme } from '@ld-shared/bootstrap/prepaint';
import { configureStorageNamespace, flushStorage, loadSettings, saveSettings } from '@ld-shared/services/storage';
import { configureThemeRuntime } from '@ld-shared/theme/runtime';
import { injectThemeStyles } from '@ld-shared/theme/styles';
import sharedUiCss from '@ld-shared/ui/ui.css?inline';
import themeCss from './styles/theme.css?inline';
import codeEmbedCss from './styles/code-embed.css?inline';
import { App } from './App';

const FULL_CSS = `${sharedUiCss}\n${themeCss}\n${codeEmbedCss}`;

export function mountTheme(host: HTMLElement, opts?: { onDisable?: () => void }): () => void {
  const runtime = configureThemeRuntime({
    id: manifest.id,
    displayName: manifest.displayName,
    version: manifest.version,
    ...manifest.runtime,
  });
  configureStorageNamespace(runtime.storagePrefix);
  const styleHandle = injectThemeStyles(FULL_CSS);
  document.documentElement.classList.add(`${runtime.classPrefix}-active`);
  render(<App onDisableOverride={opts?.onDisable} />, host);
  return () => {
    render(null, host);
    styleHandle.node?.remove();
    document.documentElement.classList.remove(`${runtime.classPrefix}-active`);
  };
}

if (!(globalThis as { __LD_EXTENSION_MODE__?: boolean }).__LD_EXTENSION_MODE__) {
  const runtime = configureThemeRuntime({
    id: manifest.id,
    displayName: manifest.displayName,
    version: manifest.version,
    ...manifest.runtime,
  });
  configureStorageNamespace(runtime.storagePrefix);
  injectThemeStyles(FULL_CSS);

  bootstrapLinuxDoTheme({
    loadSettings,
    saveSettings,
    flushStorage,
    mountApp: (host) => render(<App />, host),
  });
}
