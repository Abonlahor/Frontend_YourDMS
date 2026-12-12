import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { formatAuditSideSummary, parseAuditChanges, renderAuditHistoryTable, renderDataTable, showRecordDetailsModal, getTableColumnStorageKey, saveHiddenColumns } =
  await import("../public/js/ui-table.js");
const { extractErrorMessage, toast, state } = await import("../public/js/core.js");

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
    { occurredAt: "2026-11-27T15:00:00Z", actor: "admin", action: "Updated", changesJson: newFormatJson }
  ]);
  assert.match(html, /Thời gian/);
  assert.match(html, /Người dùng/);
  assert.match(html, /Thao tác/);
  assert.match(html, /Cập nhật/);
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

test("showRecordDetailsModal hides internal fields, lazy-loads audit log only on button click, and triggers Edit callback", async () => {
  const modalRoot = { innerHTML: "" };
  const logBox = { innerHTML: "" };
  let editBtnHandler = null;
  let logBtnHandler = null;
  const editBtn = {
    addEventListener(type, fn) {
      if (type === "click") editBtnHandler = fn;
    }
  };
  const logBtn = {
    disabled: false,
    textContent: "",
    style: {},
    addEventListener(type, fn) {
      if (type === "click") logBtnHandler = fn;
    }
  };
  globalThis.document.querySelector = (sel) => {
    if (sel === "#modal-root") return modalRoot;
    if (sel === "#btn-detail-edit") return editBtn;
    if (sel === "#btn-load-audit-log") return logBtn;
    if (sel === "#detail-audit-log") return logBox;
    return null;
  };
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        items: [
          {
            entityId: "dist-99",
            occurredAt: "2026-11-27T15:00:00Z",
            actor: "admin",
            action: "Updated",
            changesJson: JSON.stringify([{ field: "Name", oldValue: "Cũ", newValue: "Mới" }])
          }
        ]
      })
    };
  };

  let editedRow = null;
  await showRecordDetailsModal(
    { id: "dist-99", companyId: "c1", distributorId: "d1", variantAttributesJson: "{}", code: "NPP-99", name: "Mới" },
    "Chi tiết nhà phân phối",
    "Distributor",
    "",
    { onEdit: (r) => { editedRow = r; } }
  );

  assert.equal(fetchCalls, 0, "Audit log must NOT be fetched automatically when opening details");
  assert.doesNotMatch(modalRoot.innerHTML, /companyId|distributorId|variantAttributesJson/);
  assert.match(modalRoot.innerHTML, /btn-detail-edit/);
  assert.match(modalRoot.innerHTML, /btn-load-audit-log/);
  assert.match(modalRoot.innerHTML, /Xem lịch sử thay đổi/);
  assert.ok(logBtnHandler);

  await logBtnHandler();
  assert.equal(fetchCalls, 1, "Audit log should load after clicking Xem lịch sử thay đổi");
  assert.match(logBox.innerHTML, /Lịch sử thay đổi/);
  assert.match(logBox.innerHTML, /Cập nhật/);
  assert.match(logBox.innerHTML, /Giá trị cũ/);
  assert.match(logBox.innerHTML, /Giá trị mới/);

  assert.ok(editBtnHandler);
  editBtnHandler();
  assert.equal(editedRow?.id, "dist-99");
});

test("extractErrorMessage and toast format clear Vietnamese success and error feedback", () => {
  const generic400 = extractErrorMessage({ title: "One or more validation errors occurred." }, 400);
  assert.match(generic400, /Dữ liệu nhập chưa hợp lệ/);

  const fieldErrors = extractErrorMessage({ errors: { Name: ["Tên là bắt buộc."] } }, 400);
  assert.equal(fieldErrors, "Name: Tên là bắt buộc.");

  const appended = [];
  const origQs = globalThis.document.querySelector;
  const origCreateEl = globalThis.document.createElement;
  globalThis.document.createElement = (tag) => ({ tagName: tag.toUpperCase(), className: "", textContent: "", remove() {} });
  globalThis.document.querySelector = (sel) => sel === "#toast-region" ? { append: (el) => appended.push(el) } : origQs(sel);
  try {
    toast("Đã lưu nhà phân phối.", "success");
    toast("Không thể kết nối máy chủ.", "error");
    assert.match(appended[0].textContent, /^✓ Đã lưu nhà phân phối\./);
    assert.match(appended[1].textContent, /^✕ Lỗi: Không thể kết nối máy chủ\./);
  } finally {
    globalThis.document.querySelector = origQs;
    globalThis.document.createElement = origCreateEl;
  }
});

test("renderDataTable persists hidden columns per user and reloads them on next visit", () => {
  const store = new Map();
  const origStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  const cols = [["code", "Mã NPP"], ["name", "Tên NPP"], ["address", "Địa chỉ"]];
  const rows = [{ id: "1", code: "NPP-01", name: "Minh Phát", address: "120 Điện Biên Phủ" }];
  const region = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };

  try {
    state.user = { id: "user-a", userName: "nv_a" };
    state.page = "distributors";
    state.tab = "";
    const keyA = getTableColumnStorageKey(cols);
    saveHiddenColumns(keyA, new Set(["address"]));

    // User A vào lại -> chỉ thấy Mã NPP và Tên NPP, ẩn Địa chỉ (kiểm tra với includeAuditColumns: false)
    renderDataTable(region, { rows, columns: cols, includeAuditColumns: false });
    assert.match(region.innerHTML, /Mã NPP/);
    assert.match(region.innerHTML, /Tên NPP/);
    assert.doesNotMatch(region.innerHTML, /<th>Địa chỉ<\/th>/);
    assert.doesNotMatch(region.innerHTML, /120 Điện Biên Phủ/);
    assert.match(region.innerHTML, /Cột \(2\/3\)/);

    // User B vào -> thấy đầy đủ 3 cột + 4 cột audit mặc định (7 cột)
    state.user = { id: "user-b", userName: "nv_b" };
    renderDataTable(region, { rows, columns: cols });
    assert.match(region.innerHTML, /data-sort-key="address"[^>]*>Địa chỉ/);
    assert.match(region.innerHTML, /Thời gian tạo/);
    assert.match(region.innerHTML, /Người tạo/);
    assert.match(region.innerHTML, /Thời gian cập nhật/);
    assert.match(region.innerHTML, /Người cập nhật/);
    assert.match(region.innerHTML, /120 Điện Biên Phủ/);
    assert.match(region.innerHTML, /Cột \(7\/7\)/);

    // Kiểm tra tìm kiếm không dấu & sắp xếp giảm dần theo cột
    renderDataTable(region, {
      rows: [
        { id: "1", code: "A", name: "Hà Nội" },
        { id: "2", code: "B", name: "Minh Phát" }
      ],
      columns: [["code", "Mã"], ["name", "Tên"]],
      search: "minh phat",
      sortBy: "code",
      sortDir: "desc"
    });
    assert.match(region.innerHTML, /Minh Phát/);
    assert.doesNotMatch(region.innerHTML, /Hà Nội/);
  } finally {
    globalThis.localStorage = origStorage;
  }
});

test("territory modal hides distributor selector on Vùng and Miền tabs, showing it only on Địa bàn", async () => {
  const { renderDistributionPage } = await import("../public/js/views-distribution.js");
  const { state } = await import("../public/js/core.js");
  state.token = "test-token";
  // Phase 3a: thiếu ma trận quyền thì thao tác ghi bị chặn (fail-closed), nên fixture cấp quyền tường minh.
  state.permissions = { "*": { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true } };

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
        // Phase 3f: form địa bàn là vùng làm việc trong trang (openPageWorkspace) nên mock cần parentNode/insertBefore.
        parentNode: { insertBefore() {} },
        setAttribute() {},
        remove() {},
        querySelectorAll() { return []; },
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
    globalThis.document.createElement = (tag) => mk(tag);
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

test("computeNextRouteCode formats Route-XX sequentially and openRouteForm renders readonly auto code", async () => {
  const { computeNextRouteCode, renderDistributionPage } = await import("../public/js/views-distribution.js");
  const { state } = await import("../public/js/core.js");
  state.token = "test-token";
  // Phase 3a: thiếu ma trận quyền thì thao tác ghi bị chặn (fail-closed), nên fixture cấp quyền tường minh.
  state.permissions = { "*": { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true } };

  assert.equal(computeNextRouteCode([]), "Route-01");
  assert.equal(computeNextRouteCode([{ code: "R-GT-BT01" }]), "Route-01");
  assert.equal(computeNextRouteCode([{ code: "Route-01" }, { code: "route-09" }]), "Route-10");

  const origQs = globalThis.document.querySelector;
  const origQsa = globalThis.document.querySelectorAll;
  const origFetch = globalThis.fetch;
  const origFormData = globalThis.FormData;

  const byId = new Map();
  const workspaces = [];
  const origCreateElement = globalThis.document.createElement;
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
      // Phase 3f: form tuyến là vùng làm việc trong trang (openPageWorkspace) nên mock cần parentNode/insertBefore.
      parentNode: { insertBefore(child) { workspaces.push(child); } },
      setAttribute() {},
      remove() {},
      querySelectorAll() { return []; },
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
    globalThis.document.createElement = (tag) => mk(tag);

    let postedBody = null;
    globalThis.fetch = async (url, opts = {}) => {
      let data = [];
      if (url.includes("/api/dms/routes") && opts.method === "POST") {
        postedBody = JSON.parse(opts.body);
        data = { id: "r-new", code: "Route-02", name: postedBody.name };
      } else if (url.includes("/api/dms/routes")) {
        data = [{ id: "r1", code: "Route-01", name: "Tuyến 1", channel: "GT" }];
      } else if (url.includes("/api/dms/territories")) {
        data = [{ id: "t1", level: "Địa bàn", name: "ĐB Bình Thạnh", channel: "GT" }];
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(data) };
    };

    await renderDistributionPage("routes", content);
    await byId.get("#btn-create-route").trigger("click");

    // Phase 3f: form tuyến mở trong vùng làm việc của trang thay cho popup.
    const workspaceHtml = workspaces.at(-1)?.innerHTML || "";
    assert.equal(modalRoot.innerHTML, "");
    assert.match(workspaceHtml, /Mã tuyến \(tự tăng\)/);
    assert.match(workspaceHtml, /name="code" value="Route-02"[^>]*readonly/);

    globalThis.FormData = class {
      constructor() {
        this._map = new Map([["code", "Route-02"], ["name", "Tuyến mới"], ["channel", "GT"], ["territoryId", "t1"]]);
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
    globalThis.document.createElement = origCreateElement;
  }
});
