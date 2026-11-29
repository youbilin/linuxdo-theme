# {{DISPLAY_NAME}} (`linuxdo-{{THEME_ID}}`)

面向 **[LINUX DO](https://linux.do/)**（Discourse）的油猴主题，基于本仓库的 `shared/` 主题 SDK 构建。

- **安装**：构建后把 `dist/linuxdo-{{THEME_ID}}.user.js` 拖进 Tampermonkey / Violentmonkey / ScriptCat。
- **运行时标识**：`classPrefix` = `{{CLASS_PREFIX}}`，`mountId` = `{{MOUNT_ID}}`，`storagePrefix` = `{{STORAGE_PREFIX}}`。
- **随时还原**：`Alt+Shift+O`，或油猴菜单里的「切换主题 / 原版界面」。

---

## 开发

```bash
npm run dev:theme -- {{THEME_ID}}          # 热更新开发服务器
npm run typecheck -- --theme={{THEME_ID}}
npm run build -- --theme={{THEME_ID}}      # 产物在 dist/
npm run check                              # 架构契约
```

## 与 `shared/` 的分工

界面与样式在本目录；数据流、路由、请求、焦点、快捷键、轮询一律复用 `shared/`，不要在主题里重写。

| 能力 | 来源 |
| --- | --- |
| 列表加载 / 取消 / 分页 / 书签 | `useFeedController` |
| 深链解析与 URL 生成 | `parseCurrentRoute` / `buildFeedRouteUrl` / `buildTopicUrl` |
| auto/light/dark + 低内存 | `useThemeMode` |
| 单例键盘监听与分层 Esc | `useKeyboardCascade` |
| 弹层焦点（入焦 / Tab 循环 / 归位） | `useFocusTrap` |
| toast 队列 | `useToasts` |
| 通知未读 | `useUnreadCounts` |
| 文档标题、顶栏滚动态 | `useDocumentChrome` |

## DOM 契约

```tsx
<div id={`${prefix}-root`} data-ld-theme-root="" data-theme={resolvedTheme}>
  <main data-ld-scroller="">…</main>
</div>
```

- `data-ld-theme-root`：`useDocumentChrome` 往这个节点写 `data-scrolled`。
- `data-ld-scroller`：滚动监听与 `useFocusTrap` 关闭后的焦点兜底目标。

两个标记缺失不会报错，但滚动驱动与焦点归位会退化；`npm run check` 会给出警告。

## 约定

- 所有 CSS 选择器锚定在 `#{{MOUNT_ID}}` / `#{{CLASS_PREFIX}}-root` / `html.{{CLASS_PREFIX}}-active` 之下。
- 颜色先落令牌，软底文字用「墨色」变体（对比度 ≥ 4.5:1）。
- 长列表行加 `content-visibility: auto; contain-intrinsic-size`。
- 低内存模式 `html.ld-low-memory` 下移除 `backdrop-filter`、大阴影与动画。
- 每个弹层挂 `useFocusTrap`，纯图标按钮带 `aria-label`。

完整指南见 [docs/THEME-AUTHORING.md](../../docs/THEME-AUTHORING.md)。
