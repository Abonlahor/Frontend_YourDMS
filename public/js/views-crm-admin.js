import {
  $, $$, api, beginViewLoad, isViewActive, escapeHtml, formatValue, getActiveCompany, getDefaultCurrencyCode, hasPermission, invalidateMasterDataSchema, isAbortError,
  isAdminUser, isGroupContext, loadCompaniesAndSettings, loadIndustryProfiles, loadMasterDataSchema, normalizeArray, reloadWorkspaceContext, showModal,
  closeModal, invalidateIndustryProfiles, state, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import {
  applyCompanyLogoDisplays, applyCompanyThemeFromSettings, applyThemeConfig, bindLogoPicker, bindThemeControls,
  openThemeStudioModal, renderCompanyLogoBox, renderLogoPickerHtml, renderThemeControlsHtml
} from "./theme.js";
import {
  AUDIT_ENTITY_TYPE_LABELS, AUDIT_ENTITY_TYPES, CURRENCY_PRESETS,
  DOA_DOCUMENT_TYPE_LABELS, DOA_DOCUMENT_TYPE_OPTIONS, PERMISSION_RESOURCES,
  TIMEZONE_OPTIONS,
  getVisiblePermissionResources, pageHeading, setBreadcrumbs, renderTabs, loadingPanel
} from "./pages-config.js";
import {
  applyApiFieldErrors, auditTimelineHtml, clearFieldErrors, createActionGuard, currencyOptionsHtml, formatAuditSideSummary, openPageWorkspace, renderAuditHistoryTable, renderDataTable,
  selectOptionsHtml, showErrorSummary, showFieldErrors, showLoadError, showRecordDetailsModal, staticOptionsHtml, trashFilterOptions, workflowStepperHtml
} from "./ui-table.js";
import { permAttr } from "./permission-guard.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";
import { buildApprovalStepper, buildApprovalTimelineEvents, renderCrmPage } from "./views-crm.js";

// Phase 3g: helper tiến trình phiếu duyệt chuyển sang views-crm.js (chi tiết lead dùng chung); giữ export cũ.
export { buildApprovalStepper, buildApprovalTimelineEvents };

/** Ô lỗi tại field (Phase 3i, các màn quản trị). */
const fieldErrorSlot = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;

/** Lỗi API của form: lỗi theo field gắn tại field kèm khối tóm tắt, còn lại báo chung; giữ nguyên dữ liệu đã nhập. */
function showFormError(form, error) {
  if (isAbortError(error)) return;
  const errors = error?.data?.errors && typeof error.data.errors === "object" ? error.data.errors : null;
  if (errors) {
    showFieldErrors(form, errors);
    showErrorSummary(form, errors);
  } else {
    showErrorSummary(form, {}, error?.message || t("Không lưu được dữ liệu."));
  }
}

/** Khối thông báo khi tài khoản không có quyền mở màn (fail-closed). */
function accessDeniedHtml(message) {
  return `<div class="panel"><div class="empty-state"><strong>${escapeHtml(t("Không có quyền truy cập"))}</strong>${escapeHtml(t(message))}</div></div>`;
}

/**
 * Phase 3i: kiểm tra cấu hình công ty phía trình duyệt (giới hạn giống ô nhập). Trả lỗi theo tên field.
 */
export function validateCompanySettingsInput(body = {}) {
  const errors = {};
  const intRange = (key, min, max, label) => {
    const raw = body[key];
    if (raw === null || raw === undefined || raw === "") return;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || (max !== null && value > max)) {
      errors[key] = max === null
        ? t(`${label} phải là số nguyên từ ${min} trở lên.`)
        : t(`${label} phải là số nguyên từ ${min} đến ${max}.`);
    }
  };
  if (!String(body.timeZoneId || "").trim()) errors.timeZoneId = t("Vui lòng chọn múi giờ.");
  if (!String(body.defaultCurrencyCode || "").trim()) errors.defaultCurrencyCode = t("Vui lòng chọn tiền tệ mặc định.");
  intRange("gpsRadiusMeters", 0, null, "Bán kính GPS");
  intRange("gtGpsRadiusMeters", 0, null, "Sai số GPS kênh GT");
  intRange("mtGpsRadiusMeters", 0, null, "Sai số GPS kênh MT");
  intRange("minTimeVisitMinutes", 0, null, "Thời gian viếng thăm tối thiểu");
  intRange("maxBusinessTripDaysPerMonth", 0, 31, "Số ngày công tác tối đa");
  intRange("workPlanLockDayOfMonth", 1, 28, "Ngày khóa lịch công tác");
  intRange("sellOutAutoCancelHours", 0, 720, "Số giờ tự hủy đơn");
  intRange("sellOutPartialDeliveryMaxHours", 0, 720, "Thời hạn giao bù");
  intRange("sellOutDraftPromoHoldHours", 0, 720, "Thời hạn giữ CTKM");
  intRange("salesPeriodCutoffDay", 0, 28, "Ngày chốt kỳ");
  intRange("salesPeriodCutoffHour", 0, 24, "Giờ chốt kỳ");
  try {
    const parsed = JSON.parse(body.editableOutletFieldsJson || "[]");
    if (!Array.isArray(parsed)) errors.editableOutletFieldsJson = t("Danh sách trường phải là mảng JSON, ví dụ [\"phone\"].");
  } catch {
    errors.editableOutletFieldsJson = t("Danh sách trường phải là mảng JSON, ví dụ [\"phone\"].");
  }
  return errors;
}

/** Phase 3i (việc dồn 3d): tên bước quy trình đơn sell-out bắt buộc, tối đa 150 ký tự (giống BE). Lỗi theo `steps[i].stepName`. */
export function validateWorkflowSteps(steps = []) {
  const errors = {};
  steps.forEach((step, index) => {
    const name = String(step?.stepName || "").trim();
    if (!name) errors[`steps[${index}].stepName`] = t("Vui lòng nhập tên bước.");
    else if (name.length > 150) errors[`steps[${index}].stepName`] = t("Tên bước tối đa 150 ký tự.");
  });
  return errors;
}

export async function renderCrmOrAdminPage(pageId, content) {
  // Phase 3g: Liên hệ, Điểm bán tiềm năng, Hóa đơn điện tử, Tin nhắn & tích hợp chuyển sang views-crm.js.
  if (pageId === "contacts" || pageId === "leads" || pageId === "invoices" || pageId === "communications") return renderCrmPage(pageId, content);
  if (pageId === "approvals") return renderApprovals(content);
  if (pageId === "company-settings") return renderCompanySettings(content);
  if (pageId === "roles") return renderDynamicRoles(content);
  if (pageId === "companies") return renderCompaniesAndGroups(content);
  if (pageId === "users") return renderUsersPage(content);
  if (pageId === "audit") return renderAuditPage(content);
}

// 3. APPROVALS & DYNAMIC DOA WORKFLOWS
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
  // Phase 3i: lượt tải có tín hiệu hủy, lỗi tải hiện khung lỗi kèm "Thử lại"; nút ghi theo quyền settings:update.
  const settingsTicket = beginViewLoad(content, "renderCompanySettings");
  const actionGuard = createActionGuard();
  const canUpdateSettings = isAdminUser() || hasPermission("settings", "update");
  try {
    const [s, currencies, industryProfiles] = await Promise.all([
      api("/api/dms/company-settings", { signal: settingsTicket.signal }),
      api("/api/dms/currencies", { signal: settingsTicket.signal }).catch((err) => { if (isAbortError(err)) throw err; return []; }),
      loadIndustryProfiles().catch(() => null)
    ]);
    if (!settingsTicket.isCurrent()) return;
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
      <label class="field">Múi giờ hiển thị<select name="timeZoneId" required>${staticOptionsHtml(TIMEZONE_OPTIONS, s.timeZoneId || "Asia/Ho_Chi_Minh")}</select>${fieldErrorSlot("timeZoneId")}</label>
      <label class="field">Tiền tệ mặc định<select name="defaultCurrencyCode" required>${currencyOptionsHtml(s.defaultCurrencyCode || getDefaultCurrencyCode())}</select>${fieldErrorSlot("defaultCurrencyCode")}</label>
      <label class="field">Bán kính GPS hợp lệ mặc định (m)<input name="gpsRadiusMeters" type="number" min="0" value="${s.gpsRadiusMeters ?? 200}" required>${fieldErrorSlot("gpsRadiusMeters")}</label>
      <label class="field">Sai số GPS kênh GT (m)<input name="gtGpsRadiusMeters" type="number" min="0" value="${s.gtGpsRadiusMeters ?? ""}" placeholder="Mặc định theo cấu hình chung">${fieldErrorSlot("gtGpsRadiusMeters")}</label>
      <label class="field">Sai số GPS kênh MT (m)<input name="mtGpsRadiusMeters" type="number" min="0" value="${s.mtGpsRadiusMeters ?? ""}" placeholder="Mặc định theo cấu hình chung">${fieldErrorSlot("mtGpsRadiusMeters")}</label>
      <label class="field">Thời gian viếng thăm tối thiểu (phút)<input name="minTimeVisitMinutes" type="number" min="0" value="${s.minTimeVisitMinutes ?? 0}" required>${fieldErrorSlot("minTimeVisitMinutes")}</label>
      <label class="field">Số ngày công tác tối đa / tháng<input name="maxBusinessTripDaysPerMonth" type="number" min="0" max="31" value="${s.maxBusinessTripDaysPerMonth ?? 10}" required>${fieldErrorSlot("maxBusinessTripDaysPerMonth")}</label>
      <label class="field">Ngày khóa lịch công tác hàng tháng (1-28)<input name="workPlanLockDayOfMonth" type="number" min="1" max="28" value="${s.workPlanLockDayOfMonth ?? 8}" required>${fieldErrorSlot("workPlanLockDayOfMonth")}</label>
      <label class="field">Phiên bản app tối thiểu<input name="minAppVersion" value="${escapeHtml(s.minAppVersion || "")}" placeholder="vd: 26.3.138"></label>
      <label class="field">Trường điểm bán được sửa trên di động<input name="editableOutletFieldsJson" value="${escapeHtml(s.editableOutletFieldsJson || "[]")}">${fieldErrorSlot("editableOutletFieldsJson")}</label>
      <div class="field full">
        <div class="settings-divider">
          <div>
            <strong>Quy tắc đơn hàng sell-out &amp; chốt kỳ doanh số</strong>
            <small class="field-hint">Tự động hủy đơn sell-out quá hạn không xác nhận (trả lại tồn kho giữ chỗ) và đẩy doanh số sau mốc chốt sang kỳ tháng tiếp theo.</small>
          </div>
          <button class="button button-small" id="btn-run-autocancel" type="button" ${permAttr("orders", "update")} data-write-action>⏱ Quét hủy đơn quá hạn ngay</button>
        </div>
      </div>
      <label class="field">Tự động hủy đơn sell-out nếu không xác nhận sau (giờ, 0 = tắt)<input name="sellOutAutoCancelHours" type="number" min="0" max="720" value="${s.sellOutAutoCancelHours ?? 48}" required>${fieldErrorSlot("sellOutAutoCancelHours")}</label>
      <label class="field">Thời hạn giao bù tối đa sau xuất kho (giờ, 0 = tắt)<input name="sellOutPartialDeliveryMaxHours" type="number" min="0" max="720" value="${s.sellOutPartialDeliveryMaxHours ?? 48}" required>${fieldErrorSlot("sellOutPartialDeliveryMaxHours")}</label>
      <label class="field">Mốc xét hiệu lực CTKM sell-out<select name="promoEvaluationDateMode"><option value="CreatedAt" ${s.promoEvaluationDateMode !== "SubmittedAt" ? "selected" : ""}>Theo ngày tạo đơn (giữ KM cho nhân viên)</option><option value="SubmittedAt" ${s.promoEvaluationDateMode === "SubmittedAt" ? "selected" : ""}>Theo ngày gửi duyệt (chống giữ suất)</option></select></label>
      <label class="field">Thời hạn giữ CTKM đơn nháp (giờ, 0 = không giới hạn)<input name="sellOutDraftPromoHoldHours" type="number" min="0" max="720" value="${s.sellOutDraftPromoHoldHours ?? 24}" required>${fieldErrorSlot("sellOutDraftPromoHoldHours")}</label>
      <label class="field">Ngày chốt kỳ doanh số (0 = ngày cuối tháng, 1-28)<input name="salesPeriodCutoffDay" type="number" min="0" max="28" value="${s.salesPeriodCutoffDay ?? 0}" required>${fieldErrorSlot("salesPeriodCutoffDay")}</label>
      <label class="field">Giờ chốt kỳ doanh số (0-24h, quá giờ này tính sang kỳ sau)<input name="salesPeriodCutoffHour" type="number" min="0" max="24" value="${s.salesPeriodCutoffHour ?? 24}" required>${fieldErrorSlot("salesPeriodCutoffHour")}</label>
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
    </div><div class="form-error" id="settings-error" data-error-summary style="margin-top:12px"></div><div class="modal-actions"><button class="button button-primary" type="submit" ${permAttr("settings", "update")} data-write-action>Lưu cấu hình công ty</button></div></form>
    <div class="panel" style="margin-top:18px" id="company-modules-panel">
      <div class="panel-header">
        <div>
          <h2>Phân hệ &amp; gói tính năng đang bật cho công ty</h2>
          <div class="panel-subtitle">Tùy biến các phân hệ nghiệp vụ riêng cho công ty này (tự động đồng bộ lô/FEFO, tồn tối thiểu/tối đa và menu giao diện).</div>
        </div>
        <button class="button button-primary button-small" id="btn-manage-own-modules" type="button" ${permAttr("settings", "update")} data-write-action>⚙ Cấu hình gói &amp; phân hệ</button>
      </div>
      <div id="company-modules-summary" style="font-size:13px;color:var(--muted)"></div>
    </div>
    <div class="panel" style="margin-top:18px" id="sellout-workflow-panel">
      <div class="panel-header">
        <div>
          <h2>Cấu hình quy trình &amp; phân quyền từng bước đơn hàng sell-out</h2>
          <div class="panel-subtitle">Quản trị viên tùy biến nhóm quyền, phạm vi áp dụng, chặn tự duyệt, cho phép trả đơn hoặc hủy đơn tại mỗi bước.</div>
        </div>
        <button class="button button-primary button-small" id="btn-save-sellout-wf" type="button" ${permAttr("settings", "update")} data-write-action>Lưu quy trình sell-out</button>
      </div>
      <div id="sellout-wf-region" class="table-wrap">${loadingPanel()}</div>
    </div>
    <div class="panel" style="margin-top:18px" id="currencies-panel">
      <div class="panel-header">
        <div>
          <h2>Cấu hình đa tiền tệ</h2>
          <div class="panel-subtitle">Khai báo các đồng tiền được phép giao dịch trong công ty (không tự quy đổi tỷ giá).</div>
        </div>
        <button class="button button-primary button-small" id="btn-add-currency" type="button" ${permAttr("settings", "update")} data-write-action>＋ Thêm tiền tệ</button>
      </div>
      <div id="currencies-table-region"></div>
    </div>`;

    bindLogoPicker($("#settings-logo-section"), (val) => {
      applyCompanyLogoDisplays({ ...(activeCompany || {}), logoUrl: val }, false);
    });
    bindThemeControls($("#settings-theme-section"), (draft) => {
      applyThemeConfig(draft, state.companyId, false);
    });
    $("#btn-run-autocancel")?.addEventListener("click", (ev) => actionGuard.run("auto-cancel", async () => {
      try {
        const res = await api("/api/dms/orders/auto-cancel-expired", { method: "POST" });
        toast(`Đã quét và tự động hủy ${res?.cancelledCount ?? 0} đơn Sell-out quá hạn.`, "success");
      } catch (err) { if (!isAbortError(err)) toast(err.message, "error"); }
    }, ev.currentTarget));

    const renderCurrenciesTable = () => {
      renderDataTable($("#currencies-table-region"), {
        rows: state.currencies,
        disableSearch: true,
        columns: [
          ["code", "Mã tiền tệ"], ["name", "Tên tiền tệ"], ["symbol", "Ký hiệu"],
          ["decimalPlaces", "Số lẻ thập phân"], ["isDefault", "Mặc định"], ["isActive", "Trạng thái"], ["displayOrder", "Thứ tự"]
        ],
        actions: (r) => canUpdateSettings ? [
          { id: "edit-cur", label: "Sửa" },
          ...(!r.isDefault ? [{ id: "del-cur", label: "Xóa", danger: true }] : [])
        ] : []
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
        <label class="field">Mã tiền tệ (ISO 4217) *<select name="code" id="cf-code" ${isEdit ? "disabled" : "required"}>${presets.map((p) => `<option value="${p.code}" ${initialCode === p.code ? "selected" : ""}>${p.code} — ${p.name} (${p.symbol})</option>`).join("")}</select>${fieldErrorSlot("code")}</label>
        <label class="field">Tên tiền tệ *<input name="name" id="cf-name" value="${escapeHtml(row?.name || preset.name)}" required>${fieldErrorSlot("name")}</label>
        <label class="field">Ký hiệu<input name="symbol" id="cf-sym" value="${escapeHtml(row?.symbol || preset.symbol)}" maxlength="10">${fieldErrorSlot("symbol")}</label>
        <label class="field">Số chữ số thập phân *<select name="decimalPlaces" id="cf-dec">${[0, 1, 2, 3, 4].map((d) => `<option value="${d}" ${(row?.decimalPlaces ?? preset.decimalPlaces) === d ? "selected" : ""}>${d}</option>`).join("")}</select></label>
        <label class="field">Thứ tự hiển thị<input name="displayOrder" type="number" min="1" value="${escapeHtml(row?.displayOrder ?? (state.currencies.length + 1))}"></label>
        <div class="field full"><div class="switch-grid">
          <label class="switch-card${isLockedDefault ? " is-disabled" : ""}"><input type="checkbox" name="isDefault" ${row?.isDefault ? "checked" : ""} ${isLockedDefault ? "disabled" : ""}><div><strong>Đặt làm tiền tệ mặc định</strong>${isLockedDefault ? "<small>Hãy chọn tiền tệ khác làm mặc định nếu muốn thay đổi.</small>" : ""}</div></label>
          <label class="switch-card${isLockedDefault ? " is-disabled" : ""}"><input type="checkbox" name="isActive" ${row?.isActive !== false ? "checked" : ""} ${isLockedDefault ? "disabled" : ""}><div><strong>Cho phép sử dụng</strong></div></label>
        </div></div>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Lưu tiền tệ</button></div></form>`);
      $("#cf-code")?.addEventListener("change", (ev) => {
        const picked = presets.find((p) => p.code === ev.target.value);
        if (picked) {
          $("#cf-name").value = picked.name;
          $("#cf-sym").value = picked.symbol;
          $("#cf-dec").value = String(picked.decimalPlaces);
        }
      });
      $("#curr-form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        actionGuard.run("save-currency", async () => {
        clearFieldErrors(f);
        showErrorSummary(f);
        if (!String(f.name.value || "").trim()) {
          const errors = { name: t("Vui lòng nhập tên tiền tệ.") };
          showFieldErrors(f, errors);
          showErrorSummary(f, errors);
          return;
        }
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
        } catch (err) { showFormError(f, err); }
        }, f.querySelector('button[type="submit"]'));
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
        await actionGuard.run(`del-cur:${btnEl.dataset.id}`, async () => {
          try {
            await api(`/api/dms/currencies/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" });
            if (!(await reloadWorkspaceContext())) return;
            toast("Đã xóa tiền tệ.", "success");
            renderCompanySettings(content);
          } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
        }, btnEl);
      }
    });

    $("#settings-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const f = ev.currentTarget;
      actionGuard.run("save-settings", async () => {
      clearFieldErrors(f);
      showErrorSummary(f);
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
      const errors = validateCompanySettingsInput(body);
      if (Object.keys(errors).length) {
        showFieldErrors(f, errors);
        showErrorSummary(f, errors);
        return;
      }
      try {
        state.companySettings = await api("/api/dms/company-settings", { method: "PUT", body });
        invalidateMasterDataSchema();
        if (!(await reloadWorkspaceContext())) return;
        document.dispatchEvent(new CustomEvent("yourdms:modules-changed"));
        applyCompanyThemeFromSettings(state.companySettings, state.companyId);
        toast("Đã lưu cấu hình & theme công ty.", "success");
        renderCompanySettings(content);
      } catch (e) { showFormError(f, e); }
      }, f.querySelector('button[type="submit"]'));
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
        <tbody>${steps.map((st, idx) => `<tr data-step-code="${escapeHtml(st.stepCode)}" data-from-status="${escapeHtml(st.fromStatusCode || "")}" data-to-status="${escapeHtml(st.toStatusCode || "")}">
          <td>${st.sequenceOrder}</td>
          <td class="field"><input class="wf-name" value="${escapeHtml(st.stepName || "")}" maxlength="150" style="min-width:190px" aria-label="${escapeHtml(t("Tên bước"))}">${fieldErrorSlot(`steps[${idx}].stepName`)}</td>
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

    // Phase 3i (việc dồn 3d): lỗi tải quy trình hiện khung lỗi kèm "Thử lại" (trước đây bị nuốt thành bảng rỗng).
    const loadWorkflowSteps = async () => {
      const loadTicket = beginViewLoad(content, "loadWorkflowSteps");
      try {
        loadedSteps = normalizeArray(await api("/api/dms/order-workflow-steps", { signal: loadTicket.signal }));
        if (!loadTicket.isCurrent()) return;
        renderWorkflowStepsTable(loadedSteps);
      } catch (wfErr) {
        if (!loadTicket.isCurrent()) return;
        if (Number(wfErr?.status) === 409) {
          if (wfRegion) wfRegion.innerHTML = `<div class="empty-state">${escapeHtml(t("Công ty chưa bật phân hệ đơn sell-out nên chưa có quy trình để cấu hình."))}</div>`;
          return;
        }
        showLoadError(wfRegion, wfErr, loadWorkflowSteps);
      }
    };
    await loadWorkflowSteps();
    if (!settingsTicket.isCurrent()) return;

    $("#btn-save-sellout-wf")?.addEventListener("click", (ev) => actionGuard.run("save-workflow", async () => {
      const rows = $$("#sellout-wf-region tbody tr");
      if (!rows.length) {
        toast("Chưa có bước quy trình nào để lưu.", "warning");
        return;
      }
      clearFieldErrors(wfRegion);
      const typedSteps = rows.map((tr) => ({ stepName: tr.querySelector(".wf-name")?.value || "" }));
      const stepErrors = validateWorkflowSteps(typedSteps);
      if (Object.keys(stepErrors).length) {
        showFieldErrors(wfRegion, stepErrors);
        toast("Vui lòng kiểm tra tên các bước được đánh dấu.", "error");
        return;
      }
      const stepsPayload = rows.map((tr) => {
        const orig = loadedSteps.find((x) => x.stepCode === tr.dataset.stepCode) || {};
        return {
          stepCode: tr.dataset.stepCode,
          stepName: tr.querySelector(".wf-name")?.value?.trim(),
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
        if (!isViewActive(content)) return;
        renderWorkflowStepsTable(loadedSteps);
        toast("Đã lưu cấu hình quy trình & quyền từng bước Sell-out.", "success");
      } catch (err) {
        if (isAbortError(err)) return;
        if (!applyApiFieldErrors(wfRegion, err)) toast(err.message, "error");
      }
    }, ev.currentTarget));
  } catch (e) {
    if (!settingsTicket.isCurrent()) return;
    showLoadError(region, e, () => renderCompanySettings(content));
  }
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
  // Phase 3i: state riêng của màn trường tùy chỉnh (entity đang xem, trang, tìm kiếm, thùng rác).
  const view = getViewState("custom-fields", { filters: { cfEntity: "product", showDeleted: false } });
  if (!CUSTOM_FIELD_ENTITY_OPTIONS.some((x) => x.value === view.filters.cfEntity)) view.filters = { ...view.filters, cfEntity: "product" };
  const actionGuard = createActionGuard();
  region.innerHTML = `<div class="panel" id="cf-visibility-panel">${loadingPanel()}</div><div id="cf-table-region" style="margin-top:18px">${loadingPanel()}</div>`;
  const visibilityPanel = $("#cf-visibility-panel");
  const tableRegion = $("#cf-table-region");

  async function loadCustomFields() {
    const loadTicket = beginViewLoad(content, "loadCustomFields");
    try {
      const entity = view.filters.cfEntity;
      const params = buildListQuery(view, { entity });
      const [res, schema] = await Promise.all([
        api(withDeletedQuery(`/api/dms/custom-fields?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }),
        loadMasterDataSchema(entity, { signal: loadTicket.signal })
      ]);
      if (!loadTicket.isCurrent()) return;
      view.rows = normalizeArray(res);
      view.total = Number(res?.total ?? view.rows.length);
      const hideable = normalizeArray(schema.standardFields).filter((f) => f.hideable);
      visibilityPanel.innerHTML = `<div class="panel-header"><div><h2>${escapeHtml(t("Trường chuẩn hiển thị"))} · ${escapeHtml(t(entityLabels[entity]))}</h2><div class="panel-subtitle">${escapeHtml(t("Ngành hiện tại"))}: <strong>${escapeHtml(schema.industryProfile?.name || schema.industryProfile?.code || "—")}</strong>. ${escapeHtml(t("Bỏ chọn để ẩn trường không dùng cho ngành của công ty. Ẩn trên giao diện không thay đổi dữ liệu đã lưu."))}</div></div>
        ${canManage ? `<button class="button button-small" id="btn-save-visibility" type="button" ${permAttr("settings", "update")} data-write-action>${escapeHtml(t("Lưu hiện/ẩn trường"))}</button>` : ""}</div>
        <div class="switch-grid">${hideable.map((f) => `<label class="switch-card"><input type="checkbox" name="cf-visible" value="${escapeHtml(f.key)}" ${f.visible !== false ? "checked" : ""} ${canManage ? "" : "disabled"}><div><strong>${escapeHtml(t(f.label || f.key))}</strong></div></label>`).join("") || `<div class="empty-state">${escapeHtml(t("Entity này không có trường chuẩn ẩn được."))}</div>`}</div>`;
      $("#btn-save-visibility")?.addEventListener("click", (ev) => actionGuard.run("save-visibility", async () => {
        const fields = Object.fromEntries([...visibilityPanel.querySelectorAll('input[name="cf-visible"]')].map((x) => [x.value, x.checked]));
        try {
          await api("/api/dms/master-data/field-visibility", { method: "PUT", body: { entity, fields } });
          invalidateMasterDataSchema();
          toast("Đã lưu hiện/ẩn trường chuẩn.", "success");
          loadCustomFields();
        } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
      }, ev.currentTarget));

      renderDataTable(tableRegion, {
        rows: view.rows, viewState: view, permResource: "settings",
        search: view.search, paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; loadCustomFields(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadCustomFields(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadCustomFields(); },
        toolbarHtml: `<select id="cf-entity" class="filter-control" aria-label="${escapeHtml(t("Áp dụng cho"))}">${CUSTOM_FIELD_ENTITY_OPTIONS.map((o) => `<option value="${o.value}" ${entity === o.value ? "selected" : ""}>${escapeHtml(t(o.label))}</option>`).join("")}</select>${canManage ? `<button class="button button-primary" id="btn-create-cf" type="button" ${permAttr("settings", "update")} data-write-action>＋ ${escapeHtml(t("Thêm trường tùy chỉnh"))}</button>` : ""}`,
        columns: [
          ["key", "Mã trường"], ["label", "Nhãn"],
          ["dataType", "Kiểu dữ liệu", (r) => escapeHtml(t(typeLabels[r.dataType] || r.dataType || "—"))],
          ["options", "Lựa chọn", (r) => escapeHtml(normalizeArray(r.options).join(", ") || "—")],
          ["isRequired", "Bắt buộc"], ["showInList", "Hiện trên bảng"], ["isActive", "Đang dùng"],
          ["source", "Nguồn", (r) => escapeHtml(t(r.source === "profile" ? "Theo ngành" : "Công ty thêm"))]
        ],
        actions: () => canManage ? [{ id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }] : [],
        bulkDeleteUrl: canManage ? "/api/dms/custom-fields" : "",
        ...trashFilterOptions("custom-fields", loadCustomFields, "settings", view)
      });
      $("#cf-entity")?.addEventListener("change", (e) => { view.filters = { ...view.filters, cfEntity: e.target.value }; view.pageNumber = 1; loadCustomFields(); });
      $("#btn-create-cf")?.addEventListener("click", () => openCustomFieldForm());
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      // Fail-closed: không có schema thì không hiển thị cấu hình trường.
      visibilityPanel.innerHTML = "";
      showLoadError(tableRegion, e, loadCustomFields);
    }
  }

  function openCustomFieldForm(row = null) {
    const isEdit = Boolean(row);
    const entity = row?.entity || view.filters.cfEntity;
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
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Lưu</button></div></form>`, true);
    const syncOptions = () => {
      const type = $("#cf-type")?.value || dataType;
      const wrap = $("#cf-options-wrap");
      if (wrap) wrap.hidden = !["select", "multiselect"].includes(type);
    };
    $("#cf-type")?.addEventListener("change", syncOptions);
    syncOptions();
    $("#cf-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const f = ev.currentTarget;
      actionGuard.run("save-custom-field", async () => {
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
        if (isAbortError(e)) return;
        $("#modal-error").textContent = applyApiFieldErrors(f, e) ? t("Vui lòng kiểm tra các trường được đánh dấu.") : e.message;
      }
      }, f.querySelector('button[type="submit"]'));
    });
  }

  tableRegion.addEventListener("click", async (ev) => {
    const btnEl = ev.target.closest("[data-row-action]");
    if (!btnEl) return;
    const row = normalizeArray(view.rows).find((x) => String(x.id) === String(btnEl.dataset.id));
    if (btnEl.dataset.rowAction === "edit" && row) return openCustomFieldForm(row);
    if (btnEl.dataset.rowAction === "delete") {
      if (!confirm(t("Xóa trường tùy chỉnh này? Dữ liệu đã nhập được giữ lại và khôi phục được từ thùng rác."))) return;
      await actionGuard.run(`delete:${btnEl.dataset.id}`, async () => {
        try {
          await api(`/api/dms/custom-fields/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" });
          invalidateMasterDataSchema();
          toast("Đã xóa trường tùy chỉnh.", "success");
          loadCustomFields();
        } catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
      }, btnEl);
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
  // Phase 3i: state riêng; nút ghi khai báo quyền roles:* (ẩn ở chế độ tập đoàn qua permission guard).
  const view = getViewState("roles", { filters: { showDeleted: false } });
  const actionGuard = createActionGuard();
  content.innerHTML = `${pageHeading("Vai trò & phân quyền động", "Tạo vai trò theo kênh (GT/MT/dùng chung), cây cha–con và chọn quyền thấy menu / xem / tạo / sửa / xóa / khôi phục / duyệt / xuất.", `${hasPermission("roles", "update") ? `<button class="button" id="btn-assign-role" type="button" ${permAttr("roles", "update")} data-write-action>Gán vai trò cho người dùng</button>` : ""}${hasPermission("roles", "create") ? `<button class="button button-primary" id="btn-create-role" type="button" ${permAttr("roles", "create")} data-write-action>＋ Tạo vai trò</button>` : ""}`)}<div id="role-region">${loadingPanel()}</div>`;
  const region = $("#role-region");
  const roleRows = () => normalizeArray(view.rows);

  const drawRoles = () => renderDataTable(region, {
    rows: roleRows(), viewState: view, permResource: "roles",
    search: view.search, onSearch: (v, cb) => { view.search = v; drawRoles(); cb(); },
    columns: [["code", "Mã vai trò"], ["name", "Tên vai trò"], ["channel", "Kênh"], ["hierarchyLevel", "Cấp"], ["permissions", "Số quyền chức năng", (r) => `${(r.permissions || []).length} phân hệ`]],
    actions: [{ id: "edit", label: "Sửa & phân quyền" }, { id: "delete", label: "Xóa", danger: true }],
    bulkDeleteUrl: "/api/dms/roles",
    ...trashFilterOptions("roles", load, "roles", view)
  });
  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const rows = normalizeArray(await api(withDeletedQuery("/api/dms/roles", Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }));
      if (!loadTicket.isCurrent()) return;
      view.rows = rows;
      drawRoles();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }

  function openRoleForm(row = null) {
    const isEdit = Boolean(row);
    const permMap = new Map((row?.permissions || []).map((p) => [p.resource, p]));
    showModal(isEdit ? `Sửa vai trò: ${row.name}` : "Tạo vai trò động", "Chọn quyền hiển thị menu và thao tác (bao gồm xem thùng rác & khôi phục dữ liệu đã xóa) theo từng chức năng.", `<form id="role-form"><div class="form-grid">
      <label class="field">Mã vai trò *<input name="code" value="${escapeHtml(row?.code || "")}" required maxlength="50">${fieldErrorSlot("code")}</label>
      <label class="field">Tên vai trò *<input name="name" value="${escapeHtml(row?.name || "")}" required maxlength="150">${fieldErrorSlot("name")}</label>
      <label class="field">Kênh áp dụng *<select name="channel"><option value="GT" ${row?.channel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${row?.channel === "MT" ? "selected" : ""}>MT</option><option value="Shared" ${(!row || row.channel === "Shared") ? "selected" : ""}>Dùng chung (GT &amp; MT)</option></select>${fieldErrorSlot("channel")}</label>
      <label class="field">Vai trò cấp cha<select name="parentRoleId">${selectOptionsHtml(roleRows().filter((r) => r.id !== row?.id), row?.parentRoleId, "Không có (cấp cao nhất)")}</select>${fieldErrorSlot("parentRoleId")}</label>
    </div>
    ${renderPermissionMatrixTable(permMap, "role-perm-matrix", { defaultSeeFromView: true })}
    <div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Lưu vai trò</button></div></form>`, true);

    bindPermissionMatrixHelpers($("#role-perm-matrix"));
    $("#role-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      actionGuard.run("save-role", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const permissions = collectPermissionMatrixRows($("#role-perm-matrix"), { includeEmpty: false });
        const body = { code: String(fd.get("code") || "").trim(), name: String(fd.get("name") || "").trim(), channel: fd.get("channel"), parentRoleId: fd.get("parentRoleId") || null, permissions };
        const errors = {};
        if (!body.code) errors.code = t("Vui lòng nhập mã vai trò.");
        if (!body.name) errors.name = t("Vui lòng nhập tên vai trò.");
        if (Object.keys(errors).length) {
          showFieldErrors(form, errors);
          showErrorSummary(form, errors);
          return;
        }
        try {
          await api(isEdit ? `/api/dms/roles/${encodeURIComponent(row.id)}` : "/api/dms/roles", { method: isEdit ? "PUT" : "POST", body });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã lưu vai trò.", "success"); load();
        } catch (e) { showFormError(form, e); }
      }, form.querySelector('button[type="submit"]'));
    });
  }

  $("#btn-create-role")?.addEventListener("click", () => openRoleForm());
  $("#btn-assign-role")?.addEventListener("click", () => {
    showModal("Gán vai trò động cho người dùng", "Nhập mã tài khoản người dùng và chọn vai trò trong công ty.", `<form id="ar-form"><div class="form-grid">
      <label class="field full">Mã tài khoản người dùng *<input name="userId" required placeholder="Nhập mã tài khoản người dùng">${fieldErrorSlot("userId")}</label>
      <label class="field full">Vai trò *<select name="roleId" required>${selectOptionsHtml(roleRows(), "", "Chọn vai trò", "id", (r) => `${r.name} (${r.code} · ${r.channel})`)}</select>${fieldErrorSlot("roleId")}</label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Gán vai trò</button></div></form>`);
    $("#ar-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      actionGuard.run("assign-role", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const body = { userId: String(fd.get("userId") || "").trim(), roleId: fd.get("roleId") };
        const errors = {};
        if (!body.userId) errors.userId = t("Vui lòng nhập mã tài khoản người dùng.");
        if (!body.roleId) errors.roleId = t("Vui lòng chọn vai trò.");
        if (Object.keys(errors).length) {
          showFieldErrors(form, errors);
          showErrorSummary(form, errors);
          return;
        }
        try { await api("/api/dms/roles/assign", { method: "POST", body }); closeModal(); toast("Đã gán vai trò.", "success"); }
        catch (e) { showFormError(form, e); }
      }, form.querySelector('button[type="submit"]'));
    });
  });

  region.addEventListener("click", async (ev) => {
    const btnEl = ev.target.closest("[data-row-action]");
    if (!btnEl) return;
    const row = roleRows().find((x) => String(x.id) === String(btnEl.dataset.id));
    if (btnEl.dataset.rowAction === "edit" && row) return openRoleForm(row);
    if (btnEl.dataset.rowAction === "delete") {
      if (!confirm(t("Xóa vai trò này?"))) return;
      await actionGuard.run(`delete:${btnEl.dataset.id}`, async () => {
        try { await api(`/api/dms/roles/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa vai trò.", "success"); load(); }
        catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
      }, btnEl);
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
  // Phase 3i: state riêng của danh mục ngành.
  const view = getViewState("industry-profiles", { filters: { showDeleted: false } });

  async function loadIndustryProfilesAdmin() {
    const loadTicket = beginViewLoad(content, "loadIndustryProfilesAdmin");
    try {
      const params = buildListQuery(view);
      const [res, metaRes] = await Promise.all([
        api(withDeletedQuery(`/api/platform/industry-profiles?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }),
        meta ? Promise.resolve(meta) : api("/api/platform/industry-profiles/meta", { signal: loadTicket.signal })
      ]);
      if (!loadTicket.isCurrent()) return;
      meta = metaRes;
      view.rows = normalizeArray(res);
      view.total = Number(res?.total ?? view.rows.length);
      renderDataTable(region, {
        rows: view.rows, viewState: view, search: view.search, paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; loadIndustryProfilesAdmin(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadIndustryProfilesAdmin(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadIndustryProfilesAdmin(); },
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
        ...trashFilterOptions("industry-profiles", loadIndustryProfilesAdmin, "", view)
      });
      $("#btn-create-industry")?.addEventListener("click", () => openIndustryProfileForm());
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadIndustryProfilesAdmin);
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
    const row = normalizeArray(view.rows).find((x) => String(x.id) === String(btnEl.dataset.id));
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
    // Phase 3i: state riêng (tìm kiếm, thùng rác); lỗi tải danh sách công ty hiện khung lỗi kèm "Thử lại" thay vì bảng rỗng.
    const view = getViewState("companies", { filters: { showDeleted: false } });
    const actionGuard = createActionGuard();
    const loadTicket = beginViewLoad(content, "loadCompanies");
    let rows = [];
    let groups = [];
    try {
      [rows, groups] = await Promise.all([
        api(withDeletedQuery("/api/platform/companies", Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }).then(normalizeArray),
        // Tài khoản công ty con không xem được tập đoàn: coi như không có tập đoàn.
        api("/api/platform/company-groups", { signal: loadTicket.signal }).then(normalizeArray).catch((err) => { if (isAbortError(err)) throw err; return []; })
      ]);
      if (!loadTicket.isCurrent()) return;
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, () => renderCompaniesAndGroups(content));
      return;
    }
    view.rows = rows;
    const groupMap = new Map(groups.map((g) => [String(g.id), g]));

    const drawCompanies = () => {
      renderDataTable(region, {
        rows: view.rows,
        viewState: view,
        search: view.search,
        onSearch: (v, cb) => { view.search = v; drawCompanies(); cb(); },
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
        ...trashFilterOptions("companies", async () => { if (!(await reloadWorkspaceContext())) return; renderCompaniesAndGroups(content); }, "", view)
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
        <label class="field">Mã công ty *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "disabled" : "required"}>${fieldErrorSlot("code")}</label>
        <label class="field">Tên công ty *<input name="name" value="${escapeHtml(row?.name || "")}" required>${fieldErrorSlot("name")}</label>
        ${isPlat ? `<label class="field">Tập đoàn<select name="companyGroupId">${selectOptionsHtml(groups, row?.companyGroupId || "", "Công ty độc lập")}</select>${fieldErrorSlot("companyGroupId")}</label>` : ""}
        ${!isEdit ? `<label class="field">Tiền tệ mặc định *<select name="defaultCurrencyCode" required>${CURRENCY_PRESETS.map((p) => `<option value="${p.code}">${p.code} — ${escapeHtml(p.name)} (${p.symbol})</option>`).join("")}</select></label>` : ""}
        <label class="field">Mã số thuế<input name="taxNumber" value="${escapeHtml(row?.taxNumber || "")}">${fieldErrorSlot("taxNumber")}</label>
        <label class="field">Địa chỉ<input name="address" value="${escapeHtml(row?.address || "")}">${fieldErrorSlot("address")}</label>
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
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>${isEdit ? "Lưu thay đổi" : "Tạo công ty"}</button></div></form>`, true);
      bindLogoPicker($("#comp-logo-picker"));
      const modCtrl = bindCompanyModuleSelector($("#comp-form"), { modules, presets });
      $("#comp-form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        const form = ev.currentTarget;
        actionGuard.run("save-company", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const selectedModules = modules.length && modCtrl ? modCtrl.getSelectedKeys() : null;
        const requiredErrors = {};
        if (!isEdit && !String(fd.get("code") || "").trim()) requiredErrors.code = t("Vui lòng nhập mã công ty.");
        if (!String(fd.get("name") || "").trim()) requiredErrors.name = t("Vui lòng nhập tên công ty.");
        if (Object.keys(requiredErrors).length) {
          showFieldErrors(form, requiredErrors);
          showErrorSummary(form, requiredErrors);
          return;
        }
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
        } catch (e) { showFormError(form, e); }
        }, form.querySelector('button[type="submit"]'));
      });
    };

    $("#btn-create-comp")?.addEventListener("click", () => openCompanyModal(null));
    $("#btn-user-comp")?.addEventListener("click", () => {
      showModal("Cấp quyền người dùng truy cập nhiều công ty", "", `<form id="uc-form"><div class="form-grid">
        <label class="field full">Mã tài khoản người dùng *<input name="userId" required></label>
        <label class="field full">Công ty *<select name="companyId" required>${selectOptionsHtml(rows, "", "Chọn công ty")}</select></label>
        <div class="field full"><label class="switch-card"><input type="checkbox" name="isDefault"><div><strong>Đặt làm công ty mặc định</strong></div></label></div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu quyền</button></div></form>`);
      $("#uc-form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        actionGuard.run("user-access", async () => {
          try { await api("/api/platform/companies/user-access", { method: "PUT", body: { userId: f.userId.value, companyId: f.companyId.value, isDefault: f.isDefault.checked } }); closeModal(); toast("Đã cấp quyền đa công ty.", "success"); }
          catch (e) { showFormError(f, e); }
        }, f.querySelector('button[type="submit"]'));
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
        await actionGuard.run(`delete:${btnEl.dataset.id}`, async () => {
          try { await api(`/api/platform/companies/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa công ty.", "success"); if (!(await reloadWorkspaceContext())) return; renderCompaniesAndGroups(content); }
          catch (e) { if (!isAbortError(e)) toast(e.message, "error"); }
        }, btnEl);
      }
    });
  } else {
    const actionGuard = createActionGuard();
    const loadTicket = beginViewLoad(content, "loadCompanyGroups");
    // Chính sách tập đoàn: BE chỉ cho quản trị nền tảng hoặc quản trị thuộc đúng tập đoàn (fail-closed).
    const canManageGroupPolicy = (g) => isPlat || (isAdminUser() && Boolean(state.user?.userCompanyGroupId) && String(state.user.userCompanyGroupId) === String(g.id));
    let groups = [];
    let companies = [];
    try {
      [groups, companies] = await Promise.all([
        // Tài khoản công ty con không xem được tập đoàn: hiện thông báo cách ly bên dưới.
        api("/api/platform/company-groups", { signal: loadTicket.signal }).then(normalizeArray).catch((err) => { if (isAbortError(err)) throw err; return []; }),
        api("/api/platform/companies", { signal: loadTicket.signal }).then(normalizeArray)
      ]);
      if (!loadTicket.isCurrent()) return;
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, () => renderCompaniesAndGroups(content));
      return;
    }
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
              ${canManageGroupPolicy(g) ? `<button class="button button-small" data-group-policy="${escapeHtml(g.id)}" type="button">⚙ Chính sách tập đoàn</button>` : ""}
              <button class="button button-small button-primary" data-group-view="${escapeHtml(g.id)}" type="button">Xem dữ liệu toàn tập đoàn</button>
            </div>
          </article>`;
        }).join("")}</div>`
      : `<div class="panel"><div class="empty-state"><strong>Không có quyền xem tập đoàn</strong>Tài khoản công ty con được cách ly và không thấy cấu trúc tập đoàn.</div></div>`;

    region.addEventListener("click", async (ev) => {
      const policyBtn = ev.target.closest("[data-group-policy]");
      if (policyBtn) {
        const grp = groups.find((x) => String(x.id) === String(policyBtn.dataset.groupPolicy));
        if (!grp || !canManageGroupPolicy(grp)) return;
        const subsCount = companies.filter((c) => String(c.companyGroupId) === String(grp.id)).length;
        showModal(`Chính sách mặc định tập đoàn: ${grp.name}`, "Thiết lập thời gian tự hủy đơn Sell-out nếu chưa xác nhận và mốc chốt kỳ doanh số cho toàn tập đoàn.", `<form id="grp-policy-form" data-allow-in-group><div class="form-grid">
          <label class="field">Tự động hủy Sell-out sau (giờ, 0 = tắt)<input name="sellOutAutoCancelHours" type="number" min="0" max="720" value="${grp.defaultSellOutAutoCancelHours ?? 48}" required></label>
          <label class="field">Ngày chốt kỳ doanh số (0 = cuối tháng, 1-28)<input name="salesPeriodCutoffDay" type="number" min="0" max="28" value="${grp.defaultSalesPeriodCutoffDay ?? 0}" required></label>
          <label class="field full">Giờ chốt kỳ doanh số (0-24h, quá giờ sẽ tính sang kỳ tháng sau)<input name="salesPeriodCutoffHour" type="number" min="0" max="24" value="${grp.defaultSalesPeriodCutoffHour ?? 24}" required></label>
          <div class="field full"><div class="switch-grid"><label class="switch-card"><input type="checkbox" name="applyToSubsidiaries" checked><div><strong>Áp dụng đồng loạt xuống ${subsCount} công ty con</strong><small>Cập nhật ngay cấu hình hiện tại của các công ty con trực thuộc</small></div></label></div></div>
        </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Lưu chính sách tập đoàn</button></div></form>`, true);
        $("#grp-policy-form").addEventListener("submit", (subEv) => {
          subEv.preventDefault();
          const pf = subEv.currentTarget;
          actionGuard.run("group-policy", async () => {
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
          } catch (err) { showFormError(pf, err); }
          }, pf.querySelector('button[type="submit"]'));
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
      showModal("Tạo tập đoàn", "", `<form id="grp-form" data-allow-in-group><div class="form-grid"><label class="field">Mã tập đoàn *<input name="code" required>${fieldErrorSlot("code")}</label><label class="field">Tên tập đoàn *<input name="name" required>${fieldErrorSlot("name")}</label></div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>Lưu</button></div></form>`);
      $("#grp-form").addEventListener("submit", (ev) => {
        ev.preventDefault();
        const form = ev.currentTarget;
        actionGuard.run("create-group", async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          try { await api("/api/platform/company-groups", { method: "POST", body: Object.fromEntries(new FormData(form)) }); closeModal(); toast("Đã tạo tập đoàn.", "success"); if (!(await reloadWorkspaceContext())) return; renderCompaniesAndGroups(content); }
          catch (e) { showFormError(form, e); }
        }, form.querySelector('button[type="submit"]'));
      });
    });
  }
}

// 9. USERS & QUYỀN TRUY CẬP WEB FE
async function renderUsersPage(content) {
  setBreadcrumbs("Người dùng");
  // Phase 3i: BE /api/auth/users chỉ cho quản trị; tài khoản khác thấy thông báo thay vì trang trắng (fail-closed).
  if (!isAdminUser()) {
    content.innerHTML = `${pageHeading("Người dùng & phân quyền Web FE", "")}${accessDeniedHtml("Chỉ quản trị viên được quản lý người dùng.")}`;
    return;
  }
  const view = getViewState("users");
  const actionGuard = createActionGuard();
  content.innerHTML = `${pageHeading("Người dùng & phân quyền Web FE", "Cấu hình quyền truy cập giao diện Web (FE), gán vai trò và phân quyền thấy menu / thao tác theo từng phân hệ.", `<button class="button button-primary" id="btn-create-user" type="button" data-write-action>＋ Tạo người dùng</button>`)}<div id="user-region">${loadingPanel()}</div>`;
  const region = $("#user-region");
  const userRows = () => normalizeArray(view.rows);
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
          <label class="field">Tên đăng nhập (3-100 ký tự) *<input name="userName" minlength="3" maxlength="100" required>${fieldErrorSlot("userName")}</label>
          <label class="field">Mật khẩu (>=12 ký tự) *<input name="password" type="password" minlength="12" maxlength="256" required autocomplete="new-password">${fieldErrorSlot("password")}</label>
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
      <div class="form-error" id="modal-error" data-error-summary></div>
      <div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit" data-write-action>${isEdit ? "Lưu phân quyền" : "Tạo tài khoản"}</button></div></form>`, true);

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

    $("#usr-form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      actionGuard.run("save-user", async () => {
      clearFieldErrors(form);
      showErrorSummary(form);
      const fd = new FormData(form);
      if (!isEdit) {
        const errors = validateNewUserInput({ userName: fd.get("userName"), password: fd.get("password") });
        if (Object.keys(errors).length) {
          showFieldErrors(form, errors);
          showErrorSummary(form, errors);
          return;
        }
      }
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
              isActive: Boolean(form.querySelector("[name='isActive']")?.checked),
              canAccessWebPortal: Boolean(form.querySelector("[name='canAccessWebPortal']")?.checked),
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
              canAccessWebPortal: Boolean(form.querySelector("[name='canAccessWebPortal']")?.checked),
              roleIds,
              permissions: useCustomPerms ? collectPermissionMatrixRows(matrixEl, { includeEmpty: true }) : null
            }
          });
          toast("Đã tạo tài khoản và lưu phân quyền.", "success");
        }
        closeModal();
        await loadUsers();
      } catch (e) {
        showFormError(form, e);
      }
      }, form.querySelector('button[type="submit"]'));
    });
  }

  function drawUsers() {
    renderDataTable(region, {
      rows: userRows(),
      viewState: view,
      search: view.search,
      onSearch: (v, cb) => { view.search = v; drawUsers(); cb(); },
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
      // Chế độ tập đoàn chỉ xem: ẩn nút cấu hình quyền (popup vẫn tự chuyển chỉ xem nếu mở bằng cách khác).
      actions: [{ id: "edit-perms", label: "Cấu hình quyền", hidden: isGroupContext() }]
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
      view.rows = normalizeArray(usersRes);
      drawUsers();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadUsers);
    }
  }

  region.addEventListener("click", (ev) => {
    const btnEl = ev.target.closest("[data-row-action]");
    if (!btnEl) return;
    const row = userRows().find((x) => String(x.id) === String(btnEl.dataset.id));
    if (row && btnEl.dataset.rowAction === "edit-perms") {
      openUserModal(row);
    }
  });

  $("#btn-create-user")?.addEventListener("click", () => openUserModal(null));
  await loadUsers();
}

/** Phase 3i: kiểm tra tài khoản mới phía trình duyệt, cùng giới hạn với BE (tên 3-100 ký tự, mật khẩu 12-256 ký tự). */
export function validateNewUserInput({ userName = "", password = "" } = {}) {
  const errors = {};
  const name = String(userName || "").trim();
  if (name.length < 3 || name.length > 100) errors.userName = t("Tên đăng nhập phải từ 3 đến 100 ký tự.");
  const pass = String(password || "");
  if (pass.length < 12 || pass.length > 256) errors.password = t("Mật khẩu phải từ 12 đến 256 ký tự.");
  return errors;
}

/** Phase 3i: kiểm tra bộ lọc nhật ký kiểm toán: ngày bắt đầu không sau ngày kết thúc. */
export function validateAuditFilters(filters = {}) {
  const errors = {};
  if (filters.from && filters.to && String(filters.from) > String(filters.to)) errors.to = t("Đến ngày phải sau hoặc bằng Từ ngày.");
  return errors;
}

// 10. AUDIT LOGS (Fixed occurredAt column)
async function renderAuditPage(content) {
  setBreadcrumbs("Nhật ký kiểm toán");
  // Phase 3i: BE yêu cầu audit:view; quản trị luôn xem được. Không đủ quyền thì báo rõ (fail-closed).
  if (!isAdminUser() && !hasPermission("audit", "view")) {
    content.innerHTML = `${pageHeading("Nhật ký kiểm toán", "")}${accessDeniedHtml("Bạn chưa được cấp quyền xem nhật ký kiểm toán.")}`;
    return;
  }
  const view = getViewState("audit-logs", { filters: { entityType: "", actor: "", from: "", to: "" } });
  content.innerHTML = `${pageHeading("Nhật ký kiểm toán", "Theo dõi thời gian, người dùng và giá trị cũ / mới của mọi thay đổi dữ liệu.")}<div id="audit-region">${loadingPanel()}</div>`;
  const region = $("#audit-region");

  async function load() {
    const loadTicket = beginViewLoad(content, "load");
    try {
      const { entityType, actor, from, to } = view.filters;
      const params = buildListQuery({ pageNumber: view.pageNumber, pageSize: view.pageSize }, { entityType, actor, from, to });
      const res = await api(`/api/audit?${params}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      const rows = normalizeArray(res);
      view.rows = rows;
      view.total = Number(res?.total ?? rows.length);
      // Phase 3i: phân trang chuẩn 50/100/200 (trước đây tự cộng trừ trang qua state dùng chung).
      renderDataTable(region, {
        rows, viewState: view, disableSearch: true, paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; load(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; load(); },
        toolbarHtml: `<form id="audit-filter-form" class="toolbar-form" data-allow-in-group novalidate>
          <select class="filter-control" data-filter="entityType" aria-label="${escapeHtml(t("Đối tượng"))}">${staticOptionsHtml(AUDIT_ENTITY_TYPES, view.filters.entityType || "", "Tất cả đối tượng")}</select>
          <input class="filter-control" data-filter="actor" placeholder="${escapeHtml(t("Người dùng"))}" aria-label="${escapeHtml(t("Người dùng"))}" value="${escapeHtml(view.filters.actor || "")}">
          <label class="field">${escapeHtml(t("Từ ngày"))}<input class="filter-control" data-filter="from" type="date" value="${escapeHtml(view.filters.from || "")}"></label>
          <label class="field">${escapeHtml(t("Đến ngày"))}<input class="filter-control" data-filter="to" type="date" value="${escapeHtml(view.filters.to || "")}">${fieldErrorSlot("to")}</label>
          <button class="button button-small" id="btn-audit-filter" type="submit">Lọc</button></form>`,
        columns: [
          ["occurredAt", "Thời gian"],
          ["actor", "Người dùng"],
          ["oldSummary", "Giá trị cũ", (r) => escapeHtml(formatAuditSideSummary(r.changesJson, "oldValue"))],
          ["newSummary", "Giá trị mới", (r) => escapeHtml(formatAuditSideSummary(r.changesJson, "newValue"))]
        ],
        actions: [{ id: "detail", label: "Chi tiết" }]
      });
      $("#audit-filter-form")?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const form = ev.currentTarget;
        clearFieldErrors(form);
        const next = { entityType: "", actor: "", from: "", to: "" };
        for (const el of $$("[data-filter]", form)) next[el.dataset.filter] = String(el.value || "").trim();
        const errors = validateAuditFilters(next);
        if (Object.keys(errors).length) {
          showFieldErrors(form, errors);
          return;
        }
        view.filters = next;
        view.pageNumber = 1;
        load();
      });
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, load);
    }
  }
  region.addEventListener("click", (ev) => {
    const btnEl = ev.target.closest("[data-row-action='detail']");
    if (!btnEl) return;
    const row = normalizeArray(view.rows).find((x) => String(x.id) === String(btnEl.dataset.id));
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
