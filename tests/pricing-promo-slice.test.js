import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const {
  applyPriceListResult, fetchAllProducts, validateAttributeInput, validatePriceSetup, validatePromotionInput
} = await import("../public/js/views-commerce.js");

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const commerce = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");
const uiTable = fs.readFileSync(path.join(PUBLIC_DIR, "js", "ui-table.js"), "utf8");

/** Thân hàm `async function <name>(` đến hàm cấp cao nhất kế tiếp. */
function functionBody(source, name) {
  const start = source.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `Không tìm thấy hàm ${name}`);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:export )?(?:async )?function |\n\/\/ \d+\. /);
  return next >= 0 ? source.slice(start, start + 1 + next) : source.slice(start);
}

/** Nhánh tab trong renderProductsAndPrices: từ `state.tab === "<tab>"` đến nhánh kế tiếp. */
function tabBranch(tab, nextMarker) {
  const body = functionBody(commerce, "renderProductsAndPrices");
  const start = body.indexOf(tab);
  assert.ok(start >= 0, `Không tìm thấy nhánh ${tab}`);
  const end = nextMarker ? body.indexOf(nextMarker, start + tab.length) : body.length;
  return body.slice(start, end > 0 ? end : body.length);
}

const SHARED_STATE = ["state.pageData", "state.pageNumber", "state.pageSize", "state.search", "state.sortBy", "state.totalCount", "state.total"];

test("applyPriceListResult nhận cả dạng phân trang (web gửi page) và dạng mảng cũ", () => {
  const view = { rows: [], total: 0 };
  applyPriceListResult(view, { total: 230, page: 2, pageSize: 50, items: [{ id: "a" }] });
  assert.deepEqual(view.rows, [{ id: "a" }]);
  assert.equal(view.total, 230);
  applyPriceListResult(view, [{ id: "b" }, { id: "c" }]);
  assert.equal(view.rows.length, 2);
  assert.equal(view.total, 2);
});

test("fetchAllProducts đọc lần lượt các trang 200 SKU thay vì chỉ trang đầu", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    const page = Number(new URL(url, "http://x").searchParams.get("page"));
    const size = page < 3 ? 200 : 15;
    return { total: 415, items: Array.from({ length: size }, (_, i) => ({ id: `${page}-${i}` })) };
  };
  const rows = await fetchAllProducts({ onlyTemplates: "false" }, fetcher);
  assert.equal(rows.length, 415);
  assert.equal(calls.length, 3);
  assert.match(calls[0], /onlyTemplates=false/);
  assert.match(calls[0], /pageSize=200/);
});

test("validatePriceSetup báo lỗi tại field: chưa chọn SKU, đơn giá âm, hiệu lực đến trước hiệu lực từ", () => {
  const empty = validatePriceSetup({ effectiveFrom: "2026-12-01T08:00", items: [] });
  assert.ok(empty.errors.items);

  const bad = validatePriceSetup({
    effectiveFrom: "2026-12-10T08:00",
    effectiveTo: "2026-12-01T08:00",
    items: [{ productId: "p1", rawPrice: "-1" }, { productId: "p2", rawPrice: "" }, { productId: "p3", rawPrice: "5000" }]
  });
  assert.ok(bad.errors.effectiveTo);
  assert.ok(bad.errors.items);
  assert.deepEqual(bad.invalidProductIds, ["p1", "p2"]);

  const ok = validatePriceSetup({ effectiveFrom: "2026-12-01T08:00", items: [{ productId: "p1", rawPrice: "0" }] });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.items, [{ productId: "p1", unitPrice: 0 }]);
});

test("validatePromotionInput kiểm tra mã, tên, giá trị thưởng, ngày, quà tặng, POSM và JSON điều kiện", () => {
  const errors = validatePromotionInput({
    code: "", name: " ", promotionType: "DiscountPercent", rewardValue: 150,
    startDate: "2026-12-10", endDate: "2026-12-01", conditionJson: "[1,2",
    ruleItems: [{ productId: "p1", minQuantity: 0, minAmount: 0 }]
  });
  for (const key of ["code", "name", "rewardValue", "endDate", "conditionJson", "ruleItems"]) {
    assert.ok(errors[key], `Thiếu lỗi tại field ${key}`);
  }
  assert.ok(validatePromotionInput({ code: "A", name: "B", promotionType: "FreeGift", startDate: "2026-12-01", endDate: "2026-12-02", rewardItems: [] }).rewardItems);
  assert.ok(validatePromotionInput({ code: "A", name: "B", promotionType: "PosmGift", startDate: "2026-12-01", endDate: "2026-12-02", posmItem: "" }).posmItem);
  assert.deepEqual(validatePromotionInput({
    code: "KM1", name: "Giảm 10%", promotionType: "DiscountPercent", rewardValue: 10,
    startDate: "2026-12-01", endDate: "2026-12-01", conditionJson: "{}", ruleItems: [{ productId: "p1", minQuantity: 2, minAmount: 0 }]
  }), {});
});

test("validateAttributeInput báo lỗi mã, tên và dòng giá trị trống", () => {
  const errors = validateAttributeInput({ code: "", name: "", values: [{ value: "Đỏ" }, { value: " " }] });
  assert.deepEqual(Object.keys(errors).sort(), ["code", "name", "values"]);
  assert.deepEqual(validateAttributeInput({ code: "COLOR", name: "Màu", values: [{ value: "Đỏ" }] }), {});
});

test("Bảng giá dùng state riêng, phân trang/tìm kiếm/sắp xếp phía server và khung lỗi có thử lại", () => {
  const body = tabBranch('// Phase 3a: bộ lọc bảng giá thuộc state riêng', null);
  assert.ok(body.includes('getViewState("prices"'));
  for (const shared of SHARED_STATE) assert.ok(!body.includes(shared), `Bảng giá không được dùng ${shared}`);
  assert.match(body, /buildListQuery\(priceView, scopeQuery\(\)\)/, "gửi page/pageSize/search/sortBy lên BE");
  assert.match(body, /paginated: true/);
  assert.match(body, /onSortChange/);
  assert.match(body, /showLoadError\(region, e, loadPrices\)/);
  assert.match(body, /openPageWorkspace\(region/, "thiết lập giá là vùng làm việc trong trang");
  assert.doesNotMatch(body, /showModal\("Thiết lập bảng giá"/, "không dùng popup cho thiết lập giá");
  assert.match(body, /showErrorSummary\(form, check\.errors\)/);
  assert.match(body, /fetchAllProducts\(/, "form thấy đủ SKU, không chỉ 50 SKU đầu");
});

test("Nút ghi Bảng giá, Thuộc tính và CTKM khai báo data-perm và data-write-action", () => {
  assert.match(commerce, /id="btn-set-price" type="button" \$\{permAttr\("prices", priceWritePerm\)\} data-write-action/);
  assert.match(commerce, /id="btn-create-attr" type="button" \$\{permAttr\("products", "create"\)\} data-write-action/);
  assert.match(commerce, /id="btn-create-promo" type="button" \$\{permAttr\("promotions", "create"\)\} data-write-action/);
});

test("Thuộc tính sản phẩm dùng state riêng, khung lỗi và lỗi tại field", () => {
  const body = tabBranch('} else if (state.tab === "attributes") {', '} else if (state.tab === "uom") {');
  assert.ok(body.includes('getViewState("product-attributes")'));
  for (const shared of SHARED_STATE) assert.ok(!body.includes(shared), `Thuộc tính không được dùng ${shared}`);
  assert.match(body, /showLoadError\(region, e, loadAttrs\)/);
  assert.match(body, /trashFilterOptions\("product-attributes", loadAttrs, "products", attrView\)/);
  assert.match(body, /data-field-error="code"/);
  assert.match(body, /data-error-summary/);
  assert.match(body, /showFormApiError\(f, e\)/);
});

test("CTKM dùng state riêng, form tạo/sửa là vùng làm việc trong trang và lỗi tại field", () => {
  const body = functionBody(commerce, "renderPromotions");
  assert.ok(body.includes('getViewState("promotions")'));
  for (const shared of SHARED_STATE) assert.ok(!body.includes(shared), `CTKM không được dùng ${shared}`);
  assert.match(body, /buildListQuery\(view\)/);
  assert.match(body, /viewState: view/);
  assert.match(body, /trashFilterOptions\("promotions", load, "", view\)/);
  assert.match(body, /showLoadError\(region, e, load\)/);
  assert.match(body, /openPageWorkspace\(region/);
  assert.doesNotMatch(body, /showModal\(isEdit \? "Cập nhật CTKM"/, "form CTKM không dùng popup");
  for (const key of ["code", "name", "rewardValue", "startDate", "endDate", "posmItem", "conditionJson", "ruleItems", "rewardItems"]) {
    assert.ok(body.includes(`fieldError("${key}")`), `CTKM thiếu chỗ hiện lỗi tại field ${key}`);
  }
  assert.match(body, /validatePromotionInput\(body\)/);
  assert.match(body, /permResource: "promotions"/, "nút Chỉnh sửa trong chi tiết kiểm tra promotions:update");
});

test("Màn Sản phẩm gửi bộ lọc Phân loại lên server", () => {
  const body = tabBranch('if (state.tab === "products") {', '} else if (state.tab === "attributes") {');
  assert.match(body, /buildListQuery\(view, \{ kind \}\)/);
  assert.doesNotMatch(body, /kindFiltered/);
  assert.match(body, /view\.filters\.kind = e\.target\.value; view\.pageNumber = 1; load\(\);/);
});

test("Vùng làm việc trong trang ẩn danh sách, có nút quay lại và áp permission guard", () => {
  assert.match(uiTable, /export function openPageWorkspace\(listRegion/);
  assert.match(uiTable, /listRegion\.hidden = true/);
  assert.match(uiTable, /data-workspace-close/);
  assert.match(uiTable, /applyPermissionGuard\(ws\)/);
});
