# YourDMS — Frontend

Responsive bilingual (Vietnamese / English) Web Portal for the **YourDMS v2 (Multi-Company GT & MT)** API. The application uses Node.js built-in modules only; no dependency installation is required.

> Tài liệu chuẩn nghiệp vụ & API đối chiếu từ backend:
> - [BRD Tổng thể](file:///E:/github/backend_YourDMS/docs/brd/BRD_YourDMS_Tong_The.md)
> - [Kiến trúc Tổng thể](file:///E:/github/backend_YourDMS/docs/ARCHITECTURE.md)
> - [Backend All_api.md](file:///E:/github/backend_YourDMS/Main/All_api.md)

## Requirements

- Node.js 18 or newer
- YourDMS backend API URL (`Main/YourDms.Api`, mặc định `http://localhost:5080`)

## Run locally

PowerShell:

```powershell
$env:API_BASE_URL = "http://localhost:5080"
$env:PORT = "3000"
npm start
```

Open [http://localhost:3000](http://localhost:3000). Set `API_BASE_URL` to the backend origin (without an `/api` suffix). The Node.js server serves the frontend and proxies `/api/*` requests to that configured backend, forwarding the browser's `Authorization`, `X-Company-Id`, `X-Company-Group-Id`, and `Idempotency-Key` headers. The frontend never hardcodes a deployment URL.

If `API_BASE_URL` is unset, the site displays a configuration notice and API requests return a visible setup error. `npm run dev` starts Node's built-in watch mode.

## Included screens (v2 Multi-Company GT & MT)

- **Đăng nhập, Đa công ty & Tập đoàn**: `/api/auth/login`, `/api/auth/me`, chuyển đổi công ty (`X-Company-Id`) hoặc xem hợp nhất toàn tập đoàn (`X-Company-Group-Id`), ô biểu tượng/logo riêng cho từng công ty (`/api/platform/companies`).
- **Tổng quan**: `/api/dms/reports/overview`, thống kê đơn hàng Sell-in / Sell-out theo ngày, kênh GT/MT, phê duyệt chờ xử lý.
- **Phân phối & Dữ liệu nền**:
  - Nhà phân phối & Vùng phủ địa bàn GT (`/api/dms/distributors`, `/{id}/coverage`)
  - Hệ thống Chuỗi MT (`/api/dms/chains`)
  - Cây Địa bàn 3 cấp `Vùng → Miền → Địa bàn` GT & MT + **Phân công phường bán hàng cho nhân viên** (`/api/dms/territories`, `/api/dms/ward-assignments`, `/api/dms/employees/resolve-by-ward`, tự động gán SR theo phường khi SS+ tạo cửa hàng; danh mục hành chính 2 cấp VN `/api/dms/master/provinces`, `/wards`)
  - Tuyến bán hàng (`Route`) tách riêng lưu tần suất trực tiếp trên tuyến & Điều chuyển tuyến DOA (`/api/dms/routes`, `/{id}/outlets`, `/transfer-requests`)
  - Điểm bán (`Outlet` GT/MT & Nháp/Chờ duyệt `/api/dms/outlets`, `/drafts`, `/{id}/submit`)
  - Đội ngũ thị trường, Phân công NPP/Địa bàn, Công thức KPI động (Formula Builder) & Bảng điểm KPI (`/api/dms/employees`, `/assignments`, `/kpi-configurations`, `/reports/team-kpis`)
  - Chấm công (nội/ngoại tuyến) & Lịch làm việc / Công tác (`/api/dms/attendance`, `/work-plans`, `/{id}/reports`)
- **Bán hàng GT & Tồn kho**:
  - Sản phẩm, Thuộc tính đa ngành, Biến thể SKU, Sản phẩm Combo (Phantom BOM) & Bảng giá NPP (`/api/dms/product-attributes`, `/api/dms/products`, `/{id}/combo-items`, `/prices`)
  - Đơn Sell-in & **Đơn Sell-out (`SO-xxx`)** đầy đủ quy trình 11 trạng thái có số thứ tự (`/api/dms/order-statuses`): Nháp → Tính CTKM theo ngày tạo → Chọn CTKM → Xác nhận (Chờ duyệt) → Duyệt → Xuất kho NPP → Đang giao → Giao 1 phần (chỉ giao bù trong hạn `SellOutPartialDeliveryMaxHours`, quá hạn tự hủy) / Hoàn thành (ghi nhận doanh số & KPI cho người tạo `CreatedByEmployeeId`); khóa sửa sau khi Duyệt, sửa trước duyệt tự về Nháp & trả tồn giữ; Admin cấu hình quyền từng bước ngay trên UI (`/api/dms/order-workflow-steps`).
  - Lịch viếng thăm tính động từ Tuyến/MCP không tạo dư thừa DB và check-in ghi nhận độc lập theo từng nhân sự SR / SS+ (`/api/dms/visit-plans`, `/visits/planned`, `/visits`).
  - Chương trình Khuyến mãi GT (CTKM), điều kiện Combo nhiều SKU, kiểm tra tồn quà tặng theo NPP, đăng ký suất & chatter kiểm toán (`/api/dms/promotions`)
  - Tồn kho NPP, Tồn khả dụng Combo (`/api/dms/inventory/combos`), Phiếu nhập kho (`Manual`/`Api`), Kho & Loại kho, Module tùy chọn **Lot/Date & FEFO** và **Cảnh báo Min/Max Stock** theo cấu hình công ty (`/api/dms/inventory`, `/warehouses`, `/warehouse-types`, `/lots`, `/min-max-rules`, `/alerts`)
  - Kế hoạch viếng thăm (MCP), Lịch dự kiến 91 ngày & Lượt viếng thăm Check-in/Check-out GPS (`/api/dms/visit-plans`, `/visits/planned`, `/visits`)
  - Phủ điểm bán / POSM & Bản đồ (`/api/dms/posm`)
  - Báo cáo quản trị & Bản đồ GPS (`/api/dms/reports/sales-out-grid`, `/orders`, `/leads`, `/birthdays`, `/maps/*`)
- **CRM & Hỗ trợ**:
  - Liên hệ CRM (`/api/crm/contacts`)
  - Lead Điểm bán tiềm năng: Kanban, Viếng thăm không cần task, Đánh dấu Lost, Chuyển đổi sang Outlet qua DOA (`/api/crm/leads`)
  - Phê duyệt Đa cấp (DOA): Danh sách yêu cầu & Cấu hình luồng duyệt động (`/api/approvals/requests`, `/workflows`)
  - Hóa đơn điện tử (`/api/invoices/electronic` — nút Phát hành giữ trạng thái chưa khả dụng khi backend trả `501`)
  - Tin nhắn (`SMS`, `Zalo`, `Email`, `FirebasePush`) & Nhật ký tích hợp (`/api/communications/messages`, `/logs`)
- **Quản trị & Cấu hình**:
  - Quản lý gói/module bật tắt theo từng công ty (`/api/dms/company-modules`, `/api/platform/companies/{id}/modules`), tự động ẩn/hiện menu Sidebar & bảng quyền RBAC theo phân hệ công ty đang sử dụng.
  - **Báo cáo Động theo Template Excel (`.xlsx`)** (`/api/dms/report-templates/*`, module `reporting.custom_builder`): tải template mẫu theo Dataset, chỉnh sửa công thức & nhập ngược lên hệ thống (báo lỗi chi tiết từng ô `422`), mặc định xem Listview phân trang `50/100/200` với toàn bộ cột công thức tính sẵn, và xuất Excel **3 sheet** (`DATA`, `DIEN_GIAI_CONG_THUC`, `BAO_CAO_TONG_HOP`) qua hàng đợi bất đồng bộ hiển thị tiến độ `%` + thông báo trạng thái rõ ràng.
  - **Menu Động Đa Cấp theo Công ty** (`/api/dms/navigation`, `/api/dms/company-menus/*`): Admin từng công ty tùy chỉnh `Group → Submenu đa cấp → Trang hệ thống / Báo cáo động` và thứ tự riêng, tự động ẩn nhánh rỗng theo Module & RBAC.
  - Import dữ liệu CSV kiểm tra hợp lệ toàn bộ trước khi lưu, báo lỗi chi tiết từng dòng (`Dòng file`, `Cột`, `Giá trị lỗi`, `Hướng dẫn sửa`) yêu cầu sửa đúng Template mẫu.
  - Cấu hình Hệ thống, Logo Công ty, Giao diện Bento Executive, Theme, Thời gian tự hủy đơn Sell-out, Thời hạn chốt kỳ doanh số & Đa tiền tệ theo Công ty / Tập đoàn (`/api/dms/company-settings`, `/theme`, `/api/platform/company-groups/{id}/policies`, `/api/dms/currencies` — Sidebar thu gọn, 8 bảng màu preset, chế độ Sáng/Tối/Hệ thống, màu nhấn tùy chỉnh, ô logo công ty riêng, và cấu hình danh sách tiền tệ UI Setup chưa quy đổi tỷ giá)
  - Vai trò & Phân quyền Động theo Resource + Gán vai trò (`/api/dms/roles`, `/assign`)
  - Tập đoàn & Công ty (`/api/platform/company-groups`, `/companies`, `/user-access`)
  - Tạo tài khoản người dùng (`/api/auth/users`) & Nhật ký kiểm toán (`/api/audit`)

Desktop uses the collapsible sidebar, Bento Executive shell, and standardized paginated data tables (50 / 100 / 200 rows per page; reporting & dashboard retain analytics charts), while tablet collapses the navigation and mobile uses a navigation drawer with stacked forms. Unsupported provider actions (invoice issue and sending messages) are never presented as successful operations.

## Chạy & kiểm thử local
- Chạy FE local: `npm start` (port mặc định `3000`, proxy `/api/*` tới `API_BASE_URL`).
- Chạy unit & integration test FE (`node --test`): `npm test`.
- Kiểm tra sức khỏe container trên Linux: `GET /healthz`.
- Triển khai Docker Linux (MVP 1 server hoặc Production tách node Web/BE & Mobile App): xem [Dockerfile](./Dockerfile) và [docker-compose.mvp.yml](file:///E:/github/backend_YourDMS/deploy/docker-compose.mvp.yml).

The UI follows the API capabilities described in [All_api.md](./All_api.md) and the backend contract at [backend_YourDMS/Main/All_api.md](file:///E:/github/backend_YourDMS/Main/All_api.md).
