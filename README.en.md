<div align="center">

<img src="./docs/banner.svg" alt="dsh-intent-tree banner" width="100%" />

# 🌳 dsh-intent-tree

**Intent & Compaction Audit Workflow Tree Plugin for DeepSeek Harness**

*Turn 100+ turn coding/research sessions into an interactive Mainline vs. Side-Branch summary tree, audit every context compaction for lost user requirements, and quote-inject node summaries straight back into your active chat.*

[简体中文](./README.md) · [Quick Install](#-quick-install) · [Previews](#-previews) · [Compatibility](#-compatibility-matrix) · [Changelog](./CHANGELOG.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-3b6cff.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-10b981.svg)](https://nodejs.org/)
[![DSH](https://img.shields.io/badge/DeepSeek%20Harness-0.2.x%20%7C%200.3.x%20%7C%200.4.x-6366f1.svg)](https://github.com/deepseek-ai/deepseek-harness)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-f59e0b.svg)](#)

</div>

---

## Why `dsh-intent-tree`?

Long-running AI agent sessions (50–200+ turns) inevitably go through multiple rounds of context compaction. Over time:
* Early hard constraints and user intent silently drift or get dropped from compaction summaries.
* Unresolved questions, open choices, and partial tasks get buried thousands of lines back.
* Tangential troubleshooting, reference lookups, and status checks mix linearly into the core project thread.

**`dsh-intent-tree`** solves this without mutating or polluting your conversation:
1. **Per-Turn Structured Summary Cards + 0ms Dual-Layer Cache**: Each node shows *your original task*, *what was done / options produced*, *completion status*, *open issues*, and *relation to the project mainline*. Server-side event-invalidated LRU hot cache + client memory cache make reopening instant (`~3ms` hot API, `0ms` UI reopen) while preserving your exact pan/zoom position.
2. **Automatic Mainline vs. Side-Branch Lanes + Independent Reasoning Effort**: Instant zero-token local TF-IDF + intent classification on open, upgradable on demand via an **independent sidecar LLM** (`ctx.llm.stream()`). Automatically detects each model's native DSH `reasoningEffort` levels — 100% isolated from your main chat and built-in subagents.
3. **Compaction Gate, Fidelity Audit & Pinned Intent Anchors**: Embeds every `compaction/summary` event onto the timeline spine, shows the exact compaction summary + covered turns + reclaimed tokens, and lets you **pin key turns or custom global constraints (`📌`)** that are automatically checked against every compaction summary (both zero-cost local guardrail & sidecar LLM audit) with one-click recall.
4. **Cross-Session Handshake Handoff, Official Task Tree Sync, Context Health Radar & Lossless Verbatim Peek (`v0.4.0` / `v0.5.0`)**:
   - **📦 Handoff Pack + Read-Back Handshake**: One-click structured continuation prompt (mainline goal `G-01`, pinned anchors `C-xx`, official task tree progress, completed milestones, open gaps `Q-xx`, high-severity lost requirements, top files) with optional read-back handshake protocol (`READY` confirmation before acting).
   - **🌿 Official DSH `0.4.0` Task Tree Sync, Segmented Progress Bar & Trajectory Jump**: Reconstructs `@deepseek-ai/dsh-timeline` (`timeline_tree`/`timeline_tasks`) task progress directly from session logs, adds a color-coded segmented status progress bar + elapsed duration in the subbar, one-click **`🎯 Jump to Trajectory`** (`slotProps.inspectCall`), inline node editing (`✏️`), and **`.intent-tree.json` snapshot export/import**.
   - **📈 Context Health & Sawtooth Radar**: Zero-dependency inline SVG chart visualizing per-turn token growth, cache hit rate, tool errors, mainline focus ratio, and compaction fidelity markers (click any bar to jump to that turn).
   - **🔍 Lossless Verbatim Turn Peek**: Expand **`📜 本轮无损原文`** inside any node drawer to inspect verbatim user prompts, Todo snapshots, PTC/tool calls (with Trajectory jump), and full assistant replies, with one-click verbatim Quote recall.
   - **Smart Thinking-Model Retry & Unified 5-Tab Report Center**: Auto-boosts `maxTokens` and steps down `reasoningEffort` on `max-tokens` truncation retries; optionally honors DSH `0.4.0` `ctx.auxiliaryModel`.
5. **Screen-Wide Floating Pop-Out Window + One-Click Fullscreen + Hideable Pill + Vertical Mobile Layout**: Click **`↗ 跨屏浮窗`** to detach into a screen-wide / multi-monitor OS floating window (native Always-On-Top Document PiP on Chrome/Edge Web, toolbar-free `--app` desktop window with Windows **`📌 Always-On-Top`** on Electron Desktop), connected back to DSH via a `<5ms` local SSE bridge so one-click Quote Recall still injects directly into your active DSH composer. Click **`⛶ 全屏`** anywhere for crisp monitor-wide fullscreen (`Esc` to exit). The collapsed floating pill can be hidden cleanly (via the pill's `×`, top-bar `浮标: 显 / 隐`, or right-clicking the composer's `🌳 树` button) while keeping the composer trigger and `Alt+Shift+T` / `⌥⇧T` shortcut ready anytime. Toggle **`⇄ Horizontal / ⇅ Vertical`** layout for phones, tablets, and narrow panes (auto-vertical under `768px`, with 1-finger touch pan, 2-finger pinch-zoom, and mobile bottom-sheet detail drawer).
6. **One-Click & Batch Quote Release (Including Cross-Session)**: Select one or multiple summary nodes (even from another historical session) and inject them directly into your active composer as a native DSH Quote chip or draft block.

---

## 📸 Previews

<img src="./docs/preview/workflow-tree.png" alt="Workflow Tree" width="100%" />
<img src="./docs/preview/compaction-audit.png" alt="Compaction Fidelity Audit" width="100%" />
<img src="./docs/preview/floating-overlay.png" alt="Floating Translucent Overlay" width="100%" />

---

## 💻 Compatibility Matrix

* **OS**: Windows 10/11, macOS (Apple Silicon & Intel), Linux
* **Surfaces**: DeepSeek Harness Desktop (Electron — automatic titlebar safe insets for both Windows window controls and macOS traffic lights) & `dsh web` (browser)
* **Themes**: Automatic Dark & Light theme contrast adaptation
* **DSH Versions**: Verified on `0.4.0-rc.1` (Cordis `4.3.0`, Node `24.22.3`, React 19, `ctx.auxiliaryModel`, `@deepseek-ai/dsh-timeline` sync, `inspectCall` trajectory jump, `engines.dsh: >=0.2.0-rc.2 <0.5.0-0`), `0.3.0-rc.x`, and `0.2.2-rc.5`; graceful fallbacks for `0.2.0-rc.2` ~ `0.4.x`
* **Runtime Dependencies**: Zero third-party npm packages

---

## 🚀 Quick Install

```bash
git clone https://github.com/chenlaoer288/dsh-intent-tree.git
cd dsh-intent-tree

# Cross-platform installer (handles both Desktop Electron & Web profiles with automatic backups)
node scripts/install.mjs --copy
```

Restart DeepSeek Harness after installation, then press **`Alt+Shift+T`** (Windows/Linux) or **`⌥⇧T`** (macOS) to open the floating intent tree.

### Uninstall

```bash
node scripts/uninstall.mjs              # Keep cached trees
node scripts/uninstall.mjs --purge-data # Also delete ~/.dsh/data/dsh-intent-tree
```

## Development & Tests

```bash
npm test
```

## License

[MIT](./LICENSE) © 2026 [chenlaoer288](https://github.com/chenlaoer288)
