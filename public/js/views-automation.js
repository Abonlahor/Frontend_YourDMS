import {
  $, api, beginViewLoad, isViewActive, closeModal, escapeHtml, formatDateInput, formatValue, normalizeArray, showModal, state, statusBadge, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import { loadingPanel, pageHeading, renderTabs, setBreadcrumbs } from "./pages-config.js";
import { renderDataTable, showRecordDetailsModal, trashFilterOptions } from "./ui-table.js";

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
    { label: "Quy tắc tự động hóa", value: "automated" },
    { label: "Lịch chạy định kỳ", value: "cron" },
    { label: "Lịch sử thực thi", value: "logs" }
  ];
  const topBtn = state.tab !== "logs"
    ? `<button class="button" id="btn-auto-apply-defaults" type="button">⚡ Áp dụng quy tắc mặc định</button><button class="button button-primary" id="btn-create-automation" type="button">${escapeHtml(t(state.tab === "cron" ? "＋ Tạo lịch chạy định kỳ" : "＋ Tạo quy tắc tự động"))}</button>`
    : "";

  content.innerHTML = `${pageHeading(
    "Tự động hóa & lịch chạy định kỳ",
    "Cấu hình quy tắc tự động xử lý và lịch chạy định kỳ độc lập theo từng công ty.",
    topBtn
  )}${renderTabs(tabs, state.tab)}<div id="automation-region">${loadingPanel()}</div>`;

  const region = $("#automation-region");

  if (state.tab === "logs") {
    const loadLogs = async () => {
      const loadTicket = beginViewLoad(content, "loadLogs");
      const res = await api(`/api/dms/automation/logs?${buildPagedQuery()}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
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
          ["triggerSource", "Nguồn kích hoạt", (r) => `<span class="badge">${escapeHtml(t(TRIGGER_SOURCE_LABELS[r.triggerSource] || r.triggerSource || "Lịch tự động"))}</span>`],
          ["status", "Kết quả", (r) => statusBadge(r.status)],
          ["affectedCount", "Bản ghi tác động"],
          ["summary", "Tóm tắt kết quả"]
        ]
      });
    };
    return loadLogs();
  }

  const loadFlows = async () => {
    const loadTicket = beginViewLoad(content, "loadFlows");
    const res = await api(withDeletedQuery(`/api/dms/automation/flows?${buildPagedQuery()}`), { signal: loadTicket.signal });
    if (!loadTicket.isCurrent()) return;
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
        ["name", "Tên quy tắc / lịch chạy"],
        ["targetModel", "Đối tượng áp dụng", (r) => escapeHtml(t(MODEL_LABELS[r.targetModel] || r.targetModel || "—"))],
        ["triggerType", "Điều kiện kích hoạt", (r) => escapeHtml(t(TRIGGER_LABELS[r.triggerType] || r.triggerType || "Lịch chạy định kỳ"))],
        ["intervalNumber", "Chu kỳ lặp", (r) => r.triggerType === "Scheduled" || r.triggerType === "OnTimeCondition" ? `Mỗi ${escapeHtml(String(r.intervalNumber || 1))} ${escapeHtml(t(UNIT_LABELS[r.intervalUnit] || r.intervalUnit || "Ngày").toLowerCase())} (${r.numberOfCalls === -1 ? "∞" : `${r.numberOfCalls} lần`})` : t("Theo sự kiện")],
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
      ],
      bulkDeleteUrl: "/api/dms/automation/flows",
      ...trashFilterOptions("automation-flows", loadFlows)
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
      isEdit ? "Cập nhật quy tắc tự động hóa" : "Tạo quy tắc tự động hóa",
      "Hỗ trợ cả quy tắc kích hoạt theo sự kiện bản ghi và lịch chạy định kỳ tự động.",
      `<form id="automation-form"><div class="form-grid">
        <label class="field">Mã quy tắc (tự tăng)<input name="code" value="${escapeHtml(flowCode)}" readonly></label>
        <label class="field">Tên quy tắc / lịch chạy *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
        <label class="field">Đối tượng áp dụng *<select name="targetModel" required>${optHtml(TARGET_MODEL_OPTIONS, row?.targetModel || "DmsOrder")}</select></label>
        <label class="field">Điều kiện kích hoạt *<select name="triggerType" id="af-trigger" required>${optHtml(TRIGGER_TYPE_OPTIONS, defaultTrigger)}</select></label>
        <label class="field full">Hành động thực thi *<select name="actionType" required>${optHtml(AUTOMATION_ACTION_OPTIONS, row?.actionType || "AutoCancelExpiredSellOut")}</select></label>
        <label class="field">Số lượng chu kỳ lặp<input name="intervalNumber" id="af-int-num" type="number" min="1" value="${escapeHtml(String(row?.intervalNumber ?? 1))}"></label>
        <label class="field">Đơn vị lặp<select name="intervalUnit" id="af-int-unit">${optHtml(INTERVAL_UNIT_OPTIONS, row?.intervalUnit || "Days")}</select></label>
        <label class="field">Số lần thực thi (-1 = vô hạn)<input name="numberOfCalls" id="af-numcalls" type="number" min="-1" value="${escapeHtml(String(row?.numberOfCalls ?? -1))}" title="-1 = lặp vô hạn; 1 = chạy 1 lần"></label>
        <label class="field">Giờ chạy (theo múi giờ công ty)<input name="runAtTime" type="time" value="${escapeHtml(row?.runAtTime || "08:00")}"></label>
        <label class="field">Độ ưu tiên (1–100)<input name="priority" type="number" min="1" max="100" value="${escapeHtml(String(row?.priority ?? 5))}"></label>
        <label class="field">Trường theo dõi thay đổi<input name="watchFields" value="${escapeHtml(row?.watchFields || "")}" placeholder="Ví dụ: trạng thái đơn, trạng thái duyệt"></label>
        <label class="field full">Điều kiện lọc nâng cao<input name="filterDomainJson" value="${escapeHtml(row?.filterDomainJson || "")}" placeholder="Để trống nếu áp dụng cho tất cả bản ghi hợp lệ"></label>
        <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${escapeHtml((row?.effectiveFrom || today).slice(0, 10))}" required></label>
        <label class="field">Đến ngày<input name="effectiveTo" type="date" value="${escapeHtml((row?.effectiveTo || "").slice(0, 10))}"></label>
        ${companyChecksHtml}
        <label class="field full">Mô tả / nội dung nhắc việc<textarea name="description" rows="2">${escapeHtml(row?.description || "")}</textarea></label>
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
        toast(isEdit ? "Đã cập nhật quy tắc tự động hóa." : "Đã tạo quy tắc tự động hóa.", "success");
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
          <td>${escapeHtml(t(TRIGGER_SOURCE_LABELS[l.triggerSource] || l.triggerSource || "—"))}</td>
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
      return showRecordDetailsModal(cleanDetail, "Chi tiết quy tắc tự động hóa", "AutomationFlow", extraHtml, { onEdit: () => openFlowForm(detail) });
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
