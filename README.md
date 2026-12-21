<div align="center">

<img src="extension/icons/linuxdo-logo.png" alt="LINUX DO Logo" width="84" height="84" />

# LINUX DO Theme Studio & Workplace Fusion

**面向 [LINUX DO](https://linux.do/)（Discourse 3.5+）的无破绽办公伪装、全主题完整互动与轻量级 MV3 扩展**

[简体中文](README.md) · [English](README.en.md)

[![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3%20(1.25%20MB)-0071e3?style=flat-square&logo=googlechrome&logoColor=white)](#快速安装)
[![Preact 10](https://img.shields.io/badge/UI-Preact%2010%20%2B%20TypeScript-673ab8?style=flat-square&logo=preact&logoColor=white)](#工程架构与安全边界)
[![Standalone Themes](https://img.shields.io/badge/Standalone%20Themes-6%20Themes-10b981?style=flat-square)](#站内-6-大独立主题)
[![Workplace Hosts](https://img.shields.io/badge/Real--Site%20Fusion-6%20Workplaces-f59e0b?style=flat-square)](#真实办公站点无壳穿插融合)
[![Userscripts](https://img.shields.io/badge/Dual--Build-MV3%20%2B%20Userscripts-24292f?style=flat-square)](#快速安装)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

</div>

---

> **核心体验**：告别高仿 Demo 的「塑料穿帮感」与功能残缺的伪装壳。  
> 在 **GitHub、飞书云文档/聊天、腾讯文档、钉钉、企业邮箱** 中，保留真实顶栏、侧栏、地址栏与 Favicon，仅在主工作区原地无壳穿插；全系 6 套主题与真实办公宿主共享 **完整发帖、实时标签、Markdown 预览、阅读进度同步** 与 **多职业自适应老板键遮罩（默认通用办公周报文档，可选排期表格/开发终端）**，整套 MV3 扩展仅 **1.25 MB**。

---

## 为什么选择它

- **极简无破绽伪装（Zero-Tell Stealth）**：真实办公宿主与伪装主题全面去除了显眼的脚本/论坛按钮文案，Excel 与腾讯文档表格以 **全视口空网格 + 实时活动单元格公式栏** 铺满屏幕；站内按下全局老板键 `Alt+B` 不再是突兀白屏，而是 **默认切换至通用办公周报文档（可按职业在扩展面板选择周报文档 / 数据排期表 / 开发终端 / 极简空白页，并自动匹配 Excel/Terminal 主题）**，办公站点则 0ms 无痕还原原生页面。
- **独立高还原终端三态（Terminal TUI）**：真正区分三种终端形态（快捷键 `1` / `2` / `3`）——**Claude Code CLI**（暖黑终端、陶土橙 `Claude Code v2.1` 欢迎框与像素吉祥物、`Resume Session` 列表、`❯` 用户提示块 / `✻ Brewed` / `●` 工具流与 `⏵⏵ bypass permissions on` 底栏）、**OpenAI Codex CLI**（极简纯黑单色终端、`>_ OpenAI Codex` 启动框、`› Threads` 与 `• Explored` 回复流）与 **Neovim IDE**（Tokyo Night + 左侧工程目录树 + TS/Rust/Py/Go 代码嵌入缓冲，按 `x` / `b` / `l` 按需切换）。
- **全主题与宿主固定极简回复栏 + 完整发帖**：不再只有 Apple UI 能发帖——通过共享 `TopicComposerModal`，全系 6 套主题与 GitHub / 飞书真实宿主均支持发起新话题；所有话题阅读页（含飞书云文档、Word、Excel、企微、GitHub、邮箱）现已统一配备 **底部固定约 42px 极简可展开回复栏（`CompactReplyDock` / 可折叠 Apple `ReplyDock`）**，即使长楼层无限加载期间也能随时点击一行即回、展开完整 Markdown 编辑器，告别拉不到底回不了帖的痛点。
- **Apple UI 液态玻璃控制中心 + 高频快捷隐身条**：Popup 与 Chrome 侧边栏双态同步，首屏内置 **4 键快捷隐身条（隐头像 / 隐表情 / 隐图片 / 防窥水印）**，自动感知当前标签页提供一键穿插与过盾登录态检测；修改任意配置 **零重载原地热同步**。
- **6 大真实办公站点穿插 + 跨站阅读接力**：覆盖 **GitHub、飞书云文档/知识库（通配 `*.feishu.cn` / `*.larkoffice.com`）、飞书网页聊天、腾讯文档（表格 + 文档）、钉钉网页版、腾讯企业邮箱**。公司域名 **零 `localStorage` 痕迹**，楼内图经 Service Worker 按需代理转本地 Data URL（绕开严格 CSP 且不泄 Referer），支持在 GitHub 读到一半后切到飞书继续接力同一楼层与回复草稿。
- **共享 Chunk 轻量化 MV3 架构（1.25 MB）**：公共 `preact` / `shared-core` / `ui` ES Chunk 跨 6 套主题与 5 大宿主按需复用（较单入口重复打包体积缩减 **77%**），未启用主题与未激活站点保持 **0 字节 UI 内存占用**；支持 `linux.do` `0ms` 零闪屏预绘（自动识别并放行 Cloudflare 人机验证页）。

---

## 实机效果预览

### 1. Apple UI 风格扩展面板（浅色 / 深色 / 真实站点控制）

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/showcase/panel-apple-light-themes.png" alt="Apple UI Extension Panel Light" width="260" /><br />
      <sub><b>Ceramic Light · 主题切换</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/showcase/panel-apple-dark-themes.png" alt="Apple UI Extension Panel Dark" width="260" /><br />
      <sub><b>Obsidian Dark · 深色模式</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/showcase/panel-apple-light-hosts.png" alt="Apple UI Extension Panel Hosts" width="260" /><br />
      <sub><b>真实站点穿插与全局老板键</b></sub>
    </td>
  </tr>
</table>

### 2. 真实办公站点无壳穿插融合（保留真实顶栏 / 侧栏 / URL / Favicon）

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/github-list-light.png" alt="GitHub Primer Embedded Light" /><br />
      <sub><b>GitHub · Primer Issues 原生寄生（浅色）</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/github-topic-dark.png" alt="GitHub Primer Embedded Dark" /><br />
      <sub><b>GitHub · Issue 讨论串原地阅读（深色自动同步）</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/feishu-embedded.png" alt="Feishu Cloud Docs Embedded" /><br />
      <sub><b>飞书云文档 · 任意租户前缀无壳白纸画布</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/feishu-chat-embedded.png" alt="Feishu Web Chat Embedded" /><br />
      <sub><b>飞书 / 钉钉网页聊天 · 左侧伪装群聊原地聊天区</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/tencent-sheet-embedded.png" alt="Tencent Docs Sheet Embedded" /><br />
      <sub><b>腾讯文档表格 · 隐藏原生 Canvas 原地接管 Sheet_Notes</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/mail-embedded.png" alt="Enterprise Mail Embedded" /><br />
      <sub><b>腾讯企业邮箱 · 左侧归档文件夹原地收件箱/阅读器</b></sub>
    </td>
  </tr>
</table>

### 3. 站内 6 套独立 Preact 主题一览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/apple-ui/01-feed-light.png" alt="Apple UI Light" /><br />
      <sub><b>Apple UI · macOS / iPadOS Liquid Glass</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/lark-topic-light.png" alt="Lark Docs Theme" /><br />
      <sub><b>飞书云文档 (`lark`) · 连续白纸文档与所有者引用块</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/word-topic-light.png" alt="Word Document Theme" /><br />
      <sub><b>Word 文档视图 (`word`) · 分组功能区 + 大纲窗格 + 980px 白纸</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/excel-list-tencent.png" alt="Excel Spreadsheet Theme" /><br />
      <sub><b>Excel 摸鱼表格 (`excel`) · 腾讯文档 / MS Office 双皮肤</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/wecom-split-light.png" alt="WeCom Theme" /><br />
      <sub><b>企业微信 (`wecom`) · 三栏 IM（含底部极简固定回复栏）</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-list-claude.png" alt="Claude Code CLI Startup & Session Picker" /><br />
      <sub><b>终端 TUI (`terminal`) · 1: Claude Code CLI 启动框与会话列表</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-list-codex.png" alt="OpenAI Codex CLI Startup & Threads" /><br />
      <sub><b>终端 TUI (`terminal`) · 2: OpenAI Codex CLI 极简纯黑终端首页</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-claude.png" alt="Claude Code CLI Conversation Stream" /><br />
      <sub><b>终端 TUI (`terminal`) · Claude Code CLI（✻ Brewed / ● 回复流 + 底栏）</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-codex.png" alt="OpenAI Codex CLI Conversation Stream" /><br />
      <sub><b>终端 TUI (`terminal`) · OpenAI Codex CLI（• Explored └ 探索树回复流）</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-nvim.png" alt="Neovim Code Buffer Theme" /><br />
      <sub><b>终端 TUI (`terminal`) · 3: Neovim IDE（目录树 + 代码嵌入缓冲）</b></sub>
    </td>
  </tr>
</table>

<details>
<summary>点击展开更多 <strong>Apple UI</strong> 深度功能截图（悬浮阅读页 / 全站版块菜单 / ⌘K Spotlight / Connect 等级进度 / 深色模式）</summary>
<br />
<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/02-topic-sheet-light.png" alt="Topic Sheet Light" /><br /><sub>iPadOS 悬浮阅读浮层</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/03-category-mega-menu.png" alt="Category Mega Menu" /><br /><sub>全站版块 Mega Menu</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/05-spotlight.png" alt="Spotlight" /><br /><sub>⌘K 全局 Spotlight 搜索</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/10-connect-level.png" alt="Connect Trust Level" /><br /><sub>Connect 信任等级环形进度</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/07-feed-dark.png" alt="Obsidian Dark Feed" /><br /><sub>Obsidian Dark 信息流</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/08-topic-sheet-dark.png" alt="Obsidian Dark Sheet" /><br /><sub>Obsidian Dark 阅读浮层</sub></td>
  </tr>
</table>
</details>

---

## 站内 6 大独立主题

> 所有主题均采用 **100% Preact** 构建，严格保持各自视觉纯正，自动继承全量共享能力、分类子等级细选、发帖弹窗与点击用户卡片。

| 主题 ID | 展示名称 | 视觉定位与核心特性 | 上游致敬 / 参考 | 独立油猴产物 |
| :--- | :--- | :--- | :--- | :--- |
| `apple-ui` | **Apple UI** | Ceramic Light / Obsidian Dark 液态玻璃、未读左侧强调条、悬浮阅读纸张、原生 Chat、LDC 积分与 Connect 等级 | 原创 | `themes/apple-ui/dist/linuxdo-apple-ui.user.js` |
| `lark` | **飞书云文档** | 云文档文件列表、连续白纸文档页、黄色所有者引用块、顶部面包屑与新建云文档 | [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) | `themes/lark/dist/linuxdo-lark.user.js` |
| `word` | **Word 文档视图** | 蓝色标题栏、高密度分组 Ribbon 功能区、左侧大纲导航窗格、980px A4 白纸页、24px 状态栏 | [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) | `themes/word/dist/linuxdo-word.user.js` |
| `excel` | **Excel 摸鱼表格** | 腾讯文档 / MS Excel 双皮肤、全视口空网格线、实时单元格公式栏、元数据前置列、Boost 批注 | [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) | `themes/excel/dist/linuxdo-excel.user.js` |
| `wecom` | **企业微信** | 纯独立企业微信 5.x 三栏 IM、可拖拽分栏宽度、会话伪装、发起新讨论与即时消息流 | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/wecom/dist/linuxdo-wecom.user.js` |
| `terminal` | **终端 TUI** | 真实还原 Claude Code CLI（暖黑 + 陶土橙 + `✻ Brewed`/`●`）与 OpenAI Codex CLI（纯黑单色 + `>_ OpenAI Codex` + `• Explored`）纯终端对话；`nvim` 模式保留目录树与 TS/Rust/Py/Go 代码嵌入缓冲 | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/terminal/dist/linuxdo-terminal.user.js` |

---

## 真实办公站点无壳穿插融合

保留真实办公网站的顶栏、侧栏、地址栏与 Favicon，仅在主画布内无壳渲染对应风格内容：

| 真实办公站点 | 支持域名（通配任意企业租户） | 穿插视觉与触发方式 |
| :--- | :--- | :--- |
| **GitHub** | `github.com/*` | 仓库顶栏 `Notes` Tab 或 `Alt+M`，自动同步 Light/Dark Primer Issues、新建 Issue 与讨论串 |
| **飞书云文档 / 知识库** | `*.feishu.cn/*`, `*.larkoffice.com/*`, `*.larksuite.com/*` | 左侧导航「共享备忘」或 `Alt+M`，原地无壳展开飞书白纸云文档与新建 |
| **飞书网页聊天** | `*.feishu.cn/next/messenger*`, `*.larkoffice.com/next/messenger*` | 左侧真实会话列表插入伪装群聊（默认「研发周报同步群」），右侧原地聊天流 |
| **腾讯文档 / 企微微文档** | `docs.qq.com/*`, `*.docs.qq.com/*`, `doc.weixin.qq.com/*` | 表格页隐藏真实 `<canvas>` 接管底部 `Sheet_Notes`（全视口网格）；文档页切换为 A4 白纸 |
| **钉钉网页版** | `im.dingtalk.com/*` | 左侧真实会话列表插入伪装群聊，右侧原地聊天流 |
| **腾讯企业邮箱** | `exmail.qq.com/*`, `*.exmail.qq.com/*`, `wx.mail.qq.com/*`, `mail.qq.com/*` | 左侧文件夹栏插入「归档周报」，右侧原地收件箱与邮件阅读视图 |

> **极速防穿帮逃生**：任意时刻按 `Alt+B`（全局老板键）、`Esc`、点击宿主任意真实导航/同事聊天/工作表标签，或开启「窗口失焦自动隐身」，真实办公站点 **0ms 还原全部原生页面**，同时 `linux.do` 标签页自动切入拟真老板键遮罩（默认通用办公周报文档，可选数据排期表/开发终端/空白页）或跳转预设安全网址。

---

## 常用快捷键一览

| 快捷键 | 作用域 | 功能 |
| :--- | :--- | :--- |
| `Alt + M` | 6 大真实办公站点 | 原地开启 / 退出无壳穿插模式 |
| `Alt + B` | 全局（真实站点 + `linux.do`） | **全局老板键**：办公站点 0ms 还原原页，站内切入通用周报/表格/终端遮罩或跳转 |
| `Esc` | 真实站点穿插页 / 弹窗 | 逐层关闭浮层，无浮层时退出穿插 |
| `Q` / `W` / `E` | 站内全主题 + 原版页 | 快捷隐藏头像 / 隐藏表情 / 隐藏楼内图片 |
| `R` / `H` | 站内全主题 + 原版页 | 快捷切换只看楼主 / 隐藏侧边栏 |
| `1` / `2` / `3` / `l` / `x` / `b` / `n` | 终端 TUI (`terminal`) | 切 Claude / Codex / Neovim · 切语言 · 代码嵌入 · 目录树 · 新建缓冲 |
| `/` 或 `⌘K` | 站内主题 | 唤出快速搜索 |

---

## 快速安装

### 方式一：安装 Manifest V3 浏览器扩展（推荐，全功能 + 1.25 MB 轻量整包）

```bash
# 1. 克隆仓库并安装依赖（需要 Node.js >= 20）
git clone https://github.com/youbilin/linuxdo-theme.git
cd linuxdo-theme
npm install

# 2. 构建 MV3 浏览器扩展（输出至 extension/dist/，共享 ES Chunk 自动拆分）
npm run build:extension

# 3. 一键打包 Chrome Web Store & Microsoft Edge Add-ons 商店发布包（输出至 release/）
npm run pack:extension
```

打开 Chrome / Edge 浏览器访问 `chrome://extensions` → 开启右上角 **「开发者模式」** → 点击 **「加载已解压的扩展程序」** → 选择本仓库下的 `extension/dist/` 目录即可使用。

### 方式二：单独安装某个主题的油猴脚本（`.user.js`）

如果你只需要站内某一套主题，可直接安装对应单文件构建产物（Tampermonkey / Violentmonkey / ScriptCat）：

- `themes/apple-ui/dist/linuxdo-apple-ui.user.js`
- `themes/lark/dist/linuxdo-lark.user.js`
- `themes/word/dist/linuxdo-word.user.js`
- `themes/excel/dist/linuxdo-excel.user.js`
- `themes/wecom/dist/linuxdo-wecom.user.js`
- `themes/terminal/dist/linuxdo-terminal.user.js`

---

## 工程架构与安全边界

<details>
<summary>点击展开：共享 16 项能力内核、MV3 共享 Chunk 架构、CF 防护机制与开发验证脚本</summary>

<br />

```mermaid
flowchart LR
  subgraph Shared["shared/ 统一能力内核 (Preact + TS)"]
    API["Discourse API / HttpTransport"]
    Store["StorageBackend (跨 Chunk 桥接)"]
    Feat["16 项共享 Feature + LIFO Scope"]
    Hooks["useThemeShell / TopicComposerModal / PostGapBar"]
  end

  subgraph Userscripts["独立油猴脚本 (.user.js)"]
    T1["apple-ui / lark / word / excel / wecom / terminal"]
  end

  subgraph MV3["Chrome / Edge MV3 浏览器扩展 (1.25 MB)"]
    SW["Service Worker (配置同步 + 白名单跨站代理 + 全局老板键)"]
    Panel["Apple UI 扩展面板 (Popup / Side Panel)"]
    Content["content.js (站内 0ms Prepaint + 懒加载宿主)"]
    HostBoot["host-boot.js (真实站点休眠引导 + 3 层槽位引擎)"]
    Chunks["共享 ES Chunks (chunks/*.js) + 按需入口 (themes/*.js & hosts/*.js)"]
  end

  Shared --> Userscripts
  Shared --> MV3
  Panel <--> SW
  Content <--> SW
  HostBoot <--> SW
  Content -. 按需加载 .-> Chunks
  HostBoot -. 激活时加载 .-> Chunks
```

- **16 项共享能力与确定性清理**：由 LIFO `Scope` 容器与单一 rAF 合流 `MutationObserver` 驱动，覆盖隐身显示（隐藏头像/表情/图片/侧栏、字号与图宽滑块）、社区治理（黑名单、彩色用户备注、ReDoS 防护关键词屏蔽、水贴折叠、关注词高亮、只看楼主）、阅读增强（缩放旋转灯箱、引用返回栈、顺序分页与 `PostGapBar` 补齐、内置投票、用户卡片、TL3 精确可见楼层阅读上报、防窥水印、本地稍后阅读队列与可选 `chrome.storage.sync` 分片同步）。
- **零妥协的安全与防 CF 边界**：Service Worker 跨站代理严格限制白名单源站（仅 `linux.do` / `idcflare.com`），内置并发上限（API/媒体各 2 并发 + 节拍间隔）与 CF/429 熔断冷却；遇到 Cloudflare 验证时诚实暂停并保持零绕过，用户在 `linux.do` 完成校验后自动恢复全部办公标签页。

```bash
# 列出自动发现的所有主题
npm run theme:list

# 全量校验：架构契约 + 65 项单元测试 + 16 项测试脚手架自检 + 15 项模板自检 + 全主题/扩展类型检查与构建
npm run verify

# 真实 Chromium 加载 MV3 扩展全链路 E2E 验收（21 项断言覆盖全主题切换 + 真实宿主 + 跨站接力 + 全局老板键）
npm run verify:extension

# 单独开发 / 构建 / 创建主题
npm run dev:theme -- terminal
npm run build -- --theme=excel
npm run theme:create -- my-theme "My Theme" --verify
```

更多工程规范参阅：[架构文档 (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md) · [新主题开发指南 (`docs/THEME-AUTHORING.md`)](docs/THEME-AUTHORING.md) · [V2 宿主融合设计 (`docs/DESIGN-V2.md`)](docs/DESIGN-V2.md)

</details>

---

## 开源致谢

本项目的 5 套办公伪装主题与共享增强能力深受以下优秀开源社区项目启发并致敬原作者：

- [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) — Excel 摸鱼表格设计灵感与完备的社区治理、隐身显示、水印/灯箱/快捷键功能体系
- [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) — 飞书云文档视觉布局与连续文档页阅读体验
- [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) — Word 功能区、大纲导航窗格与 A4 白纸阅读视图
- [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) — 企业微信 IM 与终端 TUI（Claude Code / Codex）视觉设计、投票与引用楼层交互灵感

## License

Released under the [MIT License](LICENSE).
