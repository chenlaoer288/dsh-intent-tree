/**
 * Atomic JSON persistence store for dsh-intent-tree.
 * Keeps analyzed trees, compaction audits, manual overrides, and plugin settings
 * under `$DSH_HOME/data/dsh-intent-tree/` (Windows / macOS / Linux) without ever
 * touching raw session logs.
 */

import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

export const SUPPORTED_LANGUAGES = Object.freeze(["auto", "zh-CN", "zh-TW", "en", "ja", "ko"]);

export const DEFAULT_SETTINGS = Object.freeze({
  // Core & sidecar model
  provider: "",
  model: "",
  reasoningEffort: "",
  batchSize: 6,

  // Language / i18n
  language: "auto",

  // Automation & incremental execution
  incrementalOnly: true,
  autoAnalyze: false,
  autoAnalyzeOnTurnEnd: false,
  autoAuditOnCompaction: false,
  autoAnalyzeDebounceMs: 1800,
  autoFollowActiveSession: true,
  popoutAlwaysOnTop: true,
  defaultHandoffHandshake: true,
  autoVerticalOnNarrow: true,

  // Layout & visibility
  defaultViewMode: "graph",
  defaultDirection: "auto",
  defaultOverlayMode: "float",
  defaultOpacity: 0.94,
  showFloatingPill: true,
  showInputTrigger: true,
  showSubbar: true,
  showSegmentedProgress: true,
  showSessionModeBadge: true,
  showCompactionNodes: true,
  showPruneMarkers: false,
  showSideBranches: true,
  showCardQuickRecall: true,
  showNodeMeta: true,
  compactToolbar: false,
  showReauditAllBtn: false,
  showTermTooltips: true,
});

const VALID_VIEW_MODES = new Set(["graph", "list"]);
const VALID_DIRECTIONS = new Set(["auto", "horizontal", "vertical"]);
const VALID_OVERLAY_MODES = new Set(["quarter", "half", "float", "wide"]);

function normalizeSettingsRecord(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const legacyAuto = typeof src.autoAnalyze === "boolean" ? src.autoAnalyze : DEFAULT_SETTINGS.autoAnalyze;
  const autoTurn = typeof src.autoAnalyzeOnTurnEnd === "boolean" ? src.autoAnalyzeOnTurnEnd : legacyAuto;
  const autoComp = typeof src.autoAuditOnCompaction === "boolean" ? src.autoAuditOnCompaction : legacyAuto;
  const lang = typeof src.language === "string" && SUPPORTED_LANGUAGES.includes(src.language)
    ? src.language
    : DEFAULT_SETTINGS.language;
  return {
    ...DEFAULT_SETTINGS,
    provider: typeof src.provider === "string" ? src.provider.trim() : DEFAULT_SETTINGS.provider,
    model: typeof src.model === "string" ? src.model.trim() : DEFAULT_SETTINGS.model,
    reasoningEffort: typeof src.reasoningEffort === "string" ? src.reasoningEffort.trim() : DEFAULT_SETTINGS.reasoningEffort,
    batchSize: Number.isFinite(Number(src.batchSize))
      ? Math.max(2, Math.min(16, Math.round(Number(src.batchSize))))
      : DEFAULT_SETTINGS.batchSize,
    language: lang,
    incrementalOnly: typeof src.incrementalOnly === "boolean"
      ? src.incrementalOnly
      : DEFAULT_SETTINGS.incrementalOnly,
    autoAnalyze: autoTurn,
    autoAnalyzeOnTurnEnd: autoTurn,
    autoAuditOnCompaction: autoComp,
    autoAnalyzeDebounceMs: Number.isFinite(Number(src.autoAnalyzeDebounceMs))
      ? Math.max(500, Math.min(15000, Math.round(Number(src.autoAnalyzeDebounceMs))))
      : DEFAULT_SETTINGS.autoAnalyzeDebounceMs,
    autoFollowActiveSession: typeof src.autoFollowActiveSession === "boolean"
      ? src.autoFollowActiveSession
      : DEFAULT_SETTINGS.autoFollowActiveSession,
    popoutAlwaysOnTop: typeof src.popoutAlwaysOnTop === "boolean"
      ? src.popoutAlwaysOnTop
      : DEFAULT_SETTINGS.popoutAlwaysOnTop,
    defaultHandoffHandshake: typeof src.defaultHandoffHandshake === "boolean"
      ? src.defaultHandoffHandshake
      : DEFAULT_SETTINGS.defaultHandoffHandshake,
    autoVerticalOnNarrow: typeof src.autoVerticalOnNarrow === "boolean"
      ? src.autoVerticalOnNarrow
      : DEFAULT_SETTINGS.autoVerticalOnNarrow,
    defaultViewMode: typeof src.defaultViewMode === "string" && VALID_VIEW_MODES.has(src.defaultViewMode)
      ? src.defaultViewMode
      : DEFAULT_SETTINGS.defaultViewMode,
    defaultDirection: typeof src.defaultDirection === "string" && VALID_DIRECTIONS.has(src.defaultDirection)
      ? src.defaultDirection
      : DEFAULT_SETTINGS.defaultDirection,
    defaultOverlayMode: typeof src.defaultOverlayMode === "string" && VALID_OVERLAY_MODES.has(src.defaultOverlayMode)
      ? src.defaultOverlayMode
      : DEFAULT_SETTINGS.defaultOverlayMode,
    defaultOpacity: Number.isFinite(Number(src.defaultOpacity))
      ? Math.max(0.3, Math.min(1, Math.round(Number(src.defaultOpacity) * 100) / 100))
      : DEFAULT_SETTINGS.defaultOpacity,
    showFloatingPill: typeof src.showFloatingPill === "boolean" ? src.showFloatingPill : DEFAULT_SETTINGS.showFloatingPill,
    showInputTrigger: typeof src.showInputTrigger === "boolean" ? src.showInputTrigger : DEFAULT_SETTINGS.showInputTrigger,
    showSubbar: typeof src.showSubbar === "boolean" ? src.showSubbar : DEFAULT_SETTINGS.showSubbar,
    showSegmentedProgress: typeof src.showSegmentedProgress === "boolean" ? src.showSegmentedProgress : DEFAULT_SETTINGS.showSegmentedProgress,
    showSessionModeBadge: typeof src.showSessionModeBadge === "boolean" ? src.showSessionModeBadge : DEFAULT_SETTINGS.showSessionModeBadge,
    showCompactionNodes: typeof src.showCompactionNodes === "boolean" ? src.showCompactionNodes : DEFAULT_SETTINGS.showCompactionNodes,
    showPruneMarkers: typeof src.showPruneMarkers === "boolean" ? src.showPruneMarkers : DEFAULT_SETTINGS.showPruneMarkers,
    showSideBranches: typeof src.showSideBranches === "boolean" ? src.showSideBranches : DEFAULT_SETTINGS.showSideBranches,
    showCardQuickRecall: typeof src.showCardQuickRecall === "boolean" ? src.showCardQuickRecall : DEFAULT_SETTINGS.showCardQuickRecall,
    showNodeMeta: typeof src.showNodeMeta === "boolean" ? src.showNodeMeta : DEFAULT_SETTINGS.showNodeMeta,
    compactToolbar: typeof src.compactToolbar === "boolean" ? src.compactToolbar : DEFAULT_SETTINGS.compactToolbar,
    showReauditAllBtn: typeof src.showReauditAllBtn === "boolean" ? src.showReauditAllBtn : DEFAULT_SETTINGS.showReauditAllBtn,
    showTermTooltips: typeof src.showTermTooltips === "boolean" ? src.showTermTooltips : DEFAULT_SETTINGS.showTermTooltips,
  };
}

/**
 * Resolve default storage root under `$DSH_HOME/data/dsh-intent-tree`.
 * @param {string} [overrideRoot]
 * @returns {string}
 */
export function resolveStoreRoot(overrideRoot) {
  if (overrideRoot && String(overrideRoot).trim()) {
    return path.resolve(String(overrideRoot).trim());
  }
  const dshHome = process.env.DSH_HOME && process.env.DSH_HOME.trim()
    ? process.env.DSH_HOME.trim()
    : path.join(os.homedir(), ".dsh");
  return path.join(dshHome, "data", "dsh-intent-tree");
}

function safeSessionFile(sessionId) {
  const clean = String(sessionId || "unknown").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 96);
  const hash = crypto.createHash("sha1").update(String(sessionId || "")).digest("hex").slice(0, 8);
  return `${clean}-${hash}.json`;
}

async function writeJsonAtomic(filePath, data) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  await fsp.writeFile(tmp, payload, "utf8");
  try {
    await fsp.rename(tmp, filePath);
  } catch (err) {
    try {
      await fsp.copyFile(tmp, filePath);
      await fsp.unlink(tmp).catch(() => {});
    } catch {
      await fsp.unlink(tmp).catch(() => {});
      throw err;
    }
  }
}

export class IntentTreeStore {
  /**
   * @param {string} [rootDir]
   */
  constructor(rootDir) {
    this.rootDir = resolveStoreRoot(rootDir);
    this.sessionsDir = path.join(this.rootDir, "sessions");
    this.settingsPath = path.join(this.rootDir, "settings.json");
    this.errorsPath = path.join(this.rootDir, "errors.json");
    /** @type {Map<string, any>} */
    this.memCache = new Map();
    /** @type {Map<string, number>} */
    this.versions = new Map();
    this.settingsCache = null;
    this.errorsCache = null;
  }

  getVersion(sessionId) {
    return this.versions.get(String(sessionId || "")) || 0;
  }

  async readSettings() {
    if (this.settingsCache) return { ...this.settingsCache };
    try {
      const raw = await fsp.readFile(this.settingsPath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        this.settingsCache = normalizeSettingsRecord(parsed);
        return { ...this.settingsCache };
      }
    } catch (err) {
      if (err?.code !== "ENOENT") { /* ignore corrupt file */ }
    }
    this.settingsCache = { ...DEFAULT_SETTINGS };
    return { ...this.settingsCache };
  }

  async writeSettings(patch) {
    if (patch && patch.reset === true) {
      const resetNext = { ...DEFAULT_SETTINGS };
      this.settingsCache = resetNext;
      await writeJsonAtomic(this.settingsPath, resetNext);
      return { ...resetNext };
    }
    const current = await this.readSettings();
    const p = patch && typeof patch === "object" ? { ...patch } : {};
    // Keep legacy `autoAnalyze` in sync when caller toggles only `autoAnalyze` or `autoAnalyzeOnTurnEnd`
    if (typeof p.autoAnalyze === "boolean") {
      if (typeof p.autoAnalyzeOnTurnEnd !== "boolean") p.autoAnalyzeOnTurnEnd = p.autoAnalyze;
      if (p.autoAnalyze === true && typeof p.autoAuditOnCompaction !== "boolean") {
        p.autoAuditOnCompaction = true;
      }
    } else if (typeof p.autoAnalyzeOnTurnEnd === "boolean") {
      p.autoAnalyze = p.autoAnalyzeOnTurnEnd;
    }
    const next = normalizeSettingsRecord({ ...current, ...p });
    this.settingsCache = next;
    await writeJsonAtomic(this.settingsPath, next);
    return { ...next };
  }

  async readTree(sessionId) {
    if (!sessionId) return null;
    if (this.memCache.has(sessionId)) {
      return structuredClone(this.memCache.get(sessionId));
    }
    const filePath = path.join(this.sessionsDir, safeSessionFile(sessionId));
    try {
      const raw = await fsp.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.sessionId === sessionId) {
        this.memCache.set(sessionId, parsed);
        return structuredClone(parsed);
      }
    } catch (err) {
      if (err?.code !== "ENOENT") { /* ignore corrupt cache */ }
    }
    return null;
  }

  async writeTree(record) {
    if (!record || !record.sessionId) throw new Error("Missing sessionId in tree record");
    const copy = structuredClone({
      schemaVersion: 1,
      ...record,
      updatedAt: Date.now(),
    });
    this.memCache.set(copy.sessionId, copy);
    this.versions.set(copy.sessionId, (this.versions.get(copy.sessionId) || 0) + 1);
    const filePath = path.join(this.sessionsDir, safeSessionFile(copy.sessionId));
    await writeJsonAtomic(filePath, copy);
    return structuredClone(copy);
  }

  async listCachedStats() {
    const map = new Map();
    if (!fs.existsSync(this.sessionsDir)) return map;
    try {
      const entries = await fsp.readdir(this.sessionsDir);
      for (const name of entries) {
        if (!name.endsWith(".json")) continue;
        try {
          const raw = await fsp.readFile(path.join(this.sessionsDir, name), "utf8");
          const parsed = JSON.parse(raw);
          if (!parsed?.sessionId) continue;
          const nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
          const llmNodes = nodes.filter((n) => n.source === "llm").length;
          const compactions = Array.isArray(parsed.compactions)
            ? parsed.compactions.filter((c) => c.kind === "summary").length
            : 0;
          map.set(parsed.sessionId, {
            llmNodes,
            totalNodes: nodes.length,
            compactions,
            mainlineGoal: String(parsed.mainlineGoal || ""),
          });
        } catch { /* skip broken cache */ }
      }
    } catch { /* ignore */ }
    return map;
  }

  async readErrors(limit = 50) {
    if (!this.errorsCache) {
      try {
        const raw = await fsp.readFile(this.errorsPath, "utf8");
        const parsed = JSON.parse(raw);
        this.errorsCache = Array.isArray(parsed) ? parsed : [];
      } catch {
        this.errorsCache = [];
      }
    }
    return structuredClone(this.errorsCache.slice(0, Math.max(1, limit)));
  }

  async appendError(entry) {
    const list = await this.readErrors(100);
    const item = {
      id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      time: Date.now(),
      sessionId: String(entry?.sessionId || ""),
      sessionTitle: String(entry?.sessionTitle || ""),
      phase: String(entry?.phase || ""),
      model: String(entry?.model || ""),
      reasoningEffort: String(entry?.reasoningEffort || ""),
      finishReason: String(entry?.finishReason || ""),
      message: String(entry?.message || "未知错误").slice(0, 800),
      rawPreview: String(entry?.rawPreview || "").slice(0, 1600),
    };
    const next = [item, ...list].slice(0, 50);
    this.errorsCache = next;
    try {
      await writeJsonAtomic(this.errorsPath, next);
    } catch { /* non-fatal */ }
    return structuredClone(item);
  }

  async clearErrors() {
    this.errorsCache = [];
    try {
      await writeJsonAtomic(this.errorsPath, []);
    } catch { /* non-fatal */ }
    return [];
  }
}
