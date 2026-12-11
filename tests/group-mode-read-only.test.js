import test from "node:test";
import assert from "node:assert/strict";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { state, hasPermission, isWriteBlockedInGroup, getCompanyNameById } = await import("../public/js/core.js");
const { withGroupCompanyColumn } = await import("../public/js/ui-table.js");
const { pageHeading, filterGroupHeadingActions } = await import("../public/js/pages-config.js");

function withState(patch, fn) {
  const backup = { groupId: state.groupId, companyId: state.companyId, user: state.user, companies: state.companies };
  Object.assign(state, patch);
  try {
    return fn();
  } finally {
    Object.assign(state, backup);
  }
}

const readOnlyGroupUser = {
  role: "User",
  permissions: {
    products: { canSee: true, canView: true, canCreate: false, canUpdate: false, canDelete: false, canRestore: false, canApprove: false, canExport: true }
  }
};

test("Chế độ tập đoàn: quyền đọc lấy từ ma trận BE, quyền ghi luôn bị chặn", () => {
  withState({ groupId: "grp-1", user: readOnlyGroupUser }, () => {
    assert.equal(hasPermission("products", "see"), true);
    assert.equal(hasPermission("products", "view"), true);
    assert.equal(hasPermission("products", "export"), true);
    assert.equal(hasPermission("products", "create"), false);
    assert.equal(hasPermission("contacts", "view"), false, "Phân hệ không có trong ma trận quyền phải bị chặn");
  });
});

test("Chế độ tập đoàn: Admin cũng không có quyền ghi, nhưng vẫn đọc được", () => {
  const admin = { role: "Admin", permissions: { "*": { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true } } };
  withState({ groupId: "grp-1", user: admin }, () => {
    for (const action of ["create", "update", "delete", "restore", "approve"]) {
      assert.equal(hasPermission("orders", action), false, `Hành động ${action} phải bị chặn ở tập đoàn`);
      assert.equal(isWriteBlockedInGroup(action), true);
    }
    assert.equal(hasPermission("orders", "view"), true);
    assert.equal(hasPermission("orders", "export"), true);
  });
  withState({ groupId: "", companyId: "comp-1", user: admin }, () => {
    assert.equal(hasPermission("orders", "create"), true, "Ở công ty con Admin vẫn ghi được như trước");
    assert.equal(isWriteBlockedInGroup("create"), false);
  });
});

test("Danh sách gộp ở tập đoàn có cột Công ty lấy tên từ companyId", () => {
  const companies = [{ id: "a", name: "Công ty <A>" }, { id: "b", name: "Công ty B" }];
  const columns = [["sku", "SKU"], ["name", "Tên"]];
  const rows = [{ sku: "1", companyId: "a" }, { sku: "2", companyId: "b" }, { sku: "3", companyId: "x" }];

  withState({ groupId: "grp-1", companies }, () => {
    const result = withGroupCompanyColumn(columns, rows);
    assert.equal(result.length, 3);
    const [key, label, render] = result[0];
    assert.equal(key, "companyName");
    assert.equal(label, "Công ty");
    assert.equal(render(rows[0]), "Công ty &lt;A&gt;", "Tên công ty phải được escape");
    assert.equal(render(rows[1]), "Công ty B");
    assert.equal(render(rows[2]), "—", "Không tìm thấy công ty thì hiển thị gạch ngang");
    assert.equal(getCompanyNameById("b"), "Công ty B");
    assert.equal(withGroupCompanyColumn([["companyName", "Công ty"]], rows).length, 1, "Không thêm trùng khi màn hình đã có cột công ty");
    assert.equal(withGroupCompanyColumn(columns, [{ sku: "1" }]).length, 2, "Dòng không có companyId thì không thêm cột");
  });

  withState({ groupId: "", companyId: "a", companies }, () => {
    assert.equal(withGroupCompanyColumn(columns, rows).length, 2, "Ở công ty con không thêm cột Công ty");
  });
});

test("Tiêu đề trang ở tập đoàn ẩn nút tạo dữ liệu nghiệp vụ, giữ nút quản trị nền tảng", () => {
  const actions = `<button class="button" id="btn-create-prod" type="button">＋ Thêm sản phẩm</button><button class="button" id="btn-queue-export" type="button">Xuất</button><button class="button" id="btn-create-comp" type="button">＋ Công ty</button>`;
  withState({ groupId: "grp-1" }, () => {
    const filtered = filterGroupHeadingActions(actions);
    assert.doesNotMatch(filtered, /btn-create-prod/);
    assert.match(filtered, /btn-queue-export/);
    assert.match(filtered, /btn-create-comp/);
    assert.doesNotMatch(pageHeading("Sản phẩm", "Mô tả", actions), /btn-create-prod/);
  });
  withState({ groupId: "", companyId: "a" }, () => {
    assert.equal(filterGroupHeadingActions(actions), actions);
  });
});
