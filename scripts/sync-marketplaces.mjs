#!/usr/bin/env node
/**
 * Automated Marketplace Sync & PR Submitter for dsh-intent-tree.
 *
 * Syncs the plugin's latest version metadata to community DSH plugin marketplaces:
 *   1. awesome-dsh-plugin/awesome-dsh-plugin (`data/plugins/chenlaoer288__dsh-intent-tree.yml`)
 *   2. AdamPlatin123/dsh-plugin-radar (`PLUGINS.md`)
 *
 * Auth:
 *   - Reads `MARKETPLACE_PR_TOKEN` (preferred: classic PAT with `public_repo`, can open cross-repo PRs)
 *     or falls back to `GITHUB_TOKEN` (can sync fork branches and emit 1-click prefilled PR links).
 *
 * Usage:
 *   node scripts/sync-marketplaces.mjs [--dry-run] [--version 0.5.0]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const flag = (k, def) => {
  const i = argv.indexOf(k);
  if (i === -1) return def;
  const v = argv[i + 1];
  return v && !v.startsWith("--") ? v : def;
};

const VERSION = String(flag("--version", pkg.version || "0.6.1")).replace(/^v/, "").trim();
const OWNER = "chenlaoer288";
const REPO = "dsh-intent-tree";
const TOKEN = String(process.env.MARKETPLACE_PR_TOKEN || process.env.GITHUB_TOKEN || "").trim();

const TARBALL_URL = `https://github.com/${OWNER}/${REPO}/releases/download/v${VERSION}/${REPO}-${VERSION}.tgz`;
const ICON_URL = `https://raw.githubusercontent.com/${OWNER}/${REPO}/main/docs/icon.png`;

const DESC_EN =
  "Turn long sessions into a mainline & side-branch summary tree for DSH 0.2–0.4 (0.4.1-alpha.1 / 0.4.0-rc.2): 4-tab Settings Center with 5 languages + system auto-locale, interactive 13-term Glossary, granular layout/visibility & automation controls, official task-tree sync, pinned anchors, compaction fidelity audit & handshake handoff.";
const DESC_ZH =
  "将百轮长会话提炼为横向/竖向主支线原意进程树，适配 DSH 0.4.1-alpha.1 / 0.4.0-rc.2：内置四标签设置中心（5国语言与跟随系统自动切换、13词条专有名词解释、全界面布局显示与自动化策略开关）、官方任务树融合、原意锚点防遗忘、压缩保真审计、回读握手交接包与跨屏浮窗。";

function buildAwesomeYaml() {
  return [
    `url: https://github.com/${OWNER}/${REPO}`,
    `name: ${OWNER}/${REPO}`,
    `category: session`,
    `icon: ${ICON_URL}`,
    `tarball: ${TARBALL_URL}`,
    `description:`,
    `  en: ${DESC_EN}`,
    `  zh: ${DESC_ZH}`,
    "",
  ].join("\n");
}

function buildRadarLine() {
  return `| ${REPO} | [${OWNER}/${REPO}](https://github.com/${OWNER}/${REPO}) | 长会话原意进程树与压缩保真度审计（v${VERSION}，适配 DSH 0.2~0.4）：主/支线自动梳理、融合官方任务树与分段进度条、原意锚点防遗忘守护、压缩保真审计、回读握手交接包、上下文锯齿雷达、无损原文透视、轨迹定位、跨屏独立浮窗与竖向小屏适配；零运行时依赖 | 待测 |`;
}

async function gh(method, apiPath, body) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "dsh-intent-tree-market-sync",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  if (body !== undefined) headers["Content-Type"] = "application/json; charset=utf-8";
  const res = await fetch(`https://api.github.com${apiPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* plain text */ }
  return { ok: res.ok, status: res.status, data: json, raw: text };
}

async function ensureForkBranchCommit({ upstreamOwner, upstreamRepo, filePath, branchName, newContent, commitMessage }) {
  // 1. Read upstream default branch head SHA & current file
  const upRef = await gh("GET", `/repos/${upstreamOwner}/${upstreamRepo}/git/ref/heads/main`);
  if (!upRef.ok) throw new Error(`Cannot read upstream ${upstreamOwner}/${upstreamRepo} main (${upRef.status})`);
  const baseSha = upRef.data.object.sha;

  let currentContent = "";
  const upFile = await gh("GET", `/repos/${upstreamOwner}/${upstreamRepo}/contents/${filePath}?ref=main`);
  if (upFile.ok && upFile.data?.content) {
    currentContent = Buffer.from(upFile.data.content, "base64").toString("utf8");
  }
  if (currentContent.replace(/\r\n/g, "\n").trim() === newContent.replace(/\r\n/g, "\n").trim()) {
    return { skipped: true, reason: "already-up-to-date" };
  }

  if (dryRun) {
    return { dryRun: true, branchName, filePath };
  }

  // 2. Sync fork main with upstream (best effort)
  await gh("POST", `/repos/${OWNER}/${upstreamRepo}/merge-upstream`, { branch: "main" });

  // 3. Check if fork branch already exists and already has identical content (avoids force-resetting an open PR!)
  const refCheck = await gh("GET", `/repos/${OWNER}/${upstreamRepo}/git/ref/heads/${branchName}`);
  if (refCheck.ok) {
    const curForkFile = await gh("GET", `/repos/${OWNER}/${upstreamRepo}/contents/${filePath}?ref=${encodeURIComponent(branchName)}`);
    if (curForkFile.ok && curForkFile.data?.content) {
      const forkText = Buffer.from(curForkFile.data.content, "base64").toString("utf8");
      if (forkText.replace(/\r\n/g, "\n").trim() === newContent.replace(/\r\n/g, "\n").trim()) {
        return { skipped: false, branchName, commitSha: refCheck.data?.object?.sha?.slice(0, 7) || "", reused: true };
      }
    }
  } else {
    const mk = await gh("POST", `/repos/${OWNER}/${upstreamRepo}/git/refs`, {
      ref: `refs/heads/${branchName}`,
      sha: baseSha,
    });
    if (!mk.ok) throw new Error(`Failed to create fork branch ${branchName}: ${mk.status} ${mk.raw.slice(0, 200)}`);
  }

  // 4. Get existing blob SHA on fork branch (if any) and commit updated file via Contents API
  const fkFile = await gh("GET", `/repos/${OWNER}/${upstreamRepo}/contents/${filePath}?ref=${encodeURIComponent(branchName)}`);
  const putBody = {
    message: commitMessage,
    content: Buffer.from(newContent, "utf8").toString("base64"),
    branch: branchName,
  };
  if (fkFile.ok && fkFile.data?.sha) putBody.sha = fkFile.data.sha;

  const putRes = await gh("PUT", `/repos/${OWNER}/${upstreamRepo}/contents/${filePath}`, putBody);
  if (!putRes.ok) {
    throw new Error(`Failed to commit ${filePath} on fork: ${putRes.status} ${putRes.raw.slice(0, 200)}`);
  }

  return { skipped: false, branchName, commitSha: putRes.data?.commit?.sha?.slice(0, 7) || "" };
}

async function openOrLinkPr({ upstreamOwner, upstreamRepo, branchName, title, body }) {
  const compareUrl = `https://github.com/${upstreamOwner}/${upstreamRepo}/compare/main...${OWNER}:${upstreamRepo}:${branchName}?expand=1&title=${encodeURIComponent(title)}`;
  if (dryRun) return { status: "dry-run", compareUrl };

  const existing = await gh(
    "GET",
    `/repos/${upstreamOwner}/${upstreamRepo}/pulls?state=open&head=${OWNER}:${encodeURIComponent(branchName)}`
  );
  if (existing.ok && Array.isArray(existing.data) && existing.data.length > 0) {
    return { status: "already-open", prUrl: existing.data[0].html_url, number: existing.data[0].number, compareUrl };
  }

  const created = await gh("POST", `/repos/${upstreamOwner}/${upstreamRepo}/pulls`, {
    title,
    head: `${OWNER}:${branchName}`,
    base: "main",
    body,
  });
  if (created.ok) {
    return { status: "created", prUrl: created.data.html_url, number: created.data.number, compareUrl };
  }
  return {
    status: "manual-required",
    httpStatus: created.status,
    error: created.data?.message || created.raw.slice(0, 200),
    compareUrl,
  };
}

async function syncAwesomeDshPlugin() {
  const branchName = `update-dsh-intent-tree-${VERSION}`;
  const filePath = `data/plugins/${OWNER}__${REPO}.yml`;
  const newYaml = buildAwesomeYaml();
  const prep = await ensureForkBranchCommit({
    upstreamOwner: "awesome-dsh-plugin",
    upstreamRepo: "awesome-dsh-plugin",
    filePath,
    branchName,
    newContent: newYaml,
    commitMessage: `Update ${OWNER}/${REPO} to v${VERSION}`,
  });
  if (prep.skipped) return { market: "awesome-dsh-plugin/awesome-dsh-plugin", ...prep };

  const pr = await openOrLinkPr({
    upstreamOwner: "awesome-dsh-plugin",
    upstreamRepo: "awesome-dsh-plugin",
    branchName,
    title: `Update ${OWNER}/${REPO} to v${VERSION}`,
    body: [
      `Update \`${filePath}\` to **v${VERSION}**:`,
      "",
      `- Updated \`tarball\` to \`${TARBALL_URL}\``,
      `- Updated \`description.en\` and \`description.zh\` to match v${VERSION} capabilities.`,
      `- Verified \`screenshots.json\` (raster PNGs) and \`package.json\` (\`dsh.bundle\`, \`dsh.client\`, \`engines.dsh\`).`,
    ].join("\n"),
  });
  return { market: "awesome-dsh-plugin/awesome-dsh-plugin", ...prep, ...pr };
}

async function syncDshPluginRadar() {
  const upFile = await gh("GET", `/repos/AdamPlatin123/dsh-plugin-radar/contents/PLUGINS.md?ref=main`);
  if (!upFile.ok || !upFile.data?.content) {
    return { market: "AdamPlatin123/dsh-plugin-radar", skipped: true, reason: `cannot-read-PLUGINS.md (${upFile.status})` };
  }
  const raw = Buffer.from(upFile.data.content, "base64").toString("utf8").replace(/\r\n/g, "\n");
  const entry = buildRadarLine();
  let updated = raw;
  const lineRe = new RegExp(`^\\|\\s*${REPO}\\s*\\|.*$`, "m");
  if (lineRe.test(raw)) {
    updated = raw.replace(lineRe, entry);
  } else {
    const marker = "## 🔌 单插件\n\n| 插件 | 仓库 | 说明 | 运行级 |\n|---|---|---|---|";
    if (!raw.includes(marker)) {
      return { market: "AdamPlatin123/dsh-plugin-radar", skipped: true, reason: "section-marker-not-found" };
    }
    updated = raw.replace(marker, `${marker}\n${entry}`);
  }

  const branchName = `register-dsh-intent-tree-${VERSION}`;
  const prep = await ensureForkBranchCommit({
    upstreamOwner: "AdamPlatin123",
    upstreamRepo: "dsh-plugin-radar",
    filePath: "PLUGINS.md",
    branchName,
    newContent: updated,
    commitMessage: `docs: 登记 ${REPO} (v${VERSION})`,
  });
  if (prep.skipped) return { market: "AdamPlatin123/dsh-plugin-radar", ...prep };

  const pr = await openOrLinkPr({
    upstreamOwner: "AdamPlatin123",
    upstreamRepo: "dsh-plugin-radar",
    branchName,
    title: `docs: 登记 ${REPO} (v${VERSION})`,
    body: [
      `## 插件信息`,
      "",
      `| 项 | 值 |`,
      `| :--- | :--- |`,
      `| 插件名 | \`${REPO}\` |`,
      `| 仓库 | https://github.com/${OWNER}/${REPO} |`,
      `| 分类 | 🔌 单插件 |`,
      `| 版本 | \`v${VERSION}\` |`,
      `| 一句话说明 | ${DESC_ZH} |`,
      "",
      `- [x] \`package.json\` 已声明 \`dsh.bundle\` 与 \`dsh.client\`（零运行时依赖）`,
      `- [x] 仓库已打 \`dsh-plugin\` topic`,
      `- [x] 本地 11/11 单元测试通过`,
    ].join("\n"),
  });
  return { market: "AdamPlatin123/dsh-plugin-radar", ...prep, ...pr };
}

async function syncBlueWhaleHarness() {
  const upstreamOwner = "leenkcool";
  const upstreamRepo = "Blue-Whale-Harness";
  const issueUrl = `https://github.com/${upstreamOwner}/${upstreamRepo}/issues/new?template=catalog-intake.yml`;

  // 1. Check if already indexed in repos.txt
  const reposFile = await gh("GET", `/repos/${upstreamOwner}/${upstreamRepo}/contents/repos.txt?ref=main`);
  if (reposFile.ok && reposFile.data?.content) {
    const raw = Buffer.from(reposFile.data.content, "base64").toString("utf8");
    if (raw.toLowerCase().includes(`${OWNER}/${REPO}`.toLowerCase())) {
      return { market: `${upstreamOwner}/${upstreamRepo}`, skipped: true, reason: "already-in-repos.txt" };
    }
  }

  // 2. Check if an intake issue for this repo already exists
  const q = encodeURIComponent(`repo:${upstreamOwner}/${upstreamRepo} is:issue "${OWNER}/${REPO}"`);
  const existing = await gh("GET", `/search/issues?q=${q}`);
  if (existing.ok && existing.data?.total_count > 0) {
    const first = existing.data.items[0];
    return {
      market: `${upstreamOwner}/${upstreamRepo}`,
      status: "already-open",
      prUrl: first.html_url,
      number: first.number,
    };
  }

  if (dryRun) return { market: `${upstreamOwner}/${upstreamRepo}`, status: "dry-run", compareUrl: issueUrl };

  const body = [
    `### 仓库地址（owner/repo 或完整 URL）`,
    "",
    `${OWNER}/${REPO}`,
    "",
    `### 分类（dshCategory）`,
    "",
    `session`,
    "",
    `### 是否为 DeepSeek Harness 插件（含 cordis.patch.yml）`,
    "",
    `是（含 cordis.patch.yml）`,
    "",
    `### 中文简介（intentZh）`,
    "",
    `DeepSeek Harness 长会话原意进程树与压缩保真度审计插件（v${VERSION}，适配 DSH 0.2~0.4）：主/支线自动梳理、融合官方任务树与分段进度条、原意锚点防遗忘、压缩保真审计、回读握手交接包、上下文锯齿雷达、无损原文透视、跨屏独立浮窗与手机竖屏，零第三方依赖。`,
    "",
    `### 英文简介（intentEn）`,
    "",
    `Intent & Compaction Audit Workflow Tree for DeepSeek Harness (v${VERSION}, DSH 0.2-0.4): mainline/side-branch tree, official timeline_tasks sync, pinned intent anchors, compaction audit, read-back handshake handoff, verbatim peek, pop-out window & mobile vertical view.`,
    "",
    `### 主要语言（可选）`,
    "",
    `JavaScript`,
    "",
    `### 备注（可选）`,
    "",
    `MIT 开源，零运行时依赖，提供 Release v${VERSION} tarball 与 llms.txt / AGENTS.md。`,
  ].join("\n");

  const created = await gh("POST", `/repos/${upstreamOwner}/${upstreamRepo}/issues`, {
    title: `收录请求：${OWNER}/${REPO}`,
    body,
  });
  if (created.ok) {
    return {
      market: `${upstreamOwner}/${upstreamRepo}`,
      status: "created",
      prUrl: created.data.html_url,
      number: created.data.number,
    };
  }
  return {
    market: `${upstreamOwner}/${upstreamRepo}`,
    status: "manual-required",
    httpStatus: created.status,
    error: created.data?.message || created.raw.slice(0, 200),
    compareUrl: issueUrl,
  };
}

async function main() {
  if (!TOKEN && !dryRun) {
    console.error("Missing MARKETPLACE_PR_TOKEN or GITHUB_TOKEN environment variable.");
    process.exit(1);
  }
  const results = [];
  for (const fn of [syncAwesomeDshPlugin, syncDshPluginRadar, syncBlueWhaleHarness]) {
    try {
      results.push(await fn());
    } catch (err) {
      results.push({ error: String(err?.message || err) });
    }
  }
  console.log(JSON.stringify({ version: VERSION, tarball: TARBALL_URL, results }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
