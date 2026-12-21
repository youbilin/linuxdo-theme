<div align="center">

<img src="extension/icons/linuxdo-logo.png" alt="LINUX DO Logo" width="72" height="72" />

# LINUX DO Theme Studio & Workplace Fusion

**Zero-Tell Workplace Disguise Themes & Lightweight 1.27 MB MV3 Extension for [LINUX DO](https://linux.do/)**

[简体中文](README.md) · [English](README.en.md)

[![Manifest V3](https://img.shields.io/badge/MV3%20Extension-1.27%20MB-0071e3?style=flat-square&logo=googlechrome&logoColor=white)](#quick-start)
[![Themes & Hosts](https://img.shields.io/badge/6%20Themes%20%2B%206%20Workplaces-Preact%2010-10b981?style=flat-square)](#screenshots)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

</div>

---

## Highlights

- **6 Standalone Preact Themes**: **Apple UI** (Light/Dark Liquid Glass), **Feishu/Lark Docs (`lark`)**, **Word (`word`)**, **Excel (`excel`)**, **WeCom (`wecom`)**, and **Terminal TUI (`terminal`)** with authentic **Claude Code CLI** (`1`), **OpenAI Codex CLI** (`2`), and **Neovim IDE** (`3`) profiles.
- **6 Real-Workplace Frameless Hosts**: Integrates inside **GitHub, Feishu/Lark Docs & Messenger, Tencent/WeCom Docs & Sheets, DingTalk Web, and Enterprise Mail** while preserving the host header, sidebar, URL, and favicon — zero `localStorage` residue on workplace domains, with SW-proxied images.
- **Full Interaction + Pinned Slim Reply Dock**: Every theme plus GitHub & Feishu hosts supports creating topics (`TopicComposerModal`), live tags, polls, and cross-site relay; topic views pin a collapsible ~42px `CompactReplyDock` (and collapsible Apple `ReplyDock`) at the bottom so you can reply at any floor without scrolling through infinite loads.
- **Instant Boss Key & Shared-Chunk Build**: `Alt+B` restores workplace sites in 0ms and switches `linux.do` to a realistic work-report doc / schedule sheet / CI console / blank mask; shared ES chunks keep the full unpacked MV3 extension at **1.27 MB**.

---

## Screenshots

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/panel-apple-light-themes.png" alt="Extension Panel" width="320" /><br /><sub><b>Apple UI Panel · Theme Switcher &amp; Quick Stealth Bar</b></sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/github-topic-dark.png" alt="GitHub Dark" /><br /><sub><b>GitHub Host Fusion · Dark Issue Reader &amp; Sticky Reply Dock</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/lark-topic-light.png" alt="Lark Docs" /><br /><sub><b>Feishu / Lark Docs · Continuous Paper &amp; Pinned Reply Dock</b></sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/wecom-split-light.png" alt="WeCom 3-Pane" /><br /><sub><b>WeCom · 3-Pane IM with Collapsible Slim Reply Dock</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-list-claude.png" alt="Claude Code CLI" /><br /><sub><b>Terminal TUI (`1: claude`) · Claude Code CLI Banner &amp; Session List</b></sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-list-codex.png" alt="OpenAI Codex CLI" /><br /><sub><b>Terminal TUI (`2: codex`) · OpenAI Codex CLI Monochrome Home</b></sub></td>
  </tr>
</table>

<details>
<summary>More Screenshots (Terminal Replies &amp; Neovim / Word / Excel / Feishu Chat / Tencent Sheet / Mail / Apple UI Dark)</summary>
<br />
<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-topic-claude.png" alt="Claude Code Stream" /><br /><sub>Claude Code CLI Conversation Stream</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-topic-codex.png" alt="Codex Stream" /><br /><sub>OpenAI Codex CLI Conversation Stream</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/terminal-topic-nvim.png" alt="Neovim Buffer" /><br /><sub>Neovim (`3: nvim`) Explorer &amp; Code-Embedded Buffer</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/word-topic-light.png" alt="Word Theme" /><br /><sub>Word Document View (Ribbon + 980px Paper + Pinned Reply)</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/excel-list-tencent.png" alt="Excel Grid" /><br /><sub>Excel Full-Viewport Empty Grid &amp; Formula Bar</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/feishu-embedded.png" alt="Feishu Cloud Docs Host" /><br /><sub>Feishu Cloud Docs Host Fusion</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/feishu-chat-embedded.png" alt="Feishu Chat Host" /><br /><sub>Feishu Web Chat Host Fusion</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/tencent-sheet-embedded.png" alt="Tencent Sheet Host" /><br /><sub>Tencent Docs `Sheet_Notes` Host Fusion</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/mail-embedded.png" alt="Enterprise Mail Host" /><br /><sub>Enterprise Mail Host Fusion</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/github-list-light.png" alt="GitHub List Light" /><br /><sub>GitHub Notes Issue List</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/01-feed-light.png" alt="Apple UI Feed" /><br /><sub>Apple UI Feed (Light)</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/07-feed-dark.png" alt="Apple UI Dark" /><br /><sub>Apple UI Obsidian Dark</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/panel-apple-dark-themes.png" alt="Panel Dark" width="300" /><br /><sub>Extension Panel Dark Mode</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/showcase/panel-apple-light-hosts.png" alt="Panel Hosts" width="300" /><br /><sub>Workplace Hosts &amp; Boss Key Presets</sub></td>
  </tr>
</table>
</details>

---

## Quick Start

### 1. MV3 Browser Extension (Recommended, 1.27 MB)

```bash
git clone https://github.com/youbilin/linuxdo-theme.git && cd linuxdo-theme
npm install
npm run build:extension   # outputs extension/dist/; npm run pack:extension builds store zips
```

Open `chrome://extensions` → enable **Developer mode** → click **Load unpacked** → select `extension/dist/`.

### 2. Standalone Userscripts (`.user.js`)

Install any single-file bundle into Tampermonkey, Violentmonkey, or ScriptCat: `themes/{apple-ui,lark,word,excel,wecom,terminal}/dist/linuxdo-*.user.js`.

---

## Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| `Alt + M` | Workplace Hosts | Toggle frameless in-place fusion |
| `Alt + B` | Global | 0ms restore on workplaces; Boss Mask / redirect on `linux.do` |
| `Esc` | Modals / Reply Dock / Hosts | Close layer, collapse empty reply dock, or exit host |
| `Q` / `W` / `E` / `R` / `H` | In-Site Themes & Native | Hide Avatars / Emojis / Images / OP-Only / Sidebar |
| `1` / `2` / `3` / `x` / `b` / `/` | Terminal TUI / All | Switch Claude/Codex/Neovim · Code-embed · Tree · Quick search |

---

## Development & Credits

- Commands: `npm run verify` (architecture + unit tests + all builds), `npm run verify:extension` (21 Chromium MV3 E2E assertions), `npm run dev:theme -- terminal`
- Architecture docs: [ARCHITECTURE.md](docs/ARCHITECTURE.md) · [THEME-AUTHORING.md](docs/THEME-AUTHORING.md) · [DESIGN-V2.md](docs/DESIGN-V2.md)
- Credits: [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) · [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) · [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) · [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui)
- License: [MIT License](LICENSE)
