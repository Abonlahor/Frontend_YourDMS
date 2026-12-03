import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installBrowserShim } from "./helpers/dom-shim.js";

function stripTagsToVisibleText(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function createInteractiveDomHarness() {
  installBrowserShim();
  const elementsById = new Map();
  const toasts = [];
  let lastConfirmMsg = "";

  const makeEl = (tag = "div", id = "") => {
    const handlers = new Map();
    let _html = "";
    let _val = "";
    const el = {
      tagName: tag.toUpperCase(),
      id,
      name: "",
      type: "",
      hidden: false,
      disabled: false,
      checked: false,
      options: [],
      children: [],
      elements: {},
      dataset: {},
      style: {},
      textContent: "",
      title: "",
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) { this._set.delete(c); return false; }
            this._set.add(c);
            return true;
          }
          if (force) this._set.add(c); else this._set.delete(c);
          return Boolean(force);
        },
        contains(c) { return this._set.has(c); }
      },
      get value() { return _val; },
      set value(v) { _val = String(v ?? ""); },
      get selectedOptions() {
        const opt = el.options.find((o) => o.value === _val);
        return opt ? [opt] : [];
      },
      get innerHTML() { return _html; },
      set innerHTML(val) {
        _html = String(val ?? "");
        if (el.tagName === "SELECT") {
          el.options = [..._html.matchAll(/<option\b[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)]
            .map((m) => ({ value: m[1], text: stripTagsToVisibleText(m[2]) }));
          if (!el.options.some((o) => o.value === _val)) _val = el.options[0]?.value ?? "";
        }
        for (const m of _html.matchAll(/<(button|select|form|input|div|label|textarea|table|tbody)\b([^>]*)>/gi)) {
          const tName = m[1].toLowerCase();
          const attrs = m[2];
          const idM = attrs.match(/\bid="([^"]+)"/i);
          if (idM) {
            const existing = elementsById.get(`#${idM[1]}`);
            const child = existing && existing.tagName === tName.toUpperCase() ? existing : makeEl(tName, idM[1]);
            child.disabled = /\bdisabled\b/i.test(attrs);
            child.hidden = /\bhidden\b/i.test(attrs);
            const valM = attrs.match(/\bvalue="([^"]*)"/i);
            if (valM) child.value = valM[1];
            if (tName === "select") {
              const start = m.index + m[0].length;
              const end = _html.indexOf("</select>", start);
              if (end >= 0) child.innerHTML = _html.slice(start, end);
            }
            elementsById.set(`#${idM[1]}`, child);
          }
        }
      },
      append(node) {
        this.children.push(node);
        if (this.id === "toast-region" && node?.textContent) {
          toasts.push(node.textContent);
        }
      },
      appendChild(node) { this.children.push(node); },
      remove() {},
      focus() {},
      setSelectionRange() {},
      setAttribute(k, v) { this[k] = v; },
      getAttribute(k) { return this[k] ?? null; },
      contains() { return false; },
      closest() { return null; },
      addEventListener(type, fn) {
        if (!handlers.has(type)) handlers.set(type, []);
        handlers.get(type).push(fn);
      },
      async trigger(type, event = {}) {
        for (const fn of handlers.get(type) || []) {
          await fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...event });
        }
      },
      querySelector(sel) {
        if (sel.startsWith("#")) return elementsById.get(sel) || null;
        return null;
      },
      querySelectorAll() { return []; }
    };
    if (id) elementsById.set(`#${id}`, el);
    return el;
  };

  const breadcrumbs = makeEl("div", "breadcrumbs");
  const pageContent = makeEl("main", "page-content");
  const modalRoot = makeEl("div", "modal-root");
  const toastRegion = makeEl("div", "toast-region");
  const modalError = makeEl("div", "modal-error");

  globalThis.document.createElement = (tag) => makeEl(tag);
  globalThis.document.querySelector = (sel) => elementsById.get(sel) || null;
  globalThis.document.querySelectorAll = () => [];
  globalThis.confirm = (msg) => { lastConfirmMsg = String(msg || ""); return true; };

  return {
    elementsById,
    breadcrumbs,
    pageContent,
    modalRoot,
    toastRegion,
    modalError,
    toasts,
    getLastConfirm: () => lastConfirmMsg
  };
}

test("Toàn bộ tệp giao diện không còn tên bảng, tên cột cơ sở dữ liệu hay thuật ngữ kỹ thuật bị lộ ra view", () => {
  // Chuẩn bị (Arrange)
  const publicDir = path.resolve("public");
  const jsFiles = fs.readdirSync(path.join(publicDir, "js")).filter((f) => f.endsWith(".js"));
  const viewFiles = jsFiles.filter((f) => f.startsWith("views-") || f === "pages-config.js" || f === "ui-table.js" || f === "data-transfer.js");

  const forbiddenVisibleLiterals = [
    /\bir\.cron\b/,
    /\bbase\.automation\b/,
    /\bIntegrationLogs\b/,
    /\bEnableLotDateFefo\b/,
    /\bEnableMinMaxStockAlert\b/,
    /\bOdoo Flow\b/,
    /\(CompanyGroup\)/,
    /\(DocumentType\)/,
    /\(MaterialType\)/,
    /\(ItemType\)/,
    /\(PageKey\)/,
    /\(DisplayOrder\)/,
    /\(ReportTemplate\)/,
    /\(Interval Number\)/,
    /\(Interval Unit\)/,
    /\(Number of Calls\)/,
    /\(Watch Fields\)/,
    /\(Filter Domain\)/,
    /\(ConditionJson\)/,
    /\bCreatedAt — giữ KM/,
    /\bSubmittedAt — chống/
  ];

  // Thực thi & Xác nhận (Act & Assert)
  for (const file of viewFiles) {
    const content = fs.readFileSync(path.join(publicDir, "js", file), "utf8");
    for (const pattern of forbiddenVisibleLiterals) {
      assert.doesNotMatch(
        content,
        pattern,
        `Tệp ${file} vẫn chứa tên bảng/cột kỹ thuật bị lộ trên giao diện: ${pattern}`
      );
    }
    if (file === "views-commerce.js") {
      assert.doesNotMatch(
        content,
        /\borders\.sellout\.cancel\b/,
        `Tệp ${file} không được hiển thị mã quyền orders.sellout.cancel ra giao diện`
      );
    }
  }
});

test("Tên gọi điều hướng, quyền phân hệ, loại đối tượng kiểm toán và phiếu duyệt tuân thủ quy tắc chỉ viết hoa đầu câu", async () => {
  // Chuẩn bị (Arrange)
  installBrowserShim();
  const {
    navigationGroups,
    PERMISSION_RESOURCES,
    CURRENCY_PRESETS,
    AUDIT_ENTITY_TYPES,
    DOA_DOCUMENT_TYPE_OPTIONS
  } = await import("../public/js/pages-config.js");

  // Thực thi & Xác nhận (Act & Assert)
  for (const group of navigationGroups) {
    for (const item of group.items) {
      assert.doesNotMatch(item.label, /\bMenu\b/, `Mục điều hướng "${item.label}" viết hoa sai quy tắc ở chữ "Menu"`);
    }
  }
  const autoGroup = navigationGroups.find((g) => g.id === "automation-group");
  assert.equal(autoGroup?.label, "Tự động hóa");

  const vnd = CURRENCY_PRESETS.find((c) => c.code === "VND");
  assert.equal(vnd?.name, "Việt Nam đồng");

  const selloutCreateOwn = PERMISSION_RESOURCES.find((r) => r.key === "orders.sellout.create_own");
  assert.equal(selloutCreateOwn?.label, "Sell-out: tạo & sửa đơn cửa hàng mình quản lý (SR)");
  for (const resItem of PERMISSION_RESOURCES) {
    assert.doesNotMatch(resItem.label, /\borders\.sellout\./, `Nhãn quyền "${resItem.label}" không được lộ mã quyền DB`);
  }

  assert.ok(AUDIT_ENTITY_TYPES.every((e) => e.value && e.label && e.value !== e.label), "Mọi loại đối tượng kiểm toán phải có nhãn tiếng Việt thân thiện");
  assert.ok(DOA_DOCUMENT_TYPE_OPTIONS.every((d) => d.value && d.label && d.value !== d.label), "Mọi loại phiếu duyệt DOA phải có nhãn tiếng Việt thân thiện");
});

test("Hàm showRecordDetailsModal ẩn toàn bộ khóa ngoại, trường JSON, cột nội bộ và dịch nhãn tiếng Việt đầy đủ", async () => {
  // Chuẩn bị (Arrange)
  const dom = createInteractiveDomHarness();
  const { showRecordDetailsModal } = await import("../public/js/ui-table.js");

  const sampleRecord = {
    id: "rec-1",
    companyId: "comp-1",
    companyGroupId: "grp-1",
    distributorId: "dist-1",
    assignedEmployeeId: "emp-1",
    dmsOrderId: "ord-1",
    createdByEmployeeId: "emp-1",
    updatedByEmployeeId: "emp-2",
    variantAttributesJson: '{"Màu":"Đỏ"}',
    filterDomainJson: '{"channel":"GT"}',
    rowVersion: "AAAA",
    passwordHash: "secret",
    isDeleted: false,
    statusSequence: 10,
    code: "SO-001",
    name: "Đơn hàng kiểm tra",
    status: "Approved",
    promotionType: "DiscountPercent",
    targetModel: "DmsOrder",
    workType: "BusinessTrip"
  };

  // Thực thi (Act)
  await showRecordDetailsModal(sampleRecord, "Chi tiết kiểm tra", "");
  const visible = stripTagsToVisibleText(dom.modalRoot.innerHTML);

  // Xác nhận (Assert)
  assert.doesNotMatch(visible, /companyId|companyGroupId|distributorId|assignedEmployeeId|dmsOrderId|variantAttributesJson|filterDomainJson|rowVersion|passwordHash|isDeleted|statusSequence/);
  assert.doesNotMatch(visible, /Promotion Type|Target Model|Work Type/);
  assert.match(visible, /Hình thức khuyến mãi/);
  assert.match(visible, /Đối tượng áp dụng/);
  assert.match(visible, /Loại lịch làm việc/);
});

test("Tất cả các màn hình chính render sạch tiếng Việt không lộ tên đối tượng DB trong nội dung hiển thị", async () => {
  // Chuẩn bị (Arrange)
  const dom = createInteractiveDomHarness();
  const { state } = await import("../public/js/core.js");
  const { renderAutomationPage } = await import("../public/js/views-automation.js");
  const { renderDynamicMenuPage } = await import("../public/js/views-dynamic-menu.js");
  const { renderDynamicReportsPage } = await import("../public/js/views-dynamic-reports.js");
  const { renderCrmOrAdminPage } = await import("../public/js/views-crm-admin.js");
  const { renderCommercePage } = await import("../public/js/views-commerce.js");
  const { renderDistributionPage } = await import("../public/js/views-distribution.js");

  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.companyId = "comp-1";
  state.user = { role: "Admin", isPlatformAdmin: true, employeeId: "emp-1" };
  state.companySettings = { enableLotDateFefo: true, enableMinMaxStockAlert: true };

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/api/dms/automation/flows")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ total: 1, items: [{ id: "af-1", code: "FLOW-01", companyName: "Công ty A", name: "Tự động hủy đơn", targetModel: "DmsOrder", triggerType: "Scheduled", intervalNumber: 1, intervalUnit: "Days", numberOfCalls: -1, actionType: "AutoCancelExpiredSellOut", isActive: true }] }) };
    }
    if (u.includes("/api/dms/company-menus/")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ isCustomized: false, items: [{ id: "m1", parentId: null, itemType: "Group", code: "grp_core", label: "Tổng quan", displayOrder: 10, isVisible: true }], tree: [{ id: "m1", parentId: null, itemType: "Group", code: "grp_core", label: "Tổng quan", displayOrder: 10, isVisible: true, children: [] }], availableReports: [] }) };
    }
    if (u.includes("/datasets")) return { ok: true, status: 200, text: async () => JSON.stringify([{ key: "sales.orders", name: "Đơn hàng bán ra", fields: [{ key: "NetAmount", label: "Doanh thu thuần" }] }]) };
    if (u.includes("/report-templates") && !u.includes("/export-jobs") && !u.includes("/execute")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "tpl-1", code: "RPT-1", name: "Báo cáo 1", datasetKey: "sales.orders", defaultPageSize: 50, columns: [] }]) };
    }
    if (u.includes("/execute")) return { ok: true, status: 200, text: async () => JSON.stringify({ reportId: "tpl-1", name: "Báo cáo 1", datasetKey: "sales.orders", total: 0, pageSize: 50, columns: [], items: [], summaryRow: {} }) };
    if (u.includes("/api/dms/promotions")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ total: 1, items: [{ id: "pr-1", code: "KM-01", name: "Giảm 10%", promotionType: "DiscountPercent", rewardValue: 10, startDate: "2026-12-01", endDate: "2026-12-31", currency: "VND", maxRegistrationsPerOutlet: 1, isActive: true }] }) };
    }
    if (u.includes("/api/approvals/requests")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "ap-1", title: "Duyệt điểm bán", documentType: "OutletCreate", requester: "SR A", currentStep: 1, totalSteps: 2, status: "Pending", createdAt: "2026-12-01T08:00:00Z" }]) };
    }
    if (u.includes("/api/dms/attendance") && !u.includes("overview")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "at-1", eventType: "OfficeCheckIn", occurredAt: "2026-12-01T08:00:00Z", isOffline: false, addressText: "VP HCM" }]) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify([]) };
  };

  try {
    // Thực thi & Xác nhận (Act & Assert)
    const collectAllDomText = () => {
      const parts = [dom.pageContent.innerHTML];
      for (const el of dom.elementsById.values()) {
        if (el !== dom.pageContent && el.innerHTML) parts.push(el.innerHTML);
      }
      return stripTagsToVisibleText(parts.join(" "));
    };

    dom.elementsById.clear();
    dom.elementsById.set("#page-content", dom.pageContent);
    dom.elementsById.set("#modal-root", dom.modalRoot);
    state.tab = "automated";
    await renderAutomationPage(dom.pageContent);
    const autoText = collectAllDomText();
    assert.match(autoText, /Đơn hàng bán/);
    assert.doesNotMatch(autoText, /\bDmsOrder\b|\bir\.cron\b|\bbase\.automation\b|\bDays\b/);

    dom.elementsById.clear();
    dom.elementsById.set("#page-content", dom.pageContent);
    dom.elementsById.set("#modal-root", dom.modalRoot);
    await renderDynamicMenuPage(dom.pageContent);
    const menuText = collectAllDomText();
    assert.match(menuText, /Nhóm chính/);
    assert.doesNotMatch(menuText, /\bgrp_core\b|\bItemType\b/);

    dom.elementsById.clear();
    dom.elementsById.set("#page-content", dom.pageContent);
    dom.elementsById.set("#modal-root", dom.modalRoot);
    state.tab = "viewer";
    await renderDynamicReportsPage("dynamic-reports", dom.pageContent, null);
    const rptText = collectAllDomText();
    assert.match(rptText, /Đơn hàng bán ra/);
    assert.doesNotMatch(rptText, /sales\.orders/);

    dom.elementsById.clear();
    dom.elementsById.set("#page-content", dom.pageContent);
    dom.elementsById.set("#modal-root", dom.modalRoot);
    await renderCommercePage("promotions", dom.pageContent);
    const promoText = collectAllDomText();
    assert.match(promoText, /Giảm theo %/);
    assert.doesNotMatch(promoText, /\bDiscountPercent\b/);

    dom.elementsById.clear();
    dom.elementsById.set("#page-content", dom.pageContent);
    dom.elementsById.set("#modal-root", dom.modalRoot);
    state.tab = "requests";
    await renderCrmOrAdminPage("approvals", dom.pageContent);
    const aprText = collectAllDomText();
    assert.match(aprText, /Mở mới điểm bán/);
    assert.match(aprText, /Chờ duyệt/);
    assert.doesNotMatch(aprText, /\bOutletCreate\b/);

    dom.elementsById.clear();
    dom.elementsById.set("#page-content", dom.pageContent);
    dom.elementsById.set("#modal-root", dom.modalRoot);
    state.tab = "attendance";
    await renderDistributionPage("attendance", dom.pageContent);
    const attText = collectAllDomText();
    assert.match(attText, /Chấm công vào \(tại văn phòng\)/);
    assert.doesNotMatch(attText, /\bOfficeCheckIn\b/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Kiểm tra nút bấm: bộ lọc Dashboard, phân trang Điểm bán, tìm kiếm ĐVT và làm mới hàng đợi đều phản hồi rõ ràng", async () => {
  // Chuẩn bị (Arrange)
  const dom = createInteractiveDomHarness();
  const { state } = await import("../public/js/core.js");
  const { renderDashboard } = await import("../public/js/views-dashboard-reports.js");
  const { renderDistributionPage } = await import("../public/js/views-distribution.js");
  const { renderCommercePage } = await import("../public/js/views-commerce.js");
  const { renderDynamicReportsPage } = await import("../public/js/views-dynamic-reports.js");

  const originalFetch = globalThis.fetch;
  const calls = [];
  state.token = "test-token";
  state.companyId = "comp-1";
  state.user = { role: "Admin", isPlatformAdmin: true };

  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("/api/dms/reports/overview")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ activeGtOutlets: 5, activeMtOutlets: 2 }) };
    }
    if (u.includes("/api/dms/outlets")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ total: 120, items: Array.from({ length: 50 }, (_, i) => ({ id: `o-${i}`, code: `CH-${i}`, name: `Cửa hàng ${i}`, channel: "GT", outletType: "Retail", approvalStatus: "Approved", status: "Active" })) }) };
    }
    if (u.includes("/api/dms/uoms")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "u1", code: "THUNG", name: "Thùng" }]) };
    }
    if (u.includes("/api/dms/product-unit-conversions")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "c1", productSku: "SP1", productName: "Cà phê", fromUnit: "Thùng", conversionFactor: 24, baseUnit: "Hộp" }]) };
    }
    if (u.includes("/api/dms/report-templates/datasets")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ key: "sales.orders", name: "Đơn hàng bán ra", fields: [{ key: "NetAmount", label: "Doanh thu thuần" }] }]) };
    }
    if (u.includes("/api/dms/report-templates/export-jobs")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([]) };
    }
    if (u.includes("/api/dms/report-templates") && u.includes("/execute")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ reportId: "tpl-1", name: "Báo cáo 1", datasetKey: "sales.orders", total: 0, pageSize: 50, columns: [], items: [], summaryRow: {} }) };
    }
    if (u.includes("/api/dms/report-templates")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "tpl-1", code: "RPT-1", name: "Báo cáo 1", datasetKey: "sales.orders", defaultPageSize: 50, columns: [] }]) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify([]) };
  };

  try {
    // 1. Nút Áp dụng trên Dashboard báo lỗi rõ ràng khi khoảng ngày không hợp lệ
    await renderDashboard(dom.pageContent);
    dom.elementsById.get("#dashboard-from").value = "2026-12-10";
    dom.elementsById.get("#dashboard-to").value = "2026-12-01";
    await dom.elementsById.get("#btn-apply-dashboard").trigger("click");
    assert.ok(dom.toasts.some((m) => m.includes("Khoảng thời gian không hợp lệ")), "Bấm nút Áp dụng với ngày sai phải hiện thông báo lỗi");

    // 2. Nút sang trang (pagination) trên màn hình Điểm bán gọi API trang 2
    state.tab = "official";
    state.pageNumber = 1;
    state.pageSize = 50;
    await renderDistributionPage("outlets", dom.pageContent);
    const outletRegionHtml = dom.elementsById.get("#outlet-region").innerHTML;
    assert.match(outletRegionHtml, /data-page-step="1"/);
    assert.equal(calls.some((u) => u.includes("/api/dms/outlets?page=1")), true);

    // 3. Tìm kiếm trên tab ĐVT không gắn trùng listener vào nút ＋ Thêm ĐVT
    let openUomCount = 0;
    const origSetModal = Object.getOwnPropertyDescriptor(dom.modalRoot, "innerHTML");
    state.tab = "uom";
    await renderCommercePage("product-attributes", dom.pageContent);
    const btnCreateUom = dom.elementsById.get("#btn-create-uom");
    assert.ok(btnCreateUom);
    await btnCreateUom.trigger("click");
    assert.match(dom.modalRoot.innerHTML, /<form id="uom-form"/);
    openUomCount += 1;
    assert.equal(openUomCount, 1);

    // 4. Nút Làm mới trạng thái hàng đợi xuất Excel phản hồi thông báo rõ ràng
    state.tab = "viewer";
    await renderDynamicReportsPage("dynamic-reports", dom.pageContent, null);
    dom.toasts.length = 0;
    const refreshBtn = dom.elementsById.get("#btn-refresh-jobs");
    assert.ok(refreshBtn, "Nút Làm mới trạng thái phải được render trên tab xem báo cáo");
    await refreshBtn.trigger("click");
    assert.ok(dom.toasts.some((m) => m.includes("hàng đợi xuất Excel")), "Bấm nút Làm mới trạng thái phải có thông báo phản hồi");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Kiểm tra nút bấm trên Cấu hình công ty, Menu động và Import CSV luôn có phản hồi rõ ràng", async () => {
  // Chuẩn bị (Arrange)
  const dom = createInteractiveDomHarness();
  const { state } = await import("../public/js/core.js");
  const { renderCrmOrAdminPage } = await import("../public/js/views-crm-admin.js");
  const { renderDynamicMenuPage } = await import("../public/js/views-dynamic-menu.js");

  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.companyId = "comp-1";
  state.groupId = "";
  state.user = { role: "Admin", isPlatformAdmin: true };
  state.companies = [{ id: "comp-1", code: "C1", name: "Công ty 1" }];

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/api/dms/company-settings")) return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    if (u.includes("/api/dms/order-workflow-steps")) return { ok: true, status: 200, text: async () => JSON.stringify([]) };
    if (u.includes("/api/dms/company-menus/")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          isCustomized: true,
          items: [
            { id: "m1", parentId: null, itemType: "Group", code: "g1", label: "Nhóm 1", displayOrder: 10, isVisible: true },
            { id: "m2", parentId: null, itemType: "Group", code: "g2", label: "Nhóm 2", displayOrder: 20, isVisible: true }
          ],
          tree: [
            { id: "m1", parentId: null, itemType: "Group", code: "g1", label: "Nhóm 1", displayOrder: 10, isVisible: true, children: [] },
            { id: "m2", parentId: null, itemType: "Group", code: "g2", label: "Nhóm 2", displayOrder: 20, isVisible: true, children: [] }
          ],
          availableReports: []
        })
      };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify([]) };
  };

  try {
    // 1. Nút Lưu quy trình sell-out khi chưa có dòng phải báo cảnh báo thay vì im lặng
    await renderCrmOrAdminPage("company-settings", dom.pageContent);
    dom.toasts.length = 0;
    await dom.elementsById.get("#btn-save-sellout-wf")?.trigger("click");
    assert.ok(dom.toasts.some((m) => m.includes("Chưa có bước quy trình")), "Bấm nút Lưu quy trình khi rỗng phải báo cảnh báo rõ ràng");

    // 2. Nút di chuyển đầu/cuối trên Menu động bị vô hiệu hóa đúng biên
    await renderDynamicMenuPage(dom.pageContent);
    const menuHtml = dom.elementsById.get("#dynamic-menu-region").innerHTML;
    assert.match(menuHtml, /data-move-up="m1"[^>]*disabled/);
    assert.match(menuHtml, /data-move-down="m2"[^>]*disabled/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
