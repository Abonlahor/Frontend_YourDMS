import {
  $, $$, api, beginViewLoad, isViewActive, closeModal, escapeHtml, isAbortError, isAdminUser, isGroupContext, normalizeArray, showModal, state, toast
} from "./core.js";
import { t } from "./i18n.js";
import { loadingPanel, navigationGroups, pageHeading, setBreadcrumbs } from "./pages-config.js";
import { clearFieldErrors, createActionGuard, showErrorSummary, showFieldErrors, showLoadError } from "./ui-table.js";

const menuFieldError = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;

/** Phase 3i: kiểm tra mục menu phía trình duyệt, cùng quy tắc với BE; trả lỗi theo tên field. */
export function validateMenuItemInput(payload = {}) {
  const errors = {};
  if (!String(payload.code || "").trim()) errors.code = t("Vui lòng nhập mã định danh.");
  if (!String(payload.label || "").trim()) errors.label = t("Vui lòng nhập tên hiển thị.");
  if (payload.itemType === "SystemPage" && !payload.pageKey) errors.pageKey = t("Mục trang hệ thống phải chọn trang.");
  if (payload.itemType === "DynamicReport" && !payload.reportTemplateId) errors.reportTemplateId = t("Mục báo cáo động phải chọn mẫu báo cáo.");
  return errors;
}

const ITEM_TYPE_LABELS = {
  Group: "Nhóm chính",
  Submenu: "Thư mục con",
  SystemPage: "Trang hệ thống",
  DynamicReport: "Báo cáo động"
};

export function flattenMenuTreeWithDepth(nodes, depth = 0) {
  const result = [];
  for (const node of Array.isArray(nodes) ? nodes : []) {
    result.push({ ...node, depth });
    if (Array.isArray(node.children) && node.children.length) {
      result.push(...flattenMenuTreeWithDepth(node.children, depth + 1));
    }
  }
  return result;
}

export function renderDynamicMenuPreviewHtml(treeNodes) {
  const nodes = Array.isArray(treeNodes) ? treeNodes : [];
  if (!nodes.length) {
    return `<div class="muted-note">Chưa có mục menu nào hiển thị.</div>`;
  }
  const renderLevel = (list, level) => `
    <ul style="list-style:none;margin:${level ? "4px 0 4px 16px" : "0"};padding:0;display:grid;gap:4px;">
      ${list.map((n) => `
        <li style="padding:5px 8px;border-radius:6px;background:${n.itemType === "Group" ? "var(--surface-subtle)" : "transparent"};border-left:${level ? "2px solid var(--line)" : "none"};">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span>
              ${n.itemType === "Submenu" ? "📂 " : n.itemType === "DynamicReport" ? "📊 " : n.itemType === "Group" ? "📌 " : "• "}
              <strong>${escapeHtml(n.label)}</strong>
              ${!n.isVisible ? `<span class="badge badge-warning" style="margin-left:4px;">Ẩn</span>` : ""}
            </span>
            <small class="text-muted">${escapeHtml(t(ITEM_TYPE_LABELS[n.itemType] || n.itemType))}</small>
          </div>
          ${Array.isArray(n.children) && n.children.length ? renderLevel(n.children, level + 1) : ""}
        </li>
      `).join("")}
    </ul>
  `;
  return renderLevel(nodes, 0);
}

const KNOWN_SYSTEM_PAGES = navigationGroups.flatMap((g) =>
  (g.items || []).map((i) => ({ pageKey: i.id, label: i.label, moduleKey: Array.isArray(i.moduleKey) ? i.moduleKey[0] : i.moduleKey }))
);

export async function renderDynamicMenuPage(content) {
  setBreadcrumbs("Cấu hình menu động theo công ty");
  // Phase 3i: BE chỉ cho quản trị công ty sửa menu và chặn chế độ tập đoàn; báo rõ thay vì hiện lỗi 403 (fail-closed).
  if (isGroupContext() || !isAdminUser()) {
    content.innerHTML = `${pageHeading("Cấu hình menu động đa cấp", "")}<div class="panel"><div class="empty-state"><strong>${escapeHtml(t(isGroupContext() ? "Chọn công ty con để cấu hình menu" : "Không có quyền truy cập"))}</strong>${escapeHtml(t(isGroupContext() ? "Menu động cấu hình riêng cho từng công ty." : "Chỉ quản trị viên công ty được cấu hình menu động."))}</div></div>`;
    return;
  }
  const actionGuard = createActionGuard();
  content.innerHTML = `
    ${pageHeading(
      "Cấu hình menu động đa cấp",
      "Xây dựng cây nhóm chức năng → thư mục con đa cấp → trang hệ thống / báo cáo động riêng cho từng công ty, hỗ trợ đổi thứ tự và tự ẩn nhánh rỗng theo phân hệ và phân quyền.",
      `<div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="btn-menu-init" type="button" class="button" data-write-action>⚙ Khởi tạo từ mặc định</button>
        <button id="btn-menu-reset" type="button" class="button" data-write-action>↻ Đặt lại mặc định</button>
        <button id="btn-menu-add" type="button" class="button button-primary" data-write-action>＋ Thêm mục menu / thư mục con</button>
      </div>`
    )}
    <div id="dynamic-menu-region">${loadingPanel()}</div>
  `;

  const region = $("#dynamic-menu-region");
  let data = { isCustomized: false, items: [], tree: [], availableReports: [], maxDepth: 4 };

  function notifyNavigationChanged() {
    window.dispatchEvent(new CustomEvent("yourdms:navigation-changed"));
  }

  function openMenuItemModal(existing = null) {
    const parentCandidates = (data.items || []).filter(
      (i) => (i.itemType === "Group" || i.itemType === "Submenu") && (!existing || i.id !== existing.id)
    );
    const reports = data.availableReports || [];
    const currentType = existing?.itemType || "Submenu";

    showModal(
      existing ? `Sửa mục menu: ${existing.label}` : "Thêm mục menu / thư mục con / báo cáo động",
      "Chọn loại mục, mục cha (tối đa 4 cấp) và trang hệ thống hoặc báo cáo động liên kết.",
      `
        <form id="frm-menu-item">
          <div class="form-grid">
            <label class="field">
              <span>Loại mục</span>
              <select id="mi-type" name="itemType" class="select-control">
                <option value="Group" ${currentType === "Group" ? "selected" : ""}>Nhóm chính</option>
                <option value="Submenu" ${currentType === "Submenu" ? "selected" : ""}>Thư mục con đa cấp</option>
                <option value="SystemPage" ${currentType === "SystemPage" ? "selected" : ""}>Trang hệ thống</option>
                <option value="DynamicReport" ${currentType === "DynamicReport" ? "selected" : ""}>Báo cáo Excel động</option>
              </select>
              ${menuFieldError("itemType")}
            </label>
            <label class="field">
              <span>Mục cha (tối đa 4 cấp)</span>
              <select name="parentId" class="select-control">
                <option value="">-- Cấp gốc --</option>
                ${parentCandidates.map((p) => `<option value="${escapeHtml(p.id)}" ${existing?.parentId === p.id ? "selected" : ""}>[${escapeHtml(ITEM_TYPE_LABELS[p.itemType] || p.itemType)}] ${escapeHtml(p.label)}</option>`).join("")}
              </select>
              ${menuFieldError("parentId")}
            </label>
            <label class="field">
              <span>Mã định danh *</span>
              <input name="code" class="input-control" required value="${escapeHtml(existing?.code || "")}" placeholder="Ví dụ: bao_cao_vung">
              ${menuFieldError("code")}
            </label>
            <label class="field">
              <span>Tên hiển thị *</span>
              <input name="label" class="input-control" required value="${escapeHtml(existing?.label || "")}" placeholder="Ví dụ: Báo cáo doanh số vùng">
              ${menuFieldError("label")}
            </label>
            <label id="mi-page-wrap" class="field full">
              <span>Trang hệ thống</span>
              <select name="pageKey" class="select-control">
                <option value="">-- Chọn trang --</option>
                ${KNOWN_SYSTEM_PAGES.map((p) => `<option value="${escapeHtml(p.pageKey)}" ${existing?.pageKey === p.pageKey ? "selected" : ""}>${escapeHtml(p.label)}</option>`).join("")}
              </select>
              ${menuFieldError("pageKey")}
            </label>
            <label id="mi-report-wrap" class="field full">
              <span>Mẫu báo cáo động</span>
              <select name="reportTemplateId" class="select-control">
                <option value="">-- Chọn báo cáo --</option>
                ${reports.map((r) => `<option value="${escapeHtml(r.id)}" ${existing?.reportTemplateId === r.id ? "selected" : ""}>${escapeHtml(r.name)} (${escapeHtml(r.code)})</option>`).join("")}
              </select>
              ${menuFieldError("reportTemplateId")}
            </label>
            <label class="field">
              <span>Phân hệ bắt buộc (tùy chọn)</span>
              <input name="requiredModuleKey" class="input-control" value="${escapeHtml(existing?.requiredModuleKey || "")}" placeholder="Để trống nếu luôn hiển thị">
            </label>
            <label class="field">
              <span>Thứ tự hiển thị</span>
              <input name="displayOrder" type="number" class="input-control" value="${escapeHtml(String(existing?.displayOrder ?? 10))}">
            </label>
            <div class="field full">
              <label class="switch-card">
                <input name="isVisible" type="checkbox" ${existing ? (existing.isVisible ? "checked" : "") : "checked"}>
                <div><strong>Hiển thị trên thanh điều hướng</strong><small>Tắt để tạm ẩn mục này khỏi menu người dùng</small></div>
              </label>
            </div>
          </div>
          <div class="form-error" id="modal-error" data-error-summary></div>
          <div class="modal-actions">
            <button type="button" class="button" data-action="close-modal">Hủy</button>
            <button type="submit" class="button button-primary" data-write-action>💾 Lưu cấu hình menu</button>
          </div>
        </form>
      `,
      true
    );

    const modalEl = $("#modal-root");
    const typeEl = $("#mi-type", modalEl);
    const pageWrap = $("#mi-page-wrap", modalEl);
    const rptWrap = $("#mi-report-wrap", modalEl);
    const syncType = () => {
      const val = typeEl?.value;
      if (pageWrap) pageWrap.hidden = val !== "SystemPage";
      if (rptWrap) rptWrap.hidden = val !== "DynamicReport";
    };
    typeEl?.addEventListener("change", syncType);
    syncType();

    $("#frm-menu-item", modalEl)?.addEventListener("submit", (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      actionGuard.run("save-menu-item", async () => {
      clearFieldErrors(form);
      showErrorSummary(form);
      const fd = new FormData(form);
      const itemType = String(fd.get("itemType") || "Submenu");
      const payload = {
        parentId: fd.get("parentId") || null,
        itemType,
        code: String(fd.get("code") || "").trim(),
        label: String(fd.get("label") || "").trim(),
        pageKey: itemType === "SystemPage" ? (fd.get("pageKey") || null) : null,
        reportTemplateId: itemType === "DynamicReport" ? (fd.get("reportTemplateId") || null) : null,
        requiredModuleKey: String(fd.get("requiredModuleKey") || "").trim() || null,
        displayOrder: Number(fd.get("displayOrder") || 0),
        isVisible: fd.get("isVisible") === "on"
      };
      const inputErrors = validateMenuItemInput(payload);
      if (Object.keys(inputErrors).length) {
        showFieldErrors(form, inputErrors);
        showErrorSummary(form, inputErrors);
        return;
      }
      try {
        if (existing) {
          await api(`/api/dms/company-menus/items/${existing.id}`, { method: "PUT", body: payload });
        } else {
          await api("/api/dms/company-menus/items", { method: "POST", body: payload });
        }
        closeModal();
        toast(t("Đã lưu mục menu."), "success");
        notifyNavigationChanged();
        await load();
      } catch (err) {
        if (isAbortError(err)) return;
        // Giữ nguyên dữ liệu đã nhập; lỗi BE theo field gắn tại field.
        const errors = err?.data?.errors && typeof err.data.errors === "object" ? err.data.errors : null;
        if (errors) {
          showFieldErrors(form, errors);
          showErrorSummary(form, errors);
        } else {
          showErrorSummary(form, {}, err.message);
        }
      }
      }, form.querySelector('button[type="submit"]'));
    });
  }

  async function moveItemOrder(itemId, direction) {
    const flat = data.items || [];
    const target = flat.find((x) => x.id === itemId);
    if (!target) return;
    const siblings = flat
      .filter((x) => (x.parentId || null) === (target.parentId || null))
      .sort((a, b) => (a.displayOrder - b.displayOrder) || a.label.localeCompare(b.label));
    const idx = siblings.findIndex((x) => x.id === itemId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) {
      toast("Mục menu đã ở vị trí biên trong cùng cấp.", "warning");
      return;
    }

    const reordered = [...siblings];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    const payloadItems = reordered.map((x, i) => ({
      id: x.id,
      parentId: x.parentId || null,
      displayOrder: (i + 1) * 10
    }));
    await api("/api/dms/company-menus/reorder", { method: "PUT", body: { items: payloadItems } });
    toast(t("Đã cập nhật thứ tự menu."), "success");
    notifyNavigationChanged();
    await load();
  }

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      data = await api("/api/dms/company-menus/", { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      const rows = flattenMenuTreeWithDepth(data.tree || []);
      const pageLabelMap = new Map(KNOWN_SYSTEM_PAGES.map((p) => [p.pageKey, p.label]));
      const siblingBounds = new Map();
      for (const item of data.items || []) {
        const parentKey = item.parentId || "";
        if (!siblingBounds.has(parentKey)) {
          const sibs = (data.items || [])
            .filter((x) => (x.parentId || "") === parentKey)
            .sort((a, b) => (a.displayOrder - b.displayOrder) || String(a.label || "").localeCompare(String(b.label || "")));
          siblingBounds.set(parentKey, { firstId: sibs[0]?.id, lastId: sibs[sibs.length - 1]?.id });
        }
      }

      region.innerHTML = `
        ${!data.isCustomized ? `
          <div class="panel" style="margin-bottom:14px;border-left:4px solid var(--accent);">
            <strong>Công ty đang sử dụng cấu hình menu mặc định.</strong>
            <div class="muted-note" style="margin-top:4px;">Nhấn <strong>⚙ Khởi tạo từ mặc định</strong> để sao chép toàn bộ cây menu (kèm báo cáo động của công ty) thành cấu hình riêng có thể chỉnh thứ tự &amp; thư mục con.</div>
          </div>
        ` : ""}
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:14px;align-items:start;">
          <div class="table-panel">
            <div style="padding:14px 18px 10px;">
              <h3 style="margin:0;">Cấu trúc cây menu theo công ty (${rows.length} mục)</h3>
            </div>
            <div id="dm-action-bar" class="table-action-bar"></div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th class="col-select"><input type="checkbox" id="dm-select-all" class="table-checkbox" aria-label="Chọn tất cả" ${rows.length === 0 ? "disabled" : ""}></th>
                    <th>Tên hiển thị (cấp bậc)</th><th>Loại</th><th>Chức năng liên kết</th><th>Thứ tự</th><th>Hiển thị</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.length ? rows.map((row) => {
                    const linkedPageLabel = row.pageKey ? (pageLabelMap.get(row.pageKey) || row.pageKey) : "—";
                    return `
                    <tr data-row-id="${escapeHtml(row.id)}">
                      <td class="col-select" data-label="Chọn"><input type="checkbox" class="table-checkbox dm-row-cb" data-id="${escapeHtml(row.id)}" aria-label="Chọn mục menu"></td>
                      <td style="padding-left:${12 + row.depth * 22}px;">
                        ${row.depth > 0 ? `<span style="color:var(--muted);margin-right:4px;">↳</span>` : ""}
                        <strong>${escapeHtml(row.label)}</strong>
                      </td>
                      <td><span class="badge">${escapeHtml(t(ITEM_TYPE_LABELS[row.itemType] || row.itemType))}</span></td>
                      <td>${escapeHtml(row.itemType === "DynamicReport" ? "Báo cáo động" : linkedPageLabel)}</td>
                      <td>${row.displayOrder}</td>
                      <td>${row.isVisible ? `<span class="badge badge-success">Hiện</span>` : `<span class="badge badge-warning">Ẩn</span>`}</td>
                    </tr>
                  `;
                  }).join("") : `<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--muted);">Chưa có mục menu tùy biến. Hãy nhấn "Khởi tạo từ mặc định".</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>

          <div class="panel" style="position:sticky;top:76px;max-height:calc(100vh - 96px);overflow-y:auto;">
            <h3 style="margin-top:0;">Xem trước cây menu</h3>
            ${renderDynamicMenuPreviewHtml(data.tree)}
          </div>
        </div>
      `;

      const selectedMenuIds = new Set();
      const rowMap = new Map(rows.map((r) => [String(r.id), r]));
      const syncMenuActionBar = () => {
        const bar = $("#dm-action-bar", region);
        if (!bar) return;
        const ids = [...selectedMenuIds].filter((id) => rowMap.has(id));
        const selectAllEl = $("#dm-select-all", region);
        if (selectAllEl) {
          selectAllEl.checked = rows.length > 0 && ids.length === rows.length;
          selectAllEl.indeterminate = ids.length > 0 && ids.length < rows.length;
        }
        $$(".dm-row-cb", region).forEach((cb) => {
          cb.checked = selectedMenuIds.has(String(cb.dataset.id));
        });
        $$("tbody tr[data-row-id]", region).forEach((tr) => {
          tr.classList?.toggle("is-selected", selectedMenuIds.has(String(tr.dataset.rowId)));
        });
        bar.classList?.toggle("has-selection", ids.length > 0);

        if (ids.length === 0) {
          bar.innerHTML = `
            <div class="action-bar-info"><span class="action-bar-hint">Tích chọn 1 dòng để sắp xếp / sửa / xóa, hoặc nhiều dòng để xóa hàng loạt</span></div>
            <div class="action-bar-buttons">
              <button type="button" class="text-button" disabled>↑ Đưa lên</button>
              <button type="button" class="text-button" disabled>↓ Đưa xuống</button>
              <button type="button" class="text-button" disabled>Sửa</button>
              <button type="button" class="text-button button-danger" disabled>Xóa</button>
            </div>
          `;
          return;
        }
        if (ids.length === 1) {
          const item = rowMap.get(ids[0]);
          const bounds = siblingBounds.get(item.parentId || "") || {};
          const isFirst = bounds.firstId === item.id;
          const isLast = bounds.lastId === item.id;
          bar.innerHTML = `
            <div class="action-bar-info"><span class="badge badge-info">Đã chọn 1 dòng</span><button type="button" class="text-button" id="dm-clear-sel">Bỏ chọn</button></div>
            <div class="action-bar-buttons">
              <button type="button" class="text-button" data-move-up="${escapeHtml(item.id)}" ${isFirst ? "disabled" : ""}>↑ Đưa lên</button>
              <button type="button" class="text-button" data-move-down="${escapeHtml(item.id)}" ${isLast ? "disabled" : ""}>↓ Đưa xuống</button>
              <button type="button" class="text-button" data-edit-mi="${escapeHtml(item.id)}">Sửa</button>
              <button type="button" class="text-button button-danger" data-del-mi="${escapeHtml(item.id)}">Xóa</button>
            </div>
          `;
        } else {
          bar.innerHTML = `
            <div class="action-bar-info"><span class="badge badge-info">Đã chọn ${ids.length} dòng</span><button type="button" class="text-button" id="dm-clear-sel">Bỏ chọn</button></div>
            <div class="action-bar-buttons">
              <button type="button" class="text-button" disabled title="Chỉ áp dụng khi chọn 1 dòng">↑ Đưa lên</button>
              <button type="button" class="text-button" disabled title="Chỉ áp dụng khi chọn 1 dòng">↓ Đưa xuống</button>
              <button type="button" class="text-button" disabled title="Chỉ áp dụng khi chọn 1 dòng">Sửa</button>
              <button type="button" class="text-button button-danger" id="dm-bulk-del">🗑 Xóa đã chọn (${ids.length})</button>
            </div>
          `;
        }

        $("#dm-clear-sel", bar)?.addEventListener("click", () => { selectedMenuIds.clear(); syncMenuActionBar(); });
        $$("[data-move-up]", bar).forEach((b) => b.addEventListener("click", () => moveItemOrder(b.dataset.moveUp, -1).catch((e) => toast(e.message, "error"))));
        $$("[data-move-down]", bar).forEach((b) => b.addEventListener("click", () => moveItemOrder(b.dataset.moveDown, 1).catch((e) => toast(e.message, "error"))));
        $$("[data-edit-mi]", bar).forEach((b) => {
          b.addEventListener("click", () => {
            const item = (data.items || []).find((x) => x.id === b.dataset.editMi);
            if (item) openMenuItemModal(item);
          });
        });
        $$("[data-del-mi]", bar).forEach((b) => {
          b.addEventListener("click", () => {
            if (!confirm(t("Xóa mục menu này? Các mục con (nếu có) cũng bị xóa."))) return;
            actionGuard.run(`delete:${b.dataset.delMi}`, async () => {
              try {
                await api(`/api/dms/company-menus/items/${encodeURIComponent(b.dataset.delMi)}`, { method: "DELETE" });
                toast(t("Đã xóa mục menu (và các mục con nếu có)."), "success");
                notifyNavigationChanged();
                await load();
              } catch (err) { if (!isAbortError(err)) toast(err.message, "error"); }
            }, b);
          });
        });
        $("#dm-bulk-del", bar)?.addEventListener("click", (ev) => {
          if (!confirm(t(`Xác nhận xóa ${ids.length} mục menu đã chọn?`))) return;
          actionGuard.run("bulk-delete", async () => {
            let ok = 0;
            for (const id of ids) {
              try { await api(`/api/dms/company-menus/items/${encodeURIComponent(id)}`, { method: "DELETE" }); ok += 1; } catch {}
            }
            toast(t(`Đã xóa ${ok}/${ids.length} mục menu.`), ok === ids.length ? "success" : "warning");
            notifyNavigationChanged();
            await load();
          }, ev.currentTarget);
        });
      };

      syncMenuActionBar();
      $("#dm-select-all", region)?.addEventListener("change", (ev) => {
        if (ev.target.checked) rows.forEach((r) => selectedMenuIds.add(String(r.id)));
        else selectedMenuIds.clear();
        syncMenuActionBar();
      });
      $$(".dm-row-cb", region).forEach((cb) => {
        cb.addEventListener("change", (ev) => {
          const id = String(ev.target.dataset.id);
          if (ev.target.checked) selectedMenuIds.add(id);
          else selectedMenuIds.delete(id);
          syncMenuActionBar();
        });
      });
      $$("tbody tr[data-row-id]", region).forEach((tr) => {
        tr.addEventListener("click", (ev) => {
          if (ev.target?.closest?.("input, button, a, label")) return;
          if (globalThis.window?.getSelection?.()?.toString?.()) return;
          const id = String(tr.dataset.rowId);
          if (selectedMenuIds.has(id)) selectedMenuIds.delete(id);
          else selectedMenuIds.add(id);
          syncMenuActionBar();
        });
      });
    } catch (err) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, err, load);
    }
  }

  $("#btn-menu-init")?.addEventListener("click", (ev) => actionGuard.run("menu-init", async () => {
    try {
      await api("/api/dms/company-menus/init-from-default", { method: "POST", body: { replace: false } });
      toast(t("Đã khởi tạo menu động từ cấu hình mặc định."), "success");
      notifyNavigationChanged();
      await load();
    } catch (err) { if (!isAbortError(err)) toast(err.message, "error"); }
  }, ev.currentTarget));

  $("#btn-menu-reset")?.addEventListener("click", (ev) => {
    if (!confirm(t("Đặt lại menu công ty về mặc định? Các mục menu đã tùy chỉnh sẽ bị thay thế."))) return;
    actionGuard.run("menu-reset", async () => {
      try {
        await api("/api/dms/company-menus/init-from-default", { method: "POST", body: { replace: true } });
        toast(t("Đã khôi phục menu công ty về mặc định."), "success");
        notifyNavigationChanged();
        await load();
      } catch (err) { if (!isAbortError(err)) toast(err.message, "error"); }
    }, ev.currentTarget);
  });

  $("#btn-menu-add")?.addEventListener("click", () => openMenuItemModal(null));
  await load();
}
