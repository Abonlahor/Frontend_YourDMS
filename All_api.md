# YourDMS — API và đặc tả tích hợp FE (v2 — Multi-Company GT & MT)

> Đồng bộ 100% theo tài liệu backend tại:
> - [E:\github\backend_YourDMS\Main\All_api.md](file:///E:/github/backend_YourDMS/Main/All_api.md)
> - [E:\github\backend_YourDMS\docs\ARCHITECTURE.md](file:///E:/github/backend_YourDMS/docs/ARCHITECTURE.md)
> - [E:\github\backend_YourDMS\docs\brd\BRD_YourDMS_Tong_The.md](file:///E:/github/backend_YourDMS/docs/brd/BRD_YourDMS_Tong_The.md)

## 1. Kiến trúc & Nguyên tắc tích hợp

- **Đa công ty & Tập đoàn (`X-Company-Id` / `X-Company-Group-Id`)**:
  - **Cách ly tuyệt đối giữa các công ty**: Mỗi công ty chỉ nhìn thấy dữ liệu của chính mình. Proxy Node.js (`server.js`) chuyển tiếp `Authorization`, `X-Company-Id`, `X-Company-Group-Id`, và `Idempotency-Key`.
  - **Từ Tập đoàn xuống công ty con**: User cấp Tập đoàn (`userCompanyGroupId`) hoặc `PlatformAdmin` có thể chọn chế độ **Toàn tập đoàn** (`X-Company-Group-Id`) để xem hợp nhất dữ liệu các công ty con, hoặc chọn từng công ty con (`X-Company-Id`). Tài khoản công ty con bị chặn tuyệt đối không xem được dữ liệu Tập đoàn hay công ty khác.
- **Biểu tượng/Logo công ty & Giao diện chuẩn Bento Executive (Mặc định Dạng bảng)**:
  - Mỗi công ty có `logoUrl` riêng hiển thị tại ô biểu tượng công ty trên Sidebar (thu gọn được mở rộng/chỉ icon), Topbar (kèm badge Tập đoàn/Độc lập và ô tìm nhanh lệnh `Ctrl+K`) và Dashboard Bento.
  - **Mặc định tất cả màn hình danh sách/quản trị dùng Dạng bảng (`Table`)**, không có dạng view khác (ngoại trừ màn hình Tổng quan & Báo cáo). Ảnh/Logo của Công ty, NPP, Sản phẩm hiển thị trực tiếp qua ô ảnh thu nhỏ trong bảng.
  - **Phân trang & Giới hạn `50 / 100 / 200` bản ghi/trang**: Cả FE và BE đều chặn mức tải mỗi màn hình ở 3 tùy chọn **`50` (mặc định), `100`, `200` bản ghi**, có phân trang ở các màn hình bảng, tuyệt đối không load toàn bộ dữ liệu cùng lúc.
  - Hỗ trợ 8 bảng màu preset, chế độ Sáng/Tối/Hệ thống và màu nhấn tùy chỉnh lưu qua `/api/dms/company-settings/theme`.
- **Chính sách đơn Sell-out & Chốt kỳ doanh số (theo Công ty / Tập đoàn)**:
  - Cấu hình `sellOutAutoCancelHours`, `salesPeriodCutoffDay`, `salesPeriodCutoffHour` trên UI Cấu hình công ty (`/api/dms/company-settings`) và chính sách mặc định Tập đoàn (`/api/platform/company-groups/{id}/policies`).
- **Phân tách kênh `GT` và `MT`**:
  - Kênh **GT**: Dùng `DistributorId` (`1 Địa bàn = 1 NPP`), không có `ChainId`, hỗ trợ đầy đủ **Sell-in**, **Sell-out**, **CTKM GT**, giữ tồn & giao hàng nhiều đợt.
  - Kênh **MT**: Bắt buộc gắn **Hệ thống Chuỗi (`ChainId`)** (`/api/dms/chains`), không yêu cầu NPP và **chặn hoàn toàn tạo đơn Sell-in / Sell-out** (backend trả `409 Conflict`, FE ẩn/khóa luồng tạo đơn với nhân sự MT và chặn liên kết đơn khi check-out MT).
- **Module tùy chọn theo `CompanySettings`**:
  - `enableLotDateFefo`: Bật/tắt quản lý Lot/Date, xuất FEFO và cảnh báo hạn sử dụng (`Green >=75%`, `Yellow 50-74%`, `Red 10-49%`, `Black <10%`).
  - `enableMinMaxStockAlert`: Bật/tắt ngưỡng tồn kho Min/Max và cảnh báo tồn kho.
  - `allowOfflineCheckIn`: Cho phép chấm công `OfflineCheckIn` / `OfflineCheckOut`.
  - Khi module tùy chọn tắt, API trả `409 Conflict`; FE hiển thị trạng thái tắt kèm hướng dẫn bật trong **Cấu hình Công ty**.
- **Hành động chưa có Provider ngoài**:
  - `POST /api/invoices/electronic/{id}/issue` trả `501 Not Implemented` — FE hiển thị nút bị khóa ("Phát hành · Chưa khả dụng").
  - `POST /api/communications/messages` chỉ xếp hàng (`Queued`) vào hệ thống, không mô phỏng đã gửi qua nhà cung cấp.

## 2. Danh mục API & Màn hình FE tương ứng

1. **Xác thực & Đa công ty**:
   - `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/users`
   - `GET/POST /api/platform/company-groups`
   - `GET/POST /api/platform/company-groups`, `PUT /api/platform/company-groups/{id}/policies`
   - `GET/POST/PUT/DELETE /api/platform/companies` (bao gồm `logoUrl`), `PUT /api/platform/companies/user-access`
   - `GET/PUT /api/dms/company-settings`, `PUT /api/dms/company-settings/theme` (`themePreset`, `themeMode`, `brandAccentColor`, `logoUrl`, `defaultCurrencyCode`)
   - `GET/POST/PUT/DELETE /api/dms/currencies` (`code`, `name`, `symbol`, `decimalPlaces`, `isDefault`, `isActive`, `displayOrder`; chưa quy đổi tỷ giá)
2. **Phân quyền động**:
   - `GET/POST/PUT/DELETE /api/dms/roles`, `POST /api/dms/roles/assign`
3. **Dữ liệu nền Địa bàn, Chuỗi, Tuyến, NPP, Điểm bán, Nhân sự**:
   - `GET /api/dms/master/provinces`, `GET /api/dms/master/wards?provinceCode=`
   - `GET/POST/PUT/DELETE /api/dms/chains` (alias `/api/dms/brands`)
   - `GET/POST/PUT/DELETE /api/dms/distributors` (địa chỉ hành chính 2 cấp `provinceCode`, `wardCode` cha–con), `GET/PUT /api/dms/distributors/{id}/coverage`
   - `GET/POST/PUT/DELETE /api/dms/territories` (`GT`: `Vùng → Miền → Địa bàn`, mỗi Phường/Xã tối đa 1 địa bàn GT cùng thời điểm; `MT`: `Chuỗi → Vùng → Miền → Địa bàn`, khác chuỗi được trùng Tỉnh.Phường, cùng chuỗi không trùng; hỗ trợ chọn nhiều `wardCodes`)
   - `GET/POST/PUT/DELETE /api/dms/routes` (mã tuyến tự tăng `Tuyen-01`, `Tuyen-02`... theo công ty khi tạo mới), `GET/PUT /api/dms/routes/{id}/outlets`, `POST /api/dms/routes/transfer-requests`
   - `GET/POST/PUT/DELETE /api/dms/outlets`, `GET /api/dms/outlets/{id}`, `GET/POST /api/dms/outlets/drafts`, `POST /api/dms/outlets/{id}/submit`
   - `GET/POST/PUT/DELETE /api/dms/employees`, `GET/PUT /api/dms/employees/{id}/assignments`
4. **Sản phẩm, Biến thể, Combo, Giá, Kho & Module tùy chọn**:
   - `GET/POST/PUT/DELETE /api/dms/product-attributes` (khai báo thuộc tính sản phẩm đa ngành nghề & giá trị)
   - `GET/POST/PUT/DELETE /api/dms/products`, `GET/PUT /api/dms/products/{id}/combo-items` (định mức Phantom BOM cho sản phẩm Combo), `GET/POST /api/dms/products/{id}/variants`, `POST /api/dms/products/{id}/variants/generate`, `GET/PUT /api/dms/prices`
   - `GET/POST /api/dms/warehouses`, `PUT /api/dms/warehouses/{id}/types`, `GET/POST /api/dms/warehouse-types`
   - `GET/PUT /api/dms/inventory`, `GET /api/dms/inventory/combos?distributorId=` (tồn khả dụng tính động cho Combo), `GET/POST /api/dms/inventory/receipts`, `POST /api/dms/inventory/receipts/{id}/post`
   - `GET/PUT /api/dms/inventory/lots`, `GET/POST /api/dms/inventory/min-max-rules`, `GET /api/dms/inventory/alerts`
5. **Đơn hàng GT & CTKM GT**:
   - `GET/POST /api/dms/orders`, `POST /api/dms/orders/preview-promotions` (xem trước chiết khấu CTKM & quà tặng), `GET/PUT /api/dms/orders/{id}`, `POST /api/dms/orders/{id}/submit`, `POST /api/dms/orders/{id}/review`, `POST /api/dms/orders/{id}/deliveries`, `POST /api/dms/orders/{id}/cancel`, `POST /api/dms/orders/{id}/complete`
   - `GET/POST/PUT/DELETE /api/dms/promotions` (hỗ trợ `RuleItems` Combo nhiều SKU, `RewardItems`, `IsBackgroundDefault`, `IsComboCondition`, `MultiplyByComboCount`, `RequireRegistration`, `PosmGift`/`FreeShipping`/`LoyaltyPoints`), `GET /api/dms/promotions/eligible?distributorId=&outletId=`, `POST /api/dms/promotions/{id}/register`, `GET /api/dms/promotions/{id}/audit`
6. **Thị trường, Chấm công, Lịch công tác & POSM**:
   - `GET/POST /api/dms/attendance`
   - `GET/POST /api/dms/work-plans`, `POST /api/dms/work-plans/{id}/reports`
   - `GET/POST /api/dms/visit-plans`, `POST /api/dms/visit-plans/{id}/deactivate`, `GET /api/dms/visits/planned`
   - `GET/POST /api/dms/visits`, `POST /api/dms/visits/check-in`, `POST /api/dms/visits/{id}/check-out`
   - `GET/POST /api/dms/posm`
7. **KPI Động & Báo cáo**:
   - `GET /api/dms/kpi-configurations/variables`, `/metrics`, `GET/POST /api/dms/kpi-configurations`, `POST /api/dms/kpi-configurations/{id}/versions`
   - `GET /api/dms/reports/team-kpis`, `/overview`, `/orders`, `/sales-out-grid`, `/birthdays`, `/leads`, `/maps/attendance`, `/maps/sales`, `/maps/visits`
8. **CRM, DOA, Hóa đơn, Truyền thông & Kiểm toán**:
   - `GET/POST/PUT/DELETE /api/crm/contacts`
   - `GET/POST/PUT/DELETE /api/crm/leads`, `POST /{id}/visit`, `POST /{id}/lost`, `POST /{id}/convert`
   - `GET/POST/DELETE /api/approvals/workflows`, `GET/POST /api/approvals/requests`, `POST /api/approvals/requests/{id}/decision`
   - `GET/POST /api/invoices/electronic`, `POST /{id}/issue` (`501`)
   - `GET/POST /api/communications/messages`, `GET /api/communications/logs`
   - `GET /api/audit` (`entityType`, `entityId`, `actor`, `from`, `to`; theo dõi `oldValue` / `newValue`)
