# 架构说明

这个仓库不是“一个 Apple UI 脚本 + 一些散落组件”，而是 **一个可承载多个 Discourse 主题的小型 SDK + 主题运行时**。`themes/*` 只负责外观与交互，所有与 LINUX DO / Discourse 打交道的逻辑都在 `shared/`。

## 1. 分层

```text
┌──────────────────────────────────────────────────────────────┐
│ themes/<id>                                                  │
│   theme.json        主题清单：id / 版本 / 运行时隔离参数      │
│   src/main.tsx      配置 runtime + 注入样式 + 挂载            │
│   src/App.tsx       主题自己的界面与交互                      │
│   src/styles/       主题自己的 CSS                            │
└──────────────────────────────┬───────────────────────────────┘
                               │ 只依赖 @ld-shared/*
┌──────────────────────────────▼───────────────────────────────┐
│ shared/                                                      │
│   theme/runtime.ts   主题隔离配置（前缀/挂载点/存储/站点）     │
│   bootstrap/         Zero-FOUC 预绘、菜单、挂载与失败回退      │
│   router/routes.ts   URL 解析、userscript match/exclude        │
│   services/http.ts   并发池 + 超时 + CSRF + 统一错误           │
│   services/cache.ts  字节预算 LRU + TTL + 请求合并             │
│   services/*-api.ts  Discourse / Chat / 生态域 API             │
│   services/storage.ts 内存副本 + 批量持久化                    │
│   hooks/             轮询、未读数等可复用状态                   │
│   utils/             HTML、格式化、异步、Markdown 导出         │
└──────────────────────────────┬───────────────────────────────┘
                               │ 构建期
┌──────────────────────────────▼───────────────────────────────┐
│ build/theme-vite.ts  从 theme.json 生成 vite-plugin-monkey 配置 │
│ scripts/             主题发现、批量构建、类型检查、脚手架       │
└──────────────────────────────────────────────────────────────┘
```

依赖方向是单向的：`themes → shared → 浏览器 / GM API`。`shared` 不允许 import 任何主题代码，否则多主题复用会立刻退化成复制粘贴。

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

`siteUrl(path)` / `topicUrl(id, postNumber?)` 是拼接站内 URL 的唯一入口；不要在组件里写 `https://linux.do`。

## 3. 请求层：一条链路解决四件事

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

## 4. 缓存与内存

`services/cache.ts` 是带字节预算的 LRU + TTL：

- 默认 64 条 / 6 MB / 45s；低内存模式降为 20 条 / 2 MB / 20s。
- 单条超过预算 45% 直接拒收，避免一个超大 topic 把整个缓存挤空。
- `cachedFetch(key, ttl, loader)` 用 `withDedupe` 合并并发 miss，防止首屏多个组件同时打同一个接口。
- 领域层按前缀失效：`feed:`、`topic:<id>:`、`user:<name>:`，写操作只失效相关前缀，不整库清空。

`services/storage.ts` 解决的是另一个内存问题：`GM_getValue` 是同步 IPC。它把设置、已读表、历史、草稿放在内存权威副本里，写入合并为 500ms 一批，并在 `pagehide` / 页面隐藏时强制 flush。打开话题不再同步解析整张已读表。

## 5. 预绘与挂载

`bootstrap/prepaint.ts` 在 `document-start` 同步执行：

1. 读取设置；关闭主题或处于登录/注册/管理/偏好设置等排除页时直接退出。
2. 给 `<html>` 加 `prepaint / active` 类和背景色，隐藏原生 Discourse 直到主题挂载。
3. 2.2s failsafe：如果页面确实是 Discourse，只移除 `prepaint`，保留 `active`，避免慢网下原生 UI 与主题 UI 同时出现；只有非 Discourse 页面才彻底回退。
4. 挂载失败时移除宿主节点并回退原生界面。
5. 注册油猴菜单与存储 flush。

## 6. 构建

`build/theme-vite.ts` 从 `theme.json` 读取 name/version/description/author/license/homepage/support/download/update/match/exclude/icon/connect/grant，主题的 `vite.config.ts` 只有三行。这样版本号只有一处，不会出现 package.json、theme.json、vite.config.ts 三处漂移。

`scripts/build-all.mjs` 自动发现 `themes/*/theme.json`，逐个执行 `tsc --noEmit` + `vite build`，最后按 `theme.json.build.budget` 检查 raw/gzip 体积。新增主题不需要改任何根脚本。

## 7. 性能约定

- 列表行使用 `content-visibility: auto` + `contain-intrinsic-size`；只有视口附近的行参与布局与绘制。
- 聊天消息同样启用 `content-visibility`，低内存模式关闭 `backdrop-filter`。
- 轮询统一走 `hooks/usePolling`：页面隐藏时暂停、上一次未完成不叠加、失败指数退避到上限。
- 高频组件用 `memo` + 布尔化 props（如 `isRead` / `isSelected`），避免 `Set` / 数组引用变化导致整列表重渲染。
- 大文本（帖子 `cooked` 的纯文本摘要）按内容缓存，编辑正文时不重复解析全部楼层。
