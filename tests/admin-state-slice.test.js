import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const admin = await import("../public/js/views-crm-admin.js");
const inventory = await import("../public/js/views-inventory.js");
const { state, withDeletedQuery } = await import("../public/js/core.js");
const { trashFilterOptions } = await import("../public/js/ui-table.js");
const { getViewState } = await import("../public/js/view-state.js");

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const readJs = (name) => fs.readFileSync(path.join(PUBLIC_DIR, "js", name), "utf8");
const adminSource = readJs("views-crm-admin.js");
const inventorySource = readJs("views-inventory.js");

const ALL_PERMS = { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true };
const SHARED_LIST_FIELDS = ["pageData", "pageNumber", "pageSize", "search", "filters", "sortBy", "sortDir", "total", "totalCount", "status"];

/** DOM giả lập tối thiểu: ghi nhận innerHTML và tạo phần tử theo id xuất hiện trong HTML. */
function createDomHarness() {
  const byId = new Map();
  const htmlLog = [];
  const mk = (tag, id = "") => {
    let html = "";
    const listeners = {};
    const el = {
      tagName: tag.toUpperCase(), id, hidden: false, value: "", dataset: {}, style: {}, disabled: false,
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
      setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      async trigger(type) { for (const fn of listeners[type] || []) await fn({ preventDefault() {}, target: el, currentTarget: el }); },
      querySelector() { return null; }, querySelectorAll() { return []; },
      closest() { return null; },
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v || "");
        htmlLog.push(html);
        for (const m of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"/g)) mk(m[1], m[2]);
      },
      set textContent(v) { html = String(v ?? ""); },
      get textContent() { return html; }
    };
    if (id) byId.set(`#${id}`, el);
    return el;
  };
  const original = { qs: globalThis.document.querySelector, qsa: globalThis.document.querySelectorAll };
  globalThis.document.querySelector = (sel) => byId.get(sel) || null;
  globalThis.document.querySelectorAll = () => [];
  const content = mk("main", "page-content");
  mk("div", "breadcrumbs");
  mk("div", "modal-root");
  return {
    content, byId, htmlLog,
    restore() {
      globalThis.document.querySelector = original.qs;
      globalThis.document.querySelectorAll = original.qsa;
    }
  };
}

function mockFetch(handler) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const result = handler(String(url), init);
    if (result && result.__status) {
      return { ok: false, status: result.__status, headers: { get: () => "application/json" }, text: async () => JSON.stringify(result.body || {}) };
    }
    return { ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => JSON.stringify(result ?? []) };
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

function withContext(fn) {
  return async () => {
    const saved = { status: state.contextStatus, version: state.contextVersion, token: state.token, permissions: state.permissions, user: state.user, tab: state.tab, companyId: state.companyId, groupId: state.groupId };
    state.contextStatus = "ready";
    state.contextVersion = 3_000_301;
    state.token = "test-token";
    state.companyId = "comp-3i";
    state.groupId = "";
    state.user = { role: "User", permissions: null };
    try {
      await fn();
    } finally {
      Object.assign(state, {
        contextStatus: saved.status, contextVersion: saved.version, token: saved.token, permissions: saved.permissions,
        user: saved.user, tab: saved.tab, companyId: saved.companyId, groupId: saved.groupId
      });
    }
  };
}

test("State dùng chung không còn trường danh sách, mã nguồn không đọc/ghi lại các trường này", () => {
  for (const field of SHARED_LIST_FIELDS) {
    assert.equal(field in state, false, `state không được còn trường ${field}`);
  }
  assert.equal(typeof state.tab, "string", "Giữ bộ chọn tab");
  assert.equal(typeof state.territoryTab, "string", "Giữ bộ chọn tab Địa bàn");
  const files = [path.join(PUBLIC_DIR, "app.js"), ...fs.readdirSync(path.join(PUBLIC_DIR, "js")).filter((f) => f.endsWith(".js")).map((f) => path.join(PUBLIC_DIR, "js", f))];
  const pattern = new RegExp(`\\bstate\\.(${SHARED_LIST_FIELDS.join("|")})\\b`);
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      const code = line.replace(/\/\/.*$/, "");
      if (/^\s*\*/.test(code)) return;
      assert.doesNotMatch(code, pattern, `${path.basename(file)}:${index + 1} dùng lại state danh sách chung`);
    });
  }
});

test("withDeletedQuery và trashFilterOptions chỉ dùng cờ thùng rác của state riêng", () => {
  assert.equal(withDeletedQuery("/api/dms/roles"), "/api/dms/roles", "Mặc định không xem thùng rác");
  assert.equal(withDeletedQuery("/api/dms/roles?page=1", true), "/api/dms/roles?page=1&onlyDeleted=true");
  const view = { filters: { showDeleted: false }, pageNumber: 4 };
  let refreshed = 0;
  const opts = trashFilterOptions("roles", () => { refreshed += 1; }, "roles", view);
  opts.onToggleDeleted(true);
  assert.equal(view.filters.showDeleted, true);
  assert.equal(view.pageNumber, 1, "Bật thùng rác quay về trang 1");
  assert.equal(refreshed, 1);
  assert.equal("filters" in state, false, "Không ghi cờ vào state dùng chung");
});

test("Các màn quản trị dùng state riêng, khung lỗi, guard nút theo quyền và chống bấm trùng", () => {
  for (const key of ["custom-fields", "roles", "industry-profiles", "companies", "users", "audit-logs"]) {
    assert.match(adminSource, new RegExp(`getViewState\\("${key}"`), `Màn ${key} phải có state riêng`);
  }
  assert.match(adminSource, /permAttr\("roles", "create"\)/);
  assert.match(adminSource, /permAttr\("roles", "update"\)/);
  assert.match(adminSource, /permAttr\("settings", "update"\)\} data-write-action>Lưu cấu hình công ty/);
  assert.match(adminSource, /permAttr\("settings", "update"\)\} data-write-action>Lưu quy trình sell-out/);
  assert.match(adminSource, /showLoadError\(wfRegion, wfErr, loadWorkflowSteps\)/, "Lỗi tải quy trình sell-out không được nuốt");
  assert.doesNotMatch(adminSource, /order-workflow-steps"\)\.catch\(\(\) => \[\]\)/);
  assert.doesNotMatch(adminSource, /data-page-step/, "Nhật ký dùng phân trang chuẩn, không tự cộng trừ trang");
  assert.match(adminSource, /actionGuard\.run\("save-settings"/);
  assert.match(adminSource, /actionGuard\.run\("save-role"/);
  assert.match(adminSource, /actionGuard\.run\("save-user"/);
  // Biểu mẫu thao tác cấp tập đoàn (chính sách, tạo tập đoàn) được giữ ở chế độ tập đoàn; form công ty thì không.
  assert.match(adminSource, /<form id="grp-policy-form" data-allow-in-group>/);
  assert.match(adminSource, /<form id="grp-form" data-allow-in-group>/);
  assert.doesNotMatch(adminSource, /<form id="comp-form"[^>]*data-allow-in-group/);
});

test("Kiểm tra cấu hình công ty, quy trình sell-out, tài khoản mới và bộ lọc nhật ký trả lỗi theo field", () => {
  const ok = admin.validateCompanySettingsInput({ timeZoneId: "Asia/Ho_Chi_Minh", defaultCurrencyCode: "VND", gpsRadiusMeters: "200", salesPeriodCutoffDay: "0", salesPeriodCutoffHour: "24", editableOutletFieldsJson: "[\"phone\"]" });
  assert.deepEqual(ok, {});
  const bad = admin.validateCompanySettingsInput({ timeZoneId: "", defaultCurrencyCode: "VND", salesPeriodCutoffDay: "29", sellOutAutoCancelHours: "1000", workPlanLockDayOfMonth: "0", editableOutletFieldsJson: "{" });
  assert.ok(bad.timeZoneId);
  assert.ok(bad.salesPeriodCutoffDay);
  assert.ok(bad.sellOutAutoCancelHours);
  assert.ok(bad.workPlanLockDayOfMonth);
  assert.ok(bad.editableOutletFieldsJson);
  assert.ok(admin.validateCompanySettingsInput({ timeZoneId: "x", defaultCurrencyCode: "VND", editableOutletFieldsJson: "{\"a\":1}" }).editableOutletFieldsJson, "JSON không phải mảng bị chặn");

  const stepErrors = admin.validateWorkflowSteps([{ stepName: "Xác nhận" }, { stepName: "  " }, { stepName: "x".repeat(151) }]);
  assert.deepEqual(Object.keys(stepErrors), ["steps[1].stepName", "steps[2].stepName"]);

  assert.deepEqual(admin.validateNewUserInput({ userName: "nv01", password: "a".repeat(12) }), {});
  const userErrors = admin.validateNewUserInput({ userName: "ab", password: "ngan" });
  assert.ok(userErrors.userName);
  assert.ok(userErrors.password);

  assert.deepEqual(admin.validateAuditFilters({ from: "2026-12-01", to: "2026-12-12" }), {});
  assert.ok(admin.validateAuditFilters({ from: "2026-12-12", to: "2026-12-01" }).to);
});

test("Nhật ký kiểm toán gọi API phân trang theo bộ lọc của state riêng, không đủ quyền thì báo rõ", withContext(async () => {
  state.permissions = { audit: { canSee: true, canView: true } };
  const view = getViewState("audit-logs", { filters: { entityType: "", actor: "", from: "", to: "" } });
  view.filters = { entityType: "Product", actor: "an", from: "2026-12-01", to: "" };
  view.pageNumber = 2;
  view.pageSize = 100;
  const dom = createDomHarness();
  const fetcher = mockFetch((url) => url.startsWith("/api/audit") ? { total: 150, items: [{ id: "a1", actor: "an", occurredAt: "2026-12-10T08:00:00Z", changesJson: "[]" }] } : []);
  try {
    await admin.renderCrmOrAdminPage("audit", dom.content);
    const call = fetcher.calls.find((c) => c.url.startsWith("/api/audit?"));
    assert.ok(call, "Phải gọi API nhật ký");
    assert.match(call.url, /page=2/);
    assert.match(call.url, /pageSize=100/);
    assert.match(call.url, /entityType=Product/);
    assert.match(call.url, /actor=an/);
    assert.match(call.url, /from=2026-12-01/);
    assert.doesNotMatch(call.url, /to=/, "Bộ lọc trống không gửi lên");
    assert.ok(call.init.signal, "GET nhật ký gắn tín hiệu hủy");
    assert.match(dom.htmlLog.join("\n"), /data-page-size-select/, "Có chọn số dòng 50/100/200");
  } finally {
    fetcher.restore();
    dom.restore();
  }

  state.permissions = { products: ALL_PERMS };
  const dom2 = createDomHarness();
  const fetcher2 = mockFetch(() => []);
  try {
    await admin.renderCrmOrAdminPage("audit", dom2.content);
    assert.equal(fetcher2.calls.length, 0, "Không có quyền audit:view thì không gọi API");
    assert.match(dom2.htmlLog.join("\n"), /Bạn chưa được cấp quyền xem nhật ký kiểm toán/);
  } finally {
    fetcher2.restore();
    dom2.restore();
  }
}));

test("Vai trò: lỗi tải hiện khung lỗi kèm Thử lại; thùng rác lấy cờ từ state riêng", withContext(async () => {
  state.permissions = { roles: ALL_PERMS };
  const dom = createDomHarness();
  const fetcher = mockFetch(() => ({ __status: 500, body: { error: "Máy chủ đang bận." } }));
  try {
    await admin.renderCrmOrAdminPage("roles", dom.content);
    assert.match(dom.htmlLog.join("\n"), /data-state-retry/, "Lỗi tải phải có nút Thử lại");
  } finally {
    fetcher.restore();
    dom.restore();
  }

  const view = getViewState("roles", { filters: { showDeleted: false } });
  view.filters = { ...view.filters, showDeleted: true };
  const dom2 = createDomHarness();
  const fetcher2 = mockFetch(() => [{ id: "r1", code: "SALE", name: "Bán hàng", channel: "GT", permissions: [] }]);
  try {
    await admin.renderCrmOrAdminPage("roles", dom2.content);
    const call = fetcher2.calls.find((c) => c.url.startsWith("/api/dms/roles"));
    assert.equal(call.url, "/api/dms/roles?onlyDeleted=true");
    assert.deepEqual(view.rows.map((r) => r.id), ["r1"], "Dữ liệu lưu trong state riêng");
  } finally {
    fetcher2.restore();
    dom2.restore();
    view.filters = { ...view.filters, showDeleted: false };
  }
}));

test("Cấu hình công ty: lỗi tải quy trình sell-out hiện khung lỗi, 409 (chưa bật sell-out) hiện thông báo", withContext(async () => {
  state.user = { role: "Admin", permissions: null };
  state.tab = "general";
  for (const [wfResult, expected] of [[{ __status: 500, body: { error: "Lỗi máy chủ." } }, /data-state-retry/], [{ __status: 409, body: { error: "Chưa bật." } }, /chưa bật phân hệ đơn sell-out/]]) {
    const dom = createDomHarness();
    const fetcher = mockFetch((url) => {
      if (url.startsWith("/api/dms/order-workflow-steps")) return wfResult;
      if (url.startsWith("/api/dms/company-settings")) return { timeZoneId: "Asia/Ho_Chi_Minh", defaultCurrencyCode: "VND" };
      return [];
    });
    try {
      await admin.renderCrmOrAdminPage("company-settings", dom.content);
      assert.match(dom.byId.get("#sellout-wf-region")?.innerHTML || "", expected);
    } finally {
      fetcher.restore();
      dom.restore();
    }
  }
}));

test("Ngưỡng min/max: kiểm tra ngày kết thúc, bảng có sửa/xóa, gọi PUT/DELETE theo id", () => {
  assert.deepEqual(inventory.validateMinMaxInput({ minValue: "1", maxValue: "5", effectiveFrom: "2026-12-01", effectiveTo: "2026-12-31" }), {});
  assert.ok(inventory.validateMinMaxInput({ minValue: "1", maxValue: "5", effectiveFrom: "2026-12-10", effectiveTo: "2026-12-01" }).effectiveTo);
  assert.match(inventorySource, /min-max-rules\/\$\{encodeURIComponent\(row\.id\)\}` : "\/api\/dms\/inventory\/min-max-rules"/, "Sửa gọi PUT theo id, tạo gọi POST");
  assert.match(inventorySource, /min-max-rules\/\$\{encodeURIComponent\(row\.id\)\}`, \{ method: "DELETE" \}/);
  assert.match(inventorySource, /\{ id: "delete", label: "Xóa", danger: true \}/);
});

test("Menu động: kiểm tra mục menu theo field, chế độ tập đoàn và tài khoản không phải quản trị không gọi API", withContext(async () => {
  const menu = await import("../public/js/views-dynamic-menu.js");
  assert.deepEqual(menu.validateMenuItemInput({ itemType: "Submenu", code: "nhom_a", label: "Nhóm A" }), {});
  const errors = menu.validateMenuItemInput({ itemType: "SystemPage", code: " ", label: "", pageKey: null });
  assert.deepEqual(Object.keys(errors).sort(), ["code", "label", "pageKey"]);
  assert.ok(menu.validateMenuItemInput({ itemType: "DynamicReport", code: "bc", label: "BC" }).reportTemplateId);

  for (const setup of [() => { state.user = { role: "User" }; }, () => { state.user = { role: "Admin" }; state.groupId = "grp-1"; state.companyId = ""; }]) {
    setup();
    const dom = createDomHarness();
    const fetcher = mockFetch(() => ({}));
    try {
      await menu.renderDynamicMenuPage(dom.content);
      assert.equal(fetcher.calls.length, 0, "Không gọi API khi không đủ điều kiện");
      assert.doesNotMatch(dom.htmlLog.join("\n"), /btn-menu-add/);
    } finally {
      fetcher.restore();
      dom.restore();
      state.groupId = "";
      state.companyId = "comp-3i";
    }
  }
}));
