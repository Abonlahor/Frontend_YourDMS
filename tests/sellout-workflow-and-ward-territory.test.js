import test from "node:test";
import assert from "node:assert/strict";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { state } = await import("../public/js/core.js");
const { PERMISSION_RESOURCES } = await import("../public/js/pages-config.js");
const { renderCommercePage, computeOrderDeliveredByLine } = await import("../public/js/views-commerce.js");
const { renderCrmOrAdminPage } = await import("../public/js/views-crm-admin.js");
const { renderDistributionPage } = await import("../public/js/views-distribution.js");

function createMockContainer() {
  const byId = new Map();
  let lastHtml = "";
  const makeNode = (id = "") => {
    let html = "";
    return {
      id,
      value: "",
      hidden: false,
      disabled: false,
      checked: false,
      style: {},
      children: [],
      dataset: {},
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v || "");
        for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
          if (!byId.has(`#${m[1]}`)) byId.set(`#${m[1]}`, makeNode(m[1]));
        }
      },
      addEventListener() {},
      querySelectorAll() { return []; },
      querySelector(sel) { return byId.get(sel) || null; },
      closest() { return null; }
    };
  };
  const container = {
    get innerHTML() { return lastHtml; },
    set innerHTML(html) {
      lastHtml = String(html || "");
      for (const m of lastHtml.matchAll(/\bid="([^"]+)"/g)) {
        if (!byId.has(`#${m[1]}`)) byId.set(`#${m[1]}`, makeNode(m[1]));
      }
    },
    querySelector(sel) {
      if (!byId.has(sel)) byId.set(sel, makeNode(sel.slice(1)));
      return byId.get(sel);
    },
    addEventListener() {}
  };
  globalThis.document.querySelector = (sel) => {
    if (!byId.has(sel)) byId.set(sel, makeNode(sel.slice(1)));
    return byId.get(sel);
  };
  globalThis.document.querySelectorAll = () => [];
  return container;
}

test("PERMISSION_RESOURCES khai báo đủ 9 quyền từng bước cho quy trình đơn hàng Sell-out", () => {
  // Arrange & Act: lấy danh sách key quyền Sell-out
  const keys = new Set(PERMISSION_RESOURCES.map((x) => x.key));

  // Assert
  for (const expectedKey of [
    "orders.sellout.create_own",
    "orders.sellout.create_subordinate",
    "orders.sellout.submit",
    "orders.sellout.approve",
    "orders.sellout.return",
    "orders.sellout.cancel",
    "orders.sellout.warehouse_issue",
    "orders.sellout.delivery_start",
    "orders.sellout.delivery_confirm"
  ]) {
    assert.equal(keys.has(expectedKey), true, `Thiếu quyền ${expectedKey}`);
  }
});

test("Màn hình Đơn sell-out tải bảng trạng thái có thứ tự và render đúng nút hành động theo từng bước", async () => {
  // Arrange
  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.user = { employeeId: "emp-ss", isCompanyAdmin: true, dmsRole: "Admin", businessChannel: "GT" };
  state.companySettings = { defaultCurrencyCode: "VND" };
  const container = createMockContainer();

  const statuses = [
    { sequenceOrder: 10, code: "Draft", name: "Nháp", isEditableByCreator: true, locksOrderEdit: false },
    { sequenceOrder: 30, code: "PromoApplied", name: "Đã áp dụng CTKM", isEditableByCreator: true, locksOrderEdit: false },
    { sequenceOrder: 40, code: "PendingApproval", name: "Chờ duyệt", isEditableByCreator: true, locksOrderEdit: false },
    { sequenceOrder: 50, code: "Approved", name: "Đã duyệt", isEditableByCreator: false, locksOrderEdit: true },
    { sequenceOrder: 80, code: "PartiallyDelivered", name: "Đã giao một phần", isEditableByCreator: false, locksOrderEdit: true }
  ];
  const orders = [
    { id: "o1", orderNumber: "SO-001", createdByName: "SS Giám sát", outletName: "CH A", createdAt: "2026-12-01T09:00:00Z", orderStatus: "Draft", statusSequence: 10, currency: "VND", total: 100000 },
    { id: "o2", orderNumber: "SO-002", createdByName: "SS Giám sát", outletName: "CH B", createdAt: "2026-12-01T09:05:00Z", orderStatus: "Approved", statusSequence: 50, currency: "VND", total: 200000 },
    { id: "o3", orderNumber: "SO-003", createdByName: "SR Tùng", outletName: "CH C", createdAt: "2026-12-01T09:10:00Z", orderStatus: "PartiallyDelivered", statusSequence: 80, partialDeliveryDeadlineAt: "2026-12-03T09:10:00Z", currency: "VND", total: 300000 }
  ];

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/api/dms/order-statuses")) {
      return { ok: true, status: 200, text: async () => JSON.stringify(statuses) };
    }
    if (u.includes("/api/dms/orders")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ items: orders, total: orders.length }) };
    }
    return { ok: true, status: 200, text: async () => "[]" };
  };

  try {
    // Act
    await renderCommercePage("sellout", container);
    const html = container.querySelector("#order-region").innerHTML;

    // Assert
    assert.match(html, /SO-001/);
    assert.match(html, /10\. Nháp/);
    assert.match(html, /Tính CTKM/);
    assert.match(html, /Xuất kho NPP/);
    assert.match(html, /Giao bù đơn/);
    assert.match(html, /Người tạo &amp; KPI|Người tạo & KPI/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Màn hình Cấu hình công ty hiển thị bảng cấu hình quy trình từng bước Sell-out", async () => {
  // Arrange
  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.companyId = "comp-1";
  state.groupId = "";
  state.user = { isCompanyAdmin: true };
  state.companies = [{ id: "comp-1", name: "Công ty A" }];
  state.enabledModules = ["channel.gt"];
  const container = createMockContainer();

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/api/dms/company-settings")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ sellOutAutoCancelHours: 48, sellOutPartialDeliveryMaxHours: 72, promoEvaluationDateMode: "SubmittedAt", sellOutDraftPromoHoldHours: 12, autoAssignOutletSalesRepByWard: true }) };
    }
    if (u.includes("/api/dms/order-workflow-steps")) {
      return {
        ok: true, status: 200,
        text: async () => JSON.stringify([
          { sequenceOrder: 50, stepCode: "approve", stepName: "Duyệt đơn Sell-out tại NPP", fromStatusCode: "PendingApproval", toStatusCode: "Approved", permissionResource: "orders.sellout.approve", permissionAction: "approve", scopeMode: "DistributorScope", disallowSelfApprove: true, allowReturn: true, allowCancel: true, isEnabled: true }
        ])
      };
    }
    return { ok: true, status: 200, text: async () => "[]" };
  };

  try {
    // Act
    await renderCrmOrAdminPage("company-settings", container);
    const settingsHtml = container.querySelector("#set-region").innerHTML;
    const wfHtml = container.querySelector("#sellout-wf-region").innerHTML;

    // Assert
    assert.match(settingsHtml, /sellOutPartialDeliveryMaxHours/);
    assert.match(settingsHtml, /promoEvaluationDateMode/);
    assert.match(settingsHtml, /sellOutDraftPromoHoldHours/);
    assert.match(settingsHtml, /autoAssignOutletSalesRepByWard/);
    assert.match(wfHtml, /orders\.sellout\.approve/);
    assert.match(wfHtml, /PendingApproval/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Màn hình Địa bàn hỗ trợ tab Phân công phường (NV) tải dữ liệu từ API ward-assignments", async () => {
  // Arrange
  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.territoryTab = "ward-assignments";
  const container = createMockContainer();

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/api/dms/ward-assignments")) {
      return {
        ok: true, status: 200,
        text: async () => JSON.stringify([
          { id: "wa-1", distributorName: "NPP Thành Đạt", employeeName: "SR Minh", provinceName: "TP.HCM", wardName: "Phường Bến Nghé", wardCode: "26734", salesAreaName: "Cụm Q1", isActive: true }
        ])
      };
    }
    return { ok: true, status: 200, text: async () => "[]" };
  };

  try {
    // Act
    await renderDistributionPage("territories", container);
    const tableHtml = container.querySelector("#terr-region").innerHTML;

    // Assert
    assert.match(container.innerHTML, /Phân công phường cho nhân viên/);
    assert.match(tableHtml, /Phường Bến Nghé/);
    assert.match(tableHtml, /SR Minh/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("computeOrderDeliveredByLine cộng dồn đúng số lượng đã giao để modal Giao bù hiển thị phần còn lại chính xác", () => {
  // Arrange
  const order = {
    lines: [{ id: "line-1", quantity: 3 }],
    deliveries: [
      { lines: [{ orderLineId: "line-1", deliveredQuantity: 2 }] }
    ]
  };

  // Act
  const map = computeOrderDeliveredByLine(order);
  const remaining = 3 - (map.get("line-1") || 0);

  // Assert
  assert.equal(map.get("line-1"), 2);
  assert.equal(remaining, 1);
});
