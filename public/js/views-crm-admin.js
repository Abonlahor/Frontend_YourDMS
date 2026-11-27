import {
  $, $$, api, escapeHtml, formatValue, getDefaultCurrencyCode, isAdminUser, loadCompaniesAndSettings,
  normalizeArray, showModal, closeModal, state, toast
} from "./core.js";
import { t } from "./i18n.js";
import {
  applyCompanyThemeFromSettings, applyThemeConfig, bindThemeControls, openThemeStudioModal, renderThemeControlsHtml
} from "./theme.js";
import {
  AUDIT_ENTITY_TYPES, COMM_PROVIDER_OPTIONS, CONTACT_TYPE_OPTIONS, CURRENCY_PRESETS,
  DOA_DOCUMENT_TYPES, INVOICE_PROVIDER_OPTIONS, PERMISSION_RESOURCES, RFM_SEGMENT_OPTIONS,
  SOURCE_DEPARTMENT_OPTIONS, TIMEZONE_OPTIONS,
  pageHeading, setBreadcrumbs, renderTabs, loadingPanel
} from "./pages-config.js";
import { bindChannelTargets, currencyOptionsHtml, formatAuditSideSummary, renderAuditHistoryTable, renderDataTable, selectOptionsHtml, showRecordDetailsModal, staticOptionsHtml } from "./ui-table.js";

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
  content.innerHTML = `${pageHeading("Liên hệ CRM", "Quản lý danh bạ khách hàng/đối tác và ngày sinh người đại diện.", `<button class="button button-primary" id="btn-create-contact" type="button">＋ Thêm liên hệ</button>`)}<div id="crm-region">${loadingPanel()}</div>`;
  const region = $("#crm-region");

  async function load() {
    try {
      const rows = normalizeArray(await api(`/api/crm/contacts?page=${state.pageNumber}&pageSize=${state.pageSize}`));
      state.pageData = rows;
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: rows.length,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        columns: [["name", "Tên liên hệ"], ["contactType", "Loại"], ["phone", "Điện thoại"], ["email", "Email"], ["taxNumber", "Mã số thuế"], ["channel", "Kênh"], ["birthDate", "Ngày sinh"]],
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }]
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

  $("#btn-create-contact").addEventListener("click", () => openForm());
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
  setBreadcrumbs("Lead điểm bán tiềm năng");
  content.innerHTML = `${pageHeading("CRM lead điểm bán tiềm năng", "Khai thác lead, viếng thăm không cần task, đánh dấu lost và chuyển đổi thành outlet qua DOA.", `<button class="button button-primary" id="btn-create-lead" type="button">＋ Tạo lead</button>`)}<div id="lead-region">${loadingPanel()}</div>`;
  const region = $("#lead-region");

  async function load() {
    try {
      const ch = state.filters?.channel || "";
      const rows = normalizeArray(await api(ch ? `/api/crm/leads?channel=${encodeURIComponent(ch)}` : "/api/crm/leads"));
      state.pageData = rows;
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        toolbarHtml: `<select id="lead-ch" class="filter-control"><option value="">Tất cả kênh</option><option value="GT" ${ch === "GT" ? "selected" : ""}>GT</option><option value="MT" ${ch === "MT" ? "selected" : ""}>MT</option></select>`,
        columns: [["title", "Tên điểm bán tiềm năng"], ["channel", "Kênh"], ["stage", "Giai đoạn"], ["phone", "SĐT"], ["sourceDepartment", "Phòng ban nguồn"], ["score", "Điểm"], ["assignedTo", "Phụ trách"]],
        actions: (r) => [
          { id: "detail", label: "Chi tiết" },
          ...(r.stage !== "Converted" ? [{ id: "visit", label: "Viếng thăm" }, { id: "convert", label: "Chuyển outlet" }, { id: "lost", label: "Lost", danger: true }] : []),
          { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }
        ]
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
    showModal(isEdit ? "Cập nhật lead" : "Tạo lead điểm bán tiềm năng", "", `<form id="lead-form"><div class="form-grid">
      <label class="field">Tiêu đề / tên điểm bán *<input name="title" value="${escapeHtml(row?.title || "")}" required></label>
      <label class="field">Kênh *<select name="channel" id="lf-ch"><option value="GT" ${(row?.channel || "GT") === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row?.channel === "MT" ? "selected" : ""}>MT</option></select></label>
      <label class="field">Liên hệ CRM<select name="contactId">${selectOptionsHtml(normalizeArray(contacts), row?.contactId, "Không chọn")}</select></label>
      <label class="field">Số điện thoại<input name="phone" value="${escapeHtml(row?.phone || "")}"></label>
      <label class="field" id="lf-dist-wrap">NPP (GT)<select name="distributorId" id="lf-dist">${selectOptionsHtml(normalizeArray(dists), row?.distributorId, "Chọn NPP")}</select></label>
      <label class="field" id="lf-chain-wrap">Chuỗi (MT)<select name="chainId" id="lf-chain">${selectOptionsHtml(normalizeArray(chains), row?.chainId, "Chọn chuỗi")}</select></label>
      <label class="field">Địa bàn<select name="territoryId">${selectOptionsHtml(normalizeArray(terrs), row?.territoryId, "Chọn địa bàn", "id", (t) => `${t.name} (${t.channel})`)}</select></label>
      <label class="field">Nhân sự phụ trách<select name="assignedEmployeeId">${selectOptionsHtml(normalizeArray(emps), row?.assignedEmployeeId, "Chọn nhân sự", "id", (e) => e.fullName)}</select></label>
      <label class="field">Phòng ban nguồn<select name="sourceDepartment">${staticOptionsHtml(SOURCE_DEPARTMENT_OPTIONS, row?.sourceDepartment || "", "Không chọn")}</select></label>
      <label class="field">Ngày sinh đại diện<input name="representativeBirthDate" type="date" value="${escapeHtml((row?.representativeBirthDate || "").slice(0, 10))}"></label>
      <label class="field">Điểm (0–100)<input name="score" type="number" min="0" max="100" value="${escapeHtml(row?.score ?? 50)}"></label>
      <label class="field">Xác suất (%)<input name="probability" type="number" min="0" max="100" value="${escapeHtml(row?.probability ?? 50)}"></label>
      <label class="field full">Địa chỉ<input name="address" value="${escapeHtml(row?.address || "")}"></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);
    bindChannelTargets($("#lf-ch"), { distWrap: $("#lf-dist-wrap"), distSelect: $("#lf-dist"), chainWrap: $("#lf-chain-wrap"), chainSelect: $("#lf-chain") });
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
        closeModal(); toast("Đã lưu Lead.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-lead").addEventListener("click", () => openLeadForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (!row) return;
    if (rowAction === "detail") return showRecordDetailsModal(row, `Chi tiết Lead: ${row.title}`, "Lead", "", { onEdit: () => openLeadForm(row) });
    if (rowAction === "edit") return openLeadForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa lead này?"))) return;
      try { await api(`/api/crm/leads/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa lead.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "visit") {
      showModal(`Viếng thăm lead: ${row.title}`, "Viếng thăm nhanh không cần tạo task lịch trước.", `<form id="lv-form"><div class="form-grid">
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
          closeModal(); toast("Đã ghi nhận viếng thăm Lead.", "success"); load();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
    if (rowAction === "lost") {
      const reason = prompt(t("Nhập lý do từ chối / ngưng khai thác lead:"));
      if (reason === null) return;
      try { await api(`/api/crm/leads/${encodeURIComponent(id)}/lost`, { method: "POST", body: { reason } }); toast("Đã đánh dấu lead lost.", "success"); load(); }
      catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "convert") {
      const [dists, chains, terrs, routes] = await Promise.all([
        api("/api/dms/distributors").catch(() => []), api("/api/dms/chains").catch(() => []),
        api("/api/dms/territories").catch(() => []), api("/api/dms/routes").catch(() => [])
      ]);
      showModal(`Chuyển đổi lead → outlet (DOA)`, "Tạo phiếu duyệt DOA; khi duyệt bước cuối hệ thống tự tạo outlet.", `<form id="lc-form"><div class="form-grid">
        <label class="field">Mã outlet dự kiến<input name="outletCode" placeholder="Tự sinh nếu để trống"></label>
        <label class="field">Tên outlet<input name="outletName" value="${escapeHtml(row.title)}"></label>
        <label class="field">Kênh<select name="channel" id="lc-ch"><option value="GT" ${row.channel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row.channel === "MT" ? "selected" : ""}>MT</option></select></label>
        <label class="field" id="lc-dist-wrap">NPP (nếu GT)<select name="distributorId" id="lc-dist">${selectOptionsHtml(normalizeArray(dists), row.distributorId, "Chọn NPP")}</select></label>
        <label class="field" id="lc-chain-wrap">Chuỗi (nếu MT)<select name="chainId" id="lc-chain">${selectOptionsHtml(normalizeArray(chains), row.chainId, "Chọn chuỗi")}</select></label>
        <label class="field">Địa bàn<select name="territoryId">${selectOptionsHtml(normalizeArray(terrs), row.territoryId, "Chọn địa bàn")}</select></label>
        <label class="field full">Tuyến bán hàng<select name="routeId">${selectOptionsHtml(normalizeArray(routes), row.routeId, "Chọn tuyến")}</select></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gửi duyệt chuyển đổi</button></div></form>`, true);
      bindChannelTargets($("#lc-ch"), { distWrap: $("#lc-dist-wrap"), distSelect: $("#lc-dist"), chainWrap: $("#lc-chain-wrap"), chainSelect: $("#lc-chain") });
      $("#lc-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api(`/api/crm/leads/${encodeURIComponent(id)}/convert`, { method: "POST", body: { outletCode: fd.get("outletCode") || null, outletName: fd.get("outletName") || null, channel: fd.get("channel"), distributorId: fd.get("distributorId") || null, chainId: fd.get("chainId") || null, territoryId: fd.get("territoryId") || null, routeId: fd.get("routeId") || null } });
          closeModal(); toast("Đã gửi phiếu chuyển đổi Lead → Outlet vào DOA.", "success"); load();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
  });
  await load();
}

// 3. APPROVALS & DYNAMIC DOA WORKFLOWS
async function renderApprovals(content) {
  setBreadcrumbs("Phê duyệt (DOA)");
  if (!["requests", "workflows"].includes(state.tab)) state.tab = "requests";
  const tabs = [{ label: "Yêu cầu phê duyệt", value: "requests" }, { label: "Cấu hình luồng duyệt (DOA)", value: "workflows" }];
  const btn = state.tab === "requests"
    ? `<button class="button button-primary" id="btn-create-apr" type="button">＋ Tạo yêu cầu duyệt</button>`
    : `<button class="button button-primary" id="btn-create-wf" type="button">＋ Tạo luồng DOA</button>`;
  content.innerHTML = `${pageHeading("Phê duyệt đa cấp động (DOA)", "Quản lý phiếu duyệt nhiều cấp và cấu hình quy trình duyệt trên UI.", btn)}${renderTabs(tabs, state.tab)}<div id="apr-region">${loadingPanel()}</div>`;
  const region = $("#apr-region");

  if (state.tab === "requests") {
    const load = async () => {
      try {
        const params = new URLSearchParams();
        if (state.status) params.set("status", state.status);
        if (state.filters?.documentType) params.set("documentType", state.filters.documentType);
        const rows = normalizeArray(await api(`/api/approvals/requests?${params}`));
        state.pageData = rows;
        renderDataTable(region, {
          rows, search: state.search,
          onSearch: (v, cb) => { state.search = v; load(); cb(); },
          toolbarHtml: `<select id="apr-st" class="filter-control"><option value="">Tất cả trạng thái</option>${["Pending", "Approved", "Rejected"].map((s) => `<option ${state.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>
            <select id="apr-dt" class="filter-control"><option value="">Tất cả loại phiếu</option>${DOA_DOCUMENT_TYPES.map((d) => `<option ${state.filters?.documentType === d ? "selected" : ""}>${d}</option>`).join("")}</select>`,
          columns: [
            ["title", "Tiêu đề"], ["documentType", "Loại phiếu"], ["requester", "Người gửi"],
            ["currentStep", "Tiến độ cấp", (r) => `Bước ${r.currentStep}/${r.totalSteps}`],
            ["status", "Trạng thái"], ["createdAt", "Ngày tạo"]
          ],
          actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "Pending" ? [{ id: "decision", label: "Quyết định" }] : [])]
        });
        $("#apr-st")?.addEventListener("change", (e) => { state.status = e.target.value; load(); });
        $("#apr-dt")?.addEventListener("change", (e) => { state.filters = { ...state.filters, documentType: e.target.value }; load(); });
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };
    $("#btn-create-apr")?.addEventListener("click", () => {
      showModal("Tạo yêu cầu phê duyệt", "", `<form id="apr-form"><div class="form-grid">
        <label class="field full">Tiêu đề *<input name="title" required></label>
        <label class="field">Loại phiếu (DocumentType) *<select name="documentType">${DOA_DOCUMENT_TYPES.concat(["General"]).map((d) => `<option>${d}</option>`).join("")}</select></label>
        <label class="field">Giá trị (nếu có)<input name="amount" type="number" step="any"></label>
        <label class="field full">Nội dung chi tiết<textarea name="payload"></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gửi yêu cầu</button></div></form>`);
      $("#apr-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const dt = fd.get("documentType");
        try {
          await api("/api/approvals/requests", { method: "POST", body: { title: fd.get("title"), category: dt, documentType: dt, amount: fd.get("amount") ? Number(fd.get("amount")) : null, payload: fd.get("payload") ? { description: fd.get("payload") } : null } });
          closeModal(); toast("Đã tạo yêu cầu phê duyệt.", "success"); load();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    region.addEventListener("click", (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (!row) return;
      if (btnEl.dataset.rowAction === "detail") {
        const timeline = (row.actions || []).length
          ? `<div class="panel-header" style="margin:16px 0 8px"><h2>Lịch sử duyệt từng cấp</h2></div>${row.actions.map((a) => `<div class="detail-item" style="margin-bottom:6px"><strong>Bước ${a.stepOrder} · ${escapeHtml(a.actor)} (${escapeHtml(a.decision)})</strong><small>${escapeHtml(a.comment || "")} · ${escapeHtml(formatValue(a.createdAt, "createdAt"))}</small></div>`).join("")}`
          : "";
        return showRecordDetailsModal(row, `Phiếu duyệt: ${row.title}`, "ApprovalRequest", timeline);
      }
      if (btnEl.dataset.rowAction === "decision") {
        showModal("Quyết định phê duyệt", `Đang ở bước ${row.currentStep}/${row.totalSteps}.`, `<form id="dec-form"><div class="form-grid">
          <label class="field full">Kết quả *<select name="decision" required><option value="Approved">Approved (Phê duyệt)</option><option value="Rejected">Rejected (Từ chối)</option></select></label>
          <label class="field full">Nhận xét<textarea name="comment"></textarea></label>
        </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gửi quyết định</button></div></form>`);
        $("#dec-form").addEventListener("submit", async (ev2) => {
          ev2.preventDefault();
          const fd = new FormData(ev2.currentTarget);
          try { await api(`/api/approvals/requests/${encodeURIComponent(row.id)}/decision`, { method: "POST", body: { decision: fd.get("decision"), comment: fd.get("comment") || null } }); closeModal(); toast("Đã xử lý phiếu duyệt.", "success"); load(); }
          catch (e) { $("#modal-error").textContent = e.message; }
        });
      }
    });
    await load();
  } else {
    const loadWf = async () => {
      try {
        const rows = normalizeArray(await api("/api/approvals/workflows"));
        state.pageData = rows;
        renderDataTable(region, {
          rows,
          columns: [["name", "Tên quy trình"], ["documentType", "Loại phiếu"], ["channel", "Kênh"], ["steps", "Số cấp duyệt", (r) => `${(r.steps || []).length} cấp`], ["isActive", "Trạng thái"]],
          actions: [{ id: "detail", label: "Chi tiết" }, { id: "delete", label: "Xóa", danger: true }]
        });
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };
    $("#btn-create-wf")?.addEventListener("click", async () => {
      const roles = normalizeArray(await api("/api/dms/roles").catch(() => []));
      showModal("Tạo luồng phê duyệt đa cấp (DOA)", "Thiết lập tuần tự step 1 → step N.", `<form id="wf-form"><div class="form-grid">
        <label class="field">Tên quy trình *<input name="name" required></label>
        <label class="field">Loại phiếu *<select name="documentType">${DOA_DOCUMENT_TYPES.map((d) => `<option>${d}</option>`).join("")}</select></label>
        <label class="field">Kênh áp dụng<select name="channel"><option value="All">All (Tất cả)</option><option value="GT">GT</option><option value="MT">MT</option></select></label>
      </div>
      <div style="margin:12px 0 6px;display:flex;justify-content:space-between;align-items:center"><strong style="font-size:11px">Các cấp duyệt</strong><button type="button" class="button button-small" id="btn-add-step">＋ Thêm cấp duyệt</button></div>
      <div id="wf-steps" class="line-items-box"></div>
      <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu quy trình</button></div></form>`, true);
      const box = $("#wf-steps");
      const addStep = () => {
        const d = document.createElement("div");
        d.className = "line-item-row cols-3";
        d.innerHTML = `<select class="ws-role">${selectOptionsHtml(roles, "", "Chọn vai trò duyệt", "id", (r) => `${r.name} (${r.code})`)}</select>
          <label style="display:flex;gap:6px;align-items:center;font-size:10px"><input type="checkbox" class="ws-esc" checked style="width:auto;min-height:auto"> Tự leo cấp nếu vắng</label>
          <button type="button" class="button button-small button-danger ws-del">×</button>`;
        d.querySelector(".ws-del").addEventListener("click", () => { if (box.children.length > 1) d.remove(); });
        box.appendChild(d);
      };
      addStep();
      $("#btn-add-step").addEventListener("click", addStep);
      $("#wf-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const steps = [...box.children].map((r, i) => ({
          stepOrder: i + 1,
          approverRoleId: r.querySelector(".ws-role").value || null,
          approverUserId: null,
          escalateToParentOnAbsence: r.querySelector(".ws-esc").checked
        }));
        try {
          await api("/api/approvals/workflows", { method: "POST", body: { name: fd.get("name"), documentType: fd.get("documentType"), channel: fd.get("channel"), steps } });
          closeModal(); toast("Đã tạo luồng DOA.", "success"); loadWf();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết luồng DOA", "ApprovalWorkflow");
      if (btnEl.dataset.rowAction === "delete") {
        if (!confirm(t("Xóa luồng DOA này?"))) return;
        try { await api(`/api/approvals/workflows/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa luồng DOA.", "success"); loadWf(); } catch (e) { toast(e.message, "error"); }
      }
    });
    await loadWf();
  }
}

// 4. INVOICES (Fixed field names + honest 501 disabled issue)
async function renderInvoices(content) {
  setBreadcrumbs("Hóa đơn điện tử");
  content.innerHTML = `${pageHeading("Hóa đơn điện tử", "Bản nháp hóa đơn lưu trong hệ thống; phát hành qua provider trả HTTP 501 khi chưa cấu hình.", `<button class="button button-primary" id="btn-create-inv" type="button">＋ Tạo hóa đơn nháp</button>`)}<div id="inv-el-region">${loadingPanel()}</div>`;
  const region = $("#inv-el-region");
  const load = async () => {
    try {
      const rows = normalizeArray(await api("/api/invoices/electronic"));
      state.pageData = rows;
      renderDataTable(region, {
        rows, search: state.search,
        onSearch: (v, cb) => { state.search = v; load(); cb(); },
        columns: [["invoiceNumber", "Số hóa đơn"], ["buyerName", "Khách hàng"], ["buyerTaxNumber", "Mã số thuế"], ["provider", "Nhà cung cấp"], ["currency", "Tiền tệ"], ["total", "Tổng tiền"], ["status", "Trạng thái"]],
        actions: ["detail", "issue-disabled"]
      });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  };
  $("#btn-create-inv").addEventListener("click", async () => {
    const orders = normalizeArray(await api("/api/dms/orders?page=1&pageSize=100").catch(() => []));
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
  const btn = state.tab === "messages" ? `<button class="button button-primary" id="btn-create-msg" type="button">＋ Tạo bản ghi tin nhắn</button>` : "";
  content.innerHTML = `${pageHeading("Truyền thông & nhật ký tích hợp", "Ghi nhận tin nhắn SMS/Zalo/Email/FirebasePush vào hàng đợi queued và xem IntegrationLogs.", btn)}${renderTabs(tabs, state.tab)}<div id="comm-region">${loadingPanel()}</div>`;
  const region = $("#comm-region");

  if (state.tab === "messages") {
    const load = async () => {
      const rows = normalizeArray(await api("/api/communications/messages").catch(() => []));
      state.pageData = rows;
      renderDataTable(region, {
        rows, search: state.search, onSearch: (v, cb) => { state.search = v; load(); cb(); },
        columns: [["channel", "Kênh"], ["recipient", "Người nhận"], ["content", "Nội dung"], ["provider", "Nhà cung cấp"], ["status", "Trạng thái"], ["createdAt", "Ngày tạo"]]
      });
    };
    $("#btn-create-msg")?.addEventListener("click", () => {
      showModal("Tạo bản ghi tin nhắn (queue)", "Bản ghi vào trạng thái queued; cần gắn provider adapter để gửi thực tế.", `<form id="msg-form"><div class="form-grid">
        <label class="field">Kênh *<select name="channel" required><option value="SMS">SMS</option><option value="Zalo">Zalo</option><option value="Email">Email</option><option value="FirebasePush">FirebasePush</option></select></label>
        <label class="field">Nhà cung cấp<select name="provider">${staticOptionsHtml(COMM_PROVIDER_OPTIONS, "", "Không chọn")}</select></label>
        <label class="field full">Người nhận *<input name="recipient" required></label>
        <label class="field full">Nội dung *<textarea name="content" required></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Xếp hàng đợi</button></div></form>`);
      $("#msg-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try { await api("/api/communications/messages", { method: "POST", body: Object.fromEntries(new FormData(ev.currentTarget)) }); closeModal(); toast("Đã ghi nhận tin nhắn (queued).", "success"); load(); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    await load();
  } else {
    const rows = normalizeArray(await api("/api/communications/logs").catch(() => []));
    state.pageData = rows;
    renderDataTable(region, {
      rows, search: state.search, onSearch: (v, cb) => { state.search = v; renderCommunications(content); cb(); },
      columns: [["occurredAt", "Thời gian"], ["integration", "Tích hợp"], ["operation", "Thao tác"], ["status", "Trạng thái"], ["referenceId", "Mã tham chiếu"], ["responseSummary", "Tóm tắt"]],
      actions: [{ id: "detail", label: "Chi tiết" }]
    });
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
  content.innerHTML = `${pageHeading("Cấu hình hệ thống theo công ty (UI settings)", "Thiết lập thông số vận hành, quy tắc GPS, lịch công tác và bật/tắt module tùy chọn.")}<div id="set-region">${loadingPanel()}</div>`;
  const region = $("#set-region");
  try {
    const [s, currencies] = await Promise.all([
      api("/api/dms/company-settings"),
      api("/api/dms/currencies").catch(() => [])
    ]);
    state.companySettings = s;
    state.currencies = normalizeArray(currencies);
    region.innerHTML = `<form id="settings-form" class="panel"><div class="form-grid">
      <label class="field">Múi giờ hiển thị<select name="timeZoneId" required>${staticOptionsHtml(TIMEZONE_OPTIONS, s.timeZoneId || "Asia/Ho_Chi_Minh")}</select></label>
      <label class="field">Tiền tệ mặc định<select name="defaultCurrencyCode" required>${currencyOptionsHtml(s.defaultCurrencyCode || getDefaultCurrencyCode())}</select></label>
      <label class="field">Bán kính GPS hợp lệ (m)<input name="gpsRadiusMeters" type="number" min="0" value="${s.gpsRadiusMeters ?? 200}" required></label>
      <label class="field">Thời gian viếng thăm tối thiểu (phút)<input name="minTimeVisitMinutes" type="number" min="0" value="${s.minTimeVisitMinutes ?? 0}" required></label>
      <label class="field">Số ngày công tác tối đa / tháng<input name="maxBusinessTripDaysPerMonth" type="number" min="0" max="31" value="${s.maxBusinessTripDaysPerMonth ?? 10}" required></label>
      <label class="field">Ngày khóa lịch công tác hàng tháng (1-28)<input name="workPlanLockDayOfMonth" type="number" min="1" max="28" value="${s.workPlanLockDayOfMonth ?? 8}" required></label>
      <label class="field">Phiên bản app tối thiểu<input name="minAppVersion" value="${escapeHtml(s.minAppVersion || "")}" placeholder="vd: 26.3.138"></label>
      <label class="field">Danh sách field outlet được sửa trên mobile (JSON)<input name="editableOutletFieldsJson" value="${escapeHtml(s.editableOutletFieldsJson || "[]")}"></label>
      <div class="field full"><div class="switch-grid">
        <label class="switch-card"><input type="checkbox" name="allowOfflineCheckIn" ${s.allowOfflineCheckIn ? "checked" : ""}><div><strong>Cho phép chấm công ngoại tuyến</strong><small>Bật OfflineCheckIn/Out lưu log GPS</small></div></label>
        <label class="switch-card"><input type="checkbox" name="requireOutletPhoneOtp" ${s.requireOutletPhoneOtp ? "checked" : ""}><div><strong>Yêu cầu OTP SĐT khi mở outlet</strong><small>Áp dụng trước khi gửi duyệt outlet mới</small></div></label>
        <label class="switch-card"><input type="checkbox" name="allowMultipleOrdersPerOutletPerDay" ${s.allowMultipleOrdersPerOutletPerDay ? "checked" : ""}><div><strong>Cho phép nhiều đơn sell-out/ngày/outlet</strong><small>Tắt để giới hạn tối đa 1 đơn/ngày</small></div></label>
        <label class="switch-card"><input type="checkbox" name="enableMobileOrderCreation" ${s.enableMobileOrderCreation ? "checked" : ""}><div><strong>Cho phép tạo đơn trên mobile (GT)</strong><small>Kênh MT luôn khóa</small></div></label>
        <label class="switch-card"><input type="checkbox" name="enableLotDateFefo" ${s.enableLotDateFefo ? "checked" : ""}><div><strong>Module kho: lot/date &amp; FEFO</strong><small>Bật khai báo lot, cảnh báo HSD &amp; xuất FEFO</small></div></label>
        <label class="switch-card"><input type="checkbox" name="enableMinMaxStockAlert" ${s.enableMinMaxStockAlert ? "checked" : ""}><div><strong>Module kho: min/max stock alert</strong><small>Bật thiết lập ngưỡng &amp; quét cảnh báo tồn</small></div></label>
        <label class="switch-card"><input type="checkbox" name="shareCatalogInGroup" ${s.shareCatalogInGroup ? "checked" : ""}><div><strong>Chia sẻ danh mục trong tập đoàn</strong><small>Dùng chung sản phẩm &amp; contact giữa các công ty</small></div></label>
        <label class="switch-card"><input type="checkbox" name="requireLatestAppVersion" ${s.requireLatestAppVersion ? "checked" : ""}><div><strong>Bắt buộc cập nhật app mới nhất</strong><small>Kiểm tra qua mobile remote-config</small></div></label>
      </div></div>
      <div class="field full" id="settings-theme-section">
        <div class="settings-divider">
          <div>
            <strong>Giao diện &amp; theme riêng của công ty</strong>
            <small class="field-hint">Mỗi công ty có thể chọn bảng màu thương hiệu và chế độ sáng/tối riêng.</small>
          </div>
        </div>
        ${renderThemeControlsHtml(s)}
      </div>
    </div><div class="form-error" id="modal-error" style="margin-top:12px"></div><div class="modal-actions"><button class="button button-primary" type="submit">Lưu cấu hình công ty</button></div></form>
    <div class="panel" style="margin-top:18px" id="currencies-panel">
      <div class="panel-header">
        <div>
          <h2>Cấu hình đa tiền tệ (UI setup)</h2>
          <div class="panel-subtitle">Khai báo các đồng tiền được phép giao dịch trong công ty (không tự quy đổi tỷ giá).</div>
        </div>
        <button class="button button-primary button-small" id="btn-add-currency" type="button">＋ Thêm tiền tệ</button>
      </div>
      <div id="currencies-table-region"></div>
    </div>`;

    bindThemeControls($("#settings-theme-section"), (draft) => {
      applyThemeConfig(draft, state.companyId, false);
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
      const initialCode = row?.code || "USD";
      const preset = CURRENCY_PRESETS.find((p) => p.code === initialCode) || CURRENCY_PRESETS[0];
      showModal(isEdit ? `Cập nhật tiền tệ: ${row.code}` : "Thêm tiền tệ cho công ty", "Chỉ cấu hình tiền tệ được phép sử dụng trên UI Setup (chưa quy đổi tỷ giá).", `<form id="curr-form"><div class="form-grid">
        <label class="field">Mã tiền tệ (ISO 4217) *<select name="code" id="cf-code" ${isEdit ? "disabled" : "required"}>${CURRENCY_PRESETS.map((p) => `<option value="${p.code}" ${initialCode === p.code ? "selected" : ""}>${p.code} — ${p.name} (${p.symbol})</option>`).join("")}</select></label>
        <label class="field">Tên tiền tệ *<input name="name" id="cf-name" value="${escapeHtml(row?.name || preset.name)}" required></label>
        <label class="field">Ký hiệu<input name="symbol" id="cf-sym" value="${escapeHtml(row?.symbol || preset.symbol)}" maxlength="10"></label>
        <label class="field">Số chữ số thập phân *<select name="decimalPlaces" id="cf-dec">${[0, 1, 2, 3, 4].map((d) => `<option value="${d}" ${(row?.decimalPlaces ?? preset.decimalPlaces) === d ? "selected" : ""}>${d}</option>`).join("")}</select></label>
        <label class="field">Thứ tự hiển thị<input name="displayOrder" type="number" min="1" value="${escapeHtml(row?.displayOrder ?? (state.currencies.length + 1))}"></label>
        <div class="field full"><div class="switch-grid">
          <label class="switch-card"><input type="checkbox" name="isDefault" ${row?.isDefault ? "checked" : ""}><div><strong>Đặt làm tiền tệ mặc định</strong></div></label>
          <label class="switch-card"><input type="checkbox" name="isActive" ${row?.isActive !== false ? "checked" : ""}><div><strong>Cho phép sử dụng</strong></div></label>
        </div></div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu tiền tệ</button></div></form>`);
      $("#cf-code")?.addEventListener("change", (ev) => {
        const picked = CURRENCY_PRESETS.find((p) => p.code === ev.target.value);
        if (picked) {
          $("#cf-name").value = picked.name;
          $("#cf-sym").value = picked.symbol;
          $("#cf-dec").value = String(picked.decimalPlaces);
        }
      });
      $("#curr-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        const body = {
          code: row?.code || f.code.value,
          name: f.name.value,
          symbol: f.symbol.value || null,
          decimalPlaces: Number(f.decimalPlaces.value),
          isDefault: f.isDefault.checked,
          isActive: f.isDefault.checked || f.isActive.checked,
          displayOrder: Number(f.displayOrder.value || 1)
        };
        try {
          await api(isEdit ? `/api/dms/currencies/${encodeURIComponent(row.id)}` : "/api/dms/currencies", { method: isEdit ? "PUT" : "POST", body });
          closeModal();
          await loadCompaniesAndSettings();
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
          await loadCompaniesAndSettings();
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
        themePreset: f.themePreset?.value || "indigo",
        themeMode: f.themeMode?.value || "light",
        brandAccentColor: f.brandAccentColor?.value || "",
        defaultCurrencyCode: f.defaultCurrencyCode?.value || getDefaultCurrencyCode()
      };
      try {
        state.companySettings = await api("/api/dms/company-settings", { method: "PUT", body });
        await loadCompaniesAndSettings();
        applyCompanyThemeFromSettings(state.companySettings, state.companyId);
        toast("Đã lưu cấu hình & theme công ty.", "success");
        renderCompanySettings(content);
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
}

// 7. DYNAMIC ROLES & PERMISSION MATRIX
async function renderDynamicRoles(content) {
  setBreadcrumbs("Vai trò & phân quyền");
  content.innerHTML = `${pageHeading("Vai trò & phân quyền động (dynamic RBAC)", "Tạo vai trò theo kênh (GT/MT/Shared), cây cha–con và tick quyền chi tiết xem/tạo/sửa/xóa/duyệt/xuất.", `<button class="button" id="btn-assign-role" type="button">Gán vai trò cho user</button><button class="button button-primary" id="btn-create-role" type="button">＋ Tạo vai trò</button>`)}<div id="role-region">${loadingPanel()}</div>`;
  const region = $("#role-region");

  async function load() {
    try {
      const rows = normalizeArray(await api("/api/dms/roles"));
      state.pageData = rows;
      renderDataTable(region, {
        rows, search: state.search, onSearch: (v, cb) => { state.search = v; load(); cb(); },
        columns: [["code", "Mã vai trò"], ["name", "Tên vai trò"], ["channel", "Kênh"], ["hierarchyLevel", "Cấp"], ["permissions", "Số quyền resource", (r) => `${(r.permissions || []).length} module`]],
        actions: [{ id: "edit", label: "Sửa & phân quyền" }, { id: "delete", label: "Xóa", danger: true }]
      });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  function openRoleForm(row = null) {
    const isEdit = Boolean(row);
    const permMap = new Map((row?.permissions || []).map((p) => [p.resource, p]));
    showModal(isEdit ? `Sửa vai trò: ${row.name}` : "Tạo vai trò động", "Tick chọn quyền thao tác theo từng resource/module.", `<form id="role-form"><div class="form-grid">
      <label class="field">Mã phân quyền (code) *<input name="code" value="${escapeHtml(row?.code || "")}" required></label>
      <label class="field">Tên vai trò *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Kênh áp dụng *<select name="channel"><option value="GT" ${row?.channel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row?.channel === "MT" ? "selected" : ""}>MT</option><option value="Shared" ${(!row || row.channel === "Shared") ? "selected" : ""}>Shared (Dùng chung)</option></select></label>
      <label class="field">Vai trò cấp cha<select name="parentRoleId">${selectOptionsHtml(state.pageData.filter((r) => r.id !== row?.id), row?.parentRoleId, "Không có (cấp cao nhất)")}</select></label>
    </div>
    <div class="table-wrap" style="margin-top:14px;max-height:320px;overflow:auto"><table class="perm-table"><thead><tr><th>Resource</th><th>Xem</th><th>Tạo</th><th>Sửa</th><th>Xóa</th><th>Duyệt</th><th>Xuất</th></tr></thead><tbody>
      ${PERMISSION_RESOURCES.map((res) => {
        const p = permMap.get(res.key) || {};
        return `<tr data-res="${res.key}"><td><strong>${escapeHtml(res.label)}</strong><div class="cell-secondary">${res.key}</div></td>
          <td><input type="checkbox" data-act="canView" ${p.canView ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canCreate" ${p.canCreate ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canUpdate" ${p.canUpdate ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canDelete" ${p.canDelete ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canApprove" ${p.canApprove ? "checked" : ""}></td>
          <td><input type="checkbox" data-act="canExport" ${p.canExport ? "checked" : ""}></td></tr>`;
      }).join("")}
    </tbody></table></div>
    <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu vai trò</button></div></form>`, true);

    $("#role-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const permissions = $$("#role-form tbody tr").map((tr) => {
        const obj = { resource: tr.dataset.res };
        for (const k of ["canView", "canCreate", "canUpdate", "canDelete", "canApprove", "canExport"]) {
          obj[k] = tr.querySelector(`[data-act='${k}']`).checked;
        }
        return obj;
      }).filter((p) => p.canView || p.canCreate || p.canUpdate || p.canDelete || p.canApprove || p.canExport);
      const body = { code: fd.get("code"), name: fd.get("name"), channel: fd.get("channel"), parentRoleId: fd.get("parentRoleId") || null, permissions };
      try {
        await api(isEdit ? `/api/dms/roles/${encodeURIComponent(row.id)}` : "/api/dms/roles", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu vai trò.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-role").addEventListener("click", () => openRoleForm());
  $("#btn-assign-role").addEventListener("click", () => {
    showModal("Gán vai trò động cho user", "Nhập User ID (GUID) và chọn vai trò trong công ty.", `<form id="ar-form"><div class="form-grid">
      <label class="field full">User ID (GUID) *<input name="userId" required placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"></label>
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

// 8. COMPANY GROUPS & COMPANIES (Multi-Tenant & Tập đoàn)
async function renderCompaniesAndGroups(content) {
  setBreadcrumbs("Tập đoàn & công ty");
  if (!["companies", "groups"].includes(state.tab)) state.tab = "companies";
  const isPlat = Boolean(state.user?.isPlatformAdmin);
  const tabs = [{ label: "Danh sách công ty", value: "companies" }, { label: "Tập đoàn (company group)", value: "groups" }];
  const btn = isPlat
    ? (state.tab === "companies"
      ? `<button class="button" id="btn-comp-theme" type="button">Theme công ty đang chọn</button><button class="button" id="btn-user-comp" type="button">Cấp quyền đa công ty</button><button class="button button-primary" id="btn-create-comp" type="button">＋ Tạo công ty</button>`
      : `<button class="button button-primary" id="btn-create-grp" type="button">＋ Tạo tập đoàn</button>`)
    : `<button class="button" id="btn-comp-theme" type="button">Theme công ty</button>`;
  content.innerHTML = `${pageHeading("Quản trị đa công ty & tập đoàn", "Khởi tạo CompanyGroup, company, cấp quyền user truy cập chéo nhiều công ty và chọn theme riêng cho từng công ty.", btn)}${renderTabs(tabs, state.tab)}<div id="comp-region">${loadingPanel()}</div>`;
  const region = $("#comp-region");
  $("#btn-comp-theme")?.addEventListener("click", () => openThemeStudioModal());

  if (state.tab === "companies") {
    const rows = normalizeArray(await api("/api/platform/companies").catch(() => []));
    state.pageData = rows;
    renderDataTable(region, {
      rows,
      columns: [["code", "Mã công ty"], ["name", "Tên công ty"], ["taxNumber", "Mã số thuế"], ["status", "Trạng thái"], ["isActive", "Hoạt động"]],
      actions: isPlat ? [{ id: "switch", label: "Chuyển sang" }, { id: "delete", label: "Xóa", danger: true }] : [{ id: "switch", label: "Chuyển sang" }]
    });
    $("#btn-create-comp")?.addEventListener("click", async () => {
      const groups = normalizeArray(await api("/api/platform/company-groups").catch(() => []));
      showModal("Tạo công ty mới", "Tự động khởi tạo CompanySettings mặc định.", `<form id="comp-form"><div class="form-grid">
        <label class="field">Mã công ty *<input name="code" required></label>
        <label class="field">Tên công ty *<input name="name" required></label>
        <label class="field">Tập đoàn<select name="companyGroupId">${selectOptionsHtml(groups, "", "Độc lập (SaaS)")}</select></label>
        <label class="field">Tiền tệ mặc định *<select name="defaultCurrencyCode" required>${CURRENCY_PRESETS.map((p) => `<option value="${p.code}">${p.code} — ${escapeHtml(p.name)} (${p.symbol})</option>`).join("")}</select></label>
        <label class="field">Mã số thuế<input name="taxNumber"></label>
        <label class="field">Địa chỉ<input name="address"></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Tạo công ty</button></div></form>`);
      $("#comp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api("/api/platform/companies", { method: "POST", body: { code: fd.get("code"), name: fd.get("name"), companyGroupId: fd.get("companyGroupId") || null, defaultCurrencyCode: fd.get("defaultCurrencyCode") || "VND", taxNumber: fd.get("taxNumber") || null, address: fd.get("address") || null } });
          closeModal(); toast("Đã tạo công ty mới.", "success"); await loadCompaniesAndSettings(); renderCompaniesAndGroups(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    $("#btn-user-comp")?.addEventListener("click", () => {
      showModal("Cấp quyền user truy cập nhiều công ty", "", `<form id="uc-form"><div class="form-grid">
        <label class="field full">User ID (GUID) *<input name="userId" required></label>
        <label class="field full">Công ty *<select name="companyId" required>${selectOptionsHtml(rows, "", "Chọn công ty")}</select></label>
        <label class="field full"><input type="checkbox" name="isDefault" style="width:auto;min-height:auto"> Đặt làm công ty mặc định</label>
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
      if (btnEl.dataset.rowAction === "switch") {
        state.companyId = btnEl.dataset.id;
        localStorage.setItem("yourdms_company_id", state.companyId);
        await loadCompaniesAndSettings();
        toast("Đã chuyển công ty làm việc.", "success");
        renderCompaniesAndGroups(content);
      }
      if (btnEl.dataset.rowAction === "delete") {
        if (!confirm(t("Xóa công ty này?"))) return;
        try { await api(`/api/platform/companies/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa công ty.", "success"); await loadCompaniesAndSettings(); renderCompaniesAndGroups(content); }
        catch (e) { toast(e.message, "error"); }
      }
    });
  } else {
    const rows = normalizeArray(await api("/api/platform/company-groups").catch(() => []));
    renderDataTable(region, { rows, columns: [["code", "Mã tập đoàn"], ["name", "Tên tập đoàn"], ["isActive", "Trạng thái"]] });
    $("#btn-create-grp")?.addEventListener("click", () => {
      showModal("Tạo tập đoàn (CompanyGroup)", "", `<form id="grp-form"><div class="form-grid"><label class="field">Mã tập đoàn *<input name="code" required></label><label class="field">Tên tập đoàn *<input name="name" required></label></div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#grp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try { await api("/api/platform/company-groups", { method: "POST", body: Object.fromEntries(new FormData(ev.currentTarget)) }); closeModal(); toast("Đã tạo tập đoàn.", "success"); renderCompaniesAndGroups(content); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  }
}

// 9. USERS
async function renderUsersPage(content) {
  if (!isAdminUser()) return;
  setBreadcrumbs("Người dùng");
  content.innerHTML = `${pageHeading("Người dùng", "Tạo tài khoản mới gắn công ty & nhân sự DMS. API chưa hỗ trợ danh sách/sửa/xóa user.", `<button class="button button-primary" id="btn-create-user" type="button">＋ Tạo người dùng</button>`)}
    <div class="panel"><div class="empty-state"><div class="empty-icon">♧</div><strong>Tạo tài khoản người dùng</strong>API hiện hỗ trợ tạo tài khoản (<code>POST /api/auth/users</code>) nhưng chưa có endpoint danh sách người dùng.<div style="margin-top:14px"><button class="button button-primary" id="btn-create-user-2" type="button">＋ Tạo người dùng</button></div></div></div>`;

  const openUserModal = async () => {
    const emps = normalizeArray(await api("/api/dms/employees").catch(() => []));
    const isPlat = Boolean(state.user?.isPlatformAdmin);
    showModal("Tạo tài khoản người dùng", "Mật khẩu tối thiểu 12 ký tự.", `<form id="usr-form"><div class="form-grid">
      <label class="field">Tên đăng nhập (3-100 ký tự) *<input name="userName" minlength="3" maxlength="100" required></label>
      <label class="field">Mật khẩu (>=12 ký tự) *<input name="password" type="password" minlength="12" maxlength="256" required></label>
      <label class="field">Vai trò hệ thống *<select name="role" required><option value="User">User</option><option value="DmsManager">DmsManager</option>${isPlat ? `<option value="Admin">Admin</option>` : ""}</select></label>
      <label class="field">Liên kết nhân sự DMS<select name="employeeId">${selectOptionsHtml(emps, "", "Không liên kết", "id", (e) => `${e.fullName} (${e.employeeNumber})`)}</select></label>
      ${isPlat ? `<label class="field full">Công ty<select name="companyId">${selectOptionsHtml(state.companies, state.companyId, "Công ty hiện tại")}</select></label>` : ""}
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Tạo tài khoản</button></div></form>`);
    $("#usr-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try {
        await api("/api/auth/users", { method: "POST", body: { userName: fd.get("userName"), password: fd.get("password"), role: fd.get("role"), employeeId: fd.get("employeeId") || null, companyId: fd.get("companyId") || null } });
        closeModal(); toast("Đã tạo tài khoản người dùng.", "success");
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  };
  $("#btn-create-user").addEventListener("click", openUserModal);
  $("#btn-create-user-2").addEventListener("click", openUserModal);
}

// 10. AUDIT LOGS (Fixed occurredAt column)
async function renderAuditPage(content) {
  if (!isAdminUser()) return;
  setBreadcrumbs("Nhật ký kiểm toán");
  content.innerHTML = `${pageHeading("Nhật ký kiểm toán", "Theo dõi thời gian, người dùng và giá trị cũ / mới của mọi thay đổi dữ liệu.")}<div id="audit-region">${loadingPanel()}</div>`;
  const region = $("#audit-region");

  async function load() {
    try {
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (state.filters?.entityType) params.set("entityType", state.filters.entityType);
      if (state.filters?.actor) params.set("actor", state.filters.actor);
      if (state.filters?.from) params.set("from", state.filters.from);
      if (state.filters?.to) params.set("to", state.filters.to);
      const res = await api(`/api/audit?${params}`);
      const rows = normalizeArray(res);
      state.pageData = rows;
      state.total = Number(res?.total ?? rows.length);
      renderDataTable(region, {
        rows, disableSearch: true, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.total,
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
      <div class="detail-item"><small>${escapeHtml(t("Người dùng"))}</small><strong>${escapeHtml(row.actor || "system")}</strong></div>
    </div>${tableHtml}<div class="modal-actions"><button class="button" type="button" data-action="close-modal">Đóng</button></div>`, true);
  });
  await load();
}
