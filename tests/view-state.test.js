import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const { state } = await import("../public/js/core.js");
const {
  buildListQuery, countActiveCustomFilters, customFieldFilterEntries, getViewState, normalizePageSize, resetViewStates, toServerSortKey
} = await import("../public/js/view-state.js");

test("State riêng theo màn hình: mỗi khóa một object, giữ giá trị khi render lại cùng màn hình", () => {
  resetViewStates();
  state.groupId = "";
  state.companyId = "comp-a";
  const products = getViewState("products", { filters: { kind: "all" } });
  const prices = getViewState("prices");
  assert.notEqual(products, prices);
  products.pageNumber = 3;
  products.search = "sữa";
  products.filters.kind = "combo";
  assert.equal(prices.pageNumber, 1, "Đổi trang ở Sản phẩm không ảnh hưởng Bảng giá");
  assert.equal("pageNumber" in state, false, "Phase 3i: state dùng chung không còn trường pageNumber");
  const again = getViewState("products", { filters: { kind: "all" } });
  assert.equal(again, products, "Render lại cùng màn hình giữ nguyên state");
  assert.equal(again.filters.kind, "combo");
});

test("State riêng theo màn hình: đổi công ty hoặc sang tập đoàn nhận object mới, không lẫn dữ liệu", () => {
  resetViewStates();
  state.groupId = "";
  state.companyId = "comp-a";
  const companyA = getViewState("products");
  companyA.rows = [{ id: "a-1" }];
  companyA.pageNumber = 2;

  state.companyId = "comp-b";
  const companyB = getViewState("products");
  assert.notEqual(companyB, companyA);
  assert.deepEqual(companyB.rows, []);
  assert.equal(companyB.pageNumber, 1);

  state.companyId = "";
  state.groupId = "grp-1";
  const group = getViewState("products");
  assert.notEqual(group, companyB);
  assert.deepEqual(group.rows, []);
  state.groupId = "";
});

test("State riêng theo màn hình: giá trị mặc định không dùng chung tham chiếu giữa các lần tạo", () => {
  resetViewStates();
  const defaults = { filters: { customFields: {} } };
  const first = getViewState("x", defaults);
  first.filters.customFields.grade = "A";
  resetViewStates("x");
  const second = getViewState("x", defaults);
  assert.deepEqual(second.filters.customFields, {}, "Bộ lọc cũ không rò sang state mới");
  assert.deepEqual(defaults.filters.customFields, {});
});

test("Query danh sách: phân trang 50/100/200, tìm kiếm, sắp xếp cột trường tùy chỉnh và bộ lọc cf", () => {
  assert.equal(normalizePageSize(10), 50);
  assert.equal(normalizePageSize(100), 100);
  assert.equal(normalizePageSize(150), 200);
  assert.equal(normalizePageSize(5000), 200);
  assert.equal(toServerSortKey("customFields.shelf_days"), "cf.shelf_days");
  assert.equal(toServerSortKey("name"), "name");

  const params = buildListQuery({
    pageNumber: 2, pageSize: 100, search: "  sữa ", sortBy: "customFields.shelf_days", sortDir: "desc",
    filters: { customFields: { grade: "A", shelf_days: { from: "30", to: "" }, origin: "  ", "Bad Key": "x" } }
  }, { orderType: "SellOut", empty: "" });
  assert.equal(params.get("page"), "2");
  assert.equal(params.get("pageSize"), "100");
  assert.equal(params.get("search"), "sữa");
  assert.equal(params.get("sortBy"), "cf.shelf_days");
  assert.equal(params.get("sortDir"), "desc");
  assert.equal(params.get("cf.grade"), "A");
  assert.equal(params.get("cf.shelf_days.from"), "30");
  assert.equal(params.has("cf.shelf_days.to"), false, "Cận rỗng không gửi");
  assert.equal(params.has("cf.origin"), false, "Giá trị rỗng không gửi");
  assert.equal(params.has("cf.Bad Key"), false, "Mã trường sai định dạng không gửi");
  assert.equal(params.get("orderType"), "SellOut");
  assert.equal(params.has("empty"), false);

  const plain = buildListQuery({ pageNumber: 0, pageSize: 50 });
  assert.equal(plain.toString(), "page=1&pageSize=50");
  assert.deepEqual(customFieldFilterEntries(null), []);
  assert.equal(countActiveCustomFilters({ filters: { customFields: { a1: { from: "1", to: "2" }, b1: "x", c1: "" } } }), 2);
});

test("Màn Sản phẩm và Bảng giá dùng state riêng; điều hướng và đổi tab reset state theo màn hình", () => {
  const commerce = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");
  const start = commerce.indexOf('if (state.tab === "products") {');
  const end = commerce.indexOf('} else if (state.tab === "attributes") {');
  const productBranch = commerce.slice(start, end);
  assert.ok(start > 0 && end > start);
  assert.match(productBranch, /getViewState\("products"/);
  assert.doesNotMatch(productBranch, /state\.(pageData|pageNumber|pageSize|search|sortBy|sortDir|totalCount)\b/,
    "Nhánh Sản phẩm không được dùng state danh sách dùng chung");
  const pricesStart = commerce.indexOf('const priceView = getViewState("prices"');
  assert.ok(pricesStart > 0);
  const pricesBranch = commerce.slice(pricesStart, commerce.indexOf("\nasync function", pricesStart));
  assert.doesNotMatch(pricesBranch, /state\.(pageData|search|priceRegionId|priceAreaId|pricePreviewDistId|selectedOrderType)\b/,
    "Bảng giá không dùng bộ lọc toàn cục (tránh mang sang công ty khác hoặc màn Đơn hàng)");
  assert.match(pricesBranch, /permResource: "prices"/, "Bảng giá kiểm tra quyền xóa theo phân hệ prices");

  const app = fs.readFileSync(path.join(PUBLIC_DIR, "app.js"), "utf8");
  assert.ok((app.match(/resetViewStates\(\)/g) || []).length >= 3, "Điều hướng, đổi tab và đăng xuất phải reset state theo màn hình");
});
