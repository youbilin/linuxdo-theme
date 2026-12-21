import { useEffect, useRef, useState } from 'preact/hooks';
import type { LdSettings } from '../../../shared/types/discourse';
import { DEFAULT_LOGO_SMALL } from '../../../shared/theme/runtime';
import {
  EXTENSION_THEMES,
  type ExtensionConfig,
  type ExtensionMessage,
  type ExtensionResponse,
  type ExtensionThemeId,
  type ExtensionThemeMeta,
  type HostFusionConfig,
  type HostTabStatus,
  type ReadLaterItem,
  type SyncStatus,
} from '../types';
import {
  CfAlertBanner,
  LiveHostBanner,
  LOCAL_LOGO,
  SectionHeader,
  ThemeSwatch,
  ToggleSwitch,
  type SessionProbeState,
} from './components';
import { DisplaySection } from './DisplaySection';
import { GovernanceSection } from './GovernanceSection';
import { HostsSection } from './HostsSection';
import { ToolsSection } from './ToolsSection';

type PanelTab = 'themes' | 'hosts' | 'display' | 'content' | 'backup';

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

const CORE_THEME_IDS: ExtensionThemeId[] = ['native', 'apple-ui'];
const DISGUISE_THEME_IDS: ExtensionThemeId[] = ['lark', 'word', 'excel', 'wecom', 'terminal'];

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

function TabIcon({ id }: { id: PanelTab }) {
  switch (id) {
    case 'themes':
      return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
          <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
          <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
          <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
          <path d="M12 2a10 10 0 0 0 0 20c.8 0 1.5-.7 1.5-1.5 0-.4-.1-.7-.4-1-.3-.3-.4-.6-.4-1 0-.8.7-1.5 1.5-1.5H16a6 6 0 0 0 6-6c0-4.9-4.5-9-10-9Z" />
        </svg>
      );
    case 'hosts':
      return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="14" rx="2" />
          <path d="M8 20h8M12 18v2" />
        </svg>
      );
    case 'display':
      return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4" />
        </svg>
      );
    case 'content':
      return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3Z" />
        </svg>
      );
    case 'backup':
      return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
        </svg>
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
  const bodyRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [tab]);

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

  const sessionCfRef = useRef(false);
  sessionCfRef.current = Boolean(sessionProbe.cf);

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

    const onRuntimeMessage = (msg: ExtensionMessage) => {
      if (msg?.type === 'LD_CF_CLEARED') {
        setStatus('✓ 已检测到原站过盾完成，正在刷新会话状态…');
        void probeSession();
      }
    };
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible' && sessionCfRef.current) {
        void probeSession();
      }
    };
    chrome.runtime.onMessage.addListener(onRuntimeMessage);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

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
        force: true,
      } satisfies ExtensionMessage)) as {
        ok?: boolean;
        loggedIn?: boolean;
        username?: string;
        trustLevel?: number;
        cf?: boolean;
        origin?: string;
        error?: string;
      };
      if (res?.ok && res.loggedIn && res.username) {
        setSessionProbe({
          checking: false,
          tone: 'ok',
          text: `已过盾 · @${res.username} (TL${res.trustLevel ?? 0})`,
          cf: false,
          origin: res.origin,
        });
      } else if (res?.cf) {
        setSessionProbe({
          checking: false,
          tone: 'warn',
          text: '需完成 Cloudflare 验证',
          cf: true,
          origin: res.origin,
        });
      } else if (res?.ok && !res.loggedIn) {
        setSessionProbe({
          checking: false,
          tone: 'warn',
          text: '已过盾 · 未登录 LINUX DO',
          cf: false,
          origin: res.origin,
        });
      } else {
        setSessionProbe({
          checking: false,
          tone: 'warn',
          text: res?.error || '连接检测失败',
          cf: Boolean(res?.cf),
          origin: res?.origin,
        });
      }
    } catch {
      setSessionProbe({ checking: false, tone: 'warn', text: '检测服务暂不可用' });
    }
  };

  const openCfVerifyTab = async () => {
    const origin = sessionProbe.origin || config?.hostFusion.apiOrigin || 'https://linux.do';
    try {
      await chrome.runtime.sendMessage({
        type: 'LD_OPEN_CF_VERIFY',
        origin,
      } satisfies ExtensionMessage);
      setStatus('已打开原站过盾验证页，完成勾选后将自动恢复');
    } catch {
      setStatus('打开验证页失败，请手动访问 linux.do');
    }
  };

  const triggerAutoRead = async () => {
    if ((tabCtx.kind === 'forum' || tabCtx.kind === 'host') && activeTabId !== null) {
      try {
        if (tabCtx.kind === 'host' && !tabCtx.mounted) {
          const res = (await chrome.tabs.sendMessage(activeTabId, {
            type: 'LD_HOST_TOGGLE',
            openAutoRead: true,
          } satisfies ExtensionMessage)) as { ok?: boolean; mounted?: boolean } | undefined;
          if (res?.ok) {
            setTabCtx((prev) => ({ ...prev, mounted: true }));
            setStatus('已开启穿插并打开「自动浏览」面板');
            return;
          }
        } else {
          await chrome.tabs.sendMessage(activeTabId, {
            type: 'LD_TOGGLE_AUTOREAD',
            open: true,
          } satisfies ExtensionMessage);
          setStatus('已在当前页面打开「自动浏览」面板');
          return;
        }
      } catch {
        /* fall back to opening LINUX DO */
      }
    }
    const origin = (config?.hostFusion.apiOrigin || 'https://linux.do').replace(/\/+$/, '');
    await chrome.tabs.create({ url: `${origin}/latest` });
    setStatus('已打开 LINUX DO，点击左下角或顶栏「自动浏览」即可开始');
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
        <ToggleSwitch
          checked={on}
          label={label}
          disabled={!config || busy}
          onToggle={() => void patchSettings({ [key]: !on } as Partial<LdSettings>)}
        />
      </div>
    );
  };

  const renderThemeCard = (t: ExtensionThemeMeta, wide = false) => {
    const active = config?.activeTheme === t.id;
    return (
      <button
        key={t.id}
        type="button"
        data-theme-card={t.id}
        class={`ext-theme-card${active ? ' is-active' : ''}${wide ? ' is-wide' : ''}`}
        disabled={busy}
        onClick={() => void selectTheme(t.id)}
      >
        <div class="ext-theme-card-head">
          <ThemeSwatch id={t.id} />
          <span class="ext-card-badge">
            {active ? (
              <>
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.5">
                  <path d="M3 8.5 6.5 12 13 4.5" />
                </svg>
                使用中
              </>
            ) : (
              t.badge
            )}
          </span>
        </div>
        <div class="ext-card-body">
          <span class="ext-card-name">{t.name}</span>
          <div class="ext-card-desc">{t.tagline}</div>
        </div>
      </button>
    );
  };

  const activeMeta = EXTENSION_THEMES.find((t) => t.id === config?.activeTheme);
  const coreThemes = CORE_THEME_IDS.map((id) => EXTENSION_THEMES.find((t) => t.id === id)!).filter(Boolean);
  const disguiseThemes = DISGUISE_THEME_IDS.map((id) => EXTENSION_THEMES.find((t) => t.id === id)!).filter(Boolean);

  const isDarkUi =
    config?.settings.theme === 'dark' ||
    (config?.settings.theme !== 'light' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const isSidePanelView = typeof window !== 'undefined' && window.innerHeight >= 640;
  const extVersion =
    (typeof chrome !== 'undefined' && chrome.runtime?.getManifest?.()?.version) || '2.3.0';
  const extVerLabel = `v${extVersion.replace(/\.0$/, '')}`;

  const quickStealthItems: Array<{ key: keyof LdSettings; label: string; hint: string }> = [
    { key: 'hideAvatars', label: '隐头像', hint: '隐藏用户头像 (Q)' },
    { key: 'hideEmoji', label: '隐表情', hint: '表情转文字 (W)' },
    { key: 'hidePostImages', label: '隐图片', hint: '楼内图转占位 (E)' },
    { key: 'watermarkEnabled', label: '防窥水印', hint: '全局防截屏水印' },
  ];

  return (
    <div class="ext-app">
      {/* ── Liquid Glass Sticky Header ──────────────────────────────────── */}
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
                <span class="ext-ver">{extVerLabel}</span>
              </div>
              <span class="ext-subtitle">当前：{activeMeta?.name || '原版界面'}</span>
            </div>
          </div>

          <div class="ext-head-acts">
            <button
              type="button"
              class="ext-circle-btn ext-circle-play"
              title="自动浏览（当前话题 / 随机未读 · Alt+Shift+A）"
              aria-label="自动浏览"
              onClick={() => void triggerAutoRead()}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.5v13l11-6.5-11-6.5Z" />
              </svg>
            </button>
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
              class="ext-circle-btn ext-circle-boss"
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
              <TabIcon id={id} />
              <span>{label}</span>
              {id === 'backup' && readLater.length > 0 && (
                <span class="ext-tab-dot" aria-hidden="true" />
              )}
            </button>
          ))}
        </nav>
      </header>

      <main ref={bodyRef} class="ext-body">
        <LiveHostBanner
          tabCtx={tabCtx}
          toggleShortcut={config?.hostFusion.toggleShortcut || 'Alt+M'}
          onToggleHost={() => void toggleActiveHostFusion()}
        />
        <CfAlertBanner
          sessionProbe={sessionProbe}
          onOpenCfVerify={() => void openCfVerifyTab()}
        />

        {!config && (
          <div class="ext-loading-box">
            <span class="ext-status-dot is-busy" aria-hidden="true" />
            <span>正在同步扩展配置…</span>
          </div>
        )}

        {config && tab === 'themes' && (
          <>
            <div class="ext-quick-stealth-strip" role="group" aria-label="高频摸鱼快捷开关">
              {quickStealthItems.map((item) => {
                const on = Boolean(config.settings[item.key]);
                return (
                  <button
                    key={String(item.key)}
                    type="button"
                    role="switch"
                    aria-checked={on}
                    title={item.hint}
                    disabled={busy}
                    class={`ext-quick-pill${on ? ' is-on' : ''}`}
                    onClick={() =>
                      void patchSettings({ [item.key]: !on } as Partial<LdSettings>)
                    }
                  >
                    <span class="ext-quick-pill-dot" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <SectionHeader title="现代与原生外观" badge="懒加载隔离" />
            <div class="ext-theme-grid">
              {coreThemes.map((t) => renderThemeCard(t, false))}
            </div>

            <SectionHeader title="深度办公与代码伪装" badge={`${disguiseThemes.length} 套`} />
            <div class="ext-theme-grid">
              {disguiseThemes.map((t) => renderThemeCard(t, t.id === 'terminal'))}
            </div>
          </>
        )}

        {config && tab === 'hosts' && (
          <HostsSection
            hostFusion={config.hostFusion}
            busy={busy}
            onPatch={patchHostFusion}
            onTriggerBossKey={() => void triggerBossKeyNow()}
            onClearRelay={() => void clearRelayTraces()}
          />
        )}

        {config && tab === 'display' && (
          <DisplaySection
            settings={config.settings}
            busy={busy}
            onPatch={patchSettings}
            onTriggerAutoRead={() => void triggerAutoRead()}
          />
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
            sessionProbe={sessionProbe}
            readLater={readLater}
            syncStatus={syncStatus}
            busy={busy}
            importRef={importRef}
            onProbeSession={() => void probeSession()}
            onOpenCfVerify={() => void openCfVerifyTab()}
            onTriggerAutoRead={() => void triggerAutoRead()}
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
        <span class={`ext-status-dot${busy ? ' is-busy' : ''}`} aria-hidden="true" />
        <span class="ext-status-text">{status}</span>
      </footer>
    </div>
  );
}
