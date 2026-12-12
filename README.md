# YourDMS — Frontend

Responsive bilingual (Vietnamese / English) Web Portal for the **YourDMS v2 (Multi-Company GT & MT)** API. The application uses Node.js built-in modules only; no dependency installation is required.

> Tài liệu chuẩn nghiệp vụ & API đối chiếu từ backend:
> - [BRD Tổng thể](file:///E:/github/backend_YourDMS/docs/brd/BRD_YourDMS_Tong_The.md)
> - [Kiến trúc Tổng thể](file:///E:/github/backend_YourDMS/docs/ARCHITECTURE.md)
> - [Backend All_api.md](file:///E:/github/backend_YourDMS/Main/All_api.md)

> Tài liệu tái cấu trúc và kiểm soát tích hợp:
> - [Kế hoạch tái cấu trúc theo phase](./docs/PO_RESTRUCTURE_PLAN.md)
> - [Tương thích API với Mobile app](./docs/API_MOBILE_COMPATIBILITY.md)
> - [Mô hình master data đa ngành mục tiêu](./docs/MASTER_DATA_TARGET.md)
> - [Baseline Phase 0](./docs/PHASE_0_BASELINE.md)
> - [Phase 1 — Context và security boundary (gồm Phase 1.2)](./docs/PHASE_1_CONTEXT_SECURITY.md)
> - [Phase 1.3 — Chế độ xem toàn tập đoàn chỉ đọc](./docs/PHASE_1_3_GROUP_CONTEXT.md)
> - [Phase 2 — Master data đa ngành (thiết kế và báo cáo)](./docs/PHASE_2_MASTER_DATA.md)
> - [Phase 3a — Nền FE dùng chung và slice Sản phẩm](./docs/PHASE_3_FE_FOUNDATION.md)
> - [Phase 3b — Slice Khách hàng/điểm bán](./docs/PHASE_3B_PARTY.md)
> - [Phase 3c — Slice Bảng giá và Khuyến mãi](./docs/PHASE_3C_PRICING_PROMO.md)
> - [Phase 3d — Slice Đơn hàng và Phê duyệt](./docs/PHASE_3D_ORDERS_APPROVALS.md)
> - [Phase 3e — Slice Tồn kho](./docs/PHASE_3E_INVENTORY.md)
> - [Phase 3f — Slice Mạng lưới và lực lượng bán hàng](./docs/PHASE_3F_FIELD_FORCE.md)
> - [Phase 3g — Slice CRM](./docs/PHASE_3G_CRM.md)
> - [Phase 3h — Slice Báo cáo và Tự động hóa](./docs/PHASE_3H_REPORTS_AUTOMATION.md)
> - [Phase 3i — Slice Quản trị và dọn state toàn cục](./docs/PHASE_3I_ADMIN_STATE.md)
> - [Phase 4 — QA, UAT và rollout](./docs/PHASE_4_QA_UAT_ROLLOUT.md)
> - [Lộ trình các phase còn lại (3c → 4)](./docs/PHASE_ROADMAP.md)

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

Open [http://localhost:3000](http://localhost:3000). Set `API_BASE_URL` to the backend origin (without an `/api` suffix). The Node.js server serves the frontend and proxies `/api/*` requests to that configured backend, forwarding the browser's `Authorization`, `X-Client-App`, `X-Company-Id`, `X-Company-Group-Id`, and `Idempotency-Key` headers. The frontend never hardcodes a deployment URL.

If `API_BASE_URL` is unset, the site displays a configuration notice and API requests return a visible setup error. `npm run dev` starts Node's built-in watch mode.

## Included screens (v2 Multi-Company GT & MT)

- **Đăng nhập, Kiểm soát Web FE, Đa công ty & Tập đoàn**: `/api/auth/login` (gửi `clientType: "web"` + `X-Client-App: web`, chặn `403` nếu tài khoản chưa bật `CanAccessWebPortal`), `/api/auth/me` (trả `canAccessWebPortal` và ma trận 8 quyền thực thi từ DB), `/api/dms/navigation` (lọc menu theo `canSee`), chuyển đổi công ty (`X-Company-Id`) hoặc xem hợp nhất toàn tập đoàn (`X-Company-Group-Id`), ô biểu tượng/logo riêng cho từng công ty (`/api/platform/companies`). Chế độ toàn tập đoàn chỉ đọc: quyền đọc lấy từ ma trận BE, ẩn mọi thao tác ghi, bảng gộp có cột Công ty (Phase 1.3).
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
  - Sản phẩm, Thuộc tính đa ngành, Biến thể SKU, Sản phẩm Combo (Phantom BOM) & Bảng giá theo **Vùng / Miền / Tất cả** (`/api/dms/product-attributes`, `/api/dms/products`, `/{id}/combo-items`, `/prices` — ưu tiên **Miền → Vùng → Tất cả**, chọn áp dụng **nhiều SKU cùng lúc**, hỗ trợ **Template / Import / Export CSV** qua `/api/dms/data-transfer/prices/*`)
  - Đơn Sell-in & **Đơn Sell-out (`SO-xxx`)** đầy đủ quy trình 11 trạng thái có số thứ tự (`/api/dms/order-statuses`): Nháp → Tính CTKM theo ngày tạo → Chọn CTKM → Xác nhận (Chờ duyệt) → Duyệt → Xuất kho NPP → Đang giao → Giao 1 phần (chỉ giao bù trong hạn `SellOutPartialDeliveryMaxHours`, quá hạn tự hủy) / Hoàn thành (ghi nhận doanh số & KPI cho người tạo `CreatedByEmployeeId`); khóa sửa sau khi Duyệt, sửa trước duyệt tự về Nháp & trả tồn giữ; Admin cấu hình quyền từng bước ngay trên UI (`/api/dms/order-workflow-steps`).
  - Lịch viếng thăm tính động từ Tuyến/MCP không tạo dư thừa DB và check-in ghi nhận độc lập theo từng nhân sự SR / SS+ (`/api/dms/visit-plans`, `/visits/planned`, `/visits`).
  - Chương trình Khuyến mãi GT (CTKM), điều kiện Combo nhiều SKU, kiểm tra tồn quà tặng theo NPP, đăng ký suất & chatter kiểm toán (`/api/dms/promotions`)
  - Tồn kho NPP, Tồn khả dụng Combo (`/api/dms/inventory/combos`), Phiếu nhập kho (`Manual`/`Api`), Kho & Loại kho, Module tùy chọn **Lot/Date & FEFO** và **Cảnh báo Min/Max Stock** theo cấu hình công ty (`/api/dms/inventory`, `/warehouses`, `/warehouse-types`, `/lots`, `/min-max-rules`, `/alerts`). Phase 3e: màn `views-inventory.js` 6 tab (thêm **Serial & bảo hành**, `/api/dms/inventory/serials`), tồn kho phân trang phía server, phiếu nhập là vùng làm việc trong trang (lô/HSD bắt buộc với sản phẩm theo dõi lô, serial cho sản phẩm theo dõi serial), xuất kho quy đổi trừ lô FEFO và gửi `Idempotency-Key`, Kho có trường tùy chỉnh và sửa kho; sản phẩm có `trackSerial`, `warrantyMonths`
  - Kế hoạch viếng thăm (MCP), Lịch dự kiến 91 ngày & Lượt viếng thăm Check-in/Check-out GPS (`/api/dms/visit-plans`, `/visits/planned`, `/visits`)
  - Phủ điểm bán / POSM & Bản đồ (`/api/dms/posm`)
  - Báo cáo quản trị & Bản đồ GPS (`/api/dms/reports/sales-out-grid`, `/orders`, `/leads`, `/birthdays`, `/maps/*`)
- **CRM & Hỗ trợ**:
  - Liên hệ CRM (`/api/crm/contacts`)
  - Lead Điểm bán tiềm năng: Viếng thăm không cần task, Đánh dấu thất bại, Chuyển đổi sang điểm bán qua DOA, lọc theo giai đoạn (kể cả thất bại), tiến trình giai đoạn và phiếu duyệt trong chi tiết (`/api/crm/leads`)
  - Phê duyệt Đa cấp (DOA): Danh sách yêu cầu & Cấu hình luồng duyệt động (`/api/approvals/requests`, `/workflows`)
  - Hóa đơn điện tử (`/api/invoices/electronic` — nút Phát hành giữ trạng thái chưa khả dụng khi backend trả `501`)
  - Tin nhắn (`SMS`, `Zalo`, `Email`, `FirebasePush`) & Nhật ký tích hợp (`/api/communications/messages`, `/logs`)
- **Quản trị & Cấu hình**:
  - Quản lý gói/module bật tắt ngay khi **Tạo/Sửa công ty** hoặc trong **Phân hệ chức năng** (`/api/platform/modules/catalog`, `/api/dms/company-modules`, `/api/platform/companies/{id}/modules`): hiển thị toàn bộ danh sách 27 module để chọn trực tiếp (hoặc chọn nhanh theo gói mẫu), đồng bộ phụ thuộc tự động; công ty chỉ sử dụng được đúng các module đã chọn, đồng thời tự động ẩn/hiện menu Sidebar & bảng quyền RBAC tương ứng.
  - **Báo cáo Động theo Template Excel (`.xlsx`)** (`/api/dms/report-templates/*`, module `reporting.custom_builder`): tải template mẫu theo Dataset, chỉnh sửa công thức & nhập ngược lên hệ thống (báo lỗi chi tiết từng ô `422`), mặc định xem Listview phân trang `50/100/200` với toàn bộ cột công thức tính sẵn, và xuất Excel **3 sheet** (`DATA`, `DIEN_GIAI_CONG_THUC`, `BAO_CAO_TONG_HOP`) qua hàng đợi bất đồng bộ hiển thị tiến độ `%` + thông báo trạng thái rõ ràng.
  - **Menu Động Đa Cấp theo Công ty** (`/api/dms/navigation`, `/api/dms/company-menus/*`): Admin từng công ty tùy chỉnh `Group → Submenu đa cấp → Trang hệ thống / Báo cáo động` và thứ tự riêng, tự động ẩn nhánh rỗng theo Module & RBAC.
  - Import dữ liệu CSV kiểm tra hợp lệ toàn bộ trước khi lưu, báo lỗi chi tiết từng dòng (`Dòng file`, `Cột`, `Giá trị lỗi`, `Hướng dẫn sửa`) yêu cầu sửa đúng Template mẫu.
  - Cấu hình Hệ thống, Logo Công ty, Giao diện Bento Executive, Theme, Thời gian tự hủy đơn Sell-out, Thời hạn chốt kỳ doanh số & Đa tiền tệ theo Công ty / Tập đoàn (`/api/dms/company-settings`, `/theme`, `/api/platform/company-groups/{id}/policies`, `/api/dms/currencies` — Sidebar thu gọn, 8 bảng màu preset, chế độ Sáng/Tối/Hệ thống, màu nhấn tùy chỉnh, ô logo công ty riêng, và cấu hình danh sách tiền tệ UI Setup chưa quy đổi tỷ giá)
  - Vai trò & Phân quyền Động theo Resource (bao gồm quyền **`Khôi phục / Thùng rác`** `canRestore`) + Gán vai trò (`/api/dms/roles`, `/assign`)
  - Bộ lọc **Thùng rác (`?onlyDeleted=true`) & Khôi phục dữ liệu đã xóa mềm (`POST /api/dms/restore`)** ngay trên thanh công cụ và thanh thao tác tập trung của từng màn hình danh sách cho Admin hoặc vai trò được cấp quyền `canRestore` (chặn `403` trên API và ẩn UI với người không có quyền).
  - Tập đoàn & Công ty (`/api/platform/company-groups`, `/companies`, `/user-access`)
  - **Người dùng & Phân quyền trực tiếp theo tài khoản (`/api/auth/users`, `/api/auth/users/{id}/permissions`)**: Khi tạo hoặc sửa người dùng, cấu hình quyền **Cho phép vào Web FE (`canAccessWebPortal`)**, chọn nhiều vai trò (`roleIds` tự điền gợi ý) và ma trận 8 quyền (`Thấy menu`, `Xem`, `Tạo`, `Sửa`, `Xóa`, `Khôi phục`, `Duyệt`, `Xuất`) lưu xuống DB qua Backend; ẩn nút Tạo/Sửa/Xóa/Xuất CSV/Import/Export và từng bước Sell-out theo đúng quyền DB trả về, đồng thời hỗ trợ `dblclick` xem chi tiết bản ghi trên bảng và Nhật ký kiểm toán (`/api/audit`).

Desktop uses the collapsible sidebar, Bento Executive shell, uniform `Plus Jakarta Sans` typography across tables (`13px` row cells), and standardized paginated data tables (50 / 100 / 200 rows per page; reporting & dashboard retain analytics charts). Every list table provides single-row and multi-row checkbox selection with a centralized action bar above the table (instead of per-row button columns) supporting single-record actions, batch CSV export, batch delete/deactivation, and RBAC-guarded Trash filtering (`?onlyDeleted=true`) + batch restore (`POST /api/dms/restore`) where applicable. Tablet collapses the navigation and mobile uses a navigation drawer with stacked forms. Unsupported provider actions (invoice issue and sending messages) are never presented as successful operations.

## Chạy & kiểm thử local
- Chạy FE local: `npm start` (port mặc định `3000`, proxy `/api/*` tới `API_BASE_URL`).
- Chạy unit & integration test FE (`node --test`): `npm test`.
- Bộ E2E trình duyệt (Phase 4, Playwright, Chromium + Firefox) nằm ở `tests/e2e` với `package.json` riêng, không ảnh hưởng `npm start`/Docker: `cd tests/e2e; npm install; npm run install-browsers; npm test` (tự khởi động BE `backend_YourDMS` trên SQLite tạm có dữ liệu mẫu và FE cổng 3999; đặt `BACKEND_DIR` nếu repo BE ở chỗ khác). Đo tải: `node scripts/load-test.mjs` khi BE đang chạy. Chi tiết, kết quả và kế hoạch rollout: [PHASE_4_QA_UAT_ROLLOUT.md](./docs/PHASE_4_QA_UAT_ROLLOUT.md).
- Kiểm tra sức khỏe container trên Linux: `GET /healthz`.
- Quy ước gọi API theo màn hình (Phase 1.2):
  - `api()` tự gắn tín hiệu hủy của phiên render cho request **GET**; chuyển trang hoặc mở lại màn hình sẽ hủy request cũ ở tầng mạng. Request POST/PUT/PATCH/DELETE không bị hủy.
  - Request dùng chung toàn app (context, điều hướng, danh bạ nhân viên) truyền `{ pageScoped: false }`.
  - Trong `views-*.js`, sau mỗi `await` trên đường tải dữ liệu phải kiểm tra `if (!isViewActive(content)) return;` trước khi ghi DOM hoặc `state`.
- Master data đa ngành (Phase 2): form và bảng Sản phẩm, Điểm bán dựng theo `loadMasterDataSchema(entity)` trong `core.js` (cache theo `contextVersion`, fail-closed: không tải được schema thì không mở form). Trường tùy chỉnh dùng helper trong `ui-table.js` (`customFieldInputsHtml`, `readCustomFieldValues`, `applyApiFieldErrors`, `customFieldColumns`, `customFieldDetailHtml`). Chọn hồ sơ ngành ở Cấu hình công ty, quản trị trường tùy chỉnh ở tab Trường tùy chỉnh cùng màn hình. Quản trị nền tảng thêm/sửa ngành ở tab Danh mục ngành của trang Tập đoàn & công ty.
- Nền FE dùng chung (Phase 3a): state riêng theo màn hình ở `public/js/view-state.js` (`getViewState`, `buildListQuery`, reset khi điều hướng/đổi tab, tách theo công ty/tập đoàn); permission guard ở `public/js/permission-guard.js` (`data-perm="resource:action"`, `data-write-action`, popup ở chế độ tập đoàn chỉ xem, `data-allow-in-group` cho form lọc/xuất); thiếu ma trận quyền thì ẩn thao tác ghi. `ui-table.js` có khung trạng thái `showLoadError`/`showStatePanel` (loading, empty, error, offline), `showErrorSummary` và bộ lọc trường tùy chỉnh `customFieldFilterBarHtml`/`bindCustomFieldFilterBar` (gửi `cf.<mã>` lên server). Đã áp dụng cho Sản phẩm, Bảng giá (Phase 3a), Nhà phân phối, Hệ thống chuỗi, Điểm bán (Phase 3b) Bảng giá, Thuộc tính sản phẩm, CTKM (Phase 3c), Đơn sell-in, Đơn sell-out và Phê duyệt (Phase 3d), Kho & tồn kho và tab ĐVT/quy đổi (Phase 3e), Địa bàn, Tuyến, Nhân sự & KPI, Chấm công & lịch công tác, Kế hoạch MCP & viếng thăm, POSM (Phase 3f, màn lực lượng bán hàng nằm ở `public/js/views-field-force.js`; Kênh/Chuỗi ẩn theo cờ hiện/ẩn trường "Kênh" của điểm bán qua `channelDisplayConfig`), Liên hệ, Điểm bán tiềm năng, Hóa đơn điện tử, Tin nhắn & tích hợp (Phase 3g, nằm ở `public/js/views-crm.js`; chi tiết lead có tiến trình giai đoạn và tiến trình phiếu duyệt chuyển đổi). Form dài (thiết lập bảng giá, tạo/sửa CTKM, tạo/sửa đơn hàng, phiếu nhập kho, địa bàn, tuyến và gán điểm bán, nhân sự và phân công, bộ KPI, liên hệ, điểm bán tiềm năng và chuyển đổi lead) mở thành vùng làm việc trong trang bằng `openPageWorkspace` thay cho popup. Phase 3d thêm component dùng chung `workflowStepperHtml` (tiến trình theo cấu hình trạng thái của công ty), `auditTimelineHtml` (dòng thời gian sự kiện) và `createActionGuard` (chống bấm trùng thao tác ghi). Điểm bán nháp chỉ được tạo và gửi duyệt trên Mobile; web xem, tìm, lọc và xóa nháp ở tab "Nháp & chờ duyệt DOA".
- Triển khai Docker Linux (MVP 1 server hoặc Production tách node Web/BE & Mobile App): xem [Dockerfile](./Dockerfile) và [docker-compose.mvp.yml](file:///E:/github/backend_YourDMS/deploy/docker-compose.mvp.yml).

The UI follows the API capabilities described in [All_api.md](./All_api.md) and the backend contract at [backend_YourDMS/Main/All_api.md](file:///E:/github/backend_YourDMS/Main/All_api.md).
