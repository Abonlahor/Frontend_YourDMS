import { escapeHtml } from "./core.js";
import { t } from "./i18n.js";

const svg = (paths) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

export const navigationGroups = [
  {
    id: "pinned",
    label: "",
    pinned: true,
    items: [
      { id: "overview", label: "Tổng quan", icon: svg('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>') },
      { id: "sales-report", label: "Báo cáo & bản đồ", icon: svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>') }
    ]
  },
  {
    id: "distribution",
    label: "Mạng lưới phân phối",
    icon: svg('<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>'),
    items: [
      { id: "distributors", label: "Nhà phân phối", icon: svg('<path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/><path d="M9 9v.01"/><path d="M9 12v.01"/><path d="M9 15v.01"/>') },
      { id: "chains", label: "Hệ thống chuỗi", icon: svg('<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/>') },
      { id: "territories", label: "Địa bàn phân phối", icon: svg('<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/>') },
      { id: "routes", label: "Tuyến bán hàng", icon: svg('<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>') },
      { id: "outlets", label: "Điểm bán", icon: svg('<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/>') }
    ]
  },
  {
    id: "catalog",
    label: "Sản phẩm & bảng giá",
    icon: svg('<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>'),
    items: [
      { id: "products", label: "Danh mục sản phẩm", icon: svg('<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>') },
      { id: "product-attributes", label: "Thuộc tính & biến thể", icon: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>') },
      { id: "prices", label: "Bảng giá NPP", icon: svg('<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>') }
    ]
  },
  {
    id: "commerce",
    label: "Bán hàng & kho",
    icon: svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>'),
    items: [
      { id: "sellin", label: "Đơn nhập (sell-in)", icon: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>') },
      { id: "sellout", label: "Đơn bán (sell-out)", icon: svg('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>') },
      { id: "promotions", label: "Khuyến mãi (CTKM)", icon: svg('<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>') },
      { id: "inventory", label: "Kho & tồn kho", icon: svg('<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/>') },
      { id: "invoices", label: "Hóa đơn điện tử", icon: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>') }
    ]
  },
  {
    id: "field",
    label: "Thị trường & đội ngũ",
    icon: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    items: [
      { id: "employees", label: "Đội ngũ & KPI", icon: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>') },
      { id: "attendance", label: "Chấm công & công tác", icon: svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>') },
      { id: "visits", label: "Viếng thăm & lịch MCP", icon: svg('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>') },
      { id: "posm", label: "Vật phẩm POSM", icon: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>') }
    ]
  },
  {
    id: "crm",
    label: "CRM & phê duyệt",
    icon: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'),
    items: [
      { id: "contacts", label: "Liên hệ khách hàng", icon: svg('<path d="M17 18a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2"/><rect width="18" height="18" x="3" y="4" rx="2"/><circle cx="12" cy="10" r="2"/><line x1="8" x2="8" y1="2" y2="4"/><line x1="16" x2="16" y1="2" y2="4"/>') },
      { id: "leads", label: "Điểm bán tiềm năng", icon: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>') },
      { id: "approvals", label: "Phê duyệt đa cấp", icon: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>') },
      { id: "communications", label: "Tin nhắn & tích hợp", icon: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>') }
    ]
  },
  {
    id: "admin",
    label: "Quản trị hệ thống",
    icon: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    adminOnly: true,
    items: [
      { id: "companies", label: "Tập đoàn & công ty", icon: svg('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>') },
      { id: "users", label: "Người dùng", icon: svg('<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>') },
      { id: "roles", label: "Vai trò & phân quyền", icon: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>') },
      { id: "company-settings", label: "Cấu hình công ty", icon: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>') },
      { id: "audit", label: "Nhật ký kiểm toán", icon: svg('<path d="M12 20h9"/><path d="M3 20h4"/><path d="M3 14h18"/><path d="M3 8h18"/><path d="M3 4h10"/>') }
    ]
  }
];

export const PERMISSION_RESOURCES = [
  { key: "distributors", label: "Nhà phân phối (NPP)" },
  { key: "chains", label: "Hệ thống chuỗi" },
  { key: "territories", label: "Địa bàn (vùng/miền/địa bàn)" },
  { key: "routes", label: "Tuyến bán hàng (route)" },
  { key: "outlets", label: "Điểm bán (outlet)" },
  { key: "employees", label: "Nhân sự DMS" },
  { key: "products", label: "Sản phẩm" },
  { key: "prices", label: "Bảng giá NPP" },
  { key: "warehouses", label: "Kho & loại kho" },
  { key: "inventory", label: "Tồn kho, nhập kho, lot & min/max" },
  { key: "orders", label: "Đơn hàng GT (sell-in / sell-out)" },
  { key: "promotions", label: "Chương trình khuyến mãi GT" },
  { key: "visit-plans", label: "Kế hoạch viếng thăm (MCP)" },
  { key: "kpi", label: "Cấu hình KPI & báo cáo" },
  { key: "approvals", label: "Phê duyệt & DOA workflows" },
  { key: "roles", label: "Vai trò & phân quyền" },
  { key: "settings", label: "Cấu hình công ty" },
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

export const CURRENCY_PRESETS = [
  { code: "VND", name: "Việt Nam Đồng", symbol: "₫", decimalPlaces: 0 },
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
  { value: "Customer", label: "Customer (Khách hàng)" },
  { value: "Distributor", label: "Distributor (Nhà phân phối)" },
  { value: "Supplier", label: "Supplier (Nhà cung cấp)" },
  { value: "Partner", label: "Partner (Đối tác)" },
  { value: "Other", label: "Khác" }
];

export const RFM_SEGMENT_OPTIONS = ["Champions", "Loyal", "Potential", "AtRisk", "Hibernating"];

export const SOURCE_DEPARTMENT_OPTIONS = ["Sales GT", "Sales MT", "Marketing", "CustomerCare", "Partner", "Other"];

export const INVOICE_PROVIDER_OPTIONS = ["VNPT", "Viettel", "MISA", "BKAV", "FPT", "Other"];

export const COMM_PROVIDER_OPTIONS = ["Viettel", "VNPT", "FPT", "ZaloOA", "SendGrid", "SMTP", "Firebase", "Other"];

export const PRODUCT_UNIT_OPTIONS = ["Hộp", "Thùng", "Lon", "Chai", "Gói", "Lốc", "Cái", "Chiếc", "Bộ", "Đôi", "Tuýp", "Kg", "Lít"];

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

export const AUDIT_ENTITY_TYPES = [
  "Distributor", "Chain", "Territory", "Route", "Outlet", "Employee",
  "DmsProduct", "StockReceipt", "DmsOrder", "PromotionProgram",
  "OutletVisitPlan", "FieldVisit", "KpiConfiguration", "WorkPlanRequest",
  "Contact", "Lead", "ApprovalRequest", "ApprovalWorkflow",
  "ElectronicInvoice", "Company", "CompanySettings", "CompanyCurrency", "AppRole"
];

export function pageHeading(title, subtitle, action = "") {
  return `<div class="page-heading"><div><h1>${escapeHtml(t(title))}</h1><p>${escapeHtml(t(subtitle))}</p></div><div class="heading-actions">${action}</div></div>`;
}

export function setBreadcrumbs(label) {
  const el = document.querySelector("#breadcrumbs");
  if (el) el.innerHTML = `${escapeHtml(t("Không gian làm việc"))} <span>/</span> <strong>${escapeHtml(t(label))}</strong>`;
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
