# 更新日志 (Changelog)

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范与 [语义化版本 (SemVer)](https://semver.org/lang/zh-CN/)。

---

## [0.6.1] - 2027-01-02

> GitHub Release: [v0.6.1](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.6.1)

### 修复与新增 (Fixed & Added — 严格增量提炼/审计与独立「重审全部压缩」选项)
- **彻底解决重复审计压缩与重复提炼摘要问题（4 处根因修复）**：
  - **压缩审计默认仅处理未审项**：修复原先 `mode: "compactions"` 与后台 `compaction/end` 自动触发每次都会从头重审全部历史压缩点的问题；顶栏按钮拆分为纯增量 `turns-missing`（仅提炼未析轮次）与 `compactions-missing`（仅审计未审压缩点），不再互相捆绑或重复烧 Token。
  - **修复已完成轮次摘要被 `endSeq` 漂移误清空**：当 `assistant/attempt`、`workspace/changes`、`todo/write` 等尾部事件造成已结束轮次的 `endSeq` 变化但对话内容未增加时，自动保留 `source === "llm"` 提炼结果（兼容旧版本缓存指纹），并持久化 `analyzedAssistantCount` / `analyzedPromptCount`。
  - **加固并发写入与缓存回挂**：`writeTreePreservingUserEdits` 同步保护磁盘已有的 LLM 摘要与压缩审计结果；`buildSessionTreeFresh` 与 `/import` 新增 `summarySeq` 兜底映射防止压缩审计丢失；`/tree` `stats` 新增 `auditedCompactions` 与 `unauditedCompactions`。
- **新增「仅增量处理」设置开关（`incrementalOnly`，默认开启）**：
  - 位于 **`⚙️ 设置 → ⚡ 自动化策略`** 顶部（5 国语言全覆盖），开启后顶栏按钮实时显示剩余待处理数（`提炼摘要 (N未析)` / `摘要已全析`、`审计未审压缩 (N)` / `压缩已全审 (M)`），全部完成时点击零消耗并弹出友好提示；关闭后顶栏按钮切换为全量重跑。
- **将「重审全部压缩」与「重炼全部摘要」拆分为单独选项**：
  - 在 **`📊 报告 → ⚡ 压缩审查`** 中将 `⚡ 审计未审压缩 (N)` 与独立的 **`↻ 重审全部压缩 (M)`** 明确分离；
  - 在 **`⚙️ 设置 → ⚡ 自动化策略`** 新增「手动全量重跑（单独选项）」操作区，提供 **`↻ 重审全部压缩`** 与 **`↻ 重炼全部摘要`** 一键触发；
  - 在 **`⚙️ 设置 → 🎨 布局与显示`** 新增可选开关 **`顶栏显示独立「↻ 重审全部压缩」按钮`**（`showReauditAllBtn`，默认关闭，按需常驻顶栏）。
- **测试覆盖**：新增第 14 项全链路单测，覆盖增量跳过、`endSeq` 漂移保留、`turns-missing` / `turns-all` / `compactions-missing` / `compactions-all` 模式、`incrementalOnly` 切换与 5 国语言新增词条校验（`14/14` 通过）。

---

## [0.6.0] - 2026-12-31

> GitHub Release: [v0.6.0](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.6.0)

### 新增 (Added — 统一设置中心、多语言国际化与专有名词词典)
- **⚙️ 四标签统一设置中心（Settings Center）**：
  - 顶栏常驻 **`⚙️ 设置`** 按钮（即便开启精简模式也始终可见），按 `Esc` 优先关闭，所有配置即时生效并原子持久化至 `$DSH_HOME/data/dsh-intent-tree/settings.json`，支持一键 **`↺ 恢复默认`**。
- **🌐 5 国语言 + 跟随系统/DSH 语言自动切换（i18n）**：
  - 支持 **跟随系统 / DSH 自动识别（`auto`）**（优先读取 `@deepseek-ai/dsh-client-locale`，其次 `document.lang` 与浏览器语言），以及手动即时切换 **简体中文（`zh-CN`）**、**繁體中文（`zh-TW`）**、**English（`en`）**、**日本語（`ja`）**、**한국어（`ko`）**，覆盖顶栏、子栏、悬浮胶囊、输入框入口、原生标签页标题、节点卡片、设置面板与词典。
- **📖 内置 13 词条「专有名词解释词典」+ 悬停通俗解释**：
  - 设置中心新增可搜索、按分类筛选的专有名词词典（5 国语言全覆盖），用大白话讲清「原意树、主/支线泳道、独立旁路模型、独立推理强度、压缩保真审计、原意锚点、引用释放、回读握手交接包、锯齿雷达、无损原文、官方任务树融合、跨屏浮窗 SSE 桥接、动态下调上限」是什么、怎么用以及会不会影响主对话。
  - 子栏搜索框右侧新增 **`?`** 快捷入口一键直达词典，并支持开关「界面悬停显示专有名词通俗解释（`showTermTooltips`）」。
- **🎨 12 项细粒度「布局与显示」实时开关**：
  - 支持独立开关：屏幕悬浮胶囊（`showFloatingPill`）、输入框 `🌳 树` 入口（`showInputTrigger`）、顶栏精简模式（`compactToolbar`）、主线与统计子栏（`showSubbar`）、分段进度条与耗时（`showSegmentedProgress`）、DSH 会话模式徽标（`showSessionModeBadge`）、压缩点 `⚡` 关卡（`showCompactionNodes`）、工具裁剪标记（`showPruneMarkers`）、支线泳道（`showSideBranches`，关闭即纯主线专注视图）、卡片快捷引用按钮（`showCardQuickRecall`）、卡片底部元信息（`showNodeMeta`）以及默认视图/方向/浮窗形态/透明度。
- **⚡ 7 项细粒度「自动化策略」开关**：
  - 将原先单一的「自动提炼」拆分为独立的 **每轮结束自动提炼（`autoAnalyzeOnTurnEnd`）** 与 **压缩完成自动审计保真度（`autoAuditOnCompaction`）**，可只开启压缩自动审计以节省 Token；新增自动防抖延迟调节（`1.0s / 1.8s / 3.5s / 5.0s`）、自动跟随活跃会话（`autoFollowActiveSession`）、跨屏浮窗默认置顶（`popoutAlwaysOnTop`）、交接包默认回读握手（`defaultHandoffHandshake`）及窄屏自动竖向（`autoVerticalOnNarrow`）。

---

## [0.5.1] - 2026-12-30

> GitHub Release: [v0.5.1](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.5.1)

### 适配 (Compatibility — DeepSeek Harness `0.4.0-rc.2` & `0.4.1-alpha.1` / Cordis `4.3.1-alpha.1`)
- **跟进 DeepSeek Harness `0.4.0-rc.2` 与 `0.4.1-alpha.1` 运行时与版本清单**：
  - 将 `package.json` `dshTarget` 升级至 `"0.4.1-alpha.1"`，在 `dshTargets` 中补充 `"0.4.1-alpha.1"` 与 `"0.4.0-rc.2"`，`/health` 接口同步返回 `dshTarget: "0.4.1-alpha.1"`；
  - **Cordis `4.3.1-alpha.1` 生命周期与事件安全加固**：全面兼容 Cordis 上游 `FiberError`（`NOT_LIVE` / `DISPOSED`）及 `fiber.isLive` / `fiber.isDisposed` 判定，热重载/卸载期间不再因非活跃 Fiber 注册副作用而抛异常；所有 `session/event` 监听显式返回 `undefined`，兼容 Cordis `4.3.1` `bail/serial` 返回 `false` 即中止的新语义。
- **适配 DSH `0.4.1-alpha.1` 持久化 `max-tokens` 动态下调上限（`2026-12-23-max-tokens-lowered-cap`）**：
  - 解析 `assistant/attempt`、`assistant/message` 与 `turn/end` 中 DSH 下调后的真实输出上限 `reason.maxTokens`，在节点待决事项、子栏「上限截断」徽章及健康雷达中明确提示；
  - 旁路模型 `callSidecarJson` 智能重试同步感知下调后的真实上限，避免重复请求超出窗口余量的 `maxTokens` 导致二次截断。
- **适配 DSH `0.4.1-alpha.1` 新版自动权限审查（Auto-Review）与会话模式**：
  - 为 `AUTO_REVIEW_DENIED`、`AUTO_REVIEW_STOPPED`、`AUTO_REVIEW_USER_REJECTED`、`AUTO_PRESET_UNAVAILABLE`、`LOCAL_SHELL_INVALID_CONFIG`、`workspace/installation-directory` 提供本地化中文报错原因；
  - 自动去重同轮连带中止的 `AUTO_REVIEW_STOPPED` 兄弟调用，避免单次审查拒绝虚高工具报错统计；
  - 自动识别 `agent-preset/selected` 事件并在子栏展示当前 DSH 会话模式（智能体模式 / 聊天模式 / 传统模式 / 极简模式）。

### 优化 (Improved)
- **防误选交互打磨（对齐 DSH `0.4.1-alpha.1`）**：为悬浮胶囊 `.dit-pill`、隐藏按钮 `.dit-pill-hide`、输入框触发按钮 `.dit-input-trigger` 与顶栏补齐 `-webkit-user-select: none`，在聊天正文划词复制时绝不会被连带选中。
- **新增自动化工程基础设施**：新增 `scripts/sync-marketplaces.mjs`、`release-sync-markets.yml`（发版自动同步插件市场 PR）及 CI 异常 `@owner` 自动告警与恢复自动关闭闭环。

---

## [0.5.0] - 2026-12-28

> GitHub Release: [v0.5.0](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.5.0)

### 适配 (Compatibility — DeepSeek Harness `0.4.0-rc.1`)
- **全面适配 DeepSeek Harness `0.4.0-rc.1`（兼容 `0.2.0-rc.2` ~ `0.4.x`，Cordis `4.3.0`，Node `24.22.3` / `>=22`）**：
  - 将 `package.json` 的 `engines.dsh` 升级为 `">=0.2.0-rc.2 <0.5.0-0"`、`dshTarget` 更新为 `"0.4.0-rc.1"`、`peerDependencies.@deepseek-ai/cordis` 放宽为 `">=4.0.0 <5.0.0"`，在 DSH `0.4.0-rc.1` 下原生通过兼容性校验；
  - **可选接入 DSH `0.4.0` 官方辅助模型服务（`ctx.auxiliaryModel`）**：当旁路模型设为「自动优选」时，自动优先复用用户在 DSH `0.4.0` 全局设置的官方辅助模型路由（旧版本 DSH 无此服务时静默降级）。

### 新增 (Added — 参考 DSH 官方任务树 `@deepseek-ai/dsh-timeline` 与社区优秀插件)
- **🌿 融合 DSH 官方「任务树」进度与分段进度条**：
  - 原生解析会话日志中的官方 `timeline_tree` / `timeline_tasks` 工具调用，还原官方任务树标题、加权完成百分比与各子任务状态，并在报告中心「📋 项目总览」及「📦 交接包」中自动同步呈现；
  - 借鉴官方任务树体验，在子工具栏新增**多色分段进度条**（绿=已完成 / 蓝=推进中 / 紫=支线探索 / 橙=已中断 / 红=阻塞报错，悬停显示精确占比）与**会话累计耗时（`⏱`）**。
- **🎯 官方「轨迹」视图一键定位**：接入 DSH `0.4.0` `conversation.view` 标准 `slotProps.inspectCall(callId)`，在节点详情抽屉底栏与无损原文工具轨迹中支持一键 **`🎯 跳至轨迹`**，直达 DSH 官方轨迹面板中对应工具调用。
- **🤝 交接包「回读握手协议」（借鉴 `dsh-plugin-task-forge`）**：在「📦 交接包」新增 **`🤝 回读握手协议`** 开关（默认开启），自动对目标 `G-01`、硬约束 `C-xx`、未决缺口 `Q-xx` 编号，要求接收方新会话 AI 先复述理解、确认缺口并声明 `READY` 后再开工，大幅降低新会话“跑偏乱改”风险。
- **💾 `.intent-tree.json` 快照导出与导入恢复（借鉴官方任务树导出/导入）**：新增 `POST /dsh-intent-tree/import` 接口与报告中心 **`⬇ 导出 JSON` / `⬆ 导入`** 按钮，完整备份并安全合并主线目标、原意锚点、手动编辑节点与压缩保真度审计成果。
- **✏️ 节点原地快捷编辑**：在节点详情抽屉新增 **`✏️ 编辑`** 按钮，支持原地修改节点标题、支线标签与结论备注，保存后标记 `manualEdit: true` 永不被增量提炼覆盖。

### 修复 (Fixed)
- **根治推理模型（如 `deepseek-v4.1-flash` + `reasoningEffort: max`）审计压缩点触发 `max-tokens` 空正文报错**：
  - 高/最高推理强度时自动大幅提升 `maxTokens` 预算（`16384 ~ 32768`），避免思考过程把 JSON 输出配额吃光；
  - 捕获 `reasoning-delta` / `reasoning` 流片段，即使触达上限也在报错日志中明确展示已思考字数与摘要而非空白；
  - `max-tokens` 自动重试时智能**降档推理强度**（而非原样重撞同一堵墙），显著提高审计一次成功率。
- **修复后台多批次提炼期间并发修改丢失的问题**：`IntentTreeAnalyzer` 每批写回磁盘前会合并最新保存的 `tree.pins`、`lockMainline` 与 `manualEdit` 节点，分析过程中随时钉选锚点或手动编辑节点不再被覆盖。
- **修复多项 UI 细节 Bug**：
  - 修复浅色模式下收起悬浮胶囊（`.dit-pill`）未跟随浅色主题变量的问题；
  - 修复清单视图中已钉选锚点行缺少金色高亮边框的问题；
  - 统一 `Esc` 键盘分层关闭顺序（报告弹窗 → 节点编辑 → 详情抽屉 → 全屏），修复一次按 `Esc` 同时关闭弹窗并退出全屏的冲突；
  - 修复无损原文缓存（`rawTurnCacheRef`）在活跃轮次推进后未按 `endSeq` 刷新的问题，以及启发式重分类后 `contextHealth.mainlineRatio` 未同步更新的问题。

---

## [0.4.0] - 2026-12-19

> GitHub Release: [v0.4.0](https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.4.0)

### 适配 (Compatibility — DeepSeek Harness `0.3.0-rc.4`)
- **全面适配 DeepSeek Harness `0.3.0-rc.4`（兼容 `0.2.0-rc.2` ~ `0.3.x`，Node `>=22` / `24.22.3` / `26.13.1`）**：
  - **新增 `0.3.0-rc.4` 会话事件全量解析**：支持 `tool/ptc-dispatch` / `tool/ptc-dispatch-start`（PTC 批量工具调用轨迹）、`session/title`（原生标题事件兜底）、`todo/write`（原生待办进度提取）、`workspace/changes`（工作区文件变更遥测），以及新版结构化工具错误码（`error.code` / `error.name` / `error.message`）与 `turn/end` 中断原因描述；
  - **原生 Quote 摘要标签优化**：对接 DSH `0.3.0-rc.4` `inputActions.insertQuote(text, summary)` 签名，引用块芯片现可直接展示清晰可读标题（如 `T12 地图标注` / `📦 交接包` / `📌 召回缺失锚点`）；
  - **跨平台安装脚本精确探测 Desktop 版本**：`scripts/install.mjs` 新增读取 Desktop `resources/runtime/primary-runtime/runtime.json`（`desktopVersion`），避免 Electron 桌面端升级领先于全局 CLI 时误写旧版本号到 `compatibility.json`。

### 新增 (Added — 参考 Antigravity / Codex / Claude Code / GitHub 优秀实践)
- **📌 原意锚点 & 防遗忘硬约束守护（Pinned Intent Anchors + Compaction Guardrail）**：
  - 任意轮次卡片（树状图/清单）与详情抽屉一键点击 **`📌`** 钉选为原意锚点，亦可在报告中心手动添加全局硬约束（持久化在 `tree.pins`，新增 `POST /dsh-intent-tree/pin` 接口）；
  - 子栏新增 **`📌 锚点`** 专属筛选器与计数徽章；
  - **零成本实时守卫 + 旁路 LLM 深度核查**：每次上下文压缩自动零成本比对全部已钉选锚点并标出 `missingPins`（压缩卡片亮起 `📌 N 锚点疑漏` 告警、支持一键召回）；执行旁路 LLM 压缩保真度审计时自动注入全部锚点作为高危优先核查项。
- **📦 一键跨会话交接包（Structured Session Handoff Pack）**：
  - 顶栏新增 **`📦 交接`** 入口，报告中心升级为 **5 标签页**（新增 **`📦 交接包`**）：一键将当前百轮长会话提炼为可直接喂给新会话的高密度交接提示词（核心主线 + 原意锚点 + 关键里程碑 + 去重未决项 + 压缩高危遗漏原意 + 核心文件索引 + 可选支线摘要）；
  - 支持「含涉及文件 / 含支线 / 精简模式」实时切换、字数与估算 Token 提示、自由编辑微调，以及一键**引用块插入当前/新会话 / 写入输入框 / 复制交接 Prompt**。
- **📈 上下文健康度 & 压缩失真雷达（Context Health & Fidelity Radar）**：
  - 报告中心「📋 项目总览」新增零依赖纯 SVG **上下文水位锯齿与压缩保真度雷达图**：按轮次直观展示输入 Token 增长水位、主/支线与锚点/报错分布，并在对应轮次叠加每次压缩虚线与保真度评分（点击柱条直达对应轮次）；
  - 同步展示累计输入 Token、缓存命中率（Cache Hit %）、压缩回收 Token 总量、工具调用/报错次数与主线专注度；节点卡片底部同步显示单轮 Token/工具数微标。
- **🔍 无损原文按需透视（Lossless Verbatim Turn Peek）**：
  - 新增 `GET /dsh-intent-tree/turn-raw` 按需只读接口（直接命中热缓存 0ms 响应，不膨胀主列表流量）；
  - 节点详情抽屉新增可折叠 **`📜 本轮无损原文`** 面板，随时展开核对**用户逐字原话、本轮 Todo 快照、完整工具调用轨迹（含 PTC）与助手完整回复**，支持一键「引用用户原话」，兼顾高密度摘要与 100% 无损溯源。
- **⌨️ 极速键盘流**：画布打开时支持 `/` 聚焦搜索、`[` / `]` 在当前筛选轮次间单步快速审查、`Esc` 按层级依次关闭报告弹窗 → 详情抽屉 → 全屏。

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
