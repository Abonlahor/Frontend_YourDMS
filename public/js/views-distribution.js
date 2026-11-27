import {
  $, $$, api, escapeHtml, formatDateInput, formatValue, getValue,
  isAdminUser, normalizeArray, showModal, closeModal, state, statusBadge, toast
} from "./core.js";
import { pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import { renderDataTable, selectOptionsHtml, showRecordDetailsModal } from "./ui-table.js";

export async function renderDistributionPage(pageId, content) {
  if (pageId === "distributors") return renderDistributors(content);
  if (pageId === "chains") return renderChains(content);
  if (pageId === "territories") return renderTerritories(content);
  if (pageId === "routes") return renderRoutes(content);
  if (pageId === "outlets") return renderOutlets(content);
  if (pageId === "employees") return renderEmployeesAndKpi(content);
  if (pageId === "attendance") return renderAttendanceAndWorkPlans(content);
}

// 1. DISTRIBUTORS & COVERAGE
async function renderDistributors(content) {
  setBreadcrumbs("Nhà phân phối");
  content.innerHTML = `${pageHeading("Nhà phân phối (Kênh GT)", "Quản lý NPP và vùng phủ địa bàn GT (1 Địa bàn = 1 NPP).", `<button class="button button-primary" id="btn-create-dist" type="button">＋ Thêm NPP</button>`)}<div id="dist-region">${loadingPanel()}</div>`;
  const region = $("#dist-region");

  async function load() {
    try {
      const rows = normalizeArray(await api("/api/dms/distributors"));
      state.pageData = rows;
      renderDataTable(region, {
        rows,
        search: state.search,
        onSearch: (v, cb) => { state.search = v; loadRender(); cb(); },
        columns: [["code", "Mã NPP"], ["name", "Tên NPP"], ["taxNumber", "Mã số thuế"], ["status", "Trạng thái"], ["address", "Địa chỉ"]],
        actions: [
          { id: "detail", label: "Chi tiết" },
          { id: "coverage", label: "Vùng phủ GT" },
          { id: "delete", label: "Xóa mềm", danger: true }
        ]
      });
      function loadRender() {
        renderDataTable(region, {
          rows: state.pageData,
          search: state.search,
          onSearch: (v, cb) => { state.search = v; loadRender(); cb(); },
          columns: [["code", "Mã NPP"], ["name", "Tên NPP"], ["taxNumber", "Mã số thuế"], ["status", "Trạng thái"], ["address", "Địa chỉ"]],
          actions: [
            { id: "detail", label: "Chi tiết" },
            { id: "coverage", label: "Vùng phủ GT" },
            { id: "delete", label: "Xóa mềm", danger: true }
          ]
        });
      }
    } catch (e) {
      region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`;
    }
  }

  $("#btn-create-dist").addEventListener("click", () => {
    showModal("Thêm Nhà phân phối", "Tạo NPP mới thuộc công ty hiện tại.", `<form id="dist-form"><div class="form-grid">
      <label class="field">Mã NPP *<input name="code" required></label>
      <label class="field">Tên NPP *<input name="name" required></label>
      <label class="field">Mã số thuế<input name="taxNumber"></label>
      <label class="field">Trạng thái<select name="status"><option value="Active">Active</option><option value="Inactive">Inactive</option></select></label>
      <label class="field full">Địa chỉ<input name="address"></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
    $("#dist-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try {
        await api("/api/dms/distributors", { method: "POST", body: Object.fromEntries(fd.entries()) });
        closeModal(); toast("Đã thêm nhà phân phối.", "success"); load();
      } catch (err) { $("#modal-error").textContent = err.message; }
    });
  });

  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết Nhà phân phối", "Distributor");
    if (rowAction === "delete") {
      if (!confirm("Xóa mềm nhà phân phối này?")) return;
      try { await api(`/api/dms/distributors/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa mềm NPP.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "coverage") {
      try {
        const [allTerritories, current] = await Promise.all([
          api("/api/dms/territories?channel=GT"),
          api(`/api/dms/distributors/${encodeURIComponent(id)}/coverage`)
        ]);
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
  setBreadcrumbs("Chuỗi MT (Chain)");
  content.innerHTML = `${pageHeading("Hệ thống Chuỗi (MT Chain)", "Chuỗi bán lẻ hiện đại thuộc kênh MT (siêu thị, CVS, chuỗi bách hóa). Không dùng cho kênh GT.", `<button class="button button-primary" id="btn-create-chain" type="button">＋ Thêm Chuỗi MT</button>`)}<div id="chain-region">${loadingPanel()}</div>`;
  const region = $("#chain-region");

  async function load() {
    try {
      const rows = normalizeArray(await api("/api/dms/chains"));
      state.pageData = rows;
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        columns: [["code", "Mã chuỗi"], ["name", "Tên chuỗi"], ["channel", "Kênh"], ["isActive", "Trạng thái"]],
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa mềm", danger: true }]
      });
      draw();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  function openChainForm(row = null) {
    const isEdit = Boolean(row);
    showModal(isEdit ? "Cập nhật Chuỗi MT" : "Thêm Chuỗi MT", "Kênh mặc định cố định là MT.", `<form id="chain-form"><div class="form-grid">
      <label class="field">Mã chuỗi *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}></label>
      <label class="field">Tên chuỗi *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Trạng thái<select name="isActive"><option value="true" ${row?.isActive !== false ? "selected" : ""}>Đang bật</option><option value="false" ${row?.isActive === false ? "selected" : ""}>Đã tắt</option></select></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
    $("#chain-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const body = { code: fd.get("code"), name: fd.get("name"), channel: "MT", isActive: fd.get("isActive") === "true" };
      try {
        await api(isEdit ? `/api/dms/chains/${encodeURIComponent(row.id)}` : "/api/dms/chains", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu Chuỗi MT.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-chain").addEventListener("click", () => openChainForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết Chuỗi MT", "Chain");
    if (rowAction === "edit" && row) return openChainForm(row);
    if (rowAction === "delete") {
      if (!confirm("Xóa mềm chuỗi MT này?")) return;
      try { await api(`/api/dms/chains/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa mềm chuỗi.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
  });
  await load();
}

// 3. TERRITORIES (Vùng -> Miền -> Địa bàn, GT & MT)
async function renderTerritories(content) {
  setBreadcrumbs("Địa bàn (Vùng / Miền / Địa bàn)");
  const tabs = [{ label: "Vùng", value: "Vùng" }, { label: "Miền", value: "Miền" }, { label: "Địa bàn", value: "Địa bàn" }];
  if (!["Vùng", "Miền", "Địa bàn"].includes(state.territoryTab)) state.territoryTab = "Vùng";
  content.innerHTML = `${pageHeading("Cây Địa bàn 3 cấp", "Vùng → Miền → Địa bàn. GT: 1 Địa bàn = 1 NPP; MT: gắn Chuỗi (Chain).", `<button class="button button-primary" id="btn-create-terr" type="button">＋ Thêm ${escapeHtml(state.territoryTab)}</button>`)}${renderTabs(tabs, state.territoryTab)}<div id="terr-region">${loadingPanel()}</div>`;
  const region = $("#terr-region");

  async function load() {
    try {
      const all = normalizeArray(await api("/api/dms/territories"));
      state.allTerritories = all;
      const rows = all.filter((x) => x.level === state.territoryTab);
      state.pageData = rows;
      const cols = state.territoryTab === "Địa bàn"
        ? [["code", "Mã"], ["name", "Tên địa bàn"], ["channel", "Kênh"], ["province", "Tỉnh/Thành"], ["ward", "Phường/Xã"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"]]
        : [["code", "Mã"], ["name", "Tên"], ["channel", "Kênh"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]];
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        columns: cols,
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa mềm", danger: true }]
      });
      draw();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openTerrForm(row = null) {
    const isEdit = Boolean(row);
    const level = state.territoryTab;
    const [dists, chains, emps, provs] = await Promise.all([
      api("/api/dms/distributors").catch(() => []),
      api("/api/dms/chains").catch(() => []),
      api("/api/dms/employees").catch(() => []),
      api("/api/dms/master/provinces").catch(() => [])
    ]);
    const parentLevel = level === "Miền" ? "Vùng" : "Miền";
    const parents = (state.allTerritories || []).filter((t) => t.level === parentLevel);
    const today = formatDateInput(new Date());

    showModal(isEdit ? `Sửa ${level}` : `Thêm ${level}`, "Địa bàn GT bắt buộc NPP; Địa bàn MT bắt buộc Chuỗi.", `<form id="terr-form"><div class="form-grid">
      <label class="field">Tên ${escapeHtml(level)} *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Kênh *<select name="channel" id="tf-channel" ${level !== "Vùng" && !isEdit ? "" : ""}><option value="GT" ${(row?.channel || "GT") === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row?.channel === "MT" ? "selected" : ""}>MT</option></select></label>
      ${level !== "Vùng" ? `<label class="field">Cấp cha (${escapeHtml(parentLevel)}) *<select name="parentId" required>${selectOptionsHtml(parents, row?.parentId, `Chọn ${parentLevel}`)}</select></label>` : ""}
      <label class="field" id="tf-dist-wrap">Nhà phân phối (GT)<select name="distributorId" id="tf-dist">${selectOptionsHtml(normalizeArray(dists), row?.distributorId, "Chọn NPP")}</select></label>
      <label class="field" id="tf-chain-wrap">Chuỗi MT (Chain)<select name="chainId" id="tf-chain">${selectOptionsHtml(normalizeArray(chains), row?.chainId, "Chọn Chuỗi MT")}</select></label>
      <label class="field">Nhân sự quản lý<select name="managerId">${selectOptionsHtml(normalizeArray(emps), row?.managerId, "Chọn quản lý", "id", (e) => `${e.fullName} (${e.dmsRole || "Role"})`)}</select></label>
      ${level === "Địa bàn" ? `
        <label class="field">Tỉnh/Thành (34 tỉnh) *<select name="provinceCode" id="tf-prov" required>${selectOptionsHtml(normalizeArray(provs), row?.provinceCode, "Chọn tỉnh/thành", "code", (p) => p.name)}</select></label>
        <label class="field">Phường/Xã<select name="wardCode" id="tf-ward"><option value="">Chọn phường/xã</option></select></label>
      ` : ""}
      <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}" required></label>
      <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}"></label>
      <label class="field">Trạng thái<select name="isActive"><option value="true" ${row?.isActive !== false ? "selected" : ""}>Đang bật</option><option value="false" ${row?.isActive === false ? "selected" : ""}>Đã tắt</option></select></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

    const syncChannel = () => {
      const ch = $("#tf-channel").value;
      const isMt = ch === "MT";
      $("#tf-dist").disabled = isMt && level !== "Vùng";
      $("#tf-dist").required = !isMt && level === "Địa bàn";
      if (isMt) $("#tf-dist").value = "";
      $("#tf-chain").disabled = !isMt;
      $("#tf-chain").required = isMt;
      if (!isMt) $("#tf-chain").value = "";
    };
    $("#tf-channel").addEventListener("change", syncChannel);
    syncChannel();

    if ($("#tf-prov") && $("#tf-ward")) {
      const loadWards = async (code) => {
        if (!code) { $("#tf-ward").innerHTML = `<option value="">Chọn phường/xã</option>`; return; }
        const wards = normalizeArray(await api(`/api/dms/master/wards?provinceCode=${encodeURIComponent(code)}`).catch(() => []));
        $("#tf-ward").innerHTML = selectOptionsHtml(wards, "", "Chọn phường/xã", "code", (w) => w.districtName ? `${w.name} (${w.districtName})` : w.name);
      };
      $("#tf-prov").addEventListener("change", (e) => loadWards(e.target.value));
      if (row?.provinceCode) loadWards(row.provinceCode);
    }

    $("#terr-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      const fd = new FormData(form);
      const provOpt = form.elements.provinceCode?.selectedOptions?.[0];
      const wardOpt = form.elements.wardCode?.selectedOptions?.[0];
      const body = {
        name: fd.get("name"),
        level,
        channel: fd.get("channel"),
        parentId: fd.get("parentId") || null,
        distributorId: fd.get("distributorId") || null,
        chainId: fd.get("chainId") || null,
        managerId: fd.get("managerId") || null,
        provinceCode: fd.get("provinceCode") || null,
        province: provOpt?.value ? provOpt.text : row?.province || null,
        ward: wardOpt?.value ? wardOpt.text : row?.ward || null,
        effectiveFrom: fd.get("effectiveFrom"),
        effectiveTo: fd.get("effectiveTo") || null,
        isActive: fd.get("isActive") === "true"
      };
      try {
        await api(isEdit ? `/api/dms/territories/${encodeURIComponent(row.id)}` : "/api/dms/territories", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu địa bàn.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-terr").addEventListener("click", () => openTerrForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết Địa bàn", "Territory");
    if (rowAction === "edit" && row) return openTerrForm(row);
    if (rowAction === "delete") {
      if (!confirm("Xóa mềm địa bàn này?")) return;
      try { await api(`/api/dms/territories/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa mềm địa bàn.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
  });
  await load();
}

// 4. ROUTES (Tuyến bán hàng GT & MT + Gán Outlet + Điều chuyển tuyến DOA)
async function renderRoutes(content) {
  setBreadcrumbs("Tuyến bán hàng");
  content.innerHTML = `${pageHeading("Tuyến bán hàng (Route)", "Tuyến tách riêng khỏi Địa bàn; đồng bộ kênh GT/MT và hỗ trợ điều chuyển tuyến qua DOA.", `<button class="button" id="btn-transfer-route" type="button">⇄ Điều chuyển tuyến</button><button class="button button-primary" id="btn-create-route" type="button">＋ Thêm Tuyến</button>`)}<div id="route-region">${loadingPanel()}</div>`;
  const region = $("#route-region");

  async function load() {
    try {
      const ch = state.filters?.channel || "";
      const rows = normalizeArray(await api(ch ? `/api/dms/routes?channel=${encodeURIComponent(ch)}` : "/api/dms/routes"));
      state.pageData = rows;
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        toolbarHtml: `<select id="route-ch-filter" class="filter-control"><option value="">Tất cả kênh</option><option value="GT" ${ch === "GT" ? "selected" : ""}>GT</option><option value="MT" ${ch === "MT" ? "selected" : ""}>MT</option></select>`,
        columns: [["code", "Mã tuyến"], ["name", "Tên tuyến"], ["channel", "Kênh"], ["colorHex", "Màu"], ["effectiveFrom", "Từ ngày"], ["isActive", "Trạng thái"]],
        actions: [{ id: "outlets", label: "Gán Điểm bán" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa mềm", danger: true }]
      });
      draw();
      $("#route-ch-filter")?.addEventListener("change", (e) => { state.filters = { ...state.filters, channel: e.target.value }; load(); });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openRouteForm(row = null) {
    const isEdit = Boolean(row);
    const [terrs, dists, chains, emps] = await Promise.all([
      api("/api/dms/territories").catch(() => []),
      api("/api/dms/distributors").catch(() => []),
      api("/api/dms/chains").catch(() => []),
      api("/api/dms/employees").catch(() => [])
    ]);
    const areas = normalizeArray(terrs).filter((t) => t.level === "Địa bàn");
    const today = formatDateInput(new Date());
    showModal(isEdit ? "Sửa Tuyến bán hàng" : "Thêm Tuyến bán hàng", "Tuyến phải gắn đúng Địa bàn và Nhân sự cùng kênh.", `<form id="route-form"><div class="form-grid">
      <label class="field">Mã tuyến *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}></label>
      <label class="field">Tên tuyến *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Kênh *<select name="channel" id="rf-ch" ${isEdit ? "disabled" : ""}><option value="GT" ${(row?.channel || "GT") === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row?.channel === "MT" ? "selected" : ""}>MT</option></select></label>
      <label class="field">Địa bàn *<select name="territoryId" required ${isEdit ? "disabled" : ""}>${selectOptionsHtml(areas.length ? areas : normalizeArray(terrs), row?.territoryId, "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`)}</select></label>
      <label class="field">NPP (GT)<select name="distributorId">${selectOptionsHtml(normalizeArray(dists), row?.distributorId, "Theo địa bàn / Chọn NPP")}</select></label>
      <label class="field">Chuỗi (MT)<select name="chainId">${selectOptionsHtml(normalizeArray(chains), row?.chainId, "Theo địa bàn / Chọn Chuỗi")}</select></label>
      <label class="field">Nhân sự phụ trách<select name="employeeId">${selectOptionsHtml(normalizeArray(emps), row?.employeeId, "Chọn nhân sự", "id", (e) => `${e.fullName} (${e.businessChannel || ""})`)}</select></label>
      <label class="field">Màu bản đồ<input name="colorHex" type="color" value="${escapeHtml(row?.colorHex || "#1976D2")}"></label>
      <label class="field">Từ ngày<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}"></label>
      <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}"></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

    $("#route-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const body = {
        code: row?.code || fd.get("code"),
        name: fd.get("name"),
        channel: row?.channel || fd.get("channel"),
        territoryId: row?.territoryId || fd.get("territoryId"),
        distributorId: fd.get("distributorId") || null,
        chainId: fd.get("chainId") || null,
        employeeId: fd.get("employeeId") || null,
        colorHex: fd.get("colorHex") || "#1976D2",
        effectiveFrom: fd.get("effectiveFrom") || null,
        effectiveTo: fd.get("effectiveTo") || null
      };
      try {
        await api(isEdit ? `/api/dms/routes/${encodeURIComponent(row.id)}` : "/api/dms/routes", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu tuyến bán hàng.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-route").addEventListener("click", () => openRouteForm());
  $("#btn-transfer-route").addEventListener("click", async () => {
    const [outlets, routes] = await Promise.all([
      api("/api/dms/outlets?page=1&pageSize=200").catch(() => []),
      api("/api/dms/routes").catch(() => [])
    ]);
    showModal("Yêu cầu Điều chuyển Tuyến (DOA)", "Gửi phiếu duyệt điều chuyển điểm bán sang tuyến mới.", `<form id="trf-form"><div class="form-grid">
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
    if (rowAction === "edit" && row) return openRouteForm(row);
    if (rowAction === "delete") {
      if (!confirm("Xóa mềm tuyến này?")) return;
      try { await api(`/api/dms/routes/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa mềm tuyến.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "outlets" && row) {
      const [assigned, allOutlets] = await Promise.all([
        api(`/api/dms/routes/${encodeURIComponent(id)}/outlets`).catch(() => []),
        api(`/api/dms/outlets?channel=${encodeURIComponent(row.channel)}&page=1&pageSize=200`).catch(() => [])
      ]);
      const assignedMap = new Map(normalizeArray(assigned).map((x) => [String(x.outletId), x.sequenceOrder]));
      const items = normalizeArray(allOutlets);
      showModal(`Gán Điểm bán vào Tuyến: ${row.name}`, `Chỉ hiển thị điểm bán thuộc kênh ${row.channel}.`, `<form id="ro-form"><div style="max-height:360px;overflow:auto;display:grid;gap:8px">${items.map((o, i) => {
        const checked = assignedMap.has(String(o.id));
        const seq = assignedMap.get(String(o.id)) ?? i + 1;
        return `<div class="line-item-row cols-3"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" class="ro-chk" value="${escapeHtml(o.id)}" ${checked ? "checked" : ""}> <span>${escapeHtml(o.name)} (${escapeHtml(o.code)})</span></label><input type="number" class="ro-seq" data-oid="${escapeHtml(o.id)}" value="${seq}" min="1" placeholder="Thứ tự"><span></span></div>`;
      }).join("") || `<div class="empty-state">Không có điểm bán kênh ${escapeHtml(row.channel)}.</div>`}</div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu danh sách</button></div></form>`, true);
      $("#ro-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const outlets = $$("#ro-form .ro-chk:checked").map((chk) => {
          const seqInput = $(`#ro-form .ro-seq[data-oid="${chk.value}"]`);
          return { outletId: chk.value, sequenceOrder: Number(seqInput?.value || 1) };
        });
        try {
          await api(`/api/dms/routes/${encodeURIComponent(id)}/outlets`, { method: "PUT", body: { outlets } });
          closeModal(); toast("Đã cập nhật điểm bán trên tuyến.", "success");
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
  });
  await load();
}

// 5. OUTLETS & DRAFTS
async function renderOutlets(content) {
  setBreadcrumbs("Điểm bán (Outlet)");
  if (!["official", "drafts"].includes(state.tab)) state.tab = "official";
  const tabs = [{ label: "Điểm bán chính thức", value: "official" }, { label: "Nháp & Chờ duyệt DOA", value: "drafts" }];
  content.innerHTML = `${pageHeading("Điểm bán (Outlet GT & MT)", "Quản lý hồ sơ điểm bán 2 cấp hành chính, nháp mở mới và phê duyệt DOA.", `<button class="button" id="btn-create-draft" type="button">＋ Lưu nháp mở mới</button><button class="button button-primary" id="btn-create-outlet" type="button">＋ Tạo Điểm bán</button>`)}${renderTabs(tabs, state.tab)}<div id="outlet-region">${loadingPanel()}</div>`;
  const region = $("#outlet-region");

  async function load() {
    try {
      const ch = state.filters?.channel || "";
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (ch && state.tab === "official") params.set("channel", ch);
      if (state.search) params.set("search", state.search);
      const endpoint = state.tab === "drafts" ? `/api/dms/outlets/drafts?${params}` : `/api/dms/outlets?${params}`;
      const res = await api(endpoint);
      state.pageData = normalizeArray(res);
      state.total = Number(res?.total ?? state.pageData.length);
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.total,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        toolbarHtml: state.tab === "official" ? `<select id="out-ch" class="filter-control"><option value="">Tất cả kênh</option><option value="GT" ${ch === "GT" ? "selected" : ""}>GT</option><option value="MT" ${ch === "MT" ? "selected" : ""}>MT</option></select>` : "",
        columns: [["code", "Mã"], ["name", "Tên điểm bán"], ["channel", "Kênh"], ["outletType", "Loại"], ["approvalStatus", "Duyệt"], ["status", "Trạng thái"], ["phone", "Điện thoại"]],
        actions: (r) => state.tab === "drafts"
          ? [{ id: "detail", label: "Chi tiết" }, ...(r.approvalStatus === "Draft" || r.approvalStatus === "Rejected" ? [{ id: "submit-doa", label: "Gửi duyệt DOA" }] : []), { id: "delete", label: "Xóa mềm", danger: true }]
          : [{ id: "detail", label: "Chi tiết" }, { id: "delete", label: "Xóa mềm", danger: true }]
      });
      draw();
      $("#out-ch")?.addEventListener("change", (e) => { state.filters = { ...state.filters, channel: e.target.value }; state.pageNumber = 1; load(); });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openOutletForm(isDraft) {
    const [dists, chains, terrs, routes, emps, provs] = await Promise.all([
      api("/api/dms/distributors").catch(() => []),
      api("/api/dms/chains").catch(() => []),
      api("/api/dms/territories").catch(() => []),
      api("/api/dms/routes").catch(() => []),
      api("/api/dms/employees").catch(() => []),
      api("/api/dms/master/provinces").catch(() => [])
    ]);
    showModal(isDraft ? "Lưu nháp Điểm bán mới" : "Tạo Điểm bán mới", "GT gắn NPP; MT gắn Chuỗi (Chain).", `<form id="outlet-form"><div class="form-grid">
      <label class="field">Mã điểm bán *<input name="code" required></label>
      <label class="field">Tên điểm bán *<input name="name" required></label>
      <label class="field">Kênh *<select name="channel" id="of-ch"><option value="GT">GT</option><option value="MT">MT</option></select></label>
      <label class="field">Loại điểm bán<select name="outletType"><option value="Retail">Retail</option><option value="ModernTrade">ModernTrade</option><option value="Wholesale">Wholesale</option><option value="Pharmacy">Pharmacy</option><option value="Restaurant">Restaurant</option><option value="Other">Other</option></select></label>
      <label class="field">Nhà phân phối (GT)<select name="distributorId" id="of-dist">${selectOptionsHtml(normalizeArray(dists), "", "Chọn NPP")}</select></label>
      <label class="field">Chuỗi MT (Chain)<select name="chainId" id="of-chain">${selectOptionsHtml(normalizeArray(chains), "", "Chọn Chuỗi")}</select></label>
      <label class="field">Địa bàn<select name="territoryId">${selectOptionsHtml(normalizeArray(terrs).filter((t) => t.level === "Địa bàn"), "", "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`)}</select></label>
      <label class="field">Tuyến bán hàng<select name="routeId">${selectOptionsHtml(normalizeArray(routes), "", "Chọn tuyến", "id", (r) => `${r.name} (${r.channel})`)}</select></label>
      <label class="field">Nhân sự phụ trách<select name="salesRepresentativeId">${selectOptionsHtml(normalizeArray(emps), "", "Chọn nhân sự", "id", (e) => `${e.fullName} (${e.dmsRole || ""})`)}</select></label>
      <label class="field">Số điện thoại<input name="phone"></label>
      <label class="field">Ngày sinh đại diện<input name="representativeBirthDate" type="date"></label>
      <label class="field">Mã số thuế<input name="taxNumber"></label>
      <label class="field">Tỉnh/Thành (mới)<select name="provinceCode" id="of-prov">${selectOptionsHtml(normalizeArray(provs), "", "Chọn tỉnh/thành", "code", (p) => p.name)}</select></label>
      <label class="field">Phường/Xã (mới)<select name="wardCode" id="of-ward"><option value="">Chọn phường/xã</option></select></label>
      <label class="field full">Địa chỉ hiện tại<input name="address"></label>
      <label class="field full">Địa chỉ cũ (đối chiếu)<input name="oldAddress"></label>
      <label class="field">Vĩ độ (Latitude)<input name="latitude" type="number" step="any"></label>
      <label class="field">Kinh độ (Longitude)<input name="longitude" type="number" step="any"></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

    const sync = () => {
      const mt = $("#of-ch").value === "MT";
      $("#of-dist").disabled = mt; $("#of-dist").required = !isDraft && !mt; if (mt) $("#of-dist").value = "";
      $("#of-chain").disabled = !mt; $("#of-chain").required = !isDraft && mt; if (!mt) $("#of-chain").value = "";
    };
    $("#of-ch").addEventListener("change", sync); sync();
    $("#of-prov").addEventListener("change", async (e) => {
      const code = e.target.value;
      if (!code) { $("#of-ward").innerHTML = `<option value="">Chọn phường/xã</option>`; return; }
      const wards = normalizeArray(await api(`/api/dms/master/wards?provinceCode=${encodeURIComponent(code)}`).catch(() => []));
      $("#of-ward").innerHTML = selectOptionsHtml(wards, "", "Chọn phường/xã", "code", (w) => w.districtName ? `${w.name} (${w.districtName})` : w.name);
    });

    $("#outlet-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      const fd = new FormData(form);
      const body = {
        code: fd.get("code"), name: fd.get("name"), channel: fd.get("channel"), outletType: fd.get("outletType"),
        distributorId: fd.get("distributorId") || null, chainId: fd.get("chainId") || null,
        territoryId: fd.get("territoryId") || null, routeId: fd.get("routeId") || null,
        salesRepresentativeId: fd.get("salesRepresentativeId") || null,
        phone: fd.get("phone") || null, representativeBirthDate: fd.get("representativeBirthDate") || null,
        taxNumber: fd.get("taxNumber") || null, provinceCode: fd.get("provinceCode") || null,
        wardCode: fd.get("wardCode") || null,
        province: form.elements.provinceCode?.selectedOptions?.[0]?.value ? form.elements.provinceCode.selectedOptions[0].text : null,
        ward: form.elements.wardCode?.selectedOptions?.[0]?.value ? form.elements.wardCode.selectedOptions[0].text : null,
        address: fd.get("address") || null, oldAddress: fd.get("oldAddress") || null,
        latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null,
        longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null,
        status: isDraft ? "Draft" : "Active"
      };
      try {
        await api(isDraft ? "/api/dms/outlets/drafts" : "/api/dms/outlets", { method: "POST", body });
        closeModal(); toast(isDraft ? "Đã lưu nháp điểm bán." : "Đã tạo điểm bán.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-outlet").addEventListener("click", () => openOutletForm(false));
  $("#btn-create-draft").addEventListener("click", () => openOutletForm(true));
  region.addEventListener("click", async (ev) => {
    const step = ev.target.closest("[data-page-step]");
    if (step) { state.pageNumber = Math.max(1, state.pageNumber + Number(step.dataset.pageStep)); return load(); }
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    if (rowAction === "detail") {
      try { return showRecordDetailsModal(await api(`/api/dms/outlets/${encodeURIComponent(id)}`), "Chi tiết Điểm bán", "Outlet"); }
      catch (e) { return toast(e.message, "error"); }
    }
    if (rowAction === "submit-doa") {
      try { await api(`/api/dms/outlets/${encodeURIComponent(id)}/submit`, { method: "POST", body: {} }); toast("Đã gửi duyệt cửa hàng vào luồng DOA.", "success"); load(); }
      catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "delete") {
      if (!confirm("Xóa mềm điểm bán này?")) return;
      try { await api(`/api/dms/outlets/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa mềm điểm bán.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
  });
  await load();
}

// 6. EMPLOYEES, ASSIGNMENTS & KPI FORMULA BUILDER
async function renderEmployeesAndKpi(content) {
  setBreadcrumbs("Đội ngũ & KPI");
  if (!["employees", "kpi-config", "kpis"].includes(state.tab)) state.tab = "employees";
  const tabs = [
    { label: "Nhân sự & Phân công", value: "employees" },
    { label: "Công thức KPI (Builder)", value: "kpi-config" },
    { label: "Bảng điểm KPI Đội ngũ", value: "kpis" }
  ];
  const topBtn = state.tab === "employees"
    ? `<button class="button button-primary" id="btn-create-emp" type="button">＋ Thêm Nhân sự</button>`
    : state.tab === "kpi-config"
      ? `<button class="button button-primary" id="btn-create-kpi" type="button">＋ Tạo bộ KPI</button>` : "";
  content.innerHTML = `${pageHeading("Đội ngũ Thị trường & KPI Động", "Quản lý cây nhân sự kế thừa cha–con, phân công NPP/Địa bàn và công thức KPI tùy biến.", topBtn)}${renderTabs(tabs, state.tab)}<div id="emp-region">${loadingPanel()}</div>`;
  const region = $("#emp-region");

  if (state.tab === "employees") {
    const loadEmp = async () => {
      try {
        const rows = normalizeArray(await api("/api/dms/employees"));
        state.pageData = rows;
        const draw = () => renderDataTable(region, {
          rows: state.pageData, search: state.search,
          onSearch: (v, cb) => { state.search = v; draw(); cb(); },
          columns: [["employeeNumber", "Mã NV"], ["fullName", "Họ tên"], ["dmsRole", "Vai trò"], ["businessChannel", "Kênh"], ["team", "Nhóm"], ["jobTitle", "Chức danh"]],
          actions: [{ id: "detail", label: "Chi tiết" }, { id: "assign", label: "Phân công NPP/Địa bàn" }, { id: "delete", label: "Xóa mềm", danger: true }]
        });
        draw();
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    $("#btn-create-emp")?.addEventListener("click", async () => {
      const [roles, emps, dists, chains, terrs] = await Promise.all([
        api("/api/dms/roles").catch(() => []),
        api("/api/dms/employees").catch(() => []),
        api("/api/dms/distributors").catch(() => []),
        api("/api/dms/chains").catch(() => []),
        api("/api/dms/territories").catch(() => [])
      ]);
      showModal("Thêm Nhân sự DMS", "Gắn Vai trò động (hoặc mã vai trò), Kênh GT/MT/Shared và Quản lý trực tiếp (kế thừa cha–con).", `<form id="emp-form"><div class="form-grid">
        <label class="field">Mã nhân viên *<input name="employeeNumber" required></label>
        <label class="field">Họ và tên *<input name="fullName" required></label>
        <label class="field">Kênh *<select name="businessChannel" required><option value="GT">GT</option><option value="MT">MT</option><option value="Shared">Shared</option></select></label>
        <label class="field">Vai trò động (UI Role)<select name="roleId">${selectOptionsHtml(normalizeArray(roles), "", "Chọn vai trò động", "id", (r) => `${r.name} (${r.code} · ${r.channel})`)}</select></label>
        <label class="field">Mã vai trò DMS (nếu chưa dùng Role động)<select name="dmsRole"><option value="">Tự lấy từ Role động</option><option value="RSM">RSM</option><option value="ASM">ASM</option><option value="SS">SS</option><option value="SR">SR</option></select></label>
        <label class="field">Quản lý trực tiếp (Cấp cha)<select name="managerId">${selectOptionsHtml(normalizeArray(emps), "", "Không có", "id", (e) => `${e.fullName} (${e.dmsRole || "NV"})`)}</select></label>
        <label class="field">NPP mặc định (GT)<select name="distributorId">${selectOptionsHtml(normalizeArray(dists), "", "Chọn NPP")}</select></label>
        <label class="field">Chuỗi mặc định (MT)<select name="chainId">${selectOptionsHtml(normalizeArray(chains), "", "Chọn Chuỗi")}</select></label>
        <label class="field">Địa bàn<select name="territoryId">${selectOptionsHtml(normalizeArray(terrs), "", "Chọn địa bàn", "id", (t) => `${t.level}: ${t.name}`)}</select></label>
        <label class="field">Team / Nhóm<input name="team"></label>
        <label class="field">Mật khẩu tạo User (tùy chọn, >=12 ký tự)<input name="password" type="password" minlength="12"></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);

      $("#emp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const body = {
          employeeNumber: fd.get("employeeNumber"),
          fullName: fd.get("fullName"),
          businessChannel: fd.get("businessChannel"),
          roleId: fd.get("roleId") || null,
          dmsRole: fd.get("dmsRole") || null,
          managerId: fd.get("managerId") || null,
          distributorId: fd.get("distributorId") || null,
          chainId: fd.get("chainId") || null,
          territoryId: fd.get("territoryId") || null,
          team: fd.get("team") || null
        };
        try {
          const created = await api("/api/dms/employees", { method: "POST", body });
          const pwd = fd.get("password");
          if (pwd && String(pwd).length >= 12) {
            await api("/api/auth/users", { method: "POST", body: { userName: body.employeeNumber, password: pwd, role: "DmsManager", employeeId: created.id } });
          }
          closeModal(); toast("Đã tạo nhân sự.", "success"); loadEmp();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });

    region.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const { rowAction, id } = btn.dataset;
      const row = state.pageData.find((x) => String(x.id) === String(id));
      if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết Nhân sự", "Employee");
      if (rowAction === "delete") {
        if (!confirm("Xóa mềm nhân sự này?")) return;
        try { await api(`/api/dms/employees/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa mềm nhân sự.", "success"); loadEmp(); } catch (e) { toast(e.message, "error"); }
      }
      if (rowAction === "assign") {
        try {
          const [cur, dists, terrs] = await Promise.all([
            api(`/api/dms/employees/${encodeURIComponent(id)}/assignments`),
            api("/api/dms/distributors"),
            api("/api/dms/territories")
          ]);
          const curDist = new Set((cur.distributors || []).map((x) => String(x.distributorId)));
          const defDist = (cur.distributors || []).find((x) => x.isDefault)?.distributorId || "";
          const curTerr = new Set((cur.territories || []).map((x) => String(x.territoryId)));
          showModal(`Phân công: ${row?.fullName || ""}`, "Chọn NPP (GT), NPP mặc định (SR) và Địa bàn quản lý.", `<form id="asg-form">
            <label class="field">NPP mặc định (cho SR GT)<select name="defaultDistributorId">${selectOptionsHtml(normalizeArray(dists), defDist, "Không chọn")}</select></label>
            <div style="margin:12px 0 6px;font-size:11px;font-weight:700">Danh sách NPP phụ trách</div>
            <div class="switch-grid">${normalizeArray(dists).map((d) => `<label class="switch-card"><input type="checkbox" name="distIds" value="${escapeHtml(d.id)}" ${curDist.has(String(d.id)) ? "checked" : ""}><div><strong>${escapeHtml(d.name)}</strong><small>${escapeHtml(d.code)}</small></div></label>`).join("")}</div>
            <div style="margin:12px 0 6px;font-size:11px;font-weight:700">Danh sách Địa bàn phụ trách</div>
            <div class="switch-grid">${normalizeArray(terrs).map((t) => `<label class="switch-card"><input type="checkbox" name="terrIds" value="${escapeHtml(t.id)}" ${curTerr.has(String(t.id)) ? "checked" : ""}><div><strong>${escapeHtml(t.name)}</strong><small>${escapeHtml(t.level)} · ${escapeHtml(t.channel)}</small></div></label>`).join("")}</div>
            <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu phân công</button></div></form>`, true);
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
    const loadConfigs = async () => {
      try {
        const rows = normalizeArray(await api("/api/dms/kpi-configurations"));
        state.pageData = rows;
        renderDataTable(region, {
          rows, search: state.search,
          onSearch: (v, cb) => { state.search = v; loadConfigs(); cb(); },
          columns: [
            ["name", "Tên bộ KPI"], ["channel", "Kênh"], ["dmsRole", "Vai trò"],
            ["version", "Phiên bản"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"],
            ["items", "Số chỉ tiêu", (r) => `${(r.items || []).length} chỉ tiêu`]
          ],
          actions: [{ id: "detail", label: "Chi tiết" }, { id: "version", label: "Tạo Version +1" }]
        });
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
      const variables = varsRes.variables || [];
      const operators = varsRes.operators || ["(", ")", "+", "-", "*", "/"];
      const today = formatDateInput(new Date());
      const seedItems = prevRow?.items?.length ? prevRow.items : [{ metricKey: "DS_DA_XAC_NHAN", displayName: "Doanh số xác nhận", formulaExpression: "DS_DA_XAC_NHAN", targetValue: 100000000, weightPercent: 100 }];

      showModal(prevRow ? `Tạo Version ${prevRow.version + 1} cho ${prevRow.name}` : "KPI Formula Builder", "Ghép công thức từ biến hệ thống + toán tử (), +, -, *, /. Tổng trọng số bắt buộc = 100%.", `<form id="kpi-form"><div class="form-grid">
        <label class="field">Tên bộ KPI *<input name="name" value="${escapeHtml(prevRow?.name || "")}" required></label>
        <label class="field">Kênh *<select name="channel" ${prevRow ? "disabled" : ""}><option value="GT" ${(prevRow?.channel || "GT") === "GT" ? "selected" : ""}>GT</option><option value="MT" ${prevRow?.channel === "MT" ? "selected" : ""}>MT</option></select></label>
        <label class="field">Vai trò động<select name="roleId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(roles), prevRow?.roleId, "Chọn role động", "id", (r) => `${r.name} (${r.code})`)}</select></label>
        <label class="field">Mã vai trò (DmsRole) *<input name="dmsRole" value="${escapeHtml(prevRow?.dmsRole || "SR")}" ${prevRow ? "readonly" : "required"}></label>
        <label class="field">NPP (tùy chọn)<select name="distributorId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(dists), prevRow?.distributorId, "Toàn kênh")}</select></label>
        <label class="field">Chuỗi MT (tùy chọn)<select name="chainId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(chains), prevRow?.chainId, "Không")}</select></label>
        <label class="field">Địa bàn (tùy chọn)<select name="territoryId" ${prevRow ? "disabled" : ""}>${selectOptionsHtml(normalizeArray(terrs), prevRow?.territoryId, "Tất cả địa bàn")}</select></label>
        <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${escapeHtml(today)}" required></label>
        <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((prevRow?.effectiveTo || "").slice(0, 10))}"></label>
      </div>
      <div style="margin:12px 0 6px;font-size:10px;font-weight:700">Biến dữ liệu & Toán tử (bấm để chèn vào ô công thức đang chọn)</div>
      <div class="chip-list">${variables.map((v) => `<button type="button" class="chip-btn" data-insert="${escapeHtml(v.key)}" title="${escapeHtml(v.name)}">${escapeHtml(v.key)}</button>`).join("")}${operators.map((op) => `<button type="button" class="chip-btn" data-insert="${escapeHtml(op)}">${escapeHtml(op)}</button>`).join("")}</div>
      <div style="margin:12px 0 6px;display:flex;justify-content:space-between;align-items:center"><strong style="font-size:11px">Danh sách chỉ tiêu KPI (Tổng trọng số = 100%)</strong><button type="button" class="button button-small" id="btn-add-kpi-item">＋ Thêm chỉ tiêu</button></div>
      <div id="kpi-items-box" class="line-items-box"></div>
      <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu bộ KPI</button></div></form>`, true);

      let activeFormulaInput = null;
      const box = $("#kpi-items-box");
      const addItemRow = (item = {}) => {
        const div = document.createElement("div");
        div.className = "line-item-row cols-4";
        div.innerHTML = `<input class="k-key" placeholder="Mã chỉ tiêu (vd: VPO)" value="${escapeHtml(item.metricKey || "")}" required>
          <input class="k-formula" placeholder="Công thức (vd: DS_DA_XAC_NHAN / AO)" value="${escapeHtml(item.formulaExpression || "")}">
          <input class="k-target" type="number" step="any" min="0.01" placeholder="Target" value="${escapeHtml(item.targetValue ?? 100)}" required>
          <input class="k-weight" type="number" step="any" min="1" max="100" placeholder="%" value="${escapeHtml(item.weightPercent ?? 100)}" required>
          <button type="button" class="button button-small button-danger k-del">×</button>`;
        div.querySelector(".k-formula").addEventListener("focus", (e) => { activeFormulaInput = e.target; });
        div.querySelector(".k-del").addEventListener("click", () => { if (box.children.length > 1) div.remove(); });
        box.appendChild(div);
        activeFormulaInput = div.querySelector(".k-formula");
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
      if (btn.dataset.rowAction === "detail") showRecordDetailsModal(row, "Chi tiết Bộ KPI", "KpiConfiguration");
      if (btn.dataset.rowAction === "version") openKpiBuilder(row);
    });
    await loadConfigs();
  } else {
    const from = state.filters?.from || formatDateInput(new Date(Date.now() - 29 * 86400000));
    const to = state.filters?.to || formatDateInput(new Date());
    try {
      const res = await api(`/api/dms/reports/team-kpis?${new URLSearchParams({ from, to })}`);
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
          ? `<div class="panel-header" style="margin:16px 0 8px"><h2>Chi tiết chỉ tiêu KPI</h2></div>${row.metrics.map((m) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(m.name)} (${escapeHtml(m.metricKey)})</strong><small>Công thức: ${escapeHtml(m.formulaExpression || m.metricKey)}</small><div style="margin-top:4px;font-size:11px">Thực đạt: <b>${m.actual}</b> / Mục tiêu: <b>${m.targetValue}</b> · Đạt: <b>${m.achievementPercent}%</b> · Trọng số: ${m.weightPercent}% → Điểm: <b>${m.weightedScore}%</b></div></div>`).join("")}`
          : "";
        showRecordDetailsModal(row, `KPI: ${row.fullName}`, "", extra);
      });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }
}

// 7. ATTENDANCE & WORK PLANS
async function renderAttendanceAndWorkPlans(content) {
  setBreadcrumbs("Chấm công & Lịch công tác");
  if (!["attendance", "work-plans"].includes(state.tab)) state.tab = "attendance";
  const tabs = [{ label: "Chấm công GPS", value: "attendance" }, { label: "Đăng ký & Báo cáo Công tác", value: "work-plans" }];
  const btnHtml = state.tab === "attendance"
    ? `<button class="button button-primary" id="btn-create-att" type="button">＋ Ghi nhận chấm công</button>`
    : `<button class="button button-primary" id="btn-create-wp" type="button">＋ Đăng ký lịch công tác</button>`;
  content.innerHTML = `${pageHeading("Chấm công & Lịch làm việc / Công tác", "Chấm công nội/ngoại tuyến và đăng ký lịch công tác theo cấu hình công ty (phê duyệt DOA).", btnHtml)}${renderTabs(tabs, state.tab)}<div id="att-region">${loadingPanel()}</div>`;
  const region = $("#att-region");

  if (state.tab === "attendance") {
    const from = state.filters?.from || formatDateInput(new Date(Date.now() - 30 * 86400000));
    const to = state.filters?.to || formatDateInput(new Date());
    const loadAtt = async () => {
      try {
        const params = new URLSearchParams({
          from: new Date(`${from}T00:00:00Z`).toISOString(),
          to: new Date(`${to}T23:59:59Z`).toISOString()
        });
        if (state.filters?.employeeId) params.set("employeeId", state.filters.employeeId);
        const rows = normalizeArray(await api(`/api/dms/attendance?${params}`));
        state.pageData = rows;
        renderDataTable(region, {
          rows, search: state.search,
          onSearch: (v, cb) => { state.search = v; loadAtt(); cb(); },
          toolbarHtml: `<label class="field">Từ<input id="att-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="att-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><button class="button button-small" id="btn-att-filter" type="button">Lọc</button>`,
          columns: [["eventType", "Sự kiện"], ["occurredAt", "Thời điểm"], ["isOffline", "Ngoại tuyến"], ["addressText", "Địa chỉ"], ["latitude", "Vĩ độ"], ["longitude", "Kinh độ"], ["note", "Ghi chú"]]
        });
        $("#btn-att-filter").addEventListener("click", () => {
          state.filters = { from: $("#att-from").value, to: $("#att-to").value };
          renderAttendanceAndWorkPlans(content);
        });
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    $("#btn-create-att")?.addEventListener("click", async () => {
      const emps = normalizeArray(await api("/api/dms/employees").catch(() => []));
      const allowOffline = state.companySettings?.allowOfflineCheckIn !== false;
      showModal("Ghi nhận Chấm công", allowOffline ? "Hỗ trợ nội tuyến (Office) và ngoại tuyến (Offline)." : "Chế độ ngoại tuyến đang tắt trong Cấu hình Công ty.", `<form id="att-form"><div class="form-grid">
        <label class="field">Nhân viên *<select name="employeeId" required>${selectOptionsHtml(emps, state.user?.employeeId || "", "Chọn nhân viên", "id", (e) => `${e.fullName} (${e.employeeNumber})`)}</select></label>
        <label class="field">Loại sự kiện *<select name="eventType" required><option value="OfficeCheckIn">OfficeCheckIn</option><option value="OfficeCheckOut">OfficeCheckOut</option>${allowOffline ? `<option value="OfflineCheckIn">OfflineCheckIn</option><option value="OfflineCheckOut">OfflineCheckOut</option>` : ""}</select></label>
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
    const loadWp = async () => {
      try {
        const rows = normalizeArray(await api("/api/dms/work-plans"));
        state.pageData = rows;
        renderDataTable(region, {
          rows, search: state.search,
          onSearch: (v, cb) => { state.search = v; loadWp(); cb(); },
          columns: [["workType", "Loại lịch"], ["startDate", "Từ ngày"], ["endDate", "Đến ngày"], ["status", "Trạng thái duyệt"], ["note", "Ghi chú"], ["reports", "Báo cáo tiến độ", (r) => `${(r.reports || []).length} báo cáo`]],
          actions: (r) => [{ id: "detail", label: "Chi tiết / Lịch sử" }, ...(r.status === "Approved" ? [{ id: "report", label: "Thêm báo cáo" }] : [])]
        });
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    $("#btn-create-wp")?.addEventListener("click", async () => {
      const [emps, dists] = await Promise.all([api("/api/dms/employees").catch(() => []), api("/api/dms/distributors").catch(() => [])]);
      const today = formatDateInput(new Date());
      const maxTrip = state.companySettings?.maxBusinessTripDaysPerMonth ?? 10;
      const lockDay = state.companySettings?.workPlanLockDayOfMonth ?? 8;
      showModal("Đăng ký Lịch làm việc / Công tác", `Giới hạn công tác: ${maxTrip} ngày/tháng · Khóa sửa sau ngày ${lockDay} hàng tháng.`, `<form id="wp-form"><div class="form-grid">
        <label class="field">Nhân sự<select name="employeeId">${selectOptionsHtml(normalizeArray(emps), state.user?.employeeId || "", "Mặc định bản thân", "id", (e) => e.fullName)}</select></label>
        <label class="field">Loại lịch *<select name="workType"><option value="BusinessTrip">BusinessTrip (Công tác)</option><option value="MarketWork">MarketWork (Đi thị trường)</option><option value="Office">Office (Văn phòng)</option></select></label>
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
          ? `<div class="panel-header" style="margin:16px 0 8px"><h2>Lịch sử báo cáo tiến độ (Read-only)</h2></div>${row.reports.map((rep) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(rep.reportedBy)} · ${escapeHtml(formatValue(rep.reportedAt, "reportedAt"))}</strong><div style="margin-top:4px;font-size:11px">${escapeHtml(rep.content)}</div></div>`).join("")}`
          : "";
        return showRecordDetailsModal(row, "Chi tiết Lịch công tác", "WorkPlanRequest", timeline);
      }
      if (btn.dataset.rowAction === "report") {
        showModal("Cập nhật Báo cáo Công tác (Append-only)", "Báo cáo đã lưu không thể chỉnh sửa hoặc xóa.", `<form id="wpr-form"><label class="field full">Nội dung tiến độ *<textarea name="content" required></textarea></label><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Ghi nhận báo cáo</button></div></form>`);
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
