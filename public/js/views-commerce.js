import {
  $, $$, api, beginViewLoad, isViewActive, escapeHtml, formatDateInput, formatValue, getDefaultCurrencyCode, getValue,
  hasPermission, hasSellOutStepPermission, isAbortError, isAdminUser, isMtEmployee, loadIndustryProfiles, loadMasterDataSchema, makeIdempotencyKey, normalizeArray, showModal, closeModal, state, statusBadge, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import { POSM_MATERIAL_OPTIONS, PRODUCT_CATEGORY_OPTIONS, PRODUCT_UNIT_OPTIONS, VISIT_PURPOSE_OPTIONS, pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import { bindDataTransferToolbar, dataTransferButtonsHtml } from "./data-transfer.js";
import { bindLogoPicker, isSafeLogoUrl, renderCompanyLogoBox, renderLogoPickerHtml } from "./theme.js";
import {
  applyApiFieldErrors, clearFieldErrors, currencyOptionsHtml, customFieldColumns, customFieldDetailHtml, customFieldInputsHtml, formatFieldLabel,
  hasSchemaCapability, isStandardFieldVisible, readCustomFieldValues, renderDataTable, selectOptionsHtml, showFieldErrors, showRecordDetailsModal,
  staticOptionsHtml, trashFilterOptions, bindCustomFieldFilterBar, customFieldFilterBarHtml, showErrorSummary, showLoadError,
  openPageWorkspace, normalizeSearchText, workflowStepperHtml, auditTimelineHtml, createActionGuard
} from "./ui-table.js";
import { permAttr } from "./permission-guard.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";

export async function renderCommercePage(pageId, content) {
  if (["products", "product-attributes", "prices"].includes(pageId)) return renderProductsAndPrices(content, pageId);
  if (pageId === "sellin" || pageId === "sellout") return renderOrdersPage(pageId, content);
  if (pageId === "promotions") return renderPromotions(content);
  if (pageId === "inventory") return renderInventoryWorkspace(content);
  if (pageId === "visits" || pageId === "visit-plans") {
    return renderVisitsWorkspace(content, pageId);
  }
  if (pageId === "posm") return renderPosmPage(content);
}

function parseVariantAttributes(raw) {
  if (!raw || raw === "{}") return {};
  if (typeof raw === "object") return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function formatVariantSummary(row) {
  if (row.isCombo) {
    const items = normalizeArray(row.comboItems);
    const summary = items.length
      ? items.map((c) => `${c.componentSku || c.componentName} × ${c.quantity}`).join(", ")
      : t("Chưa khai báo thành phần");
    return `<div><span class="badge badge-warning">${escapeHtml(t("Combo"))}</span> <span class="cell-secondary">${escapeHtml(summary)}</span></div>`;
  }
  if (row.isVariantTemplate) return `<span class="badge badge-info">${escapeHtml(t(`Sản phẩm gốc · ${row.variantCount || 0} biến thể`))}</span>`;
  const attrs = Object.entries(parseVariantAttributes(row.variantAttributesJson));
  if (!attrs.length && !row.parentProductId) return `<span class="cell-secondary">${escapeHtml(t("Sản phẩm đơn"))}</span>`;
  const attrText = attrs.map(([k, v]) => `${k}: ${v}`).join(" · ");
  const parentLabel = row.parentProductName ? `${row.parentProductName}` : t("Biến thể SKU");
  return `<div><span class="badge badge-success">${escapeHtml(t("Biến thể"))}</span> <span class="cell-secondary">${escapeHtml(attrText || parentLabel)}</span></div>`;
}

function normalizeSkuSlug(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
}

function buildVariantCombinations(selectedGroups, parent) {
  const validGroups = selectedGroups.filter((g) => g.values.length > 0);
  if (!validGroups.length) return [];
  let combos = [[]];
  for (const group of validGroups) {
    const next = [];
    for (const combo of combos) {
      for (const val of group.values) next.push([...combo, { attr: group.name, code: val.code || normalizeSkuSlug(val.value), value: val.value }]);
    }
    combos = next;
    if (combos.length > 100) return combos.slice(0, 100);
  }
  return combos.map((combo) => {
    const suffix = combo.map((c) => c.code).filter(Boolean).join("-");
    const label = combo.map((c) => c.value).join(" / ");
    const attributes = Object.fromEntries(combo.map((c) => [c.attr, c.value]));
    return {
      sku: suffix ? `${parent.sku}-${suffix}` : `${parent.sku}-VAR`,
      name: `${parent.name} (${label})`,
      listPrice: Number(parent.listPrice ?? 0),
      barcode: "",
      attributes
    };
  });
}

// 1. PRODUCTS, MULTI-INDUSTRY ATTRIBUTES, VARIANTS & DISTRIBUTOR PRICES
/** Lỗi khi lưu form (Phase 3c): lỗi theo trường gắn tại field và vào khối tóm tắt; dữ liệu đã nhập giữ nguyên. */
function showFormApiError(form, error) {
  if (applyApiFieldErrors(form, error)) showErrorSummary(form, error.data.errors);
  else showErrorSummary(form, {}, error?.message || t("Không lưu được dữ liệu."));
}

/**
 * Tải toàn bộ SKU cho form chọn sản phẩm (bảng giá, CTKM). API danh mục trả tối đa 200 dòng mỗi trang,
 * nên đọc lần lượt các trang thay vì chỉ lấy trang đầu (trước Phase 3c form chỉ thấy 50 SKU đầu).
 */
export async function fetchAllProducts(extra = {}, fetcher = api) {
  const all = [];
  for (let page = 1; page <= 25; page += 1) {
    const params = new URLSearchParams({ ...extra, page: String(page), pageSize: "200" });
    const res = await fetcher(`/api/dms/products?${params}`);
    const items = normalizeArray(res);
    all.push(...items);
    const total = Number(res?.total ?? all.length);
    if (items.length < 200 || all.length >= total) break;
  }
  return all;
}

/** Ghi kết quả danh sách giá vào state riêng: dạng phân trang (web gửi `page`) hoặc mảng (tương thích cũ). */
export function applyPriceListResult(view, res) {
  if (res && Array.isArray(res.items)) {
    view.rows = res.items;
    view.total = Number(res.total ?? res.items.length);
  } else {
    view.rows = normalizeArray(res);
    view.total = view.rows.length;
  }
  return view;
}

/** Kiểm tra form thuộc tính sản phẩm; trả về lỗi theo trường `{ code, name, values }`. */
export function validateAttributeInput({ code = "", name = "", values = [] } = {}) {
  const errors = {};
  if (!String(code || "").trim()) errors.code = t("Vui lòng nhập Mã thuộc tính.");
  if (!String(name || "").trim()) errors.name = t("Vui lòng nhập Tên thuộc tính.");
  const list = Array.isArray(values) ? values : [];
  if (!list.length || list.some((v) => !String(v?.value || "").trim())) errors.values = t("Mỗi dòng giá trị cần có giá trị hiển thị.");
  return errors;
}

/**
 * Kiểm tra thiết lập bảng giá (Phase 3c). `items` là các SKU đã tích chọn `{ productId, rawPrice }`.
 * Trả về `{ errors, items, invalidProductIds }`: lỗi theo trường (effectiveFrom, effectiveTo, items) và danh sách gửi BE.
 */
export function validatePriceSetup({ effectiveFrom = "", effectiveTo = "", items = [] } = {}) {
  const errors = {};
  const from = effectiveFrom ? new Date(effectiveFrom) : null;
  const to = effectiveTo ? new Date(effectiveTo) : null;
  if (!from || Number.isNaN(from.getTime())) errors.effectiveFrom = t("Vui lòng nhập Hiệu lực từ.");
  if (effectiveTo && (!to || Number.isNaN(to.getTime()))) errors.effectiveTo = t("Ngày hiệu lực đến không hợp lệ.");
  else if (to && from && !errors.effectiveFrom && to <= from) errors.effectiveTo = t("Hiệu lực đến phải sau Hiệu lực từ.");
  const invalidProductIds = [];
  const payload = [];
  for (const item of Array.isArray(items) ? items : []) {
    const raw = String(item?.rawPrice ?? "").trim();
    const unitPrice = Number(raw);
    if (raw === "" || Number.isNaN(unitPrice) || unitPrice < 0) invalidProductIds.push(item.productId);
    else payload.push({ productId: item.productId, unitPrice });
  }
  if (!items.length) errors.items = t("Vui lòng tích chọn ít nhất 1 sản phẩm / biến thể SKU.");
  else if (invalidProductIds.length) errors.items = t(`Đơn giá của ${invalidProductIds.length} SKU đã chọn phải là số >= 0.`);
  return { errors, items: payload, invalidProductIds };
}

/** Kiểm tra form CTKM (Phase 3c); trả về lỗi theo trường. `values` là dữ liệu đã đọc từ form. */
export function validatePromotionInput(values = {}) {
  const errors = {};
  const type = values.promotionType;
  const reward = Number(values.rewardValue || 0);
  if (!String(values.code || "").trim()) errors.code = t("Vui lòng nhập Mã CTKM.");
  if (!String(values.name || "").trim()) errors.name = t("Vui lòng nhập Tên CTKM.");
  if (type === "DiscountPercent" && (reward <= 0 || reward > 100)) errors.rewardValue = t("Tỷ lệ giảm (%) phải nằm trong khoảng từ 1 đến 100.");
  if ((type === "DiscountAmount" || type === "LoyaltyPoints") && reward <= 0) errors.rewardValue = t("Giá trị thưởng phải lớn hơn 0.");
  if (!values.startDate) errors.startDate = t("Vui lòng nhập Từ ngày.");
  if (!values.endDate) errors.endDate = t("Vui lòng nhập Đến ngày.");
  else if (values.startDate && values.endDate < values.startDate) errors.endDate = t("Đến ngày phải bằng hoặc sau Từ ngày.");
  if (type === "FreeGift" && !(values.rewardItems || []).length) errors.rewardItems = t("CTKM tặng sản phẩm cần chọn ít nhất 1 sản phẩm quà tặng với số lượng > 0.");
  if (type === "PosmGift" && !String(values.posmItem || "").trim()) errors.posmItem = t("CTKM tặng POSM cần nhập tên vật phẩm POSM.");
  const condition = String(values.conditionJson || "").trim();
  if (condition) {
    try {
      const parsed = JSON.parse(condition);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not-object");
    } catch {
      errors.conditionJson = t("Điều kiện nâng cao phải là JSON dạng đối tượng, ví dụ {}.");
    }
  }
  const badRule = (values.ruleItems || []).some((r) => Number(r.minQuantity || 0) <= 0 && Number(r.minAmount || 0) <= 0);
  if (badRule) errors.ruleItems = t("Mỗi SKU điều kiện cần ít nhất một ngưỡng số lượng hoặc giá trị lớn hơn 0.");
  return errors;
}

async function renderProductsAndPrices(content, pageId = "products") {
  if (!["products", "attributes", "uom", "prices"].includes(state.tab)) {
    state.tab = pageId === "prices" ? "prices" : pageId === "product-attributes" ? "attributes" : "products";
  }
  const breadcrumbMap = { products: "Danh mục sản phẩm", attributes: "Thuộc tính & biến thể", uom: "Đơn vị tính & quy đổi", prices: "Bảng giá theo Vùng / Miền" };
  setBreadcrumbs(breadcrumbMap[state.tab] || "Danh mục sản phẩm");
  const tabs = [
    { label: "Danh mục sản phẩm", value: "products" },
    { label: "Thuộc tính đa ngành", value: "attributes" },
    { label: "Đơn vị tính & quy đổi", value: "uom" },
    { label: "Bảng giá (sell-in / sell-out)", value: "prices" }
  ];
  // Phase 3c: nút ghi khai báo data-perm + data-write-action để permission guard gỡ khi thiếu quyền hoặc ở chế độ tập đoàn.
  // Thiết lập bảng giá: BE nhận prices:create hoặc prices:update; khai báo quyền người dùng đang có (mặc định create).
  const priceWritePerm = !hasPermission("prices", "create") && hasPermission("prices", "update") ? "update" : "create";
  const btn = state.tab === "products"
    ? (hasPermission("products", "create") ? `<button class="button button-primary" id="btn-create-prod" type="button">＋ Thêm sản phẩm</button>` : "")
    : state.tab === "attributes"
      ? `<button class="button button-primary" id="btn-create-attr" type="button" ${permAttr("products", "create")} data-write-action>＋ Thêm thuộc tính</button>`
      : state.tab === "uom"
        ? (hasPermission("products", "create") ? `<button class="button" id="btn-create-uom" type="button">＋ Thêm ĐVT</button><button class="button button-primary" id="btn-create-conv" type="button">＋ Khai báo quy đổi</button>` : "")
        : `<button class="button button-primary" id="btn-set-price" type="button" ${permAttr("prices", priceWritePerm)} data-write-action>＋ Thiết lập bảng giá</button>`;
  const sharedNote = state.companySettings?.shareCatalogInGroup ? t(" Đang bật chia sẻ danh mục dùng chung trong tập đoàn.") : "";
  content.innerHTML = `${pageHeading("Sản phẩm, biến thể & bảng giá", `${t("Quản lý sản phẩm đa ngành nghề, bộ thuộc tính biến thể SKU và bảng giá theo Vùng / Miền.")}${sharedNote}`, btn)}${renderTabs(tabs, state.tab)}<div id="prod-region">${loadingPanel()}</div>`;
  const region = $("#prod-region");

  async function openVariantsModal(parentRow, onSaved) {
    const [variantsRes, attrsRes] = await Promise.all([
      api(`/api/dms/products/${encodeURIComponent(parentRow.id)}/variants`).catch(() => []),
      api("/api/dms/product-attributes").catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    const existingVariants = normalizeArray(variantsRes);
    const attributes = normalizeArray(attrsRes);

    const attrHtml = attributes.length
      ? attributes.map((attr) => {
          const vals = normalizeArray(attr.values);
          return `<div class="variant-attr-box" data-attr-name="${escapeHtml(attr.name)}">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong>${escapeHtml(attr.name)}</strong>
              ${attr.industry ? `<span class="cell-secondary">${escapeHtml(attr.industry)}</span>` : ""}
            </div>
            <div class="variant-chip-group">
              ${vals.length ? vals.map((v) => `<label class="variant-chip"><input type="checkbox" class="var-val-cb" data-attr="${escapeHtml(attr.name)}" data-code="${escapeHtml(v.code)}" data-val="${escapeHtml(v.value)}"> <span>${escapeHtml(v.value)}</span></label>`).join("") : `<span class="cell-secondary">${escapeHtml(t("Chưa có giá trị"))}</span>`}
            </div>
          </div>`;
        }).join("")
      : `<div class="empty-state"><strong>${escapeHtml(t("Chưa có thuộc tính đa ngành"))}</strong>${escapeHtml(t("Chuyển sang tab Thuộc tính đa ngành để khai báo Màu sắc, Kích cỡ, Dung tích, Hương vị..."))}</div>`;

    const existingHtml = existingVariants.length
      ? `<div class="table-panel" style="margin-bottom:14px">
          <div id="var-action-bar" class="table-action-bar">
            <div class="action-bar-info"><span class="action-bar-hint">${escapeHtml(t("Tích chọn 1 hoặc nhiều biến thể để xóa"))}</span></div>
            <div class="action-bar-buttons"><button type="button" class="text-button button-danger" id="btn-var-del-selected" data-write-action data-perm="products:delete" disabled>${escapeHtml(t("Xóa đã chọn"))}</button></div>
          </div>
          <div class="table-wrap"><table><thead><tr><th class="col-select"><input type="checkbox" id="var-select-all" class="table-checkbox" aria-label="Chọn tất cả"></th><th>SKU</th><th>${escapeHtml(t("Tên biến thể"))}</th><th>${escapeHtml(t("Thuộc tính"))}</th><th>${escapeHtml(t("Giá niêm yết"))}</th></tr></thead><tbody>
            ${existingVariants.map((v) => `<tr data-row-id="${escapeHtml(v.id)}">
              <td class="col-select" data-label="Chọn"><input type="checkbox" class="table-checkbox var-row-cb" data-id="${escapeHtml(v.id)}" aria-label="Chọn biến thể"></td>
              <td><span class="cell-primary">${escapeHtml(v.sku)}</span></td>
              <td>${escapeHtml(v.name)}</td>
              <td>${escapeHtml(Object.entries(parseVariantAttributes(v.variantAttributesJson)).map(([k, val]) => `${k}: ${val}`).join(" · ") || "—")}</td>
              <td>${escapeHtml(formatValue(v.listPrice, "listPrice", v.currency))}</td>
            </tr>`).join("")}
          </tbody></table></div>
        </div>`
      : `<p class="cell-secondary" style="margin:0 0 12px">${escapeHtml(t("Chưa có biến thể SKU nào cho sản phẩm này."))}</p>`;

    showModal(`Biến thể sản phẩm: ${parentRow.name}`, `SKU gốc: ${parentRow.sku} · Chọn thuộc tính để sinh tự động các biến thể SKU.`, `
      <div>
        <strong style="display:block;font-size:13px;margin-bottom:8px">${escapeHtml(t("Biến thể SKU hiện có"))} (${existingVariants.length})</strong>
        ${existingHtml}
        <form id="variant-gen-form">
          <strong style="display:block;font-size:13px;margin:12px 0 8px">${escapeHtml(t("Sinh biến thể từ thuộc tính đa ngành nghề"))}</strong>
          <div style="display:grid;gap:10px">${attrHtml}</div>
          <div id="variant-preview-wrap" hidden style="margin-top:14px">
            <strong style="display:block;font-size:13px;margin-bottom:6px">${escapeHtml(t("Xem trước tổ hợp biến thể sẽ tạo"))} (<span id="var-combo-count">0</span>)</strong>
            <div id="variant-preview-list" class="variant-preview-list"></div>
          </div>
          <div class="form-error" id="modal-error"></div>
          <div class="modal-actions">
            <button class="button" type="button" data-action="close-modal">Đóng</button>
            <button class="button button-primary" type="submit" id="btn-save-variants" disabled>Lưu &amp; sinh biến thể</button>
          </div>
        </form>
      </div>`, true);

    const previewWrap = $("#variant-preview-wrap");
    const previewList = $("#variant-preview-list");
    const saveBtn = $("#btn-save-variants");
    let currentCombos = [];

    const refreshPreview = () => {
      const groupMap = new Map();
      $$(".var-val-cb:checked").forEach((cb) => {
        const attrName = cb.dataset.attr;
        if (!groupMap.has(attrName)) groupMap.set(attrName, { name: attrName, values: [] });
        groupMap.get(attrName).values.push({ code: cb.dataset.code, value: cb.dataset.val });
      });
      currentCombos = buildVariantCombinations([...groupMap.values()], parentRow);
      $("#var-combo-count").textContent = String(currentCombos.length);
      previewWrap.hidden = currentCombos.length === 0;
      saveBtn.disabled = currentCombos.length === 0;
      previewList.innerHTML = currentCombos.map((c, idx) => `<div class="variant-preview-row" data-idx="${idx}">
        <input class="vp-sku" value="${escapeHtml(c.sku)}" placeholder="SKU *" required>
        <input class="vp-name" value="${escapeHtml(c.name)}" placeholder="Tên biến thể *" required>
        <input class="vp-price" type="number" step="any" min="0" value="${escapeHtml(c.listPrice)}" placeholder="Giá *">
        <input class="vp-barcode" value="${escapeHtml(c.barcode)}" placeholder="Mã vạch">
      </div>`).join("");
    };

    $$(".var-val-cb").forEach((cb) => cb.addEventListener("change", refreshPreview));

    const syncVariantSelection = () => {
      const cbs = $$(".var-row-cb");
      const checkedIds = cbs.filter((cb) => cb.checked).map((cb) => cb.dataset.id);
      const selectAllEl = $("#var-select-all");
      if (selectAllEl) {
        selectAllEl.checked = cbs.length > 0 && checkedIds.length === cbs.length;
        selectAllEl.indeterminate = checkedIds.length > 0 && checkedIds.length < cbs.length;
      }
      const delBtn = $("#btn-var-del-selected");
      const bar = $("#var-action-bar");
      if (bar) bar.classList?.toggle("has-selection", checkedIds.length > 0);
      if (delBtn) {
        delBtn.disabled = checkedIds.length === 0;
        delBtn.textContent = checkedIds.length > 0 ? t(`Xóa đã chọn (${checkedIds.length})`) : t("Xóa đã chọn");
      }
    };
    $("#var-select-all")?.addEventListener("change", (ev) => {
      $$(".var-row-cb").forEach((cb) => { cb.checked = ev.target.checked; });
      syncVariantSelection();
    });
    $$(".var-row-cb").forEach((cb) => cb.addEventListener("change", syncVariantSelection));
    $("#btn-var-del-selected")?.addEventListener("click", async () => {
      const ids = $$(".var-row-cb").filter((cb) => cb.checked).map((cb) => cb.dataset.id);
      if (!ids.length) return;
      if (!confirm(t(`Xóa ${ids.length} biến thể đã chọn?`))) return;
      let ok = 0;
      for (const id of ids) {
        try {
          await api(`/api/dms/products/${encodeURIComponent(id)}`, { method: "DELETE" });
          ok += 1;
        } catch (e) { $("#modal-error").textContent = e.message; }
      }
      if (ok > 0) {
        toast(t(`Đã xóa ${ok} biến thể.`), "success");
        await openVariantsModal(parentRow, onSaved);
        if (onSaved) onSaved();
      }
    });

    $("#variant-gen-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rows = $$(".variant-preview-row", previewList).map((rowEl, idx) => ({
        sku: $(".vp-sku", rowEl).value.trim(),
        name: $(".vp-name", rowEl).value.trim(),
        listPrice: Number($(".vp-price", rowEl).value || 0),
        barcode: $(".vp-barcode", rowEl).value.trim() || null,
        attributes: currentCombos[idx]?.attributes || {}
      }));
      try {
        const res = await api(`/api/dms/products/${encodeURIComponent(parentRow.id)}/variants/generate`, {
          method: "POST",
          body: { variants: rows, skipExisting: true }
        });
        toast(t(`Đã tạo ${res.createdCount ?? rows.length} biến thể SKU.`), "success");
        closeModal();
        if (onSaved) onSaved();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  if (state.tab === "products") {
    // Phase 3a: trang, tìm kiếm, sắp xếp, bộ lọc và dữ liệu thuộc state riêng của màn hình Sản phẩm.
    const view = getViewState("products", { filters: { kind: "all", customFields: {} } });
    // Schema trường theo ngành (Phase 2). Bảng vẫn hiển thị trường chuẩn khi chưa tải được schema; form thì không mở.
    let productSchema = null;
    const load = async () => {
      const loadTicket = beginViewLoad(content, "load");
      try {
        // Phase 3c: bộ lọc Phân loại gửi lên server (`kind`), tổng số và phân trang khớp với bộ lọc.
        const kind = view.filters.kind && view.filters.kind !== "all" ? view.filters.kind : "";
        const params = buildListQuery(view, { kind });
        const [res, schema] = await Promise.all([
          api(withDeletedQuery(`/api/dms/products?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }),
          loadMasterDataSchema("product", { signal: loadTicket.signal }).catch(() => null)
        ]);
        if (!loadTicket.isCurrent()) return;
        productSchema = schema;
        if (res && Array.isArray(res.items)) {
          view.rows = res.items;
          view.total = res.total ?? res.items.length;
        } else {
          view.rows = normalizeArray(res);
          view.total = view.rows.length;
        }
        const draw = () => {
          const kind = view.filters.kind || "all";
          const kindFilterHtml = `<select id="prod-kind" class="filter-control">
            <option value="all" ${kind === "all" ? "selected" : ""}>${escapeHtml(t("Tất cả phân loại"))}</option>
            <option value="simple" ${kind === "simple" ? "selected" : ""}>${escapeHtml(t("Sản phẩm đơn"))}</option>
            <option value="template" ${kind === "template" ? "selected" : ""}>${escapeHtml(t("Sản phẩm gốc (có biến thể)"))}</option>
            <option value="variant" ${kind === "variant" ? "selected" : ""}>${escapeHtml(t("Biến thể SKU"))}</option>
            <option value="combo" ${kind === "combo" ? "selected" : ""}>${escapeHtml(t("Sản phẩm combo"))}</option>
          </select>`;

          renderDataTable(region, {
            rows: view.rows,
            viewState: view,
            search: view.search,
            paginated: true,
            pageNumber: view.pageNumber,
            pageSize: view.pageSize,
            total: view.total,
            onPageChange: (p) => { view.pageNumber = p; load(); },
            onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
            onServerSearch: (v) => { view.search = v; view.pageNumber = 1; load(); },
            onSortChange: () => { view.pageNumber = 1; load(); },
            toolbarHtml: `${kindFilterHtml}${customFieldFilterBarHtml(productSchema, view.filters.customFields)}`,
            emptyText: (view.filters.customFields && Object.keys(view.filters.customFields).length) || kind !== "all"
              ? "Không có sản phẩm khớp bộ lọc. Bạn có thể xóa bộ lọc để xem toàn bộ danh mục."
              : undefined,
            columns: [
              ["imageUrl", "Ảnh", (r) => isSafeLogoUrl(r.imageUrl) ? `<img src="${escapeHtml(r.imageUrl)}" alt="${escapeHtml(r.name)}" class="company-logo-sm" style="border-radius:4px;object-fit:cover">` : `<span class="company-logo-sm company-logo-initials">${escapeHtml((r.name || r.sku || "?").slice(0, 2).toUpperCase())}</span>`],
              ["sku", "SKU"], ["name", "Tên sản phẩm"],
              ["variantAttributesJson", "Phân loại / biến thể", (r) => formatVariantSummary(r)],
              ...(isStandardFieldVisible(productSchema, "category") ? [["category", "Ngành hàng"]] : []),
              ["unit", "ĐVT"],
              ...(isStandardFieldVisible(productSchema, "barcode") ? [["barcode", "Mã vạch"]] : []),
              ["currency", "Tiền tệ"], ["listPrice", "Giá niêm yết"],
              ["isAvailableForSellIn", "Sell-in"], ["isAvailableForSellOut", "Sell-out"],
              ...customFieldColumns(productSchema)
            ],
            actions: (r) => [
              { id: "detail", label: "Chi tiết" },
              ...(!r.parentProductId && !r.isCombo ? [{ id: "variants", label: "Biến thể" }] : []),
              ...(r.isCombo ? [{ id: "combo-items", label: "Định mức combo" }] : []),
              { id: "edit", label: "Sửa" },
              { id: "delete", label: "Xóa", danger: true }
            ],
            bulkDeleteUrl: "/api/dms/products",
            ...trashFilterOptions("products", load, "", view)
          });
          $("#prod-kind")?.addEventListener("change", (e) => { view.filters.kind = e.target.value; view.pageNumber = 1; load(); });
          bindCustomFieldFilterBar(region, (customFields) => {
            view.filters = { ...view.filters, customFields };
            view.pageNumber = 1;
            load();
          });
        };
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, load);
      }
    };

    async function openComboItemsModal(comboRow, onSaved) {
      const [comboDetail, physicalProds] = await Promise.all([
        api(`/api/dms/products/${encodeURIComponent(comboRow.id)}/combo-items`).catch(() => ({ items: comboRow.comboItems || [] })),
        api("/api/dms/products?onlyTemplates=false&onlyCombos=false").catch(() => [])
      ]);
      if (!isViewActive(content)) return;
      const leafSkus = normalizeArray(physicalProds).filter((p) => !p.isVariantTemplate && !p.isCombo && String(p.id) !== String(comboRow.id));
      const seedItems = normalizeArray(comboDetail?.items || comboRow.comboItems);
      showModal(`Định mức thành phần combo: ${comboRow.name}`, "Mô hình Phantom BOM: chưa bán chưa trừ kho; khi giao combo sẽ trừ đồng bộ từng SKU thành phần.", `<form id="combo-items-form">
        <div class="form-section-head"><strong>${escapeHtml(t("Danh sách SKU thành phần"))}</strong><button type="button" class="button button-small" id="btn-add-citem">＋ ${escapeHtml(t("Thêm thành phần"))}</button></div>
        <div id="combo-items-box" class="line-items-box"></div>
        <div class="form-error" id="modal-error"></div>
        <div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu định mức</button></div>
      </form>`, true);
      const box = $("#combo-items-box");
      const addRow = (item = {}) => {
        const d = document.createElement("div");
        d.className = "line-item-row cols-combo";
        d.innerHTML = `<select class="ci-prod" required>${selectOptionsHtml(leafSkus, item.componentProductId || "", "Chọn SKU thành phần", "id", (p) => `${p.name} (${p.sku})`)}</select>
          <input class="ci-qty" type="number" step="any" min="0.01" value="${escapeHtml(item.quantity ?? 1)}" required placeholder="Định mức">
          <button type="button" class="button button-small button-danger ci-del">×</button>`;
        d.querySelector(".ci-del").addEventListener("click", () => {
          if (box.children.length <= 1) return toast("Cần giữ ít nhất một thành phần.", "warning");
          d.remove();
        });
        box.appendChild(d);
      };
      (seedItems.length ? seedItems : [{}]).forEach(addRow);
      $("#btn-add-citem").addEventListener("click", () => addRow({ quantity: 1 }));
      $("#combo-items-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const items = [...box.children].map((r) => ({
          componentProductId: r.querySelector(".ci-prod").value,
          quantity: Number(r.querySelector(".ci-qty").value)
        }));
        try {
          await api(`/api/dms/products/${encodeURIComponent(comboRow.id)}/combo-items`, { method: "PUT", body: { items } });
          closeModal();
          toast("Đã lưu định mức thành phần combo.", "success");
          if (onSaved) onSaved();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }

    async function openProductForm(row = null) {
      // Fail-closed: chưa tải được schema trường theo ngành thì không mở form.
      let schema;
      try {
        schema = await loadMasterDataSchema("product");
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || "Không tải được cấu hình trường dữ liệu.", "error");
      }
      if (!isViewActive(content)) return;
      const isEdit = Boolean(row);
      const requireLotExpiry = hasSchemaCapability(schema, "product.requireLotExpiry");
      const customFieldsHtml = customFieldInputsHtml(schema, row?.customFields);
      const isChildVariant = Boolean(row?.parentProductId);
      const isComboInitial = Boolean(row?.isCombo);
      const leafSkus = (view.rows || []).filter((p) => !p.isVariantTemplate && !p.isCombo && String(p.id) !== String(row?.id || ""));
      const attrsSummary = Object.entries(parseVariantAttributes(row?.variantAttributesJson)).map(([k, v]) => `${k}: ${v}`).join(" · ");
      showModal(isEdit ? "Cập nhật sản phẩm" : "Thêm sản phẩm", isEdit ? "Cập nhật thông tin và ảnh SKU trong danh mục công ty." : "Tạo sản phẩm đơn, sản phẩm gốc có biến thể hoặc sản phẩm combo.", `<form id="prod-form"><div class="form-grid">
        <div class="field full" id="prod-img-picker">
          <span class="field-label-text">Ảnh / biểu tượng sản phẩm</span>
          ${renderLogoPickerHtml(row?.imageUrl || "", "imageUrl")}
        </div>
        <label class="field">SKU *<input name="sku" value="${escapeHtml(row?.sku || "")}" ${isEdit ? "readonly" : "required"}></label>
        <label class="field">Tên sản phẩm *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
        ${isStandardFieldVisible(schema, "barcode") ? `<label class="field">Mã vạch<input name="barcode" value="${escapeHtml(row?.barcode || "")}" placeholder="EAN-13 / QR..."></label>` : ""}
        ${isStandardFieldVisible(schema, "category") ? `<label class="field">Ngành hàng<select name="category">${staticOptionsHtml(PRODUCT_CATEGORY_OPTIONS, row?.category || "", "Chọn ngành hàng")}</select></label>` : ""}
        <label class="field">Đơn vị tính *<select name="unit" required>${staticOptionsHtml(PRODUCT_UNIT_OPTIONS, row?.unit || "Hộp")}</select></label>
        <label class="field">Tiền tệ *<select name="currency" required>${currencyOptionsHtml(row?.currency || "")}</select></label>
        <label class="field">Giá niêm yết *<input name="listPrice" type="number" step="any" min="0" value="${escapeHtml(row?.listPrice ?? 0)}" required></label>
        ${isChildVariant ? `<label class="field">Thuộc tính biến thể<input value="${escapeHtml(attrsSummary || "—")}" readonly></label>` : ""}
        <div class="field full"><div class="switch-grid">
          <label class="switch-card"><input type="checkbox" name="isAvailableForSellIn" id="pf-sellin" ${row?.isAvailableForSellIn !== false && !isComboInitial ? "checked" : ""} ${isComboInitial ? "disabled" : ""}><div><strong>Bán sell-in</strong><small>Combo không nhập kho trực tiếp</small></div></label>
          <label class="switch-card"><input type="checkbox" name="isAvailableForSellOut" ${row?.isAvailableForSellOut !== false ? "checked" : ""}><div><strong>Bán sell-out</strong></div></label>
          <label class="switch-card"><input type="checkbox" name="trackLotAndExpiry" id="pf-lot" ${(row?.trackLotAndExpiry || requireLotExpiry) && !isComboInitial ? "checked" : ""} ${isComboInitial || requireLotExpiry ? "disabled" : ""}><div><strong>Theo dõi lot / hạn sử dụng</strong>${requireLotExpiry ? `<small>${`${escapeHtml(t("Bắt buộc theo ngành"))} ${escapeHtml(schema?.industryProfile?.name || "")}`.trim()}</small>` : ""}</div></label>
          ${!isChildVariant ? `<label class="switch-card"><input type="checkbox" name="isVariantTemplate" id="pf-template" ${row?.isVariantTemplate ? "checked" : ""} ${isComboInitial ? "disabled" : ""}><div><strong>Sản phẩm có biến thể</strong><small>Cho phép sinh nhiều SKU con theo thuộc tính</small></div></label>
          <label class="switch-card"><input type="checkbox" name="isCombo" id="pf-combo" ${isComboInitial ? "checked" : ""} ${row?.isVariantTemplate ? "disabled" : ""}><div><strong>Sản phẩm combo (Phantom BOM)</strong><small>Chưa bán chưa trừ kho; trừ thành phần khi giao</small></div></label>` : ""}
        </div></div>
      </div>
      ${customFieldsHtml ? `<div class="form-section-head"><strong>${escapeHtml(t("Thông tin theo ngành"))}</strong></div><div class="form-grid">${customFieldsHtml}</div>` : ""}
      ${!isChildVariant ? `<div id="pf-combo-wrap" ${isComboInitial ? "" : "hidden"}>
        <div class="form-section-head"><strong>${escapeHtml(t("Định mức thành phần combo"))}</strong><button type="button" class="button button-small" id="btn-pf-add-comp">＋ ${escapeHtml(t("Thêm thành phần"))}</button></div>
        <div id="pf-combo-box" class="line-items-box"></div>
      </div>` : ""}
      <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

      const comboChk = $("#pf-combo");
      bindLogoPicker($("#prod-img-picker"));
      const tplChk = $("#pf-template");
      const sellInChk = $("#pf-sellin");
      const lotChk = $("#pf-lot");
      const comboWrap = $("#pf-combo-wrap");
      const comboBox = $("#pf-combo-box");
      const addComboRow = (item = {}) => {
        if (!comboBox) return;
        const d = document.createElement("div");
        d.className = "line-item-row cols-combo";
        d.innerHTML = `<select class="ci-prod"><option value="">${escapeHtml(t("Chọn SKU thành phần"))}</option>${leafSkus.map((p) => `<option value="${escapeHtml(p.id)}" ${String(item.componentProductId || "") === String(p.id) ? "selected" : ""}>${escapeHtml(p.name)} (${escapeHtml(p.sku)})</option>`).join("")}</select>
          <input class="ci-qty" type="number" step="any" min="0.01" value="${escapeHtml(item.quantity ?? 1)}" placeholder="Định mức">
          <button type="button" class="button button-small button-danger ci-del">×</button>`;
        d.querySelector(".ci-del").addEventListener("click", () => {
          if (comboBox.children.length <= 1) return toast("Cần giữ ít nhất một thành phần.", "warning");
          d.remove();
        });
        comboBox.appendChild(d);
      };
      if (comboBox) {
        const seedCombo = normalizeArray(row?.comboItems);
        (seedCombo.length ? seedCombo : [{}]).forEach(addComboRow);
        $("#btn-pf-add-comp")?.addEventListener("click", () => addComboRow({ quantity: 1 }));
      }
      const syncProductTypeFlags = () => {
        const isCombo = Boolean(comboChk?.checked);
        const isTpl = Boolean(tplChk?.checked);
        if (comboWrap) comboWrap.hidden = !isCombo;
        if (tplChk) tplChk.disabled = isCombo;
        if (comboChk) comboChk.disabled = isTpl;
        if (sellInChk) {
          sellInChk.disabled = isCombo;
          if (isCombo) sellInChk.checked = false;
        }
        if (lotChk) {
          lotChk.disabled = isCombo || requireLotExpiry;
          if (isCombo) lotChk.checked = false;
          else if (requireLotExpiry) lotChk.checked = true;
        }
      };
      comboChk?.addEventListener("change", syncProductTypeFlags);
      tplChk?.addEventListener("change", syncProductTypeFlags);

      $("#prod-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        clearFieldErrors(f);
        $("#modal-error").textContent = "";
        const customFieldInput = readCustomFieldValues(f, schema);
        if (showFieldErrors(f, customFieldInput.errors)) {
          showErrorSummary(f, customFieldInput.errors);
          return;
        }
        const isCombo = !isChildVariant && Boolean(f.isCombo?.checked);
        const comboItems = isCombo && comboBox
          ? [...comboBox.children]
              .map((r) => ({ componentProductId: r.querySelector(".ci-prod").value, quantity: Number(r.querySelector(".ci-qty").value || 0) }))
              .filter((c) => c.componentProductId && c.quantity > 0)
          : [];
        if (isCombo && !comboItems.length) {
          $("#modal-error").textContent = t("Vui lòng chọn ít nhất 1 SKU thành phần với định mức > 0 cho sản phẩm combo.");
          return;
        }
        const body = {
          sku: row?.sku || f.sku.value,
          name: f.name.value,
          barcode: f.barcode ? (f.barcode.value || null) : (row?.barcode ?? null),
          category: f.category ? (f.category.value || null) : (row?.category ?? null),
          unit: f.unit.value || "unit",
          currency: f.currency.value || getDefaultCurrencyCode(),
          listPrice: Number(f.listPrice.value || 0),
          imageUrl: f.imageUrl?.value || "",
          isVariantTemplate: isChildVariant || isCombo ? false : Boolean(f.isVariantTemplate?.checked),
          isCombo,
          comboItems,
          variantAttributesJson: row?.variantAttributesJson || "{}",
          isAvailableForSellIn: isCombo ? false : f.isAvailableForSellIn.checked,
          isAvailableForSellOut: f.isAvailableForSellOut.checked,
          trackLotAndExpiry: isCombo ? false : (f.trackLotAndExpiry.checked || requireLotExpiry),
          isActive: row?.isActive !== false,
          customFields: customFieldInput.values
        };
        try {
          const saved = await api(isEdit ? `/api/dms/products/${encodeURIComponent(row.id)}` : "/api/dms/products", { method: isEdit ? "PUT" : "POST", body });
          closeModal();
          toast(isEdit ? "Đã cập nhật sản phẩm." : "Đã thêm sản phẩm.", "success");
          await load();
          if (!isEdit && body.isVariantTemplate && saved?.id) {
            await openVariantsModal(saved, load);
          }
        }
        catch (e) {
          // Lỗi theo trường gắn tại field và liệt kê trong khối tóm tắt; dữ liệu đã nhập được giữ nguyên.
          if (applyApiFieldErrors(f, e)) showErrorSummary(f, e.data.errors);
          else showErrorSummary(f, {}, e.message);
        }
      });
    }
    $("#btn-create-prod")?.addEventListener("click", () => openProductForm());
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = view.rows.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết sản phẩm", "DmsProduct", customFieldDetailHtml(productSchema, row.customFields), { onEdit: () => openProductForm(row), permResource: "products" });
      if (btnEl.dataset.rowAction === "variants" && row) return openVariantsModal(row, load);
      if (btnEl.dataset.rowAction === "combo-items" && row) return openComboItemsModal(row, load);
      if (btnEl.dataset.rowAction === "edit" && row) return openProductForm(row);
      if (btnEl.dataset.rowAction === "delete") {
        if (!confirm(t("Xóa sản phẩm này?"))) return;
        try { await api(`/api/dms/products/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa sản phẩm.", "success"); load(); }
        catch (e) { toast(e.message, "error"); }
      }
    });
    await load();
  } else if (state.tab === "attributes") {
    // Phase 3c: thuộc tính sản phẩm dùng state riêng; API trả toàn bộ danh sách nên tìm kiếm chạy trên trình duyệt.
    const attrView = getViewState("product-attributes");
    const loadAttrs = async () => {
      const loadTicket = beginViewLoad(content, "loadAttrs");
      try {
        const rows = normalizeArray(await api(withDeletedQuery("/api/dms/product-attributes", Boolean(attrView.filters.showDeleted)), { signal: loadTicket.signal }));
        if (!loadTicket.isCurrent()) return;
        attrView.rows = rows;
        attrView.total = rows.length;
        const draw = () => renderDataTable(region, {
          rows: attrView.rows, search: attrView.search, permResource: "products", viewState: attrView,
          onSearch: (v, cb) => { attrView.search = v; draw(); cb(); },
          columns: [
            ["code", "Mã"], ["name", "Tên thuộc tính"], ["industry", "Ngành nghề"],
            ["values", "Các giá trị", (r) => {
              const vals = normalizeArray(r.values);
              return vals.length ? escapeHtml(vals.map((v) => `${v.value} (${v.code})`).join(", ")) : "—";
            }],
            ["displayOrder", "Thứ tự"]
          ],
          actions: [{ id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
          bulkDeleteUrl: "/api/dms/product-attributes",
          ...trashFilterOptions("product-attributes", loadAttrs, "products", attrView)
        });
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadAttrs);
      }
    };

    async function openAttributeForm(row = null) {
      // Danh sách ngành lấy từ industry profile của BE thay cho danh sách hard-code (Phase 2).
      let industryOptions;
      try {
        const profiles = await loadIndustryProfiles();
        industryOptions = ["Đa ngành", ...profiles.map((p) => p.name).filter(Boolean)];
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || "Không tải được danh sách ngành nghề.", "error");
      }
      if (!isViewActive(content)) return;
      // Giữ giá trị ngành cũ đã lưu (chuỗi tự do trước Phase 2) để không mất dữ liệu khi sửa.
      if (row?.industry && !industryOptions.includes(row.industry)) industryOptions.push(row.industry);
      const isEdit = Boolean(row);
      const seedVals = normalizeArray(row?.values);
      const initialVals = seedVals.length ? seedVals : [{ code: "", value: "", displayOrder: 1 }];
      showModal(isEdit ? "Cập nhật thuộc tính sản phẩm" : "Thêm thuộc tính đa ngành", "Khai báo thuộc tính (Màu sắc, Kích cỡ, Dung tích, Hương vị...) để sinh biến thể SKU.", `<form id="attr-form" novalidate><div class="form-grid">
        <label class="field">Mã thuộc tính *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"} placeholder="VD: COLOR, SIZE, VOLUME"><small class="field-error-text" data-field-error="code" hidden></small></label>
        <label class="field">Tên thuộc tính *<input name="name" value="${escapeHtml(row?.name || "")}" required placeholder="VD: Màu sắc, Kích cỡ, Dung tích"><small class="field-error-text" data-field-error="name" hidden></small></label>
        <label class="field">Ngành nghề<select name="industry">${staticOptionsHtml(industryOptions, row?.industry || "Đa ngành")}</select></label>
        <label class="field">Thứ tự hiển thị<input name="displayOrder" type="number" min="1" value="${escapeHtml(row?.displayOrder ?? 1)}"></label>
      </div>
      <div style="margin:12px 0 6px;display:flex;justify-content:space-between;align-items:center"><strong style="font-size:13px">${escapeHtml(t("Danh sách giá trị"))}</strong><button type="button" class="button button-small" id="btn-add-aval">＋ Thêm giá trị</button></div>
      <div class="field full field-no-tooltip"><span hidden>${escapeHtml(t("Danh sách giá trị"))}</span><div id="attr-values-box" class="line-items-box"></div><small class="field-error-text" data-field-error="values" hidden></small></div>
      <div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu thuộc tính</button></div></form>`, true);

      const box = $("#attr-values-box");
      const addValueRow = (val = {}) => {
        const div = document.createElement("div");
        div.className = "attr-value-row";
        div.dataset.id = val.id || "";
        div.innerHTML = `<input class="av-val" value="${escapeHtml(val.value || "")}" placeholder="${escapeHtml(t("Giá trị hiển thị * (VD: Đỏ, 500ml, XL)"))}" required>
          <input class="av-code" value="${escapeHtml(val.code || "")}" placeholder="${escapeHtml(t("Mã SKU (tự sinh nếu trống)"))}">
          <input class="av-order" type="number" min="1" value="${escapeHtml(val.displayOrder ?? (box.children.length + 1))}">
          <button type="button" class="button button-small button-danger av-del">×</button>`;
        div.querySelector(".av-del").addEventListener("click", () => {
          if (box.children.length <= 1) return toast("Cần giữ ít nhất một giá trị thuộc tính.", "warning");
          div.remove();
        });
        box.appendChild(div);
      };
      initialVals.forEach(addValueRow);
      $("#btn-add-aval")?.addEventListener("click", () => addValueRow({}));

      $("#attr-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        const values = $$(".attr-value-row", box).map((r, idx) => ({
          id: r.dataset.id || null,
          value: $(".av-val", r).value.trim(),
          code: $(".av-code", r).value.trim() || null,
          displayOrder: Number($(".av-order", r).value || (idx + 1)),
          isActive: true
        }));
        // Phase 3c: lỗi tại field và khối tóm tắt; dữ liệu đã nhập giữ nguyên.
        clearFieldErrors(f);
        const errors = validateAttributeInput({ code: row?.code || f.code.value, name: f.name.value, values });
        if (Object.keys(errors).length) {
          showFieldErrors(f, errors);
          showErrorSummary(f, errors);
          return;
        }
        const body = {
          code: row?.code || f.code.value,
          name: f.name.value,
          industry: f.industry.value || null,
          displayOrder: Number(f.displayOrder.value || 1),
          isActive: true,
          values
        };
        try {
          await api(isEdit ? `/api/dms/product-attributes/${encodeURIComponent(row.id)}` : "/api/dms/product-attributes", {
            method: isEdit ? "PUT" : "POST",
            body
          });
          closeModal();
          toast(isEdit ? "Đã cập nhật thuộc tính." : "Đã thêm thuộc tính.", "success");
          loadAttrs();
        } catch (e) { showFormApiError(f, e); }
      });
    }

    $("#btn-create-attr")?.addEventListener("click", () => openAttributeForm());
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = attrView.rows.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "edit" && row) return openAttributeForm(row);
      if (btnEl.dataset.rowAction === "delete") {
        if (!confirm(t("Xóa thuộc tính này?"))) return;
        try { await api(`/api/dms/product-attributes/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa thuộc tính.", "success"); loadAttrs(); }
        catch (e) { toast(e.message, "error"); }
      }
    });
    await loadAttrs();
  } else if (state.tab === "uom") {
    let uomList = [];
    let convList = [];
    let prodList = [];

    const openUomModal = (row = null) => {
      const isEdit = Boolean(row);
      showModal(isEdit ? "Cập nhật đơn vị tính" : "Thêm đơn vị tính", "", `<form id="uom-form"><div class="form-grid">
        <label class="field">Mã ĐVT *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"} placeholder="VD: THUNG"></label>
        <label class="field">Tên ĐVT *<input name="name" value="${escapeHtml(row?.name || "")}" required placeholder="VD: Thùng"></label>
        <label class="field full">Mô tả<input name="description" value="${escapeHtml(row?.description || "")}"></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#uom-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api(isEdit ? `/api/dms/uoms/${encodeURIComponent(row.id)}` : "/api/dms/uoms", {
            method: isEdit ? "PUT" : "POST",
            body: { code: fd.get("code"), name: fd.get("name"), description: fd.get("description") || null }
          });
          closeModal(); toast("Đã lưu đơn vị tính.", "success"); loadUomAndConversions();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    };

    const drawConversions = () => {
      renderDataTable($("#uom-conv-table"), {
        rows: convList,
        search: state.search,
        onSearch: (v, cb) => { state.search = v; drawConversions(); cb(); },
        columns: [
          ["productSku", "SKU"],
          ["productName", "Sản phẩm"],
          ["fromUnit", "ĐVT xuất / quy đổi"],
          ["conversionFactor", "Tỷ lệ quy đổi", (r) => `1 ${escapeHtml(r.fromUnit)} = <strong>${escapeHtml(String(r.conversionFactor))}</strong> ${escapeHtml(r.baseUnit || r.toUnit)}`],
          ["baseUnit", "ĐVT gốc (lưu kho)"]
        ],
        actions: [{ id: "del-conv", label: "Xóa" }],
        bulkDeleteUrl: "/api/dms/product-unit-conversions",
        ...trashFilterOptions("unit-conversions", loadUomAndConversions)
      });
    };

    const loadUomAndConversions = async () => {
      const loadTicket = beginViewLoad(content, "loadUomAndConversions");
      const [uoms, convs, prods] = await Promise.all([
        api(withDeletedQuery("/api/dms/uoms"), { signal: loadTicket.signal }).catch(() => []),
        api(withDeletedQuery("/api/dms/product-unit-conversions"), { signal: loadTicket.signal }).catch(() => []),
        api("/api/dms/products", { signal: loadTicket.signal }).catch(() => [])
      ]);
      if (!loadTicket.isCurrent()) return;
      uomList = normalizeArray(uoms);
      convList = normalizeArray(convs);
      prodList = normalizeArray(prods).filter((p) => !p.isVariantTemplate);
      state.pageData = convList;

      region.innerHTML = `<div class="panel"><div class="panel-header"><div><h2>${escapeHtml(t("Danh mục đơn vị tính (ĐVT)"))}</h2></div></div><div id="uom-list-table"></div></div>
        <div class="panel" style="margin-top:16px"><div class="panel-header"><div><h2>${escapeHtml(t("Bảng quy đổi ĐVT khi xuất kho"))}</h2><div class="panel-subtitle">${escapeHtml(t("Ví dụ: 1 Thùng = 24 Hộp (ĐVT gốc của sản phẩm)."))}</div></div></div><div id="uom-conv-table"></div></div>`;

      renderDataTable($("#uom-list-table"), {
        rows: uomList,
        disableSearch: true,
        columns: [["code", "Mã ĐVT"], ["name", "Tên ĐVT"], ["description", "Mô tả"]],
        actions: [{ id: "edit-uom", label: "Sửa" }, { id: "del-uom", label: "Xóa" }],
        bulkDeleteUrl: "/api/dms/uoms",
        ...trashFilterOptions("uoms", loadUomAndConversions)
      });
      drawConversions();

      $("#uom-list-table")?.addEventListener("click", async (ev) => {
        const btnEl = ev.target.closest("[data-row-action]");
        if (!btnEl) return;
        const row = uomList.find((x) => String(x.id) === String(btnEl.dataset.id));
        if (btnEl.dataset.rowAction === "edit-uom" && row) return openUomModal(row);
        if (btnEl.dataset.rowAction === "del-uom" && confirm(t("Xóa đơn vị tính này?"))) {
          try { await api(`/api/dms/uoms/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa ĐVT.", "success"); loadUomAndConversions(); }
          catch (e) { toast(e.message, "error"); }
        }
      });

      $("#uom-conv-table")?.addEventListener("click", async (ev) => {
        const btnEl = ev.target.closest("[data-row-action]");
        if (!btnEl) return;
        if (btnEl.dataset.rowAction === "del-conv" && confirm(t("Xóa quy đổi ĐVT này?"))) {
          try { await api(`/api/dms/product-unit-conversions/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa quy đổi ĐVT.", "success"); loadUomAndConversions(); }
          catch (e) { toast(e.message, "error"); }
        }
      });
    };

    $("#btn-create-uom")?.addEventListener("click", () => openUomModal());
    $("#btn-create-conv")?.addEventListener("click", () => {
      showModal("Khai báo quy đổi ĐVT", "1 đơn vị xuất = hệ số × đơn vị lưu kho gốc của sản phẩm.", `<form id="conv-form"><div class="form-grid">
        <label class="field full">Sản phẩm *<select name="productId" id="cf-prod" required>${selectOptionsHtml(prodList, "", "Chọn sản phẩm", "id", (p) => `${p.sku} · ${p.name} (Gốc: ${p.unit})`)}</select></label>
        <label class="field">Đơn vị xuất / quy đổi *<select name="fromUnit" required>${selectOptionsHtml(uomList, "", "Chọn ĐVT", "name", (u) => `${u.name} (${u.code})`)}</select></label>
        <label class="field">Hệ số quy đổi (ra ĐVT gốc) *<input name="conversionFactor" type="number" step="any" min="0.0001" value="1" required></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu quy đổi</button></div></form>`);
      $("#conv-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const prod = prodList.find((p) => String(p.id) === String(fd.get("productId")));
        try {
          await api("/api/dms/product-unit-conversions", {
            method: "POST",
            body: {
              productId: fd.get("productId"),
              fromUnit: fd.get("fromUnit"),
              toUnit: prod?.unit || null,
              conversionFactor: Number(fd.get("conversionFactor")),
              isDefaultExportUnit: true
            }
          });
          closeModal(); toast("Đã lưu quy đổi ĐVT.", "success"); loadUomAndConversions();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    await loadUomAndConversions();
  } else {
    // Phase 3a: bộ lọc bảng giá thuộc state riêng của màn hình, không dùng chung với màn Đơn hàng và không mang sang công ty khác.
    // Phase 3c: danh sách, phân trang, tìm kiếm và sắp xếp cũng thuộc state riêng và chạy phía server.
    const priceView = getViewState("prices", { filters: { orderType: "SellOut", regionId: "", areaId: "", previewDistributorId: "" } });
    const [dists, territories] = await Promise.all([
      api("/api/dms/distributors").then(normalizeArray).catch(() => []),
      api("/api/dms/territories").then(normalizeArray).catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    const regions = territories.filter((x) => String(x.level || "").toLowerCase() === "vùng");
    const areas = territories.filter((x) => String(x.level || "").toLowerCase() === "miền");
    const getFilteredAreas = (regId) => (regId ? areas.filter((a) => String(a.parentId || "") === String(regId)) : areas);
    const scopeQuery = () => {
      const f = priceView.filters;
      if (f.previewDistributorId) return { orderType: f.orderType || "SellOut", distributorId: f.previewDistributorId };
      return { orderType: f.orderType || "SellOut", regionId: f.regionId, areaId: f.areaId };
    };
    const drawPrices = () => {
      const visibleAreas = getFilteredAreas(priceView.filters.regionId);
      const isPreviewingDist = Boolean(priceView.filters.previewDistributorId);
      renderDataTable(region, {
        rows: priceView.rows, search: priceView.search, permResource: "prices", viewState: priceView,
        paginated: true, pageNumber: priceView.pageNumber, pageSize: priceView.pageSize, total: priceView.total,
        onPageChange: (p) => { priceView.pageNumber = p; loadPrices(); },
        onPageSizeChange: (n) => { priceView.pageSize = normalizePageSize(n); priceView.pageNumber = 1; loadPrices(); },
        onServerSearch: (v) => { priceView.search = v; priceView.pageNumber = 1; loadPrices(); },
        onSortChange: () => { priceView.pageNumber = 1; loadPrices(); },
        emptyText: priceView.search || priceView.filters.regionId || priceView.filters.areaId || isPreviewingDist
          ? "Không có giá khớp bộ lọc. Bạn có thể đổi Vùng/Miền, NPP hoặc xóa từ khóa tìm kiếm."
          : "Chưa có bảng giá cho loại đơn này.",
        toolbarHtml: `<select id="pr-type" class="filter-control"><option value="SellOut" ${priceView.filters.orderType === "SellOut" ? "selected" : ""}>Đơn bán (sell-out)</option><option value="SellIn" ${priceView.filters.orderType === "SellIn" ? "selected" : ""}>Đơn nhập (sell-in)</option></select>
          <select id="pr-region" class="filter-control" ${isPreviewingDist ? "disabled" : ""}><option value="">Tất cả Vùng</option>${selectOptionsHtml(regions, priceView.filters.regionId || "", null)}</select>
          <select id="pr-area" class="filter-control" ${isPreviewingDist ? "disabled" : ""}><option value="">Tất cả Miền</option>${selectOptionsHtml(visibleAreas, priceView.filters.areaId || "", null)}</select>
          <select id="pr-dist" class="filter-control" title="Xem nhanh đơn giá hiệu lực thực tế theo NPP"><option value="">-- Theo cấu hình Vùng / Miền --</option>${selectOptionsHtml(dists, priceView.filters.previewDistributorId || "", null)}</select>
          ${dataTransferButtonsHtml("prices")}`,
        columns: [
          ["sku", "SKU"],
          ["name", "Sản phẩm"],
          ["unit", "ĐVT"],
          ["orderType", "Loại đơn", (r) => escapeHtml(t(r.orderType === "SellIn" ? "Đơn nhập (sell-in)" : "Đơn bán (sell-out)"))],
          ["scopeLabel", "Phạm vi áp dụng", (r) => {
            const cls = r.scopeType === "Area" ? "badge-info" : (r.scopeType === "Region" ? "badge-warning" : "badge-success");
            return `<span class="badge ${cls}">${escapeHtml(r.scopeLabel || "Tất cả Vùng/Miền")}</span>`;
          }],
          ["currency", "Tiền tệ"],
          ["unitPrice", "Đơn giá hiệu lực"],
          ["effectiveFrom", "Từ ngày"],
          ["effectiveTo", "Đến ngày"]
        ],
        actions: isPreviewingDist ? [] : [{ id: "delete", label: "Xóa", danger: true }]
      });
      const exportParams = new URLSearchParams();
      for (const [key, value] of Object.entries(scopeQuery())) if (value) exportParams.set(key, value);
      bindDataTransferToolbar(region, "prices", { onImported: loadPrices, exportQuery: exportParams.toString() });
      const reloadFirstPage = () => { priceView.pageNumber = 1; loadPrices(); };
      $("#pr-type")?.addEventListener("change", (e) => { priceView.filters.orderType = e.target.value; reloadFirstPage(); });
      $("#pr-region")?.addEventListener("change", (e) => {
        priceView.filters.regionId = e.target.value;
        if (priceView.filters.areaId && !getFilteredAreas(priceView.filters.regionId).some((a) => String(a.id) === String(priceView.filters.areaId))) {
          priceView.filters.areaId = "";
        }
        reloadFirstPage();
      });
      $("#pr-area")?.addEventListener("change", (e) => { priceView.filters.areaId = e.target.value; reloadFirstPage(); });
      $("#pr-dist")?.addEventListener("change", (e) => { priceView.filters.previewDistributorId = e.target.value; reloadFirstPage(); });
    };

    const loadPrices = async () => {
      const loadTicket = beginViewLoad(content, "loadPrices");
      try {
        // Gửi `page` để BE trả dạng phân trang `{ total, page, pageSize, items }` (không gửi thì vẫn là mảng cho Mobile).
        const params = buildListQuery(priceView, scopeQuery());
        const res = await api(`/api/dms/prices?${params.toString()}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyPriceListResult(priceView, res);
        drawPrices();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadPrices);
      }
    };

    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action='delete']");
      if (!btnEl) return;
      if (!confirm(t("Xóa bảng giá này?"))) return;
      try {
        await api(`/api/dms/prices/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" });
        toast("Đã xóa bảng giá.", "success");
        await loadPrices();
      } catch (e) { toast(e.message, "error"); }
    });

    // Phase 3c: thiết lập bảng giá là vùng làm việc trong trang (bảng chọn SKU dài), không dùng popup.
    const openPriceWorkspace = async () => {
      let prods;
      try {
        prods = await fetchAllProducts({ onlyTemplates: "false" });
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được danh mục sản phẩm."), "error");
      }
      if (!isViewActive(content)) return;
      const nowIso = new Date().toISOString().slice(0, 16);
      const initRegionId = priceView.filters.regionId || "";
      const initAreaList = getFilteredAreas(initRegionId);
      const skuRowsHtml = prods.map((p) => `
        <tr data-pf-row="${escapeHtml(p.id)}" data-pf-search="${escapeHtml(normalizeSearchText(`${p.sku || ""} ${p.name || ""}`))}">
          <td style="width:40px;text-align:center"><input type="checkbox" class="pf-sku-cb" data-prod-id="${escapeHtml(p.id)}" aria-label="${escapeHtml(t("Chọn SKU"))} ${escapeHtml(p.sku || "")}"></td>
          <td><code>${escapeHtml(p.sku || "")}</code></td>
          <td><strong>${escapeHtml(p.name || "")}</strong><div class="cell-secondary">${escapeHtml(p.unit || "")} · Niêm yết: ${escapeHtml(formatValue(p.listPrice, "listPrice"))} ${escapeHtml(p.currency || getDefaultCurrencyCode())}</div></td>
          <td style="width:160px"><input type="number" step="any" min="0" class="pf-sku-price" data-prod-id="${escapeHtml(p.id)}" value="${escapeHtml(String(p.listPrice ?? 0))}" aria-label="${escapeHtml(t("Đơn giá áp dụng"))} ${escapeHtml(p.sku || "")}" disabled></td>
        </tr>`).join("");

      const workspace = openPageWorkspace(region, {
        title: "Thiết lập bảng giá",
        note: "Chọn Vùng và/hoặc Miền áp dụng (để trống = Tất cả), sau đó tích chọn 1 hoặc nhiều SKU bên dưới. Khi lên đơn sẽ ưu tiên Miền → Vùng → Tất cả.",
        bodyHtml: `<form id="price-form" novalidate><div class="form-error" data-error-summary></div><div class="form-grid">
        <label class="field">Vùng (để trống = Tất cả Vùng)<select name="regionTerritoryId" id="pf-region"><option value="">-- Tất cả Vùng (áp dụng toàn hệ thống) --</option>${selectOptionsHtml(regions, initRegionId, null)}</select><small class="field-error-text" data-field-error="regionTerritoryId" hidden></small></label>
        <label class="field">Miền (để trống = Toàn Vùng / Tất cả)<select name="areaTerritoryId" id="pf-area"><option value="">-- Tất cả Miền --</option>${selectOptionsHtml(initAreaList, priceView.filters.areaId || "", null)}</select><small class="field-error-text" data-field-error="areaTerritoryId" hidden></small></label>
        <label class="field">Loại đơn *<select name="orderType"><option value="SellOut" ${priceView.filters.orderType === "SellOut" ? "selected" : ""}>Đơn bán (sell-out)</option><option value="SellIn" ${priceView.filters.orderType === "SellIn" ? "selected" : ""}>Đơn nhập (sell-in)</option></select><small class="field-error-text" data-field-error="orderType" hidden></small></label>
        <label class="field">Tiền tệ *<select name="currency" required>${currencyOptionsHtml()}</select><small class="field-error-text" data-field-error="currency" hidden></small></label>
        <label class="field">Hiệu lực từ *<input name="effectiveFrom" type="datetime-local" value="${nowIso}" required><small class="field-error-text" data-field-error="effectiveFrom" hidden></small></label>
        <label class="field">Hiệu lực đến<input name="effectiveTo" type="datetime-local"><small class="field-error-text" data-field-error="effectiveTo" hidden></small></label>
        <div class="field full field-no-tooltip">
          <span class="field-label-text">${escapeHtml(t("Sản phẩm áp dụng"))}</span>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px">
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
              <input id="pf-sku-search" class="search-control" type="search" placeholder="Tìm mã SKU / tên sản phẩm..." style="width:220px">
              <input id="pf-bulk-price" type="number" step="any" min="0" placeholder="Đơn giá chung..." style="width:140px;min-height:36px">
              <button type="button" class="button button-small" id="pf-apply-bulk">Áp giá chung</button>
              <button type="button" class="button button-small" id="pf-select-all">Chọn tất cả</button>
              <button type="button" class="button button-small" id="pf-clear-all">Bỏ chọn hết</button>
            </div>
            <span class="badge badge-info" id="pf-selected-count">Đang chọn 0 / ${prods.length} SKU</span>
          </div>
          <div class="table-wrap" style="max-height:480px;overflow:auto;border:1px solid var(--line);border-radius:10px">
            <table class="perm-table">
              <thead><tr><th style="width:40px;text-align:center">Chọn</th><th>SKU</th><th>Sản phẩm &amp; niêm yết</th><th style="width:160px">Đơn giá áp dụng *</th></tr></thead>
              <tbody>${skuRowsHtml || `<tr><td colspan="4" class="empty-state">Chưa có SKU sản phẩm hoạt động.</td></tr>`}</tbody>
            </table>
          </div>
          <small class="field-error-text" data-field-error="items" hidden></small>
        </div>
      </div><div class="modal-actions"><button class="button" type="button" data-workspace-close>Hủy</button><button class="button button-primary" type="submit">Lưu bảng giá</button></div></form>`
      });
      if (!workspace) return;
      const ws = workspace.element;
      const form = $("#price-form", ws);
      const regionSel = $("#pf-region", ws);
      const areaSel = $("#pf-area", ws);
      const countBadge = $("#pf-selected-count", ws);
      const cbs = Array.from($$(".pf-sku-cb", ws));
      const priceInputByProd = new Map(Array.from($$(".pf-sku-price", ws)).map((inp) => [inp.dataset.prodId, inp]));
      const syncSelectedCount = () => {
        let count = 0;
        for (const cb of cbs) {
          const inp = priceInputByProd.get(cb.dataset.prodId);
          if (inp) inp.disabled = !cb.checked;
          if (cb.checked) count++;
        }
        if (countBadge) countBadge.textContent = `Đang chọn ${count} / ${cbs.length} SKU`;
      };

      cbs.forEach((cb) => cb.addEventListener("change", syncSelectedCount));
      $("#pf-select-all", ws)?.addEventListener("click", () => {
        cbs.forEach((cb) => {
          const tr = cb.closest("tr");
          if (!tr?.hidden) cb.checked = true;
        });
        syncSelectedCount();
      });
      $("#pf-clear-all", ws)?.addEventListener("click", () => {
        cbs.forEach((cb) => { cb.checked = false; });
        syncSelectedCount();
      });
      $("#pf-apply-bulk", ws)?.addEventListener("click", () => {
        const val = $("#pf-bulk-price", ws)?.value;
        if (val === "" || Number(val) < 0 || Number.isNaN(Number(val))) {
          toast("Nhập đơn giá chung hợp lệ (>= 0) trước khi áp.", "warning");
          return;
        }
        let applied = 0;
        for (const cb of cbs) {
          if (!cb.checked) continue;
          const inp = priceInputByProd.get(cb.dataset.prodId);
          if (inp) { inp.value = String(val); inp.classList.remove("input-invalid"); applied++; }
        }
        if (applied === 0) toast("Tích chọn ít nhất 1 SKU để áp đơn giá chung.", "warning");
        else toast(`Đã áp đơn giá cho ${applied} SKU đang chọn.`, "success");
      });
      $("#pf-sku-search", ws)?.addEventListener("input", (ev) => {
        const q = normalizeSearchText(ev.currentTarget.value || "");
        $$("tbody tr[data-pf-row]", ws).forEach((tr) => {
          tr.hidden = Boolean(q && !(tr.dataset.pfSearch || "").includes(q));
        });
      });

      regionSel?.addEventListener("change", () => {
        if (!areaSel) return;
        const filteredAreas = getFilteredAreas(regionSel.value);
        const curArea = areaSel.value;
        areaSel.innerHTML = `<option value="">-- Tất cả Miền --</option>${selectOptionsHtml(filteredAreas, filteredAreas.some((a) => String(a.id) === String(curArea)) ? curArea : "", null)}`;
      });
      areaSel?.addEventListener("change", () => {
        if (!areaSel.value || !regionSel) return;
        const chosenArea = areas.find((a) => String(a.id) === String(areaSel.value));
        if (chosenArea?.parentId && String(regionSel.value) !== String(chosenArea.parentId)) {
          regionSel.value = chosenArea.parentId;
        }
      });
      let saving = false;
      form?.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        if (saving) return;
        const fd = new FormData(form);
        clearFieldErrors(form);
        priceInputByProd.forEach((inp) => inp.classList.remove("input-invalid"));
        const selected = cbs.filter((cb) => cb.checked).map((cb) => ({ productId: cb.dataset.prodId, rawPrice: priceInputByProd.get(cb.dataset.prodId)?.value }));
        const check = validatePriceSetup({ effectiveFrom: fd.get("effectiveFrom"), effectiveTo: fd.get("effectiveTo"), items: selected });
        check.invalidProductIds.forEach((id) => priceInputByProd.get(id)?.classList.add("input-invalid"));
        if (Object.keys(check.errors).length) {
          showFieldErrors(form, check.errors);
          showErrorSummary(form, check.errors);
          return;
        }
        saving = true;
        const body = {
          regionTerritoryId: fd.get("regionTerritoryId") || null,
          areaTerritoryId: fd.get("areaTerritoryId") || null,
          orderType: fd.get("orderType"),
          currency: fd.get("currency") || getDefaultCurrencyCode(),
          effectiveFrom: new Date(fd.get("effectiveFrom")).toISOString(),
          effectiveTo: fd.get("effectiveTo") ? new Date(fd.get("effectiveTo")).toISOString() : null,
          items: check.items
        };
        try {
          await api("/api/dms/prices", { method: "PUT", body });
          toast(`Đã lưu bảng giá cho ${check.items.length} SKU.`, "success");
          workspace.close();
          loadPrices();
        } catch (e) {
          showFormApiError(form, e);
        } finally {
          saving = false;
        }
      });
    };
    $("#btn-set-price")?.addEventListener("click", () => openPriceWorkspace());
    await loadPrices();
  }
}

// 2. ORDERS (GT ONLY: Sell-in & Sell-out full lifecycle)
/** Tính tổng số lượng đã giao theo từng dòng đơn hàng từ lịch sử các đợt giao (deliveries). */
export function computeOrderDeliveredByLine(order) {
  const deliveredMap = new Map();
  for (const delivery of normalizeArray(order?.deliveries)) {
    for (const dl of normalizeArray(delivery?.lines)) {
      const key = String(dl?.orderLineId || "");
      if (!key) continue;
      deliveredMap.set(key, (deliveredMap.get(key) || 0) + Number(dl.deliveredQuantity || 0));
    }
  }
  return deliveredMap;
}

const SELLOUT_FALLBACK_STATUSES = [
  { sequenceOrder: 10, code: "Draft", name: "Nháp", isEditableByCreator: true, locksOrderEdit: false },
  { sequenceOrder: 15, code: "Returned", name: "Trả lại đơn", isEditableByCreator: true, locksOrderEdit: false },
  { sequenceOrder: 20, code: "ApplyingPromo", name: "Đang áp dụng CTKM", isEditableByCreator: true, locksOrderEdit: false },
  { sequenceOrder: 30, code: "PromoApplied", name: "Đã áp dụng CTKM", isEditableByCreator: true, locksOrderEdit: false },
  { sequenceOrder: 40, code: "PendingApproval", name: "Chờ duyệt", isEditableByCreator: true, locksOrderEdit: false },
  { sequenceOrder: 50, code: "Approved", name: "Đã duyệt", isEditableByCreator: false, locksOrderEdit: true },
  { sequenceOrder: 60, code: "WarehouseIssued", name: "Đã xuất kho", isEditableByCreator: false, locksOrderEdit: true },
  { sequenceOrder: 70, code: "Delivering", name: "Đang giao hàng", isEditableByCreator: false, locksOrderEdit: true },
  { sequenceOrder: 80, code: "PartiallyDelivered", name: "Đã giao một phần", isEditableByCreator: false, locksOrderEdit: true },
  { sequenceOrder: 90, code: "Completed", name: "Hoàn thành", isEditableByCreator: false, locksOrderEdit: true },
  { sequenceOrder: 99, code: "Cancelled", name: "Đã hủy", isEditableByCreator: false, locksOrderEdit: true }
];

const SELLIN_STEPS = [
  { key: "Draft", label: "Nháp" },
  { key: "Sent", label: "Đã gửi" },
  { key: "Sale", label: "Đã xác nhận" },
  { key: "Done", label: "Hoàn thành" }
];
// Trạng thái nhánh phụ (không nằm trên đường chính): hiện bằng kết quả/ghi chú của stepper thay vì một bước.
const SELLOUT_SIDE_STATUSES = ["Returned", "Cancelled", "Cancel", "PartiallyDelivered"];

/**
 * Mô hình stepper cho một đơn (Phase 3d). Sell-out lấy danh sách bước từ `/api/dms/order-statuses` (cấu hình theo công ty),
 * bỏ các trạng thái nhánh phụ (Trả lại, Hủy; Giao một phần chỉ hiện khi đơn đang ở đó).
 * Trả về `{ steps, currentKey, outcome, note }` cho `workflowStepperHtml`.
 */
export function buildOrderStepper(order = {}, statusDefs = []) {
  const status = String(order?.orderStatus || "");
  if (String(order?.orderType || "") === "SellIn" || (!statusDefs.length && SELLIN_STEPS.some((s) => s.key === status))) {
    if (status === "Cancel") return { steps: SELLIN_STEPS, currentKey: "", outcome: "cancelled", note: order.cancelReason ? `Đơn đã hủy: ${order.cancelReason}` : "Đơn đã hủy." };
    if (status === "Sent" && order.reviewStatus === "Rejected") {
      return { steps: SELLIN_STEPS, currentKey: "Sent", outcome: "rejected", note: order.rejectionReason ? `Bị trả lại: ${order.rejectionReason}` : "Bị trả lại." };
    }
    return { steps: SELLIN_STEPS, currentKey: status, outcome: status === "Done" ? "done" : "", note: "" };
  }
  const defs = normalizeArray(statusDefs).slice().sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0));
  const isCancelledDef = (d) => d?.isCancelled === true || ["Cancelled", "Cancel"].includes(d?.code);
  const steps = defs
    .filter((d) => !isCancelledDef(d) && (!SELLOUT_SIDE_STATUSES.includes(d.code) || (d.code === "PartiallyDelivered" && status === "PartiallyDelivered")))
    .map((d) => ({ key: d.code, label: d.name || d.code }));
  const currentDef = defs.find((d) => d.code === status);
  if ((currentDef && isCancelledDef(currentDef)) || status === "Cancelled") {
    return { steps, currentKey: "", outcome: "cancelled", note: order.cancelReason ? `Đơn đã hủy: ${order.cancelReason}` : "Đơn đã hủy." };
  }
  if (status === "Returned") {
    const from = steps.some((s) => s.key === order.returnedFromStatus) ? order.returnedFromStatus : (steps[0]?.key || "");
    const reason = order.rejectionReason ? `: ${order.rejectionReason}` : ".";
    return { steps, currentKey: from, outcome: "returned", note: `Đơn bị trả lại cho người tạo điều chỉnh${reason}` };
  }
  const isFinal = currentDef?.isFinal === true || status === "Completed";
  return { steps, currentKey: status, outcome: isFinal ? "done" : "", note: "" };
}

/**
 * Sự kiện timeline của đơn dựng từ các mốc thời gian sẵn có trên đơn và các đợt giao (Phase 3d, không thêm bảng lịch sử).
 * Mỗi mốc chỉ giữ lần gần nhất (ví dụ đơn trả lại hai lần chỉ thấy lần sau); lịch sử đầy đủ xem ở "Xem lịch sử thay đổi" (audit).
 */
export function buildOrderTimelineEvents(order = {}) {
  const o = order || {};
  const events = [
    { at: o.createdAt, title: o.orderType === "SellIn" ? "Tạo đơn sell-in" : "Tạo đơn nháp", actor: o.createdByName || o.createdBy || "" },
    { at: o.promoCalculatedAt, title: "Tính CTKM" },
    { at: o.promoConfirmedAt, title: "Áp dụng CTKM" },
    { at: o.submittedAt, title: "Gửi duyệt" },
    // Sell-out ghi reviewedAt cùng lúc duyệt đơn; chỉ hiện mốc xét duyệt riêng cho sell-in hoặc khi bị từ chối.
    { at: o.orderType === "SellIn" || o.reviewStatus === "Rejected" ? o.reviewedAt : null, title: o.reviewStatus === "Rejected" ? "Từ chối đơn" : "Xét duyệt đơn", tone: o.reviewStatus === "Rejected" ? "danger" : "success", detail: o.reviewStatus === "Rejected" ? (o.rejectionReason || "") : "" },
    { at: o.approvedAt, title: "Duyệt đơn", tone: "success" },
    { at: o.acceptedAt && o.acceptedAt !== o.approvedAt ? o.acceptedAt : null, title: "Xác nhận đơn", tone: "success" },
    { at: o.issuedAt, title: "Xuất kho NPP" },
    { at: o.shippingStartedAt, title: "Bắt đầu giao hàng" },
    ...normalizeArray(o.deliveries).map((d, i) => ({ at: d?.deliveredAt || d?.createdAt, title: `Giao hàng đợt ${i + 1}`, detail: d?.note || "" })),
    { at: o.returnedAt, title: "Trả lại đơn", tone: "warning", detail: [o.rejectionReason, o.rejectionNote].filter(Boolean).join(" · ") },
    { at: o.cancelledAt, title: "Hủy đơn", tone: "danger", detail: o.cancelReason || "" },
    { at: o.completedAt, title: "Hoàn thành", tone: "success" }
  ];
  return events.filter((e) => e.at);
}

/** Lý do không sửa được đơn (hiển thị trong chi tiết); chuỗi rỗng nếu đơn còn sửa được. */
export function orderLockReason(order = {}, statusDefs = []) {
  const status = String(order?.orderStatus || "");
  if (String(order?.orderType || "") === "SellIn") {
    if (status === "Draft") return "";
    if (status === "Cancel") return "Đơn đã hủy, không thể chỉnh sửa.";
    if (status === "Done") return "Đơn đã hoàn thành, không thể chỉnh sửa.";
    return "Chỉ đơn ở trạng thái Nháp mới được chỉnh sửa.";
  }
  const def = normalizeArray(statusDefs).find((d) => d.code === status);
  const name = def?.name || status;
  if (["Completed", "Cancelled"].includes(status) || def?.isFinal || def?.isCancelled) return `Đơn ở trạng thái "${name}" đã kết thúc, không thể chỉnh sửa.`;
  if (def?.locksOrderEdit || ["Approved", "WarehouseIssued", "Delivering", "PartiallyDelivered"].includes(status)) {
    return `Đơn ở trạng thái "${name}" đã khóa chỉnh sửa. Cần trả lại đơn để người tạo điều chỉnh.`;
  }
  return "";
}

/** Kiểm tra form tạo/sửa đơn; trả về lỗi theo trường `{ distributorId, currency, outletId, discount, tax, lines }`. */
export function validateOrderInput(body = {}, { isSellOut = true } = {}) {
  const errors = {};
  if (!body.distributorId) errors.distributorId = t("Vui lòng chọn Nhà phân phối.");
  if (!body.currency) errors.currency = t("Vui lòng chọn Tiền tệ đơn hàng.");
  if (isSellOut && !body.outletId) errors.outletId = t("Vui lòng chọn Điểm bán.");
  if (Number(body.discount) < 0 || Number.isNaN(Number(body.discount))) errors.discount = t("Chiết khấu không được âm.");
  if (Number(body.tax) < 0 || Number.isNaN(Number(body.tax))) errors.tax = t("Thuế không được âm.");
  const lines = normalizeArray(body.lines);
  if (!lines.length) errors.lines = t("Đơn hàng cần ít nhất một dòng sản phẩm.");
  else if (lines.some((l) => !l.productId)) errors.lines = t("Mỗi dòng cần chọn sản phẩm.");
  else if (lines.some((l) => !(Number(l.quantity) > 0))) errors.lines = t("Số lượng mỗi dòng phải lớn hơn 0.");
  else if (new Set(lines.map((l) => String(l.productId))).size !== lines.length) errors.lines = t("Một sản phẩm chỉ nên có một dòng; hãy gộp số lượng.");
  return errors;
}

async function renderOrdersPage(pageId, content) {
  const isSellIn = pageId === "sellin";
  const isSellOut = !isSellIn;
  const orderType = isSellIn ? "SellIn" : "SellOut";
  setBreadcrumbs(isSellIn ? "Đơn sell-in" : "Đơn sell-out");
  // Phase 3d: mỗi loại đơn có state riêng (trang, cỡ trang, tìm kiếm, sắp xếp, lọc trạng thái).
  const view = getViewState(`orders-${orderType}`, { filters: { status: "" } });
  const actionGuard = createActionGuard();
  const mtBlocked = isMtEmployee();
  const canCreateOrder = !mtBlocked && (hasPermission("orders", "create") || hasSellOutStepPermission("create_own", "create") || hasSellOutStepPermission("create_subordinate", "create"));

  content.innerHTML = `${pageHeading(
    isSellIn ? "Đơn sell-in (kênh GT)" : "Đơn sell-out (kênh GT · SO-xxx)",
    isSellIn
      ? "Đơn nhập hàng vào NPP. Kênh MT không phát sinh đơn hàng."
      : "Nháp (SO-xxx) → Tính CTKM theo ngày tạo → Chọn CTKM → Xác nhận (Chờ duyệt) → Duyệt → Xuất kho → Giao hàng / Giao bù → Hoàn thành (ghi nhận KPI người tạo).",
    canCreateOrder ? `<button class="button button-primary" id="btn-create-order" type="button" data-write-action>＋ ${escapeHtml(t(isSellIn ? "Tạo đơn sell-in" : "Tạo đơn sell-out"))}</button>` : ""
  )}${mtBlocked ? `<div class="notice-inline" style="margin-bottom:14px">${escapeHtml(t("Tài khoản thuộc kênh MT: hệ thống không hỗ trợ tạo hoặc xử lý đơn sell-in / sell-out cho kênh MT."))}</div>` : ""}<div id="order-region">${loadingPanel()}</div>`;
  const region = $("#order-region");
  if (mtBlocked) {
    region.innerHTML = `<div class="table-panel"><div class="empty-state"><strong>Chức năng chỉ áp dụng cho kênh GT</strong></div></div>`;
    return;
  }

  let statusDefs = [...SELLOUT_FALLBACK_STATUSES];
  if (isSellOut) {
    const fetchedStatuses = normalizeArray(await api("/api/dms/order-statuses").catch(() => []));
    if (!isViewActive(content)) return;
    if (fetchedStatuses.length) statusDefs = fetchedStatuses.sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0));
  }
  const statusMap = new Map(statusDefs.map((s) => [s.code, s]));

  const isOrderCreator = (ord) => {
    const ownerId = ord?.createdByEmployeeId || ord?.salesRepresentativeId;
    if (ownerId && state.user?.employeeId) return String(ownerId) === String(state.user.employeeId);
    if (ord?.createdBy && state.user?.userName) {
      return String(ord.createdBy).toLowerCase() === String(state.user.userName).toLowerCase();
    }
    return false;
  };
  const isOrderCreatorOrAdmin = (ord) => isAdminUser() || isOrderCreator(ord);
  const isUnapprovedSellOut = (ord) => ["Draft", "Returned", "ApplyingPromo", "PromoApplied", "PendingApproval"].includes(ord?.orderStatus);
  const formatSellOutStatus = (r) => {
    const def = statusMap.get(r.orderStatus);
    const lbl = def ? `${def.sequenceOrder}. ${def.name}` : r.orderStatus;
    return statusBadge(r.orderStatus, lbl);
  };
  const fieldError = (key) => `<small class="field-error-text" data-field-error="${key}" hidden></small>`;

  /** Gắn xử lý submit cho form trong popup: chống bấm trùng, lỗi tại field + tóm tắt, giữ dữ liệu đã nhập. */
  const bindGuardedSubmit = (form, key, handler) => {
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const button = form.id ? $(`[form="${form.id}"][type="submit"]`) || form.querySelector?.('button[type="submit"]') : form.querySelector?.('button[type="submit"]');
      actionGuard.run(key, async () => {
        clearFieldErrors(form);
        try {
          await handler(form);
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, button);
    });
  };

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const params = buildListQuery(view, { orderType, orderStatus: view.filters.status });
      const res = await api(`/api/dms/orders?${params}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyPriceListResult(view, res);
      const sellInStatusOptions = [
        ["Draft", "Nháp"],
        ["Sent", "Đã gửi"],
        ["Sale", "Đã xác nhận"],
        ["Done", "Hoàn thành"],
        ["Cancel", "Đã hủy"]
      ];
      const statusFilterHtml = isSellOut
        ? `<select id="ord-status" class="filter-control" aria-label="${escapeHtml(t("Lọc trạng thái"))}"><option value="">Tất cả trạng thái</option>${statusDefs.map((s) => `<option value="${escapeHtml(s.code)}" ${view.filters.status === s.code ? "selected" : ""}>${s.sequenceOrder}. ${escapeHtml(s.name)}</option>`).join("")}</select>`
        : `<select id="ord-status" class="filter-control" aria-label="${escapeHtml(t("Lọc trạng thái"))}"><option value="">Tất cả trạng thái</option>${sellInStatusOptions.map(([v, lbl]) => `<option value="${v}" ${view.filters.status === v ? "selected" : ""}>${escapeHtml(t(lbl))}</option>`).join("")}</select>`;

      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view,
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; load(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; load(); },
        onSortChange: () => { view.pageNumber = 1; load(); },
        toolbarHtml: statusFilterHtml,
        columns: isSellOut
          ? [
              ["orderNumber", "Mã đơn"],
              ["createdAt", "Ngày tạo đơn"],
              ["createdByName", "Người tạo & KPI", (r) => escapeHtml(r.createdByName || r.salesRepresentativeName || "—")],
              ["outletName", "Điểm bán"],
              ["orderStatus", "Trạng thái", formatSellOutStatus],
              ["partialDeliveryDeadlineAt", "Hạn giao bù", (r) => r.orderStatus === "PartiallyDelivered" ? escapeHtml(formatValue(r.partialDeliveryDeadlineAt, "partialDeliveryDeadlineAt")) : "—"],
              ["currency", "Tiền tệ"],
              ["total", "Tổng tiền"]
            ]
          : [["orderNumber", "Mã đơn"], ["createdAt", "Ngày tạo"], ["salesPeriod", "Kỳ DS"], ["orderStatus", "Trạng thái"], ["reviewStatus", "Duyệt"], ["deliveryStatus", "Giao hàng"], ["currency", "Tiền tệ"], ["total", "Tổng tiền"]],
        actions: (r) => {
          const acts = [{ id: "detail", label: "Chi tiết" }];
          if (isSellIn) {
            const canUpdIn = hasPermission("orders", "update");
            const canAppIn = hasPermission("orders", "approve");
            const canDelIn = hasPermission("orders", "delete") || canUpdIn;
            if (r.orderStatus === "Draft") {
              if (canUpdIn) acts.push({ id: "edit", label: "Sửa" }, { id: "submit", label: "Gửi duyệt" });
              if (canDelIn) acts.push({ id: "cancel", label: "Hủy", danger: true });
            } else if (r.orderStatus === "Sent") {
              if (r.reviewStatus === "PendingReview" && canAppIn) acts.push({ id: "review", label: "Duyệt / từ chối" });
              if (canDelIn) acts.push({ id: "cancel", label: "Hủy", danger: true });
            }
            return acts;
          }
          const st = r.orderStatus;
          const isCreator = isOrderCreator(r);
          const canCreatorAct = isOrderCreatorOrAdmin(r);
          const canUpdOwn = hasPermission("orders", "update") || hasSellOutStepPermission("create_own", "update") || hasSellOutStepPermission("create_subordinate", "update") || hasSellOutStepPermission("create_own", "create");
          const canSubmit = hasPermission("orders", "update") || hasSellOutStepPermission("submit", "approve") || hasSellOutStepPermission("create_own", "create");
          const canApproveStep = hasPermission("orders", "approve") || hasSellOutStepPermission("approve", "approve");
          const canReturnStep = hasPermission("orders", "approve") || hasSellOutStepPermission("return", "approve");
          const canIssueWh = hasPermission("orders", "approve") || hasSellOutStepPermission("warehouse_issue", "approve");
          const canStartDlv = hasPermission("orders", "approve") || hasSellOutStepPermission("delivery_start", "approve");
          const canConfirmDlv = hasPermission("orders", "approve") || hasSellOutStepPermission("delivery_confirm", "approve");
          const canCancelStep = hasPermission("orders", "delete") || hasSellOutStepPermission("cancel", "approve") || (canCreatorAct && canUpdOwn && st !== "PendingApproval");

          if (canCreatorAct && isUnapprovedSellOut(r) && canUpdOwn) acts.push({ id: "edit", label: "Sửa đơn" });
          if (st === "Draft" || st === "Returned") {
            if (canCreatorAct && canUpdOwn) acts.push({ id: "calc-promo", label: "Tính CTKM" });
          } else if (st === "ApplyingPromo") {
            if (canCreatorAct && canUpdOwn) acts.push({ id: "apply-promo", label: "Chọn & áp CTKM" });
          } else if (st === "PromoApplied") {
            if (canCreatorAct && canUpdOwn) acts.push({ id: "calc-promo", label: "Tính lại CTKM" });
            if (canCreatorAct && canSubmit) acts.push({ id: "submit", label: "Xác nhận gửi duyệt" });
          } else if (st === "PendingApproval") {
            if (canApproveStep && (isAdminUser() || !isCreator)) acts.push({ id: "approve", label: "Duyệt đơn" });
            if (canReturnStep && (isAdminUser() || !isCreator)) acts.push({ id: "return-ord", label: "Trả lại đơn" });
          } else if (st === "Approved") {
            if (canIssueWh) acts.push({ id: "issue-wh", label: "Xuất kho NPP" });
            if (canReturnStep) acts.push({ id: "return-ord", label: "Trả lại đơn" });
          } else if (st === "WarehouseIssued") {
            if (canStartDlv) acts.push({ id: "start-dlv", label: "Bắt đầu giao" });
            if (canReturnStep) acts.push({ id: "return-ord", label: "Trả lại đơn" });
          } else if (st === "Delivering" || st === "PartiallyDelivered") {
            if (canConfirmDlv) acts.push({ id: "deliver", label: st === "PartiallyDelivered" ? "Giao bù đơn" : "Xác nhận giao hàng" });
            if (canReturnStep) acts.push({ id: "return-ord", label: "Trả lại đơn" });
          }
          if (!["Completed", "Cancelled", "Done", "Cancel"].includes(st) && canCancelStep) {
            acts.push({ id: "cancel", label: "Hủy đơn", danger: true });
          }
          return acts;
        }
      });
      $("#ord-status")?.addEventListener("change", (e) => { view.filters.status = e.target.value; view.pageNumber = 1; load(); });
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  // Phase 3d: form tạo/sửa đơn dài (nhiều dòng sản phẩm) nên mở thành vùng làm việc trong trang thay cho popup.
  async function openOrderForm(existing = null) {
    const isEdit = Boolean(existing);
    let dists, prods, outlets;
    try {
      [dists, prods, outlets] = await Promise.all([
        api("/api/dms/distributors"),
        fetchAllProducts({ orderType }),
        isSellIn ? Promise.resolve([]) : api("/api/dms/outlets?channel=GT&approvalStatus=Approved&page=1&pageSize=200")
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được dữ liệu cho form đơn hàng."), "error");
    }
    if (!isViewActive(content)) return;
    const distList = normalizeArray(dists);
    const activeDistId = existing?.distributorId || distList[0]?.id || "";
    let nppPriceMap = new Map();
    const loadNppPrices = async (distId) => {
      const loadTicket = beginViewLoad(content, "loadNppPrices");
      if (!distId) { nppPriceMap = new Map(); return; }
      const prices = normalizeArray(await api(`/api/dms/prices?distributorId=${encodeURIComponent(distId)}&orderType=${orderType}`, { signal: loadTicket.signal }).catch(() => []));
      if (!loadTicket.isCurrent()) return;
      nppPriceMap = new Map(prices.map((pr) => [String(pr.productId || pr.id), pr]));
    };
    await loadNppPrices(activeDistId);
    if (!isViewActive(content)) return;
    const outletList = normalizeArray(outlets).filter((o) => o.approvalStatus !== "Draft");
    const initialOutlets = activeDistId
      ? outletList.filter((o) => String(o.distributorId) === String(activeDistId))
      : outletList;
    const prodList = normalizeArray(prods);
    const seedLines = existing?.lines?.filter((l) => !l.isFreeGift)?.length
      ? existing.lines.filter((l) => !l.isFreeGift)
      : [{ productId: "", quantity: 1 }];
    const initialManualDiscount = existing?.manualDiscount ?? existing?.discount ?? 0;
    // Một khóa chống trùng cho cả phiên form: bấm lưu lại sau lỗi mạng không tạo thêm đơn.
    const idempotencyKey = isEdit ? "" : makeIdempotencyKey("ord");

    const formHint = isSellOut
      ? (isEdit
          ? "Chỉnh sửa đơn chưa duyệt sẽ đưa đơn về Nháp và hoàn trả toàn bộ tồn giữ chỗ (nếu có)."
          : "Tạo đơn nháp (SO-xxx) ghi nhận cho người tạo đơn & tính KPI khi hoàn thành. Sau khi tạo nháp, nhấn 'Tính CTKM' → 'Chọn & áp CTKM' → 'Xác nhận gửi duyệt'.")
      : "Tạo đơn nhập hàng sell-in vào NPP.";

    const workspace = openPageWorkspace(region, {
      title: isEdit ? `Sửa đơn ${existing.orderNumber}` : `Tạo đơn nháp ${isSellIn ? "sell-in" : "sell-out"}`,
      note: formHint,
      bodyHtml: `<form id="order-form" novalidate><div class="form-error" data-error-summary></div><div class="form-grid">
      <label class="field">Nhà phân phối *<select name="distributorId" id="of-dist" required>${selectOptionsHtml(distList, activeDistId, "Chọn NPP")}</select>${fieldError("distributorId")}</label>
      <label class="field">Tiền tệ đơn hàng *<select name="currency" id="of-currency" required>${currencyOptionsHtml(existing?.currency || "")}</select>${fieldError("currency")}</label>
      ${isSellOut ? `<label class="field full">Điểm bán GT *<select name="outletId" id="of-outlet" required>${selectOptionsHtml(initialOutlets, existing?.outletId, "Chọn điểm bán GT")}</select>${fieldError("outletId")}<small class="field-hint">Đơn hàng ghi nhận theo người tạo (${escapeHtml(state.user?.fullName || state.user?.userName || "tài khoản hiện tại")}); không làm thay đổi SR phụ trách của điểm bán.</small></label>` : ""}
      <label class="field">Chiết khấu tay<input name="discount" id="of-discount" type="number" step="any" min="0" value="${escapeHtml(initialManualDiscount)}">${fieldError("discount")}</label>
      <label class="field">Thuế<input name="tax" id="of-tax" type="number" step="any" min="0" value="${escapeHtml(existing?.tax ?? 0)}">${fieldError("tax")}</label>
    </div>
    <div class="field full field-no-tooltip">
      <div class="form-section-head"><strong class="field-label-text">${escapeHtml(t("Danh sách sản phẩm"))}</strong><button type="button" class="button button-small" id="btn-add-oline">＋ Thêm dòng</button></div>
      <div id="order-lines-box" class="line-items-box"></div>${fieldError("lines")}
    </div>
    <div class="modal-actions"><button class="button" type="button" data-workspace-close>Hủy</button><button class="button button-primary" type="submit" data-write-action>${isEdit ? "Lưu & đưa về nháp" : (isSellIn ? "Tạo đơn nháp" : "Tạo đơn nháp (SO-xxx)")}</button></div></form>`
    });
    if (!workspace) return;
    const ws = workspace.element;
    const form = $("#order-form", ws);
    const box = $("#order-lines-box", ws);
    const formatProdOption = (p) => {
      const npp = nppPriceMap.get(String(p.id));
      const effPrice = npp ? npp.unitPrice : p.listPrice;
      const effCur = npp?.currency || p.currency;
      return `${p.name} (${p.sku}${p.isCombo ? " · Combo" : ""}) - ${formatValue(effPrice, "price", effCur)}${npp ? " (Giá NPP)" : ""}`;
    };
    const refreshProductDropdownPrices = () => {
      $$(".ol-prod", ws).forEach((sel) => {
        const curVal = sel.value;
        sel.innerHTML = selectOptionsHtml(prodList, curVal, "Chọn sản phẩm", "id", formatProdOption);
      });
    };
    const addLine = (line = {}) => {
      const div = document.createElement("div");
      div.className = "line-item-row";
      div.innerHTML = `<select class="ol-prod" aria-label="${escapeHtml(t("Sản phẩm"))}">${selectOptionsHtml(prodList, line.productId, "Chọn sản phẩm", "id", formatProdOption)}</select>
        <input class="ol-qty" type="number" step="any" min="0.01" value="${escapeHtml(line.quantity ?? 1)}" aria-label="${escapeHtml(t("Số lượng"))}">
        <button type="button" class="button button-small button-danger ol-del" aria-label="${escapeHtml(t("Xóa dòng"))}">×</button>`;
      const syncQtyStep = () => {
        const picked = prodList.find((p) => String(p.id) === String(div.querySelector(".ol-prod").value));
        const qtyInput = div.querySelector(".ol-qty");
        if (picked?.isCombo) { qtyInput.step = "1"; qtyInput.min = "1"; }
        else { qtyInput.step = "any"; qtyInput.min = "0.01"; }
      };
      div.querySelector(".ol-prod").addEventListener("change", syncQtyStep);
      div.querySelector(".ol-del").addEventListener("click", () => {
        if (box.children.length <= 1) return toast("Đơn hàng cần ít nhất một dòng sản phẩm.", "warning");
        div.remove();
      });
      box.appendChild(div);
      syncQtyStep();
    };
    seedLines.forEach(addLine);
    $("#btn-add-oline", ws)?.addEventListener("click", () => addLine({ quantity: 1 }));

    $("#of-dist", ws)?.addEventListener("change", async (e) => {
      await loadNppPrices(e.target.value);
      if (!isViewActive(content)) return;
      refreshProductDropdownPrices();
      if (isSellIn) return;
      const filtered = e.target.value
        ? normalizeArray(await api(`/api/dms/outlets?channel=GT&approvalStatus=Approved&distributorId=${encodeURIComponent(e.target.value)}&page=1&pageSize=200`).catch(() => [])).filter((o) => o.approvalStatus !== "Draft")
        : outletList;
      if (!isViewActive(content)) return;
      const outletSelect = $("#of-outlet", ws);
      if (outletSelect) outletSelect.innerHTML = selectOptionsHtml(filtered, "", "Chọn điểm bán GT");
    });
    $("#of-outlet", ws)?.addEventListener("change", (e) => {
      const picked = outletList.find((o) => String(o.id) === String(e.target.value));
      const distSelect = $("#of-dist", ws);
      if (picked?.distributorId && distSelect && !distSelect.value) distSelect.value = picked.distributorId;
    });

    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      actionGuard.run("order-form", async () => {
        clearFieldErrors(form);
        const lines = [...box.children].map((r) => ({ productId: r.querySelector(".ol-prod").value, quantity: Number(r.querySelector(".ol-qty").value) }));
        const body = {
          orderType, distributorId: form.distributorId.value,
          currency: form.currency.value || getDefaultCurrencyCode(),
          outletId: isSellIn ? null : (form.outletId?.value || null),
          discount: Number(form.discount.value || 0),
          tax: Number(form.tax.value || 0),
          selectedPromotionIds: [],
          lines
        };
        const errors = validateOrderInput(body, { isSellOut });
        if (Object.keys(errors).length) {
          showFieldErrors(form, errors);
          showErrorSummary(form, errors);
          return;
        }
        try {
          await api(isEdit ? `/api/dms/orders/${encodeURIComponent(existing.id)}` : "/api/dms/orders", {
            method: isEdit ? "PUT" : "POST",
            headers: isEdit ? {} : { "Idempotency-Key": idempotencyKey },
            body
          });
          if (!isViewActive(content)) return;
          workspace.close();
          toast(isEdit ? "Đã cập nhật đơn và chuyển về Nháp (giải phóng tồn giữ)." : "Đã tạo đơn nháp mới.", "success");
          load();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, button);
    });
  }

  function openApplyPromoModal(orderId, calcPayload) {
    const ord = calcPayload?.order || {};
    const list = normalizeArray(calcPayload?.eligiblePromotions);
    const unqualifiedList = normalizeArray(calcPayload?.unqualifiedPromotions);
    const evalDate = calcPayload?.evaluationDate || String(ord.createdAt || "").slice(0, 10);
    const evalMode = calcPayload?.promoEvaluationMode || "CreatedAt";
    const holdExpired = Boolean(calcPayload?.draftPromoHoldExpired);
    const modeDesc = holdExpired
      ? `Đơn nháp quá thời hạn giữ CTKM theo ngày tạo → hệ thống đang áp dụng theo ngày hiện tại (${evalDate}).`
      : evalMode === "SubmittedAt"
        ? `Công ty cấu hình xét CTKM theo ngày gửi duyệt (${evalDate}). Khi xác nhận gửi duyệt hệ thống sẽ đối chiếu lại hiệu lực.`
        : `Tính toán dựa theo các CTKM đạt điều kiện vào ngày tạo đơn (${evalDate}). Sau khi áp dụng, đơn chuyển sang Đã áp dụng CTKM.`;
    const preselected = new Set((() => {
      if (!ord.appliedPromotionsJson) return [];
      try {
        return JSON.parse(ord.appliedPromotionsJson)
          .map((p) => String(p.promotionProgramId || p.PromotionProgramId || ""))
          .filter(Boolean);
      } catch { return []; }
    })());

    const hasLockedNonStack = list.some((p) => (p.isAutoApplied ?? p.isBackgroundDefault) && !p.allowStacking);
    const promoCardsHtml = list.length
      ? list.map((p) => {
          const isAutoLocked = Boolean(p.isAutoApplied ?? p.isBackgroundDefault);
          const blockedByAuto = !isAutoLocked && (p.canStackWithAutoApplied === false || hasLockedNonStack);
          const checked = isAutoLocked || (!blockedByAuto && preselected.has(String(p.id)));
          const disabled = isAutoLocked || blockedByAuto;
          const rewardMeta = p.promotionType === "DiscountPercent"
            ? `${p.rewardValue}%${p.maxDiscountAmount ? ` (tối đa ${formatValue(p.maxDiscountAmount, "maxDiscountAmount", p.currency)})` : ""}${p.estimatedDiscountAmount ? ` · Ước tính -${formatValue(p.estimatedDiscountAmount, "discount", p.currency)}` : ""}`
            : p.promotionType === "DiscountAmount"
              ? formatValue(p.rewardValue, "rewardValue", p.currency)
              : normalizeArray(p.rewardItems).map((rw) => `${rw.name || rw.productName || rw.sku} × ${rw.quantity}`).join(", ") || p.posmItem || formatValue(p.promotionType, "promotionType");
          const tags = [
            rewardMeta,
            p.allowStacking ? "Cho phép gộp" : "Không gộp",
            isAutoLocked ? "Nền mặc định (tự áp)" : (blockedByAuto ? "Không thể gộp với CTKM nền" : "")
          ].filter(Boolean).join(" · ");
          return `<label class="switch-card${disabled ? " is-disabled" : ""}">
            <input type="checkbox" name="selectedPromoIds" value="${escapeHtml(p.id)}" data-auto="${isAutoLocked ? "1" : "0"}" data-stack="${p.allowStacking ? "1" : "0"}" data-locked-conflict="${blockedByAuto ? "1" : "0"}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}>
            <div><strong>${escapeHtml(p.name)} (${escapeHtml(p.code)})</strong><small>${escapeHtml(tags)}</small></div>
          </label>`;
        }).join("")
      : `<div class="empty-state">Không có CTKM nào đạt điều kiện cho đơn hàng này tại mốc ngày ${escapeHtml(evalDate)}. Bạn vẫn có thể xác nhận bước này với 0 CTKM để sang bước Gửi duyệt.</div>`;

    const unqualifiedHtml = unqualifiedList.length
      ? `<div style="margin-top:12px;padding:10px 12px;background:var(--surface-2);border-radius:10px;font-size:12px">
          <strong style="display:block;margin-bottom:4px">CTKM đang mở nhưng đơn chưa đạt điều kiện (${unqualifiedList.length}):</strong>
          ${unqualifiedList.map((u) => `<div style="color:var(--muted);margin-top:2px">• <strong>${escapeHtml(u.name)} (${escapeHtml(u.code)})</strong>: ${escapeHtml(u.reason || "Chưa đạt điều kiện")}</div>`).join("")}
        </div>`
      : "";

    showModal(
      `Chọn & áp dụng CTKM — ${ord.orderNumber || ""}`,
      modeDesc,
      `<form id="apply-promo-form">
        <div class="switch-grid">${promoCardsHtml}</div>
        ${unqualifiedHtml}
        <div class="form-error" id="modal-error" data-error-summary style="margin-top:10px"></div>
        <div class="modal-actions">
          <button class="button" type="button" data-action="close-modal">Đóng</button>
          <button class="button button-primary" type="submit" data-write-action>Xác nhận áp dụng CTKM</button>
        </div>
      </form>`,
      true
    );

    const syncStackRules = () => {
      const cbs = $$("#apply-promo-form input[name='selectedPromoIds']");
      const checkedCbs = cbs.filter((cb) => cb.checked);
      const anyNonStackChecked = checkedCbs.some((cb) => cb.dataset.stack !== "1");
      const anyCheckedCount = checkedCbs.length;
      cbs.forEach((cb) => {
        if (cb.dataset.auto === "1" || cb.dataset.lockedConflict === "1") return;
        let shouldDisable = false;
        if (!cb.checked) {
          if (anyNonStackChecked) shouldDisable = true;
          else if (cb.dataset.stack !== "1" && anyCheckedCount > 0) shouldDisable = true;
        }
        cb.disabled = shouldDisable;
        cb.closest(".switch-card")?.classList.toggle("is-disabled", shouldDisable);
      });
    };
    syncStackRules();
    $$("#apply-promo-form input[name='selectedPromoIds']").forEach((cb) => cb.addEventListener("change", syncStackRules));

    bindGuardedSubmit($("#apply-promo-form"), `apply-promo:${orderId}`, async () => {
      const selectedPromotionIds = $$("#apply-promo-form input[name='selectedPromoIds']:checked:not(:disabled)").map((c) => c.value);
      await api(`/api/dms/orders/${encodeURIComponent(orderId)}/apply-promotions`, {
        method: "POST",
        body: { selectedPromotionIds }
      });
      closeModal();
      toast("Đã áp dụng CTKM thành công. Hãy kiểm tra và xác nhận đơn gửi duyệt.", "success");
      load();
    });
  }

  function openReturnOrderModal(ord) {
    showModal(
      `Trả lại đơn hàng ${ord.orderNumber}`,
      "Trả đơn về trạng thái Trả lại đơn kèm lý do để người tạo điều chỉnh và giải phóng tồn giữ/xuất kho.",
      `<form id="ret-ord-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
        <label class="field full">Lý do trả đơn (bắt buộc) *<input name="reason" required placeholder="VD: Sai số lượng SKU, khách đổi địa chỉ...">${fieldError("reason")}</label>
        <label class="field full">Ghi chú bổ sung<textarea name="note"></textarea></label>
      </div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Xác nhận trả đơn</button></div></form>`
    );
    bindGuardedSubmit($("#ret-ord-form"), `return:${ord.id}`, async (form) => {
      const reason = String(form.reason.value || "").trim();
      if (!reason) {
        const errors = { reason: t("Vui lòng nhập lý do trả đơn.") };
        showFieldErrors(form, errors);
        showErrorSummary(form, errors);
        return;
      }
      await api(`/api/dms/orders/${encodeURIComponent(ord.id)}/return`, {
        method: "POST",
        body: { reason, note: form.note.value || null }
      });
      closeModal(); toast("Đã trả lại đơn cho người tạo điều chỉnh.", "success"); load();
    });
  }

  function openCancelOrderModal(ord) {
    showModal(
      `Hủy đơn hàng ${ord.orderNumber}`,
      "Chỉ tài khoản được phân quyền hủy đơn mới thực hiện được thao tác này.",
      `<form id="can-ord-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
        <label class="field full">Lý do hủy đơn<input name="reason" placeholder="Nhập lý do hủy đơn">${fieldError("reason")}</label>
      </div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Đóng</button><button class="button button-danger" type="submit" data-write-action>Xác nhận hủy đơn</button></div></form>`
    );
    bindGuardedSubmit($("#can-ord-form"), `cancel:${ord.id}`, async (form) => {
      await api(`/api/dms/orders/${encodeURIComponent(ord.id)}/cancel`, {
        method: "POST",
        body: { reason: form.reason.value || null }
      });
      closeModal(); toast("Đã hủy đơn hàng.", "success"); load();
    });
  }

  async function showOrderDetail(id) {
    const ord = await api(`/api/dms/orders/${encodeURIComponent(id)}`);
    if (!isViewActive(content)) return;
    const appliedPromos = (() => {
      if (!ord.appliedPromotionsJson) return [];
      try { const p = JSON.parse(ord.appliedPromotionsJson); return Array.isArray(p) ? p : []; } catch { return []; }
    })();
    const promoHtml = appliedPromos.length
      ? `<div class="panel-header" style="margin:16px 0 8px"><h2>${escapeHtml(t("CTKM đã áp dụng"))}</h2></div>${appliedPromos.map((p) => {
        const pName = p.name || p.Name || "CTKM";
        const pCode = p.code || p.Code || "";
        const pMult = p.multiplier ?? p.Multiplier ?? 1;
        const pDisc = Number(p.discountAmount ?? p.DiscountAmount ?? 0);
        const pPts = Number(p.pointsEarned ?? p.PointsEarned ?? 0);
        const pShip = Boolean(p.freeShipping ?? p.FreeShipping);
        const pPosm = p.posmItem || p.PosmItem || "";
        const pGifts = normalizeArray(p.gifts || p.Gifts);
        const giftsText = pGifts.length ? ` · Tặng: ${pGifts.map((g) => `${g.name || g.Name || g.sku || g.Sku} × ${g.quantity ?? g.Quantity}`).join(", ")}` : "";
        return `<div class="detail-item" data-no-tooltip="1" style="margin-bottom:6px"><strong>${escapeHtml(pName)}${pCode ? ` (${escapeHtml(pCode)})` : ""}</strong><small>×${escapeHtml(String(pMult))}${pDisc ? ` · -${formatValue(pDisc, "discount", ord.currency)}` : ""}${pPts ? ` · +${pPts} điểm` : ""}${pShip ? " · Miễn phí ship" : ""}${pPosm ? ` · POSM: ${escapeHtml(pPosm)}` : ""}${escapeHtml(giftsText)}</small></div>`;
      }).join("")}`
      : "";
    const deliveredMap = computeOrderDeliveredByLine(ord);
    const linesHtml = (ord.lines || []).length
      ? `<div class="panel-header" style="margin:16px 0 8px"><h2>Chi tiết dòng hàng</h2></div>${ord.lines.map((l) => {
        let comboSub = "";
        if (l.comboComponentsJson) {
          try {
            const comps = JSON.parse(l.comboComponentsJson);
            if (Array.isArray(comps) && comps.length) {
              comboSub = ` · Combo: ${comps.map((c) => `${c.componentSku || c.ComponentSku || c.componentName || c.ComponentName}×${c.quantity ?? c.Quantity}`).join(", ")}`;
            }
          } catch { /* bỏ qua JSON combo lỗi */ }
        }
        const deliveredQty = deliveredMap.get(String(l.id)) ?? Number(l.deliveredQuantity || 0);
        return `<div class="detail-item" data-no-tooltip="1" style="margin-bottom:6px"><strong>${escapeHtml(l.productName)} (${escapeHtml(l.productCode)})</strong><small>Đặt: ${escapeHtml(l.quantity)} · Đã giao: ${escapeHtml(deliveredQty)} × ${escapeHtml(formatValue(l.unitPrice, "price", ord.currency))} = ${escapeHtml(formatValue(l.lineTotal, "total", ord.currency))}${l.isFreeGift ? " · Hàng KM" : ""}${escapeHtml(comboSub)}</small></div>`;
      }).join("")}`
      : "";
    // Phase 3d: stepper theo cấu hình trạng thái, lý do khóa chỉnh sửa và timeline các mốc xử lý.
    const stepper = buildOrderStepper({ ...ord, orderType: ord.orderType || orderType }, isSellOut ? statusDefs : []);
    const stepperHtml = workflowStepperHtml(stepper.steps, stepper.currentKey, { outcome: stepper.outcome, note: stepper.note, label: "Tiến trình đơn hàng" });
    const lockReason = orderLockReason({ ...ord, orderType: ord.orderType || orderType }, statusDefs);
    const lockHtml = lockReason ? `<div class="notice-inline order-lock-reason" role="note">${escapeHtml(t(lockReason))}</div>` : "";
    const timelineHtml = auditTimelineHtml(buildOrderTimelineEvents({ ...ord, orderType: ord.orderType || orderType }), { title: "Dòng thời gian xử lý đơn" });
    const canEditDetail = isSellOut ? (isOrderCreatorOrAdmin(ord) && isUnapprovedSellOut(ord) && (hasPermission("orders", "update") || hasSellOutStepPermission("create_own", "update"))) : (ord.orderStatus === "Draft" && hasPermission("orders", "update"));
    return showRecordDetailsModal(ord, `Đơn hàng ${ord.orderNumber}`, "DmsOrder", `${stepperHtml}${lockHtml}${linesHtml}${promoHtml}${timelineHtml}`, canEditDetail ? { onEdit: () => { closeModal(); openOrderForm(ord); } } : null);
  }

  async function openIssueWarehouse(row) {
    const whs = normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(row.distributorId)}`).catch(() => []));
    if (!isViewActive(content)) return;
    showModal(`Thủ kho xác nhận xuất kho — ${row.orderNumber}`, "Trừ tồn thực tế tại kho NPP theo lô FEFO (nếu bật) và chuyển sang Đã xuất kho.", `<form id="iss-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
      <label class="field full">Kho xuất NPP *<select name="warehouseId" required>${selectOptionsHtml(whs, "", "Chọn kho NPP")}</select>${fieldError("warehouseId")}</label>
      <label class="field full">Ghi chú xuất kho<input name="note" placeholder="Số phiếu xuất / người nhận kho..."></label>
    </div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Xác nhận xuất kho</button></div></form>`);
    bindGuardedSubmit($("#iss-form"), `issue-wh:${row.id}`, async (form) => {
      if (!form.warehouseId.value) {
        const errors = { warehouseId: t("Vui lòng chọn kho xuất.") };
        showFieldErrors(form, errors);
        showErrorSummary(form, errors);
        return;
      }
      await api(`/api/dms/orders/${encodeURIComponent(row.id)}/issue-warehouse`, { method: "POST", body: { warehouseId: form.warehouseId.value, note: form.note.value || null } });
      closeModal(); toast("Đã xác nhận xuất kho NPP.", "success"); load();
    });
  }

  function openSellInReview(row) {
    showModal(`Duyệt / từ chối đơn ${row?.orderNumber || ""}`, "", `<form id="rev-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
      <label class="field full">Quyết định *<select name="decision" id="rev-dec" required><option value="Accepted">Phê duyệt</option><option value="Rejected">Trả lại</option></select></label>
      <label class="field full">Lý do từ chối (bắt buộc khi trả lại)<input name="rejectionReason" id="rev-reason">${fieldError("rejectionReason")}</label>
      <label class="field full">Ghi chú<textarea name="rejectionNote"></textarea></label>
    </div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Xác nhận</button></div></form>`);
    bindGuardedSubmit($("#rev-form"), `review:${row.id}`, async (form) => {
      const decision = form.decision.value;
      const rejectionReason = String(form.rejectionReason.value || "").trim();
      if (decision === "Rejected" && !rejectionReason) {
        const errors = { rejectionReason: t("Vui lòng nhập lý do khi trả lại đơn.") };
        showFieldErrors(form, errors);
        showErrorSummary(form, errors);
        return;
      }
      await api(`/api/dms/orders/${encodeURIComponent(row.id)}/review`, { method: "POST", body: { decision, rejectionReason: rejectionReason || null, rejectionNote: form.rejectionNote.value || null } });
      closeModal(); toast("Đã xử lý duyệt đơn.", "success"); load();
    });
  }

  async function openDelivery(id) {
    const ord = await api(`/api/dms/orders/${encodeURIComponent(id)}`);
    if (!isViewActive(content)) return;
    const whs = normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(ord.distributorId)}`).catch(() => []));
    if (!isViewActive(content)) return;
    const isPartial = ord.orderStatus === "PartiallyDelivered";
    const deadlineNotice = isPartial && ord.partialDeliveryDeadlineAt
      ? `Đơn đang ở trạng thái Đã giao một phần — chỉ cho phép giao bù phần còn lại trước ${formatValue(ord.partialDeliveryDeadlineAt, "partialDeliveryDeadlineAt")} (không tính lại đơn; quá hạn sẽ tự hủy).`
      : "Nếu giao chưa đủ 100% SKU hoặc số lượng, đơn sẽ chuyển Đã giao một phần (chỉ cho giao bù tiếp). Giao đủ 100% sẽ Hoàn thành & ghi nhận KPI.";
    const deliveredMap = computeOrderDeliveredByLine(ord);
    const linesHtml = (ord.lines || []).map((l) => {
      const alreadyDelivered = deliveredMap.get(String(l.id)) ?? Number(l.deliveredQuantity || 0);
      const remaining = Math.max(0, Number(l.quantity || 0) - alreadyDelivered);
      return `<div class="line-item-row"><span>${escapeHtml(l.productName)}${l.isFreeGift ? " (KM)" : ""} (Còn lại: ${escapeHtml(remaining)} / Đặt: ${escapeHtml(l.quantity)})</span><input type="number" class="dlv-qty" data-lid="${escapeHtml(l.id)}" step="${l.comboComponentsJson ? "1" : "any"}" min="0" max="${escapeHtml(remaining)}" value="${escapeHtml(remaining)}" aria-label="${escapeHtml(t("Số lượng giao"))}"><span></span></div>`;
    }).join("");
    showModal(isPartial ? `Giao bù đơn ${ord.orderNumber}` : `Xác nhận giao hàng — ${ord.orderNumber}`, deadlineNotice, `<form id="dlv-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
      <label class="field full">Kho xuất NPP *<select name="warehouseId" required>${selectOptionsHtml(whs, ord.issuedWarehouseId || "", "Chọn kho NPP")}</select>${fieldError("warehouseId")}</label>
      <label class="field full">Ghi chú giao hàng<input name="note"></label>
    </div>
    <div class="field full field-no-tooltip">
      <div class="form-section-head"><strong class="field-label-text">${escapeHtml(t("Số lượng giao đợt này (còn lại)"))}</strong></div>
      <div class="line-items-box">${linesHtml}</div>${fieldError("lines")}
    </div>
    <div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Xác nhận giao hàng</button></div></form>`, true);
    bindGuardedSubmit($("#dlv-form"), `deliver:${id}`, async (form) => {
      const lines = $$("#dlv-form .dlv-qty").map((inp) => ({ orderLineId: inp.dataset.lid, deliveredQuantity: Number(inp.value || 0) })).filter((x) => x.deliveredQuantity > 0);
      const errors = {};
      if (!form.warehouseId.value) errors.warehouseId = t("Vui lòng chọn kho xuất.");
      if (!lines.length) errors.lines = t("Nhập số lượng giao lớn hơn 0 cho ít nhất một dòng.");
      if (Object.keys(errors).length) {
        showFieldErrors(form, errors);
        showErrorSummary(form, errors);
        return;
      }
      const dlvRes = await api(`/api/dms/orders/${encodeURIComponent(id)}/deliveries`, { method: "POST", body: { warehouseId: form.warehouseId.value, note: form.note.value || null, lines } });
      closeModal();
      const newStatus = dlvRes?.order?.orderStatus;
      toast(newStatus === "Completed" ? "Giao hàng thành công 100% — đơn Hoàn thành & đã ghi nhận KPI!" : "Đã ghi nhận giao một phần (cần giao bù phần còn lại trong hạn).", "success");
      load();
    });
  }

  /** Thao tác chuyển trạng thái một bước (không có form): xác nhận, gọi API, tải lại danh sách. */
  const runTransition = (button, id, actionKey, confirmText, path, successText) => {
    if (confirmText && !confirm(t(confirmText))) return;
    return actionGuard.run(`${actionKey}:${id}`, async () => {
      try {
        await api(`/api/dms/orders/${encodeURIComponent(id)}/${path}`, { method: "POST", body: {} });
        if (!isViewActive(content)) return;
        toast(successText, "success");
        load();
      } catch (e) {
        if (!isAbortError(e)) toast(e.message, "error");
      }
    }, button);
  };

  $("#btn-create-order")?.addEventListener("click", () => openOrderForm(null));
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = view.rows.find((x) => String(x.id) === String(id));
    if (rowAction === "detail") {
      return actionGuard.run(`detail:${id}`, async () => {
        try { await showOrderDetail(id); } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
      }, btn);
    }
    if (rowAction === "edit" && row) {
      return actionGuard.run(`edit:${id}`, async () => {
        try {
          const ord = await api(`/api/dms/orders/${encodeURIComponent(id)}`);
          if (!isViewActive(content)) return;
          await openOrderForm(ord);
        } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
      }, btn);
    }
    if (rowAction === "calc-promo" || rowAction === "apply-promo") {
      return actionGuard.run(`calc-promo:${id}`, async () => {
        try {
          const calcPayload = await api(`/api/dms/orders/${encodeURIComponent(id)}/calculate-promotions`, { method: "POST", body: {} });
          if (!isViewActive(content)) return;
          load();
          openApplyPromoModal(id, calcPayload);
        } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
      }, btn);
    }
    if (rowAction === "submit") {
      const confirmMsg = isSellIn
        ? "Xác nhận gửi duyệt đơn sell-in này?"
        : "Xác nhận đơn để gửi duyệt NPP? Tồn kho khả dụng sẽ được giữ chỗ cho đơn.";
      return runTransition(btn, id, "submit", confirmMsg, "submit", "Đã xác nhận gửi duyệt đơn.");
    }
    if (rowAction === "approve") {
      return runTransition(btn, id, "approve", "Duyệt đơn hàng Sell-out này? Sau khi duyệt, người tạo không thể chỉnh sửa đơn nữa.", "approve", "Đã duyệt đơn thành công.");
    }
    if (rowAction === "start-dlv") {
      return runTransition(btn, id, "start-dlv", "Xác nhận đơn đã rời kho và đang giao hàng?", "start-delivery", "Đơn hàng đã chuyển sang Đang giao hàng.");
    }
    if (rowAction === "return-ord" && row) return openReturnOrderModal(row);
    if (rowAction === "cancel" && row) {
      if (isSellIn) return runTransition(btn, id, "cancel", "Hủy đơn này?", "cancel", "Đã hủy đơn.");
      return openCancelOrderModal(row);
    }
    if (rowAction === "issue-wh" && row) {
      return actionGuard.run(`issue-wh-open:${id}`, () => openIssueWarehouse(row), btn);
    }
    if (rowAction === "review" && row) return openSellInReview(row);
    if (rowAction === "deliver" && row) {
      return actionGuard.run(`deliver-open:${id}`, async () => {
        try { await openDelivery(id); } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
      }, btn);
    }
  });
  await load();
}

// 3. PROMOTIONS (GT ONLY)
async function renderPromotions(content) {
  setBreadcrumbs("Khuyến mãi (CTKM)");
  // Phase 3c: CTKM dùng state riêng; nút ghi khai báo data-perm để permission guard gỡ khi thiếu quyền hoặc ở chế độ tập đoàn.
  const view = getViewState("promotions");
  const canRegisterPromo = hasPermission("promotions", "update") || hasPermission("promotions", "create") || hasPermission("outlets", "update");
  content.innerHTML = `${pageHeading("Chương trình khuyến mãi (CTKM — kênh GT)", "Quản lý CTKM GT, kiểm tra tồn quà tặng theo NPP, đăng ký suất và chatter kiểm toán.", `<button class="button button-primary" id="btn-create-promo" type="button" ${permAttr("promotions", "create")} data-write-action>＋ Tạo CTKM</button>`)}<div id="promo-region">${loadingPanel()}</div>`;
  const region = $("#promo-region");
  const promoTypeLabels = {
    DiscountPercent: "Giảm theo %",
    DiscountAmount: "Giảm số tiền",
    FreeGift: "Tặng sản phẩm",
    PosmGift: "Tặng vật phẩm POSM",
    FreeShipping: "Miễn phí giao hàng",
    LoyaltyPoints: "Tích điểm thưởng"
  };
  const formatPromoReward = (r) => {
    if (r.promotionType === "DiscountPercent") return `${escapeHtml(r.rewardValue)}%`;
    if (r.promotionType === "DiscountAmount") return escapeHtml(formatValue(r.rewardValue, "rewardValue", r.currency));
    if (r.promotionType === "FreeGift") {
      const items = normalizeArray(r.rewardItems);
      if (items.length) return escapeHtml(items.map((rw) => `${rw.name || rw.productName || rw.sku || t("Quà tặng")} × ${rw.quantity}`).join(", "));
      return `${escapeHtml(r.freeQuantity ?? r.rewardValue ?? 1)} ${escapeHtml(t("quà"))}`;
    }
    if (r.promotionType === "PosmGift") return escapeHtml(r.posmItem || t("Vật phẩm POSM"));
    if (r.promotionType === "FreeShipping") return escapeHtml(t("Miễn phí giao hàng"));
    if (r.promotionType === "LoyaltyPoints") return `${escapeHtml(r.rewardValue ?? 0)} ${escapeHtml(t("điểm"))}`;
    return escapeHtml(formatValue(r.rewardValue, "rewardValue", r.currency));
  };

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const params = buildListQuery(view);
      const res = await api(withDeletedQuery(`/api/dms/promotions?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyPriceListResult(view, res);
      renderDataTable(region, {
        rows: view.rows, search: view.search,
        permResource: "promotions", viewState: view,
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; load(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; load(); },
        onSortChange: () => { view.pageNumber = 1; load(); },
        columns: [["code", "Mã CTKM"], ["name", "Tên CTKM"], ["promotionType", "Loại", (r) => escapeHtml(t(promoTypeLabels[r.promotionType] || r.promotionType || "—"))], ["startDate", "Từ ngày"], ["endDate", "Đến ngày"], ["currency", "Tiền tệ"], ["rewardValue", "Giá trị thưởng", formatPromoReward], ["maxRegistrationsPerOutlet", "Suất/outlet"], ["isActive", "Trạng thái"]],
        actions: () => [
          { id: "detail", label: "Chi tiết" },
          { id: "audit", label: "Chatter" },
          ...(canRegisterPromo ? [{ id: "register", label: "Đăng ký outlet" }] : []),
          { id: "edit", label: "Sửa" },
          { id: "delete", label: "Xóa", danger: true }
        ],
        bulkDeleteUrl: "/api/dms/promotions",
        ...trashFilterOptions("promotions", load, "", view)
      });
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  // Phase 3c: form CTKM dài nên mở thành vùng làm việc trong trang thay cho popup; lỗi hiện tại field, dữ liệu giữ nguyên.
  async function openPromoForm(row = null) {
    const isEdit = Boolean(row);
    let prods;
    try {
      prods = await fetchAllProducts({ onlyTemplates: "false" });
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được danh mục sản phẩm."), "error");
    }
    if (!isViewActive(content)) return;
    const today = formatDateInput(new Date());
    const seedRules = normalizeArray(row?.ruleItems);
    const seedRewards = normalizeArray(row?.rewardItems).length
      ? normalizeArray(row?.rewardItems)
      : (row?.freeProductId ? [{ productId: row.freeProductId, quantity: row.freeQuantity ?? 1 }] : []);
    const promoTypeOptions = [
      ["DiscountPercent", "Giảm theo %"],
      ["DiscountAmount", "Giảm số tiền"],
      ["FreeGift", "Tặng sản phẩm"],
      ["PosmGift", "Tặng vật phẩm POSM"],
      ["FreeShipping", "Miễn phí giao hàng"],
      ["LoyaltyPoints", "Tích điểm thưởng"]
    ];
    const fieldError = (key) => `<small class="field-error-text" data-field-error="${key}" hidden></small>`;

    const workspace = openPageWorkspace(region, {
      title: isEdit ? `Cập nhật CTKM: ${row.name || row.code || ""}` : "Tạo CTKM",
      note: "Hỗ trợ CTKM nền mặc định, CTKM combo nhiều SKU, nhiều quà tặng & chatter kiểm toán.",
      bodyHtml: `<form id="promo-form" novalidate><div class="form-error" data-error-summary></div><div class="form-grid">
      <label class="field">Mã CTKM *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}>${fieldError("code")}</label>
      <label class="field">Tên CTKM *<input name="name" value="${escapeHtml(row?.name || "")}" required>${fieldError("name")}</label>
      <label class="field">Loại thưởng<select name="promotionType">${promoTypeOptions.map(([v, lbl]) => `<option value="${v}" ${(row?.promotionType || "DiscountPercent") === v ? "selected" : ""}>${escapeHtml(t(lbl))}</option>`).join("")}</select>${fieldError("promotionType")}</label>
      <label class="field">Tiền tệ *<select name="currency" required>${currencyOptionsHtml(row?.currency || "")}</select>${fieldError("currency")}</label>
      <label class="field">Giá trị thưởng<input name="rewardValue" type="number" step="any" min="0" value="${escapeHtml(row?.rewardValue ?? 0)}">${fieldError("rewardValue")}</label>
      <label class="field">Trần giảm tối đa<input name="maxDiscountAmount" type="number" step="any" min="0" value="${escapeHtml(row?.maxDiscountAmount ?? "")}" placeholder="Không giới hạn">${fieldError("maxDiscountAmount")}</label>
      <label class="field">Từ ngày *<input name="startDate" type="date" value="${escapeHtml((row?.startDate || today).slice(0, 10))}" required>${fieldError("startDate")}</label>
      <label class="field">Đến ngày *<input name="endDate" type="date" value="${escapeHtml((row?.endDate || today).slice(0, 10))}" required>${fieldError("endDate")}</label>
      <label class="field">Đơn tối thiểu<input name="minOrderAmount" type="number" step="any" min="0" value="${escapeHtml(row?.minOrderAmount ?? 0)}">${fieldError("minOrderAmount")}</label>
      <label class="field">Số suất tối đa / outlet<input name="maxRegistrationsPerOutlet" type="number" min="1" value="${escapeHtml(row?.maxRegistrationsPerOutlet ?? 1)}">${fieldError("maxRegistrationsPerOutlet")}</label>
      <label class="field">Vật phẩm POSM (nếu tặng POSM)<input name="posmItem" value="${escapeHtml(row?.posmItem || "")}" placeholder="VD: Standee / Kệ trưng bày / Ô dù">${fieldError("posmItem")}</label>
      <label class="field">Mô tả chương trình<input name="description" value="${escapeHtml(row?.description || "")}" placeholder="Mô tả ngắn gọn chương trình KM">${fieldError("description")}</label>
      <label class="field full">Điều kiện nâng cao (JSON — dành cho quản trị viên)<input name="conditionJson" value="${escapeHtml(row?.conditionJson || "{}")}" placeholder="Để trống {} nếu áp dụng cho tất cả. VD: {&quot;outletTypes&quot;:[&quot;Retail&quot;]}">${fieldError("conditionJson")}</label>
      <div class="field full"><div class="switch-grid">
        <label class="switch-card"><input type="checkbox" name="isBackgroundDefault" ${row?.isBackgroundDefault ? "checked" : ""}><div><strong>Áp dụng mặc định (nền)</strong><small>Tự động gắn vào đơn hàng, nhân viên không thể bỏ chọn</small></div></label>
        <label class="switch-card"><input type="checkbox" name="allowStacking" ${row?.allowStacking ? "checked" : ""}><div><strong>Cho phép gộp nhiều CTKM</strong><small>Có thể dùng đồng thời với các CTKM khác trên cùng đơn</small></div></label>
        <label class="switch-card"><input type="checkbox" name="isComboCondition" ${row?.isComboCondition ? "checked" : ""}><div><strong>Mua kèm combo (đủ tất cả SKU)</strong><small>Phải mua đủ mọi sản phẩm điều kiện bên dưới</small></div></label>
        <label class="switch-card"><input type="checkbox" name="multiplyByComboCount" ${row?.multiplyByComboCount ? "checked" : ""}><div><strong>Nhân thưởng theo số suất đạt</strong><small>VD: đạt 3 suất → nhận thưởng ×3 lần</small></div></label>
        <label class="switch-card"><input type="checkbox" name="requireRegistration" ${row?.requireRegistration ? "checked" : ""}><div><strong>Điểm bán phải đăng ký trước</strong><small>Chỉ outlet đã đăng ký suất mới được hưởng KM</small></div></label>
        <label class="switch-card"><input type="checkbox" name="isActive" ${row?.isActive !== false ? "checked" : ""}><div><strong>Đang kích hoạt</strong></div></label>
      </div></div>
    </div>
    <div class="field full field-no-tooltip">
      <div class="form-section-head"><strong class="field-label-text">${escapeHtml(t("Sản phẩm điều kiện (tùy chọn)"))}</strong><button type="button" class="button button-small" id="btn-add-prule">＋ ${escapeHtml(t("Thêm SKU điều kiện"))}</button></div>
      <p class="promo-rule-note">${escapeHtml(t("Tắt chế độ mua kèm combo: chỉ cần đạt một SKU; bật chế độ này: phải đạt tất cả SKU. Trong mỗi SKU, các ngưỡng số lượng và giá trị tiền phải đồng thời đạt; nhập 0 để bỏ qua ngưỡng tương ứng. Mỗi SKU cần có ít nhất một ngưỡng lớn hơn 0."))}</p>
      <div id="promo-rules-box" class="line-items-box"></div>${fieldError("ruleItems")}
    </div>
    <div class="field full field-no-tooltip">
      <div class="form-section-head"><strong class="field-label-text">${escapeHtml(t("Sản phẩm quà tặng (nếu FreeGift / tặng combo)"))}</strong><button type="button" class="button button-small" id="btn-add-preward">＋ ${escapeHtml(t("Thêm quà tặng"))}</button></div>
      <div id="promo-rewards-box" class="line-items-box"></div>${fieldError("rewardItems")}
    </div>
    <div class="modal-actions"><button class="button" type="button" data-workspace-close>Hủy</button><button class="button button-primary" type="submit">Lưu CTKM</button></div></form>`
    });
    if (!workspace) return;
    const ws = workspace.element;
    const form = $("#promo-form", ws);
    const ruleBox = $("#promo-rules-box", ws);
    const rewardBox = $("#promo-rewards-box", ws);
    const addRuleRow = (item = {}) => {
      const d = document.createElement("div");
      d.className = "line-item-row promo-rule-row";
      d.innerHTML = `<label class="promo-line-field"><span>${escapeHtml(t("SKU điều kiện"))}</span><select class="pr-prod">${selectOptionsHtml(prods, item.productId || "", "Chọn SKU điều kiện", "id", (p) => `${p.name} (${p.sku}${p.isCombo ? " · Combo" : ""})`)}</select></label>
        <label class="promo-line-field"><span>${escapeHtml(t("Số lượng mua tối thiểu"))}</span><input class="pr-qty" type="number" step="any" min="0" value="${escapeHtml(item.minQuantity ?? 1)}" placeholder="VD: 10"><small>${escapeHtml(t("Tính theo đơn vị tính của sản phẩm; nhập 0 để bỏ qua."))}</small></label>
        <label class="promo-line-field"><span>${escapeHtml(t("Giá trị mua tối thiểu"))}</span><input class="pr-amt" type="number" step="any" min="0" value="${escapeHtml(item.minAmount ?? 0)}" placeholder="VD: 100000"><small>${escapeHtml(t("Tính theo tổng tiền các dòng của SKU; nhập 0 để bỏ qua."))}</small></label>
        <button type="button" class="button button-small button-danger pr-del" aria-label="${escapeHtml(t("Xóa dòng"))}">×</button>`;
      d.querySelector(".pr-del").addEventListener("click", () => d.remove());
      ruleBox.appendChild(d);
    };
    const addRewardRow = (item = {}) => {
      const d = document.createElement("div");
      d.className = "line-item-row promo-reward-row";
      d.innerHTML = `<select class="prw-prod" aria-label="${escapeHtml(t("SKU / Combo tặng"))}">${selectOptionsHtml(prods, item.productId || "", "Chọn SKU / Combo tặng", "id", (p) => `${p.name} (${p.sku}${p.isCombo ? " · Combo" : ""})`)}</select>
        <label class="promo-line-field"><span>${escapeHtml(t("Số lượng quà tặng"))}</span><input class="prw-qty" type="number" step="any" min="0.01" value="${escapeHtml(item.quantity ?? 1)}" placeholder="VD: 1"><small>${escapeHtml(t("Theo đơn vị tính của sản phẩm."))}</small></label>
        <button type="button" class="button button-small button-danger prw-del" aria-label="${escapeHtml(t("Xóa dòng"))}">×</button>`;
      d.querySelector(".prw-del").addEventListener("click", () => d.remove());
      rewardBox.appendChild(d);
    };
    seedRules.forEach(addRuleRow);
    seedRewards.forEach(addRewardRow);
    $("#btn-add-prule", ws)?.addEventListener("click", () => addRuleRow({ minQuantity: 1, minAmount: 0 }));
    $("#btn-add-preward", ws)?.addEventListener("click", () => addRewardRow({ quantity: 1 }));

    let saving = false;
    form?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (saving) return;
      const f = form;
      clearFieldErrors(f);
      const ruleItems = [...ruleBox.children]
        .map((r) => ({
          productId: r.querySelector(".pr-prod").value,
          minQuantity: Number(r.querySelector(".pr-qty").value || 0),
          minAmount: Number(r.querySelector(".pr-amt").value || 0)
        }))
        .filter((x) => x.productId);
      const rewardItems = [...rewardBox.children]
        .map((r) => ({
          productId: r.querySelector(".prw-prod").value,
          quantity: Number(r.querySelector(".prw-qty").value || 0)
        }))
        .filter((x) => x.productId && x.quantity > 0);
      const body = {
        code: row?.code || f.code.value.trim(),
        name: f.name.value.trim(),
        description: f.description.value || null,
        promotionType: f.promotionType.value,
        currency: f.currency.value || getDefaultCurrencyCode(),
        rewardValue: Number(f.rewardValue.value || 0),
        maxDiscountAmount: f.maxDiscountAmount.value ? Number(f.maxDiscountAmount.value) : null,
        startDate: f.startDate.value,
        endDate: f.endDate.value,
        minOrderAmount: Number(f.minOrderAmount.value || 0),
        maxRegistrationsPerOutlet: Number(f.maxRegistrationsPerOutlet.value || 1),
        posmItem: f.posmItem.value || null,
        freeProductId: rewardItems.length === 1 ? rewardItems[0].productId : null,
        freeQuantity: rewardItems.length === 1 ? rewardItems[0].quantity : null,
        isBackgroundDefault: f.isBackgroundDefault.checked,
        allowStacking: f.allowStacking.checked,
        isComboCondition: f.isComboCondition.checked,
        multiplyByComboCount: f.multiplyByComboCount.checked,
        requireRegistration: f.requireRegistration.checked,
        isActive: f.isActive.checked,
        conditionJson: f.conditionJson.value.trim() || "{}",
        ruleItems,
        rewardItems
      };
      const errors = validatePromotionInput(body);
      if (Object.keys(errors).length) {
        showFieldErrors(f, errors);
        showErrorSummary(f, errors);
        return;
      }
      saving = true;
      try {
        await api(isEdit ? `/api/dms/promotions/${encodeURIComponent(row.id)}` : "/api/dms/promotions", { method: isEdit ? "PUT" : "POST", body });
        toast("Đã lưu CTKM.", "success");
        workspace.close();
        load();
      } catch (e) {
        showFormApiError(f, e);
      } finally {
        saving = false;
      }
    });
  }

  $("#btn-create-promo")?.addEventListener("click", () => openPromoForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = view.rows.find((x) => String(x.id) === String(id));
    if (rowAction === "detail" && row) {
      const rules = normalizeArray(row.ruleItems);
      const rewards = normalizeArray(row.rewardItems);
      const ruleHtml = rules.length
        ? `<div class="panel-header" style="margin:14px 0 8px"><h2>${escapeHtml(t("Sản phẩm điều kiện"))}</h2></div>${rules.map((r) => `<div class="detail-item" data-no-tooltip="1" style="margin-bottom:6px"><strong>${escapeHtml(r.name || r.productName || r.sku || r.productId)}</strong><small>SL tối thiểu: ${escapeHtml(String(r.minQuantity ?? 0))} · Tiền tối thiểu: ${escapeHtml(formatValue(r.minAmount ?? 0, "amount", row.currency))}</small></div>`).join("")}`
        : "";
      const rewardHtml = rewards.length
        ? `<div class="panel-header" style="margin:14px 0 8px"><h2>${escapeHtml(t("Quà tặng / phần thưởng"))}</h2></div>${rewards.map((rw) => `<div class="detail-item" data-no-tooltip="1" style="margin-bottom:6px"><strong>${escapeHtml(rw.name || rw.productName || rw.sku || rw.productId)}</strong><small>Số lượng tặng: ${escapeHtml(String(rw.quantity ?? 1))}</small></div>`).join("")}`
        : "";
      return showRecordDetailsModal(row, "Chi tiết CTKM", "PromotionProgram", `${ruleHtml}${rewardHtml}`, {
        permResource: "promotions",
        onEdit: () => { closeModal(); openPromoForm(row); }
      });
    }
    if (rowAction === "edit" && row) return openPromoForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa CTKM này?"))) return;
      try { await api(`/api/dms/promotions/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa CTKM.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "audit") {
      try {
        const logs = normalizeArray(await api(`/api/dms/promotions/${encodeURIComponent(id)}/audit`));
        if (!isViewActive(content)) return;
        showModal(`Lịch sử thay đổi CTKM: ${row?.name || ""}`, "Lịch sử chỉnh sửa từng trường.", logs.length
          ? logs.map((l) => `<div class="detail-item" data-no-tooltip="1" style="margin-bottom:8px"><strong>${escapeHtml(formatFieldLabel(l.fieldName))} · ${escapeHtml(l.actor)}</strong><small>${escapeHtml(formatValue(l.changedAt, "changedAt"))}</small><div style="font-size:13px;margin-top:4px">${escapeHtml(l.oldValue || "—")} → <strong>${escapeHtml(l.newValue || "—")}</strong></div></div>`).join("")
          : `<div class="empty-state">Chưa có thay đổi nào được ghi nhận.</div>`);
      } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
    }
    if (rowAction === "register") {
      let outlets;
      try {
        outlets = normalizeArray(await api("/api/dms/outlets?channel=GT&approvalStatus=Approved&page=1&pageSize=200")).filter((o) => o.approvalStatus !== "Draft");
      } catch (e) {
        if (!isAbortError(e)) toast(e.message, "error");
        return;
      }
      if (!isViewActive(content)) return;
      showModal(`Đăng ký suất CTKM: ${row?.name || ""}`, `Tối đa ${row?.maxRegistrationsPerOutlet || 1} suất/outlet.`, `<form id="regp-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
        <label class="field full">Điểm bán GT *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán GT")}</select><small class="field-error-text" data-field-error="outletId" hidden></small></label>
        <label class="field full">Số suất đăng ký *<input name="slots" type="number" min="1" value="1" required><small class="field-error-text" data-field-error="slots" hidden></small></label>
      </div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Đăng ký</button></div></form>`);
      $("#regp-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const f2 = ev2.currentTarget;
        const fd = new FormData(f2);
        clearFieldErrors(f2);
        const errors = {};
        if (!fd.get("outletId")) errors.outletId = t("Vui lòng chọn Điểm bán GT.");
        const maxSlots = Number(row?.maxRegistrationsPerOutlet || 1);
        const slots = Number(fd.get("slots"));
        if (!Number.isInteger(slots) || slots < 1 || slots > maxSlots) errors.slots = t(`Số suất phải từ 1 đến ${maxSlots}.`);
        if (Object.keys(errors).length) {
          showFieldErrors(f2, errors);
          showErrorSummary(f2, errors);
          return;
        }
        try {
          await api(`/api/dms/promotions/${encodeURIComponent(id)}/register`, { method: "POST", body: { outletId: fd.get("outletId"), slots } });
          closeModal(); toast("Đã đăng ký suất CTKM.", "success");
        } catch (e) { showFormApiError(f2, e); }
      });
    }
  });
  await load();
}

// 4. INVENTORY, RECEIPTS, WAREHOUSES, OPTIONAL LOT/DATE & MIN/MAX
async function renderInventoryWorkspace(content) {
  setBreadcrumbs("Kho & tồn kho");
  if (!["stock", "receipts", "warehouses", "lots", "minmax"].includes(state.tab)) state.tab = "stock";
  const tabs = [
    { label: "Tồn kho NPP", value: "stock" },
    { label: "Phiếu nhập sell-in", value: "receipts" },
    { label: "Kho & loại kho", value: "warehouses" },
    { label: "Lot/date & FEFO", value: "lots" },
    { label: "Min/max & cảnh báo", value: "minmax" }
  ];
  const dists = normalizeArray(await api("/api/dms/distributors").catch(() => []));
  if (!isViewActive(content)) return;
  if (!state.selectedDistributorId && dists.length) state.selectedDistributorId = dists[0].id;

  const topAction = state.tab === "stock"
    ? `<button class="button button-primary" id="btn-inv-export-convert" type="button">＋ Xuất kho (quy đổi ĐVT)</button>`
    : state.tab === "receipts"
    ? `<button class="button button-primary" id="btn-inv-create-rec" type="button">＋ Tạo phiếu nhập</button>`
    : state.tab === "warehouses"
      ? `<button class="button" id="btn-inv-create-wht" type="button">＋ Loại kho</button><button class="button button-primary" id="btn-inv-create-wh" type="button">＋ Tạo kho NPP</button>`
      : state.tab === "lots" && state.companySettings?.enableLotDateFefo
        ? `<button class="button button-primary" id="btn-inv-declare-lot" type="button">＋ Khai báo lot/date</button>`
        : state.tab === "minmax" && state.companySettings?.enableMinMaxStockAlert
          ? `<button class="button button-primary" id="btn-inv-create-rule" type="button">＋ Thêm ngưỡng min/max</button>` : "";

  content.innerHTML = `${pageHeading("Quản lý kho, nhập kho & module nâng cao", "Theo dõi tồn thực tế/giữ/khả dụng, nhập kho sell-in, lot/date FEFO và cảnh báo min/max.", topAction)}${renderTabs(tabs, state.tab)}<div id="inv-region">${loadingPanel()}</div>`;
  const region = $("#inv-region");

  if (state.tab === "stock") {
    if (!state.selectedDistributorId) {
      region.innerHTML = `<div class="panel"><div class="empty-state">Chưa có NPP để xem tồn kho.</div></div>`;
      return;
    }
    const [rows, comboStocks] = await Promise.all([
      api(`/api/dms/inventory?distributorId=${encodeURIComponent(state.selectedDistributorId)}`),
      api(`/api/dms/inventory/combos?distributorId=${encodeURIComponent(state.selectedDistributorId)}`).catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    state.pageData = normalizeArray(rows).map((r) => ({ ...r, id: r.id || `${r.warehouseId}::${r.productId}` }));
    region.innerHTML = `<div id="inv-stock-table"></div><div id="inv-combo-section" style="margin-top:18px"></div>`;
    const drawStock = () => {
      renderDataTable($("#inv-stock-table"), {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; drawStock(); cb(); },
        toolbarHtml: `<select id="inv-dist" class="filter-control">${selectOptionsHtml(dists, state.selectedDistributorId, null)}</select>`,
        columns: [["warehouseName", "Kho"], ["sku", "SKU"], ["name", "Sản phẩm"], ["unit", "ĐVT"], ["onHandQuantity", "Tồn thực tế"], ["reservedQuantity", "Đang giữ"], ["availableQuantity", "Khả dụng"], ["stockedAt", "Cập nhật"]],
        actions: [{ id: "adjust", label: "Điều chỉnh kiểm kê" }]
      });
      $("#inv-dist")?.addEventListener("change", (e) => { state.selectedDistributorId = e.target.value; renderInventoryWorkspace(content); });
    };
    drawStock();
    $("#btn-inv-export-convert")?.addEventListener("click", async () => {
      const [warehousesRes, convsRes] = await Promise.all([
        api(`/api/dms/warehouses?distributorId=${encodeURIComponent(state.selectedDistributorId)}`).catch(() => []),
        api("/api/dms/product-unit-conversions").catch(() => [])
      ]);
      if (!isViewActive(content)) return;
      const warehouses = normalizeArray(warehousesRes);
      const convs = normalizeArray(convsRes);
      const stockProducts = Array.from(new Map(state.pageData.map((s) => [s.productId, s])).values());
      if (!warehouses.length || !stockProducts.length) {
        return toast("Cần có kho và tồn kho sản phẩm để xuất kho quy đổi.", "error");
      }
      showModal("Xuất kho quy đổi ĐVT", "Tự động quy đổi số lượng xuất sang đơn vị lưu kho gốc của sản phẩm.", `<form id="export-convert-form"><div class="form-grid">
        <label class="field">Kho xuất *<select name="warehouseId" required>${selectOptionsHtml(warehouses, warehouses[0]?.id, null)}</select></label>
        <label class="field">Sản phẩm *<select name="productId" id="ec-prod" required>${selectOptionsHtml(stockProducts, stockProducts[0]?.productId, null, "productId", (p) => `${p.sku} · ${p.name} (Gốc: ${p.unit})`)}</select></label>
        <label class="field">Đơn vị xuất *<select name="exportUnit" id="ec-unit" required></select></label>
        <label class="field">Số lượng xuất *<input name="exportQuantity" id="ec-qty" type="number" step="any" min="0.0001" value="1" required></label>
        <div class="field full field-no-tooltip"><div id="ec-preview" class="badge"></div></div>
        <label class="field full">Lý do xuất kho<input name="reason" placeholder="Xuất bán / điều chuyển / xuất mẫu..."></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Xác nhận xuất kho</button></div></form>`);

      const syncUnits = () => {
        const pid = $("#ec-prod")?.value;
        const p = stockProducts.find((x) => String(x.productId) === String(pid));
        const pConvs = convs.filter((c) => String(c.productId) === String(pid));
        const unitOpts = [
          { unit: p?.unit || "Hộp", factor: 1, label: `${p?.unit || "Hộp"} (Gốc · 1:1)` },
          ...pConvs.map((c) => ({ unit: c.fromUnit, factor: Number(c.conversionFactor), label: `${c.fromUnit} (1 = ${c.conversionFactor} ${p?.unit || c.toUnit})` }))
        ];
        if ($("#ec-unit")) {
          $("#ec-unit").innerHTML = unitOpts.map((u) => `<option value="${escapeHtml(u.unit)}" data-factor="${u.factor}">${escapeHtml(u.label)}</option>`).join("");
        }
        syncPreview();
      };
      const syncPreview = () => {
        const pid = $("#ec-prod")?.value;
        const p = stockProducts.find((x) => String(x.productId) === String(pid));
        const opt = $("#ec-unit")?.selectedOptions?.[0];
        const factor = Number(opt?.dataset?.factor || 1);
        const qty = Number($("#ec-qty")?.value || 0);
        const baseQty = Math.round(qty * factor * 10000) / 10000;
        if ($("#ec-preview")) {
          $("#ec-preview").textContent = `Quy đổi trừ tồn kho: ${qty} ${$("#ec-unit")?.value || ""} = ${baseQty} ${p?.unit || ""}`;
        }
      };
      $("#ec-prod")?.addEventListener("change", syncUnits);
      $("#ec-unit")?.addEventListener("change", syncPreview);
      $("#ec-qty")?.addEventListener("input", syncPreview);
      syncUnits();

      $("#export-convert-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          const res = await api("/api/dms/warehouse/export-convert", {
            method: "POST",
            body: {
              warehouseId: fd.get("warehouseId"),
              productId: fd.get("productId"),
              exportUnit: fd.get("exportUnit"),
              exportQuantity: Number(fd.get("exportQuantity")),
              reason: fd.get("reason") || null
            }
          });
          closeModal();
          toast(`Đã xuất ${res.exportQuantity} ${res.exportUnit} (-${res.baseQuantityDeducted} ${res.baseUnit}).`, "success");
          renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    const combos = normalizeArray(comboStocks);
    if (combos.length) {
      $("#inv-combo-section").innerHTML = `<div class="panel"><div class="panel-header"><div><h2>${escapeHtml(t("Tồn khả dụng sản phẩm combo (Phantom BOM)"))}</h2><div class="panel-subtitle">${escapeHtml(t("Tính động theo tồn khả dụng của từng SKU thành phần; chưa bán chưa trừ kho."))}</div></div></div><div id="inv-combo-table"></div></div>`;
      renderDataTable($("#inv-combo-table"), {
        rows: combos,
        disableSearch: true,
        columns: [
          ["sku", "SKU"],
          ["name", "Tên combo"],
          ["unit", "ĐVT"],
          ["availableComboQuantity", "Khả dụng combo"],
          ["components", "Chi tiết thành phần", (r) => normalizeArray(r.components).map((c) => `${escapeHtml(c.sku)} (cần ${c.requiredPerCombo}, khả dụng ${c.availableQuantity} → ${c.possibleCombos} combo)`).join(" · ") || "—"]
        ]
      });
    }
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action='adjust']");
      if (!btn) return;
      const row = state.pageData.find((x) => String(x.id) === String(btn.dataset.id));
      if (!row) return;
      showModal(`Điều chỉnh tồn: ${row.name}`, `Kho: ${row.warehouseName} · Đang giữ: ${row.reservedQuantity}`, `<form id="adj-form"><div class="form-grid">
        <label class="field full">Số lượng thực tế mới (>= ${row.reservedQuantity}) *<input name="onHandQuantity" type="number" step="any" min="${row.reservedQuantity}" value="${row.onHandQuantity}" required></label>
        <label class="field full">Lý do kiểm kê *<textarea name="adjustmentNote" required placeholder="Nhập lý do điều chỉnh"></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Cập nhật tồn</button></div></form>`);
      $("#adj-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api("/api/dms/inventory", { method: "PUT", body: { warehouseId: row.warehouseId, productId: row.productId, onHandQuantity: Number(fd.get("onHandQuantity")), adjustmentNote: fd.get("adjustmentNote") } });
          closeModal(); toast("Đã điều chỉnh tồn kho.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  } else if (state.tab === "receipts") {
    const rows = normalizeArray(await api("/api/dms/inventory/receipts"));
    if (!isViewActive(content)) return;
    state.pageData = rows;
    const receiptSourceLabels = { Manual: "Nhập thủ công", Api: "Đồng bộ hệ thống" };
    const drawReceipts = () => renderDataTable(region, {
      rows: state.pageData, search: state.search,
      onSearch: (v, cb) => { state.search = v; drawReceipts(); cb(); },
      columns: [["source", "Nguồn", (r) => escapeHtml(t(receiptSourceLabels[r.source] || r.source || "—"))], ["sourceReference", "Mã tham chiếu"], ["status", "Trạng thái"], ["createdAt", "Ngày tạo"], ["postedAt", "Ngày ghi tăng"]],
      actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "Draft" ? [{ id: "post", label: "Ghi tăng tồn" }] : [])]
    });
    drawReceipts();
    $("#btn-inv-create-rec")?.addEventListener("click", async () => {
      const prods = normalizeArray(await api("/api/dms/products?onlyTemplates=false&onlyCombos=false").catch(() => []));
      if (!isViewActive(content)) return;
      const firstDist = dists[0]?.id || "";
      const whs = firstDist ? normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(firstDist)}`).catch(() => [])) : [];
      showModal("Tạo phiếu nhập kho sell-in", "Trạng thái nháp chưa cộng tồn cho tới khi bấm Ghi tăng tồn.", `<form id="rec-form"><div class="form-grid">
        <label class="field">NPP *<select name="distributorId" id="rf-dist" required>${selectOptionsHtml(dists, firstDist, "Chọn NPP")}</select></label>
        <label class="field">Kho nhập *<select name="warehouseId" id="rf-wh" required>${selectOptionsHtml(whs, "", "Chọn kho")}</select></label>
        <label class="field">Nguồn *<select name="source"><option value="Manual">Nhập thủ công</option><option value="Api">Đồng bộ hệ thống</option></select></label>
        <label class="field">Mã tham chiếu (bắt buộc nếu đồng bộ hệ thống)<input name="sourceReference"></label>
      </div>
      <div style="margin:12px 0 6px;display:flex;justify-content:space-between;align-items:center"><strong style="font-size:13px">Dòng sản phẩm nhập</strong><button type="button" class="button button-small" id="btn-add-rline">＋ Thêm dòng</button></div>
      <div id="rec-lines" class="line-items-box"></div>
      <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu phiếu</button></div></form>`, true);
      const box = $("#rec-lines");
      const addLine = () => {
        const d = document.createElement("div");
        d.className = "line-item-row cols-4";
        d.innerHTML = `<select class="rl-prod" required>${selectOptionsHtml(prods, "", "Chọn sản phẩm", "id", (p) => `${p.name} (${p.sku})`)}</select>
          <input class="rl-lot" placeholder="Số lô (tùy chọn)">
          <input class="rl-exp" type="date" title="Hạn sử dụng">
          <input class="rl-qty" type="number" step="any" min="0.01" value="1" required>
          <button type="button" class="button button-small button-danger rl-del">×</button>`;
        d.querySelector(".rl-del").addEventListener("click", () => {
          if (box.children.length <= 1) return toast("Phiếu nhập cần ít nhất một dòng sản phẩm.", "warning");
          d.remove();
        });
        box.appendChild(d);
      };
      addLine();
      $("#btn-add-rline").addEventListener("click", addLine);
      $("#rf-dist").addEventListener("change", async (e) => {
        const list = normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(e.target.value)}`).catch(() => []));
        $("#rf-wh").innerHTML = selectOptionsHtml(list, "", "Chọn kho");
      });
      $("#rec-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const lines = [...box.children].map((r) => ({
          productId: r.querySelector(".rl-prod").value,
          quantity: Number(r.querySelector(".rl-qty").value),
          lotNumber: r.querySelector(".rl-lot").value.trim() || null,
          expirationDate: r.querySelector(".rl-exp").value || null
        }));
        try {
          await api("/api/dms/inventory/receipts", { method: "POST", body: { distributorId: fd.get("distributorId"), warehouseId: fd.get("warehouseId"), source: fd.get("source"), sourceReference: fd.get("sourceReference") || null, lines } });
          closeModal(); toast("Đã tạo phiếu nhập.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    region.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = state.pageData.find((x) => String(x.id) === String(btn.dataset.id));
      if (btn.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết phiếu nhập kho", "StockReceipt");
      if (btn.dataset.rowAction === "post") {
        if (!confirm(t("Ghi nhận phiếu nhập này vào tồn kho?"))) return;
        try { await api(`/api/dms/inventory/receipts/${encodeURIComponent(btn.dataset.id)}/post`, { method: "POST", body: {} }); toast("Đã ghi tăng tồn kho.", "success"); renderInventoryWorkspace(content); }
        catch (e) { toast(e.message, "error"); }
      }
    });
  } else if (state.tab === "warehouses") {
    const [whs, types] = await Promise.all([
      state.selectedDistributorId ? api(`/api/dms/warehouses?distributorId=${encodeURIComponent(state.selectedDistributorId)}`).catch(() => []) : Promise.resolve([]),
      api("/api/dms/warehouse-types").catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    state.pageData = normalizeArray(whs);
    renderDataTable(region, {
      rows: state.pageData,
      toolbarHtml: `<select id="wh-dist" class="filter-control">${selectOptionsHtml(dists, state.selectedDistributorId, null)}</select><span class="cell-secondary">Loại kho hiện có: ${normalizeArray(types).map((t) => `${escapeHtml(t.name)} (${escapeHtml(t.code)})`).join(", ") || "Chưa có"}</span>`,
      columns: [["code", "Mã kho"], ["name", "Tên kho"], ["isDefault", "Kho mặc định"], ["allocationPriority", "Độ ưu tiên"], ["warehouseTypes", "Loại kho", (r) => (r.warehouseTypes || []).map((t) => escapeHtml(t.name)).join(", ") || "—"]]
    });
    $("#wh-dist")?.addEventListener("change", (e) => { state.selectedDistributorId = e.target.value; renderInventoryWorkspace(content); });
    $("#btn-inv-create-wht")?.addEventListener("click", () => {
      showModal("Thêm loại kho", "", `<form id="wht-form"><div class="form-grid"><label class="field">Mã loại *<input name="code" required></label><label class="field">Tên loại kho *<input name="name" required></label></div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#wht-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try { await api("/api/dms/warehouse-types", { method: "POST", body: Object.fromEntries(new FormData(ev.currentTarget)) }); closeModal(); toast("Đã tạo loại kho.", "success"); renderInventoryWorkspace(content); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    $("#btn-inv-create-wh")?.addEventListener("click", () => {
      showModal("Tạo kho NPP", "", `<form id="wh-form"><div class="form-grid">
        <label class="field">NPP *<select name="distributorId" required>${selectOptionsHtml(dists, state.selectedDistributorId, "Chọn NPP")}</select></label>
        <label class="field">Mã kho *<input name="code" required></label>
        <label class="field">Tên kho *<input name="name" required></label>
        <label class="field">Độ ưu tiên xuất<input name="allocationPriority" type="number" value="1"></label>
        <div class="field full"><label class="switch-card"><input type="checkbox" name="isDefault"><div><strong>Đặt làm kho mặc định</strong></div></label></div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#wh-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        try {
          await api("/api/dms/warehouses", { method: "POST", body: { distributorId: f.distributorId.value, code: f.code.value, name: f.name.value, isDefault: f.isDefault.checked, allocationPriority: Number(f.allocationPriority.value || 1), warehouseTypeIds: [] } });
          closeModal(); toast("Đã tạo kho.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  } else if (state.tab === "lots") {
    if (!state.companySettings?.enableLotDateFefo) {
      region.innerHTML = `<div class="panel"><div class="empty-state"><strong>Tính năng lô/hạn sử dụng &amp; FEFO đang tắt</strong>Vào mục <b>Quản trị hệ thống → Cấu hình công ty</b> và bật tùy chọn <b>Theo dõi lô/hạn sử dụng (FEFO)</b> để sử dụng.</div></div>`;
      return;
    }
    const whs = state.selectedDistributorId ? normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(state.selectedDistributorId)}`).catch(() => [])) : [];
    if (!isViewActive(content)) return;
    if (!state.selectedWarehouseId && whs.length) state.selectedWarehouseId = whs[0].id;
    const rows = state.selectedWarehouseId ? normalizeArray(await api(`/api/dms/inventory/lots?warehouseId=${encodeURIComponent(state.selectedWarehouseId)}`).catch(() => [])) : [];
    if (!isViewActive(content)) return;
    renderDataTable(region, {
      rows,
      toolbarHtml: `<select id="lot-dist" class="filter-control">${selectOptionsHtml(dists, state.selectedDistributorId, null)}</select><select id="lot-wh" class="filter-control">${selectOptionsHtml(whs, state.selectedWarehouseId, "Chọn kho")}</select>`,
      columns: [["sku", "SKU"], ["name", "Sản phẩm"], ["lotNumber", "Số lot"], ["productionDate", "NSX"], ["expirationDate", "HSD"], ["onHandQuantity", "Tồn lot"], ["remainingPercent", "% còn lại"], ["alertColor", "Cảnh báo"]]
    });
    $("#lot-dist")?.addEventListener("change", (e) => { state.selectedDistributorId = e.target.value; state.selectedWarehouseId = ""; renderInventoryWorkspace(content); });
    $("#lot-wh")?.addEventListener("change", (e) => { state.selectedWarehouseId = e.target.value; renderInventoryWorkspace(content); });
    $("#btn-inv-declare-lot")?.addEventListener("click", async () => {
      const prods = normalizeArray(await api("/api/dms/products?onlyTemplates=false&onlyCombos=false").catch(() => []));
      showModal("Khai báo / phân bổ lot & HSD", "Tổng số lượng các lot phải <= tồn hiện có của kho.", `<form id="lot-form"><div class="form-grid">
        <label class="field">Kho *<select name="warehouseId" required>${selectOptionsHtml(whs, state.selectedWarehouseId, "Chọn kho")}</select></label>
        <label class="field">Sản phẩm *<select name="productId" required>${selectOptionsHtml(prods, "", "Chọn SP", "id", (p) => `${p.name} (${p.sku})`)}</select></label>
        <label class="field">Số lot *<input name="lotNumber" required></label>
        <label class="field">Số lượng *<input name="quantity" type="number" step="any" min="0.01" required></label>
        <label class="field">Ngày sản xuất<input name="productionDate" type="date"></label>
        <label class="field">Hạn sử dụng *<input name="expirationDate" type="date" required></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu lot</button></div></form>`);
      $("#lot-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api("/api/dms/inventory/lots", { method: "PUT", body: { warehouseId: fd.get("warehouseId"), productId: fd.get("productId"), lines: [{ lotNumber: fd.get("lotNumber"), productionDate: fd.get("productionDate") || null, expirationDate: fd.get("expirationDate"), quantity: Number(fd.get("quantity")) }] } });
          closeModal(); toast("Đã khai báo lô.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  } else if (state.tab === "minmax") {
    if (!state.companySettings?.enableMinMaxStockAlert) {
      region.innerHTML = `<div class="panel"><div class="empty-state"><strong>Tính năng cảnh báo tồn kho tối thiểu/tối đa đang tắt</strong>Vào mục <b>Quản trị hệ thống → Cấu hình công ty</b> và bật tùy chọn <b>Cảnh báo tồn kho tối thiểu/tối đa</b> để sử dụng.</div></div>`;
      return;
    }
    const [rules, alerts] = await Promise.all([
      api("/api/dms/inventory/min-max-rules").catch(() => []),
      api("/api/dms/inventory/alerts").catch(() => ({ overMaxAlerts: [], missingRuleAlerts: [] }))
    ]);
    if (!isViewActive(content)) return;
    region.innerHTML = `<div class="stats-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:16px">
      <article class="stat-card"><div class="stat-top"><span>Vượt ngưỡng tối đa × 1.5</span></div><div class="stat-number">${(alerts.overMaxAlerts || []).length}</div></article>
      <article class="stat-card"><div class="stat-top"><span>SKU có tồn chưa cài mức tối thiểu</span></div><div class="stat-number">${(alerts.missingRuleAlerts || []).length}</div></article>
    </div><div id="mm-table"></div>`;
    const criterionLabels = { Quantity: "Theo số lượng", SkuAmount: "Theo giá trị sản phẩm", WarehouseValue: "Theo tổng giá trị kho" };
    renderDataTable($("#mm-table"), {
      rows: normalizeArray(rules),
      columns: [["criterionType", "Tiêu chí", (r) => escapeHtml(t(criterionLabels[r.criterionType] || r.criterionType || "—"))], ["minValue", "Tối thiểu"], ["maxValue", "Tối đa"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"], ["isActive", "Trạng thái"]]
    });
    $("#btn-inv-create-rule")?.addEventListener("click", async () => {
      const prods = normalizeArray(await api("/api/dms/products?onlyTemplates=false&onlyCombos=false").catch(() => []));
      if (!isViewActive(content)) return;
      const today = formatDateInput(new Date());
      showModal("Thêm ngưỡng tồn kho tối thiểu/tối đa", "", `<form id="mm-form"><div class="form-grid">
        <label class="field">NPP (để trống = tất cả)<select name="distributorId">${selectOptionsHtml(dists, "", "Tất cả NPP")}</select></label>
        <label class="field">Sản phẩm (để trống = tất cả)<select name="productId">${selectOptionsHtml(prods, "", "Tất cả SKU", "id", (p) => `${p.name} (${p.sku})`)}</select></label>
        <label class="field">Tiêu chí<select name="criterionType"><option value="Quantity">Theo số lượng</option><option value="SkuAmount">Theo giá trị sản phẩm</option><option value="WarehouseValue">Theo tổng giá trị kho</option></select></label>
        <label class="field">Từ ngày<input name="effectiveFrom" type="date" value="${today}" required></label>
        <label class="field">Mức tối thiểu *<input name="minValue" type="number" step="any" min="0" value="10" required></label>
        <label class="field">Mức tối đa *<input name="maxValue" type="number" step="any" min="0" value="100" required></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu ngưỡng</button></div></form>`);
      $("#mm-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api("/api/dms/inventory/min-max-rules", { method: "POST", body: { distributorId: fd.get("distributorId") || null, productId: fd.get("productId") || null, criterionType: fd.get("criterionType"), minValue: Number(fd.get("minValue")), maxValue: Number(fd.get("maxValue")), effectiveFrom: fd.get("effectiveFrom"), isActive: true } });
          closeModal(); toast("Đã lưu ngưỡng Min/Max.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  }
}

// 5. VISITS & MCP
async function renderVisitsWorkspace(content, pageId = "visits") {
  setBreadcrumbs("Viếng thăm & MCP");
  if (!["plans", "planned", "actual"].includes(state.tab)) {
    state.tab = pageId === "visit-plans" ? "plans" : "actual";
  }
  const tabs = [
    { label: "Kế hoạch MCP", value: "plans" },
    { label: "Lịch viếng thăm hôm nay / dự kiến", value: "planned" },
    { label: "Lượt viếng thăm GPS", value: "actual" }
  ];
  const btn = state.tab === "plans"
    ? (hasPermission("visit-plans", "create") ? `<button class="button button-primary" id="btn-create-mcp" type="button">＋ Tạo kế hoạch MCP</button>` : "")
    : state.tab === "actual"
      ? (hasPermission("visits", "create") ? `<button class="button button-primary" id="btn-checkin" type="button">＋ Check-in điểm bán</button>` : "") : "";
  content.innerHTML = `${pageHeading("Kế hoạch MCP & viếng thăm thị trường (GT & MT)", "Tính lịch viếng thăm động từ tuyến/MCP; chỉ ghi nhận khi nhân sự (SR hoặc SS+) thực sự check-in.", btn)}${renderTabs(tabs, state.tab)}<div id="visit-region">${loadingPanel()}</div>`;
  const region = $("#visit-region");

  if (state.tab === "plans") {
    const rows = normalizeArray(await api("/api/dms/visit-plans").catch(() => []));
    if (!isViewActive(content)) return;
    state.pageData = rows;
    const freqLabels = { Weekly: "Hàng tuần", Biweekly: "2 tuần/lần", Monthly: "Hàng tháng" };
    const drawPlans = () => renderDataTable(region, {
      rows: state.pageData, search: state.search,
      onSearch: (v, cb) => { state.search = v; drawPlans(); cb(); },
      columns: [["frequencyType", "Chu kỳ", (r) => escapeHtml(t(freqLabels[r.frequencyType] || r.frequencyType || "—"))], ["visitsPerPeriod", "Số lượt"], ["preferredDays", "Ngày ưu tiên"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"], ["isActive", "Trạng thái"]],
      actions: [{ id: "detail", label: "Chi tiết" }, { id: "deactivate", label: "Ngừng kế hoạch", danger: true }],
      bulkActions: [{
        id: "bulk-deactivate",
        label: "Ngừng kế hoạch",
        danger: true,
        onClick: async (selected) => {
          if (!confirm(t(`Ngừng ${selected.length} kế hoạch viếng thăm đã chọn?`))) return;
          let ok = 0;
          for (const item of selected) {
            try { await api(`/api/dms/visit-plans/${encodeURIComponent(item.id)}/deactivate`, { method: "POST", body: {} }); ok += 1; } catch {}
          }
          toast(t(`Đã ngừng ${ok}/${selected.length} kế hoạch.`), ok === selected.length ? "success" : "warning");
          renderVisitsWorkspace(content);
        }
      }]
    });
    drawPlans();
    $("#btn-create-mcp")?.addEventListener("click", async () => {
      const [outlets, emps] = await Promise.all([
        api("/api/dms/outlets?page=1&pageSize=200").catch(() => []),
        api("/api/dms/employees").catch(() => [])
      ]);
      if (!isViewActive(content)) return;
      const today = formatDateInput(new Date());
      showModal("Tạo kế hoạch MCP", "Hàng tuần / 2 tuần: chọn thứ trong tuần; hàng tháng: chọn ngày 1–28.", `<form id="mcp-form"><div class="form-grid">
        <label class="field">Điểm bán *<select name="outletId" required>${selectOptionsHtml(normalizeArray(outlets), "", "Chọn điểm bán", "id", (o) => `${o.name} (${o.channel})`)}</select></label>
        <label class="field">Nhân sự *<select name="employeeId" required>${selectOptionsHtml(normalizeArray(emps), "", "Chọn nhân sự", "id", (e) => `${e.fullName} (${e.businessChannel || ""})`)}</select></label>
        <label class="field">Chu kỳ *<select name="frequencyType" id="mcp-freq"><option value="Weekly">Hàng tuần</option><option value="Biweekly">2 tuần/lần</option><option value="Monthly">Hàng tháng</option></select></label>
        <div class="field full"><span>Ngày ưu tiên *</span><div id="mcp-days" class="variant-chip-group"></div></div>
        <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${today}" required></label>
        <label class="field">Đến ngày<input name="effectiveTo" type="date"></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu MCP</button></div></form>`);
      const syncMcpDays = () => {
        const freq = $("#mcp-freq").value;
        const dayBox = $("#mcp-days");
        const items = freq === "Monthly"
          ? Array.from({ length: 28 }, (_, i) => [i + 1, `Ngày ${i + 1}`])
          : [[1, "Thứ 2"], [2, "Thứ 3"], [3, "Thứ 4"], [4, "Thứ 5"], [5, "Thứ 6"], [6, "Thứ 7"], [0, "Chủ nhật"]];
        dayBox.innerHTML = items.map(([val, lbl]) => `<label class="variant-chip"><input type="checkbox" name="preferredDays" value="${val}" ${val === 1 ? "checked" : ""}><span>${escapeHtml(t(lbl))}</span></label>`).join("");
      };
      $("#mcp-freq").addEventListener("change", syncMcpDays);
      syncMcpDays();
      $("#mcp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const preferredDays = $$("input[name='preferredDays']:checked", $("#mcp-days")).map((o) => Number(o.value)).filter(Number.isFinite);
        if (!preferredDays.length) {
          $("#modal-error").textContent = t("Chọn ít nhất một ngày ưu tiên.");
          return;
        }
        try {
          await api("/api/dms/visit-plans", { method: "POST", body: { outletId: fd.get("outletId"), employeeId: fd.get("employeeId"), routeId: null, frequencyType: fd.get("frequencyType"), visitsPerPeriod: preferredDays.length, preferredDays, effectiveFrom: fd.get("effectiveFrom"), effectiveTo: fd.get("effectiveTo") || null } });
          closeModal(); toast("Đã tạo kế hoạch MCP.", "success"); renderVisitsWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết kế hoạch MCP", "OutletVisitPlan");
      if (btnEl.dataset.rowAction === "deactivate") {
        if (!confirm(t("Ngừng kế hoạch viếng thăm này?"))) return;
        try { await api(`/api/dms/visit-plans/${encodeURIComponent(btnEl.dataset.id)}/deactivate`, { method: "POST", body: {} }); toast("Đã ngừng kế hoạch.", "success"); renderVisitsWorkspace(content); }
        catch (e) { toast(e.message, "error"); }
      }
    });
  } else if (state.tab === "planned") {
    const todayStr = formatDateInput(new Date());
    const from = state.filters?.from || todayStr;
    const to = state.filters?.to || todayStr;
    const res = await api(`/api/dms/visits/planned?${new URLSearchParams({ from, to })}`).catch(() => ({ plannedVisits: [] }));
    if (!isViewActive(content)) return;
    const rows = normalizeArray(res.plannedVisits || []).map((r, idx) => ({ ...r, id: r.id || `${r.plannedFor}-${r.outletId}-${idx}` }));
    const openCheckInForPlanned = (plannedRow) => {
      showModal(`Check-in nhanh: ${plannedRow.outletName || ""}`, "Chỉ tạo bản ghi viếng thăm cho chính người check-in (SR đi tuyến hoặc SS+ đi tuyến cùng).", `<form id="ci-quick-form"><div class="form-grid">
        <label class="field">Vĩ độ *<input name="latitude" type="number" step="any" value="10.7769" required></label>
        <label class="field">Kinh độ *<input name="longitude" type="number" step="any" value="106.7009" required></label>
        <label class="field full">Mục đích viếng thăm<select name="visitPurpose">${staticOptionsHtml(VISIT_PURPOSE_OPTIONS, "Viếng thăm định kỳ")}</select></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Xác nhận check-in</button></div></form>`);
      $("#ci-quick-form")?.addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api("/api/dms/visits/check-in", {
            method: "POST",
            body: { outletId: plannedRow.outletId, latitude: Number(fd.get("latitude")), longitude: Number(fd.get("longitude")), visitPurpose: fd.get("visitPurpose") || null }
          });
          closeModal(); toast("Đã check-in điểm bán thành công.", "success"); renderVisitsWorkspace(content);
        } catch (err) { $("#modal-error").textContent = err.message; }
      });
    };
    const visitStatusLabels = { Planned: "Dự kiến", Visited: "Đã viếng thăm", Completed: "Hoàn thành", Missed: "Chưa viếng thăm" };
    renderDataTable(region, {
      rows,
      toolbarHtml: `<label class="field">Từ<input id="vp-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="vp-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><button class="button button-small" id="btn-vp-today" type="button">Hôm nay</button><button class="button button-small" id="btn-vp-load" type="button">Xem lịch</button>`,
      columns: [["plannedFor", "Ngày dự kiến"], ["employeeName", "Nhân sự phụ trách"], ["outletName", "Điểm bán"], ["channel", "Kênh"], ["source", "Nguồn"], ["visitStatus", "Trạng thái", (r) => statusBadge(r.visitStatus, t(visitStatusLabels[r.visitStatus] || r.visitStatus || "—"))], ["isCompleted", "Hoàn tất"]],
      actions: (r) => (!r.isCompleted ? [{ id: "quick-checkin", label: "Check-in" }] : [])
    });
    $("#btn-vp-today")?.addEventListener("click", () => { state.filters = { from: todayStr, to: todayStr }; renderVisitsWorkspace(content); });
    $("#btn-vp-load")?.addEventListener("click", () => { state.filters = { from: $("#vp-from").value, to: $("#vp-to").value }; renderVisitsWorkspace(content); });
    region.addEventListener("click", (ev) => {
      const btnEl = ev.target.closest("[data-row-action='quick-checkin']");
      if (!btnEl) return;
      const picked = rows.find((x, idx) => String(x.id || idx) === String(btnEl.dataset.id)) || rows.find((x) => String(x.outletId) === String(btnEl.dataset.id));
      if (picked) openCheckInForPlanned(picked);
    });
  } else {
    const rows = normalizeArray(await api("/api/dms/visits").catch(() => []));
    if (!isViewActive(content)) return;
    state.pageData = rows;
    const visitModeLabel = (m) => (m === "SupervisorVisit" || m === "SupervisorCoVisit") ? "Quản lý (SS+) đi tuyến" : "SR đi tuyến";
    const outcomeLabels = { WithOrder: "Có đơn hàng", WithoutOrder: "Không phát sinh đơn", Completed: "Hoàn thành", InProgress: "Đang viếng thăm" };
    const drawVisits = () => renderDataTable(region, {
      rows: state.pageData, search: state.search,
      onSearch: (v, cb) => { state.search = v; drawVisits(); cb(); },
      columns: [["employeeName", "Người viếng thăm"], ["visitMode", "Hình thức", (r) => escapeHtml(visitModeLabel(r.visitMode))], ["channel", "Kênh"], ["status", "Trạng thái"], ["visitOutcomeType", "Kết quả", (r) => escapeHtml(t(outcomeLabels[r.visitOutcomeType] || r.visitOutcomeType || "—"))], ["checkInAt", "Check-in"], ["checkOutAt", "Check-out"], ["distanceMeters", "Sai số GPS (m)"]],
      actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "InProgress" ? [{ id: "checkout", label: "Check-out" }] : [])]
    });
    drawVisits();

    $("#btn-checkin")?.addEventListener("click", async () => {
      const [outlets, emps] = await Promise.all([api("/api/dms/outlets?page=1&pageSize=200").catch(() => []), api("/api/dms/employees").catch(() => [])]);
      if (!isViewActive(content)) return;
      showModal("Check-in điểm bán GPS", `Bán kính cho phép: ${state.companySettings?.gpsRadiusMeters ?? 200}m · Thời gian viếng thăm tối thiểu: ${state.companySettings?.minTimeVisitMinutes ?? 0} phút.`, `<form id="ci-form"><div class="form-grid">
        <label class="field">Điểm bán *<select name="outletId" required>${selectOptionsHtml(normalizeArray(outlets), "", "Chọn điểm bán", "id", (o) => `${o.name} (${o.channel})`)}</select></label>
        <label class="field">Nhân sự<select name="employeeId">${selectOptionsHtml(normalizeArray(emps), state.user?.employeeId || "", "Mặc định bản thân", "id", (e) => e.fullName)}</select></label>
        <label class="field">Vĩ độ *<input name="latitude" type="number" step="any" value="10.7769" required></label>
        <label class="field">Kinh độ *<input name="longitude" type="number" step="any" value="106.7009" required></label>
        <label class="field full">Mục đích viếng thăm<select name="visitPurpose">${staticOptionsHtml(VISIT_PURPOSE_OPTIONS, "Viếng thăm định kỳ")}</select></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Check-in</button></div></form>`);
      $("#ci-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api("/api/dms/visits/check-in", { method: "POST", body: { outletId: fd.get("outletId"), employeeId: fd.get("employeeId") || null, latitude: Number(fd.get("latitude")), longitude: Number(fd.get("longitude")), visitPurpose: fd.get("visitPurpose") || null } });
          closeModal(); toast("Đã check-in thành công.", "success"); renderVisitsWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });

    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (!row) return;
      if (btnEl.dataset.rowAction === "detail") return showRecordDetailsModal(row, "Chi tiết lượt viếng thăm", "FieldVisit");
      if (btnEl.dataset.rowAction === "checkout") {
        const isMt = row.channel === "MT";
        const allOrders = isMt || !row.outletId
          ? []
          : normalizeArray(await api(`/api/dms/orders?orderType=SellOut&outletId=${encodeURIComponent(row.outletId)}&page=1&pageSize=100`).catch(() => []));
          if (!isViewActive(content)) return;
        const orders = allOrders.filter((o) => (!o.salesRepresentativeId || !row.employeeId || String(o.salesRepresentativeId) === String(row.employeeId)));
        showModal("Check-out viếng thăm", isMt ? "Kênh MT: không liên kết đơn hàng sell-out." : `Thời gian tối thiểu cấu hình: ${row.minTimeVisitMinutes} phút.`, `<form id="co-form"><div class="form-grid">
          <label class="field">Vĩ độ *<input name="latitude" type="number" step="any" value="${row.checkInLatitude}" required></label>
          <label class="field">Kinh độ *<input name="longitude" type="number" step="any" value="${row.checkInLongitude}" required></label>
          ${!isMt ? `<label class="field full">Liên kết đơn sell-out (chỉ GT)<select name="dmsOrderId">${selectOptionsHtml(orders, "", "Không có đơn", "id", (o) => `${o.orderNumber} (${formatValue(o.total, "total", o.currency)})`)}</select></label>` : ""}
          <label class="field full">Kết quả / ghi chú<textarea name="outcome" placeholder="Ghi nhận tình hình điểm bán, tồn kho, đối thủ..."></textarea></label>
        </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Check-out</button></div></form>`);
        $("#co-form").addEventListener("submit", async (ev2) => {
          ev2.preventDefault();
          const fd = new FormData(ev2.currentTarget);
          try {
            await api(`/api/dms/visits/${encodeURIComponent(row.id)}/check-out`, { method: "POST", body: { latitude: Number(fd.get("latitude")), longitude: Number(fd.get("longitude")), dmsOrderId: isMt ? null : (fd.get("dmsOrderId") || null), outcome: fd.get("outcome") || null } });
            closeModal(); toast("Đã check-out thành công.", "success"); renderVisitsWorkspace(content);
          } catch (e) { $("#modal-error").textContent = e.message; }
        });
      }
    });
  }
}

// 6. POSM (Fixed MaterialType & Note field names)
async function renderPosmPage(content) {
  setBreadcrumbs("POSM");
  content.innerHTML = `${pageHeading("Phủ điểm bán / POSM", "Theo dõi lắp đặt POSM tại điểm bán GT & MT.", hasPermission("posm", "create") ? `<button class="button button-primary" id="btn-create-posm" type="button">＋ Thêm vị trí POSM</button>` : "")}<div id="posm-region">${loadingPanel()}</div>`;
  const region = $("#posm-region");

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const qs = state.status ? `?status=${encodeURIComponent(state.status)}` : "";
      const rows = normalizeArray(await api(`/api/dms/posm${qs}`, { signal: loadTicket.signal }));
      if (!loadTicket.isCurrent()) return;
      state.pageData = rows;
      const posmStatusLabels = { Planned: "Dự kiến", Installed: "Đã lắp đặt", Removed: "Đã gỡ bỏ" };
      region.innerHTML = `<div class="table-panel" style="margin-bottom:14px"><div class="map-layout"><div class="map-placeholder"><div class="map-message">Vị trí hiển thị theo tọa độ điểm bán từ API (${rows.length} điểm POSM).</div>${rows.slice(0, 20).map((r, i) => {
        const lat = Number(r.latitude); const lng = Number(r.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
        const left = 10 + ((Math.abs(lng) * 13 + i * 19) % 80);
        const top = 10 + ((Math.abs(lat) * 17 + i * 23) % 75);
        return `<span class="map-marker" style="left:${left}%;top:${top}%" title="${escapeHtml(r.outletName)}"><span>•</span></span>`;
      }).join("")}</div><aside class="map-side"><h3>Điểm bán (${rows.length})</h3>${rows.slice(0, 8).map((r) => `<div class="map-list-item"><strong>${escapeHtml(r.outletName || "Điểm bán")} (${escapeHtml(r.channel || "")})</strong><small>${escapeHtml(r.materialType || "POSM")} · ${escapeHtml(t(posmStatusLabels[r.status] || r.status || "—"))}</small></div>`).join("") || `<div class="empty-state">Chưa có POSM.</div>`}</aside></div></div><div id="posm-table"></div>`;
      const drawPosm = () => {
        renderDataTable($("#posm-table"), {
          rows: state.pageData, search: state.search,
          onSearch: (v, cb) => { state.search = v; drawPosm(); cb(); },
          toolbarHtml: `<select id="posm-st" class="filter-control"><option value="">Tất cả trạng thái</option><option value="Planned" ${state.status === "Planned" ? "selected" : ""}>Dự kiến</option><option value="Installed" ${state.status === "Installed" ? "selected" : ""}>Đã lắp đặt</option><option value="Removed" ${state.status === "Removed" ? "selected" : ""}>Đã gỡ bỏ</option></select>`,
          columns: [["outletName", "Điểm bán"], ["channel", "Kênh"], ["materialType", "Loại vật phẩm"], ["status", "Trạng thái"], ["installedAt", "Ngày lắp"], ["note", "Ghi chú"]]
        });
        $("#posm-st")?.addEventListener("change", (e) => { state.status = e.target.value; load(); });
      };
      drawPosm();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  $("#btn-create-posm")?.addEventListener("click", async () => {
    const outlets = normalizeArray(await api("/api/dms/outlets?page=1&pageSize=200").catch(() => []));
    if (!isViewActive(content)) return;
    showModal("Thêm vị trí POSM", "", `<form id="posm-form"><div class="form-grid">
      <label class="field full">Điểm bán *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán", "id", (o) => `${o.name} (${o.channel})`)}</select></label>
      <label class="field">Loại vật phẩm *<select name="materialType" required>${staticOptionsHtml(POSM_MATERIAL_OPTIONS, "Kệ trưng bày")}</select></label>
      <label class="field">Trạng thái<select name="status"><option value="Planned">Dự kiến</option><option value="Installed">Đã lắp đặt</option><option value="Removed">Đã gỡ bỏ</option></select></label>
      <label class="field">Vĩ độ *<input name="latitude" type="number" step="any" value="10.7769" required></label>
      <label class="field">Kinh độ *<input name="longitude" type="number" step="any" value="106.7009" required></label>
      <label class="field">Ngày lắp đặt<input name="installedAt" type="datetime-local"></label>
      <label class="field">Link ảnh<input name="photoUrl"></label>
      <label class="field full">Ghi chú<textarea name="note"></textarea></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
    $("#posm-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try {
        await api("/api/dms/posm", { method: "POST", body: { outletId: fd.get("outletId"), materialType: fd.get("materialType"), status: fd.get("status"), latitude: Number(fd.get("latitude")), longitude: Number(fd.get("longitude")), installedAt: fd.get("installedAt") ? new Date(fd.get("installedAt")).toISOString() : null, photoUrl: fd.get("photoUrl") || null, note: fd.get("note") || null } });
        closeModal(); toast("Đã thêm vị trí POSM.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  });
  await load();
}
