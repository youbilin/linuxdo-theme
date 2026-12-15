import { h, render } from 'preact';
import { configureThemeRuntime } from '../../../../shared/theme/runtime';
import { configureStorageNamespace } from '../../../../shared/services/storage';
import { injectThemeStyles } from '../../../../shared/theme/styles';
import uiCss from '../../../../shared/ui/ui.css?inline';
import featuresCss from '../../../../shared/ui/features.css?inline';
import feishuCss from './theme.css?inline';
import { FeishuEmbeddedApp } from './App';
import type { HostMountOptions } from '../types';

export function mountHostApp(container: HTMLElement, opts: HostMountOptions): () => void {
  configureThemeRuntime({
    id: 'feishu-host',
    displayName: '云文档',
    version: '2.1.0',
    classPrefix: 'ld-ef',
    mountId: 'ld-feishu-embedded-root',
    storagePrefix: 'ld_ext',
    uploadClientId: 'ld-feishu-host',
    siteOrigin: opts.apiOrigin || 'https://linux.do',
    colors: { light: '#ffffff', dark: '#17171a' },
    menu: { toggleLabel: '飞书云文档融合' },
  });
  configureStorageNamespace('ld_ext');

  const styleHandle = injectThemeStyles(`${uiCss}\n${featuresCss}\n${feishuCss}`);
  render(h(FeishuEmbeddedApp, opts), container);

  return () => {
    render(null, container);
    styleHandle.node?.remove();
  };
}
