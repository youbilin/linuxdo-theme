# 新增主题指南

本仓库的主题是“一个目录 + 一份 theme.json”。构建、类型检查、CI 与发布都会自动发现它，不需要改根脚本或 shared。

## 1. 生成骨架

```bash
npm run theme:create -- aurora "Aurora Glass"
npm run theme:create -- paper "Warm Paper" --preset=editorial --layout=sidebar --density=spacious --verify
npm run theme:create -- term "Hacker Term" --preset=terminal --layout=split --accent=emerald --features=all
npm run theme:create -- --list-presets                    # 查看全部多维预设、布局、密度与功能模块
npm run theme:create -- aurora "Aurora Glass" --dry-run   # 仅校验并预览文件，不落盘
npm run dev:theme -- aurora                               # 也支持 --theme=aurora 与 --port 5174
```

脚手架会在内存中完成全部渲染与校验，任何一项不通过都不会落盘（失败也不会残留半成品目录）：

- id 只能是小写字母、数字和单个连字符，且以字母开头（并拒绝 `shared`/`template` 等保留名）；
- `id` / `classPrefix` / `mountId` / `storagePrefix` / `uploadClientId` / 油猴脚本名不能与现有主题或 SDK 保留前缀冲突；
- 显示名称不超过 48 字符且不含换行 / 双引号 / 反斜杠；
- 替换后不能残留任何 `{{占位符}}`，且生成的 `theme.json` 必须合法并指向真实 `entry`。

多维脚手架参数：

| 参数 | 可选值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `--preset` | `glass` \| `minimal` \| `editorial` \| `terminal` | `glass` | 视觉风格预设（明暗双模均通过 WCAG AA 对比度校验） |
| `--layout` | `topbar` \| `sidebar` \| `split` | `topbar` | 布局骨架（顶栏 / 左侧导轨 / 宽屏双栏工作台） |
| `--reader` | `sheet` \| `centered` \| `split` | 随 layout | 话题阅读形态（右侧浮层 / 居中聚焦 / 并排分屏） |
| `--density` | `compact` \| `comfortable` \| `spacious` | `comfortable` | 列表信息密度 |
| `--motion` | `silky` \| `snappy` \| `reduced` | `silky` | 动效流畅档位 |
| `--accent` | `theme` \| `ocean` \| `emerald` \| `violet` \| `amber` \| `rose` | `theme` | 强调色系 |
| `--features` | `sites,search,reactions,composer,stickers,ecosystem` \| `all` \| `minimal` | `sites,search,reactions,composer` | 按需启用的功能模块 |

其它常用参数：`--prefix=<ld-xxx>`（自定义类名前缀）、`--author=<name>`、`--description=<text>`、`--dry-run`、`--verify`、`--list-presets`、`--help`。

生成的结构（**已经是可运行的论坛壳层**，不是静态占位页）：

```text
themes/aurora/
├─ theme.json          # 唯一的主题清单（含多维 defaults / features / 构建体积预算）
├─ vite.config.ts      # 固定三行，不要复制构建逻辑
├─ tsconfig.json       # 指向 ../../shared
└─ src/
   ├─ main.tsx         # 配置 runtime + 注入样式 + CSS HMR 热替换 + 启动 bootstrap
   ├─ App.tsx          # 状态编排：首屏预载水合 / SWR 切换 / 滚动记忆 / 多维布局 / 子站导航 / ⌘K 搜索 / 设置
   ├─ vite-env.d.ts
   ├─ components/
   │  ├─ ShellHeader.tsx     # 品牌 + feed 切换 + 热门周期 + ⌘K 搜索 + 生态子站入口 + TL 徽章 + 未读
   │  ├─ TopicList.tsx       # memo 行 + pointerdown/hover 预取 + IntersectionObserver 无限滚动
   │  ├─ TopicReader.tsx     # 多形态阅读（sheet/centered/split）+ 增量正文增强 + 楼层跳转 + 反应条 + 快捷回复
   │  ├─ ReactionBar.tsx     # 反应条（站点实况配置 + 主赞常驻 + 防重复提交 + 自定义表情）
   │  ├─ ReactionGlyph.tsx   # 单表情渲染（unicode / 上传图片二选一）
   │  └─ Toast.tsx
   └─ styles/theme.css       # 只含 .<classPrefix>- 命名空间（明暗双模 AA 对比度 + GPU 合成转场）
```

脚手架生成的 `App.tsx` 开箱接好首屏 `#data-preloaded` 零延迟水合、SWR 切流、滚动位置记忆、`useTopicPrefetch`、`SiteLauncher`（内置全部 LINUX DO 官方子站与自定义跳转管理）、`QuickSearch`（⌘K / `/` 搜索与子站直达）、运行时多维体验切换与 `SettingsPanel`。

本地开发体验（`npm run dev:theme -- aurora`）：

- `build/theme-vite.ts` 默认开启 `server.fs.allow: [repoRoot]` 与 `vite-plugin-monkey` 的 `server.mountGmApi: true`，在 HMR 模式下也能正常使用 `@ld-shared/*` 和 `GM_*` API；
- `main.tsx` 内置 `import.meta.hot.accept`，修改 `src/styles/theme.css` 时会热替换页面样式，无需刷新论坛页面（生产构建自动 tree-shake 为 0 字节）。

`main.tsx` 只剩配置与挂载，样式注入交给 `injectThemeStyles()`：

```ts
bootstrapLinuxDoTheme({
  loadSettings, saveSettings, flushStorage,
  mountApp: (host) => {
    injectThemeStyles(joinCss(uiCss, themeCss));   // shared UI 默认 → 主题覆盖
    render(<App />, host);
  },
});
```

`npm run theme:list` 可以看到当前所有主题与产物状态；`npm run build -- --theme=aurora`（或 `npm run build -- aurora`）只构建一个主题；
`npm run check:scaffold` 会用临时主题把「`--dry-run` → 非法输入拒绝 → 生成 → 类型检查 → 构建 → 契约 → 油猴头 → 运行时接线 → 产物内容」
整条链路跑一遍（11 项断言）。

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
import { injectThemeStyles, joinCss } from '@ld-shared/theme/styles';
import uiCss from '@ld-shared/ui/ui.css?inline';
import themeCss from './styles/theme.css?inline';

bootstrapLinuxDoTheme({
  loadSettings,
  saveSettings,
  flushStorage,
  mountApp: (host) => {
    injectThemeStyles(joinCss(uiCss, themeCss));
    render(<App />, host);
  },
});
```

`bootstrap` 负责预绘、排除页、Cloudflare 验证页、油猴菜单、失败回退和持久化 flush。不要在 `main.tsx` 里自己判断 `location.pathname` 或复制一份排除列表。

**不要再自己写 `injectStyles()`。** apple-ui 与脚手架曾经各有一份几乎相同的实现，还已经漂移（一个拼 `tokens + shell`，一个只有单文件）。`injectThemeStyles()` 负责标记节点、`GM_addStyle` 优先、`<style>` 兜底，并且重复调用不会翻倍注入。

漏掉 `configureStorageNamespace` 会拿到中性空命名空间（`ld_theme`），既不会读到别的主题的已读记录，也不会静默复用；`npm run check` 会直接把这种入口判为失败。

`GM_*` 全局声明集中在 `shared/types/gm.d.ts`，主题不需要再 `declare function GM_addStyle`。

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

### 4.1 语义锚点 `data-ld-part`

验收脚本不认类名，只认 `data-ld-part`。它让你以后随便改类名，`dev:inject` / `dev:smoke` / `dev:a11y` 都不会失效：

```tsx
<div class={`${prefix}-row`} role="link" data-ld-part="topic-row">…</div>
<div class={`${prefix}-sheet-panel`} role="dialog" data-ld-part="sheet-panel">…</div>
```

**必需**（缺一个 `npm run check` 就失败）：`topic-row`、`topbar`、`sheet-panel`、`sheet-scroll`。
**推荐**（缺失只告警，相关检查会被跳过）：`article-title`、`reply-dock`、`sheet-header`、`sheet-layer`、`dialog-card`（导入 `@ld-shared/ui/SettingsPanel` 时自动满足）。
**可选能力**（不实现则对应检查判 `skip`）：`post-block`、`jump-bar`、`jump-progress`、`chat-panel`、`chat-item`、`spotlight-trigger`、`spotlight-input`、`account-button`、`account-menu`、`category-menu`、`category-item`、`settings-trigger`、`settings-group`。

模板 `templates/theme` 已经带好必需锚点，`npm run theme:create` 生成的新主题天生可验收。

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
| `useSiteCapabilities` | 站点反应集 / boost 配置 / 当前会话（含 preloaded 首屏） |

## 6. 设置

`LdSettings` 有 17 个字段。旧脚手架只读了 3 个，其余全成死代码，而且没有设置界面。现在设置是数据驱动的：

```tsx
import { useSettings } from '@ld-shared/hooks/useSettings';
import { SettingsPanel } from '@ld-shared/ui/SettingsPanel';

const { settings, update, reset } = useSettings();

{settingsOpen && (
  <SettingsPanel
    settings={settings}
    categories={categories}
    onChange={update}
    onReset={reset}
    onClose={() => setSettingsOpen(false)}
    onDisable={disableTheme}
  />
)}
```

- **单一权威**：`useSettings()` 持有唯一副本，写入走 `saveSettings` 的批量 flush。旧模板在 `setState` 的 updater 里调用 `saveSettings`，同一 tick 两个组件各自 patch 会丢写。
- **`shared/settings/schema.ts` 是唯一清单**：分组、标签、控件类型、范围都在那里声明。新增一个设置字段只需改 `LdSettings` + 加一条 schema 记录，面板自动出现对应控件。
- **五种控件**：`boolean`（开关）、`select`（下拉）、`number`（带范围钳制）、`categories`（版块多选 chip）。

### 6.1 自定义表情与贴纸栏

脚手架内置了可复用的表情与贴纸栏架构（`@ld-shared/ui/EmojiBar` + `@ld-shared/stickers/registry`），支持四类来源：
1. **仓库内置表情包**（`assets/stickers/<id>/`）：在 `theme.json` 的 `runtime.stickerPacks` 中声明 `["lulu18"]` 即可启用；生产走 jsDelivr + GitHub Raw 双重回退，不内联 base64，不占脚本包体积；本地 `npm run dev` 由 Vite 中间件直出 `/__ld_stickers/*`。
2. **用户自定义表情组**：点击面板右上角 `+ 自定义`，可直接批量上传本地图片/GIF 或粘贴图片链接，数据按 `storagePrefix` 持久化。
3. **站点原生自定义表情**：自动读取 `#data-preloaded` 的 `customEmoji`（如 `b站` / `飞书` / `贴吧` / `小红书`），点击插入 `:shortcode:`。
4. **常用 Unicode 与最近使用**。

导入新表情包到仓库：

```bash
npm run stickers:import -- --src="D:\path\to\pack" --id=my-pack --name="我的表情"
npm run stickers:sync
```
- `applySettingChange()` 按 `kind` 做类型收敛与边界钳制，不要在各处手写 `Number()` / `Math.min`。

要让一个设置真正生效，组件里必须读它。脚手架已接：`pinnedCategoryIds`（顶栏固定版块）、`showTopBarTrustLevel`（TL 徽章）、`hidePinnedTopics` / `hideClosedTopics` / `hideReadTopics` / `mutedCategoryIds`（列表过滤）、`lowMemoryMode`、`pollUnreadSeconds`。

## 7. 长话题阅读与楼层跳转

一个话题**不会一次性加载全部回复**。Discourse 只返回一页（通常 20 楼）+ 一个 `post_stream.stream`（全部楼层对应的 **post id**）。这带来两个必须处理的坑：

1. **`scrollTop = scrollHeight` 到不了话题末尾**，只到「当前已加载页」的末尾。
2. **楼层号 ≠ 数组下标**。`highest_post_number` 是最后一楼的楼层号，可能大于 `posts_count`（有删帖/小动作时），而 `stream` 里存的是 id 不是楼层。

`useTopicReader()` 把这两个坑封在里面：

```tsx
const reader = useTopicReader({ topicId, onError: pushToast });

reader.posts          // 已加载的帖子（按楼层排序）
reader.unloadedCount  // 还差多少楼
reader.atEnd          // 是否真的到底
reader.loadMore()     // 追加下一页
reader.jumpToFloor(n) // 跳到第 n 楼（不在窗口内会自动取那一页）
reader.loadTail()     // 取话题末尾，返回实际落到的楼层号
```

**「到底部」必须走 `loadTail()`**，不能只改 `scrollTop`：

```tsx
const floor = await reader.loadTail();   // 先取末尾那一页
scrollToFloor(floor);                    // 再滚过去
```

脚手架模板的 `TopicReader` 已经内置：常驻导航条（进度 + 楼层输入 + 到底部）、滚到底自动续载、跳转目标高亮环。

验收脚本用真实键盘与点击驱动，不用合成事件：

```bash
npm run probe:reader -- --theme=apple-ui
npm run probe:reader -- --theme=apple-ui --floor=250
```

9 项断言：注入 → 导航条存在 → 进度显示 → 首页加载 → 到底部 → 真的到末尾 → 楼层跳转 → 目标高亮 → 滚动自动续载。

## 8. 表情回应
反应 id 有两种形态，**不要自己拼渲染逻辑**：

```tsx
import { ReactionBar } from './components/ReactionBar';
import { ReactionGlyph } from './components/ReactionGlyph';

<ReactionBar post={post} onPatch={patchPost} onToast={pushToast} />   // 整行
<ReactionGlyph id="tieba_087" />                                      // 单个
```

- 内置表情是 unicode（`heart`、`+1`）；站内上传的是图片（`tieba_087`、`bili_057`）。
- `getReactionEmoji(id)` 对后者返回 **图片 URL**，直接塞进 `<span>` 会打印 URL —— 用 `ReactionGlyph`。
- 启用集合来自 `useSiteCapabilities().capabilities.enabledReactions`，不要写死数组。
- 自定义表情优先于内置映射表，否则站点上传的 `tieba_087` 会被内置 fallback 遮蔽成错的表情。

## 9. 样式约定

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

## 10. 权限与跨域

`userscript.connect` 只声明真正需要的域名。站内请求走 `fetch`（同源 cookie）；`credit.linux.do` / `connect.linux.do` 走 `requestText(url, { transport: 'gm' })`，需要 `GM_xmlhttpRequest` 授权。新增跨域域名时同时更新 `connect`，否则油猴会拦截。

## 11. 构建与发布

```bash
npm run typecheck -- --theme=aurora
npm run build -- --theme=aurora
```

产物在 `themes/aurora/dist/linuxdo-aurora.user.js`。构建脚本会检查 `theme.json.build.budget`，超预算直接失败。

发布时提交产物，并确保 `userscript.rawBase` 指向仓库 raw 根地址；`downloadURL` / `updateURL` 会自动拼成：

```text
<rawBase>/themes/<id>/<dist>
```

## 12. 提交前检查清单

- [ ] `npm run check` 通过（架构契约 + 清单唯一 + 目录名=id + 单文件行数 + CSS 锚定 + 必需 `data-ld-part`）。
- [ ] `npm run check:harness` 通过（证明验收能真的失败，不是空转）。
- [ ] `npm run check:scaffold` 通过（11 项断言：`--dry-run` → 非法参数拒绝 → 生成 → 类型 → 构建 → 契约 → 油猴头 → 运行时接线 → 产物内容）。
- [ ] `npm run typecheck` 与 `npm run build` 全绿，体积在预算内。
- [ ] `npm run verify:browser -- --theme=<id>` 通过：`fail` 为 0；`blocked` 需确认是限流/未登录而非真问题；`skip` 需确认是该主题本就不具备的能力。
- [ ] 对比度：明暗两套 token 下，承载白字的填充色（徽章、主按钮）单独用 `-fill` token，不要复用墨色 `-accent`——后者在深色模式会变亮。
- [ ] 弹层两种实现都要能验收：常驻挂载（`visibility:hidden`）或条件渲染，`data-ld-part` 必须在节点上。
- [ ] `theme.json` 的 `id`、`name`、`classPrefix`、`mountId`、`storagePrefix` 全局唯一。
- [ ] 代码里没有硬编码 `linux.do`（用 `siteOrigin`）/ `ld-apple` / 其它主题的挂载点。
- [ ] `shared/` 没有 import 任何 `themes/` 文件，也没有出现任何主题的前缀字面量。
- [ ] 所有类名带 `classPrefix` 前缀（`npm run check` 为硬失败）。
- [ ] 根节点带 `data-ld-theme-root`，滚动容器带 `data-ld-scroller`。
- [ ] 没有自己实现 `injectStyles()`，用的是 `injectThemeStyles()`。
- [ ] 新增设置项时改了 `LdSettings` + `shared/settings/schema.ts`，且组件真的读了它。
- [ ] 登录、注册、管理、偏好设置、Cloudflare 验证页不会被接管。
- [ ] 移动端宽度、深色模式、低内存模式各验证一次。
- [ ] 首次加载无原生 UI 与主题 UI 同时出现；断网/接口失败能回退或给出错误提示。
- [ ] 长话题能到最后一楼（`npm run probe:reader` 9/9），滚动到底会自动续载。
- [ ] 新增的轮询使用 `usePolling`，组件卸载后没有定时器/监听器残留。
- [ ] 每个弹层挂了 `useFocusTrap`，纯图标按钮有 `aria-label`。
