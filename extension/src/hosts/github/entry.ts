import { h, render } from 'preact';
import { configureThemeRuntime } from '../../../../shared/theme/runtime';
import { configureStorageNamespace } from '../../../../shared/services/storage';
import { injectThemeStyles } from '../../../../shared/theme/styles';
import uiCss from '../../../../shared/ui/ui.css?inline';
import featuresCss from '../../../../shared/ui/features.css?inline';
import githubCss from './theme.css?inline';
import { GitHubHostApp } from './App';
import type { HostMountOptions } from '../types';

export function mountHostApp(container: HTMLElement, opts: HostMountOptions): () => void {
  configureThemeRuntime({
    id: 'github-host',
    displayName: 'GitHub Notes',
    version: '2.1.0',
    classPrefix: 'ld-gh',
    mountId: 'ld-gh-host-root',
    storagePrefix: 'ld_ext',
    uploadClientId: 'ld-gh-host',
    siteOrigin: opts.apiOrigin || 'https://linux.do',
    colors: { light: '#ffffff', dark: '#0d1117' },
    menu: { toggleLabel: 'GitHub Notes' },
  });
  configureStorageNamespace('ld_ext');

  const styleHandle = injectThemeStyles(`${uiCss}\n${featuresCss}\n${githubCss}`);

  render(h(GitHubHostApp, opts), container);

  return () => {
    render(null, container);
    styleHandle.node?.remove();
  };
}
