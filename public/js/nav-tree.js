import { escapeHtml } from "./core.js";
import { t } from "./i18n.js";
import { isModuleEnabled, isNavItemVisible, navigationGroups, getPagePermissionResource } from "./pages-config.js";

const DEFAULT_GROUP_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
const SUBMENU_ICON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;
const REPORT_ICON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>`;

const PAGE_ICON_MAP = new Map();
const GROUP_ICON_MAP = new Map();
const BE_GROUP_CODE_BY_FE_ID = {
  distribution: "grp_distribution",
  catalog: "grp_catalog",
  commerce: "grp_commerce",
  field: "grp_field",
  crm: "grp_crm",
  reports: "grp_reports",
  admin: "grp_admin",
  "automation-group": "grp_automation"
};
for (const group of navigationGroups) {
  const beCode = BE_GROUP_CODE_BY_FE_ID[group.id];
  if (beCode && group.icon) GROUP_ICON_MAP.set(beCode, group.icon);
  for (const item of group.items || []) {
    if (item?.id && item?.icon) PAGE_ICON_MAP.set(item.id, item.icon);
  }
}

export function nodeContainsActive(node, activePage, activeReportId = "") {
  if (!node) return false;
  if (node.itemType === "DynamicReport") {
    return activePage === "dynamic-report" && Boolean(activeReportId) && node.reportTemplateId === activeReportId;
  }
  if (node.itemType === "SystemPage") {
    return node.pageKey === activePage;
  }
  return Array.isArray(node.children) && node.children.some((c) => nodeContainsActive(c, activePage, activeReportId));
}

/** Tìm ID nhóm cấp 1 chứa trang hoặc báo cáo đang chọn trong cây menu động. */
export function findDynamicOwnerGroupId(treeItems, activePage, activeReportId = "") {
  if (!Array.isArray(treeItems)) return "";
  for (const node of treeItems) {
    if (node?.itemType !== "Group") continue;
    if (!nodeContainsActive(node, activePage, activeReportId)) continue;
    const hasSubmenu = (node.children || []).some((c) => c.itemType === "Submenu");
    if (node.code === "grp_core" && !hasSubmenu) return "";
    return node.id || "";
  }
  return "";
}

/** Kiểm tra cây menu động hiện tại có chứa pageKey hay không. */
export function treeContainsPage(treeItems, pageKey) {
  if (!Array.isArray(treeItems) || !pageKey) return false;
  return treeItems.some((node) => {
    if (!node) return false;
    if (node.itemType === "SystemPage") return node.pageKey === pageKey;
    if (node.itemType === "DynamicReport") return pageKey === "dynamic-report";
    return treeContainsPage(node.children, pageKey);
  });
}

/** Thu thập danh sách lệnh nhanh cho báo cáo động từ cây menu công ty. */
export function collectDynamicReportCommands(treeItems, hintPrefix = "") {
  const results = [];
  for (const node of Array.isArray(treeItems) ? treeItems : []) {
    if (!node) continue;
    if (node.itemType === "DynamicReport" && node.reportTemplateId) {
      results.push({
        kind: "dynamic-report",
        id: "dynamic-report",
        reportId: node.reportTemplateId,
        icon: "📊",
        label: t(node.label || "Báo cáo động"),
        hint: hintPrefix || t("Báo cáo tùy chỉnh")
      });
    } else if (Array.isArray(node.children) && node.children.length) {
      const nextHint = node.label ? t(node.label) : hintPrefix;
      results.push(...collectDynamicReportCommands(node.children, nextHint));
    }
  }
  return results;
}

export function countLeafNodes(node) {
  if (!node) return 0;
  if (node.itemType !== "Group" && node.itemType !== "Submenu") return 1;
  return (node.children || []).reduce((sum, child) => sum + countLeafNodes(child), 0);
}

export function filterNodesByQuery(nodes, query) {
  const q = String(query || "").trim().toLocaleLowerCase("vi");
  if (!q) return Array.isArray(nodes) ? nodes : [];
  const filterOne = (node) => {
    const labelText = `${t(node.label || "")} ${node.label || ""}`.toLocaleLowerCase("vi");
    const selfMatch = labelText.includes(q);
    if (node.itemType === "Group" || node.itemType === "Submenu") {
      if (selfMatch && node.itemType === "Submenu") return node;
      const matchedChildren = (node.children || []).map(filterOne).filter(Boolean);
      if (!matchedChildren.length) return null;
      return { ...node, children: matchedChildren };
    }
    return selfMatch ? node : null;
  };
  return (Array.isArray(nodes) ? nodes : []).map(filterOne).filter(Boolean);
}

function renderNavChildren(children, ctx) {
  return (children || []).map((child) => {
    if (child.itemType === "Submenu") {
      const hasActiveChild = nodeContainsActive(child, ctx.activePage, ctx.activeReportId);
      const isOpen = Boolean(ctx.query) || ctx.openSubmenus.has(child.id) || hasActiveChild;
      const subLabel = t(child.label);
      return `
        <div class="nav-submenu ${isOpen ? "open" : ""}">
          <button class="nav-submenu-toggle ${hasActiveChild ? "has-active" : ""}" type="button" data-nav-submenu="${escapeHtml(child.id)}" aria-expanded="${isOpen}" title="${escapeHtml(subLabel)}">
            <span class="nav-icon" aria-hidden="true">${SUBMENU_ICON}</span>
            <span class="nav-group-title">${escapeHtml(subLabel)}</span>
            <span class="nav-chevron" aria-hidden="true">›</span>
          </button>
          <div class="nav-submenu-items">
            ${renderNavChildren(child.children, ctx)}
          </div>
        </div>
      `;
    }

    const isDynReport = child.itemType === "DynamicReport";
    const pageKey = isDynReport ? "dynamic-report" : (child.pageKey || "overview");
    const isActive = isDynReport
      ? (ctx.activePage === "dynamic-report" && ctx.activeReportId === child.reportTemplateId)
      : (ctx.activePage === pageKey);
    const label = t(child.label);
    const icon = isDynReport ? REPORT_ICON : (PAGE_ICON_MAP.get(pageKey) || REPORT_ICON);

    return `
      <button class="nav-item ${isActive ? "active" : ""}"
              data-page="${escapeHtml(pageKey)}"
              ${isDynReport && child.reportTemplateId ? `data-report-id="${escapeHtml(child.reportTemplateId)}" data-report-label="${escapeHtml(label)}"` : ""}
              type="button"
              title="${escapeHtml(label)}">
        <span class="nav-icon" aria-hidden="true">${icon}</span>
        <span class="nav-item-label">${escapeHtml(label)}</span>
      </button>
    `;
  }).join("");
}

/** Lọc cây menu động theo quyền admin, phân quyền thấy menu và danh sách module đã bật của công ty (tự ẩn nhánh rỗng). */
export function filterNodesForCompanyScope(nodes, { isAdmin = true, enabledModules = null, canSeeResource = null } = {}) {
  const filterOne = (node) => {
    if (!node || node.isVisible === false) return null;
    if (node.adminOnly && !isAdmin) {
      const res = node.permissionResource || getPagePermissionResource(node.pageKey);
      if (!res || typeof canSeeResource !== "function" || !canSeeResource(res)) return null;
    }
    if (node.requiredModuleKey && !isModuleEnabled(enabledModules, node.requiredModuleKey)) return null;
    if (node.itemType === "SystemPage" && typeof canSeeResource === "function") {
      const res = node.permissionResource || getPagePermissionResource(node.pageKey);
      if (res && !canSeeResource(res)) return null;
    }
    if (node.itemType === "DynamicReport" && typeof canSeeResource === "function") {
      if (!canSeeResource("reports")) return null;
    }
    if (node.itemType === "Group" || node.itemType === "Submenu") {
      const keptChildren = (node.children || []).map(filterOne).filter(Boolean);
      if (!keptChildren.length) return null;
      return { ...node, children: keptChildren };
    }
    return node;
  };
  return (Array.isArray(nodes) ? nodes : []).map(filterOne).filter(Boolean);
}

export function renderDynamicNavHtml(treeItems, {
  activePage = "overview",
  activeReportId = "",
  openNavGroup = "",
  openSubmenus = new Set(),
  query = "",
  isAdmin = true,
  enabledModules = null,
  canSeeResource = null
} = {}) {
  const scoped = filterNodesForCompanyScope(treeItems, { isAdmin, enabledModules, canSeeResource });
  const filtered = filterNodesByQuery(scoped, query);
  if (!filtered.length) {
    return `<div class="nav-empty">${escapeHtml(t("Không có mục phù hợp."))}</div>`;
  }

  const ctx = {
    activePage,
    activeReportId,
    openNavGroup,
    openSubmenus: openSubmenus instanceof Set ? openSubmenus : new Set(),
    query
  };

  return filtered.map((node) => {
    if (node.itemType !== "Group") {
      return `<div class="nav-pinned">${renderNavChildren([node], ctx)}</div>`;
    }
    const hasSubmenu = (node.children || []).some((c) => c.itemType === "Submenu");
    if (node.code === "grp_core" && !hasSubmenu) {
      return `<div class="nav-pinned">${renderNavChildren(node.children, ctx)}</div>`;
    }
    const hasActiveChild = nodeContainsActive(node, activePage, activeReportId);
    const isOpen = Boolean(query) || openNavGroup === node.id || (hasActiveChild && openNavGroup === "");
    const label = t(node.label);
    const leafCount = countLeafNodes(node);
    const groupIcon = GROUP_ICON_MAP.get(node.code) || PAGE_ICON_MAP.get(node.children?.[0]?.pageKey) || DEFAULT_GROUP_ICON;

    return `
      <div class="nav-group ${isOpen ? "open" : ""}">
        <button class="nav-group-toggle ${hasActiveChild ? "has-active" : ""}" type="button" data-nav-group="${escapeHtml(node.id)}" aria-expanded="${isOpen}" title="${escapeHtml(label)}">
          <span class="nav-icon" aria-hidden="true">${groupIcon}</span>
          <span class="nav-group-title">${escapeHtml(label)}</span>
          <span class="nav-group-count">${leafCount}</span>
          <span class="nav-chevron" aria-hidden="true">›</span>
        </button>
        <div class="nav-group-items">
          ${renderNavChildren(node.children, ctx)}
        </div>
      </div>
    `;
  }).join("");
}

/**
 * Xác định có sử dụng cây menu từ BE (/api/dms/navigation) hay không.
 * BE là nguồn chuẩn quyết định menu & module cho từng công ty; FE chỉ fallback
 * sang navigationGroups tĩnh khi chưa nhận được dữ liệu cây menu từ BE.
 */
export function shouldUseCustomDynamicNav(navigationTree) {
  return Boolean(Array.isArray(navigationTree?.items) && navigationTree.items.length > 0);
}

/** Thu thập danh sách lệnh mở trang (Ctrl+K) đúng theo cây menu BE của công ty hiện tại. */
export function collectDynamicPageCommands(treeItems, { isAdmin = true, enabledModules = null, canSeeResource = null } = {}) {
  const scoped = filterNodesForCompanyScope(treeItems, { isAdmin, enabledModules, canSeeResource });
  const commands = [];
  const walk = (nodes, groupHint = "") => {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      if (!node) continue;
      if (node.itemType === "Group" || node.itemType === "Submenu") {
        walk(node.children, node.label ? t(node.label) : groupHint);
      } else if (node.itemType === "SystemPage" && node.pageKey) {
        commands.push({
          kind: "page",
          id: node.pageKey,
          icon: PAGE_ICON_MAP.get(node.pageKey) || REPORT_ICON,
          label: t(node.label || node.pageKey),
          hint: groupHint || t("Không gian làm việc")
        });
      }
    }
  };
  walk(scoped);
  return commands;
}

/**
 * Kiểm tra trang có hợp lệ trong phạm vi module/menu của công ty đang chọn hay không.
 */
export function isPageAllowedInCompany(pageId, { enabledModules = null, navigationTree = null } = {}) {
  if (!pageId || pageId === "overview") return true;
  if (pageId === "dynamic-report") {
    return isModuleEnabled(enabledModules, "reporting.custom_builder");
  }
  const hasDynTree = shouldUseCustomDynamicNav(navigationTree);
  const targetNav = navigationGroups.flatMap((g) => g.items).find((i) => i.id === pageId);
  if (hasDynTree) {
    const inDynTree = treeContainsPage(navigationTree.items, pageId);
    if (!inDynTree) return false;
    return targetNav ? isNavItemVisible(targetNav, enabledModules) : true;
  }
  return targetNav ? isNavItemVisible(targetNav, enabledModules) : true;
}

/** Thu thập danh sách báo cáo động duy nhất (theo reportId) gắn với công ty hiện tại. */
export function getUniqueDynamicReportNavItems(navigationTree, enabledModules = null) {
  if (!isModuleEnabled(enabledModules, "reporting.custom_builder")) return [];
  const raw = collectDynamicReportCommands(navigationTree?.items || []);
  const seen = new Set();
  const list = [];
  for (const cmd of raw) {
    if (!cmd?.reportId || seen.has(cmd.reportId)) continue;
    seen.add(cmd.reportId);
    list.push({
      id: "dynamic-report",
      reportId: cmd.reportId,
      label: cmd.label,
      icon: REPORT_ICON
    });
  }
  return list;
}
