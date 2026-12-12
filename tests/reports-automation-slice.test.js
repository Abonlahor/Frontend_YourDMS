import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const automation = await import("../public/js/views-automation.js");
const dashboard = await import("../public/js/views-dashboard-reports.js");
const dynamicReports = await import("../public/js/views-dynamic-reports.js");
const { state } = await import("../public/js/core.js");
const { getViewState } = await import("../public/js/view-state.js");

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const readJs = (name) => fs.readFileSync(path.join(PUBLIC_DIR, "js", name), "utf8");
const automationSource = readJs("views-automation.js");
const dashboardSource = readJs("views-dashboard-reports.js");
const dynamicSource = readJs("views-dynamic-reports.js");
const dataTransferSource = readJs("data-transfer.js");

const ALL_PERMS = { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true };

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
        for (const m of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"[^>]*?(?:value="([^"]*)")?/g)) {
          const child = mk(m[1], m[2]);
          if (m[3] !== undefined) child.value = m[3];
        }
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
    const data = handler(String(url), init);
    return { ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => JSON.stringify(data ?? []) };
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

function withContext(fn) {
  return async () => {
    const saved = { status: state.contextStatus, version: state.contextVersion, token: state.token, permissions: state.permissions, user: state.user, tab: state.tab, companyId: state.companyId, groupId: state.groupId };
    state.contextStatus = "ready";
    state.contextVersion = 3_000_201;
    state.token = "test-token";
    state.companyId = "comp-3h";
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

test("Kiểm tra form quy tắc tự động trả lỗi theo trường giống BE", () => {
  const errors = automation.validateAutomationFlowInput({
    name: " ", actionType: "Khác", triggerType: "Scheduled", effectiveFrom: "2026-12-10", effectiveTo: "2026-12-01",
    intervalNumber: 0, numberOfCalls: 0, priority: 101
  });
  for (const key of ["name", "actionType", "effectiveTo", "intervalNumber", "numberOfCalls", "priority"]) assert.ok(errors[key], `Thiếu lỗi ${key}`);
  assert.ok(automation.validateAutomationFlowInput({ name: "A", actionType: "SendSummaryReminder", triggerType: "OnCreation", effectiveFrom: "", numberOfCalls: -1, priority: 5 }).effectiveFrom);
  // Quy tắc theo sự kiện không bắt buộc chu kỳ lặp.
  assert.deepEqual(automation.validateAutomationFlowInput({
    name: "Khi tạo đơn", actionType: "SendSummaryReminder", triggerType: "OnCreation", effectiveFrom: "2026-12-01", intervalNumber: "", numberOfCalls: -1, priority: 5
  }), {});
  assert.equal(automation.computeNextFlowCode([{ code: "FLOW-07" }, { code: "khac" }]), "FLOW-08");
});

test("Tab Lịch chạy định kỳ lọc triggerType phía server, tab khác không lọc", () => {
  const view = { pageNumber: 2, pageSize: 100, search: "nhắc", sortBy: "", sortDir: "asc", filters: {} };
  assert.match(automation.automationListQuery("cron", view), /triggerType=Scheduled/);
  assert.match(automation.automationListQuery("cron", view), /page=2/);
  assert.doesNotMatch(automation.automationListQuery("automated", view), /triggerType/);
  // Bỏ lọc trên trang hiện tại (tổng số từng sai khi chỉ lọc các dòng đã tải).
  assert.doesNotMatch(automationSource, /allItems\.filter/);
});

test("Thao tác dòng tự động hóa theo quyền và chế độ tập đoàn", withContext(() => {
  state.permissions = { automation: { canView: true, canUpdate: false, canDelete: true } };
  let actions = automation.automationRowActions({ isActive: true });
  assert.equal(actions.find((a) => a.id === "run-now").hidden, true);
  assert.equal(actions.find((a) => a.id === "edit").hidden, true);
  assert.equal(actions.find((a) => a.id === "delete").hidden, false);
  assert.equal(actions.find((a) => a.id === "detail").hidden, undefined);

  state.permissions = { automation: ALL_PERMS };
  actions = automation.automationRowActions({ isActive: false });
  assert.equal(actions.find((a) => a.id === "toggle").label, "Kích hoạt");
  assert.equal(actions.find((a) => a.id === "toggle").hidden, false);

  state.groupId = "grp-1";
  state.companyId = "";
  actions = automation.automationRowActions({ isActive: true });
  assert.ok(actions.filter((a) => a.id !== "detail").every((a) => a.hidden), "Chế độ tập đoàn chỉ xem");
}));

test("Màn Tự động hóa dùng state riêng, nút ghi khai báo quyền, form dài trong trang", () => {
  assert.match(automationSource, /getViewState\(`automation-\$\{tab\}`/);
  assert.doesNotMatch(automationSource, /state\.(pageData|pageNumber|pageSize|search|sortBy|filters)\b/);
  assert.match(automationSource, /id="btn-create-automation"[^>]*data-perm="?\$?\{?|btn-create-automation" type="button" \$\{permAttr\("automation", "create"\)\} data-write-action/);
  assert.match(automationSource, /openPageWorkspace\(region/);
  assert.doesNotMatch(automationSource, /showModal\(/);
  assert.match(automationSource, /createActionGuard\(\)/);
  assert.match(automationSource, /showLoadError\(region, e, loadFlows\)/);
  assert.doesNotMatch(automationSource, /targetCompanyIds/, "Tập đoàn chỉ xem: form không còn áp dụng cho nhiều công ty");
});

test("Màn Tự động hóa gọi API phân trang với triggerType ở tab Lịch chạy và hiện khung lỗi khi API lỗi", withContext(async () => {
  state.permissions = { automation: ALL_PERMS };
  state.tab = "cron";
  const dom = createDomHarness();
  const fetcher = mockFetch((url) => url.includes("/api/dms/automation/flows")
    ? { total: 1, items: [{ id: "f1", code: "FLOW-01", name: "Lịch nhắc việc", triggerType: "Scheduled", actionType: "SendSummaryReminder", isActive: true }] }
    : []);
  try {
    await automation.renderAutomationPage(dom.content);
    const flowCall = fetcher.calls.find((c) => c.url.includes("/api/dms/automation/flows?"));
    assert.ok(flowCall, "Phải gọi danh sách quy tắc");
    assert.match(flowCall.url, /triggerType=Scheduled/);
    assert.match(flowCall.url, /pageSize=50/);
    assert.match(dom.htmlLog.join("\n"), /Lịch nhắc việc/);
  } finally {
    fetcher.restore();
    dom.restore();
  }

  const dom2 = createDomHarness();
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 500, headers: { get: () => "application/json" }, text: async () => JSON.stringify({ error: "Máy chủ đang bận." }) });
  try {
    state.tab = "automated";
    await automation.renderAutomationPage(dom2.content);
    const html = dom2.htmlLog.join("\n");
    assert.match(html, /data-state-retry/, "Lỗi tải phải có nút Thử lại");
  } finally {
    globalThis.fetch = original;
    dom2.restore();
  }
}));

test("Doanh số theo ngày lấp đủ các ngày trong khoảng và khoảng chọn nhanh đúng", () => {
  const buckets = dashboard.salesDailyBuckets("2026-12-01", "2026-12-03", {
    days: [{ date: "2026-12-02", sellInValue: 0, sellOutValue: 500 }, { date: "2026-12-01", sellInValue: 900, sellOutValue: 0 }]
  });
  assert.deepEqual(buckets.map((b) => [b.key, b.sellIn, b.sellOut]), [["2026-12-01", 900, 0], ["2026-12-02", 0, 500], ["2026-12-03", 0, 0]]);
  assert.deepEqual(dashboard.salesDailyBuckets("2026-12-01", "2026-12-01", null).map((b) => b.sellOut), [0]);

  const now = new Date(2026, 11, 12);
  assert.deepEqual(dashboard.dashboardPresetRange("today", now), { from: "2026-12-12", to: "2026-12-12" });
  assert.deepEqual(dashboard.dashboardPresetRange("7", now), { from: "2026-12-06", to: "2026-12-12" });
  assert.deepEqual(dashboard.dashboardPresetRange("month", now), { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(dashboard.dashboardPresetRange("khac", now), null);
});

test("Dashboard lấy doanh số từ sales-daily, không tải toàn bộ đơn, ẩn nhãn GT/MT khi ngành tắt trường Kênh", withContext(async () => {
  state.permissions = { reports: ALL_PERMS, orders: ALL_PERMS, approvals: ALL_PERMS };
  const dom = createDomHarness();
  const fetcher = mockFetch((url) => {
    if (url.includes("/api/dms/master-data/schema")) return { entityType: "outlet", standardFields: [{ key: "channel", visible: false }, { key: "chainId", visible: false }], customFields: [] };
    if (url.includes("/api/dms/reports/overview")) return { activeOutlets: 12, activeGtOutlets: 12, activeMtOutlets: 0, distributors: 3, chains: 0, currentSalesPeriod: "2026-12" };
    if (url.includes("/api/dms/reports/sales-daily")) return { totals: { sellInValue: 900, sellOutValue: 500 }, days: [{ date: "2026-12-01", sellInValue: 900, sellOutValue: 500 }] };
    if (url.includes("/api/approvals/requests")) return { total: 7, items: [] };
    return [];
  });
  try {
    await dashboard.renderDashboard(dom.content);
    assert.ok(fetcher.calls.some((c) => c.url.includes("/api/dms/reports/sales-daily?from=")), "Phải gọi sales-daily");
    assert.ok(!fetcher.calls.some((c) => c.url.includes("/api/dms/orders?")), "Không tải danh sách đơn để vẽ biểu đồ");
    assert.equal(dom.byId.get("#dash-channel-split").hidden, true, "Ẩn phân bổ kênh khi ngành tắt trường Kênh");
    assert.equal(dom.byId.get("#dash-outlet-split").textContent, "");
    assert.equal(dom.byId.get("#dash-pending-approvals").textContent, "7", "Số phiếu chờ duyệt lấy theo total");
    const html = dom.htmlLog.join("\n");
    assert.doesNotMatch(html, /Sell-out \(GT\)|doanh số GT/);
    assert.match(html, /Nhà phân phối hoạt động/);
  } finally {
    fetcher.restore();
    dom.restore();
  }
}));

test("Tổng quan nhân viên: xuất theo cùng vai trò, nút xuất cần quyền export, có khung lỗi", withContext(async () => {
  assert.equal(dashboard.attendanceExportQuery({ from: "2026-12-01", to: "2026-12-02", role: "SR" }), "from=2026-12-01&to=2026-12-02&dmsRole=SR");
  assert.equal(dashboard.attendanceExportQuery({ from: "2026-12-01", to: "2026-12-01", role: "" }), "from=2026-12-01&to=2026-12-01");
  assert.match(dataTransferSource, /entity === "attendance-overview"\s*\?\s*hasPermission\("reports", "export"\) \|\| hasPermission\("attendance", "export"\)/);

  const { dataTransferButtonsHtml } = await import("../public/js/data-transfer.js");
  state.permissions = { reports: { canView: true, canExport: false }, attendance: { canView: true, canExport: false } };
  assert.doesNotMatch(dataTransferButtonsHtml("attendance-overview", { allowImport: false }), /data-dt-action="export"/);
  state.permissions = { reports: { canView: true, canExport: false }, attendance: { canView: true, canExport: true } };
  assert.match(dataTransferButtonsHtml("attendance-overview", { allowImport: false }), /data-dt-action="export"/);

  assert.match(dashboardSource, /getViewState\("attendance-overview"/);
  assert.match(dashboardSource, /showLoadError\(\$\("#att-dash-table"\), e, loadAttendanceDashboard\)/);
}));

test("Báo cáo quản trị và dashboard dùng state riêng, không đọc state chung", () => {
  assert.doesNotMatch(dashboardSource, /state\.(filters|pageData|dashboardFrom|dashboardTo|dashboardRange|attFrom|attTo|attRole)\b/);
  assert.match(dashboardSource, /getViewState\(`sales-report-\$\{tab\}`/);
  assert.match(dashboardSource, /getViewState\("dashboard"/);
  assert.match(dashboardSource, /showLoadError\(region, error, loadReport\)/);
  assert.equal(dashboard.SALES_REPORT_TABS.length, 4);
  const bounds = dashboard.localDayBoundsIso("2026-12-01", "2026-12-02");
  assert.ok(new Date(bounds.to) > new Date(bounds.from));
});

test("Báo cáo quản trị gọi API theo tab với bộ lọc đã lưu và tín hiệu hủy", withContext(async () => {
  state.permissions = { reports: ALL_PERMS };
  state.tab = "orders";
  const { resetViewStates } = await import("../public/js/view-state.js");
  resetViewStates("sales-report-orders");
  getViewState("sales-report-orders", { filters: { from: "2026-12-01", to: "2026-12-12", distributorId: "", orderType: "SellIn" } });
  const dom = createDomHarness();
  const fetcher = mockFetch((url) => url.includes("/api/dms/reports/orders")
    ? { groups: [{ companyName: "Công ty A", distributorName: "NPP Minh Phát", orderType: "SellIn", count: 2, value: 900 }] }
    : []);
  try {
    await dashboard.renderSalesReport(dom.content);
    const call = fetcher.calls.find((c) => c.url.includes("/api/dms/reports/orders?"));
    assert.ok(call, "Phải gọi báo cáo tổng hợp đơn hàng");
    assert.match(call.url, /orderType=SellIn/);
    assert.ok(call.init.signal, "GET báo cáo gắn tín hiệu hủy của lượt tải");
    assert.match(dom.htmlLog.join("\n"), /NPP Minh Phát/);
  } finally {
    fetcher.restore();
    dom.restore();
  }
}));

test("Báo cáo động: bộ lọc trường tùy chỉnh điểm bán, quyền quản lý mẫu và xuất Excel", () => {
  const dataset = {
    key: "sales.orders",
    fields: [
      { key: "OrderNumber", label: "Số đơn hàng" },
      { key: "CompanyName", label: "Công ty" },
      { key: "OutletCf_khu_vuc", label: "Điểm bán: Khu vực", isCustomField: true, options: ["Nông thôn", "Thành thị"] },
      { key: "OutletCf_ghi_chu", label: "Điểm bán: Ghi chú", isCustomField: true }
    ]
  };
  assert.deepEqual(dynamicReports.datasetCustomFields(dataset).map((f) => f.key), ["OutletCf_khu_vuc", "OutletCf_ghi_chu"]);
  assert.deepEqual(dynamicReports.buildReportFieldFilters(dataset, "OutletCf_khu_vuc", "Nông thôn"), [{ key: "OutletCf_khu_vuc", value: "Nông thôn", match: "equals" }]);
  assert.deepEqual(dynamicReports.buildReportFieldFilters(dataset, "OutletCf_ghi_chu", " gần chợ "), [{ key: "OutletCf_ghi_chu", value: "gần chợ", match: "contains" }]);
  assert.deepEqual(dynamicReports.buildReportFieldFilters(dataset, "OutletCf_ghi_chu", "  "), []);
  assert.deepEqual(dynamicReports.buildReportFieldFilters(dataset, "OrderNumber", "SO-1"), [], "Chỉ lọc trường tùy chỉnh");

  assert.doesNotMatch(dynamicSource, /isAdminRole|r === "ADMIN"/, "Quản lý mẫu theo quyền, không theo vai trò ADMIN");
  assert.match(dynamicSource, /hasPermission\("reports", "create"\)/);
  assert.match(dynamicSource, /canExport \? `<button id="btn-queue-export"/);
  assert.match(dynamicSource, /fieldFilters: currentFieldFilters\(\)/);
  assert.match(dynamicSource, /getViewState\("dynamic-reports", REPORT_DEFAULTS\)/);
  assert.doesNotMatch(dynamicSource, /const REPORT_STATE = \{/, "Không dùng state cấp mô-đun dùng chung giữa các công ty");
  assert.doesNotMatch(dynamicSource, /\.catch\(\(\) => \[\]\),\n\s*api\("\/api\/dms\/report-templates"\)\.catch/, "Lỗi tải mẫu báo cáo không bị nuốt");
});
