import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";
import { createMockContainer } from "./helpers/mock-container.js";

installBrowserShim();

const { state } = await import("../public/js/core.js");
const {
  applyInventoryListResult, parseSerialInput, validateExportConvertInput, validateMinMaxInput, validateReceiptInput,
  validateStockAdjustInput, INVENTORY_TABS
} = await import("../public/js/views-inventory.js");
const { renderCommercePage, validateProductInventoryFields } = await import("../public/js/views-commerce.js");

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const inventorySource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-inventory.js"), "utf8");
const commerceSource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");
const uiTableSource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "ui-table.js"), "utf8");
const crmAdminSource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-crm-admin.js"), "utf8");
const coreSource = fs.readFileSync(path.join(PUBLIC_DIR, "js", "core.js"), "utf8");

const LOT_PRODUCT = { id: "p-lot", sku: "SKU-LOT", trackLotAndExpiry: true };
const SERIAL_PRODUCT = { id: "p-sn", sku: "SKU-SN", trackSerial: true };
const PLAIN_PRODUCT = { id: "p-plain", sku: "SKU-PLAIN" };
const productsById = new Map([LOT_PRODUCT, SERIAL_PRODUCT, PLAIN_PRODUCT].map((p) => [p.id, p]));

test("Phiếu nhập thủ công: sản phẩm theo dõi lô bắt buộc số lô và HSD khi công ty bật FEFO, lỗi theo key lines[i] như BE", () => {
  const body = {
    distributorId: "d1", warehouseId: "w1", source: "Manual",
    lines: [{ productId: "p-plain", quantity: 2 }, { productId: "p-lot", quantity: 5 }]
  };
  const errors = validateReceiptInput(body, { productsById, lotEnabled: true });
  assert.ok(errors["lines[1].lotNumber"]);
  assert.ok(errors["lines[1].expirationDate"]);
  assert.equal(errors["lines[0].lotNumber"], undefined, "Sản phẩm không theo dõi lô không bắt buộc số lô");

  assert.deepEqual(validateReceiptInput(body, { productsById, lotEnabled: false }), {}, "Công ty tắt FEFO thì không bắt buộc lô");
  assert.deepEqual(validateReceiptInput({ ...body, source: "Api", sourceReference: "ERP-1" }, { productsById, lotEnabled: true }), {},
    "Phiếu đồng bộ hệ thống vẫn tự sinh lô như cũ (lựa chọn A)");
  assert.ok(validateReceiptInput({ ...body, source: "Api" }, { productsById }).sourceReference, "Nguồn Api cần mã tham chiếu");

  const badDates = validateReceiptInput({
    distributorId: "d1", warehouseId: "w1", source: "Manual",
    lines: [{ productId: "p-lot", quantity: 1, lotNumber: "L1", productionDate: "2027-05-01", expirationDate: "2027-01-01" }]
  }, { productsById, lotEnabled: true });
  assert.match(badDates["lines[0].expirationDate"], /sau ngày sản xuất/);
});

test("Phiếu nhập: sản phẩm theo dõi serial cần số lượng nguyên, đủ serial và không trùng serial trong phiếu", () => {
  const base = { distributorId: "d1", warehouseId: "w1", source: "Manual" };
  const missing = validateReceiptInput({ ...base, lines: [{ productId: "p-sn", quantity: 3, serialNumbers: ["A1"] }] }, { productsById });
  assert.match(missing["lines[0].serialNumbers"], /3/);
  const fractional = validateReceiptInput({ ...base, lines: [{ productId: "p-sn", quantity: 1.5, serialNumbers: ["A1"] }] }, { productsById });
  assert.match(fractional["lines[0].quantity"], /nguyên/);
  const duplicate = validateReceiptInput({
    ...base,
    lines: [{ productId: "p-sn", quantity: 1, serialNumbers: ["sn-01"] }, { productId: "p-sn", quantity: 1, serialNumbers: ["SN-01"] }]
  }, { productsById });
  assert.match(duplicate["lines[1].serialNumbers"], /trùng/);
  assert.deepEqual(validateReceiptInput({ ...base, lines: [{ productId: "p-sn", quantity: 2, serialNumbers: ["A1", "A2"] }] }, { productsById }), {});
  assert.deepEqual(validateReceiptInput({ ...base, source: "Api", sourceReference: "ERP", lines: [{ productId: "p-sn", quantity: 2 }] }, { productsById }), {},
    "Nguồn Api không bắt buộc serial");
  assert.deepEqual(parseSerialInput(" SN1 \nSN2, SN3;\n\n"), ["SN1", "SN2", "SN3"]);
});

test("Xuất kho quy đổi, kiểm kê và min/max kiểm tra tại field trước khi gửi", () => {
  const ok = { warehouseId: "w1", productId: "p1", exportUnit: "Thùng", exportQuantity: 1 };
  assert.deepEqual(validateExportConvertInput(ok, { baseQuantity: 24 }), {});
  assert.ok(validateExportConvertInput({ ...ok, exportQuantity: 0 }).exportQuantity);
  assert.match(validateExportConvertInput({ ...ok, serialNumbers: ["A"] }, { baseQuantity: 2, trackSerial: true }).serialNumbers, /tự gán/);
  assert.ok(validateExportConvertInput(ok, { baseQuantity: 1.5, trackSerial: true }).exportQuantity);

  assert.deepEqual(validateStockAdjustInput({ onHandQuantity: "10", adjustmentNote: "Kiểm kê", reservedQuantity: 2 }), {});
  const adjust = validateStockAdjustInput({ onHandQuantity: "1", adjustmentNote: " ", reservedQuantity: 2 });
  assert.ok(adjust.onHandQuantity && adjust.adjustmentNote, "Key lỗi khớp BE: onHandQuantity, adjustmentNote");

  assert.ok(validateMinMaxInput({ minValue: "10", maxValue: "5", effectiveFrom: "2026-12-01" }).maxValue);
  assert.deepEqual(validateMinMaxInput({ minValue: "0", maxValue: "5", effectiveFrom: "2026-12-01" }), {});
  assert.ok(validateProductInventoryFields({ warrantyMonths: "12.5" }).warrantyMonths);
  assert.ok(validateProductInventoryFields({ warrantyMonths: "601" }).warrantyMonths);
  assert.deepEqual(validateProductInventoryFields({ warrantyMonths: "" }), {});

  const view = { rows: [], total: 0 };
  applyInventoryListResult(view, { total: 120, items: [{ id: 1 }] });
  assert.equal(view.total, 120);
  applyInventoryListResult(view, [{ id: 1 }, { id: 2 }]);
  assert.equal(view.total, 2);
});

function inventoryUser(canUpdate) {
  return {
    role: "User", isPlatformAdmin: false, isCompanyAdmin: false,
    permissions: {
      inventory: { canSee: true, canView: true, canCreate: false, canUpdate, canDelete: false, canRestore: false, canApprove: false, canExport: false },
      warehouses: { canSee: true, canView: true, canCreate: false, canUpdate: false, canDelete: false, canRestore: false, canApprove: false, canExport: false }
    }
  };
}

async function renderInventoryTab(tab, user, urls, respond) {
  const originalFetch = globalThis.fetch;
  state.token = "test-token";
  state.companyId = "comp-1";
  state.groupId = "";
  state.tab = tab;
  state.user = user;
  state.permissions = user.permissions;
  state.companySettings = { enableLotDateFefo: true };
  const container = createMockContainer();
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.includes("/api/dms/distributors")) return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "d1", code: "NPP1", name: "NPP 1" }]) };
    const custom = respond(u);
    if (custom) return { ok: true, status: 200, text: async () => JSON.stringify(custom) };
    return { ok: true, status: 200, text: async () => "[]" };
  };
  try {
    await renderCommercePage("inventory", container);
    return { container, region: container.querySelector("#inv-region") };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("Tab tồn kho tải phân trang phía server theo NPP, nút xuất kho khai báo quyền inventory:update, điều chỉnh ẩn khi thiếu quyền", async () => {
  const urls = [];
  const stockPage = { total: 75, page: 1, pageSize: 50, items: [{ warehouseId: "w1", productId: "p1", warehouseName: "Kho chính", sku: "SKU-SN", name: "Tivi", unit: "Cái", onHandQuantity: 5, reservedQuantity: 0, availableQuantity: 5, trackSerial: true }] };
  const { container, region } = await renderInventoryTab("stock", inventoryUser(false), urls, (u) => (u.includes("/api/dms/inventory?") ? stockPage : null));
  const stockUrl = urls.find((u) => u.startsWith("/api/dms/inventory?") || u.includes("/api/dms/inventory?"));
  assert.match(stockUrl, /page=1/);
  assert.match(stockUrl, /pageSize=50/);
  assert.match(stockUrl, /distributorId=d1/);
  const tableHtml = container.querySelector("#inv-stock-table").innerHTML;
  assert.match(tableHtml, /SKU-SN/);
  assert.match(tableHtml, /Serial/, "Cột Theo dõi hiện sản phẩm theo dõi serial");
  assert.match(container.innerHTML, /id="btn-inv-export-convert"[^>]*data-perm="inventory:update"[^>]*data-write-action/);
  assert.ok(region);

  const cb = container.querySelector("#inv-stock-table").querySelectorAll("[data-row-select]")[0];
  cb.checked = true;
  await cb.trigger("change");
  assert.doesNotMatch(container.querySelector("#inv-stock-table").querySelector("[data-action-bar]").innerHTML, /Điều chỉnh kiểm kê/,
    "Thiếu quyền inventory:update thì không có thao tác điều chỉnh kiểm kê");
});

test("Tab Serial & bảo hành tra cứu phân trang phía server và hiện tình trạng bảo hành", async () => {
  const urls = [];
  const serialPage = { total: 1, page: 1, pageSize: 50, items: [{ id: "s1", serialNumber: "SN-001", sku: "SKU-SN", productName: "Tivi", warehouseName: "Kho chính", status: "Issued", outletName: "Cửa hàng A", warrantyUntil: "2027-12-01", warrantyStatus: "Active" }] };
  const { region } = await renderInventoryTab("serials", inventoryUser(false), urls, (u) => (u.includes("/api/dms/inventory/serials") ? serialPage : null));
  const serialUrl = urls.find((u) => u.includes("/api/dms/inventory/serials"));
  assert.match(serialUrl, /page=1/);
  assert.match(serialUrl, /distributorId=d1/);
  assert.match(region.innerHTML, /SN-001/);
  assert.match(region.innerHTML, /Còn bảo hành/);
  assert.match(region.innerHTML, /Đã xuất/);
  assert.ok(INVENTORY_TABS.includes("serials"));
});

test("Màn tồn kho dùng state riêng, không nuốt lỗi tải và khai báo quyền cho nút ghi; tab ĐVT dồn từ 3c đã chuyển", () => {
  assert.doesNotMatch(inventorySource, /\.catch\(\(\) => (?:\[\]|\{)/, "Không nuốt lỗi tải bằng .catch(() => [])");
  assert.doesNotMatch(inventorySource, /state\.(?:pageData|search|selectedDistributorId|selectedWarehouseId)\b/);
  assert.match(inventorySource, /getViewState\("inventory-stock"\)/);
  assert.match(inventorySource, /showLoadError\(/);
  assert.match(inventorySource, /"Idempotency-Key": idempotencyKey/, "Xuất kho quy đổi gửi Idempotency-Key theo phiên form");
  assert.match(inventorySource, /openPageWorkspace\(region, \{\s*title: "Tạo phiếu nhập kho sell-in"/, "Phiếu nhập là vùng làm việc trong trang");
  assert.match(inventorySource, /loadMasterDataSchema\("warehouse"/, "Bảng/form kho dùng schema trường tùy chỉnh (fail-closed)");
  for (const id of ["btn-inv-create-rec", "btn-inv-create-wh", "btn-inv-create-wht", "btn-inv-declare-lot", "btn-inv-create-rule"]) {
    assert.match(inventorySource, new RegExp(`id="${id}"[^>]*\\$\\{permAttr\\(`), `Nút ${id} phải khai báo data-perm`);
  }
  assert.match(commerceSource, /id="btn-create-uom" type="button" \$\{permAttr\("products", "create"\)\} data-write-action/);
  assert.match(commerceSource, /id="btn-create-conv" type="button" \$\{permAttr\("products", "update"\)\} data-write-action/);
  assert.match(commerceSource, /await renderUomTab\(content, region\);/);
  assert.doesNotMatch(commerceSource, /async function renderInventoryWorkspace/, "Màn tồn kho chuyển sang views-inventory.js");
  assert.match(inventorySource, /getViewState\("uoms"\)/);
  assert.match(uiTableSource, /UPDATE_ACTION_IDS = \[[^\]]*"adjust-stock"/);
  assert.match(uiTableSource, /APPROVE_ACTION_IDS = \[[^\]]*"post-receipt"/);
  assert.match(crmAdminSource, /\{ value: "warehouse", label: "Kho" \}/, "Quản trị trường tùy chỉnh có entity Kho");
  assert.match(coreSource, /\["product", "outlet", "warehouse"\]\.includes\(normalized\)/);
});
