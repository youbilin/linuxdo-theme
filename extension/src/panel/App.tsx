import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdSettings } from '../../../shared/types/discourse';
import { DEFAULT_LOGO_SMALL } from '../../../shared/theme/runtime';
import {
  EXTENSION_THEMES,
  type ExtensionConfig,
  type ExtensionMessage,
  type ExtensionResponse,
  type ExtensionThemeId,
  type HostFusionConfig,
} from '../types';

type PanelTab = 'themes' | 'hosts' | 'display' | 'content' | 'backup';

const LOCAL_LOGO = './icons/linuxdo-logo.png';

async function sendMsg(msg: ExtensionMessage): Promise<ExtensionResponse> {
  return chrome.runtime.sendMessage(msg) as Promise<ExtensionResponse>;
}

function ThemeSwatch({ id }: { id: ExtensionThemeId }) {
  switch (id) {
    case 'apple-ui':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(135deg, #0071e3 0%, #5ac8fa 100%)',
            color: '#fff',
          }}
          aria-hidden="true"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="4" y="4" width="16" height="16" rx="5" />
            <path d="M9 12h6M12 9v6" />
          </svg>
        </span>
      );
    case 'lark':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(135deg, #3370ff 0%, #14c9c9 100%)',
            color: '#fff',
          }}
          aria-hidden="true"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M6 4h8l4 4v12H6z" />
            <path d="M9 12h6M9 16h4" />
          </svg>
        </span>
      );
    case 'word':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(135deg, #2b579a 0%, #185abd 100%)',
            color: '#fff',
            fontFamily: 'Georgia, serif',
          }}
          aria-hidden="true"
        >
          W
        </span>
      );
    case 'excel':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(135deg, #217346 0%, #1e6fff 100%)',
            color: '#fff',
          }}
          aria-hidden="true"
        >
          X
        </span>
      );
    case 'wecom':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(135deg, #3484ff 0%, #1f64d8 100%)',
            color: '#fff',
          }}
          aria-hidden="true"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.6 8.6 0 0 1-3.8-.9L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z" />
          </svg>
        </span>
      );
    case 'terminal':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(135deg, #1d1d22 0%, #101014 100%)',
            color: '#b2b9f9',
            fontFamily: 'ui-monospace, Consolas, monospace',
            fontSize: '13px',
          }}
          aria-hidden="true"
        >
          &gt;_
        </span>
      );
    default:
      return (
        <span class="ext-swatch" style={{ background: '#ffffff' }} aria-hidden="true">
          <img
            src={LOCAL_LOGO}
            alt="LINUX DO"
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== DEFAULT_LOGO_SMALL) img.src = DEFAULT_LOGO_SMALL;
            }}
          />
        </span>
      );
  }
}

export function PanelApp() {
  const [tab, setTab] = useState<PanelTab>('themes');
  const [config, setConfig] = useState<ExtensionConfig | null>(null);
  const [status, setStatus] = useState('就绪 · 跨标签页实时同步');
  const [busy, setBusy] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void sendMsg({ type: 'LD_GET_CONFIG' }).then((res) => {
      if (res?.ok) setConfig(res.config);
      else setStatus(res?.error || '读取配置失败');
    });
  }, []);

  // Keep panel theme synced with user's light/dark setting
  useEffect(() => {
    const mode = config?.settings?.theme;
    if (mode === 'dark' || mode === 'light') {
      document.documentElement.setAttribute('data-panel-theme', mode);
    } else {
      document.documentElement.removeAttribute('data-panel-theme');
    }
  }, [config?.settings?.theme]);

  const selectTheme = async (themeId: ExtensionThemeId) => {
    setBusy(true);
    try {
      const res = await sendMsg({ type: 'LD_SET_THEME', themeId });
      if (res?.ok) {
        setConfig(res.config);
        const meta = EXTENSION_THEMES.find((t) => t.id === themeId);
        setStatus(`已切换主题：${meta?.name || themeId}`);
      } else {
        setStatus(res?.error || '切换失败');
      }
    } finally {
      setBusy(false);
    }
  };

  const patchSettings = async (patch: Partial<LdSettings>) => {
    const res = await sendMsg({ type: 'LD_PATCH_SETTINGS', patch });
    if (res?.ok) {
      setConfig(res.config);
      setStatus('设置已实时同步到所有标签页');
    } else {
      setStatus(res?.error || '保存失败');
    }
  };

  const patchHostFusion = async (patch: Partial<HostFusionConfig>) => {
    const res = await sendMsg({ type: 'LD_PATCH_HOST_CONFIG', patch });
    if (res?.ok) {
      setConfig(res.config);
      setStatus('真实站点穿插与老板键配置已同步');
    } else {
      setStatus(res?.error || '保存失败');
    }
  };

  const triggerBossKeyNow = async () => {
    await chrome.runtime.sendMessage({ type: 'LD_BOSS_TRIGGER' } satisfies ExtensionMessage);
    setStatus('已向所有标签页广播老板键指令');
  };

  const togglePanelColorMode = () => {
    if (!config) return;
    const isDark =
      config.settings.theme === 'dark' ||
      (config.settings.theme === 'auto' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    void patchSettings({ theme: isDark ? 'light' : 'dark' });
  };

  const handleReset = async () => {
    const res = await sendMsg({ type: 'LD_RESET_SETTINGS' });
    if (res?.ok) {
      setConfig(res.config);
      setStatus('已恢复默认设置（保留黑名单、备注与关键词）');
    }
  };

  const handleExport = () => {
    if (!config) return;
    const json = JSON.stringify(
      {
        schema: 'linuxdo-extension-backup',
        version: 2,
        activeTheme: config.activeTheme,
        exportedAt: new Date().toISOString(),
        settings: config.settings,
        hostFusion: config.hostFusion,
      },
      null,
      2
    );
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'linuxdo-extension-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatus('已导出扩展配置 JSON');
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    const rawJson = await file.text();
    const res = await sendMsg({ type: 'LD_IMPORT_CONFIG', rawJson });
    if (res?.ok) {
      setConfig(res.config);
      setStatus('配置导入成功并已生效');
    } else {
      setStatus(res?.error || '导入失败');
    }
  };

  const renderToggle = (label: string, hint: string, key: keyof LdSettings) => {
    const on = Boolean(config?.settings[key]);
    return (
      <div class="ext-row" key={String(key)}>
        <div class="ext-row-label">
          <span class="ext-row-title">{label}</span>
          <span class="ext-row-hint">{hint}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          class={`ext-switch${on ? ' is-on' : ''}`}
          disabled={!config || busy}
          onClick={() => void patchSettings({ [key]: !on } as Partial<LdSettings>)}
        />
      </div>
    );
  };

  const renderHostToggle = (label: string, hint: string, key: keyof HostFusionConfig) => {
    const on = Boolean(config?.hostFusion[key]);
    return (
      <div class="ext-row" key={String(key)}>
        <div class="ext-row-label">
          <span class="ext-row-title">{label}</span>
          <span class="ext-row-hint">{hint}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          class={`ext-switch${on ? ' is-on' : ''}`}
          disabled={!config || busy}
          onClick={() => void patchHostFusion({ [key]: !on } as Partial<HostFusionConfig>)}
        />
      </div>
    );
  };

  const activeMeta = EXTENSION_THEMES.find((t) => t.id === config?.activeTheme);
  const isDarkUi =
    config?.settings.theme === 'dark' ||
    (config?.settings.theme !== 'light' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  return (
    <div class="ext-app">
      {/* ── Liquid Glass Header with Official LINUX DO Logo ────────────── */}
      <header class="ext-head">
        <div class="ext-head-top">
          <div class="ext-brand">
            <img
              class="ext-brand-logo"
              src={LOCAL_LOGO}
              alt="LINUX DO"
              onError={(e) => {
                const img = e.currentTarget;
                if (img.src !== DEFAULT_LOGO_SMALL) img.src = DEFAULT_LOGO_SMALL;
              }}
            />
            <div class="ext-brand-copy">
              <div class="ext-title-row">
                <h1 class="ext-title">LINUX DO</h1>
                <span class="ext-ver">v2.2</span>
              </div>
              <span class="ext-subtitle">
                当前：{activeMeta?.name || '原版界面'}
              </span>
            </div>
          </div>

          <div class="ext-head-acts">
            <button
              type="button"
              class="ext-circle-btn"
              title="切换浅色 / 深色模式"
              aria-label="切换浅色或深色模式"
              onClick={togglePanelColorMode}
            >
              {isDarkUi ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
                </svg>
              )}
            </button>
            <button
              type="button"
              class="ext-circle-btn"
              title={`触发全局老板键 (${config?.hostFusion.bossKeyShortcut || 'Alt+B'})`}
              aria-label="触发全局老板键"
              onClick={() => void triggerBossKeyNow()}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3Z" />
              </svg>
            </button>
          </div>
        </div>

        <nav class="ext-tabs" aria-label="扩展面板选项卡">
          {(
            [
              ['themes', '主题'],
              ['hosts', '真实站点'],
              ['display', '显示'],
              ['content', '治理'],
              ['backup', '备份'],
            ] as Array<[PanelTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              class={`ext-tab${tab === id ? ' is-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main class="ext-body">
        {!config && <div class="ext-subtitle">正在同步配置…</div>}

        {config && tab === 'themes' && (
          <>
            <div class="ext-section-title">站内视觉外观（懒加载隔离）</div>
            <div class="ext-theme-list">
              {EXTENSION_THEMES.map((t) => {
                const active = config.activeTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-theme-card={t.id}
                    class={`ext-theme-card${active ? ' is-active' : ''}`}
                    disabled={busy}
                    onClick={() => void selectTheme(t.id)}
                  >
                    <ThemeSwatch id={t.id} />
                    <div class="ext-card-body">
                      <div class="ext-card-top">
                        <span class="ext-card-name">{t.name}</span>
                        <span class="ext-card-badge">
                          {active ? (
                            <>
                              <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4">
                                <path d="M3 8.5 6.5 12 13 4.5" />
                              </svg>
                              使用中
                            </>
                          ) : (
                            t.badge
                          )}
                        </span>
                      </div>
                      <div class="ext-card-desc">{t.tagline}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {config && tab === 'hosts' && (
          <>
            <div class="ext-section-title">真实办公站点无壳穿插（Alt+M 切换）</div>
            <div class="ext-group">
              {renderHostToggle('GitHub 原生寄生', 'github.com · Primer Issues / Thread', 'githubEnabled')}
              {renderHostToggle('飞书云文档 / 知识库', '*.feishu.cn / *.larkoffice.com 任意租户', 'feishuDocsEnabled')}
              {renderHostToggle('腾讯文档 / 企微微文档', 'docs.qq.com / doc.weixin.qq.com 表格与文档', 'tencentDocsEnabled')}
              {renderHostToggle('飞书网页聊天', '*.feishu.cn/next/messenger · 伪装群聊', 'feishuChatEnabled')}
              {renderHostToggle('钉钉网页版', 'im.dingtalk.com · 伪装群聊', 'dingtalkEnabled')}
              {renderHostToggle('腾讯企业邮箱', 'exmail.qq.com / wx.mail.qq.com / mail.qq.com', 'mailEnabled')}
            </div>

            <div class="ext-section-title">隐蔽入口与伪装文案</div>
            <div class="ext-group">
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">在宿主导航/会话栏显示入口</span>
                  <span class="ext-row-hint">关闭后零 DOM 痕迹，仅按 {config.hostFusion.toggleShortcut} 唤出</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.hostFusion.showHostNavEntry}
                  aria-label="显示隐蔽入口"
                  class={`ext-switch${config.hostFusion.showHostNavEntry ? ' is-on' : ''}`}
                  onClick={() =>
                    void patchHostFusion({
                      showHostNavEntry: !config.hostFusion.showHostNavEntry,
                      githubShowNavTab: !config.hostFusion.showHostNavEntry,
                    })
                  }
                />
              </div>
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">伪装群聊 / Sheet 名称</span>
                  <span class="ext-row-hint">失焦自动保存</span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    class="ext-input"
                    type="text"
                    value={config.hostFusion.chatGroupLabel}
                    title="伪装群聊名"
                    style={{ width: '96px' }}
                    onBlur={(e) =>
                      void patchHostFusion({ chatGroupLabel: (e.target as HTMLInputElement).value })
                    }
                  />
                  <input
                    class="ext-input"
                    type="text"
                    value={config.hostFusion.tencentSheetLabel}
                    title="腾讯表格 Sheet 名"
                    style={{ width: '82px' }}
                    onBlur={(e) =>
                      void patchHostFusion({ tencentSheetLabel: (e.target as HTMLInputElement).value })
                    }
                  />
                </div>
              </div>
            </div>

            <div class="ext-section-title">老板键与防穿帮</div>
            <div class="ext-group">
              {renderHostToggle('窗口失焦自动隐身', '切出浏览器立即退出寄生页或遮罩', 'hideOnBlur')}
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">站内老板键 ({config.hostFusion.bossKeyShortcut})</span>
                  <span class="ext-row-hint">真实办公站恒定 0ms 瞬回原内容</span>
                </div>
                <select
                  class="ext-select"
                  value={config.hostFusion.bossKeyMode}
                  onChange={(e) =>
                    void patchHostFusion({
                      bossKeyMode: (e.target as HTMLSelectElement).value === 'redirect' ? 'redirect' : 'mask',
                    })
                  }
                >
                  <option value="mask">全屏安全遮罩</option>
                  <option value="redirect">跳转安全网址</option>
                </select>
              </div>
              {config.hostFusion.bossKeyMode === 'redirect' && (
                <div class="ext-row">
                  <div class="ext-row-label">
                    <span class="ext-row-title">安全跳转网址</span>
                    <span class="ext-row-hint">仅限 https:// 网址</span>
                  </div>
                  <input
                    class="ext-input"
                    type="url"
                    value={config.hostFusion.bossKeyUrl}
                    style={{ width: '160px' }}
                    onBlur={(e) => void patchHostFusion({ bossKeyUrl: (e.target as HTMLInputElement).value })}
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              class="ext-btn ext-btn-primary ext-btn-full"
              data-boss-trigger-btn="1"
              onClick={() => void triggerBossKeyNow()}
            >
              立即触发全局老板键 ({config.hostFusion.bossKeyShortcut})
            </button>
          </>
        )}

        {config && tab === 'display' && (
          <>
            <div class="ext-section-title">快捷隐身（支持动态快捷键）</div>
            <div class="ext-group">
              {renderToggle('隐藏头像', '快捷键 Q', 'hideAvatars')}
              {renderToggle('隐藏表情（转 [alt]）', '快捷键 W', 'hideEmoji')}
              {renderToggle('隐藏楼内图片（[图] 占位）', '点击临时展开 · 快捷键 E', 'hidePostImages')}
              {renderToggle('隐藏用户头衔', '隐藏 flair / 状态文案', 'hideUserTitles')}
            </div>

            <div class="ext-section-title">布局与排版</div>
            <div class="ext-group">
              {renderToggle('隐藏侧边栏', '快捷键 H', 'hideSidebar')}
              {renderToggle('隐藏话题地图', '隐藏 topic-map 统计块', 'hideTopicMap')}
              {renderToggle('紧凑模式', '压缩列表与楼层间距', 'compactMode')}
              {renderToggle('宽屏模式', '占满视口宽度', 'wideMode')}
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">正文字号偏移 ({config.settings.fontSizeOffset}px)</span>
                  <span class="ext-row-hint">-4px ~ +4px 实时生效</span>
                </div>
                <input
                  class="ext-range"
                  type="range"
                  min={-4}
                  max={4}
                  step={0.5}
                  value={config.settings.fontSizeOffset}
                  onInput={(e) =>
                    void patchSettings({ fontSizeOffset: Number((e.target as HTMLInputElement).value) })
                  }
                />
              </div>
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">楼内图片最大宽度 ({config.settings.imageMaxWidth || '不限'})</span>
                  <span class="ext-row-hint">0 表示不限制</span>
                </div>
                <input
                  class="ext-range"
                  type="range"
                  min={0}
                  max={960}
                  step={40}
                  value={config.settings.imageMaxWidth}
                  onInput={(e) =>
                    void patchSettings({ imageMaxWidth: Number((e.target as HTMLInputElement).value) })
                  }
                />
              </div>
            </div>
          </>
        )}

        {config && tab === 'content' && (
          <>
            <div class="ext-section-title">阅读与降噪</div>
            <div class="ext-group">
              {renderToggle('高亮楼主', '标记 OP 后续回复', 'highlightOP')}
              {renderToggle('只看楼主', '快捷键 R', 'onlyOP')}
              {renderToggle('水贴自动折叠', '折叠短水回复并支持点击展开', 'spamFilterEnabled')}
              {renderToggle('关注词高亮', '标题微指示条 + 正文高亮', 'watchHighlightEnabled')}
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">添加关注词</span>
                  <span class="ext-row-hint">
                    {config.settings.watchKeywords.join('、') || '暂无关注词'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <input
                    class="ext-input"
                    style={{ width: '104px' }}
                    placeholder="输入关键词"
                    value={tagDraft}
                    onInput={(e) => setTagDraft((e.target as HTMLInputElement).value)}
                  />
                  <button
                    type="button"
                    class="ext-btn ext-btn-primary"
                    style={{ height: '28px', padding: '0 10px' }}
                    onClick={() => {
                      const clean = tagDraft.trim();
                      if (!clean) return;
                      void patchSettings({
                        watchHighlightEnabled: true,
                        watchKeywords: [...new Set([...config.settings.watchKeywords, clean])],
                      });
                      setTagDraft('');
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            <div class="ext-section-title">交互增强</div>
            <div class="ext-group">
              {renderToggle('新标签打开话题', '绕过 SPA 路由劫持', 'openTopicInNewTab')}
              {renderToggle('增强图片预览灯箱', '缩放 / 拖拽 / 旋转 / 切图', 'enhancedImageViewer')}
              {renderToggle('引用跳转与返回栈', '点击引用块跳源楼并可返回', 'quoteJumpEnabled')}
              {renderToggle('防窥屏幕水印', '平铺斜排防窥文字', 'watermarkEnabled')}
              {renderToggle('悬浮快捷钮 (FAB)', '仅对原生与非伪装主题生效', 'showFabTools')}
              {renderToggle('启用全局快捷键', 'Q/W/E/R/S/H 动态键位', 'dynamicShortcutsEnabled')}
            </div>
          </>
        )}

        {config && tab === 'backup' && (
          <>
            <div class="ext-section-title">运行状态</div>
            <div class="ext-group">
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">当前激活外观</span>
                  <span class="ext-row-hint">{activeMeta?.name || config.activeTheme}</span>
                </div>
                <span class="ext-card-badge">懒加载隔离</span>
              </div>
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">配置修订号</span>
                  <span class="ext-row-hint">chrome.storage.local 跨页同步</span>
                </div>
                <span class="ext-ver">rev {config.revision}</span>
              </div>
            </div>

            <div class="ext-section-title">配置迁移与重置</div>
            <div class="ext-btn-row">
              <button type="button" class="ext-btn ext-btn-primary" style={{ flex: 1 }} onClick={handleExport}>
                导出 JSON
              </button>
              <button
                type="button"
                class="ext-btn"
                style={{ flex: 1 }}
                onClick={() => importRef.current?.click()}
              >
                导入 JSON
              </button>
            </div>
            <button type="button" class="ext-btn ext-btn-full" onClick={() => void handleReset()}>
              恢复默认设置（保留黑名单、备注与关注词）
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = (e.target as HTMLInputElement).files?.[0];
                void handleImport(f);
                (e.target as HTMLInputElement).value = '';
              }}
            />
          </>
        )}
      </main>

      <footer class="ext-status">
        <span class="ext-status-dot" aria-hidden="true" />
        <span class="ext-status-text">{status}</span>
      </footer>
    </div>
  );
}
