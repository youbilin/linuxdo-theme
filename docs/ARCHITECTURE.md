# 架构说明

这个仓库不是“一个 Apple UI 脚本 + 一些散落组件”，而是 **一个可承载多个 Discourse 主题的小型 SDK + 主题运行时**。`themes/*` 只负责外观与交互，所有与 LINUX DO / Discourse 打交道的逻辑都在 `shared/`。

## 1. 分层

```text
┌──────────────────────────────────────────────────────────────┐
│ themes/<id>                                                  │
│   theme.json        主题清单：id / 版本 / 运行时隔离参数      │
│   src/main.tsx      配置 runtime + 注入样式 + 挂载            │
│   src/App.tsx       主题自己的界面与交互                      │
│   src/components/   主题私有组件（可按域建子目录）            │
│   src/styles/       主题自己的 CSS（入口 + 分层文件）          │
└──────────────────────────────┬───────────────────────────────┘
                               │ 只依赖 @ld-shared/*
┌──────────────────────────────▼───────────────────────────────┐
│ shared/                                                      │
│   theme/runtime.ts      主题隔离配置（前缀/挂载点/存储/站点）  │
│   theme/dom.ts          根节点与滚动容器的解析（data-ld-*）    │
│   bootstrap/prepaint.ts Zero-FOUC 预绘、菜单、挂载与失败回退   │
│   router/routes.ts      URL 解析、userscript match/exclude     │
│   services/http.ts      并发池 + 超时 + CSRF + 统一错误        │
│   services/cache.ts     字节预算 LRU + TTL + 请求合并          │
│   services/*-api.ts     Discourse / Chat / 生态域 API          │
│   services/storage.ts   内存副本 + 批量持久化                  │
│   hooks/                可复用交互契约（见第 3 节）            │
│   utils/                HTML、格式化、异步、Markdown 导出      │
└──────────────────────────────┬───────────────────────────────┘
                               │ 构建期
┌──────────────────────────────▼───────────────────────────────┐
│ build/theme-vite.ts  从 theme.json 生成 vite-plugin-monkey 配置 │
│ scripts/             主题发现、构建、类型检查、脚手架、验收脚本 │
└──────────────────────────────────────────────────────────────┘
```

依赖方向是单向的：`themes → shared → 浏览器 / GM API`。`shared` 不允许 import 任何主题代码，也不允许出现任何主题的 `classPrefix` / `mountId` / `storagePrefix` 字面量 —— 多主题复用一旦出现硬编码就会立刻退化成复制粘贴。这两条都由 `npm run check` 强制。

## 2. 主题隔离：`theme/runtime.ts`

一个用户脚本只运行一个主题，但仓库里同时存在多个主题。所有会“落到页面上”的标识都必须来自运行时配置，而不是写死在 shared：

| 配置 | 作用 |
| --- | --- |
| `id` / `displayName` / `version` | 日志、设置页、油猴元数据 |
| `classPrefix` | CSS 类前缀与 DOM id 前缀，避免两个主题互相命中样式 |
| `mountId` | 预绘阶段唯一允许显示的根节点 |
| `storagePrefix` | GM 存储命名空间；两个主题不会读到对方的设置 |
| `uploadClientId` | Discourse 上传接口的 client_id |
| `siteOrigin` | 拼接站内绝对 URL（头像、图片、话题链接） |
| `brand` / `colors` / `menu` | 品牌文案、预绘背景色、油猴菜单文案 |

入口必须在调用任何 shared API 之前执行：

```ts
configureThemeRuntime(runtime);
configureStorageNamespace(runtime.storagePrefix);
```

`shared` 里的兜底值是中性占位（`ld-theme` / `ld_theme` / `unconfigured`），不是某个真实主题。漏掉上面两行会得到一套空命名空间，而不是悄悄继承 Apple UI 的前缀和已读记录。`npm run check` 会直接拦下缺少 `configureStorageNamespace` 的入口。

`siteUrl(path)` / `topicUrl(id, postNumber?)` 是拼接站内 URL 的唯一入口；不要在组件里写 `https://linux.do`。

## 3. DOM 契约：`theme/dom.ts`

主题的组件结构是自由的，但 shared 里那些“需要找到根节点”的 hook 不能靠类名字符串猜。约定两个标记：

| 标记 | 位置 | 用途 |
| --- | --- | --- |
| `data-ld-theme-root` | shell 根节点（同时保留 `#<classPrefix>-root`） | `themeRootElement()` 用于写 `data-scrolled` 等全局状态 |
| `data-ld-scroller` | 列表滚动容器 | `themeScrollElement()` 用于滚动监听与焦点归位兜底 |

```tsx
<div id={`${prefix}-root`} data-ld-theme-root="" data-theme={resolvedTheme}>
  <main data-ld-scroller="">…</main>
</div>
```

`useDocumentChrome` 和 `useFocusTrap` 都通过 `theme/dom.ts` 解析，因此换主题、换类名前缀都不会失效；两个标记缺失时 `npm run check` 会给出警告。

## 4. 交互契约：`shared/hooks/`

主题的“界面”是自由的，但下面这些行为被抽成 hook，保证每个主题拿到同样的正确性。**新主题不要自己重写这些逻辑**。

| Hook | 负责 | 为什么必须共享 |
| --- | --- | --- |
| `useFeedController` | 列表生命周期：route → 请求 → abort → 分页 → 书签 | 五种 feed（latest/top/category/tag/bookmarks）来源不同，但取消、去重、加载更多、错误回滚的规则一致；写错就是竞态和重复请求 |
| `useThemeMode` | auto/light/dark 解析、`data-ld-theme`、低内存模式 | 媒体查询监听只在 `auto` 存在，切到显式主题必须解绑，否则出现“跟系统跑”的幽灵行为 |
| `useKeyboardCascade` | 单例键盘监听 + 分层 Esc + J/K/R/T 快捷键 | 旧实现把整个 feed 数组放进 effect 依赖，每次轮询都重绑监听器 |
| `useFocusTrap` | 弹层焦点：入焦、Tab 循环、关闭后归位 | 不做的话 Tab 会跑到底层页面，关闭弹层后焦点掉到 `<body>` |
| `useToasts` | 有界 toast 队列 + 卸载清理定时器 | 错误突发时不应无限堆叠，也不应在卸载后 setState |
| `useUnreadCounts` | 通知未读轮询（可见性感知 + 指数退避） | 轮询必须走 `usePolling`，页面隐藏时暂停 |
| `useChatUnread` | 顶栏聊天角标 | 聊天未读来自另一个接口，需与通知角标解耦 |
| `useDocumentChrome` | 文档标题派生 + 顶栏“已滚动”标记 | 标题曾在三处写入互相覆盖；滚动若每帧 setState 会重渲染整个 shell |
| `usePolling` | 可见性感知轮询底座 | 上一次未完成不叠加、失败指数退避到上限 |

## 5. 请求层：一条链路解决四件事

`shared/services/http.ts` 是所有网络请求的唯一底座。它把过去 `discourse-api`、`chat-api`、`ecosystem-api` 三套各自实现的 fetch/CSRF/错误处理收敛成一条链路：

1. **并发池**：默认最多 4 个在途请求，排队期间支持 `AbortSignal`；槽位在 `finally` 中释放，CSRF 重试不会死锁。
2. **硬超时**：默认 15s，通过内部 `AbortController` 与调用方 signal 合并；超时错误统一为“请求超时”。
3. **CSRF**：优先读 `<meta name="csrf-token">`，缺失时请求 `/session/csrf.json`；403 且错误信息像 CSRF 时抛内部 `CsrfRetryError`，释放槽位后清缓存并重放一次。
4. **错误归一**：HTTP 状态映射为 `DiscourseApiError`（401/403/404/429 有中文提示），网络异常不会把 HTML 登录页当 JSON 返回。

上层 API 模块只做“URL + 参数 + 领域模型”：

- `discourse-api.ts`：session、site、feed、topic、发帖/回复/点赞/书签/编辑/上传、阅读进度。
- `chat-api.ts`：频道、消息、发送、撤回、表情回应、已读。
- `ecosystem-api.ts`：`credit.linux.do` 与 `connect.linux.do`，走 `GM_xmlhttpRequest` 跨域 transport。

```ts
import { fetchTopicFeed, fetchTopicDetail } from '@ld-shared/services/discourse-api';

const feed = await fetchTopicFeed('latest', { page: 0 });
const topic = await fetchTopicDetail(feed.topics[0].id, {});
```

## 6. 缓存与内存

`services/cache.ts` 是带字节预算的 LRU + TTL：

- 默认 64 条 / 6 MB / 45s；低内存模式降为 20 条 / 2 MB / 20s。
- 单条超过预算 45% 直接拒收，避免一个超大 topic 把整个缓存挤空。
- `cachedFetch(key, ttl, loader)` 用 `withDedupe` 合并并发 miss，防止首屏多个组件同时打同一个接口。
- 领域层按前缀失效：`feed:`、`topic:<id>:`、`user:<name>:`，写操作只失效相关前缀，不整库清空。

`services/storage.ts` 解决的是另一个内存问题：`GM_getValue` 是同步 IPC。它把设置、已读表、历史、草稿放在内存权威副本里，写入合并为 500ms 一批，并在 `pagehide` / 页面隐藏时强制 flush。打开话题不再同步解析整张已读表。

## 7. 预绘与挂载

`bootstrap/prepaint.ts` 在 `document-start` 同步执行：

1. 读取设置；关闭主题或处于登录/注册/管理/偏好设置等排除页时直接退出。
2. 给 `<html>` 加 `prepaint / active` 类和背景色，隐藏原生 Discourse 直到主题挂载。
3. 2.2s failsafe：如果页面确实是 Discourse，只移除 `prepaint`，保留 `active`，避免慢网下原生 UI 与主题 UI 同时出现；只有非 Discourse 页面才彻底回退。
4. 挂载失败时移除宿主节点并回退原生界面。
5. 注册油猴菜单与存储 flush。

## 8. 样式分层

`themes/apple-ui/src/styles/` 是“入口 + 分层文件”：

```text
shell.css       只做 @import，顺序 = 层叠顺序
tokens.css      设计令牌（明/暗两套 + 对比度约定 + 偏好媒体查询）
base.css        根 shell、reset、焦点模型、滚动条
controls.css    按钮 / 图标按钮 / chip / kbd / 头像 / TL 徽章
topbar.css      液体玻璃顶栏、分段导航、搜索胶囊
popovers.css    遮罩、弹出层、版块 Mega Menu、账号菜单
feed.css        列表分组、话题行、meta、骨架屏、窄屏降级
sheet.css       阅读浮层容器、表头、进度线
prose.css       帖子正文、代码块、引用、反应胶囊、回复框
modal.css       居中模态、表单控件、开关、分段
lightbox-toast.css / inpost-tagpicker.css
ecosystem.css   LDC 钱包与 Connect 等级
chat.css        Apple Messages 风格双栏聊天
responsive.css  断点集中管理（1080 / 860 / 700 / 480）
```

约定：

- 所有选择器锚定在 `#<mountId>` / `#<classPrefix>-root` / `html.<classPrefix>-active` 之下；裸 `body` / `html` 选择器会被 `npm run check` 拦下。
- 不在组件里写死颜色；令牌之外的新颜色必须先进 `tokens.css`。
- 分组行、聊天消息加 `content-visibility: auto; contain-intrinsic-size`。
- 低内存模式 `html.ld-low-memory` 下移除 `backdrop-filter`、大阴影与动画。
- 尊重 `prefers-reduced-motion`、`prefers-reduced-transparency`、`prefers-contrast: more`。

## 9. 构建

`build/theme-vite.ts` 从 `theme.json` 读取 name/version/description/author/license/homepage/support/download/update/match/exclude/icon/connect/grant，主题的 `vite.config.ts` 只有三行。这样版本号只有一处，不会出现 package.json、theme.json、vite.config.ts 三处漂移。

`scripts/build-all.mjs` 自动发现 `themes/*/theme.json`，逐个执行 `tsc --noEmit` + `vite build`，最后按 `theme.json.build.budget` 检查 raw/gzip 体积。新增主题不需要改任何根脚本。

## 10. 验收脚本

CI 覆盖静态规则与脚手架契约，浏览器脚本覆盖行为，两者分开以免 CI 依赖登录态。

| 命令 | 作用 | 是否需要浏览器 |
| --- | --- | --- |
| `npm run check` | 架构契约：shared 不引用/不硬编码主题、清单唯一、目录名=id、入口顺序、单文件 ≤1000 行、CSS 括号平衡、选择器必须锚定、模板占位符合法 | 否（CI 必跑） |
| `npm run check:scaffold` | 真跑一遍 `theme:create` → 类型检查 → 构建 → 契约检查 → 产物 banner 断言，然后清理 | 否（CI 必跑） |
| `npm run typecheck` / `npm run build` | 类型与产物，含体积预算 | 否（CI 必跑） |
| `npm run dev:inject -- --theme=apple-ui` | 把产物注入已登录的调试浏览器，输出挂载状态、几何、控制台错误、可选截图 | 是（本地） |
| `npm run dev:smoke -- --theme=apple-ui` | 真实点击：开话题、各浮层、深色、手机宽度，逐步断言可见性 | 是（本地） |
| `npm run dev:a11y -- --theme=apple-ui` | 对比度、焦点陷阱、Tab 逃逸、dialog 可访问名、无标签图标按钮 | 是（本地） |

浏览器脚本连接的是你手动启动的 Chrome：

```bash
"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" \\
  --user-data-dir="D:\\Desktop\\project\\Linuxdo-theme\\.playwright-cli\\profile" \\
  --remote-debugging-port=9222 "https://linux.do/login"
```

注入方式是在页面内 `new Function(bundle)`，产物只探测 `typeof GM_*`，因此在没有油猴的环境里会自动回落到 `localStorage` + `fetch`，可以真实调接口验收。

注意：后台标签页会把 `requestAnimationFrame` 节流到约 1fps，CSS 过渡会停在起始值。两个验收脚本都会 `emulateMedia({ reducedMotion: 'reduce' })` 并对已注册动画调用 `finish()`，保证量到的是动画结束后的稳定几何。

## 11. 性能约定

- 列表行使用 `content-visibility: auto` + `contain-intrinsic-size`；只有视口附近的行参与布局与绘制。
- 聊天消息同样启用 `content-visibility`，低内存模式关闭 `backdrop-filter`。
- 轮询统一走 `hooks/usePolling`：页面隐藏时暂停、上一次未完成不叠加、失败指数退避到上限。
- 高频组件用 `memo` + 布尔化 props（如 `isRead` / `isSelected` / `grouped`），避免 `Set` / 数组引用变化导致整列表重渲染。
- 大文本（帖子 `cooked` 的纯文本摘要）按内容缓存，编辑正文时不重复解析全部楼层。
- 滚动驱动的效果（顶栏投影、阅读进度）用 rAF + 直接写样式，不 setState。

## 12. 可访问性基线

Apple UI 主题把这些约定固化在代码里，新主题应继承同样的标准：

- 正文/次要文本对比度 ≥ 4.5:1。软色底上的强调色文字用 `--ld-accent-ink`，不要用 `--ld-accent`（后者在白底上达标，在自身 11% 底色上只有约 4.0:1）。
- 列表行是 `role="link"` + `tabIndex=0`，Enter/Space 可打开，`:focus-visible` 有 2px 强调色内描边。
- 每个弹层挂 `useFocusTrap`，`role="dialog"` + `aria-modal="true"` + 可访问名。
- 纯图标按钮必须有 `aria-label` 或 `title`。
- 移动端使用 `env(safe-area-inset-*)` 与 `100dvh`，避免刘海/Home 指示条遮挡底部输入框。
