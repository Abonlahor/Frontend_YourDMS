import { $, escapeHtml, formatDateInput, getActiveCurrencies, getDefaultCurrencyCode, getValue, formatValue, statusBadge, api, normalizeArray, resolveActorDisplayName, showModal, state, toast, hasPermission, isAdminUser, isGroupContext, getCompanyNameById, isAbortError, isNetworkError } from "./core.js";
import { t } from "./i18n.js";
import { applyPermissionGuard } from "./permission-guard.js";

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

export function getTableColumnStorageKey(columns = [], explicitKey = "") {
  const userKey = state.user?.id || state.user?.userName || "anon";
  const scopeKey = state.groupId ? `g_${state.groupId}` : (state.companyId || "default");
  const viewKey = explicitKey || `${state.page || "view"}:${state.tab || "main"}:${(columns || []).map((c) => c[0]).join(",")}`;
  return `yourdms_cols::${userKey}::${scopeKey}::${viewKey}`;
}

export function loadHiddenColumns(storageKey) {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function saveHiddenColumns(storageKey, hiddenSet) {
  try {
    if (!hiddenSet || hiddenSet.size === 0) {
      globalThis.localStorage?.removeItem(storageKey);
    } else {
      globalThis.localStorage?.setItem(storageKey, JSON.stringify([...hiddenSet]));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

const DEFAULT_AUDIT_COLUMNS = [
  ["createdAt", "Thời gian tạo"],
  ["createdBy", "Người tạo"],
  ["updatedAt", "Thời gian cập nhật"],
  ["updatedBy", "Người cập nhật"]
];

const tableSelectionMap = new WeakMap();

const ACTION_STRING_SPECS = {
  "issue-disabled": { id: "issue-disabled", label: "Phát hành · chưa khả dụng", disabled: true, title: "Chưa tích hợp nhà cung cấp" },
  detail: { id: "detail", label: "Chi tiết" },
  edit: { id: "edit", label: "Sửa" },
  delete: { id: "delete", label: "Xóa", danger: true },
  confirm: { id: "confirm", label: "Gửi duyệt" },
  post: { id: "post", label: "Ghi nhận kho" },
  decision: { id: "decision", label: "Quyết định" }
};

function resolveActionSpec(act) {
  if (typeof act === "string") {
    return ACTION_STRING_SPECS[act] || { id: act, label: act };
  }
  return {
    id: act.id,
    label: act.label,
    danger: Boolean(act.danger),
    disabled: Boolean(act.disabled),
    hidden: Boolean(act.hidden),
    title: act.title || "",
    bulk: Boolean(act.bulk)
  };
}

function stripCellHtml(html) {
  return String(html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function exportTableRowsCsv(selectedRows, activeColumns, fileNamePrefix = "danh-sach") {
  if (!selectedRows.length) return;
  const escCsv = (val) => {
    const s = String(val ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headerLine = activeColumns.map(([, label]) => escCsv(t(label))).join(",");
  const dataLines = selectedRows.map((row) => activeColumns.map(([key, , customRenderer]) => {
    if (typeof customRenderer === "function") {
      return escCsv(stripCellHtml(customRenderer(row)));
    }
    const val = getValue(row, key);
    if (key === "changesJson" && typeof val === "string") {
      return escCsv(formatAuditSideSummary(val, "newValue"));
    }
    const rowCurrency = getValue(row, "currency") || null;
    return escCsv(formatValue(val, key, rowCurrency));
  }).join(","));
  const csvContent = `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
  try {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileNamePrefix}-${formatDateInput(new Date())}.csv`;
    document.body?.appendChild?.(a);
    a.click?.();
    a.remove?.();
    URL.revokeObjectURL?.(url);
  } catch {
    // Bỏ qua trong môi trường test không có Blob/URL
  }
  toast(t(`Đã xuất ${selectedRows.length} dòng ra CSV.`), "success");
}

function getRowSelectionKey(row, index) {
  const raw = getValue(row, "id") ?? getValue(row, "Id") ?? getValue(row, "visitId");
  return raw !== undefined && raw !== null && raw !== "" ? String(raw) : `__row_${index}`;
}

const TRASH_PERM_MAP = {
  distributors: "distributors",
  chains: "chains",
  territories: "territories",
  "ward-assignments": "territories",
  routes: "routes",
  outlets: "outlets",
  "outlet-drafts": "outlets",
  employees: "employees",
  products: "products",
  "product-attributes": "products",
  uoms: "products",
  "unit-conversions": "products",
  promotions: "promotions",
  contacts: "contacts",
  leads: "leads",
  "approval-workflows": "approvals",
  "automation-flows": "automation",
  roles: "roles",
  "report-templates": "reports",
  companies: "companies",
  "industry-profiles": "companies"
};

function canUserAccessTrash(trashResource, explicitPermResource = "") {
  if (!trashResource) return false;
  if (trashResource === "companies" || trashResource === "industry-profiles") return Boolean(state.user?.isPlatformAdmin);
  const resKey = explicitPermResource || TRASH_PERM_MAP[trashResource] || trashResource;
  return hasPermission(resKey, "restore");
}

const DELETE_ACTION_IDS = ["delete", "del-uom", "del-conv", "delete-wa", "cancel"];
// Phase 3b: "submit-doa" (gửi duyệt điểm bán nháp) và "coverage" (vùng phủ NPP) là thao tác ghi, cần quyền update của màn hình.
// Phase 3e: "adjust-stock" (điều chỉnh kiểm kê) cần quyền update; "post-receipt" (ghi tăng tồn từ phiếu nhập) cần quyền approve như BE.
// Phase 3f: gán điểm bán vào tuyến, phân công nhân sự, check-out viếng thăm và ngừng kế hoạch MCP cần quyền update.
// Phase 3g: viếng thăm, chuyển đổi và đánh dấu thất bại lead cần quyền update (BE bắt buộc leads:update).
const UPDATE_ACTION_IDS = ["edit", "edit-uom", "edit-company", "calc-promo", "apply-promo", "register", "submit-doa", "coverage", "adjust-stock", "route-outlets", "assign-employee", "checkout", "deactivate-plan", "visit", "convert", "lost"];
// Phase 3f: tạo phiên bản KPI, thêm báo cáo công tác và check-in nhanh từ lịch dự kiến tạo bản ghi mới, cần quyền create.
const CREATE_ACTION_IDS = ["kpi-version", "work-plan-report", "quick-checkin"];
// Phase 3d: "decision" (quyết định phiếu DOA) cần quyền approve, ẩn ở chế độ tập đoàn.
const APPROVE_ACTION_IDS = ["approve", "review", "return-ord", "issue-wh", "start-dlv", "deliver", "decision", "post-receipt"];

function isActionAllowedByPermission(actId, permKey) {
  // Chế độ xem toàn tập đoàn chỉ đọc: ẩn sửa, xóa, duyệt với mọi người dùng (BE trả 409 nếu vẫn gửi).
  if (isGroupContext() && [...DELETE_ACTION_IDS, ...UPDATE_ACTION_IDS, ...APPROVE_ACTION_IDS, ...CREATE_ACTION_IDS].includes(actId)) return false;
  if (!permKey || isAdminUser()) return true;
  const perms = state.user?.permissions || state.permissions;
  // Fail-closed (Phase 3a): chưa có ma trận quyền thì ẩn thao tác ghi; thao tác xem/xuất giữ hành vi cũ.
  if (!perms || typeof perms !== "object") {
    return ![...DELETE_ACTION_IDS, ...UPDATE_ACTION_IDS, ...APPROVE_ACTION_IDS, ...CREATE_ACTION_IDS].includes(actId);
  }
  if (DELETE_ACTION_IDS.includes(actId)) {
    return hasPermission(permKey, "delete");
  }
  if (UPDATE_ACTION_IDS.includes(actId)) {
    return hasPermission(permKey, "update");
  }
  if (APPROVE_ACTION_IDS.includes(actId)) {
    return hasPermission(permKey, "approve");
  }
  if (CREATE_ACTION_IDS.includes(actId)) {
    return hasPermission(permKey, "create");
  }
  if (actId === "export") {
    return hasPermission(permKey, "export");
  }
  return true;
}

const DEFAULT_TRASH_COLUMNS = [
  ["deletedAt", "Thời điểm xóa"],
  ["deletedBy", "Người xóa"]
];

/**
 * Tùy chọn thùng rác cho bảng. Truyền `view` (state riêng theo màn hình, Phase 3a) để lưu cờ "Đã xóa"
 * vào màn hình đó. Phase 3i: `state` không còn trường danh sách dùng chung; thiếu `view` thì cờ chỉ sống trong lần gọi này.
 */
export function trashFilterOptions(trashResource, onRefresh, permResource = "", view = null) {
  const target = view || { filters: {} };
  return {
    trashResource,
    permResource,
    showDeleted: Boolean(target.filters?.showDeleted),
    onToggleDeleted: (isDel) => {
      target.filters = { ...target.filters, showDeleted: Boolean(isDel) };
      target.pageNumber = 1;
      onRefresh();
    },
    onRefresh
  };
}

/**
 * Ở chế độ xem toàn tập đoàn, danh sách gộp dữ liệu nhiều công ty con: thêm cột "Công ty" ở đầu bảng
 * khi dòng dữ liệu có companyId (hoặc companyName) và màn hình chưa tự khai báo cột này.
 */
export function withGroupCompanyColumn(columns = [], rows = []) {
  if (!isGroupContext()) return columns;
  const hasCompanyColumn = columns.some(([key]) => /^company(Id|Name)$/i.test(String(key)));
  if (hasCompanyColumn) return columns;
  const hasCompanyData = Array.isArray(rows) && rows.some((row) => row && (row.companyName || row.companyId));
  if (!hasCompanyData) return columns;
  const companyColumn = ["companyName", "Công ty", (row) => escapeHtml(row?.companyName || getCompanyNameById(row?.companyId) || "—")];
  return [companyColumn, ...columns];
}

export function renderDataTable(region, opts = {}) {
  const {
    rows = [],
    columns = [],
    actions = [],
    search = "",
    onSearch = null,
    onServerSearch = null,
    viewState = null,
    sortBy = viewState?.sortBy || "",
    sortDir = viewState?.sortDir || "asc",
    onSortChange = null,
    toolbarHtml = "",
    paginated = false,
    pageNumber = 1,
    pageSize = 50,
    total = null,
    onPageChange = null,
    onPageSizeChange = null,
    tableKey = "",
    includeAuditColumns = true,
    emptyText = "Chưa có dữ liệu. Bạn có thể tải lại hoặc tạo bản ghi mới.",
    rowActionAttr = "data-row-action",
    disableSearch = false,
    selectable = true,
    selectedIds = null,
    onSelectionChange = null,
    bulkActions = [],
    onBulkDelete = null,
    bulkDeleteUrl = null,
    onRefresh = null,
    trashResource = "",
    permResource = "",
    showDeleted = false,
    onToggleDeleted = null,
    _keepColMenuOpen = false
  } = opts;

  const resolvedPermKey = permResource || TRASH_PERM_MAP[trashResource] || trashResource || "";
  const canRestoreTrash = canUserAccessTrash(trashResource, resolvedPermKey);
  const isDeletedView = Boolean(showDeleted && canRestoreTrash);

  const tableColumns = withGroupCompanyColumn(columns, rows);
  const existingKeys = new Set(tableColumns.map(([k]) => String(k).toLowerCase()));
  const baseAllColumns = includeAuditColumns
    ? [...tableColumns, ...DEFAULT_AUDIT_COLUMNS.filter(([k]) => !existingKeys.has(k.toLowerCase()))]
    : [...tableColumns];
  const allColumns = isDeletedView
    ? [...baseAllColumns, ...DEFAULT_TRASH_COLUMNS.filter(([k]) => !baseAllColumns.some(([bk]) => String(bk).toLowerCase() === k.toLowerCase()))]
    : baseAllColumns;

  const storageKey = getTableColumnStorageKey(allColumns, tableKey);
  const hiddenSet = loadHiddenColumns(storageKey);
  const visibleColumns = allColumns.filter(([key]) => !hiddenSet.has(String(key)));
  const activeColumns = visibleColumns.length ? visibleColumns : allColumns.slice(0, 1);

  const q = normalizeSearchText(search);
  const filtered = q ? rows.filter((row) => normalizeSearchText(JSON.stringify(row)).includes(q)) : [...rows];
  if (!onSortChange && sortBy) {
    const dir = String(sortDir).toLowerCase() === "desc" ? -1 : 1;
    filtered.sort((a, b) => {
      const va = getValue(a, sortBy);
      const vb = getValue(b, sortBy);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return normalizeSearchText(va).localeCompare(normalizeSearchText(vb)) * dir;
    });
  }

  // Duy trì trạng thái các dòng đang chọn theo từng vùng hiển thị danh sách
  let selectedSet = tableSelectionMap.get(region);
  if (selectedIds !== null) {
    selectedSet = new Set([...selectedIds].map(String));
    tableSelectionMap.set(region, selectedSet);
  } else if (!selectedSet) {
    selectedSet = new Set();
    tableSelectionMap.set(region, selectedSet);
  }
  const filteredByKey = new Map();
  filtered.forEach((row, index) => {
    filteredByKey.set(getRowSelectionKey(row, index), row);
  });
  for (const k of [...selectedSet]) {
    if (!filteredByKey.has(k)) selectedSet.delete(k);
  }

  const hasActions = typeof actions === "function" || actions.length > 0;
  const allowBulkDelete = Boolean(onBulkDelete || bulkDeleteUrl) && isActionAllowedByPermission("delete", resolvedPermKey);
  const supportsBulkDelete = !isDeletedView && allowBulkDelete;

  const searchHtml = disableSearch ? "" : `<input id="table-search" class="search-control" placeholder="${escapeHtml(t("Tìm kiếm..."))}" value="${escapeHtml(search)}" aria-label="${escapeHtml(t("Tìm kiếm"))}">`;
  const trashFilterHtml = trashResource && onToggleDeleted && canRestoreTrash
    ? `<select data-trash-filter class="filter-control" aria-label="${escapeHtml(t("Trạng thái thùng rác"))}">
        <option value="active" ${!isDeletedView ? "selected" : ""}>${escapeHtml(t("Đang hoạt động"))}</option>
        <option value="deleted" ${isDeletedView ? "selected" : ""}>${escapeHtml(t("Đã xóa (thùng rác)"))}</option>
      </select>`
    : "";

  const colPickerHtml = allColumns.length > 1
    ? `<div class="col-picker-wrap">
        <button type="button" class="button button-small ${hiddenSet.size ? "button-primary" : ""}" id="btn-col-picker" title="${escapeHtml(t("Tùy chọn bật/ẩn cột hiển thị"))}">⚙ ${escapeHtml(t("Cột"))} (${activeColumns.length}/${allColumns.length})</button>
        <div id="col-picker-menu" class="col-picker-menu" ${_keepColMenuOpen ? "" : "hidden"}>
          <div class="col-picker-head">
            <strong>${escapeHtml(t("Cột hiển thị"))}</strong>
            <button type="button" class="text-button" id="btn-col-reset">${escapeHtml(t("Mặc định"))}</button>
          </div>
          <div class="col-picker-list">
            ${allColumns.map(([key, label]) => {
              const checked = !hiddenSet.has(String(key)) || activeColumns.length === 1 && String(activeColumns[0][0]) === String(key);
              const disabled = checked && activeColumns.length <= 1;
              return `<label class="col-picker-item"><input type="checkbox" data-col-toggle="${escapeHtml(key)}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}><span>${escapeHtml(t(label))}</span></label>`;
            }).join("")}
          </div>
        </div>
      </div>`
    : "";

  const toolbar = `<div class="table-toolbar"><div class="toolbar-left">${searchHtml}${toolbarHtml}${trashFilterHtml}</div><div class="toolbar-right"><span class="cell-secondary">${escapeHtml(t(`${filtered.length} bản ghi`))}</span>${colPickerHtml}</div></div>`;

  // Tạo nội dung cho thanh thao tác tập trung phía trên bảng
  const buildActionBarContent = () => {
    const selectedEntries = [...selectedSet].map((k) => [k, filteredByKey.get(k)]).filter(([, r]) => Boolean(r));
    const count = selectedEntries.length;
    const canExportCsv = !resolvedPermKey || isActionAllowedByPermission("export", resolvedPermKey);
    const exportCsvBtnHtml = (countLabel = "", disabled = false) => {
      if (!canExportCsv) return "";
      if (disabled) {
        return `<button type="button" class="text-button" disabled title="${escapeHtml(t("Chọn ít nhất 1 dòng để xuất CSV"))}">⬇ ${escapeHtml(t("Xuất CSV"))}</button>`;
      }
      const label = countLabel ? `Xuất CSV (${countLabel})` : "Xuất CSV";
      return `<button type="button" class="text-button" data-bulk-export-csv>⬇ ${escapeHtml(t(label))}</button>`;
    };

    // Khi đang ở bộ lọc Đã xóa (thùng rác): chỉ cho phép xem chi tiết, xuất CSV và khôi phục
    if (isDeletedView) {
      if (count === 0) {
        return `
          <div class="action-bar-info">
            <span class="action-bar-hint">${escapeHtml(t("Đang xem dữ liệu đã xóa — tích chọn 1 hoặc nhiều dòng để khôi phục"))}</span>
          </div>
          <div class="action-bar-buttons">
            <button type="button" class="text-button" disabled>↺ ${escapeHtml(t("Khôi phục"))}</button>
            ${exportCsvBtnHtml("", true)}
          </div>
        `;
      }
      if (count === 1) {
        const [rowKey, row] = selectedEntries[0];
        const realId = getValue(row, "id") ?? getValue(row, "Id") ?? getValue(row, "visitId") ?? rowKey;
        const canDetail = (typeof actions === "function" ? actions(row) : actions).map(resolveActionSpec).some((a) => a.id === "detail" && !a.hidden);
        return `
          <div class="action-bar-info">
            <span class="badge badge-info">${escapeHtml(t("Đã chọn 1 dòng"))}</span>
            <button type="button" class="text-button" data-clear-selection>${escapeHtml(t("Bỏ chọn"))}</button>
          </div>
          <div class="action-bar-buttons">
            ${canDetail ? `<button class="text-button" ${rowActionAttr}="detail" data-id="${escapeHtml(realId)}" type="button">${escapeHtml(t("Chi tiết"))}</button>` : ""}
            <button type="button" class="button button-primary button-small" data-bulk-restore>↺ ${escapeHtml(t("Khôi phục"))}</button>
            ${exportCsvBtnHtml("1")}
          </div>
        `;
      }
      return `
        <div class="action-bar-info">
          <span class="badge badge-info">${escapeHtml(t(`Đã chọn ${count} dòng`))}</span>
          <button type="button" class="text-button" data-clear-selection>${escapeHtml(t("Bỏ chọn"))}</button>
        </div>
        <div class="action-bar-buttons">
          <button type="button" class="button button-primary button-small" data-bulk-restore>↺ ${escapeHtml(t(`Khôi phục đã chọn (${count})`))}</button>
          ${exportCsvBtnHtml(String(count))}
        </div>
      `;
    }

    if (count === 0) {
      const staticSpecs = Array.isArray(actions)
        ? actions.map(resolveActionSpec).filter((a) => !a.hidden && isActionAllowedByPermission(a.id, resolvedPermKey))
        : [];
      const previewBtns = staticSpecs.length
        ? staticSpecs.map((a) => `<button class="text-button ${a.danger ? "button-danger" : ""}" disabled title="${escapeHtml(t("Chọn 1 dòng để thao tác"))}" type="button">${escapeHtml(t(a.label))}</button>`).join("")
        : (hasActions ? `<button class="text-button" disabled title="${escapeHtml(t("Chọn 1 dòng để hiện các nút thao tác"))}" type="button">${escapeHtml(t("Chi tiết"))}</button>` : "");
      return `
        <div class="action-bar-info">
          <span class="action-bar-hint">${escapeHtml(t("Tích chọn 1 dòng để thao tác chi tiết, hoặc nhiều dòng để thao tác hàng loạt"))}</span>
        </div>
        <div class="action-bar-buttons">
          ${previewBtns}
          ${exportCsvBtnHtml("", true)}
        </div>
      `;
    }

    if (count === 1) {
      const [rowKey, row] = selectedEntries[0];
      const realId = getValue(row, "id") ?? getValue(row, "Id") ?? getValue(row, "visitId") ?? rowKey;
      const resolvedActs = (typeof actions === "function" ? actions(row) : actions)
        .map(resolveActionSpec)
        .filter((a) => !a.hidden && isActionAllowedByPermission(a.id, resolvedPermKey));
      const actBtns = resolvedActs.map((a) => `<button class="text-button ${a.danger ? "button-danger" : ""}" ${rowActionAttr}="${escapeHtml(a.id)}" data-id="${escapeHtml(realId)}" ${a.disabled ? "disabled" : ""} title="${escapeHtml(t(a.title || ""))}" type="button">${escapeHtml(t(a.label))}</button>`).join("");
      const customBulkBtns = bulkActions.map((b) => `<button type="button" class="text-button ${b.danger ? "button-danger" : ""}" data-custom-bulk="${escapeHtml(b.id)}">${escapeHtml(t(b.label))}</button>`).join("");
      return `
        <div class="action-bar-info">
          <span class="badge badge-info">${escapeHtml(t("Đã chọn 1 dòng"))}</span>
          <button type="button" class="text-button" data-clear-selection>${escapeHtml(t("Bỏ chọn"))}</button>
        </div>
        <div class="action-bar-buttons">
          ${actBtns}
          ${customBulkBtns}
          ${exportCsvBtnHtml("1")}
        </div>
      `;
    }

    // Trường hợp chọn từ 2 dòng trở lên: ưu tiên thao tác hàng loạt và khóa thao tác chỉ dành cho 1 dòng
    const staticSpecs = Array.isArray(actions)
      ? actions.map(resolveActionSpec).filter((a) => !a.hidden && !(supportsBulkDelete && a.id === "delete") && isActionAllowedByPermission(a.id, resolvedPermKey))
      : [];
    const singleOnlyDisabledBtns = staticSpecs.map((a) => `<button class="text-button ${a.danger ? "button-danger" : ""}" disabled title="${escapeHtml(t("Chỉ áp dụng khi chọn 1 dòng"))}" type="button">${escapeHtml(t(a.label))}</button>`).join("");
    const customBulkBtns = bulkActions.map((b) => `<button type="button" class="text-button ${b.danger ? "button-danger" : ""}" data-custom-bulk="${escapeHtml(b.id)}">${escapeHtml(t(`${b.label} (${count})`))}</button>`).join("");
    const bulkDeleteBtn = supportsBulkDelete
      ? `<button type="button" class="text-button button-danger" data-bulk-delete>🗑 ${escapeHtml(t(`Xóa đã chọn (${count})`))}</button>`
      : "";
    return `
      <div class="action-bar-info">
        <span class="badge badge-info">${escapeHtml(t(`Đã chọn ${count} dòng`))}</span>
        <button type="button" class="text-button" data-clear-selection>${escapeHtml(t("Bỏ chọn"))}</button>
      </div>
      <div class="action-bar-buttons">
        ${singleOnlyDisabledBtns}
        ${customBulkBtns}
        ${bulkDeleteBtn}
        ${exportCsvBtnHtml(String(count))}
      </div>
    `;
  };

  const showActionBar = selectable && (hasActions || filtered.length > 0);
  const actionBarHtml = showActionBar
    ? `<div class="table-action-bar ${selectedSet.size > 0 ? "has-selection" : ""}" data-action-bar>${buildActionBarContent()}</div>`
    : "";

  const tableRows = filtered.map((row, rowIndex) => {
    const rowKey = getRowSelectionKey(row, rowIndex);
    const isSelected = selectable && selectedSet.has(rowKey);
    const cells = activeColumns.map((col, index) => {
      const [key, label, customRenderer] = col;
      let display;
      if (typeof customRenderer === "function") {
        display = customRenderer(row);
      } else {
        let value = getValue(row, key);
        if (key === "changesJson" && typeof value === "string") {
          value = formatAuditSideSummary(value, "newValue");
        }
        if (/^(payload|payloadJson|content|requestSummary|responseSummary)$/i.test(key)) {
          value = String(value || "").slice(0, 100);
        }
        if (/^(status|orderStatus|reviewStatus|deliveryStatus|approvalStatus|isActive|alertColor|stage)$/i.test(key)) {
          display = statusBadge(value);
        } else if (key === "createdBy" || key === "updatedBy") {
          const empKey = key === "createdBy" ? "createdByEmployeeId" : "updatedByEmployeeId";
          const rawActor = value || getValue(row, empKey) || "";
          const resolved = resolveActorDisplayName(value, row, key === "createdBy" ? "created" : "updated");
          display = resolved
            ? `<span data-actor-id="${escapeHtml(String(rawActor))}">${escapeHtml(resolved)}</span>`
            : "—";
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

    const selectCell = selectable
      ? `<td class="col-select" data-label="${escapeHtml(t("Chọn"))}"><input type="checkbox" class="table-checkbox" data-row-select="${escapeHtml(rowKey)}" ${isSelected ? "checked" : ""} aria-label="${escapeHtml(t("Chọn dòng"))}"></td>`
      : "";
    return `<tr data-row-id="${escapeHtml(rowKey)}" class="${isSelected ? "is-selected" : ""}">${selectCell}${cells}</tr>`;
  }).join("");

  const allSelected = selectable && filtered.length > 0 && selectedSet.size === filtered.length;
  const selectHeader = selectable
    ? `<th class="col-select"><input type="checkbox" class="table-checkbox" data-select-all aria-label="${escapeHtml(t("Chọn tất cả"))}" ${allSelected ? "checked" : ""} ${filtered.length === 0 ? "disabled" : ""}></th>`
    : "";
  const header = `${selectHeader}${activeColumns.map(([key, label]) => {
    const isActive = String(sortBy || "").toLowerCase() === String(key).toLowerCase();
    const arrow = isActive ? (String(sortDir).toLowerCase() === "desc" ? "↓" : "↑") : "⇅";
    return `<th class="sortable-th ${isActive ? "is-sorted" : ""}" data-sort-key="${escapeHtml(key)}" title="${escapeHtml(t("Nhấn để sắp xếp tăng/giảm dần"))}">${escapeHtml(t(label))} <span class="sort-indicator">${arrow}</span></th>`;
  }).join("")}`;
  const pageSizeSelectHtml = paginated
    ? `<select data-page-size-select class="filter-control" aria-label="${escapeHtml(t("Số bản ghi mỗi trang"))}">${[50, 100, 200].map((n) => `<option value="${n}" ${Number(pageSize) === n ? "selected" : ""}>${n} / ${escapeHtml(t("trang"))}</option>`).join("")}</select>`
    : "";
  const pagination = paginated
    ? `<div class="pagination"><span>${escapeHtml(t(`Tổng ${total ?? rows.length} bản ghi · Trang ${pageNumber}`))}</span><div class="pagination-controls">${pageSizeSelectHtml}<button type="button" data-page-step="-1" aria-label="${escapeHtml(t("Trang trước"))}" ${pageNumber <= 1 ? "disabled" : ""}>‹</button><button type="button" class="active" aria-current="page" disabled>${pageNumber}</button><button type="button" data-page-step="1" aria-label="${escapeHtml(t("Trang sau"))}" ${rows.length < pageSize ? "disabled" : ""}>›</button></div></div>`
    : "";

  const wasSearchFocused = Boolean(
    region && typeof region.contains === "function" && globalThis.document?.activeElement?.id === "table-search" &&
    region.contains(globalThis.document.activeElement)
  );
  region.innerHTML = `<div class="table-panel">${toolbar}${actionBarHtml}<div class="table-wrap ${window.innerWidth <= 620 ? "mobile-cards" : ""}"><table><thead><tr>${header}</tr></thead><tbody>${tableRows || `<tr><td colspan="${activeColumns.length + Number(selectable)}"><div class="empty-state"><div class="empty-icon">⌕</div><strong>${escapeHtml(t(q ? "Không tìm thấy kết quả phù hợp." : emptyText))}</strong></div></td></tr>`}</tbody></table></div>${pagination}</div>`;

  // Gắn xử lý cho thanh thao tác tập trung (bỏ chọn, xuất CSV, xóa/thao tác hàng loạt)
  const bindActionBarHandlers = () => {
    const bar = region.querySelector?.("[data-action-bar]");
    if (!bar) return;
    bar.querySelector?.("[data-clear-selection]")?.addEventListener("click", () => {
      selectedSet.clear();
      syncSelectionUi();
    });
    bar.querySelector?.("[data-bulk-export-csv]")?.addEventListener("click", () => {
      const selectedRows = [...selectedSet].map((k) => filteredByKey.get(k)).filter(Boolean);
      exportTableRowsCsv(selectedRows, activeColumns, tableKey || state.page || "danh-sach");
    });
    bar.querySelector?.("[data-bulk-delete]")?.addEventListener("click", async () => {
      const selectedRows = [...selectedSet].map((k) => filteredByKey.get(k)).filter(Boolean);
      if (!selectedRows.length) return;
      if (onBulkDelete) {
        await onBulkDelete(selectedRows);
        selectedSet.clear();
        syncSelectionUi();
        return;
      }
      if (!bulkDeleteUrl) return;
      if (!globalThis.confirm?.(t(`Xác nhận xóa ${selectedRows.length} bản ghi đã chọn?`))) return;
      let okCount = 0;
      let errMsg = "";
      for (const r of selectedRows) {
        const id = getValue(r, "id") ?? getValue(r, "Id") ?? getValue(r, "visitId");
        const targetUrl = typeof bulkDeleteUrl === "function" ? bulkDeleteUrl(r) : `${bulkDeleteUrl}/${encodeURIComponent(id)}`;
        try {
          await api(targetUrl, { method: "DELETE" });
          okCount += 1;
        } catch (err) {
          errMsg = err.message || errMsg;
        }
      }
      selectedSet.clear();
      if (okCount > 0) toast(t(`Đã xóa ${okCount}/${selectedRows.length} bản ghi.`), errMsg ? "warning" : "success");
      if (errMsg && okCount === 0) toast(errMsg, "error");
      await onRefresh?.();
    });
    bar.querySelector?.("[data-bulk-restore]")?.addEventListener("click", async () => {
      const selectedRows = [...selectedSet].map((k) => filteredByKey.get(k)).filter(Boolean);
      const ids = selectedRows
        .map((r) => getValue(r, "id") ?? getValue(r, "Id") ?? getValue(r, "visitId"))
        .filter(Boolean);
      if (!ids.length || !trashResource) return;
      if (!globalThis.confirm?.(t(`Khôi phục ${ids.length} bản ghi đã chọn?`))) return;
      try {
        const res = await api("/api/dms/restore", { method: "POST", body: { resource: trashResource, ids } });
        selectedSet.clear();
        toast(t(`Đã khôi phục ${res?.restoredCount ?? ids.length} bản ghi.`), "success");
        await onRefresh?.();
      } catch (err) {
        toast(err.message, "error");
      }
    });
    (bar.querySelectorAll?.("[data-custom-bulk]") || []).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const spec = bulkActions.find((b) => String(b.id) === String(btn.dataset.customBulk));
        const selectedRows = [...selectedSet].map((k) => filteredByKey.get(k)).filter(Boolean);
        if (spec?.onClick && selectedRows.length) {
          await spec.onClick(selectedRows);
          selectedSet.clear();
          syncSelectionUi();
        }
      });
    });
  };

  // Cập nhật tại chỗ trạng thái chọn và thanh thao tác mà không render lại bộ lọc bên ngoài
  const syncSelectionUi = () => {
    const selectAllEl = region.querySelector?.("[data-select-all]");
    if (selectAllEl) {
      selectAllEl.checked = filtered.length > 0 && selectedSet.size === filtered.length;
      selectAllEl.indeterminate = selectedSet.size > 0 && selectedSet.size < filtered.length;
    }
    (region.querySelectorAll?.("[data-row-select]") || []).forEach((cb) => {
      const k = String(cb.dataset?.rowSelect || cb.getAttribute?.("data-row-select") || "");
      cb.checked = selectedSet.has(k);
    });
    (region.querySelectorAll?.("tbody tr[data-row-id]") || []).forEach((tr) => {
      const k = String(tr.dataset?.rowId || tr.getAttribute?.("data-row-id") || "");
      tr.classList?.toggle("is-selected", selectedSet.has(k));
    });
    const bar = region.querySelector?.("[data-action-bar]");
    if (bar) {
      bar.classList?.toggle("has-selection", selectedSet.size > 0);
      bar.innerHTML = buildActionBarContent();
      bindActionBarHandlers();
    }
    if (onSelectionChange) {
      const selectedRows = [...selectedSet].map((k) => filteredByKey.get(k)).filter(Boolean);
      onSelectionChange(selectedRows, [...selectedSet]);
    }
  };

  if (selectable) {
    bindActionBarHandlers();
    const selectAllEl = region.querySelector?.("[data-select-all]");
    if (selectAllEl) {
      selectAllEl.indeterminate = selectedSet.size > 0 && selectedSet.size < filtered.length;
      selectAllEl.addEventListener("change", (ev) => {
        if (ev.target.checked) {
          for (const k of filteredByKey.keys()) selectedSet.add(k);
        } else {
          selectedSet.clear();
        }
        syncSelectionUi();
      });
    }
    (region.querySelectorAll?.("[data-row-select]") || []).forEach((cb) => {
      cb.addEventListener("change", (ev) => {
        const k = String(ev.target.dataset?.rowSelect || ev.target.getAttribute?.("data-row-select") || "");
        if (!k) return;
        if (ev.target.checked) selectedSet.add(k);
        else selectedSet.delete(k);
        syncSelectionUi();
      });
    });
    // Cho phép nhấp vào dòng (ngoài nút/ô nhập liệu) để chọn nhanh; nhấp đúp để mở chi tiết
    (region.querySelectorAll?.("tbody tr[data-row-id]") || []).forEach((tr) => {
      tr.addEventListener("click", (ev) => {
        if (ev.target?.closest?.("input, button, a, select, label")) return;
        if (globalThis.window?.getSelection?.()?.toString?.()) return;
        const k = String(tr.dataset?.rowId || tr.getAttribute?.("data-row-id") || "");
        if (!k) return;
        if (selectedSet.has(k)) selectedSet.delete(k);
        else selectedSet.add(k);
        syncSelectionUi();
      });
      tr.addEventListener("dblclick", (ev) => {
        if (ev.target?.closest?.("input, button, a, select, label")) return;
        const detailBtn = tr.querySelector('[data-row-action="detail"], [data-row-action="edit-perms"], [data-row-action="edit"]');
        if (detailBtn) detailBtn.click();
      });
    });
  }

  region.querySelector?.("[data-trash-filter]")?.addEventListener("change", (ev) => {
    selectedSet.clear();
    onToggleDeleted?.(ev.target.value === "deleted");
  });

  const colPickerBtn = $("#btn-col-picker", region);
  const colPickerMenu = $("#col-picker-menu", region);
  colPickerBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    if (colPickerMenu) colPickerMenu.hidden = !colPickerMenu.hidden;
  });
  $("#btn-col-reset", region)?.addEventListener("click", () => {
    saveHiddenColumns(storageKey, new Set());
    renderDataTable(region, { ...opts, _keepColMenuOpen: false });
  });
  (region.querySelectorAll?.("[data-col-toggle]") || []).forEach((chk) => {
    chk.addEventListener("change", (event) => {
      const colKey = String(event.target.dataset.colToggle);
      const nextHidden = loadHiddenColumns(storageKey);
      if (event.target.checked) nextHidden.delete(colKey);
      else nextHidden.add(colKey);
      // Không cho ẩn toàn bộ cột
      if (nextHidden.size < allColumns.length) {
        saveHiddenColumns(storageKey, nextHidden);
        renderDataTable(region, { ...opts, _keepColMenuOpen: true });
      }
    });
  });

  (region.querySelectorAll?.("[data-sort-key]") || []).forEach((th) => {
    th.addEventListener("click", () => {
      const colKey = th.dataset.sortKey;
      const isSame = String(sortBy || "").toLowerCase() === String(colKey).toLowerCase();
      const nextDir = isSame && String(sortDir).toLowerCase() === "asc" ? "desc" : "asc";
      // Phase 3i: chỉ ghi vào state riêng của màn hình; bảng không có viewState sắp xếp cục bộ qua opts.
      if (viewState) {
        viewState.sortBy = colKey;
        viewState.sortDir = nextDir;
      }
      if (onSortChange) {
        onSortChange(colKey, nextDir);
      } else {
        renderDataTable(region, { ...opts, sortBy: colKey, sortDir: nextDir });
      }
    });
  });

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
  if (wasSearchFocused && searchInput) {
    searchInput.focus();
    const len = searchInput.value.length;
    searchInput.setSelectionRange?.(len, len);
  }
  if (searchInput && onServerSearch) {
    let timer = null;
    searchInput.addEventListener("input", (event) => {
      const val = event.target.value;
      clearTimeout(timer);
      timer = setTimeout(() => onServerSearch(val), 350);
    });
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        clearTimeout(timer);
        onServerSearch(searchInput.value);
      }
    });
  } else if (searchInput && onSearch) {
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

const AUDIT_IGNORED_FIELDS = new Set(["id", "companyId", "isDeleted", "createdAt", "updatedAt", "deletedAt", "deletedBy"]);

const FIELD_LABELS = {
  customFieldsJson: "Trường tùy chỉnh",
  customFields: "Trường tùy chỉnh",
  industryProfileCode: "Ngành nghề",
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
  stage: "Giai đoạn",
  orderNumber: "Mã đơn hàng",
  orderType: "Loại đơn",
  orderStatus: "Trạng thái đơn",
  reviewStatus: "Trạng thái duyệt",
  deliveryStatus: "Trạng thái giao",
  salesPeriod: "Kỳ doanh số",
  subtotal: "Tạm tính",
  discountAmount: "Giảm giá",
  taxAmount: "Thuế",
  total: "Tổng tiền",
  outletType: "Loại điểm bán",
  approvalStatus: "Trạng thái duyệt",
  latitude: "Vĩ độ",
  longitude: "Kinh độ",
  sellOutAutoCancelHours: "Tự hủy Sell-out (giờ)",
  salesPeriodCutoffDay: "Ngày chốt kỳ doanh số",
  salesPeriodCutoffHour: "Giờ chốt kỳ doanh số",
  defaultCurrencyCode: "Tiền tệ mặc định",
  timeZoneId: "Múi giờ",
  minTimeVisitMinutes: "Thời gian viếng thăm tối thiểu (phút)",
  gpsRadiusMeters: "Bán kính GPS (mét)",
  maxBusinessDaysPerMonth: "Số ngày công tác tối đa/tháng",
  isDefault: "Mặc định",
  allocationPriority: "Ưu tiên xuất kho",
  note: "Ghi chú",
  description: "Mô tả",
  reason: "Lý do",
  startDate: "Từ ngày",
  endDate: "Đến ngày",
  occurredAt: "Thời gian",
  actor: "Người thực hiện",
  action: "Thao tác",
  isAvailableForSellIn: "Bán Sell-in",
  isAvailableForSellOut: "Bán Sell-out",
  trackLotAndExpiry: "Theo dõi Lô/HSD",
  startLocation: "Điểm bắt đầu",
  endLocation: "Điểm kết thúc",
  allowedGpsRadiusMeters: "Sai số GPS riêng (m)",
  effectiveGpsRadiusMeters: "Sai số GPS áp dụng (m)",
  inheritedGpsRadiusMeters: "Sai số GPS mặc định kênh (m)",
  gtGpsRadiusMeters: "Sai số GPS kênh GT (m)",
  mtGpsRadiusMeters: "Sai số GPS kênh MT (m)",
  cycleType: "Chu kỳ tuyến",
  taxCode: "Mã số thuế",
  representativeBirthDate: "Ngày sinh người đại diện",
  birthDate: "Ngày sinh",
  jobTitle: "Chức danh",
  team: "Nhóm",
  contactType: "Loại liên hệ",
  rfmSegment: "Phân khúc khách hàng",
  sourceDepartment: "Phòng ban nguồn",
  score: "Điểm đánh giá",
  probability: "Xác suất thành công (%)",
  assignedTo: "Người phụ trách",
  documentType: "Loại phiếu duyệt",
  currentStep: "Bước hiện tại",
  totalSteps: "Tổng số bước",
  requester: "Người gửi yêu cầu",
  amount: "Giá trị",
  invoiceNumber: "Số hóa đơn",
  buyerName: "Tên người mua",
  buyerTaxNumber: "Mã số thuế người mua",
  buyerEmail: "Email người mua",
  provider: "Nhà cung cấp",
  recipient: "Người nhận",
  content: "Nội dung",
  integration: "Hệ thống tích hợp",
  operation: "Thao tác",
  referenceId: "Mã tham chiếu",
  responseSummary: "Tóm tắt phản hồi",
  requestSummary: "Tóm tắt yêu cầu",
  hierarchyLevel: "Cấp bậc",
  documentNumber: "Số chứng từ",
  salesPeriod: "Kỳ doanh số",
  soType: "Phân loại đơn",
  isInRoute: "Trong tuyến",
  returnedFromStatus: "Trả từ bước",
  manualDiscount: "Chiết khấu tay",
  partialDeliveryDeadlineAt: "Hạn giao bù",
  promoCalculatedAt: "Thời điểm tính khuyến mãi",
  promoConfirmedAt: "Thời điểm áp dụng khuyến mãi",
  submittedAt: "Thời điểm gửi duyệt",
  issuedAt: "Thời điểm xuất kho",
  shippingStartedAt: "Thời điểm bắt đầu giao",
  completedAt: "Thời điểm hoàn thành",
  returnedAt: "Thời điểm trả đơn",
  cancelledAt: "Thời điểm hủy đơn",
  orderedAt: "Thời điểm đặt hàng",
  acceptedAt: "Thời điểm duyệt",
  reviewedAt: "Thời điểm xét duyệt",
  deliveredAt: "Thời điểm giao hàng",
  postedAt: "Thời điểm ghi sổ",
  approvedAt: "Thời điểm phê duyệt",
  activatedAt: "Thời điểm kích hoạt",
  nextActivityAt: "Hoạt động tiếp theo",
  lastVisitedAt: "Lần viếng thăm gần nhất",
  changedAt: "Thời điểm thay đổi",
  reportedAt: "Thời điểm báo cáo",
  stockedAt: "Thời điểm cập nhật tồn",
  checkInAt: "Thời điểm vào (check-in)",
  checkOutAt: "Thời điểm ra (check-out)",
  installedAt: "Thời điểm lắp đặt",
  checkInLatitude: "Vĩ độ check-in",
  checkInLongitude: "Kinh độ check-in",
  checkOutLatitude: "Vĩ độ check-out",
  checkOutLongitude: "Kinh độ check-out",
  distanceMeters: "Sai số GPS (m)",
  visitMode: "Hình thức viếng thăm",
  visitOutcomeType: "Kết quả viếng thăm",
  visitPurpose: "Mục đích viếng thăm",
  outcome: "Ghi chú kết quả",
  materialType: "Loại vật phẩm",
  onHandQuantity: "Tồn thực tế",
  reservedQuantity: "Đang giữ",
  availableQuantity: "Tồn khả dụng",
  lotNumber: "Số lô",
  productionDate: "Ngày sản xuất",
  expirationDate: "Hạn sử dụng",
  remainingPercent: "Tỷ lệ còn lại (%)",
  alertColor: "Mức cảnh báo",
  criterionType: "Tiêu chí áp dụng",
  minValue: "Ngưỡng tối thiểu",
  maxValue: "Ngưỡng tối đa",
  frequencyType: "Tần suất viếng thăm",
  visitsPerPeriod: "Số lượt mỗi kỳ",
  preferredDays: "Ngày ưu tiên",
  sequenceOrder: "Thứ tự",
  source: "Nguồn dữ liệu",
  sourceReference: "Mã tham chiếu nguồn",
  workType: "Loại lịch làm việc",
  isOffline: "Chế độ ngoại tuyến",
  addressText: "Địa chỉ ghi nhận",
  eventType: "Loại sự kiện",
  promotionType: "Hình thức khuyến mãi",
  rewardValue: "Giá trị thưởng",
  minOrderAmount: "Đơn tối thiểu",
  maxRegistrationsPerOutlet: "Số suất tối đa / điểm bán",
  freeQuantity: "Số lượng tặng",
  allowStacking: "Cho phép gộp khuyến mãi",
  isBackgroundDefault: "Khuyến mãi nền mặc định",
  discount: "Chiết khấu",
  tax: "Thuế",
  targetModel: "Đối tượng áp dụng",
  triggerType: "Điều kiện kích hoạt",
  intervalNumber: "Số lượng chu kỳ lặp",
  intervalUnit: "Đơn vị lặp",
  numberOfCalls: "Số lần thực thi",
  priority: "Độ ưu tiên",
  runAtTime: "Giờ chạy",
  actionType: "Hành động thực thi",
  nextRunAtUtc: "Lần chạy kế tiếp",
  lastRunAtUtc: "Lần chạy gần nhất",
  lastRunStatus: "Trạng thái lần chạy cuối",
  lastRunSummary: "Tóm tắt lần chạy cuối",
  companyName: "Công ty",
  companyCode: "Mã công ty",
  distributorName: "Nhà phân phối",
  chainName: "Hệ thống chuỗi",
  territoryName: "Địa bàn",
  routeName: "Tuyến bán hàng",
  employeeName: "Nhân sự",
  outletName: "Điểm bán",
  warehouseName: "Kho",
  salesAreaName: "Khu vực bán hàng",
  provinceName: "Tỉnh/thành",
  wardName: "Phường/xã",
  parentProductName: "Sản phẩm gốc",
  variantCount: "Số biến thể",
  weightedScore: "Điểm KPI (%)",
  plannedFor: "Ngày dự kiến",
  visitStatus: "Trạng thái viếng thăm",
  isCompleted: "Đã hoàn tất",
  entityType: "Loại đối tượng",
  sellOutPartialDeliveryMaxHours: "Thời hạn giao bù tối đa (giờ)",
  promoEvaluationDateMode: "Mốc xét hiệu lực khuyến mãi",
  sellOutDraftPromoHoldHours: "Thời hạn giữ khuyến mãi đơn nháp (giờ)",
  autoAssignOutletSalesRepByWard: "Tự động gán nhân sự theo phường",
  allowOfflineCheckIn: "Cho phép chấm công ngoại tuyến",
  requireOutletPhoneOtp: "Yêu cầu xác thực OTP số điện thoại",
  allowMultipleOrdersPerOutletPerDay: "Cho phép nhiều đơn bán trong ngày",
  enableMobileOrderCreation: "Cho phép tạo đơn trên di động",
  enableLotDateFefo: "Bật quản lý lô/hạn sử dụng (FEFO)",
  enableMinMaxStockAlert: "Bật cảnh báo tồn kho tối thiểu/tối đa",
  shareCatalogInGroup: "Chia sẻ danh mục trong tập đoàn",
  requireLatestAppVersion: "Bắt buộc phiên bản ứng dụng mới nhất",
  minAppVersion: "Phiên bản ứng dụng tối thiểu",
  workPlanLockDayOfMonth: "Ngày khóa lịch công tác hàng tháng",
  deletedAt: "Thời điểm xóa",
  deletedBy: "Người xóa"
};

export function formatAuditAction(action) {
  const map = {
    Added: "Tạo mới",
    Created: "Tạo mới",
    Modified: "Cập nhật",
    Updated: "Cập nhật",
    SoftDeleted: "Xóa",
    Deleted: "Xóa",
    Restored: "Khôi phục",
    Approved: "Phê duyệt",
    Rejected: "Từ chối",
    Submitted: "Gửi duyệt",
    Cancelled: "Hủy",
    Completed: "Hoàn tất"
  };
  return t(map[String(action || "").trim()] || String(action || "Cập nhật"));
}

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
    const actor = getValue(item, "actor") || t("Hệ thống");
    const actionLabel = formatAuditAction(getValue(item, "action") || "Updated");
    const diffs = parseAuditChanges(getValue(item, "changesJson"));
    if (!diffs.length) {
      flatRows.push({ time, actor, actionLabel, field: "—", oldValue: "—", newValue: "—" });
      continue;
    }
    for (const d of diffs) {
      flatRows.push({
        time,
        actor,
        actionLabel,
        field: formatFieldLabel(d.field),
        oldValue: formatAuditCell(d.oldValue, d.field),
        newValue: formatAuditCell(d.newValue, d.field)
      });
    }
  }
  if (!flatRows.length) return "";
  return `<div class="panel-header" style="margin:18px 0 10px"><h2>${escapeHtml(t("Lịch sử thay đổi"))}</h2></div><div class="table-wrap"><table><thead><tr><th>${escapeHtml(t("Thời gian"))}</th><th>${escapeHtml(t("Người dùng"))}</th><th>${escapeHtml(t("Thao tác"))}</th><th>${escapeHtml(t("Trường"))}</th><th>${escapeHtml(t("Giá trị cũ"))}</th><th>${escapeHtml(t("Giá trị mới"))}</th></tr></thead><tbody>${flatRows.map((r) => `<tr><td>${escapeHtml(r.time)}</td><td>${escapeHtml(r.actor)}</td><td><span class="badge badge-info">${escapeHtml(r.actionLabel)}</span></td><td>${escapeHtml(r.field)}</td><td>${escapeHtml(r.oldValue)}</td><td>${escapeHtml(r.newValue)}</td></tr>`).join("")}</tbody></table></div>`;
}

// Các trường kỹ thuật nội bộ, khóa ngoại DB và trường đã đưa lên hero/metadata không hiển thị lặp trong grid Chi tiết
const DETAIL_HIDDEN_KEYS = /^(id|createdByEmployeeId|updatedByEmployeeId|.*Id|.*Json|companyGroupId|provinceCode|wardCode|createdBy|updatedBy|createdByName|updatedByName|createdAt|updatedAt|colorHex|idempotencyKey|passwordHash|securityStamp|concurrencyStamp|isDeleted|deletedAt|deletedBy|wardCodes|wardNames|logoUrl|imageUrl|photoUrl|rowVersion|statusSequence|lines|deliveries|outlets|reports|actions|steps|permissions|values|comboItems|ruleItems|rewardItems|metrics|kpiConfiguration|logs|payload|customFields)$/i;

function buildDetailHeroHtml(row, fallbackTitle) {
  const primaryName = getValue(row, "name") || getValue(row, "fullName") || getValue(row, "title") || getValue(row, "documentNumber") || getValue(row, "orderNumber") || getValue(row, "code") || fallbackTitle;
  const code = getValue(row, "code");
  const channel = getValue(row, "channel") || getValue(row, "businessChannel");
  const status = getValue(row, "status");
  const isActive = getValue(row, "isActive");
  const createdAt = getValue(row, "createdAt");
  const updatedAt = getValue(row, "updatedAt");
  const rawCreatedActor = getValue(row, "createdBy") || getValue(row, "createdByEmployeeId") || "";
  const rawUpdatedActor = getValue(row, "updatedBy") || getValue(row, "updatedByEmployeeId") || "";
  const createdBy = resolveActorDisplayName(getValue(row, "createdBy"), row, "created");
  const updatedBy = resolveActorDisplayName(getValue(row, "updatedBy"), row, "updated");

  const badges = [];
  if (code && String(code) !== String(primaryName)) badges.push(`<span class="detail-badge detail-badge-code">${escapeHtml(String(code))}</span>`);
  if (channel) badges.push(`<span class="detail-badge detail-badge-channel">${escapeHtml(String(channel))}</span>`);
  if (status) {
    badges.push(`<span class="detail-badge detail-badge-status">${escapeHtml(formatValue(status, "status"))}</span>`);
  } else if (typeof isActive === "boolean") {
    badges.push(`<span class="detail-badge ${isActive ? "detail-badge-active" : "detail-badge-inactive"}">${escapeHtml(t(isActive ? "Đang bật" : "Đã tắt"))}</span>`);
  }

  const deletedAt = getValue(row, "deletedAt");
  const deletedBy = getValue(row, "deletedBy");
  const metaParts = [];
  if (createdAt) metaParts.push(`<span>Tạo: <strong>${escapeHtml(formatValue(createdAt, "createdAt"))}</strong>${createdBy ? ` · <span data-actor-id="${escapeHtml(String(rawCreatedActor))}">${escapeHtml(String(createdBy))}</span>` : ""}</span>`);
  if (updatedAt) metaParts.push(`<span>Cập nhật: <strong>${escapeHtml(formatValue(updatedAt, "updatedAt"))}</strong>${updatedBy ? ` · <span data-actor-id="${escapeHtml(String(rawUpdatedActor))}">${escapeHtml(String(updatedBy))}</span>` : ""}</span>`);
  if (deletedAt) metaParts.push(`<span>Đã xóa: <strong>${escapeHtml(formatValue(deletedAt, "deletedAt"))}</strong>${deletedBy ? ` · ${escapeHtml(String(deletedBy))}` : ""}</span>`);

  return `
    <div class="detail-hero">
      <div class="detail-hero-top">
        <div class="detail-hero-title">${escapeHtml(String(primaryName || fallbackTitle))}</div>
        ${badges.length ? `<div class="detail-hero-badges">${badges.join("")}</div>` : ""}
      </div>
      ${metaParts.length ? `<div class="detail-hero-meta">${metaParts.join('<span class="detail-meta-sep">•</span>')}</div>` : ""}
    </div>
  `;
}

export async function showRecordDetailsModal(row, title = "Chi tiết bản ghi", auditEntityType = "", extraHtml = "", options = null) {
  const entries = Object.entries(row || {}).filter(([key, value]) => {
    if (value === null || value === undefined || value === "") return false;
    if (Array.isArray(value) && value.length === 0) return false;
    return !DETAIL_HIDDEN_KEYS.test(key);
  });
  const rowCurrency = getValue(row, "currency") || null;
  const content = entries.map(([key, value]) => {
    const display = typeof value === "object"
      ? `<pre style="max-height:180px;overflow:auto;white-space:pre-wrap;font-size:12px;margin:0">${escapeHtml(JSON.stringify(value, null, 2))}</pre>`
      : (/^isActive$/i.test(key) && typeof value === "boolean")
        ? escapeHtml(t(value ? "Đang bật" : "Đã tắt"))
        : escapeHtml(formatValue(value, key, rowCurrency));
    return `<div class="detail-item"><small>${escapeHtml(formatFieldLabel(key))}</small><strong>${display}</strong></div>`;
  }).join("");

  const recordId = getValue(row, "id");
  const hasAudit = Boolean(recordId && auditEntityType);
  const canEdit = typeof options?.onEdit === "function";
  const logBtn = hasAudit
    ? `<button class="button" type="button" id="btn-load-audit-log">${escapeHtml(t("Xem lịch sử thay đổi"))}</button>`
    : "";
  const editBtn = canEdit
    ? `<button class="button button-primary" type="button" id="btn-detail-edit" data-write-action${options?.permResource ? ` data-perm="${escapeHtml(`${options.permResource}:update`)}"` : ""}>${escapeHtml(t("Chỉnh sửa"))}</button>`
    : "";
  const logContainer = hasAudit ? `<div id="detail-audit-log"></div>` : "";
  const heroHtml = buildDetailHeroHtml(row, title);
  const gridHtml = content ? `<div class="detail-grid">${content}</div>` : "";

  showModal(
    title,
    "",
    `${heroHtml}${extraHtml}${gridHtml}${logContainer}<div class="modal-actions">${logBtn}<button class="button" type="button" data-action="close-modal">${escapeHtml(t("Đóng"))}</button>${editBtn}</div>`,
    Boolean(extraHtml || hasAudit || entries.length > 4)
  );

  if (canEdit) {
    // Nút có thể đã bị permission guard gỡ (thiếu quyền sửa hoặc đang ở chế độ tập đoàn).
    $("#btn-detail-edit")?.addEventListener("click", () => options.onEdit(row));
  }
  if (hasAudit) {
    $("#btn-load-audit-log")?.addEventListener("click", async () => {
      const btn = $("#btn-load-audit-log");
      const box = $("#detail-audit-log");
      if (!box) return;
      if (btn) { btn.disabled = true; btn.textContent = t("Đang tải lịch sử..."); }
      try {
        const auditData = await api(`/api/audit?entityType=${encodeURIComponent(auditEntityType)}&entityId=${encodeURIComponent(recordId)}&page=1&pageSize=50`);
        const items = normalizeArray(auditData).filter((x) => String(getValue(x, "entityId")) === String(recordId));
        box.innerHTML = renderAuditHistoryTable(items) || `<div class="empty-state" style="margin-top:12px">${escapeHtml(t("Chưa có lịch sử thay đổi nào cho bản ghi này."))}</div>`;
        if (btn) btn.style.display = "none";
      } catch (e) {
        box.innerHTML = `<div class="error-state" style="margin-top:12px">${escapeHtml(e.message || t("Không thể tải lịch sử thay đổi."))}</div>`;
        if (btn) { btn.disabled = false; btn.textContent = t("Thử lại xem lịch sử"); }
      }
    });
  }
}

// ===== Phase 2: master data đa ngành — trường chuẩn hiện/ẩn và trường tùy chỉnh theo schema từ BE =====

/** Trường chuẩn có hiển thị theo industry profile/công ty không. Không có schema thì giữ hành vi cũ (hiện). */
export function isStandardFieldVisible(schema, key) {
  if (!schema) return true;
  const field = normalizeArray(schema.standardFields).find((x) => x?.key === key);
  return field ? field.visible !== false : true;
}

/**
 * Phase 3f: ẩn/hiện Kênh (GT/MT) và Hệ thống chuỗi ở các màn mạng lưới, lực lượng bán hàng theo cờ trường chuẩn
 * của điểm bán (hồ sơ ngành, công ty ghi đè trong Cài đặt). Thiếu schema thì hiện như cũ. Chuỗi chỉ có nghĩa khi có Kênh.
 */
export function channelDisplayConfig(schema) {
  const showChannel = isStandardFieldVisible(schema, "channel");
  return { showChannel, showChain: showChannel && isStandardFieldVisible(schema, "chainId") };
}

/** Bỏ cột Kênh/Chuỗi khỏi danh sách cột khi ngành hoặc công ty tắt trường tương ứng. */
export function filterChannelColumns(columns = [], config = {}) {
  return columns.filter(([key]) => {
    if (config.showChannel === false && /^(channel|businessChannel)$/.test(String(key))) return false;
    if (config.showChain === false && /^chain(Id|Name)$/.test(String(key))) return false;
    return true;
  });
}

/** Nhãn phụ "(GT)" sau tên khi đang hiện Kênh; trả chuỗi rỗng khi Kênh bị ẩn hoặc không có giá trị. */
export function channelSuffix(channel, config = {}) {
  return config.showChannel === false || !channel ? "" : ` (${channel})`;
}

export function hasSchemaCapability(schema, capability) {
  return normalizeArray(schema?.capabilities).includes(capability);
}

export function getCustomFieldDefinitions(schema) {
  return normalizeArray(schema?.customFields)
    .filter((x) => x && x.key)
    .slice()
    .sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0));
}

const CUSTOM_FIELD_INPUT_PREFIX = "cf__";

export function formatCustomFieldValue(def, value) {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  if (def?.dataType === "boolean" || typeof value === "boolean") {
    return t(value === true || value === "true" ? "Có" : "Không");
  }
  if (def?.dataType === "date" && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    const [year, month, day] = String(value).split("-");
    return `${day}/${month}/${year}`;
  }
  return String(value);
}

/** HTML ô nhập cho các trường tùy chỉnh; lỗi từng trường hiển thị ngay dưới ô nhập. */
export function customFieldInputsHtml(schema, values = {}) {
  const current = values && typeof values === "object" ? values : {};
  return getCustomFieldDefinitions(schema).map((def) => {
    const key = String(def.key);
    const name = `${CUSTOM_FIELD_INPUT_PREFIX}${key}`;
    const value = current[key];
    const label = `${escapeHtml(t(def.label || key))}${def.isRequired ? " *" : ""}`;
    const errorHtml = `<small class="field-error-text" data-field-error="customFields.${escapeHtml(key)}" hidden></small>`;
    const options = normalizeArray(def.options);
    let control = "";
    switch (def.dataType) {
      case "number":
        control = `<input name="${escapeHtml(name)}" type="number" step="any" value="${escapeHtml(value ?? "")}">`;
        break;
      case "date":
        control = `<input name="${escapeHtml(name)}" type="date" value="${escapeHtml(String(value ?? "").slice(0, 10))}">`;
        break;
      case "boolean": {
        const selected = value === true || value === "true" ? "true" : value === false || value === "false" ? "false" : "";
        control = `<select name="${escapeHtml(name)}"><option value="">${escapeHtml(t("Chưa chọn"))}</option><option value="true" ${selected === "true" ? "selected" : ""}>${escapeHtml(t("Có"))}</option><option value="false" ${selected === "false" ? "selected" : ""}>${escapeHtml(t("Không"))}</option></select>`;
        break;
      }
      case "select":
        control = `<select name="${escapeHtml(name)}"><option value="">${escapeHtml(t("Chọn..."))}</option>${options.map((o) => `<option value="${escapeHtml(o)}" ${String(value ?? "") === String(o) ? "selected" : ""}>${escapeHtml(o)}</option>`).join("")}</select>`;
        break;
      case "multiselect": {
        const selectedSet = new Set(Array.isArray(value) ? value.map(String) : []);
        const chips = options.map((o) => `<label class="variant-chip"><input type="checkbox" name="${escapeHtml(name)}" value="${escapeHtml(o)}" ${selectedSet.has(String(o)) ? "checked" : ""}><span>${escapeHtml(o)}</span></label>`).join("");
        return `<div class="field full" data-cf-field="${escapeHtml(key)}"><span>${label}</span><div class="variant-chip-group">${chips}</div>${errorHtml}</div>`;
      }
      default:
        control = `<input name="${escapeHtml(name)}" maxlength="1000" value="${escapeHtml(value ?? "")}">`;
    }
    return `<label class="field" data-cf-field="${escapeHtml(key)}">${label}${control}${errorHtml}</label>`;
  }).join("");
}

/**
 * Đọc giá trị trường tùy chỉnh từ form. Trả về mọi key đã định nghĩa (null nghĩa là xóa giá trị)
 * và lỗi theo key "customFields.<mã trường>" cùng định dạng lỗi BE trả về.
 */
export function readCustomFieldValues(form, schema) {
  const values = {};
  const errors = {};
  for (const def of getCustomFieldDefinitions(schema)) {
    const key = String(def.key);
    const name = `${CUSTOM_FIELD_INPUT_PREFIX}${key}`;
    const errorKey = `customFields.${key}`;
    const label = t(def.label || key);
    let value = null;
    if (def.dataType === "multiselect") {
      const checked = [...(form?.querySelectorAll?.(`input[name="${name}"]`) || [])].filter((x) => x.checked).map((x) => x.value);
      value = checked.length ? checked : null;
    } else {
      const el = form?.elements?.[name] || form?.querySelector?.(`[name="${name}"]`);
      const raw = String(el?.value ?? "").trim();
      if (raw === "") value = null;
      else if (def.dataType === "number") {
        const number = Number(raw);
        if (!Number.isFinite(number)) errors[errorKey] = `${label} ${t("phải là số.")}`;
        else value = number;
      } else if (def.dataType === "boolean") value = raw === "true";
      else value = raw;
    }
    if (!errors[errorKey] && def.isRequired && (value === null || (Array.isArray(value) && !value.length))) {
      errors[errorKey] = `${t("Vui lòng nhập")} ${label}.`;
    }
    values[key] = value;
  }
  return { values, errors };
}

export function clearFieldErrors(form) {
  form?.querySelectorAll?.("[data-field-error]")?.forEach((el) => { el.textContent = ""; el.hidden = true; });
  form?.querySelectorAll?.(".field-has-error")?.forEach((el) => el.classList.remove("field-has-error"));
}

/** Hiển thị lỗi tại field; trả về số lỗi đã gắn được vào field (giữ nguyên dữ liệu đã nhập). */
export function showFieldErrors(form, errors = {}) {
  let shown = 0;
  for (const [key, message] of Object.entries(errors || {})) {
    const el = form?.querySelector?.(`[data-field-error="${key}"]`);
    if (!el) continue;
    el.textContent = Array.isArray(message) ? message.join(" ") : String(message);
    el.hidden = false;
    el.closest?.(".field")?.classList?.add("field-has-error");
    shown += 1;
  }
  return shown;
}

/** Gắn lỗi ValidationProblem của BE (errors theo key) vào field tương ứng. */
export function applyApiFieldErrors(form, error) {
  const errors = error?.data?.errors;
  if (!errors || typeof errors !== "object") return 0;
  return showFieldErrors(form, errors);
}

/** Cột bảng cho trường tùy chỉnh có showInList. */
export function customFieldColumns(schema) {
  return getCustomFieldDefinitions(schema)
    .filter((def) => def.showInList)
    .map((def) => [`customFields.${def.key}`, def.label || def.key, (r) => escapeHtml(formatCustomFieldValue(def, r?.customFields?.[def.key]))]);
}

/** Khối chi tiết bản ghi cho trường tùy chỉnh. */
export function customFieldDetailHtml(schema, values = {}) {
  const defs = getCustomFieldDefinitions(schema);
  if (!defs.length) return "";
  const current = values && typeof values === "object" ? values : {};
  const items = defs.map((def) => `<div class="detail-item"><small>${escapeHtml(t(def.label || def.key))}</small><strong>${escapeHtml(formatCustomFieldValue(def, current[def.key]))}</strong></div>`).join("");
  return `<div class="form-section-head"><strong>${escapeHtml(t("Thông tin theo ngành"))}</strong></div><div class="detail-grid">${items}</div>`;
}

// ===== Phase 3a: khung trạng thái, tóm tắt lỗi form và bộ lọc theo trường tùy chỉnh dùng chung =====

const STATE_PANEL_DEFAULTS = {
  loading: { title: "Đang tải dữ liệu...", message: "" },
  empty: { title: "Chưa có dữ liệu", message: "Chưa có bản ghi phù hợp. Bạn có thể đổi bộ lọc hoặc tạo bản ghi mới." },
  error: { title: "Không tải được dữ liệu", message: "" },
  offline: { title: "Mất kết nối máy chủ", message: "Kiểm tra kết nối mạng rồi thử lại. Dữ liệu đang nhập (nếu có) vẫn được giữ." }
};

/**
 * HTML khung trạng thái dùng chung: loading, empty, error, offline.
 * Nút "Thử lại" (`data-state-retry`) hiện khi `retry` = true; gắn sự kiện bằng `showStatePanel`.
 */
export function statePanelHtml(kind = "loading", { title = "", message = "", retry = false } = {}) {
  const preset = STATE_PANEL_DEFAULTS[kind] || STATE_PANEL_DEFAULTS.error;
  const heading = t(title || preset.title);
  const detail = message || preset.message ? t(message || preset.message) : "";
  const role = kind === "error" || kind === "offline" ? "alert" : "status";
  const retryHtml = retry ? `<button type="button" class="button button-small" data-state-retry>${escapeHtml(t("Thử lại"))}</button>` : "";
  const spinner = kind === "loading" ? `<span class="state-panel-spinner" aria-hidden="true"></span>` : "";
  return `<div class="table-panel"><div class="state-panel state-panel-${escapeHtml(kind)}" role="${role}" data-state-panel="${escapeHtml(kind)}">${spinner}<strong>${escapeHtml(heading)}</strong>${detail ? `<span>${escapeHtml(detail)}</span>` : ""}${retryHtml}</div></div>`;
}

/** Ghi khung trạng thái vào vùng và gắn nút "Thử lại". */
export function showStatePanel(region, kind, { title = "", message = "", onRetry = null } = {}) {
  if (!region) return;
  region.innerHTML = statePanelHtml(kind, { title, message, retry: typeof onRetry === "function" });
  if (typeof onRetry === "function") {
    region.querySelector?.("[data-state-retry]")?.addEventListener("click", () => onRetry());
  }
}

/**
 * Hiển thị lỗi tải danh sách: mất kết nối → offline, còn lại → error (thông báo đã chuẩn hóa).
 * Request bị hủy do chuyển trang không hiển thị gì.
 */
export function showLoadError(region, error, onRetry = null) {
  if (isAbortError(error)) return;
  const offline = isNetworkError(error) || (typeof navigator !== "undefined" && navigator.onLine === false);
  showStatePanel(region, offline ? "offline" : "error", {
    message: offline ? "" : (error?.message || "Không tải được dữ liệu."),
    onRetry
  });
}

function fieldLabelFor(form, key) {
  const holder = form?.querySelector?.(`[data-field-error="${key}"]`)?.closest?.(".field");
  const raw = holder?.querySelector?.(".field-label-text, span")?.textContent || holder?.firstChild?.textContent || "";
  // Bỏ dấu * bắt buộc và nút gợi ý "?" (field-tooltips) ở cuối nhãn.
  return String(raw).replace(/[\s*?]+$/, "").trim();
}

/**
 * Khối tóm tắt lỗi đầu form: liệt kê lỗi từng trường (bấm để tới trường) và lỗi chung không gắn được vào trường.
 * Ghi vào `[data-error-summary]` trong form, nếu không có thì `#modal-error`. Dữ liệu đã nhập được giữ nguyên.
 */
export function showErrorSummary(form, errors = {}, generalMessage = "") {
  const box = form?.querySelector?.("[data-error-summary]") || $("#modal-error");
  if (!box) return 0;
  const items = Object.entries(errors || {})
    .map(([key, message]) => ({ key, message: Array.isArray(message) ? message.join(" ") : String(message || "") }))
    .filter((x) => x.message);
  if (!items.length && !generalMessage) {
    box.innerHTML = "";
    return 0;
  }
  const listHtml = items.map(({ key, message }) => {
    const label = fieldLabelFor(form, key);
    const text = label && !message.includes(label) ? `${label}: ${message}` : message;
    return `<li><button type="button" class="text-button" data-error-target="${escapeHtml(key)}">${escapeHtml(text)}</button></li>`;
  }).join("");
  const heading = items.length ? t(`Có ${items.length} lỗi cần kiểm tra`) : "";
  box.innerHTML = `<div class="error-summary" role="alert">${heading ? `<strong>${escapeHtml(heading)}</strong>` : ""}${generalMessage ? `<p>${escapeHtml(generalMessage)}</p>` : ""}${listHtml ? `<ul>${listHtml}</ul>` : ""}</div>`;
  box.querySelectorAll?.("[data-error-target]")?.forEach((btn) => {
    btn.addEventListener("click", () => {
      const holder = form?.querySelector?.(`[data-field-error="${btn.dataset.errorTarget}"]`)?.closest?.(".field");
      holder?.querySelector?.("input, select, textarea")?.focus?.();
    });
  });
  return items.length;
}

/** Trường tùy chỉnh dùng được trong bộ lọc phía server (filterable). */
export function getFilterableCustomFields(schema) {
  return getCustomFieldDefinitions(schema).filter((def) => def.filterable);
}

function customFilterControlHtml(def, current) {
  const key = String(def.key);
  const label = escapeHtml(t(def.label || key));
  const options = normalizeArray(def.options);
  if (def.dataType === "number" || def.dataType === "date") {
    const type = def.dataType === "number" ? "number" : "date";
    const from = current && typeof current === "object" ? current.from ?? "" : "";
    const to = current && typeof current === "object" ? current.to ?? "" : "";
    return `<div class="field cf-filter-range"><span>${label}</span><div class="cf-filter-range-inputs">
      <input type="${type}" ${type === "number" ? 'step="any"' : ""} data-cf-filter="${escapeHtml(key)}" data-cf-bound="from" value="${escapeHtml(from)}" aria-label="${label} ${escapeHtml(t("từ"))}" placeholder="${escapeHtml(t("Từ"))}">
      <input type="${type}" ${type === "number" ? 'step="any"' : ""} data-cf-filter="${escapeHtml(key)}" data-cf-bound="to" value="${escapeHtml(to)}" aria-label="${label} ${escapeHtml(t("đến"))}" placeholder="${escapeHtml(t("Đến"))}">
    </div></div>`;
  }
  const value = typeof current === "string" ? current : "";
  if (def.dataType === "boolean") {
    return `<label class="field">${label}<select data-cf-filter="${escapeHtml(key)}"><option value="">${escapeHtml(t("Tất cả"))}</option><option value="true" ${value === "true" ? "selected" : ""}>${escapeHtml(t("Có"))}</option><option value="false" ${value === "false" ? "selected" : ""}>${escapeHtml(t("Không"))}</option></select></label>`;
  }
  if (def.dataType === "select" || def.dataType === "multiselect") {
    return `<label class="field">${label}<select data-cf-filter="${escapeHtml(key)}"><option value="">${escapeHtml(t("Tất cả"))}</option>${options.map((o) => `<option value="${escapeHtml(o)}" ${value === String(o) ? "selected" : ""}>${escapeHtml(o)}</option>`).join("")}</select></label>`;
  }
  return `<label class="field">${label}<input data-cf-filter="${escapeHtml(key)}" value="${escapeHtml(value)}" placeholder="${escapeHtml(t("Chứa..."))}"></label>`;
}

/**
 * Nút "Bộ lọc" và bảng chọn điều kiện theo trường tùy chỉnh filterable (đặt trong `toolbarHtml` của bảng).
 * `current` là `view.filters.customFields`. Không có trường filterable thì trả chuỗi rỗng.
 */
export function customFieldFilterBarHtml(schema, current = {}) {
  const defs = getFilterableCustomFields(schema);
  if (!defs.length) return "";
  const active = defs.filter((def) => {
    const v = current?.[def.key];
    if (v && typeof v === "object") return Boolean(String(v.from ?? "").trim() || String(v.to ?? "").trim());
    return Boolean(String(v ?? "").trim());
  }).length;
  return `<div class="cf-filter-wrap" data-allow-in-group>
    <button type="button" class="button button-small ${active ? "button-primary" : ""}" data-cf-filter-toggle aria-expanded="false">${escapeHtml(t("Bộ lọc"))}${active ? ` (${active})` : ""}</button>
    <div class="cf-filter-panel" data-cf-filter-panel hidden>
      <div class="form-grid">${defs.map((def) => customFilterControlHtml(def, current?.[def.key])).join("")}</div>
      <div class="cf-filter-actions">
        <button type="button" class="text-button" data-cf-filter-clear>${escapeHtml(t("Xóa bộ lọc"))}</button>
        <button type="button" class="button button-small button-primary" data-cf-filter-apply>${escapeHtml(t("Áp dụng"))}</button>
      </div>
    </div>
  </div>`;
}

/** Đọc điều kiện đang nhập trong bảng chọn bộ lọc thành `{ mã: "giá trị" | { from, to } }`. */
export function readCustomFieldFilters(root) {
  const result = {};
  for (const input of root?.querySelectorAll?.("[data-cf-filter]") || []) {
    const key = input.dataset.cfFilter;
    const value = String(input.value ?? "").trim();
    const bound = input.dataset.cfBound;
    if (bound) {
      if (!value) continue;
      result[key] = { ...(result[key] || {}), [bound]: value };
    } else if (value) {
      result[key] = value;
    }
  }
  return result;
}

/** Dời bảng chọn bộ lọc sang trái khi nút nằm sát mép phải, để bảng không tràn khỏi màn hình. */
function keepPanelInViewport(panel) {
  if (!panel?.style || typeof panel.getBoundingClientRect !== "function") return;
  panel.style.left = "0px";
  const margin = 8;
  const viewportWidth = window.innerWidth || document.documentElement?.clientWidth || 0;
  const rect = panel.getBoundingClientRect();
  if (!viewportWidth || rect.right <= viewportWidth - margin) return;
  const shift = Math.min(rect.right - (viewportWidth - margin), Math.max(0, rect.left - margin));
  panel.style.left = `${-shift}px`;
}

/** Gắn sự kiện cho bộ lọc trường tùy chỉnh đã render; `onApply(filters)` nhận điều kiện mới. */
export function bindCustomFieldFilterBar(region, onApply) {
  const wrap = region?.querySelector?.(".cf-filter-wrap");
  if (!wrap) return;
  const toggle = wrap.querySelector("[data-cf-filter-toggle]");
  const panel = wrap.querySelector("[data-cf-filter-panel]");
  toggle?.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) keepPanelInViewport(panel);
  });
  wrap.querySelector("[data-cf-filter-apply]")?.addEventListener("click", () => onApply(readCustomFieldFilters(panel)));
  wrap.querySelector("[data-cf-filter-clear]")?.addEventListener("click", () => onApply({}));
  panel?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onApply(readCustomFieldFilters(panel));
    }
  });
}

/**
 * Vùng làm việc trong trang (Phase 3c) cho form dài thay cho popup: ẩn vùng danh sách, chèn panel form ngay trước nó.
 * Nút `data-workspace-close` (ví dụ "Quay lại danh sách", "Hủy") đóng vùng làm việc và hiện lại danh sách với trang,
 * bộ lọc đang xem. Ở chế độ tập đoàn, permission guard khóa form thành chỉ xem.
 * Trả về `{ element, close }`; mở vùng mới sẽ đóng vùng cũ trong cùng trang.
 */
export function openPageWorkspace(listRegion, { title = "", note = "", bodyHtml = "", onClose = null } = {}) {
  if (!listRegion?.parentNode) return null;
  closePageWorkspace(listRegion);
  const ws = document.createElement("section");
  ws.className = "panel page-workspace";
  ws.setAttribute("data-page-workspace", "true");
  ws.innerHTML = `<div class="panel-header page-workspace-head"><div><h2>${escapeHtml(t(title))}</h2>${note ? `<div class="panel-subtitle">${escapeHtml(t(note))}</div>` : ""}</div><button type="button" class="button button-small" data-workspace-close>← ${escapeHtml(t("Quay lại danh sách"))}</button></div><div class="page-workspace-body">${bodyHtml}</div>`;
  listRegion.hidden = true;
  listRegion.parentNode.insertBefore(ws, listRegion);
  const close = () => {
    ws.remove();
    listRegion.hidden = false;
    listRegion.__pageWorkspace = null;
    if (typeof onClose === "function") onClose();
  };
  listRegion.__pageWorkspace = close;
  ws.querySelectorAll("[data-workspace-close]").forEach((btn) => btn.addEventListener("click", close));
  applyPermissionGuard(ws);
  ws.scrollIntoView?.({ block: "start", behavior: "smooth" });
  return { element: ws, close };
}

/** Đóng vùng làm việc đang mở của danh sách (nếu có). */
export function closePageWorkspace(listRegion) {
  const close = listRegion?.__pageWorkspace;
  if (typeof close === "function") close();
}

// ===== Phase 3d: workflow stepper, audit timeline và chống bấm trùng dùng chung =====

const STEPPER_OUTCOMES = ["", "done", "returned", "rejected", "cancelled"];

/**
 * Thanh tiến trình quy trình (đơn hàng, phiếu duyệt nhiều cấp).
 * `steps`: `[{ key, label }]` theo thứ tự; `currentKey`: bước đang đứng.
 * `outcome`: "" (đang chạy), "done" (đã xong toàn bộ), "returned" (bị trả lại tại bước hiện tại),
 * "rejected" (bị từ chối tại bước hiện tại), "cancelled" (đã hủy). `note` hiện dưới thanh bước.
 * Danh sách bước do nơi gọi lấy từ cấu hình BE (ví dụ `/api/dms/order-statuses`), không hard-code tại đây.
 */
export function workflowStepperHtml(steps = [], currentKey = "", { outcome = "", note = "", label = "Tiến trình xử lý" } = {}) {
  const list = normalizeArray(steps).filter((s) => s && s.key !== undefined && s.key !== null && s.key !== "");
  if (!list.length) return "";
  const result = STEPPER_OUTCOMES.includes(outcome) ? outcome : "";
  const currentIndex = list.findIndex((s) => String(s.key) === String(currentKey));
  const items = list.map((step, index) => {
    let cls = "is-todo";
    let stateText = t("Chưa tới");
    if (result === "done" || (currentIndex >= 0 && index < currentIndex)) {
      cls = "is-done";
      stateText = t("Đã xong");
    } else if (index === currentIndex) {
      const map = {
        returned: ["is-returned", "Bị trả lại"],
        rejected: ["is-rejected", "Bị từ chối"],
        cancelled: ["is-cancelled", "Đã hủy"],
        "": ["is-current", "Đang xử lý"]
      };
      [cls, stateText] = map[result] || map[""];
      stateText = t(stateText);
    }
    const current = index === currentIndex && result !== "done" ? ' aria-current="step"' : "";
    return `<li class="workflow-step ${cls}"${current} data-step-key="${escapeHtml(step.key)}"><span class="workflow-step-dot" aria-hidden="true">${index + 1}</span><span class="workflow-step-label">${escapeHtml(t(step.label || step.key))}</span><span class="sr-only"> (${escapeHtml(stateText)})</span></li>`;
  }).join("");
  const noteHtml = note ? `<p class="workflow-stepper-note${result && result !== "done" ? ` is-${escapeHtml(result)}` : ""}">${escapeHtml(t(note))}</p>` : "";
  return `<div class="workflow-stepper" data-workflow-stepper${result ? ` data-outcome="${escapeHtml(result)}"` : ""}><ol aria-label="${escapeHtml(t(label))}">${items}</ol>${noteHtml}</div>`;
}

/**
 * Dòng thời gian sự kiện (cũ trước, mới sau). `events`: `[{ at, title, detail, actor, tone }]`;
 * sự kiện không có thời điểm hợp lệ bị bỏ qua. `tone`: "", "success", "warning", "danger".
 */
export function auditTimelineHtml(events = [], { title = "Dòng thời gian", emptyText = "Chưa có sự kiện nào." } = {}) {
  const list = normalizeArray(events)
    .filter((e) => e && e.at && !Number.isNaN(new Date(e.at).getTime()))
    .map((e, index) => ({ ...e, index, time: new Date(e.at).getTime() }))
    .sort((a, b) => a.time - b.time || a.index - b.index);
  const heading = `<div class="panel-header audit-timeline-head"><h2>${escapeHtml(t(title))}</h2></div>`;
  if (!list.length) return `<div class="audit-timeline-wrap" data-audit-timeline>${heading}<div class="empty-state">${escapeHtml(t(emptyText))}</div></div>`;
  const items = list.map((e) => {
    const tone = ["success", "warning", "danger"].includes(e.tone) ? ` is-${e.tone}` : "";
    const meta = [formatValue(e.at, "createdAt"), e.actor ? String(e.actor) : ""].filter(Boolean).join(" · ");
    return `<li class="audit-timeline-item${tone}"><span class="audit-timeline-dot" aria-hidden="true"></span><div><strong>${escapeHtml(t(e.title || ""))}</strong><small>${escapeHtml(meta)}</small>${e.detail ? `<p>${escapeHtml(String(e.detail))}</p>` : ""}</div></li>`;
  }).join("");
  return `<div class="audit-timeline-wrap" data-audit-timeline>${heading}<ol class="audit-timeline">${items}</ol></div>`;
}

/**
 * Chạy thao tác ghi một lần cho mỗi khóa: bấm lại khi lượt trước chưa xong thì bỏ qua (trả `undefined`).
 * Nút (nếu có) bị khóa trong lúc chạy. Dùng cho chuyển trạng thái, lưu form, gửi quyết định duyệt.
 */
export function createActionGuard() {
  const running = new Set();
  return {
    isRunning: (key) => running.has(String(key)),
    async run(key, fn, button = null) {
      const k = String(key);
      if (running.has(k)) return undefined;
      running.add(k);
      const wasDisabled = button ? button.disabled : false;
      if (button) { button.disabled = true; button.setAttribute?.("aria-busy", "true"); }
      try {
        return await fn();
      } finally {
        running.delete(k);
        if (button) { button.disabled = wasDisabled; button.removeAttribute?.("aria-busy"); }
      }
    }
  };
}
