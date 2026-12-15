import { h, render } from 'preact';
import { configureThemeRuntime } from '../../../../shared/theme/runtime';
import { configureStorageNamespace } from '../../../../shared/services/storage';
import { injectThemeStyles } from '../../../../shared/theme/styles';
import uiCss from '../../../../shared/ui/ui.css?inline';
import featuresCss from '../../../../shared/ui/features.css?inline';
import chatCss from './theme.css?inline';
import { ChatEmbeddedApp } from './App';
import type { HostMountOptions } from '../types';

export function mountHostApp(container: HTMLElement, opts: HostMountOptions): () => void {
  configureThemeRuntime({
    id: 'chat-host',
    displayName: '群聊消息',
    version: '2.1.0',
    classPrefix: 'ld-ec',
    mountId: 'ld-chat-embedded-root',
    storagePrefix: 'ld_ext',
    uploadClientId: 'ld-chat-host',
    siteOrigin: opts.apiOrigin || 'https://linux.do',
    colors: { light: '#f5f6f7', dark: '#141517' },
    menu: { toggleLabel: '网页聊天融合' },
  });
  configureStorageNamespace('ld_ext');

  const styleHandle = injectThemeStyles(`${uiCss}\n${featuresCss}\n${chatCss}`);
  render(h(ChatEmbeddedApp, opts), container);

  return () => {
    render(null, container);
    styleHandle.node?.remove();
  };
}
