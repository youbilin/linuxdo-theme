<div align="center">

<img src="extension/icons/linuxdo-logo.png" alt="LINUX DO Logo" width="84" height="84" />

# LINUX DO Theme Studio & Workplace Fusion

**All-Preact Multi-Theme Studio, Frameless Real-Workplace Parasitic Fusion & Manifest V3 Browser Extension for [LINUX DO](https://linux.do/) (Discourse 3.5+)**

[简体中文](README.md) · [English](README.en.md)

[![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-0071e3?style=flat-square&logo=googlechrome&logoColor=white)](#quick-start)
[![Preact 10](https://img.shields.io/badge/UI-Preact%2010%20%2B%20TypeScript-673ab8?style=flat-square&logo=preact&logoColor=white)](#architecture)
[![Standalone Themes](https://img.shields.io/badge/Standalone%20Themes-6%20Themes-10b981?style=flat-square)](#6-standalone-preact-themes)
[![Workplace Hosts](https://img.shields.io/badge/Real--Site%20Fusion-6%20Workplaces-f59e0b?style=flat-square)](#real-workplace-frameless-fusion)
[![Userscripts](https://img.shields.io/badge/Dual--Build-MV3%20%2B%20Userscripts-24292f?style=flat-square)](#quick-start)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

</div>

---

> **Design Philosophy**: Zero hybridized Frankenstein skins, and zero awkward floating sidebar widgets over your workspace.  
> Every theme shares one strictly leak-free **`shared/` Preact feature engine** that dual-builds into both a **lazy-loaded Manifest V3 Browser Extension** and **standalone single-file `.user.js` Userscripts**. Across real workplace web apps (GitHub, Feishu/Lark Docs & Messenger, Tencent Docs, DingTalk Web, and Enterprise Mail), a non-destructive **"Keep Real Shell · Hide Canvas · In-Place Slot Mount · 0ms Boss Key Restore"** engine embeds seamlessly inside your real browser tab.

---

## Key Highlights

- **Apple UI Liquid Glass Control Center (Popup + Adaptive Chrome Side Panel)**: Ceramic Light & Obsidian Dark UI with an active-tab context banner (auto-detecting Feishu/GitHub/Tencent/DingTalk/Mail/LINUX DO for 1-click toggle & session probe). Live-switches across **Native Discourse + 6 standalone themes**, hot-reloads settings in-place with **zero remount**, and keeps inactive themes at **0 bytes of runtime memory**.
- **6 Real-Workplace Frameless Hosts + Cross-Site Reading Relay**: Seamless in-place fusion across **GitHub**, **Feishu / Lark Cloud Docs** (any tenant subdomain like `*.feishu.cn` / `*.larkoffice.com`), **Feishu Web Messenger**, **Tencent / WeCom Docs** (Spreadsheet + Document), **DingTalk Web**, and **Enterprise Mail**. Leaves **zero `localStorage` traces** on workplace domains, proxies post images via Service Worker (bypassing strict host `img-src` CSP without leaking Referer), and seamlessly relays your open topic, floor, scroll offset & unsent reply draft across workplaces (`Alt+M` / `Alt+B`).
- **0ms Zero-Flash Prepaint & Browser-Wide Boss Key (MV3 `chrome.commands`)**: Synchronously shields `linux.do` at `document_start` (auto-releasing on Cloudflare challenges) to eliminate un-disguised flash; browser-level `Alt+B` works even when focus is in the address bar, DevTools, or unrelated tabs.
- **Local Read-Later Queue & Opt-In Sharded Cloud Sync**: Save topics inside any embedded workplace view without touching browser bookmarks and reopen them directly in-place; opt-in `chrome.storage.sync` automatically shards preferences & governance lists under Chrome's 8 KB/item quota while keeping reading relay traces strictly local.
- **6 Pure Standalone Preact Themes (Zero UI Hybridization)**: **Apple UI**, **Feishu/Lark Cloud Docs**, **Microsoft Word**, **Excel Spreadsheet** (Tencent Docs / MS Excel dual skins), **Standalone WeCom 5.x**, and **Terminal TUI** (Claude Code / Codex dual palettes) — complete with 1:1 custom vector icons and authentic tab favicon & title disguise.
- **16 Shared Engine Capabilities + Category Level Sub-Filters**: Built once in `shared/` and reused everywhere — including **hierarchical category & level filtering** (e.g. `All levels / Lv1 / Lv2 / Lv3` under parent categories), user blacklist, multi-tag colored user notes, ReDoS-safe keyword filter, automatic spam-reply folding, watch-keyword highlighting, sequential pagination with middle-gap expansion (`PostGapBar`), zoom/rotate lightbox, anti-shoulder-surf watermark, quote-jump stack, native polls, and TL3 read-timing sync.
- **Honest Security, CF-Safe Pacing & Auto-Resume**: Strict origin allowlist (`linux.do` / `idcflare.com` only) with per-origin concurrency caps (max 2 API / 2 media + gentle pacing) and automatic CF/429 circuit-breaker cooldowns. On Cloudflare Turnstile challenges, it pauses cleanly with **zero bypass attempts** and automatically resumes all workplace tabs the moment you finish verifying on `linux.do`.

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
      <sub><b>WeCom (`wecom`) · Pure Standalone 5.x 3-Pane IM with Resizers</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-claude.png" alt="Claude Code CLI Theme" /><br />
      <sub><b>Terminal TUI (`terminal`) · Authentic Claude Code v2.1 CLI Disguise</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-topic-codex.png" alt="OpenAI Codex CLI Theme" /><br />
      <sub><b>Terminal TUI (`terminal`) · Authentic OpenAI Codex CLI Disguise</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/showcase/terminal-list-claude.png" alt="Claude Code Session Picker" /><br />
      <sub><b>Terminal TUI (`terminal`) · `/resume` Interactive Session Picker & Vim Keys</b></sub>
    </td>
  </tr>
</table>

<details>
<summary>Expand more <strong>Apple UI</strong> screenshots (Floating Reader / 54-Category Mega Menu / ⌘K Spotlight / Connect TL Progress / Dark Mode)</summary>
<br />
<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/02-topic-sheet-light.png" alt="Topic Sheet Light" /><br /><sub>iPadOS Floating Topic Reader</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/apple-ui/03-category-mega-menu.png" alt="Category Mega Menu" /><br /><sub>54-Category Mega Menu</sub></td>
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

> Built 100% in Preact with zero UI cross-contamination. Every theme inherits all 16 shared capabilities, sequential floor pagination, and click-to-open user profile cards.

| Theme ID | Display Name | Visual Highlights | Upstream Inspiration | Standalone Userscript |
| :--- | :--- | :--- | :--- | :--- |
| `apple-ui` | **Apple UI** | Ceramic Light / Obsidian Dark Liquid Glass, floating reader sheet, native Chat, LDC Credit & Connect TL progress | Original | `themes/apple-ui/dist/linuxdo-apple-ui.user.js` |
| `lark` | **Feishu / Lark Docs** | Cloud Drive table, continuous paper document, yellow owner callouts, 1:1 SVG icons, authentic favicon & title disguise | [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) | `themes/lark/dist/linuxdo-lark.user.js` |
| `word` | **Word Document** | Classic blue titlebar, grouped Ribbon tabs, outline navigation pane, 980px A4 paper, 24px status bar | [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) | `themes/word/dist/linuxdo-word.user.js` |
| `excel` | **Excel Spreadsheet** | Tencent Docs & MS Excel dual skins, `A–E` column headers & row numbers, formula bar, metadata columns, Boost comments | [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) | `themes/excel/dist/linuxdo-excel.user.js` |
| `wecom` | **WeCom** | Pure standalone WeCom 5.x 3-pane IM (no 3-in-1 hybrid), draggable pane resizers, compact image previews | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/wecom/dist/linuxdo-wecom.user.js` |
| `terminal` | **Terminal TUI** | Claude Code & Codex CLI dual palettes, Vim keyboard navigation, collapsible Thinking blocks, inline `[img]` preview toggles | [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) | `themes/terminal/dist/linuxdo-terminal.user.js` |

---

## Real-Workplace Frameless Fusion

Powered by a **3-Tier Resilient Slot Engine** (*Tier 1 Semantic Container Swap → Tier 2 Geometric Chrome-Aware Overlay → Tier 3 0ms Non-Destructive Restore*):

| Workplace Host | Matched Domains (Wildcard Multi-Tenant) | Embedded Appearance & Trigger |
| :--- | :--- | :--- |
| **GitHub** | `github.com/*` | Subtle `Notes` UnderlineNav tab or `Alt+M`; auto-synced Primer Issues & thread view |
| **Feishu / Lark Cloud Docs** | `*.feishu.cn/*`, `*.larkoffice.com/*`, `*.larksuite.com/*` | Disguised sidebar item or `Alt+M`; frameless continuous cloud doc canvas |
| **Feishu Web Messenger** | `*.feishu.cn/next/messenger*`, `*.larkoffice.com/next/messenger*` | Disguised group chat in real left conversation list; frameless chat pane on the right |
| **Tencent / WeCom Docs** | `docs.qq.com/*`, `*.docs.qq.com/*`, `doc.weixin.qq.com/*` | Hides sheet `<canvas>` via bottom `Sheet_Notes` tab (Excel grid), or frameless A4 paper on `/doc` |
| **DingTalk Web** | `im.dingtalk.com/*` | Disguised group chat entry in real session list; frameless chat stream |
| **Enterprise Mail** | `exmail.qq.com/*`, `*.exmail.qq.com/*`, `wx.mail.qq.com/*`, `mail.qq.com/*` | Disguised sidebar archive folder; frameless mail inbox & reader pane |

> **Instant Escape**: Press `Alt+B` (Global Boss Key), `Esc`, click any real workplace nav item / colleague chat / sheet tab, or enable **Auto-Hide on Window Blur**. Real workplace pages restore in **0ms**, while open `linux.do` tabs simultaneously activate a neutral mask or redirect to your configured safe URL.

---

## 16 Shared Engine Capabilities

Implemented once inside `shared/runtime/` and `shared/features/` with deterministic LIFO `Scope` teardown and a single rAF-coalesced `MutationObserver`:

- **Stealth Display Controls**: Hide Avatars (`Q`), Hide Emojis as `[alt]` (`W`), Collapse Post Images to clickable `[img]` (`E`), Hide User Titles / Sidebar (`H`) / Topic Map, Compact & Wide Modes, Font Size Offset (`-4` to `+4px`), Image Max-Width Slider.
- **Content Governance**: User Blacklist (fold or remove), Multi-Tag Colored User Notes, Keyword & Regex Mute Filter (with ReDoS protection), Auto-Fold Short Spam Replies, Watch-Keyword Highlighting, Highlight OP & OP-Only Mode (`R`).
- **Reading & Interaction**: Zoom/Pan/Rotate Image Lightbox, Quote-Jump Return Stack, Sequential Pagination + Middle-Gap Loader (`PostGapBar`), Built-in Polls (`PollCard`), Clickable User Profile Popovers (`UserCardPopover`), Open-in-New-Tab Bypass, Accurate Visible-Floor Read Timing Sync (TL3), Anti-Shoulder-Surf Watermark, Dynamic Shortcuts, and JSON Backup/Restore.

---

## Architecture

```mermaid
flowchart LR
  subgraph Shared["shared/ Unified Engine (Preact + TS)"]
    API["Discourse API / Pluggable HttpTransport"]
    Store["StorageBackend (Cross-Chunk Bridge)"]
    Feat["16 Shared Features + LIFO Scope"]
    Hooks["useThemeShell / useTopicReader / PostGapBar"]
  end

  subgraph Userscripts["Standalone Userscripts (.user.js)"]
    T1["apple-ui / lark / word / excel / wecom / terminal"]
  end

  subgraph MV3["Chrome / Edge Manifest V3 Extension"]
    SW["Service Worker (Config Sync + Allowlisted Proxy + Global Boss Key)"]
    Panel["Apple UI Control Panel (Popup / Side Panel)"]
    Content["content.js (In-Site Lazy Host)"]
    HostBoot["host-boot.js (Dormant Workplace Boot + Slot Engine)"]
    Chunks["Lazy ES Chunks: themes/*.js & hosts/*.js"]
  end

  Shared --> Userscripts
  Shared --> MV3
  Panel <--> SW
  Content <--> SW
  HostBoot <--> SW
  Content -. Lazy Import .-> Chunks
  HostBoot -. On Activation .-> Chunks
```

---

## Quick Start

### Option 1: Load the Manifest V3 Browser Extension (Recommended)

```bash
# 1. Clone & install dependencies (Node.js >= 20)
git clone https://github.com/youbilin/linuxdo-theme.git
cd linuxdo-theme
npm install

# 2. Build the MV3 extension into extension/dist/
npm run build:extension

# 3. Package submission-ready Chrome Web Store & Edge Add-ons release bundles into release/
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

## Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| `Alt + M` | 6 Real Workplace Hosts | Toggle frameless in-place fusion |
| `Alt + B` | Global (Workplaces + `linux.do`) | **Global Boss Key**: 0ms restore on workplaces, mask/redirect on `linux.do` |
| `Esc` | Active Workplace Fusion / Modals | Close active modal layer, or exit host fusion |
| `Q` / `W` / `E` | In-Site Themes & Native | Quick-toggle Hide Avatars / Hide Emojis / Hide Post Images |
| `R` / `H` | In-Site Themes & Native | Quick-toggle OP-Only Mode / Hide Sidebar |
| `/` or `⌘K` | In-Site Themes | Open quick search |

---

## Development & Verification

```bash
# List all auto-discovered themes
npm run theme:list

# Full verification gate: architecture check + unit tests + harness/scaffold checks + typecheck + build (all themes & MV3 extension)
npm run verify

# End-to-end real Chromium MV3 extension verification (all themes, 6 workplace hosts & global boss key)
npm run verify:extension

# Develop or build a single theme
npm run dev:theme -- lark
npm run build -- --theme=excel

# Scaffold a brand-new theme with built-in contract validation
npm run theme:create -- my-theme "My Theme" --verify
```

Further documentation:
- [Architecture Guide (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)
- [Theme Authoring Guide (`docs/THEME-AUTHORING.md`)](docs/THEME-AUTHORING.md)
- [V2 Runtime & Host Fusion Design (`docs/DESIGN-V2.md`)](docs/DESIGN-V2.md)

---

## Acknowledgements

The standalone workplace disguise themes and shared governance features pay tribute to these great open-source projects:

- [`urzeye/tampermonkey-scripts`](https://github.com/urzeye/tampermonkey-scripts) — Excel disguise aesthetics & comprehensive content governance, stealth toggles, watermark, lightbox, and dynamic shortcuts
- [`starwingcc/linuxdo-lark-ui`](https://github.com/starwingcc/linuxdo-lark-ui) — Feishu/Lark Cloud Docs layout and continuous paper reading experience
- [`gbxhq/discourse-word-ui`](https://github.com/gbxhq/discourse-word-ui) — Word Ribbon, outline navigation pane, and A4 document view
- [`czm15053/linuxdo-idea-ui`](https://github.com/czm15053/linuxdo-idea-ui) — WeCom IM & Terminal TUI (Claude Code / Codex) design inspiration, polls, and quote-jump interaction

## License

Released under the [MIT License](LICENSE).
