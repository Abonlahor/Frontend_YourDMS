import { $, escapeHtml, getActiveCurrencies, getDefaultCurrencyCode, getValue, formatValue, statusBadge, api, normalizeArray, showModal } from "./core.js";
import { t } from "./i18n.js";

export function bindChannelTargets(channelEl, {
  distWrap = null, distSelect = null, distRequired = false,
  chainWrap = null, chainSelect = null, chainRequired = false
} = {}) {
  if (!channelEl) return;
  const sync = () => {
    const ch = String(channelEl.value || "GT").toUpperCase();
    const isMt = ch === "MT";
    const isGt = ch === "GT";
    if (distWrap) {
      distWrap.hidden = isMt;
      if (distWrap.style) distWrap.style.display = isMt ? "none" : "";
    }
    if (distSelect) {
      distSelect.disabled = isMt;
      distSelect.required = typeof distRequired === "function" ? distRequired(ch) : (isGt && Boolean(distRequired));
      if (isMt) distSelect.value = "";
    }
    if (chainWrap) {
      chainWrap.hidden = isGt;
      if (chainWrap.style) chainWrap.style.display = isGt ? "none" : "";
    }
    if (chainSelect) {
      chainSelect.disabled = isGt;
      chainSelect.required = typeof chainRequired === "function" ? chainRequired(ch) : (isMt && Boolean(chainRequired));
      if (isGt) chainSelect.value = "";
    }
  };
  channelEl.addEventListener("change", sync);
  sync();
  return sync;
}

export function currencyOptionsHtml(selected = "", includeAllLabel = null) {
  const list = getActiveCurrencies();
  const target = selected || (includeAllLabel ? "" : getDefaultCurrencyCode());
  const opts = list.map((c) => {
    const label = `${c.code}${c.symbol ? ` (${c.symbol})` : ""} — ${c.name || c.code}`;
    return `<option value="${escapeHtml(c.code)}" ${String(target).toUpperCase() === String(c.code).toUpperCase() ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
  return `${includeAllLabel !== null ? `<option value="">${escapeHtml(t(includeAllLabel))}</option>` : ""}${opts}`;
}

export function staticOptionsHtml(items, selected = "", placeholder = null) {
  const list = [...items];
  const selStr = String(selected ?? "");
  if (selStr && !list.some((item) => String(typeof item === "string" ? item : item.value) === selStr)) {
    list.unshift({ value: selStr, label: selStr });
  }
  const opts = list.map((item) => {
    const val = typeof item === "string" ? item : item.value;
    const rawLabel = typeof item === "string" ? item : item.label;
    return `<option value="${escapeHtml(val)}" ${selStr === String(val) ? "selected" : ""}>${escapeHtml(t(rawLabel))}</option>`;
  }).join("");
  return `${placeholder !== null ? `<option value="">${escapeHtml(t(placeholder))}</option>` : ""}${opts}`;
}

export function selectOptionsHtml(items, selected = "", placeholder = "Chọn...", valueKey = "id", labelFn = null) {
  const opts = (items || []).map((item) => {
    const val = getValue(item, valueKey);
    const label = labelFn ? labelFn(item) : (getValue(item, "name") || getValue(item, "fullName") || getValue(item, "code") || val);
    return `<option value="${escapeHtml(val)}" ${String(selected ?? "") === String(val) ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
  return `${placeholder !== null ? `<option value="">${escapeHtml(t(placeholder))}</option>` : ""}${opts}`;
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
  onPageChange = null,
  onPageSizeChange = null,
  emptyText = "Chưa có dữ liệu. Bạn có thể tải lại hoặc tạo bản ghi mới.",
  rowActionAttr = "data-row-action",
  disableSearch = false
}) {
  const q = String(search || "").trim().toLocaleLowerCase("vi");
  const filtered = q ? rows.filter((row) => JSON.stringify(row).toLocaleLowerCase("vi").includes(q)) : rows;
  const searchHtml = disableSearch ? "" : `<input id="table-search" class="search-control" placeholder="${escapeHtml(t("Tìm trong dữ liệu đã tải..."))}" value="${escapeHtml(search)}" aria-label="${escapeHtml(t("Tìm trong dữ liệu đã tải"))}">`;
  const toolbar = `<div class="table-toolbar"><div class="toolbar-left">${searchHtml}${toolbarHtml}</div><div class="toolbar-right"><span class="cell-secondary">${escapeHtml(t(`${filtered.length} bản ghi`))}</span></div></div>`;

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
          const rowCurrency = getValue(row, "currency") || null;
          display = escapeHtml(formatValue(value, key, rowCurrency));
        }
      }
      const cellContent = index === 0 ? `<span class="cell-primary">${display}</span>` : display;
      return `<td data-label="${escapeHtml(label)}">${cellContent}</td>`;
    }).join("");

    const actionMarkup = (typeof actions === "function" ? actions(row) : actions)
      .map((act) => {
      if (typeof act === "string") {
          if (act === "issue-disabled") return `<button class="text-button" disabled title="${escapeHtml(t("Chưa tích hợp nhà cung cấp"))}">${escapeHtml(t("Phát hành · chưa khả dụng"))}</button>`;
          const labels = { detail: "Chi tiết", edit: "Sửa", delete: "Xóa", confirm: "Gửi duyệt", post: "Ghi nhận kho", decision: "Quyết định" };
          return `<button class="text-button" ${rowActionAttr}="${escapeHtml(act)}" data-id="${escapeHtml(id)}" type="button">${escapeHtml(t(labels[act] || act))}</button>`;
        }
        if (act.hidden) return "";
        return `<button class="text-button ${act.danger ? "button-danger" : ""}" ${rowActionAttr}="${escapeHtml(act.id)}" data-id="${escapeHtml(id)}" ${act.disabled ? "disabled" : ""} title="${escapeHtml(t(act.title || ""))}" type="button">${escapeHtml(t(act.label))}</button>`;
      }).join("");

    const hasActionCol = typeof actions === "function" ? true : actions.length > 0;
    return `<tr data-row-id="${escapeHtml(id)}">${cells}${hasActionCol ? `<td data-label="${escapeHtml(t("Thao tác"))}"><div class="table-actions">${actionMarkup}</div></td>` : ""}</tr>`;
  }).join("");

  const hasActions = typeof actions === "function" ? true : actions.length > 0;
  const header = `${columns.map(([, label]) => `<th>${escapeHtml(t(label))}</th>`).join("")}${hasActions ? `<th>${escapeHtml(t("Thao tác"))}</th>` : ""}`;
  const pageSizeSelectHtml = paginated
    ? `<select data-page-size-select class="filter-control" aria-label="${escapeHtml(t("Số bản ghi mỗi trang"))}">${[50, 100, 200].map((n) => `<option value="${n}" ${Number(pageSize) === n ? "selected" : ""}>${n} / ${escapeHtml(t("trang"))}</option>`).join("")}</select>`
    : "";
  const pagination = paginated
    ? `<div class="pagination"><span>${escapeHtml(t(`Tổng ${total ?? rows.length} bản ghi · Trang ${pageNumber}`))}</span><div class="pagination-controls">${pageSizeSelectHtml}<button data-page-step="-1" aria-label="${escapeHtml(t("Trang trước"))}" ${pageNumber <= 1 ? "disabled" : ""}>‹</button><button class="active">${pageNumber}</button><button data-page-step="1" aria-label="${escapeHtml(t("Trang sau"))}" ${rows.length < pageSize ? "disabled" : ""}>›</button></div></div>`
    : "";

  region.innerHTML = `<div class="table-panel">${toolbar}<div class="table-wrap ${window.innerWidth <= 620 ? "mobile-cards" : ""}"><table><thead><tr>${header}</tr></thead><tbody>${tableRows || `<tr><td colspan="${columns.length + Number(hasActions)}"><div class="empty-state"><div class="empty-icon">⌕</div><strong>${escapeHtml(t(q ? "Không tìm thấy kết quả phù hợp." : emptyText))}</strong></div></td></tr>`}</tbody></table></div>${pagination}</div>`;

  const sizeSelect = $("[data-page-size-select]", region);
  if (sizeSelect && onPageSizeChange) {
    sizeSelect.addEventListener("change", (event) => {
      onPageSizeChange(Number(event.target.value));
    });
  }

  if (paginated && onPageChange) {
    region.querySelectorAll("[data-page-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextPage = Math.max(1, Number(pageNumber) + Number(btn.dataset.pageStep));
        onPageChange(nextPage);
      });
    });
  }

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

const AUDIT_IGNORED_FIELDS = new Set(["id", "companyId", "createdAt", "updatedAt", "deletedAt", "deletedBy"]);

const FIELD_LABELS = {
  code: "Mã",
  name: "Tên",
  fullName: "Họ và tên",
  employeeNumber: "Mã nhân viên",
  level: "Cấp",
  channel: "Kênh",
  businessChannel: "Kênh",
  dmsRole: "Vai trò DMS",
  isActive: "Trạng thái",
  status: "Trạng thái",
  effectiveFrom: "Từ ngày",
  effectiveTo: "Đến ngày",
  createdAt: "Ngày tạo",
  updatedAt: "Cập nhật lần cuối",
  parentId: "Cấp cha",
  distributorId: "Nhà phân phối",
  chainId: "Hệ thống chuỗi",
  territoryId: "Địa bàn",
  routeId: "Tuyến bán hàng",
  managerId: "Nhân sự quản lý",
  provinceCode: "Mã tỉnh/thành",
  province: "Tỉnh/thành",
  wardCode: "Mã phường/xã",
  ward: "Phường/xã",
  address: "Địa chỉ",
  oldAddress: "Địa chỉ cũ",
  taxNumber: "Mã số thuế",
  phone: "Điện thoại",
  email: "Email",
  sku: "SKU",
  barcode: "Mã vạch",
  category: "Ngành hàng",
  unit: "Đơn vị tính",
  listPrice: "Giá niêm yết",
  currency: "Tiền tệ",
  isVariantTemplate: "Sản phẩm có biến thể",
  isCombo: "Sản phẩm combo",
  comboItems: "Định mức thành phần combo",
  manualDiscount: "Chiết khấu tay",
  maxDiscountAmount: "Trần giảm tối đa",
  posmItem: "Vật phẩm POSM",
  isComboCondition: "Điều kiện combo",
  multiplyByComboCount: "Nhân bội suất",
  requireRegistration: "Yêu cầu đăng ký suất",
  title: "Tiêu đề",
  stage: "Giai đoạn"
};

export function formatFieldLabel(key) {
  const raw = String(key || "").trim();
  if (!raw) return "—";
  const camel = raw.charAt(0).toLowerCase() + raw.slice(1);
  return t(FIELD_LABELS[camel] || raw.replace(/([A-Z])/g, " $1").trim());
}

function formatAuditCell(val, field = "") {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") {
    if (/^isActive$/i.test(field)) return t(val ? "Đang bật" : "Đã tắt");
    return val ? t("Có") : t("Không");
  }
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export function parseAuditChanges(changesJson) {
  if (!changesJson) return [];
  let parsed = changesJson;
  if (typeof changesJson === "string") {
    try { parsed = JSON.parse(changesJson); } catch { return []; }
  }
  if (Array.isArray(parsed)) {
    return parsed
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const rawField = item.field ?? item.Field ?? "";
        if (!rawField) return null;
        const camel = String(rawField).charAt(0).toLowerCase() + String(rawField).slice(1);
        if (AUDIT_IGNORED_FIELDS.has(camel)) return null;
        return {
          field: String(rawField),
          oldValue: item.oldValue !== undefined ? item.oldValue : (item.OldValue ?? null),
          newValue: item.newValue !== undefined ? item.newValue : (item.NewValue ?? null)
        };
      })
      .filter(Boolean);
  }
  if (parsed && typeof parsed === "object") {
    return Object.entries(parsed)
      .filter(([k]) => !AUDIT_IGNORED_FIELDS.has(String(k).charAt(0).toLowerCase() + String(k).slice(1)))
      .map(([field, val]) => {
        if (val && typeof val === "object" && ("oldValue" in val || "newValue" in val || "OldValue" in val || "NewValue" in val)) {
          return {
            field,
            oldValue: val.oldValue !== undefined ? val.oldValue : (val.OldValue ?? null),
            newValue: val.newValue !== undefined ? val.newValue : (val.NewValue ?? null)
          };
        }
        return { field, oldValue: null, newValue: val ?? null };
      });
  }
  return [];
}

export function formatAuditSideSummary(changesJson, side = "newValue") {
  const rows = parseAuditChanges(changesJson).filter((r) => r[side] !== null && r[side] !== undefined && r[side] !== "");
  if (!rows.length) return "—";
  return rows.map((r) => `${formatFieldLabel(r.field)}: ${formatAuditCell(r[side], r.field)}`).join(" · ");
}

export function renderAuditHistoryTable(items) {
  const flatRows = [];
  for (const item of items || []) {
    const time = formatValue(getValue(item, "occurredAt"), "occurredAt");
    const actor = getValue(item, "actor") || "system";
    const diffs = parseAuditChanges(getValue(item, "changesJson"));
    if (!diffs.length) {
      flatRows.push({ time, actor, field: "—", oldValue: "—", newValue: "—" });
      continue;
    }
    for (const d of diffs) {
      flatRows.push({
        time,
        actor,
        field: formatFieldLabel(d.field),
        oldValue: formatAuditCell(d.oldValue, d.field),
        newValue: formatAuditCell(d.newValue, d.field)
      });
    }
  }
  if (!flatRows.length) return "";
  return `<div class="panel-header" style="margin:18px 0 10px"><h2>${escapeHtml(t("Lịch sử thay đổi"))}</h2></div><div class="table-wrap"><table><thead><tr><th>${escapeHtml(t("Thời gian"))}</th><th>${escapeHtml(t("Người dùng"))}</th><th>${escapeHtml(t("Trường"))}</th><th>${escapeHtml(t("Giá trị cũ"))}</th><th>${escapeHtml(t("Giá trị mới"))}</th></tr></thead><tbody>${flatRows.map((r) => `<tr><td>${escapeHtml(r.time)}</td><td>${escapeHtml(r.actor)}</td><td>${escapeHtml(r.field)}</td><td>${escapeHtml(r.oldValue)}</td><td>${escapeHtml(r.newValue)}</td></tr>`).join("")}</tbody></table></div>`;
}

export async function showRecordDetailsModal(row, title = "Chi tiết bản ghi", auditEntityType = "", extraHtml = "", options = null) {
  const entries = Object.entries(row || {}).filter(([key, value]) => {
    if (value === null || value === undefined || value === "") return false;
    return !/^(id|companyId|idempotencyKey|passwordHash|isDeleted|deletedAt|deletedBy|wardCodes)$/i.test(key);
  });
  const rowCurrency = getValue(row, "currency") || null;
  const content = entries.map(([key, value]) => {
    const display = typeof value === "object"
      ? `<pre style="max-height:180px;overflow:auto;white-space:pre-wrap;font-size:10px;margin:0">${escapeHtml(JSON.stringify(value, null, 2))}</pre>`
      : (/^isActive$/i.test(key) && typeof value === "boolean")
        ? escapeHtml(t(value ? "Đang bật" : "Đã tắt"))
        : escapeHtml(formatValue(value, key, rowCurrency));
    return `<div class="detail-item"><small>${escapeHtml(formatFieldLabel(key))}</small><strong>${display}</strong></div>`;
  }).join("");

  let history = "";
  const recordId = getValue(row, "id");
  if (recordId && auditEntityType) {
    try {
      const auditData = await api(`/api/audit?entityType=${encodeURIComponent(auditEntityType)}&entityId=${encodeURIComponent(recordId)}&page=1&pageSize=50`);
      const items = normalizeArray(auditData).filter((x) => String(getValue(x, "entityId")) === String(recordId));
      history = renderAuditHistoryTable(items);
    } catch {
      // non-admin users may not have audit view access
    }
  }
  const canEdit = typeof options?.onEdit === "function";
  const editBtn = canEdit
    ? `<button class="button button-primary" type="button" id="btn-detail-edit">${escapeHtml(t("Chỉnh sửa"))}</button>`
    : "";
  showModal(title, "", `<div class="detail-grid">${content || "Không có thông tin."}</div>${extraHtml}${history}<div class="modal-actions"><button class="button" type="button" data-action="close-modal">Đóng</button>${editBtn}</div>`, Boolean(extraHtml || history));
  if (canEdit) {
    $("#btn-detail-edit")?.addEventListener("click", () => options.onEdit(row));
  }
}
