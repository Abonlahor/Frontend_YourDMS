import { $$, escapeHtml, hasPermission, isGroupContext } from "./core.js";
import { t } from "./i18n.js";

/**
 * Permission guard dùng chung (Phase 3a).
 *
 * - Phần tử khai báo `data-perm="<resource>:<action>"` (ví dụ `products:create`) bị gỡ khi người dùng không có quyền.
 *   Nhiều quyền cách nhau bởi dấu phẩy: cần đủ tất cả.
 * - Phần tử khai báo `data-write-action` là thao tác ghi: bị gỡ ở chế độ xem toàn tập đoàn.
 * - Ở chế độ tập đoàn, mọi form trong vùng được guard chuyển sang chỉ xem: khóa ô nhập, ẩn nút lưu,
 *   hiện gợi ý "Chọn công ty con để thao tác". Form chỉ đọc (lọc, xuất) khai báo `data-allow-in-group` để giữ nguyên.
 * Guard chỉ cải thiện giao diện; BE vẫn chặn quyền và trả 409 cho thao tác ghi ở chế độ tập đoàn.
 */

export const GROUP_READ_ONLY_HINT = "Đang xem toàn tập đoàn ở chế độ chỉ đọc. Chọn công ty con để thao tác.";

/** Đọc khai báo `resource:action[,resource:action]` thành danh sách cặp quyền hợp lệ. */
export function parsePermissionSpec(spec) {
  return String(spec || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [resource, action = "view"] = part.split(":").map((x) => x.trim());
      return { resource, action: action.toLowerCase() };
    })
    .filter((x) => x.resource);
}

/** Khai báo quyền thiếu hoặc sai cú pháp bị coi là không đủ quyền (fail-closed). */
export function isPermissionSpecAllowed(spec) {
  const required = parsePermissionSpec(spec);
  if (!required.length) return false;
  return required.every(({ resource, action }) => hasPermission(resource, action));
}

/** Thuộc tính HTML khai báo quyền cho nút: `${permAttr("products", "create")}`. */
export function permAttr(resource, action) {
  return `data-perm="${escapeHtml(`${resource}:${action}`)}"`;
}

function isCloseControl(el) {
  const action = el?.dataset?.action || el?.getAttribute?.("data-action") || "";
  return action === "close-modal" || action === "backdrop";
}

function isAllowedInGroup(el) {
  return Boolean(el?.closest?.("[data-allow-in-group]"));
}

/** Chuyển form sang chỉ xem ở chế độ tập đoàn. Trả về true nếu form bị khóa. */
export function makeFormReadOnly(form, root = null) {
  if (!form || isAllowedInGroup(form)) return false;
  if (form.dataset) form.dataset.groupReadOnly = "true";
  for (const control of form.querySelectorAll?.("input, select, textarea, button") || []) {
    if (isCloseControl(control)) continue;
    if (control.matches?.('button[type="submit"], input[type="submit"]')) {
      control.hidden = true;
      continue;
    }
    control.disabled = true;
  }
  // showModal chuyển cụm nút lưu lên header và nối lại bằng thuộc tính form="<id>".
  if (form.id && root) {
    for (const button of root.querySelectorAll?.(`[form="${form.id}"]`) || []) {
      if (!isCloseControl(button)) button.hidden = true;
    }
  }
  return true;
}

function ensureGroupHint(root) {
  if (!root || root.querySelector?.("[data-group-readonly-hint]")) return;
  const host = root.querySelector?.(".modal-body") || root;
  const hint = document.createElement("div");
  hint.className = "group-readonly-hint";
  hint.setAttribute("data-group-readonly-hint", "");
  hint.setAttribute("role", "status");
  hint.textContent = t(GROUP_READ_ONLY_HINT);
  host.prepend?.(hint);
}

/**
 * Áp dụng guard cho một vùng DOM (khung trang hoặc popup). Gọi lại an toàn nhiều lần.
 * `lockForms: false` dùng cho khung trang: trang có form lọc/báo cáo không được khóa, chỉ gỡ nút khai báo.
 * Trả về số phần tử bị gỡ hoặc form bị khóa.
 */
export function applyPermissionGuard(root, { lockForms = true } = {}) {
  if (!root?.querySelectorAll) return 0;
  let changed = 0;
  for (const el of $$("[data-perm]", root)) {
    if (!isPermissionSpecAllowed(el.getAttribute("data-perm"))) {
      el.remove();
      changed += 1;
    }
  }
  if (!isGroupContext()) return changed;
  for (const el of $$("[data-write-action]", root)) {
    if (isAllowedInGroup(el)) continue;
    el.remove();
    changed += 1;
  }
  if (!lockForms) return changed;
  let lockedForms = 0;
  for (const form of $$("form", root)) {
    if (makeFormReadOnly(form, root)) lockedForms += 1;
  }
  if (lockedForms) ensureGroupHint(root);
  return changed + lockedForms;
}
