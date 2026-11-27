import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { formatAuditSideSummary, parseAuditChanges, renderAuditHistoryTable, showRecordDetailsModal } =
  await import("../public/js/ui-table.js");

test("no UI view files expose 'Xóa mềm' action labels anymore", () => {
  const viewFiles = ["views-distribution.js", "views-commerce.js", "views-crm-admin.js"];
  for (const file of viewFiles) {
    const content = fs.readFileSync(path.join(process.cwd(), "public", "js", file), "utf8");
    assert.equal(content.includes("Xóa mềm"), false, `${file} should not contain 'Xóa mềm'`);
    assert.equal(content.includes("xóa mềm"), false, `${file} should not contain 'xóa mềm'`);
  }
});

test("parseAuditChanges and renderAuditHistoryTable support both camelCase and PascalCase fields and show timestamp, user, oldValue, newValue", () => {
  const newFormatJson = JSON.stringify([
    { field: "Name", oldValue: "NPP Cũ", newValue: "NPP Mới" },
    { field: "Address", oldValue: "10 Phố Huế", newValue: "20 Trần Hưng Đạo" },
    { field: "UpdatedAt", oldValue: "2026-11-27T01:00:00Z", newValue: "2026-11-27T02:00:00Z" }
  ]);
  const pascalFormatJson = JSON.stringify([
    { Field: "IsActive", OldValue: true, NewValue: false }
  ]);

  const parsed = parseAuditChanges(newFormatJson);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], { field: "Name", oldValue: "NPP Cũ", newValue: "NPP Mới" });

  const parsedPascal = parseAuditChanges(pascalFormatJson);
  assert.deepEqual(parsedPascal, [{ field: "IsActive", oldValue: true, newValue: false }]);

  assert.equal(formatAuditSideSummary(newFormatJson, "oldValue"), "Tên: NPP Cũ · Địa chỉ: 10 Phố Huế");
  assert.equal(formatAuditSideSummary(newFormatJson, "newValue"), "Tên: NPP Mới · Địa chỉ: 20 Trần Hưng Đạo");
  assert.equal(formatAuditSideSummary(pascalFormatJson, "oldValue"), "Trạng thái: Đang bật");
  assert.equal(formatAuditSideSummary(pascalFormatJson, "newValue"), "Trạng thái: Đã tắt");

  const html = renderAuditHistoryTable([
    { occurredAt: "2026-11-27T15:00:00Z", actor: "admin", changesJson: newFormatJson }
  ]);
  assert.match(html, /Thời gian/);
  assert.match(html, /Người dùng/);
  assert.match(html, /Giá trị cũ/);
  assert.match(html, /Giá trị mới/);
  assert.match(html, /admin/);
  assert.match(html, /NPP Cũ/);
  assert.match(html, /NPP Mới/);
});

test("parseAuditChanges remains backward compatible with legacy flat JSON logs", () => {
  const legacyJson = JSON.stringify({ Name: "NPP Legacy", Id: "abc", CompanyId: "comp" });
  const parsed = parseAuditChanges(legacyJson);
  assert.deepEqual(parsed, [{ field: "Name", oldValue: null, newValue: "NPP Legacy" }]);
});

test("showRecordDetailsModal renders Edit button when onEdit is supplied and triggers callback", async () => {
  const modalRoot = { innerHTML: "" };
  let editBtnHandler = null;
  const editBtn = {
    addEventListener(type, fn) {
      if (type === "click") editBtnHandler = fn;
    }
  };
  globalThis.document.querySelector = (sel) => {
    if (sel === "#modal-root") return modalRoot;
    if (sel === "#btn-detail-edit") return editBtn;
    return null;
  };
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({
      items: [
        {
          entityId: "dist-99",
          occurredAt: "2026-11-27T15:00:00Z",
          actor: "admin",
          changesJson: JSON.stringify([{ field: "Name", oldValue: "Cũ", newValue: "Mới" }])
        }
      ]
    })
  });

  let editedRow = null;
  await showRecordDetailsModal(
    { id: "dist-99", code: "NPP-99", name: "Mới" },
    "Chi tiết nhà phân phối",
    "Distributor",
    "",
    { onEdit: (r) => { editedRow = r; } }
  );

  assert.match(modalRoot.innerHTML, /btn-detail-edit/);
  assert.match(modalRoot.innerHTML, /Chỉnh sửa/);
  assert.match(modalRoot.innerHTML, /Lịch sử thay đổi/);
  assert.match(modalRoot.innerHTML, /Giá trị cũ/);
  assert.match(modalRoot.innerHTML, /Giá trị mới/);
  assert.ok(editBtnHandler);
  editBtnHandler();
  assert.equal(editedRow?.id, "dist-99");
});

test("territory modal hides distributor selector on Vùng and Miền tabs, showing it only on Địa bàn", async () => {
  const { renderDistributionPage } = await import("../public/js/views-distribution.js");
  const { state } = await import("../public/js/core.js");
  state.token = "test-token";

  const makeMockModalTestDom = () => {
    const byId = new Map();
    const mk = (tag, id = "") => {
      const listeners = new Map();
      let _html = "";
      let _val = "GT";
      const el = {
        tagName: tag.toUpperCase(),
        id,
        disabled: false,
        required: false,
        options: [],
        textContent: "",
        classList: { toggle() {}, add() {}, remove() {} },
        addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
        async trigger(type) { for (const fn of listeners.get(type) || []) await fn({ target: el, currentTarget: el, preventDefault() {} }); },
        get value() { return _val; },
        set value(v) { _val = String(v ?? ""); },
        get innerHTML() { return _html; },
        set innerHTML(html) {
          _html = String(html || "");
          for (const m of _html.matchAll(/<(button|select|form|input|div|label)\b([^>]*)>/gi)) {
            const attrs = m[2];
            const idM = attrs.match(/\bid="([^"]+)"/i);
            if (idM) {
              const child = mk(m[1], idM[1]);
              if (idM[1] === "tf-channel") child.value = "GT";
              byId.set(`#${idM[1]}`, child);
            }
          }
        }
      };
      if (id) byId.set(`#${id}`, el);
      return el;
    };
    const content = mk("main", "page-content");
    byId.set("#breadcrumbs", mk("div", "breadcrumbs"));
    byId.set("#modal-root", mk("div", "modal-root"));
    byId.set("#toast-region", mk("div", "toast-region"));
    globalThis.document.querySelector = (sel) => byId.get(sel) || null;
    globalThis.document.querySelectorAll = () => [];
    return { content, byId };
  };

  globalThis.fetch = async (url) => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(url.includes("/provinces") ? [{ code: "01", name: "Hà Nội" }] : [])
  });

  for (const level of ["Vùng", "Miền", "Địa bàn"]) {
    state.territoryTab = level;
    const { content, byId } = makeMockModalTestDom();
    await renderDistributionPage("territories", content);
    await byId.get("#btn-create-terr").trigger("click");

    // Distributor only exists on Địa bàn
    assert.equal(byId.has("#tf-dist"), level === "Địa bàn", `Level ${level} distributor presence should be ${level === "Địa bàn"}`);

    // Chain selector only exists on Vùng, and toggles hidden when GT vs visible when MT
    assert.equal(byId.has("#tf-chain-wrap"), level === "Vùng", `Level ${level} chain presence should be ${level === "Vùng"}`);

    const channelSel = byId.get("#tf-channel");
    if (level === "Vùng") {
      const chainWrap = byId.get("#tf-chain-wrap");
      const chainSel = byId.get("#tf-chain");
      assert.equal(chainWrap.hidden, true);
      assert.equal(chainSel.disabled, true);

      channelSel.value = "MT";
      await channelSel.trigger("change");
      assert.equal(chainWrap.hidden, false);
      assert.equal(chainSel.disabled, false);

      channelSel.value = "GT";
      await channelSel.trigger("change");
      assert.equal(chainWrap.hidden, true);
      assert.equal(chainSel.disabled, true);
    }

    if (level === "Địa bàn") {
      channelSel.value = "MT";
      await channelSel.trigger("change");
      assert.equal(byId.get("#tf-dist-wrap").hidden, true);
      assert.equal(byId.get("#tf-dist").disabled, true);

      channelSel.value = "GT";
      await channelSel.trigger("change");
      assert.equal(byId.get("#tf-dist-wrap").hidden, false);
      assert.equal(byId.get("#tf-dist").disabled, false);
    }
  }
});

test("bindProvinceWardMultiSelect disables GT-conflicted wards while allowing other MT chains", async () => {
  const { bindProvinceWardMultiSelect, computeOccupiedWardsMap } = await import("../public/js/views-distribution.js");
  const allTerritories = [
    { id: "t-gt", name: "Địa bàn Q1", code: "DB-01", level: "Địa bàn", channel: "GT", wardCodes: ["49001"], effectiveFrom: "2026-01-01", isActive: true },
    { id: "t-mt-a", name: "Địa bàn WinMart", code: "DB-02", level: "Địa bàn", channel: "MT", chainId: "chain-a", wardCodes: ["49001"], effectiveFrom: "2026-01-01", isActive: true }
  ];

  const gtMap = computeOccupiedWardsMap(allTerritories, { channel: "GT", effectiveFrom: "2026-11-27", isActive: true });
  assert.equal(gtMap.get("49001")?.territoryName, "Địa bàn Q1");

  const mtOtherChainMap = computeOccupiedWardsMap(allTerritories, { channel: "MT", chainId: "chain-b", effectiveFrom: "2026-11-27", isActive: true });
  assert.equal(mtOtherChainMap.has("49001"), false);

  const mtSameChainMap = computeOccupiedWardsMap(allTerritories, { channel: "MT", chainId: "chain-a", effectiveFrom: "2026-11-27", isActive: true });
  assert.equal(mtSameChainMap.get("49001")?.territoryName, "Địa bàn WinMart");

  let handler = null;
  const provEl = {
    value: "49",
    addEventListener(type, fn) { if (type === "change") handler = fn; }
  };
  const boxEl = { innerHTML: "" };
  const mockFetch = async (url) => {
    if (url.includes("provinceCode=49")) {
      return [
        { code: "49001", name: "Phường Sài Gòn" },
        { code: "49002", name: "Phường Bến Thành" }
      ];
    }
    if (url.includes("provinceCode=62")) {
      return [{ code: "62001", name: "Phường Long Xuyên" }];
    }
    return [];
  };

  await bindProvinceWardMultiSelect(provEl, boxEl, "49", ["49002"], mockFetch, () => gtMap);
  assert.match(boxEl.innerHTML, /value="49001"[^>]*disabled/);
  assert.match(boxEl.innerHTML, /Đã thuộc.*Địa bàn Q1/);
  assert.match(boxEl.innerHTML, /value="49002"[^>]*checked/);

  provEl.value = "62";
  await handler({ target: provEl });
  assert.match(boxEl.innerHTML, /value="62001"/);
  assert.doesNotMatch(boxEl.innerHTML, /checked/);
});

test("computeNextRouteCode formats Tuyen-XX sequentially and openRouteForm renders readonly auto code", async () => {
  const { computeNextRouteCode, renderDistributionPage } = await import("../public/js/views-distribution.js");
  const { state } = await import("../public/js/core.js");
  state.token = "test-token";

  assert.equal(computeNextRouteCode([]), "Tuyen-01");
  assert.equal(computeNextRouteCode([{ code: "R-GT-BT01" }]), "Tuyen-01");
  assert.equal(computeNextRouteCode([{ code: "Tuyen-01" }, { code: "tuyen-09" }]), "Tuyen-10");

  const origQs = globalThis.document.querySelector;
  const origQsa = globalThis.document.querySelectorAll;
  const origFetch = globalThis.fetch;
  const origFormData = globalThis.FormData;

  const byId = new Map();
  const mk = (tag, id = "") => {
    const listeners = new Map();
    let _html = "";
    let _val = "GT";
    const el = {
      tagName: tag.toUpperCase(),
      id,
      disabled: false,
      hidden: false,
      textContent: "",
      style: {},
      classList: { toggle() {}, add() {}, remove() {} },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      async trigger(type, extra = {}) { for (const fn of listeners.get(type) || []) await fn({ target: el, currentTarget: el, preventDefault() {}, ...extra }); },
      get value() { return _val; },
      set value(v) { _val = String(v ?? ""); },
      get innerHTML() { return _html; },
      set innerHTML(html) {
        _html = String(html || "");
        for (const m of _html.matchAll(/<(button|select|form|input|div|label)\b([^>]*)>/gi)) {
          const idM = m[2].match(/\bid="([^"]+)"/i);
          if (idM) {
            const child = mk(m[1], idM[1]);
            byId.set(`#${idM[1]}`, child);
          }
        }
      }
    };
    if (id) byId.set(`#${id}`, el);
    return el;
  };

  try {
    const content = mk("main", "page-content");
    const modalRoot = mk("div", "modal-root");
    byId.set("#breadcrumbs", mk("div", "breadcrumbs"));
    byId.set("#modal-root", modalRoot);
    byId.set("#toast-region", mk("div", "toast-region"));
    globalThis.document.querySelector = (sel) => byId.get(sel) || null;
    globalThis.document.querySelectorAll = () => [];

    let postedBody = null;
    globalThis.fetch = async (url, opts = {}) => {
      let data = [];
      if (url.includes("/api/dms/routes") && opts.method === "POST") {
        postedBody = JSON.parse(opts.body);
        data = { id: "r-new", code: "Tuyen-02", name: postedBody.name };
      } else if (url.includes("/api/dms/routes")) {
        data = [{ id: "r1", code: "Tuyen-01", name: "Tuyến 1", channel: "GT" }];
      } else if (url.includes("/api/dms/territories")) {
        data = [{ id: "t1", level: "Địa bàn", name: "ĐB Bình Thạnh", channel: "GT" }];
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(data) };
    };

    await renderDistributionPage("routes", content);
    await byId.get("#btn-create-route").trigger("click");

    assert.match(modalRoot.innerHTML, /Mã tuyến \(tự tăng\)/);
    assert.match(modalRoot.innerHTML, /name="code" value="Tuyen-02"[^>]*readonly/);

    globalThis.FormData = class {
      constructor() {
        this._map = new Map([["code", "Tuyen-02"], ["name", "Tuyến mới"], ["channel", "GT"], ["territoryId", "t1"]]);
      }
      get(k) { return this._map.get(k) ?? ""; }
    };
    await byId.get("#route-form").trigger("submit");
    assert.equal(postedBody?.code ?? null, null);
    assert.equal(postedBody?.name, "Tuyến mới");
  } finally {
    globalThis.document.querySelector = origQs;
    globalThis.document.querySelectorAll = origQsa;
    globalThis.fetch = origFetch;
    globalThis.FormData = origFormData;
  }
});
