import { h, render } from 'preact';
import { configureThemeRuntime } from '../../../../shared/theme/runtime';
import { configureStorageNamespace } from '../../../../shared/services/storage';
import { injectThemeStyles } from '../../../../shared/theme/styles';
import uiCss from '../../../../shared/ui/ui.css?inline';
import featuresCss from '../../../../shared/ui/features.css?inline';
import tencentCss from './theme.css?inline';
import { TencentEmbeddedApp } from './App';
import type { HostMountOptions } from '../types';

export function mountHostApp(container: HTMLElement, opts: HostMountOptions): () => void {
  configureThemeRuntime({
    id: 'tencent-host',
    displayName: '工作簿',
    version: '2.1.0',
    classPrefix: 'ld-et',
    mountId: 'ld-tencent-embedded-root',
    storagePrefix: 'ld_ext',
    uploadClientId: 'ld-tencent-host',
    siteOrigin: opts.apiOrigin || 'https://linux.do',
    colors: { light: '#ffffff', dark: '#1b1c1f' },
    menu: { toggleLabel: '腾讯文档融合' },
  });
  configureStorageNamespace('ld_ext');

  const styleHandle = injectThemeStyles(`${uiCss}\n${featuresCss}\n${tencentCss}`);
  render(h(TencentEmbeddedApp, opts), container);

  return () => {
    render(null, container);
    styleHandle.node?.remove();
  };
}
