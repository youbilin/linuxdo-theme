<div align="center">

<img src="extension/icons/linuxdo-logo.png" alt="LINUX DO Logo" width="84" height="84" />

# LINUX DO Theme Studio & Workplace Fusion

**面向 [LINUX DO](https://linux.do/)（Discourse 3.5+）的新一代全 Preact 多主题切换、真实办公站点无壳穿插融合与浏览器扩展工程**

[简体中文](README.md) · [English](README.en.md)

[![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-0071e3?style=flat-square&logo=googlechrome&logoColor=white)](#快速安装)
[![Preact 10](https://img.shields.io/badge/UI-Preact%2010%20%2B%20TypeScript-673ab8?style=flat-square&logo=preact&logoColor=white)](#架构与工程保障)
[![Standalone Themes](https://img.shields.io/badge/Standalone%20Themes-6%20Themes-10b981?style=flat-square)](#站内-6-大独立主题)
[![Workplace Hosts](https://img.shields.io/badge/Real--Site%20Fusion-6%20Workplaces-f59e0b?style=flat-square)](#真实办公站点无壳穿插融合)
[![Userscripts](https://img.shields.io/badge/Dual--Build-MV3%20%2B%20Userscripts-24292f?style=flat-square)](#双产物构建)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

</div>

---

> **核心理念**：不把多套 UI 硬塞成杂交外壳，也不在真实办公网站上挂突兀的「侧边栏浮窗助手」。  
> 所有主题共用一套经过严格内存与性能治理的 **`shared/` Preact 能力内核**，一份源码双构建为 **Manifest V3 懒加载浏览器扩展** 与 **独立单文件 `.user.js` 油猴脚本**；在 GitHub、飞书云文档/聊天、腾讯文档、钉钉与企业邮箱中，采用 **「借真壳 · 藏真画布 · 原地槽位穿插 · 0ms 老板键瞬回」** 的非破坏性寄生架构，还原度与防穿帮一步到位。

---

## 核心亮点

- **Apple UI 液态玻璃扩展控制中心（Popup + Chrome 侧边栏双态）**：内置 Ceramic Light / Obsidian Dark 双色模式，顶部自动感知当前标签页（飞书/GitHub/腾讯文档/钉钉/企邮/LINUX DO）提供一键穿插与源站登录态检测；支持在 **原版界面 + 6 套独立主题** 间零刷新热切换、修改任意设置 **零重载原地生效**，未启用主题 **0 字节内存占用**。
- **6 大真实办公站点「无壳穿插」+ 跨站阅读接力**：覆盖 **GitHub、飞书云文档/知识库（支持任意租户前缀如 `*.feishu.cn` / `*.larkoffice.com`）、飞书网页聊天、腾讯文档/企微微文档（表格 + 文档双态）、钉钉网页版、腾讯企业邮箱**。默认零 UI 休眠且 **公司域名零 `localStorage` 痕迹**；楼内图通过 Service Worker 按需代理转本地 Data URL（绕开严格 CSP 裂图且不暴露宿主 Referer）；在 GitHub 看到一半按老板键躲避，切到飞书按 `Alt+M` 即可自动接力同一话题楼层与未发回复草稿。
- **0ms 零闪屏首帧 + 浏览器级全局老板键（MV3 `chrome.commands`）**：`linux.do` 打开瞬间同步隐藏原站（自动跳过 Cloudflare 验证页），彻底消除伪装前的原站闪屏；`Alt+B` 注册为浏览器级全局快捷键，即使焦点在地址栏、DevTools 或其他非办公标签页也能瞬间全局隐身。
- **本地稍后阅读 + 可选分片云同步**：在任意真实办公站点穿插页一键收藏话题至「本地稍后阅读」（不留浏览器书签痕迹），支持直接在当前办公页穿插续看；可选开启 `chrome.storage.sync` 自动分片云同步（默认关闭，仅同步配置与名单，阅读接力与历史仅留本地）。
- **6 套纯血独立 Preact 主题（零杂交）**：完整收录并 100% Preact 重构 **Apple UI、飞书云文档、Word 文档视图、Excel 摸鱼表格（腾讯文档 / MS Office 双皮肤）、纯独立企业微信 5.x、终端 TUI（Claude Code / Codex 双配色）**，1:1 矢量图标 + 真实站点 Favicon/标签页标题伪装。
- **共享 16 项 Discourse & 摸鱼增强内核 + 分类等级细选**：一次编写，所有主题、原版页面与真实站点穿插页全量复用——含**大类与子等级细选**（如「开发调优」下可选 `全部等级 / Lv1 / Lv2 / Lv3`，不选默认全部）、黑名单、彩色用户备注、关键词屏蔽（ReDoS 防护）、水贴自动折叠、关注词高亮、顺序分页与中间楼层补齐 (`PostGapBar`)、图片缩放旋转灯箱、防窥水印、引用楼层跳转栈、话题投票、精确可见楼层阅读时长上报（TL3 活跃同步）。
- **零妥协的安全、防 CF 节拍与隐私边界**：MV3 Service Worker 跨站代理严格限制白名单源站（仅 `linux.do` / `idcflare.com`），内置并发限流（API/图片各 2 并发 + 节拍间隔）与 CF/429 熔断冷却，避免并发突发误触发风控；遇到 Cloudflare 人机验证时诚实暂停，**用户亲自在 `linux.do` 完成验证后后台自动解除冷却并无缝恢复**，绝不绕过任何安全检查。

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
      <sub><b>企业微信 (`wecom`) · 纯独立 5.x 三栏 IM（可拖拽分栏）</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-claude.png" alt="Claude Code CLI Theme" /><br />
      <sub><b>终端 TUI (`terminal`) · Claude Code v2.1 真实终端伪装</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-codex.png" alt="OpenAI Codex CLI Theme" /><br />
      <sub><b>终端 TUI (`terminal`) · OpenAI Codex CLI 真实终端伪装</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-list-claude.png" alt="Claude Code Session Picker" /><br />
      <sub><b>终端 TUI (`terminal`) · `/resume` 会话列表与 Vim 键盘流</b></sub>
    </td>
  </tr>
</table>

<details>
<summary>点击展开更多 <strong>Apple UI</strong> 深度功能截图（悬浮阅读页 / 全站 54 版块菜单 / ⌘K Spotlight / Connect 等级进度 / 深色模式）</summary>
<br />
<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/02-topic-sheet-light.png" alt="Topic Sheet Light" /><br /><sub>iPadOS 悬浮阅读浮层</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/03-category-mega-menu.png" alt="Category Mega Menu" /><br /><sub>全站 54 版块 Mega Menu</sub></td>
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

> 所有主题均采用 **100% Preact** 构建，严格保持各自风格纯正（零杂交），自动继承全部 16 项共享能力、顺序楼层分页与点击用户卡片。

| 主题 ID | 展示名称 | 视觉定位与细节特性 | 上游致敬 / 参考 | 独立油猴产物 |
| :--- | :--- | :--- | :--- | :--- |
| `apple-ui` | **Apple UI** | Ceramic Light / Obsidian Dark 液态玻璃、悬浮阅读纸张、原生 Chat 聊天、LDC 积分与 Connect 等级进度 | 原创 | `themes/apple-ui/dist/linuxdo-apple-ui.user.js` |
| `lark` | **飞书云文档** | 云文档文件列表、连续白纸文档页、黄色所有者引用块、1:1 矢量图标、Favicon 与标题伪装 | [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) | `themes/lark/dist/linuxdo-lark.user.js` |
| `word` | **Word 文档视图** | 蓝色标题栏、分组功能区 Ribbon、左侧大纲导航窗格、980px A4 白纸页、24px 状态栏 | [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) | `themes/word/dist/linuxdo-word.user.js` |
| `excel` | **Excel 摸鱼表格** | 腾讯文档 / MS Excel 双皮肤切换、A-E 列标与行号、公式栏、元数据前置列、Boost 批注 | [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) | `themes/excel/dist/linuxdo-excel.user.js` |
| `wecom` | **企业微信** | 纯独立企业微信 5.x 三栏 IM（非三合一杂交）、可拖拽分栏宽度、紧凑缩略图、会话伪装 | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/wecom/dist/linuxdo-wecom.user.js` |
| `terminal` | **终端 TUI** | Claude Code / Codex CLI 双配色、Vim 键盘流、Thinking 折叠块、楼内图默认代码行折叠预览 | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/terminal/dist/linuxdo-terminal.user.js` |

---

## 真实办公站点无壳穿插融合

浏览器扩展独有能力：**三层韧性槽位引擎（Semantic DOM Takeover → Geometric Chrome-Aware Fallback → 0ms Restore）**，保留真实网站的顶栏、侧栏、地址栏与 Favicon，仅在主画布内无壳渲染对应风格内容。

| 真实办公站点 | 支持域名（通配任意企业租户） | 穿插视觉与触发方式 |
| :--- | :--- | :--- |
| **GitHub** | `github.com/*` | 仓库顶栏微弱 `Notes` Tab 或 `Alt+M`，自动同步 Light/Dark Primer Issues & 讨论串 |
| **飞书云文档 / 知识库** | `*.feishu.cn/*`, `*.larkoffice.com/*`, `*.larksuite.com/*` | 左侧导航「共享备忘」或 `Alt+M`，原地无壳展开飞书白纸云文档 |
| **飞书网页聊天** | `*.feishu.cn/next/messenger*`, `*.larkoffice.com/next/messenger*` | 左侧真实会话列表插入伪装群聊（默认「研发周报同步群」），右侧原地展开聊天流 |
| **腾讯文档 / 企微微文档** | `docs.qq.com/*`, `*.docs.qq.com/*`, `doc.weixin.qq.com/*` | 表格页隐藏真实 `<canvas>` 接管底部 `Sheet_Notes`；文档页原地切换为 Word A4 白纸 |
| **钉钉网页版** | `im.dingtalk.com/*` | 左侧真实会话列表插入伪装群聊，右侧原地展开聊天流 |
| **腾讯企业邮箱** | `exmail.qq.com/*`, `*.exmail.qq.com/*`, `wx.mail.qq.com/*`, `mail.qq.com/*` | 左侧文件夹栏插入「归档周报」，右侧原地切换为收件箱与邮件阅读视图 |

> **极速防穿帮逃生**：任意时刻按 `Alt+B`（全局老板键）、`Esc`、点击宿主任意真实导航/同事聊天/工作表标签，或开启「窗口失焦自动隐身」，真实办公站点 **0ms 还原全部原生页面**，同时站内 `linux.do` 标签页自动触发安全遮罩或跳转预设工作网址。

---

## 共享 16 项脚手架能力

全部内置于 `shared/runtime/` 与 `shared/features/`，由 **LIFO `Scope` 确定性清理容器** 与 **单一 rAF 合流 `MutationObserver`** 驱动，确保长时挂机零内存泄漏：

| 分类 | 已内置能力 |
| :--- | :--- |
| **摸鱼隐身显示** | 隐藏头像 (`Q`)、隐藏表情转 `[alt]` (`W`)、隐藏楼内图转可点击 `[图]` (`E`)、隐藏头衔/侧栏 (`H`)/话题地图、紧凑/宽屏模式、字号偏移 (`-4 ~ +4px`)、图片最大宽度限制 |
| **社区内容治理** | 黑名单（折叠占位 / 彻底隐藏）、彩色用户备注多标签、关键词屏蔽（标题/正文/作者/标签/正则 + ReDoS 防护）、水贴自动折叠与展开、关注词高亮、高亮楼主与只看楼主 (`R`) |
| **阅读与互动增强** | 增强图片灯箱（缩放/拖拽/旋转/切图）、引用楼层跳转与返回栈、顺序回复分页 + 中间楼层按需补齐 (`PostGapBar`)、内置话题投票 (`PollCard`)、点击头像用户卡片 (`UserCardPopover`)、新标签打开话题、精确可见楼层阅读时长上报 (TL3)、防窥屏幕水印、动态快捷键、JSON 配置导入导出 |

---

## 系统架构

```mermaid
flowchart LR
  subgraph Shared["shared/ 统一能力内核 (Preact + TS)"]
    API["Discourse API / HttpTransport"]
    Store["StorageBackend (跨 Chunk 桥接)"]
    Feat["16 项共享 Feature + LIFO Scope"]
    Hooks["useThemeShell / useTopicReader / PostGapBar"]
  end

  subgraph Userscripts["独立油猴脚本 (.user.js)"]
    T1["apple-ui / lark / word / excel / wecom / terminal"]
  end

  subgraph MV3["Chrome / Edge MV3 浏览器扩展"]
    SW["Service Worker (配置同步 + 白名单跨站代理 + 全局老板键)"]
    Panel["Apple UI 扩展面板 (Popup / Side Panel)"]
    Content["content.js (站内懒加载宿主)"]
    HostBoot["host-boot.js (真实站点休眠引导 + 槽位引擎)"]
    Chunks["Lazy ES Chunks: themes/*.js & hosts/*.js"]
  end

  Shared --> Userscripts
  Shared --> MV3
  Panel <--> SW
  Content <--> SW
  HostBoot <--> SW
  Content -. 按需加载 .-> Chunks
  HostBoot -. 激活时加载 .-> Chunks
```

---

## 快速安装

### 方式一：安装 Manifest V3 浏览器扩展（推荐，支持全功能与真实站点穿插）

```bash
# 1. 克隆仓库并安装依赖（需要 Node.js >= 20）
git clone https://github.com/youbilin/linuxdo-theme.git
cd linuxdo-theme
npm install

# 2. 构建 MV3 浏览器扩展（输出至 extension/dist/）
npm run build:extension

# 3. 一键打包 Chrome Web Store & Microsoft Edge Add-ons 商店发布包（输出至 release/）
npm run pack:extension
```

打开 Chrome / Edge 浏览器访问 `chrome://extensions` → 开启右上角 **「开发者模式」** → 点击 **「加载已解压的扩展程序」** → 选择本仓库下的 `extension/dist/` 目录即可使用。

### 方式二：单独安装某个主题的油猴脚本（`.user.js`）

如果你只需要站内某一套主题，可直接安装对应构建产物（需 Tampermonkey / Violentmonkey / ScriptCat）：

- `themes/apple-ui/dist/linuxdo-apple-ui.user.js`
- `themes/lark/dist/linuxdo-lark.user.js`
- `themes/word/dist/linuxdo-word.user.js`
- `themes/excel/dist/linuxdo-excel.user.js`
- `themes/wecom/dist/linuxdo-wecom.user.js`
- `themes/terminal/dist/linuxdo-terminal.user.js`

---

## 常用快捷键一览

| 快捷键 | 作用域 | 功能 |
| :--- | :--- | :--- |
| `Alt + M` | 6 大真实办公站点 | 原地开启 / 退出无壳穿插模式 |
| `Alt + B` | 全局（真实站点 + `linux.do`） | **全局老板键**：真实站点 0ms 还原原页，站内触发遮罩或跳转 |
| `Esc` | 真实站点穿插页 / 弹窗 | 逐层关闭浮层，无浮层时退出穿插 |
| `Q` / `W` / `E` | 站内全主题 + 原版页 | 快捷隐藏头像 / 隐藏表情 / 隐藏楼内图片 |
| `R` / `H` | 站内全主题 + 原版页 | 快捷切换只看楼主 / 隐藏侧边栏 |
| `/` 或 `⌘K` | 站内主题 | 唤出快速搜索 |

---

## 开发、校验与贡献

```bash
# 列出自动发现的所有主题
npm run theme:list

# 一键运行全量架构契约 + 单元测试 + 验收自检 + 脚手架自检 + 全主题/扩展类型检查与构建
npm run verify

# 真实 Chromium 加载 MV3 扩展全链路 E2E 验收（覆盖 6 主题切换 + 6 真实宿主 + 全局老板键）
npm run verify:extension

# 单独开发 / 构建某一主题
npm run dev:theme -- lark
npm run build -- --theme=excel

# 基于统一模板一键脚手架生成新主题
npm run theme:create -- my-theme "My Theme" --verify
```

更多分层设计与新主题开发规范请参阅：
- [架构文档 (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)
- [新主题开发指南 (`docs/THEME-AUTHORING.md`)](docs/THEME-AUTHORING.md)
- [V2 架构与宿主融合设计 (`docs/DESIGN-V2.md`)](docs/DESIGN-V2.md)

---

## 开源致谢

本项目的 5 套办公伪装主题与共享增强能力深受以下优秀开源社区项目启发并致敬原作者：

- [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) — Excel 摸鱼表格设计灵感与完备的社区治理、隐身显示、水印/灯箱/快捷键功能体系
- [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) — 飞书云文档视觉布局与连续文档页阅读体验
- [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) — Word 功能区、大纲导航窗格与 A4 白纸阅读视图
- [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) — 企业微信 IM 与终端 TUI（Claude Code / Codex）视觉设计、投票与引用楼层交互灵感

## License

Released under the [MIT License](LICENSE).
