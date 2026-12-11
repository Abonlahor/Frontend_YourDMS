import { escapeHtml, isGroupContext } from "./core.js";
import { t } from "./i18n.js";

const svg = (paths) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

export const navigationGroups = [
  {
    id: "pinned",
    label: "",
    pinned: true,
    items: [
      { id: "overview", label: "Tổng quan", moduleKey: ["core.platform", "reporting.analytics"], icon: svg('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>') },
      { id: "attendance-overview", label: "Tổng quan nhân viên", moduleKey: "field.workforce", icon: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>') },
      { id: "dynamic-reports", label: "Báo cáo động (.xlsx)", moduleKey: "reporting.custom_builder", icon: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h8"/><path d="M8 17h5"/>') }
    ]
  },
  {
    id: "distribution",
    label: "Mạng lưới phân phối",
    icon: svg('<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>'),
    items: [
      { id: "distributors", label: "Nhà phân phối", moduleKey: "channel.gt", icon: svg('<path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01"/><path d="M9 12v.01"/><path d="M9 15v.01"/>') },
      { id: "chains", label: "Hệ thống chuỗi", moduleKey: "channel.mt", icon: svg('<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/>') },
      { id: "territories", label: "Địa bàn phân phối", moduleKey: "network.territories", icon: svg('<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>') },
      { id: "routes", label: "Tuyến bán hàng", moduleKey: "network.routes", icon: svg('<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>') },
      { id: "outlets", label: "Điểm bán", moduleKey: "network.territories", icon: svg('<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/>') },
      { id: "visit-plans", label: "Tần suất viếng thăm", moduleKey: ["network.routes", "field.workplans"], icon: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>') }
    ]
  },
  {
    id: "catalog",
    label: "Sản phẩm & bảng giá",
    icon: svg('<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>'),
    items: [
      { id: "products", label: "Danh mục sản phẩm", moduleKey: "master.catalog", icon: svg('<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>') },
      { id: "product-attributes", label: "Thuộc tính & biến thể", moduleKey: "catalog.variants", icon: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>') },
      { id: "prices", label: "Bảng giá NPP", moduleKey: "master.catalog", icon: svg('<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>') }
    ]
  },
  {
    id: "commerce",
    label: "Bán hàng & kho",
    icon: svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>'),
    items: [
      { id: "sellin", label: "Đơn nhập (sell-in)", moduleKey: "channel.gt", icon: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>') },
      { id: "sellout", label: "Đơn bán (sell-out)", moduleKey: ["channel.gt", "channel.mt_orders"], icon: svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>') },
      { id: "promotions", label: "Khuyến mãi (CTKM)", moduleKey: "commerce.promotions", icon: svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>') },
      { id: "inventory", label: "Kho & tồn kho", moduleKey: ["channel.gt", "inventory.lot_fefo"], icon: svg('<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/>') },
      { id: "invoices", label: "Hóa đơn điện tử", moduleKey: "integrations.einvoice", icon: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>') }
    ]
  },
  {
    id: "field",
    label: "Thị trường & đội ngũ",
    icon: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    items: [
      { id: "employees", label: "Đội ngũ & KPI", moduleKey: "field.workforce", icon: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>') },
      { id: "attendance", label: "Chấm công & công tác", moduleKey: "field.workforce", icon: svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>') },
      { id: "visits", label: "Viếng thăm & lịch MCP", moduleKey: "field.visits", icon: svg('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>') },
      { id: "posm", label: "Vật phẩm POSM", moduleKey: "field.posm", icon: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>') }
    ]
  },
  {
    id: "crm",
    label: "CRM & phê duyệt",
    icon: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'),
    items: [
      { id: "contacts", label: "Liên hệ khách hàng", moduleKey: "crm.contacts", icon: svg('<path d="M17 18a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2"/><rect width="18" height="18" x="3" y="4" rx="2"/><circle cx="12" cy="10" r="2"/><line x1="8" x2="8" y1="2" y2="4"/><line x1="16" x2="16" y1="2" y2="4"/>') },
      { id: "leads", label: "Điểm bán tiềm năng", moduleKey: "crm.leads", icon: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>') },
      { id: "approvals", label: "Phê duyệt đa cấp", moduleKey: "approvals.doa", icon: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>') },
      { id: "communications", label: "Tin nhắn & tích hợp", moduleKey: "integrations.communications", icon: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>') }
    ]
  },
  {
    id: "reports",
    label: "Báo cáo & thống kê",
    icon: svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'),
    items: [
      { id: "sales-report", label: "Báo cáo quản trị", moduleKey: "reporting.analytics", icon: svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>') }
    ]
  },
  {
    id: "admin",
    label: "Quản trị hệ thống",
    icon: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    adminOnly: true,
    items: [
      { id: "companies", label: "Tập đoàn & công ty", moduleKey: "core.platform", icon: svg('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>') },
      { id: "users", label: "Người dùng", moduleKey: "core.platform", icon: svg('<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>') },
      { id: "roles", label: "Vai trò & phân quyền", moduleKey: "core.platform", icon: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>') },
      { id: "company-settings", label: "Cấu hình công ty", moduleKey: "core.platform", icon: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>') },
      { id: "dynamic-menu", label: "Cấu hình menu động", moduleKey: "core.platform", icon: svg('<path d="M3 6h18"/><path d="M7 12h14"/><path d="M11 18h10"/><circle cx="4" cy="12" r="1.2"/><circle cx="8" cy="18" r="1.2"/>') },
      { id: "audit", label: "Nhật ký kiểm toán", moduleKey: "core.platform", icon: svg('<path d="M12 20h9"/><path d="M3 20h4"/><path d="M3 14h18"/><path d="M3 8h18"/><path d="M3 4h10"/>') }
    ]
  },
  {
    id: "automation-group",
    label: "Tự động hóa",
    icon: svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'),
    adminOnly: true,
    items: [
      { id: "automation", label: "Luồng tự động hóa", moduleKey: "automation.flows", icon: svg('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>') }
    ]
  }
];

export const PERMISSION_RESOURCES = [
  { key: "distributors", label: "Nhà phân phối (NPP)", moduleKey: "channel.gt" },
  { key: "chains", label: "Hệ thống chuỗi", moduleKey: "channel.mt" },
  { key: "territories", label: "Địa bàn (vùng/miền/địa bàn)", moduleKey: "network.territories" },
  { key: "routes", label: "Tuyến bán hàng (route)", moduleKey: "network.routes" },
  { key: "outlets", label: "Điểm bán (outlet)", moduleKey: "network.territories" },
  { key: "employees", label: "Nhân sự DMS", moduleKey: "field.workforce" },
  { key: "attendance", label: "Chấm công GPS", moduleKey: "field.workforce" },
  { key: "work-plans", label: "Kế hoạch & lịch công tác", moduleKey: "field.workplans" },
  { key: "products", label: "Sản phẩm", moduleKey: "master.catalog" },
  { key: "prices", label: "Bảng giá NPP", moduleKey: "master.catalog" },
  { key: "warehouses", label: "Kho & loại kho", moduleKey: "channel.gt" },
  { key: "inventory", label: "Tồn kho, nhập kho, lot & min/max", moduleKey: "channel.gt" },
  { key: "orders", label: "Đơn hàng GT / PO MT", moduleKey: ["channel.gt", "channel.mt_orders"] },
  { key: "orders.sellout.create_own", label: "Sell-out: tạo & sửa đơn cửa hàng mình quản lý (SR)", moduleKey: "channel.gt" },
  { key: "orders.sellout.create_subordinate", label: "Sell-out: tạo đơn hộ tuyến dưới (SS+)", moduleKey: "channel.gt" },
  { key: "orders.sellout.submit", label: "Sell-out: xác nhận gửi duyệt đơn", moduleKey: "channel.gt" },
  { key: "orders.sellout.approve", label: "Sell-out: duyệt đơn hàng tại NPP", moduleKey: "channel.gt" },
  { key: "orders.sellout.return", label: "Sell-out: trả lại đơn kèm lý do", moduleKey: "channel.gt" },
  { key: "orders.sellout.cancel", label: "Sell-out: hủy đơn hàng", moduleKey: "channel.gt" },
  { key: "orders.sellout.warehouse_issue", label: "Sell-out: thủ kho NPP xác nhận xuất kho", moduleKey: "channel.gt" },
  { key: "orders.sellout.delivery_start", label: "Sell-out: xác nhận bắt đầu giao hàng", moduleKey: "channel.gt" },
  { key: "orders.sellout.delivery_confirm", label: "Sell-out: xác nhận giao hàng / giao bù", moduleKey: "channel.gt" },
  { key: "collections", label: "Phiếu thu công nợ", moduleKey: ["channel.gt", "channel.mt_orders"] },
  { key: "promotions", label: "Chương trình khuyến mãi GT", moduleKey: "commerce.promotions" },
  { key: "visit-plans", label: "Kế hoạch viếng thăm (MCP)", moduleKey: "network.routes" },
  { key: "visits", label: "Viếng thăm điểm bán", moduleKey: "field.visits" },
  { key: "posm", label: "Vật phẩm POSM", moduleKey: "field.posm" },
  { key: "contacts", label: "CRM liên hệ", moduleKey: "crm.contacts" },
  { key: "leads", label: "CRM điểm bán tiềm năng", moduleKey: "crm.leads" },
  { key: "kpi", label: "Cấu hình KPI & báo cáo", moduleKey: "kpi.engine" },
  { key: "reports", label: "Báo cáo quản trị", moduleKey: "reporting.analytics" },
  { key: "approvals", label: "Phê duyệt & quy trình DOA", moduleKey: "approvals.doa" },
  { key: "invoices", label: "Hóa đơn điện tử", moduleKey: "integrations.einvoice" },
  { key: "communications", label: "Tin nhắn & tích hợp", moduleKey: "integrations.communications" },
  { key: "roles", label: "Vai trò & phân quyền", moduleKey: "core.platform" },
  { key: "settings", label: "Cấu hình công ty", moduleKey: "core.platform" },
  { key: "audit", label: "Nhật ký kiểm toán", moduleKey: "core.platform" },
  { key: "automation", label: "Luồng tự động hóa", moduleKey: "automation.flows" }
];

export function isModuleEnabled(enabledModules, requiredModuleKey) {
  if (!requiredModuleKey) return true;
  // Không fail-open khi bootstrap context chưa tải xong hoặc API trả cấu hình rỗng.
  // Chỉ module overview/core không cần kiểm tra moduleKey mới được hiển thị trong trạng thái này.
  if (!Array.isArray(enabledModules) || enabledModules.length === 0) return false;
  const set = new Set(enabledModules.map((k) => String(k).toLowerCase()));
  const rawList = Array.isArray(requiredModuleKey) ? requiredModuleKey : [requiredModuleKey];
  const keys = rawList
    .flatMap((entry) => String(entry || "").split(/[,|]/))
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  return keys.length === 0 || keys.some((k) => set.has(k));
}

export const PAGE_PERMISSION_RESOURCE = {
  overview: null,
  "attendance-overview": "attendance",
  "dynamic-reports": "reports",
  "dynamic-report": "reports",
  distributors: "distributors",
  chains: "chains",
  territories: "territories",
  routes: "routes",
  outlets: "outlets",
  "visit-plans": "visit-plans",
  products: "products",
  "product-attributes": "products",
  prices: "prices",
  sellin: "orders",
  sellout: "orders",
  promotions: "promotions",
  inventory: "inventory",
  invoices: "invoices",
  employees: "employees",
  attendance: "attendance",
  visits: "visits",
  posm: "posm",
  contacts: "contacts",
  leads: "leads",
  approvals: "approvals",
  communications: "communications",
  "sales-report": "reports",
  companies: "settings",
  users: "users",
  roles: "roles",
  "company-settings": "settings",
  "dynamic-menu": "settings",
  audit: "audit",
  automation: "automation"
};

export function getPagePermissionResource(pageId) {
  return PAGE_PERMISSION_RESOURCE[pageId] ?? null;
}

export function isNavItemVisible(item, enabledModules, canSeeResource = null) {
  if (!item || !isModuleEnabled(enabledModules, item.moduleKey)) return false;
  if (typeof canSeeResource === "function") {
    const res = item.permissionResource ?? getPagePermissionResource(item.id);
    if (res && !canSeeResource(res)) return false;
  }
  return true;
}

export function getVisiblePermissionResources(enabledModules) {
  return PERMISSION_RESOURCES.filter((res) => isModuleEnabled(enabledModules, res.moduleKey));
}

export const DOA_DOCUMENT_TYPE_LABELS = {
  OutletCreate: "Mở mới điểm bán",
  LeadConvert: "Chuyển đổi điểm bán tiềm năng",
  RouteTransfer: "Điều chuyển tuyến bán hàng",
  WorkPlan: "Đăng ký lịch công tác",
  OrderException: "Đơn hàng ngoại lệ",
  StockAdjustment: "Điều chỉnh tồn kho",
  General: "Yêu cầu chung"
};

export const DOA_DOCUMENT_TYPES = [
  "OutletCreate",
  "LeadConvert",
  "RouteTransfer",
  "WorkPlan",
  "OrderException",
  "StockAdjustment"
];

export const DOA_DOCUMENT_TYPE_OPTIONS = DOA_DOCUMENT_TYPES.map((value) => ({
  value,
  label: DOA_DOCUMENT_TYPE_LABELS[value] || value
}));

export const CURRENCY_PRESETS = [
  { code: "VND", name: "Việt Nam đồng", symbol: "₫", decimalPlaces: 0 },
  { code: "USD", name: "US Dollar", symbol: "$", decimalPlaces: 2 },
  { code: "EUR", name: "Euro", symbol: "€", decimalPlaces: 2 },
  { code: "THB", name: "Thai Baht", symbol: "฿", decimalPlaces: 2 },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", decimalPlaces: 2 },
  { code: "KHR", name: "Cambodian Riel", symbol: "៛", decimalPlaces: 0 },
  { code: "LAK", name: "Lao Kip", symbol: "₭", decimalPlaces: 0 },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", decimalPlaces: 0 },
  { code: "GBP", name: "British Pound", symbol: "£", decimalPlaces: 2 }
];

export const TIMEZONE_OPTIONS = [
  { value: "Asia/Ho_Chi_Minh", label: "Asia/Ho_Chi_Minh (UTC+7)" },
  { value: "Asia/Bangkok", label: "Asia/Bangkok (UTC+7)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (UTC+8)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (UTC+9)" },
  { value: "Asia/Seoul", label: "Asia/Seoul (UTC+9)" },
  { value: "UTC", label: "UTC (UTC+0)" },
  { value: "Europe/London", label: "Europe/London (UTC+0/+1)" },
  { value: "America/New_York", label: "America/New_York (UTC-5/-4)" }
];

export const CONTACT_TYPE_OPTIONS = [
  { value: "Customer", label: "Khách hàng" },
  { value: "Distributor", label: "Nhà phân phối" },
  { value: "Supplier", label: "Nhà cung cấp" },
  { value: "Partner", label: "Đối tác" },
  { value: "Other", label: "Khác" }
];

export const RFM_SEGMENT_OPTIONS = [
  { value: "Champions", label: "Khách hàng tiêu biểu" },
  { value: "Loyal", label: "Khách hàng trung thành" },
  { value: "Potential", label: "Khách hàng tiềm năng" },
  { value: "AtRisk", label: "Có nguy cơ rời bỏ" },
  { value: "Hibernating", label: "Ngưng tương tác" }
];

export const SOURCE_DEPARTMENT_OPTIONS = [
  { value: "Sales GT", label: "Kinh doanh GT" },
  { value: "Sales MT", label: "Kinh doanh MT" },
  { value: "Marketing", label: "Tiếp thị (MKT)" },
  { value: "CustomerCare", label: "Chăm sóc khách hàng" },
  { value: "Partner", label: "Đối tác" },
  { value: "Other", label: "Khác" }
];

export const INVOICE_PROVIDER_OPTIONS = ["VNPT", "Viettel", "MISA", "BKAV", "FPT", { value: "Other", label: "Khác" }];

export const COMM_PROVIDER_OPTIONS = ["Viettel", "VNPT", "FPT", "ZaloOA", "SendGrid", "SMTP", "Firebase", { value: "Other", label: "Khác" }];

export const PRODUCT_UNIT_OPTIONS = ["Hộp", "Thùng", "Lon", "Chai", "Gói", "Lốc", "Cái", "Chiếc", "Bộ", "Đôi", "Tuýp", "Kg", "Lít"];

export const DMS_ROLE_OPTIONS = ["CD", "NSM", "RSM", "ASM", "SS", "NPP", "SR", "SO", "MKT", "KT"];

export const PRODUCT_CATEGORY_OPTIONS = ["Cà phê", "Đồ uống", "Thực phẩm", "Bánh kẹo", "Hàng tiêu dùng", "Thời trang", "Mỹ phẩm", "Điện tử", "Dược phẩm", "Vật liệu xây dựng", "Khác"];

export const PRODUCT_INDUSTRY_OPTIONS = ["Đa ngành", "F&B / Đồ uống", "FMCG / Bán lẻ", "Thời trang", "Mỹ phẩm", "Điện tử", "Dược phẩm", "Vật liệu xây dựng", "Khác"];

export const POSM_MATERIAL_OPTIONS = ["Kệ trưng bày", "Standee", "Poster", "Bảng hiệu", "Tủ mát", "Ô dù", "Vật phẩm khác"];

export const VISIT_PURPOSE_OPTIONS = [
  "Viếng thăm định kỳ",
  "Đặt hàng",
  "Kiểm tồn & trưng bày",
  "Chăm sóc điểm bán",
  "Thu hồi công nợ",
  "Khác"
];

export const AUDIT_ENTITY_TYPE_LABELS = {
  Distributor: "Nhà phân phối",
  Chain: "Hệ thống chuỗi",
  Territory: "Địa bàn phân phối",
  Route: "Tuyến bán hàng",
  Outlet: "Điểm bán",
  Employee: "Nhân sự",
  DmsProduct: "Sản phẩm",
  StockReceipt: "Phiếu nhập kho",
  DmsOrder: "Đơn hàng",
  PromotionProgram: "Chương trình khuyến mãi",
  OutletVisitPlan: "Kế hoạch viếng thăm",
  FieldVisit: "Lượt viếng thăm",
  KpiConfiguration: "Cấu hình KPI",
  WorkPlanRequest: "Lịch công tác",
  Contact: "Liên hệ CRM",
  Lead: "Điểm bán tiềm năng",
  ApprovalRequest: "Phiếu phê duyệt",
  ApprovalWorkflow: "Luồng phê duyệt",
  ElectronicInvoice: "Hóa đơn điện tử",
  Company: "Công ty",
  CompanySettings: "Cấu hình công ty",
  CompanyCurrency: "Tiền tệ công ty",
  AppRole: "Vai trò phân quyền",
  AutomationFlow: "Luồng tự động hóa"
};

export const AUDIT_ENTITY_TYPES = Object.entries(AUDIT_ENTITY_TYPE_LABELS).map(([value, label]) => ({ value, label }));

/**
 * Nút ghi dữ liệu nghiệp vụ trên tiêu đề trang. Ở chế độ xem toàn tập đoàn các nút này bị ẩn vì BE chặn ghi (409);
 * nút quản trị nền tảng (công ty, tập đoàn, người dùng, menu) không nằm trong danh sách.
 */
export const GROUP_HIDDEN_HEADING_BUTTON_IDS = Object.freeze([
  "btn-create-apr", "btn-create-att", "btn-create-attr", "btn-create-automation", "btn-create-chain",
  "btn-create-contact", "btn-create-conv", "btn-create-dist", "btn-create-draft", "btn-create-emp",
  "btn-create-inv", "btn-create-kpi", "btn-create-lead", "btn-create-mcp", "btn-create-msg",
  "btn-create-order", "btn-create-outlet", "btn-create-posm", "btn-create-prod", "btn-create-promo",
  "btn-create-role", "btn-create-route", "btn-create-terr", "btn-create-uom", "btn-create-wf", "btn-create-wp",
  "btn-inv-create-rec", "btn-inv-create-rule", "btn-inv-create-wh", "btn-inv-create-wht", "btn-inv-declare-lot",
  "btn-inv-export-convert", "btn-auto-apply-defaults", "btn-assign-role", "btn-checkin", "btn-run-autocancel",
  "btn-set-price", "btn-transfer-route", "btn-save-sellout-wf"
]);

/** Bỏ các nút ghi dữ liệu khỏi vùng thao tác của tiêu đề trang khi đang ở chế độ xem toàn tập đoàn. */
export function filterGroupHeadingActions(action = "") {
  if (!action || !isGroupContext()) return action;
  return String(action).replace(/<button\b[^>]*\bid="(btn-[a-z0-9-]+)"[^>]*>[\s\S]*?<\/button>/g,
    (match, id) => (GROUP_HIDDEN_HEADING_BUTTON_IDS.includes(id) ? "" : match));
}

export function pageHeading(title, subtitle, action = "") {
  return `<div class="page-heading"><div><h1>${escapeHtml(t(title))}</h1><p>${escapeHtml(t(subtitle))}</p></div><div class="heading-actions">${filterGroupHeadingActions(action)}</div></div>`;
}

export function setBreadcrumbs(label) {
  const el = document.querySelector("#breadcrumbs");
  if (!el) return;
  const translatedLabel = t(label);
  el.title = translatedLabel;
  el.innerHTML = `<span class="breadcrumbs-root">${escapeHtml(t("Không gian làm việc"))}</span> <span class="breadcrumbs-sep" aria-hidden="true">/</span> <strong>${escapeHtml(translatedLabel)}</strong>`;
}

export function renderTabs(tabs, activeValue) {
  if (!tabs?.length) return "";
  return `<div class="tab-bar">${tabs.map((tab) =>
    `<button class="tab-button ${activeValue === tab.value ? "active" : ""}" data-tab="${escapeHtml(tab.value)}" type="button">${escapeHtml(t(tab.label))}</button>`
  ).join("")}</div>`;
}

export function loadingPanel() {
  return `<div class="table-panel"><div class="loading-state"><div class="skeleton table-skeleton"></div><div class="skeleton table-skeleton"></div><div class="skeleton table-skeleton"></div></div></div>`;
}
