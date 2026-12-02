import {
  $, $$, api, closeModal, escapeHtml, normalizeArray, showModal, state, toast
} from "./core.js";
import { t } from "./i18n.js";
import { loadingPanel, navigationGroups, pageHeading, setBreadcrumbs } from "./pages-config.js";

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
            <small class="text-muted">${escapeHtml(n.itemType)}</small>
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
  setBreadcrumbs("Cấu hình Menu động theo công ty");
  content.innerHTML = `
    ${pageHeading(
      "Cấu hình Menu Động Đa Cấp",
      "Xây dựng cây Group → Submenu đa cấp → Trang hệ thống / Báo cáo động riêng cho từng công ty, hỗ trợ đổi thứ tự và tự ẩn nhánh rỗng theo Module/RBAC.",
      `<div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="btn-menu-init" type="button" class="button">⚙ Khởi tạo từ mặc định</button>
        <button id="btn-menu-reset" type="button" class="button">↻ Đặt lại mặc định</button>
        <button id="btn-menu-add" type="button" class="button button-primary">＋ Thêm mục Menu / Submenu</button>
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
      existing ? `Sửa mục menu: ${existing.label}` : "Thêm mục Menu / Submenu / Báo cáo động",
      "Chọn loại mục, mục cha (tối đa 4 cấp) và trang hệ thống hoặc báo cáo động liên kết.",
      `
        <form id="frm-menu-item">
          <div class="form-grid">
            <label class="field">
              <span>Loại mục (ItemType)</span>
              <select id="mi-type" name="itemType" class="select-control">
                <option value="Group" ${currentType === "Group" ? "selected" : ""}>Group (Nhóm gốc)</option>
                <option value="Submenu" ${currentType === "Submenu" ? "selected" : ""}>Submenu (Thư mục con đa cấp)</option>
                <option value="SystemPage" ${currentType === "SystemPage" ? "selected" : ""}>SystemPage (Trang hệ thống)</option>
                <option value="DynamicReport" ${currentType === "DynamicReport" ? "selected" : ""}>DynamicReport (Báo cáo Excel động)</option>
              </select>
            </label>
            <label class="field">
              <span>Mục cha (Parent — tối đa 4 cấp)</span>
              <select name="parentId" class="select-control">
                <option value="">-- Cấp gốc (Root) --</option>
                ${parentCandidates.map((p) => `<option value="${escapeHtml(p.id)}" ${existing?.parentId === p.id ? "selected" : ""}>[${escapeHtml(p.itemType)}] ${escapeHtml(p.label)}</option>`).join("")}
              </select>
            </label>
            <label class="field">
              <span>Mã định danh (Code) *</span>
              <input name="code" class="input-control" required value="${escapeHtml(existing?.code || "")}" placeholder="VD: sub_bao_cao_vung">
            </label>
            <label class="field">
              <span>Tên hiển thị (Label) *</span>
              <input name="label" class="input-control" required value="${escapeHtml(existing?.label || "")}" placeholder="VD: Báo cáo Doanh số Vùng">
            </label>
            <label id="mi-page-wrap" class="field full">
              <span>Trang hệ thống (PageKey)</span>
              <select name="pageKey" class="select-control">
                <option value="">-- Chọn trang --</option>
                ${KNOWN_SYSTEM_PAGES.map((p) => `<option value="${escapeHtml(p.pageKey)}" ${existing?.pageKey === p.pageKey ? "selected" : ""}>${escapeHtml(p.label)} (${escapeHtml(p.pageKey)})</option>`).join("")}
              </select>
            </label>
            <label id="mi-report-wrap" class="field full">
              <span>Mẫu Báo cáo Động (ReportTemplate)</span>
              <select name="reportTemplateId" class="select-control">
                <option value="">-- Chọn báo cáo --</option>
                ${reports.map((r) => `<option value="${escapeHtml(r.id)}" ${existing?.reportTemplateId === r.id ? "selected" : ""}>${escapeHtml(r.name)} (${escapeHtml(r.code)})</option>`).join("")}
              </select>
            </label>
            <label class="field">
              <span>Module bắt buộc (tùy chọn)</span>
              <input name="requiredModuleKey" class="input-control" value="${escapeHtml(existing?.requiredModuleKey || "")}" placeholder="VD: reporting.custom_builder">
            </label>
            <label class="field">
              <span>Thứ tự (DisplayOrder)</span>
              <input name="displayOrder" type="number" class="input-control" value="${escapeHtml(String(existing?.displayOrder ?? 10))}">
            </label>
            <div class="field full">
              <label class="switch-card">
                <input name="isVisible" type="checkbox" ${existing ? (existing.isVisible ? "checked" : "") : "checked"}>
                <div><strong>Hiển thị trên thanh điều hướng</strong><small>Tắt để tạm ẩn mục này khỏi menu người dùng</small></div>
              </label>
            </div>
          </div>
          <div class="form-error" id="modal-error"></div>
          <div class="modal-actions">
            <button type="button" class="button" data-action="close-modal">Hủy</button>
            <button type="submit" class="button button-primary">💾 Lưu cấu hình Menu</button>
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

    $("#frm-menu-item", modalEl)?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = $("#modal-error", modalEl);
      if (errEl) errEl.textContent = "";
      const fd = new FormData(e.currentTarget);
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
        if (errEl) errEl.textContent = err.message;
        toast(err.message, "error");
      }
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
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;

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
    try {
      data = await api("/api/dms/company-menus/");
      const rows = flattenMenuTreeWithDepth(data.tree || []);

      region.innerHTML = `
        ${!data.isCustomized ? `
          <div class="panel" style="margin-bottom:14px;border-left:4px solid var(--accent);">
            <strong>Công ty đang sử dụng cấu hình Menu mặc định.</strong>
            <div class="muted-note" style="margin-top:4px;">Nhấn <strong>⚙ Khởi tạo từ mặc định</strong> để sao chép toàn bộ cây menu (kèm Báo cáo động của công ty) thành cấu hình riêng có thể chỉnh thứ tự & Submenu.</div>
          </div>
        ` : ""}
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:14px;align-items:start;">
          <div class="panel">
            <h3 style="margin-top:0;">Cấu trúc Cây Menu theo Công ty (${rows.length} mục)</h3>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>Tên hiển thị (Cấp bậc)</th><th>Loại</th><th>Module</th><th>Thứ tự</th><th>Hiển thị</th><th>Thao tác</th></tr>
                </thead>
                <tbody>
                  ${rows.length ? rows.map((row) => `
                    <tr>
                      <td style="padding-left:${12 + row.depth * 22}px;">
                        ${row.depth > 0 ? `<span style="color:var(--muted);margin-right:4px;">↳</span>` : ""}
                        <strong>${escapeHtml(row.label)}</strong>
                        <div><small class="text-muted"><code>${escapeHtml(row.code)}</code>${row.pageKey ? ` → ${escapeHtml(row.pageKey)}` : ""}</small></div>
                      </td>
                      <td><span class="badge">${escapeHtml(row.itemType)}</span></td>
                      <td><small>${escapeHtml(row.requiredModuleKey || "Tất cả")}</small></td>
                      <td>
                        <div style="display:flex;gap:4px;align-items:center;">
                          <span>${row.displayOrder}</span>
                          <button type="button" class="button button-sm" data-move-up="${escapeHtml(row.id)}" title="Đưa lên">↑</button>
                          <button type="button" class="button button-sm" data-move-down="${escapeHtml(row.id)}" title="Đưa xuống">↓</button>
                        </div>
                      </td>
                      <td>${row.isVisible ? `<span class="badge badge-success">Hiện</span>` : `<span class="badge badge-warning">Ẩn</span>`}</td>
                      <td style="display:flex;gap:4px;">
                        <button type="button" class="button button-sm" data-edit-mi="${escapeHtml(row.id)}">Sửa</button>
                        <button type="button" class="button button-sm" data-del-mi="${escapeHtml(row.id)}">Xóa</button>
                      </td>
                    </tr>
                  `).join("") : `<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--muted);">Chưa có mục menu tùy biến. Hãy nhấn "Khởi tạo từ mặc định".</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>

          <div class="panel">
            <h3 style="margin-top:0;">Xem trước Cây Submenu</h3>
            ${renderDynamicMenuPreviewHtml(data.tree)}
          </div>
        </div>
      `;

      $$("[data-move-up]", region).forEach((b) => b.addEventListener("click", () => moveItemOrder(b.dataset.moveUp, -1).catch((e) => toast(e.message, "error"))));
      $$("[data-move-down]", region).forEach((b) => b.addEventListener("click", () => moveItemOrder(b.dataset.moveDown, 1).catch((e) => toast(e.message, "error"))));
      $$("[data-edit-mi]", region).forEach((b) => {
        b.addEventListener("click", () => {
          const item = (data.items || []).find((x) => x.id === b.dataset.editMi);
          if (item) openMenuItemModal(item);
        });
      });
      $$("[data-del-mi]", region).forEach((b) => {
        b.addEventListener("click", async () => {
          try {
            await api(`/api/dms/company-menus/items/${b.dataset.delMi}`, { method: "DELETE" });
            toast(t("Đã xóa mục menu (và các mục con nếu có)."), "success");
            notifyNavigationChanged();
            await load();
          } catch (err) { toast(err.message, "error"); }
        });
      });
    } catch (err) {
      region.innerHTML = `<div class="panel" style="color:#b91c1c;">${escapeHtml(err.message)}</div>`;
    }
  }

  $("#btn-menu-init")?.addEventListener("click", async () => {
    try {
      await api("/api/dms/company-menus/init-from-default", { method: "POST", body: { replace: false } });
      toast(t("Đã khởi tạo Menu động từ cấu hình mặc định."), "success");
      notifyNavigationChanged();
      await load();
    } catch (err) { toast(err.message, "error"); }
  });

  $("#btn-menu-reset")?.addEventListener("click", async () => {
    try {
      await api("/api/dms/company-menus/init-from-default", { method: "POST", body: { replace: true } });
      toast(t("Đã khôi phục Menu công ty về mặc định."), "success");
      notifyNavigationChanged();
      await load();
    } catch (err) { toast(err.message, "error"); }
  });

  $("#btn-menu-add")?.addEventListener("click", () => openMenuItemModal(null));
  await load();
}
