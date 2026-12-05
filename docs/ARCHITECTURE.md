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
│   theme/styles.ts       样式注入（GM_addStyle / <style>）      │
│   bootstrap/prepaint.ts Zero-FOUC 预绘、菜单、挂载与失败回退   │
│   router/routes.ts      URL 解析、userscript match/exclude     │
│   services/http.ts      并发池 + 超时 + CSRF + 统一错误        │
│   services/cache.ts     字节预算 LRU + TTL + 请求合并          │
│   services/preloaded.ts #data-preloaded 解析与就绪等待         │
│   services/*-api.ts     Discourse / Chat / 生态域 API          │
│   services/storage.ts   内存副本 + 批量持久化                  │
│   settings/schema.ts    设置字段清单（标签/控件/范围/分组）    │
│   hooks/                可复用交互契约（见第 6 节）            │
│   ui/SettingsPanel.tsx  数据驱动的设置面板 + ui.css 默认样式   │
│   types/gm.d.ts         GM_* 全局声明（集中一处）              │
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

## 4. 站点能力：`services/preloaded.ts`

Discourse 把启动数据放在 `<script type="application/json" id="data-preloaded">` 的 **textContent** 里，而不是某个属性上。这里有两个必须记住的坑：

- **不能读属性。** `el.getAttribute('data-preloaded')` 恒为 `null`。早期实现读的就是属性，于是 `getSiteCapabilities()` 永远回落默认值：反应集固定成 6 个 emoji，`tieba_087` / `bili_057` 这类自定义表情全部退化成 `✨` 占位符。
- **`document-start` 时元素还不存在。** 它在 `<discourse-assets-json>` 内部，位于文档更后面。用户脚本挂载的那一刻读到的是空，而**把这次落空缓存下来**会让整页生命周期都停在默认值。

因此：

| 函数 | 用途 |
| --- | --- |
| `readPreloaded()` | 解析全部 payload（`site` / `siteSettings` / `currentUser` / `customEmoji`），**只缓存成功结果** |
| `whenPreloadedReady(ms?)` | 在元素出现后 resolve；`document-start` 场景用它而不是读一次就定 |
| `getCustomEmojiMap()` | 站内自定义表情名 → 图片 URL；**空结果不缓存** |
| `settingBoolean/Number/List/String` | `a\|b\|c` 字符串与布尔混用的统一解析 |

`useSiteCapabilities()` 把「先渲染 preloaded 值、payload 就绪后重新计算」包成一个 hook，主题不应该自己调 `getSiteCapabilities()`。

## 5. 表情回应：为什么必须有 `ReactionGlyph`

反应 id 是混合形态：

- 内置 unicode（`heart`、`+1`、`distorted_face`）；
- 站内上传的图片表情（`tieba_087`、`bili_057`、`lark_*`）。

`getReactionEmoji(id)` 对后者返回**图片 URL**，所以任何 `<span>{getReactionEmoji(id)}</span>` 都会把 URL 当文本打出来。`ReactionGlyph` 负责选 `<img>` 还是 `<span>`，主题里所有反应展示都应走它。

解析顺序也重要：自定义表情优先于内置映射表。否则站点上传的 `tieba_087` 会被内置的同名 fallback（`😋`）遮蔽，显示成错的表情。

### 反应图片不要声明 `display`

反应胶囊是 flex 容器，而 **flex/grid 的每个子项都会被块化**（CSS Display §2.7）：声明 `inline-block` 的计算值就是 `block`。用 CDP 的 `CSS.getComputedStyleForNode` 加克隆元素对照实测：

| 场景 | 默认 | 声明 `display: inline-block` |
| --- | --- | --- |
| 普通块流 | `inline` | `inline-block` |
| flex 容器内 | `block` | `block` |

所以那条 `display` 声明是**惰性的**，只会增加与正文图片规则冲突的风险。真正需要的是「固定尺寸且不收缩」：

```css
.<prefix>-reaction-img {
  flex: 0 0 auto;
  width: 15px;
  height: 15px;
  max-width: none;
  max-height: none;
  vertical-align: middle;
}
```

如果看到 `getComputedStyle().display === 'block'` 就误判成样式冲突，会浪费大量时间在层叠优先级上——而实际原因在布局规范里。诊断工具：

```bash
node scripts/inspect-display.mjs ".ld-apple-reaction-img"
# verdict 会直接给出「块化（blockification）」结论
```

## 6. 设置：schema 驱动

`LdSettings` 有 17 个字段，但旧脚手架只读 3 个，其余是死代码；apple-ui 则手写了 396 行面板，两边模型还会各自漂移。

`shared/settings/schema.ts` 把每个字段描述一次：`key` / `label` / `kind` / `group` / 范围 / 选项。`SettingsPanel` 遍历它生成控件，因此：

- 新增字段 = 改 `LdSettings` + 加一条 schema 记录，面板自动出现；
- `applySettingChange()` 统一做类型收敛与范围钳制，不需要在各处写 `Number()`；
- 主题只提供样式，不提供表单结构。

| 控件 `kind` | 渲染 |
| --- | --- |
| `boolean` | `role="switch"` + `aria-checked` |
| `select` | 原生 `<select>` |
| `number` | `<input type=number>` + 单位，写入时钳制到 `min`/`max` |
| `categories` | 版块多选 chip，`aria-pressed` |

状态由 `useSettings()` 持有唯一副本。旧模板在 `setState` 的 updater 里调 `saveSettings`，同一 tick 两个组件各自 patch 会丢写；现在写入只有一条路径。

`shared/ui/ui.css` 提供面板的默认外观，主题在自己的 CSS 里覆盖即可（`main.tsx` 先注入 `ui.css` 再注入 `theme.css`，级联顺序就是覆盖顺序）。

## 7. 交互契约：`shared/hooks/`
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
| `useTopicReader` | 长话题分页、楼层跳转、取末尾 | 话题只加载一页，`scrollTop=scrollHeight` 到不了末尾；楼层号与 `stream` 里的 post id 不是一回事 |

## 8. 长话题分页：`useTopicReader`

一个 6000 楼的话题只返回一页 20 楼 + `post_stream.stream`（全部楼层的 **post id** 列表）。这带来两个在真机上才会撞到的坑：

| 坑 | 表现 | 正确做法 |
| --- | --- | --- |
| 滚动到「底部」 | `scrollTop = scrollHeight` 只到已加载页的末尾 | 先 `loadTail()` 取末尾那一页，再滚过去 |
| 楼层号 ≠ 下标 | `posts_count=373` 但 `highest_post_number=381`（有删帖） | 用楼层号定位，`stream` 里的 id 只用于分页 |
| 跳转目标不存在 | 目标楼层不在已加载窗口内，`querySelector` 返回 null | 先按楼层取那一页（`/t/{id}/{n}.json`），合并后再滚 |

`useTopicReader()` 把这三点（以及稀疏楼层区间拆分、按需展开跳楼间隔、尾部幽灵楼层去重与限流暂停）封在同一个 hook 里，apple-ui 的 `TopicSheet` + `JumpBar` + `PostGapDivider` + `ReaderTail` 与脚手架模板的 `TopicReader` 共享同一套实现。

验收靠真实输入，不用合成事件——Preact 的事件委托与 React 不同，`dispatchEvent('submit')` 不会走 `onSubmit`：

```bash
npm run probe:reader -- --theme=apple-ui
```

9 项断言覆盖：注入 → 导航条 → 进度 → 首页 → 到底部 → 真的到末尾 → 楼层跳转 → 高亮环 → 滚动续载。

## 9. 请求层：一条链路解决四件事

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

## 10. 缓存与内存

`services/cache.ts` 是带字节预算的 LRU + TTL：

- 默认 64 条 / 6 MB / 45s；低内存模式降为 20 条 / 2 MB / 20s。
- 单条超过预算 45% 直接拒收，避免一个超大 topic 把整个缓存挤空。
- `cachedFetch(key, ttl, loader)` 用 `withDedupe` 合并并发 miss，防止首屏多个组件同时打同一个接口。
- 领域层按前缀失效：`feed:`、`topic:<id>:`、`user:<name>:`，写操作只失效相关前缀，不整库清空。

`services/storage.ts` 解决的是另一个内存问题：`GM_getValue` 是同步 IPC。它把设置、已读表、历史、草稿放在内存权威副本里，写入合并为 500ms 一批，并在 `pagehide` / 页面隐藏时强制 flush。打开话题不再同步解析整张已读表。

## 11. 预绘与挂载

`bootstrap/prepaint.ts` 在 `document-start` 同步执行：

1. 读取设置；关闭主题或处于登录/注册/管理/偏好设置等排除页时直接退出。
2. 给 `<html>` 加 `prepaint / active` 类和背景色，隐藏原生 Discourse 直到主题挂载。
3. 2.2s failsafe：如果页面确实是 Discourse，只移除 `prepaint`，保留 `active`，避免慢网下原生 UI 与主题 UI 同时出现；只有非 Discourse 页面才彻底回退。
4. 挂载失败时移除宿主节点并回退原生界面。
5. 注册油猴菜单与存储 flush。

## 12. 样式分层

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
- **所有类名必须带 `classPrefix` 前缀**，这是硬性失败项（不是警告）：两个主题同时安装时，`ld-btn` / `ld-chat-shell` 这种裸 `ld-` 类会互相命中。检查覆盖 CSS 选择器与 TSX 字符串字面量。
- 例外只有共享约定：`ld-shared`（模块路径）、`ld-main-scroll`（`themeScrollElement()` 的默认回退）、`ld-low-memory`（SDK 写在 `<html>` 上）、`ld-safe-*`。
- 不在组件里写死颜色；令牌之外的新颜色必须先进 `tokens.css`。
- 分组行、聊天消息加 `content-visibility: auto; contain-intrinsic-size`。
- 低内存模式 `html.ld-low-memory` 下移除 `backdrop-filter`、大阴影与动画。
- 尊重 `prefers-reduced-motion`、`prefers-reduced-transparency`、`prefers-contrast: more`。

### 前缀迁移

历史主题可能把类名写成裸 `ld-*`。迁移工具按 `theme.json` 的 `classPrefix` 重命名，并保留共享 token：

```bash
node scripts/migrate-class-prefix.mjs --theme=apple-ui --dry-run   # 预览
node scripts/migrate-class-prefix.mjs --theme=apple-ui             # 执行
```

它按**长度降序**替换并对边界做锚定，因此 `ld-btn` 不会吞掉 `ld-btn-primary`，`--ld-btn`（CSS 变量）与 `#ld-apple-root`（已带前缀）也不会被二次改写。Apple UI 用它迁移了 217 个类名、1153 处引用。

## 13. 构建

`build/theme-vite.ts` 从 `theme.json` 读取 name/version/description/author/license/homepage/support/download/update/match/exclude/icon/connect/grant，主题的 `vite.config.ts` 只有三行。这样版本号只有一处，不会出现 package.json、theme.json、vite.config.ts 三处漂移。

`scripts/build-all.mjs` 自动发现 `themes/*/theme.json`，逐个执行 `tsc --noEmit` + `vite build`，最后按 `theme.json.build.budget` 检查 raw/gzip 体积。新增主题不需要改任何根脚本。

## 14. 验收脚本

CI 覆盖静态规则与脚手架契约，浏览器脚本覆盖行为，两者分开以免 CI 依赖登录态。

### 14.1 结论语义

每个浏览器脚本都输出一份 JSON 报告并以退出码表态，可直接作为门禁。四种状态严格区分，`blocked` **不算通过**：

| 状态 | 含义 | 退出码 |
| --- | --- | --- |
| `pass` | 真实测到并且达标 | 0 |
| `fail` | 主题有问题 | 1 |
| `blocked` | 环境无法回答（429、Cloudflare 挑战、未登录、浮层没打开），无从判定 | 1 |
| `skip` | 该主题没有实现这个能力，没有可验证对象 | 0 |

聚合器 `npm run verify:browser` 按 `inject → smoke → a11y` 顺序执行（便宜的先失败），解析子进程 JSON 而不是只看退出码，最后给一张表和失败项清单。

### 14.2 四类缺陷与对应的防线

这套脚本重写前有三个"全绿但没测到东西"的漏洞，每一个都对应一条现在写进代码的规则：

| 曾经的问题 | 为什么会发生 | 现在的规则 |
| --- | --- | --- |
| `dev-a11y` 对比度永远返回 `[]` 却退出 0 | 六个硬编码 `.ld-*` 选择器在主题迁移到 `.<prefix>-*` 后全部 0 命中 | 对比度样本从页面**发现**而非列举；`samples.length === 0` 判 `fail` |
| `dev-smoke` 在已登录浏览器里报 `loggedIn:false` | 登录判定写死 `.ld-user-pill`，实际类名是 `.ld-apple-user-pill`，于是账号菜单与整个聊天面板被"正常跳过" | 登录态问 `/session/current.json`，再断言顶栏确实反映了会话（`session:reflected`） |
| 三个脚本都没有退出码 | 只打印 JSON，没人读就等于没有结论 | recorder 的 `fail()` 直接置 `process.exitCode = 1` |

### 14.3 语义锚点 `data-ld-part`

浏览器脚本与类名解耦的唯一方式是语义锚点：主题在关键节点上标 `data-ld-part="…"`，脚本按「锚点 → `.<classPrefix>-…` → 无」的顺序解析。改类名不会让验收失效，缺锚点则会被静态契约直接拦下。

必需锚点（缺失即 `npm run check` 失败）：`topic-row`、`topbar`、`sheet-panel`、`sheet-scroll`。
推荐锚点（缺失只告警）：`article-title`、`reply-dock`、`dialog-card`、`sheet-header`、`sheet-layer`。
可选能力（不实现则检查判 `skip`）：`chat-panel`、`chat-item`、`spotlight-input`、`account-menu`、`category-menu`。

### 14.4 环境闸门

后台标签页会把 `requestAnimationFrame` 节流到约 1fps，且不派发焦点事件——这曾让 `dev-a11y` 在一个焦点陷阱完全正常的浮层上报出 25 次 Tab 逃逸。现在每个脚本都会：

1. `page.bringToFront()` 前台化，并记录 `document.hasFocus()`；
2. `emulateMedia({ reducedMotion: 'reduce' })` + 对已注册动画 `finish()`，只量稳定几何；
3. 等待真正的**内容行**（骨架行也带 `-row` 后缀，早期版本把骨架当成了内容）；
4. 对 `429` 做有界退避重试，重试仍失败则判 `blocked` 而不是 `fail`；
5. 过滤瞬时网络错误（`Failed to load resource … 429`），只把主题自身的报错计入 `console:clean`；
6. **重载页面后再注入**：`useKeyboardCascade` 在 `document` 上挂一个 keydown 监听，重复注入会让监听器累积，一次 ⌘K 触发偶数次开关，表现为"快捷键失灵"。

### 14.5 命令一览

| 命令 | 作用 | 是否需要浏览器 |
| --- | --- | --- |
| `npm run check` | 架构契约：shared 不引用/不硬编码主题、清单唯一、目录名=id、入口顺序、单文件 ≤1000 行、CSS 括号平衡、选择器必须锚定、模板占位符合法、**必需 `data-ld-part` 齐全** | 否（CI 必跑） |
| `npm run check:harness` | 验收脚本自检：失败会非 0 退出、blocked 不算通过、空测量判失败、`null`/`NaN` 判失败、锚点解析顺序、契约能拦住丢锚点的主题 | 否（CI 必跑） |
| `npm run check:scaffold` | 真跑一遍 `theme:create` → 类型检查 → 构建 → 契约检查 → 产物 banner 断言，然后清理 | 否（CI 必跑） |
| `npm run typecheck` / `npm run build` | 类型与产物，含体积预算 | 否（CI 必跑） |
| `npm run verify:browser -- --theme=<id>` | 聚合 inject + smoke + a11y，输出表格与失败清单，失败非 0 退出 | 是（本地） |
| `npm run probe` | 用真实登录态验证 SDK 依赖的 11 个接口契约（session / site / feed / topic / 分页 / CSRF） | 是（本地） |
| `npm run probe:deep` | reactions 配置来源、tags、search、chat、bookmarks、自定义表情可解析性 | 是（本地） |
| `npm run probe:reader -- --theme=apple-ui` | 真实键盘/点击驱动阅读浮层：到底部、楼层跳转、滚动续载（9 项断言） | 是（本地） |
| `node scripts/inspect-display.mjs "<选择器>"` | 用 CDP CSS 域回答「为什么计算值不是声明值」，含块化判定 | 是（本地） |
| `node scripts/migrate-class-prefix.mjs --theme=<id> --dry-run` | 把裸 `ld-*` 类名迁移到 `<classPrefix>-*`，保留共享 token 与 CSS 变量 | 否 |
| `npm run dev:inject -- --theme=<id>` | 挂载与几何体检：产物求值、根节点/滚动容器契约、原生壳层让位、行几何、控制台、截图 | 是（本地） |
| `npm run dev:smoke -- --theme=<id>` | 真实交互：开话题、版块菜单、设置、⌘K 搜索（含真实输入）、聊天、深色、手机宽度 | 是（本地） |
| `npm run dev:a11y -- --theme=<id>` | 全量文本对比度（明暗双模）、焦点进入/陷阱/归还、dialog 可访问名、键盘可达性、图标按钮命名 | 是（本地） |

`--strict-optional` 可把"主题未实现的可选能力"从 `skip` 升级为 `fail`；`--allow-blocked` 让聚合器在环境受限时仍返回 0（CI 自托管场景用）。


## 15. 性能与多维体验约定

- **首屏零等待水合**：`readPreloadedCategories()` 与 `peekFeedCache()` 同步消费 `#data-preloaded` 里的 `site`、`currentUser` 与 `topic_list`，首次挂载零骨架闪屏并省去首屏网络往返。
- **SWR 切流 + 滚动记忆**：`services/cache.ts` 提供 `cacheGetStale()` 宽限期，切换频道/版块时命中陈旧缓存立即出图并后台静默刷新，同时按路由记忆滚动位置。
- **意图预取**：`hooks/useTopicPrefetch` 统一处理 hover/focus 防抖（150ms）与 `pointerdown` 立即预取，直击目标 `last_read_post_number` 楼层缓存，并自动尊重省内存与省流量模式。
- **长列表与长话题零卡顿**：列表行与帖子块启用 `content-visibility: auto` + `contain-intrinsic-size`；`enhanceDiscourseProse` 按正文容器增量标记 `O(1)` 跳过已处理楼层；阅读浮层滚动活跃楼层定位采用缓存节点上的 `O(log N)` 二分查找，避免每帧全量读取布局。
- **GPU 合成动效**：浮层/弹层转场仅动画 `transform` 与 `opacity`，杜绝每帧触发布局重排的 `width` 过渡；支持 `silky` / `snappy` / `reduced` 三档动效曲线。
- **生态子站与自定义跳转**：`shared/sites/catalog.ts` + `shared/ui/SiteLauncher.tsx` 收录 LINUX DO 全部官方子系统、元宇宙、站内扩展与社交入口，并自动合并官方侧栏新增链接，支持在面板内完成增删改、置顶排序、显隐与安全 URL 校验。
- **多维体验契约**：`shared/theme/dimensions.ts` + `shared/ui/dimensions.css` 纯 CSS 级联驱动 `density` / `layoutMode` / `readerMode` / `motionProfile` / `accentPreset` / `fontScale` 六大维度，所有强调色在明暗双模下均通过 WCAG AA 对比度校验。
- 轮询统一走 `hooks/usePolling`：页面隐藏时暂停、上一次未完成不叠加、失败指数退避到上限。
- 高频组件用 `memo` + 布尔化 props（如 `isRead` / `isSelected` / `grouped`），避免 `Set` / 数组引用变化导致整列表重渲染。

## 16. 可访问性基线

Apple UI 主题把这些约定固化在代码里，新主题应继承同样的标准：

- 正文/次要文本对比度 ≥ 4.5:1。软色底上的强调色文字用 `--ld-accent-ink`，不要用 `--ld-accent`（后者在白底上达标，在自身 11% 底色上只有约 4.0:1）。
- 列表行是 `role="link"` + `tabIndex=0`，Enter/Space 可打开，`:focus-visible` 有 2px 强调色内描边。
- 每个弹层挂 `useFocusTrap`，`role="dialog"` + `aria-modal="true"` + 可访问名。
- 纯图标按钮必须有 `aria-label` 或 `title`。
- 移动端使用 `env(safe-area-inset-*)` 与 `100dvh`，避免刘海/Home 指示条遮挡底部输入框。
