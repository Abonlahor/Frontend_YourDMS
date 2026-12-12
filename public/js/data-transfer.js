import { $, api, closeModal, escapeHtml, hasPermission, showModal, state, toast } from "./core.js";
import { t } from "./i18n.js";

async function downloadAuthorizedCsv(url, fallbackFileName) {
  const headers = { "X-Client-App": "web" };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (state.groupId) headers["X-Company-Group-Id"] = state.groupId;
  else if (state.companyId) headers["X-Company-Id"] = state.companyId;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    let msg = `Lỗi tải file (${res.status})`;
    try {
      const errJson = await res.json();
      msg = errJson?.error || errJson?.title || msg;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = fallbackFileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function dataTransferButtonsHtml(entity, { allowImport = true, allowTemplate = true, allowExport = true } = {}) {
  const permRes = entity === "attendance-overview" ? "reports" : entity;
  const canImport = allowImport && (hasPermission(permRes, "create") || (permRes === "prices" && hasPermission("prices", "update")));
  // Phase 3h: xuất chấm công tổng hợp cần quyền xuất (reports:export hoặc attendance:export), không chỉ quyền xem.
  const canExport = allowExport && (entity === "attendance-overview"
    ? hasPermission("reports", "export") || hasPermission("attendance", "export")
    : hasPermission(permRes, "export") || hasPermission(permRes, "view"));
  const canTemplate = allowTemplate && canImport;
  if (!canTemplate && !canImport && !canExport) return "";
  return `
    <span class="dt-transfer-group" data-dt-entity="${escapeHtml(entity)}" style="display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center">
      ${canTemplate ? `<button class="button button-xs" type="button" data-dt-action="template" data-dt-entity="${escapeHtml(entity)}">⬇ ${escapeHtml(t("Template mẫu"))}</button>` : ""}
      ${canImport ? `<button class="button button-xs" type="button" data-dt-action="import" data-dt-entity="${escapeHtml(entity)}">⬆ ${escapeHtml(t("Nhập tệp"))}</button>` : ""}
      ${canExport ? `<button class="button button-xs" type="button" data-dt-action="export" data-dt-entity="${escapeHtml(entity)}">⬇ ${escapeHtml(t("Xuất tệp"))}</button>` : ""}
    </span>
  `;
}

export function bindDataTransferToolbar(container, entity, { onImported, exportQuery = "" } = {}) {
  if (!container) return;
  container.querySelectorAll(`[data-dt-entity="${entity}"][data-dt-action]`).forEach((btn) => {
    if (btn.dataset.dtBound === "1") return;
    btn.dataset.dtBound = "1";
    btn.addEventListener("click", async () => {
      const action = btn.dataset.dtAction;
      if (action === "template") {
        try {
          await downloadAuthorizedCsv(`/api/dms/data-transfer/${encodeURIComponent(entity)}/template`, `${entity}-template.csv`);
          toast("Đã tải file template mẫu (kèm data mẫu & ghi chú).", "success");
        } catch (e) { toast(e.message, "error"); }
      } else if (action === "export") {
        try {
          const qs = exportQuery ? `?${exportQuery}` : "";
          await downloadAuthorizedCsv(`/api/dms/data-transfer/${encodeURIComponent(entity)}/export${qs}`, `${entity}-export.csv`);
          toast("Đã xuất file dữ liệu CSV.", "success");
        } catch (e) { toast(e.message, "error"); }
      } else if (action === "import") {
        openImportModal(entity, onImported);
      }
    });
  });
}

export function renderImportValidationResultHtml(resOrErrData, entity) {
  const errors = Array.isArray(resOrErrData?.errors) ? resOrErrData.errors : [];
  if (errors.length > 0) {
    const sample = resOrErrData?.sampleRow ? `<div class="cell-secondary" style="margin-top:6px">Dòng mẫu chuẩn: <code>${escapeHtml(resOrErrData.sampleRow)}</code></div>` : "";
    const rowsHtml = errors.map((x) => `<tr>
      <td><strong>Dòng ${escapeHtml(x.row ?? "?")}</strong>${x.dataRow ? `<div class="cell-secondary">Bản ghi #${escapeHtml(x.dataRow)}</div>` : ""}</td>
      <td><code>${escapeHtml(x.column || "-")}</code></td>
      <td>${escapeHtml(x.value || "(trống)")}</td>
      <td style="color:var(--red)">${escapeHtml(x.message || "")}</td>
      <td>${escapeHtml(x.suggestion || "Kiểm tra lại theo Template mẫu")}</td>
    </tr>`).join("");
    return `<div style="margin-top:8px;padding:10px;border:1px solid var(--red);border-radius:8px;background:rgba(220,38,38,0.06)">
      <strong style="color:var(--red)">⚠ Phát hiện ${errors.length} lỗi dữ liệu — chưa ghi bản ghi nào vào hệ thống.</strong>
      <div style="margin-top:4px">Vui lòng tải <strong>Template mẫu</strong>, sửa lại đúng định dạng các dòng báo lỗi dưới đây rồi thực hiện Import lại.</div>
      ${sample}
      <div class="table-wrap" style="margin-top:8px;max-height:220px;overflow:auto">
        <table class="perm-table">
          <thead><tr><th>Dòng file</th><th>Cột</th><th>Giá trị lỗi</th><th>Chi tiết lỗi</th><th>Hướng dẫn sửa (${escapeHtml(entity)})</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </div>`;
  }
  return `<strong>Kết quả:</strong> Thêm mới <strong>${resOrErrData.importedCount ?? 0}</strong> · Cập nhật <strong>${resOrErrData.updatedCount ?? 0}</strong> · Bỏ qua <strong>${resOrErrData.skippedCount ?? 0}</strong>`;
}

export function openImportModal(entity, onImported) {
  showModal(
    `Import dữ liệu (${entity})`,
    "Hỗ trợ file CSV UTF-8 theo Template mẫu (tự động bỏ qua các dòng ghi chú bắt đầu bằng #).",
    `<form id="import-csv-form">
      <div class="form-grid">
        <div class="field full field-no-tooltip">
          <button class="button button-xs" type="button" id="btn-dl-tpl-inside">⬇ Tải template mẫu có dữ liệu &amp; ghi chú</button>
        </div>
        <label class="field full">Chọn tệp CSV (.csv) *<input type="file" id="import-csv-file" accept=".csv,text/csv"></label>
        <label class="field full">Hoặc dán nội dung CSV<textarea name="csvContent" id="import-csv-text" rows="7" placeholder="Dán nội dung từ tệp CSV mẫu..."></textarea></label>
        <div class="field full field-no-tooltip"><div id="import-csv-result" style="font-size:13px;color:var(--muted)"></div></div>
      </div>
      <div class="form-error" id="modal-error"></div>
      <div class="modal-actions">
        <button class="button" type="button" data-action="close-modal">Đóng</button>
        <button class="button button-primary" type="submit">Thực hiện nhập dữ liệu</button>
      </div>
    </form>`,
    true
  );

  $("#btn-dl-tpl-inside")?.addEventListener("click", async () => {
    try {
      await downloadAuthorizedCsv(`/api/dms/data-transfer/${encodeURIComponent(entity)}/template`, `${entity}-template.csv`);
      toast("Đã tải tệp template mẫu (kèm dữ liệu mẫu & ghi chú).", "success");
    } catch (e) { toast(e.message, "error"); }
  });

  $("#import-csv-file")?.addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if ($("#import-csv-text")) $("#import-csv-text").value = text;
  });

  $("#import-csv-form")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    $("#modal-error").textContent = "";
    const csvContent = $("#import-csv-text")?.value || "";
    if (!csvContent.trim()) {
      $("#modal-error").textContent = t("Vui lòng chọn file hoặc dán nội dung CSV.");
      return;
    }
    try {
      const res = await api(`/api/dms/data-transfer/${encodeURIComponent(entity)}/import`, {
        method: "POST",
        body: { csvContent }
      });
      if ($("#import-csv-result")) {
        $("#import-csv-result").innerHTML = renderImportValidationResultHtml(res, entity);
      }
      toast(`Import xong: +${res.importedCount} mới, ${res.updatedCount} cập nhật.`, "success");
      if (typeof onImported === "function") onImported();
    } catch (e) {
      if (Array.isArray(e.data?.errors) && e.data.errors.length > 0 && $("#import-csv-result")) {
        $("#import-csv-result").innerHTML = renderImportValidationResultHtml(e.data, entity);
        $("#modal-error").textContent = e.data.error || e.message;
      } else {
        $("#modal-error").textContent = e.message;
      }
    }
  });
}
