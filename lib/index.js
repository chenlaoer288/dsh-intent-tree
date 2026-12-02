/**
 * DeepSeek Harness Host plugin: dsh-intent-tree
 *
 * Compatible with DSH 0.2.x (Web & Electron Desktop across Windows / macOS / Linux).
 * Mounts:
 * - Out-of-band HTTP API under `/dsh-intent-tree/*` protected by DSH connection/origin guard
 * - Multi-path session reader: `ctx.sessionQuery` -> live `ctx.sessions` -> `ctx.sessionPersistence`
 * - Independent sidecar LLM analyzer via `ctx.llm`
 * - Optional background auto-analysis hook on `session/event` (`turn/end`, `compaction/end`)
 */

import { extractSessionTimeline, buildMergedTreeNodes, crossBaseName } from "./extractor.js";
import { IntentTreeStore } from "./store.js";
import { IntentTreeAnalyzer, listAvailableModels, resolveModelCapabilities } from "./analyzer.js";

export const name = "dsh-intent-tree";
// Keep top-level inject empty so Cordis never deadlocks across different DSH profiles/versions.
export const inject = [];

const API_PREFIX = "/dsh-intent-tree";

async function readJsonBody(req, maxBytes = 512 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error("请求体超过限制");
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function createGuard(getConnection) {
  return (req, res) => {
    const conn = getConnection();
    if (conn && typeof conn.requestRejection === "function") {
      try {
        const rejection = conn.requestRejection(req);
        if (rejection === undefined) return true;
        sendJson(res, rejection, { error: rejection === 401 ? "unauthorized" : "forbidden" });
        return false;
      } catch { /* fall through */ }
    }
    const site = String(req.headers["sec-fetch-site"] || "").toLowerCase();
    if (site === "cross-site") {
      sendJson(res, 403, { error: "cross-site request rejected" });
      return false;
    }
    const origin = String(req.headers.origin || "").trim();
    if (origin === "null") {
      sendJson(res, 403, { error: "null origin rejected" });
      return false;
    }
    if (origin) {
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const host = String(req.headers.host || "").trim().toLowerCase();
        if (!host || originHost !== host) {
          sendJson(res, 403, { error: "origin mismatch" });
          return false;
        }
      } catch {
        sendJson(res, 403, { error: "invalid origin" });
        return false;
      }
    }
    return true;
  };
}

/**
 * Normalize title string across DSH 0.2.0 / 0.2.1 / 0.2.2 snapshot shapes.
 */
function extractTitleValue(snap) {
  if (!snap) return "";
  if (typeof snap === "string") return snap.trim();
  if (snap.status === "fulfilled") {
    const t = snap.value?.title;
    if (typeof t === "string") return t.trim();
    if (t && typeof t.title === "string") return t.title.trim();
    if (t && typeof t.text === "string") return t.text.trim();
  }
  if (typeof snap.title === "string") return snap.title.trim();
  if (snap.title && typeof snap.title.title === "string") return snap.title.title.trim();
  if (snap.snapshot && typeof snap.snapshot.title === "string") return snap.snapshot.title.trim();
  return "";
}

export function createIntentTreeRuntime(deps) {
  const store = deps.store || new IntentTreeStore(deps.rootDir);
  const analyzer = new IntentTreeAnalyzer({
    store,
    getLlm: deps.getLlm,
  });

  // Hot in-memory cache (LRU up to 24 sessions) + in-flight request deduplication.
  // Prevents re-decompressing 100+ turn .jsonl.zstd logs on every panel open or poll.
  const HOT_CACHE_MAX = 24;
  const COLD_CACHE_TTL_MS = 5 * 60 * 1000;
  /** @type {Map<string, { tree: any, timeline: any, wasLive: boolean, liveSeq: number | null, storeVer: number, cachedAt: number }>} */
  const treeCache = new Map();
  /** @type {Map<string, Promise<{ tree: any, timeline: any }>>} */
  const inFlightTrees = new Map();
  let modelsCache = { models: null, fetchedAt: 0 };

  async function getCachedModels(force = false) {
    if (!force && Array.isArray(modelsCache.models) && Date.now() - modelsCache.fetchedAt < 30000) {
      return modelsCache.models;
    }
    const models = await listAvailableModels(deps.getLlm());
    modelsCache = { models, fetchedAt: Date.now() };
    return models;
  }

  function getLiveSeq(sessionId) {
    try {
      const liveStore = deps.getSessions();
      const live = liveStore && typeof liveStore.get === "function" ? liveStore.get(sessionId) : null;
      if (!live) return { live: false, seq: null };
      return { live: true, seq: typeof live.seq === "number" ? live.seq : null };
    } catch {
      return { live: false, seq: null };
    }
  }

  function invalidateSession(sessionId) {
    if (!sessionId) return;
    treeCache.delete(String(sessionId));
  }

  function putHotCache(sessionId, entry) {
    if (treeCache.has(sessionId)) treeCache.delete(sessionId);
    treeCache.set(sessionId, entry);
    while (treeCache.size > HOT_CACHE_MAX) {
      const oldestKey = treeCache.keys().next().value;
      if (oldestKey === undefined) break;
      treeCache.delete(oldestKey);
    }
  }

  /**
   * Read complete `{ header, events }` with 3-tier fallback for maximum DSH version compatibility:
   * 1. `ctx.sessionQuery.readSession(id)` (DSH 0.2.1+ standard, live + cold + v0..v4 migrations)
   * 2. `ctx.sessions.get(id).snapshotEvents()` (live in-memory session)
   * 3. `ctx.sessionPersistence.open(id, 'read')` (direct persistence read when query service absent)
   */
  async function loadRawSessionSnapshot(sessionId) {
    let lastError = null;

    const query = deps.getSessionQuery();
    if (query && typeof query.readSession === "function") {
      try {
        const snap = await query.readSession(sessionId);
        if (snap && Array.isArray(snap.events)) {
          return { header: snap.header || snap.session || { id: sessionId }, events: snap.events };
        }
      } catch (err) {
        lastError = err;
      }
    }

    const liveStore = deps.getSessions();
    const live = liveStore && typeof liveStore.get === "function" ? liveStore.get(sessionId) : null;
    if (live && typeof live.snapshotEvents === "function") {
      return { header: live.header || { id: sessionId }, events: live.snapshotEvents() };
    }

    const persistence = typeof deps.getSessionPersistence === "function" ? deps.getSessionPersistence() : null;
    if (persistence && typeof persistence.open === "function") {
      let handle = null;
      try {
        handle = await persistence.open(sessionId, "read");
        if (handle && typeof handle.read === "function") {
          const res = await handle.read();
          if (res && Array.isArray(res.events)) {
            return { header: handle.meta || res.meta || { id: sessionId }, events: res.events };
          }
        }
      } catch (err) {
        lastError = lastError || err;
      } finally {
        try { if (handle && typeof handle.close === "function") await handle.close(); } catch { /* ignore */ }
      }
    }

    throw lastError || new Error(`找不到会话：${sessionId}`);
  }

  async function buildSessionTreeFresh(sessionId) {
    const liveBefore = getLiveSeq(sessionId);
    const storeVerBefore = typeof store.getVersion === "function" ? store.getVersion(sessionId) : 0;
    const rawSnap = await loadRawSessionSnapshot(sessionId);
    const timeline = extractSessionTimeline(rawSnap);
    const cached = await store.readTree(sessionId);

    const existingNodesByTurn = {};
    if (cached && Array.isArray(cached.nodes)) {
      for (const n of cached.nodes) {
        existingNodesByTurn[String(n.turn)] = n;
      }
    }

    const lockedGoal = cached?.lockMainline ? String(cached.mainlineGoal || "") : (cached?.mainlineGoal || "");
    const { mainlineGoal, nodes } = buildMergedTreeNodes(timeline, existingNodesByTurn, lockedGoal);

    const cachedAuditById = new Map();
    if (cached && Array.isArray(cached.compactions)) {
      for (const c of cached.compactions) {
        if (c?.compactionId && c.audit) cachedAuditById.set(c.compactionId, c.audit);
      }
    }
    const compactions = timeline.compactions.map((c) => ({
      ...c,
      audit: cachedAuditById.get(c.compactionId) || null,
    }));

    let title = "";
    const query = deps.getSessionQuery();
    if (query && typeof query.readTitle === "function") {
      try {
        title = extractTitleValue(await query.readTitle(sessionId));
      } catch { /* ignore */ }
    }
    if (!title && cached?.title && cached.title !== timeline.projectHints.workspaceName) {
      title = cached.title;
    }

    const tree = {
      schemaVersion: 1,
      sessionId,
      title: title || (nodes[0]?.title) || timeline.projectHints.workspaceName || sessionId,
      cwd: timeline.cwd,
      workspaceName: timeline.projectHints.workspaceName,
      createdAt: timeline.createdAt,
      lastSeq: timeline.lastSeq,
      mainlineGoal,
      lockMainline: Boolean(cached?.lockMainline),
      nodes,
      compactions,
      stats: {
        totalTurns: nodes.length,
        mainTurns: nodes.filter((n) => n.branch === "main").length,
        sideTurns: nodes.filter((n) => n.branch === "side").length,
        llmTurns: nodes.filter((n) => n.source === "llm").length,
        openIssuesCount: nodes.reduce((acc, n) => acc + (Array.isArray(n.openIssues) ? n.openIssues.length : 0), 0),
        incompleteTurns: nodes.filter((n) => n.status !== "done" && n.status !== "exploring").length,
        summaryCompactions: compactions.filter((c) => c.kind === "summary").length,
        pruneCompactions: compactions.filter((c) => c.kind === "prune").length,
      },
      analysisStatus: analyzer.getStatus(sessionId),
      updatedAt: cached?.updatedAt || Date.now(),
    };

    const liveAfter = getLiveSeq(sessionId);
    const storeVerAfter = typeof store.getVersion === "function" ? store.getVersion(sessionId) : 0;
    putHotCache(sessionId, {
      tree,
      timeline,
      wasLive: liveAfter.live || liveBefore.live,
      liveSeq: liveAfter.seq ?? liveBefore.seq,
      storeVer: Math.max(storeVerBefore, storeVerAfter),
      cachedAt: Date.now(),
    });

    return { tree, timeline };
  }

  async function getSessionTree(sessionId, options = {}) {
    const force = Boolean(options && options.force);
    const storeVer = typeof store.getVersion === "function" ? store.getVersion(sessionId) : 0;
    const liveInfo = getLiveSeq(sessionId);

    if (!force && treeCache.has(sessionId)) {
      const entry = treeCache.get(sessionId);
      const sameStore = entry.storeVer === storeVer;
      const isFresh = sameStore && (
        liveInfo.live
          ? (entry.wasLive && liveInfo.seq !== null && entry.liveSeq === liveInfo.seq)
          : (!entry.wasLive && (Date.now() - entry.cachedAt) < COLD_CACHE_TTL_MS)
      );
      if (isFresh) {
        // Touch LRU order and attach latest live analyzer progress without rebuilding tree
        treeCache.delete(sessionId);
        treeCache.set(sessionId, entry);
        entry.tree.analysisStatus = analyzer.getStatus(sessionId);
        return { tree: entry.tree, timeline: entry.timeline, fromCache: true };
      }
    }

    if (!force && inFlightTrees.has(sessionId)) {
      return inFlightTrees.get(sessionId);
    }

    const p = buildSessionTreeFresh(sessionId).finally(() => {
      if (inFlightTrees.get(sessionId) === p) inFlightTrees.delete(sessionId);
    });
    inFlightTrees.set(sessionId, p);
    return p;
  }

  async function listSessions(limit = 60) {
    const cachedStats = await store.listCachedStats();
    const out = [];
    const seen = new Set();

    const persistStats = new Map();
    const persistence = typeof deps.getSessionPersistence === "function" ? deps.getSessionPersistence() : null;
    if (persistence && typeof persistence.list === "function") {
      try {
        const snaps = (await persistence.list()) || [];
        for (const p of snaps) {
          const pid = p?.header?.id;
          if (pid) persistStats.set(String(pid), { eventCount: p.eventCount, sizeBytes: p.sizeBytes, header: p.header });
        }
      } catch { /* optional */ }
    }

    const query = deps.getSessionQuery();
    if (query && typeof query.listSessions === "function") {
      try {
        const records = (await query.listSessions()) || [];
        const userRecords = records.filter((r) => (r.header?.origin || r.origin) !== "subagent");
        const sliced = (userRecords.length > 0 ? userRecords : records).slice(0, limit);
        const ids = sliced.map((r) => r.header?.id || r.id).filter(Boolean);

        const titles = new Map();
        if (typeof query.readTitleSnapshots === "function" && ids.length > 0) {
          try {
            const snaps = await query.readTitleSnapshots(ids);
            for (const s of snaps || []) {
              const sid = s?.sessionId || s?.value?.session?.id || s?.header?.id;
              const tt = extractTitleValue(s);
              if (sid && tt) titles.set(String(sid), tt);
            }
          } catch { /* fallback below */ }
        }
        for (const rec of sliced) {
          const header = rec.header || rec;
          const sid = String(header.id || rec.id || "");
          if (!sid || seen.has(sid)) continue;
          seen.add(sid);
          const cwd = String(header.cwd || "");
          const wsName = crossBaseName(cwd);
          const cached = cachedStats.get(sid);
          const ps = persistStats.get(sid);
          out.push({
            sessionId: sid,
            title: titles.get(sid) || cached?.mainlineGoal || wsName || sid,
            cwd,
            workspaceName: wsName,
            createdAt: Number(header.createdAt || 0),
            updatedAt: Number(rec.updatedAt || rec.lastEventTime || header.createdAt || 0),
            eventCount: Number(ps?.eventCount || rec.eventCount || 0),
            sizeBytes: Number(ps?.sizeBytes || 0),
            origin: header.origin || "user",
            cachedLlmNodes: cached?.llmNodes || 0,
            cachedTotalNodes: cached?.totalNodes || 0,
            cachedCompactions: cached?.compactions || 0,
          });
        }
      } catch { /* fall through */ }
    }

    // Fallback: persistence listing if sessionQuery was absent
    if (out.length === 0 && persistStats.size > 0) {
      const sorted = Array.from(persistStats.entries())
        .filter(([, p]) => p.header?.origin !== "subagent")
        .sort((a, b) => Number(b[1].header?.createdAt || 0) - Number(a[1].header?.createdAt || 0))
        .slice(0, limit);
      for (const [sid, p] of sorted) {
        if (seen.has(sid)) continue;
        seen.add(sid);
        const cwd = String(p.header?.cwd || "");
        const wsName = crossBaseName(cwd);
        const cached = cachedStats.get(sid);
        out.push({
          sessionId: sid,
          title: cached?.mainlineGoal || wsName || sid,
          cwd,
          workspaceName: wsName,
          createdAt: Number(p.header?.createdAt || 0),
          updatedAt: Number(p.header?.createdAt || 0),
          eventCount: Number(p.eventCount || 0),
          sizeBytes: Number(p.sizeBytes || 0),
          origin: p.header?.origin || "user",
          cachedLlmNodes: cached?.llmNodes || 0,
          cachedTotalNodes: cached?.totalNodes || 0,
          cachedCompactions: cached?.compactions || 0,
        });
      }
    }

    const liveStore = deps.getSessions();
    if (liveStore && typeof liveStore.list === "function") {
      for (const s of liveStore.list() || []) {
        const sid = String(s.id || "");
        if (!sid || seen.has(sid)) continue;
        if (s.header?.origin === "subagent") continue;
        seen.add(sid);
        const cwd = String(s.header?.cwd || "");
        const wsName = crossBaseName(cwd);
        const cached = cachedStats.get(sid);
        out.push({
          sessionId: sid,
          title: cached?.mainlineGoal || wsName || sid,
          cwd,
          workspaceName: wsName,
          createdAt: Number(s.header?.createdAt || 0),
          updatedAt: Date.now(),
          eventCount: Number(s.seq || 0),
          origin: s.header?.origin || "user",
          live: true,
          cachedLlmNodes: cached?.llmNodes || 0,
          cachedTotalNodes: cached?.totalNodes || 0,
          cachedCompactions: cached?.compactions || 0,
        });
      }
    }

    return out;
  }

  async function updateNodeOrGoal(body) {
    const sessionId = String(body.sessionId || "").trim();
    if (!sessionId) throw new Error("缺少 sessionId");
    const { tree } = await getSessionTree(sessionId);

    if (typeof body.mainlineGoal === "string") {
      tree.mainlineGoal = body.mainlineGoal.trim();
      tree.lockMainline = body.lockMainline !== false;
    }

    if (Number.isFinite(Number(body.turn))) {
      const turn = Number(body.turn);
      const node = tree.nodes.find((n) => n.turn === turn);
      if (!node) throw new Error(`未找到轮次 #${turn}`);
      if (body.branch === "main" || body.branch === "side") node.branch = body.branch;
      if (typeof body.branchTopic === "string") node.branchTopic = body.branchTopic.trim().slice(0, 24);
      if (typeof body.title === "string" && body.title.trim()) node.title = body.title.trim().slice(0, 48);
      if (typeof body.userTask === "string") node.userTask = body.userTask.trim().slice(0, 400);
      if (typeof body.didWhat === "string") node.didWhat = body.didWhat.trim().slice(0, 500);
      if (["done", "partial", "blocked", "aborted", "exploring"].includes(body.status)) {
        node.status = body.status;
      }
      if (Number.isFinite(Number(body.completion))) {
        node.completion = Math.max(0, Math.min(100, Math.round(Number(body.completion))));
      }
      if (Array.isArray(body.openIssues)) {
        node.openIssues = body.openIssues.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 10);
      }
      if (body.parentTurn === null || Number.isFinite(Number(body.parentTurn))) {
        node.parentTurn = body.parentTurn === null ? null : Number(body.parentTurn);
      }
      node.manualEdit = true;
    }

    await store.writeTree(tree);
    return (await getSessionTree(sessionId)).tree;
  }

  async function handleHttp(req, res) {
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const subPath = parsedUrl.pathname.startsWith(API_PREFIX)
      ? parsedUrl.pathname.slice(API_PREFIX.length) || "/"
      : parsedUrl.pathname;
    const method = String(req.method || "GET").toUpperCase();

    try {
      if (method === "GET" && subPath === "/health") {
        const forceModels = parsedUrl.searchParams.get("refreshModels") === "1";
        const [settings, models, errors] = await Promise.all([
          store.readSettings(),
          getCachedModels(forceModels),
          typeof store.readErrors === "function" ? store.readErrors(50) : [],
        ]);
        return sendJson(res, 200, {
          ok: true,
          plugin: name,
          version: "0.1.1",
          platform: process.platform,
          storeRoot: store.rootDir,
          hasLlm: Boolean(deps.getLlm()),
          hasSessionQuery: Boolean(deps.getSessionQuery()),
          hasSessionPersistence: Boolean(typeof deps.getSessionPersistence === "function" && deps.getSessionPersistence()),
          settings,
          models,
          errorCount: Array.isArray(errors) ? errors.length : 0,
        });
      }

      if (method === "GET" && subPath === "/model-info") {
        const provider = String(parsedUrl.searchParams.get("provider") || "").trim();
        const model = String(parsedUrl.searchParams.get("model") || "").trim();
        if (!provider || !model) return sendJson(res, 400, { error: "缺少 provider 或 model" });
        const capabilities = await resolveModelCapabilities(deps.getLlm(), provider, model);
        return sendJson(res, 200, { provider, model, ...capabilities });
      }

      if (method === "GET" && subPath === "/errors") {
        const limit = Math.max(1, Math.min(100, Number(parsedUrl.searchParams.get("limit") || 50)));
        const errors = typeof store.readErrors === "function" ? await store.readErrors(limit) : [];
        return sendJson(res, 200, { errors });
      }

      if (method === "POST" && subPath === "/errors") {
        const body = await readJsonBody(req);
        const item = typeof store.appendError === "function"
          ? await store.appendError(body || {})
          : null;
        const errors = typeof store.readErrors === "function" ? await store.readErrors(50) : [];
        return sendJson(res, 200, { ok: true, item, errors });
      }

      if ((method === "POST" && subPath === "/errors/clear") || (method === "DELETE" && subPath === "/errors")) {
        if (typeof store.clearErrors === "function") await store.clearErrors();
        return sendJson(res, 200, { ok: true, errors: [] });
      }

      if (method === "GET" && subPath === "/sessions") {
        const limit = Math.max(1, Math.min(200, Number(parsedUrl.searchParams.get("limit") || 60)));
        const sessions = await listSessions(limit);
        return sendJson(res, 200, { sessions });
      }

      if (method === "GET" && subPath === "/tree") {
        const sessionId = String(parsedUrl.searchParams.get("sessionId") || "").trim();
        if (!sessionId) return sendJson(res, 400, { error: "缺少 sessionId" });
        const force = parsedUrl.searchParams.get("force") === "1" || parsedUrl.searchParams.get("force") === "true";
        const { tree } = await getSessionTree(sessionId, { force });
        return sendJson(res, 200, { tree });
      }

      if (method === "GET" && subPath === "/analyze/status") {
        const sessionId = String(parsedUrl.searchParams.get("sessionId") || "").trim();
        if (!sessionId) return sendJson(res, 400, { error: "缺少 sessionId" });
        return sendJson(res, 200, { status: analyzer.getStatus(sessionId) });
      }

      if (method === "POST" && subPath === "/analyze") {
        const body = await readJsonBody(req);
        const sessionId = String(body.sessionId || "").trim();
        if (!sessionId) return sendJson(res, 400, { error: "缺少 sessionId" });
        const { tree, timeline } = await getSessionTree(sessionId);
        const result = await analyzer.startAnalysis({
          sessionId,
          timeline,
          currentTree: tree,
          mode: body.mode || "missing",
          targetTurn: body.turn,
          targetCompactionId: body.compactionId,
          provider: body.provider,
          model: body.model,
          reasoningEffort: body.reasoningEffort,
          mainlineGoal: body.mainlineGoal,
        });
        return sendJson(res, 200, result);
      }

      if (method === "POST" && subPath === "/analyze/stop") {
        const body = await readJsonBody(req);
        const sessionId = String(body.sessionId || "").trim();
        if (!sessionId) return sendJson(res, 400, { error: "缺少 sessionId" });
        const stopped = analyzer.stop(sessionId);
        return sendJson(res, 200, { stopped, status: analyzer.getStatus(sessionId) });
      }

      if (method === "POST" && subPath === "/node/update") {
        const body = await readJsonBody(req);
        const tree = await updateNodeOrGoal(body);
        return sendJson(res, 200, { tree });
      }

      if (method === "POST" && subPath === "/settings") {
        const body = await readJsonBody(req);
        const settings = await store.writeSettings(body || {});
        return sendJson(res, 200, { settings });
      }

      return sendJson(res, 404, { error: `unknown route: ${method} ${subPath}` });
    } catch (err) {
      const status = err?.code === "SESSION_NOT_FOUND" ? 404 : 500;
      const msg = String(err?.message || err || "internal error");
      if (status >= 500 && typeof store.appendError === "function" && !subPath.startsWith("/errors")) {
        try {
          await store.appendError({
            sessionId: String(parsedUrl.searchParams.get("sessionId") || ""),
            phase: `HTTP ${method} ${subPath}`,
            message: msg,
            rawPreview: String(err?.rawPreview || err?.stack || "").slice(0, 1200),
          });
        } catch { /* ignore */ }
      }
      return sendJson(res, status, { error: msg });
    }
  }

  return {
    store,
    analyzer,
    getSessionTree,
    invalidateSession,
    listSessions,
    updateNodeOrGoal,
    handleHttp,
  };
}

export function apply(ctx, config = {}) {
  let connectionRef = null;
  let sessionsRef = null;
  let sessionQueryRef = null;
  let sessionPersistenceRef = null;
  let llmRef = null;

  const tryGet = (key) => {
    try {
      if (ctx && typeof ctx.get === "function") return ctx.get(key);
      return ctx?.[key];
    } catch {
      return undefined;
    }
  };

  const runtime = createIntentTreeRuntime({
    rootDir: config?.root,
    getSessions: () => sessionsRef || tryGet("sessions"),
    getSessionQuery: () => sessionQueryRef || tryGet("sessionQuery"),
    getSessionPersistence: () => sessionPersistenceRef || tryGet("sessionPersistence"),
    getLlm: () => llmRef || tryGet("llm"),
  });

  const guard = createGuard(() => connectionRef || tryGet("connection"));

  if (typeof ctx.inject === "function") {
    ctx.inject(["sessions"], (host) => {
      sessionsRef = host.sessions;
      if (typeof host.on === "function") {
        const offInvalidator = host.on("session/event", (session, event) => {
          if (!session || !event) return;
          if (session.header?.origin === "subagent") return;
          const t = event.type;
          if (t === "turn/end" || t === "compaction/end" || t === "user/message" || t === "assistant/message") {
            runtime.invalidateSession(session.id);
          }
        });
        host.effect(() => () => {
          if (typeof offInvalidator === "function") offInvalidator();
        }, "dsh-intent-tree: cache invalidator");
      }
    });
    ctx.inject(["sessionQuery"], (host) => { sessionQueryRef = host.sessionQuery; });
    ctx.inject(["sessionPersistence"], (host) => { sessionPersistenceRef = host.sessionPersistence; });
    ctx.inject(["llm"], (host) => { llmRef = host.llm; });
    ctx.inject(["connection"], (host) => { connectionRef = host.connection; });

    ctx.inject(["webServer"], (host) => {
      host.effect(() => {
        try {
          return host.webServer.register({
            kind: "prefix",
            path: API_PREFIX,
            handler: async (req, res) => {
              if (!guard(req, res)) return;
              await runtime.handleHttp(req, res);
            },
          });
        } catch (err) {
          console.warn("[dsh-intent-tree] route register failed:", err?.message || err);
          return () => {};
        }
      }, "dsh-intent-tree: http api");
    });

    ctx.inject(["sessions", "llm"], (host) => {
      const debounceTimers = new Map();
      const scheduleAuto = (sessionId, kind, turn) => {
        if (!sessionId) return;
        const prev = debounceTimers.get(sessionId);
        if (prev) clearTimeout(prev);
        const timer = setTimeout(async () => {
          debounceTimers.delete(sessionId);
          try {
            const settings = await runtime.store.readSettings();
            if (!settings.autoAnalyze) return;
            const { tree, timeline } = await runtime.getSessionTree(sessionId);
            await runtime.analyzer.startAnalysis({
              sessionId,
              timeline,
              currentTree: tree,
              mode: kind === "compaction" ? "compactions" : "missing",
              targetTurn: turn,
            });
          } catch { /* silent background failure */ }
        }, 1800);
        debounceTimers.set(sessionId, timer);
      };

      const off = host.on("session/event", (session, event) => {
        if (!session || !event) return;
        if (session.header?.origin === "subagent") return;
        if (event.type === "turn/end") {
          scheduleAuto(session.id, "turn", event.data?.turn);
        } else if (event.type === "compaction/end" && !event.data?.error) {
          scheduleAuto(session.id, "compaction");
        }
      });

      host.effect(() => () => {
        if (typeof off === "function") off();
        for (const t of debounceTimers.values()) clearTimeout(t);
        debounceTimers.clear();
      }, "dsh-intent-tree: live observer");
    });
  }

  return runtime;
}
