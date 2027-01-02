/**
 * DeepSeek Harness Host plugin: dsh-intent-tree
 *
 * Compatible with DSH 0.2.x / 0.3.x / 0.4.x (verified through 0.4.0-rc.2 & 0.4.1-alpha.1,
 * Cordis 4.3.1-alpha.1; Web & Electron Desktop across Windows / macOS / Linux).
 * Mounts:
 * - Out-of-band HTTP API under `/dsh-intent-tree/*` protected by DSH 0.3 `webServer.auth` + `connection.admit`
 *   (with full fallback to DSH 0.2 `connection.requestRejection` & origin guard)
 * - 4-tier session reader: `ctx.sessionQuery` -> live `ctx.sessions` -> `ctx.sessionData` -> `ctx.sessionPersistence`
 * - Independent sidecar LLM analyzer via `ctx.llm`
 * - Optional background auto-analysis hook on `session/event` (`turn/end`, `compaction/end`)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  extractSessionTimeline,
  buildMergedTreeNodes,
  crossBaseName,
  auditPinsAgainstCompaction,
  computeContextHealth,
  clipText,
  oneLine,
} from "./extractor.js";
import { IntentTreeStore, DEFAULT_SETTINGS, SUPPORTED_LANGUAGES } from "./store.js";
import { IntentTreeAnalyzer, listAvailableModels, resolveModelCapabilities } from "./analyzer.js";
import { launchStandaloneAppWindow, setWindowsPopoutTopmost, renderStandaloneHtml } from "./popout.js";

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(LIB_DIR, "..");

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

function readHeader(req, name) {
  const hdrs = req?.headers;
  if (!hdrs) return "";
  if (typeof hdrs.get === "function") {
    return String(hdrs.get(name) || "").trim();
  }
  const lower = String(name || "").toLowerCase();
  const val = hdrs[lower] ?? hdrs[name];
  if (Array.isArray(val)) return String(val[0] || "").trim();
  return String(val || "").trim();
}

function parseReqUrl(req) {
  const raw = req?.url;
  if (raw instanceof URL) return raw;
  const host = readHeader(req, "host") || "127.0.0.1";
  try {
    return new URL(String(raw || "/"), `http://${host}`);
  } catch {
    return new URL("/", "http://127.0.0.1");
  }
}

function parseCookies(req) {
  const out = {};
  const raw = readHeader(req, "cookie");
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    try {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

function isLoopbackRequest(req) {
  const addr = String(req?.socket?.remoteAddress || req?.connection?.remoteAddress || "").trim();
  if (!addr) return true; // unit-test mock req without socket
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

function isPopoutMintPath(req) {
  try {
    const u = parseReqUrl(req);
    const sub = u.pathname.startsWith(API_PREFIX)
      ? u.pathname.slice(API_PREFIX.length) || "/"
      : u.pathname;
    return sub === "/popout";
  } catch {
    return false;
  }
}

function extractPopoutToken(req) {
  try {
    const headerTok = readHeader(req, "x-dit-popout-token");
    if (headerTok) return headerTok;
    const cookies = parseCookies(req);
    if (cookies.dit_pop_token) return cookies.dit_pop_token;
    const u = parseReqUrl(req);
    const qTok = String(u.searchParams.get("popToken") || "").trim();
    if (qTok) return qTok;
  } catch { /* ignore */ }
  return "";
}

/**
 * Synchronous DSH 0.3.0+ `WebAuthenticationRule` policy selector for `webServer.register`.
 * Keeps full DSH authentication (`required`) for every normal request and for `POST /popout`,
 * while permitting loopback-only standalone popout windows bearing a valid plugin-minted `popToken`
 * (`anonymous`, which still runs DSH Connection's Host/Origin checks before reaching our handler).
 */
export function createRouteAuthPolicy(verifyPopoutToken) {
  return (request) => {
    if (
      isLoopbackRequest(request)
      && !isPopoutMintPath(request)
      && typeof verifyPopoutToken === "function"
    ) {
      const tok = extractPopoutToken(request);
      if (tok && verifyPopoutToken(tok)) return "anonymous";
    }
    return "required";
  };
}

export function createGuard(getConnection, verifyPopoutToken) {
  return (req, res, peer) => {
    // 1. DSH 0.3.0+ WebServer already admitted a live PeerScope via `auth: 'required'`
    if (peer && !peer.signal?.aborted) {
      req.__ditAuthKind = "dsh";
      return true;
    }

    const allowLoopbackPopout = () => {
      if (isLoopbackRequest(req) && !isPopoutMintPath(req) && typeof verifyPopoutToken === "function") {
        const tok = extractPopoutToken(req);
        if (tok && verifyPopoutToken(tok)) {
          req.__ditAuthKind = "popout";
          return true;
        }
      }
      return false;
    };

    const conn = typeof getConnection === "function" ? getConnection() : null;

    // 2. DSH 0.3.0+ standardized connection admission (`ctx.connection.admit`)
    if (conn && typeof conn.admit === "function") {
      try {
        const admission = conn.admit({
          headers: req.headers || {},
          method: req.method,
          url: parseReqUrl(req).href,
          transport: "http",
          socket: req.socket,
        });
        if (admission && admission.peer && !admission.peer.signal?.aborted) {
          req.__ditAuthKind = "dsh";
          return true;
        }
        if (allowLoopbackPopout()) return true;
        const status = Number(admission?.rejection || 401);
        sendJson(res, status, { error: status === 401 ? "unauthorized" : status === 503 ? "authentication unavailable" : "forbidden" });
        return false;
      } catch { /* fall through */ }
    }

    // 3. DSH 0.2.x connection rejection check (`ctx.connection.requestRejection`)
    if (conn && typeof conn.requestRejection === "function") {
      try {
        const rejection = conn.requestRejection(req);
        if (rejection === undefined) {
          req.__ditAuthKind = "dsh";
          return true;
        }
        if (allowLoopbackPopout()) return true;
        sendJson(res, rejection, { error: rejection === 401 ? "unauthorized" : "forbidden" });
        return false;
      } catch { /* fall through */ }
    }

    // 4. Fallback header/origin verification when `connection` service is not present
    const site = readHeader(req, "sec-fetch-site").toLowerCase();
    if (site === "cross-site") {
      sendJson(res, 403, { error: "cross-site request rejected" });
      return false;
    }
    const origin = readHeader(req, "origin");
    if (origin === "null") {
      sendJson(res, 403, { error: "null origin rejected" });
      return false;
    }
    if (origin) {
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const host = readHeader(req, "host").toLowerCase();
        if (!host || originHost !== host) {
          sendJson(res, 403, { error: "origin mismatch" });
          return false;
        }
      } catch {
        sendJson(res, 403, { error: "invalid origin" });
        return false;
      }
    }
    req.__ditAuthKind = allowLoopbackPopout() ? "popout" : "dsh";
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
    getAuxiliaryModel: deps.getAuxiliaryModel,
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

  // Scoped loopback-only popout session tokens (never exposes DSH's master auth cookie)
  const POPOUT_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
  /** @type {Map<string, number>} */
  const popoutTokens = new Map();

  function mintPopoutToken() {
    const now = Date.now();
    for (const [k, exp] of popoutTokens) {
      if (exp < now) popoutTokens.delete(k);
    }
    while (popoutTokens.size >= 8) {
      const oldest = popoutTokens.keys().next().value;
      if (oldest === undefined) break;
      popoutTokens.delete(oldest);
    }
    const tok = crypto.randomBytes(32).toString("hex");
    popoutTokens.set(tok, now + POPOUT_TOKEN_TTL_MS);
    return tok;
  }

  function verifyPopoutToken(tok) {
    if (!tok || typeof tok !== "string") return false;
    const exp = popoutTokens.get(tok);
    if (!exp) return false;
    if (exp < Date.now()) {
      popoutTokens.delete(tok);
      return false;
    }
    return true;
  }

  // Two-way real-time SSE bridge between main DSH window (`role=host`) and standalone popout window (`role=popout`)
  /** @type {Set<{ role: string, res: any, timer: any }>} */
  const bridgeClients = new Set();
  let latestHostState = { activeSessionId: "", sessions: [], theme: "dark", updatedAt: 0 };

  function pushBridgeEvent(targetRole, payload) {
    const frame = `data: ${JSON.stringify(payload)}\n\n`;
    let delivered = 0;
    for (const client of bridgeClients) {
      if (targetRole && client.role !== targetRole) continue;
      try {
        client.res.write(frame);
        delivered += 1;
      } catch {
        try { clearInterval(client.timer); } catch { /* ignore */ }
        bridgeClients.delete(client);
      }
    }
    return delivered;
  }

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
    if (live) {
      if (typeof live.snapshotEvents === "function") {
        return { header: live.header || { id: sessionId }, events: live.snapshotEvents() };
      }
      if (typeof live.readonlyView === "function") {
        try {
          const rv = live.readonlyView();
          const evs = typeof rv?.snapshotEvents === "function" ? rv.snapshotEvents() : rv?.events;
          if (Array.isArray(evs)) {
            return { header: rv?.header || live.header || { id: sessionId }, events: evs };
          }
        } catch (err) {
          lastError = lastError || err;
        }
      }
    }

    // Tier 3 (DSH 0.3.0+): `ctx.sessionData.open(id)`
    const sessionData = typeof deps.getSessionData === "function" ? deps.getSessionData() : null;
    if (sessionData && typeof sessionData.open === "function") {
      try {
        const data = await sessionData.open(sessionId, { mode: "read" });
        const evs = typeof data?.snapshotEvents === "function" ? data.snapshotEvents() : data?.events;
        if (Array.isArray(evs)) {
          return { header: data?.header || { id: sessionId }, events: evs };
        }
      } catch (err) {
        lastError = lastError || err;
      }
    }

    const persistence = typeof deps.getSessionPersistence === "function" ? deps.getSessionPersistence() : null;
    if (persistence && typeof persistence.open === "function") {
      let handle = null;
      try {
        handle = await persistence.open(sessionId, "read");
        if (handle && typeof handle.read === "function") {
          const res = await handle.read();
          if (res && Array.isArray(res.events)) {
            return { header: handle.header || handle.meta || res.meta || { id: sessionId }, events: res.events };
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

    const pins = Array.isArray(cached?.pins)
      ? cached.pins
          .filter((p) => p && typeof p.text === "string" && p.text.trim())
          .map((p) => ({
            id: String(p.id || `pin-${p.turn ?? "custom"}-${p.createdAt || 0}`),
            turn: p.turn !== null && p.turn !== undefined && Number.isFinite(Number(p.turn)) ? Number(p.turn) : null,
            text: String(p.text).trim().slice(0, 260),
            createdAt: Number(p.createdAt || Date.now()),
          }))
      : [];
    const pinnedTurnSet = new Set(pins.filter((p) => p.turn !== null).map((p) => p.turn));
    for (const n of nodes) {
      n.pinned = pinnedTurnSet.has(n.turn);
    }

    const cachedAuditById = new Map();
    const cachedAuditBySeq = new Map();
    if (cached && Array.isArray(cached.compactions)) {
      for (const c of cached.compactions) {
        if (!c || !c.audit) continue;
        if (c.compactionId) cachedAuditById.set(c.compactionId, c.audit);
        if (Number.isFinite(Number(c.summarySeq))) cachedAuditBySeq.set(Number(c.summarySeq), c.audit);
      }
    }
    const compactions = timeline.compactions.map((c) => ({
      ...c,
      audit: cachedAuditById.get(c.compactionId)
        || (Number.isFinite(Number(c.summarySeq)) ? cachedAuditBySeq.get(Number(c.summarySeq)) : null)
        || null,
      missingPins: auditPinsAgainstCompaction(c, pins),
    }));

    let title = "";
    const query = deps.getSessionQuery();
    if (query && typeof query.readTitle === "function") {
      try {
        title = extractTitleValue(await query.readTitle(sessionId));
      } catch { /* ignore */ }
    }
    if (!title && timeline.sessionTitle) {
      title = timeline.sessionTitle;
    }
    if (!title && cached?.title && cached.title !== timeline.projectHints.workspaceName) {
      title = cached.title;
    }

    const contextHealth = computeContextHealth(timeline.turns, compactions, nodes);

    const tree = {
      schemaVersion: 1,
      sessionId,
      title: title || (nodes[0]?.title) || timeline.projectHints.workspaceName || sessionId,
      sessionMode: timeline.sessionMode || null,
      cwd: timeline.cwd,
      workspaceName: timeline.projectHints.workspaceName,
      createdAt: timeline.createdAt,
      lastSeq: timeline.lastSeq,
      mainlineGoal,
      lockMainline: Boolean(cached?.lockMainline),
      pins,
      nodes,
      compactions,
      officialTaskTrees: Array.isArray(timeline.officialTaskTrees) ? timeline.officialTaskTrees : [],
      contextHealth,
      stats: {
        totalTurns: nodes.length,
        mainTurns: nodes.filter((n) => n.branch === "main").length,
        sideTurns: nodes.filter((n) => n.branch === "side").length,
        llmTurns: nodes.filter((n) => n.source === "llm").length,
        pinnedCount: pins.length,
        openIssuesCount: nodes.reduce((acc, n) => acc + (Array.isArray(n.openIssues) ? n.openIssues.length : 0), 0),
        incompleteTurns: nodes.filter((n) => n.status !== "done" && n.status !== "exploring").length,
        summaryCompactions: compactions.filter((c) => c.kind === "summary").length,
        auditedCompactions: compactions.filter((c) => c.kind === "summary" && Boolean(c.audit)).length,
        unauditedCompactions: compactions.filter((c) => c.kind === "summary" && Boolean(c.summaryText) && !c.audit).length,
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

  /**
   * Manage Pinned Intent Anchors (`tree.pins`): toggle a turn pin, add a custom rule pin, or remove a pin.
   */
  async function updatePin(body) {
    const sessionId = String(body?.sessionId || "").trim();
    if (!sessionId) throw new Error("缺少 sessionId");
    const { tree } = await getSessionTree(sessionId);
    const pins = Array.isArray(tree.pins) ? [...tree.pins] : [];
    const action = String(body?.action || "toggle-turn");

    if (action === "toggle-turn") {
      const turn = Number(body?.turn);
      if (!Number.isFinite(turn)) throw new Error("缺少有效轮次号 turn");
      const existingIdx = pins.findIndex((p) => p.turn === turn);
      if (existingIdx >= 0) {
        pins.splice(existingIdx, 1);
      } else {
        const node = (tree.nodes || []).find((n) => n.turn === turn);
        const customText = typeof body?.text === "string" && body.text.trim() ? body.text.trim() : "";
        const anchorText = customText
          || (node ? `${node.title}${node.userTask && node.userTask !== node.title ? "：" + oneLine(node.userTask, 140) : ""}` : `Turn #${turn}`);
        pins.push({
          id: `pin-t${turn}-${Date.now()}`,
          turn,
          text: clipText(anchorText, 240),
          createdAt: Date.now(),
        });
      }
    } else if (action === "add") {
      const text = String(body?.text || "").trim();
      if (!text) throw new Error("锚点约束内容不能为空");
      const turn = Number.isFinite(Number(body?.turn)) ? Number(body.turn) : null;
      pins.push({
        id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        turn,
        text: clipText(text, 240),
        createdAt: Date.now(),
      });
    } else if (action === "remove") {
      const pinId = String(body?.pinId || "").trim();
      const turn = Number.isFinite(Number(body?.turn)) ? Number(body.turn) : null;
      for (let i = pins.length - 1; i >= 0; i -= 1) {
        if ((pinId && pins[i].id === pinId) || (turn !== null && pins[i].turn === turn)) {
          pins.splice(i, 1);
        }
      }
    } else {
      throw new Error(`未知锚点操作: ${action}`);
    }

    tree.pins = pins.slice(0, 40);
    await store.writeTree(tree);
    return (await getSessionTree(sessionId)).tree;
  }

  /**
   * Import an exported `.intent-tree.json` snapshot into the target session, safely merging
   * mainline goal, pinned anchors, manually edited / LLM-analyzed node summaries, and compaction audits.
   */
  async function importTreeSnapshot(body) {
    const sessionId = String(body?.sessionId || "").trim();
    const snap = body?.snapshot;
    if (!sessionId) throw new Error("缺少 sessionId");
    if (!snap || typeof snap !== "object") throw new Error("无效的导入快照 JSON");
    const { tree } = await getSessionTree(sessionId);

    if (typeof snap.mainlineGoal === "string" && snap.mainlineGoal.trim()) {
      tree.mainlineGoal = snap.mainlineGoal.trim().slice(0, 400);
      tree.lockMainline = snap.lockMainline !== false;
    }

    // Merge pins by text/turn deduplication
    const existingPins = Array.isArray(tree.pins) ? [...tree.pins] : [];
    const pinKeys = new Set(existingPins.map((p) => `${p.turn ?? "g"}::${p.text}`));
    if (Array.isArray(snap.pins)) {
      for (const p of snap.pins) {
        if (!p || typeof p.text !== "string" || !p.text.trim()) continue;
        const turnVal = p.turn !== null && p.turn !== undefined && Number.isFinite(Number(p.turn)) ? Number(p.turn) : null;
        const clean = clipText(p.text.trim(), 240);
        const key = `${turnVal ?? "g"}::${clean}`;
        if (pinKeys.has(key)) continue;
        pinKeys.add(key);
        existingPins.push({
          id: String(p.id || `pin-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
          turn: turnVal,
          text: clean,
          createdAt: Number(p.createdAt || Date.now()),
        });
      }
    }
    tree.pins = existingPins.slice(0, 40);

    // Merge imported node titles/branches/summaries/manual edits onto matching turn numbers
    if (Array.isArray(snap.nodes) && Array.isArray(tree.nodes)) {
      const impByTurn = new Map();
      for (const n of snap.nodes) {
        if (n && Number.isFinite(Number(n.turn))) impByTurn.set(Number(n.turn), n);
      }
      for (const cur of tree.nodes) {
        const imp = impByTurn.get(cur.turn);
        if (!imp) continue;
        if (imp.source === "llm" || imp.manualEdit) {
          if (imp.branch === "main" || imp.branch === "side") cur.branch = imp.branch;
          if (typeof imp.branchTopic === "string" && imp.branchTopic.trim()) cur.branchTopic = oneLine(imp.branchTopic, 24);
          if (typeof imp.title === "string" && imp.title.trim()) cur.title = oneLine(imp.title, 48);
          if (typeof imp.userTask === "string" && imp.userTask.trim()) cur.userTask = clipText(imp.userTask, 400);
          if (typeof imp.didWhat === "string" && imp.didWhat.trim()) cur.didWhat = clipText(imp.didWhat, 500);
          if (["done", "partial", "blocked", "aborted", "exploring"].includes(imp.status)) cur.status = imp.status;
          if (Number.isFinite(Number(imp.completion))) cur.completion = Math.max(0, Math.min(100, Math.round(Number(imp.completion))));
          if (Array.isArray(imp.openIssues)) cur.openIssues = imp.openIssues.map((x) => oneLine(String(x || ""), 120)).filter(Boolean).slice(0, 10);
          if (typeof imp.mainlineRelation === "string") cur.mainlineRelation = oneLine(imp.mainlineRelation, 120);
          cur.source = imp.source === "llm" ? "llm" : cur.source;
          cur.manualEdit = Boolean(imp.manualEdit);
        }
      }
    }

    // Merge compaction audits by compactionId (with summarySeq fallback)
    if (Array.isArray(snap.compactions) && Array.isArray(tree.compactions)) {
      const impAudit = new Map();
      const impAuditBySeq = new Map();
      for (const c of snap.compactions) {
        if (!c || !c.audit) continue;
        if (c.compactionId) impAudit.set(c.compactionId, c.audit);
        if (Number.isFinite(Number(c.summarySeq))) impAuditBySeq.set(Number(c.summarySeq), c.audit);
      }
      for (const cur of tree.compactions) {
        if (!cur.audit) {
          const hit = impAudit.get(cur.compactionId)
            || (Number.isFinite(Number(cur.summarySeq)) ? impAuditBySeq.get(Number(cur.summarySeq)) : null);
          if (hit) cur.audit = hit;
        }
      }
    }

    await store.writeTree(tree);
    return (await getSessionTree(sessionId)).tree;
  }

  /**
   * Retrieve lossless verbatim turn content (prompts, assistant replies, tools, errors, todos)
   * directly from the hot-cached timeline without inflating `/tree` responses.
   */
  async function getTurnRaw(sessionId, turnNo) {
    const sid = String(sessionId || "").trim();
    const tn = Number(turnNo);
    if (!sid || !Number.isFinite(tn)) throw new Error("缺少 sessionId 或有效 turn");
    const { timeline } = await getSessionTree(sid);
    const raw = (timeline?.turns || []).find((t) => Number(t.turn) === tn);
    if (!raw) {
      const err = new Error(`未找到轮次 #${tn}`);
      err.code = "SESSION_NOT_FOUND";
      throw err;
    }
    return {
      turn: raw.turn,
      startTime: raw.startTime,
      endTime: raw.endTime,
      endReason: raw.endReason,
      endError: raw.endError || "",
      model: raw.model || "",
      provider: raw.provider || "",
      steps: raw.steps || 0,
      usage: raw.usage || { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 },
      userPrompts: (raw.userPrompts || []).map((p) => ({
        seq: p.seq,
        time: p.time,
        text: clipText(p.text, 16000),
      })),
      assistantTexts: (raw.assistantTexts || []).map((a) => ({
        seq: a.seq,
        step: a.step,
        text: clipText(a.text, 16000),
      })),
      tools: (raw.tools || []).slice(0, 80),
      toolErrors: (raw.toolErrors || []).slice(0, 30),
      touchedFiles: (raw.touchedFiles || []).slice(0, 40),
      todos: (raw.todos || []).slice(0, 20),
    };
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
          version: "0.6.1",
          dshCompat: ">=0.2.0-rc.2 <0.5.0-0",
          dshTarget: "0.4.1-alpha.1",
          supportedLanguages: SUPPORTED_LANGUAGES,
          defaultSettings: DEFAULT_SETTINGS,
          platform: process.platform,
          topmostSupported: process.platform === "win32",
          storeRoot: store.rootDir,
          hasLlm: Boolean(deps.getLlm()),
          hasAuxiliaryModel: Boolean(typeof deps.getAuxiliaryModel === "function" && deps.getAuxiliaryModel()),
          hasSessionQuery: Boolean(deps.getSessionQuery()),
          hasSessionPersistence: Boolean(typeof deps.getSessionPersistence === "function" && deps.getSessionPersistence()),
          settings,
          models,
          errorCount: Array.isArray(errors) ? errors.length : 0,
        });
      }

      if (method === "GET" && subPath === "/standalone") {
        const sid = String(parsedUrl.searchParams.get("sessionId") || latestHostState.activeSessionId || "").trim();
        const theme = String(parsedUrl.searchParams.get("theme") || latestHostState.theme || "dark").trim();
        const pip = parsedUrl.searchParams.get("pip") === "1";
        const defaultTopmost = parsedUrl.searchParams.get("topmost") === "1";
        const popToken = extractPopoutToken(req);
        const html = renderStandaloneHtml({
          sessionId: sid,
          theme,
          popToken,
          pip,
          topmostSupported: process.platform === "win32" && !pip,
          defaultTopmost,
        });
        const respHeaders = {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        };
        if (popToken && verifyPopoutToken(popToken)) {
          respHeaders["Set-Cookie"] = `dit_pop_token=${encodeURIComponent(popToken)}; Path=${API_PREFIX}; HttpOnly; SameSite=Strict`;
        }
        res.writeHead(200, respHeaders);
        return res.end(html);
      }

      if (method === "GET" && (subPath === "/mini-react.js" || subPath === "/client.js")) {
        const filePath = subPath === "/mini-react.js"
          ? path.join(LIB_DIR, "mini-react.js")
          : path.join(PKG_ROOT, "client.js");
        const code = fs.readFileSync(filePath, "utf8");
        res.writeHead(200, {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "no-store",
        });
        return res.end(code);
      }

      if (method === "POST" && subPath === "/popout") {
        if (req.__ditAuthKind === "popout") {
          return sendJson(res, 403, { error: "popout token cannot spawn nested popouts" });
        }
        const body = await readJsonBody(req);
        const sid = String(body.sessionId || latestHostState.activeSessionId || "").trim();
        const theme = body.theme === "light" ? "light" : "dark";
        const alwaysOnTop = body.alwaysOnTop !== false;
        const popToken = mintPopoutToken();
        const hostHeader = String(req.headers.host || "127.0.0.1:43120").trim();
        const q = new URLSearchParams();
        q.set("popToken", popToken);
        if (sid) q.set("sessionId", sid);
        q.set("theme", theme);
        if (alwaysOnTop && process.platform === "win32") q.set("topmost", "1");
        const url = `http://${hostHeader}${API_PREFIX}/standalone?${q.toString()}`;
        const profileDir = path.join(store.rootDir, "popout-profile");
        const result = launchStandaloneAppWindow({
          url,
          profileDir,
          width: body.width || 1120,
          height: body.height || 660,
          alwaysOnTop,
        });
        return sendJson(res, 200, { ok: Boolean(result.launched), ...result });
      }

      if (method === "POST" && subPath === "/popout/topmost") {
        const body = await readJsonBody(req);
        const enabled = Boolean(body.enabled);
        const result = await setWindowsPopoutTopmost(enabled);
        return sendJson(res, 200, { enabled, ...result });
      }

      if (method === "GET" && subPath === "/bridge/stream") {
        const role = parsedUrl.searchParams.get("role") === "popout" ? "popout" : "host";
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
        });
        res.write(`data: ${JSON.stringify({ type: "hello", role })}\n\n`);
        if (role === "popout" && latestHostState.updatedAt > 0) {
          res.write(`data: ${JSON.stringify({ type: "host-state", ...latestHostState })}\n\n`);
        }
        const timer = setInterval(() => {
          try { res.write(": ping\n\n"); } catch { /* closed */ }
        }, 25000);
        const entry = { role, res, timer };
        bridgeClients.add(entry);
        const cleanup = () => {
          clearInterval(timer);
          bridgeClients.delete(entry);
        };
        if (typeof req.on === "function") {
          req.on("close", cleanup);
          req.on("error", cleanup);
        }
        return;
      }

      if (method === "POST" && subPath === "/bridge/state") {
        const body = await readJsonBody(req);
        latestHostState = {
          activeSessionId: String(body.activeSessionId || latestHostState.activeSessionId || ""),
          sessions: Array.isArray(body.sessions) ? body.sessions.slice(0, 80) : latestHostState.sessions,
          theme: body.theme === "light" ? "light" : "dark",
          updatedAt: Date.now(),
        };
        const delivered = pushBridgeEvent("popout", { type: "host-state", ...latestHostState });
        return sendJson(res, 200, { ok: true, delivered });
      }

      if (method === "POST" && subPath === "/bridge/release") {
        const body = await readJsonBody(req);
        const delivered = pushBridgeEvent("host", {
          type: "release",
          text: String(body.text || ""),
          summary: String(body.summary || ""),
          targetMode: String(body.targetMode || "quote"),
          ts: Date.now(),
        });
        return sendJson(res, 200, { ok: true, delivered });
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

      if (method === "GET" && subPath === "/turn-raw") {
        const sessionId = String(parsedUrl.searchParams.get("sessionId") || "").trim();
        const turnNo = Number(parsedUrl.searchParams.get("turn"));
        if (!sessionId || !Number.isFinite(turnNo)) return sendJson(res, 400, { error: "缺少 sessionId 或 turn" });
        const raw = await getTurnRaw(sessionId, turnNo);
        return sendJson(res, 200, { raw });
      }

      if (method === "POST" && subPath === "/pin") {
        const body = await readJsonBody(req);
        const tree = await updatePin(body);
        return sendJson(res, 200, { tree });
      }

      if (method === "POST" && subPath === "/import") {
        const body = await readJsonBody(req, 4 * 1024 * 1024);
        const tree = await importTreeSnapshot(body);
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
          forceAll: Boolean(body.forceAll),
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
    updatePin,
    importTreeSnapshot,
    getTurnRaw,
    mintPopoutToken,
    verifyPopoutToken,
    handleHttp,
  };
}

export function apply(ctx, config = {}) {
  let connectionRef = null;
  let sessionsRef = null;
  let sessionQueryRef = null;
  let sessionDataRef = null;
  let sessionPersistenceRef = null;
  let llmRef = null;
  let auxiliaryModelRef = null;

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
    getSessionData: () => sessionDataRef || tryGet("sessionData"),
    getSessionPersistence: () => sessionPersistenceRef || tryGet("sessionPersistence"),
    getLlm: () => llmRef || tryGet("llm"),
    getAuxiliaryModel: () => auxiliaryModelRef || tryGet("auxiliaryModel"),
  });

  const guard = createGuard(() => connectionRef || tryGet("connection"), runtime.verifyPopoutToken);
  const routeAuthPolicy = createRouteAuthPolicy(runtime.verifyPopoutToken);

  // Cordis 4.3.1-alpha.1 (DSH 0.4.1) fiber liveness & FiberError('NOT_LIVE'|'DISPOSED') guard
  const isHostFiberLive = (host) => {
    const fiber = host?.fiber;
    if (!fiber || typeof fiber !== "object") return true;
    if (typeof fiber.isDisposed === "boolean" && fiber.isDisposed) return false;
    if (typeof fiber.isLive === "boolean") return fiber.isLive;
    return true;
  };
  const isCordisLifecycleError = (err) => {
    const code = String(err?.code || "");
    return code === "NOT_LIVE" || code === "DISPOSED" || code === "INACTIVE_EFFECT";
  };
  const safeEffect = (host, fn, label) => {
    if (!isHostFiberLive(host) || typeof host?.effect !== "function") return;
    try {
      host.effect(fn, label);
    } catch (err) {
      if (!isCordisLifecycleError(err)) throw err;
    }
  };
  const safeInject = (depsList, cb) => {
    if (!isHostFiberLive(ctx) || typeof ctx?.inject !== "function") return;
    try {
      ctx.inject(depsList, (host) => {
        if (!isHostFiberLive(host)) return;
        try {
          cb(host);
        } catch (err) {
          if (!isCordisLifecycleError(err)) throw err;
        }
      });
    } catch (err) {
      if (!isCordisLifecycleError(err)) throw err;
    }
  };

  if (typeof ctx.inject === "function") {
    safeInject(["sessions"], (host) => {
      sessionsRef = host.sessions;
      if (typeof host.on === "function") {
        const offInvalidator = host.on("session/event", (session, event) => {
          if (!session || !event) return undefined;
          if (session.header?.origin === "subagent") return undefined;
          const t = event.type;
          if (t === "turn/end" || t === "compaction/end" || t === "user/message" || t === "assistant/message") {
            runtime.invalidateSession(session.id);
          }
          return undefined;
        });
        safeEffect(host, () => () => {
          if (typeof offInvalidator === "function") offInvalidator();
        }, "dsh-intent-tree: cache invalidator");
      }
    });
    safeInject(["sessionQuery"], (host) => { sessionQueryRef = host.sessionQuery; });
    safeInject(["sessionData"], (host) => { sessionDataRef = host.sessionData; });
    safeInject(["sessionPersistence"], (host) => { sessionPersistenceRef = host.sessionPersistence; });
    safeInject(["llm"], (host) => { llmRef = host.llm; });
    safeInject(["auxiliaryModel"], (host) => { auxiliaryModelRef = host.auxiliaryModel; });
    safeInject(["connection"], (host) => { connectionRef = host.connection; });

    safeInject(["webServer"], (host) => {
      safeEffect(host, () => {
        try {
          return host.webServer.register({
            kind: "prefix",
            path: API_PREFIX,
            auth: routeAuthPolicy,
            handler: async (req, res, peer) => {
              if (!guard(req, res, peer)) return;
              await runtime.handleHttp(req, res);
            },
          });
        } catch (err) {
          console.warn("[dsh-intent-tree] route register failed:", err?.message || err);
          return () => {};
        }
      }, "dsh-intent-tree: http api");
    });

    safeInject(["sessions", "llm"], (host) => {
      const debounceTimers = new Map();
      const scheduleAuto = async (sessionId, kind, turn) => {
        if (!sessionId) return;
        let delayMs = 1800;
        try {
          const preSettings = await runtime.store.readSettings();
          const allow = kind === "compaction"
            ? Boolean(preSettings.autoAuditOnCompaction ?? preSettings.autoAnalyze)
            : Boolean(preSettings.autoAnalyzeOnTurnEnd ?? preSettings.autoAnalyze);
          if (!allow) return;
          if (Number.isFinite(Number(preSettings.autoAnalyzeDebounceMs))) {
            delayMs = Math.max(500, Math.min(15000, Math.round(Number(preSettings.autoAnalyzeDebounceMs))));
          }
        } catch { return; }
        const prev = debounceTimers.get(sessionId);
        if (prev) clearTimeout(prev);
        const timer = setTimeout(async () => {
          debounceTimers.delete(sessionId);
          try {
            const settings = await runtime.store.readSettings();
            const allow = kind === "compaction"
              ? Boolean(settings.autoAuditOnCompaction ?? settings.autoAnalyze)
              : Boolean(settings.autoAnalyzeOnTurnEnd ?? settings.autoAnalyze);
            if (!allow) return;
            const { tree, timeline } = await runtime.getSessionTree(sessionId);
            await runtime.analyzer.startAnalysis({
              sessionId,
              timeline,
              currentTree: tree,
              mode: kind === "compaction" ? "compactions-missing" : "turns-missing",
              targetTurn: turn,
            });
          } catch { /* silent background failure */ }
        }, delayMs);
        debounceTimers.set(sessionId, timer);
      };

      const off = host.on("session/event", (session, event) => {
        if (!session || !event) return undefined;
        if (session.header?.origin === "subagent") return undefined;
        if (event.type === "turn/end") {
          void scheduleAuto(session.id, "turn", event.data?.turn);
        } else if (event.type === "compaction/end" && !event.data?.error) {
          void scheduleAuto(session.id, "compaction");
        }
        return undefined;
      });

      safeEffect(host, () => () => {
        if (typeof off === "function") off();
        for (const t of debounceTimers.values()) clearTimeout(t);
        debounceTimers.clear();
      }, "dsh-intent-tree: live observer");
    });
  }

  return runtime;
}
