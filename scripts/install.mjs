#!/usr/bin/env node
/**
 * Cross-platform installer for dsh-intent-tree (Windows / macOS / Linux).
 *
 * Works with both `desktop` (Electron) and `web` profiles — including `desktop`,
 * where `dsh plugin --profile desktop add` is blocked by the CLI guard.
 *
 * Usage:
 *   node scripts/install.mjs                      # Install into all existing profiles (desktop + web)
 *   node scripts/install.mjs --profile desktop    # Desktop profile only
 *   node scripts/install.mjs --profile web        # Web profile only
 *   node scripts/install.mjs --copy               # Copy plugin into $DSH_HOME/plugins/dsh-intent-tree first
 *   node scripts/install.mjs --dry-run            # Preview plan without modifying files
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const PLUGIN_NAME = "dsh-intent-tree";
const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DSH_HOME = process.env.DSH_HOME && process.env.DSH_HOME.trim()
  ? path.resolve(process.env.DSH_HOME.trim())
  : path.join(os.homedir(), ".dsh");

const argv = process.argv.slice(2);
const flag = (k, def) => {
  const i = argv.indexOf(k);
  if (i === -1) return def;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : def;
};
const dryRun = argv.includes("--dry-run");
const copyMode = argv.includes("--copy");
const profileArg = String(flag("--profile", "all")).trim();

const pkgMeta = JSON.parse(fs.readFileSync(path.join(SRC_ROOT, "package.json"), "utf8"));
const pluginVersion = pkgMeta.version || "0.1.0";

function detectDesktopAppVersion() {
  const candidates = [];
  if (process.platform === "win32") {
    const drives = ["D:", "C:"];
    for (const drv of drives) {
      candidates.push(path.join(drv, "Programs", "DeepSeek Harness", "resources", "runtime", "primary-runtime", "runtime.json"));
    }
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const local = process.env.LOCALAPPDATA || "";
    candidates.push(path.join(pf, "DeepSeek Harness", "resources", "runtime", "primary-runtime", "runtime.json"));
    if (local) {
      candidates.push(path.join(local, "Programs", "DeepSeek Harness", "resources", "runtime", "primary-runtime", "runtime.json"));
      candidates.push(path.join(local, "Programs", "deepseek-harness", "resources", "runtime", "primary-runtime", "runtime.json"));
    }
  } else if (process.platform === "darwin") {
    candidates.push("/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/runtime.json");
    candidates.push(path.join(os.homedir(), "Applications", "DeepSeek Harness.app", "Contents", "Resources", "runtime", "primary-runtime", "runtime.json"));
  }
  for (const fp of candidates) {
    try {
      if (!fs.existsSync(fp)) continue;
      const meta = JSON.parse(fs.readFileSync(fp, "utf8"));
      const v = String(meta?.desktopVersion || "").trim();
      if (/^\d+\.\d+\.\d+/.test(v)) return v;
    } catch { /* try next */ }
  }
  return "";
}

function detectDshVersion(profileDir) {
  // 1. For desktop profile, prefer the installed Electron app's exact desktopVersion (`runtime.json`)
  const isDesktop = profileDir && path.basename(profileDir) === "desktop";
  if (isDesktop || !profileDir) {
    const deskVer = detectDesktopAppVersion();
    if (deskVer) return deskVer;
  }
  // 2. Next prefer the profile's own installed @deepseek-ai/dsh-* package version
  if (profileDir) {
    try {
      const pp = JSON.parse(fs.readFileSync(path.join(profileDir, "package.json"), "utf8"));
      const deps = pp && pp.dependencies ? pp.dependencies : {};
      for (const k of ["@deepseek-ai/dsh-mcp-client", "@deepseek-ai/dsh-computer-use", "@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app"]) {
        const v = String(deps[k] || "").replace(/^[~^]/, "").trim();
        if (/^\d+\.\d+\.\d+/.test(v)) return v;
      }
    } catch { /* fallback to CLI */ }
  }
  try {
    const r = process.platform === "win32"
      ? spawnSync("dsh --version", { encoding: "utf8", shell: true, windowsHide: true })
      : spawnSync("dsh", ["--version"], { encoding: "utf8" });
    const out = String(r.stdout || "").trim().split(/\s+/).pop();
    if (out && /^\d+\.\d+\.\d+/.test(out)) return out;
  } catch { /* ignore */ }
  return pkgMeta.dshTarget || "0.4.1-alpha.1";
}

function copyDirClean(src, dst) {
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  const keep = ["lib", "scripts", "docs", "client.js", "cordis.patch.yml", "package.json", "screenshots.json", "README.md", "README.en.md", "CHANGELOG.md", "llms.txt", "AGENTS.md", "LICENSE"];
  for (const item of keep) {
    const from = path.join(src, item);
    if (!fs.existsSync(from)) continue;
    const to = path.join(dst, item);
    fs.cpSync(from, to, { recursive: true });
  }
}

function removePathOrLink(dest) {
  let st = null;
  try { st = fs.lstatSync(dest); } catch { return; }
  if (st.isSymbolicLink()) fs.unlinkSync(dest);
  else fs.rmSync(dest, { recursive: true, force: true });
}

function linkOrCopy(target, dest) {
  removePathOrLink(dest);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.symlinkSync(target, dest, process.platform === "win32" ? "junction" : "dir");
    return process.platform === "win32" ? "junction" : "symlink";
  } catch {
    copyDirClean(target, dest);
    return "copy";
  }
}

function toFileSpec(absPath) {
  const posix = absPath.split(path.sep).join("/");
  return `file:${posix}`;
}

function writeAtomic(filePath, text) {
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, filePath);
}

const profilesRoot = path.join(DSH_HOME, "profiles");
if (!fs.existsSync(profilesRoot)) {
  console.error(`[${PLUGIN_NAME}] 未找到 DSH profiles 目录: ${profilesRoot}`);
  console.error("请先启动一次 DeepSeek Harness 完成初始化后再运行安装脚本。");
  process.exit(1);
}

const targetProfiles = profileArg === "all"
  ? ["desktop", "web"].filter((p) => fs.existsSync(path.join(profilesRoot, p, "package.json")))
  : [profileArg];

if (targetProfiles.length === 0) {
  console.error(`[${PLUGIN_NAME}] 在 ${profilesRoot} 下未找到可用的 desktop / web profile。`);
  process.exit(1);
}

const dshVer = detectDshVersion();
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
let installSource = SRC_ROOT;

if (copyMode) {
  installSource = path.join(DSH_HOME, "plugins", PLUGIN_NAME);
  console.log(`→ 复制插件本体到 ${installSource}`);
  if (!dryRun) copyDirClean(SRC_ROOT, installSource);
}

console.log(`\n${PLUGIN_NAME} v${pluginVersion} · 跨平台安装 (${process.platform}, DSH ${dshVer})`);
console.log(`  DSH_HOME : ${DSH_HOME}`);
console.log(`  Source   : ${installSource}`);
console.log(`  Profiles : ${targetProfiles.join(", ")}\n`);

for (const prof of targetProfiles) {
  const profDir = path.join(profilesRoot, prof);
  const pkgPath = path.join(profDir, "package.json");
  const compatPath = path.join(profDir, "compatibility.json");
  const nmDest = path.join(profDir, "node_modules", PLUGIN_NAME);

  if (!fs.existsSync(pkgPath)) {
    console.warn(`! 跳过 ${prof}（缺少 package.json）`);
    continue;
  }

  if (!dryRun) {
    fs.copyFileSync(pkgPath, `${pkgPath}.bak-before-${PLUGIN_NAME}-${stamp}`);
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  pkg.dependencies = pkg.dependencies || {};
  pkg.dependencies[PLUGIN_NAME] = toFileSpec(installSource);
  pkg.dsh = pkg.dsh || {};
  pkg.dsh.profile = pkg.dsh.profile || {};
  const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : [];
  if (!bundles.includes(PLUGIN_NAME)) bundles.push(PLUGIN_NAME);
  pkg.dsh.profile.bundles = bundles;

  let linkMode = "dry-run";
  if (!dryRun) {
    linkMode = linkOrCopy(installSource, nmDest);
    writeAtomic(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

    if (fs.existsSync(compatPath)) {
      try {
        const profDshVer = detectDshVersion(profDir);
        fs.copyFileSync(compatPath, `${compatPath}.bak-before-${PLUGIN_NAME}-${stamp}`);
        const compat = JSON.parse(fs.readFileSync(compatPath, "utf8"));
        const key = `${PLUGIN_NAME}@${pluginVersion}`;
        const existing = Array.isArray(compat[key]) ? compat[key] : [];
        for (const v of [profDshVer, dshVer]) {
          if (v && !existing.includes(v)) existing.push(v);
        }
        compat[key] = existing;
        writeAtomic(compatPath, JSON.stringify(compat, null, 2) + "\n");
      } catch { /* optional */ }
    }
  }

  console.log(`✔ [${prof}] 已挂载 (${linkMode}) 并写入 dsh.profile.bundles`);
}

console.log("\n完成！请重启 DeepSeek Harness（Desktop 请完全退出托盘后重开，Web 重启 `dsh web`）。");
console.log(`打开后按 ${process.platform === "darwin" ? "⌥⇧T (Option+Shift+T)" : "Alt+Shift+T"} 或点击「🌳 原意树」即可使用。`);
