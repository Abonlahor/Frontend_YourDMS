// Cây DOM tối giản cho test component dùng chung (Phase 3a): hỗ trợ thuộc tính, dataset, hidden/disabled,
// closest, matches và querySelector(All) với bộ chọn đơn giản: thẻ, .class, [attr], [attr="giá trị"], thẻ[attr="giá trị"], danh sách cách bởi dấu phẩy.
function toDatasetKey(attr) {
  return attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

function matchesSimple(el, selector) {
  const m = selector.trim().match(/^([a-z0-9]+)?((?:\.[\w-]+)*)((?:\[[^\]]+\])*)$/i);
  if (!m) return false;
  const [, tag, classes, attrs] = m;
  if (tag && el.tagName !== tag.toUpperCase()) return false;
  for (const cls of (classes || "").split(".").filter(Boolean)) {
    if (!el.classList.contains(cls)) return false;
  }
  for (const a of (attrs || "").match(/\[[^\]]+\]/g) || []) {
    const am = a.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (!am) return false;
    if (!el.hasAttribute(am[1])) return false;
    if (am[2] !== undefined && el.getAttribute(am[1]) !== am[2]) return false;
  }
  return true;
}

export class FakeElement {
  constructor(tag, attrs = {}, children = []) {
    this.tagName = String(tag).toUpperCase();
    this.attributes = new Map();
    this.children = [];
    this.parentNode = null;
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.isConnected = true;
    this.listeners = new Map();
    const classSet = new Set();
    this.classList = {
      add: (...c) => c.forEach((x) => classSet.add(x)),
      remove: (...c) => c.forEach((x) => classSet.delete(x)),
      contains: (c) => classSet.has(c),
      toggle: (c, force) => { const on = force ?? !classSet.has(c); if (on) classSet.add(c); else classSet.delete(c); return on; }
    };
    const element = this;
    this.dataset = new Proxy({}, {
      get(_, key) {
        const attr = [...element.attributes.keys()].find((k) => k.startsWith("data-") && toDatasetKey(k) === key);
        return attr ? element.attributes.get(attr) : undefined;
      },
      set(_, key, value) {
        element.setAttribute(`data-${String(key).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, String(value));
        return true;
      }
    });
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "hidden") this.hidden = Boolean(v);
      else if (k === "disabled") this.disabled = Boolean(v);
      else if (k === "text") this.textContent = v;
      else this.setAttribute(k, v);
    }
    children.forEach((c) => this.appendChild(c));
  }

  get id() { return this.getAttribute("id") || ""; }
  set id(v) { this.setAttribute("id", v); }
  set className(v) { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); }

  setAttribute(k, v) {
    this.attributes.set(k, String(v));
    if (k === "class") String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
  }
  getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
  hasAttribute(k) { return this.attributes.has(k); }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  prepend(child) { child.parentNode = this; this.children.unshift(child); }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
    this.parentNode = null;
    this.isConnected = false;
  }
  matches(selector) { return selector.split(",").some((s) => matchesSimple(this, s)); }
  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches(selector)) return node;
      node = node.parentNode;
    }
    return null;
  }
  *descendants() {
    for (const c of this.children) {
      yield c;
      yield* c.descendants();
    }
  }
  querySelectorAll(selector) { return [...this.descendants()].filter((el) => el.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  async trigger(type, event = {}) {
    for (const fn of this.listeners.get(type) || []) await fn({ target: this, currentTarget: this, preventDefault() {}, ...event });
  }
}

export const el = (tag, attrs, children) => new FakeElement(tag, attrs, children);

/** Cho `document.createElement` trả về FakeElement (dùng khi component tự tạo phần tử). */
export function installFakeCreateElement() {
  globalThis.document.createElement = (tag) => new FakeElement(tag);
}
