export const state = {
  user: null,
  token: localStorage.getItem("yourdms_access_token"),
  companyId: localStorage.getItem("yourdms_company_id") || "",
  companies: [],
  companySettings: null,
  page: "overview",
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

export function formatValue(value, key = "") {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "object") return JSON.stringify(value);
  if (/^(occurredAt|createdAt|updatedAt|installedAt|checkInAt|checkOutAt|orderedAt|acceptedAt|reviewedAt|deliveredAt|postedAt|approvedAt|activatedAt|nextActivityAt|lastVisitedAt|changedAt|reportedAt|stockedAt|timestamp)$/i.test(key) && !Number.isNaN(Date.parse(value))) {
    const tz = state.companySettings?.timeZoneId || "Asia/Ho_Chi_Minh";
    try {
      return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(new Date(value));
    } catch {
      return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
    }
  }
  if (/^(effectiveFrom|effectiveTo|startDate|endDate|plannedFor|date|birthDate|representativeBirthDate|productionDate|expirationDate)$/i.test(key) && /^\d{4}-\d{2}-\d{2}/.test(String(value))) {
    const [y, m, d] = String(value).slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }
  if (/(total|revenue|amount|target|sales|price|subtotal|discount|tax|value)$/i.test(key) && !/percent/i.test(key) && typeof value === "number") {
    return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 2 }).format(value);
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
  const status = String(value ?? "Không rõ");
  const normalized = status.toLowerCase();
  let type = "badge-info";
  if (["approved", "confirmed", "active", "completed", "done", "sale", "accepted", "posted", "installed", "full", "converted", "green", "true"].includes(normalized)) type = "badge-success";
  else if (["pending", "pendingreview", "pendingapproval", "pendingconversion", "draft", "queued", "sent", "partial", "inprogress", "planned", "visited", "yellow"].includes(normalized)) type = "badge-warning";
  else if (["rejected", "cancelled", "cancel", "failed", "lost", "inactive", "removed", "red", "false"].includes(normalized)) type = "badge-danger";
  else if (normalized === "black") type = "badge-dark";
  const label = normalized === "true" ? "Đang bật" : normalized === "false" ? "Đã tắt" : status;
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
  if (statusCode === 403) return "Bạn không có quyền thực hiện thao tác này hoặc vượt phạm vi Công ty/Kênh/Địa bàn.";
  if (statusCode === 404) return "Không tìm thấy dữ liệu yêu cầu.";
  if (statusCode === 409) return "Xung đột trạng thái nghiệp vụ hoặc dữ liệu trùng lặp.";
  if (statusCode === 400) return "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.";
  if (statusCode === 501) return "Tính năng cần Provider Adapter ngoài chưa được cấu hình.";
  return `API trả về lỗi ${statusCode}.`;
}

export async function api(path, options = {}) {
  const hadToken = Boolean(state.token);
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (state.companyId && !headers["X-Company-Id"]) headers["X-Company-Id"] = state.companyId;
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
      body: options.body instanceof FormData ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
  } catch {
    throw new Error("Không thể kết nối máy chủ. Kiểm tra kết nối mạng hoặc API_BASE_URL.");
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
    const error = new Error(hadToken ? "Phiên đăng nhập đã hết hạn." : "Tên đăng nhập hoặc mật khẩu không chính xác.");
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
  item.textContent = message;
  $("#toast-region").append(item);
  window.setTimeout(() => item.remove(), 4500);
}

export function showModal(title, note, body, wide = false) {
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="backdrop"><section class="modal ${wide ? "modal-wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><h2 id="modal-title">${escapeHtml(title)}</h2>${note ? `<p>${escapeHtml(note)}</p>` : ""}</div><button class="icon-button" data-action="close-modal" aria-label="Đóng">×</button></header><div class="modal-body">${body}</div></section></div>`;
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
    const [companies, settings] = await Promise.all([
      api("/api/platform/companies").catch(() => []),
      api("/api/dms/company-settings").catch(() => null)
    ]);
    state.companies = normalizeArray(companies);
    state.companySettings = settings;
    if (!state.companyId && state.user?.companyId) {
      state.companyId = state.user.companyId;
      localStorage.setItem("yourdms_company_id", state.companyId);
    }
    const wrap = $("#company-switcher-wrap");
    const select = $("#company-switcher");
    if (wrap && select && (state.companies.length > 1 || state.user?.isPlatformAdmin)) {
      wrap.hidden = false;
      select.innerHTML = state.companies.map((c) =>
        `<option value="${escapeHtml(c.id)}" ${String(c.id) === String(state.companyId) ? "selected" : ""}>${escapeHtml(c.name)} (${escapeHtml(c.code)})</option>`
      ).join("");
    } else if (wrap) {
      wrap.hidden = true;
    }
  } catch {
    // ignore background context refresh errors
  }
}
