# LINUX DO Paper Reader

面向 [LINUX DO](https://linux.do/) 的暖纸张极简阅读主题（Editorial Paper 风格），基于仓库 `shared/` 多主题 SDK 构建。

## 核心特点

- **暖纸张阅读美学**：浅色采用暖棉纸画布（`#faf8f5`）与深琥珀强调色，深色采用暖炭黑（`#141312`），明暗双模正文与辅助文字均通过 WCAG AA 对比度校验。
- **三态多维布局**：默认左侧导航栏（信息流 / 社区广场 / 固定版块 / 常用子站），可在设置面板随时一键切换为顶部导航或宽屏双栏分屏阅读工作台。
- **全量社区能力**：开箱包含首屏零等待预载水合、SWR 切流、MessageBus 实时新动态提示、`/apps` 应用广场、`/leaderboard` 排行榜、`/badges` 徽章、`/tags` 标签墙、生态子站与自定义跳转、划词引用回复、噜噜18 官方 CDN 贴纸栏与配置 JSON 导入导出。
- **轻量高性能**：单文件打包仅 ~238 kB（gzip ~71 kB）。

## 构建与验收

```bash
npm run dev:theme -- paper-reader
npm run build -- --theme=paper-reader
npm run verify:browser -- --theme=paper-reader
```
