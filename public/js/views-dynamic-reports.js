import {
  $, $$, api, beginViewLoad, isViewActive, closeModal, escapeHtml, extractErrorMessage, formatValue, hasPermission, normalizeArray, showModal, state, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import { loadingPanel, pageHeading, renderTabs, setBreadcrumbs } from "./pages-config.js";
import { permAttr } from "./permission-guard.js";
import { showLoadError } from "./ui-table.js";
import { getViewState } from "./view-state.js";

/**
 * Phase 3h: báo cáo động dùng state riêng theo công ty/tập đoàn (`getViewState("dynamic-reports")`, đổi công ty là về
 * mặc định), lỗi tải mẫu/dataset hiện khung lỗi kèm "Thử lại". Quản lý mẫu theo quyền `reports:create`/`reports:delete`
 * (không theo vai trò ADMIN), xuất Excel theo `reports:export`. Dataset có điểm bán (đơn hàng, viếng thăm) có thêm bộ lọc
 * theo một trường tùy chỉnh của điểm bán (`fieldFilters`, khóa `OutletCf_<mã>`).
 */
const REPORT_DEFAULTS = {
  tab: "viewer",
  datasets: [],
  templates: [],
  selectedTemplateId: "",
  fromDate: "",
  toDate: "",
  search: "",
  sortBy: "",
  sortDir: "asc",
  page: 1,
  pageSize: 50,
  execution: null,
  jobs: [],
  lastImportError: null,
  showDeleted: false,
  deletedTemplates: [],
  cfKey: "",
  cfValue: ""
};

let exportPollTimer = null;

/** Trường tùy chỉnh điểm bán của dataset (BE đánh dấu `isCustomField`, khóa `OutletCf_<mã>`). */
export function datasetCustomFields(dataset) {
  return normalizeArray(dataset?.fields).filter((f) => f && (f.isCustomField || String(f.key || "").startsWith("OutletCf_")));
}

/** Bộ lọc gửi BE: lựa chọn (có danh sách giá trị) so khớp nguyên giá trị, còn lại tìm chứa chuỗi. */
export function buildReportFieldFilters(dataset, cfKey, cfValue) {
  const value = String(cfValue ?? "").trim();
  if (!cfKey || !value) return [];
  const field = datasetCustomFields(dataset).find((f) => f.key === cfKey);
  if (!field) return [];
  return [{ key: cfKey, value, match: normalizeArray(field.options).length ? "equals" : "contains" }];
}

function buildAuthHeaders(extra = {}) {
  const headers = { ...extra };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (state.groupId) headers["X-Company-Group-Id"] = state.groupId;
  else if (state.companyId) headers["X-Company-Id"] = state.companyId;
  return headers;
}

async function downloadAuthorizedBinary(url, fallbackName) {
  const res = await fetch(url, { headers: buildAuthHeaders() });
  if (!res.ok) {
    let msg = `Không thể tải tệp (${res.status}).`;
    try {
      const err = await res.json();
      msg = err?.error || err?.message || msg;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const disp = res.headers.get("content-disposition") || "";
  const match = disp.match(/filename\*?=(?:UTF-8'')?["']?([^;"'\n]+)["']?/i);
  const fileName = match ? decodeURIComponent(match[1]) : fallbackName;
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
}

function stopExportPolling() {
  if (exportPollTimer) {
    clearInterval(exportPollTimer);
    exportPollTimer = null;
  }
}

export function renderTemplateCellErrorsHtml(errPayload) {
  if (!errPayload) return "";
  const errors = Array.isArray(errPayload.errors) ? errPayload.errors : [];
  const allowed = Array.isArray(errPayload.allowedVariables) ? errPayload.allowedVariables : [];
  const rowsHtml = errors.map((e) => `
    <tr>
      <td><code>${escapeHtml(e.sheet || "TEMPLATE")}</code></td>
      <td><span class="badge badge-danger">${escapeHtml(e.cell || "—")}</span></td>
      <td><strong>${escapeHtml(e.header || "—")}</strong></td>
      <td><code>${escapeHtml(e.value ?? "")}</code></td>
      <td>${escapeHtml(e.message || "")}</td>
      <td class="text-muted">${escapeHtml(e.suggestion || "")}</td>
    </tr>
  `).join("");

  return `
    <div class="alert-card alert-danger" style="margin-top:14px;padding:14px;border-radius:12px;border:1px solid #fecaca;background:#fef2f2;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <strong style="color:#991b1b;">⚠️ ${escapeHtml(errPayload.error || "Template Excel chứa lỗi công thức hoặc cấu trúc cột")}</strong>
        ${errPayload.sampleDownloadUrl ? `<button type="button" class="button button-sm" data-download-sample-url="${escapeHtml(errPayload.sampleDownloadUrl)}">⬇ Tải lại Template mẫu</button>` : ""}
      </div>
      ${rowsHtml ? `
        <div class="table-wrap" style="margin-top:10px;background:#fff;border-radius:8px;">
          <table class="data-table">
            <thead>
              <tr><th>Sheet</th><th>Ô (Cell)</th><th>Cột</th><th>Giá trị đang nhập</th><th>Lỗi chi tiết</th><th>Gợi ý sửa đúng</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      ` : ""}
      ${allowed.length ? `
        <div style="margin-top:10px;font-size:12px;color:#7f1d1d;">
          <strong>Biến dữ liệu hợp lệ của Dataset:</strong>
          ${allowed.map((v) => `<code style="margin-right:6px;padding:1px 5px;background:#fff;border-radius:4px;">${escapeHtml(v)}</code>`).join("")}
        </div>
      ` : ""}
    </div>
  `;
}

export function renderExportQueueHtml(jobs) {
  const list = Array.isArray(jobs) ? jobs : [];
  if (!list.length) {
    return `<div class="muted-note" style="padding:10px 0;">Chưa có tác vụ xuất báo cáo Excel nào trong hàng đợi của công ty này.</div>`;
  }

  return `
    <div class="export-queue-list" style="display:grid;gap:10px;">
      ${list.map((job) => {
        const status = String(job.status || "Queued");
        const pct = Math.max(0, Math.min(100, Number(job.progressPercent ?? 0)));
        const tone = status === "Completed" ? "success" : status === "Failed" ? "danger" : status === "Processing" ? "info" : "warning";
        const label = status === "Completed" ? "Hoàn tất" : status === "Failed" ? "Thất bại" : status === "Processing" ? "Đang xử lý" : "Đang xếp hàng";
        return `
          <div class="export-job-card" data-job-id="${escapeHtml(job.jobId || job.id)}" style="padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--surface);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
              <div>
                <strong>${escapeHtml(job.templateName || "Báo cáo Excel")}</strong>
                ${job.templateCode ? `<span class="badge" style="margin-left:6px;">${escapeHtml(job.templateCode)}</span>` : ""}
                <div style="font-size:12px;color:var(--muted);margin-top:3px;">
                  ${escapeHtml(job.statusMessage || "")}
                  ${job.totalRows > 0 ? ` — <strong>${escapeHtml(String(job.processedRows ?? 0))}/${escapeHtml(String(job.totalRows))}</strong> dòng` : ""}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="badge badge-${tone}">${escapeHtml(label)} (${pct}%)</span>
                ${status === "Completed" ? `<button type="button" class="button button-primary button-sm" data-export-download="${escapeHtml(job.jobId || job.id)}" data-file-name="${escapeHtml(job.fileName || "bao-cao.xlsx")}">⬇ Tải Excel (3 Sheet)</button>` : ""}
                ${status === "Failed" ? `<button type="button" class="button button-sm" data-export-retry="${escapeHtml(job.jobId || job.id)}">↻ Thử lại</button>` : ""}
              </div>
            </div>
            <div style="margin-top:8px;height:6px;background:var(--surface-subtle,#eef2f7);border-radius:999px;overflow:hidden;">
              <div style="height:100%;width:${pct}%;background:${status === "Failed" ? "#dc2626" : status === "Completed" ? "#16a34a" : "var(--accent,#d91b3b)"};transition:width 0.3s ease;"></div>
            </div>
            ${job.errorMessage ? `<div style="margin-top:6px;font-size:12px;color:#b91c1c;">Lỗi: ${escapeHtml(job.errorMessage)}</div>` : ""}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function formatCellByType(value, dataType) {
  if (value === null || value === undefined || value === "") return "—";
  if (dataType === "money" || dataType === "number") {
    const num = Number(value);
    return Number.isFinite(num) ? num.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) : escapeHtml(String(value));
  }
  if (dataType === "percent") {
    const num = Number(value);
    return Number.isFinite(num) ? `${num.toFixed(2)}%` : escapeHtml(String(value));
  }
  return escapeHtml(String(value));
}

/** Tab quản lý mẫu: cần quyền tạo mẫu báo cáo (ở chế độ tập đoàn luôn ẩn vì chỉ xem). */
function canManageTemplates() {
  return hasPermission("reports", "create");
}

export async function renderDynamicReportsPage(pageId, content, navContext = null) {
  stopExportPolling();
  const REPORT_STATE = getViewState("dynamic-reports", REPORT_DEFAULTS);
  const isSingleReportView = pageId === "dynamic-report" || Boolean(navContext?.reportTemplateId);
  if (navContext?.reportTemplateId) {
    REPORT_STATE.selectedTemplateId = navContext.reportTemplateId;
    REPORT_STATE.tab = "viewer";
    REPORT_STATE.page = 1;
  } else if (pageId === "dynamic-reports" && !["viewer", "templates", "queue"].includes(REPORT_STATE.tab)) {
    REPORT_STATE.tab = "viewer";
  }

  setBreadcrumbs(isSingleReportView && navContext?.label ? `Báo cáo động / ${navContext.label}` : "Thiết kế & xuất báo cáo động (.xlsx)");
  content.innerHTML = `
    ${pageHeading(
      isSingleReportView && navContext?.label ? navContext.label : "Báo cáo động theo mẫu Excel (.xlsx)",
      "Mỗi công ty tự tải tệp mẫu, chỉnh công thức & nhập ngược lên hệ thống. Mặc định xem dạng bảng 50/100/200 dòng và xuất Excel qua hàng đợi bất đồng bộ."
    )}
    <div id="dynamic-reports-tabs"></div>
    <div id="dynamic-reports-body">${loadingPanel()}</div>
  `;

  async function refreshMetadata() {
    // Lỗi tải dataset/mẫu báo cáo được ném ra để hiện khung lỗi; hàng đợi xuất lỗi thì coi như rỗng.
    const [datasets, templates, jobs] = await Promise.all([
      api("/api/dms/report-templates/datasets"),
      api("/api/dms/report-templates"),
      api("/api/dms/report-templates/export-jobs").catch(() => [])
    ]);
    if (!isViewActive(content)) return;
    REPORT_STATE.datasets = normalizeArray(datasets);
    REPORT_STATE.templates = normalizeArray(templates);
    REPORT_STATE.jobs = normalizeArray(jobs);
    if (REPORT_STATE.showDeleted && hasPermission("reports", "restore")) {
      REPORT_STATE.deletedTemplates = normalizeArray(
        await api(withDeletedQuery("/api/dms/report-templates", true)).catch(() => [])
      );
    } else {
      REPORT_STATE.deletedTemplates = [];
    }
    if (!REPORT_STATE.selectedTemplateId && REPORT_STATE.templates.length > 0) {
      REPORT_STATE.selectedTemplateId = REPORT_STATE.templates[0].id;
    } else if (REPORT_STATE.selectedTemplateId && !REPORT_STATE.templates.some((x) => x.id === REPORT_STATE.selectedTemplateId)) {
      REPORT_STATE.selectedTemplateId = REPORT_STATE.templates[0]?.id || "";
    }
  }

  async function refreshJobsOnly(showFeedback = false) {
    try {
      const jobs = normalizeArray(await api("/api/dms/report-templates/export-jobs"));
      if (!isViewActive(content)) return;
      REPORT_STATE.jobs = jobs;
      const queueBox = $("#export-queue-panel-body");
      if (queueBox) {
        queueBox.innerHTML = renderExportQueueHtml(jobs);
        bindQueueActions(queueBox);
      }
      const hasActive = jobs.some((j) => j.status === "Queued" || j.status === "Processing");
      if (!hasActive) stopExportPolling();
      if (showFeedback) toast(t("Đã cập nhật trạng thái hàng đợi xuất Excel."), "success");
    } catch (err) {
      if (showFeedback) toast(err.message || t("Không thể cập nhật trạng thái hàng đợi."), "error");
    }
  }

  function ensurePollingIfActive() {
    const hasActive = REPORT_STATE.jobs.some((j) => j.status === "Queued" || j.status === "Processing");
    if (hasActive && !exportPollTimer) {
      exportPollTimer = setInterval(() => {
        // Dừng polling khi màn hình báo cáo không còn hiển thị (đã chuyển trang hoặc mở lại màn hình).
        if (!isViewActive(content) || !document.getElementById("dynamic-reports-body")) {
          stopExportPolling();
          return;
        }
        refreshJobsOnly();
      }, 1500);
    } else if (!hasActive) {
      stopExportPolling();
    }
  }

  function bindQueueActions(rootEl) {
    $$("[data-export-download]", rootEl).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.dataset.exportDownload;
        const fileName = btn.dataset.fileName || "bao-cao.xlsx";
        btn.disabled = true;
        try {
          await downloadAuthorizedBinary(`/api/dms/report-templates/export-jobs/${jobId}/download`, fileName);
          toast(t("Đã tải file Excel 3 sheet thành công."), "success");
        } catch (err) {
          toast(err.message, "error");
        } finally {
          btn.disabled = false;
        }
      });
    });

    $$("[data-export-retry]", rootEl).forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.dataset.exportRetry;
        btn.disabled = true;
        try {
          await api(`/api/dms/report-templates/export-jobs/${jobId}/retry`, { method: "POST" });
          toast(t("Đã đưa tác vụ vào hàng đợi chạy lại."), "success");
          await refreshJobsOnly();
          ensurePollingIfActive();
        } catch (err) {
          toast(err.message, "error");
          btn.disabled = false;
        }
      });
    });
  }

  function selectedDataset() {
    const tpl = REPORT_STATE.templates.find((x) => x.id === REPORT_STATE.selectedTemplateId);
    return REPORT_STATE.datasets.find((d) => d.key === tpl?.datasetKey) || null;
  }

  function currentFieldFilters() {
    return buildReportFieldFilters(selectedDataset(), REPORT_STATE.cfKey, REPORT_STATE.cfValue);
  }

  async function runExecuteReport() {
    if (!REPORT_STATE.selectedTemplateId) {
      REPORT_STATE.execution = null;
      return;
    }
    REPORT_STATE.execution = await api(`/api/dms/report-templates/${REPORT_STATE.selectedTemplateId}/execute`, {
      method: "POST",
      body: {
        fromDate: REPORT_STATE.fromDate || null,
        toDate: REPORT_STATE.toDate || null,
        search: REPORT_STATE.search || null,
        sortBy: REPORT_STATE.sortBy || null,
        sortDir: REPORT_STATE.sortDir || "asc",
        page: REPORT_STATE.page,
        pageSize: REPORT_STATE.pageSize,
        fieldFilters: currentFieldFilters()
      }
    });
  }

  function renderTabsHeader() {
    const tabsHost = $("#dynamic-reports-tabs");
    if (!tabsHost) return;
    const activeCount = REPORT_STATE.jobs.filter((j) => j.status === "Queued" || j.status === "Processing").length;
    const tabs = [
      { value: "viewer", label: "Xem báo cáo" },
      { value: "queue", label: `Hàng đợi xuất Excel${activeCount ? ` (${activeCount} đang chạy)` : ""}` }
    ];
    if (canManageTemplates()) {
      tabs.splice(1, 0, { value: "templates", label: `Quản lý mẫu báo cáo (${REPORT_STATE.templates.length})` });
    }
    tabsHost.innerHTML = renderTabs(tabs, REPORT_STATE.tab);
    $$("[data-tab]", tabsHost).forEach((btn) => {
      btn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        REPORT_STATE.tab = btn.dataset.tab || "viewer";
        renderTabsHeader();
        await drawCurrentTab();
      });
    });
  }

  async function drawViewerTab(host) {
    if (!REPORT_STATE.templates.length) {
      host.innerHTML = `
        <div class="panel">
          <h3>Chưa có mẫu báo cáo nào cho công ty hiện tại</h3>
          <p class="muted-note">Quản trị viên công ty hãy chuyển sang tab <strong>Quản lý mẫu báo cáo</strong> để tải tệp mẫu <code>.xlsx</code>, sửa công thức rồi nhập ngược vào hệ thống.</p>
        </div>
      `;
      return;
    }

    if (!REPORT_STATE.execution || REPORT_STATE.execution.reportId !== REPORT_STATE.selectedTemplateId) {
      await runExecuteReport().catch((err) => {
        REPORT_STATE.execution = { error: err.message };
      });
      if (!isViewActive(content)) return;
    }

    const exec = REPORT_STATE.execution;
    const total = Number(exec?.total ?? 0);
    const pageSize = Number(exec?.pageSize ?? REPORT_STATE.pageSize);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const columns = Array.isArray(exec?.columns) ? exec.columns : [];
    const items = Array.isArray(exec?.items) ? exec.items : [];
    const summaryRow = exec?.summaryRow || {};
    const cfFields = datasetCustomFields(selectedDataset());
    if (REPORT_STATE.cfKey && !cfFields.some((f) => f.key === REPORT_STATE.cfKey)) {
      REPORT_STATE.cfKey = "";
      REPORT_STATE.cfValue = "";
    }
    const activeCf = cfFields.find((f) => f.key === REPORT_STATE.cfKey);
    const cfOptions = normalizeArray(activeCf?.options);
    const cfFilterHtml = cfFields.length ? `
          <label class="field" style="min-width:190px;">
            <span>${escapeHtml(t("Lọc theo trường tùy chỉnh"))}</span>
            <select id="rpt-cf-key" class="select-control">
              <option value="">${escapeHtml(t("Không lọc"))}</option>
              ${cfFields.map((f) => `<option value="${escapeHtml(f.key)}" ${f.key === REPORT_STATE.cfKey ? "selected" : ""}>${escapeHtml(f.label || f.key)}</option>`).join("")}
            </select>
          </label>
          <label class="field" style="min-width:170px;">
            <span>${escapeHtml(t("Giá trị"))}</span>
            ${cfOptions.length
              ? `<select id="rpt-cf-value" class="select-control" ${activeCf ? "" : "disabled"}><option value="">${escapeHtml(t("Tất cả"))}</option>${cfOptions.map((o) => `<option value="${escapeHtml(o)}" ${String(o) === REPORT_STATE.cfValue ? "selected" : ""}>${escapeHtml(o)}</option>`).join("")}</select>`
              : `<input id="rpt-cf-value" type="search" class="input-control" value="${escapeHtml(REPORT_STATE.cfValue)}" ${activeCf ? "" : "disabled"} placeholder="${escapeHtml(t("Nhập giá trị cần lọc"))}">`}
          </label>` : "";
    const canExport = hasPermission("reports", "export");

    host.innerHTML = `
      <div class="panel" style="margin-bottom:14px;">
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
          <label class="field" style="min-width:240px;flex:1;">
            <span>Chọn mẫu báo cáo công ty</span>
            <select id="rpt-select-template" class="select-control">
              ${REPORT_STATE.templates.map((tpl) => `<option value="${escapeHtml(tpl.id)}" ${tpl.id === REPORT_STATE.selectedTemplateId ? "selected" : ""}>${escapeHtml(tpl.name)} (${escapeHtml(tpl.code)})</option>`).join("")}
            </select>
          </label>
          <label class="field">
            <span>Từ ngày</span>
            <input id="rpt-from-date" type="date" class="input-control" value="${escapeHtml(REPORT_STATE.fromDate)}">
          </label>
          <label class="field">
            <span>Đến ngày</span>
            <input id="rpt-to-date" type="date" class="input-control" value="${escapeHtml(REPORT_STATE.toDate)}">
          </label>
          <label class="field" style="min-width:190px;">
            <span>Tìm nhanh</span>
            <input id="rpt-search" type="search" class="input-control" placeholder="Mã đơn, NPP, điểm bán..." value="${escapeHtml(REPORT_STATE.search)}">
          </label>
          <label class="field">
            <span>Số dòng / trang</span>
            <select id="rpt-page-size" class="select-control">
              ${[50, 100, 200].map((s) => `<option value="${s}" ${Number(REPORT_STATE.pageSize) === s ? "selected" : ""}>${s} dòng</option>`).join("")}
            </select>
          </label>
          ${cfFilterHtml}
          <div style="display:flex;gap:8px;align-items:center;">
            <button id="btn-run-report" type="button" class="button button-primary">↻ ${escapeHtml(t("Chạy báo cáo"))}</button>
            ${canExport ? `<button id="btn-queue-export" type="button" class="button" ${permAttr("reports", "export")} style="border-color:var(--accent);color:var(--accent);">📥 ${escapeHtml(t("Tải Excel (hàng đợi 3 sheet)"))}</button>` : ""}
          </div>
        </div>
      </div>

      ${exec?.error ? `<div class="panel"><div class="error-state" role="alert">${escapeHtml(exec.error)}<br><button type="button" class="button" id="btn-retry-report">${escapeHtml(t("Thử lại"))}</button></div></div>` : `
        <div class="panel" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
            <div>
              <strong>${escapeHtml(exec?.name || "")}</strong>
              <span class="badge" style="margin-left:6px;">${escapeHtml(REPORT_STATE.datasets.find((d) => d.key === exec?.datasetKey)?.name || exec?.datasetKey || "")}</span>
              <span class="muted-note" style="margin-left:8px;">Tổng cộng: <strong>${total}</strong> dòng</span>
            </div>
            <div style="font-size:12px;color:var(--muted);">
              Mọi công thức (<code>ƒx</code>) đã được máy chủ tính sẵn toàn bộ các dòng bên dưới.
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  ${columns.map((c) => `
                    <th class="sortable-th ${REPORT_STATE.sortBy === c.columnKey ? "is-sorted" : ""}" data-sort-col="${escapeHtml(c.columnKey)}" title="${escapeHtml(c.formulaExpression || "")}">
                      ${escapeHtml(c.headerTitle)}
                      ${c.sourceType === "Formula" ? `<span class="badge badge-info" style="margin-left:4px;">ƒx</span>` : ""}
                    </th>
                  `).join("")}
                </tr>
              </thead>
              <tbody>
                ${items.length ? items.map((row, idx) => `
                  <tr>
                    <td>${((REPORT_STATE.page - 1) * pageSize) + idx + 1}</td>
                    ${columns.map((c) => `
                      <td style="${["money", "number", "percent"].includes(c.dataType) ? "text-align:right;font-variant-numeric:tabular-nums;" : ""}">
                        ${formatCellByType(row[c.columnKey], c.dataType)}
                      </td>
                    `).join("")}
                  </tr>
                `).join("") : `<tr><td colspan="${columns.length + 1}" style="text-align:center;padding:24px;color:var(--muted);">Không có dữ liệu phù hợp bộ lọc.</td></tr>`}
              </tbody>
              ${columns.some((c) => summaryRow[c.columnKey] !== undefined && summaryRow[c.columnKey] !== null) ? `
                <tfoot>
                  <tr style="font-weight:700;background:var(--surface-subtle);">
                    <td>Σ</td>
                    ${columns.map((c) => `
                      <td style="${["money", "number", "percent"].includes(c.dataType) ? "text-align:right;" : ""}">
                        ${summaryRow[c.columnKey] !== undefined && summaryRow[c.columnKey] !== null
                          ? formatCellByType(summaryRow[c.columnKey], c.dataType)
                          : (c.columnIndex === 1 ? "Tổng / tóm tắt" : "")}
                      </td>
                    `).join("")}
                  </tr>
                </tfoot>
              ` : ""}
            </table>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;flex-wrap:wrap;gap:8px;">
            <span class="muted-note">Trang <strong>${REPORT_STATE.page}</strong> / ${totalPages} (Hiển thị ${items.length} / ${total} dòng)</span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="button button-sm" id="rpt-prev-page" ${REPORT_STATE.page <= 1 ? "disabled" : ""}>← Trang trước</button>
              <button type="button" class="button button-sm" id="rpt-next-page" ${REPORT_STATE.page >= totalPages ? "disabled" : ""}>Trang sau →</button>
            </div>
          </div>
        </div>
      `}

      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <h4 style="margin:0;">Trạng thái hàng đợi xuất Excel (.xlsx)</h4>
          <button id="btn-refresh-jobs" type="button" class="button button-sm">↻ Làm mới trạng thái</button>
        </div>
        <div id="export-queue-panel-body">${renderExportQueueHtml(REPORT_STATE.jobs.slice(0, 5))}</div>
      </div>
    `;

    bindQueueActions($("#export-queue-panel-body"));
    ensurePollingIfActive();

    const syncFiltersAndRun = async (resetPage = true) => {
      REPORT_STATE.selectedTemplateId = $("#rpt-select-template")?.value || REPORT_STATE.selectedTemplateId;
      REPORT_STATE.fromDate = $("#rpt-from-date")?.value || "";
      REPORT_STATE.toDate = $("#rpt-to-date")?.value || "";
      REPORT_STATE.search = $("#rpt-search")?.value?.trim() || "";
      REPORT_STATE.pageSize = Number($("#rpt-page-size")?.value || 50);
      REPORT_STATE.cfKey = $("#rpt-cf-key")?.value || "";
      REPORT_STATE.cfValue = REPORT_STATE.cfKey ? String($("#rpt-cf-value")?.value || "").trim() : "";
      if (resetPage) REPORT_STATE.page = 1;
      await runExecuteReport().catch((err) => { REPORT_STATE.execution = { error: err.message }; });
      if (!isViewActive(content)) return;
      await drawViewerTab(host);
    };

    $("#rpt-select-template")?.addEventListener("change", () => syncFiltersAndRun(true));
    $("#rpt-page-size")?.addEventListener("change", () => syncFiltersAndRun(true));
    $("#rpt-search")?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") { ev.preventDefault(); syncFiltersAndRun(true); }
    });
    $("#btn-run-report")?.addEventListener("click", () => syncFiltersAndRun(true));
    $("#btn-retry-report")?.addEventListener("click", () => syncFiltersAndRun(false));
    $("#rpt-cf-key")?.addEventListener("change", () => {
      REPORT_STATE.cfKey = $("#rpt-cf-key")?.value || "";
      REPORT_STATE.cfValue = "";
      syncFiltersAndRun(true);
    });
    $("#rpt-cf-value")?.addEventListener("change", () => syncFiltersAndRun(true));
    $("#rpt-prev-page")?.addEventListener("click", () => {
      if (REPORT_STATE.page > 1) { REPORT_STATE.page -= 1; syncFiltersAndRun(false); }
    });
    $("#rpt-next-page")?.addEventListener("click", () => {
      if (REPORT_STATE.page < totalPages) { REPORT_STATE.page += 1; syncFiltersAndRun(false); }
    });
    $$("[data-sort-col]", host).forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sortCol;
        if (REPORT_STATE.sortBy === key) {
          REPORT_STATE.sortDir = REPORT_STATE.sortDir === "asc" ? "desc" : "asc";
        } else {
          REPORT_STATE.sortBy = key;
          REPORT_STATE.sortDir = "asc";
        }
        syncFiltersAndRun(false);
      });
    });

    $("#btn-refresh-jobs")?.addEventListener("click", () => refreshJobsOnly(true));

    $("#btn-queue-export")?.addEventListener("click", async () => {
      const btn = $("#btn-queue-export");
      btn.disabled = true;
      try {
        const job = await api(`/api/dms/report-templates/${REPORT_STATE.selectedTemplateId}/export-jobs`, {
          method: "POST",
          body: {
            fromDate: REPORT_STATE.fromDate || null,
            toDate: REPORT_STATE.toDate || null,
            search: REPORT_STATE.search || null,
            sortBy: REPORT_STATE.sortBy || null,
            sortDir: REPORT_STATE.sortDir || "asc",
            fieldFilters: currentFieldFilters()
          }
        });
        toast(job?.statusMessage || "Đã đưa báo cáo vào hàng đợi xử lý...", "success");
        await refreshJobsOnly();
        ensurePollingIfActive();
      } catch (err) {
        toast(err.message, "error");
      } finally {
        btn.disabled = false;
      }
    });
  }

  async function drawTemplatesTab(host) {
    const firstDataset = REPORT_STATE.datasets[0]?.key || "sales.orders";
    const selectedDsObj = REPORT_STATE.datasets.find((d) => d.key === firstDataset) || REPORT_STATE.datasets[0];
    const canRestoreTemplates = hasPermission("reports", "restore");
    const canDeleteTemplates = hasPermission("reports", "delete");
    const isDeletedView = Boolean(REPORT_STATE.showDeleted && canRestoreTemplates);
    const activeRows = isDeletedView ? REPORT_STATE.deletedTemplates : REPORT_STATE.templates;

    host.innerHTML = `
      <div class="panel" style="margin-bottom:14px;">
        <h3 style="margin-top:0;">Bước 1 &amp; 2: tải mẫu Excel (.xlsx) &amp; nhập lại kèm công thức</h3>
        <p class="muted-note">Tải tệp Excel mẫu bên dưới -> sửa tên cột hiển thị, điền công thức tính toán vào dòng mẫu -> tải lên lại. Nếu công thức sai biến hoặc vòng lặp, hệ thống báo lỗi chi tiết từng ô.</p>

        <form id="frm-import-template" style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));align-items:end;">
          <label class="field">
            <span>Nguồn dữ liệu</span>
            <select id="tpl-dataset" name="datasetKey" class="select-control">
              ${REPORT_STATE.datasets.map((d) => `<option value="${escapeHtml(d.key)}">${escapeHtml(d.name)}</option>`).join("")}
            </select>
          </label>
          <label class="field">
            <span>Mã báo cáo (duy nhất theo công ty)</span>
            <input name="code" class="input-control" required placeholder="Ví dụ: DOANH-THU-RONG-Q2">
          </label>
          <label class="field">
            <span>Tên báo cáo hiển thị</span>
            <input name="name" class="input-control" required placeholder="Ví dụ: Báo cáo doanh thu ròng quý 2">
          </label>
          <label class="field">
            <span>Phân trang mặc định</span>
            <select name="defaultPageSize" class="select-control">
              <option value="50">50 dòng / trang</option>
              <option value="100">100 dòng / trang</option>
              <option value="200">200 dòng / trang</option>
            </select>
          </label>
          <label class="field">
            <span>Chế độ xuất Excel</span>
            <select name="outputMode" class="select-control">
              <option value="FormulaWithCachedValue">Số đã tính sẵn + sheet diễn giải công thức</option>
              <option value="ValuesOnly">Chỉ xuất giá trị đã tính</option>
            </select>
          </label>
          <label class="field">
            <span>Tệp mẫu đã chỉnh công thức (.xlsx)</span>
            <input id="tpl-file-input" type="file" accept=".xlsx" class="input-control">
          </label>
          <div style="display:flex;gap:8px;grid-column:1/-1;flex-wrap:wrap;">
            <button id="btn-download-sample" type="button" class="button">⬇ Tải mẫu Excel (.xlsx) theo nguồn dữ liệu</button>
            <button id="btn-submit-template" type="submit" class="button button-primary" ${permAttr("reports", "create")} data-write-action>⬆ Nhập &amp; lưu mẫu báo cáo cho công ty</button>
          </div>
        </form>
        <div id="tpl-dataset-fields" style="margin-top:12px;font-size:12px;color:var(--muted);">
          ${selectedDsObj ? `<strong>Các trường dữ liệu hỗ trợ công thức:</strong> ${(selectedDsObj.fields || []).map((f) => `<code style="margin-right:6px;">${escapeHtml(f.label || f.name || f.key)}</code>`).join("")}` : ""}
        </div>
        <div id="tpl-import-error-box">${REPORT_STATE.lastImportError ? renderTemplateCellErrorsHtml(REPORT_STATE.lastImportError) : ""}</div>
      </div>

      <div class="panel" style="padding:0;overflow:hidden;">
        <div style="padding:14px 18px 10px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <h3 style="margin:0;">${escapeHtml(isDeletedView ? "Mẫu báo cáo đã xóa (thùng rác)" : "Danh sách mẫu báo cáo của công ty hiện tại")}</h3>
          ${canRestoreTemplates ? `<select id="tpl-trash-filter" class="filter-control" aria-label="Trạng thái thùng rác">
            <option value="active" ${!isDeletedView ? "selected" : ""}>Đang hoạt động</option>
            <option value="deleted" ${isDeletedView ? "selected" : ""}>Đã xóa (thùng rác)</option>
          </select>` : ""}
        </div>
        <div id="tpl-action-bar" class="table-action-bar"></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="col-select"><input type="checkbox" id="tpl-select-all" class="table-checkbox" aria-label="Chọn tất cả" ${activeRows.length === 0 ? "disabled" : ""}></th>
                <th>Mã</th><th>Tên báo cáo</th><th>Nguồn dữ liệu</th><th>Phân trang</th><th>Số cột (công thức)</th><th>Phiên bản</th>
                ${isDeletedView ? "<th>Thời điểm xóa</th><th>Người xóa</th>" : ""}
              </tr>
            </thead>
            <tbody>
              ${activeRows.length ? activeRows.map((tpl) => {
                const dsName = REPORT_STATE.datasets.find((d) => d.key === tpl.datasetKey)?.name || tpl.datasetKey;
                return `
                <tr data-row-id="${escapeHtml(tpl.id)}">
                  <td class="col-select" data-label="Chọn"><input type="checkbox" class="table-checkbox tpl-row-cb" data-id="${escapeHtml(tpl.id)}" aria-label="Chọn mẫu báo cáo"></td>
                  <td><span class="cell-primary">${escapeHtml(tpl.code)}</span></td>
                  <td><span class="cell-primary">${escapeHtml(tpl.name)}</span>${tpl.description ? `<div class="cell-secondary">${escapeHtml(tpl.description)}</div>` : ""}</td>
                  <td>${escapeHtml(dsName)}</td>
                  <td>${tpl.defaultPageSize} dòng</td>
                  <td>${(tpl.columns || []).length} (${(tpl.columns || []).filter((c) => c.sourceType === "Formula").length} ƒx)</td>
                  <td>v${tpl.version || 1}</td>
                  ${isDeletedView ? `<td>${escapeHtml(formatValue(tpl.deletedAt, "deletedAt"))}</td><td>${escapeHtml(tpl.deletedBy || "—")}</td>` : ""}
                </tr>
              `;
              }).join("") : `<tr><td colspan="${isDeletedView ? 9 : 7}" style="text-align:center;padding:20px;color:var(--muted);">${escapeHtml(isDeletedView ? "Không có mẫu báo cáo nào trong thùng rác." : "Chưa có mẫu báo cáo nào. Hãy tải mẫu và nhập lên ở trên.")}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $("#tpl-dataset")?.addEventListener("change", (ev) => {
      const ds = REPORT_STATE.datasets.find((d) => d.key === ev.target.value);
      const box = $("#tpl-dataset-fields");
      if (box && ds) {
        box.innerHTML = `<strong>Các trường dữ liệu hỗ trợ công thức:</strong> ${(ds.fields || []).map((f) => `<code style="margin-right:6px;">${escapeHtml(f.label || f.name || f.key)}</code>`).join("")}`;
      }
    });

    $("#btn-download-sample")?.addEventListener("click", async () => {
      const dsKey = $("#tpl-dataset")?.value || "sales.orders";
      try {
        await downloadAuthorizedBinary(`/api/dms/report-templates/sample-xlsx?dataset=${encodeURIComponent(dsKey)}`, `template-${dsKey}.xlsx`);
        toast(t("Đã tải Template Excel mẫu."), "success");
      } catch (err) {
        toast(err.message, "error");
      }
    });

    $$("[data-download-sample-url]", host).forEach((b) => {
      b.addEventListener("click", () => downloadAuthorizedBinary(b.dataset.downloadSampleUrl, "template-mau.xlsx").catch((e) => toast(e.message, "error")));
    });

    $("#frm-import-template")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const file = $("#tpl-file-input")?.files?.[0];
      let fileBase64 = null;
      if (file) {
        fileBase64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Không đọc được file Excel đã chọn."));
          reader.readAsDataURL(file);
        });
      }

      const btn = $("#btn-submit-template");
      btn.disabled = true;
      REPORT_STATE.lastImportError = null;
      try {
        const res = await fetch("/api/dms/report-templates/import", {
          method: "POST",
          headers: buildAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            code: String(fd.get("code") || "").trim(),
            name: String(fd.get("name") || "").trim(),
            datasetKey: String(fd.get("datasetKey") || "sales.orders"),
            defaultPageSize: Number(fd.get("defaultPageSize") || 50),
            outputMode: String(fd.get("outputMode") || "FormulaWithCachedValue"),
            fileName: file?.name || null,
            fileBase64
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (Array.isArray(data?.errors) && data.errors.length > 0) {
            REPORT_STATE.lastImportError = data;
            const errBox = $("#tpl-import-error-box");
            if (errBox) {
              errBox.innerHTML = renderTemplateCellErrorsHtml(data);
              $$("[data-download-sample-url]", errBox).forEach((b) => {
                b.addEventListener("click", () => downloadAuthorizedBinary(b.dataset.downloadSampleUrl, "template-mau.xlsx").catch((e) => toast(e.message, "error")));
              });
            }
            toast(data?.error || "Import Template thất bại, kiểm tra chi tiết từng ô.", "error");
          } else {
            toast(extractErrorMessage(data, res.status), "error");
          }
          return;
        }
        toast(t("Đã kiểm lỗi & lưu Template báo cáo cho công ty thành công."), "success");
        await refreshMetadata();
        REPORT_STATE.selectedTemplateId = data.id || REPORT_STATE.selectedTemplateId;
        REPORT_STATE.tab = "viewer";
        REPORT_STATE.execution = null;
        renderTabsHeader();
        await drawCurrentTab();
      } catch (err) {
        toast(err.message, "error");
      } finally {
        btn.disabled = false;
      }
    });

    const selectedTplIds = new Set();
    const tplMap = new Map(activeRows.map((tItem) => [String(tItem.id), tItem]));
    $("#tpl-trash-filter", host)?.addEventListener("change", async (ev) => {
      REPORT_STATE.showDeleted = ev.target.value === "deleted";
      await refreshMetadata();
      await drawTemplatesTab(host);
    });
    const openCloneTemplateModal = (tpl) => {
      const companies = (state.companies || []).filter((c) => c.id !== state.companyId);
      if (!companies.length) {
        toast(t("Không có công ty đích nào khác thuộc quyền quản trị."), "warning");
        return;
      }
      showModal(
        `Sao chép mẫu "${tpl?.name || ""}"`,
        "Sao chép mẫu báo cáo này sang một công ty khác trong tập đoàn.",
        `<form id="frm-clone-tpl">
          <div class="form-grid">
            <label class="field full"><span>Công ty nhận bản sao *</span>
              <select name="targetCompanyId" class="select-control" required>
                ${companies.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.code)})</option>`).join("")}
              </select>
            </label>
            <label class="field full"><span>Mã báo cáo tại công ty đích (tùy chọn)</span>
              <input name="newCode" class="input-control" placeholder="Để trống nếu giữ nguyên mã">
            </label>
          </div>
          <div class="form-error" id="modal-error"></div>
          <div class="modal-actions">
            <button type="button" class="button" data-action="close-modal">Hủy</button>
            <button type="submit" class="button button-primary">Xác nhận sao chép</button>
          </div>
        </form>`,
        false
      );
      $("#frm-clone-tpl")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = $("#modal-error");
        if (errEl) errEl.textContent = "";
        const fd = new FormData(e.currentTarget);
        try {
          await api(`/api/dms/report-templates/${tpl.id}/clone-to`, {
            method: "POST",
            body: {
              targetCompanyId: fd.get("targetCompanyId"),
              newCode: String(fd.get("newCode") || "").trim() || null
            }
          });
          closeModal();
          toast(t("Đã sao chép mẫu báo cáo sang công ty đích."), "success");
        } catch (err) {
          if (errEl) errEl.textContent = err.message;
          toast(err.message, "error");
        }
      });
    };

    const syncTplActionBar = () => {
      const bar = $("#tpl-action-bar", host);
      if (!bar) return;
      const ids = [...selectedTplIds].filter((id) => tplMap.has(id));
      const selectAllEl = $("#tpl-select-all", host);
      if (selectAllEl) {
        selectAllEl.checked = activeRows.length > 0 && ids.length === activeRows.length;
        selectAllEl.indeterminate = ids.length > 0 && ids.length < activeRows.length;
      }
      $$(".tpl-row-cb", host).forEach((cb) => {
        cb.checked = selectedTplIds.has(String(cb.dataset.id));
      });
      $$("tbody tr[data-row-id]", host).forEach((tr) => {
        tr.classList?.toggle("is-selected", selectedTplIds.has(String(tr.dataset.rowId)));
      });
      bar.classList?.toggle("has-selection", ids.length > 0);

      if (isDeletedView) {
        if (ids.length === 0) {
          bar.innerHTML = `
            <div class="action-bar-info"><span class="action-bar-hint">Đang xem dữ liệu đã xóa — tích chọn 1 hoặc nhiều dòng để khôi phục</span></div>
            <div class="action-bar-buttons"><button type="button" class="text-button" disabled>↺ Khôi phục</button></div>
          `;
          return;
        }
        bar.innerHTML = `
          <div class="action-bar-info"><span class="badge badge-info">Đã chọn ${ids.length} dòng</span><button type="button" class="text-button" id="tpl-clear-sel">Bỏ chọn</button></div>
          <div class="action-bar-buttons">
            <button type="button" class="button button-primary button-small" id="tpl-bulk-restore">↺ Khôi phục${ids.length > 1 ? ` đã chọn (${ids.length})` : ""}</button>
          </div>
        `;
        $("#tpl-clear-sel", bar)?.addEventListener("click", () => { selectedTplIds.clear(); syncTplActionBar(); });
        $("#tpl-bulk-restore", bar)?.addEventListener("click", async () => {
          if (!confirm(t(`Khôi phục ${ids.length} mẫu báo cáo đã chọn?`))) return;
          try {
            const res = await api("/api/dms/restore", { method: "POST", body: { resource: "report-templates", ids } });
            toast(t(`Đã khôi phục ${res?.restoredCount ?? ids.length} mẫu báo cáo.`), "success");
            await refreshMetadata();
            renderTabsHeader();
            await drawTemplatesTab(host);
          } catch (err) { toast(err.message, "error"); }
        });
        return;
      }

      if (ids.length === 0) {
        bar.innerHTML = `
          <div class="action-bar-info"><span class="action-bar-hint">Tích chọn 1 dòng để xem/sao chép/xóa, hoặc nhiều dòng để xóa hàng loạt</span></div>
          <div class="action-bar-buttons">
            <button type="button" class="text-button" disabled>👁 Xem</button>
            <button type="button" class="text-button" disabled>⧉ Sao chép sang công ty khác</button>
            <button type="button" class="text-button button-danger" disabled>🗑 Xóa</button>
          </div>
        `;
        return;
      }
      if (ids.length === 1) {
        const tpl = tplMap.get(ids[0]);
        bar.innerHTML = `
          <div class="action-bar-info"><span class="badge badge-info">Đã chọn 1 dòng</span><button type="button" class="text-button" id="tpl-clear-sel">Bỏ chọn</button></div>
          <div class="action-bar-buttons">
            <button type="button" class="text-button" data-open-tpl="${escapeHtml(tpl.id)}">👁 Xem</button>
            ${canManageTemplates() ? `<button type="button" class="text-button" data-clone-tpl="${escapeHtml(tpl.id)}">⧉ Sao chép sang công ty khác</button>` : ""}
            ${canDeleteTemplates ? `<button type="button" class="text-button button-danger" data-del-tpl="${escapeHtml(tpl.id)}">🗑 Xóa</button>` : ""}
          </div>
        `;
      } else {
        bar.innerHTML = `
          <div class="action-bar-info"><span class="badge badge-info">Đã chọn ${ids.length} dòng</span><button type="button" class="text-button" id="tpl-clear-sel">Bỏ chọn</button></div>
          <div class="action-bar-buttons">
            <button type="button" class="text-button" disabled title="Chỉ áp dụng khi chọn 1 dòng">👁 Xem</button>
            <button type="button" class="text-button" disabled title="Chỉ áp dụng khi chọn 1 dòng">⧉ Sao chép sang công ty khác</button>
            ${canDeleteTemplates ? `<button type="button" class="text-button button-danger" id="tpl-bulk-del">🗑 Xóa đã chọn (${ids.length})</button>` : ""}
          </div>
        `;
      }

      $("#tpl-clear-sel", bar)?.addEventListener("click", () => { selectedTplIds.clear(); syncTplActionBar(); });
      $$("[data-open-tpl]", bar).forEach((b) => {
        b.addEventListener("click", async () => {
          REPORT_STATE.selectedTemplateId = b.dataset.openTpl;
          REPORT_STATE.execution = null;
          REPORT_STATE.page = 1;
          REPORT_STATE.tab = "viewer";
          renderTabsHeader();
          await drawCurrentTab();
        });
      });
      $$("[data-del-tpl]", bar).forEach((b) => {
        b.addEventListener("click", async () => {
          try {
            await api(`/api/dms/report-templates/${b.dataset.delTpl}`, { method: "DELETE" });
            toast(t("Đã vô hiệu hóa Template."), "success");
            await refreshMetadata();
            renderTabsHeader();
            await drawCurrentTab();
          } catch (err) { toast(err.message, "error"); }
        });
      });
      $$("[data-clone-tpl]", bar).forEach((b) => {
        b.addEventListener("click", () => {
          const tpl = tplMap.get(String(b.dataset.cloneTpl));
          if (tpl) openCloneTemplateModal(tpl);
        });
      });
      $("#tpl-bulk-del", bar)?.addEventListener("click", async () => {
        if (!confirm(t(`Xác nhận vô hiệu hóa ${ids.length} mẫu báo cáo đã chọn?`))) return;
        let ok = 0;
        for (const id of ids) {
          try { await api(`/api/dms/report-templates/${encodeURIComponent(id)}`, { method: "DELETE" }); ok += 1; } catch {}
        }
        toast(t(`Đã vô hiệu hóa ${ok}/${ids.length} mẫu báo cáo.`), ok === ids.length ? "success" : "warning");
        await refreshMetadata();
        renderTabsHeader();
        await drawCurrentTab();
      });
    };

    syncTplActionBar();
    $("#tpl-select-all", host)?.addEventListener("change", (ev) => {
      if (ev.target.checked) activeRows.forEach((tItem) => selectedTplIds.add(String(tItem.id)));
      else selectedTplIds.clear();
      syncTplActionBar();
    });
    $$(".tpl-row-cb", host).forEach((cb) => {
      cb.addEventListener("change", (ev) => {
        const id = String(ev.target.dataset.id);
        if (ev.target.checked) selectedTplIds.add(id);
        else selectedTplIds.delete(id);
        syncTplActionBar();
      });
    });
    $$("tbody tr[data-row-id]", host).forEach((tr) => {
      tr.addEventListener("click", (ev) => {
        if (ev.target?.closest?.("input, button, a, label")) return;
        if (globalThis.window?.getSelection?.()?.toString?.()) return;
        const id = String(tr.dataset.rowId);
        if (selectedTplIds.has(id)) selectedTplIds.delete(id);
        else selectedTplIds.add(id);
        syncTplActionBar();
      });
    });
  }

  async function drawQueueTab(host) {
    await refreshJobsOnly();
    if (!isViewActive(content)) return;
    host.innerHTML = `
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <h3 style="margin:0;">Hàng đợi xuất báo cáo Excel bất đồng bộ</h3>
            <p class="muted-note" style="margin:4px 0 0;">Hệ thống giới hạn luồng xử lý nền để đảm bảo hiệu năng máy chủ và cập nhật tiến độ liên tục (0% → 100%) kèm trang diễn giải công thức.</p>
          </div>
          <button id="btn-queue-tab-refresh" type="button" class="button">↻ Cập nhật</button>
        </div>
        <div id="export-queue-panel-body">${renderExportQueueHtml(REPORT_STATE.jobs)}</div>
      </div>
    `;
    bindQueueActions($("#export-queue-panel-body"));
    ensurePollingIfActive();
    $("#btn-queue-tab-refresh")?.addEventListener("click", () => refreshJobsOnly(true));
  }

  async function drawCurrentTab() {
    const body = $("#dynamic-reports-body");
    if (!body) return;
    if (REPORT_STATE.tab === "templates" && canManageTemplates()) return drawTemplatesTab(body);
    if (REPORT_STATE.tab === "queue") return drawQueueTab(body);
    return drawViewerTab(body);
  }

  async function loadDynamicReports() {
    const loadTicket = beginViewLoad(content, "loadDynamicReports");
    try {
      await refreshMetadata();
    } catch (error) {
      if (!loadTicket.isCurrent()) return;
      showLoadError($("#dynamic-reports-body"), error, loadDynamicReports);
      return;
    }
    if (!loadTicket.isCurrent()) return;
    renderTabsHeader();
    await drawCurrentTab();
  }

  await loadDynamicReports();
}
