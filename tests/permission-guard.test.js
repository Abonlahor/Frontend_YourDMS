import test from "node:test";
import assert from "node:assert/strict";
import { installBrowserShim } from "./helpers/dom-shim.js";
import { el, installFakeCreateElement } from "./helpers/fake-element.js";

installBrowserShim();
installFakeCreateElement();

const { state, hasPermission } = await import("../public/js/core.js");
const { applyPermissionGuard, isPermissionSpecAllowed, parsePermissionSpec, GROUP_READ_ONLY_HINT } = await import("../public/js/permission-guard.js");

const viewer = {
  role: "User",
  permissions: {
    products: { canSee: true, canView: true, canCreate: false, canUpdate: true, canDelete: false, canRestore: false, canApprove: false, canExport: true }
  }
};

function withState(patch, fn) {
  const backup = { groupId: state.groupId, companyId: state.companyId, user: state.user, permissions: state.permissions };
  Object.assign(state, patch);
  try { return fn(); } finally { Object.assign(state, backup); }
}

test("Fail-closed: chưa có ma trận quyền thì chặn hành động ghi, quyền xem giữ như cũ", () => {
  withState({ groupId: "", companyId: "c1", user: { role: "User" }, permissions: null }, () => {
    for (const action of ["create", "update", "delete", "restore", "approve"]) {
      assert.equal(hasPermission("products", action), false, `Thiếu ma trận quyền phải chặn ${action}`);
    }
    assert.equal(hasPermission("products", "view"), true);
    assert.equal(hasPermission("products", "see"), true);
    assert.equal(hasPermission("products", "export"), true);
  });
  withState({ groupId: "", companyId: "c1", user: { role: "Admin" }, permissions: null }, () => {
    assert.equal(hasPermission("products", "create"), true, "Admin công ty vẫn ghi được ở công ty con");
  });
});

test("Khai báo quyền data-perm: phân tích và kiểm tra fail-closed", () => {
  assert.deepEqual(parsePermissionSpec("products:create, prices:UPDATE"), [
    { resource: "products", action: "create" },
    { resource: "prices", action: "update" }
  ]);
  withState({ groupId: "", companyId: "c1", user: viewer }, () => {
    assert.equal(isPermissionSpecAllowed("products:update"), true);
    assert.equal(isPermissionSpecAllowed("products:create"), false);
    assert.equal(isPermissionSpecAllowed("products:update,products:delete"), false, "Cần đủ tất cả quyền");
    assert.equal(isPermissionSpecAllowed(""), false, "Khai báo rỗng bị coi là không đủ quyền");
  });
});

test("Guard ở công ty con: gỡ nút thiếu quyền, giữ nút đủ quyền, không khóa form", () => {
  withState({ groupId: "", companyId: "c1", user: viewer }, () => {
    const createBtn = el("button", { "data-perm": "products:create", id: "c" });
    const editBtn = el("button", { "data-perm": "products:update", id: "e" });
    const writeBtn = el("button", { "data-write-action": "", id: "w" });
    const input = el("input", { name: "sku" });
    const submit = el("button", { type: "submit" });
    const form = el("form", { id: "prod-form" }, [input, submit]);
    const root = el("div", {}, [createBtn, editBtn, writeBtn, form]);
    applyPermissionGuard(root);
    assert.equal(root.querySelector('[id="c"]'), null);
    assert.ok(root.querySelector('[id="e"]'));
    assert.ok(root.querySelector('[id="w"]'), "Ở công ty con nút ghi khai báo data-write-action vẫn hiện");
    assert.equal(input.disabled, false);
    assert.equal(submit.hidden, false);
  });
});

test("Guard ở chế độ tập đoàn: form trong popup chỉ xem, ẩn nút lưu (kể cả nút đã chuyển lên header), có gợi ý", () => {
  withState({ groupId: "grp-1", companyId: "", user: { role: "Admin", permissions: { "*": { canSee: true, canView: true, canCreate: true, canUpdate: true, canDelete: true, canRestore: true, canApprove: true, canExport: true } } } }, () => {
    const input = el("input", { name: "sku" });
    const select = el("select", { name: "unit" });
    const addRow = el("button", { type: "button", id: "add" });
    const close = el("button", { type: "button", "data-action": "close-modal", id: "close" });
    const form = el("form", { id: "variant-gen-form" }, [input, select, addRow]);
    const headerSave = el("button", { type: "submit", form: "variant-gen-form", id: "save" });
    const deleteSelected = el("button", { "data-write-action": "", id: "del" });
    const filterForm = el("form", { "data-allow-in-group": "" }, [el("input", { id: "filter-input" })]);
    const body = el("div", { class: "modal-body" }, [deleteSelected, form, filterForm]);
    const root = el("div", { id: "modal-root" }, [el("div", { class: "modal-header-actions" }, [close, headerSave]), body]);

    applyPermissionGuard(root);
    assert.equal(input.disabled, true);
    assert.equal(select.disabled, true);
    assert.equal(addRow.disabled, true);
    assert.equal(close.disabled, false, "Nút Đóng vẫn dùng được");
    assert.equal(close.hidden, false);
    assert.equal(headerSave.hidden, true, "Nút lưu ở header (form=...) bị ẩn");
    assert.equal(root.querySelector('[id="del"]'), null, "Nút ghi data-write-action bị gỡ");
    assert.equal(root.querySelector('[id="filter-input"]').disabled, false, "Form khai báo data-allow-in-group giữ nguyên");
    const hint = root.querySelector("[data-group-readonly-hint]");
    assert.ok(hint, "Có gợi ý chọn công ty con");
    assert.equal(hint.textContent, GROUP_READ_ONLY_HINT);
    assert.equal(body.children[0], hint, "Gợi ý nằm đầu nội dung popup");

    applyPermissionGuard(root);
    assert.equal(root.querySelectorAll("[data-group-readonly-hint]").length, 1, "Gọi lại không thêm gợi ý trùng");
  });
});

test("Guard cho khung trang (lockForms: false) ở tập đoàn chỉ gỡ nút, không khóa form lọc trên trang", () => {
  withState({ groupId: "grp-1", companyId: "", user: { role: "Admin" } }, () => {
    const filterInput = el("input", { id: "from" });
    const root = el("div", {}, [el("button", { "data-write-action": "", id: "w" }), el("form", {}, [filterInput])]);
    applyPermissionGuard(root, { lockForms: false });
    assert.equal(root.querySelector('[id="w"]'), null);
    assert.equal(filterInput.disabled, false);
    assert.equal(root.querySelector("[data-group-readonly-hint]"), null);
  });
});
