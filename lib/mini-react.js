/**
 * Lightweight zero-dependency React-compatible runtime for dsh-intent-tree's
 * standalone screen-wide floating OS window (`/dsh-intent-tree/standalone`).
 *
 * Supports: createElement, Fragment, useState, useEffect, useCallback, useRef, useMemo,
 * in-place keyed/positional DOM reconciliation (preserving input focus & scroll),
 * SVG namespace attributes, and controlled form inputs.
 */
(function (global) {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const SVG_TAGS = new Set(["svg", "path", "g", "circle", "rect", "line", "polyline", "polygon", "defs", "linearGradient", "stop", "text"]);
  const UNITLESS_STYLES = new Set([
    "opacity", "zIndex", "fontWeight", "lineHeight", "flex", "flexGrow", "flexShrink",
    "order", "zoom", "columns", "columnCount", "fillOpacity", "strokeOpacity", "strokeWidth",
  ]);
  const SVG_ATTR_MAP = {
    strokeWidth: "stroke-width",
    strokeDasharray: "stroke-dasharray",
    strokeLinecap: "stroke-linecap",
    strokeLinejoin: "stroke-linejoin",
    fillOpacity: "fill-opacity",
    strokeOpacity: "stroke-opacity",
    textAnchor: "text-anchor",
    fontSize: "font-size",
    fontWeight: "font-weight",
    fontFamily: "font-family",
  };

  const Fragment = Symbol("Fragment");

  function flattenChildren(raw, out) {
    for (let i = 0; i < raw.length; i += 1) {
      const c = raw[i];
      if (c === null || c === undefined || typeof c === "boolean") continue;
      if (Array.isArray(c)) {
        flattenChildren(c, out);
      } else if (typeof c === "object" && c.type === Fragment) {
        flattenChildren(c.children || [], out);
      } else {
        out.push(c);
      }
    }
    return out;
  }

  function createElement(type, props, ...rest) {
    const p = props ? Object.assign({}, props) : {};
    const children = flattenChildren(rest.length > 0 ? rest : (p.children !== undefined ? [p.children] : []), []);
    delete p.children;
    return {
      type,
      key: p.key !== undefined ? String(p.key) : null,
      props: p,
      children,
    };
  }

  /* ── Hook Engine ── */
  let currentInst = null;
  let hookCursor = 0;
  let pendingEffects = [];
  let scheduledRoots = new Set();
  let flushQueued = false;

  function scheduleRender(root) {
    if (!root || root.unmounted) return;
    scheduledRoots.add(root);
    if (!flushQueued) {
      flushQueued = true;
      queueMicrotask(() => {
        flushQueued = false;
        const roots = Array.from(scheduledRoots);
        scheduledRoots.clear();
        for (const r of roots) {
          if (!r.unmounted) renderRoot(r);
        }
      });
    }
  }

  function depsChanged(prev, next) {
    if (!prev || !next || prev.length !== next.length) return true;
    for (let i = 0; i < prev.length; i += 1) {
      if (!Object.is(prev[i], next[i])) return true;
    }
    return false;
  }

  function useState(initial) {
    const inst = currentInst;
    const idx = hookCursor++;
    if (idx >= inst.hooks.length) {
      inst.hooks.push({
        kind: "state",
        value: typeof initial === "function" ? initial() : initial,
      });
    }
    const slot = inst.hooks[idx];
    const setState = (next) => {
      const val = typeof next === "function" ? next(slot.value) : next;
      if (!Object.is(val, slot.value)) {
        slot.value = val;
        scheduleRender(inst.root);
      }
    };
    return [slot.value, setState];
  }

  function useRef(initial) {
    const inst = currentInst;
    const idx = hookCursor++;
    if (idx >= inst.hooks.length) {
      inst.hooks.push({ kind: "ref", ref: { current: initial } });
    }
    return inst.hooks[idx].ref;
  }

  function useMemo(factory, deps) {
    const inst = currentInst;
    const idx = hookCursor++;
    if (idx >= inst.hooks.length) {
      const value = factory();
      inst.hooks.push({ kind: "memo", value, deps });
      return value;
    }
    const slot = inst.hooks[idx];
    if (depsChanged(slot.deps, deps)) {
      slot.value = factory();
      slot.deps = deps;
    }
    return slot.value;
  }

  function useCallback(fn, deps) {
    return useMemo(() => fn, deps);
  }

  function useEffect(fn, deps) {
    const inst = currentInst;
    const idx = hookCursor++;
    if (idx >= inst.hooks.length) {
      const slot = { kind: "effect", fn, deps, cleanup: null };
      inst.hooks.push(slot);
      pendingEffects.push({ inst, slot });
    } else {
      const slot = inst.hooks[idx];
      if (!deps || depsChanged(slot.deps, deps)) {
        slot.fn = fn;
        slot.deps = deps;
        pendingEffects.push({ inst, slot });
      }
    }
  }

  /* ── DOM Property & Event Patching ── */
  function toEventName(tag, propKey, props) {
    const lower = propKey.slice(2).toLowerCase();
    if (lower === "change") {
      if (tag === "input") {
        const t = String(props?.type || "text").toLowerCase();
        if (t === "checkbox" || t === "radio" || t === "file") return "change";
        return "input";
      }
      if (tag === "textarea") return "input";
      return "change";
    }
    if (lower === "doubleclick") return "dblclick";
    return lower;
  }

  function applyStyle(el, prevStyle, nextStyle) {
    const prev = prevStyle && typeof prevStyle === "object" ? prevStyle : {};
    const next = nextStyle && typeof nextStyle === "object" ? nextStyle : {};
    for (const k of Object.keys(prev)) {
      if (!(k in next)) {
        if (k.startsWith("--")) el.style.removeProperty(k);
        else el.style[k] = "";
      }
    }
    for (const k of Object.keys(next)) {
      const v = next[k];
      if (prev[k] === v) continue;
      if (v === null || v === undefined || v === false) {
        if (k.startsWith("--")) el.style.removeProperty(k);
        else el.style[k] = "";
      } else if (k.startsWith("--")) {
        el.style.setProperty(k, String(v));
      } else if (typeof v === "number" && !UNITLESS_STYLES.has(k)) {
        el.style[k] = v + "px";
      } else {
        el.style[k] = String(v);
      }
    }
  }

  function applyProps(el, tag, prevProps, nextProps, isSvg) {
    const prev = prevProps || {};
    const next = nextProps || {};
    const listeners = el.__mrListeners || (el.__mrListeners = {});

    for (const k of Object.keys(prev)) {
      if (k === "key" || k === "ref" || k in next) continue;
      if (k.startsWith("on") && typeof prev[k] === "function") {
        const ev = toEventName(tag, k, prev);
        if (listeners[ev]) {
          el.removeEventListener(ev, listeners[ev]);
          delete listeners[ev];
        }
      } else if (k === "style") {
        applyStyle(el, prev.style, null);
      } else if (k === "className") {
        if (isSvg) el.removeAttribute("class");
        else el.className = "";
      } else if (k === "disabled" || k === "checked" || k === "selected" || k === "open") {
        el[k] = false;
        el.removeAttribute(k);
      } else {
        el.removeAttribute(isSvg ? (SVG_ATTR_MAP[k] || k) : k);
      }
    }

    for (const k of Object.keys(next)) {
      if (k === "key") continue;
      const v = next[k];
      if (k === "ref") {
        if (typeof v === "function") v(el);
        else if (v && typeof v === "object") v.current = el;
        continue;
      }
      if (k === "style") {
        applyStyle(el, prev.style, v);
        continue;
      }
      if (k.startsWith("on")) {
        const ev = toEventName(tag, k, next);
        if (listeners[ev]) {
          el.removeEventListener(ev, listeners[ev]);
          delete listeners[ev];
        }
        if (typeof v === "function") {
          listeners[ev] = v;
          el.addEventListener(ev, v);
        }
        continue;
      }
      if (prev[k] === v && k !== "value" && k !== "checked") continue;

      if (k === "className") {
        if (isSvg) el.setAttribute("class", v || "");
        else el.className = v || "";
      } else if (k === "htmlFor") {
        el.setAttribute("for", String(v ?? ""));
      } else if (k === "value") {
        const s = v === null || v === undefined ? "" : String(v);
        if (tag === "select") {
          el.__mrPendingValue = s;
          if (el.value !== s) el.value = s;
        } else if (tag === "option") {
          el.setAttribute("value", s);
          if (el.value !== s) el.value = s;
        } else if (el.value !== s) {
          el.value = s;
        }
      } else if (k === "checked") {
        const b = Boolean(v);
        if (el.checked !== b) el.checked = b;
      } else if (k === "disabled" || k === "readOnly" || k === "multiple" || k === "open") {
        el[k] = Boolean(v);
        if (v) el.setAttribute(k.toLowerCase(), "");
        else el.removeAttribute(k.toLowerCase());
      } else if (v === null || v === undefined || v === false) {
        el.removeAttribute(isSvg ? (SVG_ATTR_MAP[k] || k) : k);
      } else {
        el.setAttribute(isSvg ? (SVG_ATTR_MAP[k] || k) : k, v === true ? "" : String(v));
      }
    }
  }

  /* ── Reconciliation ── */
  function unmountNode(node) {
    if (!node) return;
    if (node.kind === "comp") {
      node.unmounted = true;
      for (const h of node.hooks) {
        if (h.kind === "effect" && typeof h.cleanup === "function") {
          try { h.cleanup(); } catch { /* ignore */ }
          h.cleanup = null;
        }
      }
      unmountNode(node.child);
      return;
    }
    if (node.kind === "elem") {
      if (node.props && node.props.ref) {
        if (typeof node.props.ref === "function") node.props.ref(null);
        else if (typeof node.props.ref === "object") node.props.ref.current = null;
      }
      for (const ch of node.children || []) unmountNode(ch);
      if (node.dom && node.dom.parentNode) node.dom.parentNode.removeChild(node.dom);
      return;
    }
    if (node.kind === "text") {
      if (node.dom && node.dom.parentNode) node.dom.parentNode.removeChild(node.dom);
    }
  }

  function getFirstDom(node) {
    if (!node) return null;
    if (node.kind === "elem" || node.kind === "text") return node.dom;
    if (node.kind === "comp") return getFirstDom(node.child);
    return null;
  }

  function insertBeforeDom(parentDom, node, beforeDom) {
    if (!node) return;
    if (node.kind === "elem" || node.kind === "text") {
      if (node.dom !== beforeDom) {
        parentDom.insertBefore(node.dom, beforeDom || null);
      }
      return;
    }
    if (node.kind === "comp") {
      insertBeforeDom(parentDom, node.child, beforeDom);
    }
  }

  function mountVNode(vnode, parentDom, root, isSvg, beforeDom) {
    if (vnode === null || vnode === undefined || typeof vnode === "boolean") {
      return null;
    }
    if (typeof vnode === "string" || typeof vnode === "number") {
      const dom = document.createTextNode(String(vnode));
      parentDom.insertBefore(dom, beforeDom || null);
      return { kind: "text", text: String(vnode), dom };
    }
    if (typeof vnode.type === "function") {
      const inst = {
        kind: "comp",
        type: vnode.type,
        key: vnode.key,
        props: vnode.props,
        hooks: [],
        root,
        child: null,
        unmounted: false,
      };
      const prevInst = currentInst;
      const prevCursor = hookCursor;
      currentInst = inst;
      hookCursor = 0;
      let rendered = null;
      try {
        const callProps = Object.assign({}, vnode.props, vnode.children.length > 0 ? { children: vnode.children } : {});
        rendered = vnode.type(callProps);
      } finally {
        currentInst = prevInst;
        hookCursor = prevCursor;
      }
      inst.child = mountVNode(rendered, parentDom, root, isSvg, beforeDom);
      return inst;
    }
    const tag = String(vnode.type);
    const nextSvg = isSvg || SVG_TAGS.has(tag);
    const dom = nextSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    applyProps(dom, tag, null, vnode.props, nextSvg);
    const mountedChildren = [];
    for (const ch of vnode.children || []) {
      const m = mountVNode(ch, dom, root, nextSvg, null);
      if (m) mountedChildren.push(m);
    }
    if (tag === "select" && dom.__mrPendingValue !== undefined) {
      dom.value = dom.__mrPendingValue;
    }
    parentDom.insertBefore(dom, beforeDom || null);
    return {
      kind: "elem",
      type: tag,
      key: vnode.key,
      props: vnode.props,
      children: mountedChildren,
      dom,
      isSvg: nextSvg,
    };
  }

  function patchNode(prev, nextVNode, parentDom, root, isSvg, beforeDom) {
    if (nextVNode === null || nextVNode === undefined || typeof nextVNode === "boolean") {
      if (prev) unmountNode(prev);
      return null;
    }
    if (typeof nextVNode === "string" || typeof nextVNode === "number") {
      const str = String(nextVNode);
      if (prev && prev.kind === "text") {
        if (prev.text !== str) {
          prev.text = str;
          prev.dom.nodeValue = str;
        }
        return prev;
      }
      if (prev) unmountNode(prev);
      return mountVNode(str, parentDom, root, isSvg, beforeDom);
    }
    if (typeof nextVNode.type === "function") {
      if (prev && prev.kind === "comp" && prev.type === nextVNode.type && prev.key === nextVNode.key) {
        prev.props = nextVNode.props;
        const prevInst = currentInst;
        const prevCursor = hookCursor;
        currentInst = prev;
        hookCursor = 0;
        let rendered = null;
        try {
          const callProps = Object.assign({}, nextVNode.props, nextVNode.children.length > 0 ? { children: nextVNode.children } : {});
          rendered = prev.type(callProps);
        } finally {
          currentInst = prevInst;
          hookCursor = prevCursor;
        }
        prev.child = patchNode(prev.child, rendered, parentDom, root, isSvg, beforeDom);
        return prev;
      }
      if (prev) unmountNode(prev);
      return mountVNode(nextVNode, parentDom, root, isSvg, beforeDom);
    }

    const tag = String(nextVNode.type);
    if (prev && prev.kind === "elem" && prev.type === tag && prev.key === nextVNode.key) {
      const nextSvg = isSvg || SVG_TAGS.has(tag);
      applyProps(prev.dom, tag, prev.props, nextVNode.props, nextSvg);
      prev.props = nextVNode.props;
      prev.children = patchChildren(prev.dom, prev.children, nextVNode.children || [], root, nextSvg);
      if (tag === "select" && prev.dom.__mrPendingValue !== undefined) {
        if (prev.dom.value !== prev.dom.__mrPendingValue) {
          prev.dom.value = prev.dom.__mrPendingValue;
        }
      }
      return prev;
    }
    const anchor = (prev && getFirstDom(prev)) || beforeDom || null;
    const mounted = mountVNode(nextVNode, parentDom, root, isSvg, anchor);
    if (prev) unmountNode(prev);
    return mounted;
  }

  function patchChildren(parentDom, prevList, nextVNodes, root, isSvg) {
    const hasKeys = nextVNodes.some((v) => v && typeof v === "object" && v.key !== null);
    if (!hasKeys) {
      const maxLen = Math.max(prevList.length, nextVNodes.length);
      const nextMounted = [];
      for (let i = 0; i < maxLen; i += 1) {
        const res = patchNode(prevList[i], nextVNodes[i], parentDom, root, isSvg, null);
        if (res) nextMounted.push(res);
      }
      return nextMounted;
    }

    // Keyed reconciliation preserving DOM identity & scroll/focus
    const prevByKey = new Map();
    const unkeyed = [];
    for (let i = 0; i < prevList.length; i += 1) {
      const item = prevList[i];
      if (item && item.key !== null && item.key !== undefined) {
        prevByKey.set(item.key, item);
      } else {
        unkeyed.push(item);
      }
    }

    const nextMounted = [];
    let unkeyedIdx = 0;
    for (let i = 0; i < nextVNodes.length; i += 1) {
      const vn = nextVNodes[i];
      let matched = null;
      if (vn && typeof vn === "object" && vn.key !== null) {
        matched = prevByKey.get(vn.key) || null;
        if (matched) prevByKey.delete(vn.key);
      } else if (unkeyedIdx < unkeyed.length) {
        matched = unkeyed[unkeyedIdx++];
      }
      const res = patchNode(matched, vn, parentDom, root, isSvg, null);
      if (res) nextMounted.push(res);
    }

    // Unmount leftover previous children
    for (const leftover of prevByKey.values()) unmountNode(leftover);
    for (let i = unkeyedIdx; i < unkeyed.length; i += 1) unmountNode(unkeyed[i]);

    // Ensure DOM order matches nextMounted (only moves out-of-order nodes!)
    let cursor = parentDom.firstChild;
    for (let i = 0; i < nextMounted.length; i += 1) {
      const dom = getFirstDom(nextMounted[i]);
      if (!dom) continue;
      if (dom !== cursor) {
        insertBeforeDom(parentDom, nextMounted[i], cursor);
      } else {
        cursor = cursor.nextSibling;
      }
    }
    return nextMounted;
  }

  function flushEffects() {
    const queue = pendingEffects;
    pendingEffects = [];
    for (const item of queue) {
      if (item.inst.unmounted) continue;
      if (typeof item.slot.cleanup === "function") {
        try { item.slot.cleanup(); } catch { /* ignore */ }
        item.slot.cleanup = null;
      }
      try {
        const ret = item.slot.fn();
        if (typeof ret === "function") item.slot.cleanup = ret;
      } catch (err) {
        console.warn("[mini-react] effect error:", err);
      }
    }
  }

  function renderRoot(root) {
    root.tree = patchNode(root.tree, root.vnode, root.container, root, false, null);
    flushEffects();
  }

  function createRoot(container) {
    const root = { container, tree: null, vnode: null, unmounted: false };
    return {
      render(vnode) {
        root.vnode = vnode;
        renderRoot(root);
      },
      unmount() {
        root.unmounted = true;
        unmountNode(root.tree);
        root.tree = null;
      },
    };
  }

  const MiniReact = {
    createElement,
    Fragment,
    useState,
    useEffect,
    useCallback,
    useRef,
    useMemo,
    createRoot,
  };

  global.__DIT_MINI_REACT__ = MiniReact;
})(typeof window !== "undefined" ? window : globalThis);
