import { h, render } from 'preact';
import { configureThemeRuntime } from '../../../../shared/theme/runtime';
import { configureStorageNamespace } from '../../../../shared/services/storage';
import { injectThemeStyles } from '../../../../shared/theme/styles';
import uiCss from '../../../../shared/ui/ui.css?inline';
import featuresCss from '../../../../shared/ui/features.css?inline';
import mailCss from './theme.css?inline';
import { MailEmbeddedApp } from './App';
import type { HostMountOptions } from '../types';

export function mountHostApp(container: HTMLElement, opts: HostMountOptions): () => void {
  configureThemeRuntime({
    id: 'mail-host',
    displayName: '归档邮件',
    version: '2.1.0',
    classPrefix: 'ld-em',
    mountId: 'ld-mail-embedded-root',
    storagePrefix: 'ld_ext',
    uploadClientId: 'ld-mail-host',
    siteOrigin: opts.apiOrigin || 'https://linux.do',
    colors: { light: '#ffffff', dark: '#181a1e' },
    menu: { toggleLabel: '企业邮箱融合' },
  });
  configureStorageNamespace('ld_ext');

  const styleHandle = injectThemeStyles(`${uiCss}\n${featuresCss}\n${mailCss}`);
  render(h(MailEmbeddedApp, opts), container);

  return () => {
    render(null, container);
    styleHandle.node?.remove();
  };
}
