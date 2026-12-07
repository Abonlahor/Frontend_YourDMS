import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

function installTestDom(elementsById = {}) {
  const mkNode = (tagName = "div") => ({
    tagName: String(tagName).toUpperCase(),
    id: "",
    className: "",
    dataset: {},
    style: {},
    innerHTML: "",
    textContent: "",
    value: "",
    checked: false,
    disabled: false,
    hidden: false,
    children: [],
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains: () => false
    },
    setAttribute() {},
    getAttribute() { return ""; },
    addEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null
  });

  const modalRoot = mkNode("div");
  modalRoot.id = "modal-root";
  const modalBody = mkNode("div");
  const modalError = mkNode("div");
  modalError.id = "modal-error";
  elementsById["modal-root"] = modalRoot;
  elementsById["modal-error"] = modalError;
  elementsById["breadcrumbs"] = mkNode("div");

  globalThis.localStorage = {
    _map: new Map(),
    getItem(k) { return this._map.get(k) ?? null; },
    setItem(k, v) { this._map.set(k, String(v)); },
    removeItem(k) { this._map.delete(k); }
  };

  globalThis.document = {
    documentElement: { dataset: {}, style: { setProperty() {} } },
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    createElement: (tag) => mkNode(tag),
    querySelector(sel) {
      if (sel.startsWith("#")) return elementsById[sel.slice(1)] || null;
      return null;
    },
    querySelectorAll() { return []; },
    getElementById(id) { return elementsById[id] || null; },
    addEventListener() {}
  };

  return { modalRoot, modalBody, modalError };
}

test("hasPermission & navigation tree kiểm soát chính xác quyền canSee (thấy menu) tách rời với quyền canView", async () => {
  installTestDom();
  const { state, hasPermission } = await import("../public/js/core.js");
  const { isNavItemVisible, getPagePermissionResource } = await import("../public/js/pages-config.js");
  const { filterNodesForCompanyScope, collectDynamicPageCommands } = await import("../public/js/nav-tree.js");

  state.user = { role: "User", isPlatformAdmin: false, isCompanyAdmin: false, canAccessWebPortal: true };
  state.permissions = {
    outlets: { canSee: true, canView: true, canCreate: false, canUpdate: false, canDelete: false },
    products: { canSee: false, canView: true, canCreate: false, canUpdate: false, canDelete: false }
  };

  assert.equal(getPagePermissionResource("outlets"), "outlets");
  assert.equal(getPagePermissionResource("products"), "products");
  assert.equal(hasPermission("outlets", "see"), true);
  assert.equal(hasPermission("outlets", "view"), true);
  assert.equal(hasPermission("outlets", "create"), false);
  assert.equal(hasPermission("products", "see"), false);
  assert.equal(hasPermission("products", "view"), true);

  assert.equal(isNavItemVisible({ id: "outlets" }, null, (r) => hasPermission(r, "see")), true);
  assert.equal(isNavItemVisible({ id: "products" }, null, (r) => hasPermission(r, "see")), false);

  const dynTree = [
    {
      id: "g1",
      itemType: "Group",
      label: "Bán hàng",
      isVisible: true,
      children: [
        { id: "n1", itemType: "SystemPage", pageKey: "outlets", label: "Điểm bán", permissionResource: "outlets", isVisible: true },
        { id: "n2", itemType: "SystemPage", pageKey: "products", label: "Sản phẩm", permissionResource: "products", isVisible: true }
      ]
    }
  ];

  const scoped = filterNodesForCompanyScope(dynTree, {
    isAdmin: false,
    enabledModules: null,
    canSeeResource: (r) => hasPermission(r, "see")
  });
  assert.equal(scoped.length, 1);
  assert.equal(scoped[0].children.length, 1);
  assert.equal(scoped[0].children[0].pageKey, "outlets");

  const cmds = collectDynamicPageCommands(dynTree, {
    isAdmin: false,
    enabledModules: null,
    canSeeResource: (r) => hasPermission(r, "see")
  });
  assert.deepEqual(cmds.map((c) => c.id), ["outlets"]);
});

test("Màn hình Người dùng (views-crm-admin.js) tích hợp đầy đủ Web FE Access, RoleIds và 8 cột ma trận quyền", () => {
  const src = fs.readFileSync(new URL("../public/js/views-crm-admin.js", import.meta.url), "utf8");
  assert.match(src, /\/api\/auth\/users/);
  assert.match(src, /\/permissions/);
  assert.match(src, /name="canAccessWebPortal"/);
  assert.match(src, /name="roleIds"/);
  assert.match(src, /<th>Thấy menu<\/th>/);
  assert.match(src, /data-col-toggle/);
});

test("Giao diện Khuyến mãi & Sell-out xử lý đúng camelCase/PascalCase appliedPromotionsJson, conflict stacking và phân quyền nút", () => {
  const commerceSrc = fs.readFileSync(new URL("../public/js/views-commerce.js", import.meta.url), "utf8");
  assert.match(commerceSrc, /p\.promotionProgramId\s*\|\|\s*p\.PromotionProgramId/);
  assert.match(commerceSrc, /p\.name\s*\|\|\s*p\.Name/);
  assert.match(commerceSrc, /canStackWithAutoApplied/);
  assert.match(commerceSrc, /unqualifiedPromotions/);
  assert.match(commerceSrc, /hasPermission\("promotions",\s*"create"\)/);
  assert.match(commerceSrc, /hasSellOutStepPermission\("approve",\s*"approve"\)/);
});

test("Thanh thao tác bảng (.table-action-bar) và Cấu hình menu động cố định khi cuộn trang (sticky dưới topbar)", () => {
  const cssSrc = fs.readFileSync(new URL("../public/styles.css", import.meta.url), "utf8");
  const dmSrc = fs.readFileSync(new URL("../public/js/views-dynamic-menu.js", import.meta.url), "utf8");
  assert.match(cssSrc, /\.table-panel\s*\{\s*overflow:\s*clip;/);
  assert.match(cssSrc, /\.table-action-bar\s*\{[\s\S]*?position:\s*sticky;[\s\S]*?top:\s*60px;/);
  assert.doesNotMatch(dmSrc, /class="panel"[^>]*overflow:\s*hidden/);
  assert.match(dmSrc, /class="table-panel"/);
});

test("Bảng giá hỗ trợ cấu trúc Vùng / Miền / Tất cả và form Thiết lập không bắt buộc NPP", () => {
  const commerceSrc = fs.readFileSync(new URL("../public/js/views-commerce.js", import.meta.url), "utf8");
  assert.match(commerceSrc, /name="regionTerritoryId"/);
  assert.match(commerceSrc, /name="areaTerritoryId"/);
  assert.match(commerceSrc, /id="pr-region"/);
  assert.match(commerceSrc, /id="pr-area"/);
  assert.match(commerceSrc, /Miền → Vùng → Tất cả/);
  const priceFormBlock = commerceSrc.match(/<form id="price-form">[\s\S]*?<\/form>/)?.[0] || "";
  assert.ok(priceFormBlock.length > 0);
  assert.doesNotMatch(priceFormBlock, /name="distributorId"/);
});
