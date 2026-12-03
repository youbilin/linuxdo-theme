# LINUX DO Apple UI (`linuxdo-apple-ui`)

以 macOS / iPadOS Liquid Glass 与 Apple Human Interface Guidelines 为设计语言，为 **[LINUX DO](https://linux.do/)** 原生打造的轻量高雅全功能油猴主题。

- **油猴一键安装**：[GitHub Raw 直装](https://raw.githubusercontent.com/youbilin/linuxdo-theme/main/themes/apple-ui/dist/linuxdo-apple-ui.user.js) ｜ [jsDelivr 国内加速](https://cdn.jsdelivr.net/gh/youbilin/linuxdo-theme@main/themes/apple-ui/dist/linuxdo-apple-ui.user.js)
- **打包产物**：[`dist/linuxdo-apple-ui.user.js`](dist/linuxdo-apple-ui.user.js)（内置 `@updateURL` / `@downloadURL`，支持油猴自动检查更新）
- **保留官方品牌**：完整保留 LINUX DO 官方 Logo 与语义体系，不做任何魔改。

---

## 功能亮点

1. **Liquid Glass 顶栏与版块导航**
   - 精简的胶囊分段导航集成「最新 / 热门」及可自定义的置顶常用版块（可在设置中自由勾选增删）。
   - 「版块」毛玻璃 Mega Menu 聚合全站 54 个父版块与 Lv1/Lv2/Lv3 子版块，附带「我的书签」与原生「Chat」快捷入口。
   - 顶栏集成 `LDC` 积分快捷按钮，右上角 `TL0–TL4` 徽章点击直达 `connect.linux.do` 升级进度。

2. **LINUX DO 生态专属集成（Credit + Connect）**
   - **LDC 积分与转账（`credit.linux.do`）**：展示当前余额、今日剩余额度、Leaderboard 点数（含社区声望分与 LDC 榜单名次）、累计与近 7 日收入/支出统计图表，以及自动校验对方 UID 的 LDC 快捷转账。
   - **社区等级进度（`connect.linux.do`）**：环形进度与进度条可视化展示活跃程度、互动参与及合规红线。

3. **Apple 分组卡片信息流与标签联想发帖**
   - 原生支持热门周期切换（今日 / 本周 / 本月 / 本季 / 年度 / 全部）与版块子分类快捷筛选。
   - 内置「隐藏置顶 / 隐藏已闭」快捷过滤，以及关键词、正则、用户、静默版块等本地屏蔽规则。
   - 发帖弹窗内置 Discourse 实时标签联想（支持同义词解析、话题数显示、键盘上下选与多标签胶囊管理）。

4. **iPadOS 悬浮阅读纸张（Topic Sheet）**
   - 右侧滑出悬浮卡片，支持 `W` 键在 `980px` 与 `1280px` 宽幅间切换，`[` / `]` 无缝切换上下篇话题。
   - 完整支持 Discourse Reactions 点赞与多表情回应（实时同步站点配置、乐观更新与 CSRF 自动刷新）、**Discourse Boost 快捷短回复**（气泡展示、16 字行内输入与一键撤回）、书签收藏、在线编辑本人帖子、`只看楼主` 筛选、代码块一键复制与超长折叠、Spoiler 点击显隐、原生图片画廊灯箱。
   - 内置 `F` 键帖内纯文本搜索与 `#楼层` 跨分页直达、`S` 键一键导出带 YAML Frontmatter 的 Markdown 归档。
   - 独立底部弹性回复框支持楼层引用、自动增高、`Ctrl+V` 粘贴截图直传 LINUX DO 原生图床、`Ctrl+Enter` 快速回复与防抖本地草稿自动保存。
   - 默认开启 `/topics/timings` 阅读进度上报，确保你的官方已读记录与 TL3 统计与原站保持一致。

5. **全站 Spotlight 搜索、实时聊天、收件箱与个人名片**
   - `⌘K` / `/` 唤起 Spotlight，即时检索阅读历史、全站版块、当前列表并实时联动 `/search.json` 搜索全站话题、用户与标签。
   - 顶栏一键唤起 **Apple Messages 风格双栏实时聊天**，完整支持私聊会话、公开频道发现与加入、输入用户名新建私聊、图片粘贴发送、引用回复、消息表情回应与撤回。
   - 右侧收件箱集成全部通知、回复与 `@我`、赞与回应、私信会话及一键全部已读。
   - 点击任意头像或 `@用户名` 可在浮层内直接浏览用户资料卡片、阅读统计、历史主题/回复，并支持一键**转账 LDC / 发私信 / 发起实时聊天 (Chat)**。

---

## 快捷键一览

| 快捷键 | 功能 |
| --- | --- |
| `⌘K` / `/` | 打开全局 Spotlight 搜索 |
| `J` / `K` / `Enter` | 上下选中话题并打开阅读浮层 |
| `[` / `]` | 在阅读浮层内切换上一篇 / 下一篇话题 |
| `W` | 切换阅读浮层标准 / 宽幅模式 |
| `F` | 帖内关键词搜索或输入 `#楼层号` 回车直达 |
| `S` | 一键导出当前话题为 Markdown 文件 |
| `R` | 刷新当前信息流 |
| `T` | 切换明暗主题 |
| `Esc` | 逐层关闭灯箱 / 弹窗 / 浮层 |
| `Alt + Shift + O` | 立即停用 Apple UI 并切回原版 Discourse |

---

## 设计与实现约定

这一节记录 Apple UI 与 `shared/` SDK 的分工，改动前先读 [架构说明](../../docs/ARCHITECTURE.md)。

**数据与交互在 `shared/hooks/`，本目录只负责视觉**

| 能力 | 来源 |
| --- | --- |
| 列表加载 / 取消 / 分页 / 书签 | `useFeedController` |
| auto/light/dark + 低内存 | `useThemeMode` |
| 单例键盘监听与分层 Esc | `useKeyboardCascade` |
| 弹层焦点（入焦 / Tab 循环 / 归位） | `useFocusTrap` |
| toast 队列 | `useToasts` |
| 通知 / 聊天未读 | `useUnreadCounts` / `useChatUnread` |
| 文档标题、顶栏滚动态 | `useDocumentChrome` |

**DOM 契约**（`shared/theme/dom.ts` 靠这两个标记定位，不猜类名）

```tsx
<div id="ld-apple-root" data-ld-theme-root="" data-theme={resolvedTheme}>
  <main class="ld-apple-main-scroll" data-ld-scroller="">…</main>
</div>
```

`data-ld-theme-root` 承载 `data-scrolled`，`data-ld-scroller` 是滚动监听与焦点归位的落点。改结构时保留这两个属性，否则顶栏投影与 Esc 关闭后的焦点回收会失效。

**样式分层**（`src/styles/shell.css` 只做 `@import`，顺序即层叠顺序）

```text
tokens → base → controls → topbar → popovers → feed → sheet → prose
       → modal → lightbox-toast → inpost-tagpicker → ecosystem → chat → responsive
```

**两套颜色令牌**

- `--ld-accent`：填充、描边、图标。
- `--ld-accent-ink`：**画在 `--ld-accent-soft` 之上的文字**。主色文字放在自身 11% 底色上只有约 4.03:1，不达标；墨色 `#005bb8`（暗色 `#6fb5ff`）可以到 5.6–6.3:1。

**已固化的无障碍基线**

- 所有 11px–13px 辅助文字对比度 ≥ 4.5:1（浅色 4.66–16.8，深色 5.2–6.3）。
- 话题行是 `role="link"` + `tabIndex=0`，Enter/Space 打开，`:focus-visible` 有 2px 内描边。
- 每个浮层 `role="dialog"` + `aria-modal="true"` + 可访问名，并挂 `useFocusTrap`。
- 手机端用 `env(safe-area-inset-*)` 与 `100dvh`；列表行在 700px 以下把统计并进 meta 行，行高从 111–135px 降到 66–87px。

**回归验收**

```bash
npm run check
npm run build:apple-ui
npm run dev:smoke -- --theme=apple-ui   # 16 步真实点击
npm run dev:a11y  -- --theme=apple-ui   # 对比度 / 焦点 / Tab 逃逸
```
