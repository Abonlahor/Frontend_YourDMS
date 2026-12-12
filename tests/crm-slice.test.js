import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const {
  LEAD_STAGE_LABELS, SYSTEM_LEAD_STAGES, applyCrmListResult, buildLeadStageStepper, leadRowActions, validateContactInput,
  validateInvoiceInput, validateLeadConvertInput, validateLeadInput, validateMessageInput
} = await import("../public/js/views-crm.js");
const crmAdmin = await import("../public/js/views-crm-admin.js");

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const crmSource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-crm.js"), "utf8");
const crmAdminSource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-crm-admin.js"), "utf8");
const uiTableSource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "ui-table.js"), "utf8");

/** Thân hàm `async function <name>(` đến hàm cấp cao nhất kế tiếp. */
function functionBody(source, name) {
  const start = source.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `Không tìm thấy hàm ${name}`);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:export )?(?:async )?function |\n\/\/ \d+\. |\n\/\/ ===== /);
  return next >= 0 ? source.slice(start, start + 1 + next) : source.slice(start);
}

test("Kiểm tra form CRM trả lỗi theo trường", () => {
  const contact = validateContactInput({ name: " ", email: "sai-email", latitude: 10.5, longitude: "" });
  assert.ok(contact.name && contact.email && contact.longitude);
  assert.deepEqual(validateContactInput({ name: "Anh Tâm", email: "tam@vidu.vn", latitude: 10.5, longitude: 106.7 }), {});
  assert.ok(validateContactInput({ name: "A", latitude: 120, longitude: 10 }).latitude);

  const lead = validateLeadInput({ title: "", score: 120, probability: -1 });
  assert.ok(lead.title && lead.score && lead.probability);
  assert.deepEqual(validateLeadInput({ title: "Tạp hóa Mai", score: 50, probability: 0 }), {});

  assert.ok(validateLeadConvertInput({ channel: "GT" }).distributorId);
  assert.ok(validateLeadConvertInput({ channel: "MT" }).chainId);
  assert.deepEqual(validateLeadConvertInput({ channel: "GT", distributorId: "d1" }), {});

  const invoice = validateInvoiceInput({ provider: "", currency: "", buyerName: "", buyerEmail: "x", total: -5 });
  assert.ok(invoice.provider && invoice.currency && invoice.buyerName && invoice.buyerEmail && invoice.total);
  assert.deepEqual(validateInvoiceInput({ provider: "VNPT", currency: "VND", buyerName: "Công ty B", total: "0" }), {});

  const message = validateMessageInput({ channel: "Fax", recipient: "", content: " " });
  assert.ok(message.channel && message.recipient && message.content);
  assert.ok(validateMessageInput({ channel: "Email", recipient: "khong-phai-email", content: "Chào" }).recipient);
  assert.deepEqual(validateMessageInput({ channel: "SMS", recipient: "0901234567", content: "Chào" }), {});
});

test("Tiến trình giai đoạn lead và thao tác dòng theo giai đoạn", () => {
  assert.deepEqual(SYSTEM_LEAD_STAGES, ["PendingConversion", "Converted", "Lost"]);
  assert.equal(LEAD_STAGE_LABELS.PendingConversion, "Chờ duyệt chuyển đổi");
  assert.equal(buildLeadStageStepper({ stage: "New" }).currentKey, "New");
  assert.equal(buildLeadStageStepper({ stage: "Contacted" }).currentKey, "New");
  assert.equal(buildLeadStageStepper({ stage: "Visited" }).currentKey, "Visited");
  assert.equal(buildLeadStageStepper({ stage: "PendingConversion" }).currentKey, "PendingConversion");
  assert.equal(buildLeadStageStepper({ stage: "Converted" }).outcome, "done");
  const lostVisited = buildLeadStageStepper({ stage: "Lost", lastVisitedAt: "2026-12-01T08:00:00Z", lostReason: "Đã có nhà cung cấp" });
  assert.equal(lostVisited.currentKey, "Visited");
  assert.equal(lostVisited.outcome, "rejected");
  assert.match(lostVisited.note, /Đã có nhà cung cấp/);
  assert.equal(buildLeadStageStepper({ stage: "Lost" }).currentKey, "New");

  const ids = (stage) => leadRowActions({ stage }).map((a) => a.id);
  assert.deepEqual(ids("Visited"), ["detail", "visit", "convert", "edit", "lost", "delete"]);
  assert.deepEqual(ids("PendingConversion"), ["detail", "edit", "delete"], "Lead chờ duyệt không gửi duyệt hay viếng thăm lại");
  assert.deepEqual(ids("Converted"), ["detail", "delete"]);
  assert.deepEqual(ids("Lost"), ["detail", "edit", "delete"]);
  // Viếng thăm, chuyển đổi, thất bại cần quyền update và ẩn ở chế độ tập đoàn.
  assert.match(uiTableSource, /const UPDATE_ACTION_IDS = \[[^\]]*"visit", "convert", "lost"\]/);
});

test("Kết quả danh sách CRM nhận dạng phân trang và dạng mảng cũ", () => {
  const view = { rows: [], total: 0 };
  applyCrmListResult(view, { total: 7, items: [{ id: "a" }] });
  assert.equal(view.total, 7);
  assert.equal(view.rows.length, 1);
  applyCrmListResult(view, [{ id: "a" }, { id: "b" }]);
  assert.equal(view.total, 2);
});

test("4 màn CRM tách sang views-crm.js, dùng state riêng, phân trang phía server và form dài trong trang", () => {
  assert.match(crmAdminSource, /if \(pageId === "contacts" \|\| pageId === "leads" \|\| pageId === "invoices" \|\| pageId === "communications"\) return renderCrmPage\(pageId, content\);/);
  for (const name of ["renderContacts", "renderLeads", "renderInvoices", "renderCommunications"]) {
    assert.ok(!crmAdminSource.includes(`async function ${name}(`), `${name} phải chuyển khỏi views-crm-admin.js`);
  }
  assert.equal(typeof crmAdmin.buildApprovalStepper, "function", "Giữ export cũ cho màn Phê duyệt");
  assert.doesNotMatch(crmSource, /state\.(pageData|search|filters|pageNumber|pageSize)\b/);
  const loaders = {
    renderContacts: ["contacts", "loadContacts"],
    renderLeads: ["leads", "loadLeads"],
    renderInvoices: ["invoices", "loadInvoices"],
    renderMessagesTab: ["communication-messages", "loadMessages"],
    renderIntegrationLogsTab: ["communication-logs", "loadIntegrationLogs"]
  };
  for (const [fn, [key, loader]] of Object.entries(loaders)) {
    const body = functionBody(crmSource, fn);
    assert.match(body, new RegExp(`getViewState\\("${key}"`), `${fn} chưa dùng state riêng`);
    assert.match(body, new RegExp(`onPageChange: \\(p\\) => \\{ view\\.pageNumber = p; ${loader}\\(\\); \\}`), `${fn} chưa phân trang phía server`);
    assert.match(body, new RegExp(`showLoadError\\(region, e, ${loader}\\)`), `${fn} chưa có khung lỗi kèm Thử lại`);
  }
  const leads = functionBody(crmSource, "renderLeads");
  assert.match(leads, /openPageWorkspace\(region, \{\s*title: isEdit \? "Cập nhật điểm bán tiềm năng"/);
  assert.match(leads, /openPageWorkspace\(region, \{\s*title: `\$\{t\("Chuyển đổi thành điểm bán"\)\}/);
  assert.match(leads, /\/api\/approvals\/requests\/\$\{encodeURIComponent\(row\.approvalRequestId\)\}/, "Chi tiết lead đọc tiến trình phiếu duyệt");
  assert.match(leads, /hasPermission\("approvals", "view"\)/);
  assert.match(functionBody(crmSource, "renderContacts"), /openPageWorkspace\(region/);
  for (const [resource] of [["contacts"], ["leads"], ["invoices"], ["communications"]]) {
    assert.match(crmSource, new RegExp(`permAttr\\("${resource}", "create"\\)} data-write-action`), `Nút tạo ${resource} phải khai báo quyền`);
  }
  // Nút phát hành hóa đơn giữ trạng thái tắt khi chưa cấu hình nhà cung cấp.
  assert.match(functionBody(crmSource, "renderInvoices"), /actions: \["detail", "issue-disabled"\]/);
  // Không thêm nhãn GT/MT cứng ngoài ô chọn kênh có cờ ẩn/hiện.
  assert.doesNotMatch(crmSource, /NPP \(GT\)|Vùng phủ GT|Nhà phân phối \(kênh GT\)/);
});

test("Màn Điểm bán tiềm năng gọi danh sách phân trang, ẩn Kênh khi ngành tắt trường Kênh và hiện nhãn giai đoạn", async () => {
  const { renderCrmPage } = await import("../public/js/views-crm.js");
  const { state } = await import("../public/js/core.js");
  state.token = "test-token";
  state.permissions = { "*": { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true } };
  const originalContext = { status: state.contextStatus, version: state.contextVersion };
  state.contextStatus = "ready";
  state.contextVersion = 3_000_101;
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    let data = [];
    if (String(url).includes("/api/dms/master-data/schema")) data = { entityType: "outlet", standardFields: [{ key: "channel", visible: false }, { key: "chainId", visible: false }], customFields: [] };
    else if (String(url).includes("/api/crm/leads")) data = { total: 1, page: 1, pageSize: 50, items: [{ id: "l1", title: "Nhà thuốc Bảo Châu", channel: "GT", stage: "PendingConversion", score: 60 }] };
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
    await renderCrmPage("leads", content);
    const leadCall = calls.find((u) => u.includes("/api/crm/leads?"));
    assert.ok(leadCall, "Phải gọi danh sách điểm bán tiềm năng");
    assert.match(leadCall, /page=1/);
    assert.match(leadCall, /pageSize=/);
    const html = htmlLog.join("\n");
    assert.match(html, /Nhà thuốc Bảo Châu/);
    assert.match(html, /Chờ duyệt chuyển đổi/);
    assert.ok(calls.some((u) => u.includes("/api/dms/master-data/schema?entity=outlet")), "Phải đọc cờ hiện/ẩn trường Kênh của điểm bán");
    assert.doesNotMatch(html, />Kênh</);
    assert.doesNotMatch(html, /id="lead-ch"/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document.querySelector = originalQuerySelector;
    globalThis.document.querySelectorAll = originalQuerySelectorAll;
    state.contextStatus = originalContext.status;
    state.contextVersion = originalContext.version;
  }
});
