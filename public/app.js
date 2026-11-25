const state = {
  user: null,
  token: localStorage.getItem("yourdms_access_token"),
  page: "overview",
  pageData: [],
  pageNumber: 1,
  pageSize: 50,
  search: "",
  status: "",
  tab: "messages",
  territoryTab: "Vùng",
  loading: false,
  dashboardRange: "week",
  dashboardFrom: "",
  dashboardTo: ""
};

const navigationGroups = [
  { label: "", items: [{ id: "overview", label: "Tổng quan", icon: "◫" }] },
  { label: "PHÂN PHỐI", items: [
    { id: "distributors", label: "Nhà phân phối", icon: "◎" },
    { id: "brands", label: "Thương hiệu", icon: "◇" },
    { id: "territories", label: "Địa bàn", icon: "⌖" },
    { id: "outlets", label: "Điểm bán", icon: "◎" },
    { id: "employees", label: "Đội ngũ thị trường", icon: "♙" },
    { id: "attendance", label: "Chấm công", icon: "◷" }
  ] },
  { label: "BÁN HÀNG & TỒN KHO", items: [
    { id: "sellin", label: "Đơn Sell-in", icon: "▧" },
    { id: "sellout", label: "Đơn Sell-out", icon: "▤" },
    { id: "inventory", label: "Tồn kho & nhập kho", icon: "▦" },
    { id: "visits", label: "Kế hoạch viếng thăm", icon: "◷" },
    { id: "posm", label: "POSM", icon: "⌖" },
    { id: "sales-report", label: "Báo cáo bán hàng", icon: "▥" }
  ] },
  { label: "HỖ TRỢ", items: [
    { id: "contacts", label: "Liên hệ CRM", icon: "◎" },
    { id: "leads", label: "Cơ hội bán hàng", icon: "◇" },
    { id: "approvals", label: "Phê duyệt", icon: "✓" },
    { id: "invoices", label: "Hóa đơn điện tử", icon: "▧" },
    { id: "communications", label: "Tin nhắn & tích hợp", icon: "⌁" }
  ] },
  { label: "QUẢN TRỊ", adminOnly: true, items: [
    { id: "users", label: "Người dùng", icon: "♧" },
    { id: "audit", label: "Nhật ký kiểm toán", icon: "≋" }
  ] }
];

const pages = {
  contacts: {
    title: "Liên hệ", subtitle: "Quản lý khách hàng và đối tác trong hệ thống.",
    endpoint: "/api/crm/contacts", paginated: true, createLabel: "Thêm liên hệ",
    columns: [["name", "Tên liên hệ"], ["contactType", "Loại"], ["email", "Email"], ["phone", "Điện thoại"], ["channel", "Kênh"], ["rfmSegment", "Phân khúc"]],
    fields: [
      ["name", "Tên liên hệ", "text", true], ["contactType", "Loại liên hệ", "text"], ["email", "Email", "email"],
      ["phone", "Điện thoại", "text"], ["taxCode", "Mã số thuế", "text"], ["address", "Địa chỉ", "text"],
      ["channel", "Kênh", "text"], ["rfmSegment", "Phân khúc RFM", "text"],
      ["latitude", "Vĩ độ", "number"], ["longitude", "Kinh độ", "number"]
    ], actions: ["detail", "edit", "delete"]
  },
  leads: {
    title: "Cơ hội bán hàng", subtitle: "Theo dõi pipeline và các hoạt động bán hàng tiếp theo.",
    endpoint: "/api/crm/leads", createLabel: "Tạo cơ hội", mode: "kanban",
    columns: [["title", "Cơ hội"], ["contactName", "Liên hệ"], ["stage", "Giai đoạn"], ["score", "Điểm"], ["probability", "Xác suất"], ["expectedRevenue", "Doanh thu dự kiến"], ["assignedTo", "Phụ trách"], ["nextActivity", "Hoạt động kế tiếp"]],
    fields: [
      ["title", "Tiêu đề", "text", true], ["contactId", "Liên hệ", "select"], ["stage", "Giai đoạn", "select"],
      ["score", "Điểm (0–100)", "number"], ["probability", "Xác suất (%)", "number"],
      ["expectedRevenue", "Doanh thu dự kiến", "number"], ["source", "Nguồn", "text"],
      ["assignedTo", "Người phụ trách", "text"], ["nextActivity", "Hoạt động kế tiếp", "text"]
    ], actions: ["edit"]
  },
  distributors: {
    title: "Nhà phân phối", subtitle: "Danh mục NPP theo phạm vi dữ liệu.",
    endpoint: "/api/dms/distributors", paginated: false, createLabel: "Thêm nhà phân phối",
    columns: [["code", "Mã NPP"], ["name", "Tên nhà phân phối"], ["taxNumber", "Mã số thuế"], ["status", "Trạng thái"], ["address", "Địa chỉ"]],
    fields: [["code", "Mã NPP", "text", true], ["name", "Tên nhà phân phối", "text", true], ["taxNumber", "Mã số thuế", "text"], ["address", "Địa chỉ", "text"], ["status", "Trạng thái", "select"]],
    actions: ["detail"]
  },
  brands: {
    title: "Thương hiệu", subtitle: "Danh mục thương hiệu dành cho kênh MT.",
    endpoint: "/api/dms/brands", paginated: false, createLabel: "Thêm thương hiệu",
    columns: [["code", "Mã thương hiệu"], ["name", "Tên thương hiệu"], ["channel", "Kênh"], ["isActive", "Trạng thái"]],
    fields: [["code", "Mã thương hiệu", "text", true], ["name", "Tên thương hiệu", "text", true], ["isActive", "Trạng thái", "select", true]],
    actions: ["detail"]
  },
  territories: {
    title: "Địa bàn", subtitle: "Cấu trúc kinh doanh: Vùng → Miền → Địa bàn, theo kênh và NPP.",
    endpoint: "/api/dms/territories", paginated: false, createLabel: "Thêm địa bàn",
    columns: [["name", "Tên địa bàn"], ["level", "Cấp"], ["channel", "Kênh"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]],
    fields: [
      ["name", "Tên địa bàn", "text", true],
      ["level", "Cấp địa bàn", "select", true], ["parentId", "Cấp cha", "select"],
      ["channel", "Kênh", "select", true], ["brandId", "Thương hiệu (MT)", "select"],
      ["managerId", "Nhân viên quản lý", "select"],
      ["distributorId", "Nhà phân phối", "select"],
      ["provinceCode", "Tỉnh/thành", "select", true], ["wardCode", "Phường/xã", "select"],
      ["isActive", "Trạng thái", "select", true],
      ["effectiveFrom", "Ngày áp dụng", "date", true], ["effectiveTo", "Ngày kết thúc", "date"]
    ],
    actions: ["detail", "edit"]
  },
  outlets: {
    title: "Điểm bán", subtitle: "Điểm bán thuộc nhà phân phối, địa bàn và nhân viên phụ trách.",
    endpoint: "/api/dms/outlets", paginated: true, createLabel: "Thêm điểm bán",
    columns: [["code", "Mã điểm bán"], ["name", "Tên điểm bán"], ["outletType", "Loại"], ["status", "Trạng thái"], ["channel", "Kênh"], ["phone", "Điện thoại"]],
    fields: [["code", "Mã điểm bán", "text", true], ["name", "Tên điểm bán", "text", true], ["distributorId", "Nhà phân phối", "select", true], ["territoryId", "Địa bàn", "select"], ["salesRepresentativeId", "Nhân viên phụ trách", "select"], ["outletType", "Loại điểm bán", "select"], ["status", "Trạng thái", "select"], ["channel", "Kênh", "text"], ["phone", "Điện thoại", "text"], ["address", "Địa chỉ", "text"], ["province", "Thành phố", "select"], ["district", "Quận/Huyện", "select"], ["ward", "Phường/Xã", "select"], ["latitude", "Vĩ độ", "number"], ["longitude", "Kinh độ", "number"]],
    actions: ["detail"]
  },
  sellin: {
    title: "Đơn Sell-in", subtitle: "Đơn nhập hàng vào mạng lưới nhà phân phối.",
    endpoint: "/api/dms/orders", paginated: true, createLabel: "Tạo đơn",
    columns: [["orderNumber", "Mã đơn"], ["createdAt", "Ngày tạo"], ["orderType", "Loại đơn"], ["orderStatus", "Trạng thái"], ["reviewStatus", "Duyệt"], ["deliveryStatus", "Giao hàng"], ["total", "Tổng tiền"]],
    fields: [
      ["distributorId", "Nhà phân phối", "select", true],
      ["discount", "Chiết khấu", "number"], ["tax", "Thuế", "number"],
      ["lineProductId", "Sản phẩm", "select", true], ["lineQuantity", "Số lượng", "number", true]
    ], actions: ["detail", "confirm"]
  },
  sellout: {
    title: "Đơn Sell-out", subtitle: "Đơn bán ra điểm bán, có giữ tồn và quy trình giao hàng.",
    endpoint: "/api/dms/orders", paginated: true, createLabel: "Tạo đơn",
    columns: [["orderNumber", "Mã đơn"], ["createdAt", "Ngày tạo"], ["orderStatus", "Trạng thái"], ["reviewStatus", "Duyệt"], ["deliveryStatus", "Giao hàng"], ["total", "Tổng tiền"]],
    fields: [
      ["distributorId", "Nhà phân phối", "select", true], ["outletId", "Điểm bán", "select", true],
      ["salesRepresentativeId", "Nhân viên phụ trách", "select"], ["discount", "Chiết khấu", "number"], ["tax", "Thuế", "number"],
      ["lineProductId", "Sản phẩm", "select", true], ["lineQuantity", "Số lượng", "number", true]
    ], actions: ["detail", "confirm"]
  },
  inventory: {
    title: "Tồn kho & nhập kho", subtitle: "Theo dõi tồn khả dụng và phiếu nhập Sell-in.",
    endpoint: "/api/dms/inventory/receipts", paginated: false, createLabel: "Tạo phiếu nhập",
    columns: [["source", "Nguồn"], ["sourceReference", "Mã tham chiếu"], ["status", "Trạng thái"], ["createdAt", "Ngày tạo"]],
    fields: [["distributorId", "Nhà phân phối", "select", true], ["warehouseId", "Kho", "select", true], ["source", "Nguồn", "select", true], ["sourceReference", "Mã tham chiếu", "text"], ["lineProductId", "Sản phẩm", "select", true], ["lineQuantity", "Số lượng", "number", true]],
    actions: ["detail", "post"]
  },
  visits: {
    title: "Kế hoạch viếng thăm", subtitle: "Lịch trình Weekly/Biweekly/Monthly và lượt viếng thăm thực tế.",
    endpoint: "/api/dms/visit-plans", paginated: false, createLabel: "Tạo kế hoạch",
    columns: [["frequencyType", "Chu kỳ"], ["visitsPerPeriod", "Số lượt"], ["preferredDays", "Ngày ưu tiên"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"], ["isActive", "Trạng thái"]],
    fields: [["outletId", "Điểm bán", "select", true], ["employeeId", "Nhân viên bán hàng", "select", true], ["frequencyType", "Chu kỳ", "select", true], ["visitsPerPeriod", "Số lượt/chu kỳ", "number", true], ["preferredDaysText", "Ngày ưu tiên", "text", true], ["effectiveFrom", "Ngày hiệu lực", "date", true], ["effectiveTo", "Ngày kết thúc", "date"]],
    actions: ["detail"]
  },
  employees: {
    title: "Nhân viên & KPI", subtitle: "Danh sách nhân viên đang hoạt động và kết quả chỉ tiêu.",
    endpoint: "/api/dms/employees", createLabel: "Thêm nhân viên", tabs: ["Nhân viên", "KPI"],
    columns: [["fullName", "Nhân viên"], ["employeeNumber", "Mã nhân viên"], ["dmsRole", "Vai trò"], ["businessChannel", "Kênh"]],
    fields: [
      ["employeeNumber", "Mã nhân viên", "text", true], ["fullName", "Họ và tên", "text", true],
      ["password", "Mật khẩu", "password", true], ["dmsRole", "Vai trò", "select", true],
      ["businessChannel", "Kênh", "select", true]
    ], actions: []
  },
  attendance: {
    title: "Chấm công", subtitle: "Tra cứu lịch sử và ghi nhận sự kiện chấm công.",
    endpoint: "/api/dms/attendance", createLabel: "Ghi nhận chấm công", paginated: false,
    columns: [["eventType", "Sự kiện"], ["occurredAt", "Thời gian"], ["latitude", "Vĩ độ"], ["longitude", "Kinh độ"]],
    fields: [
      ["employeeId", "Nhân viên", "select", true], ["eventType", "Loại sự kiện", "select", true],
      ["latitude", "Vĩ độ", "number"], ["longitude", "Kinh độ", "number"]
    ], actions: []
  },
  approvals: {
    title: "Phê duyệt", subtitle: "Xem yêu cầu và ra quyết định cho các mục đang chờ.",
    endpoint: "/api/approvals/requests", createLabel: "Tạo yêu cầu",
    columns: [["title", "Yêu cầu"], ["requestType", "Loại"], ["requesterName", "Người gửi"], ["amount", "Giá trị"], ["createdAt", "Ngày tạo"], ["status", "Trạng thái"]],
    fields: [
      ["title", "Tiêu đề", "text", true], ["requestType", "Loại yêu cầu", "text", true],
      ["amount", "Giá trị", "number"], ["payload", "Thông tin chi tiết", "textarea"]
    ], actions: ["detail", "decision"]
  },
  invoices: {
    title: "Hóa đơn điện tử", subtitle: "Quản lý bản ghi hóa đơn; trạng thái Draft/Pending không đồng nghĩa đã phát hành.",
    endpoint: "/api/invoices/electronic", createLabel: "Tạo hóa đơn nháp",
    columns: [["invoiceNumber", "Số hóa đơn"], ["buyerName", "Khách hàng"], ["buyerTaxCode", "Mã số thuế"], ["provider", "Nhà cung cấp"], ["total", "Tổng tiền"], ["status", "Trạng thái"]],
    fields: [
      ["buyerName", "Tên người mua", "text", true], ["buyerTaxCode", "Mã số thuế", "text"],
      ["buyerAddress", "Địa chỉ người mua", "text"], ["orderId", "Đơn hàng", "select"],
      ["provider", "Nhà cung cấp", "text"], ["total", "Tổng tiền", "number", true]
    ], actions: ["detail", "issue-disabled"]
  },
  posm: {
    title: "Phủ điểm bán / POSM", subtitle: "Theo dõi các vị trí lắp đặt. Bản đồ minh họa; dữ liệu tọa độ lấy từ API.",
    endpoint: "/api/dms/posm", createLabel: "Thêm vị trí",
    columns: [["outletName", "Điểm bán"], ["itemType", "Vật phẩm"], ["status", "Trạng thái"], ["latitude", "Vĩ độ"], ["longitude", "Kinh độ"], ["installedAt", "Ngày lắp"]],
    fields: [
      ["outletId", "Điểm bán", "select", true], ["itemType", "Loại vật phẩm", "text", true],
      ["status", "Trạng thái", "select"], ["latitude", "Vĩ độ", "number", true],
      ["longitude", "Kinh độ", "number", true], ["installedAt", "Ngày lắp", "date"], ["notes", "Ghi chú", "textarea"]
    ], actions: []
  },
  users: {
    title: "Người dùng", subtitle: "Tạo tài khoản mới. API hiện chưa hỗ trợ danh sách, sửa hoặc vô hiệu hóa người dùng.",
    endpoint: "/api/auth/users", createLabel: "Tạo người dùng", noList: true,
    columns: [], fields: [
      ["userName", "Tên đăng nhập", "text", true, "", "minlength=\"3\" maxlength=\"100\""],
      ["password", "Mật khẩu", "password", true, "", "minlength=\"12\" maxlength=\"256\""],
      ["role", "Vai trò", "select", true]
    ], actions: []
  },
  audit: {
    title: "Nhật ký kiểm toán", subtitle: "Theo dõi các thay đổi quan trọng trong hệ thống.",
    endpoint: "/api/audit", paginated: true, audit: true,
    columns: [["timestamp", "Thời gian"], ["entityType", "Loại đối tượng"], ["action", "Thao tác"], ["actor", "Người thực hiện"]],
    fields: [], actions: ["detail"]
  },
  communications: {
    title: "Truyền thông & tích hợp", subtitle: "Tin nhắn hiện chỉ được ghi nhận; hệ thống chưa gửi qua nhà cung cấp.",
    endpoint: "/api/communications/messages", createLabel: "Tạo bản ghi tin nhắn",
    columns: [["channel", "Kênh"], ["recipient", "Người nhận"], ["content", "Nội dung"], ["provider", "Nhà cung cấp"], ["status", "Trạng thái"]],
    fields: [
      ["channel", "Kênh (SMS / Zalo / Email)", "text", true], ["recipient", "Người nhận", "text", true],
      ["content", "Nội dung", "textarea", true], ["provider", "Nhà cung cấp", "text"]
    ], actions: [], tabs: ["Tin nhắn", "Nhật ký tích hợp"]
  }
};

const auditEntityTypes = {
  contacts: "Contact",
  leads: "Lead",
  distributors: "Distributor",
  territories: "Territory",
  outlets: "Outlet",
  sellin: "DmsOrder",
  sellout: "DmsOrder",
  inventory: "StockReceipt",
  visits: "OutletVisitPlan",
  employees: "Employee",
  attendance: "AttendanceRecord",
  posm: "PosmPlacement",
  approvals: "ApprovalRequest",
  invoices: "ElectronicInvoice",
  users: "UserAccount",
  communications: "OutboundMessage",
  audit: "AuditEntry"
};

const $ = (selector, root = document) => root.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function getValue(object, key) {
  if (!object || !key) return "";
  const candidates = [key, key.charAt(0).toUpperCase() + key.slice(1)];
  for (const candidate of candidates) {
    if (object[candidate] !== undefined && object[candidate] !== null) return object[candidate];
  }
  if (key === "contactName" && object.contact) return object.contact.name || object.contact.Name || "";
  if (key === "salespersonName" && object.salesperson) return object.salesperson.name || object.salesperson.Name || "";
  if (key === "requesterName" && object.requester) return object.requester.userName || object.requester.name || "";
  if (key === "employeeName" && object.employee) return object.employee.name || object.employee.Name || "";
  if (key === "managerName" && object.manager) return object.manager.name || object.manager.Name || "";
  if (key === "buyerName" && object.buyer) return object.buyer.name || "";
  if (key === "buyerTaxCode" && object.buyer) return object.buyer.taxCode || "";
  return "";
}

function formatValue(value, key = "") {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  if (/date|time|timestamp|createdAt|installedAt/i.test(key) && !Number.isNaN(Date.parse(value))) {
    return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  }
  if (/total|revenue|amount|target|sales/i.test(key) && typeof value === "number") {
    return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 2 }).format(value);
  }
  return String(value);
}

function normalizeArray(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.items)) return data.items;
  if (data && Array.isArray(data.data)) return data.data;
  return [];
}

async function api(path, options = {}) {
  const hadToken = Boolean(state.token);
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(path, { ...options, headers, body: options.body instanceof FormData ? options.body : options.body ? JSON.stringify(options.body) : undefined });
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
      showLogin("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    }
    const error = new Error(hadToken ? "Phiên đăng nhập đã hết hạn." : "Tên đăng nhập hoặc mật khẩu không chính xác.");
    error.status = 401;
    throw error;
  }
  if (!response.ok) {
    const message = data?.message || data?.title || (response.status === 403
      ? "Bạn không có quyền thực hiện thao tác này."
      : response.status === 404 ? "Không tìm thấy dữ liệu yêu cầu."
        : response.status === 409 ? "Dữ liệu đã thay đổi. Hãy tải lại và thử lại."
          : response.status === 400 ? "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại."
            : `API trả về lỗi ${response.status}.`);
    throw new Error(message);
  }
  return data;
}

function showLogin(message = "") {
  $("#login-screen").hidden = false;
  $("#app-shell").hidden = true;
  $("#login-error").textContent = message;
}

function showApp(user) {
  state.user = user || {};
  $("#login-screen").hidden = true;
  $("#app-shell").hidden = false;
  const name = state.user.userName || state.user.name || "Người dùng";
  const role = state.user.role || "Nhân viên";
  $("#user-name").textContent = name;
  $("#top-user-name").textContent = name;
  $("#user-role").textContent = role;
  $("#user-avatar").textContent = name.charAt(0).toUpperCase();
  $("#top-avatar").textContent = name.charAt(0).toUpperCase();
  $("#today-label").textContent = new Intl.DateTimeFormat("vi-VN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date());
  renderNavigation();
  renderPage();
}

function renderNavigation() {
  const isAdmin = String(state.user?.role || "").toLowerCase() === "admin";
  $("#navigation").innerHTML = navigationGroups.filter((group) => !group.adminOnly || isAdmin).map((group) => `
    ${group.label ? `<div class="nav-group-label">${escapeHtml(group.label)}</div>` : ""}
    ${group.items.map((item) => `<button class="nav-item ${state.page === item.id ? "active" : ""}" data-page="${item.id}" type="button"><span class="nav-icon" aria-hidden="true">${item.icon}</span><span>${escapeHtml(item.label)}</span></button>`).join("")}
  `).join("");
}

function setPage(id) {
  if (["users", "audit"].includes(id) && String(state.user?.role || "").toLowerCase() !== "admin") {
    return toast("Chỉ Admin mới có quyền truy cập mục này.", "error");
  }
  state.page = id;
  state.pageNumber = 1;
  state.search = "";
  state.status = "";
  state.filters = {};
  if (id === "employees") state.tab = "employees";
  if (id === "communications") state.tab = "messages";
  if (id === "territories") state.tab = "territories";
  if (id === "territories") state.territoryTab = "Vùng";
  renderNavigation();
  renderPage();
  closeMobileMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function pageHeading(title, subtitle, action = "") {
  return `<div class="page-heading"><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div><div class="heading-actions">${action}</div></div>`;
}

function renderPage() {
  const content = $("#page-content");
  if (state.page === "overview") return renderDashboard(content);
  if (state.page === "sales-report") return renderSalesReport(content);
  const config = pages[state.page];
  if (!config) return setPage("overview");
  const breadcrumb = navigationGroups.flatMap((group) => group.items).find((item) => item.id === state.page)?.label || config.title;
  $("#breadcrumbs").innerHTML = `Workspace <span>/</span> <strong>${escapeHtml(breadcrumb)}</strong>`;
  const canCreate = config.createLabel && !(state.page === "employees" && state.tab === "kpis") && !(state.page === "communications" && state.tab === "logs");
  const action = canCreate ? `<button class="button button-primary" data-action="create">＋ ${escapeHtml(config.createLabel)}</button>` : "";
  let tabs = [];
  if (state.page === "employees") {
    tabs = [{ label: "Nhân viên", value: "employees" }, { label: "KPI", value: "kpis" }];
  } else if (state.page === "communications") {
    tabs = [{ label: "Tin nhắn", value: "messages" }, { label: "Nhật ký tích hợp", value: "logs" }];
  } else if (state.page === "territories") {
    tabs = [
      { label: "Vùng", value: "Vùng" },
      { label: "Miền", value: "Miền" },
      { label: "Địa bàn", value: "Địa bàn" }
    ];
  }
  const tabMarkup = tabs.length ? `<div class="tab-bar">${tabs.map((tab) => {
    const active = state.page === "territories" ? state.territoryTab === tab.value : state.tab === tab.value;
    return `<button class="tab-button ${active ? "active" : ""}" data-tab="${tab.value}">${escapeHtml(tab.label)}</button>`;
  }).join("")}</div>` : "";
  content.innerHTML = `${pageHeading(config.title, config.subtitle, action)}${tabMarkup}<div id="data-region"></div>`;
  if (config.noList) {
    $("#data-region").innerHTML = `<div class="panel"><div class="empty-state"><div class="empty-icon">♧</div><strong>Tạo tài khoản người dùng</strong>API hiện hỗ trợ tạo tài khoản nhưng chưa hỗ trợ danh sách người dùng.<div style="margin-top:14px"><button class="button button-primary" data-action="create">＋ Tạo người dùng</button></div></div></div>`;
  } else {
    loadPageData();
  }
}

async function loadPageData() {
  const config = pages[state.page];
  const region = $("#data-region");
  if (!region || !config) return;
  region.innerHTML = `<div class="table-panel"><div class="loading-state"><div class="skeleton table-skeleton"></div><div class="skeleton table-skeleton"></div><div class="skeleton table-skeleton"></div></div></div>`;
  try {
    let path = config.endpoint;
    if (state.page === "sellin" || state.page === "sellout") {
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize), orderType: state.page === "sellin" ? "SellIn" : "SellOut" });
      if (state.status) params.set("orderStatus", state.status);
      path = `${config.endpoint}?${params}`;
    } else if (state.page === "communications" && state.tab === "logs") {
      path = "/api/communications/logs";
      if (state.status) path += `?integration=${encodeURIComponent(state.status)}`;
    } else if (state.page === "employees" && state.tab === "kpis") {
      const params = new URLSearchParams({
        from: state.filters?.from || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
        to: state.filters?.to || new Date().toISOString().slice(0, 10)
      });
      path = `/api/dms/reports/team-kpis?${params}`;
    } else if (state.page === "attendance") {
      const params = new URLSearchParams();
      params.set("from", state.filters?.from ? new Date(`${state.filters.from}T00:00:00`).toISOString() : new Date(Date.now() - 30 * 86400000).toISOString());
      params.set("to", state.filters?.to ? new Date(`${state.filters.to}T23:59:59`).toISOString() : new Date().toISOString());
      if (state.filters?.employeeId) params.set("employeeId", state.filters.employeeId);
      path += `?${params}`;
    } else if (config.paginated) {
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize) });
      if (state.page === "audit") {
        if (state.filters?.entityType) params.set("entityType", state.filters.entityType);
        if (state.filters?.actor) params.set("actor", state.filters.actor);
        if (state.filters?.from) params.set("from", state.filters.from);
        if (state.filters?.to) params.set("to", state.filters.to);
      }
      if (state.page === "approvals" && state.status) params.set("status", state.status);
      if (state.page === "posm" && state.status) params.set("status", state.status);
      path += `?${params}`;
    } else if (state.page === "approvals" && state.status) {
      path += `?status=${encodeURIComponent(state.status)}`;
    } else if (state.page === "posm" && state.status) {
      path += `?status=${encodeURIComponent(state.status)}`;
    }

    const data = await api(path);
    state.pageData = normalizeArray(data);
    if (state.page === "territories") {
      state.pageData = state.pageData.filter((item) => getValue(item, "level") === state.territoryTab);
    }
    state.total = Number(data?.total ?? state.pageData.length);
    if (state.page === "territories") {
      if (state.territoryTab === "Vùng") config.columns = [["name", "Tên vùng"], ["channel", "Kênh"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]];
      else if (state.territoryTab === "Miền") config.columns = [["name", "Tên miền"], ["channel", "Kênh"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]];
      else config.columns = [["name", "Tên địa bàn"], ["channel", "Kênh"], ["province", "Tỉnh/thành"], ["ward", "Phường/xã"], ["isActive", "Trạng thái"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]];
    } else if (state.page === "communications" && state.tab === "logs") config.columns = [["timestamp", "Thời gian"], ["integration", "Tích hợp"], ["action", "Thao tác"], ["status", "Trạng thái"], ["reference", "Mã tham chiếu"], ["summary", "Tóm tắt"]];
    else if (state.page === "employees" && state.tab === "kpis") config.columns = [["name", "Nhân viên"], ["team", "Nhóm"], ["target", "Chỉ tiêu"], ["sales", "Doanh số đạt"], ["completion", "Hoàn thành"]];
    else if (state.page === "communications") config.columns = [["channel", "Kênh"], ["recipient", "Người nhận"], ["content", "Nội dung"], ["provider", "Nhà cung cấp"], ["status", "Trạng thái"]];
    else if (state.page === "employees") config.columns = [["fullName", "Nhân viên"], ["employeeNumber", "Mã nhân viên"], ["dmsRole", "Vai trò"], ["businessChannel", "Kênh"]];
    if (state.page === "posm") renderPosm(region, config);
    else if (config.mode === "kanban") renderKanban(region, config, state.pageData);
    else renderTable(region, config, state.pageData);
  } catch (error) {
    region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(error.message)}<br><button class="button" data-action="retry">Thử tải lại</button></div></div>`;
  }
}

function renderTable(region, config, rows) {
  const filterable = ["approvals", "posm", "sellin", "sellout"].includes(state.page);
  const extraToolbar = state.page === "attendance"
    ? `<input class="filter-control" data-filter="employeeId" placeholder="Mã nhân viên" value="${escapeHtml(state.filters?.employeeId || "")}"><input class="filter-control" data-filter="from" type="date" aria-label="Từ ngày" value="${escapeHtml(state.filters?.from || "")}"><input class="filter-control" data-filter="to" type="date" aria-label="Đến ngày" value="${escapeHtml(state.filters?.to || "")}"><button class="button button-small" data-action="apply-attendance">Lọc</button>`
    : state.page === "audit"
    ? `<input class="filter-control" data-filter="entityType" placeholder="Loại đối tượng" value="${escapeHtml(state.filters?.entityType || "")}"><input class="filter-control" data-filter="actor" placeholder="Người thực hiện" value="${escapeHtml(state.filters?.actor || "")}"><input class="filter-control" data-filter="from" type="date" aria-label="Từ ngày" value="${escapeHtml(state.filters?.from || "")}"><input class="filter-control" data-filter="to" type="date" aria-label="Đến ngày" value="${escapeHtml(state.filters?.to || "")}"><button class="button button-small" data-action="apply-audit">Lọc</button>`
    : filterable ? `<select class="filter-control" id="status-filter" aria-label="Lọc trạng thái"><option value="">Tất cả trạng thái</option>${(state.page === "approvals" ? ["Pending", "Approved", "Rejected"] : state.page === "sellin" || state.page === "sellout" ? ["Draft", "Sent", "Sale", "Done", "Cancel"] : [...new Set(rows.map((item) => getValue(item, "status")).filter(Boolean))]).map((status) => `<option ${state.status === status ? "selected" : ""}>${escapeHtml(status)}</option>`).join("")}</select>` : "";
  const search = !["audit"].includes(state.page) ? `<input id="table-search" class="search-control" placeholder="Tìm trong dữ liệu đã tải..." value="${escapeHtml(state.search)}" aria-label="Tìm trong dữ liệu đã tải">` : "";
  const toolbar = `<div class="table-toolbar"><div class="toolbar-left">${search}${extraToolbar}</div><div class="toolbar-right"><span class="cell-secondary">${rows.length} bản ghi đã tải</span></div></div>`;
  let filtered = rows.filter((row) => {
    if (!state.search) return true;
    const text = JSON.stringify(row).toLocaleLowerCase("vi");
    return text.includes(state.search.toLocaleLowerCase("vi"));
  });
  const columns = config.columns || [];
  const tableRows = filtered.map((row) => {
    const id = getValue(row, "id") || getValue(row, "Id");
    const cells = columns.map(([key, label], index) => {
      let value = getValue(row, key);
      if (key === "changesJson" && typeof value === "string") {
        try {
          const parsed = JSON.parse(value);
          value = Object.entries(parsed)
            .filter(([field]) => !/(^id$|Id$|Idempotency|Code|CreatedAt|UpdatedAt)/i.test(field))
            .map(([field, fieldValue]) => `${field}: ${String(fieldValue ?? "—")}`)
            .join(", ");
        } catch {
          value = value.slice(0, 240);
        }
      }
      if (key === "payload" || key === "content" || key === "summary") value = String(value || "").slice(0, 100);
      const display = key === "status" ? statusBadge(value) : escapeHtml(formatValue(value, key));
      const first = index === 0 ? `<span class="cell-primary">${display}</span>` : display;
      return `<td data-label="${escapeHtml(label)}">${first}</td>`;
    }).join("");
    const actions = (config.actions || []).map((action) => {
      if (action === "issue-disabled") return `<button class="text-button" disabled title="Chưa tích hợp nhà cung cấp">Phát hành · Chưa khả dụng</button>`;
      const labels = { detail: "Chi tiết", edit: "Sửa", delete: "Xóa", confirm: "Gửi duyệt", post: "Ghi nhận kho", decision: "Quyết định" };
      return `<button class="text-button" data-row-action="${action}" data-id="${escapeHtml(id || "")}">${labels[action]}</button>`;
    }).join("");
    return `<tr data-row-id="${escapeHtml(id || "")}">${cells}${actions ? `<td data-label="Thao tác"><div class="table-actions">${actions}</div></td>` : ""}</tr>`;
  }).join("");
  const hasActions = (config.actions || []).length > 0;
  const header = `${columns.map(([, label]) => `<th>${escapeHtml(label)}</th>`).join("")}${hasActions ? "<th>Thao tác</th>" : ""}`;
  const empty = state.search ? "Không tìm thấy kết quả phù hợp." : "Chưa có dữ liệu. Bạn có thể tải lại hoặc tạo bản ghi mới.";
  const pagination = config.paginated ? `<div class="pagination"><span>Tổng ${state.total ?? rows.length} bản ghi · Trang ${state.pageNumber}</span><div class="pagination-controls"><button data-page-step="-1" aria-label="Trang trước" ${state.pageNumber <= 1 ? "disabled" : ""}>‹</button><button class="active">${state.pageNumber}</button><button data-page-step="1" aria-label="Trang sau" ${rows.length < state.pageSize ? "disabled" : ""}>›</button></div></div>` : "";
  region.innerHTML = `${toolbar}<div class="table-wrap ${window.innerWidth <= 620 ? "mobile-cards" : ""}"><table><thead><tr>${header}</tr></thead><tbody>${tableRows || `<tr><td colspan="${columns.length + Number(hasActions)}"><div class="empty-state"><div class="empty-icon">⌕</div><strong>${escapeHtml(empty)}</strong></div></td></tr>`}</tbody></table></div>${pagination}`;
  const searchInput = $("#table-search", region);
  searchInput?.addEventListener("input", (event) => {
    state.search = event.target.value;
    const cursor = event.target.selectionStart;
    renderTable(region, config, state.pageData);
    const next = $("#table-search", region);
    next?.focus();
    next?.setSelectionRange(cursor, cursor);
  });
}

function statusBadge(value) {
  const status = String(value || "Không rõ");
  const normalized = status.toLowerCase();
  let type = "badge-info";
  if (["approved", "confirmed", "active", "completed"].includes(normalized)) type = "badge-success";
  else if (["pending", "draft", "queued"].includes(normalized)) type = "badge-warning";
  else if (["rejected", "cancelled", "failed"].includes(normalized)) type = "badge-danger";
  return `<span class="badge ${type}">${escapeHtml(status)}</span>`;
}

function renderKanban(region, config, rows) {
  const stages = [...new Set(rows.map((row) => getValue(row, "stage") || "Chưa phân loại"))];
  const groups = stages.length ? stages : ["Chưa có cơ hội"];
  region.innerHTML = `<div class="table-toolbar"><div class="toolbar-left"><input id="table-search" class="search-control" placeholder="Tìm cơ hội..." value="${escapeHtml(state.search)}"></div><span class="cell-secondary">${rows.length} cơ hội · giai đoạn theo dữ liệu API</span></div><div class="kanban">${groups.map((stage) => {
    const group = rows.filter((row) => (getValue(row, "stage") || "Chưa phân loại") === stage).filter((row) => !state.search || JSON.stringify(row).toLowerCase().includes(state.search.toLowerCase()));
    return `<section class="kanban-column"><div class="kanban-head"><span>${escapeHtml(stage)}</span><span>${group.length}</span></div>${group.map((row) => `<article class="kanban-card"><strong>${escapeHtml(getValue(row, "title") || "Cơ hội")}</strong><small>${escapeHtml(getValue(row, "contactName") || "Chưa liên kết liên hệ")}</small><small>${escapeHtml(formatValue(getValue(row, "expectedRevenue"), "expectedRevenue"))} · ${escapeHtml(formatValue(getValue(row, "probability"), "probability"))}%</small><small>Phụ trách: ${escapeHtml(getValue(row, "assignedTo") || "—")}</small><div class="table-actions"><button class="text-button" data-row-action="edit" data-id="${escapeHtml(getValue(row, "id"))}">Sửa</button></div></article>`).join("")}</section>`;
  }).join("")}</div>`;
}

function renderPosm(region, config) {
  const rows = state.pageData;
  renderTable(region, config, rows);
  const mapWrap = document.createElement("div");
  mapWrap.className = "table-panel";
  mapWrap.style.marginBottom = "14px";
  mapWrap.innerHTML = `<div class="map-layout"><div class="map-placeholder"><div class="map-message">Vị trí hiển thị theo tọa độ trả về từ API. Bản đồ nền chỉ mang tính minh họa và không gửi dữ liệu tới dịch vụ bản đồ bên thứ ba.</div>${rows.slice(0, 12).map((row, i) => {
    const latitude = Number(getValue(row, "latitude"));
    const longitude = Number(getValue(row, "longitude"));
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return "";
    const left = 10 + ((Math.abs(longitude) * 13 + i * 19) % 80);
    const top = 10 + ((Math.abs(latitude) * 17 + i * 23) % 75);
    return `<span class="map-marker" style="left:${left}%;top:${top}%"><span>•</span></span>`;
  }).join("")}</div><aside class="map-side"><h3>Điểm bán (${rows.length})</h3>${rows.slice(0, 8).map((row) => `<div class="map-list-item"><strong>${escapeHtml(getValue(row, "outletName") || "Điểm bán")}</strong><small>${escapeHtml(getValue(row, "itemType") || "POSM")} · ${escapeHtml(getValue(row, "status") || "—")}</small></div>`).join("") || `<div class="empty-state">Chưa có vị trí POSM.</div>`}</aside></div>`;
  region.prepend(mapWrap);
}

async function renderDashboard(content) {
  $("#breadcrumbs").innerHTML = `Workspace <span>/</span> <strong>Tổng quan</strong>`;
  const week = getCurrentWeekRange();
  state.dashboardFrom = state.dashboardFrom || week.from;
  state.dashboardTo = state.dashboardTo || week.to;
  content.innerHTML = `${pageHeading("Tổng quan", "Chào mừng trở lại — tình hình kinh doanh theo khoảng thời gian đã chọn.")}
    <div class="panel dashboard-filter-panel">
      <div class="toolbar-left">
        <select id="dashboard-range" class="filter-control" aria-label="Khoảng thời gian">
          <option value="week" ${state.dashboardRange === "week" ? "selected" : ""}>Tuần hiện tại (Thứ 2 - Chủ nhật)</option>
          <option value="today" ${state.dashboardRange === "today" ? "selected" : ""}>Hôm nay</option>
          <option value="7" ${state.dashboardRange === "7" ? "selected" : ""}>7 ngày gần nhất</option>
          <option value="30" ${state.dashboardRange === "30" ? "selected" : ""}>30 ngày gần nhất</option>
          <option value="month" ${state.dashboardRange === "month" ? "selected" : ""}>Tháng hiện tại</option>
          <option value="custom" ${state.dashboardRange === "custom" ? "selected" : ""}>Tùy chọn</option>
        </select>
        <label class="field">Từ ngày<input id="dashboard-from" class="filter-control" type="date" value="${escapeHtml(state.dashboardFrom)}"></label>
        <label class="field">Đến ngày<input id="dashboard-to" class="filter-control" type="date" value="${escapeHtml(state.dashboardTo)}"></label>
        <button class="button button-primary" data-action="apply-dashboard">Áp dụng</button>
      </div>
    </div>
    <div class="stats-grid">${[0,1,2,3,4].map(() => `<div class="stat-card"><div class="skeleton" style="height:13px;width:62%"></div><div class="skeleton" style="height:27px;width:48%;margin-top:18px"></div><div class="skeleton" style="height:10px;width:72%;margin-top:8px"></div></div>`).join("")}</div>
    <div class="dashboard-grid">
      <section class="panel"><div class="panel-header"><div><h2>Giá trị đơn theo ngày</h2><div id="dashboard-chart-period" class="panel-subtitle"></div></div></div><div id="dashboard-chart" class="chart-area"><div class="loading-state">Đang tải báo cáo...</div></div><div class="chart-legend"><span class="legend-key"><span class="legend-dot"></span> Sell-out</span><span class="legend-key"><span class="legend-dot alt"></span> Sell-in</span></div></section>
      <section class="panel"><div class="panel-header"><div><h2>Cần xử lý</h2><div class="panel-subtitle">Các mục cần chú ý</div></div></div><div class="quick-list"><button class="quick-item" data-page="sellout"><span class="quick-icon">▤</span><span class="quick-copy"><strong>Đơn Sell-out</strong><small>Theo bộ lọc thời gian</small></span><span class="quick-count" id="pending-approval-count">—</span></button><button class="quick-item" data-page="sellin"><span class="quick-icon">▧</span><span class="quick-copy"><strong>Đơn Sell-in</strong><small>Theo bộ lọc thời gian</small></span><span class="quick-count" id="pending-invoice-count">—</span></button><button class="quick-item" data-page="visits"><span class="quick-icon">◷</span><span class="quick-copy"><strong>Kế hoạch viếng thăm</strong><small>Mở danh sách viếng thăm</small></span><span class="quick-count" id="open-lead-count">—</span></button></div></section>
    </div>`;
  $("#dashboard-range").addEventListener("change", (event) => applyDashboardPreset(event.target.value));
  $("#dashboard-from").addEventListener("change", () => { state.dashboardRange = "custom"; $("#dashboard-range").value = "custom"; });
  $("#dashboard-to").addEventListener("change", () => { state.dashboardRange = "custom"; $("#dashboard-range").value = "custom"; });
  try {
    const overview = await api("/api/dms/reports/overview");
    await loadDashboardReports();
    $("#pending-approval-count").textContent = formatValue(getValue(state.dashboardStats || {}, "selloutCount"));
    $("#pending-invoice-count").textContent = formatValue(getValue(state.dashboardStats || {}, "sellinCount"));
    $("#open-lead-count").textContent = formatValue(overview.fieldVisits30Days);
  } catch (error) {
    $(".stats-grid", content).innerHTML = `<div class="error-state" style="grid-column:1/-1">${escapeHtml(error.message)}<button class="button" data-action="retry">Thử tải lại</button></div>`;
    $("#dashboard-chart").innerHTML = `<div class="error-state">${escapeHtml(error.message)}</div>`;
  }
}

async function loadDashboardReports(days) {
  const from = state.dashboardFrom;
  const to = state.dashboardTo;
  if (!isValidDateRange(from, to, 366)) {
    $("#dashboard-chart").innerHTML = `<div class="error-state">Khoảng thời gian không hợp lệ. Từ ngày không được sau đến ngày và không vượt quá 366 ngày.</div>`;
    return;
  }
  const paramsFrom = new Date(`${from}T00:00:00+07:00`).toISOString();
  const paramsTo = new Date(`${to}T23:59:59.999+07:00`).toISOString();
  $("#dashboard-chart").innerHTML = `<div class="loading-state">Đang tải dữ liệu đã lọc...</div>`;
  $("#dashboard-chart-period").textContent = `Từ ${formatDateDisplay(from)} đến ${formatDateDisplay(to)} · Thứ 2 đến Chủ nhật áp dụng cho tuần`;
  try {
    const [sellIn, sellOut] = await Promise.all([
      fetchAllFilteredOrders("SellIn", paramsFrom, paramsTo),
      fetchAllFilteredOrders("SellOut", paramsFrom, paramsTo)
    ]);
    const sellInValue = sellIn.reduce((sum, order) => sum + Number(getValue(order, "total") || 0), 0);
    const sellOutValue = sellOut.reduce((sum, order) => sum + Number(getValue(order, "total") || 0), 0);
    const sellOutPending = sellOut.filter((order) => getValue(order, "reviewStatus") === "PendingReview").length;
    state.dashboardStats = { sellinCount: sellIn.length, selloutCount: sellOut.length };
    const stats = [
      ["Giá trị Sell-out", sellOutValue, "▤", "orange", `${sellOut.length} đơn trong kỳ`],
      ["Giá trị Sell-in", sellInValue, "▧", "green", `${sellIn.length} đơn trong kỳ`],
      ["Tổng đơn", sellIn.length + sellOut.length, "▥", "", "Sell-in + Sell-out"],
      ["Chờ duyệt", sellOutPending, "✓", "pink", "Sell-out chờ duyệt"],
      ["Khoảng lọc", `${diffDays(from, to) + 1} ngày`, "◷", "", `${formatDateDisplay(from)} – ${formatDateDisplay(to)} `]
    ];
    $(".stats-grid").innerHTML = stats.map(([label, value, icon, color, note]) => `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon ${color}">${icon}</span></div><div class="stat-number">${escapeHtml(typeof value === "number" && /Giá trị/.test(label) ? formatValue(value, "total") : String(value))}</div><div class="stat-note">${note}</div></article>`).join("");
    $("#pending-approval-count").textContent = formatValue(sellOut.length);
    $("#pending-invoice-count").textContent = formatValue(sellIn.length);
    renderSalesChart($("#dashboard-chart"), { from, to, sellIn, sellOut });
  } catch (error) {
    $(".stats-grid").innerHTML = `<div class="error-state" style="grid-column:1/-1">${escapeHtml(error.message)}</div>`;
    $("#dashboard-chart").innerHTML = `<div class="error-state">${escapeHtml(error.message)}<br><button class="button" data-action="apply-dashboard">Thử lại</button></div>`;
  }
}

function formatDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getCurrentWeekRange() {
  const now = new Date();
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { from: formatDateInput(monday), to: formatDateInput(sunday) };
}

function isValidDateRange(from, to, maxDays = 366) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "")) return false;
  const start = new Date(`${from}T00:00:00+07:00`);
  const end = new Date(`${to}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return false;
  return diffDays(from, to) + 1 <= maxDays;
}

function diffDays(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.floor((end - start) / 86400000);
}

function formatDateDisplay(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

async function fetchAllFilteredOrders(orderType, from, to) {
  const items = [];
  for (let page = 1; page <= 50; page += 1) {
    const params = new URLSearchParams({ orderType, from, to, page: String(page), pageSize: "200" });
    const data = await api(`/api/dms/orders?${params}`);
    const pageItems = normalizeArray(data);
    items.push(...pageItems);
    const total = Number(data?.total ?? pageItems.length);
    if (items.length >= total || pageItems.length === 0 || pageItems.length < 200) break;
  }
  return items;
}

function applyDashboardPreset(preset) {
  const now = new Date();
  const today = formatDateInput(now);
  if (preset === "week") {
    const week = getCurrentWeekRange();
    state.dashboardFrom = week.from;
    state.dashboardTo = week.to;
  } else if (preset === "today") {
    state.dashboardFrom = today;
    state.dashboardTo = today;
  } else if (preset === "7" || preset === "30") {
    const days = Number(preset);
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
    state.dashboardFrom = formatDateInput(from);
    state.dashboardTo = today;
  } else if (preset === "month") {
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    state.dashboardFrom = formatDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
    state.dashboardTo = formatDateInput(last);
  } else {
    state.dashboardRange = "custom";
  }
  if (preset !== "custom") {
    state.dashboardRange = preset;
    $("#dashboard-from").value = state.dashboardFrom;
    $("#dashboard-to").value = state.dashboardTo;
  }
}

function renderSalesChart(container, data) {
  if (!container) return;
  const { from, to, sellIn, sellOut } = data;
  const dayCount = diffDays(from, to) + 1;
  const sellInByDay = {};
  const sellOutByDay = {};
  for (const order of sellIn) {
    const date = vietnamDateKey(getValue(order, "createdAt"));
    if (!date) continue;
    sellInByDay[date] = (sellInByDay[date] || 0) + Number(getValue(order, "total") || 0);
  }
  for (const order of sellOut) {
    const date = vietnamDateKey(getValue(order, "createdAt"));
    if (!date) continue;
    sellOutByDay[date] = (sellOutByDay[date] || 0) + Number(getValue(order, "total") || 0);
  }
  const buckets = [];
  for (let index = 0; index < dayCount; index += 1) {
    const date = new Date(`${from}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    buckets.push({ key, sellIn: sellInByDay[key] || 0, sellOut: sellOutByDay[key] || 0 });
  }
  if (!buckets.length) {
    container.innerHTML = `<div class="empty-state"><strong>Không có dữ liệu trong khoảng lọc.</strong></div>`;
    return;
  }
  const max = Math.max(1, ...buckets.map((item) => Math.max(item.sellIn, item.sellOut)));
  const makePoints = (key) => buckets.map((item, index) => {
    const x = buckets.length === 1 ? 50 : 2 + (index / (buckets.length - 1)) * 96;
    const y = 93 - (item[key] / max) * 76;
    return `${x},${y}`;
  }).join(" ");
  const sellOutPoints = makePoints("sellOut");
  const sellInPoints = makePoints("sellIn");
  const labelIndexes = [...new Set([0, Math.floor((buckets.length - 1) / 2), buckets.length - 1])];
  container.innerHTML = `<div class="chart-y-labels"><span>${escapeHtml(formatValue(max, "total"))}</span><span>${escapeHtml(formatValue(max * .5, "total"))}</span><span>0 ₫</span></div><div class="chart-grid"><span></span><span></span><span></span></div><svg class="chart-svg" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Biểu đồ giá trị Sell-in và Sell-out"><polyline points="${sellOutPoints}" fill="none" stroke="#5578e6" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${sellInPoints}" fill="none" stroke="#55c5a5" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg><div class="chart-x-labels">${labelIndexes.map((index) => `<span>${escapeHtml(formatDateDisplay(buckets[index].key))}</span>`).join("")}</div>`;
}

function vietnamDateKey(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const result = {};
  parts.forEach((part) => { if (part.type !== "literal") result[part.type] = part.value; });
  return `${result.year}-${result.month}-${result.day}`;
}

async function renderSalesReport(content) {
  $("#breadcrumbs").innerHTML = `Workspace <span>/</span> <strong>Báo cáo bán hàng</strong>`;
  content.innerHTML = `${pageHeading("Báo cáo bán hàng", "Phân tích giá trị và số lượng đơn theo trạng thái, kênh.")}<div class="table-panel"><div class="table-toolbar"><div class="toolbar-left"><label class="field">Từ ngày<input id="sales-from" class="filter-control" type="date"></label><label class="field">Đến ngày<input id="sales-to" class="filter-control" type="date"></label><button class="button button-primary" data-action="load-sales">Xem báo cáo</button></div></div><div id="sales-report-data"><div class="loading-state">Đang tải...</div></div></div>`;
  const today = new Date();
  const prior = new Date(Date.now() - 30 * 86400000);
  $("#sales-to").value = today.toISOString().slice(0, 10);
  $("#sales-from").value = prior.toISOString().slice(0, 10);
  await loadSalesReport();
}

async function loadSalesReport() {
  const region = $("#sales-report-data");
  if (!region) return;
  const from = $("#sales-from").value;
  const to = $("#sales-to").value;
  if (!isValidDateRange(from, to, 366)) {
    region.innerHTML = `<div class="error-state">Khoảng thời gian không hợp lệ. Từ ngày không được sau đến ngày và không vượt quá 366 ngày.</div>`;
    return;
  }
  region.innerHTML = `<div class="loading-state">Đang tải...</div>`;
  try {
    const result = await api(`/api/dms/reports/sales-out-grid?${new URLSearchParams({ from, to })}`);
    const rows = normalizeArray(result.rows || result.Rows || []);
    region.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Ngày</th><th>SR</th><th>Vai trò</th><th>Số đơn</th><th>Giá trị đặt</th><th>Giá trị giao</th><th>Còn lại</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${escapeHtml(getValue(row, "date"))}</td><td>${escapeHtml(getValue(row, "employeeName") || "—")}</td><td>${escapeHtml(getValue(row, "role") || "—")}</td><td>${escapeHtml(formatValue(getValue(row, "orderCount")))}</td><td>${escapeHtml(formatValue(getValue(row, "orderedValue"), "total"))}</td><td>${escapeHtml(formatValue(getValue(row, "deliveredValue"), "total"))}</td><td>${escapeHtml(formatValue(getValue(row, "outstandingValue"), "total"))}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state"><strong>Không có dữ liệu trong khoảng thời gian này.</strong></div>`;
  } catch (error) {
    region.innerHTML = `<div class="error-state">${escapeHtml(error.message)}<br><button class="button" data-action="load-sales">Thử tải lại</button></div>`;
  }
}

async function getSelectOptions(key) {
  try {
    if (key === "distributorId") {
      const data = await api("/api/dms/distributors");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: getValue(item, "name") || getValue(item, "code") }));
    }
    if (key === "territoryId") {
      const data = await api("/api/dms/territories");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: getValue(item, "name") || getValue(item, "code") }));
    }
    if (key === "parentId") {
      const data = await api("/api/dms/territories");
      const parentLevel = state.territoryTab === "Miền" ? "Vùng" : "Miền";
      return normalizeArray(data).map((item) => ({
        value: getValue(item, "id"),
        label: `${getValue(item, "level") || ""} · ${getValue(item, "name") || getValue(item, "code")}`
      })).filter((option) => {
        const item = normalizeArray(data).find((entry) => getValue(entry, "id") === option.value);
        return getValue(item, "level") === parentLevel;
      });
    }
    if (key === "brandId") {
      const data = await api("/api/dms/brands");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: getValue(item, "name") || getValue(item, "code") }));
    }
    if (key === "provinceCode") {
      const data = await api("/api/dms/master/provinces");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "code"), label: getValue(item, "name") }));
    }
    if (key === "wardCode") {
      const provinceCode = $("#record-form [name='provinceCode']")?.value;
      if (!provinceCode) return [];
      const data = await api(`/api/dms/master/wards?provinceCode=${encodeURIComponent(provinceCode)}`);
      return normalizeArray(data).map((item) => ({ value: getValue(item, "code"), label: getValue(item, "name") }));
    }
    if (key === "salesRepresentativeId" || key === "employeeId" || key === "managerId") {
      const data = await api("/api/dms/employees");
      return normalizeArray(data)
        .filter((item) => key !== "salesRepresentativeId" || getValue(item, "dmsRole") === "SR")
        .filter((item) => key !== "employeeId" || getValue(item, "dmsRole") === "SR")
        .filter((item) => key !== "managerId" || ["RSM", "ASM", "SS"].includes(getValue(item, "dmsRole")))
        .map((item) => ({ value: getValue(item, "id"), label: getValue(item, "fullName") || getValue(item, "name") }));
    }
    if (key === "outletId") {
      const data = await api("/api/dms/outlets?page=1&pageSize=200");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: getValue(item, "name") || getValue(item, "code") }));
    }
    if (key === "lineProductId") {
      const orderType = state.page === "sellin" ? "SellIn" : state.page === "sellout" ? "SellOut" : "";
      const data = await api(orderType ? `/api/dms/products?orderType=${orderType}` : "/api/dms/products");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: `${getValue(item, "name")} (${getValue(item, "sku")})` }));
    }
    if (key === "warehouseId") {
      const distributors = await api("/api/dms/distributors");
      const first = normalizeArray(distributors)[0];
      if (!first) return [];
      const data = await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(getValue(first, "id"))}`);
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: getValue(item, "name") || getValue(item, "code") }));
    }
    if (key === "contactId") {
      const data = await api("/api/crm/contacts?page=1&pageSize=200");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: getValue(item, "name") }));
    }
    if (key === "orderId") {
      const data = await api("/api/dms/orders?page=1&pageSize=200");
      return normalizeArray(data).map((item) => ({ value: getValue(item, "id"), label: getValue(item, "orderNumber") }));
    }
  } catch (error) {
    toast(error.message, "error");
  }
  return [];
}

async function openForm(id = "", row = null) {
  const config = pages[state.page];
  if (!config) return;
  const isEdit = Boolean(id);
  if (isEdit && !["contacts", "leads", "territories"].includes(state.page)) return toast("API chưa hỗ trợ chỉnh sửa dữ liệu này.", "error");
  if (state.page === "users" && isEdit) return;
  let fields = config.fields.filter((field) => field[2] !== "hint");
  if (state.page === "territories") {
    const level = state.territoryTab;
    if (level === "Vùng") {
      fields = [
        ["name", "Tên vùng", "text", true], ["channel", "Kênh", "select", true],
        ["brandId", "Thương hiệu (MT)", "select"], ["managerId", "Nhân viên quản lý vùng", "select", true],
        ["isActive", "Trạng thái", "select", true], ["effectiveFrom", "Ngày áp dụng", "date", true],
        ["effectiveTo", "Ngày kết thúc", "date"]
      ];
    } else if (level === "Miền") {
      fields = [
        ["name", "Tên miền", "text", true], ["parentId", "Vùng", "select", true],
        ["managerId", "Nhân viên quản lý miền", "select", true],
        ["isActive", "Trạng thái", "select", true], ["effectiveFrom", "Ngày áp dụng", "date", true],
        ["effectiveTo", "Ngày kết thúc", "date"]
      ];
    } else {
      fields = [
        ["name", "Tên địa bàn", "text", true], ["parentId", "Miền", "select", true],
        ["distributorId", "Nhà phân phối", "select", true],
        ["provinceCode", "Tỉnh/thành", "select", true], ["wardCode", "Phường/xã", "select"],
        ["isActive", "Trạng thái", "select", true], ["effectiveFrom", "Ngày áp dụng", "date", true],
        ["effectiveTo", "Ngày kết thúc", "date"]
      ];
    }
  }
  const formFields = (await Promise.all(fields.map(async ([key, label, type, required, size, attributes]) => {
    const value = getValue(row, key);
    if (type === "select") {
      let options = await getSelectOptions(key);
      if (key === "stage") options = ["New", "Qualified", "Proposal", "Negotiation", "Won", "Lost"].map((item) => ({ value: item, label: item }));
      if (key === "dmsRole") options = ["RSM", "ASM", "SS", "SR"].map((item) => ({ value: item, label: item }));
      if (key === "businessChannel") options = ["GT", "MT"].map((item) => ({ value: item, label: item }));
      if (key === "frequencyType") options = ["Weekly", "Biweekly", "Monthly"].map((item) => ({ value: item, label: item }));
      if (key === "source") options = ["Manual", "Api"].map((item) => ({ value: item, label: item }));
      if (key === "eventType") options = ["OfficeCheckIn", "OfficeCheckOut"].map((item) => ({ value: item, label: item }));
      if (key === "status" && state.page === "posm") options = ["Planned", "Installed", "Removed"].map((item) => ({ value: item, label: item }));
      if (key === "status" && state.page === "inventory") options = ["Draft", "Posted"].map((item) => ({ value: item, label: item }));
      if (key === "status" && state.page === "distributors") options = ["Active", "Inactive"].map((item) => ({ value: item, label: item }));
      if (key === "status" && state.page === "outlets") options = ["Active", "Inactive"].map((item) => ({ value: item, label: item }));
      if (key === "outletType") options = ["Retail", "ModernTrade", "Wholesale", "Pharmacy", "Restaurant", "Other"].map((item) => ({ value: item, label: item }));
      if (key === "role") options = ["User", "DmsManager"].map((item) => ({ value: item, label: item }));
      if (key === "level") options = ["Vùng", "Miền", "Địa bàn"].map((item) => ({ value: item, label: item }));
      if (key === "channel") options = ["GT", "MT"].map((item) => ({ value: item, label: item }));
      if (key === "isActive") options = [{ value: "true", label: "Đang bật" }, { value: "false", label: "Đã tắt" }];
      if (key === "country") options = [{ value: "Việt Nam", label: "Việt Nam" }];
      if (key === "province" || key === "city") options = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Cần Thơ", "Hải Phòng", "Huế", "An Giang", "Đồng Nai", "Long An", "Bình Dương", "Cà Mau", "Khánh Hòa"].map((item) => ({ value: item, label: item }));
      if (key === "district") options = ["Quận 1", "Quận 3", "Quận 7", "Thành phố Thủ Đức", "Quận Ba Đình", "Quận Hoàn Kiếm", "TP. Thuận An", "TP. Biên Hòa", "Thành phố Ninh Kiều"].map((item) => ({ value: item, label: item }));
      if (key === "ward") options = ["Phường Bến Nghé", "Phường Đa Kao", "Phường Tân Phú", "Phường Phú Mỹ", "Phường Hàng Bạc", "Phường Tràng Tiền", "Phường An Khánh"].map((item) => ({ value: item, label: item }));
      return `<label class="field ${size === "full" ? "full" : ""}">${escapeHtml(label)}${required ? " *" : ""}<select name="${escapeHtml(key)}" ${required ? "required" : ""}><option value="">Chọn ${escapeHtml(label.toLocaleLowerCase("vi"))}</option>${options.map((option) => `<option value="${escapeHtml(option.value)}" ${String(value) === String(option.value) ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label>`;
    }
    if (type === "textarea") {
      const defaultValue = key === "itemsText" && value === "" ? "" : typeof value === "object" ? JSON.stringify(value, null, 2) : value;
      return `<label class="field ${size === "full" ? "full" : ""}">${escapeHtml(label)}${required ? " *" : ""}<textarea name="${escapeHtml(key)}" ${required ? "required" : ""} placeholder="${key === "itemsText" ? "Sản phẩm A | SP01 | 2 | 120000" : "Nhập nội dung"}">${escapeHtml(defaultValue)}</textarea></label>`;
    }
    return `<label class="field ${size === "full" ? "full" : ""}">${escapeHtml(label)}${required ? " *" : ""}<input name="${escapeHtml(key)}" type="${type}" value="${escapeHtml(value)}" ${required ? "required" : ""} ${attributes || ""} ${type === "number" ? 'step="any"' : ""}></label>`;
  }))).join("");
  const note = state.page === "sellin" ? "Đơn Sell-in sẽ được tạo ở trạng thái Draft." :
    state.page === "sellout" ? "Đơn Sell-out sẽ được tạo ở trạng thái Draft. Khi gửi duyệt, hệ thống giữ tồn khả dụng." :
    state.page === "communications" ? "Thao tác này chỉ ghi nhận tin nhắn, chưa gửi qua nhà cung cấp." :
      state.page === "invoices" ? "Bản ghi được tạo ở trạng thái Draft. Phát hành hóa đơn hiện chưa khả dụng." :
        state.page === "approvals" ? "Người yêu cầu sẽ được gắn theo danh tính đăng nhập hiện tại." : "";
  showModal(isEdit ? "Chỉnh sửa bản ghi" : config.createLabel || "Tạo bản ghi", note, `<form id="record-form"><div class="form-grid">${formFields}</div><div class="form-error" id="modal-error" role="alert"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
  const provinceSelect = $("#record-form [name='provinceCode']");
  const wardSelect = $("#record-form [name='wardCode']");
  if (provinceSelect && wardSelect) {
    provinceSelect.addEventListener("change", async () => {
      const provinceCode = provinceSelect.value;
      wardSelect.innerHTML = `<option value="">Chọn phường/xã</option>`;
      if (!provinceCode) return;
      try {
        const data = await api(`/api/dms/master/wards?provinceCode=${encodeURIComponent(provinceCode)}`);
        wardSelect.innerHTML = `<option value="">Chọn phường/xã</option>${normalizeArray(data).map((item) => `<option value="${escapeHtml(getValue(item, "code"))}">${escapeHtml(getValue(item, "name"))}</option>`).join("")}`;
      } catch (error) {
        $("#modal-error").textContent = error.message;
      }
    });
  }
  const channelSelect = $("#record-form [name='channel']");
  const brandSelect = $("#record-form [name='brandId']");
  if (channelSelect && brandSelect) {
    const syncBrand = () => {
      const isMt = channelSelect.value === "MT";
      brandSelect.disabled = !isMt;
      brandSelect.required = isMt;
      if (!isMt) brandSelect.value = "";
    };
    channelSelect.addEventListener("change", syncBrand);
    syncBrand();
  }
  const distributorSelect = $("#record-form [name='distributorId']");
  if (distributorSelect) {
    distributorSelect.addEventListener("change", async () => {
      const distributorId = distributorSelect.value;
      if (!distributorId) return;
      if (state.page === "inventory") {
        const warehouseSelect = $("#record-form [name='warehouseId']");
        if (warehouseSelect) {
          try {
            const data = await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(distributorId)}`);
            warehouseSelect.innerHTML = `<option value="">Chọn kho</option>${normalizeArray(data).map((item) => `<option value="${escapeHtml(getValue(item, "id"))}">${escapeHtml(getValue(item, "name") || getValue(item, "code"))}</option>`).join("")}`;
          } catch (error) {
            $("#modal-error").textContent = error.message;
          }
        }
      }
      if (state.page === "sellout" || state.page === "outlets") {
        const outletSelect = $("#record-form [name='outletId']");
        if (outletSelect) {
          try {
            const data = await api(`/api/dms/outlets?distributorId=${encodeURIComponent(distributorId)}&page=1&pageSize=200`);
            outletSelect.innerHTML = `<option value="">Chọn điểm bán</option>${normalizeArray(data).map((item) => `<option value="${escapeHtml(getValue(item, "id"))}">${escapeHtml(getValue(item, "name") || getValue(item, "code"))}</option>`).join("")}`;
          } catch (error) {
            $("#modal-error").textContent = error.message;
          }
        }
      }
    });
  }
  $("#record-form").addEventListener("submit", (event) => submitRecord(event, id, row));
}

function buildPayload(form, row) {
  const values = new FormData(form);
  const payload = {};
  for (const [key, raw] of values.entries()) {
    if (!key) continue;
    if (key === "lineProductId") continue;
    if (key === "lineQuantity") continue;
    if (key === "itemsText") {
      payload.lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
        const [productId, quantity] = line.split("|").map((part) => part.trim());
        return { productId, quantity: Number(quantity) };
      });
      continue;
    }
    if (key === "linesText") {
      payload.lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
        const [productId, quantity] = line.split("|").map((part) => part.trim());
        return { productId, quantity: Number(quantity) };
      });
      continue;
    }
    if (key === "preferredDaysText") {
      payload.preferredDays = raw.split(",").map((day) => Number(day.trim())).filter(Number.isFinite);
      continue;
    }
    if (raw === "") continue;
    if (key === "isActive") payload[key] = raw === "true";
    else if (key === "wardCode") {
      const selected = form.elements[key]?.selectedOptions?.[0];
      payload.ward = selected?.text && selected.value ? selected.text : "";
      continue;
    }
    else if (key === "provinceCode") {
      payload[key] = raw;
      const selected = form.elements[key]?.selectedOptions?.[0];
      payload.province = selected?.text || "";
      payload.city = selected?.text || "";
      continue;
    }
    else if (form.elements[key]?.type === "number") payload[key] = Number(raw);
    else if (key === "payload") {
      try { payload[key] = JSON.parse(raw); } catch { payload[key] = { description: raw }; }
    } else payload[key] = raw;
  }
  if (["sellin", "sellout", "inventory"].includes(state.page)) {
    const productId = form.elements.lineProductId?.value;
    const quantity = Number(form.elements.lineQuantity?.value);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Vui lòng chọn sản phẩm và nhập số lượng lớn hơn 0.");
    }
    payload.lines = [{ productId, quantity }];
  }
  if (state.page === "sellin") payload.orderType = "SellIn";
  if (state.page === "sellout") payload.orderType = "SellOut";
  if (state.page === "territories") payload.level = state.territoryTab;
  if (state.page === "contacts") {
    const hasLat = payload.latitude !== undefined && payload.latitude !== "";
    const hasLng = payload.longitude !== undefined && payload.longitude !== "";
    if (hasLat !== hasLng) throw new Error("Cần nhập cả vĩ độ và kinh độ.");
    if (hasLat && (payload.latitude < -90 || payload.latitude > 90 || payload.longitude < -180 || payload.longitude > 180)) throw new Error("Tọa độ nằm ngoài miền hợp lệ.");
  }
  if (state.page === "posm" && (payload.latitude < -90 || payload.latitude > 90 || payload.longitude < -180 || payload.longitude > 180)) throw new Error("Tọa độ nằm ngoài miền hợp lệ.");
  if (state.page === "attendance") {
    payload.timestamp = new Date().toISOString();
    if (payload.latitude === undefined || payload.longitude === undefined) {
      delete payload.latitude;
      delete payload.longitude;
    }
  }
  return payload;
}

async function submitRecord(event, id, row) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("button[type=submit]", form);
  const errorRegion = $("#modal-error", form);
  button.disabled = true;
  button.textContent = "Đang lưu...";
  errorRegion.textContent = "";
  try {
    const payload = buildPayload(form, row);
    const config = pages[state.page];
    const endpoint = id ? `${config.endpoint}/${encodeURIComponent(id)}` : config.endpoint;
    const employeeResult = state.page === "employees" && !id
      ? await api(endpoint, { method: "POST", body: payload })
      : await api(endpoint, { method: id ? "PUT" : "POST", body: payload });
    if (state.page === "employees" && !id) {
      const password = payload.password;
      await api("/api/auth/users", {
        method: "POST",
        body: {
          userName: payload.employeeNumber,
          password,
          role: "DmsManager",
          employeeId: getValue(employeeResult, "id")
        }
      });
    }
    closeModal();
    toast(id ? "Cập nhật thành công." : "Đã lưu thành công.", "success");
    if (state.page === "users") {
      renderPage();
    } else if (state.page === "overview") renderPage();
    else loadPageData();
  } catch (error) {
    errorRegion.textContent = error.message;
    button.disabled = false;
    button.textContent = "Lưu";
  }
}

function showModal(title, note, body) {
  $("#modal-root").innerHTML = `<div class="modal-backdrop" data-action="backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><h2 id="modal-title">${escapeHtml(title)}</h2>${note ? `<p>${escapeHtml(note)}</p>` : ""}</div><button class="icon-button" data-action="close-modal" aria-label="Đóng">×</button></header><div class="modal-body">${body}</div></section></div>`;
}

function closeModal() { $("#modal-root").innerHTML = ""; }

async function showDetails(id) {
  const config = pages[state.page];
  if (!config || !id) return;
  const url = ["audit", "leads"].includes(state.page) ? null : `${config.endpoint}/${encodeURIComponent(id)}`;
  if (!url) {
    const row = state.pageData.find((item) => String(getValue(item, "id")) === String(id));
    if (row) return await showRecordDetails(row);
    return toast("API chưa hỗ trợ xem chi tiết mục này.", "error");
  }
  showModal("Đang tải chi tiết", "", `<div class="loading-state">Đang tải dữ liệu...</div>`);
  try {
    const record = await api(url);
    await showRecordDetails(record?.item || record);
  } catch (error) {
    showModal("Không thể tải chi tiết", "", `<div class="error-state">${escapeHtml(error.message)}<div class="modal-actions"><button class="button" data-action="close-modal">Đóng</button></div></div>`);
  }
}

async function showRecordDetails(row) {
  const content = Object.entries(row || {}).filter(([key, value]) => {
    if (value === null || value === undefined) return false;
    const normalizedKey = key.toLocaleLowerCase("en");
    return !/(^|[A-Za-z])(id)$|ids$|^id$|idempotency/i.test(normalizedKey);
  }).map(([key, value]) => {
    const display = typeof value === "object" ? `<pre style="max-height:180px;overflow:auto;white-space:pre-wrap;font-size:10px">${escapeHtml(JSON.stringify(value, null, 2))}</pre>` : escapeHtml(formatValue(value, key));
    return `<div class="detail-item"><small>${escapeHtml(key.replace(/([A-Z])/g, " $1"))}</small><strong>${display}</strong></div>`;
  }).join("");
  const decisions = Array.isArray(row.history) ? `<div class="panel-header" style="margin:18px 0 10px"><h2>Lịch sử quyết định</h2></div>${row.history.map((item) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(item.actor || "Người dùng")} · ${escapeHtml(item.decision || "")}</strong><small>${escapeHtml(item.comment || "")} · ${escapeHtml(formatValue(item.timestamp, "timestamp"))}</small></div>`).join("")}` : "";
  let history = "";
  const recordId = getValue(row, "id");
  const entityType = auditEntityTypes[state.page];
  if (recordId && entityType) {
    try {
      const auditData = await api(`/api/audit?entityType=${encodeURIComponent(entityType)}&page=1&pageSize=200`);
      const entries = normalizeArray(auditData).filter((item) =>
        String(getValue(item, "entityId")) === String(recordId));
      history = entries.length
        ? `<div class="panel-header" style="margin:18px 0 10px"><h2>Lịch sử thay đổi</h2></div>${entries.map((item) => {
            let changes = "";
            const raw = getValue(item, "changesJson");
            if (raw) {
              try {
                const parsed = JSON.parse(raw);
                changes = Object.entries(parsed)
                  .filter(([key]) => !/(^id$|Id$|Idempotency|Code|CreatedAt|UpdatedAt)/i.test(key))
                  .map(([key, value]) => `${key}: ${String(value ?? "—")}`)
                  .join("<br>");
              } catch {
                changes = String(raw).slice(0, 300);
              }
            }
            return `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(getValue(item, "action") || "Thay đổi")} · ${escapeHtml(getValue(item, "actor") || "Hệ thống")}</strong><small>${escapeHtml(formatValue(getValue(item, "occurredAt"), "occurredAt"))}</small>${changes ? `<div style="margin-top:7px;font-size:10px;line-height:1.6">${changes}</div>` : ""}</div>`;
          }).join("")}`
        : `<div class="panel-header" style="margin:18px 0 10px"><h2>Lịch sử thay đổi</h2></div><div class="detail-item">Chưa có lịch sử thay đổi cho bản ghi này.</div>`;
    } catch (error) {
      history = `<div class="panel-header" style="margin:18px 0 10px"><h2>Lịch sử thay đổi</h2></div><div class="detail-item">${escapeHtml(error.message)}</div>`;
    }
  }
  const canEdit = ["contacts", "leads", "territories"].includes(state.page);
  showModal("Chi tiết bản ghi", "", `<div class="detail-grid">${content || "Không có thông tin chi tiết."}</div>${decisions}${history}<div class="modal-actions">${canEdit ? `<button class="button button-primary" data-action="edit-record" data-id="${escapeHtml(recordId || "")}">Chỉnh sửa</button>` : ""}<button class="button" data-action="close-modal">Đóng</button></div>`);
}

async function deleteContact(id) {
  if (!confirm("Bạn có chắc chắn muốn xóa liên hệ này? Thao tác này không thể hoàn tác.")) return;
  try {
    await api(`/api/crm/contacts/${encodeURIComponent(id)}`, { method: "DELETE" });
    toast("Đã xóa liên hệ.", "success");
    loadPageData();
  } catch (error) { toast(error.message, "error"); }
}

async function confirmOrder(id) {
  if (!confirm("Gửi đơn Sell-out/Sell-in để duyệt? Sell-out sẽ giữ tồn khả dụng.")) return;
  try {
    await api(`/api/dms/orders/${encodeURIComponent(id)}/submit`, { method: "POST", body: {} });
    toast("Đã gửi đơn để duyệt.", "success");
    loadPageData();
  } catch (error) {
    toast(error.message, "error");
    loadPageData();
  }
}

async function postReceipt(id) {
  if (!confirm("Ghi nhận phiếu nhập này vào tồn kho? Thao tác không thể hoàn tác.")) return;
  try {
    await api(`/api/dms/inventory/receipts/${encodeURIComponent(id)}/post`, { method: "POST", body: {} });
    toast("Đã ghi nhận phiếu vào tồn kho.", "success");
    loadPageData();
  } catch (error) {
    toast(error.message, "error");
  }
}

function decisionDialog(id) {
  showModal("Quyết định phê duyệt", "Chỉ yêu cầu Pending mới nhận quyết định.", `<form id="decision-form"><div class="form-grid"><label class="field full">Kết quả<select name="decision" required><option value="Approved">Phê duyệt</option><option value="Rejected">Từ chối</option></select></label><label class="field full">Nhận xét<textarea name="comment" placeholder="Nhập nhận xét (không bắt buộc)"></textarea></label></div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Gửi quyết định</button></div></form>`);
  $("#decision-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("button[type=submit]", event.currentTarget);
    button.disabled = true;
    button.textContent = "Đang gửi...";
    const formData = new FormData(event.currentTarget);
    try {
      await api(`/api/approvals/requests/${encodeURIComponent(id)}/decision`, { method: "POST", body: { decision: formData.get("decision"), comment: formData.get("comment") || undefined } });
      closeModal();
      toast("Đã ghi nhận quyết định.", "success");
      loadPageData();
    } catch (error) {
      $("#modal-error").textContent = error.message;
      button.disabled = false;
      button.textContent = "Gửi quyết định";
    }
  });
}

function toast(message, type = "") {
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = message;
  $("#toast-region").append(item);
  window.setTimeout(() => item.remove(), 4200);
}

function closeMobileMenu() {
  $("#sidebar").classList.remove("open");
  $("#sidebar-scrim").classList.remove("visible");
}

document.addEventListener("click", (event) => {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    event.preventDefault();
    setPage(pageButton.dataset.page);
    return;
  }
  const tab = event.target.closest("[data-tab]");
  if (tab) {
    if (state.page === "territories") {
      state.territoryTab = tab.dataset.tab;
    } else {
      state.tab = tab.dataset.tab;
    }
    state.status = "";
    renderPage();
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (actionButton) {
    const action = actionButton.dataset.action;
    if (action === "create") openForm();
    if (action === "close-modal") closeModal();
    if (action === "backdrop" && event.target === actionButton) closeModal();
    if (action === "retry") renderPage();
    if (action === "load-sales") loadSalesReport();
    if (action === "edit-record") {
      const id = actionButton.dataset.id;
      const row = state.pageData.find((item) => String(getValue(item, "id")) === String(id));
      closeModal();
      openForm(id, row);
    }
    if (action === "apply-dashboard") {
      const from = $("#dashboard-from")?.value;
      const to = $("#dashboard-to")?.value;
      if (!isValidDateRange(from, to, 366)) {
        toast("Khoảng thời gian không hợp lệ; tối đa 366 ngày.", "error");
        return;
      }
      state.dashboardRange = "custom";
      state.dashboardFrom = from;
      state.dashboardTo = to;
      loadDashboardReports();
    }
    if (action === "apply-audit") {
      state.filters = Object.fromEntries([...document.querySelectorAll("[data-filter]")].map((input) => [input.dataset.filter, input.value]).filter(([, value]) => value));
      state.pageNumber = 1;
      loadPageData();
    }
    if (action === "apply-attendance") {
      state.filters = Object.fromEntries([...document.querySelectorAll("[data-filter]")].map((input) => [input.dataset.filter, input.value]).filter(([, value]) => value));
      loadPageData();
    }
    if (action === "toggle-password") {
      const input = $('input[name="password"]');
      const reveal = input.type === "password";
      input.type = reveal ? "text" : "password";
      actionButton.textContent = reveal ? "Ẩn" : "Hiện";
      actionButton.setAttribute("aria-label", reveal ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    }
    return;
  }
  const rowAction = event.target.closest("[data-row-action]");
  if (rowAction) {
    const { rowAction: action, id } = rowAction.dataset;
    const row = state.pageData.find((item) => String(getValue(item, "id")) === String(id));
    if (action === "detail") showDetails(id);
    if (action === "edit") openForm(id, row);
    if (action === "delete") deleteContact(id);
    if (action === "confirm") confirmOrder(id);
    if (action === "decision") decisionDialog(id);
    if (action === "post") postReceipt(id);
    return;
  }
  const step = event.target.closest("[data-page-step]");
  if (step) {
    state.pageNumber = Math.max(1, state.pageNumber + Number(step.dataset.pageStep));
    loadPageData();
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
    localStorage.removeItem("yourdms_access_token");
    showLogin();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    closeMobileMenu();
    $("#menu-toggle").setAttribute("aria-expanded", "false");
  }
});

window.addEventListener("resize", () => {
  const mobile = window.innerWidth <= 620;
  document.querySelectorAll(".table-wrap").forEach((table) => table.classList.toggle("mobile-cards", mobile));
});

document.addEventListener("change", (event) => {
  if (event.target.id === "status-filter") {
    state.status = event.target.value;
    state.pageNumber = 1;
    loadPageData();
  }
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
    const result = await api("/api/auth/login", { method: "POST", body: { userName: values.get("userName"), password: values.get("password") } });
    if (!result?.accessToken) throw new Error("API đăng nhập không trả về accessToken.");
    state.token = result.accessToken;
    localStorage.setItem("yourdms_access_token", result.accessToken);
    let user = result.user;
    try { user = await api("/api/auth/me"); } catch (meError) {
      if (!user) throw meError;
    }
    showApp(user);
  } catch (loginError) {
    error.textContent = loginError.message === "API trả về lỗi 401." ? "Tên đăng nhập hoặc mật khẩu không chính xác." : loginError.message;
  } finally {
    button.disabled = false;
    button.innerHTML = `Đăng nhập <span aria-hidden="true">→</span>`;
  }
});

async function initialize() {
  const config = await fetch("/config").then((response) => response.json()).catch(() => ({ apiConfigured: false }));
  if (!config.apiConfigured) {
    $("#app-notice").hidden = false;
    $("#app-notice").textContent = "API chưa được cấu hình. Hãy đặt API_BASE_URL trỏ tới backend của bạn rồi khởi động lại ứng dụng.";
    $("#login-config-note").hidden = false;
  }
  if (!state.token) return showLogin();
  try {
    const user = await api("/api/auth/me");
    showApp(user?.user || user);
  } catch {
    if (!state.token) return;
    showLogin("Không thể xác thực phiên hiện tại. Vui lòng đăng nhập lại.");
  }
}

initialize();
