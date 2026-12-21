<div align="center">

<img src="extension/icons/linuxdo-logo.png" alt="LINUX DO Logo" width="84" height="84" />

# LINUX DO Theme Studio & Workplace Fusion

**Zero-Tell Workplace Disguise, Full Topic Creation Across Every Theme & Lightweight 1.25 MB MV3 Extension for [LINUX DO](https://linux.do/)**

[简体中文](README.md) · [English](README.en.md)

[![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3%20(1.25%20MB)-0071e3?style=flat-square&logo=googlechrome&logoColor=white)](#quick-start)
[![Preact 10](https://img.shields.io/badge/UI-Preact%2010%20%2B%20TypeScript-673ab8?style=flat-square&logo=preact&logoColor=white)](#engineering--security-boundaries)
[![Standalone Themes](https://img.shields.io/badge/Standalone%20Themes-6%20Themes-10b981?style=flat-square)](#6-standalone-preact-themes)
[![Workplace Hosts](https://img.shields.io/badge/Real--Site%20Fusion-6%20Workplaces-f59e0b?style=flat-square)](#real-workplace-frameless-fusion)
[![Userscripts](https://img.shields.io/badge/Dual--Build-MV3%20%2B%20Userscripts-24292f?style=flat-square)](#quick-start)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

</div>

---

> **Core Experience**: No plastic "demo-looking" overlays and no half-baked read-only shells.  
> Across **GitHub, Feishu/Lark Docs & Web Chat, Tencent Docs, DingTalk Web, and Enterprise Mail**, the real header, sidebar, URL bar, and favicon stay intact while forum threads blend seamlessly into the main canvas. All 6 standalone themes and workplace hosts now support **full topic creation, live tag search, Markdown preview, and a multi-persona Boss Mask (defaults to a universal cloud work-report doc, with optional spreadsheet/terminal/blank presets)** — bundled into a **1.25 MB** shared-chunk MV3 extension.

---

## Why Use This

- **Zero-Tell Stealth Disguise**: Replaced conspicuous Chinese/forum labels across workplace hosts and disguise themes with native subtle icon triggers; Excel & Tencent Sheet views render **full-viewport empty gridlines with interactive active cell references**; pressing the global Boss Key (`Alt+B`) on `linux.do` snaps to a **universal work-report document by default (or automatically matches Excel/Terminal, with 5 presets selectable in Panel -> Hosts: Auto / Work Doc / Schedule Sheet / CI Terminal / Blank)**, while workplace tabs restore in **0ms**.
- **Authentic 3-Profile Terminal TUI (`terminal`)**: Distinct real-CLI layouts switched via `1` / `2` / `3` — **Claude Code CLI** (warm charcoal + terracotta welcome box & mascot, `Resume Session` list, shaded `❯` prompts, `✻ Brewed` / `●` turns, `⏵⏵ bypass permissions on` footer), **OpenAI Codex CLI** (matte black monochrome, compact `>_ OpenAI Codex` banner, `› Threads` & `• Explored` turns), and **Neovim IDE** (Tokyo Night + Workspace Explorer + TS/Rust/Py/Go code-embedded buffer, toggled on demand via `x` / `b` / `l`).
- **Full Topic Creation + Slim Always-Reachable Bottom Reply Dock**: Extracted `TopicComposerModal` and a collapsible ~42px pinned `CompactReplyDock` (plus collapsible Apple UI `ReplyDock`) across all 6 standalone themes and all 5 workplace hosts — giving maximum vertical reading space while letting you reply at any floor without scrolling past infinite-loading posts.
- **Apple UI Liquid Glass Control Center + Quick Stealth Strip**: Popup & Chrome Side Panel with Ceramic Light / Obsidian Dark, a **1-row 4-toggle Quick Stealth Bar** (Hide Avatars / Emojis / Images / Watermark), active-tab host awareness, and zero-remount hot sync across all open tabs.
- **6 Real-Workplace Frameless Hosts + Cross-Site Relay**: Covers **GitHub**, **Feishu / Lark Cloud Docs** (`*.feishu.cn` / `*.larkoffice.com`), **Feishu Web Messenger**, **Tencent / WeCom Docs** (Sheet + Doc), **DingTalk Web**, and **Enterprise Mail**. Leaves **zero `localStorage` traces** on workplace domains, proxies images via Service Worker without leaking Referer, and relays open topics, scroll offsets, and unsent reply drafts across hosts.
- **Shared-Chunk Lightweight MV3 Build (1.25 MB)**: Shared `preact`, `shared-core`, and `ui` ES chunks are reused across all 6 themes and 5 hosts (cutting total unpacked extension size by **77%**), keeping inactive themes and dormant hosts at **0 bytes of UI memory**, with `0ms` prepaint shielding on `linux.do` (auto-releasing on Cloudflare challenges).

---

## Visual Showcase

### 1. Apple UI Extension Control Panel (Light / Dark / Workplace Controls)

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/showcase/panel-apple-light-themes.png" alt="Apple UI Extension Panel Light" width="260" /><br />
      <sub><b>Ceramic Light · Theme Switcher</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/showcase/panel-apple-dark-themes.png" alt="Apple UI Extension Panel Dark" width="260" /><br />
      <sub><b>Obsidian Dark · Dark Mode</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/showcase/panel-apple-light-hosts.png" alt="Apple UI Extension Panel Hosts" width="260" /><br />
      <sub><b>Workplace Fusion & Global Boss Key</b></sub>
    </td>
  </tr>
</table>

### 2. Real-Workplace Frameless Embedded Fusion (Real Header, Sidebar, URL & Favicon Intact)

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/github-list-light.png" alt="GitHub Primer Embedded Light" /><br />
      <sub><b>GitHub · Native Primer Issues Parasitism (Light)</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/github-topic-dark.png" alt="GitHub Primer Embedded Dark" /><br />
      <sub><b>GitHub · Issue Thread Reader (Auto-Synced Dark Mode)</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/feishu-embedded.png" alt="Feishu Cloud Docs Embedded" /><br />
      <sub><b>Feishu / Lark Docs · Any Tenant Subdomain Canvas</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/feishu-chat-embedded.png" alt="Feishu Web Chat Embedded" /><br />
      <sub><b>Feishu / DingTalk Messenger · Disguised Group Chat Entry</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/tencent-sheet-embedded.png" alt="Tencent Docs Sheet Embedded" /><br />
      <sub><b>Tencent Docs Sheet · Canvas Swap via Bottom Sheet_Notes Tab</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/mail-embedded.png" alt="Enterprise Mail Embedded" /><br />
      <sub><b>Enterprise Mail · Disguised Archive Folder Inbox & Reader</b></sub>
    </td>
  </tr>
</table>

### 3. 6 Standalone Preact Themes

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/apple-ui/01-feed-light.png" alt="Apple UI Light" /><br />
      <sub><b>Apple UI · macOS / iPadOS Liquid Glass</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/lark-topic-light.png" alt="Lark Docs Theme" /><br />
      <sub><b>Feishu / Lark Docs (`lark`) · Continuous Paper & Owner Callouts</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/word-topic-light.png" alt="Word Document Theme" /><br />
      <sub><b>Word Document (`word`) · Grouped Ribbon + Outline + 980px Paper</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/excel-list-tencent.png" alt="Excel Spreadsheet Theme" /><br />
      <sub><b>Excel Grid (`excel`) · Tencent Docs & MS Excel Dual Skins</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/wecom-split-light.png" alt="WeCom Theme" /><br />
      <sub><b>WeCom (`wecom`) · 3-Pane IM with Slim Collapsible Bottom Reply Dock</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-list-claude.png" alt="Claude Code CLI Startup & Session Picker" /><br />
      <sub><b>Terminal TUI (`terminal`) · 1: Claude Code CLI Banner & Resume Picker</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-list-codex.png" alt="OpenAI Codex CLI Startup & Threads" /><br />
      <sub><b>Terminal TUI (`terminal`) · 2: OpenAI Codex CLI Monochrome Home</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-claude.png" alt="Claude Code CLI Conversation Stream" /><br />
      <sub><b>Terminal TUI (`terminal`) · Claude Code CLI (`✻ Brewed` / `●` Turn Stream)</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-codex.png" alt="OpenAI Codex CLI Conversation Stream" /><br />
      <sub><b>Terminal TUI (`terminal`) · OpenAI Codex CLI (`• Explored └` Turn Stream)</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-nvim.png" alt="Neovim Code Buffer Theme" /><br />
      <sub><b>Terminal TUI (`terminal`) · 3: Neovim IDE (Explorer + Code-Embedded Buffer)</b></sub>
    </td>
  </tr>
</table>

<details>
<summary>Expand more <strong>Apple UI</strong> screenshots (Floating Reader / Category Mega Menu / ⌘K Spotlight / Connect TL Progress / Dark Mode)</summary>
<br />
<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/02-topic-sheet-light.png" alt="Topic Sheet Light" /><br /><sub>iPadOS Floating Topic Reader</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/03-category-mega-menu.png" alt="Category Mega Menu" /><br /><sub>Category Mega Menu</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/05-spotlight.png" alt="Spotlight" /><br /><sub>⌘K Global Spotlight Search</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/10-connect-level.png" alt="Connect Trust Level" /><br /><sub>Connect Trust Level Rings</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/07-feed-dark.png" alt="Obsidian Dark Feed" /><br /><sub>Obsidian Dark Feed</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/08-topic-sheet-dark.png" alt="Obsidian Dark Sheet" /><br /><sub>Obsidian Dark Reader Sheet</sub></td>
  </tr>
</table>
</details>

---

## 6 Standalone Preact Themes

> Built 100% in Preact with zero UI cross-contamination. Every theme inherits all 16 shared capabilities, level subcategory filters, topic creation, sequential floor pagination, and user profile cards.

| Theme ID | Display Name | Visual Highlights | Upstream Inspiration | Standalone Userscript |
| :--- | :--- | :--- | :--- | :--- |
| `apple-ui` | **Apple UI** | Ceramic Light / Obsidian Dark Liquid Glass, unread row accent strips, floating reader sheet, Chat, LDC Credit & Connect TL progress | Original | `themes/apple-ui/dist/linuxdo-apple-ui.user.js` |
| `lark` | **Feishu / Lark Docs** | Cloud Drive table, continuous paper document, yellow owner callouts, top breadcrumb & document creation | [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) | `themes/lark/dist/linuxdo-lark.user.js` |
| `word` | **Word Document** | Classic blue titlebar, dense grouped Ribbon tabs, outline navigation pane, 980px A4 paper, 24px status bar | [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) | `themes/word/dist/linuxdo-word.user.js` |
| `excel` | **Excel Spreadsheet** | Tencent Docs & MS Excel dual skins, full-viewport empty gridlines, live active-cell formula bar, metadata columns | [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) | `themes/excel/dist/linuxdo-excel.user.js` |
| `wecom` | **WeCom** | Pure standalone WeCom 5.x 3-pane IM, draggable pane resizers, group name disguise, new discussion composer | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/wecom/dist/linuxdo-wecom.user.js` |
| `terminal` | **Terminal TUI** | Authentic Claude Code CLI (warm charcoal + terracotta + `✻ Brewed`/`●`) and OpenAI Codex CLI (matte black monochrome + `>_ OpenAI Codex` + `• Explored`), plus dedicated `nvim` IDE mode (Explorer tree & TS/Rust/Py/Go code-embedded buffer) | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/terminal/dist/linuxdo-terminal.user.js` |

---

## Real-Workplace Frameless Fusion

Keeps real workplace topbars, sidebars, URLs, and favicons intact while swapping only the canvas in-place:

| Workplace Host | Matched Domains (Wildcard Multi-Tenant) | Embedded Appearance & Trigger |
| :--- | :--- | :--- |
| **GitHub** | `github.com/*` | Subtle `Notes` UnderlineNav tab or `Alt+M`; Primer Issues, `New issue` composer & thread view |
| **Feishu / Lark Cloud Docs** | `*.feishu.cn/*`, `*.larkoffice.com/*`, `*.larksuite.com/*` | Disguised sidebar item or `Alt+M`; frameless continuous cloud doc canvas & doc creation |
| **Feishu Web Messenger** | `*.feishu.cn/next/messenger*`, `*.larkoffice.com/next/messenger*` | Disguised group chat in real left conversation list; frameless chat pane on the right |
| **Tencent / WeCom Docs** | `docs.qq.com/*`, `*.docs.qq.com/*`, `doc.weixin.qq.com/*` | Hides sheet `<canvas>` via bottom `Sheet_Notes` tab (full-viewport Excel grid), or A4 paper on `/doc` |
| **DingTalk Web** | `im.dingtalk.com/*` | Disguised group chat entry in real session list; frameless chat stream |
| **Enterprise Mail** | `exmail.qq.com/*`, `*.exmail.qq.com/*`, `wx.mail.qq.com/*`, `mail.qq.com/*` | Disguised sidebar archive folder; frameless mail inbox & reader pane |

> **Instant Escape**: Press `Alt+B` (Global Boss Key), `Esc`, click any real workplace nav item / colleague chat / sheet tab, or enable **Auto-Hide on Window Blur**. Real workplace pages restore in **0ms**, while open `linux.do` tabs switch to your chosen Boss Mask (defaulting to a universal work-report doc, or schedule sheet / CI console / blank) or redirect to your configured safe URL.

---

## Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| `Alt + M` | 6 Real Workplace Hosts | Toggle frameless in-place fusion |
| `Alt + B` | Global (Workplaces + `linux.do`) | **Global Boss Key**: 0ms restore on workplaces, realistic work-doc / sheet / CI mask or redirect on `linux.do` |
| `Esc` | Active Workplace Fusion / Modals | Close active modal layer, or exit host fusion |
| `Q` / `W` / `E` | In-Site Themes & Native | Quick-toggle Hide Avatars / Hide Emojis / Hide Post Images |
| `R` / `H` | In-Site Themes & Native | Quick-toggle OP-Only Mode / Hide Sidebar |
| `1` / `2` / `3` / `l` / `x` / `b` / `n` | Terminal TUI (`terminal`) | Switch Claude / Codex / Neovim · Cycle TS/RS/PY/GO · Code-embed · Explorer tree · New buffer |
| `/` or `⌘K` | In-Site Themes | Open quick search |

---

## Quick Start

### Option 1: Load the Manifest V3 Browser Extension (Recommended — 1.25 MB Total)

```bash
# 1. Clone & install dependencies (Node.js >= 20)
git clone https://github.com/youbilin/linuxdo-theme.git
cd linuxdo-theme
npm install

# 2. Build the MV3 extension into extension/dist/ (shared ES chunks split automatically)
npm run build:extension

# 3. Package Chrome Web Store & Edge Add-ons release archives into release/
npm run pack:extension
```

Open `chrome://extensions` (Chrome or Edge) → enable **Developer mode** → click **Load unpacked** → select `extension/dist/`.

### Option 2: Install Individual Standalone Userscripts

Install any standalone bundle directly into Tampermonkey, Violentmonkey, or ScriptCat:

- `themes/apple-ui/dist/linuxdo-apple-ui.user.js`
- `themes/lark/dist/linuxdo-lark.user.js`
- `themes/word/dist/linuxdo-word.user.js`
- `themes/excel/dist/linuxdo-excel.user.js`
- `themes/wecom/dist/linuxdo-wecom.user.js`
- `themes/terminal/dist/linuxdo-terminal.user.js`

---

## Engineering & Security Boundaries

<details>
<summary>Expand: 16 Shared Capabilities, Shared-Chunk MV3 Architecture, CF-Safe Pacing & Verification Commands</summary>

<br />

```mermaid
flowchart LR
  subgraph Shared["shared/ Unified Engine (Preact + TS)"]
    API["Discourse API / Pluggable HttpTransport"]
    Store["StorageBackend (Cross-Chunk Bridge)"]
    Feat["16 Shared Features + LIFO Scope"]
    Hooks["useThemeShell / TopicComposerModal / PostGapBar"]
  end

  subgraph Userscripts["Standalone Userscripts (.user.js)"]
    T1["apple-ui / lark / word / excel / wecom / terminal"]
  end

  subgraph MV3["Chrome / Edge Manifest V3 Extension (1.25 MB)"]
    SW["Service Worker (Config Sync + Allowlisted Proxy + Global Boss Key)"]
    Panel["Apple UI Control Panel (Popup / Side Panel)"]
    Content["content.js (In-Site 0ms Prepaint + Lazy Host)"]
    HostBoot["host-boot.js (Dormant Workplace Boot + 3-Tier Slot Engine)"]
    Chunks["Shared ES Chunks (chunks/*.js) + Lazy Entries (themes/*.js & hosts/*.js)"]
  end

  Shared --> Userscripts
  Shared --> MV3
  Panel <--> SW
  Content <--> SW
  HostBoot <--> SW
  Content -. Lazy Import .-> Chunks
  HostBoot -. On Activation .-> Chunks
```

- **16 Shared Capabilities & Deterministic Cleanup**: Driven by LIFO `Scope` disposal and a single rAF-coalesced `MutationObserver` — covering stealth toggles (avatars/emojis/images/sidebar, font & image width sliders), content governance (blacklist, colored user notes, ReDoS-safe keyword/regex filters, spam folding, watch highlights, OP-only mode), and reading/sync enhancements (zoom/rotate lightbox, quote-jump stack, sequential pagination with `PostGapBar`, polls, user cards, TL3 read-timing sync, anti-shoulder-surf watermark, local Read-Later queue, and opt-in `chrome.storage.sync` sharding).
- **Zero-Compromise Security & CF Pacing**: Strict Service Worker origin allowlist (`linux.do` / `idcflare.com` only), per-origin concurrency caps (max 2 API / 2 media + request pacing), and automatic CF/429 circuit-breaker cooldowns. Never attempts to bypass Cloudflare Turnstile — pauses cleanly and auto-resumes all workplace tabs once you verify on `linux.do`.

```bash
# List all auto-discovered themes
npm run theme:list

# Full verification gate: architecture check + 65 unit tests + harness/scaffold checks + typecheck + build (all themes & MV3 extension)
npm run verify

# Real Chromium MV3 E2E verification (21 assertions covering all themes, workplace hosts, cross-site relay & global boss key)
npm run verify:extension

# Develop, build, or scaffold a theme
npm run dev:theme -- terminal
npm run build -- --theme=excel
npm run theme:create -- my-theme "My Theme" --verify
```

Further documentation: [Architecture Guide (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md) · [Theme Authoring Guide (`docs/THEME-AUTHORING.md`)](docs/THEME-AUTHORING.md) · [V2 Runtime & Host Fusion Design (`docs/DESIGN-V2.md`)](docs/DESIGN-V2.md)

</details>

---

## Acknowledgements

The standalone workplace disguise themes and shared governance features pay tribute to these great open-source projects:

- [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) — Excel disguise aesthetics & comprehensive content governance, stealth toggles, watermark, lightbox, and dynamic shortcuts
- [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) — Feishu/Lark Cloud Docs layout and continuous paper reading experience
- [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) — Word Ribbon, outline navigation pane, and A4 document view
- [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) — WeCom IM & Terminal TUI (Claude Code / Codex) design inspiration, polls, and quote-jump interaction

## License

Released under the [MIT License](LICENSE).
