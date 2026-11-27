// Shared lightweight browser shim so Node unit tests import real frontend ES modules directly.
export function installBrowserShim() {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(String(k)); },
    clear: () => { store.clear(); }
  };

  const listeners = new Map();
  globalThis.document = {
    documentElement: { lang: "vi", style: { setProperty() {} } },
    title: "",
    body: null,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      for (const fn of listeners.get(evt?.type) || []) fn(evt);
      return true;
    },
    querySelector: () => null,
    querySelectorAll: () => []
  };

  globalThis.window = globalThis;
}

export function createSelectMock(initialValue = "") {
  const handlers = new Map();
  let _innerHTML = "";
  let _value = initialValue;

  const parseOptions = (html) => {
    const matches = [...String(html || "").matchAll(/<option\b[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)];
    return matches.map((m) => ({
      value: m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'"),
      text: m[2].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    }));
  };

  return {
    disabled: false,
    options: [],
    get innerHTML() {
      return _innerHTML;
    },
    set innerHTML(html) {
      _innerHTML = String(html || "");
      this.options = parseOptions(_innerHTML);
      const selectedMatch = _innerHTML.match(/<option\b[^>]*value="([^"]*)"[^>]*\bselected\b/i);
      if (selectedMatch) {
        _value = selectedMatch[1];
      } else if (!this.options.some((o) => o.value === _value)) {
        _value = this.options[0]?.value ?? "";
      }
    },
    get value() {
      return _value;
    },
    set value(v) {
      _value = String(v ?? "");
    },
    get selectedOptions() {
      const opt = this.options.find((o) => o.value === _value);
      return opt ? [opt] : [];
    },
    addEventListener(type, fn) {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(fn);
    },
    async triggerChange(nextValue) {
      this.value = nextValue;
      for (const fn of handlers.get("change") || []) {
        await fn({ target: this, currentTarget: this });
      }
    }
  };
}
