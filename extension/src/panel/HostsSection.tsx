import type { BossMaskStyle, HostFusionConfig } from '../types';
import { SectionHeader, SettingRow, ToggleSwitch } from './components';

interface HostsSectionProps {
  hostFusion: HostFusionConfig;
  busy: boolean;
  onPatch: (patch: Partial<HostFusionConfig>) => Promise<void>;
  onTriggerBossKey: () => void;
  onClearRelay: () => void;
}

const HOST_ITEMS: Array<{
  key: keyof HostFusionConfig;
  name: string;
  domain: string;
  dotColor: string;
}> = [
  { key: 'githubEnabled', name: 'GitHub', domain: 'Primer Issues 寄生', dotColor: '#24292f' },
  { key: 'feishuDocsEnabled', name: '飞书云文档', domain: '*.feishu.cn / 知识库', dotColor: '#3370ff' },
  { key: 'tencentDocsEnabled', name: '腾讯文档', domain: 'docs.qq.com 表格/文档', dotColor: '#1e6fff' },
  { key: 'feishuChatEnabled', name: '飞书聊天', domain: 'Messenger 伪装群聊', dotColor: '#00d6b9' },
  { key: 'dingtalkEnabled', name: '钉钉网页版', domain: 'im.dingtalk.com 群聊', dotColor: '#0089ff' },
  { key: 'mailEnabled', name: '企业邮箱', domain: 'exmail / wx.mail.qq', dotColor: '#f59e0b' },
];

export function HostsSection({
  hostFusion,
  busy,
  onPatch,
  onTriggerBossKey,
  onClearRelay,
}: HostsSectionProps) {
  const enabledCount = HOST_ITEMS.filter((h) => Boolean(hostFusion[h.key])).length;

  return (
    <>
      <SectionHeader
        title={`真实办公站点穿插 (${hostFusion.toggleShortcut})`}
        badge={`${enabledCount}/${HOST_ITEMS.length} 开启`}
      />
      <div class="ext-host-grid">
        {HOST_ITEMS.map((item) => {
          const on = Boolean(hostFusion[item.key]);
          return (
            <div class={`ext-host-card${on ? ' is-on' : ''}`} key={String(item.key)}>
              <div class="ext-host-head">
                <span class="ext-host-name">
                  <span class="ext-host-dot" style={{ background: item.dotColor }} aria-hidden="true" />
                  {item.name}
                </span>
                <ToggleSwitch
                  checked={on}
                  label={item.name}
                  disabled={busy}
                  onToggle={() => void onPatch({ [item.key]: !on } as Partial<HostFusionConfig>)}
                />
              </div>
              <span class="ext-host-domain">{item.domain}</span>
            </div>
          );
        })}
      </div>

      <SectionHeader title="代理源站与伪装入口文案" />
      <div class="ext-group">
        <SettingRow title="跨站代理源站" hint="仅限白名单源站，复用浏览器登录态">
          <select
            class="ext-select"
            value={hostFusion.apiOrigin}
            onChange={(e) => void onPatch({ apiOrigin: (e.target as HTMLSelectElement).value })}
          >
            <option value="https://linux.do">linux.do</option>
            <option value="https://idcflare.com">idcflare.com</option>
          </select>
        </SettingRow>
        <SettingRow
          title="在宿主导航栏显示隐蔽入口"
          hint="关闭后零 DOM 痕迹，仅用快捷键唤出"
        >
          <ToggleSwitch
            checked={hostFusion.showHostNavEntry}
            label="显示隐蔽入口"
            disabled={busy}
            onToggle={() =>
              void onPatch({
                showHostNavEntry: !hostFusion.showHostNavEntry,
                githubShowNavTab: !hostFusion.showHostNavEntry,
              })
            }
          />
        </SettingRow>
        <div class="ext-row-stack">
          <div class="ext-field-grid">
            <label class="ext-field">
              <span class="ext-field-label">飞书文档入口名</span>
              <input
                class="ext-input"
                type="text"
                value={hostFusion.feishuDocsNavLabel}
                onBlur={(e) =>
                  void onPatch({ feishuDocsNavLabel: (e.target as HTMLInputElement).value })
                }
              />
            </label>
            <label class="ext-field">
              <span class="ext-field-label">企业邮箱文件夹</span>
              <input
                class="ext-input"
                type="text"
                value={hostFusion.mailFolderLabel}
                onBlur={(e) =>
                  void onPatch({ mailFolderLabel: (e.target as HTMLInputElement).value })
                }
              />
            </label>
            <label class="ext-field">
              <span class="ext-field-label">伪装群聊名称</span>
              <input
                class="ext-input"
                type="text"
                value={hostFusion.chatGroupLabel}
                onBlur={(e) =>
                  void onPatch({ chatGroupLabel: (e.target as HTMLInputElement).value })
                }
              />
            </label>
            <label class="ext-field">
              <span class="ext-field-label">腾讯表格 Sheet</span>
              <input
                class="ext-input"
                type="text"
                value={hostFusion.tencentSheetLabel}
                onBlur={(e) =>
                  void onPatch({ tencentSheetLabel: (e.target as HTMLInputElement).value })
                }
              />
            </label>
          </div>
        </div>
      </div>

      <SectionHeader title="老板键与安全快捷键" />
      <div class="ext-group">
        <SettingRow title="窗口失焦自动隐身" hint="切出浏览器立即退出寄生页或遮罩">
          <ToggleSwitch
            checked={hostFusion.hideOnBlur}
            label="窗口失焦自动隐身"
            disabled={busy}
            onToggle={() => void onPatch({ hideOnBlur: !hostFusion.hideOnBlur })}
          />
        </SettingRow>
        <SettingRow title="站内老板键动作" hint="办公站恒定 0ms 瞬回原内容">
          <select
            class="ext-select"
            value={hostFusion.bossKeyMode}
            onChange={(e) =>
              void onPatch({
                bossKeyMode: (e.target as HTMLSelectElement).value === 'redirect' ? 'redirect' : 'mask',
              })
            }
          >
            <option value="mask">全屏安全遮罩</option>
            <option value="redirect">跳转安全网址</option>
          </select>
        </SettingRow>
        {hostFusion.bossKeyMode === 'mask' && (
          <SettingRow title="老板键遮罩画面" hint="默认通用办公周报，可按职业自由切换">
            <select
              class="ext-select"
              value={hostFusion.bossMaskStyle || 'auto'}
              onChange={(e) =>
                void onPatch({
                  bossMaskStyle: (e.target as HTMLSelectElement).value as BossMaskStyle,
                })
              }
            >
              <option value="auto">自动匹配主题（默认周报）</option>
              <option value="doc">通用办公周报文档</option>
              <option value="sheet">数据排期表格</option>
              <option value="terminal">开发构建终端</option>
              <option value="blank">极简空白页</option>
            </select>
          </SettingRow>
        )}
        {hostFusion.bossKeyMode === 'redirect' && (
          <div class="ext-row-stack">
            <label class="ext-field">
              <span class="ext-field-label">安全跳转网址（仅限 https://）</span>
              <input
                class="ext-input"
                type="url"
                value={hostFusion.bossKeyUrl}
                onBlur={(e) => void onPatch({ bossKeyUrl: (e.target as HTMLInputElement).value })}
              />
            </label>
          </div>
        )}
        <div class="ext-row-stack">
          <div class="ext-field-grid">
            <label class="ext-field">
              <span class="ext-field-label">穿插快捷键</span>
              <input
                class="ext-input ext-input-mono"
                type="text"
                value={hostFusion.toggleShortcut}
                onBlur={(e) =>
                  void onPatch({ toggleShortcut: (e.target as HTMLInputElement).value })
                }
              />
            </label>
            <label class="ext-field">
              <span class="ext-field-label">全局老板键</span>
              <input
                class="ext-input ext-input-mono"
                type="text"
                value={hostFusion.bossKeyShortcut}
                onBlur={(e) =>
                  void onPatch({ bossKeyShortcut: (e.target as HTMLInputElement).value })
                }
              />
            </label>
          </div>
        </div>
      </div>

      <div class="ext-btn-row">
        <button
          type="button"
          class="ext-btn ext-btn-primary"
          style={{ flex: 1 }}
          data-boss-trigger-btn="1"
          onClick={onTriggerBossKey}
        >
          触发全局老板键 ({hostFusion.bossKeyShortcut})
        </button>
        <button
          type="button"
          class="ext-btn"
          onClick={() => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}
        >
          系统快捷键
        </button>
      </div>
      <button
        type="button"
        class="ext-btn ext-btn-full ext-btn-danger"
        onClick={onClearRelay}
      >
        一键清空跨站接力进度与回复草稿痕迹
      </button>
    </>
  );
}
