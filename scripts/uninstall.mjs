#!/usr/bin/env node
/**
 * Cross-platform uninstaller for dsh-intent-tree (Windows / macOS / Linux).
 *
 * Usage:
 *   node scripts/uninstall.mjs                # Remove from all profiles (keeps cached trees)
 *   node scripts/uninstall.mjs --purge-data   # Also remove $DSH_HOME/data/dsh-intent-tree
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PLUGIN_NAME = "dsh-intent-tree";
const DSH_HOME = process.env.DSH_HOME && process.env.DSH_HOME.trim()
  ? path.resolve(process.env.DSH_HOME.trim())
  : path.join(os.homedir(), ".dsh");

const purgeData = process.argv.includes("--purge-data");
const profilesRoot = path.join(DSH_HOME, "profiles");

if (fs.existsSync(profilesRoot)) {
  for (const prof of ["desktop", "web"]) {
    const profDir = path.join(profilesRoot, prof);
    const pkgPath = path.join(profDir, "package.json");
    const nmDest = path.join(profDir, "node_modules", PLUGIN_NAME);
    try {
      const st = fs.lstatSync(nmDest);
      if (st.isSymbolicLink()) fs.unlinkSync(nmDest);
      else fs.rmSync(nmDest, { recursive: true, force: true });
    } catch { /* not present */ }
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg.dependencies && Object.prototype.hasOwnProperty.call(pkg.dependencies, PLUGIN_NAME)) {
        delete pkg.dependencies[PLUGIN_NAME];
      }
      if (Array.isArray(pkg.dsh?.profile?.bundles)) {
        pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((b) => b !== PLUGIN_NAME);
      }
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
      console.log(`✔ [${prof}] 已移除 ${PLUGIN_NAME}`);
    }
    const compatPath = path.join(profDir, "compatibility.json");
    if (fs.existsSync(compatPath)) {
      try {
        const compat = JSON.parse(fs.readFileSync(compatPath, "utf8"));
        let changed = false;
        for (const k of Object.keys(compat)) {
          if (k === PLUGIN_NAME || k.startsWith(`${PLUGIN_NAME}@`)) {
            delete compat[k];
            changed = true;
          }
        }
        if (changed) {
          fs.writeFileSync(compatPath, JSON.stringify(compat, null, 2) + "\n", "utf8");
        }
      } catch { /* ignore */ }
    }
  }
}

const copiedDir = path.join(DSH_HOME, "plugins", PLUGIN_NAME);
if (fs.existsSync(copiedDir)) {
  fs.rmSync(copiedDir, { recursive: true, force: true });
  console.log(`✔ 已清理 ${copiedDir}`);
}

if (purgeData) {
  const dataDir = path.join(DSH_HOME, "data", PLUGIN_NAME);
  if (fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
    console.log(`✔ 已清除缓存数据 ${dataDir}`);
  }
}

console.log("卸载完成，重启 DeepSeek Harness 后生效。");
