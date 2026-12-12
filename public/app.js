import {
  $, api, closeModal, escapeHtml, hasPermission, initFieldTooltipObserver, isAbortError, isAdminUser, isGroupContext, isMtEmployee, isViewActive, loadCompaniesAndSettings, mountPageView, normalizeArray, state, toast
} from "./js/core.js";
import { applyDomTranslations, getLang, getLocale, installDomTranslator, setLang, t } from "./js/i18n.js";
import { applyCachedCompanyTheme, applyCompanyThemeFromSettings, openThemeStudioModal } from "./js/theme.js";
import { getPagePermissionResource, isNavItemVisible, navigationGroups } from "./js/pages-config.js";
import { renderDashboard, renderSalesReport, renderAttendanceOverviewDashboard } from "./js/views-dashboard-reports.js";
import { renderDistributionPage } from "./js/views-distribution.js";
import { renderCommercePage } from "./js/views-commerce.js";
import { renderCrmOrAdminPage } from "./js/views-crm-admin.js";
import { renderAutomationPage } from "./js/views-automation.js";
import { renderDynamicReportsPage } from "./js/views-dynamic-reports.js";
import { renderDynamicMenuPage } from "./js/views-dynamic-menu.js";
import { applyPermissionGuard } from "./js/permission-guard.js";
import { resetViewStates } from "./js/view-state.js";
import {
  collectDynamicPageCommands,
  collectDynamicReportCommands,
  findDynamicOwnerGroupId,
  getUniqueDynamicReportNavItems,
  isPageAllowedInCompany,
  renderDynamicNavHtml,
  shouldUseCustomDynamicNav
} from "./js/nav-tree.js";

initFieldTooltipObserver();

function showLogin(message = "") {
  $("#login-screen").hidden = false;
  $("#app-shell").hidden = true;
  $("#login-error").textContent = message;
}

function findGroupIdByPage(pageId) {
  const found = navigationGroups.find((g) => g.items.some((i) => i.id === pageId));
  return found?.id || "";
}

function renderNavigation() {
  const admin = isAdminUser();
  const query = String(state.navSearch || "").trim().toLocaleLowerCase("vi");
  const canSeeRes = (res) => hasPermission(res, "see");
  if (shouldUseCustomDynamicNav(state.navigationTree)) {
    $("#navigation").innerHTML = renderDynamicNavHtml(state.navigationTree.items, {
      activePage: state.page,
      activeReportId: state.activeNavContext?.reportTemplateId || "",
      openNavGroup: state.openNavGroup,
      openSubmenus: state.openSubmenus,
      query,
      isAdmin: admin,
      enabledModules: state.enabledModules,
      canSeeResource: canSeeRes
    });
    return;
  }

  const dynamicReportItems = canSeeRes("reports")
    ? getUniqueDynamicReportNavItems(state.navigationTree, state.enabledModules)
    : [];

  const renderNavBtn = (item) => {
    const isDynReport = Boolean(item.reportId);
    const isActive = isDynReport
      ? (state.page === "dynamic-report" && state.activeNavContext?.reportTemplateId === item.reportId)
      : (state.page === item.id);
    return `<button class="nav-item ${isActive ? "active" : ""}" data-page="${escapeHtml(item.id)}" ${isDynReport ? `data-report-id="${escapeHtml(item.reportId)}" data-report-label="${escapeHtml(item.label)}"` : ""} type="button" title="${escapeHtml(item.label)}"><span class="nav-icon" aria-hidden="true">${item.icon}</span><span class="nav-item-label">${escapeHtml(item.label)}</span></button>`;
  };

  $("#navigation").innerHTML = navigationGroups.map((group) => {
    const baseItems = group.items.filter((item) => {
      if ((group.adminOnly || item.adminOnly) && !admin) {
        const res = getPagePermissionResource(item.id);
        if (!res || !canSeeRes(res)) return false;
      }
      return isNavItemVisible(item, state.enabledModules, canSeeRes);
    });
    const enabledItems = group.id === "reports" ? [...baseItems, ...dynamicReportItems] : baseItems;
    if (!enabledItems.length) return "";
    const visibleItems = query
      ? enabledItems.filter((item) => item.label.toLocaleLowerCase("vi").includes(query))
      : enabledItems;
    if (query && !visibleItems.length) return "";

    if (group.pinned) {
      return `<div class="nav-pinned">${visibleItems.map(renderNavBtn).join("")}</div>`;
    }

    const hasActiveChild = enabledItems.some((item) =>
      item.reportId
        ? (state.page === "dynamic-report" && state.activeNavContext?.reportTemplateId === item.reportId)
        : (item.id === state.page)
    );
    const isOpen = Boolean(query) || state.openNavGroup === group.id || (hasActiveChild && state.openNavGroup === "");

    return `<div class="nav-group ${isOpen ? "open" : ""}">
      <button class="nav-group-toggle ${hasActiveChild ? "has-active" : ""}" type="button" data-nav-group="${escapeHtml(group.id)}" aria-expanded="${isOpen}" title="${escapeHtml(group.label)}">
        <span class="nav-icon" aria-hidden="true">${group.icon || ""}</span>
        <span class="nav-group-title">${escapeHtml(group.label)}</span>
        <span class="nav-group-count">${visibleItems.length}</span>
        <span class="nav-chevron" aria-hidden="true">›</span>
      </button>
      <div class="nav-group-items">
        ${visibleItems.map(renderNavBtn).join("")}
      </div>
    </div>`;
  }).join("") || `<div class="nav-empty">Không có mục phù hợp.</div>`;
}

function getQuickCommands() {
  const admin = isAdminUser();
  const mt = isMtEmployee();
  const canSeeRes = (res) => hasPermission(res, "see");
  const pageCmds = shouldUseCustomDynamicNav(state.navigationTree)
    ? collectDynamicPageCommands(state.navigationTree.items, { isAdmin: admin, enabledModules: state.enabledModules, canSeeResource: canSeeRes })
    : navigationGroups.flatMap((group) =>
      group.items
        .filter((item) => {
          if ((group.adminOnly || item.adminOnly) && !admin) {
            const res = getPagePermissionResource(item.id);
            if (!res || !canSeeRes(res)) return false;
          }
          return (!mt || item.mtAllowed) && isNavItemVisible(item, state.enabledModules, canSeeRes);
        })
        .map((item) => ({
          kind: "page",
          id: item.id,
          icon: item.icon,
          label: item.label,
          hint: group.label
        }))
    );
  const dynReportCmds = (canSeeRes("reports") && state.navigationTree?.items)
    ? collectDynamicReportCommands(state.navigationTree.items)
    : [];
  return [
    ...pageCmds,
    ...dynReportCmds,
    { kind: "action", id: "open-theme-studio", icon: "🎨", label: "Đổi màu thương hiệu & logo công ty", hint: "Thao tác nhanh" },
    ...(admin ? [{ kind: "page", id: "company-settings", icon: "⏱", label: "Cấu hình hủy đơn Sell-out & chốt kỳ doanh số", hint: "Thiết lập chính sách" }] : [])
  ];
}

function renderTopbarCmdResults(query = "") {
  const box = $("#topbar-cmd-results");
  if (!box) return;
  const q = String(query || "").trim().toLowerCase();
  const list = getQuickCommands()
    .filter((cmd) => !q || cmd.label.toLowerCase().includes(q) || cmd.hint.toLowerCase().includes(q) || cmd.id.toLowerCase().includes(q))
    .slice(0, 8);
  box.hidden = false;
  box.innerHTML = list.length
    ? list.map((cmd, idx) => `<button type="button" class="topbar-cmd-item ${idx === 0 ? "is-first" : ""}" data-cmd-kind="${cmd.kind}" data-cmd-id="${escapeHtml(cmd.id)}" ${cmd.reportId ? `data-cmd-report-id="${escapeHtml(cmd.reportId)}" data-cmd-report-label="${escapeHtml(cmd.label)}"` : ""}><span class="topbar-cmd-item-icon">${cmd.icon}</span><span class="topbar-cmd-item-copy"><strong>${escapeHtml(cmd.label)}</strong><small>${escapeHtml(cmd.hint)}</small></span></button>`).join("")
    : `<div class="topbar-cmd-empty">Không tìm thấy lệnh phù hợp.</div>`;
}

function executeQuickCommand(kind, id, reportId = "", reportLabel = "") {
  const input = $("#topbar-cmd-search");
  const box = $("#topbar-cmd-results");
  if (box) box.hidden = true;
  if (input) input.value = "";
  if (kind === "action" && id === "open-theme-studio") return openThemeStudioModal();
  if (kind === "dynamic-report" && reportId) {
    state.activeNavContext = { reportTemplateId: reportId, label: reportLabel || "" };
    return setPage("dynamic-report");
  }
  if (kind === "page" && id) {
    state.activeNavContext = null;
    setPage(id);
  }
}

function closeMobileMenu() {
  $("#sidebar").classList.remove("open");
  $("#sidebar-scrim").classList.remove("visible");
}

function setPage(id) {
  const permRes = getPagePermissionResource(id);
  if (["users", "companies", "company-settings", "dynamic-menu"].includes(id) && !isAdminUser()) {
    return toast("Chỉ admin mới có quyền truy cập mục này.", "error");
  }
  if (!isAdminUser() && permRes && (!hasPermission(permRes, "see") || !hasPermission(permRes, "view"))) {
    toast("Bạn không có quyền truy cập chức năng này.", "error");
    id = "overview";
  }
  const hasDynTree = shouldUseCustomDynamicNav(state.navigationTree);
  if (!isPageAllowedInCompany(id, { enabledModules: state.enabledModules, navigationTree: state.navigationTree })) {
    const blockedByRoleMenu = !isAdminUser() && Array.isArray(state.navigationTree?.items);
    toast(
      blockedByRoleMenu
        ? "Tài khoản của bạn không được phân quyền truy cập mục này."
        : "Công ty hiện tại chưa kích hoạt phân hệ này. Vui lòng bật trong Cấu hình công ty -> Phân hệ module.",
      "error"
    );
    id = "overview";
  }
  if (id !== "dynamic-report") {
    state.activeNavContext = null;
  }
  state.page = id;
  if (hasDynTree) {
    // Giữ nguyên nhóm và submenu đang chứa trang được chọn trên cây menu động
    state.openNavGroup = findDynamicOwnerGroupId(
      state.navigationTree.items,
      id,
      state.activeNavContext?.reportTemplateId || ""
    );
  } else {
    const ownerGroup = id === "dynamic-report" ? "reports" : findGroupIdByPage(id);
    state.openNavGroup = ownerGroup && ownerGroup !== "pinned" ? ownerGroup : "";
  }
  // Mở trang mới luôn bắt đầu từ trang 1, ô tìm kiếm và bộ lọc trống (cả state riêng theo màn hình).
  resetViewStates();
  state.tab = id === "prices" ? "prices" : id === "product-attributes" ? "attributes" : id === "visit-plans" ? "plans" : "";
  if (id === "territories") state.territoryTab = "Vùng";
  renderNavigation();
  renderPage();
  closeMobileMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function renderPage() {
  const host = $("#page-content");
  if (!host) return;
  // Mỗi lần render dùng khung trang mới; request của màn hình cũ không ghi đè được màn hình hiện tại.
  const { view: content } = mountPageView(host);
  try {
    // Phase 4: màn hình ghi phần đầu trang (nút tạo/thiết lập) đồng bộ trước lần `await` đầu tiên; microtask này chạy
    // ngay sau phần đồng bộ đó để gỡ nút ghi không đủ quyền, tránh nút hiện chớp nhoáng trong lúc dữ liệu đang tải.
    queueMicrotask(() => {
      if (isViewActive(content)) applyPermissionGuard(content, { lockForms: false });
    });
    return await renderPageContent(content);
  } catch (error) {
    // Màn hình cũ bị hủy khi người dùng chuyển trang: bỏ qua, không phát sinh lỗi chưa xử lý.
    if (isAbortError(error) || !isViewActive(content)) return undefined;
    throw error;
  } finally {
    // Phase 3a: gỡ nút khai báo data-perm/data-write-action không đủ quyền (form trên trang không bị khóa).
    if (isViewActive(content)) applyPermissionGuard(content, { lockForms: false });
  }
}

/** Chọn màn hình nghiệp vụ theo trang hiện tại và render vào khung trang đã mở. */
async function renderPageContent(content) {
  if (state.page === "overview") return renderDashboard(content);
  if (state.page === "attendance-overview") return renderAttendanceOverviewDashboard(content);
  if (state.page === "sales-report") return renderSalesReport(content);
  if (["distributors", "chains", "territories", "routes", "outlets", "employees", "attendance"].includes(state.page)) {
    return renderDistributionPage(state.page, content);
  }
  if (["products", "product-attributes", "prices", "sellin", "sellout", "promotions", "inventory", "visits", "visit-plans", "posm"].includes(state.page)) {
    return renderCommercePage(state.page, content);
  }
  if (["contacts", "leads", "approvals", "invoices", "communications", "company-settings", "roles", "companies", "users", "audit"].includes(state.page)) {
    return renderCrmOrAdminPage(state.page, content);
  }
  if (state.page === "automation") {
    return renderAutomationPage(content);
  }
  if (state.page === "dynamic-reports" || state.page === "dynamic-report") {
    return renderDynamicReportsPage(state.page, content, state.activeNavContext);
  }
  if (state.page === "dynamic-menu") {
    return renderDynamicMenuPage(content);
  }
  return setPage("overview");
}

async function enrichEmployeeChannel() {
  if (!state.user?.employeeId) return;
  try {
    const emps = normalizeArray(await api("/api/dms/employees", { pageScoped: false }));
    const me = emps.find((e) => String(e.id) === String(state.user.employeeId));
    if (me?.businessChannel) state.user.businessChannel = me.businessChannel;
    if (me?.dmsRole) state.user.dmsRole = me.dmsRole;
  } catch {
    // ignore if non-employee or restricted
  }
}

function renderTodayLabel() {
  const el = $("#today-label");
  if (!el) return;
  el.textContent = new Intl.DateTimeFormat(getLocale(), {
    weekday: "short", day: "numeric", month: "short", year: "numeric"
  }).format(new Date());
}

async function showApp(user) {
  if (user?.canAccessWebPortal === false) {
    state.token = null;
    localStorage.removeItem("yourdms_access_token");
    return showLogin("Tài khoản này chưa được cấp quyền đăng nhập vào Web Portal.");
  }
  state.user = user || {};
  state.permissions = state.user.permissions || {};
  $("#login-screen").hidden = true;
  $("#app-shell").hidden = false;
  const name = state.user.userName || state.user.name || t("Người dùng");
  const role = state.user.isPlatformAdmin ? "Platform admin" : (state.user.role || "Nhân viên");
  $("#user-name").textContent = name;
  $("#user-role").textContent = t(role);
  $("#user-avatar").textContent = name.charAt(0).toUpperCase();
  renderTodayLabel();

  const [loaded] = await Promise.all([loadCompaniesAndSettings(), enrichEmployeeChannel()]);
  if (renderWorkspaceAfterLoad(loaded)) applyDomTranslations(document.body);
}

/** Hiển thị trạng thái không tải được workspace: không render menu và màn hình nghiệp vụ. */
function renderWorkspaceUnavailable() {
  const message = state.contextError || t("Không thể tải cấu hình workspace. Vui lòng thử lại.");
  const notice = $("#app-notice");
  if (notice) {
    notice.hidden = false;
    notice.textContent = t(message);
  }
  $("#navigation").innerHTML = `<div class="nav-empty">${escapeHtml(t(message))}</div>`;
  const { view: errorView } = mountPageView($("#page-content"));
  if (errorView) errorView.innerHTML = `<div class="error-state"><strong>${escapeHtml(t(message))}</strong><button class="button" type="button" data-action="retry">${escapeHtml(t("Thử lại"))}</button></div>`;
}

/**
 * Render sau khi tải workspace context.
 * - Thành công: render menu và trang hiện tại.
 * - Không khả dụng: hiển thị lỗi, không render nghiệp vụ.
 * - Bị lần tải mới hơn thay thế (đổi công ty liên tục): bỏ qua, lần tải mới hơn sẽ tự render.
 */
function renderWorkspaceAfterLoad(loaded) {
  if (loaded) {
    ensureActivePageAllowed();
    renderNavigation();
    renderPage();
    return true;
  }
  if (state.contextStatus === "unavailable") renderWorkspaceUnavailable();
  return false;
}

document.addEventListener("yourdms:unauthorized", () => {
  showLogin("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
});

document.addEventListener("click", async (event) => {
  const groupToggle = event.target.closest("[data-nav-group]");
  if (groupToggle) {
    const groupId = groupToggle.dataset.navGroup;
    const isCurrentlyOpen = groupToggle.closest(".nav-group")?.classList.contains("open");
    state.openNavGroup = isCurrentlyOpen ? "__closed__" : groupId;
    renderNavigation();
    return;
  }
  const submenuToggle = event.target.closest("[data-nav-submenu]");
  if (submenuToggle) {
    const subId = submenuToggle.dataset.navSubmenu;
    if (!state.openSubmenus) state.openSubmenus = new Set();
    if (state.openSubmenus.has(subId)) state.openSubmenus.delete(subId);
    else state.openSubmenus.add(subId);
    renderNavigation();
    return;
  }
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    event.preventDefault();
    state.activeNavContext = pageButton.dataset.reportId
      ? { reportTemplateId: pageButton.dataset.reportId, label: pageButton.dataset.reportLabel || "" }
      : null;
    setPage(pageButton.dataset.page);
    return;
  }
  const cmdItem = event.target.closest("[data-cmd-id]");
  if (cmdItem) {
    executeQuickCommand(
      cmdItem.dataset.cmdKind,
      cmdItem.dataset.cmdId,
      cmdItem.dataset.cmdReportId || "",
      cmdItem.dataset.cmdReportLabel || ""
    );
    return;
  }
  if (!event.target.closest("#topbar-cmd-wrap")) {
    const box = $("#topbar-cmd-results");
    if (box) box.hidden = true;
  }
  const tab = event.target.closest("[data-tab]");
  if (tab) {
    if (state.page === "territories") state.territoryTab = tab.dataset.tab;
    else state.tab = tab.dataset.tab;
    // Đổi tab: state riêng các màn hình về mặc định (trang 1, tìm kiếm và bộ lọc trống, tắt thùng rác).
    resetViewStates();
    renderPage();
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    const action = actionButton.dataset.action;
    if (action === "close-modal") closeModal();
    if (action === "backdrop" && event.target === actionButton) closeModal();
    if (action === "retry") {
      if (state.contextStatus !== "ready") {
        const loaded = await loadCompaniesAndSettings();
        renderWorkspaceAfterLoad(loaded);
        if (!loaded && state.contextStatus === "unavailable") {
          toast(state.contextError || "Không thể tải cấu hình workspace. Vui lòng thử lại.", "error");
        }
      } else {
        renderPage();
      }
    }
    if (action === "toggle-password") {
      const input = $('input[name="password"]');
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      actionButton.textContent = t(reveal ? "Ẩn" : "Hiện");
      actionButton.setAttribute("aria-label", t(reveal ? "Ẩn mật khẩu" : "Hiện mật khẩu"));
    }
    return;
  }
  if (event.target.closest("#sidebar-collapse-btn")) {
    const collapsed = document.body.classList.toggle("sidebar-collapsed");
    localStorage.setItem("yourdms_sidebar_collapsed", collapsed ? "1" : "0");
    return;
  }
  if (event.target.closest("#btn-theme-studio")) {
    openThemeStudioModal();
    return;
  }
  if (event.target.id === "menu-toggle") {
    $("#sidebar").classList.toggle("open");
    $("#sidebar-scrim").classList.toggle("visible");
    event.target.setAttribute("aria-expanded", String($("#sidebar").classList.contains("open")));
  }
  if (event.target.id === "sidebar-scrim") closeMobileMenu();
  if (event.target.closest("#logout-button")) {
    state.token = null;
    state.user = null;
    state.permissions = null;
    state.page = "overview";
    state.tab = "";
    state.navSearch = "";
    state.companyId = "";
    state.groupId = "";
    state.enabledModules = null;
    state.moduleCatalog = [];
    state.modulePresets = [];
    state.navigationTree = null;
    state.activeNavContext = null;
    state.openNavGroup = "";
    state.openSubmenus = new Set();
    resetViewStates();
    if ($("#topbar-cmd-search")) $("#topbar-cmd-search").value = "";
    if ($("#nav-search")) $("#nav-search").value = "";
    localStorage.removeItem("yourdms_access_token");
    localStorage.removeItem("yourdms_company_id");
    localStorage.removeItem("yourdms_group_id");
    showLogin();
  }
});

/** Kiểm tra trang hiện tại còn hợp lệ sau khi đổi công ty hoặc bật/tắt module; nếu không sẽ quay về Tổng quan. */
function ensureActivePageAllowed() {
  const permRes = getPagePermissionResource(state.page);
  const permOk = isAdminUser() || !permRes || (hasPermission(permRes, "see") && hasPermission(permRes, "view"));
  const adminOnlyOk = isAdminUser() || !["users", "companies", "company-settings", "dynamic-menu"].includes(state.page);
  if (permOk && adminOnlyOk && isPageAllowedInCompany(state.page, { enabledModules: state.enabledModules, navigationTree: state.navigationTree })) {
    return true;
  }
  state.page = "overview";
  state.activeNavContext = null;
  state.openNavGroup = "";
  state.openSubmenus = new Set();
  state.tab = "";
  toast("Công ty hiện tại chưa kích hoạt phân hệ của trang đang xem, đã chuyển về Tổng quan.", "warning");
  return false;
}

$("#company-switcher")?.addEventListener("change", async (event) => {
  const val = String(event.target.value || "");
  if (val.startsWith("group:")) {
    state.groupId = val.slice(6);
    state.companyId = "";
    localStorage.setItem("yourdms_group_id", state.groupId);
    localStorage.removeItem("yourdms_company_id");
  } else {
    state.groupId = "";
    state.companyId = val;
    localStorage.setItem("yourdms_company_id", state.companyId);
    localStorage.removeItem("yourdms_group_id");
  }
  const switchedToGroup = Boolean(state.groupId);
  state.selectedDistributorId = "";
  state.selectedWarehouseId = "";
  state.openNavGroup = "";
  state.openSubmenus = new Set();
  const loaded = await loadCompaniesAndSettings();
  renderWorkspaceAfterLoad(loaded);
  notifyWorkspaceSwitchResult(loaded, switchedToGroup);
});

/**
 * Thông báo kết quả đổi công ty chỉ sau khi biết context có tải thành công hay không.
 * Lần tải bị lần đổi công ty mới hơn thay thế thì không thông báo, lần mới hơn sẽ tự thông báo.
 */
function notifyWorkspaceSwitchResult(loaded, switchedToGroup) {
  if (loaded) {
    toast(switchedToGroup ? "Đã chuyển sang chế độ xem toàn tập đoàn." : "Đã chuyển công ty làm việc.", "success");
    return;
  }
  if (state.contextStatus === "unavailable") {
    toast(state.contextError || "Không thể tải cấu hình workspace. Vui lòng thử lại.", "error");
  }
}

document.addEventListener("yourdms:workspace-switched", (event) => {
  const { loaded = false, switchedToGroup = false } = event.detail || {};
  renderWorkspaceAfterLoad(loaded);
  notifyWorkspaceSwitchResult(loaded, switchedToGroup);
});

document.addEventListener("yourdms:workspace-reloaded", (event) => {
  // Tải lại context sau thao tác quản trị không thành công: không render menu và nghiệp vụ của context cũ.
  const { loaded = false } = event.detail || {};
  renderWorkspaceAfterLoad(loaded);
  if (!loaded && state.contextStatus === "unavailable") {
    toast(state.contextError || "Không thể tải cấu hình workspace. Vui lòng thử lại.", "error");
  }
});

document.addEventListener("yourdms:modules-changed", async () => {
  if (state.token) {
    try {
      state.navigationTree = await api("/api/dms/navigation", { pageScoped: false });
    } catch { /* giữ nguyên cây điều hướng hiện có nếu mất kết nối tạm thời */ }
  }
  const stayed = ensureActivePageAllowed();
  renderNavigation();
  if (!stayed) renderPage();
});

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === "k") {
    const cmdInput = $("#topbar-cmd-search");
    if (cmdInput && !$("#app-shell")?.hidden) {
      event.preventDefault();
      cmdInput.focus();
      cmdInput.select?.();
      renderTopbarCmdResults(cmdInput.value);
    }
  }
  if (event.key === "Escape") {
    const box = $("#topbar-cmd-results");
    if (box) box.hidden = true;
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
  button.textContent = t("Đang đăng nhập...");
  error.textContent = "";
  try {
    const result = await api("/api/auth/login", {
      method: "POST",
      body: { userName: values.get("userName"), password: values.get("password"), clientType: "web" }
    });
    if (!result?.accessToken) throw new Error(t("API đăng nhập không trả về accessToken."));
    if (result.user?.canAccessWebPortal === false) {
      throw new Error(t("Tài khoản này chưa được cấp quyền đăng nhập vào Web Portal."));
    }
    state.token = result.accessToken;
    localStorage.setItem("yourdms_access_token", result.accessToken);
    if (result.user?.companyId && !state.companyId) {
      state.companyId = result.user.companyId;
      localStorage.setItem("yourdms_company_id", state.companyId);
    }
    let user = result.user;
    try { user = await api("/api/auth/me", { pageScoped: false }); } catch (meError) { if (!user) throw meError; }
    if (user?.canAccessWebPortal === false) {
      state.token = null;
      localStorage.removeItem("yourdms_access_token");
      throw new Error(t("Tài khoản này chưa được cấp quyền đăng nhập vào Web Portal."));
    }
    await showApp(user);
  } catch (loginError) {
    error.textContent = loginError.message === t("API trả về lỗi 401.")
      ? t("Tên đăng nhập hoặc mật khẩu không chính xác.")
      : loginError.message;
  } finally {
    button.disabled = false;
    button.innerHTML = `${escapeHtml(t("Đăng nhập"))} <span aria-hidden="true">→</span>`;
  }
});

function syncLanguageControls() {
  const lang = getLang();
  if ($("#lang-switcher")) $("#lang-switcher").value = lang;
  if ($("#login-lang-switcher")) $("#login-lang-switcher").value = lang;
}

$("#topbar-cmd-search")?.addEventListener("focus", (event) => renderTopbarCmdResults(event.target.value));
$("#topbar-cmd-search")?.addEventListener("input", (event) => renderTopbarCmdResults(event.target.value));
$("#topbar-cmd-search")?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    const first = $("#topbar-cmd-results .topbar-cmd-item");
    if (first) {
      event.preventDefault();
      executeQuickCommand(
        first.dataset.cmdKind,
        first.dataset.cmdId,
        first.dataset.cmdReportId || "",
        first.dataset.cmdReportLabel || ""
      );
    }
  }
});

$("#lang-switcher")?.addEventListener("change", (event) => setLang(event.target.value));
$("#login-lang-switcher")?.addEventListener("change", (event) => setLang(event.target.value));

document.addEventListener("yourdms:lang-changed", () => {
  syncLanguageControls();
  renderTodayLabel();
  if (state.user) {
    const role = state.user.isPlatformAdmin ? "Platform admin" : (state.user.role || "Nhân viên");
    $("#user-role").textContent = t(role);
    renderNavigation();
    renderPage();
  }
  applyCompanyThemeFromSettings(state.companySettings, state.companyId);
  applyDomTranslations(document.body);
});

window.addEventListener("yourdms:navigation-changed", async () => {
  try {
    state.navigationTree = await api("/api/dms/navigation", { pageScoped: false });
    renderNavigation();
  } catch { /* ignore */ }
});

async function initialize() {
  if (localStorage.getItem("yourdms_sidebar_collapsed") === "1") {
    document.body.classList.add("sidebar-collapsed");
  }
  installDomTranslator();
  syncLanguageControls();
  applyCachedCompanyTheme(state.companyId);
  window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener("change", () => {
    if (document.documentElement.dataset.themeModePref === "system") {
      applyCompanyThemeFromSettings(state.companySettings, state.companyId);
    }
  });
  const config = await fetch("/config").then((r) => r.json()).catch(() => ({ apiConfigured: false }));
  if (!config.apiConfigured) {
    $("#app-notice").hidden = false;
    $("#app-notice").textContent = "API chưa được cấu hình. Hãy đặt API_BASE_URL trỏ tới backend của bạn rồi khởi động lại ứng dụng.";
    $("#login-config-note").hidden = false;
  }
  if (!state.token) return showLogin();
  try {
    const user = await api("/api/auth/me", { pageScoped: false });
    await showApp(user?.user || user);
  } catch {
    if (!state.token) return;
    showLogin("Không thể xác thực phiên hiện tại. Vui lòng đăng nhập lại.");
  }
}

initialize();
