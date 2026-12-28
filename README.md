<div align="center">

<img src="./docs/banner.svg" alt="dsh-intent-tree banner" width="100%" />

# 🌳 dsh-intent-tree

**DeepSeek Harness 长会话原意进程树 & 上下文压缩保真度审计插件**

*把 100+ 轮长对话自动梳理为主/支线结构化概括树，透视每一次压缩摘要与遗漏原意，支持可拖动调透明悬浮窗与一键引用释放。*

[English](./README.en.md) · [快速安装](#-快速安装) · [功能演示](#-界面预览) · [平台与版本适配](#-平台与版本适配矩阵) · [更新日志](./CHANGELOG.md) · [常见问题](#-使用与发布注意事项)

[![License: MIT](https://img.shields.io/badge/License-MIT-3b6cff.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-10b981.svg)](https://nodejs.org/)
[![DSH](https://img.shields.io/badge/DeepSeek%20Harness-0.2.x%20%7C%200.3.x%20%7C%200.4.x-6366f1.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-f59e0b.svg)](#)

</div>

---

## 为什么需要 `dsh-intent-tree`？

当你用 DeepSeek Harness 连续进行 **50 ~ 200 轮**深度开发或长周期项目协作时，经过多次上下文压缩（`compaction`），往往会出现四个致命痛点：

1. **原意漂移与被曲解**：早期定下的硬性约束经过 3~5 次滚动压缩后被摘要吃掉，模型开始悄悄违背你的初衷。
2. **遗忘每轮任务与未决项**：中途提出的待确认可选项、报错遗留项沉没在几万行日志里，连自己都忘了哪些做完了、哪些还悬着。
3. **压缩黑盒**：只知道发生过压缩，却看不到**每次压缩点在哪一轮、压缩摘要到底摘了什么、漏了哪些原话**。
4. **主线与支线混作一团**：临时查资料、排环境、盘点进度、方案发散和核心代码开发搅在一起，既不好回溯又污染思路。

**`dsh-intent-tree`** 不让你重新爬几百屏聊天记录，也不强迫你回退时间点重聊——它作为**独立旁路插件**，把整场会话提炼成一棵**高密度结构化概括树**：看清每轮「我下发的任务 / 做了什么 / 完成度 / 待解决」，区分主线与支线，标出所有压缩点与遗漏项，并支持**点选节点一键将原意概括释放回当前聊天框**。

---

## ✨ 核心特性

* **🌳 主线 / 支线自动结构树 + 0ms 秒开双层缓存**：
  * **双层引擎**：打开已有 100+ 轮老会话时先以**本地 TF-IDF 主题质心 + 意图识别**毫秒级出图（0 Token）；点击**「提炼摘要 / 增量提炼」**后由独立旁路模型逐批深度提炼，**不占用、不污染主会话上下文**。
  * **双层热缓存**：服务端 LRU 事件驱动热缓存 + 前端内存缓存与胶囊预热，收起再打开或切页 **0ms 秒开**，自动记忆上次的缩放比例、画布位置与选中抽屉。
  * **高相关内容走主线（蓝色实线主干）**，**低相关/资料检索/环境排查/进度审计/方案探讨自动分叉到支线泳道（紫色虚线）**，支持随时锁定项目主线目标或手动调整节点归属。
* **⚡ 压缩点关卡 & 原意保真度审计 + 📌 原意锚点防遗忘守护**：
  * 直接读取 DSH `dsh-session` 不可变事件流中的 `compaction/summary` 事件，在主干对应位置嵌入 **`⚡ 压缩 #N`** 关卡节点。
  * **📌 原意锚点守护（v0.4.0 新增）**：在任意节点卡片点 **`📌`** 或在报告中心手动添加全局硬约束；每次压缩自动零成本检测锚点是否被摘要覆盖（遗漏即亮起 `📌 N 锚点疑漏` 告警并可一键召回），旁路 LLM 深度审计也会将所有锚点作为最高优先级核查清单。
  * 点开即可查看**覆盖轮次区间、回收 Token、摘要模型与完整压缩摘要原文**；点击**「审计压缩」**让旁路模型逐条比对原始用户要求与压缩摘要，标出**保真度评分、遗漏的硬约束、原意偏差警告**，每条遗漏项均可**一键召回释放回当前对话**。
* **📦 一键跨会话交接包（支持回读握手）+ 📈 上下文健康雷达 + 🔍 无损原文透视 + 🌿 官方任务树融合（v0.4.0 / v0.5.0）**：
  * **📦 跨会话交接包（Handoff Pack + 回读握手协议）**：当百轮老会话上下文满载变钝时，顶栏点 **`📦 交接`** 一键生成结构化交接提示词（主线目标 `G-01` + 原意锚点 `C-xx` + 官方任务树进度 + 关键里程碑 + 未决缺口 `Q-xx` + 高危遗漏原意 + 核心文件索引），默认支持**回读握手协议**（要求新会话 AI 先复述确认并声明 `READY` 再开工），一键引用到新会话实现零失真接力。
  * **🌿 融合 DSH 官方任务树 & 分段进度条**：自动解析 DSH `0.4.0` 官方 `@deepseek-ai/dsh-timeline` 的 `timeline_tree` / `timeline_tasks` 工具进度，子栏内置官方同款**多色分段进度条 + 会话累计耗时**，并支持 **`🎯 跳至轨迹`** 一键定位官方轨迹视图、**`✏️ 编辑`** 原地修改节点与 **`.intent-tree.json` 快照导出/导入**。
  * **📈 上下文健康度与压缩锯齿雷达**：报告中心内置纯 SVG 零依赖**上下文水位锯齿图**，直观呈现每轮 Token 增长、缓存命中率、工具报错、主线专注度与每次压缩点保真度趋势（点击柱条直达对应轮次）。
  * **🔍 无损原文按需透视**：节点详情抽屉新增可展开的 **`📜 本轮无损原文`** 面板，0ms 从热缓存提取用户逐字原话、Todo 快照、工具/PTC 轨迹与助手完整回复，支持一键「引用用户原话」与单条工具调用「🎯 轨迹」定位。
* **📊 统一审查报告中心（5 标签页）& 持久化报错日志**：
  * 顶栏点击 **`📊 报告`** 一键打开五标签汇总视图：**项目总览与健康雷达**、**压缩审查报告**（全压缩点保真度进度条、缺失锚点 & 高危遗漏批量召回）、**跨会话交接包**、**提炼进度明细**、以及**持久化报错日志**（`$DSH_HOME/data/dsh-intent-tree/errors.json`），支持一键导出完整 **Markdown 审查报告**。
  * 内置五层 JSON 容错/截断自愈 + 自动重试机制；支持 `/` 聚焦搜索、`[` / `]` 步进切轮与 `Esc` 分层关闭。
* **🎛️ 独立提炼模型 & 原生推理强度调节（完全隔离）**：
  * 自动探测所选旁路模型在 DSH 中支持的原生 **`reasoningEffort` 推理强度档位**，支持为提炼/审计单独选择模型与推理强度，并提供「自动提炼」开关（仅控制新轮结束/压缩完成后是否后台自动补齐摘要）。
  * 所有设置独立保存在插件私有配置中，**绝不修改 DSH 主会话或系统原生子代理的模型与推理配置**。
* **🪟 跨屏独立浮窗 + 一键全屏 + 可隐藏悬浮胶囊 + 竖向小屏适配（自动互斥不重影）**：
  * **跨屏独立浮窗（`↗ 跨屏浮窗`）**：突破 DSH 窗口边界，可在整个电脑屏幕或多显示器上自由拖拽浮动！Web 端优先调用原生 **Document Picture-in-Picture**（系统级始终置顶）；Desktop 桌面端由本机插件安全拉起无地址栏/无标签栏的独立 App 浮窗（Windows 支持 **`📌 窗口置顶`**），并通过本机 SSE 实时桥接实现**跨窗口一键引用块回填 DSH 输入框**与自动跟随活跃会话。
  * **一键全屏（`⛶ 全屏`）**：悬浮窗、原生标签页与跨屏浮窗均支持一键无模糊高清全屏铺满整个显示器，按 `Esc` 或再点即还原。
  * **3 种呼出方式 + 浮标可隐藏**：可拖动胶囊 **`🌳 原意树`**（点胶囊右侧 `×`、顶栏 **`浮标: 显 / 隐`** 或右键输入框 **`🌳 树`** 均可一键隐藏/恢复，隐藏后仍可随时通过输入框 `🌳 树` 或快捷键 **`Alt + Shift + T`** / macOS **`⌥⇧T`** 呼出）；同时在「对话 / 轨迹」同级注册原生 **`原意树`** 标签页，进入原生标签页时自动收起并隐藏悬浮窗，杜绝双界面重叠。
  * **⇄ 横向 / ⇅ 竖向进程树 + 手机/平板触控适配**：顶栏与画布右下角均支持一键切换 **横向（桌面宽屏） / 竖向（手机、平板与窄屏）**，窄屏（`< 768px`）首次打开自动默认竖向；支持单指触控拖拽平移、双指捏合锚定缩放及小屏底部详情弹层（Bottom Sheet）。
  * **4 种形态 + 自由拖拽 + 透明度滑块**：支持 **`1/4 屏` / `上半屏` / `自由悬浮窗` / `大画布`**，任意模式下拖顶部 `⋮⋮` 即可自由移动位置，并支持 **`30% ~ 100%` 实时透明度调节**；支持树状图与紧凑清单双视图，锚点缩放（`22% ~ 150%`）在 180 轮最右侧缩略也绝不飞出画面。
* **📎 单选 / 多选 / 跨会话一键引用释放**：
  * 无需展开原始全文，点节点上的**「引用释放」**或勾选多轮走底栏批量释放，直接以 DSH 原生 **Quote 引用块** 或 **写入输入框** 塞回当前活跃会话。
  * 支持顶栏下拉临时切看**另一个百轮历史会话**（真实读取左侧栏会话标题），把另一个窗口的节点概括跨会话释放到当前对话窗。
* **🔒 零依赖 & 零污染**：
  * 纯 Node.js ESM + 原生 React，零第三方 npm 依赖；只读会话日志，所有缓存与报错日志原子存放在 `$DSH_HOME/data/dsh-intent-tree/`，HTTP 路由复用 DSH 原生连接鉴权与同源守卫。

---

## 📸 界面预览

### 1. 主线 / 支线工作流树与节点详情抽屉
<img src="./docs/preview/workflow-tree.png" alt="Workflow Tree Preview" width="100%" />

### 2. 压缩点保真度审计与遗漏原意一键召回
<img src="./docs/preview/compaction-audit.png" alt="Compaction Audit Preview" width="100%" />

### 3. 半透明可拖动悬浮窗（1/4 屏 / 自由悬浮）+ 原生 Quote 引用释放
<img src="./docs/preview/floating-overlay.png" alt="Floating Overlay Preview" width="100%" />

---

## 🔍 与现有 DSH 社区插件的差异

| 维度 | `dsh-intent-tree` (本项目) | `dsh-context-tree` | `dsh-context` | `dsh-questtree` | `dsh-memory-tree` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 单会话 100+ 轮事后逐轮结构化概括 | ✅ 零延迟预解析 + 旁路 LLM | ❌ 仅截断片段 | ❌ 偏诊断统计 | ⚠️ 需前向手动维护 | ⚠️ 偏后端 MCP 记忆 |
| 按每轮内容自动分主线 / 支线泳道 | ✅ 自动分类 + 可手动锁主线 | ⚠️ 仅显式 Fork | ❌ | ⚠️ 停靠区 | ✅ Root/Branch |
| 压缩点原文 + 原意遗漏审计 & 召回 | ✅ 摘要原文 + 保真度审计 | ❌ | ⚠️ 展示事件与 Token | ❌ | ❌ |
| 可拖动、可调透明度的悬浮工作流树 | ✅ 4种尺寸 + 30~100% 透明 | ❌ | ❌ 侧栏/标签页 | ❌ 面板 | ❌ 无画布 UI |
| 单选/多选/跨会话一键 Quote 释放 | ✅ 原生 Quote + 写入输入框 | ⚠️ 自动首轮召回 | ❌ | ❌ | ❌ |

---

## 💻 平台与版本适配矩阵

| 环境维度 | 适配状态 | 细节说明 |
| :--- | :---: | :--- |
| **Windows 10/11（Desktop Electron & Web）** | ✅ 完整支持 | 自动避让 Electron 顶部无边框标题栏（`44px`）与右上角 `— □ ×`；安装脚本使用 Junction 零权限要求 |
| **macOS（Apple Silicon / Intel，Desktop & Web）** | ✅ 完整支持 | 自动避让 macOS 左上角红绿灯标题栏（`42px`），自动切换 `⌥⇧T` 与 `⌘ + 滚轮` 缩放，安装脚本使用 POSIX Symlink |
| **Linux（Desktop & Web）** | ✅ 完整支持 | POSIX 路径与 Symlink 完整适配 |
| **深色主题 & 浅色主题** | ✅ 自动跟随 | 复用 DSH 原生 `--dsw-alias-*` 变量并自动识别亮/暗模式调整高亮文字对比度 |
| **DeepSeek Harness `0.4.0-rc.1`** | ✅ 原生适配 | 完整适配 Cordis `4.3.0` / Node `24.22.3` / React 19、可选接入 `ctx.auxiliaryModel` 辅助模型、`timeline_tree`/`timeline_tasks` 官方任务树同步与 `inspectCall` 轨迹直达跳转，`engines.dsh` 放宽至 `<0.5.0-0` |
| **DeepSeek Harness `0.3.0-rc.x`** | ✅ 完整验证 | 完整适配 `webServer.auth` + `connection.admit()`、`sessionData`、`insertQuote(text, summary)`、`tool/ptc-dispatch`、`todo/write`、`session/title` 与结构化错误码 |
| **DeepSeek Harness `0.2.2-rc.x`** | ✅ 完整验证 | 完整验证 `sessionQuery`、`sessionPersistence`、`llm.stream`、`conversation.input.insertQuote`、`shell.overlay` |
| **DeepSeek Harness `0.2.0` / `0.2.1`** | ✅ 兼容兜底 | 四级会话读取兜底（`sessionQuery` → `sessions` → `sessionData` → `sessionPersistence`）、四级输入框注入兜底（`inputActions` → `input.for` → `input.shell` → DOM/剪贴板） |

---

## 🚀 快速安装

### 方式一：一键脚本安装（推荐，同时支持 Desktop 桌面端与 Web 端）

> 说明：官方 CLI 的 `dsh plugin --profile desktop add` 会拦截桌面端 profile，推荐使用本仓库自带的跨平台安装脚本（Windows / macOS / Linux 通用，安装前自动备份原有配置）。

```bash
git clone https://github.com/chenlaoer288/dsh-intent-tree.git
cd dsh-intent-tree

# 同时安装到本机已初始化的 desktop 和 web profile（--copy 会拷贝到 ~/.dsh/plugins/dsh-intent-tree）
node scripts/install.mjs --copy

# 或仅安装到指定 profile
node scripts/install.mjs --profile desktop --copy
node scripts/install.mjs --profile web --copy
```

### 方式二：通过 `dsh plugin` 安装（仅 Web 端）

```bash
# 从 GitHub Release Tarball 安装
dsh plugin --profile web add https://github.com/chenlaoer288/dsh-intent-tree/releases/download/v0.3.1/dsh-intent-tree-0.3.1.tgz

# 或从本地目录安装
dsh plugin --profile web add file:/path/to/dsh-intent-tree
```

安装完成后，**重启 DeepSeek Harness**（Desktop 请完全退出托盘后重开；Web 重启 `dsh web`）即可生效。

### 卸载

```bash
node scripts/uninstall.mjs              # 移除插件（保留历史分析缓存）
node scripts/uninstall.mjs --purge-data # 移除插件并清空 ~/.dsh/data/dsh-intent-tree
```

---

## ⌨️ 快捷操作一览

| 操作 | 方式 |
| :--- | :--- |
| 打开 / 收起悬浮窗 | `Alt + Shift + T`（macOS：`⌥⇧T`） / 点击右上角 `🌳 原意树` / 输入框右侧 `🌳 树` |
| 移动悬浮窗 | 任意模式下按住顶栏 `⋮⋮` 或空白处拖动，立即自由移动 |
| 移动收起胶囊 | 按住 `🌳 原意树` 胶囊拖动到屏幕任意位置 |
| 调节透明度 | 顶栏 `透明 30%~100%` 滑块 |
| 画布平移 / 缩放 | 拖拽空白画布或滚轮平移；`Ctrl + 滚轮`（macOS：`⌘ + 滚轮`）或 `- / +` 以指针/视口中心锚点缩放 |
| 跨屏独立浮窗 | 点击顶栏 `🪟 跨屏浮窗` 弹出独立窗口，可拖至全屏/副屏任意位置（Windows 支持 `📌 置顶`）并实时一键引用回 DSH |
| 一键全屏 | 点击顶栏 `⛶ 全屏` 铺满整个显示器，按 `Esc` 或再点退出全屏 |
| 全屏复盘 | 点击会话顶部与「对话 / 轨迹」并排的 **`原意树`** 原生标签页 |

---

## 🏗️ 架构简图

```mermaid
flowchart LR
  A["dsh-session\n不可变事件流\n(含 compaction/summary)"] -->|只读| B["lib/extractor.js\n逐轮解析 + TF-IDF 主支线"]
  B --> C["lib/store.js\n本地原子缓存\n$DSH_HOME/data/dsh-intent-tree"]
  B --> D["lib/analyzer.js\n独立旁路子代理 (ctx.llm)\n增量提炼 + 压缩原意审计"]
  D --> C
  C --> E["lib/index.js\n/dsh-intent-tree/* HTTP API\n(DSH 鉴权 + 同源守卫)"]
  E <--> F["client.js\nshell.overlay 可调悬浮窗\n+ conversation.view 标签页"]
  F -->|一键引用释放| G["ctx.conversation.input\n原生 Quote / Draft 写入"]
```

---

## 📌 使用与发布注意事项

1. **旁路模型消耗可控 & 完全隔离**：打开会话默认只跑本地零成本 TF-IDF 预解析，**不会自动消耗任何 Token**；只有当你点击「提炼摘要 / 审计压缩」或主动勾选「自动提炼」时才会调用你选定的提炼模型与推理强度。该选择**仅作用于本插件后台总结，绝不影响 DSH 主会话与系统原生子代理模型**。
2. **断点续析不重复烧 Token**：100+ 轮会话按批（默认每批 6 轮）边提炼边落盘，随时可点「停止」，下次点「增量提炼」只补未分析的轮次；内置 JSON 截断自愈与自动重试，所有异常均持久化在「📊 报告 → 🚨 报错日志」中可随时复查。
3. **隐私与安全**：插件仅监听本机 DSH WebServer 并走 DSH 原生连接鉴权，不向任何第三方遥测服务器上传数据；只读访问会话日志，不修改原始 `.jsonl.zstd` 文件。

## 开发与测试

```bash
npm test
```

## License

[MIT](./LICENSE) © 2026 [chenlaoer288](https://github.com/chenlaoer288)
