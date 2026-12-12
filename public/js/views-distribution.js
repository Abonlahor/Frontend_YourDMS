import {
  $, $$, api, beginViewLoad, isViewActive, escapeHtml, formatDateInput, formatValue, getValue,
  hasPermission, isAbortError, isAdminUser, loadMasterDataSchema, normalizeArray, showModal, closeModal, state, statusBadge, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import { DMS_ROLE_OPTIONS, pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import {
  applyApiFieldErrors, bindChannelTargets, clearFieldErrors, customFieldColumns, customFieldDetailHtml, customFieldInputsHtml, isStandardFieldVisible,
  readCustomFieldValues, renderDataTable, selectOptionsHtml, showFieldErrors, showRecordDetailsModal, staticOptionsHtml, trashFilterOptions
} from "./ui-table.js";
import {
  bindCustomFieldFilterBar, channelDisplayConfig, channelSuffix, createActionGuard, customFieldFilterBarHtml, filterChannelColumns,
  openPageWorkspace, showErrorSummary, showLoadError
} from "./ui-table.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";
import { permAttr } from "./permission-guard.js";
import { bindDataTransferToolbar, dataTransferButtonsHtml } from "./data-transfer.js";
import { renderFieldForcePage } from "./views-field-force.js";

/** Ghi kết quả API danh sách (dạng phân trang `{ total, items }` hoặc mảng) vào state riêng của màn hình. */
export function applyListResult(view, res) {
  if (res && Array.isArray(res.items)) {
    view.rows = res.items;
    view.total = Number(res.total ?? res.items.length);
  } else {
    view.rows = normalizeArray(res);
    view.total = view.rows.length;
  }
  return view;
}

/** Lỗi bắt buộc nhập cho trường chuẩn: `{ code: "Mã NPP" }` → `{ code: "Vui lòng nhập Mã NPP." }` khi để trống. */
export function requiredFieldErrors(formData, requiredFields = {}) {
  const errors = {};
  for (const [name, label] of Object.entries(requiredFields)) {
    if (!String(formData.get(name) ?? "").trim()) errors[name] = `${t("Vui lòng nhập")} ${t(label)}.`;
  }
  return errors;
}

/** Lỗi khi lưu form: lỗi theo trường gắn tại field và vào khối tóm tắt; dữ liệu đã nhập được giữ nguyên. */
function showFormApiError(form, error) {
  if (applyApiFieldErrors(form, error)) showErrorSummary(form, error.data.errors);
  else showErrorSummary(form, {}, error?.message || t("Không lưu được dữ liệu."));
}

export async function renderDistributionPage(pageId, content) {
  if (pageId === "distributors") return renderDistributors(content);
  if (pageId === "chains") return renderChains(content);
  if (pageId === "territories") return renderTerritories(content);
  if (pageId === "routes") return renderRoutes(content);
  if (pageId === "outlets") return renderOutlets(content);
  // Phase 3f: Nhân sự & KPI, Chấm công & công tác chuyển sang views-field-force.js.
  if (pageId === "employees" || pageId === "attendance") return renderFieldForcePage(pageId, content);
}

export function computeOccupiedWardsMap(allTerritories, {
  excludingId = null,
  channel = "GT",
  chainId = null,
  effectiveFrom = "",
  effectiveTo = "",
  isActive = true
} = {}) {
  const map = new Map();
  if (!isActive) return map;
  const ch = String(channel || "GT").toUpperCase();
  const from = String(effectiveFrom || "").slice(0, 10);
  const to = String(effectiveTo || "").slice(0, 10);

  for (const terr of allTerritories || []) {
    if (!terr || terr.level !== "Địa bàn" || terr.isActive === false) continue;
    if (excludingId && String(terr.id) === String(excludingId)) continue;
    if (String(terr.channel || "").toUpperCase() !== ch) continue;
    if (ch === "MT" && String(terr.chainId || "") !== String(chainId || "")) continue;

    const tFrom = String(terr.effectiveFrom || "").slice(0, 10);
    const tTo = String(terr.effectiveTo || "").slice(0, 10);
    if (tTo && from && tTo < from) continue;
    if (to && tFrom && tFrom > to) continue;

    const codes = Array.isArray(terr.wardCodes) && terr.wardCodes.length
      ? terr.wardCodes
      : (terr.wardCode ? [terr.wardCode] : []);
    for (const c of codes) {
      if (c && !map.has(String(c))) {
        map.set(String(c), { territoryName: terr.name || terr.code, territoryCode: terr.code });
      }
    }
  }
  return map;
}

export function bindProvinceWardMultiSelect(provEl, boxEl, initialProvinceCode = "", initialWardCodes = [], fetchFn = api, getConflictsFn = null) {
  if (!provEl || !boxEl) return { refreshConflicts() {} };
  let requestSeq = 0;
  let cachedWards = [];
  const selectedSet = new Set((initialWardCodes || []).map((c) => String(c)));

  const renderCheckboxes = () => {
    const conflicts = getConflictsFn?.() || new Map();
    if (!cachedWards.length) {
      const code = String(provEl.value || "").trim();
      boxEl.innerHTML = `<div class="empty-state">${escapeHtml(t(code ? "Chưa có dữ liệu phường/xã cho tỉnh này" : "Chọn tỉnh/thành trước"))}</div>`;
      return;
    }
    const conflictedCount = cachedWards.filter((w) => conflicts.has(String(w.code))).length;
    const notice = conflictedCount > 0
      ? `<div style="margin-bottom:8px;font-size:12px;color:var(--orange,#d97706)">${escapeHtml(t("Các phường/xã đang thuộc địa bàn khác trong cùng hiệu lực sẽ bị khóa và không thể chọn."))}</div>`
      : "";
    boxEl.innerHTML = `${notice}<div class="switch-grid">${cachedWards.map((w) => {
      const conflict = conflicts.get(String(w.code));
      const checked = !conflict && selectedSet.has(String(w.code));
      const subText = conflict
        ? `<small style="color:var(--red,#dc2626)">${escapeHtml(t("Đã thuộc"))}: ${escapeHtml(conflict.territoryName)}</small>`
        : (w.districtName ? `<small>${escapeHtml(w.districtName)}</small>` : "");
      return `<label class="switch-card${conflict ? " is-disabled" : ""}"><input type="checkbox" name="wardCodes" value="${escapeHtml(w.code)}" data-ward-name="${escapeHtml(w.name)}" ${checked ? "checked" : ""} ${conflict ? "disabled" : ""}><div><strong>${escapeHtml(w.name)}</strong>${subText}</div></label>`;
    }).join("")}</div>`;
  };

  boxEl.addEventListener?.("change", (ev) => {
    const chk = ev.target;
    if (chk?.name === "wardCodes") {
      if (chk.checked) selectedSet.add(String(chk.value));
      else selectedSet.delete(String(chk.value));
    }
  });

  const loadWards = async (code, preserveSelection = false) => {
    const seq = ++requestSeq;
    const normalizedCode = String(code || "").trim();
    if (!preserveSelection) selectedSet.clear();
    cachedWards = [];
    if (!normalizedCode) {
      boxEl.innerHTML = `<div class="empty-state">${escapeHtml(t("Chọn tỉnh/thành trước"))}</div>`;
      return;
    }
    boxEl.innerHTML = `<div class="empty-state">${escapeHtml(t("Đang tải phường/xã..."))}</div>`;
    const wards = normalizeArray(await fetchFn(`/api/dms/master/wards?provinceCode=${encodeURIComponent(normalizedCode)}`).catch(() => []));
    if (seq !== requestSeq) return;
    cachedWards = wards;
    renderCheckboxes();
  };
  provEl.addEventListener("change", (e) => loadWards(e.target.value, false));
  const ready = loadWards(initialProvinceCode || provEl.value || "", true);
  ready.refreshConflicts = () => renderCheckboxes();
  return ready;
}

export function bindProvinceWardSelect(provEl, wardEl, initialProvinceCode = "", initialWardCode = "", fetchFn = api) {
  if (!provEl || !wardEl) return;
  let requestSeq = 0;
  const loadWards = async (code, selectedWard = "") => {
    const seq = ++requestSeq;
    const normalizedCode = String(code || "").trim();
    if (!normalizedCode) {
      wardEl.innerHTML = `<option value="">${escapeHtml(t("Chọn tỉnh/thành trước"))}</option>`;
      wardEl.value = "";
      wardEl.disabled = true;
      return;
    }
    wardEl.disabled = true;
    wardEl.value = "";
    wardEl.innerHTML = `<option value="">${escapeHtml(t("Đang tải phường/xã..."))}</option>`;
    const wards = normalizeArray(await fetchFn(`/api/dms/master/wards?provinceCode=${encodeURIComponent(normalizedCode)}`).catch(() => []));
    if (seq !== requestSeq) return;
    if (!wards.length) {
      wardEl.innerHTML = `<option value="">${escapeHtml(t("Chưa có dữ liệu phường/xã cho tỉnh này"))}</option>`;
      wardEl.value = "";
      wardEl.disabled = true;
      return;
    }
    wardEl.innerHTML = selectOptionsHtml(wards, selectedWard, "Chọn phường/xã", "code", (w) => w.districtName ? `${w.name} (${w.districtName})` : w.name);
    wardEl.value = selectedWard && wards.some((w) => String(w.code) === String(selectedWard)) ? String(selectedWard) : "";
    wardEl.disabled = false;
  };
  provEl.addEventListener("change", (e) => loadWards(e.target.value, ""));
  return loadWards(initialProvinceCode || provEl.value || "", initialWardCode);
}

// 1. DISTRIBUTORS & COVERAGE
async function renderDistributors(content) {
  setBreadcrumbs("Nhà phân phối");
  // Phase 3b: trang, tìm kiếm, sắp xếp, bộ lọc và dữ liệu thuộc state riêng của màn hình NPP.
  const view = getViewState("distributors", { filters: { showDeleted: false } });
  content.innerHTML = `${pageHeading("Nhà phân phối", "Quản lý NPP và vùng phủ địa bàn (1 địa bàn = 1 NPP).", `<button class="button button-primary" id="btn-create-dist" type="button" ${permAttr("distributors", "create")} data-write-action>＋ Thêm NPP</button>`)}<div id="dist-region">${loadingPanel()}</div>`;
  const region = $("#dist-region");
  const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

  // Chỉ dùng bảng (không có Card Grid switcher)
  function draw() {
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
      columns: [
        ["code", "Mã NPP"], ["name", "Tên NPP"], ["taxNumber", "Mã số thuế"],
        ["province", "Tỉnh/thành"], ["ward", "Phường/xã"], ["address", "Địa chỉ"], ["status", "Trạng thái"]
      ],
      actions: [
        { id: "detail", label: "Chi tiết" },
        { id: "edit", label: "Sửa" },
        { id: "coverage", label: "Vùng phủ địa bàn" },
        { id: "delete", label: "Xóa", danger: true }
      ],
      bulkDeleteUrl: "/api/dms/distributors",
      ...trashFilterOptions("distributors", load, "distributors", view)
    });
  }

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const params = buildListQuery(view);
      const res = await api(withDeletedQuery(`/api/dms/distributors?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  async function openDistForm(row = null) {
    const isEdit = Boolean(row);
    const provs = normalizeArray(await api("/api/dms/master/provinces").catch(() => []));
    if (!isViewActive(content)) return;
    showModal(isEdit ? "Cập nhật nhà phân phối" : "Thêm nhà phân phối", isEdit ? "Cập nhật thông tin NPP thuộc công ty hiện tại." : "Tạo NPP mới thuộc công ty hiện tại.", `<form id="dist-form" novalidate><div class="form-grid">
      <label class="field">Mã NPP *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}><small class="field-error-text" data-field-error="code" hidden></small></label>
      <label class="field">Tên NPP *<input name="name" value="${escapeHtml(row?.name || "")}" required><small class="field-error-text" data-field-error="name" hidden></small></label>
      <label class="field">Mã số thuế<input name="taxNumber" value="${escapeHtml(row?.taxNumber || "")}"><small class="field-error-text" data-field-error="taxNumber" hidden></small></label>
      <label class="field">Trạng thái<select name="status"><option value="Active" ${(row?.status || "Active") === "Active" ? "selected" : ""}>Đang hoạt động</option><option value="Inactive" ${row?.status === "Inactive" ? "selected" : ""}>Ngưng hoạt động</option></select></label>
      <label class="field">Tỉnh/thành (mới)<select name="provinceCode" id="df-prov">${selectOptionsHtml(provs, row?.provinceCode || "", "Chọn tỉnh/thành", "code", (p) => p.name)}</select></label>
      <label class="field">Phường/xã (mới)<select name="wardCode" id="df-ward" disabled><option value="">Chọn tỉnh/thành trước</option></select></label>
      <label class="field full">Địa chỉ chi tiết<input name="address" value="${escapeHtml(row?.address || "")}" placeholder="Số nhà, tên đường..."></label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);
    bindProvinceWardSelect($("#df-prov"), $("#df-ward"), row?.provinceCode || "", row?.wardCode || "");
    $("#dist-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      clearFieldErrors(form);
      showErrorSummary(form);
      const fd = new FormData(form);
      const requiredErrors = requiredFieldErrors(fd, isEdit ? { name: "Tên NPP" } : { code: "Mã NPP", name: "Tên NPP" });
      if (showFieldErrors(form, requiredErrors)) { showErrorSummary(form, requiredErrors); return; }
      const provOpt = (form.elements?.provinceCode || $("#df-prov"))?.selectedOptions?.[0];
      const wardOpt = (form.elements?.wardCode || $("#df-ward"))?.selectedOptions?.[0];
      const body = {
        code: row?.code || fd.get("code"),
        name: fd.get("name"),
        taxNumber: fd.get("taxNumber") || null,
        status: fd.get("status") || "Active",
        provinceCode: fd.get("provinceCode") || null,
        wardCode: fd.get("wardCode") || null,
        province: provOpt?.value ? provOpt.text : null,
        ward: wardOpt?.value ? wardOpt.text : null,
        address: fd.get("address") || null
      };
      try {
        await api(isEdit ? `/api/dms/distributors/${encodeURIComponent(row.id)}` : "/api/dms/distributors", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast(isEdit ? "Đã cập nhật nhà phân phối." : "Đã thêm nhà phân phối.", "success"); load();
      } catch (err) { showFormApiError(form, err); }
    });
  }

  $("#btn-create-dist")?.addEventListener("click", () => openDistForm());

  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = findRow(id);
    if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết nhà phân phối", "Distributor", "", { onEdit: () => openDistForm(row), permResource: "distributors" });
    if (rowAction === "edit" && row) return openDistForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa nhà phân phối này?"))) return;
      try { await api(`/api/dms/distributors/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa NPP.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "coverage") {
      try {
        const [allTerritories, current] = await Promise.all([
          api("/api/dms/territories?channel=GT"),
          api(`/api/dms/distributors/${encodeURIComponent(id)}/coverage`)
        ]);
        if (!isViewActive(content)) return;
        const selectedIds = new Set(normalizeArray(current).map((x) => String(x.territoryId)));
        const gtTerritories = normalizeArray(allTerritories);
        showModal("Vùng phủ địa bàn", `NPP: ${row?.name || ""}`, `<form id="cov-form"><div class="switch-grid">${gtTerritories.map((t) =>
          `<label class="switch-card"><input type="checkbox" name="territoryIds" value="${escapeHtml(t.id)}" ${selectedIds.has(String(t.id)) ? "checked" : ""}><div><strong>${escapeHtml(t.name)}</strong><small>${escapeHtml(t.level)} · ${escapeHtml(t.code)}</small></div></label>`
        ).join("") || `<div class="empty-state">Chưa có địa bàn GT.</div>`}</div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu vùng phủ</button></div></form>`, true);
        $("#cov-form").addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const territoryIds = $$("#cov-form input[name='territoryIds']:checked").map((el) => el.value);
          try {
            await api(`/api/dms/distributors/${encodeURIComponent(id)}/coverage`, { method: "PUT", body: { territoryIds } });
            closeModal(); toast("Đã cập nhật vùng phủ NPP.", "success");
          } catch (e) { $("#modal-error").textContent = e.message; }
        });
      } catch (e) { toast(e.message, "error"); }
    }
  });

  await load();
}

// 2. MT CHAINS
async function renderChains(content) {
  setBreadcrumbs("Hệ thống chuỗi");
  // Phase 3b: state riêng của màn hình Hệ thống chuỗi.
  const view = getViewState("chains", { filters: { showDeleted: false } });
  content.innerHTML = `${pageHeading("Hệ thống chuỗi (MT chain)", "Chuỗi bán lẻ hiện đại thuộc kênh MT (siêu thị, CVS, chuỗi bách hóa). Không dùng cho kênh GT.", `<button class="button button-primary" id="btn-create-chain" type="button" ${permAttr("chains", "create")} data-write-action>＋ Thêm chuỗi</button>`)}<div id="chain-region">${loadingPanel()}</div>`;
  const region = $("#chain-region");

  function draw() {
    renderDataTable(region, {
      rows: view.rows, viewState: view, search: view.search,
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; load(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; load(); },
      onSortChange: () => { view.pageNumber = 1; load(); },
      columns: [["code", "Mã chuỗi"], ["name", "Tên chuỗi"], ["channel", "Kênh"], ["isActive", "Trạng thái"]],
      actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
      bulkDeleteUrl: "/api/dms/chains",
      ...trashFilterOptions("chains", load, "chains", view)
    });
  }

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const params = buildListQuery(view);
      const res = await api(withDeletedQuery(`/api/dms/chains?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  function openChainForm(row = null) {
    const isEdit = Boolean(row);
    showModal(isEdit ? "Cập nhật chuỗi" : "Thêm chuỗi", "Kênh mặc định cố định là MT.", `<form id="chain-form" novalidate><div class="form-grid">
      <label class="field">Mã chuỗi *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}><small class="field-error-text" data-field-error="code" hidden></small></label>
      <label class="field">Tên chuỗi *<input name="name" value="${escapeHtml(row?.name || "")}" required><small class="field-error-text" data-field-error="name" hidden></small></label>
      <label class="field">Trạng thái<select name="isActive"><option value="true" ${row?.isActive !== false ? "selected" : ""}>Đang bật</option><option value="false" ${row?.isActive === false ? "selected" : ""}>Đã tắt</option></select></label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
    $("#chain-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      clearFieldErrors(form);
      showErrorSummary(form);
      const fd = new FormData(form);
      const requiredErrors = requiredFieldErrors(fd, isEdit ? { name: "Tên chuỗi" } : { code: "Mã chuỗi", name: "Tên chuỗi" });
      if (showFieldErrors(form, requiredErrors)) { showErrorSummary(form, requiredErrors); return; }
      const body = { code: row?.code || fd.get("code"), name: fd.get("name"), channel: "MT", isActive: fd.get("isActive") === "true" };
      try {
        await api(isEdit ? `/api/dms/chains/${encodeURIComponent(row.id)}` : "/api/dms/chains", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu chuỗi.", "success"); load();
      } catch (e) { showFormApiError(form, e); }
    });
  }

  $("#btn-create-chain")?.addEventListener("click", () => openChainForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = view.rows.find((x) => String(x.id) === String(id));
    if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết chuỗi", "Chain", "", { onEdit: () => openChainForm(row), permResource: "chains" });
    if (rowAction === "edit" && row) return openChainForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa chuỗi này?"))) return;
      try { await api(`/api/dms/chains/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa chuỗi.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
  });
  await load();
}

// Phase 3f: kiểm tra form và cấu hình hiển thị Kênh cho màn Địa bàn, Tuyến
export const TERRITORY_TABS = Object.freeze(["Vùng", "Miền", "Địa bàn", "ward-assignments"]);

const fieldError = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;

/** Tải cấu hình hiện/ẩn Kênh, Chuỗi theo schema điểm bán; lỗi hoặc chưa có ngữ cảnh thì hiện như cũ. */
async function fetchChannelConfig(signal) {
  try {
    return channelDisplayConfig(await loadMasterDataSchema("outlet", signal ? { signal } : {}));
  } catch {
    return channelDisplayConfig(null);
  }
}

/**
 * Kiểm tra form địa bàn (Phase 3f): tên, cấp cha (Miền, Địa bàn), hiệu lực, chuỗi cho Vùng kênh MT,
 * NPP cho Địa bàn kênh GT, tỉnh/thành và ít nhất một phường/xã cho Địa bàn. Lỗi theo key trường của form.
 */
export function validateTerritoryInput(body = {}, { level = "Vùng", requireChain = true } = {}) {
  const errors = {};
  if (!String(body.name || "").trim()) errors.name = t("Vui lòng nhập tên.");
  if (level !== "Vùng" && !body.parentId) errors.parentId = t("Vui lòng chọn cấp cha.");
  if (!body.effectiveFrom) errors.effectiveFrom = t("Vui lòng chọn ngày hiệu lực.");
  if (body.effectiveFrom && body.effectiveTo && String(body.effectiveTo) < String(body.effectiveFrom)) errors.effectiveTo = t("Đến ngày phải sau hoặc bằng từ ngày.");
  if (requireChain && level === "Vùng" && body.channel === "MT" && !body.chainId) errors.chainId = t("Vùng kênh MT cần chọn hệ thống chuỗi.");
  if (level === "Địa bàn") {
    if (body.channel === "GT" && !body.distributorId) errors.distributorId = t("Vui lòng chọn nhà phân phối.");
    if (!body.provinceCode) errors.provinceCode = t("Vui lòng chọn tỉnh/thành.");
    if (!normalizeArray(body.wardCodes).length) errors.wardCodes = t("Vui lòng chọn ít nhất 1 phường/xã cho địa bàn.");
  }
  return errors;
}

/** Kiểm tra form tuyến bán hàng (Phase 3f). */
export function validateRouteInput(body = {}) {
  const errors = {};
  if (!String(body.name || "").trim()) errors.name = t("Vui lòng nhập tên tuyến.");
  if (!body.territoryId) errors.territoryId = t("Vui lòng chọn địa bàn.");
  if (body.allowedGpsRadiusMeters !== null && body.allowedGpsRadiusMeters !== undefined
    && (!Number.isFinite(Number(body.allowedGpsRadiusMeters)) || Number(body.allowedGpsRadiusMeters) < 0)) {
    errors.allowedGpsRadiusMeters = t("Sai số GPS phải là số không âm.");
  }
  if (body.effectiveFrom && body.effectiveTo && String(body.effectiveTo) < String(body.effectiveFrom)) errors.effectiveTo = t("Đến ngày phải sau hoặc bằng từ ngày.");
  return errors;
}

// 3. TERRITORIES (Vùng / Miền / Địa bàn + phân công phường)
async function renderTerritories(content) {
  setBreadcrumbs("Địa bàn (vùng / miền / địa bàn)");
  const tabs = [
    { label: "Vùng", value: "Vùng" },
    { label: "Miền", value: "Miền" },
    { label: "Địa bàn", value: "Địa bàn" },
    { label: "Phân công phường (NV)", value: "ward-assignments" }
  ];
  if (!TERRITORY_TABS.includes(state.territoryTab)) state.territoryTab = "Vùng";
  const level = state.territoryTab;
  const isWardAssignTab = level === "ward-assignments";
  // Phase 3f: mỗi tab một state riêng (tìm kiếm, sắp xếp, thùng rác), không dùng state dùng chung.
  const view = getViewState(isWardAssignTab ? "ward-assignments" : `territories:${level}`, { filters: { showDeleted: false } });
  const actionGuard = createActionGuard();
  const createButton = isWardAssignTab
    ? `<button class="button button-primary" id="btn-create-terr" type="button" ${permAttr("territories", "update")} data-write-action>＋ ${escapeHtml(t("Phân công phường cho nhân viên"))}</button>`
    : `<button class="button button-primary" id="btn-create-terr" type="button" ${permAttr("territories", "create")} data-write-action>＋ ${escapeHtml(t(`Thêm ${level.toLowerCase()}`))}</button>`;
  content.innerHTML = `${pageHeading("Cây địa bàn 3 cấp & phân công phường", "Vùng → Miền → Địa bàn. Mỗi địa bàn gắn một nhà phân phối hoặc hệ thống chuỗi; phân công phường cho nhân viên chỉ chọn từ các phường của nhà phân phối.", createButton)}${renderTabs(tabs, level)}<div id="terr-region">${loadingPanel()}</div>`;
  const region = $("#terr-region");
  let allTerritories = [];
  let channelConfig = channelDisplayConfig(null);
  const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));
  const terrLabel = (x) => `${x.name}${channelSuffix(x.channel, channelConfig)}`;

  function drawWardAssignments() {
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "territories",
      onSearch: (v, cb) => { view.search = v; drawWardAssignments(); cb(); },
      columns: [
        ["distributorName", "Nhà phân phối"], ["employeeName", "Nhân viên"], ["provinceName", "Tỉnh/thành"],
        ["wardName", "Phường/xã"], ["wardCode", "Mã phường"], ["salesAreaName", "Địa bàn bán hàng"], ["isActive", "Trạng thái"]
      ],
      actions: [{ id: "delete-wa", label: "Gỡ phân công", danger: true }],
      bulkDeleteUrl: "/api/dms/ward-assignments",
      ...trashFilterOptions("ward-assignments", load, "territories", view)
    });
  }

  function drawTerritories() {
    const columns = level === "Địa bàn"
      ? [["code", "Mã"], ["name", "Tên địa bàn"], ["channel", "Kênh"], ["province", "Tỉnh/thành"], ["ward", "Phường/xã"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"]]
      : [["code", "Mã"], ["name", "Tên"], ["channel", "Kênh"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]];
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "territories",
      onSearch: (v, cb) => { view.search = v; drawTerritories(); cb(); },
      columns: filterChannelColumns(columns, channelConfig),
      actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
      bulkDeleteUrl: "/api/dms/territories",
      ...trashFilterOptions("territories", load, "territories", view)
    });
  }

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const [all, config] = await Promise.all([
        api("/api/dms/territories", { signal: loadTicket.signal }),
        fetchChannelConfig(loadTicket.signal)
      ]);
      if (!loadTicket.isCurrent()) return;
      allTerritories = normalizeArray(all);
      channelConfig = config;
      if (isWardAssignTab) {
        const waRows = await api(withDeletedQuery("/api/dms/ward-assignments", Boolean(view.filters.showDeleted)), { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyListResult(view, waRows);
        drawWardAssignments();
        return;
      }
      const terrList = view.filters.showDeleted
        ? normalizeArray(await api("/api/dms/territories?onlyDeleted=true", { signal: loadTicket.signal }))
        : allTerritories;
      if (!loadTicket.isCurrent()) return;
      view.rows = terrList.filter((x) => x.level === level);
      view.total = view.rows.length;
      drawTerritories();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  async function openWardAssignForm() {
    let distList, empList, areaList;
    try {
      [distList, empList, areaList] = await Promise.all([
        api("/api/dms/distributors").then(normalizeArray),
        api(channelConfig.showChannel ? "/api/dms/employees?channel=GT" : "/api/dms/employees").then(normalizeArray),
        api(channelConfig.showChannel ? "/api/dms/territories?level=Địa bàn&channel=GT" : "/api/dms/territories?level=Địa bàn").then(normalizeArray)
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được dữ liệu cho form phân công."), "error");
    }
    if (!isViewActive(content)) return;
    showModal(
      "Phân công phường bán hàng cho nhân viên",
      "Chỉ được phân công các phường/xã nằm trong địa bàn phân phối của nhà phân phối được chọn.",
      `<form id="wa-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Nhà phân phối"))} *<select name="distributorId" id="wa-dist" required>${selectOptionsHtml(distList, "", "Chọn NPP")}</select>${fieldError("distributorId")}</label>
        <label class="field">${escapeHtml(t("Nhân viên phụ trách"))} *<select name="employeeId" id="wa-emp" required>${selectOptionsHtml(empList, "", "Chọn nhân viên", "id", (e) => `${e.fullName} (${e.dmsRole || "NV"})`)}</select>${fieldError("employeeId")}</label>
        <label class="field full">${escapeHtml(t("Tên khu vực bán hàng (tùy chọn)"))}<input name="salesAreaName" maxlength="150" placeholder="${escapeHtml(t("VD: Cụm phường trung tâm"))}"></label>
        <div class="field full"><span class="field-label-text">${escapeHtml(t("Phường/xã thuộc địa bàn của nhà phân phối"))} *</span><div id="wa-wards-box" class="ward-pick-box"><div class="empty-state">${escapeHtml(t("Chọn nhà phân phối trước để tải phường/xã."))}</div></div>${fieldError("wardCodes")}</div>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu phân công"))}</button></div></form>`,
      true
    );

    const syncNppWards = () => {
      const distId = $("#wa-dist")?.value || "";
      const box = $("#wa-wards-box");
      if (!box) return;
      if (!distId) {
        box.innerHTML = `<div class="empty-state">${escapeHtml(t("Chọn nhà phân phối trước để tải phường/xã."))}</div>`;
        return;
      }
      const nppAreas = areaList.filter((a) => String(a.distributorId || "") === String(distId) && a.isActive !== false);
      const wardItems = [];
      const seen = new Set();
      for (const area of nppAreas) {
        const codes = Array.isArray(area.wardCodes) && area.wardCodes.length ? area.wardCodes : (area.wardCode ? [area.wardCode] : []);
        const names = Array.isArray(area.wardNames) ? area.wardNames : [];
        codes.forEach((code, idx) => {
          const key = String(code || "").trim();
          if (!key || seen.has(key)) return;
          seen.add(key);
          wardItems.push({ code: key, name: names[idx] || area.ward || key, areaName: area.name || area.code });
        });
      }
      box.innerHTML = wardItems.length
        ? `<div class="switch-grid">${wardItems.map((w) => `<label class="switch-card"><input type="checkbox" name="waWardCodes" value="${escapeHtml(w.code)}"><div><strong>${escapeHtml(w.name)} (${escapeHtml(w.code)})</strong><small>${escapeHtml(w.areaName)}</small></div></label>`).join("")}</div>`
        : `<div class="empty-state">${escapeHtml(t("Nhà phân phối này chưa có địa bàn phường/xã nào đang hoạt động."))}</div>`;
    };
    $("#wa-dist")?.addEventListener("change", syncNppWards);

    const form = $("#wa-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("ward-assign", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const wardCodes = $$("#wa-wards-box input[name='waWardCodes']:checked").map((x) => x.value);
        const errors = {};
        if (!fd.get("distributorId")) errors.distributorId = t("Vui lòng chọn nhà phân phối.");
        if (!fd.get("employeeId")) errors.employeeId = t("Vui lòng chọn nhân viên.");
        if (!wardCodes.length) errors.wardCodes = t("Vui lòng chọn ít nhất một phường/xã.");
        if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
        try {
          await api("/api/dms/ward-assignments", {
            method: "POST",
            body: { distributorId: fd.get("distributorId"), employeeId: fd.get("employeeId"), wardCodes, salesAreaName: fd.get("salesAreaName") || null }
          });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã lưu phân công phường bán hàng cho nhân viên.", "success"); load();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, form.querySelector?.('button[type="submit"]'));
    });
  }

  async function openTerrForm(row = null) {
    const isEdit = Boolean(row);
    const isRegion = level === "Vùng";
    const isArea = level === "Địa bàn";
    let dists, chains, emps, provs;
    try {
      [dists, chains, emps, provs] = await Promise.all([
        isArea ? api("/api/dms/distributors").then(normalizeArray) : Promise.resolve([]),
        isRegion && channelConfig.showChain ? api("/api/dms/chains").then(normalizeArray) : Promise.resolve([]),
        api("/api/dms/employees").then(normalizeArray),
        isArea ? api("/api/dms/master/provinces").then(normalizeArray) : Promise.resolve([])
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được dữ liệu cho form địa bàn."), "error");
    }
    if (!isViewActive(content)) return;
    const parentLevel = level === "Miền" ? "Vùng" : "Miền";
    const allParents = allTerritories.filter((x) => x.level === parentLevel);
    const initialChannel = row?.channel || "GT";
    const parentsForChannel = (ch) => allParents.filter((x) => !x.channel || x.channel === ch);
    const today = formatDateInput(new Date());
    const formHint = !channelConfig.showChannel
      ? (isRegion ? "Vùng là cấp cao nhất của cây địa bàn." : level === "Miền" ? "Miền thuộc một Vùng." : "Địa bàn thuộc một Miền và gắn một nhà phân phối.")
      : isRegion
        ? "GT > Vùng > Miền > Địa bàn; MT > Chuỗi > Vùng > Miền > Địa bàn."
        : level === "Miền"
          ? "Kế thừa kênh và chuỗi (nếu MT) từ Vùng cha."
          : "Kế thừa từ Miền cha; kênh GT bắt buộc chọn NPP.";
    // Phase 3f: ngành/công ty tắt trường Kênh thì không hiện chọn kênh và chuỗi; dữ liệu giữ kênh hiện có (mặc định GT).
    const channelControl = channelConfig.showChannel
      ? `<label class="field">${escapeHtml(t("Kênh"))} *<select name="channel" id="tf-channel"><option value="GT" ${initialChannel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${initialChannel === "MT" ? "selected" : ""}>MT</option></select>${fieldError("channel")}</label>`
      : `<input type="hidden" name="channel" id="tf-channel" value="${escapeHtml(initialChannel)}">`;
    const parentOptions = (ch) => selectOptionsHtml(parentsForChannel(ch), row?.parentId, `Chọn ${parentLevel}`, "id", terrLabel);
    const ws = openPageWorkspace(region, {
      title: isEdit ? `Sửa ${level}` : `Thêm ${level}`,
      note: formHint,
      bodyHtml: `<form id="terr-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t(`Tên ${level}`))} *<input name="name" maxlength="150" value="${escapeHtml(row?.name || "")}" required>${fieldError("name")}</label>
        ${channelControl}
        ${!isRegion ? `<label class="field">${escapeHtml(t(`Cấp cha (${parentLevel})`))} *<select name="parentId" id="tf-parent" required>${parentOptions(initialChannel)}</select>${fieldError("parentId")}</label>` : ""}
        ${isRegion && channelConfig.showChain ? `<label class="field" id="tf-chain-wrap">${escapeHtml(t("Hệ thống chuỗi (MT)"))}<select name="chainId" id="tf-chain">${selectOptionsHtml(chains, row?.chainId, "Chọn chuỗi")}</select>${fieldError("chainId")}</label>` : ""}
        ${isArea ? `<label class="field" id="tf-dist-wrap">${escapeHtml(t("Nhà phân phối"))}<select name="distributorId" id="tf-dist">${selectOptionsHtml(dists, row?.distributorId, "Chọn NPP")}</select>${fieldError("distributorId")}</label>` : ""}
        <label class="field">${escapeHtml(t("Nhân sự quản lý"))}<select name="managerId">${selectOptionsHtml(emps, row?.managerId, "Chọn quản lý", "id", (e) => `${e.fullName} (${e.dmsRole || "NV"})`)}</select></label>
        ${isArea ? `
          <label class="field">${escapeHtml(t("Tỉnh/thành (34 tỉnh)"))} *<select name="provinceCode" id="tf-prov" required>${selectOptionsHtml(provs, row?.provinceCode, "Chọn tỉnh/thành", "code", (p) => p.name)}</select>${fieldError("provinceCode")}</label>
          <div class="field full"><span class="field-label-text">${escapeHtml(t("Phường/xã (chọn ít nhất 1 phường/xã) *"))}</span><div id="tf-wards-box" class="ward-pick-box"><div class="empty-state">${escapeHtml(t("Chọn tỉnh/thành trước"))}</div></div>${fieldError("wardCodes")}</div>
        ` : ""}
        <label class="field">${escapeHtml(t("Từ ngày"))} *<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}" required>${fieldError("effectiveFrom")}</label>
        <label class="field">${escapeHtml(t("Đến ngày"))}<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}">${fieldError("effectiveTo")}</label>
        <label class="field">${escapeHtml(t("Trạng thái"))}<select name="isActive"><option value="true" ${row?.isActive !== false ? "selected" : ""}>${escapeHtml(t("Đang bật"))}</option><option value="false" ${row?.isActive === false ? "selected" : ""}>${escapeHtml(t("Đã tắt"))}</option></select></label>
      </div><div class="form-error" id="terr-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`
    });
    if (!ws) return;

    const syncChannel = bindChannelTargets($("#tf-channel"), {
      distWrap: $("#tf-dist-wrap"),
      distSelect: $("#tf-dist"),
      distRequired: isArea,
      chainWrap: $("#tf-chain-wrap"),
      chainSelect: $("#tf-chain"),
      chainRequired: isRegion
    });

    if ($("#tf-parent")) {
      $("#tf-channel").addEventListener("change", () => {
        const ch = $("#tf-channel").value;
        const cur = $("#tf-parent").value;
        const list = parentsForChannel(ch);
        const keep = list.some((p) => String(p.id) === String(cur)) ? cur : "";
        $("#tf-parent").innerHTML = selectOptionsHtml(list, keep, `Chọn ${parentLevel}`, "id", terrLabel);
      });
      $("#tf-parent").addEventListener("change", () => {
        const picked = allParents.find((p) => String(p.id) === String($("#tf-parent").value));
        if (picked?.channel && $("#tf-channel").value !== picked.channel) {
          $("#tf-channel").value = picked.channel;
          syncChannel?.();
        }
      });
    }

    let wardController = null;
    const getConflicts = () => {
      const form = $("#terr-form");
      if (!form || !isArea) return new Map();
      const parentVal = form.elements?.parentId?.value ?? $("#tf-parent")?.value;
      const selectedParent = allParents.find((p) => String(p.id) === String(parentVal));
      const ch = selectedParent?.channel || form.elements?.channel?.value || $("#tf-channel")?.value || "GT";
      const chId = selectedParent?.chainId || row?.chainId || null;
      return computeOccupiedWardsMap(allTerritories, {
        excludingId: row?.id || null,
        channel: ch,
        chainId: chId,
        effectiveFrom: form.elements?.effectiveFrom?.value ?? today,
        effectiveTo: form.elements?.effectiveTo?.value ?? "",
        isActive: (form.elements?.isActive?.value ?? "true") === "true"
      });
    };

    if ($("#tf-prov") && $("#tf-wards-box")) {
      const initWards = Array.isArray(row?.wardCodes) && row.wardCodes.length ? row.wardCodes : (row?.wardCode ? [row.wardCode] : []);
      wardController = bindProvinceWardMultiSelect($("#tf-prov"), $("#tf-wards-box"), row?.provinceCode || "", initWards, api, getConflicts);
      for (const el of [$("#tf-parent"), $("#tf-channel"), $("#terr-form [name='effectiveFrom']"), $("#terr-form [name='effectiveTo']"), $("#terr-form [name='isActive']")]) {
        el?.addEventListener("change", () => wardController?.refreshConflicts?.());
      }
    }

    const form = $("#terr-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-territory", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const selectedParent = !isRegion ? allParents.find((p) => String(p.id) === String(fd.get("parentId"))) : null;
        const channel = selectedParent?.channel || fd.get("channel") || initialChannel;
        const provOpt = (form.elements?.provinceCode || $("#tf-prov"))?.selectedOptions?.[0];
        const checkedWards = isArea ? $$("#tf-wards-box input[name='wardCodes']:checked") : [];
        const wardCodes = checkedWards.map((chk) => chk.value);
        const wardNames = checkedWards.map((chk) => chk.dataset?.wardName || chk.value);
        const body = {
          name: String(fd.get("name") || "").trim(),
          level,
          channel,
          parentId: isRegion ? null : (fd.get("parentId") || null),
          distributorId: isArea && channel === "GT" ? (fd.get("distributorId") || null) : null,
          chainId: isRegion ? (channel === "MT" ? (fd.get("chainId") || null) : null) : (selectedParent?.chainId || row?.chainId || null),
          managerId: fd.get("managerId") || null,
          provinceCode: fd.get("provinceCode") || null,
          wardCode: wardCodes[0] || null,
          wardCodes,
          province: provOpt?.value ? provOpt.text : row?.province || null,
          ward: wardNames.length ? wardNames.join(", ") : (row?.ward || null),
          effectiveFrom: fd.get("effectiveFrom"),
          effectiveTo: fd.get("effectiveTo") || null,
          isActive: fd.get("isActive") !== "false"
        };
        // Vùng kênh MT chỉ bắt buộc chuỗi khi màn có trường Chuỗi.
        const errors = validateTerritoryInput(body, { level, requireChain: channelConfig.showChain });
        if (isArea && !errors.wardCodes) {
          const conflicts = getConflicts();
          const conflictedWard = checkedWards.find((chk) => conflicts.has(String(chk.value)));
          if (conflictedWard) {
            const owner = conflicts.get(String(conflictedWard.value));
            errors.wardCodes = `${conflictedWard.dataset?.wardName || conflictedWard.value}: ${t("Đã thuộc")} ${owner.territoryName}.`;
          }
        }
        if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
        try {
          await api(isEdit ? `/api/dms/territories/${encodeURIComponent(row.id)}` : "/api/dms/territories", { method: isEdit ? "PUT" : "POST", body });
          if (!isViewActive(content)) return;
          ws.close();
          toast(`Đã lưu ${level.toLowerCase()}.`, "success");
          load();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, form.querySelector?.('button[type="submit"]'));
    });
  }

  $("#btn-create-terr")?.addEventListener("click", () => (isWardAssignTab ? openWardAssignForm() : openTerrForm()));
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = findRow(id);
    if (rowAction === "delete-wa") {
      if (!confirm(t("Gỡ phân công phường này khỏi nhân viên?"))) return;
      await actionGuard.run(`delete-wa:${id}`, async () => {
        try { await api(`/api/dms/ward-assignments/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã gỡ phân công phường.", "success"); load(); } catch (e) { toast(e.message, "error"); }
      });
      return;
    }
    if (rowAction === "detail" && row) {
      const children = allTerritories.filter((x) => String(x.parentId) === String(row.id));
      const childHtml = children.length
        ? `<div class="panel-header" style="margin:18px 0 10px"><h2>${escapeHtml(t(row.level === "Vùng" ? "Miền trực thuộc" : "Địa bàn trực thuộc"))}</h2></div><div class="detail-grid">${children.map((c) => `<div class="detail-item"><small>${escapeHtml(c.code)}</small><strong>${escapeHtml(terrLabel(c))}</strong></div>`).join("")}</div>`
        : "";
      return showRecordDetailsModal(row, `Chi tiết ${row.level || level}`, "Territory", childHtml, { onEdit: () => openTerrForm(row), permResource: "territories" });
    }
    if (rowAction === "edit" && row) return openTerrForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa địa bàn này?"))) return;
      await actionGuard.run(`delete:${id}`, async () => {
        try { await api(`/api/dms/territories/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa địa bàn.", "success"); load(); } catch (e) { toast(e.message, "error"); }
      });
    }
  });
  await load();
}

// Tính mã tuyến tự tăng gợi ý theo định dạng Route-01, Route-02...
export function computeNextRouteCode(routes = []) {
  const max = (Array.isArray(routes) ? routes : []).reduce((acc, route) => {
    const match = String(route?.code || "").trim().match(/^Route-(\d+)$/i);
    if (!match) return acc;
    const num = Number(match[1]);
    return Number.isFinite(num) && num > acc ? num : acc;
  }, 0);
  return `Route-${String(max + 1).padStart(2, "0")}`;
}

const ROUTE_FREQUENCY_LABELS = { Weekly: "Hàng tuần", Biweekly: "2 tuần/lần", Monthly: "Hàng tháng" };

// 4. ROUTES (Tuyến bán hàng + gán điểm bán + điều chuyển tuyến DOA)
async function renderRoutes(content) {
  setBreadcrumbs("Tuyến bán hàng");
  // Phase 3f: trang, tìm kiếm, sắp xếp, bộ lọc kênh và thùng rác thuộc state riêng của màn Tuyến.
  const view = getViewState("routes", { filters: { channel: "", showDeleted: false } });
  const actionGuard = createActionGuard();
  content.innerHTML = `${pageHeading("Tuyến bán hàng (route)", "Tuyến tách riêng khỏi địa bàn, gắn nhân sự phụ trách, điểm bán và tần suất viếng thăm; hỗ trợ điều chuyển tuyến qua DOA.", `<button class="button" id="btn-transfer-route" type="button" ${permAttr("routes", "update")} data-write-action>⇄ ${escapeHtml(t("Điều chuyển tuyến"))}</button><button class="button button-primary" id="btn-create-route" type="button" ${permAttr("routes", "create")} data-write-action>＋ ${escapeHtml(t("Thêm tuyến"))}</button>`)}<div id="route-region">${loadingPanel()}</div>`;
  const region = $("#route-region");
  let channelConfig = channelDisplayConfig(null);
  const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

  function draw() {
    const ch = view.filters.channel || "";
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "routes",
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; load(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; load(); },
      onSortChange: () => { view.pageNumber = 1; load(); },
      toolbarHtml: channelConfig.showChannel ? `<select id="route-ch-filter" class="filter-control" aria-label="${escapeHtml(t("Kênh"))}"><option value="">${escapeHtml(t("Tất cả kênh"))}</option><option value="GT" ${ch === "GT" ? "selected" : ""}>GT</option><option value="MT" ${ch === "MT" ? "selected" : ""}>MT</option></select>` : "",
      columns: filterChannelColumns([["code", "Mã tuyến"], ["name", "Tên tuyến"], ["channel", "Kênh"], ["colorHex", "Màu"], ["effectiveFrom", "Từ ngày"], ["isActive", "Trạng thái"]], channelConfig),
      actions: [{ id: "detail", label: "Chi tiết" }, { id: "route-outlets", label: "Gán điểm bán" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
      bulkDeleteUrl: "/api/dms/routes",
      ...trashFilterOptions("routes", load, "routes", view)
    });
    $("#route-ch-filter")?.addEventListener("change", (e) => { view.filters.channel = e.target.value; view.pageNumber = 1; load(); });
  }

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const [res, config] = await Promise.all([
        api(withDeletedQuery(`/api/dms/routes?${buildListQuery(view, { channel: view.filters.channel })}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }),
        fetchChannelConfig(loadTicket.signal)
      ]);
      if (!loadTicket.isCurrent()) return;
      channelConfig = config;
      if (!channelConfig.showChannel) view.filters.channel = "";
      applyListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  async function openRouteForm(row = null) {
    const isEdit = Boolean(row);
    let terrs, dists, chains, emps, existingRoutes;
    try {
      [terrs, dists, chains, emps, existingRoutes] = await Promise.all([
        api("/api/dms/territories").then(normalizeArray),
        api("/api/dms/distributors").then(normalizeArray),
        channelConfig.showChain ? api("/api/dms/chains").then(normalizeArray) : Promise.resolve([]),
        api("/api/dms/employees").then(normalizeArray),
        isEdit ? Promise.resolve([]) : api("/api/dms/routes").then(normalizeArray)
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được dữ liệu cho form tuyến."), "error");
    }
    if (!isViewActive(content)) return;
    const areas = terrs.filter((x) => x.level === "Địa bàn");
    const allTerrs = areas.length ? areas : terrs;
    const initialCh = row?.channel || "GT";
    const terrsForCh = (ch) => allTerrs.filter((x) => !x.channel || x.channel === ch);
    const empsForCh = (ch) => emps.filter((e) => !e.businessChannel || e.businessChannel === ch || e.businessChannel === "Shared");
    const terrLabel = (x) => `${x.name}${channelSuffix(x.channel, channelConfig)}`;
    const empLabel = (e) => `${e.fullName}${channelSuffix(e.businessChannel, channelConfig)}`;
    const today = formatDateInput(new Date());
    const routeCodeValue = isEdit ? (row?.code || "") : computeNextRouteCode(existingRoutes);
    const channelControl = channelConfig.showChannel
      ? `<label class="field">${escapeHtml(t("Kênh"))} *<select name="channel" id="rf-ch" ${isEdit ? "disabled" : ""}><option value="GT" ${initialCh === "GT" ? "selected" : ""}>GT</option><option value="MT" ${initialCh === "MT" ? "selected" : ""}>MT</option></select></label>`
      : `<input type="hidden" name="channel" id="rf-ch" value="${escapeHtml(initialCh)}">`;
    const ws = openPageWorkspace(region, {
      title: isEdit ? "Sửa tuyến bán hàng" : "Thêm tuyến bán hàng",
      note: channelConfig.showChannel ? "Tuyến phải gắn đúng địa bàn và nhân sự cùng kênh." : "Tuyến phải gắn địa bàn và nhân sự phụ trách.",
      bodyHtml: `<form id="route-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Mã tuyến (tự tăng)"))}<input name="code" value="${escapeHtml(routeCodeValue)}" placeholder="Route-01" readonly></label>
        <label class="field">${escapeHtml(t("Tên tuyến"))} *<input name="name" maxlength="150" value="${escapeHtml(row?.name || "")}" required>${fieldError("name")}</label>
        ${channelControl}
        <label class="field">${escapeHtml(t("Địa bàn"))} *<select name="territoryId" id="rf-terr" required ${isEdit ? "disabled" : ""}>${selectOptionsHtml(terrsForCh(initialCh), row?.territoryId, "Chọn địa bàn", "id", terrLabel)}</select>${fieldError("territoryId")}</label>
        <label class="field" id="rf-dist-wrap">${escapeHtml(t("Nhà phân phối"))}<select name="distributorId" id="rf-dist" ${isEdit ? "disabled" : ""}>${selectOptionsHtml(dists, row?.distributorId, "Theo địa bàn / chọn NPP")}</select>${fieldError("distributorId")}</label>
        ${channelConfig.showChain ? `<label class="field" id="rf-chain-wrap">${escapeHtml(t("Hệ thống chuỗi (MT)"))}<select name="chainId" id="rf-chain" ${isEdit ? "disabled" : ""}>${selectOptionsHtml(chains, row?.chainId, "Theo địa bàn / chọn chuỗi")}</select>${fieldError("chainId")}</label>` : ""}
        <label class="field">${escapeHtml(t("Nhân sự phụ trách"))}<select name="employeeId" id="rf-emp">${selectOptionsHtml(empsForCh(initialCh), row?.employeeId, "Chọn nhân sự", "id", empLabel)}</select>${fieldError("employeeId")}</label>
        <label class="field">${escapeHtml(t("Điểm bắt đầu"))}<input name="startLocation" id="rf-start" maxlength="300" value="${escapeHtml(row?.startLocation || "")}" placeholder="${escapeHtml(t("Ví dụ: Kho trung tâm / Văn phòng"))}"></label>
        <label class="field">${escapeHtml(t("Điểm kết thúc"))}<input name="endLocation" id="rf-end" maxlength="300" value="${escapeHtml(row?.endLocation || "")}" placeholder="${escapeHtml(t("Ví dụ: Điểm cuối tuyến / Kho"))}"></label>
        <label class="field">${escapeHtml(t("Sai số GPS cho phép (m)"))}<input name="allowedGpsRadiusMeters" type="number" min="0" value="${row?.allowedGpsRadiusMeters ?? ""}" placeholder="${escapeHtml(t(channelConfig.showChannel ? "Để trống = kế thừa theo kênh GT/MT" : "Để trống = kế thừa cấu hình công ty"))}">${fieldError("allowedGpsRadiusMeters")}</label>
        <label class="field">${escapeHtml(t("Chu kỳ"))}<select name="cycleType" id="rf-cycle"><option value="" ${!row?.cycleType ? "selected" : ""}>${escapeHtml(t("Không lặp (1 lần theo lịch)"))}</option>${Object.entries(ROUTE_FREQUENCY_LABELS).map(([value, label]) => `<option value="${value}" ${row?.cycleType === value ? "selected" : ""}>${escapeHtml(t(label))}</option>`).join("")}</select></label>
        <label class="field">${escapeHtml(t("Từ ngày"))}<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}">${fieldError("effectiveFrom")}</label>
        <label class="field">${escapeHtml(t("Đến ngày"))}<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}">${fieldError("effectiveTo")}</label>
      </div><div class="form-error" id="route-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`
    });
    if (!ws) return;

    bindChannelTargets($("#rf-ch"), {
      distWrap: $("#rf-dist-wrap"),
      distSelect: $("#rf-dist"),
      chainWrap: $("#rf-chain-wrap"),
      chainSelect: $("#rf-chain")
    });
    const startInput = $("#rf-start");
    const endInput = $("#rf-end");
    const distSel = $("#rf-dist");
    const empSel = $("#rf-emp");

    const getDistLocationById = (distId) => {
      if (!distId) return "";
      const dist = dists.find((d) => String(d.id) === String(distId));
      if (!dist) return "";
      return dist.address ? `${dist.name} - ${dist.address}` : (dist.name || "");
    };

    const applyDefaultRouteLocations = (forceAutoOverwrite = true) => {
      const empId = empSel?.value || row?.employeeId || "";
      const emp = emps.find((e) => String(e.id) === String(empId));
      if (!isEdit && emp?.distributorId && distSel && !distSel.value && ($("#rf-ch")?.value || initialCh) === "GT") {
        distSel.value = emp.distributorId;
      }
      const effectiveDistId = emp?.distributorId || distSel?.value || row?.distributorId || "";
      const defaultLoc = getDistLocationById(effectiveDistId);
      [startInput, endInput].forEach((input) => {
        if (!input) return;
        const canFill = !String(input.value || "").trim() || (forceAutoOverwrite && input.dataset?.autoFilled === "1");
        if (canFill && defaultLoc) {
          input.value = defaultLoc;
          if (input.dataset) input.dataset.autoFilled = "1";
        }
      });
    };

    [startInput, endInput].forEach((input) => {
      input?.addEventListener("input", () => { if (input.dataset) input.dataset.autoFilled = "0"; });
    });
    empSel?.addEventListener("change", () => applyDefaultRouteLocations(true));
    distSel?.addEventListener("change", () => applyDefaultRouteLocations(true));
    applyDefaultRouteLocations(false);

    if (!isEdit) {
      $("#rf-ch")?.addEventListener("change", () => {
        const ch = $("#rf-ch").value;
        const terrSel = $("#rf-terr");
        if (terrSel) terrSel.innerHTML = selectOptionsHtml(terrsForCh(ch), "", "Chọn địa bàn", "id", terrLabel);
        if (empSel) empSel.innerHTML = selectOptionsHtml(empsForCh(ch), "", "Chọn nhân sự", "id", empLabel);
        applyDefaultRouteLocations(true);
      });
    }

    const form = $("#route-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-route", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const gps = String(fd.get("allowedGpsRadiusMeters") || "").trim();
        const body = {
          code: isEdit ? row.code : null,
          name: String(fd.get("name") || "").trim(),
          channel: row?.channel || fd.get("channel") || initialCh,
          territoryId: row?.territoryId || fd.get("territoryId"),
          distributorId: fd.get("distributorId") || null,
          chainId: fd.get("chainId") || null,
          employeeId: fd.get("employeeId") || null,
          colorHex: row?.colorHex || "#1976D2",
          startLocation: String(fd.get("startLocation") || "").trim() || null,
          endLocation: String(fd.get("endLocation") || "").trim() || null,
          allowedGpsRadiusMeters: gps !== "" ? Number(gps) : null,
          cycleType: String(fd.get("cycleType") || "").trim() || null,
          effectiveFrom: fd.get("effectiveFrom") || null,
          effectiveTo: fd.get("effectiveTo") || null
        };
        const errors = validateRouteInput(body);
        if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
        try {
          await api(isEdit ? `/api/dms/routes/${encodeURIComponent(row.id)}` : "/api/dms/routes", { method: isEdit ? "PUT" : "POST", body });
          if (!isViewActive(content)) return;
          ws.close();
          toast("Đã lưu tuyến bán hàng.", "success");
          load();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, form.querySelector?.('button[type="submit"]'));
    });
  }

  async function openTransferForm() {
    let outlets, routes;
    try {
      [outlets, routes] = await Promise.all([
        api("/api/dms/outlets?page=1&pageSize=200").then(normalizeArray),
        api("/api/dms/routes").then(normalizeArray)
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được dữ liệu cho form điều chuyển."), "error");
    }
    if (!isViewActive(content)) return;
    showModal("Yêu cầu điều chuyển tuyến (DOA)", "Gửi phiếu duyệt điều chuyển điểm bán sang tuyến mới.", `<form id="trf-form" novalidate><div class="form-grid">
      <label class="field full">${escapeHtml(t("Điểm bán"))} *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán", "id", (o) => `${o.name}${channelSuffix(o.channel, channelConfig)}`)}</select>${fieldError("outletId")}</label>
      <label class="field full">${escapeHtml(t(channelConfig.showChannel ? "Tuyến đích (cùng kênh)" : "Tuyến đích"))} *<select name="targetRouteId" required>${selectOptionsHtml(routes, "", "Chọn tuyến đích", "id", (r) => `${r.name}${channelSuffix(r.channel, channelConfig)}`)}</select>${fieldError("targetRouteId")}</label>
      <label class="field full">${escapeHtml(t("Lý do"))}<textarea name="reason" maxlength="500" placeholder="${escapeHtml(t("Nhập lý do điều chuyển"))}"></textarea></label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Gửi yêu cầu DOA"))}</button></div></form>`);
    const form = $("#trf-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("route-transfer", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const errors = {};
        if (!fd.get("outletId")) errors.outletId = t("Vui lòng chọn điểm bán.");
        if (!fd.get("targetRouteId")) errors.targetRouteId = t("Vui lòng chọn tuyến đích.");
        if (Object.keys(errors).length) { showFieldErrors(form, errors); showErrorSummary(form, errors); return; }
        try {
          await api("/api/dms/routes/transfer-requests", { method: "POST", body: { outletId: fd.get("outletId"), targetRouteId: fd.get("targetRouteId"), reason: fd.get("reason") || null } });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã gửi phiếu điều chuyển tuyến vào DOA.", "success");
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, form.querySelector?.('button[type="submit"]'));
    });
  }

  async function openRouteOutletsForm(row) {
    let assigned, allOutlets;
    try {
      [assigned, allOutlets] = await Promise.all([
        api(`/api/dms/routes/${encodeURIComponent(row.id)}/outlets`).then(normalizeArray),
        api(`/api/dms/outlets?channel=${encodeURIComponent(row.channel || "")}&page=1&pageSize=200`).then(normalizeArray)
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được danh sách điểm bán."), "error");
    }
    if (!isViewActive(content)) return;
    const assignedMap = new Map(assigned.map((x) => [String(x.outletId), x]));
    const frequencyOptions = (selected) => Object.entries(ROUTE_FREQUENCY_LABELS).map(([value, label]) => `<option value="${value}" ${selected === value ? "selected" : ""}>${escapeHtml(t(label))}</option>`).join("");
    const rowsHtml = allOutlets.map((o, i) => {
      const cur = assignedMap.get(String(o.id));
      const seq = cur?.sequenceOrder ?? i + 1;
      const freq = cur?.frequencyType || row.cycleType || "Weekly";
      const days = cur?.preferredDays || "1";
      return `<div class="line-item-row route-outlet-row">
        <label class="check-inline"><input type="checkbox" class="ro-chk" value="${escapeHtml(o.id)}" ${cur ? "checked" : ""}><span>${escapeHtml(o.name)} (${escapeHtml(o.code)})</span></label>
        <input type="number" class="ro-seq" data-oid="${escapeHtml(o.id)}" value="${seq}" min="1" title="${escapeHtml(t("Thứ tự"))}" aria-label="${escapeHtml(t("Thứ tự"))}">
        <select class="ro-freq" data-oid="${escapeHtml(o.id)}" aria-label="${escapeHtml(t("Tần suất"))}">${frequencyOptions(freq)}</select>
        <input type="text" class="ro-days" data-oid="${escapeHtml(o.id)}" value="${escapeHtml(days)}" placeholder="${escapeHtml(t("VD: 1,3,5"))}" title="${escapeHtml(t("Thứ ưu tiên (0=CN,1=T2..6=T7) hoặc ngày"))}" aria-label="${escapeHtml(t("Ngày ưu tiên"))}">
      </div>`;
    }).join("");
    const ws = openPageWorkspace(region, {
      title: `${t("Gán điểm bán & tần suất trên tuyến")}: ${row.name}`,
      note: channelConfig.showChannel ? `${t("Chỉ hiển thị điểm bán thuộc kênh")} ${row.channel}. ${t("Tần suất lưu trực tiếp trên tuyến để tính lịch hôm nay động.")}` : "Tần suất lưu trực tiếp trên tuyến để tính lịch hôm nay động.",
      bodyHtml: `<form id="ro-form" novalidate><div class="route-outlet-list">${rowsHtml || `<div class="empty-state">${escapeHtml(t("Không có điểm bán phù hợp."))}</div>`}</div><div class="form-error" id="ro-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu danh sách"))}</button></div></form>`
    });
    if (!ws) return;
    const form = $("#ro-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run(`route-outlets:${row.id}`, async () => {
        showErrorSummary(form);
        const outlets = $$("#ro-form .ro-chk:checked").map((chk) => {
          const oid = chk.value;
          const daysVal = $(`#ro-form .ro-days[data-oid="${oid}"]`)?.value?.trim() || "1";
          return {
            outletId: oid,
            sequenceOrder: Number($(`#ro-form .ro-seq[data-oid="${oid}"]`)?.value || 1),
            frequencyType: $(`#ro-form .ro-freq[data-oid="${oid}"]`)?.value || "Weekly",
            visitsPerPeriod: daysVal.split(",").map((x) => x.trim()).filter(Boolean).length || 1,
            preferredDays: daysVal
          };
        });
        try {
          await api(`/api/dms/routes/${encodeURIComponent(row.id)}/outlets`, { method: "PUT", body: { outlets } });
          if (!isViewActive(content)) return;
          ws.close();
          toast("Đã cập nhật điểm bán & tần suất trên tuyến.", "success");
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, form.querySelector?.('button[type="submit"]'));
    });
  }

  async function openRouteDetail(row) {
    let detail = row;
    try {
      const fetched = await api(`/api/dms/routes/${encodeURIComponent(row.id)}`);
      if (!isViewActive(content)) return;
      if (fetched) detail = fetched;
    } catch (e) {
      if (isAbortError(e)) return;
      // Không tải được chi tiết: hiển thị theo dòng đang có.
    }
    const outlets = Array.isArray(detail.outlets) ? detail.outlets : [];
    const { outlets: _omitOutlets, colorHex: _omitColor, ...cleanDetail } = detail;
    if (!channelConfig.showChannel) delete cleanDetail.channel;
    const gpsLabel = detail.allowedGpsRadiusMeters != null
      ? `${detail.allowedGpsRadiusMeters} m (${t("Riêng của tuyến")})`
      : detail.effectiveGpsRadiusMeters != null
        ? `${detail.effectiveGpsRadiusMeters} m (${channelConfig.showChannel ? `${t("Kế thừa kênh")} ${detail.channel || "GT/MT"}` : t("Kế thừa cấu hình công ty")})`
        : t("Chưa cấu hình");
    const outletRows = outlets.map((o, idx) => `
      <tr>
        <td>${o.sequenceOrder ?? (idx + 1)}</td>
        <td><strong>${escapeHtml(o.code || o.outletCode || "—")}</strong></td>
        <td>${escapeHtml(o.name || o.outletName || "—")}</td>
        <td>${escapeHtml(o.address || "—")}</td>
        <td>${escapeHtml(t(ROUTE_FREQUENCY_LABELS[o.frequencyType] || o.frequencyType || "Chưa gán MCP"))}</td>
        <td>${o.visitsPerPeriod != null ? escapeHtml(String(o.visitsPerPeriod)) : "—"}</td>
        <td>${escapeHtml(o.preferredDays || "—")}</td>
      </tr>`).join("");
    const extraHtml = `
      <div class="detail-section">
        <div class="detail-section-title"><span>${escapeHtml(t("Lộ trình & sai số GPS"))}</span></div>
        <div class="detail-route-banner">
          <div class="detail-route-stat"><small>${escapeHtml(t("Điểm bắt đầu"))}</small><strong>${escapeHtml(detail.startLocation || t("Chưa cấu hình"))}</strong></div>
          <div class="detail-route-stat"><small>${escapeHtml(t("Điểm kết thúc"))}</small><strong>${escapeHtml(detail.endLocation || t("Chưa cấu hình"))}</strong></div>
          <div class="detail-route-stat"><small>${escapeHtml(t("Sai số GPS cho phép"))}</small><strong>${escapeHtml(gpsLabel)}</strong></div>
        </div>
      </div>
      <div class="detail-section">
        <div class="detail-section-title"><span>${escapeHtml(t("Khách hàng & tần suất viếng thăm (MCP)"))}</span><span class="badge">${outlets.length} ${escapeHtml(t("điểm bán"))}</span></div>
        ${outlets.length
          ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>${escapeHtml(t("STT"))}</th><th>${escapeHtml(t("Mã ĐB"))}</th><th>${escapeHtml(t("Khách hàng"))}</th><th>${escapeHtml(t("Địa chỉ"))}</th><th>${escapeHtml(t("Tần suất"))}</th><th>${escapeHtml(t("Số lần/kỳ"))}</th><th>${escapeHtml(t("Ngày ưu tiên"))}</th></tr></thead><tbody>${outletRows}</tbody></table></div>`
          : `<div class="cell-secondary">${escapeHtml(t("Chưa gắn khách hàng / tần suất viếng thăm cho tuyến này."))}</div>`}
      </div>`;
    return showRecordDetailsModal(cleanDetail, "Chi tiết tuyến bán hàng", "Route", extraHtml, { onEdit: () => openRouteForm(detail), permResource: "routes" });
  }

  $("#btn-create-route")?.addEventListener("click", () => openRouteForm());
  $("#btn-transfer-route")?.addEventListener("click", () => openTransferForm());

  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = findRow(id);
    if (rowAction === "detail" && row) return openRouteDetail(row);
    if (rowAction === "edit" && row) return openRouteForm(row);
    if (rowAction === "route-outlets" && row) return openRouteOutletsForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa tuyến này?"))) return;
      await actionGuard.run(`delete:${id}`, async () => {
        try { await api(`/api/dms/routes/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa tuyến.", "success"); load(); } catch (e) { toast(e.message, "error"); }
      });
    }
  });
  await load();
}

// 5. OUTLETS & DRAFTS
async function renderOutlets(content) {
  setBreadcrumbs("Điểm bán (outlet)");
  if (!["official", "drafts"].includes(state.tab)) state.tab = "official";
  const isDraftTab = state.tab === "drafts";
  const tabs = [{ label: "Điểm bán chính thức", value: "official" }, { label: "Nháp & chờ duyệt DOA", value: "drafts" }];
  // Phase 3b: điểm bán nháp chỉ do nhân viên bán hàng tạo và gửi duyệt trên Mobile. Web không tạo nháp, không gửi duyệt;
  // tab Nháp chỉ xem, tìm, lọc, xem chi tiết và xóa. Duyệt làm ở màn Phê duyệt.
  const createButton = isDraftTab ? "" : `<button class="button button-primary" id="btn-create-outlet" type="button" ${permAttr("outlets", "create")} data-write-action>＋ Tạo điểm bán</button>`;
  content.innerHTML = `${pageHeading("Điểm bán (outlet GT & MT)", "Quản lý hồ sơ điểm bán 2 cấp hành chính và theo dõi nháp mở mới chờ duyệt DOA từ ứng dụng di động.", createButton)}${renderTabs(tabs, state.tab)}<div id="outlet-region">${loadingPanel()}</div>`;
  const region = $("#outlet-region");
  // Mỗi tab một state riêng: trang, tìm kiếm, sắp xếp, bộ lọc kênh và bộ lọc trường tùy chỉnh không dùng chung giữa hai tab.
  const view = getViewState(isDraftTab ? "outlet-drafts" : "outlets", { filters: { channel: "", customFields: {}, showDeleted: false } });
  // Schema trường theo ngành (Phase 2): ẩn kênh GT/MT, chuỗi... theo industry profile. Form không mở khi thiếu schema.
  let outletSchema = null;
  const OUTLET_TYPE_OPTIONS = [
    { value: "Retail", label: "Cửa hàng bán lẻ" },
    { value: "ModernTrade", label: "Siêu thị / chuỗi hiện đại" },
    { value: "Wholesale", label: "Đại lý bán buôn" },
    { value: "Pharmacy", label: "Nhà thuốc" },
    { value: "Restaurant", label: "Nhà hàng / quán ăn" },
    { value: "MiniMart", label: "Cửa hàng tiện lợi (MiniMart)" },
    { value: "Cafe", label: "Quán cà phê" },
    { value: "Grocery", label: "Tạp hóa" },
    { value: "Supermarket", label: "Siêu thị" },
    { value: "Other", label: "Khác" }
  ];
  const outletTypeLabels = Object.fromEntries(OUTLET_TYPE_OPTIONS.map((x) => [x.value, x.label]));

  function draw() {
    const showChannel = isStandardFieldVisible(outletSchema, "channel");
    const showOutletType = isStandardFieldVisible(outletSchema, "outletType");
    const ch = view.filters.channel || "";
    const hasCustomFilters = Object.keys(view.filters.customFields || {}).length > 0;
    renderDataTable(region, {
      rows: view.rows, viewState: view, search: view.search,
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; load(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; load(); },
      onSortChange: () => { view.pageNumber = 1; load(); },
      toolbarHtml: `${!isDraftTab && showChannel ? `<select id="out-ch" class="filter-control"><option value="">${escapeHtml(t("Tất cả kênh"))}</option><option value="GT" ${ch === "GT" ? "selected" : ""}>GT</option><option value="MT" ${ch === "MT" ? "selected" : ""}>MT</option></select>` : ""}${customFieldFilterBarHtml(outletSchema, view.filters.customFields)}${isDraftTab ? "" : dataTransferButtonsHtml("outlets")}`,
      emptyText: hasCustomFilters
        ? "Không có điểm bán khớp bộ lọc. Bạn có thể xóa bộ lọc để xem toàn bộ danh sách."
        : (isDraftTab ? "Chưa có điểm bán nháp hoặc chờ duyệt." : undefined),
      columns: [
        ["code", "Mã"], ["name", "Tên điểm bán"],
        ...(showChannel ? [["channel", "Kênh"]] : []),
        ...(showOutletType ? [["outletType", "Loại", (r) => escapeHtml(t(outletTypeLabels[r.outletType] || r.outletType || "—"))]] : []),
        ...customFieldColumns(outletSchema),
        ["approvalStatus", "Duyệt"], ["status", "Trạng thái"], ["phone", "Điện thoại"]
      ],
      actions: isDraftTab
        ? [{ id: "detail", label: "Chi tiết" }, { id: "delete", label: "Xóa", danger: true }]
        : [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
      bulkDeleteUrl: "/api/dms/outlets",
      ...trashFilterOptions(isDraftTab ? "outlet-drafts" : "outlets", load, "outlets", view)
    });
    if (!isDraftTab) bindDataTransferToolbar(region, "outlets", { onImported: load });
    $("#out-ch")?.addEventListener("change", (e) => { view.filters = { ...view.filters, channel: e.target.value }; view.pageNumber = 1; load(); });
    bindCustomFieldFilterBar(region, (customFields) => { view.filters = { ...view.filters, customFields }; view.pageNumber = 1; load(); });
  }

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const schemaPromise = loadMasterDataSchema("outlet", { signal: loadTicket.signal }).catch(() => null);
      // Bộ lọc trường tùy chỉnh và sắp xếp cột cf chạy phía server ở cả hai tab (Phase 3a: chính thức, Phase 3b: nháp).
      const params = isDraftTab
        ? buildListQuery(view)
        : buildListQuery(view, { approvalStatus: "Approved", channel: view.filters.channel });
      const endpoint = withDeletedQuery(isDraftTab ? `/api/dms/outlets/drafts?${params}` : `/api/dms/outlets?${params}`, Boolean(view.filters.showDeleted));
      const [res, schema] = await Promise.all([api(endpoint, { signal: loadTicket.signal }), schemaPromise]);
      if (!loadTicket.isCurrent()) return;
      outletSchema = schema;
      applyListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  async function openOutletForm(row = null) {
    const isEdit = Boolean(row);
    // Fail-closed: chưa tải được schema trường theo ngành thì không mở form.
    let schema;
    try {
      schema = await loadMasterDataSchema("outlet");
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || "Không tải được cấu hình trường dữ liệu.", "error");
    }
    if (!isViewActive(content)) return;
    const showField = (key) => isStandardFieldVisible(schema, key);
    const customFieldsHtml = customFieldInputsHtml(schema, row?.customFields);
    const [dists, chains, terrs, routes, emps, provs, visitPlans] = await Promise.all([
      api("/api/dms/distributors").catch(() => []),
      api("/api/dms/chains").catch(() => []),
      api("/api/dms/territories").catch(() => []),
      api("/api/dms/routes").catch(() => []),
      api("/api/dms/employees").catch(() => []),
      api("/api/dms/master/provinces").catch(() => []),
      isEdit ? api("/api/dms/visit-plans").catch(() => []) : Promise.resolve([])
    ]);
    if (!isViewActive(content)) return;
    const existingPlan = isEdit
      ? normalizeArray(visitPlans).find((p) => String(p.outletId) === String(row.id) && p.isActive !== false) || null
      : null;
    // Ngành ẩn kênh (Dược phẩm, Vật liệu xây dựng) mặc định GT; ẩn chuỗi thì không cho chọn MT khi tạo mới.
    const chVal = row?.channel || "GT";
    const channelChoices = showField("chainId") || chVal === "MT" ? ["GT", "MT"] : ["GT"];
    const allAreas = normalizeArray(terrs).filter((t) => t.level === "Địa bàn");
    const allRoutes = normalizeArray(routes);
    const allEmps = normalizeArray(emps);
    const terrsFor = (ch, distId) => allAreas.filter((t) => (!t.channel || t.channel === ch) && (ch !== "GT" || !distId || !t.distributorId || String(t.distributorId) === String(distId)));
    const routesFor = (ch) => allRoutes.filter((r) => !r.channel || r.channel === ch);
    const empsFor = (ch) => allEmps.filter((e) => !e.businessChannel || e.businessChannel === ch || e.businessChannel === "Shared");
    showModal(isEdit ? "Cập nhật điểm bán" : "Tạo điểm bán mới", showField("channel") ? "GT gắn NPP; MT gắn chuỗi (chain)." : "", `<form id="outlet-form"><div class="form-grid">
      <label class="field">Mã điểm bán *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}><small class="field-error-text" data-field-error="code" hidden></small></label>
      <label class="field">Tên điểm bán *<input name="name" value="${escapeHtml(row?.name || "")}" required><small class="field-error-text" data-field-error="name" hidden></small></label>
      ${showField("channel")
        ? `<label class="field">Kênh *<select name="channel" id="of-ch" ${isEdit ? "disabled" : ""}>${channelChoices.map((c) => `<option value="${c}" ${chVal === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>`
        : `<input type="hidden" name="channel" id="of-ch" value="${escapeHtml(chVal)}">`}
      ${showField("outletType") ? `<label class="field">Loại điểm bán<select name="outletType">${staticOptionsHtml([
        { value: "Retail", label: "Cửa hàng bán lẻ" },
        { value: "ModernTrade", label: "Siêu thị / chuỗi hiện đại" },
        { value: "Wholesale", label: "Đại lý bán buôn" },
        { value: "Pharmacy", label: "Nhà thuốc" },
        { value: "Restaurant", label: "Nhà hàng / quán ăn" },
        { value: "Other", label: "Khác" }
      ], row?.outletType || "Retail")}</select></label>` : ""}
      <label class="field" id="of-dist-wrap">Nhà phân phối${showField("channel") ? " (GT)" : ""}<select name="distributorId" id="of-dist">${selectOptionsHtml(normalizeArray(dists), row?.distributorId || "", "Chọn NPP")}</select></label>
      ${showField("chainId") ? `<label class="field" id="of-chain-wrap">Hệ thống chuỗi (MT)<select name="chainId" id="of-chain">${selectOptionsHtml(normalizeArray(chains), row?.chainId || "", "Chọn chuỗi")}</select></label>` : ""}
      <label class="field">Địa bàn<select name="territoryId" id="of-terr">${selectOptionsHtml(terrsFor(chVal, row?.distributorId || ""), row?.territoryId || "", "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`)}</select></label>
      ${showField("routeId") ? `<label class="field">Tuyến bán hàng<select name="routeId" id="of-route">${selectOptionsHtml(routesFor(chVal), row?.routeId || "", "Chọn tuyến", "id", (r) => `${r.name} (${r.channel})`)}</select></label>` : ""}
      <label class="field">Nhân sự phụ trách<select name="salesRepresentativeId" id="of-sr">${selectOptionsHtml(empsFor(chVal), row?.salesRepresentativeId || "", "Tự gán theo phường hoặc chọn nhân sự", "id", (e) => `${e.fullName} (${e.dmsRole || ""})`)}</select></label>
      <div class="field full" id="of-sr-auto-hint" style="margin-top:-6px;font-size:12px;color:var(--muted)" hidden></div>
      <label class="field">Tần suất viếng thăm<select name="visitFrequencyType" id="of-freq"><option value="" ${!existingPlan ? "selected" : ""}>Chưa thiết lập</option><option value="Weekly" ${existingPlan?.frequencyType === "Weekly" ? "selected" : ""}>Hàng tuần</option><option value="Biweekly" ${existingPlan?.frequencyType === "Biweekly" ? "selected" : ""}>2 tuần/lần</option><option value="Monthly" ${existingPlan?.frequencyType === "Monthly" ? "selected" : ""}>Hàng tháng</option></select></label>
      <div class="field full" id="of-visit-days-wrap" ${!existingPlan ? "hidden" : ""}><span>Ngày ưu tiên viếng thăm</span><div id="of-visit-days" class="variant-chip-group"></div></div>
      <label class="field">Số điện thoại<input name="phone" value="${escapeHtml(row?.phone || "")}"></label>
      ${showField("representativeBirthDate") ? `<label class="field">Ngày sinh đại diện<input name="representativeBirthDate" type="date" value="${escapeHtml((row?.representativeBirthDate || "").slice(0, 10))}"></label>` : ""}
      ${showField("taxNumber") ? `<label class="field">Mã số thuế<input name="taxNumber" value="${escapeHtml(row?.taxNumber || "")}"></label>` : ""}
      <label class="field">Tỉnh/thành (mới)<select name="provinceCode" id="of-prov">${selectOptionsHtml(normalizeArray(provs), row?.provinceCode || "", "Chọn tỉnh/thành", "code", (p) => p.name)}</select></label>
      <label class="field">Phường/xã (mới)<select name="wardCode" id="of-ward"><option value="">Chọn phường/xã</option></select></label>
      <label class="field full">Địa chỉ hiện tại<input name="address" value="${escapeHtml(row?.address || "")}"></label>
      ${showField("oldAddress") ? `<label class="field full">Địa chỉ cũ (đối chiếu)<input name="oldAddress" value="${escapeHtml(row?.oldAddress || "")}"></label>` : ""}
      <label class="field">Vĩ độ<input name="latitude" type="number" step="any" value="${escapeHtml(row?.latitude ?? "")}"></label>
      <label class="field">Kinh độ<input name="longitude" type="number" step="any" value="${escapeHtml(row?.longitude ?? "")}"></label>
    </div>${customFieldsHtml ? `<div class="form-section-head"><strong>${escapeHtml(t("Thông tin theo ngành"))}</strong></div><div class="form-grid">${customFieldsHtml}</div>` : ""}<div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

    bindChannelTargets($("#of-ch"), {
      distWrap: $("#of-dist-wrap"),
      distSelect: $("#of-dist"),
      distRequired: true,
      chainWrap: $("#of-chain-wrap"),
      chainSelect: $("#of-chain"),
      chainRequired: true
    });
    const syncOutletChannelRefs = () => {
      const ch = $("#of-ch")?.value || chVal;
      const distId = $("#of-dist")?.value || "";
      const curTerr = $("#of-terr")?.value || "";
      const curRoute = $("#of-route")?.value || "";
      const curSr = $("#of-sr")?.value || "";
      const tList = terrsFor(ch, distId);
      const rList = routesFor(ch);
      const eList = empsFor(ch);
      if ($("#of-terr")) $("#of-terr").innerHTML = selectOptionsHtml(tList, tList.some((x) => String(x.id) === curTerr) ? curTerr : "", "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`);
      if ($("#of-route")) $("#of-route").innerHTML = selectOptionsHtml(rList, rList.some((x) => String(x.id) === curRoute) ? curRoute : "", "Chọn tuyến", "id", (r) => `${r.name} (${r.channel})`);
      if ($("#of-sr")) $("#of-sr").innerHTML = selectOptionsHtml(eList, eList.some((x) => String(x.id) === curSr) ? curSr : "", "Chọn nhân sự", "id", (e) => `${e.fullName} (${e.dmsRole || ""})`);
    };
    const resolveSrByWardPreview = async () => {
      const hintEl = $("#of-sr-auto-hint");
      const srEl = $("#of-sr");
      const ch = $("#of-ch")?.value || chVal;
      const distId = $("#of-dist")?.value || "";
      const wardCode = $("#of-ward")?.value || "";
      if (isEdit || ch !== "GT" || !distId || !wardCode) {
        if (hintEl) hintEl.hidden = true;
        return;
      }
      try {
        const res = await api(`/api/dms/employees/resolve-by-ward?distributorId=${encodeURIComponent(distId)}&wardCode=${encodeURIComponent(wardCode)}`);
        if (res?.assigned && res.employeeId && srEl) {
          srEl.value = res.employeeId;
          srEl.dataset.autoAssigned = "1";
          if (hintEl) {
            hintEl.hidden = false;
            hintEl.textContent = `✓ Tự động gán phụ trách theo phường: ${res.employeeName || ""}${res.salesAreaName ? ` (${res.salesAreaName})` : ""}.`;
          }
        } else {
          if (srEl && srEl.dataset.autoAssigned === "1") {
            srEl.value = "";
            srEl.dataset.autoAssigned = "0";
          }
          if (hintEl) {
            hintEl.hidden = false;
            hintEl.textContent = "ℹ Phường này chưa phân công nhân viên — địa bàn trống (có thể để trống hoặc tự chọn nhân viên).";
          }
        }
      } catch {
        if (hintEl) hintEl.hidden = true;
      }
    };
    $("#of-sr")?.addEventListener("change", (ev) => { ev.target.dataset.autoAssigned = "0"; });
    $("#of-ch")?.addEventListener("change", () => { syncOutletChannelRefs(); resolveSrByWardPreview(); });
    $("#of-dist")?.addEventListener("change", () => { syncOutletChannelRefs(); resolveSrByWardPreview(); });
    $("#of-ward")?.addEventListener("change", resolveSrByWardPreview);
    bindProvinceWardSelect($("#of-prov"), $("#of-ward"), row?.provinceCode || "", row?.wardCode || "");

    const parseExistingDays = () => {
      if (!existingPlan?.preferredDays) return [1];
      if (Array.isArray(existingPlan.preferredDays)) return existingPlan.preferredDays.map(Number);
      return String(existingPlan.preferredDays).split(",").map((x) => Number(x.trim())).filter(Number.isFinite);
    };
    const syncOutletVisitDays = (initialDays = null) => {
      const freq = $("#of-freq")?.value || "";
      const wrap = $("#of-visit-days-wrap");
      const box = $("#of-visit-days");
      if (!wrap || !box) return;
      wrap.hidden = !freq;
      if (!freq) { box.innerHTML = ""; return; }
      const selected = new Set(initialDays || [1]);
      const items = freq === "Monthly"
        ? Array.from({ length: 28 }, (_, i) => [i + 1, `Ngày ${i + 1}`])
        : [[1, "Thứ 2"], [2, "Thứ 3"], [3, "Thứ 4"], [4, "Thứ 5"], [5, "Thứ 6"], [6, "Thứ 7"], [0, "Chủ nhật"]];
      box.innerHTML = items.map(([val, lbl]) => `<label class="variant-chip"><input type="checkbox" name="outletPreferredDays" value="${val}" ${selected.has(val) ? "checked" : ""}><span>${escapeHtml(t(lbl))}</span></label>`).join("");
    };
    $("#of-freq")?.addEventListener("change", () => syncOutletVisitDays());
    syncOutletVisitDays(parseExistingDays());

    $("#outlet-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      clearFieldErrors(form);
      showErrorSummary(form);
      const customFieldInput = readCustomFieldValues(form, schema);
      if (showFieldErrors(form, customFieldInput.errors)) {
        showErrorSummary(form, customFieldInput.errors);
        return;
      }
      const fd = new FormData(form);
      // Trường chuẩn bị ẩn theo ngành không có trên form: giữ giá trị đang lưu thay vì xóa.
      const fieldOrRow = (name, fallback = null) => (form.elements[name] ? (fd.get(name) || null) : (row?.[name] ?? fallback));
      const visitFreq = String(fd.get("visitFrequencyType") || "").trim();
      const preferredDays = Array.from(form.querySelectorAll('input[name="outletPreferredDays"]:checked'))
        .map((c) => Number(c.value)).filter(Number.isFinite);
      if (visitFreq && !fd.get("salesRepresentativeId")) {
        $("#modal-error").textContent = t("Vui lòng chọn Nhân sự phụ trách để lưu tần suất viếng thăm.");
        return;
      }
      if (visitFreq && !preferredDays.length) {
        $("#modal-error").textContent = t("Chọn ít nhất một ngày ưu tiên viếng thăm.");
        return;
      }
      const body = {
        code: row?.code || fd.get("code"), name: fd.get("name"), channel: row?.channel || fd.get("channel") || "GT",
        outletType: fieldOrRow("outletType", "Retail") || "Retail",
        distributorId: fd.get("distributorId") || null, chainId: fieldOrRow("chainId"),
        territoryId: fd.get("territoryId") || null, routeId: fieldOrRow("routeId"),
        salesRepresentativeId: fd.get("salesRepresentativeId") || null,
        phone: fd.get("phone") || null, representativeBirthDate: fieldOrRow("representativeBirthDate"),
        taxNumber: fieldOrRow("taxNumber"), provinceCode: fd.get("provinceCode") || null,
        wardCode: fd.get("wardCode") || null,
        province: form.elements.provinceCode?.selectedOptions?.[0]?.value ? form.elements.provinceCode.selectedOptions[0].text : null,
        ward: form.elements.wardCode?.selectedOptions?.[0]?.value ? form.elements.wardCode.selectedOptions[0].text : null,
        address: fd.get("address") || null, oldAddress: fieldOrRow("oldAddress"),
        latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null,
        longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null,
        status: isEdit ? (row?.status || "Active") : "Active",
        customFields: customFieldInput.values
      };
      try {
        const savedOutlet = await api(isEdit ? `/api/dms/outlets/${encodeURIComponent(row.id)}` : "/api/dms/outlets", { method: isEdit ? "PUT" : "POST", body });
        const savedOutletId = savedOutlet?.id || row?.id;
        if (visitFreq && savedOutletId && fd.get("salesRepresentativeId")) {
          const oldDays = parseExistingDays().sort((a, b) => a - b).join(",");
          const newDays = [...preferredDays].sort((a, b) => a - b).join(",");
          const planChanged = !existingPlan ||
            existingPlan.frequencyType !== visitFreq ||
            oldDays !== newDays ||
            String(existingPlan.employeeId) !== String(fd.get("salesRepresentativeId"));
          if (planChanged) {
            if (existingPlan?.id) {
              await api(`/api/dms/visit-plans/${encodeURIComponent(existingPlan.id)}/deactivate`, { method: "POST", body: {} }).catch(() => {});
            }
            await api("/api/dms/visit-plans", {
              method: "POST",
              body: {
                outletId: savedOutletId,
                employeeId: fd.get("salesRepresentativeId"),
                routeId: fd.get("routeId") || null,
                frequencyType: visitFreq,
                visitsPerPeriod: preferredDays.length,
                preferredDays,
                effectiveFrom: formatDateInput(new Date()),
                effectiveTo: null
              }
            });
          }
        }
        closeModal(); toast(isEdit ? "Đã cập nhật điểm bán." : "Đã tạo điểm bán.", "success"); load();
      } catch (e) {
        showFormApiError(form, e);
      }
    });
  }

  $("#btn-create-outlet")?.addEventListener("click", () => openOutletForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    if (rowAction === "detail") {
      try {
        const full = await api(`/api/dms/outlets/${encodeURIComponent(id)}`);
        if (!isViewActive(content)) return;
        // Nháp (tab Nháp) chỉ xem trên web: không có nút Chỉnh sửa.
        const detailOptions = isDraftTab ? {} : { onEdit: () => openOutletForm(full), permResource: "outlets" };
        return showRecordDetailsModal(full, "Chi tiết điểm bán", "Outlet", customFieldDetailHtml(outletSchema, full.customFields), detailOptions);
      }
      catch (e) { return toast(e.message, "error"); }
    }
    if (rowAction === "edit") {
      try {
        const full = await api(`/api/dms/outlets/${encodeURIComponent(id)}`);
        if (!isViewActive(content)) return;
        return openOutletForm(full);
      }
      catch (e) { return toast(e.message, "error"); }
    }
    if (rowAction === "delete") {
      if (!confirm(t("Xóa điểm bán này?"))) return;
      try { await api(`/api/dms/outlets/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa điểm bán.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
  });
  await load();
}
