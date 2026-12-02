import {
  $, api, closeModal, escapeHtml, formatDateInput, formatValue, normalizeArray, showModal, state, statusBadge, toast
} from "./core.js";
import { t } from "./i18n.js";
import { loadingPanel, pageHeading, renderTabs, setBreadcrumbs } from "./pages-config.js";
import { renderDataTable, showRecordDetailsModal } from "./ui-table.js";

function buildPagedQuery() {
  const params = new URLSearchParams({
    page: String(state.pageNumber || 1),
    pageSize: String(state.pageSize || 50)
  });
  if (state.search) params.set("search", state.search);
  if (state.sortBy) params.set("sortBy", state.sortBy);
  if (state.sortDir) params.set("sortDir", state.sortDir);
  return params.toString();
}

const TARGET_MODEL_OPTIONS = [
  ["DmsOrder", "Đơn hàng (DmsOrder)"],
  ["Route", "Tuyến bán hàng (Route)"],
  ["Outlet", "Điểm bán (Outlet)"],
  ["OutletVisitPlan", "Kế hoạch MCP (OutletVisitPlan)"],
  ["WarehouseStock", "Tồn kho NPP (WarehouseStock)"],
  ["CrmLead", "Khách hàng tiềm năng (CrmLead)"],
  ["Employee", "Nhân sự (Employee)"],
  ["WorkPlanRequest", "Lịch công tác (WorkPlanRequest)"]
];

const TRIGGER_TYPE_OPTIONS = [
  ["Scheduled", "Hoạt động định kỳ (ir.cron)"],
  ["OnCreation", "Khi tạo mới (On Creation)"],
  ["OnUpdate", "Khi cập nhật (On Update)"],
  ["OnCreationAndUpdate", "Khi tạo mới & cập nhật"],
  ["OnTimeCondition", "Theo điều kiện thời gian (On Time Condition)"]
];

const INTERVAL_UNIT_OPTIONS = [
  ["Minutes", "Phút (Minutes)"],
  ["Hours", "Giờ (Hours)"],
  ["Days", "Ngày (Days)"],
  ["Weeks", "Tuần (Weeks)"],
  ["Months", "Tháng (Months)"]
];

const AUTOMATION_ACTION_OPTIONS = [
  ["AutoCancelExpiredSellOut", "Tự động hủy đơn Sell-out quá hạn xác nhận"],
  ["ExpireOutdatedRoutes", "Ngừng các Tuyến bán hàng đã hết hạn áp dụng"],
  ["DeactivateExpiredVisitPlans", "Ngừng các kế hoạch MCP đã hết hạn áp dụng"],
  ["CheckMinMaxStockAlerts", "Kiểm tra & cảnh báo tồn kho Min/Max tại kho NPP"],
  ["SendSummaryReminder", "Tạo hoạt động / thông báo nhắc việc tự động"]
];

const ACTION_LABELS = Object.fromEntries(AUTOMATION_ACTION_OPTIONS);
const TRIGGER_LABELS = Object.fromEntries(TRIGGER_TYPE_OPTIONS);

function computeNextFlowCode(rows) {
  const max = normalizeArray(rows).reduce((acc, r) => {
    const m = /^FLOW-(\d+)$/i.exec(String(r.code || "").trim());
    return m ? Math.max(acc, Number(m[1])) : acc;
  }, 0);
  return `FLOW-${String(max + 1).padStart(2, "0")}`;
}

export async function renderAutomationPage(content) {
  setBreadcrumbs("Luồng tự động hóa");
  if (!["automated", "cron", "logs"].includes(state.tab)) state.tab = "automated";
  const tabs = [
    { label: "Tự động hóa (Automated Actions)", value: "automated" },
    { label: "Hoạt động định kỳ (Scheduled Actions / ir.cron)", value: "cron" },
    { label: "Lịch sử thực thi", value: "logs" }
  ];
  const topBtn = state.tab !== "logs"
    ? `<button class="button" id="btn-auto-apply-defaults" type="button">⚡ Auto áp dụng mặc định</button><button class="button button-primary" id="btn-create-automation" type="button">${escapeHtml(t(state.tab === "cron" ? "＋ Tạo Scheduled Action (ir.cron)" : "＋ Tạo Automated Action"))}</button>`
    : "";

  content.innerHTML = `${pageHeading(
    "Tự động hóa & Hoạt động định kỳ (Odoo Flow)",
    "Cấu hình quy tắc tự động (base.automation) và lịch chạy định kỳ (ir.cron) độc lập theo từng công ty.",
    topBtn
  )}${renderTabs(tabs, state.tab)}<div id="automation-region">${loadingPanel()}</div>`;

  const region = $("#automation-region");

  if (state.tab === "logs") {
    const loadLogs = async () => {
      const res = await api(`/api/dms/automation/logs?${buildPagedQuery()}`);
      state.pageData = normalizeArray(res);
      renderDataTable(region, {
        tableKey: "automation-logs",
        rows: state.pageData,
        paginated: true,
        pageNumber: state.pageNumber,
        pageSize: state.pageSize,
        total: Number(res?.total ?? state.pageData.length),
        search: state.search,
        onServerSearch: (v) => { state.search = v; state.pageNumber = 1; loadLogs(); },
        onSortChange: () => { state.pageNumber = 1; loadLogs(); },
        onPageChange: (p) => { state.pageNumber = p; loadLogs(); },
        onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; loadLogs(); },
        columns: [
          ["startedAtUtc", "Thời gian chạy", (r) => escapeHtml(formatValue(r.startedAtUtc, "createdAt"))],
          ["triggerSource", "Nguồn kích hoạt", (r) => `<span class="badge">${escapeHtml(r.triggerSource || "Scheduler")}</span>`],
          ["status", "Kết quả", (r) => statusBadge(r.status)],
          ["affectedCount", "Bản ghi tác động"],
          ["summary", "Tóm tắt kết quả"]
        ]
      });
    };
    return loadLogs();
  }

  const loadFlows = async () => {
    const res = await api(`/api/dms/automation/flows?${buildPagedQuery()}`);
    const allItems = normalizeArray(res);
    const filtered = state.tab === "cron"
      ? allItems.filter((x) => (x.triggerType || "Scheduled") === "Scheduled")
      : allItems;
    state.pageData = filtered;

    renderDataTable(region, {
      tableKey: `automation-${state.tab}`,
      rows: filtered,
      paginated: true,
      pageNumber: state.pageNumber,
      pageSize: state.pageSize,
      total: state.tab === "cron" ? filtered.length : Number(res?.total ?? filtered.length),
      search: state.search,
      onServerSearch: (v) => { state.search = v; state.pageNumber = 1; loadFlows(); },
      onSortChange: () => { state.pageNumber = 1; loadFlows(); },
      onPageChange: (p) => { state.pageNumber = p; loadFlows(); },
      onPageSizeChange: (n) => { state.pageSize = n; state.pageNumber = 1; loadFlows(); },
      columns: [
        ["code", "Mã", (r) => `<strong>${escapeHtml(r.code)}</strong>`],
        ["companyName", "Công ty", (r) => escapeHtml(r.companyName || r.companyCode || "—")],
        ["name", "Tên quy tắc / Job"],
        ["targetModel", "Đối tượng (Model)"],
        ["triggerType", "Kích hoạt (Trigger)", (r) => escapeHtml(t(TRIGGER_LABELS[r.triggerType] || r.triggerType || "Scheduled"))],
        ["intervalNumber", "Chu kỳ (ir.cron)", (r) => r.triggerType === "Scheduled" || r.triggerType === "OnTimeCondition" ? `Mỗi ${escapeHtml(String(r.intervalNumber || 1))} ${escapeHtml(r.intervalUnit || "Days")} (${r.numberOfCalls === -1 ? "∞" : `${r.numberOfCalls} lần`})` : "Theo sự kiện"],
        ["actionType", "Hành động", (r) => escapeHtml(t(ACTION_LABELS[r.actionType] || r.actionType))],
        ["nextRunAtUtc", "Lần chạy kế tiếp", (r) => escapeHtml(r.nextRunAtUtc ? formatValue(r.nextRunAtUtc, "createdAt") : "—")],
        ["lastRunStatus", "Lần chạy cuối", (r) => r.lastRunStatus ? statusBadge(r.lastRunStatus) : "—"],
        ["isActive", "Trạng thái", (r) => statusBadge(r.isActive ? "Active" : "Inactive")]
      ],
      actions: (r) => [
        { id: "detail", label: "Chi tiết" },
        { id: "dry-run", label: "Chạy thử" },
        { id: "run-now", label: "Chạy ngay" },
        { id: "toggle", label: r.isActive ? "Tạm dừng" : "Kích hoạt" },
        { id: "edit", label: "Sửa" },
        { id: "delete", label: "Xóa", danger: true }
      ]
    });
  };

  async function openFlowForm(row = null) {
    const isEdit = Boolean(row);
    const today = formatDateInput(new Date());
    const flowCode = isEdit ? (row.code || "") : computeNextFlowCode(state.pageData);
    const defaultTrigger = row?.triggerType || (state.tab === "cron" ? "Scheduled" : "OnCreation");
    const optHtml = (list, cur) => list.map(([v, l]) =>
      `<option value="${escapeHtml(v)}" ${cur === v ? "selected" : ""}>${escapeHtml(t(l))}</option>`
    ).join("");

    const companies = normalizeArray(state.companies);
    const companyChecksHtml = !isEdit && companies.length
      ? `<div class="field full"><span>Áp dụng cho từng công ty riêng lẻ</span><div class="variant-chip-group">${companies.map((c) => {
          const checked = !state.groupId ? String(c.id) === String(state.companyId) : true;
          return `<label class="variant-chip"><input type="checkbox" name="targetCompanyIds" value="${escapeHtml(c.id)}" ${checked ? "checked" : ""}><span>${escapeHtml(c.name)} (${escapeHtml(c.code)})</span></label>`;
        }).join("")}</div></div>`
      : "";

    showModal(
      isEdit ? "Cập nhật quy tắc Automation" : "Tạo quy tắc Automation (Odoo Flow)",
      "Hỗ trợ cả Automated Action (OnCreation/OnUpdate/Domain) và Scheduled Action (ir.cron: Interval + NumberOfCalls).",
      `<form id="automation-form"><div class="form-grid">
        <label class="field">Mã quy tắc (tự tăng)<input name="code" value="${escapeHtml(flowCode)}" readonly></label>
        <label class="field">Tên quy tắc / Scheduled Action *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
        <label class="field">Đối tượng áp dụng (Model) *<select name="targetModel" required>${optHtml(TARGET_MODEL_OPTIONS, row?.targetModel || "DmsOrder")}</select></label>
        <label class="field">Điều kiện kích hoạt (Trigger) *<select name="triggerType" id="af-trigger" required>${optHtml(TRIGGER_TYPE_OPTIONS, defaultTrigger)}</select></label>
        <label class="field full">Hành động thực thi *<select name="actionType" required>${optHtml(AUTOMATION_ACTION_OPTIONS, row?.actionType || "AutoCancelExpiredSellOut")}</select></label>
        <label class="field">Khoảng lặp (Interval Number)<input name="intervalNumber" id="af-int-num" type="number" min="1" value="${escapeHtml(String(row?.intervalNumber ?? 1))}"></label>
        <label class="field">Đơn vị lặp (Interval Unit)<select name="intervalUnit" id="af-int-unit">${optHtml(INTERVAL_UNIT_OPTIONS, row?.intervalUnit || "Days")}</select></label>
        <label class="field">Số lần gọi (Number of Calls)<input name="numberOfCalls" id="af-numcalls" type="number" min="-1" value="${escapeHtml(String(row?.numberOfCalls ?? -1))}" title="-1 = lặp vô hạn; 1 = chạy 1 lần"></label>
        <label class="field">Giờ chạy (theo múi giờ công ty)<input name="runAtTime" type="time" value="${escapeHtml(row?.runAtTime || "08:00")}"></label>
        <label class="field">Độ ưu tiên (1–100)<input name="priority" type="number" min="1" max="100" value="${escapeHtml(String(row?.priority ?? 5))}"></label>
        <label class="field">Trường theo dõi (Watch Fields)<input name="watchFields" value="${escapeHtml(row?.watchFields || "")}" placeholder="VD: orderStatus,approvalStatus"></label>
        <label class="field full">Bộ lọc Domain JSON (Filter Domain)<input name="filterDomainJson" value="${escapeHtml(row?.filterDomainJson || "")}" placeholder='VD: {"channel":"GT","orderStatus":"Sent"}'></label>
        <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}" required></label>
        <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}"></label>
        ${companyChecksHtml}
        <label class="field full">Mô tả / Nội dung nhắc việc<textarea name="description" rows="2">${escapeHtml(row?.description || "")}</textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`,
      true
    );

    $("#automation-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const triggerType = String(fd.get("triggerType") || "Scheduled");
      const intervalUnit = String(fd.get("intervalUnit") || "Days");
      const numCalls = Number(fd.get("numberOfCalls") ?? -1);
      const cycleType = numCalls === 1 ? null : (intervalUnit === "Weeks" ? "Weekly" : intervalUnit === "Months" ? "Monthly" : "Daily");
      const targetCompanyIds = fd.getAll("targetCompanyIds").map((x) => String(x)).filter(Boolean);
      const body = {
        code: isEdit ? row.code : null,
        name: fd.get("name"),
        description: String(fd.get("description") || "").trim() || null,
        targetModel: fd.get("targetModel"),
        triggerType,
        filterDomainJson: String(fd.get("filterDomainJson") || "").trim() || null,
        watchFields: String(fd.get("watchFields") || "").trim() || null,
        cycleType,
        intervalNumber: Number(fd.get("intervalNumber") || 1),
        intervalUnit,
        numberOfCalls: numCalls,
        priority: Number(fd.get("priority") || 5),
        runAtTime: fd.get("runAtTime") || "08:00",
        actionType: fd.get("actionType"),
        effectiveFrom: fd.get("effectiveFrom"),
        effectiveTo: fd.get("effectiveTo") || null,
        isActive: isEdit ? row.isActive : true,
        targetCompanyIds: !isEdit && targetCompanyIds.length ? targetCompanyIds : null
      };
      try {
        await api(isEdit ? `/api/dms/automation/flows/${encodeURIComponent(row.id)}` : "/api/dms/automation/flows", {
          method: isEdit ? "PUT" : "POST",
          body
        });
        closeModal();
        toast(isEdit ? "Đã cập nhật quy tắc Automation." : "Đã tạo quy tắc Automation.", "success");
        loadFlows();
      } catch (e) {
        $("#modal-error").textContent = e.message;
      }
    });
  }

  $("#btn-create-automation")?.addEventListener("click", () => openFlowForm());
  $("#btn-auto-apply-defaults")?.addEventListener("click", async () => {
    try {
      const res = await api("/api/dms/automation/flows/auto-apply-defaults", { method: "POST", body: {} });
      toast(`Đã auto áp dụng ${res?.createdCount ?? 0} luồng mặc định cho ${res?.companyCount ?? 1} công ty.`, "success");
      loadFlows();
    } catch (e) { toast(e.message, "error"); }
  });

  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (!row) return;

    if (rowAction === "detail") {
      let detail = row;
      try { detail = await api(`/api/dms/automation/flows/${encodeURIComponent(id)}`); } catch { /* fallback */ }
      const logs = Array.isArray(detail.logs) ? detail.logs : [];
      const { logs: _omitLogs, ...cleanDetail } = detail;
      const logRows = logs.map((l) => `
        <tr>
          <td>${escapeHtml(formatValue(l.startedAtUtc, "createdAt"))}</td>
          <td>${escapeHtml(l.triggerSource || "—")}</td>
          <td>${statusBadge(l.status)}</td>
          <td>${escapeHtml(String(l.affectedCount ?? 0))}</td>
          <td>${escapeHtml(l.summary || l.errorDetail || "—")}</td>
        </tr>
      `).join("");
      const extraHtml = `
        <div class="detail-section">
          <div class="detail-section-title"><span>Lịch sử thực thi gần nhất</span><span class="badge">${logs.length} lượt</span></div>
          ${logs.length
            ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Thời gian</th><th>Nguồn</th><th>Trạng thái</th><th>Tác động</th><th>Tóm tắt</th></tr></thead><tbody>${logRows}</tbody></table></div>`
            : `<div style="color:var(--muted);font-size:13px">Chưa có lượt thực thi nào.</div>`}
        </div>
      `;
      return showRecordDetailsModal(cleanDetail, "Chi tiết Automation Flow", "AutomationFlow", extraHtml, { onEdit: () => openFlowForm(detail) });
    }
    if (rowAction === "edit") return openFlowForm(row);
    if (rowAction === "dry-run") {
      try {
        const res = await api(`/api/dms/automation/flows/${encodeURIComponent(id)}/run?dryRun=true`, { method: "POST", body: {} });
        toast(res?.log?.summary || "Đã chạy thử thành công.", "success");
      } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "run-now") {
      try {
        const res = await api(`/api/dms/automation/flows/${encodeURIComponent(id)}/run`, { method: "POST", body: {} });
        toast(res?.log?.summary || "Đã thực thi luồng tự động.", "success");
        loadFlows();
      } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "toggle") {
      try {
        await api(`/api/dms/automation/flows/${encodeURIComponent(id)}/toggle`, { method: "POST", body: {} });
        toast("Đã cập nhật trạng thái quy tắc.", "success");
        loadFlows();
      } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "delete") {
      if (!confirm(t("Xóa quy tắc tự động này?"))) return;
      try {
        await api(`/api/dms/automation/flows/${encodeURIComponent(id)}`, { method: "DELETE" });
        toast("Đã xóa quy tắc tự động.", "success");
        loadFlows();
      } catch (e) { toast(e.message, "error"); }
    }
  });

  await loadFlows();
}
