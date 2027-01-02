<div align="center">

<img src="./docs/banner.svg" alt="dsh-intent-tree v0.5.0 banner" width="100%" />

# 🌳 dsh-intent-tree

**Intent & Compaction Audit Workflow Tree Plugin for DeepSeek Harness**

*Turn 50–200+ turn AI sessions into an interactive Mainline vs. Side-Branch tree, audit every context compaction for lost user requirements, merge official DSH task trees, and hand off long sessions with a zero-drift Read-Back Handshake.*

<p>
  <a href="https://github.com/chenlaoer288/dsh-intent-tree/releases/tag/v0.6.1"><img src="https://img.shields.io/badge/Release-v0.6.1-3b6cff?style=flat-square" alt="Release v0.6.1" /></a>
  <a href="https://github.com/deepseek-ai/deepseek-harness"><img src="https://img.shields.io/badge/DeepSeek%20Harness-0.2.x%20%7C%200.3.x%20%7C%200.4.1--alpha-6366f1?style=flat-square" alt="DSH Compatibility" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%3E%3D22-10b981?style=flat-square" alt="Node.js >= 22" /></a>
  <img src="https://img.shields.io/badge/Dependencies-0-f59e0b?style=flat-square" alt="Zero Dependencies" />
  <a href="./test/intent-tree.test.mjs"><img src="https://img.shields.io/badge/Tests-14%2F14%20Passing-22c55e?style=flat-square" alt="Tests Passing" /></a>
  <img src="https://img.shields.io/badge/i18n-5%20Languages%20%2B%20Auto-0ea5e9?style=flat-square" alt="5 Languages + Auto" />
  <a href="./llms.txt"><img src="https://img.shields.io/badge/AI%20Docs-llms.txt%20%7C%20AGENTS.md-8b5cf6?style=flat-square" alt="llms.txt & AGENTS.md" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748b?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="./README.md">🇨🇳 简体中文</a> ·
  <a href="#quick-overview">⚡ 30s Overview</a> ·
  <a href="#scenarios">🎯 Scenarios</a> ·
  <a href="#comparison">🔍 Comparison</a> ·
  <a href="#quick-install">🚀 Quick Install</a> ·
  <a href="#compatibility">💻 Compatibility</a> ·
  <a href="./llms.txt">🤖 llms.txt</a> ·
  <a href="./AGENTS.md">🧭 AGENTS.md</a> ·
  <a href="./CHANGELOG.md">📋 Changelog</a>
</p>

</div>

---

<a id="quick-overview"></a>
## ⚡ 30-Second Overview

> [!TIP]
> **Built to complement — not replace — official `@deepseek-ai/dsh-timeline`**: DSH's official timeline tracks the agent's forward task plan; `dsh-intent-tree` runs as a **read-only, zero-pollution sidecar** that objectively audits *all* historical turns, mainline/side-branch drift, and compaction fidelity — while automatically ingesting official `timeline_tasks` progress.

| Pain Point in 50–200+ Turn Sessions | How `dsh-intent-tree` Solves It |
| :--- | :--- |
| **Hard constraints silently vanish after repeated compactions** | **📌 Pinned Intent Anchors + ⚡ Compaction Audit**: Zero-cost local check + sidecar LLM fidelity scoring (0–100) with one-click Quote recall |
| **Core engineering mixes linearly with debugging & lookups** | **🌳 Auto Mainline / Side-Branch Lanes**: Instant zero-token local TF-IDF tree + optional isolated sidecar LLM refinement |
| **Saturated long sessions get sluggish & risky to reset** | **📦 Read-Back Handshake Handoff Pack**: One-click prompt (`G-01` goal, `C-xx` anchors, `Q-xx` open gaps, key files) requiring `READY` confirmation before acting |
| **Constant tab switching breaks flow while coding** | **🪟 Translucent Overlay & Screen-Wide Pop-Out**: Adjustable 30–100% opacity, OS-level floating window (Windows Always-On-Top / Web Document PiP), plus mobile vertical touch tree |

<p align="center">
  <img src="./docs/preview/workflow-tree.png" alt="dsh-intent-tree Mainline and Side-Branch Workflow Tree" width="100%" />
  <br />
  <sub>▲ <b>Mainline & Side-Branch Workflow Tree</b>: Solid blue mainline spine with dashed purple side lanes, right-hand node detail drawer (user intent, deliverables, open issues, touched files), and bottom batch Quote release bar.</sub>
</p>

---

## ✨ Six Defining Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <b>🌳 Dual-Engine Parser + 0ms Hot Cache</b><br />
      Opens 100+ turn sessions instantaneously with <b>0-token local TF-IDF + intent classification</b>; upgrade on demand via an <b>isolated sidecar LLM</b> (auto-detects native <code>reasoningEffort</code>, supports DSH 0.4 <code>ctx.auxiliaryModel</code>). Server LRU cache + client pre-warm deliver <b>0ms reopen</b>.
    </td>
    <td width="50%" valign="top">
      <b>📌 Pinned Anchors + ⚡ Compaction Fidelity Audit</b><br />
      Embeds every <code>compaction/summary</code> event on the timeline spine. Pin critical turns or custom global rules (<code>📌</code>): every compaction runs a zero-cost local guardrail first, plus sidecar LLM scoring and one-click Quote recall of dropped requirements.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>📦 Read-Back Handshake Handoff + 💾 Snapshots</b><br />
      Click <code>📦 交接</code> to generate a structured continuation brief (<code>G-01</code> / <code>C-xx</code> / <code>Q-xx</code> / top files) with optional Read-Back Handshake protocol; export/import <code>.intent-tree.json</code> snapshots to preserve pins, inline edits, and compaction audits.
    </td>
    <td width="50%" valign="top">
      <b>🌿 Official Task Tree Sync + 🎯 Trajectory Jump</b><br />
      Reconstructs DSH 0.4 <code>@deepseek-ai/dsh-timeline</code> (<code>timeline_tree</code>/<code>timeline_tasks</code>) progress into a color-coded <b>segmented progress bar + elapsed timer</b>, adds <code>🎯</code> jump-to-trajectory (<code>inspectCall</code>), and supports inline node editing (<code>✏️</code>).
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <b>📈 Context Sawtooth Radar + 🔍 Verbatim Peek</b><br />
      Unified 5-tab Report Center includes a zero-dependency SVG <b>token sawtooth chart</b> (click any bar to jump to that turn), cache hit rate & tool error metrics, and on-demand <code>📜</code> lossless verbatim turn inspection via <code>/turn-raw</code>.
    </td>
    <td width="50%" valign="top">
      <b>🪟 Pop-Out + ⚙️ Settings Center, 5-Lang i18n &amp; Glossary</b><br />
      Built-in 4-tab <code>⚙️ Settings</code> center with <b>Auto-Locale + 5 languages (zh-CN / zh-TW / en / ja / ko)</b>, searchable <b>13-term Glossary</b>, <b>12 layout &amp; visibility toggles</b>, and granular automation policies — alongside screen-wide pop-out &amp; mobile vertical view.
    </td>
  </tr>
</table>

---

<a id="scenarios"></a>
## 🎯 Real-World Scenarios

### 1. Compaction Black-Box Audit & 📌 Pinned Intent Guardrail

Never wonder what context compaction quietly dropped again:
* **Zero-Cost Pin Guardrail**: Every pinned constraint (`📌`) is automatically verified against each compaction summary, surfacing immediate alerts when missing.
* **Sidecar LLM Fidelity Audit**: Compares original user prompts against compaction summaries to score fidelity (`0–100`), flag drift, and list dropped requirements — with automatic thinking-model `max-tokens` step-down retry and 5-layer JSON self-healing.
* **One-Click Recall**: Click **Quote Recall** beside any omitted constraint to inject it straight back into your active composer.

<p align="center">
  <img src="./docs/preview/compaction-audit.png" alt="Compaction Fidelity Audit Drawer" width="100%" />
  <br />
  <sub>▲ <b>Compaction Fidelity Audit</b>: Inspect fidelity score, covered turns, reclaimed tokens, omitted/weakened user requirements (with one-click Quote recall), and the exact raw compaction summary.</sub>
</p>

---

### 2. Zero-Interruption Floating Workspace & Cross-Session Quote Recall

Stay in flow while navigating massive sessions:
* **4 Overlay Presets + OS-Level Pop-Out**: Switch between `1/4 Screen`, `Top Half`, `Floating Window`, and `Large Canvas` (`30–100%` opacity), or detach into a toolbar-free screen-wide window (native Document PiP on Web; Windows Always-On-Top on Desktop) connected via a `<5ms` local SSE bridge.
* **Cross-Session Quote Injection**: Peek into another 100-turn historical session from the top dropdown and inject selected node summaries straight into your current chat as native DSH Quote chips.
* **Desktop + Mobile Ergonomics**: Toggle **`⇄ Horizontal / ⇅ Vertical`** (`<768px` auto-vertical with 1-finger pan, 2-finger pinch-zoom, and mobile bottom-sheet drawer). Hide the floating pill anytime via `×` and summon via composer trigger or `Alt+Shift+T` / `⌥⇧T`.

<p align="center">
  <img src="./docs/preview/floating-overlay.png" alt="Translucent Floating Overlay with Native Quote Chip" width="100%" />
  <br />
  <sub>▲ <b>Translucent Overlay + Native Quote Injection</b>: Hover over your live DeepSeek Harness conversation and inject selected node summaries straight into the composer as native Quote chips.</sub>
</p>

---

### 3. End-to-End Zero-Drift Governance Loop (`v0.5.0`)

Read-only event ingestion, official task-tree merging, sidecar auditing, sawtooth telemetry, and Read-Back Handshake continuity — with **0 third-party dependencies** and **0 main-context pollution**:

<p align="center">
  <img src="./docs/preview/v050-workflow.svg" alt="v0.5.0 End-to-End Governance Workflow" width="100%" />
  <br />
  <sub>▲ <b>v0.5.0 Closed-Loop Architecture</b>: Read-only multi-source capture → Pinned guardrail & isolated sidecar audit → Sawtooth health radar & Trajectory jump → Read-Back Handshake handoff & JSON snapshot portability.</sub>
</p>

---

<a id="comparison"></a>
## 🔍 Positioning vs. Official & Community DSH Plugins

| Capability | `dsh-intent-tree` (This Repo) | `@deepseek-ai/dsh-timeline` (Official) | `dsh-context-tree` | `dsh-context` | `dsh-questtree` | `dsh-memory-tree` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Primary Focus** | **Objective intent tree + compaction audit + handoff** | Agent-maintained forward task tree | Truncated context chunks | Diagnostics & stats | Forward quest dock | Backend MCP memory |
| **Official Task Tree Synergy** | ✅ **Auto-merges `timeline_tasks`** | Native source | Independent | Independent | Independent | Independent |
| **Auto Mainline / Side Lanes** | ✅ 0-token TF-IDF + sidecar LLM | ⚠️ Task hierarchy only | ⚠️ Explicit forks only | ❌ | ⚠️ Manual | ✅ Root/Branch |
| **Compaction Audit & Pin Guard** | ✅ Local pin guard + LLM score + recall | ❌ | ❌ | ⚠️ Event/token view | ❌ | ❌ |
| **Read-Back Handshake Handoff** | ✅ `G-01`/`C-xx`/`Q-xx`/`READY` | ❌ | ❌ | ❌ | ❌ | ❌ |
| **Pop-Out Window & Mobile Vertical** | ✅ 4 sizes + OS pop-out + touch vertical | ❌ Inline only | ❌ | ❌ Tab only | ❌ Sidebar | ❌ No canvas UI |
| **Single / Batch / Cross-Session Quote** | ✅ Native Quote + SSE pop-out bridge | ❌ | ⚠️ Auto first-turn recall | ❌ | ❌ | ❌ |

---

<a id="quick-install"></a>
## 🚀 Quick Install

### Option 1: Cross-Platform Script (Recommended — Desktop Electron & Web)

> [!NOTE]
> The official CLI `dsh plugin --profile desktop add` blocks desktop profiles by default. Use the bundled cross-platform installer (Windows / macOS / Linux; automatically backs up existing configs).

```bash
git clone https://github.com/chenlaoer288/dsh-intent-tree.git
cd dsh-intent-tree

# Install to both Desktop & Web profiles (--copy copies into ~/.dsh/plugins/dsh-intent-tree)
node scripts/install.mjs --copy

# Or target a single profile
node scripts/install.mjs --profile desktop --copy
node scripts/install.mjs --profile web --copy
```

### Option 2: Official `dsh plugin` CLI (Web Profile Only)

```bash
# Direct install from v0.6.1 Release Tarball (no git clone needed)
dsh plugin --profile web add https://github.com/chenlaoer288/dsh-intent-tree/releases/download/v0.6.1/dsh-intent-tree-0.6.1.tgz

# Or from a local checkout
dsh plugin --profile web add file:/path/to/dsh-intent-tree
```

Restart DeepSeek Harness, then press **`Alt+Shift+T`** (Windows/Linux) or **`⌥⇧T`** (macOS) to open.

### Uninstall

```bash
node scripts/uninstall.mjs              # Remove plugin (keeps cached trees)
node scripts/uninstall.mjs --purge-data # Remove plugin and delete ~/.dsh/data/dsh-intent-tree
```

---

<a id="compatibility"></a>
## 💻 Platform & Version Compatibility Matrix

| Dimension | Status | Details |
| :--- | :---: | :--- |
| **DeepSeek Harness `0.4.1-alpha.1` / `0.4.0-rc.2` / `0.4.0-rc.1`** | ✅ Verified | Cordis `4.3.1-alpha.1` (`FiberError`/`isLive` guard & `bail` semantics), Node `24.22.3`, React 19, optional `ctx.auxiliaryModel`, `@deepseek-ai/dsh-timeline` sync, `inspectCall` trajectory jump, lowered `max-tokens` cap awareness, localized Auto-Review errors & session mode badge (`engines.dsh: ">=0.2.0-rc.2 <0.5.0-0"`) |
| **DeepSeek Harness `0.3.0-rc.x`** | ✅ Verified | `webServer.auth` + `connection.admit()`, `sessionData`, `insertQuote(text, summary)`, `tool/ptc-dispatch`, `todo/write`, `session/title` |
| **DeepSeek Harness `0.2.0 – 0.2.3`** | ✅ Supported | 4-tier session read fallback (`sessionQuery` → `sessions` → `sessionData` → `sessionPersistence`) & 4-tier composer injection fallback |
| **Windows 10/11 (Desktop & Web)** | ✅ Supported | Electron frameless titlebar inset (`44px`), native Windows **`📌 Always-On-Top`** pop-out, zero-privilege Junction install |
| **macOS (Apple Silicon / Intel)** | ✅ Supported | Traffic-light inset (`42px`), `⌥⇧T` & `⌘ + Wheel` zoom, POSIX symlink install |
| **Linux & Mobile / Tablet** | ✅ Supported | Full POSIX support; auto-vertical tree below `768px`, 1-finger pan, 2-finger pinch-zoom, bottom-sheet detail drawer |
| **Dark & Light Themes** | ✅ Adaptive | Follows DSH `--dsw-alias-*` CSS tokens with light/dark contrast tuning |

---

## 📚 Technical Reference (Expandable · Optimized for AI Agents)

<details>
<summary><b>🤖 Machine-Readable Quick Spec (For AI Agents & Automated Evaluators)</b></summary>

> See [**`llms.txt`**](./llms.txt) for full capability triggers & all 19 HTTP API routes, and [**`AGENTS.md`**](./AGENTS.md) for engineering invariants & verification commands.

| Field | Value |
| :--- | :--- |
| **Package / Plugin ID** | `dsh-intent-tree` |
| **Version** | `0.6.1` |
| **DSH Engine Range** | `>=0.2.0-rc.2 <0.5.0-0` |
| **Node.js Engine** | `>=22.0.0` (Pure ESM) |
| **Runtime Dependencies** | `0` (Zero third-party npm packages; optional peer `@deepseek-ai/cordis >=4.0.0 <5.0.0`) |
| **Host Cordis Contract** | `lib/index.js` (`export const inject = []`, lazy optional `ctx.inject` for `sessions`, `sessionQuery`, `sessionData`, `sessionPersistence`, `llm`, `auxiliaryModel`, `connection`, `webServer`) |
| **Client UI Slots** | `client.js` → `shell.overlay`, `conversation.view`, `conversation.input.right` |
| **HTTP API Prefix** | `/dsh-intent-tree/*` (`/health`, `/sessions`, `/tree`, `/turn-raw`, `/analyze`, `/analyze/status`, `/analyze/stop`, `/node/update`, `/pin`, `/import`, `/settings`, `/model-info`, `/errors`, `/popout`, `/popout/topmost`, `/standalone`, `/bridge/stream`, `/bridge/state`, `/bridge/release`) |
| **Storage & Security** | Read-only `.jsonl.zstd` logs; local atomic store `$DSH_HOME/data/dsh-intent-tree/`; zero telemetry; loopback-only 256-bit pop-out tokens |
| **Release Tarball** | `https://github.com/chenlaoer288/dsh-intent-tree/releases/download/v0.6.1/dsh-intent-tree-0.6.1.tgz` |
| **Test Suite** | `npm test` (`14/14` passing via `node --test test/*.test.mjs`) |

</details>

<details>
<summary><b>⌨️ Shortcuts & Ergonomics</b></summary>

| Action | Trigger |
| :--- | :--- |
| Toggle Overlay | `Alt+Shift+T` (macOS: `⌥⇧T`) / floating pill / composer `🌳 树` button |
| Hide / Restore Pill | Click `×` on pill, top-bar visibility toggle, or **right-click** composer `🌳 树` |
| Search / Step Turns / Layered Close | `/` focuses search, `[` / `]` steps turns, `Esc` dismisses modal → drawer → fullscreen → overlay |
| Pan & Anchor Zoom | Drag canvas or wheel pan; `Ctrl + Wheel` (macOS: `⌘ + Wheel`) or `- / +` (`22%–150%`) |
| Orientation & Views | Toggle `⇄ Horizontal / ⇅ Vertical`, `Tree / List`, and `30%–100%` opacity |
| Pop-Out & Fullscreen | `↗ 跨屏浮窗` detaches OS window (Windows `📌 Always-On-Top`); `⛶ 全屏` toggles crisp fullscreen |

</details>

<details>
<summary><b>🏗️ Architecture Diagram & Privacy Guarantees</b></summary>

```mermaid
flowchart LR
  A["dsh-session\nImmutable Event Stream\n(compaction + timeline_tasks)"] -->|Read-Only 4-Tier| B["lib/extractor.js\nTF-IDF Main/Side + Pin Guard\nTask Tree Sync + Health Stats"]
  B --> C["lib/store.js\nAtomic Local Store\n$DSH_HOME/data/dsh-intent-tree"]
  B --> D["lib/analyzer.js\nIsolated Sidecar LLM\n(ctx.llm / auxiliaryModel)"]
  D --> C
  C --> E["lib/index.js\n/dsh-intent-tree/* HTTP API\nLRU Cache + DSH Auth + SSE Bridge"]
  E <--> F["client.js\nOverlay / Native Tab / Vertical\n+ Standalone Pop-Out (mini-react)"]
  F -->|Quote / Draft / inspectCall| G["DSH Composer & Trajectory"]
```

* **Zero Context Pollution**: Opening a session runs zero-token local parsing only; sidecar LLM calls are opt-in and completely isolated from main chat & built-in subagent model settings.
* **Resumable Batching**: 100+ turn sessions persist incrementally every batch (6 turns); stop and resume anytime without burning duplicate tokens.
* **Local-Only Security**: Protected by DSH native auth & same-origin checks; pop-out tokens are loopback-only and never expose DSH master cookies; zero external telemetry.

</details>

---

## 🛠️ Development, Tests & License

```bash
npm test   # Runs all 14 unit & integration tests (node --test test/*.test.mjs)
```

* Issues & feature requests: [GitHub Issues](https://github.com/chenlaoer288/dsh-intent-tree/issues) · Contributor & coding-agent guide: [`AGENTS.md`](./AGENTS.md) · Full release history: [`CHANGELOG.md`](./CHANGELOG.md).

**License**: [MIT](./LICENSE) © 2026 [chenlaoer288](https://github.com/chenlaoer288)
