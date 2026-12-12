# YourDMS — API và đặc tả tích hợp FE (v2 — Multi-Company GT & MT)

> Đồng bộ 100% theo tài liệu backend tại:
> - [E:\github\backend_YourDMS\Main\All_api.md](file:///E:/github/backend_YourDMS/Main/All_api.md)
> - [E:\github\backend_YourDMS\docs\ARCHITECTURE.md](file:///E:/github/backend_YourDMS/docs/ARCHITECTURE.md)
> - [E:\github\backend_YourDMS\docs\brd\BRD_YourDMS_Tong_The.md](file:///E:/github/backend_YourDMS/docs/brd/BRD_YourDMS_Tong_The.md)

> Tài liệu tái cấu trúc:
> - [Kế hoạch PO theo phase](./docs/PO_RESTRUCTURE_PLAN.md)
> - [Tương thích Web FE và Mobile app](./docs/API_MOBILE_COMPATIBILITY.md)
> - [Mô hình master data đa ngành](./docs/MASTER_DATA_TARGET.md)
> - [Baseline Phase 0](./docs/PHASE_0_BASELINE.md)
> - Báo cáo phase: [1/1.1/1.2](./docs/PHASE_1_CONTEXT_SECURITY.md), [1.3](./docs/PHASE_1_3_GROUP_CONTEXT.md), [2](./docs/PHASE_2_MASTER_DATA.md), [3a](./docs/PHASE_3_FE_FOUNDATION.md), [3b](./docs/PHASE_3B_PARTY.md), [3c](./docs/PHASE_3C_PRICING_PROMO.md), [3d](./docs/PHASE_3D_ORDERS_APPROVALS.md), [3e](./docs/PHASE_3E_INVENTORY.md)
> - [Lộ trình các phase còn lại](./docs/PHASE_ROADMAP.md) và bảng thay đổi contract theo phase trong [API_MOBILE_COMPATIBILITY.md](./docs/API_MOBILE_COMPATIBILITY.md)

## Quy tắc context và entitlement ở FE

- FE không được fail-open khi `enabledModules` bị thiếu, `null` hoặc mảng rỗng; chỉ render module sau khi bootstrap workspace thành công.
- `isCompanyAdmin` không tự động thay thế ma trận 8 quyền; backend vẫn là nguồn quyết định quyền thực thi.
- Group context không đồng nghĩa với quyền xem mọi resource; backend phải trả data scope/aggregation scope phù hợp.
- Khi đổi công ty hoặc tập đoàn, response của workspace context cũ không được cập nhật state hoặc DOM hiện tại.


- **Đa công ty & Tập đoàn (`X-Company-Id` / `X-Company-Group-Id`)**:
  - **Cách ly tuyệt đối giữa các công ty**: Mỗi công ty chỉ nhìn thấy dữ liệu của chính mình. Proxy Node.js (`server.js`) chuyển tiếp `Authorization`, `X-Company-Id`, `X-Company-Group-Id`, và `Idempotency-Key`.
  - **Chế độ xem toàn tập đoàn chỉ đọc (Phase 1.3)**: `/api/auth/me` ở `X-Company-Group-Id` trả ma trận chỉ-đọc theo vai trò của tài khoản ở các công ty con (tài khoản không phải Admin), `enabledModules` và `/api/dms/company-modules` là hợp phân hệ công ty con đang bật. FE chặn mọi hành động ghi (`create`/`update`/`delete`/`restore`/`approve`) ở chế độ tập đoàn kể cả với Admin (`isWriteBlockedInGroup`), ẩn nút tạo trên tiêu đề trang và nút sửa/xóa/duyệt trên bảng; bảng gộp tự thêm cột **Công ty** từ `companyId` (`withGroupCompanyColumn`). BE vẫn chặn ghi bằng `409`.
  - **Từ Tập đoàn xuống công ty con**: User cấp Tập đoàn (`userCompanyGroupId`) hoặc `PlatformAdmin` có thể chọn chế độ **Toàn tập đoàn** (`X-Company-Group-Id`) để xem hợp nhất dữ liệu các công ty con, hoặc chọn từng công ty con (`X-Company-Id`). Tài khoản công ty con bị chặn tuyệt đối không xem được dữ liệu Tập đoàn hay công ty khác.
- **Biểu tượng/Logo công ty & Giao diện chuẩn Bento Executive (Mặc định Dạng bảng)**:
  - Mỗi công ty có `logoUrl` riêng hiển thị tại ô biểu tượng công ty trên Sidebar (thu gọn được mở rộng/chỉ icon), Topbar (kèm badge Tập đoàn/Độc lập và ô tìm nhanh lệnh `Ctrl+K`) và Dashboard Bento.
  - **Mặc định tất cả màn hình danh sách/quản trị dùng Dạng bảng (`Table`)**, không có dạng view khác (ngoại trừ màn hình Tổng quan & Báo cáo). Ảnh/Logo của Công ty, NPP, Sản phẩm hiển thị trực tiếp qua ô ảnh thu nhỏ trong bảng. Mỗi bảng danh sách hỗ trợ tích chọn 1 hoặc nhiều dòng qua checkbox và thanh thao tác tập trung phía trên bảng (thay cho cột nút trên từng dòng).
  - **Thùng rác & Khôi phục dữ liệu xóa mềm (`?onlyDeleted=true` + `POST /api/dms/restore`)**: Trên các danh sách hỗ trợ xóa mềm, người dùng có quyền **`CanRestore` (`Khôi phục`)** (hoặc Admin) nhìn thấy bộ lọc **`Đang hoạt động` / `Đã xóa (thùng rác)`** trên thanh công cụ và nút **`Khôi phục`** (đơn lẻ hoặc hàng loạt) trên thanh thao tác. User không có quyền `canRestore` bị ẩn hoàn toàn bộ lọc thùng rác và bị backend chặn `403 Forbidden`.
  - **Phân trang & Giới hạn `50 / 100 / 200` bản ghi/trang**: Cả FE và BE đều chặn mức tải mỗi màn hình ở 3 tùy chọn **`50` (mặc định), `100`, `200` bản ghi**, có phân trang ở các màn hình bảng, tuyệt đối không load toàn bộ dữ liệu cùng lúc.
  - Hỗ trợ 8 bảng màu preset, chế độ Sáng/Tối/Hệ thống và màu nhấn tùy chỉnh lưu qua `/api/dms/company-settings/theme`.
- **Chính sách đơn Sell-out & Chốt kỳ doanh số (theo Công ty / Tập đoàn)**:
  - Cấu hình `sellOutAutoCancelHours`, `sellOutPartialDeliveryMaxHours`, `promoEvaluationDateMode` (`CreatedAt` | `SubmittedAt`), `sellOutDraftPromoHoldHours`, `autoAssignOutletSalesRepByWard`, `salesPeriodCutoffDay`, `salesPeriodCutoffHour` trên UI Cấu hình công ty (`/api/dms/company-settings`) và chính sách mặc định Tập đoàn (`/api/platform/company-groups/{id}/policies`).
- **Phân tách kênh `GT` và `MT`**:
  - Kênh **GT**: Dùng `DistributorId` (`1 Địa bàn = 1 NPP`), không có `ChainId`, hỗ trợ đầy đủ **Sell-in**, **Sell-out**, **CTKM GT**, giữ tồn & giao hàng nhiều đợt.
  - Kênh **MT**: Bắt buộc gắn **Hệ thống Chuỗi (`ChainId`)** (`/api/dms/chains`), không yêu cầu NPP và **chặn hoàn toàn tạo đơn Sell-in / Sell-out** (backend trả `409 Conflict`, FE ẩn/khóa luồng tạo đơn với nhân sự MT và chặn liên kết đơn khi check-out MT).
- **Module tách rời & Bật/Tắt theo Công ty (`CompanyModules`)**:
  - `GET /api/platform/modules/catalog`, `GET/PUT /api/platform/companies/{id}/modules`, `GET/PUT /api/dms/company-modules` (26 khóa module + 5 gói mẫu `standard`, `full`, `gt-core`, `gt-enterprise`, `mt-field`).
  - Frontend lọc động menu Sidebar (`navigationGroups`), bảng tìm nhanh lệnh `Ctrl+K` và ma trận `PERMISSION_RESOURCES` theo `enabledModules` của công ty hiện tại.
  - Khi module tắt, API trả `409 Conflict` (`moduleKey`); bật lại `inventory.lot_fefo` tự động đồng bộ bù lô.
- **Import CSV kiểm lỗi chi tiết từng dòng**:
  - `POST /api/dms/data-transfer/{entity}/import` trả `422 UnprocessableEntity` khi có bất kỳ dòng nào sai định dạng, hiển thị bảng lỗi chi tiết `{ row, column, value, message, suggestion }` kèm link tải Template mẫu và chặn ghi dữ liệu lỗi.
- **Hành động chưa có Provider ngoài**:
  - `POST /api/invoices/electronic/{id}/issue` trả `501 Not Implemented` — FE hiển thị nút bị khóa ("Phát hành · Chưa khả dụng").
  - `POST /api/communications/messages` xếp hàng (`Queued`) qua `IntegrationOutboxDispatcher`, nhận callback trạng thái qua `POST /api/integrations/webhooks/delivery`.

## 2. Danh mục API & Màn hình FE tương ứng

1. **Xác thực, Kiểm soát vào Web FE & Đa công ty**:
   - `POST /api/auth/login` (gửi `clientType: "web"` + header `X-Client-App: web` từ FE; chặn `403` nếu user chưa bật `CanAccessWebPortal`), `GET /api/auth/me` (trả kèm `canAccessWebPortal`, `isCompanyAdmin`, `roleIds` và `permissions` hợp nhất giữa Vai trò + phân quyền riêng theo user gồm `canSee`, `canView`, `canCreate`, `canUpdate`, `canDelete`, `canRestore`, `canApprove`, `canExport`), `GET/POST /api/auth/users`, `PUT /api/auth/users/{id}/permissions`
   - `GET/POST /api/platform/company-groups`
   - `GET/POST /api/platform/company-groups`, `PUT /api/platform/company-groups/{id}/policies`
   - `GET/POST/PUT/DELETE /api/platform/companies` (bao gồm `logoUrl`, `modulePreset` và danh sách chi tiết `enabledModules` ngay khi tạo/sửa công ty), `GET /api/platform/modules/catalog` (27 module & 5 preset), `GET/PUT /api/platform/companies/{id}/modules`, `PUT /api/platform/companies/user-access`
   - `GET/PUT /api/dms/company-settings`, `PUT /api/dms/company-settings/theme` (`themePreset`, `themeMode`, `brandAccentColor`, `logoUrl`, `defaultCurrencyCode`)
   - Phase 2 (master data đa ngành): `PUT /api/dms/company-settings` nhận thêm `industryProfileCode` (mã ngành trong danh mục); `GET /api/dms/industry-profiles` (ô chọn hồ sơ ngành, ô ngành của Thuộc tính sản phẩm); `GET /api/platform/industry-profiles/meta`, `GET/POST/PUT/DELETE /api/platform/industry-profiles` (tab Danh mục ngành ở trang Tập đoàn & công ty, chỉ quản trị nền tảng, thùng rác `resource: "industry-profiles"`); `GET /api/dms/master-data/schema?entity=product|outlet|warehouse` (Phase 3e thêm `warehouse`) (form, bảng, chi tiết Sản phẩm và Điểm bán); `PUT /api/dms/master-data/field-visibility` và `GET/POST/PUT/DELETE /api/dms/custom-fields` (tab Trường tùy chỉnh trong Cấu hình công ty, có thùng rác `resource: "custom-fields"`)
   - `GET/POST/PUT/DELETE /api/dms/currencies` (`code`, `name`, `symbol`, `decimalPlaces`, `isDefault`, `isActive`, `displayOrder`; chưa quy đổi tỷ giá)
2. **Phân quyền động & Thùng rác**:
   - `GET/POST/PUT/DELETE /api/dms/roles` (bộ 8 quyền động `canSee`, `canView`, `canCreate`, `canUpdate`, `canDelete`, `canRestore`, `canApprove`, `canExport`), `POST /api/dms/roles/assign`, ma trận cấu hình quyền riêng & Web Portal Access trực tiếp trên màn hình `Người dùng` (`GET/POST /api/auth/users`, `PUT /api/auth/users/{id}/permissions`)
   - `GET /api/dms/...?...&onlyDeleted=true` (lọc bản ghi đã xóa mềm, yêu cầu quyền `canRestore` hoặc Admin), `POST /api/dms/restore` (`{ resource, ids }` khôi phục đơn lẻ hoặc hàng loạt, kiểm tra trùng mã và khôi phục bản ghi con liên quan)
3. **Dữ liệu nền Địa bàn, Chuỗi, Tuyến, NPP, Điểm bán, Nhân sự**:
   - `GET /api/dms/master/provinces`, `GET /api/dms/master/wards?provinceCode=`
   - `GET/POST/PUT/DELETE /api/dms/chains` (alias `/api/dms/brands`)
   - `GET/POST/PUT/DELETE /api/dms/distributors` (địa chỉ hành chính 2 cấp `provinceCode`, `wardCode` cha–con), `GET/PUT /api/dms/distributors/{id}/coverage`
   - `GET/POST/PUT/DELETE /api/dms/territories` (`GT`: `Vùng → Miền → Địa bàn`, mỗi Phường/Xã tối đa 1 địa bàn GT cùng thời điểm; `MT`: `Chuỗi → Vùng → Miền → Địa bàn`, khác chuỗi được trùng Tỉnh.Phường, cùng chuỗi không trùng; hỗ trợ chọn nhiều `wardCodes`), `GET/POST/DELETE /api/dms/ward-assignments` (phân công phường bán hàng cho SR/SS thuộc các phường của NPP quản lý), `GET /api/dms/employees/resolve-by-ward?distributorId=&wardCode=` (tự động gán SR theo phường khi SS+ tạo Outlet GT; rỗng nếu phường chưa gán)
   - `GET/POST/PUT/DELETE /api/dms/routes` (mã tuyến tự tăng `Route-01`, `Route-02`... theo công ty khi tạo mới; `StartLocation`/`EndLocation` mặc định load theo NPP của nhân viên phụ trách; `AllowedGpsRadiusMeters` kế thừa theo kênh GT/MT hoặc ghi đè riêng), `GET /api/dms/routes/{id}`, `GET/PUT /api/dms/routes/{id}/outlets` (lưu `frequencyType`, `visitsPerPeriod`, `preferredDays` trực tiếp trên tuyến), `POST /api/dms/routes/transfer-requests`
   - Sản phẩm và Điểm bán gửi/nhận thêm `customFields` (`{ key: giá trị }`); FE luôn gửi `customFields` khi lưu form và giữ giá trị cũ của trường chuẩn bị ẩn theo hồ sơ ngành. Lỗi `customFields.<key>` từ BE hiển thị ngay tại field. Template, export, import CSV của `outlets`/`products` có thêm cột `cf:<key>` do BE sinh, FE không cần đổi.
   - `GET /api/dms/products` và `GET /api/dms/outlets` (Phase 3a, chỉ thêm): lọc theo trường tùy chỉnh `cf.<mã>=giá trị` (chữ: chứa, bỏ dấu; select/multiselect/boolean: bằng), `cf.<mã>.from`/`cf.<mã>.to` cho số và ngày yyyy-MM-dd (gồm hai đầu), chỉ trường `filterable`, trường khác bị bỏ qua; `sortBy=cf.<mã>` sắp xếp theo mọi trường đang dùng, giá trị trống nằm cuối. `GET /api/dms/prices` trả thêm `companyId` mỗi dòng. Phase 3c: `GET /api/dms/products` nhận thêm `kind=simple|template|variant|combo` (bộ lọc Phân loại); `GET /api/dms/prices` nhận thêm `page`, `pageSize`, `search` (không dấu theo SKU, tên, phạm vi), `sortBy`/`sortDir`, chỉ khi có `page` mới trả `{ total, page, pageSize, items }` (web luôn gửi `page`; Mobile không gửi vẫn nhận mảng).
   - `GET/POST/PUT/DELETE /api/dms/outlets`, `GET /api/dms/outlets/{id}`, `GET/POST /api/dms/outlets/drafts` (Phase 3b: `GET` nhận thêm `sortBy`/`sortDir`, lọc `cf.<mã>`, `cf.<mã>.from`/`.to`; `search` không phân biệt dấu theo mã, tên, điện thoại, địa chỉ; phản hồi luôn `{ total, page, pageSize, items }`. Web chỉ đọc danh sách nháp, không tạo nháp), `POST /api/dms/outlets/{id}/submit` (Phase 3b: chỉ nhân viên đã tạo nháp được gửi duyệt, người khác nhận 403; web không gọi API này. Phase 3d: gửi lại nháp đang chờ duyệt/đã duyệt trả `200` kèm yêu cầu duyệt đang có, không tạo yêu cầu mới; tạo nháp từ tài khoản không gắn nhân sự trả `422`)
   - `GET/POST/PUT/DELETE /api/dms/employees`, `GET/PUT /api/dms/employees/{id}/assignments`
   - `GET/POST/PUT/DELETE /api/dms/uoms`, `GET/POST/DELETE /api/dms/product-unit-conversions`, `POST /api/dms/warehouse/export-convert` (Phase 3e: kiểm tra phạm vi NPP, web gửi `Idempotency-Key` một lần cho cả phiên form, trừ lô FEFO, body thêm `serialNumbers` tùy chọn, phản hồi thêm `lotNumber`, `serialNumbers`, `replayed`)
   - `GET /api/dms/reports/attendance-overview`, `GET /api/dms/data-transfer/{entity}/template`, `GET /api/dms/data-transfer/{entity}/export`, `POST /api/dms/data-transfer/{entity}/import`
   - `GET/POST/PUT/DELETE /api/dms/automation/flows`, `POST /api/dms/automation/flows/auto-apply-defaults`, `POST /api/dms/automation/flows/{id}/run`, `POST /api/dms/automation/flows/{id}/toggle`, `GET /api/dms/automation/logs` (chuẩn Odoo `base.automation` + `ir.cron`)
4. **Sản phẩm, Biến thể, Combo, Giá, Kho & Module tùy chọn**:
   - `GET/POST/PUT/DELETE /api/dms/product-attributes` (khai báo thuộc tính sản phẩm đa ngành nghề & giá trị)
   - `GET/POST/PUT/DELETE /api/dms/products`, `GET/PUT /api/dms/products/{id}/combo-items` (định mức Phantom BOM cho sản phẩm Combo), `GET/POST /api/dms/products/{id}/variants`, `POST /api/dms/products/{id}/variants/generate`, `GET/PUT/DELETE /api/dms/prices` (cấu trúc theo **Vùng / Miền / Tất cả**, hỗ trợ lưu nhiều SKU cùng lúc qua `items[]` (Phase 3c: BE `main` hỗ trợ, trả `{ count, items }`; payload một SKU giữ nguyên; quyền `prices:create` hoặc `prices:update`); khi lên đơn hoặc lọc theo NPP ưu tiên **Miền → Vùng → Tất cả**), `GET /api/dms/data-transfer/prices/{template|export}`, `POST /api/dms/data-transfer/prices/import`
   - `GET/POST /api/dms/warehouses`, `PUT /api/dms/warehouses/{id}` (Phase 3e), `PUT /api/dms/warehouses/{id}/types`, `GET/POST /api/dms/warehouse-types`. Phase 3e: kho gửi/nhận `customFields`; `GET` nhận `search`, `sortBy`/`sortDir` (kể cả `cf.<mã>`), lọc `cf.<mã>`; key lỗi `code`/`name`.
   - `GET/PUT /api/dms/inventory`, `GET /api/dms/inventory/combos?distributorId=` (tồn khả dụng tính động cho Combo), `GET/POST /api/dms/inventory/receipts`, `POST /api/dms/inventory/receipts/{id}/post`. Phase 3e: `GET /inventory` nhận `warehouseId`, `productId`, `search`, `sortBy`/`sortDir`, `page`/`pageSize` (web luôn gửi `page`, nhận `{ total, page, pageSize, items }`), dòng có `trackLotAndExpiry`, `trackSerial`; `PUT /inventory` (kiểm kê) trừ/cộng lô, nhận `lotNumber`/`expirationDate` tùy chọn, key lỗi `onHandQuantity`/`adjustmentNote`; phiếu nhập dòng thêm `serialNumbers`, phiếu `Manual` từ web bắt buộc lô/HSD với sản phẩm theo dõi lô và đủ serial với sản phẩm theo dõi serial (lỗi `lines[i].lotNumber`, `lines[i].expirationDate`, `lines[i].serialNumbers`).
   - `GET/PUT /api/dms/inventory/lots` (Phase 3e: `PUT` cần `inventory:update`), `GET/POST /api/dms/inventory/min-max-rules`, `GET /api/dms/inventory/alerts`
   - `GET /api/dms/inventory/serials` (Phase 3e, tab Serial & bảo hành: `distributorId`, `warehouseId`, `productId`, `status=InStock|Issued|Adjusted`, `search`, `page`/`pageSize`; dòng có `warrantyUntil`, `warrantyStatus`). Sản phẩm gửi/nhận `trackSerial`, `warrantyMonths` (ngành `product.warranty` tự bật serial).
5. **Đơn hàng Sell-out (`SO-xxx`) & CTKM GT**:
   - `GET /api/dms/order-statuses` (bảng trạng thái kèm số thứ tự `10 Draft` → `15 Returned` → `20 ApplyingPromo` → `30 PromoApplied` → `40 PendingApproval` → `50 Approved` → `60 WarehouseIssued` → `70 Delivering` → `80 PartiallyDelivered` → `90 Completed` → `99 Cancelled`), `GET/PUT /api/dms/order-workflow-steps` (Admin cấu hình quyền, scope, chặn tự duyệt, cho phép trả đơn/hủy đơn từng bước ngay trên UI)
   - `GET/POST /api/dms/orders` (cấp mã `SO-xxx` tự tăng, trả kèm `createdByName`, `outletName`, `distributorName`, `salesRepresentativeName`, ghi nhận `CreatedByEmployeeId` hưởng KPI & giữ nguyên `Outlet.SalesRepresentativeId`), `GET/PUT /api/dms/orders/{id}` (chỉ người tạo sửa trước khi `Approved`, sửa tự động về `Draft` & trả tồn giữ), `POST /api/dms/orders/{id}/calculate-promotions` (đánh giá theo dòng hàng/`employeeId`, trả `eligiblePromotions` + `unqualifiedPromotions`, khóa CTKM xung đột không cho gộp → `ApplyingPromo`), `POST /api/dms/orders/{id}/apply-promotions` (`AppliedPromotionsJson` chuẩn camelCase, giới hạn trần `Subtotal - ManualDiscount` → `PromoApplied`), `POST /api/dms/orders/{id}/submit` (`→ PendingApproval`), `POST /api/dms/orders/{id}/approve` (`→ Approved`), `POST /api/dms/orders/{id}/issue-warehouse` (`→ WarehouseIssued`), `POST /api/dms/orders/{id}/start-delivery` (`→ Delivering`), `POST /api/dms/orders/{id}/deliveries` (`→ PartiallyDelivered` / `Completed`; chỉ cho giao bù phần còn lại trong hạn `SellOutPartialDeliveryMaxHours`, không tính lại đơn; quá hạn tự động hủy qua `/auto-cancel-expired`), `POST /api/dms/orders/{id}/return` (`→ Returned` kèm lý do bắt buộc), `POST /api/dms/orders/{id}/cancel` (theo quyền `orders.sellout.cancel`). Phase 3d (chỉ FE): danh sách gửi `page`, `pageSize`, `search`, `sortBy`, `orderStatus` từ state riêng; `POST /api/dms/orders` gửi một `Idempotency-Key` cho cả phiên form (bấm lưu lại sau lỗi mạng không tạo đơn trùng); stepper dựng từ `GET /api/dms/order-statuses`, timeline từ các mốc thời gian của `GET /api/dms/orders/{id}`
   - `GET/POST/PUT/DELETE /api/dms/promotions` (hỗ trợ `RuleItems` Combo nhiều SKU theo `IsComboCondition` `All`/`Any`, `RewardItems` kèm `Sku`/`Name`, bắt buộc quà cho `FreeGift` & vật phẩm cho `PosmGift`, `IsBackgroundDefault`, `MultiplyByComboCount`, `RequireRegistration`, `FreeShipping`/`LoyaltyPoints`), `GET /api/dms/promotions/eligible?distributorId=&outletId=`, `POST /api/dms/promotions/{id}/register`, `GET /api/dms/promotions/{id}/audit`
   - Mỗi `RuleItems` gồm `productId`, `minQuantity` (số lượng mua tối thiểu) và `minAmount` (tổng giá trị các dòng hàng của SKU tối thiểu). Các ngưỡng lớn hơn `0` phải đồng thời đạt; nhập `0` để bỏ qua ngưỡng tương ứng, nhưng mỗi SKU phải có ít nhất một ngưỡng lớn hơn `0`. Khi `IsComboCondition` tắt, chỉ cần đạt một SKU; khi bật, phải đạt tất cả SKU. Mỗi `RewardItems` gồm `productId` và `quantity` (số lượng quà tặng).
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
   - `GET/POST/DELETE /api/approvals/workflows`, `GET/POST /api/approvals/requests` (Phase 3d: web gửi `page`, `pageSize`, `search`, `status`, `documentType`), `POST /api/approvals/requests/{id}/decision` (Phase 3d: bắt buộc quyền `approvals:approve`; web gửi `expectedStep`, BE trả `409` khi phiếu đã sang cấp khác)
   - `GET/POST /api/invoices/electronic`, `POST /{id}/issue` (`501`)
   - `GET/POST /api/communications/messages`, `GET /api/communications/logs`
   - `GET /api/audit` (`entityType`, `entityId`, `actor`, `from`, `to`; theo dõi `oldValue` / `newValue`)
9. **Báo cáo Động (.xlsx), Hàng đợi Xuất & Menu Động Đa Cấp**:
   - `GET /api/dms/report-templates/datasets`, `/sample-xlsx`, `GET/DELETE /api/dms/report-templates`, `/{id}`
   - `POST /api/dms/report-templates/import` (`422` chi tiết từng ô công thức), `POST /{id}/clone-to`, `POST /{id}/execute` (Listview `50/100/200`)
   - `POST /api/dms/report-templates/{id}/export-jobs`, `GET /export-jobs`, `/{jobId}`, `POST /{jobId}/retry`, `GET /{jobId}/download` (Excel 3 sheet: `DATA`, `DIEN_GIAI_CONG_THUC`, `BAO_CAO_TONG_HOP`)
   - `GET /api/dms/navigation`, `GET/POST/PUT/DELETE /api/dms/company-menus/`, `/init-from-default`, `/items`, `/items/{id}`, `/reorder`
