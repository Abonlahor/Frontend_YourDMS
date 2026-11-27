import { $, escapeHtml, getValue, formatValue, statusBadge, api, normalizeArray, showModal } from "./core.js";

export function selectOptionsHtml(items, selected = "", placeholder = "Chọn...", valueKey = "id", labelFn = null) {
  const opts = (items || []).map((item) => {
    const val = getValue(item, valueKey);
    const label = labelFn ? labelFn(item) : (getValue(item, "name") || getValue(item, "fullName") || getValue(item, "code") || val);
    return `<option value="${escapeHtml(val)}" ${String(selected ?? "") === String(val) ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
  return `${placeholder !== null ? `<option value="">${escapeHtml(placeholder)}</option>` : ""}${opts}`;
}

export function renderDataTable(region, {
  rows = [],
  columns = [],
  actions = [],
  search = "",
  onSearch = null,
  toolbarHtml = "",
  paginated = false,
  pageNumber = 1,
  pageSize = 50,
  total = null,
  emptyText = "Chưa có dữ liệu. Bạn có thể tải lại hoặc tạo bản ghi mới.",
  rowActionAttr = "data-row-action",
  disableSearch = false
}) {
  const q = String(search || "").trim().toLocaleLowerCase("vi");
  const filtered = q ? rows.filter((row) => JSON.stringify(row).toLocaleLowerCase("vi").includes(q)) : rows;
  const searchHtml = disableSearch ? "" : `<input id="table-search" class="search-control" placeholder="Tìm trong dữ liệu đã tải..." value="${escapeHtml(search)}" aria-label="Tìm trong dữ liệu đã tải">`;
  const toolbar = `<div class="table-toolbar"><div class="toolbar-left">${searchHtml}${toolbarHtml}</div><div class="toolbar-right"><span class="cell-secondary">${filtered.length} bản ghi</span></div></div>`;

  const tableRows = filtered.map((row) => {
    const id = getValue(row, "id") || getValue(row, "Id") || getValue(row, "visitId");
    const cells = columns.map((col, index) => {
      const [key, label, customRenderer] = col;
      let display;
      if (typeof customRenderer === "function") {
        display = customRenderer(row);
      } else {
        let value = getValue(row, key);
        if (key === "changesJson" && typeof value === "string") {
          try {
            const parsed = JSON.parse(value);
            value = Object.entries(parsed)
              .filter(([f]) => !/(^id$|Id$|Idempotency|CreatedAt|UpdatedAt)/i.test(f))
              .map(([f, v]) => `${f}: ${String(v ?? "—")}`).join(", ");
          } catch {
            value = value.slice(0, 240);
          }
        }
        if (/^(payload|payloadJson|content|requestSummary|responseSummary)$/i.test(key)) {
          value = String(value || "").slice(0, 100);
        }
        if (/^(status|orderStatus|reviewStatus|deliveryStatus|approvalStatus|isActive|alertColor|stage)$/i.test(key)) {
          display = statusBadge(value);
        } else if (key === "colorHex" && value) {
          display = `<span class="color-swatch" style="background:${escapeHtml(value)}"></span>${escapeHtml(value)}`;
        } else {
          display = escapeHtml(formatValue(value, key));
        }
      }
      const cellContent = index === 0 ? `<span class="cell-primary">${display}</span>` : display;
      return `<td data-label="${escapeHtml(label)}">${cellContent}</td>`;
    }).join("");

    const actionMarkup = (typeof actions === "function" ? actions(row) : actions)
      .map((act) => {
        if (typeof act === "string") {
          if (act === "issue-disabled") return `<button class="text-button" disabled title="Chưa tích hợp nhà cung cấp">Phát hành · Chưa khả dụng</button>`;
          const labels = { detail: "Chi tiết", edit: "Sửa", delete: "Xóa", confirm: "Gửi duyệt", post: "Ghi nhận kho", decision: "Quyết định" };
          return `<button class="text-button" ${rowActionAttr}="${escapeHtml(act)}" data-id="${escapeHtml(id)}" type="button">${escapeHtml(labels[act] || act)}</button>`;
        }
        if (act.hidden) return "";
        return `<button class="text-button ${act.danger ? "button-danger" : ""}" ${rowActionAttr}="${escapeHtml(act.id)}" data-id="${escapeHtml(id)}" ${act.disabled ? "disabled" : ""} title="${escapeHtml(act.title || "")}" type="button">${escapeHtml(act.label)}</button>`;
      }).join("");

    const hasActionCol = typeof actions === "function" ? true : actions.length > 0;
    return `<tr data-row-id="${escapeHtml(id)}">${cells}${hasActionCol ? `<td data-label="Thao tác"><div class="table-actions">${actionMarkup}</div></td>` : ""}</tr>`;
  }).join("");

  const hasActions = typeof actions === "function" ? true : actions.length > 0;
  const header = `${columns.map(([, label]) => `<th>${escapeHtml(label)}</th>`).join("")}${hasActions ? "<th>Thao tác</th>" : ""}`;
  const pagination = paginated
    ? `<div class="pagination"><span>Tổng ${total ?? rows.length} bản ghi · Trang ${pageNumber}</span><div class="pagination-controls"><button data-page-step="-1" aria-label="Trang trước" ${pageNumber <= 1 ? "disabled" : ""}>‹</button><button class="active">${pageNumber}</button><button data-page-step="1" aria-label="Trang sau" ${rows.length < pageSize ? "disabled" : ""}>›</button></div></div>`
    : "";

  region.innerHTML = `<div class="table-panel">${toolbar}<div class="table-wrap ${window.innerWidth <= 620 ? "mobile-cards" : ""}"><table><thead><tr>${header}</tr></thead><tbody>${tableRows || `<tr><td colspan="${columns.length + Number(hasActions)}"><div class="empty-state"><div class="empty-icon">⌕</div><strong>${escapeHtml(q ? "Không tìm thấy kết quả phù hợp." : emptyText)}</strong></div></td></tr>`}</tbody></table></div>${pagination}</div>`;

  const searchInput = $("#table-search", region);
  if (searchInput && onSearch) {
    searchInput.addEventListener("input", (event) => {
      const val = event.target.value;
      const cursor = event.target.selectionStart;
      onSearch(val, () => {
        const next = $("#table-search", region);
        next?.focus();
        next?.setSelectionRange(cursor, cursor);
      });
    });
  }
}

export async function showRecordDetailsModal(row, title = "Chi tiết bản ghi", auditEntityType = "", extraHtml = "") {
  const entries = Object.entries(row || {}).filter(([key, value]) => {
    if (value === null || value === undefined || value === "") return false;
    return !/^(id|companyId|idempotencyKey|passwordHash)$/i.test(key);
  });
  const content = entries.map(([key, value]) => {
    const display = typeof value === "object"
      ? `<pre style="max-height:180px;overflow:auto;white-space:pre-wrap;font-size:10px;margin:0">${escapeHtml(JSON.stringify(value, null, 2))}</pre>`
      : escapeHtml(formatValue(value, key));
    return `<div class="detail-item"><small>${escapeHtml(key.replace(/([A-Z])/g, " $1"))}</small><strong>${display}</strong></div>`;
  }).join("");

  let history = "";
  const recordId = getValue(row, "id");
  if (recordId && auditEntityType) {
    try {
      const auditData = await api(`/api/audit?entityType=${encodeURIComponent(auditEntityType)}&page=1&pageSize=100`);
      const items = normalizeArray(auditData).filter((x) => String(getValue(x, "entityId")) === String(recordId));
      if (items.length) {
        history = `<div class="panel-header" style="margin:18px 0 10px"><h2>Lịch sử kiểm toán</h2></div>${items.map((item) =>
          `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(getValue(item, "action"))} · ${escapeHtml(getValue(item, "actor"))}</strong><small>${escapeHtml(formatValue(getValue(item, "occurredAt"), "occurredAt"))}</small><div style="margin-top:6px;font-size:10px;overflow-wrap:anywhere">${escapeHtml(String(getValue(item, "changesJson") || "").slice(0, 320))}</div></div>`
        ).join("")}`;
      }
    } catch {
      // non-admin users may not have audit view access
    }
  }
  showModal(title, "", `<div class="detail-grid">${content || "Không có thông tin."}</div>${extraHtml}${history}<div class="modal-actions"><button class="button" type="button" data-action="close-modal">Đóng</button></div>`, Boolean(extraHtml));
}
