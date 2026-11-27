import { escapeHtml } from "./core.js";

export const navigationGroups = [
  { label: "", items: [{ id: "overview", label: "Tổng quan", icon: "◫" }] },
  {
    label: "PHÂN PHỐI & NỀN TẢNG",
    items: [
      { id: "distributors", label: "Nhà phân phối", icon: "◎" },
      { id: "chains", label: "Chuỗi MT (Chain)", icon: "◇" },
      { id: "territories", label: "Địa bàn (Vùng/Miền)", icon: "⌖" },
      { id: "routes", label: "Tuyến bán hàng", icon: "⇄" },
      { id: "outlets", label: "Điểm bán (Outlet)", icon: "⌂" },
      { id: "employees", label: "Đội ngũ & KPI", icon: "♙" },
      { id: "attendance", label: "Chấm công & Công tác", icon: "◷" }
    ]
  },
  {
    label: "BÁN HÀNG GT & KHO",
    items: [
      { id: "products", label: "Sản phẩm & Bảng giá", icon: "◈" },
      { id: "sellin", label: "Đơn Sell-in (GT)", icon: "▧" },
      { id: "sellout", label: "Đơn Sell-out (GT)", icon: "▤" },
      { id: "promotions", label: "Khuyến mãi (CTKM GT)", icon: "★" },
      { id: "inventory", label: "Kho & Tồn kho", icon: "▦" },
      { id: "visits", label: "Viếng thăm & MCP", icon: "⚑" },
      { id: "posm", label: "POSM", icon: "⌖" },
      { id: "sales-report", label: "Báo cáo & Bản đồ", icon: "▥" }
    ]
  },
  {
    label: "CRM & PHÊ DUYỆT",
    items: [
      { id: "contacts", label: "Liên hệ CRM", icon: "◎" },
      { id: "leads", label: "Lead điểm bán", icon: "◇" },
      { id: "approvals", label: "Phê duyệt (DOA)", icon: "✓" },
      { id: "invoices", label: "Hóa đơn điện tử", icon: "▧" },
      { id: "communications", label: "Tin nhắn & Tích hợp", icon: "⌁" }
    ]
  },
  {
    label: "QUẢN TRỊ HỆ THỐNG",
    adminOnly: true,
    items: [
      { id: "company-settings", label: "Cấu hình Công ty", icon: "⚙" },
      { id: "roles", label: "Vai trò & Phân quyền", icon: "⛨" },
      { id: "companies", label: "Tập đoàn & Công ty", icon: "▣" },
      { id: "users", label: "Người dùng", icon: "♧" },
      { id: "audit", label: "Nhật ký kiểm toán", icon: "≋" }
    ]
  }
];

export const PERMISSION_RESOURCES = [
  { key: "distributors", label: "Nhà phân phối (NPP)" },
  { key: "chains", label: "Chuỗi MT (Chain)" },
  { key: "territories", label: "Địa bàn (Vùng/Miền/Địa bàn)" },
  { key: "routes", label: "Tuyến bán hàng (Route)" },
  { key: "outlets", label: "Điểm bán (Outlet)" },
  { key: "employees", label: "Nhân sự DMS" },
  { key: "products", label: "Sản phẩm" },
  { key: "prices", label: "Bảng giá NPP" },
  { key: "warehouses", label: "Kho & Loại kho" },
  { key: "inventory", label: "Tồn kho, Nhập kho, Lot & Min/Max" },
  { key: "orders", label: "Đơn hàng GT (Sell-in / Sell-out)" },
  { key: "promotions", label: "Chương trình khuyến mãi GT" },
  { key: "visit-plans", label: "Kế hoạch viếng thăm (MCP)" },
  { key: "kpi", label: "Cấu hình KPI & Báo cáo" },
  { key: "approvals", label: "Phê duyệt & DOA Workflows" },
  { key: "roles", label: "Vai trò & Phân quyền" },
  { key: "settings", label: "Cấu hình Công ty" },
  { key: "audit", label: "Nhật ký kiểm toán" }
];

export const DOA_DOCUMENT_TYPES = [
  "OutletCreate",
  "LeadConvert",
  "RouteTransfer",
  "WorkPlan",
  "OrderException",
  "StockAdjustment"
];

export function pageHeading(title, subtitle, action = "") {
  return `<div class="page-heading"><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div><div class="heading-actions">${action}</div></div>`;
}

export function setBreadcrumbs(label) {
  const el = document.querySelector("#breadcrumbs");
  if (el) el.innerHTML = `Workspace <span>/</span> <strong>${escapeHtml(label)}</strong>`;
}

export function renderTabs(tabs, activeValue) {
  if (!tabs?.length) return "";
  return `<div class="tab-bar">${tabs.map((tab) =>
    `<button class="tab-button ${activeValue === tab.value ? "active" : ""}" data-tab="${escapeHtml(tab.value)}" type="button">${escapeHtml(tab.label)}</button>`
  ).join("")}</div>`;
}

export function loadingPanel() {
  return `<div class="table-panel"><div class="loading-state"><div class="skeleton table-skeleton"></div><div class="skeleton table-skeleton"></div><div class="skeleton table-skeleton"></div></div></div>`;
}
