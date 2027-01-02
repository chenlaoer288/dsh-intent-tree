/**
 * Session event log extractor & content-aware TF-IDF main/side-branch tree builder
 * for DeepSeek Harness (Windows / macOS / Linux, Web & Desktop).
 *
 * Pure functions — operates on detached `{ header, events }` from `ctx.sessionQuery.readSession()`,
 * `ctx.sessionPersistence`, or a live `Session.snapshotEvents()`. Never mutates any session log.
 */

/**
 * OS-agnostic basename supporting both POSIX (`/`) and Windows (`\`) paths.
 * @param {string} p
 * @returns {string}
 */
export function crossBaseName(p) {
  const clean = String(p || "").replace(/[\\/]+$/, "");
  if (!clean) return "";
  const parts = clean.split(/[\\/]+/);
  return parts[parts.length - 1] || clean;
}

/**
 * OS-agnostic parent directory name supporting both POSIX and Windows paths.
 * @param {string} p
 * @returns {string}
 */
export function crossDirName(p) {
  const clean = String(p || "").replace(/[\\/]+$/, "");
  if (!clean) return "";
  const parts = clean.split(/[\\/]+/);
  return parts.length >= 2 ? parts[parts.length - 2] : "";
}

/**
 * Extract plain visible text from an array of DSH ContentBlocks (ignoring reasoning blocks).
 * @param {readonly any[] | string | undefined | null} content
 * @returns {string}
 */
export function extractTextFromBlocks(content) {
  if (!content) return "";
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") {
      parts.push(block.text);
    } else if (block.type === "file" && block.attachment?.name) {
      parts.push(`[文件: ${block.attachment.name}]`);
    } else if (block.type === "image") {
      parts.push("[图片]");
    }
  }
  return parts.join("\n").trim();
}

/**
 * Normalize whitespace and bound a string cleanly.
 * @param {string} text
 * @param {number} maxLen
 * @returns {string}
 */
export function clipText(text, maxLen = 240) {
  const clean = String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, Math.max(0, maxLen - 1)).trimEnd() + "…";
}

/**
 * Single-line preview for compact card titles.
 * @param {string} text
 * @param {number} maxLen
 * @returns {string}
 */
export function oneLine(text, maxLen = 48) {
  const clean = String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, Math.max(0, maxLen - 1)).trimEnd() + "…";
}

/**
 * Parse file path or target hint out of a tool call's JSON arguments string.
 * @param {string} toolName
 * @param {string} rawArgs
 * @returns {{ target: string, files: string[] }}
 */
function parseToolTarget(toolName, rawArgs) {
  const files = [];
  let target = "";
  if (!rawArgs || typeof rawArgs !== "string") return { target, files };
  try {
    const parsed = JSON.parse(rawArgs);
    if (parsed && typeof parsed === "object") {
      const pathKeys = ["path", "file_path", "filePath", "target", "filename", "directory", "dir", "cwd"];
      for (const k of pathKeys) {
        if (typeof parsed[k] === "string" && parsed[k].trim()) {
          const v = parsed[k].trim();
          files.push(v);
          if (!target) target = v;
        }
      }
      if (!target) {
        for (const k of ["command", "cmd", "query", "pattern", "url", "prompt", "description"]) {
          if (typeof parsed[k] === "string" && parsed[k].trim()) {
            target = oneLine(parsed[k], 60);
            break;
          }
        }
      }
    }
  } catch {
    const m = rawArgs.match(/"(?:path|file_path|filePath|command|query)"\s*:\s*"([^"]{1,120})"/);
    if (m) target = m[1];
  }
  return { target, files };
}

const STOP_LATIN = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "not", "are", "was", "will",
  "can", "but", "all", "one", "use", "get", "set", "new", "run", "add", "true", "false", "null",
  "undefined", "const", "let", "var", "function", "return", "import", "export", "http", "https",
  "run_code", "read_file", "write_file", "edit_file", "bash", "pwsh", "tool", "tools", "json",
  "file", "files", "path", "code", "output", "error", "result", "done", "next", "step",
]);

const STOP_ZH = new Set([
  "一下", "一个", "这个", "那个", "什么", "怎么", "可以", "帮我", "需要", "已经", "现在",
  "但是", "如果", "因为", "所以", "然后", "或者", "以及", "关于", "进行", "使用", "问题",
  "这里", "那里", "没有", "不是", "就是", "还是", "应该", "希望", "不要", "知道", "看看",
  "调用", "工具", "文件", "内容", "继续", "项目", "当前", "完成", "开始", "处理", "结果",
  "本地", "我们", "你的", "我的", "它们", "出来", "进去", "上面", "下面", "里面",
  "之后", "之前", "通过", "根据", "包括", "相关", "所有", "部分", "直接", "自动", "目前",
]);

/**
 * Tokenize CJK + Latin words/paths into a term-frequency map for TF-IDF scoring.
 * @param {string} text
 * @returns {Map<string, number>}
 */
export function tokenizeFreq(text) {
  const tf = new Map();
  if (!text) return tf;
  const lower = String(text).toLowerCase();

  const latin = lower.match(/[a-z][a-z0-9_.-]{2,}/g) || [];
  for (const w of latin) {
    if (STOP_LATIN.has(w) || /^\d+$/.test(w)) continue;
    tf.set(w, (tf.get(w) || 0) + 1);
  }

  const hanRuns = lower.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of hanRuns) {
    if (run.length <= 4) {
      if (!STOP_ZH.has(run)) tf.set(run, (tf.get(run) || 0) + 1);
    } else {
      for (let i = 0; i <= run.length - 2; i += 1) {
        const bi = run.slice(i, i + 2);
        if (!STOP_ZH.has(bi)) tf.set(bi, (tf.get(bi) || 0) + 1);
      }
      for (let i = 0; i <= run.length - 3; i += 2) {
        const tri = run.slice(i, i + 3);
        if (!STOP_ZH.has(tri)) tf.set(tri, (tf.get(tri) || 0) + 1);
      }
    }
  }
  return tf;
}

/**
 * Set variant for quick overlap checks.
 * @param {string} text
 * @returns {Set<string>}
 */
export function tokenizeSemantic(text) {
  return new Set(tokenizeFreq(text).keys());
}

/**
 * Detect whether a `user/message` event is a real human instruction vs synthetic/compaction replacement.
 * @param {any} ev
 * @returns {'human' | 'compaction-replace' | 'injected'}
 */
function classifyUserEvent(ev) {
  if (ev?.surfaceOp && typeof ev.surfaceOp === "object" && ev.surfaceOp.op === "replace") {
    return "compaction-replace";
  }
  const kind = ev?.data?.source?.kind;
  if (!kind || kind === "user") return "human";
  return "injected";
}

/**
 * Localized Chinese descriptions for DSH 0.4.1+ structured tool & turn error codes.
 */
const DSH_ERROR_CODE_LABELS = {
  AUTO_REVIEW_DENIED: "自动权限审查拒绝执行",
  AUTO_REVIEW_STOPPED: "同轮其他调用被自动审查拒绝，本调用连带中止",
  AUTO_REVIEW_USER_REJECTED: "自动审查异常后由用户拒绝执行",
  AUTO_REVIEW_FAILED: "自动权限审查服务异常",
  AUTO_PRESET_UNAVAILABLE: "自动审查预设插件未加载",
  LOCAL_SHELL_INVALID_CONFIG: "本地 Shell 配置参数无效",
  "workspace/installation-directory": "目标路径位于客户端安装目录内，已被安全拦截",
};

function formatDshErrorReason(code, detail) {
  const c = String(code || "").trim();
  const d = oneLine(String(detail || "").trim(), 100);
  const label = c && DSH_ERROR_CODE_LABELS[c] ? DSH_ERROR_CODE_LABELS[c] : "";
  if (label && d && !d.includes(label)) return `[${c}] ${label}：${oneLine(d, 72)}`;
  if (label) return `[${c}] ${label}`;
  if (c && d && !d.includes(c)) return `[${c}] ${d}`;
  return d || c || "tool error";
}

const SESSION_MODE_LABELS = {
  ptc: "智能体模式",
  agent: "智能体模式",
  chat: "聊天模式",
  standard: "传统模式",
  legacy: "传统模式",
  cordis: "传统模式",
  minimal: "极简模式",
};

function normalizeSessionMode(rawPreset) {
  const id = String(rawPreset || "").trim().toLowerCase();
  if (!id) return null;
  return {
    id,
    label: SESSION_MODE_LABELS[id] || id,
  };
}

/**
 * Extract structured turns, compaction events, and project signals from raw DSH session log.
 *
 * @param {{ header?: any, events?: readonly any[] }} snapshot
 */
export function extractSessionTimeline(snapshot) {
  const header = snapshot?.header || {};
  const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
  const sessionId = String(header.id || "");
  const cwd = String(header.cwd || "");
  const createdAt = Number(header.createdAt || 0);
  const lastSeq = events.length > 0 ? Number(events[events.length - 1]?.seq ?? events.length - 1) : -1;
  let sessionMode = normalizeSessionMode(header.agentPreset || header.preset || header.mode);

  /** @type {Map<number, any>} */
  const turnMap = new Map();
  /** @type {Map<number, number>} seq -> turn number */
  const seqToTurn = new Map();
  let activeTurn = 0;
  let syntheticTurnCounter = 0;

  const ensureTurn = (turnNo, seq, time) => {
    let t = turnMap.get(turnNo);
    if (!t) {
      t = {
        turn: turnNo,
        startSeq: seq,
        endSeq: seq,
        startTime: time || 0,
        endTime: time || 0,
        userPrompts: [],
        injectedContextCount: 0,
        assistantTexts: [],
        tools: [],
        toolErrors: [],
        touchedFiles: [],
        todos: [],
        endReason: "running",
        endError: "",
        maxTokensLoweredCap: 0,
        interrupted: false,
        usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0 },
        model: "",
        provider: "",
        steps: 0,
      };
      turnMap.set(turnNo, t);
    }
    if (seq < t.startSeq) t.startSeq = seq;
    if (seq > t.endSeq) t.endSeq = seq;
    if (time && (!t.startTime || time < t.startTime)) t.startTime = time;
    if (time && time > t.endTime) t.endTime = time;
    return t;
  };

  /** @type {Map<string, any>} */
  const compactionById = new Map();
  /** @type {Array<any>} */
  const compactions = [];
  /** @type {Map<string, number>} */
  const fileCounts = new Map();
  /** Official DSH 0.4.0 `@deepseek-ai/dsh-timeline` task tree state reconstructed from tool calls */
  const officialTimelineTrees = new Map(); // treeId -> { id, title, tasks: Map<id, task> }
  let activeOfficialTreeId = "";

  const parseOfficialTimelineTool = (toolName, rawArgs, turnNo) => {
    if (toolName !== "timeline_tree" && toolName !== "timeline_tasks") return;
    if (!rawArgs || typeof rawArgs !== "string") return;
    let parsed = null;
    try { parsed = JSON.parse(rawArgs); } catch { return; }
    if (!parsed || typeof parsed !== "object") return;
    if (toolName === "timeline_tree") {
      const action = String(parsed.action || "");
      const id = String(parsed.id || (action === "start" ? `tree-t${turnNo}` : activeOfficialTreeId) || `tree-t${turnNo}`);
      if (!officialTimelineTrees.has(id)) {
        officialTimelineTrees.set(id, { id, title: String(parsed.title || "任务树").slice(0, 120), startedTurn: turnNo, tasks: new Map() });
      } else if (parsed.title) {
        officialTimelineTrees.get(id).title = String(parsed.title).slice(0, 120);
      }
      activeOfficialTreeId = id;
      return;
    }
    if (toolName === "timeline_tasks" && Array.isArray(parsed.tasks)) {
      const tid = String(parsed.tree || activeOfficialTreeId || "default-tree");
      if (!officialTimelineTrees.has(tid)) {
        officialTimelineTrees.set(tid, { id: tid, title: "官方任务树", startedTurn: turnNo, tasks: new Map() });
      }
      activeOfficialTreeId = tid;
      const tr = officialTimelineTrees.get(tid);
      for (const item of parsed.tasks) {
        if (!item || typeof item !== "object" || !item.id) continue;
        const id = String(item.id).slice(0, 80);
        const prev = tr.tasks.get(id) || { id, parent: null, title: id, status: "pending", weight: 1, updatedTurn: turnNo };
        tr.tasks.set(id, {
          id,
          parent: item.parent !== undefined ? (item.parent === null ? null : String(item.parent)) : prev.parent,
          title: typeof item.title === "string" && item.title.trim() ? oneLine(item.title, 120) : prev.title,
          status: typeof item.status === "string" && item.status.trim() ? String(item.status) : prev.status,
          weight: Number.isFinite(Number(item.weight)) && Number(item.weight) > 0 ? Number(item.weight) : prev.weight,
          updatedTurn: turnNo,
        });
      }
    }
  };

  let currentProvider = "";
  let currentModel = "";
  let eventSessionTitle = "";

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (!ev || typeof ev !== "object") continue;
    const seq = Number(ev.seq ?? i);
    const time = Number(ev.time ?? 0);
    const type = String(ev.type || "");
    const data = ev.data || {};

    if (type === "session/title") {
      const tVal = typeof data.title === "string"
        ? data.title
        : (typeof data.title?.title === "string" ? data.title.title : (typeof data.text === "string" ? data.text : ""));
      if (tVal && tVal.trim()) eventSessionTitle = tVal.trim();
      continue;
    }

    if (type === "request/header" && data?.header?.config) {
      currentProvider = String(data.header.config.provider || currentProvider);
      currentModel = String(data.header.config.model || currentModel);
    } else if (type === "request/context") {
      if (data.provider) currentProvider = String(data.provider);
      if (data.model) currentModel = String(data.model);
    }

    if (type === "agent-preset/selected") {
      const m = normalizeSessionMode(data.preset || data.presetId || data.id || data.mode);
      if (m) sessionMode = m;
      continue;
    }

    if (type === "turn/start") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : ++syntheticTurnCounter;
      activeTurn = turnNo;
      if (turnNo > syntheticTurnCounter) syntheticTurnCounter = turnNo;
      ensureTurn(turnNo, seq, time);
      seqToTurn.set(seq, turnNo);
      continue;
    }

    if (type === "turn/end") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        const reason = data.reason;
        if (reason && typeof reason === "object") {
          t.endReason = String(reason.kind || "completed");
          if (reason.kind === "error") {
            const errCode = reason.error?.code || reason.error?.name || "";
            const errMsg = reason.error?.message || reason.description || reason.message || "";
            if (errMsg || errCode) {
              t.endError = formatDshErrorReason(errCode, errMsg);
            }
          } else if (reason.kind === "max-tokens") {
            const lowered = Number(reason.maxTokens || 0);
            if (Number.isFinite(lowered) && lowered > 0) t.maxTokensLoweredCap = lowered;
          } else if (reason.kind === "aborted" || reason.kind === "cancelled") {
            const desc = reason.description || reason.message || reason.reason || "";
            if (desc) t.endError = String(desc);
          }
        } else {
          t.endReason = "completed";
        }
        seqToTurn.set(seq, turnNo);
      }
      continue;
    }

    if (type === "step/start") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        t.steps += 1;
        seqToTurn.set(seq, turnNo);
      }
      continue;
    }

    if (type === "user/message") {
      const kind = classifyUserEvent(ev);
      if (kind === "compaction-replace") {
        const lastComp = compactions[compactions.length - 1];
        const repText = extractTextFromBlocks(data.content);
        if (lastComp && !lastComp.summaryText && repText) {
          lastComp.summaryText = repText;
        }
        if (activeTurn > 0) seqToTurn.set(seq, activeTurn);
        continue;
      }
      if (activeTurn === 0) {
        activeTurn = ++syntheticTurnCounter;
      }
      const t = ensureTurn(activeTurn, seq, time);
      seqToTurn.set(seq, activeTurn);
      const text = extractTextFromBlocks(data.content);
      if (kind === "human") {
        if (text) t.userPrompts.push({ seq, time, text });
      } else {
        t.injectedContextCount += 1;
      }
      continue;
    }

    if (type === "assistant/message") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : (activeTurn || ++syntheticTurnCounter);
      activeTurn = turnNo;
      const t = ensureTurn(turnNo, seq, time);
      seqToTurn.set(seq, turnNo);
      const text = extractTextFromBlocks(data.message?.content);
      if (text) t.assistantTexts.push({ seq, step: Number(data.step || 0), text });
      if (data.interrupted) t.interrupted = true;
      if (data.usage) {
        t.usage.inputTokens += Number(data.usage.inputTokens || 0);
        t.usage.outputTokens += Number(data.usage.outputTokens || 0);
        t.usage.cacheReadTokens += Number(data.usage.cacheReadTokens || 0);
      }
      const src = data.message?.source;
      if (src?.provider) t.provider = String(src.provider);
      else if (currentProvider && !t.provider) t.provider = currentProvider;
      if (src?.model) t.model = String(src.model);
      else if (currentModel && !t.model) t.model = currentModel;
      // DSH 0.4.1+ (2026-12-23-max-tokens-lowered-cap): capture lowered output cap on finish chunks
      const finReason = data.finishReason || data.reason || data.message?.finishReason || data.chunk?.reason;
      if (finReason && finReason.kind === "max-tokens") {
        const lowered = Number(finReason.maxTokens || 0);
        if (Number.isFinite(lowered) && lowered > 0) t.maxTokensLoweredCap = lowered;
      }
      continue;
    }

    if (type === "assistant/attempt") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        seqToTurn.set(seq, turnNo);
        const finReason = data.finishReason || data.reason || data.chunk?.reason;
        if (finReason && finReason.kind === "max-tokens") {
          const lowered = Number(finReason.maxTokens || 0);
          if (Number.isFinite(lowered) && lowered > 0) t.maxTokensLoweredCap = lowered;
        }
      }
      continue;
    }

    if (type === "tool/call") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        seqToTurn.set(seq, turnNo);
        const toolName = String(data.name || "tool");
        const { target, files } = parseToolTarget(toolName, data.arguments);
        t.tools.push({ name: toolName, target, callId: data.callId || "" });
        parseOfficialTimelineTool(toolName, data.arguments, turnNo);
        for (const f of files) {
          if (!t.touchedFiles.includes(f)) t.touchedFiles.push(f);
          fileCounts.set(f, (fileCounts.get(f) || 0) + 1);
        }
      }
      continue;
    }

    // DSH 0.3.0-rc.4 Programmatic Tool Calling (PTC) batch dispatch events
    if (type === "tool/ptc-dispatch" || type === "tool/ptc-dispatch-start") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        seqToTurn.set(seq, turnNo);
        const rawCalls = Array.isArray(data.calls)
          ? data.calls
          : (data.name || data.tool ? [data] : []);
        for (const c of rawCalls) {
          if (!c || typeof c !== "object") continue;
          const toolName = String(c.name || c.tool || "ptc_tool");
          const rawArgs = typeof c.arguments === "string"
            ? c.arguments
            : (c.input && typeof c.input === "object" ? JSON.stringify(c.input) : (c.arguments && typeof c.arguments === "object" ? JSON.stringify(c.arguments) : ""));
          const { target, files } = parseToolTarget(toolName, rawArgs);
          const cid = String(c.callId || c.id || "");
          if (!cid || !t.tools.some((x) => x.callId && x.callId === cid)) {
            t.tools.push({ name: toolName, target, callId: cid, ptc: true });
          }
          parseOfficialTimelineTool(toolName, rawArgs, turnNo);
          for (const f of files) {
            if (!t.touchedFiles.includes(f)) t.touchedFiles.push(f);
            fileCounts.set(f, (fileCounts.get(f) || 0) + 1);
          }
        }
      }
      continue;
    }

    // DSH 0.3.0 native todo checklist writes
    if (type === "todo/write") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        seqToTurn.set(seq, turnNo);
        const list = Array.isArray(data.todos) ? data.todos : (Array.isArray(data.items) ? data.items : []);
        if (list.length > 0) {
          t.todos = list
            .filter((x) => x && typeof x === "object")
            .map((x) => ({
              content: oneLine(String(x.content || x.text || x.title || ""), 120),
              status: String(x.status || (x.completed ? "completed" : "pending")),
            }))
            .filter((x) => x.content)
            .slice(0, 20);
        }
      }
      continue;
    }

    // DSH 0.3.0 native workspace file-change telemetry
    if (type === "workspace/changes") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        seqToTurn.set(seq, turnNo);
        const changed = Array.isArray(data.files) ? data.files : (Array.isArray(data.changes) ? data.changes : []);
        for (const entry of changed) {
          const fp = typeof entry === "string" ? entry : String(entry?.path || entry?.file || "");
          if (fp && fp.trim()) {
            const cleanFp = fp.trim();
            if (!t.touchedFiles.includes(cleanFp)) t.touchedFiles.push(cleanFp);
            fileCounts.set(cleanFp, (fileCounts.get(cleanFp) || 0) + 1);
          }
        }
      }
      continue;
    }

    if (type === "tool/result") {
      const turnNo = Number.isFinite(Number(data.turn)) ? Number(data.turn) : activeTurn;
      if (turnNo > 0) {
        const t = ensureTurn(turnNo, seq, time);
        seqToTurn.set(seq, turnNo);
        if (data.message?.isError || data.error) {
          const errObj = data.error && typeof data.error === "object" ? data.error : null;
          const errCode = errObj?.code || errObj?.name || "";
          const errDetail = errObj?.message || errObj?.reason || (typeof data.error === "string" ? data.error : "") || oneLine(extractTextFromBlocks(data.message?.content), 120);
          const reason = formatDshErrorReason(errCode, errDetail);
          t.toolErrors.push({
            callId: data.message?.toolCallId || data.callId || "",
            code: String(errCode || ""),
            reason: reason || "tool error",
            stoppedByReview: String(errCode || "") === "AUTO_REVIEW_STOPPED",
          });
        }
      }
      continue;
    }

    if (type === "compaction/start") {
      const cid = String(data.compactionId || `compact-${seq}`);
      const rec = {
        compactionId: cid,
        index: compactions.length + 1,
        kind: "summary",
        startSeq: seq,
        summarySeq: seq,
        endSeq: seq,
        time,
        afterTurn: Number.isFinite(Number(data.turn)) && data.turn !== null ? Number(data.turn) : activeTurn,
        manual: Boolean(data.sourceCommandId),
        summaryText: "",
        shadowedRange: null,
        shadowedSeqs: [],
        shadowedTokenCount: 0,
        provider: "",
        model: "",
        error: "",
        coveredTurns: [],
        coveredTurnRange: null,
        localMissedHints: [],
      };
      compactionById.set(cid, rec);
      compactions.push(rec);
      continue;
    }

    if (type === "compaction/summary") {
      const cid = String(data.compactionId || `compact-${seq}`);
      let rec = compactionById.get(cid);
      if (!rec) {
        rec = {
          compactionId: cid,
          index: compactions.length + 1,
          kind: "summary",
          startSeq: seq,
          summarySeq: seq,
          endSeq: seq,
          time,
          afterTurn: activeTurn,
          manual: Boolean(data.sourceCommandId),
          summaryText: "",
          shadowedRange: null,
          shadowedSeqs: [],
          shadowedTokenCount: 0,
          provider: "",
          model: "",
          error: "",
          coveredTurns: [],
          coveredTurnRange: null,
          localMissedHints: [],
        };
        compactionById.set(cid, rec);
        compactions.push(rec);
      }
      rec.summarySeq = seq;
      rec.endSeq = Math.max(rec.endSeq, seq);
      if (time) rec.time = time;
      rec.summaryText = extractTextFromBlocks(data.summary);
      if (data.shadowedRange) {
        rec.shadowedRange = {
          start: Number(data.shadowedRange.start),
          end: Number(data.shadowedRange.end),
        };
      }
      if (Array.isArray(data.shadowedSeqs)) {
        rec.shadowedSeqs = data.shadowedSeqs.map(Number).filter(Number.isFinite);
      }
      rec.shadowedTokenCount = Number(data.shadowedTokenCount || 0);
      rec.provider = String(data.provider || "");
      rec.model = String(data.model || "");
      continue;
    }

    if (type === "compaction/end") {
      const cid = String(data.compactionId || "");
      const rec = compactionById.get(cid);
      if (rec) {
        rec.endSeq = Math.max(rec.endSeq, seq);
        if (data.error) rec.error = String(data.error);
      }
      continue;
    }

    if (type === "compaction/prune") {
      const rec = {
        compactionId: `prune-${seq}`,
        index: compactions.length + 1,
        kind: "prune",
        startSeq: seq,
        summarySeq: seq,
        endSeq: seq,
        time,
        afterTurn: activeTurn,
        manual: false,
        summaryText: "（无模型工具结果裁剪 / Tool Result Prune）",
        shadowedRange: data.shadowedRange
          ? { start: Number(data.shadowedRange.start), end: Number(data.shadowedRange.end) }
          : null,
        shadowedSeqs: Array.isArray(data.shadowedSeqs) ? data.shadowedSeqs.map(Number).filter(Number.isFinite) : [],
        shadowedTokenCount: Number(data.shadowedTokenCount || 0),
        provider: "",
        model: "",
        error: "",
        coveredTurns: [],
        coveredTurnRange: null,
        localMissedHints: [],
      };
      compactions.push(rec);
    }
  }

  const turns = Array.from(turnMap.values())
    .filter((t) => t.userPrompts.length > 0 || t.assistantTexts.length > 0 || t.tools.length > 0)
    .sort((a, b) => a.turn - b.turn);

  const turnLookup = new Map(turns.map((t) => [t.turn, t]));
  const meaningfulCompactions = [];
  let summaryCounter = 0;

  for (const c of compactions) {
    const coveredSet = new Set();
    for (const s of c.shadowedSeqs) {
      const tn = seqToTurn.get(s);
      if (tn !== undefined && turnLookup.has(tn)) coveredSet.add(tn);
    }
    if (coveredSet.size === 0 && c.shadowedRange) {
      for (const t of turns) {
        if (t.endSeq >= c.shadowedRange.start && t.startSeq <= c.shadowedRange.end) {
          coveredSet.add(t.turn);
        }
      }
    }
    c.coveredTurns = Array.from(coveredSet).sort((a, b) => a - b);
    if (c.coveredTurns.length > 0) {
      c.coveredTurnRange = {
        from: c.coveredTurns[0],
        to: c.coveredTurns[c.coveredTurns.length - 1],
      };
    }
    if (!c.afterTurn || !turnLookup.has(c.afterTurn)) {
      let best = 0;
      for (const t of turns) {
        if (t.startSeq <= c.summarySeq) best = t.turn;
      }
      c.afterTurn = best || (c.coveredTurnRange ? c.coveredTurnRange.to : 0);
    }

    if (c.kind === "summary" && c.summaryText && c.coveredTurns.length > 0) {
      const summaryTokens = tokenizeSemantic(c.summaryText);
      const hints = [];
      for (const tn of c.coveredTurns) {
        const t = turnLookup.get(tn);
        if (!t || t.userPrompts.length === 0) continue;
        const promptText = t.userPrompts.map((p) => p.text).join("\n").trim();
        if (promptText.length < 12) continue;
        const promptTokens = tokenizeSemantic(promptText);
        if (promptTokens.size < 2) continue;
        let overlap = 0;
        for (const tok of promptTokens) {
          if (summaryTokens.has(tok)) overlap += 1;
        }
        const ratio = overlap / promptTokens.size;
        if (ratio < 0.16) {
          hints.push({
            turn: tn,
            coverage: Math.round(ratio * 100),
            userPromptPreview: oneLine(promptText, 110),
          });
        }
      }
      c.localMissedHints = hints.slice(0, 12);
    }

    if (c.kind === "summary") {
      summaryCounter += 1;
      c.summaryIndex = summaryCounter;
    } else {
      c.summaryIndex = 0;
    }
    meaningfulCompactions.push(c);
  }

  const workspaceName = crossBaseName(cwd) || cwd || "当前会话";
  const topFiles = Array.from(fileCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([f]) => f);

  const firstHumanTurns = turns
    .filter((t) => t.userPrompts.length > 0)
    .slice(0, 2)
    .map((t) => oneLine(t.userPrompts.map((p) => p.text).join(" "), 120));
  const initialGoal = firstHumanTurns.length > 0
    ? `${workspaceName}：${firstHumanTurns[0]}`
    : workspaceName;

  const officialTaskTrees = Array.from(officialTimelineTrees.values()).map((tr) => {
    const tasks = Array.from(tr.tasks.values());
    const activeTasks = tasks.filter((x) => x.status !== "retired");
    const totalWeight = activeTasks.reduce((acc, x) => acc + (x.weight || 1), 0) || 1;
    const doneWeight = activeTasks.filter((x) => x.status === "completed").reduce((acc, x) => acc + (x.weight || 1), 0);
    return {
      id: tr.id,
      title: tr.title,
      startedTurn: tr.startedTurn,
      active: tr.id === activeOfficialTreeId,
      total: activeTasks.length,
      completed: activeTasks.filter((x) => x.status === "completed").length,
      inProgress: activeTasks.filter((x) => x.status === "in_progress").length,
      blocked: activeTasks.filter((x) => x.status === "blocked").length,
      paused: activeTasks.filter((x) => x.status === "paused").length,
      pending: activeTasks.filter((x) => x.status === "pending").length,
      progressPct: Math.round((doneWeight / totalWeight) * 100),
      tasks: tasks.slice(0, 60),
    };
  });

  return {
    sessionId,
    sessionTitle: eventSessionTitle,
    sessionMode,
    cwd,
    createdAt,
    lastSeq,
    turns,
    compactions: meaningfulCompactions,
    officialTaskTrees,
    projectHints: {
      workspaceName,
      topFiles,
      initialGoal,
    },
  };
}

/**
 * Zero-cost deterministic guardrail checking pinned intent anchors against a compaction summary.
 * Surfaces any active pin whose semantic tokens have low coverage in the compaction text.
 *
 * @param {any} compaction
 * @param {readonly any[]} pins
 * @returns {Array<{ id: string, turn: number | null, text: string, coverage: number }>}
 */
export function auditPinsAgainstCompaction(compaction, pins = []) {
  if (!compaction || compaction.kind !== "summary" || !compaction.summaryText || !Array.isArray(pins) || pins.length === 0) {
    return [];
  }
  const summaryTokens = tokenizeSemantic(compaction.summaryText);
  const summaryLower = String(compaction.summaryText || "").toLowerCase();
  const afterTurn = Number(compaction.afterTurn || 0);
  const missing = [];

  for (const pin of pins) {
    if (!pin || typeof pin.text !== "string" || !pin.text.trim()) continue;
    if (pin.turn !== null && pin.turn !== undefined && Number.isFinite(Number(pin.turn)) && afterTurn > 0) {
      if (Number(pin.turn) > afterTurn) continue; // pin was created after this compaction
    }
    const cleanText = pin.text.trim();
    if (cleanText.length >= 4 && summaryLower.includes(cleanText.toLowerCase().slice(0, 24))) {
      continue;
    }
    const pinTokens = tokenizeSemantic(cleanText);
    if (pinTokens.size === 0) continue;
    let hit = 0;
    for (const tok of pinTokens) {
      if (summaryTokens.has(tok)) hit += 1;
    }
    const ratio = hit / pinTokens.size;
    if (ratio < 0.25) {
      missing.push({
        id: String(pin.id || ""),
        turn: pin.turn !== null && pin.turn !== undefined && Number.isFinite(Number(pin.turn)) ? Number(pin.turn) : null,
        text: oneLine(cleanText, 140),
        coverage: Math.round(ratio * 100),
      });
    }
  }
  return missing;
}

/**
 * Compute session-wide Context Health & Compaction Fidelity Radar telemetry
 * (tokens, cache hit rate, tool error ratio, mainline focus, and per-turn sawtooth series).
 */
export function computeContextHealth(turns = [], compactions = [], nodes = []) {
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalTools = 0;
  let toolErrorCount = 0;
  let peakTurnInputTokens = 0;
  let truncatedTurnsCount = 0;

  const turnSeries = [];
  for (const t of turns || []) {
    const inp = Number(t?.usage?.inputTokens || 0);
    const out = Number(t?.usage?.outputTokens || 0);
    const cache = Number(t?.usage?.cacheReadTokens || 0);
    const toolsLen = Array.isArray(t?.tools) ? t.tools.length : Number(t?.toolsCount || 0);
    // Exclude sibling AUTO_REVIEW_STOPPED calls from inflating distinct tool failure counts
    const errLen = Array.isArray(t?.toolErrors)
      ? t.toolErrors.filter((e) => !e?.stoppedByReview).length
      : 0;
    const isTruncated = t?.endReason === "max-tokens" || Number(t?.maxTokensLoweredCap || 0) > 0;
    if (isTruncated) truncatedTurnsCount += 1;
    totalInputTokens += inp;
    totalOutputTokens += out;
    totalCacheReadTokens += cache;
    totalTools += toolsLen;
    toolErrorCount += errLen;
    if (inp > peakTurnInputTokens) peakTurnInputTokens = inp;
    turnSeries.push({
      turn: Number(t.turn),
      inputTokens: inp,
      outputTokens: out,
      cacheReadTokens: cache,
      tools: toolsLen,
      errors: errLen,
      loweredCap: Number(t?.maxTokensLoweredCap || 0) || undefined,
    });
  }

  const summaryComps = (compactions || []).filter((c) => c.kind === "summary");
  const shadowedTokensTotal = (compactions || []).reduce((acc, c) => acc + Number(c?.shadowedTokenCount || 0), 0);
  const audited = summaryComps.filter((c) => c.audit && Number.isFinite(Number(c.audit.fidelityScore)));
  const avgFidelity = audited.length > 0
    ? Math.round(audited.reduce((acc, c) => acc + Number(c.audit.fidelityScore), 0) / audited.length)
    : null;
  const fidelityTrend = summaryComps.map((c) => ({
    index: c.summaryIndex || c.index,
    afterTurn: Number(c.afterTurn || 0),
    shadowedTokens: Number(c.shadowedTokenCount || 0),
    fidelityScore: c.audit && Number.isFinite(Number(c.audit.fidelityScore)) ? Number(c.audit.fidelityScore) : null,
    missingPinsCount: Array.isArray(c.missingPins) ? c.missingPins.length : 0,
  }));

  const cacheHitRate = totalInputTokens > 0
    ? Math.max(0, Math.min(100, Math.round((totalCacheReadTokens / totalInputTokens) * 100)))
    : 0;
  const nodeList = Array.isArray(nodes) ? nodes : [];
  const mainCount = nodeList.filter((n) => n.branch === "main").length;
  const mainlineRatio = nodeList.length > 0 ? Math.round((mainCount / nodeList.length) * 100) : 100;

  // Segmented status breakdown & session elapsed duration (inspired by official @deepseek-ai/dsh-timeline)
  const statusCounts = { done: 0, partial: 0, blocked: 0, aborted: 0, exploring: 0 };
  let firstTs = 0;
  let lastTs = 0;
  for (const n of nodeList) {
    const k = statusCounts[n.status] !== undefined ? n.status : "partial";
    statusCounts[k] += 1;
    const st = Number(n.startTime || 0);
    const et = Number(n.endTime || n.startTime || 0);
    if (st > 0 && (!firstTs || st < firstTs)) firstTs = st;
    if (et > lastTs) lastTs = et;
  }
  const elapsedMs = firstTs > 0 && lastTs >= firstTs ? lastTs - firstTs : 0;
  const mainCompleted = nodeList.filter((n) => n.branch === "main" && n.status === "done").length;
  const mainProgressPct = mainCount > 0 ? Math.round((mainCompleted / mainCount) * 100) : 0;

  return {
    totalInputTokens,
    totalOutputTokens,
    totalCacheReadTokens,
    cacheHitRate,
    peakTurnInputTokens,
    shadowedTokensTotal,
    totalTools,
    toolErrorCount,
    truncatedTurnsCount,
    mainlineRatio,
    avgFidelity,
    fidelityTrend,
    turnSeries,
    statusCounts,
    elapsedMs,
    mainProgressPct,
  };
}

/**
 * Extract likely unresolved questions / pending options from an assistant response text.
 */
function extractHeuristicOpenIssues(assistantText, toolErrors, endReason, todos = [], endError = "", maxTokensLoweredCap = 0) {
  const issues = [];
  if (endReason === "aborted" || endReason === "cancelled") {
    issues.push(endError ? `本轮被中断：${oneLine(endError, 80)}` : "本轮被手动中断，任务尚未完整收尾");
  } else if (endReason === "error") {
    issues.push(endError ? `本轮执行报错中断：${oneLine(endError, 80)}` : "本轮执行报错中断，需要排查修复");
  } else if (endReason === "max-tokens" || maxTokensLoweredCap > 0) {
    issues.push(
      maxTokensLoweredCap > 0
        ? `输出触达被 DSH 下调的 Token 上限（${maxTokensLoweredCap}），回复可能被截断`
        : "输出触达 Token 上限，回复可能被截断"
    );
  } else if (endReason === "interrupted") {
    issues.push("本轮因进程异常中断，结果可能不完整");
  }

  const primaryErrors = (Array.isArray(toolErrors) ? toolErrors : []).filter((e) => !e?.stoppedByReview);
  const effectiveErrors = primaryErrors.length > 0 ? primaryErrors : (Array.isArray(toolErrors) ? toolErrors : []);
  if (effectiveErrors.length > 0) {
    issues.push(`有 ${effectiveErrors.length} 次工具执行失败：${oneLine(effectiveErrors[0].reason, 80)}`);
  }

  for (const td of (Array.isArray(todos) ? todos : [])) {
    if (td && td.content && td.status !== "completed" && td.status !== "done" && td.status !== "cancelled") {
      const label = `未完成待办：${oneLine(td.content, 88)}`;
      if (!issues.includes(label)) {
        issues.push(label);
        if (issues.length >= 4) break;
      }
    }
  }

  const lines = String(assistantText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = Math.max(0, lines.length - 16); i < lines.length; i += 1) {
    const line = lines[i];
    if (line.length < 6 || line.length > 140) continue;
    const isPending =
      /[？?]$/.test(line) ||
      /(待确认|待解决|尚未|还没|下一步|可选方案|你可以选择|是否需要|你更倾向|TODO|FIXME)/i.test(line);
    if (isPending) {
      const cleaned = line.replace(/^[-*•\d.)\s]+/, "").trim();
      if (cleaned && !issues.includes(cleaned)) {
        issues.push(oneLine(cleaned, 100));
        if (issues.length >= 4) break;
      }
    }
  }
  return issues;
}

/**
 * Universal side-intent rules (works across software dev, research, writing, and design workflows).
 */
const SIDE_INTENT_RULES = [
  { topic: "临时问答", penalty: 36, re: /^(顺便|另外|插一句|问一下|先问个|题外话|岔开|临时|顺带|by the way|btw|quick question|aside)/i },
  { topic: "进度审计", penalty: 24, re: /(状态总?报告|盘点|回顾每轮|读取每轮|梳理.*进度|总结.*轨迹|检查一下.*漏了|查漏补缺|复盘|审计|status report|recap)/i },
  { topic: "环境配置", penalty: 26, re: /(代理|proxy|环境变量|端口|安装插件|插件|pip|npm|pnpm|brew|conda|docker|cuda|显存|cookie|登录|账号|订阅|token.*耗|config)/i },
  { topic: "资料检索", penalty: 22, re: /(帮我找|搜一下|查一下|网上找|参考图|参考视频|参考资料|下载.*资料|找.*素材|素材清单|官方文档|search for|look up)/i },
  { topic: "方案探讨", penalty: 18, re: /(我想了一下|有个想法|探讨|对比一下|哪种方案|你觉得.*好不好|可行吗|要不要试试|分工|compare|trade-?off|brainstorm)/i },
  { topic: "排错调试", penalty: 16, re: /(为什么.*打不开|怎么.*报错|黑屏|白屏|卡死了|连不上|超时|timeout|403|404|502|503|exception|traceback)/i },
];

const MAIN_INTENT_RE = /(继续本项目|继续推进|继续修复|继续完善|继续处理|按计划|主线|重置|重构|实现|编写|修改|修复.*(?:bug|测试|问题|失败)|构建|渲染|部署|验收|单元测试|合并|提交|implement|refactor|continue|fix)/i;

const TOPIC_DETECTORS = [
  { topic: "进度审计", re: /(状态总?报告|盘点|回顾每轮|读取每轮|梳理.*进度|总结.*轨迹|复盘|审计|status|recap)/i },
  { topic: "环境配置", re: /(代理|proxy|环境变量|端口|安装插件|插件|docker|brew|npm|pnpm|pip|cookie|账号|订阅|env)/i },
  { topic: "资料检索", re: /(帮我找|搜一下|查一下|参考图|参考视频|参考资料|素材|检索|文档|docs|research)/i },
  { topic: "方案探讨", re: /(我想了一下|有个想法|探讨|对比一下|哪种方案|你觉得|可行吗|分工|architecture|design)/i },
  { topic: "排错调试", re: /(报错|失败|打不开|黑屏|白屏|卡死|连不上|超时|timeout|bug|debug|error|403|404|502|503)/i },
  { topic: "视觉与建模", re: /(地图|场景|建筑|三维|3d|模型|blender|贴图|材质|渲染|ui|样式|布局|动画)/i },
  { topic: "内容与创作", re: /(文案|生图|提示词|prompt|分镜|画风|视频|音频|音乐|写作|大纲|章节)/i },
  { topic: "代码与测试", re: /(脚本|函数|接口|api|组件|前端|后端|数据库|测试|unit test|github|仓库|ci)/i },
];

/**
 * Detect side-intent cue & suggested branch topic from turn prompt text.
 */
function detectSideIntent(prompt) {
  const txt = String(prompt || "").trim();
  if (!txt) return { matched: false, topic: "", penalty: 0 };
  for (const rule of SIDE_INTENT_RULES) {
    if (rule.re.test(txt)) {
      return { matched: true, topic: rule.topic, penalty: rule.penalty };
    }
  }
  return { matched: false, topic: "", penalty: 0 };
}

/**
 * Compute cosine similarity between two TF-IDF weighted vectors (Maps).
 */
function cosineSim(a, b) {
  if (!a || !b || a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, va] of a) {
    normA += va * va;
    const vb = b.get(k);
    if (vb) dot += va * vb;
  }
  for (const vb of b.values()) normB += vb * vb;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Pick a clean, human-readable Chinese topic label for a side branch.
 */
function inferSideTopic(prompt, fallbackTitle) {
  const txt = `${prompt || ""} ${fallbackTitle || ""}`;
  for (const d of TOPIC_DETECTORS) {
    if (d.re.test(txt)) return d.topic;
  }
  const clean = String(fallbackTitle || "")
    .replace(/^\[[^\]]+\]\s*/, "")
    .replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "")
    .slice(0, 6);
  return clean.length >= 2 ? clean : "支线探索";
}

/**
 * Build a content-aware TF-IDF main/side-branch task tree from extracted raw turns.
 * Preserves any existing LLM-analyzed or manually edited nodes whose turn fingerprint matches.
 *
 * @param {ReturnType<typeof extractSessionTimeline>} timeline
 * @param {Record<string, any>} existingNodesByTurn
 * @param {string} lockedMainlineGoal
 * @returns {{ mainlineGoal: string, nodes: Array<any> }}
 */
export function buildMergedTreeNodes(timeline, existingNodesByTurn = {}, lockedMainlineGoal = "") {
  const turns = timeline.turns || [];
  const N = turns.length;
  const hasLockedGoal = Boolean(lockedMainlineGoal && lockedMainlineGoal.trim());
  const mainlineGoal = hasLockedGoal ? lockedMainlineGoal.trim() : timeline.projectHints.initialGoal;

  // 1. Per-turn term frequency maps (user prompt weighted 2x over assistant summary)
  const turnTfs = turns.map((t) => {
    const rawPrompt = t.userPrompts.map((p) => p.text).join("\n").trim();
    const rawAssistant = t.assistantTexts.length > 0 ? t.assistantTexts[t.assistantTexts.length - 1].text : "";
    const fileHints = t.touchedFiles.map((f) => `${crossBaseName(f)} ${crossDirName(f)}`).join(" ");
    const doc = `${rawPrompt}\n${rawPrompt}\n${fileHints}\n${rawAssistant.slice(0, 220)}`;
    return tokenizeFreq(doc);
  });

  // 2. Document frequency & IDF across the entire session
  const df = new Map();
  for (const tf of turnTfs) {
    for (const term of tf.keys()) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }
  const idf = new Map();
  for (const [term, count] of df) {
    if (N >= 12 && count / N > 0.6) {
      idf.set(term, 0.15);
    } else {
      idf.set(term, Math.log((N + 1) / (count + 0.5)) + 0.5);
    }
  }

  const toTfIdf = (tf) => {
    const vec = new Map();
    for (const [term, freq] of tf) {
      const w = (1 + Math.log(freq)) * (idf.get(term) ?? 1.2);
      if (w > 0.05) vec.set(term, w);
    }
    return vec;
  };
  const turnVecs = turnTfs.map(toTfIdf);

  // 3. Build Project Mainline Centroid
  const centroid = new Map();
  const addToCentroid = (vec, weight) => {
    for (const [k, v] of vec) {
      centroid.set(k, (centroid.get(k) || 0) + v * weight);
    }
  };

  if (hasLockedGoal) {
    addToCentroid(toTfIdf(tokenizeFreq(mainlineGoal)), 4.0);
  }
  for (const f of timeline.projectHints.topFiles.slice(0, 8)) {
    addToCentroid(toTfIdf(tokenizeFreq(`${crossBaseName(f)} ${crossDirName(f)}`)), 1.5);
  }

  for (let i = 0; i < N; i += 1) {
    const t = turns[i];
    const prompt = t.userPrompts.map((p) => p.text).join("\n").trim();
    const side = detectSideIntent(prompt);
    const hasMainCue = MAIN_INTENT_RE.test(prompt);
    const productiveWeight =
      (i === 0 ? 1.8 : 1.0) *
      (side.matched ? 0.15 : 1.0) *
      (hasMainCue ? 1.5 : 1.0) *
      (t.touchedFiles.length > 0 ? 1.3 : 1.0);
    addToCentroid(turnVecs[i], productiveWeight);
  }

  if (centroid.size > 80) {
    const topTerms = Array.from(centroid.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 80);
    centroid.clear();
    for (const [k, v] of topTerms) centroid.set(k, v);
  }

  const topFileSet = new Set(timeline.projectHints.topFiles.map((f) => f.toLowerCase()));

  // 4. Compute per-turn raw relevance score
  const rawMetrics = turns.map((t, idx) => {
    const rawPrompt = t.userPrompts.map((p) => p.text).join("\n").trim();
    const rawAssistant = t.assistantTexts.length > 0 ? t.assistantTexts[t.assistantTexts.length - 1].text : "";
    const sim = cosineSim(turnVecs[idx], centroid);
    const sideIntent = detectSideIntent(rawPrompt);
    const hasMainCue = MAIN_INTENT_RE.test(rawPrompt);
    const touchesCoreFile = t.touchedFiles.some((f) => topFileSet.has(f.toLowerCase()));
    const prevSim = idx > 0 ? cosineSim(turnVecs[idx], turnVecs[idx - 1]) : 0;

    let rawScore = sim * 100;
    if (touchesCoreFile) rawScore += 14;
    if (hasMainCue && !sideIntent.matched) rawScore += 14;
    if (prevSim > 0.25 && !sideIntent.matched) rawScore += 8;
    if (sideIntent.matched) rawScore -= sideIntent.penalty;
    if (rawPrompt.length > 0 && rawPrompt.length < 18 && !hasMainCue && t.tools.length === 0) {
      rawScore -= 10;
    }
    if (idx === 0) rawScore = Math.max(rawScore, 88);

    return { rawPrompt, rawAssistant, sim, sideIntent, hasMainCue, touchesCoreFile, rawScore };
  });

  // 5. Percentile calibration for clean main/side separation across long sessions
  const sortedScores = rawMetrics.map((m) => m.rawScore).sort((a, b) => a - b);
  const p15 = sortedScores[Math.floor(sortedScores.length * 0.15)] ?? 0;
  const p85 = sortedScores[Math.floor(sortedScores.length * 0.85)] ?? 60;
  const span = Math.max(12, p85 - p15);

  const nodes = [];
  let lastMainTurn = null;
  let lastSideTurn = null;
  let lastSideVec = null;
  let lastSideTopic = "";

  for (let idx = 0; idx < N; idx += 1) {
    const t = turns[idx];
    const m = rawMetrics[idx];
    const fingerprint = `${t.startSeq}:${t.endSeq}:${t.assistantTexts.length}:${t.endReason}`;
    const existing = existingNodesByTurn[String(t.turn)];

    // Preserve already-summarized LLM turns across minor endSeq drift (e.g. trailing
    // assistant/attempt, workspace/changes, todo/write, or parser version updates) as
    // long as the turn was already finished and no new prompts or replies were appended.
    const prevFpParts = typeof existing?.eventFingerprint === "string" ? existing.eventFingerprint.split(":") : [];
    const prevFpAssistCount = prevFpParts.length >= 3 && Number.isFinite(Number(prevFpParts[2]))
      ? Number(prevFpParts[2])
      : null;
    const prevFpEndReason = prevFpParts.length >= 4 ? prevFpParts.slice(3).join(":") : "";
    const prevAssistCount = Number.isFinite(Number(existing?.analyzedAssistantCount))
      ? Number(existing.analyzedAssistantCount)
      : prevFpAssistCount;
    const prevPromptCount = Number.isFinite(Number(existing?.analyzedPromptCount))
      ? Number(existing.analyzedPromptCount)
      : null;
    const prevFinished = Boolean(
      (existing?.endReason && existing.endReason !== "running") ||
      (prevFpEndReason && prevFpEndReason !== "running")
    );
    const curFinished = Boolean(t.endReason && t.endReason !== "running");
    const contentUnchanged =
      (prevAssistCount === null || t.assistantTexts.length <= prevAssistCount) &&
      (prevPromptCount === null || t.userPrompts.length <= prevPromptCount);
    const keepExistingLlm = Boolean(
      existing &&
      existing.source === "llm" &&
      (existing.eventFingerprint === fingerprint || (prevFinished && curFinished && contentUnchanged))
    );

    if (existing && (existing.manualEdit || keepExistingLlm)) {
      const kept = {
        ...existing,
        eventFingerprint: fingerprint,
        analyzedAssistantCount: Number.isFinite(Number(existing.analyzedAssistantCount))
          ? Number(existing.analyzedAssistantCount)
          : (prevAssistCount !== null ? prevAssistCount : t.assistantTexts.length),
        analyzedPromptCount: Number.isFinite(Number(existing.analyzedPromptCount))
          ? Number(existing.analyzedPromptCount)
          : t.userPrompts.length,
        startSeq: t.startSeq,
        endSeq: t.endSeq,
        startTime: t.startTime,
        endTime: t.endTime,
        tokenUsage: t.usage,
        toolsCount: t.tools.length,
        touchedFiles: t.touchedFiles.slice(0, 8),
        firstToolCallId: (t.tools.find((x) => x.callId) || {}).callId || "",
        endReason: t.endReason,
      };
      if (kept.branch === "main") {
        lastMainTurn = kept.turn;
        lastSideTurn = null;
        lastSideVec = null;
      } else {
        lastSideTurn = kept.turn;
        lastSideVec = turnVecs[idx];
        lastSideTopic = kept.branchTopic || "";
      }
      nodes.push(kept);
      continue;
    }

    let relevance;
    if (idx === 0) {
      relevance = 96;
    } else if (N >= 8) {
      const normalized = 36 + ((m.rawScore - p15) / span) * 56;
      relevance = Math.round(normalized);
      if (m.sideIntent.matched) {
        relevance = Math.max(22, Math.min(48, Math.round(48 - m.sideIntent.penalty * 0.45 + m.sim * 18)));
      }
      if (m.hasMainCue && !m.sideIntent.matched) relevance = Math.max(relevance, 70);
      relevance = Math.max(20, Math.min(98, relevance));
    } else {
      relevance = Math.round(44 + m.sim * 48 + (m.touchesCoreFile ? 14 : 0) + (m.hasMainCue ? 16 : 0) - m.sideIntent.penalty);
      relevance = Math.max(20, Math.min(98, relevance));
    }

    const branch = idx === 0 || (relevance >= 52 && !(m.sideIntent.matched && m.sideIntent.penalty >= 18))
      ? "main"
      : "side";

    const title = m.rawPrompt
      ? oneLine(m.rawPrompt.replace(/^[#\s>*-]+/, ""), 28)
      : (t.tools.length > 0 ? `执行 ${t.tools[0].name}` : `轮次 #${t.turn}`);

    let parentTurn = null;
    let branchTopic = "主线推进";

    if (branch === "main") {
      parentTurn = lastMainTurn;
      lastMainTurn = t.turn;
      lastSideTurn = null;
      lastSideVec = null;
      lastSideTopic = "";
    } else {
      const topicGuess = m.sideIntent.matched ? m.sideIntent.topic : inferSideTopic(m.rawPrompt, title);
      const continuesPrevSide =
        lastSideTurn !== null &&
        lastSideVec !== null &&
        (cosineSim(turnVecs[idx], lastSideVec) >= 0.22 || (m.sideIntent.matched && m.sideIntent.topic === lastSideTopic));

      if (continuesPrevSide) {
        parentTurn = lastSideTurn;
        branchTopic = lastSideTopic || topicGuess;
      } else {
        parentTurn = lastMainTurn;
        branchTopic = topicGuess;
      }
      lastSideTurn = t.turn;
      lastSideVec = turnVecs[idx];
      lastSideTopic = branchTopic;
    }

    const openIssues = extractHeuristicOpenIssues(m.rawAssistant, t.toolErrors, t.endReason, t.todos, t.endError, t.maxTokensLoweredCap);

    let status = "done";
    let completion = 90;
    if (t.endReason === "aborted" || t.interrupted) {
      status = "aborted";
      completion = 35;
    } else if (t.endReason === "error" || (t.toolErrors.length > 0 && !m.rawAssistant)) {
      status = "blocked";
      completion = 30;
    } else if (t.endReason === "running") {
      status = "partial";
      completion = 50;
    } else if (t.endReason === "max-tokens") {
      status = "partial";
      completion = 65;
    } else if (openIssues.length >= 2) {
      status = "partial";
      completion = 70;
    } else if (branch === "side" && t.tools.length === 0) {
      status = "exploring";
      completion = 85;
    } else if (openIssues.length === 0 && m.rawAssistant) {
      status = "done";
      completion = 100;
    }

    const userTask = m.rawPrompt
      ? clipText(m.rawPrompt, 260)
      : "（系统自动续跑 / 无显式新用户输入）";

    const toolSummaryParts = [];
    if (t.touchedFiles.length > 0) {
      const shortFiles = t.touchedFiles.slice(0, 4).map((f) => crossBaseName(f));
      toolSummaryParts.push(`涉及文件：${shortFiles.join("、")}${t.touchedFiles.length > 4 ? ` 等 ${t.touchedFiles.length} 项` : ""}`);
    }
    if (t.tools.length > 0) {
      const uniqTools = Array.from(new Set(t.tools.map((x) => x.name))).slice(0, 4);
      toolSummaryParts.push(`调用 ${t.tools.length} 次工具（${uniqTools.join("/")}）`);
    }
    const assistantBrief = m.rawAssistant ? clipText(m.rawAssistant, 260) : "（本轮未输出文本回复）";
    const didWhat = toolSummaryParts.length > 0
      ? `${toolSummaryParts.join("；")}。\n${assistantBrief}`
      : assistantBrief;

    const mainlineRelation = branch === "main"
      ? (idx === 0 ? "确立本会话起始目标与主线基准" : `内容直接推进项目核心主线（主题相关性 ${relevance}%）`)
      : `偏离主线归入「${branchTopic}」支线（主线相关性 ${relevance}%）`;

    nodes.push({
      turn: t.turn,
      branch,
      relevance,
      parentTurn,
      branchTopic,
      title,
      userTask,
      didWhat,
      status,
      completion,
      openIssues,
      mainlineRelation,
      source: "heuristic",
      manualEdit: false,
      eventFingerprint: fingerprint,
      startSeq: t.startSeq,
      endSeq: t.endSeq,
      startTime: t.startTime,
      endTime: t.endTime,
      tokenUsage: t.usage,
      toolsCount: t.tools.length,
      touchedFiles: t.touchedFiles.slice(0, 8),
      firstToolCallId: (t.tools.find((x) => x.callId) || {}).callId || "",
      endReason: t.endReason,
      maxTokensLoweredCap: t.maxTokensLoweredCap || 0,
    });
  }

  return { mainlineGoal, nodes };
}
