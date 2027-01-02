/**
 * Independent sidecar LLM analyzer for dsh-intent-tree.
 *
 * Calls `ctx.llm.stream()` completely out-of-band — never appends to or mutates
 * the user's conversation session. Supports incremental batched analysis for
 * 100+ turn sessions, live single-turn analysis, and deep compaction-fidelity audits.
 */

import { clipText, oneLine, crossBaseName } from "./extractor.js";

export async function resolveModelCapabilities(llm, provider, model) {
  if (!llm || typeof llm.resolveModelInfo !== "function" || !provider || !model) {
    return { reasoningEfforts: [], defaultReasoningEffort: "", defaultMaxTokens: 0 };
  }
  try {
    const info = await llm.resolveModelInfo(provider, model);
    const efforts = Array.isArray(info?.reasoning?.efforts)
      ? info.reasoning.efforts
          .filter((e) => e && typeof e.id === "string" && e.id)
          .map((e) => ({
            id: String(e.id),
            name: String(e.name || e.id),
            description: typeof e.description === "string" ? e.description : "",
          }))
      : [];
    return {
      reasoningEfforts: efforts,
      defaultReasoningEffort: typeof info?.reasoning?.defaultEffort === "string" ? info.reasoning.defaultEffort : "",
      defaultMaxTokens: Number.isFinite(Number(info?.defaultMaxTokens)) ? Number(info.defaultMaxTokens) : 0,
    };
  } catch {
    return { reasoningEfforts: [], defaultReasoningEffort: "", defaultMaxTokens: 0 };
  }
}

export async function listAvailableModels(llm) {
  if (!llm || typeof llm.listProviders !== "function") return [];
  const results = [];
  let providers = [];
  try {
    providers = llm.listProviders() || [];
  } catch {
    return [];
  }
  for (const p of providers) {
    if (!p || !p.id) continue;
    try {
      const models = (await llm.listModels(p.id)) || [];
      for (const m of models) {
        if (!m || !m.id) continue;
        results.push({
          provider: String(p.id),
          providerName: String(p.name || p.id),
          model: String(m.id),
          modelName: String(m.name || m.id),
          reasoningEfforts: [],
          defaultReasoningEffort: "",
        });
      }
    } catch { /* skip provider */ }
  }

  // Enrich with native adapter reasoning efforts in bounded parallel batches
  if (typeof llm.resolveModelInfo === "function" && results.length > 0) {
    const CONCURRENCY = 10;
    for (let i = 0; i < results.length; i += CONCURRENCY) {
      const slice = results.slice(i, i + CONCURRENCY);
      await Promise.allSettled(
        slice.map(async (item) => {
          const cap = await resolveModelCapabilities(llm, item.provider, item.model);
          item.reasoningEfforts = cap.reasoningEfforts;
          item.defaultReasoningEffort = cap.defaultReasoningEffort;
        })
      );
    }
  }
  return results;
}

export async function resolveValidReasoningEffort(llm, provider, model, requestedEffort) {
  const req = String(requestedEffort || "").trim();
  if (!req) return undefined;
  const cap = await resolveModelCapabilities(llm, provider, model);
  if (!cap.reasoningEfforts || cap.reasoningEfforts.length === 0) {
    return undefined;
  }
  const exact = cap.reasoningEfforts.find((e) => e.id === req);
  if (exact) return exact.id;
  const ci = cap.reasoningEfforts.find((e) => e.id.toLowerCase() === req.toLowerCase());
  return ci ? ci.id : undefined;
}

export async function resolveSidecarModel(llm, timeline, settings = {}, override = {}, auxiliaryModel = null) {
  const models = await listAvailableModels(llm);

  if (override.provider && override.model) {
    return { provider: override.provider, model: override.model };
  }
  if (settings.provider && settings.model) {
    const stillExists = models.length === 0 || models.some((m) => m.provider === settings.provider && m.model === settings.model);
    if (stillExists) return { provider: settings.provider, model: settings.model };
  }

  // DSH 0.4.0+ official `@deepseek-ai/dsh-auxiliary-model` preference (honored when user leaves model on "auto")
  if (auxiliaryModel && typeof auxiliaryModel.config?.model?.get === "function") {
    try {
      const auxSel = auxiliaryModel.config.model.get();
      if (auxSel && typeof auxSel === "object" && auxSel.provider && auxSel.model) {
        const exists = models.length === 0 || models.some((m) => m.provider === auxSel.provider && m.model === auxSel.model);
        if (exists) return { provider: String(auxSel.provider), model: String(auxSel.model) };
      }
    } catch { /* fallback below */ }
  }

  const fastPatterns = [
    /deepseek-chat/i,
    /flash-lite/i,
    /flash/i,
    /mini/i,
    /haiku/i,
    /lite/i,
    /fast/i,
  ];
  for (const re of fastPatterns) {
    const hit = models.find((m) => re.test(m.model) || re.test(m.modelName));
    if (hit) return { provider: hit.provider, model: hit.model };
  }

  const turns = Array.isArray(timeline?.turns) ? timeline.turns : [];
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    if (turns[i].provider && turns[i].model) {
      const hit = models.find((m) => m.provider === turns[i].provider);
      if (hit || models.length === 0) {
        return { provider: turns[i].provider, model: turns[i].model };
      }
    }
  }

  if (models.length > 0) {
    return { provider: models[0].provider, model: models[0].model };
  }
  return null;
}

function sanitizeJsonLoose(input) {
  let out = "";
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inStr) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inStr = false;
        continue;
      }
      if (ch === "\n") { out += "\\n"; continue; }
      if (ch === "\r") { out += "\\r"; continue; }
      if (ch === "\t") { out += "\\t"; continue; }
      if (ch.charCodeAt(0) < 0x20) { out += " "; continue; }
      out += ch;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    // Strip // single-line comments outside strings
    if (ch === "/" && input[i + 1] === "/") {
      while (i < input.length && input[i] !== "\n") i += 1;
      continue;
    }
    out += ch;
  }
  // Remove trailing commas before closing } or ]
  return out.replace(/,\s*([}\]])/g, "$1");
}

function tryParseJsonCandidate(candidate) {
  if (!candidate) return { ok: false, value: null };
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch { /* try loose sanitizer */ }
  try {
    return { ok: true, value: JSON.parse(sanitizeJsonLoose(candidate)) };
  } catch {
    return { ok: false, value: null };
  }
}

/**
 * Best-effort recovery for LLM JSON truncated mid-stream (e.g. max-tokens):
 * closes open strings, strips trailing incomplete property/comma, and closes open brackets/braces.
 */
function repairTruncatedJson(candidate) {
  const clean = sanitizeJsonLoose(String(candidate || "").trim());
  if (!clean || (clean[0] !== "{" && clean[0] !== "[")) return { ok: false, value: null };

  const stack = [];
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if ((ch === "}" || ch === "]") && stack.length > 0 && stack[stack.length - 1] === ch) {
      stack.pop();
    }
  }

  let fixed = clean;
  if (inStr) {
    if (fixed.endsWith("\\")) fixed = fixed.slice(0, -1);
    fixed += '"';
  }

  // Strip incomplete trailing key/colon/comma fragments repeatedly until closeable
  const attempts = [fixed];
  let trimmed = fixed.replace(/,\s*$/, "");
  attempts.push(trimmed);
  // Drop dangling `"key":` or `"key"` with no value
  trimmed = trimmed.replace(/,?\s*"[^"]*"\s*:\s*$/, "").replace(/,\s*$/, "");
  attempts.push(trimmed);
  // Drop last incomplete array/object element back to previous comma
  const lastComma = trimmed.lastIndexOf(",");
  if (lastComma > 12) {
    attempts.push(trimmed.slice(0, lastComma));
  }

  for (const base of attempts) {
    // Recompute bracket stack on candidate base
    const st = [];
    let sIn = false;
    let sEsc = false;
    for (let i = 0; i < base.length; i += 1) {
      const ch = base[i];
      if (sIn) {
        if (sEsc) sEsc = false;
        else if (ch === "\\") sEsc = true;
        else if (ch === '"') sIn = false;
        continue;
      }
      if (ch === '"') sIn = true;
      else if (ch === "{") st.push("}");
      else if (ch === "[") st.push("]");
      else if ((ch === "}" || ch === "]") && st.length > 0 && st[st.length - 1] === ch) st.pop();
    }
    const closed = base.replace(/,\s*$/, "") + st.reverse().join("");
    const res = tryParseJsonCandidate(closed);
    if (res.ok && res.value && typeof res.value === "object") return res;
  }
  return { ok: false, value: null };
}

export function extractJsonPayload(raw) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("旁路模型返回为空");

  const direct = tryParseJsonCandidate(text);
  if (direct.ok) return direct.value;

  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    const fenced = tryParseJsonCandidate(fenceMatch[1].trim());
    if (fenced.ok) return fenced.value;
    const repairedFence = repairTruncatedJson(fenceMatch[1].trim());
    if (repairedFence.ok) return repairedFence.value;
  }

  // Also handle unclosed ```json fence (truncated mid-output!)
  const openFence = text.match(/```(?:json)?\s*([\s\S]+)$/i);
  if (openFence && openFence[1]) {
    const repairedOpenFence = repairTruncatedJson(openFence[1].trim());
    if (repairedOpenFence.ok) return repairedOpenFence.value;
  }

  const firstObj = text.indexOf("{");
  const firstArr = text.indexOf("[");
  let start = -1;
  let openCh = "{";
  let closeCh = "}";
  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    start = firstObj;
    openCh = "{";
    closeCh = "}";
  } else if (firstArr !== -1) {
    start = firstArr;
    openCh = "[";
    closeCh = "]";
  }
  if (start !== -1) {
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === openCh) depth += 1;
      else if (ch === closeCh) {
        depth -= 1;
        if (depth === 0) {
          const sliceRes = tryParseJsonCandidate(text.slice(start, i + 1));
          if (sliceRes.ok) return sliceRes.value;
          break;
        }
      }
    }
    // Truncated JSON without matching final closing brace: attempt structural recovery
    const repaired = repairTruncatedJson(text.slice(start));
    if (repaired.ok) return repaired.value;
  }

  const err = new Error("无法解析旁路模型输出的 JSON：" + oneLine(text, 140));
  err.rawPreview = text.slice(0, 1600);
  throw err;
}

async function callSidecarOnce(llm, opts) {
  if (!llm || typeof llm.stream !== "function") {
    throw new Error("DSH ctx.llm 服务未就绪");
  }
  const reqOpts = {
    provider: opts.provider,
    model: opts.model,
    system: opts.system,
    messages: [
      {
        role: "user",
        content: [{ type: "text", text: opts.prompt }],
      },
    ],
    temperature: 0.2,
    maxTokens: opts.maxTokens || 8192,
    signal: opts.signal,
  };
  if (opts.reasoningEffort) {
    reqOpts.reasoningEffort = opts.reasoningEffort;
  }

  const stream = llm.stream(reqOpts);
  let deltaText = "";
  let blockEndText = "";
  let reasoningChars = 0;
  let reasoningSample = "";
  let finishReason = "";
  let loweredMaxTokens = 0;
  for await (const chunk of stream) {
    if (!chunk || typeof chunk !== "object") continue;
    if (chunk.type === "text-delta" && typeof chunk.text === "string") {
      deltaText += chunk.text;
    } else if (chunk.type === "reasoning-delta" && typeof chunk.text === "string") {
      reasoningChars += chunk.text.length;
      if (reasoningSample.length < 400) reasoningSample += chunk.text.slice(0, 400 - reasoningSample.length);
    } else if (chunk.type === "block-end" && chunk.block?.type === "text" && typeof chunk.block.text === "string") {
      blockEndText += chunk.block.text;
    } else if (chunk.type === "block-end" && (chunk.block?.type === "reasoning" || chunk.block?.type === "thinking")) {
      const rt = String(chunk.block.text || chunk.block.reasoning || "");
      if (rt.length > reasoningChars) reasoningChars = rt.length;
      if (!reasoningSample && rt) reasoningSample = rt.slice(0, 400);
    } else if (chunk.type === "finish") {
      const kind = chunk.reason?.kind;
      finishReason = String(kind || "");
      // DSH 0.4.1+ (2026-12-23-max-tokens-lowered-cap): LlmRuntime may report lowered output cap
      if (kind === "max-tokens" && Number.isFinite(Number(chunk.reason?.maxTokens)) && Number(chunk.reason.maxTokens) > 0) {
        loweredMaxTokens = Number(chunk.reason.maxTokens);
      }
      if (kind === "error") {
        const err = new Error(chunk.reason?.failure?.message || "旁路模型调用失败");
        err.finishReason = "error";
        throw err;
      }
      if (kind === "aborted") {
        const err = new Error("分析已取消");
        err.name = "AbortError";
        err.finishReason = "aborted";
        throw err;
      }
    }
  }

  const finalText = deltaText.trim() || blockEndText.trim();
  try {
    return { parsed: extractJsonPayload(finalText), finishReason, loweredMaxTokens, rawText: finalText };
  } catch (err) {
    err.finishReason = finishReason || "parse-error";
    err.reasoningChars = reasoningChars;
    err.loweredMaxTokens = loweredMaxTokens;
    err.rawPreview = finalText
      ? finalText.slice(0, 1600)
      : (reasoningChars > 0
          ? `【可见正文为空：模型已输出 ${reasoningChars} 字符思考过程后触达上限】\n${reasoningSample}`
          : "");
    if (finishReason === "max-tokens") {
      const capHint = loweredMaxTokens > 0
        ? `（DSH 因上下文窗口余量将本次上限自动下调为 ${loweredMaxTokens}）`
        : `(${reqOpts.maxTokens})`;
      err.message = finalText
        ? `旁路模型输出达到 max-tokens${capHint} 上限被截断，JSON 不完整（建议降低推理强度或重试）。截断片段：${oneLine(finalText, 120)}`
        : `旁路模型在推理思考阶段耗尽了 max-tokens${capHint} 上限（正文为空，共思考约 ${reasoningChars} 字）。建议将推理强度调低为 low/medium 或关闭推理。`;
    }
    throw err;
  }
}

/**
 * Pick a lower fallback reasoning effort for automatic retry when a thinking model
 * exhausts maxTokens before emitting complete JSON.
 */
function pickLowerEffort(currentEffort, availableEfforts = []) {
  if (!currentEffort) return undefined;
  const cur = String(currentEffort).toLowerCase();
  const ids = (Array.isArray(availableEfforts) ? availableEfforts : []).map((e) => String(e.id || ""));
  const preferredOrder = ["off", "none", "minimal", "low", "medium"];
  for (const cand of preferredOrder) {
    const match = ids.find((id) => id.toLowerCase() === cand);
    if (match && match.toLowerCase() !== cur) return match;
  }
  // If no lower explicit effort is advertised, omit reasoningEffort to use model default
  return undefined;
}

export async function callSidecarJson(llm, opts) {
  // Thinking/reasoning models share maxTokens between reasoning & final JSON output.
  // Give generous output budget whenever high/max reasoning effort is requested so JSON is never starved!
  const effortLow = String(opts.reasoningEffort || "").toLowerCase();
  const isHeavyEffort = Boolean(effortLow && !["off", "none", "minimal"].includes(effortLow));
  const baseMaxTokens = Number(opts.maxTokens || 8192);
  const modelMax = Number(opts.defaultMaxTokens || 0);
  const effectiveMaxTokens = isHeavyEffort
    ? Math.max(baseMaxTokens, Math.min(32768, Math.max(16384, modelMax >= 16384 ? Math.min(modelMax, 32768) : 20480)))
    : baseMaxTokens;

  try {
    const first = await callSidecarOnce(llm, { ...opts, maxTokens: effectiveMaxTokens });
    return first.parsed;
  } catch (firstErr) {
    if (firstErr?.name === "AbortError" || opts.signal?.aborted) throw firstErr;
    const isMaxTok = firstErr?.finishReason === "max-tokens";
    const isParseOrTrunc = isMaxTok || firstErr?.finishReason === "parse-error" || /JSON|为空/.test(String(firstErr?.message || ""));
    if (!isParseOrTrunc || opts.noRetry) throw firstErr;

    // Automatic smart retry: step down reasoningEffort when max-tokens starved the JSON output,
    // and boost maxTokens headroom so the retry recovers cleanly instead of failing identically!
    const loweredCap = Number(firstErr?.loweredMaxTokens || 0);
    const retryEffort = isMaxTok && opts.reasoningEffort
      ? pickLowerEffort(opts.reasoningEffort, opts.availableEfforts)
      : opts.reasoningEffort;
    const retryPrompt = opts.prompt + (loweredCap > 0
      ? `\n\n【重要重试要求】上一次输出因窗口余量受限（输出上限被下调至 ${loweredCap} tokens）未能返回完整 JSON。请大幅精简每条概括并压缩思考过程，严格只输出一个完整合法的 JSON 对象，不要附加任何 markdown 说明。`
      : "\n\n【重要重试要求】上一次输出因过长或思考耗时触达上限未能返回完整 JSON。请简短思考并精简每条文字，严格只输出一个完整合法的 JSON 对象，不要附加任何 markdown 说明。");
    const retryMaxTokens = loweredCap > 0
      ? Math.max(2048, Math.min(effectiveMaxTokens, loweredCap))
      : Math.min(32768, Math.max(effectiveMaxTokens + 4096, isMaxTok ? 24576 : 12288));
    const second = await callSidecarOnce(llm, {
      ...opts,
      prompt: retryPrompt,
      reasoningEffort: retryEffort,
      maxTokens: retryMaxTokens,
    });
    return second.parsed;
  }
}

function formatTurnForPrompt(t) {
  const userText = t.userPrompts.length > 0
    ? clipText(t.userPrompts.map((p) => p.text).join("\n---\n"), 950)
    : "（无显式新用户输入 / 系统续跑）";
  const assistantCombined = t.assistantTexts.length > 0
    ? t.assistantTexts.map((a) => a.text).join("\n\n")
    : "";
  const assistantText = assistantCombined
    ? clipText(assistantCombined, 1100)
    : "（本轮无文本输出）";
  const files = t.touchedFiles.slice(0, 8).map((f) => crossBaseName(f)).join(", ");
  const tools = t.tools.slice(0, 12).map((x) => (x.target ? `${x.name}(${oneLine(x.target, 32)})` : x.name)).join(", ");
  const errors = t.toolErrors.slice(0, 3).map((e) => oneLine(e.reason, 90)).join(" | ");

  const lines = [
    `=== Turn #${t.turn} (结束状态: ${t.endReason}${t.interrupted ? ", 被中断" : ""}) ===`,
    `[用户下发指令]: ${userText}`,
    `[助手最终回复]: ${assistantText}`,
  ];
  if (files) lines.push(`[涉及文件]: ${files}`);
  if (tools) lines.push(`[工具轨迹(${t.tools.length}次)]: ${tools}`);
  if (errors) lines.push(`[工具报错]: ${errors}`);
  return lines.join("\n");
}

const TURN_BATCH_SYSTEM = `你是 DeepSeek Harness 的独立旁路「原意进程树审计子代理」。
你的职责：把长会话中的每一轮对话提炼为高密度的结构化概括节点，用于防止多次上下文压缩后丢失用户原意、遗忘未完成任务。

必须严格遵守以下规则：
1. 忠实还原用户原意：userTask 必须准确写出用户这轮真正下达的任务、硬性要求、偏好或边界条件，绝不可曲解或泛化。
2. 准确概括产出：didWhat 概括本轮实际做了什么、改了什么、产出了什么结论或给出哪些可选项（简明具体，2-4 句内）。
3. 严格且有区分度地判断主线/支线（切忌把所有轮次都偷懒标成 main！）：
   - 直接推进核心交付物、架构改造、核心模块实现或关键修复 => branch="main"，relevance 60~100。
   - 临时找参考资料/下载辅助素材、回顾轨迹/生成进度盘点报告、排查代理/插件/环境报错、讨论备选思路或岔开追问无关问题 => 必须标为 branch="side"，relevance 15~55，并给出清晰简洁的中文 branchTopic（2~6字，如「资料检索」「进度审计」「环境配置」「方案探讨」「排错调试」）。
   - 同一支线主题连续多轮推进时，保持相同的 branchTopic，并把后续轮次的 parentTurn 链到该支线的前一轮。
4. 明确 parentTurn（父节点轮次号）：
   - 主线节点通常挂在最近一个主线节点上（首轮为 null）。
   - 支线节点挂在“引出该支线的那个主线节点”或“同一支线主题的上一个支线节点”上。
5. 列出未决事项 openIssues（字符串数组）：明确写出还剩什么问题没解决、待用户拍板的可选项、报错未修复项；若已彻底闭环则为空数组 []。
6. 仅输出合法 JSON，不要输出任何额外解释文字。`;

async function analyzeTurnBatch({ llm, route, reasoningEffort, modelCaps, mainlineGoal, lockMainline, workspaceName, priorContextNodes, rawTurns, signal }) {
  const priorLines = priorContextNodes.slice(-10).map((n) =>
    `- T${n.turn} [${n.branch === "main" ? "主线" : `支线:${n.branchTopic}`}] (rel:${n.relevance}, ${n.status}/${n.completion}%): ${n.title}`
  );

  const prompt = [
    `项目工作区：${workspaceName}`,
    `当前项目主线目标：${mainlineGoal}${lockMainline ? "（用户已锁定，请严格按此判定主支线）" : "（若前几轮已清晰体现真正主线，可在 updatedMainlineGoal 中精炼修正）"}`,
    priorLines.length > 0 ? `\n此前已建树节点参考（最近 ${priorLines.length} 个）：\n${priorLines.join("\n")}` : "",
    `\n请分析以下 ${rawTurns.length} 轮对话：\n`,
    rawTurns.map(formatTurnForPrompt).join("\n\n"),
    `\n请返回如下严格 JSON 结构：
{
  "updatedMainlineGoal": "string (若不需要修改可留空字符串)",
  "nodes": [
    {
      "turn": 1,
      "branch": "main 或 side",
      "relevance": 0到100整数,
      "parentTurn": null或父轮次整数,
      "branchTopic": "主线推进 或 2-6字支线主题",
      "title": "10-22字精炼标题",
      "userTask": "本轮用户下发的任务与核心要求（忠实原意，不超过220字）",
      "didWhat": "本轮做了什么、具体产出或给出的可选项（不超过240字）",
      "status": "done | partial | blocked | aborted | exploring",
      "completion": 0到100整数,
      "openIssues": ["待解决问题或待定可选项"],
      "mainlineRelation": "一句话说明本轮与项目主线的关系"
    }
  ]
}`,
  ].join("\n");

  const parsed = await callSidecarJson(llm, {
    provider: route.provider,
    model: route.model,
    reasoningEffort,
    availableEfforts: modelCaps?.reasoningEfforts || [],
    defaultMaxTokens: modelCaps?.defaultMaxTokens || 0,
    system: TURN_BATCH_SYSTEM,
    prompt,
    maxTokens: 8192,
    signal,
  });

  const validStatuses = new Set(["done", "partial", "blocked", "aborted", "exploring"]);
  const rawList = Array.isArray(parsed?.nodes) ? parsed.nodes : (Array.isArray(parsed) ? parsed : []);
  const byTurn = new Map();

  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const turn = Number(item.turn);
    if (!Number.isFinite(turn)) continue;
    const relevance = Math.max(0, Math.min(100, Math.round(Number(item.relevance ?? 70))));
    const branch = item.branch === "side" || (item.branch !== "main" && relevance < 55) ? "side" : "main";
    const status = validStatuses.has(item.status) ? item.status : "partial";
    const completion = Math.max(0, Math.min(100, Math.round(Number(item.completion ?? (status === "done" ? 100 : 60)))));
    const parentTurn = item.parentTurn === null || item.parentTurn === undefined || !Number.isFinite(Number(item.parentTurn))
      ? null
      : Number(item.parentTurn);
    const openIssues = Array.isArray(item.openIssues)
      ? item.openIssues.map((s) => oneLine(String(s || ""), 120)).filter(Boolean).slice(0, 6)
      : [];

    byTurn.set(turn, {
      turn,
      branch,
      relevance,
      parentTurn,
      branchTopic: oneLine(String(item.branchTopic || (branch === "main" ? "主线推进" : "支线探索")), 18),
      title: oneLine(String(item.title || `轮次 #${turn}`), 32),
      userTask: clipText(String(item.userTask || ""), 280),
      didWhat: clipText(String(item.didWhat || ""), 320),
      status,
      completion,
      openIssues,
      mainlineRelation: oneLine(String(item.mainlineRelation || ""), 90),
      source: "llm",
      manualEdit: false,
    });
  }

  return {
    updatedMainlineGoal: typeof parsed?.updatedMainlineGoal === "string" ? parsed.updatedMainlineGoal.trim() : "",
    nodesByTurn: byTurn,
  };
}

const COMPACTION_AUDIT_SYSTEM = `你是 DeepSeek Harness 的「上下文压缩保真度审计子代理」。
用户担心多轮对话经历压缩（compaction）后，摘要丢掉了关键指令、曲解了原意、或者漏掉了尚未解决的任务。
你会收到：
1. 本次压缩覆盖的原始各轮用户指令与关键进展；
2. DSH 当时生成的压缩摘要原文。

请严格对比二者，只输出合法 JSON：
{
  "fidelityScore": 0到100整数,
  "summaryDigest": "1-2句话总结这次压缩摘要核心记住了什么",
  "keptPoints": ["摘要中准确保留下来的核心决策/要求（最多6条）"],
  "lostRequirements": [
    {
      "turn": 轮次号整数,
      "requirement": "被压缩摘要遗漏或弱化的用户原意/任务/约束",
      "severity": "high 或 medium",
      "recallPrompt": "一段简洁清晰、可直接粘贴回当前对话提醒模型恢复原意的文字"
    }
  ],
  "distortionWarnings": ["摘要里把用户原意改写偏了或错误定论的地方（没有则返回空数组）"]
}`;

async function auditSingleCompaction({ llm, route, reasoningEffort, modelCaps, compaction, coveredRawTurns, mainlineGoal, pins = [], signal }) {
  const turnDigest = coveredRawTurns
    .filter((t) => t.userPrompts.length > 0)
    .map((t) => {
      const u = clipText(t.userPrompts.map((p) => p.text).join(" | "), 320);
      const a = t.assistantTexts.length > 0 ? clipText(t.assistantTexts[t.assistantTexts.length - 1].text, 180) : "";
      return `- Turn #${t.turn} (${t.endReason}): 用户要求=「${u}」${a ? ` | 产出简述=「${a}」` : ""}`;
    })
    .join("\n");

  const activePins = (Array.isArray(pins) ? pins : []).filter((p) => {
    if (!p || !p.text) return false;
    if (p.turn !== null && p.turn !== undefined && Number.isFinite(Number(p.turn)) && compaction.afterTurn > 0) {
      return Number(p.turn) <= Number(compaction.afterTurn);
    }
    return true;
  });
  const pinSection = activePins.length > 0
    ? `\n【用户钉选的不可遗忘原意锚点 / 硬约束（若摘要未保留或被弱化，必须以 severity="high" 报出）】：\n` +
      activePins.map((p) => `- [${p.turn ? `Turn #${p.turn}` : "全局约束"}] ${clipText(p.text, 200)}`).join("\n")
    : "";

  const prompt = [
    `项目主线目标：${mainlineGoal}`,
    `压缩点：#${compaction.summaryIndex || compaction.index}（发生在 Turn #${compaction.afterTurn} 附近，覆盖 ${compaction.coveredTurns.length} 轮，回收约 ${compaction.shadowedTokenCount} tokens）`,
    pinSection,
    `\n【被压缩覆盖的原始各轮用户指令】：\n${turnDigest || "（无人类提示文本）"}`,
    `\n【DSH 实际生成的压缩摘要原文】：\n${clipText(compaction.summaryText || "（空）", 14000)}`,
    `\n请审计该压缩摘要的原意保真度，重点核对每一条「原意锚点」与原始指令是否被保留，揪出被遗忘的用户要求和可能的原意偏差，返回严格 JSON。`,
  ].filter(Boolean).join("\n");

  const parsed = await callSidecarJson(llm, {
    provider: route.provider,
    model: route.model,
    reasoningEffort,
    availableEfforts: modelCaps?.reasoningEfforts || [],
    defaultMaxTokens: modelCaps?.defaultMaxTokens || 0,
    system: COMPACTION_AUDIT_SYSTEM,
    prompt,
    maxTokens: 6144,
    signal,
  });

  const lostRequirements = Array.isArray(parsed?.lostRequirements)
    ? parsed.lostRequirements
        .filter((x) => x && typeof x === "object" && x.requirement)
        .map((x) => ({
          turn: Number.isFinite(Number(x.turn)) ? Number(x.turn) : compaction.afterTurn,
          requirement: clipText(String(x.requirement), 220),
          severity: x.severity === "high" ? "high" : "medium",
          recallPrompt: clipText(String(x.recallPrompt || `请恢复 Turn #${x.turn || "?"} 的原始要求：${x.requirement}`), 260),
        }))
        .slice(0, 10)
    : [];

  return {
    auditedAt: Date.now(),
    auditModel: `${route.provider}/${route.model}`,
    fidelityScore: Math.max(0, Math.min(100, Math.round(Number(parsed?.fidelityScore ?? 75)))),
    summaryDigest: clipText(String(parsed?.summaryDigest || ""), 220),
    keptPoints: Array.isArray(parsed?.keptPoints)
      ? parsed.keptPoints.map((s) => oneLine(String(s || ""), 120)).filter(Boolean).slice(0, 8)
      : [],
    lostRequirements,
    distortionWarnings: Array.isArray(parsed?.distortionWarnings)
      ? parsed.distortionWarnings.map((s) => clipText(String(s || ""), 180)).filter(Boolean).slice(0, 6)
      : [],
  };
}

export class IntentTreeAnalyzer {
  constructor({ store, getLlm, getAuxiliaryModel }) {
    this.store = store;
    this.getLlm = getLlm;
    this.getAuxiliaryModel = typeof getAuxiliaryModel === "function" ? getAuxiliaryModel : () => null;
    /** @type {Map<string, { controller: AbortController, status: any }>} */
    this.jobs = new Map();
  }

  getStatus(sessionId) {
    const job = this.jobs.get(sessionId);
    if (!job) {
      return { running: false, phase: "idle", done: 0, total: 0, error: "", model: "", updatedAt: 0 };
    }
    return { ...job.status };
  }

  stop(sessionId) {
    const job = this.jobs.get(sessionId);
    if (job && job.status.running) {
      job.controller.abort();
      job.status.running = false;
      job.status.phase = "aborted";
      job.status.updatedAt = Date.now();
      return true;
    }
    return false;
  }

  async startAnalysis(req) {
    const { sessionId, timeline, currentTree } = req;
    const existing = this.jobs.get(sessionId);
    if (existing && existing.status.running) {
      return { started: false, alreadyRunning: true, status: this.getStatus(sessionId) };
    }

    const llm = this.getLlm();
    const settings = await this.store.readSettings();
    const route = await resolveSidecarModel(llm, timeline, settings, {
      provider: req.provider,
      model: req.model,
    }, this.getAuxiliaryModel());
    if (!route) {
      throw new Error("未检测到可用的 DSH 模型，请先在设置中配置至少一个模型提供方");
    }
    const modelCaps = await resolveModelCapabilities(llm, route.provider, route.model);
    const requestedEffort = req.reasoningEffort !== undefined ? req.reasoningEffort : settings.reasoningEffort;
    const reasoningEffort = await resolveValidReasoningEffort(llm, route.provider, route.model, requestedEffort);

    const mode = String(req.mode || "missing");
    const incrementalOnly = req.forceAll === true ? false : (settings.incrementalOnly !== false);
    const batchSize = Math.max(2, Math.min(12, Number(settings.batchSize || 6)));
    const controller = new AbortController();

    const tree = structuredClone(currentTree);
    if (req.mainlineGoal && req.mainlineGoal.trim()) {
      tree.mainlineGoal = req.mainlineGoal.trim();
      tree.lockMainline = true;
    }

    const nodeByTurn = new Map((tree.nodes || []).map((n) => [n.turn, n]));
    const rawTurnByNum = new Map(timeline.turns.map((t) => [t.turn, t]));

    let turnsToAnalyze = [];
    if (mode === "turn" && Number.isFinite(Number(req.targetTurn))) {
      const rt = rawTurnByNum.get(Number(req.targetTurn));
      if (rt) turnsToAnalyze = [rt];
    } else if (mode === "all" || mode === "turns-all") {
      turnsToAnalyze = timeline.turns.filter((t) => !nodeByTurn.get(t.turn)?.manualEdit);
    } else if (mode === "missing" || mode === "turns-missing") {
      turnsToAnalyze = timeline.turns.filter((t) => {
        const existingNode = nodeByTurn.get(t.turn);
        if (existingNode?.manualEdit) return false;
        if (!incrementalOnly && mode === "missing") return true;
        return !existingNode || existingNode.source !== "llm";
      });
    }

    let compactionsToAudit = [];
    if (
      mode === "compactions" ||
      mode === "compactions-missing" ||
      mode === "compactions-all" ||
      mode === "all" ||
      mode === "missing"
    ) {
      compactionsToAudit = (tree.compactions || []).filter((c) => {
        if (c.kind !== "summary" || !c.summaryText) return false;
        if (req.targetCompactionId) return c.compactionId === req.targetCompactionId;
        if (mode === "all" || mode === "compactions-all") return true;
        if (mode === "compactions-missing") return !c.audit;
        if (mode === "compactions") return incrementalOnly ? !c.audit : true;
        // mode === "missing"
        return incrementalOnly ? !c.audit : true;
      });
    }

    const totalWork = turnsToAnalyze.length + compactionsToAudit.length;
    const status = {
      running: true,
      mode,
      phase: totalWork > 0 ? (turnsToAnalyze.length > 0 ? "analyzing-turns" : "auditing-compactions") : "done",
      done: 0,
      total: totalWork,
      turnsDone: 0,
      turnsTotal: turnsToAnalyze.length,
      compactionsDone: 0,
      compactionsTotal: compactionsToAudit.length,
      model: `${route.provider}/${route.model}`,
      reasoningEffort: reasoningEffort || "",
      error: "",
      errorCount: 0,
      startedAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.jobs.set(sessionId, { controller, status });

    if (totalWork === 0) {
      status.running = false;
      status.phase = "done";
      status.updatedAt = Date.now();
      return { started: false, alreadyComplete: true, mode, status: this.getStatus(sessionId) };
    }

    const logErr = async (phaseLabel, err) => {
      const msg = String(err?.message || err || "分析失败");
      status.error = msg;
      status.errorCount += 1;
      if (typeof this.store.appendError === "function") {
        await this.store.appendError({
          sessionId,
          sessionTitle: tree.title || sessionId,
          phase: phaseLabel,
          model: `${route.provider}/${route.model}`,
          reasoningEffort: reasoningEffort || "",
          finishReason: String(err?.finishReason || ""),
          message: msg,
          rawPreview: String(err?.rawPreview || ""),
        });
      }
    };

    // Preserve concurrent user edits, existing LLM summaries, and compaction audits made while a multi-batch job runs!
    const analyzedTurns = new Set();
    const auditedCompactionIds = new Set();
    const writeTreePreservingUserEdits = async () => {
      try {
        const latest = await this.store.readTree(sessionId);
        if (latest) {
          if (Array.isArray(latest.pins)) tree.pins = latest.pins;
          if (latest.lockMainline && latest.mainlineGoal) {
            tree.lockMainline = true;
            tree.mainlineGoal = latest.mainlineGoal;
          }
          if (Array.isArray(latest.nodes) && Array.isArray(tree.nodes)) {
            const latestManual = new Map();
            const latestLlm = new Map();
            for (const ln of latest.nodes) {
              if (!ln) continue;
              if (ln.manualEdit) latestManual.set(ln.turn, ln);
              else if (ln.source === "llm") latestLlm.set(ln.turn, ln);
            }
            tree.nodes = tree.nodes.map((n) => {
              if (latestManual.has(n.turn)) return latestManual.get(n.turn);
              if (!analyzedTurns.has(n.turn) && n.source !== "llm" && latestLlm.has(n.turn)) {
                return latestLlm.get(n.turn);
              }
              return n;
            });
          }
          if (Array.isArray(latest.compactions) && Array.isArray(tree.compactions)) {
            const latestAuditById = new Map();
            const latestAuditBySeq = new Map();
            for (const lc of latest.compactions) {
              if (!lc || !lc.audit) continue;
              if (lc.compactionId) latestAuditById.set(lc.compactionId, lc.audit);
              if (Number.isFinite(Number(lc.summarySeq))) latestAuditBySeq.set(Number(lc.summarySeq), lc.audit);
            }
            for (const c of tree.compactions) {
              if (!c || c.audit || auditedCompactionIds.has(c.compactionId)) continue;
              const prevAudit = latestAuditById.get(c.compactionId)
                || (Number.isFinite(Number(c.summarySeq)) ? latestAuditBySeq.get(Number(c.summarySeq)) : null);
              if (prevAudit) c.audit = prevAudit;
            }
          }
        }
      } catch { /* best-effort merge */ }
      await this.store.writeTree(tree);
    };

    (async () => {
      let lastPhaseLabel = "初始化分析";
      try {
        for (let i = 0; i < turnsToAnalyze.length; i += batchSize) {
          if (controller.signal.aborted) break;
          const batch = turnsToAnalyze.slice(i, i + batchSize);
          const batchLabel = `提炼轮次 ${batch[0].turn}~${batch[batch.length - 1].turn} (${status.turnsDone}/${status.turnsTotal})`;
          lastPhaseLabel = batchLabel;
          status.phase = batchLabel;
          status.updatedAt = Date.now();

          const priorNodes = Array.from(nodeByTurn.values())
            .filter((n) => n.turn < batch[0].turn)
            .sort((a, b) => a.turn - b.turn);

          const batchResult = await analyzeTurnBatch({
            llm,
            route,
            reasoningEffort,
            modelCaps,
            mainlineGoal: tree.mainlineGoal,
            lockMainline: Boolean(tree.lockMainline),
            workspaceName: timeline.projectHints.workspaceName,
            priorContextNodes: priorNodes,
            rawTurns: batch,
            signal: controller.signal,
          });

          if (!tree.lockMainline && batchResult.updatedMainlineGoal && i === 0) {
            tree.mainlineGoal = batchResult.updatedMainlineGoal;
          }

          for (const rt of batch) {
            const analyzed = batchResult.nodesByTurn.get(rt.turn);
            const prev = nodeByTurn.get(rt.turn) || {};
            if (analyzed) {
              const fingerprint = `${rt.startSeq}:${rt.endSeq}:${rt.assistantTexts.length}:${rt.endReason}`;
              analyzedTurns.add(rt.turn);
              nodeByTurn.set(rt.turn, {
                ...prev,
                ...analyzed,
                eventFingerprint: fingerprint,
                analyzedAssistantCount: rt.assistantTexts.length,
                analyzedPromptCount: rt.userPrompts.length,
                startSeq: rt.startSeq,
                endSeq: rt.endSeq,
                startTime: rt.startTime,
                endTime: rt.endTime,
                tokenUsage: rt.usage,
                toolsCount: rt.tools.length,
                touchedFiles: rt.touchedFiles.slice(0, 8),
                endReason: rt.endReason,
                analyzedModel: `${route.provider}/${route.model}`,
                analyzedReasoningEffort: reasoningEffort || "",
                analyzedAt: Date.now(),
              });
            }
          }

          const sortedNodes = Array.from(nodeByTurn.values()).sort((a, b) => a.turn - b.turn);
          let lastMain = null;
          for (const n of sortedNodes) {
            if (n.parentTurn !== null && (n.parentTurn >= n.turn || !nodeByTurn.has(n.parentTurn))) {
              n.parentTurn = lastMain;
            }
            if (n.branch === "main") {
              if (n.parentTurn === null && lastMain !== null) n.parentTurn = lastMain;
              lastMain = n.turn;
            } else if (n.parentTurn === null && lastMain !== null) {
              n.parentTurn = lastMain;
            }
          }

          tree.nodes = sortedNodes;
          tree.analyzedUpToSeq = timeline.lastSeq;
          await writeTreePreservingUserEdits();

          status.turnsDone += batch.length;
          status.done = status.turnsDone + status.compactionsDone;
          status.updatedAt = Date.now();
        }

        for (const comp of compactionsToAudit) {
          if (controller.signal.aborted) break;
          const compLabel = `审计压缩点 #${comp.summaryIndex || comp.index} (${status.compactionsDone + 1}/${status.compactionsTotal})`;
          lastPhaseLabel = compLabel;
          status.phase = compLabel;
          status.updatedAt = Date.now();

          const coveredRawTurns = (comp.coveredTurns || [])
            .map((tn) => rawTurnByNum.get(tn))
            .filter(Boolean);

          // Re-read latest pins before auditing each compaction so newly pinned anchors are immediately enforced!
          let latestPins = Array.isArray(tree.pins) ? tree.pins : [];
          try {
            const latestSnap = await this.store.readTree(sessionId);
            if (Array.isArray(latestSnap?.pins)) latestPins = latestSnap.pins;
          } catch { /* ignore */ }

          try {
            const audit = await auditSingleCompaction({
              llm,
              route,
              reasoningEffort,
              modelCaps,
              compaction: comp,
              coveredRawTurns,
              mainlineGoal: tree.mainlineGoal,
              pins: latestPins,
              signal: controller.signal,
            });
            if (reasoningEffort) audit.auditReasoningEffort = reasoningEffort;
            comp.audit = audit;
            auditedCompactionIds.add(comp.compactionId);
            await writeTreePreservingUserEdits();
          } catch (compErr) {
            if (compErr?.name === "AbortError" || controller.signal.aborted) throw compErr;
            await logErr(compLabel, compErr);
            // If only auditing 1 targeted compaction, surface error status directly
            if (compactionsToAudit.length === 1 && turnsToAnalyze.length === 0) {
              throw compErr;
            }
          }

          status.compactionsDone += 1;
          status.done = status.turnsDone + status.compactionsDone;
          status.updatedAt = Date.now();
        }

        status.phase = controller.signal.aborted ? "aborted" : (status.errorCount > 0 ? "done-with-errors" : "done");
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          status.phase = "aborted";
        } else {
          status.phase = "error";
          if (status.errorCount === 0 || status.error !== String(err?.message || err || "分析失败")) {
            await logErr(lastPhaseLabel, err);
          }
        }
      } finally {
        status.running = false;
        status.updatedAt = Date.now();
      }
    })();

    return { started: true, status: this.getStatus(sessionId) };
  }
}
