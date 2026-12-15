# Linuxdo-theme v2.0 架构设计文档（全 Preact 统一版）

## 1. 设计原则

1. **全主题 Preact 统一**：所有主题（既有 `apple-ui` / `paper-reader`、新增 5 套主题 `lark` / `word` / `excel` / `wecom` / `terminal` 以及 `theme:create` 模板）均采用 Preact 10 + TypeScript + `@ld-shared/*` SDK 实现，共享同一套数据流、缓存、路由与功能引擎。
2. **外观 100% 忠实上游、绝不杂交套壳**：新增 5 套主题严格还原各开源参考项目的视觉 Token、布局结构、SVG 图标与专属交互，各自独立成主题，不做 IM 三合一：
   - `themes/lark` ← `starwingcc/linuxdo-lark-ui`（飞书云文档风格）
   - `themes/word` ← `gbxhq/discourse-word-ui`（Microsoft Word 文档风格）
   - `themes/excel` ← `urzeye/tampermonkey-scripts`（Excel 摸鱼外观，支持腾讯文档 / MS Excel 双皮肤）
   - `themes/wecom` ← `czm15053/linuxdo-idea-ui/im`（纯企业微信 5.x 独立主题，彻底剥离钉钉/飞书）
   - `themes/terminal` ← `czm15053/linuxdo-idea-ui/linuxdo-terminal.user.js`（Claude Code / Codex CLI 终端 TUI）
3. **功能全进脚手架（`shared/features/`）**：借鉴 `urzeye/linuxdo-moyu` 插件注册机制与 `czm15053` 公共交互内核，将 16 项通用增强能力统一沉淀到脚手架，供所有 Preact 主题与扩展原生模式无缝复用。
4. **严格内存与性能治理**：
   - `Scope` 逆序确定性清理（事件、定时器、Observer、样式、DOM 零残留）；
   - 单一 rAF 合流 `MutationObserver` + `WeakSet` 增量处理；
   - 精确签名差量更新（切换单项功能不重挂载其他模块）；
   - 零后台无条件轮询，UI 定时器默认 `pauseWhenHidden: true`；
   - MV3 扩展按需懒加载单主题 chunk，未启用主题零开销。
5. **双产物输出**：
   - 独立油猴脚本：`themes/<id>/dist/linuxdo-<id>.user.js`；
   - MV3 浏览器扩展：`extension/dist/`（原生 + 7 主题自由切换 + 侧栏功能面板）。
