# AGENTS.md — Coding Agent Guide for `dsh-intent-tree`

This file provides repository context, engineering invariants, and verification commands for AI coding agents working on `dsh-intent-tree`.

For product capabilities, HTTP API endpoints, and installation instructions, see [`llms.txt`](./llms.txt).

## 1. Repository Layout

```text
dsh-intent-tree/
├── lib/
│   ├── index.js        # Cordis host plugin entry, auth policy/guard, 4-tier session reader, LRU cache, HTTP API & SSE bridge
│   ├── extractor.js    # Read-only DSH event parser, TF-IDF mainline/side-branch classifier, official timeline_tasks parser, pin auditor, health radar stats
│   ├── analyzer.js     # Isolated sidecar LLM batch summarizer & compaction auditor, reasoningEffort probe, max-tokens step-down retry, JSON self-healing
│   ├── store.js        # Atomic file store under $DSH_HOME/data/dsh-intent-tree/
│   ├── popout.js       # OS-level standalone floating window launcher & Windows topmost helper
│   └── mini-react.js   # Zero-dependency lightweight React subset for /dsh-intent-tree/standalone
├── client.js           # Browser/Electron UI (shell.overlay, conversation.view, conversation.input.right)
├── cordis.patch.yml    # DSH host Cordis bundle patch
├── scripts/
│   ├── install.mjs     # Cross-platform Desktop + Web installer (Junction on Windows, Symlink on POSIX, or --copy)
│   └── uninstall.mjs   # Uninstaller (--purge-data optional)
├── test/
│   └── intent-tree.test.mjs # Node built-in test suite (node --test)
├── docs/               # banner.svg, icon.png, preview/*.png, preview/v050-workflow.svg
├── screenshots.json    # Marketplace screenshot list (MUST remain raster images only!)
├── llms.txt            # Machine-readable overview & API spec (llmstxt.org format)
├── package.json        # Manifest (zero runtime dependencies, engines.dsh)
└── README.md / README.en.md / CHANGELOG.md
```

## 2. Hard Engineering Invariants

Do NOT violate these constraints when modifying the codebase:

1. **Zero Runtime Dependencies**:
   - Keep `package.json` free of runtime `dependencies` (only optional `@deepseek-ai/cordis` in `peerDependencies`). Everything runs on Node.js `>=22` built-ins and DSH's host React runtime.
2. **Non-Deadlocking Host Injection (`inject = []`)**:
   - In `lib/index.js`, keep `export const inject = []`. Acquire all DSH host services (`sessions`, `sessionQuery`, `sessionData`, `sessionPersistence`, `llm`, `auxiliaryModel`, `connection`, `webServer`) lazily via `ctx.inject([...])` so the plugin boots cleanly across headless, desktop, web, and DSH `0.2.x`–`0.4.x` profiles.
3. **Multi-Version DSH Graceful Fallbacks**:
   - Preserve the 4-tier session read chain (`sessionQuery` → live `sessions` → `sessionData` → `sessionPersistence`) and the 4-tier composer injection chain (`inputActions` → `input.for` → `input.shell` → DOM/clipboard).
   - Never assume DSH `0.4.0`-only services (`ctx.auxiliaryModel`, `slotProps.inspectCall`, `timeline_tree`/`timeline_tasks`) always exist; guard every call with feature detection.
4. **Read-Only Session Logs & Concurrent State Safety**:
   - Never modify DSH's `.jsonl.zstd` session logs or mutate main-chat model/reasoning settings.
   - When background analysis writes summaries back to `store`, ALWAYS re-read latest disk state (`pins`, `lockMainline`, `manualEdit` nodes) before persisting so concurrent user edits are never overwritten.
5. **Authentication & Pop-Out Security**:
   - Keep `createRouteAuthPolicy` and `createGuard` strict: regular requests require DSH admission; `anonymous` bypass is restricted strictly to loopback requests (`127.0.0.1` / `::1`) carrying a valid plugin-minted `popToken`; `POST /popout` MUST reject `popout` tokens.
   - Never leak DSH master auth cookies into pop-out URLs or logs.
6. **Dual Runtime Compatibility for `client.js`**:
   - `client.js` runs both inside DSH's React 19 environment AND inside `/dsh-intent-tree/standalone` via `lib/mini-react.js`. If you use a new React API/hook in `client.js`, verify `lib/mini-react.js` supports it (or add support there).
   - Avoid `transform: scale()` on fullscreen/floating root containers that can cause blurry text on high-DPI Electron displays; keep zoom transforms strictly inside the graph viewport layer.
7. **Marketplace Metadata Compliance (`awesome-dsh-plugin`)**:
   - `screenshots.json` MUST list 1–8 raster images (`png`/`jpg`/`jpeg`/`webp`). Do **NOT** add `.svg` files to `screenshots.json`.
   - Keep `dsh-plugin` topic on GitHub and keep `package.json` `dsh.client` / `dsh.bundle` valid.
8. **Never Disrupt User's Running DSH Desktop Process**:
   - Do not kill or force-restart a running DeepSeek Harness Desktop instance unless explicitly asked by the user.

## 3. Verification Commands

Run syntax checks and the full test suite before every commit or release:

```bash
node --check lib/index.js
node --check lib/extractor.js
node --check lib/analyzer.js
node --check lib/store.js
node --check lib/popout.js
node --check lib/mini-react.js
node --check client.js
node --check scripts/install.mjs
node --check scripts/uninstall.mjs
npm test
```

Expected result: all syntax checks exit `0`, and `npm test` passes **11/11** tests (`0` failures).

## 4. Release Sync Checklist

When bumping the plugin version, update all of these locations together:
- `package.json` (`version`, `dsh.version`, `dsh.install.tarball`)
- `lib/index.js` (`/health` response `version` & `dshCompat`)
- `docs/banner.svg` (version badge)
- `README.md` & `README.en.md` (tarball URL, badges, feature highlights)
- `llms.txt` (version & tarball URL)
- `CHANGELOG.md` (release notes)
- `scripts/sync-marketplaces.mjs` (`DESC_EN` / `DESC_ZH` if major features changed)
- Publish GitHub Release `v<version>` with `dsh-intent-tree-<version>.tgz` attached — `.github/workflows/release-sync-markets.yml` automatically triggers on `release: published` to sync `awesome-dsh-plugin` and `dsh-plugin-radar` (or run `npm run sync:markets` manually).
