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

export const DEFAULT_SETTINGS = Object.freeze({
  autoAnalyze: false,
  provider: "",
  model: "",
  reasoningEffort: "",
  batchSize: 6,
  showPruneMarkers: false,
});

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
    if (this.settingsCache) return { ...DEFAULT_SETTINGS, ...this.settingsCache };
    try {
      const raw = await fsp.readFile(this.settingsPath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        this.settingsCache = { ...DEFAULT_SETTINGS, ...parsed };
        return { ...this.settingsCache };
      }
    } catch (err) {
      if (err?.code !== "ENOENT") { /* ignore corrupt file */ }
    }
    this.settingsCache = { ...DEFAULT_SETTINGS };
    return { ...this.settingsCache };
  }

  async writeSettings(patch) {
    const current = await this.readSettings();
    const next = {
      ...current,
      autoAnalyze: typeof patch.autoAnalyze === "boolean" ? patch.autoAnalyze : current.autoAnalyze,
      provider: typeof patch.provider === "string" ? patch.provider.trim() : current.provider,
      model: typeof patch.model === "string" ? patch.model.trim() : current.model,
      reasoningEffort: typeof patch.reasoningEffort === "string" ? patch.reasoningEffort.trim() : current.reasoningEffort,
      batchSize: Number.isFinite(Number(patch.batchSize))
        ? Math.max(2, Math.min(16, Math.round(Number(patch.batchSize))))
        : current.batchSize,
      showPruneMarkers: typeof patch.showPruneMarkers === "boolean"
        ? patch.showPruneMarkers
        : current.showPruneMarkers,
    };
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
