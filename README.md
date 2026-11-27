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

Open [http://localhost:3000](http://localhost:3000). Set `API_BASE_URL` to the backend origin (without an `/api` suffix). The Node.js server serves the frontend and proxies `/api/*` requests to that configured backend, forwarding the browser's `Authorization`, `X-Company-Id`, and `Idempotency-Key` headers. The frontend never hardcodes a deployment URL.

If `API_BASE_URL` is unset, the site displays a configuration notice and API requests return a visible setup error. `npm run dev` starts Node's built-in watch mode.

## Included screens (v2 Multi-Company GT & MT)

- **Đăng nhập & Đa công ty**: `/api/auth/login`, `/api/auth/me`, chuyển đổi công ty qua header `X-Company-Id` (`/api/platform/companies`).
- **Tổng quan**: `/api/dms/reports/overview`, thống kê đơn hàng Sell-in / Sell-out theo ngày, kênh GT/MT, phê duyệt chờ xử lý.
- **Phân phối & Dữ liệu nền**:
  - Nhà phân phối & Vùng phủ địa bàn GT (`/api/dms/distributors`, `/{id}/coverage`)
  - Hệ thống Chuỗi MT (`/api/dms/chains`)
  - Cây Địa bàn 3 cấp `Vùng → Miền → Địa bàn` GT & MT (`/api/dms/territories`, danh mục hành chính 2 cấp VN `/api/dms/master/provinces`, `/wards`)
  - Tuyến bán hàng (`Route`) tách riêng & Điều chuyển tuyến DOA (`/api/dms/routes`, `/{id}/outlets`, `/transfer-requests`)
  - Điểm bán (`Outlet` GT/MT & Nháp/Chờ duyệt `/api/dms/outlets`, `/drafts`, `/{id}/submit`)
  - Đội ngũ thị trường, Phân công NPP/Địa bàn, Công thức KPI động (Formula Builder) & Bảng điểm KPI (`/api/dms/employees`, `/assignments`, `/kpi-configurations`, `/reports/team-kpis`)
  - Chấm công (nội/ngoại tuyến) & Lịch làm việc / Công tác (`/api/dms/attendance`, `/work-plans`, `/{id}/reports`)
- **Bán hàng GT & Tồn kho**:
  - Sản phẩm & Bảng giá NPP (`/api/dms/products`, `/prices`)
  - Đơn Sell-in & Sell-out nhiều dòng hàng, hỗ trợ `Idempotency-Key`, Sửa nháp, Gửi duyệt (giữ tồn), Duyệt/Từ chối, Giao hàng nhiều đợt (FEFO), Hủy, Hoàn tất (`/api/dms/orders`) — tự động khóa tạo đơn đối với kênh MT.
  - Chương trình Khuyến mãi GT (CTKM), điều kiện tồn quà tặng, đăng ký suất & chatter kiểm toán (`/api/dms/promotions`)
  - Tồn kho NPP, Phiếu nhập kho (`Manual`/`Api`), Kho & Loại kho, Module tùy chọn **Lot/Date & FEFO** và **Cảnh báo Min/Max Stock** theo cấu hình công ty (`/api/dms/inventory`, `/warehouses`, `/warehouse-types`, `/lots`, `/min-max-rules`, `/alerts`)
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
  - Cấu hình Hệ thống, Giao diện Theme & Đa tiền tệ theo Công ty (`/api/dms/company-settings`, `/theme`, `/api/dms/currencies` — 8 bảng màu preset, chế độ Sáng/Tối/Hệ thống, màu nhấn tùy chỉnh, và cấu hình danh sách tiền tệ UI Setup chưa quy đổi tỷ giá)
  - Vai trò & Phân quyền Động theo Resource + Gán vai trò (`/api/dms/roles`, `/assign`)
  - Tập đoàn & Công ty (`/api/platform/company-groups`, `/companies`, `/user-access`)
  - Tạo tài khoản người dùng (`/api/auth/users`) & Nhật ký kiểm toán (`/api/audit`)

Desktop uses the full sidebar and tables, tablet collapses the navigation, and mobile uses a navigation drawer, stacked forms and card-style table rows. Unsupported provider actions (invoice issue and sending messages) are never presented as successful operations.

## Chạy & kiểm thử local
- Chạy FE local: `npm start` (port mặc định `3000`, proxy `/api/*` tới `API_BASE_URL`).
- Chạy unit & integration test FE (`node --test`): `npm test`.

The UI follows the API capabilities described in [All_api.md](./All_api.md) and the backend contract at [backend_YourDMS/Main/All_api.md](file:///E:/github/backend_YourDMS/Main/All_api.md).
