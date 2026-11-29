# 新增主题指南

本仓库的主题是“一个目录 + 一份 theme.json”。构建、类型检查、CI 与发布都会自动发现它，不需要改根脚本或 shared。

## 1. 生成骨架

```bash
npm run theme:create -- aurora "Aurora Glass"
npm run dev:theme -- aurora
```

脚手架会先做四项校验，任何一项不通过都不会落盘：

- id 只能是小写字母、数字和单个连字符，且以字母开头；
- `classPrefix` / `mountId` / `storagePrefix` / 油猴脚本名不能与现有主题冲突；
- 显示名称不超过 48 字符且不含换行 / 双引号；
- 替换后不能残留任何 `{{占位符}}`。

生成的结构（**已经是可运行的论坛壳层**，不是静态占位页）：

```text
themes/aurora/
├─ theme.json          # 唯一的主题清单
├─ vite.config.ts      # 固定三行，不要复制构建逻辑
├─ tsconfig.json       # 指向 ../../shared
└─ src/
   ├─ main.tsx         # 配置 runtime、注入样式、启动 bootstrap
   ├─ App.tsx          # 状态编排：会话 / 路由 / 列表 / 浮层 / 快捷键
   ├─ vite-env.d.ts
   ├─ components/
   │  ├─ ShellHeader.tsx   # 品牌 + feed 切换 + 热门周期 + 未读 + 主题按钮
   │  ├─ TopicList.tsx     # 列表行（键盘可达 + content-visibility）
   │  ├─ TopicReader.tsx   # 话题阅读浮层（cooked 正文 + 焦点陷阱 + Esc 关闭）
   │  └─ Toast.tsx
   └─ styles/theme.css     # 只含 .<classPrefix>- 命名空间
```

脚手架生成的 `App.tsx` 已经接好 `parseCurrentRoute` / `buildFeedRouteUrl` /
`useFeedController` / `useThemeMode` / `useKeyboardCascade` / `useToasts` /
`useUnreadCounts` / `useDocumentChrome`，开箱即可跑真实列表、真实深链与话题阅读。
你的工作应该是换掉标记和样式，而不是重写数据流。

`npm run theme:list` 可以看到当前所有主题；`npm run build -- --theme=aurora` 只构建一个主题；
`npm run check:scaffold` 会用一个临时主题把“生成 → 类型检查 → 构建 → 契约”整条链路跑一遍。

## 2. `theme.json` 字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 主题唯一 id，小写 kebab-case；必须与目录名一致（`npm run check` 强制） |
| `name` | 是 | 油猴脚本名，约定 `linuxdo-<id>`，全局唯一 |
| `displayName` | 是 | 界面显示名 |
| `version` | 是 | 唯一版本源，semver；油猴 `@version` 由此生成 |
| `author` / `license` / `description` | 是 | 油猴元数据 |
| `entry` | 是 | 入口文件，通常是 `src/main.tsx` |
| `dist` | 是 | 产物相对路径，通常 `dist/linuxdo-<id>.user.js` |
| `tags` | 否 | 仓库索引用的标签 |
| `runtime` | 是 | 主题隔离配置，见下表 |
| `userscript` | 是 | namespace / homepage / support / rawBase / origins / connect |
| `build.budget` | 否 | `{ raw, gzip }` 字节预算；缺省 320 KB / 96 KB |

`runtime` 的字段：

```json
{
  "classPrefix": "ld-aurora",
  "mountId": "ld-aurora-host",
  "storagePrefix": "ld_aurora",
  "uploadClientId": "ld-aurora",
  "siteOrigin": "https://linux.do",
  "brand": { "name": "LINUX DO", "logoSmall": "...", "logoFull": "..." },
  "colors": { "light": "#f5f5f7", "dark": "#0e0e10" },
  "menu": { "toggleLabel": "切换 Aurora / 原版界面" }
}
```

- `classPrefix` 必须全局唯一，CSS 与 DOM id 都用它做根命名空间。
- `mountId` 是预绘阶段唯一允许可见的节点 id。
- `storagePrefix` 是 GM 存储命名空间；不要与其它主题共用。
- 站点域名只放在 `siteOrigin`，组件里通过 `siteUrl()` / `topicUrl()` 拼接。

## 3. 入口必须做什么

`src/main.tsx` 的顺序不能乱：

```ts
const runtime = {
  id: manifest.id,
  displayName: manifest.displayName,
  version: manifest.version,
  ...manifest.runtime,
};

configureThemeRuntime(runtime);
configureStorageNamespace(runtime.storagePrefix);
```

然后：

```ts
bootstrapLinuxDoTheme({
  loadSettings,
  saveSettings,
  flushStorage,
  mountApp: (host) => {
    injectStyles();
    render(<App />, host);
  },
});
```

`bootstrap` 负责预绘、排除页、Cloudflare 验证页、油猴菜单、失败回退和持久化 flush。不要在 `main.tsx` 里自己判断 `location.pathname` 或复制一份排除列表。

漏掉 `configureStorageNamespace` 会拿到中性空命名空间（`ld_theme`），既不会读到别的主题的已读记录，也不会静默复用；`npm run check` 会直接把这种入口判为失败。

## 4. DOM 契约

shared 里有两个 hook 需要定位主题的根节点与滚动容器。不要靠类名约定，用属性标记：

```tsx
<div id={`${prefix}-root`} data-ld-theme-root="" data-theme={resolvedTheme}>
  <main data-ld-scroller="">…</main>
</div>
```

- `data-ld-theme-root`：`useDocumentChrome` 往这个节点写 `data-scrolled`。
- `data-ld-scroller`：滚动监听与 `useFocusTrap` 关闭后的焦点兜底目标。

两者都由 `shared/theme/dom.ts` 解析，缺失时 `npm run check` 会给出警告，滚动驱动与焦点归位会退化。

## 5. 调 shared API

```tsx
import { useEffect, useState } from 'preact/hooks';
import { fetchTopicFeed } from '@ld-shared/services/discourse-api';
import type { LdTopicListItem } from '@ld-shared/types/discourse';

export function App() {
  const [topics, setTopics] = useState<LdTopicListItem[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const ctrl = new AbortController();
    fetchTopicFeed('latest', { signal: ctrl.signal })
      .then((page) => setTopics(page.topics))
      .catch((err) => {
        if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : '加载失败');
      });
    return () => ctrl.abort();
  }, []);

  return <main class="ld-aurora-main">{error || topics.map((t) => <h2>{t.title}</h2>)}</main>;
}
```

常用入口：

- `fetchCurrentSession()` / `fetchSiteCapabilities()` / `fetchSiteCategories()`
- `fetchTopicFeed(kind, opts)` / `fetchTopicDetail(id, opts)`
- `apiCreateTopic` / `apiCreateReply` / `apiToggleReaction` / `apiCreateBookmark` / `apiUploadImage`
- `requestJson` / `requestMutation`（需要自定义接口时）
- `cacheGet` / `cacheSet` / `invalidateCache`（需要自定义缓存时）
- `parseCurrentRoute` / `buildFeedRouteUrl` / `buildTopicUrl`（深链与 pushState）
- `usePolling`（轮询必须用它，不要直接 `setInterval`）

共享 hook（**不要在自己主题里重写这些逻辑**）：

| Hook | 用途 |
| --- | --- |
| `useFeedController` | latest/top/category/tag/bookmarks 的统一加载、取消、分页 |
| `useThemeMode` | auto/light/dark + `data-ld-theme` + 低内存模式 |
| `useKeyboardCascade` | 单例键盘监听、分层 Esc、J/K/R/T |
| `useFocusTrap` | 弹层入焦 / Tab 循环 / 关闭归位 |
| `useToasts` | 有界 toast 队列 |
| `useUnreadCounts` / `useChatUnread` | 通知与聊天未读 |
| `useDocumentChrome` | 文档标题与顶栏滚动状态 |

```tsx
import { useFeedController } from '@ld-shared/hooks/useFeedController';
import { useThemeMode } from '@ld-shared/hooks/useThemeMode';

const feed = useFeedController({
  initial: { feedKind: 'latest', activeCategoryId: null, topPeriod: 'daily' },
  categoryMap,
  onError: pushToast,
  resolveUsername: () => userRef.current?.username,
});

// feed.topics / feed.loading / feed.reload() / feed.loadMore()
```

所有写操作都会自动处理 CSRF 与 403 重试；不要在主题里再写一套 fetch。

## 6. 样式约定

- 所有选择器锚定在 `#<mountId>` / `#<classPrefix>-root` / `html.<classPrefix>-active` 之下，例如 `.ld-aurora-main` 要写成 `#ld-aurora-host .ld-aurora-main`。
- 裸 `body` / `html` 选择器会被 `npm run check` 拦下：主题只拥有自己的 `#<mountId>` 子树。
- 长列表行加 `content-visibility: auto; contain-intrinsic-size: auto 64px;`。
- 低内存模式：`html.ld-low-memory` 下移除 `backdrop-filter`、大阴影与动画。
- 尊重 `prefers-reduced-motion` / `prefers-contrast: more`，不要用无限循环装饰动画。

样式规模变大后按 apple-ui 的方式拆：`shell.css` 只做 `@import`，其余文件按
层（tokens / base / controls / 组件域 / responsive）命名。`npm run check`
会校验每个 CSS 文件的括号平衡、选择器锚定，以及单文件不超过 1000 行。

颜色一律先落令牌。软色底上的文字用“墨色”变体而不是主色：`#0071e3` 在白底
上 4.70:1 达标，但在它自己 11% 的底色上只有 4.03:1。apple-ui 的解法是
`--ld-accent`（填充/描边）与 `--ld-accent-ink`（软底文字）分开。

## 7. 权限与跨域

`userscript.connect` 只声明真正需要的域名。站内请求走 `fetch`（同源 cookie）；`credit.linux.do` / `connect.linux.do` 走 `requestText(url, { transport: 'gm' })`，需要 `GM_xmlhttpRequest` 授权。新增跨域域名时同时更新 `connect`，否则油猴会拦截。

## 8. 构建与发布

```bash
npm run typecheck -- --theme=aurora
npm run build -- --theme=aurora
```

产物在 `themes/aurora/dist/linuxdo-aurora.user.js`。构建脚本会检查 `theme.json.build.budget`，超预算直接失败。

发布时提交产物，并确保 `userscript.rawBase` 指向仓库 raw 根地址；`downloadURL` / `updateURL` 会自动拼成：

```text
<rawBase>/themes/<id>/<dist>
```

## 9. 提交前检查清单

- [ ] `npm run check` 通过（架构契约 + 清单唯一 + 目录名=id + 单文件行数 + CSS 锚定）。
- [ ] `npm run check:scaffold` 通过（脚手架仍能生成可跑通的主题）。
- [ ] `npm run typecheck` 与 `npm run build` 全绿，体积在预算内。
- [ ] `npm run dev:smoke -- --theme=<id>` 全部步骤 OK；`npm run dev:a11y -- --theme=<id>` 对比度 ≥ 4.5、无 Tab 逃逸。
- [ ] `theme.json` 的 `id`、`name`、`classPrefix`、`mountId`、`storagePrefix` 全局唯一。
- [ ] 代码里没有硬编码 `linux.do`（用 `siteOrigin`）/ `ld-apple` / 其它主题的挂载点。
- [ ] `shared/` 没有 import 任何 `themes/` 文件，也没有出现任何主题的前缀字面量。
- [ ] 根节点带 `data-ld-theme-root`，滚动容器带 `data-ld-scroller`。
- [ ] 登录、注册、管理、偏好设置、Cloudflare 验证页不会被接管。
- [ ] 移动端宽度、深色模式、低内存模式各验证一次。
- [ ] 首次加载无原生 UI 与主题 UI 同时出现；断网/接口失败能回退或给出错误提示。
- [ ] 新增的轮询使用 `usePolling`，组件卸载后没有定时器/监听器残留。
- [ ] 每个弹层挂了 `useFocusTrap`，纯图标按钮有 `aria-label`。
