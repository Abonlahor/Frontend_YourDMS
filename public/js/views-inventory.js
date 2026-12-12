import {
  $, $$, api, beginViewLoad, isViewActive, escapeHtml, formatDateInput, formatValue, isAbortError,
  loadMasterDataSchema, makeIdempotencyKey, normalizeArray, showModal, closeModal, state, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import { pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import {
  applyApiFieldErrors, clearFieldErrors, customFieldColumns, customFieldDetailHtml, customFieldFilterBarHtml, customFieldInputsHtml,
  bindCustomFieldFilterBar, createActionGuard, openPageWorkspace, readCustomFieldValues, renderDataTable, selectOptionsHtml,
  showErrorSummary, showFieldErrors, showLoadError, showRecordDetailsModal, trashFilterOptions
} from "./ui-table.js";
import { permAttr } from "./permission-guard.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";

/**
 * Phase 3e: slice Tồn kho (màn "Kho & tồn kho") và tab "Đơn vị tính & quy đổi" dồn từ Phase 3c.
 * Mỗi tab có state riêng (`getViewState`), lỗi tải hiện khung lỗi kèm "Thử lại", nút ghi khai báo `data-perm`
 * + `data-write-action` (ẩn khi thiếu quyền, chỉ xem ở chế độ tập đoàn), thao tác ghi chống bấm trùng và lỗi hiện tại field.
 */

export const INVENTORY_TABS = Object.freeze(["stock", "receipts", "warehouses", "lots", "serials", "minmax"]);

const SERIAL_STATUS_LABELS = { InStock: "Trong kho", Issued: "Đã xuất", Adjusted: "Điều chỉnh kiểm kê" };
const WARRANTY_STATUS_LABELS = { None: "Không bảo hành", Active: "Còn bảo hành", Expired: "Hết bảo hành" };
const RECEIPT_SOURCE_LABELS = { Manual: "Nhập thủ công", Api: "Đồng bộ hệ thống" };
const RECEIPT_STATUS_LABELS = { Draft: "Nháp", Posted: "Đã ghi tăng tồn" };
const MINMAX_CRITERION_LABELS = { Quantity: "Theo số lượng", SkuAmount: "Theo giá trị sản phẩm", WarehouseValue: "Theo tổng giá trị kho" };

const fieldError = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;

/** Lỗi khi lưu form: lỗi theo trường gắn tại field và khối tóm tắt; dữ liệu đã nhập giữ nguyên. */
function showFormApiError(form, error) {
  if (applyApiFieldErrors(form, error)) showErrorSummary(form, error.data.errors);
  else showErrorSummary(form, {}, error?.message || t("Không lưu được dữ liệu."));
}

/** Ghi kết quả danh sách vào state riêng: dạng phân trang `{ total, items }` hoặc mảng (tương thích cũ). */
export function applyInventoryListResult(view, res) {
  if (res && Array.isArray(res.items)) {
    view.rows = res.items;
    view.total = Number(res.total ?? res.items.length);
  } else {
    view.rows = normalizeArray(res);
    view.total = view.rows.length;
  }
  return view;
}

/** Tách danh sách serial nhập tay (mỗi dòng, dấu phẩy hoặc chấm phẩy một serial), bỏ khoảng trắng và dòng trống. */
export function parseSerialInput(text) {
  return String(text ?? "")
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isWholeNumber(value) {
  return Number.isFinite(value) && Math.abs(value - Math.round(value)) < 1e-9;
}

/**
 * Kiểm tra phiếu nhập trước khi gửi (Phase 3e, khớp quy tắc BE với client web):
 * - Nguồn `Api` bắt buộc mã tham chiếu; mỗi dòng có sản phẩm và số lượng > 0.
 * - Nguồn `Manual` + công ty bật lô FEFO + sản phẩm theo dõi lô: bắt buộc số lô và HSD, HSD sau NSX.
 * - Sản phẩm theo dõi serial: nguồn `Manual` bắt buộc số lượng nguyên và đủ serial; serial gửi kèm (mọi nguồn)
 *   phải đủ số lượng và không trùng trong phiếu (không phân biệt hoa thường).
 * Trả lỗi theo key `lines[i].<trường>` giống BE.
 */
export function validateReceiptInput(body = {}, { productsById = new Map(), lotEnabled = false } = {}) {
  const errors = {};
  const isManual = (body.source || "Manual") === "Manual";
  if (!body.distributorId) errors.distributorId = t("Vui lòng chọn NPP.");
  if (!body.warehouseId) errors.warehouseId = t("Vui lòng chọn kho nhập.");
  if (!isManual && !String(body.sourceReference || "").trim()) errors.sourceReference = t("Phiếu đồng bộ hệ thống cần mã tham chiếu.");
  const lines = normalizeArray(body.lines);
  if (!lines.length) errors.lines = t("Phiếu nhập cần ít nhất một dòng sản phẩm.");
  const seenSerials = new Map();
  lines.forEach((line, i) => {
    const key = (field) => `lines[${i}].${field}`;
    const product = productsById.get(String(line.productId || ""));
    if (!line.productId) errors[key("productId")] = t("Vui lòng chọn sản phẩm.");
    const qty = Number(line.quantity);
    if (!(qty > 0)) errors[key("quantity")] = t("Số lượng phải lớn hơn 0.");
    if (isManual && lotEnabled && product?.trackLotAndExpiry) {
      if (!String(line.lotNumber || "").trim()) errors[key("lotNumber")] = t("Sản phẩm theo dõi lô cần số lô.");
      if (!line.expirationDate) errors[key("expirationDate")] = t("Sản phẩm theo dõi lô cần hạn sử dụng.");
    }
    if (line.productionDate && line.expirationDate && String(line.expirationDate) <= String(line.productionDate)) {
      errors[key("expirationDate")] = t("Hạn sử dụng phải sau ngày sản xuất.");
    }
    const serials = normalizeArray(line.serialNumbers);
    if (product?.trackSerial && (isManual || serials.length)) {
      if (qty > 0 && !isWholeNumber(qty)) errors[key("quantity")] = t("Sản phẩm theo dõi serial chỉ nhập số lượng nguyên.");
      else if (qty > 0 && serials.length !== Math.round(qty)) {
        errors[key("serialNumbers")] = `${t("Cần nhập đủ")} ${Math.round(qty)} ${t("serial, hiện có")} ${serials.length}.`;
      }
    }
    for (const serial of serials) {
      if (serial.length > 100) { errors[key("serialNumbers")] = t("Mỗi serial tối đa 100 ký tự."); break; }
      const normalized = serial.toUpperCase();
      if (seenSerials.has(normalized)) { errors[key("serialNumbers")] = `${t("Serial bị trùng trong phiếu")}: ${serial}`; break; }
      seenSerials.set(normalized, i);
    }
  });
  return errors;
}

/** Kiểm tra form xuất kho quy đổi; serial chọn tay (nếu có) phải đủ số lượng quy đổi ra ĐVT gốc. */
export function validateExportConvertInput(body = {}, { baseQuantity = 0, trackSerial = false } = {}) {
  const errors = {};
  if (!body.warehouseId) errors.warehouseId = t("Vui lòng chọn kho xuất.");
  if (!body.productId) errors.productId = t("Vui lòng chọn sản phẩm.");
  if (!body.exportUnit) errors.exportUnit = t("Vui lòng chọn đơn vị xuất.");
  if (!(Number(body.exportQuantity) > 0)) errors.exportQuantity = t("Số lượng xuất phải lớn hơn 0.");
  else if (trackSerial && !isWholeNumber(Number(baseQuantity))) errors.exportQuantity = t("Sản phẩm theo dõi serial chỉ xuất số lượng nguyên theo ĐVT gốc.");
  const serials = normalizeArray(body.serialNumbers);
  if (trackSerial && serials.length && serials.length !== Math.round(Number(baseQuantity) || 0)) {
    errors.serialNumbers = `${t("Đã chọn")} ${serials.length} ${t("serial, cần đúng")} ${Math.round(Number(baseQuantity) || 0)} ${t("hoặc bỏ chọn để hệ thống tự gán.")}`;
  }
  return errors;
}

/** Kiểm tra form điều chỉnh kiểm kê (khớp key lỗi BE `onHandQuantity`, `adjustmentNote`). */
export function validateStockAdjustInput({ onHandQuantity, adjustmentNote, reservedQuantity = 0 } = {}) {
  const errors = {};
  const qty = Number(onHandQuantity);
  if (onHandQuantity === "" || onHandQuantity === null || !Number.isFinite(qty) || qty < 0) errors.onHandQuantity = t("Số lượng thực tế phải là số không âm.");
  else if (qty < Number(reservedQuantity || 0)) errors.onHandQuantity = `${t("Số lượng thực tế không được nhỏ hơn số đang giữ")} (${reservedQuantity}).`;
  if (!String(adjustmentNote || "").trim()) errors.adjustmentNote = t("Vui lòng nhập lý do kiểm kê.");
  return errors;
}

/** Kiểm tra ngưỡng tồn kho tối thiểu/tối đa. */
export function validateMinMaxInput({ minValue, maxValue, effectiveFrom, effectiveTo } = {}) {
  const errors = {};
  const min = Number(minValue);
  const max = Number(maxValue);
  if (minValue === "" || !Number.isFinite(min) || min < 0) errors.minValue = t("Mức tối thiểu phải là số không âm.");
  if (maxValue === "" || !Number.isFinite(max) || max < 0) errors.maxValue = t("Mức tối đa phải là số không âm.");
  else if (!errors.minValue && max < min) errors.maxValue = t("Mức tối đa phải lớn hơn hoặc bằng mức tối thiểu.");
  if (!effectiveFrom) errors.effectiveFrom = t("Vui lòng chọn ngày hiệu lực.");
  else if (effectiveTo && String(effectiveTo) < String(effectiveFrom)) errors.effectiveTo = t("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.");
  return errors;
}

/** Đọc lần lượt các trang danh mục sản phẩm (API trả tối đa 200 dòng mỗi trang). */
async function fetchAllProductPages(signal) {
  const all = [];
  for (let page = 1; page <= 25; page += 1) {
    const res = await api(`/api/dms/products?page=${page}&pageSize=200`, signal ? { signal } : {});
    const items = normalizeArray(res);
    all.push(...items);
    const total = Number(res?.total ?? all.length);
    if (items.length < 200 || all.length >= total) break;
  }
  return all;
}

/** Bỏ `page`/`pageSize` khỏi query cho API trả mảng (danh sách kho). */
function listQueryWithoutPaging(view, extra = {}) {
  const params = buildListQuery(view, extra);
  params.delete("page");
  params.delete("pageSize");
  return params;
}

/** Ngày dạng `yyyy-MM-dd` (DateOnly của BE) hiển thị `dd/MM/yyyy`, không qua múi giờ. */
export function formatDateOnly(value) {
  const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
}

function trackingBadges(row) {
  const parts = [];
  if (row.trackLotAndExpiry) parts.push(`<span class="badge">${escapeHtml(t("Lô/HSD"))}</span>`);
  if (row.trackSerial) parts.push(`<span class="badge">${escapeHtml(t("Serial"))}</span>`);
  return parts.join(" ") || "—";
}

export async function renderInventoryWorkspace(content) {
  setBreadcrumbs("Kho & tồn kho");
  if (!INVENTORY_TABS.includes(state.tab)) state.tab = "stock";
  const tab = state.tab;
  // Bộ chọn NPP/kho dùng chung các tab của màn hình này, không dùng bộ chọn NPP dùng chung toàn app.
  const invView = getViewState("inventory", { filters: { distributorId: "", warehouseId: "" } });
  const actionGuard = createActionGuard();
  const lotEnabled = Boolean(state.companySettings?.enableLotDateFefo);
  const minMaxEnabled = Boolean(state.companySettings?.enableMinMaxStockAlert);
  const tabs = [
    { label: "Tồn kho NPP", value: "stock" },
    { label: "Phiếu nhập sell-in", value: "receipts" },
    { label: "Kho & loại kho", value: "warehouses" },
    { label: "Lot/date & FEFO", value: "lots" },
    { label: "Serial & bảo hành", value: "serials" },
    { label: "Min/max & cảnh báo", value: "minmax" }
  ];
  const topActions = {
    stock: `<button class="button button-primary" id="btn-inv-export-convert" type="button" ${permAttr("inventory", "update")} data-write-action>＋ ${escapeHtml(t("Xuất kho (quy đổi ĐVT)"))}</button>`,
    receipts: `<button class="button button-primary" id="btn-inv-create-rec" type="button" ${permAttr("inventory", "create")} data-write-action>＋ ${escapeHtml(t("Tạo phiếu nhập"))}</button>`,
    warehouses: `<button class="button" id="btn-inv-create-wht" type="button" ${permAttr("warehouses", "create")} data-write-action>＋ ${escapeHtml(t("Loại kho"))}</button><button class="button button-primary" id="btn-inv-create-wh" type="button" ${permAttr("warehouses", "create")} data-write-action>＋ ${escapeHtml(t("Tạo kho NPP"))}</button>`,
    lots: lotEnabled ? `<button class="button button-primary" id="btn-inv-declare-lot" type="button" ${permAttr("inventory", "update")} data-write-action>＋ ${escapeHtml(t("Khai báo lot/date"))}</button>` : "",
    serials: "",
    minmax: minMaxEnabled ? `<button class="button button-primary" id="btn-inv-create-rule" type="button" ${permAttr("inventory", "update")} data-write-action>＋ ${escapeHtml(t("Thêm ngưỡng min/max"))}</button>` : ""
  };
  content.innerHTML = `${pageHeading("Quản lý kho, nhập kho & module nâng cao", "Theo dõi tồn thực tế/giữ/khả dụng, nhập kho sell-in, lot/date FEFO, serial bảo hành và cảnh báo min/max.", topActions[tab])}${renderTabs(tabs, tab)}<div id="inv-region">${loadingPanel()}</div>`;
  const region = $("#inv-region");

  let dists = [];
  let distributorsReady = false;
  const loadDistributors = async () => {
    const loadTicket = beginViewLoad(content, "loadDistributors");
    try {
      const res = await api("/api/dms/distributors", { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      dists = normalizeArray(res);
      if (!dists.some((d) => String(d.id) === String(invView.filters.distributorId))) {
        invView.filters.distributorId = dists[0]?.id || "";
        invView.filters.warehouseId = "";
      }
      distributorsReady = true;
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, () => renderInventoryWorkspace(content));
    }
  };
  await loadDistributors();
  if (!isViewActive(content) || !distributorsReady) return;

  const distSelectHtml = (id) => `<select id="${id}" class="filter-control" aria-label="${escapeHtml(t("Nhà phân phối"))}">${selectOptionsHtml(dists, invView.filters.distributorId, null)}</select>`;
  const bindDistSelect = (id, onChange) => $(`#${id}`, region)?.addEventListener("change", (e) => {
    invView.filters.distributorId = e.target.value;
    invView.filters.warehouseId = "";
    onChange();
  });
  const noDistributorPanel = () => { region.innerHTML = `<div class="panel"><div class="empty-state">${escapeHtml(t("Chưa có NPP để xem tồn kho."))}</div></div>`; };

  if (tab === "stock") return renderStockTab();
  if (tab === "receipts") return renderReceiptsTab();
  if (tab === "warehouses") return renderWarehousesTab();
  if (tab === "lots") return renderLotsTab();
  if (tab === "serials") return renderSerialsTab();
  return renderMinMaxTab();

  // ===== Tab tồn kho: phân trang phía server, điều chỉnh kiểm kê, xuất kho quy đổi =====
  async function renderStockTab() {
    if (!invView.filters.distributorId) return noDistributorPanel();
    const stockView = getViewState("inventory-stock");
    region.innerHTML = `<div id="inv-stock-table">${loadingPanel()}</div><div id="inv-combo-section" style="margin-top:18px"></div>`;
    const tableRegion = $("#inv-stock-table", region);
    const comboRegion = $("#inv-combo-section", region);

    const loadStock = async () => {
      const loadTicket = beginViewLoad(content, "loadStock");
      try {
        const res = await api(`/api/dms/inventory?${buildListQuery(stockView, { distributorId: invView.filters.distributorId })}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyInventoryListResult(stockView, res);
        stockView.rows = stockView.rows.map((r) => ({ ...r, id: r.id || `${r.warehouseId}::${r.productId}` }));
        renderDataTable(tableRegion, {
          rows: stockView.rows, search: stockView.search, viewState: stockView, permResource: "inventory",
          paginated: true, pageNumber: stockView.pageNumber, pageSize: stockView.pageSize, total: stockView.total,
          onPageChange: (p) => { stockView.pageNumber = p; loadStock(); },
          onPageSizeChange: (n) => { stockView.pageSize = normalizePageSize(n); stockView.pageNumber = 1; loadStock(); },
          onServerSearch: (v) => { stockView.search = v; stockView.pageNumber = 1; loadStock(); },
          onSortChange: () => { stockView.pageNumber = 1; loadStock(); },
          toolbarHtml: distSelectHtml("inv-dist"),
          columns: [
            ["warehouseName", "Kho"], ["sku", "SKU"], ["name", "Sản phẩm"], ["unit", "ĐVT"],
            ["onHandQuantity", "Tồn thực tế"], ["reservedQuantity", "Đang giữ"], ["availableQuantity", "Khả dụng"],
            ["tracking", "Theo dõi", trackingBadges], ["stockedAt", "Cập nhật"]
          ],
          actions: [{ id: "adjust-stock", label: "Điều chỉnh kiểm kê" }]
        });
        bindDistSelect("inv-dist", () => { stockView.pageNumber = 1; loadStock(); loadCombos(); });
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(tableRegion, e, loadStock);
      }
    };

    const loadCombos = async () => {
      const loadTicket = beginViewLoad(content, "loadCombos");
      try {
        const res = await api(`/api/dms/inventory/combos?distributorId=${encodeURIComponent(invView.filters.distributorId)}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        const combos = normalizeArray(res);
        if (!combos.length) { comboRegion.innerHTML = ""; return; }
        comboRegion.innerHTML = `<div class="panel"><div class="panel-header"><div><h2>${escapeHtml(t("Tồn khả dụng sản phẩm combo (Phantom BOM)"))}</h2><div class="panel-subtitle">${escapeHtml(t("Tính động theo tồn khả dụng của từng SKU thành phần; chưa bán chưa trừ kho."))}</div></div></div><div id="inv-combo-table"></div></div>`;
        renderDataTable($("#inv-combo-table", comboRegion), {
          rows: combos,
          disableSearch: true,
          columns: [
            ["sku", "SKU"], ["name", "Tên combo"], ["unit", "ĐVT"], ["availableComboQuantity", "Khả dụng combo"],
            ["components", "Chi tiết thành phần", (r) => normalizeArray(r.components).map((c) => `${escapeHtml(c.sku)} (cần ${escapeHtml(c.requiredPerCombo)}, khả dụng ${escapeHtml(c.availableQuantity)} → ${escapeHtml(c.possibleCombos)} combo)`).join(" · ") || "—"]
          ]
        });
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(comboRegion, e, loadCombos);
      }
    };

    function openAdjustForm(row) {
      const showLotInputs = lotEnabled && row.trackLotAndExpiry;
      showModal(`${t("Điều chỉnh tồn")}: ${row.name}`, `${t("Kho")}: ${row.warehouseName} · ${t("Đang giữ")}: ${row.reservedQuantity}`, `<form id="adj-form" novalidate><div class="form-grid">
        <label class="field full">${escapeHtml(t("Số lượng thực tế mới"))} (>= ${escapeHtml(row.reservedQuantity)}) *<input name="onHandQuantity" type="number" step="any" min="${escapeHtml(row.reservedQuantity)}" value="${escapeHtml(row.onHandQuantity)}" required>${fieldError("onHandQuantity")}</label>
        <label class="field full">${escapeHtml(t("Lý do kiểm kê"))} *<textarea name="adjustmentNote" required placeholder="${escapeHtml(t("Nhập lý do điều chỉnh"))}"></textarea>${fieldError("adjustmentNote")}</label>
        ${showLotInputs ? `<label class="field">${escapeHtml(t("Số lô cho phần tăng"))}<input name="lotNumber" maxlength="100" placeholder="${escapeHtml(t("Để trống: lô điều chỉnh tự sinh"))}">${fieldError("lotNumber")}</label>
        <label class="field">${escapeHtml(t("Hạn sử dụng cho phần tăng"))}<input name="expirationDate" type="date">${fieldError("expirationDate")}</label>
        <p class="field full field-hint">${escapeHtml(t("Giảm tồn sẽ trừ lô hạn gần nhất trước (FEFO)."))}</p>` : ""}
        ${row.trackSerial ? `<p class="field full field-hint">${escapeHtml(t("Giảm tồn sản phẩm theo dõi serial sẽ chuyển các serial nhập trước sang trạng thái điều chỉnh kiểm kê."))}</p>` : ""}
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Cập nhật tồn"))}</button></div></form>`);
      const form = $("#adj-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("adjust-stock", async () => {
          clearFieldErrors(form);
          const input = { onHandQuantity: form.onHandQuantity.value, adjustmentNote: form.adjustmentNote.value, reservedQuantity: row.reservedQuantity };
          const errors = validateStockAdjustInput(input);
          if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
          try {
            await api("/api/dms/inventory", {
              method: "PUT",
              body: {
                warehouseId: row.warehouseId, productId: row.productId,
                onHandQuantity: Number(input.onHandQuantity), adjustmentNote: input.adjustmentNote.trim(),
                ...(showLotInputs ? { lotNumber: form.lotNumber.value.trim() || null, expirationDate: form.expirationDate.value || null } : {})
              }
            });
            if (!isViewActive(content)) return;
            closeModal();
            toast("Đã điều chỉnh tồn kho.", "success");
            loadStock();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, form.querySelector('button[type="submit"]'));
      });
    }

    async function openExportConvertForm() {
      let warehouses, convs, stockRows;
      try {
        [warehouses, convs, stockRows] = await Promise.all([
          api(`/api/dms/warehouses?distributorId=${encodeURIComponent(invView.filters.distributorId)}`).then(normalizeArray),
          api("/api/dms/product-unit-conversions").then(normalizeArray),
          api(`/api/dms/inventory?distributorId=${encodeURIComponent(invView.filters.distributorId)}`).then(normalizeArray)
        ]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được dữ liệu cho form xuất kho."), "error");
      }
      if (!isViewActive(content)) return;
      const stockProducts = Array.from(new Map(stockRows.map((s) => [String(s.productId), s])).values());
      if (!warehouses.length || !stockProducts.length) return toast("Cần có kho và tồn kho sản phẩm để xuất kho quy đổi.", "error");
      // Một khóa chống trùng cho cả phiên form: bấm lại sau lỗi mạng không trừ tồn lần hai.
      const idempotencyKey = makeIdempotencyKey("export");
      showModal("Xuất kho quy đổi ĐVT", "Tự động quy đổi số lượng xuất sang đơn vị lưu kho gốc của sản phẩm; bật FEFO thì trừ lô hạn gần nhất trước.", `<form id="export-convert-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Kho xuất"))} *<select name="warehouseId" id="ec-wh" required>${selectOptionsHtml(warehouses, warehouses[0]?.id, null)}</select>${fieldError("warehouseId")}</label>
        <label class="field">${escapeHtml(t("Sản phẩm"))} *<select name="productId" id="ec-prod" required>${selectOptionsHtml(stockProducts, stockProducts[0]?.productId, null, "productId", (p) => `${p.sku} · ${p.name} (${t("Gốc")}: ${p.unit})`)}</select>${fieldError("productId")}</label>
        <label class="field">${escapeHtml(t("Đơn vị xuất"))} *<select name="exportUnit" id="ec-unit" required></select>${fieldError("exportUnit")}</label>
        <label class="field">${escapeHtml(t("Số lượng xuất"))} *<input name="exportQuantity" id="ec-qty" type="number" step="any" min="0.0001" value="1" required>${fieldError("exportQuantity")}</label>
        <div class="field full field-no-tooltip"><div id="ec-preview" class="badge"></div></div>
        <div class="field full field-no-tooltip" id="ec-serial-wrap" hidden><span class="field-label-text">${escapeHtml(t("Serial xuất (bỏ trống để hệ thống tự gán nhập trước xuất trước)"))}</span><div id="ec-serial-box" class="variant-chip-group"></div>${fieldError("serialNumbers")}</div>
        <label class="field full">${escapeHtml(t("Lý do xuất kho"))}<input name="reason" maxlength="500" placeholder="${escapeHtml(t("Xuất bán / điều chuyển / xuất mẫu..."))}"></label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Xác nhận xuất kho"))}</button></div></form>`);
      const form = $("#export-convert-form");
      if (!form) return;
      const currentProduct = () => stockProducts.find((x) => String(x.productId) === String($("#ec-prod")?.value));
      const currentFactor = () => Number($("#ec-unit")?.selectedOptions?.[0]?.dataset?.factor || 1);
      const baseQuantity = () => Math.round(Number($("#ec-qty")?.value || 0) * currentFactor() * 10000) / 10000;
      const syncPreview = () => {
        const p = currentProduct();
        const preview = $("#ec-preview");
        if (preview) preview.textContent = `${t("Quy đổi trừ tồn kho")}: ${$("#ec-qty")?.value || 0} ${$("#ec-unit")?.value || ""} = ${baseQuantity()} ${p?.unit || ""}`;
      };
      let serialRequestSeq = 0;
      const syncSerials = async () => {
        const p = currentProduct();
        const wrap = $("#ec-serial-wrap");
        const box = $("#ec-serial-box");
        if (!wrap || !box) return;
        if (!p?.trackSerial) { wrap.hidden = true; box.innerHTML = ""; return; }
        wrap.hidden = false;
        box.innerHTML = `<span class="cell-secondary">${escapeHtml(t("Đang tải serial trong kho..."))}</span>`;
        const seq = ++serialRequestSeq;
        try {
          const res = await api(`/api/dms/inventory/serials?warehouseId=${encodeURIComponent($("#ec-wh")?.value || "")}&productId=${encodeURIComponent(p.productId)}&status=InStock&page=1&pageSize=200`);
          if (!isViewActive(content) || seq !== serialRequestSeq) return;
          const serials = normalizeArray(res);
          box.innerHTML = serials.length
            ? serials.map((s) => `<label class="variant-chip"><input type="checkbox" class="ec-serial" value="${escapeHtml(s.serialNumber)}"><span>${escapeHtml(s.serialNumber)}</span></label>`).join("")
            : `<span class="cell-secondary">${escapeHtml(t("Kho chưa có serial của sản phẩm này."))}</span>`;
        } catch (e) {
          if (isAbortError(e) || seq !== serialRequestSeq) return;
          box.innerHTML = `<span class="field-error-text">${escapeHtml(e.message || t("Không tải được danh sách serial."))}</span>`;
        }
      };
      const syncUnits = () => {
        const p = currentProduct();
        const pConvs = convs.filter((c) => String(c.productId) === String(p?.productId));
        const unitOpts = [
          { unit: p?.unit || "", factor: 1, label: `${p?.unit || ""} (${t("Gốc")} · 1:1)` },
          ...pConvs.map((c) => ({ unit: c.fromUnit, factor: Number(c.conversionFactor), label: `${c.fromUnit} (1 = ${c.conversionFactor} ${p?.unit || c.toUnit})` }))
        ];
        const unitSelect = $("#ec-unit");
        if (unitSelect) unitSelect.innerHTML = unitOpts.map((u) => `<option value="${escapeHtml(u.unit)}" data-factor="${escapeHtml(u.factor)}">${escapeHtml(u.label)}</option>`).join("");
        syncPreview();
        syncSerials();
      };
      $("#ec-prod")?.addEventListener("change", syncUnits);
      $("#ec-wh")?.addEventListener("change", syncSerials);
      $("#ec-unit")?.addEventListener("change", syncPreview);
      $("#ec-qty")?.addEventListener("input", syncPreview);
      syncUnits();

      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("export-convert", async () => {
          clearFieldErrors(form);
          const p = currentProduct();
          const body = {
            warehouseId: form.warehouseId.value,
            productId: form.productId.value,
            exportUnit: form.exportUnit.value,
            exportQuantity: Number(form.exportQuantity.value),
            reason: form.reason.value.trim() || null,
            serialNumbers: $$(".ec-serial", form).filter((c) => c.checked).map((c) => c.value)
          };
          const errors = validateExportConvertInput(body, { baseQuantity: baseQuantity(), trackSerial: Boolean(p?.trackSerial) });
          if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
          if (!body.serialNumbers.length) delete body.serialNumbers;
          try {
            const res = await api("/api/dms/warehouse/export-convert", { method: "POST", headers: { "Idempotency-Key": idempotencyKey }, body });
            if (!isViewActive(content)) return;
            closeModal();
            const serialNote = normalizeArray(res?.serialNumbers).length ? ` · ${t("Serial")}: ${normalizeArray(res.serialNumbers).join(", ")}` : "";
            const lotNote = res?.lotNumber ? ` · ${t("Lô")}: ${res.lotNumber}` : "";
            toast(`${t("Đã xuất")} ${res.exportQuantity} ${res.exportUnit} (-${res.baseQuantityDeducted} ${res.baseUnit})${lotNote}${serialNote}`, "success");
            loadStock();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, form.querySelector('button[type="submit"]'));
      });
    }

    $("#btn-inv-export-convert")?.addEventListener("click", () => openExportConvertForm());
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action='adjust-stock']");
      if (!btn) return;
      const row = stockView.rows.find((x) => String(x.id) === String(btn.dataset.id));
      if (row) openAdjustForm(row);
    });
    await Promise.all([loadStock(), loadCombos()]);
  }

  // ===== Tab phiếu nhập: vùng làm việc trong trang, lô/HSD và serial theo cấu hình sản phẩm =====
  async function renderReceiptsTab() {
    const receiptView = getViewState("inventory-receipts");

    const loadReceipts = async () => {
      const loadTicket = beginViewLoad(content, "loadReceipts");
      try {
        const res = await api("/api/dms/inventory/receipts", { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyInventoryListResult(receiptView, res);
        const draw = () => renderDataTable(region, {
          rows: receiptView.rows, search: receiptView.search, viewState: receiptView, permResource: "inventory",
          onSearch: (v, cb) => { receiptView.search = v; draw(); cb(); },
          columns: [
            ["source", "Nguồn", (r) => escapeHtml(t(RECEIPT_SOURCE_LABELS[r.source] || r.source || "—"))],
            ["sourceReference", "Mã tham chiếu"],
            ["status", "Trạng thái", (r) => escapeHtml(t(RECEIPT_STATUS_LABELS[r.status] || r.status || "—"))],
            ["createdAt", "Ngày tạo"], ["postedAt", "Ngày ghi tăng"]
          ],
          actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "Draft" ? [{ id: "post-receipt", label: "Ghi tăng tồn" }] : [])]
        });
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadReceipts);
      }
    };

    async function openReceiptForm() {
      let products, firstWarehouses;
      const firstDist = invView.filters.distributorId || dists[0]?.id || "";
      try {
        [products, firstWarehouses] = await Promise.all([
          fetchAllProductPages(),
          firstDist ? api(`/api/dms/warehouses?distributorId=${encodeURIComponent(firstDist)}`).then(normalizeArray) : Promise.resolve([])
        ]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được dữ liệu cho phiếu nhập."), "error");
      }
      if (!isViewActive(content)) return;
      const receivable = products.filter((p) => !p.isVariantTemplate && !p.isCombo && p.isActive !== false);
      const productsById = new Map(receivable.map((p) => [String(p.id), p]));
      const workspace = openPageWorkspace(region, {
        title: "Tạo phiếu nhập kho sell-in",
        note: "Phiếu nháp chưa cộng tồn cho tới khi bấm Ghi tăng tồn. Sản phẩm theo dõi lô cần số lô và HSD; sản phẩm theo dõi serial cần đủ serial (mỗi dòng một serial).",
        bodyHtml: `<form id="rec-form" novalidate><div class="form-error" data-error-summary></div><div class="form-grid">
          <label class="field">${escapeHtml(t("NPP"))} *<select name="distributorId" id="rf-dist" required>${selectOptionsHtml(dists, firstDist, "Chọn NPP")}</select>${fieldError("distributorId")}</label>
          <label class="field">${escapeHtml(t("Kho nhập"))} *<select name="warehouseId" id="rf-wh" required>${selectOptionsHtml(firstWarehouses, firstWarehouses.find((w) => w.isDefault)?.id || "", "Chọn kho")}</select>${fieldError("warehouseId")}</label>
          <label class="field">${escapeHtml(t("Nguồn"))} *<select name="source" id="rf-source"><option value="Manual">${escapeHtml(t("Nhập thủ công"))}</option><option value="Api">${escapeHtml(t("Đồng bộ hệ thống"))}</option></select></label>
          <label class="field">${escapeHtml(t("Mã tham chiếu (bắt buộc nếu đồng bộ hệ thống)"))}<input name="sourceReference" maxlength="100">${fieldError("sourceReference")}</label>
        </div>
        <div class="field full field-no-tooltip">
          <div class="form-section-head"><strong class="field-label-text">${escapeHtml(t("Dòng sản phẩm nhập"))}</strong><button type="button" class="button button-small" id="btn-add-rline">＋ ${escapeHtml(t("Thêm dòng"))}</button></div>
          <div id="rec-lines" class="receipt-lines"></div>${fieldError("lines")}
        </div>
        <div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu phiếu nháp"))}</button></div></form>`
      });
      if (!workspace) return;
      const ws = workspace.element;
      const form = $("#rec-form", ws);
      const box = $("#rec-lines", ws);

      const syncLineMode = (row) => {
        const product = productsById.get(String($(".rl-prod", row)?.value || ""));
        const isManual = $("#rf-source", ws)?.value !== "Api";
        const lotRequired = isManual && lotEnabled && Boolean(product?.trackLotAndExpiry);
        $$("[data-lot-required]", row).forEach((el) => { el.hidden = !lotRequired; });
        const serialWrap = $(".rl-serial-wrap", row);
        if (serialWrap) serialWrap.hidden = !product?.trackSerial;
        const qty = $(".rl-qty", row);
        if (qty) { qty.step = product?.trackSerial ? "1" : "any"; qty.min = product?.trackSerial ? "1" : "0.01"; }
      };
      // Gắn lại key lỗi theo thứ tự dòng hiện tại (dòng có thể đã bị xóa) để lỗi `lines[i].<trường>` của BE hiện đúng dòng.
      const reindexLines = () => {
        [...box.children].forEach((row, i) => {
          $$("[data-line-field]", row).forEach((el) => { el.dataset.fieldError = `lines[${i}].${el.dataset.lineField}`; });
          const title = $(".rl-index", row);
          if (title) title.textContent = `${t("Dòng")} ${i + 1}`;
        });
      };
      const lineError = (field) => `<small class="field-error-text" data-line-field="${field}" hidden></small>`;
      const addLine = () => {
        const row = document.createElement("div");
        row.className = "panel receipt-line";
        row.innerHTML = `<div class="form-section-head"><strong class="rl-index"></strong><button type="button" class="button button-small button-danger rl-del" aria-label="${escapeHtml(t("Xóa dòng"))}">×</button></div>
          <div class="form-grid">
            <label class="field">${escapeHtml(t("Sản phẩm"))} *<select class="rl-prod">${selectOptionsHtml(receivable, "", "Chọn sản phẩm", "id", (p) => `${p.name} (${p.sku})${p.trackLotAndExpiry ? ` · ${t("Lô/HSD")}` : ""}${p.trackSerial ? ` · ${t("Serial")}` : ""}`)}</select>${lineError("productId")}</label>
            <label class="field">${escapeHtml(t("Số lượng"))} *<input class="rl-qty" type="number" step="any" min="0.01" value="1">${lineError("quantity")}</label>
            <label class="field">${escapeHtml(t("Số lô"))}<span data-lot-required hidden> *</span><input class="rl-lot" maxlength="100" placeholder="${escapeHtml(t("Tùy chọn nếu không theo dõi lô"))}">${lineError("lotNumber")}</label>
            <label class="field">${escapeHtml(t("Ngày sản xuất"))}<input class="rl-prd" type="date">${lineError("productionDate")}</label>
            <label class="field">${escapeHtml(t("Hạn sử dụng"))}<span data-lot-required hidden> *</span><input class="rl-exp" type="date">${lineError("expirationDate")}</label>
            <label class="field full rl-serial-wrap" hidden>${escapeHtml(t("Serial (mỗi dòng một serial)"))}<textarea class="rl-serials" rows="3" placeholder="SN0001&#10;SN0002"></textarea>${lineError("serialNumbers")}</label>
          </div>`;
        $(".rl-del", row).addEventListener("click", () => {
          if (box.children.length <= 1) return toast("Phiếu nhập cần ít nhất một dòng sản phẩm.", "warning");
          row.remove();
          reindexLines();
        });
        $(".rl-prod", row).addEventListener("change", () => syncLineMode(row));
        box.appendChild(row);
        syncLineMode(row);
        reindexLines();
      };
      addLine();
      $("#btn-add-rline", ws)?.addEventListener("click", addLine);
      $("#rf-source", ws)?.addEventListener("change", () => [...box.children].forEach(syncLineMode));
      let warehouseRequestSeq = 0;
      $("#rf-dist", ws)?.addEventListener("change", async (e) => {
        const seq = ++warehouseRequestSeq;
        const whSelect = $("#rf-wh", ws);
        try {
          const list = e.target.value ? normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(e.target.value)}`)) : [];
          if (!isViewActive(content) || seq !== warehouseRequestSeq) return;
          if (whSelect) whSelect.innerHTML = selectOptionsHtml(list, list.find((w) => w.isDefault)?.id || "", "Chọn kho");
        } catch (err) {
          if (isAbortError(err) || seq !== warehouseRequestSeq) return;
          if (whSelect) whSelect.innerHTML = selectOptionsHtml([], "", "Chọn kho");
          showFieldErrors(form, { warehouseId: err.message || t("Không tải được danh sách kho.") });
        }
      });

      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("receipt-form", async () => {
          clearFieldErrors(form);
          reindexLines();
          const lines = [...box.children].map((row) => {
            const product = productsById.get(String($(".rl-prod", row).value || ""));
            return {
              productId: $(".rl-prod", row).value,
              quantity: Number($(".rl-qty", row).value),
              lotNumber: $(".rl-lot", row).value.trim() || null,
              productionDate: $(".rl-prd", row).value || null,
              expirationDate: $(".rl-exp", row).value || null,
              serialNumbers: product?.trackSerial ? parseSerialInput($(".rl-serials", row).value) : []
            };
          });
          const body = {
            distributorId: form.distributorId.value,
            warehouseId: form.warehouseId.value,
            source: form.source.value,
            sourceReference: form.sourceReference.value.trim() || null,
            lines
          };
          const errors = validateReceiptInput(body, { productsById, lotEnabled });
          if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
          body.lines = lines.map((l) => (l.serialNumbers.length ? l : { ...l, serialNumbers: undefined }));
          try {
            await api("/api/dms/inventory/receipts", { method: "POST", body });
            if (!isViewActive(content)) return;
            workspace.close();
            toast("Đã tạo phiếu nhập nháp.", "success");
            loadReceipts();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, form.querySelector('button[type="submit"]'));
      });
    }

    $("#btn-inv-create-rec")?.addEventListener("click", () => openReceiptForm());
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = receiptView.rows.find((x) => String(x.id) === String(btn.dataset.id));
      if (btn.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết phiếu nhập kho", "StockReceipt");
      if (btn.dataset.rowAction === "post-receipt") {
        if (!confirm(t("Ghi nhận phiếu nhập này vào tồn kho?"))) return;
        actionGuard.run(`post-receipt:${btn.dataset.id}`, async () => {
          try {
            await api(`/api/dms/inventory/receipts/${encodeURIComponent(btn.dataset.id)}/post`, { method: "POST", body: {} });
            if (!isViewActive(content)) return;
            toast("Đã ghi tăng tồn kho.", "success");
            loadReceipts();
          } catch (e) {
            if (isAbortError(e)) return;
            toast(e.message, "error");
          }
        }, btn);
      }
    });
    await loadReceipts();
  }

  // ===== Tab kho: trường tùy chỉnh theo công ty (entity warehouse), tạo/sửa kho, loại kho =====
  async function renderWarehousesTab() {
    if (!invView.filters.distributorId) return noDistributorPanel();
    const whView = getViewState("inventory-warehouses", { filters: { customFields: {} } });
    let schema = null;
    let types = [];

    const loadWarehouses = async () => {
      const loadTicket = beginViewLoad(content, "loadWarehouses");
      try {
        const [whs, typeRes, schemaRes] = await Promise.all([
          api(`/api/dms/warehouses?${listQueryWithoutPaging(whView, { distributorId: invView.filters.distributorId })}`, { signal: loadTicket.signal }),
          api("/api/dms/warehouse-types", { signal: loadTicket.signal }),
          // Fail-closed: chưa tải được schema trường tùy chỉnh của kho thì không render bảng/form.
          loadMasterDataSchema("warehouse", { signal: loadTicket.signal })
        ]);
        if (!loadTicket.isCurrent()) return;
        applyInventoryListResult(whView, whs);
        types = normalizeArray(typeRes);
        schema = schemaRes;
        renderDataTable(region, {
          rows: whView.rows, search: whView.search, viewState: whView, permResource: "warehouses",
          onServerSearch: (v) => { whView.search = v; loadWarehouses(); },
          onSortChange: () => loadWarehouses(),
          toolbarHtml: `${distSelectHtml("wh-dist")}${customFieldFilterBarHtml(schema, whView.filters.customFields)}<span class="cell-secondary">${escapeHtml(t("Loại kho hiện có"))}: ${types.map((x) => `${escapeHtml(x.name)} (${escapeHtml(x.code)})`).join(", ") || escapeHtml(t("Chưa có"))}</span>`,
          columns: [
            ["code", "Mã kho"], ["name", "Tên kho"], ["isDefault", "Kho mặc định"], ["allocationPriority", "Độ ưu tiên"],
            ["warehouseTypes", "Loại kho", (r) => normalizeArray(r.warehouseTypes).map((x) => escapeHtml(x.name)).join(", ") || "—"],
            ...customFieldColumns(schema)
          ],
          actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }]
        });
        bindDistSelect("wh-dist", () => loadWarehouses());
        bindCustomFieldFilterBar(region, (filters) => { whView.filters.customFields = filters; loadWarehouses(); });
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadWarehouses);
      }
    };

    function openWarehouseForm(row = null) {
      if (!schema) return;
      const isEdit = Boolean(row);
      const customHtml = customFieldInputsHtml(schema, row?.customFields);
      showModal(isEdit ? `${t("Sửa kho")} ${row.code}` : "Tạo kho NPP", isEdit ? "Mã kho và NPP không đổi được sau khi tạo." : "", `<form id="wh-form" novalidate><div class="form-grid">
        ${isEdit ? "" : `<label class="field">${escapeHtml(t("NPP"))} *<select name="distributorId" required>${selectOptionsHtml(dists, invView.filters.distributorId, "Chọn NPP")}</select>${fieldError("distributorId")}</label>`}
        <label class="field">${escapeHtml(t("Mã kho"))} *<input name="code" maxlength="50" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}>${fieldError("code")}</label>
        <label class="field">${escapeHtml(t("Tên kho"))} *<input name="name" maxlength="200" value="${escapeHtml(row?.name || "")}" required>${fieldError("name")}</label>
        <label class="field">${escapeHtml(t("Độ ưu tiên xuất"))}<input name="allocationPriority" type="number" step="1" value="${escapeHtml(row?.allocationPriority ?? 1)}">${fieldError("allocationPriority")}</label>
        <div class="field full"><label class="switch-card"><input type="checkbox" name="isDefault" ${row?.isDefault ? "checked" : ""}><div><strong>${escapeHtml(t("Đặt làm kho mặc định"))}</strong></div></label></div>
      </div>
      ${customHtml ? `<div class="form-section-head"><strong>${escapeHtml(t("Thông tin bổ sung"))}</strong></div><div class="form-grid">${customHtml}</div>` : ""}
      <div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`, Boolean(customHtml));
      const form = $("#wh-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("warehouse-form", async () => {
          clearFieldErrors(form);
          const custom = readCustomFieldValues(form, schema);
          const errors = { ...custom.errors };
          if (!isEdit && !form.distributorId.value) errors.distributorId = t("Vui lòng chọn NPP.");
          if (!isEdit && !form.code.value.trim()) errors.code = t("Vui lòng nhập mã kho.");
          if (!form.name.value.trim()) errors.name = t("Vui lòng nhập tên kho.");
          if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
          const common = { name: form.name.value.trim(), isDefault: form.isDefault.checked, allocationPriority: Number(form.allocationPriority.value || 1), customFields: custom.values };
          try {
            if (isEdit) await api(`/api/dms/warehouses/${encodeURIComponent(row.id)}`, { method: "PUT", body: common });
            else await api("/api/dms/warehouses", { method: "POST", body: { ...common, distributorId: form.distributorId.value, code: form.code.value.trim(), warehouseTypeIds: [] } });
            if (!isViewActive(content)) return;
            closeModal();
            toast(isEdit ? "Đã cập nhật kho." : "Đã tạo kho.", "success");
            loadWarehouses();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, form.querySelector('button[type="submit"]'));
      });
    }

    function openWarehouseTypeForm() {
      showModal("Thêm loại kho", "", `<form id="wht-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Mã loại"))} *<input name="code" maxlength="50" required>${fieldError("code")}</label>
        <label class="field">${escapeHtml(t("Tên loại kho"))} *<input name="name" maxlength="200" required>${fieldError("name")}</label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`);
      const form = $("#wht-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("warehouse-type-form", async () => {
          clearFieldErrors(form);
          const errors = {};
          if (!form.code.value.trim()) errors.code = t("Vui lòng nhập mã loại kho.");
          if (!form.name.value.trim()) errors.name = t("Vui lòng nhập tên loại kho.");
          if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
          try {
            await api("/api/dms/warehouse-types", { method: "POST", body: { code: form.code.value.trim(), name: form.name.value.trim() } });
            if (!isViewActive(content)) return;
            closeModal();
            toast("Đã tạo loại kho.", "success");
            loadWarehouses();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, form.querySelector('button[type="submit"]'));
      });
    }

    $("#btn-inv-create-wht")?.addEventListener("click", () => openWarehouseTypeForm());
    $("#btn-inv-create-wh")?.addEventListener("click", () => openWarehouseForm());
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = whView.rows.find((x) => String(x.id) === String(btn.dataset.id));
      if (!row) return;
      if (btn.dataset.rowAction === "edit") return openWarehouseForm(row);
      if (btn.dataset.rowAction === "detail") return showRecordDetailsModal(row, "Chi tiết kho", "Warehouse", customFieldDetailHtml(schema, row.customFields), { onEdit: () => openWarehouseForm(row), permResource: "warehouses" });
    });
    await loadWarehouses();
  }

  // ===== Tab lô/HSD: chọn NPP và kho, khai báo lô cần quyền inventory:update =====
  async function renderLotsTab() {
    if (!lotEnabled) {
      region.innerHTML = `<div class="panel"><div class="empty-state"><strong>${escapeHtml(t("Tính năng lô/hạn sử dụng & FEFO đang tắt"))}</strong>${escapeHtml(t("Vào mục Quản trị hệ thống → Cấu hình công ty và bật tùy chọn Theo dõi lô/hạn sử dụng (FEFO) để sử dụng."))}</div></div>`;
      return;
    }
    if (!invView.filters.distributorId) return noDistributorPanel();
    const lotView = getViewState("inventory-lots");
    let warehouses = [];

    const loadLots = async () => {
      const loadTicket = beginViewLoad(content, "loadLots");
      try {
        const whs = await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(invView.filters.distributorId)}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        warehouses = normalizeArray(whs);
        if (!warehouses.some((w) => String(w.id) === String(invView.filters.warehouseId))) invView.filters.warehouseId = warehouses[0]?.id || "";
        const rows = invView.filters.warehouseId
          ? normalizeArray(await api(`/api/dms/inventory/lots?warehouseId=${encodeURIComponent(invView.filters.warehouseId)}`, { signal: loadTicket.signal }))
          : [];
        if (!loadTicket.isCurrent()) return;
        lotView.rows = rows;
        lotView.total = rows.length;
        const draw = () => {
          renderDataTable(region, {
            rows: lotView.rows, search: lotView.search, viewState: lotView, permResource: "inventory",
            onSearch: (v, cb) => { lotView.search = v; draw(); cb(); },
            toolbarHtml: `${distSelectHtml("lot-dist")}<select id="lot-wh" class="filter-control" aria-label="${escapeHtml(t("Kho"))}">${selectOptionsHtml(warehouses, invView.filters.warehouseId, "Chọn kho")}</select>`,
            columns: [["sku", "SKU"], ["name", "Sản phẩm"], ["lotNumber", "Số lot"], ["productionDate", "NSX"], ["expirationDate", "HSD"], ["onHandQuantity", "Tồn lot"], ["remainingPercent", "% còn lại"], ["alertColor", "Cảnh báo"]]
          });
          bindDistSelect("lot-dist", () => loadLots());
          $("#lot-wh", region)?.addEventListener("change", (e) => { invView.filters.warehouseId = e.target.value; loadLots(); });
        };
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadLots);
      }
    };

    async function openDeclareLotForm() {
      let stockRows;
      try {
        stockRows = normalizeArray(await api(`/api/dms/inventory?distributorId=${encodeURIComponent(invView.filters.distributorId)}`));
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được tồn kho."), "error");
      }
      if (!isViewActive(content)) return;
      const productOptions = Array.from(new Map(stockRows.filter((r) => r.trackLotAndExpiry !== false).map((r) => [String(r.productId), r])).values());
      showModal("Khai báo / phân bổ lot & HSD", "Tổng số lượng các lot phải <= tồn hiện có của kho.", `<form id="lot-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Kho"))} *<select name="warehouseId" required>${selectOptionsHtml(warehouses, invView.filters.warehouseId, "Chọn kho")}</select>${fieldError("warehouseId")}</label>
        <label class="field">${escapeHtml(t("Sản phẩm"))} *<select name="productId" required>${selectOptionsHtml(productOptions, "", "Chọn SP", "productId", (p) => `${p.name} (${p.sku})`)}</select>${fieldError("productId")}</label>
        <label class="field">${escapeHtml(t("Số lot"))} *<input name="lotNumber" maxlength="100" required>${fieldError("lotNumber")}</label>
        <label class="field">${escapeHtml(t("Số lượng"))} *<input name="quantity" type="number" step="any" min="0.01" required>${fieldError("quantity")}</label>
        <label class="field">${escapeHtml(t("Ngày sản xuất"))}<input name="productionDate" type="date">${fieldError("productionDate")}</label>
        <label class="field">${escapeHtml(t("Hạn sử dụng"))} *<input name="expirationDate" type="date" required>${fieldError("expirationDate")}</label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu lot"))}</button></div></form>`);
      const form = $("#lot-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("declare-lot", async () => {
          clearFieldErrors(form);
          const errors = {};
          if (!form.warehouseId.value) errors.warehouseId = t("Vui lòng chọn kho.");
          if (!form.productId.value) errors.productId = t("Vui lòng chọn sản phẩm.");
          if (!form.lotNumber.value.trim()) errors.lotNumber = t("Vui lòng nhập số lot.");
          if (!(Number(form.quantity.value) > 0)) errors.quantity = t("Số lượng phải lớn hơn 0.");
          if (!form.expirationDate.value) errors.expirationDate = t("Vui lòng chọn hạn sử dụng.");
          else if (form.productionDate.value && form.expirationDate.value <= form.productionDate.value) errors.expirationDate = t("Hạn sử dụng phải sau ngày sản xuất.");
          if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
          try {
            await api("/api/dms/inventory/lots", {
              method: "PUT",
              body: { warehouseId: form.warehouseId.value, productId: form.productId.value, lines: [{ lotNumber: form.lotNumber.value.trim(), productionDate: form.productionDate.value || null, expirationDate: form.expirationDate.value, quantity: Number(form.quantity.value) }] }
            });
            if (!isViewActive(content)) return;
            closeModal();
            toast("Đã khai báo lô.", "success");
            loadLots();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, form.querySelector('button[type="submit"]'));
      });
    }

    $("#btn-inv-declare-lot")?.addEventListener("click", () => openDeclareLotForm());
    await loadLots();
  }

  // ===== Tab serial & bảo hành: tra cứu phân trang phía server =====
  async function renderSerialsTab() {
    if (!invView.filters.distributorId) return noDistributorPanel();
    const serialView = getViewState("inventory-serials", { filters: { status: "" } });

    const loadSerials = async () => {
      const loadTicket = beginViewLoad(content, "loadSerials");
      try {
        const res = await api(`/api/dms/inventory/serials?${buildListQuery(serialView, { distributorId: invView.filters.distributorId, status: serialView.filters.status })}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyInventoryListResult(serialView, res);
        const statusOptions = Object.entries(SERIAL_STATUS_LABELS).map(([v, label]) => `<option value="${v}" ${serialView.filters.status === v ? "selected" : ""}>${escapeHtml(t(label))}</option>`).join("");
        renderDataTable(region, {
          rows: serialView.rows, search: serialView.search, viewState: serialView, permResource: "inventory",
          paginated: true, pageNumber: serialView.pageNumber, pageSize: serialView.pageSize, total: serialView.total,
          onPageChange: (p) => { serialView.pageNumber = p; loadSerials(); },
          onPageSizeChange: (n) => { serialView.pageSize = normalizePageSize(n); serialView.pageNumber = 1; loadSerials(); },
          onServerSearch: (v) => { serialView.search = v; serialView.pageNumber = 1; loadSerials(); },
          onSortChange: () => { serialView.pageNumber = 1; loadSerials(); },
          toolbarHtml: `${distSelectHtml("serial-dist")}<select id="serial-status" class="filter-control" aria-label="${escapeHtml(t("Lọc trạng thái"))}"><option value="">${escapeHtml(t("Tất cả trạng thái"))}</option>${statusOptions}</select>`,
          emptyText: "Chưa có serial phù hợp. Serial được ghi khi phiếu nhập có serial được ghi tăng tồn.",
          columns: [
            ["serialNumber", "Serial"], ["sku", "SKU"], ["productName", "Sản phẩm"], ["warehouseName", "Kho"],
            ["status", "Trạng thái", (r) => escapeHtml(t(SERIAL_STATUS_LABELS[r.status] || r.status || "—"))],
            ["outletName", "Điểm bán nhận"],
            ["receivedAt", "Ngày nhập", (r) => escapeHtml(r.receivedAt ? formatValue(r.receivedAt, "createdAt") : "—")],
            ["issuedAt", "Ngày xuất", (r) => escapeHtml(r.issuedAt ? formatValue(r.issuedAt, "createdAt") : "—")],
            ["warrantyUntil", "Bảo hành đến", (r) => escapeHtml(formatDateOnly(r.warrantyUntil))],
            ["warrantyStatus", "Tình trạng bảo hành", (r) => escapeHtml(t(r.status === "InStock" ? "Kích hoạt khi xuất kho" : (WARRANTY_STATUS_LABELS[r.warrantyStatus] || r.warrantyStatus || "—")))]
          ],
          actions: [{ id: "detail", label: "Chi tiết" }]
        });
        bindDistSelect("serial-dist", () => { serialView.pageNumber = 1; loadSerials(); });
        $("#serial-status", region)?.addEventListener("change", (e) => { serialView.filters.status = e.target.value; serialView.pageNumber = 1; loadSerials(); });
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadSerials);
      }
    };

    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action='detail']");
      if (!btn) return;
      const row = serialView.rows.find((x) => String(x.id) === String(btn.dataset.id));
      if (row) showRecordDetailsModal(row, `${t("Serial")} ${row.serialNumber}`, "StockSerial");
    });
    await loadSerials();
  }

  // ===== Tab min/max: ngưỡng và cảnh báo =====
  async function renderMinMaxTab() {
    if (!minMaxEnabled) {
      region.innerHTML = `<div class="panel"><div class="empty-state"><strong>${escapeHtml(t("Tính năng cảnh báo tồn kho tối thiểu/tối đa đang tắt"))}</strong>${escapeHtml(t("Vào mục Quản trị hệ thống → Cấu hình công ty và bật tùy chọn Cảnh báo tồn kho tối thiểu/tối đa để sử dụng."))}</div></div>`;
      return;
    }
    const ruleView = getViewState("inventory-minmax");

    const loadMinMax = async () => {
      const loadTicket = beginViewLoad(content, "loadMinMax");
      try {
        const [rules, alerts] = await Promise.all([
          api("/api/dms/inventory/min-max-rules", { signal: loadTicket.signal }),
          api("/api/dms/inventory/alerts", { signal: loadTicket.signal })
        ]);
        if (!loadTicket.isCurrent()) return;
        applyInventoryListResult(ruleView, rules);
        region.innerHTML = `<div class="stats-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:16px">
          <article class="stat-card"><div class="stat-top"><span>${escapeHtml(t("Vượt ngưỡng tối đa × 1.5"))}</span></div><div class="stat-number">${normalizeArray(alerts?.overMaxAlerts).length}</div></article>
          <article class="stat-card"><div class="stat-top"><span>${escapeHtml(t("SKU có tồn chưa cài mức tối thiểu"))}</span></div><div class="stat-number">${normalizeArray(alerts?.missingRuleAlerts).length}</div></article>
        </div><div id="mm-table"></div>`;
        const draw = () => renderDataTable($("#mm-table", region), {
          rows: ruleView.rows, search: ruleView.search, viewState: ruleView, permResource: "inventory",
          onSearch: (v, cb) => { ruleView.search = v; draw(); cb(); },
          columns: [
            ["criterionType", "Tiêu chí", (r) => escapeHtml(t(MINMAX_CRITERION_LABELS[r.criterionType] || r.criterionType || "—"))],
            ["minValue", "Tối thiểu"], ["maxValue", "Tối đa"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"], ["isActive", "Trạng thái"]
          ],
          // Phase 3i: sửa ngưỡng cần inventory:update, xóa (ngừng áp dụng) cần inventory:delete; tập đoàn ẩn cả hai.
          actions: [{ id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }]
        });
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadMinMax);
      }
    };

    async function openRuleForm(row = null) {
      const isEdit = Boolean(row);
      let products;
      try {
        products = await fetchAllProductPages();
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được danh mục sản phẩm."), "error");
      }
      if (!isViewActive(content)) return;
      const leafProducts = products.filter((p) => !p.isVariantTemplate);
      const today = formatDateInput(new Date());
      const fromValue = row?.effectiveFrom ? String(row.effectiveFrom).slice(0, 10) : today;
      const toValue = row?.effectiveTo ? String(row.effectiveTo).slice(0, 10) : "";
      showModal(isEdit ? "Sửa ngưỡng tồn kho tối thiểu/tối đa" : "Thêm ngưỡng tồn kho tối thiểu/tối đa", "", `<form id="mm-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("NPP (để trống = tất cả)"))}<select name="distributorId">${selectOptionsHtml(dists, row?.distributorId || "", "Tất cả NPP")}</select>${fieldError("distributorId")}</label>
        <label class="field">${escapeHtml(t("Sản phẩm (để trống = tất cả)"))}<select name="productId">${selectOptionsHtml(leafProducts, row?.productId || "", "Tất cả SKU", "id", (p) => `${p.name} (${p.sku})`)}</select>${fieldError("productId")}</label>
        <label class="field">${escapeHtml(t("Tiêu chí"))}<select name="criterionType">${Object.entries(MINMAX_CRITERION_LABELS).map(([v, label]) => `<option value="${v}" ${(row?.criterionType || "Quantity") === v ? "selected" : ""}>${escapeHtml(t(label))}</option>`).join("")}</select></label>
        <label class="field">${escapeHtml(t("Từ ngày"))} *<input name="effectiveFrom" type="date" value="${escapeHtml(fromValue)}" required>${fieldError("effectiveFrom")}</label>
        <label class="field">${escapeHtml(t("Đến ngày"))}<input name="effectiveTo" type="date" value="${escapeHtml(toValue)}">${fieldError("effectiveTo")}</label>
        <label class="field">${escapeHtml(t("Mức tối thiểu"))} *<input name="minValue" type="number" step="any" min="0" value="${escapeHtml(String(row?.minValue ?? 10))}" required>${fieldError("minValue")}</label>
        <label class="field">${escapeHtml(t("Mức tối đa"))} *<input name="maxValue" type="number" step="any" min="0" value="${escapeHtml(String(row?.maxValue ?? 100))}" required>${fieldError("maxValue")}</label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu ngưỡng"))}</button></div></form>`);
      const form = $("#mm-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("minmax-form", async () => {
          clearFieldErrors(form);
          const input = { minValue: form.minValue.value, maxValue: form.maxValue.value, effectiveFrom: form.effectiveFrom.value, effectiveTo: form.effectiveTo.value };
          const errors = validateMinMaxInput(input);
          if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
          try {
            await api(isEdit ? `/api/dms/inventory/min-max-rules/${encodeURIComponent(row.id)}` : "/api/dms/inventory/min-max-rules", {
              method: isEdit ? "PUT" : "POST",
              body: { distributorId: form.distributorId.value || null, productId: form.productId.value || null, criterionType: form.criterionType.value, minValue: Number(input.minValue), maxValue: Number(input.maxValue), effectiveFrom: input.effectiveFrom, effectiveTo: input.effectiveTo || null, isActive: true }
            });
            if (!isViewActive(content)) return;
            closeModal();
            toast("Đã lưu ngưỡng Min/Max.", "success");
            loadMinMax();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, form.querySelector('button[type="submit"]'));
      });
    }

    $("#btn-inv-create-rule")?.addEventListener("click", () => openRuleForm());
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = ruleView.rows.find((x) => String(x.id) === String(btn.dataset.id));
      if (!row) return;
      if (btn.dataset.rowAction === "edit") openRuleForm(row);
      if (btn.dataset.rowAction === "delete") {
        if (!confirm(t("Ngừng áp dụng ngưỡng tồn kho này?"))) return;
        actionGuard.run(`minmax-delete:${row.id}`, async () => {
          try {
            await api(`/api/dms/inventory/min-max-rules/${encodeURIComponent(row.id)}`, { method: "DELETE" });
            if (!isViewActive(content)) return;
            toast("Đã xóa ngưỡng Min/Max.", "success");
            loadMinMax();
          } catch (e) {
            if (!isAbortError(e)) toast(e.message, "error");
          }
        }, btn);
      }
    });
    await loadMinMax();
  }
}

/**
 * Tab "Đơn vị tính & quy đổi" của màn Sản phẩm (việc dồn từ Phase 3c, làm ở Phase 3e):
 * state riêng cho từng bảng, khung lỗi khi tải, lỗi tại field, chống bấm trùng; quyền khớp BE
 * (thêm ĐVT `products:create`, sửa ĐVT `products:update`, khai báo quy đổi `products:update`, xóa `products:delete`).
 */
export async function renderUomTab(content, region) {
  const uomView = getViewState("uoms");
  const convView = getViewState("uom-conversions");
  const actionGuard = createActionGuard();
  let products = [];
  region.innerHTML = `<div class="panel"><div class="panel-header"><div><h2>${escapeHtml(t("Danh mục đơn vị tính (ĐVT)"))}</h2></div></div><div id="uom-list-table">${loadingPanel()}</div></div>
    <div class="panel" style="margin-top:16px"><div class="panel-header"><div><h2>${escapeHtml(t("Bảng quy đổi ĐVT khi xuất kho"))}</h2><div class="panel-subtitle">${escapeHtml(t("Ví dụ: 1 Thùng = 24 Hộp (ĐVT gốc của sản phẩm)."))}</div></div></div><div id="uom-conv-table">${loadingPanel()}</div></div>`;
  const uomRegion = $("#uom-list-table", region);
  const convRegion = $("#uom-conv-table", region);

  const loadUoms = async () => {
    const loadTicket = beginViewLoad(content, "loadUoms");
    try {
      const res = await api(withDeletedQuery("/api/dms/uoms", Boolean(uomView.filters.showDeleted)), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyInventoryListResult(uomView, res);
      const draw = () => renderDataTable(uomRegion, {
        rows: uomView.rows, search: uomView.search, viewState: uomView, permResource: "products",
        onSearch: (v, cb) => { uomView.search = v; draw(); cb(); },
        columns: [["code", "Mã ĐVT"], ["name", "Tên ĐVT"], ["description", "Mô tả"]],
        actions: [{ id: "edit-uom", label: "Sửa" }, { id: "del-uom", label: "Xóa", danger: true }],
        bulkDeleteUrl: "/api/dms/uoms",
        ...trashFilterOptions("uoms", loadUoms, "products", uomView)
      });
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(uomRegion, e, loadUoms);
    }
  };

  const loadConversions = async () => {
    const loadTicket = beginViewLoad(content, "loadConversions");
    try {
      const res = await api(withDeletedQuery("/api/dms/product-unit-conversions", Boolean(convView.filters.showDeleted)), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyInventoryListResult(convView, res);
      const draw = () => renderDataTable(convRegion, {
        rows: convView.rows, search: convView.search, viewState: convView, permResource: "products",
        onSearch: (v, cb) => { convView.search = v; draw(); cb(); },
        columns: [
          ["productSku", "SKU"], ["productName", "Sản phẩm"], ["fromUnit", "ĐVT xuất / quy đổi"],
          ["conversionFactor", "Tỷ lệ quy đổi", (r) => `1 ${escapeHtml(r.fromUnit)} = <strong>${escapeHtml(String(r.conversionFactor))}</strong> ${escapeHtml(r.baseUnit || r.toUnit)}`],
          ["baseUnit", "ĐVT gốc (lưu kho)"]
        ],
        actions: [{ id: "del-conv", label: "Xóa", danger: true }],
        bulkDeleteUrl: "/api/dms/product-unit-conversions",
        ...trashFilterOptions("unit-conversions", loadConversions, "products", convView)
      });
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(convRegion, e, loadConversions);
    }
  };

  function openUomForm(row = null) {
    const isEdit = Boolean(row);
    showModal(isEdit ? "Cập nhật đơn vị tính" : "Thêm đơn vị tính", "", `<form id="uom-form" novalidate><div class="form-grid">
      <label class="field">${escapeHtml(t("Mã ĐVT"))} *<input name="code" maxlength="50" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"} placeholder="VD: THUNG">${fieldError("code")}</label>
      <label class="field">${escapeHtml(t("Tên ĐVT"))} *<input name="name" maxlength="100" value="${escapeHtml(row?.name || "")}" required placeholder="VD: Thùng">${fieldError("name")}</label>
      <label class="field full">${escapeHtml(t("Mô tả"))}<input name="description" maxlength="500" value="${escapeHtml(row?.description || "")}">${fieldError("description")}</label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`);
    const form = $("#uom-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("uom-form", async () => {
        clearFieldErrors(form);
        const errors = {};
        if (!isEdit && !form.code.value.trim()) errors.code = t("Vui lòng nhập mã ĐVT.");
        if (!form.name.value.trim()) errors.name = t("Vui lòng nhập tên ĐVT.");
        if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
        try {
          await api(isEdit ? `/api/dms/uoms/${encodeURIComponent(row.id)}` : "/api/dms/uoms", {
            method: isEdit ? "PUT" : "POST",
            body: { code: isEdit ? row.code : form.code.value.trim(), name: form.name.value.trim(), description: form.description.value.trim() || null }
          });
          if (!isViewActive(content)) return;
          closeModal();
          toast("Đã lưu đơn vị tính.", "success");
          loadUoms();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, form.querySelector('button[type="submit"]'));
    });
  }

  async function openConversionForm() {
    try {
      if (!products.length) products = (await fetchAllProductPages()).filter((p) => !p.isVariantTemplate && !p.isCombo);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được danh mục sản phẩm."), "error");
    }
    if (!isViewActive(content)) return;
    const activeUoms = uomView.filters.showDeleted ? [] : uomView.rows;
    showModal("Khai báo quy đổi ĐVT", "1 đơn vị xuất = hệ số × đơn vị lưu kho gốc của sản phẩm.", `<form id="conv-form" novalidate><div class="form-grid">
      <label class="field full">${escapeHtml(t("Sản phẩm"))} *<select name="productId" required>${selectOptionsHtml(products, "", "Chọn sản phẩm", "id", (p) => `${p.sku} · ${p.name} (${t("Gốc")}: ${p.unit})`)}</select>${fieldError("productId")}</label>
      <label class="field">${escapeHtml(t("Đơn vị xuất / quy đổi"))} *<select name="fromUnit" required>${selectOptionsHtml(activeUoms, "", "Chọn ĐVT", "name", (u) => `${u.name} (${u.code})`)}</select>${fieldError("fromUnit")}</label>
      <label class="field">${escapeHtml(t("Hệ số quy đổi (ra ĐVT gốc)"))} *<input name="conversionFactor" type="number" step="any" min="0.0001" value="1" required>${fieldError("conversionFactor")}</label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu quy đổi"))}</button></div></form>`);
    const form = $("#conv-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("conversion-form", async () => {
        clearFieldErrors(form);
        const product = products.find((p) => String(p.id) === String(form.productId.value));
        const errors = {};
        if (!form.productId.value) errors.productId = t("Vui lòng chọn sản phẩm.");
        if (!form.fromUnit.value) errors.fromUnit = t("Vui lòng chọn đơn vị xuất.");
        else if (product && form.fromUnit.value === product.unit) errors.fromUnit = t("Đơn vị xuất phải khác ĐVT gốc của sản phẩm.");
        if (!(Number(form.conversionFactor.value) > 0)) errors.conversionFactor = t("Hệ số quy đổi phải lớn hơn 0.");
        if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
        try {
          await api("/api/dms/product-unit-conversions", {
            method: "POST",
            body: { productId: form.productId.value, fromUnit: form.fromUnit.value, toUnit: product?.unit || null, conversionFactor: Number(form.conversionFactor.value), isDefaultExportUnit: true }
          });
          if (!isViewActive(content)) return;
          closeModal();
          toast("Đã lưu quy đổi ĐVT.", "success");
          loadConversions();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, form.querySelector('button[type="submit"]'));
    });
  }

  const deleteRow = (url, message, reload, btn) => actionGuard.run(`delete:${url}`, async () => {
    try {
      await api(url, { method: "DELETE" });
      if (!isViewActive(content)) return;
      toast(message, "success");
      reload();
    } catch (e) {
      if (isAbortError(e)) return;
      toast(e.message, "error");
    }
  }, btn);

  uomRegion.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const row = uomView.rows.find((x) => String(x.id) === String(btn.dataset.id));
    if (btn.dataset.rowAction === "edit-uom" && row) return openUomForm(row);
    if (btn.dataset.rowAction === "del-uom" && confirm(t("Xóa đơn vị tính này?"))) {
      deleteRow(`/api/dms/uoms/${encodeURIComponent(btn.dataset.id)}`, "Đã xóa ĐVT.", loadUoms, btn);
    }
  });
  convRegion.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    if (btn.dataset.rowAction === "del-conv" && confirm(t("Xóa quy đổi ĐVT này?"))) {
      deleteRow(`/api/dms/product-unit-conversions/${encodeURIComponent(btn.dataset.id)}`, "Đã xóa quy đổi ĐVT.", loadConversions, btn);
    }
  });
  $("#btn-create-uom")?.addEventListener("click", () => openUomForm());
  $("#btn-create-conv")?.addEventListener("click", () => openConversionForm());
  await Promise.all([loadUoms(), loadConversions()]);
}
