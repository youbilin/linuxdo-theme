import type { LdSettings } from '../../shared/types/discourse';

export type ExtensionThemeId =
  | 'native'
  | 'lark'
  | 'word'
  | 'excel'
  | 'wecom'
  | 'terminal'
  | 'apple-ui';

export interface ExtensionThemeMeta {
  id: ExtensionThemeId;
  name: string;
  tagline: string;
  source: string;
  badge: string;
}

export const EXTENSION_THEMES: readonly ExtensionThemeMeta[] = [
  {
    id: 'native',
    name: '原版界面 (Native)',
    tagline: '保留 Discourse 原生外观，仅运行共享摸鱼与内容增强功能',
    source: 'Discourse 原生',
    badge: '默认',
  },
  {
    id: 'lark',
    name: '飞书云文档',
    tagline: '云文档文件表格 + 连续白纸文档页 + 黄色所有者引用块',
    source: 'starwingcc/linuxdo-lark-ui',
    badge: '办公文档',
  },
  {
    id: 'word',
    name: 'Word 文档视图',
    tagline: '蓝色标题栏 + 功能区选项卡 + 章节导航窗格 + 980px 白纸文档',
    source: 'gbxhq/discourse-word-ui',
    badge: '办公文档',
  },
  {
    id: 'excel',
    name: 'Excel 摸鱼表格',
    tagline: '腾讯文档 / MS Excel 双皮肤 + 公式栏 + 行号 + 元数据前置 + 批注',
    source: 'urzeye/tampermonkey-scripts',
    badge: '办公表格',
  },
  {
    id: 'wecom',
    name: '企业微信',
    tagline: '纯独立企业微信 5.x 三栏 IM + 会话伪装 + 气泡阅读 + 即时回复',
    source: 'czm15053/linuxdo-idea-ui',
    badge: '办公 IM',
  },
  {
    id: 'terminal',
    name: '终端 TUI',
    tagline: 'Claude Code / Codex / Neovim 代码嵌入伪装 · TS/Rust/Py/Go 行号缓冲 + 工程树',
    source: 'czm15053/linuxdo-idea-ui',
    badge: '代码伪装',
  },
  {
    id: 'apple-ui',
    name: 'Apple UI',
    tagline: 'macOS / iPadOS Liquid Glass · 悬浮纸张 · 聊天与生态集成',
    source: 'Linuxdo-theme',
    badge: '现代全功能',
  },
];

export const VALID_THEME_IDS = new Set<string>(EXTENSION_THEMES.map((t) => t.id));

export const EXTENSION_CONFIG_KEY = 'ld_ext_config_v2';

export type BossMaskStyle = 'auto' | 'doc' | 'sheet' | 'terminal' | 'blank';

export interface HostFusionConfig {
  /** Enable GitHub native Primer Issues/Discussions parasitism. */
  githubEnabled: boolean;
  /** Show subtle native-styled "Notes" tab in GitHub repo UnderlineNav. */
  githubShowNavTab: boolean;
  /** Enable Feishu / Lark Cloud Docs embedded fusion (*.feishu.cn / *.larkoffice.com). */
  feishuDocsEnabled: boolean;
  /** Custom nav entry text inside Feishu Drive/Wiki sidebar. */
  feishuDocsNavLabel: string;
  /** Enable Feishu Web Messenger embedded group chat fusion. */
  feishuChatEnabled: boolean;
  /** Enable Tencent Docs embedded Sheet (Excel) & Doc (Word) fusion. */
  tencentDocsEnabled: boolean;
  /** Custom bottom sheet tab name in Tencent Docs Sheet view. */
  tencentSheetLabel: string;
  /** Enable DingTalk Web embedded group chat fusion (im.dingtalk.com). */
  dingtalkEnabled: boolean;
  /** Custom disguised group chat name in Feishu / DingTalk session list. */
  chatGroupLabel: string;
  /** Enable Enterprise Mail embedded inbox/reader fusion (exmail.qq.com / wx.mail.qq.com). */
  mailEnabled: boolean;
  /** Custom folder label in Enterprise Mail sidebar. */
  mailFolderLabel: string;
  /** Show subtle native nav/list entry across all enabled workplace hosts. */
  showHostNavEntry: boolean;
  /** Shortcut to toggle host parasitism (default: Alt+M). */
  toggleShortcut: string;
  /** Global boss key shortcut (default: Alt+B). */
  bossKeyShortcut: string;
  /** Automatically restore real work page / activate mask when browser loses focus. */
  hideOnBlur: boolean;
  /** Behavior on linux.do tabs when Boss Key fires: fullscreen neutral mask or redirect. */
  bossKeyMode: 'mask' | 'redirect';
  /** Visual preset for the fullscreen Boss Mask on linux.do (`auto` defaults to universal office doc). */
  bossMaskStyle: BossMaskStyle;
  /** Safe work URL for redirect mode (must be https://). */
  bossKeyUrl: string;
  /** Discourse API origin for cross-site host proxy. */
  apiOrigin: string;
}

export const DEFAULT_HOST_FUSION: HostFusionConfig = {
  githubEnabled: true,
  githubShowNavTab: true,
  feishuDocsEnabled: true,
  feishuDocsNavLabel: '共享备忘',
  feishuChatEnabled: true,
  tencentDocsEnabled: true,
  tencentSheetLabel: 'Sheet_Notes',
  dingtalkEnabled: true,
  chatGroupLabel: '研发周报同步群',
  mailEnabled: true,
  mailFolderLabel: '归档周报',
  showHostNavEntry: true,
  toggleShortcut: 'Alt+M',
  bossKeyShortcut: 'Alt+B',
  hideOnBlur: false,
  bossKeyMode: 'mask',
  bossMaskStyle: 'auto',
  bossKeyUrl: 'https://github.com',
  apiOrigin: 'https://linux.do',
};

export interface ExtensionConfig {
  activeTheme: ExtensionThemeId;
  settings: LdSettings;
  hostFusion: HostFusionConfig;
  revision: number;
}

export interface ProxyFetchRequest {
  type: 'LD_PROXY_FETCH';
  url: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export type ProxyFetchResponse =
  | { ok: true; status: number; text: string; headers: string; finalUrl: string }
  | { ok: false; status: number; error: string; cfPaused?: boolean };

export interface ProxyMediaRequest {
  type: 'LD_PROXY_MEDIA';
  url: string;
  timeoutMs?: number;
}

export type ProxyMediaResponse =
  | { ok: true; dataUrl: string; mime: string; bytes: number }
  | { ok: false; status: number; error: string };

export interface HostTabStatus {
  kind: 'forum' | 'host' | 'other';
  hostId?: string;
  hostLabel?: string;
  enabled?: boolean;
  mounted?: boolean;
  url?: string;
}

export interface HostRelayTopic {
  id: number;
  slug?: string;
  title?: string;
  postNumber?: number;
}

export interface HostRelayState {
  feedKind: string;
  activeCategoryId: number | null;
  activeTopic: HostRelayTopic | null;
  scrollTop: number;
  drafts: Record<string, string>;
  updatedAt: number;
}

export interface ReadLaterItem {
  id: number;
  slug?: string;
  title: string;
  categoryName?: string;
  postsCount?: number;
  savedAt: number;
}

export interface SyncStatus {
  enabled: boolean;
  lastSyncedAt: number | null;
  lastError: string | null;
}

export type ExtensionMessage =
  | { type: 'LD_GET_CONFIG' }
  | { type: 'LD_SET_THEME'; themeId: ExtensionThemeId }
  | { type: 'LD_PATCH_SETTINGS'; patch: Partial<LdSettings> }
  | { type: 'LD_PATCH_HOST_CONFIG'; patch: Partial<HostFusionConfig> }
  | { type: 'LD_RESET_SETTINGS' }
  | { type: 'LD_IMPORT_CONFIG'; rawJson: string }
  | { type: 'LD_CONFIG_UPDATED'; config: ExtensionConfig }
  | { type: 'LD_BOSS_TRIGGER'; sourceTabId?: number }
  | { type: 'LD_HOST_TOGGLE'; topic?: HostRelayTopic; openAutoRead?: boolean }
  | { type: 'LD_TOGGLE_AUTOREAD'; open?: boolean; mode?: 'current' | 'random' }
  | { type: 'LD_HOST_GET_STATUS' }
  | { type: 'LD_CHECK_SESSION'; force?: boolean }
  | { type: 'LD_OPEN_CF_VERIFY'; origin?: string; url?: string; active?: boolean; autoClose?: boolean }
  | { type: 'LD_CF_VERIFIED'; origin?: string; autoClose?: boolean }
  | { type: 'LD_CF_BLOCKED_HINT'; origin?: string; sourceUrl?: string }
  | { type: 'LD_CLEAR_CF_COOLDOWN'; origin?: string }
  | { type: 'LD_CF_CLEARED'; origin: string }
  | {
      type: 'LD_TAB_FETCH';
      path: string;
      method?: string;
      headers?: Record<string, string>;
      body?: string;
      timeoutMs?: number;
    }
  | { type: 'LD_BG_SLEEP'; ms: number }
  | { type: 'LD_GET_RELAY' }
  | { type: 'LD_SET_RELAY'; relay: HostRelayState }
  | { type: 'LD_CLEAR_RELAY' }
  | { type: 'LD_GET_READ_LATER' }
  | { type: 'LD_TOGGLE_READ_LATER'; item: Omit<ReadLaterItem, 'savedAt'> }
  | { type: 'LD_REMOVE_READ_LATER'; topicId: number }
  | { type: 'LD_SYNC_GET_STATUS' }
  | { type: 'LD_SYNC_SET_ENABLED'; enabled: boolean }
  | { type: 'LD_SYNC_PUSH' }
  | { type: 'LD_SYNC_PULL' }
  | ProxyFetchRequest
  | ProxyMediaRequest;

export type ExtensionResponse =
  | { ok: true; config: ExtensionConfig }
  | { ok: false; error: string };
