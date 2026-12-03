# Linuxdo-theme

面向 **[LINUX DO](https://linux.do/)**（Discourse 3.5+ 社区）的开源多主题油猴脚本合集仓库。  
底层采用 `shared/` 共享 Discourse JSON API SDK + Preact 10 + TypeScript + Vite 架构，每个主题独立打包为单文件 `.user.js` Userscript，零 FOUC 预绘接管、保留官方原生 Logo、完整兼容 Discourse 表情回应、书签、阅读时长同步（TL3 统计）与原生图床上传。

---

## 已收录主题

| 主题 | 风格定位 | 一键安装（油猴） | 详细文档 |
| --- | --- | --- | --- |
| **LINUX DO Apple UI** | macOS / iPadOS Liquid Glass · Ceramic Light & Obsidian Dark · 右侧悬浮阅读纸张 | [GitHub Raw 直装](https://raw.githubusercontent.com/youbilin/linuxdo-theme/main/themes/apple-ui/dist/linuxdo-apple-ui.user.js) · [jsDelivr 镜像](https://cdn.jsdelivr.net/gh/youbilin/linuxdo-theme@main/themes/apple-ui/dist/linuxdo-apple-ui.user.js) | [查看文档](themes/apple-ui/README.md) |
| **LINUX DO Paper Reader** | Editorial 暖纸张阅读风 · 左侧导航/双栏分屏 · 轻量化极速壳层 | [GitHub Raw 直装](https://raw.githubusercontent.com/youbilin/linuxdo-theme/main/themes/paper-reader/dist/linuxdo-paper-reader.user.js) · [jsDelivr 镜像](https://cdn.jsdelivr.net/gh/youbilin/linuxdo-theme@main/themes/paper-reader/dist/linuxdo-paper-reader.user.js) | [查看文档](themes/paper-reader/README.md) |

---

## 效果预览

<details>
<summary>点击展开查看 <strong>LINUX DO Apple UI</strong> 实机界面预览（浅色 / 深色 / 阅读浮层 / 版块菜单 / 全局 Spotlight）</summary>

### Ceramic Light 首页信息流
![Ceramic Light Feed](docs/screenshots/apple-ui/01-feed-light.png)

### iPadOS 悬浮阅读浮层（Discourse 表情回应 & 底部原生回复框）
![Topic Sheet Light](docs/screenshots/apple-ui/02-topic-sheet-light.png)

### 全站 54 版块与子分类 Mega Menu
![Category Mega Menu](docs/screenshots/apple-ui/03-category-mega-menu.png)

### 热门话题（支持今日 / 本周 / 本月 / 本季 / 年度 / 全部）
![Top Weekly](docs/screenshots/apple-ui/04-top-weekly.png)

### ⌘K 全局 Spotlight 搜索（本地模糊 + 实时 `/search.json`）
![Spotlight Search](docs/screenshots/apple-ui/05-spotlight.png)

### 社区专属生态：Connect 信任等级进度（Apple Fitness 风格）
![Connect Trust Level](docs/screenshots/apple-ui/10-connect-level.png)

### 发帖 Discourse 标签实时联想与同义词解析
![Composer Tags](docs/screenshots/apple-ui/09-composer-tags.png)

### Obsidian Dark 深色信息流与阅读浮层
![Obsidian Dark Feed](docs/screenshots/apple-ui/07-feed-dark.png)
![Obsidian Dark Topic Sheet](docs/screenshots/apple-ui/08-topic-sheet-dark.png)

</details>

---

## 核心特性（专为 LINUX DO / Discourse 原生构建）

- **Zero-FOUC 预绘保护**：`@run-at document-start` 同步接管背景色与画布，杜绝原版页面闪屏；遇到 `/login`、`/signup`、`/auth/*`、`/admin`、`/my/preferences` 与 Cloudflare 验证页自动退让，绝不干扰鉴权流程。
- **Apple Messages 风格实时聊天（原生 Chat API）**：内置双栏悬浮聊天面板，支持私聊会话（DM）、公开频道浏览与一键加入、实时轮询新消息、图片粘贴上传、消息引用回复、表情回应与本人消息撤回；在任意用户个人主页可直接点击「聊天」一键开启实时私聊，无需跳回原生 `/chat`。
- **完整 Discourse JSON 能力**：
  - 实时接入 `/session/current.json`、`/site.json`、`/latest.json`、`/top.json`、`/new.json`、`/unread.json`、`/c/{slug}/{id}.json`、`/tag/{slug}.json` 与 `/u/{username}/bookmarks.json`。
  - 原生支持 `discourse-reactions` 表情回应切换（动态同步站点启用表情、独立主赞按钮与 CSRF 自动刷新重试）、`discourse-boosts` 快捷短回复与气泡撤回、`post_stream.stream[]` 分页加载与 `#楼层` 直达、主帖与楼层书签、原帖编辑（`PUT /posts/{id}.json`）。
  - 支持自动上报 `/topics/timings` 阅读进度与阅读时长，保持官方已读计数与 **TL3 活跃等级统计**准确同步。
  - 底部弹性回复框与新建话题/私信弹窗支持 **Discourse 实时标签联想** 与 `Ctrl+V` 剪贴板直传图片至 LINUX DO 原生图床（`POST /uploads.json`）。
- **LINUX DO 生态深度集成**：
  - **LDC 积分钱包 & 转账（`credit.linux.do`）**：直连展示当前余额、在途积分、今日剩余额度、Leaderboard 点数与排名、累计/近 7 日收入与支出统计趋势，并支持自动校验收款人 UID 的 LDC 快捷转账（也可从任意用户主页一键发起转账）。
  - **社区等级升级进度（`connect.linux.do`）**：点击顶栏 `TL` 徽章即可弹出 Apple Fitness 风格环形进度与进度条，实时查看访问天数、浏览话题/帖子、回复与获赞、合规红线等升级指标。
- **高性能与隐私安全**：并发请求池上限 4、字节预算 LRU TTL 缓存、请求去重、`content-visibility: auto` 长列表渲染、重型弹层按需条件挂载，以及一键开启的省内存模式。
- **键盘与无障碍**：`/` 或 `⌘K` 搜索、`J/K` 选行、`Enter` 打开、`R` 刷新、`T` 切换明暗、`[` `]` 上下篇、`W` 切换宽幅、`Esc` 逐层关闭；每个浮层具备焦点陷阱与关闭后焦点归位，正文与辅助文字对比度均 ≥ 4.5:1。
- **随时一键还原**：按 `Alt+Shift+O` 或通过油猴插件菜单 / 账号浮层随时切回原版 Discourse 界面。

---

## 快速开发与构建

```bash
# 安装依赖
npm install

# 查看仓库里有哪些主题
npm run theme:list

# 架构契约检查（shared 不引用/不硬编码主题 / 清单唯一 / 目录名=id / 单文件 ≤1000 行 / CSS 选择器锚定）
npm run check

# 脚手架自检（真跑一遍 theme:create → typecheck → build → check，然后清理）
npm run check:scaffold

# 验收脚本自检（证明断言会失败、blocked 不会被算成通过、空测量判为失败）
npm run check:harness

# 类型检查 / 构建全部主题（自动发现 themes/*/theme.json）
npm run typecheck
npm run build

# 一次跑完契约 + 验收自检 + 脚手架 + 类型 + 构建
npm run verify

# 只处理某个主题
npm run typecheck -- --theme=apple-ui
npm run build -- --theme=apple-ui
npm run dev:theme -- apple-ui
```

### 实机验收（可选，需要已登录的调试浏览器）

先按下面的命令起一个带调试端口的 Chrome 并登录 LINUX DO：

```bash
"C:\Program Files\Google\Chrome\Application\chrome.exe" \
  --user-data-dir="D:\Desktop\project\Linuxdo-theme\.playwright-cli\profile" \
  --remote-debugging-port=9222 "https://linux.do/login"
```

一条命令跑完三层验收并给出结论（失败即非 0 退出，可直接当门禁用）：

```bash
npm run verify:browser -- --theme=apple-ui
```

```text
[verify:browser] apple-ui v1.4.0
  检查                    结果        通过      耗时
  挂载与几何                 ✓ pass    15      3.9s
  交互与响应式                ✓ pass    27      19.1s
  对比度与焦点                ✓ pass    17      9.6s

[verify:browser] 通过 — 59 项检查通过，0 个脚本失败，0 个被阻塞
```

也可以单独跑其中一层：

```bash
npm run dev:inject -- --theme=apple-ui            # 挂载、几何、原生壳层让位、控制台错误、截图
npm run dev:smoke  -- --theme=apple-ui            # 真实点击：话题/版块/设置/搜索/聊天/深色/手机宽度
npm run dev:a11y   -- --theme=apple-ui            # 全量文本对比度、焦点陷阱、Tab 逃逸、dialog 可访问名
```

验收结论分四种状态，语义严格区分：

| 状态 | 含义 | 退出码 |
| --- | --- | --- |
| `pass` | 真实测到并且达标 | 0 |
| `fail` | 主题有问题 | 1 |
| `blocked` | 环境无法回答（429 限流、Cloudflare 挑战、未登录），**不算通过** | 1 |
| `skip` | 该主题没有实现这个能力（如脚手架不带搜索浮层），无从验证 | 0 |

三个脚本都通过 `data-ld-part` 语义锚点 + 主题自身 `classPrefix` 定位节点，改类名不会让验收失效；连接的是你手动启动的 Chrome，脚本只 attach 不 close，登录态不会被打断。产物只探测
`typeof GM_*`，无油猴时回落到 localStorage + fetch，因此能在真实登录态下调用真实接口。

> 验收脚本自身也有自检：`npm run check:harness` 会证明「断言失败会让退出码非 0」「blocked 不会被算成通过」「空测量判为失败」，避免再出现"报告全绿但什么都没测到"。

构建产物输出至 `themes/<id>/dist/*.user.js`（Apple UI 为 `themes/apple-ui/dist/linuxdo-apple-ui.user.js`），可直接拖拽至 Tampermonkey / Violentmonkey 安装测试。构建脚本会按 `theme.json.build.budget` 检查 raw / gzip 体积，超预算直接失败。

### 新增一个主题

```bash
npm run theme:create -- aurora "Aurora Glass"
npm run theme:create -- aurora "Aurora Glass" --prefix=ld-aurora --verify  # 自定义前缀并自动校验构建
npm run theme:create -- aurora "Aurora Glass" --dry-run                     # 仅预演不落盘
npm run dev:theme -- aurora
```

脚手架会先在内存中完成全部渲染与校验（id 格式、保留名、前缀/挂载点冲突、占位符残留、`theme.json` 合法性），任何失败都不会写入磁盘；生成的可运行论坛壳层开箱包含真实列表、设置驱动过滤、深链与浏览器前进/后退、长话题楼层跳转、正文代码复制折叠、焦点陷阱、CSS HMR 热替换以及 `SettingsPanel`。主题会被构建、类型检查与 CI 自动发现，不需要改根脚本。详见 [主题开发指南](docs/THEME-AUTHORING.md)。

---

## 仓库结构

```text
Linuxdo-theme/
├─ shared/                    # 多主题共享 SDK
│  ├─ theme/runtime.ts        # 主题隔离配置（前缀 / 挂载点 / 存储 / 站点）
│  ├─ theme/dom.ts            # 根节点与滚动容器解析（data-ld-* 契约）
│  ├─ bootstrap/              # Zero-FOUC 预绘、菜单、挂载与回退
│  ├─ router/                 # URL 解析 / 生成、userscript match / exclude
│  ├─ services/               # HTTP 并发池 + CSRF、字节预算缓存、Domain API、批量存储
│  ├─ hooks/                  # 交互契约：feed 控制器、主题模式、快捷键、焦点陷阱、
│  │                          #   toast、未读、轮询、文档标题
│  ├─ types/
│  └─ utils/
├─ themes/
│  └─ apple-ui/               # LINUX DO Apple UI 主题源码与构建产物
│     ├─ src/
│     │  ├─ App.tsx           # 状态编排
│     │  ├─ components/       # 顶栏/列表/阅读浮层/聊天/生态/设置…
│     │  │  ├─ chat/          # 聊天子域（消息行、频道列表）
│     │  │  └─ topic/         # 阅读子域（表头、帖内搜索）
│     │  └─ styles/           # shell.css 入口 + 分层样式
│     ├─ dist/linuxdo-apple-ui.user.js
│     ├─ theme.json           # 版本 / 运行时 / 油猴元数据唯一来源
│     └─ README.md
├─ miniapps/
│  └─ skin-lab/               # Discourse 小程序：皮肤打样台（换肤 / 调参 / 导出 CSS）
│     ├─ src/                 # 舞台、皮肤卡、滑杆、token、对比度、三种导出
│     ├─ public/data/         # 包内皮肤清单（构建进 ZIP 的 assets）
│     ├─ scripts/             # SDK pack 打包 + 解包测试页
│     └─ test/                # mock SDK harness 与 playwright 探针
├─ build/theme-vite.ts        # 从 theme.json 生成 vite-plugin-monkey 配置
├─ scripts/                   # 主题发现、构建、类型检查、脚手架、架构检查、
│                             #   脚手架自检、浏览器验收
├─ templates/theme/           # 新主题模板（含可运行的论坛壳层）
├─ docs/
│  ├─ ARCHITECTURE.md         # 分层、hook 契约、请求链路、缓存、预绘、验收
│  ├─ THEME-AUTHORING.md      # 新增主题完整指南
│  └─ screenshots/            # 各主题实机截图
└─ .github/workflows/ci.yml   # 架构契约 + 脚手架自检 + typecheck + build + 产物上传
```

架构细节见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

欢迎提交 PR 贡献更多风格的 LINUX DO 主题（直接复用 `shared/` SDK 即可快速创建新主题）！

## License

[MIT](LICENSE)
