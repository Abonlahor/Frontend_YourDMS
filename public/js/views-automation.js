import {
  $, api, beginViewLoad, isViewActive, escapeHtml, formatDateInput, formatValue, hasPermission, isAbortError, normalizeArray, state, statusBadge, toast,
  withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import { loadingPanel, pageHeading, renderTabs, setBreadcrumbs } from "./pages-config.js";
import {
  applyApiFieldErrors, clearFieldErrors, createActionGuard, openPageWorkspace, renderDataTable, showErrorSummary, showFieldErrors, showLoadError,
  showRecordDetailsModal, trashFilterOptions
} from "./ui-table.js";
import { permAttr } from "./permission-guard.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";

/**
 * Phase 3h: màn Tự động hóa & lịch chạy định kỳ dùng state riêng theo tab (`getViewState`), danh sách phân trang và
 * lọc điều kiện kích hoạt phía server (tab Lịch chạy định kỳ gửi `triggerType=Scheduled`), lỗi tải hiện khung lỗi kèm
 * "Thử lại", nút ghi khai báo `data-perm` + `data-write-action`, thao tác chạy/tạm dừng/xóa chống bấm trùng. Form quy tắc
 * là vùng làm việc trong trang, lỗi hiện tại field kèm khối tóm tắt và giữ dữ liệu đã nhập. Chế độ tập đoàn chỉ xem
 * (BE trả 409 cho mọi thao tác ghi).
 */

export const AUTOMATION_TABS = Object.freeze(["automated", "cron", "logs"]);

const TARGET_MODEL_OPTIONS = [
  ["DmsOrder", "Đơn hàng bán"],
  ["Route", "Tuyến bán hàng"],
  ["Outlet", "Điểm bán"],
  ["OutletVisitPlan", "Kế hoạch viếng thăm (MCP)"],
  ["WarehouseStock", "Tồn kho nhà phân phối"],
  ["CrmLead", "Điểm bán tiềm năng"],
  ["Employee", "Nhân sự"],
  ["WorkPlanRequest", "Lịch công tác"]
];

const TRIGGER_TYPE_OPTIONS = [
  ["Scheduled", "Lịch chạy định kỳ"],
  ["OnCreation", "Khi tạo mới"],
  ["OnUpdate", "Khi cập nhật"],
  ["OnCreationAndUpdate", "Khi tạo mới & cập nhật"],
  ["OnTimeCondition", "Theo điều kiện thời gian"]
];

const INTERVAL_UNIT_OPTIONS = [
  ["Minutes", "Phút"],
  ["Hours", "Giờ"],
  ["Days", "Ngày"],
  ["Weeks", "Tuần"],
  ["Months", "Tháng"]
];

const AUTOMATION_ACTION_OPTIONS = [
  ["AutoCancelExpiredSellOut", "Tự động hủy đơn sell-out quá hạn xác nhận"],
  ["ExpireOutdatedRoutes", "Ngừng các tuyến bán hàng đã hết hạn áp dụng"],
  ["DeactivateExpiredVisitPlans", "Ngừng các kế hoạch MCP đã hết hạn áp dụng"],
  ["CheckMinMaxStockAlerts", "Kiểm tra & cảnh báo tồn kho tối thiểu/tối đa tại kho NPP"],
  ["SendSummaryReminder", "Tạo hoạt động / thông báo nhắc việc tự động"]
];

const MODEL_LABELS = Object.fromEntries(TARGET_MODEL_OPTIONS);
const UNIT_LABELS = Object.fromEntries(INTERVAL_UNIT_OPTIONS);
const TRIGGER_SOURCE_LABELS = {
  Scheduler: "Lịch tự động",
  Manual: "Chạy thủ công",
  DryRun: "Chạy thử",
  Event: "Sự kiện hệ thống"
};
const ACTION_LABELS = Object.fromEntries(AUTOMATION_ACTION_OPTIONS);
const TRIGGER_LABELS = Object.fromEntries(TRIGGER_TYPE_OPTIONS);
const TIMED_TRIGGERS = ["Scheduled", "OnTimeCondition"];

const fieldError = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;
const optionsHtml = (list, current) => list.map(([value, label]) =>
  `<option value="${escapeHtml(value)}" ${current === value ? "selected" : ""}>${escapeHtml(t(label))}</option>`
).join("");

/** Mã quy tắc gợi ý kế tiếp theo dạng FLOW-NN từ các dòng đang có. */
export function computeNextFlowCode(rows) {
  const max = normalizeArray(rows).reduce((acc, r) => {
    const m = /^FLOW-(\d+)$/i.exec(String(r.code || "").trim());
    return m ? Math.max(acc, Number(m[1])) : acc;
  }, 0);
  return `FLOW-${String(max + 1).padStart(2, "0")}`;
}

/** Tham số danh sách của từng tab: tab Lịch chạy định kỳ lọc `triggerType=Scheduled` phía server. */
export function automationListQuery(tab, view) {
  return buildListQuery(view, tab === "cron" ? { triggerType: "Scheduled" } : {}).toString();
}

/**
 * Kiểm tra form quy tắc tự động (giống BE): tên, hành động, ngày bắt đầu bắt buộc; ngày kết thúc không trước ngày bắt đầu;
 * quy tắc theo lịch cần chu kỳ ≥ 1; số lần thực thi là -1 (vô hạn) hoặc ≥ 1; độ ưu tiên 1–100.
 */
export function validateAutomationFlowInput(body = {}) {
  const errors = {};
  if (!String(body.name || "").trim()) errors.name = t("Vui lòng nhập tên quy tắc.");
  if (!ACTION_LABELS[body.actionType]) errors.actionType = t("Vui lòng chọn hành động thực thi.");
  if (!TRIGGER_LABELS[body.triggerType]) errors.triggerType = t("Vui lòng chọn điều kiện kích hoạt.");
  if (!body.effectiveFrom) errors.effectiveFrom = t("Vui lòng chọn ngày bắt đầu.");
  if (body.effectiveFrom && body.effectiveTo && String(body.effectiveTo) < String(body.effectiveFrom)) {
    errors.effectiveTo = t("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.");
  }
  if (TIMED_TRIGGERS.includes(body.triggerType)) {
    const interval = Number(body.intervalNumber);
    if (!Number.isInteger(interval) || interval < 1) errors.intervalNumber = t("Chu kỳ lặp phải là số nguyên từ 1 trở lên.");
  }
  const calls = Number(body.numberOfCalls);
  if (!Number.isInteger(calls) || calls === 0 || calls < -1) errors.numberOfCalls = t("Số lần thực thi là -1 (vô hạn) hoặc từ 1 trở lên.");
  const priority = Number(body.priority);
  if (!Number.isInteger(priority) || priority < 1 || priority > 100) errors.priority = t("Độ ưu tiên phải trong khoảng 1 đến 100.");
  return errors;
}

/** Thao tác dòng theo quyền: chạy thử/chạy ngay/tạm dừng/sửa cần `automation:update`, xóa cần `automation:delete`. */
export function automationRowActions(row = {}) {
  const canUpdate = hasPermission("automation", "update");
  const canDelete = hasPermission("automation", "delete");
  return [
    { id: "detail", label: "Chi tiết" },
    { id: "dry-run", label: "Chạy thử", hidden: !canUpdate },
    { id: "run-now", label: "Chạy ngay", hidden: !canUpdate },
    { id: "toggle", label: row.isActive ? "Tạm dừng" : "Kích hoạt", hidden: !canUpdate },
    { id: "edit", label: "Sửa", hidden: !canUpdate },
    { id: "delete", label: "Xóa", danger: true, hidden: !canDelete }
  ];
}

function applyListResult(view, res) {
  if (res && Array.isArray(res.items)) {
    view.rows = res.items;
    view.total = Number(res.total ?? res.items.length);
  } else {
    view.rows = normalizeArray(res);
    view.total = view.rows.length;
  }
}

export async function renderAutomationPage(content) {
  setBreadcrumbs("Luồng tự động hóa");
  if (!AUTOMATION_TABS.includes(state.tab)) state.tab = "automated";
  const tab = state.tab;
  const view = getViewState(`automation-${tab}`, { filters: { showDeleted: false } });
  const actionGuard = createActionGuard();
  const tabs = [
    { label: "Quy tắc tự động hóa", value: "automated" },
    { label: "Lịch chạy định kỳ", value: "cron" },
    { label: "Lịch sử thực thi", value: "logs" }
  ];
  const topBtn = tab !== "logs"
    ? `<button class="button" id="btn-auto-apply-defaults" type="button" ${permAttr("automation", "create")} data-write-action>⚡ ${escapeHtml(t("Áp dụng quy tắc mặc định"))}</button><button class="button button-primary" id="btn-create-automation" type="button" ${permAttr("automation", "create")} data-write-action>${escapeHtml(t(tab === "cron" ? "＋ Tạo lịch chạy định kỳ" : "＋ Tạo quy tắc tự động"))}</button>`
    : "";

  content.innerHTML = `${pageHeading(
    "Tự động hóa & lịch chạy định kỳ",
    "Cấu hình quy tắc tự động xử lý và lịch chạy định kỳ độc lập theo từng công ty.",
    topBtn
  )}${renderTabs(tabs, tab)}<div id="automation-region">${loadingPanel()}</div>`;

  const region = $("#automation-region");

  if (tab === "logs") {
    const loadLogs = async () => {
      const loadTicket = beginViewLoad(content, "loadLogs");
      try {
        const res = await api(`/api/dms/automation/logs?${automationListQuery(tab, view)}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyListResult(view, res);
        renderDataTable(region, {
          tableKey: "automation-logs",
          rows: view.rows, viewState: view, permResource: "automation",
          paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
          search: view.search,
          onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadLogs(); },
          onSortChange: () => { view.pageNumber = 1; loadLogs(); },
          onPageChange: (p) => { view.pageNumber = p; loadLogs(); },
          onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadLogs(); },
          columns: [
            ["startedAtUtc", "Thời gian chạy", (r) => escapeHtml(formatValue(r.startedAtUtc, "createdAt"))],
            ["triggerSource", "Nguồn kích hoạt", (r) => `<span class="badge">${escapeHtml(t(TRIGGER_SOURCE_LABELS[r.triggerSource] || r.triggerSource || "Lịch tự động"))}</span>`],
            ["status", "Kết quả", (r) => statusBadge(r.status)],
            ["affectedCount", "Bản ghi tác động"],
            ["summary", "Tóm tắt kết quả"]
          ],
          emptyText: "Chưa có lượt thực thi nào."
        });
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadLogs);
      }
    };
    return loadLogs();
  }

  const loadFlows = async () => {
    const loadTicket = beginViewLoad(content, "loadFlows");
    try {
      const res = await api(withDeletedQuery(`/api/dms/automation/flows?${automationListQuery(tab, view)}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyListResult(view, res);
      renderDataTable(region, {
        tableKey: `automation-${tab}`,
        rows: view.rows, viewState: view, permResource: "automation",
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        search: view.search,
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadFlows(); },
        onSortChange: () => { view.pageNumber = 1; loadFlows(); },
        onPageChange: (p) => { view.pageNumber = p; loadFlows(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadFlows(); },
        columns: [
          ["code", "Mã", (r) => `<strong>${escapeHtml(r.code)}</strong>`],
          ["companyName", "Công ty", (r) => escapeHtml(r.companyName || r.companyCode || "—")],
          ["name", "Tên quy tắc / lịch chạy"],
          ["targetModel", "Đối tượng áp dụng", (r) => escapeHtml(t(MODEL_LABELS[r.targetModel] || r.targetModel || "—"))],
          ["triggerType", "Điều kiện kích hoạt", (r) => escapeHtml(t(TRIGGER_LABELS[r.triggerType] || r.triggerType || "Lịch chạy định kỳ"))],
          ["intervalNumber", "Chu kỳ lặp", (r) => TIMED_TRIGGERS.includes(r.triggerType) ? `Mỗi ${escapeHtml(String(r.intervalNumber || 1))} ${escapeHtml(t(UNIT_LABELS[r.intervalUnit] || r.intervalUnit || "Ngày").toLowerCase())} (${r.numberOfCalls === -1 ? "∞" : `${escapeHtml(String(r.numberOfCalls))} lần`})` : escapeHtml(t("Theo sự kiện"))],
          ["actionType", "Hành động", (r) => escapeHtml(t(ACTION_LABELS[r.actionType] || r.actionType))],
          ["nextRunAtUtc", "Lần chạy kế tiếp", (r) => escapeHtml(r.nextRunAtUtc ? formatValue(r.nextRunAtUtc, "createdAt") : "—")],
          ["lastRunStatus", "Lần chạy cuối", (r) => r.lastRunStatus ? statusBadge(r.lastRunStatus) : "—"],
          ["isActive", "Trạng thái", (r) => statusBadge(r.isActive ? "Active" : "Inactive")]
        ],
        actions: automationRowActions,
        bulkDeleteUrl: "/api/dms/automation/flows",
        emptyText: tab === "cron" ? "Chưa có lịch chạy định kỳ nào." : "Chưa có quy tắc tự động nào.",
        ...trashFilterOptions("automation-flows", loadFlows, "automation", view)
      });
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadFlows);
    }
  };

  function openFlowForm(row = null) {
    const isEdit = Boolean(row);
    const today = formatDateInput(new Date());
    const flowCode = isEdit ? (row.code || "") : computeNextFlowCode(view.rows);
    const defaultTrigger = row?.triggerType || (tab === "cron" ? "Scheduled" : "OnCreation");

    const ws = openPageWorkspace(region, {
      title: isEdit ? "Cập nhật quy tắc tự động hóa" : "Tạo quy tắc tự động hóa",
      note: "Hỗ trợ cả quy tắc kích hoạt theo sự kiện bản ghi và lịch chạy định kỳ tự động.",
      bodyHtml: `<form id="automation-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Mã quy tắc (tự tăng)"))}<input name="code" value="${escapeHtml(flowCode)}" readonly></label>
        <label class="field">${escapeHtml(t("Tên quy tắc / lịch chạy"))} *<input name="name" maxlength="200" value="${escapeHtml(row?.name || "")}" required>${fieldError("name")}</label>
        <label class="field">${escapeHtml(t("Đối tượng áp dụng"))} *<select name="targetModel" required>${optionsHtml(TARGET_MODEL_OPTIONS, row?.targetModel || "DmsOrder")}</select>${fieldError("targetModel")}</label>
        <label class="field">${escapeHtml(t("Điều kiện kích hoạt"))} *<select name="triggerType" id="af-trigger" required>${optionsHtml(TRIGGER_TYPE_OPTIONS, defaultTrigger)}</select>${fieldError("triggerType")}</label>
        <label class="field full">${escapeHtml(t("Hành động thực thi"))} *<select name="actionType" required>${optionsHtml(AUTOMATION_ACTION_OPTIONS, row?.actionType || "AutoCancelExpiredSellOut")}</select>${fieldError("actionType")}</label>
        <label class="field">${escapeHtml(t("Số lượng chu kỳ lặp"))}<input name="intervalNumber" id="af-int-num" type="number" min="1" step="1" value="${escapeHtml(String(row?.intervalNumber ?? 1))}">${fieldError("intervalNumber")}</label>
        <label class="field">${escapeHtml(t("Đơn vị lặp"))}<select name="intervalUnit" id="af-int-unit">${optionsHtml(INTERVAL_UNIT_OPTIONS, row?.intervalUnit || "Days")}</select>${fieldError("intervalUnit")}</label>
        <label class="field">${escapeHtml(t("Số lần thực thi (-1 = vô hạn)"))}<input name="numberOfCalls" id="af-numcalls" type="number" min="-1" step="1" value="${escapeHtml(String(row?.numberOfCalls ?? -1))}" title="${escapeHtml(t("-1 = lặp vô hạn; 1 = chạy 1 lần"))}">${fieldError("numberOfCalls")}</label>
        <label class="field">${escapeHtml(t("Giờ chạy (theo múi giờ công ty)"))}<input name="runAtTime" type="time" value="${escapeHtml(row?.runAtTime || "08:00")}">${fieldError("runAtTime")}</label>
        <label class="field">${escapeHtml(t("Độ ưu tiên (1–100)"))}<input name="priority" type="number" min="1" max="100" step="1" value="${escapeHtml(String(row?.priority ?? 5))}">${fieldError("priority")}</label>
        <label class="field">${escapeHtml(t("Trường theo dõi thay đổi"))}<input name="watchFields" maxlength="500" value="${escapeHtml(row?.watchFields || "")}" placeholder="${escapeHtml(t("Ví dụ: trạng thái đơn, trạng thái duyệt"))}">${fieldError("watchFields")}</label>
        <label class="field full">${escapeHtml(t("Điều kiện lọc nâng cao"))}<input name="filterDomainJson" value="${escapeHtml(row?.filterDomainJson || "")}" placeholder="${escapeHtml(t("Để trống nếu áp dụng cho tất cả bản ghi hợp lệ"))}">${fieldError("filterDomainJson")}</label>
        <label class="field">${escapeHtml(t("Từ ngày"))} *<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}" required>${fieldError("effectiveFrom")}</label>
        <label class="field">${escapeHtml(t("Đến ngày"))}<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}">${fieldError("effectiveTo")}</label>
        <label class="field full">${escapeHtml(t("Mô tả / nội dung nhắc việc"))}<textarea name="description" rows="2" maxlength="1000">${escapeHtml(row?.description || "")}</textarea>${fieldError("description")}</label>
      </div><div class="form-error" id="automation-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`
    });
    if (!ws) return;
    const form = $("#automation-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-flow", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const triggerType = String(fd.get("triggerType") || "Scheduled");
        const intervalUnit = String(fd.get("intervalUnit") || "Days");
        const numberOfCalls = Number(fd.get("numberOfCalls") ?? -1);
        const body = {
          code: isEdit ? row.code : null,
          name: String(fd.get("name") || "").trim(),
          description: String(fd.get("description") || "").trim() || null,
          targetModel: fd.get("targetModel"),
          triggerType,
          filterDomainJson: String(fd.get("filterDomainJson") || "").trim() || null,
          watchFields: String(fd.get("watchFields") || "").trim() || null,
          cycleType: numberOfCalls === 1 ? null : (intervalUnit === "Weeks" ? "Weekly" : intervalUnit === "Months" ? "Monthly" : "Daily"),
          intervalNumber: Number(fd.get("intervalNumber") || 1),
          intervalUnit,
          numberOfCalls,
          priority: Number(fd.get("priority") || 5),
          runAtTime: fd.get("runAtTime") || "08:00",
          actionType: fd.get("actionType"),
          effectiveFrom: fd.get("effectiveFrom") || "",
          effectiveTo: fd.get("effectiveTo") || null,
          isActive: isEdit ? row.isActive : true
        };
        const errors = validateAutomationFlowInput(body);
        if (Object.keys(errors).length) {
          showFieldErrors(form, errors);
          showErrorSummary(form, errors);
          return;
        }
        try {
          await api(isEdit ? `/api/dms/automation/flows/${encodeURIComponent(row.id)}` : "/api/dms/automation/flows", {
            method: isEdit ? "PUT" : "POST",
            body
          });
          if (!isViewActive(content)) return;
          ws.close();
          toast(isEdit ? "Đã cập nhật quy tắc tự động hóa." : "Đã tạo quy tắc tự động hóa.", "success");
          loadFlows();
        } catch (e) {
          if (isAbortError(e)) return;
          if (applyApiFieldErrors(form, e)) showErrorSummary(form, e.data.errors);
          else showErrorSummary(form, {}, e?.message || t("Không lưu được dữ liệu."));
        }
      }, form.querySelector('button[type="submit"]'));
    });
  }

  $("#btn-create-automation")?.addEventListener("click", () => openFlowForm());
  const applyDefaultsBtn = $("#btn-auto-apply-defaults");
  applyDefaultsBtn?.addEventListener("click", () => actionGuard.run("apply-defaults", async () => {
    try {
      const res = await api("/api/dms/automation/flows/auto-apply-defaults", { method: "POST", body: {} });
      if (!isViewActive(content)) return;
      toast(`Đã áp dụng ${res?.createdCount ?? 0} quy tắc mặc định cho ${res?.companyCount ?? 1} công ty.`, "success");
      loadFlows();
    } catch (e) { toast(e.message, "error"); }
  }, applyDefaultsBtn));

  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = view.rows.find((x) => String(x.id) === String(id));
    if (!row) return;

    if (rowAction === "detail") {
      let detail = row;
      try { detail = await api(`/api/dms/automation/flows/${encodeURIComponent(id)}`); } catch (e) { if (isAbortError(e)) return; }
      if (!isViewActive(content)) return;
      const logs = Array.isArray(detail.logs) ? detail.logs : [];
      const { logs: _omitLogs, ...cleanDetail } = detail;
      const logRows = logs.map((l) => `
        <tr>
          <td>${escapeHtml(formatValue(l.startedAtUtc, "createdAt"))}</td>
          <td>${escapeHtml(t(TRIGGER_SOURCE_LABELS[l.triggerSource] || l.triggerSource || "—"))}</td>
          <td>${statusBadge(l.status)}</td>
          <td>${escapeHtml(String(l.affectedCount ?? 0))}</td>
          <td>${escapeHtml(l.summary || l.errorDetail || "—")}</td>
        </tr>
      `).join("");
      const extraHtml = `
        <div class="detail-section">
          <div class="detail-section-title"><span>${escapeHtml(t("Lịch sử thực thi gần nhất"))}</span><span class="badge">${logs.length} ${escapeHtml(t("lượt"))}</span></div>
          ${logs.length
            ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Thời gian</th><th>Nguồn</th><th>Trạng thái</th><th>Tác động</th><th>Tóm tắt</th></tr></thead><tbody>${logRows}</tbody></table></div>`
            : `<div class="muted-note">${escapeHtml(t("Chưa có lượt thực thi nào."))}</div>`}
        </div>
      `;
      const canEdit = hasPermission("automation", "update");
      return showRecordDetailsModal(cleanDetail, "Chi tiết quy tắc tự động hóa", "AutomationFlow", extraHtml,
        canEdit ? { onEdit: () => openFlowForm(detail), permResource: "automation" } : null);
    }
    if (rowAction === "edit") return openFlowForm(row);
    if (rowAction === "dry-run") {
      return actionGuard.run(`dry-run:${id}`, async () => {
        try {
          const res = await api(`/api/dms/automation/flows/${encodeURIComponent(id)}/run?dryRun=true`, { method: "POST", body: {} });
          toast(res?.log?.summary || "Đã chạy thử thành công.", "success");
        } catch (e) { toast(e.message, "error"); }
      }, btn);
    }
    if (rowAction === "run-now") {
      return actionGuard.run(`run:${id}`, async () => {
        try {
          const res = await api(`/api/dms/automation/flows/${encodeURIComponent(id)}/run`, { method: "POST", body: {} });
          toast(res?.log?.summary || "Đã thực thi luồng tự động.", "success");
          if (isViewActive(content)) loadFlows();
        } catch (e) { toast(e.message, "error"); }
      }, btn);
    }
    if (rowAction === "toggle") {
      return actionGuard.run(`toggle:${id}`, async () => {
        try {
          await api(`/api/dms/automation/flows/${encodeURIComponent(id)}/toggle`, { method: "POST", body: {} });
          toast("Đã cập nhật trạng thái quy tắc.", "success");
          if (isViewActive(content)) loadFlows();
        } catch (e) { toast(e.message, "error"); }
      }, btn);
    }
    if (rowAction === "delete") {
      if (!confirm(t("Xóa quy tắc tự động này?"))) return undefined;
      return actionGuard.run(`delete:${id}`, async () => {
        try {
          await api(`/api/dms/automation/flows/${encodeURIComponent(id)}`, { method: "DELETE" });
          toast("Đã xóa quy tắc tự động.", "success");
          if (isViewActive(content)) loadFlows();
        } catch (e) { toast(e.message, "error"); }
      }, btn);
    }
    return undefined;
  });

  await loadFlows();
}
