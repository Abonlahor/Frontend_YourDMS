import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";
import { el } from "./helpers/fake-element.js";

installBrowserShim();

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const {
  customFieldFilterBarHtml, getFilterableCustomFields, readCustomFieldFilters, showErrorSummary, showLoadError, statePanelHtml
} = await import("../public/js/ui-table.js");

const schema = {
  customFields: [
    { key: "grade", label: "Hạng", dataType: "select", options: ["A", "B<script>"], filterable: true, displayOrder: 2 },
    { key: "shelf_days", label: "Hạn dùng", dataType: "number", filterable: true, displayOrder: 1 },
    { key: "has_fridge", label: "Có tủ lạnh", dataType: "boolean", filterable: true, displayOrder: 3 },
    { key: "note", label: "Ghi chú", dataType: "text", filterable: false, displayOrder: 4 }
  ]
};

test("Bộ lọc theo metadata chỉ gồm trường filterable, đúng loại ô nhập và escape lựa chọn", () => {
  assert.deepEqual(getFilterableCustomFields(schema).map((x) => x.key), ["shelf_days", "grade", "has_fridge"]);
  const html = customFieldFilterBarHtml(schema, { grade: "A", shelf_days: { from: "30" } });
  assert.match(html, /data-allow-in-group/, "Bộ lọc dùng được ở chế độ tập đoàn");
  assert.match(html, /Bộ lọc \(2\)/, "Nút hiển thị số điều kiện đang bật");
  assert.match(html, /data-cf-filter="shelf_days" data-cf-bound="from" value="30"/);
  assert.match(html, /data-cf-filter="shelf_days" data-cf-bound="to" value=""/);
  assert.match(html, /<option value="A" selected>A<\/option>/);
  assert.match(html, /B&lt;script&gt;/);
  assert.doesNotMatch(html, /B<script>/);
  assert.match(html, /data-cf-filter="has_fridge"/);
  assert.doesNotMatch(html, /data-cf-filter="note"/, "Trường không filterable không có trong bộ lọc");
  assert.equal(customFieldFilterBarHtml({ customFields: [{ key: "note", filterable: false }] }), "", "Không có trường filterable thì không hiện nút");
  assert.equal(customFieldFilterBarHtml(null), "");
});

test("Đọc điều kiện lọc: bỏ ô trống, gộp khoảng từ-đến theo trường", () => {
  const panel = el("div", {}, [
    Object.assign(el("input", { "data-cf-filter": "shelf_days", "data-cf-bound": "from" }), { value: "30" }),
    Object.assign(el("input", { "data-cf-filter": "shelf_days", "data-cf-bound": "to" }), { value: " 90 " }),
    Object.assign(el("select", { "data-cf-filter": "grade" }), { value: "A" }),
    Object.assign(el("select", { "data-cf-filter": "has_fridge" }), { value: "" })
  ]);
  assert.deepEqual(readCustomFieldFilters(panel), { shelf_days: { from: "30", to: "90" }, grade: "A" });
});

test("Khung trạng thái dùng chung: loading, empty, error, offline và nút thử lại", () => {
  assert.match(statePanelHtml("loading"), /data-state-panel="loading"[\s\S]*Đang tải dữ liệu/);
  assert.match(statePanelHtml("empty"), /role="status"/);
  assert.match(statePanelHtml("error", { message: "<b>lỗi</b>", retry: true }), /role="alert"[\s\S]*&lt;b&gt;lỗi&lt;\/b&gt;[\s\S]*data-state-retry/);
  assert.match(statePanelHtml("offline"), /Mất kết nối máy chủ/);

  let retried = 0;
  const retryButton = el("button", { "data-state-retry": "" });
  const region = { innerHTML: "", querySelector: (sel) => (sel === "[data-state-retry]" ? retryButton : null) };
  const networkError = Object.assign(new Error("Không thể kết nối máy chủ."), { isNetworkError: true });
  showLoadError(region, networkError, () => { retried += 1; });
  assert.match(region.innerHTML, /data-state-panel="offline"/);
  retryButton.trigger("click");
  assert.equal(retried, 1);

  showLoadError(region, new Error("Không có quyền xem."), null);
  assert.match(region.innerHTML, /data-state-panel="error"[\s\S]*Không có quyền xem\./);
  assert.doesNotMatch(region.innerHTML, /data-state-retry/);

  region.innerHTML = "giữ nguyên";
  showLoadError(region, Object.assign(new Error(""), { name: "AbortError" }), null);
  assert.equal(region.innerHTML, "giữ nguyên", "Request bị hủy không hiển thị lỗi");
});

test("Tóm tắt lỗi form: liệt kê lỗi theo trường kèm nhãn, lỗi chung và escape nội dung", () => {
  const summary = el("div", { "data-error-summary": "" });
  const fieldError = el("small", { "data-field-error": "customFields.grade" });
  const field = el("label", { class: "field" }, [el("span", { text: "Hạng *" }), fieldError]);
  const form = el("form", {}, [summary, field]);
  Object.defineProperty(summary, "innerHTML", { set(v) { this._html = v; }, get() { return this._html || ""; } });
  summary.querySelectorAll = () => [];

  assert.equal(showErrorSummary(form, { "customFields.grade": ["Hạng phải là <A>."] }), 1);
  assert.match(summary.innerHTML, /role="alert"/);
  assert.match(summary.innerHTML, /Có 1 lỗi cần kiểm tra/);
  assert.match(summary.innerHTML, />Hạng phải là &lt;A&gt;\.</, "Thông báo đã chứa nhãn trường thì không lặp nhãn");
  assert.match(summary.innerHTML, /data-error-target="customFields\.grade"/);

  assert.equal(showErrorSummary(form, {}, "Máy chủ đang bận."), 0);
  assert.match(summary.innerHTML, /<p>Máy chủ đang bận\.<\/p>/);
  showErrorSummary(form, {});
  assert.equal(summary.innerHTML, "", "Không có lỗi thì xóa khối tóm tắt");
});

test("Màn Sản phẩm và Điểm bán gắn bộ lọc trường tùy chỉnh; popup biến thể và chi tiết khai báo thao tác ghi", () => {
  const commerce = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");
  assert.match(commerce, /customFieldFilterBarHtml\(productSchema, view\.filters\.customFields\)/);
  assert.match(commerce, /bindCustomFieldFilterBar\(region,/);
  assert.match(commerce, /id="btn-var-del-selected" data-write-action data-perm="products:delete"/);
  assert.match(commerce, /permResource: "products" \}\);/, "Nút Chỉnh sửa trong chi tiết sản phẩm kiểm tra quyền sửa");
  assert.match(commerce, /showErrorSummary\(f, customFieldInput\.errors\)/);

  const distribution = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-distribution.js"), "utf8");
  // Phase 3b: Điểm bán dùng state riêng; buildListQuery gửi cf.<mã> và sortBy cf.<mã> lên server ở cả hai tab.
  assert.match(distribution, /customFieldFilterBarHtml\(outletSchema, view\.filters\.customFields\)/);
  assert.match(distribution, /buildListQuery\(view, \{ approvalStatus: "Approved", channel: view\.filters\.channel \}\)/);

  const uiTable = fs.readFileSync(path.join(PUBLIC_DIR, "js", "ui-table.js"), "utf8");
  assert.match(uiTable, /id="btn-detail-edit" data-write-action/);
  const core = fs.readFileSync(path.join(PUBLIC_DIR, "js", "core.js"), "utf8");
  assert.match(core, /applyPermissionGuard\(modalRoot\)/, "Mọi popup đi qua permission guard");
});
