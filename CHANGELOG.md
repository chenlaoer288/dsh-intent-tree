# 更新日志 (Changelog)

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范与 [语义化版本 (SemVer)](https://semver.org/lang/zh-CN/)。

---

## [0.3.1] - 2026-12-15

> GitHub Release: [v0.3.1](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.3.1)

### 适配与修复 (Compatibility & Fixed)
- **全面适配 DeepSeek Harness `0.3.0-rc.2`（向下兼容 `0.2.0-rc.2` ~ `0.3.x`）**：
  - **标准化 HTTP 路由鉴权（`webServer.register` `auth` + `ctx.connection.admit`）**：
    - 适配 DSH `0.3.0` 将 `webServer.register` 默认鉴权收紧为 `required` 且用 `ctx.connection.admit()` 取代 `requestRejection()` 的破坏性变更；
    - 新增 `createRouteAuthPolicy` 动态策略选择器与新版 `createGuard`：常规路由及 `POST /popout` 始终强制走 DSH 宿主认证（`required` + `PeerScope` / `connection.admit`），而携带本插件签发 `popToken` 的本机跨屏独立浮窗请求（`/standalone`、`/bridge/*`、`/tree` 等）以 `anonymous` 放行并仍受 DSH Host/Origin 校验与本机回环校验保护，彻底修复 DSH `0.3.0` 下跨屏浮窗返回 `401 Unauthorized` 的问题。
  - **四级会话读取降级链新增 `ctx.sessionData`（`@deepseek-ai/dsh-session-data`）**：支持 `ctx.sessionQuery` → `ctx.sessions`（兼容 `snapshotEvents()` 与新版 `readonlyView()`）→ `ctx.sessionData.open()` → `ctx.sessionPersistence.open()`。
  - **React 19 与 DSH `0.3.0` 标准 Slot Props 适配**：通过全量 React 19.3 运行时检查（零废弃 API）；接入 `GlobalStandardProps` 中的 `props.useTheme` 实时响应主题切换、接入 `props.sessionId` 与 `props.inputActions` 作为活跃会话识别与 Quote 引用注入的一级通道（优先于 `conversation.input.for(actx)` / `shell()`）。
  - **声明官方兼容性字段 `engines.dsh`**：在 `package.json` 新增 `"engines": { "dsh": ">=0.2.0-rc.2 <0.4.0-0" }`，同步更新 `dshTarget: "0.3.0-rc.2"`、`dshTargets` 与安装脚本的 Profile 版本自动探测逻辑，在 DSH `0.3.0-rc.2` 插件管理页原生通过兼容性校验，无需手动豁免。

---

## [0.3.0] - 2026-12-07

> GitHub Release: [v0.3.0](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.3.0)

### 新增 (Added)
- **🙈 屏幕悬浮胶囊支持隐藏（`浮标: 显 / 隐`）**：
  - 鉴于输入框右侧已有常驻的 `🌳 树` 快捷入口，新增 `hidePill` 持久化偏好，支持在 **3 个位置**一键隐藏/恢复收起后的桌面悬浮胶囊（`.dit-pill`）：
    1. 点击悬浮胶囊右侧内联 `×` 按钮直接隐藏；
    2. 在悬浮窗顶部栏点击 `浮标: 显 / 隐` 切换；
    3. 右键点击输入框旁的 `🌳 树` 按钮快速切换。
  - 隐藏浮标后，点击输入框 `🌳 树` 或快捷键 `Alt+Shift+T`（macOS `⌥⇧T`）仍可随时展开/收起进程树，画面零遮挡。
- **⇅ 进程树方向切换（横向 `→` / 竖向 `↓`）与手机/平板小屏适配**：
  - 新增竖向布局引擎（`computeWorkflowLayout(..., "vertical")`）：主线与压缩关卡沿左侧主干列**自上而下**推进，支线列向右平行展开、零碰撞排布；顶栏（`⇄ 横向 / ⇅ 竖向`）与画布右下角均支持一键切换并自动聚焦最新轮、持久化记忆。
  - 在窄屏 / 手机 / 平板视口（`< 768px`）首次打开时自动默认启用竖向布局；
  - 竖向模式下滚轮自然上下滚动（`Shift + 滚轮` 横向平移），并全面新增**单指触控拖拽平移**与**双指捏合锚定缩放**（`touch-action: none`）；
  - 新增 `@media (max-width: 768px)` 小屏响应式布局：点击节点后详情抽屉自动变为底部弹层（Bottom Sheet），方便手机/平板单手阅读与一键引用释放。

---

## [0.2.1] - 2026-12-02

> GitHub Release: [v0.2.1](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.2.1)

### 修复 (Fixed)
- **彻底修复从悬浮窗直接一键全屏时的画面模糊问题**：
  - 全屏状态上提至 `SessionTreeOverlayHost`（`.dit-shell.dit-fullscreen-active`），改为对 `document.documentElement` 发起原生全屏，避免 Chromium / Electron 将携带 `backdrop-filter: blur(14px)`、`opacity < 1` 与固定像素尺寸的悬浮层直接推进 `:fullscreen` top-layer 导致的 GPU 合成模糊，且全屏期间 Toast 提示不再被遮挡；
  - 全屏时强制剥离所有 `backdrop-filter` / `filter` / `box-shadow` / `border-radius` / 透明滑块与拖拽句柄，按 `Esc`、点击「退出全屏」或「收起」均可无残留恢复原悬浮窗尺寸与透明度；
  - 默认画布缩放由 `92%` 调整为 `100%`（并在 `100%` 时省略 `scale(1)`），所有平移坐标 `pan.x / pan.y` 自动取整像素并在全屏切换后自动重对齐，彻底消除次像素字体发虚。
- **修复跨屏独立浮窗内点击「引用释放」时的隐藏 `ReferenceError`**：修正 `releaseToCurrentSession` 中 `summary` 变量名笔误为 `summaryLabel`，确保跨屏浮窗通过 SSE 桥接实时回填到 DSH 主窗口输入框不再静默回退剪贴板。
- **优化 `unknown route: POST /popout` 报错诊断提示**：当仅刷新前端页面而尚未重启 DeepSeek Harness 导致 Node 后端仍运行旧版本路由时，弹出明确的重启指引替代生硬的 404 路由报错。

---

## [0.2.0] - 2026-12-02

> GitHub Release: [v0.2.0](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.2.0)

### 新增 (Added)
- **🪟 跨屏独立浮窗（Screen-Wide Floating Pop-Out Window）**：突破 DSH 窗口边界，可在整个电脑屏幕或多显示器之间自由拖拽浮动。
  - **Web 端（Chrome / Edge 116+）**：优先调用原生 **Document Picture-in-Picture API**，生成系统级始终置顶浮窗；Firefox / Safari 自动回退到独立浏览器弹窗。
  - **Desktop 桌面端（Windows / macOS / Linux）**：新增跨平台启动器 `lib/popout.js`，由插件后端签发仅限本机 `127.0.0.1` 生效的限时独立令牌（不暴露 DSH 主 Cookie），自动探测本机 Edge / Edge Dev / Chrome / Brave 以无工具栏 `--app` 独立窗口弹出，并记住上次窗口位置与尺寸。
  - **Windows 原生窗口置顶（`📌 置顶 / 📌 已置顶`）**：跨屏浮窗打开后默认置顶在所有应用上方（Win32 `HWND_TOPMOST`），支持顶栏一键切换置顶状态。
  - **双向 `< 5ms` 实时桥接（SSE）**：新增 `/dsh-intent-tree/bridge/stream`、`/bridge/release`、`/bridge/state` 接口。在跨屏浮窗点击「引用释放 / 引用块召回 / 写入输入框」可实时回填至 DSH 主窗口当前输入框，且主窗口切换会话时跨屏浮窗自动实时跟随并同步左侧栏真实标题。
  - **零依赖独立运行内核**：新增 `lib/mini-react.js`（支持完整 Hooks、SVG 命名空间与不丢焦点的原地 DOM 增量更新），100% 离线复用同一套 `client.js` 界面。
- **⛶ 一键全屏（One-Click Fullscreen）**：在悬浮窗、原生「原意树」标签页与跨屏独立浮窗三处顶栏均新增 `⛶ 全屏 / 🗗 退出全屏` 按钮，调用元素级 Fullscreen API 仅将原意进程树铺满整个显示器（按 `Esc` 或再次点击即还原，受限时自动回退全视口布局）。
- **独立浅色主题变量兜底**：在独立窗口浅色模式下补齐 `--dsw-alias-*` 亮色变量默认值，明暗主题均清晰可读。

### 修复 (Fixed)
- 修复跨 profile 切换时，若已保存的提炼模型未在当前 profile 注册导致模型下拉框显示空白的问题（自动保留可读兜底选项）。

---

## [0.1.1] - 2026-12-02

> GitHub Release: [v0.1.1](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.1.1)

### 新增 (Added)
- **🎛️ 原生推理强度选择器（`reasoningEffort`）**：通过 `ctx.llm.resolveModelInfo()` 自动探测每个模型在 DSH 中支持的推理强度档位（如 `off / low / high / max`），支持在顶栏为旁路提炼/审计独立设置推理强度，完全隔离于 DSH 主会话与系统原生子代理；切换模型时自动校验兼容性，避免触发 `UNSUPPORTED_REASONING_EFFORT`。
- **📊 统一审查报告中心（4 标签页）**：顶栏新增 `📊 报告` 弹窗，集成：
  - **📋 项目总览**：主线目标、7 项核心 KPI、支线主题分布与全会话待解决问题总清单（支持逐条一键释放）；
  - **⚡ 压缩审查**：全压缩点保真度进度条、全局被压缩遗漏原意汇总（高危置顶，支持一键批量召回）与原意偏差警告；
  - **✨ 提炼明细**：已提炼 / 待提炼轮次统计与模型/推理强度记录；
  - **🚨 报错日志**：持久化保存最近 50 条报错至 `$DSH_HOME/data/dsh-intent-tree/errors.json`（含时间、会话、阶段、模型、推理强度、`finishReason`、报错文案与可展开的模型原始返回片段），支持一键复制排错详情与清空；
  - 右上角支持一键 **`复制 Markdown 报告`**。
- **⚡ 双层热缓存 & 0ms 秒开**：
  - 服务端新增 LRU 内存热缓存、并发请求去重与基于 `session/event` / `seq` / 持久化版本号的自动失效（冷读取约 `900ms` → 命中热缓存约 `3ms`）；
  - 前端新增持久化内存缓存、收起胶囊后台预热以及按会话记忆缩放比例、平移坐标与抽屉状态，收起再打开 0ms 秒开不再闪白屏。

### 优化 (Changed)
- **五层 JSON 容错自愈 + 自动重试**：将旁路 `maxTokens` 上调至 `8192`（批次提炼）与 `6144`（压缩审计），新增非法换行/尾逗号清洗、截断 JSON 自动闭合修复以及遇到截断/解析失败时自动重试一次（最高 `12288` tokens）；多压缩点审计时单点失败不中断其余压缩点。
- **全链路报错必记 & 更长提醒**：错误 Toast 停留时长延长至 14 秒并自带 `查看报错日志` 与 `✕` 按钮；服务端 HTTP 500、异步分析失败及前端捕获的任意错误均 100% 同步写入并持久化到报错日志，前端请求超时放宽至 60 秒。
- **文案清晰化**：顶栏文案调整为 `提炼模型：自动优选`、`提炼摘要 / 增量提炼`、`自动提炼`，悬停提示明确说明完全独立、不影响主会话与系统子代理。

### 修复 (Fixed)
- **清单视图布局错乱并撑宽下方会话栏**：将裸类名 `.main` / `.side` 隔离重命名为 `.dit-branch-main` / `.dit-branch-side`，彻底消除与 DSH 全局 `.main` 样式的冲突，并强制 `min-width: 0; max-width: 100%; overflow-x: hidden`。
- **原生「原意树」标签页与悬浮窗同时触发**：新增挂载互斥机制，进入对话顶部原生「原意树」标签页时自动收起并隐藏悬浮胶囊与悬浮窗，切回对话/轨迹后自动恢复。

---

## [0.1.0] - 2026-12-02

> GitHub Release: [v0.1.0](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.1.0)

### 新增 (Added)
- **🌳 主线 / 支线自动结构化进程树**：只读解析 DSH `dsh-session` 不可变事件流，提供本地零 Token TF-IDF 主题质心 + 意图规则毫秒级预解析，以及基于 `ctx.llm.stream()` 的独立旁路深度提炼（断点续析、不污染主会话）。
- **⚡ 上下文压缩点关卡 & 原意保真度审计**：在主干对应位置嵌入 `⚡ 压缩 #N` 节点，展示覆盖轮次、回收 Token 与压缩摘要原文，并支持旁路深度比对揪出被遗漏的用户原意与原意偏差。
- **🪟 可调透明悬浮窗 + 原生「原意树」标签页**：支持 `1/4 屏 / 上半屏 / 悬浮窗 / 大画布` 四种形态、顶栏任意拖拽移动、可拖动收起胶囊、`30% ~ 100%` 透明度调节、`22% ~ 150%` 视口/指针锚点缩放，以及输入框右侧 `🌳 树` 入口与快捷键（`Alt+Shift+T` / macOS `⌥⇧T`）。
- **📎 单选 / 多选 / 跨会话一键引用释放**：支持真实读取 DSH 左侧栏会话标题，跨会话切换历史窗口并将节点概括以 DSH 原生 Quote 引用块或草稿直接注入当前活跃输入框。
- **💻 全平台与多版本兼容**：支持 Windows / macOS / Linux、Web 与 Electron Desktop（自动避让顶部标题栏与红绿灯）、浅色/深色主题自动跟随、DSH `0.2.0` ~ `0.2.2-rc.x` 三级会话读取兜底、零第三方依赖跨平台安装/卸载脚本与三平台 GitHub Actions CI。

[0.2.0]: https://github.com/chenlaoer288/dsh-intent-tree/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/chenlaoer288/dsh-intent-tree/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.1.0
