import test from "node:test";
import assert from "node:assert/strict";
import { installBrowserShim } from "./helpers/dom-shim.js";

function installModalPageDom() {
  installBrowserShim();

  const elementsById = new Map();
  const makeElement = (tag, id = "") => {
    const handlers = new Map();
    let _innerHTML = "";
    let _value = "";
    const el = {
      tagName: tag.toUpperCase(),
      id,
      name: "",
      disabled: false,
      textContent: "",
      options: [],
      elements: {},
      classList: { toggle() {}, add() {}, remove() {} },
      append() {},
      remove() {},
      closest() { return null; },
      addEventListener(type, fn) {
        if (!handlers.has(type)) handlers.set(type, []);
        handlers.get(type).push(fn);
      },
      async trigger(type, event = {}) {
        for (const fn of handlers.get(type) || []) {
          await fn({ target: el, currentTarget: el, preventDefault() {}, ...event });
        }
      },
      get value() { return _value; },
      set value(v) { _value = String(v ?? ""); },
      get selectedOptions() {
        const opt = el.options.find((o) => o.value === _value);
        return opt ? [opt] : [];
      },
      get innerHTML() { return _innerHTML; },
      set innerHTML(html) {
        _innerHTML = String(html || "");
        if (el.tagName === "SELECT") {
          const matches = [..._innerHTML.matchAll(/<option\b[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)];
          el.options = matches.map((m) => ({ value: m[1], text: m[2] }));
          if (!el.options.some((o) => o.value === _value)) _value = el.options[0]?.value ?? "";
        }
        // Parse nested controls inside rendered containers (#dist-region, #modal-root)
        const idMatches = [..._innerHTML.matchAll(/<(button|select|form|input|div)\b([^>]*)>/gi)];
        for (const m of idMatches) {
          const tagName = m[1].toLowerCase();
          const attrs = m[2];
          const idMatch = attrs.match(/\bid="([^"]+)"/i);
          const nameMatch = attrs.match(/\bname="([^"]+)"/i);
          if (idMatch) {
            const child = makeElement(tagName, idMatch[1]);
            child.name = nameMatch?.[1] || "";
            child.disabled = /\bdisabled\b/i.test(attrs);
            if (tagName === "select") {
              const innerStart = m.index + m[0].length;
              const innerEnd = _innerHTML.indexOf("</select>", innerStart);
              if (innerEnd >= 0) child.innerHTML = _innerHTML.slice(innerStart, innerEnd);
            }
            elementsById.set(`#${idMatch[1]}`, child);
          }
        }
        if (el.id === "modal-root" && elementsById.has("#dist-form")) {
          const formEl = elementsById.get("#dist-form");
          const provEl = elementsById.get("#df-prov");
          const wardEl = elementsById.get("#df-ward");
          const codeEl = makeElement("input"); codeEl.name = "code";
          const nameEl = makeElement("input"); nameEl.name = "name";
          const taxEl = makeElement("input"); taxEl.name = "taxNumber";
          const statusEl = makeElement("select"); statusEl.name = "status"; statusEl.value = "Active";
          const addrEl = makeElement("input"); addrEl.name = "address";
          formEl.elements = {
            code: codeEl,
            name: nameEl,
            taxNumber: taxEl,
            status: statusEl,
            provinceCode: provEl,
            wardCode: wardEl,
            address: addrEl
          };
        }
      }
    };
    if (id) elementsById.set(`#${id}`, el);
    return el;
  };

  const breadcrumbs = makeElement("div", "breadcrumbs");
  const pageContent = makeElement("main", "page-content");
  const modalRoot = makeElement("div", "modal-root");
  const toastRegion = makeElement("div", "toast-region");
  const mockError = makeElement("div", "modal-error");
  elementsById.set("#breadcrumbs", breadcrumbs);
  elementsById.set("#page-content", pageContent);
  elementsById.set("#modal-root", modalRoot);
  elementsById.set("#toast-region", toastRegion);
  elementsById.set("#modal-error", mockError);

  globalThis.document.createElement = (tag) => makeElement(tag);
  globalThis.document.querySelector = (sel) => elementsById.get(sel) || null;
  globalThis.document.querySelectorAll = () => [];
  globalThis.FormData = class MockFormData {
    constructor(form) { this._form = form; }
    get(key) { return this._form?.elements?.[key]?.value ?? ""; }
  };

  return { pageContent, modalRoot, elementsById };
}

test("NPP create modal flow loads provinces, cascades wards on province change, and submits 2-tier payload", async () => {
  const { pageContent, elementsById } = installModalPageDom();
  const requests = [];
  const created = [];

  globalThis.fetch = async (url, opts = {}) => {
    const method = (opts.method || "GET").toUpperCase();
    requests.push({ method, url });
    const respond = (status, data) => ({
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(data)
    });

    if (url === "/api/dms/distributors" && method === "GET") return respond(200, created);
    if (url === "/api/dms/master/provinces" && method === "GET") {
      return respond(200, [
        { code: "01", name: "Hà Nội" },
        { code: "62", name: "An Giang" }
      ]);
    }
    if (url === "/api/dms/master/wards?provinceCode=62" && method === "GET") {
      return respond(200, [
        { code: "62001", name: "Phường Long Xuyên", provinceCode: "62" },
        { code: "62002", name: "Phường Rạch Giá", provinceCode: "62" }
      ]);
    }
    if (url === "/api/dms/distributors" && method === "POST") {
      const body = JSON.parse(opts.body);
      created.push({ id: "dist-1", ...body });
      return respond(201, { id: "dist-1", ...body });
    }
    return respond(404, { error: `Unexpected ${method} ${url}` });
  };

  const { state } = await import("../public/js/core.js");
  state.token = "test-token";
  // Phase 3a: thiếu ma trận quyền thì thao tác ghi bị chặn (fail-closed), nên fixture cấp quyền tường minh.
  state.permissions = { "*": { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true } };
  state.companyId = "11111111-1111-1111-1111-111111111111";

  const { renderDistributionPage } = await import("../public/js/views-distribution.js");
  await renderDistributionPage("distributors", pageContent);

  const createBtn = elementsById.get("#btn-create-dist");
  assert.ok(createBtn, "Create NPP button should be mounted");
  await createBtn.trigger("click");

  const provEl = elementsById.get("#df-prov");
  const wardEl = elementsById.get("#df-ward");
  const formEl = elementsById.get("#dist-form");
  assert.ok(provEl && wardEl && formEl);
  assert.equal(wardEl.disabled, true);
  assert.equal(provEl.options.some((o) => o.value === "62"), true);

  provEl.value = "62";
  await provEl.trigger("change");

  assert.equal(wardEl.disabled, false);
  assert.equal(wardEl.options.some((o) => o.value === "62001"), true);

  wardEl.value = "62001";
  formEl.elements.code.value = "NPP-AG-E2E";
  formEl.elements.name.value = "NPP An Giang E2E";
  formEl.elements.address.value = "12 Trần Hưng Đạo";

  await formEl.trigger("submit");

  assert.equal(created.length, 1);
  assert.equal(created[0].provinceCode, "62");
  assert.equal(created[0].wardCode, "62001");
  assert.equal(created[0].province, "An Giang");
  assert.equal(created[0].ward, "Phường Long Xuyên");
  assert.ok(requests.some((r) => r.method === "GET" && r.url === "/api/dms/master/wards?provinceCode=62"));
});
