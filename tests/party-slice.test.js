import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { applyListResult, requiredFieldErrors } = await import("../public/js/views-distribution.js");

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const distribution = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-distribution.js"), "utf8");
const uiTable = fs.readFileSync(path.join(PUBLIC_DIR, "js", "ui-table.js"), "utf8");

/** Thân hàm `async function <name>(` đến hàm cấp cao nhất kế tiếp. */
function functionBody(source, name) {
  const start = source.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `Không tìm thấy hàm ${name}`);
  const rest = source.slice(start + 1);
  const next = rest.search(/\n(?:export )?(?:async )?function |\n\/\/ \d+\. /);
  return next >= 0 ? source.slice(start, start + 1 + next) : source.slice(start);
}

test("applyListResult ghi dữ liệu dạng phân trang và dạng mảng vào state riêng của màn hình", () => {
  const view = { rows: [], total: 0 };
  applyListResult(view, { total: 120, items: [{ id: 1 }, { id: 2 }] });
  assert.equal(view.rows.length, 2);
  assert.equal(view.total, 120);
  applyListResult(view, [{ id: 3 }]);
  assert.deepEqual(view.rows, [{ id: 3 }]);
  assert.equal(view.total, 1);
  applyListResult(view, null);
  assert.deepEqual(view.rows, []);
  assert.equal(view.total, 0);
});

test("requiredFieldErrors báo lỗi tại field cho trường bắt buộc để trống", () => {
  const data = new Map([["code", "  "], ["name", "NPP Bắc"]]);
  const formData = { get: (key) => data.get(key) ?? null };
  const errors = requiredFieldErrors(formData, { code: "Mã NPP", name: "Tên NPP" });
  assert.deepEqual(Object.keys(errors), ["code"]);
  assert.match(errors.code, /Mã NPP/);
});

test("NPP, Chuỗi và Điểm bán dùng state riêng theo màn hình, không đọc state dùng chung", () => {
  const screens = {
    renderDistributors: 'getViewState("distributors"',
    renderChains: 'getViewState("chains"',
    renderOutlets: 'getViewState(isDraftTab ? "outlet-drafts" : "outlets"'
  };
  for (const [name, marker] of Object.entries(screens)) {
    const body = functionBody(distribution, name);
    assert.ok(body.includes(marker), `${name} phải dùng ${marker}`);
    for (const shared of ["state.pageData", "state.pageNumber", "state.pageSize", "state.search", "state.sortBy", "state.filters", "state.total"]) {
      assert.ok(!body.includes(shared), `${name} không được dùng ${shared}`);
    }
    assert.match(body, /showLoadError\(region, e, load\)/, `${name} dùng khung lỗi/mất kết nối có thử lại`);
    assert.match(body, /viewState: view/, `${name} truyền state riêng cho bảng (sắp xếp)`);
    assert.match(body, /trashFilterOptions\([^)]*, view\)/, `${name} lưu cờ thùng rác vào state riêng`);
  }
});

test("Nút tạo trên trang khai báo data-perm và data-write-action", () => {
  assert.match(functionBody(distribution, "renderDistributors"), /id="btn-create-dist" type="button" \$\{permAttr\("distributors", "create"\)\} data-write-action/);
  assert.match(functionBody(distribution, "renderChains"), /id="btn-create-chain" type="button" \$\{permAttr\("chains", "create"\)\} data-write-action/);
  assert.match(functionBody(distribution, "renderOutlets"), /id="btn-create-outlet" type="button" \$\{permAttr\("outlets", "create"\)\} data-write-action/);
});

test("Web không tạo điểm bán nháp và không gửi duyệt DOA; tab Nháp chỉ xem, tìm, lọc, chi tiết và xóa", () => {
  const outlets = functionBody(distribution, "renderOutlets");
  assert.ok(!outlets.includes("btn-create-draft"), "Bỏ nút Lưu nháp mở mới");
  assert.ok(!outlets.includes("submit-doa"), "Bỏ nút Gửi duyệt DOA");
  assert.ok(!outlets.includes("/submit`"), "Web không gọi API gửi duyệt");
  assert.ok(!/outlets\/drafts"\s*[:,)]/.test(outlets), "Web không gọi POST /api/dms/outlets/drafts");
  assert.match(outlets, /\? \[\{ id: "detail", label: "Chi tiết" \}, \{ id: "delete", label: "Xóa", danger: true \}\]/);
  assert.match(outlets, /const detailOptions = isDraftTab \? \{\} :/, "Chi tiết nháp không có nút Chỉnh sửa");
  // Bộ lọc trường tùy chỉnh và sắp xếp phía server ở cả hai tab.
  assert.match(outlets, /customFieldFilterBarHtml\(outletSchema, view\.filters\.customFields\)/);
  assert.match(outlets, /\? buildListQuery\(view\)/);
});

test("Vùng phủ NPP và gửi duyệt nháp là thao tác ghi: cần quyền sửa và ẩn ở chế độ tập đoàn", () => {
  const match = uiTable.match(/const UPDATE_ACTION_IDS = \[([^\]]*)\]/);
  assert.ok(match, "Có danh sách UPDATE_ACTION_IDS");
  assert.match(match[1], /"coverage"/);
  assert.match(match[1], /"submit-doa"/);
});

test("Form NPP, Chuỗi và Điểm bán dùng khối tóm tắt lỗi, giữ dữ liệu đã nhập", () => {
  for (const name of ["renderDistributors", "renderChains", "renderOutlets"]) {
    const body = functionBody(distribution, name);
    assert.match(body, /id="modal-error" data-error-summary/, `${name} có khối tóm tắt lỗi`);
    assert.match(body, /showFormApiError\(form, e(rr)?\)/, `${name} hiển thị lỗi API tại field và tóm tắt`);
  }
});
