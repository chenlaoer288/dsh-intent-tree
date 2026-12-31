<div align="center">

<img src="./docs/banner.svg" alt="dsh-intent-tree v0.5.0 banner" width="100%" />

# 🌳 dsh-intent-tree

**DeepSeek Harness 长会话原意进程树 · 压缩保真审计 · 无损跨会话交接插件**

*把 50～200+ 轮长对话零成本梳理为主/支线结构树，透视每一次压缩遗漏的用户原意，融合官方任务树进度，支持跨屏置顶浮窗、一键 Quote 召回与带回读握手的零失真交接。*

<p>
  <a href="https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.6.0"><img src="https://img.shields.io/badge/Release-v0.6.0-3b6cff?style=flat-square" alt="Release v0.6.0" /></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DeepSeek%20Harness-0.2.x%20%7C%200.3.x%20%7C%200.4.1--alpha-6366f1?style=flat-square" alt="DSH Compatibility" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%3E%3D22-10b981?style=flat-square" alt="Node.js >= 22" /></a>
  <img src="https://img.shields.io/badge/Dependencies-0-f59e0b?style=flat-square" alt="Zero Dependencies" />
  <a href="./test/intent-tree.test.mjs"><img src="https://img.shields.io/badge/Tests-13%2F13%20Passing-22c55e?style=flat-square" alt="Tests Passing" /></a>
  <img src="https://img.shields.io/badge/i18n-5%20Languages%20%2B%20Auto-0ea5e9?style=flat-square" alt="5 Languages + Auto" />
  <a href="./llms.txt"><img src="https://img.shields.io/badge/AI%20Docs-llms.txt%20%7C%20AGENTS.md-8b5cf6?style=flat-square" alt="llms.txt & AGENTS.md" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748b?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="./README.en.md">🌐 English</a> ·
  <a href="#quick-overview">⚡ 30秒速览</a> ·
  <a href="#scenarios">🎯 核心场景</a> ·
  <a href="#comparison">🔍 定位对比</a> ·
  <a href="#quick-install">🚀 快速安装</a> ·
  <a href="#compatibility">💻 平台适配</a> ·
  <a href="./llms.txt">🤖 llms.txt</a> ·
  <a href="./AGENTS.md">🧭 AGENTS.md</a> ·
  <a href="./CHANGELOG.md">📋 更新日志</a>
</p>

</div>

---

<a id="quick-overview"></a>
## ⚡ 30 秒看懂 `dsh-intent-tree`

> [!TIP]
> **与官方 `@deepseek-ai/dsh-timeline` 是黄金互补而非替代**：官方任务树记录模型前向维护的**计划清单**；`dsh-intent-tree` 作为**只读独立旁路插件**，从不可变会话日志中客观审计**全部轮次的用户原意、主/支线轨迹与每次压缩摘要的失真情况**，并自动融合官方 `timeline_tasks` 进度，**绝不占用、不污染主会话上下文**。

| 长会话高频痛点（50～200+ 轮） | `dsh-intent-tree` 的直接解法 |
| :--- | :--- |
| **多轮压缩后悄悄忘掉早期硬约束** | **📌 原意锚点守卫 + ⚡ 压缩保真审计**：自动核对每次压缩摘要，标出保真度评分与遗漏原意，一键 Quote 召回 |
| **主线开发与查资料/排错搅成一团** | **🌳 主/支线自动分泳道**：0 Token 本地 TF-IDF 秒出图 + 独立旁路 LLM 按需深度提炼，支持锁主线与手动调整 |
| **百轮老会话上下文满载变钝、不敢开新窗** | **📦 带回读握手的交接包**：一键汇总主线 `G-01`、锚点 `C-xx`、未决项 `Q-xx` 与文件索引，要求新 AI 确认 `READY` 再开工 |
| **边聊边翻历史来回切 Tab 打断心流** | **🪟 透明悬浮窗 & 跨屏置顶浮窗**：可调 30%~100% 透明度、跨显示器置顶悬浮，手机/平板支持竖向触控树 |

<p align="center">
  <img src="./docs/preview/workflow-tree.png" alt="dsh-intent-tree 主线与支线工作流树及节点详情抽屉" width="100%" />
  <br />
  <sub>▲ <b>主/支线全景工作流树</b>：蓝色实线为项目主线，紫色虚线自动剥离环境配置/排错/调研等支线，右侧抽屉展示单轮原意、产出、未决项与关联文件，底栏支持多选批量引用释放。</sub>
</p>

---

## ✨ 六大核心特点

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🌳 双层引擎 + 0ms 热缓存</b><br />
      打开百轮老会话先以<b>本地 TF-IDF + 意图识别</b>毫秒级出图（0 Token）；按需点「提炼摘要」由<b>独立旁路模型</b>（自动探测原生 <code>reasoningEffort</code>，适配 DSH 0.4 <code>auxiliaryModel</code>）分批提炼。服务端 LRU 热缓存 + 前端预热，反复开关 <b>0ms 秒开</b>。
    </td>
    <td width="50%" valign="top">
      <b>📌 原意锚点 + ⚡ 压缩保真度审计</b><br />
      直接解析 <code>compaction/summary</code> 在主干嵌入 <code>⚡ 压缩 #N</code> 关卡。任意节点点 <code>📌</code> 钉选或添加全局硬约束，每次压缩先做<b>零成本本地检漏</b>，再支持旁路 LLM 逐条打分（0~100）并一键召回被吃掉的原话。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>📦 回读握手交接包 + 💾 快照迁移</b><br />
      顶栏点 <code>📦 交接</code> 一键生成结构化跨会话接力提示词（<code>G-01</code> / <code>C-xx</code> / <code>Q-xx</code> / 文件索引），默认开启<b>回读握手协议</b>防新会话偏航；支持导出/导入 <code>.intent-tree.json</code> 无损保留锚点、手工编辑与审计记录。
    </td>
    <td width="50%" valign="top">
      <b>🌿 融合官方任务树 + 🎯 轨迹直达</b><br />
      原生解析 DSH 0.4 <code>@deepseek-ai/dsh-timeline</code> 的 <code>timeline_tree</code> / <code>timeline_tasks</code> 进度，子栏内置<b>多色分段进度条 + 累计耗时</b>；支持 <code>🎯 跳至轨迹</code>（<code>inspectCall</code>）与 <code>✏️</code> 原地编辑节点。
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>📈 上下文锯齿雷达 + 🔍 无损原文透视</b><br />
      五标签统一报告中心内置纯 SVG <b>Token 水位锯齿图</b>（点击柱条直达对应轮次），直观展示缓存命中率与压缩保真走势；节点抽屉展开 <code>📜 本轮无损原文</code> 可随时核对逐字提示词、PTC 工具轨迹与助手回复。
    </td>
    <td width="50%" valign="top">
      <b>🪟 跨屏置顶浮窗 + ⚙️ 设置中心 &amp; 5 国语言</b><br />
      内置四标签 <code>⚙️ 设置</code> 中心：支持<b>跟随系统 + 简/繁/英/日/韩 5 语言即时切换</b>、<b>13 词条专有名词通俗解释词典</b>、<b>12 项布局/显示开关</b>与<b>细粒度自动化策略</b>（可仅自动审计压缩省 Token）；同时支持跨屏置顶浮窗与手机竖屏触控。
    </td>
  </tr>
</table>

---

<a id="scenarios"></a>
## 🎯 核心场景与界面实拍

### 1. 透视压缩黑盒 & 📌 原意锚点防遗忘

每次上下文压缩不再是“黑盒失忆”：
* **零成本先检**：钉选的 `📌` 原意锚点在每次压缩后自动比对摘要原文，缺失立即亮起 `📌 N 锚点疑漏` 告警。
* **旁路深度审计**：点击 **「审计压缩」** 由独立旁路模型逐条核对用户原话与压缩摘要，给出 **0~100 保真度评分**、遗漏清单与原意偏差警告；思考模型遇到 `max-tokens` 截断会自动升额降档自愈重试。
* **精准召回**：任意遗漏条目旁点 **「引用块召回」**，直接以原生 Quote 塞回当前输入框，零复制粘贴。

<p align="center">
  <img src="./docs/preview/compaction-audit.png" alt="压缩点保真度审计与遗漏原意一键召回" width="100%" />
  <br />
  <sub>▲ <b>压缩点保真度审计抽屉</b>：清晰展示保真度评分、覆盖轮次、回收 Token、被压缩遗漏/弱化的用户原意（附一键引用块召回）以及原始压缩摘要全文。</sub>
</p>

---

### 2. 零打断悬浮工作台 & 🪟 跨屏置顶 + 跨会话一键引用

不必离开当前对话界面，即可一边推进开发一边随时检视全局进度：
* **4 种悬浮形态 + 跨屏独立浮窗**：支持 `1/4 屏` / `上半屏` / `自由悬浮窗` / `大画布` 与 `30%~100%` 实时透明度；点击 **`↗ 跨屏浮窗`** 可拖到副屏或系统级置顶（通过 `<5ms` 本机 SSE 桥接直接把引用块回填进 DSH 输入框）。
* **跨会话无缝召回**：顶栏下拉可直接翻阅另一场百轮历史会话，把历史节点的原意概括一键 Quote 释放到当前活跃会话。
* **桌面与移动端全适配**：支持 **`⇄ 横向 / ⇅ 竖向`** 切换（`<768px` 自动默认竖向 + 单指拖拽 + 双指锚定缩放 + 底部抽屉）；悬停浮标可点 `×` 隐藏，随时通过输入框 `🌳 树` 或 `Alt+Shift+T`（macOS `⌥⇧T`）呼出。

<p align="center">
  <img src="./docs/preview/floating-overlay.png" alt="半透明悬浮窗与原生 Quote 引用块回填输入框" width="100%" />
  <br />
  <sub>▲ <b>半透明悬浮工作台 + 原生 Quote 回填</b>：直接悬浮在 DSH 对话上方实时调节透明度，点选节点「引用释放」即可在底部输入框生成原生 Quote 引用胶囊。</sub>
</p>

---

### 3. 百轮满载无损治理闭环（v0.5.0 架构与交接流程）

从只读日志采集、官方任务树同步、旁路保真审计到上下文健康锯齿雷达与回读握手交接，全链路 **0 第三方依赖、0 主上下文污染**：

<p align="center">
  <img src="./docs/preview/v050-workflow.svg" alt="v0.5.0 长会话无损治理闭环流程图" width="100%" />
  <br />
  <sub>▲ <b>v0.5.0 四阶段无损治理闭环</b>：只读事件流与官方任务树同步 → 锚点守卫与旁路防截断审计 → 上下文锯齿雷达与轨迹直达 → 回读握手交接包与 JSON 快照迁移。</sub>
</p>

---

<a id="comparison"></a>
## 🔍 与官方插件及社区方案的定位差异

| 维度 | `dsh-intent-tree`（本项目） | `@deepseek-ai/dsh-timeline`（官方任务树） | `dsh-context-tree` | `dsh-context` | `dsh-questtree` | `dsh-memory-tree` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **核心定位** | **事后客观原意树 + 压缩审计 + 交接** | 模型前向维护的任务计划树 | 截断片段上下文树 | 上下文诊断统计 | 前向任务停靠区 | 后端 MCP 记忆树 |
| **与官方任务树关系** | ✅ **自动融合 `timeline_tasks` 进度** | 原生提供 | 独立 | 独立 | 独立 | 独立 |
| **百轮自动主/支线泳道** | ✅ 0 Token 预解析 + 旁路 LLM | ⚠️ 仅任务层级 | ⚠️ 仅显式 Fork | ❌ | ⚠️ 手动维护 | ✅ Root/Branch |
| **压缩原文 + 锚点 & 保真度审计** | ✅ 锚点先检 + LLM 评分 + 一键召回 | ❌ | ❌ | ⚠️ 仅事件/Token | ❌ | ❌ |
| **跨会话交接包（回读握手）** | ✅ `G-01`/`C-xx`/`Q-xx`/`READY` | ❌ | ❌ | ❌ | ❌ | ❌ |
| **跨屏置顶浮窗 & 手机竖屏** | ✅ 4 形态 + 跨屏浮窗 + 竖向触控 | ❌ 嵌入对话内 | ❌ | ❌ 标签页 | ❌ 侧栏 | ❌ 无画布 UI |
| **单/多选/跨会话一键 Quote** | ✅ 原生 Quote + SSE 跨窗回填 | ❌ | ⚠️ 首轮自动召回 | ❌ | ❌ | ❌ |

---

<a id="quick-install"></a>
## 🚀 30 秒快速安装

### 方式一：跨平台一键脚本（推荐 · 同时适配 Desktop 桌面端 & Web 端）

> [!NOTE]
> 官方 CLI 的 `dsh plugin --profile desktop add` 默认会拦截桌面端 profile，推荐使用本仓库自带的跨平台脚本（Windows / macOS / Linux 通用，安装前自动备份原有配置，零权限要求）。

```bash
git clone https://github.com/chenlaoer288/dsh-intent-tree.git
cd dsh-intent-tree

# 同时安装到本机已初始化的 desktop 和 web profile（--copy 拷贝到 ~/.dsh/plugins/dsh-intent-tree）
node scripts/install.mjs --copy

# 或仅安装到指定 profile
node scripts/install.mjs --profile desktop --copy
node scripts/install.mjs --profile web --copy
```

### 方式二：通过官方 `dsh plugin` CLI 安装（仅 Web 端）

```bash
# 直接从 v0.6.0 Release Tarball 安装（免 git clone）
dsh plugin --profile web add https://github.com/chenlaoer288/dsh-intent-tree/releases/download/v0.6.0/dsh-intent-tree-0.6.0.tgz

# 或从本地目录安装
dsh plugin --profile web add file:/path/to/dsh-intent-tree
```

安装完成后，**重启 DeepSeek Harness**（Desktop 请彻底退出托盘后重开；Web 重启 `dsh web`），按 **`Alt + Shift + T`**（macOS **`⌥⇧T`**）或点击输入框 **`🌳 树`** 即可开启。

### 卸载

```bash
node scripts/uninstall.mjs              # 移除插件（保留 ~/.dsh/data/dsh-intent-tree 历史分析缓存）
node scripts/uninstall.mjs --purge-data # 移除插件并彻底清空本地分析缓存
```

---

<a id="compatibility"></a>
## 💻 平台与 DSH 版本适配矩阵

| 维度 | 状态 | 说明 |
| :--- | :---: | :--- |
| **DeepSeek Harness `0.4.1-alpha.1` / `0.4.0-rc.2` / `0.4.0-rc.1`** | ✅ 原生适配 | 完整适配 Cordis `4.3.1-alpha.1`（`FiberError` / `isLive` 守卫与 `bail` 语义）/ Node `24.22.3` / React 19、`ctx.auxiliaryModel`、`timeline_tree`/`timeline_tasks` 官方任务树同步、`inspectCall` 轨迹直达、动态下调 `max-tokens` 上限感知、新版自动审查错误码本地化与会话模式显示，`engines.dsh: ">=0.2.0-rc.2 <0.5.0-0"` |
| **DeepSeek Harness `0.3.0-rc.x`** | ✅ 完整验证 | 适配 `webServer.auth` + `connection.admit()`、`sessionData`、`insertQuote(text, summary)`、`tool/ptc-dispatch`、`todo/write`、`session/title` |
| **DeepSeek Harness `0.2.0 ~ 0.2.3`** | ✅ 兼容兜底 | 四级会话读取兜底（`sessionQuery` → `sessions` → `sessionData` → `sessionPersistence`）与四级输入框回填兜底 |
| **Windows 10/11（Desktop & Web）** | ✅ 完整支持 | 自动避让 Electron 顶部无边框标题栏（`44px`）；跨屏浮窗原生支持 **`📌 窗口置顶`**；安装脚本使用 Junction 零管理员权限 |
| **macOS（Apple Silicon / Intel）** | ✅ 完整支持 | 自动避让左上角红绿灯标题栏（`42px`），自动切换 `⌥⇧T` 与 `⌘ + 滚轮`，安装脚本使用 POSIX Symlink |
| **Linux & 手机/平板窄屏** | ✅ 完整支持 | POSIX 完整适配；`<768px` 自动默认竖向进程树，支持单指平移、双指锚定缩放与底部详情弹层 |
| **深色 & 浅色双主题** | ✅ 自动跟随 | 复用 DSH 原生 `--dsw-alias-*` CSS 变量并自动校正亮/暗色对比度 |

---

## 📚 进阶参考（点击展开 · 同时供 AI Agent 精确检索）

<details>
<summary><b>🤖 给 AI Agent / 自动评测器的机读规格速查（Machine-Readable Quick Spec）</b></summary>

> 完整规范请直接读取根目录 [**`llms.txt`**](./llms.txt)（产品能力 + 19 条 HTTP API 契约 + 安装命令）与 [**`AGENTS.md`**](./AGENTS.md)（架构红线 + 测试校验命令）。

| Field | Value |
| :--- | :--- |
| **Package / Plugin ID** | `dsh-intent-tree` (`原意进程树`) |
| **Current Version** | `0.6.0` |
| **DSH Compatibility** | `>=0.2.0-rc.2 <0.5.0-0` (Verified: `0.4.1-alpha.1`, `0.4.0-rc.2`, `0.4.0-rc.1`, `0.3.0-rc.x`, `0.2.2-rc.5`) |
| **Node.js Engine** | `>=22.0.0` (Pure ESM) |
| **Runtime Dependencies** | `0` (Zero third-party npm packages; optional peer `@deepseek-ai/cordis >=4.0.0 <5.0.0`) |
| **Host Cordis Contract** | `lib/index.js` (`export const inject = []`, lazy optional `ctx.inject` for `sessions`, `sessionQuery`, `sessionData`, `sessionPersistence`, `llm`, `auxiliaryModel`, `connection`, `webServer`) |
| **Client UI Slots** | `client.js` → `shell.overlay`, `conversation.view`, `conversation.input.right` |
| **HTTP API Prefix** | `/dsh-intent-tree/*` (`/health`, `/sessions`, `/tree`, `/turn-raw`, `/analyze`, `/analyze/status`, `/analyze/stop`, `/node/update`, `/pin`, `/import`, `/settings`, `/model-info`, `/errors`, `/popout`, `/popout/topmost`, `/standalone`, `/bridge/stream`, `/bridge/state`, `/bridge/release`) |
| **Storage & Privacy** | Read-only `.jsonl.zstd` logs; atomic local store `$DSH_HOME/data/dsh-intent-tree/`; zero external telemetry; loopback-only 256-bit popout token |
| **Release Tarball** | `https://github.com/chenlaoer288/dsh-intent-tree/releases/download/v0.6.0/dsh-intent-tree-0.6.0.tgz` |
| **Verification Command** | `npm test` (`13/13` passing via `node --test test/*.test.mjs`) |

</details>

<details>
<summary><b>⌨️ 快捷操作与键盘流一览</b></summary>

| 操作 | 方式 |
| :--- | :--- |
| 打开 / 收起悬浮窗 | `Alt + Shift + T`（macOS：`⌥⇧T`） / 点击右上角 `🌳 原意树` / 输入框右侧 `🌳 树` |
| 隐藏 / 恢复悬浮胶囊 | 点胶囊右侧 `×`、顶栏 `浮标: 显 / 隐`，或**右键**输入框 `🌳 树` |
| 聚焦搜索 / 切轮 / 分层关闭 | `/` 聚焦搜索、`[` / `]` 步进切换轮次、`Esc` 按层级依次关闭弹层 / 抽屉 / 全屏 / 浮窗 |
| 画布平移 / 锚点缩放 | 拖拽空白处或滚轮平移；`Ctrl + 滚轮`（macOS：`⌘ + 滚轮`）或 `- / +` 以光标锚点缩放（`22%~150%`） |
| 切换横/竖向 & 视图 | 顶栏或画布右下角点 `⇄ 横向 / ⇅ 竖向`；顶栏切换 `树状图 / 清单` 与 `透明 30%~100%` |
| 跨屏浮窗 / 一键全屏 | 顶栏点 `↗ 跨屏浮窗` 弹至全屏/副屏（Windows 支持 `📌 置顶`）；点 `⛶ 全屏` 高清铺满整个显示器 |
| 原生全屏复盘 | 点击会话顶部与「对话 / 轨迹」并排的 **`原意树`** 原生标签页（自动互斥隐藏浮窗） |

</details>

<details>
<summary><b>🏗️ 系统架构图与隐私安全说明</b></summary>

```mermaid
flowchart LR
  A["dsh-session\n不可变事件流\n(compaction + timeline_tasks)"] -->|只读 4级兜底| B["lib/extractor.js\nTF-IDF 主支线 + 锚点先检\n官方任务树 + 锯齿健康度"]
  B --> C["lib/store.js\n本地原子持久化\n$DSH_HOME/data/dsh-intent-tree"]
  B --> D["lib/analyzer.js\n独立旁路模型 (ctx.llm / auxiliaryModel)\n思考降档自愈 + 压缩保真审计"]
  D --> C
  C --> E["lib/index.js\n/dsh-intent-tree/* HTTP API\nLRU 热缓存 + DSH 鉴权 + SSE 桥"]
  E <--> F["client.js\n悬浮窗 / 原生标签页 / 竖屏\n+ 独立跨屏浮窗 (mini-react)"]
  F -->|Quote / Draft / inspectCall| G["DSH Composer & Trajectory\n原生引用块回填 & 轨迹直达"]
```

* **旁路模型完全隔离**：打开会话默认仅运行 0 Token 本地预解析；仅在手动点「提炼 / 审计」或主动开启「自动提炼」时调用选定旁路模型与推理强度，**绝不修改主会话或系统原生子代理配置**。
* **断点续析不浪费 Token**：百轮会话按批（默认 6 轮）边提炼边落盘，随时可点「停止」，下次「增量提炼」仅补缺口；所有异常持久化至 `📊 报告 → 🚨 报错日志`。
* **本机安全闭环**：全路由复用 DSH 原生鉴权与同源守卫；跨屏浮窗使用仅限 `127.0.0.1`/`::1` 的 256-bit 短期令牌，绝不暴露 DSH 主 Cookie，无任何第三方遥测。

</details>

---

## 🛠️ 开发、测试与开源协议

```bash
npm test   # 运行全部 13 项单元与集成测试（node --test test/*.test.mjs）
```

* 发现 Bug 或有新功能建议？欢迎提交 [GitHub Issue](https://github.com/chenlaoer288/dsh-intent-tree/issues)，也欢迎参考 [`AGENTS.md`](./AGENTS.md) 参与贡献。
* 完整版本演进记录请见 [**CHANGELOG.md**](./CHANGELOG.md)。

**License**: [MIT](./LICENSE) © 2026 [chenlaoer288](https://github.com/chenlaoer288)
