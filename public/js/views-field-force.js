import {
  $, $$, api, beginViewLoad, isViewActive, escapeHtml, formatDateInput, formatValue, isAbortError,
  loadMasterDataSchema, makeIdempotencyKey, normalizeArray, showModal, closeModal, state, statusBadge, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import { DMS_ROLE_OPTIONS, POSM_MATERIAL_OPTIONS, VISIT_PURPOSE_OPTIONS, pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import {
  applyApiFieldErrors, bindChannelTargets, channelDisplayConfig, channelSuffix, clearFieldErrors, createActionGuard, filterChannelColumns,
  openPageWorkspace, renderDataTable, selectOptionsHtml, showErrorSummary, showFieldErrors, showLoadError, showRecordDetailsModal,
  staticOptionsHtml, trashFilterOptions
} from "./ui-table.js";
import { permAttr } from "./permission-guard.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";

/**
 * Phase 3f: slice Lực lượng bán hàng, tách khỏi views-distribution.js và views-commerce.js:
 * Nhân sự & KPI, Chấm công & lịch công tác, Kế hoạch MCP & viếng thăm, POSM.
 * Mỗi màn/tab dùng state riêng (`getViewState`), lỗi tải hiện khung lỗi kèm "Thử lại", nút ghi khai báo `data-perm` +
 * `data-write-action`, thao tác ghi chống bấm trùng, lỗi form hiện tại field kèm khối tóm tắt; form dài là vùng làm việc
 * trong trang. Kênh GT/MT và Chuỗi ẩn khi ngành hoặc công ty tắt trường Kênh của điểm bán.
 */

export const EMPLOYEE_TABS = Object.freeze(["employees", "kpi-config", "kpis"]);
export const ATTENDANCE_TABS = Object.freeze(["attendance", "work-plans"]);
export const VISIT_TABS = Object.freeze(["plans", "planned", "actual"]);

const ATTENDANCE_EVENT_LABELS = {
  OfficeCheckIn: "Chấm công vào (tại văn phòng)",
  OfficeCheckOut: "Chấm công ra (tại văn phòng)",
  OfflineCheckIn: "Chấm công vào (ngoại tuyến)",
  OfflineCheckOut: "Chấm công ra (ngoại tuyến)",
  DistributorCheckIn: "Check-in điểm bán",
  DistributorCheckOut: "Check-out điểm bán"
};
const WORK_TYPE_LABELS = { BusinessTrip: "Đi công tác", MarketWork: "Đi thị trường", Office: "Làm việc tại văn phòng" };
const WORK_PLAN_STATUS_LABELS = { Pending: "Chờ duyệt", Approved: "Đã duyệt", Rejected: "Từ chối", Returned: "Trả lại", Cancelled: "Đã hủy" };
const FREQUENCY_LABELS = { Weekly: "Hàng tuần", Biweekly: "2 tuần/lần", Monthly: "Hàng tháng" };
const VISIT_STATUS_LABELS = { InProgress: "Đang viếng thăm", Completed: "Hoàn thành" };
const PLANNED_STATUS_LABELS = { Planned: "Dự kiến", Visited: "Đã viếng thăm", Completed: "Hoàn thành", Missed: "Chưa viếng thăm" };
const VISIT_OUTCOME_LABELS = {
  WithOrder: "Có đơn hàng", WithoutOrder: "Không phát sinh đơn", CompletedWithOrder: "Có đơn hàng",
  CompletedNoOrder: "Không phát sinh đơn", Completed: "Hoàn thành", InProgress: "Đang viếng thăm"
};
const POSM_STATUS_LABELS = { Planned: "Dự kiến", Installed: "Đã lắp đặt", Removed: "Đã gỡ bỏ" };
const WEEKDAY_OPTIONS = [[1, "Thứ 2"], [2, "Thứ 3"], [3, "Thứ 4"], [4, "Thứ 5"], [5, "Thứ 6"], [6, "Thứ 7"], [0, "Chủ nhật"]];
const MAX_PLANNED_RANGE_DAYS = 91;

const fieldError = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;
const optionList = (labels, selected = "") => Object.entries(labels).map(([value, label]) => `<option value="${escapeHtml(value)}" ${selected === value ? "selected" : ""}>${escapeHtml(t(label))}</option>`).join("");
const submitButtonOf = (form) => form?.querySelector?.('button[type="submit"]') || null;

/** Lỗi khi lưu form: lỗi theo trường gắn tại field và khối tóm tắt; dữ liệu đã nhập giữ nguyên. */
function showFormApiError(form, error) {
  if (applyApiFieldErrors(form, error)) showErrorSummary(form, error.data.errors);
  else showErrorSummary(form, {}, error?.message || t("Không lưu được dữ liệu."));
}

/** Hiện lỗi kiểm tra phía trình duyệt; trả true khi có lỗi. */
function rejectWithErrors(form, errors) {
  if (!Object.keys(errors).length) return false;
  showFieldErrors(form, errors);
  showErrorSummary(form, errors);
  return true;
}

/** Ghi kết quả danh sách vào state riêng: dạng phân trang `{ total, items }` hoặc mảng (tương thích cũ). */
export function applyFieldForceListResult(view, res) {
  if (res && Array.isArray(res.items)) {
    view.rows = res.items;
    view.total = Number(res.total ?? res.items.length);
  } else {
    view.rows = normalizeArray(res);
    view.total = view.rows.length;
  }
  return view;
}

/** Cấu hình hiện/ẩn Kênh, Chuỗi theo schema điểm bán; lỗi hoặc ngữ cảnh chưa sẵn sàng thì hiện như cũ. */
async function fetchChannelConfig(signal) {
  try {
    return channelDisplayConfig(await loadMasterDataSchema("outlet", signal ? { signal } : {}));
  } catch {
    return channelDisplayConfig(null);
  }
}

/** Giá trị số từ ô nhập; ô trống trả `null`. */
function numberOrNull(value) {
  const text = String(value ?? "").trim();
  return text === "" ? null : Number(text);
}

/** Kiểm tra cặp tọa độ: bắt buộc (check-in, POSM) hoặc tùy chọn nhưng phải đủ cặp (chấm công). */
export function validateCoordinates({ latitude, longitude } = {}, { required = false } = {}) {
  const errors = {};
  const hasLat = latitude !== null && latitude !== undefined && latitude !== "";
  const hasLng = longitude !== null && longitude !== undefined && longitude !== "";
  if (required && !hasLat) errors.latitude = t("Vui lòng nhập vĩ độ.");
  if (required && !hasLng) errors.longitude = t("Vui lòng nhập kinh độ.");
  if (!required && hasLat !== hasLng) errors[hasLat ? "longitude" : "latitude"] = t("Nhập đủ cả vĩ độ và kinh độ.");
  if (hasLat && !(Number(latitude) >= -90 && Number(latitude) <= 90)) errors.latitude = t("Vĩ độ phải trong khoảng -90 đến 90.");
  if (hasLng && !(Number(longitude) >= -180 && Number(longitude) <= 180)) errors.longitude = t("Kinh độ phải trong khoảng -180 đến 180.");
  return errors;
}

/** Kiểm tra khoảng ngày `yyyy-MM-dd`; `maxDays` giới hạn độ dài (lịch dự kiến tối đa 91 ngày như BE). */
export function validateDateRange(from, to, { maxDays = 0, fromKey = "from", toKey = "to" } = {}) {
  const errors = {};
  if (!from) errors[fromKey] = t("Vui lòng chọn từ ngày.");
  if (!to) errors[toKey] = t("Vui lòng chọn đến ngày.");
  if (from && to && String(to) < String(from)) errors[toKey] = t("Đến ngày phải sau hoặc bằng từ ngày.");
  if (!errors[toKey] && from && to && maxDays > 0) {
    const days = Math.round((new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000) + 1;
    if (days > maxDays) errors[toKey] = `${t("Khoảng ngày tối đa")} ${maxDays} ${t("ngày.")}`;
  }
  return errors;
}

/** Kiểm tra form nhân sự (mã chỉ bắt buộc khi tạo mới; mật khẩu tạo tài khoản tùy chọn, tối thiểu 12 ký tự). */
export function validateEmployeeInput(body = {}, { isEdit = false, password = "" } = {}) {
  const errors = {};
  if (!isEdit && !String(body.employeeNumber || "").trim()) errors.employeeNumber = t("Vui lòng nhập mã nhân viên.");
  if (!String(body.fullName || "").trim()) errors.fullName = t("Vui lòng nhập họ và tên.");
  if (password && String(password).length < 12) errors.password = t("Mật khẩu tối thiểu 12 ký tự.");
  return errors;
}

/** Kiểm tra bộ KPI: tên, cấp bậc, hiệu lực, mỗi chỉ tiêu có mục tiêu > 0, trọng số > 0 và tổng trọng số đúng 100%. */
export function validateKpiInput(body = {}) {
  const errors = {};
  if (!String(body.name || "").trim()) errors.name = t("Vui lòng nhập tên bộ KPI.");
  if (!body.dmsRole) errors.dmsRole = t("Vui lòng chọn cấp bậc DMS.");
  if (!body.effectiveFrom) errors.effectiveFrom = t("Vui lòng chọn ngày hiệu lực.");
  if (body.effectiveFrom && body.effectiveTo && String(body.effectiveTo) < String(body.effectiveFrom)) errors.effectiveTo = t("Đến ngày phải sau hoặc bằng từ ngày.");
  const items = normalizeArray(body.items);
  if (!items.length) errors.items = t("Cần ít nhất một chỉ tiêu KPI.");
  items.forEach((item, i) => {
    if (!item.metricKey) errors[`items[${i}].metricKey`] = t("Chọn biến dữ liệu.");
    if (!(Number(item.targetValue) > 0)) errors[`items[${i}].targetValue`] = t("Mục tiêu phải lớn hơn 0.");
    if (!(Number(item.weightPercent) > 0)) errors[`items[${i}].weightPercent`] = t("Trọng số phải lớn hơn 0.");
  });
  const total = items.reduce((sum, item) => sum + Number(item.weightPercent || 0), 0);
  if (items.length && Math.abs(total - 100) > 1e-9) errors.items = `${t("Tổng trọng số phải bằng 100%, hiện là")} ${total}%.`;
  return errors;
}

/** Kiểm tra kế hoạch MCP: điểm bán, nhân sự, chu kỳ, ít nhất một ngày ưu tiên, hiệu lực. */
export function validateVisitPlanInput(body = {}) {
  const errors = {};
  if (!body.outletId) errors.outletId = t("Vui lòng chọn điểm bán.");
  if (!body.employeeId) errors.employeeId = t("Vui lòng chọn nhân sự.");
  if (!body.frequencyType) errors.frequencyType = t("Vui lòng chọn chu kỳ.");
  if (!normalizeArray(body.preferredDays).length) errors.preferredDays = t("Chọn ít nhất một ngày ưu tiên.");
  if (!body.effectiveFrom) errors.effectiveFrom = t("Vui lòng chọn ngày hiệu lực.");
  if (body.effectiveFrom && body.effectiveTo && String(body.effectiveTo) < String(body.effectiveFrom)) errors.effectiveTo = t("Đến ngày phải sau hoặc bằng từ ngày.");
  return errors;
}

export async function renderFieldForcePage(pageId, content) {
  if (pageId === "employees") return renderEmployeesAndKpi(content);
  if (pageId === "attendance") return renderAttendanceAndWorkPlans(content);
  if (pageId === "visits" || pageId === "visit-plans") return renderVisitsWorkspace(content, pageId);
  if (pageId === "posm") return renderPosmPage(content);
}

// ===== Nhân sự & KPI =====
async function renderEmployeesAndKpi(content) {
  setBreadcrumbs("Đội ngũ & KPI");
  if (!EMPLOYEE_TABS.includes(state.tab)) state.tab = "employees";
  const tab = state.tab;
  const actionGuard = createActionGuard();
  const tabs = [
    { label: "Nhân sự & phân công", value: "employees" },
    { label: "Công thức KPI (builder)", value: "kpi-config" },
    { label: "Bảng điểm KPI đội ngũ", value: "kpis" }
  ];
  const topBtn = tab === "employees"
    ? `<button class="button button-primary" id="btn-create-emp" type="button" ${permAttr("employees", "create")} data-write-action>＋ ${escapeHtml(t("Thêm nhân sự"))}</button>`
    : tab === "kpi-config"
      ? `<button class="button button-primary" id="btn-create-kpi" type="button" ${permAttr("kpi", "create")} data-write-action>＋ ${escapeHtml(t("Tạo bộ KPI"))}</button>` : "";
  content.innerHTML = `${pageHeading("Đội ngũ thị trường & KPI động", "Quản lý cây nhân sự kế thừa cha–con, phân công nhà phân phối/địa bàn và công thức KPI tùy biến.", topBtn)}${renderTabs(tabs, tab)}<div id="emp-region">${loadingPanel()}</div>`;
  const region = $("#emp-region");
  let channelConfig = channelDisplayConfig(null);

  if (tab === "employees") return renderEmployeesTab();
  if (tab === "kpi-config") return renderKpiConfigTab();
  return renderKpiScoreTab();

  async function renderEmployeesTab() {
    const view = getViewState("employees", { filters: { showDeleted: false } });
    const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

    function draw() {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "employees",
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; loadEmployees(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadEmployees(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadEmployees(); },
        onSortChange: () => { view.pageNumber = 1; loadEmployees(); },
        columns: filterChannelColumns([["employeeNumber", "Mã NV"], ["fullName", "Họ tên"], ["dmsRole", "Vai trò"], ["businessChannel", "Kênh"], ["team", "Nhóm"], ["jobTitle", "Chức danh"]], channelConfig),
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "assign-employee", label: "Phân công NPP/Địa bàn" }, { id: "delete", label: "Xóa", danger: true }],
        bulkDeleteUrl: "/api/dms/employees",
        ...trashFilterOptions("employees", loadEmployees, "employees", view)
      });
    }

    async function loadEmployees() {
      const loadTicket = beginViewLoad(content, "loadEmployees");
      try {
        const [res, config] = await Promise.all([
          api(withDeletedQuery(`/api/dms/employees?${buildListQuery(view)}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }),
          fetchChannelConfig(loadTicket.signal)
        ]);
        if (!loadTicket.isCurrent()) return;
        channelConfig = config;
        applyFieldForceListResult(view, res);
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadEmployees);
      }
    }

    async function openEmployeeForm(row = null) {
      const isEdit = Boolean(row);
      let roles, emps, dists, chains, terrs;
      try {
        [roles, emps, dists, chains, terrs] = await Promise.all([
          api("/api/dms/roles").then(normalizeArray),
          api("/api/dms/employees").then(normalizeArray),
          api("/api/dms/distributors").then(normalizeArray),
          channelConfig.showChain ? api("/api/dms/chains").then(normalizeArray) : Promise.resolve([]),
          api("/api/dms/territories").then(normalizeArray)
        ]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được dữ liệu cho form nhân sự."), "error");
      }
      if (!isViewActive(content)) return;
      const chVal = row?.businessChannel || "GT";
      const channelControl = channelConfig.showChannel
        ? `<label class="field">${escapeHtml(t("Kênh"))} *<select name="businessChannel" id="ef-ch" required><option value="GT" ${chVal === "GT" ? "selected" : ""}>GT</option><option value="MT" ${chVal === "MT" ? "selected" : ""}>MT</option><option value="Shared" ${chVal === "Shared" ? "selected" : ""}>${escapeHtml(t("Dùng chung (GT & MT)"))}</option></select>${fieldError("businessChannel")}</label>`
        : `<input type="hidden" name="businessChannel" id="ef-ch" value="${escapeHtml(chVal)}">`;
      const ws = openPageWorkspace(region, {
        title: isEdit ? "Cập nhật nhân sự" : "Thêm nhân sự DMS",
        note: channelConfig.showChannel ? "Gắn vai trò động (hoặc mã vai trò), kênh GT/MT/Shared và quản lý trực tiếp (kế thừa cha–con)." : "Gắn vai trò động (hoặc mã vai trò) và quản lý trực tiếp (kế thừa cha–con).",
        bodyHtml: `<form id="emp-form" novalidate><div class="form-grid">
          <label class="field">${escapeHtml(t("Mã nhân viên"))} *<input name="employeeNumber" maxlength="50" value="${escapeHtml(row?.employeeNumber || "")}" ${isEdit ? "readonly" : "required"}>${fieldError("employeeNumber")}</label>
          <label class="field">${escapeHtml(t("Họ và tên"))} *<input name="fullName" maxlength="150" value="${escapeHtml(row?.fullName || "")}" required>${fieldError("fullName")}</label>
          ${channelControl}
          <label class="field">${escapeHtml(t("Vai trò phân quyền"))}<select name="roleId">${selectOptionsHtml(roles, row?.roleId || "", "Chọn vai trò", "id", (r) => `${r.name} (${r.code}${channelConfig.showChannel && r.channel ? ` · ${r.channel}` : ""})`)}</select>${fieldError("roleId")}</label>
          <label class="field">${escapeHtml(t("Cấp bậc DMS (nếu chưa gắn vai trò)"))}<select name="dmsRole">${staticOptionsHtml(DMS_ROLE_OPTIONS, row?.dmsRole || "", "Tự lấy theo vai trò")}</select>${fieldError("dmsRole")}</label>
          <label class="field">${escapeHtml(t("Quản lý trực tiếp (cấp cha)"))}<select name="managerId">${selectOptionsHtml(emps.filter((e) => !isEdit || String(e.id) !== String(row.id)), row?.managerId || "", "Không có", "id", (e) => `${e.fullName} (${e.dmsRole || "NV"})`)}</select>${fieldError("managerId")}</label>
          <label class="field" id="ef-dist-wrap">${escapeHtml(t("Nhà phân phối mặc định"))}<select name="distributorId" id="ef-dist">${selectOptionsHtml(dists, row?.distributorId || "", "Chọn NPP")}</select>${fieldError("distributorId")}</label>
          ${channelConfig.showChain ? `<label class="field" id="ef-chain-wrap">${escapeHtml(t("Chuỗi mặc định (MT)"))}<select name="chainId" id="ef-chain">${selectOptionsHtml(chains, row?.chainId || "", "Chọn chuỗi")}</select>${fieldError("chainId")}</label>` : ""}
          <label class="field">${escapeHtml(t("Địa bàn"))}<select name="territoryId">${selectOptionsHtml(terrs, row?.territoryId || "", "Chọn địa bàn", "id", (x) => `${x.level}: ${x.name}`)}</select>${fieldError("territoryId")}</label>
          <label class="field">${escapeHtml(t("Nhóm công tác"))}<input name="team" maxlength="100" value="${escapeHtml(row?.team || "")}"></label>
          <label class="field">${escapeHtml(t("Chức danh"))}<input name="jobTitle" maxlength="100" value="${escapeHtml(row?.jobTitle || "")}"></label>
          ${!isEdit ? `<label class="field">${escapeHtml(t("Mật khẩu tạo tài khoản (tùy chọn, tối thiểu 12 ký tự)"))}<input name="password" type="password" minlength="12" autocomplete="new-password">${fieldError("password")}</label>` : ""}
        </div><div class="form-error" id="emp-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`
      });
      if (!ws) return;
      bindChannelTargets($("#ef-ch"), { distWrap: $("#ef-dist-wrap"), distSelect: $("#ef-dist"), chainWrap: $("#ef-chain-wrap"), chainSelect: $("#ef-chain") });
      // Nhân sự đã tạo trong phiên form: lỗi khi tạo tài khoản đăng nhập thì lưu lại không tạo nhân sự lần hai.
      let createdEmployee = null;
      const form = $("#emp-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("save-employee", async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const fd = new FormData(form);
          const password = String(fd.get("password") || "");
          const body = {
            employeeNumber: row?.employeeNumber || String(fd.get("employeeNumber") || "").trim(),
            fullName: String(fd.get("fullName") || "").trim(),
            businessChannel: fd.get("businessChannel") || chVal,
            roleId: fd.get("roleId") || null,
            dmsRole: fd.get("dmsRole") || null,
            managerId: fd.get("managerId") || null,
            distributorId: fd.get("distributorId") || null,
            chainId: fd.get("chainId") || null,
            territoryId: fd.get("territoryId") || null,
            team: fd.get("team") || null,
            jobTitle: fd.get("jobTitle") || null,
            isActive: row?.isActive !== false
          };
          if (rejectWithErrors(form, validateEmployeeInput(body, { isEdit, password }))) return;
          try {
            if (isEdit) {
              await api(`/api/dms/employees/${encodeURIComponent(row.id)}`, { method: "PUT", body });
            } else {
              createdEmployee = createdEmployee || await api("/api/dms/employees", { method: "POST", body });
              if (password) {
                await api("/api/auth/users", { method: "POST", body: { userName: body.employeeNumber, password, role: "DmsManager", employeeId: createdEmployee.id } });
              }
            }
            if (!isViewActive(content)) return;
            ws.close();
            toast(isEdit ? "Đã cập nhật nhân sự." : "Đã tạo nhân sự.", "success");
            loadEmployees();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
            if (createdEmployee) showErrorSummary(form, {}, `${t("Đã tạo nhân sự nhưng chưa tạo được tài khoản đăng nhập")}: ${e?.message || ""}`);
          }
        }, submitButtonOf(form));
      });
    }

    async function openAssignmentForm(row) {
      let cur, dists, terrs;
      try {
        [cur, dists, terrs] = await Promise.all([
          api(`/api/dms/employees/${encodeURIComponent(row.id)}/assignments`),
          api("/api/dms/distributors").then(normalizeArray),
          api("/api/dms/territories").then(normalizeArray)
        ]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được phân công hiện tại."), "error");
      }
      if (!isViewActive(content)) return;
      const curDist = new Set(normalizeArray(cur?.distributors).map((x) => String(x.distributorId)));
      const defDist = normalizeArray(cur?.distributors).find((x) => x.isDefault)?.distributorId || "";
      const curTerr = new Set(normalizeArray(cur?.territories).map((x) => String(x.territoryId)));
      const ws = openPageWorkspace(region, {
        title: `${t("Phân công")}: ${row.fullName || ""}`,
        note: "Chọn nhà phân phối phụ trách, nhà phân phối mặc định và địa bàn quản lý.",
        bodyHtml: `<form id="asg-form" novalidate>
          <label class="field">${escapeHtml(t("Nhà phân phối mặc định"))}<select name="defaultDistributorId" id="asg-def-dist">${selectOptionsHtml(dists, defDist, "Không chọn")}</select>${fieldError("defaultDistributorId")}</label>
          <div class="form-section-head"><strong>${escapeHtml(t("Danh sách nhà phân phối phụ trách"))}</strong></div>
          <div class="switch-grid">${dists.map((d) => `<label class="switch-card"><input type="checkbox" name="distIds" value="${escapeHtml(d.id)}" ${curDist.has(String(d.id)) ? "checked" : ""}><div><strong>${escapeHtml(d.name)}</strong><small>${escapeHtml(d.code)}</small></div></label>`).join("") || `<div class="empty-state">${escapeHtml(t("Chưa có nhà phân phối."))}</div>`}</div>
          <div class="form-section-head"><strong>${escapeHtml(t("Danh sách địa bàn phụ trách"))}</strong></div>
          <div class="switch-grid">${terrs.map((x) => `<label class="switch-card"><input type="checkbox" name="terrIds" value="${escapeHtml(x.id)}" ${curTerr.has(String(x.id)) ? "checked" : ""}><div><strong>${escapeHtml(x.name)}</strong><small>${escapeHtml(x.level)}${channelConfig.showChannel && x.channel ? ` · ${escapeHtml(x.channel)}` : ""}</small></div></label>`).join("") || `<div class="empty-state">${escapeHtml(t("Chưa có địa bàn."))}</div>`}</div>
          <div class="form-error" id="asg-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu phân công"))}</button></div></form>`
      });
      if (!ws) return;
      const form = $("#asg-form");
      $("#asg-def-dist")?.addEventListener("change", (ev) => {
        if (!ev.target.value) return;
        const matching = $(`#asg-form input[name='distIds'][value="${ev.target.value}"]`);
        if (matching) matching.checked = true;
      });
      form?.addEventListener("change", (ev) => {
        if (ev.target?.name === "distIds" && !ev.target.checked && $("#asg-def-dist")?.value === ev.target.value) $("#asg-def-dist").value = "";
      });
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run(`assign:${row.id}`, async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const distributorIds = $$("#asg-form input[name='distIds']:checked").map((x) => x.value);
          const territoryIds = $$("#asg-form input[name='terrIds']:checked").map((x) => x.value);
          const defaultDistributorId = $("#asg-def-dist")?.value || null;
          if (defaultDistributorId && !distributorIds.includes(defaultDistributorId)) {
            if (rejectWithErrors(form, { defaultDistributorId: t("Nhà phân phối mặc định phải nằm trong danh sách phụ trách.") })) return;
          }
          try {
            await api(`/api/dms/employees/${encodeURIComponent(row.id)}/assignments`, { method: "PUT", body: { distributorIds, defaultDistributorId, territoryIds } });
            if (!isViewActive(content)) return;
            ws.close();
            toast("Đã cập nhật phân công.", "success");
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, submitButtonOf(form));
      });
    }

    $("#btn-create-emp")?.addEventListener("click", () => openEmployeeForm());
    region.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const { rowAction, id } = btn.dataset;
      const row = findRow(id);
      if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết nhân sự", "Employee", "", { onEdit: () => openEmployeeForm(row), permResource: "employees" });
      if (rowAction === "edit" && row) return openEmployeeForm(row);
      if (rowAction === "assign-employee" && row) return openAssignmentForm(row);
      if (rowAction === "delete") {
        if (!confirm(t("Xóa nhân sự này?"))) return;
        await actionGuard.run(`delete:${id}`, async () => {
          try { await api(`/api/dms/employees/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa nhân sự.", "success"); loadEmployees(); } catch (e) { toast(e.message, "error"); }
        });
      }
    });
    await loadEmployees();
  }

  async function renderKpiConfigTab() {
    const view = getViewState("kpi-configurations");
    const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

    function draw() {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "kpi",
        onSearch: (v, cb) => { view.search = v; draw(); cb(); },
        columns: filterChannelColumns([
          ["name", "Tên bộ KPI"], ["channel", "Kênh"], ["dmsRole", "Vai trò"],
          ["version", "Phiên bản"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"],
          ["items", "Số chỉ tiêu", (r) => `${normalizeArray(r.items).length} ${escapeHtml(t("chỉ tiêu"))}`]
        ], channelConfig),
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "kpi-version", label: "Tạo phiên bản +1" }]
      });
    }

    async function loadKpiConfigs() {
      const loadTicket = beginViewLoad(content, "loadKpiConfigs");
      try {
        const [res, config] = await Promise.all([
          api("/api/dms/kpi-configurations", { signal: loadTicket.signal }),
          fetchChannelConfig(loadTicket.signal)
        ]);
        if (!loadTicket.isCurrent()) return;
        channelConfig = config;
        applyFieldForceListResult(view, res);
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadKpiConfigs);
      }
    }

    async function openKpiBuilder(prevRow = null) {
      let varsRes, roles, dists, chains, terrs;
      try {
        [varsRes, roles, dists, chains, terrs] = await Promise.all([
          api("/api/dms/kpi-configurations/variables"),
          api("/api/dms/roles").then(normalizeArray),
          api("/api/dms/distributors").then(normalizeArray),
          channelConfig.showChain ? api("/api/dms/chains").then(normalizeArray) : Promise.resolve([]),
          api("/api/dms/territories").then(normalizeArray)
        ]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được dữ liệu cho form KPI."), "error");
      }
      if (!isViewActive(content)) return;
      const variables = normalizeArray(varsRes?.variables);
      const operators = normalizeArray(varsRes?.operators).length ? varsRes.operators : ["(", ")", "+", "-", "*", "/"];
      let defaultStart = formatDateInput(new Date());
      if (prevRow?.effectiveFrom) {
        const nextDay = new Date(`${String(prevRow.effectiveFrom).slice(0, 10)}T00:00:00Z`);
        nextDay.setUTCDate(nextDay.getUTCDate() + 1);
        const minVersionStart = nextDay.toISOString().slice(0, 10);
        if (minVersionStart > defaultStart) defaultStart = minVersionStart;
      }
      const seedItems = normalizeArray(prevRow?.items).length ? prevRow.items : [{ metricKey: "DS_DA_XAC_NHAN", formulaExpression: "DS_DA_XAC_NHAN", targetValue: 100000000, weightPercent: 100 }];
      const locked = prevRow ? "disabled" : "";
      const channelControl = channelConfig.showChannel
        ? `<label class="field">${escapeHtml(t("Kênh"))} *<select name="channel" ${locked}><option value="GT" ${(prevRow?.channel || "GT") === "GT" ? "selected" : ""}>GT</option><option value="MT" ${prevRow?.channel === "MT" ? "selected" : ""}>MT</option></select></label>`
        : `<input type="hidden" name="channel" value="${escapeHtml(prevRow?.channel || "GT")}">`;
      const ws = openPageWorkspace(region, {
        title: prevRow ? `${t("Tạo phiên bản")} ${Number(prevRow.version || 0) + 1} ${t("cho")} ${prevRow.name}` : "Thiết kế công thức KPI",
        note: "Ghép công thức từ biến hệ thống + toán tử (), +, -, *, /. Tổng trọng số bắt buộc = 100%.",
        bodyHtml: `<form id="kpi-form" novalidate><div class="form-grid">
          <label class="field">${escapeHtml(t("Tên bộ KPI"))} *<input name="name" maxlength="150" value="${escapeHtml(prevRow?.name || "")}" required>${fieldError("name")}</label>
          ${channelControl}
          <label class="field">${escapeHtml(t("Vai trò phân quyền"))}<select name="roleId" ${locked}>${selectOptionsHtml(roles, prevRow?.roleId, "Chọn vai trò", "id", (r) => `${r.name} (${r.code})`)}</select></label>
          <label class="field">${escapeHtml(t("Cấp bậc DMS"))} *<select name="dmsRole" ${prevRow ? "disabled" : "required"}>${staticOptionsHtml(DMS_ROLE_OPTIONS, prevRow?.dmsRole || "SR")}</select>${fieldError("dmsRole")}</label>
          <label class="field">${escapeHtml(t("Nhà phân phối (tùy chọn)"))}<select name="distributorId" ${locked}>${selectOptionsHtml(dists, prevRow?.distributorId, channelConfig.showChannel ? "Toàn kênh" : "Tất cả")}</select></label>
          ${channelConfig.showChain ? `<label class="field">${escapeHtml(t("Chuỗi MT (tùy chọn)"))}<select name="chainId" ${locked}>${selectOptionsHtml(chains, prevRow?.chainId, "Không")}</select></label>` : ""}
          <label class="field">${escapeHtml(t("Địa bàn (tùy chọn)"))}<select name="territoryId" ${locked}>${selectOptionsHtml(terrs, prevRow?.territoryId, "Tất cả địa bàn")}</select></label>
          <label class="field">${escapeHtml(t("Từ ngày"))} *<input name="effectiveFrom" type="date" value="${escapeHtml(defaultStart)}" required>${fieldError("effectiveFrom")}</label>
          <label class="field">${escapeHtml(t("Đến ngày"))}<input name="effectiveTo" type="date" value="${escapeHtml(String(prevRow?.effectiveTo || "").slice(0, 10))}">${fieldError("effectiveTo")}</label>
        </div>
        <div class="kpi-chip-title">${escapeHtml(t("Biến dữ liệu & toán tử (bấm để chèn vào ô công thức đang chọn)"))}</div>
        <div class="chip-list">${variables.map((v) => `<button type="button" class="chip-btn" data-insert="${escapeHtml(v.key)}" title="${escapeHtml(v.name || v.key)}">${escapeHtml(v.key)}</button>`).join("")}${operators.map((op) => `<button type="button" class="chip-btn" data-insert="${escapeHtml(op)}">${escapeHtml(op)}</button>`).join("")}</div>
        <div class="form-section-head"><strong>${escapeHtml(t("Danh sách chỉ tiêu KPI"))} · <span id="kpi-weight-sum">100%</span> / 100%</strong><button type="button" class="button button-small" id="btn-add-kpi-item">＋ ${escapeHtml(t("Thêm chỉ tiêu"))}</button></div>
        <div class="field full field-no-tooltip">${fieldError("items")}</div>
        <div id="kpi-items-box" class="line-items-box"></div>
        <div class="form-error" id="kpi-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu bộ KPI"))}</button></div></form>`
      });
      if (!ws) return;

      let activeFormulaInput = null;
      const box = $("#kpi-items-box");
      const itemRows = () => [...(box?.children || [])];
      const updateWeightSum = () => {
        const sum = itemRows().reduce((s, rowEl) => s + Number(rowEl.querySelector(".k-weight")?.value || 0), 0);
        const el = $("#kpi-weight-sum");
        if (el) {
          el.textContent = `${sum}%`;
          el.className = sum === 100 ? "text-success" : "text-danger";
        }
      };
      const metricOptions = variables.length
        ? variables.map((v) => ({ value: v.key, label: `${v.key} — ${v.name || v.key}` }))
        : [{ value: "DS_DA_XAC_NHAN", label: "DS_DA_XAC_NHAN" }];
      const addItemRow = (item = {}) => {
        if (!box) return;
        const index = box.children.length;
        const div = document.createElement("div");
        div.className = "line-item-row cols-4";
        div.innerHTML = `<label class="field"><span class="sr-only">${escapeHtml(t("Biến dữ liệu"))}</span><select class="k-key" required>${staticOptionsHtml(metricOptions, item.metricKey || metricOptions[0]?.value || "")}</select>${fieldError(`items[${index}].metricKey`)}</label>
          <label class="field"><span class="sr-only">${escapeHtml(t("Công thức"))}</span><input class="k-formula" placeholder="${escapeHtml(t("Công thức (vd: DS_DA_XAC_NHAN / AO)"))}" value="${escapeHtml(item.formulaExpression || "")}"></label>
          <label class="field"><span class="sr-only">${escapeHtml(t("Mục tiêu"))}</span><input class="k-target" type="number" step="any" min="0.01" placeholder="${escapeHtml(t("Mục tiêu"))}" value="${escapeHtml(item.targetValue ?? 100)}" required>${fieldError(`items[${index}].targetValue`)}</label>
          <label class="field"><span class="sr-only">${escapeHtml(t("Trọng số (%)"))}</span><input class="k-weight" type="number" step="any" min="1" max="100" placeholder="%" value="${escapeHtml(item.weightPercent ?? 100)}" required>${fieldError(`items[${index}].weightPercent`)}</label>
          <button type="button" class="button button-small button-danger k-del" aria-label="${escapeHtml(t("Xóa chỉ tiêu"))}">×</button>`;
        div.querySelector(".k-formula")?.addEventListener("focus", (e) => { activeFormulaInput = e.target; });
        div.querySelector(".k-weight")?.addEventListener("input", updateWeightSum);
        div.querySelector(".k-del")?.addEventListener("click", () => {
          if (box.children.length <= 1) { toast("Cần giữ ít nhất một chỉ tiêu KPI.", "warning"); return; }
          div.remove();
          updateWeightSum();
        });
        box.appendChild(div);
        activeFormulaInput = div.querySelector(".k-formula");
        updateWeightSum();
      };
      seedItems.forEach(addItemRow);
      $("#btn-add-kpi-item")?.addEventListener("click", () => addItemRow({ targetValue: 100, weightPercent: 0 }));
      $$("#kpi-form [data-insert]").forEach((chip) => {
        chip.addEventListener("click", () => {
          if (!activeFormulaInput) return;
          activeFormulaInput.value = `${activeFormulaInput.value} ${chip.dataset.insert}`.trim();
          activeFormulaInput.focus();
        });
      });

      const form = $("#kpi-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("save-kpi", async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const fd = new FormData(form);
          const items = itemRows().map((rowEl) => ({
            metricKey: rowEl.querySelector(".k-key")?.value?.trim() || "",
            displayName: rowEl.querySelector(".k-key")?.value?.trim() || "",
            formulaExpression: rowEl.querySelector(".k-formula")?.value?.trim() || null,
            targetValue: Number(rowEl.querySelector(".k-target")?.value),
            weightPercent: Number(rowEl.querySelector(".k-weight")?.value)
          }));
          const body = {
            name: String(fd.get("name") || "").trim(),
            channel: prevRow?.channel || fd.get("channel") || "GT",
            dmsRole: prevRow?.dmsRole || fd.get("dmsRole"),
            roleId: prevRow ? prevRow.roleId : (fd.get("roleId") || null),
            distributorId: prevRow ? prevRow.distributorId : (fd.get("distributorId") || null),
            chainId: prevRow ? prevRow.chainId : (fd.get("chainId") || null),
            territoryId: prevRow ? prevRow.territoryId : (fd.get("territoryId") || null),
            effectiveFrom: fd.get("effectiveFrom"),
            effectiveTo: fd.get("effectiveTo") || null,
            items
          };
          if (rejectWithErrors(form, validateKpiInput(body))) return;
          try {
            const url = prevRow ? `/api/dms/kpi-configurations/${encodeURIComponent(prevRow.id)}/versions` : "/api/dms/kpi-configurations";
            await api(url, { method: "POST", body });
            if (!isViewActive(content)) return;
            ws.close();
            toast("Đã lưu cấu hình KPI.", "success");
            loadKpiConfigs();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, submitButtonOf(form));
      });
    }

    $("#btn-create-kpi")?.addEventListener("click", () => openKpiBuilder(null));
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = findRow(btn.dataset.id);
      if (!row) return;
      if (btn.dataset.rowAction === "detail") showRecordDetailsModal(row, "Chi tiết bộ KPI", "KpiConfiguration");
      if (btn.dataset.rowAction === "kpi-version") openKpiBuilder(row);
    });
    await loadKpiConfigs();
  }

  async function renderKpiScoreTab() {
    const view = getViewState("kpi-scores", {
      filters: { from: formatDateInput(new Date(Date.now() - 29 * 86400000)), to: formatDateInput(new Date()) }
    });
    const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

    function draw() {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "kpi",
        onSearch: (v, cb) => { view.search = v; draw(); cb(); },
        toolbarHtml: `<form id="kpi-filter-form" class="toolbar-form" data-allow-in-group novalidate><label class="field">${escapeHtml(t("Từ"))}<input id="kpi-from" name="from" class="filter-control" type="date" value="${escapeHtml(view.filters.from)}">${fieldError("from")}</label><label class="field">${escapeHtml(t("Đến"))}<input id="kpi-to" name="to" class="filter-control" type="date" value="${escapeHtml(view.filters.to)}">${fieldError("to")}</label><button class="button button-primary button-small" id="btn-kpi-filter" type="submit">${escapeHtml(t("Tính KPI"))}</button></form>`,
        columns: filterChannelColumns([
          ["fullName", "Nhân sự"], ["dmsRole", "Vai trò"], ["businessChannel", "Kênh"],
          ["kpiConfiguration", "Bộ KPI", (r) => r.kpiConfiguration ? `${escapeHtml(r.kpiConfiguration.name)} (v${escapeHtml(r.kpiConfiguration.version)})` : `<span class="badge badge-warning">${escapeHtml(t("Chưa cấu hình"))}</span>`],
          ["weightedScore", "Điểm KPI (%)", (r) => r.weightedScore !== null && r.weightedScore !== undefined ? `<strong>${escapeHtml(r.weightedScore)}%</strong>` : "—"]
        ], channelConfig),
        actions: [{ id: "detail", label: "Chi tiết chỉ tiêu" }]
      });
      const filterForm = $("#kpi-filter-form");
      filterForm?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        clearFieldErrors(filterForm);
        const from = $("#kpi-from")?.value || "";
        const to = $("#kpi-to")?.value || "";
        const errors = validateDateRange(from, to);
        if (Object.keys(errors).length) { showFieldErrors(filterForm, errors); return; }
        view.filters.from = from;
        view.filters.to = to;
        loadKpiScores();
      });
    }

    async function loadKpiScores() {
      const loadTicket = beginViewLoad(content, "loadKpiScores");
      try {
        const [res, config] = await Promise.all([
          api(`/api/dms/reports/team-kpis?${new URLSearchParams({ from: view.filters.from, to: view.filters.to })}`, { signal: loadTicket.signal }),
          fetchChannelConfig(loadTicket.signal)
        ]);
        if (!loadTicket.isCurrent()) return;
        channelConfig = config;
        view.rows = normalizeArray(res?.employees);
        view.total = view.rows.length;
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadKpiScores);
      }
    }

    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action='detail']");
      if (!btn) return;
      const row = findRow(btn.dataset.id);
      if (!row) return;
      const extra = normalizeArray(row.metrics).length
        ? `<div class="panel-header" style="margin:16px 0 8px"><h2>${escapeHtml(t("Chi tiết chỉ tiêu KPI"))}</h2></div>${row.metrics.map((m) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(m.name)} (${escapeHtml(m.metricKey)})</strong><small>${escapeHtml(t("Công thức"))}: ${escapeHtml(m.formulaExpression || m.metricKey)}</small><div style="margin-top:4px;font-size:13px">${escapeHtml(t("Thực đạt"))}: <b>${escapeHtml(m.actual)}</b> / ${escapeHtml(t("Mục tiêu"))}: <b>${escapeHtml(m.targetValue)}</b> · ${escapeHtml(t("Đạt"))}: <b>${escapeHtml(m.achievementPercent)}%</b> · ${escapeHtml(t("Trọng số"))}: ${escapeHtml(m.weightPercent)}% → ${escapeHtml(t("Điểm"))}: <b>${escapeHtml(m.weightedScore)}%</b></div></div>`).join("")}`
        : "";
      showRecordDetailsModal(row, `KPI: ${row.fullName}`, "", extra);
    });
    await loadKpiScores();
  }
}

// ===== Chấm công & lịch công tác =====
async function renderAttendanceAndWorkPlans(content) {
  setBreadcrumbs("Chấm công & công tác");
  if (!ATTENDANCE_TABS.includes(state.tab)) state.tab = "attendance";
  const tab = state.tab;
  const actionGuard = createActionGuard();
  const tabs = [{ label: "Chấm công GPS", value: "attendance" }, { label: "Đăng ký & báo cáo công tác", value: "work-plans" }];
  const btnHtml = tab === "attendance"
    ? `<button class="button button-primary" id="btn-create-att" type="button" ${permAttr("attendance", "create")} data-write-action>＋ ${escapeHtml(t("Ghi nhận chấm công"))}</button>`
    : `<button class="button button-primary" id="btn-create-wp" type="button" ${permAttr("work-plans", "create")} data-write-action>＋ ${escapeHtml(t("Đăng ký lịch công tác"))}</button>`;
  content.innerHTML = `${pageHeading("Chấm công & lịch làm việc / công tác", "Chấm công nội/ngoại tuyến và đăng ký lịch công tác theo cấu hình công ty (phê duyệt DOA).", btnHtml)}${renderTabs(tabs, tab)}<div id="att-region">${loadingPanel()}</div>`;
  const region = $("#att-region");

  if (tab === "attendance") return renderAttendanceTab();
  return renderWorkPlansTab();

  async function renderAttendanceTab() {
    const view = getViewState("attendance", {
      filters: { from: formatDateInput(new Date(Date.now() - 30 * 86400000)), to: formatDateInput(new Date()) }
    });

    function draw() {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "attendance",
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; loadAttendance(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadAttendance(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadAttendance(); },
        toolbarHtml: `<form id="att-filter-form" class="toolbar-form" data-allow-in-group novalidate><label class="field">${escapeHtml(t("Từ"))}<input id="att-from" name="from" class="filter-control" type="date" value="${escapeHtml(view.filters.from)}">${fieldError("from")}</label><label class="field">${escapeHtml(t("Đến"))}<input id="att-to" name="to" class="filter-control" type="date" value="${escapeHtml(view.filters.to)}">${fieldError("to")}</label><button class="button button-small" id="btn-att-filter" type="submit">${escapeHtml(t("Lọc"))}</button></form>`,
        columns: [
          ["employeeName", "Nhân viên", (r) => escapeHtml(r.employeeName ? `${r.employeeName}${r.employeeNumber ? ` (${r.employeeNumber})` : ""}` : "—")],
          ["eventType", "Sự kiện", (r) => escapeHtml(t(ATTENDANCE_EVENT_LABELS[r.eventType] || r.eventType || "—"))],
          ["occurredAt", "Thời điểm"], ["isOffline", "Ngoại tuyến"], ["addressText", "Địa chỉ"], ["latitude", "Vĩ độ"], ["longitude", "Kinh độ"], ["note", "Ghi chú"]
        ]
      });
      const filterForm = $("#att-filter-form");
      filterForm?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        clearFieldErrors(filterForm);
        const from = $("#att-from")?.value || "";
        const to = $("#att-to")?.value || "";
        const errors = validateDateRange(from, to);
        if (Object.keys(errors).length) { showFieldErrors(filterForm, errors); return; }
        view.filters.from = from;
        view.filters.to = to;
        view.pageNumber = 1;
        loadAttendance();
      });
    }

    async function loadAttendance() {
      const loadTicket = beginViewLoad(content, "loadAttendance");
      try {
        const params = buildListQuery(view, {
          // Khoảng ngày người dùng chọn theo giờ địa phương như Dashboard (mốc UTC làm mất lượt chấm công 0h–7h sáng ở Việt Nam).
          from: new Date(`${view.filters.from}T00:00:00`).toISOString(),
          to: new Date(`${view.filters.to}T23:59:59.999`).toISOString(),
          employeeId: view.filters.employeeId
        });
        params.delete("sortBy");
        params.delete("sortDir");
        const res = await api(`/api/dms/attendance?${params}`, { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyFieldForceListResult(view, res);
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadAttendance);
      }
    }

    async function openAttendanceForm() {
      let emps;
      try {
        emps = normalizeArray(await api("/api/dms/employees"));
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được danh sách nhân viên."), "error");
      }
      if (!isViewActive(content)) return;
      const allowOffline = state.companySettings?.allowOfflineCheckIn !== false;
      // Mã chống trùng theo phiên form: bấm lại sau lỗi mạng không ghi hai lần (BE chống trùng theo clientReferenceId).
      const clientReferenceId = makeIdempotencyKey("web-attendance");
      showModal("Ghi nhận chấm công", allowOffline ? "Hỗ trợ chấm công tại văn phòng và ngoại tuyến." : "Chế độ ngoại tuyến đang tắt trong cấu hình công ty.", `<form id="att-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Nhân viên"))} *<select name="employeeId" required>${selectOptionsHtml(emps, state.user?.employeeId || "", "Chọn nhân viên", "id", (e) => `${e.fullName} (${e.employeeNumber})`)}</select>${fieldError("employeeId")}</label>
        <label class="field">${escapeHtml(t("Loại sự kiện"))} *<select name="eventType" required><option value="OfficeCheckIn">${escapeHtml(t("Chấm công vào (tại văn phòng)"))}</option><option value="OfficeCheckOut">${escapeHtml(t("Chấm công ra (tại văn phòng)"))}</option>${allowOffline ? `<option value="OfflineCheckIn">${escapeHtml(t("Chấm công vào (ngoại tuyến)"))}</option><option value="OfflineCheckOut">${escapeHtml(t("Chấm công ra (ngoại tuyến)"))}</option>` : ""}</select>${fieldError("eventType")}</label>
        <label class="field">${escapeHtml(t("Vĩ độ"))}<input name="latitude" type="number" step="any">${fieldError("latitude")}</label>
        <label class="field">${escapeHtml(t("Kinh độ"))}<input name="longitude" type="number" step="any">${fieldError("longitude")}</label>
        <label class="field full">${escapeHtml(t("Địa chỉ"))}<input name="addressText" maxlength="300"></label>
        <label class="field full">${escapeHtml(t("Ghi chú"))}<input name="note" maxlength="300"></label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`);
      const form = $("#att-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("save-attendance", async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const fd = new FormData(form);
          const eventType = fd.get("eventType");
          const coords = { latitude: fd.get("latitude"), longitude: fd.get("longitude") };
          const errors = validateCoordinates(coords);
          if (!fd.get("employeeId")) errors.employeeId = t("Vui lòng chọn nhân viên.");
          if (rejectWithErrors(form, errors)) return;
          const body = {
            employeeId: fd.get("employeeId"),
            eventType,
            isOffline: String(eventType).startsWith("Offline"),
            latitude: numberOrNull(coords.latitude),
            longitude: numberOrNull(coords.longitude),
            addressText: fd.get("addressText") || null,
            note: fd.get("note") || null,
            clientReferenceId
          };
          try {
            await api("/api/dms/attendance", { method: "POST", body });
            if (!isViewActive(content)) return;
            closeModal(); toast("Đã ghi nhận chấm công.", "success"); loadAttendance();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, submitButtonOf(form));
      });
    }

    $("#btn-create-att")?.addEventListener("click", () => openAttendanceForm());
    await loadAttendance();
  }

  async function renderWorkPlansTab() {
    const view = getViewState("work-plans");
    const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

    function draw() {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "work-plans",
        onSearch: (v, cb) => { view.search = v; draw(); cb(); },
        columns: [
          ["workType", "Loại lịch", (r) => escapeHtml(t(WORK_TYPE_LABELS[r.workType] || r.workType || "—"))],
          ["startDate", "Từ ngày"], ["endDate", "Đến ngày"],
          ["status", "Trạng thái duyệt", (r) => statusBadge(r.status, t(WORK_PLAN_STATUS_LABELS[r.status] || r.status || "—"))],
          ["note", "Ghi chú"], ["reports", "Báo cáo tiến độ", (r) => `${normalizeArray(r.reports).length} ${escapeHtml(t("báo cáo"))}`]
        ],
        actions: (r) => [{ id: "detail", label: "Chi tiết / lịch sử" }, ...(r.status === "Approved" ? [{ id: "work-plan-report", label: "Thêm báo cáo" }] : [])]
      });
    }

    async function loadWorkPlans() {
      const loadTicket = beginViewLoad(content, "loadWorkPlans");
      try {
        const res = await api("/api/dms/work-plans", { signal: loadTicket.signal });
        if (!loadTicket.isCurrent()) return;
        applyFieldForceListResult(view, res);
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadWorkPlans);
      }
    }

    async function openWorkPlanForm() {
      let emps, dists;
      try {
        [emps, dists] = await Promise.all([api("/api/dms/employees").then(normalizeArray), api("/api/dms/distributors").then(normalizeArray)]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được dữ liệu cho form lịch công tác."), "error");
      }
      if (!isViewActive(content)) return;
      const today = formatDateInput(new Date());
      const maxTrip = state.companySettings?.maxBusinessTripDaysPerMonth ?? 10;
      const lockDay = state.companySettings?.workPlanLockDayOfMonth ?? 8;
      showModal("Đăng ký lịch làm việc / công tác", `${t("Giới hạn công tác")}: ${maxTrip} ${t("ngày/tháng")} · ${t("Khóa sửa sau ngày")} ${lockDay} ${t("hàng tháng.")}`, `<form id="wp-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Nhân sự"))}<select name="employeeId">${selectOptionsHtml(emps, state.user?.employeeId || "", "Mặc định bản thân", "id", (e) => e.fullName)}</select>${fieldError("employeeId")}</label>
        <label class="field">${escapeHtml(t("Loại lịch"))} *<select name="workType">${optionList(WORK_TYPE_LABELS, "BusinessTrip")}</select>${fieldError("workType")}</label>
        <label class="field">${escapeHtml(t("Từ ngày"))} *<input name="startDate" type="date" value="${today}" required>${fieldError("startDate")}</label>
        <label class="field">${escapeHtml(t("Đến ngày"))} *<input name="endDate" type="date" value="${today}" required>${fieldError("endDate")}</label>
        <label class="field full">${escapeHtml(t("Nhà phân phối liên quan"))}<select name="distributorId">${selectOptionsHtml(dists, "", "Không chọn")}</select></label>
        <label class="field full">${escapeHtml(t("Ghi chú"))}<textarea name="note" maxlength="1000"></textarea></label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Gửi đăng ký DOA"))}</button></div></form>`);
      const form = $("#wp-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("save-work-plan", async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const fd = new FormData(form);
          const body = { employeeId: fd.get("employeeId") || null, workType: fd.get("workType"), startDate: fd.get("startDate"), endDate: fd.get("endDate"), distributorId: fd.get("distributorId") || null, note: fd.get("note") || null };
          if (rejectWithErrors(form, validateDateRange(body.startDate, body.endDate, { fromKey: "startDate", toKey: "endDate" }))) return;
          try {
            await api("/api/dms/work-plans", { method: "POST", body });
            if (!isViewActive(content)) return;
            closeModal(); toast("Đã gửi phiếu lịch công tác vào DOA.", "success"); loadWorkPlans();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, submitButtonOf(form));
      });
    }

    function openReportForm(row) {
      showModal("Cập nhật báo cáo công tác", "Báo cáo đã lưu không thể chỉnh sửa hoặc xóa.", `<form id="wpr-form" novalidate><label class="field full">${escapeHtml(t("Nội dung tiến độ"))} *<textarea name="content" maxlength="2000" required></textarea>${fieldError("content")}</label><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Ghi nhận báo cáo"))}</button></div></form>`);
      const form = $("#wpr-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run(`report:${row.id}`, async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const contentText = String(new FormData(form).get("content") || "").trim();
          if (rejectWithErrors(form, contentText ? {} : { content: t("Vui lòng nhập nội dung tiến độ.") })) return;
          try {
            await api(`/api/dms/work-plans/${encodeURIComponent(row.id)}/reports`, { method: "POST", body: { content: contentText } });
            if (!isViewActive(content)) return;
            closeModal(); toast("Đã lưu báo cáo tiến độ.", "success"); loadWorkPlans();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, submitButtonOf(form));
      });
    }

    $("#btn-create-wp")?.addEventListener("click", () => openWorkPlanForm());
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = findRow(btn.dataset.id);
      if (!row) return;
      if (btn.dataset.rowAction === "detail") {
        const timeline = normalizeArray(row.reports).length
          ? `<div class="panel-header" style="margin:16px 0 8px"><h2>${escapeHtml(t("Lịch sử báo cáo tiến độ (chỉ xem)"))}</h2></div>${row.reports.map((rep) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(rep.reportedBy)} · ${escapeHtml(formatValue(rep.reportedAt, "reportedAt"))}</strong><div style="margin-top:4px;font-size:13px">${escapeHtml(rep.content)}</div></div>`).join("")}`
          : "";
        return showRecordDetailsModal(row, "Chi tiết lịch công tác", "WorkPlanRequest", timeline);
      }
      if (btn.dataset.rowAction === "work-plan-report") openReportForm(row);
    });
    await loadWorkPlans();
  }
}

// ===== Kế hoạch MCP & viếng thăm =====
async function renderVisitsWorkspace(content, pageId = "visits") {
  setBreadcrumbs("Viếng thăm & MCP");
  if (!VISIT_TABS.includes(state.tab)) state.tab = pageId === "visit-plans" ? "plans" : "actual";
  const tab = state.tab;
  const actionGuard = createActionGuard();
  const tabs = [
    { label: "Kế hoạch MCP", value: "plans" },
    { label: "Lịch viếng thăm hôm nay / dự kiến", value: "planned" },
    { label: "Lượt viếng thăm GPS", value: "actual" }
  ];
  const btn = tab === "plans"
    ? `<button class="button button-primary" id="btn-create-mcp" type="button" ${permAttr("visit-plans", "create")} data-write-action>＋ ${escapeHtml(t("Tạo kế hoạch MCP"))}</button>`
    : tab === "actual"
      ? `<button class="button button-primary" id="btn-checkin" type="button" ${permAttr("visits", "create")} data-write-action>＋ ${escapeHtml(t("Check-in điểm bán"))}</button>` : "";
  content.innerHTML = `${pageHeading("Kế hoạch MCP & viếng thăm thị trường", "Tính lịch viếng thăm động từ tuyến/MCP; chỉ ghi nhận khi nhân sự (SR hoặc SS+) thực sự check-in.", btn)}${renderTabs(tabs, tab)}<div id="visit-region">${loadingPanel()}</div>`;
  const region = $("#visit-region");
  let channelConfig = channelDisplayConfig(null);
  const outletLabel = (o) => `${o.name}${channelSuffix(o.channel, channelConfig)}`;

  /** Form check-in dùng chung cho tab Lượt viếng thăm và Check-in nhanh từ lịch dự kiến. */
  function openCheckInForm({ outlets = [], emps = [], planned = null, onDone }) {
    // Một mã chống trùng cho cả phiên form: gửi lại sau lỗi mạng trả về lượt đã ghi, không tạo lượt thứ hai.
    const clientReferenceId = makeIdempotencyKey("web-checkin");
    const title = planned ? `${t("Check-in nhanh")}: ${planned.outletName || ""}` : "Check-in điểm bán GPS";
    const note = planned
      ? "Chỉ tạo bản ghi viếng thăm cho chính người check-in (SR đi tuyến hoặc SS+ đi tuyến cùng)."
      : `${t("Bán kính cho phép")}: ${state.companySettings?.gpsRadiusMeters ?? 200}m · ${t("Thời gian viếng thăm tối thiểu")}: ${state.companySettings?.minTimeVisitMinutes ?? 0} ${t("phút.")}`;
    showModal(title, note, `<form id="ci-form" novalidate><div class="form-grid">
      ${planned ? "" : `<label class="field">${escapeHtml(t("Điểm bán"))} *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán", "id", outletLabel)}</select>${fieldError("outletId")}</label>
      <label class="field">${escapeHtml(t("Nhân sự"))}<select name="employeeId">${selectOptionsHtml(emps, state.user?.employeeId || "", "Mặc định bản thân", "id", (e) => e.fullName)}</select>${fieldError("employeeId")}</label>`}
      <label class="field">${escapeHtml(t("Vĩ độ"))} *<input name="latitude" type="number" step="any" value="10.7769" required>${fieldError("latitude")}</label>
      <label class="field">${escapeHtml(t("Kinh độ"))} *<input name="longitude" type="number" step="any" value="106.7009" required>${fieldError("longitude")}</label>
      <label class="field full">${escapeHtml(t("Mục đích viếng thăm"))}<select name="visitPurpose">${staticOptionsHtml(VISIT_PURPOSE_OPTIONS, "Viếng thăm định kỳ")}</select></label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t(planned ? "Xác nhận check-in" : "Check-in"))}</button></div></form>`);
    const form = $("#ci-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("check-in", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const coords = { latitude: fd.get("latitude"), longitude: fd.get("longitude") };
        const outletId = planned ? planned.outletId : fd.get("outletId");
        const errors = validateCoordinates(coords, { required: true });
        if (!outletId) errors.outletId = t("Vui lòng chọn điểm bán.");
        if (rejectWithErrors(form, errors)) return;
        try {
          await api("/api/dms/visits/check-in", {
            method: "POST",
            body: {
              outletId,
              employeeId: planned ? null : (fd.get("employeeId") || null),
              latitude: Number(coords.latitude),
              longitude: Number(coords.longitude),
              visitPurpose: fd.get("visitPurpose") || null,
              clientReferenceId
            }
          });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã check-in điểm bán thành công.", "success"); onDone?.();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  if (tab === "plans") return renderPlansTab();
  if (tab === "planned") return renderPlannedTab();
  return renderActualTab();

  async function renderPlansTab() {
    const view = getViewState("visit-plans");
    const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

    function draw() {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "visit-plans",
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; loadVisitPlans(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadVisitPlans(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadVisitPlans(); },
        columns: [
          ["employeeName", "Nhân sự"], ["outletName", "Điểm bán", (r) => escapeHtml(r.outletName ? `${r.outletName}${r.outletCode ? ` (${r.outletCode})` : ""}` : "—")],
          ["frequencyType", "Chu kỳ", (r) => escapeHtml(t(FREQUENCY_LABELS[r.frequencyType] || r.frequencyType || "—"))],
          ["visitsPerPeriod", "Số lượt"], ["preferredDays", "Ngày ưu tiên"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"], ["isActive", "Trạng thái"]
        ],
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "deactivate-plan", label: "Ngừng kế hoạch", danger: true }],
        bulkActions: [{
          id: "bulk-deactivate",
          label: "Ngừng kế hoạch",
          danger: true,
          onClick: (selected) => actionGuard.run("bulk-deactivate", async () => {
            if (!confirm(`${t("Ngừng")} ${selected.length} ${t("kế hoạch viếng thăm đã chọn?")}`)) return;
            let ok = 0;
            for (const item of selected) {
              try { await api(`/api/dms/visit-plans/${encodeURIComponent(item.id)}/deactivate`, { method: "POST", body: {} }); ok += 1; } catch { /* đếm số kế hoạch ngừng được */ }
            }
            toast(`${t("Đã ngừng")} ${ok}/${selected.length} ${t("kế hoạch.")}`, ok === selected.length ? "success" : "warning");
            loadVisitPlans();
          })
        }]
      });
    }

    async function loadVisitPlans() {
      const loadTicket = beginViewLoad(content, "loadVisitPlans");
      try {
        const params = buildListQuery(view);
        params.delete("sortBy");
        params.delete("sortDir");
        const [res, config] = await Promise.all([
          api(`/api/dms/visit-plans?${params}`, { signal: loadTicket.signal }),
          fetchChannelConfig(loadTicket.signal)
        ]);
        if (!loadTicket.isCurrent()) return;
        channelConfig = config;
        applyFieldForceListResult(view, res);
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadVisitPlans);
      }
    }

    async function openVisitPlanForm() {
      let outlets, emps;
      try {
        [outlets, emps] = await Promise.all([api("/api/dms/outlets?page=1&pageSize=200").then(normalizeArray), api("/api/dms/employees").then(normalizeArray)]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được dữ liệu cho form kế hoạch MCP."), "error");
      }
      if (!isViewActive(content)) return;
      const today = formatDateInput(new Date());
      showModal("Tạo kế hoạch MCP", "Hàng tuần / 2 tuần: chọn thứ trong tuần; hàng tháng: chọn ngày 1–28.", `<form id="mcp-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Điểm bán"))} *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán", "id", outletLabel)}</select>${fieldError("outletId")}</label>
        <label class="field">${escapeHtml(t("Nhân sự"))} *<select name="employeeId" required>${selectOptionsHtml(emps, "", "Chọn nhân sự", "id", (e) => `${e.fullName}${channelSuffix(e.businessChannel, channelConfig)}`)}</select>${fieldError("employeeId")}</label>
        <label class="field">${escapeHtml(t("Chu kỳ"))} *<select name="frequencyType" id="mcp-freq">${optionList(FREQUENCY_LABELS, "Weekly")}</select>${fieldError("frequencyType")}</label>
        <div class="field full"><span class="field-label-text">${escapeHtml(t("Ngày ưu tiên"))} *</span><div id="mcp-days" class="variant-chip-group"></div>${fieldError("preferredDays")}</div>
        <label class="field">${escapeHtml(t("Từ ngày"))} *<input name="effectiveFrom" type="date" value="${today}" required>${fieldError("effectiveFrom")}</label>
        <label class="field">${escapeHtml(t("Đến ngày"))}<input name="effectiveTo" type="date">${fieldError("effectiveTo")}</label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu MCP"))}</button></div></form>`);
      const syncMcpDays = () => {
        const dayBox = $("#mcp-days");
        if (!dayBox) return;
        const items = $("#mcp-freq")?.value === "Monthly"
          ? Array.from({ length: 28 }, (_, i) => [i + 1, `Ngày ${i + 1}`])
          : WEEKDAY_OPTIONS;
        dayBox.innerHTML = items.map(([val, lbl]) => `<label class="variant-chip"><input type="checkbox" name="preferredDays" value="${val}" ${val === 1 ? "checked" : ""}><span>${escapeHtml(t(lbl))}</span></label>`).join("");
      };
      $("#mcp-freq")?.addEventListener("change", syncMcpDays);
      syncMcpDays();
      const form = $("#mcp-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run("save-visit-plan", async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const fd = new FormData(form);
          const preferredDays = $$("input[name='preferredDays']:checked", $("#mcp-days")).map((o) => Number(o.value)).filter(Number.isFinite);
          const body = { outletId: fd.get("outletId"), employeeId: fd.get("employeeId"), frequencyType: fd.get("frequencyType"), visitsPerPeriod: preferredDays.length, preferredDays, effectiveFrom: fd.get("effectiveFrom"), effectiveTo: fd.get("effectiveTo") || null };
          if (rejectWithErrors(form, validateVisitPlanInput(body))) return;
          try {
            await api("/api/dms/visit-plans", { method: "POST", body });
            if (!isViewActive(content)) return;
            closeModal(); toast("Đã tạo kế hoạch MCP.", "success"); loadVisitPlans();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, submitButtonOf(form));
      });
    }

    $("#btn-create-mcp")?.addEventListener("click", () => openVisitPlanForm());
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = findRow(btnEl.dataset.id);
      if (btnEl.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết kế hoạch MCP", "OutletVisitPlan");
      if (btnEl.dataset.rowAction === "deactivate-plan") {
        if (!confirm(t("Ngừng kế hoạch viếng thăm này?"))) return;
        await actionGuard.run(`deactivate:${btnEl.dataset.id}`, async () => {
          try { await api(`/api/dms/visit-plans/${encodeURIComponent(btnEl.dataset.id)}/deactivate`, { method: "POST", body: {} }); toast("Đã ngừng kế hoạch.", "success"); loadVisitPlans(); }
          catch (e) { toast(e.message, "error"); }
        });
      }
    });
    await loadVisitPlans();
  }

  async function renderPlannedTab() {
    const todayStr = formatDateInput(new Date());
    const view = getViewState("visits-planned", { filters: { from: todayStr, to: todayStr } });
    const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));

    function draw() {
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "visits",
        onSearch: (v, cb) => { view.search = v; draw(); cb(); },
        toolbarHtml: `<form id="vp-filter-form" class="toolbar-form" data-allow-in-group novalidate><label class="field">${escapeHtml(t("Từ"))}<input id="vp-from" name="from" class="filter-control" type="date" value="${escapeHtml(view.filters.from)}">${fieldError("from")}</label><label class="field">${escapeHtml(t("Đến"))}<input id="vp-to" name="to" class="filter-control" type="date" value="${escapeHtml(view.filters.to)}">${fieldError("to")}</label><button class="button button-small" id="btn-vp-today" type="button">${escapeHtml(t("Hôm nay"))}</button><button class="button button-small" id="btn-vp-load" type="submit">${escapeHtml(t("Xem lịch"))}</button></form>`,
        columns: filterChannelColumns([
          ["plannedFor", "Ngày dự kiến"], ["employeeName", "Nhân sự phụ trách"], ["outletName", "Điểm bán"], ["channel", "Kênh"], ["source", "Nguồn"],
          ["visitStatus", "Trạng thái", (r) => statusBadge(r.visitStatus, t(PLANNED_STATUS_LABELS[r.visitStatus] || r.visitStatus || "—"))], ["isCompleted", "Hoàn tất"]
        ], channelConfig),
        actions: (r) => (!r.isCompleted ? [{ id: "quick-checkin", label: "Check-in" }] : [])
      });
      $("#btn-vp-today")?.addEventListener("click", () => { view.filters.from = todayStr; view.filters.to = todayStr; loadPlannedVisits(); });
      const filterForm = $("#vp-filter-form");
      filterForm?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        clearFieldErrors(filterForm);
        const from = $("#vp-from")?.value || "";
        const to = $("#vp-to")?.value || "";
        const errors = validateDateRange(from, to, { maxDays: MAX_PLANNED_RANGE_DAYS });
        if (Object.keys(errors).length) { showFieldErrors(filterForm, errors); return; }
        view.filters.from = from;
        view.filters.to = to;
        loadPlannedVisits();
      });
    }

    async function loadPlannedVisits() {
      const loadTicket = beginViewLoad(content, "loadPlannedVisits");
      try {
        const [res, config] = await Promise.all([
          api(`/api/dms/visits/planned?${new URLSearchParams({ from: view.filters.from, to: view.filters.to })}`, { signal: loadTicket.signal }),
          fetchChannelConfig(loadTicket.signal)
        ]);
        if (!loadTicket.isCurrent()) return;
        channelConfig = config;
        view.rows = normalizeArray(res?.plannedVisits).map((r, idx) => ({ ...r, id: r.id || `${r.plannedFor}-${r.outletId}-${idx}` }));
        view.total = view.rows.length;
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadPlannedVisits);
      }
    }

    region.addEventListener("click", (ev) => {
      const btnEl = ev.target.closest("[data-row-action='quick-checkin']");
      if (!btnEl) return;
      const picked = findRow(btnEl.dataset.id);
      if (picked) openCheckInForm({ planned: picked, onDone: loadPlannedVisits });
    });
    await loadPlannedVisits();
  }

  async function renderActualTab() {
    const view = getViewState("visits", { filters: { status: "" } });
    const findRow = (id) => view.rows.find((x) => String(x.id) === String(id));
    const visitModeLabel = (m) => (m === "SupervisorVisit" || m === "SupervisorCoVisit") ? "Quản lý (SS+) đi tuyến" : "SR đi tuyến";

    function draw() {
      const status = view.filters.status || "";
      renderDataTable(region, {
        rows: view.rows, search: view.search, viewState: view, permResource: "visits",
        paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
        onPageChange: (p) => { view.pageNumber = p; loadVisits(); },
        onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadVisits(); },
        onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadVisits(); },
        toolbarHtml: `<select id="visit-status-filter" class="filter-control" aria-label="${escapeHtml(t("Trạng thái"))}"><option value="">${escapeHtml(t("Tất cả trạng thái"))}</option>${optionList(VISIT_STATUS_LABELS, status)}</select>`,
        columns: filterChannelColumns([
          ["employeeName", "Người viếng thăm"],
          ["outletName", "Điểm bán", (r) => escapeHtml(r.outletName ? `${r.outletName}${r.outletCode ? ` (${r.outletCode})` : ""}` : "—")],
          ["visitMode", "Hình thức", (r) => escapeHtml(t(visitModeLabel(r.visitMode)))], ["channel", "Kênh"],
          ["status", "Trạng thái", (r) => statusBadge(r.status, t(VISIT_STATUS_LABELS[r.status] || r.status || "—"))],
          ["visitOutcomeType", "Kết quả", (r) => escapeHtml(t(VISIT_OUTCOME_LABELS[r.visitOutcomeType] || r.visitOutcomeType || "—"))],
          ["checkInAt", "Check-in"], ["checkOutAt", "Check-out"], ["distanceMeters", "Sai số GPS (m)"]
        ], channelConfig),
        actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "InProgress" ? [{ id: "checkout", label: "Check-out" }] : [])]
      });
      $("#visit-status-filter")?.addEventListener("change", (e) => { view.filters.status = e.target.value; view.pageNumber = 1; loadVisits(); });
    }

    async function loadVisits() {
      const loadTicket = beginViewLoad(content, "loadVisits");
      try {
        const params = buildListQuery(view, { status: view.filters.status });
        params.delete("sortBy");
        params.delete("sortDir");
        const [res, config] = await Promise.all([
          api(`/api/dms/visits?${params}`, { signal: loadTicket.signal }),
          fetchChannelConfig(loadTicket.signal)
        ]);
        if (!loadTicket.isCurrent()) return;
        channelConfig = config;
        applyFieldForceListResult(view, res);
        draw();
      } catch (e) {
        if (!loadTicket.isCurrent()) return;
        showLoadError(region, e, loadVisits);
      }
    }

    async function openNewCheckIn() {
      let outlets, emps;
      try {
        [outlets, emps] = await Promise.all([api("/api/dms/outlets?page=1&pageSize=200").then(normalizeArray), api("/api/dms/employees").then(normalizeArray)]);
      } catch (e) {
        if (isAbortError(e)) return;
        return toast(e.message || t("Không tải được dữ liệu cho form check-in."), "error");
      }
      if (!isViewActive(content)) return;
      openCheckInForm({ outlets, emps, onDone: loadVisits });
    }

    async function openCheckOutForm(row) {
      const isMt = row.channel === "MT";
      let allOrders = [];
      if (!isMt && row.outletId) {
        try {
          allOrders = normalizeArray(await api(`/api/dms/orders?orderType=SellOut&outletId=${encodeURIComponent(row.outletId)}&page=1&pageSize=100`));
        } catch (e) {
          if (isAbortError(e)) return;
          allOrders = [];
        }
      }
      if (!isViewActive(content)) return;
      const orders = allOrders.filter((o) => (!o.salesRepresentativeId || !row.employeeId || String(o.salesRepresentativeId) === String(row.employeeId)));
      showModal("Check-out viếng thăm", isMt ? "Kênh MT: không liên kết đơn hàng sell-out." : `${t("Thời gian tối thiểu cấu hình")}: ${row.minTimeVisitMinutes ?? 0} ${t("phút.")}`, `<form id="co-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Vĩ độ"))} *<input name="latitude" type="number" step="any" value="${escapeHtml(row.checkInLatitude ?? "")}" required>${fieldError("latitude")}</label>
        <label class="field">${escapeHtml(t("Kinh độ"))} *<input name="longitude" type="number" step="any" value="${escapeHtml(row.checkInLongitude ?? "")}" required>${fieldError("longitude")}</label>
        ${!isMt ? `<label class="field full">${escapeHtml(t("Liên kết đơn sell-out"))}<select name="dmsOrderId">${selectOptionsHtml(orders, "", "Không có đơn", "id", (o) => `${o.orderNumber} (${formatValue(o.total, "total", o.currency)})`)}</select>${fieldError("dmsOrderId")}</label>` : ""}
        <label class="field full">${escapeHtml(t("Kết quả / ghi chú"))}<textarea name="outcome" maxlength="1000" placeholder="${escapeHtml(t("Ghi nhận tình hình điểm bán, tồn kho, đối thủ..."))}"></textarea></label>
      </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Check-out"))}</button></div></form>`);
      const form = $("#co-form");
      form?.addEventListener("submit", (ev) => {
        ev.preventDefault();
        actionGuard.run(`check-out:${row.id}`, async () => {
          clearFieldErrors(form);
          showErrorSummary(form);
          const fd = new FormData(form);
          const coords = { latitude: fd.get("latitude"), longitude: fd.get("longitude") };
          if (rejectWithErrors(form, validateCoordinates(coords, { required: true }))) return;
          try {
            await api(`/api/dms/visits/${encodeURIComponent(row.id)}/check-out`, {
              method: "POST",
              body: {
                latitude: Number(coords.latitude),
                longitude: Number(coords.longitude),
                dmsOrderId: isMt ? null : (fd.get("dmsOrderId") || null),
                outcome: fd.get("outcome") || null,
                // Cùng mã của lượt check-in: gửi lại sau lỗi mạng nhận 200 thay vì 409 khi lượt đã hoàn thành.
                clientReferenceId: row.clientReferenceId || null
              }
            });
            if (!isViewActive(content)) return;
            closeModal(); toast("Đã check-out thành công.", "success"); loadVisits();
          } catch (e) {
            if (isAbortError(e)) return;
            showFormApiError(form, e);
          }
        }, submitButtonOf(form));
      });
    }

    $("#btn-checkin")?.addEventListener("click", () => openNewCheckIn());
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = findRow(btnEl.dataset.id);
      if (!row) return;
      if (btnEl.dataset.rowAction === "detail") return showRecordDetailsModal(row, "Chi tiết lượt viếng thăm", "FieldVisit");
      if (btnEl.dataset.rowAction === "checkout") return openCheckOutForm(row);
    });
    await loadVisits();
  }
}

// ===== POSM =====
async function renderPosmPage(content) {
  setBreadcrumbs("POSM");
  const view = getViewState("posm", { filters: { status: "" } });
  const actionGuard = createActionGuard();
  content.innerHTML = `${pageHeading("Phủ điểm bán / POSM", "Theo dõi lắp đặt vật phẩm trưng bày (POSM) tại điểm bán.", `<button class="button button-primary" id="btn-create-posm" type="button" ${permAttr("posm", "create")} data-write-action>＋ ${escapeHtml(t("Thêm vị trí POSM"))}</button>`)}<div id="posm-region">${loadingPanel()}</div>`;
  const region = $("#posm-region");
  let channelConfig = channelDisplayConfig(null);
  const outletLabel = (o) => `${o.name}${channelSuffix(o.channel, channelConfig)}`;

  function mapHtml(rows) {
    const markers = rows.slice(0, 20).map((r, i) => {
      const lat = Number(r.latitude);
      const lng = Number(r.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
      const left = 10 + ((Math.abs(lng) * 13 + i * 19) % 80);
      const top = 10 + ((Math.abs(lat) * 17 + i * 23) % 75);
      return `<span class="map-marker" style="left:${left}%;top:${top}%" title="${escapeHtml(r.outletName)}"><span>•</span></span>`;
    }).join("");
    const side = rows.slice(0, 8).map((r) => `<div class="map-list-item"><strong>${escapeHtml(outletLabel({ name: r.outletName || t("Điểm bán"), channel: r.channel }))}</strong><small>${escapeHtml(r.materialType || "POSM")} · ${escapeHtml(t(POSM_STATUS_LABELS[r.status] || r.status || "—"))}</small></div>`).join("");
    return `<div class="table-panel" style="margin-bottom:14px"><div class="map-layout"><div class="map-placeholder"><div class="map-message">${escapeHtml(t("Vị trí hiển thị theo tọa độ điểm bán của trang đang xem"))} (${rows.length}/${view.total} ${escapeHtml(t("điểm POSM"))}).</div>${markers}</div><aside class="map-side"><h3>${escapeHtml(t("Điểm bán"))} (${rows.length})</h3>${side || `<div class="empty-state">${escapeHtml(t("Chưa có POSM."))}</div>`}</aside></div></div>`;
  }

  function draw() {
    region.innerHTML = `${mapHtml(view.rows)}<div id="posm-table"></div>`;
    const status = view.filters.status || "";
    renderDataTable($("#posm-table"), {
      rows: view.rows, search: view.search, viewState: view, permResource: "posm",
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; loadPosm(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadPosm(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadPosm(); },
      toolbarHtml: `<select id="posm-st" class="filter-control" aria-label="${escapeHtml(t("Trạng thái"))}"><option value="">${escapeHtml(t("Tất cả trạng thái"))}</option>${optionList(POSM_STATUS_LABELS, status)}</select>`,
      columns: filterChannelColumns([
        ["outletName", "Điểm bán", (r) => escapeHtml(r.outletName ? `${r.outletName}${r.outletCode ? ` (${r.outletCode})` : ""}` : "—")], ["channel", "Kênh"], ["materialType", "Loại vật phẩm"],
        ["status", "Trạng thái", (r) => statusBadge(r.status, t(POSM_STATUS_LABELS[r.status] || r.status || "—"))], ["installedAt", "Ngày lắp"], ["note", "Ghi chú"]
      ], channelConfig)
    });
    $("#posm-st")?.addEventListener("change", (e) => { view.filters.status = e.target.value; view.pageNumber = 1; loadPosm(); });
  }

  async function loadPosm() {
    const loadTicket = beginViewLoad(content, "loadPosm");
    try {
      const params = buildListQuery(view, { status: view.filters.status });
      params.delete("sortBy");
      params.delete("sortDir");
      const [res, config] = await Promise.all([
        api(`/api/dms/posm?${params}`, { signal: loadTicket.signal }),
        fetchChannelConfig(loadTicket.signal)
      ]);
      if (!loadTicket.isCurrent()) return;
      channelConfig = config;
      applyFieldForceListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadPosm);
    }
  }

  async function openPosmForm() {
    let outlets;
    try {
      outlets = normalizeArray(await api("/api/dms/outlets?page=1&pageSize=200"));
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được danh sách điểm bán."), "error");
    }
    if (!isViewActive(content)) return;
    showModal("Thêm vị trí POSM", "", `<form id="posm-form" novalidate><div class="form-grid">
      <label class="field full">${escapeHtml(t("Điểm bán"))} *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán", "id", outletLabel)}</select>${fieldError("outletId")}</label>
      <label class="field">${escapeHtml(t("Loại vật phẩm"))} *<select name="materialType" required>${staticOptionsHtml(POSM_MATERIAL_OPTIONS, "Kệ trưng bày")}</select>${fieldError("materialType")}</label>
      <label class="field">${escapeHtml(t("Trạng thái"))}<select name="status">${optionList(POSM_STATUS_LABELS, "Planned")}</select></label>
      <label class="field">${escapeHtml(t("Vĩ độ"))} *<input name="latitude" type="number" step="any" value="10.7769" required>${fieldError("latitude")}</label>
      <label class="field">${escapeHtml(t("Kinh độ"))} *<input name="longitude" type="number" step="any" value="106.7009" required>${fieldError("longitude")}</label>
      <label class="field">${escapeHtml(t("Ngày lắp đặt"))}<input name="installedAt" type="datetime-local">${fieldError("installedAt")}</label>
      <label class="field">${escapeHtml(t("Link ảnh"))}<input name="photoUrl" type="url" maxlength="500">${fieldError("photoUrl")}</label>
      <label class="field full">${escapeHtml(t("Ghi chú"))}<textarea name="note" maxlength="500"></textarea></label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`);
    const form = $("#posm-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-posm", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const coords = { latitude: fd.get("latitude"), longitude: fd.get("longitude") };
        const errors = validateCoordinates(coords, { required: true });
        if (!fd.get("outletId")) errors.outletId = t("Vui lòng chọn điểm bán.");
        if (!fd.get("materialType")) errors.materialType = t("Vui lòng chọn loại vật phẩm.");
        if (fd.get("status") === "Installed" && !fd.get("installedAt")) errors.installedAt = t("POSM đã lắp đặt cần ngày lắp đặt.");
        if (rejectWithErrors(form, errors)) return;
        try {
          await api("/api/dms/posm", {
            method: "POST",
            body: {
              outletId: fd.get("outletId"), materialType: fd.get("materialType"), status: fd.get("status"),
              latitude: Number(coords.latitude), longitude: Number(coords.longitude),
              installedAt: fd.get("installedAt") ? new Date(fd.get("installedAt")).toISOString() : null,
              photoUrl: fd.get("photoUrl") || null, note: fd.get("note") || null
            }
          });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã thêm vị trí POSM.", "success"); loadPosm();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  $("#btn-create-posm")?.addEventListener("click", () => openPosmForm());
  await loadPosm();
}
