/**
 * Vùng chứa giả lập cho test render màn hình (bảng dữ liệu, thanh thao tác, ô chọn dòng).
 * Sao chép từ tests/sellout-workflow-and-ward-territory.test.js để các test slice dùng chung.
 */
export function createMockContainer() {
  const byId = new Map();
  let lastHtml = "";
  const makeNode = (id = "") => {
    let html = "";
    const listeners = new Map();
    const subNodes = new Map();
    const mkSub = (initHtml = "", rawAttr = "") => {
      let sHtml = initHtml;
      const sListeners = new Map();
      const d = {};
      const rs = rawAttr.match(/data-row-select="([^"]*)"/i);
      const rid = rawAttr.match(/data-row-id="([^"]*)"/i);
      if (rs) d.rowSelect = rs[1];
      if (rid) d.rowId = rid[1];
      return {
        checked: /\bchecked\b/i.test(rawAttr),
        indeterminate: false,
        dataset: d,
        classList: { toggle() {} },
        get innerHTML() { return sHtml; },
        set innerHTML(v) { sHtml = String(v || ""); },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        addEventListener(t, fn) { if (!sListeners.has(t)) sListeners.set(t, []); sListeners.get(t).push(fn); },
        async trigger(t, ev = {}) { for (const fn of sListeners.get(t) || []) await fn({ target: this, currentTarget: this, preventDefault() {}, ...ev }); }
      };
    };
    const node = {
      id,
      value: "",
      hidden: false,
      disabled: false,
      checked: false,
      style: {},
      children: [],
      dataset: {},
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v || "");
        subNodes.clear();
        for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
          if (!byId.has(`#${m[1]}`)) byId.set(`#${m[1]}`, makeNode(m[1]));
        }
        const barIdx = html.indexOf("data-action-bar>");
        const wrapIdx = html.indexOf('<div class="table-wrap', barIdx);
        if (barIdx >= 0 && wrapIdx > barIdx) {
          subNodes.set("[data-action-bar]", mkSub(html.slice(barIdx + "data-action-bar>".length, wrapIdx).replace(/<\/div>\s*$/i, "")));
        }
        const saM = html.match(/<input\b[^>]*data-select-all[^>]*>/i);
        if (saM) subNodes.set("[data-select-all]", mkSub("", saM[0]));
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      querySelectorAll(sel) {
        if (sel === "[data-row-select]") {
          return [...html.matchAll(/<input\b[^>]*data-row-select="([^"]*)"[^>]*>/gi)].map((m) => {
            const k = `cb:${m[1]}`;
            if (!subNodes.has(k)) subNodes.set(k, mkSub("", m[0]));
            return subNodes.get(k);
          });
        }
        return [];
      },
      querySelector(sel) {
        if (subNodes.has(sel)) return subNodes.get(sel);
        return byId.get(sel) || null;
      },
      closest() { return null; }
    };
    return node;
  };
  const container = {
    get innerHTML() { return lastHtml; },
    set innerHTML(html) {
      lastHtml = String(html || "");
      for (const m of lastHtml.matchAll(/\bid="([^"]+)"/g)) {
        if (!byId.has(`#${m[1]}`)) byId.set(`#${m[1]}`, makeNode(m[1]));
      }
    },
    querySelector(sel) {
      if (!byId.has(sel)) byId.set(sel, makeNode(sel.slice(1)));
      return byId.get(sel);
    },
    addEventListener() {}
  };
  globalThis.document.querySelector = (sel) => {
    if (!byId.has(sel)) byId.set(sel, makeNode(sel.slice(1)));
    return byId.get(sel);
  };
  globalThis.document.querySelectorAll = () => [];
  return container;
}
