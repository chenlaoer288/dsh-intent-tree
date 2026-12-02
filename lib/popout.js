/**
 * Cross-platform standalone screen-wide floating window launcher & HTML shell
 * for dsh-intent-tree (Windows / macOS / Linux).
 *
 * Launches a clean, toolbar-free `--app` OS window using the user's installed
 * Edge / Edge Dev / Chrome / Brave / Chromium so the Intent Tree can float freely
 * across the entire monitor (or secondary displays) outside DeepSeek Harness,
 * while staying live-connected to DSH via the local SSE bridge.
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

export const POPOUT_WINDOW_TITLE = "原意进程树 · 跨屏浮窗";

function existsFile(p) {
  try {
    return Boolean(p) && fs.existsSync(p) && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findInPath(binName) {
  const pathEnv = process.env.PATH || "";
  const sep = process.platform === "win32" ? ";" : ":";
  for (const dir of pathEnv.split(sep)) {
    if (!dir) continue;
    const candidate = path.join(dir, binName);
    if (existsFile(candidate)) return candidate;
  }
  return "";
}

/**
 * Locate an installed Chromium-based browser that supports frameless `--app=URL` windows.
 * @returns {{ bin: string, name: string } | null}
 */
export function detectChromiumBrowser() {
  const plat = process.platform;
  if (plat === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA || "";
    const candidates = [
      { name: "Microsoft Edge", bin: path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe") },
      { name: "Microsoft Edge", bin: path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe") },
      { name: "Microsoft Edge Dev", bin: path.join(pf86, "Microsoft", "Edge Dev", "Application", "msedge.exe") },
      { name: "Microsoft Edge Dev", bin: path.join(pf, "Microsoft", "Edge Dev", "Application", "msedge.exe") },
      { name: "Google Chrome", bin: path.join(pf, "Google", "Chrome", "Application", "chrome.exe") },
      { name: "Google Chrome", bin: path.join(pf86, "Google", "Chrome", "Application", "chrome.exe") },
      { name: "Microsoft Edge", bin: local ? path.join(local, "Microsoft", "Edge", "Application", "msedge.exe") : "" },
      { name: "Microsoft Edge Dev", bin: local ? path.join(local, "Microsoft", "Edge Dev", "Application", "msedge.exe") : "" },
      { name: "Google Chrome", bin: local ? path.join(local, "Google", "Chrome", "Application", "chrome.exe") : "" },
      { name: "Brave", bin: path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe") },
    ];
    for (const c of candidates) {
      if (existsFile(c.bin)) return c;
    }
    return null;
  }

  if (plat === "darwin") {
    const candidates = [
      { name: "Microsoft Edge", bin: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" },
      { name: "Microsoft Edge Dev", bin: "/Applications/Microsoft Edge Dev.app/Contents/MacOS/Microsoft Edge Dev" },
      { name: "Google Chrome", bin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" },
      { name: "Brave Browser", bin: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" },
      { name: "Chromium", bin: "/Applications/Chromium.app/Contents/MacOS/Chromium" },
    ];
    for (const c of candidates) {
      if (existsFile(c.bin)) return c;
    }
    return null;
  }

  const linuxBins = [
    { name: "Microsoft Edge", cmd: "microsoft-edge" },
    { name: "Microsoft Edge Dev", cmd: "microsoft-edge-dev" },
    { name: "Google Chrome", cmd: "google-chrome" },
    { name: "Google Chrome", cmd: "google-chrome-stable" },
    { name: "Chromium", cmd: "chromium" },
    { name: "Chromium", cmd: "chromium-browser" },
    { name: "Brave", cmd: "brave-browser" },
  ];
  for (const item of linuxBins) {
    const found = findInPath(item.cmd);
    if (found) return { name: item.name, bin: found };
  }
  return null;
}

/**
 * Toggle OS-level Always-On-Top (HWND_TOPMOST) for the standalone popout window on Windows.
 * Safe no-op on macOS/Linux (returns `{ supported: false }`).
 * @param {boolean} enabled
 * @param {string} [titleNeedle]
 * @returns {Promise<{ supported: boolean, ok: boolean, matched?: number, error?: string }>}
 */
export function setWindowsPopoutTopmost(enabled, titleNeedle = POPOUT_WINDOW_TITLE) {
  if (process.platform !== "win32") {
    return Promise.resolve({ supported: false, ok: false });
  }
  const flag = enabled ? "1" : "0";
  const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class DitTopmostWin32 {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr insertAfter, int x, int y, int cx, int cy, uint flags);
  public static int Apply(string needle, bool topmost) {
    IntPtr target = topmost ? new IntPtr(-1) : new IntPtr(-2);
    int hits = 0;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256);
      GetWindowText(h, sb, 256);
      if (sb.ToString().IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0) {
        SetWindowPos(h, target, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
        hits++;
      }
      return true;
    }, IntPtr.Zero);
    return hits;
  }
}
"@
[DitTopmostWin32]::Apply($env:DIT_WIN_NEEDLE, $env:DIT_WIN_TOPMOST -eq "1")
`;
  return new Promise((resolve) => {
    try {
      const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", psScript], {
        windowsHide: true,
        env: { ...process.env, DIT_WIN_NEEDLE: String(titleNeedle || POPOUT_WINDOW_TITLE), DIT_WIN_TOPMOST: flag },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        resolve({ supported: true, ok: false, error: "timeout" });
      }, 6000);
      child.stdout.on("data", (d) => { out += d.toString("utf8"); });
      child.stderr.on("data", (d) => { err += d.toString("utf8"); });
      child.on("close", (code) => {
        clearTimeout(timer);
        const matched = Number.parseInt(out.trim().split(/\s+/).pop() || "0", 10) || 0;
        resolve({
          supported: true,
          ok: code === 0 && matched > 0,
          matched,
          error: code === 0 ? "" : err.trim().slice(0, 200),
        });
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        resolve({ supported: true, ok: false, error: String(e?.message || e) });
      });
    } catch (e) {
      resolve({ supported: true, ok: false, error: String(e?.message || e) });
    }
  });
}

/**
 * Spawn a standalone OS floating window pointing to `/dsh-intent-tree/standalone`.
 */
export function launchStandaloneAppWindow({ url, profileDir, width = 1120, height = 660, alwaysOnTop = true }) {
  const w = Math.max(640, Math.min(2200, Math.round(Number(width) || 1120)));
  const h = Math.max(360, Math.min(1400, Math.round(Number(height) || 660)));
  const browser = detectChromiumBrowser();

  if (browser) {
    try {
      if (profileDir) fs.mkdirSync(profileDir, { recursive: true });
    } catch { /* ignore */ }

    const args = [
      `--app=${url}`,
      `--window-size=${w},${h}`,
      "--no-first-run",
      "--no-default-browser-check",
    ];
    if (profileDir) args.push(`--user-data-dir=${profileDir}`);

    const child = spawn(browser.bin, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.unref();

    // Auto-pin always-on-top on Windows shortly after the OS window appears
    if (process.platform === "win32" && alwaysOnTop) {
      setTimeout(() => { setWindowsPopoutTopmost(true).catch(() => {}); }, 1500);
      setTimeout(() => { setWindowsPopoutTopmost(true).catch(() => {}); }, 3200);
    }

    return {
      launched: true,
      mode: "chromium-app",
      browser: browser.name,
      topmostSupported: process.platform === "win32",
    };
  }

  // Fallback to system default browser
  try {
    if (process.platform === "darwin") {
      const c = spawn("open", [url], { detached: true, stdio: "ignore" });
      c.unref();
    } else if (process.platform === "win32") {
      const c = spawn("cmd.exe", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true });
      c.unref();
    } else {
      const c = spawn("xdg-open", [url], { detached: true, stdio: "ignore" });
      c.unref();
    }
    return {
      launched: true,
      mode: "system-browser",
      browser: "default",
      topmostSupported: false,
    };
  } catch (err) {
    return {
      launched: false,
      mode: "failed",
      error: String(err?.message || err),
      topmostSupported: false,
    };
  }
}

/**
 * Generate the standalone HTML document served at `/dsh-intent-tree/standalone`.
 * Reuses the exact `client.js` UI mounted via zero-dependency `mini-react.js`.
 */
export function renderStandaloneHtml({ sessionId = "", theme = "dark", popToken = "", pip = false, topmostSupported = false, defaultTopmost = false }) {
  const safeTheme = theme === "light" ? "light" : "dark";
  const bg = safeTheme === "light" ? "#f8fafc" : "#14161c";
  const fg = safeTheme === "light" ? "#0f172a" : "#e6e8ee";
  const bootConfig = JSON.stringify({
    sessionId: String(sessionId || ""),
    theme: safeTheme,
    popToken: String(popToken || ""),
    pip: Boolean(pip),
    topmostSupported: Boolean(topmostSupported),
    defaultTopmost: Boolean(defaultTopmost),
  }).replace(/</g, "\\u003c");
  const tokenQ = popToken ? `?popToken=${encodeURIComponent(popToken)}` : "";

  return `<!doctype html>
<html lang="zh-CN" data-theme="${safeTheme}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${POPOUT_WINDOW_TITLE}</title>
  <style>
    html, body, #dit-standalone-root {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: ${bg};
      color: ${fg};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    }
  </style>
</head>
<body data-theme="${safeTheme}">
  <div id="dit-standalone-root"></div>
  <script>
    window.__DIT_STANDALONE__ = ${bootConfig};
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("popToken")) {
        u.searchParams.delete("popToken");
        window.history.replaceState(null, "", u.pathname + u.search);
      }
    } catch {}
    window.__ModuleLoader__ = {
      load(spec) { window.__DIT_CLIENT_SPEC__ = spec; }
    };
  </script>
  <script src="/dsh-intent-tree/mini-react.js${tokenQ}"></script>
  <script src="/dsh-intent-tree/client.js${tokenQ}"></script>
  <script>
    (function () {
      const rootEl = document.getElementById("dit-standalone-root");
      const MR = window.__DIT_MINI_REACT__;
      const spec = window.__DIT_CLIENT_SPEC__;
      if (!MR || !spec || typeof spec.factory !== "function") {
        rootEl.innerHTML = '<div style="padding:24px;color:#f87171;font-size:13px">原意进程树独立窗口初始化失败，请关闭后重新从 DSH 打开。</div>';
        return;
      }
      const exports = spec.factory(function (id) {
        if (id === "react") return MR;
        throw new Error("Unsupported module in standalone mode: " + id);
      });
      const App = exports && exports.__test && exports.__test.StandalonePopoutApp;
      if (!App) {
        rootEl.innerHTML = '<div style="padding:24px;color:#f87171;font-size:13px">未找到 StandalonePopoutApp 入口。</div>';
        return;
      }
      const root = MR.createRoot(rootEl);
      root.render(MR.createElement(App, window.__DIT_STANDALONE__));
    })();
  </script>
</body>
</html>`;
}
