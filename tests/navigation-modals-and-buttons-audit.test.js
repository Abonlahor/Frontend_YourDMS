import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installBrowserShim } from "./helpers/dom-shim.js";

function createRichDomHarness() {
  installBrowserShim();
  const elementsById = new Map();

  const makeEl = (id = "") => {
    const handlers = new Map();
    let _html = "";
    const el = {
      id,
      hidden: false,
      value: "",
      textContent: "",
      dataset: {},
      style: {},
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) { this._set.delete(c); return false; }
            this._set.add(c); return true;
          }
          if (force) this._set.add(c); else this._set.delete(c);
          return Boolean(force);
        },
        contains(c) { return this._set.has(c); }
      },
      get innerHTML() { return _html; },
      set innerHTML(val) { _html = String(val ?? ""); },
      append(node) { this._appended = [...(this._appended || []), node]; },
      appendChild(node) { this._appended = [...(this._appended || []), node]; },
      remove() {},
      setAttribute() {},
      getAttribute() { return null; },
      contains() { return false; },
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
        if (sel.startsWith("#")) return elementsById.get(sel.slice(1)) || null;
        return null;
      },
      querySelectorAll() { return []; }
    };
    if (id) elementsById.set(id, el);
    return el;
  };

  const modalRoot = makeEl("modal-root");
  const toastRegion = makeEl("toast-region");
  const breadcrumbs = makeEl("breadcrumbs");
  const pageContent = makeEl("page-content");
  const dynamicMenuRegion = makeEl("dynamic-menu-region");
  const dynReportsTabs = makeEl("dynamic-reports-tabs");
  const dynReportsBody = makeEl("dynamic-reports-body");
  const exportQueuePanelBody = makeEl("export-queue-panel-body");
  const automationRegion = makeEl("automation-region");
  const btnMenuAdd = makeEl("btn-menu-add");
  const btnMenuInit = makeEl("btn-menu-init");
  const btnMenuReset = makeEl("btn-menu-reset");
  const frmMenuItem = makeEl("frm-menu-item");
  const miType = makeEl("mi-type");
  const miPageWrap = makeEl("mi-page-wrap");
  const miReportWrap = makeEl("mi-report-wrap");
  const modalError = makeEl("modal-error");

  globalThis.document = {
    ...globalThis.document,
    activeElement: null,
    createElement: (tag) => makeEl(`created-${tag}-${Math.random()}`),
    querySelector: (sel) => {
      if (sel.startsWith("#")) return elementsById.get(sel.slice(1)) || null;
      return null;
    },
    querySelectorAll: () => []
  };

  return {
    elementsById,
    modalRoot,
    toastRegion,
    breadcrumbs,
    pageContent,
    dynamicMenuRegion,
    dynReportsTabs,
    dynReportsBody,
    btnMenuAdd,
    frmMenuItem,
    miType,
    miPageWrap,
    miReportWrap,
    modalError
  };
}

test("Hàm findDynamicOwnerGroupId tìm đúng GUID nhóm cha cho trang lồng trong submenu và báo cáo động", async () => {
  // Chuẩn bị (Arrange)
  installBrowserShim();
  const { findDynamicOwnerGroupId, collectDynamicReportCommands, treeContainsPage } = await import("../public/js/nav-tree.js");
  const tree = [
    {
      id: "guid-core",
      itemType: "Group",
      code: "grp_core",
      label: "Tổng quan & Chấm công",
      children: [
        { id: "p-ov", itemType: "SystemPage", pageKey: "overview", label: "Tổng quan", children: [] }
      ]
    },
    {
      id: "guid-sales",
      itemType: "Group",
      code: "grp_sales",
      label: "Vận hành Bán hàng & Phân phối",
      children: [
        {
          id: "guid-sub-channel",
          itemType: "Submenu",
          code: "sub_channels",
          label: "Kênh phân phối & Điểm bán",
          children: [
            { id: "p-dist", itemType: "SystemPage", pageKey: "distributors", label: "Nhà phân phối", children: [] }
          ]
        }
      ]
    },
    {
      id: "guid-reports",
      itemType: "Group",
      code: "grp_reports",
      label: "Báo cáo & Thống kê",
      children: [
        {
          id: "guid-sub-rpt",
          itemType: "Submenu",
          code: "sub_custom_reports",
          label: "Báo cáo tùy chỉnh công ty",
          children: [
            {
              id: "p-dyn-1",
              itemType: "DynamicReport",
              pageKey: "dynamic-report",
              reportTemplateId: "tpl-001",
              label: "Báo cáo Doanh số ròng",
              children: []
            }
          ]
        }
      ]
    }
  ];

  // Thực thi (Act)
  const coreOwner = findDynamicOwnerGroupId(tree, "overview", "");
  const distOwner = findDynamicOwnerGroupId(tree, "distributors", "");
  const reportOwner = findDynamicOwnerGroupId(tree, "dynamic-report", "tpl-001");
  const quickReports = collectDynamicReportCommands(tree);

  // Xác nhận (Assert)
  assert.equal(coreOwner, "");
  assert.equal(distOwner, "guid-sales");
  assert.equal(reportOwner, "guid-reports");
  assert.equal(treeContainsPage(tree, "distributors"), true);
  assert.equal(treeContainsPage(tree, "non-existent-page"), false);
  assert.equal(quickReports.length, 1);
  assert.equal(quickReports[0].reportId, "tpl-001");
});

test("Hàm extractErrorMessage che giấu stack trace và token khi máy chủ trả lỗi 500 dạng văn bản thô", async () => {
  // Chuẩn bị (Arrange)
  installBrowserShim();
  const { extractErrorMessage, statusBadge } = await import("../public/js/core.js");
  const rawTraceWithToken = [
    "System.InvalidOperationException: The LINQ expression could not be translated.",
    "   at YourDms.Api.Endpoints.PriceEndpoints.<>c.MoveNext() in PriceEndpoints.cs:line 34",
    "HEADERS",
    "Authorization: Bearer secret-jwt-token-value"
  ].join("\n");

  // Thực thi (Act)
  const sanitized = extractErrorMessage({ message: rawTraceWithToken }, 500);
  const businessError = extractErrorMessage({ error: "Không đủ tồn kho khả dụng." }, 409);
  const customBadge = statusBadge("Active", "Đủ công");

  // Xác nhận (Assert)
  assert.equal(sanitized, "Lỗi máy chủ (500). Vui lòng thử lại hoặc báo quản trị viên.");
  assert.doesNotMatch(sanitized, /secret-jwt-token-value|InvalidOperationException/);
  assert.equal(businessError, "Không đủ tồn kho khả dụng.");
  assert.match(customBadge, /Đủ công/);
  assert.match(customBadge, /badge-success/);
});

test("Kiểm tra toàn bộ tệp giao diện không còn lỗi gọi showModal sai chữ ký, renderTabs thiếu value hoặc hàm apiFetch không tồn tại", () => {
  // Chuẩn bị (Arrange)
  const jsDir = path.resolve("public/js");
  const files = fs.readdirSync(jsDir).filter((f) => f.endsWith(".js"));

  // Thực thi & Xác nhận (Act & Assert)
  for (const file of files) {
    const content = fs.readFileSync(path.join(jsDir, file), "utf8");
    assert.doesNotMatch(
      content,
      /\bapiFetch\s*\(/,
      `Tệp ${file} vẫn đang gọi hàm không tồn tại apiFetch()`
    );
    assert.doesNotMatch(
      content,
      /\/api\/platform\/users\b/,
      `Tệp ${file} vẫn đang gọi endpoint không tồn tại /api/platform/users`
    );
    assert.doesNotMatch(
      content,
      /showModal\([^;]*=>\s*\{[\s\S]{0,40}\}\s*\)/,
      `Tệp ${file} truyền callback làm tham số cho showModal()`
    );
  }

  const dynamicReportsSource = fs.readFileSync(path.join(jsDir, "views-dynamic-reports.js"), "utf8");
  assert.doesNotMatch(dynamicReportsSource, /X-Group-Context/, "views-dynamic-reports.js không được dùng header sai X-Group-Context");
  assert.match(dynamicReportsSource, /X-Company-Group-Id/, "views-dynamic-reports.js phải dùng header X-Company-Group-Id");
  assert.match(dynamicReportsSource, /value:\s*"templates"/, "Tab templates phải khai báo thuộc tính value");
  assert.match(dynamicReportsSource, /value:\s*"queue"/, "Tab queue phải khai báo thuộc tính value");

  const automationSource = fs.readFileSync(path.join(jsDir, "views-automation.js"), "utf8");
  assert.match(automationSource, /setBreadcrumbs\(/, "views-automation.js phải cập nhật breadcrumb khi vào trang");

  const commerceSource = fs.readFileSync(path.join(jsDir, "views-commerce.js"), "utf8");
  assert.doesNotMatch(
    commerceSource,
    /if\s*\(\s*pageId\s*===\s*"visit-plans"\s*\)\s*state\.tab\s*=\s*"plans"/,
    "renderCommercePage không được ghi đè state.tab trên mỗi lần chuyển tab của visit-plans"
  );
});

test("Màn hình Cấu hình Menu động mở modal Thêm mục menu hiển thị đúng biểu mẫu nhập liệu và gửi tạo mới thành công", async () => {
  // Chuẩn bị (Arrange)
  const dom = createRichDomHarness();
  const { state } = await import("../public/js/core.js");
  const { renderDynamicMenuPage } = await import("../public/js/views-dynamic-menu.js");

  const originalFetch = globalThis.fetch;
  const calls = [];
  state.token = "test-token";
  state.companyId = "comp-1";
  // Phase 3i: BE chỉ cho quản trị công ty cấu hình menu; màn fail-closed với tài khoản khác.
  state.user = { role: "Admin" };

  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || "GET" });
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        isCustomized: true,
        items: [
          { id: "g-1", parentId: null, itemType: "Group", code: "grp_1", label: "Nhóm 1", displayOrder: 10, isVisible: true }
        ],
        tree: [
          { id: "g-1", parentId: null, itemType: "Group", code: "grp_1", label: "Nhóm 1", displayOrder: 10, isVisible: true, children: [] }
        ],
        availableReports: []
      })
    };
  };

  try {
    // Thực thi (Act)
    await renderDynamicMenuPage(dom.pageContent);
    await dom.btnMenuAdd.trigger("click");

    // Xác nhận (Assert)
    assert.match(dom.modalRoot.innerHTML, /<form id="frm-menu-item"/);
    assert.doesNotMatch(dom.modalRoot.innerHTML, /modalEl\s*=>/);
    assert.equal(calls.some((c) => c.url === "/api/dms/company-menus/"), true);
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.companyId = "";
    state.user = null;
  }
});

test("Màn hình Báo cáo Động tạo các nút tab với data-tab hợp lệ thay vì chuỗi rỗng", async () => {
  // Chuẩn bị (Arrange)
  const dom = createRichDomHarness();
  const { state } = await import("../public/js/core.js");
  const { renderDynamicReportsPage } = await import("../public/js/views-dynamic-reports.js");

  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.companyId = "comp-1";
  state.user = { role: "Admin", isPlatformAdmin: true };

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/datasets")) return { ok: true, status: 200, text: async () => JSON.stringify([{ key: "sales.orders", name: "Đơn hàng", fields: [] }]) };
    if (u.includes("/export-jobs")) return { ok: true, status: 200, text: async () => JSON.stringify([]) };
    if (u.includes("/execute")) return { ok: true, status: 200, text: async () => JSON.stringify({ reportId: "tpl-1", total: 0, pageSize: 50, columns: [], items: [], summaryRow: {} }) };
    if (u.includes("/report-templates")) return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "tpl-1", code: "RPT-1", name: "Báo cáo 1", datasetKey: "sales.orders", defaultPageSize: 50, columns: [] }]) };
    return { ok: true, status: 200, text: async () => JSON.stringify({}) };
  };

  try {
    // Thực thi (Act)
    await renderDynamicReportsPage("dynamic-reports", dom.pageContent, null);

    // Xác nhận (Assert)
    assert.match(dom.dynReportsTabs.innerHTML, /data-tab="viewer"/);
    assert.match(dom.dynReportsTabs.innerHTML, /data-tab="templates"/);
    assert.match(dom.dynReportsTabs.innerHTML, /data-tab="queue"/);
    assert.doesNotMatch(dom.dynReportsTabs.innerHTML, /data-tab=""/);
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.companyId = "";
    state.user = null;
  }
});

test("Màn hình Luồng Tự động hóa cập nhật breadcrumb đúng tên trang khi khởi tạo", async () => {
  // Chuẩn bị (Arrange)
  const dom = createRichDomHarness();
  const { state } = await import("../public/js/core.js");
  const { renderAutomationPage } = await import("../public/js/views-automation.js");
  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.companyId = "comp-1";
  state.tab = "automated";
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ total: 0, page: 1, pageSize: 50, items: [] })
  });

  try {
    // Thực thi (Act)
    await renderAutomationPage(dom.pageContent);

    // Xác nhận (Assert)
    assert.match(dom.breadcrumbs.innerHTML, /Luồng tự động hóa/);
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.companyId = "";
    state.tab = "";
  }
});

test("Hàm shouldUseCustomDynamicNav sử dụng đúng cây menu do BE trả về và fallback về menu tĩnh khi BE chưa có dữ liệu", async () => {
  // Chuẩn bị (Arrange)
  installBrowserShim();
  const { shouldUseCustomDynamicNav, collectDynamicPageCommands } = await import("../public/js/nav-tree.js");
  const beDefaultTree = {
    companyId: "comp-1",
    isCustomized: false,
    items: [
      {
        id: "g1",
        itemType: "Group",
        code: "grp_distribution",
        label: "Mạng lưới phân phối",
        children: [{ id: "p1", itemType: "SystemPage", pageKey: "distributors", label: "Nhà phân phối", children: [] }]
      }
    ]
  };
  const customTree = {
    companyId: "comp-2",
    isCustomized: true,
    items: [
      {
        id: "g2",
        itemType: "Group",
        code: "grp_custom_ops",
        label: "Menu riêng của công ty",
        children: [{ id: "p2", itemType: "SystemPage", pageKey: "sellout", label: "Bán hàng GT", children: [] }]
      }
    ]
  };

  // Thực thi (Act)
  const cmds = collectDynamicPageCommands(beDefaultTree.items, { isAdmin: false, enabledModules: ["core.platform"] });

  // Xác nhận (Assert)
  assert.equal(shouldUseCustomDynamicNav(null), false);
  assert.equal(shouldUseCustomDynamicNav({ isCustomized: true, items: [] }), false);
  assert.equal(shouldUseCustomDynamicNav(beDefaultTree), true);
  assert.equal(shouldUseCustomDynamicNav(customTree), true);
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].id, "distributors");
});

test("Giao diện topbar đã bỏ thông tin người dùng ở góc trên bên phải và app.js gọi đúng logic menu", () => {
  // Chuẩn bị (Arrange)
  const indexHtml = fs.readFileSync(path.resolve("public/index.html"), "utf8");
  const appJs = fs.readFileSync(path.resolve("public/app.js"), "utf8");

  // Thực thi (Act) & Xác nhận (Assert)
  assert.doesNotMatch(indexHtml, /class="top-user"/);
  assert.doesNotMatch(indexHtml, /id="top-avatar"/);
  assert.doesNotMatch(indexHtml, /id="top-user-name"/);
  assert.doesNotMatch(appJs, /#top-user-name|#top-avatar/);
  assert.match(appJs, /shouldUseCustomDynamicNav\(state\.navigationTree\)/);
});

test("Hàm setBreadcrumbs bọc tiền tố rút gọn khi hẹp màn hình và menu chuẩn giữ mục Báo cáo quản trị", async () => {
  // Chuẩn bị (Arrange)
  const dom = createRichDomHarness();
  const { navigationGroups, setBreadcrumbs } = await import("../public/js/pages-config.js");

  // Thực thi (Act)
  setBreadcrumbs("Báo cáo quản trị");
  const reportsGroup = navigationGroups.find((g) => g.id === "reports");

  // Xác nhận (Assert)
  assert.match(dom.breadcrumbs.innerHTML, /class="breadcrumbs-root"/);
  assert.match(dom.breadcrumbs.innerHTML, /<strong>Báo cáo quản trị<\/strong>/);
  assert.equal(dom.breadcrumbs.title, "Báo cáo quản trị");
  assert.ok(reportsGroup, "Phải có nhóm Báo cáo & thống kê trong menu chuẩn");
  assert.ok(reportsGroup.items.some((i) => i.id === "sales-report"), "Phải mở được Báo cáo quản trị từ sidebar");
});

test("Logic đa module & đa menu lọc đúng quyền admin, module đang bật, báo cáo động và kiểm tra trang hợp lệ khi đổi công ty", async () => {
  // Chuẩn bị (Arrange)
  installBrowserShim();
  const {
    filterNodesForCompanyScope,
    getUniqueDynamicReportNavItems,
    isPageAllowedInCompany,
    renderDynamicNavHtml
  } = await import("../public/js/nav-tree.js");

  const customTree = {
    isCustomized: true,
    items: [
      {
        id: "g-admin",
        itemType: "Group",
        code: "grp_custom_admin",
        label: "Quản trị riêng",
        adminOnly: true,
        children: [{ id: "p-users", itemType: "SystemPage", pageKey: "users", label: "Người dùng", children: [] }]
      },
      {
        id: "g-crm",
        itemType: "Group",
        code: "grp_custom_crm",
        label: "Chăm sóc điểm bán",
        children: [
          {
            id: "p-leads",
            itemType: "SystemPage",
            pageKey: "leads",
            requiredModuleKey: "crm.leads",
            label: "Điểm bán tiềm năng",
            children: []
          },
          {
            id: "p-rpt",
            itemType: "DynamicReport",
            pageKey: "dynamic-report",
            reportTemplateId: "tpl-comp-b",
            requiredModuleKey: "reporting.custom_builder",
            label: "Báo cáo Công ty B",
            children: []
          }
        ]
      }
    ]
  };

  // Thực thi (Act)
  const scopedStaff = filterNodesForCompanyScope(customTree.items, {
    isAdmin: false,
    enabledModules: ["core.platform", "reporting.custom_builder"]
  });
  const htmlStaff = renderDynamicNavHtml(customTree.items, {
    isAdmin: false,
    enabledModules: ["core.platform", "reporting.custom_builder"]
  });
  const allowedLeadsInCompanyB = isPageAllowedInCompany("leads", {
    enabledModules: ["core.platform", "channel.gt"],
    navigationTree: null
  });
  const allowedSellinInCompanyB = isPageAllowedInCompany("sellin", {
    enabledModules: ["core.platform", "channel.gt"],
    navigationTree: null
  });
  const uniqueReports = getUniqueDynamicReportNavItems(customTree, ["reporting.custom_builder"]);
  const disabledReports = getUniqueDynamicReportNavItems(customTree, ["core.platform"]);
  const appJs = fs.readFileSync(path.resolve("public/app.js"), "utf8");

  // Xác nhận (Assert)
  assert.equal(scopedStaff.length, 1);
  assert.equal(scopedStaff[0].children.length, 1);
  assert.doesNotMatch(htmlStaff, /Quản trị riêng/);
  assert.doesNotMatch(htmlStaff, /Điểm bán tiềm năng/);
  assert.match(htmlStaff, /Báo cáo Công ty B/);
  assert.equal(allowedLeadsInCompanyB, false);
  assert.equal(allowedSellinInCompanyB, true);
  assert.equal(uniqueReports.length, 1);
  assert.equal(uniqueReports[0].reportId, "tpl-comp-b");
  assert.equal(disabledReports.length, 0);
  assert.match(appJs, /ensureActivePageAllowed\(\)/);
  assert.match(appJs, /yourdms:modules-changed[\s\S]*\/api\/dms\/navigation/);
});

test("Hàm isModuleEnabled hỗ trợ requiredModuleKey dạng chuỗi phân tách bằng dấu phẩy từ BE", async () => {
  // Chuẩn bị (Arrange)
  const { isModuleEnabled } = await import("../public/js/pages-config.js");
  const { filterNodesForCompanyScope } = await import("../public/js/nav-tree.js");
  const mtOnlyModules = ["core.platform", "channel.mt_orders", "field.workplans"];
  const items = [
    { id: "1", itemType: "SystemPage", pageKey: "overview", label: "Tổng quan", requiredModuleKey: "core.platform,reporting.analytics" },
    { id: "2", itemType: "SystemPage", pageKey: "sellout", label: "Đơn bán (sell-out)", requiredModuleKey: "channel.gt,channel.mt_orders" },
    { id: "3", itemType: "SystemPage", pageKey: "sellin", label: "Đơn nhập (sell-in)", requiredModuleKey: "channel.gt" }
  ];

  // Thực thi (Act)
  const kept = filterNodesForCompanyScope(items, { isAdmin: true, enabledModules: mtOnlyModules });

  // Xác nhận (Assert)
  assert.equal(isModuleEnabled(mtOnlyModules, "core.platform,reporting.analytics"), true);
  assert.equal(isModuleEnabled(mtOnlyModules, "channel.gt,channel.mt_orders"), true);
  assert.equal(isModuleEnabled(mtOnlyModules, "channel.gt,inventory.lot_fefo"), false);
  assert.deepEqual(kept.map((x) => x.pageKey), ["overview", "sellout"]);
});
