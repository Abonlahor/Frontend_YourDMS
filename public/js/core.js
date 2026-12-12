import { applyCachedCompanyTheme, applyCompanyLogoDisplays, applyCompanyThemeFromSettings } from "./theme.js";
import { getLocale, t } from "./i18n.js";
import { enhanceFieldTooltips, initFieldTooltipObserver } from "./field-tooltips.js";
import { applyPermissionGuard } from "./permission-guard.js";
export { enhanceFieldTooltips, initFieldTooltipObserver };

export const state = {
  user: null,
  token: localStorage.getItem("yourdms_access_token"),
  companyId: localStorage.getItem("yourdms_company_id") || "",
  groupId: localStorage.getItem("yourdms_group_id") || "",
  companies: [],
  companyGroups: [],
  companySettings: null,
  enabledModules: null,
  moduleCatalog: [],
  modulePresets: [],
  navigationTree: null,
  activeNavContext: null,
  openSubmenus: new Set(),
  permissions: null,
  currencies: [],
  userDirectory: {},
  userDirectoryLoadedFor: "",
  page: "overview",
  openNavGroup: "",
  navSearch: "",
  // Phase 3i: bỏ các trường danh sách dùng chung (pageData, pageNumber, pageSize, search, sortBy, sortDir, status, filters);
  // mỗi màn hình giữ trang, tìm kiếm, bộ lọc trong state riêng (getViewState). Chỉ giữ bộ chọn tab.
  tab: "",
  territoryTab: "Vùng",
  loading: false,
  contextStatus: "uninitialized",
  contextVersion: 0,
  contextError: "",
  contextAbortController: null,
  pageRenderVersion: 0,
  pageAbortController: null,
  dashboardRange: "week",
  dashboardFrom: "",
  dashboardTo: "",
  selectedDistributorId: "",
  selectedWarehouseId: ""
  // Phase 3d: bỏ selectedOrderType; Bảng giá (3a) và Đơn hàng (3d) giữ loại đơn trong state riêng của màn hình.
};

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

export function getValue(object, key) {
  if (!object || !key) return "";
  const candidates = [key, key.charAt(0).toUpperCase() + key.slice(1)];
  for (const candidate of candidates) {
    if (object[candidate] !== undefined && object[candidate] !== null) return object[candidate];
  }
  if (key === "contactName" && object.contact) return object.contact.name || object.contact.Name || "";
  if (key === "requesterName") return object.requester || object.requester?.userName || "";
  if (key === "employeeName" && object.employee) return object.employee.fullName || object.employee.name || "";
  if (key === "buyerName" && object.buyer) return object.buyer.name || "";
  return "";
}

/** Thêm onlyDeleted=true khi xem thùng rác. Phase 3i: cờ truyền từ state riêng của màn hình (`view.filters.showDeleted`). */
export function withDeletedQuery(url, isDeleted = false) {
  if (!isDeleted) return url;
  return `${url}${url.includes("?") ? "&" : "?"}onlyDeleted=true`;
}

export function isGroupContext() {
  return Boolean(state.groupId);
}

export function getActiveCompany() {
  if (isGroupContext()) {
    return state.companyGroups.find((g) => String(g.id) === String(state.groupId)) || null;
  }
  return state.companies.find((c) => String(c.id) === String(state.companyId)) || state.companies[0] || null;
}

export function getDefaultCurrencyCode() {
  const def = (state.currencies || []).find((c) => c.isDefault && c.isActive !== false);
  return def?.code || state.companySettings?.defaultCurrencyCode || "VND";
}

export function getActiveCurrencies() {
  const active = (state.currencies || []).filter((c) => c.isActive !== false);
  if (active.length) return active;
  const code = getDefaultCurrencyCode();
  return [{ code, name: code, symbol: code === "VND" ? "₫" : code === "USD" ? "$" : code, decimalPlaces: code === "VND" ? 0 : 2, isDefault: true, isActive: true }];
}

export function formatMoney(value, currencyCode = null) {
  const num = Number(value ?? 0);
  const code = String(currencyCode || getDefaultCurrencyCode() || "VND").toUpperCase();
  const cfg = (state.currencies || []).find((c) => String(c.code).toUpperCase() === code);
  const decimals = Number.isInteger(cfg?.decimalPlaces) ? cfg.decimalPlaces : (["VND", "JPY", "KHR", "LAK"].includes(code) ? 0 : 2);
  try {
    return new Intl.NumberFormat(getLocale(), {
      style: "currency",
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(num);
  } catch {
    return `${new Intl.NumberFormat(getLocale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(num)} ${code}`;
  }
}

export function formatValue(value, key = "", currencyCode = null) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? t("Có") : t("Không");
  if (typeof value === "object") return JSON.stringify(value);
  if (/^(occurredAt|createdAt|updatedAt|deletedAt|installedAt|checkInAt|checkOutAt|orderedAt|acceptedAt|reviewedAt|deliveredAt|postedAt|approvedAt|activatedAt|nextActivityAt|lastVisitedAt|changedAt|reportedAt|stockedAt|timestamp|promoCalculatedAt|promoConfirmedAt|submittedAt|issuedAt|shippingStartedAt|partialDeliveryDeadlineAt|completedAt|returnedAt|cancelledAt)$/i.test(key) && !Number.isNaN(Date.parse(value))) {
    const tz = state.companySettings?.timeZoneId || "Asia/Ho_Chi_Minh";
    try {
      return new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date(value));
    } catch {
      return new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
    }
  }
  if (/^(effectiveFrom|effectiveTo|startDate|endDate|plannedFor|date|birthDate|representativeBirthDate|productionDate|expirationDate)$/i.test(key) && /^\d{4}-\d{2}-\d{2}/.test(String(value))) {
    const [y, m, d] = String(value).slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }
  if (/(total|revenue|amount|target|sales|price|subtotal|discount|tax|value|rewardValue|minOrderAmount)$/i.test(key) && !/percent/i.test(key) && typeof value === "number") {
    return formatMoney(value, currencyCode);
  }
  const keyLower = String(key || "").toLowerCase();
  const strVal = String(value);
  const promoTypeMap = {
    discountpercent: "Giảm theo %",
    discountamount: "Giảm số tiền",
    freegift: "Tặng sản phẩm",
    posmgift: "Tặng vật phẩm POSM",
    freeshipping: "Miễn phí giao hàng",
    loyaltypoints: "Tích điểm thưởng"
  };
  if (keyLower === "promotiontype" && promoTypeMap[strVal.toLowerCase()]) {
    return t(promoTypeMap[strVal.toLowerCase()]);
  }
  const outletTypeMap = {
    retail: "Cửa hàng bán lẻ",
    moderntrade: "Siêu thị / chuỗi hiện đại",
    wholesale: "Đại lý bán buôn",
    pharmacy: "Nhà thuốc",
    restaurant: "Nhà hàng / quán ăn",
    minimart: "Cửa hàng tiện lợi (MiniMart)",
    cafe: "Quán cà phê",
    grocery: "Tạp hóa",
    supermarket: "Siêu thị",
    other: "Khác"
  };
  if (keyLower === "outlettype" && outletTypeMap[strVal.toLowerCase()]) {
    return t(outletTypeMap[strVal.toLowerCase()]);
  }
  if (/status$/i.test(key) && STATUS_LABELS_VI[strVal.toLowerCase()]) {
    return t(STATUS_LABELS_VI[strVal.toLowerCase()]);
  }
  if (keyLower === "frequencytype") {
    const fMap = { weekly: "Hàng tuần", biweekly: "2 tuần/lần", monthly: "Hàng tháng" };
    if (fMap[strVal.toLowerCase()]) return t(fMap[strVal.toLowerCase()]);
  }
  return strVal;
}

export function normalizeArray(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.items)) return data.items;
  if (data && Array.isArray(data.data)) return data.data;
  return [];
}

const STATUS_LABELS_VI = {
  active: "Đang hoạt động",
  inactive: "Ngưng hoạt động",
  draft: "Nháp",
  returned: "Trả lại đơn",
  applyingpromo: "Đang tính khuyến mãi",
  promoapplied: "Đã áp dụng khuyến mãi",
  pending: "Chờ duyệt",
  pendingreview: "Chờ duyệt",
  pendingapproval: "Chờ duyệt",
  pendingconversion: "Chờ chuyển đổi",
  approved: "Đã duyệt",
  confirmed: "Đã xác nhận",
  accepted: "Đã duyệt",
  rejected: "Từ chối",
  warehouseissued: "Đã xuất kho",
  delivering: "Đang giao hàng",
  partiallydelivered: "Đã giao một phần",
  completed: "Hoàn thành",
  done: "Hoàn thành",
  sale: "Đã xác nhận",
  posted: "Đã ghi sổ",
  queued: "Đang xếp hàng",
  sent: "Đã gửi",
  partial: "Một phần",
  full: "Đầy đủ",
  inprogress: "Đang thực hiện",
  planned: "Dự kiến",
  installed: "Đã lắp đặt",
  removed: "Đã gỡ bỏ",
  visited: "Đã viếng thăm",
  converted: "Đã chuyển đổi",
  lost: "Thất bại",
  new: "Mới",
  none: "Chưa có",
  cancelled: "Đã hủy",
  cancel: "Đã hủy",
  failed: "Thất bại",
  succeeded: "Thành công",
  success: "Thành công",
  processing: "Đang xử lý",
  green: "An toàn",
  yellow: "Cảnh báo",
  red: "Nguy cơ hết hạn",
  black: "Sắp/đã hết hạn",
  true: "Đang bật",
  false: "Đã tắt"
};

export function statusBadge(value, labelOverride = null) {
  const status = String(value ?? t("Không rõ"));
  const normalized = status.toLowerCase();
  let type = "badge-info";
  if (["approved", "confirmed", "active", "completed", "done", "sale", "accepted", "posted", "installed", "full", "converted", "green", "succeeded", "success", "true"].includes(normalized)) type = "badge-success";
  else if (["pending", "pendingreview", "pendingapproval", "pendingconversion", "draft", "applyingpromo", "promoapplied", "returned", "warehouseissued", "delivering", "partiallydelivered", "queued", "sent", "partial", "inprogress", "planned", "visited", "processing", "yellow"].includes(normalized)) type = "badge-warning";
  else if (["rejected", "cancelled", "cancel", "failed", "lost", "inactive", "removed", "red", "false"].includes(normalized)) type = "badge-danger";
  else if (normalized === "black") type = "badge-dark";
  const label = labelOverride !== null && labelOverride !== undefined
    ? String(labelOverride)
    : t(STATUS_LABELS_VI[normalized] || status);
  return `<span class="badge ${type}">${escapeHtml(label)}</span>`;
}

export function extractErrorMessage(data, statusCode) {
  if (data?.errors && typeof data.errors === "object" && !Array.isArray(data.errors)) {
    const parts = Object.entries(data.errors)
      .flatMap(([field, msgs]) => (Array.isArray(msgs) ? msgs : [msgs]).filter(Boolean).map((m) => `${field}: ${m}`));
    if (parts.length) return parts.join(" · ");
  }
  const rawMsg = data?.error || data?.detail || data?.message || data?.title || "";
  const looksLikeRawTrace = typeof rawMsg === "string" && (
    /\bSystem\.[A-Za-z0-9_.]+Exception\b/.test(rawMsg) ||
    /\bat\s+[A-Za-z0-9_.]+\s*\(/.test(rawMsg) ||
    /\bHEADERS\b[\s\S]*\bAuthorization\b/i.test(rawMsg) ||
    /^\s*</.test(rawMsg) ||
    rawMsg.length > 500
  );
  if (looksLikeRawTrace) {
    return statusCode >= 500
      ? t(`Lỗi máy chủ (${statusCode}). Vui lòng thử lại hoặc báo quản trị viên.`)
      : t(`Yêu cầu không hợp lệ hoặc bị từ chối (${statusCode}).`);
  }
  if (rawMsg && !/^One or more validation errors occurred\.?$/i.test(rawMsg)) {
    return rawMsg;
  }
  if (statusCode === 401) return t("Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.");
  if (statusCode === 403) return t("Bạn không có quyền thực hiện thao tác này hoặc vượt phạm vi công ty/kênh/địa bàn.");
  if (statusCode === 404) return t("Không tìm thấy dữ liệu yêu cầu hoặc bản ghi đã bị xóa.");
  if (statusCode === 409) return t("Dữ liệu bị trùng lặp hoặc xung đột trạng thái nghiệp vụ.");
  if (statusCode === 400) return t("Dữ liệu nhập chưa hợp lệ. Vui lòng kiểm tra lại các trường bắt buộc.");
  if (statusCode === 501) return t("Tính năng cần nhà cung cấp tích hợp ngoài chưa được cấu hình.");
  if (statusCode >= 500) return t(`Lỗi máy chủ (${statusCode}). Vui lòng thử lại hoặc báo quản trị viên.`);
  return t(`Yêu cầu không thành công (mã ${statusCode}).`);
}

/** Tạo lỗi đại diện cho request đã bị hủy; không mang thông báo để không hiển thị toast. */
function createAbortError() {
  const error = new Error("");
  error.name = "AbortError";
  error.aborted = true;
  return error;
}

/** Kiểm tra lỗi có phải do request bị hủy (người dùng chuyển trang hoặc đổi công ty) hay không. */
/** Lỗi mất kết nối tới máy chủ (fetch không nhận được phản hồi); màn hình hiển thị trạng thái "mất kết nối". */
function createNetworkError() {
  const error = new Error(t("Không thể kết nối máy chủ. Kiểm tra kết nối mạng hoặc API_BASE_URL."));
  error.isNetworkError = true;
  return error;
}

export function isNetworkError(error) {
  return Boolean(error?.isNetworkError);
}

export function isAbortError(error) {
  return Boolean(error && (error.aborted === true || error.name === "AbortError"));
}

/**
 * Chọn tín hiệu hủy cho request.
 * - Truyền `signal` tường minh: dùng tín hiệu đó (`null` nghĩa là không hủy).
 * - Request tải dữ liệu (GET) mặc định gắn tín hiệu của phiên render trang hiện tại, trừ khi `pageScoped: false`.
 * - Thao tác có side effect (POST/PUT/PATCH/DELETE) không tự gắn tín hiệu để tránh ghi dở dang khi chuyển trang.
 */
function resolveRequestSignal(options) {
  if (Object.prototype.hasOwnProperty.call(options, "signal")) return options.signal || undefined;
  const method = String(options.method || "GET").toUpperCase();
  if (method !== "GET" || options.pageScoped === false) return undefined;
  return state.pageAbortController?.signal || undefined;
}

export async function api(path, options = {}) {
  const hadToken = Boolean(state.token);
  const signal = resolveRequestSignal(options);
  if (signal?.aborted) throw createAbortError();
  const headers = { Accept: "application/json", "X-Client-App": "web", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (state.groupId && !headers["X-Company-Id"] && !headers["X-Company-Group-Id"]) {
    headers["X-Company-Group-Id"] = state.groupId;
  } else if (state.companyId && !headers["X-Company-Id"] && !headers["X-Company-Group-Id"]) {
    headers["X-Company-Id"] = state.companyId;
  }
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";

  const { pageScoped: _pageScoped, signal: _explicitSignal, ...fetchOptions } = options;
  let response;
  try {
    response = await fetch(path, {
      ...fetchOptions,
      headers,
      signal,
      body: options.body instanceof FormData ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    throw createNetworkError();
  }

  let text = "";
  try {
    text = response.status === 204 ? "" : await response.text();
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw createAbortError();
    throw createNetworkError();
  }
  if (signal?.aborted) throw createAbortError();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = { message: text }; }
  }

  if (response.status === 401) {
    if (hadToken) {
      state.token = null;
      state.user = null;
      localStorage.removeItem("yourdms_access_token");
      document.dispatchEvent(new CustomEvent("yourdms:unauthorized"));
    }
    const error = new Error(hadToken ? t("Phiên đăng nhập đã hết hạn.") : t("Tên đăng nhập hoặc mật khẩu không chính xác."));
    error.status = 401;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(extractErrorMessage(data, response.status));
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export function toast(message, type = "") {
  // Request bị hủy do chuyển trang hoặc đổi công ty không mang thông báo: không hiển thị toast rỗng.
  if (message === undefined || message === null || String(message).trim() === "") return;
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  const text = t(message);
  const prefix = type === "success" ? "✓ " : type === "error" ? "✕ Lỗi: " : "";
  item.textContent = prefix && !text.startsWith(prefix.trim()) ? `${prefix}${text}` : text;
  $("#toast-region")?.append(item);
  window.setTimeout(() => item.remove(), type === "error" ? 6000 : 4500);
}

export function showModal(title, note, body, wide = false) {
  const modalRoot = $("#modal-root");
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop"><section class="modal ${wide ? "modal-wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div class="modal-header-title"><h2 id="modal-title">${escapeHtml(t(title))}</h2>${note ? `<p>${escapeHtml(t(note))}</p>` : ""}</div><div class="modal-header-right"><div class="modal-header-actions"></div><button class="icon-button" data-action="close-modal" aria-label="${escapeHtml(t("Đóng"))}">×</button></div></header><div class="modal-body">${body}</div></section></div>`;
  if (typeof modalRoot.querySelector === "function") {
    const actions = modalRoot.querySelector(".modal-body .modal-actions");
    const headerSlot = modalRoot.querySelector(".modal-header-actions");
    if (actions && headerSlot) {
      const ownerForm = actions.closest("form");
      if (ownerForm) {
        if (!ownerForm.id) ownerForm.id = "modal-active-form";
        actions.querySelectorAll('button[type="submit"], button:not([type])').forEach((btn) => {
          btn.setAttribute("form", ownerForm.id);
        });
      }
      headerSlot.appendChild(actions);
    }
  }
  // Phase 3a: gỡ nút không đủ quyền và chuyển form sang chỉ xem ở chế độ tập đoàn.
  applyPermissionGuard(modalRoot);
  enhanceFieldTooltips(modalRoot);
  initFieldTooltipObserver();
}

export function closeModal() {
  $("#modal-root").innerHTML = "";
}

export function isAdminUser() {
  const role = String(state.user?.role || "").toLowerCase();
  // Company admin không tự động là toàn quyền; quyền thực thi vẫn lấy từ ma trận API.
  return role === "admin" || role === "platformadmin" || Boolean(state.user?.isPlatformAdmin);
}

/** Hành động ghi dữ liệu: luôn bị chặn ở chế độ xem toàn tập đoàn (BE trả 409). */
export const GROUP_BLOCKED_ACTIONS = Object.freeze(["create", "update", "delete", "restore", "approve"]);

/** Ở chế độ tập đoàn, hành động ghi không được phép với mọi người dùng, kể cả Admin. */
export function isWriteBlockedInGroup(action) {
  return isGroupContext() && GROUP_BLOCKED_ACTIONS.includes(String(action || "").toLowerCase());
}

/** Tên công ty con theo companyId, dùng cho cột "Công ty" trên danh sách gộp ở chế độ tập đoàn. */
export function getCompanyNameById(companyId) {
  if (!companyId) return "";
  const company = (state.companies || []).find((c) => String(c.id) === String(companyId));
  return company?.name || "";
}

/** Kiểm tra người dùng hiện tại có quyền thực hiện hành động (see, view, create, update, delete, restore, approve, export) trên phân hệ. */
export function hasPermission(resource, action = "view") {
  if (isWriteBlockedInGroup(action)) return false;
  if (isAdminUser()) return true;
  if (!resource) return true;

  const perms = state.user?.permissions || state.permissions;
  const propMap = {
    see: "canSee",
    view: "canView",
    create: "canCreate",
    update: "canUpdate",
    delete: "canDelete",
    restore: "canRestore",
    approve: "canApprove",
    export: "canExport"
  };
  const act = String(action || "view").toLowerCase();
  const prop = propMap[act];
  if (!prop) return false;

  if (perms && typeof perms === "object") {
    const key = String(resource || "").trim().toLowerCase();
    const row = perms[key]
      || (key === "visits" ? perms["field_visits"] : null)
      || (key === "field_visits" ? perms["visits"] : null)
      || perms["*"];
    if (row) {
      if (act === "see") return Boolean(row.canSee ?? row.canView);
      return Boolean(row[prop]);
    }
    if (key === "orders" && (act === "see" || act === "view")) {
      return Object.entries(perms).some(([k, v]) =>
        k.startsWith("orders.sellout.") && Boolean(act === "see" ? (v?.canSee ?? v?.canView) : v?.[prop]));
    }
    return false;
  }
  // Fail-closed (Phase 3a): chưa có ma trận quyền thì chặn mọi hành động ghi; quyền xem giữ hành vi cũ.
  return !GROUP_BLOCKED_ACTIONS.includes(act);
}

export function hasSellOutStepPermission(step, action = "approve") {
  const stepPrefix = ["orders", "sellout", step].join(".");
  return hasPermission(stepPrefix, action);
}

export function isMtEmployee() {
  return !isAdminUser() && String(state.user?.businessChannel || "").toUpperCase() === "MT";
}

export function makeIdempotencyKey(prefix = "web") {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getCurrentWeekRange() {
  const now = new Date();
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { from: formatDateInput(monday), to: formatDateInput(sunday) };
}

export function diffDays(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.floor((end - start) / 86400000);
}

export function isValidDateRange(from, to, maxDays = 366) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "")) return false;
  const start = new Date(`${from}T00:00:00+07:00`);
  const end = new Date(`${to}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return false;
  return diffDays(from, to) + 1 <= maxDays;
}

export function formatDateDisplay(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function beginPageRequest() {
  state.pageAbortController?.abort?.();
  state.pageAbortController = typeof AbortController === "function" ? new AbortController() : null;
  state.pageRenderVersion += 1;
  return { version: state.pageRenderVersion, signal: state.pageAbortController?.signal };
}

export function isCurrentPageRequest(version) {
  return Number(version) === Number(state.pageRenderVersion);
}

/**
 * Mở phiên render mới và thay toàn bộ vùng nội dung bằng một khung trang mới.
 * Màn hình cũ còn đang chờ API chỉ ghi được vào khung đã tách khỏi DOM, nên không ghi đè màn hình hiện tại.
 */
export function mountPageView(host) {
  const request = beginPageRequest();
  if (!host) return { view: null, ...request };
  const view = document.createElement("div");
  view.className = "page-view";
  view.dataset.renderVersion = String(request.version);
  if (typeof host.replaceChildren === "function") {
    host.replaceChildren(view);
  } else {
    host.innerHTML = "";
    host.appendChild?.(view);
  }
  return { view, ...request };
}

/**
 * Kiểm tra khung trang (hoặc phần tử bên trong khung trang) còn là màn hình đang hiển thị.
 * Dùng sau mỗi `await` trong đường tải dữ liệu: màn hình cũ không được ghi DOM, gắn sự kiện
 * hay cập nhật state dùng chung khi người dùng đã mở màn hình khác hoặc mở lại cùng màn hình.
 */
export function isViewActive(content) {
  if (!content) return false;
  if (content.isConnected === false) return false;
  const pageView = content.dataset?.renderVersion !== undefined ? content : content.closest?.(".page-view");
  const version = pageView?.dataset?.renderVersion;
  if (version === undefined || version === null || version === "") return true;
  return isCurrentPageRequest(version);
}

/**
 * Mở một lượt tải dữ liệu cho màn hình. Mỗi `key` (thường là tên loader) chỉ có một lượt tải hợp lệ:
 * lượt mới hủy lượt trước ở tầng mạng (ví dụ bấm phân trang hoặc tìm kiếm liên tiếp),
 * và mọi lượt đều bị hủy khi người dùng chuyển trang.
 * Dùng: `const loadTicket = beginViewLoad(content, "load"); await api(url, { signal: loadTicket.signal });
 * if (!loadTicket.isCurrent()) return;`
 */
export function beginViewLoad(content, key = "default") {
  const tickets = content ? (content.viewLoadTickets ||= new Map()) : new Map();
  tickets.get(key)?.controller?.abort?.();
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const pageSignal = state.pageAbortController?.signal;
  if (controller && pageSignal) {
    if (pageSignal.aborted) controller.abort();
    else pageSignal.addEventListener?.("abort", () => controller.abort(), { once: true });
  }
  const ticket = {
    controller,
    signal: controller?.signal || pageSignal || null,
    isCurrent: () => tickets.get(key) === ticket && !controller?.signal?.aborted && isViewActive(content)
  };
  tickets.set(key, ticket);
  return ticket;
}

export function beginWorkspaceContextLoad() {
  state.contextAbortController?.abort?.();
  state.contextAbortController = typeof AbortController === "function" ? new AbortController() : null;
  state.contextVersion += 1;
  state.contextStatus = "loading";
  state.contextError = "";
  state.companySettings = null;
  state.enabledModules = null;
  state.moduleCatalog = [];
  state.modulePresets = [];
  state.navigationTree = null;
  state.currencies = [];
  return state.contextVersion;
}

export function isCurrentWorkspaceContext(version) {
  return Number(version) === Number(state.contextVersion);
}

/**
 * Tải lại workspace context sau một thao tác quản trị (lưu cấu hình, phân hệ, tiền tệ, công ty...).
 * Không tải được thì phát sự kiện để app shell hiển thị trạng thái lỗi thay vì tiếp tục render nghiệp vụ.
 * Trả về true khi context sẵn sàng; nơi gọi dừng render khi nhận false.
 */
export async function reloadWorkspaceContext() {
  const loaded = await loadCompaniesAndSettings();
  if (!loaded) document.dispatchEvent(new CustomEvent("yourdms:workspace-reloaded", { detail: { loaded } }));
  return loaded;
}

export async function loadCompaniesAndSettings() {
  const version = beginWorkspaceContextLoad();
  // Request của lần tải context cũ bị hủy ở tầng mạng khi người dùng đổi công ty tiếp.
  const contextRequest = { signal: state.contextAbortController?.signal || null };
  try {
    const [meInfo, companies, groups, settings, currencies, companyModules, navigationTree] = await Promise.all([
      api("/api/auth/me", contextRequest).catch(() => null),
      api("/api/platform/companies", contextRequest).catch(() => []),
      api("/api/platform/company-groups", contextRequest).catch(() => []),
      api("/api/dms/company-settings", contextRequest).catch(() => null),
      api("/api/dms/currencies", contextRequest).catch(() => []),
      api("/api/dms/company-modules", contextRequest).catch(() => null),
      api("/api/dms/navigation", contextRequest).catch(() => null)
    ]);
    if (!isCurrentWorkspaceContext(version)) return false;
    if (meInfo && typeof meInfo === "object") {
      state.user = { ...(state.user || {}), ...meInfo };
      state.permissions = meInfo.permissions || {};
    }
    state.companies = normalizeArray(companies);
    state.companyGroups = normalizeArray(groups);
    state.companySettings = settings;
    state.currencies = normalizeArray(currencies);
    state.navigationTree = navigationTree;
    if (companyModules && Array.isArray(companyModules.enabledModules)) {
      state.enabledModules = companyModules.enabledModules;
      if (Array.isArray(companyModules.modules)) state.moduleCatalog = companyModules.modules;
      if (Array.isArray(companyModules.presets)) state.modulePresets = companyModules.presets;
    }
    if (!Array.isArray(state.enabledModules)) {
      state.contextStatus = "unavailable";
      state.contextError = "Không thể tải cấu hình phân hệ của công ty hiện tại.";
      return false;
    }
    // Kiểm tra tính hợp lệ của groupId đang lưu (tránh lỗi 403 nếu đổi user)
    if (state.groupId && !state.companyGroups.some((g) => String(g.id) === String(state.groupId))) {
      state.groupId = "";
      localStorage.removeItem("yourdms_group_id");
    }
    if (!state.groupId && !state.companyId && state.user?.companyId) {
      state.companyId = state.user.companyId;
      localStorage.setItem("yourdms_company_id", state.companyId);
    }

    if (settings) {
      applyCompanyThemeFromSettings(settings, state.companyId);
    } else {
      applyCachedCompanyTheme(state.companyId);
    }

    const groupMode = isGroupContext();
    const activeEntity = getActiveCompany();
    const badge = $("#sidebar-company-badge");
    const badgeName = $("#sidebar-company-name");
    const badgeSub = $("#sidebar-company-sub");
    const topbarBox = $("#topbar-company-box");
    const topbarLabel = $("#topbar-company-label");
    const topbarCode = $("#topbar-company-code");
    const topbarScopeBadge = $("#topbar-scope-badge");

    if (activeEntity) {
      applyCompanyLogoDisplays(activeEntity, groupMode);
      if (badge && badgeName) {
        badge.hidden = false;
        badgeName.textContent = activeEntity.name;
        if (badgeSub) {
          badgeSub.textContent = groupMode
            ? `Tập đoàn · ${state.companies.filter((c) => String(c.companyGroupId) === String(activeEntity.id)).length} công ty con`
            : `${activeEntity.code}${activeEntity.companyGroupId ? " · Công ty thành viên" : " · Độc lập"}`;
        }
      }
      if (topbarBox && topbarLabel) {
        topbarBox.hidden = false;
        topbarLabel.textContent = activeEntity.name;
        if (topbarCode) topbarCode.textContent = activeEntity.code || "";
        if (topbarScopeBadge) {
          topbarScopeBadge.textContent = groupMode
            ? "Tập đoàn"
            : activeEntity.companyGroupId ? "Thành viên" : "Độc lập";
          topbarScopeBadge.className = `topbar-scope-badge ${groupMode ? "is-group" : activeEntity.companyGroupId ? "is-member" : "is-solo"}`;
        }
      }
    } else {
      if (badge) badge.hidden = true;
      if (topbarBox) topbarBox.hidden = true;
    }

    const notice = $("#app-notice");
    if (notice) {
      if (groupMode && activeEntity) {
        notice.hidden = false;
        notice.innerHTML = `<strong>Chế độ xem toàn tập đoàn (${escapeHtml(activeEntity.name)}):</strong> Đang tổng hợp dữ liệu của các công ty con trực thuộc. Để tạo hoặc chỉnh sửa dữ liệu, hãy chọn một công ty con ở góc trên.`;
      } else {
        notice.hidden = true;
        notice.textContent = "";
      }
    }

    const wrap = $("#company-switcher-wrap");
    const select = $("#company-switcher");
    const canSeeGroupOption = state.companyGroups.length > 0 && (state.user?.userCompanyGroupId || state.user?.isPlatformAdmin);
    if (wrap && select && (state.companies.length > 1 || canSeeGroupOption || state.user?.isPlatformAdmin)) {
      wrap.hidden = false;
      const groupOptions = canSeeGroupOption
        ? state.companyGroups.map((g) => `<option value="group:${escapeHtml(g.id)}" ${groupMode && String(g.id) === String(state.groupId) ? "selected" : ""}>🏢 Toàn tập đoàn: ${escapeHtml(g.name)}</option>`).join("")
        : "";
      const companyOptions = state.companies.map((c) =>
        `<option value="${escapeHtml(c.id)}" ${!groupMode && String(c.id) === String(state.companyId) ? "selected" : ""}>${escapeHtml(c.name)} (${escapeHtml(c.code)})</option>`
      ).join("");
      select.innerHTML = groupOptions + companyOptions;
    } else if (wrap) {
      wrap.hidden = true;
    }
    state.contextStatus = "ready";
    state.contextError = "";
    return true;
  } catch (error) {
    if (!isCurrentWorkspaceContext(version)) return false;
    state.contextStatus = "unavailable";
    state.contextError = error?.message || "Không thể tải workspace hiện tại.";
    applyCachedCompanyTheme(state.companyId);
    return false;
  }
}

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let userDirPromise = null;

export async function ensureUserDirectory() {
  if (!state.token) return state.userDirectory;
  const scopeKey = state.groupId || state.companyId || "default";
  if (state.userDirectoryLoadedFor === scopeKey && Object.keys(state.userDirectory).length > 0) {
    return state.userDirectory;
  }
  if (userDirPromise) return userDirPromise;
  userDirPromise = (async () => {
    try {
      const empsRes = await api("/api/dms/employees", { pageScoped: false }).catch(() => []);
      const map = { ...(state.userDirectory || {}) };
      normalizeArray(empsRes).forEach((e) => {
        if (e?.id && e?.fullName) map[String(e.id).toLowerCase()] = e.fullName;
      });
      if (state.user?.id && (state.user?.fullName || state.user?.userName)) {
        map[String(state.user.id).toLowerCase()] = state.user.fullName || state.user.userName;
      }
      if (state.user?.employeeId && (state.user?.fullName || state.user?.userName)) {
        map[String(state.user.employeeId).toLowerCase()] = state.user.fullName || state.user.userName;
      }
      state.userDirectory = map;
      state.userDirectoryLoadedFor = scopeKey;

      if (typeof document !== "undefined" && typeof document.querySelectorAll === "function") {
        document.querySelectorAll("[data-actor-id]").forEach((el) => {
          const id = String(el.dataset.actorId || "").toLowerCase();
          if (id && map[id]) el.textContent = map[id];
        });
      }
    } finally {
      userDirPromise = null;
    }
    return state.userDirectory;
  })();
  return userDirPromise;
}

export function resolveActorDisplayName(rawValue, row = null, kind = "created") {
  const nameField = kind === "updated" ? "updatedByName" : "createdByName";
  const empIdField = kind === "updated" ? "updatedByEmployeeId" : "createdByEmployeeId";
  const directName = row ? getValue(row, nameField) : null;
  if (directName) return String(directName);

  const empId = row ? getValue(row, empIdField) : null;
  const candidate = rawValue || empId;
  if (!candidate) return "";

  const str = String(candidate).trim();
  if (!str) return "";
  if (!GUID_RE.test(str)) return str;

  const mapped = state.userDirectory?.[str.toLowerCase()];
  if (mapped) return mapped;

  ensureUserDirectory();
  return mapped || str;
}

// ===== Phase 2: schema master data đa ngành =====
const masterDataSchemaCache = new Map();
let industryProfilesCache = null;

/**
 * Tải schema (trường chuẩn hiện/ẩn, trường tùy chỉnh, capability) của entity cho công ty hiện tại.
 * Cache theo phiên workspace context: đổi công ty/tập đoàn thì tự tải lại.
 * Không tải được thì ném lỗi; nơi gọi không được render form (fail-closed).
 */
export async function loadMasterDataSchema(entity, options = {}) {
  const normalized = String(entity || "").trim().toLowerCase();
  if (!["product", "outlet", "warehouse"].includes(normalized)) throw new Error(t("Entity master data không được hỗ trợ."));
  if (state.contextStatus !== "ready") throw new Error(t("Ngữ cảnh làm việc chưa sẵn sàng. Vui lòng thử lại."));
  const cacheKey = `${state.contextVersion}:${normalized}`;
  if (masterDataSchemaCache.has(cacheKey)) return masterDataSchemaCache.get(cacheKey);
  const version = state.contextVersion;
  const requestOptions = Object.prototype.hasOwnProperty.call(options, "signal")
    ? { signal: options.signal }
    : { pageScoped: false };
  const schema = await api(`/api/dms/master-data/schema?entity=${encodeURIComponent(normalized)}`, requestOptions);
  if (!schema || !Array.isArray(schema.standardFields)) throw new Error(t("Không tải được cấu hình trường dữ liệu."));
  if (!isCurrentWorkspaceContext(version)) throw new Error(t("Ngữ cảnh làm việc đã thay đổi. Vui lòng thử lại."));
  masterDataSchemaCache.set(cacheKey, schema);
  return schema;
}

/** Xóa cache schema sau khi quản trị trường tùy chỉnh, ngành nghề hoặc hiện/ẩn trường. */
export function invalidateMasterDataSchema() {
  masterDataSchemaCache.clear();
}

/** Xóa cache danh mục ngành sau khi quản trị nền tảng thêm, sửa hoặc xóa ngành. */
export function invalidateIndustryProfiles() {
  industryProfilesCache = null;
}

/** Danh sách ngành đang dùng do BE quản lý (thay danh sách ngành hard-code ở FE). */
export async function loadIndustryProfiles(options = {}) {
  if (industryProfilesCache) return industryProfilesCache;
  const requestOptions = Object.prototype.hasOwnProperty.call(options, "signal")
    ? { signal: options.signal }
    : { pageScoped: false };
  const profiles = normalizeArray(await api("/api/dms/industry-profiles", requestOptions));
  if (!profiles.length) throw new Error(t("Không tải được danh sách ngành nghề."));
  industryProfilesCache = profiles;
  return profiles;
}
