<div align="center">

<img src="extension/icons/linuxdo-logo.png" alt="LINUX DO Logo" width="72" height="72" />

# LINUX DO Theme Studio & Workplace Fusion

**面向 [LINUX DO](https://linux.do/) 的无破绽办公伪装主题套件与 1.27 MB MV3 扩展**

[简体中文](README.md) · [English](README.en.md)

[![Manifest V3](https://img.shields.io/badge/MV3%20Extension-1.27%20MB-0071e3?style=flat-square&logo=googlechrome&logoColor=white)](#快速安装)
[![Themes & Hosts](https://img.shields.io/badge/6%20Themes%20%2B%206%20Workplaces-Preact%2010-10b981?style=flat-square)](#效果预览)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

</div>

---

## 核心特性

- **6 套独立 Preact 主题**：**Apple UI**（液态玻璃浅/深色）、**飞书云文档 (`lark`)**、**Word (`word`)**、**Excel (`excel`)**、**企业微信 (`wecom`)** 与 **终端 TUI (`terminal`)**——原生还原 **Claude Code CLI**（`1`）、**OpenAI Codex CLI**（`2`）及 **Neovim 代码缓冲**（`3`）三态。
- **6 大真实办公站点无壳穿插**：支持 **GitHub、飞书云文档/知识库、飞书网页聊天、腾讯/企微文档与表格、钉钉网页版、腾讯企业邮箱**；保留宿主顶栏/侧栏/URL/Favicon，业务域名零 `localStorage` 痕迹，图片经 Service Worker 本地代理。
- **全主题完整互动 + 固定极简回复栏**：全系主题与 GitHub/飞书宿主均支持发帖（`TopicComposerModal`）、标签联想、贴图、投票与跨站接力；话题页底部统一配备约 42px 可展开 `CompactReplyDock`（含可折叠 Apple `ReplyDock`），长帖无需拉到底即可随时回复。
- **全局老板键与极速防穿帮**：`Alt+B` 瞬间还原真实办公页面（0ms），站内切入通用办公周报/数据表/终端/空白遮罩；Excel 与腾讯文档铺满全视口空网格；公共 Chunk 共享使 MV3 扩展仅 **1.27 MB**。

---

## 效果预览

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/panel-apple-light-themes.png" alt="Extension Panel" width="320" /><br /><sub><b>Apple UI 控制面板 · 主题切换与高频隐身条</b></sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/github-topic-dark.png" alt="GitHub Dark" /><br /><sub><b>GitHub 原生寄生 · 深色 Issue 流与粘性回复栏</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/lark-topic-light.png" alt="Lark Docs" /><br /><sub><b>飞书云文档 · 连续白纸与固定底部回复栏</b></sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/wecom-split-light.png" alt="WeCom 3-Pane" /><br /><sub><b>企业微信 · 三栏 IM 与可折叠极简回复栏</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-list-claude.png" alt="Claude Code CLI" /><br /><sub><b>终端 TUI (`1: claude`) · Claude Code CLI 启动框与会话列表</b></sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-list-codex.png" alt="OpenAI Codex CLI" /><br /><sub><b>终端 TUI (`2: codex`) · OpenAI Codex CLI 纯黑终端</b></sub></td>
  </tr>
</table>

<details>
<summary>展开更多截图（Terminal 对话流 &amp; Neovim / Word / Excel / 飞书聊天 / 腾讯文档 / 企业邮箱 / Apple UI 深色）</summary>
<br />
<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-topic-claude.png" alt="Claude Code Stream" /><br /><sub>Claude Code CLI 对话与工具流</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-topic-codex.png" alt="Codex Stream" /><br /><sub>OpenAI Codex CLI 对话与探索流</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-topic-nvim.png" alt="Neovim Buffer" /><br /><sub>Neovim (`3: nvim`) 目录树与代码嵌入缓冲</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/word-topic-light.png" alt="Word Theme" /><br /><sub>Word 文档视图（Ribbon + 980px A4 白纸 + 固定回复栏）</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/excel-list-tencent.png" alt="Excel Grid" /><br /><sub>Excel 全视口空网格 + 公式栏</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/feishu-embedded.png" alt="Feishu Cloud Docs Host" /><br /><sub>飞书云文档真实站点穿插</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/feishu-chat-embedded.png" alt="Feishu Chat Host" /><br /><sub>飞书网页聊天真实站点穿插</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/tencent-sheet-embedded.png" alt="Tencent Sheet Host" /><br /><sub>腾讯文档表格 `Sheet_Notes` 原地接管</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/mail-embedded.png" alt="Enterprise Mail Host" /><br /><sub>企业邮箱真实站点穿插</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/github-list-light.png" alt="GitHub List Light" /><br /><sub>GitHub Notes Issues 列表</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/01-feed-light.png" alt="Apple UI Feed" /><br /><sub>Apple UI 信息流</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/07-feed-dark.png" alt="Apple UI Dark" /><br /><sub>Apple UI Obsidian Dark</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/panel-apple-dark-themes.png" alt="Panel Dark" width="300" /><br /><sub>扩展面板深色模式</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/panel-apple-light-hosts.png" alt="Panel Hosts" width="300" /><br /><sub>真实站点开关与老板键预设</sub></td>
  </tr>
</table>
</details>

---

## 快速安装

### 1. MV3 浏览器扩展（推荐，1.27 MB）

```bash
git clone https://github.com/youbilin/linuxdo-theme.git && cd linuxdo-theme
npm install
npm run build:extension   # 输出 extension/dist/，npm run pack:extension 生成商店 zip
```

浏览器打开 `chrome://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 `extension/dist/`。

### 2. 独立油猴脚本（单文件 `.user.js`）

直接在 Tampermonkey / Violentmonkey / ScriptCat 中安装对应产物：`themes/{apple-ui,lark,word,excel,wecom,terminal}/dist/linuxdo-*.user.js`。

---

## 常用快捷键

| 快捷键 | 作用域 | 说明 |
| :--- | :--- | :--- |
| `Alt + M` | 真实办公站点 | 原地开启 / 退出无壳穿插 |
| `Alt + B` | 全局 | 办公站 0ms 还原原页，站内切换老板键遮罩或跳转 |
| `Esc` | 弹窗 / 宿主 / 回复栏 | 关闭浮层、收起空回复框或退出穿插 |
| `Q` / `W` / `E` / `R` / `H` | 站内主题 & 原版 | 隐头像 / 隐表情 / 隐图片 / 只看楼主 / 隐侧栏 |
| `1` / `2` / `3` / `x` / `b` / `/` | Terminal TUI / 全主题 | 切 Claude/Codex/Neovim · 代码嵌入 · 目录树 · 快速搜索 |

---

## 开发与致谢

- 常用命令：`npm run verify`（架构检查 + 单元测试 + 全主题与扩展构建）、`npm run verify:extension`（21 项 Chromium MV3 E2E）、`npm run dev:theme -- terminal`
- 工程文档：[ARCHITECTURE.md](docs/ARCHITECTURE.md) · [THEME-AUTHORING.md](docs/THEME-AUTHORING.md) · [DESIGN-V2.md](docs/DESIGN-V2.md)
- 开源致谢：[`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) · [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) · [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) · [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui)
- 协议：[MIT License](LICENSE)
