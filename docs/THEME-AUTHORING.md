# 新增主题指南

本仓库的主题是“一个目录 + 一份 theme.json”。构建、类型检查、CI 和发布都会自动发现它，不需要改根脚本或 shared。

## 1. 生成骨架

```bash
npm run theme:create -- aurora "Aurora Glass"
npm run dev:theme -- aurora
```

生成的结构：

```text
themes/aurora/
├─ theme.json          # 唯一的主题清单
├─ vite.config.ts      # 固定三行，不要复制构建逻辑
├─ tsconfig.json       # 指向 ../../shared
└─ src/
   ├─ main.tsx         # 配置 runtime、注入样式、启动 bootstrap
   ├─ App.tsx          # 你的界面
   ├─ vite-env.d.ts
   └─ styles/theme.css
```

`npm run theme:list` 可以看到当前所有主题；`npm run build -- --theme=aurora` 只构建一个主题。

## 2. `theme.json` 字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 主题唯一 id，小写 kebab-case；同时决定构建路径 |
| `name` | 是 | 油猴脚本名（建议 `linuxdo-<id>`，全局唯一） |
| `displayName` | 是 | 界面显示名 |
| `version` | 是 | 唯一版本源；油猴 `@version` 由此生成 |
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

- `classPrefix` 必须全局唯一，CSS 用它做根命名空间。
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

## 4. 调 shared API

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

- `fetchCurrentSession()` / `fetchSiteCapabilities()` / `fetchCategories()`
- `fetchTopicFeed(kind, opts)` / `fetchTopicDetail(id, opts)`
- `apiCreateTopic` / `apiCreatePost` / `apiToggleLike` / `apiToggleBookmark` / `apiUploadImage`
- `requestJson` / `requestMutation`（需要自定义接口时）
- `cacheGet` / `cacheSet` / `invalidateCache`（需要自定义缓存时）
- `usePolling`（轮询必须用它，不要直接 `setInterval`）

所有写操作都会自动处理 CSRF 与 403 重试；不要在主题里再写一套 fetch。

## 5. 样式约定

- 所有选择器以 `.<classPrefix>-` 开头，例如 `.ld-aurora-main`。
- 不要给 `body` / `#main` 写全局样式；主题只拥有自己的 `#<mountId>` 子树。
- 需要覆盖原生页面时，用 `html.<classPrefix>-active` 作为根条件。
- 长列表行加 `content-visibility: auto; contain-intrinsic-size: auto 64px;`。
- 低内存模式：`html.ld-low-memory` 下移除 `backdrop-filter`、大阴影与动画。
- 尊重 `prefers-reduced-motion`，不要用无限循环装饰动画。

## 6. 权限与跨域

`userscript.connect` 只声明真正需要的域名。站内请求走 `fetch`（同源 cookie）；`credit.linux.do` / `connect.linux.do` 走 `requestText(url, { transport: 'gm' })`，需要 `GM_xmlhttpRequest` 授权。新增跨域域名时同时更新 `connect`，否则油猴会拦截。

## 7. 构建与发布

```bash
npm run typecheck -- --theme=aurora
npm run build -- --theme=aurora
```

产物在 `themes/aurora/dist/linuxdo-aurora.user.js`。构建脚本会检查 `theme.json.build.budget`，超预算直接失败。

发布时提交产物，并确保 `userscript.rawBase` 指向仓库 raw 根地址；`downloadURL` / `updateURL` 会自动拼成：

```text
<rawBase>/themes/<id>/<dist>
```

## 8. 提交前检查清单

- [ ] `npm run typecheck` 与 `npm run build` 全绿，体积在预算内。
- [ ] `theme.json` 的 `id`、`name`、`classPrefix`、`mountId`、`storagePrefix` 全局唯一。
- [ ] 代码里没有硬编码 `linux.do` / `ld-apple` / 其它主题的挂载点。
- [ ] `shared/` 没有 import 任何 `themes/` 文件。
- [ ] 登录、注册、管理、偏好设置、Cloudflare 验证页不会被接管。
- [ ] 移动端宽度、深色模式、低内存模式各验证一次。
- [ ] 首次加载无原生 UI 与主题 UI 同时出现；断网/接口失败能回退或给出错误提示。
- [ ] 新增的轮询使用 `usePolling`，组件卸载后没有定时器/监听器残留。
