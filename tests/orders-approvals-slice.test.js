import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";
import { createMockContainer } from "./helpers/mock-container.js";

installBrowserShim();

const { state } = await import("../public/js/core.js");
const { auditTimelineHtml, createActionGuard, workflowStepperHtml } = await import("../public/js/ui-table.js");
const {
  buildOrderStepper, buildOrderTimelineEvents, orderLockReason, validateOrderInput
} = await import("../public/js/views-commerce.js");
const { buildApprovalStepper, buildApprovalTimelineEvents, renderCrmOrAdminPage } = await import("../public/js/views-crm-admin.js");

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const commerce = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");
const crmAdmin = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-crm-admin.js"), "utf8");
const core = fs.readFileSync(path.join(PUBLIC_DIR, "js", "core.js"), "utf8");

/** Thân hàm `async function <name>(` đến hàm cấp cao nhất kế tiếp. */
function functionBody(source, name) {
  const start = source.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `Không tìm thấy hàm ${name}`);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:export )?(?:async )?function |\n\/\/ \d+\. /);
  return next >= 0 ? source.slice(start, start + 1 + next) : source.slice(start);
}

const SELLOUT_STATUSES = [
  { sequenceOrder: 10, code: "Draft", name: "Nháp" },
  { sequenceOrder: 15, code: "Returned", name: "Trả lại đơn" },
  { sequenceOrder: 30, code: "PromoApplied", name: "Đã áp dụng CTKM" },
  { sequenceOrder: 35, code: "CreditCheck", name: "Kiểm tra công nợ" },
  { sequenceOrder: 40, code: "PendingApproval", name: "Chờ duyệt" },
  { sequenceOrder: 50, code: "Approved", name: "Đã duyệt", locksOrderEdit: true },
  { sequenceOrder: 80, code: "PartiallyDelivered", name: "Đã giao một phần", locksOrderEdit: true },
  { sequenceOrder: 90, code: "Completed", name: "Hoàn thành", isFinal: true, locksOrderEdit: true },
  { sequenceOrder: 99, code: "Cancelled", name: "Đã hủy", isCancelled: true, locksOrderEdit: true }
];

test("workflowStepperHtml đánh dấu bước đã xong, đang xử lý, chưa tới và bỏ qua danh sách rỗng", () => {
  const steps = [{ key: "a", label: "Nháp" }, { key: "b", label: "Chờ duyệt" }, { key: "c", label: "Hoàn thành" }];
  const html = workflowStepperHtml(steps, "b", { note: "Ghi chú <b>" });
  assert.match(html, /workflow-step is-done"[^>]*data-step-key="a"/);
  assert.match(html, /workflow-step is-current" aria-current="step" data-step-key="b"/);
  assert.match(html, /workflow-step is-todo"[^>]*data-step-key="c"/);
  assert.match(html, /Ghi chú &lt;b&gt;/, "Ghi chú phải được escape");
  assert.equal(workflowStepperHtml([], "a"), "");
  const done = workflowStepperHtml(steps, "c", { outcome: "done" });
  assert.equal((done.match(/is-done/g) || []).length, 3);
  assert.doesNotMatch(done, /aria-current/);
  assert.match(workflowStepperHtml(steps, "b", { outcome: "returned" }), /is-returned" aria-current="step" data-step-key="b"/);
});

test("auditTimelineHtml sắp xếp sự kiện cũ trước, bỏ sự kiện thiếu thời điểm và escape nội dung", () => {
  const html = auditTimelineHtml([
    { at: "2026-12-02T08:00:00Z", title: "Duyệt đơn", detail: "<script>x</script>" },
    { at: "", title: "Không có thời điểm" },
    { at: "2026-12-01T08:00:00Z", title: "Tạo đơn nháp", actor: "SR An" },
    { at: "không phải ngày", title: "Sai ngày" }
  ]);
  assert.ok(html.indexOf("Tạo đơn nháp") < html.indexOf("Duyệt đơn"));
  assert.doesNotMatch(html, /Không có thời điểm|Sai ngày/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(auditTimelineHtml([]), /Chưa có sự kiện nào/);
});

test("createActionGuard bỏ qua lượt bấm trùng khi lượt trước chưa xong và khóa nút trong lúc chạy", async () => {
  const guard = createActionGuard();
  const button = { disabled: false, setAttribute() {}, removeAttribute() {} };
  let calls = 0;
  let release;
  const first = guard.run("submit:o1", () => { calls += 1; return new Promise((resolve) => { release = resolve; }); }, button);
  assert.equal(button.disabled, true);
  assert.equal(guard.isRunning("submit:o1"), true);
  const second = await guard.run("submit:o1", async () => { calls += 1; }, button);
  assert.equal(second, undefined);
  await guard.run("submit:o2", async () => { calls += 1; });
  release("ok");
  assert.equal(await first, "ok");
  assert.equal(calls, 2, "Khóa trùng chỉ chạy một lần; khóa khác vẫn chạy");
  assert.equal(button.disabled, false);
  assert.equal(guard.isRunning("submit:o1"), false);
});

test("buildOrderStepper lấy bước sell-out từ cấu hình công ty, bỏ nhánh phụ và xử lý Trả lại, Hủy, Hoàn thành", () => {
  const pending = buildOrderStepper({ orderType: "SellOut", orderStatus: "PendingApproval" }, SELLOUT_STATUSES);
  assert.deepEqual(pending.steps.map((s) => s.key), ["Draft", "PromoApplied", "CreditCheck", "PendingApproval", "Approved", "Completed"],
    "Trạng thái tùy chỉnh của công ty (CreditCheck) phải hiện; Trả lại, Hủy, Giao một phần không nằm trên đường chính");
  assert.equal(pending.currentKey, "PendingApproval");
  assert.equal(pending.outcome, "");

  const returned = buildOrderStepper({ orderType: "SellOut", orderStatus: "Returned", returnedFromStatus: "Approved", rejectionReason: "Sai SKU" }, SELLOUT_STATUSES);
  assert.equal(returned.currentKey, "Approved");
  assert.equal(returned.outcome, "returned");
  assert.match(returned.note, /Sai SKU/);

  const partial = buildOrderStepper({ orderType: "SellOut", orderStatus: "PartiallyDelivered" }, SELLOUT_STATUSES);
  assert.ok(partial.steps.some((s) => s.key === "PartiallyDelivered"), "Đơn đang giao một phần thì hiện bước này");

  assert.equal(buildOrderStepper({ orderType: "SellOut", orderStatus: "Completed" }, SELLOUT_STATUSES).outcome, "done");
  const cancelled = buildOrderStepper({ orderType: "SellOut", orderStatus: "Cancelled", cancelReason: "Khách hủy" }, SELLOUT_STATUSES);
  assert.equal(cancelled.outcome, "cancelled");
  assert.match(cancelled.note, /Khách hủy/);

  const sellInRejected = buildOrderStepper({ orderType: "SellIn", orderStatus: "Sent", reviewStatus: "Rejected", rejectionReason: "Thiếu hàng" });
  assert.equal(sellInRejected.outcome, "rejected");
  assert.equal(sellInRejected.currentKey, "Sent");
});

test("buildOrderTimelineEvents dựng sự kiện từ mốc thời gian của đơn và các đợt giao, bỏ mốc trống", () => {
  const events = buildOrderTimelineEvents({
    orderType: "SellOut",
    createdAt: "2026-12-01T08:00:00Z", createdByName: "SR An",
    promoCalculatedAt: "2026-12-01T08:05:00Z",
    submittedAt: "2026-12-01T09:00:00Z",
    approvedAt: "2026-12-01T10:00:00Z",
    returnedAt: null,
    deliveries: [{ deliveredAt: "2026-12-02T08:00:00Z", note: "Đợt 1" }, { deliveredAt: "2026-12-03T08:00:00Z" }],
    completedAt: "2026-12-03T08:00:00Z"
  });
  const titles = events.map((e) => e.title);
  assert.deepEqual(titles, ["Tạo đơn nháp", "Tính CTKM", "Gửi duyệt", "Duyệt đơn", "Giao hàng đợt 1", "Giao hàng đợt 2", "Hoàn thành"]);
  assert.equal(events[0].actor, "SR An");
});

test("orderLockReason nêu lý do khóa chỉnh sửa theo trạng thái", () => {
  assert.equal(orderLockReason({ orderType: "SellOut", orderStatus: "Draft" }, SELLOUT_STATUSES), "");
  assert.match(orderLockReason({ orderType: "SellOut", orderStatus: "Approved" }, SELLOUT_STATUSES), /Đã duyệt.*khóa chỉnh sửa/);
  assert.match(orderLockReason({ orderType: "SellOut", orderStatus: "Completed" }, SELLOUT_STATUSES), /đã kết thúc/);
  assert.match(orderLockReason({ orderType: "SellIn", orderStatus: "Sent" }), /Chỉ đơn ở trạng thái Nháp/);
});

test("validateOrderInput báo lỗi tại field cho NPP, điểm bán, tiền tệ, chiết khấu và dòng sản phẩm", () => {
  const errors = validateOrderInput({ distributorId: "", currency: "", outletId: "", discount: -1, tax: 0, lines: [{ productId: "p1", quantity: 0 }] });
  assert.deepEqual(Object.keys(errors).sort(), ["currency", "discount", "distributorId", "lines", "outletId"]);
  assert.deepEqual(validateOrderInput({ distributorId: "d", currency: "VND", discount: 0, tax: 0, lines: [{ productId: "p1", quantity: 1 }] }, { isSellOut: false }), {});
  assert.ok(validateOrderInput({ distributorId: "d", currency: "VND", outletId: "o", discount: 0, tax: 0, lines: [{ productId: "p1", quantity: 1 }, { productId: "p1", quantity: 2 }] }).lines);
  assert.ok(validateOrderInput({ distributorId: "d", currency: "VND", outletId: "o", discount: 0, tax: 0, lines: [] }).lines);
});

test("buildApprovalStepper và timeline phiếu duyệt nhiều cấp", () => {
  const pending = buildApprovalStepper({ status: "Pending", currentStep: 2, totalSteps: 3 });
  assert.deepEqual(pending.steps.map((s) => s.label), ["Cấp 1", "Cấp 2", "Cấp 3"]);
  assert.equal(pending.currentKey, "step-2");
  const rejected = buildApprovalStepper({ status: "Rejected", currentStep: 2, totalSteps: 3, actions: [{ stepOrder: 1, decision: "Approved" }, { stepOrder: 2, decision: "Rejected", comment: "Vượt ngân sách" }] });
  assert.equal(rejected.outcome, "rejected");
  assert.match(rejected.note, /cấp 2: Vượt ngân sách/);
  assert.equal(buildApprovalStepper({ status: "Approved", currentStep: 3, totalSteps: 3 }).outcome, "done");
  const events = buildApprovalTimelineEvents({ createdAt: "2026-12-01T08:00:00Z", requester: "asm", actions: [{ stepOrder: 1, decision: "Approved", actor: "rsm", createdAt: "2026-12-01T09:00:00Z" }] });
  assert.deepEqual(events.map((e) => e.title), ["Gửi yêu cầu duyệt", "Cấp 1: Duyệt"]);
});

test("Màn Đơn hàng và Phê duyệt dùng state riêng, form đơn là vùng làm việc trong trang, quyết định gửi expectedStep", () => {
  const orders = functionBody(commerce, "renderOrdersPage");
  assert.doesNotMatch(orders, /state\.(pageData|pageNumber|pageSize|search|sortBy|sortDir|status|total|totalCount)\b/, "Màn Đơn hàng không dùng state danh sách chung");
  assert.match(orders, /getViewState\(`orders-\$\{orderType\}`/);
  assert.match(orders, /openPageWorkspace\(region,/);
  assert.doesNotMatch(orders, /showModal\([^)]*`<form id="order-form"/, "Form tạo/sửa đơn không còn là popup");
  assert.match(orders, /const idempotencyKey = isEdit \? "" : makeIdempotencyKey\("ord"\);/, "Khóa chống trùng tạo một lần cho cả phiên form");
  assert.match(orders, /showLoadError\(region, e, load\)/);
  assert.match(orders, /workflowStepperHtml\(/);
  assert.match(orders, /auditTimelineHtml\(/);
  for (const formId of ["ret-ord-form", "can-ord-form", "iss-form", "rev-form", "dlv-form", "apply-promo-form"]) {
    const idx = orders.indexOf(`<form id="${formId}"`);
    assert.ok(idx >= 0, `Thiếu form ${formId}`);
    const formHtml = orders.slice(idx, orders.indexOf("</form>", idx));
    assert.match(formHtml, /type="submit" data-write-action/, `Nút gửi của ${formId} phải khai báo data-write-action`);
  }

  const approvals = functionBody(crmAdmin, "renderApprovals");
  assert.doesNotMatch(approvals, /state\.(pageData|pageNumber|search|status|filters)\b/, "Màn Phê duyệt không dùng state danh sách chung");
  assert.match(approvals, /getViewState\("approval-requests"/);
  assert.match(approvals, /expectedStep: Number\(row\.currentStep\) \|\| 1/);
  assert.match(approvals, /permAttr\("approvals", "create"\)/);
  assert.match(approvals, /hasPermission\("approvals", "approve"\)/);
  assert.doesNotMatch(core, /selectedOrderType:/, "selectedOrderType toàn cục đã bỏ");
});

function approvalUser(canApprove) {
  return {
    isCompanyAdmin: false,
    permissions: {
      approvals: { canSee: true, canView: true, canCreate: true, canUpdate: false, canDelete: false, canRestore: false, canApprove: canApprove, canExport: false }
    }
  };
}

async function renderApprovalsWith(user, capturedUrls) {
  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.companyId = "comp-1";
  state.groupId = "";
  state.tab = "requests";
  state.user = user;
  state.permissions = user.permissions;
  const container = createMockContainer();
  globalThis.fetch = async (url) => {
    const u = String(url);
    capturedUrls.push(u);
    if (u.includes("/api/approvals/requests")) {
      return {
        ok: true, status: 200,
        text: async () => JSON.stringify({ total: 120, page: 1, pageSize: 50, items: [{ id: "r1", title: "Chi phí trưng bày", documentType: "General", requester: "asm", currentStep: 1, totalSteps: 2, status: "Pending", createdAt: "2026-12-01T08:00:00Z" }] })
      };
    }
    return { ok: true, status: 200, text: async () => "[]" };
  };
  try {
    await renderCrmOrAdminPage("approvals", container);
    return container.querySelector("#apr-region");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("Danh sách phê duyệt phân trang phía server và chỉ hiện Quyết định khi có quyền approvals:approve", async () => {
  const urls = [];
  const region = await renderApprovalsWith(approvalUser(false), urls);
  const listUrl = urls.find((u) => u.includes("/api/approvals/requests"));
  assert.match(listUrl, /page=1/);
  assert.match(listUrl, /pageSize=50/);
  assert.match(region.innerHTML, /Chi phí trưng bày/);
  assert.doesNotMatch(region.innerHTML, /Quyết định/, "Thiếu quyền duyệt thì không có nút Quyết định");

  const urls2 = [];
  const regionApprover = await renderApprovalsWith(approvalUser(true), urls2);
  const cb = regionApprover.querySelectorAll("[data-row-select]")[0];
  cb.checked = true;
  await cb.trigger("change");
  assert.match(regionApprover.querySelector("[data-action-bar]").innerHTML, /Quyết định/);
});
