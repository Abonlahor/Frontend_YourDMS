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
import { bindCustomFieldFilterBar, customFieldFilterBarHtml, showErrorSummary, showLoadError } from "./ui-table.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";
import { permAttr } from "./permission-guard.js";
import { bindDataTransferToolbar, dataTransferButtonsHtml } from "./data-transfer.js";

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
  if (pageId === "employees") return renderEmployeesAndKpi(content);
  if (pageId === "attendance") return renderAttendanceAndWorkPlans(content);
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
  content.innerHTML = `${pageHeading("Nhà phân phối (kênh GT)", "Quản lý NPP và vùng phủ địa bàn GT (1 địa bàn = 1 NPP).", `<button class="button button-primary" id="btn-create-dist" type="button" ${permAttr("distributors", "create")} data-write-action>＋ Thêm NPP</button>`)}<div id="dist-region">${loadingPanel()}</div>`;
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
        { id: "coverage", label: "Vùng phủ GT" },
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
        showModal("Vùng phủ địa bàn GT", `NPP: ${row?.name || ""}`, `<form id="cov-form"><div class="switch-grid">${gtTerritories.map((t) =>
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

// 3. TERRITORIES (Vùng -> Miền -> Địa bàn, GT & MT)
async function renderTerritories(content) {
  setBreadcrumbs("Địa bàn (vùng / miền / địa bàn)");
  const tabs = [
    { label: "Vùng", value: "Vùng" },
    { label: "Miền", value: "Miền" },
    { label: "Địa bàn", value: "Địa bàn" },
    { label: "Phân công phường (NV)", value: "ward-assignments" }
  ];
  if (!["Vùng", "Miền", "Địa bàn", "ward-assignments"].includes(state.territoryTab)) state.territoryTab = "Vùng";
  const isWardAssignTab = state.territoryTab === "ward-assignments";
  const addBtnText = isWardAssignTab ? "＋ Phân công phường cho nhân viên" : `＋ Thêm ${state.territoryTab.toLowerCase()}`;
  content.innerHTML = `${pageHeading("Cây địa bàn 3 cấp & phân công phường", "Vùng → Miền → Địa bàn. GT: 1 địa bàn = 1 NPP; MT: gắn chuỗi. Phân công phường cho nhân viên chỉ chọn từ các phường của NPP.", hasPermission("territories", "create") || (isWardAssignTab && hasPermission("territories", "update")) ? `<button class="button button-primary" id="btn-create-terr" type="button">${escapeHtml(addBtnText)}</button>` : "")}${renderTabs(tabs, state.territoryTab)}<div id="terr-region">${loadingPanel()}</div>`;
  const region = $("#terr-region");

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const all = normalizeArray(await api("/api/dms/territories", { signal: loadTicket.signal }));
      if (!loadTicket.isCurrent()) return;
      state.allTerritories = all;
      if (isWardAssignTab) {
        const waRows = normalizeArray(await api(withDeletedQuery("/api/dms/ward-assignments"), { signal: loadTicket.signal }));
        if (!loadTicket.isCurrent()) return;
        state.pageData = waRows;
        const drawWa = () => renderDataTable(region, {
          rows: state.pageData, search: state.search,
          onSearch: (v, cb) => { state.search = v; drawWa(); cb(); },
          columns: [
            ["distributorName", "Nhà phân phối"],
            ["employeeName", "Nhân viên"],
            ["provinceName", "Tỉnh/thành"],
            ["wardName", "Phường/xã"],
            ["wardCode", "Mã phường"],
            ["salesAreaName", "Địa bàn bán hàng"],
            ["isActive", "Trạng thái"]
          ],
          actions: [{ id: "delete-wa", label: "Gỡ phân công", danger: true }],
          bulkDeleteUrl: "/api/dms/ward-assignments",
          ...trashFilterOptions("ward-assignments", load)
        });
        drawWa();
        return;
      }
      const terrList = state.filters?.showDeleted
        ? normalizeArray(await api("/api/dms/territories?onlyDeleted=true", { signal: loadTicket.signal }))
        : all;
        if (!loadTicket.isCurrent()) return;
      const rows = terrList.filter((x) => x.level === state.territoryTab);
      state.pageData = rows;
      const cols = state.territoryTab === "Địa bàn"
        ? [["code", "Mã"], ["name", "Tên địa bàn"], ["channel", "Kênh"], ["province", "Tỉnh/thành"], ["ward", "Phường/xã"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"]]
        : [["code", "Mã"], ["name", "Tên"], ["channel", "Kênh"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]];
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        columns: cols,
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
        bulkDeleteUrl: "/api/dms/territories",
        ...trashFilterOptions("territories", load)
      });
      draw();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openWardAssignForm() {
    const [dists, emps, terrs] = await Promise.all([
      api("/api/dms/distributors").catch(() => []),
      api("/api/dms/employees?channel=GT").catch(() => []),
      api("/api/dms/territories?level=Địa bàn&channel=GT").catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    const distList = normalizeArray(dists);
    const empList = normalizeArray(emps);
    const areaList = normalizeArray(terrs);
    showModal(
      "Phân công phường bán hàng cho nhân viên",
      "Chỉ được phân công các phường/xã nằm trong địa bàn phân phối của NPP được chọn.",
      `<form id="wa-form"><div class="form-grid">
        <label class="field">Nhà phân phối (GT) *<select name="distributorId" id="wa-dist" required>${selectOptionsHtml(distList, "", "Chọn NPP")}</select></label>
        <label class="field">Nhân viên phụ trách (SR/SS) *<select name="employeeId" id="wa-emp" required>${selectOptionsHtml(empList, "", "Chọn nhân viên", "id", (e) => `${e.fullName} (${e.dmsRole || "NV"})`)}</select></label>
        <label class="field full">Tên khu vực bán hàng (tùy chọn)<input name="salesAreaName" placeholder="VD: Cụm phường trung tâm"></label>
        <div class="field full"><span>Phường/Xã thuộc địa bàn NPP *</span><div id="wa-wards-box" style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:10px"><div class="empty-state">Chọn NPP trước để tải phường/xã của NPP.</div></div></div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu phân công</button></div></form>`,
      true
    );

    const syncNppWards = () => {
      const distId = $("#wa-dist")?.value || "";
      const box = $("#wa-wards-box");
      if (!box) return;
      if (!distId) {
        box.innerHTML = `<div class="empty-state">Chọn NPP trước để tải phường/xã của NPP.</div>`;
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
      if (!wardItems.length) {
        box.innerHTML = `<div class="empty-state">NPP này chưa có địa bàn phường/xã nào đang hoạt động.</div>`;
        return;
      }
      box.innerHTML = `<div class="switch-grid">${wardItems.map((w) => `<label class="switch-card"><input type="checkbox" name="waWardCodes" value="${escapeHtml(w.code)}"><div><strong>${escapeHtml(w.name)} (${escapeHtml(w.code)})</strong><small>${escapeHtml(w.areaName)}</small></div></label>`).join("")}</div>`;
    };
    $("#wa-dist")?.addEventListener("change", syncNppWards);

    $("#wa-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const wardCodes = $$("#wa-wards-box input[name='waWardCodes']:checked").map((x) => x.value);
      if (!wardCodes.length) {
        $("#modal-error").textContent = "Vui lòng chọn ít nhất một phường/xã.";
        return;
      }
      try {
        await api("/api/dms/ward-assignments", {
          method: "POST",
          body: {
            distributorId: fd.get("distributorId"),
            employeeId: fd.get("employeeId"),
            wardCodes,
            salesAreaName: fd.get("salesAreaName") || null
          }
        });
        closeModal(); toast("Đã lưu phân công phường bán hàng cho nhân viên.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  async function openTerrForm(row = null) {
    const isEdit = Boolean(row);
    const level = state.territoryTab;
    const isRegion = level === "Vùng";
    const isArea = level === "Địa bàn";
    const [dists, chains, emps, provs] = await Promise.all([
      isArea ? api("/api/dms/distributors").catch(() => []) : Promise.resolve([]),
      isRegion ? api("/api/dms/chains").catch(() => []) : Promise.resolve([]),
      api("/api/dms/employees").catch(() => []),
      isArea ? api("/api/dms/master/provinces").catch(() => []) : Promise.resolve([])
    ]);
    if (!isViewActive(content)) return;
    const parentLevel = level === "Miền" ? "Vùng" : "Miền";
    const allParents = (state.allTerritories || []).filter((t) => t.level === parentLevel);
    const initialChannel = row?.channel || "GT";
    const parentsForChannel = (ch) => allParents.filter((t) => !t.channel || t.channel === ch);
    const today = formatDateInput(new Date());
    const formHint = isRegion
      ? "GT > Vùng > Miền > Địa bàn; MT > Chuỗi > Vùng > Miền > Địa bàn."
      : level === "Miền"
        ? "Kế thừa kênh và chuỗi (nếu MT) từ Vùng cha."
        : "Kế thừa từ Miền cha; kênh GT bắt buộc chọn NPP.";

    showModal(isEdit ? `Sửa ${level}` : `Thêm ${level}`, formHint, `<form id="terr-form"><div class="form-grid">
      <label class="field">Tên ${escapeHtml(level)} *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Kênh *<select name="channel" id="tf-channel"><option value="GT" ${initialChannel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${initialChannel === "MT" ? "selected" : ""}>MT</option></select></label>
      ${!isRegion ? `<label class="field">Cấp cha (${escapeHtml(parentLevel)}) *<select name="parentId" id="tf-parent" required>${selectOptionsHtml(parentsForChannel(initialChannel), row?.parentId, `Chọn ${parentLevel}`, "id", (t) => `${t.name} (${t.channel})`)}</select></label>` : ""}
      ${isRegion ? `<label class="field" id="tf-chain-wrap">Hệ thống chuỗi (MT)<select name="chainId" id="tf-chain">${selectOptionsHtml(normalizeArray(chains), row?.chainId, "Chọn chuỗi")}</select></label>` : ""}
      ${isArea ? `<label class="field" id="tf-dist-wrap">Nhà phân phối (GT)<select name="distributorId" id="tf-dist">${selectOptionsHtml(normalizeArray(dists), row?.distributorId, "Chọn NPP")}</select></label>` : ""}
      <label class="field">Nhân sự quản lý<select name="managerId">${selectOptionsHtml(normalizeArray(emps), row?.managerId, "Chọn quản lý", "id", (e) => `${e.fullName} (${e.dmsRole || "NV"})`)}</select></label>
      ${isArea ? `
        <label class="field">Tỉnh/thành (34 tỉnh) *<select name="provinceCode" id="tf-prov" required>${selectOptionsHtml(normalizeArray(provs), row?.provinceCode, "Chọn tỉnh/thành", "code", (p) => p.name)}</select></label>
        <div class="field full"><span>${escapeHtml(t("Phường/xã (chọn ít nhất 1 phường/xã) *"))}</span><div id="tf-wards-box" style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:10px"><div class="empty-state">${escapeHtml(t("Chọn tỉnh/thành trước"))}</div></div></div>
      ` : ""}
      <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}" required></label>
      <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}"></label>
      <label class="field">Trạng thái<select name="isActive"><option value="true" ${row?.isActive !== false ? "selected" : ""}>Đang bật</option><option value="false" ${row?.isActive === false ? "selected" : ""}>Đã tắt</option></select></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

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
        $("#tf-parent").innerHTML = selectOptionsHtml(list, keep, `Chọn ${parentLevel}`, "id", (t) => `${t.name} (${t.channel})`);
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
      return computeOccupiedWardsMap(state.allTerritories, {
        excludingId: row?.id || null,
        channel: ch,
        chainId: chId,
        effectiveFrom: form.elements?.effectiveFrom?.value ?? today,
        effectiveTo: form.elements?.effectiveTo?.value ?? "",
        isActive: (form.elements?.isActive?.value ?? "true") === "true"
      });
    };

    if ($("#tf-prov") && $("#tf-wards-box")) {
      const initWards = Array.isArray(row?.wardCodes) && row.wardCodes.length
        ? row.wardCodes
        : (row?.wardCode ? [row.wardCode] : []);
      wardController = bindProvinceWardMultiSelect($("#tf-prov"), $("#tf-wards-box"), row?.provinceCode || "", initWards, api, getConflicts);
      for (const el of [$("#tf-parent"), $("#tf-channel"), $("#terr-form [name='effectiveFrom']"), $("#terr-form [name='effectiveTo']"), $("#terr-form [name='isActive']")]) {
        el?.addEventListener("change", () => wardController?.refreshConflicts?.());
      }
    }

    $("#terr-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      const fd = new FormData(form);
      const selectedParent = !isRegion ? allParents.find((p) => String(p.id) === String(fd.get("parentId"))) : null;
      const channel = selectedParent?.channel || fd.get("channel");
      const provOpt = (form.elements?.provinceCode || $("#tf-prov"))?.selectedOptions?.[0];
      const checkedWards = isArea ? $$("#tf-wards-box input[name='wardCodes']:checked") : [];
      if (isArea && checkedWards.length === 0) {
        $("#modal-error").textContent = t("Vui lòng chọn ít nhất 1 phường/xã cho địa bàn.");
        return;
      }
      const conflicts = getConflicts();
      const conflictedWard = checkedWards.find((chk) => conflicts.has(String(chk.value)));
      if (conflictedWard) {
        const owner = conflicts.get(String(conflictedWard.value));
        $("#modal-error").textContent = `${conflictedWard.dataset?.wardName || conflictedWard.value}: ${t("Đã thuộc")} ${owner.territoryName}.`;
        return;
      }
      const wardCodes = checkedWards.map((chk) => chk.value);
      const wardNames = checkedWards.map((chk) => chk.dataset?.wardName || chk.value);
      const body = {
        name: fd.get("name"),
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
        isActive: fd.get("isActive") === "true"
      };
      try {
        await api(isEdit ? `/api/dms/territories/${encodeURIComponent(row.id)}` : "/api/dms/territories", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast(`Đã lưu ${level.toLowerCase()}.`, "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-terr")?.addEventListener("click", () => isWardAssignTab ? openWardAssignForm() : openTerrForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (rowAction === "delete-wa") {
      if (!confirm(t("Gỡ phân công phường này khỏi nhân viên?"))) return;
      try { await api(`/api/dms/ward-assignments/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã gỡ phân công phường.", "success"); load(); } catch (e) { toast(e.message, "error"); }
      return;
    }
    if (rowAction === "detail" && row) {
      const children = (state.allTerritories || []).filter((t) => String(t.parentId) === String(row.id));
      const childHtml = children.length
        ? `<div class="panel-header" style="margin:18px 0 10px"><h2>${escapeHtml(t(row.level === "Vùng" ? "Miền trực thuộc" : "Địa bàn trực thuộc"))}</h2></div><div class="detail-grid">${children.map((c) => `<div class="detail-item"><small>${escapeHtml(c.code)}</small><strong>${escapeHtml(c.name)} (${escapeHtml(c.channel)})</strong></div>`).join("")}</div>`
        : "";
      return showRecordDetailsModal(row, `Chi tiết ${row.level || state.territoryTab}`, "Territory", childHtml, { onEdit: () => openTerrForm(row) });
    }
    if (rowAction === "edit" && row) return openTerrForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa địa bàn này?"))) return;
      try { await api(`/api/dms/territories/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa địa bàn.", "success"); load(); } catch (e) { toast(e.message, "error"); }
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

// 4. ROUTES (Tuyến bán hàng GT & MT + Gán Outlet + Điều chuyển tuyến DOA)
async function renderRoutes(content) {
  setBreadcrumbs("Tuyến bán hàng");
  content.innerHTML = `${pageHeading("Tuyến bán hàng (route)", "Tuyến tách riêng khỏi địa bàn; đồng bộ kênh GT/MT và hỗ trợ điều chuyển tuyến qua DOA.", `${hasPermission("routes", "update") ? `<button class="button" id="btn-transfer-route" type="button">⇄ Điều chuyển tuyến</button>` : ""}${hasPermission("routes", "create") ? `<button class="button button-primary" id="btn-create-route" type="button">＋ Thêm tuyến</button>` : ""}`)}<div id="route-region">${loadingPanel()}</div>`;
  const region = $("#route-region");

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const ch = state.filters?.channel || "";
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (ch) params.set("channel", ch);
      if (state.search) params.set("search", state.search);
      if (state.sortBy) { params.set("sortBy", state.sortBy); params.set("sortDir", state.sortDir); }
      const res = await api(withDeletedQuery(`/api/dms/routes?${params}`), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      state.pageData = normalizeArray(res);
      state.totalCount = Number(res?.total ?? state.pageData.length);
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.totalCount,
        onPageChange: (p) => { state.pageNumber = p; load(); },
        onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; load(); },
        onServerSearch: (v) => { state.search = v; state.pageNumber = 1; load(); },
        onSortChange: () => { state.pageNumber = 1; load(); },
        toolbarHtml: `<select id="route-ch-filter" class="filter-control"><option value="">Tất cả kênh</option><option value="GT" ${ch === "GT" ? "selected" : ""}>GT</option><option value="MT" ${ch === "MT" ? "selected" : ""}>MT</option></select>`,
        columns: [["name", "Tên tuyến"], ["channel", "Kênh"], ["colorHex", "Màu"], ["effectiveFrom", "Từ ngày"], ["isActive", "Trạng thái"]],
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "outlets", label: "Gán điểm bán" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
        bulkDeleteUrl: "/api/dms/routes",
        ...trashFilterOptions("routes", load)
      });
      draw();
      $("#route-ch-filter")?.addEventListener("change", (e) => { state.filters = { ...state.filters, channel: e.target.value }; load(); });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openRouteForm(row = null) {
    const isEdit = Boolean(row);
    const [terrs, dists, chains, emps, existingRoutes] = await Promise.all([
      api("/api/dms/territories").catch(() => []),
      api("/api/dms/distributors").catch(() => []),
      api("/api/dms/chains").catch(() => []),
      api("/api/dms/employees").catch(() => []),
      isEdit ? Promise.resolve([]) : api("/api/dms/routes").catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    const areas = normalizeArray(terrs).filter((t) => t.level === "Địa bàn");
    const allTerrs = areas.length ? areas : normalizeArray(terrs);
    const allEmps = normalizeArray(emps);
    const initialCh = row?.channel || "GT";
    const terrsForCh = (ch) => allTerrs.filter((t) => !t.channel || t.channel === ch);
    const empsForCh = (ch) => allEmps.filter((e) => !e.businessChannel || e.businessChannel === ch || e.businessChannel === "Shared");
    const today = formatDateInput(new Date());
    const routeCodeValue = isEdit ? (row?.code || "") : computeNextRouteCode(normalizeArray(existingRoutes));
    showModal(isEdit ? "Sửa tuyến bán hàng" : "Thêm tuyến bán hàng", "Tuyến phải gắn đúng địa bàn và nhân sự cùng kênh.", `<form id="route-form"><div class="form-grid">
      <label class="field">Mã tuyến (tự tăng)<input name="code" value="${escapeHtml(routeCodeValue)}" placeholder="Route-01" readonly></label>
      <label class="field">Tên tuyến *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Kênh *<select name="channel" id="rf-ch" ${isEdit ? "disabled" : ""}><option value="GT" ${initialCh === "GT" ? "selected" : ""}>GT</option><option value="MT" ${initialCh === "MT" ? "selected" : ""}>MT</option></select></label>
      <label class="field">Địa bàn *<select name="territoryId" id="rf-terr" required ${isEdit ? "disabled" : ""}>${selectOptionsHtml(terrsForCh(initialCh), row?.territoryId, "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`)}</select></label>
      <label class="field" id="rf-dist-wrap">NPP (GT)<select name="distributorId" id="rf-dist" ${isEdit ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(dists), row?.distributorId, "Theo địa bàn / chọn NPP")}</select></label>
      <label class="field" id="rf-chain-wrap">Chuỗi (MT)<select name="chainId" id="rf-chain" ${isEdit ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(chains), row?.chainId, "Theo địa bàn / chọn chuỗi")}</select></label>
      <label class="field">Nhân sự phụ trách<select name="employeeId" id="rf-emp">${selectOptionsHtml(empsForCh(initialCh), row?.employeeId, "Chọn nhân sự", "id", (e) => `${e.fullName} (${e.businessChannel || ""})`)}</select></label>
      <label class="field">Điểm bắt đầu<input name="startLocation" id="rf-start" value="${escapeHtml(row?.startLocation || "")}" placeholder="Ví dụ: Kho trung tâm / Văn phòng"></label>
      <label class="field">Điểm kết thúc<input name="endLocation" id="rf-end" value="${escapeHtml(row?.endLocation || "")}" placeholder="Ví dụ: Điểm cuối tuyến / Kho"></label>
      <label class="field">Sai số GPS cho phép (m)<input name="allowedGpsRadiusMeters" type="number" min="0" value="${row?.allowedGpsRadiusMeters ?? ""}" placeholder="Để trống = kế thừa theo kênh GT/MT"></label>
      <label class="field">Chu kỳ<select name="cycleType" id="rf-cycle"><option value="" ${!row?.cycleType ? "selected" : ""}>Không lặp (1 lần theo lịch)</option><option value="Weekly" ${row?.cycleType === "Weekly" ? "selected" : ""}>Hàng tuần</option><option value="Biweekly" ${row?.cycleType === "Biweekly" ? "selected" : ""}>2 tuần/lần</option><option value="Monthly" ${row?.cycleType === "Monthly" ? "selected" : ""}>Hàng tháng</option></select></label>
      <label class="field">Từ ngày<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}"></label>
      <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}"></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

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
      const dist = normalizeArray(dists).find((d) => String(d.id) === String(distId));
      if (!dist) return "";
      return dist.address ? `${dist.name} - ${dist.address}` : (dist.name || "");
    };

    const applyDefaultRouteLocations = (forceAutoOverwrite = true) => {
      const empId = empSel?.value || row?.employeeId || "";
      const emp = normalizeArray(emps).find((e) => String(e.id) === String(empId));
      if (!isEdit && emp?.distributorId && distSel && !distSel.value && ($("#rf-ch")?.value || initialCh) === "GT") {
        distSel.value = emp.distributorId;
      }
      const effectiveDistId = emp?.distributorId || distSel?.value || row?.distributorId || "";
      const defaultLoc = getDistLocationById(effectiveDistId);
      [startInput, endInput].forEach((input) => {
        if (!input) return;
        const canFill = !input.value.trim() || (forceAutoOverwrite && input.dataset.autoFilled === "1");
        if (canFill && defaultLoc) {
          input.value = defaultLoc;
          input.dataset.autoFilled = "1";
        }
      });
    };

    [startInput, endInput].forEach((input) => {
      input?.addEventListener("input", () => { input.dataset.autoFilled = "0"; });
    });
    empSel?.addEventListener("change", () => applyDefaultRouteLocations(true));
    distSel?.addEventListener("change", () => applyDefaultRouteLocations(true));
    applyDefaultRouteLocations(false);

    if (!isEdit) {
      $("#rf-ch")?.addEventListener("change", () => {
        const ch = $("#rf-ch").value;
        const terrSel = $("#rf-terr");
        if (terrSel) terrSel.innerHTML = selectOptionsHtml(terrsForCh(ch), "", "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`);
        if (empSel) empSel.innerHTML = selectOptionsHtml(empsForCh(ch), "", "Chọn nhân sự", "id", (e) => `${e.fullName} (${e.businessChannel || ""})`);
        applyDefaultRouteLocations(true);
      });
    }

    $("#route-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const body = {
        code: isEdit ? row.code : null,
        name: fd.get("name"),
        channel: row?.channel || fd.get("channel"),
        territoryId: row?.territoryId || fd.get("territoryId"),
        distributorId: fd.get("distributorId") || null,
        chainId: fd.get("chainId") || null,
        employeeId: fd.get("employeeId") || null,
        colorHex: row?.colorHex || "#1976D2",
        startLocation: String(fd.get("startLocation") || "").trim() || null,
        endLocation: String(fd.get("endLocation") || "").trim() || null,
        allowedGpsRadiusMeters: String(fd.get("allowedGpsRadiusMeters") || "").trim() !== ""
          ? Number(fd.get("allowedGpsRadiusMeters"))
          : null,
        cycleType: String(fd.get("cycleType") || "").trim() || null,
        effectiveFrom: fd.get("effectiveFrom") || null,
        effectiveTo: fd.get("effectiveTo") || null
      };
      try {
        await api(isEdit ? `/api/dms/routes/${encodeURIComponent(row.id)}` : "/api/dms/routes", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu tuyến bán hàng.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-route")?.addEventListener("click", () => openRouteForm());
  $("#btn-transfer-route")?.addEventListener("click", async () => {
    const [outlets, routes] = await Promise.all([
      api("/api/dms/outlets?page=1&pageSize=200").catch(() => []),
      api("/api/dms/routes").catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    showModal("Yêu cầu điều chuyển tuyến (DOA)", "Gửi phiếu duyệt điều chuyển điểm bán sang tuyến mới.", `<form id="trf-form"><div class="form-grid">
      <label class="field full">Điểm bán *<select name="outletId" required>${selectOptionsHtml(normalizeArray(outlets), "", "Chọn điểm bán", "id", (o) => `${o.name} (${o.channel})`)}</select></label>
      <label class="field full">Tuyến đích (cùng kênh) *<select name="targetRouteId" required>${selectOptionsHtml(normalizeArray(routes), "", "Chọn tuyến đích", "id", (r) => `${r.name} (${r.channel})`)}</select></label>
      <label class="field full">Lý do<textarea name="reason" placeholder="Nhập lý do điều chuyển"></textarea></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gửi yêu cầu DOA</button></div></form>`);
    $("#trf-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try {
        await api("/api/dms/routes/transfer-requests", { method: "POST", body: { outletId: fd.get("outletId"), targetRouteId: fd.get("targetRouteId"), reason: fd.get("reason") || null } });
        closeModal(); toast("Đã gửi phiếu điều chuyển tuyến vào DOA.", "success");
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  });

  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (rowAction === "detail" && row) {
      let detail = row;
      try {
        const fetched = await api(`/api/dms/routes/${encodeURIComponent(id)}`);
        if (!isViewActive(content)) return;
        if (fetched) detail = fetched;
      } catch { /* fallback to row */ }

      const outlets = Array.isArray(detail.outlets) ? detail.outlets : [];
      const { outlets: _omitOutlets, colorHex: _omitColor, ...cleanDetail } = detail;
      const gpsLabel = detail.allowedGpsRadiusMeters != null
        ? `${detail.allowedGpsRadiusMeters} m (Riêng của tuyến)`
        : detail.effectiveGpsRadiusMeters != null
          ? `${detail.effectiveGpsRadiusMeters} m (Kế thừa kênh ${detail.channel || "GT/MT"})`
          : "Chưa cấu hình";

      const freqLabels = { Weekly: "Hàng tuần", Biweekly: "2 tuần/lần", Monthly: "Hàng tháng" };
      const outletRows = outlets.map((o, idx) => `
        <tr>
          <td>${o.sequenceOrder ?? (idx + 1)}</td>
          <td><strong>${escapeHtml(o.code || o.outletCode || "—")}</strong></td>
          <td>${escapeHtml(o.name || o.outletName || "—")}</td>
          <td>${escapeHtml(o.address || "—")}</td>
          <td>${escapeHtml(t(freqLabels[o.frequencyType] || o.frequencyType || "Chưa gán MCP"))}</td>
          <td>${o.visitsPerPeriod != null ? escapeHtml(String(o.visitsPerPeriod)) : "—"}</td>
          <td>${escapeHtml(o.preferredDays || "—")}</td>
        </tr>
      `).join("");

      const extraHtml = `
        <div class="detail-section">
          <div class="detail-section-title"><span>Lộ trình &amp; sai số GPS</span></div>
          <div class="detail-route-banner">
            <div class="detail-route-stat"><small>Điểm bắt đầu</small><strong>${escapeHtml(detail.startLocation || "Chưa cấu hình")}</strong></div>
            <div class="detail-route-stat"><small>Điểm kết thúc</small><strong>${escapeHtml(detail.endLocation || "Chưa cấu hình")}</strong></div>
            <div class="detail-route-stat"><small>Sai số GPS cho phép</small><strong>${escapeHtml(gpsLabel)}</strong></div>
          </div>
        </div>
        <div class="detail-section">
          <div class="detail-section-title"><span>Khách hàng &amp; tần suất viếng thăm (MCP)</span><span class="badge">${outlets.length} điểm bán</span></div>
          ${outlets.length
            ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>STT</th><th>Mã ĐB</th><th>Khách hàng</th><th>Địa chỉ</th><th>Tần suất</th><th>Số lần/kỳ</th><th>Ngày ưu tiên</th></tr></thead><tbody>${outletRows}</tbody></table></div>`
            : `<div style="color:var(--muted);font-size:13px">Chưa gắn khách hàng / tần suất viếng thăm cho tuyến này.</div>`}
        </div>
      `;

      return showRecordDetailsModal(cleanDetail, "Chi tiết tuyến bán hàng", "Route", extraHtml, { onEdit: () => openRouteForm(detail) });
    }
    if (rowAction === "edit" && row) return openRouteForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa tuyến này?"))) return;
      try { await api(`/api/dms/routes/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa tuyến.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "outlets" && row) {
      const [assigned, allOutlets] = await Promise.all([
        api(`/api/dms/routes/${encodeURIComponent(id)}/outlets`).catch(() => []),
        api(`/api/dms/outlets?channel=${encodeURIComponent(row.channel)}&page=1&pageSize=200`).catch(() => [])
      ]);
      if (!isViewActive(content)) return;
      const assignedMap = new Map(normalizeArray(assigned).map((x) => [String(x.outletId), x]));
      const items = normalizeArray(allOutlets);
      showModal(`Gán điểm bán & tần suất trên tuyến: ${row.name}`, `Chỉ hiển thị điểm bán thuộc kênh ${row.channel}. Tần suất lưu trực tiếp trên tuyến để tính lịch hôm nay động.`, `<form id="ro-form"><div style="max-height:380px;overflow:auto;display:grid;gap:8px">${items.map((o, i) => {
        const cur = assignedMap.get(String(o.id));
        const checked = Boolean(cur);
        const seq = cur?.sequenceOrder ?? i + 1;
        const freq = cur?.frequencyType || row.cycleType || "Weekly";
        const days = cur?.preferredDays || "1";
        return `<div class="line-item-row" style="grid-template-columns:2fr 80px 120px 110px;gap:8px;align-items:center">
          <label class="check-inline"><input type="checkbox" class="ro-chk" value="${escapeHtml(o.id)}" ${checked ? "checked" : ""}><span>${escapeHtml(o.name)} (${escapeHtml(o.code)})</span></label>
          <input type="number" class="ro-seq" data-oid="${escapeHtml(o.id)}" value="${seq}" min="1" title="Thứ tự">
          <select class="ro-freq" data-oid="${escapeHtml(o.id)}"><option value="Weekly" ${freq === "Weekly" ? "selected" : ""}>Hàng tuần</option><option value="Biweekly" ${freq === "Biweekly" ? "selected" : ""}>2 tuần/lần</option><option value="Monthly" ${freq === "Monthly" ? "selected" : ""}>Hàng tháng</option></select>
          <input type="text" class="ro-days" data-oid="${escapeHtml(o.id)}" value="${escapeHtml(days)}" placeholder="VD: 1,3,5" title="Thứ ưu tiên (0=CN,1=T2..6=T7) hoặc ngày">
        </div>`;
      }).join("") || `<div class="empty-state">Không có điểm bán kênh ${escapeHtml(row.channel)}.</div>`}</div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu danh sách</button></div></form>`, true);
      $("#ro-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const outlets = $$("#ro-form .ro-chk:checked").map((chk) => {
          const oid = chk.value;
          const seqInput = $(`#ro-form .ro-seq[data-oid="${oid}"]`);
          const freqVal = $(`#ro-form .ro-freq[data-oid="${oid}"]`)?.value || "Weekly";
          const daysVal = $(`#ro-form .ro-days[data-oid="${oid}"]`)?.value?.trim() || "1";
          const visitsCount = daysVal.split(",").map((x) => x.trim()).filter(Boolean).length || 1;
          return { outletId: oid, sequenceOrder: Number(seqInput?.value || 1), frequencyType: freqVal, visitsPerPeriod: visitsCount, preferredDays: daysVal };
        });
        try {
          await api(`/api/dms/routes/${encodeURIComponent(id)}/outlets`, { method: "PUT", body: { outlets } });
          closeModal(); toast("Đã cập nhật điểm bán & tần suất trên tuyến.", "success");
        } catch (e) { $("#modal-error").textContent = e.message; }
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

// 6. EMPLOYEES, ASSIGNMENTS & KPI FORMULA BUILDER
async function renderEmployeesAndKpi(content) {
  setBreadcrumbs("Đội ngũ & KPI");
  if (!["employees", "kpi-config", "kpis"].includes(state.tab)) state.tab = "employees";
  const tabs = [
    { label: "Nhân sự & phân công", value: "employees" },
    { label: "Công thức KPI (builder)", value: "kpi-config" },
    { label: "Bảng điểm KPI đội ngũ", value: "kpis" }
  ];
  const topBtn = state.tab === "employees"
    ? (hasPermission("employees", "create") ? `<button class="button button-primary" id="btn-create-emp" type="button">＋ Thêm nhân sự</button>` : "")
    : state.tab === "kpi-config"
      ? (hasPermission("kpi", "create") ? `<button class="button button-primary" id="btn-create-kpi" type="button">＋ Tạo bộ KPI</button>` : "") : "";
  content.innerHTML = `${pageHeading("Đội ngũ thị trường & KPI động", "Quản lý cây nhân sự kế thừa cha–con, phân công NPP/địa bàn và công thức KPI tùy biến.", topBtn)}${renderTabs(tabs, state.tab)}<div id="emp-region">${loadingPanel()}</div>`;
  const region = $("#emp-region");

  if (state.tab === "employees") {
    const loadEmp = async () => {
      const loadTicket = beginViewLoad(content, "loadEmp");
      try {
        const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
        if (state.search) params.set("search", state.search);
        if (state.sortBy) { params.set("sortBy", state.sortBy); params.set("sortDir", state.sortDir); }
        const res = await api(withDeletedQuery(`/api/dms/employees?${params}`), { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        state.pageData = normalizeArray(res);
        state.totalCount = Number(res?.total ?? state.pageData.length);
        const draw = () => renderDataTable(region, {
          rows: state.pageData, search: state.search,
          paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.totalCount,
          onPageChange: (p) => { state.pageNumber = p; loadEmp(); },
          onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; loadEmp(); },
          onServerSearch: (v) => { state.search = v; state.pageNumber = 1; loadEmp(); },
          onSortChange: () => { state.pageNumber = 1; loadEmp(); },
          columns: [["employeeNumber", "Mã NV"], ["fullName", "Họ tên"], ["dmsRole", "Vai trò"], ["businessChannel", "Kênh"], ["team", "Nhóm"], ["jobTitle", "Chức danh"]],
          actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "assign", label: "Phân công NPP/Địa bàn" }, { id: "delete", label: "Xóa", danger: true }],
          bulkDeleteUrl: "/api/dms/employees",
          ...trashFilterOptions("employees", loadEmp)
        });
        draw();
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    async function openEmpForm(row = null) {
      const isEdit = Boolean(row);
      const [roles, emps, dists, chains, terrs] = await Promise.all([
        api("/api/dms/roles").catch(() => []),
        api("/api/dms/employees").catch(() => []),
        api("/api/dms/distributors").catch(() => []),
        api("/api/dms/chains").catch(() => []),
        api("/api/dms/territories").catch(() => [])
      ]);
      if (!isViewActive(content)) return;
      const chVal = row?.businessChannel || "GT";
      showModal(isEdit ? "Cập nhật nhân sự" : "Thêm nhân sự DMS", "Gắn vai trò động (hoặc mã vai trò), kênh GT/MT/Shared và quản lý trực tiếp (kế thừa cha–con).", `<form id="emp-form"><div class="form-grid">
        <label class="field">Mã nhân viên *<input name="employeeNumber" value="${escapeHtml(row?.employeeNumber || "")}" ${isEdit ? "readonly" : "required"}></label>
        <label class="field">Họ và tên *<input name="fullName" value="${escapeHtml(row?.fullName || "")}" required></label>
        <label class="field">Kênh *<select name="businessChannel" id="ef-ch" required><option value="GT" ${chVal === "GT" ? "selected" : ""}>GT</option><option value="MT" ${chVal === "MT" ? "selected" : ""}>MT</option><option value="Shared" ${chVal === "Shared" ? "selected" : ""}>Dùng chung (GT &amp; MT)</option></select></label>
        <label class="field">Vai trò phân quyền<select name="roleId">${selectOptionsHtml(normalizeArray(roles), row?.roleId || "", "Chọn vai trò", "id", (r) => `${r.name} (${r.code} · ${r.channel})`)}</select></label>
        <label class="field">Cấp bậc DMS (nếu chưa gắn vai trò)<select name="dmsRole">${staticOptionsHtml(DMS_ROLE_OPTIONS, row?.dmsRole || "", "Tự lấy theo vai trò")}</select></label>
        <label class="field">Quản lý trực tiếp (cấp cha)<select name="managerId">${selectOptionsHtml(normalizeArray(emps).filter((e) => !isEdit || String(e.id) !== String(row.id)), row?.managerId || "", "Không có", "id", (e) => `${e.fullName} (${e.dmsRole || "NV"})`)}</select></label>
        <label class="field" id="ef-dist-wrap">NPP mặc định (GT)<select name="distributorId" id="ef-dist">${selectOptionsHtml(normalizeArray(dists), row?.distributorId || "", "Chọn NPP")}</select></label>
        <label class="field" id="ef-chain-wrap">Chuỗi mặc định (MT)<select name="chainId" id="ef-chain">${selectOptionsHtml(normalizeArray(chains), row?.chainId || "", "Chọn chuỗi")}</select></label>
        <label class="field">Địa bàn<select name="territoryId">${selectOptionsHtml(normalizeArray(terrs), row?.territoryId || "", "Chọn địa bàn", "id", (t) => `${t.level}: ${t.name}`)}</select></label>
        <label class="field">Nhóm công tác<input name="team" value="${escapeHtml(row?.team || "")}"></label>
        ${!isEdit ? `<label class="field">Mật khẩu tạo user (tùy chọn, >=12 ký tự)<input name="password" type="password" minlength="12"></label>` : `<label class="field">Chức danh<input name="jobTitle" value="${escapeHtml(row?.jobTitle || "")}"></label>`}
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

      bindChannelTargets($("#ef-ch"), {
        distWrap: $("#ef-dist-wrap"),
        distSelect: $("#ef-dist"),
        chainWrap: $("#ef-chain-wrap"),
        chainSelect: $("#ef-chain")
      });

      $("#emp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const body = {
          employeeNumber: row?.employeeNumber || fd.get("employeeNumber"),
          fullName: fd.get("fullName"),
          businessChannel: fd.get("businessChannel"),
          roleId: fd.get("roleId") || null,
          dmsRole: fd.get("dmsRole") || null,
          managerId: fd.get("managerId") || null,
          distributorId: fd.get("distributorId") || null,
          chainId: fd.get("chainId") || null,
          territoryId: fd.get("territoryId") || null,
          team: fd.get("team") || null,
          jobTitle: fd.get("jobTitle") || row?.jobTitle || null,
          isActive: row?.isActive !== false
        };
        try {
          if (isEdit) {
            await api(`/api/dms/employees/${encodeURIComponent(row.id)}`, { method: "PUT", body });
          } else {
            const created = await api("/api/dms/employees", { method: "POST", body });
            const pwd = fd.get("password");
            if (pwd && String(pwd).length >= 12) {
              await api("/api/auth/users", { method: "POST", body: { userName: body.employeeNumber, password: pwd, role: "DmsManager", employeeId: created.id } });
            }
          }
          closeModal(); toast(isEdit ? "Đã cập nhật nhân sự." : "Đã tạo nhân sự.", "success"); loadEmp();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }

    $("#btn-create-emp")?.addEventListener("click", () => openEmpForm());

    region.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const { rowAction, id } = btn.dataset;
      const row = state.pageData.find((x) => String(x.id) === String(id));
      if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết nhân sự", "Employee", "", { onEdit: () => openEmpForm(row) });
      if (rowAction === "edit" && row) return openEmpForm(row);
      if (rowAction === "delete") {
        if (!confirm(t("Xóa nhân sự này?"))) return;
        try { await api(`/api/dms/employees/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa nhân sự.", "success"); loadEmp(); } catch (e) { toast(e.message, "error"); }
      }
      if (rowAction === "assign") {
        try {
          const [cur, dists, terrs] = await Promise.all([
            api(`/api/dms/employees/${encodeURIComponent(id)}/assignments`),
            api("/api/dms/distributors"),
            api("/api/dms/territories")
          ]);
          if (!isViewActive(content)) return;
          const curDist = new Set((cur.distributors || []).map((x) => String(x.distributorId)));
          const defDist = (cur.distributors || []).find((x) => x.isDefault)?.distributorId || "";
          const curTerr = new Set((cur.territories || []).map((x) => String(x.territoryId)));
          showModal(`Phân công: ${row?.fullName || ""}`, "Chọn NPP (GT), NPP mặc định (SR) và địa bàn quản lý.", `<form id="asg-form">
            <label class="field">NPP mặc định (cho SR GT)<select name="defaultDistributorId" id="asg-def-dist">${selectOptionsHtml(normalizeArray(dists), defDist, "Không chọn")}</select></label>
            <div class="form-section-head"><strong>Danh sách NPP phụ trách</strong></div>
            <div class="switch-grid">${normalizeArray(dists).map((d) => `<label class="switch-card"><input type="checkbox" name="distIds" value="${escapeHtml(d.id)}" ${curDist.has(String(d.id)) ? "checked" : ""}><div><strong>${escapeHtml(d.name)}</strong><small>${escapeHtml(d.code)}</small></div></label>`).join("")}</div>
            <div class="form-section-head"><strong>Danh sách địa bàn phụ trách</strong></div>
            <div class="switch-grid">${normalizeArray(terrs).map((t) => `<label class="switch-card"><input type="checkbox" name="terrIds" value="${escapeHtml(t.id)}" ${curTerr.has(String(t.id)) ? "checked" : ""}><div><strong>${escapeHtml(t.name)}</strong><small>${escapeHtml(t.level)} · ${escapeHtml(t.channel)}</small></div></label>`).join("")}</div>
            <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu phân công</button></div></form>`, true);
          $("#asg-def-dist")?.addEventListener("change", (ev2) => {
            if (!ev2.target.value) return;
            const matching = $(`#asg-form input[name='distIds'][value="${ev2.target.value}"]`);
            if (matching) matching.checked = true;
          });
          $("#asg-form").addEventListener("change", (ev2) => {
            if (ev2.target?.name === "distIds" && !ev2.target.checked && $("#asg-def-dist")?.value === ev2.target.value) {
              $("#asg-def-dist").value = "";
            }
          });
          $("#asg-form").addEventListener("submit", async (ev2) => {
            ev2.preventDefault();
            const fd = new FormData(ev2.currentTarget);
            const distributorIds = $$("#asg-form input[name='distIds']:checked").map((x) => x.value);
            const territoryIds = $$("#asg-form input[name='terrIds']:checked").map((x) => x.value);
            const defaultDistributorId = fd.get("defaultDistributorId") || null;
            try {
              await api(`/api/dms/employees/${encodeURIComponent(id)}/assignments`, { method: "PUT", body: { distributorIds, defaultDistributorId, territoryIds } });
              closeModal(); toast("Đã cập nhật phân công.", "success");
            } catch (e) { $("#modal-error").textContent = e.message; }
          });
        } catch (e) { toast(e.message, "error"); }
      }
    });
    await loadEmp();
  } else if (state.tab === "kpi-config") {
    const drawConfigs = () => renderDataTable(region, {
      rows: state.pageData, search: state.search,
      onSearch: (v, cb) => { state.search = v; drawConfigs(); cb(); },
      columns: [
        ["name", "Tên bộ KPI"], ["channel", "Kênh"], ["dmsRole", "Vai trò"],
        ["version", "Phiên bản"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"],
        ["items", "Số chỉ tiêu", (r) => `${(r.items || []).length} chỉ tiêu`]
      ],
      actions: [{ id: "detail", label: "Chi tiết" }, { id: "version", label: "Tạo phiên bản +1" }]
    });
    const loadConfigs = async () => {
      const loadTicket = beginViewLoad(content, "loadConfigs");
      try {
        state.pageData = normalizeArray(await api("/api/dms/kpi-configurations", { signal: loadTicket.signal }));
        if (!loadTicket.isCurrent()) return;
        drawConfigs();
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    const openKpiBuilder = async (prevRow = null) => {
      const [varsRes, roles, dists, chains, terrs] = await Promise.all([
        api("/api/dms/kpi-configurations/variables").catch(() => ({ variables: [], operators: ["(", ")", "+", "-", "*", "/"] })),
        api("/api/dms/roles").catch(() => []),
        api("/api/dms/distributors").catch(() => []),
        api("/api/dms/chains").catch(() => []),
        api("/api/dms/territories").catch(() => [])
      ]);
      if (!isViewActive(content)) return;
      const variables = varsRes.variables || [];
      const operators = varsRes.operators || ["(", ")", "+", "-", "*", "/"];
      const today = formatDateInput(new Date());
      let defaultStart = today;
      if (prevRow?.effectiveFrom) {
        const nextDay = new Date(`${String(prevRow.effectiveFrom).slice(0, 10)}T00:00:00Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        const minVersionStart = nextDay.toISOString().slice(0, 10);
        if (minVersionStart > defaultStart) defaultStart = minVersionStart;
      }
      const seedItems = prevRow?.items?.length ? prevRow.items : [{ metricKey: "DS_DA_XAC_NHAN", displayName: "Doanh số xác nhận", formulaExpression: "DS_DA_XAC_NHAN", targetValue: 100000000, weightPercent: 100 }];

      showModal(prevRow ? `Tạo phiên bản ${prevRow.version + 1} cho ${prevRow.name}` : "Thiết kế công thức KPI", "Ghép công thức từ biến hệ thống + toán tử (), +, -, *, /. Tổng trọng số bắt buộc = 100%.", `<form id="kpi-form"><div class="form-grid">
        <label class="field">Tên bộ KPI *<input name="name" value="${escapeHtml(prevRow?.name || "")}" required></label>
        <label class="field">Kênh *<select name="channel" ${prevRow ? "disabled" : ""}><option value="GT" ${(prevRow?.channel || "GT") === "GT" ? "selected" : ""}>GT</option><option value="MT" ${prevRow?.channel === "MT" ? "selected" : ""}>MT</option></select></label>
        <label class="field">Vai trò phân quyền<select name="roleId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(roles), prevRow?.roleId, "Chọn vai trò", "id", (r) => `${r.name} (${r.code})`)}</select></label>
        <label class="field">Cấp bậc DMS *<select name="dmsRole" ${prevRow ? "disabled" : "required"}>${staticOptionsHtml(DMS_ROLE_OPTIONS, prevRow?.dmsRole || "SR")}</select></label>
        <label class="field">NPP (tùy chọn)<select name="distributorId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(dists), prevRow?.distributorId, "Toàn kênh")}</select></label>
        <label class="field">Chuỗi MT (tùy chọn)<select name="chainId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(chains), prevRow?.chainId, "Không")}</select></label>
        <label class="field">Địa bàn (tùy chọn)<select name="territoryId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(terrs), prevRow?.territoryId, "Tất cả địa bàn")}</select></label>
        <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${escapeHtml(defaultStart)}" required></label>
        <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((prevRow?.effectiveTo || "").slice(0, 10))}"></label>
      </div>
      <div style="margin:12px 0 6px;font-size:12px;font-weight:700">Biến dữ liệu &amp; toán tử (bấm để chèn vào ô công thức đang chọn)</div>
      <div class="chip-list">${variables.map((v) => `<button type="button" class="chip-btn" data-insert="${escapeHtml(v.key)}" title="${escapeHtml(v.name)}">${escapeHtml(v.key)}</button>`).join("")}${operators.map((op) => `<button type="button" class="chip-btn" data-insert="${escapeHtml(op)}">${escapeHtml(op)}</button>`).join("")}</div>
      <div class="form-section-head"><strong>Danh sách chỉ tiêu KPI · <span id="kpi-weight-sum">100%</span> / 100%</strong><button type="button" class="button button-small" id="btn-add-kpi-item">＋ Thêm chỉ tiêu</button></div>
      <div id="kpi-items-box" class="line-items-box"></div>
      <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu bộ KPI</button></div></form>`, true);

      let activeFormulaInput = null;
      const box = $("#kpi-items-box");
      const updateWeightSum = () => {
        const sum = [...box.children].reduce((s, rowEl) => s + Number(rowEl.querySelector(".k-weight")?.value || 0), 0);
        const el = $("#kpi-weight-sum");
        if (el) {
          el.textContent = `${sum}%`;
          el.style.color = sum === 100 ? "var(--green)" : "var(--red)";
        }
      };
      const metricOptions = variables.length
        ? variables.map((v) => ({ value: v.key, label: `${v.key} — ${v.name || v.key}` }))
        : [{ value: "DS_DA_XAC_NHAN", label: "DS_DA_XAC_NHAN" }];
      const addItemRow = (item = {}) => {
        const div = document.createElement("div");
        div.className = "line-item-row cols-4";
        div.innerHTML = `<select class="k-key" required>${staticOptionsHtml(metricOptions, item.metricKey || metricOptions[0]?.value || "")}</select>
          <input class="k-formula" placeholder="Công thức (vd: DS_DA_XAC_NHAN / AO)" value="${escapeHtml(item.formulaExpression || "")}">
          <input class="k-target" type="number" step="any" min="0.01" placeholder="Mục tiêu" value="${escapeHtml(item.targetValue ?? 100)}" required>
          <input class="k-weight" type="number" step="any" min="1" max="100" placeholder="%" value="${escapeHtml(item.weightPercent ?? 100)}" required>
          <button type="button" class="button button-small button-danger k-del">×</button>`;
        div.querySelector(".k-formula").addEventListener("focus", (e) => { activeFormulaInput = e.target; });
        div.querySelector(".k-weight").addEventListener("input", updateWeightSum);
        div.querySelector(".k-del").addEventListener("click", () => {
          if (box.children.length <= 1) {
            toast("Cần giữ ít nhất một chỉ tiêu KPI.", "warning");
            return;
          }
          div.remove();
          updateWeightSum();
        });
        box.appendChild(div);
        activeFormulaInput = div.querySelector(".k-formula");
        updateWeightSum();
      };
      seedItems.forEach(addItemRow);
      $("#btn-add-kpi-item").addEventListener("click", () => addItemRow({ targetValue: 100, weightPercent: 0 }));
      $$("#kpi-form [data-insert]").forEach((chip) => {
        chip.addEventListener("click", () => {
          if (!activeFormulaInput) return;
          activeFormulaInput.value = `${activeFormulaInput.value} ${chip.dataset.insert}`.trim();
          activeFormulaInput.focus();
        });
      });

      $("#kpi-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const items = [...box.children].map((rowEl) => ({
          metricKey: rowEl.querySelector(".k-key").value.trim(),
          displayName: rowEl.querySelector(".k-key").value.trim(),
          formulaExpression: rowEl.querySelector(".k-formula").value.trim() || null,
          targetValue: Number(rowEl.querySelector(".k-target").value),
          weightPercent: Number(rowEl.querySelector(".k-weight").value)
        }));
        const body = {
          name: fd.get("name"),
          channel: prevRow?.channel || fd.get("channel"),
          dmsRole: prevRow?.dmsRole || fd.get("dmsRole"),
          roleId: prevRow ? prevRow.roleId : (fd.get("roleId") || null),
          distributorId: prevRow ? prevRow.distributorId : (fd.get("distributorId") || null),
          chainId: prevRow ? prevRow.chainId : (fd.get("chainId") || null),
          territoryId: prevRow ? prevRow.territoryId : (fd.get("territoryId") || null),
          effectiveFrom: fd.get("effectiveFrom"),
          effectiveTo: fd.get("effectiveTo") || null,
          items
        };
        try {
          const url = prevRow ? `/api/dms/kpi-configurations/${encodeURIComponent(prevRow.id)}/versions` : "/api/dms/kpi-configurations";
          await api(url, { method: "POST", body });
          closeModal(); toast("Đã lưu cấu hình KPI.", "success"); loadConfigs();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    };

    $("#btn-create-kpi")?.addEventListener("click", () => openKpiBuilder(null));
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = state.pageData.find((x) => String(x.id) === String(btn.dataset.id));
      if (!row) return;
      if (btn.dataset.rowAction === "detail") showRecordDetailsModal(row, "Chi tiết bộ KPI", "KpiConfiguration");
      if (btn.dataset.rowAction === "version") openKpiBuilder(row);
    });
    await loadConfigs();
  } else {
    const from = state.filters?.from || formatDateInput(new Date(Date.now() - 29 * 86400000));
    const to = state.filters?.to || formatDateInput(new Date());
    try {
      const res = await api(`/api/dms/reports/team-kpis?${new URLSearchParams({ from, to })}`);
      if (!isViewActive(content)) return;
      const rows = normalizeArray(res.employees || []);
      state.pageData = rows;
      renderDataTable(region, {
        rows,
        toolbarHtml: `<label class="field">Từ<input id="kpi-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="kpi-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><button class="button button-primary button-small" id="btn-kpi-filter" type="button">Tính KPI</button>`,
        columns: [
          ["fullName", "Nhân sự"], ["dmsRole", "Vai trò"], ["businessChannel", "Kênh"],
          ["kpiConfiguration", "Bộ KPI", (r) => r.kpiConfiguration ? `${escapeHtml(r.kpiConfiguration.name)} (v${r.kpiConfiguration.version})` : `<span class="badge badge-warning">Chưa cấu hình</span>`],
          ["weightedScore", "Điểm KPI (%)", (r) => r.weightedScore !== null && r.weightedScore !== undefined ? `<strong>${r.weightedScore}%</strong>` : "—"]
        ],
        actions: [{ id: "detail", label: "Chi tiết chỉ tiêu" }]
      });
      $("#btn-kpi-filter").addEventListener("click", () => {
        state.filters = { from: $("#kpi-from").value, to: $("#kpi-to").value };
        renderEmployeesAndKpi(content);
      });
      region.addEventListener("click", (ev) => {
        const btn = ev.target.closest("[data-row-action='detail']");
        if (!btn) return;
        const row = state.pageData.find((x) => String(x.id) === String(btn.dataset.id));
        if (!row) return;
        const extra = (row.metrics || []).length
          ? `<div class="panel-header" style="margin:16px 0 8px"><h2>Chi tiết chỉ tiêu KPI</h2></div>${row.metrics.map((m) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(m.name)} (${escapeHtml(m.metricKey)})</strong><small>Công thức: ${escapeHtml(m.formulaExpression || m.metricKey)}</small><div style="margin-top:4px;font-size:13px">Thực đạt: <b>${m.actual}</b> / Mục tiêu: <b>${m.targetValue}</b> · Đạt: <b>${m.achievementPercent}%</b> · Trọng số: ${m.weightPercent}% → Điểm: <b>${m.weightedScore}%</b></div></div>`).join("")}`
          : "";
        showRecordDetailsModal(row, `KPI: ${row.fullName}`, "", extra);
      });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }
}

// 7. ATTENDANCE & WORK PLANS
async function renderAttendanceAndWorkPlans(content) {
  setBreadcrumbs("Chấm công & công tác");
  if (!["attendance", "work-plans"].includes(state.tab)) state.tab = "attendance";
  const tabs = [{ label: "Chấm công GPS", value: "attendance" }, { label: "Đăng ký & báo cáo công tác", value: "work-plans" }];
  const btnHtml = state.tab === "attendance"
    ? (hasPermission("attendance", "create") ? `<button class="button button-primary" id="btn-create-att" type="button">＋ Ghi nhận chấm công</button>` : "")
    : (hasPermission("work-plans", "create") ? `<button class="button button-primary" id="btn-create-wp" type="button">＋ Đăng ký lịch công tác</button>` : "");
  content.innerHTML = `${pageHeading("Chấm công & lịch làm việc / công tác", "Chấm công nội/ngoại tuyến và đăng ký lịch công tác theo cấu hình công ty (phê duyệt DOA).", btnHtml)}${renderTabs(tabs, state.tab)}<div id="att-region">${loadingPanel()}</div>`;
  const region = $("#att-region");

  if (state.tab === "attendance") {
    const from = state.filters?.from || formatDateInput(new Date(Date.now() - 30 * 86400000));
    const to = state.filters?.to || formatDateInput(new Date());
    const ATTENDANCE_EVENT_LABELS = {
      OfficeCheckIn: "Chấm công vào (tại văn phòng)",
      OfficeCheckOut: "Chấm công ra (tại văn phòng)",
      OfflineCheckIn: "Chấm công vào (ngoại tuyến)",
      OfflineCheckOut: "Chấm công ra (ngoại tuyến)"
    };
    const drawAtt = () => {
      renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; drawAtt(); cb(); },
        toolbarHtml: `<label class="field">Từ<input id="att-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="att-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><button class="button button-small" id="btn-att-filter" type="button">Lọc</button>`,
        columns: [["eventType", "Sự kiện", (r) => escapeHtml(t(ATTENDANCE_EVENT_LABELS[r.eventType] || r.eventType || "—"))], ["occurredAt", "Thời điểm"], ["isOffline", "Ngoại tuyến"], ["addressText", "Địa chỉ"], ["latitude", "Vĩ độ"], ["longitude", "Kinh độ"], ["note", "Ghi chú"]]
      });
      $("#btn-att-filter")?.addEventListener("click", () => {
        state.filters = { from: $("#att-from").value, to: $("#att-to").value };
        renderAttendanceAndWorkPlans(content);
      });
    };
    const loadAtt = async () => {
      const loadTicket = beginViewLoad(content, "loadAtt");
      try {
        const params = new URLSearchParams({
          from: new Date(`${from}T00:00:00Z`).toISOString(),
          to: new Date(`${to}T23:59:59Z`).toISOString()
        });
        if (state.filters?.employeeId) params.set("employeeId", state.filters.employeeId);
        state.pageData = normalizeArray(await api(`/api/dms/attendance?${params}`, { signal: loadTicket.signal }));
        if (!loadTicket.isCurrent()) return;
        drawAtt();
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    $("#btn-create-att")?.addEventListener("click", async () => {
      const emps = normalizeArray(await api("/api/dms/employees").catch(() => []));
      if (!isViewActive(content)) return;
      const allowOffline = state.companySettings?.allowOfflineCheckIn !== false;
      showModal("Ghi nhận chấm công", allowOffline ? "Hỗ trợ chấm công tại văn phòng và ngoại tuyến." : "Chế độ ngoại tuyến đang tắt trong cấu hình công ty.", `<form id="att-form"><div class="form-grid">
        <label class="field">Nhân viên *<select name="employeeId" required>${selectOptionsHtml(emps, state.user?.employeeId || "", "Chọn nhân viên", "id", (e) => `${e.fullName} (${e.employeeNumber})`)}</select></label>
        <label class="field">Loại sự kiện *<select name="eventType" required><option value="OfficeCheckIn">Chấm công vào (tại văn phòng)</option><option value="OfficeCheckOut">Chấm công ra (tại văn phòng)</option>${allowOffline ? `<option value="OfflineCheckIn">Chấm công vào (ngoại tuyến)</option><option value="OfflineCheckOut">Chấm công ra (ngoại tuyến)</option>` : ""}</select></label>
        <label class="field">Vĩ độ<input name="latitude" type="number" step="any"></label>
        <label class="field">Kinh độ<input name="longitude" type="number" step="any"></label>
        <label class="field full">Địa chỉ<input name="addressText"></label>
        <label class="field full">Ghi chú<input name="note"></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#att-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const eventType = fd.get("eventType");
        const body = {
          employeeId: fd.get("employeeId"),
          eventType,
          isOffline: String(eventType).startsWith("Offline"),
          latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null,
          longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null,
          addressText: fd.get("addressText") || null,
          note: fd.get("note") || null
        };
        try { await api("/api/dms/attendance", { method: "POST", body }); closeModal(); toast("Đã ghi nhận chấm công.", "success"); loadAtt(); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    await loadAtt();
  } else {
    const WORK_TYPE_LABELS = {
      BusinessTrip: "Đi công tác",
      MarketWork: "Đi thị trường",
      Office: "Làm việc tại văn phòng"
    };
    const drawWp = () => renderDataTable(region, {
      rows: state.pageData, search: state.search,
      onSearch: (v, cb) => { state.search = v; drawWp(); cb(); },
      columns: [["workType", "Loại lịch", (r) => escapeHtml(t(WORK_TYPE_LABELS[r.workType] || r.workType || "—"))], ["startDate", "Từ ngày"], ["endDate", "Đến ngày"], ["status", "Trạng thái duyệt"], ["note", "Ghi chú"], ["reports", "Báo cáo tiến độ", (r) => `${(r.reports || []).length} báo cáo`]],
      actions: (r) => [{ id: "detail", label: "Chi tiết / lịch sử" }, ...(r.status === "Approved" ? [{ id: "report", label: "Thêm báo cáo" }] : [])]
    });
    const loadWp = async () => {
      const loadTicket = beginViewLoad(content, "loadWp");
      try {
        state.pageData = normalizeArray(await api("/api/dms/work-plans", { signal: loadTicket.signal }));
        if (!loadTicket.isCurrent()) return;
        drawWp();
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    $("#btn-create-wp")?.addEventListener("click", async () => {
      const [emps, dists] = await Promise.all([api("/api/dms/employees").catch(() => []), api("/api/dms/distributors").catch(() => [])]);
      if (!isViewActive(content)) return;
      const today = formatDateInput(new Date());
      const maxTrip = state.companySettings?.maxBusinessTripDaysPerMonth ?? 10;
      const lockDay = state.companySettings?.workPlanLockDayOfMonth ?? 8;
      showModal("Đăng ký lịch làm việc / công tác", `Giới hạn công tác: ${maxTrip} ngày/tháng · Khóa sửa sau ngày ${lockDay} hàng tháng.`, `<form id="wp-form"><div class="form-grid">
        <label class="field">Nhân sự<select name="employeeId">${selectOptionsHtml(normalizeArray(emps), state.user?.employeeId || "", "Mặc định bản thân", "id", (e) => e.fullName)}</select></label>
        <label class="field">Loại lịch *<select name="workType"><option value="BusinessTrip">Đi công tác</option><option value="MarketWork">Đi thị trường</option><option value="Office">Làm việc tại văn phòng</option></select></label>
        <label class="field">Từ ngày *<input name="startDate" type="date" value="${today}" required></label>
        <label class="field">Đến ngày *<input name="endDate" type="date" value="${today}" required></label>
        <label class="field full">NPP liên quan<select name="distributorId">${selectOptionsHtml(normalizeArray(dists), "", "Không chọn")}</select></label>
        <label class="field full">Ghi chú<textarea name="note"></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gửi đăng ký DOA</button></div></form>`);
      $("#wp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const body = { employeeId: fd.get("employeeId") || null, workType: fd.get("workType"), startDate: fd.get("startDate"), endDate: fd.get("endDate"), distributorId: fd.get("distributorId") || null, note: fd.get("note") || null };
        try { await api("/api/dms/work-plans", { method: "POST", body }); closeModal(); toast("Đã gửi phiếu lịch công tác vào DOA.", "success"); loadWp(); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });

    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = state.pageData.find((x) => String(x.id) === String(btn.dataset.id));
      if (!row) return;
      if (btn.dataset.rowAction === "detail") {
        const timeline = (row.reports || []).length
          ? `<div class="panel-header" style="margin:16px 0 8px"><h2>Lịch sử báo cáo tiến độ (chỉ xem)</h2></div>${row.reports.map((rep) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(rep.reportedBy)} · ${escapeHtml(formatValue(rep.reportedAt, "reportedAt"))}</strong><div style="margin-top:4px;font-size:13px">${escapeHtml(rep.content)}</div></div>`).join("")}`
          : "";
        return showRecordDetailsModal(row, "Chi tiết lịch công tác", "WorkPlanRequest", timeline);
      }
      if (btn.dataset.rowAction === "report") {
        showModal("Cập nhật báo cáo công tác", "Báo cáo đã lưu không thể chỉnh sửa hoặc xóa.", `<form id="wpr-form"><label class="field full">Nội dung tiến độ *<textarea name="content" required></textarea></label><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Ghi nhận báo cáo</button></div></form>`);
        $("#wpr-form").addEventListener("submit", async (ev2) => {
          ev2.preventDefault();
          const contentText = new FormData(ev2.currentTarget).get("content");
          try { await api(`/api/dms/work-plans/${encodeURIComponent(row.id)}/reports`, { method: "POST", body: { content: contentText } }); closeModal(); toast("Đã lưu báo cáo tiến độ.", "success"); loadWp(); }
          catch (e) { $("#modal-error").textContent = e.message; }
        });
      }
    });
    await loadWp();
  }
}
