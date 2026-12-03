import { $, escapeHtml, getActiveCurrencies, getDefaultCurrencyCode, getValue, formatValue, statusBadge, api, normalizeArray, resolveActorDisplayName, showModal, state } from "./core.js";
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

export function renderDataTable(region, opts = {}) {
  const {
    rows = [],
    columns = [],
    actions = [],
    search = "",
    onSearch = null,
    onServerSearch = null,
    sortBy = state.sortBy || "",
    sortDir = state.sortDir || "asc",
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
    _keepColMenuOpen = false
  } = opts;

  const existingKeys = new Set(columns.map(([k]) => String(k).toLowerCase()));
  const allColumns = includeAuditColumns
    ? [...columns, ...DEFAULT_AUDIT_COLUMNS.filter(([k]) => !existingKeys.has(k.toLowerCase()))]
    : [...columns];

  const storageKey = getTableColumnStorageKey(allColumns, tableKey);
  const hiddenSet = loadHiddenColumns(storageKey);
  const visibleColumns = allColumns.filter(([key]) => !hiddenSet.has(String(key)));
  const activeColumns = visibleColumns.length ? visibleColumns : allColumns.slice(0, 1);

  const q = normalizeSearchText(search);
  let filtered = q ? rows.filter((row) => normalizeSearchText(JSON.stringify(row)).includes(q)) : [...rows];
  if (!onSortChange && sortBy) {
    const dir = String(sortDir).toLowerCase() === "desc" ? -1 : 1;
    filtered.sort((a, b) => {
      const va = getValue(a, sortBy);
      const vb = getValue(b, sortBy);
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return normalizeSearchText(va).localeCompare(normalizeSearchText(vb)) * dir;
    });
  }
  const searchHtml = disableSearch ? "" : `<input id="table-search" class="search-control" placeholder="${escapeHtml(t("Tìm kiếm..."))}" value="${escapeHtml(search)}" aria-label="${escapeHtml(t("Tìm kiếm"))}">`;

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

  const toolbar = `<div class="table-toolbar"><div class="toolbar-left">${searchHtml}${toolbarHtml}</div><div class="toolbar-right"><span class="cell-secondary">${escapeHtml(t(`${filtered.length} bản ghi`))}</span>${colPickerHtml}</div></div>`;

  const tableRows = filtered.map((row) => {
    const id = getValue(row, "id") || getValue(row, "Id") || getValue(row, "visitId");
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
  const header = `${activeColumns.map(([key, label]) => {
    const isActive = String(sortBy || "").toLowerCase() === String(key).toLowerCase();
    const arrow = isActive ? (String(sortDir).toLowerCase() === "desc" ? "↓" : "↑") : "⇅";
    return `<th class="sortable-th ${isActive ? "is-sorted" : ""}" data-sort-key="${escapeHtml(key)}" title="${escapeHtml(t("Nhấn để sắp xếp tăng/giảm dần"))}">${escapeHtml(t(label))} <span class="sort-indicator">${arrow}</span></th>`;
  }).join("")}${hasActions ? `<th>${escapeHtml(t("Thao tác"))}</th>` : ""}`;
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
  region.innerHTML = `<div class="table-panel">${toolbar}<div class="table-wrap ${window.innerWidth <= 620 ? "mobile-cards" : ""}"><table><thead><tr>${header}</tr></thead><tbody>${tableRows || `<tr><td colspan="${activeColumns.length + Number(hasActions)}"><div class="empty-state"><div class="empty-icon">⌕</div><strong>${escapeHtml(t(q ? "Không tìm thấy kết quả phù hợp." : emptyText))}</strong></div></td></tr>`}</tbody></table></div>${pagination}</div>`;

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
      state.sortBy = colKey;
      state.sortDir = nextDir;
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
  workPlanLockDayOfMonth: "Ngày khóa lịch công tác hàng tháng"
};

export function formatAuditAction(action) {
  const map = {
    Added: "Tạo mới",
    Created: "Tạo mới",
    Modified: "Cập nhật",
    Updated: "Cập nhật",
    SoftDeleted: "Xóa",
    Deleted: "Xóa",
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
const DETAIL_HIDDEN_KEYS = /^(id|createdByEmployeeId|updatedByEmployeeId|.*Id|.*Json|companyGroupId|provinceCode|wardCode|createdBy|updatedBy|createdByName|updatedByName|createdAt|updatedAt|colorHex|idempotencyKey|passwordHash|securityStamp|concurrencyStamp|isDeleted|deletedAt|deletedBy|wardCodes|wardNames|logoUrl|imageUrl|photoUrl|rowVersion|statusSequence|lines|deliveries|outlets|reports|actions|steps|permissions|values|comboItems|ruleItems|rewardItems|metrics|kpiConfiguration|logs|payload)$/i;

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

  const metaParts = [];
  if (createdAt) metaParts.push(`<span>Tạo: <strong>${escapeHtml(formatValue(createdAt, "createdAt"))}</strong>${createdBy ? ` · <span data-actor-id="${escapeHtml(String(rawCreatedActor))}">${escapeHtml(String(createdBy))}</span>` : ""}</span>`);
  if (updatedAt) metaParts.push(`<span>Cập nhật: <strong>${escapeHtml(formatValue(updatedAt, "updatedAt"))}</strong>${updatedBy ? ` · <span data-actor-id="${escapeHtml(String(rawUpdatedActor))}">${escapeHtml(String(updatedBy))}</span>` : ""}</span>`);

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
      ? `<pre style="max-height:180px;overflow:auto;white-space:pre-wrap;font-size:10px;margin:0">${escapeHtml(JSON.stringify(value, null, 2))}</pre>`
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
    ? `<button class="button button-primary" type="button" id="btn-detail-edit">${escapeHtml(t("Chỉnh sửa"))}</button>`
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
