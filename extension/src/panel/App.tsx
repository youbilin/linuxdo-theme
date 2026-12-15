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
  type HostTabStatus,
  type ReadLaterItem,
  type SyncStatus,
} from '../types';
import { GovernanceSection } from './GovernanceSection';
import { ToolsSection } from './ToolsSection';

type PanelTab = 'themes' | 'hosts' | 'display' | 'content' | 'backup';

interface SessionProbeState {
  checking: boolean;
  tone?: 'ok' | 'warn';
  text?: string;
}

const LOCAL_LOGO = './icons/linuxdo-logo.png';

const FORUM_HOST_RE = /^https:\/\/(?:www\.)?(?:linux\.do|idcflare\.com)(?:\/|$)/i;
const WORKPLACE_MATCHERS: Array<{ id: string; label: string; re: RegExp }> = [
  { id: 'github', label: 'GitHub', re: /^https:\/\/github\.com\//i },
  {
    id: 'feishu-chat',
    label: '飞书网页聊天',
    re: /^https:\/\/[^/]+\.(?:feishu\.cn|larkoffice\.com|larksuite\.com)\/next\/messenger/i,
  },
  {
    id: 'feishu-docs',
    label: '飞书云文档 / 知识库',
    re: /^https:\/\/[^/]+\.(?:feishu\.cn|larkoffice\.com|larksuite\.com)\//i,
  },
  {
    id: 'tencent-docs',
    label: '腾讯文档 / 企微微文档',
    re: /^https:\/\/(?:[^/]+\.)?(?:docs\.qq\.com|doc\.weixin\.qq\.com)\//i,
  },
  { id: 'dingtalk-chat', label: '钉钉网页版', re: /^https:\/\/im\.dingtalk\.com\//i },
  {
    id: 'enterprise-mail',
    label: '腾讯企业邮箱',
    re: /^https:\/\/(?:(?:[^/]+\.)?exmail\.qq\.com|wx\.mail\.qq\.com|mail\.qq\.com)\//i,
  },
];

async function sendMsg(msg: ExtensionMessage): Promise<ExtensionResponse> {
  return chrome.runtime.sendMessage(msg) as Promise<ExtensionResponse>;
}

function classifyUrl(url?: string): HostTabStatus {
  if (!url) return { kind: 'other' };
  if (FORUM_HOST_RE.test(url)) return { kind: 'forum', url };
  for (const m of WORKPLACE_MATCHERS) {
    if (m.re.test(url)) return { kind: 'host', hostId: m.id, hostLabel: m.label, url };
  }
  return { kind: 'other', url };
}

function ThemeSwatch({ id }: { id: ExtensionThemeId }) {
  switch (id) {
    case 'apple-ui':
      return (
        <span
          class="ext-swatch"
          style={{
            background: 'linear-gradient(145deg, #2c2c2e 0%, #141416 100%)',
            color: '#ffffff',
          }}
          aria-hidden="true"
        >
          {/* Apple Logo */}
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
          </svg>
        </span>
      );
    case 'lark':
      return (
        <span
          class="ext-swatch"
          style={{
            background: '#ffffff',
          }}
          aria-hidden="true"
        >
          {/* Feishu / Lark Origami Wing Logo */}
          <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
            <path d="M5.5 7.2 15.8 14.3 11.4 20.5 4.2 11.1c-.7-.9-.3-2.2.8-2.7l.5-1.2Z" fill="#00D6B9" />
            <path d="M5.5 7.2c1.2-.5 2.7-.2 3.8.6l16.9 11.5c1.1.8.8 2.5-.5 2.9l-9.9 3.2-4.4-4.9 4.4-6.2L5.5 7.2Z" fill="#3370FF" />
            <path d="M11.4 20.5 15.8 25.4l-7.2 1.8c-1.3.3-2.5-.8-2.2-2.1l1.1-4.6h3.9Z" fill="#133C9A" />
          </svg>
        </span>
      );
    case 'word':
      return (
        <span
          class="ext-swatch"
          style={{
            background: '#ffffff',
          }}
          aria-hidden="true"
        >
          {/* Microsoft Word Layered Document + W Tile */}
          <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
            <rect x="9" y="4" width="18" height="6" rx="1.5" fill="#41A5EE" />
            <rect x="9" y="10" width="18" height="6" fill="#2B7CD3" />
            <rect x="9" y="16" width="18" height="6" fill="#185ABD" />
            <rect x="9" y="22" width="18" height="6" rx="1.5" fill="#103F91" />
            <rect x="4" y="8" width="14" height="16" rx="2.2" fill="#185ABD" />
            <path
              d="M7.2 12.2h1.9l1.2 5.3 1.4-5.3h1.6l1.4 5.3 1.2-5.3h1.9l-2 7.8h-1.9l-1.4-5.1-1.4 5.1H9.2l-2-7.8Z"
              fill="#ffffff"
            />
          </svg>
        </span>
      );
    case 'excel':
      return (
        <span
          class="ext-swatch"
          style={{
            background: '#ffffff',
          }}
          aria-hidden="true"
        >
          {/* Microsoft Excel Layered Grid + X Tile */}
          <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
            <rect x="9" y="4" width="9" height="6" rx="1.5" fill="#33C481" />
            <rect x="18" y="4" width="9" height="6" rx="1.5" fill="#21A366" />
            <rect x="9" y="10" width="9" height="6" fill="#21A366" />
            <rect x="18" y="10" width="9" height="6" fill="#107C41" />
            <rect x="9" y="16" width="9" height="6" fill="#107C41" />
            <rect x="18" y="16" width="9" height="6" fill="#185C37" />
            <rect x="9" y="22" width="18" height="6" rx="1.5" fill="#185C37" />
            <rect x="4" y="8" width="14" height="16" rx="2.2" fill="#107C41" />
            <path
              d="M8.1 12.2h2.2l1.7 2.9 1.7-2.9h2.1l-2.7 3.9 2.8 4h-2.2l-1.7-3-1.8 3H8l2.9-4-2.8-3.9Z"
              fill="#ffffff"
            />
          </svg>
        </span>
      );
    case 'wecom':
      return (
        <span
          class="ext-swatch"
          style={{
            background: '#ffffff',
          }}
          aria-hidden="true"
        >
          {/* WeCom (企业微信) Blue & Green Speech Bubble + Dots */}
          <svg width="25" height="25" viewBox="0 0 32 32" fill="none">
            <path
              d="M16 4.5C9.6 4.5 4.5 9.1 4.5 14.8c0 3 1.4 5.7 3.7 7.6l-1.1 4.1 4.3-1.9c1.4.4 3 .7 4.6.7 6.4 0 11.5-4.6 11.5-10.5S22.4 4.5 16 4.5Z"
              fill="#2E7CF6"
            />
            <circle cx="12.2" cy="12.8" r="1.7" fill="#ffffff" />
            <circle cx="16.2" cy="12.8" r="1.7" fill="#ffffff" />
            <circle cx="20.2" cy="12.8" r="1.7" fill="#00D084" />
            <circle cx="12.2" cy="17" r="1.7" fill="#ffffff" />
            <circle cx="16.2" cy="17" r="1.7" fill="#00D084" />
            <circle cx="20.2" cy="17" r="1.7" fill="#FFC53D" />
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
  const [status, setStatus] = useState('就绪 · 跨标签页零重载热同步');
  const [busy, setBusy] = useState(false);
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [activeWindowId, setActiveWindowId] = useState<number | null>(null);
  const [tabCtx, setTabCtx] = useState<HostTabStatus>({ kind: 'other' });
  const [sessionProbe, setSessionProbe] = useState<SessionProbeState>({ checking: false });
  const [readLater, setReadLater] = useState<ReadLaterItem[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    enabled: false,
    lastSyncedAt: null,
    lastError: null,
  });
  const importRef = useRef<HTMLInputElement>(null);

  const refreshActiveTabContext = async () => {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const active = tabs[0];
      if (!active) return;
      setActiveTabId(active.id ?? null);
      setActiveWindowId(active.windowId ?? null);
      const base = classifyUrl(active.url);
      if (base.kind === 'host' && active.id !== undefined) {
        try {
          const live = (await chrome.tabs.sendMessage(active.id, {
            type: 'LD_HOST_GET_STATUS',
          } satisfies ExtensionMessage)) as HostTabStatus | undefined;
          if (live && live.kind === 'host') {
            setTabCtx(live);
            return;
          }
        } catch {
          /* content script not ready yet */
        }
      }
      setTabCtx(base);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void sendMsg({ type: 'LD_GET_CONFIG' }).then((res) => {
      if (res?.ok) setConfig(res.config);
      else setStatus(res?.error || '读取配置失败');
    });
    void chrome.runtime
      .sendMessage({ type: 'LD_GET_READ_LATER' } satisfies ExtensionMessage)
      .then((res: { ok?: boolean; items?: ReadLaterItem[] } | undefined) => {
        if (res?.ok && Array.isArray(res.items)) setReadLater(res.items);
      })
      .catch(() => {});
    void chrome.runtime
      .sendMessage({ type: 'LD_SYNC_GET_STATUS' } satisfies ExtensionMessage)
      .then((res: { ok?: boolean; sync?: SyncStatus } | undefined) => {
        if (res?.ok && res.sync) setSyncStatus(res.sync);
      })
      .catch(() => {});
    void refreshActiveTabContext();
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
      setStatus('设置已原地热同步到所有标签页');
    } else {
      setStatus(res?.error || '保存失败');
    }
  };

  const patchHostFusion = async (patch: Partial<HostFusionConfig>) => {
    const res = await sendMsg({ type: 'LD_PATCH_HOST_CONFIG', patch });
    if (res?.ok) {
      setConfig(res.config);
      setStatus('真实站点穿插与老板键配置已同步');
      void refreshActiveTabContext();
    } else {
      setStatus(res?.error || '保存失败');
    }
  };

  const toggleActiveHostFusion = async () => {
    if (activeTabId === null) return;
    try {
      const res = (await chrome.tabs.sendMessage(activeTabId, {
        type: 'LD_HOST_TOGGLE',
      } satisfies ExtensionMessage)) as { ok?: boolean; mounted?: boolean } | undefined;
      if (res?.ok) {
        setTabCtx((prev) => ({ ...prev, mounted: Boolean(res.mounted) }));
        setStatus(res.mounted ? '已在当前办公站点展开穿插页' : '已 0ms 还原当前办公站点');
      } else {
        setStatus('请先开启该站点穿插开关或刷新页面后再试');
      }
    } catch {
      setStatus('当前页面尚未就绪，刷新办公页面后即可穿插');
    }
  };

  const probeSession = async () => {
    setSessionProbe({ checking: true });
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'LD_CHECK_SESSION',
      } satisfies ExtensionMessage)) as {
        ok?: boolean;
        loggedIn?: boolean;
        username?: string;
        trustLevel?: number;
        cf?: boolean;
        error?: string;
      };
      if (res?.ok && res.loggedIn && res.username) {
        setSessionProbe({
          checking: false,
          tone: 'ok',
          text: `已登录 @${res.username} (TL${res.trustLevel ?? 0})`,
        });
      } else if (res?.cf) {
        setSessionProbe({ checking: false, tone: 'warn', text: '需前往源站完成人机验证' });
      } else if (res?.ok && !res.loggedIn) {
        setSessionProbe({ checking: false, tone: 'warn', text: '未登录 LINUX DO' });
      } else {
        setSessionProbe({ checking: false, tone: 'warn', text: res?.error || '连接检测失败' });
      }
    } catch {
      setSessionProbe({ checking: false, tone: 'warn', text: '检测服务暂不可用' });
    }
  };

  const openSidePanel = async () => {
    try {
      if (chrome.sidePanel?.open && activeWindowId !== null) {
        await chrome.sidePanel.open({ windowId: activeWindowId });
        window.close();
      } else {
        setStatus('当前浏览器版本不支持一键打开侧边栏');
      }
    } catch {
      setStatus('请在浏览器右上角侧边栏菜单中打开');
    }
  };

  const openReadLaterInHost = async (item: ReadLaterItem) => {
    if (activeTabId === null) return;
    try {
      const res = (await chrome.tabs.sendMessage(activeTabId, {
        type: 'LD_HOST_TOGGLE',
        topic: { id: item.id, slug: item.slug, title: item.title },
      } satisfies ExtensionMessage)) as { ok?: boolean; mounted?: boolean } | undefined;
      if (res?.ok) {
        setTabCtx((prev) => ({ ...prev, mounted: true }));
        setStatus(`已在当前办公页穿插打开 #${item.id}`);
      } else {
        setStatus('无法在当前页打开，请确认已开启该站点穿插');
      }
    } catch {
      setStatus('当前页未就绪，刷新办公页面后再试');
    }
  };

  const openReadLaterInTab = (item: ReadLaterItem) => {
    const origin = (config?.hostFusion.apiOrigin || 'https://linux.do').replace(/\/+$/, '');
    void chrome.tabs.create({ url: `${origin}/t/${item.slug || 'topic'}/${item.id}` });
  };

  const removeReadLater = async (topicId: number) => {
    const res = (await chrome.runtime.sendMessage({
      type: 'LD_REMOVE_READ_LATER',
      topicId,
    } satisfies ExtensionMessage)) as { ok?: boolean; items?: ReadLaterItem[] } | undefined;
    if (res?.ok && Array.isArray(res.items)) {
      setReadLater(res.items);
      setStatus('已从稍后阅读移除');
    }
  };

  const toggleCloudSync = async (enabled: boolean) => {
    setBusy(true);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'LD_SYNC_SET_ENABLED',
        enabled,
      } satisfies ExtensionMessage)) as { ok?: boolean; sync?: SyncStatus } | undefined;
      if (res?.ok && res.sync) {
        setSyncStatus(res.sync);
        setStatus(
          res.sync.lastError
            ? `云同步异常：${res.sync.lastError}`
            : enabled
              ? '已开启跨设备云同步并完成首次上传'
              : '已关闭跨设备云同步'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const pushCloudSync = async () => {
    setBusy(true);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'LD_SYNC_PUSH',
      } satisfies ExtensionMessage)) as { ok?: boolean; sync?: SyncStatus } | undefined;
      if (res?.ok && res.sync) {
        setSyncStatus(res.sync);
        setStatus(res.sync.lastError ? `上传失败：${res.sync.lastError}` : '已上传最新配置到云端');
      }
    } finally {
      setBusy(false);
    }
  };

  const pullCloudSync = async () => {
    setBusy(true);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'LD_SYNC_PULL',
      } satisfies ExtensionMessage)) as {
        ok?: boolean;
        config?: ExtensionConfig;
        sync?: SyncStatus;
        error?: string;
      };
      if (res?.sync) setSyncStatus(res.sync);
      if (res?.ok && res.config) {
        setConfig(res.config);
        setStatus('已从云端拉取配置并热同步到所有标签页');
      } else {
        setStatus(res?.error || '云端拉取失败');
      }
    } finally {
      setBusy(false);
    }
  };

  const clearRelayTraces = async () => {
    await chrome.runtime.sendMessage({ type: 'LD_CLEAR_RELAY' } satisfies ExtensionMessage);
    setStatus('已清空跨站阅读接力进度与回复草稿');
  };

  const triggerBossKeyNow = async () => {
    await chrome.runtime.sendMessage({ type: 'LD_BOSS_TRIGGER' } satisfies ExtensionMessage);
    setTabCtx((prev) => (prev.kind === 'host' ? { ...prev, mounted: false } : prev));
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
      setStatus('配置导入成功并已实时生效');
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

  const isSidePanelView = typeof window !== 'undefined' && window.innerHeight >= 640;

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
                <span class="ext-ver">v2.3</span>
              </div>
              <span class="ext-subtitle">当前：{activeMeta?.name || '原版界面'}</span>
            </div>
          </div>

          <div class="ext-head-acts">
            {!isSidePanelView && (
              <button
                type="button"
                class="ext-circle-btn"
                title="在 Chrome 侧边栏展开大屏管理"
                aria-label="在侧边栏展开"
                onClick={() => void openSidePanel()}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="4" width="18" height="16" rx="3" />
                  <path d="M15 4v16" />
                </svg>
              </button>
            )}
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
              ['backup', '工具'],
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
        {/* ── Smart Active-Tab Context Banner ─────────────────────────── */}
        <section class="ext-context-card" data-context-kind={tabCtx.kind}>
          <div class="ext-context-top">
            <div class="ext-context-meta">
              <div class="ext-context-title">
                <span
                  class={`ext-live-dot${tabCtx.mounted || tabCtx.kind === 'forum' ? ' is-live' : ''}`}
                  aria-hidden="true"
                />
                {tabCtx.kind === 'host'
                  ? `当前站点：${tabCtx.hostLabel || '真实办公站点'}`
                  : tabCtx.kind === 'forum'
                    ? `当前位于 LINUX DO · ${activeMeta?.name || '原版界面'}`
                    : '通用标签页 · 浏览器级老板键待命'}
              </div>
              <span class="ext-context-sub">
                {tabCtx.kind === 'host'
                  ? tabCtx.mounted
                    ? '无壳穿插已激活 · 随时按 Alt+B / Esc 0ms 瞬回'
                    : `休眠零占用 · 点击按钮或按 ${config?.hostFusion.toggleShortcut || 'Alt+M'} 穿插`
                  : tabCtx.kind === 'forum'
                    ? '0ms 零闪屏预绘 + 零重载热更新生效中'
                    : '打开 GitHub / 飞书 / 腾讯文档 / 钉钉 / 企邮可原地穿插'}
              </span>
            </div>

            {tabCtx.kind === 'host' && (
              <button
                type="button"
                class={`ext-btn ext-btn-sm${tabCtx.mounted ? '' : ' ext-btn-primary'}`}
                onClick={() => void toggleActiveHostFusion()}
              >
                {tabCtx.mounted ? '退出穿插' : '开启穿插'}
              </button>
            )}
          </div>

          <div class="ext-context-acts">
            <button
              type="button"
              class="ext-btn ext-btn-sm"
              disabled={sessionProbe.checking}
              onClick={() => void probeSession()}
            >
              {sessionProbe.checking ? '检测中…' : '检测源站登录态'}
            </button>
            {sessionProbe.text && (
              <span
                class={`ext-session-pill${
                  sessionProbe.tone === 'ok'
                    ? ' is-ok'
                    : sessionProbe.tone === 'warn'
                      ? ' is-warn'
                      : ''
                }`}
              >
                {sessionProbe.text}
              </span>
            )}
          </div>
        </section>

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
            <div class="ext-section-title">真实办公站点无壳穿插（{config.hostFusion.toggleShortcut}）</div>
            <div class="ext-group">
              {renderHostToggle('GitHub 原生寄生', 'github.com · Primer Issues / Thread', 'githubEnabled')}
              {renderHostToggle('飞书云文档 / 知识库', '*.feishu.cn / *.larkoffice.com 任意租户', 'feishuDocsEnabled')}
              {renderHostToggle('腾讯文档 / 企微微文档', 'docs.qq.com / doc.weixin.qq.com 表格与文档', 'tencentDocsEnabled')}
              {renderHostToggle('飞书网页聊天', '*.feishu.cn/next/messenger · 伪装群聊', 'feishuChatEnabled')}
              {renderHostToggle('钉钉网页版', 'im.dingtalk.com · 伪装群聊', 'dingtalkEnabled')}
              {renderHostToggle('腾讯企业邮箱', 'exmail.qq.com / wx.mail.qq.com / mail.qq.com', 'mailEnabled')}
            </div>

            <div class="ext-section-title">源站与伪装入口文案</div>
            <div class="ext-group">
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">跨站代理源站</span>
                  <span class="ext-row-hint">仅限白名单源站，复用浏览器登录态</span>
                </div>
                <select
                  class="ext-select"
                  value={config.hostFusion.apiOrigin}
                  onChange={(e) =>
                    void patchHostFusion({ apiOrigin: (e.target as HTMLSelectElement).value })
                  }
                >
                  <option value="https://linux.do">linux.do</option>
                  <option value="https://idcflare.com">idcflare.com</option>
                </select>
              </div>
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">在宿主导航/会话栏显示入口</span>
                  <span class="ext-row-hint">关闭后零 DOM 痕迹，仅按快捷键唤出</span>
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
                  <span class="ext-row-title">飞书文档 / 企邮入口名</span>
                  <span class="ext-row-hint">失焦自动保存</span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    class="ext-input"
                    type="text"
                    value={config.hostFusion.feishuDocsNavLabel}
                    title="飞书文档入口名"
                    style={{ width: '88px' }}
                    onBlur={(e) =>
                      void patchHostFusion({ feishuDocsNavLabel: (e.target as HTMLInputElement).value })
                    }
                  />
                  <input
                    class="ext-input"
                    type="text"
                    value={config.hostFusion.mailFolderLabel}
                    title="企业邮箱文件夹名"
                    style={{ width: '88px' }}
                    onBlur={(e) =>
                      void patchHostFusion({ mailFolderLabel: (e.target as HTMLInputElement).value })
                    }
                  />
                </div>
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

            <div class="ext-section-title">老板键、快捷键与跨站痕迹</div>
            <div class="ext-group">
              {renderHostToggle('窗口失焦自动隐身', '切出浏览器立即退出寄生页或遮罩', 'hideOnBlur')}
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">站内老板键动作</span>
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
              <div class="ext-row">
                <div class="ext-row-label">
                  <span class="ext-row-title">页内快捷键（穿插 / 老板）</span>
                  <span class="ext-row-hint">如 Alt+M、Alt+B</span>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    class="ext-input"
                    type="text"
                    value={config.hostFusion.toggleShortcut}
                    style={{ width: '74px' }}
                    onBlur={(e) =>
                      void patchHostFusion({ toggleShortcut: (e.target as HTMLInputElement).value })
                    }
                  />
                  <input
                    class="ext-input"
                    type="text"
                    value={config.hostFusion.bossKeyShortcut}
                    style={{ width: '74px' }}
                    onBlur={(e) =>
                      void patchHostFusion({ bossKeyShortcut: (e.target as HTMLInputElement).value })
                    }
                  />
                </div>
              </div>
            </div>

            <div class="ext-btn-row">
              <button
                type="button"
                class="ext-btn ext-btn-primary"
                style={{ flex: 1 }}
                data-boss-trigger-btn="1"
                onClick={() => void triggerBossKeyNow()}
              >
                触发全局老板键 ({config.hostFusion.bossKeyShortcut})
              </button>
              <button
                type="button"
                class="ext-btn"
                onClick={() => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}
              >
                浏览器快捷键
              </button>
            </div>
            <button
              type="button"
              class="ext-btn ext-btn-full ext-btn-danger"
              onClick={() => void clearRelayTraces()}
            >
              一键清空跨站接力进度与回复草稿痕迹
            </button>
          </>
        )}

        {config && tab === 'display' && (
          <>
            <div class="ext-section-title">快捷隐身（支持动态快捷键）</div>
            <div class="ext-group">
              {renderToggle('隐藏头像', '快捷键 Q', 'hideAvatars')}
              {renderToggle('隐藏表情（转 [alt]）', '快捷键 W', 'hideEmoji')}
              {renderToggle('隐藏楼内图片（[图] 占位）', '点击临时展开并按需代理 · 快捷键 E', 'hidePostImages')}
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
                  <span class="ext-row-hint">-4px ~ +4px 零重载实时生效</span>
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
          <GovernanceSection
            settings={config.settings}
            disabled={busy}
            onPatch={patchSettings}
            onStatus={setStatus}
            renderToggle={renderToggle}
          />
        )}

        {config && tab === 'backup' && (
          <ToolsSection
            config={config}
            activeMeta={activeMeta}
            tabCtx={tabCtx}
            readLater={readLater}
            syncStatus={syncStatus}
            busy={busy}
            importRef={importRef}
            onOpenReadLaterInHost={(item) => void openReadLaterInHost(item)}
            onOpenReadLaterInTab={openReadLaterInTab}
            onRemoveReadLater={(id) => void removeReadLater(id)}
            onToggleSync={(en) => void toggleCloudSync(en)}
            onPushSync={() => void pushCloudSync()}
            onPullSync={() => void pullCloudSync()}
            onExport={handleExport}
            onImport={(f) => void handleImport(f)}
            onReset={() => void handleReset()}
          />
        )}
      </main>

      <footer class="ext-status">
        <span class="ext-status-dot" aria-hidden="true" />
        <span class="ext-status-text">{status}</span>
      </footer>
    </div>
  );
}
