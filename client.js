(() => {
  try {
    window.__ModuleLoader__.load({
      id: "dsh-intent-tree",
      factory: (require) => {
        var module = { exports: {} };
        var exports = module.exports;
        Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

        const react = require("react");
        const h = react.createElement;
        const { useState, useEffect, useCallback, useRef, useMemo } = react;

        const PLUGIN_ID = "dsh-intent-tree";
        const CLIENT_VERSION = "0.6.1";
        const API_BASE = "/dsh-intent-tree";
        const STORAGE_KEY = "dsh-intent-tree:ui-v1";
        const SETTINGS_STORAGE_KEY = "dsh-intent-tree:settings-v1";

        /* ── Host references populated lazily in apply(ctx) ── */
        let hostCtx = null;
        let hostSessions = null;
        let hostWorkspace = null;
        let hostConversation = null;
        let hostLocale = null;

        /* ── Multi-Language i18n Engine (auto + zh-CN / zh-TW / en / ja / ko) ── */
        const SUPPORTED_LANGS = [
          { id: "auto", native: "跟随系统 / Auto" },
          { id: "zh-CN", native: "简体中文" },
          { id: "zh-TW", native: "繁體中文" },
          { id: "en", native: "English" },
          { id: "ja", native: "日本語" },
          { id: "ko", native: "한국어" },
        ];

        const CLIENT_DEFAULT_SETTINGS = {
          provider: "",
          model: "",
          reasoningEffort: "",
          batchSize: 6,
          language: "auto",
          incrementalOnly: true,
          autoAnalyze: false,
          autoAnalyzeOnTurnEnd: false,
          autoAuditOnCompaction: false,
          autoAnalyzeDebounceMs: 1800,
          autoFollowActiveSession: true,
          popoutAlwaysOnTop: true,
          defaultHandoffHandshake: true,
          autoVerticalOnNarrow: true,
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
        };

        function loadLocalSettings() {
          try {
            const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
            if (raw) {
              const p = JSON.parse(raw);
              if (p && typeof p === "object") return Object.assign({}, CLIENT_DEFAULT_SETTINGS, p);
            }
          } catch { /* ignore */ }
          return Object.assign({}, CLIENT_DEFAULT_SETTINGS);
        }

        function persistLocalSettings(st) {
          try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(st));
          } catch { /* ignore */ }
        }

        let pluginSettings = loadLocalSettings();
        const settingsListeners = new Set();
        function setPluginSettings(patch) {
          const next = Object.assign({}, pluginSettings, patch || {});
          pluginSettings = next;
          persistLocalSettings(next);
          for (const fn of settingsListeners) {
            try { fn(next); } catch { /* ignore */ }
          }
          return next;
        }
        function usePluginSettings() {
          const [st, setSt] = useState(pluginSettings);
          useEffect(() => {
            settingsListeners.add(setSt);
            setSt(pluginSettings);
            return () => settingsListeners.delete(setSt);
          }, []);
          return st;
        }

        function detectHostLocaleTag() {
          try {
            const loc = hostLocale || (hostCtx && typeof hostCtx.get === "function" ? hostCtx.get("locale") : null);
            if (typeof loc === "string" && loc.trim()) return loc.trim();
            if (loc && typeof loc === "object") {
              const snap = typeof loc.getSnapshot === "function" ? loc.getSnapshot() : null;
              const cand = snap?.locale || snap?.lang || snap?.current || loc.current || loc.locale || loc.lang || "";
              if (typeof cand === "string" && cand.trim()) return cand.trim();
            }
          } catch { /* ignore */ }
          try {
            if (typeof document !== "undefined") {
              const dl = String(document.documentElement?.lang || document.body?.lang || "").trim();
              if (dl) return dl;
            }
          } catch { /* ignore */ }
          try {
            if (typeof navigator !== "undefined") {
              const nl = (Array.isArray(navigator.languages) && navigator.languages[0]) || navigator.language || "";
              if (nl) return String(nl).trim();
            }
          } catch { /* ignore */ }
          return "";
        }

        function normalizeLocaleTag(tag) {
          const s = String(tag || "").trim().toLowerCase();
          if (!s) return "zh-CN";
          if (/^zh[-_](tw|hk|mo|hant)/.test(s)) return "zh-TW";
          if (s.startsWith("zh")) return "zh-CN";
          if (s.startsWith("ja")) return "ja";
          if (s.startsWith("ko")) return "ko";
          return "en";
        }

        function resolveEffectiveLocale(pref, hostTagOverride) {
          const p = String(pref || pluginSettings.language || "auto");
          if (p !== "auto" && I18N_PACKS[p]) return p;
          const raw = hostTagOverride !== undefined ? hostTagOverride : detectHostLocaleTag();
          return normalizeLocaleTag(raw);
        }

        const I18N_PACKS = {
          "zh-CN": {
            "brand": "原意进程树",
            "tab.label": "原意树",
            "pill.label": "🌳 原意树",
            "pill.turns": "{n}轮",
            "pill.compactions": " · {n}压缩",
            "trigger.label": "🌳 树",
            "btn.backCurrent": "回当前会话",
            "btn.extract": "提炼摘要 ({n}未析)",
            "btn.extractInc": "增量提炼",
            "btn.extractAllDone": "摘要已全析",
            "btn.reextractAll": "↻ 重炼全部摘要 ({n})",
            "btn.stop": "停止 ({done}/{total})",
            "btn.audit": "审计压缩 ({n})",
            "btn.auditPending": "审计未审压缩 ({n})",
            "btn.auditAllDone": "压缩已全审 ({n})",
            "btn.reauditAll": "↻ 重审全部压缩 ({n})",
            "btn.reauditAllShort": "↻ 重审全部压缩",
            "btn.auditRest": "审计其余 {n} 个未审压缩",
            "toast.turnsDone": "全部轮次摘要均已提炼，未重复消耗 Token；如需重炼可在「⚙️ 设置 → 自动化策略」使用「重炼全部摘要」",
            "toast.compactionsDone": "全部压缩点均已审计完成，未重复消耗 Token；如需全量重审请使用「重审全部压缩」",
            "toast.allDone": "全部轮次与压缩点均已完成分析，可打开「📊 报告」查看总览",
            "toast.openReport": "打开报告",
            "toast.openAuditTab": "查看压缩审查",
            "btn.report": "📊 报告",
            "btn.handoff": "📦 交接",
            "btn.errors": "⚠ 报错 ({n})",
            "btn.autoExtract": "自动提炼",
            "btn.refresh": "刷新",
            "btn.refreshing": "刷新中…",
            "btn.settings": "⚙️ 设置",
            "btn.graph": "树状图",
            "btn.list": "清单",
            "btn.horizontal": "⇄ 横向",
            "btn.vertical": "⇅ 竖向",
            "btn.popout": "↗ 跨屏浮窗",
            "btn.fullscreen": "⛶ 全屏",
            "btn.exitFullscreen": "✕ 退出全屏",
            "btn.topmostOn": "📌 已置顶",
            "btn.topmostOff": "📌 置顶",
            "btn.opacity": "透明 {n}%",
            "btn.quarter": "1/4屏",
            "btn.half": "上半屏",
            "btn.float": "悬浮窗",
            "btn.wide": "大画布",
            "btn.pillShow": "浮标: 显",
            "btn.pillHide": "浮标: 隐",
            "btn.collapse": "收起",
            "btn.quote": "引用释放",
            "btn.origin": "起点",
            "btn.latest": "最新轮",
            "btn.glossaryQuick": "?",
            "model.auto": "提炼模型：自动优选",
            "effort.default": "推理：模型默认",
            "effort.defaultNamed": "推理：默认({name})",
            "effort.prefix": "推理：{name}",
            "session.currentPrefix": "● 当前 · ",
            "sub.mainline": "主线:",
            "sub.mainlinePlaceholder": "点击设定项目主线目标",
            "sub.turns": "共 {n} 轮",
            "sub.main": "主线 {n}",
            "sub.side": "支线 {n}",
            "sub.compact": "压缩 {n}",
            "sub.pins": "📌 锚点 {n}",
            "sub.truncated": "上限截断 {n}",
            "sub.openIssues": "待解 {n}",
            "filter.all": "全部",
            "filter.main": "主线",
            "filter.side": "支线",
            "filter.pinned": "📌 锚点",
            "filter.open": "待解决",
            "filter.compact": "压缩点",
            "search.placeholder": "搜索(/ 聚焦)…",
            "lane.main": "MAINLINE · 项目主线",
            "lane.side": "SIDE #{n} · 支线泳道",
            "card.main": "主线 {n}%",
            "card.side": "支线·{topic}",
            "card.openCount": "⚠ {n} 待解",
            "card.tools": " · {n}工具",
            "card.llmDone": "旁路已析",
            "card.fastParse": "快速预解析",
            "compact.title": "⚡ 压缩 #{n}",
            "compact.prune": "✂ 工具裁剪",
            "compact.fidelity": "保真 {n}%",
            "compact.missingPins": "📌 {n} 锚点疑漏",
            "compact.lost": "⚠ {n} 项疑似遗漏",
            "compact.openHint": "点开看摘要原文",
            "compact.manual": "手动",
            "compact.auto": "自动",
            "settings.title": "⚙️ 原意进程树 · 设置中心",
            "settings.tab.general": "🌐 语言与基础",
            "settings.tab.layout": "🎨 布局与显示",
            "settings.tab.automation": "⚡ 自动化策略",
            "settings.tab.glossary": "📖 专有名词解释",
            "settings.savedHint": "所有设置自动持久化至本地 $DSH_HOME/data/dsh-intent-tree/settings.json",
            "settings.reset": "↺ 恢复默认",
            "settings.done": "完成",
            "settings.resetOk": "已恢复全部默认设置",
            "settings.sec.language": "界面语言（即时生效）",
            "settings.sec.languageDesc": "支持跟随系统/DSH 语言自动切换，或手动指定简体中文、繁體中文、English、日本語、한국어。",
            "settings.lang.resolved": "当前系统自动识别为：{lang}",
            "settings.sec.model": "独立旁路提炼模型（与主对话 100% 隔离）",
            "settings.sec.modelDesc": "仅用于本插件后台提炼摘要与压缩保真审计，绝不改动 DSH 主对话或系统原生子代理配置。",
            "settings.lbl.model": "提炼模型",
            "settings.lbl.effort": "推理强度",
            "settings.lbl.batch": "单批提炼轮数",
            "settings.lbl.batchHint": "每批 {n} 轮（较大更快，较小更稳）",
            "settings.sec.defaults": "默认界面形态与参数",
            "settings.lbl.viewMode": "默认视图",
            "settings.lbl.direction": "默认进程树方向",
            "settings.dir.auto": "自动（窄屏竖向 / 宽屏横向）",
            "settings.dir.horizontal": "横向（左 → 右）",
            "settings.dir.vertical": "竖向（上 → 下，适合手机/平板）",
            "settings.lbl.overlayMode": "默认悬浮窗形态",
            "settings.lbl.opacity": "悬浮窗默认透明度",
            "settings.sec.visEntry": "入口与工具栏显示",
            "settings.sec.visCanvas": "画布、子栏与节点卡片显示",
            "settings.opt.showFloatingPill": "显示屏幕悬浮胶囊",
            "settings.opt.showFloatingPill.desc": "收起悬浮窗后在屏幕角落显示可拖动「🌳 原意树」胶囊（关闭后仍可由输入框「🌳 树」或快捷键呼出）",
            "settings.opt.showInputTrigger": "显示输入框右侧「🌳 树」入口",
            "settings.opt.showInputTrigger.desc": "在 DSH 聊天输入框右侧工具栏展示快捷开关按钮",
            "settings.opt.compactToolbar": "顶栏精简模式",
            "settings.opt.compactToolbar.desc": "隐藏顶栏中的次要按钮（如跨屏浮窗/尺寸快捷按钮），保持工具栏清爽不换行",
            "settings.opt.showReauditAllBtn": "顶栏显示独立「↻ 重审全部压缩」按钮",
            "settings.opt.showReauditAllBtn.desc": "开启后在顶栏直接提供单独的「重审全部压缩」入口（平时也可在「⚙️ 设置」或「📊 报告 → 压缩审查」一键触发）",
            "settings.opt.showSubbar": "显示主线目标与统计子栏",
            "settings.opt.showSubbar.desc": "展示锁定主线目标、轮次统计、过滤按钮与搜索框",
            "settings.opt.showSegmentedProgress": "显示官方同款分段进度条与耗时",
            "settings.opt.showSegmentedProgress.desc": "在子栏显示按任务状态分色的进度条与首末轮累计耗时",
            "settings.opt.showSessionModeBadge": "显示 DSH 会话模式徽标",
            "settings.opt.showSessionModeBadge.desc": "在子栏展示当前 DSH 0.4.1 会话模式（智能体 / 聊天 / 传统 / 极简）",
            "settings.opt.showCompactionNodes": "在画布与清单中显示 ⚡ 压缩关卡",
            "settings.opt.showCompactionNodes.desc": "把每次上下文压缩以橙色关卡卡片嵌在主线上，便于一键审计遗漏原意",
            "settings.opt.showPruneMarkers": "显示上下文工具裁剪（Prune）标记",
            "settings.opt.showPruneMarkers.desc": "展示 DSH 自动裁剪旧工具结果的轻量标记节点（默认关闭以保持简洁）",
            "settings.opt.showSideBranches": "显示支线泳道",
            "settings.opt.showSideBranches.desc": "关闭后画布仅聚焦展示核心主线，快速排除环境排查、查资料等支线干扰",
            "settings.opt.showCardQuickRecall": "卡片直接显示「引用释放」按钮",
            "settings.opt.showCardQuickRecall.desc": "在每个节点卡片右下角展示一键 Quote 释放按钮（关闭后仍可在详情抽屉释放）",
            "settings.opt.showNodeMeta": "卡片底部显示元信息（Token / 工具数 / 待解）",
            "settings.opt.showNodeMeta.desc": "在卡片底栏展示未决问题计数、Token 消耗与工具调用次数",
            "settings.opt.showTermTooltips": "界面悬停显示专有名词通俗解释",
            "settings.opt.showTermTooltips.desc": "鼠标停留在「原意锚点」「压缩审计」「交接包」等按钮上时展示通俗说明",
            "settings.sec.autoLlm": "旁路模型增量与自动分析（按所选旁路模型消耗 Token）",
            "settings.sec.manualFull": "手动全量重跑（单独选项 · 会覆盖已分析结果）",
            "settings.sec.manualFullDesc": "日常点击顶栏按钮默认仅处理新增/未审计项；仅当你更换了更强旁路模型或调整了原意锚点需要彻底重算时，再使用下方全量重跑按钮。",
            "settings.sec.autoUx": "界面与窗口自动化（0 Token 本地逻辑）",
            "settings.opt.incrementalOnly": "仅处理未提炼轮次与未审计压缩（防重复烧 Token）",
            "settings.opt.incrementalOnly.desc": "默认开启：顶栏「提炼摘要」「审计压缩」及自动触发仅处理尚未分析过的项，自动跳过已完成项；关闭后顶栏按钮将每次全量重跑",
            "settings.opt.autoAnalyzeOnTurnEnd": "每轮对话结束后自动提炼摘要",
            "settings.opt.autoAnalyzeOnTurnEnd.desc": "主会话每完成一轮，后台自动用旁路模型补齐该轮结构化概括（默认关闭以节省 Token）",
            "settings.opt.autoAuditOnCompaction": "每次上下文压缩完成后自动审计保真度",
            "settings.opt.autoAuditOnCompaction.desc": "可单独开启：平时不烧 Token，仅在发生压缩时自动核查有没有吃掉你的原意",
            "settings.lbl.debounce": "自动分析防抖延迟",
            "settings.opt.autoFollowActiveSession": "自动跟随 DSH 当前切换的活跃会话",
            "settings.opt.autoFollowActiveSession.desc": "在左侧栏切换会话时，进程树与跨屏浮窗自动切到新会话",
            "settings.opt.popoutAlwaysOnTop": "跨屏浮窗弹出时默认始终置顶（Windows）",
            "settings.opt.popoutAlwaysOnTop.desc": "拉起独立跨屏浮窗后自动调用系统置顶，方便边操作其他软件边对照进度",
            "settings.opt.defaultHandoffHandshake": "交接包默认开启「回读握手协议」",
            "settings.opt.defaultHandoffHandshake.desc": "要求新会话 AI 先复述目标 G-01 与硬约束 C-xx 并声明 READY 再动手",
            "settings.opt.autoVerticalOnNarrow": "窄屏（<768px）自动切换为竖向进程树",
            "settings.opt.autoVerticalOnNarrow.desc": "手机、平板或窄窗口打开时自动切换竖向流布局，方便单指上下滑动",
            "glossary.searchPlaceholder": "搜索专有名词，例如：锚点、旁路、压缩、握手、SSE…",
            "glossary.all": "全部词条",
            "glossary.cat.core": "核心概念",
            "glossary.cat.guard": "防遗忘与审计",
            "glossary.cat.model": "模型与成本",
            "glossary.cat.handoff": "跨会话与协同",
            "glossary.cat.ui": "窗口与交互",
            "glossary.empty": "未找到匹配的专有名词，换个关键词试试。",
          },
          "zh-TW": {
            "brand": "原意進程樹",
            "tab.label": "原意樹",
            "pill.label": "🌳 原意樹",
            "pill.turns": "{n}輪",
            "pill.compactions": " · {n}壓縮",
            "trigger.label": "🌳 樹",
            "btn.backCurrent": "回目前會話",
            "btn.extract": "提煉摘要 ({n}未析)",
            "btn.extractInc": "增量提煉",
            "btn.extractAllDone": "摘要已全析",
            "btn.reextractAll": "↻ 重煉全部摘要 ({n})",
            "btn.stop": "停止 ({done}/{total})",
            "btn.audit": "審計壓縮 ({n})",
            "btn.auditPending": "審計未審壓縮 ({n})",
            "btn.auditAllDone": "壓縮已全審 ({n})",
            "btn.reauditAll": "↻ 重審全部壓縮 ({n})",
            "btn.reauditAllShort": "↻ 重審全部壓縮",
            "btn.auditRest": "審計其餘 {n} 個未審壓縮",
            "toast.turnsDone": "全部輪次摘要均已提煉，未重複消耗 Token；如需重煉請至「⚙️ 設定 → 自動化策略」使用「重煉全部摘要」",
            "toast.compactionsDone": "全部壓縮點均已審計完成，未重複消耗 Token；如需全量重審請使用「重審全部壓縮」",
            "toast.allDone": "全部輪次與壓縮點均已完成分析，可開啟「📊 報告」檢視總覽",
            "toast.openReport": "開啟報告",
            "toast.openAuditTab": "檢視壓縮審查",
            "btn.report": "📊 報告",
            "btn.handoff": "📦 交接",
            "btn.errors": "⚠ 報錯 ({n})",
            "btn.autoExtract": "自動提煉",
            "btn.refresh": "重新整理",
            "btn.refreshing": "整理中…",
            "btn.settings": "⚙️ 設定",
            "btn.graph": "樹狀圖",
            "btn.list": "清單",
            "btn.horizontal": "⇄ 橫向",
            "btn.vertical": "⇅ 豎向",
            "btn.popout": "↗ 跨屏浮窗",
            "btn.fullscreen": "⛶ 全螢幕",
            "btn.exitFullscreen": "✕ 退出全螢幕",
            "btn.topmostOn": "📌 已置頂",
            "btn.topmostOff": "📌 置頂",
            "btn.opacity": "透明 {n}%",
            "btn.quarter": "1/4屏",
            "btn.half": "上半屏",
            "btn.float": "懸浮窗",
            "btn.wide": "大畫布",
            "btn.pillShow": "浮標: 顯",
            "btn.pillHide": "浮標: 隱",
            "btn.collapse": "收起",
            "btn.quote": "引用釋放",
            "btn.origin": "起點",
            "btn.latest": "最新輪",
            "btn.glossaryQuick": "?",
            "model.auto": "提煉模型：自動優選",
            "effort.default": "推理：模型預設",
            "effort.defaultNamed": "推理：預設({name})",
            "effort.prefix": "推理：{name}",
            "session.currentPrefix": "● 目前 · ",
            "sub.mainline": "主線:",
            "sub.mainlinePlaceholder": "點擊設定專案主線目標",
            "sub.turns": "共 {n} 輪",
            "sub.main": "主線 {n}",
            "sub.side": "支線 {n}",
            "sub.compact": "壓縮 {n}",
            "sub.pins": "📌 錨點 {n}",
            "sub.truncated": "上限截斷 {n}",
            "sub.openIssues": "待解 {n}",
            "filter.all": "全部",
            "filter.main": "主線",
            "filter.side": "支線",
            "filter.pinned": "📌 錨點",
            "filter.open": "待解決",
            "filter.compact": "壓縮點",
            "search.placeholder": "搜尋(/ 聚焦)…",
            "lane.main": "MAINLINE · 專案主線",
            "lane.side": "SIDE #{n} · 支線泳道",
            "card.main": "主線 {n}%",
            "card.side": "支線·{topic}",
            "card.openCount": "⚠ {n} 待解",
            "card.tools": " · {n}工具",
            "card.llmDone": "旁路已析",
            "card.fastParse": "快速預解析",
            "compact.title": "⚡ 壓縮 #{n}",
            "compact.prune": "✂ 工具裁剪",
            "compact.fidelity": "保真 {n}%",
            "compact.missingPins": "📌 {n} 錨點疑漏",
            "compact.lost": "⚠ {n} 項疑似遺漏",
            "compact.openHint": "點開看摘要原文",
            "compact.manual": "手動",
            "compact.auto": "自動",
            "settings.title": "⚙️ 原意進程樹 · 設定中心",
            "settings.tab.general": "🌐 語言與基礎",
            "settings.tab.layout": "🎨 佈局與顯示",
            "settings.tab.automation": "⚡ 自動化策略",
            "settings.tab.glossary": "📖 專有名詞解釋",
            "settings.savedHint": "所有設定自動保存至本機 $DSH_HOME/data/dsh-intent-tree/settings.json",
            "settings.reset": "↺ 恢復預設",
            "settings.done": "完成",
            "settings.resetOk": "已恢復全部預設設定",
            "settings.sec.language": "介面語言（即時生效）",
            "settings.sec.languageDesc": "支援跟隨系統/DSH 語言自動切換，或手動指定簡體中文、繁體中文、English、日本語、한국어。",
            "settings.lang.resolved": "目前系統自動辨識為：{lang}",
            "settings.sec.model": "獨立旁路提煉模型（與主對話 100% 隔離）",
            "settings.sec.modelDesc": "僅用於本插件後台提煉摘要與壓縮保真審計，絕不改動 DSH 主對話或系統原生子代理設定。",
            "settings.lbl.model": "提煉模型",
            "settings.lbl.effort": "推理強度",
            "settings.lbl.batch": "單批提煉輪數",
            "settings.lbl.batchHint": "每批 {n} 輪（較大較快，較小較穩）",
            "settings.sec.defaults": "預設介面形態與參數",
            "settings.lbl.viewMode": "預設檢視",
            "settings.lbl.direction": "預設進程樹方向",
            "settings.dir.auto": "自動（窄屏豎向 / 寬屏橫向）",
            "settings.dir.horizontal": "橫向（左 → 右）",
            "settings.dir.vertical": "豎向（上 → 下，適合手機/平板）",
            "settings.lbl.overlayMode": "預設懸浮窗形態",
            "settings.lbl.opacity": "懸浮窗預設透明度",
            "settings.sec.visEntry": "入口與工具列顯示",
            "settings.sec.visCanvas": "畫布、子欄與節點卡片顯示",
            "settings.opt.showFloatingPill": "顯示螢幕懸浮膠囊",
            "settings.opt.showFloatingPill.desc": "收起懸浮窗後在螢幕角落顯示可拖曳「🌳 原意樹」膠囊",
            "settings.opt.showInputTrigger": "顯示輸入框右側「🌳 樹」入口",
            "settings.opt.showInputTrigger.desc": "在 DSH 聊天輸入框右側工具列展示快捷開關按鈕",
            "settings.opt.compactToolbar": "頂欄精簡模式",
            "settings.opt.compactToolbar.desc": "隱藏頂欄次要按鈕，保持工具列清爽",
            "settings.opt.showReauditAllBtn": "頂欄顯示獨立「↻ 重審全部壓縮」按鈕",
            "settings.opt.showReauditAllBtn.desc": "開啟後在頂欄直接顯示單獨的「重審全部壓縮」按鈕（平時亦可在「⚙️ 設定」或「📊 報告 → 壓縮審查」觸發）",
            "settings.opt.showSubbar": "顯示主線目標與統計子欄",
            "settings.opt.showSubbar.desc": "展示鎖定主線目標、輪次統計、過濾按鈕與搜尋框",
            "settings.opt.showSegmentedProgress": "顯示官方同款分段進度條與耗時",
            "settings.opt.showSegmentedProgress.desc": "在子欄顯示按任務狀態分色的進度條與累計耗時",
            "settings.opt.showSessionModeBadge": "顯示 DSH 會話模式徽標",
            "settings.opt.showSessionModeBadge.desc": "在子欄展示目前 DSH 會話模式（智能體 / 聊天 / 傳統）",
            "settings.opt.showCompactionNodes": "在畫布與清單顯示 ⚡ 壓縮關卡",
            "settings.opt.showCompactionNodes.desc": "把每次上下文壓縮嵌在主線上，便於一鍵審計遺漏原意",
            "settings.opt.showPruneMarkers": "顯示上下文工具裁剪（Prune）標記",
            "settings.opt.showPruneMarkers.desc": "展示 DSH 自動裁剪舊工具結果的標記節點",
            "settings.opt.showSideBranches": "顯示支線泳道",
            "settings.opt.showSideBranches.desc": "關閉後畫布僅聚焦核心主線，排除環境排查與查資料干擾",
            "settings.opt.showCardQuickRecall": "卡片直接顯示「引用釋放」按鈕",
            "settings.opt.showCardQuickRecall.desc": "在每個節點卡片右下角展示一鍵 Quote 釋放按鈕",
            "settings.opt.showNodeMeta": "卡片底部顯示元資訊（Token / 工具數 / 待解）",
            "settings.opt.showNodeMeta.desc": "在卡片底欄展示未決問題計數、Token 消耗與工具呼叫次數",
            "settings.opt.showTermTooltips": "介面懸停顯示專有名詞通俗解釋",
            "settings.opt.showTermTooltips.desc": "滑鼠停留在專有名詞按鈕上時展示通俗說明",
            "settings.sec.autoLlm": "旁路模型增量與自動分析（按所選旁路模型消耗 Token）",
            "settings.sec.manualFull": "手動全量重跑（單獨選項 · 會覆蓋已分析結果）",
            "settings.sec.manualFullDesc": "日常點擊頂欄按鈕預設僅處理新增／未審計項目；僅於更換更強模型或調整原意錨點需重算時使用下方全量重跑。",
            "settings.sec.autoUx": "介面與視窗自動化（0 Token 本機邏輯）",
            "settings.opt.incrementalOnly": "僅處理未提煉輪次與未審計壓縮（防重複耗 Token）",
            "settings.opt.incrementalOnly.desc": "預設開啟：頂欄「提煉摘要」「審計壓縮」與自動觸發僅處理尚未分析的項目；關閉後頂欄按鈕將每次全量重跑",
            "settings.opt.autoAnalyzeOnTurnEnd": "每輪對話結束後自動提煉摘要",
            "settings.opt.autoAnalyzeOnTurnEnd.desc": "主會話每完成一輪，後台自動以旁路模型補齊結構化概括",
            "settings.opt.autoAuditOnCompaction": "每次上下文壓縮完成後自動審計保真度",
            "settings.opt.autoAuditOnCompaction.desc": "可單獨開啟：平時不耗 Token，僅在發生壓縮時自動核查遺漏原意",
            "settings.lbl.debounce": "自動分析防抖延遲",
            "settings.opt.autoFollowActiveSession": "自動跟隨 DSH 目前切換的活躍會話",
            "settings.opt.autoFollowActiveSession.desc": "在左側欄切換會話時，進程樹與跨屏浮窗自動跟隨",
            "settings.opt.popoutAlwaysOnTop": "跨屏浮窗彈出時預設始終置頂（Windows）",
            "settings.opt.popoutAlwaysOnTop.desc": "拉起獨立跨屏浮窗後自動系統置頂",
            "settings.opt.defaultHandoffHandshake": "交接包預設開啟「回讀握手協議」",
            "settings.opt.defaultHandoffHandshake.desc": "要求新會話 AI 先複述目標 G-01 與硬約束 C-xx 並聲明 READY",
            "settings.opt.autoVerticalOnNarrow": "窄屏（<768px）自動切換為豎向進程樹",
            "settings.opt.autoVerticalOnNarrow.desc": "手機、平板或窄視窗開啟時自動切換豎向流佈局",
            "glossary.searchPlaceholder": "搜尋專有名詞，例如：錨點、旁路、壓縮、握手…",
            "glossary.all": "全部詞條",
            "glossary.cat.core": "核心概念",
            "glossary.cat.guard": "防遺忘與審計",
            "glossary.cat.model": "模型與成本",
            "glossary.cat.handoff": "跨會話與協同",
            "glossary.cat.ui": "視窗與互動",
            "glossary.empty": "找不到相符的專有名詞，請換個關鍵字試試。",
          },
          "en": {
            "brand": "Intent Tree",
            "tab.label": "Intent Tree",
            "pill.label": "🌳 Intent Tree",
            "pill.turns": "{n}T",
            "pill.compactions": " · {n}C",
            "trigger.label": "🌳 Tree",
            "btn.backCurrent": "Active Chat",
            "btn.extract": "Summarize ({n} left)",
            "btn.extractInc": "Sync Diff",
            "btn.extractAllDone": "All Summarized",
            "btn.reextractAll": "↻ Re-summarize All ({n})",
            "btn.stop": "Stop ({done}/{total})",
            "btn.audit": "Audit ({n})",
            "btn.auditPending": "Audit New ({n})",
            "btn.auditAllDone": "All Audited ({n})",
            "btn.reauditAll": "↻ Re-audit All ({n})",
            "btn.reauditAllShort": "↻ Re-audit All",
            "btn.auditRest": "Audit {n} Unaudited",
            "toast.turnsDone": "All turns are already summarized (0 tokens spent). Use 'Re-summarize All' in Settings to overwrite.",
            "toast.compactionsDone": "All compactions are already audited (0 tokens spent). Use 'Re-audit All' to force a full re-audit.",
            "toast.allDone": "All turns and compactions are already analyzed. Open Report for the overview.",
            "toast.openReport": "Open Report",
            "toast.openAuditTab": "Open Audit Tab",
            "btn.report": "📊 Report",
            "btn.handoff": "📦 Handoff",
            "btn.errors": "⚠ Errors ({n})",
            "btn.autoExtract": "Auto",
            "btn.refresh": "Refresh",
            "btn.refreshing": "Loading…",
            "btn.settings": "⚙️ Settings",
            "btn.graph": "Tree",
            "btn.list": "List",
            "btn.horizontal": "⇄ Horiz",
            "btn.vertical": "⇅ Vert",
            "btn.popout": "↗ Pop-Out",
            "btn.fullscreen": "⛶ Full",
            "btn.exitFullscreen": "✕ Exit Full",
            "btn.topmostOn": "📌 Pinned",
            "btn.topmostOff": "📌 Pin Top",
            "btn.opacity": "Alpha {n}%",
            "btn.quarter": "1/4",
            "btn.half": "Half",
            "btn.float": "Float",
            "btn.wide": "Wide",
            "btn.pillShow": "Pill: On",
            "btn.pillHide": "Pill: Off",
            "btn.collapse": "Hide",
            "btn.quote": "Quote",
            "btn.origin": "Start",
            "btn.latest": "Latest",
            "btn.glossaryQuick": "?",
            "model.auto": "Sidecar: Auto",
            "effort.default": "Effort: Default",
            "effort.defaultNamed": "Effort: Default ({name})",
            "effort.prefix": "Effort: {name}",
            "session.currentPrefix": "● Live · ",
            "sub.mainline": "Mainline:",
            "sub.mainlinePlaceholder": "Click to set & lock project mainline goal",
            "sub.turns": "{n} turns",
            "sub.main": "Main {n}",
            "sub.side": "Side {n}",
            "sub.compact": "Comp {n}",
            "sub.pins": "📌 Pins {n}",
            "sub.truncated": "Cap Hit {n}",
            "sub.openIssues": "Open {n}",
            "filter.all": "All",
            "filter.main": "Main",
            "filter.side": "Side",
            "filter.pinned": "📌 Pinned",
            "filter.open": "Open",
            "filter.compact": "Compaction",
            "search.placeholder": "Search (/ focus)…",
            "lane.main": "MAINLINE · Core Thread",
            "lane.side": "SIDE #{n} · Branch Lane",
            "card.main": "Main {n}%",
            "card.side": "Side·{topic}",
            "card.openCount": "⚠ {n} open",
            "card.tools": " · {n} tools",
            "card.llmDone": "LLM Summary",
            "card.fastParse": "Fast Local",
            "compact.title": "⚡ Compact #{n}",
            "compact.prune": "✂ Prune",
            "compact.fidelity": "Fidelity {n}%",
            "compact.missingPins": "📌 {n} pin(s) missed",
            "compact.lost": "⚠ {n} likely missed",
            "compact.openHint": "Click to inspect summary",
            "compact.manual": "Manual",
            "compact.auto": "Auto",
            "settings.title": "⚙️ Intent Tree · Settings",
            "settings.tab.general": "🌐 Language & General",
            "settings.tab.layout": "🎨 Layout & Visibility",
            "settings.tab.automation": "⚡ Automation",
            "settings.tab.glossary": "📖 Glossary & Terms",
            "settings.savedHint": "Saved atomically to $DSH_HOME/data/dsh-intent-tree/settings.json",
            "settings.reset": "↺ Reset Defaults",
            "settings.done": "Done",
            "settings.resetOk": "All settings restored to defaults",
            "settings.sec.language": "Interface Language (Instant)",
            "settings.sec.languageDesc": "Follow your OS / DeepSeek Harness language automatically, or switch manually between Simplified/Traditional Chinese, English, Japanese, and Korean.",
            "settings.lang.resolved": "Auto-detected system language: {lang}",
            "settings.sec.model": "Isolated Sidecar Model (100% Independent)",
            "settings.sec.modelDesc": "Used exclusively for background summaries & compaction audits. Never alters your main chat or built-in subagent model settings.",
            "settings.lbl.model": "Sidecar Model",
            "settings.lbl.effort": "Reasoning Effort",
            "settings.lbl.batch": "Turns per Batch",
            "settings.lbl.batchHint": "{n} turns/batch (larger = faster, smaller = safer)",
            "settings.sec.defaults": "Default Layout & Appearance",
            "settings.lbl.viewMode": "Default View",
            "settings.lbl.direction": "Default Tree Orientation",
            "settings.dir.auto": "Auto (Vertical on narrow / Horizontal on wide)",
            "settings.dir.horizontal": "Horizontal (Left → Right)",
            "settings.dir.vertical": "Vertical (Top → Bottom, mobile-friendly)",
            "settings.lbl.overlayMode": "Default Overlay Preset",
            "settings.lbl.opacity": "Default Overlay Opacity",
            "settings.sec.visEntry": "Entry Points & Toolbar",
            "settings.sec.visCanvas": "Canvas, Subbar & Node Cards",
            "settings.opt.showFloatingPill": "Show Floating Pill on Screen",
            "settings.opt.showFloatingPill.desc": "Display the draggable '🌳 Intent Tree' pill when collapsed (you can always reopen via composer button or shortcut)",
            "settings.opt.showInputTrigger": "Show Composer '🌳 Tree' Trigger",
            "settings.opt.showInputTrigger.desc": "Show the compact toggle button on the right side of the DSH chat input bar",
            "settings.opt.compactToolbar": "Compact Toolbar Mode",
            "settings.opt.compactToolbar.desc": "Hide secondary top-bar controls (pop-out / preset sizes) for a cleaner bar",
            "settings.opt.showReauditAllBtn": "Show Standalone '↻ Re-audit All' Button in Top Bar",
            "settings.opt.showReauditAllBtn.desc": "Display a dedicated full compaction re-audit button on the top bar (also available in Settings & Report → Compactions)",
            "settings.opt.showSubbar": "Show Mainline Goal & Stats Subbar",
            "settings.opt.showSubbar.desc": "Display the locked mainline goal, counters, filter buttons, and search input",
            "settings.opt.showSegmentedProgress": "Show Segmented Progress Bar & Duration",
            "settings.opt.showSegmentedProgress.desc": "Display the color-coded status progress bar and elapsed session duration in the subbar",
            "settings.opt.showSessionModeBadge": "Show DSH Session Mode Badge",
            "settings.opt.showSessionModeBadge.desc": "Display the active DSH 0.4.1 mode (Agent / Chat / Legacy / Minimal) in the subbar",
            "settings.opt.showCompactionNodes": "Show ⚡ Compaction Gates on Graph & List",
            "settings.opt.showCompactionNodes.desc": "Embed amber compaction gates along the timeline spine for one-click fidelity auditing",
            "settings.opt.showPruneMarkers": "Show Tool-Prune Markers",
            "settings.opt.showPruneMarkers.desc": "Display lightweight nodes for DSH tool-output pruning events",
            "settings.opt.showSideBranches": "Show Side-Branch Lanes",
            "settings.opt.showSideBranches.desc": "Turn off to focus strictly on core mainline progress without tangential branches",
            "settings.opt.showCardQuickRecall": "Show Quick 'Quote' Button on Cards",
            "settings.opt.showCardQuickRecall.desc": "Display the one-click Quote release button directly in each card's bottom-right corner",
            "settings.opt.showNodeMeta": "Show Card Footer Metadata (Tokens / Tools / Open)",
            "settings.opt.showNodeMeta.desc": "Show open issue count, token usage, and tool count at the bottom of each card",
            "settings.opt.showTermTooltips": "Show Plain-Language Tooltips on Specialized Terms",
            "settings.opt.showTermTooltips.desc": "Show helpful explanations when hovering over terms like Anchors, Compaction Audit, or Handoff",
            "settings.sec.autoLlm": "Incremental Scope & Sidecar Automation (Consumes Tokens)",
            "settings.sec.manualFull": "Manual Full Re-run (Standalone Actions · Overwrites Existing)",
            "settings.sec.manualFullDesc": "Top-bar buttons skip already-analyzed items by default. Use these standalone actions only when switching to a stronger model or re-checking updated anchors.",
            "settings.sec.autoUx": "Window & UX Automation (0-Token Local Logic)",
            "settings.opt.incrementalOnly": "Incremental Only — Process Unanalyzed Turns & Unaudited Compactions",
            "settings.opt.incrementalOnly.desc": "On by default: top-bar Summarize, Audit, and auto-triggers skip already-completed items to save tokens. Turn off to re-run everything each click.",
            "settings.opt.autoAnalyzeOnTurnEnd": "Auto-Summarize After Each Turn Ends",
            "settings.opt.autoAnalyzeOnTurnEnd.desc": "Automatically refine each newly completed turn in the background via the sidecar model",
            "settings.opt.autoAuditOnCompaction": "Auto-Audit Compaction Fidelity After Compaction",
            "settings.opt.autoAuditOnCompaction.desc": "Can be enabled independently so tokens are only spent when context compaction happens",
            "settings.lbl.debounce": "Auto-Trigger Debounce Delay",
            "settings.opt.autoFollowActiveSession": "Auto-Follow Active DSH Session Switches",
            "settings.opt.autoFollowActiveSession.desc": "Automatically switch the tree & pop-out window when you change chats in the sidebar",
            "settings.opt.popoutAlwaysOnTop": "Pin Pop-Out Always-On-Top by Default (Windows)",
            "settings.opt.popoutAlwaysOnTop.desc": "Keep the standalone OS floating window above other apps automatically",
            "settings.opt.defaultHandoffHandshake": "Enable Read-Back Handshake in Handoff Pack by Default",
            "settings.opt.defaultHandoffHandshake.desc": "Require the receiving AI to confirm goal G-01 & anchors C-xx with READY before acting",
            "settings.opt.autoVerticalOnNarrow": "Auto-Switch to Vertical Layout on Narrow Screens (<768px)",
            "settings.opt.autoVerticalOnNarrow.desc": "Switch to top-down vertical flow automatically on phones, tablets, and narrow panes",
            "glossary.searchPlaceholder": "Search terms, e.g. Anchor, Sidecar, Compaction, Handshake, SSE…",
            "glossary.all": "All Terms",
            "glossary.cat.core": "Core Concepts",
            "glossary.cat.guard": "Guardrails & Audit",
            "glossary.cat.model": "Models & Cost",
            "glossary.cat.handoff": "Handoff & Sync",
            "glossary.cat.ui": "Windows & UI",
            "glossary.empty": "No matching terms found. Try another keyword.",
          },
          "ja": {
            "brand": "意図プロセスツリー",
            "tab.label": "意図ツリー",
            "pill.label": "🌳 意図ツリー",
            "pill.turns": "{n}ターン",
            "pill.compactions": " · {n}圧縮",
            "trigger.label": "🌳 ツリー",
            "btn.backCurrent": "現在の会話へ",
            "btn.extract": "要約抽出 ({n}未処理)",
            "btn.extractInc": "差分抽出",
            "btn.extractAllDone": "全要約済",
            "btn.reextractAll": "↻ 全ターン再要約 ({n})",
            "btn.stop": "停止 ({done}/{total})",
            "btn.audit": "圧縮監査 ({n})",
            "btn.auditPending": "未監査を監査 ({n})",
            "btn.auditAllDone": "全監査済 ({n})",
            "btn.reauditAll": "↻ 全圧縮を再監査 ({n})",
            "btn.reauditAllShort": "↻ 全圧縮再監査",
            "btn.auditRest": "残り {n} 件の未監査を監査",
            "toast.turnsDone": "全ターンの要約は完了済です（トークン未消費）。再実行は設定の「全ターン再要約」から行えます。",
            "toast.compactionsDone": "全圧縮点の監査は完了済です（トークン未消費）。全件やり直す場合は「全圧縮を再監査」を使用してください。",
            "toast.allDone": "全ターン・圧縮点の分析が完了済です。「📊 レポート」から確認できます。",
            "toast.openReport": "レポートを開く",
            "toast.openAuditTab": "圧縮監査を開く",
            "btn.report": "📊 レポート",
            "btn.handoff": "📦 引継ぎ",
            "btn.errors": "⚠ エラー ({n})",
            "btn.autoExtract": "自動抽出",
            "btn.refresh": "更新",
            "btn.refreshing": "読込中…",
            "btn.settings": "⚙️ 設定",
            "btn.graph": "ツリー",
            "btn.list": "リスト",
            "btn.horizontal": "⇄ 横向き",
            "btn.vertical": "⇅ 縦向き",
            "btn.popout": "↗ 独立ウィンドウ",
            "btn.fullscreen": "⛶ 全画面",
            "btn.exitFullscreen": "✕ 全画面終了",
            "btn.topmostOn": "📌 最前面中",
            "btn.topmostOff": "📌 最前面",
            "btn.opacity": "透過 {n}%",
            "btn.quarter": "1/4",
            "btn.half": "半分",
            "btn.float": "フロート",
            "btn.wide": "ワイド",
            "btn.pillShow": "ピル: 表示",
            "btn.pillHide": "ピル: 非表示",
            "btn.collapse": "閉じる",
            "btn.quote": "引用挿入",
            "btn.origin": "先頭",
            "btn.latest": "最新",
            "btn.glossaryQuick": "?",
            "model.auto": "サイドカー: 自動",
            "effort.default": "推論: デフォルト",
            "effort.defaultNamed": "推論: 標準({name})",
            "effort.prefix": "推論: {name}",
            "session.currentPrefix": "● 現在 · ",
            "sub.mainline": "本流目標:",
            "sub.mainlinePlaceholder": "クリックしてプロジェクト本流目標を設定・固定",
            "sub.turns": "計 {n} ターン",
            "sub.main": "本流 {n}",
            "sub.side": "支流 {n}",
            "sub.compact": "圧縮 {n}",
            "sub.pins": "📌 アンカー {n}",
            "sub.truncated": "上限到達 {n}",
            "sub.openIssues": "未解決 {n}",
            "filter.all": "すべて",
            "filter.main": "本流",
            "filter.side": "支流",
            "filter.pinned": "📌 アンカー",
            "filter.open": "未解決",
            "filter.compact": "圧縮点",
            "search.placeholder": "検索(/ でフォーカス)…",
            "lane.main": "MAINLINE · 本流",
            "lane.side": "SIDE #{n} · 支流レーン",
            "card.main": "本流 {n}%",
            "card.side": "支流·{topic}",
            "card.openCount": "⚠ {n} 未解決",
            "card.tools": " · {n}ツール",
            "card.llmDone": "AI要約済",
            "card.fastParse": "高速ローカル解析",
            "compact.title": "⚡ 圧縮 #{n}",
            "compact.prune": "✂ ツール剪定",
            "compact.fidelity": "忠実度 {n}%",
            "compact.missingPins": "📌 {n} アンカー欠落疑い",
            "compact.lost": "⚠ {n} 件の欠落疑い",
            "compact.openHint": "クリックして要約原文を確認",
            "compact.manual": "手動",
            "compact.auto": "自動",
            "settings.title": "⚙️ 意図プロセスツリー · 設定",
            "settings.tab.general": "🌐 言語と基本",
            "settings.tab.layout": "🎨 レイアウトと表示",
            "settings.tab.automation": "⚡ 自動化",
            "settings.tab.glossary": "📖 用語辞典",
            "settings.savedHint": "設定はローカル $DSH_HOME/data/dsh-intent-tree/settings.json に自動保存されます",
            "settings.reset": "↺ 初期設定に戻す",
            "settings.done": "完了",
            "settings.resetOk": "すべての設定を初期値に戻しました",
            "settings.sec.language": "表示言語（即時反映）",
            "settings.sec.languageDesc": "OS / DeepSeek Harness の言語に自動追従するか、中国語・英語・日本語・韓国語から手動選択できます。",
            "settings.lang.resolved": "自動検出されたシステム言語：{lang}",
            "settings.sec.model": "独立サイドカーモデル（メイン会話と完全分離）",
            "settings.sec.modelDesc": "本プラグインの要約・圧縮監査専用です。DSH のメイン会話や標準サブエージェント設定には一切影響しません。",
            "settings.lbl.model": "サイドカーモデル",
            "settings.lbl.effort": "推論強度",
            "settings.lbl.batch": "1バッチあたりのターン数",
            "settings.lbl.batchHint": "{n} ターン/バッチ",
            "settings.sec.defaults": "デフォルト表示・レイアウト",
            "settings.lbl.viewMode": "デフォルト表示形式",
            "settings.lbl.direction": "ツリーのデフォルト向き",
            "settings.dir.auto": "自動（狭幅は縦 / 広幅は横）",
            "settings.dir.horizontal": "横向き（左 → 右）",
            "settings.dir.vertical": "縦向き（上 → 下、モバイル向け）",
            "settings.lbl.overlayMode": "デフォルト浮動ウィンドウ形式",
            "settings.lbl.opacity": "デフォルト透明度",
            "settings.sec.visEntry": "エントリーポイントとツールバー",
            "settings.sec.visCanvas": "キャンバス・サブバー・カード表示",
            "settings.opt.showFloatingPill": "画面フローティングピルを表示",
            "settings.opt.showFloatingPill.desc": "折りたたんだ際にドラッグ可能な起動ピルを画面端に表示します",
            "settings.opt.showInputTrigger": "入力欄の「🌳 ツリー」ボタンを表示",
            "settings.opt.showInputTrigger.desc": "DSH チャット入力欄の右側にクイック起動ボタンを表示します",
            "settings.opt.compactToolbar": "コンパクトツールバー",
            "settings.opt.compactToolbar.desc": "上部バーの補助ボタンを隠してすっきり表示します",
            "settings.opt.showReauditAllBtn": "上部バーに独立「↻ 全圧縮再監査」ボタンを表示",
            "settings.opt.showReauditAllBtn.desc": "オンにすると上部バーに全件再監査ボタンを常設表示します（設定・レポート画面からも実行可能）",
            "settings.opt.showSubbar": "本流目標・統計サブバーを表示",
            "settings.opt.showSubbar.desc": "本流目標、各種カウント、フィルター、検索欄を表示します",
            "settings.opt.showSegmentedProgress": "セグメント進捗バーと経過時間を表示",
            "settings.opt.showSegmentedProgress.desc": "状態別の色分け進捗バーとセッション累計時間を表示します",
            "settings.opt.showSessionModeBadge": "DSH セッションモードバッジを表示",
            "settings.opt.showSessionModeBadge.desc": "現在の DSH モード（エージェント / チャット / レガシー等）を表示します",
            "settings.opt.showCompactionNodes": "⚡ 圧縮ゲートノードを表示",
            "settings.opt.showCompactionNodes.desc": "コンテキスト圧縮点を本流上にオレンジのカードとして表示します",
            "settings.opt.showPruneMarkers": "ツール剪定（Prune）マーカーを表示",
            "settings.opt.showPruneMarkers.desc": "古いツール出力の剪定イベントを表示します",
            "settings.opt.showSideBranches": "支流レーンを表示",
            "settings.opt.showSideBranches.desc": "オフにすると本流ノードのみに集中表示します",
            "settings.opt.showCardQuickRecall": "カードに「引用挿入」ボタンを直接表示",
            "settings.opt.showCardQuickRecall.desc": "各カード右下にワンクリック引用ボタンを表示します",
            "settings.opt.showNodeMeta": "カード下部のメタ情報（トークン・ツール・未解決）を表示",
            "settings.opt.showNodeMeta.desc": "未解決数やトークン消費量などをカード下部に表示します",
            "settings.opt.showTermTooltips": "専門用語のホバー解説を表示",
            "settings.opt.showTermTooltips.desc": "ボタンやバッジにカーソルを合わせると分かりやすい説明を表示します",
            "settings.sec.autoLlm": "差分処理とサイドカー AI 自動分析（トークン消費）",
            "settings.sec.manualFull": "手動フル再実行（独立オプション・既存結果を上書き）",
            "settings.sec.manualFullDesc": "通常は未処理分のみ実行されます。より強力なモデルへ変更した場合やアンカー更新後に全件やり直したい時のみ使用してください。",
            "settings.sec.autoUx": "画面・ウィンドウ自動化（0 トークン）",
            "settings.opt.incrementalOnly": "未要約ターンと未監査圧縮のみ処理（重複消費を防止）",
            "settings.opt.incrementalOnly.desc": "初期有効：要約・圧縮監査・自動実行で処理済項目を自動スキップします。オフにすると毎回全件を再実行します",
            "settings.opt.autoAnalyzeOnTurnEnd": "各ターン終了後に自動で要約抽出",
            "settings.opt.autoAnalyzeOnTurnEnd.desc": "新しいターンが完了するたびにバックグラウンドで構造化要約を補完します",
            "settings.opt.autoAuditOnCompaction": "圧縮完了後に自動で忠実度監査を実行",
            "settings.opt.autoAuditOnCompaction.desc": "通常ターンでは消費せず、圧縮発生時のみ要件漏れを自動チェックできます",
            "settings.lbl.debounce": "自動実行デバウンス遅延",
            "settings.opt.autoFollowActiveSession": "アクティブな DSH 会話の切り替えに自動追従",
            "settings.opt.autoFollowActiveSession.desc": "サイドバーで会話を切り替えるとツリーも自動で同期します",
            "settings.opt.popoutAlwaysOnTop": "独立ウィンドウ起動時にデフォルトで最前面表示（Windows）",
            "settings.opt.popoutAlwaysOnTop.desc": "別アプリ作業中も常に最前面に固定表示します",
            "settings.opt.defaultHandoffHandshake": "引継ぎパックで「復唱ハンドシェイク」を標準有効",
            "settings.opt.defaultHandoffHandshake.desc": "新会話の AI に目標 G-01 と制約 C-xx を復唱確認（READY）させてから着手します",
            "settings.opt.autoVerticalOnNarrow": "狭幅画面（<768px）で自動的に縦向きツリーへ切替",
            "settings.opt.autoVerticalOnNarrow.desc": "スマホやタブレット等の狭い画面で自動的に縦スクロール表示にします",
            "glossary.searchPlaceholder": "用語を検索（例：アンカー、サイドカー、圧縮、ハンドシェイク…）",
            "glossary.all": "すべて",
            "glossary.cat.core": "基本概念",
            "glossary.cat.guard": "忘却防止・監査",
            "glossary.cat.model": "モデルとコスト",
            "glossary.cat.handoff": "引継ぎ・連携",
            "glossary.cat.ui": "画面と操作",
            "glossary.empty": "一致する用語が見つかりませんでした。",
          },
          "ko": {
            "brand": "의도 프로세스 트리",
            "tab.label": "의도 트리",
            "pill.label": "🌳 의도 트리",
            "pill.turns": "{n}턴",
            "pill.compactions": " · {n}압축",
            "trigger.label": "🌳 트리",
            "btn.backCurrent": "현재 대화로",
            "btn.extract": "요약 추출 ({n}미분석)",
            "btn.extractInc": "증분 추출",
            "btn.extractAllDone": "전체 요약됨",
            "btn.reextractAll": "↻ 전체 요약 다시 추출 ({n})",
            "btn.stop": "중지 ({done}/{total})",
            "btn.audit": "압축 감사 ({n})",
            "btn.auditPending": "미감사 압축 감사 ({n})",
            "btn.auditAllDone": "압축 감사 완료 ({n})",
            "btn.reauditAll": "↻ 전체 압축 재감사 ({n})",
            "btn.reauditAllShort": "↻ 전체 압축 재감사",
            "btn.auditRest": "남은 미감사 {n}건 감사",
            "toast.turnsDone": "모든 턴 요약이 이미 완료되었습니다(토큰 미소모). 다시 추출하려면 설정에서 '전체 요약 다시 추출'을 사용하세요.",
            "toast.compactionsDone": "모든 압축 지점 감사가 이미 완료되었습니다(토큰 미소모). 전체 재감사는 '전체 압축 재감사'를 사용하세요.",
            "toast.allDone": "모든 턴과 압축 지점 분석이 완료되었습니다. 리포트에서 확인하세요.",
            "toast.openReport": "리포트 열기",
            "toast.openAuditTab": "압축 감사 보기",
            "btn.report": "📊 리포트",
            "btn.handoff": "📦 인수인계",
            "btn.errors": "⚠ 오류 ({n})",
            "btn.autoExtract": "자동 추출",
            "btn.refresh": "새로고침",
            "btn.refreshing": "불러오는 중…",
            "btn.settings": "⚙️ 설정",
            "btn.graph": "트리",
            "btn.list": "목록",
            "btn.horizontal": "⇄ 가로",
            "btn.vertical": "⇅ 세로",
            "btn.popout": "↗ 팝아웃 창",
            "btn.fullscreen": "⛶ 전체화면",
            "btn.exitFullscreen": "✕ 전체화면 종료",
            "btn.topmostOn": "📌 항상 위",
            "btn.topmostOff": "📌 위 고정",
            "btn.opacity": "투명도 {n}%",
            "btn.quarter": "1/4",
            "btn.half": "절반",
            "btn.float": "플로팅",
            "btn.wide": "넓게",
            "btn.pillShow": "배지: 표시",
            "btn.pillHide": "배지: 숨김",
            "btn.collapse": "접기",
            "btn.quote": "인용 삽입",
            "btn.origin": "처음",
            "btn.latest": "최신 턴",
            "btn.glossaryQuick": "?",
            "model.auto": "사이드카: 자동 선택",
            "effort.default": "추론: 기본값",
            "effort.defaultNamed": "추론: 기본({name})",
            "effort.prefix": "추론: {name}",
            "session.currentPrefix": "● 현재 · ",
            "sub.mainline": "메인 목표:",
            "sub.mainlinePlaceholder": "클릭하여 프로젝트 핵심 목표 설정 및 고정",
            "sub.turns": "총 {n}턴",
            "sub.main": "메인 {n}",
            "sub.side": "지선 {n}",
            "sub.compact": "압축 {n}",
            "sub.pins": "📌 앵커 {n}",
            "sub.truncated": "한도 도달 {n}",
            "sub.openIssues": "미해결 {n}",
            "filter.all": "전체",
            "filter.main": "메인",
            "filter.side": "지선",
            "filter.pinned": "📌 앵커",
            "filter.open": "미해결",
            "filter.compact": "압축점",
            "search.placeholder": "검색(/ 포커스)…",
            "lane.main": "MAINLINE · 핵심 본류",
            "lane.side": "SIDE #{n} · 분기 레인",
            "card.main": "메인 {n}%",
            "card.side": "지선·{topic}",
            "card.openCount": "⚠ {n} 미해결",
            "card.tools": " · 도구 {n}",
            "card.llmDone": "AI 요약됨",
            "card.fastParse": "로컬 고속 분석",
            "compact.title": "⚡ 압축 #{n}",
            "compact.prune": "✂ 도구 정리",
            "compact.fidelity": "보존율 {n}%",
            "compact.missingPins": "📌 {n} 앵커 누락 의심",
            "compact.lost": "⚠ {n}건 누락 의심",
            "compact.openHint": "클릭하여 요약 원문 보기",
            "compact.manual": "수동",
            "compact.auto": "자동",
            "settings.title": "⚙️ 의도 프로세스 트리 · 설정",
            "settings.tab.general": "🌐 언어 및 기본",
            "settings.tab.layout": "🎨 레이아웃 및 표시",
            "settings.tab.automation": "⚡ 자동화 정책",
            "settings.tab.glossary": "📖 용어 사전",
            "settings.savedHint": "설정은 로컬 $DSH_HOME/data/dsh-intent-tree/settings.json 에 자동 저장됩니다",
            "settings.reset": "↺ 기본값 복원",
            "settings.done": "완료",
            "settings.resetOk": "모든 설정이 기본값으로 복원되었습니다",
            "settings.sec.language": "인터페이스 언어 (즉시 적용)",
            "settings.sec.languageDesc": "시스템/DSH 언어에 자동 맞추거나 중국어·영어·일본어·한국어를 직접 선택할 수 있습니다.",
            "settings.lang.resolved": "자동 감지된 시스템 언어: {lang}",
            "settings.sec.model": "독립 사이드카 모델 (메인 대화와 100% 격리)",
            "settings.sec.modelDesc": "플러그인 백그라운드 요약 및 압축 감사 전용이며, DSH 메인 대화나 기본 서브에이전트 설정을 변경하지 않습니다.",
            "settings.lbl.model": "사이드카 모델",
            "settings.lbl.effort": "추론 강도",
            "settings.lbl.batch": "배치당 턴 수",
            "settings.lbl.batchHint": "배치당 {n}턴",
            "settings.sec.defaults": "기본 레이아웃 및 표시값",
            "settings.lbl.viewMode": "기본 보기",
            "settings.lbl.direction": "기본 트리 방향",
            "settings.dir.auto": "자동 (좁은 화면 세로 / 넓은 화면 가로)",
            "settings.dir.horizontal": "가로 (좌 → 우)",
            "settings.dir.vertical": "세로 (상 → 하, 모바일 추천)",
            "settings.lbl.overlayMode": "기본 플로팅 창 크기",
            "settings.lbl.opacity": "기본 투명도",
            "settings.sec.visEntry": "진입점 및 툴바",
            "settings.sec.visCanvas": "캔버스·서브바·카드 표시",
            "settings.opt.showFloatingPill": "화면 플로팅 배지 표시",
            "settings.opt.showFloatingPill.desc": "창을 접었을 때 화면 모서리에 드래그 가능한 배지를 표시합니다",
            "settings.opt.showInputTrigger": "입력창 오른쪽 '🌳 트리' 버튼 표시",
            "settings.opt.showInputTrigger.desc": "DSH 채팅 입력창 우측에 빠른 열기 버튼을 표시합니다",
            "settings.opt.compactToolbar": "컴팩트 툴바 모드",
            "settings.opt.compactToolbar.desc": "상단 바의 보조 버튼을 숨겨 깔끔하게 유지합니다",
            "settings.opt.showReauditAllBtn": "상단 바에 독립 '↻ 전체 압축 재감사' 버튼 표시",
            "settings.opt.showReauditAllBtn.desc": "켜면 상단 바에 전체 압축 재감사 전용 버튼을 바로 표시합니다 (설정·리포트에서도 실행 가능)",
            "settings.opt.showSubbar": "메인 목표 및 통계 서브바 표시",
            "settings.opt.showSubbar.desc": "고정 목표, 턴 통계, 필터 및 검색 입력창을 표시합니다",
            "settings.opt.showSegmentedProgress": "분할 진행률 막대 및 경과 시간 표시",
            "settings.opt.showSegmentedProgress.desc": "상태별 색상 진행률 막대와 총 소요 시간을 표시합니다",
            "settings.opt.showSessionModeBadge": "DSH 세션 모드 배지 표시",
            "settings.opt.showSessionModeBadge.desc": "현재 DSH 모드(에이전트 / 채팅 / 레거시 등)를 표시합니다",
            "settings.opt.showCompactionNodes": "⚡ 압축 게이트 노드 표시",
            "settings.opt.showCompactionNodes.desc": "컨텍스트 압축 지점을 메인라인에 주황색 카드로 표시합니다",
            "settings.opt.showPruneMarkers": "도구 정리(Prune) 마커 표시",
            "settings.opt.showPruneMarkers.desc": "오래된 도구 출력 정리 이벤트를 표시합니다",
            "settings.opt.showSideBranches": "지선 레인 표시",
            "settings.opt.showSideBranches.desc": "끄면 핵심 메인라인 노드에만 집중해서 볼 수 있습니다",
            "settings.opt.showCardQuickRecall": "카드에 '인용 삽입' 버튼 직접 표시",
            "settings.opt.showCardQuickRecall.desc": "각 노드 카드 우하단에 원클릭 인용 버튼을 표시합니다",
            "settings.opt.showNodeMeta": "카드 하단 메타정보 표시 (토큰 / 도구 / 미해결)",
            "settings.opt.showNodeMeta.desc": "미해결 항목 수, 토큰 사용량, 도구 호출 횟수를 표시합니다",
            "settings.opt.showTermTooltips": "전문 용어 마우스 오버 설명 표시",
            "settings.opt.showTermTooltips.desc": "앵커·압축 감사·인수인계 등의 버튼에 마우스를 올리면 쉬운 설명을 보여줍니다",
            "settings.sec.autoLlm": "증분 범위 및 사이드카 AI 자동 분석 (토큰 소모)",
            "settings.sec.manualFull": "수동 전체 재실행 (별도 옵션 · 기존 결과 덮어쓰기)",
            "settings.sec.manualFullDesc": "기본적으로 상단 버튼은 미처리 항목만 실행합니다. 모델을 변경했거나 앵커를 수정해 전체 재계산이 필요할 때만 아래 버튼을 사용하세요.",
            "settings.sec.autoUx": "화면·창 자동화 (0 토큰 로컬 동작)",
            "settings.opt.incrementalOnly": "미요약 턴 및 미감사 압축만 처리 (중복 토큰 소모 방지)",
            "settings.opt.incrementalOnly.desc": "기본 활성화: 요약·압축 감사·자동 실행 시 이미 완료된 항목을 자동 건너뜁니다. 끄면 매번 전체를 다시 실행합니다",
            "settings.opt.autoAnalyzeOnTurnEnd": "매 턴 종료 시 자동으로 요약 추출",
            "settings.opt.autoAnalyzeOnTurnEnd.desc": "새 턴이 끝날 때마다 백그라운드에서 구조화 요약을 자동 보완합니다",
            "settings.opt.autoAuditOnCompaction": "컨텍스트 압축 완료 후 자동으로 보존율 감사",
            "settings.opt.autoAuditOnCompaction.desc": "평소 토큰을 아끼고 압축 발생 시에만 누락 요구사항을 자동 점검합니다",
            "settings.lbl.debounce": "자동 실행 디바운스 지연",
            "settings.opt.autoFollowActiveSession": "활성 DSH 세션 전환 자동 따라가기",
            "settings.opt.autoFollowActiveSession.desc": "사이드바에서 대화를 바꾸면 트리와 팝아웃 창도 함께 전환됩니다",
            "settings.opt.popoutAlwaysOnTop": "팝아웃 창 열 때 기본 항상 위 고정 (Windows)",
            "settings.opt.popoutAlwaysOnTop.desc": "독립 창을 다른 앱 위에 자동으로 고정 표시합니다",
            "settings.opt.defaultHandoffHandshake": "인수인계 팩에 '복창 핸드셰이크' 기본 활성화",
            "settings.opt.defaultHandoffHandshake.desc": "새 대화 AI가 목표 G-01과 제약 C-xx를 확인(READY)한 뒤 작업하도록 합니다",
            "settings.opt.autoVerticalOnNarrow": "좁은 화면(<768px)에서 자동으로 세로 트리 전환",
            "settings.opt.autoVerticalOnNarrow.desc": "모바일·태블릿 등 좁은 화면에서 자동으로 세로 흐름으로 전환합니다",
            "glossary.searchPlaceholder": "용어 검색 (예: 앵커, 사이드카, 압축, 핸드셰이크…)",
            "glossary.all": "전체 용어",
            "glossary.cat.core": "핵심 개념",
            "glossary.cat.guard": "망각 방지·감사",
            "glossary.cat.model": "모델 및 비용",
            "glossary.cat.handoff": "인수인계·연동",
            "glossary.cat.ui": "창 및 UI",
            "glossary.empty": "일치하는 용어가 없습니다.",
          },
        };

        /* ── 13-Term Localized Glossary (plain-language explanations across 5 languages) ── */
        const GLOSSARY_TERMS = [
          {
            id: "intent_tree",
            icon: "🌳",
            cat: "core",
            "zh-CN": { term: "原意进程树 (Intent Tree)", summary: "把几十到几百轮长对话，自动浓缩成“每轮我要求什么 / AI 做了什么 / 还剩什么没解决”的全局任务图。", detail: "只读会话日志，完全不改动原聊天记录。打开老会话先用本地算法 0 Token 秒出图，点「提炼摘要」后再用旁路模型深度总结。" },
            "zh-TW": { term: "原意進程樹 (Intent Tree)", summary: "把幾十到幾百輪長對話，自動濃縮成「每輪要求 / 完成內容 / 未決事項」的全域任務圖。", detail: "唯讀會話日誌，不改動原對話。先以本地演算法 0 Token 秒出圖，再按需透過旁路模型深度提煉。" },
            "en": { term: "Intent Tree", summary: "Distills 50–200+ turn conversations into a visual map of what you asked, what was done, and what remains unresolved.", detail: "Read-only over session logs — never mutates your chat. Opens instantaneously with 0-token local parsing, with opt-in sidecar LLM summarization." },
            "ja": { term: "意図プロセスツリー (Intent Tree)", summary: "数十〜数百ターンの長い会話を「依頼内容・実施結果・未解決事項」の構造化マップに可視化します。", detail: "会話ログは読み取り専用で本体に影響しません。初回は 0 トークンのローカル解析で即時表示され、必要時のみサイドカー AI で深掘り要約できます。" },
            "ko": { term: "의도 프로세스 트리 (Intent Tree)", summary: "수십~수백 턴의 긴 대화를 '요청 내용 / 수행 결과 / 미해결 항목' 구조 지도로 자동 요약합니다.", detail: "세션 로그를 읽기 전용으로만 조회하며 원본 대화를 수정하지 않습니다. 열자마자 0토큰 로컬 분석으로 즉시 표시됩니다." },
          },
          {
            id: "mainline_side",
            icon: "🔀",
            cat: "core",
            "zh-CN": { term: "主线 & 支线泳道 (Mainline / Side Lanes)", summary: "蓝色实线是推进核心目标的「主线」，紫色虚线是临时排错、查资料、盘点进度等「支线」。", detail: "防止临时岔开的话题把核心开发脉络搅乱。点击顶部「🎯 主线」可锁定项目核心目标，也可在详情抽屉手动改归属。" },
            "zh-TW": { term: "主線與支線泳道 (Mainline / Side Lanes)", summary: "藍色實線為推進核心目標的「主線」，紫色虛線為臨時排錯、查資料、盤點進度等「支線」。", detail: "避免臨時岔題干擾主軸，可鎖定專案主線目標或手動調整節點歸屬。" },
            "en": { term: "Mainline & Side-Branch Lanes", summary: "Solid blue tracks your core deliverable (Mainline); dashed purple isolates tangential debugging, lookups, and audits (Side Lanes).", detail: "Keeps side detours from cluttering the main thread. Lock your project goal in the subbar or reassign any node manually." },
            "ja": { term: "本流 & 支流レーン (Mainline / Side)", summary: "青い実線が核心タスク（本流）、紫の破線が調査・環境トラブル・進捗確認などの寄り道（支流）です。", detail: "脱線した話題が本流を汚すのを防ぎます。サブバーで本流目標を固定したり、ノードの所属を手動変更できます。" },
            "ko": { term: "메인라인 & 지선 레인 (Mainline / Side)", summary: "파란 실선은 핵심 목표(메인라인), 보라 점선은 임시 디버깅·자료 검색·진행 점검(지선)으로 자동 분리됩니다.", detail: "임시 분기가 핵심 흐름을 흐리지 않도록 보호하며, 상단에서 핵심 목표를 고정하거나 노드를 수동 이동할 수 있습니다." },
          },
          {
            id: "sidecar_model",
            icon: "🎛️",
            cat: "model",
            "zh-CN": { term: "独立旁路模型 (Isolated Sidecar Model)", summary: "专门给本插件后台写摘要和审压缩用的模型，和 DSH 主对话、原生子代理 100% 隔离。", detail: "在这里切换任何模型或关闭推理，绝不会影响你在 DSH 里正常聊天或调用系统子代理所使用的模型。设为「自动优选」时会优先使用 DSH 0.4 官方辅助模型。" },
            "zh-TW": { term: "獨立旁路模型 (Isolated Sidecar Model)", summary: "專供本插件後台摘要與壓縮審計使用的模型，與 DSH 主對話、原生子代理完全隔離。", detail: "此處切換模型絕不會影響主對話設定；設為「自動優選」時會優先複用 DSH 0.4 官方輔助模型。" },
            "en": { term: "Isolated Sidecar Model", summary: "A dedicated background model used solely by this plugin for summaries & compaction audits — 100% isolated from your main chat.", detail: "Changing it never modifies DSH's main chat or built-in subagent model. In Auto mode, it automatically respects DSH 0.4's auxiliaryModel." },
            "ja": { term: "独立サイドカーモデル (Sidecar Model)", summary: "本プラグインの要約・圧縮監査専用のバックグラウンドモデルで、メイン会話や標準サブエージェントとは完全に分離されています。", detail: "ここでモデルを変更しても通常会話の設定には影響しません。自動モードでは DSH 0.4 の auxiliaryModel を優先参照します。" },
            "ko": { term: "독립 사이드카 모델 (Sidecar Model)", summary: "이 플러그인의 요약 및 압축 감사 전용 백그라운드 모델로, 메인 대화 및 기본 서브에이전트와 100% 분리됩니다.", detail: "여기서 모델을 바꿔도 DSH 메인 대화 설정에 영향을 주지 않으며, 자동 모드에서는 DSH 0.4 auxiliaryModel을 우선 사용합니다." },
          },
          {
            id: "reasoning_effort",
            icon: "🧠",
            cat: "model",
            "zh-CN": { term: "独立推理强度 (Reasoning Effort)", summary: "控制旁路模型提炼摘要时的思考深度（如 off / low / medium / high / max），仅对本插件生效。", detail: "摘要/审计通常推荐 low 或 medium 兼顾速度与精度；若思考模型触达 max-tokens 上限，插件会自动降档重试避免截断。" },
            "zh-TW": { term: "獨立推理強度 (Reasoning Effort)", summary: "控制旁路模型提煉摘要時的思考深度，僅對本插件生效。", detail: "通常建議 low 或 medium；若觸及 max-tokens 上限，插件會自動降檔重試。" },
            "en": { term: "Reasoning Effort", summary: "Controls how deeply the sidecar model thinks (e.g., off / low / medium / high / max) strictly for this plugin.", detail: "Low or medium is usually ideal for summaries. If a thinking model hits max-tokens, the plugin automatically steps down effort and retries." },
            "ja": { term: "推論強度 (Reasoning Effort)", summary: "サイドカーモデルが要約・監査する際の思考レベル（off / low / medium / high / max）を個別調整します。", detail: "通常は low〜medium が高速かつ安定です。max-tokens 超過時は自動で強度を下げて再試行します。" },
            "ko": { term: "추론 강도 (Reasoning Effort)", summary: "사이드카 모델이 요약·감사할 때의 사고 깊이(off / low / medium / high / max)를 플러그인 전용으로 조절합니다.", detail: "보통 low~medium이 빠르고 안정적이며, max-tokens 도달 시 자동으로 단계를 낮춰 재시도합니다." },
          },
          {
            id: "compaction_audit",
            icon: "⚡",
            cat: "guard",
            "zh-CN": { term: "压缩点 & 压缩保真度审计 (Compaction Audit)", summary: "透视 DSH 上下文压缩到底摘了什么、有没有漏掉你的关键原话，并给出 0~100 保真度评分。", detail: "长对话触发压缩后，摘要常会悄无声息吃掉早期要求。点开橙色「⚡ 压缩 #N」卡片即可看摘要原文，点「审计压缩」逐条揪出遗漏项并一键召回。" },
            "zh-TW": { term: "壓縮點與壓縮保真度審計 (Compaction Audit)", summary: "透視 DSH 上下文壓縮摘要全文，核查是否遺漏關鍵原意並給予 0~100 保真評分。", detail: "點開橘色「⚡ 壓縮 #N」卡片即可看摘要原文與遺漏清單，並一鍵召回。" },
            "en": { term: "Compaction Gate & Fidelity Audit", summary: "Opens the black box of DSH context compaction: inspect raw summaries, score fidelity (0–100), and catch dropped requirements.", detail: "Click any amber '⚡ Compact #N' gate to view covered turns, reclaimed tokens, omitted requirements, and recall them with one click." },
            "ja": { term: "圧縮点・忠実度監査 (Compaction Audit)", summary: "DSH のコンテキスト圧縮要約を可視化し、元の要件が抜け落ちていないか 0〜100 点で監査します。", detail: "オレンジ色の「⚡ 圧縮 #N」カードから要約原文や漏れ項目を確認し、ワンクリックで会話へ復元できます。" },
            "ko": { term: "압축 게이트 및 보존율 감사 (Compaction Audit)", summary: "DSH 컨텍스트 압축 요약을 투명하게 확인하고, 누락된 요구사항을 찾아 0~100점 보존율로 평가합니다.", detail: "주황색 '⚡ 압축 #N' 카드를 열어 요약 원문과 누락 항목을 확인하고 원클릭으로 복구할 수 있습니다." },
          },
          {
            id: "intent_anchor",
            icon: "📌",
            cat: "guard",
            "zh-CN": { term: "原意锚点 (Pinned Intent Anchors)", summary: "把你定下的“死规矩/硬约束”钉选起来，每次压缩自动零成本先检查它有没有被摘要漏掉。", detail: "在任意轮次卡片点 📌 或在报告中心添加全局约束。一旦压缩摘要没覆盖某条锚点，立刻亮起「📌 N 锚点疑漏」红灯告警。" },
            "zh-TW": { term: "原意錨點 (Pinned Intent Anchors)", summary: "把不可違背的硬約束釘選起來，每次壓縮先以零成本自動檢漏。", detail: "在節點卡片點 📌 或於報告中心新增全域約束，壓縮漏掉立刻告警。" },
            "en": { term: "Pinned Intent Anchors", summary: "Pin non-negotiable requirements so every compaction automatically checks (at 0 token cost) whether your rule survived.", detail: "Click 📌 on any turn card or add custom global rules in the Report Center. Missing anchors light up immediately for one-click recall." },
            "ja": { term: "意図アンカー (Pinned Intent Anchors)", summary: "絶対に破られたくない制約をピン留めし、圧縮のたびに 0 トークンで抜け漏れを自動チェックします。", detail: "任意のターンカードの 📌 またはレポート画面から登録でき、圧縮要約から消えると即座に警告します。" },
            "ko": { term: "의도 앵커 (Pinned Intent Anchors)", summary: "절대 잊히면 안 되는 핵심 제약을 핀으로 고정해 매 압축마다 0토큰으로 누락 여부를 자동 검사합니다.", detail: "카드에서 📌을 누르거나 리포트에서 전역 규칙을 추가하면 압축 시 누락 즉시 경고가 뜹니다." },
          },
          {
            id: "quote_recall",
            icon: "📎",
            cat: "handoff",
            "zh-CN": { term: "引用释放 / 引用块召回 (Quote Recall)", summary: "把选中的某轮概括、遗漏原意或另一场历史会话的节点，一键塞进当前 DSH 聊天输入框。", detail: "会优先以 DSH 原生 Quote 引用胶囊形式注入，不占你手动复制粘贴的时间；也支持底部多选批量释放或从跨屏浮窗实时回填。" },
            "zh-TW": { term: "引用釋放 / 引用塊召回 (Quote Recall)", summary: "把選中的輪次概括、遺漏原意或歷史會話節點，一鍵注入目前 DSH 輸入框。", detail: "優先以 DSH 原生 Quote 膠囊注入，支援多選批次釋放與跨屏浮窗回填。" },
            "en": { term: "Quote Release / Recall", summary: "Injects any turn summary, omitted requirement, or node from another historical session straight into your active DSH composer.", detail: "Uses DSH's native Quote chip (with draft/clipboard fallbacks), supporting single, multi-select batch, and cross-window SSE recall." },
            "ja": { term: "引用挿入 / リコール (Quote Recall)", summary: "選んだターンの要約や漏れ要件、別セッションのノードをワンクリックで現在の DSH 入力欄に差し込みます。", detail: "DSH ネイティブの Quote チップとして挿入され、複数選択の一括挿入や独立ウィンドウからの連携にも対応します。" },
            "ko": { term: "인용 삽입 / 리콜 (Quote Recall)", summary: "선택한 턴 요약, 누락 요구사항, 다른 과거 세션의 노드를 현재 DSH 입력창에 원클릭으로 삽입합니다.", detail: "DSH 기본 Quote 칩 형태로 주입되며 다중 선택 일괄 삽입과 팝아웃 창 실시간 연동을 지원합니다." },
          },
          {
            id: "handoff_handshake",
            icon: "📦",
            cat: "handoff",
            "zh-CN": { term: "回读握手交接包 (Read-Back Handshake Handoff)", summary: "百轮老会话上下文满载变慢时，一键打包全量上下文接力给新会话，并要求新 AI 先复述确认 READY 再开工。", detail: "交接包自动编号主线目标 G-01、硬约束 C-xx、未决缺口 Q-xx、官方任务进度与核心文件，避免新开会话“瞎猜乱改”。" },
            "zh-TW": { term: "回讀握手交接包 (Read-Back Handshake Handoff)", summary: "長會話滿載時一鍵打包交接給新會話，要求新 AI 先複述確認 READY 再動工。", detail: "自動編號目標 G-01、硬約束 C-xx、未決缺口 Q-xx 與核心檔案索引。" },
            "en": { term: "Read-Back Handshake Handoff Pack", summary: "Packages goal G-01, anchors C-xx, open gaps Q-xx, task progress, and key files for a fresh session — requiring 'READY' read-back before edits.", detail: "Solves sluggish saturated sessions without losing requirements or letting the new agent guess blindly." },
            "ja": { term: "復唱ハンドシェイク引継ぎパック (Handoff Pack)", summary: "長大化した会話から新セッションへ無損失で引き継ぐ構造化プロンプトを生成し、新 AI に READY 確認を求めます。", detail: "目標 G-01・制約 C-xx・未解決 Q-xx・主要ファイルを自動番号付けして誤作業を防ぎます。" },
            "ko": { term: "복창 핸드셰이크 인수인계 팩 (Handoff Pack)", summary: "포화된 긴 대화를 새 세션으로 손실 없이 넘기며, 새 AI가 목표 G-01과 제약 C-xx를 복창 확인(READY)한 뒤 시작하게 합니다.", detail: "핵심 목표, 고정 앵커, 미해결 항목, 공식 태스크 진행률, 주요 파일 목록을 한 번에 정리합니다." },
          },
          {
            id: "context_radar",
            icon: "📈",
            cat: "guard",
            "zh-CN": { term: "上下文水位锯齿雷达 (Context Sawtooth Radar)", summary: "报告中心内置的纯 SVG 图表，像心电图一样展示每轮 Token 增长、缓存命中率与每次压缩后的回落。", detail: "点击图表中的任意柱条即可直接跳到对应轮次，快速定位哪一轮突然暴涨 Token 或频发工具报错。" },
            "zh-TW": { term: "上下文水位鋸齒雷達 (Context Sawtooth Radar)", summary: "報告中心內建的純 SVG 圖表，呈現每輪 Token 增長、快取命中率與壓縮回落走勢。", detail: "點擊圖表中任意長條即可跳轉至對應輪次。" },
            "en": { term: "Context Sawtooth Radar", summary: "Zero-dependency SVG chart in the Report Center visualizing per-turn token growth, cache hit rate, tool errors, and compaction drops.", detail: "Click any bar to jump straight to that turn and spot sudden context spikes or error bursts." },
            "ja": { term: "コンテキスト水位ノコギリレーダー (Sawtooth Radar)", summary: "各ターンのトークン増加・キャッシュヒット率・圧縮による低下を SVG グラフで一望できます。", detail: "バーをクリックすると該当ターンへ直接ジャンプでき、急増箇所を即座に特定できます。" },
            "ko": { term: "컨텍스트 톱니 레이더 (Sawtooth Radar)", summary: "리포트 센터의 SVG 차트로 턴별 토큰 증가, 캐시 적중률, 도구 오류, 압축 지점을 한눈에 보여줍니다.", detail: "막대를 클릭하면 해당 턴으로 바로 이동해 급증 원인을 빠르게 찾을 수 있습니다." },
          },
          {
            id: "verbatim_peek",
            icon: "🔍",
            cat: "core",
            "zh-CN": { term: "无损原文透视 (Lossless Verbatim Peek)", summary: "节点抽屉里的「📜 本轮无损原文」开关，按需 0ms 调出你当轮逐字原话、工具调用与助手完整回复。", detail: "平时只看高密度概括保持简洁，怀疑概括不够细时一键展开原话，并可单独把原话 Quote 回输入框。" },
            "zh-TW": { term: "無損原文透視 (Lossless Verbatim Peek)", summary: "在節點抽屜按需 0ms 展開當輪逐字原話、工具呼叫與助手完整回覆。", detail: "平時看高密度概括，需要核對細節時一鍵展開原文並可單獨引用。" },
            "en": { term: "Lossless Verbatim Peek", summary: "Expand '📜 Verbatim' inside any node drawer to inspect exact original user prompts, tool calls, todos, and full replies on demand.", detail: "Keeps the main tree fast & compact while preserving 100% lossless access to raw transcripts." },
            "ja": { term: "無損失原文プレビュー (Verbatim Peek)", summary: "ノード詳細から必要な時だけ元の発話・ツール履歴・完全な応答を 0ms で展開確認できます。", detail: "普段は簡潔な要約を見つつ、正確な文言確認や原文の直接引用が可能です。" },
            "ko": { term: "무손실 원문 미리보기 (Verbatim Peek)", summary: "노드 상세에서 필요할 때만 해당 턴의 원본 사용자 발화, 도구 기록, 전체 응답을 0ms로 펼쳐 봅니다.", detail: "평소엔 간결한 요약을 보다가 정확한 원문 대조나 직접 인용이 필요할 때 즉시 확인할 수 있습니다." },
          },
          {
            id: "official_timeline",
            icon: "🌿",
            cat: "handoff",
            "zh-CN": { term: "官方任务树融合 & 轨迹直达", summary: "自动吸收 DSH 0.4 官方 @deepseek-ai/dsh-timeline 的任务进度，并支持点「🎯 跳至轨迹」直达工具调用。", detail: "官方任务树管 AI 前向计划，原意树管全轮次客观审计与防遗忘，两者互补联动。" },
            "zh-TW": { term: "官方任務樹融合與軌跡直達", summary: "自動吸收 DSH 0.4 官方任務樹進度，並支援點「🎯 跳至軌跡」直達工具呼叫。", detail: "官方管前向計畫，原意樹管全輪次客觀審計與防遺忘，兩者互補。" },
            "en": { term: "Official Task Tree Sync & Trajectory Jump", summary: "Ingests DSH 0.4 @deepseek-ai/dsh-timeline progress automatically and lets you click '🎯' to jump directly into DSH's Trajectory view.", detail: "Official timeline tracks forward agent plans; Intent Tree audits objective full-history user intent — working together seamlessly." },
            "ja": { term: "公式タスクツリー統合・軌跡ジャンプ", summary: "DSH 0.4 公式 @deepseek-ai/dsh-timeline の進捗を自動取り込みし、「🎯」から公式軌跡ビューへ直接ジャンプできます。", detail: "公式は前方計画、本プラグインは履歴全体の客観監査を担い相互補完します。" },
            "ko": { term: "공식 태스크 트리 동기화 및 궤적 점프", summary: "DSH 0.4 공식 @deepseek-ai/dsh-timeline 진행률을 자동 병합하고 '🎯' 버튼으로 공식 궤적 뷰로 바로 이동합니다.", detail: "공식 트리는 전방 계획을, 의도 트리는 전체 이력의 객관적 감사를 담당해 상호 보완합니다." },
          },
          {
            id: "popout_sse",
            icon: "🪟",
            cat: "ui",
            "zh-CN": { term: "跨屏独立浮窗 & SSE 桥接", summary: "把原意树弹成一个独立系统窗口，可拖到副屏或始终置顶；通过本机 SSE 实时通道直接把引用回填进 DSH。", detail: "仅使用限本机 Loopback（127.0.0.1）的短期令牌，不暴露 DSH 主 Cookie，Windows 支持一键 📌 窗口置顶。" },
            "zh-TW": { term: "跨屏獨立浮窗與 SSE 橋接", summary: "將原意樹彈出為獨立系統視窗，可拖至副屏或始終置頂，並透過本機 SSE 通道即時回填引用。", detail: "僅限本機 127.0.0.1 短期權杖，安全零外洩。" },
            "en": { term: "Screen-Wide Pop-Out & Local SSE Bridge", summary: "Detaches Intent Tree into a toolbar-free OS window (multi-monitor / Windows Always-On-Top / Web Document PiP) synced over a <5ms local SSE bridge.", detail: "Protected by loopback-only 256-bit tokens — never exposes DSH master cookies, yet one-click Quote recall still types straight into DSH." },
            "ja": { term: "独立フローティングウィンドウ & SSE ブリッジ", summary: "DSH ウィンドウの外へ切り離してマルチモニターや最前面表示ができ、ローカル SSE 経由で引用を即時連携します。", detail: "127.0.0.1 限定の短期トークンで保護され、マスター Cookie を露出しません。" },
            "ko": { term: "독립 팝아웃 창 & 로컬 SSE 브리지", summary: "DSH 창 밖으로 분리해 듀얼 모니터나 항상 위 고정이 가능하며, 로컬 SSE로 인용을 즉시 입력창에 전달합니다.", detail: "로컬 루프백(127.0.0.1) 전용 토큰으로 안전하게 보호됩니다." },
          },
          {
            id: "lowered_cap",
            icon: "⚠️",
            cat: "model",
            "zh-CN": { term: "上限截断 / 动态下调上限 (Lowered max-tokens Cap)", summary: "DSH 0.4.1+ 在上下文快满时会自动调低单轮最大输出 Token，插件会标出实际被下调后的上限数值。", detail: "当某轮出现「上限截断」徽标时，说明模型可能还没说完就被截断了，建议检查末尾内容或及时打包「📦 交接」开启新会话。" },
            "zh-TW": { term: "上限截斷 / 動態下調上限 (Lowered max-tokens Cap)", summary: "DSH 0.4.1+ 在上下文接近上限時會自動下調最大輸出 Token，插件會標示實際下調後的上限。", detail: "出現「上限截斷」徽標代表回覆可能未完整結束，建議核對或使用「📦 交接」開新會話。" },
            "en": { term: "Lowered max-tokens Cap", summary: "DSH 0.4.1+ automatically lowers output token caps when the context window nears full; Intent Tree surfaces the exact lowered cap.", detail: "If you see 'Cap Hit', the reply may have been truncated mid-thought — inspect it or generate a '📦 Handoff' pack for a fresh session." },
            "ja": { term: "動的出力上限引き下げ (Lowered max-tokens Cap)", summary: "DSH 0.4.1+ がコンテキスト残量不足で出力上限を自動引き下げた際、実際の引き下げ値と截断リスクを明示します。", detail: "「上限到達」が出た場合は途中で応答が切れた可能性があるため、確認や「📦 引継ぎ」をおすすめします。" },
            "ko": { term: "동적 출력 한도 하향 (Lowered max-tokens Cap)", summary: "DSH 0.4.1+에서 컨텍스트 여유가 부족해 출력 한도를 자동 하향할 때 실제 하향 수치를 표시합니다.", detail: "'한도 도달' 배지가 보이면 응답이 중간에 잘렸을 수 있으니 확인하거나 '📦 인수인계'로 새 대화를 시작하세요." },
          },
        ];

        function createTranslator(langPref, hostTagOverride) {
          const eff = resolveEffectiveLocale(langPref, hostTagOverride);
          const pack = I18N_PACKS[eff] || I18N_PACKS["zh-CN"];
          const tr = (key, vars) => {
            let s = pack[key] ?? I18N_PACKS["en"][key] ?? I18N_PACKS["zh-CN"][key] ?? key;
            if (vars && typeof vars === "object") {
              for (const k of Object.keys(vars)) {
                s = s.split("{" + k + "}").join(String(vars[k]));
              }
            }
            return s;
          };
          tr.locale = eff;
          return tr;
        }

        function getTermEntry(termId, locale) {
          const found = GLOSSARY_TERMS.find((g) => g.id === termId);
          if (!found) return null;
          const loc = found[locale] || found["en"] || found["zh-CN"];
          return Object.assign({ id: found.id, icon: found.icon, cat: found.cat }, loc);
        }

        function getTermTooltip(termId, locale, fallback) {
          if (!pluginSettings.showTermTooltips) return fallback;
          const entry = getTermEntry(termId, locale);
          if (!entry) return fallback;
          return `${entry.icon} ${entry.term}\n${entry.summary}`;
        }

        /* ── Shared overlay open/layout store ── */
        function loadUiPrefs() {
          try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
              const p = JSON.parse(raw);
              if (p && typeof p === "object") return p;
            }
          } catch { /* ignore */ }
          return {};
        }

        function saveUiPrefs(next) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
              mode: next.mode,
              dockHeightVh: next.dockHeightVh,
              floatRect: next.floatRect,
              pillPos: next.pillPos,
              opacity: next.opacity,
              hidePill: Boolean(next.hidePill),
              direction: next.direction === "vertical" ? "vertical" : "horizontal",
            }));
          } catch { /* ignore */ }
        }

        function detectSurfaceInfo() {
          const ua = typeof navigator !== "undefined" ? String(navigator.userAgent || "") : "";
          const plat = typeof navigator !== "undefined" ? String(navigator.platform || "") : "";
          const port = typeof location !== "undefined" ? String(location.port || "") : "";
          const isMac = /mac/i.test(plat) || /macintosh|mac os x/i.test(ua);
          const isElectron = /electron/i.test(ua) || port === "43120";
          const safeTopPx = isElectron ? (isMac ? 42 : 44) : 10;
          const shortcutLabel = isMac ? "⌥⇧T" : "Alt+Shift+T";
          return { isMac, isElectron, safeTopPx, shortcutLabel };
        }
        const SURFACE = detectSurfaceInfo();
        const SAFE_TOP_PX = SURFACE.safeTopPx;
        function detectLightTheme() {
          try {
            if (typeof document === "undefined") return false;
            const root = document.documentElement;
            const dt = String(root.getAttribute("data-theme") || document.body?.getAttribute("data-theme") || "").toLowerCase();
            if (dt === "light") return true;
            if (dt === "dark") return false;
            if (root.classList.contains("light") || document.body?.classList.contains("light")) return true;
            if (root.classList.contains("dark") || document.body?.classList.contains("dark")) return false;
            const bg = window.getComputedStyle(document.body).backgroundColor || "";
            const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
            if (m) {
              const lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
              return lum > 0.62;
            }
          } catch { /* ignore */ }
          return false;
        }
        const saved = loadUiPrefs();
        const isNarrowViewport = typeof window !== "undefined" && window.innerWidth > 0 && window.innerWidth < 768;
        const defaultDirection = saved.direction === "vertical" || saved.direction === "horizontal"
          ? saved.direction
          : (isNarrowViewport ? "vertical" : "horizontal");
        let overlayState = {
          open: false,
          mode: saved.mode || (isNarrowViewport ? "wide" : "float"), // "quarter" | "half" | "float" | "wide"
          dockHeightVh: typeof saved.dockHeightVh === "number" ? saved.dockHeightVh : 30,
          floatRect: saved.floatRect
            ? {
                x: Math.max(8, Number(saved.floatRect.x || 64)),
                y: Math.max(SAFE_TOP_PX, Number(saved.floatRect.y || 54)),
                w: Math.max(320, Number(saved.floatRect.w || 900)),
                h: Math.max(240, Number(saved.floatRect.h || 340)),
              }
            : { x: 64, y: 54, w: 900, h: 340 },
          pillPos: saved.pillPos
            ? {
                right: Math.max(12, Number(saved.pillPos.right ?? 20)),
                top: Math.max(SAFE_TOP_PX + 4, Number(saved.pillPos.top ?? 52)),
              }
            : { right: 20, top: 52 },
          opacity: typeof saved.opacity === "number" ? Math.max(0.3, Math.min(1, saved.opacity)) : 0.94,
          hidePill: Boolean(saved.hidePill),
          direction: defaultDirection, // "horizontal" | "vertical"
          fullscreen: false,
          toast: null,
        };
        const overlayListeners = new Set();

        /* ── Mutual Exclusion Between Native `原意树` Tab (embedded) & Floating Overlay ── */
        let embeddedMountCount = 0;
        const embeddedListeners = new Set();
        function notifyEmbeddedChanged() {
          const active = embeddedMountCount > 0;
          for (const fn of embeddedListeners) {
            try { fn(active); } catch { /* ignore */ }
          }
        }
        function useEmbeddedActive() {
          const [active, setActive] = useState(embeddedMountCount > 0);
          useEffect(() => {
            embeddedListeners.add(setActive);
            setActive(embeddedMountCount > 0);
            return () => embeddedListeners.delete(setActive);
          }, []);
          return active;
        }

        // Cross-component trigger to open Report Modal directly (e.g. from Error Toast "查看日志")
        const reportOpenListeners = new Set();
        function requestOpenReportTab(tab) {
          if (embeddedMountCount === 0 && !overlayState.open) {
            setOverlay({ open: true });
          }
          setTimeout(() => {
            for (const fn of reportOpenListeners) {
              try { fn(tab || "overview"); } catch { /* ignore */ }
            }
          }, 30);
        }

        /* ── Persistent Client Memory Caches (survive overlay collapse/reopen & tab switches) ── */
        const CLIENT_CACHE_MAX = 24;
        const clientTreeCache = new Map(); // sessionId -> { tree, fetchedAt }
        const clientViewCache = new Map(); // sessionId -> { pan, zoom, selectedItem, filter, viewMode }
        let clientMetaCache = { health: null, sessions: [], errors: [], fetchedAt: 0 };
        const errorLogListeners = new Set();

        function setSharedErrors(list) {
          const arr = Array.isArray(list) ? list.slice(0, 50) : [];
          clientMetaCache.errors = arr;
          for (const fn of errorLogListeners) {
            try { fn(arr); } catch { /* ignore */ }
          }
        }

        function mergeServerAndLocalErrors(serverList) {
          const out = [];
          const seen = new Set();
          for (const item of [...(serverList || []), ...(clientMetaCache.errors || [])]) {
            if (!item || !item.message) continue;
            const key = `${item.phase || ""}|${String(item.message).slice(0, 80)}|${Math.floor(Number(item.time || 0) / 5000)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(item);
          }
          out.sort((a, b) => Number(b.time || 0) - Number(a.time || 0));
          return out.slice(0, 50);
        }

        function recordClientError(entry, persistRemote = true) {
          const item = {
            id: `cl-err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            time: Date.now(),
            sessionId: String(entry?.sessionId || getActiveSessionId() || ""),
            sessionTitle: String(entry?.sessionTitle || ""),
            phase: String(entry?.phase || "客户端提示"),
            model: String(entry?.model || ""),
            reasoningEffort: String(entry?.reasoningEffort || ""),
            finishReason: String(entry?.finishReason || ""),
            message: String(entry?.message || "未知错误").slice(0, 800),
            rawPreview: String(entry?.rawPreview || "").slice(0, 1600),
          };
          setSharedErrors(mergeServerAndLocalErrors([item]));
          if (persistRemote) {
            apiJson("/errors", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(item),
            }).then((resp) => {
              if (Array.isArray(resp?.errors)) setSharedErrors(mergeServerAndLocalErrors(resp.errors));
            }).catch(() => { /* keep in memory even if Host unavailable */ });
          }
        }

        function putClientTreeCache(sid, rawTree) {
          if (!sid || !rawTree) return null;
          const processed = reclassifyHeuristicTreeIfNeeded(rawTree);
          if (clientTreeCache.has(sid)) clientTreeCache.delete(sid);
          clientTreeCache.set(sid, { tree: processed, fetchedAt: Date.now() });
          while (clientTreeCache.size > CLIENT_CACHE_MAX) {
            const oldest = clientTreeCache.keys().next().value;
            if (oldest === undefined) break;
            clientTreeCache.delete(oldest);
          }
          return processed;
        }

        function setOverlay(patch) {
          overlayState = Object.assign({}, overlayState, typeof patch === "function" ? patch(overlayState) : patch);
          saveUiPrefs(overlayState);
          for (const fn of overlayListeners) {
            try { fn(overlayState); } catch { /* ignore */ }
          }
        }

        let toastTimer = null;
        function dismissToast() {
          if (toastTimer) clearTimeout(toastTimer);
          toastTimer = null;
          setOverlay({ toast: null });
        }
        function showToast(text, kind, opts) {
          if (toastTimer) clearTimeout(toastTimer);
          const k = kind || "info";
          const msg = String(text || "");
          if (k === "err" && !opts?.skipLog) {
            recordClientError({
              phase: opts?.phase || "插件报错",
              message: msg,
              sessionTitle: opts?.sessionTitle || "",
              model: opts?.model || "",
              reasoningEffort: opts?.reasoningEffort || "",
            }, opts?.persistRemote !== false);
          }
          const duration = typeof opts?.durationMs === "number"
            ? opts.durationMs
            : (k === "err" ? 14000 : k === "warn" ? 6000 : 3400);
          setOverlay({
            toast: {
              text: msg,
              kind: k,
              actionLabel: opts?.actionLabel || (k === "err" ? "查看报错日志" : ""),
              actionTab: opts?.actionTab || (k === "err" ? "errors" : ""),
              ts: Date.now(),
            },
          });
          toastTimer = setTimeout(() => {
            setOverlay({ toast: null });
          }, duration);
        }

        function useOverlayState() {
          const [st, setSt] = useState(overlayState);
          useEffect(() => {
            overlayListeners.add(setSt);
            setSt(overlayState);
            return () => overlayListeners.delete(setSt);
          }, []);
          return st;
        }

        /* ── HTTP helper (supports both DSH cookie & standalone popout loopback token) ── */
        function getPopoutToken() {
          try {
            return String((typeof window !== "undefined" && window.__DIT_STANDALONE__ && window.__DIT_STANDALONE__.popToken) || "").trim();
          } catch {
            return "";
          }
        }
        function isStandaloneMode() {
          try {
            return Boolean(typeof window !== "undefined" && window.__DIT_STANDALONE__);
          } catch {
            return false;
          }
        }

        async function apiJson(subPath, init) {
          const url = new URL(API_BASE + subPath, window.location.origin).toString();
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 60000);
          try {
            const popTok = getPopoutToken();
            const mergedHeaders = Object.assign({}, (init && init.headers) || {});
            if (popTok) mergedHeaders["X-DIT-Popout-Token"] = popTok;
            const resp = await fetch(url, Object.assign({
              cache: "no-store",
              credentials: "same-origin",
              signal: ctrl.signal,
            }, init || {}, { headers: mergedHeaders }));
            const txt = await resp.text();
            let data = null;
            try { data = txt ? JSON.parse(txt) : null; } catch {
              throw new Error(resp.status + " non-JSON: " + txt.slice(0, 120));
            }
            if (!resp.ok) {
              throw new Error((data && (data.error || data.message)) || (resp.status + " " + resp.statusText));
            }
            return data;
          } finally {
            clearTimeout(timer);
          }
        }

        let standaloneBridgeSessions = [];
        let standaloneBridgeActiveSid = "";
        const bridgeStateListeners = new Set();

        async function syncHostBridgeState(activeSidOverride) {
          if (isStandaloneMode()) return;
          try {
            const activeSid = activeSidOverride || getActiveSessionId() || "";
            const { ordered } = readClientSessionCatalog();
            const compact = ordered.slice(0, 80).map((s) => ({
              sessionId: s.sessionId,
              title: s.title,
              cwd: s.cwd,
              updatedAt: s.updatedAt,
            }));
            await apiJson("/bridge/state", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                activeSessionId: activeSid,
                sessions: compact,
                theme: detectLightTheme() ? "light" : "dark",
              }),
            });
          } catch { /* non-fatal */ }
        }

        let activePipWindow = null;
        async function openScreenPopout(currentSid) {
          const sid = currentSid || getActiveSessionId() || "";
          const theme = detectLightTheme() ? "light" : "dark";
          await syncHostBridgeState(sid);

          // 1. Web browser with Document Picture-in-Picture (true OS Always-On-Top over ALL apps!)
          if (!SURFACE.isElectron && typeof window !== "undefined" && window.documentPictureInPicture && typeof window.documentPictureInPicture.requestWindow === "function") {
            try {
              if (activePipWindow && !activePipWindow.closed) {
                activePipWindow.focus();
                return true;
              }
              const pipWin = await window.documentPictureInPicture.requestWindow({ width: 1040, height: 580 });
              activePipWindow = pipWin;
              pipWin.document.title = "原意进程树 · 跨屏置顶浮窗";
              pipWin.document.body.style.margin = "0";
              pipWin.document.body.style.overflow = "hidden";
              pipWin.document.body.style.background = theme === "light" ? "#f8fafc" : "#14161c";
              const iframe = pipWin.document.createElement("iframe");
              const q = new URLSearchParams();
              if (sid) q.set("sessionId", sid);
              q.set("theme", theme);
              q.set("pip", "1");
              iframe.src = new URL(API_BASE + "/standalone?" + q.toString(), window.location.origin).toString();
              iframe.style.cssText = "border:0;width:100vw;height:100vh;display:block;";
              iframe.setAttribute("allow", "fullscreen; clipboard-write");
              pipWin.document.body.appendChild(iframe);
              setOverlay({ open: false });
              showToast("已弹出系统级始终置顶浮窗（可在整个电脑屏幕自由拖动）", "ok");
              return true;
            } catch { /* fall through to Desktop / popup */ }
          }

          // 2. Desktop Electron (Windows / macOS / Linux): spawn native toolbar-free `--app` OS window via Host
          if (SURFACE.isElectron) {
            try {
              const resp = await apiJson("/popout", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  sessionId: sid,
                  theme,
                  width: 1120,
                  height: 660,
                  alwaysOnTop: pluginSettings.popoutAlwaysOnTop !== false,
                }),
              });
              if (resp && resp.launched) {
                setOverlay({ open: false });
                showToast(
                  resp.topmostSupported
                    ? `已拉起跨屏独立浮窗（${resp.browser || "独立窗口"}，已默认置顶，可在全屏/副屏自由拖拽并一键引用回 DSH）`
                    : `已拉起跨屏独立窗口（${resp.browser || "独立窗口"}，可在整个屏幕/副屏自由拖拽并一键引用回 DSH）`,
                  "ok",
                  { durationMs: 5500 }
                );
                return true;
              }
              throw new Error(resp?.error || "无法拉起独立浮窗");
            } catch (e) {
              const rawMsg = String(e?.message || e);
              if (/unknown route:\s*POST\s+\/popout|404\b/i.test(rawMsg)) {
                const runningVer = clientMetaCache.health?.version || "旧版本";
                showToast(
                  `跨屏浮窗需要重启一次 DeepSeek Harness 以加载新版插件后端（当前后端为 ${runningVer}，仅刷新界面不会重载插件 Node 后端路由）。完全重启 DSH 后即可正常使用。`,
                  "err",
                  { phase: "需重启 DSH 加载新路由", durationMs: 16000 }
                );
              } else {
                showToast("拉起跨屏浮窗失败：" + rawMsg, "err");
              }
              return false;
            }
          }

          // 3. Fallback for browsers without Document PiP (Firefox / Safari): standard OS popup window
          try {
            const q = new URLSearchParams();
            if (sid) q.set("sessionId", sid);
            q.set("theme", theme);
            const url = new URL(API_BASE + "/standalone?" + q.toString(), window.location.origin).toString();
            const w = window.open(url, "dsh-intent-tree-popout", "popup=yes,width=1120,height=660,resizable=yes");
            if (w) {
              setOverlay({ open: false });
              showToast("已打开跨屏独立浮窗（可拖出主窗口到屏幕任意位置）", "ok");
              return true;
            }
            showToast("浏览器拦截了独立弹窗，请在地址栏允许弹窗后重试", "warn");
            return false;
          } catch (e) {
            showToast("打开跨屏浮窗失败：" + String(e?.message || e), "err");
            return false;
          }
        }

        /* ── Active Session & Composer Bridge (verified on DSH 0.2.x & 0.3.0-rc.2) ── */
        let latestSlotSessionId = "";
        const latestSessionInputActions = new Map(); // sessionId -> DSH 0.3.0+ slot inputActions

        function useResolvedTheme(useThemeProp) {
          let scheme = "";
          if (typeof useThemeProp === "function") {
            try {
              scheme = String(useThemeProp((snap) => snap && snap.active && snap.active.colorScheme) || "").toLowerCase();
            } catch { /* fallback to DOM detection */ }
          }
          if (scheme === "light" || scheme === "dark") return scheme;
          return detectLightTheme() ? "light" : "dark";
        }

        function getActiveSessionId() {
          if (standaloneBridgeActiveSid) return standaloneBridgeActiveSid;
          try {
            const sel = hostWorkspace && hostWorkspace.selection && typeof hostWorkspace.selection.getSnapshot === "function"
              ? hostWorkspace.selection.getSnapshot()
              : null;
            if (sel && typeof sel.sessionId === "string" && sel.sessionId) return sel.sessionId;
          } catch { /* ignore */ }
          try {
            const snap = hostSessions && hostSessions.list && typeof hostSessions.list.getSnapshot === "function"
              ? hostSessions.list.getSnapshot()
              : null;
            if (snap && typeof snap.current === "string" && snap.current) return snap.current;
          } catch { /* ignore */ }
          if (latestSlotSessionId) return latestSlotSessionId;
          try {
            const sp = typeof window !== "undefined" && window.location && window.location.search
              ? new URLSearchParams(window.location.search).get("sessionId")
              : "";
            if (sp) return sp;
          } catch { /* ignore */ }
          try {
            const bootSid = typeof window !== "undefined" && window.__DIT_STANDALONE__ && window.__DIT_STANDALONE__.sessionId;
            if (bootSid) return String(bootSid);
          } catch { /* ignore */ }
          try {
            const m = String(window.location.pathname || window.location.hash || "").match(/session-[a-zA-Z0-9_-]+/);
            if (m) return m[0];
          } catch { /* ignore */ }
          return "";
        }

        /**
         * Read real session titles directly from DSH Client SessionController (`ctx.sessions.list`),
         * or from the live SSE bridge in standalone screen-wide popout mode.
         */
        function readClientSessionCatalog() {
          const byId = new Map();
          const ordered = [];
          if (Array.isArray(standaloneBridgeSessions) && standaloneBridgeSessions.length > 0 && !hostSessions) {
            for (const row of standaloneBridgeSessions) {
              if (!row || !row.sessionId) continue;
              const item = {
                sessionId: String(row.sessionId),
                title: String(row.title || ""),
                cwd: String(row.cwd || ""),
                origin: "user",
                blank: false,
                updatedAt: Number(row.updatedAt || 0),
                running: false,
              };
              byId.set(item.sessionId, item);
              ordered.push(item);
            }
            return { byId, ordered };
          }
          try {
            const snap = hostSessions && hostSessions.list && typeof hostSessions.list.getSnapshot === "function"
              ? hostSessions.list.getSnapshot()
              : null;
            if (!snap || !snap.byId) return { byId, ordered };
            const ids = Array.isArray(snap.ids) && snap.ids.length > 0 ? snap.ids : Object.keys(snap.byId);
            const projs = snap.projectionsBySession || {};
            for (const id of ids) {
              const row = snap.byId[id];
              if (!row) continue;
              const projTitle = (row.projectionValues && typeof row.projectionValues.title === "string" && row.projectionValues.title.trim())
                || (projs[id] && projs[id].values && typeof projs[id].values.title === "string" && projs[id].values.title.trim())
                || "";
              const realTitle = (typeof row.title === "string" && row.title.trim())
                || projTitle
                || (typeof row.displayTitle === "string" && row.displayTitle.trim())
                || "";
              const item = {
                sessionId: String(id),
                title: realTitle,
                cwd: String(row.cwd || ""),
                origin: row.origin || "user",
                blank: Boolean(row.blank),
                updatedAt: Number(row.updatedAt || 0),
                running: Boolean(row.running),
              };
              byId.set(item.sessionId, item);
              if (item.origin !== "subagent" && !item.blank) {
                ordered.push(item);
              }
            }
          } catch { /* ignore */ }
          return { byId, ordered };
        }

        function mergeSessionLists(apiSessions, activeSid) {
          const { byId: clientById, ordered: clientOrdered } = readClientSessionCatalog();
          const mergedMap = new Map();

          // Start from DSH client's authoritative sidebar list (already has real titles & activity order)
          for (const c of clientOrdered) {
            mergedMap.set(c.sessionId, Object.assign({
              cachedLlmNodes: 0,
              cachedTotalNodes: 0,
              cachedCompactions: 0,
            }, c));
          }

          // Enrich with Host API stats (cached compaction counts / LLM node counts) and any extra sessions
          for (const s of (apiSessions || [])) {
            if (!s || !s.sessionId) continue;
            if (s.origin === "subagent") continue;
            const c = clientById.get(s.sessionId);
            if (c && c.blank && s.sessionId !== activeSid) continue;
            const wsName = String(s.workspaceName || "").trim();
            const apiTitleLooksLikeWorkspace = !s.title || s.title === s.sessionId || (wsName && s.title === wsName);
            const bestTitle = (c && c.title && (!wsName || c.title !== wsName))
              ? c.title
              : (!apiTitleLooksLikeWorkspace ? s.title : ((c && c.title) || s.title || s.sessionId));

            const prev = mergedMap.get(s.sessionId) || {};
            mergedMap.set(s.sessionId, Object.assign({}, prev, s, {
              title: bestTitle,
              updatedAt: Math.max(Number(prev.updatedAt || 0), Number(s.updatedAt || 0)),
            }));
          }

          const arr = Array.from(mergedMap.values());
          arr.sort((a, b) => {
            if (a.sessionId === activeSid) return -1;
            if (b.sessionId === activeSid) return 1;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
          });
          return arr;
        }

        function getConversationInput(sessionId) {
          if (!sessionId) return null;
          // 1. DSH 0.3.0+ standard slot prop `inputActions` captured from active session slots
          const slotActions = latestSessionInputActions.get(sessionId);
          if (slotActions && (typeof slotActions.insertQuote === "function" || typeof slotActions.setDraft === "function")) {
            return slotActions;
          }
          try {
            const conv = hostConversation || (hostCtx && typeof hostCtx.get === "function" ? hostCtx.get("conversation") : null);
            const input = conv && conv.input;
            if (!input) return null;
            // 2. DSH 0.3.0+ canonical scoped resolver `conversation.input.for(actx)`
            const sess = hostSessions || (hostCtx && typeof hostCtx.get === "function" ? hostCtx.get("sessions") : null);
            const actx = sess && typeof sess.scope === "function" ? sess.scope(sessionId) : null;
            if (actx && typeof input.for === "function") {
              try {
                const scoped = input.for(actx);
                if (scoped) return scoped;
              } catch { /* fallback below */ }
            }
            // 3. DSH 0.2.x direct shell lookup `conversation.input.shell(sessionId)`
            if (typeof input.shell === "function") {
              try {
                const sh = input.shell(sessionId);
                if (sh) return sh;
              } catch { /* not retained yet */ }
            }
          } catch { /* ignore */ }
          return null;
        }

        /**
         * Inject summarized node text into the CURRENT active conversation composer.
         * mode: "quote" (native atomic quote chip) | "draft" (append plain markdown text) | "copy"
         */
        async function releaseToCurrentSession(text, summaryLabel, mode) {
          const payload = String(text || "").trim();
          if (!payload) return false;

          if (mode === "copy") {
            try {
              await navigator.clipboard.writeText(payload);
              showToast("已复制到剪贴板", "ok");
              return true;
            } catch {
              showToast("复制失败，请手动选中复制", "err");
              return false;
            }
          }

          const targetSid = getActiveSessionId();

          // Standalone screen-wide popout window: relay quote/draft release straight back into DSH main window via SSE bridge!
          if (isStandaloneMode()) {
            try {
              const resp = await apiJson("/bridge/release", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ text: payload, summary: String(summaryLabel || ""), targetMode: mode }),
              });
              if (resp && resp.delivered > 0) {
                showToast(mode === "quote" ? "已跨窗插入引用块到 DSH 当前对话" : "已跨窗写入 DSH 当前输入框", "ok");
                return true;
              }
            } catch { /* fall through to clipboard */ }
            try {
              await navigator.clipboard.writeText(payload);
              showToast("未检测到在线的 DSH 主窗口，已复制到剪贴板（Ctrl+V 粘贴）", "warn");
              return true;
            } catch {
              showToast("跨窗传递失败且剪贴板不可用，请切换到 DSH 主窗口", "err");
              return false;
            }
          }

          const input = getConversationInput(targetSid);

          if (mode === "quote" && input && typeof input.insertQuote === "function") {
            try {
              const quoteLabel = summaryLabel ? String(summaryLabel).slice(0, 64) : "";
              const quoteSummary = quoteLabel ? { label: quoteLabel, title: quoteLabel, body: payload } : undefined;
              const ok = input.insertQuote(payload, quoteSummary);
              if (ok) {
                try { if (typeof input.focus === "function") input.focus(); } catch { /* ignore */ }
                showToast("已以引用块插入当前会话输入框", "ok");
                return true;
              }
            } catch { /* fall through to draft */ }
          }

          if (input && typeof input.setDraft === "function") {
            try {
              let existing = "";
              try {
                existing = String((input.state && typeof input.state.getSnapshot === "function" && input.state.getSnapshot()?.draft) || "");
              } catch { /* ignore */ }
              const merged = existing.trim()
                ? existing.replace(/\s+$/, "") + "\n\n" + payload + "\n"
                : payload + "\n";
              input.setDraft(merged);
              try { if (typeof input.focus === "function") input.focus(); } catch { /* ignore */ }
              showToast("已释放概括到当前会话输入框", "ok");
              return true;
            } catch { /* fall through to DOM */ }
          }

          // DOM Lexical paste fallback
          try {
            const editor = document.querySelector("[data-composer-card] [contenteditable='true'], [data-composer-seat] [contenteditable='true'], [contenteditable='true'][role='textbox']");
            if (editor) {
              editor.focus();
              const dt = new DataTransfer();
              dt.setData("text/plain", payload + "\n");
              editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
              showToast("已注入当前会话输入框", "ok");
              return true;
            }
          } catch { /* ignore */ }

          // Final fallback: clipboard
          try {
            await navigator.clipboard.writeText(payload);
            showToast("当前页面未检测到输入框，已自动复制到剪贴板（Ctrl+V 粘贴）", "warn");
            return true;
          } catch {
            showToast("未能定位当前输入框，请切换到会话窗口后重试", "err");
            return false;
          }
        }

        /* ── Format structured recall text for 1 or N selected nodes ── */
        function formatNodeRecall(node, sessionTitle) {
          const branchTag = node.branch === "main" ? "主线" : ("支线:" + (node.branchTopic || "探索"));
          const statusLabel = STATUS_META[node.status]?.label || node.status;
          const lines = [
            `【回溯引用 · Turn #${node.turn} (${branchTag} · ${statusLabel} ${node.completion}%)】${node.title}`,
            `- 本轮原始任务：${node.userTask}`,
            `- 已完成产出：${node.didWhat}`,
            `- 与主线关系：${node.mainlineRelation || (node.branch === "main" ? "核心主线" : "支线辅助")}`,
          ];
          if (Array.isArray(node.openIssues) && node.openIssues.length > 0) {
            lines.push(`- 待解决问题：${node.openIssues.join("；")}`);
          }
          if (sessionTitle) {
            lines.push(`（来源会话：${sessionTitle}）`);
          }
          return lines.join("\n");
        }

        function formatBatchRecall(nodes, tree) {
          if (nodes.length === 1) return formatNodeRecall(nodes[0], "");
          const header = [
            `【会话进程树 · 关键轮次原意回溯（共 ${nodes.length} 轮）】`,
            tree && tree.mainlineGoal ? `项目主线目标：${tree.mainlineGoal}` : "",
            "",
          ].filter(Boolean);
          for (const n of nodes) {
            header.push(formatNodeRecall(n, ""));
            header.push("");
          }
          header.push("请结合以上原始任务与未决事项继续推进，勿偏离原意。");
          return header.join("\n");
        }

        /* ── Visual Metadata ── */
        const STATUS_META = {
          done: { label: "已完成", color: "#10b981", bg: "rgba(16,185,129,0.14)" },
          partial: { label: "推进中", color: "#3b82f6", bg: "rgba(59,130,246,0.14)" },
          blocked: { label: "阻塞/报错", color: "#ef4444", bg: "rgba(239,68,68,0.14)" },
          aborted: { label: "已中断", color: "#f59e0b", bg: "rgba(245,158,11,0.14)" },
          exploring: { label: "支线探索", color: "#8b5cf6", bg: "rgba(139,92,246,0.14)" },
        };

        function formatTokens(n) {
          const num = Number(n || 0);
          if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
          if (num >= 1000) return (num / 1000).toFixed(1) + "k";
          return String(num);
        }

        function formatTime(ms) {
          if (!ms) return "";
          try {
            const d = new Date(ms);
            const pad = (x) => String(x).padStart(2, "0");
            return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
          } catch { return ""; }
        }

        function formatDurationMs(ms) {
          const totalSec = Math.max(0, Math.round(Number(ms || 0) / 1000));
          if (totalSec <= 0) return "";
          if (totalSec < 60) return `${totalSec}秒`;
          const mins = Math.floor(totalSec / 60);
          if (mins < 60) return `${mins}分`;
          const hrs = Math.floor(mins / 60);
          const remMin = mins % 60;
          if (hrs < 24) return remMin > 0 ? `${hrs}小时${remMin}分` : `${hrs}小时`;
          const days = Math.floor(hrs / 24);
          return `${days}天${hrs % 24}小时`;
        }

        /* ── Deterministic 2D Workflow Tree Layout (Horizontal & Vertical Modes) ── */
        const CARD_W = 236;
        const CARD_H = 122;
        const COMPACT_W = 166;
        const COMPACT_H = 92;
        const COMPACT_V_W = 216;
        const COMPACT_V_H = 82;
        const GAP_X = 48;
        const GAP_Y = 36;
        const LANE_H = 158;
        const COL_W = 276;
        const PAD_X = 36;
        const PAD_Y = 34;
        const V_PAD_X = 20;
        const V_PAD_Y = 42;

        function computeWorkflowLayout(nodes, compactions, showPrunes, direction) {
          const dir = direction === "vertical" ? "vertical" : "horizontal";
          const items = []; // { kind: 'node' | 'compaction', id, x, y, w, h, lane, data }
          const edges = []; // { id, fromX, fromY, toX, toY, kind: 'main' | 'side' | 'compact', fromBottom?, fromRight?, vertical? }

          const visibleCompactions = (compactions || []).filter((c) => showPrunes || c.kind === "summary");
          const compactionsAfterTurn = new Map();
          for (const c of visibleCompactions) {
            const k = Number(c.afterTurn || 0);
            if (!compactionsAfterTurn.has(k)) compactionsAfterTurn.set(k, []);
            compactionsAfterTurn.get(k).push(c);
          }

          if (dir === "vertical") {
            const nodePos = new Map(); // turn -> { x, y, w, h, lane }
            const colBottomY = [V_PAD_Y]; // col 0 = main spine, col >= 1 = side columns
            let prevMainItem = null;
            let cursorY = V_PAD_Y;

            const preComps = compactionsAfterTurn.get(0) || [];
            for (const c of preComps) {
              const cx = V_PAD_X + Math.round((CARD_W - COMPACT_V_W) / 2);
              const cy = cursorY;
              const item = { kind: "compaction", id: "c:" + c.compactionId, x: cx, y: cy, w: COMPACT_V_W, h: COMPACT_V_H, lane: 0, data: c };
              items.push(item);
              cursorY = cy + COMPACT_V_H + GAP_Y;
              colBottomY[0] = cursorY;
              prevMainItem = item;
            }

            for (const n of (nodes || [])) {
              const isMain = n.branch === "main";
              if (isMain) {
                const x = V_PAD_X;
                const y = Math.max(cursorY, colBottomY[0]);
                const item = { kind: "node", id: "t:" + n.turn, x, y, w: CARD_W, h: CARD_H, lane: 0, data: n };
                items.push(item);
                nodePos.set(n.turn, item);

                if (prevMainItem) {
                  edges.push({
                    id: `e:${prevMainItem.id}->${item.id}`,
                    fromX: prevMainItem.x + prevMainItem.w / 2,
                    fromY: prevMainItem.y + prevMainItem.h,
                    toX: item.x + item.w / 2,
                    toY: item.y,
                    kind: prevMainItem.kind === "compaction" ? "compact" : "main",
                    vertical: true,
                  });
                }

                cursorY = y + CARD_H + GAP_Y;
                colBottomY[0] = cursorY;
                prevMainItem = item;
              } else {
                const parentItem = (n.parentTurn !== null && nodePos.get(n.parentTurn)) || prevMainItem;
                const idealY = parentItem
                  ? (parentItem.lane === 0 ? parentItem.y + 18 : parentItem.y + parentItem.h + GAP_Y)
                  : cursorY;

                let chosenCol = 1;
                if (parentItem && parentItem.lane >= 1) {
                  const pCol = parentItem.lane;
                  if ((colBottomY[pCol] || V_PAD_Y) <= idealY + 4) {
                    chosenCol = pCol;
                  } else {
                    chosenCol = pCol + 1;
                  }
                } else {
                  while (chosenCol < colBottomY.length && (colBottomY[chosenCol] || V_PAD_Y) > idealY - 8) {
                    chosenCol += 1;
                  }
                }

                const x = V_PAD_X + chosenCol * COL_W;
                const y = Math.max(idealY, colBottomY[chosenCol] || V_PAD_Y);
                const item = { kind: "node", id: "t:" + n.turn, x, y, w: CARD_W, h: CARD_H, lane: chosenCol, data: n };
                items.push(item);
                nodePos.set(n.turn, item);
                colBottomY[chosenCol] = y + CARD_H + GAP_Y;

                if (parentItem) {
                  const fromRight = parentItem.lane < chosenCol;
                  edges.push({
                    id: `e:${parentItem.id}->${item.id}`,
                    fromX: fromRight ? parentItem.x + parentItem.w : parentItem.x + parentItem.w / 2,
                    fromY: fromRight ? parentItem.y + Math.round(parentItem.h * 0.44) : parentItem.y + parentItem.h,
                    toX: fromRight ? item.x : item.x + item.w / 2,
                    toY: fromRight ? item.y + Math.round(item.h * 0.44) : item.y,
                    kind: "side",
                    vertical: true,
                    fromRight,
                  });
                }
              }

              const comps = compactionsAfterTurn.get(n.turn) || [];
              for (const c of comps) {
                const cx = V_PAD_X + Math.round((CARD_W - COMPACT_V_W) / 2);
                const cy = Math.max(cursorY, colBottomY[0]);
                const cItem = { kind: "compaction", id: "c:" + c.compactionId, x: cx, y: cy, w: COMPACT_V_W, h: COMPACT_V_H, lane: 0, data: c };
                items.push(cItem);
                if (prevMainItem) {
                  edges.push({
                    id: `e:${prevMainItem.id}->${cItem.id}`,
                    fromX: prevMainItem.x + prevMainItem.w / 2,
                    fromY: prevMainItem.y + prevMainItem.h,
                    toX: cItem.x + cItem.w / 2,
                    toY: cItem.y,
                    kind: "compact",
                    vertical: true,
                  });
                }
                cursorY = cy + COMPACT_V_H + GAP_Y;
                colBottomY[0] = cursorY;
                prevMainItem = cItem;
              }
            }

            let maxX = 360;
            let maxY = 480;
            for (const it of items) {
              if (it.x + it.w + V_PAD_X + 16 > maxX) maxX = it.x + it.w + V_PAD_X + 16;
              if (it.y + it.h + V_PAD_Y + 24 > maxY) maxY = it.y + it.h + V_PAD_Y + 24;
            }

            return {
              items,
              edges,
              width: maxX,
              height: maxY,
              laneCount: Math.max(1, colBottomY.length),
              direction: "vertical",
            };
          }

          const nodePos = new Map(); // turn -> { x, y, w, h, lane }
          // Track rightmost occupied x per side lane to prevent any overlap
          const laneRightX = [PAD_X]; // lane 0 = main spine

          let prevMainItem = null;
          let cursorX = PAD_X;

          // Attach any compactions that occurred before turn 1
          const preComps = compactionsAfterTurn.get(0) || [];
          for (const c of preComps) {
            const cx = cursorX;
            const cy = PAD_Y + Math.round((CARD_H - COMPACT_H) / 2);
            const item = { kind: "compaction", id: "c:" + c.compactionId, x: cx, y: cy, w: COMPACT_W, h: COMPACT_H, lane: 0, data: c };
            items.push(item);
            cursorX = cx + COMPACT_W + GAP_X;
            laneRightX[0] = cursorX;
            prevMainItem = item;
          }

          for (const n of (nodes || [])) {
            const isMain = n.branch === "main";
            if (isMain) {
              const x = Math.max(cursorX, laneRightX[0]);
              const y = PAD_Y;
              const item = { kind: "node", id: "t:" + n.turn, x, y, w: CARD_W, h: CARD_H, lane: 0, data: n };
              items.push(item);
              nodePos.set(n.turn, item);

              if (prevMainItem) {
                edges.push({
                  id: `e:${prevMainItem.id}->${item.id}`,
                  fromX: prevMainItem.x + prevMainItem.w,
                  fromY: prevMainItem.y + prevMainItem.h / 2,
                  toX: item.x,
                  toY: item.y + item.h / 2,
                  kind: prevMainItem.kind === "compaction" ? "compact" : "main",
                });
              }

              cursorX = x + CARD_W + GAP_X;
              laneRightX[0] = cursorX;
              prevMainItem = item;
            } else {
              // Side branch: anchor near its parentTurn on the lowest available side lane >= 1
              const parentItem = (n.parentTurn !== null && nodePos.get(n.parentTurn)) || prevMainItem;
              const idealX = parentItem
                ? (parentItem.lane === 0 ? parentItem.x + 28 : parentItem.x + parentItem.w + GAP_X)
                : cursorX;

              // Prefer continuing same lane if parent is already a side node and space is free
              let chosenLane = 1;
              if (parentItem && parentItem.lane >= 1) {
                const pLane = parentItem.lane;
                if ((laneRightX[pLane] || PAD_X) <= idealX + 4) {
                  chosenLane = pLane;
                } else {
                  chosenLane = pLane + 1;
                }
              } else {
                // Find first lane >= 1 that does not collide at idealX
                while (chosenLane < laneRightX.length && (laneRightX[chosenLane] || PAD_X) > idealX - 8) {
                  chosenLane += 1;
                }
              }

              const x = Math.max(idealX, laneRightX[chosenLane] || PAD_X);
              const y = PAD_Y + chosenLane * LANE_H;
              const item = { kind: "node", id: "t:" + n.turn, x, y, w: CARD_W, h: CARD_H, lane: chosenLane, data: n };
              items.push(item);
              nodePos.set(n.turn, item);
              laneRightX[chosenLane] = x + CARD_W + GAP_X;

              if (parentItem) {
                const fromBottom = parentItem.lane < chosenLane;
                edges.push({
                  id: `e:${parentItem.id}->${item.id}`,
                  fromX: fromBottom ? parentItem.x + parentItem.w * 0.45 : parentItem.x + parentItem.w,
                  fromY: fromBottom ? parentItem.y + parentItem.h : parentItem.y + parentItem.h / 2,
                  toX: item.x,
                  toY: item.y + item.h / 2,
                  kind: "side",
                  fromBottom,
                });
              }
            }

            // Place any compaction markers immediately after this turn on the main spine
            const comps = compactionsAfterTurn.get(n.turn) || [];
            for (const c of comps) {
              const cx = Math.max(cursorX, laneRightX[0]);
              const cy = PAD_Y + Math.round((CARD_H - COMPACT_H) / 2);
              const cItem = { kind: "compaction", id: "c:" + c.compactionId, x: cx, y: cy, w: COMPACT_W, h: COMPACT_H, lane: 0, data: c };
              items.push(cItem);
              if (prevMainItem) {
                edges.push({
                  id: `e:${prevMainItem.id}->${cItem.id}`,
                  fromX: prevMainItem.x + prevMainItem.w,
                  fromY: prevMainItem.y + prevMainItem.h / 2,
                  toX: cItem.x,
                  toY: cItem.y + cItem.h / 2,
                  kind: "compact",
                });
              }
              cursorX = cx + COMPACT_W + GAP_X;
              laneRightX[0] = cursorX;
              prevMainItem = cItem;
            }
          }

          let maxX = 640;
          let maxY = 260;
          for (const it of items) {
            if (it.x + it.w + PAD_X > maxX) maxX = it.x + it.w + PAD_X;
            if (it.y + it.h + PAD_Y > maxY) maxY = it.y + it.h + PAD_Y;
          }

          return {
            items,
            edges,
            width: maxX,
            height: maxY,
            laneCount: Math.max(1, laneRightX.length),
            direction: "horizontal",
          };
        }

        function bezierPath(e) {
          if (e.fromRight) {
            const dx = Math.max(24, (e.toX - e.fromX) * 0.52);
            return `M ${e.fromX} ${e.fromY} C ${e.fromX + dx} ${e.fromY}, ${e.toX - dx} ${e.toY}, ${e.toX} ${e.toY}`;
          }
          if (e.vertical) {
            const dy = Math.max(20, (e.toY - e.fromY) * 0.5);
            return `M ${e.fromX} ${e.fromY} C ${e.fromX} ${e.fromY + dy}, ${e.toX} ${e.toY - dy}, ${e.toX} ${e.toY}`;
          }
          if (e.fromBottom) {
            const dy = Math.max(24, (e.toY - e.fromY) * 0.55);
            return `M ${e.fromX} ${e.fromY} C ${e.fromX} ${e.fromY + dy}, ${e.toX - 36} ${e.toY}, ${e.toX} ${e.toY}`;
          }
          const dx = Math.max(22, (e.toX - e.fromX) * 0.5);
          return `M ${e.fromX} ${e.fromY} C ${e.fromX + dx} ${e.fromY}, ${e.toX - dx} ${e.toY}, ${e.toX} ${e.toY}`;
        }

        /* ── Client-Side Content-Aware Main/Side Fallback Classifier ──
           Ensures instant main/side separation even before DSH Host restarts
           when an older Host returned all heuristic nodes as main (sideTurns === 0). */
        const CL_STOP = new Set([
          "一下", "一个", "这个", "那个", "什么", "怎么", "可以", "帮我", "需要", "已经", "现在",
          "但是", "如果", "因为", "所以", "然后", "或者", "以及", "关于", "进行", "使用", "问题",
          "调用", "工具", "文件", "内容", "继续", "项目", "当前", "完成", "开始", "处理", "结果",
          "本地", "我们", "你的", "我的", "根据", "包括", "相关", "所有", "部分", "直接", "目前",
          "run_code", "read_file", "write_file", "edit_file", "bash", "pwsh", "tool", "file",
        ]);
        const CL_SIDE_RULES = [
          { topic: "临时问答", penalty: 36, re: /^(顺便|另外|插一句|问一下|先问个|题外话|岔开|临时|顺带|by the way|btw|quick question|aside)/i },
          { topic: "进度审计", penalty: 24, re: /(状态总?报告|盘点|回顾每轮|读取每轮|梳理.*进度|总结.*轨迹|检查一下.*漏了|查漏补缺|复盘|审计|status report|recap)/i },
          { topic: "环境配置", penalty: 26, re: /(代理|proxy|环境变量|端口|安装插件|插件|pip|npm|pnpm|brew|conda|docker|cuda|显存|cookie|登录|账号|订阅|token.*耗|config)/i },
          { topic: "资料检索", penalty: 22, re: /(帮我找|搜一下|查一下|网上找|参考图|参考视频|参考资料|下载.*资料|找.*素材|素材清单|官方文档|search for|look up)/i },
          { topic: "方案探讨", penalty: 18, re: /(我想了一下|有个想法|探讨|对比一下|哪种方案|你觉得.*好不好|可行吗|要不要试试|分工|compare|trade-?off|brainstorm)/i },
          { topic: "排错调试", penalty: 16, re: /(为什么.*打不开|怎么.*报错|黑屏|白屏|卡死了|连不上|超时|timeout|403|404|502|503|exception|traceback)/i },
        ];
        const CL_TOPIC_DETECT = [
          { topic: "进度审计", re: /(状态总?报告|盘点|回顾每轮|读取每轮|梳理.*进度|总结.*轨迹|复盘|审计|status|recap)/i },
          { topic: "环境配置", re: /(代理|proxy|环境变量|端口|安装插件|插件|docker|brew|npm|pnpm|pip|cookie|账号|订阅|env)/i },
          { topic: "资料检索", re: /(帮我找|搜一下|查一下|参考图|参考视频|参考资料|素材|检索|文档|docs|research)/i },
          { topic: "方案探讨", re: /(我想了一下|有个想法|探讨|对比一下|哪种方案|你觉得|可行吗|分工|architecture|design)/i },
          { topic: "排错调试", re: /(报错|失败|打不开|黑屏|白屏|卡死|连不上|超时|timeout|bug|debug|error|403|404|502|503)/i },
          { topic: "视觉与建模", re: /(地图|场景|建筑|三维|3d|模型|blender|贴图|材质|渲染|ui|样式|布局|动画)/i },
          { topic: "内容与创作", re: /(文案|生图|提示词|prompt|分镜|画风|视频|音频|音乐|写作|大纲|章节)/i },
          { topic: "代码与测试", re: /(脚本|函数|接口|api|组件|前端|后端|数据库|测试|unit test|github|仓库|ci)/i },
        ];
        const CL_MAIN_RE = /(继续本项目|继续推进|继续修复|继续完善|继续处理|按计划|主线|重置|重构|实现|编写|修改|修复.*(?:bug|测试|问题|失败)|生成.*场景|构建|渲染|部署|验收|单元测试|合并|提交)/i;

        function clTokenize(text) {
          const tf = new Map();
          const low = String(text || "").toLowerCase();
          for (const w of (low.match(/[a-z][a-z0-9_.-]{2,}/g) || [])) {
            if (!CL_STOP.has(w)) tf.set(w, (tf.get(w) || 0) + 1);
          }
          for (const run of (low.match(/[\u4e00-\u9fff]{2,}/g) || [])) {
            if (run.length <= 4) {
              if (!CL_STOP.has(run)) tf.set(run, (tf.get(run) || 0) + 1);
            } else {
              for (let i = 0; i <= run.length - 2; i += 1) {
                const bi = run.slice(i, i + 2);
                if (!CL_STOP.has(bi)) tf.set(bi, (tf.get(bi) || 0) + 1);
              }
            }
          }
          return tf;
        }
        function clCosine(a, b) {
          if (!a || !b || !a.size || !b.size) return 0;
          let dot = 0, na = 0, nb = 0;
          for (const [k, va] of a) { na += va * va; const vb = b.get(k); if (vb) dot += va * vb; }
          for (const vb of b.values()) nb += vb * vb;
          return (na && nb) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
        }
        function reclassifyHeuristicTreeIfNeeded(rawTree) {
          if (!rawTree || !Array.isArray(rawTree.nodes)) return rawTree;
          const nodes = rawTree.nodes;
          const N = nodes.length;
          if (N < 6) return rawTree;
          const hasLlm = nodes.some((n) => n.source === "llm" || n.manualEdit);
          const existingSide = nodes.filter((n) => n.branch === "side").length;
          if (hasLlm || existingSide > 0) return rawTree;

          const tfs = nodes.map((n) => clTokenize(`${n.userTask || n.title || ""}\n${n.userTask || ""}\n${String(n.didWhat || "").slice(0, 180)}`));
          const df = new Map();
          for (const tf of tfs) for (const k of tf.keys()) df.set(k, (df.get(k) || 0) + 1);
          const idf = new Map();
          for (const [k, c] of df) idf.set(k, (N >= 12 && c / N > 0.6) ? 0.15 : (Math.log((N + 1) / (c + 0.5)) + 0.5));
          const toVec = (tf) => {
            const v = new Map();
            for (const [k, f] of tf) { const w = (1 + Math.log(f)) * (idf.get(k) ?? 1.2); if (w > 0.05) v.set(k, w); }
            return v;
          };
          const vecs = tfs.map(toVec);
          const centroid = new Map();
          const addC = (v, wt) => { for (const [k, val] of v) centroid.set(k, (centroid.get(k) || 0) + val * wt); };
          if (rawTree.lockMainline && rawTree.mainlineGoal) addC(toVec(clTokenize(rawTree.mainlineGoal)), 4.0);

          const sideHits = nodes.map((n) => {
            const p = String(n.userTask || n.title || "").trim();
            for (const r of CL_SIDE_RULES) if (r.re.test(p)) return r;
            return null;
          });
          for (let i = 0; i < N; i += 1) {
            const p = String(nodes[i].userTask || nodes[i].title || "");
            const w = (i === 0 ? 1.8 : 1.0) * (sideHits[i] ? 0.15 : 1.0) * (CL_MAIN_RE.test(p) ? 1.5 : 1.0);
            addC(vecs[i], w);
          }
          if (centroid.size > 80) {
            const top = Array.from(centroid.entries()).sort((a, b) => b[1] - a[1]).slice(0, 80);
            centroid.clear();
            for (const [k, v] of top) centroid.set(k, v);
          }

          const rawScores = nodes.map((n, i) => {
            const p = String(n.userTask || n.title || "");
            const sim = clCosine(vecs[i], centroid);
            const sh = sideHits[i];
            const isM = CL_MAIN_RE.test(p);
            let sc = sim * 100 + (isM && !sh ? 14 : 0) - (sh ? sh.penalty : 0);
            if (i > 0 && !sh && clCosine(vecs[i], vecs[i - 1]) > 0.25) sc += 8;
            if (i === 0) sc = Math.max(sc, 88);
            return { sc, sim, sh, isM };
          });
          const sorted = rawScores.map((x) => x.sc).sort((a, b) => a - b);
          const p15 = sorted[Math.floor(sorted.length * 0.15)] ?? 0;
          const p85 = sorted[Math.floor(sorted.length * 0.85)] ?? 60;
          const span = Math.max(12, p85 - p15);

          let lastMain = null, lastSide = null, lastSideVec = null, lastSideTopic = "";
          const nextNodes = nodes.map((n, i) => {
            const r = rawScores[i];
            let rel = i === 0 ? 96 : Math.round(36 + ((r.sc - p15) / span) * 56);
            if (i > 0 && r.sh) rel = Math.max(22, Math.min(48, Math.round(48 - r.sh.penalty * 0.45 + r.sim * 18)));
            if (i > 0 && r.isM && !r.sh) rel = Math.max(rel, 70);
            rel = Math.max(20, Math.min(98, rel));
            const branch = (i === 0 || (rel >= 52 && !(r.sh && r.sh.penalty >= 18))) ? "main" : "side";

            let parentTurn = null;
            let branchTopic = "主线推进";
            if (branch === "main") {
              parentTurn = lastMain;
              lastMain = n.turn;
              lastSide = null;
              lastSideVec = null;
              lastSideTopic = "";
            } else {
              const p = `${n.userTask || ""} ${n.title || ""}`;
              let topic = r.sh ? r.sh.topic : "";
              if (!topic) {
                for (const d of CL_TOPIC_DETECT) { if (d.re.test(p)) { topic = d.topic; break; } }
              }
              if (!topic) topic = "支线探索";
              const cont = lastSide !== null && lastSideVec && (clCosine(vecs[i], lastSideVec) >= 0.22 || topic === lastSideTopic);
              parentTurn = cont ? lastSide : lastMain;
              branchTopic = cont ? (lastSideTopic || topic) : topic;
              lastSide = n.turn;
              lastSideVec = vecs[i];
              lastSideTopic = branchTopic;
            }
            return Object.assign({}, n, {
              branch,
              relevance: rel,
              parentTurn,
              branchTopic,
              mainlineRelation: branch === "main"
                ? (i === 0 ? "确立本会话起始目标与主线基准" : `内容直接推进项目核心主线（主题相关性 ${rel}%）`)
                : `偏离主线归入「${branchTopic}」支线（主线相关性 ${rel}%）`,
            });
          });

          const mainTurns = nextNodes.filter((n) => n.branch === "main").length;
          const sideTurns = nextNodes.length - mainTurns;
          const nextHealth = rawTree.contextHealth
            ? Object.assign({}, rawTree.contextHealth, {
                mainlineRatio: nextNodes.length > 0 ? Math.round((mainTurns / nextNodes.length) * 100) : 100,
              })
            : rawTree.contextHealth;
          return Object.assign({}, rawTree, {
            nodes: nextNodes,
            contextHealth: nextHealth,
            stats: Object.assign({}, rawTree.stats || {}, { mainTurns, sideTurns }),
          });
        }

        /* ── Scoped Native-Aligned CSS ── */
        const CSS_ID = "dsh-intent-tree-style";
        const CSS = `
.dit-pill {
  position: fixed;
  z-index: 10035;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2, rgba(24,26,32,0.92));
  color: var(--dsw-alias-label-primary, #e6e8ee);
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.28));
  box-shadow: 0 4px 16px rgba(0,0,0,0.28);
  backdrop-filter: blur(10px);
  font-size: 12px;
  font-weight: 500;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
  font-variant-numeric: tabular-nums;
}
.dit-pill:active { cursor: grabbing; }
.dit-pill:hover {
  border-color: #4d7cff;
  box-shadow: 0 6px 20px rgba(77,107,254,0.28);
}
.dit-pill[data-dit-theme="light"] {
  background: rgba(255,255,255,0.95);
  color: #0f172a;
  border-color: rgba(15,23,42,0.2);
  box-shadow: 0 4px 16px rgba(15,23,42,0.12);
}
.dit-pill[data-dit-theme="light"] .dit-pill-hide {
  color: #475569;
}
.dit-pill[data-dit-theme="light"] .dit-pill-hide:hover {
  background: rgba(15,23,42,0.1);
  color: #0f172a;
}
.dit-pill-hide {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  margin-left: 2px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #94a3b8);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  opacity: 0.72;
  transition: background 0.12s ease, color 0.12s ease, opacity 0.12s ease;
}
.dit-pill-hide:hover {
  background: rgba(148,163,184,0.24);
  color: var(--dsw-alias-label-primary, #f8fafc);
  opacity: 1;
}
.dit-pill-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #10b981;
  flex-shrink: 0;
}
.dit-pill-dot.busy {
  background: #f59e0b;
  animation: ditPulse 1.1s infinite ease-in-out;
}
@keyframes ditPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.82); }
}

.dit-shell {
  position: fixed;
  z-index: 10038;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-layer-1, #14161c);
  color: var(--dsw-alias-label-primary, #e6e8ee);
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.32));
  box-shadow: 0 12px 42px rgba(0,0,0,0.42);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.dit-shell * {
  -webkit-app-region: no-drag;
}
.dit-shell {
  --dit-safe-top: ${SAFE_TOP_PX}px;
  --dit-accent-text: #8bb0ff;
  --dit-side-text: #c4b5fd;
  --dit-warn-text: #fbbf24;
  --dit-warn-sub: #fde68a;
  --dit-danger-text: #fca5a5;
  --dit-ok-text: #34d399;
}
.dit-shell[data-dit-theme="light"], .dit-embedded[data-dit-theme="light"] {
  --dsw-alias-bg-layer-1: #f8fafc;
  --dsw-alias-bg-layer-2: #ffffff;
  --dsw-alias-bg-hover: rgba(15,23,42,0.06);
  --dsw-alias-label-primary: #0f172a;
  --dsw-alias-label-secondary: #475569;
  --dsw-alias-border-l1: rgba(15,23,42,0.12);
  --dsw-alias-border-l2: rgba(15,23,42,0.2);
  --dsw-alias-border-l3: rgba(15,23,42,0.34);
  --dit-accent-text: #1d4ed8;
  --dit-side-text: #6d28d9;
  --dit-warn-text: #b45309;
  --dit-warn-sub: #92400e;
  --dit-danger-text: #b91c1c;
  --dit-ok-text: #047857;
}
.dit-shell[data-dit-theme="light"] .dit-btn.active,
.dit-embedded[data-dit-theme="light"] .dit-btn.active {
  color: #1d4ed8;
  background: rgba(59,108,255,0.12);
}
.dit-shell[data-dit-theme="light"] .dit-mini-quote,
.dit-embedded[data-dit-theme="light"] .dit-mini-quote {
  color: #1d4ed8;
  background: rgba(59,108,255,0.1);
}
.dit-shell[data-dit-theme="light"] .dit-box,
.dit-embedded[data-dit-theme="light"] .dit-box {
  background: rgba(15,23,42,0.035);
}
.dit-shell.mode-dock {
  top: var(--dit-safe-top, 44px);
  left: 12px;
  right: 12px;
  border-radius: 12px;
}
.dit-shell.mode-float {
  border-radius: 12px;
}
.dit-shell.mode-wide {
  top: calc(var(--dit-safe-top, 44px) + 2px);
  left: 3vw;
  width: 94vw;
  height: calc(95vh - var(--dit-safe-top, 44px) - 8px);
  border-radius: 14px;
}
.dit-embedded {
  width: 100%;
  height: 100%;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-layer-1, #14161c);
  color: var(--dsw-alias-label-primary, #e6e8ee);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
}
.dit-shell.dit-fullscreen-active,
.dit-shell:fullscreen,
.dit-shell:-webkit-full-screen,
.dit-embedded.dit-fullscreen-active,
.dit-embedded:fullscreen,
.dit-embedded:-webkit-full-screen,
.dit-fullscreen-fallback {
  position: fixed !important;
  inset: 0 !important;
  top: 0 !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  max-width: 100vw !important;
  max-height: 100vh !important;
  margin: 0 !important;
  border: none !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  opacity: 1 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  filter: none !important;
  transform: none !important;
  background: var(--dsw-alias-bg-layer-1, #14161c) !important;
  z-index: 10055 !important;
}
.dit-shell.dit-fullscreen-active .dit-canvas-controls,
.dit-shell.dit-fullscreen-active .dit-batch-bar,
.dit-shell:fullscreen .dit-canvas-controls,
.dit-shell:fullscreen .dit-batch-bar,
.dit-embedded:fullscreen .dit-canvas-controls,
.dit-embedded:fullscreen .dit-batch-bar {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
.dit-shell::backdrop,
.dit-embedded::backdrop {
  background: #14161c;
}
.dit-shell[data-dit-theme="light"]::backdrop,
.dit-embedded[data-dit-theme="light"]::backdrop {
  background: #f8fafc;
}

.dit-topbar {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  background: var(--dsw-alias-bg-layer-2, #1b1e27);
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.16));
  flex-shrink: 0;
  flex-wrap: wrap;
}
.dit-topbar.draggable { cursor: grab; user-select: none; -webkit-user-select: none; }
.dit-topbar.draggable:active { cursor: grabbing; }
.dit-grip {
  display: inline-flex;
  align-items: center;
  color: var(--dsw-alias-label-secondary, #8d97ab);
  font-size: 13px;
  letter-spacing: -1px;
  padding: 0 2px;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}
.dit-opacity-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.2));
  background: var(--dsw-alias-bg-layer-1, rgba(255,255,255,0.03));
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #9aa4b8);
  white-space: nowrap;
}
.dit-opacity-slider {
  width: 58px;
  height: 14px;
  accent-color: #3b6cff;
  cursor: pointer;
  margin: 0;
}

.dit-brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: 12.5px;
  color: var(--dsw-alias-label-primary, #eef2ff);
  white-space: nowrap;
}
.dit-sep {
  width: 1px;
  height: 16px;
  background: var(--dsw-alias-border-l2, rgba(148,163,184,0.22));
  flex-shrink: 0;
}
.dit-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.24));
  background: var(--dsw-alias-bg-layer-1, rgba(255,255,255,0.04));
  color: var(--dsw-alias-label-primary, #dde2ee);
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.dit-btn:hover:not(:disabled) {
  background: var(--dsw-alias-bg-hover, rgba(148,163,184,0.16));
  border-color: var(--dsw-alias-border-l3, rgba(148,163,184,0.42));
}
.dit-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.dit-btn.active {
  background: rgba(59,108,255,0.22);
  border-color: rgba(96,144,255,0.68);
  color: #8bb0ff;
  font-weight: 600;
}
.dit-btn.primary {
  background: #3b6cff;
  border-color: #4f7cff;
  color: #ffffff;
  font-weight: 600;
}
.dit-btn.primary:hover:not(:disabled) {
  background: #4d7bff;
  border-color: #6b93ff;
}
.dit-btn.warn {
  background: rgba(245,158,11,0.18);
  border-color: rgba(245,158,11,0.5);
  color: #fbbf24;
}
.dit-btn.danger {
  background: rgba(239,68,68,0.16);
  border-color: rgba(239,68,68,0.46);
  color: #f87171;
}

.dit-select, .dit-input {
  height: 24px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.24));
  background: var(--dsw-alias-bg-layer-1, rgba(15,17,23,0.9));
  color: var(--dsw-alias-label-primary, #e6e8ee);
  font-size: 11.5px;
  outline: none;
}
.dit-select:focus, .dit-input:focus {
  border-color: var(--dsw-alias-brand-primary, #4d6bfe);
}

.dit-subbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  background: var(--dsw-alias-bg-layer-1, #151820);
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.12));
  flex-shrink: 0;
  flex-wrap: wrap;
}
.dit-goal-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 440px;
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(77,107,254,0.1);
  border: 1px solid rgba(77,107,254,0.26);
  color: var(--dsw-alias-label-primary, #dce4ff);
  font-size: 11.5px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dit-stat-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2, rgba(148,163,184,0.1));
  color: var(--dsw-alias-label-secondary, #9aa4b8);
  font-size: 11px;
}

.dit-body {
  flex: 1;
  min-height: 0;
  min-width: 0;
  max-width: 100%;
  display: flex;
  position: relative;
  overflow: hidden;
  box-sizing: border-box;
}

.dit-canvas-wrap {
  flex: 1;
  min-width: 0;
  position: relative;
  overflow: hidden;
  background-image: radial-gradient(var(--dsw-alias-border-l1, rgba(148,163,184,0.16)) 1px, transparent 1px);
  background-size: 18px 18px;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}
.dit-canvas-wrap.panning { cursor: grabbing; }

.dit-canvas-stage {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
}

.dit-lane-band {
  position: absolute;
  left: 0;
  right: 0;
  pointer-events: none;
  border-bottom: 1px dashed var(--dsw-alias-border-l1, rgba(148,163,184,0.12));
}
.dit-lane-band.vertical {
  left: auto;
  right: auto;
  top: 0;
  bottom: 0;
  border-bottom: none;
  border-right: 1px dashed var(--dsw-alias-border-l1, rgba(148,163,184,0.12));
}
.dit-lane-tag {
  position: sticky;
  left: 8px;
  display: inline-block;
  margin: 4px 0 0 8px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.03em;
  opacity: 0.65;
  background: var(--dsw-alias-bg-layer-2, rgba(20,24,33,0.75));
  color: var(--dsw-alias-label-secondary, #94a3b8);
}

.dit-node {
  position: absolute;
  display: flex;
  flex-direction: column;
  padding: 8px 9px 7px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2, #1c202b);
  border: 1.5px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.22));
  box-shadow: 0 3px 10px rgba(0,0,0,0.16);
  cursor: pointer;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, transform 0.12s ease;
  box-sizing: border-box;
  overflow: hidden;
}
.dit-node:hover {
  border-color: var(--dsw-alias-brand-primary, #4d6bfe);
  box-shadow: 0 6px 18px rgba(77,107,254,0.18);
}
.dit-node.dit-branch-main { border-left: 3.5px solid #4d6bfe; }
.dit-node.dit-branch-side { border-left: 3.5px solid #8b5cf6; border-style: dashed; border-left-style: solid; }
.dit-node.active {
  border-color: #4d6bfe;
  box-shadow: 0 0 0 2px rgba(77,107,254,0.3), 0 8px 20px rgba(0,0,0,0.24);
}
.dit-node.checked {
  background: rgba(77,107,254,0.12);
  border-color: rgba(77,107,254,0.65);
}
.dit-node.pinned {
  border-color: rgba(245,158,11,0.74);
  box-shadow: 0 0 0 1px rgba(245,158,11,0.28), 0 4px 14px rgba(245,158,11,0.12);
}
.dit-node.dimmed { opacity: 0.28; }
.dit-pin-btn {
  padding: 0 3px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 11px;
  line-height: 1;
  opacity: 0.38;
  transition: opacity 0.12s ease, transform 0.12s ease;
  flex-shrink: 0;
}
.dit-pin-btn:hover { opacity: 0.9; transform: scale(1.12); }
.dit-pin-btn.on { opacity: 1; filter: drop-shadow(0 0 3px rgba(245,158,11,0.6)); }
.dit-chart-card {
  padding: 10px 12px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2, #1c202b);
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.16));
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dit-raw-pre {
  margin: 0;
  padding: 8px 10px;
  border-radius: 7px;
  background: rgba(0,0,0,0.26);
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.16));
  font-size: 11.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 240px;
  overflow-y: auto;
}
[data-dit-theme="light"] .dit-raw-pre {
  background: rgba(15,23,42,0.04);
}
.dit-handoff-area {
  width: 100%;
  min-height: 310px;
  box-sizing: border-box;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.28));
  background: var(--dsw-alias-bg-layer-2, #1a1e28);
  color: var(--dsw-alias-label-primary, #e6e8ee);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "PingFang SC", monospace;
  font-size: 12px;
  line-height: 1.55;
  resize: vertical;
  outline: none;
}
.dit-handoff-area:focus {
  border-color: var(--dsw-alias-brand-primary, #4d6bfe);
}

.dit-node-head {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 4px;
}
.dit-turn-tag {
  font-weight: 700;
  font-size: 11px;
  color: var(--dsw-alias-label-primary, #e2e8f0);
}
.dit-badge {
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
}
.dit-node-title {
  font-weight: 600;
  font-size: 12px;
  color: var(--dsw-alias-label-primary, #f1f5f9);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 3px;
}
.dit-node-brief {
  font-size: 11px;
  line-height: 1.38;
  color: var(--dsw-alias-label-secondary, #9aa4b8);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}
.dit-node-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  margin-top: 5px;
  padding-top: 4px;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.12));
}
.dit-mini-quote {
  padding: 1px 6px;
  border-radius: 5px;
  border: 1px solid rgba(96,144,255,0.45);
  background: rgba(59,108,255,0.16);
  color: #8bb0ff;
  font-size: 10.5px;
  font-weight: 500;
  cursor: pointer;
}
.dit-mini-quote:hover {
  background: rgba(77,107,254,0.28);
}

.dit-compact-card {
  position: absolute;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 7px 9px;
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(245,158,11,0.16), rgba(239,68,68,0.1));
  border: 1.5px solid rgba(245,158,11,0.58);
  box-shadow: 0 4px 14px rgba(245,158,11,0.16);
  cursor: pointer;
  box-sizing: border-box;
}
.dit-compact-card:hover, .dit-compact-card.active {
  border-color: #f59e0b;
  box-shadow: 0 0 0 2px rgba(245,158,11,0.32), 0 6px 18px rgba(245,158,11,0.24);
}

.dit-drawer {
  width: 348px;
  max-width: 44%;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-layer-2, #1a1d26);
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.2));
  overflow: hidden;
}
.dit-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 11px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.14));
  font-weight: 600;
}
.dit-drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dit-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dit-section-label {
  font-size: 10.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--dsw-alias-label-secondary, #8d97ab);
}
.dit-box {
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-1, rgba(0,0,0,0.22));
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.14));
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 12px;
}
.dit-issue-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 7px;
  background: rgba(245,158,11,0.09);
  border: 1px solid rgba(245,158,11,0.25);
  font-size: 11.5px;
  line-height: 1.4;
}
.dit-lost-row {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 7px 9px;
  border-radius: 7px;
  background: rgba(239,68,68,0.09);
  border: 1px solid rgba(239,68,68,0.28);
  font-size: 11.5px;
  line-height: 1.45;
}
.dit-drawer-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 11px;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.14));
  background: var(--dsw-alias-bg-layer-2, #1a1d26);
}

.dit-batch-bar {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 11px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2, rgba(20,24,33,0.96));
  border: 1px solid rgba(77,107,254,0.5);
  box-shadow: 0 8px 24px rgba(0,0,0,0.34);
  backdrop-filter: blur(8px);
}
.dit-canvas-controls {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, rgba(24,27,36,0.9));
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.22));
  backdrop-filter: blur(6px);
}

.dit-resize-bottom {
  height: 6px;
  cursor: ns-resize;
  background: transparent;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.dit-resize-bottom::after {
  content: "";
  width: 42px;
  height: 3px;
  border-radius: 999px;
  background: var(--dsw-alias-border-l2, rgba(148,163,184,0.35));
}
.dit-resize-bottom:hover::after {
  background: var(--dsw-alias-brand-primary, #4d6bfe);
}
.dit-resize-corner {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 14px;
  height: 14px;
  cursor: nwse-resize;
  z-index: 30;
  opacity: 0.55;
}
.dit-resize-corner::after {
  content: "";
  position: absolute;
  right: 3px;
  bottom: 3px;
  width: 8px;
  height: 8px;
  border-right: 2px solid var(--dsw-alias-label-secondary, #94a3b8);
  border-bottom: 2px solid var(--dsw-alias-label-secondary, #94a3b8);
}

.dit-list-wrap {
  flex: 1;
  min-width: 0;
  max-width: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  box-sizing: border-box;
}
.dit-list-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1c202b);
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.16));
  cursor: pointer;
  box-sizing: border-box;
  overflow: hidden;
  flex-shrink: 0;
}
.dit-list-row:hover { border-color: rgba(77,107,254,0.5); }
.dit-list-row.active { border-color: #4d6bfe; background: rgba(77,107,254,0.1); }
.dit-list-row.pinned { border-color: rgba(245,158,11,0.72); box-shadow: inset 0 0 0 1px rgba(245,158,11,0.22); }
.dit-list-row.dit-branch-side { margin-left: 20px; width: calc(100% - 20px); border-left: 3px solid #8b5cf6; }
.dit-list-row.dit-branch-main { width: 100%; border-left: 3px solid #4d6bfe; }
.dit-seg-bar {
  display: inline-flex;
  align-items: stretch;
  width: 84px;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(148,163,184,0.18);
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.2));
  flex-shrink: 0;
}
.dit-seg {
  height: 100%;
  min-width: 2px;
  transition: width 0.2s ease;
}
.dit-official-tree {
  padding: 9px 11px;
  border-radius: 8px;
  background: rgba(16,185,129,0.07);
  border: 1px solid rgba(16,185,129,0.28);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dit-toast {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  z-index: 10060;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(720px, 90vw);
  padding: 8px 13px;
  border-radius: 9px;
  font-size: 12px;
  line-height: 1.45;
  font-weight: 500;
  color: #fff;
  background: rgba(16,185,129,0.95);
  box-shadow: 0 10px 28px rgba(0,0,0,0.38);
  pointer-events: auto;
  -webkit-app-region: no-drag;
}
.dit-toast.err { background: rgba(220,38,38,0.96); border: 1px solid rgba(254,202,202,0.35); }
.dit-toast.warn { background: rgba(217,119,6,0.96); }
.dit-toast-text { word-break: break-word; }
.dit-toast-btn {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 5px;
  border: 1px solid rgba(255,255,255,0.42);
  background: rgba(255,255,255,0.16);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.dit-toast-btn:hover { background: rgba(255,255,255,0.28); }

.dit-report-backdrop {
  position: absolute;
  inset: 0;
  z-index: 40;
  background: rgba(8,10,16,0.68);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  box-sizing: border-box;
}
.dit-report-modal {
  width: min(980px, 100%);
  height: min(680px, 100%);
  max-width: 100%;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1, #14161c);
  color: var(--dsw-alias-label-primary, #e6e8ee);
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.3));
  box-shadow: 0 18px 50px rgba(0,0,0,0.52);
  overflow: hidden;
}
.dit-report-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: var(--dsw-alias-bg-layer-2, #1b1e27);
  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.16));
  flex-wrap: wrap;
}
.dit-report-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dit-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
  gap: 8px;
}
.dit-kpi-card {
  padding: 9px 11px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1c202b);
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.16));
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dit-kpi-val { font-size: 18px; font-weight: 700; line-height: 1.2; }
.dit-kpi-lbl { font-size: 11px; color: var(--dsw-alias-label-secondary, #8d97ab); }
.dit-bar-track {
  height: 6px;
  border-radius: 999px;
  background: rgba(148,163,184,0.18);
  overflow: hidden;
  flex: 1;
}
.dit-bar-fill { height: 100%; border-radius: 999px; }
.dit-err-card {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(239,68,68,0.08);
  border: 1px solid rgba(239,68,68,0.3);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dit-err-raw {
  margin: 0;
  padding: 7px 9px;
  border-radius: 6px;
  background: rgba(0,0,0,0.32);
  border: 1px solid rgba(148,163,184,0.16);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 160px;
  overflow-y: auto;
}

.dit-input-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #9aa4b8);
  font-size: 12px;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
}
.dit-input-trigger:hover {
  background: var(--dsw-alias-bg-hover, rgba(148,163,184,0.14));
  color: var(--dsw-alias-label-primary, #eef2ff);
}
.dit-input-trigger.on {
  color: #8bb0ff;
  background: rgba(59,108,255,0.18);
}

/* ── Settings Center Modal & Toggle Controls ── */
.dit-settings-modal {
  position: relative;
  width: min(860px, 95%);
  height: min(640px, 86%);
  background: var(--dsw-alias-bg-layer-2, #161a24);
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.28));
  border-radius: 13px;
  box-shadow: 0 22px 56px rgba(0,0,0,0.52);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.dit-settings-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.dit-settings-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  border-top: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.18));
  background: var(--dsw-alias-bg-layer-1, rgba(18,21,29,0.75));
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #94a3b8);
}
.dit-set-section {
  background: var(--dsw-alias-bg-layer-1, rgba(18,21,30,0.68));
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.16));
  border-radius: 10px;
  padding: 11px 13px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.dit-set-sec-title {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--dsw-alias-label-primary, #f1f5f9);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dit-set-sec-desc {
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary, #94a3b8);
  line-height: 1.45;
}
.dit-lang-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.dit-lang-btn {
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(30,36,52,0.55));
  color: var(--dsw-alias-label-primary, #e2e8f0);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  transition: all 0.12s ease;
}
.dit-lang-btn:hover {
  border-color: #4d7cff;
}
.dit-lang-btn.active {
  background: rgba(59,108,255,0.22);
  border-color: #4d7cff;
  color: var(--dit-accent-text, #93b4ff);
}
.dit-set-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.dit-set-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, rgba(24,29,42,0.7));
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.14));
}
.dit-set-row-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.dit-set-row-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, #eef2ff);
}
.dit-set-row-desc {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #94a3b8);
  line-height: 1.4;
}
.dit-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 36px;
  height: 20px;
  border-radius: 999px;
  border: 1px solid rgba(148,163,184,0.3);
  background: rgba(148,163,184,0.22);
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
  transition: background 0.16s ease, border-color 0.16s ease;
}
.dit-switch::after {
  content: "";
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #f8fafc;
  transform: translateX(2px);
  transition: transform 0.16s ease;
  box-shadow: 0 1px 3px rgba(0,0,0,0.35);
}
.dit-switch.on {
  background: #3b6cff;
  border-color: #4f7cff;
}
.dit-switch.on::after {
  transform: translateX(18px);
}
.dit-gloss-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}
.dit-gloss-card {
  background: var(--dsw-alias-bg-layer-2, rgba(24,29,42,0.72));
  border: 1px solid var(--dsw-alias-border-l1, rgba(148,163,184,0.18));
  border-radius: 9px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.dit-gloss-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.dit-gloss-term {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--dsw-alias-label-primary, #f1f5f9);
}
.dit-gloss-sum {
  font-size: 11.8px;
  color: var(--dsw-alias-label-primary, #dbeafe);
  line-height: 1.48;
}
.dit-gloss-detail {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #94a3b8);
  line-height: 1.48;
}
@media (max-width: 720px) {
  .dit-set-grid, .dit-gloss-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .dit-shell.mode-dock,
  .dit-shell.mode-wide,
  .dit-shell.mode-float {
    left: 4px !important;
    right: 4px !important;
    width: calc(100vw - 8px) !important;
  }
  .dit-shell.mode-wide {
    top: calc(var(--dit-safe-top, 10px) + 2px) !important;
    height: calc(100vh - var(--dit-safe-top, 10px) - 74px) !important;
  }
  .dit-topbar {
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    padding: 5px 7px;
    gap: 5px;
  }
  .dit-topbar::-webkit-scrollbar,
  .dit-subbar::-webkit-scrollbar {
    display: none;
  }
  .dit-topbar > * {
    flex-shrink: 0;
  }
  .dit-subbar {
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    padding: 4px 7px;
    gap: 5px;
  }
  .dit-subbar > * {
    flex-shrink: 0;
  }
  .dit-goal-chip {
    max-width: 210px;
  }
  .dit-drawer {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    max-width: 100%;
    height: min(64%, 460px);
    border-left: none;
    border-top: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.28));
    box-shadow: 0 -10px 30px rgba(0,0,0,0.45);
    z-index: 25;
  }
  .dit-canvas-controls {
    right: 8px;
    bottom: 8px;
    max-width: calc(100% - 16px);
    padding: 3px;
    gap: 3px;
  }
  .dit-canvas-controls .dit-btn {
    padding: 3px 6px;
    font-size: 11px;
  }
}
`;

        function useInjectCss() {
          useEffect(() => {
            if (typeof document === "undefined") return;
            let style = document.getElementById(CSS_ID);
            if (!style) {
              style = document.createElement("style");
              style.id = CSS_ID;
              document.head.appendChild(style);
            }
            style.textContent = CSS;
          }, []);
        }

        function formatHandoffPack(tree, options) {
          if (!tree) return "";
          const opts = Object.assign({ includeSide: false, includeFiles: true, compact: false, handshake: false }, options || {});
          const nodes = Array.isArray(tree.nodes) ? tree.nodes : [];
          const pins = Array.isArray(tree.pins) ? tree.pins : [];
          const comps = (Array.isArray(tree.compactions) ? tree.compactions : []).filter((c) => c.kind === "summary");
          const officialTrees = Array.isArray(tree.officialTaskTrees) ? tree.officialTaskTrees : [];
          const mainNodes = nodes.filter((n) => n.branch === "main");
          const sideNodes = nodes.filter((n) => n.branch === "side");

          const lines = [
            `# 【跨会话交接包 · Session Handoff】${tree.title || tree.sessionId}`,
            `> 来源工作区：\`${tree.cwd || tree.workspaceName || "当前项目"}\` ｜ 历史共 ${nodes.length} 轮（主线 ${mainNodes.length} / 支线 ${sideNodes.length}，压缩 ${comps.length} 次）`,
            ``,
            `## 1. 核心主线目标（G-01 · 请严格保持聚焦）`,
            `${tree.mainlineGoal || "（延续原会话主线目标）"}`,
          ];

          if (pins.length > 0) {
            lines.push(``, `## 2. 📌 不可违背的原意锚点与硬约束 (${pins.length})`);
            pins.forEach((p, idx) => {
              const cid = opts.handshake ? `C-${String(idx + 1).padStart(2, "0")} ` : "";
              lines.push(`- ${cid}${p.turn !== null && p.turn !== undefined ? `[T${p.turn}] ` : "[全局约束] "}${p.text}`);
            });
          }

          if (officialTrees.length > 0) {
            const activeOt = officialTrees.find((x) => x.active) || officialTrees[officialTrees.length - 1];
            if (activeOt && Array.isArray(activeOt.tasks) && activeOt.tasks.length > 0) {
              lines.push(``, `## 📋 官方任务树进展：${activeOt.title} (${activeOt.progressPct}% · ${activeOt.completed}/${activeOt.total})`);
              for (const tk of activeOt.tasks.filter((x) => x.status !== "retired").slice(0, opts.compact ? 8 : 18)) {
                const icon = tk.status === "completed" ? "✅" : tk.status === "blocked" ? "⛔" : tk.status === "in_progress" ? "🔄" : "⬜";
                lines.push(`- ${icon} [${tk.id}] ${tk.title} (${tk.status})`);
              }
            }
          }

          const milestoneLimit = opts.compact ? 8 : 16;
          const recentMain = mainNodes.slice(-milestoneLimit);
          lines.push(``, `## ${pins.length > 0 ? "3" : "2"}. ✅ 主线关键里程碑与已确认产出`);
          if (recentMain.length === 0) {
            lines.push(`- 暂无已记录主线轮次。`);
          } else {
            for (const n of recentMain) {
              const brief = (opts.compact ? String(n.didWhat || n.userTask || "").slice(0, 120) : String(n.didWhat || n.userTask || "").slice(0, 220)).replace(/\n+/g, " ");
              lines.push(`- **T${n.turn} [${STATUS_META[n.status]?.label || n.status} ${n.completion}%] ${n.title}**：${brief}`);
            }
          }

          const openSeen = new Set();
          const openList = [];
          for (const n of nodes) {
            for (const iss of (n.openIssues || [])) {
              const key = String(iss || "").trim();
              if (!key || openSeen.has(key)) continue;
              openSeen.add(key);
              openList.push({ turn: n.turn, title: n.title, iss: key });
            }
          }
          const openLimit = opts.compact ? 10 : 24;
          lines.push(``, `## 待解决问题 / 未决缺口 (${openList.length})`);
          if (openList.length === 0) {
            lines.push(`- 当前无明显阻塞未决项。`);
          } else {
            openList.slice(-openLimit).forEach((o, idx) => {
              const qid = opts.handshake ? `Q-${String(idx + 1).padStart(2, "0")} ` : "";
              lines.push(`- **${qid}[T${o.turn} · ${o.title}]** ${o.iss}`);
            });
          }

          const highLost = [];
          for (const c of comps) {
            const cIdx = c.summaryIndex || c.index;
            for (const lr of (c.audit?.lostRequirements || [])) {
              if (lr.severity === "high" || !opts.compact) {
                highLost.push({ compIdx: cIdx, turn: lr.turn, text: lr.recallPrompt || lr.requirement });
              }
            }
            for (const mp of (c.missingPins || [])) {
              highLost.push({ compIdx: cIdx, turn: mp.turn, text: `【锚点疑漏】${mp.text}` });
            }
          }
          if (highLost.length > 0) {
            lines.push(``, `## 🚨 需在新会话重点恢复的历史原意 (${highLost.length})`);
            for (const item of highLost.slice(0, 12)) {
              lines.push(`- [压缩#${item.compIdx}${item.turn ? ` / T${item.turn}` : ""}] ${item.text}`);
            }
          }

          if (opts.includeFiles) {
            const fileFreq = new Map();
            for (const n of mainNodes) {
              for (const f of (n.touchedFiles || [])) {
                fileFreq.set(f, (fileFreq.get(f) || 0) + 1);
              }
            }
            const topFiles = Array.from(fileFreq.entries()).sort((a, b) => b[1] - a[1]).slice(0, opts.compact ? 8 : 15);
            if (topFiles.length > 0) {
              lines.push(``, `## 📁 核心涉及文件`);
              for (const [fp, cnt] of topFiles) {
                lines.push(`- \`${fp}\` (${cnt} 轮涉及)`);
              }
            }
          }

          if (opts.includeSide && sideNodes.length > 0) {
            lines.push(``, `## 🧭 支线探索摘要 (${sideNodes.length} 轮)`);
            for (const sn of sideNodes.slice(-8)) {
              lines.push(`- **T${sn.turn} [${sn.branchTopic || "支线"}] ${sn.title}**：${String(sn.didWhat || sn.userTask || "").slice(0, 120).replace(/\n+/g, " ")}`);
            }
          }

          if (opts.handshake) {
            lines.push(
              ``,
              `## 🤝 回读握手协议（接收方 AI 必读）`,
              `在修改任何文件或执行任何命令之前，请先完成回读握手：`,
              `1. 用 3~5 句话复述目标 \`G-01\` 及全部硬约束（\`C-xx\`）与待恢复原意；`,
              `2. 列出需要我先拍板的未决缺口（\`Q-xx\`，无缺口请明确写“无阻塞缺口”）；`,
              `3. 确认已读懂并声明 **\`READY\`**，等我回复确认后再正式开始执行。`
            );
          } else {
            lines.push(
              ``,
              `## 👉 接力指令`,
              `请基于以上上下文直接接续推进主线任务：先核对「原意锚点」与「未决项」，不要重复推翻已完成里程碑，有分歧时先向我确认。`
            );
          }
          return lines.join("\n");
        }

        function formatMarkdownReport(tree) {
          if (!tree) return "";
          const nodes = Array.isArray(tree.nodes) ? tree.nodes : [];
          const pins = Array.isArray(tree.pins) ? tree.pins : [];
          const comps = (Array.isArray(tree.compactions) ? tree.compactions : []).filter((c) => c.kind === "summary");
          const health = tree.contextHealth || {};
          const mainNodes = nodes.filter((n) => n.branch === "main");
          const sideNodes = nodes.filter((n) => n.branch === "side");
          const auditedComps = comps.filter((c) => c.audit);
          const avgFid = auditedComps.length > 0
            ? Math.round(auditedComps.reduce((a, c) => a + Number(c.audit?.fidelityScore || 0), 0) / auditedComps.length)
            : null;

          const lines = [
            `# ${tree.title || tree.sessionId} · 原意进程与压缩审查报告`,
            ``,
            `- **项目核心主线**：${tree.mainlineGoal || "（未设定）"}`,
            `- **总轮次**：${nodes.length}（主线 ${mainNodes.length} / 支线 ${sideNodes.length} / 主线专注度 ${health.mainlineRatio ?? 100}% / 已深度提炼 ${nodes.filter((n) => n.source === "llm").length}）`,
            `- **上下文消耗**：输入 ${formatTokens(health.totalInputTokens || 0)} · 输出 ${formatTokens(health.totalOutputTokens || 0)} · 缓存命中 ${health.cacheHitRate || 0}% · 工具调用 ${health.totalTools || 0} 次（报错 ${health.toolErrorCount || 0}）`,
            `- **上下文压缩**：${comps.length} 次（累计回收 ${formatTokens(health.shadowedTokensTotal || 0)} tokens，已审计 ${auditedComps.length} 次${avgFid !== null ? `，平均保真度 ${avgFid}%` : ""}）`,
          ];
          if (pins.length > 0) {
            lines.push(``, `## 📌 原意锚点 / 硬约束 (${pins.length})`);
            for (const p of pins) {
              lines.push(`- ${p.turn !== null && p.turn !== undefined ? `**[T${p.turn}]** ` : "**[全局]** "}${p.text}`);
            }
          }
          lines.push(``, `## 一、压缩保真度审查汇总`);
          if (comps.length === 0) {
            lines.push(`- 当前会话尚未发生上下文压缩。`);
          } else {
            for (const c of comps) {
              const range = c.coveredTurnRange ? `T${c.coveredTurnRange.from}~T${c.coveredTurnRange.to}` : `seq ${c.summarySeq}`;
              if (c.audit) {
                lines.push(`### 压缩点 #${c.summaryIndex || c.index}（${range}，保真度 ${c.audit.fidelityScore}/100）`);
                lines.push(`- 审计简评：${c.audit.summaryDigest || "—"}`);
                for (const lr of (c.audit.lostRequirements || [])) {
                  lines.push(`- **[遗漏·${lr.severity === "high" ? "高危" : "中"}][T${lr.turn}]** ${lr.requirement}`);
                }
                for (const w of (c.audit.distortionWarnings || [])) {
                  lines.push(`- **[原意偏差]** ${w}`);
                }
              } else {
                lines.push(`### 压缩点 #${c.summaryIndex || c.index}（${range}，尚未执行深度审计）`);
              }
            }
          }

          const allOpen = [];
          for (const n of nodes) {
            for (const iss of (n.openIssues || [])) allOpen.push({ turn: n.turn, title: n.title, iss });
          }
          lines.push(``, `## 二、全会话待解决问题 / 未决项 (${allOpen.length})`);
          if (allOpen.length === 0) {
            lines.push(`- 暂无遗留未决项。`);
          } else {
            for (const o of allOpen.slice(0, 60)) {
              lines.push(`- **[T${o.turn} · ${o.title}]** ${o.iss}`);
            }
          }

          lines.push(``, `## 三、主线推进脉络 (${mainNodes.length})`);
          for (const n of mainNodes.slice(-40)) {
            lines.push(`- **T${n.turn} [${n.completion}%] ${n.title}**：${n.didWhat || n.userTask}`);
          }
          return lines.join("\n");
        }

        /* ── Main Interactive Workspace (used in Overlay, Native Conversation Tab & Standalone Popout Window) ── */
        function SessionTreeWorkspace({ embedded, standalone, standaloneConfig, propSessionId, onDragStart, fullscreenTargetRef, slotProps }) {
          useInjectCss();
          const ov = useOverlayState();
          const settings = usePluginSettings();
          const t = useMemo(() => createTranslator(settings.language), [settings.language]);
          const activeLocale = t.locale;
          const resolvedTheme = useResolvedTheme(slotProps && slotProps.useTheme);
          if (propSessionId) latestSlotSessionId = String(propSessionId);
          if (propSessionId && slotProps && slotProps.inputActions) {
            latestSessionInputActions.set(String(propSessionId), slotProps.inputActions);
          }
          const selfRootRef = useRef(null);
          const [isFullscreen, setIsFullscreen] = useState(false);
          const [cssFullscreen, setCssFullscreen] = useState(false);
          const [topmost, setTopmost] = useState(() => Boolean(standaloneConfig?.defaultTopmost));
          const isOverlayMode = !embedded && !standalone;
          const activeFullscreen = isOverlayMode ? Boolean(ov.fullscreen) : Boolean(isFullscreen || cssFullscreen);

          const exitAllFullscreen = useCallback(async () => {
            if (typeof document !== "undefined") {
              const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
              if (fsEl) {
                try {
                  if (typeof document.exitFullscreen === "function") await document.exitFullscreen();
                  else if (typeof document.webkitExitFullscreen === "function") await document.webkitExitFullscreen();
                } catch { /* ignore */ }
              }
            }
            if (isOverlayMode) setOverlay({ fullscreen: false });
            setCssFullscreen(false);
            setIsFullscreen(false);
          }, [isOverlayMode]);

          // Sync native Fullscreen API state (handles Esc key exit seamlessly!)
          useEffect(() => {
            if (typeof document === "undefined") return;
            const onFsChange = () => {
              const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
              const on = Boolean(fsEl);
              setIsFullscreen(on);
              if (!on) {
                setCssFullscreen(false);
                if (isOverlayMode && overlayState.fullscreen) {
                  setOverlay({ fullscreen: false });
                }
              }
            };
            document.addEventListener("fullscreenchange", onFsChange);
            document.addEventListener("webkitfullscreenchange", onFsChange);
            return () => {
              document.removeEventListener("fullscreenchange", onFsChange);
              document.removeEventListener("webkitfullscreenchange", onFsChange);
            };
          }, [isOverlayMode]);

          // (Esc handling for Report Modal -> Node Edit -> Detail Drawer -> CSS Fullscreen is unified in the keyboard handler below)

          const toggleFullscreen = useCallback(async () => {
            if (typeof document === "undefined") return;
            const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
            if (fsEl || activeFullscreen) {
              await exitAllFullscreen();
              return;
            }
            if (isOverlayMode) {
              // Promote overlay shell directly to solid 100vw x 100vh via .dit-fullscreen-active (stripping
              // backdrop-filter & opacity) BEFORE requesting fullscreen on documentElement. This avoids
              // Chromium/Electron's top-layer blur bug when promoting a backdrop-filter + fractional-rect
              // floating div into :fullscreen, keeps toasts visible above fullscreen, and restores cleanly on exit!
              const shellEl = fullscreenTargetRef && fullscreenTargetRef.current;
              if (shellEl && shellEl.classList) {
                shellEl.classList.add("dit-fullscreen-active");
                void shellEl.offsetWidth;
              }
              setOverlay({ fullscreen: true });
              const docEl = document.documentElement;
              try {
                if (docEl && typeof docEl.requestFullscreen === "function") {
                  await docEl.requestFullscreen();
                  setIsFullscreen(true);
                  return;
                }
                if (docEl && typeof docEl.webkitRequestFullscreen === "function") {
                  await docEl.webkitRequestFullscreen();
                  setIsFullscreen(true);
                  return;
                }
              } catch { /* stay in crisp CSS full-viewport fallback (ov.fullscreen = true) */ }
              return;
            }
            const target = standalone
              ? document.documentElement
              : (selfRootRef.current || document.documentElement);
            try {
              if (target && typeof target.requestFullscreen === "function") {
                await target.requestFullscreen();
                setIsFullscreen(true);
                return;
              }
              if (target && typeof target.webkitRequestFullscreen === "function") {
                await target.webkitRequestFullscreen();
                setIsFullscreen(true);
                return;
              }
            } catch { /* fall back to CSS full-viewport */ }
            setCssFullscreen(true);
          }, [activeFullscreen, exitAllFullscreen, fullscreenTargetRef, isOverlayMode, standalone]);

          const toggleTopmost = useCallback(async () => {
            const next = !topmost;
            try {
              const resp = await apiJson("/popout/topmost", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ enabled: next }),
              });
              if (resp && resp.ok) {
                setTopmost(next);
                showToast(next ? "已开启跨屏窗口始终置顶" : "已取消窗口置顶", "ok");
              } else if (resp && resp.supported === false) {
                showToast("当前系统暂不支持程序置顶，可使用系统窗口置顶或浏览器画中画", "warn");
              } else {
                showToast("置顶切换未生效，请重试", "warn");
              }
            } catch (e) {
              showToast("切换置顶失败：" + String(e?.message || e), "err");
            }
          }, [topmost]);

          // Mutual exclusion: while native `原意树` tab is mounted, auto-collapse & suppress floating overlay
          useEffect(() => {
            if (!embedded || standalone) return;
            embeddedMountCount += 1;
            if (overlayState.open || overlayState.fullscreen) setOverlay({ open: false, fullscreen: false });
            notifyEmbeddedChanged();
            return () => {
              embeddedMountCount = Math.max(0, embeddedMountCount - 1);
              notifyEmbeddedChanged();
            };
          }, [embedded, standalone]);

          const initialSid = propSessionId || getActiveSessionId();
          const initialCachedTree = initialSid ? clientTreeCache.get(initialSid)?.tree || null : null;
          const initialView = initialSid ? clientViewCache.get(initialSid) || null : null;

          const [activeSid, setActiveSid] = useState(() => initialSid);
          const [viewSid, setViewSid] = useState(() => initialSid);
          const [pinnedExternal, setPinnedExternal] = useState(false);

          const [sessions, setSessions] = useState(() =>
            clientMetaCache.sessions.length > 0
              ? mergeSessionLists(clientMetaCache.sessions, initialSid)
              : mergeSessionLists([], initialSid)
          );
          const [health, setHealth] = useState(() => clientMetaCache.health);
          const [errorLogs, setErrorLogs] = useState(() => clientMetaCache.errors || []);
          const [reportTab, setReportTab] = useState(null); // null | "overview" | "compactions" | "handoff" | "extraction" | "errors"
          const [settingsTab, setSettingsTab] = useState(null); // null | "general" | "layout" | "automation" | "glossary"
          const [glossarySearch, setGlossarySearch] = useState("");
          const [glossaryCat, setGlossaryCat] = useState("all");
          const [tree, setTree] = useState(() => initialCachedTree);
          const [loading, setLoading] = useState(false);
          const [error, setError] = useState("");

          const [selectedItem, setSelectedItem] = useState(() => initialView?.selectedItem || null); // { kind: 'node', turn } | { kind: 'compaction', compactionId }
          const [checkedTurns, setCheckedTurns] = useState({});
          const [filter, setFilter] = useState(() => initialView?.filter || "all"); // all | main | side | pinned | open | compact
          const [search, setSearch] = useState("");
          const searchInputRef = useRef(null);
          const [viewMode, setViewMode] = useState(() => initialView?.viewMode || pluginSettings.defaultViewMode || "graph"); // graph | list
          const [showPrunes, setShowPrunes] = useState(() => Boolean(pluginSettings.showPruneMarkers || clientMetaCache.health?.settings?.showPruneMarkers));

          // v0.4.0 / v0.5.0: Pinned Intent Anchors, Lossless Verbatim Turn Peek, Handoff Pack, Inline Node Edit, JSON Import
          const [customPinDraft, setCustomPinDraft] = useState("");
          const [rawTurnOpen, setRawTurnOpen] = useState(false);
          const [rawTurnLoading, setRawTurnLoading] = useState(false);
          const [rawTurnData, setRawTurnData] = useState(null);
          const rawTurnCacheRef = useRef(new Map());
          const [handoffOpts, setHandoffOpts] = useState(() => ({
            includeSide: false,
            includeFiles: true,
            compact: false,
            handshake: pluginSettings.defaultHandoffHandshake !== false,
          }));
          const [handoffDraft, setHandoffDraft] = useState("");
          const [handoffEdited, setHandoffEdited] = useState(false);
          const [editingNode, setEditingNode] = useState(null); // null | { turn, title, branchTopic, didWhat }
          const importFileRef = useRef(null);

          const [editingGoal, setEditingGoal] = useState(false);
          const [goalDraft, setGoalDraft] = useState("");

          const [selectedModelKey, setSelectedModelKey] = useState(() => {
            const st = clientMetaCache.health?.settings;
            return st && st.provider && st.model ? st.provider + "::" + st.model : "";
          });
          const [reasoningEffort, setReasoningEffort] = useState(() =>
            String(clientMetaCache.health?.settings?.reasoningEffort || "")
          );
          const [autoAnalyze, setAutoAnalyze] = useState(() => Boolean(clientMetaCache.health?.settings?.autoAnalyze));
          const [analysisStatus, setAnalysisStatus] = useState(() =>
            initialCachedTree?.analysisStatus || { running: false, phase: "idle", done: 0, total: 0 }
          );

          const refreshErrors = useCallback(async () => {
            try {
              const eData = await apiJson("/errors?limit=50");
              const list = Array.isArray(eData?.errors) ? eData.errors : [];
              setSharedErrors(mergeServerAndLocalErrors(list));
            } catch { /* keep local errors intact */ }
          }, []);

          useEffect(() => {
            errorLogListeners.add(setErrorLogs);
            setErrorLogs(clientMetaCache.errors || []);
            return () => errorLogListeners.delete(setErrorLogs);
          }, []);

          // Allow error toast's "查看报错日志" button to jump straight into Report -> Errors tab
          useEffect(() => {
            const handler = (tab) => {
              setReportTab(tab || "overview");
              if (tab === "errors") refreshErrors();
            };
            reportOpenListeners.add(handler);
            return () => reportOpenListeners.delete(handler);
          }, [refreshErrors]);

          // Canvas pan & zoom (restored from per-session view cache on reopen; default 100% for crisp ClearType text)
          const canvasRef = useRef(null);
          const [pan, setPan] = useState(() => initialView?.pan || { x: 20, y: 14 });
          const [zoom, setZoom] = useState(() => typeof initialView?.zoom === "number" ? initialView.zoom : 1);
          const [panning, setPanning] = useState(false);
          const panStartRef = useRef(null);

          // Persist viewport & selection per session so collapsing/reopening restores exact view
          const positionedRef = useRef(Boolean(initialView?.positioned));
          useEffect(() => {
            if (!viewSid) return;
            clientViewCache.set(viewSid, {
              pan,
              zoom,
              selectedItem,
              filter,
              viewMode,
              positioned: positionedRef.current,
            });
          }, [viewSid, pan, zoom, selectedItem, filter, viewMode]);

          // Follow current DSH session automatically unless disabled in settings or user manually pinned another session
          useEffect(() => {
            if (propSessionId) {
              setActiveSid(propSessionId);
              if (!pinnedExternal && settings.autoFollowActiveSession !== false) setViewSid(propSessionId);
              return;
            }
            const sync = () => {
              const cur = getActiveSessionId();
              if (cur) {
                setActiveSid(cur);
                if (!pinnedExternal && settings.autoFollowActiveSession !== false) {
                  setViewSid((prev) => (prev === cur ? prev : cur));
                }
              }
            };
            sync();
            const iv = setInterval(sync, 900);
            return () => clearInterval(iv);
          }, [propSessionId, pinnedExternal, settings.autoFollowActiveSession]);

          // Load health (models + settings) & sessions list & error logs
          const refreshMeta = useCallback(async () => {
            try {
              const [hData, sData, eData] = await Promise.all([
                apiJson("/health"),
                apiJson("/sessions?limit=80"),
                apiJson("/errors?limit=50").catch(() => ({ errors: [] })),
              ]);
              setHealth(hData);
              if (hData?.settings) {
                const mergedSt = setPluginSettings(hData.settings);
                setAutoAnalyze(Boolean(mergedSt.autoAnalyzeOnTurnEnd ?? mergedSt.autoAnalyze));
                setShowPrunes(Boolean(mergedSt.showPruneMarkers));
                if (typeof mergedSt.showFloatingPill === "boolean" && overlayState.hidePill === mergedSt.showFloatingPill) {
                  setOverlay({ hidePill: !mergedSt.showFloatingPill });
                }
                if (mergedSt.provider && mergedSt.model) {
                  setSelectedModelKey(mergedSt.provider + "::" + mergedSt.model);
                } else {
                  setSelectedModelKey("");
                }
                setReasoningEffort(String(mergedSt.reasoningEffort || ""));
              }
              const apiList = Array.isArray(sData?.sessions) ? sData.sessions : [];
              const merged = mergeSessionLists(apiList, getActiveSessionId());
              const errs = mergeServerAndLocalErrors(Array.isArray(eData?.errors) ? eData.errors : []);
              clientMetaCache = { health: hData, sessions: merged, errors: errs, fetchedAt: Date.now() };
              setSessions(merged);
              setSharedErrors(errs);
              if (!viewSid && merged.length > 0) {
                setViewSid(merged[0].sessionId);
              }
            } catch (e) {
              // Even if API fails temporarily, populate from client session list
              const fallback = mergeSessionLists([], getActiveSessionId());
              if (fallback.length > 0) setSessions(fallback);
              setError(String(e?.message || e));
            }
          }, [viewSid]);

          // Keep session titles fresh when DSH sidebar session list or SSE bridge updates asynchronously
          useEffect(() => {
            const syncTitles = () => {
              setSessions((prev) => {
                const next = mergeSessionLists(prev, getActiveSessionId());
                if (next.length !== prev.length) return next;
                for (let i = 0; i < Math.min(next.length, 20); i += 1) {
                  if (next[i].sessionId !== prev[i].sessionId || next[i].title !== prev[i].title) return next;
                }
                return prev;
              });
            };
            bridgeStateListeners.add(syncTitles);
            const iv = setInterval(syncTitles, 2200);
            return () => {
              bridgeStateListeners.delete(syncTitles);
              clearInterval(iv);
            };
          }, []);

          useEffect(() => {
            if (!clientMetaCache.health || Date.now() - clientMetaCache.fetchedAt > 15000) {
              refreshMeta();
            }
          }, []);

          // Load tree for viewSid (uses instant cache & non-blocking silent refresh)
          const loadTree = useCallback(async (sid, silent, force) => {
            if (!sid) return;
            if (!silent) setLoading(true);
            setError("");
            try {
              const url = "/tree?sessionId=" + encodeURIComponent(sid) + (force ? "&force=1" : "");
              const data = await apiJson(url);
              if (data && data.tree) {
                const nextTree = putClientTreeCache(sid, data.tree);
                setTree(nextTree);
                if (nextTree?.analysisStatus) setAnalysisStatus(nextTree.analysisStatus);
              }
            } catch (e) {
              setError(String(e?.message || e));
            } finally {
              if (!silent) setLoading(false);
            }
          }, []);

          useEffect(() => {
            if (!viewSid) return;
            setCheckedTurns({});
            const cachedEntry = clientTreeCache.get(viewSid);
            const savedView = clientViewCache.get(viewSid);
            if (savedView) {
              positionedRef.current = Boolean(savedView.positioned);
              setPan(savedView.pan || { x: 20, y: 14 });
              setZoom(typeof savedView.zoom === "number" ? savedView.zoom : 1);
              setSelectedItem(savedView.selectedItem || null);
              setFilter(savedView.filter || "all");
              setViewMode(savedView.viewMode || "graph");
            } else {
              positionedRef.current = false;
              setSelectedItem(null);
            }
            if (cachedEntry && cachedEntry.tree) {
              // Instant 0ms render from browser cache — zero loading flash!
              setTree(cachedEntry.tree);
              if (cachedEntry.tree.analysisStatus) setAnalysisStatus(cachedEntry.tree.analysisStatus);
              // Background silent revalidation only if older than 4s
              if (Date.now() - cachedEntry.fetchedAt > 4000) {
                loadTree(viewSid, true, false);
              }
            } else {
              setTree(null);
              loadTree(viewSid, false, false);
            }
          }, [viewSid, loadTree]);

          // Poll progress while sidecar LLM is running
          useEffect(() => {
            if (!viewSid || !analysisStatus.running) return;
            const iv = setInterval(async () => {
              try {
                const st = await apiJson("/analyze/status?sessionId=" + encodeURIComponent(viewSid));
                if (st && st.status) {
                  setAnalysisStatus(st.status);
                  await loadTree(viewSid, true);
                  if (!st.status.running) {
                    if (st.status.phase === "done") {
                      showToast("提炼与审计完成，可点右上角「📊 报告」查看汇总", "ok", { actionLabel: "打开报告", actionTab: "overview", durationMs: 5500 });
                    } else if (st.status.phase === "done-with-errors") {
                      refreshErrors();
                      showToast(`已完成大部分分析，但有 ${st.status.errorCount || 1} 项报错（已存入报错日志）：${st.status.error || ""}`, "err", {
                        phase: "分析部分失败",
                        sessionTitle: tree?.title || viewSid,
                        model: st.status.model || "",
                        reasoningEffort: st.status.reasoningEffort || "",
                        persistRemote: false,
                      });
                    } else if (st.status.phase === "error") {
                      refreshErrors();
                      showToast("分析报错（已存入报错日志）：" + (st.status.error || "未知错误"), "err", {
                        phase: "后台分析报错",
                        sessionTitle: tree?.title || viewSid,
                        model: st.status.model || "",
                        reasoningEffort: st.status.reasoningEffort || "",
                        persistRemote: false,
                      });
                    }
                  }
                }
              } catch { /* ignore */ }
            }, 1400);
            return () => clearInterval(iv);
          }, [viewSid, analysisStatus.running, loadTree]);

          // Graph orientation: "horizontal" (left -> right) or "vertical" (top -> bottom for phone/tablet/narrow pane)
          const treeDirection = ov.direction === "vertical" ? "vertical" : "horizontal";
          const toggleTreeDirection = useCallback(() => {
            const nextDir = treeDirection === "vertical" ? "horizontal" : "vertical";
            setOverlay({ direction: nextDir });
          }, [treeDirection]);

          // Compute graph layout (honors visibility settings for compaction nodes, prune markers, and side-branch lanes)
          const layout = useMemo(() => {
            if (!tree) return { items: [], edges: [], width: 640, height: 260, laneCount: 1, direction: treeDirection };
            const rawNodes = Array.isArray(tree.nodes) ? tree.nodes : [];
            const visibleNodes = settings.showSideBranches === false
              ? rawNodes.filter((n) => n.branch === "main")
              : rawNodes;
            const visibleComps = settings.showCompactionNodes === false
              ? []
              : (Array.isArray(tree.compactions) ? tree.compactions : []);
            return computeWorkflowLayout(visibleNodes, visibleComps, showPrunes, treeDirection);
          }, [tree, showPrunes, treeDirection, settings.showSideBranches, settings.showCompactionNodes]);

          // Match predicate for search & filter
          const queryLower = search.trim().toLowerCase();
          const itemMatches = useCallback((it) => {
            if (it.kind === "compaction") {
              if (filter === "main" || filter === "side" || filter === "open") return false;
              if (filter === "pinned") {
                return Array.isArray(it.data?.missingPins) && it.data.missingPins.length > 0;
              }
              if (!queryLower) return true;
              return String(it.data.summaryText || "").toLowerCase().includes(queryLower);
            }
            const n = it.data;
            if (filter === "main" && n.branch !== "main") return false;
            if (filter === "side" && n.branch !== "side") return false;
            if (filter === "pinned" && !n.pinned) return false;
            if (filter === "open" && (!n.openIssues || n.openIssues.length === 0) && n.status === "done") return false;
            if (filter === "compact") return false;
            if (!queryLower) return true;
            const hay = `${n.turn} ${n.title} ${n.userTask} ${n.didWhat} ${n.branchTopic} ${(n.openIssues || []).join(" ")}`.toLowerCase();
            return hay.includes(queryLower);
          }, [filter, queryLower]);

          // Keep live ref so rapid zoom/pan events always anchor around exact current viewport coords
          const viewStateRef = useRef({ x: 20, y: 14, zoom: 1 });
          viewStateRef.current = { x: pan.x, y: pan.y, zoom };

          const clampPan = useCallback((x, y, z) => {
            const box = canvasRef.current;
            const vw = (box && box.clientWidth) || 760;
            const vh = (box && box.clientHeight) || 280;
            const contentW = Math.max(layout.width, 280) * z;
            const contentH = Math.max(layout.height, 180) * z;
            // Ensure content can never fly completely outside viewport on zoom/pan; integer px prevents subpixel text blur
            const minX = Math.min(20, vw - contentW - 48);
            const maxX = Math.max(24, vw - 120);
            const minY = Math.min(14, vh - contentH - 56);
            const maxY = Math.max(24, vh - 100);
            return {
              x: Math.round(Math.max(minX, Math.min(maxX, x))),
              y: Math.round(Math.max(minY, Math.min(maxY, y))),
            };
          }, [layout.width, layout.height]);

          // Re-clamp integer pan cleanly whenever fullscreen state changes (prevents stale offset/blur on resize)
          useEffect(() => {
            if (typeof requestAnimationFrame !== "function") return;
            const raf = requestAnimationFrame(() => {
              const cur = viewStateRef.current;
              const nextPan = clampPan(cur.x, cur.y, cur.zoom);
              if (nextPan.x !== cur.x || nextPan.y !== cur.y) {
                viewStateRef.current = { x: nextPan.x, y: nextPan.y, zoom: cur.zoom };
                setPan(nextPan);
              }
            });
            return () => cancelAnimationFrame(raf);
          }, [activeFullscreen, clampPan]);

          // Anchor-preserving zoom: keeps the exact node under viewport center (or mouse cursor) pinned in place!
          const zoomAt = useCallback((nextZoomRaw, anchorX, anchorY) => {
            const cur = viewStateRef.current;
            const nextZoom = Math.max(0.22, Math.min(1.5, Number(nextZoomRaw.toFixed(2))));
            if (nextZoom === cur.zoom) return;
            const box = canvasRef.current;
            const vw = (box && box.clientWidth) || 760;
            const vh = (box && box.clientHeight) || 280;
            const ax = typeof anchorX === "number" ? anchorX : vw * 0.5;
            const ay = typeof anchorY === "number" ? anchorY : vh * 0.45;
            const worldX = (ax - cur.x) / cur.zoom;
            const worldY = (ay - cur.y) / cur.zoom;
            const nextPan = clampPan(ax - worldX * nextZoom, ay - worldY * nextZoom, nextZoom);
            positionedRef.current = true;
            viewStateRef.current = { x: nextPan.x, y: nextPan.y, zoom: nextZoom };
            setZoom(nextZoom);
            setPan(nextPan);
          }, [clampPan]);

          // Center view on latest item (rightmost in horizontal mode, bottommost in vertical mode)
          const focusLatest = useCallback(() => {
            const box = canvasRef.current;
            if (!box || layout.items.length === 0) return;
            const z = viewStateRef.current.zoom;
            const vw = box.clientWidth || 720;
            const vh = box.clientHeight || 420;
            let nextPan;
            if (treeDirection === "vertical") {
              let bottommost = layout.items[0];
              for (const it of layout.items) {
                if (it.y + it.h > bottommost.y + bottommost.h) bottommost = it;
              }
              const targetY = Math.round(Math.min(14, vh - (bottommost.y + bottommost.h + 60) * z));
              const targetX = Math.round(vw < 520 ? Math.max(8, Math.min(20, (vw - CARD_W * z) * 0.2)) : 16);
              nextPan = { x: targetX, y: targetY };
            } else {
              let rightmost = layout.items[0];
              for (const it of layout.items) {
                if (it.x + it.w > rightmost.x + rightmost.w) rightmost = it;
              }
              const targetX = Math.round(Math.min(24, vw - (rightmost.x + rightmost.w + 48) * z));
              nextPan = { x: targetX, y: 14 };
            }
            positionedRef.current = true;
            viewStateRef.current = { x: nextPan.x, y: nextPan.y, zoom: z };
            setPan(nextPan);
          }, [layout.items, treeDirection]);

          // Automatically re-frame the latest turns whenever user toggles horizontal <-> vertical orientation
          const prevDirectionRef = useRef(treeDirection);
          useEffect(() => {
            if (prevDirectionRef.current !== treeDirection) {
              prevDirectionRef.current = treeDirection;
              if (layout.items.length > 0) {
                if (typeof requestAnimationFrame === "function") {
                  requestAnimationFrame(() => focusLatest());
                } else {
                  focusLatest();
                }
              }
            }
          }, [treeDirection, layout.items.length, focusLatest]);

          // Auto-jump to latest turn ONLY on the very first open of a session (preserve user pan/zoom on reopen!)
          const lastAutoFocusedSidRef = useRef(initialView?.positioned ? initialSid : "");
          useEffect(() => {
            if (tree && tree.sessionId && tree.sessionId !== lastAutoFocusedSidRef.current && layout.items.length > 0) {
              lastAutoFocusedSidRef.current = tree.sessionId;
              if (!positionedRef.current) {
                setTimeout(() => focusLatest(), 40);
              }
            }
          }, [tree, layout.items.length, focusLatest]);

          // Start sidecar analysis
          const triggerAnalyze = useCallback(async (mode, extra) => {
            if (!viewSid) return;
            let provider = "";
            let model = "";
            if (selectedModelKey && selectedModelKey.includes("::")) {
              const parts = selectedModelKey.split("::");
              provider = parts[0];
              model = parts.slice(1).join("::");
            }
            try {
              const resp = await apiJson("/analyze", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(Object.assign({
                  sessionId: viewSid,
                  mode: mode || "missing",
                  provider,
                  model,
                  reasoningEffort,
                }, extra || {})),
              });
              if (resp?.status) setAnalysisStatus(resp.status);
              if (resp?.alreadyComplete) {
                const isComp = mode === "compactions-missing" || mode === "compactions";
                const isTurn = mode === "turns-missing";
                showToast(
                  isComp ? t("toast.compactionsDone") : (isTurn ? t("toast.turnsDone") : t("toast.allDone")),
                  "ok",
                  {
                    actionLabel: isComp ? t("toast.openAuditTab") : t("toast.openReport"),
                    actionTab: isComp ? "compactions" : "overview",
                    durationMs: 5200,
                  }
                );
              } else {
                const effLabel = resp?.status?.reasoningEffort ? `（推理强度：${resp.status.reasoningEffort}）` : "";
                const tCnt = Number(resp?.status?.turnsTotal || 0);
                const cCnt = Number(resp?.status?.compactionsTotal || 0);
                const scopeParts = [];
                if (tCnt > 0) scopeParts.push(`${tCnt} 轮摘要`);
                if (cCnt > 0) scopeParts.push(`${cCnt} 个压缩点`);
                const scopeText = scopeParts.length > 0 ? `（本次处理 ${scopeParts.join(" + ")}）` : "";
                showToast(`独立旁路分析已启动${scopeText}${effLabel}，不影响当前对话`, "ok");
              }
            } catch (e) {
              refreshErrors();
              showToast("启动失败：" + String(e?.message || e), "err");
            }
          }, [viewSid, selectedModelKey, reasoningEffort, refreshErrors, t]);

          const stopAnalyze = useCallback(async () => {
            if (!viewSid) return;
            try {
              const resp = await apiJson("/analyze/stop", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ sessionId: viewSid }),
              });
              if (resp?.status) setAnalysisStatus(resp.status);
              showToast("已停止旁路分析", "warn");
            } catch (e) {
              showToast(String(e?.message || e), "err");
            }
          }, [viewSid]);

          const saveSettings = useCallback(async (patch) => {
            const p = patch && typeof patch === "object" ? patch : {};
            // Optimistic local UI update so language, visibility & layout toggles feel instant (0ms)
            if (p.reset === true) {
              const def = setPluginSettings(CLIENT_DEFAULT_SETTINGS);
              setAutoAnalyze(false);
              setShowPrunes(false);
              setSelectedModelKey("");
              setReasoningEffort("");
              setViewMode(def.defaultViewMode);
              setHandoffOpts((prev) => Object.assign({}, prev, { handshake: def.defaultHandoffHandshake }));
              setOverlay({
                hidePill: !def.showFloatingPill,
                opacity: def.defaultOpacity,
                mode: def.defaultOverlayMode,
                direction: isNarrowViewport ? "vertical" : "horizontal",
              });
            } else {
              const localPatch = Object.assign({}, p);
              if (typeof localPatch.autoAnalyze === "boolean" && typeof localPatch.autoAnalyzeOnTurnEnd !== "boolean") {
                localPatch.autoAnalyzeOnTurnEnd = localPatch.autoAnalyze;
                if (localPatch.autoAnalyze === true && typeof localPatch.autoAuditOnCompaction !== "boolean") {
                  localPatch.autoAuditOnCompaction = true;
                }
              } else if (typeof localPatch.autoAnalyzeOnTurnEnd === "boolean") {
                localPatch.autoAnalyze = localPatch.autoAnalyzeOnTurnEnd;
              }
              const nextSt = setPluginSettings(localPatch);
              if (typeof nextSt.autoAnalyzeOnTurnEnd === "boolean") setAutoAnalyze(nextSt.autoAnalyzeOnTurnEnd);
              if (typeof nextSt.showPruneMarkers === "boolean") setShowPrunes(nextSt.showPruneMarkers);
              if (typeof p.showFloatingPill === "boolean") setOverlay({ hidePill: !p.showFloatingPill });
              if (typeof p.defaultOpacity === "number") setOverlay({ opacity: p.defaultOpacity });
              if (typeof p.defaultOverlayMode === "string") setOverlay({ mode: p.defaultOverlayMode });
              if (typeof p.defaultViewMode === "string") setViewMode(p.defaultViewMode);
              if (typeof p.defaultHandoffHandshake === "boolean") {
                setHandoffOpts((prev) => Object.assign({}, prev, { handshake: p.defaultHandoffHandshake }));
              }
              if (typeof p.defaultDirection === "string") {
                const effDir = p.defaultDirection === "auto"
                  ? (isNarrowViewport && nextSt.autoVerticalOnNarrow !== false ? "vertical" : "horizontal")
                  : p.defaultDirection;
                setOverlay({ direction: effDir });
              }
            }
            try {
              const resp = await apiJson("/settings", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(p),
              });
              if (resp?.settings) {
                const synced = setPluginSettings(resp.settings);
                setAutoAnalyze(Boolean(synced.autoAnalyzeOnTurnEnd ?? synced.autoAnalyze));
                setShowPrunes(Boolean(synced.showPruneMarkers));
                if (clientMetaCache.health) {
                  clientMetaCache.health = Object.assign({}, clientMetaCache.health, { settings: synced });
                }
              }
            } catch { /* keep local settings */ }
          }, []);

          const saveNodeUpdate = useCallback(async (patch) => {
            if (!viewSid) return;
            try {
              const resp = await apiJson("/node/update", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(Object.assign({ sessionId: viewSid }, patch)),
              });
              if (resp?.tree) {
                setTree(putClientTreeCache(viewSid, resp.tree));
                showToast("已更新节点", "ok");
              }
            } catch (e) {
              showToast("更新失败：" + String(e?.message || e), "err");
            }
          }, [viewSid]);

          // v0.4.0: Pinned Intent Anchor mutations
          const mutatePin = useCallback(async (payload, okMsg) => {
            if (!viewSid) return;
            try {
              const resp = await apiJson("/pin", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(Object.assign({ sessionId: viewSid }, payload)),
              });
              if (resp?.tree) {
                setTree(putClientTreeCache(viewSid, resp.tree));
                if (okMsg) showToast(okMsg, "ok");
              }
            } catch (e) {
              showToast("更新锚点失败：" + String(e?.message || e), "err");
            }
          }, [viewSid]);

          const toggleTurnPin = useCallback((turn, currentlyPinned, e) => {
            if (e) e.stopPropagation();
            mutatePin(
              { action: "toggle-turn", turn },
              currentlyPinned ? `已取消 T${turn} 原意锚点` : `已将 T${turn} 钉选为原意锚点（压缩审计将重点守护）`
            );
          }, [mutatePin]);

          // v0.4.0 / v0.5.0: Lazy-load lossless verbatim turn content on demand (keyed by endSeq so live turns stay fresh!)
          const selectedTurnNum = selectedItem && selectedItem.kind === "node" ? selectedItem.turn : null;
          useEffect(() => {
            setRawTurnOpen(false);
            setRawTurnData(null);
            setRawTurnLoading(false);
            setEditingNode(null);
          }, [viewSid, selectedTurnNum]);

          const loadRawTurn = useCallback(async (turnNo, endSeqHint) => {
            if (!viewSid || !Number.isFinite(Number(turnNo))) return;
            const cacheKey = `${viewSid}::${turnNo}::${endSeqHint ?? "0"}`;
            if (rawTurnCacheRef.current.has(cacheKey)) {
              setRawTurnData(rawTurnCacheRef.current.get(cacheKey));
              return;
            }
            setRawTurnLoading(true);
            try {
              const resp = await apiJson(`/turn-raw?sessionId=${encodeURIComponent(viewSid)}&turn=${encodeURIComponent(turnNo)}`);
              if (resp?.raw) {
                rawTurnCacheRef.current.set(cacheKey, resp.raw);
                setRawTurnData(resp.raw);
              }
            } catch (e) {
              showToast("读取本轮原文失败：" + String(e?.message || e), "err");
            } finally {
              setRawTurnLoading(false);
            }
          }, [viewSid]);

          // v0.5.0: Export & Import `.intent-tree.json` snapshot (inspired by official @deepseek-ai/dsh-timeline)
          const exportTreeJson = useCallback(() => {
            if (!tree) return;
            try {
              const payload = {
                format: "dsh-intent-tree-snapshot",
                version: CLIENT_VERSION,
                exportedAt: new Date().toISOString(),
                sessionId: tree.sessionId,
                title: tree.title,
                cwd: tree.cwd,
                mainlineGoal: tree.mainlineGoal,
                lockMainline: Boolean(tree.lockMainline),
                pins: tree.pins || [],
                nodes: tree.nodes || [],
                compactions: tree.compactions || [],
                officialTaskTrees: tree.officialTaskTrees || [],
                contextHealth: tree.contextHealth || {},
              };
              const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              const safeName = String(tree.title || tree.sessionId || "intent-tree").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 48);
              a.href = url;
              a.download = `${safeName}.intent-tree.json`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 1500);
              showToast("已导出原意进程树快照（.intent-tree.json）", "ok");
            } catch (e) {
              showToast("导出失败：" + String(e?.message || e), "err");
            }
          }, [tree]);

          const handleImportFile = useCallback(async (e) => {
            const file = e?.target?.files?.[0];
            if (e?.target) e.target.value = "";
            if (!file || !viewSid) return;
            try {
              const text = await file.text();
              const parsed = JSON.parse(text);
              const resp = await apiJson("/import", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ sessionId: viewSid, snapshot: parsed }),
              });
              if (resp?.tree) {
                setTree(putClientTreeCache(viewSid, resp.tree));
                showToast("已合并导入原意锚点、节点摘要与压缩审计结果", "ok");
              }
            } catch (err) {
              showToast("导入快照失败：" + String(err?.message || err), "err");
            }
          }, [viewSid]);

          // DSH 0.4.0 native jump to Trajectory call (`slotProps.inspectCall`)
          const canJumpTrajectory = Boolean(slotProps && typeof slotProps.inspectCall === "function" && viewSid === activeSid);
          const jumpToToolCall = useCallback((callId) => {
            if (!callId || !slotProps || typeof slotProps.inspectCall !== "function") return;
            try {
              slotProps.inspectCall(String(callId));
            } catch (e) {
              showToast("跳转轨迹失败：" + String(e?.message || e), "err");
            }
          }, [slotProps]);

          // Keep Handoff Pack preview in sync when tree or options change (unless user manually edited it)
          const generatedHandoff = useMemo(() => formatHandoffPack(tree, handoffOpts), [tree, handoffOpts]);
          useEffect(() => {
            if (!handoffEdited) setHandoffDraft(generatedHandoff);
          }, [generatedHandoff, handoffEdited]);
          useEffect(() => {
            setHandoffEdited(false);
          }, [viewSid, handoffOpts]);

          // v0.4.0 / v0.5.0: Unified keyboard shortcuts (`/` search, `[`/`]` step turns, `Esc` layered dismiss: Modal -> Edit -> Drawer -> CSS Fullscreen)
          useEffect(() => {
            const onKeyDown = (e) => {
              const tag = String(e.target?.tagName || "").toLowerCase();
              const isEditable = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;
              if (e.key === "Escape") {
                if (settingsTab) {
                  e.stopPropagation();
                  setSettingsTab(null);
                  return;
                }
                if (reportTab) {
                  e.stopPropagation();
                  setReportTab(null);
                  return;
                }
                if (editingNode) {
                  e.stopPropagation();
                  setEditingNode(null);
                  return;
                }
                if (selectedItem) {
                  e.stopPropagation();
                  setSelectedItem(null);
                  return;
                }
                if (activeFullscreen && typeof document !== "undefined" && !(document.fullscreenElement || document.webkitFullscreenElement)) {
                  if (isOverlayMode) setOverlay({ fullscreen: false });
                  setCssFullscreen(false);
                  setIsFullscreen(false);
                }
                return;
              }
              if (isEditable || e.ctrlKey || e.metaKey || e.altKey) return;
              if (e.key === "/") {
                if (searchInputRef.current) {
                  e.preventDefault();
                  searchInputRef.current.focus();
                }
                return;
              }
              if ((e.key === "[" || e.key === "]") && tree && Array.isArray(tree.nodes) && tree.nodes.length > 0) {
                const matchedTurns = layout.items
                  .filter((it) => it.kind === "node" && itemMatches(it))
                  .map((it) => it.data.turn);
                if (matchedTurns.length === 0) return;
                e.preventDefault();
                const curIdx = selectedItem?.kind === "node" ? matchedTurns.indexOf(selectedItem.turn) : -1;
                const nextIdx = e.key === "]"
                  ? (curIdx < 0 ? 0 : Math.min(matchedTurns.length - 1, curIdx + 1))
                  : (curIdx < 0 ? matchedTurns.length - 1 : Math.max(0, curIdx - 1));
                setSelectedItem({ kind: "node", turn: matchedTurns[nextIdx] });
              }
            };
            window.addEventListener("keydown", onKeyDown);
            return () => window.removeEventListener("keydown", onKeyDown);
          }, [settingsTab, reportTab, editingNode, selectedItem, activeFullscreen, isOverlayMode, tree, layout.items, itemMatches]);

          // Toggle node multi-select
          const toggleCheck = (turn, e) => {
            if (e) e.stopPropagation();
            setCheckedTurns((prev) => {
              const next = Object.assign({}, prev);
              if (next[turn]) delete next[turn];
              else next[turn] = true;
              return next;
            });
          };

          const checkedNodeList = useMemo(() => {
            if (!tree) return [];
            return (tree.nodes || []).filter((n) => checkedTurns[n.turn]);
          }, [tree, checkedTurns]);

          // Active detail object
          const activeDetail = useMemo(() => {
            if (!tree || !selectedItem) return null;
            if (selectedItem.kind === "node") {
              const node = (tree.nodes || []).find((n) => n.turn === selectedItem.turn);
              return node ? { kind: "node", data: node } : null;
            }
            if (selectedItem.kind === "compaction") {
              const comp = (tree.compactions || []).find((c) => c.compactionId === selectedItem.compactionId);
              return comp ? { kind: "compaction", data: comp } : null;
            }
            return null;
          }, [tree, selectedItem]);

          // Canvas pan handlers
          const onCanvasMouseDown = (e) => {
            if (e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest(".dit-node, .dit-compact-card, button, input, select")) return;
            setPanning(true);
            panStartRef.current = { mx: e.clientX, my: e.clientY, px: pan.x, py: pan.y };
          };

          useEffect(() => {
            if (!panning) return;
            const onMove = (e) => {
              if (!panStartRef.current) return;
              positionedRef.current = true;
              setPan({
                x: Math.round(panStartRef.current.px + (e.clientX - panStartRef.current.mx)),
                y: Math.round(panStartRef.current.py + (e.clientY - panStartRef.current.my)),
              });
            };
            const onUp = () => setPanning(false);
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
            return () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
          }, [panning]);

          // Touch pan (1-finger) & pinch-zoom (2-finger) for mobile / tablet screens
          const touchStateRef = useRef(null);
          const onCanvasTouchStart = (e) => {
            if (!e.touches || e.touches.length === 0) return;
            if (e.touches.length === 1) {
              if (e.target && e.target.closest && e.target.closest("button, input, select, a, label")) return;
              const t = e.touches[0];
              touchStateRef.current = {
                mode: "pan",
                sx: t.clientX,
                sy: t.clientY,
                px: viewStateRef.current.x,
                py: viewStateRef.current.y,
                moved: false,
              };
            } else if (e.touches.length === 2) {
              const t0 = e.touches[0];
              const t1 = e.touches[1];
              const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || 1;
              const box = canvasRef.current;
              const rect = box ? box.getBoundingClientRect() : { left: 0, top: 0 };
              touchStateRef.current = {
                mode: "pinch",
                dist,
                startZoom: viewStateRef.current.zoom,
                cx: (t0.clientX + t1.clientX) / 2 - rect.left,
                cy: (t0.clientY + t1.clientY) / 2 - rect.top,
              };
            }
          };
          const onCanvasTouchMove = (e) => {
            const st = touchStateRef.current;
            if (!st || !e.touches) return;
            if (st.mode === "pan" && e.touches.length === 1) {
              const t = e.touches[0];
              const dx = t.clientX - st.sx;
              const dy = t.clientY - st.sy;
              if (!st.moved && Math.hypot(dx, dy) < 7) return;
              st.moved = true;
              if (e.cancelable) e.preventDefault();
              positionedRef.current = true;
              const nextPan = clampPan(st.px + dx, st.py + dy, viewStateRef.current.zoom);
              viewStateRef.current = { x: nextPan.x, y: nextPan.y, zoom: viewStateRef.current.zoom };
              setPan(nextPan);
            } else if (st.mode === "pinch" && e.touches.length === 2) {
              if (e.cancelable) e.preventDefault();
              const t0 = e.touches[0];
              const t1 = e.touches[1];
              const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY) || st.dist;
              const box = canvasRef.current;
              const rect = box ? box.getBoundingClientRect() : { left: 0, top: 0 };
              const cx = (t0.clientX + t1.clientX) / 2 - rect.left;
              const cy = (t0.clientY + t1.clientY) / 2 - rect.top;
              zoomAt(st.startZoom * (dist / st.dist), cx, cy);
            }
          };
          const onCanvasTouchEnd = (e) => {
            if (!e.touches || e.touches.length === 0) {
              touchStateRef.current = null;
            }
          };

          const onCanvasWheel = (e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const box = canvasRef.current;
              const rect = box ? box.getBoundingClientRect() : null;
              const ax = rect ? e.clientX - rect.left : undefined;
              const ay = rect ? e.clientY - rect.top : undefined;
              const factor = e.deltaY > 0 ? 0.9 : 1.11;
              zoomAt(viewStateRef.current.zoom * factor, ax, ay);
            } else if (treeDirection === "vertical") {
              positionedRef.current = true;
              const deltaX = e.shiftKey ? e.deltaY * 0.85 : e.deltaX;
              const deltaY = e.shiftKey ? 0 : e.deltaY * 0.85;
              setPan((p) => clampPan(p.x - deltaX, p.y - deltaY, viewStateRef.current.zoom));
            } else {
              positionedRef.current = true;
              const deltaX = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? 0 : e.deltaY * 0.8);
              const deltaY = e.shiftKey ? e.deltaY * 0.8 : 0;
              setPan((p) => clampPan(p.x - deltaX, p.y - deltaY, viewStateRef.current.zoom));
            }
          };

          const stats = tree?.stats || {};
          const unsummarizedTurns = Math.max(0, Number(stats.totalTurns || 0) - Number(stats.llmTurns || 0));
          const summaryCompList = (Array.isArray(tree?.compactions) ? tree.compactions : []).filter((c) => c.kind === "summary" && c.summaryText);
          const unauditedCompactions = Number.isFinite(Number(stats.unauditedCompactions))
            ? Number(stats.unauditedCompactions)
            : summaryCompList.filter((c) => !c.audit).length;
          const incrementalOnly = settings.incrementalOnly !== false;
          const models = Array.isArray(health?.models) ? health.models : [];
          const selectedModelObj = models.find((m) => (m.provider + "::" + m.model) === selectedModelKey) || null;
          const modelEfforts = Array.isArray(selectedModelObj?.reasoningEfforts) ? selectedModelObj.reasoningEfforts : [];
          const clearAllErrors = async () => {
            try {
              await apiJson("/errors/clear", { method: "POST" });
              setSharedErrors([]);
              showToast("已清空报错日志", "ok");
            } catch (e) {
              setSharedErrors([]);
              showToast("清空失败：" + String(e?.message || e), "err", { skipLog: true });
            }
          };

          /* ── Render Top Bar ── */
          const canDragShell = !embedded && !standalone && !activeFullscreen;
          const topBar = h("div", {
            className: "dit-topbar" + (canDragShell ? " draggable" : ""),
            title: canDragShell ? "按住顶部空白处拖拽可自由移动窗口位置" : undefined,
            onMouseDown: canDragShell ? onDragStart : undefined,
          },
            canDragShell ? h("span", { className: "dit-grip", title: "拖动移动窗口" }, "⋮⋮") : null,
            h("span", { className: "dit-brand", title: getTermTooltip("intent_tree", activeLocale, t("brand")) },
              h("span", { className: "dit-pill-dot" + (analysisStatus.running ? " busy" : "") }),
              t("brand")
            ),
            // Session switcher (shows exact DSH sidebar session titles; allows cross-session quoting)
            h("select", {
              className: "dit-select",
              style: { maxWidth: 240 },
              value: viewSid || "",
              title: "切换要查看的会话（可跨会话引用节点释放到当前窗口）",
              onChange: (e) => {
                const next = e.target.value;
                setViewSid(next);
                setPinnedExternal(next !== activeSid);
              },
            },
              sessions.length === 0 && viewSid
                ? h("option", { value: viewSid },
                    (readClientSessionCatalog().byId.get(viewSid)?.title) || tree?.title || viewSid
                  )
                : sessions.map((s) => {
                    const label = (s.title || s.sessionId).slice(0, 28);
                    return h("option", { key: s.sessionId, value: s.sessionId },
                      (s.sessionId === activeSid ? t("session.currentPrefix") : "") +
                      label +
                      (s.cachedCompactions ? ` [${s.cachedCompactions}C]` : "")
                    );
                  })
            ),
            pinnedExternal && activeSid && viewSid !== activeSid
              ? h("button", {
                  type: "button",
                  className: "dit-btn warn",
                  onClick: () => { setPinnedExternal(false); setViewSid(activeSid); },
                }, t("btn.backCurrent"))
              : null,
            h("span", { className: "dit-sep" }),

            // Sidecar model selector + native reasoning effort selector + analyze buttons
            !settings.compactToolbar ? h("select", {
              className: "dit-select",
              style: { maxWidth: 165 },
              value: selectedModelKey,
              title: getTermTooltip("sidecar_model", activeLocale, "仅用于本插件后台提炼概括与审计压缩（完全独立于 DSH 主对话和系统子代理）"),
              onChange: (e) => {
                const val = e.target.value;
                setSelectedModelKey(val);
                const parts = val.split("::");
                const nextObj = models.find((m) => (m.provider + "::" + m.model) === val) || null;
                const nextEfforts = Array.isArray(nextObj?.reasoningEfforts) ? nextObj.reasoningEfforts : [];
                const keepEffort = reasoningEffort && nextEfforts.some((ef) => ef.id === reasoningEffort) ? reasoningEffort : "";
                setReasoningEffort(keepEffort);
                saveSettings({ provider: parts[0] || "", model: parts.slice(1).join("::") || "", reasoningEffort: keepEffort });
              },
            },
              h("option", { value: "" }, t("model.auto")),
              selectedModelKey && !models.some((m) => (m.provider + "::" + m.model) === selectedModelKey)
                ? h("option", { key: "__saved__", value: selectedModelKey }, selectedModelKey.replace("::", " / "))
                : null,
              models.map((m) => h("option", { key: m.provider + "::" + m.model, value: m.provider + "::" + m.model },
                `${m.providerName} / ${m.modelName}`
              ))
            ) : null,
            !settings.compactToolbar && modelEfforts.length > 0
              ? h("select", {
                  className: "dit-select",
                  style: { maxWidth: 122 },
                  value: reasoningEffort,
                  title: getTermTooltip("reasoning_effort", activeLocale, "调节当前提炼模型的推理强度（仅对本插件旁路提炼生效）"),
                  onChange: (e) => {
                    const ef = e.target.value;
                    setReasoningEffort(ef);
                    saveSettings({ reasoningEffort: ef });
                  },
                },
                  h("option", { value: "" },
                    selectedModelObj?.defaultReasoningEffort
                      ? t("effort.defaultNamed", { name: (modelEfforts.find((ef) => ef.id === selectedModelObj.defaultReasoningEffort)?.name) || selectedModelObj.defaultReasoningEffort })
                      : t("effort.default")
                  ),
                  modelEfforts.map((ef) => h("option", { key: ef.id, value: ef.id }, t("effort.prefix", { name: ef.name })))
                )
              : null,
            analysisStatus.running
              ? h("button", { type: "button", className: "dit-btn danger", onClick: stopAnalyze },
                  t("btn.stop", { done: analysisStatus.done, total: analysisStatus.total })
                )
              : h(react.Fragment, null,
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (!incrementalOnly || unsummarizedTurns > 0 ? " primary" : ""),
                    title: incrementalOnly
                      ? getTermTooltip("sidecar_model", activeLocale, "仅提炼尚未生成旁路摘要的新轮次（自动跳过已完成轮次，绝不重复耗费 Token）")
                      : "当前已关闭「仅增量处理」，点击将重新提炼全部未手动编辑的轮次",
                    onClick: () => triggerAnalyze(incrementalOnly ? "turns-missing" : "turns-all"),
                  }, incrementalOnly
                    ? (unsummarizedTurns > 0 ? t("btn.extract", { n: unsummarizedTurns }) : t("btn.extractAllDone"))
                    : t("btn.reextractAll", { n: stats.totalTurns || 0 })
                  ),
                  stats.summaryCompactions > 0
                    ? h("button", {
                        type: "button",
                        className: "dit-btn" + (!incrementalOnly || unauditedCompactions > 0 ? " warn" : ""),
                        title: incrementalOnly
                          ? getTermTooltip("compaction_audit", activeLocale, "仅审计尚未审计过的压缩点（自动跳过已审压缩；全量重审请使用单独的「重审全部压缩」选项）")
                          : "当前已关闭「仅增量处理」，点击将全量重审所有压缩点",
                        onClick: () => triggerAnalyze(incrementalOnly ? "compactions-missing" : "compactions-all"),
                      }, incrementalOnly
                        ? (unauditedCompactions > 0
                            ? t("btn.auditPending", { n: unauditedCompactions })
                            : t("btn.auditAllDone", { n: stats.summaryCompactions }))
                        : t("btn.reauditAll", { n: stats.summaryCompactions })
                      )
                    : null,
                  incrementalOnly && settings.showReauditAllBtn && stats.summaryCompactions > 0
                    ? h("button", {
                        type: "button",
                        className: "dit-btn",
                        title: "单独选项：强制重新审计当前会话的全部压缩点（覆盖已有审计结果）",
                        onClick: () => triggerAnalyze("compactions-all"),
                      }, t("btn.reauditAllShort"))
                    : null
                ),
            h("button", {
              type: "button",
              className: "dit-btn" + (reportTab && reportTab !== "errors" && reportTab !== "handoff" ? " active" : ""),
              title: getTermTooltip("context_radar", activeLocale, "打开项目总览、上下文健康雷达、压缩审查与提炼报告"),
              onClick: () => { setSettingsTab(null); setReportTab((prev) => (prev && prev !== "errors" && prev !== "handoff" ? null : "overview")); },
            }, t("btn.report")),
            h("button", {
              type: "button",
              className: "dit-btn" + (reportTab === "handoff" ? " active" : ""),
              title: getTermTooltip("handoff_handshake", activeLocale, "生成跨会话交接包（主线目标 + 原意锚点 + 未决项）"),
              onClick: () => { setSettingsTab(null); setReportTab((prev) => (prev === "handoff" ? null : "handoff")); },
            }, t("btn.handoff")),
            errorLogs.length > 0
              ? h("button", {
                  type: "button",
                  className: "dit-btn danger",
                  title: "查看插件持久保存的报错记录与原始返回片段",
                  onClick: () => {
                    setSettingsTab(null);
                    refreshErrors();
                    setReportTab((prev) => (prev === "errors" ? null : "errors"));
                  },
                }, t("btn.errors", { n: errorLogs.length }))
              : null,
            !settings.compactToolbar ? h("label", {
              style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: "var(--dsw-alias-label-secondary,#9aa4b8)", cursor: "pointer" },
              title: t("settings.opt.autoAnalyzeOnTurnEnd.desc"),
            },
              h("input", {
                type: "checkbox",
                checked: autoAnalyze,
                onChange: (e) => {
                  const v = e.target.checked;
                  setAutoAnalyze(v);
                  saveSettings({ autoAnalyze: v });
                },
              }),
              t("btn.autoExtract")
            ) : null,
            h("button", {
              type: "button",
              className: "dit-btn",
              title: "强制重新读取最新会话记录（不清空当前画布）",
              onClick: () => { loadTree(viewSid, Boolean(tree), true); refreshMeta(); },
            }, loading ? t("btn.refreshing") : t("btn.refresh")),

            // Right side: Settings + view switch + direction + fullscreen + screen-wide popout + overlay sizing
            h("div", { style: { marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "nowrap" } },
              h("button", {
                type: "button",
                className: "dit-btn" + (settingsTab ? " active" : ""),
                title: t("settings.title"),
                onClick: () => { setReportTab(null); setSettingsTab((prev) => (prev ? null : "general")); },
              }, t("btn.settings")),
              h("button", {
                type: "button",
                className: "dit-btn" + (viewMode === "graph" ? " active" : ""),
                onClick: () => setViewMode("graph"),
              }, t("btn.graph")),
              viewMode === "graph"
                ? h("button", {
                    type: "button",
                    className: "dit-btn" + (treeDirection === "vertical" ? " active" : ""),
                    title: t("settings.lbl.direction"),
                    onClick: toggleTreeDirection,
                  }, treeDirection === "vertical" ? t("btn.vertical") : t("btn.horizontal"))
                : null,
              h("button", {
                type: "button",
                className: "dit-btn" + (viewMode === "list" ? " active" : ""),
                onClick: () => setViewMode("list"),
              }, t("btn.list")),
              h("span", { className: "dit-sep" }),
              standalone && standaloneConfig?.topmostSupported
                ? h("button", {
                    type: "button",
                    className: "dit-btn" + (topmost ? " active" : ""),
                    title: t("settings.opt.popoutAlwaysOnTop.desc"),
                    onClick: toggleTopmost,
                  }, topmost ? t("btn.topmostOn") : t("btn.topmostOff"))
                : null,
              !standalone && !settings.compactToolbar
                ? h("button", {
                    type: "button",
                    className: "dit-btn",
                    title: getTermTooltip("popout_sse", activeLocale, t("btn.popout")),
                    onClick: () => openScreenPopout(viewSid),
                  }, t("btn.popout"))
                : null,
              h("button", {
                type: "button",
                className: "dit-btn" + (activeFullscreen ? " active" : ""),
                title: t("btn.fullscreen"),
                onClick: toggleFullscreen,
              }, activeFullscreen ? t("btn.exitFullscreen") : t("btn.fullscreen")),
              !embedded && !standalone ? h(react.Fragment, null,
                !activeFullscreen && !settings.compactToolbar ? h(react.Fragment, null,
                  h("span", { className: "dit-sep" }),
                  h("label", {
                    className: "dit-opacity-wrap",
                    title: t("settings.lbl.opacity"),
                    onMouseDown: (e) => e.stopPropagation(),
                  },
                    h("span", null, t("btn.opacity", { n: Math.round((ov.opacity ?? 0.94) * 100) })),
                    h("input", {
                      type: "range",
                      className: "dit-opacity-slider",
                      min: 30,
                      max: 100,
                      step: 2,
                      value: Math.round((ov.opacity ?? 0.94) * 100),
                      onChange: (e) => setOverlay({ opacity: Number(e.target.value) / 100 }),
                    })
                  ),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (ov.mode === "quarter" ? " active" : ""),
                    onClick: () => setOverlay({ mode: "quarter", dockHeightVh: 28 }),
                  }, t("btn.quarter")),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (ov.mode === "half" ? " active" : ""),
                    onClick: () => setOverlay({ mode: "half", dockHeightVh: 48 }),
                  }, t("btn.half")),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (ov.mode === "float" ? " active" : ""),
                    onClick: () => setOverlay({ mode: "float" }),
                  }, t("btn.float")),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (ov.mode === "wide" ? " active" : ""),
                    onClick: () => setOverlay({ mode: "wide" }),
                  }, t("btn.wide")),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (ov.hidePill ? " active" : ""),
                    title: t("settings.opt.showFloatingPill.desc"),
                    onClick: () => {
                      const nextHide = !ov.hidePill;
                      saveSettings({ showFloatingPill: !nextHide });
                      showToast(
                        nextHide
                          ? t("settings.opt.showFloatingPill.desc")
                          : t("settings.opt.showFloatingPill"),
                        "info",
                        { durationMs: 3600 }
                      );
                    },
                  }, ov.hidePill ? t("btn.pillHide") : t("btn.pillShow"))
                ) : null,
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  title: t("btn.collapse") + ` (${SURFACE.shortcutLabel})`,
                  onClick: async () => {
                    if (activeFullscreen) await exitAllFullscreen();
                    setOverlay({ open: false, fullscreen: false });
                  },
                }, t("btn.collapse"))
              ) : null
            )
          );

          /* ── Render Subbar: Mainline Goal + Filters + Stats ── */
          const subBar = settings.showSubbar === false ? null : h("div", { className: "dit-subbar" },
            editingGoal
              ? h("div", { style: { display: "inline-flex", alignItems: "center", gap: 5, flex: "1 1 260px" } },
                  h("input", {
                    className: "dit-input",
                    style: { flex: 1, minWidth: 180 },
                    value: goalDraft,
                    placeholder: t("sub.mainlinePlaceholder"),
                    onChange: (e) => setGoalDraft(e.target.value),
                    onKeyDown: (e) => {
                      if (e.key === "Enter") {
                        setEditingGoal(false);
                        saveNodeUpdate({ mainlineGoal: goalDraft, lockMainline: true });
                      } else if (e.key === "Escape") {
                        setEditingGoal(false);
                      }
                    },
                  }),
                  h("button", {
                    type: "button",
                    className: "dit-btn primary",
                    onClick: () => {
                      setEditingGoal(false);
                      saveNodeUpdate({ mainlineGoal: goalDraft, lockMainline: true });
                    },
                  }, t("settings.done")),
                  h("button", { type: "button", className: "dit-btn", onClick: () => setEditingGoal(false) }, "✕")
                )
              : h("div", {
                  className: "dit-goal-chip",
                  title: getTermTooltip("mainline_side", activeLocale, (tree?.mainlineGoal || t("sub.mainlinePlaceholder"))),
                  onClick: () => { setGoalDraft(tree?.mainlineGoal || ""); setEditingGoal(true); },
                },
                  h("span", { style: { fontWeight: 700, color: "var(--dit-accent-text, #7c9bff)" } }, (tree?.lockMainline ? "📌 " : "🎯 ") + t("sub.mainline")),
                  h("span", { style: { overflow: "hidden", textOverflow: "ellipsis" } }, tree?.mainlineGoal || t("sub.mainlinePlaceholder"))
                ),

            settings.showSessionModeBadge !== false && tree?.sessionMode?.label
              ? h("span", {
                  className: "dit-stat-pill",
                  title: `DSH Mode: ${tree.sessionMode.label} (${tree.sessionMode.id})`,
                  style: { color: "#38bdf8", border: "1px solid rgba(56,189,248,0.28)" },
                }, tree.sessionMode.label)
              : null,
            h("span", { className: "dit-stat-pill" }, t("sub.turns", { n: stats.totalTurns || 0 })),
            h("span", { className: "dit-stat-pill", style: { color: "var(--dit-accent-text, #7c9bff)" } }, t("sub.main", { n: stats.mainTurns || 0 })),
            settings.showSideBranches !== false
              ? h("span", { className: "dit-stat-pill", style: { color: "#a78bfa" } }, t("sub.side", { n: stats.sideTurns || 0 }))
              : null,
            // Official dsh-timeline-inspired segmented status progress bar + elapsed duration
            settings.showSegmentedProgress !== false ? (() => {
              const sc = tree?.contextHealth?.statusCounts;
              const tot = Number(stats.totalTurns || 0);
              if (!sc || tot <= 0) return null;
              const segs = [
                { k: "done", n: sc.done || 0, c: "#10b981", lbl: "Done" },
                { k: "partial", n: sc.partial || 0, c: "#3b82f6", lbl: "In Progress" },
                { k: "exploring", n: sc.exploring || 0, c: "#8b5cf6", lbl: "Side" },
                { k: "aborted", n: sc.aborted || 0, c: "#f59e0b", lbl: "Aborted" },
                { k: "blocked", n: sc.blocked || 0, c: "#ef4444", lbl: "Blocked" },
              ].filter((s) => s.n > 0);
              const tip = segs.map((s) => `${s.lbl} ${s.n} (${Math.round((s.n / tot) * 100)}%)`).join(" · ");
              const dur = formatDurationMs(tree?.contextHealth?.elapsedMs);
              return h(react.Fragment, null,
                h("div", { className: "dit-seg-bar", title: tip },
                  segs.map((s) => h("span", { key: s.k, className: "dit-seg", style: { width: (s.n / tot) * 100 + "%", background: s.c } }))
                ),
                dur ? h("span", { className: "dit-stat-pill", title: tip }, `⏱ ${dur}`) : null
              );
            })() : null,
            h("span", {
              className: "dit-stat-pill",
              style: { color: stats.summaryCompactions ? "#fbbf24" : undefined },
              title: getTermTooltip("compaction_audit", activeLocale, ""),
            }, t("sub.compact", { n: stats.summaryCompactions || 0 })),
            (tree?.pins?.length || 0) > 0
              ? h("span", {
                  className: "dit-stat-pill",
                  style: { color: "#f59e0b", cursor: "pointer", border: "1px solid rgba(245,158,11,0.35)" },
                  title: getTermTooltip("intent_anchor", activeLocale, t("sub.pins", { n: tree.pins.length })),
                  onClick: () => setFilter((f) => (f === "pinned" ? "all" : "pinned")),
                }, t("sub.pins", { n: tree.pins.length }))
              : null,
            (tree?.contextHealth?.truncatedTurnsCount || 0) > 0
              ? h("span", {
                  className: "dit-stat-pill",
                  style: { color: "#fb923c" },
                  title: getTermTooltip("lowered_cap", activeLocale, t("sub.truncated", { n: tree.contextHealth.truncatedTurnsCount })),
                }, t("sub.truncated", { n: tree.contextHealth.truncatedTurnsCount }))
              : null,
            stats.openIssuesCount > 0
              ? h("span", { className: "dit-stat-pill", style: { color: "#f87171" } }, t("sub.openIssues", { n: stats.openIssuesCount }))
              : null,

            analysisStatus.running
              ? h("span", { className: "dit-stat-pill", style: { color: "var(--dit-warn-text, #fbbf24)" } },
                  `⏳ ${analysisStatus.phase}`
                )
              : null,

            h("div", { style: { marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4 } },
              [
                ["all", t("filter.all")],
                ["main", t("filter.main")],
                ["side", t("filter.side")],
                ["pinned", t("filter.pinned")],
                ["open", t("filter.open")],
                ["compact", t("filter.compact")],
              ].map(([k, lbl]) => h("button", {
                key: k,
                type: "button",
                className: "dit-btn" + (filter === k ? " active" : ""),
                onClick: () => setFilter(k),
              }, lbl)),
              h("input", {
                ref: searchInputRef,
                className: "dit-input",
                style: { width: 120 },
                value: search,
                placeholder: t("search.placeholder"),
                onChange: (e) => setSearch(e.target.value),
              }),
              h("button", {
                type: "button",
                className: "dit-btn",
                style: { padding: "2px 7px", fontWeight: 700 },
                title: t("settings.tab.glossary"),
                onClick: () => { setReportTab(null); setSettingsTab("glossary"); },
              }, t("btn.glossaryQuick"))
            )
          );

          /* ── Render Graph Canvas ── */
          const graphView = h("div", {
            ref: canvasRef,
            className: "dit-canvas-wrap" + (panning ? " panning" : ""),
            onMouseDown: onCanvasMouseDown,
            onTouchStart: onCanvasTouchStart,
            onTouchMove: onCanvasTouchMove,
            onTouchEnd: onCanvasTouchEnd,
            onTouchCancel: onCanvasTouchEnd,
            onWheel: onCanvasWheel,
          },
            error
              ? h("div", { style: { padding: 24, color: "#f87171" } }, "加载失败：", error)
              : !tree || layout.items.length === 0
                ? h("div", { style: { padding: 28, color: "var(--dsw-alias-label-secondary,#94a3b8)", textAlign: "center" } },
                    loading ? "正在读取会话日志与压缩点…" : "当前会话还没有对话轮次。发送一条消息后这里会自动生成任务进程树。"
                  )
                : h("div", {
                    className: "dit-canvas-stage",
                    style: {
                      width: layout.width,
                      height: layout.height,
                      transform: Math.abs(zoom - 1) < 0.001
                        ? `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px)`
                        : `translate(${Math.round(pan.x)}px, ${Math.round(pan.y)}px) scale(${zoom})`,
                    },
                  },
                    // Swimlane backgrounds (Horizontal rows OR Vertical columns)
                    Array.from({ length: layout.laneCount }).map((_, laneIdx) =>
                      treeDirection === "vertical"
                        ? h("div", {
                            key: "lane-v-" + laneIdx,
                            className: "dit-lane-band vertical",
                            style: {
                              left: laneIdx === 0 ? 0 : V_PAD_X + laneIdx * COL_W - 18,
                              width: laneIdx === 0 ? V_PAD_X + CARD_W + 22 : COL_W,
                              background: laneIdx === 0 ? "rgba(77,107,254,0.035)" : "transparent",
                            },
                          },
                            h("span", { className: "dit-lane-tag" }, laneIdx === 0 ? t("lane.main") : t("lane.side", { n: laneIdx }))
                          )
                        : h("div", {
                            key: "lane-h-" + laneIdx,
                            className: "dit-lane-band",
                            style: {
                              top: laneIdx === 0 ? 0 : PAD_Y + laneIdx * LANE_H - 18,
                              height: laneIdx === 0 ? PAD_Y + CARD_H + 18 : LANE_H,
                              background: laneIdx === 0 ? "rgba(77,107,254,0.035)" : "transparent",
                            },
                          },
                            h("span", { className: "dit-lane-tag" }, laneIdx === 0 ? "MAINLINE · 项目主线 & 压缩关卡" : `SIDE BRANCH · 支线泳道 #${laneIdx}`)
                          )
                    ),

                    // SVG Bezier Edges
                    h("svg", {
                      width: layout.width,
                      height: layout.height,
                      style: { position: "absolute", inset: 0, pointerEvents: "none", overflow: "visible" },
                    },
                      layout.edges.map((e) => h("path", {
                        key: e.id,
                        d: bezierPath(e),
                        fill: "none",
                        stroke: e.kind === "compact" ? "#f59e0b" : e.kind === "side" ? "#8b5cf6" : "#4d6bfe",
                        strokeWidth: e.kind === "main" ? 2.4 : 1.8,
                        strokeDasharray: e.kind === "side" ? "6 4" : undefined,
                        opacity: e.kind === "side" ? 0.72 : 0.82,
                      }))
                    ),

                    // Nodes & Compaction Gate Cards
                    layout.items.map((it) => {
                      const matched = itemMatches(it);
                      if (it.kind === "compaction") {
                        const c = it.data;
                        const isSel = selectedItem && selectedItem.kind === "compaction" && selectedItem.compactionId === c.compactionId;
                        const lostCount = c.audit
                          ? (c.audit.lostRequirements || []).length
                          : (c.localMissedHints || []).length;
                        const rangeText = c.coveredTurnRange
                          ? `覆 T${c.coveredTurnRange.from}~T${c.coveredTurnRange.to}`
                          : `seq ${c.summarySeq}`;
                        return h("div", {
                          key: it.id,
                          className: "dit-compact-card" + (isSel ? " active" : "") + (!matched ? " dimmed" : ""),
                          style: { left: it.x, top: it.y, width: it.w, height: it.h },
                          onClick: () => setSelectedItem({ kind: "compaction", compactionId: c.compactionId }),
                        },
                          h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 } },
                            h("span", { style: { fontWeight: 700, fontSize: 11.5, color: "var(--dit-warn-text, #fbbf24)" } },
                              c.kind === "summary" ? t("compact.title", { n: c.summaryIndex || c.index }) : t("compact.prune")
                            ),
                            c.audit
                              ? h("span", {
                                  className: "dit-badge",
                                  style: {
                                    background: c.audit.fidelityScore >= 80 ? "rgba(16,185,129,0.2)" : "rgba(239,68,68,0.22)",
                                    color: c.audit.fidelityScore >= 80 ? "#34d399" : "#fca5a5",
                                  },
                                }, t("compact.fidelity", { n: c.audit.fidelityScore }))
                              : null
                          ),
                          h("div", { style: { fontSize: 11, color: "var(--dsw-alias-label-primary,#fde68a)" } },
                            `${rangeText} · -${formatTokens(c.shadowedTokenCount)} tok`
                          ),
                          h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 10.5 } },
                            (c.missingPins && c.missingPins.length > 0)
                              ? h("span", { style: { color: "#f87171", fontWeight: 700 } }, t("compact.missingPins", { n: c.missingPins.length }))
                              : lostCount > 0
                                ? h("span", { style: { color: "var(--dit-danger-text, #fca5a5)", fontWeight: 600 } }, t("compact.lost", { n: lostCount }))
                                : h("span", { style: { color: "var(--dsw-alias-label-secondary,#cbd5e1)" } }, t("compact.openHint")),
                            h("span", { style: { opacity: 0.7 } }, c.manual ? t("compact.manual") : t("compact.auto"))
                          )
                        );
                      }

                      const n = it.data;
                      const stMeta = STATUS_META[n.status] || STATUS_META.partial;
                      const isSel = selectedItem && selectedItem.kind === "node" && selectedItem.turn === n.turn;
                      const isChecked = Boolean(checkedTurns[n.turn]);
                      const openCount = Array.isArray(n.openIssues) ? n.openIssues.length : 0;
                      const turnTok = Number(n.tokenUsage?.inputTokens || 0) + Number(n.tokenUsage?.outputTokens || 0);
                      const footHint = openCount > 0
                        ? t("card.openCount", { n: openCount })
                        : turnTok > 0
                          ? `${n.source === "llm" ? "✦ " : ""}${formatTokens(turnTok)}${n.toolsCount > 0 ? t("card.tools", { n: n.toolsCount }) : ""}`
                          : (n.source === "llm" ? t("card.llmDone") : t("card.fastParse"));

                      return h("div", {
                        key: it.id,
                        className: "dit-node dit-branch-" + n.branch + (n.pinned ? " pinned" : "") + (isSel ? " active" : "") + (isChecked ? " checked" : "") + (!matched ? " dimmed" : ""),
                        style: { left: it.x, top: it.y, width: it.w, height: it.h },
                        onClick: () => setSelectedItem({ kind: "node", turn: n.turn }),
                      },
                        h("div", { className: "dit-node-head" },
                          h("input", {
                            type: "checkbox",
                            checked: isChecked,
                            title: "勾选以批量提取引用",
                            onClick: (e) => e.stopPropagation(),
                            onChange: (e) => toggleCheck(n.turn, e),
                          }),
                          h("span", { className: "dit-turn-tag" }, `T${n.turn}`),
                          h("span", {
                            className: "dit-badge",
                            style: n.branch === "main"
                              ? { background: "rgba(77,107,254,0.16)", color: "var(--dit-accent-text, #8aa5ff)" }
                              : { background: "rgba(139,92,246,0.18)", color: "var(--dit-side-text, #c4b5fd)" },
                          }, n.branch === "main" ? t("card.main", { n: n.relevance }) : t("card.side", { topic: (n.branchTopic || "").slice(0, 6) })),
                          h("button", {
                            type: "button",
                            className: "dit-pin-btn" + (n.pinned ? " on" : ""),
                            title: getTermTooltip("intent_anchor", activeLocale, n.pinned ? "已钉选为原意锚点（点击取消）" : "钉选为原意锚点"),
                            onClick: (e) => toggleTurnPin(n.turn, Boolean(n.pinned), e),
                          }, "📌"),
                          h("span", {
                            className: "dit-badge",
                            style: { marginLeft: "auto", background: stMeta.bg, color: stMeta.color },
                          }, `${n.completion}%`)
                        ),
                        h("div", { className: "dit-node-title", title: n.title }, n.title),
                        h("div", { className: "dit-node-brief" },
                          (n.source === "llm" ? "✦ " : "") + (n.didWhat || n.userTask)
                        ),
                        (settings.showNodeMeta !== false || settings.showCardQuickRecall !== false) ? h("div", { className: "dit-node-foot" },
                          settings.showNodeMeta !== false
                            ? h("span", { style: { fontSize: 10.5, color: openCount > 0 ? "#fbbf24" : "var(--dsw-alias-label-secondary,#8d97ab)" } },
                                footHint
                              )
                            : h("span"),
                          settings.showCardQuickRecall !== false
                            ? h("button", {
                                type: "button",
                                className: "dit-mini-quote",
                                title: getTermTooltip("quote_recall", activeLocale, t("btn.quote")),
                                onClick: (e) => {
                                  e.stopPropagation();
                                  releaseToCurrentSession(
                                    formatNodeRecall(n, viewSid !== activeSid ? tree?.title : ""),
                                    `T${n.turn} ${n.title}`,
                                    "quote"
                                  );
                                },
                              }, t("btn.quote"))
                            : null
                        ) : null
                      );
                    })
                  ),

            // Canvas zoom/locate/direction controls
            h("div", { className: "dit-canvas-controls" },
              h("button", {
                type: "button",
                className: "dit-btn" + (treeDirection === "vertical" ? " active" : ""),
                title: treeDirection === "vertical" ? "当前：竖向进程树（点击切换横向）" : "当前：横向进程树（点击切换竖向，适合手机/平板）",
                onClick: toggleTreeDirection,
              }, treeDirection === "vertical" ? "⇅" : "⇄"),
              h("button", { type: "button", className: "dit-btn", title: "缩小（锚定当前视口中心）", onClick: () => zoomAt(viewStateRef.current.zoom - 0.1) }, "-"),
              h("button", {
                type: "button",
                className: "dit-btn",
                style: { minWidth: 44, justifyContent: "center" },
                title: "点击恢复 100% 原始清晰比例（不丢失当前位置）",
                onClick: () => zoomAt(1),
              }, Math.round(zoom * 100) + "%"),
              h("button", { type: "button", className: "dit-btn", title: "放大（锚定当前视口中心）", onClick: () => zoomAt(viewStateRef.current.zoom + 0.1) }, "+"),
              h("button", {
                type: "button",
                className: "dit-btn",
                onClick: () => {
                  const startPan = treeDirection === "vertical" ? { x: 14, y: 12 } : { x: 20, y: 14 };
                  positionedRef.current = true;
                  viewStateRef.current = { x: startPan.x, y: startPan.y, zoom: viewStateRef.current.zoom };
                  setPan(startPan);
                },
              }, t("btn.origin")),
              h("button", { type: "button", className: "dit-btn", onClick: focusLatest }, t("btn.latest"))
            )
          );

          /* ── Render Compact List View ── */
          const listView = h("div", { className: "dit-list-wrap" },
            layout.items.filter(itemMatches).map((it) => {
              if (it.kind === "compaction") {
                const c = it.data;
                const isSel = selectedItem && selectedItem.kind === "compaction" && selectedItem.compactionId === c.compactionId;
                return h("div", {
                  key: it.id,
                  className: "dit-list-row" + (isSel ? " active" : ""),
                  style: { borderColor: "rgba(245,158,11,0.5)", background: "rgba(245,158,11,0.08)" },
                  onClick: () => setSelectedItem({ kind: "compaction", compactionId: c.compactionId }),
                },
                  h("span", { style: { fontWeight: 700, color: "var(--dit-warn-text, #fbbf24)" } }, `⚡ 压缩 #${c.summaryIndex || c.index}`),
                  h("span", null, c.coveredTurnRange ? `覆盖 T${c.coveredTurnRange.from}~T${c.coveredTurnRange.to}` : `seq ${c.summarySeq}`),
                  h("span", { style: { color: "var(--dsw-alias-label-secondary,#9aa4b8)" } }, `-${formatTokens(c.shadowedTokenCount)} tok`),
                  c.audit ? h("span", { className: "dit-badge", style: { background: "rgba(16,185,129,0.16)", color: "var(--dit-ok-text, #34d399)" } }, `保真 ${c.audit.fidelityScore}%`) : null,
                  h("span", { style: { marginLeft: "auto", opacity: 0.75 } }, "查看压缩摘要与遗漏项 →")
                );
              }
              const n = it.data;
              const stMeta = STATUS_META[n.status] || STATUS_META.partial;
              const isSel = selectedItem && selectedItem.kind === "node" && selectedItem.turn === n.turn;
              return h("div", {
                key: it.id,
                className: "dit-list-row dit-branch-" + n.branch + (n.pinned ? " pinned" : "") + (isSel ? " active" : ""),
                onClick: () => setSelectedItem({ kind: "node", turn: n.turn }),
              },
                h("input", {
                  type: "checkbox",
                  style: { flexShrink: 0 },
                  checked: Boolean(checkedTurns[n.turn]),
                  onClick: (e) => e.stopPropagation(),
                  onChange: (e) => toggleCheck(n.turn, e),
                }),
                h("span", { className: "dit-turn-tag", style: { width: 36, flexShrink: 0 } }, `T${n.turn}`),
                h("button", {
                  type: "button",
                  className: "dit-pin-btn" + (n.pinned ? " on" : ""),
                  title: n.pinned ? "已钉选为原意锚点（点击取消）" : "钉选为原意锚点",
                  onClick: (e) => toggleTurnPin(n.turn, Boolean(n.pinned), e),
                }, "📌"),
                h("span", {
                  className: "dit-badge",
                  style: Object.assign({ flexShrink: 0 }, n.branch === "main"
                    ? { background: "rgba(77,107,254,0.16)", color: "var(--dit-accent-text, #8aa5ff)" }
                    : { background: "rgba(139,92,246,0.18)", color: "var(--dit-side-text, #c4b5fd)" }),
                }, n.branch === "main" ? t("filter.main") : t("filter.side")),
                h("div", { style: { flex: "1 1 0", minWidth: 0, overflow: "hidden" } },
                  h("div", { style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, n.title),
                  h("div", { style: { fontSize: 11, color: "var(--dsw-alias-label-secondary,#9aa4b8)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, n.didWhat)
                ),
                h("span", { className: "dit-badge", style: { flexShrink: 0, background: stMeta.bg, color: stMeta.color } }, `${stMeta.label} ${n.completion}%`),
                settings.showCardQuickRecall !== false ? h("button", {
                  type: "button",
                  className: "dit-mini-quote",
                  style: { flexShrink: 0 },
                  onClick: (e) => {
                    e.stopPropagation();
                    releaseToCurrentSession(formatNodeRecall(n, viewSid !== activeSid ? tree?.title : ""), `T${n.turn} ${n.title}`, "quote");
                  },
                }, t("btn.quote")) : null
              );
            })
          );

          /* ── Render Detail Drawer (Node OR Compaction Point) ── */
          let drawer = null;
          if (activeDetail && activeDetail.kind === "node") {
            const n = activeDetail.data;
            const stMeta = STATUS_META[n.status] || STATUS_META.partial;
            drawer = h("div", { className: "dit-drawer" },
              h("div", { className: "dit-drawer-head" },
                h("div", { style: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 } },
                  h("span", { className: "dit-turn-tag" }, `Turn #${n.turn}`),
                  h("span", {
                    className: "dit-badge",
                    style: { background: stMeta.bg, color: stMeta.color },
                  }, `${stMeta.label} ${n.completion}%`),
                  h("span", { style: { fontSize: 10.5, color: "var(--dsw-alias-label-secondary,#8d97ab)" } },
                    n.source === "llm" ? "✦ 子代理提炼" : "快速预解析"
                  )
                ),
                h("button", { type: "button", className: "dit-btn", onClick: () => setSelectedItem(null) }, "✕")
              ),
              h("div", { className: "dit-drawer-body" },
                editingNode && editingNode.turn === n.turn
                  ? h("div", { className: "dit-section", style: { gap: 6, padding: 8, borderRadius: 8, border: "1px solid rgba(77,107,254,0.4)", background: "rgba(77,107,254,0.06)" } },
                      h("div", { className: "dit-section-label" }, "✏️ 编辑本节点（保存后锁定为手动修改，增量提炼不覆盖）"),
                      h("input", {
                        className: "dit-input",
                        value: editingNode.title,
                        placeholder: "节点标题（48字以内）",
                        onChange: (e) => setEditingNode((p) => Object.assign({}, p, { title: e.target.value })),
                      }),
                      h("input", {
                        className: "dit-input",
                        value: editingNode.branchTopic,
                        placeholder: "支线/主线主题标签（如：主线推进 / 排错调试）",
                        onChange: (e) => setEditingNode((p) => Object.assign({}, p, { branchTopic: e.target.value })),
                      }),
                      h("textarea", {
                        className: "dit-handoff-area",
                        style: { minHeight: 82, fontSize: 11.5 },
                        value: editingNode.didWhat,
                        placeholder: "本轮做了什么 / 关键结论备注…",
                        onChange: (e) => setEditingNode((p) => Object.assign({}, p, { didWhat: e.target.value })),
                      }),
                      h("div", { style: { display: "flex", gap: 6 } },
                        h("button", {
                          type: "button",
                          className: "dit-btn primary",
                          onClick: () => {
                            const draft = editingNode;
                            setEditingNode(null);
                            saveNodeUpdate({ turn: n.turn, title: draft.title, branchTopic: draft.branchTopic, didWhat: draft.didWhat });
                          },
                        }, "保存修改"),
                        h("button", { type: "button", className: "dit-btn", onClick: () => setEditingNode(null) }, "取消")
                      )
                    )
                  : h("div", { style: { fontWeight: 700, fontSize: 13.5, lineHeight: 1.35 } }, n.title),

                // Quick mainline/side toggle, pin anchor toggle, inline edit & status selector
                h("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } },
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (n.pinned ? " warn" : ""),
                    title: "钉选后该轮将成为「防遗忘原意锚点」，每次上下文压缩审计与跨会话交接包都会重点核查",
                    onClick: (e) => toggleTurnPin(n.turn, Boolean(n.pinned), e),
                  }, n.pinned ? "📌 已钉锚点" : "📌 设为锚点"),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (editingNode && editingNode.turn === n.turn ? " active" : ""),
                    title: "手动修改本节点标题、标签与结论备注",
                    onClick: () => setEditingNode((prev) => (prev && prev.turn === n.turn ? null : { turn: n.turn, title: n.title || "", branchTopic: n.branchTopic || "", didWhat: n.didWhat || "" })),
                  }, "✏️ 编辑"),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (n.branch === "main" ? " active" : ""),
                    onClick: () => saveNodeUpdate({ turn: n.turn, branch: "main" }),
                  }, "归为主线"),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (n.branch === "side" ? " active" : ""),
                    onClick: () => saveNodeUpdate({ turn: n.turn, branch: "side" }),
                  }, "归为支线"),
                  h("select", {
                    className: "dit-select",
                    value: n.status,
                    onChange: (e) => {
                      const st = e.target.value;
                      saveNodeUpdate({ turn: n.turn, status: st, completion: st === "done" ? 100 : n.completion });
                    },
                  },
                    Object.keys(STATUS_META).map((k) => h("option", { key: k, value: k }, STATUS_META[k].label))
                  ),
                  h("span", { style: { fontSize: 11, color: "var(--dsw-alias-label-secondary,#8d97ab)" } },
                    `相关性 ${n.relevance}%`
                  )
                ),

                h("div", { className: "dit-section" },
                  h("div", { className: "dit-section-label" }, "我本轮下发的任务（原意）"),
                  h("div", { className: "dit-box" }, n.userTask || "（无）")
                ),

                h("div", { className: "dit-section" },
                  h("div", { className: "dit-section-label" }, "做了什么 / 产出与可选项"),
                  h("div", { className: "dit-box" }, n.didWhat || "（无）")
                ),

                h("div", { className: "dit-section" },
                  h("div", { className: "dit-section-label" }, "与项目主线的关系"),
                  h("div", { className: "dit-box" }, n.mainlineRelation || "—")
                ),

                h("div", { className: "dit-section" },
                  h("div", { className: "dit-section-label" }, `待解决问题 / 未决项 (${(n.openIssues || []).length})`),
                  Array.isArray(n.openIssues) && n.openIssues.length > 0
                    ? n.openIssues.map((iss, idx) => h("div", { key: idx, className: "dit-issue-row" },
                        h("span", null, "• " + iss),
                        h("button", {
                          type: "button",
                          className: "dit-mini-quote",
                          onClick: () => releaseToCurrentSession(
                            `请继续处理 Turn #${n.turn}（${n.title}）遗留的待解决问题：\n- ${iss}`,
                            `T${n.turn} 待解决`,
                            "draft"
                          ),
                        }, "释放")
                      ))
                    : h("div", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-secondary,#8d97ab)" } }, "无明显遗留待解项")
                ),

                n.touchedFiles && n.touchedFiles.length > 0
                  ? h("div", { className: "dit-section" },
                      h("div", { className: "dit-section-label" }, "涉及文件"),
                      h("div", { className: "dit-box", style: { fontSize: 11 } }, n.touchedFiles.join("\n"))
                    )
                  : null,

                // v0.4.0: Lossless Verbatim Turn Peek (on-demand read from hot-cached session log)
                h("div", { className: "dit-section" },
                  h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
                    h("span", { className: "dit-section-label" }, "📜 本轮无损原文（逐字原话 & 工具轨迹）"),
                    h("button", {
                      type: "button",
                      className: "dit-btn",
                      style: { padding: "1px 7px", fontSize: 10.5 },
                      onClick: () => {
                        const next = !rawTurnOpen;
                        setRawTurnOpen(next);
                        if (next && !rawTurnData) loadRawTurn(n.turn, n.endSeq);
                      },
                    }, rawTurnOpen ? "收起原文" : "展开查看原文")
                  ),
                  rawTurnOpen
                    ? rawTurnLoading
                      ? h("div", { className: "dit-box", style: { opacity: 0.75 } }, "正在从会话日志提取本轮无损原文…")
                      : rawTurnData
                        ? h("div", { style: { display: "flex", flexDirection: "column", gap: 6 } },
                            h("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11, opacity: 0.8 } },
                              h("span", null, `模型：${rawTurnData.model || "—"}`),
                              h("span", null, `输入 ${formatTokens(rawTurnData.usage?.inputTokens)} / 输出 ${formatTokens(rawTurnData.usage?.outputTokens)}`),
                              rawTurnData.usage?.cacheReadTokens > 0
                                ? h("span", null, `缓存 ${formatTokens(rawTurnData.usage.cacheReadTokens)}`)
                                : null,
                              rawTurnData.userPrompts?.length > 0
                                ? h("button", {
                                    type: "button",
                                    className: "dit-mini-quote",
                                    style: { marginLeft: "auto" },
                                    onClick: () => {
                                      const fullUser = rawTurnData.userPrompts.map((p) => p.text).join("\n\n");
                                      releaseToCurrentSession(`【Turn #${n.turn} 用户逐字原话】\n${fullUser}`, `T${n.turn} 原始原话`, "quote");
                                    },
                                  }, "引用用户原话")
                                : null
                            ),
                            rawTurnData.userPrompts?.length > 0
                              ? h("pre", { className: "dit-raw-pre" },
                                  rawTurnData.userPrompts.map((p, idx) => (rawTurnData.userPrompts.length > 1 ? `[输入 #${idx + 1}]\n` : "") + p.text).join("\n\n---\n\n")
                                )
                              : h("div", { className: "dit-box", style: { opacity: 0.7 } }, "本轮无显式人类输入文本"),
                            rawTurnData.todos?.length > 0
                              ? h("div", { className: "dit-box", style: { fontSize: 11 } },
                                  "📋 本轮 Todo 快照：\n" + rawTurnData.todos.map((td) => `${td.status === "completed" || td.status === "done" ? "✅" : "⬜"} ${td.content}`).join("\n")
                                )
                              : null,
                            rawTurnData.tools?.length > 0
                              ? h("details", null,
                                  h("summary", { style: { cursor: "pointer", fontSize: 11, opacity: 0.85 } }, `🔧 工具调用轨迹 (${rawTurnData.tools.length} 次${rawTurnData.toolErrors?.length ? `，报错 ${rawTurnData.toolErrors.length}` : ""})`),
                                  canJumpTrajectory
                                    ? h("div", { className: "dit-raw-pre", style: { marginTop: 4, display: "flex", flexDirection: "column", gap: 3 } },
                                        rawTurnData.tools.map((tl, idx) =>
                                          h("div", { key: tl.callId || idx, style: { display: "flex", alignItems: "center", gap: 6 } },
                                            h("span", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                                              `${idx + 1}. ${tl.ptc ? "[PTC] " : ""}${tl.name}${tl.target ? `(${tl.target})` : ""}`
                                            ),
                                            tl.callId
                                              ? h("button", {
                                                  type: "button",
                                                  className: "dit-mini-quote",
                                                  style: { flexShrink: 0, padding: "0 5px", fontSize: 10 },
                                                  title: "在 DSH 官方「轨迹」标签页中定位此工具调用",
                                                  onClick: () => jumpToToolCall(tl.callId),
                                                }, "🎯 轨迹")
                                              : null
                                          )
                                        )
                                      )
                                    : h("pre", { className: "dit-raw-pre", style: { marginTop: 4 } },
                                        rawTurnData.tools.map((tl, idx) => `${idx + 1}. ${tl.ptc ? "[PTC] " : ""}${tl.name}${tl.target ? `(${tl.target})` : ""}`).join("\n")
                                      )
                                )
                              : null,
                            rawTurnData.assistantTexts?.length > 0
                              ? h("details", null,
                                  h("summary", { style: { cursor: "pointer", fontSize: 11, opacity: 0.85 } }, `💬 助手完整回复 (${rawTurnData.assistantTexts.length} 段)`),
                                  h("pre", { className: "dit-raw-pre", style: { marginTop: 4 } },
                                    rawTurnData.assistantTexts.map((a) => a.text).join("\n\n---\n\n")
                                  )
                                )
                              : null
                          )
                        : h("div", { className: "dit-box", style: { opacity: 0.7 } }, "暂无原文数据")
                    : null
                )
              ),
              h("div", { className: "dit-drawer-foot" },
                h("button", {
                  type: "button",
                  className: "dit-btn primary",
                  onClick: () => releaseToCurrentSession(formatNodeRecall(n, viewSid !== activeSid ? tree?.title : ""), `T${n.turn} ${n.title}`, "quote"),
                }, "引用块插入当前会话"),
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  onClick: () => releaseToCurrentSession(formatNodeRecall(n, viewSid !== activeSid ? tree?.title : ""), `T${n.turn} ${n.title}`, "draft"),
                }, "写入输入框"),
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  onClick: () => releaseToCurrentSession(formatNodeRecall(n, ""), "", "copy"),
                }, "复制"),
                canJumpTrajectory && n.firstToolCallId
                  ? h("button", {
                      type: "button",
                      className: "dit-btn",
                      title: "切换到 DSH 官方「轨迹」视图并定位本轮工具调用",
                      onClick: () => jumpToToolCall(n.firstToolCallId),
                    }, "🎯 跳至轨迹")
                  : null,
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  disabled: analysisStatus.running,
                  onClick: () => triggerAnalyze("turn", { turn: n.turn }),
                }, "重析本轮")
              )
            );
          } else if (activeDetail && activeDetail.kind === "compaction") {
            const c = activeDetail.data;
            const audit = c.audit;
            drawer = h("div", { className: "dit-drawer" },
              h("div", { className: "dit-drawer-head" },
                h("div", { style: { display: "flex", alignItems: "center", gap: 6 } },
                  h("span", { style: { color: "var(--dit-warn-text, #fbbf24)" } },
                    c.kind === "summary" ? `⚡ 压缩点 #${c.summaryIndex || c.index}` : "✂ 工具裁剪点"
                  ),
                  h("span", { style: { fontSize: 11, color: "var(--dsw-alias-label-secondary,#9aa4b8)" } },
                    formatTime(c.time)
                  )
                ),
                h("button", { type: "button", className: "dit-btn", onClick: () => setSelectedItem(null) }, "✕")
              ),
              h("div", { className: "dit-drawer-body" },
                h("div", { className: "dit-box", style: { fontSize: 11.5 } },
                  `触发位置：Turn #${c.afterTurn} 附近（${c.manual ? "手动 /compact" : "自动触发"}）\n` +
                  `覆盖轮次：${c.coveredTurnRange ? `Turn #${c.coveredTurnRange.from} ~ Turn #${c.coveredTurnRange.to}（共 ${c.coveredTurns.length} 轮）` : "—"}\n` +
                  `回收 Token：约 ${formatTokens(c.shadowedTokenCount)} tokens\n` +
                  `摘要模型：${c.provider && c.model ? `${c.provider}/${c.model}` : "未记录"}`
                ),

                c.missingPins && c.missingPins.length > 0
                  ? h("div", { className: "dit-section" },
                      h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
                        h("span", { className: "dit-section-label", style: { color: "#f87171" } }, `📌 锚点防遗忘告警 (${c.missingPins.length} 条锚点未见于此摘要)`),
                        h("button", {
                          type: "button",
                          className: "dit-mini-quote",
                          onClick: () => releaseToCurrentSession(
                            `【原意锚点防遗忘召回 · 压缩 #${c.summaryIndex || c.index}】以下已钉选硬约束在压缩摘要中覆盖率过低，请务必重新锚定：\n` +
                            c.missingPins.map((mp) => `- ${mp.turn ? `[T${mp.turn}] ` : "[全局约束] "}${mp.text}`).join("\n"),
                            `召回 ${c.missingPins.length} 条缺失锚点`,
                            "quote"
                          ),
                        }, "一键召回缺失锚点")
                      ),
                      c.missingPins.map((mp, idx) => h("div", { key: mp.id || idx, className: "dit-lost-row" },
                        h("div", null,
                          h("strong", { style: { color: "#f59e0b" } }, mp.turn ? `📌 [T${mp.turn}] ` : "📌 [全局约束] "),
                          mp.text,
                          h("span", { style: { marginLeft: 6, fontSize: 10.5, opacity: 0.75 } }, `(摘要匹配 ${mp.coverage}%)`)
                        )
                      ))
                    )
                  : null,

                audit
                  ? h(react.Fragment, null,
                      h("div", { className: "dit-section" },
                        h("div", { className: "dit-section-label" }, `子代理保真度审计 · ${audit.fidelityScore}/100`),
                        h("div", { className: "dit-box" }, audit.summaryDigest || "已完成审计")
                      ),
                      audit.lostRequirements && audit.lostRequirements.length > 0
                        ? h("div", { className: "dit-section" },
                            h("div", { className: "dit-section-label", style: { color: "#f87171" } }, `被压缩遗漏/弱化的用户原意 (${audit.lostRequirements.length})`),
                            audit.lostRequirements.map((lr, idx) => h("div", { key: idx, className: "dit-lost-row" },
                              h("div", null,
                                h("strong", { style: { color: lr.severity === "high" ? "#f87171" : "#fbbf24" } }, `[T${lr.turn}] `),
                                lr.requirement
                              ),
                              h("div", { style: { display: "flex", gap: 5 } },
                                h("button", {
                                  type: "button",
                                  className: "dit-mini-quote",
                                  onClick: () => releaseToCurrentSession(lr.recallPrompt, `恢复 T${lr.turn} 原意`, "quote"),
                                }, "引用块召回"),
                                h("button", {
                                  type: "button",
                                  className: "dit-btn",
                                  style: { padding: "1px 6px", fontSize: 10.5 },
                                  onClick: () => releaseToCurrentSession(lr.recallPrompt, "", "draft"),
                                }, "写入输入框")
                              )
                            ))
                          )
                        : null,
                      audit.distortionWarnings && audit.distortionWarnings.length > 0
                        ? h("div", { className: "dit-section" },
                            h("div", { className: "dit-section-label", style: { color: "var(--dit-warn-text, #fbbf24)" } }, "疑似原意偏差"),
                            audit.distortionWarnings.map((w, idx) => h("div", { key: idx, className: "dit-issue-row" }, "⚠ " + w))
                          )
                        : null,
                      audit.keptPoints && audit.keptPoints.length > 0
                        ? h("div", { className: "dit-section" },
                            h("div", { className: "dit-section-label", style: { color: "var(--dit-ok-text, #34d399)" } }, "摘要已保留的核心点"),
                            h("div", { className: "dit-box" }, audit.keptPoints.map((k) => "• " + k).join("\n"))
                          )
                        : null
                    )
                  : c.localMissedHints && c.localMissedHints.length > 0
                    ? h("div", { className: "dit-section" },
                        h("div", { className: "dit-section-label", style: { color: "var(--dit-warn-text, #fbbf24)" } }, `快速初筛：摘要中较少提及的轮次 (${c.localMissedHints.length})`),
                        c.localMissedHints.map((hint, idx) => h("div", { key: idx, className: "dit-issue-row" },
                          h("span", null, `[T${hint.turn}] ${hint.userPromptPreview}`),
                          h("button", {
                            type: "button",
                            className: "dit-mini-quote",
                            onClick: () => setSelectedItem({ kind: "node", turn: hint.turn }),
                          }, "看T" + hint.turn)
                        ))
                      )
                    : null,

                h("div", { className: "dit-section" },
                  h("div", { className: "dit-section-label" }, "压缩生成的摘要原文（到底摘了什么）"),
                  h("div", { className: "dit-box", style: { maxHeight: 280, overflowY: "auto", fontSize: 11.5 } },
                    c.summaryText || "（本次压缩未记录文本摘要）"
                  )
                )
              ),
              h("div", { className: "dit-drawer-foot" },
                c.kind === "summary"
                  ? h("button", {
                      type: "button",
                      className: "dit-btn warn",
                      disabled: analysisStatus.running,
                      onClick: () => triggerAnalyze("compactions", { compactionId: c.compactionId }),
                    }, audit ? "重新深度审计此压缩" : "子代理深度审计此压缩")
                  : null,
                c.kind === "summary" && unauditedCompactions > (audit ? 0 : 1)
                  ? h("button", {
                      type: "button",
                      className: "dit-btn",
                      disabled: analysisStatus.running,
                      onClick: () => triggerAnalyze("compactions-missing"),
                    }, t("btn.auditRest", { n: unauditedCompactions }))
                  : null,
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  onClick: () => releaseToCurrentSession(
                    `【引用压缩点 #${c.summaryIndex || c.index} 摘要】\n${c.summaryText || ""}`,
                    `压缩 #${c.summaryIndex || c.index} 摘要`,
                    "quote"
                  ),
                }, "引用此摘要"),
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  onClick: () => releaseToCurrentSession(c.summaryText || "", "", "copy"),
                }, "复制原文")
              )
            );
          }

          /* ── Batch Multi-Select Release Bar ── */
          const batchBar = checkedNodeList.length > 0
            ? h("div", { className: "dit-batch-bar" },
                h("span", { style: { fontWeight: 600 } }, `已选 ${checkedNodeList.length} 轮概括`),
                h("button", {
                  type: "button",
                  className: "dit-btn primary",
                  onClick: () => releaseToCurrentSession(
                    formatBatchRecall(checkedNodeList, tree),
                    `进程树 ${checkedNodeList.map((n) => "T" + n.turn).join(",")}`,
                    "quote"
                  ),
                }, "引用块插入当前会话"),
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  onClick: () => releaseToCurrentSession(formatBatchRecall(checkedNodeList, tree), "", "draft"),
                }, "写入输入框"),
                h("button", {
                  type: "button",
                  className: "dit-btn",
                  onClick: () => releaseToCurrentSession(formatBatchRecall(checkedNodeList, tree), "", "copy"),
                }, "复制"),
                h("button", { type: "button", className: "dit-btn", onClick: () => setCheckedTurns({}) }, "清空")
              )
            : null;

          /* ── Unified 4-Tab Report & Error Log Modal ── */
          let reportModal = null;
          if (reportTab) {
            const allNodes = Array.isArray(tree?.nodes) ? tree.nodes : [];
            const mainNodes = allNodes.filter((n) => n.branch === "main");
            const sideNodes = allNodes.filter((n) => n.branch === "side");
            const llmNodes = allNodes.filter((n) => n.source === "llm");
            const summaryComps = (Array.isArray(tree?.compactions) ? tree.compactions : []).filter((c) => c.kind === "summary");
            const auditedComps = summaryComps.filter((c) => c.audit);
            const avgFidelity = auditedComps.length > 0
              ? Math.round(auditedComps.reduce((a, c) => a + Number(c.audit?.fidelityScore || 0), 0) / auditedComps.length)
              : null;
            const allLost = [];
            const allDistortions = [];
            for (const c of auditedComps) {
              const cIdx = c.summaryIndex || c.index;
              for (const lr of (c.audit?.lostRequirements || [])) {
                allLost.push(Object.assign({ compIdx: cIdx }, lr));
              }
              for (const w of (c.audit?.distortionWarnings || [])) {
                allDistortions.push({ compIdx: cIdx, text: w });
              }
            }
            allLost.sort((a, b) => (a.severity === "high" ? 0 : 1) - (b.severity === "high" ? 0 : 1));
            const allOpenItems = [];
            for (const n of allNodes) {
              for (const iss of (n.openIssues || [])) allOpenItems.push({ turn: n.turn, title: n.title, branch: n.branch, iss });
            }
            const sideTopicGroups = new Map();
            for (const sn of sideNodes) {
              const k = sn.branchTopic || "支线探索";
              if (!sideTopicGroups.has(k)) sideTopicGroups.set(k, []);
              sideTopicGroups.get(k).push(sn);
            }

            let tabBody = null;
            const ctxHealth = tree?.contextHealth || {};
            const allPins = Array.isArray(tree?.pins) ? tree.pins : [];
            const allMissingPins = [];
            for (const c of summaryComps) {
              for (const mp of (c.missingPins || [])) {
                allMissingPins.push(Object.assign({ compIdx: c.summaryIndex || c.index }, mp));
              }
            }

            if (reportTab === "overview") {
              // Build crisp zero-dependency SVG Context Sawtooth & Compaction Radar chart
              const series = Array.isArray(ctxHealth.turnSeries) ? ctxHealth.turnSeries : [];
              const maxTok = series.reduce((m, s) => Math.max(m, Number(s.inputTokens || 0)), 1);
              const svgW = 680;
              const svgH = 112;
              const plotL = 8;
              const plotR = svgW - 8;
              const plotT = 18;
              const plotB = svgH - 18;
              const plotW = plotR - plotL;
              const plotH = plotB - plotT;
              const barSlot = series.length > 0 ? plotW / series.length : plotW;
              const barW = Math.max(2, Math.min(14, barSlot - 1.5));
              const compByAfterTurn = new Map();
              for (const c of summaryComps) {
                const k = Number(c.afterTurn || 0);
                if (!compByAfterTurn.has(k)) compByAfterTurn.set(k, []);
                compByAfterTurn.get(k).push(c);
              }

              tabBody = h(react.Fragment, null,
                h("div", { className: "dit-kpi-grid" },
                  h("div", { className: "dit-kpi-card" },
                    h("span", { className: "dit-kpi-val" }, String(allNodes.length)),
                    h("span", { className: "dit-kpi-lbl" }, `总轮次（主线 ${mainNodes.length} · 专注度 ${ctxHealth.mainlineRatio ?? 100}%）`)
                  ),
                  h("div", { className: "dit-kpi-card" },
                    h("span", { className: "dit-kpi-val", style: { color: "var(--dit-accent-text, #8bb0ff)" } },
                      formatTokens(ctxHealth.totalInputTokens || 0)
                    ),
                    h("span", { className: "dit-kpi-lbl" }, `累计输入 Token（缓存命中 ${ctxHealth.cacheHitRate || 0}%）`)
                  ),
                  h("div", { className: "dit-kpi-card" },
                    h("span", { className: "dit-kpi-val", style: { color: "var(--dit-warn-text, #fbbf24)" } }, String(summaryComps.length)),
                    h("span", { className: "dit-kpi-lbl" }, `压缩次数（回收 ${formatTokens(ctxHealth.shadowedTokensTotal || 0)} tok）`)
                  ),
                  h("div", { className: "dit-kpi-card" },
                    h("span", {
                      className: "dit-kpi-val",
                      style: { color: avgFidelity === null ? "inherit" : avgFidelity >= 80 ? "var(--dit-ok-text, #34d399)" : "var(--dit-danger-text, #fca5a5)" },
                    }, avgFidelity === null ? "—" : avgFidelity + "%"),
                    h("span", { className: "dit-kpi-lbl" }, `平均压缩保真度 (${auditedComps.length}/${summaryComps.length}已审)`)
                  ),
                  h("div", { className: "dit-kpi-card" },
                    h("span", { className: "dit-kpi-val", style: { color: allPins.length > 0 ? "#f59e0b" : "inherit" } }, String(allPins.length)),
                    h("span", { className: "dit-kpi-lbl" }, `原意锚点（工具 ${ctxHealth.totalTools || 0} / 报错 ${ctxHealth.toolErrorCount || 0}）`)
                  ),
                  h("div", { className: "dit-kpi-card" },
                    h("span", { className: "dit-kpi-val", style: { color: allOpenItems.length > 0 ? "var(--dit-danger-text, #fca5a5)" : "var(--dit-ok-text, #34d399)" } }, String(allOpenItems.length)),
                    h("span", { className: "dit-kpi-lbl" }, "全会话待解 / 未决项")
                  )
                ),

                // Context Health Sawtooth & Compaction Radar Chart
                series.length > 0
                  ? h("div", { className: "dit-chart-card" },
                      h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" } },
                        h("span", { className: "dit-section-label" }, "📈 上下文水位锯齿与压缩保真度雷达（点击柱条直达对应轮次）"),
                        h("span", { style: { fontSize: 11, opacity: 0.78 } },
                          `单轮峰值 ${formatTokens(ctxHealth.peakTurnInputTokens || 0)} tok · 深度提炼 ${llmNodes.length}/${allNodes.length}`
                        )
                      ),
                      h("svg", {
                        viewBox: `0 0 ${svgW} ${svgH}`,
                        preserveAspectRatio: "none",
                        style: { width: "100%", height: 112, display: "block" },
                      },
                        h("line", { x1: plotL, y1: plotB, x2: plotR, y2: plotB, stroke: "rgba(148,163,184,0.28)", strokeWidth: 1 }),
                        series.map((pt, idx) => {
                          const cx = plotL + idx * barSlot + (barSlot - barW) / 2;
                          const hRatio = maxTok > 0 ? Number(pt.inputTokens || 0) / maxTok : 0;
                          const bh = Math.max(3, Math.round(hRatio * plotH));
                          const by = plotB - bh;
                          const nodeRef = allNodes.find((x) => x.turn === pt.turn);
                          const fill = nodeRef?.pinned
                            ? "#f59e0b"
                            : pt.errors > 0
                              ? "#ef4444"
                              : nodeRef?.branch === "side"
                                ? "#8b5cf6"
                                : "#4d6bfe";
                          const compsHere = compByAfterTurn.get(pt.turn) || [];
                          return h("g", { key: "bar-" + pt.turn },
                            h("rect", {
                              x: cx,
                              y: by,
                              width: barW,
                              height: bh,
                              rx: 1.5,
                              fill,
                              fillOpacity: 0.85,
                              style: { cursor: "pointer" },
                              onClick: () => { setReportTab(null); setSelectedItem({ kind: "node", turn: pt.turn }); },
                            }),
                            compsHere.map((cp, ci) => {
                              const lx = Math.min(plotR - 2, cx + barW + 1 + ci * 4);
                              const fid = cp.audit ? cp.audit.fidelityScore : null;
                              const cCol = fid === null ? "#f59e0b" : fid >= 80 ? "#10b981" : "#ef4444";
                              return h("g", { key: cp.compactionId },
                                h("line", {
                                  x1: lx,
                                  y1: plotT - 4,
                                  x2: lx,
                                  y2: plotB,
                                  stroke: cCol,
                                  strokeWidth: 1.5,
                                  strokeDasharray: "3 2",
                                }),
                                h("text", {
                                  x: Math.min(plotR - 20, Math.max(plotL + 16, lx)),
                                  y: 11,
                                  fill: cCol,
                                  fontSize: 9.5,
                                  fontWeight: 700,
                                  textAnchor: "middle",
                                }, fid !== null ? `#${cp.summaryIndex || cp.index} ${fid}%` : `⚡#${cp.summaryIndex || cp.index}`)
                              );
                            })
                          );
                        }),
                        h("text", { x: plotL, y: svgH - 3, fill: "rgba(148,163,184,0.72)", fontSize: 9.5 }, `T${series[0].turn}`),
                        h("text", { x: plotR, y: svgH - 3, fill: "rgba(148,163,184,0.72)", fontSize: 9.5, textAnchor: "end" }, `T${series[series.length - 1].turn}`)
                      ),
                      h("div", { style: { display: "flex", gap: 12, flexWrap: "wrap", fontSize: 10.5, opacity: 0.82 } },
                        h("span", null, "🟦 主线轮次"),
                        h("span", null, "🟪 支线轮次"),
                        h("span", null, "🟨 原意锚点"),
                        h("span", null, "🟥 含工具报错"),
                        h("span", null, "┆ 虚线 = 上下文压缩点与保真度")
                      )
                    )
                  : null,

                // Official DSH 0.4.0 `@deepseek-ai/dsh-timeline` task trees synced from session log (when present)
                Array.isArray(tree?.officialTaskTrees) && tree.officialTaskTrees.length > 0
                  ? h("div", { className: "dit-section" },
                      h("div", { className: "dit-section-label" }, `🌿 已同步 DSH 官方任务树 (${tree.officialTaskTrees.length})`),
                      tree.officialTaskTrees.map((ot) =>
                        h("div", { key: ot.id, className: "dit-official-tree" },
                          h("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
                            h("strong", { style: { color: "var(--dit-ok-text, #34d399)" } }, ot.title),
                            h("span", { className: "dit-stat-pill" }, `进度 ${ot.progressPct}% (${ot.completed}/${ot.total})`),
                            ot.blocked > 0 ? h("span", { className: "dit-stat-pill", style: { color: "#f87171" } }, `阻塞 ${ot.blocked}`) : null,
                            h("div", { className: "dit-bar-track", style: { minWidth: 80 } },
                              h("div", { className: "dit-bar-fill", style: { width: Math.max(2, ot.progressPct) + "%", background: "#10b981" } })
                            )
                          ),
                          h("div", { style: { display: "flex", flexWrap: "wrap", gap: 5 } },
                            (ot.tasks || []).filter((x) => x.status !== "retired").slice(0, 14).map((tk) => {
                              const icon = tk.status === "completed" ? "✅" : tk.status === "blocked" ? "⛔" : tk.status === "in_progress" ? "🔄" : tk.status === "paused" ? "⏸" : "⬜";
                              return h("span", { key: tk.id, className: "dit-stat-pill", title: `状态: ${tk.status} · 更新于 T${tk.updatedTurn}` }, `${icon} ${tk.title}`);
                            })
                          )
                        )
                      )
                    )
                  : null,

                h("div", { className: "dit-section" },
                  h("div", { className: "dit-section-label" }, "项目核心主线目标"),
                  h("div", { className: "dit-box", style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } },
                    h("span", null, tree?.mainlineGoal || "（尚未设定主线目标）"),
                    tree?.mainlineGoal
                      ? h("button", {
                          type: "button",
                          className: "dit-mini-quote",
                          onClick: () => releaseToCurrentSession(`【项目核心主线基准】\n${tree.mainlineGoal}`, "项目主线基准", "quote"),
                        }, "引用主线")
                      : null
                  )
                ),

                // v0.4.0: Pinned Intent Anchors Manager (custom rules + pinned turns)
                h("div", { className: "dit-section" },
                  h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" } },
                    h("span", { className: "dit-section-label" }, `📌 原意锚点 / 防遗忘硬约束 (${allPins.length})`),
                    allPins.length > 0
                      ? h("button", {
                          type: "button",
                          className: "dit-mini-quote",
                          onClick: () => releaseToCurrentSession(
                            `【原意锚点硬约束清单 (${allPins.length} 项)】请务必遵守以下不可遗忘约定：\n` +
                            allPins.map((p) => `- ${p.turn !== null && p.turn !== undefined ? `[T${p.turn}] ` : "[全局] "}${p.text}`).join("\n"),
                            `📌 原意锚点 (${allPins.length})`,
                            "quote"
                          ),
                        }, "一键引用全部锚点")
                      : null
                  ),
                  h("div", { style: { display: "flex", gap: 6 } },
                    h("input", {
                      className: "dit-input",
                      style: { flex: 1 },
                      value: customPinDraft,
                      placeholder: "手动添加全局防遗忘硬约束（如：不改数据库结构 / 零外部依赖 / 保持 API 兼容）…",
                      onChange: (e) => setCustomPinDraft(e.target.value),
                      onKeyDown: (e) => {
                        if (e.key === "Enter" && customPinDraft.trim()) {
                          const txt = customPinDraft.trim();
                          setCustomPinDraft("");
                          mutatePin({ action: "add", text: txt }, "已添加全局原意锚点");
                        }
                      },
                    }),
                    h("button", {
                      type: "button",
                      className: "dit-btn warn",
                      disabled: !customPinDraft.trim(),
                      onClick: () => {
                        if (!customPinDraft.trim()) return;
                        const txt = customPinDraft.trim();
                        setCustomPinDraft("");
                        mutatePin({ action: "add", text: txt }, "已添加全局原意锚点");
                      },
                    }, "+ 添加锚点")
                  ),
                  allPins.length === 0
                    ? h("div", { className: "dit-box", style: { opacity: 0.72, fontSize: 11.5 } }, "尚未钉选任何原意锚点。可在节点卡片点 📌 或在上方输入全局约束；每次压缩审计都会自动核查这些锚点是否遗漏。")
                    : allPins.map((p) =>
                        h("div", { key: p.id, className: "dit-issue-row", style: { borderColor: "rgba(245,158,11,0.42)", background: "rgba(245,158,11,0.1)" } },
                          h("span", null,
                            h("strong", {
                              style: { color: "#f59e0b", cursor: p.turn ? "pointer" : "default" },
                              onClick: p.turn ? () => { setReportTab(null); setSelectedItem({ kind: "node", turn: p.turn }); } : undefined,
                            }, p.turn !== null && p.turn !== undefined ? `📌 [T${p.turn}] ` : "📌 [全局] "),
                            p.text
                          ),
                          h("div", { style: { display: "inline-flex", gap: 4, flexShrink: 0 } },
                            h("button", {
                              type: "button",
                              className: "dit-mini-quote",
                              onClick: () => releaseToCurrentSession(`【原意锚点】${p.text}`, p.turn ? `📌 T${p.turn} 锚点` : "📌 全局锚点", "quote"),
                            }, "引用"),
                            h("button", {
                              type: "button",
                              className: "dit-btn",
                              style: { padding: "1px 6px", fontSize: 10.5 },
                              onClick: () => mutatePin({ action: "remove", pinId: p.id }, "已移除原意锚点"),
                            }, "✕")
                          )
                        )
                      )
                ),

                sideTopicGroups.size > 0
                  ? h("div", { className: "dit-section" },
                      h("div", { className: "dit-section-label" }, `支线主题分布 (${sideTopicGroups.size} 类)`),
                      h("div", { style: { display: "flex", flexWrap: "wrap", gap: 6 } },
                        Array.from(sideTopicGroups.entries()).map(([topic, list]) =>
                          h("span", {
                            key: topic,
                            className: "dit-stat-pill",
                            style: { border: "1px solid rgba(139,92,246,0.38)", color: "var(--dit-side-text, #c4b5fd)" },
                          }, `${topic} · ${list.length} 轮 (T${list[0].turn}~T${list[list.length - 1].turn})`)
                        )
                      )
                    )
                  : null,
                h("div", { className: "dit-section" },
                  h("div", { className: "dit-section-label" }, `全会话待解决问题 / 未决项总览 (${allOpenItems.length})`),
                  allOpenItems.length === 0
                    ? h("div", { className: "dit-box", style: { opacity: 0.75 } }, "暂无明显待解决事项。")
                    : allOpenItems.slice(0, 40).map((o, idx) =>
                        h("div", { key: idx, className: "dit-issue-row" },
                          h("span", null,
                            h("strong", { style: { color: "var(--dit-accent-text, #8bb0ff)", cursor: "pointer" }, onClick: () => { setReportTab(null); setSelectedItem({ kind: "node", turn: o.turn }); } }, `[T${o.turn}] `),
                            `${o.title}：${o.iss}`
                          ),
                          h("button", {
                            type: "button",
                            className: "dit-mini-quote",
                            style: { flexShrink: 0 },
                            onClick: () => releaseToCurrentSession(`请继续处理 Turn #${o.turn}（${o.title}）遗留待解项：\n- ${o.iss}`, `T${o.turn} 待解`, "quote"),
                          }, "引用释放")
                        )
                      )
                )
              );
            } else if (reportTab === "compactions") {
              const highLost = allLost.filter((x) => x.severity === "high");
              const unauditedComps = summaryComps.filter((c) => c.summaryText && !c.audit);
              tabBody = h(react.Fragment, null,
                h("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
                  h("button", {
                    type: "button",
                    className: unauditedComps.length > 0 ? "dit-btn warn" : "dit-btn",
                    disabled: analysisStatus.running || unauditedComps.length === 0,
                    title: "仅审计尚未审计过的压缩点，自动跳过已有审计结果的压缩点",
                    onClick: () => triggerAnalyze("compactions-missing"),
                  }, unauditedComps.length > 0
                    ? `⚡ ${t("btn.auditPending", { n: unauditedComps.length })}`
                    : `✓ ${t("btn.auditAllDone", { n: summaryComps.length })}`
                  ),
                  h("button", {
                    type: "button",
                    className: "dit-btn",
                    disabled: analysisStatus.running || summaryComps.length === 0,
                    title: "单独选项：强制重新审计全部压缩点（即使已审计过也会重新运行并覆盖结果）",
                    onClick: () => triggerAnalyze("compactions-all"),
                  }, t("btn.reauditAll", { n: summaryComps.length })),
                  allMissingPins.length > 0
                    ? h("button", {
                        type: "button",
                        className: "dit-btn danger",
                        onClick: () => releaseToCurrentSession(
                          `【原意锚点守卫 · 批量召回缺失锚点 (${allMissingPins.length} 项)】\n` +
                          allMissingPins.map((mp) => `- [压缩#${mp.compIdx}${mp.turn ? ` / T${mp.turn}` : ""}] ${mp.text}`).join("\n"),
                          `📌 召回 ${allMissingPins.length} 项缺失锚点`,
                          "quote"
                        ),
                      }, `📌 一键召回缺失锚点 (${allMissingPins.length})`)
                    : null,
                  highLost.length > 0
                    ? h("button", {
                        type: "button",
                        className: "dit-btn primary",
                        onClick: () => releaseToCurrentSession(
                          `【压缩保真度审查 · 批量召回高危遗漏原意 (${highLost.length} 项)】\n` +
                          highLost.map((lr) => `- [压缩#${lr.compIdx} / T${lr.turn}] ${lr.recallPrompt || lr.requirement}`).join("\n"),
                          `批量召回 ${highLost.length} 项高危原意`,
                          "quote"
                        ),
                      }, `一键召回全部高危遗漏 (${highLost.length})`)
                    : null
                ),
                summaryComps.length === 0
                  ? h("div", { className: "dit-box" }, "当前会话尚未发生上下文压缩（compaction/summary）。")
                  : summaryComps.map((c) => {
                      const fid = c.audit ? Number(c.audit.fidelityScore || 0) : null;
                      const rangeText = c.coveredTurnRange ? `T${c.coveredTurnRange.from}~T${c.coveredTurnRange.to}` : `seq ${c.summarySeq}`;
                      const barColor = fid === null ? "#64748b" : fid >= 80 ? "#10b981" : fid >= 60 ? "#f59e0b" : "#ef4444";
                      return h("div", { key: c.compactionId, className: "dit-box", style: { display: "flex", flexDirection: "column", gap: 6 } },
                        h("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
                          h("strong", { style: { color: "var(--dit-warn-text, #fbbf24)" } }, `⚡ 压缩点 #${c.summaryIndex || c.index}`),
                          h("span", { style: { opacity: 0.8 } }, `${rangeText} · -${formatTokens(c.shadowedTokenCount)} tok`),
                          c.audit
                            ? h("span", { className: "dit-badge", style: { background: "rgba(148,163,184,0.16)", color: barColor } }, `保真度 ${fid}%`)
                            : h("span", { className: "dit-badge", style: { background: "rgba(148,163,184,0.12)" } }, "未审计"),
                          h("div", { style: { marginLeft: "auto", display: "inline-flex", gap: 5 } },
                            h("button", {
                              type: "button",
                              className: "dit-mini-quote",
                              onClick: () => { setReportTab(null); setSelectedItem({ kind: "compaction", compactionId: c.compactionId }); },
                            }, "看摘要原文"),
                            h("button", {
                              type: "button",
                              className: "dit-btn",
                              style: { padding: "1px 6px", fontSize: 10.5 },
                              disabled: analysisStatus.running,
                              onClick: () => triggerAnalyze("compactions", { compactionId: c.compactionId }),
                            }, c.audit ? "重审" : "审计此压缩")
                          )
                        ),
                        fid !== null
                          ? h("div", { style: { display: "flex", alignItems: "center", gap: 8 } },
                              h("div", { className: "dit-bar-track" },
                                h("div", { className: "dit-bar-fill", style: { width: Math.max(4, fid) + "%", background: barColor } })
                              ),
                              h("span", { style: { fontSize: 11, opacity: 0.78 } }, c.audit?.auditModel || "")
                            )
                          : null,
                        c.audit?.summaryDigest ? h("div", { style: { fontSize: 11.5 } }, c.audit.summaryDigest) : null
                      );
                    }),
                allLost.length > 0
                  ? h("div", { className: "dit-section" },
                      h("div", { className: "dit-section-label", style: { color: "#f87171" } }, `全会话被压缩遗漏/弱化的用户原意 (${allLost.length})`),
                      allLost.map((lr, idx) =>
                        h("div", { key: idx, className: "dit-lost-row" },
                          h("div", null,
                            h("strong", { style: { color: lr.severity === "high" ? "#f87171" : "#fbbf24" } }, `[压缩#${lr.compIdx} · T${lr.turn} · ${lr.severity === "high" ? "高危" : "中"}] `),
                            lr.requirement
                          ),
                          h("div", { style: { display: "flex", gap: 5 } },
                            h("button", {
                              type: "button",
                              className: "dit-mini-quote",
                              onClick: () => releaseToCurrentSession(lr.recallPrompt, `恢复 T${lr.turn} 原意`, "quote"),
                            }, "引用块召回"),
                            h("button", {
                              type: "button",
                              className: "dit-btn",
                              style: { padding: "1px 6px", fontSize: 10.5 },
                              onClick: () => releaseToCurrentSession(lr.recallPrompt, "", "draft"),
                            }, "写入输入框")
                          )
                        )
                      )
                    )
                  : null,
                allDistortions.length > 0
                  ? h("div", { className: "dit-section" },
                      h("div", { className: "dit-section-label", style: { color: "var(--dit-warn-text, #fbbf24)" } }, `原意偏差警告 (${allDistortions.length})`),
                      allDistortions.map((d, idx) =>
                        h("div", { key: idx, className: "dit-issue-row" }, `⚠ [压缩#${d.compIdx}] ${d.text}`)
                      )
                    )
                  : null
              );
            } else if (reportTab === "handoff") {
              const charLen = handoffDraft.length;
              const estTok = Math.max(1, Math.round(charLen / 2.2));
              tabBody = h(react.Fragment, null,
                h("div", { className: "dit-box", style: { fontSize: 11.5, lineHeight: 1.5 } },
                  "💡 长会话上下文满载或多次压缩变钝时，可切到新会话（或在当前会话顶部切换来源），一键把下方结构化交接包以引用块/提示词注入，实现零失真接力续跑。"
                ),
                h("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 11.5 } },
                  h("label", { style: { display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" } },
                    h("input", {
                      type: "checkbox",
                      checked: Boolean(handoffOpts.includeFiles),
                      onChange: (e) => setHandoffOpts((prev) => Object.assign({}, prev, { includeFiles: e.target.checked })),
                    }),
                    "含涉及文件索引"
                  ),
                  h("label", { style: { display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" } },
                    h("input", {
                      type: "checkbox",
                      checked: Boolean(handoffOpts.includeSide),
                      onChange: (e) => setHandoffOpts((prev) => Object.assign({}, prev, { includeSide: e.target.checked })),
                    }),
                    "含支线摘要"
                  ),
                  h("label", { style: { display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" } },
                    h("input", {
                      type: "checkbox",
                      checked: Boolean(handoffOpts.compact),
                      onChange: (e) => setHandoffOpts((prev) => Object.assign({}, prev, { compact: e.target.checked })),
                    }),
                    "精简模式"
                  ),
                  h("label", {
                    style: { display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" },
                    title: "借鉴 task-forge 协议：对目标/约束/缺口编号，要求新会话 AI 先复述确认并声明 READY 后再开工",
                  },
                    h("input", {
                      type: "checkbox",
                      checked: Boolean(handoffOpts.handshake),
                      onChange: (e) => setHandoffOpts((prev) => Object.assign({}, prev, { handshake: e.target.checked })),
                    }),
                    "🤝 回读握手协议"
                  ),
                  h("span", { className: "dit-stat-pill", style: { marginLeft: "auto" } }, `${charLen} 字 · 约 ~${formatTokens(estTok)} tok`),
                  handoffEdited
                    ? h("button", {
                        type: "button",
                        className: "dit-btn",
                        onClick: () => { setHandoffEdited(false); setHandoffDraft(generatedHandoff); },
                      }, "重置自动生成")
                    : null
                ),
                h("textarea", {
                  className: "dit-handoff-area",
                  value: handoffDraft,
                  onChange: (e) => { setHandoffEdited(true); setHandoffDraft(e.target.value); },
                }),
                h("div", { style: { display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" } },
                  h("button", {
                    type: "button",
                    className: "dit-btn primary",
                    onClick: () => releaseToCurrentSession(handoffDraft, `📦 交接包 · ${(tree?.title || "会话").slice(0, 24)}`, "quote"),
                  }, "引用块插入当前会话"),
                  h("button", {
                    type: "button",
                    className: "dit-btn",
                    onClick: () => releaseToCurrentSession(handoffDraft, "", "draft"),
                  }, "写入输入框"),
                  h("button", {
                    type: "button",
                    className: "dit-btn",
                    onClick: () => releaseToCurrentSession(handoffDraft, "", "copy"),
                  }, "复制交接 Prompt")
                )
              );
            } else if (reportTab === "extraction") {
              const pendingCount = Math.max(0, allNodes.length - llmNodes.length);
              tabBody = h(react.Fragment, null,
                h("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
                  h("span", { className: "dit-stat-pill" }, `已深度提炼 ${llmNodes.length} / ${allNodes.length} 轮`),
                  h("span", { className: "dit-stat-pill" }, `待提炼 ${pendingCount} 轮`),
                  pendingCount > 0
                    ? h("button", {
                        type: "button",
                        className: "dit-btn primary",
                        disabled: analysisStatus.running,
                        onClick: () => triggerAnalyze("missing"),
                      }, `立即提炼剩余 ${pendingCount} 轮`)
                    : null
                ),
                h("div", { style: { display: "flex", flexDirection: "column", gap: 6 } },
                  allNodes.slice().reverse().slice(0, 80).map((n) =>
                    h("div", {
                      key: n.turn,
                      className: "dit-box",
                      style: { display: "flex", flexDirection: "column", gap: 4, cursor: "pointer" },
                      onClick: () => { setReportTab(null); setSelectedItem({ kind: "node", turn: n.turn }); },
                    },
                      h("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" } },
                        h("strong", null, `T${n.turn}`),
                        h("span", {
                          className: "dit-badge",
                          style: n.branch === "main"
                            ? { background: "rgba(77,107,254,0.16)", color: "var(--dit-accent-text, #8bb0ff)" }
                            : { background: "rgba(139,92,246,0.18)", color: "var(--dit-side-text, #c4b5fd)" },
                        }, n.branch === "main" ? `主线 ${n.relevance}%` : `支线·${n.branchTopic || "支线"}`),
                        h("strong", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, n.title),
                        h("span", { style: { fontSize: 10.5, opacity: 0.72 } },
                          n.source === "llm"
                            ? `✦ ${n.analyzedModel || "旁路已析"}${n.analyzedReasoningEffort ? ` (${n.analyzedReasoningEffort})` : ""}`
                            : "本地预解析"
                        )
                      ),
                      h("div", { style: { fontSize: 11.5, opacity: 0.85 } }, n.didWhat || n.userTask)
                    )
                  )
                )
              );
            } else if (reportTab === "errors") {
              tabBody = h(react.Fragment, null,
                h("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
                  h("span", { style: { fontSize: 11.5, opacity: 0.8 } }, "报错自动持久化保存在 $DSH_HOME/data/dsh-intent-tree/errors.json（保留最近 50 条）"),
                  h("div", { style: { marginLeft: "auto", display: "inline-flex", gap: 6 } },
                    h("button", { type: "button", className: "dit-btn", onClick: refreshErrors }, "刷新日志"),
                    errorLogs.length > 0
                      ? h("button", { type: "button", className: "dit-btn danger", onClick: clearAllErrors }, "清空全部日志")
                      : null
                  )
                ),
                errorLogs.length === 0
                  ? h("div", { className: "dit-box", style: { opacity: 0.8 } }, "🎉 当前没有任何报错记录。")
                  : errorLogs.map((er) =>
                      h("div", { key: er.id || er.time, className: "dit-err-card" },
                        h("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } },
                          h("strong", { style: { color: "#f87171" } }, er.phase || "执行报错"),
                          h("span", { style: { fontSize: 11, opacity: 0.75 } }, formatTime(er.time)),
                          er.model ? h("span", { className: "dit-badge", style: { background: "rgba(148,163,184,0.16)" } }, er.model + (er.reasoningEffort ? ` · 推理:${er.reasoningEffort}` : "")) : null,
                          er.finishReason ? h("span", { className: "dit-badge", style: { background: "rgba(245,158,11,0.2)", color: "#fbbf24" } }, `finish: ${er.finishReason}`) : null,
                          h("button", {
                            type: "button",
                            className: "dit-btn",
                            style: { marginLeft: "auto", padding: "1px 7px", fontSize: 10.5 },
                            onClick: () => releaseToCurrentSession(
                              `[dsh-intent-tree 报错记录]\n时间: ${new Date(er.time).toLocaleString()}\n会话: ${er.sessionTitle || er.sessionId}\n阶段: ${er.phase}\n模型: ${er.model}${er.reasoningEffort ? ` (推理:${er.reasoningEffort})` : ""}\n结束原因: ${er.finishReason || "—"}\n报错文案: ${er.message}\n原始返回片段:\n${er.rawPreview || "（无）"}`,
                              "",
                              "copy"
                            ),
                          }, "复制排错详情")
                        ),
                        er.sessionTitle ? h("div", { style: { fontSize: 11, opacity: 0.75 } }, `会话：${er.sessionTitle}`) : null,
                        h("div", { style: { fontSize: 12, lineHeight: 1.45, wordBreak: "break-word" } }, er.message),
                        er.rawPreview
                          ? h("details", null,
                              h("summary", { style: { cursor: "pointer", fontSize: 11, opacity: 0.8 } }, "展开查看模型原始输出片段"),
                              h("pre", { className: "dit-err-raw" }, er.rawPreview)
                            )
                          : null
                      )
                    )
              );
            }

            reportModal = h("div", {
              className: "dit-report-backdrop",
              onClick: (e) => { if (e.target === e.currentTarget) setReportTab(null); },
            },
              h("div", { className: "dit-report-modal" },
                h("div", { className: "dit-report-head" },
                  h("strong", { style: { fontSize: 13 } }, "📊 审查与项目报告"),
                  h("button", { type: "button", className: "dit-btn" + (reportTab === "overview" ? " active" : ""), onClick: () => setReportTab("overview") }, "📋 项目总览"),
                  h("button", { type: "button", className: "dit-btn" + (reportTab === "compactions" ? " active" : ""), onClick: () => setReportTab("compactions") }, `⚡ 压缩审查 (${summaryComps.length})`),
                  h("button", { type: "button", className: "dit-btn" + (reportTab === "handoff" ? " active" : ""), onClick: () => setReportTab("handoff") }, "📦 交接包"),
                  h("button", { type: "button", className: "dit-btn" + (reportTab === "extraction" ? " active" : ""), onClick: () => setReportTab("extraction") }, `✨ 提炼明细 (${llmNodes.length}/${allNodes.length})`),
                  h("button", {
                    type: "button",
                    className: "dit-btn" + (reportTab === "errors" ? " active" : "") + (errorLogs.length > 0 && reportTab !== "errors" ? " danger" : ""),
                    onClick: () => { refreshErrors(); setReportTab("errors"); },
                  }, `🚨 报错日志 (${errorLogs.length})`),
                  h("div", { style: { marginLeft: "auto", display: "inline-flex", gap: 6, flexWrap: "wrap" } },
                    h("input", {
                      ref: importFileRef,
                      type: "file",
                      accept: ".json,application/json",
                      style: { display: "none" },
                      onChange: handleImportFile,
                    }),
                    h("button", {
                      type: "button",
                      className: "dit-btn",
                      title: "导出本会话的 .intent-tree.json 快照（含主线、原意锚点、提炼结果与压缩审计）",
                      onClick: exportTreeJson,
                    }, "⬇ 导出 JSON"),
                    h("button", {
                      type: "button",
                      className: "dit-btn",
                      title: "导入此前导出的 .intent-tree.json 快照并合并锚点、手动修改与审计结果",
                      onClick: () => { if (importFileRef.current) importFileRef.current.click(); },
                    }, "⬆ 导入"),
                    h("button", {
                      type: "button",
                      className: "dit-btn primary",
                      onClick: () => releaseToCurrentSession(formatMarkdownReport(tree), "项目审查报告", "copy"),
                    }, "复制 Markdown"),
                    h("button", { type: "button", className: "dit-btn", onClick: () => setReportTab(null) }, "✕")
                  )
                ),
                h("div", { className: "dit-report-body" }, tabBody)
              )
            );
          }

          /* ── Render Unified 4-Tab Settings Center Modal (Language / Layout / Automation / Glossary) ── */
          let settingsModal = null;
          if (settingsTab) {
            const renderToggleRow = (key, titleKey, descKey) => {
              const isOn = settings[key] !== false && Boolean(settings[key]);
              return h("div", { key, className: "dit-set-row" },
                h("div", { className: "dit-set-row-text" },
                  h("span", { className: "dit-set-row-title" }, t(titleKey)),
                  h("span", { className: "dit-set-row-desc" }, t(descKey))
                ),
                h("button", {
                  type: "button",
                  role: "switch",
                  "aria-checked": isOn,
                  className: "dit-switch" + (isOn ? " on" : ""),
                  onClick: () => saveSettings({ [key]: !isOn }),
                })
              );
            };

            let setBody = null;
            if (settingsTab === "general") {
              const resolvedLangObj = SUPPORTED_LANGS.find((l) => l.id === activeLocale);
              setBody = h(react.Fragment, null,
                // 1. Language Switcher
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" },
                    h("span", null, "🌐 " + t("settings.sec.language")),
                    settings.language === "auto"
                      ? h("span", { className: "dit-badge", style: { background: "rgba(59,108,255,0.18)", color: "var(--dit-accent-text, #93b4ff)" } },
                          t("settings.lang.resolved", { lang: resolvedLangObj ? resolvedLangObj.native : activeLocale })
                        )
                      : null
                  ),
                  h("div", { className: "dit-set-sec-desc" }, t("settings.sec.languageDesc")),
                  h("div", { className: "dit-lang-grid" },
                    SUPPORTED_LANGS.map((lang) => h("button", {
                      key: lang.id,
                      type: "button",
                      className: "dit-lang-btn" + (settings.language === lang.id ? " active" : ""),
                      onClick: () => saveSettings({ language: lang.id }),
                    }, lang.native))
                  )
                ),

                // 2. Sidecar Model & Batching
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" }, "🎛️ " + t("settings.sec.model")),
                  h("div", { className: "dit-set-sec-desc" }, t("settings.sec.modelDesc")),
                  h("div", { className: "dit-set-grid" },
                    h("div", { className: "dit-set-row" },
                      h("div", { className: "dit-set-row-text" },
                        h("span", { className: "dit-set-row-title" }, t("settings.lbl.model"))
                      ),
                      h("select", {
                        className: "dit-select",
                        style: { maxWidth: 210 },
                        value: selectedModelKey,
                        onChange: (e) => {
                          const val = e.target.value;
                          setSelectedModelKey(val);
                          const parts = val.split("::");
                          const nextObj = models.find((m) => (m.provider + "::" + m.model) === val) || null;
                          const nextEfforts = Array.isArray(nextObj?.reasoningEfforts) ? nextObj.reasoningEfforts : [];
                          const keepEffort = reasoningEffort && nextEfforts.some((ef) => ef.id === reasoningEffort) ? reasoningEffort : "";
                          setReasoningEffort(keepEffort);
                          saveSettings({ provider: parts[0] || "", model: parts.slice(1).join("::") || "", reasoningEffort: keepEffort });
                        },
                      },
                        h("option", { value: "" }, t("model.auto")),
                        models.map((m) => h("option", { key: m.provider + "::" + m.model, value: m.provider + "::" + m.model }, `${m.providerName} / ${m.modelName}`))
                      )
                    ),
                    h("div", { className: "dit-set-row" },
                      h("div", { className: "dit-set-row-text" },
                        h("span", { className: "dit-set-row-title" }, t("settings.lbl.effort"))
                      ),
                      h("select", {
                        className: "dit-select",
                        style: { maxWidth: 180 },
                        value: reasoningEffort,
                        disabled: modelEfforts.length === 0,
                        onChange: (e) => {
                          const ef = e.target.value;
                          setReasoningEffort(ef);
                          saveSettings({ reasoningEffort: ef });
                        },
                      },
                        h("option", { value: "" }, t("effort.default")),
                        modelEfforts.map((ef) => h("option", { key: ef.id, value: ef.id }, ef.name))
                      )
                    ),
                    h("div", { className: "dit-set-row" },
                      h("div", { className: "dit-set-row-text" },
                        h("span", { className: "dit-set-row-title" }, t("settings.lbl.batch")),
                        h("span", { className: "dit-set-row-desc" }, t("settings.lbl.batchHint", { n: settings.batchSize || 6 }))
                      ),
                      h("select", {
                        className: "dit-select",
                        value: String(settings.batchSize || 6),
                        onChange: (e) => saveSettings({ batchSize: Number(e.target.value) }),
                      },
                        [2, 4, 6, 8, 12].map((n) => h("option", { key: n, value: String(n) }, String(n)))
                      )
                    )
                  )
                ),

                // 3. Default Layout & Appearance
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" }, "📐 " + t("settings.sec.defaults")),
                  h("div", { className: "dit-set-grid" },
                    h("div", { className: "dit-set-row" },
                      h("span", { className: "dit-set-row-title" }, t("settings.lbl.viewMode")),
                      h("select", {
                        className: "dit-select",
                        value: settings.defaultViewMode || "graph",
                        onChange: (e) => saveSettings({ defaultViewMode: e.target.value }),
                      },
                        h("option", { value: "graph" }, t("btn.graph")),
                        h("option", { value: "list" }, t("btn.list"))
                      )
                    ),
                    h("div", { className: "dit-set-row" },
                      h("span", { className: "dit-set-row-title" }, t("settings.lbl.direction")),
                      h("select", {
                        className: "dit-select",
                        style: { maxWidth: 200 },
                        value: settings.defaultDirection || "auto",
                        onChange: (e) => saveSettings({ defaultDirection: e.target.value }),
                      },
                        h("option", { value: "auto" }, t("settings.dir.auto")),
                        h("option", { value: "horizontal" }, t("settings.dir.horizontal")),
                        h("option", { value: "vertical" }, t("settings.dir.vertical"))
                      )
                    ),
                    h("div", { className: "dit-set-row" },
                      h("span", { className: "dit-set-row-title" }, t("settings.lbl.overlayMode")),
                      h("select", {
                        className: "dit-select",
                        value: settings.defaultOverlayMode || "float",
                        onChange: (e) => saveSettings({ defaultOverlayMode: e.target.value }),
                      },
                        h("option", { value: "quarter" }, t("btn.quarter")),
                        h("option", { value: "half" }, t("btn.half")),
                        h("option", { value: "float" }, t("btn.float")),
                        h("option", { value: "wide" }, t("btn.wide"))
                      )
                    ),
                    h("div", { className: "dit-set-row" },
                      h("span", { className: "dit-set-row-title" },
                        `${t("settings.lbl.opacity")} (${Math.round((settings.defaultOpacity ?? 0.94) * 100)}%)`
                      ),
                      h("input", {
                        type: "range",
                        className: "dit-opacity-slider",
                        style: { width: 110 },
                        min: 30,
                        max: 100,
                        step: 2,
                        value: Math.round((settings.defaultOpacity ?? 0.94) * 100),
                        onChange: (e) => saveSettings({ defaultOpacity: Number(e.target.value) / 100 }),
                      })
                    )
                  )
                )
              );
            } else if (settingsTab === "layout") {
              setBody = h(react.Fragment, null,
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" }, "🧭 " + t("settings.sec.visEntry")),
                  h("div", { className: "dit-set-grid" },
                    renderToggleRow("showFloatingPill", "settings.opt.showFloatingPill", "settings.opt.showFloatingPill.desc"),
                    renderToggleRow("showInputTrigger", "settings.opt.showInputTrigger", "settings.opt.showInputTrigger.desc"),
                    renderToggleRow("compactToolbar", "settings.opt.compactToolbar", "settings.opt.compactToolbar.desc"),
                    renderToggleRow("showReauditAllBtn", "settings.opt.showReauditAllBtn", "settings.opt.showReauditAllBtn.desc"),
                    renderToggleRow("showSubbar", "settings.opt.showSubbar", "settings.opt.showSubbar.desc")
                  )
                ),
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" }, "🎨 " + t("settings.sec.visCanvas")),
                  h("div", { className: "dit-set-grid" },
                    renderToggleRow("showSegmentedProgress", "settings.opt.showSegmentedProgress", "settings.opt.showSegmentedProgress.desc"),
                    renderToggleRow("showSessionModeBadge", "settings.opt.showSessionModeBadge", "settings.opt.showSessionModeBadge.desc"),
                    renderToggleRow("showCompactionNodes", "settings.opt.showCompactionNodes", "settings.opt.showCompactionNodes.desc"),
                    renderToggleRow("showPruneMarkers", "settings.opt.showPruneMarkers", "settings.opt.showPruneMarkers.desc"),
                    renderToggleRow("showSideBranches", "settings.opt.showSideBranches", "settings.opt.showSideBranches.desc"),
                    renderToggleRow("showCardQuickRecall", "settings.opt.showCardQuickRecall", "settings.opt.showCardQuickRecall.desc"),
                    renderToggleRow("showNodeMeta", "settings.opt.showNodeMeta", "settings.opt.showNodeMeta.desc"),
                    renderToggleRow("showTermTooltips", "settings.opt.showTermTooltips", "settings.opt.showTermTooltips.desc")
                  )
                )
              );
            } else if (settingsTab === "automation") {
              setBody = h(react.Fragment, null,
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" }, "🤖 " + t("settings.sec.autoLlm")),
                  h("div", { className: "dit-set-grid" },
                    renderToggleRow("incrementalOnly", "settings.opt.incrementalOnly", "settings.opt.incrementalOnly.desc"),
                    renderToggleRow("autoAnalyzeOnTurnEnd", "settings.opt.autoAnalyzeOnTurnEnd", "settings.opt.autoAnalyzeOnTurnEnd.desc"),
                    renderToggleRow("autoAuditOnCompaction", "settings.opt.autoAuditOnCompaction", "settings.opt.autoAuditOnCompaction.desc"),
                    h("div", { className: "dit-set-row" },
                      h("div", { className: "dit-set-row-text" },
                        h("span", { className: "dit-set-row-title" }, t("settings.lbl.debounce"))
                      ),
                      h("select", {
                        className: "dit-select",
                        value: String(settings.autoAnalyzeDebounceMs || 1800),
                        onChange: (e) => saveSettings({ autoAnalyzeDebounceMs: Number(e.target.value) }),
                      },
                        [
                          [1000, "1.0s"],
                          [1800, "1.8s"],
                          [3500, "3.5s"],
                          [5000, "5.0s"],
                        ].map(([ms, lbl]) => h("option", { key: ms, value: String(ms) }, lbl))
                      )
                    )
                  )
                ),
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" }, "🔁 " + t("settings.sec.manualFull")),
                  h("div", { className: "dit-set-sec-desc" }, t("settings.sec.manualFullDesc")),
                  h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 } },
                    h("button", {
                      type: "button",
                      className: "dit-btn warn",
                      disabled: analysisStatus.running || !stats.summaryCompactions,
                      onClick: () => { setSettingsTab(null); triggerAnalyze("compactions-all"); },
                    }, t("btn.reauditAll", { n: stats.summaryCompactions || 0 })),
                    h("button", {
                      type: "button",
                      className: "dit-btn",
                      disabled: analysisStatus.running || !stats.totalTurns,
                      onClick: () => { setSettingsTab(null); triggerAnalyze("turns-all"); },
                    }, t("btn.reextractAll", { n: stats.totalTurns || 0 }))
                  )
                ),
                h("div", { className: "dit-set-section" },
                  h("div", { className: "dit-set-sec-title" }, "⚡ " + t("settings.sec.autoUx")),
                  h("div", { className: "dit-set-grid" },
                    renderToggleRow("autoFollowActiveSession", "settings.opt.autoFollowActiveSession", "settings.opt.autoFollowActiveSession.desc"),
                    renderToggleRow("popoutAlwaysOnTop", "settings.opt.popoutAlwaysOnTop", "settings.opt.popoutAlwaysOnTop.desc"),
                    renderToggleRow("defaultHandoffHandshake", "settings.opt.defaultHandoffHandshake", "settings.opt.defaultHandoffHandshake.desc"),
                    renderToggleRow("autoVerticalOnNarrow", "settings.opt.autoVerticalOnNarrow", "settings.opt.autoVerticalOnNarrow.desc")
                  )
                )
              );
            } else if (settingsTab === "glossary") {
              const gq = glossarySearch.trim().toLowerCase();
              const filteredTerms = GLOSSARY_TERMS
                .map((g) => getTermEntry(g.id, activeLocale))
                .filter((item) => {
                  if (!item) return false;
                  if (glossaryCat !== "all" && item.cat !== glossaryCat) return false;
                  if (!gq) return true;
                  return `${item.term} ${item.summary} ${item.detail} ${item.id}`.toLowerCase().includes(gq);
                });
              const catLabels = {
                core: t("glossary.cat.core"),
                guard: t("glossary.cat.guard"),
                model: t("glossary.cat.model"),
                handoff: t("glossary.cat.handoff"),
                ui: t("glossary.cat.ui"),
              };
              setBody = h(react.Fragment, null,
                h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 } },
                  h("input", {
                    className: "dit-input",
                    style: { flex: "1 1 220px" },
                    value: glossarySearch,
                    placeholder: t("glossary.searchPlaceholder"),
                    onChange: (e) => setGlossarySearch(e.target.value),
                  }),
                  [
                    ["all", t("glossary.all")],
                    ["core", t("glossary.cat.core")],
                    ["guard", t("glossary.cat.guard")],
                    ["model", t("glossary.cat.model")],
                    ["handoff", t("glossary.cat.handoff")],
                    ["ui", t("glossary.cat.ui")],
                  ].map(([cid, clbl]) => h("button", {
                    key: cid,
                    type: "button",
                    className: "dit-btn" + (glossaryCat === cid ? " active" : ""),
                    onClick: () => setGlossaryCat(cid),
                  }, clbl))
                ),
                filteredTerms.length === 0
                  ? h("div", { style: { padding: 24, textAlign: "center", color: "var(--dsw-alias-label-secondary,#94a3b8)" } }, t("glossary.empty"))
                  : h("div", { className: "dit-gloss-grid" },
                      filteredTerms.map((item) => h("div", { key: item.id, className: "dit-gloss-card" },
                        h("div", { className: "dit-gloss-head" },
                          h("span", { className: "dit-gloss-term" }, `${item.icon} ${item.term}`),
                          h("span", { className: "dit-badge", style: { background: "rgba(59,108,255,0.16)", color: "var(--dit-accent-text, #93b4ff)" } }, catLabels[item.cat] || item.cat)
                        ),
                        h("div", { className: "dit-gloss-sum" }, item.summary),
                        h("div", { className: "dit-gloss-detail" }, item.detail)
                      ))
                    )
              );
            }

            settingsModal = h("div", {
              className: "dit-report-backdrop",
              onClick: () => setSettingsTab(null),
            },
              h("div", { className: "dit-settings-modal", onClick: (e) => e.stopPropagation() },
                h("div", { className: "dit-report-head" },
                  h("span", { style: { fontWeight: 700, fontSize: 13, marginRight: 6 } }, t("settings.title")),
                  [
                    ["general", t("settings.tab.general")],
                    ["layout", t("settings.tab.layout")],
                    ["automation", t("settings.tab.automation")],
                    ["glossary", t("settings.tab.glossary")],
                  ].map(([tid, tlbl]) => h("button", {
                    key: tid,
                    type: "button",
                    className: "dit-btn" + (settingsTab === tid ? " active" : ""),
                    onClick: () => setSettingsTab(tid),
                  }, tlbl)),
                  h("button", {
                    type: "button",
                    className: "dit-btn",
                    style: { marginLeft: "auto" },
                    onClick: () => setSettingsTab(null),
                  }, "✕")
                ),
                h("div", { className: "dit-settings-body" }, setBody),
                h("div", { className: "dit-settings-foot" },
                  h("span", null, t("settings.savedHint")),
                  h("div", { style: { display: "inline-flex", gap: 6 } },
                    h("button", {
                      type: "button",
                      className: "dit-btn danger",
                      onClick: async () => {
                        await saveSettings({ reset: true });
                        showToast(t("settings.resetOk"), "ok");
                      },
                    }, t("settings.reset")),
                    h("button", {
                      type: "button",
                      className: "dit-btn primary",
                      onClick: () => setSettingsTab(null),
                    }, t("settings.done"))
                  )
                )
              )
            );
          }

          const ditTheme = resolvedTheme;
          const rootClass = (embedded ? "dit-embedded" : "") + (cssFullscreen ? " dit-fullscreen-fallback" : "");
          return h("div", {
            ref: selfRootRef,
            className: rootClass.trim() || undefined,
            "data-dit-theme": embedded || standalone ? ditTheme : undefined,
            style: embedded ? undefined : { display: "flex", flexDirection: "column", flex: 1, minHeight: 0, minWidth: 0 },
          },
            topBar,
            subBar,
            h("div", { className: "dit-body" },
              viewMode === "graph" ? graphView : listView,
              drawer,
              batchBar,
              reportModal,
              settingsModal
            )
          );
        }

        function renderToastElement(toast) {
          if (!toast) return null;
          return h("div", { className: "dit-toast" + (toast.kind === "err" ? " err" : toast.kind === "warn" ? " warn" : "") },
            h("span", { className: "dit-toast-text" }, toast.text),
            toast.actionLabel && toast.actionTab
              ? h("button", {
                  type: "button",
                  className: "dit-toast-btn",
                  onClick: () => {
                    const tab = toast.actionTab;
                    dismissToast();
                    requestOpenReportTab(tab);
                  },
                }, toast.actionLabel)
              : null,
            h("button", {
              type: "button",
              className: "dit-toast-btn",
              style: { padding: "2px 6px" },
              title: "关闭提示",
              onClick: dismissToast,
            }, "✕")
          );
        }

        /* ── Standalone Screen-Wide Floating Window Root (/dsh-intent-tree/standalone) ── */
        function StandalonePopoutApp(config) {
          useInjectCss();
          const ov = useOverlayState();
          const [bridgeSid, setBridgeSid] = useState(() => String(config?.sessionId || ""));

          // Subscribe to live host-state events from the main DSH window (active session + real sidebar titles)
          useEffect(() => {
            if (typeof EventSource === "undefined") return;
            const popTok = getPopoutToken();
            const qs = popTok ? `?role=popout&popToken=${encodeURIComponent(popTok)}` : "?role=popout";
            const es = new EventSource(API_BASE + "/bridge/stream" + qs);
            es.onmessage = (ev) => {
              try {
                const msg = JSON.parse(ev.data || "{}");
                if (msg && msg.type === "host-state") {
                  if (Array.isArray(msg.sessions) && msg.sessions.length > 0) {
                    standaloneBridgeSessions = msg.sessions;
                  }
                  if (msg.activeSessionId) {
                    standaloneBridgeActiveSid = msg.activeSessionId;
                    setBridgeSid(msg.activeSessionId);
                  }
                  if (msg.theme === "light" || msg.theme === "dark") {
                    try {
                      document.documentElement.setAttribute("data-theme", msg.theme);
                      document.body.setAttribute("data-theme", msg.theme);
                    } catch { /* ignore */ }
                  }
                  for (const fn of bridgeStateListeners) {
                    try { fn(msg); } catch { /* ignore */ }
                  }
                }
              } catch { /* ignore */ }
            };
            return () => { try { es.close(); } catch { /* ignore */ } };
          }, []);

          return h(react.Fragment, null,
            h(SessionTreeWorkspace, {
              embedded: true,
              standalone: true,
              standaloneConfig: config || {},
              propSessionId: bridgeSid || undefined,
            }),
            renderToastElement(ov.toast)
          );
        }

        /* ── Floating Overlay Host (shell.overlay): Collapsible Pill + Resizable Dock/Float Window ── */
        function SessionTreeOverlayHost({ slotProps } = {}) {
          useInjectCss();
          const ov = useOverlayState();
          const settings = usePluginSettings();
          const t = useMemo(() => createTranslator(settings.language), [settings.language]);
          const embeddedActive = useEmbeddedActive();
          const overlayTheme = useResolvedTheme(slotProps && slotProps.useTheme);
          const [miniStat, setMiniStat] = useState({ turns: 0, compactions: 0, running: false });
          const shellRootRef = useRef(null);

          // Two-way SSE Host Bridge: receives quote/draft releases from standalone screen-wide floating windows
          // and pushes active session + sidebar titles whenever you switch sessions in DSH!
          useEffect(() => {
            if (isStandaloneMode() || typeof EventSource === "undefined") return;
            let es = null;
            try {
              es = new EventSource(API_BASE + "/bridge/stream?role=host");
              es.onmessage = (ev) => {
                try {
                  const msg = JSON.parse(ev.data || "{}");
                  if (msg && msg.type === "release" && msg.text) {
                    releaseToCurrentSession(msg.text, msg.summary || "", msg.targetMode || "quote");
                  }
                } catch { /* ignore */ }
              };
            } catch { /* ignore */ }

            let lastSyncedSid = "";
            let lastSyncedCount = -1;
            const syncIv = setInterval(() => {
              const sid = getActiveSessionId();
              const { ordered } = readClientSessionCatalog();
              if ((sid && sid !== lastSyncedSid) || ordered.length !== lastSyncedCount) {
                lastSyncedSid = sid;
                lastSyncedCount = ordered.length;
                syncHostBridgeState(sid);
              }
            }, 2200);
            syncHostBridgeState();

            return () => {
              clearInterval(syncIv);
              try { if (es) es.close(); } catch { /* ignore */ }
            };
          }, []);

          // Lightweight badge refresh & instant-open cache pre-warm when collapsed
          useEffect(() => {
            let alive = true;
            let lastSid = "";
            let lastFetchAt = 0;
            const poll = async (forceNow) => {
              if (!alive) return;
              const sid = getActiveSessionId();
              if (!sid) return;
              const cachedNow = clientTreeCache.get(sid)?.tree;
              if (cachedNow) {
                setMiniStat({
                  turns: cachedNow.stats?.totalTurns || 0,
                  compactions: cachedNow.stats?.summaryCompactions || 0,
                  running: Boolean(cachedNow.analysisStatus?.running),
                });
              }
              if (overlayState.open || embeddedMountCount > 0) return;
              if (typeof document !== "undefined" && document.hidden) return;
              const sidChanged = sid !== lastSid;
              if (!forceNow && !sidChanged && Date.now() - lastFetchAt < 12000) return;
              lastSid = sid;
              lastFetchAt = Date.now();
              try {
                const data = await apiJson("/tree?sessionId=" + encodeURIComponent(sid));
                if (!alive || !data?.tree) return;
                const cached = putClientTreeCache(sid, data.tree);
                const st = cached?.stats || data.tree.stats || {};
                setMiniStat({
                  turns: st.totalTurns || 0,
                  compactions: st.summaryCompactions || 0,
                  running: Boolean(data.tree.analysisStatus?.running),
                });
              } catch { /* ignore */ }
            };
            poll(true);
            const iv = setInterval(() => poll(false), 2500);
            return () => { alive = false; clearInterval(iv); };
          }, []);

          // Keyboard shortcut Alt+Shift+T (Option+Shift+T on macOS) to toggle floating tree
          useEffect(() => {
            const onKey = (e) => {
              if (e.altKey && e.shiftKey && String(e.key || "").toLowerCase() === "t") {
                e.preventDefault();
                if (embeddedMountCount > 0) {
                  showToast("当前已在「原意树」原生标签页中（切回「对话」后可打开悬浮窗）", "info");
                  return;
                }
                setOverlay((s) => {
                  const nextOpen = !s.open;
                  if (!nextOpen && typeof document !== "undefined" && (document.fullscreenElement || document.webkitFullscreenElement)) {
                    try {
                      if (typeof document.exitFullscreen === "function") document.exitFullscreen().catch(() => {});
                      else if (typeof document.webkitExitFullscreen === "function") document.webkitExitFullscreen();
                    } catch { /* ignore */ }
                  }
                  return { open: nextOpen, fullscreen: nextOpen ? s.fullscreen : false };
                });
              }
            };
            window.addEventListener("keydown", onKey);
            return () => window.removeEventListener("keydown", onKey);
          }, []);

          // Drag-resize handlers for top dock (height) and float window (move + resize)
          const startDockResize = (e) => {
            e.preventDefault();
            const startY = e.clientY;
            const startVh = ov.dockHeightVh || 30;
            const onMove = (ev) => {
              const vh = Math.max(18, Math.min(86, startVh + ((ev.clientY - startY) / window.innerHeight) * 100));
              setOverlay({ dockHeightVh: Math.round(vh * 10) / 10 });
            };
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          };

          // Drag-to-move works from ANY mode (dragging a docked/wide panel seamlessly detaches into free float!)
          const startFloatMove = (e) => {
            if (e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest("button, select, input, label, a")) return;
            e.preventDefault();
            const shellEl = e.currentTarget && e.currentTarget.closest ? e.currentTarget.closest(".dit-shell") : null;
            const liveBox = shellEl ? shellEl.getBoundingClientRect() : null;
            const startRect = ov.mode === "float"
              ? Object.assign({}, ov.floatRect)
              : {
                  x: liveBox ? Math.round(liveBox.left) : 24,
                  y: liveBox ? Math.max(SAFE_TOP_PX, Math.round(liveBox.top)) : SAFE_TOP_PX,
                  w: liveBox ? Math.min(Math.round(liveBox.width), Math.max(680, window.innerWidth - 60)) : Math.min(920, window.innerWidth - 48),
                  h: liveBox ? Math.min(Math.round(liveBox.height), Math.max(280, window.innerHeight - 100)) : 340,
                };
            const startX = e.clientX;
            const startY = e.clientY;
            let detached = ov.mode === "float";

            const onMove = (ev) => {
              const dx = ev.clientX - startX;
              const dy = ev.clientY - startY;
              if (!detached && Math.hypot(dx, dy) < 6) return;
              detached = true;
              const nx = Math.max(6, Math.min(window.innerWidth - 260, startRect.x + dx));
              const ny = Math.max(SAFE_TOP_PX, Math.min(window.innerHeight - 90, startRect.y + dy));
              setOverlay({
                mode: "float",
                floatRect: Object.assign({}, startRect, { x: Math.round(nx), y: Math.round(ny) }),
              });
            };
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          };

          // Draggable collapsed pill (mouse & touch: click opens, drag moves anywhere below titlebar)
          const onPillMouseDown = (e) => {
            if (e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest(".dit-pill-hide")) return;
            e.preventDefault();
            const startX = e.clientX;
            const startY = e.clientY;
            const startRight = ov.pillPos?.right ?? 20;
            const startTop = Math.max(SAFE_TOP_PX + 4, ov.pillPos?.top ?? 52);
            let moved = false;
            const onMove = (ev) => {
              const dx = ev.clientX - startX;
              const dy = ev.clientY - startY;
              if (!moved && Math.hypot(dx, dy) < 5) return;
              moved = true;
              const nextRight = Math.max(8, Math.min(window.innerWidth - 140, startRight - dx));
              const nextTop = Math.max(SAFE_TOP_PX + 2, Math.min(window.innerHeight - 44, startTop + dy));
              setOverlay({ pillPos: { right: Math.round(nextRight), top: Math.round(nextTop) } });
            };
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
              if (!moved) setOverlay({ open: true });
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          };

          const onPillTouchStart = (e) => {
            if (!e.touches || e.touches.length !== 1) return;
            if (e.target && e.target.closest && e.target.closest(".dit-pill-hide")) return;
            const t0 = e.touches[0];
            const startX = t0.clientX;
            const startY = t0.clientY;
            const startRight = ov.pillPos?.right ?? 20;
            const startTop = Math.max(SAFE_TOP_PX + 4, ov.pillPos?.top ?? 52);
            let moved = false;
            const onMove = (ev) => {
              if (!ev.touches || ev.touches.length !== 1) return;
              const t = ev.touches[0];
              const dx = t.clientX - startX;
              const dy = t.clientY - startY;
              if (!moved && Math.hypot(dx, dy) < 6) return;
              moved = true;
              if (ev.cancelable) ev.preventDefault();
              const nextRight = Math.max(8, Math.min(window.innerWidth - 120, startRight - dx));
              const nextTop = Math.max(SAFE_TOP_PX + 2, Math.min(window.innerHeight - 44, startTop + dy));
              setOverlay({ pillPos: { right: Math.round(nextRight), top: Math.round(nextTop) } });
            };
            const onEnd = () => {
              window.removeEventListener("touchmove", onMove);
              window.removeEventListener("touchend", onEnd);
              window.removeEventListener("touchcancel", onEnd);
              if (!moved) setOverlay({ open: true });
            };
            window.addEventListener("touchmove", onMove, { passive: false });
            window.addEventListener("touchend", onEnd);
            window.addEventListener("touchcancel", onEnd);
          };

          const startFloatResize = (e) => {
            e.preventDefault();
            e.stopPropagation();
            const startX = e.clientX;
            const startY = e.clientY;
            const rect = Object.assign({}, ov.floatRect);
            const minW = Math.min(480, Math.max(280, window.innerWidth - 24));
            const onMove = (ev) => {
              const nw = Math.max(minW, Math.min(window.innerWidth - rect.x - 8, rect.w + (ev.clientX - startX)));
              const nh = Math.max(220, Math.min(window.innerHeight - rect.y - 8, rect.h + (ev.clientY - startY)));
              setOverlay({ floatRect: Object.assign({}, rect, { w: Math.round(nw), h: Math.round(nh) }) });
            };
            const onUp = () => {
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          };

          const toastEl = renderToastElement(ov.toast);

          // When native `原意树` tab is currently open, suppress both floating pill & floating window (no duplicate UI!)
          if (embeddedActive) {
            return toastEl;
          }

          if (!ov.open) {
            // When user hides the floating pill (via toggle or Settings), render only toastEl
            if (ov.hidePill || settings.showFloatingPill === false) {
              return toastEl;
            }
            const pillTop = Math.max(SAFE_TOP_PX + 2, ov.pillPos?.top ?? 52);
            const pillRight = Math.max(8, ov.pillPos?.right ?? 20);
            return h(react.Fragment, null,
              h("div", {
                role: "button",
                tabIndex: 0,
                className: "dit-pill",
                "data-dit-theme": overlayTheme,
                style: { top: pillTop + "px", right: pillRight + "px", opacity: Math.max(0.55, ov.opacity ?? 0.94) },
                title: `${t("brand")} (${SURFACE.shortcutLabel})`,
                onMouseDown: onPillMouseDown,
                onTouchStart: onPillTouchStart,
                onKeyDown: (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setOverlay({ open: true });
                  }
                },
              },
                h("span", { className: "dit-pill-dot" + (miniStat.running ? " busy" : "") }),
                h("span", null, t("pill.label")),
                miniStat.turns > 0
                  ? h("span", { style: { opacity: 0.78 } }, t("pill.turns", { n: miniStat.turns }) + (miniStat.compactions > 0 ? t("pill.compactions", { n: miniStat.compactions }) : ""))
                  : null,
                h("button", {
                  type: "button",
                  className: "dit-pill-hide",
                  title: t("settings.opt.showFloatingPill.desc"),
                  "aria-label": t("btn.pillHide"),
                  onMouseDown: (e) => e.stopPropagation(),
                  onTouchStart: (e) => e.stopPropagation(),
                  onClick: (e) => {
                    e.stopPropagation();
                    setOverlay({ hidePill: true });
                    setPluginSettings({ showFloatingPill: false });
                    apiJson("/settings", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ showFloatingPill: false }),
                    }).catch(() => {});
                    showToast(t("settings.opt.showFloatingPill.desc"), "info", { durationMs: 4200 });
                  },
                }, "×")
              ),
              toastEl
            );
          }

          const isFs = Boolean(ov.fullscreen);
          const isDock = ov.mode === "quarter" || ov.mode === "half";
          const isFloat = ov.mode === "float";
          const shellClass = isFs
            ? "dit-shell dit-fullscreen-active"
            : ("dit-shell " + (isDock ? "mode-dock" : isFloat ? "mode-float" : "mode-wide"));
          const panelOpacity = Math.max(0.3, Math.min(1, Number(ov.opacity ?? 0.94)));
          const noBlurStyle = panelOpacity >= 0.99 ? { backdropFilter: "none", WebkitBackdropFilter: "none" } : {};
          const shellStyle = isFs
            ? { opacity: 1, backdropFilter: "none", WebkitBackdropFilter: "none" }
            : isDock
              ? Object.assign({
                  height: `min(${ov.dockHeightVh || 30}vh, calc(100vh - ${SAFE_TOP_PX + 12}px))`,
                  opacity: panelOpacity,
                }, noBlurStyle)
              : isFloat
                ? (() => {
                    const fw = Math.min(ov.floatRect.w, Math.max(280, window.innerWidth - 12));
                    const maxLeft = Math.max(4, window.innerWidth - fw - 4);
                    const fx = Math.max(4, Math.min(ov.floatRect.x, maxLeft));
                    const fh = Math.min(ov.floatRect.h, Math.max(220, window.innerHeight - SAFE_TOP_PX - 12));
                    const maxTop = Math.max(SAFE_TOP_PX, window.innerHeight - fh - 6);
                    const fy = Math.max(SAFE_TOP_PX, Math.min(ov.floatRect.y, maxTop));
                    return Object.assign({
                      left: fx + "px",
                      top: fy + "px",
                      width: fw + "px",
                      height: fh + "px",
                      opacity: panelOpacity,
                    }, noBlurStyle);
                  })()
                : Object.assign({ opacity: panelOpacity }, noBlurStyle);

          return h(react.Fragment, null,
            h("div", { ref: shellRootRef, className: shellClass, "data-dit-theme": overlayTheme, style: shellStyle },
              h(SessionTreeWorkspace, { embedded: false, onDragStart: startFloatMove, fullscreenTargetRef: shellRootRef, slotProps }),
              !isFs && isDock ? h("div", { className: "dit-resize-bottom", title: "拖拽调节悬浮区高度", onMouseDown: startDockResize }) : null,
              !isFs && isFloat ? h("div", { className: "dit-resize-corner", title: "拖拽调节窗口大小", onMouseDown: startFloatResize }) : null
            ),
            toastEl
          );
        }

        /* ── Input Bar Trigger Button (conversation.input.right) ── */
        function InputTriggerButton({ slotProps } = {}) {
          useInjectCss();
          const ov = useOverlayState();
          const settings = usePluginSettings();
          const t = useMemo(() => createTranslator(settings.language), [settings.language]);
          const embeddedActive = useEmbeddedActive();
          if (slotProps && slotProps.sessionId) {
            latestSlotSessionId = String(slotProps.sessionId);
            if (slotProps.inputActions) {
              latestSessionInputActions.set(String(slotProps.sessionId), slotProps.inputActions);
            }
          }
          if (settings.showInputTrigger === false) {
            return null;
          }
          return h("button", {
            type: "button",
            className: "dit-input-trigger" + (ov.open || embeddedActive ? " on" : ""),
            title: `${t("brand")} (${SURFACE.shortcutLabel})`,
            onClick: () => {
              if (embeddedActive) {
                showToast(t("tab.label"), "info");
                return;
              }
              setOverlay((s) => {
                const nextOpen = !s.open;
                if (!nextOpen && typeof document !== "undefined" && (document.fullscreenElement || document.webkitFullscreenElement)) {
                  try {
                    if (typeof document.exitFullscreen === "function") document.exitFullscreen().catch(() => {});
                    else if (typeof document.webkitExitFullscreen === "function") document.webkitExitFullscreen();
                  } catch { /* ignore */ }
                }
                return { open: nextOpen, fullscreen: nextOpen ? s.fullscreen : false };
              });
            },
            onContextMenu: (e) => {
              e.preventDefault();
              const nextShow = ov.hidePill || settings.showFloatingPill === false;
              setOverlay({ hidePill: !nextShow });
              setPluginSettings({ showFloatingPill: nextShow });
              apiJson("/settings", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ showFloatingPill: nextShow }),
              }).catch(() => {});
              showToast(t("settings.opt.showFloatingPill"), "info", { durationMs: 3200 });
            },
          }, t("trigger.label"));
        }

        /* ── Cordis Client Plugin Registration ── */
        function apply(ctx) {
          hostCtx = ctx;

          // Bind optional host UI services without blocking slot registration
          try {
            if (typeof ctx.inject === "function") {
              ctx.inject(["sessions"], (s) => { hostSessions = s.sessions; });
              ctx.inject(["uiWorkspace"], (s) => { hostWorkspace = s.uiWorkspace; });
              ctx.inject(["conversation"], (s) => { hostConversation = s.conversation; });
              ctx.inject(["locale"], (s) => { hostLocale = s.locale; });
            }
          } catch { /* ignore */ }

          // 1. Global adjustable floating overlay / top 1/4-or-half dock (similar to dsh-purge)
          try {
            ctx.slots.inject("shell.overlay", () => ctx.slots.register({
              name: "shell.overlay",
              id: "dsh-intent-tree-overlay",
              order: 55,
            }, (slotProps) => h(SessionTreeOverlayHost, { slotProps })));
          } catch (e) {
            console.warn("[dsh-intent-tree] shell.overlay register failed:", e);
          }

          // 2. Native conversation tab next to 「对话 / 轨迹」
          try {
            ctx.slots.inject("conversation.view", () => ctx.slots.register({
              name: "conversation.view",
              id: "intent-tree",
              order: 24,
              label: () => createTranslator(pluginSettings.language)("tab.label"),
            }, (slotProps) => h(SessionTreeWorkspace, { embedded: true, propSessionId: slotProps && slotProps.sessionId, slotProps })));
          } catch (e) {
            console.warn("[dsh-intent-tree] conversation.view register failed:", e);
          }

          // 3. Compact trigger inside the composer right-hand toolbar
          try {
            ctx.slots.inject("conversation.input.right", () => ctx.slots.register({
              name: "conversation.input.right",
              id: "dsh-intent-tree-trigger",
              order: 22,
            }, (slotProps) => h(InputTriggerButton, { slotProps })));
          } catch { /* optional slot */ }
        }

        exports.name = PLUGIN_ID;
        exports.inject = ["slots"];
        exports.apply = apply;
        exports.__test = {
          computeWorkflowLayout,
          formatNodeRecall,
          formatBatchRecall,
          formatHandoffPack,
          reclassifyHeuristicTreeIfNeeded,
          detectSurfaceInfo,
          createTranslator,
          resolveEffectiveLocale,
          SUPPORTED_LANGS,
          GLOSSARY_TERMS,
          CLIENT_DEFAULT_SETTINGS,
          SessionTreeWorkspace,
          StandalonePopoutApp,
          CSS,
        };
        return module.exports;
      },
    });
  } catch (err) {
    console.warn("[dsh-intent-tree] client load error:", err);
  }
})();
