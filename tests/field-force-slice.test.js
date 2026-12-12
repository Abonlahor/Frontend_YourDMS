import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const {
  applyFieldForceListResult, validateCoordinates, validateDateRange, validateEmployeeInput, validateKpiInput, validateVisitPlanInput
} = await import("../public/js/views-field-force.js");
const { validateTerritoryInput, validateRouteInput } = await import("../public/js/views-distribution.js");
const { channelDisplayConfig, channelSuffix, filterChannelColumns } = await import("../public/js/ui-table.js");

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const fieldForce = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-field-force.js"), "utf8");
const distribution = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-distribution.js"), "utf8");
const commerce = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");

/** Thân hàm `async function <name>(` đến hàm cấp cao nhất kế tiếp. */
function functionBody(source, name) {
  const start = source.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `Không tìm thấy hàm ${name}`);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:export )?(?:async )?function |\n\/\/ \d+\. |\n\/\/ ===== /);
  return next >= 0 ? source.slice(start, start + 1 + next) : source.slice(start);
}

test("Kênh/Chuỗi ẩn theo cờ trường chuẩn của điểm bán; thiếu schema thì hiện như cũ", () => {
  assert.deepEqual(channelDisplayConfig(null), { showChannel: true, showChain: true });
  const noChannel = channelDisplayConfig({ standardFields: [{ key: "channel", visible: false }, { key: "chainId", visible: true }] });
  assert.deepEqual(noChannel, { showChannel: false, showChain: false });
  const noChain = channelDisplayConfig({ standardFields: [{ key: "channel", visible: true }, { key: "chainId", visible: false }] });
  assert.deepEqual(noChain, { showChannel: true, showChain: false });

  const cols = [["name", "Tên"], ["channel", "Kênh"], ["businessChannel", "Kênh"], ["chainName", "Chuỗi"], ["chainId", "Chuỗi"]];
  assert.deepEqual(filterChannelColumns(cols, noChannel).map((c) => c[0]), ["name"]);
  assert.deepEqual(filterChannelColumns(cols, noChain).map((c) => c[0]), ["name", "channel", "businessChannel"]);
  assert.equal(channelSuffix("GT", noChannel), "");
  assert.equal(channelSuffix("GT", { showChannel: true }), " (GT)");
  assert.equal(channelSuffix("", { showChannel: true }), "");
});

test("Kiểm tra form địa bàn và tuyến trả lỗi theo trường", () => {
  const vung = validateTerritoryInput({ name: "", channel: "MT", effectiveFrom: "" }, { level: "Vùng" });
  assert.ok(vung.name && vung.effectiveFrom && vung.chainId);
  // Ngành tắt Chuỗi: Vùng kênh MT không bắt buộc chọn chuỗi.
  assert.equal(validateTerritoryInput({ name: "A", channel: "MT", effectiveFrom: "2026-01-01" }, { level: "Vùng", requireChain: false }).chainId, undefined);
  const diaBan = validateTerritoryInput({ name: "ĐB", channel: "GT", effectiveFrom: "2026-01-01", effectiveTo: "2025-01-01" }, { level: "Địa bàn" });
  assert.ok(diaBan.parentId && diaBan.distributorId && diaBan.provinceCode && diaBan.wardCodes && diaBan.effectiveTo);
  assert.deepEqual(validateTerritoryInput({ name: "ĐB", parentId: "m1", channel: "MT", effectiveFrom: "2026-01-01", provinceCode: "01", wardCodes: ["001"] }, { level: "Địa bàn" }), {});

  const route = validateRouteInput({ name: " ", territoryId: "", allowedGpsRadiusMeters: -5 });
  assert.ok(route.name && route.territoryId && route.allowedGpsRadiusMeters);
  assert.deepEqual(validateRouteInput({ name: "Tuyến 1", territoryId: "t1", allowedGpsRadiusMeters: null }), {});
});

test("Kiểm tra form lực lượng bán hàng: nhân sự, KPI, MCP, tọa độ và khoảng ngày", () => {
  assert.ok(validateEmployeeInput({ fullName: "" }).employeeNumber);
  assert.equal(validateEmployeeInput({ fullName: "A" }, { isEdit: true }).employeeNumber, undefined);
  assert.ok(validateEmployeeInput({ employeeNumber: "NV1", fullName: "A" }, { password: "ngan" }).password);

  const kpi = validateKpiInput({ name: "KPI", dmsRole: "SR", effectiveFrom: "2026-01-01", items: [{ metricKey: "A", targetValue: 10, weightPercent: 60 }, { metricKey: "B", targetValue: 0, weightPercent: 30 }] });
  assert.match(kpi.items, /100%/);
  assert.ok(kpi["items[1].targetValue"]);
  assert.deepEqual(validateKpiInput({ name: "KPI", dmsRole: "SR", effectiveFrom: "2026-01-01", items: [{ metricKey: "A", targetValue: 10, weightPercent: 100 }] }), {});

  assert.ok(validateVisitPlanInput({ outletId: "o", employeeId: "e", frequencyType: "Weekly", preferredDays: [], effectiveFrom: "2026-01-01" }).preferredDays);

  assert.ok(validateCoordinates({ latitude: "", longitude: "" }, { required: true }).latitude);
  assert.ok(validateCoordinates({ latitude: "10", longitude: "" }).longitude, "Chấm công: nhập vĩ độ thì phải nhập kinh độ");
  assert.deepEqual(validateCoordinates({ latitude: "", longitude: "" }), {});
  assert.ok(validateCoordinates({ latitude: "95", longitude: "10" }, { required: true }).latitude);

  assert.ok(validateDateRange("2026-02-01", "2026-01-01").to);
  assert.ok(validateDateRange("2026-01-01", "2026-06-30", { maxDays: 91 }).to);
  assert.deepEqual(validateDateRange("2026-01-01", "2026-03-31", { maxDays: 91 }), {});
});

test("applyFieldForceListResult nhận cả dạng phân trang và dạng mảng", () => {
  const view = { rows: [], total: 0 };
  applyFieldForceListResult(view, { total: 230, items: [{ id: 1 }] });
  assert.equal(view.total, 230);
  applyFieldForceListResult(view, [{ id: 1 }, { id: 2 }]);
  assert.equal(view.total, 2);
});

test("Màn lực lượng bán hàng dùng state riêng, guard nút và chống bấm trùng; không đọc state dùng chung", () => {
  assert.doesNotMatch(fieldForce, /state\.(pageData|search|filters|pageNumber|pageSize|total|sort)\b/);
  for (const key of ["employees", "kpi-configurations", "kpi-scores", "attendance", "work-plans", "visit-plans", "visits-planned", "visits", "posm"]) {
    assert.match(fieldForce, new RegExp(`getViewState\\("${key}"`), `Thiếu state riêng ${key}`);
  }
  for (const [resource, id] of [["employees", "btn-create-emp"], ["kpi", "btn-create-kpi"], ["attendance", "btn-create-att"], ["work-plans", "btn-create-wp"], ["visit-plans", "btn-create-mcp"], ["visits", "btn-checkin"], ["posm", "btn-create-posm"]]) {
    assert.match(fieldForce, new RegExp(`id="${id}" type="button" \\$\\{permAttr\\("${resource}", "create"\\)\\} data-write-action`), `Nút ${id} thiếu guard`);
  }
  assert.match(fieldForce, /createActionGuard\(\)/);
  assert.match(fieldForce, /showLoadError\(region, e, loadVisits\)/);
  assert.match(fieldForce, /openPageWorkspace\(region/);
  // Danh sách viếng thăm, MCP, POSM và chấm công phân trang phía server.
  for (const loader of ["loadVisits", "loadVisitPlans", "loadPosm", "loadAttendance", "loadEmployees"]) {
    assert.match(fieldForce, new RegExp(`onPageChange: \\(p\\) => \\{ view\\.pageNumber = p; ${loader}\\(\\); \\}`), `${loader} chưa phân trang phía server`);
  }
});

test("Check-in gửi clientReferenceId theo phiên form; check-out gửi lại mã của lượt viếng thăm", () => {
  const checkIn = fieldForce.slice(fieldForce.indexOf("function openCheckInForm("), fieldForce.indexOf("if (tab === \"plans\") return renderPlansTab();"));
  assert.match(checkIn, /const clientReferenceId = makeIdempotencyKey\("web-checkin"\);/);
  assert.match(checkIn, /"\/api\/dms\/visits\/check-in"[\s\S]*clientReferenceId\s*\n/);
  // Mã tạo một lần cho phiên form, không tạo mới trong handler submit.
  const submitPart = checkIn.slice(checkIn.indexOf("addEventListener(\"submit\""));
  assert.doesNotMatch(submitPart, /makeIdempotencyKey/);
  assert.match(fieldForce, /clientReferenceId: row\.clientReferenceId \|\| null/);
});

test("Nhân sự, Chấm công, Viếng thăm, POSM tách sang views-field-force.js; nhãn NPP không gắn cứng kênh GT", () => {
  assert.match(distribution, /if \(pageId === "employees" \|\| pageId === "attendance"\) return renderFieldForcePage\(pageId, content\);/);
  assert.match(commerce, /if \(pageId === "visits" \|\| pageId === "visit-plans" \|\| pageId === "posm"\) return renderFieldForcePage\(pageId, content\);/);
  for (const name of ["renderEmployeesAndKpi", "renderAttendanceAndWorkPlans"]) assert.ok(!distribution.includes(`async function ${name}(`));
  for (const name of ["renderVisitsWorkspace", "renderPosmPage"]) assert.ok(!commerce.includes(`async function ${name}(`));
  assert.doesNotMatch(distribution, /Nhà phân phối \(kênh GT\)|Vùng phủ GT/);
  // Màn Địa bàn, Tuyến dùng state riêng và vùng làm việc trong trang.
  const territories = functionBody(distribution, "renderTerritories");
  assert.match(territories, /getViewState\(/);
  assert.match(territories, /openPageWorkspace\(/);
  const routes = functionBody(distribution, "renderRoutes");
  assert.match(routes, /getViewState\("routes"/);
  assert.match(routes, /openPageWorkspace\(/);
  assert.match(routes, /id: "route-outlets"/);
});

test("Màn Viếng thăm ẩn cột Kênh khi ngành tắt trường Kênh và hiển thị tên nhân sự, điểm bán", async () => {
  const { renderFieldForcePage } = await import("../public/js/views-field-force.js");
  const { state } = await import("../public/js/core.js");
  state.token = "test-token";
  state.permissions = { "*": { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true } };
  state.tab = "actual";
  const originalContext = { status: state.contextStatus, version: state.contextVersion };
  // Schema điểm bán chỉ tải khi ngữ cảnh làm việc sẵn sàng; dùng phiên bản riêng để không trúng cache của test khác.
  state.contextStatus = "ready";
  state.contextVersion = 3_000_001;
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    let data = [];
    if (String(url).includes("/api/dms/master-data/schema")) data = { entityType: "outlet", standardFields: [{ key: "channel", visible: false }, { key: "chainId", visible: false }], customFields: [] };
    else if (String(url).includes("/api/dms/visits")) data = { total: 1, page: 1, pageSize: 50, items: [{ id: "v1", employeeName: "Nguyễn Văn A", outletName: "Tạp hóa B", outletCode: "OUT-1", channel: "GT", status: "InProgress" }] };
    return { ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => JSON.stringify(data) };
  };
  const byId = new Map();
  const htmlLog = [];
  const mk = (tag, id = "") => {
    let html = "";
    const el = {
      tagName: tag.toUpperCase(), id, hidden: false, value: "", dataset: {}, style: {},
      classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
      setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
      addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
      closest() { return null; },
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v || "");
        htmlLog.push(html);
        for (const m of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"/g)) byId.set(`#${m[2]}`, mk(m[1], m[2]));
      }
    };
    if (id) byId.set(`#${id}`, el);
    return el;
  };
  const originalQuerySelector = globalThis.document.querySelector;
  const originalQuerySelectorAll = globalThis.document.querySelectorAll;
  globalThis.document.querySelector = (sel) => byId.get(sel) || null;
  globalThis.document.querySelectorAll = () => [];
  try {
    const content = mk("main", "page-content");
    mk("div", "breadcrumbs");
    mk("div", "modal-root");
    await renderFieldForcePage("visits", content);
    const visitCall = calls.find((u) => u.includes("/api/dms/visits?"));
    assert.ok(visitCall, "Phải gọi danh sách viếng thăm");
    assert.match(visitCall, /page=1/);
    assert.match(visitCall, /pageSize=/);
    const html = htmlLog.join("\n");
    assert.match(html, /Nguyễn Văn A/);
    assert.match(html, /Tạp hóa B \(OUT-1\)/);
    assert.ok(calls.some((u) => u.includes("/api/dms/master-data/schema?entity=outlet")), "Phải đọc cờ hiện/ẩn trường Kênh của điểm bán");
    assert.doesNotMatch(html, />Kênh</);
    assert.doesNotMatch(html, /data-col-toggle="channel"/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document.querySelector = originalQuerySelector;
    globalThis.document.querySelectorAll = originalQuerySelectorAll;
    state.contextStatus = originalContext.status;
    state.contextVersion = originalContext.version;
  }
});
