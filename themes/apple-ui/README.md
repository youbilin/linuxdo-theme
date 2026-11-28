# LINUX DO Apple UI (`linuxdo-apple-ui`)

以 macOS / iPadOS Liquid Glass 与 Apple Human Interface Guidelines 为设计语言，为 **[LINUX DO](https://linux.do/)** 原生打造的轻量高雅全功能油猴主题。

- **油猴一键安装**：[GitHub Raw 直装](https://raw.githubusercontent.com/youbilin/linuxdo-theme/main/themes/apple-ui/dist/linuxdo-apple-ui.user.js) ｜ [jsDelivr 国内加速](https://cdn.jsdelivr.net/gh/youbilin/linuxdo-theme@main/themes/apple-ui/dist/linuxdo-apple-ui.user.js)
- **打包产物**：[`dist/linuxdo-apple-ui.user.js`](dist/linuxdo-apple-ui.user.js)（内置 `@updateURL` / `@downloadURL`，支持油猴自动检查更新）
- **保留官方品牌**：完整保留 LINUX DO 官方 Logo 与语义体系，不做任何魔改。

---

## 功能亮点

1. **Liquid Glass 顶栏与版块导航**
   - 胶囊分段导航集成「最新 / 热门 / 新帖 / 未读」及可自定义的置顶常用版块（可在设置中自由勾选增删）。
   - 「版块」毛玻璃 Mega Menu 聚合全站 54 个父版块与 Lv1/Lv2/Lv3 子版块，附带「我的书签」与原生「Chat」快捷入口。
   - 右上角头像支持显示 `TL0–TL4` 信任等级徽章，展开即可查看实时访问天数、已读帖与累计阅读时长。

2. **Apple 分组卡片信息流**
   - 原生支持热门周期切换（今日 / 本周 / 本月 / 本季 / 年度 / 全部）与版块子分类快捷筛选。
   - 内置「隐藏置顶 / 隐藏已闭 / 只看未读」快捷过滤，以及关键词、正则、用户、静默版块等本地屏蔽规则。
   - 支持悬停静默预取（省内存模式自动关闭）与滚动无限加载。

3. **iPadOS 悬浮阅读纸张（Topic Sheet）**
   - 右侧滑出悬浮卡片，支持 `W` 键在 `980px` 与 `1280px` 宽幅间切换，`[` / `]` 无缝切换上下篇话题。
   - 完整支持 Discourse Reactions 表情回应与多表情选择、书签收藏、在线编辑本人帖子、`只看楼主` 筛选、代码块一键复制与超长折叠、Spoiler 点击显隐、原生图片画廊灯箱。
   - 内置 `F` 键帖内搜索与 `#楼层` 跨分页直达、`S` 键一键导出带 YAML Frontmatter 的 Markdown 归档。
   - 底部弹性回复框支持楼层引用、`Ctrl+V` 粘贴截图直传 LINUX DO 原生图床、`Ctrl+Enter` 快速回复与本地草稿自动保存。
   - 默认开启 `/topics/timings` 阅读进度上报，确保你的官方已读记录与 TL3 统计与原站保持一致。

4. **全站 Spotlight 搜索、收件箱与个人名片**
   - `⌘K` / `/` 唤起 Spotlight，即时检索阅读历史、全站版块、当前列表并实时联动 `/search.json` 搜索全站话题、用户与标签。
   - 右侧收件箱集成全部通知、回复与 `@我`、赞与回应、私信会话及一键全部已读。
   - 点击任意头像或 `@用户名` 可在浮层内直接浏览用户资料卡片、阅读统计、历史主题/回复并一键发私信。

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
| `Esc` | 逐层关闭灯箱 / 弹窗 / 浮层 |
| `Alt + Shift + O` | 立即停用 Apple UI 并切回原版 Discourse |
