import { applyCachedCompanyTheme, applyCompanyLogoDisplays, applyCompanyThemeFromSettings } from "./theme.js";
import { getLocale, t } from "./i18n.js";

export const state = {
  user: null,
  token: localStorage.getItem("yourdms_access_token"),
  companyId: localStorage.getItem("yourdms_company_id") || "",
  groupId: localStorage.getItem("yourdms_group_id") || "",
  companies: [],
  companyGroups: [],
  companySettings: null,
  currencies: [],
  page: "overview",
  openNavGroup: "",
  navSearch: "",
  pageData: [],
  pageNumber: 1,
  pageSize: 50,
  search: "",
  status: "",
  tab: "",
  territoryTab: "Vùng",
  filters: {},
  loading: false,
  dashboardRange: "week",
  dashboardFrom: "",
  dashboardTo: "",
  selectedDistributorId: "",
  selectedWarehouseId: "",
  selectedOrderType: "SellOut"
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
  if (/^(occurredAt|createdAt|updatedAt|installedAt|checkInAt|checkOutAt|orderedAt|acceptedAt|reviewedAt|deliveredAt|postedAt|approvedAt|activatedAt|nextActivityAt|lastVisitedAt|changedAt|reportedAt|stockedAt|timestamp)$/i.test(key) && !Number.isNaN(Date.parse(value))) {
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
  return String(value);
}

export function normalizeArray(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.items)) return data.items;
  if (data && Array.isArray(data.data)) return data.data;
  return [];
}

export function statusBadge(value) {
  const status = String(value ?? t("Không rõ"));
  const normalized = status.toLowerCase();
  let type = "badge-info";
  if (["approved", "confirmed", "active", "completed", "done", "sale", "accepted", "posted", "installed", "full", "converted", "green", "true"].includes(normalized)) type = "badge-success";
  else if (["pending", "pendingreview", "pendingapproval", "pendingconversion", "draft", "queued", "sent", "partial", "inprogress", "planned", "visited", "yellow"].includes(normalized)) type = "badge-warning";
  else if (["rejected", "cancelled", "cancel", "failed", "lost", "inactive", "removed", "red", "false"].includes(normalized)) type = "badge-danger";
  else if (normalized === "black") type = "badge-dark";
  const label = normalized === "true" ? t("Đang bật") : normalized === "false" ? t("Đã tắt") : status;
  return `<span class="badge ${type}">${escapeHtml(label)}</span>`;
}

export function extractErrorMessage(data, statusCode) {
  if (data?.errors && typeof data.errors === "object") {
    const parts = Object.values(data.errors).flat().filter(Boolean);
    if (parts.length) return parts.join(" ");
  }
  if (data?.error) return data.error;
  if (data?.detail) return data.detail;
  if (data?.message) return data.message;
  if (data?.title) return data.title;
  if (statusCode === 403) return t("Bạn không có quyền thực hiện thao tác này hoặc vượt phạm vi công ty/kênh/địa bàn.");
  if (statusCode === 404) return t("Không tìm thấy dữ liệu yêu cầu.");
  if (statusCode === 409) return t("Xung đột trạng thái nghiệp vụ hoặc dữ liệu trùng lặp.");
  if (statusCode === 400) return t("Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.");
  if (statusCode === 501) return t("Tính năng cần provider adapter ngoài chưa được cấu hình.");
  return t(`API trả về lỗi ${statusCode}.`);
}

export async function api(path, options = {}) {
  const hadToken = Boolean(state.token);
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (state.groupId && !headers["X-Company-Id"] && !headers["X-Company-Group-Id"]) {
    headers["X-Company-Group-Id"] = state.groupId;
  } else if (state.companyId && !headers["X-Company-Id"] && !headers["X-Company-Group-Id"]) {
    headers["X-Company-Id"] = state.companyId;
  }
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
      body: options.body instanceof FormData ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
  } catch {
    throw new Error(t("Không thể kết nối máy chủ. Kiểm tra kết nối mạng hoặc API_BASE_URL."));
  }

  const text = response.status === 204 ? "" : await response.text();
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
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = t(message);
  $("#toast-region").append(item);
  window.setTimeout(() => item.remove(), 4500);
}

export function showModal(title, note, body, wide = false) {
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="backdrop"><section class="modal ${wide ? "modal-wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><h2 id="modal-title">${escapeHtml(t(title))}</h2>${note ? `<p>${escapeHtml(t(note))}</p>` : ""}</div><button class="icon-button" data-action="close-modal" aria-label="${escapeHtml(t("Đóng"))}">×</button></header><div class="modal-body">${body}</div></section></div>`;
}

export function closeModal() {
  $("#modal-root").innerHTML = "";
}

export function isAdminUser() {
  const role = String(state.user?.role || "").toLowerCase();
  return role === "admin" || role === "platformadmin" || Boolean(state.user?.isPlatformAdmin);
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

export async function loadCompaniesAndSettings() {
  try {
    const [companies, groups, settings, currencies] = await Promise.all([
      api("/api/platform/companies").catch(() => []),
      api("/api/platform/company-groups").catch(() => []),
      api("/api/dms/company-settings").catch(() => null),
      api("/api/dms/currencies").catch(() => [])
    ]);
    state.companies = normalizeArray(companies);
    state.companyGroups = normalizeArray(groups);
    state.companySettings = settings;
    state.currencies = normalizeArray(currencies);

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
  } catch {
    applyCachedCompanyTheme(state.companyId);
  }
}
