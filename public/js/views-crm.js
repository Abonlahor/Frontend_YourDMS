import {
  $, api, beginViewLoad, isViewActive, escapeHtml, formatValue, hasPermission, isAbortError, loadMasterDataSchema,
  normalizeArray, showModal, closeModal, state, statusBadge, toast, withDeletedQuery
} from "./core.js";
import { t } from "./i18n.js";
import {
  COMM_PROVIDER_OPTIONS, CONTACT_TYPE_OPTIONS, INVOICE_PROVIDER_OPTIONS, RFM_SEGMENT_OPTIONS, SOURCE_DEPARTMENT_OPTIONS,
  pageHeading, setBreadcrumbs, renderTabs, loadingPanel
} from "./pages-config.js";
import {
  applyApiFieldErrors, auditTimelineHtml, bindChannelTargets, channelDisplayConfig, channelSuffix, clearFieldErrors, createActionGuard,
  currencyOptionsHtml, filterChannelColumns, openPageWorkspace, renderDataTable, selectOptionsHtml, showErrorSummary, showFieldErrors,
  showLoadError, showRecordDetailsModal, staticOptionsHtml, trashFilterOptions, workflowStepperHtml
} from "./ui-table.js";
import { permAttr } from "./permission-guard.js";
import { buildListQuery, getViewState, normalizePageSize } from "./view-state.js";

/**
 * Phase 3g: slice CRM, tách khỏi views-crm-admin.js: Liên hệ, Điểm bán tiềm năng (lead), Hóa đơn điện tử,
 * Tin nhắn & nhật ký tích hợp. Mỗi màn/tab dùng state riêng (`getViewState`), danh sách phân trang phía server,
 * lỗi tải hiện khung lỗi kèm "Thử lại", nút ghi khai báo `data-perm` + `data-write-action`, thao tác ghi chống bấm
 * trùng, lỗi form tại field kèm khối tóm tắt; form dài là vùng làm việc trong trang. Chi tiết lead có thanh tiến
 * trình giai đoạn và tiến trình phiếu duyệt chuyển đổi (DOA). Kênh GT/MT và Chuỗi ẩn khi ngành hoặc công ty tắt
 * trường Kênh của điểm bán.
 */

export const LEAD_STAGE_LABELS = Object.freeze({
  New: "Mới",
  Contacted: "Đã liên hệ",
  Visited: "Đã viếng thăm",
  PendingConversion: "Chờ duyệt chuyển đổi",
  Converted: "Đã chuyển điểm bán",
  Lost: "Thất bại"
});
/** Giai đoạn do hệ thống điều khiển (BE không cho đổi qua form sửa): chỉ đổi qua viếng thăm, thất bại, chuyển đổi. */
export const SYSTEM_LEAD_STAGES = Object.freeze(["PendingConversion", "Converted", "Lost"]);
const EDITABLE_LEAD_STAGES = ["New", "Contacted", "Visited"];
const INVOICE_STATUS_LABELS = { Draft: "Nháp", Issued: "Đã phát hành", Failed: "Lỗi phát hành", Cancelled: "Đã hủy" };
const MESSAGE_CHANNEL_LABELS = { SMS: "SMS", Zalo: "Zalo", Email: "Email", FirebasePush: "Thông báo đẩy" };
const MESSAGE_STATUS_LABELS = { Queued: "Đang chờ gửi", Sent: "Đã gửi", Delivered: "Đã nhận", Failed: "Gửi lỗi" };
const COMMUNICATION_TABS = ["messages", "logs"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fieldError = (key) => `<small class="field-error-text" data-field-error="${escapeHtml(key)}" hidden></small>`;
const optionList = (labels, selected = "") => Object.entries(labels).map(([value, label]) => `<option value="${escapeHtml(value)}" ${selected === value ? "selected" : ""}>${escapeHtml(t(label))}</option>`).join("");
const submitButtonOf = (form) => form?.querySelector?.('button[type="submit"]') || null;
const textOrNull = (value) => {
  const text = String(value ?? "").trim();
  return text === "" ? null : text;
};
const numberOrNull = (value) => {
  const text = String(value ?? "").trim();
  return text === "" ? null : Number(text);
};

export async function renderCrmPage(pageId, content) {
  if (pageId === "contacts") return renderContacts(content);
  if (pageId === "leads") return renderLeads(content);
  if (pageId === "invoices") return renderInvoices(content);
  if (pageId === "communications") return renderCommunications(content);
}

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
export function applyCrmListResult(view, res) {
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

/** Ô chọn kênh GT/MT; khi ngành/công ty tắt trường Kênh thì giữ giá trị cũ trong ô ẩn. */
function channelControlHtml(config, { name = "channel", id = "", value = "", required = false, allowEmpty = false } = {}) {
  const idAttr = id ? ` id="${escapeHtml(id)}"` : "";
  if (config.showChannel === false) return `<input type="hidden" name="${escapeHtml(name)}"${idAttr} value="${escapeHtml(value || "")}">`;
  const empty = allowEmpty ? `<option value="">${escapeHtml(t("Chọn kênh"))}</option>` : "";
  return `<label class="field">${escapeHtml(t("Kênh"))}${required ? " *" : ""}<select name="${escapeHtml(name)}"${idAttr}>${empty}<option value="GT" ${value === "GT" ? "selected" : ""}>GT</option><option value="MT" ${value === "MT" ? "selected" : ""}>MT</option></select>${fieldError(name)}</label>`;
}

// ===== Kiểm tra form (dùng chung web và test) =====

function coordinateErrors(latitude, longitude) {
  const errors = {};
  const hasLat = latitude !== null && latitude !== undefined && latitude !== "";
  const hasLng = longitude !== null && longitude !== undefined && longitude !== "";
  if (hasLat !== hasLng) errors[hasLat ? "longitude" : "latitude"] = t("Nhập đủ cả vĩ độ và kinh độ.");
  if (hasLat && !(Number(latitude) >= -90 && Number(latitude) <= 90)) errors.latitude = t("Vĩ độ phải trong khoảng -90 đến 90.");
  if (hasLng && !(Number(longitude) >= -180 && Number(longitude) <= 180)) errors.longitude = t("Kinh độ phải trong khoảng -180 đến 180.");
  return errors;
}

/** Kiểm tra form liên hệ: tên bắt buộc, email đúng định dạng, tọa độ đủ cặp và trong khoảng hợp lệ. */
export function validateContactInput(body = {}) {
  const errors = coordinateErrors(body.latitude, body.longitude);
  if (!String(body.name || "").trim()) errors.name = t("Vui lòng nhập tên liên hệ.");
  if (body.email && !EMAIL_PATTERN.test(String(body.email))) errors.email = t("Email không đúng định dạng.");
  return errors;
}

/** Kiểm tra form lead: tên bắt buộc, điểm và xác suất trong khoảng 0–100 (giống BE). */
export function validateLeadInput(body = {}) {
  const errors = {};
  if (!String(body.title || "").trim()) errors.title = t("Vui lòng nhập tên điểm bán tiềm năng.");
  for (const key of ["score", "probability"]) {
    const value = Number(body[key]);
    if (!Number.isFinite(value) || value < 0 || value > 100) errors[key] = t("Giá trị phải trong khoảng 0 đến 100.");
  }
  return errors;
}

/** Kiểm tra form chuyển đổi lead: kênh GT cần nhà phân phối, kênh MT cần chuỗi (giống BE). */
export function validateLeadConvertInput(body = {}) {
  const errors = {};
  if (body.channel === "GT" && !body.distributorId) errors.distributorId = t("Điểm bán kênh GT cần chọn nhà phân phối.");
  if (body.channel === "MT" && !body.chainId) errors.chainId = t("Điểm bán kênh MT cần chọn chuỗi.");
  return errors;
}

/** Kiểm tra form hóa đơn điện tử nháp. */
export function validateInvoiceInput(body = {}) {
  const errors = {};
  if (!body.provider) errors.provider = t("Vui lòng chọn nhà cung cấp.");
  if (!body.currency) errors.currency = t("Vui lòng chọn tiền tệ.");
  if (!String(body.buyerName || "").trim()) errors.buyerName = t("Vui lòng nhập tên người mua.");
  if (body.buyerEmail && !EMAIL_PATTERN.test(String(body.buyerEmail))) errors.buyerEmail = t("Email không đúng định dạng.");
  const total = Number(body.total);
  if (body.total === null || body.total === undefined || body.total === "" || !Number.isFinite(total) || total < 0) errors.total = t("Tổng tiền phải là số không âm.");
  return errors;
}

/** Kiểm tra form tin nhắn: kênh hợp lệ, người nhận và nội dung bắt buộc; email đúng định dạng khi kênh là Email. */
export function validateMessageInput(body = {}) {
  const errors = {};
  if (!Object.hasOwn(MESSAGE_CHANNEL_LABELS, body.channel || "")) errors.channel = t("Vui lòng chọn kênh gửi.");
  if (!String(body.recipient || "").trim()) errors.recipient = t("Vui lòng nhập người nhận.");
  else if (body.channel === "Email" && !EMAIL_PATTERN.test(String(body.recipient).trim())) errors.recipient = t("Email không đúng định dạng.");
  if (!String(body.content || "").trim()) errors.content = t("Vui lòng nhập nội dung.");
  return errors;
}

// ===== Tiến trình lead và phiếu duyệt =====

/**
 * Thanh tiến trình giai đoạn lead: Mới → Đã viếng thăm → Chờ duyệt chuyển đổi → Đã chuyển điểm bán.
 * Lead thất bại dừng ở bước đã đạt (đã viếng thăm hay chưa) với kết quả "rejected" và lý do.
 */
export function buildLeadStageStepper(lead = {}) {
  const steps = [
    { key: "New", label: "Mới" },
    { key: "Visited", label: "Đã viếng thăm" },
    { key: "PendingConversion", label: "Chờ duyệt chuyển đổi" },
    { key: "Converted", label: "Đã chuyển điểm bán" }
  ];
  const stage = String(lead?.stage || "New");
  if (stage === "Converted") return { steps, currentKey: "Converted", outcome: "done", note: "Đã tạo điểm bán chính thức từ lead này." };
  if (stage === "Lost") {
    const at = lead?.lastVisitedAt ? "Visited" : "New";
    return { steps, currentKey: at, outcome: "rejected", note: lead?.lostReason ? `${t("Thất bại")}: ${lead.lostReason}` : t("Lead đã được đánh dấu thất bại.") };
  }
  if (stage === "PendingConversion") return { steps, currentKey: "PendingConversion", outcome: "", note: "Đang chờ phê duyệt chuyển đổi thành điểm bán." };
  if (stage === "Visited") return { steps, currentKey: "Visited", outcome: "", note: "Đã viếng thăm, có thể gửi duyệt chuyển đổi." };
  return { steps, currentKey: "New", outcome: "", note: stage === "Contacted" ? "Đã liên hệ, chưa viếng thăm." : "Lead mới, chưa viếng thăm." };
}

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

/** Thao tác dòng của lead theo giai đoạn: lead chờ duyệt, đã chuyển hoặc thất bại không viếng thăm/chuyển đổi được nữa. */
export function leadRowActions(lead = {}) {
  const stage = String(lead?.stage || "New");
  const open = !SYSTEM_LEAD_STAGES.includes(stage);
  return [
    { id: "detail", label: "Chi tiết" },
    ...(open ? [{ id: "visit", label: "Viếng thăm" }, { id: "convert", label: "Chuyển điểm bán" }] : []),
    ...(stage !== "Converted" ? [{ id: "edit", label: "Sửa" }] : []),
    ...(open ? [{ id: "lost", label: "Đánh dấu thất bại", danger: true }] : []),
    { id: "delete", label: "Xóa", danger: true }
  ];
}

// 1. LIÊN HỆ
async function renderContacts(content) {
  setBreadcrumbs("Liên hệ CRM");
  const view = getViewState("contacts", { filters: { showDeleted: false } });
  const actionGuard = createActionGuard();
  content.innerHTML = `${pageHeading("Liên hệ CRM", "Quản lý danh bạ khách hàng/đối tác và ngày sinh người đại diện.", `<button class="button button-primary" id="btn-create-contact" type="button" ${permAttr("contacts", "create")} data-write-action>＋ ${escapeHtml(t("Thêm liên hệ"))}</button>`)}<div id="crm-region">${loadingPanel()}</div>`;
  const region = $("#crm-region");
  const contactTypeLabels = Object.fromEntries(CONTACT_TYPE_OPTIONS.map((x) => [x.value, x.label]));
  let channelConfig = channelDisplayConfig(null);

  function draw() {
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "contacts",
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; loadContacts(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadContacts(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadContacts(); },
      onSortChange: () => { view.pageNumber = 1; loadContacts(); },
      columns: filterChannelColumns([
        ["name", "Tên liên hệ"], ["contactType", "Loại", (r) => escapeHtml(t(contactTypeLabels[r.contactType] || r.contactType || "—"))],
        ["phone", "Điện thoại"], ["email", "Email"], ["taxNumber", "Mã số thuế"], ["channel", "Kênh"], ["birthDate", "Ngày sinh"]
      ], channelConfig),
      actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }],
      bulkDeleteUrl: "/api/crm/contacts",
      ...trashFilterOptions("contacts", loadContacts, "contacts", view)
    });
  }

  async function loadContacts() {
    const loadTicket = beginViewLoad(content, "loadContacts");
    try {
      const params = buildListQuery(view);
      const [res, config] = await Promise.all([
        api(withDeletedQuery(`/api/crm/contacts?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }),
        fetchChannelConfig(loadTicket.signal)
      ]);
      if (!loadTicket.isCurrent()) return;
      channelConfig = config;
      applyCrmListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadContacts);
    }
  }

  function openContactForm(row = null) {
    const isEdit = Boolean(row);
    const ws = openPageWorkspace(region, {
      title: isEdit ? "Sửa liên hệ" : "Thêm liên hệ CRM",
      note: "Thông tin liên hệ dùng chung cho điểm bán tiềm năng, nhắc ngày sinh và chăm sóc khách hàng.",
      bodyHtml: `<form id="cnt-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Tên liên hệ"))} *<input name="name" maxlength="200" value="${escapeHtml(row?.name || "")}" required>${fieldError("name")}</label>
        <label class="field">${escapeHtml(t("Loại liên hệ"))}<select name="contactType">${staticOptionsHtml(CONTACT_TYPE_OPTIONS, row?.contactType || "Customer")}</select>${fieldError("contactType")}</label>
        <label class="field">${escapeHtml(t("Điện thoại"))}<input name="phone" maxlength="30" value="${escapeHtml(row?.phone || "")}">${fieldError("phone")}</label>
        <label class="field">${escapeHtml(t("Email"))}<input name="email" type="email" maxlength="200" value="${escapeHtml(row?.email || "")}">${fieldError("email")}</label>
        <label class="field">${escapeHtml(t("Mã số thuế"))}<input name="taxNumber" maxlength="30" value="${escapeHtml(row?.taxNumber || "")}">${fieldError("taxNumber")}</label>
        <label class="field">${escapeHtml(t("Ngày sinh"))}<input name="birthDate" type="date" value="${escapeHtml((row?.birthDate || "").slice(0, 10))}">${fieldError("birthDate")}</label>
        ${channelControlHtml(channelConfig, { value: row?.channel || "", allowEmpty: true })}
        <label class="field">${escapeHtml(t("Phân khúc RFM"))}<select name="rfmSegment">${staticOptionsHtml(RFM_SEGMENT_OPTIONS, row?.rfmSegment || "", "Không chọn")}</select></label>
        <label class="field full">${escapeHtml(t("Địa chỉ"))}<input name="address" maxlength="300" value="${escapeHtml(row?.address || "")}">${fieldError("address")}</label>
        <label class="field">${escapeHtml(t("Vĩ độ"))}<input name="latitude" type="number" step="any" value="${escapeHtml(row?.latitude ?? "")}">${fieldError("latitude")}</label>
        <label class="field">${escapeHtml(t("Kinh độ"))}<input name="longitude" type="number" step="any" value="${escapeHtml(row?.longitude ?? "")}">${fieldError("longitude")}</label>
      </div><div class="form-error" id="cnt-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`
    });
    if (!ws) return;
    const form = $("#cnt-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-contact", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const body = {
          name: String(fd.get("name") || "").trim(), contactType: fd.get("contactType") || "Customer",
          phone: textOrNull(fd.get("phone")), email: textOrNull(fd.get("email")), taxNumber: textOrNull(fd.get("taxNumber")),
          birthDate: fd.get("birthDate") || null, channel: fd.get("channel") || null, rfmSegment: fd.get("rfmSegment") || null,
          address: textOrNull(fd.get("address")), latitude: numberOrNull(fd.get("latitude")), longitude: numberOrNull(fd.get("longitude"))
        };
        if (rejectWithErrors(form, validateContactInput(body))) return;
        try {
          await api(isEdit ? `/api/crm/contacts/${encodeURIComponent(row.id)}` : "/api/crm/contacts", { method: isEdit ? "PUT" : "POST", body });
          if (!isViewActive(content)) return;
          ws.close();
          toast("Đã lưu liên hệ.", "success");
          loadContacts();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  $("#btn-create-contact")?.addEventListener("click", () => openContactForm());
  region.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const row = view.rows.find((x) => String(x.id) === String(btn.dataset.id));
    const { rowAction } = btn.dataset;
    if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết liên hệ", "Contact", "", { onEdit: () => { closeModal(); openContactForm(row); }, permResource: "contacts" });
    if (rowAction === "edit" && row) return openContactForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa liên hệ này?"))) return;
      actionGuard.run(`delete-contact-${btn.dataset.id}`, async () => {
        try {
          await api(`/api/crm/contacts/${encodeURIComponent(btn.dataset.id)}`, { method: "DELETE" });
          if (!isViewActive(content)) return;
          toast("Đã xóa liên hệ.", "success");
          loadContacts();
        } catch (e) {
          if (!isAbortError(e)) toast(e.message, "error");
        }
      }, btn);
    }
  });
  await loadContacts();
}

// 2. ĐIỂM BÁN TIỀM NĂNG (viếng thăm không cần lịch, đánh dấu thất bại, chuyển đổi thành điểm bán qua DOA)
async function renderLeads(content) {
  setBreadcrumbs("Điểm bán tiềm năng");
  const view = getViewState("leads", { filters: { channel: "", stage: "", showDeleted: false } });
  const actionGuard = createActionGuard();
  content.innerHTML = `${pageHeading("CRM điểm bán tiềm năng", "Khai thác điểm bán tiềm năng, viếng thăm không cần lịch trước, đánh dấu thất bại và chuyển đổi thành điểm bán qua phê duyệt.", `<button class="button button-primary" id="btn-create-lead" type="button" ${permAttr("leads", "create")} data-write-action>＋ ${escapeHtml(t("Tạo điểm bán tiềm năng"))}</button>`)}<div id="lead-region">${loadingPanel()}</div>`;
  const region = $("#lead-region");
  const sourceDeptLabels = Object.fromEntries(SOURCE_DEPARTMENT_OPTIONS.map((x) => [x.value, x.label]));
  let channelConfig = channelDisplayConfig(null);
  const byChannel = (items, ch, key = "channel") => (channelConfig.showChannel === false ? items : items.filter((x) => !x[key] || x[key] === ch || x[key] === "Shared"));
  const territoryLabel = (x) => `${x.name}${channelSuffix(x.channel, channelConfig)}`;

  function draw() {
    const { channel = "", stage = "" } = view.filters;
    const channelFilter = channelConfig.showChannel
      ? `<select id="lead-ch" class="filter-control" aria-label="${escapeHtml(t("Kênh"))}"><option value="">${escapeHtml(t("Tất cả kênh"))}</option><option value="GT" ${channel === "GT" ? "selected" : ""}>GT</option><option value="MT" ${channel === "MT" ? "selected" : ""}>MT</option></select>`
      : "";
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "leads",
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; loadLeads(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadLeads(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadLeads(); },
      onSortChange: () => { view.pageNumber = 1; loadLeads(); },
      toolbarHtml: `${channelFilter}<select id="lead-stage" class="filter-control" aria-label="${escapeHtml(t("Giai đoạn"))}"><option value="">${escapeHtml(t("Đang khai thác"))}</option>${optionList(LEAD_STAGE_LABELS, stage)}</select>`,
      columns: filterChannelColumns([
        ["title", "Tên điểm bán tiềm năng"], ["channel", "Kênh"],
        ["stage", "Giai đoạn", (r) => statusBadge(r.stage, t(LEAD_STAGE_LABELS[r.stage] || r.stage || "—"))],
        ["phone", "SĐT"], ["sourceDepartment", "Phòng ban nguồn", (r) => escapeHtml(t(sourceDeptLabels[r.sourceDepartment] || r.sourceDepartment || "—"))],
        ["score", "Điểm"], ["probability", "Xác suất (%)"], ["lastVisitedAt", "Viếng thăm gần nhất"], ["assignedTo", "Phụ trách"]
      ], channelConfig),
      actions: (r) => leadRowActions(r),
      bulkDeleteUrl: "/api/crm/leads",
      ...trashFilterOptions("leads", loadLeads, "leads", view)
    });
    $("#lead-ch")?.addEventListener("change", (e) => { view.filters.channel = e.target.value; view.pageNumber = 1; loadLeads(); });
    $("#lead-stage")?.addEventListener("change", (e) => { view.filters.stage = e.target.value; view.pageNumber = 1; loadLeads(); });
  }

  async function loadLeads() {
    const loadTicket = beginViewLoad(content, "loadLeads");
    try {
      const params = buildListQuery(view, { channel: view.filters.channel, stage: view.filters.stage });
      const [res, config] = await Promise.all([
        api(withDeletedQuery(`/api/crm/leads?${params}`, Boolean(view.filters.showDeleted)), { signal: loadTicket.signal }),
        fetchChannelConfig(loadTicket.signal)
      ]);
      if (!loadTicket.isCurrent()) return;
      channelConfig = config;
      if (!channelConfig.showChannel) view.filters.channel = "";
      applyCrmListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadLeads);
    }
  }

  async function openLeadForm(row = null) {
    const isEdit = Boolean(row);
    let contacts, dists, chains, terrs, emps;
    try {
      [contacts, dists, chains, terrs, emps] = await Promise.all([
        api("/api/crm/contacts?page=1&pageSize=200").then(normalizeArray),
        api("/api/dms/distributors").then(normalizeArray),
        channelConfig.showChain ? api("/api/dms/chains").then(normalizeArray) : Promise.resolve([]),
        api("/api/dms/territories").then(normalizeArray),
        api("/api/dms/employees").then(normalizeArray)
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được dữ liệu cho form điểm bán tiềm năng."), "error");
    }
    if (!isViewActive(content)) return;
    const initCh = row?.channel || "GT";
    const stage = row?.stage || "New";
    const stageControl = SYSTEM_LEAD_STAGES.includes(stage)
      ? `<label class="field">${escapeHtml(t("Giai đoạn"))}<input value="${escapeHtml(t(LEAD_STAGE_LABELS[stage] || stage))}" readonly><input type="hidden" name="stage" value="${escapeHtml(stage)}"></label>`
      : `<label class="field">${escapeHtml(t("Giai đoạn"))}<select name="stage">${EDITABLE_LEAD_STAGES.map((s) => `<option value="${s}" ${stage === s ? "selected" : ""}>${escapeHtml(t(LEAD_STAGE_LABELS[s]))}</option>`).join("")}</select>${fieldError("stage")}</label>`;
    const ws = openPageWorkspace(region, {
      title: isEdit ? "Cập nhật điểm bán tiềm năng" : "Tạo điểm bán tiềm năng",
      note: "Giai đoạn chờ duyệt, đã chuyển điểm bán và thất bại chỉ đổi qua các nút viếng thăm, chuyển đổi, đánh dấu thất bại.",
      bodyHtml: `<form id="lead-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Tên điểm bán tiềm năng"))} *<input name="title" maxlength="200" value="${escapeHtml(row?.title || "")}" required>${fieldError("title")}</label>
        ${channelControlHtml(channelConfig, { id: "lf-ch", value: initCh, required: true })}
        ${stageControl}
        <label class="field">${escapeHtml(t("Liên hệ CRM"))}<select name="contactId">${selectOptionsHtml(contacts, row?.contactId || "", "Không chọn")}</select>${fieldError("contactId")}</label>
        <label class="field">${escapeHtml(t("Số điện thoại"))}<input name="phone" maxlength="30" value="${escapeHtml(row?.phone || "")}">${fieldError("phone")}</label>
        <label class="field" id="lf-dist-wrap">${escapeHtml(t("Nhà phân phối"))}<select name="distributorId" id="lf-dist">${selectOptionsHtml(dists, row?.distributorId || "", "Chọn NPP")}</select>${fieldError("distributorId")}</label>
        ${channelConfig.showChain ? `<label class="field" id="lf-chain-wrap">${escapeHtml(t("Chuỗi (MT)"))}<select name="chainId" id="lf-chain">${selectOptionsHtml(chains, row?.chainId || "", "Chọn chuỗi")}</select>${fieldError("chainId")}</label>` : ""}
        <label class="field">${escapeHtml(t("Địa bàn"))}<select name="territoryId" id="lf-terr">${selectOptionsHtml(byChannel(terrs, initCh), row?.territoryId || "", "Chọn địa bàn", "id", territoryLabel)}</select>${fieldError("territoryId")}</label>
        <label class="field">${escapeHtml(t("Nhân sự phụ trách"))}<select name="assignedEmployeeId" id="lf-emp">${selectOptionsHtml(byChannel(emps, initCh, "businessChannel"), row?.assignedEmployeeId || "", "Chọn nhân sự", "id", (e) => e.fullName)}</select>${fieldError("assignedEmployeeId")}</label>
        <label class="field">${escapeHtml(t("Phòng ban nguồn"))}<select name="sourceDepartment">${staticOptionsHtml(SOURCE_DEPARTMENT_OPTIONS, row?.sourceDepartment || "", "Không chọn")}</select></label>
        <label class="field">${escapeHtml(t("Ngày sinh đại diện"))}<input name="representativeBirthDate" type="date" value="${escapeHtml((row?.representativeBirthDate || "").slice(0, 10))}">${fieldError("representativeBirthDate")}</label>
        <label class="field">${escapeHtml(t("Điểm (0–100)"))}<input name="score" type="number" min="0" max="100" value="${escapeHtml(row?.score ?? 50)}">${fieldError("score")}</label>
        <label class="field">${escapeHtml(t("Xác suất (%)"))}<input name="probability" type="number" min="0" max="100" value="${escapeHtml(row?.probability ?? 50)}">${fieldError("probability")}</label>
        <label class="field full">${escapeHtml(t("Địa chỉ"))}<input name="address" maxlength="300" value="${escapeHtml(row?.address || "")}">${fieldError("address")}</label>
      </div><div class="form-error" id="lead-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu"))}</button></div></form>`
    });
    if (!ws) return;
    bindChannelTargets($("#lf-ch"), { distWrap: $("#lf-dist-wrap"), distSelect: $("#lf-dist"), chainWrap: $("#lf-chain-wrap"), chainSelect: $("#lf-chain") });
    $("#lf-ch")?.addEventListener("change", (ev) => {
      const ch = ev.target.value;
      $("#lf-terr").innerHTML = selectOptionsHtml(byChannel(terrs, ch), $("#lf-terr").value, "Chọn địa bàn", "id", territoryLabel);
      $("#lf-emp").innerHTML = selectOptionsHtml(byChannel(emps, ch, "businessChannel"), $("#lf-emp").value, "Chọn nhân sự", "id", (e) => e.fullName);
    });
    const form = $("#lead-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-lead", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        // Gửi lại các trường form không sửa (tọa độ, tuyến, nguồn...) để PUT không xóa dữ liệu Mobile đã ghi.
        const body = {
          ...(row || {}),
          title: String(fd.get("title") || "").trim(), channel: fd.get("channel") || initCh, contactId: fd.get("contactId") || null,
          phone: textOrNull(fd.get("phone")), distributorId: fd.get("distributorId") || null, chainId: fd.get("chainId") || row?.chainId || null,
          territoryId: fd.get("territoryId") || null, assignedEmployeeId: fd.get("assignedEmployeeId") || null,
          sourceDepartment: fd.get("sourceDepartment") || null, representativeBirthDate: fd.get("representativeBirthDate") || null,
          score: numberOrNull(fd.get("score")) ?? 0, probability: numberOrNull(fd.get("probability")) ?? 0,
          address: textOrNull(fd.get("address")), stage: fd.get("stage") || stage
        };
        if (rejectWithErrors(form, validateLeadInput(body))) return;
        try {
          await api(isEdit ? `/api/crm/leads/${encodeURIComponent(row.id)}` : "/api/crm/leads", { method: isEdit ? "PUT" : "POST", body });
          if (!isViewActive(content)) return;
          ws.close();
          toast("Đã lưu điểm bán tiềm năng.", "success");
          loadLeads();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  /** Chi tiết lead: tiến trình giai đoạn và (nếu có quyền xem phê duyệt) tiến trình phiếu chuyển đổi theo cấp. */
  async function openLeadDetail(row) {
    const stageStepper = buildLeadStageStepper(row);
    let approvalHtml = "";
    if (row.approvalRequestId && hasPermission("approvals", "view")) {
      try {
        const request = await api(`/api/approvals/requests/${encodeURIComponent(row.approvalRequestId)}`);
        if (!isViewActive(content)) return;
        const stepper = buildApprovalStepper(request);
        approvalHtml = `${workflowStepperHtml(stepper.steps, stepper.currentKey, { outcome: stepper.outcome, note: stepper.note, label: "Phiếu duyệt chuyển đổi" })}${auditTimelineHtml(buildApprovalTimelineEvents(request), { title: "Lịch sử duyệt chuyển đổi", emptyText: "Chưa có quyết định nào." })}`;
      } catch (e) {
        if (isAbortError(e)) return;
        approvalHtml = `<div class="empty-state">${escapeHtml(t("Không tải được tiến trình phiếu duyệt chuyển đổi."))}</div>`;
      }
    }
    if (!isViewActive(content)) return;
    const extra = `${workflowStepperHtml(stageStepper.steps, stageStepper.currentKey, { outcome: stageStepper.outcome, note: stageStepper.note, label: "Giai đoạn điểm bán tiềm năng" })}${approvalHtml}`;
    const canEdit = row.stage !== "Converted";
    return showRecordDetailsModal(row, `${t("Chi tiết điểm bán tiềm năng")}: ${row.title || ""}`, "Lead", extra, canEdit ? { onEdit: () => { closeModal(); openLeadForm(row); }, permResource: "leads" } : null);
  }

  function openVisitForm(row) {
    showModal(`${t("Viếng thăm điểm bán tiềm năng")}: ${row.title}`, "Viếng thăm nhanh không cần tạo lịch trước.", `<form id="lv-form" novalidate><div class="form-grid">
      <label class="field">${escapeHtml(t("Vĩ độ"))}<input name="latitude" type="number" step="any" value="${escapeHtml(row.latitude ?? "")}">${fieldError("latitude")}</label>
      <label class="field">${escapeHtml(t("Kinh độ"))}<input name="longitude" type="number" step="any" value="${escapeHtml(row.longitude ?? "")}">${fieldError("longitude")}</label>
      <label class="field full">${escapeHtml(t("Link ảnh"))}<input name="photoUrl" type="url" maxlength="500">${fieldError("photoUrl")}</label>
      <label class="field full">${escapeHtml(t("Ghi chú viếng thăm"))}<textarea name="note" maxlength="1000"></textarea></label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu viếng thăm"))}</button></div></form>`);
    const form = $("#lv-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run(`visit-lead-${row.id}`, async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const body = { latitude: numberOrNull(fd.get("latitude")), longitude: numberOrNull(fd.get("longitude")), photoUrl: textOrNull(fd.get("photoUrl")), note: textOrNull(fd.get("note")) };
        if (rejectWithErrors(form, coordinateErrors(body.latitude, body.longitude))) return;
        try {
          await api(`/api/crm/leads/${encodeURIComponent(row.id)}/visit`, { method: "POST", body });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã ghi nhận viếng thăm điểm bán tiềm năng.", "success"); loadLeads();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  function openLostForm(row) {
    showModal(`${t("Đánh dấu thất bại")}: ${row.title}`, "Ghi nhận lý do từ chối hoặc ngưng khai thác điểm bán tiềm năng.", `<form id="lead-lost-form" novalidate><div class="form-grid">
      <label class="field full">${escapeHtml(t("Lý do từ chối / ngưng khai thác"))} *<textarea name="reason" maxlength="500" required placeholder="${escapeHtml(t("Nhập lý do..."))}"></textarea>${fieldError("reason")}</label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-danger" type="submit" data-write-action>${escapeHtml(t("Xác nhận thất bại"))}</button></div></form>`);
    const form = $("#lead-lost-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run(`lost-lead-${row.id}`, async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const reason = String(new FormData(form).get("reason") || "").trim();
        if (rejectWithErrors(form, reason ? {} : { reason: t("Vui lòng nhập lý do.") })) return;
        try {
          await api(`/api/crm/leads/${encodeURIComponent(row.id)}/lost`, { method: "POST", body: { reason } });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã đánh dấu điểm bán tiềm năng thất bại.", "success"); loadLeads();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  async function openConvertForm(row) {
    let dists, chains, terrs, routes;
    try {
      [dists, chains, terrs, routes] = await Promise.all([
        api("/api/dms/distributors").then(normalizeArray),
        channelConfig.showChain ? api("/api/dms/chains").then(normalizeArray) : Promise.resolve([]),
        api("/api/dms/territories").then(normalizeArray),
        api("/api/dms/routes").then(normalizeArray)
      ]);
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được dữ liệu cho form chuyển đổi."), "error");
    }
    if (!isViewActive(content)) return;
    const initCh = row.channel || "GT";
    const stageStepper = buildLeadStageStepper({ ...row, stage: "PendingConversion" });
    const ws = openPageWorkspace(region, {
      title: `${t("Chuyển đổi thành điểm bán")}: ${row.title || ""}`,
      note: "Gửi phiếu duyệt chuyển đổi; khi duyệt cấp cuối hệ thống tự tạo điểm bán chính thức. Công ty chưa bật phê duyệt thì tạo điểm bán ngay.",
      bodyHtml: `${workflowStepperHtml(stageStepper.steps, stageStepper.currentKey, { note: "Sau khi gửi, lead chuyển sang chờ duyệt chuyển đổi.", label: "Giai đoạn điểm bán tiềm năng" })}<form id="lc-form" novalidate><div class="form-grid">
        <label class="field">${escapeHtml(t("Mã điểm bán dự kiến"))}<input name="outletCode" maxlength="50" placeholder="${escapeHtml(t("Tự sinh nếu để trống"))}">${fieldError("outletCode")}</label>
        <label class="field">${escapeHtml(t("Tên điểm bán"))}<input name="outletName" maxlength="200" value="${escapeHtml(row.title || "")}">${fieldError("outletName")}</label>
        ${channelControlHtml(channelConfig, { id: "lc-ch", value: initCh, required: true })}
        <label class="field" id="lc-dist-wrap">${escapeHtml(t("Nhà phân phối"))}<select name="distributorId" id="lc-dist">${selectOptionsHtml(dists, row.distributorId || "", "Chọn NPP")}</select>${fieldError("distributorId")}</label>
        ${channelConfig.showChain ? `<label class="field" id="lc-chain-wrap">${escapeHtml(t("Chuỗi (MT)"))}<select name="chainId" id="lc-chain">${selectOptionsHtml(chains, row.chainId || "", "Chọn chuỗi")}</select>${fieldError("chainId")}</label>` : ""}
        <label class="field">${escapeHtml(t("Địa bàn"))}<select name="territoryId" id="lc-terr">${selectOptionsHtml(byChannel(terrs, initCh), row.territoryId || "", "Chọn địa bàn", "id", territoryLabel)}</select>${fieldError("territoryId")}</label>
        <label class="field full">${escapeHtml(t("Tuyến bán hàng"))}<select name="routeId" id="lc-route">${selectOptionsHtml(byChannel(routes, initCh), row.routeId || "", "Chọn tuyến")}</select>${fieldError("routeId")}</label>
      </div><div class="form-error" id="lc-form-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-workspace-close>${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Gửi duyệt chuyển đổi"))}</button></div></form>`
    });
    if (!ws) return;
    bindChannelTargets($("#lc-ch"), { distWrap: $("#lc-dist-wrap"), distSelect: $("#lc-dist"), chainWrap: $("#lc-chain-wrap"), chainSelect: $("#lc-chain") });
    $("#lc-ch")?.addEventListener("change", (ev) => {
      const ch = ev.target.value;
      $("#lc-terr").innerHTML = selectOptionsHtml(byChannel(terrs, ch), "", "Chọn địa bàn", "id", territoryLabel);
      $("#lc-route").innerHTML = selectOptionsHtml(byChannel(routes, ch), "", "Chọn tuyến");
    });
    const form = $("#lc-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run(`convert-lead-${row.id}`, async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const body = {
          outletCode: textOrNull(fd.get("outletCode")), outletName: textOrNull(fd.get("outletName")), channel: fd.get("channel") || initCh,
          distributorId: fd.get("distributorId") || null, chainId: fd.get("chainId") || (channelConfig.showChain ? null : row.chainId || null),
          territoryId: fd.get("territoryId") || null, routeId: fd.get("routeId") || null
        };
        if (rejectWithErrors(form, validateLeadConvertInput(body))) return;
        try {
          const res = await api(`/api/crm/leads/${encodeURIComponent(row.id)}/convert`, { method: "POST", body });
          if (!isViewActive(content)) return;
          ws.close();
          toast(res?.outlet ? "Đã chuyển đổi thành điểm bán." : "Đã gửi phiếu chuyển đổi sang điểm bán vào phê duyệt.", "success");
          loadLeads();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  $("#btn-create-lead")?.addEventListener("click", () => openLeadForm());
  region.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = view.rows.find((x) => String(x.id) === String(id));
    if (rowAction === "delete") {
      if (!confirm(t("Xóa điểm bán tiềm năng này?"))) return;
      actionGuard.run(`delete-lead-${id}`, async () => {
        try {
          await api(`/api/crm/leads/${encodeURIComponent(id)}`, { method: "DELETE" });
          if (!isViewActive(content)) return;
          toast("Đã xóa điểm bán tiềm năng.", "success");
          loadLeads();
        } catch (e) {
          if (!isAbortError(e)) toast(e.message, "error");
        }
      }, btn);
      return;
    }
    if (!row) return;
    if (rowAction === "detail") return openLeadDetail(row);
    if (rowAction === "edit") return openLeadForm(row);
    if (rowAction === "visit") return openVisitForm(row);
    if (rowAction === "lost") return openLostForm(row);
    if (rowAction === "convert") return openConvertForm(row);
  });
  await loadLeads();
}

// 3. HÓA ĐƠN ĐIỆN TỬ (bản nháp; phát hành qua nhà cung cấp chưa cấu hình nên nút phát hành giữ tắt)
async function renderInvoices(content) {
  setBreadcrumbs("Hóa đơn điện tử");
  const view = getViewState("invoices", { filters: { status: "" } });
  const actionGuard = createActionGuard();
  content.innerHTML = `${pageHeading("Hóa đơn điện tử", "Bản nháp hóa đơn lưu trong hệ thống; phát hành cần cấu hình nhà cung cấp hóa đơn điện tử.", `<button class="button button-primary" id="btn-create-inv" type="button" ${permAttr("invoices", "create")} data-write-action>＋ ${escapeHtml(t("Tạo hóa đơn nháp"))}</button>`)}<div id="inv-el-region">${loadingPanel()}</div>`;
  const region = $("#inv-el-region");

  function draw() {
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "invoices",
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; loadInvoices(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadInvoices(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadInvoices(); },
      onSortChange: () => { view.pageNumber = 1; loadInvoices(); },
      toolbarHtml: `<select id="inv-status" class="filter-control" aria-label="${escapeHtml(t("Trạng thái"))}"><option value="">${escapeHtml(t("Tất cả trạng thái"))}</option>${optionList(INVOICE_STATUS_LABELS, view.filters.status || "")}</select>`,
      columns: [
        ["invoiceNumber", "Số hóa đơn"], ["buyerName", "Khách hàng"], ["buyerTaxNumber", "Mã số thuế"], ["provider", "Nhà cung cấp"],
        ["currency", "Tiền tệ"], ["total", "Tổng tiền", (r) => escapeHtml(formatValue(r.total, "total", r.currency))],
        ["status", "Trạng thái", (r) => statusBadge(r.status, t(INVOICE_STATUS_LABELS[r.status] || r.status || "—"))]
      ],
      actions: ["detail", "issue-disabled"]
    });
    $("#inv-status")?.addEventListener("change", (e) => { view.filters.status = e.target.value; view.pageNumber = 1; loadInvoices(); });
  }

  async function loadInvoices() {
    const loadTicket = beginViewLoad(content, "loadInvoices");
    try {
      const res = await api(`/api/invoices/electronic?${buildListQuery(view, { status: view.filters.status })}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyCrmListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadInvoices);
    }
  }

  async function openInvoiceForm() {
    let orders;
    try {
      orders = normalizeArray(await api("/api/dms/orders?page=1&pageSize=100"));
    } catch (e) {
      if (isAbortError(e)) return;
      return toast(e.message || t("Không tải được danh sách đơn hàng."), "error");
    }
    if (!isViewActive(content)) return;
    showModal("Tạo hóa đơn điện tử nháp", "Hóa đơn lưu ở trạng thái nháp; phát hành cần cấu hình nhà cung cấp.", `<form id="einv-form" novalidate><div class="form-grid">
      <label class="field">${escapeHtml(t("Đơn hàng liên kết"))}<select name="dmsOrderId" id="einv-order">${selectOptionsHtml(orders, "", "Không liên kết", "id", (o) => `${o.orderNumber} (${formatValue(o.total, "total", o.currency)})`)}</select>${fieldError("dmsOrderId")}</label>
      <label class="field">${escapeHtml(t("Nhà cung cấp"))} *<select name="provider" required>${staticOptionsHtml(INVOICE_PROVIDER_OPTIONS, "VNPT")}</select>${fieldError("provider")}</label>
      <label class="field">${escapeHtml(t("Tiền tệ"))} *<select name="currency" id="einv-currency" required>${currencyOptionsHtml()}</select>${fieldError("currency")}</label>
      <label class="field">${escapeHtml(t("Tên người mua"))} *<input name="buyerName" maxlength="100" required>${fieldError("buyerName")}</label>
      <label class="field">${escapeHtml(t("Mã số thuế"))}<input name="buyerTaxNumber" maxlength="30">${fieldError("buyerTaxNumber")}</label>
      <label class="field">${escapeHtml(t("Email người mua"))}<input name="buyerEmail" type="email" maxlength="200">${fieldError("buyerEmail")}</label>
      <label class="field">${escapeHtml(t("Tổng tiền"))} *<input name="total" type="number" step="any" min="0" required>${fieldError("total")}</label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Lưu nháp"))}</button></div></form>`);
    $("#einv-order")?.addEventListener("change", (ev) => {
      const order = orders.find((o) => String(o.id) === String(ev.target.value));
      const currencySelect = $("#einv-currency");
      if (order?.currency && currencySelect) currencySelect.value = order.currency;
    });
    const form = $("#einv-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-invoice", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const body = {
          dmsOrderId: fd.get("dmsOrderId") || null, provider: fd.get("provider"), currency: fd.get("currency"),
          buyerName: String(fd.get("buyerName") || "").trim(), buyerTaxNumber: textOrNull(fd.get("buyerTaxNumber")),
          buyerEmail: textOrNull(fd.get("buyerEmail")), total: fd.get("total")
        };
        if (rejectWithErrors(form, validateInvoiceInput(body))) return;
        try {
          await api("/api/invoices/electronic", { method: "POST", body: { ...body, total: Number(body.total) } });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã lưu hóa đơn nháp.", "success"); loadInvoices();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  $("#btn-create-inv")?.addEventListener("click", () => openInvoiceForm());
  region.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-row-action='detail']");
    if (!btn) return;
    const row = view.rows.find((x) => String(x.id) === String(btn.dataset.id));
    if (row) showRecordDetailsModal(row, "Chi tiết hóa đơn điện tử", "ElectronicInvoice");
  });
  await loadInvoices();
}

// 4. TIN NHẮN & NHẬT KÝ TÍCH HỢP
async function renderCommunications(content) {
  setBreadcrumbs("Tin nhắn & tích hợp");
  if (!COMMUNICATION_TABS.includes(state.tab)) state.tab = "messages";
  const tab = state.tab;
  const tabs = [{ label: "Hàng đợi tin nhắn", value: "messages" }, { label: "Nhật ký tích hợp", value: "logs" }];
  const createBtn = tab === "messages" ? `<button class="button button-primary" id="btn-create-msg" type="button" ${permAttr("communications", "create")} data-write-action>＋ ${escapeHtml(t("Tạo bản ghi tin nhắn"))}</button>` : "";
  content.innerHTML = `${pageHeading("Truyền thông & nhật ký tích hợp", "Ghi nhận tin nhắn SMS, Zalo, Email hoặc thông báo đẩy vào hàng đợi và theo dõi nhật ký tích hợp.", createBtn)}${renderTabs(tabs, tab)}<div id="comm-region">${loadingPanel()}</div>`;
  const region = $("#comm-region");
  if (tab === "messages") return renderMessagesTab(content, region);
  return renderIntegrationLogsTab(content, region);
}

async function renderMessagesTab(content, region) {
  const view = getViewState("communication-messages", { filters: { channel: "", status: "" } });
  const actionGuard = createActionGuard();

  function draw() {
    const { channel = "", status = "" } = view.filters;
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "communications",
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; loadMessages(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadMessages(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadMessages(); },
      onSortChange: () => { view.pageNumber = 1; loadMessages(); },
      toolbarHtml: `<select id="msg-channel" class="filter-control" aria-label="${escapeHtml(t("Kênh gửi"))}"><option value="">${escapeHtml(t("Tất cả kênh gửi"))}</option>${optionList(MESSAGE_CHANNEL_LABELS, channel)}</select><select id="msg-status" class="filter-control" aria-label="${escapeHtml(t("Trạng thái"))}"><option value="">${escapeHtml(t("Tất cả trạng thái"))}</option>${optionList(MESSAGE_STATUS_LABELS, status)}</select>`,
      columns: [
        ["channel", "Kênh gửi", (r) => escapeHtml(t(MESSAGE_CHANNEL_LABELS[r.channel] || r.channel || "—"))], ["recipient", "Người nhận"], ["content", "Nội dung"],
        ["provider", "Nhà cung cấp"], ["status", "Trạng thái", (r) => statusBadge(r.status, t(MESSAGE_STATUS_LABELS[r.status] || r.status || "—"))], ["createdAt", "Ngày tạo"]
      ],
      actions: [{ id: "detail", label: "Chi tiết" }]
    });
    $("#msg-channel")?.addEventListener("change", (e) => { view.filters.channel = e.target.value; view.pageNumber = 1; loadMessages(); });
    $("#msg-status")?.addEventListener("change", (e) => { view.filters.status = e.target.value; view.pageNumber = 1; loadMessages(); });
  }

  async function loadMessages() {
    const loadTicket = beginViewLoad(content, "loadMessages");
    try {
      const res = await api(`/api/communications/messages?${buildListQuery(view, { channel: view.filters.channel, status: view.filters.status })}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyCrmListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadMessages);
    }
  }

  function openMessageForm() {
    showModal("Tạo bản ghi tin nhắn", "Bản ghi được đưa vào hàng đợi xử lý; cần cấu hình nhà cung cấp để gửi thực tế.", `<form id="msg-form" novalidate><div class="form-grid">
      <label class="field">${escapeHtml(t("Kênh gửi"))} *<select name="channel" required>${optionList(MESSAGE_CHANNEL_LABELS, "SMS")}</select>${fieldError("channel")}</label>
      <label class="field">${escapeHtml(t("Nhà cung cấp"))}<select name="provider">${staticOptionsHtml(COMM_PROVIDER_OPTIONS, "", "Không chọn")}</select>${fieldError("provider")}</label>
      <label class="field full">${escapeHtml(t("Người nhận"))} *<input name="recipient" maxlength="200" required>${fieldError("recipient")}</label>
      <label class="field full">${escapeHtml(t("Nội dung"))} *<textarea name="content" maxlength="2000" required></textarea>${fieldError("content")}</label>
    </div><div class="form-error" id="modal-error" data-error-summary></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">${escapeHtml(t("Hủy"))}</button><button class="button button-primary" type="submit" data-write-action>${escapeHtml(t("Xếp hàng đợi"))}</button></div></form>`);
    const form = $("#msg-form");
    form?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      actionGuard.run("save-message", async () => {
        clearFieldErrors(form);
        showErrorSummary(form);
        const fd = new FormData(form);
        const body = { channel: fd.get("channel"), provider: fd.get("provider") || null, recipient: String(fd.get("recipient") || "").trim(), content: String(fd.get("content") || "").trim() };
        if (rejectWithErrors(form, validateMessageInput(body))) return;
        try {
          await api("/api/communications/messages", { method: "POST", body });
          if (!isViewActive(content)) return;
          closeModal(); toast("Đã đưa tin nhắn vào hàng đợi.", "success"); loadMessages();
        } catch (e) {
          if (isAbortError(e)) return;
          showFormApiError(form, e);
        }
      }, submitButtonOf(form));
    });
  }

  $("#btn-create-msg")?.addEventListener("click", () => openMessageForm());
  region.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-row-action='detail']");
    if (!btn) return;
    const row = view.rows.find((x) => String(x.id) === String(btn.dataset.id));
    if (row) showRecordDetailsModal(row, "Chi tiết tin nhắn");
  });
  await loadMessages();
}

async function renderIntegrationLogsTab(content, region) {
  const view = getViewState("communication-logs", { filters: { status: "" } });

  function draw() {
    renderDataTable(region, {
      rows: view.rows, search: view.search, viewState: view, permResource: "communications",
      paginated: true, pageNumber: view.pageNumber, pageSize: view.pageSize, total: view.total,
      onPageChange: (p) => { view.pageNumber = p; loadIntegrationLogs(); },
      onPageSizeChange: (n) => { view.pageSize = normalizePageSize(n); view.pageNumber = 1; loadIntegrationLogs(); },
      onServerSearch: (v) => { view.search = v; view.pageNumber = 1; loadIntegrationLogs(); },
      onSortChange: () => { view.pageNumber = 1; loadIntegrationLogs(); },
      columns: [["occurredAt", "Thời gian"], ["integration", "Tích hợp"], ["operation", "Thao tác"], ["status", "Trạng thái"], ["referenceId", "Mã tham chiếu"], ["responseSummary", "Tóm tắt"]],
      actions: [{ id: "detail", label: "Chi tiết" }]
    });
  }

  async function loadIntegrationLogs() {
    const loadTicket = beginViewLoad(content, "loadIntegrationLogs");
    try {
      const res = await api(`/api/communications/logs?${buildListQuery(view, { status: view.filters.status })}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      applyCrmListResult(view, res);
      draw();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, e, loadIntegrationLogs);
    }
  }

  region.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-row-action='detail']");
    if (!btn) return;
    const row = view.rows.find((x) => String(x.id) === String(btn.dataset.id));
    if (row) showRecordDetailsModal(row, "Chi tiết nhật ký tích hợp");
  });
  await loadIntegrationLogs();
}
