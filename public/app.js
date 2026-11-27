import {
  $, api, closeModal, escapeHtml, isAdminUser, loadCompaniesAndSettings, normalizeArray, state, toast
} from "./js/core.js";
import { navigationGroups } from "./js/pages-config.js";
import { renderDashboard, renderSalesReport } from "./js/views-dashboard-reports.js";
import { renderDistributionPage } from "./js/views-distribution.js";
import { renderCommercePage } from "./js/views-commerce.js";
import { renderCrmOrAdminPage } from "./js/views-crm-admin.js";

function showLogin(message = "") {
  $("#login-screen").hidden = false;
  $("#app-shell").hidden = true;
  $("#login-error").textContent = message;
}

function renderNavigation() {
  const admin = isAdminUser();
  $("#navigation").innerHTML = navigationGroups
    .filter((group) => !group.adminOnly || admin)
    .map((group) => `
      ${group.label ? `<div class="nav-group-label">${escapeHtml(group.label)}</div>` : ""}
      ${group.items.map((item) =>
        `<button class="nav-item ${state.page === item.id ? "active" : ""}" data-page="${item.id}" type="button"><span class="nav-icon" aria-hidden="true">${item.icon}</span><span>${escapeHtml(item.label)}</span></button>`
      ).join("")}
    `).join("");
}

function closeMobileMenu() {
  $("#sidebar").classList.remove("open");
  $("#sidebar-scrim").classList.remove("visible");
}

function setPage(id) {
  if (["users", "audit", "company-settings", "roles", "companies"].includes(id) && !isAdminUser()) {
    return toast("Chỉ Admin mới có quyền truy cập mục này.", "error");
  }
  state.page = id;
  state.pageNumber = 1;
  state.search = "";
  state.status = "";
  state.filters = {};
  state.tab = "";
  if (id === "territories") state.territoryTab = "Vùng";
  renderNavigation();
  renderPage();
  closeMobileMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function renderPage() {
  const content = $("#page-content");
  if (!content) return;
  if (state.page === "overview") return renderDashboard(content);
  if (state.page === "sales-report") return renderSalesReport(content);
  if (["distributors", "chains", "territories", "routes", "outlets", "employees", "attendance"].includes(state.page)) {
    return renderDistributionPage(state.page, content);
  }
  if (["products", "sellin", "sellout", "promotions", "inventory", "visits", "posm"].includes(state.page)) {
    return renderCommercePage(state.page, content);
  }
  if (["contacts", "leads", "approvals", "invoices", "communications", "company-settings", "roles", "companies", "users", "audit"].includes(state.page)) {
    return renderCrmOrAdminPage(state.page, content);
  }
  return setPage("overview");
}

async function enrichEmployeeChannel() {
  if (!state.user?.employeeId) return;
  try {
    const emps = normalizeArray(await api("/api/dms/employees"));
    const me = emps.find((e) => String(e.id) === String(state.user.employeeId));
    if (me?.businessChannel) state.user.businessChannel = me.businessChannel;
    if (me?.dmsRole) state.user.dmsRole = me.dmsRole;
  } catch {
    // ignore if non-employee or restricted
  }
}

async function showApp(user) {
  state.user = user || {};
  $("#login-screen").hidden = true;
  $("#app-shell").hidden = false;
  const name = state.user.userName || state.user.name || "Người dùng";
  const role = state.user.isPlatformAdmin ? "Platform Admin" : (state.user.role || "Nhân viên");
  $("#user-name").textContent = name;
  $("#top-user-name").textContent = name;
  $("#user-role").textContent = role;
  $("#user-avatar").textContent = name.charAt(0).toUpperCase();
  $("#top-avatar").textContent = name.charAt(0).toUpperCase();
  $("#today-label").textContent = new Intl.DateTimeFormat("vi-VN", {
    weekday: "short", day: "numeric", month: "short", year: "numeric"
  }).format(new Date());

  await Promise.all([loadCompaniesAndSettings(), enrichEmployeeChannel()]);
  renderNavigation();
  renderPage();
}

document.addEventListener("yourdms:unauthorized", () => {
  showLogin("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
});

document.addEventListener("click", (event) => {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    event.preventDefault();
    setPage(pageButton.dataset.page);
    return;
  }
  const tab = event.target.closest("[data-tab]");
  if (tab) {
    if (state.page === "territories") state.territoryTab = tab.dataset.tab;
    else state.tab = tab.dataset.tab;
    state.status = "";
    state.search = "";
    state.pageNumber = 1;
    renderPage();
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    const action = actionButton.dataset.action;
    if (action === "close-modal") closeModal();
    if (action === "backdrop" && event.target === actionButton) closeModal();
    if (action === "retry") renderPage();
    if (action === "toggle-password") {
      const input = $('input[name="password"]');
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      actionButton.textContent = reveal ? "Ẩn" : "Hiện";
      actionButton.setAttribute("aria-label", reveal ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    }
    return;
  }
  if (event.target.id === "menu-toggle") {
    $("#sidebar").classList.toggle("open");
    $("#sidebar-scrim").classList.toggle("visible");
    event.target.setAttribute("aria-expanded", String($("#sidebar").classList.contains("open")));
  }
  if (event.target.id === "sidebar-scrim") closeMobileMenu();
  if (event.target.id === "logout-button") {
    state.token = null;
    state.user = null;
    state.companyId = "";
    localStorage.removeItem("yourdms_access_token");
    localStorage.removeItem("yourdms_company_id");
    showLogin();
  }
});

$("#company-switcher")?.addEventListener("change", async (event) => {
  state.companyId = event.target.value;
  localStorage.setItem("yourdms_company_id", state.companyId);
  state.selectedDistributorId = "";
  state.selectedWarehouseId = "";
  state.pageNumber = 1;
  await loadCompaniesAndSettings();
  toast("Đã chuyển công ty làm việc.", "success");
  renderPage();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    closeMobileMenu();
    $("#menu-toggle")?.setAttribute("aria-expanded", "false");
  }
});

window.addEventListener("resize", () => {
  const mobile = window.innerWidth <= 620;
  document.querySelectorAll(".table-wrap").forEach((table) => table.classList.toggle("mobile-cards", mobile));
});

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("button[type=submit]", form);
  const error = $("#login-error");
  const values = new FormData(form);
  button.disabled = true;
  button.textContent = "Đang đăng nhập...";
  error.textContent = "";
  try {
    const result = await api("/api/auth/login", {
      method: "POST",
      body: { userName: values.get("userName"), password: values.get("password") }
    });
    if (!result?.accessToken) throw new Error("API đăng nhập không trả về accessToken.");
    state.token = result.accessToken;
    localStorage.setItem("yourdms_access_token", result.accessToken);
    if (result.user?.companyId && !state.companyId) {
      state.companyId = result.user.companyId;
      localStorage.setItem("yourdms_company_id", state.companyId);
    }
    let user = result.user;
    try { user = await api("/api/auth/me"); } catch (meError) { if (!user) throw meError; }
    await showApp(user);
  } catch (loginError) {
    error.textContent = loginError.message === "API trả về lỗi 401."
      ? "Tên đăng nhập hoặc mật khẩu không chính xác."
      : loginError.message;
  } finally {
    button.disabled = false;
    button.innerHTML = `Đăng nhập <span aria-hidden="true">→</span>`;
  }
});

async function initialize() {
  const config = await fetch("/config").then((r) => r.json()).catch(() => ({ apiConfigured: false }));
  if (!config.apiConfigured) {
    $("#app-notice").hidden = false;
    $("#app-notice").textContent = "API chưa được cấu hình. Hãy đặt API_BASE_URL trỏ tới backend của bạn rồi khởi động lại ứng dụng.";
    $("#login-config-note").hidden = false;
  }
  if (!state.token) return showLogin();
  try {
    const user = await api("/api/auth/me");
    await showApp(user?.user || user);
  } catch {
    if (!state.token) return;
    showLogin("Không thể xác thực phiên hiện tại. Vui lòng đăng nhập lại.");
  }
}

initialize();
