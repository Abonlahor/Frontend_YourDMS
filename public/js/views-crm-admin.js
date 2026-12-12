import {
  $, $$, api, beginViewLoad, isViewActive, escapeHtml, formatValue, getActiveCompany, getDefaultCurrencyCode, hasPermission, invalidateMasterDataSchema,
  isAdminUser, isGroupContext, loadCompaniesAndSettings, loadIndustryProfiles, loadMasterDataSchema, normalizeArray, reloadWorkspaceContext, showModal,
  closeModal, invalidateIndustryProfiles, state, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import {
  applyCompanyLogoDisplays, applyCompanyThemeFromSettings, applyThemeConfig, bindLogoPicker, bindThemeControls,
  openThemeStudioModal, renderCompanyLogoBox, renderLogoPickerHtml, renderThemeControlsHtml
} from "./theme.js";
import {
  AUDIT_ENTITY_TYPE_LABELS, AUDIT_ENTITY_TYPES, COMM_PROVIDER_OPTIONS, CONTACT_TYPE_OPTIONS, CURRENCY_PRESETS,
  DOA_DOCUMENT_TYPE_LABELS, DOA_DOCUMENT_TYPE_OPTIONS, INVOICE_PROVIDER_OPTIONS, PERMISSION_RESOURCES, RFM_SEGMENT_OPTIONS,
  SOURCE_DEPARTMENT_OPTIONS, TIMEZONE_OPTIONS,
  getVisiblePermissionResources, pageHeading, setBreadcrumbs, renderTabs, loadingPanel
} from "./pages-config.js";
import {
  applyApiFieldErrors, auditTimelineHtml, bindChannelTargets, clearFieldErrors, createActionGuard, currencyOptionsHtml, formatAuditSideSummary, renderAuditHistoryTable, renderDataTable,
  selectOptionsHtml, showErrorSummary, showFieldErrors, showLoadError, showRecordDetailsModal, staticOptionsHtml, trashFilterOptions, workflowStepperHtml
} from "./ui-table.js";
import { permAttr } from "./permission-guard.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";

export async function renderCrmOrAdminPage(pageId, content) {
  if (pageId === "contacts") return renderContacts(content);
  if (pageId === "leads") return renderLeads(content);
  if (pageId === "approvals") return renderApprovals(content);
  if (pageId === "invoices") return renderInvoices(content);
  if (pageId === "communications") return renderCommunications(content);
  if (pageId === "company-settings") return renderCompanySettings(content);
  if (pageId === "roles") return renderDynamicRoles(content);
  if (pageId === "companies") return renderCompaniesAndGroups(content);
  if (pageId === "users") return renderUsersPage(content);
  if (pageId === "audit") return renderAuditPage(content);
}

// 1. CONTACTS
async function renderContacts(content) {
  setBreadcrumbs("Liên hệ CRM");
  content.innerHTML = `${pageHeading("Liên hệ CRM", "Quản lý danh bạ khách hàng/đối tác và ngày sinh người đại diện.", hasPermission("contacts", "create") ? `<button class="button button-primary" id="btn-create-contact" type="button">＋ Thêm liên hệ</button>` : "")}<div id="crm-region">${loadingPanel()}</div>`;
  const region = $("#crm-region");

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (state.search) params.set("search", state.search);
      if (state.sortBy) { params.set("sortBy", state.sortBy); params.set("sortDir", state.sortDir); }
      const res = await api(withDeletedQuery(`/api/crm/contacts?${params}`), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      const rows = normalizeArray(res);
      state.pageData = rows;
      const contactTypeLabels = Object.fromEntries(CONTACT_TYPE_OPTIONS.map((x) => [x.value, x.label]));
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: Number(res?.total ?? rows.length),
        onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; load(); },
        onServerSearch: (v) => { state.search = v; state.pageNumber = 1; load(); },
        onSortChange: () => { state.pageNumber = 1; load(); },
        columns: [["name", "Tên liên hệ"], ["contactType", "Loại", (r) => escapeHtml(t(contactTypeLabels[r.contactType] || r.contactType || "—"))], ["phone", "Điện thoại"], ["email", "Email"], ["taxNumber", "Mã số thuế"], ["channel", "Kênh"], ["birthDate", "Ngày sinh"]],
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
        bulkDeleteUrl: "/api/crm/contacts",
        ...trashFilterOptions("contacts", load)
      });
      draw();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  function openForm(row = null) {
    const isEdit = Boolean(row);
    showModal(isEdit ? "Sửa liên hệ" : "Thêm liên hệ CRM", "", `<form id="cnt-form"><div class="form-grid">
      <label class="field">Tên liên hệ *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Loại liên hệ<select name="contactType">${staticOptionsHtml(CONTACT_TYPE_OPTIONS, row?.contactType || "Customer")}</select></label>
      <label class="field">Điện thoại<input name="phone" value="${escapeHtml(row?.phone || "")}"></label>
      <label class="field">Email<input name="email" type="email" value="${escapeHtml(row?.email || "")}"></label>
      <label class="field">Mã số thuế<input name="taxNumber" value="${escapeHtml(row?.taxNumber || "")}"></label>
      <label class="field">Ngày sinh<input name="birthDate" type="date" value="${escapeHtml((row?.birthDate || "").slice(0, 10))}"></label>
      <label class="field">Kênh<select name="channel"><option value="">Chọn kênh</option><option value="GT" ${row?.channel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row?.channel === "MT" ? "selected" : ""}>MT</option></select></label>
      <label class="field">Phân khúc RFM<select name="rfmSegment">${staticOptionsHtml(RFM_SEGMENT_OPTIONS, row?.rfmSegment || "", "Không chọn")}</select></label>
      <label class="field full">Địa chỉ<input name="address" value="${escapeHtml(row?.address || "")}"></label>
      <label class="field">Vĩ độ<input name="latitude" type="number" step="any" value="${escapeHtml(row?.latitude ?? "")}"></label>
      <label class="field">Kinh độ<input name="longitude" type="number" step="any" value="${escapeHtml(row?.longitude ?? "")}"></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
    $("#cnt-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const body = {
        name: fd.get("name"), contactType: fd.get("contactType") || "Customer", phone: fd.get("phone") || null,
        email: fd.get("email") || null, taxNumber: fd.get("taxNumber") || null, birthDate: fd.get("birthDate") || null,
        channel: fd.get("channel") || null, rfmSegment: fd.get("rfmSegment") || null, address: fd.get("address") || null,
        latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null,
        longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null
      };
      try {
        await api(isEdit ? `/api/crm/contacts/${encodeURIComponent(row.id)}` : "/api/crm/contacts", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu liên hệ.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-contact")?.addEventListener("click", () => openForm());
  region.addEventListener("click", async (ev) => {
    const step = ev.target.closest("[data-page-step]");
    if (step) { state.pageNumber = Math.max(1, state.pageNumber + Number(step.dataset.pageStep)); return load(); }
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const row = state.pageData.find((x) => String(x.id) === String(btn.dataset.id));
    if (btn.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết liên hệ", "Contact", "", { onEdit: () => openForm(row) });
    if (btn.dataset.rowAction === "edit" && row) return openForm(row);
    if (btn.dataset.rowAction === "delete") {
      if (!confirm(t("Xóa liên hệ này?"))) return;
      try { await api(`/api/crm/contacts/${encodeURIComponent(btn.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa liên hệ.", "success"); load(); }
      catch (e) { toast(e.message, "error"); }
    }
  });
  await load();
}

// 2. LEADS (Visit without task, Mark Lost, Convert to Outlet via DOA)
async function renderLeads(content) {
  setBreadcrumbs("Điểm bán tiềm năng");
  content.innerHTML = `${pageHeading("CRM điểm bán tiềm năng", "Khai thác điểm bán tiềm năng, viếng thăm không cần lịch trước, đánh dấu thất bại và chuyển đổi thành điểm bán qua DOA.", hasPermission("leads", "create") ? `<button class="button button-primary" id="btn-create-lead" type="button">＋ Tạo điểm bán tiềm năng</button>` : "")}<div id="lead-region">${loadingPanel()}</div>`;
  const region = $("#lead-region");

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const ch = state.filters?.channel || "";
      const rows = normalizeArray(await api(withDeletedQuery(ch ? `/api/crm/leads?channel=${encodeURIComponent(ch)}` : "/api/crm/leads"), { signal: loadTicket.signal }));
      if (!loadTicket.isCurrent()) return;
      state.pageData = rows;
      const sourceDeptLabels = Object.fromEntries(SOURCE_DEPARTMENT_OPTIONS.map((x) => [x.value, x.label]));
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        toolbarHtml: `<select id="lead-ch" class="filter-control"><option value="">Tất cả kênh</option><option value="GT" ${ch === "GT" ? "selected" : ""}>GT</option><option value="MT" ${ch === "MT" ? "selected" : ""}>MT</option></select>`,
        columns: [["title", "Tên điểm bán tiềm năng"], ["channel", "Kênh"], ["stage", "Giai đoạn"], ["phone", "SĐT"], ["sourceDepartment", "Phòng ban nguồn", (r) => escapeHtml(t(sourceDeptLabels[r.sourceDepartment] || r.sourceDepartment || "—"))], ["score", "Điểm"], ["assignedTo", "Phụ trách"]],
        actions: (r) => [
          { id: "detail", label: "Chi tiết" },
          ...(r.stage !== "Converted" ? [{ id: "visit", label: "Viếng thăm" }, { id: "convert", label: "Chuyển điểm bán" }, { id: "lost", label: "Đánh dấu thất bại", danger: true }] : []),
          { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }
        ],
        bulkDeleteUrl: "/api/crm/leads",
        ...trashFilterOptions("leads", load)
      });
      draw();
      $("#lead-ch")?.addEventListener("change", (e) => { state.filters = { ...state.filters, channel: e.target.value }; load(); });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openLeadForm(row = null) {
    const isEdit = Boolean(row);
    const [contacts, dists, chains, terrs, emps] = await Promise.all([
      api("/api/crm/contacts?page=1&pageSize=200").catch(() => []),
      api("/api/dms/distributors").catch(() => []),
      api("/api/dms/chains").catch(() => []),
      api("/api/dms/territories").catch(() => []),
      api("/api/dms/employees").catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    const terrList = normalizeArray(terrs);
    const empList = normalizeArray(emps);
    const filterByChannel = (items, ch, key = "channel") => items.filter((x) => !x[key] || x[key] === ch || x[key] === "Shared");
    const initCh = row?.channel || "GT";
    showModal(isEdit ? "Cập nhật điểm bán tiềm năng" : "Tạo điểm bán tiềm năng", "", `<form id="lead-form"><div class="form-grid">
      <label class="field">Tiêu đề / tên điểm bán *<input name="title" value="${escapeHtml(row?.title || "")}" required></label>
      <label class="field">Kênh *<select name="channel" id="lf-ch"><option value="GT" ${initCh === "GT" ? "selected" : ""}>GT</option><option value="MT" ${initCh === "MT" ? "selected" : ""}>MT</option></select></label>
      <label class="field">Liên hệ CRM<select name="contactId">${selectOptionsHtml(normalizeArray(contacts), row?.contactId, "Không chọn")}</select></label>
      <label class="field">Số điện thoại<input name="phone" value="${escapeHtml(row?.phone || "")}"></label>
      <label class="field" id="lf-dist-wrap">NPP (GT)<select name="distributorId" id="lf-dist">${selectOptionsHtml(normalizeArray(dists), row?.distributorId, "Chọn NPP")}</select></label>
      <label class="field" id="lf-chain-wrap">Chuỗi (MT)<select name="chainId" id="lf-chain">${selectOptionsHtml(normalizeArray(chains), row?.chainId, "Chọn chuỗi")}</select></label>
      <label class="field">Địa bàn<select name="territoryId" id="lf-terr">${selectOptionsHtml(filterByChannel(terrList, initCh), row?.territoryId, "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`)}</select></label>
      <label class="field">Nhân sự phụ trách<select name="assignedEmployeeId" id="lf-emp">${selectOptionsHtml(filterByChannel(empList, initCh, "businessChannel"), row?.assignedEmployeeId, "Chọn nhân sự", "id", (e) => e.fullName)}</select></label>
      <label class="field">Phòng ban nguồn<select name="sourceDepartment">${staticOptionsHtml(SOURCE_DEPARTMENT_OPTIONS, row?.sourceDepartment || "", "Không chọn")}</select></label>
      <label class="field">Ngày sinh đại diện<input name="representativeBirthDate" type="date" value="${escapeHtml((row?.representativeBirthDate || "").slice(0, 10))}"></label>
      <label class="field">Điểm (0–100)<input name="score" type="number" min="0" max="100" value="${escapeHtml(row?.score ?? 50)}"></label>
      <label class="field">Xác suất (%)<input name="probability" type="number" min="0" max="100" value="${escapeHtml(row?.probability ?? 50)}"></label>
      <label class="field full">Địa chỉ<input name="address" value="${escapeHtml(row?.address || "")}"></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);
    bindChannelTargets($("#lf-ch"), { distWrap: $("#lf-dist-wrap"), distSelect: $("#lf-dist"), chainWrap: $("#lf-chain-wrap"), chainSelect: $("#lf-chain") });
    $("#lf-ch").addEventListener("change", (ev) => {
      const ch = ev.target.value;
      const curTerr = $("#lf-terr").value;
      const curEmp = $("#lf-emp").value;
      $("#lf-terr").innerHTML = selectOptionsHtml(filterByChannel(terrList, ch), curTerr, "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`);
      $("#lf-emp").innerHTML = selectOptionsHtml(filterByChannel(empList, ch, "businessChannel"), curEmp, "Chọn nhân sự", "id", (e) => e.fullName);
    });
    $("#lead-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const body = {
        title: fd.get("title"), channel: fd.get("channel"), contactId: fd.get("contactId") || null,
        phone: fd.get("phone") || null, distributorId: fd.get("distributorId") || null, chainId: fd.get("chainId") || null,
        territoryId: fd.get("territoryId") || null, assignedEmployeeId: fd.get("assignedEmployeeId") || null,
        sourceDepartment: fd.get("sourceDepartment") || null, representativeBirthDate: fd.get("representativeBirthDate") || null,
        score: Number(fd.get("score") || 0), probability: Number(fd.get("probability") || 0),
        address: fd.get("address") || null, stage: row?.stage || "New"
      };
      try {
        await api(isEdit ? `/api/crm/leads/${encodeURIComponent(row.id)}` : "/api/crm/leads", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu điểm bán tiềm năng.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-lead")?.addEventListener("click", () => openLeadForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (!row) return;
    if (rowAction === "detail") return showRecordDetailsModal(row, `Chi tiết điểm bán tiềm năng: ${row.title}`, "Lead", "", { onEdit: () => openLeadForm(row) });
    if (rowAction === "edit") return openLeadForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa điểm bán tiềm năng này?"))) return;
      try { await api(`/api/crm/leads/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa điểm bán tiềm năng.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "visit") {
      showModal(`Viếng thăm điểm bán tiềm năng: ${row.title}`, "Viếng thăm nhanh không cần tạo lịch trước.", `<form id="lv-form"><div class="form-grid">
        <label class="field">Vĩ độ<input name="latitude" type="number" step="any" value="${escapeHtml(row.latitude ?? 10.7769)}"></label>
        <label class="field">Kinh độ<input name="longitude" type="number" step="any" value="${escapeHtml(row.longitude ?? 106.7009)}"></label>
        <label class="field full">Ảnh chụp (URL)<input name="photoUrl"></label>
        <label class="field full">Ghi chú viếng thăm<textarea name="note"></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu viếng thăm</button></div></form>`);
      $("#lv-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api(`/api/crm/leads/${encodeURIComponent(id)}/visit`, { method: "POST", body: { latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null, longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null, photoUrl: fd.get("photoUrl") || null, note: fd.get("note") || null } });
          closeModal(); toast("Đã ghi nhận viếng thăm điểm bán tiềm năng.", "success"); load();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
    if (rowAction === "lost") {
      showModal(`Đánh dấu thất bại: ${row.title}`, "Ghi nhận lý do từ chối hoặc ngưng khai thác điểm bán tiềm năng.", `<form id="lead-lost-form"><div class="form-grid">
        <label class="field full">Lý do từ chối / ngưng khai thác *<textarea name="reason" required placeholder="Nhập lý do..."></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-danger" type="submit">Xác nhận thất bại</button></div></form>`);
      $("#lead-lost-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const reason = new FormData(ev2.currentTarget).get("reason");
        try { await api(`/api/crm/leads/${encodeURIComponent(id)}/lost`, { method: "POST", body: { reason } }); closeModal(); toast("Đã đánh dấu điểm bán tiềm năng thất bại.", "success"); load(); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
    if (rowAction === "convert") {
      const [dists, chains, terrs, routes] = await Promise.all([
        api("/api/dms/distributors").catch(() => []), api("/api/dms/chains").catch(() => []),
        api("/api/dms/territories").catch(() => []), api("/api/dms/routes").catch(() => [])
      ]);
      if (!isViewActive(content)) return;
      const terrList = normalizeArray(terrs);
      const routeList = normalizeArray(routes);
      const initCh = row.channel || "GT";
      const byCh = (items) => items.filter((x) => !x.channel || x.channel === initCh || x.channel === "Shared");
      showModal(`Chuyển đổi thành điểm bán (DOA)`, "Tạo phiếu duyệt DOA; khi duyệt bước cuối hệ thống tự tạo điểm bán chính thức.", `<form id="lc-form"><div class="form-grid">
        <label class="field">Mã điểm bán dự kiến<input name="outletCode" placeholder="Tự sinh nếu để trống"></label>
        <label class="field">Tên điểm bán<input name="outletName" value="${escapeHtml(row.title)}"></label>
        <label class="field">Kênh<select name="channel" id="lc-ch"><option value="GT" ${initCh === "GT" ? "selected" : ""}>GT</option><option value="MT" ${initCh === "MT" ? "selected" : ""}>MT</option></select></label>
        <label class="field" id="lc-dist-wrap">NPP (nếu GT)<select name="distributorId" id="lc-dist">${selectOptionsHtml(normalizeArray(dists), row.distributorId, "Chọn NPP")}</select></label>
        <label class="field" id="lc-chain-wrap">Chuỗi (nếu MT)<select name="chainId" id="lc-chain">${selectOptionsHtml(normalizeArray(chains), row.chainId, "Chọn chuỗi")}</select></label>
        <label class="field">Địa bàn<select name="territoryId" id="lc-terr">${selectOptionsHtml(byCh(terrList), row.territoryId, "Chọn địa bàn")}</select></label>
        <label class="field full">Tuyến bán hàng<select name="routeId" id="lc-route">${selectOptionsHtml(byCh(routeList), row.routeId, "Chọn tuyến")}</select></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gửi duyệt chuyển đổi</button></div></form>`, true);
      bindChannelTargets($("#lc-ch"), { distWrap: $("#lc-dist-wrap"), distSelect: $("#lc-dist"), chainWrap: $("#lc-chain-wrap"), chainSelect: $("#lc-chain") });
      $("#lc-ch").addEventListener("change", (ev2) => {
        const ch = ev2.target.value;
        const filterCh = (items) => items.filter((x) => !x.channel || x.channel === ch || x.channel === "Shared");
        $("#lc-terr").innerHTML = selectOptionsHtml(filterCh(terrList), "", "Chọn địa bàn");
        $("#lc-route").innerHTML = selectOptionsHtml(filterCh(routeList), "", "Chọn tuyến");
      });
      $("#lc-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api(`/api/crm/leads/${encodeURIComponent(id)}/convert`, { method: "POST", body: { outletCode: fd.get("outletCode") || null, outletName: fd.get("outletName") || null, channel: fd.get("channel"), distributorId: fd.get("distributorId") || null, chainId: fd.get("chainId") || null, territoryId: fd.get("territoryId") || null, routeId: fd.get("routeId") || null } });
          closeModal(); toast("Đã gửi phiếu chuyển đổi sang điểm bán vào DOA.", "success"); load();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
  });
  await load();
}

// 3. APPROVALS & DYNAMIC DOA WORKFLOWS
/**
 * Mô hình stepper cho phiếu duyệt nhiều cấp (Phase 3d): một bước cho mỗi cấp 1..totalSteps.
 * Trả về `{ steps, currentKey, outcome, note }` cho `workflowStepperHtml`.
 */
export function buildApprovalStepper(request = {}) {
  const total = Math.max(1, Number(request?.totalSteps) || 1);
  const current = Math.min(total, Math.max(1, Number(request?.currentStep) || 1));
  const steps = Array.from({ length: total }, (_, i) => ({ key: `step-${i + 1}`, label: `Cấp ${i + 1}` }));
  const status = String(request?.status || "Pending");
  if (status === "Approved") return { steps, currentKey: `step-${total}`, outcome: "done", note: "Phiếu đã được duyệt đủ các cấp." };
  if (status === "Rejected") {
    const rejected = normalizeArray(request?.actions).filter((a) => a?.decision === "Rejected").pop();
    const at = Number(rejected?.stepOrder) || current;
    return { steps, currentKey: `step-${at}`, outcome: "rejected", note: rejected?.comment ? `Bị từ chối ở cấp ${at}: ${rejected.comment}` : `Bị từ chối ở cấp ${at}.` };
  }
  return { steps, currentKey: `step-${current}`, outcome: "", note: `Đang chờ duyệt cấp ${current}/${total}.` };
}

/** Sự kiện timeline của phiếu duyệt: thời điểm gửi và từng quyết định theo cấp (từ `actions`). */
export function buildApprovalTimelineEvents(request = {}) {
  const decisionLabels = { Approved: "Duyệt", Rejected: "Từ chối" };
  return [
    { at: request?.createdAt, title: "Gửi yêu cầu duyệt", actor: request?.requester || "" },
    ...normalizeArray(request?.actions).map((a) => ({
      at: a?.createdAt,
      title: `Cấp ${a?.stepOrder ?? "?"}: ${decisionLabels[a?.decision] || a?.decision || ""}`,
      actor: a?.actor || "",
      detail: a?.comment || "",
      tone: a?.decision === "Rejected" ? "danger" : "success"
    }))
  ].filter((e) => e.at);
}

async function renderApprovals(content) {
  setBreadcrumbs("Phê duyệt (DOA)");
  if (!["requests", "workflows"].includes(state.tab)) state.tab = "requests";
  const tabs = [{ label: "Yêu cầu phê duyệt", value: "requests" }, { label: "Cấu hình luồng duyệt (DOA)", value: "workflows" }];
  const btn = state.tab === "requests"
    ? `<button class="button button-primary" id="btn-create-apr" type="button" ${permAttr("approvals", "create")} data-write-action>＋ Tạo yêu cầu duyệt</button>`
    : `<button class="button button-primary" id="btn-create-wf" type="button" ${permAttr("approvals", "create")} data-write-action>＋ Tạo luồng DOA</button>`;
  content.innerHTML = `${pageHeading("Phê duyệt đa cấp động (DOA)", "Quản lý phiếu duyệt nhiều cấp và cấu hình quy trình duyệt trên UI.", btn)}${renderTabs(tabs, state.tab)}<div id="apr-region">${loadingPanel()}</div>`;
  const region = $("#apr-region");
  const actionGuard = createActionGuard();
  const fieldError = (key) => `<small class="field-error-text" data-field-error="${key}" hidden></small>`;

  if (state.tab === "requests") {
    // Phase 3d: state riêng, phân trang và tìm kiếm phía server (trước đây chỉ thấy 50 phiếu đầu).
    const view = getViewState("approval-requests", { filters: { status: "", documentType: "" } });
    const approvalStatusOpts = [
      { value: "Pending", label: "Chờ duyệt" },
      { value: "Approved", label: "Đã duyệt" },
      { value: "Rejected", label: "Từ chối" }
    ];
    const canDecide = () => hasPermission("approvals", "approve") && !isGroupContext();
    const drawRequests = () => {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "approvals",
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; load(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; load(); },
        toolbarHtml: `<select id="apr-st" class="filter-control" aria-label="${escapeHtml(t("Lọc trạng thái"))}">${staticOptionsHtml(approvalStatusOpts, view.filters.status || "", "Tất cả trạng thái")}</select>
          <select id="apr-dt" class="filter-control" aria-label="${escapeHtml(t("Lọc loại phiếu"))}">${staticOptionsHtml(DOA_DOCUMENT_TYPE_OPTIONS, view.filters.documentType || "", "Tất cả loại phiếu")}</select>`,
        columns: [
          ["title", "Tiêu đề"], ["documentType", "Loại phiếu", (r) => escapeHtml(t(DOA_DOCUMENT_TYPE_LABELS[r.documentType] || r.documentType || "—"))], ["requester", "Người gửi"],
          ["currentStep", "Tiến độ cấp", (r) => escapeHtml(`Bước ${r.currentStep}/${r.totalSteps}`)],
          ["status", "Trạng thái"], ["createdAt", "Ngày tạo"]
        ],
        actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "Pending" && canDecide() ? [{ id: "decision", label: "Quyết định" }] : [])]
      });
      $("#apr-st")?.addEventListener("change", (e) => { view.filters.status = e.target.value; view.pageNumber = 1; load(); });
      $("#apr-dt")?.addEventListener("change", (e) => { view.filters.documentType = e.target.value; view.pageNumber = 1; load(); });
    };
    const load = async () => {
      const loadTicket = beginViewLoad(content, "load");
      try {
        const params = buildListQuery(view, { status: view.filters.status, documentType: view.filters.documentType });
        const res = await api(`/api/approvals/requests?${params}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        if (res && Array.isArray(res.items)) {
          view.rows = res.items;
          view.total = Number(res.total ?? res.items.length);
        } else {
          view.rows = normalizeArray(res);
          view.total = view.rows.length;
        }
        drawRequests();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, load);
      }
    };
    $("#btn-create-apr")?.addEventListener("click", () => {
      showModal("Tạo yêu cầu phê duyệt", "", `<form id="apr-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
        <label class="field full">Tiêu đề *<input name="title" required>${fieldError("title")}</label>
        <label class="field">Loại phiếu duyệt *<select name="documentType">${staticOptionsHtml([...DOA_DOCUMENT_TYPE_OPTIONS, { value: "General", label: DOA_DOCUMENT_TYPE_LABELS.General }])}</select></label>
        <label class="field">Giá trị (nếu có)<input name="amount" type="number" step="any">${fieldError("amount")}</label>
        <label class="field full">Nội dung chi tiết<textarea name="payload"></textarea></label>
      </div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Gửi yêu cầu</button></div></form>`);
      const form = $("#apr-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("create-request", async () => {
          clearFieldErrors(form);
          const title = String(form.title.value || "").trim();
          if (!title) {
            const errors = { title: t("Vui lòng nhập tiêu đề.") };
            showFieldErrors(form, errors);
            showErrorSummary(form, errors);
            return;
          }
          const dt = form.documentType.value;
          try {
            await api("/api/approvals/requests", { method: "POST", body: { title, category: dt, documentType: dt, amount: form.amount.value ? Number(form.amount.value) : null, payload: form.payload.value ? { description: form.payload.value } : null } });
            closeModal(); toast("Đã tạo yêu cầu phê duyệt.", "success"); load();
          } catch (e) {
            if (applyApiFieldErrors(form, e)) showErrorSummary(form, e.data.errors);
            else showErrorSummary(form, {}, e.message);
          }
        }, $(`[form="apr-form"][type="submit"]`));
      });
    });
    const openDecision = (row) => {
      const stepper = buildApprovalStepper(row);
      showModal("Quyết định phê duyệt", `Đang ở bước ${row.currentStep}/${row.totalSteps}.`, `${workflowStepperHtml(stepper.steps, stepper.currentKey, { outcome: stepper.outcome, label: "Các cấp duyệt" })}<form id="dec-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
        <label class="field full">Kết quả *<select name="decision" required><option value="Approved">Phê duyệt</option><option value="Rejected">Từ chối</option></select></label>
        <label class="field full">Nhận xét (bắt buộc khi từ chối)<textarea name="comment"></textarea>${fieldError("comment")}</label>
      </div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action ${permAttr("approvals", "approve")}>Gửi quyết định</button></div></form>`);
      const form = $("#dec-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run(`decision:${row.id}`, async () => {
          clearFieldErrors(form);
          const decision = form.decision.value;
          const comment = String(form.comment.value || "").trim();
          if (decision === "Rejected" && !comment) {
            const errors = { comment: t("Vui lòng nhập lý do khi từ chối.") };
            showFieldErrors(form, errors);
            showErrorSummary(form, errors);
            return;
          }
          try {
            // expectedStep: BE trả 409 nếu phiếu đã sang cấp khác (bấm trùng, người khác vừa duyệt) thay vì duyệt thêm một cấp.
            await api(`/api/approvals/requests/${encodeURIComponent(row.id)}/decision`, { method: "POST", body: { decision, comment: comment || null, expectedStep: Number(row.currentStep) || 1 } });
            closeModal(); toast("Đã xử lý phiếu duyệt.", "success"); load();
          } catch (e) {
            showErrorSummary(form, {}, e.message);
            if (e?.status === 409) load();
          }
        }, $(`[form="dec-form"][type="submit"]`));
      });
    };
    region.addEventListener("click", (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = view.rows.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (!row) return;
      if (btnEl.dataset.rowAction === "detail") {
        const stepper = buildApprovalStepper(row);
        const extra = `${workflowStepperHtml(stepper.steps, stepper.currentKey, { outcome: stepper.outcome, note: stepper.note, label: "Các cấp duyệt" })}${auditTimelineHtml(buildApprovalTimelineEvents(row), { title: "Lịch sử duyệt từng cấp", emptyText: "Chưa có quyết định nào." })}`;
        return showRecordDetailsModal(row, `Phiếu duyệt: ${row.title}`, "ApprovalRequest", extra);
      }
      if (btnEl.dataset.rowAction === "decision" && canDecide()) return openDecision(row);
    });
    await load();
  } else {
    const view = getViewState("approval-workflows");
    const loadWf = async () => {
      const loadTicket = beginViewLoad(content, "loadWf");
      try {
        const rows = normalizeArray(await api(withDeletedQuery("/api/approvals/workflows", Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }));
        if (!loadTicket.isCurrent()) return;
        view.rows = rows;
        renderDataTable(region, {
          rows, viewState: view, permResource: "approvals",
          columns: [["name", "Tên quy trình"], ["documentType", "Loại phiếu", (r) => escapeHtml(t(DOA_DOCUMENT_TYPE_LABELS[r.documentType] || r.documentType || "—"))], ["channel", "Kênh"], ["steps", "Số cấp duyệt", (r) => escapeHtml(`${(r.steps || []).length} cấp`)], ["isActive", "Trạng thái"]],
          actions: [{ id: "detail", label: "Chi tiết" }, { id: "delete", label: "Xóa", danger: true }],
          bulkDeleteUrl: "/api/approvals/workflows",
          ...trashFilterOptions("approval-workflows", loadWf, "approvals", view)
        });
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadWf);
      }
    };
    $("#btn-create-wf")?.addEventListener("click", async () => {
      const roles = normalizeArray(await api("/api/dms/roles").catch(() => []));
      if (!isViewActive(content)) return;
      showModal("Tạo luồng phê duyệt đa cấp (DOA)", "Thiết lập tuần tự từ cấp 1 đến cấp N.", `<form id="wf-form" novalidate><div class="form-error" id="modal-error" data-error-summary></div><div class="form-grid">
        <label class="field">Tên quy trình *<input name="name" required>${fieldError("name")}</label>
        <label class="field">Loại phiếu *<select name="documentType">${staticOptionsHtml(DOA_DOCUMENT_TYPE_OPTIONS)}</select></label>
        <label class="field">Kênh áp dụng<select name="channel"><option value="All">Tất cả kênh</option><option value="GT">GT</option><option value="MT">MT</option></select></label>
      </div>
      <div style="margin:12px 0 6px;display:flex;justify-content:space-between;align-items:center"><strong style="font-size:13px">Các cấp duyệt</strong><button type="button" class="button button-small" id="btn-add-step">＋ Thêm cấp duyệt</button></div>
      <div id="wf-steps" class="line-items-box"></div>
      <div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Lưu quy trình</button></div></form>`, true);
      const box = $("#wf-steps");
      const addStep = () => {
        const d = document.createElement("div");
        d.className = "line-item-row cols-3";
        d.innerHTML = `<select class="ws-role" aria-label="${escapeHtml(t("Vai trò duyệt"))}">${selectOptionsHtml(roles, "", "Chọn vai trò duyệt", "id", (r) => `${r.name} (${r.code})`)}</select>
          <label class="check-inline"><input type="checkbox" class="ws-esc" checked><span>Tự leo cấp nếu vắng</span></label>
          <button type="button" class="button button-small button-danger ws-del" aria-label="${escapeHtml(t("Xóa cấp duyệt"))}">×</button>`;
        d.querySelector(".ws-del").addEventListener("click", () => {
          if (box.children.length <= 1) return toast("Quy trình cần ít nhất một cấp duyệt.", "warning");
          d.remove();
        });
        box.appendChild(d);
      };
      addStep();
      $("#btn-add-step").addEventListener("click", addStep);
      const form = $("#wf-form");
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("create-workflow", async () => {
          clearFieldErrors(form);
          const name = String(form.name.value || "").trim();
          if (!name) {
            const errors = { name: t("Vui lòng nhập tên quy trình.") };
            showFieldErrors(form, errors);
            showErrorSummary(form, errors);
            return;
          }
          const steps = [...box.children].map((r, i) => ({
            stepOrder: i + 1,
            approverRoleId: r.querySelector(".ws-role").value || null,
            approverUserId: null,
            escalateToParentOnAbsence: r.querySelector(".ws-esc").checked
          }));
          try {
            await api("/api/approvals/workflows", { method: "POST", body: { name, documentType: form.documentType.value, channel: form.channel.value, steps } });
            closeModal(); toast("Đã tạo luồng DOA.", "success"); loadWf();
          } catch (e) {
            if (applyApiFieldErrors(form, e)) showErrorSummary(form, e.data.errors);
            else showErrorSummary(form, {}, e.message);
          }
        }, $(`[form="wf-form"][type="submit"]`));
      });
    });
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = view.rows.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết luồng DOA", "ApprovalWorkflow");
      if (btnEl.dataset.rowAction === "delete") {
        if (!confirm(t("Xóa luồng DOA này?"))) return;
        await actionGuard.run(`delete-wf:${btnEl.dataset.id}`, async () => {
          try { await api(`/api/approvals/workflows/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa luồng DOA.", "success"); loadWf(); }
          catch (e) { toast(e.message, "error"); }
        }, btnEl);
      }
    });
    await loadWf();
  }
}

// 4. INVOICES (Fixed field names + honest 501 disabled issue)
async function renderInvoices(content) {
  setBreadcrumbs("Hóa đơn điện tử");
  content.innerHTML = `${pageHeading("Hóa đơn điện tử", "Bản nháp hóa đơn lưu trong hệ thống; phát hành qua provider trả HTTP 501 khi chưa cấu hình.", hasPermission("invoices", "create") ? `<button class="button button-primary" id="btn-create-inv" type="button">＋ Tạo hóa đơn nháp</button>` : "")}<div id="inv-el-region">${loadingPanel()}</div>`;
  const region = $("#inv-el-region");
  const drawInvoices = () => renderDataTable(region, {
    rows: state.pageData, search: state.search,
    onSearch: (v, cb) => { state.search = v; drawInvoices(); cb(); },
    columns: [["invoiceNumber", "Số hóa đơn"], ["buyerName", "Khách hàng"], ["buyerTaxNumber", "Mã số thuế"], ["provider", "Nhà cung cấp"], ["currency", "Tiền tệ"], ["total", "Tổng tiền"], ["status", "Trạng thái"]],
    actions: ["detail", "issue-disabled"]
  });
  const load = async () => {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const rows = normalizeArray(await api("/api/invoices/electronic", { signal: loadTicket.signal }));
      if (!loadTicket.isCurrent()) return;
      state.pageData = rows;
      drawInvoices();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  };
  $("#btn-create-inv")?.addEventListener("click", async () => {
    const orders = normalizeArray(await api("/api/dms/orders?page=1&pageSize=100").catch(() => []));
    if (!isViewActive(content)) return;
    showModal("Tạo hóa đơn điện tử nháp", "Phát hành hóa đơn điện tử cần cấu hình provider adapter.", `<form id="einv-form"><div class="form-grid">
      <label class="field">Đơn hàng GT liên kết<select name="dmsOrderId" id="einv-order">${selectOptionsHtml(orders, "", "Không liên kết", "id", (o) => `${o.orderNumber} (${formatValue(o.total, "total", o.currency)})`)}</select></label>
      <label class="field">Nhà cung cấp *<select name="provider" required>${staticOptionsHtml(INVOICE_PROVIDER_OPTIONS, "VNPT")}</select></label>
      <label class="field">Tiền tệ *<select name="currency" id="einv-currency" required>${currencyOptionsHtml()}</select></label>
      <label class="field">Tên người mua *<input name="buyerName" required></label>
      <label class="field">Mã số thuế<input name="buyerTaxNumber"></label>
      <label class="field">Email người mua<input name="buyerEmail" type="email"></label>
      <label class="field">Tổng tiền *<input name="total" type="number" step="any" min="0" required></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu nháp</button></div></form>`);
    $("#einv-order")?.addEventListener("change", (ev) => {
      const ord = orders.find((o) => String(o.id) === String(ev.target.value));
      const curSel = $("#einv-currency");
      if (ord?.currency && curSel) curSel.value = ord.currency;
    });
    $("#einv-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try {
        await api("/api/invoices/electronic", { method: "POST", body: { dmsOrderId: fd.get("dmsOrderId") || null, provider: fd.get("provider"), currency: fd.get("currency"), buyerName: fd.get("buyerName"), buyerTaxNumber: fd.get("buyerTaxNumber") || null, buyerEmail: fd.get("buyerEmail") || null, total: Number(fd.get("total")) } });
        closeModal(); toast("Đã lưu hóa đơn nháp.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  });
  region.addEventListener("click", (ev) => {
    const btnEl = ev.target.closest("[data-row-action='detail']");
    if (!btnEl) return;
    const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
    if (row) showRecordDetailsModal(row, "Chi tiết hóa đơn điện tử", "ElectronicInvoice");
  });
  await load();
}

// 5. COMMUNICATIONS & INTEGRATION LOGS
async function renderCommunications(content) {
  setBreadcrumbs("Tin nhắn & tích hợp");
  if (!["messages", "logs"].includes(state.tab)) state.tab = "messages";
  const tabs = [{ label: "Hàng đợi tin nhắn", value: "messages" }, { label: "Nhật ký tích hợp", value: "logs" }];
  const btn = state.tab === "messages" && hasPermission("communications", "create") ? `<button class="button button-primary" id="btn-create-msg" type="button">＋ Tạo bản ghi tin nhắn</button>` : "";
  content.innerHTML = `${pageHeading("Truyền thông & nhật ký tích hợp", "Ghi nhận tin nhắn SMS, Zalo, Email hoặc thông báo đẩy vào hàng đợi và theo dõi nhật ký tích hợp.", btn)}${renderTabs(tabs, state.tab)}<div id="comm-region">${loadingPanel()}</div>`;
  const region = $("#comm-region");

  if (state.tab === "messages") {
    const channelLabels = { SMS: "SMS", Zalo: "Zalo", Email: "Email", FirebasePush: "Thông báo đẩy" };
    const drawMessages = () => renderDataTable(region, {
      rows: state.pageData, search: state.search, onSearch: (v, cb) => { state.search = v; drawMessages(); cb(); },
      columns: [["channel", "Kênh", (r) => escapeHtml(t(channelLabels[r.channel] || r.channel || "—"))], ["recipient", "Người nhận"], ["content", "Nội dung"], ["provider", "Nhà cung cấp"], ["status", "Trạng thái"], ["createdAt", "Ngày tạo"]]
    });
    const load = async () => {
      const loadTicket = beginViewLoad(content, "load");
      const rows = normalizeArray(await api("/api/communications/messages", { signal: loadTicket.signal }).catch(() => []));
      if (!loadTicket.isCurrent()) return;
      state.pageData = rows;
      drawMessages();
    };
    $("#btn-create-msg")?.addEventListener("click", () => {
      showModal("Tạo bản ghi tin nhắn", "Bản ghi được đưa vào hàng đợi xử lý; cần cấu hình nhà cung cấp để gửi thực tế.", `<form id="msg-form"><div class="form-grid">
        <label class="field">Kênh *<select name="channel" required><option value="SMS">SMS</option><option value="Zalo">Zalo</option><option value="Email">Email</option><option value="FirebasePush">Thông báo đẩy</option></select></label>
        <label class="field">Nhà cung cấp<select name="provider">${staticOptionsHtml(COMM_PROVIDER_OPTIONS, "", "Không chọn")}</select></label>
        <label class="field full">Người nhận *<input name="recipient" required></label>
        <label class="field full">Nội dung *<textarea name="content" required></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Xếp hàng đợi</button></div></form>`);
      $("#msg-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try { await api("/api/communications/messages", { method: "POST", body: Object.fromEntries(new FormData(ev.currentTarget)) }); closeModal(); toast("Đã đưa tin nhắn vào hàng đợi.", "success"); load(); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    await load();
  } else {
    const rows = normalizeArray(await api("/api/communications/logs").catch(() => []));
    if (!isViewActive(content)) return;
    state.pageData = rows;
    const drawLogs = () => renderDataTable(region, {
      rows: state.pageData, search: state.search, onSearch: (v, cb) => { state.search = v; drawLogs(); cb(); },
      columns: [["occurredAt", "Thời gian"], ["integration", "Tích hợp"], ["operation", "Thao tác"], ["status", "Trạng thái"], ["referenceId", "Mã tham chiếu"], ["responseSummary", "Tóm tắt"]],
      actions: [{ id: "detail", label: "Chi tiết" }]
    });
    drawLogs();
    region.addEventListener("click", (ev) => {
      const btnEl = ev.target.closest("[data-row-action='detail']");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (row) showRecordDetailsModal(row, "Chi tiết nhật ký tích hợp");
    });
  }
}

// 6. COMPANY UI SETTINGS
async function renderCompanySettings(content) {
  setBreadcrumbs("Cấu hình công ty");
  if (isGroupContext()) {
    content.innerHTML = `${pageHeading("Cấu hình hệ thống theo công ty", "Thiết lập thông số vận hành, quy tắc GPS, lịch công tác và bật/tắt phân hệ tùy chọn.")}
      <div class="panel"><div class="empty-state"><div class="empty-icon">🏢</div><strong>Đang ở chế độ xem toàn tập đoàn</strong>Mỗi công ty con có cấu hình vận hành, tiền tệ, giao diện và logo riêng. Hãy chọn một công ty con cụ thể ở bộ chuyển đổi góc trên để chỉnh sửa cấu hình.</div></div>`;
    return;
  }
  if (!["general", "custom-fields"].includes(state.tab)) state.tab = "general";
  const settingsTabs = [{ label: "Cấu hình chung", value: "general" }, { label: "Ngành nghề & trường tùy chỉnh", value: "custom-fields" }];
  content.innerHTML = `${pageHeading("Cấu hình hệ thống theo công ty", "Thiết lập thông số vận hành, quy tắc GPS, lịch công tác và bật/tắt phân hệ tùy chọn.")}${renderTabs(settingsTabs, state.tab)}<div id="set-region">${loadingPanel()}</div>`;
  const region = $("#set-region");
  if (state.tab === "custom-fields") return renderCustomFieldsAdmin(content, region);
  try {
    const [s, currencies, industryProfiles] = await Promise.all([
      api("/api/dms/company-settings"),
      api("/api/dms/currencies").catch(() => []),
      loadIndustryProfiles().catch(() => null)
    ]);
    if (!isViewActive(content)) return;
    state.companySettings = s;
    state.currencies = normalizeArray(currencies);
    const activeCompany = getActiveCompany();
    region.innerHTML = `<form id="settings-form" class="panel"><div class="form-grid">
      <div class="field full" id="settings-logo-section">
        <div class="settings-divider" style="margin-top:0;padding-top:0;border-top:0">
          <div>
            <strong>Biểu tượng / Logo riêng của công ty</strong>
            <small class="field-hint">Hiển thị tại ô nhận diện công ty trên Sidebar, Topbar, Tổng quan và danh sách công ty.</small>
          </div>
        </div>
        ${renderLogoPickerHtml(activeCompany?.logoUrl || "", "logoUrl")}
      </div>
      <label class="field">Ngành nghề (industry profile)${industryProfiles
        ? `<select name="industryProfileCode">${industryProfiles.map((p) => `<option value="${escapeHtml(p.code)}" ${String(s.industryProfileCode || "FMCG") === String(p.code) ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}</select><small class="field-hint">Đổi ngành sẽ thêm trường mặc định của ngành, không xóa dữ liệu đã có.</small>`
        : `<select name="industryProfileCode" disabled><option>${escapeHtml(s.industryProfileCode || "FMCG")}</option></select><small class="field-hint">${escapeHtml(t("Không tải được danh sách ngành nghề, giữ nguyên ngành hiện tại."))}</small>`}</label>
      <label class="field">Múi giờ hiển thị<select name="timeZoneId" required>${staticOptionsHtml(TIMEZONE_OPTIONS, s.timeZoneId || "Asia/Ho_Chi_Minh")}</select></label>
      <label class="field">Tiền tệ mặc định<select name="defaultCurrencyCode" required>${currencyOptionsHtml(s.defaultCurrencyCode || getDefaultCurrencyCode())}</select></label>
      <label class="field">Bán kính GPS hợp lệ mặc định (m)<input name="gpsRadiusMeters" type="number" min="0" value="${s.gpsRadiusMeters ?? 200}" required></label>
      <label class="field">Sai số GPS kênh GT (m)<input name="gtGpsRadiusMeters" type="number" min="0" value="${s.gtGpsRadiusMeters ?? ""}" placeholder="Mặc định theo cấu hình chung"></label>
      <label class="field">Sai số GPS kênh MT (m)<input name="mtGpsRadiusMeters" type="number" min="0" value="${s.mtGpsRadiusMeters ?? ""}" placeholder="Mặc định theo cấu hình chung"></label>
      <label class="field">Thời gian viếng thăm tối thiểu (phút)<input name="minTimeVisitMinutes" type="number" min="0" value="${s.minTimeVisitMinutes ?? 0}" required></label>
      <label class="field">Số ngày công tác tối đa / tháng<input name="maxBusinessTripDaysPerMonth" type="number" min="0" max="31" value="${s.maxBusinessTripDaysPerMonth ?? 10}" required></label>
      <label class="field">Ngày khóa lịch công tác hàng tháng (1-28)<input name="workPlanLockDayOfMonth" type="number" min="1" max="28" value="${s.workPlanLockDayOfMonth ?? 8}" required></label>
      <label class="field">Phiên bản app tối thiểu<input name="minAppVersion" value="${escapeHtml(s.minAppVersion || "")}" placeholder="vd: 26.3.138"></label>
      <label class="field">Trường điểm bán được sửa trên di động<input name="editableOutletFieldsJson" value="${escapeHtml(s.editableOutletFieldsJson || "[]")}"></label>
      <div class="field full">
        <div class="settings-divider">
          <div>
            <strong>Quy tắc đơn hàng sell-out &amp; chốt kỳ doanh số</strong>
            <small class="field-hint">Tự động hủy đơn sell-out quá hạn không xác nhận (trả lại tồn kho giữ chỗ) và đẩy doanh số sau mốc chốt sang kỳ tháng tiếp theo.</small>
          </div>
          <button class="button button-small" id="btn-run-autocancel" type="button">⏱ Quét hủy đơn quá hạn ngay</button>
        </div>
      </div>
      <label class="field">Tự động hủy đơn sell-out nếu không xác nhận sau (giờ, 0 = tắt)<input name="sellOutAutoCancelHours" type="number" min="0" max="720" value="${s.sellOutAutoCancelHours ?? 48}" required></label>
      <label class="field">Thời hạn giao bù tối đa sau xuất kho (giờ, 0 = tắt)<input name="sellOutPartialDeliveryMaxHours" type="number" min="0" max="720" value="${s.sellOutPartialDeliveryMaxHours ?? 48}" required></label>
      <label class="field">Mốc xét hiệu lực CTKM sell-out<select name="promoEvaluationDateMode"><option value="CreatedAt" ${s.promoEvaluationDateMode !== "SubmittedAt" ? "selected" : ""}>Theo ngày tạo đơn (giữ KM cho nhân viên)</option><option value="SubmittedAt" ${s.promoEvaluationDateMode === "SubmittedAt" ? "selected" : ""}>Theo ngày gửi duyệt (chống giữ suất)</option></select></label>
      <label class="field">Thời hạn giữ CTKM đơn nháp (giờ, 0 = không giới hạn)<input name="sellOutDraftPromoHoldHours" type="number" min="0" max="720" value="${s.sellOutDraftPromoHoldHours ?? 24}" required></label>
      <label class="field">Ngày chốt kỳ doanh số (0 = ngày cuối tháng, 1-28)<input name="salesPeriodCutoffDay" type="number" min="0" max="28" value="${s.salesPeriodCutoffDay ?? 0}" required></label>
      <label class="field">Giờ chốt kỳ doanh số (0-24h, quá giờ này tính sang kỳ sau)<input name="salesPeriodCutoffHour" type="number" min="0" max="24" value="${s.salesPeriodCutoffHour ?? 24}" required></label>
      <div class="field full"><div class="switch-grid">
        <label class="switch-card"><input type="checkbox" name="autoAssignOutletSalesRepByWard" ${s.autoAssignOutletSalesRepByWard !== false ? "checked" : ""}><div><strong>Tự gán SR theo phường khi SS+ tạo cửa hàng</strong><small>Khớp bảng phân công phường của NPP; để trống nếu phường chưa gán SR</small></div></label>
        <label class="switch-card"><input type="checkbox" name="allowOfflineCheckIn" ${s.allowOfflineCheckIn ? "checked" : ""}><div><strong>Cho phép chấm công ngoại tuyến</strong><small>Bật chấm công vào/ra ngoại tuyến lưu nhật ký GPS</small></div></label>
        <label class="switch-card"><input type="checkbox" name="requireOutletPhoneOtp" ${s.requireOutletPhoneOtp ? "checked" : ""}><div><strong>Yêu cầu OTP SĐT khi mở điểm bán</strong><small>Áp dụng trước khi gửi duyệt điểm bán mới</small></div></label>
        <label class="switch-card"><input type="checkbox" name="allowMultipleOrdersPerOutletPerDay" ${s.allowMultipleOrdersPerOutletPerDay ? "checked" : ""}><div><strong>Cho phép nhiều đơn sell-out/ngày/điểm bán</strong><small>Tắt để giới hạn tối đa 1 đơn/ngày</small></div></label>
        <label class="switch-card"><input type="checkbox" name="enableMobileOrderCreation" ${s.enableMobileOrderCreation ? "checked" : ""}><div><strong>Cho phép tạo đơn trên di động (GT)</strong><small>Kênh MT luôn khóa</small></div></label>
        <label class="switch-card"><input type="checkbox" name="enableLotDateFefo" ${s.enableLotDateFefo ? "checked" : ""}><div><strong>Theo dõi lô/hạn sử dụng (FEFO)</strong><small>Bật khai báo lô, cảnh báo hạn sử dụng &amp; xuất theo FEFO</small></div></label>
        <label class="switch-card"><input type="checkbox" name="enableMinMaxStockAlert" ${s.enableMinMaxStockAlert ? "checked" : ""}><div><strong>Cảnh báo tồn kho tối thiểu/tối đa</strong><small>Bật thiết lập ngưỡng &amp; quét cảnh báo tồn</small></div></label>
        <label class="switch-card"><input type="checkbox" name="shareCatalogInGroup" ${s.shareCatalogInGroup ? "checked" : ""}><div><strong>Chia sẻ danh mục trong tập đoàn</strong><small>Dùng chung sản phẩm &amp; liên hệ giữa các công ty</small></div></label>
        <label class="switch-card"><input type="checkbox" name="requireLatestAppVersion" ${s.requireLatestAppVersion ? "checked" : ""}><div><strong>Bắt buộc cập nhật ứng dụng mới nhất</strong><small>Kiểm tra qua cấu hình di động từ xa</small></div></label>
      </div></div>
      <div class="field full" id="settings-theme-section">
        <div class="settings-divider">
          <div>
            <strong>Giao diện &amp; chủ đề riêng của công ty</strong>
            <small class="field-hint">Mỗi công ty có thể chọn bảng màu thương hiệu và chế độ sáng/tối riêng.</small>
          </div>
        </div>
        ${renderThemeControlsHtml(s)}
      </div>
    </div><div class="form-error" id="settings-error" style="margin-top:12px"></div><div class="modal-actions"><button class="button button-primary" type="submit">Lưu cấu hình công ty</button></div></form>
    <div class="panel" style="margin-top:18px" id="company-modules-panel">
      <div class="panel-header">
        <div>
          <h2>Phân hệ &amp; gói tính năng đang bật cho công ty</h2>
          <div class="panel-subtitle">Tùy biến các phân hệ nghiệp vụ riêng cho công ty này (tự động đồng bộ lô/FEFO, tồn tối thiểu/tối đa và menu giao diện).</div>
        </div>
        <button class="button button-primary button-small" id="btn-manage-own-modules" type="button">⚙ Cấu hình gói &amp; phân hệ</button>
      </div>
      <div id="company-modules-summary" style="font-size:13px;color:var(--muted)"></div>
    </div>
    <div class="panel" style="margin-top:18px" id="sellout-workflow-panel">
      <div class="panel-header">
        <div>
          <h2>Cấu hình quy trình &amp; phân quyền từng bước đơn hàng sell-out</h2>
          <div class="panel-subtitle">Quản trị viên tùy biến nhóm quyền, phạm vi áp dụng, chặn tự duyệt, cho phép trả đơn hoặc hủy đơn tại mỗi bước.</div>
        </div>
        <button class="button button-primary button-small" id="btn-save-sellout-wf" type="button">Lưu quy trình sell-out</button>
      </div>
      <div id="sellout-wf-region" class="table-wrap">${loadingPanel()}</div>
    </div>
    <div class="panel" style="margin-top:18px" id="currencies-panel">
      <div class="panel-header">
        <div>
          <h2>Cấu hình đa tiền tệ</h2>
          <div class="panel-subtitle">Khai báo các đồng tiền được phép giao dịch trong công ty (không tự quy đổi tỷ giá).</div>
        </div>
        <button class="button button-primary button-small" id="btn-add-currency" type="button">＋ Thêm tiền tệ</button>
      </div>
      <div id="currencies-table-region"></div>
    </div>`;

    bindLogoPicker($("#settings-logo-section"), (val) => {
      applyCompanyLogoDisplays({ ...(activeCompany || {}), logoUrl: val }, false);
    });
    bindThemeControls($("#settings-theme-section"), (draft) => {
      applyThemeConfig(draft, state.companyId, false);
    });
    $("#btn-run-autocancel")?.addEventListener("click", async () => {
      try {
        const res = await api("/api/dms/orders/auto-cancel-expired", { method: "POST" });
        toast(`Đã quét và tự động hủy ${res?.cancelledCount ?? 0} đơn Sell-out quá hạn.`, "success");
      } catch (err) { toast(err.message, "error"); }
    });

    const renderCurrenciesTable = () => {
      renderDataTable($("#currencies-table-region"), {
        rows: state.currencies,
        disableSearch: true,
        columns: [
          ["code", "Mã tiền tệ"], ["name", "Tên tiền tệ"], ["symbol", "Ký hiệu"],
          ["decimalPlaces", "Số lẻ thập phân"], ["isDefault", "Mặc định"], ["isActive", "Trạng thái"], ["displayOrder", "Thứ tự"]
        ],
        actions: (r) => [
          { id: "edit-cur", label: "Sửa" },
          ...(!r.isDefault ? [{ id: "del-cur", label: "Xóa", danger: true }] : [])
        ]
      });
    };
    renderCurrenciesTable();

    const openCurrencyModal = (row = null) => {
      const isEdit = Boolean(row);
      const isLockedDefault = Boolean(row?.isDefault);
      const initialCode = row?.code || "USD";
      const presets = CURRENCY_PRESETS.some((p) => p.code === initialCode)
        ? CURRENCY_PRESETS
        : [{ code: initialCode, name: row?.name || initialCode, symbol: row?.symbol || initialCode, decimalPlaces: row?.decimalPlaces ?? 2 }, ...CURRENCY_PRESETS];
      const preset = presets.find((p) => p.code === initialCode) || presets[0];
      showModal(isEdit ? `Cập nhật tiền tệ: ${row.code}` : "Thêm tiền tệ cho công ty", "Chỉ cấu hình các đồng tiền được phép sử dụng (chưa quy đổi tỷ giá).", `<form id="curr-form"><div class="form-grid">
        <label class="field">Mã tiền tệ (ISO 4217) *<select name="code" id="cf-code" ${isEdit ? "disabled" : "required"}>${presets.map((p) => `<option value="${p.code}" ${initialCode === p.code ? "selected" : ""}>${p.code} — ${p.name} (${p.symbol})</option>`).join("")}</select></label>
        <label class="field">Tên tiền tệ *<input name="name" id="cf-name" value="${escapeHtml(row?.name || preset.name)}" required></label>
        <label class="field">Ký hiệu<input name="symbol" id="cf-sym" value="${escapeHtml(row?.symbol || preset.symbol)}" maxlength="10"></label>
        <label class="field">Số chữ số thập phân *<select name="decimalPlaces" id="cf-dec">${[0, 1, 2, 3, 4].map((d) => `<option value="${d}" ${(row?.decimalPlaces ?? preset.decimalPlaces) === d ? "selected" : ""}>${d}</option>`).join("")}</select></label>
        <label class="field">Thứ tự hiển thị<input name="displayOrder" type="number" min="1" value="${escapeHtml(row?.displayOrder ?? (state.currencies.length + 1))}"></label>
        <div class="field full"><div class="switch-grid">
          <label class="switch-card${isLockedDefault ? " is-disabled" : ""}"><input type="checkbox" name="isDefault" ${row?.isDefault ? "checked" : ""} ${isLockedDefault ? "disabled" : ""}><div><strong>Đặt làm tiền tệ mặc định</strong>${isLockedDefault ? "<small>Hãy chọn tiền tệ khác làm mặc định nếu muốn thay đổi.</small>" : ""}</div></label>
          <label class="switch-card${isLockedDefault ? " is-disabled" : ""}"><input type="checkbox" name="isActive" ${row?.isActive !== false ? "checked" : ""} ${isLockedDefault ? "disabled" : ""}><div><strong>Cho phép sử dụng</strong></div></label>
        </div></div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu tiền tệ</button></div></form>`);
      $("#cf-code")?.addEventListener("change", (ev) => {
        const picked = presets.find((p) => p.code === ev.target.value);
        if (picked) {
          $("#cf-name").value = picked.name;
          $("#cf-sym").value = picked.symbol;
          $("#cf-dec").value = String(picked.decimalPlaces);
        }
      });
      $("#curr-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        const isDefaultChecked = isLockedDefault ? true : f.isDefault.checked;
        const body = {
          code: row?.code || f.code.value,
          name: f.name.value,
          symbol: f.symbol.value || null,
          decimalPlaces: Number(f.decimalPlaces.value),
          isDefault: isDefaultChecked,
          isActive: isDefaultChecked || f.isActive.checked,
          displayOrder: Number(f.displayOrder.value || 1)
        };
        try {
          await api(isEdit ? `/api/dms/currencies/${encodeURIComponent(row.id)}` : "/api/dms/currencies", { method: isEdit ? "PUT" : "POST", body });
          closeModal();
          if (!(await reloadWorkspaceContext())) return;
          toast("Đã lưu cấu hình tiền tệ.", "success");
          renderCompanySettings(content);
        } catch (err) { $("#modal-error").textContent = err.message; }
      });
    };

    $("#btn-add-currency").addEventListener("click", () => openCurrencyModal(null));
    $("#currencies-table-region").addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const curRow = state.currencies.find((c) => String(c.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "edit-cur" && curRow) return openCurrencyModal(curRow);
      if (btnEl.dataset.rowAction === "del-cur") {
        if (!confirm(t("Xóa tiền tệ này?"))) return;
        try {
          await api(`/api/dms/currencies/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" });
          if (!(await reloadWorkspaceContext())) return;
          toast("Đã xóa tiền tệ.", "success");
          renderCompanySettings(content);
        } catch (e) { toast(e.message, "error"); }
      }
    });

    $("#settings-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = ev.currentTarget;
      const body = {
        timeZoneId: f.timeZoneId.value,
        gpsRadiusMeters: Number(f.gpsRadiusMeters.value),
        gtGpsRadiusMeters: f.gtGpsRadiusMeters?.value !== "" ? Number(f.gtGpsRadiusMeters.value) : null,
        mtGpsRadiusMeters: f.mtGpsRadiusMeters?.value !== "" ? Number(f.mtGpsRadiusMeters.value) : null,
        minTimeVisitMinutes: Number(f.minTimeVisitMinutes.value),
        allowOfflineCheckIn: f.allowOfflineCheckIn.checked,
        maxBusinessTripDaysPerMonth: Number(f.maxBusinessTripDaysPerMonth.value),
        workPlanLockDayOfMonth: Number(f.workPlanLockDayOfMonth.value),
        requireOutletPhoneOtp: f.requireOutletPhoneOtp.checked,
        allowMultipleOrdersPerOutletPerDay: f.allowMultipleOrdersPerOutletPerDay.checked,
        editableOutletFieldsJson: f.editableOutletFieldsJson.value || "[]",
        enableMobileOrderCreation: f.enableMobileOrderCreation.checked,
        enableLotDateFefo: f.enableLotDateFefo.checked,
        enableMinMaxStockAlert: f.enableMinMaxStockAlert.checked,
        shareCatalogInGroup: f.shareCatalogInGroup.checked,
        requireLatestAppVersion: f.requireLatestAppVersion.checked,
        minAppVersion: f.minAppVersion.value || null,
        sellOutAutoCancelHours: Number(f.sellOutAutoCancelHours?.value ?? 48),
        sellOutPartialDeliveryMaxHours: Number(f.sellOutPartialDeliveryMaxHours?.value ?? 48),
        promoEvaluationDateMode: f.promoEvaluationDateMode?.value || "CreatedAt",
        sellOutDraftPromoHoldHours: Number(f.sellOutDraftPromoHoldHours?.value ?? 24),
        autoAssignOutletSalesRepByWard: Boolean(f.autoAssignOutletSalesRepByWard?.checked),
        salesPeriodCutoffDay: Number(f.salesPeriodCutoffDay?.value ?? 0),
        salesPeriodCutoffHour: Number(f.salesPeriodCutoffHour?.value ?? 24),
        layoutPreset: "bento",
        themePreset: f.themePreset?.value || "indigo",
        themeMode: f.themeMode?.value || "light",
        brandAccentColor: f.brandAccentColor?.value || "",
        logoUrl: f.logoUrl?.value || "",
        defaultCurrencyCode: f.defaultCurrencyCode?.value || getDefaultCurrencyCode(),
        // Không tải được danh sách ngành thì không gửi field này, BE giữ nguyên ngành hiện tại.
        ...(f.industryProfileCode && !f.industryProfileCode.disabled ? { industryProfileCode: f.industryProfileCode.value } : {})
      };
      try {
        state.companySettings = await api("/api/dms/company-settings", { method: "PUT", body });
        invalidateMasterDataSchema();
        if (!(await reloadWorkspaceContext())) return;
        document.dispatchEvent(new CustomEvent("yourdms:modules-changed"));
        applyCompanyThemeFromSettings(state.companySettings, state.companyId);
        toast("Đã lưu cấu hình & theme công ty.", "success");
        renderCompanySettings(content);
      } catch (e) { $("#settings-error").textContent = e.message; }
    });

    const modSummary = $("#company-modules-summary");
    if (modSummary) {
      const enabledCount = Array.isArray(state.enabledModules) ? state.enabledModules.length : 0;
      const catalogMap = new Map((state.moduleCatalog || []).map((m) => [String(m.key).toLowerCase(), m.name]));
      const enabledTags = (state.enabledModules || []).map((k) => `<span class="badge">${escapeHtml(catalogMap.get(String(k).toLowerCase()) || k)}</span>`).join(" ");
      modSummary.innerHTML = `<div style="margin-bottom:8px">Đang kích hoạt <strong>${enabledCount}</strong> phân hệ:</div><div style="display:flex;flex-wrap:wrap;gap:6px">${enabledTags || "<em>Mặc định hệ thống</em>"}</div>`;
    }
    $("#btn-manage-own-modules")?.addEventListener("click", () => {
      openCompanyModulesModal(state.companyId, activeCompany?.name || "Công ty hiện tại", async () => {
        if (!(await reloadWorkspaceContext())) return;
        document.dispatchEvent(new CustomEvent("yourdms:modules-changed"));
        renderCompanySettings(content);
      }, true);
    });

    const wfRegion = $("#sellout-wf-region");
    let loadedSteps = [];
    const scopeOptions = [
      ["OwnOutletsOrSubordinates", "SR: cửa hàng mình / SS+: tuyến dưới"],
      ["CreatorOnly", "Chỉ người tạo đơn"],
      ["DistributorScope", "Theo phạm vi NPP"]
    ];
    const permResOptions = [
      "orders.sellout.create_own",
      "orders.sellout.create_subordinate",
      "orders.sellout.submit",
      "orders.sellout.approve",
      "orders.sellout.return",
      "orders.sellout.cancel",
      "orders.sellout.warehouse_issue",
      "orders.sellout.delivery_start",
      "orders.sellout.delivery_confirm",
      "orders"
    ];
    const wfStatusLabels = {
      Draft: "Nháp",
      Returned: "Trả lại đơn",
      ApplyingPromo: "Đang tính CTKM",
      PromoApplied: "Đã áp dụng CTKM",
      PendingApproval: "Chờ duyệt",
      Approved: "Đã duyệt",
      WarehouseIssued: "Đã xuất kho",
      Delivering: "Đang giao hàng",
      PartiallyDelivered: "Đã giao một phần",
      Completed: "Hoàn thành",
      Cancelled: "Đã hủy"
    };
    const permResLabelMap = new Map(PERMISSION_RESOURCES.map((x) => [x.key, x.label]));
    const permActLabels = { create: "Tạo mới", update: "Chỉnh sửa", approve: "Phê duyệt", delete: "Xóa", view: "Xem" };
    const permActOptions = ["create", "update", "approve", "delete", "view"];

    const renderWorkflowStepsTable = (steps) => {
      if (!wfRegion) return;
      if (!steps.length) {
        wfRegion.innerHTML = `<div class="empty-state">Chưa có cấu hình bước sell-out.</div>`;
        return;
      }
      wfRegion.innerHTML = `<table class="perm-table">
        <thead>
          <tr>
            <th>STT</th><th>Bước quy trình</th><th>Trạng thái nguồn → đích</th>
            <th>Nhóm quyền</th><th>Thao tác</th><th>Phạm vi</th>
            <th>Chặn tự duyệt</th><th>Cho trả đơn</th><th>Cho hủy đơn</th><th>Kích hoạt</th>
          </tr>
        </thead>
        <tbody>${steps.map((st) => `<tr data-step-code="${escapeHtml(st.stepCode)}" data-from-status="${escapeHtml(st.fromStatusCode || "")}" data-to-status="${escapeHtml(st.toStatusCode || "")}">
          <td>${st.sequenceOrder}</td>
          <td><input class="wf-name" value="${escapeHtml(st.stepName || "")}" style="min-width:190px"></td>
          <td>${escapeHtml(t(wfStatusLabels[st.fromStatusCode] || st.fromStatusCode || "Mới"))} → <strong>${escapeHtml(t(wfStatusLabels[st.toStatusCode] || st.toStatusCode))}</strong></td>
          <td><select class="wf-res">${permResOptions.map((r) => `<option value="${r}" ${st.permissionResource === r ? "selected" : ""}>${escapeHtml(t(permResLabelMap.get(r) || r))}</option>`).join("")}</select></td>
          <td><select class="wf-act">${permActOptions.map((a) => `<option value="${a}" ${st.permissionAction === a ? "selected" : ""}>${escapeHtml(t(permActLabels[a] || a))}</option>`).join("")}</select></td>
          <td><select class="wf-scope">${scopeOptions.map(([v, lbl]) => `<option value="${v}" ${st.scopeMode === v ? "selected" : ""}>${escapeHtml(lbl)}</option>`).join("")}</select></td>
          <td><input type="checkbox" class="wf-noself" ${st.disallowSelfApprove ? "checked" : ""}></td>
          <td><input type="checkbox" class="wf-ret" ${st.allowReturn ? "checked" : ""}></td>
          <td><input type="checkbox" class="wf-can" ${st.allowCancel ? "checked" : ""}></td>
          <td><input type="checkbox" class="wf-en" ${st.isEnabled !== false ? "checked" : ""}></td>
        </tr>`).join("")}</tbody>
      </table>`;
    };

    try {
      loadedSteps = normalizeArray(await api("/api/dms/order-workflow-steps").catch(() => []));
      if (!isViewActive(content)) return;
      renderWorkflowStepsTable(loadedSteps);
    } catch (wfErr) {
      if (wfRegion) wfRegion.innerHTML = `<div class="error-state">${escapeHtml(wfErr.message)}</div>`;
    }

    $("#btn-save-sellout-wf")?.addEventListener("click", async () => {
      const rows = $$("#sellout-wf-region tbody tr");
      if (!rows.length) {
        toast("Chưa có bước quy trình nào để lưu.", "warning");
        return;
      }
      const stepsPayload = rows.map((tr) => {
        const orig = loadedSteps.find((x) => x.stepCode === tr.dataset.stepCode) || {};
        return {
          stepCode: tr.dataset.stepCode,
          stepName: tr.querySelector(".wf-name")?.value?.trim() || orig.stepName || tr.dataset.stepCode,
          permissionResource: tr.querySelector(".wf-res")?.value || orig.permissionResource || "orders",
          permissionAction: tr.querySelector(".wf-act")?.value || orig.permissionAction || "update",
          scopeMode: tr.querySelector(".wf-scope")?.value || orig.scopeMode || "DistributorScope",
          disallowSelfApprove: Boolean(tr.querySelector(".wf-noself")?.checked),
          allowReturn: Boolean(tr.querySelector(".wf-ret")?.checked),
          returnPermissionResource: orig.returnPermissionResource || "orders.sellout.return",
          allowCancel: Boolean(tr.querySelector(".wf-can")?.checked),
          cancelPermissionResource: orig.cancelPermissionResource || "orders.sellout.cancel",
          isEnabled: Boolean(tr.querySelector(".wf-en")?.checked)
        };
      });
      try {
        loadedSteps = normalizeArray(await api("/api/dms/order-workflow-steps", { method: "PUT", body: { steps: stepsPayload } }));
        renderWorkflowStepsTable(loadedSteps);
        toast("Đã lưu cấu hình quy trình & quyền từng bước Sell-out.", "success");
      } catch (err) { toast(err.message, "error"); }
    });
  } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
}

// 7. DYNAMIC ROLES & PERMISSION MATRIX
const CUSTOM_FIELD_ENTITY_OPTIONS = [
  { value: "product", label: "Sản phẩm" },
  { value: "outlet", label: "Điểm bán" },
  { value: "warehouse", label: "Kho" }
];

const CUSTOM_FIELD_TYPE_OPTIONS = [
  { value: "text", label: "Văn bản" },
  { value: "number", label: "Số" },
  { value: "date", label: "Ngày" },
  { value: "boolean", label: "Có / không" },
  { value: "select", label: "Chọn một" },
  { value: "multiselect", label: "Chọn nhiều" }
];

/**
 * Phase 2: quản trị trường tùy chỉnh và hiện/ẩn trường chuẩn theo entity.
 * Ngành nghề chọn ở tab Cấu hình chung; BE là nơi kiểm tra kiểu, lựa chọn và bắt buộc.
 */
async function renderCustomFieldsAdmin(content, region) {
  const canManage = isAdminUser() || hasPermission("settings", "update");
  const entityLabels = Object.fromEntries(CUSTOM_FIELD_ENTITY_OPTIONS.map((x) => [x.value, x.label]));
  const typeLabels = Object.fromEntries(CUSTOM_FIELD_TYPE_OPTIONS.map((x) => [x.value, x.label]));
  if (!CUSTOM_FIELD_ENTITY_OPTIONS.some((x) => x.value === state.filters?.cfEntity)) state.filters = { ...state.filters, cfEntity: "product" };
  region.innerHTML = `<div class="panel" id="cf-visibility-panel">${loadingPanel()}</div><div id="cf-table-region" style="margin-top:18px">${loadingPanel()}</div>`;
  const visibilityPanel = $("#cf-visibility-panel");
  const tableRegion = $("#cf-table-region");

  async function loadCustomFields() {
    const loadTicket = beginViewLoad(content, "loadCustomFields");
    try {
      const entity = state.filters.cfEntity;
      const params = new URLSearchParams({ entity, page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (state.search) params.set("search", state.search);
      const [res, schema] = await Promise.all([
        api(withDeletedQuery(`/api/dms/custom-fields?${params}`), { signal: loadTicket.signal }),
        loadMasterDataSchema(entity, { signal: loadTicket.signal })
      ]);
      if (!loadTicket.isCurrent()) return;
      state.pageData = normalizeArray(res);
      state.total = Number(res?.total ?? state.pageData.length);
      const hideable = normalizeArray(schema.standardFields).filter((f) => f.hideable);
      visibilityPanel.innerHTML = `<div class="panel-header"><div><h2>${escapeHtml(t("Trường chuẩn hiển thị"))} · ${escapeHtml(t(entityLabels[entity]))}</h2><div class="panel-subtitle">${escapeHtml(t("Ngành hiện tại"))}: <strong>${escapeHtml(schema.industryProfile?.name || schema.industryProfile?.code || "—")}</strong>. ${escapeHtml(t("Bỏ chọn để ẩn trường không dùng cho ngành của công ty. Ẩn trên giao diện không thay đổi dữ liệu đã lưu."))}</div></div>
        ${canManage ? `<button class="button button-small" id="btn-save-visibility" type="button">${escapeHtml(t("Lưu hiện/ẩn trường"))}</button>` : ""}</div>
        <div class="switch-grid">${hideable.map((f) => `<label class="switch-card"><input type="checkbox" name="cf-visible" value="${escapeHtml(f.key)}" ${f.visible !== false ? "checked" : ""} ${canManage ? "" : "disabled"}><div><strong>${escapeHtml(t(f.label || f.key))}</strong></div></label>`).join("") || `<div class="empty-state">${escapeHtml(t("Entity này không có trường chuẩn ẩn được."))}</div>`}</div>`;
      $("#btn-save-visibility")?.addEventListener("click", async () => {
        const fields = Object.fromEntries([...visibilityPanel.querySelectorAll('input[name="cf-visible"]')].map((x) => [x.value, x.checked]));
        try {
          await api("/api/dms/master-data/field-visibility", { method: "PUT", body: { entity, fields } });
          invalidateMasterDataSchema();
          toast("Đã lưu hiện/ẩn trường chuẩn.", "success");
          loadCustomFields();
        } catch (e) { toast(e.message, "error"); }
      });

      renderDataTable(tableRegion, {
        rows: state.pageData, search: state.search, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.total,
        onPageChange: (p) => { state.pageNumber = p; loadCustomFields(); },
        onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; loadCustomFields(); },
        onServerSearch: (v) => { state.search = v; state.pageNumber = 1; loadCustomFields(); },
        toolbarHtml: `<select id="cf-entity" class="filter-control">${CUSTOM_FIELD_ENTITY_OPTIONS.map((o) => `<option value="${o.value}" ${entity === o.value ? "selected" : ""}>${escapeHtml(t(o.label))}</option>`).join("")}</select>${canManage ? `<button class="button button-primary" id="btn-create-cf" type="button">＋ ${escapeHtml(t("Thêm trường tùy chỉnh"))}</button>` : ""}`,
        columns: [
          ["key", "Mã trường"], ["label", "Nhãn"],
          ["dataType", "Kiểu dữ liệu", (r) => escapeHtml(t(typeLabels[r.dataType] || r.dataType || "—"))],
          ["options", "Lựa chọn", (r) => escapeHtml(normalizeArray(r.options).join(", ") || "—")],
          ["isRequired", "Bắt buộc"], ["showInList", "Hiện trên bảng"], ["isActive", "Đang dùng"],
          ["source", "Nguồn", (r) => escapeHtml(t(r.source === "profile" ? "Theo ngành" : "Công ty thêm"))]
        ],
        actions: () => canManage ? [{ id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }] : [],
        bulkDeleteUrl: canManage ? "/api/dms/custom-fields" : "",
        ...trashFilterOptions("custom-fields", loadCustomFields, "settings")
      });
      $("#cf-entity")?.addEventListener("change", (e) => { state.filters = { ...state.filters, cfEntity: e.target.value }; state.pageNumber = 1; loadCustomFields(); });
      $("#btn-create-cf")?.addEventListener("click", () => openCustomFieldForm());
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      // Fail-closed: không có schema thì không hiển thị cấu hình trường.
      visibilityPanel.innerHTML = "";
      tableRegion.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`;
    }
  }

  function openCustomFieldForm(row = null) {
    const isEdit = Boolean(row);
    const entity = row?.entity || state.filters.cfEntity;
    const dataType = row?.dataType || "text";
    const errorSlot = (key) => `<small class="field-error-text" data-field-error="${key}" hidden></small>`;
    showModal(isEdit ? "Cập nhật trường tùy chỉnh" : "Thêm trường tùy chỉnh", "Mã trường và kiểu dữ liệu không đổi được sau khi tạo.", `<form id="cf-form"><div class="form-grid">
      <label class="field">Áp dụng cho<select name="entity" ${isEdit ? "disabled" : ""}>${staticOptionsHtml(CUSTOM_FIELD_ENTITY_OPTIONS, entity)}</select>${errorSlot("entity")}</label>
      <label class="field">Mã trường *<input name="key" value="${escapeHtml(row?.key || "")}" ${isEdit ? "readonly" : "required"} placeholder="vd: license_no" pattern="[a-z][a-z0-9_]{1,59}">${errorSlot("key")}</label>
      <label class="field">Nhãn hiển thị *<input name="label" value="${escapeHtml(row?.label || "")}" required maxlength="120">${errorSlot("label")}</label>
      <label class="field">Kiểu dữ liệu<select name="dataType" id="cf-type" ${isEdit ? "disabled" : ""}>${staticOptionsHtml(CUSTOM_FIELD_TYPE_OPTIONS, dataType)}</select>${errorSlot("dataType")}</label>
      <label class="field full" id="cf-options-wrap">Danh sách lựa chọn (mỗi dòng một giá trị)<textarea name="options" rows="4">${escapeHtml(normalizeArray(row?.options).join("\n"))}</textarea>${errorSlot("options")}</label>
      <label class="field">Thứ tự hiển thị<input name="displayOrder" type="number" min="1" value="${escapeHtml(row?.displayOrder ?? 1)}"></label>
      <div class="field full"><div class="switch-grid">
        <label class="switch-card"><input type="checkbox" name="isRequired" ${row?.isRequired ? "checked" : ""}><div><strong>Bắt buộc nhập</strong><small>Chỉ áp dụng trên Web; ứng dụng di động cũ không bị chặn</small></div></label>
        <label class="switch-card"><input type="checkbox" name="showInList" ${row?.showInList ? "checked" : ""}><div><strong>Hiện trên bảng danh sách</strong></div></label>
        <label class="switch-card"><input type="checkbox" name="isActive" ${row?.isActive !== false ? "checked" : ""}><div><strong>Đang dùng</strong><small>Tắt để ẩn khỏi form mà vẫn giữ dữ liệu đã nhập</small></div></label>
      </div></div>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);
    const syncOptions = () => {
      const type = $("#cf-type")?.value || dataType;
      const wrap = $("#cf-options-wrap");
      if (wrap) wrap.hidden = !["select", "multiselect"].includes(type);
    };
    $("#cf-type")?.addEventListener("change", syncOptions);
    syncOptions();
    $("#cf-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = ev.currentTarget;
      clearFieldErrors(f);
      $("#modal-error").textContent = "";
      const body = {
        entity: isEdit ? row.entity : f.entity.value,
        key: isEdit ? row.key : f.key.value.trim(),
        label: f.label.value.trim(),
        dataType: isEdit ? row.dataType : f.dataType.value,
        options: String(f.options.value || "").split("\n").map((x) => x.trim()).filter(Boolean),
        isRequired: f.isRequired.checked,
        showInList: f.showInList.checked,
        isActive: f.isActive.checked,
        displayOrder: Number(f.displayOrder.value || 1),
        filterable: Boolean(row?.filterable)
      };
      try {
        await api(isEdit ? `/api/dms/custom-fields/${encodeURIComponent(row.id)}` : "/api/dms/custom-fields", { method: isEdit ? "PUT" : "POST", body });
        invalidateMasterDataSchema();
        closeModal();
        toast(isEdit ? "Đã cập nhật trường tùy chỉnh." : "Đã thêm trường tùy chỉnh.", "success");
        loadCustomFields();
      } catch (e) {
        $("#modal-error").textContent = applyApiFieldErrors(f, e) ? t("Vui lòng kiểm tra các trường được đánh dấu.") : e.message;
      }
    });
  }

  tableRegion.addEventListener("click", async (ev) => {
    const btnEl = ev.target.closest("[data-row-action]");
    if (!btnEl) return;
    const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
    if (btnEl.dataset.rowAction === "edit" && row) return openCustomFieldForm(row);
    if (btnEl.dataset.rowAction === "delete") {
      if (!confirm(t("Xóa trường tùy chỉnh này? Dữ liệu đã nhập được giữ lại và khôi phục được từ thùng rác."))) return;
      try {
        await api(`/api/dms/custom-fields/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" });
        invalidateMasterDataSchema();
        toast("Đã xóa trường tùy chỉnh.", "success");
        loadCustomFields();
      } catch (e) { toast(e.message, "error"); }
    }
  });
  await loadCustomFields();
}

function renderPermissionMatrixTable(permMap, idPrefix = "perm-matrix", { defaultSeeFromView = true } = {}) {
  const resources = getVisiblePermissionResources(state.enabledModules);
  const actions = ["canSee", "canView", "canCreate", "canUpdate", "canDelete", "canRestore", "canApprove", "canExport"];
  return `<div class="table-wrap" style="margin-top:14px;max-height:340px;overflow:auto"><table class="perm-table" id="${escapeHtml(idPrefix)}">
    <thead><tr><th>Chức năng / phân hệ</th><th>Thấy menu</th><th>Xem</th><th>Tạo</th><th>Sửa</th><th>Xóa</th><th>Khôi phục</th><th>Duyệt</th><th>Xuất</th></tr>
    <tr><th><small style="color:var(--muted);font-weight:500">Chọn tất cả theo cột</small></th>
      ${actions.map((act) => `<th><input type="checkbox" data-col-toggle="${act}" title="Chọn hoặc bỏ chọn tất cả cột này"></th>`).join("")}
    </tr></thead>
    <tbody>
      ${resources.map((res) => {
        const p = permMap.get(res.key) || {};
        const checked = {
          canSee: defaultSeeFromView ? Boolean(p.canSee ?? p.canView) : Boolean(p.canSee),
          canView: Boolean(p.canView),
          canCreate: Boolean(p.canCreate),
          canUpdate: Boolean(p.canUpdate),
          canDelete: Boolean(p.canDelete),
          canRestore: Boolean(p.canRestore),
          canApprove: Boolean(p.canApprove),
          canExport: Boolean(p.canExport)
        };
        return `<tr data-res="${res.key}"><td><strong>${escapeHtml(res.label)}</strong></td>
          <td><input type="checkbox" data-act="canSee" ${checked.canSee ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canView" ${checked.canView ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canCreate" ${checked.canCreate ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canUpdate" ${checked.canUpdate ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canDelete" ${checked.canDelete ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canRestore" ${checked.canRestore ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canApprove" ${checked.canApprove ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canExport" ${checked.canExport ? "checked" : ""}></td>
        </tr>`;
      }).join("")}
    </tbody></table></div>`;
}

function bindPermissionMatrixHelpers(container) {
  if (!container) return;
  container.querySelectorAll("[data-col-toggle]").forEach((hdrCb) => {
    hdrCb.addEventListener("change", () => {
      const act = hdrCb.dataset.colToggle;
      container.querySelectorAll(`tbody input[data-act="${act}"]`).forEach((cb) => {
        cb.checked = hdrCb.checked;
      });
    });
  });
}

function collectPermissionMatrixRows(container, { includeEmpty = false } = {}) {
  const actions = ["canSee", "canView", "canCreate", "canUpdate", "canDelete", "canRestore", "canApprove", "canExport"];
  const rows = Array.from(container?.querySelectorAll("tbody tr[data-res]") || []).map((tr) => {
    const obj = { resource: tr.dataset.res };
    for (const k of actions) {
      obj[k] = Boolean(tr.querySelector(`[data-act='${k}']`)?.checked);
    }
    return obj;
  });
  return includeEmpty ? rows : rows.filter((p) => actions.some((k) => p[k]));
}

async function renderDynamicRoles(content) {
  setBreadcrumbs("Vai trò & phân quyền");
  content.innerHTML = `${pageHeading("Vai trò & phân quyền động", "Tạo vai trò theo kênh (GT/MT/dùng chung), cây cha–con và chọn quyền thấy menu / xem / tạo / sửa / xóa / khôi phục / duyệt / xuất.", `${hasPermission("roles", "update") ? `<button class="button" id="btn-assign-role" type="button">Gán vai trò cho người dùng</button>` : ""}${hasPermission("roles", "create") ? `<button class="button button-primary" id="btn-create-role" type="button">＋ Tạo vai trò</button>` : ""}`)}<div id="role-region">${loadingPanel()}</div>`;
  const region = $("#role-region");

  const drawRoles = () => renderDataTable(region, {
    rows: state.pageData, search: state.search, onSearch: (v, cb) => { state.search = v; drawRoles(); cb(); },
    columns: [["code", "Mã vai trò"], ["name", "Tên vai trò"], ["channel", "Kênh"], ["hierarchyLevel", "Cấp"], ["permissions", "Số quyền chức năng", (r) => `${(r.permissions || []).length} phân hệ`]],
    actions: [{ id: "edit", label: "Sửa & phân quyền" }, { id: "delete", label: "Xóa", danger: true }],
    bulkDeleteUrl: "/api/dms/roles",
    ...trashFilterOptions("roles", load)
  });
  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const rows = normalizeArray(await api(withDeletedQuery("/api/dms/roles"), { signal: loadTicket.signal }));
      if (!loadTicket.isCurrent()) return;
      state.pageData = rows;
      drawRoles();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  function openRoleForm(row = null) {
    const isEdit = Boolean(row);
    const permMap = new Map((row?.permissions || []).map((p) => [p.resource, p]));
    showModal(isEdit ? `Sửa vai trò: ${row.name}` : "Tạo vai trò động", "Chọn quyền hiển thị menu và thao tác (bao gồm xem thùng rác & khôi phục dữ liệu đã xóa) theo từng chức năng.", `<form id="role-form"><div class="form-grid">
      <label class="field">Mã vai trò *<input name="code" value="${escapeHtml(row?.code || "")}" required></label>
      <label class="field">Tên vai trò *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Kênh áp dụng *<select name="channel"><option value="GT" ${row?.channel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row?.channel === "MT" ? "selected" : ""}>MT</option><option value="Shared" ${(!row || row.channel === "Shared") ? "selected" : ""}>Dùng chung (GT &amp; MT)</option></select></label>
      <label class="field">Vai trò cấp cha<select name="parentRoleId">${selectOptionsHtml(state.pageData.filter((r) => r.id !== row?.id), row?.parentRoleId, "Không có (cấp cao nhất)")}</select></label>
    </div>
    ${renderPermissionMatrixTable(permMap, "role-perm-matrix", { defaultSeeFromView: true })}
    <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu vai trò</button></div></form>`, true);

    bindPermissionMatrixHelpers($("#role-perm-matrix"));
    $("#role-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const permissions = collectPermissionMatrixRows($("#role-perm-matrix"), { includeEmpty: false });
      const body = { code: fd.get("code"), name: fd.get("name"), channel: fd.get("channel"), parentRoleId: fd.get("parentRoleId") || null, permissions };
      try {
        await api(isEdit ? `/api/dms/roles/${encodeURIComponent(row.id)}` : "/api/dms/roles", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu vai trò.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-role")?.addEventListener("click", () => openRoleForm());
  $("#btn-assign-role")?.addEventListener("click", () => {
    showModal("Gán vai trò động cho người dùng", "Nhập mã tài khoản người dùng và chọn vai trò trong công ty.", `<form id="ar-form"><div class="form-grid">
      <label class="field full">Mã tài khoản người dùng *<input name="userId" required placeholder="Nhập mã tài khoản người dùng"></label>
      <label class="field full">Vai trò *<select name="roleId" required>${selectOptionsHtml(state.pageData, "", "Chọn vai trò", "id", (r) => `${r.name} (${r.code} · ${r.channel})`)}</select></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gán vai trò</button></div></form>`);
    $("#ar-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try { await api("/api/dms/roles/assign", { method: "POST", body: { userId: fd.get("userId"), roleId: fd.get("roleId") } }); closeModal(); toast("Đã gán vai trò.", "success"); }
      catch (e) { $("#modal-error").textContent = e.message; }
    });
  });

  region.addEventListener("click", async (ev) => {
    const btnEl = ev.target.closest("[data-row-action]");
    if (!btnEl) return;
    const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
    if (btnEl.dataset.rowAction === "edit" && row) return openRoleForm(row);
    if (btnEl.dataset.rowAction === "delete") {
      if (!confirm(t("Xóa vai trò này?"))) return;
      try { await api(`/api/dms/roles/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa vai trò.", "success"); load(); }
      catch (e) { toast(e.message, "error"); }
    }
  });
  await load();
}

/**
 * Phase 2 (phương án A): danh mục ngành cấp nền tảng lưu ở BE. Chỉ quản trị nền tảng thêm, sửa, ngừng dùng,
 * xóa và khôi phục ngành. Form chạy trong trang (không dùng modal) vì có danh sách trường mẫu dài.
 */
async function renderIndustryProfilesAdmin(content, region) {
  if (!state.user?.isPlatformAdmin) {
    region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(t("Chỉ quản trị nền tảng được quản lý danh mục ngành."))}</div></div>`;
    return;
  }
  const entityLabels = Object.fromEntries(CUSTOM_FIELD_ENTITY_OPTIONS.map((x) => [x.value, x.label]));
  let meta = null;

  async function loadIndustryProfilesAdmin() {
    const loadTicket = beginViewLoad(content, "loadIndustryProfilesAdmin");
    try {
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (state.search) params.set("search", state.search);
      const [res, metaRes] = await Promise.all([
        api(withDeletedQuery(`/api/platform/industry-profiles?${params}`), { signal: loadTicket.signal }),
        meta ? Promise.resolve(meta) : api("/api/platform/industry-profiles/meta", { signal: loadTicket.signal })
      ]);
      if (!loadTicket.isCurrent()) return;
      meta = metaRes;
      state.pageData = normalizeArray(res);
      state.total = Number(res?.total ?? state.pageData.length);
      renderDataTable(region, {
        rows: state.pageData, search: state.search, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.total,
        onPageChange: (p) => { state.pageNumber = p; loadIndustryProfilesAdmin(); },
        onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; loadIndustryProfilesAdmin(); },
        onServerSearch: (v) => { state.search = v; state.pageNumber = 1; loadIndustryProfilesAdmin(); },
        toolbarHtml: `<button class="button button-primary" id="btn-create-industry" type="button">＋ ${escapeHtml(t("Thêm ngành"))}</button>`,
        columns: [
          ["code", "Mã ngành"], ["name", "Tên ngành"],
          ["isSystem", "Nguồn", (r) => escapeHtml(t(r.isSystem ? "Dựng sẵn" : "Tự tạo"))],
          ["capabilities", "Bắt buộc lô / hạn dùng", (r) => escapeHtml(t(normalizeArray(r.capabilities).includes("product.requireLotExpiry") ? "Có" : "Không"))],
          ["hiddenStandardFields", "Trường chuẩn ẩn", (r) => escapeHtml(Object.values(r.hiddenStandardFields || {}).flat().length || "—")],
          ["defaultFields", "Trường mẫu", (r) => escapeHtml(normalizeArray(r.defaultFields).length || "—")],
          ["companyCount", "Số công ty dùng"], ["isActive", "Đang dùng"], ["displayOrder", "Thứ tự"]
        ],
        actions: () => [{ id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
        ...trashFilterOptions("industry-profiles", loadIndustryProfilesAdmin)
      });
      $("#btn-create-industry")?.addEventListener("click", () => openIndustryProfileForm());
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`;
    }
  }

  const errorSlot = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;

  function fieldRowHtml(field = {}) {
    const dataType = field.dataType || "text";
    return `<div class="panel industry-field-row" style="margin-top:10px"><div class="form-grid">
      <label class="field">Áp dụng cho<select data-k="entity">${staticOptionsHtml(CUSTOM_FIELD_ENTITY_OPTIONS, field.entity || "product")}</select><span data-slot="entity"></span></label>
      <label class="field">Mã trường *<input data-k="key" value="${escapeHtml(field.key || "")}" placeholder="vd: license_no"><span data-slot="key"></span></label>
      <label class="field">Nhãn hiển thị *<input data-k="label" value="${escapeHtml(field.label || "")}" maxlength="120"><span data-slot="label"></span></label>
      <label class="field">Kiểu dữ liệu<select data-k="dataType">${staticOptionsHtml(CUSTOM_FIELD_TYPE_OPTIONS, dataType)}</select><span data-slot="dataType"></span></label>
      <label class="field full" data-options-wrap ${["select", "multiselect"].includes(dataType) ? "" : "hidden"}>Lựa chọn (ngăn cách bằng dấu ;)<input data-k="options" value="${escapeHtml(normalizeArray(field.options).join("; "))}"><span data-slot="options"></span></label>
      <label class="field">Thứ tự<input data-k="displayOrder" type="number" min="1" value="${escapeHtml(field.displayOrder ?? 1)}"></label>
      <div class="field full"><div class="switch-grid">
        <label class="switch-card"><input type="checkbox" data-k="isRequired" ${field.isRequired ? "checked" : ""}><div><strong>Bắt buộc nhập</strong><small>Chỉ chặn trên Web</small></div></label>
        <label class="switch-card"><input type="checkbox" data-k="showInList" ${field.showInList ? "checked" : ""}><div><strong>Hiện trên bảng danh sách</strong></div></label>
      </div></div>
      <div class="field full"><button class="button button-small" type="button" data-remove-field>Bỏ trường này</button></div>
    </div></div>`;
  }

  // Gắn ô lỗi theo vị trí dòng để lỗi BE "defaultFields[i].key" hiện đúng tại field.
  function reindexFieldRows(container) {
    [...container.querySelectorAll(".industry-field-row")].forEach((rowEl, index) => {
      rowEl.querySelectorAll("[data-slot]").forEach((slot) => {
        slot.innerHTML = errorSlot(`defaultFields[${index}].${slot.dataset.slot}`);
      });
    });
  }

  function openIndustryProfileForm(row = null) {
    const isEdit = Boolean(row);
    const capabilities = normalizeArray(row?.capabilities);
    const hidden = row?.hiddenStandardFields || {};
    const standardFields = meta?.standardFields || {};
    const capabilityHtml = normalizeArray(meta?.capabilities).map((c) => `<label class="switch-card"><input type="checkbox" name="capability" value="${escapeHtml(c.code)}" ${capabilities.includes(c.code) ? "checked" : ""}><div><strong>${escapeHtml(t(c.label || c.code))}</strong></div></label>`).join("");
    const hiddenHtml = Object.entries(standardFields).map(([entity, fields]) => {
      const hideable = normalizeArray(fields).filter((f) => f.hideable);
      if (!hideable.length) return "";
      const current = normalizeArray(hidden[entity]);
      return `<div class="field full"><span class="field-label-text">${escapeHtml(t("Ẩn trường chuẩn"))} · ${escapeHtml(t(entityLabels[entity] || entity))}</span><div class="switch-grid">${hideable.map((f) => `<label class="switch-card"><input type="checkbox" name="hidden" data-entity="${escapeHtml(entity)}" value="${escapeHtml(f.key)}" ${current.includes(f.key) ? "checked" : ""}><div><strong>${escapeHtml(t(f.label || f.key))}</strong></div></label>`).join("")}</div>${errorSlot(`hiddenStandardFields.${entity}`)}</div>`;
    }).join("");

    region.innerHTML = `<form id="industry-form" class="panel">
      <div class="panel-header"><div><h2>${escapeHtml(t(isEdit ? "Cập nhật ngành" : "Thêm ngành"))}${isEdit ? `: ${escapeHtml(row.name)}` : ""}</h2><div class="panel-subtitle">${escapeHtml(t("Công ty chọn ngành ở Cấu hình công ty. Đổi ngành chỉ thêm trường mẫu còn thiếu, không xóa dữ liệu. Mã ngành không đổi được sau khi tạo."))}</div></div>
        <button class="button button-small" type="button" id="btn-industry-back">${escapeHtml(t("Quay lại danh sách"))}</button></div>
      <div class="form-grid">
        <label class="field">Mã ngành *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"} placeholder="vd: MEDICAL_DEVICES" maxlength="30">${errorSlot("code")}</label>
        <label class="field">Tên ngành *<input name="name" value="${escapeHtml(row?.name || "")}" required maxlength="120">${errorSlot("name")}</label>
        <label class="field full">Mô tả<input name="description" value="${escapeHtml(row?.description || "")}" maxlength="500">${errorSlot("description")}</label>
        <label class="field">Thứ tự hiển thị<input name="displayOrder" type="number" min="1" value="${escapeHtml(row?.displayOrder ?? 1)}"></label>
        <div class="field"><label class="switch-card"><input type="checkbox" name="isActive" ${row?.isActive !== false ? "checked" : ""}><div><strong>Đang dùng</strong><small>Tắt để không cho công ty chọn mới; công ty đang dùng vẫn giữ nguyên</small></div></label>${errorSlot("isActive")}</div>
        <div class="field full"><span class="field-label-text">${escapeHtml(t("Năng lực của ngành"))}</span><div class="switch-grid">${capabilityHtml}</div>${errorSlot("capabilities")}</div>
        ${hiddenHtml}
      </div>
      <div class="form-section-head" style="margin-top:18px"><strong>${escapeHtml(t("Trường mẫu tạo sẵn cho công ty"))}</strong></div>
      <div id="industry-fields">${normalizeArray(row?.defaultFields).map((f) => fieldRowHtml(f)).join("")}</div>
      ${errorSlot("defaultFields")}
      <div style="margin-top:10px"><button class="button" type="button" id="btn-add-industry-field">＋ ${escapeHtml(t("Thêm trường mẫu"))}</button></div>
      <div class="form-error" id="industry-form-error"></div>
      <div class="modal-actions"><button class="button" type="button" id="btn-industry-cancel">Hủy</button><button class="button button-primary" type="submit">${escapeHtml(t(isEdit ? "Lưu thay đổi" : "Tạo ngành"))}</button></div>
    </form>`;

    const form = $("#industry-form");
    const fieldsContainer = $("#industry-fields");
    reindexFieldRows(fieldsContainer);
    const backToList = () => loadIndustryProfilesAdmin();
    $("#btn-industry-back").addEventListener("click", backToList);
    $("#btn-industry-cancel").addEventListener("click", backToList);
    $("#btn-add-industry-field").addEventListener("click", () => {
      fieldsContainer.insertAdjacentHTML("beforeend", fieldRowHtml());
      reindexFieldRows(fieldsContainer);
    });
    fieldsContainer.addEventListener("click", (ev) => {
      const removeBtn = ev.target.closest("[data-remove-field]");
      if (!removeBtn) return;
      removeBtn.closest(".industry-field-row")?.remove();
      reindexFieldRows(fieldsContainer);
    });
    fieldsContainer.addEventListener("change", (ev) => {
      if (ev.target.dataset?.k !== "dataType") return;
      const wrap = ev.target.closest(".industry-field-row")?.querySelector("[data-options-wrap]");
      if (wrap) wrap.hidden = !["select", "multiselect"].includes(ev.target.value);
    });

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      clearFieldErrors(form);
      $("#industry-form-error").textContent = "";
      const hiddenStandardFields = {};
      form.querySelectorAll('input[name="hidden"]:checked').forEach((x) => {
        (hiddenStandardFields[x.dataset.entity] ||= []).push(x.value);
      });
      const defaultFields = [...fieldsContainer.querySelectorAll(".industry-field-row")].map((rowEl) => {
        const value = (k) => rowEl.querySelector(`[data-k="${k}"]`);
        const dataType = value("dataType").value;
        return {
          entity: value("entity").value,
          key: value("key").value.trim(),
          label: value("label").value.trim(),
          dataType,
          options: ["select", "multiselect"].includes(dataType) ? String(value("options").value || "").split(";").map((x) => x.trim()).filter(Boolean) : [],
          isRequired: value("isRequired").checked,
          showInList: value("showInList").checked,
          displayOrder: Number(value("displayOrder").value || 1)
        };
      });
      const body = {
        code: isEdit ? row.code : form.code.value.trim().toUpperCase(),
        name: form.name.value.trim(),
        description: form.description.value.trim() || null,
        capabilities: [...form.querySelectorAll('input[name="capability"]:checked')].map((x) => x.value),
        hiddenStandardFields,
        defaultFields,
        isActive: form.isActive.checked,
        displayOrder: Number(form.displayOrder.value || 1)
      };
      try {
        await api(isEdit ? `/api/platform/industry-profiles/${encodeURIComponent(row.id)}` : "/api/platform/industry-profiles", { method: isEdit ? "PUT" : "POST", body });
        if (!isViewActive(content)) return;
        invalidateIndustryProfiles();
        invalidateMasterDataSchema();
        toast(isEdit ? "Đã cập nhật ngành." : "Đã thêm ngành.", "success");
        loadIndustryProfilesAdmin();
      } catch (e) {
        if (!isViewActive(content)) return;
        // Giữ nguyên dữ liệu đã nhập, báo lỗi tại field.
        $("#industry-form-error").textContent = applyApiFieldErrors(form, e) ? t("Vui lòng kiểm tra các trường được đánh dấu.") : e.message;
      }
    });
  }

  region.addEventListener("click", async (ev) => {
    const btnEl = ev.target.closest("[data-row-action]");
    if (!btnEl) return;
    const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
    if (btnEl.dataset.rowAction === "edit" && row) return openIndustryProfileForm(row);
    if (btnEl.dataset.rowAction === "delete") {
      if (!confirm(t("Xóa ngành này? Ngành đang được công ty sử dụng thì không xóa được. Ngành đã xóa khôi phục được từ thùng rác."))) return;
      try {
        await api(`/api/platform/industry-profiles/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" });
        invalidateIndustryProfiles();
        toast("Đã xóa ngành.", "success");
        loadIndustryProfilesAdmin();
      } catch (e) { toast(e.message, "error"); }
    }
  });

  await loadIndustryProfilesAdmin();
}

// 8. COMPANY GROUPS & COMPANIES (Multi-Tenant & Tập đoàn)
async function renderCompaniesAndGroups(content) {
  setBreadcrumbs("Tập đoàn & công ty");
  const isPlat = Boolean(state.user?.isPlatformAdmin);
  // Danh mục ngành là dữ liệu cấp nền tảng: chỉ quản trị nền tảng thấy tab (fail-closed).
  if (!["companies", "groups", ...(isPlat ? ["industries"] : [])].includes(state.tab)) state.tab = "companies";
  const canCreateCompany = isPlat || Boolean(state.user?.userCompanyGroupId);
  const tabs = [
    { label: "Danh sách công ty", value: "companies" },
    { label: "Tập đoàn", value: "groups" },
    ...(isPlat ? [{ label: "Danh mục ngành", value: "industries" }] : [])
  ];
  const btn = state.tab === "industries" ? ""
    : state.tab === "companies"
    ? `${canCreateCompany ? `<button class="button button-primary" id="btn-create-comp" type="button">＋ Tạo công ty</button>` : ""}${isPlat ? `<button class="button" id="btn-user-comp" type="button">Cấp quyền đa công ty</button>` : ""}<button class="button" id="btn-comp-theme" type="button">Giao diện &amp; logo</button>`
    : `${isPlat ? `<button class="button button-primary" id="btn-create-grp" type="button">＋ Tạo tập đoàn</button>` : ""}`;
  content.innerHTML = `${pageHeading("Quản trị đa công ty & tập đoàn", "Mỗi công ty có ô biểu tượng/logo riêng và dữ liệu cách ly tuyệt đối; cấp tập đoàn có thể xem hợp nhất dữ liệu các công ty con.", btn)}${renderTabs(tabs, state.tab)}<div id="comp-region">${loadingPanel()}</div>`;
  const region = $("#comp-region");
  $("#btn-comp-theme")?.addEventListener("click", () => openThemeStudioModal());
  if (state.tab === "industries") return renderIndustryProfilesAdmin(content, region);

  if (state.tab === "companies") {
    state.filters.compViewMode = state.filters.compViewMode || "grid";
    const [rows, groups] = await Promise.all([
      api(withDeletedQuery("/api/platform/companies")).then(normalizeArray).catch(() => []),
      api("/api/platform/company-groups").then(normalizeArray).catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    state.pageData = rows;
    const groupMap = new Map(groups.map((g) => [String(g.id), g]));

    const drawCompanies = () => {
      renderDataTable(region, {
        rows: state.pageData,
        search: state.search,
        onSearch: (v, cb) => { state.search = v; drawCompanies(); cb(); },
        columns: [
          ["logoUrl", "Logo", (r) => renderCompanyLogoBox(r, "sm")],
          ["code", "Mã công ty"], ["name", "Tên công ty"],
          ["companyGroupId", "Tập đoàn", (r) => groupMap.get(String(r.companyGroupId))?.name || (r.companyGroupId ? "Thành viên" : "Công ty độc lập")],
          ["taxNumber", "Mã số thuế"], ["address", "Địa chỉ"], ["status", "Trạng thái"]
        ],
        actions: (r) => [
          { id: "switch", label: !isGroupContext() && String(r.id) === String(state.companyId) ? "Đang chọn" : "Chuyển sang" },
          { id: "modules-company", label: "Phân hệ chức năng" },
          { id: "edit-company", label: "Sửa & logo" },
          ...(isPlat ? [{ id: "delete", label: "Xóa", danger: true }] : [])
        ],
        bulkDeleteUrl: isPlat ? "/api/platform/companies" : null,
        ...trashFilterOptions("companies", async () => { if (!(await reloadWorkspaceContext())) return; renderCompaniesAndGroups(content); })
      });
    };
    drawCompanies();

    const openCompanyModal = async (row = null) => {
      const isEdit = Boolean(row);
      showModal(isEdit ? `Cập nhật công ty: ${row.name}` : "Tạo công ty mới", "Mỗi công ty có biểu tượng/logo riêng, cách ly dữ liệu độc lập và chỉ sử dụng được đúng các phân hệ được bật bên dưới.", loadingPanel(), true);
      const [catalogRes, companyModRes] = await Promise.all([
        api("/api/platform/modules/catalog").catch(() => null),
        isEdit ? api(`/api/platform/companies/${encodeURIComponent(row.id)}/modules`).catch(() => null) : Promise.resolve(null)
      ]);
      if (!isViewActive(content)) return;
      const modules = catalogRes?.modules || state.moduleCatalog || [];
      const presets = catalogRes?.presets || state.modulePresets || [];
      const defaultKeys = modules.filter((m) => m.isCore || m.defaultEnabled).map((m) => m.key);
      const initialEnabledKeys = isEdit
        ? (companyModRes?.enabledModules || [])
        : (presets.find((p) => p.key === "standard")?.modules || defaultKeys);

      showModal(isEdit ? `Cập nhật công ty: ${row.name}` : "Tạo công ty mới", "Mỗi công ty có biểu tượng/logo riêng, cách ly dữ liệu độc lập và chỉ sử dụng được đúng các phân hệ được bật bên dưới.", `<form id="comp-form"><div class="form-grid">
        <label class="field">Mã công ty *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "disabled" : "required"}></label>
        <label class="field">Tên công ty *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
        ${isPlat ? `<label class="field">Tập đoàn<select name="companyGroupId">${selectOptionsHtml(groups, row?.companyGroupId || "", "Công ty độc lập")}</select></label>` : ""}
        ${!isEdit ? `<label class="field">Tiền tệ mặc định *<select name="defaultCurrencyCode" required>${CURRENCY_PRESETS.map((p) => `<option value="${p.code}">${p.code} — ${escapeHtml(p.name)} (${p.symbol})</option>`).join("")}</select></label>` : ""}
        <label class="field">Mã số thuế<input name="taxNumber" value="${escapeHtml(row?.taxNumber || "")}"></label>
        <label class="field">Địa chỉ<input name="address" value="${escapeHtml(row?.address || "")}"></label>
        <div class="field full" id="comp-logo-picker">
          <span class="field-label-text">Biểu tượng / Logo công ty</span>
          ${renderLogoPickerHtml(row?.logoUrl || "", "logoUrl")}
        </div>
        <div class="field full">
          <span class="field-label-text">Phân hệ nghiệp vụ được phép sử dụng</span>
          ${buildCompanyModuleSelectorHtml({
            modules,
            presets,
            enabledKeys: initialEnabledKeys,
            initialPreset: isEdit ? "" : (presets.some((p) => p.key === "standard") ? "standard" : "")
          })}
        </div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">${isEdit ? "Lưu thay đổi" : "Tạo công ty"}</button></div></form>`, true);
      bindLogoPicker($("#comp-logo-picker"));
      const modCtrl = bindCompanyModuleSelector($("#comp-form"), { modules, presets });
      $("#comp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const selectedModules = modules.length && modCtrl ? modCtrl.getSelectedKeys() : null;
        try {
          if (isEdit) {
            await api(`/api/platform/companies/${encodeURIComponent(row.id)}`, {
              method: "PUT",
              body: {
                name: fd.get("name"),
                companyGroupId: isPlat ? (fd.get("companyGroupId") || null) : row.companyGroupId,
                taxNumber: fd.get("taxNumber") || null,
                address: fd.get("address") || null,
                logoUrl: fd.get("logoUrl") || "",
                ...(selectedModules ? { enabledModules: selectedModules } : {})
              }
            });
            toast("Đã cập nhật công ty, logo & phân hệ.", "success");
          } else {
            await api("/api/platform/companies", {
              method: "POST",
              body: {
                code: fd.get("code"),
                name: fd.get("name"),
                companyGroupId: isPlat ? (fd.get("companyGroupId") || null) : (state.user?.userCompanyGroupId || null),
                defaultCurrencyCode: fd.get("defaultCurrencyCode") || "VND",
                modulePreset: selectedModules ? null : (fd.get("modulePreset") || "standard"),
                ...(selectedModules ? { enabledModules: selectedModules } : {}),
                taxNumber: fd.get("taxNumber") || null,
                address: fd.get("address") || null,
                logoUrl: fd.get("logoUrl") || null
              }
            });
            toast("Đã tạo công ty mới với đúng các phân hệ đã chọn.", "success");
          }
          closeModal();
          if (!(await reloadWorkspaceContext())) return;
          document.dispatchEvent(new CustomEvent("yourdms:modules-changed"));
          renderCompaniesAndGroups(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    };

    $("#btn-create-comp")?.addEventListener("click", () => openCompanyModal(null));
    $("#btn-user-comp")?.addEventListener("click", () => {
      showModal("Cấp quyền người dùng truy cập nhiều công ty", "", `<form id="uc-form"><div class="form-grid">
        <label class="field full">Mã tài khoản người dùng *<input name="userId" required></label>
        <label class="field full">Công ty *<select name="companyId" required>${selectOptionsHtml(rows, "", "Chọn công ty")}</select></label>
        <div class="field full"><label class="switch-card"><input type="checkbox" name="isDefault"><div><strong>Đặt làm công ty mặc định</strong></div></label></div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu quyền</button></div></form>`);
      $("#uc-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        try { await api("/api/platform/companies/user-access", { method: "PUT", body: { userId: f.userId.value, companyId: f.companyId.value, isDefault: f.isDefault.checked } }); closeModal(); toast("Đã cấp quyền đa công ty.", "success"); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = rows.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "switch") {
        state.groupId = "";
        state.companyId = btnEl.dataset.id;
        localStorage.removeItem("yourdms_group_id");
        localStorage.setItem("yourdms_company_id", state.companyId);
        const loaded = await loadCompaniesAndSettings();
        // App shell quyết định render và thông báo theo kết quả tải context (thành công, lỗi hoặc bị lần đổi mới hơn thay thế).
        document.dispatchEvent(new CustomEvent("yourdms:workspace-switched", { detail: { loaded, switchedToGroup: false } }));
      }
      if (btnEl.dataset.rowAction === "modules-company" && row) {
        openCompanyModulesModal(row.id, row.name, async () => {
          if (!(await reloadWorkspaceContext())) return;
          document.dispatchEvent(new CustomEvent("yourdms:modules-changed"));
          renderCompaniesAndGroups(content);
        }, false);
      }
      if (btnEl.dataset.rowAction === "edit-company" && row) {
        openCompanyModal(row);
      }
      if (btnEl.dataset.rowAction === "delete") {
        if (!confirm(t("Xóa công ty này?"))) return;
        try { await api(`/api/platform/companies/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa công ty.", "success"); if (!(await reloadWorkspaceContext())) return; renderCompaniesAndGroups(content); }
        catch (e) { toast(e.message, "error"); }
      }
    });
  } else {
    const [groups, companies] = await Promise.all([
      api("/api/platform/company-groups").then(normalizeArray).catch(() => []),
      api("/api/platform/companies").then(normalizeArray).catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    region.innerHTML = groups.length
      ? `<div class="company-cards-grid">${groups.map((g) => {
          const subs = companies.filter((c) => String(c.companyGroupId) === String(g.id));
          const isCurrent = isGroupContext() && String(state.groupId) === String(g.id);
          return `<article class="company-card ${isCurrent ? "is-current" : ""}">
            <div class="company-card-head">
              ${renderCompanyLogoBox(g, "xl", "", true)}
              <div class="company-card-title">
                <div class="company-card-badges">
                  <span class="badge badge-info">Tập đoàn</span>
                  <span class="badge badge-success">${subs.length} công ty con</span>
                  ${isCurrent ? `<span class="badge badge-warning">Đang xem hợp nhất</span>` : ""}
                </div>
                <h3>${escapeHtml(g.name)}</h3>
                <code>${escapeHtml(g.code)}</code>
              </div>
            </div>
            <div class="company-card-subs">
              ${subs.length ? subs.map((s) => `<span class="sub-chip">${renderCompanyLogoBox(s, "xs")} ${escapeHtml(s.code)}</span>`).join("") : `<small class="cell-secondary">Chưa có công ty con</small>`}
            </div>
            <div class="policy-pill-row">
              <span class="policy-pill">⏱ Hủy Sell-out: ${Number(g.defaultSellOutAutoCancelHours ?? 48) > 0 ? `${g.defaultSellOutAutoCancelHours}h` : "Tắt"}</span>
              <span class="policy-pill">📅 Chốt kỳ: ${Number(g.defaultSalesPeriodCutoffDay ?? 0) > 0 ? `Ngày ${g.defaultSalesPeriodCutoffDay}` : "Cuối tháng"} · ${g.defaultSalesPeriodCutoffHour ?? 24}h</span>
            </div>
            <div class="company-card-actions">
              <button class="button button-small" data-group-policy="${escapeHtml(g.id)}" type="button">⚙ Chính sách tập đoàn</button>
              <button class="button button-small button-primary" data-group-view="${escapeHtml(g.id)}" type="button">Xem dữ liệu toàn tập đoàn</button>
            </div>
          </article>`;
        }).join("")}</div>`
      : `<div class="panel"><div class="empty-state"><strong>Không có quyền xem tập đoàn</strong>Tài khoản công ty con được cách ly và không thấy cấu trúc tập đoàn.</div></div>`;

    region.addEventListener("click", async (ev) => {
      const policyBtn = ev.target.closest("[data-group-policy]");
      if (policyBtn) {
        const grp = groups.find((x) => String(x.id) === String(policyBtn.dataset.groupPolicy));
        if (!grp) return;
        const subsCount = companies.filter((c) => String(c.companyGroupId) === String(grp.id)).length;
        showModal(`Chính sách mặc định tập đoàn: ${grp.name}`, "Thiết lập thời gian tự hủy đơn Sell-out nếu chưa xác nhận và mốc chốt kỳ doanh số cho toàn tập đoàn.", `<form id="grp-policy-form"><div class="form-grid">
          <label class="field">Tự động hủy Sell-out sau (giờ, 0 = tắt)<input name="sellOutAutoCancelHours" type="number" min="0" max="720" value="${grp.defaultSellOutAutoCancelHours ?? 48}" required></label>
          <label class="field">Ngày chốt kỳ doanh số (0 = cuối tháng, 1-28)<input name="salesPeriodCutoffDay" type="number" min="0" max="28" value="${grp.defaultSalesPeriodCutoffDay ?? 0}" required></label>
          <label class="field full">Giờ chốt kỳ doanh số (0-24h, quá giờ sẽ tính sang kỳ tháng sau)<input name="salesPeriodCutoffHour" type="number" min="0" max="24" value="${grp.defaultSalesPeriodCutoffHour ?? 24}" required></label>
          <div class="field full"><div class="switch-grid"><label class="switch-card"><input type="checkbox" name="applyToSubsidiaries" checked><div><strong>Áp dụng đồng loạt xuống ${subsCount} công ty con</strong><small>Cập nhật ngay cấu hình hiện tại của các công ty con trực thuộc</small></div></label></div></div>
        </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu chính sách tập đoàn</button></div></form>`, true);
        $("#grp-policy-form").addEventListener("submit", async (subEv) => {
          subEv.preventDefault();
          const pf = subEv.currentTarget;
          try {
            const res = await api(`/api/platform/company-groups/${encodeURIComponent(grp.id)}/policies`, {
              method: "PUT",
              body: {
                sellOutAutoCancelHours: Number(pf.sellOutAutoCancelHours.value),
                salesPeriodCutoffDay: Number(pf.salesPeriodCutoffDay.value),
                salesPeriodCutoffHour: Number(pf.salesPeriodCutoffHour.value),
                applyToSubsidiaries: Boolean(pf.applyToSubsidiaries.checked)
              }
            });
            closeModal();
            toast(`Đã cập nhật chính sách tập đoàn (đồng bộ ${res?.updatedCompanies ?? 0} công ty con).`, "success");
            if (!(await reloadWorkspaceContext())) return;
            renderCompaniesAndGroups(content);
          } catch (err) { $("#modal-error").textContent = err.message; }
        });
        return;
      }
      const viewBtn = ev.target.closest("[data-group-view]");
      if (!viewBtn) return;
      state.groupId = viewBtn.dataset.groupView;
      state.companyId = "";
      localStorage.setItem("yourdms_group_id", state.groupId);
      localStorage.removeItem("yourdms_company_id");
      const loaded = await loadCompaniesAndSettings();
      // App shell quyết định render và thông báo theo kết quả tải context.
      document.dispatchEvent(new CustomEvent("yourdms:workspace-switched", { detail: { loaded, switchedToGroup: true } }));
    });
    $("#btn-create-grp")?.addEventListener("click", () => {
      showModal("Tạo tập đoàn", "", `<form id="grp-form"><div class="form-grid"><label class="field">Mã tập đoàn *<input name="code" required></label><label class="field">Tên tập đoàn *<input name="name" required></label></div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#grp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try { await api("/api/platform/company-groups", { method: "POST", body: Object.fromEntries(new FormData(ev.currentTarget)) }); closeModal(); toast("Đã tạo tập đoàn.", "success"); if (!(await reloadWorkspaceContext())) return; renderCompaniesAndGroups(content); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  }
}

// 9. USERS & QUYỀN TRUY CẬP WEB FE
async function renderUsersPage(content) {
  if (!isAdminUser()) return;
  setBreadcrumbs("Người dùng");
  content.innerHTML = `${pageHeading("Người dùng & phân quyền Web FE", "Cấu hình quyền truy cập giao diện Web (FE), gán vai trò và phân quyền thấy menu / thao tác theo từng phân hệ.", `<button class="button button-primary" id="btn-create-user" type="button">＋ Tạo người dùng</button>`)}<div id="user-region">${loadingPanel()}</div>`;
  const region = $("#user-region");
  let cachedEmps = [];
  let cachedRoles = [];
  let cachedGroups = [];

  function mergeRolePermsIntoMatrix(selectedRoleIds, matrixEl) {
    if (!matrixEl) return;
    const roleMap = new Map(cachedRoles.map((r) => [String(r.id), r]));
    const combined = new Map();
    const actions = ["canSee", "canView", "canCreate", "canUpdate", "canDelete", "canRestore", "canApprove", "canExport"];
    for (const rid of selectedRoleIds) {
      const roleObj = roleMap.get(String(rid));
      for (const p of roleObj?.permissions || []) {
        const key = String(p.resource || "").toLowerCase();
        const cur = combined.get(key) || { canSee: false, canView: false, canCreate: false, canUpdate: false, canDelete: false, canRestore: false, canApprove: false, canExport: false };
        for (const act of actions) {
          const val = act === "canSee" ? (p.canSee ?? p.canView) : p[act];
          cur[act] = Boolean(cur[act] || val);
        }
        combined.set(key, cur);
      }
    }
    const wildcard = combined.get("*");
    matrixEl.querySelectorAll("tbody tr[data-res]").forEach((tr) => {
      const rowPerm = combined.get(tr.dataset.res) || wildcard || {};
      for (const act of actions) {
        const cb = tr.querySelector(`[data-act='${act}']`);
        if (cb) cb.checked = Boolean(rowPerm[act]);
      }
    });
  }

  function buildRoleMultiSelectHtml(selectedIds = []) {
    const selSet = new Set((selectedIds || []).map(String));
    if (!cachedRoles.length) return `<div style="color:var(--muted);font-size:13px">Chưa có vai trò nào trong công ty.</div>`;
    return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px" id="usr-roles-box">${cachedRoles.map((r) => `
      <label class="badge badge-neutral" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 10px">
        <input type="checkbox" name="roleIds" value="${escapeHtml(r.id)}" ${selSet.has(String(r.id)) ? "checked" : ""}>
        <span>${escapeHtml(r.name)} (${escapeHtml(r.code)})</span>
      </label>`).join("")}</div>`;
  }

  function openUserModal(existingUser = null) {
    const isEdit = Boolean(existingUser);
    const isPlat = Boolean(state.user?.isPlatformAdmin);
    const canAssignGroup = isPlat || Boolean(state.user?.userCompanyGroupId);
    const isBuiltInAdmin = existingUser && (existingUser.isPlatformAdmin || existingUser.role === "Admin");
    const permMap = new Map((existingUser?.permissions || []).map((p) => [String(p.resource || "").toLowerCase(), p]));
    const showMatrixNotice = !isEdit || !(existingUser?.permissions?.length);

    showModal(
      isEdit ? `Phân quyền tài khoản: ${existingUser.userName}` : "Tạo tài khoản & phân quyền Web FE",
      isEdit
        ? "Cấu hình quyền đăng nhập Web FE, vai trò và quyền chi tiết theo từng menu / chức năng."
        : "Tài khoản chỉ được vào Web FE khi bật 'Cho phép vào Web FE' và chỉ thấy các menu/chức năng được tick quyền.",
      `<form id="usr-form"><div class="form-grid">
        ${isEdit ? `
          <label class="field">Tên đăng nhập<input value="${escapeHtml(existingUser.userName)}" disabled></label>
          <label class="field">Vai trò hệ thống<select name="role" ${isBuiltInAdmin ? "disabled" : ""}>
            <option value="User" ${existingUser.role === "User" ? "selected" : ""}>Người dùng</option>
            <option value="DmsManager" ${existingUser.role === "DmsManager" ? "selected" : ""}>Quản lý DMS</option>
            ${(isPlat || existingUser.role === "Admin") ? `<option value="Admin" ${existingUser.role === "Admin" ? "selected" : ""}>Quản trị viên</option>` : ""}
          </select></label>
        ` : `
          <label class="field">Tên đăng nhập (3-100 ký tự) *<input name="userName" minlength="3" maxlength="100" required></label>
          <label class="field">Mật khẩu (>=12 ký tự) *<input name="password" type="password" minlength="12" maxlength="256" required></label>
          <label class="field">Vai trò hệ thống *<select name="role" required><option value="User">Người dùng</option><option value="DmsManager">Quản lý DMS</option>${isPlat ? `<option value="Admin">Quản trị viên</option>` : ""}</select></label>
          <label class="field">Liên kết nhân sự DMS<select name="employeeId">${selectOptionsHtml(cachedEmps, "", "Không liên kết", "id", (e) => `${e.fullName} (${e.employeeNumber})`)}</select></label>
          ${(isPlat || state.companies.length > 1) ? `<label class="field">Công ty<select name="companyId">${selectOptionsHtml(state.companies, state.companyId, "Công ty hiện tại")}</select></label>` : ""}
          ${canAssignGroup ? `<label class="field">Quyền cấp tập đoàn (tùy chọn)<select name="companyGroupId">${selectOptionsHtml(cachedGroups, "", "Chỉ thuộc 1 công ty")}</select></label>` : ""}
        `}
        <div class="field full" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:10px 12px;background:var(--surface-2);border-radius:10px">
          <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-weight:600">
            <input type="checkbox" name="canAccessWebPortal" ${(isEdit ? existingUser.canAccessWebPortal : true) ? "checked" : ""} ${isBuiltInAdmin ? "disabled" : ""}>
            <span>Cho phép đăng nhập vào giao diện Web (FE)</span>
          </label>
          ${isEdit ? `<label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer">
            <input type="checkbox" name="isActive" ${existingUser.isActive !== false ? "checked" : ""}>
            <span>Tài khoản đang hoạt động</span>
          </label>` : ""}
        </div>
        <div class="field full">Gán vai trò động (tích chọn để nạp quyền mặc định vào bảng bên dưới)
          ${buildRoleMultiSelectHtml(existingUser?.roleIds || [])}
        </div>
      </div>
      <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <strong style="font-size:13px">Quyền truy cập menu &amp; thao tác chi tiết theo user</strong>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">
          <input type="checkbox" id="usr-enable-custom-perms" ${(!showMatrixNotice || !isEdit) ? "checked" : ""}>
          <span>Áp dụng ma trận quyền chi tiết cho tài khoản này</span>
        </label>
      </div>
      <div id="usr-matrix-wrap">
        ${renderPermissionMatrixTable(permMap, "usr-perm-matrix", { defaultSeeFromView: false })}
      </div>
      <div class="form-error" id="modal-error"></div>
      <div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">${isEdit ? "Lưu phân quyền" : "Tạo tài khoản"}</button></div></form>`, true);

    const matrixEl = $("#usr-perm-matrix");
    const customToggle = $("#usr-enable-custom-perms");
    bindPermissionMatrixHelpers(matrixEl);

    if (showMatrixNotice && (existingUser?.roleIds?.length)) {
      mergeRolePermsIntoMatrix(existingUser.roleIds, matrixEl);
    }

    const syncMatrixDisabled = () => {
      if (!matrixEl || !customToggle) return;
      matrixEl.style.opacity = customToggle.checked ? "1" : "0.5";
    };
    customToggle?.addEventListener("change", syncMatrixDisabled);
    syncMatrixDisabled();

    $$("#usr-roles-box input[name='roleIds']").forEach((cb) => {
      cb.addEventListener("change", () => {
        const picked = $$("#usr-roles-box input[name='roleIds']:checked").map((x) => x.value);
        mergeRolePermsIntoMatrix(picked, matrixEl);
      });
    });

    $("#usr-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const roleIds = $$("#usr-roles-box input[name='roleIds']:checked").map((x) => x.value);
      const useCustomPerms = Boolean(customToggle?.checked);
      const permissions = useCustomPerms
        ? collectPermissionMatrixRows(matrixEl, { includeEmpty: true })
        : (isEdit ? [] : undefined);

      try {
        if (isEdit) {
          await api(`/api/auth/users/${encodeURIComponent(existingUser.id)}/permissions`, {
            method: "PUT",
            body: {
              role: fd.get("role") || existingUser.role,
              isActive: Boolean(ev.currentTarget.querySelector("[name='isActive']")?.checked),
              canAccessWebPortal: Boolean(ev.currentTarget.querySelector("[name='canAccessWebPortal']")?.checked),
              roleIds,
              permissions
            }
          });
          toast("Đã cập nhật phân quyền người dùng.", "success");
        } else {
          await api("/api/auth/users", {
            method: "POST",
            body: {
              userName: fd.get("userName"),
              password: fd.get("password"),
              role: fd.get("role"),
              employeeId: fd.get("employeeId") || null,
              companyId: fd.get("companyId") || null,
              companyGroupId: fd.get("companyGroupId") || null,
              canAccessWebPortal: Boolean(ev.currentTarget.querySelector("[name='canAccessWebPortal']")?.checked),
              roleIds,
              permissions: useCustomPerms ? collectPermissionMatrixRows(matrixEl, { includeEmpty: true }) : null
            }
          });
          toast("Đã tạo tài khoản và lưu phân quyền.", "success");
        }
        closeModal();
        await loadUsers();
      } catch (e) {
        $("#modal-error").textContent = e.message;
      }
    });
  }

  function drawUsers() {
    renderDataTable(region, {
      rows: state.pageData,
      search: state.search,
      onSearch: (v, cb) => { state.search = v; drawUsers(); cb(); },
      columns: [
        ["userName", "Tên đăng nhập"],
        ["role", "Vai trò hệ thống"],
        ["employeeName", "Nhân sự DMS", (r) => r.employeeName ? `${r.employeeName} (${r.dmsRole || r.employeeNumber || ""})` : "Tài khoản độc lập"],
        ["roleNames", "Vai trò phân quyền", (r) => (r.roleNames || []).length ? r.roleNames.join(", ") : "—"],
        ["canAccessWebPortal", "Vào Web FE", (r) => `<span class="badge ${r.canAccessWebPortal ? "badge-success" : "badge-danger"}">${r.canAccessWebPortal ? "Được vào FE" : "Chỉ App / Bị chặn FE"}</span>`],
        ["permissions", "Quyền chi tiết user", (r) => {
          const activeMods = (r.permissions || []).filter((p) => p.canSee || p.canView || p.canCreate || p.canUpdate || p.canDelete || p.canApprove || p.canExport || p.canRestore);
          return activeMods.length ? `${activeMods.length} phân hệ` : (r.roleNames?.length ? "Theo vai trò" : "Chưa cấu hình");
        }],
        ["isActive", "Trạng thái", (r) => `<span class="badge ${r.isActive !== false ? "badge-success" : "badge-neutral"}">${r.isActive !== false ? "Hoạt động" : "Ngưng hoạt động"}</span>`]
      ],
      actions: [{ id: "edit-perms", label: "Cấu hình quyền" }]
    });
  }

  async function loadUsers() {
    const loadTicket = beginViewLoad(content, "loadUsers");
    try {
      const [usersRes, empsRes, rolesRes, groupsRes] = await Promise.all([
        api("/api/auth/users", { signal: loadTicket.signal }),
        api("/api/dms/employees", { signal: loadTicket.signal }).then(normalizeArray).catch(() => []),
        api("/api/dms/roles", { signal: loadTicket.signal }).then(normalizeArray).catch(() => []),
        api("/api/platform/company-groups", { signal: loadTicket.signal }).then(normalizeArray).catch(() => [])
      ]);
      if (!loadTicket.isCurrent()) return;
      cachedEmps = empsRes;
      cachedRoles = rolesRes;
      cachedGroups = groupsRes;
      state.pageData = normalizeArray(usersRes);
      drawUsers();
    } catch (e) {
      region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`;
    }
  }

  region.addEventListener("click", (ev) => {
    const btnEl = ev.target.closest("[data-row-action]");
    if (!btnEl) return;
    const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
    if (row && btnEl.dataset.rowAction === "edit-perms") {
      openUserModal(row);
    }
  });

  $("#btn-create-user").addEventListener("click", () => openUserModal(null));
  await loadUsers();
}

// 10. AUDIT LOGS (Fixed occurredAt column)
async function renderAuditPage(content) {
  if (!isAdminUser()) return;
  setBreadcrumbs("Nhật ký kiểm toán");
  content.innerHTML = `${pageHeading("Nhật ký kiểm toán", "Theo dõi thời gian, người dùng và giá trị cũ / mới của mọi thay đổi dữ liệu.")}<div id="audit-region">${loadingPanel()}</div>`;
  const region = $("#audit-region");

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (state.filters?.entityType) params.set("entityType", state.filters.entityType);
      if (state.filters?.actor) params.set("actor", state.filters.actor);
      if (state.filters?.from) params.set("from", state.filters.from);
      if (state.filters?.to) params.set("to", state.filters.to);
      const res = await api(`/api/audit?${params}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      const rows = normalizeArray(res);
      state.pageData = rows;
      state.total = Number(res?.total ?? rows.length);
      renderDataTable(region, {
        rows, disableSearch: true, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.total,
        onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; load(); },
        toolbarHtml: `<select class="filter-control" data-filter="entityType">${staticOptionsHtml(AUDIT_ENTITY_TYPES, state.filters?.entityType || "", "Tất cả đối tượng")}</select>
          <input class="filter-control" data-filter="actor" placeholder="Người dùng" value="${escapeHtml(state.filters?.actor || "")}">
          <input class="filter-control" data-filter="from" type="date" value="${escapeHtml(state.filters?.from || "")}">
          <input class="filter-control" data-filter="to" type="date" value="${escapeHtml(state.filters?.to || "")}">
          <button class="button button-small" id="btn-audit-filter" type="button">Lọc</button>`,
        columns: [
          ["occurredAt", "Thời gian"],
          ["actor", "Người dùng"],
          ["oldSummary", "Giá trị cũ", (r) => escapeHtml(formatAuditSideSummary(r.changesJson, "oldValue"))],
          ["newSummary", "Giá trị mới", (r) => escapeHtml(formatAuditSideSummary(r.changesJson, "newValue"))]
        ],
        actions: [{ id: "detail", label: "Chi tiết" }]
      });
      $("#btn-audit-filter")?.addEventListener("click", () => {
        state.filters = Object.fromEntries($$("[data-filter]", region).map((el) => [el.dataset.filter, el.value]).filter(([, v]) => v));
        state.pageNumber = 1;
        load();
      });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }
  region.addEventListener("click", (ev) => {
    const step = ev.target.closest("[data-page-step]");
    if (step) { state.pageNumber = Math.max(1, state.pageNumber + Number(step.dataset.pageStep)); return load(); }
    const btnEl = ev.target.closest("[data-row-action='detail']");
    if (!btnEl) return;
    const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
    if (!row) return;
    const tableHtml = renderAuditHistoryTable([row]) || `<div class="empty-state">${escapeHtml(t("Không có thay đổi trường dữ liệu."))}</div>`;
    showModal("Chi tiết nhật ký thay đổi", "", `<div class="detail-grid">
      <div class="detail-item"><small>${escapeHtml(t("Thời gian"))}</small><strong>${escapeHtml(formatValue(row.occurredAt, "occurredAt"))}</strong></div>
      <div class="detail-item"><small>${escapeHtml(t("Người dùng"))}</small><strong>${escapeHtml(row.actor || t("Hệ thống"))}</strong></div>
    </div>${tableHtml}<div class="modal-actions"><button class="button" type="button" data-action="close-modal">Đóng</button></div>`, true);
  });
  await load();
}

function buildCompanyModuleSelectorHtml({
  modules = [],
  presets = [],
  enabledKeys = [],
  initialPreset = ""
} = {}) {
  const enabledSet = new Set((enabledKeys || []).map((k) => String(k).toLowerCase()));
  const nameMap = new Map((modules || []).map((m) => [String(m.key).toLowerCase(), m.name]));
  const presetOptions = (presets || []).map((p) =>
    `<option value="${escapeHtml(p.key)}" ${initialPreset === p.key ? "selected" : ""}>${escapeHtml(p.name)} — ${escapeHtml(p.description || "")}</option>`
  ).join("");

  const rowsHtml = (modules || []).map((m) => {
    const keyLower = String(m.key).toLowerCase();
    const checked = Boolean(m.isCore) || enabledSet.has(keyLower);
    const disabled = Boolean(m.isCore) || m.isLoadedInHost === false;
    const depNames = (m.dependsOn || []).map((d) => nameMap.get(String(d).toLowerCase()) || d);
    const deps = depNames.length ? `<div class="cell-secondary">Phụ thuộc: ${escapeHtml(depNames.join(", "))}</div>` : "";
    const desc = m.description ? `<div class="cell-secondary">${escapeHtml(m.description)}</div>` : "";
    return `<tr data-mod-row="${escapeHtml(m.key)}">
      <td style="width:42px;text-align:center"><input type="checkbox" name="modKey" value="${escapeHtml(m.key)}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}></td>
      <td><strong>${escapeHtml(m.name)}</strong>${desc}${deps}</td>
      <td><span class="badge">${escapeHtml(m.category || "Chung")}</span></td>
      <td>${m.isCore ? '<span class="badge">Lõi bắt buộc</span>' : (m.isLoadedInHost === false ? '<span class="badge">Chưa kích hoạt trên máy chủ</span>' : "Tùy chọn")}</td>
    </tr>`;
  }).join("");

  const activeCount = (modules || []).filter((m) => m.isCore || enabledSet.has(String(m.key).toLowerCase())).length;

  return `<div class="company-module-selector" data-module-selector>
    <div class="form-grid" style="margin-bottom:8px">
      <label class="field full">Gói phân hệ nghiệp vụ (chọn nhanh hoặc tick từng phân hệ bên dưới)
        <select name="modulePreset" data-mod-preset-select>
          <option value="">-- Tùy chỉnh từng phân hệ bên dưới --</option>
          ${presetOptions}
        </select>
      </label>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <button class="button button-small" type="button" data-mod-select-all>Chọn tất cả</button>
        <button class="button button-small" type="button" data-mod-clear-all>Bỏ chọn hết (giữ lõi)</button>
      </div>
      <span class="badge badge-info" data-mod-count>Đang chọn ${activeCount} / ${modules.length} phân hệ</span>
    </div>
    <div class="table-wrap" style="max-height:310px;overflow:auto">
      <table class="perm-table"><thead><tr><th style="width:42px;text-align:center">Bật</th><th>Phân hệ</th><th>Nhóm</th><th>Loại</th></tr></thead><tbody>${rowsHtml || `<tr><td colspan="4" class="empty-state">Không tải được danh mục phân hệ.</td></tr>`}</tbody></table>
    </div>
  </div>`;
}

function bindCompanyModuleSelector(container, { modules = [], presets = [] } = {}) {
  const root = container?.querySelector("[data-module-selector]");
  if (!root) return null;
  const presetSelect = root.querySelector("[data-mod-preset-select]");
  const countEl = root.querySelector("[data-mod-count]");
  const checkboxes = Array.from(root.querySelectorAll("input[name='modKey']"));
  const cbByKey = new Map(checkboxes.map((cb) => [String(cb.value).toLowerCase(), cb]));
  const modByKey = new Map((modules || []).map((m) => [String(m.key).toLowerCase(), m]));

  const updateCount = () => {
    const selected = checkboxes.filter((cb) => cb.checked).length;
    if (countEl) countEl.textContent = `Đang chọn ${selected} / ${checkboxes.length} phân hệ`;
  };

  // Tự động đồng bộ module phụ thuộc khi bật module con hoặc tắt module cha
  const checkDeps = (keyLower) => {
    const mod = modByKey.get(keyLower);
    if (!mod) return;
    for (const dep of mod.dependsOn || []) {
      const depLower = String(dep).toLowerCase();
      const depCb = cbByKey.get(depLower);
      if (depCb && !depCb.disabled && !depCb.checked) {
        depCb.checked = true;
        checkDeps(depLower);
      }
    }
  };
  const uncheckDependents = (keyLower) => {
    for (const mod of modules || []) {
      const modLower = String(mod.key).toLowerCase();
      const depsLower = (mod.dependsOn || []).map((d) => String(d).toLowerCase());
      if (depsLower.includes(keyLower)) {
        const childCb = cbByKey.get(modLower);
        if (childCb && !childCb.disabled && childCb.checked) {
          childCb.checked = false;
          uncheckDependents(modLower);
        }
      }
    }
  };

  checkboxes.forEach((cb) => {
    cb.addEventListener("change", () => {
      const keyLower = String(cb.value).toLowerCase();
      if (cb.checked) checkDeps(keyLower);
      else uncheckDependents(keyLower);
      if (presetSelect) presetSelect.value = "";
      updateCount();
    });
  });

  presetSelect?.addEventListener("change", () => {
    const presetKey = presetSelect.value;
    if (!presetKey) return;
    const found = (presets || []).find((p) => p.key === presetKey);
    if (!found) return;
    const presetSet = new Set((found.modules || []).map((k) => String(k).toLowerCase()));
    checkboxes.forEach((cb) => {
      if (!cb.disabled) cb.checked = presetSet.has(String(cb.value).toLowerCase());
    });
    updateCount();
  });

  root.querySelector("[data-mod-select-all]")?.addEventListener("click", () => {
    checkboxes.forEach((cb) => {
      if (!cb.disabled) cb.checked = true;
    });
    if (presetSelect) presetSelect.value = presets.some((p) => p.key === "full") ? "full" : "";
    updateCount();
  });

  root.querySelector("[data-mod-clear-all]")?.addEventListener("click", () => {
    checkboxes.forEach((cb) => {
      if (!cb.disabled) cb.checked = false;
    });
    if (presetSelect) presetSelect.value = "";
    updateCount();
  });

  updateCount();
  return {
    getSelectedKeys: () => checkboxes.filter((cb) => cb.checked).map((cb) => cb.value)
  };
}

async function openCompanyModulesModal(companyId, companyName, onSaved, isCurrentOwn = false) {
  showModal(`Phân hệ chức năng: ${companyName}`, "Chọn gói mẫu hoặc bật/tắt từng phân hệ độc lập cho công ty này.", loadingPanel(), true);
  try {
    const endpoint = isCurrentOwn
      ? "/api/dms/company-modules"
      : `/api/platform/companies/${encodeURIComponent(companyId)}/modules`;
    const [modRes, catalogRes] = await Promise.all([
      api(endpoint),
      api("/api/platform/modules/catalog").catch(() => null)
    ]);
    const modules = modRes.modules || catalogRes?.modules || [];
    const presets = modRes.presets || catalogRes?.presets || state.modulePresets || [];

    showModal(
      `Phân hệ chức năng: ${companyName}`,
      "Hệ thống tự động đồng bộ các phân hệ phụ thuộc; công ty chỉ sử dụng được đúng các phân hệ đang chọn.",
      `<form id="company-modules-form">
        ${buildCompanyModuleSelectorHtml({
          modules,
          presets,
          enabledKeys: modRes.enabledModules || [],
          initialPreset: ""
        })}
        <div class="form-error" id="modal-error"></div>
        <div class="modal-actions">
          <button class="button" type="button" data-action="close-modal">Hủy</button>
          <button class="button button-primary" type="submit">Lưu cấu hình phân hệ</button>
        </div>
      </form>`,
      true
    );

    const modCtrl = bindCompanyModuleSelector($("#company-modules-form"), { modules, presets });

    $("#company-modules-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const selected = modCtrl ? modCtrl.getSelectedKeys() : [];
      try {
        await api(endpoint, {
          method: "PUT",
          body: { enabledModules: selected, autoResolveDependencies: true }
        });
        closeModal();
        toast("Đã lưu cấu hình phân hệ cho công ty.", "success");
        if (typeof onSaved === "function") await onSaved();
      } catch (e) {
        $("#modal-error").textContent = e.message;
      }
    });
  } catch (e) {
    $("#modal-root .modal-body").innerHTML = `<div class="error-state">${escapeHtml(e.message)}</div>`;
  }
}
