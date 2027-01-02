import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { Readable } from "node:stream";

import {
  extractSessionTimeline,
  buildMergedTreeNodes,
  crossBaseName,
  crossDirName,
  auditPinsAgainstCompaction,
  computeContextHealth,
} from "../lib/extractor.js";
import { IntentTreeStore } from "../lib/store.js";
import { extractJsonPayload, resolveSidecarModel, resolveValidReasoningEffort, callSidecarJson } from "../lib/analyzer.js";
import { createIntentTreeRuntime, createRouteAuthPolicy, createGuard } from "../lib/index.js";

function makeSyntheticSessionEvents(cwd = "/Users/dev/auth-service") {
  const t0 = 1764000000000;
  return [
    { type: "request/header", seq: 0, time: t0, data: { header: { config: { provider: "deepseek", model: "deepseek-chat" } }, reason: "initial" } },
    { type: "turn/start", seq: 1, time: t0 + 100, data: { turn: 1 } },
    {
      type: "user/message",
      seq: 2,
      time: t0 + 110,
      surfaceOp: "append",
      data: { id: "m1", role: "user", source: { kind: "user" }, content: [{ type: "text", text: "帮我重构 src/auth/token.ts 的刷新逻辑，要求支持并发锁并且禁止静默吞掉 401 错误。" }] },
    },
    {
      type: "tool/call",
      seq: 3,
      time: t0 + 200,
      data: { turn: 1, step: 1, callId: "c1", name: "edit_file", arguments: JSON.stringify({ path: "src/auth/token.ts" }) },
    },
    {
      type: "assistant/message",
      seq: 4,
      time: t0 + 300,
      surfaceOp: "append",
      data: {
        turn: 1,
        step: 1,
        message: {
          id: "m2",
          role: "assistant",
          source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
          content: [{ type: "text", text: "已完成 src/auth/token.ts 并发刷新锁实现。\n是否需要顺便补充 refresh 失败后的重试退避策略？" }],
        },
        stream: [],
        usage: { inputTokens: 1200, outputTokens: 350, cacheReadTokens: 400 },
      },
    },
    { type: "turn/end", seq: 5, time: t0 + 400, data: { turn: 1, reason: { kind: "completed" } } },

    // Turn 2: side branch detour
    { type: "turn/start", seq: 6, time: t0 + 1000, data: { turn: 2 } },
    {
      type: "user/message",
      seq: 7,
      time: t0 + 1010,
      surfaceOp: "append",
      data: { id: "m3", role: "user", source: { kind: "user" }, content: [{ type: "text", text: "顺便问一下 macOS 和 Windows 下怎么临时设置 HTTP_PROXY 环境变量？" }] },
    },
    {
      type: "assistant/message",
      seq: 8,
      time: t0 + 1100,
      surfaceOp: "append",
      data: {
        turn: 2,
        step: 1,
        message: {
          id: "m4",
          role: "assistant",
          source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
          content: [{ type: "text", text: "macOS 用 `export HTTP_PROXY=...`，PowerShell 用 `$env:HTTP_PROXY=...`。" }],
        },
        stream: [],
      },
    },
    { type: "turn/end", seq: 9, time: t0 + 1200, data: { turn: 2, reason: { kind: "completed" } } },

    // Turn 3: main line with tool error & hard constraint
    { type: "turn/start", seq: 10, time: t0 + 2000, data: { turn: 3 } },
    {
      type: "user/message",
      seq: 11,
      time: t0 + 2010,
      surfaceOp: "append",
      data: { id: "m5", role: "user", source: { kind: "user" }, content: [{ type: "text", text: "给 src/auth/token.ts 加上单元测试，而且必须保证多标签页 BroadcastChannel 同步登出不能丢。" }] },
    },
    {
      type: "tool/call",
      seq: 12,
      time: t0 + 2100,
      data: { turn: 3, step: 1, callId: "c2", name: "run_command", arguments: JSON.stringify({ command: "pnpm test" }) },
    },
    {
      type: "tool/result",
      seq: 13,
      time: t0 + 2200,
      surfaceOp: "append",
      data: {
        turn: 3,
        step: 1,
        message: { id: "m6", role: "tool", source: { kind: "tool", callId: "c2" }, toolCallId: "c2", isError: true, content: [{ type: "text", text: "Vitest failed: BroadcastChannel is not defined" }] },
        error: { name: "ExecError", code: "EXIT_1", reason: "BroadcastChannel mock missing" },
      },
    },
    {
      type: "assistant/message",
      seq: 14,
      time: t0 + 2300,
      surfaceOp: "append",
      data: {
        turn: 3,
        step: 1,
        message: {
          id: "m7",
          role: "assistant",
          source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
          content: [{ type: "text", text: "测试跑挂了，原因是 jsdom 缺少 BroadcastChannel mock。待确认是否改为在 setup.ts 全局 stub。" }],
        },
        stream: [],
      },
    },
    { type: "turn/end", seq: 15, time: t0 + 2400, data: { turn: 3, reason: { kind: "completed" } } },

    // Compaction event shadowing seq 2..14
    { type: "compaction/start", seq: 16, time: t0 + 3000, data: { compactionId: "cmp-1", turn: null } },
    {
      type: "compaction/summary",
      seq: 17,
      time: t0 + 3100,
      data: {
        compactionId: "cmp-1",
        summary: [{ type: "text", text: "目前正在重构 src/auth/token.ts 的刷新并发锁，单元测试尚未完全通过。" }],
        shadowedRange: { start: 2, end: 14 },
        shadowedSeqs: [2, 4, 7, 8, 11, 13, 14],
        shadowedTokenCount: 42800,
        provider: "deepseek",
        model: "deepseek-chat",
      },
    },
    {
      type: "user/message",
      seq: 18,
      time: t0 + 3101,
      surfaceOp: { op: "replace", startSeq: 2, endSeq: 14 },
      data: { id: "m-cmp", role: "user", source: { kind: "compaction" }, content: [{ type: "text", text: "目前正在重构 src/auth/token.ts 的刷新并发锁，单元测试尚未完全通过。" }] },
    },
    { type: "compaction/end", seq: 19, time: t0 + 3102, data: { compactionId: "cmp-1", turn: null } },

    // Turn 4: continuation after compaction
    { type: "turn/start", seq: 20, time: t0 + 4000, data: { turn: 4 } },
    {
      type: "user/message",
      seq: 21,
      time: t0 + 4010,
      surfaceOp: "append",
      data: { id: "m8", role: "user", source: { kind: "user" }, content: [{ type: "text", text: "继续修复 token.ts 的测试失败问题" }] },
    },
    {
      type: "assistant/message",
      seq: 22,
      time: t0 + 4100,
      surfaceOp: "append",
      data: {
        turn: 4,
        step: 1,
        message: {
          id: "m9",
          role: "assistant",
          source: { kind: "model", provider: "deepseek", model: "deepseek-chat" },
          content: [{ type: "text", text: "已修复 token.ts 单元测试并全部通过。" }],
        },
        stream: [],
      },
    },
    { type: "turn/end", seq: 23, time: t0 + 4200, data: { turn: 4, reason: { kind: "completed" } } },
  ];
}

test("cross-OS path helpers handle both POSIX (macOS/Linux) and Windows paths identically", () => {
  assert.equal(crossBaseName("/Users/alice/projects/my-app/"), "my-app");
  assert.equal(crossDirName("/Users/alice/projects/my-app/src/index.ts"), "src");
  assert.equal(crossBaseName("E:\\Workspace\\AuthApp\\"), "AuthApp");
  assert.equal(crossDirName("E:\\Workspace\\AuthApp\\src\\token.ts"), "src");
});

test("extractor parses turns, skips compaction replacement, separates main/side, and flags missed hints", () => {
  const timeline = extractSessionTimeline({
    header: { id: "session-demo-1", cwd: "/Users/dev/auth-service", createdAt: 1764000000000 },
    events: makeSyntheticSessionEvents(),
  });

  assert.equal(timeline.turns.length, 4);
  assert.equal(timeline.compactions.length, 1);
  assert.deepEqual(timeline.compactions[0].coveredTurns, [1, 2, 3]);
  assert.equal(timeline.compactions[0].afterTurn, 3);
  assert.ok(timeline.compactions[0].localMissedHints.some((h) => h.turn === 2));

  const { nodes } = buildMergedTreeNodes(timeline);
  assert.equal(nodes[0].branch, "main");
  assert.equal(nodes[1].branch, "side");
  assert.equal(nodes[1].parentTurn, 1);
  assert.equal(nodes[2].branch, "main");
  assert.ok(nodes[2].openIssues.length >= 1);
  assert.equal(nodes[3].branch, "main");
});

test("extractJsonPayload parses raw JSON, fenced JSON, and commentary-wrapped JSON", () => {
  assert.deepEqual(extractJsonPayload('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJsonPayload('结果如下：\n```json\n{"nodes":[{"turn":1}]}\n```'), { nodes: [{ turn: 1 }] });
  assert.deepEqual(extractJsonPayload('Prefix {"ok": true, "items": [1, 2]} suffix'), { ok: true, items: [1, 2] });
});

test("IntentTreeRuntime handles sidecar LLM analysis, compaction audit, persistence fallback, and HTTP API", async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-intent-tree-test-"));
  try {
    const store = new IntentTreeStore(tmpDir);
    let callCount = 0;

    const mockLlm = {
      listProviders: () => [{ id: "deepseek", name: "DeepSeek" }],
      listModels: async () => [{ provider: "deepseek", id: "deepseek-chat", name: "DeepSeek Chat" }],
      stream: async function* (opts) {
        callCount += 1;
        let replyObj;
        if (opts.system.includes("保真度审计")) {
          replyObj = {
            fidelityScore: 62,
            summaryDigest: "保留了刷新并发锁目标，但遗漏了禁止静默吞 401 和多标签页 BroadcastChannel 登出要求。",
            keptPoints: ["重构 src/auth/token.ts 并发刷新锁"],
            lostRequirements: [
              {
                turn: 3,
                requirement: "必须保证多标签页 BroadcastChannel 同步登出不能丢",
                severity: "high",
                recallPrompt: "请恢复 Turn #3 硬性要求：必须保留多标签页 BroadcastChannel 同步登出机制。",
              },
            ],
            distortionWarnings: ["压缩摘要未提及 401 错误禁止静默吞掉的约束"],
          };
        } else {
          replyObj = {
            updatedMainlineGoal: "重构 auth-service 的 token.ts 并发刷新与多标签页登出机制",
            nodes: [
              { turn: 1, branch: "main", relevance: 96, parentTurn: null, branchTopic: "主线推进", title: "重构 token 并发刷新锁", userTask: "重构 token.ts 刷新逻辑，加并发锁且禁止静默吞 401", didWhat: "完成并发刷新锁，提出是否加退避重试", status: "done", completion: 95, openIssues: ["待确认是否补充失败重试退避"], mainlineRelation: "奠定主线重构核心" },
              { turn: 2, branch: "side", relevance: 22, parentTurn: 1, branchTopic: "环境配置", title: "询问跨平台代理变量", userTask: "询问 macOS/Windows 临时设置 HTTP_PROXY 方法", didWhat: "给出 export 与 $env 命令", status: "exploring", completion: 100, openIssues: [], mainlineRelation: "与主线无关的环境问答" },
              { turn: 3, branch: "main", relevance: 94, parentTurn: 1, branchTopic: "主线推进", title: "补充单测与 BroadcastChannel 约束", userTask: "补充单测并要求保留 BroadcastChannel 同步登出", didWhat: "测试因缺少 BroadcastChannel mock 失败", status: "blocked", completion: 45, openIssues: ["jsdom 缺少 BroadcastChannel mock"], mainlineRelation: "主线测试验证与硬约束" },
              { turn: 4, branch: "main", relevance: 92, parentTurn: 3, branchTopic: "主线推进", title: "修复单测失败", userTask: "继续修复 token.ts 测试失败", didWhat: "测试全部通过", status: "done", completion: 100, openIssues: [], mainlineRelation: "完成主线测试闭环" },
            ],
          };
        }
        yield { type: "text-delta", index: 0, text: JSON.stringify(replyObj) };
        yield { type: "finish", reason: { kind: "stop" } };
      },
    };

    const route = await resolveSidecarModel(mockLlm, { turns: [] }, {});
    assert.deepEqual(route, { provider: "deepseek", model: "deepseek-chat" });

    // Also verifies fallback to sessionPersistence when sessionQuery is absent
    const runtime = createIntentTreeRuntime({
      store,
      getLlm: () => mockLlm,
      getSessions: () => ({ list: () => [], get: () => undefined }),
      getSessionQuery: () => undefined,
      getSessionPersistence: () => ({
        list: async () => [{ header: { id: "session-demo-1", cwd: "/Users/dev/auth-service", createdAt: 1764000000000 }, eventCount: 24 }],
        open: async () => ({
          meta: { id: "session-demo-1", cwd: "/Users/dev/auth-service", createdAt: 1764000000000 },
          read: async () => ({ events: makeSyntheticSessionEvents() }),
          close: async () => {},
        }),
      }),
    });

    const { tree, timeline } = await runtime.getSessionTree("session-demo-1");
    assert.equal(tree.stats.totalTurns, 4);

    const startRes = await runtime.analyzer.startAnalysis({ sessionId: "session-demo-1", timeline, currentTree: tree, mode: "missing" });
    assert.equal(startRes.started, true);

    for (let i = 0; i < 40; i += 1) {
      if (!runtime.analyzer.getStatus("session-demo-1").running) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.equal(runtime.analyzer.getStatus("session-demo-1").phase, "done");
    assert.equal(callCount, 2);

    const { tree: afterTree } = await runtime.getSessionTree("session-demo-1");
    assert.equal(afterTree.stats.llmTurns, 4);
    assert.equal(afterTree.compactions[0].audit.fidelityScore, 62);

    const fakeReq = Object.assign(Readable.from([]), { method: "GET", url: "/dsh-intent-tree/health", headers: { host: "127.0.0.1:3080" } });
    let resStatus = 0;
    let resBody = "";
    await runtime.handleHttp(fakeReq, { writeHead(s) { resStatus = s; }, end(b) { resBody = String(b || ""); } });
    assert.equal(resStatus, 200);
    assert.equal(JSON.parse(resBody).plugin, "dsh-intent-tree");
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("client.js detects Web vs Windows Desktop vs macOS Desktop safely and lays out 100 turns without collisions", () => {
  const code = fs.readFileSync(new URL("../client.js", import.meta.url), "utf8");

  function loadClientInEnv({ userAgent, platform, port }) {
    let loadedSpec = null;
    const sandbox = {
      navigator: { userAgent, platform },
      location: { origin: `http://127.0.0.1:${port}`, port: String(port), pathname: "/", hash: "" },
      window: {
        __ModuleLoader__: { load(spec) { loadedSpec = spec; } },
        location: { origin: `http://127.0.0.1:${port}`, port: String(port), pathname: "/", hash: "" },
        addEventListener() {},
        removeEventListener() {},
      },
      localStorage: { getItem: () => null, setItem: () => {} },
      console, URL, setTimeout, clearTimeout, setInterval, clearInterval,
    };
    vm.runInNewContext(code, sandbox, { filename: "client.js" });
    const mockReact = {
      createElement: () => null, Fragment: Symbol("Fragment"),
      useState: (v) => [typeof v === "function" ? v() : v, () => {}],
      useEffect: () => {}, useCallback: (fn) => fn, useRef: (v) => ({ current: v }), useMemo: (fn) => fn(),
    };
    return loadedSpec.factory((id) => {
      if (id === "react") return mockReact;
      throw new Error("unexpected require: " + id);
    });
  }

  const macDesktop = loadClientInEnv({ userAgent: "Mozilla/5.0 Macintosh Electron/33.0", platform: "MacIntel", port: 43120 });
  assert.equal(macDesktop.__test.detectSurfaceInfo().isMac, true);
  assert.equal(macDesktop.__test.detectSurfaceInfo().isElectron, true);
  assert.equal(macDesktop.__test.detectSurfaceInfo().safeTopPx, 42);
  assert.equal(macDesktop.__test.detectSurfaceInfo().shortcutLabel, "⌥⇧T");

  const webBrowser = loadClientInEnv({ userAgent: "Mozilla/5.0 Chrome/130.0", platform: "Win32", port: 3080 });
  assert.equal(webBrowser.__test.detectSurfaceInfo().isElectron, false);
  assert.equal(webBrowser.__test.detectSurfaceInfo().safeTopPx, 10);

  const registeredSlots = [];
  webBrowser.apply({
    inject() {},
    slots: {
      inject(slotName, fn) { fn(); },
      register(meta) { registeredSlots.push(meta.name + ":" + meta.id); return () => {}; },
    },
  });
  assert.ok(registeredSlots.includes("shell.overlay:dsh-intent-tree-overlay"));
  assert.ok(registeredSlots.includes("conversation.view:intent-tree"));
  assert.ok(registeredSlots.includes("conversation.input.right:dsh-intent-tree-trigger"));

  const nodes = [];
  let lastMain = null;
  for (let i = 1; i <= 100; i += 1) {
    const isSide = i % 4 === 0;
    nodes.push({
      turn: i, branch: isSide ? "side" : "main", relevance: isSide ? 30 : 88,
      parentTurn: lastMain, branchTopic: isSide ? "支线" + (i % 5) : "主线推进",
      title: `任务 #${i}`, userTask: `指令 ${i}`, didWhat: `产出 ${i}`,
      status: "done", completion: 100, openIssues: [],
    });
    if (!isSide) lastMain = i;
  }
  const compactions = [20, 40, 60, 80, 95].map((afterTurn, idx) => ({
    compactionId: "c-" + idx, index: idx + 1, summaryIndex: idx + 1, kind: "summary",
    afterTurn, coveredTurns: [afterTurn - 10, afterTurn], coveredTurnRange: { from: afterTurn - 10, to: afterTurn },
    shadowedTokenCount: 55000, summaryText: "summary " + idx,
  }));

  const layout = webBrowser.__test.computeWorkflowLayout(nodes, compactions, false);
  assert.equal(layout.direction, "horizontal");
  assert.equal(layout.items.length, 105);
  for (let i = 0; i < layout.items.length; i += 1) {
    for (let j = i + 1; j < layout.items.length; j += 1) {
      const a = layout.items[i], b = layout.items[j];
      const overlap = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
      assert.equal(overlap, false);
    }
  }

  // Vertical orientation layout (mobile / tablet / narrow pane) must also lay out 100 turns + 5 compactions with zero collisions
  const vLayout = webBrowser.__test.computeWorkflowLayout(nodes, compactions, false, "vertical");
  assert.equal(vLayout.direction, "vertical");
  assert.equal(vLayout.items.length, 105);
  assert.ok(vLayout.height > vLayout.width, "vertical layout should grow downward (height > width)");
  assert.ok(vLayout.edges.every((e) => e.vertical === true));
  const vMainItems = vLayout.items.filter((it) => it.lane === 0);
  for (let i = 1; i < vMainItems.length; i += 1) {
    assert.ok(vMainItems[i].y > vMainItems[i - 1].y, "vertical mainline items should flow strictly top-to-bottom");
  }
  const vSideItems = vLayout.items.filter((it) => it.lane >= 1);
  assert.ok(vSideItems.length > 0 && vSideItems.every((it) => it.x > vMainItems[0].x), "vertical side branches should fan out to the right");
  for (let i = 0; i < vLayout.items.length; i += 1) {
    for (let j = i + 1; j < vLayout.items.length; j += 1) {
      const a = vLayout.items[i], b = vLayout.items[j];
      const overlap = !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
      assert.equal(overlap, false);
    }
  }
});

test("runtime hot cache avoids redundant session reads and invalidates cleanly on seq/event/force", async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-intent-tree-cache-"));
  try {
    const store = new IntentTreeStore(tmpDir);
    let readCount = 0;
    let liveSeq = 23;
    const runtime = createIntentTreeRuntime({
      store,
      getLlm: () => null,
      getSessions: () => ({
        list: () => [],
        get: (id) => (id === "session-demo-1" ? { id, seq: liveSeq } : undefined),
      }),
      getSessionQuery: () => ({
        readSession: async () => {
          readCount += 1;
          return { header: { id: "session-demo-1", cwd: "/Users/dev/auth-service", createdAt: 1764000000000 }, events: makeSyntheticSessionEvents() };
        },
      }),
    });

    const r1 = await runtime.getSessionTree("session-demo-1");
    assert.equal(readCount, 1);
    assert.equal(r1.fromCache, undefined);

    // Second call with identical live seq must hit RAM cache (0 re-reads!)
    const r2 = await runtime.getSessionTree("session-demo-1");
    assert.equal(readCount, 1);
    assert.equal(r2.fromCache, true);

    // Explicit force bypasses cache
    await runtime.getSessionTree("session-demo-1", { force: true });
    assert.equal(readCount, 2);

    // Advancing live seq automatically invalidates cache
    liveSeq = 28;
    await runtime.getSessionTree("session-demo-1");
    assert.equal(readCount, 3);

    // Event-based manual invalidation also triggers fresh read
    runtime.invalidateSession("session-demo-1");
    await runtime.getSessionTree("session-demo-1");
    assert.equal(readCount, 4);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("extractJsonPayload recovers loose & truncated JSON, reasoningEffort validates safely, and error log persists", async () => {
  // 1. Trailing commas + raw newline inside string
  const loose = '{\n  "fidelityScore": 78,\n  "summaryDigest": "第一行\n第二行",\n  "keptPoints": ["A",],\n}';
  assert.equal(extractJsonPayload(loose).fidelityScore, 78);

  // 2. Truncated mid-stream JSON (like max-tokens cutoff during compaction audit)
  const truncated = '{"fidelityScore": 62, "summaryDigest": "摘要记录了架构", "keptPoints": ["保留核心"], "lostRequirements": [{"turn": 3, "requirement": "禁止吞401", "severity": "high"}, {"turn": 5, "requirement": "被截断到一';
  const recovered = extractJsonPayload(truncated);
  assert.equal(recovered.fidelityScore, 62);
  assert.equal(recovered.keptPoints[0], "保留核心");
  assert.ok(Array.isArray(recovered.lostRequirements) && recovered.lostRequirements.length >= 1);

  // 3. reasoningEffort validation avoids UNSUPPORTED_REASONING_EFFORT
  const mockLlm = {
    resolveModelInfo: async (_p, m) => (
      m === "deepseek-reasoner"
        ? { reasoning: { efforts: [{ id: "low", name: "低" }, { id: "high", name: "高" }], defaultEffort: "low" } }
        : {}
    ),
  };
  assert.equal(await resolveValidReasoningEffort(mockLlm, "deepseek", "deepseek-reasoner", "high"), "high");
  assert.equal(await resolveValidReasoningEffort(mockLlm, "deepseek", "deepseek-reasoner", "invalid"), undefined);
  assert.equal(await resolveValidReasoningEffort(mockLlm, "deepseek", "deepseek-chat", "high"), undefined);

  // 4. Persistent error log store + HTTP endpoints
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-intent-tree-err-"));
  try {
    const store = new IntentTreeStore(tmpDir);
    await store.appendError({
      sessionId: "s-1",
      sessionTitle: "Demo",
      phase: "审计压缩点 #2",
      model: "deepseek/deepseek-reasoner",
      reasoningEffort: "high",
      finishReason: "max-tokens",
      message: "输出达到 max-tokens 上限",
      rawPreview: '{"fidelityScore": 62...',
    });
    const runtime = createIntentTreeRuntime({
      store,
      getLlm: () => null,
      getSessions: () => ({ list: () => [], get: () => undefined }),
      getSessionQuery: () => undefined,
    });
    let st = 0, body = "";
    await runtime.handleHttp(
      Object.assign(Readable.from([]), { method: "GET", url: "/dsh-intent-tree/errors", headers: { host: "127.0.0.1:3080" } }),
      { writeHead(s) { st = s; }, end(b) { body = String(b || ""); } }
    );
    assert.equal(st, 200);
    const parsed = JSON.parse(body);
    assert.equal(parsed.errors.length, 1);
    assert.equal(parsed.errors[0].reasoningEffort, "high");

    await runtime.handleHttp(
      Object.assign(Readable.from([]), { method: "POST", url: "/dsh-intent-tree/errors/clear", headers: { host: "127.0.0.1:3080" } }),
      { writeHead(s) { st = s; }, end(b) { body = String(b || ""); } }
    );
    assert.equal(JSON.parse(body).errors.length, 0);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("standalone popout HTML, mini-react asset, popout token, and SSE quote-release bridge work end-to-end", async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-intent-tree-pop-"));
  try {
    const store = new IntentTreeStore(tmpDir);
    const runtime = createIntentTreeRuntime({
      store,
      getLlm: () => null,
      getSessions: () => ({ list: () => [], get: () => undefined }),
      getSessionQuery: () => undefined,
    });

    const tok = runtime.mintPopoutToken();
    assert.equal(runtime.verifyPopoutToken(tok), true);
    assert.equal(runtime.verifyPopoutToken("bad-token"), false);

    // 1. Standalone HTML page
    let st = 0, headers = {}, html = "";
    await runtime.handleHttp(
      Object.assign(Readable.from([]), {
        method: "GET",
        url: `/dsh-intent-tree/standalone?popToken=${tok}&sessionId=s-1&theme=dark`,
        headers: { host: "127.0.0.1:43120" },
      }),
      { writeHead(s, h) { st = s; headers = h; }, end(b) { html = String(b || ""); } }
    );
    assert.equal(st, 200);
    assert.ok(String(headers["Set-Cookie"] || "").includes("dit_pop_token="));
    assert.ok(html.includes("StandalonePopoutApp"));
    assert.ok(html.includes("/dsh-intent-tree/mini-react.js"));

    // 2. mini-react.js delivery
    let jsStatus = 0, jsBody = "";
    await runtime.handleHttp(
      Object.assign(Readable.from([]), { method: "GET", url: "/dsh-intent-tree/mini-react.js", headers: { host: "127.0.0.1:43120" } }),
      { writeHead(s) { jsStatus = s; }, end(b) { jsBody = String(b || ""); } }
    );
    assert.equal(jsStatus, 200);
    assert.ok(jsBody.includes("__DIT_MINI_REACT__"));

    // 3. SSE host bridge receives release pushed from standalone window
    const frames = [];
    let closeCb = null;
    await runtime.handleHttp(
      Object.assign(Readable.from([]), {
        method: "GET",
        url: "/dsh-intent-tree/bridge/stream?role=host",
        headers: { host: "127.0.0.1:43120" },
        on(ev, fn) { if (ev === "close") closeCb = fn; },
      }),
      {
        writeHead() {},
        write(chunk) { frames.push(String(chunk)); },
        end() {},
      }
    );

    let relStatus = 0, relBody = "";
    const payload = JSON.stringify({ text: "恢复 T12 禁止吞 401", summary: "T12", targetMode: "quote" });
    await runtime.handleHttp(
      Object.assign(Readable.from([payload]), {
        method: "POST",
        url: "/dsh-intent-tree/bridge/release",
        headers: { host: "127.0.0.1:43120" },
      }),
      { writeHead(s) { relStatus = s; }, end(b) { relBody = String(b || ""); } }
    );
    assert.equal(relStatus, 200);
    assert.equal(JSON.parse(relBody).delivered, 1);
    assert.ok(frames.some((f) => f.includes("恢复 T12 禁止吞 401")));
    if (closeCb) closeCb();

    // 4. POST /popout rejects nested popout token with 403 (confirming /popout route is active)
    let nestedStatus = 0, nestedBody = "";
    await runtime.handleHttp(
      Object.assign(Readable.from(["{}"]), {
        method: "POST",
        url: "/dsh-intent-tree/popout",
        headers: { host: "127.0.0.1:43120" },
        __ditAuthKind: "popout",
      }),
      { writeHead(s) { nestedStatus = s; }, end(b) { nestedBody = String(b || ""); } }
    );
    assert.equal(nestedStatus, 403);
    assert.ok(nestedBody.includes("nested popouts"));

    // 5. client.js clears backdrop-filter/opacity in fullscreen, supports hidePill + vertical layout + mobile touch
    const clientSrc = await fsp.readFile(path.resolve("client.js"), "utf8");
    assert.ok(clientSrc.includes(".dit-shell.dit-fullscreen-active"));
    assert.ok(clientSrc.includes("backdrop-filter: none !important"));
    assert.ok(clientSrc.includes("summary: String(summaryLabel || \"\")"));
    assert.ok(!clientSrc.includes("summary: String(summary || \"\")"));
    assert.ok(clientSrc.includes("hidePill"));
    assert.ok(clientSrc.includes(".dit-pill-hide"));
    assert.ok(clientSrc.includes("onCanvasTouchStart"));
    assert.ok(clientSrc.includes("@media (max-width: 768px)"));
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("DSH 0.3.0-rc.2 compatibility: webServer auth policy, connection.admit guard, sessionData fallback, and engines.dsh", async () => {
  const validTok = "a".repeat(64);
  const verify = (t) => t === validTok;
  const authPolicy = createRouteAuthPolicy(verify);

  // 1. DSH 0.3.0 WebAuthRequest uses URL instance + Headers/Record + socket
  assert.equal(authPolicy({
    url: new URL(`http://127.0.0.1:43120/dsh-intent-tree/standalone?popToken=${validTok}`),
    headers: new Headers(),
    socket: { remoteAddress: "127.0.0.1" },
  }), "anonymous");
  assert.equal(authPolicy({
    url: new URL("http://127.0.0.1:43120/dsh-intent-tree/tree?sessionId=s-1"),
    headers: new Headers({ "x-dit-popout-token": validTok }),
    socket: { remoteAddress: "::1" },
  }), "anonymous");
  // POST /popout must NEVER become anonymous even with a valid popToken
  assert.equal(authPolicy({
    url: new URL(`http://127.0.0.1:43120/dsh-intent-tree/popout?popToken=${validTok}`),
    headers: new Headers({ "x-dit-popout-token": validTok }),
    socket: { remoteAddress: "127.0.0.1" },
  }), "required");
  // Non-loopback clients must ALWAYS require full DSH auth
  assert.equal(authPolicy({
    url: new URL(`http://192.168.1.50:43120/dsh-intent-tree/standalone?popToken=${validTok}`),
    headers: new Headers({ "x-dit-popout-token": validTok }),
    socket: { remoteAddress: "192.168.1.50" },
  }), "required");
  // Normal requests without popToken require full DSH auth
  assert.equal(authPolicy({
    url: new URL("http://127.0.0.1:43120/dsh-intent-tree/health"),
    headers: new Headers(),
    socket: { remoteAddress: "127.0.0.1" },
  }), "required");

  // 2. Guard supports DSH 0.3.0 pre-admitted PeerScope AND ctx.connection.admit()
  let admitResult = { peer: { signal: { aborted: false } } };
  const guard = createGuard(() => ({ admit: () => admitResult }), verify);
  const makeMockRes = () => {
    const out = { status: 0, body: "" };
    return {
      out,
      writeHead(s) { out.status = s; },
      end(b) { out.body = String(b || ""); },
    };
  };

  // Pre-admitted peer passes immediately
  const reqPeer = { url: "/dsh-intent-tree/health", method: "GET", headers: { host: "127.0.0.1:43120" }, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(guard(reqPeer, makeMockRes(), { signal: { aborted: false } }), true);
  assert.equal(reqPeer.__ditAuthKind, "dsh");

  // connection.admit returning { peer } passes
  const reqAdmitOk = { url: "/dsh-intent-tree/health", method: "GET", headers: { host: "127.0.0.1:43120" }, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(guard(reqAdmitOk, makeMockRes()), true);
  assert.equal(reqAdmitOk.__ditAuthKind, "dsh");

  // connection.admit returning { rejection: 401 } blocks unauthenticated requests
  admitResult = { rejection: 401 };
  const resDeny = makeMockRes();
  const reqDeny = { url: "/dsh-intent-tree/health", method: "GET", headers: { host: "127.0.0.1:43120" }, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(guard(reqDeny, resDeny), false);
  assert.equal(resDeny.out.status, 401);

  // connection.admit rejecting still allows loopback popout token on non-/popout routes
  const reqPopOk = { url: "/dsh-intent-tree/tree?sessionId=s-1", method: "GET", headers: { host: "127.0.0.1:43120", "x-dit-popout-token": validTok }, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(guard(reqPopOk, makeMockRes()), true);
  assert.equal(reqPopOk.__ditAuthKind, "popout");

  // connection.admit rejecting MUST still block /popout even with popToken
  const resPopDeny = makeMockRes();
  const reqPopDeny = { url: "/dsh-intent-tree/popout", method: "POST", headers: { host: "127.0.0.1:43120", "x-dit-popout-token": validTok }, socket: { remoteAddress: "127.0.0.1" } };
  assert.equal(guard(reqPopDeny, resPopDeny), false);
  assert.equal(resPopDeny.out.status, 401);

  // 3. Tier-3 ctx.sessionData.open() fallback works when sessionQuery & live sessions are absent
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-intent-tree-sd-"));
  try {
    const events = makeSyntheticSessionEvents("/Users/dev/auth-service");
    const runtime = createIntentTreeRuntime({
      store: new IntentTreeStore(tmpDir),
      getLlm: () => null,
      getSessions: () => ({ list: () => [], get: () => undefined }),
      getSessionQuery: () => undefined,
      getSessionData: () => ({
        open: async (id) => ({
          header: { id, cwd: "/Users/dev/auth-service", createdAt: 1764000000000, origin: "user" },
          snapshotEvents: () => events,
        }),
      }),
    });
    const { tree } = await runtime.getSessionTree("session-sd-1");
    assert.equal(tree.nodes.length, 4);
    assert.equal(tree.stats.summaryCompactions, 1);
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }

  // 4. package.json declares engines.dsh & 0.4.1-alpha.1 / 0.4.0-rc.2 targets
  const pkg = JSON.parse(await fsp.readFile(path.resolve("package.json"), "utf8"));
  assert.equal(pkg.dshTarget, "0.4.1-alpha.1");
  assert.ok(
    Array.isArray(pkg.dshTargets)
    && pkg.dshTargets.includes("0.4.1-alpha.1")
    && pkg.dshTargets.includes("0.4.0-rc.2")
    && pkg.dshTargets.includes("0.4.0-rc.1")
    && pkg.dshTargets.includes("0.3.0-rc.4")
  );
  assert.ok(pkg.engines && typeof pkg.engines.dsh === "string" && pkg.engines.dsh.includes("<0.5.0-0"));
  assert.equal(pkg.dsh.version, pkg.version);
});

test("v0.4.0 upgrades: DSH 0.3.0-rc.4 events, pinned intent anchors, compaction guardrail, context health, turn-raw, and handoff pack", async () => {
  const t0 = 1765000000000;
  const rc4Events = [
    { type: "request/header", seq: 0, time: t0, data: { header: { config: { provider: "deepseek", model: "deepseek-chat" } } } },
    { type: "session/title", seq: 1, time: t0 + 10, data: { title: "零停机鉴权网关改造" } },
    { type: "turn/start", seq: 2, time: t0 + 20, data: { turn: 1 } },
    {
      type: "user/message",
      seq: 3,
      time: t0 + 30,
      surfaceOp: "append",
      data: { role: "user", source: { kind: "user" }, content: [{ type: "text", text: "改造网关鉴权模块，绝对不能修改 PostgreSQL 数据库 schema，且必须保持 401 错误透传。" }] },
    },
    {
      type: "tool/ptc-dispatch",
      seq: 4,
      time: t0 + 50,
      data: {
        turn: 1,
        calls: [
          { callId: "ptc-1", name: "edit_file", arguments: JSON.stringify({ path: "src/gateway/auth.ts" }) },
          { callId: "ptc-2", name: "run_tests", input: { command: "npm test" } },
        ],
      },
    },
    {
      type: "workspace/changes",
      seq: 5,
      time: t0 + 60,
      data: { turn: 1, files: ["src/gateway/middleware.ts"] },
    },
    {
      type: "todo/write",
      seq: 6,
      time: t0 + 70,
      data: {
        turn: 1,
        todos: [
          { content: "实现并发刷新互斥锁", status: "completed" },
          { content: "补齐边界 401 集成测试", status: "in_progress" },
        ],
      },
    },
    {
      type: "tool/result",
      seq: 7,
      time: t0 + 80,
      data: {
        turn: 1,
        callId: "ptc-2",
        error: { code: "E_TEST_TIMEOUT", name: "TimeoutError", message: "integration test timed out" },
        message: { toolCallId: "ptc-2", isError: true, content: [{ type: "text", text: "timeout" }] },
      },
    },
    {
      type: "assistant/message",
      seq: 8,
      time: t0 + 90,
      data: {
        turn: 1,
        step: 1,
        message: { role: "assistant", content: [{ type: "text", text: "已完成互斥锁改造，但集成测试出现超时待排查。" }] },
        usage: { inputTokens: 12000, outputTokens: 800, cacheReadTokens: 9000 },
      },
    },
    { type: "turn/end", seq: 9, time: t0 + 100, data: { turn: 1, reason: { kind: "completed" } } },
    { type: "compaction/start", seq: 10, time: t0 + 200, data: { compactionId: "cmp-rc4", turn: 1 } },
    {
      type: "compaction/summary",
      seq: 11,
      time: t0 + 250,
      data: {
        compactionId: "cmp-rc4",
        summary: [{ type: "text", text: "已修改 src/gateway/auth.ts 完成并发互斥锁。" }],
        shadowedRange: { start: 2, end: 9 },
        shadowedSeqs: [2, 3, 4, 8, 9],
        shadowedTokenCount: 11500,
        provider: "deepseek",
        model: "deepseek-chat",
      },
    },
    { type: "compaction/end", seq: 12, time: t0 + 260, data: { compactionId: "cmp-rc4" } },
  ];

  // 1. Extractor captures rc.4 session/title, PTC dispatch, workspace/changes, todo/write, structured tool error
  const tl = extractSessionTimeline({ header: { id: "s-rc4", cwd: "/repo/gateway", createdAt: t0 }, events: rc4Events });
  assert.equal(tl.sessionTitle, "零停机鉴权网关改造");
  assert.equal(tl.turns.length, 1);
  assert.equal(tl.turns[0].tools.length, 2);
  assert.ok(tl.turns[0].tools[0].ptc);
  assert.ok(tl.turns[0].touchedFiles.includes("src/gateway/auth.ts"));
  assert.ok(tl.turns[0].touchedFiles.includes("src/gateway/middleware.ts"));
  assert.equal(tl.turns[0].todos.length, 2);
  assert.ok(tl.turns[0].toolErrors[0].reason.includes("[E_TEST_TIMEOUT]"));

  // 2. HTTP /pin, compaction guardrail missingPins, /turn-raw, and contextHealth
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-intent-tree-v040-"));
  try {
    let capturedAuditPrompt = "";
    const fakeLlm = {
      listProviders: () => [{ id: "deepseek", name: "DeepSeek" }],
      listModels: async () => [{ id: "deepseek-chat", name: "DeepSeek Chat" }],
      stream: async function* (opts) {
        capturedAuditPrompt = String(opts.messages?.[0]?.content?.[0]?.text || "");
        yield {
          type: "text-delta",
          text: JSON.stringify({
            fidelityScore: 58,
            summaryDigest: "摘要仅保留了互斥锁，丢失数据库 schema 约束",
            keptPoints: ["修改 src/gateway/auth.ts 实现互斥锁"],
            lostRequirements: [{ turn: 1, requirement: "禁止修改 PostgreSQL schema", severity: "high", recallPrompt: "请恢复硬约束：禁止修改 PostgreSQL schema" }],
            distortionWarnings: [],
          }),
        };
        yield { type: "finish", reason: { kind: "stop" } };
      },
    };
    const runtime = createIntentTreeRuntime({
      store: new IntentTreeStore(tmpDir),
      getLlm: () => fakeLlm,
      getSessions: () => ({ list: () => [], get: () => undefined }),
      getSessionQuery: () => ({
        listSessions: async () => [],
        readSession: async () => ({ header: { id: "s-rc4", cwd: "/repo/gateway", createdAt: t0 }, events: rc4Events }),
      }),
    });

    // Pin turn 1 + add custom constraint
    const invoke = async (method, url, body) => {
      let status = 0, out = "";
      const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
        method,
        url,
        headers: { host: "127.0.0.1:43120" },
      });
      await runtime.handleHttp(req, { writeHead(s) { status = s; }, end(b) { out = String(b || ""); } });
      return { status, json: JSON.parse(out) };
    };

    const pin1 = await invoke("POST", "/dsh-intent-tree/pin", { sessionId: "s-rc4", action: "toggle-turn", turn: 1 });
    assert.equal(pin1.status, 200);
    assert.equal(pin1.json.tree.title, "零停机鉴权网关改造");
    assert.equal(pin1.json.tree.pins.length, 1);
    assert.equal(pin1.json.tree.nodes[0].pinned, true);

    const pin2 = await invoke("POST", "/dsh-intent-tree/pin", {
      sessionId: "s-rc4",
      action: "add",
      text: "绝对不能修改 PostgreSQL 数据库 schema，且保持零外部依赖",
    });
    assert.equal(pin2.status, 200);
    assert.equal(pin2.json.tree.pins.length, 2);

    // Compaction guardrail deterministically flags missing pin in summary
    const comp = pin2.json.tree.compactions[0];
    assert.ok(Array.isArray(comp.missingPins) && comp.missingPins.length >= 1);
    assert.ok(comp.missingPins.some((mp) => mp.text.includes("PostgreSQL")));

    // Context health telemetry computed accurately
    const ch = pin2.json.tree.contextHealth;
    assert.equal(ch.totalInputTokens, 12000);
    assert.equal(ch.cacheHitRate, 75);
    assert.equal(ch.shadowedTokensTotal, 11500);
    assert.equal(ch.totalTools, 2);
    assert.equal(ch.toolErrorCount, 1);
    assert.equal(ch.turnSeries.length, 1);

    // Sidecar compaction audit receives active pins in prompt
    await runtime.analyzer.startAnalysis({
      sessionId: "s-rc4",
      timeline: tl,
      currentTree: pin2.json.tree,
      mode: "compactions",
    });
    for (let i = 0; i < 40 && runtime.analyzer.getStatus("s-rc4").running; i += 1) {
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.ok(capturedAuditPrompt.includes("PostgreSQL"), "compaction audit prompt should inject active pins");

    // Lossless verbatim turn peek endpoint `/turn-raw`
    const rawResp = await invoke("GET", "/dsh-intent-tree/turn-raw?sessionId=s-rc4&turn=1");
    assert.equal(rawResp.status, 200);
    assert.ok(rawResp.json.raw.userPrompts[0].text.includes("PostgreSQL"));
    assert.equal(rawResp.json.raw.todos.length, 2);
    assert.equal(rawResp.json.raw.tools.length, 2);

    // Verify client.js exports formatHandoffPack and passes an rc.1 QuoteSummary object to insertQuote
    const clientSrc = await fsp.readFile(path.resolve("client.js"), "utf8");
    assert.ok(clientSrc.includes("const quoteSummary = quoteLabel ? { label: quoteLabel, title: quoteLabel, body: payload } : undefined;"));
    assert.ok(clientSrc.includes("input.insertQuote(payload, quoteSummary)"));
    let loadedSpec = null;
    const sandbox = {
      window: { __ModuleLoader__: { load(spec) { loadedSpec = spec; } }, innerWidth: 1440, innerHeight: 900, location: { port: "43120", origin: "http://127.0.0.1:43120" } },
      navigator: { userAgent: "Electron", platform: "Win32" },
      location: { port: "43120", origin: "http://127.0.0.1:43120" },
      localStorage: { getItem: () => null, setItem: () => {} },
      console,
      URL,
      URLSearchParams,
      Map,
      Set,
      Math,
      JSON,
      Date,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    };
    vm.runInNewContext(clientSrc, sandbox);
    const mod = loadedSpec.factory(() => ({ createElement: () => null, Fragment: Symbol(), useState: () => [null, () => {}], useEffect: () => {}, useCallback: (f) => f, useRef: () => ({}), useMemo: (f) => f() }));
    const { tree: finalTree } = await runtime.getSessionTree("s-rc4");
    const handoff = mod.__test.formatHandoffPack(finalTree, { includeSide: true, includeFiles: true, compact: false });
    assert.ok(handoff.includes("跨会话交接包"));
    assert.ok(handoff.includes("不可违背的原意锚点与硬约束"));
    assert.ok(handoff.includes("PostgreSQL"));
    assert.ok(handoff.includes("src/gateway/auth.ts"));
    assert.ok(handoff.includes("补齐边界 401 集成测试"));
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("v0.5.0 upgrades & bugfixes: DSH 0.4.0-rc.1 timeline_tasks + auxiliaryModel, thinking max-tokens auto step-down retry, concurrent pin preservation, import/export, and handshake handoff", async () => {
  // 1. Real bugfix: thinking model exhausting maxTokens on reasoningEffort="max" automatically steps down effort & succeeds on retry
  const seenCalls = [];
  const thinkingLlm = {
    stream: async function* (req) {
      seenCalls.push({ maxTokens: req.maxTokens, reasoningEffort: req.reasoningEffort });
      if (seenCalls.length === 1) {
        yield { type: "reasoning-delta", text: "Deep internal chain of thought that consumes all budget..." };
        yield { type: "finish", reason: { kind: "max-tokens" } };
        return;
      }
      yield { type: "text-delta", text: JSON.stringify({ fidelityScore: 88, summaryDigest: "Recovered cleanly", keptPoints: ["k1"], lostRequirements: [], distortionWarnings: [] }) };
      yield { type: "finish", reason: { kind: "stop" } };
    },
  };
  const recovered = await callSidecarJson(thinkingLlm, {
    provider: "xdpool-global",
    model: "deepseek-v4.1-flash",
    reasoningEffort: "max",
    availableEfforts: [{ id: "off" }, { id: "low" }, { id: "high" }, { id: "max" }],
    system: "sys",
    prompt: "audit",
    maxTokens: 6144,
  });
  assert.equal(recovered.fidelityScore, 88);
  assert.equal(seenCalls.length, 2);
  assert.ok(seenCalls[0].maxTokens >= 16384, "high/max reasoning effort should auto-boost initial maxTokens");
  assert.notEqual(seenCalls[1].reasoningEffort, "max", "retry after max-tokens should step down reasoningEffort");

  // And if both attempts exhaust max-tokens with no visible text, rawPreview captures thinking stats instead of empty string
  const alwaysStarveLlm = {
    stream: async function* () {
      yield { type: "reasoning-delta", text: "still thinking endlessly..." };
      yield { type: "finish", reason: { kind: "max-tokens" } };
    },
  };
  await assert.rejects(
    () => callSidecarJson(alwaysStarveLlm, { provider: "p", model: "m", reasoningEffort: "max", system: "s", prompt: "p", noRetry: true }),
    (err) => err.finishReason === "max-tokens" && err.rawPreview.includes("思考过程")
  );

  // 2. DSH 0.4.0 auxiliaryModel preference honored when user selects Auto model
  const auxLlm = {
    listProviders: () => [{ id: "aux-prov", name: "Aux" }, { id: "other", name: "Other" }],
    listModels: async (pid) => pid === "aux-prov" ? [{ id: "aux-fast", name: "Aux Fast" }] : [{ id: "deepseek-chat", name: "DS" }],
  };
  const fakeAux = { config: { model: { get: () => ({ provider: "aux-prov", model: "aux-fast" }) } } };
  const picked = await resolveSidecarModel(auxLlm, { turns: [] }, {}, {}, fakeAux);
  assert.deepEqual(picked, { provider: "aux-prov", model: "aux-fast" });

  // 3. Official @deepseek-ai/dsh-timeline tool reconstruction + segmented statusCounts + elapsedMs + firstToolCallId + import + concurrent pin preservation
  const t0 = 1766000000000;
  const events040 = [
    { type: "turn/start", seq: 1, time: t0, data: { turn: 1 } },
    { type: "user/message", seq: 2, time: t0 + 500, data: { role: "user", source: { kind: "user" }, content: [{ type: "text", text: "搭建任务树并完成认证改造" }] } },
    { type: "tool/call", seq: 3, time: t0 + 1000, data: { turn: 1, callId: "call-tl-1", name: "timeline_tree", arguments: JSON.stringify({ action: "start", id: "tt-1", title: "认证系统升级" }) } },
    {
      type: "tool/call",
      seq: 4,
      time: t0 + 2000,
      data: {
        turn: 1,
        callId: "call-tl-2",
        name: "timeline_tasks",
        arguments: JSON.stringify({
          tree: "tt-1",
          tasks: [
            { id: "a", title: "刷新锁改造", status: "completed", weight: 2 },
            { id: "b", title: "补充回归测试", status: "in_progress", weight: 1 },
            { id: "c", title: "等待运维密钥", status: "blocked", weight: 1 },
          ],
        }),
      },
    },
    { type: "assistant/message", seq: 5, time: t0 + 65000, data: { turn: 1, step: 1, message: { content: [{ type: "text", text: "已完成刷新锁改造，待补测试与密钥。" }] }, usage: { inputTokens: 8000, outputTokens: 400, cacheReadTokens: 6000 } } },
    { type: "turn/end", seq: 6, time: t0 + 66000, data: { turn: 1, reason: { kind: "completed" } } },
  ];

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dsh-intent-tree-v050-"));
  try {
    let releaseLlm;
    const slowLlm = {
      listProviders: () => [{ id: "deepseek", name: "DeepSeek" }],
      listModels: async () => [{ id: "deepseek-chat", name: "DS" }],
      stream: async function* () {
        await new Promise((r) => { releaseLlm = r; });
        yield {
          type: "text-delta",
          text: JSON.stringify({
            updatedMainlineGoal: "",
            nodes: [{ turn: 1, branch: "main", relevance: 95, parentTurn: null, branchTopic: "主线推进", title: "认证改造首轮", userTask: "搭建任务树并完成认证改造", didWhat: "完成刷新锁改造", status: "partial", completion: 70, openIssues: ["待补测试"], mainlineRelation: "主线核心" }],
          }),
        };
        yield { type: "finish", reason: { kind: "stop" } };
      },
    };
    const runtime = createIntentTreeRuntime({
      store: new IntentTreeStore(tmpDir),
      getLlm: () => slowLlm,
      getSessions: () => ({ list: () => [], get: () => undefined }),
      getSessionQuery: () => ({
        listSessions: async () => [],
        readSession: async () => ({ header: { id: "s-040", cwd: "/repo/auth", createdAt: t0 }, events: events040 }),
      }),
    });

    const invoke = async (method, url, body) => {
      let status = 0, out = "";
      const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
        method,
        url,
        headers: { host: "127.0.0.1:43120" },
      });
      await runtime.handleHttp(req, { writeHead(s) { status = s; }, end(b) { out = String(b || ""); } });
      return { status, json: JSON.parse(out) };
    };

    const initial = await invoke("GET", "/dsh-intent-tree/tree?sessionId=s-040");
    assert.equal(initial.status, 200);
    const tr = initial.json.tree;
    assert.equal(tr.officialTaskTrees.length, 1);
    assert.equal(tr.officialTaskTrees[0].title, "认证系统升级");
    assert.equal(tr.officialTaskTrees[0].progressPct, 50); // weight 2 / (2+1+1) = 50%
    assert.equal(tr.officialTaskTrees[0].blocked, 1);
    assert.equal(tr.nodes[0].firstToolCallId, "call-tl-1");
    assert.ok(tr.contextHealth.elapsedMs >= 65000);
    assert.ok(tr.contextHealth.statusCounts);

    // Start background analysis, add a pin CONCURRENTLY, then let analysis finish -> pin MUST NOT be lost!
    await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-040", mode: "missing" });
    await new Promise((r) => setTimeout(r, 20));
    await invoke("POST", "/dsh-intent-tree/pin", { sessionId: "s-040", action: "add", text: "并发添加的硬约束绝不能被分析覆盖" });
    if (releaseLlm) releaseLlm();
    for (let i = 0; i < 40 && runtime.analyzer.getStatus("s-040").running; i += 1) {
      await new Promise((r) => setTimeout(r, 15));
    }
    const afterBg = await invoke("GET", "/dsh-intent-tree/tree?sessionId=s-040");
    assert.equal(afterBg.json.tree.nodes[0].source, "llm");
    assert.ok(afterBg.json.tree.pins.some((p) => p.text.includes("并发添加的硬约束")));

    // Snapshot import endpoint merges pins & manual edits safely
    const imp = await invoke("POST", "/dsh-intent-tree/import", {
      sessionId: "s-040",
      snapshot: {
        mainlineGoal: "导入锁定的核心主线",
        lockMainline: true,
        pins: [{ turn: null, text: "导入的不可违背规范" }],
        nodes: [{ turn: 1, title: "导入修正标题", branch: "main", manualEdit: true, source: "llm", didWhat: "导入结论" }],
      },
    });
    assert.equal(imp.status, 200);
    assert.equal(imp.json.tree.mainlineGoal, "导入锁定的核心主线");
    assert.equal(imp.json.tree.nodes[0].title, "导入修正标题");
    assert.equal(imp.json.tree.pins.length, 2);

    // Handshake handoff pack includes official task tree + numbered constraints/gaps + READY protocol
    const clientSrc = await fsp.readFile(path.resolve("client.js"), "utf8");
    let loadedSpec = null;
    const sandbox = {
      window: { __ModuleLoader__: { load(spec) { loadedSpec = spec; } }, innerWidth: 1440, innerHeight: 900, location: { port: "43120", origin: "http://127.0.0.1:43120" } },
      navigator: { userAgent: "Electron", platform: "Win32" },
      location: { port: "43120", origin: "http://127.0.0.1:43120" },
      localStorage: { getItem: () => null, setItem: () => {} },
      console, URL, URLSearchParams, Map, Set, Math, JSON, Date, setTimeout, clearTimeout, setInterval, clearInterval,
    };
    vm.runInNewContext(clientSrc, sandbox);
    const mod = loadedSpec.factory(() => ({ createElement: () => null, Fragment: Symbol(), useState: () => [null, () => {}], useEffect: () => {}, useCallback: (f) => f, useRef: () => ({}), useMemo: (f) => f() }));
    const hs = mod.__test.formatHandoffPack(imp.json.tree, { handshake: true, includeFiles: true });
    assert.ok(hs.includes("C-01"));
    assert.ok(hs.includes("认证系统升级"));
    assert.ok(hs.includes("回读握手协议"));
    assert.ok(hs.includes("READY"));
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("v0.5.1 upgrades: DSH 0.4.1-alpha.1 & 0.4.0-rc.2 Cordis 4.3.1 fiber guard, lowered max-tokens cap, auto-review localization & session mode", async () => {
  const { apply } = await import("../lib/index.js");
  const { callSidecarJson } = await import("../lib/analyzer.js");

  // 1. Cordis 4.3.1-alpha.1 fiber liveness & FiberError('NOT_LIVE'|'DISPOSED') guard + no false bail
  let registeredListener = null;
  const mockCtxNotLive = {
    fiber: { id: 1, isLive: true, isDisposed: false },
    inject(deps, cb) {
      if (deps.includes("sessions") && deps.length === 1) {
        cb({
          fiber: { id: 2, isLive: true, isDisposed: false },
          sessions: { get: () => null },
          on(ev, fn) {
            if (ev === "session/event") registeredListener = fn;
            return () => {};
          },
          effect() {
            const err = new Error("fiber is not live");
            err.code = "NOT_LIVE";
            throw err;
          },
        });
      } else if (deps.includes("webServer")) {
        // Inactive fiber must be silently skipped without throwing
        cb({
          fiber: { id: 3, isLive: false, isDisposed: true },
          webServer: { register() { throw new Error("should not run on disposed fiber"); } },
        });
      }
    },
  };
  assert.doesNotThrow(() => apply(mockCtxNotLive, {}));
  assert.equal(typeof registeredListener, "function");
  // Cordis 4.3.1 bail rule: event listeners MUST return undefined (never false)
  assert.equal(registeredListener({ id: "s1", header: { origin: "subagent" } }, { type: "turn/end" }), undefined);
  assert.equal(registeredListener({ id: "s1", header: {} }, { type: "turn/end" }), undefined);

  // 2. DSH 0.4.1-alpha.1 session mode, Auto-Review sibling deduplication, and lowered max-tokens cap
  const snapshot = {
    header: { id: "s-041", cwd: "/repo/demo", createdAt: 1735500000000 },
    events: [
      { seq: 1, time: 1735500001000, type: "agent-preset/selected", data: { preset: "ptc" } },
      { seq: 2, time: 1735500002000, type: "turn/start", data: { turn: 1 } },
      { seq: 3, time: 1735500003000, type: "user/message", data: { content: [{ type: "text", text: "部署服务并写入配置文件" }] } },
      { seq: 4, time: 1735500004000, type: "tool/call", data: { turn: 1, callId: "c1", name: "bash", arguments: '{"command":"rm -rf /tmp/x"}' } },
      { seq: 5, time: 1735500005000, type: "tool/call", data: { turn: 1, callId: "c2", name: "write", arguments: '{"path":"a.txt"}' } },
      { seq: 6, time: 1735500006000, type: "tool/result", data: { turn: 1, callId: "c1", error: { code: "AUTO_REVIEW_DENIED", message: "blocked by policy" } } },
      { seq: 7, time: 1735500007000, type: "tool/result", data: { turn: 1, callId: "c2", error: { code: "AUTO_REVIEW_STOPPED", message: "sibling stopped" } } },
      {
        seq: 8,
        time: 1735500008000,
        type: "assistant/attempt",
        data: { turn: 1, finishReason: { kind: "max-tokens", maxTokens: 3072 } },
      },
      {
        seq: 9,
        time: 1735500009000,
        type: "assistant/message",
        data: {
          turn: 1,
          step: 1,
          message: { content: [{ type: "text", text: "执行受限并触达下调上限" }] },
          usage: { inputTokens: 12000, outputTokens: 3072, cacheReadTokens: 8000 },
        },
      },
      { seq: 10, time: 1735500010000, type: "turn/end", data: { turn: 1, reason: { kind: "max-tokens", maxTokens: 3072 } } },
    ],
  };

  const tl = extractSessionTimeline(snapshot);
  assert.deepEqual(tl.sessionMode, { id: "ptc", label: "智能体模式" });
  assert.equal(tl.turns[0].maxTokensLoweredCap, 3072);
  assert.equal(tl.turns[0].toolErrors.length, 2);
  assert.ok(tl.turns[0].toolErrors[0].reason.includes("自动权限审查拒绝执行"));
  assert.equal(tl.turns[0].toolErrors[1].stoppedByReview, true);

  const built = buildMergedTreeNodes(tl);
  assert.equal(built.nodes[0].maxTokensLoweredCap, 3072);
  assert.ok(built.nodes[0].openIssues.some((s) => s.includes("3072")));
  // Primary error count should be 1 (excluding sibling AUTO_REVIEW_STOPPED)
  assert.ok(built.nodes[0].openIssues.some((s) => s.includes("有 1 次工具执行失败") && s.includes("自动权限审查拒绝执行")));

  const health = computeContextHealth(tl.turns, tl.compactions, built.nodes);
  assert.equal(health.toolErrorCount, 1);
  assert.equal(health.truncatedTurnsCount, 1);
  assert.equal(health.turnSeries[0].loweredCap, 3072);

  // 3. callSidecarJson respects lowered maxTokens cap on smart retry (DSH 0.4.1)
  const observedCalls = [];
  const fakeLlm = {
    async *stream(opts) {
      observedCalls.push({ maxTokens: opts.maxTokens, reasoningEffort: opts.reasoningEffort });
      if (observedCalls.length === 1) {
        yield { type: "reasoning-delta", text: "thinking..." };
        yield { type: "finish", reason: { kind: "max-tokens", maxTokens: 4096 } };
      } else {
        yield { type: "text-delta", text: '{"ok":true}' };
        yield { type: "finish", reason: { kind: "stop" } };
      }
    },
  };
  const res = await callSidecarJson(fakeLlm, {
    provider: "p",
    model: "m",
    system: "s",
    prompt: "p",
    reasoningEffort: "max",
    availableEfforts: [{ id: "low" }, { id: "max" }],
  });
  assert.deepEqual(res, { ok: true });
  assert.equal(observedCalls.length, 2);
  assert.equal(observedCalls[1].reasoningEffort, "low");
  assert.equal(observedCalls[1].maxTokens, 4096);
});

test("v0.6.0 upgrades: 4-tab Settings Center schema, reset, granular automation, 5-language i18n & 13-term glossary", async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dit-v060-"));
  try {
    const store = new IntentTreeStore(tmpDir);
    const runtime = createIntentTreeRuntime({
      store,
      getSessions: () => null,
      getSessionQuery: () => null,
      getSessionData: () => null,
      getSessionPersistence: () => null,
      getLlm: () => null,
      getAuxiliaryModel: () => null,
    });

    const invoke = async (method, urlPath, body) => {
      const req = {
        method,
        url: urlPath,
        headers: { host: "127.0.0.1:43120" },
        async *[Symbol.asyncIterator]() {
          if (body !== undefined) yield Buffer.from(JSON.stringify(body), "utf8");
        },
      };
      let status = 200;
      let raw = "";
      const res = {
        writeHead(s) { status = s; },
        end(chunk) { if (chunk) raw += String(chunk); },
      };
      await runtime.handleHttp(req, res);
      return { status, json: raw ? JSON.parse(raw) : null };
    };

    // 1. /health reports 0.6.1, supportedLanguages, and defaultSettings
    const h = await invoke("GET", "/dsh-intent-tree/health");
    assert.equal(h.status, 200);
    assert.equal(h.json.version, "0.6.1");
    assert.deepEqual(h.json.supportedLanguages, ["auto", "zh-CN", "zh-TW", "en", "ja", "ko"]);
    assert.equal(h.json.settings.language, "auto");
    assert.equal(h.json.settings.showFloatingPill, true);
    assert.equal(h.json.settings.showTermTooltips, true);

    // 2. POST /settings persists granular language, layout/visibility, and split automation controls
    const upd = await invoke("POST", "/dsh-intent-tree/settings", {
      language: "ja",
      batchSize: 8,
      autoAnalyzeOnTurnEnd: false,
      autoAuditOnCompaction: true,
      autoAnalyzeDebounceMs: 3500,
      autoFollowActiveSession: false,
      popoutAlwaysOnTop: false,
      defaultHandoffHandshake: false,
      defaultViewMode: "list",
      defaultDirection: "vertical",
      defaultOverlayMode: "half",
      defaultOpacity: 0.78,
      showFloatingPill: false,
      showInputTrigger: false,
      showSubbar: false,
      showSegmentedProgress: false,
      showSessionModeBadge: false,
      showCompactionNodes: false,
      showPruneMarkers: true,
      showSideBranches: false,
      showCardQuickRecall: false,
      showNodeMeta: false,
      compactToolbar: true,
      showTermTooltips: false,
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.json.settings.language, "ja");
    assert.equal(upd.json.settings.autoAnalyzeOnTurnEnd, false);
    assert.equal(upd.json.settings.autoAuditOnCompaction, true);
    assert.equal(upd.json.settings.autoAnalyzeDebounceMs, 3500);
    assert.equal(upd.json.settings.showSideBranches, false);
    assert.equal(upd.json.settings.compactToolbar, true);
    assert.equal(upd.json.settings.defaultOpacity, 0.78);

    // 3. Invalid enum/out-of-range values clamp safely & reset restores defaults
    const clamped = await invoke("POST", "/dsh-intent-tree/settings", {
      language: "invalid-lang",
      batchSize: 999,
      autoAnalyzeDebounceMs: 10,
      defaultOpacity: 0.05,
    });
    assert.equal(clamped.json.settings.language, "auto");
    assert.equal(clamped.json.settings.batchSize, 16);
    assert.equal(clamped.json.settings.autoAnalyzeDebounceMs, 500);
    assert.equal(clamped.json.settings.defaultOpacity, 0.3);

    const resetRes = await invoke("POST", "/dsh-intent-tree/settings", { reset: true });
    assert.equal(resetRes.json.settings.language, "auto");
    assert.equal(resetRes.json.settings.showFloatingPill, true);
    assert.equal(resetRes.json.settings.compactToolbar, false);
    assert.equal(resetRes.json.settings.autoAuditOnCompaction, false);

    // 4. Client i18n auto locale detection + all 5 languages + 13-term glossary completeness
    const clientSrc = await fsp.readFile(path.resolve("client.js"), "utf8");
    let loadedSpec = null;
    const sandbox = {
      window: { __ModuleLoader__: { load(spec) { loadedSpec = spec; } }, innerWidth: 1440, innerHeight: 900, location: { port: "43120", origin: "http://127.0.0.1:43120" } },
      navigator: { userAgent: "Electron", platform: "Win32", language: "en-US", languages: ["en-US"] },
      location: { port: "43120", origin: "http://127.0.0.1:43120" },
      localStorage: { getItem: () => null, setItem: () => {} },
      console, URL, URLSearchParams, Map, Set, Math, JSON, Date, setTimeout, clearTimeout, setInterval, clearInterval,
    };
    vm.runInNewContext(clientSrc, sandbox);
    const mod = loadedSpec.factory(() => ({
      createElement: () => null,
      Fragment: Symbol(),
      useState: (v) => [typeof v === "function" ? v() : v, () => {}],
      useEffect: () => {},
      useCallback: (f) => f,
      useRef: () => ({}),
      useMemo: (f) => f(),
    }));

    const { resolveEffectiveLocale, createTranslator, GLOSSARY_TERMS, SUPPORTED_LANGS } = mod.__test;
    assert.equal(SUPPORTED_LANGS.length, 6);
    assert.equal(resolveEffectiveLocale("auto", "en-US"), "en");
    assert.equal(resolveEffectiveLocale("auto", "zh-TW"), "zh-TW");
    assert.equal(resolveEffectiveLocale("auto", "zh-HK"), "zh-TW");
    assert.equal(resolveEffectiveLocale("auto", "zh-CN"), "zh-CN");
    assert.equal(resolveEffectiveLocale("auto", "ja-JP"), "ja");
    assert.equal(resolveEffectiveLocale("auto", "ko-KR"), "ko");

    const locales = ["zh-CN", "zh-TW", "en", "ja", "ko"];
    for (const loc of locales) {
      const tr = createTranslator(loc);
      assert.equal(tr.locale, loc);
      assert.ok(tr("brand").length > 0);
      assert.ok(tr("btn.settings").length > 0);
      assert.ok(tr("settings.tab.glossary").length > 0);
      assert.ok(tr("settings.opt.showSideBranches").length > 0);
      assert.ok(tr("settings.opt.autoAuditOnCompaction").length > 0);
    }

    assert.ok(GLOSSARY_TERMS.length >= 13);
    for (const term of GLOSSARY_TERMS) {
      for (const loc of locales) {
        assert.ok(term[loc] && term[loc].term && term[loc].summary && term[loc].detail, `Missing ${loc} glossary for ${term.id}`);
      }
    }
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});

test("v0.6.1 upgrades: incrementalOnly prevents re-auditing compactions & re-summarizing turns; standalone full re-audit options", async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "dit-v061-"));
  try {
    const store = new IntentTreeStore(tmpDir);
    let events = [
      { seq: 1, time: 1736000001000, type: "turn/start", data: { turn: 1 } },
      { seq: 2, time: 1736000002000, type: "user/message", data: { content: [{ type: "text", text: "搭建 API 网关并启用鉴权" }] } },
      { seq: 3, time: 1736000003000, type: "assistant/message", data: { turn: 1, step: 1, message: { content: [{ type: "text", text: "已创建网关路由与 JWT 中间件" }] } } },
      { seq: 4, time: 1736000004000, type: "turn/end", data: { turn: 1, reason: { kind: "stop" } } },
      {
        seq: 5,
        time: 1736000005000,
        type: "compaction/summary",
        data: { compactionId: "cmp-1", summary: "已搭建 API 网关并实现 JWT 鉴权", shadowedTokenCount: 15000 },
      },
      { seq: 6, time: 1736000006000, type: "turn/start", data: { turn: 2 } },
      { seq: 7, time: 1736000007000, type: "user/message", data: { content: [{ type: "text", text: "补充速率限制与审计日志" }] } },
      { seq: 8, time: 1736000008000, type: "assistant/message", data: { turn: 2, step: 1, message: { content: [{ type: "text", text: "已加入限流器与审计写入" }] } } },
      { seq: 9, time: 1736000009000, type: "turn/end", data: { turn: 2, reason: { kind: "stop" } } },
    ];

    const llmCalls = [];
    const fakeLlm = {
      listProviders: () => [{ id: "p", name: "MockP" }],
      listModels: async () => [{ provider: "p", id: "m", name: "MockM" }],
      async *stream(opts) {
        const msgContent = opts?.messages?.[0]?.content;
        const prompt = Array.isArray(msgContent)
          ? msgContent.map((b) => String(b?.text || "")).join("\n")
          : String(msgContent || "");
        const isCompAudit = prompt.includes("fidelityScore") || String(opts?.system || "").includes("保真度");
        llmCalls.push({ kind: isCompAudit ? "compaction" : "turns", prompt });
        if (isCompAudit) {
          yield {
            type: "text-delta",
            text: JSON.stringify({
              fidelityScore: 92,
              summaryDigest: "保留了核心网关与鉴权要求",
              keptPoints: ["API 网关", "JWT 鉴权"],
              lostRequirements: [],
              distortionWarnings: [],
            }),
          };
        } else {
          const turnMatches = [...prompt.matchAll(/=== Turn #(\d+)/g)].map((m) => Number(m[1]));
          yield {
            type: "text-delta",
            text: JSON.stringify({
              nodes: turnMatches.map((tn) => ({
                turn: tn,
                branch: "main",
                branchTopic: "主线推进",
                relevance: 95,
                title: `LLM 提炼轮次 #${tn}`,
                userTask: `需求 #${tn}`,
                didWhat: `已完成 #${tn}`,
                status: "done",
                completion: 100,
                openIssues: [],
                mainlineRelation: "推进主线",
              })),
            }),
          };
        }
        yield { type: "finish", reason: { kind: "stop" } };
      },
    };

    const runtime = createIntentTreeRuntime({
      store,
      getSessions: () => ({
        get: (id) => id === "s-inc" ? ({
          id: "s-inc",
          header: { id: "s-inc", cwd: "/repo/inc", createdAt: 1736000000000 },
          snapshotEvents: () => events,
        }) : null,
      }),
      getSessionQuery: () => null,
      getSessionData: () => null,
      getSessionPersistence: () => null,
      getLlm: () => fakeLlm,
      getAuxiliaryModel: () => null,
    });

    const invoke = async (method, urlPath, body) => {
      const req = {
        method,
        url: urlPath,
        headers: { host: "127.0.0.1:43120" },
        async *[Symbol.asyncIterator]() {
          if (body !== undefined) yield Buffer.from(JSON.stringify(body), "utf8");
        },
      };
      let status = 200;
      let raw = "";
      const res = { writeHead(s) { status = s; }, end(chunk) { if (chunk) raw += String(chunk); } };
      await runtime.handleHttp(req, res);
      return { status, json: raw ? JSON.parse(raw) : null };
    };

    const waitDone = async () => {
      for (let i = 0; i < 60; i += 1) {
        const st = await invoke("GET", "/dsh-intent-tree/analyze/status?sessionId=s-inc");
        if (!st.json.status.running) return st.json.status;
        await new Promise((r) => setTimeout(r, 15));
      }
      throw new Error("analysis timeout");
    };

    // Default settings have incrementalOnly=true and showReauditAllBtn=false
    const h0 = await invoke("GET", "/dsh-intent-tree/health");
    assert.equal(h0.json.settings.incrementalOnly, true);
    assert.equal(h0.json.settings.showReauditAllBtn, false);

    // 1. turns-missing summarizes ONLY the 2 unsummarized turns (and 0 compactions!)
    const r1 = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "turns-missing" });
    assert.equal(r1.json.started, true);
    assert.equal(r1.json.status.turnsTotal, 2);
    assert.equal(r1.json.status.compactionsTotal, 0);
    await waitDone();
    assert.equal(llmCalls.length, 1);
    assert.equal(llmCalls[0].kind, "turns");

    // 2. Repeating turns-missing spends 0 LLM calls and returns alreadyComplete=true
    const r1Again = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "turns-missing" });
    assert.equal(r1Again.json.started, false);
    assert.equal(r1Again.json.alreadyComplete, true);
    assert.equal(llmCalls.length, 1);

    // 3. compactions-missing audits ONLY the 1 unaudited compaction (and 0 turns!)
    const r2 = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "compactions-missing" });
    assert.equal(r2.json.started, true);
    assert.equal(r2.json.status.compactionsTotal, 1);
    assert.equal(r2.json.status.turnsTotal, 0);
    await waitDone();
    assert.equal(llmCalls.length, 2);
    assert.equal(llmCalls[1].kind, "compaction");

    // 4. Repeating compactions-missing OR default mode="compactions" (with incrementalOnly=true) spends 0 LLM calls!
    const r2AgainA = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "compactions-missing" });
    assert.equal(r2AgainA.json.alreadyComplete, true);
    const r2AgainB = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "compactions" });
    assert.equal(r2AgainB.json.alreadyComplete, true);
    assert.equal(llmCalls.length, 2);

    // 5. Trailing non-content event shifts Turn 2's endSeq + new Turn 3 + new Compaction #2 arrive:
    //    Finished LLM Turn 1 & Turn 2 MUST remain source==="llm" (not invalidated by endSeq drift!),
    //    and Compaction #1 MUST retain its cached audit!
    events = [
      ...events,
      { seq: 10, time: 1736000010000, type: "workspace/changes", data: { turn: 2, files: ["rate-limit.js"] } },
      {
        seq: 11,
        time: 1736000011000,
        type: "compaction/summary",
        data: { compactionId: "cmp-2", summary: "补充了速率限制与审计日志", shadowedTokenCount: 22000 },
      },
      { seq: 12, time: 1736000012000, type: "turn/start", data: { turn: 3 } },
      { seq: 13, time: 1736000013000, type: "user/message", data: { content: [{ type: "text", text: "补充监控告警指标" }] } },
      { seq: 14, time: 1736000014000, type: "assistant/message", data: { turn: 3, step: 1, message: { content: [{ type: "text", text: "已接入 Prometheus 指标" }] } } },
      { seq: 15, time: 1736000015000, type: "turn/end", data: { turn: 3, reason: { kind: "stop" } } },
    ];

    const tFresh = await invoke("GET", "/dsh-intent-tree/tree?sessionId=s-inc&force=1");
    assert.equal(tFresh.json.tree.nodes.find((n) => n.turn === 1).source, "llm");
    assert.equal(tFresh.json.tree.nodes.find((n) => n.turn === 2).source, "llm");
    assert.equal(tFresh.json.tree.nodes.find((n) => n.turn === 3).source, "heuristic");
    assert.equal(tFresh.json.tree.stats.auditedCompactions, 1);
    assert.equal(tFresh.json.tree.stats.unauditedCompactions, 1);

    // 6. turns-missing now processes ONLY Turn #3 (1 turn, NOT Turns #1~#2!)
    const r3 = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "turns-missing" });
    assert.equal(r3.json.started, true);
    assert.equal(r3.json.status.turnsTotal, 1);
    await waitDone();
    assert.equal(llmCalls.length, 3);
    assert.ok(llmCalls[2].prompt.includes("=== Turn #3"));
    assert.ok(!llmCalls[2].prompt.includes("=== Turn #1"));
    assert.ok(!llmCalls[2].prompt.includes("=== Turn #2"));

    // 7. compactions-missing now audits ONLY Compaction #2 (1 compaction, NOT Compaction #1!)
    const r4 = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "compactions-missing" });
    assert.equal(r4.json.started, true);
    assert.equal(r4.json.status.compactionsTotal, 1);
    await waitDone();
    assert.equal(llmCalls.length, 4);
    assert.ok(llmCalls[3].prompt.includes("补充了速率限制与审计日志"));

    // 8. Standalone compactions-all explicitly re-audits ALL 2 compactions even while incrementalOnly=true
    const rAllComp = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "compactions-all" });
    assert.equal(rAllComp.json.started, true);
    assert.equal(rAllComp.json.status.compactionsTotal, 2);
    assert.equal(rAllComp.json.status.turnsTotal, 0);
    await waitDone();
    assert.equal(llmCalls.length, 6);

    // 9. Standalone turns-all explicitly re-summarizes ALL 3 turns
    const rAllTurns = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "turns-all" });
    assert.equal(rAllTurns.json.started, true);
    assert.equal(rAllTurns.json.status.turnsTotal, 3);
    assert.equal(rAllTurns.json.status.compactionsTotal, 0);
    await waitDone();
    assert.equal(llmCalls.length, 7);

    // 10. Turning incrementalOnly=false makes mode="compactions" re-audit all; reset restores incrementalOnly=true
    const setOff = await invoke("POST", "/dsh-intent-tree/settings", { incrementalOnly: false, showReauditAllBtn: true });
    assert.equal(setOff.json.settings.incrementalOnly, false);
    assert.equal(setOff.json.settings.showReauditAllBtn, true);
    const rFullWhenOff = await invoke("POST", "/dsh-intent-tree/analyze", { sessionId: "s-inc", mode: "compactions" });
    assert.equal(rFullWhenOff.json.started, true);
    assert.equal(rFullWhenOff.json.status.compactionsTotal, 2);
    await waitDone();
    const setReset = await invoke("POST", "/dsh-intent-tree/settings", { reset: true });
    assert.equal(setReset.json.settings.incrementalOnly, true);
    assert.equal(setReset.json.settings.showReauditAllBtn, false);

    // 11. Verify new i18n keys exist across all 5 languages
    const clientSrc = await fsp.readFile(path.resolve("client.js"), "utf8");
    let loadedSpec = null;
    const sandbox = {
      window: { __ModuleLoader__: { load(spec) { loadedSpec = spec; } }, innerWidth: 1440, innerHeight: 900, location: { port: "43120", origin: "http://127.0.0.1:43120" } },
      navigator: { userAgent: "Electron", platform: "Win32", language: "zh-CN", languages: ["zh-CN"] },
      location: { port: "43120", origin: "http://127.0.0.1:43120" },
      localStorage: { getItem: () => null, setItem: () => {} },
      console, URL, URLSearchParams, Map, Set, Math, JSON, Date, setTimeout, clearTimeout, setInterval, clearInterval,
    };
    vm.runInNewContext(clientSrc, sandbox);
    const mod = loadedSpec.factory(() => ({
      createElement: () => null,
      Fragment: Symbol(),
      useState: (v) => [typeof v === "function" ? v() : v, () => {}],
      useEffect: () => {},
      useCallback: (f) => f,
      useRef: () => ({}),
      useMemo: (f) => f(),
    }));
    const { createTranslator } = mod.__test;
    for (const loc of ["zh-CN", "zh-TW", "en", "ja", "ko"]) {
      const tr = createTranslator(loc);
      for (const k of [
        "btn.extractAllDone",
        "btn.reextractAll",
        "btn.auditPending",
        "btn.auditAllDone",
        "btn.reauditAll",
        "btn.reauditAllShort",
        "settings.opt.incrementalOnly",
        "settings.opt.showReauditAllBtn",
        "settings.sec.manualFull",
        "toast.turnsDone",
        "toast.compactionsDone",
      ]) {
        assert.notEqual(tr(k), k, `Missing i18n key ${k} in ${loc}`);
      }
    }
  } finally {
    await fsp.rm(tmpDir, { recursive: true, force: true });
  }
});
